# Orbit Assay Planner: build contract

Everyone building this project works from this file. If you must deviate, keep the JSON shapes backward compatible and say so in your final report.

## Product in one paragraph
A materials lab fills in a form: experiment context, materials and what the experiment needs. The backend gathers **real** environment data and computes candidate flight options deterministically: launch site, launch window or slot, platform, orbit, launch weather, space weather, orbital environment, loads, durability and cost. An OpenAI model then (a) turns the free text into a structured spec with explicit assumptions and (b) explains and ranks the computed options in plain language. The model never invents the numbers; the engine computes them. The lab picks an option and watches a 3D render of the trip: zoom from space to the launch city and rocket, liftoff, then a minimal view that zooms out to the full trajectory.

## Layout and ownership
```
~/orbit-assay-planner/
  server.js                 backend agent   zero-dependency Node 24 HTTP server (static + JSON API)
  lib/env.js                backend agent   tiny .env loader (OPENAI_API_KEY, OPENAI_MODEL, PORT, OA_OFFLINE)
  lib/cache.js              backend agent   memory + disk cache in data/cache (TTL)
  lib/sources/weather.js    backend agent   Open-Meteo forecast + archive climatology
  lib/sources/spaceweather.js backend agent NOAA SWPC feeds
  lib/sources/launches.js   backend agent   Launch Library 2 upcoming launches
  lib/sources/tle.js        backend agent   CelesTrak GP JSON (ISS orbit)
  lib/catalog.js            backend agent   launch sites, recovery zones, platforms (real coordinates; cited estimates)
  lib/physics.js            backend agent   orbit, density, drag, lifetime, eclipse, dose, loads, sun position
  lib/engine.js             backend agent   candidates, checks, durability, cost, scoring, timeline
  lib/ai.js                 backend agent   OpenAI structured outputs + deterministic fallback
  lib/plan.js               backend agent   orchestrates one plan run, step progress, plan store
  test/*.test.js            backend agent   node --test
  DATA_SOURCES.md           backend agent   how every number is obtained (the user asked for this file)
  README.md, .env.example, .gitignore   backend agent
  public/index.html, public/app.js, public/styles.css      planner-ui agent
  public/trip.html, public/trip.js, public/trip.css, public/models.js   trip agent
  public/vendor/three.min.js (r149, global THREE), public/assets/textures.js (window.OA_TEX data URIs: day, night, spec, clouds)   already present, do not edit
  samples/*                 real API responses saved 2026-12-05 14:52 JST, read-only, used for tests and OA_OFFLINE=1
```
Do not add npm dependencies. Node 24 has global `fetch`, `node:test`, `node:http`, `node:fs`, `node:crypto`.

## Run
`node server.js` serves `public/` and the API on `http://localhost:8787` (`PORT` overrides). It reads `.env` in the project root if present. Without `OPENAI_API_KEY` everything still works: AI text falls back to deterministic templates and `ai.enabled=false`. With `OA_OFFLINE=1`, or when a live fetch fails, the matching file in `samples/` is used and flagged as sample data in `sources[]` and `warnings[]`. The key must never reach the browser. `.env` and `data/cache/` are git-ignored, because the repo will be public.

## API
All JSON. Errors: `{ "error": "plain sentence" }` with 4xx/5xx.

- `GET /api/health` → `{ ok: true, ai: boolean, model: string|null, offline: boolean }`
- `GET /api/conditions/now` → `SpaceWeatherNow` (below)
- `GET /api/catalog` → `{ sites: Site[], zones: Zone[], platforms: Platform[] }`
- `POST /api/plan` with body `PlanRequest` → `202 { plan_id }`. Validates the request (400 with a plain message if invalid) and starts the run in the background.
- `GET /api/plan/:id` → `{ plan_id, status: "running"|"done"|"error", steps: Step[], result: PlanResult|null, error: string|null }`. The UI polls this every ~700 ms.
- Plans are kept in memory and written to `data/cache/plans/<id>.json`, so `trip.html` can reload them.

`Step = { id, label, status: "pending"|"running"|"done"|"skipped"|"error", detail: string|null }`, in this order:
`parse` Reading your experiment · `space-weather` Reading space weather (NOAA SWPC) · `launches` Matching upcoming launches (Launch Library 2) · `weather` Checking launch weather at candidate sites (Open-Meteo) · `physics` Computing orbit, dose, loads and lifetime · `rank` Scoring compatibility, durability and cost · `explain` Writing the decision package

### PlanRequest (what the form sends; the UI may leave any non-required field empty/null)
```json
{
  "experiment": { "title": "string, required", "context": "string, required: goal, hypothesis, background", "process": "string: e.g. directional solidification", "measurement": "string: the result that would justify more work" },
  "materials":  { "description": "string, required: materials used", "mass_g": 250, "volume_cm3": 120, "dimensions_mm": "40 x 40 x 80", "hazard": "none|encapsulated|hazardous", "temp_min_c": -20, "temp_max_c": 40, "radiation_limit_mgy": 50, "max_g_load": 15 },
  "needs":      { "microgravity_min_s": 600, "max_residual_g": 0.0001, "return_required": true, "max_time_to_lab_h": 72, "vibration_limit_grms": 8, "power_w": 10, "budget_usd": 150000, "earliest_date": "2027-01-15", "deadline_date": "2027-06-30", "preferred_region": "any|north-america|europe|asia-pacific", "notes": "string" }
}
```

### PlanResult
```json
{
  "plan_id": "pl_xxxxxxxx", "created_at": "ISO",
  "input": {}, "spec": {}, "space_weather_now": {},
  "options": [], "rejected": [ { "platform_id": "", "platform_name": "", "reason": "" } ],
  "recommendation": { "option_id": "opt_1", "summary": "plain text, 2-3 sentences" },
  "ai": { "enabled": true, "model": "string|null", "error": "string|null" },
  "sources": [ { "id": "", "name": "", "url": "", "fetched_at": "ISO", "sample": false, "note": "" } ],
  "warnings": [ "string" ]
}
```

### ExperimentSpec (`spec`)
```json
{
  "title": "", "process": "", "material_class": "metal-alloy|semiconductor-crystal|protein-crystal|polymer|glass-optical|fluid-foam|biological|other",
  "sample": { "mass_g": 0, "volume_cm3": 0, "dimensions_mm": "", "hazard": "none|encapsulated|hazardous", "temp_min_c": 0, "temp_max_c": 0, "radiation_limit_mgy": 0, "max_g_load": 0, "max_time_to_lab_h": 0, "vibration_limit_grms": 0 },
  "needs": { "microgravity_min_s": 0, "max_residual_g": 0, "return_required": true, "power_w": 0 },
  "schedule": { "earliest_date": "YYYY-MM-DD", "deadline_date": "YYYY-MM-DD" },
  "budget_usd": 0, "preferred_region": "any", "measurement": "",
  "duration_rationale": "why this much microgravity, in one sentence",
  "assumptions": [ "each value the AI or the fallback filled in that the user did not give, stated plainly" ]
}
```
User-provided values are authoritative. The AI only fills gaps and must list every filled value in `assumptions`.

### SpaceWeatherNow (`space_weather_now`, also `GET /api/conditions/now`)
```json
{
  "fetched_at": "ISO", "sample": false,
  "kp_now": 3.33, "kp_max_24h": 4.67, "kp_forecast": [ { "time_tag": "ISO", "kp": 3.0, "observed": "predicted" } ],
  "solar_wind_kms": 476, "bz_nt": -3, "bt_nt": 6,
  "proton_10mev_pfu": 0.3, "xray_flux_wm2": 1.2e-6, "xray_class": "C1.2",
  "f107_now": 124, "f107_90d_mean": 109,
  "scales": { "R": 0, "S": 0, "G": 0 },
  "outlook27": [ { "date": "YYYY-MM-DD", "f107": 110, "ap": 5, "kp_max": 2 } ],
  "sources": [ "source ids" ]
}
```

### Option (each entry of `options`, sorted by rank; 3 to 6 entries)
```json
{
  "id": "opt_1", "rank": 1, "score": 0.82,
  "platform": { "id": "orbital-return", "name": "Free-flyer with return capsule", "kind": "orbital-return|iss|suborbital|sounding-rocket|parabolic-flight|drop-tower|orbital-no-return", "providers": [ "example providers, public names only" ] },
  "launch": { "site_id": "vsfb-slc4e", "site_name": "Space Launch Complex 4E, Vandenberg", "city": "Lompoc, California", "country": "US", "lat": 34.632, "lon": -120.611, "vehicle": "Falcon 9", "mission": "Transporter 19 (Dedicated SSO Rideshare)|null", "window_start": "ISO", "window_end": "ISO|null", "date_source": "launch-library-2|cadence-estimate|on-demand", "net_precision": "string|null" },
  "landing": { "name": "Utah Test and Training Range", "lat": 40.5, "lon": -113.3, "kind": "land|ocean|airfield|same-site" },
  "profile": { "kind": "orbit|suborbital|parabolic|drop", "altitude_km": 520, "inclination_deg": 97.5, "period_min": 95.1, "microgravity_s": 1209600, "residual_g": 1e-6, "mission_duration_s": 1296000, "time_to_lab_h": 48 },
  "timeline": [ { "t_s": -3600, "phase": "integration", "label": "Cartridge sealed" }, { "t_s": 0, "phase": "liftoff", "label": "Liftoff" } ],
  "conditions": {
    "launch_weather": { "mode": "forecast|climatology|not-applicable", "go_probability": 0.78, "worst_factor": "wind gusts|null", "values": { "wind_gust_kt": 18, "wind_speed_kt": 11, "upper_wind_kt": 74, "cape_jkg": 120, "precip_prob_pct": 10, "cloud_low_pct": 20, "temp_c": 19 }, "window_hours": 6, "fetched_at": "ISO", "source_id": "open-meteo-forecast" },
    "space_weather": { "mode": "kp-forecast|27-day-outlook|solar-cycle-forecast|not-applicable", "kp_expected": 3, "ap_expected": 12, "f107": 140, "risk": "low|moderate|high", "note": "" },
    "orbital_env": { "density_kg_m3": 6e-13, "drag_residual_g": 2e-8, "eclipse_fraction": 0.35, "sunlit_min_per_orbit": 62, "thermal_min_c": -60, "thermal_max_c": 85, "dose_mgy_per_day": 0.45, "saa_crossings_per_day": 5, "orbits_per_day": 15.1 }
  },
  "metrics": { "dose_total_mgy": 6.3, "peak_launch_g": 6, "peak_reentry_g": 12, "vibration_grms": 7, "orbital_lifetime_days": 2100, "thermal_cycles": 211 },
  "checks": [ { "id": "duration", "label": "Microgravity duration", "status": "pass|warn|fail", "value": "14 d", "limit": "≥ 10 min", "detail": "plain sentence" } ],
  "compatibility": { "score": 0.9, "summary": "plain sentence" },
  "durability": { "score": 0.8, "summary": "plain sentence", "items": [ { "label": "Total dose", "value": "6.3 mGy", "limit": "50 mGy", "status": "pass" } ] },
  "cost": { "estimate_usd": 450000, "low_usd": 300000, "high_usd": 900000, "basis": "plain sentence naming the public price point or that it is an estimate", "per_microgravity_minute_usd": 0.37 },
  "ai": { "headline": "", "why": "", "risks": [ "" ], "verify": [ "" ] }
}
```
`orbital_env` is `null` for non-orbital profiles. Check ids (all present on every option; status `pass` when not applicable, with detail saying so): `duration`, `quality`, `return`, `time_to_lab`, `mass_volume`, `hazard`, `temperature`, `radiation`, `loads`, `vibration`, `schedule`, `budget`, `launch_weather`, `space_weather`. Any `fail` on `duration`, `return`, `mass_volume`, `hazard`, `schedule` moves the platform to `rejected` unless no option would remain. Then the best of the rejected are shown with their failures visible.

## Honesty rules
- Every number in the UI is either user input, fetched data (with source and fetch time), or computed by `lib/physics.js`/`lib/engine.js` from them. Cost figures and platform constants are labelled estimates in `cost.basis`, in `DATA_SOURCES.md` and in the UI.
- Real launches come only from Launch Library 2 (`date_source: "launch-library-2"`). When none fit the dates, a cadence estimate is marked as such.
- Sample (offline) data is always flagged.
- No logos or branding of real companies. Public provider names may appear as text.

## Design tokens (match the landing page in ~/orbit-assay-landing)
Fonts: Instrument Serif (display headings) and Instrument Sans (everything else), from Google Fonts; numbers use `font-variant-numeric: tabular-nums`. Colors: `--void #03050b`, `--ink #eef0f3`, `--ink-2 #d3d8df`, `--mute #959cab`, `--rule rgba(238,240,243,.14)`, `--flight #a4b8ff` (flight, primary actions), `--ground #d6b47c` (ground control, landing), `--heat #ff8a52` (thermal peaks, failures). Panels: `rgba(6,9,18,.6)`, 1px rule border, 12px radius, light backdrop blur; buttons 8px radius. Avoid: all-caps eyebrow labels, middle-dot meta strings, arrows appended to button text, generic SaaS card grids with identical shadows. Copy in sentence case, plain, from the user's side. Accessible: labels on every input, visible focus, keyboard reachable, `prefers-reduced-motion` respected, responsive to 375px.

## Trip render contract
`public/trip.html?plan=<plan_id>&option=<option_id>` fetches `/api/plan/<plan_id>` and renders that option. `trip.html?demo=1` (and `&kind=suborbital|parabolic|drop` for other profiles) renders a built-in sample option, with no server needed, for screenshots. It needs from the option: `launch.lat/lon/city/site_name/vehicle/window_start`, `landing.lat/lon/name/kind`, `profile.*`, `timeline[]`, `conditions.*`, `metrics.*`, `platform.kind`.

## Verification commands
- Backend: `node --test test/` and `OA_OFFLINE=1 node server.js` then `curl -s localhost:8787/api/health`.
- Screenshots, headless only (never open a visible browser): `"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new --user-data-dir=<scratch dir> --use-angle=swiftshader --enable-unsafe-swiftshader --ignore-gpu-blocklist --hide-scrollbars --window-size=1440,900 --virtual-time-budget=8000 --screenshot=<file.png> "<url>"`. Headless Chrome windows cannot be narrower than about 500px, so test small screens at 560px width. View PNGs with the Read tool (downscale with `sips -Z 1100` first).
- Never run broad `pkill`; stop only processes you started, by exact PID.
