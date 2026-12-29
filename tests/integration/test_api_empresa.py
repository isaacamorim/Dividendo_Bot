"""GET /empresa/{ticker} e /precos. SQLite em memória e Yahoo simulado (não toca em nada real)."""

import io
import json
from datetime import date, timedelta
from urllib.error import HTTPError

import pytest

pd = pytest.importorskip("pandas")
pytest.importorskip("yfinance")

from httpx import ASGITransport, AsyncClient  # noqa: E402
from sqlalchemy import create_engine  # noqa: E402
from sqlalchemy.orm import sessionmaker  # noqa: E402
from sqlalchemy.pool import StaticPool  # noqa: E402

from backend.db import Base, get_db  # noqa: E402
from backend.main import app  # noqa: E402
from backend.models.alerta import Alerta  # noqa: E402
from backend.models.carteira import DividendoRecebido, Posicao  # noqa: E402
from backend.models.snapshot import Snapshot  # noqa: E402
from backend.models.user import User  # noqa: E402
from backend.models.watchlist import Watchlist  # noqa: E402
from backend.security import criar_access_token  # noqa: E402
from backend.services import balancos_service, comparacao_service, empresa_service, scanner  # noqa: E402
from data import cache as mod_cache  # noqa: E402
from data import fundamentals, market_data  # noqa: E402

HOJE = date.today()
INFO = {"shortName": "Teste ON", "sector": "Utilities", "returnOnEquity": 0.18,
        "trailingEps": 2.0, "trailingPE": 10.0, "priceToBook": 2.0, "payoutRatio": 0.5,
        "totalDebt": 300, "ebitda": 100, "totalCash": 100, "totalRevenue": 400,
        "marketCap": 1000, "enterpriseValue": 1200, "currency": "BRL",
        "financialCurrency": "BRL", "profitMargins": 0.2, "beta": -0.19}


class Yahoo:
    """Troca o módulo yf nos dois arquivos do core."""

    def __init__(self):
        self.fora = False
        self.sem_info = False
        self.ultimo_nan = False
        self.recusa_2y = False
        self.sem_bcb = False
        self.bcb = []
        self.existe = {"TAEE11.SA", "BBAS3.SA", "HGLG11.SA", "^BVSP"}
        self.info = dict(INFO)
        self.pregoes = 7000
        self.downloads = []

    def fechamentos(self):
        datas = pd.bdate_range(end=pd.Timestamp(HOJE), periods=self.pregoes)
        precos = [10 + 10 * (i + 1) / len(datas) for i in range(len(datas))]    # termina em 20
        if self.ultimo_nan:
            precos[-1] = float("nan")
        return pd.DataFrame({"Close": precos, "Volume": [1000] * len(datas)},
                            index=datas.tz_localize("America/Sao_Paulo",
                                                    nonexistent="shift_forward"))

    def Ticker(self, tk):
        fonte = self

        class _T:
            @property
            def info(self):
                fonte.downloads.append((tk, "info"))
                if fonte.fora or fonte.sem_info:
                    raise ConnectionError("fora")
                return dict(fonte.info, currentPrice=20.0) if tk in fonte.existe else {}

            @property
            def dividends(self):
                ontem = pd.Timestamp.now(tz="America/Sao_Paulo") - pd.DateOffset(days=1)
                return pd.Series([1.6], index=pd.DatetimeIndex([ontem]))

            def history(self, period, auto_adjust):
                if not auto_adjust:                 # cotação de fim de ano, em balancos_service
                    fonte.downloads.append((tk, "bruto"))
                    if fonte.fora:
                        raise ConnectionError("fora")
                    df = fonte.fechamentos().assign(Dividends=0.0, **{"Stock Splits": 0.0})
                    df.loc[df.index[::250], "Dividends"] = 1.0
                    return df
                fonte.downloads.append((tk, period))
                if fonte.fora:
                    raise ConnectionError("fora")
                if tk not in fonte.existe or (fonte.recusa_2y and period == "2y"):
                    return pd.DataFrame()
                return fonte.fechamentos().tail({"5d": 5, "2y": 500, "max": 10**6}[period])
        return _T()


@pytest.fixture
def yahoo(monkeypatch, tmp_path):
    y = Yahoo()
    monkeypatch.setattr(fundamentals, "yf", y)
    monkeypatch.setattr(market_data, "yf", y)
    monkeypatch.setattr(market_data, "_cache_hist", {})
    monkeypatch.setattr(fundamentals, "cache", mod_cache.Cache(str(tmp_path / "fund")))
    monkeypatch.setattr(empresa_service, "_memo", {})

    def _bcb(url, timeout):
        if y.fora or y.sem_bcb:
            raise OSError("fora")
        y.bcb.append(url)
        serie = "0.05" if ".12/" in url else "0.4"
        de = url.split("dataInicial=")[1][:10]
        if ".433/" in url and len([u for u in y.bcb if ".433/" in u]) > 1:
            raise HTTPError(url, 404, "sem dados no periodo", {}, None)     # mês sem IPCA
        return io.StringIO(json.dumps([{"data": de, "valor": serie}]))
    monkeypatch.setattr(comparacao_service, "urlopen", _bcb)
    return y


@pytest.fixture
def banco():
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
    for i, (nome, papel) in enumerate((("ana", "admin"), ("bia", "operador"), ("leo", "leitor")), 1):
        db.add(User(id=i, username=nome, password_hash="x", role=papel, active=True))
    db.commit()
    yield db
    db.close()
    app.dependency_overrides.pop(get_db, None)


def _como(nome=None):
    h = {"Authorization": f"Bearer {criar_access_token(nome)}"} if nome else {}
    return AsyncClient(transport=ASGITransport(app=app), base_url="https://test", headers=h)


async def _get(rota, nome="leo", status=200):
    async with _como(nome) as c:
        r = await c.get(rota)
    assert r.status_code == status, r.text
    json.dumps(r.json(), allow_nan=False)
    return r.json()


def _snap(db, tk="TAEE11", dias=0, **k):
    campos = dict(preco=16.0, ma200=15.0, preco_justo=24.0, upside=50.0, dy=10.0, roe=18.0, pl=8.0,
                  score=7.5, sinal="BUY", estrategia="DIVIDENDO", setor_perfil="Energia",
                  div_estimado=1.6, divida_ebitda=3.0, payout=50.0)
    db.add(Snapshot(ticker=tk, data=HOJE - timedelta(days=dias), **{**campos, **k}))
    db.commit()


def _posicao(db, user_id, qtd=10, pm=16.0, tk="TAEE11"):
    db.add(Posicao(user_id=user_id, ticker=tk, data_compra=date(2026, 1, 5),
                   preco_compra=pm, quantidade=qtd))
    db.commit()


CONTRATO = {
    None: {"ticker", "nome", "setor", "setor_perfil", "tipo", "na_watchlist", "preco",
           "variacao_dia_pct", "atualizado_em", "faixa_52s", "indicadores", "valuation",
           "analise", "tecnico", "minha_posicao", "avisos"},
    "faixa_52s": {"min", "max"},
    "indicadores": {"dy", "pl", "pvp", "roe", "lpa", "payout", "divida_ebitda", "eps_growth",
                    "beta"},
    "valuation": {"preco_justo", "upside", "div_estimado"},
    "analise": {"score", "sinal", "estrategia", "data"},
    "tecnico": {"ma50", "ma200", "momentum_3m", "momentum_12m", "suporte", "resistencia",
                "tendencia"},
    "minha_posicao": {"qtd", "pm", "investido", "atual", "rentabilidade_pct", "dividendos",
                      "rent_total_pct"},
}


async def test_contrato_completo_e_igual_ao_scan(banco, yahoo):
    banco.add(Watchlist(ticker="TAEE11", nome="Taesa", setor_perfil="Energia", ativo=True))
    _posicao(banco, 3)
    r = await _get("/empresa/taee11.sa")
    for chave, campos in CONTRATO.items():
        assert campos <= set(r if chave is None else r[chave]), chave
    assert (r["ticker"], r["nome"], r["tipo"], r["na_watchlist"]) == ("TAEE11", "Taesa", "ACAO", True)
    assert r["preco"] == 20.0 and r["avisos"] == [] and r["atualizado_em"][:4].isdigit()

    s = scanner._analisar_ticker("TAEE11.SA", "Energia")
    f, v, t = s["fundamentos"], s["valuation"], s["tecnico"]
    assert r["indicadores"] == {k: f[k] for k in CONTRATO["indicadores"]}
    assert r["indicadores"]["beta"] == -0.19                    # o scan aceita beta negativo
    assert {k: r["valuation"][k] for k in CONTRATO["valuation"]} == {
        k: v[k] for k in CONTRATO["valuation"]}
    assert (r["analise"]["score"], r["analise"]["sinal"]) == (s["score"], s["sinal"])
    assert r["analise"]["origem"] == "agora"
    assert [r["tecnico"][k] for k in ("ma50", "ma200", "momentum_3m", "momentum_12m", "suporte",
                                      "resistencia")] == [
        t[k] for k in ("ma_curta", "ma_longa", "momentum_3m", "momentum_12m", "suporte",
                       "resistencia")]
    assert r["tecnico"]["tendencia"] == "ALTA"
    assert r["indicadores_extras"]["margem_liquida"] == 20.0


async def test_grafico_coerente_com_os_detalhes(banco, yahoo):
    d, g = await _get("/empresa/TAEE11"), await _get("/empresa/TAEE11/precos")
    p = g["pontos"]
    assert g["periodo"] == "1a" and all(x["ma200"] and x["ma50"] for x in p)
    assert p[-1]["fechamento"] == d["preco"]
    assert d["variacao_dia_pct"] == round((p[-1]["fechamento"] / p[-2]["fechamento"] - 1) * 100, 2)
    assert round(p[-1]["ma200"], 2) == d["tecnico"]["ma200"]
    assert d["rentabilidade"]["12m"] == g["variacao_pct"]
    assert d["faixa_52s"]["max"] == max(x["fechamento"] for x in p)
    assert [i["data"] for i in g["ibov"]] == [x["data"] for x in p]
    assert g["ibov"][0]["variacao_pct"] == 0.0 and g["ibov"][-1]["variacao_pct"] == g["variacao_pct"]


@pytest.mark.parametrize("periodo,maximo", [("1m", 24), ("6m", 135), ("1a", 265), ("5a", 266),
                                            ("max", 340)])
async def test_periodos(banco, yahoo, periodo, maximo):
    g = await _get(f"/empresa/TAEE11/precos?periodo={periodo}")
    assert 15 < len(g["pontos"]) <= maximo
    assert g["pontos"][-1]["fechamento"] == 20.0
    if periodo != "max":
        assert g["pontos"][0]["ma200"] is not None


async def test_nao_repete_downloads(banco, yahoo):
    for _ in range(2):
        await _get("/empresa/TAEE11")
        await _get("/empresa/TAEE11/precos?periodo=6m")
        await _get("/empresa/TAEE11/precos?periodo=1a")
    hist = [d for d in yahoo.downloads if d[1] != "info"]
    assert sorted(hist) == sorted({("TAEE11.SA", "5d"), ("TAEE11.SA", "2y"),
                                   ("^BVSP", "5d"), ("^BVSP", "2y")})
    assert yahoo.downloads.count(("TAEE11.SA", "info")) == 2      # fundamentos + beta


async def test_posicao_e_so_do_usuario_logado(banco, yahoo):
    _posicao(banco, 2, qtd=10, pm=16.0)
    banco.add(DividendoRecebido(user_id=2, ticker="TAEE11", data_pagamento=date(2026, 2, 1),
                                valor_por_acao=0.8, quantidade=10, total=8))
    banco.commit()
    bia = (await _get("/empresa/TAEE11", "bia"))["minha_posicao"]
    assert bia == {"qtd": 10, "pm": 16.0, "investido": 160.0, "atual": 200.0,
                   "rentabilidade_pct": 25.0, "dividendos": 8.0, "rent_total_pct": 30.0}
    assert (await _get("/empresa/TAEE11", "ana"))["minha_posicao"] is None      # admin não vê
    assert (await _get("/empresa/TAEE11", "leo"))["minha_posicao"] is None
    _posicao(banco, 1, qtd=3, pm=20.0)
    assert (await _get("/empresa/TAEE11", "ana"))["minha_posicao"]["qtd"] == 3
    assert (await _get("/empresa/TAEE11", "bia"))["minha_posicao"] == bia


async def test_posicao_alheia_nao_revela_ticker_desconhecido(banco, yahoo):
    _posicao(banco, 2, tk="ZZZZ3")
    assert (await _get("/empresa/ZZZZ3", "bia"))["minha_posicao"]["atual"] is None
    await _get("/empresa/ZZZZ3", "ana", 404)


async def test_sem_login_e_usuario_inativo(banco, yahoo):
    banco.query(User).filter(User.username == "leo").update({"active": False})
    banco.commit()
    for rota in ("/empresa/TAEE11", "/empresa/TAEE11/precos"):
        await _get(rota, None, 401)
        await _get(rota, "leo", 401)
    assert yahoo.downloads == []


@pytest.mark.parametrize("rota,status", [
    ("/empresa/PETR", 400), ("/empresa/PETR4F", 400), ("/empresa/PETR/precos", 400),
    ("/empresa/TAEE11/precos?periodo=2a", 400), ("/empresa/ZZZZ3", 404),
    ("/empresa/ZZZZ3/precos", 404)])
async def test_erros_com_mensagem_simples(banco, yahoo, rota, status):
    assert isinstance((await _get(rota, status=status))["detail"], str)


async def test_fechamento_nan(banco, yahoo):
    yahoo.ultimo_nan, yahoo.pregoes = True, 600
    d, g = await _get("/empresa/TAEE11"), await _get("/empresa/TAEE11/precos?periodo=1m")
    assert 19.9 < d["preco"] < 20.0 and d["tecnico"]["ma200"] and d["variacao_dia_pct"] is not None
    assert round(g["pontos"][-1]["fechamento"], 2) == d["preco"]


async def test_info_com_nan(banco, yahoo):
    yahoo.info = {k: float("nan") if isinstance(v, (int, float)) else v for k, v in INFO.items()}
    d = await _get("/empresa/TAEE11")
    assert d["preco"] == 20.0 and d["indicadores"]["pl"] is None
    assert d["indicadores_extras"]["valor_mercado"] is None


async def test_yahoo_fora_usa_o_ultimo_snapshot(banco, yahoo):
    yahoo.fora = True
    _snap(banco, dias=2)
    _snap(banco, dias=9, score=1.0)
    _posicao(banco, 3)
    d = await _get("/empresa/TAEE11")
    assert (d["preco"], d["indicadores"]["dy"], d["valuation"]["preco_justo"]) == (16.0, 10.0, 24.0)
    assert d["valuation"]["upside"] == 50.0 and d["tecnico"]["ma200"] == 15.0
    assert d["analise"]["score"] == 7.5 and d["minha_posicao"]["atual"] == 160.0
    assert d["variacao_dia_pct"] is None and d["indicadores"]["pvp"] is None
    assert d["atualizado_em"].startswith((HOJE - timedelta(days=2)).isoformat())
    assert len(d["avisos"]) == 1 and "Yahoo" in d["avisos"][0]
    antes = len(yahoo.downloads)
    await _get("/empresa/TAEE11")
    assert len(yahoo.downloads) == antes                        # não insiste a cada clique
    g = await _get("/empresa/TAEE11/precos")
    assert g["pontos"] == [] and g["ibov"] == [] and g["variacao_pct"] is None and g["avisos"]


async def test_yahoo_fora_sem_nada_guardado(banco, yahoo):
    yahoo.fora = True
    _posicao(banco, 3)
    d = await _get("/empresa/TAEE11")
    assert d["preco"] is None and d["analise"] is None and d["avisos"]
    assert d["nome"] and d["tipo"] == "ACAO"                    # vem da lista local da B3
    assert d["minha_posicao"]["investido"] == 160.0
    assert d["minha_posicao"]["atual"] is None and d["minha_posicao"]["rentabilidade_pct"] is None


async def test_so_os_indicadores_falham(banco, yahoo):
    yahoo.sem_info = True
    _snap(banco, dias=1)
    d = await _get("/empresa/TAEE11")
    assert d["preco"] == 20.0 and d["tecnico"]["ma50"]
    # do snapshot, trazidos de 16 para 20
    assert (d["indicadores"]["dy"], d["indicadores"]["pl"]) == (8.0, 10.0)
    assert d["valuation"]["upside"] == 20.0 and "indicadores" in d["avisos"][0]


async def test_ibov_fora_nao_derruba_o_grafico(banco, yahoo):
    yahoo.existe.discard("^BVSP")
    g = await _get("/empresa/TAEE11/precos")
    assert g["pontos"] and g["ibov"] == [] and "Ibovespa" in g["avisos"][0]


async def test_empresa_recem_listada(banco, yahoo):
    yahoo.pregoes, yahoo.recusa_2y = 20, True
    d, g = await _get("/empresa/TAEE11"), await _get("/empresa/TAEE11/precos")
    assert d["preco"] == 20.0 and set(d["tecnico"].values()) == {None}
    assert any("poucos pregões" in a for a in d["avisos"])
    assert len(g["pontos"]) == 20 and g["pontos"][-1]["ma50"] is None


async def test_fii(banco, yahoo):
    yahoo.info.update(sector="Real Estate", payoutRatio=0.9, profitMargins=1.24)
    d = await _get("/empresa/HGLG11")
    assert (d["tipo"], d["setor_perfil"], d["analise"]["estrategia"]) == ("FII", "FII", "FII")
    assert d["indicadores_extras"]["margem_liquida"] is None


async def test_analise_do_scan_prevalece_ate_envelhecer(banco, yahoo):
    _snap(banco, dias=1)
    a = (await _get("/empresa/TAEE11"))["analise"]
    assert (a["score"], a["origem"]) == (7.5, "scan")
    banco.query(Snapshot).update({"data": HOJE - timedelta(days=30)})
    banco.commit()
    a = (await _get("/empresa/TAEE11"))["analise"]
    assert (a["data"], a["origem"]) == (HOJE.isoformat(), "agora")


async def test_consulta_nao_grava_nada(banco, yahoo):
    await _get("/empresa/TAEE11")
    await _get("/empresa/TAEE11/precos?periodo=max")
    for tabela in (Snapshot, Alerta, Watchlist, Posicao):
        assert banco.query(tabela).count() == 0


FUNDOS = {"DIVO11.SA", "SMAL11.SA", "XFIX11.SA", "IVVB11.SA", "BZ=F", "BRL=X"}


async def test_comparacao(banco, yahoo):
    yahoo.existe |= FUNDOS
    r = await _get("/empresa/TAEE11/comparacao?periodo=5a")
    assert [s["codigo"] for s in r["series"]] == [
        "TAEE11", "CDI", "IPCA", "IBOV", "IDIV", "SMLL", "IFIX", "SP500"] and r["avisos"] == []
    datas = [p["data"] for p in r["series"][0]["pontos"]]
    assert r["inicio"] == datas[0] and 255 < len(datas) < 268
    for s in r["series"]:
        assert [p["data"] for p in s["pontos"]] == datas and s["pontos"][0]["variacao_pct"] == 0
        assert s["valor_final_1000"] == pytest.approx(1000 + 10 * s["variacao_pct"])
    downloads, bcb = len(yahoo.downloads), len(yahoo.bcb)
    await _get("/empresa/TAEE11/comparacao?periodo=5a")
    assert (len(yahoo.downloads), len(yahoo.bcb)) == (downloads, bcb)


async def test_comparacao_brent_so_para_petroleo(banco, yahoo):
    yahoo.existe |= FUNDOS | {"PETR4.SA"}
    r = await _get("/empresa/PETR4/comparacao?periodo=1a")
    assert r["series"][-1]["codigo"] == "BRENT"


async def test_comparacao_com_fontes_fora(banco, yahoo):
    yahoo.sem_bcb = True
    r = await _get("/empresa/TAEE11/comparacao?periodo=1a")
    assert [s["codigo"] for s in r["series"]] == ["TAEE11", "IBOV"] and "CDI" in r["avisos"][0]
    yahoo.fora = True
    empresa_service._memo.clear()
    market_data._cache_hist.clear()
    r = await _get("/empresa/TAEE11/comparacao?periodo=1a")
    assert r["series"] == [] and r["avisos"]
    await _get("/empresa/ZZZZ3/comparacao", status=404)
    await _get("/empresa/TAEE11/comparacao?periodo=3a", status=400)
    await _get("/empresa/TAEE11/comparacao", None, 401)


async def test_balancos(banco, yahoo):
    r = await _get("/empresa/TAEE11/balancos")
    assert r["disponivel"] and r["avisos"] == [] and len(r["anos"]) >= 10
    a, u = r["atual"], r["anos"][-1]
    for periodo in (a, u):
        assert periodo["receita"] > 1e9 and periodo["cotacao"] and periodo["ebitda"]
        assert all(periodo["indicadores"][k] for k in ("pl", "pvp", "lpa", "vpa", "ev_ebitda",
                                                       "dy", "payout", "roe", "margem_liquida"))
    assert a["cotacao"] == 20.0
    assert len(r["trimestres"]) == 24 and len(r["checklist"]) == 10
    assert r["sobre"]["segmento"] and r["acionistas"][0]["total_pct"] > 0
    antes = len(yahoo.downloads)
    await _get("/empresa/TAEE11/balancos")
    assert len(yahoo.downloads) == antes


async def test_balancos_sem_yahoo_mostram_o_que_e_da_cvm(banco, yahoo):
    yahoo.fora = True
    r = await _get("/empresa/TAEE11/balancos")
    ind = r["anos"][-1]["indicadores"]
    assert ind["roe"] and ind["lpa"] is not None and ind["pl"] is None and r["avisos"]


async def test_balancos_fii_e_erros(banco, yahoo):
    r = await _get("/empresa/HGLG11/balancos")
    assert r["disponivel"] is False and r["anos"] == [] and "Fundos" in r["avisos"][0]
    for rota in ("balancos", "comunicados"):
        await _get(f"/empresa/ZZZZ3/{rota}", status=404)
        await _get(f"/empresa/PETR/{rota}", status=400)
        await _get(f"/empresa/TAEE11/{rota}", None, 401)


async def test_comunicados(banco, yahoo, monkeypatch):
    cnpj = balancos_service._base()["empresas"]["TAEE"]["cnpj"]
    item = {"data": "2026-12-01", "categoria": "Fato Relevante", "titulo": "x", "link": "https://x"}
    monkeypatch.setattr(balancos_service, "_ipe", lambda ano: {cnpj: [item] * 3})
    r = await _get("/empresa/TAEE11/comunicados?limite=2")
    assert r == {"ticker": "TAEE11", "comunicados": [item] * 2, "avisos": []}
    monkeypatch.setattr(balancos_service, "_ipe", lambda ano: {})
    assert (await _get("/empresa/TAEE11/comunicados"))["avisos"]
