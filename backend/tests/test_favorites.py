def _add(client, headers, stop_id="7148-1", label="Britomart", minutes=5):
    return client.post(
        "/api/favorites",
        json={"stop_id": stop_id, "label": label, "delay_alert_minutes": minutes},
        headers=headers,
    )


def test_crud_flow(client, auth_headers):
    created = _add(client, auth_headers)
    assert created.status_code == 201
    fav_id = created.json()["id"]

    assert _add(client, auth_headers).status_code == 409

    listed = client.get("/api/favorites", headers=auth_headers).json()
    assert [f["stop_id"] for f in listed] == ["7148-1"]

    patched = client.patch(
        f"/api/favorites/{fav_id}", json={"label": "Home stop"}, headers=auth_headers
    )
    assert patched.json()["label"] == "Home stop"

    assert client.delete(f"/api/favorites/{fav_id}", headers=auth_headers).status_code == 204
    assert client.get("/api/favorites", headers=auth_headers).json() == []


def test_users_cannot_touch_each_others_favorites(client, auth_headers):
    fav_id = _add(client, auth_headers).json()["id"]

    client.post("/api/auth/register", json={"email": "other@example.com", "password": "password1"})
    token = client.post(
        "/api/auth/token", data={"username": "other@example.com", "password": "password1"}
    ).json()["access_token"]
    other = {"Authorization": f"Bearer {token}"}

    assert client.get("/api/favorites", headers=other).json() == []
    assert client.delete(f"/api/favorites/{fav_id}", headers=other).status_code == 404


def test_delay_alerts_use_threshold(client, auth_headers):
    # Demo feed has delays at stop 7148-1; a 1-minute threshold should trigger.
    _add(client, auth_headers, stop_id="7148-1", minutes=1)
    _add(client, auth_headers, stop_id="does-not-exist", label="Nowhere")
    alerts = client.get("/api/favorites/alerts", headers=auth_headers).json()
    assert len(alerts) == 1
    assert alerts[0]["stop_id"] == "7148-1"
    assert all(d["delay_seconds"] >= 60 for d in alerts[0]["delays"])
