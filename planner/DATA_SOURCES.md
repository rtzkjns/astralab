# How every number is obtained

This page explains where each value in a flight plan comes from: launch weather, space weather, the launch schedule, sites and recovery zones, the orbital environment, radiation, loads and vibration, costs, and what the AI does. Every number in a plan is one of three things:

1. **Your input** from the form.
2. **Fetched data**, with the source and fetch time listed in `sources[]` of the result.
3. **Computed** by `lib/physics.js` or `lib/engine.js` from 1 and 2, using the formulas and thresholds below.

Values marked *estimate* come from public descriptions of platforms, not from a provider quote. Costs are always estimates.

## Fetching, caching and fallbacks

Every request has a 12 s timeout and the User-Agent `orbit-assay-planner (hackathon demo)`. Each fetch leaves a source record `{id, name, url, fetched_at, sample, note}` in the plan.

The order is: fresh disk cache, then a live fetch (one retry after 1.5 s on HTTP 429 or 502-504), then the last cached live copy (flagged in the note), then the saved sample in `samples/` (flagged `sample: true` and repeated in `warnings[]`). With `OA_OFFLINE=1` the samples are used directly. Samples were saved on 2026-12-05 at 14:52 JST. The weather samples were recorded for Cape Canaveral, so offline runs use them as a stand-in for every site, and the note says so.

| Source | Cache |
| --- | --- |
| Open-Meteo forecast | 30 min per site |
| Open-Meteo archive | 7 days per site, month and year |
| NOAA SWPC real-time feeds | 10 min |
| NOAA 27-day outlook and solar-cycle forecast | 6 h |
| Launch Library 2 | 6 h on disk; at most one call per run (anonymous limit is about 15 per hour) |
| CelesTrak ISS elements | 2 h |

## Launch weather (Open-Meteo)

**Source.** Open-Meteo, a free weather API with no key, built on national weather service models (ECMWF, NOAA GFS, DWD ICON and others). https://open-meteo.com

**Forecast endpoint** (windows within 15 days):
`https://api.open-meteo.com/v1/forecast?latitude=..&longitude=..&hourly=temperature_2m,relative_humidity_2m,precipitation_probability,precipitation,cloud_cover,cloud_cover_low,visibility,surface_pressure,wind_speed_10m,wind_direction_10m,wind_gusts_10m,cape,lifted_index,freezing_level_height,wind_speed_250hPa,wind_direction_250hPa&wind_speed_unit=kn&forecast_days=16&timezone=UTC`

We read the hours within 3 hours either side of the window (7 hourly values) and test each hour against the criteria below. **Go probability = the share of those hours that pass.** The values shown are the worst case in the window: highest gust, highest 250 hPa wind, highest CAPE, highest precipitation probability, highest low cloud, and the mean surface wind and temperature. `worst_factor` is the criterion that failed most often.

**Archive endpoint** (windows more than 15 days out: climatology):
`https://archive-api.open-meteo.com/v1/archive?latitude=..&longitude=..&start_date=YYYY-MM-01&end_date=YYYY-MM-DD&daily=wind_speed_10m_max,wind_gusts_10m_max,precipitation_sum,precipitation_hours,cloud_cover_mean,temperature_2m_max,temperature_2m_min&wind_speed_unit=kn&timezone=UTC`

The archive is the ERA5 reanalysis. We request the window's calendar month for each of the last 5 complete years (2021 to 2025 today), one small request per year. Open-Meteo weighs requests by days times variables, so one multi-year request would quickly hit its per-minute limit. **Go probability = the share of those historical days that pass** the daily versions of the same criteria. The values shown are medians.

**Heuristic launch commit criteria.** These are simplified from published range rules, such as the US Eastern Range lightning launch commit criteria and typical vehicle wind limits. They are a screening heuristic, not a provider's real criteria.

| Vehicle class | Hour fails when (forecast) | Day fails when (climatology) |
| --- | --- | --- |
| Orbital and suborbital rockets (ISS cargo, rideshares, New Shepard) | gust > 30 kt; 250 hPa wind ≥ 100 kt; thunderstorm risk; rain ≥ 2.5 mm/h; low cloud ≥ 90 % | max gust > 30 kt; rain ≥ 10 mm; rain on more than 6 h; mean cloud ≥ 85 % |
| Unguided sounding rockets | gust > 20 kt; 250 hPa wind ≥ 100 kt; thunderstorm risk; rain ≥ 2.5 mm/h | max gust > 20 kt; rain ≥ 10 mm; rain on more than 6 h |
| Parabolic-flight aircraft | gust > 35 kt; visibility < 5 km; thunderstorm risk; rain ≥ 7.5 mm/h | max gust > 35 kt; rain ≥ 10 mm; rain on more than 6 h |
| Drop tower | not applicable (indoor) | not applicable |

**Thunderstorm risk** means CAPE ≥ 1000 J/kg and lifted index ≤ -2, together with precipitation probability ≥ 30 % or precipitation ≥ 1 mm/h. CAPE alone is not enough: the atmosphere can be unstable without showers.

**How it feeds the plan.** The `launch_weather` check passes at ≥ 70 % go, warns at 40-70 % and fails below 40 %. Go probability is also 10 % of the score.

**Limitations.** Daily archive data has no CAPE or upper-level wind, so climatology uses daily gusts, rain and cloud as proxies. Daily maximum gusts are stricter than a launch window of a few hours. Model grid cells are around 10 km, so coastal pads are smoothed. The criteria are estimates.

## Space weather (NOAA SWPC)

**Source.** NOAA Space Weather Prediction Center, no key. Base URL `https://services.swpc.noaa.gov/`.

| Feed | Endpoint | Fields used |
| --- | --- | --- |
| Observed Kp | `products/noaa-planetary-k-index.json` | objects `{time_tag, Kp}`: `kp_now` is the last value, `kp_max_24h` the highest in the last 24 h |
| Kp forecast | `products/noaa-planetary-k-index-forecast.json` | objects `{time_tag, kp, observed, noaa_scale}`: entries that are not `observed` form `kp_forecast` |
| NOAA scales | `products/noaa-scales.json` | current `R`, `S`, `G` levels |
| Solar wind speed | `products/summary/solar-wind-speed.json` | `proton_speed` (km/s) |
| Interplanetary magnetic field | `products/summary/solar-wind-mag-field.json` | `bt`, `bz_gsm` (nT) |
| 10.7 cm flux | `products/summary/10cm-flux.json` | `flux` (sfu) as `f107_now` |
| F10.7 history | `json/f107_cm_flux.json` | first `ninety_day_mean` as `f107_90d_mean` |
| GOES protons | `json/goes/primary/integral-protons-1-day.json` | latest `flux` for `energy: ">=10 MeV"` (pfu) |
| GOES X-rays | `json/goes/primary/xrays-1-day.json` | latest `flux` for `energy: "0.1-0.8nm"` (W/m²); class letter A < 1e-7 ≤ B < 1e-6 ≤ C < 1e-5 ≤ M < 1e-4 ≤ X, number = flux / class base |
| 27-day outlook | `text/27-day-outlook.txt` | each row: date, 10.7 cm flux, planetary A index, largest Kp |
| Solar cycle forecast | `json/solar-cycle/predicted-solar-cycle.json` | monthly `predicted_f10.7` with low and high bounds |

The old `products/solar-wind/plasma-1-day.json` and `mag-1-day.json` now return 404 and are not used.

**Space weather at a launch date.** The method depends on how far away the date is:
- Within 3 days: the highest forecast 3-hour Kp for that UTC day (`kp-forecast`).
- Within 27 days: that day's row in the 27-day outlook, which gives F10.7, Ap and the largest Kp (`27-day-outlook`).
- Beyond 27 days: the predicted monthly F10.7 from the solar-cycle forecast. Storms cannot be forecast that far out, so Kp 2 / Ap 7 is used as a quiet-time assumption and labelled as one (`solar-cycle-forecast`).

Kp converts to Ap with the standard 3-hour equivalent amplitude table (Kp 3 = Ap 15, Kp 5 = Ap 48).

**Risk.** `high` at Kp ≥ 6, or when GOES ≥ 10 MeV protons are at or above 10 pfu (an S1 storm) for a launch in the next 2 days. `moderate` at Kp ≥ 4. Otherwise `low`. The `space_weather` check fails on high and warns on moderate. For drop towers and aircraft it is not applicable. A proton flux at or above 10 pfu also adds a warning to the plan.

**How it feeds physics.** F10.7 and Ap scale the thermospheric density (below), which changes drag, residual acceleration and orbital lifetime. F10.7 also scales the dose estimate. For near-term windows the F10.7 used is the mean of the window value and the 90-day mean, the usual daily-plus-average input for thermosphere models.

## Launch schedule (Launch Library 2)

**Source.** The Space Devs, Launch Library 2: a community-maintained database of real launches. https://thespacedevs.com
**Endpoint.** `https://ll.thespacedevs.com/2.2.0/launch/upcoming/?limit=100&mode=normal`
**Fields.** `pad.latitude`, `pad.longitude`, `net`, `window_start`, `window_end`, `net_precision`, `mission.name`, `mission.type`, `mission.orbit.abbrev`, `rocket.configuration.name`, `status.abbrev`.

**Matching to platforms:**
- ISS: mission orbit `ISS`, or a mission name with CRS, Cygnus, NG-, Dragon, Crew-, Axiom, Starliner, HTV or Dream Chaser.
- Free-flyer with return: Transporter or Bandwagon rideshares, or mission type `Dedicated Rideshare`.
- Rideshare without return: the same rideshares plus orbital Electron launches. A secondary slot on an Electron launch is not confirmed.
- Suborbital: New Shepard.

A launch is used only if its pad is within 25 km of a catalog site for that platform (for the ISS, Tanegashima also counts, for HTV cargo flights). It must also fall between your earliest date and deadline. Launches that leave the platform's usual integration lead time come first (ISS 180 days, free-flyer and rideshare 120 days, New Shepard 90 days, sounding rocket 180 days). Up to 3 launches are kept per platform.

**When no listed launch fits.** The window becomes a **cadence estimate**, marked `date_source: "cadence-estimate"`: the first date you could be ready (your earliest date or today plus the lead time, whichever is later), plus half the platform's typical interval between flights. If that date would fall after your deadline while the ready date is still inside your dates, the window is placed on the deadline day instead. If even the ready date is after your deadline, the window stays after it and the schedule check fails. The intervals are estimates: ISS cargo about 90 days, free-flyer rideshares about 120 days, other rideshares about 90 days, New Shepard about 75 days, sounding rocket campaigns about 120 days. Drop tower and parabolic campaigns are `on-demand`: the first date after the lead time (21 and 90 days). Estimated windows carry a placeholder time of day (15:00 UTC for cadence estimates, 09:00 UTC for on-demand campaigns).

**Limitations.** Many launches are listed only to the month, quarter or year (`net_precision`). The day shown then is a placeholder, and the schedule check warns. A listed launch does not mean a slot for your payload is available.

## Sites and recovery zones

Pad coordinates come from Launch Library 2 pad records and public site descriptions (`lib/catalog.js`). Each site has a nearby city for the launch-city label in the trip render.

| Site | Lat, lon | City |
| --- | --- | --- |
| Cape Canaveral SLC-40 | 28.5619, -80.5774 | Cape Canaveral, Florida |
| Kennedy LC-39A | 28.6082, -80.6043 | Merritt Island, Florida |
| Vandenberg SLC-4E | 34.632, -120.611 | Lompoc, California |
| Wallops / Rocket Lab LC-2 | 37.8333, -75.4882 | Chincoteague, Virginia |
| Rocket Lab LC-1 Mahia | -39.2609, 177.8658 | Mahia, New Zealand |
| Guiana Space Centre ELA-4 | 5.2563, -52.7868 | Kourou, French Guiana |
| Satish Dhawan | 13.733, 80.235 | Sriharikota, India |
| Tanegashima Yoshinobu | 30.4009, 130.9756 | Tanegashima, Japan |
| Esrange | 67.8932, 21.1069 | Kiruna, Sweden |
| White Sands Missile Range | 32.417, -106.32 | Las Cruces, New Mexico |
| Blue Origin Launch Site One | 31.4229, -104.757 | Van Horn, Texas |
| Novespace, Bordeaux-Merignac | 44.8283, -0.7156 | Bordeaux, France |
| ZARM drop tower | 53.11, 8.858 | Bremen, Germany |

Recovery zones (approximate centres):
- Pacific off California, Dragon splashdown: 32.9, -119.5 (ocean).
- Utah Test and Training Range: 40.5, -113.3 (land).
- Koonibba Test Range, South Australia: -31.9, 133.4 (land).
- Esrange impact range north of the site.
- White Sands in-range recovery.
- New Shepard capsule landing near Launch Site One.
- The Bordeaux airfield.
- The drop tower's deceleration container.

## Orbital environment (lib/physics.js)

Constants: μ = 398600.4418 km³/s², Rₑ = 6378.137 km (WGS-84), g₀ = 9.80665 m/s².

- **Orbit.** For the ISS, the altitude comes from CelesTrak mean motion n (rev/day): a = (μ / n²)^(1/3), altitude = a - Rₑ. The inclination is read directly. Endpoint: `https://celestrak.org/NORAD/elements/gp.php?CATNR=25544&FORMAT=json`, fields `MEAN_MOTION`, `INCLINATION`, `EPOCH`. Free-flyers and rideshares use 525 km (estimate). Their inclination is sun-synchronous, cos i = -((Rₑ + h) / 12352.5 km)^3.5, which gives 97.5° at 525 km, when Launch Library 2 lists the orbit as SSO or polar, or for a Vandenberg launch with no orbit listed. Other rideshares use 45°, or the site latitude if that is higher (for example Bandwagon mid-inclination flights from Florida).
- **Period and speed.** T = 2π √(a³/μ), v = √(μ/a). At 400 km: 92.6 min, 7.67 km/s. Orbits per day = 1440 / T.
- **Thermospheric density.** We interpolate log-linearly between the base densities of Vallado, *Fundamentals of Astrodynamics and Applications*, 4th ed., Table 8-4: an exponential atmosphere built from CIRA-72 and US Standard Atmosphere 1976, for mean solar activity. For example, 3.725e-12 kg/m³ at 400 km and 6.967e-13 kg/m³ at 500 km. The table is then scaled for solar and geomagnetic activity. This scaling is our documented engineering estimate. It reproduces the published density spread between solar minimum (F10.7 ≈ 70) and maximum (≈ 230): about ×2-3 at 200 km, ×10 at 400 km and ×30 at 600 km.
  - ρ = ρ_table(h) × (F / 150)^n(h) × G
  - n(h) = clamp(0.5 + 0.0055 (h - 150), 0.3, 3.2)
  - G = clamp(1 + 0.012 (Ap - 7) × min(1.5, h/400), 0.8, 3)
- **Drag residual acceleration.** a = ½ ρ v² (C_d A / m), in g. The ballistic terms C_d A/m are estimates: ISS 0.009 m²/kg, return capsule free-flyer 0.0075, small rideshare satellite 0.02. The profile's `residual_g` is the larger of this and the platform's typical residual (crew activity, attitude control).
- **Orbital lifetime.** We integrate da/dt = -√(μ a) ρ(h) (C_d A/m) down to 120 km in 1-day steps, with sub-steps when decay is fast. Solar activity is held at the window's value. The result is capped at 25 years. The durability check asks for at least twice the mission length.
- **Eclipse.** For a circular orbit, the eclipse fraction is f = (1/π) acos( √(h² + 2Rₑh) / ((Rₑ + h) cos β) ) when |β| < asin(Rₑ/(Rₑ + h)), and 0 otherwise. We report the worst case (β = 0) and a typical value: β ≈ 25° for ISS-like orbits, 22° for SSO with a mid-morning node, 20° for low inclination. Sunlit minutes per orbit = T (1 - f). Thermal cycles = orbits per day × days when f > 0.
- **Exterior thermal bounds** (estimate, unprotected surfaces). The hot bound is a sun-facing plate with α = 0.6, ε = 0.8, plus albedo 0.3 and Earth infrared 237 W/m². The cold bound is an isothermal sphere in eclipse that sees only Earth infrared. The view factor is F = ½ (1 - √(1 - (Rₑ/(Rₑ+h))²)). Payload bays are thermally controlled, so the temperature check uses the platform's payload range instead (below).
- **SAA crossings** (estimate): about a third of daily orbits, or a quarter below 20° inclination.
- **Subsolar point.** The NOAA low-precision solar position (about 0.1°) at the launch time, given as `profile.subsolar_at_launch` so the render can light the Earth correctly.

## Radiation

The dose estimate in mGy/day is anchored on published ISS dosimetry (about 0.3-0.5 mGy/day absorbed dose near 400 km) and is labelled an estimate:

D = 0.35 × (h / 410 km)^2.8 × (0.7 + 0.3 × min(i, 90°) / 51.6°) × S × K

- The altitude term follows the steep rise of trapped protons in the South Atlantic Anomaly: dose roughly doubles from 350 to 450 km.
- The inclination term adds galactic cosmic rays at high latitude.
- S = clamp(1 + 0.25 (150 - F10.7) / 100, 0.85, 1.3), because galactic cosmic rays fall when the Sun is active.
- K is shielding relative to the ISS: ISS 1.0, return capsule 1.2, small rideshare satellite 1.5 (estimates).

Total dose = D × days in orbit. The radiation check passes up to half your limit, warns up to your limit, and fails above it. Suborbital flights get a negligible dose (0.35 mGy/day × twice the microgravity time). Parabolic flights get 0.01 mGy, drop towers 0. A GOES ≥ 10 MeV flux at or above 10 pfu adds a warning, because dose during a solar particle event can be many times higher. This model does not replace a mission-specific analysis with tools such as AP9/CREME96 and a shielding model.

## Loads, vibration, thermal range and time to lab

These are platform constants in `lib/catalog.js`, each with a `basis` string. All of them are estimates from public descriptions.

| Platform | Microgravity per run | Residual | Launch g | Re-entry or landing g | Vibration (grms) | Payload bay °C | Time to lab |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Drop tower (ZARM) | 9.3 s catapult (4.7 s drop) | 1e-6 | 30 (catapult) | 50 (deceleration) | 1 | 18 to 28 | 1 h |
| Parabolic flight (A310 Zero G) | 22 s × 31 parabolas | 1e-2 | 1.8 | 1.8 | 0.5 | 18 to 28 | 2 h |
| Sounding rocket (Esrange-class) | 6 min (up to 13 min on larger vehicles) | 1e-4 | 13 | 20 | 10 | 15 to 35 | 3 h |
| Suborbital (New Shepard) | 3 min | 1e-3 | 5.5 | 5.5 | 4 | 15 to 30 | 3 h |
| ISS | 33-day cargo stay | 1e-5 (1e-6 to 1e-4) | 4.5 | 5 | 6 (soft stowed) | 18 to 27 | 48 h after splashdown |
| Free-flyer with return capsule | 28 days | 3e-6 (1e-6 to 1e-5) | 6 | 12 (10-15) | 7.5 | 5 to 35 | 36 h |
| Rideshare without return | 180 days | 1e-5 | 6 | none | 9 (hard mounted) | -10 to 40 | no return |

Check thresholds:
- **Loads and vibration**: pass up to 80 % of your limit, warn up to the limit, fail above it.
- **Time to lab**: passes up to your limit, warns up to 1.5 times the limit, fails beyond that.
- **Temperature**: passes when the payload bay range sits inside your range, warns when it is up to 10 °C outside, fails beyond that.
- **Mass and volume**: compared with a typical experiment slot (estimates: ISS 20 kg / 50 000 cm³, free-flyer 10 kg / 15 000 cm³, rideshare 12 kg / 6 000 cm³, New Shepard 10 kg / 20 000 cm³, sounding rocket 50 kg / 60 000 cm³, aircraft and drop tower 150 kg).
- **Hazardous material**: always warns, because it needs a safety review and extra containment levels.

## Costs (all estimates)

Costs are rough bands for a small payload, not quotes.

**Flown mass** is estimated as 3 × the sample mass + 0.5 kg for the cartridge, containment and interface.

- **ISS.** Built from NASA's commercial ISS price list as widely reported (2021 update): about $20,000/kg upmass, about $40,000/kg downmass and about $130,000 per crew hour. To that we add an implementation partner fee of $50k-$250k and 0.5-3 crew hours (low, estimate, high). Verify current prices.
- **Free-flyer with return capsule.** No provider publishes a price list. The band is $150k / $400k / $1M for up to 2 kg, plus $60k per extra kg.
- **Rideshare without return.** SpaceX rideshare list pricing has been about $6,000-7,000 per kg to SSO (verify). With a small bus and integrator fees the band is $40k / $120k / $350k up to 6 kg, plus $7k per extra kg.
- **Sounding rocket.** $250k / $600k / $1.5M for one experiment module. Full campaigns cost several million and are usually agency funded.
- **New Shepard.** $25k / $100k / $300k, from a payload locker share up to a larger payload.
- **Parabolic flight.** $30k / $70k / $150k for an experiment share in one campaign.
- **Drop tower.** $4k / $12k / $30k for a campaign of about 10 catapult drops.

**Cost per microgravity minute** = estimate ÷ total microgravity minutes. The total counts all parabolas or drops in a campaign.

**Budget check.** Passes when the estimate fits your budget, warns when only the low end fits, fails otherwise.

## Checks, rejection and score

Each option carries 14 checks: `duration`, `quality`, `return`, `time_to_lab`, `mass_volume`, `hazard`, `temperature`, `radiation`, `loads`, `vibration`, `schedule`, `budget`, `launch_weather`, `space_weather`. A check that does not apply passes and says so.

- **Duration.** Compares continuous microgravity per run with your minimum. A sounding rocket warns when only a larger vehicle (up to 13 min) would reach it.
- **Quality.** Passes when the residual is at or below your limit, warns up to 10 times the limit.
- **Schedule.** Fails when the first realistic window is outside your dates. Warns for cadence estimates, for windows shorter than the integration lead time, and for launches known only to the month, quarter or year.

**Rejection.** A failure on `duration`, `return`, `mass_volume`, `hazard` or `schedule` rejects the candidate. A platform whose candidates all fail is listed in `rejected[]` with the reason. If fewer than three candidates remain, the best rejected ones are shown with their failures visible and `shown_despite_failures: true`.

**Compatibility** = mean check score (pass 1, warn 0.6, fail 0). **Durability** = mean of the dose, peak g, vibration, thermal range, time to lab and (for orbits) orbital lifetime margin items, scored the same way.

**Score** = 0.30 compatibility + 0.20 durability + 0.20 cost + 0.10 launch weather + 0.10 schedule + 0.10 space weather. Each part is defined like this:
- Cost: min(1, budget ÷ estimate), or 1 / (1 + estimate / $1M) without a budget.
- Launch weather: the go probability, or 1 when not applicable.
- Schedule: listed launch 1.0 (× 0.8 when known only to the month or coarser, × 0.8 when inside the lead time), on-demand 0.9, cadence estimate 0.55.
- Space weather: low 1, moderate 0.8, high 0.5.

0.03 is added when the site is in your preferred region, then the total is multiplied by 0.9 for every failed check. Up to 6 options are kept, at most 2 per platform.

## The AI's role (OpenAI)

The model never computes or invents numbers.

- **Parse.** `POST https://api.openai.com/v1/chat/completions` with `response_format: {type: "json_schema", json_schema: {strict: true}}` turns your text into an `ExperimentSpec`. Your values always win: the server overwrites anything the model changed. Every value the model filled in is listed in `assumptions`, together with a `duration_rationale` from the process physics.
- **Explain.** A second call gets the computed options and writes the summary and, for each option, a headline, why, risks and what to verify. It is told to use only numbers present in the JSON and to call estimates estimates.

The model is `OPENAI_MODEL` or `gpt-4.1-mini`. On model-not-found or an unsupported-parameter error the server retries once with `gpt-4o-mini`. It uses `max_completion_tokens` and no `temperature`, so GPT-5-family models also work. Timeout 45 s.

Without a key, or after an error, a rules-based parser and template text are used, and the result says `ai.enabled: false` or carries `ai.error`. The key stays on the server.

The rules-based parser infers the material class from keywords. It fills gaps with conservative defaults per class, for example a radiation limit of 1000 mGy for metal alloys and 10 mGy for biological samples, and lists each one as an assumption.

## Worked example (offline test run, `OA_OFFLINE=1`)

The request is Al-4.5Cu directional solidification:
- Sample: 250 g, 120 cm³, encapsulated, -20 to 40 °C.
- Limits: 50 mGy, 15 g, 8 grms, sample in the lab within 72 h.
- Needs: at least 600 s of microgravity at no more than 1e-4 g, with return.
- Budget and dates: $150,000, between 2027-01-15 and 2027-06-30.

**Rejected platforms:**
- Drop tower: 9.3 s per run.
- Parabolic flight: 22 s per run.
- New Shepard: 3 min.
- Rideshare without return: no sample back.

**Top option.** A free-flyer with a return capsule on **Transporter 19 (Dedicated SSO Rideshare)**, Falcon 9 from Vandenberg SLC-4E (Lompoc, California). Launch Library 2 lists it for 2027-02-28, precise only to the month. Landing is at the Utah Test and Training Range.

- **Orbit.** 525 km, i = 97.5° (sun-synchronous), T = 95.13 min, 15.14 orbits/day.
- **Space weather.** The window is beyond 27 days, so it uses the solar-cycle forecast: F10.7 120.8 for 2027-02, with Kp 2 / Ap 7 assumed.
- **Density.** 2.7e-13 kg/m³, so the drag residual is 6e-9 g. Residual acceleration is 3e-6 g (the platform value dominates).
- **Eclipse.** 0.365 at β 22° (0.375 worst case), 60.4 sunlit minutes per orbit, 424 thermal cycles.
- **Dose.** 1.10 mGy/day × 28 days = 30.8 mGy. That is more than half of 50 mGy, so the check warns.
- **Loads.** Launch 6 g, re-entry 12 g (≤ 15 g, pass). Vibration 7.5 grms is above 80 % of 8, so it warns.
- **Lifetime.** 6166 days, far more than twice the mission.
- **Launch weather.** Climatology from the Cape Canaveral sample used as a stand-in: 70 % of 113 historical days pass. The main constraint is persistent rain or storms.
- **Cost.** $400,000 estimate ($150k-$1M). Only the low end fits $150,000, so the budget check warns.
- **Score.** 0.749 ≈ 0.30 × 0.89 + 0.20 × 0.87 + 0.20 × 0.38 + 0.10 × 0.70 + 0.10 × 0.64 + 0.10 × 1.

**Next options.** The ISS on Axiom Space Mission 5 and on Crew-14 (score 0.694 each), both from Cape Canaveral:
- Orbit: 417.6 km and 51.63° from CelesTrak.
- Dose: 0.395 mGy/day, 13.0 mGy total.
- Cost: $370,000 estimate. That fails the budget, because even the low $190,000 is above it.

With live data the same request gives different launches as the schedule changes. On 2026-12-05 it found Bandwagon 6, Transporter 20, Dream Chaser CRS-2 Flight 1 and Dragon CRS-2 SpX-36.

## Marketplace

The marketplace (`lib/market/`, routes in `MARKET.md`) adds rides, stays (labs), matches and bookings on top of the engine. It reuses the engine's sources and constants and adds no new data source.

### How rides are chosen (`lib/market/rides.js`)

- Launches come from the same Launch Library 2 request as the engine (same URL, cache key `ll2-upcoming` and 6 h TTL), so the marketplace never adds a Launch Library call: the first request after the cache expires fetches once, and everything else reads the disk cache. With `OA_OFFLINE=1` the saved sample is used and flagged.
- Classification by name, orbit and mission type:
  - **ISS:** orbit `ISS`, or names with CRS, SpX-, Dragon, Cygnus, NG-, Dream Chaser, HTV, Crew-, Axiom (Ax-) or Starliner. Progress and Soyuz are excluded (no commercial slots in this demo).
  - **Orbit:** Transporter and Bandwagon rideshares, or mission type "Dedicated Rideshare".
  - **Suborbital:** New Shepard.
  - Everything else (Starlink, national security, other payloads) is `bookable: false` and only listed with `all=1`.
- Return: Cargo Dragon splashes down off California; Crew Dragon and Starliner return with limited mass; Dream Chaser lands on the Kennedy runway; Cygnus and HTV-X burn up (no return); rideshares return through a free-flyer capsule (Utah or South Australia); New Shepard lands on site.
- Near-term weather: rides with a NET within 16 days and day-or-better precision get a go probability from the engine's Open-Meteo forecast evaluation (same rocket criteria, ±3 h window), one cached request per pad. The ride detail uses the forecast within 15 days and the engine's 5-year climatology beyond, plus NOAA space weather at the NET (`spaceWeatherAt`) and the ISS orbit from CelesTrak.

### Units and capacity (illustrative)

| Destination | Units | Handover |
| --- | --- | --- |
| ISS | middeck locker (about 57 L, up to about 25 kg), powered locker, cold stowage +4 °C and −80 °C, 1U box (10 cm cube) | L−30 days; cold stowage late load L−2 days |
| Orbit rideshare | return-capsule slot (up to 2 kg), deploy-only slot (up to 6 kg, no return) | L−60 days |
| Suborbital | payload locker | L−7 days |

Capacity and availability are not published by anyone. They are generated from a SHA-256 hash of the launch id, so they are the same on every reload and every server, and they are labelled `units_source: "illustrative"`. Crew flights get fewer units than cargo flights. The main unit of each ride always has at least one slot left; about one secondary unit type in six is sold out.

### Prices, fare and fee (all estimates)

- Unit prices use the engine's catalog constants: about $20,000/kg upmass and $40,000/kg downmass and about $130,000 per crew hour (NASA commercial ISS pricing as widely reported), about $7,000/kg rideshare to SSO, and the catalog estimates for rideshare deployment ($120,000) and suborbital lockers ($100,000). Each unit carries a `price_basis` sentence, for example "about 5 kg at the catalog upmass rate".
- Stay prices: ISS listings are crew hours at $130,000/h plus an implementation partner fee ($100,000 inside, $250,000 for external platforms); gloveboxes assume 3 crew hours, modules 1.5, Cold Atom Lab and external platforms 0.5. Free-flyer, suborbital, sounding rocket, parabolic and drop tower listings use the catalog platform estimates.
- Match fare (`lib/market/matches.js`): ride + stay + return, plus a 12% platform fee on that sum. ISS: the ride is the ride's unit price (or the flown mass at the upmass rate for cadence estimates), the stay is the listing price and the return is the flown mass at the downmass rate. Free-flyer: the ride is the capsule slot on the rideshare and the stay is the engine's capsule estimate (landing included). Deploy-only and suborbital: the engine estimate is the ride. Sounding rocket, parabolic flight and drop tower: the engine's campaign estimate is the stay. The low and high values scale the total by the engine's own cost band for that option.

### Matching

A match is one engine option from `/api/plan`. When the engine matched a real Launch Library 2 launch, `ride` is that launch; for cadence estimates `ride` is null and `eta.launch_estimate` is true. The stay is the listing that fits the platform (ISS: by material class, or the lab the user asked for with `?lab=`). ETA dates come from the option timeline: handover from the ride's unit cutoff (or the timeline's integration step), then launch, experiment start and end, and sample back in the lab. Fit counts are the engine's 14 checks.

### Bookings

Bookings are stored as `data/cache/bookings/<id>.json` (git-ignored). The lab name and contact are stripped of tags and control characters and cut to 120 and 160 characters. Status moves along `requested → confirmed → handover → launched → in_orbit → returning → delivered`; `accept` and `decline` (host) only apply to a waiting request, `cancel` only before launch, `advance` and `reset` are demo controls. Milestone dates come from the match ETA: request date, confirmation date (actual, or two days after the request), handover, launch, stay start, stay end (return) and back in the lab. The payment and rebooking policy shown is illustrative.

### Real versus illustrative

- **Real, with source:** launches, providers as operators of those launches, pads and dates (Launch Library 2); launch weather (Open-Meteo); space weather (NOAA SWPC); ISS orbit (CelesTrak); facts about modules and facilities; "Flown here" entries (only well-documented past experiments).
- **Illustrative:** slots, capacity, availability, prices, fares, the platform fee, host acceptance, provider fill and earnings, and all bookings. Lab hosts are generic labels, and providers shown are not partners. There are no ratings or reviews.

## Scout

Scout is reverse marketing: it reads public research and launch data, finds labs that already need a flight, matches each one to a real upcoming ride, explains why and drafts an offer that a person approves. Code: `lib/scout/` (sources, classification, leads, providers, outreach state, routes) and `lib/clients/applications.js`. Spec: `SCOUT.md`.

### Sources and endpoints

| Source | Request | What Scout uses |
| --- | --- | --- |
| OpenAlex works (free, no key) | `GET https://api.openalex.org/works?search=<q>&filter=from_publication_date:2025-01-01&per-page=25&select=id,doi,title,publication_date,authorships,cited_by_count,abstract_inverted_index,primary_location,topics` for 8 searches: simulated microgravity, clinostat, random positioning machine, and microgravity with crystallization, two-phase flow, organoid, bone loss and solidification | the corresponding author (or the last author) as the lab head with the institution from that authorship; title, date, DOI link, venue; the abstract rebuilt from `abstract_inverted_index` |
| NIH RePORTER v2 | `POST https://api.reporter.nih.gov/v2/projects/search`, advanced text search "microgravity", "spaceflight" or "simulated microgravity", fiscal years 2025 and 2026 | contact PI, organisation, award amount, project title and abstract, start and end dates; link `https://reporter.nih.gov/project-details/<appl_id>` |
| NSF Award Search | `GET https://api.nsf.gov/services/v1/awards.json?keyword=microgravity&dateStart=01/01/2024&printFields=...` | PI name, awardee, obligated amount, start and end dates, title and abstract; titles starting "ISS:" mark NSF–CASIS station awards; link `https://www.nsf.gov/awardsearch/showAward?AWD_ID=<id>` |
| Rides | `lib/market/rides.js` `loadRides()` (the shared Launch Library 2 cache) | the next real ride per platform and the launch providers |
| Host catalog | curated in `lib/scout/providers.js` | names and public website URLs only (ISS implementation partners, return-capsule, suborbital, parabolic, sounding-rocket and drop-tower operators); none is a partner |

**Caching and limits:** each request is cached on disk under `data/cache/scout/` for 12 h (trimmed to the fields above). Timeout 15 s, User-Agent `orbit-assay-scout (hackathon demo)`, at most 2 OpenAlex requests in parallel, one polite retry on HTTP 429 or 502-504, then a 10-minute back-off that serves the last cached copy or the saved sample. OpenAlex gets a `mailto` only if `OA_SCOUT_MAILTO` holds a generic team address. With `OA_OFFLINE=1`, or when a fetch fails without a cached copy, Scout uses `samples/scout_openalex.json`, `samples/scout_nih.json` and `samples/scout_nsf.json` (real responses saved 2026-12-05 17:08 JST, trimmed) and flags the source as a sample.

**Contact details are never kept:** the NSF API returns PI and program officer emails and phone numbers even when not requested; Scout drops those fields before caching, and every title and abstract is scrubbed of anything that looks like an email address. Leads hold only the published name, institution and the titles, dates, amounts and links of papers and grants.

### Leads and dedupe

Records from the three sources are merged into one lab when the last name plus first initial and the first two significant words of the institution match. The same paper found by two searches counts once. A record must mention microgravity or a related term (spaceflight, clinostat, random positioning, parabolic flight, drop tower and similar) to count.

### Classification and needs (rules; OpenAI optional)

Weighted keyword rules on the titles (counted double) and abstracts pick one class: tissue-chips (organ chips, organoids, microphysiological systems), crystallization, combustion, fluids (two-phase flow, boiling, capillarity), materials (solidification, alloys, glass), physics (cold atoms, plasma, granular), cell-biology (cells, tissues, bone, muscle, microbes, plants, animals), otherwise other. When `OPENAI_API_KEY` is set and Scout is online, a background call with a strict JSON schema may pick the class from the same fixed list; the result is cached in `data/cache/scout/ai_classes.json` and the lead says `class_basis`.

| Class | Microgravity | Return | Platform and stay |
| --- | --- | --- | --- |
| crystallization | weeks | yes | ISS, Kibo |
| materials | weeks | yes | free-flyer with return capsule |
| tissue-chips | weeks, 37 °C | yes | ISS, ISS National Lab |
| cell-biology | days to weeks, 37 °C | yes | ISS, Life Sciences Glovebox |
| fluids | seconds to minutes (hours to weeks when the work mentions the station or long duration) | no | parabolic flight (or ISS, Microgravity Science Glovebox) |
| combustion | seconds | no | drop tower |
| physics | weeks for cold atoms, otherwise minutes | no | Cold Atom Lab, or a sounding rocket |
| other | days to weeks | yes | ISS, ISS National Lab |

**Next ride:** the first bookable ride with the right destination, a return when needed, open slots and a handover date still ahead, preferring one before the lead's likely deadline (the end of its active grant, or about 18 months after its latest publication; none when that is less than 30 days away). Parabolic flights, drop towers and sounding rockets run as campaigns, so they have no ride.

**Estimated total:** the marketplace fare rules with the engine's catalog constants: the ride's unit price (cold stowage for cell biology, a powered locker for tissue chips, a 1U box for crystals, otherwise a locker), the stay's listing price, return downmass at $40,000/kg for the unit's mass when needed, and the 12% platform fee. It is an estimate, not a quote.

### Scoring (deterministic, 0-100, `score_parts`)

- **intent, up to 35:** 15 for simulated microgravity (clinostat, random positioning machine, rotating wall vessel, hindlimb unloading), 10 for a flight context beyond the word microgravity (spaceflight, ISS, astronauts, parabolic flight and similar), 10 for flying before or an NSF–CASIS "ISS:" award.
- **funding, up to 25:** the sum of active NIH and NSF awards on a log scale, 0 at $25k and 25 at $5M or more.
- **recency, up to 15:** 15 when the latest evidence is under 6 months old, falling linearly to 0 at 36 months.
- **fit, up to 25:** 25 with a real ride before the likely deadline, 12 with a ride after it, 6 with no ride, 18 for on-demand campaigns; 6 less for the class "other".

Ties sort by the latest evidence date, then the id. `GET /api/scout/for-ride/:id` re-fits every lead whose platform reaches that ride (destination, return, dates) and re-scores fit for that one slot. Provider leads score demand (3 points per matching lab, up to 50), demand value (log scale, up to 30) and capacity (5 per ride in the next 6 months, up to 20; 10 for on-demand hosts).

### Endpoints

`GET /api/scout/summary`, `GET /api/scout/labs?class=&platform=&min_score=&status=&q=&limit=`, `GET /api/scout/labs/:id` (lead plus a prefilled PlanRequest that passes `/api/plan` validation), `GET /api/scout/for-ride/:rideId`, `GET /api/scout/providers`, `POST /api/scout/leads/:id/action` and `POST`/`GET /api/applications`. Shapes are in `SCOUT.md`.

### Outreach and ethics

- Drafts are templates that cite the lab's own evidence, the matched ride and the estimate, with the invite link `/app/?invite=<lead id>`, and are labelled "AI draft". With an OpenAI key the wording may be polished; the polished text is used only if every number, amount, year and link of the template survives, otherwise the template stays.
- Nothing is sent automatically. The state machine in `data/cache/scout/state.json` is new → approved → sent → replied, with new or approved → rejected and reset → new. A person approves (optionally editing the subject and body), sends from their own mail and marks it sent. Rejected leads stay rejected until someone resets them.
- Applications from the lab app are stored in `data/cache/applications/` with required name and institution, length limits, plain-text sanitising and an optional email checked for shape; the list endpoint masks email addresses.
