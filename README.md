# Clevernote local development

Start Docker Desktop or Docker Engine with Compose 2.20.2 or later.
If you don't have a backend/.env yet, copy backend/.env.example to
backend/.env and replace JWT_SECRET with a random development secret.

From the repository root run

```sh
./dev
```

Open http://localhost:3000 after React finishes compiling. The frontend
runs on Node 22 and proxies API requests to Express on Node 24. You can
also reach Express directly at http://localhost:5001. PostgreSQL 14 uses
the existing Compose volume. Compose overrides the database settings and PORT inside
the backend container, so your host settings can stay unchanged.

The command runs `docker compose up --build`. It installs dependencies
inside the images, waits for PostgreSQL, runs pending migrations and
starts both development servers. Source edits reload automatically.
Run `./dev` again after changing dependencies or environment settings.

## Docker commands

| Command | What it does |
| --- | --- |
| `./dev` | Start all services and show live logs, including backend requests. |
| `./dev -d` | Start all services in the background. |
| `docker compose logs -f backend` | Follow backend logs only, including HTTP requests. |
| `docker compose stop` | Stop all services and keep the database volume. |

Press Ctrl+C during `./dev` to stop the stack. When following logs with
`docker compose logs -f backend`, Ctrl+C stops only the log stream.

## Demo data

To add demo data to a fresh database, run this once while the backend is running.

```sh
docker compose exec backend npm run sequelize -- db:seed:all
```

## Optional host setup

Stop the containerized app servers before using their ports locally.
Use the same backend/.env as above with DB_HOST=127.0.0.1 and database credentials matching Compose.
The root .nvmrc selects Node 24 for local development.

```sh
nvm install
nvm use
npm install
docker compose up -d --wait postgres
npm run db:migrate
npm run dev:backend
```

In a second terminal run `npm run dev:frontend`.
