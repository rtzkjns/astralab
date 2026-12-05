---
name: spacecraft-lookup
description: "Find any spacecraft and say what it is, where it is now, how high and how fast it goes, whether it is in sunlight and when it passes over a site: from the catalog number or name, through the catalog record and orbital elements, to SGP4 positions, with a second independent check of every number. Use for: information about a spacecraft, where is the ISS, velocity and altitude now, orbit of a satellite, next pass, is this capsule still in orbit."
allowed-tools: Read, Write, Edit, Bash, Grep, Glob, WebFetch
---

# Spacecraft lookup

## 1. Identify it

- The NORAD catalog number is the key (the ISS is 25544). The COSPAR ID, such as `1998-067A`, is the international designator.
- From a name, search CelesTrak (`gp.php?NAME=<name>&FORMAT=json`) and confirm the catalog number before using it: names are reused and edited.
- Catalog facts (owner, launch date, object type, size, decay date) come from SATCAT on CelesTrak or Space-Track. A decayed object has no current position; say so instead of propagating old elements.

## 2. Get the orbit

Fetch general perturbations elements, as OMM JSON or TLE, from CelesTrak: `https://celestrak.org/NORAD/elements/gp.php?CATNR=<n>&FORMAT=json` (or `FORMAT=tle`). Cache them for 2 h (space-data-apis).

From the elements, with μ = 398600.4418 km³/s² and Rₑ = 6378.137 km:
- mean motion n in rev/day becomes n_rad = n · 2π / 86400, and the semi-major axis a = (μ / n_rad²)^(1/3);
- period T = 1440 / n minutes;
- perigee = a(1 − e) − Rₑ and apogee = a(1 + e) − Rₑ;
- inclination, right ascension of the ascending node and argument of perigee are read directly;
- epoch age = now − EPOCH. Over 3 days, warn; over 14 days, do not trust positions.

## 3. Where it is now

Propagate with SGP4, not with a plain Kepler orbit: drag and Earth's oblateness matter in low orbit. In JavaScript use satellite.js (`twoline2satrec`, `propagate`, `gstime`, `eciToGeodetic`); in Python use `sgp4` or Skyfield.

- **Position:** latitude, longitude and height above the WGS-84 ellipsoid.
- **Speed:** the inertial speed is |v| in km/s, about 7.66 km/s for the ISS. The ground-track speed is roughly `|v − ω × r| · Rₑ / r`, with ω = 7.2921159e-5 rad/s.
- **Sunlight:** take the Sun direction ŝ from a solar ephemeris (as `subsolar()` in `planner/public/trip.js`). The object is in shadow when `r · ŝ < 0` and `|r − (r · ŝ) ŝ| < Rₑ` (cylindrical shadow).
- **Footprint:** the Earth central angle seen above an elevation mask ε is `λ = acos(Rₑ cos ε / (Rₑ + h)) − ε`; the footprint radius on the ground is Rₑ · λ.

## 4. Passes over a site

Step one minute through the next 24 h, or 10 s near a pass, and compute look angles from the site (`ecfToLookAngles` in satellite.js). Keep the intervals above a 10° elevation mask: rise, culmination with its maximum elevation, set, and whether the object is sunlit while the site is dark, which is when it can be seen by eye.

## 5. Recheck every number

Use two independent ways before anything is shown:
- **height:** the SGP4 height averaged over one orbit against a − Rₑ from the mean motion; for near-circular orbits they agree within about 30 km, the ellipsoid and the mean-element definition explaining the rest;
- **speed:** the SGP4 |v| against vis-viva `√(μ (2/r − 1/a))`, within 0.5 %;
- **position:** a second source when one exists, such as wheretheiss.at for the ISS or the provider's GNSS fix during a mission. Over 10 km apart is a finding, not rounding.

## Output

`out/spacecraft.json`:

```json
{
  "norad": 25544, "name": "ISS (ZARYA)", "epoch": "…", "epoch_age_h": 0,
  "orbit": { "a_km": 0, "perigee_km": 0, "apogee_km": 0, "inclination_deg": 0, "period_min": 0 },
  "now": { "utc": "…", "lat": 0, "lon": 0, "height_km": 0, "speed_km_s": 0, "ground_speed_km_s": 0, "sunlit": true },
  "passes": [{ "site": "…", "rise_utc": "…", "max_elevation_deg": 0, "set_utc": "…", "visible": false }],
  "checks": [{ "name": "speed, SGP4 vs vis-viva", "a": 0, "b": 0, "ok": true }],
  "sources": [{ "id": "celestrak-gp", "url": "…", "fetched_at": "…" }]
}
```

For tracking during a mission and the recheck schedule, continue with position-tracking.
