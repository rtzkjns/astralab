# AstraLab

AstraLab matches labs that want to run an experiment in space with the providers that fly them.

Live: https://astralab-app.vercel.app

Project overview (PDF, 3 pages): [AstraLab.pdf](AstraLab.pdf)

## How it works

1. **Request.** `/` is a form: who you are, what you are testing, the sample (mass, volume, microgravity time, temperature range, whether it must come back), dates and budget. A voice input button is planned and does nothing yet.
2. **Options.** `match.html?plan=<id>` shows the options with a match score. The score comes from the planning engine, which runs 14 requirement checks against real upcoming launches, launch weather and space weather.
3. **Detail.** Pick an option to see its slot in the vehicle, the route on a map, the trip timeline and a table of conditions vs your requirements, one row per check.
4. **Trip.** `trip.html` plays the trip in 3D on a timeline, from liftoff to the sample back in the lab.

## Run it

```sh
cd planner
node server.js                  # open http://localhost:8787 and press "Fill in an example"
OA_OFFLINE=1 node server.js     # saved samples instead of live APIs
OA_OFFLINE=1 node --test test/  # tests
```

Node 24, no dependencies. The OpenAI key is optional: `cp .env.example .env` and set `OPENAI_API_KEY`. Without it the explanations come from templates and the numbers stay the same. The key stays on the server.

## What is real

- Upcoming launches from Launch Library 2
- Launch weather and climatology from Open-Meteo
- Space weather from NOAA SWPC
- ISS orbital elements from CelesTrak
- The physics for orbits, drag, eclipse, radiation dose and loads, written up in `planner/DATA_SOURCES.md`

Estimates and illustrative items are labelled as such: prices, slot layouts and bookings. The providers shown are not partners. Every source is cited on the page that uses it.

## How it was built

The theme of the hackathon was the software factory, so the product was built by agents, not prompted one file at a time.

- **Specs first.** `planner/CONTRACT.md` (planning engine), `planner/MARKET.md` (marketplace) and `planner/SCOUT.md` (Scout) define the APIs, JSON shapes, file ownership and honesty rules before any code is written.
- **Parallel builders, then integration.** Builder agents work in parallel, each on the files it owns. Integration agents then run the tests, the API and the pages end to end and fix mismatches, and an independent critic pass reviews the result. The script is in `factory/` and the role agents are in `.claude/agents/`.
- **Loops.** `loops/` runs every booking through a loop of agents that write the spec, flight analysis, cargo manifest, lab brief and mission page. Scripts in `loops/checks/` recompute the numbers, an agent that did not do the work judges it, and the lab, the provider and ops approve at gates (see `loops/README.md`).
- **Checks.** CI runs the tests, a syntax check and a secret scan on every push. `tools/shot.js` and `tools/cdp.js` drive headless Chrome for screenshots and scripted clicks.

Rules for every coding agent are in `AGENTS.md`.

## Also in the repo

- The marketplace pages in `planner/public/`: `rides.html` (schedule of real launches with experiment slots), `labs.html` and `lab.html` (places an experiment runs), `request.html`, `bookings.html` and `booking.html`, and `host.html` for providers
- `scout.html`: finds labs that already need a flight in OpenAlex, NIH RePORTER and NSF records, matches each to a ride and drafts outreach that a person approves
- `report.html?plan=<id>`: the full fit report for one plan
- `landing/` (https://astralab-landing.vercel.app), `minimal/` (https://astralab-minimal.vercel.app) and `mission/` (https://astralab-mission.vercel.app): static pages; telemetry on them is simulated

Made at c0mpiled-15, Tokyo, 5 December 2026, for the YC request "Startups in a World of Abundant Space Access".
