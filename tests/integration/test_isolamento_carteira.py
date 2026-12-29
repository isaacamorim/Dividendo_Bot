"""Cada usuário só enxerga a própria carteira. Banco SQLite em memória (não toca no real)."""

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from backend.db import Base, get_db
from backend.main import app
from backend.models.alerta import Alerta
from backend.models.user import User
from backend.security import criar_access_token
from backend.services import alertas_service, carteira_service

POS = {"ticker": "PETR4", "preco_compra": 30.0, "quantidade": 10, "data_compra": "2026-01-10"}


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

    app.dependency_overrides[get_db] = _db
    monkeypatch.setattr(carteira_service, "get_preco_atual", lambda t: 20.0)   # -33% → stop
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


@pytest.mark.asyncio
async def test_carteiras_isoladas(sessao):
    async with _como("ana") as ana, _como("bia") as bia:
        pos = (await ana.post("/carteira/posicao", json=POS)).json()["id"]
        await ana.post("/carteira/dividendo", json={
            "ticker": "PETR4", "valor_por_acao": 1.0, "data_pagamento": "2026-02-10"})

        assert (await ana.get("/carteira")).json()["total_investido"] == 300
        vazia = await bia.get("/carteira")                      # nem o admin vaza
        assert vazia.status_code == 200 and vazia.json()["posicoes"] == []
        assert (await bia.get("/carteira/dividendos")).json() == []

        # dividendo da bia não conta as ações da ana
        d = await bia.post("/carteira/dividendo", json={
            "ticker": "PETR4", "valor_por_acao": 1.0, "data_pagamento": "2026-02-10"})
        assert d.json()["quantidade"] == 0

        assert (await bia.delete(f"/carteira/posicao/{pos}")).status_code == 404
        assert (await ana.delete(f"/carteira/posicao/{pos}")).status_code == 200


@pytest.mark.asyncio
async def test_admin_nao_ve_carteira_alheia_e_leitor_edita_a_sua(sessao):
    async with _como("leo") as leo, _como("ana") as ana:
        pos = await leo.post("/carteira/posicao", json=POS)
        assert pos.status_code == 201
        assert (await ana.get("/carteira")).json()["posicoes"] == []
        assert (await ana.delete(f"/carteira/posicao/{pos.json()['id']}")).status_code == 404


@pytest.mark.asyncio
async def test_alertas_por_dono(sessao):
    async with _como("ana") as ana, _como("bia") as bia, _como("leo") as leo:
        await ana.post("/carteira/posicao", json=POS)
        await bia.post("/carteira/posicao", json=POS)
        sessao.add(Alerta(ticker="VALE3", tipo="NOVO_BUY", mensagem="comum", lido=False))
        sessao.commit()
        alertas_service.gerar_alertas(sessao, [])
        alertas_service.gerar_alertas(sessao, [])               # não duplica no dia

        async def tipos(c):
            return sorted(a["tipo"] for a in (await c.get("/alertas")).json()["alertas"])
        # o mesmo ticker alerta os dois donos
        assert await tipos(ana) == ["NOVO_BUY", "STOP_LOSS"]
        assert await tipos(bia) == ["NOVO_BUY", "STOP_LOSS"]
        assert await tipos(leo) == ["NOVO_BUY"]

        # leo não consegue marcar como lido o alerta da ana, nem em lote
        id_ana = [a["id"] for a in (await ana.get("/alertas")).json()["alertas"]
                  if a["tipo"] == "STOP_LOSS"][0]
        await leo.post(f"/alertas/{id_ana}/lido")
        await leo.post("/alertas/marcar-todos-lidos")
        assert (await ana.get("/alertas")).json()["total_nao_lidos"] == 1


@pytest.mark.asyncio
async def test_excluir_usuario_com_carteira_e_bloqueado(sessao):
    async with _como("ana") as ana, _como("bia") as bia:
        await bia.post("/carteira/posicao", json=POS)
        ids = {u["username"]: u["id"] for u in (await ana.get("/users")).json()["users"]}
        assert (await ana.delete(f"/users/{ids['bia']}")).status_code == 400
        assert (await ana.delete(f"/users/{ids['leo']}")).status_code == 200


@pytest.mark.asyncio
async def test_sem_login_401(sessao):
    async with AsyncClient(transport=ASGITransport(app=app), base_url="https://test") as c:
        for rota in ("/carteira", "/carteira/dividendos", "/alertas"):
            assert (await c.get(rota)).status_code == 401
        assert (await c.post("/carteira/posicao", json=POS)).status_code == 401
        assert (await c.post("/alertas/marcar-todos-lidos")).status_code == 401


@pytest.mark.asyncio
async def test_stop_e_take_avisam_so_ao_cruzar(sessao, monkeypatch):
    async with _como("ana") as ana:
        pos = (await ana.post("/carteira/posicao", json=POS)).json()["id"]    # PM 30

        async def scan(preco):
            monkeypatch.setattr(carteira_service, "get_preco_atual", lambda t: preco)
            alertas_service.gerar_alertas(sessao, [])
            tipos = [a["tipo"] for a in (await ana.get("/alertas")).json()["alertas"]]
            return tipos.count("STOP_LOSS"), tipos.count("TAKE_PROFIT")

        assert await scan(30.0) == (0, 0)
        assert await scan(27.0) == (1, 0)      # -10%: cruzou o stop
        assert await scan(26.0) == (1, 0)      # segue abaixo: silêncio
        assert await scan(27.75) == (1, 0)     # -7,5%: ainda dentro da folga
        assert await scan(27.0) == (1, 0)      # vaivém no limite não repete
        assert await scan(None) == (1, 0)      # sem cotação não conta como recuperação
        assert await scan(27.0) == (1, 0)
        assert await scan(29.0) == (1, 0)      # recuperou
        assert await scan(27.0) == (2, 0)      # caiu de novo: avisa
        assert await scan(37.5) == (2, 1)      # +25%: take
        assert await scan(38.0) == (2, 1)

        # saiu da carteira e voltou: avisa de novo
        await ana.delete(f"/carteira/posicao/{pos}")
        assert await scan(38.0) == (2, 1)
        await ana.post("/carteira/posicao", json=POS)
        assert await scan(38.0) == (2, 2)
