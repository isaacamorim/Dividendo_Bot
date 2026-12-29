"""
backend/routers/empresa.py — Página de detalhes de uma empresa (só leitura, JWT).

GET /empresa/{ticker}                 preço, indicadores, valuation, análise, técnico
                                      e a posição do próprio usuário
GET /empresa/{ticker}/precos?periodo= série para o gráfico (1m, 6m, 1a, 5a, max) + Ibovespa

Endpoints `def` de propósito: o yfinance é lento e aqui roda no threadpool.
"""

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from data import b3_catalogo

from backend.db import get_db
from backend.deps import usuario_db
from backend.models.user import User
from backend.services import empresa_service

router = APIRouter(prefix="/empresa", tags=["empresa"])


def _codigo(ticker: str) -> str:
    tk = b3_catalogo.limpar_codigo(ticker)
    if not b3_catalogo.codigo_valido(tk):
        raise HTTPException(status_code=400, detail=(
            "Código inválido. Use o código da B3, como PETR4 ou HGLG11"))
    return tk


def _nao_encontrada(tk: str) -> HTTPException:
    return HTTPException(status_code=404, detail=f"Não encontrei {tk} na B3. Confira o código")


@router.get("/{ticker}")
def detalhes(ticker: str, db: Session = Depends(get_db), user: User = Depends(usuario_db)):
    tk = _codigo(ticker)
    try:
        return empresa_service.detalhes(db, user.id, tk)
    except empresa_service.EmpresaNaoEncontrada:
        raise _nao_encontrada(tk)


@router.get("/{ticker}/precos")
def precos(ticker: str, periodo: str = Query("1a"), db: Session = Depends(get_db),
           user: User = Depends(usuario_db)):
    tk = _codigo(ticker)
    if periodo not in empresa_service.PERIODOS:
        raise HTTPException(status_code=400, detail=(
            f"Período inválido. Use um destes: {', '.join(empresa_service.PERIODOS)}"))
    try:
        return empresa_service.precos(db, tk, periodo)
    except empresa_service.EmpresaNaoEncontrada:
        raise _nao_encontrada(tk)
