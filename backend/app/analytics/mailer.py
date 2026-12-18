"""SMTP delivery for visitor alerts and the daily summary.

Standard library only (smtplib + email). STARTTLS on port 587 (or whenever
SMTP_USE_TLS is on and the port is not 465), implicit TLS on 465. Credentials
live in backend env vars and never leave this module: errors are logged and
returned as short, credential-free strings.
"""

import logging
import smtplib
import socket
import ssl
import time
from dataclasses import dataclass
from email.message import EmailMessage
from email.utils import formataddr, make_msgid

from ..config import Settings

logger = logging.getLogger("ai-portfolio.analytics.mailer")

# Failures worth retrying: the network blinked or the server asked us to come back.
_TRANSIENT = (
    smtplib.SMTPServerDisconnected,
    smtplib.SMTPConnectError,
    smtplib.SMTPHeloError,
    socket.timeout,
    TimeoutError,
    ConnectionError,
    OSError,
)


@dataclass
class SendResult:
    ok: bool
    attempts: int
    error: str = ""


class SMTPMailer:
    def __init__(self, settings: Settings, retries: int = 3, backoff: float = 1.5) -> None:
        self.settings = settings
        self.retries = max(1, retries)
        self.backoff = backoff

    @property
    def configured(self) -> bool:
        return self.settings.smtp_configured

    def _message(self, subject: str, html: str, text: str) -> EmailMessage:
        s = self.settings
        message = EmailMessage()
        message["Subject"] = subject
        message["From"] = formataddr(("Portfolio Analytics", s.smtp_from_email))
        message["To"] = s.visitor_alert_email
        message["Message-ID"] = make_msgid(domain=s.smtp_from_email.split("@")[-1] or None)
        message.set_content(text)
        message.add_alternative(html, subtype="html")
        return message

    def _deliver(self, message: EmailMessage) -> None:
        s = self.settings
        context = ssl.create_default_context()
        if s.smtp_port == 465:
            client: smtplib.SMTP = smtplib.SMTP_SSL(s.smtp_host, s.smtp_port, timeout=s.smtp_timeout, context=context)
        else:
            client = smtplib.SMTP(s.smtp_host, s.smtp_port, timeout=s.smtp_timeout)
        with client:
            client.ehlo()
            if s.smtp_port != 465 and (s.smtp_use_tls or s.smtp_port == 587):
                client.starttls(context=context)
                client.ehlo()
            if s.smtp_username:
                client.login(s.smtp_username, s.smtp_password)
            client.send_message(message)

    def send(self, subject: str, html: str, text: str) -> SendResult:
        if not self.configured:
            return SendResult(False, 0, "SMTP is not configured")
        message = self._message(subject, html, text)
        error = ""
        for attempt in range(1, self.retries + 1):
            try:
                self._deliver(message)
                logger.info("Email sent: %s (attempt %d)", subject, attempt)
                return SendResult(True, attempt)
            except smtplib.SMTPAuthenticationError as exc:
                # Wrong credentials will not fix themselves; don't hammer the server.
                error = f"authentication failed ({exc.smtp_code})"
                logger.error("SMTP %s — check SMTP_USERNAME / SMTP_PASSWORD", error)
                return SendResult(False, attempt, error)
            except smtplib.SMTPRecipientsRefused:
                error = "recipient refused"
                logger.error("SMTP %s — check VISITOR_ALERT_EMAIL", error)
                return SendResult(False, attempt, error)
            except smtplib.SMTPResponseException as exc:
                error = f"SMTP {exc.smtp_code}"
                permanent = 500 <= exc.smtp_code < 600
                logger.warning("SMTP error %s on attempt %d", exc.smtp_code, attempt)
                if permanent:
                    return SendResult(False, attempt, error)
            except _TRANSIENT as exc:
                error = type(exc).__name__
                logger.warning("SMTP transient failure %s on attempt %d", error, attempt)
            except smtplib.SMTPException as exc:
                error = type(exc).__name__
                logger.warning("SMTP failure %s on attempt %d", error, attempt)
            if attempt < self.retries:
                time.sleep(self.backoff * attempt)
        logger.error("Email not sent after %d attempts: %s", self.retries, error)
        return SendResult(False, self.retries, error)
