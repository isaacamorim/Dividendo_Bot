"""Preço do scan x cache de fundamentos de 24h. Yahoo e relógio simulados.

Fica em integration porque precisa de pandas/yfinance, que o CI não instala."""

import pytest

pd = pytest.importorskip("pandas")
pytest.importorskip("yfinance")

import main as cli  # noqa: E402
from backend.services import scanner  # noqa: E402
from data import cache as mod_cache  # noqa: E402
from data import fundamentals, market_data  # noqa: E402

HORA = 3600


class YahooFalso:
    """Troca yf.Ticker. `preco` vale para o .info e para o histórico."""

    def __init__(self):
        self.preco = 20.0
        self.historico = "ok"
        self.downloads_info = 0          # só os feitos por get_fundamentos

    def ticker(self, conta_info):
        fonte = self

        class _Ticker:
            def __init__(self, _ticker):
                pass

            @property
            def info(self):
                if not conta_info:       # get_dados_tecnicos_completos também lê .info
                    return {}
                fonte.downloads_info += 1
                return {"currentPrice": fonte.preco, "shortName": "Teste",
                        "sector": "Utilities", "returnOnEquity": 0.18,
                        "trailingEps": 2.0, "trailingPE": fonte.preco / 2.0,
                        "priceToBook": fonte.preco / 10.0, "payoutRatio": 0.5}

            @property
            def dividends(self):
                ontem = pd.Timestamp.now(tz="America/Sao_Paulo") - pd.DateOffset(days=1)
                return pd.Series([1.2], index=pd.DatetimeIndex([ontem]))

            def history(self, period, auto_adjust):
                if fonte.historico == "erro" or fonte.historico == f"erro {period}":
                    raise ConnectionError("rede fora")
                n = 5 if period == "5d" else 300
                precos = [fonte.preco] * n
                if fonte.historico == "nan":
                    precos[-1] = float("nan")
                return pd.DataFrame({"Close": precos},
                                    index=pd.date_range("2025-01-01", periods=n))

        return _Ticker


@pytest.fixture
def yahoo(monkeypatch, tmp_path):
    falso = YahooFalso()

    class _YfFundamentos:
        Ticker = falso.ticker(conta_info=True)

    class _YfMercado:
        Ticker = falso.ticker(conta_info=False)

    monkeypatch.setattr(fundamentals, "yf", _YfFundamentos)
    monkeypatch.setattr(market_data, "yf", _YfMercado)
    monkeypatch.setattr(market_data, "_cache_hist", {})
    monkeypatch.setattr(fundamentals, "cache", mod_cache.Cache(str(tmp_path / "fund")))
    return falso


@pytest.fixture
def relogio(monkeypatch):
    class Relogio:
        agora = 1_000_000.0

        def time(self):
            return self.agora

        def monotonic(self):
            return self.agora

    r = Relogio()
    monkeypatch.setattr(mod_cache, "time", r)
    monkeypatch.setattr(market_data, "time", r)
    return r


def _pela_api():
    return scanner._analisar_ticker("TAEE11.SA")


def _pelo_cli():
    return cli.analisar("TAEE11")


@pytest.fixture(params=[_pela_api, _pelo_cli], ids=["api", "cli"])
def analisar(request):
    return request.param


def test_scan_do_dia_seguinte_usa_preco_novo_sem_rebaixar_fundamentos(yahoo, relogio, analisar):
    antes = analisar()
    assert antes["fundamentos"]["preco"] == 20.0

    yahoo.preco = 16.0
    relogio.agora += 24 * HORA - 60      # mesma hora no dia seguinte: cache ainda vale
    depois = analisar()

    assert yahoo.downloads_info == 1
    f = depois["fundamentos"]
    assert f["preco"] == 16.0
    assert (f["dy"], f["pl"], f["pvp"]) == (7.5, 8.0, 1.6)     # 1,20/16  16/2  16/10
    assert (f["roe"], f["lpa"], f["payout"]) == (18.0, 2.0, 50.0)
    v = depois["valuation"]
    assert v["div_estimado"] == antes["valuation"]["div_estimado"] == 1.2
    assert v["upside"] == round((v["preco_justo"] / 16.0 - 1) * 100, 1)
    assert v["upside"] > antes["valuation"]["upside"]


def test_scans_seguidos_nao_acumulam_ajuste(yahoo, relogio, analisar):
    analisar()
    for preco in (16.0, 25.0, 13.0, 20.0):
        yahoo.preco = preco
        relogio.agora += 3 * HORA
        f = analisar()["fundamentos"]
        assert f["preco"] == preco
    assert (f["dy"], f["pl"], f["pvp"]) == (6.0, 10.0, 2.0)
    assert yahoo.downloads_info == 1


def test_sem_preco_novo_mantem_o_guardado(yahoo, relogio, analisar):
    analisar()
    yahoo.preco = 16.0
    yahoo.historico = "erro"
    relogio.agora += 3 * HORA
    f = analisar()["fundamentos"]
    assert (f["preco"], f["dy"], f["pl"], f["pvp"]) == (20.0, 6.0, 10.0, 2.0)


def test_falha_no_preco_curto_usa_o_do_historico_longo(yahoo, relogio, analisar):
    analisar()
    yahoo.preco = 16.0
    yahoo.historico = "erro 5d"
    relogio.agora += 3 * HORA
    assert analisar()["fundamentos"]["preco"] == 16.0


def test_fechamento_nan_nao_vira_preco(yahoo, relogio, analisar):
    analisar()
    yahoo.historico = "nan"
    relogio.agora += 3 * HORA
    assert analisar()["fundamentos"]["preco"] == 20.0


def test_multiplo_fora_da_faixa_apos_ajuste_vira_none(yahoo):
    fund = {"preco": 10.0, "dy": 30.0, "pl": 5.0, "pvp": None}
    novo = fundamentals.com_preco_recente(fund, 5.0)
    assert (novo["preco"], novo["dy"], novo["pl"], novo["pvp"]) == (5.0, None, 2.5, None)
    assert fund["preco"] == 10.0         # não altera o dict recebido


def test_ativo_sem_dados_continua_fora_do_scan(yahoo, analisar):
    yahoo.preco = None
    yahoo.historico = "erro"
    assert analisar() is None
