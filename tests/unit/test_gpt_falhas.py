import pytest

from backend.services import email_service, gpt_analyst


class _ErroApi(Exception):
    def __init__(self, msg, status=None, code=None):
        super().__init__(msg)
        self.status_code = status
        self.code = code


class APITimeoutError(Exception):
    pass


@pytest.fixture
def avisos(monkeypatch):
    lista = []
    monkeypatch.setattr(email_service, "avisar_uma_vez_por_dia",
                        lambda chave, assunto, corpo: lista.append(chave))
    gpt_analyst._cache.clear()
    return lista


def _client_que_falha(erro):
    class _C:
        class chat:
            class completions:
                @staticmethod
                def create(**kw):
                    raise erro
    return lambda: _C


@pytest.mark.parametrize("erro, motivo, avisa", [
    # 429 real visto em producao em 29/12/2026
    (_ErroApi("Error code: 429 - {'error': {'type': 'insufficient_quota'}}",
              429, "credit_balance_exhausted"), "sem_credito", True),
    (_ErroApi("Incorrect API key provided", 401, "invalid_api_key"), "chave_invalida", True),
    (_ErroApi("Rate limit reached", 429, "rate_limit_exceeded"), "limite", False),
    (APITimeoutError("Request timed out."), "timeout", False),
    (_ErroApi("server error", 500), "erro", False),
])
def test_motivo_e_aviso(monkeypatch, avisos, erro, motivo, avisa):
    monkeypatch.setattr(gpt_analyst, "_client", _client_que_falha(erro))
    assert gpt_analyst.analisar_com_motivo({"ticker": "HGLG11"}) == (None, motivo)
    assert avisos == ([f"gpt_{motivo}"] if avisa else [])
    assert gpt_analyst.analisar_ativo_gpt({"ticker": "HGLG11"}) is None


def test_sem_chave(monkeypatch, avisos):
    monkeypatch.delenv("OPENAI_API_KEY", raising=False)
    assert gpt_analyst.analisar_com_motivo({"ticker": "HGLG11"}) == (None, "sem_chave")
    assert avisos == ["gpt_sem_chave"]


class _ThreadSincrona:
    def __init__(self, target, args, daemon):
        self._run = lambda: target(*args)

    def start(self):
        self._run()


@pytest.fixture
def smtp_config(monkeypatch):
    monkeypatch.setenv("SMTP_HOST", "smtp.exemplo.test")
    monkeypatch.setenv("ALERTA_EMAIL", "dono@exemplo.test")
    monkeypatch.setattr(email_service.threading, "Thread", _ThreadSincrona)
    email_service._enviados.clear()


def test_email_uma_vez_por_dia(monkeypatch, smtp_config):
    enviados = []
    monkeypatch.setattr(email_service, "_enviar", lambda a, c: enviados.append(a))
    assert email_service.avisar_uma_vez_por_dia("x", "A", "c") is True
    assert email_service.avisar_uma_vez_por_dia("x", "A", "c") is False
    assert enviados == ["A"]


def test_email_que_falha_pode_tentar_de_novo(monkeypatch, smtp_config):
    def _quebra(a, c):
        raise OSError("sem rede")
    monkeypatch.setattr(email_service, "_enviar", _quebra)
    assert email_service.avisar_uma_vez_por_dia("x", "A", "c") is True   # nao levanta
    assert email_service.avisar_uma_vez_por_dia("x", "A", "c") is True


def test_sem_smtp_nao_envia(monkeypatch):
    monkeypatch.delenv("SMTP_HOST", raising=False)
    assert email_service.avisar_uma_vez_por_dia("x", "A", "c") is False


def test_mensagem_montada(monkeypatch, smtp_config):
    monkeypatch.setenv("SMTP_PORT", "587")
    monkeypatch.setenv("SMTP_USER", "bot@exemplo.test")
    monkeypatch.setenv("SMTP_PASS", "x")
    monkeypatch.delenv("SMTP_FROM", raising=False)
    passos = []

    class _Smtp:
        def __init__(self, host, porta, timeout): passos.append((host, porta))
        def __enter__(self): return self
        def __exit__(self, *a): return False
        def starttls(self, context): passos.append("tls")
        def login(self, u, s): passos.append("login")
        def send_message(self, m): passos.append((m["From"], m["To"], m["Subject"]))

    monkeypatch.setattr(email_service.smtplib, "SMTP", _Smtp)
    email_service._enviar("Sem crédito", "corpo")
    assert passos == [("smtp.exemplo.test", 587), "tls", "login",
                      ("bot@exemplo.test", "dono@exemplo.test", "Sem crédito")]
