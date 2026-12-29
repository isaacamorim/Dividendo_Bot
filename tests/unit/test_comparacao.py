"""Cálculo puro da comparação com CDI, IPCA e índices (roda no CI, sem rede)."""

from datetime import date, timedelta

import pytest

from backend.services import comparacao_service as c


def test_cdi_rende_a_partir_do_dia_seguinte():
    s = c.indice_cdi([(date(2026, 1, 5), 1.0), (date(2026, 1, 6), 2.0)])
    assert [(d.day, round(n, 4)) for d, n, _ in s] == [(5, 100.0), (6, 101.0), (7, 103.02)]
    assert c.indice_cdi([]) == []


def test_ipca_conta_quando_o_mes_termina():
    s = c.indice_ipca([(date(2025, 12, 1), 1.0), (date(2026, 1, 1), 2.0)])
    assert [(d.isoformat(), round(n, 4)) for d, n, _ in s] == [
        ("2025-12-01", 100.0), ("2026-01-01", 101.0), ("2026-02-01", 103.02)]
    assert c.indice_ipca([]) == []


def test_brent_em_reais_usa_o_ultimo_dolar():
    d = [date(2026, 1, x) for x in (1, 2, 3)]
    assert c.em_reais([(d[0], 80.0, 1), (d[1], 80.0, 1), (d[2], None, 1)], [(d[1], 5.0, 0)]) == [
        (d[1], 400.0, None)]


@pytest.mark.parametrize("meses,pontos", [(12, 54), (60, 263), (120, 122)])
def test_datas_reduzidas_com_base_e_fim(meses, pontos):
    fim = date(2026, 12, 29)
    datas = [fim - timedelta(days=i) for i in range(4000)][::-1]
    r = c.datas_do_grafico(datas, meses)
    assert r[0] == date(2026 - meses // 12, 12, 29) and r[-1] == fim
    assert abs(len(r) - pontos) <= 2
