# Divvy — Next.js app (Auth.js · MUI + HeroUI · Motion · OCR + Cohere)

```
Browser ─► Next.js 16 (App Router, this folder)
             ├─ Auth.js v5 (next-auth@beta): Credentials + "sample" providers, JWT session cookie
             ├─ src/proxy.ts: route protection (Next 16 "proxy", formerly middleware)
             ├─ /api/divvy/* → FastAPI through a server-only proxy with X-Divvy-User from the session
             └─ UI: MUI (Minimal kit) + Motion + HeroUI buttons (Tailwind v4, no preflight)
FastAPI (../scripts/fastapi_app.py, 127.0.0.1:4111) ─ existing MySQL, validation, Cohere categorisation
Tesseract.js ─ OCR runs in the browser; only the extracted text is sent to Cohere
```

## Run
```bash
# Terminal 1, from the repository root:
make backend                            # starts MySQL and FastAPI

# Terminal 2:
cd web-next
npm install --legacy-peer-deps          # postinstall copies Tesseract assets to public/tesseract
npm run build && npm start              # http://127.0.0.1:5173
npm test                                # 19 Vitest tests; .venv/bin/python -m unittest discover -s ../tests for the API
```

`make backend` prepares the virtual environment and installs Python requirements on the first run, starts MySQL, then runs FastAPI with sample-account login enabled. Keep it running in one terminal and run the Next.js commands in another. The web app's server-side proxy uses `http://127.0.0.1:4111` by default; set `DIVVY_API` in `web-next/.env.local` only if FastAPI is running at a different address.

Run `make db-check` from the repository root to verify the new direct MySQL connection with `SELECT 1`.

## FastAPI API

The Next.js app now sends its API requests through `/api/divvy/*`, which forwards them to FastAPI on port 4111. The proxy uses the signed-in Auth.js session to identify the user and attaches the proxy secret server-side; the secret is never sent to the browser. FastAPI exposes the same application routes and continues to reuse the existing backend validation, SQL, and business logic.

Routes are grouped by domain in `scripts/fastapi_routes/`; group-scoped expense, payment, receipt, and member-invite routers are nested under the groups router. Shared request settings and authentication helpers are in `scripts/fastapi_common.py`. Backend operations are organized into `scripts/server_users.py`, `server_groups.py`, `server_expenses.py`, `server_payments.py`, `server_invites.py`, `server_reminders.py`, and `server_divpal.py`; `scripts/server.py` remains the HTTP entry point and compatibility facade. Shared database helpers live in `scripts/server_common.py`, and migrated SQL operations use the direct MySQL connection pool in `scripts/database.py`. Reminder, DivPal, and budget-alert integrations still use the legacy MySQL CLI callback.

## Secrets (all git-ignored, mode 600)
| File | Purpose |
|---|---|
| `web-next/.env.local` | `AUTH_SECRET` (Auth.js), `DIVVY_API`, `DIVVY_PROXY_SECRET_FILE` |
| `.divvy_proxy_secret` | shared secret: lets Next.js assert the signed-in user to the Python API |
| `.env.cohere` | `COHERE_API_KEY` — read only by the Python API, never sent to the browser |

## Scan a bill
1. **Photo** → Tesseract.js (self-hosted WASM, English LSTM) with orientation fix, resize, grayscale + contrast stretch; page-segmentation mode 6 with a mode-4 fallback.
2. **Review** the text, choose payer + participants, optional hints ("Sam had the tiramisu").
3. **AI split**: `POST /api/divvy/groups/:id/receipts/analyze` → Cohere `command-a-plus-05-2026` (fallback `command-a-03-2025`) with a JSON schema; the API reconciles to the cent (tax/tip proportional), picks one of **20 categories**, flags duplicates via `Receipts.layout_hash`.
4. **Save** writes `Expenses`, `ExpenseSplits`, `Receipts`, `ReceiptItems`, `ItemAssignments` in one transaction — existing tables/columns only.

## Theme & motion
- **Palette** (`src/theme/theme-config.ts`): indigo `#5B6CFF` · fuchsia `#D946EF` · teal `#14C8B0`; surfaces are tinted with the theme in light and dark mode.
- **Theme wash** (`src/fx/fx.css`): static radial colour pools on `<html>`, brand-gradient accent line on every card, tinted sidebar, gradient headings, brand focus ring. All static — no blur, no running animation.
- **Motion** (`src/fx/motion.tsx`, `src/fx/motion-kit.tsx`): staggered page/table-row entrances, `AnimatedBar` progress bars, `Pop` avatars, `Reveal` (scroll-in), dialog fields cascade, nav items spring in, header buttons spring with hover/tap, ⌘K results cascade, spring-smoothed `ScrollProgress` bar. Transform/opacity only; respects `prefers-reduced-motion`.


## Reminders pinboard, weekly email, budget warnings
- **Reminders** (left nav): a cork pinboard with one tilted, handwritten sticky note per group — what you owe, who to pay, a reminder text,
  a reminder time, a colour and a *done* stamp. Notes autosave. A due reminder pops a toast (and a browser notification if allowed).
  Storage: `.divvy_reminders.json` (private, git-ignored) — the SQL schema is untouched.
- **Weekly email** — `python3 scripts/send_weekly_digest.py --due-now` (hourly via cron/launchd; `--print-schedule` prints both).
  Lists every group you owe, who to pay, the expenses behind it and your notes. `--dry-run` writes previews to `mail-preview/`.
- **Budget warnings** — `python3 scripts/send_budget_alerts.py`: emails group members once when a budget hits **50%**, **80%** and when it goes **over**.
  The API also runs the check right after an expense is saved. `--list` shows every budget's status; `--dry-run --as-of 2026-10-31 --include-ended`
  previews October's alerts. State: `.divvy_budget_alerts.json`. Each person can switch these emails off on the Reminders page.
- Email config: copy `.env.mail.example` to `.env.mail`. Sample (`*.invalid`) accounts are never mailed.
- Confetti is reserved for **settling up** (recording a repayment).

## DIVPAL (spending assistant)

A text-only mascot chat (bottom-right). It is read-only: it can answer questions about your
spending, expense categories, and who you owe / who owes you, and nothing else. It cannot
add, edit, delete, settle or send anything, and refuses off-topic requests. There is no voice
input and no read-aloud. It uses the same Cohere key as receipt scanning (server-side only,
`.env.cohere`) via `POST /api/divpal/chat`.

## Chart interaction

- Hovering a pie slice or bar only dims the other marks (contrast); nothing zooms, changes fill, or shows a background band.
- The transactions popup opens on a mouse click only, never on hover or scroll.
- After the popup closes nothing stays selected or zoomed.
