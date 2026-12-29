"""
scripts/atualizar_lista_b3.py — Regera data/b3_ativos.json (busca da Watchlist).

Uso (na raiz do projeto):  python scripts/atualizar_lista_b3.py

Fontes públicas e oficiais da B3, sem token:
  - COTAHIST mensal: códigos realmente negociados (ações, units e FIIs);
  - cadastros de empresas e de fundos listados: nomes completos.
Só stdlib. Rode de vez em quando (empresas novas, troca de código): um código que
ainda não esteja na lista continua podendo ser adicionado digitando-o por inteiro.
"""

from __future__ import annotations

import base64
import io
import json
import os
import re
import urllib.request
import zipfile
from concurrent.futures import ThreadPoolExecutor
from datetime import date, timedelta

DESTINO = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
                       "data", "b3_ativos.json")
COTAHIST = "https://bvmf.bmfbovespa.com.br/InstDados/SerHist/COTAHIST_M{:%m%Y}.ZIP"
LISTADOS = "https://sistemaswebb3-listados.b3.com.br/"
EMPRESAS = LISTADOS + "listedCompaniesProxy/CompanyCall/GetInitialCompanies/"
FUNDOS = LISTADOS + "fundsListedProxy/Search/GetListFunds/"

# CODBDI do COTAHIST: 02 lote padrão, 07/08 recuperação judicial/extrajudicial, 12 FII.
TIPO_POR_BDI = {"02": "Ação", "07": "Ação", "08": "Ação", "12": "FII"}
# 3 ON · 4/5/6 PN · 11 unit ou FII. Direitos, recibos e balcão ficam de fora.
CODIGO = re.compile(r"^[A-Z0-9]{4}(3|4|5|6|11)$")


def _baixar(url: str) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    with urllib.request.urlopen(req, timeout=60) as r:
        return r.read()


def _paginas(url: str, filtro: dict) -> list:
    def pagina(n):
        corpo = json.dumps({"language": "pt-br", "pageNumber": n, "pageSize": 120, **filtro})
        return json.loads(_baixar(url + base64.b64encode(corpo.encode()).decode()))
    primeira = pagina(1)
    with ThreadPoolExecutor(4) as pool:
        resto = pool.map(pagina, range(2, primeira["page"]["totalPages"] + 1))
        return primeira["results"] + [r for p in resto for r in p["results"]]


def _mes(dia: date) -> list:
    with zipfile.ZipFile(io.BytesIO(_baixar(COTAHIST.format(dia)))) as z:
        return z.read(z.namelist()[0]).decode("latin-1").splitlines()


def _negociados() -> list:
    """[(ticker, tipo, nome de pregão)] dos dois últimos meses fechados, do mais ao
    menos negociado (essa ordem desempata as sugestões na tela)."""
    ultimo = (date.today().replace(day=1) - timedelta(days=1)).replace(day=1)
    anterior = (ultimo - timedelta(days=1)).replace(day=1)
    achados, giro = {}, {}
    with ThreadPoolExecutor(2) as pool:
        meses = list(pool.map(_mes, (ultimo, anterior)))
    for li in (li for linhas in meses for li in linhas):
        tipo, tk, pregao = TIPO_POR_BDI.get(li[10:12]), li[12:24].strip(), li[27:39].strip()
        if li[:2] == "01" and tipo and CODIGO.match(tk) and pregao != "IBOVESPA":
            achados.setdefault(tk, (tk, tipo, pregao))
            giro[tk] = giro.get(tk, 0) + int(li[170:188])   # VOLTOT
    return sorted(achados.values(), key=lambda a: (-giro[a[0]], a[0]))


def main():
    with ThreadPoolExecutor(3) as pool:
        t_emp = pool.submit(_paginas, EMPRESAS, {})
        t_fii = pool.submit(_paginas, FUNDOS, {"typeFund": "FII"})
        t_neg = pool.submit(_negociados)
        empresas = {e["issuingCompany"]: e["companyName"].strip() for e in t_emp.result()}
        fundos = {f["acronym"]: f["fundName"].strip() for f in t_fii.result()}
        negociados = t_neg.result()
    ativos = []
    for tk, tipo, pregao in negociados:
        nome = (fundos if tipo == "FII" else empresas).get(tk[:4]) or pregao
        ativos.append({"ticker": tk, "tipo": tipo, "pregao": pregao, "nome": nome})
    if len(ativos) < 300:                           # B3 fora do ar/mudou: não estraga a lista
        raise SystemExit(f"Só {len(ativos)} ativos encontrados; lista atual mantida.")
    linhas = ",\n".join(json.dumps(a, ensure_ascii=False) for a in ativos)
    with open(DESTINO, "w", encoding="utf-8", newline="\n") as f:
        f.write(f"[\n{linhas}\n]\n")
    print(f"{len(ativos)} ativos gravados em {DESTINO}")


if __name__ == "__main__":
    main()
