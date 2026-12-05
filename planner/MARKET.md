# Orbit Assay marketplace: shared spec

Orbit Assay becomes a two-sided marketplace for space experiments. Labs book them, and the companies that fly and host experiments sell their capacity.

- **Rides (the Uber half).** Real upcoming launches that can carry experiments. Each ride has slots in standard units with a price and a handover cutoff. When a lab does not know which ride it needs, it requests one: it describes the experiment, and the planning engine matches the best ride, lab and return.
- **Stays (the Airbnb half).** The places an experiment lives while it runs: ISS modules and facilities (Destiny, Columbus, Kibo, gloveboxes, Cold Atom Lab, the exposed platforms), return-capsule free-flyers, suborbital capsules, sounding rockets, parabolic flights and drop towers. Each listing has a host, specs, house rules (safety limits), the rides that reach it, and a price.
- **One booking = one trip:** ride up, stay, ride back, sample delivered to the lab. One price, one timeline, live tracking.
- **Providers** list capacity on their launches and accept or decline requests.

This file is the contract between the agents building it. `CONTRACT.md` stays valid for the planning engine (`/api/plan`), which the marketplace reuses for matching.

## Honesty rules (visible in the UI)

- **Real, with the source shown:** launches (Launch Library 2), launch weather (Open-Meteo), space weather (NOAA SWPC), ISS orbit (CelesTrak).
- **Illustrative:** slots, availability, prices, fares, host acceptance and bookings. Prices are estimates from the engine's catalog constants.
- **Demo banner:** every page shows a thin banner under the header: "Demo marketplace. Launches, weather and space weather are real. Slots, prices and bookings are illustrative, and the providers shown are not partners."
- **Hosts:** real launch providers appear only as the operators of real launches. Lab hosts get generic labels ("NASA and ISS National Lab partners", "ESA and partners", "JAXA and partners", "Free-flyer capsule operator").
- **Lab history:** no star ratings, invented reviews or invented testimonials. Listings may show "Flown here": real, well-documented past experiments only. If unsure, leave it out.
- **Numbers:** they come from the engine or the documented constants. The model never writes numbers.

## Pages and owners

All pages live in `planner/public/` and are served by `planner/server.js`. They use plain HTML, CSS and JS: no framework, no build step, Google Fonts allowed.

| File | Page | Owner |
| --- | --- | --- |
| `market.css`, `market.js`, `shell.html` | design system, shared chrome, page template | design agent |
| `index.html`, `schedule.js`, `schedule.css` | **Rides**: the schedule home | schedule agent |
| `ride.html`, `ride.js` | ride detail and its slots | schedule agent |
| `labs.html`, `labs.js`, `lab.html`, `lab.js`, `stays.css` | **Labs in orbit**: list and listing | stays agent |
| `request.html`, `request.js`, `flow.css` | **Request a ride**: describe the experiment, see matches, book | flow agent |
| `bookings.html`, `booking.html`, `booking.js` | **My bookings** and one booking's trip status | flow agent |
| `host.html`, `host.js` | **For providers**: capacity, requests, accept or decline | flow agent |
| `report.html` (former planner page), `app.js`, `styles.css` | full fit report, `report.html?plan=<id>` | nobody: link to it, don't restyle it |
| `trip.html` and friends | 3D trip view | integration agent only (back link) |
| `server.js` routes, `lib/market/**`, `test/market*.test.js`, the marketplace section of `DATA_SOURCES.md` | API | backend agent |

Create or edit only the files you own. Mock files go in `public/mock/market/<owner>-*.json`.

## Design system (taken from the Spaceflight Now launch schedule)

The reference screenshots are `/private/tmp/claude-501/s/966796298169/scratchpad/sfn/clean-0.png` and `clean-1.png`; look at them. Copy the layout, density, components and colour logic. Do not copy their logo, wordmark, photos, icons or text: the brand is Orbit Assay, and every value comes from our data.

**Page structure, top to bottom:**
1. Dark navy top bar (40 px): today's date in caps plus a live clock in the user's time zone on the left; links on the right (About, For providers, Sign in) as small caps.
2. White header: the Orbit Assay wordmark on the left (the orbit SVG mark from `report.html` plus "ORBIT ASSAY" in the display font, large, navy), the nav underneath, and on the right a navy **next ride** card ("NEXT RIDE WITH OPEN SLOTS", date and time, mission, site, then big DAYS HRS MIN SEC digits) with a rounded search field below it.
3. A 2 px accent rule under the header.
4. The thin demo banner.
5. Page body on a light grey background: a main column (about 720 px) plus a right sidebar (about 300 px), max width about 1180 px.
6. Navy footer.

**Tokens:**

| Token | Value |
| --- | --- |
| `--topbar` | `#07182e` |
| `--navy` | `#0b2342` |
| `--navy-2` | `#13325c` |
| `--ink` | `#131a24` |
| `--ink-2` | `#3b4656` |
| `--mute` | `#6b7686` |
| `--line` | `#dfe5ec` |
| `--bg` | `#edf1f5` |
| `--card` | `#ffffff` |
| `--accent` | `#b23a1e` (launch red: active nav underline, section rules, primary buttons) |
| `--ok` | `#1d7a4a` |
| `--warn` | `#a86a00` |
| `--bad` | `#b42318` |

- **Fonts:** body is "Figtree" (400/500/600/700). Display is "Michroma" for the wordmark, nav, tabs, section titles and date-block weekdays: always uppercase, letter-spacing 0.06–0.1em, 10–13 px except the wordmark. Numbers use `font-variant-numeric: tabular-nums`.
- **Shapes:** cards are white with a 10 px radius and a shadow of `0 1px 1px rgba(7,24,46,.04), 0 6px 18px rgba(7,24,46,.07)`. Pills and toggles use a 999 px radius. Focus rings are a 2 px navy outline. Tap targets are at least 40 px.

**Components (class names are fixed; page agents rely on them):**
- **Chrome:**
  - `.topbar`; `.site-header`, `.brand`, `.next-ride`, `.countdown` (`.cd-cell`, `.cd-num`, `.cd-lab`), `.site-search`; `.site-nav` (`a.is-active` gets the accent underline); `.accent-rule`; `.demo-banner`; `.site-footer`.
  - `.page` (grid) with `.main` and `.side`; `.intro`; `.legend`.
- **Controls:**
  - `.pill-select` (rounded filter pill with a label and an uppercase value plus a caret).
  - `.search-big` (full-width rounded search).
  - `.toggle` with `.toggle-btn` (`.is-active` = navy fill, white uppercase Michroma).
  - `.count-rule` ("12 OF 40 RIDES" with a hairline).
  - `.updated` (small caps "UPDATED ...") and `.refresh`.
- **Ride row:** `.ride-row` is a white card that is a link.
  - `.date-block` holds `.dow`, `.day` and `.mon`; a `.net` prefix shows "NET"; `.tbd` replaces the day with "TBD" plus the year.
  - `.ride-main` holds `.mission` (bold) and `.meta`, the line "Falcon 9 · SpaceX · SLC-40, Cape Canaveral SFS"; use a real flag emoji from the country code.
  - `.ride-tags` holds `.badge` items.
  - `.ride-slots` is the marketplace column: "4 lockers left" and "from $48k", or "No experiment slots" in grey.
  - `.ride-time` holds `.local` (big) and `.utc` (small); `.chev` is the ›.
- **General:**
  - `.badge`, with `.b-return`, `.b-cold`, `.b-iss`, `.b-orbit`, `.b-sub`, `.b-est` and `.b-live`.
  - `.section-title` (uppercase Michroma with the accent rule running to the right).
  - `.side-item` (thumbnail or icon, title, meta).
  - `.card`; `.kv` (key/value grid); `.table`.
  - `.btn` with `.btn-primary` (accent), `.btn-navy` and `.btn-ghost`; `.btn-sm`.
  - `.empty`, `.error`, `.skeleton`.
- **Responsive:** at 900 px the sidebar moves under the main column; at 640 px the ride time moves under the mission and the header card stacks.

**`market.js` exposes a global `OA`:**
- `OA.mountChrome({ active })`: `active` is one of `'rides' | 'labs' | 'request' | 'bookings' | 'host'`. It renders the top bar, header, nav, demo banner and footer into `<div id="oa-top"></div>` and `<div id="oa-foot"></div>`. It fills the next-ride card from `/api/rides?has_slots=1&limit=1` and runs its countdown. The header search goes to `index.html?q=`.
- `OA.api(path, { method, body })`: fetches JSON and throws `Error(message)` with the server's plain message.
- `OA.qs(name)`.
- `OA.fmt`:
  - `dateBlock(ride)` returns `{ dow, day, mon, year, net, tbd }`, using `net_precision` (when the date is known only to the month, show the month; when it is TBD, show TBD)
  - `localTime(iso)` gives "12:00 p.m. JST"
  - `utcTime(iso)` gives "03:00 UTC"
  - `date(iso)` gives "Feb 28, 2027"
  - `money(usd)` gives "$48k" or "$1.2M"
  - `moneyFull(usd)`
  - `flag(countryCode)`
  - `relDays(iso)` gives "in 12 days"
- `OA.countdown(el, iso)`.
- `OA.tzLabel()` gives "Japan Standard Time".
- `OA.esc(str)`: HTML escape. Use it for every API string.

`shell.html` is a minimal page that loads the fonts, `market.css`, `market.js` and calls `OA.mountChrome`. Page agents copy it.

## API (new routes; existing routes unchanged)

All prices are USD and carry `estimate: true`. Ids are strings.

`GET /api/rides?dest=iss|orbit|suborbital|all&returns=1&has_slots=1&q=&from=YYYY-MM-DD&to=YYYY-MM-DD&limit=N&all=1`

It returns bookable rides sorted by NET; `all=1` also includes launches without slots. The response:

```json
{ "updated_at": "...", "total": 23, "sources": [ { "id": "ll2", "name": "Launch Library 2", "url": "...", "fetched_at": "...", "sample": false } ],
  "rides": [ {
    "id": "ll2-uuid", "mission": "Dragon CRS-2 SpX-36", "mission_type": "Resupply",
    "provider": { "name": "SpaceX", "country": "US" }, "vehicle": "Falcon 9",
    "pad": { "name": "SLC-40", "site": "Cape Canaveral SFS", "city": "Cape Canaveral, Florida", "country": "US", "lat": 28.56, "lon": -80.58 },
    "net": "2027-02-14T15:20:00Z", "window_start": "...", "window_end": "...", "net_precision": "Hour|Day|Month|Quarter|Half|Year|TBD|null",
    "status": { "abbrev": "Go", "name": "Go for Launch" },
    "destination": { "kind": "iss|orbit|suborbital", "label": "International Space Station", "orbit": "ISS" },
    "returns": true, "return_note": "Dragon splashes down off California about 30 days later",
    "bookable": true,
    "units": [ { "type": "locker", "label": "Middeck locker", "capacity": 12, "available": 4, "price_usd": 96000,
                 "price_basis": "about 4.8 kg at the catalog upmass rate, estimate", "handover_days_before": 30,
                 "conditions": "ambient 18–27 °C, 28 V power available", "estimate": true } ],
    "from_price_usd": 18000, "slots_left": 9, "tags": ["returns", "iss", "cold"],
    "weather": null,
    "units_source": "illustrative"
  } ] }
```

`weather`, when the NET is within 16 days, is `{ "go_probability": 0.8, "worst_factor": "gusts", "mode": "forecast" }` from the existing weather code (one request per pad, cached). Otherwise it is `null`.

`GET /api/rides/:id` returns `{ "ride": Ride, "weather": LaunchWeather|null, "space_weather": { "kp_expected": 2.3, "risk": "low", "mode": "...", "note": "..." }, "stays": [LabSummary], "trajectory": { "inclination_deg": 51.6, "altitude_km": 418 }, "similar": [RideSummary] }`. The detail page computes `weather` with forecast or climatology like the engine and the existing caches. It must never call Launch Library 2 again; it reuses the 6 h cache.

`GET /api/labs?kind=` returns `{ "labs": [Lab] }`. `GET /api/labs/:id` returns `{ "lab": Lab, "rides": [RideSummary] }`, where `rides` are the next rides that reach it. A Lab:

```json
{ "id": "kibo", "name": "Kibo", "subtitle": "JAXA Japanese Experiment Module", "kind": "iss-module|iss-facility|free-flyer|suborbital|sounding-rocket|parabolic|drop-tower",
  "host": { "name": "JAXA and partners", "kind": "agency" }, "location": "ISS, Japanese segment",
  "summary": "...", "pressurized": true,
  "specs": { "microgravity_g": "1e-6 to 1e-4", "max_duration": "weeks to months", "temperature_c": [18, 27], "power": "...", "data": "...", "crew_time": "...", "vacuum_exposure": false, "unit": "locker" },
  "facilities": [ { "name": "Life Sciences Glovebox", "what": "..." } ],
  "amenities": ["Glovebox", "Crew time", "Cold stowage", "Return on Dragon"],
  "house_rules": ["Hazard level must pass the payload safety review", "..."],
  "flown_here": [ { "name": "...", "year": 2018, "note": "..." } ],
  "price": { "usd": 120000, "unit": "per locker, 30 days", "basis": "...", "estimate": true },
  "reached_by": ["iss"], "next_ride": RideSummary|null, "image": "svg-icon-key" }
```

Required listings:
- **ISS:** destiny, columbus, kibo (pressurized module), kibo-ef (exposed facility), iss-national-lab (a designation managed by CASIS: show it as the US-segment access route, not a module), msg (Microgravity Science Glovebox, Destiny), lsg (Life Sciences Glovebox, Kibo), cold-atom-lab, bartolomeo (Columbus external platform).
- **Other:** free-flyer (return capsule on an SSO rideshare, landing in Utah or South Australia), suborbital (New Shepard-class capsule), sounding-rocket (Esrange), parabolic (Bordeaux), drop-tower (ZARM Bremen).

Use the engine's platform constants for durations, g levels and costs where they exist.

**Matching** reuses the planning engine. The request page POSTs `/api/plan` (PlanRequest from `CONTRACT.md`) and polls `/api/plan/:id`, so the steps double as "finding your ride". Then it calls:

`GET /api/plan/:id/matches` returns `{ "plan_id", "warnings": [...], "matches": [Match] }`:

```json
{ "option_id": "opt_1", "rank": 1, "headline": "...", "fit": { "passed": 12, "total": 14, "failed": ["budget"], "warn": ["radiation"] },
  "ride": RideSummary|null, "on_demand": false,
  "stay": LabSummary, "return": { "kind": "splashdown|land|none|same-site", "place": "Pacific off California", "lat": 32.9, "lon": -119.5 },
  "eta": { "handover": "2027-01-15", "launch": "2027-02-14", "stay_start": "2027-02-16", "stay_end": "2027-03-16", "back_in_lab": "2027-03-19" },
  "units": { "type": "locker", "count": 1 },
  "fare": { "ride_usd": 96000, "stay_usd": 120000, "return_usd": 64000, "fee_usd": 33600, "total_usd": 313600, "low_usd": 220000, "high_usd": 450000, "fee_rate": 0.12, "basis": "...", "estimate": true },
  "trip_url": "trip.html?plan=pl_x&option=opt_1", "report_url": "report.html?plan=pl_x" }
```

The platform fee is 12% of ride, stay and return. When an option is the engine's real Launch Library 2 match, `ride` is that launch; for cadence estimates, `ride` is null and `eta.launch` is labelled as an estimate.

**Bookings** are stored in `planner/data/cache/bookings/<id>.json`, which git ignores:
- `POST /api/bookings` `{ "plan_id", "option_id", "lab": { "name", "contact" } }` returns 201 with Booking. It returns 400 with a plain message for an unknown plan or option.
- `GET /api/bookings` returns `{ "bookings": [Booking] }`, newest first.
- `GET /api/bookings/:id` returns Booking.
- `POST /api/bookings/:id/action` `{ "action": "accept|decline|cancel|advance|reset" }` returns Booking. `accept` and `decline` come from the host; `advance` and `reset` are demo controls that move the status along the milestones.

A Booking:

```json
{ "id": "bk_ab12cd", "created_at": "...", "status": "requested|confirmed|declined|cancelled|handover|launched|in_orbit|returning|delivered", "status_label": "Waiting for the provider",
  "lab": { "name": "...", "contact": "..." }, "experiment": { "title": "...", "material": "..." },
  "plan_id": "...", "option_id": "...", "match": Match,
  "host": { "name": "SpaceX", "kind": "launch provider" },
  "milestones": [ { "id": "requested", "label": "Request sent", "date": "...", "state": "done|current|next" },
                  { "id": "confirmed", "label": "Provider confirmed" }, { "id": "handover", "label": "Sample handed over at Cape Canaveral" },
                  { "id": "launched", "label": "Liftoff" }, { "id": "in_orbit", "label": "Running in Kibo" }, { "id": "returning", "label": "Splashdown" },
                  { "id": "delivered", "label": "Sample back in your lab" } ],
  "policy": "Free rebooking onto the next ride if the launch slips more than 7 days. Payment: 20% at booking, 60% at handover, 20% at delivery.",
  "trip_url": "...", "report_url": "..." }
```

`GET /api/host?provider=<name>` returns `{ "providers": ["SpaceX", "Rocket Lab", ...], "provider": "SpaceX", "rides": [RideSummary + { "fill": 0.66, "booked_units": 8 }], "requests": [Booking], "earnings_usd": 0 }`. Providers come from the rides.

**Which launches are rides, and their units:**

| Destination | Launches | Returns | Units and handover |
| --- | --- | --- | --- |
| ISS | orbit `ISS`, or names with CRS, Dragon, Cygnus, NG-, Dream Chaser, HTV, Crew-, Axiom. Exclude Progress and Soyuz: no commercial slots in this demo | Dragon: splashdown off California. Dream Chaser: runway at Kennedy. Crew Dragon: limited return mass. Cygnus and HTV-X: no return | middeck locker (about 57 L, up to about 25 kg), powered locker, cold stowage at +4 °C and −80 °C, and a 1U box (10 cm cube); L−30 days, cold late load L−2 days |
| Orbit | Transporter and Bandwagon rideshares, mission type Dedicated Rideshare | return-capsule slots through a free-flyer operator | capsule slot (kg), deploy-only slot (no return); L−60 days |
| Suborbital | New Shepard | same site, minutes after launch | payload locker; L−7 days |
| Everything else (Starlink, national security, crew-only) | | | `bookable: false`, shown only with `all=1` |

Capacity and availability are deterministic from a hash of the ride id, so they stay the same across reloads, and are labelled illustrative. Prices come from the engine's catalog constants per kg or per unit, with `price_basis`.

## Demo path (the 90-second video)

1. `/`: the rides schedule with real launches, slots and the next-ride countdown.
2. `lab.html?id=kibo`: a listing, then Request this lab.
3. `request.html?demo=1&lab=kibo` fills the example, runs matching (step progress), and shows ranked matches with fare, ETA and fit; then Book.
4. `host.html`: the provider sees the request and accepts.
5. `booking.html?id=...`: the timeline is confirmed; the demo advance control moves it to liftoff; Watch your ride opens `trip.html?plan=..&option=..&back=booking.html?id=..`.

## Checks

- Tests: `cd planner && OA_OFFLINE=1 node --test test/` stays green.
- Run the server offline: `OA_OFFLINE=1 PORT=<free> node server.js`.
- Screenshots: `node tools/shot.js "http://127.0.0.1:<port>/<page>" out.png --wait "<expr>"` at 1440 wide and at 560 wide. Look at them and fix what looks wrong. Console errors must be empty.
- Stop every server you start by its PID. Never broad `pkill`. Don't commit: the lead commits.
