# Orbit Assay Planner

A lab describes an experiment on a request form (context, materials, what it needs). The server gathers real environment data, computes candidate flights deterministically (launch site, window, platform, orbit, launch weather, space weather, orbital environment, loads, durability, cost, 14 requirement checks) and an OpenAI model turns the free text into a structured spec and explains the ranked options. The model never produces the numbers. The lab sees the options with a match score, opens one for its slot, route, timeline and conditions vs its requirements, then watches a 3D render of the trip (`trip.html`).

How every number is obtained is written up in [DATA_SOURCES.md](DATA_SOURCES.md).

## Run

Requires Node 24. No npm install: there are no dependencies.

```sh
node server.js                 # http://localhost:8787
OA_OFFLINE=1 node server.js    # no network: uses samples/ (flagged as sample data everywhere)
PORT=9000 node server.js
node --test test/              # unit, engine, AI-mock and API tests (offline)
```

Then open (default port 8787):

| URL | What it shows |
| --- | --- |
| `/` | Request form (`index.html`): who you are, the experiment, the sample, dates and budget. Fill in an example fills it; the voice button is a placeholder. Submitting opens `match.html` |
| `/match.html?plan=<plan_id>` | Options with a match score, best first. `&option=opt_1` opens one option: slot in the vehicle, route map, trip timeline, conditions vs your requirements, Full report and the 3D trip. Without `plan` it starts the request saved by the form |
| `/rides.html` | Rides: real upcoming launches with experiment slots. `?q=`, `dest=iss\|orbit\|suborbital`, `returns=1`, `all=1`, `view=month`, `tz=utc`, `mock=1` |
| `/ride.html?id=<ride id>` | one ride: slots, the stays it reaches, launch and space weather, trajectory |
| `/labs.html` | Labs in orbit. `?kind=iss-module\|iss-facility\|free-flyer\|short` |
| `/lab.html?id=kibo` | one listing: specs, house rules, rides that reach it, Request this lab |
| `/request.html` | Request a ride. `?demo=1` fills and runs the example; `lab`, `ride`, `unit`, `units`, `what`, `mass_g`, `returns`, `by` prefill it |
| `/bookings.html` | My bookings |
| `/booking.html?id=<booking id>` | one trip: timeline, fare and payments, live conditions, demo Advance and Reset |
| `/host.html?provider=<name>` | For providers: capacity, incoming requests, accept or decline, Find labs for your open slots |
| `/scout.html` | Scout: labs and providers found in public grants and papers, scores, AI drafts a person approves. `?tab=labs\|providers\|ride`, `ride=<ride id>` for one slot, `mock=1` for placeholder data |
| `/app/` | the lab app, installable, phone first: sign up, request, matches, book, Trips, Account. `?invite=<lead id>` opens it filled in from a Scout lead |
| `/report.html?plan=<plan_id>` | full fit report for one plan (the former planner page). `?demo=1` runs the example, `?mock=1` shows the saved result |
| `/trip.html?plan=<plan_id>&option=opt_1&back=<page>` | 3D trip for one option on a timeline. `back` is a same-site page such as `match.html?plan=..`, `booking.html?id=..` or `/app/`; without it the link goes back to `rides.html` |
| `/trip.html?demo=1` | built-in demo trip, no server needed; add `&kind=suborbital`, `sounding`, `parabolic` or `drop` |

Main demo path: `/` (Fill in an example, Find providers) → `/match.html?plan=<id>` (pick an option) → `/trip.html?plan=<id>&option=<id>`.

Growth loop: `/scout.html` (top lead, Approve, Copy invite link) → `/app/?invite=<lead id>` (confirm, request, matches, Book) → `/host.html` (Accept) → `/booking.html?id=<id>` (Advance to liftoff, Ops loop card, Watch your ride) → `/scout.html?tab=ride&ride=<ride id>` (who should fly on one ride). Marketplace without Scout: `/rides.html` → `/lab.html?id=kibo` → `/request.html?demo=1&lab=kibo` → `/host.html` → `/booking.html?id=<id>`. Bookings live in `data/cache/bookings/`, applications in `data/cache/applications/`, Scout outreach state in `data/cache/scout/state.json`; delete them to start fresh.

Trip extras: `&t=<seconds along the timeline>` or `&met=<mission seconds>` opens paused at that moment.

Optional `.env` in the project root (see `.env.example`; git-ignored):

```
OPENAI_API_KEY=sk-...
OPENAI_MODEL=gpt-4.1-mini      # optional; GPT-5-family models also work
```

Without a key everything still works: the spec comes from a rules-based parser, explanations from templates, and results say `ai.enabled: false`. The key is read only on the server and is never sent to the browser or written to responses or logs.

Live data is fetched on demand and cached in `data/cache/` (Open-Meteo forecast 30 min, archive 7 days, NOAA SWPC 10 min or 6 h, Launch Library 2 6 h, CelesTrak 2 h). When a live fetch fails the last cached live copy is used, then the matching file in `samples/`, and the result says so in `sources[]` and `warnings[]`.

## API

All JSON. Errors are `{ "error": "plain sentence" }` with a 4xx/5xx status.

| Method and path | Returns |
| --- | --- |
| `GET /api/health` | `{ ok, ai, model, offline }` |
| `GET /api/conditions/now` | `SpaceWeatherNow` (Kp now, 24 h max and forecast, solar wind, Bz/Bt, GOES protons and X-ray class, F10.7 and 90-day mean, R/S/G scales, 27-day outlook, source ids) plus `source_details` and `warnings` |
| `GET /api/catalog` | `{ sites, zones, platforms }` |
| `POST /api/plan` | body `PlanRequest`; `202 { plan_id }`, or `400` with a plain message |
| `GET /api/plan/:id` | `{ plan_id, status: running|done|error, steps, result, error }` |

Steps run in this order: `parse`, `space-weather`, `launches`, `weather`, `physics`, `rank`, `explain`. Plans are kept in memory and in `data/cache/plans/<id>.json`, so they survive a page reload (a plan interrupted by a server restart is reported as an error).

Marketplace routes (`/api/rides`, `/api/rides/:id`, `/api/labs`, `/api/labs/:id`, `/api/plan/:id/matches`, `/api/bookings`, `/api/bookings/:id/action`, `/api/host`) are specified in `MARKET.md`. Scout and application routes (`/api/scout/summary`, `/api/scout/labs`, `/api/scout/labs/:id`, `/api/scout/for-ride/:rideId`, `/api/scout/providers`, `/api/scout/leads/:id/action`, `/api/applications`) are specified in `SCOUT.md`. Shapes are defined in `CONTRACT.md`. Additions that are backward compatible: `option.score_parts`, `option.shown_despite_failures`, `option.launch.match_reason`, `option.profile.microgravity_total_s` / `residual_range` / `orbit_basis` / `subsolar_at_launch` / `parabolas` / `drops`, `orbital_env.eclipse_fraction_worst` / `beta_typical_deg` / `f107_used` / `ap_used`, `launch_weather.criteria` / `hours_evaluated` / `days_evaluated` / `sample` / `source_name` / `source_url` (the exact Open-Meteo request, since every weather request shares one source id), `cost.is_estimate`, `result.scoring`. For a no-return option `landing` is `{ name, lat: null, lon: null, kind: "none" }`.

Timeline phases used: `integration`, `late-load`, `evacuation`, `liftoff`, `max-q`, `meco`, `separation`, `despin`, `orbit-insertion`, `docking`, `cruise`, `pull-up`, `pull-out`, `parabola-series`, `experiment-start`, `apex`, `apogee`, `experiment-end`, `undocking`, `deorbit`, `entry-interface`, `peak-heating`, `peak-deceleration`, `parachutes`, `landing`, `recovery`, `data-downlink`, `sample-to-lab`. `t_s` is seconds from liftoff (negative before launch).

## Structure

```
server.js                    static files from public/ + JSON API (node:http, no dependencies)
lib/env.js                   .env loader and config
lib/cache.js                 memory + disk cache with TTL, in-flight de-duplication
lib/source.js                fetch with 12 s timeout, cache, stale-cache and sample fallback, source records
lib/sources/weather.js       Open-Meteo forecast and archive climatology, launch commit criteria
lib/sources/spaceweather.js  NOAA SWPC feeds and parsers, space weather at a future date
lib/sources/launches.js      Launch Library 2 upcoming launches and platform matching
lib/sources/tle.js           CelesTrak GP elements for the ISS
lib/catalog.js               launch sites, recovery zones, platforms (cited estimates)
lib/physics.js               orbit, density, drag, lifetime, eclipse, thermal bounds, dose, sun position
lib/engine.js                candidates, weather, environment, 14 checks, durability, cost, score, timeline
lib/ai.js                    OpenAI structured outputs, rules-based parser and template fallbacks
lib/plan.js                  request validation, step runner, plan store
lib/market/                  marketplace routes: rides, labs, matches, bookings, host (MARKET.md)
lib/scout/                   Scout: OpenAlex, NIH RePORTER and NSF sources, classes, leads, scores, drafts, outreach state (SCOUT.md)
lib/clients/applications.js  lab applications from the app and invites
test/                        node --test suites (offline)
samples/                     real API responses saved 2026-12-05 14:52 JST
public/                      planner UI and trip render (separate owners)
```
