import io
import zipfile

import httpx
import respx

from app.config import Settings
from app.services.gtfs_static import GtfsIndex, GtfsStatic, short_name_of

TABLES = {
    "routes.txt": [
        {
            "route_id": "906-210",
            "route_short_name": "906",
            "route_long_name": "Waiake",
            "route_type": "3",
        },
        {
            "route_id": "WEST-201",
            "route_short_name": "WEST",
            "route_long_name": "",
            "route_type": "2",
        },
        {"route_id": "DEV-201", "route_short_name": "", "route_type": "4"},
    ],
    "trips.txt": [{"route_id": "906-210", "trip_id": "trip-a"}],
    "stops.txt": [
        {
            "stop_id": "1",
            "stop_code": "7148",
            "stop_name": "Britomart",
            "stop_lat": "-36.8",
            "stop_lon": "174.7",
        },
        {
            "stop_id": "2",
            "stop_code": "1",
            "stop_name": "Upper Britomart",
            "stop_lat": "-36.8",
            "stop_lon": "174.7",
        },
        {"stop_id": "3", "stop_code": "", "stop_name": "Bad", "stop_lat": "x", "stop_lon": "174.7"},
    ],
}


def test_short_name_strips_version_suffix():
    assert short_name_of("NX1-203") == "NX1"
    assert short_name_of("906") == "906"


def test_index_modes_and_fallbacks():
    idx = GtfsIndex.from_tables(TABLES)
    assert idx.routes["WEST-201"].mode == "train"
    assert idx.routes["DEV-201"].short_name == "DEV"  # blank short name falls back to ID prefix
    assert idx.routes["DEV-201"].mode == "ferry"
    # realtime one version behind the timetable still resolves via the short name
    assert idx.route_for("906-203", None).route_id == "906-210"
    # vehicles reporting only a trip resolve through trips.txt
    assert idx.route_for(None, "trip-a").short_name == "906"
    assert idx.route_for(None, None) is None
    assert len(idx.stops) == 2  # row with bad coordinates skipped


def test_stop_search_ranks_code_then_prefix_then_contains():
    idx = GtfsIndex.from_tables(TABLES)
    assert [s.name for s in idx.search_stops("brito")] == ["Britomart", "Upper Britomart"]
    assert [s.stop_id for s in idx.search_stops("7148")] == ["1"]
    assert idx.search_stops("   ") == []


@respx.mock
def test_live_loader_downloads_and_caches_zip(tmp_path):
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as zf:
        zf.writestr("routes.txt", "route_id,route_short_name,route_type\nNX1-209,NX1,3\n")
        zf.writestr("stops.txt", "stop_id,stop_name,stop_lat,stop_lon\n1,A,-36,174\n")
    route = respx.get("https://gtfs.test/gtfs.zip").mock(
        return_value=httpx.Response(200, content=buf.getvalue())
    )
    settings = Settings(
        at_api_key="k",
        demo_mode=False,
        at_gtfs_url="https://gtfs.test/gtfs.zip",
        gtfs_cache_path=str(tmp_path / "gtfs.zip"),
    )
    static = GtfsStatic(settings, http=httpx.Client())
    static.load()
    assert static.ready and "NX1-209" in static.index.routes
    GtfsStatic(settings, http=httpx.Client()).load()  # second load reuses the cache
    assert route.call_count == 1


@respx.mock
def test_loader_failure_keeps_serving(tmp_path):
    respx.get("https://gtfs.test/gtfs.zip").mock(return_value=httpx.Response(500))
    settings = Settings(
        at_api_key="k",
        demo_mode=False,
        at_gtfs_url="https://gtfs.test/gtfs.zip",
        gtfs_cache_path=str(tmp_path / "gtfs.zip"),
    )
    static = GtfsStatic(settings, http=httpx.Client())
    static.load()
    assert not static.ready
    assert static.index.routes == {}


def test_vehicles_hide_out_of_service_by_default(client):
    in_service = client.get("/api/vehicles").json()
    everything = client.get("/api/vehicles", params={"in_service": False}).json()
    assert len(everything) > len(in_service)
    assert all(v["in_service"] for v in in_service)


def test_vehicles_enriched_and_filtered_by_mode(client):
    trains = client.get("/api/vehicles", params={"mode": "train"}).json()
    assert trains and all(v["mode"] == "train" for v in trains)
    assert trains[0]["route_long_name"] == "Western Line"
    both = client.get("/api/vehicles", params=[("mode", "train"), ("mode", "ferry")]).json()
    assert {v["mode"] for v in both} == {"train", "ferry"}


def test_route_filter_ignores_version_suffix(client):
    # demo realtime says NX1-203, timetable says NX1-209: searching "NX1" must find them
    nx1 = client.get("/api/vehicles", params={"route": "NX1"}).json()
    assert nx1 and all(v["route_short_name"] == "NX1" for v in nx1)


def test_routes_endpoint_lists_active_routes(client):
    routes = client.get("/api/routes").json()
    assert routes and all(r["active_vehicles"] > 0 for r in routes)
    assert [r["short_name"] for r in client.get("/api/routes", params={"q": "nx"}).json()] == [
        "NX1"
    ]


def test_stop_search_endpoint(client):
    found = client.get("/api/stops/search", params={"q": "britomart"}).json()
    assert found[0]["name"].startswith("Britomart")
    assert client.get("/api/stops/search", params={"q": "b"}).status_code == 422
    assert client.get("/api/stops/7148-1").json()["code"] == "7148"
    assert client.get("/api/stops/nope").status_code == 404
