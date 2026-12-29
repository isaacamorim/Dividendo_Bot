"""Regras de proventos: sem banco, sem rede e sem pandas (roda no CI)."""

import threading
from datetime import date, timedelta

import pytest

from backend.services import proventos_service as ps

HOJE = date(2026, 12, 29)


def ev(ano, mes, dia, valor):
    d = date(ano, mes, dia)
    return {"data_ex": d, "data_com": d - timedelta(days=1), "valor": valor}


def dados(eventos, desde=date(2016, 12, 29), preco=10.0, desdobramentos=()):
    return {"desde": desde, "preco": preco, "eventos": sorted(eventos, key=lambda e: e["data_ex"]),
            "desdobramentos": list(desdobramentos)}


def mensais(anos, valor=0.1):
    return [ev(a, m, 3, valor) for a in anos for m in range(1, 13)]


def hist(d):
    return ps.historico_ativo("TEST3", d, HOJE)


# ── histórico do ativo ──

def test_12m_nao_conta_o_dia_que_completa_um_ano():
    r = hist(dados([ev(2025, 12, 29, 5.0), ev(2025, 12, 30, 0.3), ev(2026, 6, 1, 0.35)]))
    assert r["total_12m"] == 0.65
    assert r["dy_12m"] == 6.5


def test_ano_bissexto():
    assert ps.um_ano_antes(date(2028, 2, 29)) == date(2027, 2, 28)


def test_media_e_crescimento_ignoram_ano_corrente():
    eventos = [ev(a, 5, 4, v) for a, v in
               ((2020, 1.0), (2021, 1.0), (2022, 1.0), (2023, 2.0), (2024, 2.0), (2025, 2.0))]
    r = hist(dados(eventos + [ev(2026, 5, 4, 99.0)], preco=1000.0))
    assert r["media_anual_5a"] == 1.6
    assert r["crescimento_5a_pct"] == 14.9          # 1 → 2 em 5 anos, ao ano
    assert r["por_ano"][-1] == {"ano": 2026, "total": 99.0, "parcial": True}
    assert not any(a["parcial"] for a in r["por_ano"][:-1])


def test_crescimento_omitido_com_base_atipica():
    # PETR4: quase nada em 2020
    r = hist(dados([ev(2020, 7, 3, 0.0005)] + [ev(a, 5, 4, 5.0) for a in range(2021, 2027)]))
    assert r["crescimento_5a_pct"] is None and r["media_anual_5a"] == 5.0
    assert any("2020" in a for a in r["avisos"])


def test_ano_sem_pagamento_de_empresa_conta_como_zero():
    r = hist(dados([ev(a, 5, 4, 1.0) for a in (2020, 2021, 2022, 2024, 2025, 2026)]))
    assert {"ano": 2023, "total": 0.0, "parcial": False} in r["por_ano"]
    assert r["media_anual_5a"] == 0.8


def test_buraco_do_yahoo_em_fii_nao_vira_zero():
    eventos = [ev(2017, 1, 3, 0.1)] + mensais([2022])[4:] + mensais([2023, 2024, 2025, 2026])
    r = hist(dados(eventos))
    assert r["frequencia"] == "mensal"
    assert [(a["ano"], a["parcial"]) for a in r["por_ano"]] == [
        (2022, True), (2023, False), (2024, False), (2025, False), (2026, True)]
    assert r["media_anual_5a"] is None and r["crescimento_5a_pct"] is None
    assert r["media_disponivel"] == {"anos": 3, "valor": 1.2}
    assert any("2018 a 2021" in a for a in r["avisos"])
    assert r["pagamentos"][-1]["data_ex"].startswith("2022")


def test_estreia_na_bolsa_e_ano_parcial():
    r = hist(dados([ev(2025, 8, 1, 1.0), ev(2026, 8, 3, 1.0)], desde=date(2025, 7, 10)))
    assert [a["ano"] for a in r["por_ano"]] == [2025, 2026]
    assert all(a["parcial"] for a in r["por_ano"]) and r["media_anual_5a"] is None


@pytest.mark.parametrize("meses, esperado", [
    (range(1, 13), "mensal"), ((2, 5, 8, 11), "trimestral"), ((4, 10), "semestral"),
    ((4,), "anual"), ((1, 2, 3, 5, 7, 8, 9), "irregular")])
def test_frequencia(meses, esperado):
    r = hist(dados([ev(a, m, 3, 0.1) for a in (2024, 2025, 2026) for m in meses]))
    assert r["frequencia"] == esperado


def test_frequencia_que_mudou_e_irregular():
    assert hist(dados([ev(2025, 4, 3, 1)] + mensais([2026])))["frequencia"] == "irregular"


def test_sem_proventos_e_sem_yahoo():
    r = hist(dados([]))
    assert (r["total_12m"], r["dy_12m"], r["frequencia"], r["pagamentos"]) == (0, 0, None, [])
    fora = hist(None)
    assert fora["total_12m"] is None and fora["por_ano"] == [] and fora["avisos"]


def test_dy_absurdo_e_omitido():
    r = hist(dados([ev(2026, 5, 4, 9.0)]))
    assert r["dy_12m"] is None and r["total_12m"] == 9.0


def test_pagamentos_mais_recente_primeiro():
    r = hist(dados([ev(2026, 3, 3, 0.1), ev(2026, 6, 2, 0.2)]))
    assert r["pagamentos"][0] == {"data_com": "2026-06-01", "valor": 0.2, "data_ex": "2026-06-02"}


def _vezes(r):
    return {m["mes"]: m["vezes"] for m in r["radar"]["meses"] if m["vezes"]}


def test_radar_conta_anos_com_data_com_no_mes():
    # ex em 1º de junho = data-com em maio; dois no mesmo mês contam uma vez
    eventos = [ev(a, 6, 1, 1.0) for a in range(2017, 2027)] + [ev(2025, 11, d, 1.0) for d in (5, 20)]
    r = hist(dados(eventos))
    assert r["radar"]["anos"] == 5 and len(r["radar"]["meses"]) == 12
    assert _vezes(r) == {5: 5, 11: 1}


def test_radar_ignora_mes_em_andamento():
    r = hist(dados([ev(a, 12, 10, 1.0) for a in range(2020, 2027)]))
    assert _vezes(r) == {12: 5}                     # 2021 a 2025; dezembro/2026 não fechou


def test_radar_com_pouco_historico():
    novo = dados([ev(2026, 8, 3, 1.0)], desde=date(2026, 3, 2))
    assert hist(novo)["radar"] is None
    assert hist(dados([]))["radar"] is None and hist(None)["radar"] is None
    buraco = [ev(2017, 1, 3, 0.1)] + mensais([2022])[4:] + mensais([2023, 2024, 2025, 2026])
    r = hist(dados(buraco))
    assert r["radar"]["anos"] == 4 and all(m["vezes"] == 4 for m in r["radar"]["meses"])


def test_preco_teto_bazin():
    eventos = [ev(a, 5, 4, 0.6) for a in range(2020, 2027)]
    t = hist(dados(eventos, preco=8.0))["preco_teto_bazin"]
    assert (t["valor"], t["preco_atual"], t["diferenca_pct"]) == (10.0, 8.0, 25.0)
    assert hist(dados(eventos, preco=None))["preco_teto_bazin"] is None
    assert hist(dados(eventos, desde=date(2024, 1, 2)))["preco_teto_bazin"] is None
    assert hist(dados([]))["preco_teto_bazin"] is None


def test_numero_magico():
    eventos = mensais([2024, 2025, 2026])[:-1] + [ev(2026, 12, 1, 0.3)]     # último extraordinário
    n = ps.historico_ativo("MXRF11", dados(eventos, preco=10.0), HOJE)["numero_magico"]
    assert n["ultimo"] == {"rendimento": 0.3, "cotas": 34, "investimento": 340.0,
                           "data_com": "2026-11-30"}
    assert n["media_12m"]["cotas"] == 86            # 1,40 em 12 meses: arredonda para cima
    exato = ps.historico_ativo("MXRF11", dados(mensais([2024, 2025, 2026]), preco=10.0), HOJE)
    assert exato["numero_magico"]["ultimo"]["cotas"] == 100


def test_numero_magico_so_para_fii_mensal_com_dados():
    mensal = mensais([2024, 2025, 2026])
    assert ps.historico_ativo("ITUB4", dados(mensal), HOJE)["numero_magico"] is None
    for d in (dados(mensal, preco=None), dados([]), dados([ev(2026, 6, 1, 1.0)]), None):
        assert ps.historico_ativo("MXRF11", d, HOJE)["numero_magico"] is None


# ── não registrados ──

def pend(eventos, recebidos=(), lotes=None, **kw):
    lotes = lotes or [{"data": date(2020, 1, 2), "qtd": 100}]
    recs = [{"data": d, "valor": v} for d, v in recebidos]
    return ps.nao_registrados("TEST3", lotes, recs, dados(eventos, **kw), HOJE)


def test_compra_no_dia_ex_nao_tem_direito():
    e = [ev(2026, 6, 2, 0.5)]
    assert pend(e, lotes=[{"data": date(2026, 6, 2), "qtd": 10}]) == []
    assert len(pend(e, lotes=[{"data": date(2026, 6, 1), "qtd": 10}])) == 1


def test_quantidade_e_a_da_epoca():
    p = pend([ev(2026, 6, 2, 0.5)], lotes=[{"data": date(2026, 1, 5), "qtd": 100},
                                          {"data": date(2026, 7, 1), "qtd": 50}])[0]
    assert (p["quantidade"], p["quantidade_atual"], p["total_estimado"]) == (100, 150, 50.0)


@pytest.mark.parametrize("valor", [0.5, 0.425, 0.4125])
def test_registro_bruto_ou_liquido_casa(valor):
    assert pend([ev(2026, 6, 2, 0.5)], [(date(2026, 6, 11), valor)]) == []


def test_registro_dividido_em_partes_casa():
    # dividendo + JCP no mesmo dia, e parcelas em meses diferentes
    assert pend([ev(2026, 6, 2, 0.5)], [(date(2026, 6, 11), 0.2), (date(2026, 6, 11), 0.3)]) == []
    assert pend([ev(2026, 6, 2, 0.5)], [(date(2026, 8, 20), 0.25), (date(2026, 9, 20), 0.25)]) == []


def test_um_registro_nao_cobre_dois_proventos():
    eventos = [ev(2026, 9, 1, 0.1), ev(2026, 10, 1, 0.1), ev(2026, 11, 3, 0.1)]
    p = pend(eventos, [(date(2026, 9, 15), 0.1), (date(2026, 11, 13), 0.1)])
    assert [x["data_ex"] for x in p] == ["2026-10-01"]


def test_valor_diferente_continua_pendente_mas_avisa():
    p = pend([ev(2026, 6, 2, 0.5)], [(date(2026, 6, 11), 0.2)])
    assert p[0]["registro_parecido"] == {"data_pagamento": "2026-06-11", "valor_por_acao": 0.2}


def test_desdobramento_volta_ao_valor_da_epoca():
    # BBAS3: JCP de R$ 0,41 antes do desdobramento 2:1 aparece no Yahoo como 0,205
    split = [(date(2024, 4, 16), 2.0)]
    eventos = [ev(2024, 3, 12, 0.205), ev(2024, 6, 12, 0.3)]
    p = pend(eventos, desdobramentos=split)
    assert [x["valor_por_acao"] for x in p] == [0.3, 0.41]
    assert len(pend(eventos, [(date(2024, 3, 27), 0.41)], desdobramentos=split)) == 1


# ── carteira ──

def rec(tk, dia, valor, total):
    return {"ticker": tk, "data": dia, "valor": valor, "total": total}


def test_resumo_da_carteira():
    posicoes = [{"ticker": "AAAA3", "pm": 10.0, "lotes": [{"data": date(2025, 1, 2), "qtd": 100}]},
                {"ticker": "BBBB3", "pm": 5.0, "lotes": [{"data": date(2026, 1, 2), "qtd": 200}]}]
    recebidos = [rec("AAAA3", date(2025, 3, 10), 0.4, 40.0), rec("AAAA3", date(2026, 3, 10), 0.5, 50.0),
                 rec("VEND3", date(2026, 4, 1), 1.0, 30.0)]
    r = ps.resumo_proventos(posicoes, recebidos, {
        "AAAA3": dados([ev(2025, 3, 3, 0.4), ev(2026, 3, 3, 0.5)]), "BBBB3": None}, HOJE)
    assert (r["recebido_total"], r["recebido_12m"], r["investido"]) == (120.0, 80.0, 2000.0)
    assert r["yield_custo_pct"] == 2.5              # VEND3 já saiu: fica fora do yield
    assert r["renda_anual_estimada"] == 50.0
    assert r["por_mes"][0] == {"mes": "2025-03", "total": 40.0}
    assert r["por_ano"] == [{"ano": 2025, "total": 40.0, "parcial": False},
                            {"ano": 2026, "total": 80.0, "parcial": True}]
    porta = {a["ticker"]: a for a in r["por_ativo"]}
    assert porta["AAAA3"]["yield_custo_pct"] == 5.0
    assert porta["BBBB3"]["renda_anual_estimada"] is None
    assert porta["VEND3"]["quantidade"] == 0
    assert r["nao_registrados"] == [] and "BBBB3" in r["avisos"][0]


def test_carteira_vazia():
    r = ps.resumo_proventos([], [], {}, HOJE)
    assert r["recebido_total"] == 0 and r["yield_custo_pct"] is None
    assert r["renda_anual_estimada"] is None and r["avisos"] == []


# ── cache ──

@pytest.fixture
def cache_limpo(monkeypatch):
    monkeypatch.setattr(ps, "_cache", {})
    monkeypatch.setattr(ps, "_travas", {})


def test_pedidos_simultaneos_baixam_uma_vez(cache_limpo, monkeypatch):
    chamadas, liberar = [], threading.Event()

    def baixar(tk):
        chamadas.append(tk)
        liberar.wait(5)
        return {"tk": tk}
    monkeypatch.setattr(ps, "_baixar", baixar)
    ts = [threading.Thread(target=ps.coletar, args=("PETR4",)) for _ in range(5)]
    [t.start() for t in ts]
    liberar.set()
    [t.join() for t in ts]
    assert chamadas == ["PETR4"]


def test_falha_usa_ultimo_dado_e_nao_insiste(cache_limpo, monkeypatch):
    agora, chamadas = [1000.0], []
    monkeypatch.setattr(ps.time, "monotonic", lambda: agora[0])
    monkeypatch.setattr(ps, "_baixar", lambda tk: {"ok": 1})
    assert ps.coletar("PETR4") == {"ok": 1}

    def cai(tk):
        chamadas.append(tk)
        raise ConnectionError
    monkeypatch.setattr(ps, "_baixar", cai)
    agora[0] += ps._TTL_S + 1
    assert ps.coletar("PETR4") == {"ok": 1}         # venceu, Yahoo caiu: serve o antigo
    ps.coletar("PETR4")
    assert chamadas == ["PETR4"]
    assert ps.coletar("VALE3") is None              # nunca teve dado


def test_carteira_nao_espera_yahoo_travado(cache_limpo, monkeypatch):
    solta = threading.Event()
    monkeypatch.setattr(ps, "_ESPERA_CARTEIRA_S", 0.2)
    monkeypatch.setattr(ps, "_baixar", lambda tk: solta.wait(5) if tk == "LENT3" else {"ok": 1})
    r = ps.coletar_varios(["LENT3", "PETR4"])
    solta.set()
    assert r == {"LENT3": None, "PETR4": {"ok": 1}}
