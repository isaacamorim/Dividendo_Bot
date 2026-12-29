import os

import pytest
from httpx import ASGITransport, AsyncClient

from backend.main import app

# Só do ambiente/.env (o import do app carrega o .env). Nunca escrever senha aqui.
ADMIN_PW = os.getenv("ADMIN_PASSWORD")
precisa_senha = pytest.mark.skipif(not ADMIN_PW, reason="defina ADMIN_PASSWORD no .env")


def _client():
    return AsyncClient(transport=ASGITransport(app=app), base_url="https://test")


@precisa_senha
@pytest.mark.asyncio
async def test_scan_latest_autenticado_nao_vazio():
    async with _client() as ac:
        await ac.post("/auth/login", json={"username": "isaac", "password": ADMIN_PW})
        r = await ac.get("/scan/latest")
        assert r.status_code == 200
        assert len(r.json()["resultados"]) > 0


@precisa_senha
@pytest.mark.asyncio
async def test_scan_historico_tem_serie():
    async with _client() as ac:
        await ac.post("/auth/login", json={"username": "isaac", "password": ADMIN_PW})
        r = await ac.get("/scan/historico/PETR4")
        assert r.status_code == 200
        assert "serie" in r.json()
