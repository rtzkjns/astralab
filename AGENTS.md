# Working in this repo

Rules for every coding agent (Claude Code, Codex, Cursor and others) and for people.

## Layout

- `planner/`: the marketplace API and pages, the planning engine, the trip view, Scout and the lab app. Specs: `planner/MARKET.md` (marketplace pages, API, design system), `planner/CONTRACT.md` (planning engine) and `planner/SCOUT.md` (Scout and the lab app). Data sources are explained in `planner/DATA_SOURCES.md`.
  - backend: `server.js`, `lib/` (marketplace routes in `lib/market/`), `test/`, `DATA_SOURCES.md`
  - design system: `public/market.css`, `public/market.js` (nav and chrome), `public/shell.html`
  - Scout backend (reverse marketing on public data): `lib/scout/`, `lib/clients/` (lab applications), `test/scout.test.js`, `samples/scout_*.json`
  - Scout console: `public/scout.html`, `public/scout.js`, `public/scout.css`, `public/mock/scout/`
  - lab app (installable, phone first): `public/app/` (`index.html`, `app.css`, `main.js`, `manifest.webmanifest`, `sw.js`, `icons/`, `mock/`)
  - cross-page links (nav, Scout links on rides and providers, the lab app card, the ops loop card on a booking): integration
  - rides: `public/index.html`, `public/schedule.js`, `public/schedule.css`, `public/ride.html`, `public/ride.js`
  - labs: `public/labs.html`, `public/labs.js`, `public/lab.html`, `public/lab.js`, `public/stays.css`
  - request, bookings, providers: `public/request.html`, `public/request.js`, `public/bookings.html`, `public/booking.html`, `public/booking.js`, `public/host.html`, `public/host.js`, `public/flow.css`
  - fit report (the former planner page): `public/report.html`, `public/app.js`, `public/styles.css`
  - trip view: `public/trip.html`, `public/trip.js`, `public/trip.css`, `public/models.js`
  - mock data: `public/mock/` (`public/mock/market/<owner>-*.json` for the marketplace)
- `landing/`: scroll-driven landing page
- `minimal/`: landing story with only wide shots after liftoff
- `mission/`: client mission dashboard
- `.claude/agents/`: one role agent per area, plus an integrator and `lab-scout` (finds labs that will need a flight and drafts outreach; drafts only)
- `.claude/skills/`: skills any agent or loop card can load. Space and hardware: `trajectory-check`, `flight-cost-model`, `cabin-environment`, `position-tracking`, `hardware-qualification`, `robotic-ops`. Demand: `lab-demand-scout`. Reviews: `yc-office-hours`, `rfs-match`, `hackathon-judge`, `investor-diligence`, `improvement-plan`
- `factory/`: the multi-agent script that built the planner
- `loops/`: loop engineering for the marketplace. Every booking runs through a loop of agents with checks, evaluators and lab, provider and ops gates; see `loops/README.md`

Work inside your area. If you need a change in someone else's area, keep it small and say so in the commit message.

## Run and check

```sh
cd planner
cp .env.example .env            # optional: OPENAI_API_KEY
node server.js                  # http://localhost:8787
OA_OFFLINE=1 node --test test/  # tests on saved samples
```

`landing/`, `minimal/` and `mission/` are static and open from file://. `landing/index.html?p=0.5` jumps to a scroll point.

Check visual changes with headless Chrome screenshots, never a visible browser window: `node tools/shot.js <url> <out.png> [--width 560] [--wait "<js expr>"] [--full]` prints console errors too. For scripted clicks, use `tools/cdp.js`. Stop any server you start by its PID.

## Git

- One shared branch, `main`.
- Agents on the team Mac share one working tree, `~/orbit-assay`, and other agents' unfinished edits sit in it. Never `git stash`, `git reset`, `git checkout -- <file>` or `git clean` files you did not change.
- Commit only your own paths: `git add <your paths> && git commit -m "..." -- <your paths>`. Never `git add -A` or `git commit -a`.
- Then `git push`. If it is rejected because someone pushed from another machine, run `git fetch && git rebase origin/main` only when `git status` shows nobody else's changes; otherwise tell the user.
- On another machine, use your own clone and `git pull --rebase` before you push.
- Small commits with short sentence-case messages that say what changed.
- No force pushes to `main`.
- CI runs the planner tests, a syntax check and a secret scan on every push. If it goes red, fix that first.

## Never commit

- `.env` or any API key. The OpenAI key lives only in `planner/.env`; the server reads it and it never reaches the browser.
- `.vercel/` (local deploy links), `planner/data/cache/`, `node_modules/`.
- Files over 50 MB.

## Honesty

- Planner numbers come from the data sources or the documented physics, never from the model. Estimates are labelled as estimates, and saved samples are flagged as samples.
- Telemetry on the landing and mission pages is simulated and says so.
- No real company logos or branding.

## Deploys

Each static page is its own Vercel project: `orbit-assay-landing`, `orbit-assay-minimal`, `orbit-assay-mission`. Deploy from the folder with `npx vercel@latest deploy --prod --yes`; the folder needs its local `.vercel` link, which git ignores.
