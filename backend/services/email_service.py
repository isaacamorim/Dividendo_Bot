"""
backend/services/email_service.py — Aviso por email ao administrador.

Best-effort: roda em thread própria e nunca levanta. Sem SMTP_HOST ou
ALERTA_EMAIL no .env, só registra no log e segue. Cada assunto (chave) sai no
máximo uma vez por dia; o controle fica em memória e zera se a API reiniciar.
"""

from __future__ import annotations

import logging
import os
import smtplib
import ssl
import threading
from datetime import date
from email.message import EmailMessage

logger = logging.getLogger("dividend_bot.email")

_TIMEOUT = 20          # segundos
_enviados: dict = {}   # {chave: date do último envio}
_lock = threading.Lock()


def _enviar(assunto: str, corpo: str) -> None:
    host = os.getenv("SMTP_HOST", "")
    porta = int(os.getenv("SMTP_PORT") or 587)
    usuario = os.getenv("SMTP_USER", "")
    senha = os.getenv("SMTP_PASS", "")

    msg = EmailMessage()
    msg["Subject"] = assunto
    msg["From"] = os.getenv("SMTP_FROM") or usuario
    msg["To"] = os.getenv("ALERTA_EMAIL", "")
    msg.set_content(corpo)

    ctx = ssl.create_default_context()
    if porta == 465:
        smtp = smtplib.SMTP_SSL(host, porta, timeout=_TIMEOUT, context=ctx)
    else:
        smtp = smtplib.SMTP(host, porta, timeout=_TIMEOUT)
    with smtp:
        if porta != 465:
            smtp.starttls(context=ctx)
        if usuario:
            smtp.login(usuario, senha)
        smtp.send_message(msg)


def _tentar(chave: str, assunto: str, corpo: str) -> None:
    try:
        _enviar(assunto, corpo)
        logger.warning("email de aviso enviado (%s)", chave)
    except Exception as e:                          # noqa: BLE001
        logger.warning("email de aviso falhou (%s): %s", chave, e)
        with _lock:
            _enviados.pop(chave, None)              # libera nova tentativa


def avisar_uma_vez_por_dia(chave: str, assunto: str, corpo: str) -> bool:
    """Dispara o email em segundo plano. False se já avisou hoje ou sem SMTP."""
    if not os.getenv("SMTP_HOST") or not os.getenv("ALERTA_EMAIL"):
        logger.warning("aviso sem email configurado (%s): %s", chave, assunto)
        return False
    hoje = date.today()
    with _lock:
        if _enviados.get(chave) == hoje:
            return False
        _enviados[chave] = hoje
    threading.Thread(target=_tentar, args=(chave, assunto, corpo), daemon=True).start()
    return True
