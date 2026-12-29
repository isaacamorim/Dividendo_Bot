"""Busca, lote e análise avulsa da watchlist. SQLite em memória e yfinance simulado."""

from datetime import date, timedelta

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from backend import db as banco
from backend.db import Base, get_db
from backend.main import app
from backend.models.alerta import Alerta
from backend.models.snapshot import Snapshot
from backend.models.user import User
from backend.models.watchlist import Watchlist
from backend.routers import scan as rota_scan
from backend.security import criar_access_token
from backend.services import alertas_service, scanner, watchlist_service

SETORES = {"BBSE3": "Financial Services", "ITSA4": "Financial Services",
           "SAPR11": "Utilities", "ALOS3": "Real Estate", "BTLG11": None}


def _resultado(ticker_sa, label=None):
    return {"ticker": ticker_sa.replace(".SA", ""), "score": 7.5, "sinal": "BUY",
            "estrategia": "DIVIDENDO", "setor_perfil": label,
            "fundamentos": {"preco": 10.0, "dy": 8.0}, "valuation": {}, "tecnico": {}}


@pytest.fixture
def sessao(monkeypatch):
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

    def _validar(tk):
        if tk == "KLBN11":
            raise RuntimeError("falha inesperada")
        if tk not in SETORES:
            return None
        return {"preco": 10.0, "nome": f"Empresa {tk}", "setor_yf": SETORES[tk],
                "setor_perfil": watchlist_service._perfil_label(tk, SETORES[tk])}

    app.dependency_overrides[get_db] = _db
    monkeypatch.setattr(banco, "SessionLocal", Sessao)
    monkeypatch.setattr(watchlist_service, "validar_yf", _validar)
    monkeypatch.setattr(watchlist_service, "_disparar", watchlist_service._processar)  # sem thread
    monkeypatch.setattr(watchlist_service, "_lotes", {})
    monkeypatch.setattr(scanner, "_analisar_ticker", _resultado)
    monkeypatch.setattr(scanner, "_avulsos", set())
    db = Sessao()
    for nome, papel in (("ana", "admin"), ("bia", "operador"), ("leo", "leitor")):
        db.add(User(username=nome, password_hash="x", role=papel, active=True))
    db.add(Watchlist(ticker="PETR4", nome="Petrobras", setor_perfil="Petróleo/Gás", ativo=True))
    db.add(Watchlist(ticker="ITSA4", nome="Itaúsa", setor_perfil="Seguros", nota="minha nota",
                     ativo=False))
    db.commit()
    yield db
    db.close()
    app.dependency_overrides.pop(get_db, None)


def _como(nome):
    return AsyncClient(transport=ASGITransport(app=app), base_url="https://test",
                       headers={"Authorization": f"Bearer {criar_access_token(nome)}"})


async def _lote(cliente, tickers, **extra):
    r = await cliente.post("/watchlist/lote", json={"tickers": tickers, **extra})
    assert r.status_code == 202, r.text
    final = (await cliente.get(f"/watchlist/lote/{r.json()['id']}")).json()
    assert final["concluido"] is True
    return {i["ticker"]: i for i in final["itens"]}


@pytest.mark.asyncio
async def test_leitor_ve_a_lista_mas_nao_busca_nem_adiciona(sessao):
    async with _como("bia") as bia, _como("leo") as leo:
        assert (await leo.get("/watchlist")).status_code == 200
        assert (await leo.get("/watchlist/buscar", params={"q": "itau"})).status_code == 403
        assert (await leo.post("/watchlist/lote", json={"tickers": ["BBSE3"]})).status_code == 403
        lote = (await bia.post("/watchlist/lote", json={"tickers": ["BBSE3"]})).json()["id"]
        assert (await leo.get(f"/watchlist/lote/{lote}")).status_code == 403
    async with AsyncClient(transport=ASGITransport(app=app), base_url="https://test") as anonimo:
        assert (await anonimo.post("/watchlist/lote", json={"tickers": ["BBSE3"]})).status_code == 401
        assert (await anonimo.get("/watchlist/buscar", params={"q": "itau"})).status_code == 401


@pytest.mark.asyncio
async def test_lote_misto_uma_falha_nao_derruba_as_outras(sessao):
    async with _como("ana") as ana:
        r = await _lote(ana, ["PETR4", "KLBN11", "ZZZZ3", "VALE3", "nada!", "ITSA4", "bbse3.sa"])
    assert {t: i["status"] for t, i in r.items()} == {
        "PETR4": "ja_existia", "KLBN11": "erro", "ZZZZ3": "nao_encontrada",
        "VALE3": "erro",                            # existe na B3, mas o Yahoo não respondeu
        "NADA!": "nao_encontrada", "ITSA4": "reativada", "BBSE3": "adicionada"}
    assert r["BBSE3"]["analise"] == r["ITSA4"]["analise"] == "pronta"
    assert (r["BBSE3"]["score"], r["BBSE3"]["sinal"]) == (7.5, "BUY")
    assert r["PETR4"]["analise"] is None
    # só as que entraram ganham snapshot
    assert {s.ticker for s in sessao.query(Snapshot)} == {"BBSE3", "ITSA4"}
    assert {w.ticker for w in sessao.query(Watchlist).filter(Watchlist.ativo)} == {
        "PETR4", "ITSA4", "BBSE3"}


@pytest.mark.asyncio
async def test_duplicados_no_lote_e_reenvio(sessao):
    async with _como("bia") as bia:
        r = await _lote(bia, ["BBSE3", "bbse3", " BBSE3.SA "])
        assert list(r) == ["BBSE3"] and r["BBSE3"]["status"] == "adicionada"
        assert (await _lote(bia, ["BBSE3"]))["BBSE3"]["status"] == "ja_existia"
    assert sessao.query(Watchlist).filter(Watchlist.ticker == "BBSE3").count() == 1
    assert sessao.query(Snapshot).count() == 1


@pytest.mark.asyncio
async def test_excluir_e_readicionar_reativa_preservando_dados(sessao):
    async with _como("ana") as ana:
        await _lote(ana, ["ITSA4"])
        w = sessao.query(Watchlist).filter(Watchlist.ticker == "ITSA4").one()
        assert (w.ativo, w.setor_perfil, w.nota, w.nome) == (True, "Seguros", "minha nota", "Itaúsa")
        assert (await ana.delete("/watchlist/ITSA4")).status_code == 200
        sessao.expire_all()
        assert sessao.query(Watchlist).filter(Watchlist.ticker == "ITSA4").one().ativo is False
        r = await _lote(ana, ["ITSA4"], setor_perfil="Bancos/Fin.", nota="nova")
        assert r["ITSA4"]["status"] == "reativada"
        sessao.expire_all()
        w = sessao.query(Watchlist).filter(Watchlist.ticker == "ITSA4").one()
        assert (w.ativo, w.setor_perfil, w.nota) == (True, "Bancos/Fin.", "nova")


@pytest.mark.asyncio
async def test_limites_do_lote(sessao):
    async with _como("ana") as ana:
        for corpo in ([], ["", " "], [f"AAA{chr(65 + i)}3" for i in range(21)]):
            assert (await ana.post("/watchlist/lote", json={"tickers": corpo})).status_code == 400
        assert (await ana.get("/watchlist/lote/nao-existe")).status_code == 404


@pytest.mark.asyncio
async def test_fila_cheia_recusa_sem_perder_os_outros(sessao, monkeypatch):
    monkeypatch.setattr(watchlist_service, "_disparar", lambda *a: None)    # nunca termina
    async with _como("ana") as ana:
        codigos = [(await ana.post("/watchlist/lote", json={"tickers": ["BBSE3"]})).status_code
                   for _ in range(4)]
    assert codigos == [202, 202, 202, 429]


@pytest.mark.asyncio
async def test_busca_informa_o_que_ja_esta_na_lista(sessao):
    async with _como("ana") as ana:
        async def situacao(q):
            r = await ana.get("/watchlist/buscar", params={"q": q})
            return {a["ticker"]: a["situacao"] for a in r.json()["resultados"]}
        assert (await situacao("petrobras"))["PETR4"] == "ativa"
        itau = await situacao("Itaú")
        assert itau["ITSA4"] == "inativa" and itau["ITUB4"] is None
        assert await situacao("x") == {}


@pytest.mark.asyncio
async def test_setor_usa_o_tipo_da_b3_para_desempatar(sessao):
    async with _como("ana") as ana:
        r = await _lote(ana, ["ALOS3", "BTLG11", "SAPR11"])
    assert {t: i["setor_perfil"] for t, i in r.items()} == {
        "ALOS3": "Shopping", "BTLG11": "FII", "SAPR11": "Energia"}


@pytest.mark.asyncio
async def test_analise_avulsa_nao_gera_alerta_nem_scan_completo(sessao, monkeypatch):
    ontem = date.today() - timedelta(days=1)
    sessao.add(Snapshot(ticker="ITSA4", data=ontem, sinal="HOLD"))     # viraria NOVO_BUY
    sessao.commit()
    chamadas = []
    monkeypatch.setattr(alertas_service, "gerar_alertas", lambda *a: chamadas.append("alertas"))
    monkeypatch.setattr(scanner, "rodar_scan", lambda *a: chamadas.append("scan"))
    async with _como("ana") as ana:
        assert (await _lote(ana, ["ITSA4"]))["ITSA4"]["analise"] == "pronta"
    assert chamadas == [] and sessao.query(Alerta).count() == 0


@pytest.mark.asyncio
async def test_scan_do_dia_nao_e_pulado_por_causa_da_analise_avulsa(sessao, monkeypatch):
    scans = []

    def _scan(db):
        scans.append(1)
        return [_resultado("PETR4.SA"), _resultado("BBSE3.SA")]
    monkeypatch.setattr(rota_scan, "rodar_scan", _scan)
    monkeypatch.setattr(alertas_service, "gerar_alertas", lambda *a: None)
    async with _como("ana") as ana:
        await _lote(ana, ["BBSE3"])
        r = (await ana.get("/scan/latest")).json()
        assert {x["ticker"] for x in r["resultados"]} == {"PETR4", "BBSE3"}
        await ana.get("/scan/latest")               # agora já houve scan hoje
    assert len(scans) == 1


@pytest.mark.asyncio
async def test_sem_dados_ou_erro_na_analise_mantem_a_empresa(sessao, monkeypatch):
    def _analise(ticker_sa, label=None):
        if ticker_sa == "BBSE3.SA":
            raise RuntimeError("yahoo fora")
        return None
    monkeypatch.setattr(scanner, "_analisar_ticker", _analise)
    async with _como("ana") as ana:
        r = await _lote(ana, ["BBSE3", "SAPR11"])
    assert (r["BBSE3"]["status"], r["BBSE3"]["analise"]) == ("adicionada", "erro")
    assert (r["SAPR11"]["status"], r["SAPR11"]["analise"]) == ("adicionada", "sem_dados")
    assert sessao.query(Snapshot).count() == 0


@pytest.mark.asyncio
async def test_api_responde_enquanto_o_lote_roda(sessao, monkeypatch):
    """Com a thread de verdade: o POST volta na hora e o andamento aparece."""
    import threading
    liberar, original = threading.Event(), watchlist_service.validar_yf

    def _lento(tk):
        liberar.wait(10)
        return original(tk)
    threads = []

    def _disparar(*a):
        threads.append(threading.Thread(target=watchlist_service._processar, args=a, daemon=True))
        threads[0].start()
    monkeypatch.setattr(watchlist_service, "validar_yf", _lento)
    monkeypatch.setattr(watchlist_service, "_disparar", _disparar)
    async with _como("ana") as ana:
        lote = (await ana.post("/watchlist/lote", json={"tickers": ["BBSE3"]})).json()
        assert lote["concluido"] is False
        assert (await ana.get("/health")).status_code == 200
        assert (await ana.get(f"/watchlist/lote/{lote['id']}")).json()["concluido"] is False
        liberar.set()
        threads[0].join(10)
        final = (await ana.get(f"/watchlist/lote/{lote['id']}")).json()
    assert final["concluido"] and final["itens"][0]["status"] == "adicionada"
