# Divvy Web, built on Minimal Free (MIT)

Frontend based on the [Minimal Free](https://github.com/minimal-ui-kit/material-kit-react) v3 dashboard kit
(React 19, MUI 7, TypeScript, Vite, ApexCharts), wired to the Divvy JSON API.

```bash
python3 scripts/db.py up && python3 scripts/server.py   # from the repo root: DB + API on :4110
cd web-minimal && npm install --legacy-peer-deps
npm run dev      # http://127.0.0.1:5173 (proxies /api to :4110)
npm test         # 12 tests
npm run build
```

- `src/divvy/` — API client, state store, formatters, dialogs (add expense / pay back / create group)
- `src/sections/divvy/` — Overview, Expenses, Balances, Budgets, Members pages
- `src/layouts/` — kit shell; the workspace switcher is the group switcher, the account menu is the demo-user switcher
- The kit's blog / products / sign-in demos, mock data and upgrade banner were removed.

## FX layer (`src/fx/`, `src/theme/core/fx-components.tsx`)
Dark mode (default) + light mode, frosted-glass surfaces, animated aurora background, cursor glow and card spotlight,
3D-tilt stat cards with count-up numbers, staggered page entrances, gradient buttons with shine, live API status,
⌘K / Ctrl+K command palette, confetti on successful writes. All motion is disabled under `prefers-reduced-motion`.

## Accounts & people (no database schema changes)
- Sign up / sign in with email + password (PBKDF2-SHA256, 600k iterations) — stored in the existing `Users.email` / `Users.password_hash` columns.
- Session = HttpOnly, SameSite=Strict signed cookie (key in `.divvy_secret`, git-ignored). The API derives the user from the cookie on every request; no `user_id` is accepted from the browser.
- Add people to a group by email: existing accounts join immediately; new emails become pending members
  (a `Users` row whose `password_hash` is `!invited`, which can never sign in) and get a signed 30-day join link.
  Signing up with that email claims the row. Pending invitations can be withdrawn from the Members page.
- Seeded course accounts have disabled passwords. Start the API with `--allow-demo-login` to open them from the sign-in page.

```bash
python3 scripts/server.py --allow-demo-login   # API on :4110
cd web-minimal && npm run dev                  # UI on :5173
python3 -m unittest discover -s tests          # API tests
```

## Running smoothly
Use the production build for demos — the dev server (`npm run dev`) runs a type/lint checker and React's debug build and is noticeably slower.
```bash
cd web-minimal && npm run build && npx vite preview --port 5173   # same /api proxy as dev
```

## Motion (Framer Motion) — `src/fx/motion.tsx`
`motion` (the Framer Motion package) drives the UI animation:
- `LazyMotion` (strict, `m.*` components) with the `domMax` feature set **loaded asynchronously** after first paint (+12 KB gzip on the main chunk).
- `MotionConfig reducedMotion="user"` — honours the OS "reduce motion" setting.
- Shared-layout `layoutId` highlights: sidebar active pill/bar and the ⌘K palette selection slide between items.
- `PageMotion` / `StaggerItem`: spring page entrance with staggered cards.
- `Tilt`: motion values + springs (no React re-renders on pointer move); `CountUp`: `animate()` writes text directly.
- `AnimatePresence` for the sparkline hover label, invite results and auth page transitions.
