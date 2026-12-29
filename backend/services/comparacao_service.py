"""
backend/services/comparacao_service.py — "Se você tivesse investido R$ 1.000":
a empresa contra CDI, IPCA e índices. Só leitura.

Tudo com proventos reinvestidos (preços ajustados), nas mesmas datas e a partir da mesma
base. O Yahoo não tem histórico de IFIX, IDIV e SMLL: no lugar entram os fundos que os
seguem, e o nome da série diz isso. CDI e IPCA vêm da API pública do Banco Central.
"""

from __future__ import annotations

import json
import logging
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta
from urllib.error import HTTPError
from urllib.request import urlopen

from backend.services import empresa_service as emp

logger = logging.getLogger("dividend_bot.comparacao")

PERIODOS = {"1a": 12, "2a": 24, "5a": 60, "10a": 120}
_INDICES = (("IBOV", "Ibovespa", emp.IBOV), ("IDIV", "Dividendos (fundo DIVO11)", "DIVO11.SA"),
            ("SMLL", "Small caps (fundo SMAL11)", "SMAL11.SA"),
            ("IFIX", "Fundos imobiliários (fundo XFIX11)", "XFIX11.SA"),
            ("SP500", "S&P 500 em reais (fundo IVVB11)", "IVVB11.SA"))
_SGS = "https://api.bcb.gov.br/dados/serie/bcdata.sgs.{}/dados?formato=json&dataInicial={}&dataFinal={}"
_CDI, _IPCA = 12, 433
_TTL_BCB_S = 12 * 60 * 60


# ── Cálculo puro ─────────────────────────────────────────────────────────────

def datas_do_grafico(datas: list, meses: int) -> list:
    """Base + último pregão de cada semana (de cada mês, acima de 5 anos)."""
    datas = datas[emp._inicio(datas, meses):]
    grupo = (lambda d: (d.year, d.month)) if meses > 60 else (lambda d: d.isocalendar()[:2])
    return [d for i, d in enumerate(datas)
            if i in (0, len(datas) - 1) or grupo(d) != grupo(datas[i + 1])]


def indice_cdi(taxas: list) -> list:
    """[(dia, % do dia)] → série de nível. A taxa de um dia só rende no seguinte."""
    serie, nivel = [], 100.0
    for d, taxa in taxas:
        serie.append((d, nivel, None))
        nivel *= 1 + taxa / 100
    return serie + ([(taxas[-1][0] + timedelta(days=1), nivel, None)] if taxas else [])


def indice_ipca(taxas: list) -> list:
    """[(1º dia do mês, % do mês)] → série de nível; o mês conta quando termina."""
    if not taxas:
        return []
    serie, nivel = [(taxas[0][0], 100.0, None)], 100.0
    for d, taxa in taxas:
        nivel *= 1 + taxa / 100
        serie.append(((d.replace(day=28) + timedelta(days=4)).replace(day=1), nivel, None))
    return serie


def em_reais(serie_usd: list, dolar: list) -> list:
    cambio = [x for x in dolar if x[1]]
    saida, i = [], -1
    for d, preco, _ in serie_usd:
        while i + 1 < len(cambio) and cambio[i + 1][0] <= d:
            i += 1
        if preco and i >= 0:
            saida.append((d, preco * cambio[i][1], None))
    return saida


# ── Fontes ───────────────────────────────────────────────────────────────────

def _bcb(codigo: int, inicio: date, fim: date) -> list:
    """[(data, taxa)]. [] se falhar. Séries diárias aceitam no máximo 10 anos por pedido."""
    def buscar():
        saida, de = [], inicio
        try:
            while de <= fim:
                ate = min(fim, de + timedelta(days=5 * 365))
                url = _SGS.format(codigo, de.strftime("%d/%m/%Y"), ate.strftime("%d/%m/%Y"))
                try:
                    with urlopen(url, timeout=10) as r:             # noqa: S310 — URL fixa
                        linhas = json.load(r)
                except HTTPError as e:
                    if e.code != 404:
                        raise
                    linhas = []          # 404 = nada publicado ainda neste pedaço
                saida += [(datetime.strptime(x["data"], "%d/%m/%Y").date(), float(x["valor"]))
                          for x in linhas]
                de = ate + timedelta(days=1)
        except Exception as e:                      # noqa: BLE001 — comparação é opcional
            logger.warning("Banco Central, serie %s: %s", codigo, e)
            return []
        return saida
    return emp._uma_vez(("bcb", codigo, inicio), buscar, lambda v: not v, _TTL_BCB_S)


def _e_petroleo(db, tk: str) -> bool:
    from config.settings import resolver_perfil
    w = emp._na_watchlist(db, tk)
    label = w.setor_perfil if w else None
    db.close()
    fund = emp._fundamentos(tk + ".SA") or {}
    return resolver_perfil(tk, fund.get("setor"), label)[0] == "petroleo"


def comparacao(db, tk: str, periodo: str) -> dict:
    db.close()                           # sem prender conexão durante os downloads
    meses = PERIODOS[periodo]
    longo = "2y" if meses == 12 else "max"
    serie = emp._serie(tk + ".SA", longo)
    resposta = {"ticker": tk, "periodo": periodo, "inicio": None, "series": [], "avisos": []}
    if not serie:
        emp.exigir_conhecida(db, tk)
        resposta["avisos"].append(
            "Não consegui o histórico de preços agora. Tente de novo em alguns minutos.")
        return resposta

    datas = datas_do_grafico([x[0] for x in serie if x[1]], meses)
    iso = [d.isoformat() for d in datas]
    if datas[0] > emp._menos_meses(datas[-1], meses) + timedelta(days=7):
        resposta["avisos"].append("A empresa tem menos histórico que o período pedido: "
                                  f"a comparação começa em {emp._br(datas[0])}.")
    # Início no dia 1 do mês: chave de cache igual para todas as empresas, e o IPCA é mensal.
    de = datas[0].replace(day=1)
    fontes = [("CDI", "CDI", lambda: indice_cdi(_bcb(_CDI, de, datas[-1]))),
              ("IPCA", "Inflação (IPCA)", lambda: indice_ipca(_bcb(_IPCA, de, datas[-1])))]
    fontes += [(c, n, lambda y=y: emp._serie(y, longo)) for c, n, y in _INDICES]
    if _e_petroleo(db, tk):
        fontes.append(("BRENT", "Petróleo Brent em reais",
                       lambda: em_reais(emp._serie("BZ=F", longo), emp._serie("BRL=X", longo))))
    with ThreadPoolExecutor(4) as pool:
        baixadas = list(pool.map(lambda f: f[2](), fontes))

    faltou = []
    for (codigo, nome), s in zip([(tk, tk)] + [f[:2] for f in fontes], [serie] + baixadas):
        pontos = emp.acumulado(s, iso)
        if not pontos:                   # falhou ou a série começa depois do período
            faltou.append(nome)
            continue
        final = pontos[-1]["variacao_pct"]
        resposta["series"].append({"codigo": codigo, "nome": nome, "variacao_pct": final,
                                   "valor_final_1000": round(1000 * (1 + final / 100), 2),
                                   "pontos": pontos})
    resposta["inicio"] = iso[0]
    if faltou:
        resposta["avisos"].append("Sem dados para comparar neste período: " + ", ".join(faltou) + ".")
    return emp._sem_nan(resposta)
