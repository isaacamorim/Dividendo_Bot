"""
backend/services/empresa_service.py — Dados da página de detalhes de uma empresa.

Só leitura: não grava no banco, não cria snapshot nem alerta. Score, sinal, preço justo
e indicadores técnicos vêm das funções do core que o scan usa.

Preços AJUSTADOS por proventos (e desdobramentos), como no scan. O ajuste só mexe no
passado: o último fechamento é o preço de tela. Preço, variação do dia, faixa de 52
semanas e gráfico saem da mesma série, então não se contradizem. Consequências:
  - valores antigos ficam abaixo da cotação que se via na época;
  - a variação de um período inclui os proventos, o que torna justa a comparação com o
    Ibovespa (índice que também os reinveste);
  - a faixa de 52 semanas usa fechamentos ajustados e difere da de sites que usam
    máxima/mínima do pregão.

pandas, yfinance e modelos do banco são importados dentro das funções: a parte de
cálculo puro é testada no CI, que não tem nada disso.
"""

from __future__ import annotations

import calendar
import logging
import math
import threading
import time
from bisect import bisect_right
from datetime import date, datetime, timedelta, timezone
from itertools import accumulate

from config.settings import MA_CURTA, MA_LONGA
from data import b3_catalogo

logger = logging.getLogger("dividend_bot.empresa")

IBOV = "^BVSP"
PERIODOS = {"1m": 1, "6m": 6, "1a": 12, "5a": 60, "max": None}     # em meses
_JANELAS = {"1m": 1, "3m": 3, "6m": 6, "12m": 12, "24m": 24}       # rentabilidade
_BRT = timezone(timedelta(hours=-3))
_DIAS_ANALISE_VELHA = 7
_DIAS_COTACAO_VELHA = 10

_TTL_FALHA_S = 60               # Yahoo fora: não insiste a cada clique
_TTL_COMPLEMENTO_S = 2 * 60 * 60


class EmpresaNaoEncontrada(Exception):
    pass


# ─────────────────────────────────────────────────────────────────────────────
#  Cálculo puro. Série = [(date, fechamento | None, volume | None)] em ordem de data
# ─────────────────────────────────────────────────────────────────────────────

def _num(x, casas: int | None = None):
    """float finito ou None (NaN/Infinity não são JSON e quebrariam a tela)."""
    try:
        v = float(x)
    except (TypeError, ValueError):
        return None
    if not math.isfinite(v):
        return None
    return v if casas is None else round(v, casas)


def _positivo(x):
    v = _num(x)
    return v if v is not None and v > 0 else None


def _sem_nan(x):
    if isinstance(x, dict):
        return {k: _sem_nan(v) for k, v in x.items()}
    if isinstance(x, list):
        return [_sem_nan(v) for v in x]
    if isinstance(x, float) and not math.isfinite(x):
        return None
    return x


def _menos_meses(d: date, meses: int) -> date:
    total = d.year * 12 + d.month - 1 - meses
    ano, mes = total // 12, total % 12 + 1
    return date(ano, mes, min(d.day, calendar.monthrange(ano, mes)[1]))


def _pct(atual, base):
    return round((atual / base - 1) * 100, 2) if atual is not None and base else None


def juntar(longa: list, curta: list) -> list:
    """Atualiza a série longa (até 2h em cache) com os últimos dias (5 min em cache).
    Se um provento foi descontado entre os dois downloads, traz a longa para a mesma base."""
    antes = {d: c for d, c, _ in longa if c}
    # O último dia da curta pode estar em pregão: não serve para comparar.
    fator = next((c / antes[d] for d, c, _ in curta[:-1] if c and d in antes), 1.0)
    if abs(fator - 1) > 0.0005:
        longa = [(d, c * fator if c else c, v) for d, c, v in longa]
    dias = {x[0]: x for x in longa}
    for x in curta:
        if x[1] or x[0] not in dias:
            dias[x[0]] = x
    return [dias[d] for d in sorted(dias)]


def variacao_do_dia(serie: list):
    """% do último fechamento sobre o do pregão anterior. None se o anterior faltar."""
    i = next((i for i in range(len(serie) - 1, -1, -1) if serie[i][1]), 0)
    return _pct(serie[i][1], serie[i - 1][1]) if i > 0 else None


def medias(fechamentos: list, janela: int) -> list:
    soma = [0.0, *accumulate(fechamentos)]
    return [None if i < janela else (soma[i] - soma[i - janela]) / janela
            for i in range(1, len(soma))]


def _inicio(datas: list, meses: int | None) -> int:
    """Índice do pregão que serve de base: o último até a data de corte."""
    if meses is None:
        return 0
    return max(0, bisect_right(datas, _menos_meses(datas[-1], meses)) - 1)


def rentabilidade(serie: list) -> dict:
    """% em cada janela, com proventos. None se a empresa não tem histórico para ela."""
    validos = [x for x in serie if x[1]]
    datas = [x[0] for x in validos]
    saida = {}
    for nome, meses in _JANELAS.items():
        saida[nome] = None
        if datas:
            i = _inicio(datas, meses)
            # Folga: o download de 2 anos começa no primeiro pregão DEPOIS do corte.
            if datas[i] <= _menos_meses(datas[-1], meses) + timedelta(days=7):
                saida[nome] = _pct(validos[-1][1], validos[i][1])
    return saida


def montar_pontos(serie: list, periodo: str) -> dict:
    """Pontos do gráfico. Médias calculadas nos pregões diários, com o histórico anterior
    ao período, ANTES de reduzir. Até 1a, um ponto por dia; 5a, por semana; max, por
    semana ou, acima de 10 anos, por mês (vale o último pregão do intervalo e o volume é
    a soma dele)."""
    validos = [x for x in serie if x[1]]
    if not validos:
        return {"intervalo": "dia", "variacao_pct": None, "faixa": None, "pontos": []}
    datas = [x[0] for x in validos]
    fechamentos = [x[1] for x in validos]
    curta, longa = medias(fechamentos, MA_CURTA), medias(fechamentos, MA_LONGA)
    ini, fim = _inicio(datas, PERIODOS[periodo]), len(validos) - 1

    intervalo = "dia"
    if periodo in ("5a", "max"):
        intervalo = "mes" if (datas[-1] - datas[ini]).days > 3660 else "semana"
    grupo = {"dia": lambda d: d, "semana": lambda d: d.isocalendar()[:2],
             "mes": lambda d: (d.year, d.month)}[intervalo]

    pontos, volume = [], None
    for i in range(ini, fim + 1):
        if validos[i][2] is not None:
            volume = (volume or 0) + validos[i][2]
        # O primeiro fica sempre: é a base da variação do período.
        if i in (ini, fim) or grupo(datas[i]) != grupo(datas[i + 1]):
            pontos.append({"data": datas[i].isoformat(), "fechamento": round(fechamentos[i], 4),
                           "volume": None if volume is None else int(volume),
                           "ma50": _num(curta[i], 4), "ma200": _num(longa[i], 4)})
            volume = None
    return {"intervalo": intervalo, "variacao_pct": _pct(fechamentos[fim], fechamentos[ini]),
            "faixa": {"min": round(min(fechamentos[ini:]), 2),     # todos os dias, não só os pontos
                      "max": round(max(fechamentos[ini:]), 2)},
            "pontos": pontos}


def acumulado(serie: list, datas_iso: list) -> list:
    """Variação acumulada (%) do índice nas datas do gráfico, a partir da primeira."""
    validos = [x for x in serie if x[1]]
    dias = [x[0] for x in validos]
    saida, base = [], None
    for iso in datas_iso:
        i = bisect_right(dias, date.fromisoformat(iso)) - 1
        if i < 0:
            return []                    # o índice começa depois: não há base comparável
        base = base or validos[i][1]
        saida.append({"data": iso, "variacao_pct": _pct(validos[i][1], base)})
    return saida


def indicadores_extras(comp: dict | None, preco_base, preco, pvp, fii: bool) -> dict:
    """Indicadores complementares a partir dos valores brutos do Yahoo.

    `preco_base` é o preço da época dos fundamentos (até 24h): valor de mercado e
    múltiplos são trazidos para o preço atual. Zero em margem ou EBITDA é como o Yahoo
    diz "não se aplica" (bancos), então vira None."""
    comp = comp or {}
    n = {k: _num(v) for k, v in comp.items()}
    pct = {k: (round(n[k] * 100, 2) if n.get(k) else None)
           for k in ("margem_bruta", "margem_ebitda", "margem_operacional",
                     "margem_liquida", "roa", "crescimento_receita")}
    if fii:                              # receita contábil de FII não gera margem útil
        pct.update(dict.fromkeys(("margem_bruta", "margem_ebitda", "margem_operacional",
                                  "margem_liquida")))

    fator = preco / preco_base if preco and preco_base else 1.0
    mercado = _positivo(n.get("valor_mercado"))
    mercado_hoje = mercado * fator if mercado else None
    # Balanço em dólar (há empresas assim) não se divide por preço em real.
    mesma_moeda = bool(comp.get("moeda")) and comp.get("moeda") == comp.get("moeda_balanco")
    valores = {k: (n.get(k) if mesma_moeda else None)
               for k in ("receita", "lucro", "ebitda", "divida_bruta", "caixa")}
    receita, ebitda = _positivo(valores["receita"]), _positivo(valores["ebitda"])
    # Sem EBITDA é banco: a "dívida" do Yahoo é a captação dos clientes, não endividamento.
    com_divida = fii or ebitda is not None
    divida, caixa = ((valores["divida_bruta"], valores["caixa"]) if com_divida
                     else (None, None))
    liquida = divida - caixa if divida is not None and caixa is not None else None
    firma = n.get("valor_firma") if mesma_moeda else None
    firma_hoje = firma + mercado_hoje - mercado if firma and mercado else None
    volume = _positivo(n.get("volume_medio"))
    dp = n.get("divida_patrimonio")

    return {
        "vpa": round(preco / pvp, 2) if preco and pvp else None,
        "psr": round(mercado_hoje / receita, 2) if mercado_hoje and receita else None,
        "ev_ebitda": round(firma_hoje / ebitda, 2) if firma_hoje and ebitda else None,
        **pct,
        "liquidez_corrente": _num(n.get("liquidez_corrente"), 2),
        "divida_liquida_ebitda":
            round(liquida / ebitda, 2) if liquida is not None and ebitda else None,
        "divida_bruta_patrimonio": round(dp / 100, 2) if dp is not None else None,
        "valor_mercado": _num(mercado_hoje, 0),
        "receita_12m": valores["receita"], "lucro_12m": valores["lucro"],
        "ebitda_12m": ebitda, "divida_bruta": divida, "caixa": caixa,
        "divida_liquida": liquida,
        "volume_financeiro_medio": round(volume * preco) if volume and preco else None,
    }


# ─────────────────────────────────────────────────────────────────────────────
#  Yahoo, sempre pelas funções (e caches) do core
# ─────────────────────────────────────────────────────────────────────────────

# A tela pede detalhes e preços ao mesmo tempo: a trava faz o segundo pedido esperar o
# download do primeiro e achar o cache pronto. Número fixo para não crescer com o uso.
_travas = [threading.Lock() for _ in range(64)]
_memo: dict = {}                         # {chave: (vence_em, valor)}


def _uma_vez(chave: tuple, buscar, falhou, ttl_ok: float = 0):
    """Roda buscar() uma vez por chave. Falha fica lembrada por _TTL_FALHA_S; sucesso só
    se ttl_ok > 0 (histórico e fundamentos já têm cache próprio)."""
    with _travas[hash(chave) % len(_travas)]:
        guardado = _memo.get(chave)
        if guardado and time.monotonic() < guardado[0]:
            return guardado[1]
        valor = buscar()
        ttl = _TTL_FALHA_S if falhou(valor) else ttl_ok
        agora = time.monotonic()
        for velha, (vence_em, _) in list(_memo.items()):
            if agora >= vence_em:
                _memo.pop(velha, None)
        if ttl:
            _memo[chave] = (agora + ttl, valor)
        return valor


def _baixar(ticker_sa: str, periodo: str) -> list:
    from data import market_data
    df = _uma_vez(("hist", ticker_sa, periodo),
                  lambda: market_data.get_historico(ticker_sa, periodo), lambda d: d.empty)
    if df.empty or "Close" not in df:
        return []
    volumes = df["Volume"].tolist() if "Volume" in df else [None] * len(df)
    return [(i.date(), _positivo(c), _num(v))
            for i, c, v in zip(df.index, df["Close"].tolist(), volumes)]


def _serie(ticker_sa: str, longo: str = "2y") -> list:
    """Série diária ajustada. "2y" cobre 1 ano de gráfico mais os 200 pregões da MA200 e é
    o mesmo download do scan. [] se não houver nenhum fechamento."""
    curta = _baixar(ticker_sa, "5d")
    longa = _baixar(ticker_sa, longo)
    if not longa and curta and longo != "max":
        longa = _baixar(ticker_sa, "max")          # recém-listada: o Yahoo pode recusar "2y"
    serie = juntar(longa, curta)
    return serie if any(x[1] for x in serie) else []


def _consultado_em(ticker_sa: str) -> str:
    """Hora em que o preço foi baixado (pode ter vindo do cache)."""
    from data import market_data
    idade = 0.0
    for periodo in ("5d", "2y", "max"):
        guardado = market_data._cache_hist.get((ticker_sa, periodo))
        if guardado:
            idade = max(0.0, market_data._ttl(periodo) - (guardado[0] - time.monotonic()))
            break
    return (datetime.now(_BRT) - timedelta(seconds=idade)).isoformat(timespec="seconds")


def _fundamentos(ticker_sa: str) -> dict | None:
    from data import fundamentals

    def buscar():
        try:
            f = fundamentals.get_fundamentos(ticker_sa)
        except Exception as e:                      # noqa: BLE001 — preço NaN levanta
            logger.warning("fundamentos de %s falharam: %s", ticker_sa, e)
            return None
        return f if f and not f.get("delisted") and _positivo(f.get("preco")) else None
    return _uma_vez(("fund", ticker_sa), buscar, lambda f: f is None)


def _analisar(ticker_sa: str, fund: dict, preco, serie: list, label) -> dict:
    """Mesmo cálculo de scanner._analisar_ticker, sobre a série já baixada."""
    import pandas as pd

    from analysis.dividend_analysis import analisar_ativo
    from data import fundamentals, market_data

    tec = market_data.tecnicos_do_fechamento(
        pd.Series([x[1] for x in serie if x[1]], dtype=float))
    fund = dict(fundamentals.com_preco_recente(fund, preco), ticker=ticker_sa[:-3])
    if tec and (fund.get("beta") is None or fund.get("eps_growth") is None):
        # Segunda leitura do .info, como no scan (que aceita beta negativo por ela).
        extra = _uma_vez(("beta", ticker_sa),
                         lambda: market_data.get_dados_tecnicos_completos(ticker_sa),
                         lambda t: not t, _TTL_COMPLEMENTO_S)
        tec.update(beta=_num(extra.get("beta")), eps_growth=_num(extra.get("eps_growth")))
    for campo in ("eps_growth", "beta", "momentum_12m", "momentum_3m"):
        if tec.get(campo) is not None and fund.get(campo) is None:
            fund[campo] = tec[campo]
    return analisar_ativo(fund, tec, label_watchlist=label)


# ─────────────────────────────────────────────────────────────────────────────
#  Banco (só leitura)
# ─────────────────────────────────────────────────────────────────────────────

def _na_watchlist(db, tk: str):
    from backend.models.watchlist import Watchlist
    return db.query(Watchlist).filter(Watchlist.ticker == tk).first()


def _ultimo_snapshot(db, tk: str):
    from backend.models.snapshot import Snapshot
    return (db.query(Snapshot).filter(Snapshot.ticker == tk)
              .order_by(Snapshot.data.desc()).first())


def exigir_conhecida(db, tk: str) -> None:
    """Sem preço no Yahoo: ou ele está fora, ou o código não existe."""
    if not (b3_catalogo.ativo_da_b3(tk) or _na_watchlist(db, tk) or _ultimo_snapshot(db, tk)):
        raise EmpresaNaoEncontrada(tk)


def _minha_posicao(carteira, tk: str, preco) -> dict | None:
    p = next((p for p in carteira.resumo({tk: preco})["posicoes"] if p["ticker"] == tk), None)
    if not p or not p["qtd"]:
        return None
    # Sem cotação o resumo usa o preço médio, o que daria um "0%" inventado.
    return {"qtd": p["qtd"], "pm": p["pm"], "investido": p["investido"],
            "atual": p["atual"] if preco else None,
            "rentabilidade_pct": p["rent_pct"] if preco else None,
            "dividendos": p["dividendos"],
            "rent_total_pct": p["rent_total"] if preco else None}


# ─────────────────────────────────────────────────────────────────────────────
#  Respostas
# ─────────────────────────────────────────────────────────────────────────────

_INDICADORES = ("dy", "pl", "pvp", "roe", "lpa", "payout", "divida_ebitda",
                "eps_growth", "beta")


def _br(d: date) -> str:
    return d.strftime("%d/%m/%Y")


def _aviso_cotacao_velha(serie: list) -> list:
    ultimo = max(x[0] for x in serie if x[1])
    if (datetime.now(_BRT).date() - ultimo).days <= _DIAS_COTACAO_VELHA:
        return []
    return [f"A última negociação encontrada é de {_br(ultimo)}."]


def detalhes(db, user_id: int, tk: str) -> dict:
    from backend.services.carteira_service import _carteira_do_banco
    from backend.services.watchlist_service import _perfil_label

    w = _na_watchlist(db, tk)
    snap = _ultimo_snapshot(db, tk)
    carteira = _carteira_do_banco(db, user_id)
    db.close()                           # devolve a conexão antes da parte lenta (Yahoo)

    b3 = b3_catalogo.ativo_da_b3(tk)
    ticker_sa = tk + ".SA"
    avisos = []
    serie = _serie(ticker_sa)
    tem_posicao = any(p["ticker"] == tk and p["qtd"] for p in carteira.posicoes())
    if not (serie or b3 or w or snap or tem_posicao):
        raise EmpresaNaoEncontrada(tk)
    fund = _fundamentos(ticker_sa)

    # ── Preço ────────────────────────────────────────────────────────────────
    snap_preco = _positivo(snap.preco) if snap else None
    atualizado_em = None
    validos = [x for x in serie if x[1]]
    if validos:
        preco = round(validos[-1][1], 2)
        atualizado_em = _consultado_em(ticker_sa)
        avisos += _aviso_cotacao_velha(serie)
    elif fund:
        preco = fund["preco"]
        avisos.append("Não consegui o histórico de preços agora. "
                      "O preço mostrado pode ter até um dia.")
    elif snap_preco:
        preco = snap_preco
        atualizado_em = datetime(snap.data.year, snap.data.month, snap.data.day,
                                 tzinfo=_BRT).isoformat()
        avisos.append("Não consegui consultar o Yahoo agora. "
                      f"Os números são da análise de {_br(snap.data)}.")
    else:
        preco = None
        avisos.append("Não consegui consultar o Yahoo agora. Tente de novo em alguns minutos.")

    # ── Indicadores, preço justo e técnico ───────────────────────────────────
    label = w.setor_perfil if w and w.setor_perfil else _perfil_label(
        tk, fund.get("setor") if fund else None)
    if snap and not (w or fund):
        label = snap.setor_perfil or label
    r = _analisar(ticker_sa, fund, preco, serie, label) if fund else None
    if r:
        ind, val, tec = r["fundamentos"], r["valuation"], r["tecnico"]
        perfil = r["setor_perfil"]
    else:
        ind, val, tec = _do_snapshot(snap, preco)
        tec = _tecnico_da_serie(validos) or tec
        perfil = snap.setor_perfil if snap and snap.setor_perfil else label
        if snap and validos:
            avisos.append("Não consegui os indicadores agora. "
                          f"Eles são da análise de {_br(snap.data)}.")
        elif validos:
            avisos.append("Não consegui os indicadores desta empresa agora.")
    if validos and not tec:
        avisos.append("A empresa tem poucos pregões: ainda não dá para calcular as médias.")

    tipo = {"Ação": "ACAO", "FII": "FII"}.get(b3["tipo"]) if b3 else None
    if tipo is None and perfil == "FII":
        tipo = "FII"

    # ── Análise: a do último scan (a mesma do painel) ou, sem ela, a de agora ─
    hoje = date.today()
    analise = None
    if snap and snap.score is not None:
        analise = {"score": _num(snap.score), "sinal": snap.sinal,
                   "estrategia": snap.estrategia, "data": snap.data.isoformat(),
                   "origem": "scan"}
    if r and (analise is None or (hoje - snap.data).days > _DIAS_ANALISE_VELHA):
        analise = {"score": r["score"], "sinal": r["sinal"], "estrategia": r["estrategia"],
                   "data": hoje.isoformat(), "origem": "agora"}
    elif analise and validos and (hoje - snap.data).days > _DIAS_ANALISE_VELHA:
        avisos.append(f"A nota mostrada é de {_br(snap.data)}.")

    ano = [x[1] for x in validos if x[0] >= _menos_meses(validos[-1][0], 12)]
    alta = tec.get("tendencia_alta")
    return _sem_nan({
        "ticker": tk,
        "nome": (w.nome if w else None) or (b3["nome"] if b3 else None)
                or (fund.get("nome") if fund else None),
        "setor": (fund.get("setor") if fund else None) or (w.setor if w else None),
        "setor_perfil": perfil, "tipo": tipo,
        "na_watchlist": bool(w and w.ativo),
        "preco": preco, "variacao_dia_pct": variacao_do_dia(serie),
        "atualizado_em": atualizado_em,
        "faixa_52s": {"min": round(min(ano), 2) if ano else None,
                      "max": round(max(ano), 2) if ano else None},
        "indicadores": {c: _num(ind.get(c)) for c in _INDICADORES},
        "indicadores_extras": indicadores_extras(
            fund.get("complemento") if fund else None, fund["preco"] if fund else None,
            preco, _positivo(ind.get("pvp")), tipo == "FII"),
        "rentabilidade": rentabilidade(serie),
        "valuation": {"preco_justo": _num(val.get("preco_justo")),
                      "upside": _num(val.get("upside")),
                      "div_estimado": _num(val.get("div_estimado")),
                      "metodos": val.get("metodos") or {}},
        "analise": analise,
        "tecnico": {"ma50": _num(tec.get("ma_curta")), "ma200": _num(tec.get("ma_longa")),
                    "momentum_3m": _num(tec.get("momentum_3m")),
                    "momentum_12m": _num(tec.get("momentum_12m")),
                    "suporte": _num(tec.get("suporte")),
                    "resistencia": _num(tec.get("resistencia")),
                    "tendencia": None if alta is None else "ALTA" if alta else "BAIXA"},
        "minha_posicao": _minha_posicao(carteira, tk, preco),
        "avisos": avisos,
    })


def _tecnico_da_serie(validos: list) -> dict:
    if not validos:
        return {}
    import pandas as pd

    from data import market_data
    return market_data.tecnicos_do_fechamento(pd.Series([x[1] for x in validos], dtype=float))


def _do_snapshot(snap, preco) -> tuple:
    """(indicadores, valuation, técnico) do último snapshot, no preço atual. O que ele não
    guarda (pvp, lpa, beta, MA50) fica ausente."""
    if snap is None:
        return {}, {}, {}
    from data.fundamentals import com_preco_recente
    ind = {c: _num(getattr(snap, c, None)) for c in _INDICADORES}
    if _positivo(preco):
        ind = com_preco_recente(dict(ind, preco=_positivo(snap.preco), ticker=snap.ticker), preco)
    justo = _positivo(snap.preco_justo)
    val = {"preco_justo": justo, "div_estimado": _num(snap.div_estimado),
           "upside": round((justo / preco - 1) * 100, 1) if justo and preco else None}
    return ind, val, {"ma_longa": _num(snap.ma200)}


def precos(db, tk: str, periodo: str) -> dict:
    db.close()                           # idem: a conexão volta ao pool durante o download
    avisos = []
    longo = "max" if periodo in ("5a", "max") else "2y"
    serie = _serie(tk + ".SA", longo)
    if serie:
        avisos += _aviso_cotacao_velha(serie)
    else:
        exigir_conhecida(db, tk)
        avisos.append("Não consegui o histórico de preços agora. Tente de novo em alguns minutos.")
    grafico = montar_pontos(serie, periodo)
    ibov = []
    if grafico["pontos"]:
        ibov = acumulado(_serie(IBOV, longo), [p["data"] for p in grafico["pontos"]])
        if not ibov:
            avisos.append("Não consegui a comparação com o Ibovespa agora.")
    return _sem_nan({"ticker": tk, "periodo": periodo, **grafico, "ibov": ibov,
                     "avisos": avisos})
