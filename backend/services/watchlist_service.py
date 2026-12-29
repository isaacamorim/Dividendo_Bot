"""
backend/services/watchlist_service.py — Adição de empresas à watchlist, uma ou várias.

O yfinance leva alguns segundos por ativo, então o lote roda numa thread à parte e a
tela acompanha por GET /watchlist/lote/{id}. O andamento fica em memória: vale porque
a API roda com um worker só. Se ela reiniciar, perde-se o andamento, não o que já foi
gravado no banco.
"""

from __future__ import annotations

import logging
import threading
import uuid
from typing import Optional

from config.settings import resolver_perfil
from data import b3_catalogo

from backend import db as banco
from backend.models.watchlist import Watchlist

logger = logging.getLogger("dividend_bot.watchlist")

MAX_LOTE = 20                   # ~3s por ativo: 20 já dá um minuto
MAX_NA_FILA = 3                 # lotes esperando ou rodando ao mesmo tempo
_GUARDADOS = 20                 # lotes lembrados para consulta

_lotes: dict = {}
_trava = threading.Lock()       # protege _lotes
_um_por_vez = threading.Lock()  # um lote por vez, para não ser bloqueado pelo Yahoo


class FilaCheia(Exception):
    pass


def _perfil_label(tk: str, setor_yf: Optional[str]) -> str:
    """Setor/perfil detectado. O Yahoo usa 'Real Estate' para FII e para empresa de
    shopping/imóveis, e às vezes não traz setor de FII: o tipo na B3 desempata."""
    label = resolver_perfil(tk, setor_yf)[1]["label"]
    b3 = b3_catalogo.ativo_da_b3(tk)
    if b3 and b3["tipo"] == "FII":
        return "FII"
    if b3 and label == "FII":
        return "Shopping"
    return label


def validar_yf(tk: str) -> Optional[dict]:
    """Confere se o ticker existe na B3 e detecta nome/setor. None se não existe."""
    try:
        import yfinance as yf
        t = yf.Ticker(tk + ".SA")
        try:
            preco = t.fast_info.last_price
        except Exception:                           # noqa: BLE001
            preco = None
        if not preco:
            return None
        nome = setor_yf = None
        try:
            info = t.info or {}
            nome = info.get("longName") or info.get("shortName")
            setor_yf = info.get("sector")
        except Exception:                           # noqa: BLE001
            pass
        # Cortes = tamanho das colunas (o Postgres recusa texto maior).
        return {"preco": round(float(preco), 2), "nome": nome[:100] if nome else None,
                "setor_yf": setor_yf[:50] if setor_yf else None,
                "setor_perfil": _perfil_label(tk, setor_yf)}
    except Exception:                               # noqa: BLE001
        return None


def _adicionar(db, item: dict, setor_perfil: Optional[str], nota: Optional[str]) -> None:
    """Valida e grava um ativo; o resultado vai em item["status"]."""
    tk = item["ticker"]
    if not b3_catalogo.codigo_valido(tk):
        item["status"] = "nao_encontrada"
        return
    w = db.query(Watchlist).filter(Watchlist.ticker == tk).first()
    if w and w.ativo:
        item.update(status="ja_existia", nome=w.nome, setor_perfil=w.setor_perfil)
        return
    info = validar_yf(tk)
    if info is None:
        if b3_catalogo.ativo_da_b3(tk):             # existe na B3: o problema é a consulta
            item.update(status="erro", detalhe="O Yahoo não trouxe dados agora. Tente de novo.")
        else:
            item["status"] = "nao_encontrada"
        return
    if w:                                           # readicionar reativa (ticker é UNIQUE)
        w.ativo = True
        w.setor_perfil = setor_perfil or w.setor_perfil or info["setor_perfil"]
        w.nome = w.nome or info["nome"]
        w.setor = w.setor or info["setor_yf"]
        if nota:
            w.nota = nota
        status = "reativada"
    else:
        w = Watchlist(ticker=tk, nome=info["nome"], setor=info["setor_yf"], nota=nota,
                      setor_perfil=setor_perfil or info["setor_perfil"], ativo=True)
        db.add(w)
        status = "adicionada"
    db.commit()
    item.update(status=status, nome=w.nome, setor_perfil=w.setor_perfil, analise="na_fila")


def _analisar(db, item: dict) -> None:
    from backend.services.scanner import analisar_e_salvar
    r = analisar_e_salvar(db, item["ticker"], item["setor_perfil"])
    if r is None:
        item["analise"] = "sem_dados"
    else:
        item.update(analise="pronta", score=r.get("score"), sinal=r.get("sinal"))


def _processar(lote: dict, setor_perfil: Optional[str], nota: Optional[str]) -> None:
    """Primeiro adiciona todos (resultado rápido), depois analisa os que entraram.
    Cada passo tem a própria proteção: um ativo com erro não derruba os outros."""
    try:
        with _um_por_vez:
            db = banco.SessionLocal()
            try:
                for item in lote["itens"]:
                    item["status"] = "verificando"
                    try:
                        _adicionar(db, item, setor_perfil, nota)
                    except Exception as e:          # noqa: BLE001
                        db.rollback()
                        logger.warning("adicionar %s falhou: %s", item["ticker"], e)
                        item.update(status="erro", detalhe="Não consegui adicionar. Tente de novo.")
                for item in lote["itens"]:
                    if item["analise"] != "na_fila":
                        continue
                    item["analise"] = "analisando"
                    try:
                        _analisar(db, item)
                    except Exception as e:          # noqa: BLE001
                        db.rollback()
                        logger.warning("analisar %s falhou: %s", item["ticker"], e)
                        item["analise"] = "erro"
            finally:
                db.close()
    except Exception as e:                          # noqa: BLE001
        logger.exception("lote da watchlist falhou: %s", e)
        for item in lote["itens"]:
            if item["status"] in ("na_fila", "verificando"):
                item.update(status="erro", detalhe="Não consegui adicionar. Tente de novo.")
    finally:
        lote["concluido"] = True


def _disparar(*args) -> None:
    # daemon: um lote em andamento não segura o restart da API.
    threading.Thread(target=_processar, args=args, daemon=True, name="watchlist-lote").start()


def iniciar_lote(tickers: list, setor_perfil: Optional[str] = None,
                 nota: Optional[str] = None) -> dict:
    lote = {
        "id": uuid.uuid4().hex, "concluido": False,
        "itens": [{"ticker": t, "status": "na_fila", "detalhe": None, "nome": None,
                   "setor_perfil": None, "analise": None, "score": None, "sinal": None}
                  for t in tickers],
    }
    with _trava:
        if sum(not x["concluido"] for x in _lotes.values()) >= MAX_NA_FILA:
            raise FilaCheia
        for antigo in [i for i, x in _lotes.items() if x["concluido"]][:-_GUARDADOS]:
            del _lotes[antigo]
        _lotes[lote["id"]] = lote
    _disparar(lote, setor_perfil, nota)
    return lote


def obter_lote(lote_id: str) -> Optional[dict]:
    return _lotes.get(lote_id)
