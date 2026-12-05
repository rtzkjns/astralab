# Orbit Assay

Orbit Assay plans, flies and returns small materials experiments. A lab describes its experiment and gets ranked flight options built from real launch schedules, launch-site weather and space weather. After the flight it gets the sample back with its flight record and a comparison against a matched ground control.

Made at c0mpiled-15 in Tokyo on 5 December 2026, for the YC request "Startups in a World of Abundant Space Access".

## What's in the repo

| Folder | What it is |
| --- | --- |
| `planner/` | The mission planner: a Node API on live public data, OpenAI for reading the request and explaining the options, the planner site, and a 3D view of the chosen trip |
| `landing/` | Scroll-driven landing page |
| `minimal/` | The same story with only wide shots after liftoff |
| `mission/` | The page a client sees after ordering: mission clock, telemetry and three camera feeds |
| `.claude/agents/` | Role agents used to build and change each part |
| `factory/` | The multi-agent script that built the planner |

Live pages: [landing](https://orbit-assay-landing.vercel.app), [minimal](https://orbit-assay-minimal.vercel.app), [mission](https://orbit-assay-mission.vercel.app).

## Run the planner

```sh
cd planner
cp .env.example .env   # optional: add OPENAI_API_KEY
node server.js         # http://localhost:8787
```

Node 24, no dependencies. Without a key the numbers stay the same and the explanations come from templates. `OA_OFFLINE=1` uses the saved samples instead of live APIs. Tests: `OA_OFFLINE=1 node --test test/`.

The trip view for a demo option: http://localhost:8787/trip.html?demo=1

The landing, minimal and mission pages are static: open their `index.html`.

## Where the numbers come from

`planner/DATA_SOURCES.md` explains every value: Open-Meteo for launch weather and climatology, NOAA SWPC for space weather, Launch Library 2 for real upcoming launches, CelesTrak for ISS orbital elements, and the physics behind orbits, drag, radiation dose and loads. Costs, doses and loads are estimates and are labelled as such. Telemetry on the landing and mission pages is simulated.

## How it was built

The planner was built by agents working from one spec, `planner/CONTRACT.md`: the API, JSON shapes, file ownership, design tokens and honesty rules. Backend, planner site and trip view agents ran in parallel, then an integration agent ran everything end to end and fixed mismatches. The script is in `factory/`, the role agents are in `.claude/agents/`, and the rules every coding agent follows are in `AGENTS.md`. CI runs the tests, a syntax check and a secret scan on every push.
