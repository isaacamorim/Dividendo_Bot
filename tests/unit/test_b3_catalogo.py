"""Busca local da B3: só stdlib, roda no CI sem pandas nem yfinance."""

import pytest

from data import b3_catalogo as b3


def _tickers(termo, **k):
    return [a["ticker"] for a in b3.buscar(termo, **k)]


@pytest.mark.parametrize("termo,primeiro", [
    ("Itaú", "ITUB4"), ("itau", "ITUB4"), ("Banco do Brasil", "BBAS3"),
    ("petr4.sa", "PETR4"), ("PETR", "PETR4"), ("Taesa", "TAEE11"), ("vivo", "VIVT3"),
    ("XP Malls", "XPML11"), ("maxi renda", "MXRF11"), ("eletrobras", "AXIA3"),
])
def test_acha_por_nome_ou_codigo(termo, primeiro):
    assert _tickers(termo)[0] == primeiro


@pytest.mark.parametrize("termo", ["", " ", "a", "de", "%%%", "empresa inexistente xyz"])
def test_termo_sem_resultado(termo):
    assert b3.buscar(termo) == []


def test_respeita_limite_e_informa_o_tipo():
    assert len(_tickers("fundo", limite=5)) == 5
    assert b3.buscar("MXRF11")[0]["tipo"] == "FII"
    assert b3.buscar("ITUB4")[0]["tipo"] == "Ação"


def test_lista_so_tem_codigos_validos_e_sem_repeticao():
    codigos = list(b3._catalogo())
    assert len(codigos) > 300
    assert all(b3.codigo_valido(c) for c in codigos)


def test_sem_arquivo_nao_quebra(monkeypatch):
    monkeypatch.setattr(b3, "_ARQUIVO", "nao/existe.json")
    b3._catalogo.cache_clear()
    try:
        assert b3.buscar("itau") == [] and b3.ativo_da_b3("ITUB4") is None
    finally:
        b3._catalogo.cache_clear()


def test_codigos_unicos_limpa_e_preserva_ordem():
    assert b3.codigos_unicos([" vale3.sa", "PETR4", "", "VALE3", "petr4 "]) == ["VALE3", "PETR4"]


@pytest.mark.parametrize("codigo,ok", [
    ("PETR4", True), ("B3SA3", True), ("HGLG11", True),
    ("PETR", False), ("PETR4F", False), ("ITAÚ4", False), ("../X4", False), ("PETR444", False),
])
def test_codigo_valido(codigo, ok):
    assert b3.codigo_valido(codigo) is ok
