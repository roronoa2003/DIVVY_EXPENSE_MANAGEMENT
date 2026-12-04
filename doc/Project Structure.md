# Project Structure

This project has three main runtime parts: a Next.js frontend, a FastAPI backend,
and a MySQL database. The frontend talks to the backend over HTTP; the backend
validates requests and runs application logic against the database.

## Repository map

```text
backend/
  app.py                 FastAPI application and router registration
  api/
    dependencies.py      Request authentication and shared API helpers
    routes/              HTTP endpoints and request validation
  services/              Feature behavior and application SQL
  core/                  Database connections, auth, settings, validation, errors
  integrations/          Receipt analysis, DivPal, reminders, budget alerts

database/
  compose.yaml           Main MySQL service
  compose.synthetic.yaml Local synthetic-database override
  sql/                   Schema, procedures, triggers, and example queries
  scripts/
    db.py                Start/check the local DB, load data, run SQL examples
    generate_synthetic.py Generate reproducible fictional sample data

frontend/
  src/app/               Next.js pages, layouts, and API routes
  src/divvy/             Frontend API client, state, types, and dialogs
  src/server/            Server-only bridge to FastAPI
  src/sections/          Application screens
  public/                Static assets
  scripts/               Frontend asset setup
  archive/
    web/                 Preserved older React prototype
    web-minimal/         Preserved older dashboard prototype

scripts/                 Scheduled email jobs
generated/               Included synthetic seed SQL and its manifest
doc/                     Project and database documentation
tests/                   Automated tests
```

The active UI is in [frontend/](../frontend/README.md). The two folders under
`frontend/archive/` are retained prototypes; they are not the running app.

## How a browser request reaches MySQL

For a normal feature request, the connection is:

1. A screen under `frontend/src/sections/` uses the client in
   `frontend/src/divvy/` to request a same-origin URL such as
   `/api/divvy/groups`.
2. The catch-all route in `frontend/src/app/api/divvy/[...path]/route.ts`
   reads the Auth.js session and forwards the request to FastAPI.
   `frontend/src/server/python.ts` adds the server-only proxy secret and the
   signed-in user ID; those values are not sent from the browser.
3. `backend/app.py` registers the API routers under `/api`. Route modules in
   `backend/api/routes/` validate the request and call the matching service.
   Group routes also include expense, invite, payment, and receipt endpoints.
4. A module in `backend/services/` applies feature rules and runs SQL. Most
   direct database work uses the connection pool and transaction helper in
   `backend/core/database.py`.
5. Supporting work, such as receipt analysis or reminder behavior, is kept in
   `backend/integrations/`. Some existing integrations and scheduled jobs still
   use the compatibility adapter in `backend/core/legacy_mysql.py`.
6. MySQL runs from the Compose configuration and loads its schema and advanced
   SQL from `database/sql/`.

Authentication requests are handled by Auth.js in `frontend/src/auth.ts`, which
calls the Python API through the server-only bridge. The API also supports its
own signed session cookie for direct API use.

## Database files and utilities

- `database/sql/schema.sql` defines tables, keys, and relationships.
- `database/sql/advanced.sql` defines the stored procedure and triggers.
- `database/sql/*` also contains example and verification queries.
- `database/compose.yaml` starts MySQL and mounts the schema and advanced SQL
  into the container.
- `database/scripts/db.py` manages the local synthetic database using
  `database/compose.yaml` and `database/compose.synthetic.yaml`.
- `database/scripts/generate_synthetic.py` creates the included sample rows.
  The committed seed and manifest are kept in `generated/`.

The local `.env.synthetic` file is at the repository root and is ignored by Git.
The database utility reads it without printing its credential values.

## Starting the application

Run the backend from the repository root:

```bash
make backend
```

That target starts MySQL with `database/scripts/db.py up`, ensures the Python
environment has Uvicorn installed, then launches `backend.app:app` on
`127.0.0.1:4111`. In another terminal, start the frontend:

```bash
cd frontend
npm run build
npm start
```

The frontend is served on `127.0.0.1:5173` and forwards API requests to the
backend on port `4111`.

### Why `make backend` may create `.venv`

The Makefile declares `.venv/bin/uvicorn` as a prerequisite for `backend`.
When that executable is missing, or `requirements.txt` is newer, Make runs the
recipe that creates `.venv` and installs the Python dependencies. Seeing
`python3 -m venv .venv` is therefore the backend environment setup, not another
database being created. Once the prerequisite is up to date, Make skips that
setup and starts Uvicorn.

## Other useful locations

- `scripts/send_weekly_digest.py` and `scripts/send_budget_alerts.py` are
  scheduled jobs, not HTTP routes.
- `requirements.txt` lists Python dependencies; `frontend/package.json` lists
  frontend dependencies and commands.
- `Makefile` contains the common database, backend, and connection-check
  commands.
