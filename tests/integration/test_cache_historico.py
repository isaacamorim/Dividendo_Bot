"""Validade do cache de histórico (data/market_data.py). yfinance e relógio simulados.

Fica em integration porque precisa de pandas/yfinance, que o CI não instala."""

import pytest

pd = pytest.importorskip("pandas")
pytest.importorskip("yfinance")

from data import market_data  # noqa: E402

MIN = 60
HORA = 3600


class YahooFalso:
    """Troca yf.Ticker: conta downloads e devolve o preço corrente."""

    def __init__(self):
        self.preco = 10.0
        self.modo = "ok"
        self.downloads = []

    def __call__(self, ticker):
        fonte = self

        class _Ticker:
            info = {}

            def history(self, period, auto_adjust):
                fonte.downloads.append((ticker, period))
                if fonte.modo == "erro":
                    raise ConnectionError("rede fora")
                if fonte.modo == "none":
                    return None
                if fonte.modo == "vazio":
                    return pd.DataFrame()
                n = 5 if period == "5d" else 300
                return pd.DataFrame({"Close": [fonte.preco] * n},
                                    index=pd.date_range("2025-01-01", periods=n))

        return _Ticker()


@pytest.fixture
def yahoo(monkeypatch):
    falso = YahooFalso()
    monkeypatch.setattr(market_data.yf, "Ticker", falso)
    monkeypatch.setattr(market_data, "_cache_hist", {})
    return falso


@pytest.fixture
def relogio(monkeypatch):
    class Relogio:
        agora = 1000.0

        def monotonic(self):
            return self.agora

    r = Relogio()
    monkeypatch.setattr(market_data, "time", r, raising=False)
    return r


def test_preco_atual_se_renova_depois_de_minutos(yahoo, relogio):
    assert market_data.get_preco_atual("PETR4.SA") == 10.0
    yahoo.preco = 7.0
    relogio.agora += 1 * MIN
    assert market_data.get_preco_atual("PETR4.SA") == 10.0      # ainda reaproveita
    relogio.agora += 10 * MIN
    assert market_data.get_preco_atual("PETR4.SA") == 7.0


def test_ma200_se_renova_no_scan_do_dia_seguinte(yahoo, relogio):
    assert market_data.get_dados_tecnicos_completos("PETR4.SA")["ma_longa"] == 10.0
    yahoo.preco = 7.0
    relogio.agora += 24 * HORA
    assert market_data.get_dados_tecnicos_completos("PETR4.SA")["ma_longa"] == 7.0


def test_mesmo_scan_baixa_cada_historico_uma_vez(yahoo, relogio):
    primeiro = market_data.get_historico("PETR4.SA", "2y")
    relogio.agora += 30 * MIN                                   # scan demorado
    assert market_data.get_historico("PETR4.SA", "2y") is primeiro
    market_data.get_historico("PETR4.SA", "5y")                 # backtest: outra chave
    market_data.get_historico("VALE3.SA", "2y")
    assert yahoo.downloads == [("PETR4.SA", "2y"), ("PETR4.SA", "5y"), ("VALE3.SA", "2y")]


@pytest.mark.parametrize("modo", ["erro", "none", "vazio"])
def test_falha_nao_fica_guardada(yahoo, relogio, modo):
    yahoo.modo = modo
    assert market_data.get_preco_atual("PETR4.SA") is None
    yahoo.modo = "ok"
    assert market_data.get_preco_atual("PETR4.SA") == 10.0


def test_falha_apos_vencer_nao_devolve_preco_velho(yahoo, relogio):
    market_data.get_preco_atual("PETR4.SA")
    relogio.agora += 10 * MIN
    yahoo.modo = "erro"
    assert market_data.get_preco_atual("PETR4.SA") is None


def test_entradas_vencidas_saem_da_memoria(yahoo, relogio):
    market_data.get_historico("PETR4.SA", "2y")
    relogio.agora += 24 * HORA
    market_data.get_historico("VALE3.SA", "2y")
    assert list(market_data._cache_hist) == [("VALE3.SA", "2y")]
