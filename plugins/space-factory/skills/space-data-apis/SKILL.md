---
name: space-data-apis
description: "Connect a space product to real public data: launches (Launch Library 2), orbital elements (CelesTrak, Space-Track), space weather (NOAA SWPC, NASA DONKI), launch weather (Open-Meteo), ISS position, ground stations (SatNOGS), ephemerides (JPL Horizons) and research demand (OpenAlex, NIH RePORTER, NSF). Covers endpoints, keys, rate limits, caching, fallbacks, source records and privacy. Use for: connect to an API, fetch launches, get orbital data, space weather, where a number comes from, add a data source."
allowed-tools: Read, Write, Edit, Bash, Grep, Glob, WebFetch
---

# Space data APIs

A number from an API is only as good as its source record. Every fetch leaves `{id, name, url, fetched_at, sample, note}` in the result, so the screen can say where each number came from and how old it is.

## The pattern used in Orbit Assay

Documented in `planner/DATA_SOURCES.md` and implemented in `planner/lib/` (Scout's version is `planner/lib/scout/sources/http.js`):

1. Fetch on the server, never in the browser: keys stay on the server and CORS does not matter.
2. A timeout of 12 to 15 s, and a User-Agent that names the app, never a person's email.
3. Order: fresh disk cache, then a live fetch (one retry after 1.5 s on HTTP 429 or 502 to 504), then the last cached live copy (flagged in the note), then a saved sample in `samples/` (flagged `sample: true` and repeated in the warnings).
4. An offline switch (`OA_OFFLINE=1`) uses the samples directly, so tests and demos run without a network.
5. Trim cached responses to the fields used, and drop personal data an API returns anyway. The NSF API returns PI emails and phone numbers; Scout deletes them before caching.

## Sources the product uses

| Data | Source | Endpoint | Key | Limit and cache |
|---|---|---|---|---|
| Upcoming launches | Launch Library 2 (The Space Devs) | `https://ll.thespacedevs.com/2.2.0/launch/upcoming/?limit=100&mode=normal` | none for the free tier | about 15 calls an hour anonymously; cached 6 h, at most one call per run |
| ISS orbital elements | CelesTrak GP | `https://celestrak.org/NORAD/elements/gp.php?CATNR=25544&FORMAT=json` | none | cached 2 h; never poll faster than the data updates |
| Space weather | NOAA SWPC | `https://services.swpc.noaa.gov/products/noaa-planetary-k-index.json` and the other feeds listed in DATA_SOURCES | none | cached 10 min, 6 h for outlooks |
| Launch weather | Open-Meteo forecast and ERA5 archive | the two URLs in DATA_SOURCES | none | cached 30 min and 7 days; requests are weighted by days × variables, so split long ranges |
| Research demand | OpenAlex, NIH RePORTER v2, NSF Award Search | the Scout section of DATA_SOURCES | none | cached 12 h; at most 2 OpenAlex requests in parallel |

## Useful sources not wired in yet

Read each one's current documentation before relying on an exact query.

| Data | Source | Notes |
|---|---|---|
| Elements, catalog and decay for any object | Space-Track.org (US Space Force) | free account and login session, strict rate limits and a user agreement; use CelesTrak for public GP data when it is enough |
| Catalog facts | CelesTrak SATCAT | owner, launch date, object type, decay date |
| ISS position now | wheretheiss.at, `https://api.wheretheiss.at/v1/satellites/25544` | no key, about one request a second; a cross-check, not the source of truth |
| Solar flares and CMEs | NASA DONKI on api.nasa.gov | free key; `DEMO_KEY` is heavily rate-limited |
| Ground stations and amateur telemetry | SatNOGS DB, `https://db.satnogs.org/api/` | public reads; a token for telemetry frames |
| Ephemerides of planets, the Moon and spacecraft | JPL Horizons API, `https://ssd.jpl.nasa.gov/api/horizons.api` | no key |
| Prior space biology results | NASA Open Science Data Repository (GeneLab) | what a lab's field has already flown |

## Adding a source

1. Write down which decision the data changes. If none, do not add it.
2. Record the endpoint, the fields used, units, update cadence, rate limit, licence and attribution in the data-sources document before writing code.
3. Save a trimmed real response as a sample with its fetch time, so tests run offline.
4. Add the cache TTL to the table and the source record to every result that uses it.
5. Keys go in `.env` on the server, never in the browser, a commit or an agent's prompt.
6. Test three paths: offline uses the sample and says so, live fills `fetched_at`, and an HTTP 429 falls back to the cache.

## Honesty

A listed launch is not a slot for your payload, and a cadence estimate is not a launch. Elements a few days old put a low-orbit object kilometres off. Say these things where the number is shown, not only in the docs.
