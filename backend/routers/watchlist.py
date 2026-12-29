"""
backend/routers/watchlist.py — Gestão da watchlist pela UI (protegido por JWT).

GET    /watchlist              lista todos os ativos + perfis disponíveis
GET    /watchlist/buscar?q=    sugestões por nome ou código (lista local da B3)
GET    /watchlist/validar/{tk} valida no yfinance e detecta setor (sem inserir)
POST   /watchlist              adiciona (valida + detecta setor)
POST   /watchlist/lote         adiciona várias em segundo plano e analisa só as novas
GET    /watchlist/lote/{id}    andamento e resultado por empresa
PUT    /watchlist/{ticker}     atualiza setor_perfil / nota / ativo
DELETE /watchlist/{ticker}     soft delete (ativo = FALSE, preserva histórico)
"""

from __future__ import annotations

from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from config.settings import PERFIS_SETOR
from data import b3_catalogo

from backend.db import get_db
from backend.deps import EDITORES, requer_papel, usuario_atual
from backend.models.watchlist import Watchlist
from backend.services import watchlist_service

router = APIRouter(prefix="/watchlist", tags=["watchlist"],
                   dependencies=[Depends(usuario_atual)])

# Leitor só lê a lista; validar/adicionar/editar/remover exige operador+.
_editor = Depends(requer_papel(*EDITORES))

# Labels de perfil p/ o dropdown do front (sem o "Geral" default).
_PERFIS_LABELS = sorted({p["label"] for k, p in PERFIS_SETOR.items() if k != "default"})


class WatchlistCreate(BaseModel):
    ticker: str
    setor_perfil: Optional[str] = None
    nota: Optional[str] = None


class WatchlistUpdate(BaseModel):
    setor_perfil: Optional[str] = None
    nota: Optional[str] = None
    ativo: Optional[bool] = None


class LoteCreate(BaseModel):
    tickers: List[str] = Field(max_length=500)
    setor_perfil: Optional[str] = Field(default=None, max_length=30)   # None = detectar
    nota: Optional[str] = None


def _limpo(t: str) -> str:
    return (t or "").upper().replace(".SA", "").strip()


def _serialize(w: Watchlist) -> dict:
    return {
        "ticker": w.ticker, "nome": w.nome, "setor": w.setor,
        "setor_perfil": w.setor_perfil, "ativo": bool(w.ativo),
        "adicionado_em": w.adicionado_em.isoformat() if w.adicionado_em else None,
        "nota": w.nota,
    }


@router.get("")
def listar(db: Session = Depends(get_db)):
    ativos = db.query(Watchlist).order_by(Watchlist.setor_perfil, Watchlist.ticker).all()
    return {"ativos": [_serialize(w) for w in ativos], "total": len(ativos),
            "perfis": _PERFIS_LABELS}


@router.get("/buscar", dependencies=[_editor])
def buscar(q: str = Query(max_length=80), db: Session = Depends(get_db)):
    """Sugestões da lista local, dizendo quais já estão na watchlist. Sem rede."""
    achados = b3_catalogo.buscar(q)
    situacao = dict(db.query(Watchlist.ticker, Watchlist.ativo)
                      .filter(Watchlist.ticker.in_([a["ticker"] for a in achados])).all())
    for a in achados:
        ativo = situacao.get(a["ticker"])
        a["situacao"] = None if a["ticker"] not in situacao else "ativa" if ativo else "inativa"
    return {"resultados": achados}


@router.post("/lote", status_code=202, dependencies=[_editor])
def adicionar_lote(body: LoteCreate):
    tickers = b3_catalogo.codigos_unicos(body.tickers)
    if not tickers:
        raise HTTPException(status_code=400, detail="Escolha pelo menos uma empresa")
    if len(tickers) > watchlist_service.MAX_LOTE:
        raise HTTPException(status_code=400, detail=(
            f"Adicione no máximo {watchlist_service.MAX_LOTE} empresas por vez"))
    try:
        return watchlist_service.iniciar_lote(tickers, body.setor_perfil, body.nota)
    except watchlist_service.FilaCheia:
        raise HTTPException(status_code=429, detail=(
            "Já há empresas sendo adicionadas. Espere terminar e tente de novo"))


@router.get("/lote/{lote_id}", dependencies=[_editor])
def andamento_lote(lote_id: str):
    lote = watchlist_service.obter_lote(lote_id)
    if lote is None:
        raise HTTPException(status_code=404, detail="Andamento não encontrado")
    return lote


@router.get("/validar/{ticker}", dependencies=[_editor])
def validar(ticker: str):
    tk = _limpo(ticker)
    if not tk:
        raise HTTPException(status_code=400, detail="Ticker vazio")
    info = watchlist_service.validar_yf(tk)
    if info is None:
        return {"valido": False, "ticker": tk}
    return {"valido": True, "ticker": tk, "nome": info["nome"],
            "setor": info["setor_yf"], "setor_perfil": info["setor_perfil"],
            "setor_detectado": info["setor_yf"] is not None}


@router.post("", dependencies=[_editor])
def adicionar(body: WatchlistCreate, db: Session = Depends(get_db)):
    tk = _limpo(body.ticker)
    if not tk:
        raise HTTPException(status_code=400, detail="Ticker vazio")
    info = watchlist_service.validar_yf(tk)
    if info is None:
        raise HTTPException(status_code=400, detail="Ticker não encontrado na B3")
    setor_perfil = body.setor_perfil or info["setor_perfil"]

    existente = db.query(Watchlist).filter(Watchlist.ticker == tk).first()
    if existente:
        # Ticker é UNIQUE: reativa/atualiza em vez de duplicar.
        existente.ativo = True
        existente.setor_perfil = setor_perfil
        existente.nome = existente.nome or info["nome"]
        existente.setor = existente.setor or info["setor_yf"]
        if body.nota is not None:
            existente.nota = body.nota
        db.commit()
        db.refresh(existente)
        return _serialize(existente)

    novo = Watchlist(ticker=tk, nome=info["nome"], setor=info["setor_yf"],
                     setor_perfil=setor_perfil, nota=body.nota, ativo=True)
    db.add(novo)
    db.commit()
    db.refresh(novo)
    return _serialize(novo)


@router.put("/{ticker}", dependencies=[_editor])
def atualizar(ticker: str, body: WatchlistUpdate, db: Session = Depends(get_db)):
    w = db.query(Watchlist).filter(Watchlist.ticker == _limpo(ticker)).first()
    if not w:
        raise HTTPException(status_code=404, detail="Ticker não está na watchlist")
    if body.setor_perfil is not None:
        w.setor_perfil = body.setor_perfil
    if body.nota is not None:
        w.nota = body.nota
    if body.ativo is not None:
        w.ativo = body.ativo
    db.commit()
    db.refresh(w)
    return _serialize(w)


@router.delete("/{ticker}", dependencies=[_editor])
def remover(ticker: str, db: Session = Depends(get_db)):
    w = db.query(Watchlist).filter(Watchlist.ticker == _limpo(ticker)).first()
    if not w:
        raise HTTPException(status_code=404, detail="Ticker não está na watchlist")
    w.ativo = False                                 # soft delete — preserva histórico
    db.commit()
    return {"ok": True, "ticker": w.ticker}
