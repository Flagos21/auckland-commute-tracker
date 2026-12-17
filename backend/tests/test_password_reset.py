from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import select

from app.models import PasswordResetToken

EMAIL = "kiwi@example.com"


@pytest.fixture()
def outbox(monkeypatch):
    sent: list[dict] = []
    monkeypatch.setattr(
        "app.routers.auth.send_email",
        lambda to, subject, body: sent.append({"to": to, "subject": subject, "body": body}),
    )
    return sent


def _token_from(mail: dict) -> str:
    return mail["body"].split("reset_token=")[1].split()[0]


def _login(client, password):
    return client.post("/api/auth/token", data={"username": EMAIL, "password": password})


def test_reset_flow(client, auth_headers, outbox):
    resp = client.post("/api/auth/password-reset/request", json={"email": "KIWI@example.com"})
    assert resp.status_code == 202
    assert len(outbox) == 1 and outbox[0]["to"] == EMAIL

    token = _token_from(outbox[0])
    ok = client.post(
        "/api/auth/password-reset/confirm", json={"token": token, "new_password": "brand-new-pass"}
    )
    assert ok.status_code == 204
    assert _login(client, "correct-horse").status_code == 401
    assert _login(client, "brand-new-pass").status_code == 200

    # single use
    again = client.post(
        "/api/auth/password-reset/confirm", json={"token": token, "new_password": "another-pass"}
    )
    assert again.status_code == 400


def test_unknown_email_gets_same_answer_and_no_mail(client, outbox):
    resp = client.post("/api/auth/password-reset/request", json={"email": "nobody@example.com"})
    assert resp.status_code == 202
    assert outbox == []


def test_new_request_invalidates_old_link(client, auth_headers, outbox):
    client.post("/api/auth/password-reset/request", json={"email": EMAIL})
    client.post("/api/auth/password-reset/request", json={"email": EMAIL})
    old, new = _token_from(outbox[0]), _token_from(outbox[1])
    bad = client.post(
        "/api/auth/password-reset/confirm", json={"token": old, "new_password": "brand-new-pass"}
    )
    assert bad.status_code == 400
    good = client.post(
        "/api/auth/password-reset/confirm", json={"token": new, "new_password": "brand-new-pass"}
    )
    assert good.status_code == 204


def test_expired_token_rejected(client, auth_headers, outbox):
    from app.db import get_db
    from app.main import app

    client.post("/api/auth/password-reset/request", json={"email": EMAIL})
    db = next(app.dependency_overrides[get_db]())
    row = db.scalar(select(PasswordResetToken))
    row.expires_at = datetime.now(UTC) - timedelta(minutes=1)
    db.commit()

    resp = client.post(
        "/api/auth/password-reset/confirm",
        json={"token": _token_from(outbox[0]), "new_password": "brand-new-pass"},
    )
    assert resp.status_code == 400


def test_token_not_stored_in_plain_text(client, auth_headers, outbox):
    from app.db import get_db
    from app.main import app

    client.post("/api/auth/password-reset/request", json={"email": EMAIL})
    db = next(app.dependency_overrides[get_db]())
    assert db.scalar(select(PasswordResetToken)).token_hash != _token_from(outbox[0])


def test_change_password_when_logged_in(client, auth_headers):
    wrong = client.post(
        "/api/auth/change-password",
        json={"current_password": "nope", "new_password": "brand-new-pass"},
        headers=auth_headers,
    )
    assert wrong.status_code == 400
    ok = client.post(
        "/api/auth/change-password",
        json={"current_password": "correct-horse", "new_password": "brand-new-pass"},
        headers=auth_headers,
    )
    assert ok.status_code == 204
    assert _login(client, "brand-new-pass").status_code == 200
    assert client.post("/api/auth/change-password", json={}).status_code == 401
