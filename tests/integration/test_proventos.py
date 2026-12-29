"""/proventos: contrato, isolamento por usuário e Yahoo simulado. SQLite em memória."""

import json
from datetime import timedelta

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

pd = pytest.importorskip("pandas")
pytest.importorskip("yfinance")

from backend.db import Base, get_db  # noqa: E402
from backend.main import app  # noqa: E402
from backend.models.user import User  # noqa: E402
from backend.security import criar_access_token  # noqa: E402
from backend.services import proventos_service as ps  # noqa: E402
from data import fundamentals, market_data  # noqa: E402

HOJE = ps.hoje_b3()
CONTRATO = {"ticker", "total_12m", "dy_12m", "media_anual_5a", "crescimento_5a_pct",
            "frequencia", "por_ano", "pagamentos", "avisos"}


class YahooFalso:
    """Troca yf.Ticker. Proventos de 0,50 há 30, 120 e 365 dias (o último fora dos 12 meses)."""

    def __init__(self):
        self.downloads, self.fora = [], False

    def __call__(self, ticker):
        fonte = self
        idx = pd.date_range(end=pd.Timestamp(HOJE), periods=1200, tz="America/Sao_Paulo")
        divs = pd.Series(0.0, index=idx)
        for dias in (30, 120, 365):
            divs.iloc[-1 - dias] = 0.5

        class _Ticker:
            info = {"currentPrice": 20.0, "shortName": "X"}
            dividends = divs[divs > 0]

            def history(self, period, auto_adjust):
                fonte.downloads.append((ticker, period))
                if fonte.fora:
                    raise ConnectionError("rede fora")
                fechamento = pd.Series(20.0, index=idx)
                fechamento.iloc[-1] = float("nan")          # o Yahoo às vezes manda NaN
                return pd.DataFrame({"Close": fechamento, "Dividends": divs, "Stock Splits": 0.0})

        return _Ticker()


@pytest.fixture
def yahoo(monkeypatch):
    falso = YahooFalso()
    monkeypatch.setattr(market_data.yf, "Ticker", falso)
    monkeypatch.setattr(market_data, "_cache_hist", {})
    monkeypatch.setattr(ps, "_cache", {})
    monkeypatch.setattr(ps, "_travas", {})
    return falso


@pytest.fixture
def sessao(yahoo):
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False},
                           poolclass=StaticPool)
    Base.metadata.create_all(engine)
    Sessao = sessionmaker(bind=engine, autoflush=False)

    def _db():
        db = Sessao()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = _db
    db = Sessao()
    for nome, papel in (("ana", "admin"), ("bia", "operador"), ("leo", "leitor")):
        db.add(User(username=nome, password_hash="x", role=papel, active=True))
    db.commit()
    yield db
    db.close()
    app.dependency_overrides.pop(get_db, None)


def _como(nome):
    return AsyncClient(transport=ASGITransport(app=app), base_url="https://test",
                       headers={"Authorization": f"Bearer {criar_access_token(nome)}"})


def _pos(ticker="PETR4", dias=200, qtd=100):
    return {"ticker": ticker, "preco_compra": 10.0, "quantidade": qtd,
            "data_compra": (HOJE - timedelta(days=dias)).isoformat()}


async def _json(cliente, rota):
    r = await cliente.get(rota)
    assert r.status_code == 200 and "NaN" not in r.text
    return json.loads(r.text)


async def test_contrato_do_ativo_e_cache(sessao, yahoo):
    async with _como("leo") as leo:
        d = await _json(leo, "/proventos/petr4.sa")
        await _json(leo, "/proventos/PETR4")
    assert CONTRATO <= d.keys() and d["ticker"] == "PETR4"
    assert (d["total_12m"], d["dy_12m"]) == (1.0, 5.0)
    assert d["pagamentos"][0]["data_com"] == (HOJE - timedelta(days=31)).isoformat()
    assert yahoo.downloads == [("PETR4.SA", "10y")]


async def test_dy_bate_com_fundamentos(sessao):
    async with _como("ana") as ana:
        d = await _json(ana, "/proventos/PETR4")
    assert d["dy_12m"] == 5.0 == fundamentals.get_fundamentos("PETR4.SA", usar_cache=False)["dy"]


async def test_carteiras_isoladas_em_qualquer_papel(sessao):
    async with _como("ana") as ana, _como("bia") as bia, _como("leo") as leo:
        await leo.post("/carteira/posicao", json=_pos())
        await leo.post("/carteira/dividendo", json={
            "ticker": "PETR4", "valor_por_acao": 0.5,
            "data_pagamento": (HOJE - timedelta(days=100)).isoformat()})
        dele = await _json(leo, "/proventos/carteira")
        assert dele["recebido_total"] == 50 and dele["yield_custo_pct"] == 5
        assert dele["renda_anual_estimada"] == 100
        assert len(dele["nao_registrados"]) == 1            # só o de 30 dias atrás

        for outro in (ana, bia):                            # nem o admin vê
            d = await _json(outro, "/proventos/carteira")
            assert d["por_ativo"] == d["nao_registrados"] == d["por_mes"] == []
            assert d["recebido_total"] == 0

        # o registro da bia não esconde o pendente do leo, e vice-versa
        await bia.post("/carteira/posicao", json=_pos())
        assert len((await _json(bia, "/proventos/carteira"))["nao_registrados"]) == 2


async def test_registrar_tira_da_lista_e_consultar_nao_grava(sessao):
    async with _como("bia") as bia:
        await bia.post("/carteira/posicao", json=_pos())
        p = (await _json(bia, "/proventos/carteira"))["nao_registrados"][0]
        assert (await bia.get("/carteira/dividendos")).json() == []
        await bia.post("/carteira/dividendo", json={
            "ticker": p["ticker"], "valor_por_acao": p["valor_por_acao"],
            "data_pagamento": HOJE.isoformat()})
        restantes = (await _json(bia, "/proventos/carteira"))["nao_registrados"]
        assert p["data_ex"] not in [x["data_ex"] for x in restantes] and len(restantes) == 1


async def test_registro_usa_a_quantidade_informada(sessao):
    """Comprou mais depois da data-com: o total é o da época, não o de hoje."""
    async with _como("bia") as bia:
        await bia.post("/carteira/posicao", json=_pos(qtd=100))
        await bia.post("/carteira/posicao", json=_pos(dias=60, qtd=50))
        p = (await _json(bia, "/proventos/carteira"))["nao_registrados"][-1]
        assert (p["quantidade"], p["quantidade_atual"]) == (100, 150)
        corpo = {"ticker": "PETR4", "valor_por_acao": 0.5, "data_pagamento": HOJE.isoformat()}
        com = (await bia.post("/carteira/dividendo", json={**corpo, "quantidade": 100})).json()
        assert (com["quantidade"], com["total"]) == (100, 50.0)
        # sem o campo, como a tela da carteira faz: quantidade atual
        sem = (await bia.post("/carteira/dividendo", json=corpo)).json()
        assert (sem["quantidade"], sem["total"]) == (150, 75.0)
        for ruim in (0, -5):
            r = await bia.post("/carteira/dividendo", json={**corpo, "quantidade": ruim})
            assert r.status_code == 422


async def test_yahoo_fora_nao_derruba(sessao, yahoo):
    yahoo.fora = True
    async with _como("bia") as bia:
        await bia.post("/carteira/posicao", json=_pos())
        await bia.post("/carteira/dividendo", json={
            "ticker": "PETR4", "valor_por_acao": 0.5, "data_pagamento": HOJE.isoformat()})
        d = await _json(bia, "/proventos/carteira")
        assert d["recebido_total"] == 50 and d["renda_anual_estimada"] is None and d["avisos"]
        a = await _json(bia, "/proventos/PETR4")
        assert CONTRATO <= a.keys() and a["dy_12m"] is None and a["avisos"]


async def test_login_e_codigo_invalido(sessao):
    async with AsyncClient(transport=ASGITransport(app=app), base_url="https://test") as c:
        assert (await c.get("/proventos/carteira")).status_code == 401
        assert (await c.get("/proventos/PETR4")).status_code == 401
    async with _como("bia") as bia:
        assert (await bia.get("/proventos/nada")).status_code == 404
