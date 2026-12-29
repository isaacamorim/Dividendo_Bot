"""
backend/routers/alertas.py — Alertas do painel (protegidos por JWT).

Cada usuário vê os alertas do scan (user_id NULL, comuns a todos, inclusive o
estado de lido) + os da própria carteira.

GET  /alertas                      lista (100 mais recentes) + total_nao_lidos
POST /alertas/{id}/lido            marca um como lido
POST /alertas/marcar-todos-lidos   marca todos como lidos
"""

from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy import func, or_
from sqlalchemy.orm import Session

from backend.db import get_db
from backend.deps import usuario_db
from backend.models.alerta import Alerta
from backend.models.user import User

router = APIRouter(prefix="/alertas", tags=["alertas"])


def _visiveis(user: User):
    return or_(Alerta.user_id.is_(None), Alerta.user_id == user.id)


def _serialize(a: Alerta) -> dict:
    return {
        "id": a.id, "ticker": a.ticker, "tipo": a.tipo, "mensagem": a.mensagem,
        "score": float(a.score) if a.score is not None else None,
        "sinal": a.sinal, "lido": bool(a.lido),
        "created_at": a.created_at.isoformat() if a.created_at else None,
    }


@router.get("")
def listar(db: Session = Depends(get_db), user: User = Depends(usuario_db)):
    alertas = db.query(Alerta).filter(_visiveis(user)).order_by(Alerta.created_at.desc()).limit(100).all()
    nao_lidos = (db.query(func.count(Alerta.id))
                   .filter(_visiveis(user), Alerta.lido.is_(False)).scalar()) or 0
    return {"alertas": [_serialize(a) for a in alertas], "total_nao_lidos": nao_lidos}


@router.post("/marcar-todos-lidos")
def marcar_todos_lidos(db: Session = Depends(get_db), user: User = Depends(usuario_db)):
    (db.query(Alerta).filter(_visiveis(user), Alerta.lido.is_(False))
       .update({"lido": True}, synchronize_session=False))
    db.commit()
    return {"ok": True}


@router.post("/{alerta_id}/lido")
def marcar_lido(alerta_id: int, db: Session = Depends(get_db),
                user: User = Depends(usuario_db)):
    (db.query(Alerta).filter(_visiveis(user), Alerta.id == alerta_id)
       .update({"lido": True}, synchronize_session=False))
    db.commit()
    return {"ok": True}
