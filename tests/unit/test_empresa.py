"""Cálculo puro da página da empresa: sem pandas, yfinance nem banco (roda no CI)."""

import json
import math
from datetime import date, timedelta

import pytest

from backend.services import empresa_service as emp

NAN = float("nan")


def _serie(n, fim=date(2026, 12, 29), preco=lambda i: 10.0 + i, volume=100):
    """n dias corridos terminando em `fim`."""
    return [(fim - timedelta(days=n - 1 - i), preco(i), volume) for i in range(n)]


@pytest.mark.parametrize("x,esperado", [
    (NAN, None), (math.inf, None), (None, None), ("abc", None), ("1.5", 1.5), (0, 0.0)])
def test_num(x, esperado):
    assert emp._num(x) == esperado


def test_sem_nan_gera_json_valido():
    sujo = {"a": NAN, "b": [1.0, math.inf, {"c": -math.inf}], "d": "x", "e": True, "f": None}
    limpo = emp._sem_nan(sujo)
    json.dumps(limpo, allow_nan=False)
    assert limpo == {"a": None, "b": [1.0, None, {"c": None}], "d": "x", "e": True, "f": None}


@pytest.mark.parametrize("d,meses,esperado", [
    (date(2026, 3, 31), 1, date(2026, 2, 28)), (date(2026, 1, 15), 1, date(2025, 12, 15)),
    (date(2024, 2, 29), 12, date(2023, 2, 28)), (date(2026, 12, 29), 60, date(2021, 12, 29))])
def test_menos_meses(d, meses, esperado):
    assert emp._menos_meses(d, meses) == esperado


def test_medias_so_com_janela_completa():
    assert emp.medias([1, 2, 3, 4], 2) == [None, 1.5, 2.5, 3.5]
    assert emp.medias([1], 2) == [None] and emp.medias([], 2) == []


def test_variacao_do_dia():
    d = date(2026, 1, 1)
    assert emp.variacao_do_dia([(d, 10.0, 1), (d, 11.0, 1)]) == 10.0
    assert emp.variacao_do_dia([(d, 10.0, 1), (d, 11.0, 1), (d, None, 1)]) == 10.0
    # pregão anterior sem preço: comparar com o de antes não seria "do dia"
    assert emp.variacao_do_dia([(d, 10.0, 1), (d, None, 1), (d, 12.0, 1)]) is None
    assert emp.variacao_do_dia([(d, 10.0, 1)]) is None and emp.variacao_do_dia([]) is None


def test_juntar_atualiza_os_ultimos_dias():
    longa = _serie(5)
    ultimo, novo = longa[-1][0], longa[-1][0] + timedelta(days=1)
    curta = longa[-3:-1] + [(ultimo, 99.0, 7), (novo, 100.0, 8)]
    s = emp.juntar(longa, curta)
    assert [x[1] for x in s] == [10.0, 11.0, 12.0, 13.0, 99.0, 100.0]
    assert emp.juntar(longa, []) == longa and emp.juntar([], curta) == curta


def test_juntar_nao_troca_preco_valido_por_ausente():
    longa = _serie(3)
    assert emp.juntar(longa, longa[:2] + [(longa[-1][0], None, None)]) == longa


def test_juntar_reajusta_quando_um_provento_foi_descontado():
    longa = _serie(5, preco=lambda i: 100.0)
    curta = [(d, 95.0, v) for d, _, v in longa[-3:]]          # 5% descontados
    assert [x[1] for x in emp.juntar(longa, curta)] == pytest.approx([95.0] * 5)


def test_juntar_nao_usa_o_dia_em_pregao_como_base():
    longa = _serie(5, preco=lambda i: 100.0)
    s = emp.juntar(longa, [(longa[-1][0], 90.0, 1)])          # queda real, não provento
    assert [x[1] for x in s] == [100.0] * 4 + [90.0]


def test_1a_tem_medias_desde_o_primeiro_ponto():
    serie = _serie(700)
    g = emp.montar_pontos(serie, "1a")
    p0, pn = g["pontos"][0], g["pontos"][-1]
    assert g["intervalo"] == "dia" and p0["data"] == "2025-12-29" and len(g["pontos"]) == 366
    i = next(i for i, x in enumerate(serie) if x[0].isoformat() == p0["data"])
    assert p0["ma200"] == pytest.approx(sum(x[1] for x in serie[i - 199:i + 1]) / 200)
    assert p0["ma50"] == pytest.approx(sum(x[1] for x in serie[i - 49:i + 1]) / 50)
    assert g["variacao_pct"] == round((pn["fechamento"] / p0["fechamento"] - 1) * 100, 2)


def test_periodos_longos_sao_reduzidos_sem_mudar_media_nem_variacao():
    serie = _serie(365 * 20)
    semanal, mensal = emp.montar_pontos(serie, "5a"), emp.montar_pontos(serie, "max")
    assert semanal["intervalo"] == "semana" and 255 <= len(semanal["pontos"]) <= 265
    assert mensal["intervalo"] == "mes" and 238 <= len(mensal["pontos"]) <= 244
    assert mensal["pontos"][0]["fechamento"] == 10.0          # a base é o primeiro dia
    assert mensal["pontos"][0]["ma200"] is None               # não existe história antes
    for g in (semanal, mensal):
        assert g["pontos"][-1]["fechamento"] == serie[-1][1]
        ultimos = [x[1] for x in serie[-200:]]
        assert g["pontos"][-1]["ma200"] == pytest.approx(sum(ultimos) / 200)
    assert sum(p["volume"] for p in mensal["pontos"]) == 100 * len(serie)


def test_max_de_empresa_nova_fica_semanal():
    assert emp.montar_pontos(_serie(800), "max")["intervalo"] == "semana"


def test_serie_curta_ou_vazia():
    assert emp.montar_pontos([], "1a") == {"intervalo": "dia", "variacao_pct": None,
                                             "faixa": None, "pontos": []}
    um = emp.montar_pontos(_serie(1, volume=None), "1a")
    assert um["pontos"] == [{"data": "2026-12-29", "fechamento": 10.0, "volume": None,
                             "ma50": None, "ma200": None}] and um["variacao_pct"] == 0.0


def test_dia_sem_preco_sai_do_grafico():
    s = _serie(5)
    s[2] = (s[2][0], None, 0)
    assert len(emp.montar_pontos(s, "1m")["pontos"]) == 4


def test_ibov_acumula_na_mesma_base_e_tolera_feriado():
    d = [date(2026, 1, x) for x in (2, 5, 6)]
    ibov = [(d[0], 100.0, 0), (d[2], 110.0, 0)]
    assert emp.acumulado(ibov, [x.isoformat() for x in d]) == [
        {"data": "2026-01-02", "variacao_pct": 0.0}, {"data": "2026-01-05", "variacao_pct": 0.0},
        {"data": "2026-01-06", "variacao_pct": 10.0}]
    assert emp.acumulado([], ["2026-01-02"]) == []
    assert emp.acumulado(ibov, ["2025-12-30", "2026-01-02"]) == []     # sem base comparável


def test_rentabilidade_so_onde_ha_historico():
    r = emp.rentabilidade(_serie(200))
    assert r["1m"] is not None and r["6m"] is not None
    assert r["12m"] is None and r["24m"] is None
    assert set(emp.rentabilidade([]).values()) == {None}


COMP = {"moeda": "BRL", "moeda_balanco": "BRL", "valor_mercado": 1000.0, "valor_firma": 1300.0,
        "receita": 500.0, "lucro": 100.0, "ebitda": 200.0, "divida_bruta": 400.0, "caixa": 100.0,
        "volume_medio": 10, "margem_bruta": 0.5, "margem_ebitda": 0.4, "margem_operacional": 0.3,
        "margem_liquida": 0.2, "roa": 0.1, "liquidez_corrente": 0.898,
        "divida_patrimonio": 71.694, "crescimento_receita": -0.196}


def test_extras_no_preco_atual():
    e = emp.indicadores_extras(COMP, 10.0, 11.0, 1.1, False)
    assert (e["valor_mercado"], e["psr"], e["ev_ebitda"]) == (1100.0, 2.2, 7.0)
    assert (e["vpa"], e["divida_liquida_ebitda"], e["divida_bruta_patrimonio"]) == (10.0, 1.5, 0.72)
    assert (e["margem_liquida"], e["crescimento_receita"], e["roa"]) == (20.0, -19.6, 10.0)
    assert e["volume_financeiro_medio"] == 110


def test_extras_balanco_em_outra_moeda_nao_mistura():
    e = emp.indicadores_extras(dict(COMP, moeda_balanco="USD"), 10.0, 10.0, 1.0, False)
    assert e["valor_mercado"] == 1000.0 and e["margem_liquida"] == 20.0
    assert all(e[k] is None for k in ("psr", "ev_ebitda", "receita_12m", "lucro_12m",
                                      "divida_liquida", "divida_liquida_ebitda"))


def test_extras_banco_fii_e_ausentes():
    banco = emp.indicadores_extras(dict(COMP, ebitda=None, margem_bruta=0.0, margem_ebitda=0.0),
                                   10.0, 10.0, 1.0, False)
    assert banco["ev_ebitda"] is None and banco["margem_bruta"] is None
    assert banco["divida_bruta"] is None and banco["divida_liquida"] is None
    fii = emp.indicadores_extras(dict(COMP, margem_liquida=1.24), 10.0, 10.0, 1.0, True)
    assert fii["margem_liquida"] is None and fii["psr"] == 2.0
    assert set(emp.indicadores_extras(None, None, None, None, False).values()) == {None}
    assert set(emp.indicadores_extras({k: NAN for k in COMP}, 10.0, 10.0, None, False)
               .values()) == {None}


@pytest.mark.parametrize("periodo", ["5a", "max"])
def test_faixa_conta_o_pico_que_os_pontos_agrupados_pulam(periodo):
    serie = _serie(4500, preco=lambda i: {4400: 99.0, 4300: 1.0}.get(i, 10.0))
    g = emp.montar_pontos(serie, periodo)
    assert max(p["fechamento"] for p in g["pontos"]) == 10.0      # o pico de um dia não é ponto
    assert g["faixa"] == {"min": 1.0, "max": 99.0}
    assert emp.montar_pontos(serie, "1m")["faixa"] == {"min": 10.0, "max": 10.0}
