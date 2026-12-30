"""Balanços: cálculo dos indicadores, checklist e leitura dos arquivos da CVM (sem rede)."""

import io
import os
import sys
import zipfile
from datetime import date

import pytest

from backend.services import balancos_service as b

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "..", "scripts"))
import atualizar_balancos as cvm  # noqa: E402

# Petrobras 2025, em R$ mil, como está na CVM.
PETR = dict(receita=497549000, lucro_bruto=236998000, ebit=145628000, depreciacao=-84388000,
            lucro=110605000, lucro_controlador=110129000, ativos=1223389000,
            ativo_circulante=140026000, passivo_circulante=198368000, caixa=50608000,
            divida_bruta=384025000, patrimonio=417587000, minoritarios=1801000, acoes=12888732761)


def test_indicadores_da_petrobras_2025():
    i = b.indicadores(b.normalizar(PETR), 30.82, 3.28, 1.0, 1)
    esperado = {"pl": 3.61, "pvp": 0.96, "psr": 0.80, "lpa": 8.54, "vpa": 32.26, "dy": 10.64,
                "payout": 38.39, "margem_bruta": 47.63, "margem_ebitda": 46.23,
                "margem_ebit": 29.27, "roe": 26.49, "roa": 9.04, "divida_liquida_ebitda": 1.45,
                "divida_bruta_patrimonio": 0.92, "liquidez_corrente": 0.71}
    for k, v in esperado.items():
        assert i[k] == pytest.approx(v, abs=0.02), k


def test_desdobramento_e_unit():
    n = b.normalizar(PETR)
    base = b.indicadores(n, 30.0, 1.0, 1.0, 1)
    dobro = b.indicadores(n, 15.0, 0.5, 2.0, 1)           # cotação já vem dividida por 2
    assert dobro["pl"] == base["pl"] and dobro["psr"] == base["psr"]
    assert dobro["lpa"] == pytest.approx(base["lpa"] / 2, abs=0.01)
    unit = b.indicadores(n, 90.0, 3.0, 1.0, 3)
    assert (unit["pl"], unit["pvp"], unit["psr"]) == (base["pl"], base["pvp"], base["psr"])
    sem = b.indicadores(n, 30.0, 1.0, 1.0, None)
    assert sem["pl"] is None and sem["roe"] == base["roe"]


def test_prejuizo_banco_e_ausentes():
    i = b.indicadores(b.normalizar(dict(PETR, lucro=-1, lucro_controlador=-1)), 30, 1, 1, 1)
    assert i["pl"] is None and i["payout"] is None and i["roe"] is not None
    banco = {k: v for k, v in PETR.items() if k in ("receita", "lucro", "lucro_controlador",
                                                    "ativos", "patrimonio", "acoes")}
    i = b.indicadores(b.normalizar(banco), 30, 1, 1, 1)
    assert i["pl"] and i["ev_ebitda"] is None and i["divida_bruta_patrimonio"] is None
    assert set(b.indicadores(b.normalizar({}), None, None, 1, 1).values()) == {None}
    negativo = b.indicadores(b.normalizar(dict(PETR, patrimonio=-5, minoritarios=0)), 30, 1, 1, 1)
    assert negativo["roe"] is None and negativo["pvp"] is None


def test_receita_zero_e_minoritarios():
    n = b.normalizar(dict(PETR, receita=0, lucro_controlador=None, minoritarios=0))
    assert n["receita"] is None and n["lucro_controlador"] == n["lucro"]
    n = b.normalizar(dict(PETR, lucro_controlador=None, minoritarios=200000000))
    assert n["lucro_controlador"] is None                 # não dá para saber


def test_cagr():
    assert b.cagr(100, 200, 5) == 14.87
    assert b.cagr(-1, 200, 5) is None and b.cagr(None, 1, 5) is None and b.cagr(5, 0, 5) is None


def _tri(*fins):
    return [(date.fromisoformat(f), {"receita": 10, "lucro": 1, "lucro_controlador": None,
                                     "ebit": 2, "ebitda": None}) for f in fins]


def test_ultimos_12_meses():
    q = ["2025-12-31", "2026-03-31", "2026-06-30", "2026-09-30"]
    r = b.ultimos_12_meses(_tri(*q), {"patrimonio": 100, "divida_liquida": 7})
    assert (r["receita"], r["lucro_controlador"], r["ebitda"], r["divida_liquida"]) == (40, 4, None, 7)
    assert b.ultimos_12_meses(_tri(*q[1:]), {}) is None
    assert b.ultimos_12_meses(_tri("2025-06-30", *q[1:]), {}) is None      # falta um no meio


def test_dy_nao_inventa_zero():
    cot = {"fechos": [(date(2025, 12, 30), 10.0)], "splits": [(date(2026, 5, 1), 2.0)],
           "proventos": [], "desde": date(2020, 1, 1)}
    assert b._mercado_em(cot, date(2025, 12, 31), 0) == (10.0, 0, 2.0)
    assert b._mercado_em(cot, date(2025, 12, 31), 500)[1] is None
    assert b._mercado_em(dict(cot, desde=date(2025, 6, 1)), date(2025, 12, 31), 0)[1] is None
    assert b._mercado_em(None, date(2025, 12, 31), 0) == (None, None, 1.0)


def test_checklist():
    anos = [{"ano": a, "lucro": 1.0, "indicadores": {"dy": 6.0}, "crescimento_receita_5a": 3.0,
             "crescimento_lucro_5a": None} for a in range(2020, 2026)]
    atual = {"indicadores": {"payout": 120.0, "roe": 12.0, "divida_bruta_patrimonio": None}}
    tri = [(date(2026, 1, 1), {"lucro": -1 if i == 3 else 1}) for i in range(20)]
    r = {x["id"]: x for x in b.checklist(anos, atual, tri, date(2023, 1, 1), 5e6, date(2026, 12, 29))}
    assert {k: v["ok"] for k, v in r.items()} == {
        "anos_bolsa": False, "lucro_anual": True, "lucro_trimestral": False, "dividendos_5a": True,
        "payout": False, "roe": True, "divida": None, "receita_5a": True, "lucro_5a": None,
        "liquidez": False}
    assert r["roe"]["detalhe"] == "12,0%" and r["divida"]["detalhe"] is None
    assert all(x["ok"] is None for x in b.checklist([], None, [], None, None, date(2026, 1, 1)))


def test_arquivo_gerado_esta_integro():
    base = b._base()
    assert len(base["empresas"]) > 250
    for raiz, e in base["empresas"].items():
        assert e["anos"] and all(len(v) == len(base["campos_ano"]) for v in e["anos"].values()), raiz
        assert all(len(v) == len(base["campos_tri"]) for v in e["tri"].values()), raiz
    p = base["empresas"]["PETR"]["anos"]["2025-12-31"]
    assert dict(zip(base["campos_ano"], p))["receita"] == PETR["receita"]


# ── Gerador ──────────────────────────────────────────────────────────────────

@pytest.mark.parametrize("tab,conta,ds,campo", [
    ("DRE", "3.11", "Lucro/Prejuízo Consolidado do Período", "lucro"),
    ("DRE", "3.11", "Lucro ou Prejuízo Líquido Consolidado do Período", "lucro"),
    ("DRE", "3.09", "Lucro/Prejuízo do Período", "lucro"),
    ("DRE", "3.11", "Resultado Líquido das Operações Continuadas", None),
    ("DRE", "3.11.01", "Atribuído a Sócios da Empresa Controladora", "lucro_controlador"),
    ("DRE", "3.11.02", "Atribuído a Sócios Não Controladores", None),
    ("BPP", "2.03", "Provisões", None), ("BPP", "2.07", "Patrimônio Líquido Consolidado", "patrimonio"),
    ("BPP", "2.02.01", "Depósitos", None), ("BPA", "1.01", "Caixa e Equivalentes de Caixa", None),
    ("DFC", "6.03.05", "Dividendos pagos a acionistas da Petrobras", "+proventos_pagos"),
    ("DFC", "6.03.06", "Dividendos pagos a acionistas não controladores", None),
])
def test_contas_da_cvm(tab, conta, ds, campo):
    assert cvm._campo(tab, conta, cvm._simples(ds)) == campo


def test_trimestres_a_partir_do_acumulado():
    d = {("2025-01-01", "2025-03-31"): {"lucro": 10, "depreciacao": 1},
         ("2025-01-01", "2025-06-30"): {"lucro": 30, "depreciacao": 3},
         ("2025-04-01", "2025-06-30"): {"lucro": 20},
         ("2025-01-01", "2025-09-30"): {"lucro": 60, "depreciacao": 6},
         ("2025-01-01", "2025-12-31"): {"lucro": 100, "depreciacao": 10}}
    r = cvm.montar(d)
    assert {f[5:7]: (t["lucro"], t["depreciacao"]) for f, t in r["tri"].items()} == {
        "03": (10, 1), "06": (20, 2), "09": (30, 3), "12": (40, 4)}
    assert list(r["anos"]) == ["2025-12-31"]


@pytest.mark.parametrize("texto,n", [("1 ON / 2 PN", 3), ("1 KLBN3 + 4 KLBN4", 5), ("1 ON e 2 PN", 3),
                                     ("2 ações preferenciais e 1 ação ordinária", 3), ("", None)])
def test_composicao_da_unit(texto, n):
    assert cvm._acoes_por_unit(texto) == n


def test_quantidade_de_acoes_em_milhares():
    assert cvm._acoes_em_unidades(4539007, 188926000, 13814000) == 4539007000        # VALE3
    assert cvm._acoes_em_unidades(12888732761, 417587000, 110129000) == 12888732761
    assert cvm._acoes_em_unidades(0, 1, 1) is None
    assert cvm._acoes_em_unidades(492547, 300000, 1, 492576765) == 492547000         # PCAR3
    assert cvm._acoes_em_unidades(2709, 1, 1, 54197000) == 2709000        # após grupamento


def test_consolidado_em_branco_nao_vira_zero():
    assert cvm._em_branco({"lucro": 0, "receita": 0}) and cvm._em_branco({"ativos": 0.0})
    assert not cvm._em_branco({"lucro": -5}) and not cvm._em_branco({"fco": 0})
    juntos = cvm.juntar_bases({"2024-12-31": "i", "2025-03-31": "i", "2025-06-30": "i"},
                              {"2025-03-31": "c"})
    assert juntos == {"2024-12-31": "i", "2025-03-31": "c"}


def test_nenhum_balanco_gravado_esta_em_branco():
    base = b._base()
    for raiz, e in base["empresas"].items():
        for v in e["anos"].values():
            assert dict(zip(base["campos_ano"], v))["lucro"] != 0, raiz


def test_quantidade_de_acoes_fora_da_realidade():
    assert b._plausivel(54267151083, 1.0, 5367528538) is False                       # CMIN3
    assert b._plausivel(700e6, 5.0, 3506e6) and not b._plausivel(None, 1.0, 1e6)


def test_ler_comunicados():
    cab = ("CNPJ_Companhia;Nome_Companhia;Codigo_CVM;Data_Referencia;Categoria;Tipo;Especie;Assunto;"
           "Data_Entrega;Tipo_Apresentacao;Protocolo_Entrega;Versao;Link_Download")

    def linha(cnpj, cat, dia, link="https://www.rad.cvm.gov.br/x"):
        return f"{cnpj};N;1;2026-01-01;{cat};;;Título;{dia};AP;1;1;{link}"
    corpo = io.BytesIO()
    with zipfile.ZipFile(corpo, "w") as z:
        z.writestr("ipe.csv", "\n".join([
            cab, linha("A", "Fato Relevante", "2026-01-02"), linha("A", "Aviso aos Acionistas", "2026-01-05"),
            linha("A", "Reunião da Administração", "2026-01-06"), linha("B", "Fato Relevante", "2026-01-02"),
            linha("A", "Fato Relevante", "2026-01-07", "javascript:alert(1)")]).encode("latin-1"))
    r = b.ler_ipe(corpo.getvalue(), {"A"})
    assert [(c["data"], c["categoria"]) for c in r["A"]] == [
        ("2026-01-05", "Aviso aos Acionistas"), ("2026-01-02", "Fato Relevante")] and list(r) == ["A"]


# ── Atualização automática ───────────────────────────────────────────────────

def _empresas(n=300, atual="2026-09-30", **troca):
    ano = {**dict.fromkeys(cvm.CAMPOS_ANO, 100), **troca}
    return {f"E{i:03}": {"cnpj": str(i), "acionistas": [["Dono", 1, 1, 1]],
                         "anos": {"2025-12-31": [ano[c] for c in cvm.CAMPOS_ANO]},
                         "tri": {"2026-09-30": [1] * len(cvm.CAMPOS_TRI)},
                         "atual": [atual, []]} for i in range(n)}


def test_conferir_aceita_o_normal():
    antigo = _empresas(atual="2026-06-30")
    assert cvm.conferir(_empresas(), antigo) is None
    assert cvm.conferir(_empresas(), {}) is None                      # primeira vez
    novo = _empresas()
    novo["E001"]["anos"]["2025-12-31"][0] = 999                       # uma republicou
    assert cvm.conferir(novo, antigo) is None


@pytest.mark.parametrize("novo,motivo", [
    (_empresas(200), "só 200 empresas"), (_empresas(280), "só 280 empresas"),
    (_empresas(atual="2025-12-31"), "balanço mais antigo"),
    (_empresas(depreciacao=None), "depreciacao (anos) sumiu"),
    (_empresas(receita=100000), "receita (anos) mudou"),
    ({k: {**v, "acionistas": []} for k, v in _empresas().items()}, "perderam os acionistas"),
])
def test_conferir_recusa_arquivo_estranho(novo, motivo):
    assert motivo in cvm.conferir(novo, _empresas())


def test_cadastro_do_ano_novo_so_completa():
    junto = cvm.juntar_cadastros([
        {"A": {"free_float": 10.0, "acionistas": [["X"]]}, "B": {"free_float": 5.0}},
        {"A": {"free_float": 20.0, "acionistas": [], "segmento": None}}])
    assert junto == {"A": {"free_float": 20.0, "acionistas": [["X"]]}, "B": {"free_float": 5.0}}


@pytest.fixture
def arquivos(tmp_path, monkeypatch):
    projeto, servidor = tmp_path / "projeto.json", tmp_path / "servidor.json"
    monkeypatch.setattr(b, "_ARQUIVO", str(projeto))
    monkeypatch.setattr(b, "_ATUALIZADO", str(servidor))

    def escrever(arquivo, dia, marca):
        arquivo.write_text(f'{{"gerado_em": "{dia}", "empresas": {{"{marca}": 1}}}}', "utf-8")
    return projeto, servidor, escrever


def test_vale_o_arquivo_mais_novo_sem_reiniciar(arquivos):
    projeto, servidor, escrever = arquivos
    escrever(projeto, "2026-12-29", "P")
    assert list(b._base()["empresas"]) == ["P"]
    escrever(servidor, "2027-01-05", "S")
    assert list(b._base()["empresas"]) == ["S"]
    servidor.write_text("quebrado", "utf-8")
    assert list(b._base()["empresas"]) == ["P"]
    escrever(servidor, "2026-01-01", "VELHO")                         # deploy trouxe um mais novo
    os.utime(servidor, (1, 1))
    assert list(b._base()["empresas"]) == ["P"]


def test_atualiza_uma_vez_por_semana_e_avisa_se_falhar(arquivos, monkeypatch):
    from backend.services import email_service
    projeto, _, escrever = arquivos
    escrever(projeto, "2027-01-01", "P")
    chamadas, avisos = [], []

    def rodar(codigo):
        def run(comando, **k):
            chamadas.append(comando)
            return b.subprocess.CompletedProcess(comando, codigo, "ok", "motivo X")
        monkeypatch.setattr(b.subprocess, "run", run)
    monkeypatch.setattr(email_service, "avisar_uma_vez_por_dia", lambda *a: avisos.append(a))

    rodar(0)
    assert b.atualizar_se_preciso(date(2027, 1, 7)) is False and not chamadas
    assert b.atualizar_se_preciso(date(2027, 1, 8)) is True
    assert chamadas[0][-4:] == ["--destino", b._ATUALIZADO, "--processos", "1"]
    rodar(1)
    assert b.atualizar_se_preciso(date(2027, 1, 9)) is False and not avisos
    assert b.atualizar_se_preciso(date(2027, 1, 15)) is False
    assert "14 dias" in avisos[0][2] and "motivo X" in avisos[0][2]
