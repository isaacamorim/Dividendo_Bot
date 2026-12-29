"""
data/market_data.py — Preços, médias móveis, momentum e beta via yfinance.

Exporta:
  get_preco_atual(ticker)              → float | None
  get_historico(ticker, period)        → DataFrame (vazio em caso de falha)
  get_dados_tecnicos_completos(ticker) → dict ({} em caso de falha)

Nunca levanta exceção — falhas de rede/dados retornam vazio e o chamador decide.
"""

import logging
import time

import pandas as pd
import yfinance as yf

from config.settings import MA_CURTA, MA_LONGA

logging.getLogger("yfinance").setLevel(logging.CRITICAL)

# Evita baixar o mesmo histórico 2x no mesmo scan. Precisa de validade porque a API
# fica dias no ar e o scan diário roda no mesmo processo.
# {(ticker, period): (vence_em, DataFrame)}, com vence_em em time.monotonic().
_cache_hist = {}
_TTL_PRECO_S = 5 * 60            # períodos em dias ("5d"): preço da carteira e do stop/take
_TTL_HISTORICO_S = 2 * 60 * 60   # períodos longos: médias, momentum e backtest


def _ttl(period: str) -> int:
    return _TTL_PRECO_S if period.endswith("d") else _TTL_HISTORICO_S


def _guardar(chave: tuple, df: pd.DataFrame):
    agora = time.monotonic()
    # list(): outra thread da API pode mexer no dict durante a varredura.
    for velha, (vence_em, _) in list(_cache_hist.items()):
        if agora >= vence_em:
            _cache_hist.pop(velha, None)
    _cache_hist[chave] = (agora + _ttl(chave[1]), df)


def get_historico(ticker: str, period: str = "5y") -> pd.DataFrame:
    """Histórico de preços ajustados. DataFrame vazio se falhar."""
    chave = (ticker, period)
    guardado = _cache_hist.get(chave)
    if guardado and time.monotonic() < guardado[0]:
        return guardado[1]
    try:
        df = yf.Ticker(ticker).history(period=period, auto_adjust=True)
        if df is None:
            df = pd.DataFrame()
    except Exception:
        df = pd.DataFrame()
    if not df.empty:                 # falha não fica guardada: a próxima chamada tenta de novo
        _guardar(chave, df)
    return df


def get_preco_atual(ticker: str):
    """Último fechamento disponível. None se falhar."""
    df = get_historico(ticker, period="5d")
    if df.empty or "Close" not in df:
        return None
    return round(float(df["Close"].iloc[-1]), 2)


def tecnicos_do_fechamento(close: pd.Series) -> dict:
    """Médias, tendência, momentum e suporte/resistência (90d) de uma série diária de
    fechamentos. Só cálculo, sem rede. {} se houver menos de 30 pregões."""
    if len(close) < 30:
        return {}
    preco = float(close.iloc[-1])

    ma_c = float(close.rolling(MA_CURTA).mean().iloc[-1]) if len(close) >= MA_CURTA else None
    ma_l = float(close.rolling(MA_LONGA).mean().iloc[-1]) if len(close) >= MA_LONGA else None

    mom_12m = round((preco / float(close.iloc[-252]) - 1) * 100, 1) if len(close) >= 252 else None
    mom_3m  = round((preco / float(close.iloc[-63])  - 1) * 100, 1) if len(close) >= 63  else None

    janela_90d = close.iloc[-90:]
    return {
        "preco":          round(preco, 2),
        "ma_curta":       round(ma_c, 2) if ma_c is not None else None,
        "ma_longa":       round(ma_l, 2) if ma_l is not None else None,
        "tendencia_alta": (ma_c > ma_l) if (ma_c is not None and ma_l is not None) else None,
        "momentum_12m":   mom_12m,
        "momentum_3m":    mom_3m,
        "suporte":        round(float(janela_90d.min()), 2),
        "resistencia":    round(float(janela_90d.max()), 2),
    }


def get_dados_tecnicos_completos(ticker: str) -> dict:
    """
    MA50/MA200, tendência, momentum 12m/3m, suporte/resistência (90d),
    beta e eps_growth (via .info, quando disponíveis).
    """
    df = get_historico(ticker, period="2y")
    if df.empty or "Close" not in df or len(df) < 30:
        return {}

    tecnicos = tecnicos_do_fechamento(df["Close"].squeeze())

    # beta e eps_growth vêm do .info — frequentemente ausentes p/ B3 (ver README).
    # Ausência NÃO penaliza: o score renormaliza os pesos.
    beta = eps_growth = None
    try:
        info = yf.Ticker(ticker).info or {}
        beta = info.get("beta")
        eg   = info.get("earningsGrowth")
        if eg is not None and abs(eg) < 10:          # sanity: descarta escala absurda
            eps_growth = round(eg * 100, 1)
    except Exception:
        pass

    return dict(tecnicos, beta=beta, eps_growth=eps_growth)
