# Working in this repo

Rules for every coding agent (Claude Code, Codex, Cursor and others) and for people.

## Layout

- `planner/`: the client flow (request form, options, trip), the planning engine, the marketplace API and pages, Scout and the lab app. Specs: `planner/MARKET.md` (marketplace pages, API, design system), `planner/CONTRACT.md` (planning engine) and `planner/SCOUT.md` (Scout and the lab app). Data sources are explained in `planner/DATA_SOURCES.md`.
  - backend: `server.js`, `lib/` (marketplace routes in `lib/market/`), `test/`, `DATA_SOURCES.md`
  - client flow (the main demo): `public/index.html` (request form), `public/match.html`, `public/match.js` (options and the option view), `public/clean.css`, `public/clean.js` (chrome and form); it ends in the trip view
  - design system for the marketplace pages: `public/market.css`, `public/market.js` (nav and chrome), `public/shell.html`
  - Scout backend (reverse marketing on public data): `lib/scout/`, `lib/clients/` (lab applications), `test/scout.test.js`, `samples/scout_*.json`
  - Scout console: `public/scout.html`, `public/scout.js`, `public/scout.css`, `public/mock/scout/`
  - lab app (installable, phone first): `public/app/` (`index.html`, `app.css`, `main.js`, `manifest.webmanifest`, `sw.js`, `icons/`, `mock/`)
  - cross-page links (nav, Scout links on rides and providers, the lab app card, the ops loop card on a booking): integration
  - rides: `public/rides.html`, `public/schedule.js`, `public/schedule.css`, `public/ride.html`, `public/ride.js`
  - labs: `public/labs.html`, `public/labs.js`, `public/lab.html`, `public/lab.js`, `public/stays.css`
  - request, bookings, providers: `public/request.html`, `public/request.js`, `public/bookings.html`, `public/booking.html`, `public/booking.js`, `public/host.html`, `public/host.js`, `public/flow.css`
  - fit report (the former planner page): `public/report.html`, `public/app.js`, `public/styles.css`
  - trip view: `public/trip.html`, `public/trip.js`, `public/trip.css`, `public/models.js`, `public/assets/textures.js`, `public/vendor/`
  - mock data: `public/mock/` (`public/mock/market/<owner>-*.json` for the marketplace)
- `landing/`: scroll-driven landing page
- `minimal/`: landing story with only wide shots after liftoff
- `mission/`: client mission dashboard
- `.claude/agents/`: one role agent per area, plus an integrator and `lab-scout` (a link into the plugin; drafts outreach only)
- `.claude/skills/`: a link to `plugins/space-factory/skills/`, so every session in this repo loads those skills
- `plugins/space-factory/`: the space factory, a Claude Code plugin for space, hardware and robotics startups (install: `/plugin install space-factory --marketplace rtzkjns/orbit-assay`). Skills: space UI and data (`earth-globe`, `telemetry-values`, `space-data-apis`, `spacecraft-lookup`), flight (`trajectory-check`, `cabin-environment`, `flight-cost-model`, `position-tracking`), hardware and robotics (`hardware-qualification`, `robotic-ops`), demand (`lab-demand-scout`), market and reviews (`space-market-research` with the December 2026 research, `yc-office-hours`, `rfs-match`, `investor-diligence`, `hackathon-judge`, `improvement-plan`), the factory (`loop-engineering`, `space-factory`). Agents in `agents/`. Marketplace manifest: `.claude-plugin/marketplace.json`
- `factory/`: the multi-agent script that built the planner
- `loops/`: loop engineering for the marketplace. Every booking runs through a loop of agents with checks, evaluators and lab, provider and ops gates; `flight-review` checks a flight against a payload and `idea-review` runs the market research and reviews; see `loops/README.md`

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

Each static page is its own Vercel project: `astralab-landing`, `astralab-minimal`, `astralab-mission` (the app in `planner/` is the Vercel project `astralab`, live at https://astralab-app.vercel.app). Deploy from the folder with `npx vercel@latest deploy --prod --yes`; the folder needs its local `.vercel` link, which git ignores.
