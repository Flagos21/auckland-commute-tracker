"""Outgoing email.

There is no SMTP provider wired up yet, so messages are written to the server log. That is
enough for local development (the reset link appears in the backend terminal) and keeps the
call sites unchanged when a real provider is added.
"""

import logging

log = logging.getLogger("uvicorn.error")


def send_email(to: str, subject: str, body: str) -> None:
    log.warning("EMAIL to=%s subject=%r\n%s", to, subject, body)
