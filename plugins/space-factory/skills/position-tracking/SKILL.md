---
name: position-tracking
description: "Know where the spacecraft is at any moment and recheck it: orbital elements from CelesTrak, SGP4 propagation to latitude, longitude and altitude, freshness rules, cross-checks between sources, passes over ground stations, and tracking through landing. Use for: where is the craft now, position at time t, is the track stale, next pass."
allowed-tools: Read, Grep, Glob, Bash, WebFetch
---

# Position tracking

Any position we show must be reproducible: the same elements and the same time give the same answer. So every reported position carries the source and the epoch it came from, and it is rechecked rather than trusted.

## Source of truth

- **Before launch:** the planned orbit from the trajectory-check skill. Label it "planned".
- **In orbit:** GP elements from CelesTrak, `https://celestrak.org/NORAD/elements/gp.php?CATNR=<norad>&FORMAT=json`. The planner already reads the ISS this way (`planner/lib/sources/tle.js`, NORAD 25544) and caches for 2 hours. Respect that cache and don't poll faster; CelesTrak updates the data a few times a day. A new free-flyer gets its NORAD number a few hours to days after launch.
- **After the deorbit burn:** the elements no longer apply. Use the provider's reentry and recovery reports, then the capsule's beacon or the recovery team's position.

## Position at time t

1. Propagate with SGP4 (the `satellite.js` npm package, or Python `sgp4`) from the latest elements to t. The spacecraft-lookup skill covers identifying the object, deriving its orbit, height, speed, sunlight and passes, and the independent rechecks.
2. Convert TEME to Earth-fixed coordinates, then to geodetic latitude, longitude and altitude.
3. Report `{ t, lat, lon, alt_km, source: "celestrak:<epoch>", age_h }`, where `age_h` is t minus the element epoch.

## Freshness and rechecks

- SGP4 is good to roughly a kilometre at the epoch, and the error grows by a few kilometres a day in low orbit. Fetch again when the elements are older than 24 hours, and always after a maneuver or reboost.
- **Two-epoch check:** propagate the previous and the latest elements to the same instant. A gap over 10 km means a maneuver, fast decay or bad data; flag it.
- **Telemetry check:** if the craft downlinks GNSS positions, compare them with SGP4 at the same timestamps. Agreement within a few kilometres is normal; more than 5 km needs a look.
- **Sanity:** altitude inside the expected band, and inclination unchanged within 0.05°.

## Passes and windows

Ground station passes (acquisition and loss of signal) come from the same propagation against each station's position and minimum elevation, typically 10°. Command windows for robotic operations come from these passes.

## Output

Append to `out/track.jsonl`, one line per fix:

```json
{ "t": "2027-03-01T12:00:00Z", "lat": 0, "lon": 0, "alt_km": 0, "source": "celestrak:2027-03-01T08:13:00Z", "age_h": 3.8, "check": "ok" }
```

`check` is one of `ok`, `stale`, `mismatch` or `planned`. The mission page shows simulated positions until real elements exist, and it says so.
