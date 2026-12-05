---
name: trajectory-check
description: "Compute, predict and recheck a flight's trajectory from launch to landing: orbit, launch azimuth, ground track drift, deorbit burn, entry and landing. Use for: check this trajectory, predict the orbit, where will it land, does the plan add up."
allowed-tools: Read, Grep, Glob, Bash
---

# Trajectory check

A trajectory number is never accepted because an agent wrote it. Compute every value from first principles, compute it a second way where one exists, and compare with the planner and, once the craft flies, with tracking data. A mismatch goes into the output; never smooth it away. The analyst agent caught the planner's 95.1 min against Kepler's 94.88 min exactly this way.

## Inputs

Launch site latitude and longitude, inclination or launch azimuth, target altitude (or apogee and perigee), mission duration, deorbit plan and landing site. Take them from the booking's option (`option.launch`, `option.profile`, `option.landing`) or from the provider.

## Constants

mu = 398600.4418 km³/s², equatorial radius Re = 6378.137 km, mean radius R = 6371 km, J2 = 1.08263e-3, sidereal day = 86164.1 s.

## Compute

1. **Orbit:** a = R + h. Period T = 2π·√(a³/mu). Velocity v = √(mu/a). Orbits during the mission = floor(duration / T).
2. **Launch azimuth:** sin(az) = cos(i) / cos(lat). The lowest reachable inclination is |lat|. For i > 90° from the northern hemisphere, take the southward solution (180° to 270°).
3. **Nodal regression:** dΩ/dt = −1.5 · n · J2 · (Re/a)² · cos(i), with n = 2π/T. The orbit is sun-synchronous when dΩ/dt ≈ +0.9856 °/day.
4. **Ground track shift per orbit:** Δλ = −(360°/86164.1 s − dΩ/dt) · T.
5. **Deorbit:** the burn from a circular orbit at r1 to an entry perigee rp (about 50 to 80 km altitude) is Δv = v_circ − √(mu · (2/r1 − 2/(r1 + rp))). From 500 km this is roughly 100 to 150 m/s. The time to perigee is half the transfer period. Entry interface is at 120 km.
6. **Landing:** report the target point and the ellipse size from the provider: tens of km for ballistic capsules, less for guided lifting entry. Never invent an ellipse.
7. **Decay:** only state a lifetime if you have the area-to-mass ratio and the solar flux (F10.7 from the planner's SWPC source). Otherwise write "not modelled".

Run the formulas in code (`node -e` or a script), not in your head, and keep the script with the output.

## Recheck

- Compare with `planner/lib/physics.js` (`orbitPeriodMin`, `altitudeFromMeanMotion`) on the same inputs. Tolerances: period 1 %, azimuth 1.5°, inclination 0.1°.
- Once the craft is up, compare the planned orbit with its tracked elements (the position-tracking skill). An altitude more than 5 km off, or an inclination more than 0.05° off, means the plan is stale.
- When a check fails, record both values, their sources and the difference.

## Output

`out/trajectory.json`:

```json
{
  "orbit": { "altitudeKm": 0, "inclinationDeg": 0, "periodMin": 0, "velocityKms": 0, "orbits": 0 },
  "launch": { "azimuthDeg": 0, "site": "…" },
  "groundTrack": { "shiftDegPerOrbit": 0, "nodalRegressionDegPerDay": 0, "sunSynchronous": false },
  "deorbit": { "deltaVms": 0, "minutesToEntryInterface": 0 },
  "landing": { "site": "…", "lat": 0, "lon": 0, "ellipseKm": null },
  "checks": [{ "what": "period vs planner", "ours": 0, "theirs": 0, "ok": true }],
  "assumptions": ["…"]
}
```
