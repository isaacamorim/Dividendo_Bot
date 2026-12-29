from portfolio.carteira import Carteira


def _carteira(tmp_path, posicoes):
    c = Carteira(arquivo=str(tmp_path / "carteira.json"))
    c._dados = {"posicoes": posicoes, "dividendos": [], "historico": []}
    return c


def _petr4():
    return {"PETR4": {"lotes": [{"data": "2026-01-10", "preco": 30.0, "qtd": 10, "nota": ""}],
                      "dividendos_recebidos": 15.0}}


def test_carteira_vazia_tem_os_mesmos_campos(tmp_path):
    # Faltava rent_total_pct na carteira vazia -> GET /carteira dava 500
    vazia = _carteira(tmp_path, {})
    cheia = _carteira(tmp_path, _petr4()).resumo({"PETR4": 33.0})
    r = vazia.resumo()
    assert set(r) == set(cheia)
    assert r["posicoes"] == [] and r["rent_total_pct"] == 0
    assert vazia.alertas_risco() == []


def test_carteira_com_posicao(tmp_path):
    r = _carteira(tmp_path, _petr4()).resumo({"PETR4": 33.0})
    assert r["lucro_capital"] == 30.0
    assert r["rent_total_pct"] == 15.0


def test_dividendo_sem_posicao_nao_quebra(tmp_path):
    # vendeu/apagou a posicao, mas o dividendo recebido continua registrado
    c = _carteira(tmp_path, {"PETR4": {"lotes": [], "dividendos_recebidos": 15.0}})
    assert c.resumo()["total_dividendos"] == 15.0
    assert isinstance(c.alertas_risco(), list)
