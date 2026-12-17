# Auckland Commute Tracker

[![CI](https://github.com/Flagos21/auckland-commute-tracker/actions/workflows/ci.yml/badge.svg)](https://github.com/Flagos21/auckland-commute-tracker/actions/workflows/ci.yml)

A full-stack web app that shows Auckland's buses, trains and ferries moving in real time and
warns you when the services at **your** stops are running late.

It is built on the open [Auckland Transport GTFS-Realtime feed](https://dev-portal.at.govt.nz/)
and structured like a small production service: authentication, a relational database, typed
API contracts, automated tests on both tiers, containerised deployment and CI on every push.

<!-- TODO: add a screenshot or GIF of the map here -->

## Features

- **Live 3D map** (MapLibre GL + OpenFreeMap vector tiles, extruded buildings, light/dark themes)
  of every bus, train and ferry on the AT network, refreshed every 15 seconds. Thousands of points
  are drawn on the GPU, colour-coded by mode, with heading arrows and route labels as you zoom in.
- **Filters**: route search with autocomplete by route number (`906`, `NX1`, `WEST`), mode toggles
  with live counts, and in-service vs. out-of-service vehicles.
- **Timetable enrichment**: the static GTFS feed is downloaded and cached daily to turn realtime IDs
  into route numbers, names and modes. Route IDs carry a version suffix that changes with each
  timetable (`906-203` → `906-210`), so matching always goes through the route number.
- **Accounts** with email + password (bcrypt hashes, JWT bearer tokens), password change and a
  forgot-password flow with single-use, hashed, 30-minute reset tokens. Until an email provider is
  configured, reset emails are written to the backend log.
- **Saved stops** per user, each with its own delay threshold and shown on the map. Three ways to
  find a stop: search by name or stop number, "stops near me" (browser geolocation), or zoom in
  and tap any stop on the map. Stops with the same name (one per side of the road) are told apart
  by destination ("towards Britomart") and the routes that serve them, derived from `stop_times`.
- The map is bounded to the Auckland region, with a one-click "Back to Auckland" view.
- **Delay alerts**: the backend joins the live trip updates against your saved stops and flags any
  service arriving later than your threshold.
- **Demo mode**: runs with bundled sample data when no API key is configured, so anyone can clone
  and try it in one command.

## Architecture

```
React + TypeScript (Vite, MapLibre GL)
        │  /api (JSON, Bearer JWT)
        ▼
FastAPI ──► PostgreSQL (users, saved stops)
   │
   ├──► Auckland Transport GTFS-Realtime API (cached 15 s in memory)
   └──► Auckland Transport static GTFS (routes, stops, trips; cached daily)
```

| Layer     | Tech                                                     |
|-----------|----------------------------------------------------------|
| Frontend  | React 19, TypeScript, Vite, MapLibre GL JS, Vitest + Testing Library |
| Backend   | Python 3.12, FastAPI, SQLAlchemy 2, Pydantic v2, PyJWT, bcrypt, httpx |
| Data      | PostgreSQL 16 (SQLite for local tests)                   |
| Quality   | pytest (+ respx for HTTP mocking), ruff, GitHub Actions  |
| Delivery  | Docker, docker compose, nginx                            |

## Run it

### With Docker (recommended)

```bash
cp backend/.env.example .env      # optional: add AT_API_KEY for live data
docker compose up --build
```

Open http://localhost:8080. Without an `AT_API_KEY` the app serves demo data.

### Local development

```bash
# backend
cd backend
python -m venv .venv && source .venv/bin/activate
pip install -e '.[dev]'
uvicorn app.main:app --reload          # http://localhost:8000/docs

# frontend (another terminal)
cd frontend
npm install
npm run dev                            # http://localhost:5173, proxies /api to :8000
```

### Getting live data

1. Create a free account on the [AT developer portal](https://dev-portal.at.govt.nz/) and
   subscribe to the realtime product to get a key.
2. Set `AT_API_KEY` in `.env`. The feed URL defaults to
   `https://api.at.govt.nz/realtime/legacy`; override it with `AT_REALTIME_URL` if AT moves it.

## Tests

```bash
cd backend && pytest          # API, auth, ownership rules, feed parsing, upstream failures
cd frontend && npm test       # component tests for login and delay highlighting
```

CI runs linting, both test suites, a smoke test of the API against a real PostgreSQL service
container, and a `docker compose build`.

## API overview

| Method | Path                     | Auth | Description                                  |
|--------|--------------------------|------|----------------------------------------------|
| POST   | `/api/auth/register`     |      | Create an account                            |
| POST   | `/api/auth/token`        |      | OAuth2 password flow, returns a JWT          |
| GET    | `/api/auth/me`           | ✓    | Current user                                 |
| POST   | `/api/auth/password-reset/request` | | Email a single-use reset link (always 202) |
| POST   | `/api/auth/password-reset/confirm` | | Set a new password with the link's token   |
| POST   | `/api/auth/change-password` | ✓ | Change password with the current one          |
| GET    | `/api/vehicles`          |      | Live vehicles (`?route=906&mode=bus&in_service=true`) |
| GET    | `/api/routes`            |      | Routes with live vehicle counts (`?q=` search) |
| GET    | `/api/stops/search`      |      | Find stops by name or stop number (`?q=`)    |
| GET    | `/api/stops/nearby`      |      | Closest stops to `lat`/`lon`, with distance  |
| GET    | `/api/stops/geojson`     |      | All stops for the map layer (ETag cached)    |
| GET    | `/api/stops/{id}`        |      | Stop details, routes and destinations        |
| GET    | `/api/favorites`         | ✓    | List saved stops                             |
| POST   | `/api/favorites`         | ✓    | Save a stop with a delay threshold           |
| PATCH  | `/api/favorites/{id}`    | ✓    | Update label or threshold                    |
| DELETE | `/api/favorites/{id}`    | ✓    | Remove a saved stop                          |
| GET    | `/api/favorites/alerts`  | ✓    | Saved stops currently over their threshold   |

Interactive docs are served at `/docs`.

## Roadmap

- [x] Stop search backed by the AT GTFS static feed (names, coordinates) instead of raw stop IDs
- [ ] Smooth vehicle animation between updates
- [ ] Alembic migrations
- [ ] Background worker that stores feed snapshots to build a per-route punctuality ranking
- [ ] Push / email notifications for delay alerts
- [ ] Deploy (Fly.io or Render) with a public demo link

## Data attribution

Contains data sourced from Auckland Transport. Map tiles by [OpenFreeMap](https://openfreemap.org/), data © OpenStreetMap contributors.
Sample data in `backend/app/sample_data/` is synthetic and for demo purposes only.

## License

MIT
