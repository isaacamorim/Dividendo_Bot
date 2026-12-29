"""
data/b3_catalogo.py — Busca de ações e FIIs da B3 numa lista local (sem rede, sem token).

A lista (b3_ativos.json) sai dos arquivos oficiais da B3 via scripts/atualizar_lista_b3.py.
Serve só para SUGERIR: quem confirma que o ativo existe continua sendo o yfinance.
"""

from __future__ import annotations

import json
import os
import re
import unicodedata
from functools import lru_cache

_ARQUIVO = os.path.join(os.path.dirname(os.path.abspath(__file__)), "b3_ativos.json")
_CODIGO = re.compile(r"^[A-Z0-9]{4}\d{1,2}$")

# A B3 abrevia nos cadastros; quem busca escreve por extenso (e vice-versa).
_SINONIMOS = {"bco": "banco", "cia": "companhia", "fdo": "fundo", "inv": "investimento"}
_IGNORAR = {"de", "do", "da", "dos", "das", "e", "sa", "s", "a"}

# Marcas conhecidas que não aparecem no nome oficial (chave = 4 letras do código).
_APELIDOS = {
    "VIVT": "vivo", "PCAR": "pao de acucar", "BHIA": "via varejo", "AXIA": "eletrobras",
    "MOTV": "ccr", "ISAE": "cteep transmissao paulista", "B3SA": "bolsa bovespa",
    "NATU": "natura", "MBRF": "brf sadia perdigao marfrig", "SBSP": "sabesp",
    "CSMG": "copasa", "TAEE": "taesa", "RADL": "drogasil droga raia", "HGLG": "cshg logistica",
}


def limpar_codigo(texto: str) -> str:
    """' petr4.sa ' → 'PETR4'."""
    t = (texto or "").strip().upper()
    return t[:-3] if t.endswith(".SA") else t


def codigo_valido(ticker: str) -> bool:
    """Formato de código da B3 (4 letras/números + 1 ou 2 dígitos)."""
    return bool(_CODIGO.match(ticker))


def codigos_unicos(textos: list) -> list:
    """Limpa e tira vazios/repetidos, preservando a ordem."""
    return list(dict.fromkeys(t for t in map(limpar_codigo, textos) if t))


def _palavras(texto: str) -> list:
    sem_acento = unicodedata.normalize("NFKD", texto or "").encode("ascii", "ignore").decode()
    ps = re.findall(r"[a-z0-9]+", sem_acento.lower())
    return [_SINONIMOS.get(p, p) for p in ps]


@lru_cache(maxsize=1)
def _catalogo() -> dict:
    """{ticker: {ativo, palavras}}. Arquivo ausente/corrompido → vazio (a tela segue
    aceitando o código exato)."""
    try:
        with open(_ARQUIVO, encoding="utf-8") as f:
            ativos = json.load(f)
        return {a["ticker"]: {"ativo": a, "palavras": _palavras(
            f"{a['ticker']} {a['pregao']} {_APELIDOS.get(a['ticker'][:4], '')} {a['nome']}")}
            for a in ativos}
    except (OSError, ValueError, KeyError, TypeError):
        return {}


def ativo_da_b3(ticker: str) -> dict | None:
    item = _catalogo().get(ticker)
    return item["ativo"] if item else None


def buscar(termo: str, limite: int = 8) -> list:
    """Ativos em que toda palavra do termo inicia alguma palavra do código ou do nome.
    Código exato primeiro, depois código começando pelo termo, depois nome; empate =
    mais negociado (ordem do arquivo). Sem nenhum, tenta o nome sem espaços."""
    termos = [p for p in _palavras(limpar_codigo(termo))[:8] if p not in _IGNORAR]
    junto = "".join(termos)
    if len(junto) < 2:
        return []
    itens = list(_catalogo().items())
    achados = [(tk, i) for tk, i in itens
               if all(any(p.startswith(t) for p in i["palavras"]) for t in termos)]
    if not achados and len(junto) >= 4:             # "bb seguridade" x "BBSEGURIDADE"
        achados = [(tk, i) for tk, i in itens if junto in "".join(i["palavras"])]

    def nivel(tk):
        codigo = tk.lower()
        return 0 if codigo == junto else 1 if codigo.startswith(junto) else 2
    achados.sort(key=lambda x: nivel(x[0]))         # sort estável mantém a liquidez
    return [{k: i["ativo"][k] for k in ("ticker", "nome", "tipo")}
            for _, i in achados[:limite]]
