"""
backend/services/scanner.py — Ponte entre a API e o core do scanner.

Reusa os blocos existentes (get_fundamentos, dados técnicos, analisar_ativo)
replicando o merge que o main.py faz em analisar(), mas SEM printing nem o
estado global DEMO_MODE do CLI. Roda sempre ao vivo.
"""

from __future__ import annotations

import logging
from datetime import date

from sqlalchemy.dialects.postgresql import insert

from analysis.dividend_analysis import analisar_ativo
from config.settings import WATCHLIST_COMPLETA
from data import market_data
from data.fundamentals import com_preco_recente, get_fundamentos
from data.market_data import get_dados_tecnicos_completos, get_preco_atual

from backend.models.snapshot import Snapshot

logger = logging.getLogger("dividend_bot.scanner")

_CAMPOS_UPSERT = (
    "preco", "ma200", "preco_justo", "upside", "dy", "roe", "pl",
    "score", "sinal", "estrategia", "setor_perfil", "div_estimado",
    "divida_ebitda", "payout", "eps_growth",
)


def _analisar_ticker(ticker_sa: str, label_watchlist: str = None):
    fund = get_fundamentos(ticker_sa)
    tec = get_dados_tecnicos_completos(ticker_sa) or {}
    fund = com_preco_recente(fund, get_preco_atual(ticker_sa), tec.get("preco"))
    for campo in ("eps_growth", "beta", "momentum_12m", "momentum_3m"):
        if tec.get(campo) is not None and fund.get(campo) is None:
            fund[campo] = tec[campo]
    fund["ticker"] = ticker_sa.upper().replace(".SA", "")
    if fund.get("delisted"):
        return None
    return analisar_ativo(fund, tec, label_watchlist=label_watchlist)


def _watchlist_do_banco(db) -> list:
    """[(ticker_sa, setor_perfil_label)] dos ativos ativos. [] se vazia/erro → fallback."""
    try:
        from backend.models.watchlist import Watchlist
        rows = (db.query(Watchlist.ticker, Watchlist.setor_perfil)
                  .filter(Watchlist.ativo.is_(True))
                  .order_by(Watchlist.setor_perfil, Watchlist.ticker).all())
        return [(r[0].upper().replace(".SA", "") + ".SA", r[1]) for r in rows]
    except Exception as e:                          # noqa: BLE001
        logger.warning("watchlist do banco indisponivel, usando settings: %s", e)
        return []


def rodar_scan(db=None, watchlist: list | None = None) -> list:
    """Roda o scan ao vivo. Fonte dos tickers: arg explícito > watchlist do banco
    > WATCHLIST_COMPLETA (fallback). Nunca levanta — pula ticker que falhar.
    Do banco vem o label de perfil escolhido na UI, que orienta o score."""
    pares = None                                    # [(ticker_sa, label|None)]
    if watchlist is not None:
        pares = [(t, None) for t in watchlist]
    elif db is not None:
        pares = _watchlist_do_banco(db)
    if not pares:
        pares = [(t, None) for t in WATCHLIST_COMPLETA]

    resultados = []
    for ticker, label in pares:
        try:
            r = _analisar_ticker(ticker, label)
            if r:
                resultados.append(r)
        except Exception as e:                     # noqa: BLE001 — resiliência por ativo
            logger.warning("scan %s falhou: %s", ticker, e)
    return resultados


def _linha_snapshot(r: dict, dia: date) -> dict:
    f = r.get("fundamentos", {}) or {}
    v = r.get("valuation", {}) or {}
    t = r.get("tecnico", {}) or {}
    return {
        "ticker": r["ticker"], "data": dia,
        "preco": f.get("preco"), "ma200": t.get("ma_longa"),
        "preco_justo": v.get("preco_justo"),
        "upside": v.get("upside"), "dy": f.get("dy"), "roe": f.get("roe"),
        "pl": f.get("pl"), "score": r.get("score"), "sinal": r.get("sinal"),
        "estrategia": r.get("estrategia"), "setor_perfil": r.get("setor_perfil"),
        "div_estimado": v.get("div_estimado"),
        "divida_ebitda": f.get("divida_ebitda"), "payout": f.get("payout"),
        "eps_growth": f.get("eps_growth"),
    }


# (ticker, dia) analisados avulsos hoje, fora do scan completo (ver analisar_e_salvar).
_avulsos: set = set()


def avulsos_de(dia: date) -> list:
    return [tk for tk, d in list(_avulsos) if d == dia]


def analisar_e_salvar(db, ticker: str, label_watchlist: str | None = None) -> dict | None:
    """Analisa UM ativo e grava o snapshot de hoje, sem gerar alertas: quem alerta é o
    scan completo. None se não houver dados."""
    ticker_sa = ticker.upper().replace(".SA", "") + ".SA"
    # O histórico fica em memória enquanto a API vive (até o vazio de uma falha).
    for chave in [c for c in list(market_data._cache_hist) if c[0] == ticker_sa]:
        market_data._cache_hist.pop(chave, None)
    r = _analisar_ticker(ticker_sa, label_watchlist)
    if not r:
        return None
    dia = date.today()
    # Marca antes de gravar: /scan/latest não pode tomar este snapshot pelo scan do dia.
    _avulsos.add((r["ticker"], dia))
    _upsert_snapshots(db, [r], dia)
    return r


def salvar_snapshots(db, resultados: list, dia: date | None = None) -> int:
    """Grava os snapshots do scan completo e gera os alertas. Retorna nº de linhas."""
    dia = dia or date.today()
    n = _upsert_snapshots(db, resultados, dia)
    if n:
        _avulsos.clear()
        _gerar_alertas_seguro(db, resultados, dia)
    return n


def _upsert_snapshots(db, resultados: list, dia: date) -> int:
    """Upsert de um snapshot por ticker/dia (UNIQUE ticker,data). Retorna nº de linhas."""
    linhas = [_linha_snapshot(r, dia) for r in resultados]
    if not linhas:
        return 0
    stmt = insert(Snapshot).values(linhas)
    stmt = stmt.on_conflict_do_update(
        index_elements=["ticker", "data"],
        set_={c: getattr(stmt.excluded, c) for c in _CAMPOS_UPSERT},
    )
    db.execute(stmt)
    db.commit()
    return len(linhas)


def _gerar_alertas_seguro(db, resultados: list, dia: date):
    """Gera alertas após salvar. Import tardio (evita ciclo) e nunca derruba o scan."""
    try:
        from backend.services.alertas_service import gerar_alertas
        gerar_alertas(db, resultados, dia)
    except Exception as e:                          # noqa: BLE001 — alerta é best-effort
        logger.warning("geracao de alertas falhou: %s", e)
