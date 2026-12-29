"""
backend/routers/proventos.py — Histórico de proventos e acompanhamento da carteira (JWT).

GET /proventos/carteira   o que o usuário logado recebeu, a renda estimada e o que
                          parece faltar registrar (sempre da PRÓPRIA carteira)
GET /proventos/{ticker}   histórico de proventos de um ativo

Só leitura: quem registra um recebimento é POST /carteira/dividendo.
"""

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from data.b3_catalogo import codigo_valido, limpar_codigo

from backend.db import get_db
from backend.deps import usuario_db
from backend.models.user import User
from backend.services import proventos_service

router = APIRouter(prefix="/proventos", tags=["proventos"])


# Antes de /{ticker}, senão "carteira" seria lida como código de ativo.
@router.get("/carteira")
def carteira(db: Session = Depends(get_db), user: User = Depends(usuario_db)):
    return proventos_service.proventos_carteira(db, user.id)


@router.get("/{ticker}", dependencies=[Depends(usuario_db)])
def ativo(ticker: str):
    tk = limpar_codigo(ticker)
    if not codigo_valido(tk):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Ativo nao encontrado")
    return proventos_service.proventos_ativo(tk)
