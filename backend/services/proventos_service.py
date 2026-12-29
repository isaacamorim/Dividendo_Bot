"""
backend/services/proventos_service.py — Histórico de proventos por ativo e da carteira.

Semântica do Yahoo (conferida com avisos oficiais de TAEE11 e BBAS3):
- a data é a data-EX: o primeiro pregão sem direito ao provento. A data-com é o
  pregão anterior, que sai do próprio histórico de preços. Não há data de pagamento;
- o valor é BRUTO, e dividendo + JCP com a mesma data-ex vêm somados;
- valores antigos já vêm divididos pelos desdobramentos e bonificações posteriores,
  então os anos são comparáveis entre si. valor_original desfaz esse ajuste;
- de muitos FIIs faltam os proventos de 2018 a 2021. Ano sem dado não vira zero.

O cálculo é puro (sem pandas); o que depende de yfinance ou do banco é importado
dentro das funções, para o CI testar as regras sem essas dependências.
"""

from __future__ import annotations

import math
import threading
import time
from concurrent.futures import ThreadPoolExecutor, wait
from datetime import date, datetime, timedelta, timezone
from itertools import combinations
from statistics import median

from data.b3_catalogo import ativo_da_b3

ANOS_HISTORICO = 9                  # anos fechados cobertos pelo período de 10 anos do Yahoo
YIELD_BAZIN_PCT = 6.0
_FUSO_B3 = timezone(timedelta(hours=-3))

AVISO_DATAS = ("O Yahoo informa a data-ex. A data-com exibida é o pregão anterior a ela, "
               "e a data de pagamento não é informada.")
AVISO_BRUTO = ("Os valores são por ação, antes do imposto: no JCP, o que cai na conta é menor. "
               "Anos anteriores já estão ajustados por desdobramentos.")


def hoje_b3() -> date:
    return datetime.now(_FUSO_B3).date()


def um_ano_antes(dia: date) -> date:
    try:
        return dia.replace(year=dia.year - 1)
    except ValueError:              # 29/02
        return dia.replace(year=dia.year - 1, day=28)


# ── Coleta (Yahoo) com cache ─────────────────────────────────────────────────

_TTL_S = 6 * 3600
_TTL_FALHA_S = 5 * 60               # Yahoo fora do ar: não insiste a cada clique
_ESPERA_CARTEIRA_S = 20             # abaixo do limite de 60s do nginx
_MAX_CACHE = 300

_cache: dict = {}                   # {ticker: (vence_em, dados | None)}
_travas: dict = {}
_trava_geral = threading.Lock()
_baixadores = ThreadPoolExecutor(max_workers=4, thread_name_prefix="proventos")


def _finito(v) -> bool:
    return v is not None and math.isfinite(v)


def _baixar(ticker: str) -> dict | None:
    """{desde, preco, eventos: [{data_ex, data_com, valor}], desdobramentos: [(data, fator)]}.
    Mais antigo primeiro. None se o Yahoo não respondeu."""
    from data.market_data import get_historico

    df = get_historico(ticker + ".SA", period="10y")
    if df.empty or "Close" not in df:
        return None
    dias = [i.date() for i in df.index]

    def coluna(nome):
        return [float(v) for v in df[nome]] if nome in df else [0.0] * len(dias)

    eventos = []
    for i, valor in enumerate(coluna("Dividends")):
        if _finito(valor) and valor > 0:
            anterior = dias[i - 1] if i else dias[i] - timedelta(days=1)
            eventos.append({"data_ex": dias[i], "data_com": anterior, "valor": valor})
    precos = [p for p in coluna("Close") if _finito(p) and p > 0]
    return {
        "desde": dias[0],
        "preco": round(precos[-1], 2) if precos else None,
        "eventos": eventos,
        "desdobramentos": [(d, f) for d, f in zip(dias, coluna("Stock Splits"))
                           if _finito(f) and f > 0 and f != 1],
    }


def _no_cache(ticker: str):
    guardado = _cache.get(ticker)
    return guardado if guardado and time.monotonic() < guardado[0] else None


def coletar(ticker: str) -> dict | None:
    """Dados do ativo, do cache quando dá. Pedidos simultâneos do mesmo ativo fazem um
    download só. Se o Yahoo falhar, serve o último dado bom que houver."""
    if (pronto := _no_cache(ticker)):
        return pronto[1]
    with _trava_geral:
        trava = _travas.setdefault(ticker, threading.Lock())
    with trava:
        if (pronto := _no_cache(ticker)):
            return pronto[1]
        try:
            dados = _baixar(ticker)
        except Exception:                           # noqa: BLE001 — Yahoo nunca derruba a rota
            dados = None
        ttl = _TTL_S
        if dados is None:
            ttl = _TTL_FALHA_S
            antigo = _cache.get(ticker)
            dados = antigo[1] if antigo else None
        with _trava_geral:
            while len(_cache) >= _MAX_CACHE and ticker not in _cache:
                velho = next(iter(_cache))
                _cache.pop(velho)
                _travas.pop(velho, None)
            _cache[ticker] = (time.monotonic() + ttl, dados)
        return dados


def coletar_varios(tickers: list) -> dict:
    """{ticker: dados | None} em paralelo, sem passar de _ESPERA_CARTEIRA_S. O que não
    chegou a tempo segue baixando e estará no cache no próximo acesso."""
    pedidos = {t: _baixadores.submit(coletar, t) for t in tickers}
    wait(pedidos.values(), timeout=_ESPERA_CARTEIRA_S)
    return {t: p.result() if p.done() else None for t, p in pedidos.items()}


# ── Histórico de um ativo ────────────────────────────────────────────────────

def _soma_12m(eventos: list, hoje: date) -> float:
    # Mesmo corte do DY em data/fundamentals.py: lá, "agora menos 1 ano" já exclui a
    # meia-noite do dia que completa um ano, daí o > em vez de >=.
    corte = um_ano_antes(hoje)
    return sum(e["valor"] for e in eventos if e["data_ex"] > corte)


def _frequencia(eventos: list, hoje: date, desde: date) -> str | None:
    """Pelo número de meses com data-ex em cada um dos dois últimos períodos de 12 meses."""
    def meses(depois_de, ate):
        return len({(e["data_ex"].year, e["data_ex"].month) for e in eventos
                    if depois_de < e["data_ex"] <= ate})

    def tipo(n):
        return ("mensal" if n >= 10 else "trimestral" if 3 <= n <= 5
                else {1: "anual", 2: "semestral"}.get(n, "irregular"))

    um, dois = um_ano_antes(hoje), um_ano_antes(um_ano_antes(hoje))
    atual, anterior = meses(um, hoje), meses(dois, um)
    if not atual and not anterior:
        return None
    if desde > dois:                                # listado há menos de 2 anos
        return tipo(atual) if desde <= um else None
    if atual and abs(atual - anterior) <= 1:
        return tipo(atual)
    return tipo(atual) if tipo(atual) == tipo(anterior) else "irregular"


def _por_ano(dados: dict, mensal: bool, hoje: date) -> tuple[list, list]:
    """([{ano, total, parcial}], anos sem dado no Yahoo), do mais antigo ao atual."""
    desde, eventos = dados["desde"], dados["eventos"]
    totais, vezes = {}, {}
    for e in eventos:
        ano = e["data_ex"].year
        totais[ano] = totais.get(ano, 0.0) + e["valor"]
        vezes[ano] = vezes.get(ano, 0) + 1

    inicio = max(desde.year, hoje.year - ANOS_HISTORICO,
                 min([hoje.year - 6, *totais]))
    faltando = []
    if mensal:
        # Quem paga todo mês não passa um ano inteiro sem pagar: é buraco do Yahoo.
        faltando = [a for a in range(inicio, hoje.year) if a not in totais]
        if faltando:
            inicio = faltando[-1] + 1

    def parcial(ano):
        return (ano == hoje.year
                or (ano == desde.year and desde > date(ano, 1, 15))
                or (bool(faltando) and ano == inicio and vezes.get(ano, 0) < 10))

    return ([{"ano": a, "total": round(totais.get(a, 0.0), 4), "parcial": parcial(a)}
             for a in range(inicio, hoje.year + 1)], faltando)


def _radar(eventos: list, inicio: date, hoje: date) -> dict | None:
    """Em quantos dos últimos anos (até 5) houve data-com em cada mês do calendário.

    Usa só meses encerrados, em blocos de 12: assim todo mês tem o mesmo número de
    chances. inicio: primeiro dia com dados confiáveis."""
    fim = hoje.year * 12 + hoje.month - 1           # mês atual, que fica de fora
    primeiro = inicio.year * 12 + inicio.month - 1 + (inicio.day > 1)
    anos = min(5, (fim - primeiro) // 12)
    if anos < 1:
        return None
    vistos = {e["data_com"].year * 12 + e["data_com"].month - 1 for e in eventos}
    vistos = [m for m in vistos if fim - anos * 12 <= m < fim]
    if not vistos:
        return None
    return {"anos": anos,
            "meses": [{"mes": m + 1, "vezes": sum(v % 12 == m for v in vistos)}
                      for m in range(12)],
            "aviso": "Meses de data-com, pelo histórico. O Yahoo não informa quando o dinheiro "
                     "foi pago, e o passado não garante que o calendário se repita."}


def _teto_bazin(media: float | None, preco: float | None) -> dict | None:
    """Preço em que a média anual de proventos de 5 anos renderia 6% ao ano."""
    if not media or not preco:
        return None
    teto = media / (YIELD_BAZIN_PCT / 100)
    return {"valor": round(teto, 2), "yield_alvo_pct": YIELD_BAZIN_PCT, "preco_atual": preco,
            "diferenca_pct": round((teto / preco - 1) * 100, 1),
            "aviso": "Conta de referência com proventos brutos dos últimos 5 anos fechados, não "
                     "uma recomendação. Pagamentos extraordinários no período elevam o resultado."}


def _numero_magico(eventos: list, total_12m: float, preco: float | None) -> dict | None:
    """Cotas para o rendimento de um mês comprar uma cota nova. Só para FII mensal."""
    if not eventos or not preco or total_12m <= 0:
        return None

    def conta(rendimento):
        # round: 10 / 0,1 não pode virar 101 cotas por erro de ponto flutuante
        cotas = math.ceil(round(preco / rendimento, 6))
        return {"rendimento": round(rendimento, 6), "cotas": cotas,
                "investimento": round(cotas * preco, 2)}

    ultimo = eventos[-1]
    return {"preco_atual": preco,
            "ultimo": {**conta(ultimo["valor"]), "data_com": ultimo["data_com"].isoformat()},
            "media_12m": conta(total_12m / 12),
            "aviso": "Simulação com o preço e os rendimentos de hoje, que mudam com o tempo. "
                     "O último rendimento pode incluir um valor extraordinário: compare com a "
                     "média de 12 meses."}


def historico_ativo(ticker: str, dados: dict | None, hoje: date) -> dict:
    """Resposta de GET /proventos/{ticker}."""
    r = {"ticker": ticker, "total_12m": None, "dy_12m": None, "media_anual_5a": None,
         "crescimento_5a_pct": None, "frequencia": None, "por_ano": [], "pagamentos": [],
         "avisos": [], "media_disponivel": None, "radar": None, "preco_teto_bazin": None,
         "numero_magico": None}
    if dados is None:
        r["avisos"] = ["Não foi possível consultar os proventos agora. "
                       "Confira o código ou tente de novo em alguns minutos."]
        return r

    eventos, preco = dados["eventos"], dados["preco"]
    total = _soma_12m(eventos, hoje)
    r["total_12m"] = round(total, 4)
    r["frequencia"] = _frequencia(eventos, hoje, dados["desde"])
    r["por_ano"], faltando = _por_ano(dados, r["frequencia"] == "mensal", hoje)
    primeiro = r["por_ano"][0]["ano"]
    r["pagamentos"] = [
        {"data_com": e["data_com"].isoformat(), "valor": round(e["valor"], 6),
         "data_ex": e["data_ex"].isoformat()}
        for e in reversed(eventos) if e["data_ex"].year >= primeiro]

    avisos = [AVISO_DATAS, AVISO_BRUTO] if eventos else [
        "O Yahoo não tem proventos deste ativo nos últimos 10 anos."]
    if preco:
        dy = round(total / preco * 100, 1)
        if dy <= 40:                                # mesmo limite de data/fundamentals.py
            r["dy_12m"] = dy
        else:
            avisos.append("O rendimento de 12 meses passou de 40% e foi omitido: costuma ser "
                          "provento extraordinário ou erro da fonte.")
    if faltando:
        avisos.append(f"O Yahoo não tem os proventos de {faltando[0]} a {faltando[-1]}; "
                      f"o histórico começa em {primeiro}." if len(faltando) > 1 else
                      f"O Yahoo não tem os proventos de {faltando[0]}; "
                      f"o histórico começa em {primeiro}.")

    fechados = {a["ano"]: a["total"] for a in r["por_ano"] if not a["parcial"]}
    ultimos = [a for a in range(hoje.year - 5, hoje.year) if a in fechados]
    if ultimos and eventos:
        media = round(sum(fechados[a] for a in ultimos) / len(ultimos), 4)
        r["media_disponivel"] = {"anos": len(ultimos), "valor": media}
        if len(ultimos) == 5:
            r["media_anual_5a"] = media
    if eventos and len(ultimos) < 5:
        avisos.append("Ainda não há 5 anos completos de dados para a média anual.")
    b3 = ativo_da_b3(ticker)
    if b3 and b3["tipo"] == "FII" and r["frequencia"] == "mensal":
        r["numero_magico"] = _numero_magico(eventos, total, preco)
    r["preco_teto_bazin"] = _teto_bazin(r["media_anual_5a"], preco)
    # Depois de um buraco do Yahoo, os dados valem a partir do primeiro provento que voltou.
    inicio = dados["desde"]
    if faltando:
        inicio = min((e["data_com"] for e in eventos if e["data_ex"].year >= primeiro),
                     default=hoje).replace(day=1)
    r["radar"] = _radar(eventos, inicio, hoje)
    antes, depois = fechados.get(hoje.year - 6), fechados.get(hoje.year - 1)
    if antes and depois:
        # Base quase nula (PETR4 em 2020: R$ 0,0005) daria centenas de % ao ano.
        if antes >= 0.2 * median(fechados[a] for a in range(hoje.year - 6, hoje.year)):
            r["crescimento_5a_pct"] = round(((depois / antes) ** (1 / 5) - 1) * 100, 1)
        else:
            avisos.append(f"O pagamento de {hoje.year - 6} foi muito abaixo do normal, então o "
                          "crescimento em 5 anos não foi calculado.")
    r["avisos"] = avisos
    return r


def proventos_ativo(ticker: str) -> dict:
    return historico_ativo(ticker, coletar(ticker), hoje_b3())


# ── Proventos que parecem não registrados ────────────────────────────────────

_PRAZO_PAGAMENTO_D = 400            # JCP de dezembro pode ser pago só no fim do ano seguinte
_RECENTE_D = 60
_LIQUIDO_JCP = (1.0, 0.85, 0.825)   # bruto, JCP com 15% de imposto e com 17,5% (desde 2026)


def valor_original(evento: dict, desdobramentos: list) -> float:
    """Valor por ação na época, sem o ajuste pelos desdobramentos posteriores."""
    fator = 1.0
    for dia, f in desdobramentos:
        if dia > evento["data_ex"]:
            fator *= f
    return evento["valor"] * fator


def _casar(eventos: list, recebidos: list) -> tuple[set, list]:
    """Associa registros do usuário a proventos do Yahoo, um para um.

    eventos: [{data_ex, valor}]; recebidos: [{data, valor}].
    Retorna (índices de eventos já registrados, registros que sobraram). O registro
    pode ser líquido de imposto, ou estar dividido em dividendo + JCP ou em parcelas.
    """
    def serve(ev, soma):
        return 0.80 <= soma / ev["valor"] <= 1.03

    def no_prazo(ev, rec):
        return 0 <= (rec["data"] - ev["data_ex"]).days <= _PRAZO_PAGAMENTO_D

    casados, sobra = set(), []
    for rec in sorted(recebidos, key=lambda x: x["data"]):
        opcoes = []
        for i, ev in enumerate(eventos):
            if i not in casados and no_prazo(ev, rec) and serve(ev, rec["valor"]):
                razao = rec["valor"] / ev["valor"]
                dias = (rec["data"] - ev["data_ex"]).days
                erro = round(min(abs(razao - x) for x in _LIQUIDO_JCP), 2)
                # no próprio dia ex nada é pago: só vale se não houver outro candidato
                opcoes.append((dias == 0, erro, dias, i))
        if opcoes:
            casados.add(min(opcoes)[-1])
        else:
            sobra.append(rec)

    for i, ev in enumerate(eventos):
        if i in casados:
            continue
        partes = [r for r in sobra if no_prazo(ev, r) and r["valor"] < ev["valor"]][:12]
        achou = next((c for n in (2, 3) for c in combinations(partes, n)
                      if serve(ev, sum(r["valor"] for r in c))), None)
        if achou:
            casados.add(i)
            sobra = [r for r in sobra if not any(r is u for u in achou)]
    return casados, sobra


def nao_registrados(ticker: str, lotes: list, recebidos: list, dados: dict,
                    hoje: date) -> list:
    """Proventos com direito (compra antes da data-ex) sem registro correspondente.

    lotes: [{data, qtd}]; recebidos: [{data, valor}]. Mais recente primeiro."""
    atual = sum(lote["qtd"] for lote in lotes)
    eventos = []
    for e in dados["eventos"]:
        qtd = sum(lote["qtd"] for lote in lotes if lote["data"] < e["data_ex"])
        if qtd > 0:
            eventos.append({"data_ex": e["data_ex"], "data_com": e["data_com"], "qtd": qtd,
                            "valor": valor_original(e, dados["desdobramentos"])})
    casados, sobra = _casar(eventos, recebidos)

    saida = []
    for i, e in enumerate(eventos):
        if i in casados:
            continue
        # Registro perto da data mas com outro valor: mostra, para ninguém lançar em dobro.
        perto = [r for r in sobra if 0 <= (r["data"] - e["data_ex"]).days <= 120]
        saida.append({
            "ticker": ticker,
            "data_com": e["data_com"].isoformat(), "data_ex": e["data_ex"].isoformat(),
            "valor_por_acao": round(e["valor"], 6),
            "quantidade": e["qtd"], "quantidade_atual": atual,
            "total_estimado": round(e["qtd"] * e["valor"], 2),
            "recente": (hoje - e["data_ex"]).days <= _RECENTE_D,
            "registro_parecido": {"data_pagamento": perto[0]["data"].isoformat(),
                                  "valor_por_acao": perto[0]["valor"]} if perto else None,
        })
    return saida[::-1]


# ── Carteira do usuário ──────────────────────────────────────────────────────

def resumo_proventos(posicoes: list, recebidos: list, dados: dict, hoje: date) -> dict:
    """Resposta de GET /proventos/carteira.

    posicoes: [{ticker, pm, lotes: [{data, qtd}]}] · recebidos: [{ticker, data, valor, total}]
    dados: {ticker: coletar(ticker)}
    """
    corte = um_ano_antes(hoje)
    por_mes, por_ano, por_ticker = {}, {}, {}
    for r in recebidos:
        mes = r["data"].strftime("%Y-%m")
        por_mes[mes] = por_mes.get(mes, 0.0) + r["total"]
        por_ano[r["data"].year] = por_ano.get(r["data"].year, 0.0) + r["total"]
        por_ticker.setdefault(r["ticker"], []).append(r)

    def em_12m(rs):
        return round(sum(r["total"] for r in rs if corte < r["data"] <= hoje), 2)

    def pct(parte, todo):
        return round(parte / todo * 100, 2) if parte is not None and todo else None

    ativos, pendentes, avisos, sem_dados, desdobrados = [], [], [], [], []
    for p in posicoes:
        tk, lotes = p["ticker"], p["lotes"]
        qtd = sum(lote["qtd"] for lote in lotes)
        rs = por_ticker.pop(tk, [])
        d = dados.get(tk)
        dps = _soma_12m(d["eventos"], hoje) if d else None
        if d:
            pendentes += nao_registrados(tk, lotes, rs, d, hoje)
            primeira = min(lote["data"] for lote in lotes)
            if any(dia > primeira for dia, _ in d["desdobramentos"]):
                desdobrados.append(tk)
        else:
            sem_dados.append(tk)
        investido = round(p["pm"] * qtd, 2)
        recebido_12m = em_12m(rs)
        ativos.append({
            "ticker": tk, "quantidade": qtd, "investido": investido,
            "recebido_total": round(sum(r["total"] for r in rs), 2),
            "recebido_12m": recebido_12m,
            "yield_custo_pct": pct(recebido_12m, investido),
            "proventos_12m_por_acao": round(dps, 4) if dps is not None else None,
            "renda_anual_estimada": round(dps * qtd, 2) if dps is not None else None,
            "ultimo_recebimento": max(r["data"] for r in rs).isoformat() if rs else None,
        })
    investido = round(sum(a["investido"] for a in ativos), 2)
    recebido_atuais = sum(a["recebido_12m"] for a in ativos)
    # Já saíram da carteira: contam no que foi recebido, não no yield.
    for tk, rs in por_ticker.items():
        ativos.append({
            "ticker": tk, "quantidade": 0, "investido": 0.0,
            "recebido_total": round(sum(r["total"] for r in rs), 2),
            "recebido_12m": em_12m(rs), "yield_custo_pct": None,
            "proventos_12m_por_acao": None, "renda_anual_estimada": None,
            "ultimo_recebimento": max(r["data"] for r in rs).isoformat(),
        })
    ativos.sort(key=lambda a: (-a["recebido_total"], -a["investido"], a["ticker"]))
    pendentes.sort(key=lambda x: x["ticker"])
    pendentes.sort(key=lambda x: x["data_ex"], reverse=True)
    rendas = [a["renda_anual_estimada"] for a in ativos if a["renda_anual_estimada"] is not None]
    renda = round(sum(rendas), 2) if rendas else None

    if sem_dados:
        avisos.append(f"Sem resposta do Yahoo para {', '.join(sem_dados)}. A renda estimada e a "
                      "lista de não registrados não incluem esses ativos; tente de novo em "
                      "alguns minutos.")
    if desdobrados:
        avisos.append(f"Houve desdobramento, grupamento ou bonificação em {', '.join(desdobrados)} "
                      "depois da sua compra. Confira se a quantidade na carteira está atualizada.")
    if any(r["data"] > hoje for r in recebidos):
        avisos.append("Há registros com data de pagamento no futuro. Eles entram no total geral, "
                      "mas não nos últimos 12 meses.")

    return {
        "recebido_total": round(sum(r["total"] for r in recebidos), 2),
        "recebido_12m": em_12m(recebidos),
        "investido": investido,
        "yield_custo_pct": pct(recebido_atuais, investido),
        "renda_anual_estimada": renda,
        "por_mes": [{"mes": m, "total": round(v, 2)} for m, v in sorted(por_mes.items())],
        "por_ano": [{"ano": a, "total": round(v, 2), "parcial": a >= hoje.year}
                    for a, v in sorted(por_ano.items())],
        "por_ativo": ativos,
        "nao_registrados": pendentes,
        "avisos": avisos,
    }


def proventos_carteira(db, user_id: int) -> dict:
    """Proventos de UM usuário. Toda consulta ao banco filtra por user_id."""
    from backend.models.carteira import DividendoRecebido
    from backend.services.carteira_service import _carteira_do_banco

    # Mesmo preço médio da tela da carteira, para o valor investido bater nas duas.
    posicoes = [
        {"ticker": p["ticker"], "pm": p["pm"],
         "lotes": [{"data": date.fromisoformat(lote["data"]), "qtd": lote["qtd"]}
                   for lote in p["lotes"]]}
        for p in _carteira_do_banco(db, user_id).posicoes() if p["qtd"] > 0]
    recebidos = [
        {"ticker": d.ticker, "data": d.data_pagamento, "valor": float(d.valor_por_acao),
         "total": float(d.total)}
        for d in db.query(DividendoRecebido).filter(DividendoRecebido.user_id == user_id).all()]
    dados = coletar_varios([p["ticker"] for p in posicoes])
    return resumo_proventos(posicoes, recebidos, dados, hoje_b3())
