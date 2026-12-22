# Equipment Tracker

Equipment tracking app for ROV operations with live status updates across open browser tabs.

## Stack

- Backend: Node.js, Express, `ws`, SQLite (`better-sqlite3`), JWT auth
- Frontend: React, TypeScript, Vite
- Container: Docker + Docker Compose

SQLite runs in WAL mode so reads and writes stay fast with zero external database setup. The WebSocket server shares the same HTTP server on `/ws`, so both local dev and the single-container Docker build work on one port.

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

Open `http://localhost:5173` in two browser tabs. Default login is `operator` / `eyerov2026` (or create a new user on the login screen). Changing any item's status in one tab updates the other tab immediately.

Run backend integration tests:

```bash
cd server
npm test
```

## Docker Setup

```bash
docker compose up --build
```

Once running, open `http://localhost:4000`. Data is persisted in the `equipment_data` Docker volume at `/app/data/equipment.db`.

## API Endpoints

- `GET /api/health` - service health check
- `POST /api/auth/login` - sign in and get a JWT
- `POST /api/auth/register` - create an operator account
- `GET /api/auth/me` - validate current token
- `GET /api/equipment` - list items (supports `search`, `status`, and `type` query params)
- `GET /api/equipment/logs` - recent status and inventory changes
- `POST /api/equipment` - add an item
- `PUT /api/equipment/:id` - update item details
- `PATCH /api/equipment/:id/status` - update item status
- `DELETE /api/equipment/:id` - remove an item
