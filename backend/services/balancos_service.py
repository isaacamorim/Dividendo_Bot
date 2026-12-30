"""
backend/services/balancos_service.py — Balanços, histórico de indicadores, checklist,
acionistas e comunicados de uma empresa. Só leitura.

Balanços: gerados da CVM por scripts/atualizar_balancos.py. Vale o mais novo entre o do
projeto (data/) e o que o servidor atualiza toda semana (.cache/). O Yahoo
não serve para isso: traz 4 anos e, para algumas empresas, em dólar sem avisar.
Do Yahoo vêm só a cotação de cada fim de ano, os proventos e os desdobramentos.

Definições (lucro e patrimônio por ação usam a parte dos controladores):
  EBITDA = EBIT + depreciação e amortização       ROIC = EBIT × 66% / (patrimônio + dívida)
  payout = proventos por ação do ano / lucro por ação     DY = proventos / cotação do fim do ano
  valor de mercado = cotação da classe consultada × todas as ações
Múltiplo com lucro negativo fica None: não tem leitura útil.
"""

from __future__ import annotations

import io
import json
import logging
import os
import subprocess
import sys
import zipfile
from datetime import date, datetime, timedelta
from functools import lru_cache
from urllib.request import urlopen

from data import b3_catalogo

from backend.services import empresa_service as emp

logger = logging.getLogger("dividend_bot.balancos")

_RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(b3_catalogo.__file__)))
_ARQUIVO = os.path.join(_RAIZ, "data", "b3_balancos.json")
_ATUALIZADO = os.path.join(_RAIZ, ".cache", "b3_balancos.json")
_VALIDADE_DIAS, _AVISO_DIAS = 7, 14
_VAZIA = {"gerado_em": None, "campos_ano": [], "campos_tri": [], "empresas": {}}
_TTL_COTACAO_S = 6 * 60 * 60
# Ação ordinária e preferencial valem frações diferentes do lucro: por ação daria errado.
_SEM_POR_ACAO = {"IGTI"}
_IPE = "https://dados.cvm.gov.br/dados/CIA_ABERTA/DOC/IPE/DADOS/ipe_cia_aberta_{}.zip"
_TTL_IPE_S = 6 * 60 * 60
_CATEGORIAS = ("Fato Relevante", "Comunicado ao Mercado", "Aviso aos Acionistas",
               "Dados Econômico-Financeiros", "Assembleia")


def _ler(caminho: str) -> dict:
    try:
        with open(caminho, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return _VAZIA


@lru_cache(maxsize=1)
def _mais_novo(marcas: tuple) -> dict:
    """`marcas` = (caminho, marca do arquivo): arquivo trocado, nova leitura."""
    return max((_ler(c) for c, _ in marcas), key=lambda d: d["gerado_em"] or "")


def _marca(caminho: str) -> tuple | None:
    try:
        st = os.stat(caminho)
    except OSError:
        return None
    return st.st_mtime_ns, st.st_size, st.st_ino         # só a data não basta: pode empatar


def _base() -> dict:
    return _mais_novo(tuple((c, _marca(c)) for c in (_ATUALIZADO, _ARQUIVO)))


def atualizar_se_preciso(hoje: date | None = None) -> bool:
    """Chamado todo dia: baixa os balanços da CVM quando os atuais têm uma semana. Falhou,
    tenta no dia seguinte e continua com os atuais; o email só sai se passar de 14 dias."""
    gerado = _base()["gerado_em"]
    idade = ((hoje or date.today()) - date.fromisoformat(gerado)).days if gerado else 999
    if idade < _VALIDADE_DIAS:
        return False
    # Processo à parte: são ~350 MB de arquivos, e a memória volta toda ao servidor no fim.
    comando = [sys.executable, os.path.join(_RAIZ, "scripts", "atualizar_balancos.py"),
               "--destino", _ATUALIZADO, "--processos", "1"]
    try:
        r = subprocess.run(comando, cwd=_RAIZ, capture_output=True, timeout=60 * 60,
                           encoding="utf-8", errors="replace",
                           env={**os.environ, "PYTHONUTF8": "1"})
        if r.returncode == 0:
            logger.info("balancos atualizados: %s", r.stdout.strip()[:300])
            return True
        erro = r.stderr.strip()[-500:]
    except (OSError, subprocess.TimeoutExpired) as e:
        erro = str(e)
    logger.warning("balancos nao atualizados: %s", erro)
    if idade >= _AVISO_DIAS:
        from backend.services.email_service import avisar_uma_vez_por_dia
        avisar_uma_vez_por_dia(
            "balancos", "[Dividend Bot] Balanços desatualizados",
            f"Os balanços das empresas estão sem atualizar há {idade} dias. O site continua "
            f"funcionando com os últimos.\n\nMotivo: {erro}")
    return False


# ── Cálculo puro ─────────────────────────────────────────────────────────────

def _div(a, b, casas=2, vezes=1):
    return round(a / b * vezes, casas) if a is not None and b else None


def _mult(a, b):
    """Múltiplo de preço ou dívida: só com denominador positivo."""
    return _div(a, b) if b is not None and b > 0 else None


def _soma(*xs):
    return None if any(x is None for x in xs) else sum(xs)


def cagr(inicio, fim, anos: int):
    """% ao ano. None sem os dois valores positivos (de prejuízo a lucro não há taxa)."""
    if not inicio or not fim or inicio <= 0 or fim <= 0:
        return None
    return round(((fim / inicio) ** (1 / anos) - 1) * 100, 2)


def _sem_minoritarios(n: dict) -> bool:
    """Lucro total e dos controladores são praticamente o mesmo."""
    pat = n.get("patrimonio")
    return bool(pat) and abs(n.get("minoritarios") or 0) < 0.02 * abs(pat)


def normalizar(d: dict) -> dict:
    """Números da CVM (R$ mil) → R$, com os derivados."""
    n = {k: (v if v is None or k == "acoes" else v * 1000) for k, v in d.items()}
    if n.get("receita") is not None and n["receita"] <= 0:       # holdings informam zero
        n["receita"] = n["lucro_bruto"] = None
    n["ebitda"] = _soma(n.get("ebit"), abs(n["depreciacao"])
                        if n.get("depreciacao") is not None else None)
    n["divida_liquida"] = (n["divida_bruta"] - n["caixa"]
                           if n.get("divida_bruta") is not None and n.get("caixa") is not None
                           else None)
    if n.get("proventos_pagos") is not None:
        n["proventos_pagos"] = abs(n["proventos_pagos"])
    pat = n.get("patrimonio")
    n["patrimonio_controlador"] = pat - (n.get("minoritarios") or 0) if pat is not None else None
    if n.get("lucro_controlador") is None and _sem_minoritarios(n):
        n["lucro_controlador"] = n.get("lucro")
    return n


def indicadores(n: dict, cotacao, proventos, fator: float, por_unit) -> dict:
    """Indicadores de um período. `fator` traz a quantidade de ações para a base de hoje
    (a cotação do Yahoo já vem dividida pelos desdobramentos posteriores)."""
    acoes = n["acoes"] * fator if n.get("acoes") and por_unit else None
    lpa = _div(n.get("lucro_controlador"), acoes, 4, por_unit or 1)
    vpa = _div(n.get("patrimonio_controlador"), acoes, 4, por_unit or 1)
    mercado = cotacao / por_unit * acoes if cotacao and acoes else None
    firma = _soma(mercado, n.get("divida_liquida"), n.get("minoritarios") or 0)
    pat, ativos = n.get("patrimonio"), n.get("ativos")
    pat_pos = pat if pat and pat > 0 else None
    receita, ebit, ebitda = n.get("receita"), n.get("ebit"), n.get("ebitda")
    passivos = ativos - pat if ativos is not None and pat is not None else None
    return {
        "pl": _mult(cotacao, lpa), "pvp": _mult(cotacao, vpa), "psr": _mult(mercado, receita),
        "ev_ebitda": _mult(firma, ebitda), "ev_ebit": _mult(firma, ebit),
        "p_ebitda": _mult(mercado, ebitda), "p_ebit": _mult(mercado, ebit),
        "p_ativo": _mult(mercado, ativos),
        "lpa": emp._num(lpa, 2), "vpa": emp._num(vpa, 2),
        "dy": _div(proventos, cotacao, 2, 100),
        "payout": _div(proventos, lpa, 2, 100) if lpa and lpa > 0 else None,
        "margem_bruta": _div(n.get("lucro_bruto"), receita, 2, 100),
        "margem_ebitda": _div(ebitda, receita, 2, 100),
        "margem_ebit": _div(ebit, receita, 2, 100),
        "margem_liquida": _div(n.get("lucro"), receita, 2, 100),
        "giro_ativos": _div(receita, ativos),
        "roe": _div(n.get("lucro"), pat_pos, 2, 100), "roa": _div(n.get("lucro"), ativos, 2, 100),
        "roic": _div(ebit * 0.66 if ebit is not None else None,
                     _soma(pat_pos, n.get("divida_bruta")), 2, 100),
        "divida_liquida_ebitda": _mult(n.get("divida_liquida"), ebitda),
        "divida_liquida_ebit": _mult(n.get("divida_liquida"), ebit),
        "divida_liquida_patrimonio": _mult(n.get("divida_liquida"), pat),
        "divida_bruta_patrimonio": _mult(n.get("divida_bruta"), pat),
        "patrimonio_ativos": _div(pat, ativos), "passivos_ativos": _div(passivos, ativos),
        "liquidez_corrente": _div(n.get("ativo_circulante"), n.get("passivo_circulante")),
    }


def ultimos_12_meses(tri: list, atual: dict) -> dict | None:
    """Soma dos 4 últimos trimestres com o balanço mais recente. `tri` = [(fim, campos)]."""
    if len(tri) < 4 or (tri[-1][0] - tri[-4][0]).days > 290:     # falta algum no meio
        return None
    soma = {c: _soma(*(t.get(c) for _, t in tri[-4:]))
            for c in ("receita", "ebit", "ebitda", "lucro", "lucro_controlador")}
    if soma["lucro_controlador"] is None and _sem_minoritarios(atual):
        soma["lucro_controlador"] = soma["lucro"]
    return {**atual, **soma}


def checklist(anos: list, atual: dict, tri: list, na_bolsa_desde, liquidez, hoje: date) -> list:
    """Critérios objetivos para quem investe a longo prazo. ok = None quando não dá para
    avaliar. São fatos sobre a empresa, não recomendação."""
    ind = atual["indicadores"] if atual else {}
    cinco = anos[-5:]

    def todos(valores, teste):
        return None if not valores or any(v is None for v in valores) else all(map(teste, valores))

    def positivo(v):
        return None if v is None else v > 0

    anos_bolsa = (hoje - na_bolsa_desde).days / 365.25 if na_bolsa_desde else None
    lucros = [a["lucro"] for a in anos]
    lucros_tri = [t.get("lucro") for _, t in tri[-20:]]
    dys = [a["indicadores"]["dy"] for a in cinco]
    ultimo = anos[-1] if anos else {}
    payout, roe, div = ind.get("payout"), ind.get("roe"), ind.get("divida_bruta_patrimonio")
    prejuizos = sum(1 for v in lucros if v is not None and v <= 0)
    prej_tri = sum(1 for v in lucros_tri if v is not None and v <= 0)

    def pct(v):
        return None if v is None else f"{v:.1f}%".replace(".", ",")

    itens = [
        ("anos_bolsa", "Mais de 5 anos na bolsa", None if anos_bolsa is None else anos_bolsa > 5,
         None if anos_bolsa is None else f"{int(anos_bolsa)} anos"),
        ("lucro_anual", f"Lucro em todos os últimos {len(anos)} anos", todos(lucros, lambda v: v > 0),
         f"{prejuizos} ano(s) com prejuízo"),
        ("lucro_trimestral", "Lucro nos últimos 20 trimestres",
         todos(lucros_tri, lambda v: v > 0) if len(lucros_tri) == 20 else None,
         f"{prej_tri} trimestre(s) com prejuízo"),
        ("dividendos_5a", "Pagou 5% ou mais em proventos em cada um dos últimos 5 anos",
         todos(dys, lambda v: v >= 5) if len(dys) == 5 else None,
         f"menor: {pct(min(dys))}" if dys and None not in dys else None),
        ("payout", "Distribui no máximo o que lucra (payout até 100%)",
         None if payout is None else payout <= 100, pct(payout)),
        ("roe", "ROE acima de 10%", None if roe is None else roe > 10, pct(roe)),
        ("divida", "Dívida menor que o patrimônio", None if div is None else div < 1,
         None if div is None else f"{div:.2f}x".replace(".", ",")),
        ("receita_5a", "Receita cresceu nos últimos 5 anos",
         positivo(ultimo.get("crescimento_receita_5a")),
         pct(ultimo.get("crescimento_receita_5a"))),
        ("lucro_5a", "Lucro cresceu nos últimos 5 anos",
         positivo(ultimo.get("crescimento_lucro_5a")), pct(ultimo.get("crescimento_lucro_5a"))),
        ("liquidez", "Mais de R$ 10 milhões negociados por dia",
         None if liquidez is None else liquidez > 10e6,
         None if liquidez is None else f"R$ {liquidez / 1e6:.1f} mi".replace(".", ",")),
    ]
    return [{"id": i, "texto": t, "ok": ok, "detalhe": d if ok is not None else None}
            for i, t, ok, d in itens]


# ── Yahoo: cotação de fim de período, sem descontar proventos ────────────────

def _cotacoes(ticker_sa: str) -> dict | None:
    """{fechos: [(último pregão do mês, preço)], splits: [(data, fator)], proventos: [(data, valor)]}.
    Preço de verdade da época (só ajustado por desdobramento): é o que vale para P/L e DY."""
    def buscar():
        from data import market_data
        try:
            df = market_data.yf.Ticker(ticker_sa).history(period="max", auto_adjust=False)
            if df is None or df.empty or "Close" not in df:
                return None
            dias = [i.date() for i in df.index]
            fechos = {}
            for d, c in zip(dias, df["Close"].tolist()):
                if emp._positivo(c):
                    fechos[(d.year, d.month)] = (d, float(c))

            def eventos(coluna):
                if coluna not in df:
                    return []
                return [(d, float(v)) for d, v in zip(dias, df[coluna].tolist()) if emp._positivo(v)]
            return {"fechos": list(fechos.values()), "splits": eventos("Stock Splits"),
                    "proventos": eventos("Dividends"), "desde": dias[0]}
        except Exception as e:                      # noqa: BLE001 — sem cotação, só balanço
            logger.warning("cotacoes de %s: %s", ticker_sa, e)
            return None
    return emp._uma_vez(("bruto", ticker_sa), buscar, lambda v: v is None, _TTL_COTACAO_S)


def _mercado_em(cot: dict | None, fim: date, pagou) -> tuple:
    """(cotação, proventos por ação em 12 meses, fator de desdobramentos) no fim do período."""
    if not cot:
        return None, None, 1.0
    fator = 1.0
    for d, f in cot["splits"]:
        if d > fim:
            fator *= f
    preco = next((p for d, p in reversed(cot["fechos"]) if d <= fim), None)
    inicio = emp._menos_meses(fim, 12)
    if preco is None or cot["desde"] > inicio + timedelta(days=7):
        return preco, None, fator                   # menos de um ano de bolsa: DY enganaria
    proventos = sum(v for d, v in cot["proventos"] if inicio < d <= fim)
    if not proventos and pagou:
        proventos = None                            # o balanço mostra pagamento: falha do Yahoo
    return preco, proventos, fator


# ── Respostas ────────────────────────────────────────────────────────────────

_VALORES = ("receita", "lucro_bruto", "ebitda", "ebit", "lucro", "lucro_controlador", "fco",
            "fci", "fcf", "proventos_pagos", "ativos", "ativo_circulante", "patrimonio",
            "divida_bruta", "caixa", "divida_liquida")


def _periodo(n: dict, cotacao, proventos, fator, por_unit) -> dict:
    return {**{c: n.get(c) for c in _VALORES}, "cotacao": emp._num(cotacao, 2),
            "indicadores": indicadores(n, cotacao, proventos, fator, por_unit)}


def _por_unit(tk: str, e: dict):
    """Quantas ações há no papel consultado. None = não dá para calcular por ação."""
    if tk[:4] in _SEM_POR_ACAO:
        return None
    return e.get("unit") if tk.endswith("11") else 1


def _acoes_de_hoje(e: dict, campos: list, cot):
    """Quantidade do balanço mais recente que a tiver, na base de hoje."""
    fontes = [e["atual"]] if e["atual"] else []
    for fim, linha in fontes + list(reversed(e["anos"].items())):
        acoes = dict(zip(campos, linha))["acoes"]
        if acoes:
            return acoes * _mercado_em(cot, date.fromisoformat(fim), None)[2]
    return None


def _plausivel(acoes, fator: float, hoje) -> bool:
    return bool(acoes and hoje) and 1 / 6 < acoes * fator / hoje < 6


def _nome_tri(d: date) -> str:
    return f"{d.year}T{(d.month + 2) // 3}"


def _conhecida(db, tk: str) -> dict | None:
    """Balanços da empresa; None se não houver (FII, por exemplo). 404 se o código não existe."""
    b3 = b3_catalogo.ativo_da_b3(tk)
    e = _base()["empresas"].get(tk[:4]) if not (b3 and b3["tipo"] == "FII") else None
    if not b3 and not emp._serie(tk + ".SA"):
        emp.exigir_conhecida(db, tk)
    return e


def balancos(db, tk: str) -> dict:
    db.close()
    base, e = _base(), _conhecida(db, tk)
    resposta = {"ticker": tk, "disponivel": bool(e), "fonte": "CVM", "atualizado_ate": None,
                "atual": None, "anos": [], "trimestres": [], "checklist": [], "sobre": None,
                "acionistas": [], "avisos": []}
    if not e:
        b3 = b3_catalogo.ativo_da_b3(tk)
        resposta["avisos"].append(
            "Fundos imobiliários não publicam este tipo de balanço." if b3 and b3["tipo"] == "FII"
            else "Não há balanços desta empresa na nossa base.")
        return resposta

    cot = _cotacoes(tk + ".SA")
    if cot is None:
        resposta["avisos"].append("Não consegui as cotações agora: P/L, P/VP, dividend yield e "
                                  "outros números que usam o preço ficaram de fora.")
    por_unit = _por_unit(tk, e)
    acoes_hoje = _acoes_de_hoje(e, base["campos_ano"], cot)
    pvp_yahoo = (emp._fundamentos(tk + ".SA") or {}).get("pvp") if cot else None
    tri = []
    for fim_iso, linha in e["tri"].items():
        n = normalizar(dict(zip(base["campos_tri"], linha)))
        tri.append((date.fromisoformat(fim_iso), n))
        resposta["trimestres"].append({
            "trimestre": _nome_tri(tri[-1][0]), "fim": fim_iso,
            **{c: n.get(c) for c in ("receita", "ebitda", "ebit", "lucro")},
            "margem_liquida": _div(n["lucro"], n["receita"], 2, 100)})

    hoje = date.today()
    atual = None
    if e["atual"]:
        saldo = {c: v for c, v in normalizar(dict(zip(base["campos_ano"], e["atual"][1]))).items()
                 if v is not None}
        n12 = ultimos_12_meses(tri, saldo)
        if n12 and tri[-1][0].isoformat() == e["atual"][0]:
            fim = tri[-1][0]
            fator = _mercado_em(cot, fim, None)[2]           # ações do balanço → hoje
            preco, proventos, _ = _mercado_em(cot, hoje, False)
            pvp = indicadores(n12, preco, proventos, fator, por_unit)["pvp"]
            if pvp and pvp_yahoo and pvp_yahoo > 0 and not 1 / 6 < pvp / pvp_yahoo < 6:
                # Emissão ou grupamento recente que uma das fontes ainda não viu (MEAL3).
                por_unit = None
                resposta["avisos"].append("A quantidade de ações mudou há pouco: P/L, P/VP e "
                                          "outros números por ação ficaram de fora.")
            atual = {"fim": e["atual"][0], **_periodo(n12, preco, proventos, fator, por_unit)}
            resposta["atualizado_ate"] = e["atual"][0]
    anos = []
    for fim_iso, linha in e["anos"].items():
        fim = date.fromisoformat(fim_iso)
        n = normalizar(dict(zip(base["campos_ano"], linha)))
        preco, proventos, fator = _mercado_em(cot, fim, n.get("proventos_pagos"))
        # Antes de abrir o capital não há como comparar com as ações de hoje; e quantidade
        # muito fora da atual é erro na origem (CMIN3 2025 veio 10x maior).
        if (cot and preco is None) or not _plausivel(n.get("acoes"), fator, acoes_hoje):
            n["acoes"] = None
        p = _periodo(n, preco, proventos, fator, por_unit)
        antes = next((a for a in anos if a["ano"] == fim.year - 5), {})
        anos.append({"ano": fim.year, "fim": fim_iso, **p,
                     "crescimento_receita_5a": cagr(antes.get("receita"), p["receita"], 5),
                     "crescimento_lucro_5a": cagr(antes.get("lucro"), p["lucro"], 5)})
    if atual is None and anos:
        resposta["atualizado_ate"] = anos[-1]["fim"]
    limite = date.fromisoformat(resposta["atualizado_ate"]) if resposta["atualizado_ate"] else hoje
    if (hoje - limite).days > 240:
        resposta["avisos"].append(f"O último balanço na nossa base é de {emp._br(limite)}.")

    desde = [d for d in (date.fromisoformat(e["na_bolsa_desde"]) if e.get("na_bolsa_desde") else None,
                         cot["desde"] if cot else None) if d]
    negociado = [x[1] * x[2] for x in emp._serie(tk + ".SA")[-60:] if x[1] and x[2] is not None]
    liquidez = sum(negociado) / len(negociado) if negociado else None
    acoes = saldo.get("acoes") if e["atual"] else None
    resposta.update(
        atual=atual, anos=anos,
        checklist=checklist(anos, atual, tri, min(desde, default=None), liquidez, hoje),
        sobre={"cnpj": e["cnpj"], "segmento": e.get("segmento"),
               "na_bolsa_desde": min(desde).isoformat() if desde else None,
               "acoes": acoes, "free_float": e.get("free_float"),
               "acionistas_pf": e.get("acionistas_pf"), "liquidez_diaria": emp._num(liquidez, 0)},
        acionistas=[{"nome": a[0], "on_pct": a[1], "pn_pct": a[2], "total_pct": a[3]}
                    for a in e.get("acionistas", [])])
    return emp._sem_nan(resposta)


# ── Comunicados (CVM, ao vivo) ───────────────────────────────────────────────

def ler_ipe(corpo: bytes, cnpjs: set) -> dict:
    """{cnpj: [comunicado]} só das categorias úteis, do mais novo ao mais antigo."""
    saida = {}
    with zipfile.ZipFile(io.BytesIO(corpo)) as z:
        with io.TextIOWrapper(z.open(z.namelist()[0]), "latin-1") as f:
            cab = f.readline().rstrip("\r\n").split(";")
            for li in f:
                p = li.rstrip("\r\n").split(";")
                if p[0] not in cnpjs or len(p) != len(cab):
                    continue
                r = dict(zip(cab, p))
                link = r["Link_Download"]
                if (not r["Categoria"].startswith(_CATEGORIAS)
                        or not link.startswith("https://www.rad.cvm.gov.br/")):
                    continue
                saida.setdefault(p[0], []).append({
                    "data": r["Data_Entrega"][:10], "categoria": r["Categoria"],
                    "titulo": (r["Assunto"] or r["Tipo"] or r["Categoria"]).strip(), "link": link})
    for lista in saida.values():
        lista.sort(key=lambda c: c["data"], reverse=True)
    return saida


def _ipe(ano: int) -> dict:
    def buscar():
        try:
            with urlopen(_IPE.format(ano), timeout=20) as r:        # noqa: S310 — URL fixa
                corpo = r.read()
            return ler_ipe(corpo, {e["cnpj"] for e in _base()["empresas"].values()})
        except Exception as e:                      # noqa: BLE001
            logger.warning("comunicados da CVM %s: %s", ano, e)
            return {}
    return emp._uma_vez(("ipe", ano), buscar, lambda v: not v, _TTL_IPE_S)


def comunicados(db, tk: str, limite: int) -> dict:
    db.close()
    e = _conhecida(db, tk)
    resposta = {"ticker": tk, "comunicados": [], "avisos": []}
    if not e:
        resposta["avisos"].append("Não temos os comunicados deste ativo.")
        return resposta
    ano = datetime.now(emp._BRT).year
    atual = _ipe(ano)
    lista = list(atual.get(e["cnpj"], []))
    if len(lista) < limite:                          # começo do ano: completa com o anterior
        lista += _ipe(ano - 1).get(e["cnpj"], [])
    if not lista:
        resposta["avisos"].append("Não consegui os comunicados na CVM agora.")
    resposta["comunicados"] = lista[:limite]
    return resposta
