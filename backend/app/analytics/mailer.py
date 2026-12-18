"""SMTP delivery for visitor alerts and the daily summary.

Standard library only (smtplib + email). STARTTLS on port 587 (or whenever
SMTP_USE_TLS is on and the port is not 465), implicit TLS on 465. Credentials
live in backend env vars and never leave this module: errors are logged and
returned as short, credential-free strings that say what to fix.

An email counts as sent only when the server accepted it for the recipient:
`send_message` returning without an exception AND without refusing the
recipient. That is acceptance by the SMTP server, not proof of inbox delivery.
"""

import logging
import smtplib
import socket
import ssl
import time
from dataclasses import dataclass
from email.message import EmailMessage
import re
from email.utils import formataddr, make_msgid, parseaddr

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


_ADDRESS = re.compile(r"[^@\s<>]+@[^@\s<>]+\.[A-Za-z]{2,}")


@dataclass
class SendResult:
    ok: bool
    attempts: int
    error: str = ""
    permanent: bool = False  # retrying will not help (bad credentials, refused address)


class _Permanent(Exception):
    pass


def explain(exc: BaseException, settings: Settings) -> tuple[str, bool]:
    """An exception -> (what to fix, is it permanent). Never includes secrets."""
    where = f"{settings.smtp_host}:{settings.smtp_port}"
    if isinstance(exc, smtplib.SMTPAuthenticationError):
        hint = (
            " For Gmail, SMTP_PASSWORD must be a 16-character App Password (Google Account → Security → "
            "App passwords, needs 2-Step Verification), not the normal password."
            if "gmail" in settings.smtp_host or "google" in settings.smtp_host
            else ""
        )
        return f"SMTP login rejected ({exc.smtp_code}): check SMTP_USERNAME / SMTP_PASSWORD.{hint}", True
    if isinstance(exc, smtplib.SMTPSenderRefused):
        return (
            f"sender {exc.sender!r} refused ({exc.smtp_code}): SMTP_FROM_EMAIL must be the SMTP account "
            "or an alias it may send as",
            True,
        )
    if isinstance(exc, smtplib.SMTPRecipientsRefused):
        codes = ", ".join(f"{code}" for code, _ in exc.recipients.values())
        return f"recipient refused ({codes}): check VISITOR_ALERT_EMAIL", True
    if isinstance(exc, smtplib.SMTPNotSupportedError):
        return f"{where} does not support STARTTLS: use port 465, or set SMTP_USE_TLS correctly", True
    if isinstance(exc, smtplib.SMTPResponseException):
        text = exc.smtp_error.decode(errors="replace") if isinstance(exc.smtp_error, bytes) else str(exc.smtp_error)
        text = " ".join(text.split())[:160]
        if 400 <= exc.smtp_code < 500:
            return f"SMTP {exc.smtp_code} (temporary, will retry): {text}", False
        return f"SMTP {exc.smtp_code}: {text}", True
    if isinstance(exc, ssl.SSLError):
        return f"TLS handshake with {where} failed ({exc.__class__.__name__}): check SMTP_PORT / SMTP_USE_TLS", True
    if isinstance(exc, socket.gaierror):
        return f"cannot resolve SMTP_HOST {settings.smtp_host!r}", True
    if isinstance(exc, (socket.timeout, TimeoutError)):
        return f"timed out talking to {where} (network or firewall); will retry", False
    if isinstance(exc, ConnectionRefusedError):
        return f"{where} refused the connection: check SMTP_HOST / SMTP_PORT", False
    if isinstance(exc, _TRANSIENT):
        return f"connection to {where} dropped ({exc.__class__.__name__}); will retry", False
    return f"{exc.__class__.__name__}: {str(exc)[:160]}", False


class SMTPMailer:
    def __init__(self, settings: Settings, retries: int = 3, backoff: float = 1.5) -> None:
        self.settings = settings
        self.retries = max(1, retries)
        self.backoff = backoff

    @property
    def configured(self) -> bool:
        return self.settings.smtp_configured

    def missing(self) -> str:
        s = self.settings
        names = [n for n, v in (("SMTP_HOST", s.smtp_host), ("SMTP_FROM_EMAIL", s.smtp_from_email),
                                ("VISITOR_ALERT_EMAIL", s.visitor_alert_email)) if not v]
        return "SMTP is not configured: set " + ", ".join(names) if names else ""

    def sender(self) -> str:
        """The From address. SMTP_FROM_EMAIL may be a bare address or 'Name <address>'.
        If it is not a deliverable address (no real domain, e.g. @localhost), the
        SMTP login is used instead: Gmail and most providers drop or spam-folder
        mail whose From domain cannot exist, even after accepting it."""
        s = self.settings
        _, address = parseaddr(s.smtp_from_email)
        domain = address.rpartition("@")[2].lower()
        if not _ADDRESS.fullmatch(address) or domain in ("localhost", "localdomain") or domain.endswith(".local"):
            fallback = parseaddr(s.smtp_username)[1]
            if _ADDRESS.fullmatch(fallback):
                if address != fallback:
                    logger.warning("SMTP_FROM_EMAIL is not a usable address; sending from the SMTP login instead")
                address = fallback
        return address

    def message(self, subject: str, html: str, text: str) -> EmailMessage:
        s = self.settings
        sender = self.sender()
        message = EmailMessage()
        message["Subject"] = subject
        message["From"] = formataddr(("Portfolio Analytics", sender))
        message["To"] = parseaddr(s.visitor_alert_email)[1] or s.visitor_alert_email
        message["Message-ID"] = make_msgid(domain=sender.rpartition("@")[2] or None)
        message.set_content(text)
        message.add_alternative(html, subtype="html")
        return message

    def _connect(self) -> smtplib.SMTP:
        s = self.settings
        context = ssl.create_default_context()
        if s.smtp_port == 465:
            client: smtplib.SMTP = smtplib.SMTP_SSL(s.smtp_host, s.smtp_port, timeout=s.smtp_timeout, context=context)
        else:
            client = smtplib.SMTP(s.smtp_host, s.smtp_port, timeout=s.smtp_timeout)
        client.ehlo()
        if s.smtp_port != 465 and (s.smtp_use_tls or s.smtp_port == 587):
            client.starttls(context=context)
            client.ehlo()
        if s.smtp_username:
            client.login(s.smtp_username, s.smtp_password)
        return client

    @staticmethod
    def _close(client) -> None:
        try:
            client.quit()
        except Exception:  # noqa: BLE001 — the connection is being thrown away anyway
            try:
                client.close()
            except Exception:  # noqa: BLE001
                pass

    def _submit(self, client, message: EmailMessage) -> None:
        refused = client.send_message(message)
        if refused:
            # Some servers accept the session but refuse this recipient.
            raise smtplib.SMTPRecipientsRefused(refused)

    def send_many(self, messages: list[EmailMessage]) -> list[SendResult]:
        """Send several emails over one connection, reconnecting on transient
        failures. Each message gets its own result, in order."""
        if not messages:
            return []
        if not self.configured:
            return [SendResult(False, 0, self.missing(), True) for _ in messages]
        results: list[SendResult | None] = [None] * len(messages)
        attempts = [0] * len(messages)
        client = None
        try:
            for round_no in range(1, self.retries + 1):
                todo = [i for i, r in enumerate(results) if r is None or (not r.ok and not r.permanent)]
                if not todo:
                    break
                for i in todo:
                    attempts[i] += 1
                    try:
                        if client is None:
                            client = self._connect()
                        self._submit(client, messages[i])
                        results[i] = SendResult(True, attempts[i])
                        logger.info("Email accepted by SMTP: %s (attempt %d)", messages[i]["Subject"], attempts[i])
                    except Exception as exc:  # noqa: BLE001 — classified below, never swallowed
                        error, permanent = explain(exc, self.settings)
                        results[i] = SendResult(False, attempts[i], error, permanent)
                        level = logging.ERROR if permanent else logging.WARNING
                        logger.log(level, "Email not sent (%s, attempt %d): %s", messages[i]["Subject"], attempts[i], error)
                        if client is not None:
                            self._close(client)
                            client = None
                        if permanent and isinstance(exc, (smtplib.SMTPAuthenticationError, ssl.SSLError, socket.gaierror)):
                            # The whole connection is unusable: fail the rest now, no hammering.
                            for j, r in enumerate(results):
                                if r is None or not r.ok:
                                    results[j] = SendResult(False, max(attempts[j], 1), error, True)
                            return [r for r in results if r is not None]
                pending = [i for i, r in enumerate(results) if r is not None and not r.ok and not r.permanent]
                if pending and round_no < self.retries:
                    time.sleep(self.backoff * round_no)
        finally:
            if client is not None:
                self._close(client)
        return [r if r is not None else SendResult(False, 0, "not attempted") for r in results]

    def send(self, subject: str, html: str, text: str) -> SendResult:
        return self.send_many([self.message(subject, html, text)])[0]
