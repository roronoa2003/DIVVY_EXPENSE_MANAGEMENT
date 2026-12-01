# Divvy Web (React + MUI)

Enterprise-style frontend for the Divvy API (`scripts/server.py`, port 4110).

```bash
# from ~/divvy
python3 scripts/db.py up          # MySQL in Docker
python3 scripts/server.py         # JSON API on :4110
cd web && npm install && npm run dev   # UI on http://127.0.0.1:5173
npm test                          # component + unit tests
npm run build && npm run preview  # production build on :5173
```

Vite proxies `/api` to the Python server (override with `DIVVY_API`), so the backend needs no changes.
Stack: React 19, MUI 9, Vite. Layout: `src/AppContext.jsx` (state/API), `src/components/*` (UI).
