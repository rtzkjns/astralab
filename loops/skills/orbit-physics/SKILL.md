---
name: orbit-physics
description: Formulas and reference values for the flight analysis.
---

Constants: mu = 398600.4418 km^3/s^2, mean Earth radius R = 6371 km.

- Period: T = 2*pi*sqrt((R + h)^3 / mu) seconds; report minutes.
- Orbits during the mission: floor(durationDays * 1440 / T_minutes).
- Circular velocity: v = sqrt(mu / (R + h)) km/s.
- Launch azimuth for inclination i from latitude phi: sin(az) = cos(i) / cos(phi). Two solutions, az and 180 - az; for i > 90 from the northern hemisphere use the southward one (between 180 and 270). If cos(i)/cos(phi) is outside [-1, 1], launch due east (90).
- Radiation, as an estimate: 0.3 to 0.5 mGy/day in a 400 km, 51.6 deg orbit; 0.4 to 0.8 mGy/day in polar or sun-synchronous orbits at 500 to 600 km. Total = rate * days.
- Reentry peak load: about 6 to 8 g for a ballistic capsule, 3 to 4 g for a lifting entry.

`out/analysis.json` (numbers only, no placeholders):

```json
{
  "orbit": { "altitudeKm": <h>, "inclinationDeg": <i>, "periodMin": <T, 2 decimals>, "orbits": <integer>, "velocityKms": <v> },
  "launch": { "azimuthDeg": <az, 1 decimal> },
  "environment": { "residualG": <option.profile.residual_g>, "microgravityHours": <hours>, "radiationMgyPerDay": <rate>, "radiationTotalMgy": <total>, "within_sample_limits": true, "reentryPeakG": <g> },
  "assumptions": ["..."]
}
```
