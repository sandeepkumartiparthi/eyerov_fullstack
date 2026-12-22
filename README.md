# Equipment Tracker

Equipment tracking app for ROV operations with live status updates across open browser tabs.

## Stack

- Backend: Node.js, Express, `ws`, Supabase (Auth + Postgres) with SQLite (`better-sqlite3`) fallback
- Frontend: React, TypeScript, Vite, `@supabase/supabase-js`
- Container & CI/CD: Docker, Docker Compose, GitHub Actions

The WebSocket server shares the same HTTP server on `/ws`, so API requests, static UI assets, and live multi-tab updates run on a single port. When `SUPABASE_URL` and `SUPABASE_ANON_KEY` are configured in `server/.env`, authentication and persistence run against Supabase Auth and Postgres (with Row Level Security). When those variables are omitted, the server falls back to local SQLite in WAL mode so tests and local runs work without external services.

## Features

- Authentication with email/password (sign in and account creation with password confirmation) and Google OAuth via Supabase Auth
- Predefined underwater robotics equipment (17 items) and types (`ROV`, `Sensor`, `Sonar`, `Camera`, `Lighting`, `Tether`, `Power`, `Tooling`, `Navigation`, `Telemetry`, `Control`), plus custom type entry
- Add, edit, delete, search, and filter equipment by status (`Available`, `Deployed`, `Maintenance`, `Offline`) or type
- 1-click inline status changes with immediate timestamp updates
- Real-time multi-tab synchronization over WebSockets (`/ws`) with an activity audit log (`equipment_logs`)

## Supabase Setup

1. Create a Supabase project and run `supabase/schema.sql` in the SQL Editor (safe to re-run; creates `public.equipment`, `public.equipment_logs`, RLS policies, role grants, and missing predefined items).
2. Copy `server/.env.example` to `server/.env` and set `SUPABASE_URL` and `SUPABASE_ANON_KEY` (and optionally `SUPABASE_SERVICE_ROLE_KEY`).
3. In the Supabase Dashboard under Authentication -> Sign In / Providers:
   - Keep Email enabled (disable Confirm email if you want instant sign-up without SMTP confirmation emails).
   - Enable Google and add your app URL under Authentication -> URL Configuration -> Redirect URLs if using Continue with Google.

## Local Setup

Requires Node.js 20+.

Install dependencies for both workspaces:

```bash
npm run install:all
```

Start the API + WebSocket server (port `4000`):

```bash
npm run dev:server
```

In a second terminal, start the Vite dev server (port `5173`):

```bash
npm run dev:client
```

Or build the frontend and serve everything from the backend on port `4000`:

```bash
npm run build
PUBLIC_DIR=../client/dist npm start
```

Run backend integration tests:

```bash
cd server
npm test
```

## Docker Setup

```bash
docker compose up --build
```

The container serves the built React app, REST API, and WebSockets on port `4000` with SQLite data persisted in the `equipment_data` volume (or pass Supabase env vars in `docker-compose.yml`).

## Render Deployment

`render.yaml` is included for deploying as a Docker web service on Render:

1. Create a Blueprint from this repository in Render and set `SUPABASE_URL` and `SUPABASE_ANON_KEY`.
2. Add your deployed Render URL to Supabase Authentication -> URL Configuration -> Redirect URLs for Google OAuth.
3. Point an external uptime monitor (such as UptimeRobot) at `/api/health` every 5 minutes to prevent free-tier spin-down.

## CI/CD

`.github/workflows/ci-cd.yml` runs on pushes and pull requests to `main`:

- Runs backend integration tests (`npm test`) and frontend TypeScript check + Vite build (`npm run build`)
- Builds the Docker image, smoke-tests `/api/health` and `/`, and pushes tagged images to `ghcr.io` on `main` pushes

## API Endpoints

- `GET /api/health` - service health check and active auth mode
- `GET /api/config` - public client configuration (`authMode`, Supabase URL/key when enabled)
- `POST /api/auth/login` - sign in and return a session token
- `POST /api/auth/register` - create an account and return a session token
- `GET /api/auth/me` - validate current session token
- `GET /api/equipment` - list items (supports `search`, `status`, and `type` query params)
- `GET /api/equipment/logs` - recent equipment and status change logs
- `POST /api/equipment` - add an item (broadcasts `equipment:created`)
- `PUT /api/equipment/:id` - update item details (broadcasts `equipment:updated`)
- `PATCH /api/equipment/:id/status` - update item status (broadcasts `equipment:updated`)
- `DELETE /api/equipment/:id` - remove an item (broadcasts `equipment:deleted`)
