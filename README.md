# Auckland Commute Tracker

[![CI](https://github.com/Flagos21/auckland-commute-tracker/actions/workflows/ci.yml/badge.svg)](https://github.com/Flagos21/auckland-commute-tracker/actions/workflows/ci.yml)

A full-stack web app that shows Auckland's buses, trains and ferries moving in real time and
warns you when the services at **your** stops are running late.

It is built on the open [Auckland Transport GTFS-Realtime feed](https://dev-portal.at.govt.nz/)
and structured like a small production service: authentication, a relational database, typed
API contracts, automated tests on both tiers, containerised deployment and CI on every push.

<!-- TODO: add a screenshot or GIF of the map here -->

## Features

- **Live map** of every vehicle on the AT network, refreshed every 20 seconds, filterable by route.
- **Accounts** with email + password (bcrypt hashes, JWT bearer tokens).
- **Saved stops** per user, each with its own delay threshold.
- **Delay alerts**: the backend joins the live trip updates against your saved stops and flags any
  service arriving later than your threshold.
- **Demo mode**: runs with bundled sample data when no API key is configured, so anyone can clone
  and try it in one command.

## Architecture

```
React + TypeScript (Vite, Leaflet)
        │  /api (JSON, Bearer JWT)
        ▼
FastAPI ──► PostgreSQL (users, saved stops)
   │
   └──► Auckland Transport GTFS-Realtime API (cached 15 s in memory)
```

| Layer     | Tech                                                     |
|-----------|----------------------------------------------------------|
| Frontend  | React 19, TypeScript, Vite, react-leaflet, Vitest + Testing Library |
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
| GET    | `/api/vehicles`          |      | Live vehicle positions (`?route_id=` filter) |
| GET    | `/api/favorites`         | ✓    | List saved stops                             |
| POST   | `/api/favorites`         | ✓    | Save a stop with a delay threshold           |
| PATCH  | `/api/favorites/{id}`    | ✓    | Update label or threshold                    |
| DELETE | `/api/favorites/{id}`    | ✓    | Remove a saved stop                          |
| GET    | `/api/favorites/alerts`  | ✓    | Saved stops currently over their threshold   |

Interactive docs are served at `/docs`.

## Roadmap

- [ ] Stop search backed by the AT GTFS static feed (names, coordinates) instead of raw stop IDs
- [ ] Alembic migrations
- [ ] Background worker that stores feed snapshots to build a per-route punctuality ranking
- [ ] Push / email notifications for delay alerts
- [ ] Deploy (Fly.io or Render) with a public demo link

## Data attribution

Contains data sourced from Auckland Transport. Map tiles © OpenStreetMap contributors.
Sample data in `backend/app/sample_data/` is synthetic and for demo purposes only.

## License

MIT
