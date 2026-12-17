import httpx
import pytest
import respx

from app.config import Settings
from app.services.at_realtime import (
    RealtimeClient,
    RealtimeUnavailable,
    parse_stop_delays,
    parse_vehicles,
)

FEED = {
    "status": "OK",
    "response": {
        "entity": [
            {
                "id": "1",
                "vehicle": {
                    "trip": {"trip_id": "t1", "route_id": "NX1-203"},
                    "position": {"latitude": -36.84, "longitude": 174.76, "speed": 10},
                    "timestamp": 1765900000,
                    "vehicle": {"id": "5001", "label": "AT 5001"},
                },
            },
            {"id": "2", "vehicle": {"position": {}}},
            {
                "id": "3",
                "trip_update": {
                    "trip": {"trip_id": "t1", "route_id": "NX1-203"},
                    "stop_time_update": [
                        {"stop_id": "100", "arrival": {"delay": 240}},
                        {"stop_id": "101", "departure": {"delay": -20}},
                        {"stop_id": "102"},
                    ],
                },
            },
        ]
    },
}


def test_parse_vehicles_skips_entities_without_position():
    vehicles = parse_vehicles(FEED)
    assert len(vehicles) == 1
    v = vehicles[0]
    assert v.vehicle_id == "5001"
    assert v.speed_kmh == 36.0
    assert v.timestamp is not None


def test_parse_delays_handles_list_and_missing_delay():
    delays = parse_stop_delays(FEED)
    assert [(d.stop_id, d.delay_seconds) for d in delays] == [("100", 240), ("101", -20)]


def test_unwrapped_feed_is_supported():
    assert len(parse_vehicles(FEED["response"])) == 1


def _live_settings() -> Settings:
    return Settings(
        at_api_key="k", at_realtime_url="https://at.test/rt", at_cache_seconds=60, demo_mode=False
    )


@respx.mock
def test_client_sends_key_and_caches():
    route = respx.get("https://at.test/rt").mock(return_value=httpx.Response(200, json=FEED))
    client = RealtimeClient(_live_settings())
    assert len(client.vehicles()) == 1
    assert client.vehicles(route="other") == []
    assert route.call_count == 1
    assert route.calls[0].request.headers["Ocp-Apim-Subscription-Key"] == "k"


@respx.mock
def test_client_raises_on_upstream_error():
    respx.get("https://at.test/rt").mock(return_value=httpx.Response(500))
    with pytest.raises(RealtimeUnavailable):
        RealtimeClient(_live_settings()).vehicles()


def test_vehicles_endpoint_serves_demo_data(client):
    resp = client.get("/api/vehicles")
    assert resp.status_code == 200
    assert len(resp.json()) > 0
    filtered = client.get("/api/vehicles", params={"route": "inn"}).json()
    assert filtered and all(v["route_short_name"] == "INN" for v in filtered)


def test_health(client):
    assert client.get("/api/health").json() == {
        "status": "ok",
        "demo_data": True,
        "timetable_loaded": True,
    }


def test_vehicles_endpoint_returns_503_when_feed_down(client):
    from app.deps import get_realtime_client
    from app.main import app

    class Down:
        def vehicles(self, **kwargs):
            raise RealtimeUnavailable("boom")

    app.dependency_overrides[get_realtime_client] = lambda: Down()
    resp = client.get("/api/vehicles")
    assert resp.status_code == 503
    assert "boom" in resp.json()["detail"]
