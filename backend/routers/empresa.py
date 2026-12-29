"""
backend/routers/empresa.py — Página de detalhes de uma empresa (só leitura, JWT).

GET /empresa/{ticker}                 preço, indicadores, valuation, análise, técnico
                                      e a posição do próprio usuário
GET /empresa/{ticker}/precos?periodo= série para o gráfico (1m, 6m, 1a, 5a, max) + Ibovespa
GET /empresa/{ticker}/comparacao?periodo= R$ 1.000 na empresa x CDI, IPCA e índices
                                      (1a, 2a, 5a, 10a)
GET /empresa/{ticker}/balancos            resultados, histórico de indicadores, checklist,
                                      acionistas (CVM)
GET /empresa/{ticker}/comunicados     fatos relevantes e avisos entregues à CVM

Endpoints `def` de propósito: o yfinance é lento e aqui roda no threadpool.
"""

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from data import b3_catalogo

from backend.db import get_db
from backend.deps import usuario_db
from backend.models.user import User
from backend.services import balancos_service, comparacao_service, empresa_service

router = APIRouter(prefix="/empresa", tags=["empresa"])


def _codigo(ticker: str) -> str:
    tk = b3_catalogo.limpar_codigo(ticker)
    if not b3_catalogo.codigo_valido(tk):
        raise HTTPException(status_code=400, detail=(
            "Código inválido. Use o código da B3, como PETR4 ou HGLG11"))
    return tk


def _periodo(periodo: str, aceitos) -> None:
    if periodo not in aceitos:
        raise HTTPException(status_code=400, detail=(
            f"Período inválido. Use um destes: {', '.join(aceitos)}"))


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
    _periodo(periodo, empresa_service.PERIODOS)
    try:
        return empresa_service.precos(db, tk, periodo)
    except empresa_service.EmpresaNaoEncontrada:
        raise _nao_encontrada(tk)


@router.get("/{ticker}/comparacao")
def comparacao(ticker: str, periodo: str = Query("5a"), db: Session = Depends(get_db),
               user: User = Depends(usuario_db)):
    tk = _codigo(ticker)
    _periodo(periodo, comparacao_service.PERIODOS)
    try:
        return comparacao_service.comparacao(db, tk, periodo)
    except empresa_service.EmpresaNaoEncontrada:
        raise _nao_encontrada(tk)


@router.get("/{ticker}/balancos")
def balancos(ticker: str, db: Session = Depends(get_db), user: User = Depends(usuario_db)):
    tk = _codigo(ticker)
    try:
        return balancos_service.balancos(db, tk)
    except empresa_service.EmpresaNaoEncontrada:
        raise _nao_encontrada(tk)


@router.get("/{ticker}/comunicados")
def comunicados(ticker: str, limite: int = Query(20, ge=1, le=100),
                db: Session = Depends(get_db), user: User = Depends(usuario_db)):
    tk = _codigo(ticker)
    try:
        return balancos_service.comunicados(db, tk, limite)
    except empresa_service.EmpresaNaoEncontrada:
        raise _nao_encontrada(tk)
