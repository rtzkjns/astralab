# Orbit Assay

Orbit Assay is a marketplace for space experiments. Labs book a ride on a real upcoming launch and a place for the experiment to run, the way you book a car and a stay. The companies that fly and host experiments list their capacity and accept requests.

Made at c0mpiled-15 in Tokyo on 5 December 2026, for the YC request "Startups in a World of Abundant Space Access".

## The marketplace

- **Rides.** Real upcoming launches from Launch Library 2 that can carry experiments: ISS cargo and crew flights, rideshares to orbit, suborbital hops. Each ride has slots in standard units (middeck locker, cold stowage, 1U box, capsule slot) with a price and a handover cutoff.
- **Stays.** Where the experiment runs: ISS modules and facilities (Destiny, Columbus, Kibo, the gloveboxes, Cold Atom Lab, the exposed platforms), a return-capsule free-flyer, suborbital capsules, sounding rockets, parabolic flights and a drop tower. Each listing has a host, specs, house rules and the rides that reach it.
- **Request a ride.** A lab that doesn't know which ride it needs describes the experiment. The planning engine checks it against real launches, launch weather and space weather, and returns ranked trips: ride up, stay, ride back, one fare and 14 requirement checks.
- **Booking.** One booking is one trip. The provider accepts it, then the timeline runs from handover through liftoff to the sample back in the lab, with pad weather, space weather and a 3D view of the trip.
- **Providers.** A launch provider sees its rides, how full they are, incoming requests and earnings, and accepts or declines.

Launches, launch weather (Open-Meteo), space weather (NOAA SWPC) and the ISS orbit (CelesTrak) are real and show their source. Slots, prices, availability and bookings are illustrative and labelled as such, and the providers shown are not partners. There are no ratings or reviews.

## Run it

```sh
cd planner
node server.js                  # http://localhost:8787
OA_OFFLINE=1 node server.js     # saved samples instead of live APIs
OA_OFFLINE=1 node --test test/  # tests
```

Node 24, no dependencies. Optional: `cp .env.example .env` and add `OPENAI_API_KEY` for model-written explanations. Without a key the numbers stay the same and the text comes from templates.

The landing, minimal and mission pages are static: open their `index.html`.

## Demo path

1. `/`: the rides schedule and the next-ride countdown.
2. `/lab.html?id=kibo`: a listing. Press Request this lab.
3. `/request.html?demo=1&lab=kibo`: fills the example, runs matching and shows ranked trips. Press Book this trip.
4. `/host.html`: the provider accepts the request.
5. `/booking.html?id=<id>`: the timeline shows the booking confirmed. Advance moves it to liftoff. Watch your ride opens the 3D trip.

Bookings are saved in `planner/data/cache/bookings/`. Delete the files there to start the demo fresh.

## What's in the repo

| Folder | What it is |
| --- | --- |
| `planner/` | The marketplace: a Node API on live public data, the planning engine that matches requests, the marketplace pages, the full fit report and a 3D view of each trip |
| `landing/` | Scroll-driven landing page |
| `minimal/` | The same story with only wide shots after liftoff |
| `mission/` | The page a client sees after ordering: mission clock, telemetry and three camera feeds |
| `loops/` | Loop engineering for the marketplace: every booking runs through agents with checks, evaluators and lab, provider and ops gates |
| `.claude/agents/` | Role agents used to build and change each part |
| `factory/` | The multi-agent script that built the planner |

Live pages: [landing](https://orbit-assay-landing.vercel.app), [minimal](https://orbit-assay-minimal.vercel.app), [mission](https://orbit-assay-mission.vercel.app).

## Where the numbers come from

`planner/DATA_SOURCES.md` explains every value: Open-Meteo for launch weather and climatology, NOAA SWPC for space weather, Launch Library 2 for real upcoming launches, CelesTrak for ISS orbital elements, and the physics behind orbits, drag, radiation dose and loads. Costs, doses and loads are estimates and are labelled as such. Telemetry on the landing and mission pages is simulated.

## How it was built

The planner was built by agents working from one spec, `planner/CONTRACT.md`: the API, JSON shapes, file ownership, design tokens and honesty rules. Backend, planner site and trip view agents ran in parallel, then an integration agent ran everything end to end and fixed mismatches. The script is in `factory/`, the role agents are in `.claude/agents/`, and the rules every coding agent follows are in `AGENTS.md`. The marketplace was built the same way from `planner/MARKET.md`: backend, design system and three page groups in parallel, then an integration pass. CI runs the tests, a syntax check and a secret scan on every push.
