def test_register_and_me(client, auth_headers):
    resp = client.get("/api/auth/me", headers=auth_headers)
    assert resp.status_code == 200
    assert resp.json()["email"] == "kiwi@example.com"


def test_duplicate_email_rejected(client, auth_headers):
    resp = client.post(
        "/api/auth/register", json={"email": "KIWI@example.com", "password": "another-pass"}
    )
    assert resp.status_code == 409


def test_short_password_rejected(client):
    resp = client.post("/api/auth/register", json={"email": "a@b.nz", "password": "short"})
    assert resp.status_code == 422


def test_wrong_password(client, auth_headers):
    resp = client.post(
        "/api/auth/token", data={"username": "kiwi@example.com", "password": "nope-nope"}
    )
    assert resp.status_code == 401


def test_protected_route_requires_token(client):
    assert client.get("/api/auth/me").status_code == 401
    bad = {"Authorization": "Bearer not-a-jwt"}
    assert client.get("/api/auth/me", headers=bad).status_code == 401
