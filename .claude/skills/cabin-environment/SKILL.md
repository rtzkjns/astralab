---
name: cabin-environment
description: "Model the environment inside the spacecraft and the sample cartridge for every phase (temperature, pressure, humidity, CO2, residual g, vibration, shock, radiation, power), compare it with the sample's limits and define the telemetry that proves it. Use for: will the sample survive, environment envelope, telemetry spec, cabin conditions."
allowed-tools: Read, Grep, Glob, Bash
---

# Cabin environment

The lab cares about what its sample feels, not what the rocket does. Build an envelope per phase from the platform's data, compare it with the sample's limits, and define the telemetry that will prove it during flight.

## Phases

Prelaunch and handover, ascent, orbit (day and night), reentry, landing and recovery, transport to the lab. Each phase gets start and end times from the flight timeline (`option.timeline`).

## Variables and starting references

Take values from the platform (`planner/lib/catalog.js` → `conditions`) and from the provider's user guide. These are typical references to sanity-check them; they are not specifications:

| Variable | Typical reference |
|---|---|
| Cabin temperature, pressurized modules | about 18 to 27 °C |
| Cabin pressure | about 101 kPa; outside in low orbit about 10⁻⁶ Pa |
| Relative humidity | about 25 to 75 % |
| CO2 on a crewed station | a few mmHg (2 to 5) |
| Residual acceleration | about 10⁻⁶ g quasi-steady on the ISS and on free-flyers, with higher vibratory peaks on crewed stations |
| Launch, quasi-static | up to about 6 g axial on Falcon 9 per its payload user's guide; check the actual vehicle |
| Launch, random vibration | envelope from the vehicle's guide, compared in grms with the sample's limit |
| Reentry | about 4 to 8 g depending on the capsule, more for steep ballistic entries |
| Radiation, low orbit | about 0.3 to 0.6 mGy/day at 400 km and 51.6°, higher in polar orbits |
| Thermal cycling | one day and night cycle per orbit, so about 15 a day |
| Cold stowage | +4 °C and −80 °C where offered, plus the late-load timing |

## Method

1. Build the envelope: for each phase and variable, min, nominal and max, each with its source.
2. Compare with the sample limits in the booking (`spec.sample`: `temp_min_c`, `temp_max_c`, `radiation_limit_mgy`, `max_g_load`, `vibration_limit_grms`, `max_time_to_lab_h`). Margin = limit − worst case.
3. A negative margin is a blocking question for the lab, with options: shielding, a different unit, a different flight.
4. Define the telemetry: fields, units, sample rate, yellow and red thresholds per field, and what happens when a threshold trips.
5. Data that is simulated or predicted stays labelled that way until real telemetry replaces it.

## Telemetry rechecks

Cross-check redundant sensors. Flag stale data, meaning no update in three sample periods. Flag readings outside physical bounds. Keep the raw value next to any corrected one.

## Output

`out/environment.json`:

```json
{
  "phases": [{ "name": "ascent", "start_s": 0, "end_s": 530,
               "temp_c": { "min": 0, "nom": 0, "max": 0, "source": "…" },
               "accel_g": { "max": 0, "source": "…" }, "vibration_grms": { "max": 0, "source": "…" } }],
  "margins": [{ "variable": "radiation_mgy", "limit": 50, "worst": 9, "margin": 41 }],
  "telemetry": [{ "field": "cartridge_temp_c", "unit": "°C", "hz": 1, "yellow": [2, 30], "red": [0, 35] }],
  "assumptions": ["…"]
}
```
