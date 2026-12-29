"""
scripts/atualizar_balancos.py — Regera data/b3_balancos.json (balanços da página da empresa).

Uso (na raiz do projeto):  python scripts/atualizar_balancos.py [pasta]

Fonte: dados abertos da CVM (dados.cvm.gov.br), sem token. São ~350 MB; com `pasta`, os
arquivos já baixados nela são reaproveitados (apague os do ano corrente para atualizar).
Rode depois de cada safra de balanços: meados de março, maio, agosto e novembro. Só stdlib.

  DFP balanço anual · ITR trimestral · FRE acionistas · FCA segmento de listagem

Valores em R$ mil, como a CVM publica. Balanço consolidado quando existe; senão, individual.
Nomes de acionistas pessoas físicas NÃO são gravados (repositório público): vão somados.
"""

from __future__ import annotations

import io
import json
import math
import os
import re
import sys
import tempfile
import unicodedata
import urllib.request
import zipfile
from collections import defaultdict
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor
from datetime import date

from atualizar_lista_b3 import EMPRESAS, _paginas

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DESTINO = os.path.join(RAIZ, "data", "b3_balancos.json")
URL = "https://dados.cvm.gov.br/dados/CIA_ABERTA/DOC/{}/DADOS/{}_cia_aberta_{}.zip"
ANOS = 11                                # balanços anuais (a coluna comparativa dá mais um)
ANOS_TRI = 6

# Ordem dos números gravados por ano, trimestre e balanço mais recente.
CAMPOS_ANO = ["receita", "lucro_bruto", "ebit", "depreciacao", "lucro", "lucro_controlador",
              "fco", "fci", "fcf", "proventos_pagos", "ativos", "ativo_circulante",
              "passivo_circulante", "caixa", "divida_bruta", "patrimonio", "minoritarios",
              "acoes"]
CAMPOS_TRI = ["receita", "ebit", "depreciacao", "lucro", "lucro_controlador"]


def _simples(t: str) -> str:
    t = unicodedata.normalize("NFKD", t).encode("ascii", "ignore").decode().lower()
    return re.sub(r"\s+", " ", t).strip()


def _campo(tab: str, conta: str, ds: str) -> str | None:
    """Conta da CVM → nosso campo. O número da conta muda entre empresas comuns, bancos e
    seguradoras: por isso a descrição também decide."""
    nivel = conta.count(".")
    if tab == "DRE":
        if conta == "3.01":
            return "receita"
        if conta == "3.03" and ds.startswith("resultado bruto"):
            return "lucro_bruto"
        if nivel == 1 and ds.startswith("resultado antes do resultado financeiro"):
            return "ebit"
        if nivel == 1 and re.match(r"(lucro|prejuizo|resultado).*(consolidado )?do periodo", ds):
            return "lucro"
        if nivel == 2 and "atribuido" in ds and "nao control" not in ds and "control" in ds:
            return "lucro_controlador"
    elif tab == "BPA":
        if conta == "1":
            return "ativos"
        if conta == "1.01" and ds == "ativo circulante":
            return "ativo_circulante"
        if conta == "1.01.01" and ds.startswith("caixa e equivalentes"):
            return "caixa"
        if conta == "1.01.02" and ds == "aplicacoes financeiras":
            return "aplicacoes"
    elif tab == "BPP":
        if conta == "2.01" and ds == "passivo circulante":
            return "passivo_circulante"
        if conta in ("2.01.04", "2.02.01") and ds.startswith("emprestimos e financiamentos"):
            return "divida_cp" if conta == "2.01.04" else "divida_lp"
        if nivel == 1 and ds.startswith("patrimonio liquido"):
            return "patrimonio"
        if nivel == 2 and conta[:4] in ("2.03", "2.07", "2.08") and "nao control" in ds:
            return "minoritarios"
    elif tab == "DFC":
        if conta in ("6.01", "6.02", "6.03"):
            return {"6.01": "fco", "6.02": "fci", "6.03": "fcf"}[conta]
        if (conta.startswith("6.03.") and nivel == 2 and "nao control" not in ds
                and "minoritari" not in ds and "receb" not in ds
                and re.search(r"dividendo|juros (s/|sobre) ?(o )?capital|jcp|jscp|proventos", ds)):
            return "+proventos_pagos"
    elif tab == "DVA" and conta == "7.04.01" and "deprecia" in ds:
        return "depreciacao"
    return None


def _linhas(z: zipfile.ZipFile, nome: str, cnpjs: set, coluna: int = 0):
    if nome not in z.namelist():
        return
    with io.TextIOWrapper(z.open(nome), "latin-1") as f:
        cab = f.readline().rstrip("\r\n").split(";")
        for li in f:
            p = li.rstrip("\r\n").split(";")
            if p[coluna] in cnpjs and len(p) == len(cab):
                yield dict(zip(cab, p))


def _em_branco(campos: dict) -> bool:
    """Quem só tem balanço individual (TIMS3) entrega o consolidado cheio de zeros."""
    return campos.get("lucro") == 0 or campos.get("ativos") == 0


def juntar_bases(individual: dict, consolidado: dict) -> dict:
    """O individual só entra em ano sem nenhum consolidado: misturar os dois no mesmo ano
    somaria empresas de tamanhos diferentes."""
    com = {f[:4] for f in consolidado}
    return {**{f: v for f, v in individual.items() if f[:4] not in com}, **consolidado}


def ler_demonstracoes(args) -> dict:
    """{(cnpj, base, ini, fim): {campo: valor}} de um zip. Saldos têm ini = ''."""
    caminho, cnpjs, tabelas = args
    prefixo = os.path.basename(caminho)[:3]
    ano = os.path.basename(caminho)[4:8]
    saida, prioridade = defaultdict(dict), {}
    with zipfile.ZipFile(caminho) as z:
        for tab in tabelas:
            for base in ("con", "ind"):
                for arq in (("DFC_MI", "DFC_MD") if tab == "DFC" else (tab,)):
                    for r in _linhas(z, f"{prefixo}_cia_aberta_{arq}_{base}_{ano}.csv", cnpjs):
                        campo = _campo(tab, r["CD_CONTA"], _simples(r["DS_CONTA"]))
                        if not campo or r["MOEDA"] != "REAL":
                            continue
                        chave = (r["CNPJ_CIA"], base, r.get("DT_INI_EXERC", ""), r["DT_FIM_EXERC"])
                        valor = float(r["VL_CONTA"] or 0)
                        if campo == "lucro_controlador" and not valor:
                            continue                     # não preenchido, e não lucro zero
                        if r["ESCALA_MOEDA"] == "UNIDADE":
                            valor /= 1000
                        # Coluna do próprio exercício vale mais que a comparativa.
                        prio = (not r["ORDEM_EXERC"].startswith("P"), r["DT_REFER"], int(r["VERSAO"]))
                        soma = campo.startswith("+")
                        campo = campo.lstrip("+")
                        atual = prioridade.get((chave, campo))
                        if atual is None or prio > atual:
                            prioridade[(chave, campo)] = prio
                            saida[chave][campo] = valor
                        elif soma and prio == atual:
                            saida[chave][campo] += valor
        saida = defaultdict(dict, {k: v for k, v in saida.items() if not _em_branco(v)})
        for r in _linhas(z, f"{prefixo}_cia_aberta_composicao_capital_{ano}.csv", cnpjs):
            acoes = float(r["QT_ACAO_TOTAL_CAP_INTEGR"] or 0) - float(r["QT_ACAO_TOTAL_TESOURO"] or 0)
            for base in ("con", "ind"):
                saida[(r["CNPJ_CIA"], base, "", r["DT_REFER"])]["acoes"] = acoes
    return dict(saida)


def _meses(ini: str, fim: str) -> int:
    a, b = date.fromisoformat(ini), date.fromisoformat(fim)
    return round((b - a).days / 30.4)


def _acoes_em_unidades(acoes, patrimonio, lucro, capital=None) -> float | None:
    """Algumas empresas informam a quantidade em milhares. O capital social do FRE, sempre em
    unidades, diz qual escala faz sentido; sem ele, mais de R$ 1.000 por ação denuncia."""
    if not acoes or acoes <= 0:
        return None
    if capital:
        return min(acoes, acoes * 1000, key=lambda a: abs(math.log(a / capital)))
    return acoes * 1000 if max(abs(patrimonio or 0), abs(lucro or 0)) * 1000 / acoes > 1000 else acoes


def montar(dados: dict, capital=None) -> dict:
    """Junta fluxos e saldos de UMA empresa e UMA base em anos, trimestres e último saldo.
    `dados` = {(ini, fim): {campo: valor}}."""
    saldos = {fim: v for (ini, fim), v in dados.items() if not ini}
    fluxos = {k: v for k, v in dados.items() if k[0]}

    def saldo(fim: str) -> dict:
        s = dict(saldos.get(fim, {}))
        if "ativos" not in s:
            return {}
        if "aplicacoes" in s and "caixa" in s:
            s["caixa"] += s["aplicacoes"]
        if "divida_cp" in s or "divida_lp" in s:
            s["divida_bruta"] = s.get("divida_cp", 0) + s.get("divida_lp", 0)
        return s

    anos, tri = {}, {}
    for (ini, fim), v in sorted(fluxos.items()):
        meses = _meses(ini, fim)
        if meses == 12 and "lucro" in v:
            ano = {**saldo(fim), **v}
            ano["acoes"] = _acoes_em_unidades(ano.get("acoes"), ano.get("patrimonio"),
                                              ano["lucro"], capital)
            anos[fim] = ano
        if meses not in (3, 6, 9, 12):
            continue
        # Trimestre: o valor publicado ou, se só houver o acumulado do ano (sempre no 4º
        # trimestre), o acumulado menos o do trimestre anterior.
        t = tri.setdefault(fim, {})
        antes = {} if meses == 3 else next(
            (x for (i, f), x in fluxos.items() if i == ini and _meses(i, f) == meses - 3), {})
        for c in CAMPOS_TRI:
            if meses == 3 and c in v:
                t[c] = v[c]
            elif c in v and c in antes:
                t.setdefault(c, v[c] - antes[c])
    tri = {f: t for f, t in tri.items() if "lucro" in t}
    ultimo = max((f for f in saldos if saldo(f)), default=None)
    atual = None
    if ultimo:
        s = saldo(ultimo)
        s["acoes"] = _acoes_em_unidades(s.get("acoes"), s.get("patrimonio"), None, capital)
        atual = (ultimo, s)
    return {"anos": anos, "tri": tri, "atual": atual}


def _lista(d: dict, campos: list) -> list:
    return [None if d.get(c) is None else round(d[c]) for c in campos]


def _acoes_por_unit(composicao: str) -> int | None:
    partes = re.findall(r"(\d+)\s*(?:a[cç][oõaã]|on\b|pn|[a-z]{4}\d)", composicao.lower())
    return sum(map(int, partes)) or None


def ler_cadastro(fca: str, fre: str, cnpjs: set) -> dict:
    cad = defaultdict(dict)
    with zipfile.ZipFile(fca) as z:
        ano = os.path.basename(fca)[4:8]
        for r in _linhas(z, f"fca_cia_aberta_valor_mobiliario_{ano}.csv", cnpjs):
            c = cad[r["CNPJ_Companhia"]]
            if r["Valor_Mobiliario"].startswith(("Aç", "Unit")) and r["Mercado"] == "Bolsa":
                c["segmento"] = r["Segmento"] or c.get("segmento")
                datas = [d for d in (c.get("na_bolsa_desde"), r["Data_Inicio_Listagem"],
                                     r["Data_Inicio_Negociacao"]) if d]
                c["na_bolsa_desde"] = min(datas, default=None)
            if r["Valor_Mobiliario"] == "Units":
                c["unit"] = _acoes_por_unit(r["Composicao_BDR_Unit"]) or c.get("unit")
    with zipfile.ZipFile(fre) as z:
        ano = os.path.basename(fre)[4:8]

        def ultimos(tabela):
            por = defaultdict(list)
            for r in _linhas(z, f"fre_cia_aberta_{tabela}_{ano}.csv", cnpjs):
                por[r["CNPJ_Companhia"]].append(r)
            for cnpj, rs in por.items():
                ultima = max((r["Data_Referencia"], int(r["Versao"])) for r in rs)
                yield cnpj, [r for r in rs if (r["Data_Referencia"], int(r["Versao"])) == ultima]

        def num(x):
            return round(float(x), 2) if x else 0.0

        for cnpj, rs in ultimos("capital_social"):
            quantas = [float(r["Quantidade_Total_Acoes"] or 0) for r in rs
                       if r["Tipo_Capital"] != "Capital Autorizado"]
            cad[cnpj]["capital"] = max(quantas, default=0)
        for cnpj, rs in ultimos("distribuicao_capital"):
            r = rs[-1]
            cad[cnpj]["free_float"] = num(r["Percentual_Total_Acoes_Circulacao"])
            cad[cnpj]["acionistas_pf"] = int(float(r["Quantidade_Acionistas_PF"] or 0))
        for cnpj, rs in ultimos("posicao_acionaria"):
            donos, pf, n_pf = [], [0.0, 0.0, 0.0], 0
            for r in rs:
                if r["ID_Acionista_Relacionado"]:        # sócio do sócio: não é acionista direto
                    continue
                pcts = [num(r[f"Percentual_{x}_Circulacao"]) for x in (
                    "Acao_Ordinaria", "Acao_Preferencial", "Total_Acoes")]
                if r["Tipo_Pessoa_Acionista"] == "PF" or _simples(r["Acionista"]).startswith("familia"):
                    pf, n_pf = [a + b for a, b in zip(pf, pcts)], n_pf + 1
                elif any(pcts):
                    donos.append([r["Acionista"].strip(), *pcts])
            if n_pf:
                donos.append(["Pessoas físicas", *(round(x, 2) for x in pf)])
            cad[cnpj]["acionistas"] = sorted(donos, key=lambda d: (d[0] == "Outros", -d[3]))[:15]
    return cad


def mapear(raizes: set, b3: list, fca: str) -> dict:
    """{4 letras do código: CNPJ na CVM}. A B3 às vezes traz o CNPJ de uma filial, então
    vale a raiz (8 dígitos); quem falta lá sai do código declarado à CVM."""
    matriz, declarado = {}, {}
    ano = os.path.basename(fca)[4:8]
    with zipfile.ZipFile(fca) as z:
        with io.TextIOWrapper(z.open(f"fca_cia_aberta_valor_mobiliario_{ano}.csv"), "latin-1") as f:
            i = f.readline().rstrip("\r\n").split(";").index("Codigo_Negociacao")
            for li in f:
                p = li.split(";")
                matriz[re.sub(r"\D", "", p[0])[:8]] = p[0]
                for tk in re.findall(r"\b([A-Z0-9]{4})\d{1,2}\b", p[i].upper()):
                    declarado.setdefault(tk, p[0])
    saida = {e["issuingCompany"]: matriz.get(e["cnpj"].zfill(14)[:8]) for e in b3 if e.get("cnpj")}
    return {r: saida.get(r) or declarado.get(r) for r in raizes if saida.get(r) or declarado.get(r)}


def _garantir(pasta: str, doc: str, ano: int) -> str | None:
    nome = os.path.join(pasta, f"{doc.lower()}_{ano}.zip")
    if not os.path.exists(nome):
        try:
            with urllib.request.urlopen(URL.format(doc, doc.lower(), ano), timeout=170) as r:
                corpo = r.read()
        except urllib.error.HTTPError as e:
            if e.code == 404:                       # o ano ainda não tem arquivo
                return None
            raise
        with open(nome, "wb") as f:
            f.write(corpo)
    return nome


def main():
    pasta = sys.argv[1] if len(sys.argv) > 1 else tempfile.mkdtemp(prefix="cvm_")
    hoje = date.today().year
    pedidos = ([("DFP", a) for a in range(hoje - ANOS, hoje + 1)]
               + [("ITR", a) for a in range(hoje - ANOS_TRI, hoje + 1)]
               + [(d, a) for d in ("FCA", "FRE") for a in (hoje, hoje - 1)])
    with ThreadPoolExecutor(4) as pool:
        t_b3 = pool.submit(_paginas, EMPRESAS, {})
        arquivos = dict(zip(pedidos, pool.map(lambda p: _garantir(pasta, *p), pedidos)))
        b3 = t_b3.result()
    with open(os.path.join(RAIZ, "data", "b3_ativos.json"), encoding="utf-8") as f:
        raizes = {a["ticker"][:4] for a in json.load(f) if a["tipo"] != "FII"}

    fca = arquivos[("FCA", hoje)] or arquivos[("FCA", hoje - 1)]
    fre = arquivos[("FRE", hoje)] or arquivos[("FRE", hoje - 1)]
    cnpj_de = mapear(raizes, b3, fca)
    cnpjs = set(cnpj_de.values())

    itrs = sorted(a for (d, a), arq in arquivos.items() if d == "ITR" and arq)
    tarefas = [(arq, cnpjs, ("DRE", "BPA", "BPP", "DFC", "DVA"))
               for (d, _), arq in arquivos.items() if d == "DFP" and arq]
    tarefas += [(arquivos[("ITR", a)], cnpjs,
                 ("DRE", "DVA") + (("BPA", "BPP") if a == itrs[-1] else ())) for a in itrs]
    tudo = defaultdict(lambda: defaultdict(dict))        # {(cnpj, base): {(ini, fim): campos}}
    with ProcessPoolExecutor(min(4, os.cpu_count() or 1)) as pool:
        for (_, _, _), parte in zip(tarefas, pool.map(ler_demonstracoes, tarefas)):
            for (cnpj, base, ini, fim), v in parte.items():
                # Arquivos em ordem de ano; o mais novo só completa: o balanço original de
                # cada ano vale mais que a coluna comparativa do seguinte.
                destino = tudo[(cnpj, base)][(ini, fim)]
                for c, x in v.items():
                    destino.setdefault(c, x)

    cad = ler_cadastro(fca, fre, cnpjs)
    capital = {c: v.pop("capital") for c, v in cad.items() if v.get("capital")}
    saida = {}
    for raiz, cnpj in sorted(cnpj_de.items()):
        con, ind = (montar(tudo.get((cnpj, b), {}), capital.get(cnpj)) for b in ("con", "ind"))
        anos = juntar_bases(ind["anos"], con["anos"])
        tri = juntar_bases(ind["tri"], con["tri"])
        if not anos:
            continue
        atual = max((x["atual"] for x in (ind, con) if x["atual"]), key=lambda a: a[0], default=None)
        if con["atual"] and atual and con["atual"][0] == atual[0]:
            atual = con["atual"]
        saida[raiz] = {
            "cnpj": cnpj, **cad.get(cnpj, {}),
            "anos": {f: _lista(v, CAMPOS_ANO) for f, v in sorted(anos.items())[-ANOS - 1:]},
            "tri": {f: _lista(v, CAMPOS_TRI) for f, v in sorted(tri.items())[-24:]},
            "atual": [atual[0], _lista(atual[1], CAMPOS_ANO)] if atual else None}
    if len(saida) < 250:                                 # CVM mudou o formato: não estraga
        raise SystemExit(f"Só {len(saida)} empresas encontradas; arquivo atual mantido.")
    linhas = ",\n".join(f"{json.dumps(k)}: {json.dumps(v, ensure_ascii=False, separators=(',', ':'))}"
                        for k, v in saida.items())
    with open(DESTINO, "w", encoding="utf-8", newline="\n") as f:
        f.write('{"gerado_em": "%s", "campos_ano": %s, "campos_tri": %s, "empresas": {\n%s\n}}\n' % (
            date.today().isoformat(), json.dumps(CAMPOS_ANO), json.dumps(CAMPOS_TRI), linhas))
    print(f"{len(saida)} empresas gravadas; sem balanço: {sorted(raizes - set(saida))}")


if __name__ == "__main__":
    main()
