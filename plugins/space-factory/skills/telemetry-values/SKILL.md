---
name: telemetry-values
description: "Decide, compute and show the numbers on a space product's screens: altitude, velocity, dynamic pressure, outside pressure and temperature, skin temperature, heat flux, solar flux, magnetic field, radiation, and inside the payload acceleration, cartridge temperature and pressure, humidity, vibration, downlink and battery. Covers where each value really comes from, how the demo models it, units, formatting, staleness and honesty labels. Use for: environment variables inside the spacecraft, telemetry panel, what these values mean, how we get these numbers, real versus simulated data."
allowed-tools: Read, Write, Edit, Bash, Grep, Glob
---

# Telemetry values

Every number on a screen is one of three kinds, and the screen says which:

1. **Measured:** from the provider's telemetry or the payload's own sensors, with a timestamp.
2. **Computed:** from physics and real inputs (an orbit from CelesTrak, space weather from NOAA), with the formula in the repo.
3. **Simulated:** from a model, for a demo or a replay. The mission and landing pages in Orbit Assay are simulated and say so (`resultsNote` and the "Simulated" feed badge).

Never mix kinds in one number. A simulated row stays simulated even when its value looks realistic.

## The values, their real sources and the demo model

The demo model is `telemetry(p, t)` in `mission/main.js` (p is mission progress from 0 to 1, t is the clock). Units and display formats are in `FMT` in the same file.

| Group | Value | Unit | Real source in flight | Demo model |
|---|---|---|---|---|
| Flight | Altitude | m, km | GNSS receiver on the vehicle, or SGP4 from fresh elements (spacecraft-lookup) | ascent curve, the configured orbit altitude, reentry and parachute descent |
| Flight | Velocity | m/s, km/s | GNSS, or vis-viva `v = √(μ (2/r − 1/a))` | ascent fit to 7.6 km/s; in orbit a fixed `7612 + 9 sin(orbit angle)` m/s (derive it from the altitude when you reuse the page); reentry decay |
| Flight | Dynamic pressure | kPa | computed `q = ½ ρ v²` from air density at the altitude | the same formula with `ρ = 1.225 e^(−h / 8.5 km)` below 120 km |
| Flight | Mach | none | computed from v and the speed of sound at the altitude | the same; blank above 90 km |
| Environment | Outside pressure | Pa, kPa | static port low down; an atmosphere model above | `101325 e^(−h / 7.6 km)` below 100 km, then a thin thermosphere tail |
| Environment | Outside air | °C | standard atmosphere below 86 km; "Vacuum" above | US Standard Atmosphere 1976 layers |
| Environment | Skin temperature | °C | thermocouples on the structure | ascent heating bump; −58 to +84 °C in orbit with sunlight; about 1650 °C at peak reentry heating |
| Environment | Heat flux | kW/m² | heat-flux gauges; a Sutton–Graves estimate in design | bumps at max-Q and at peak heating |
| Environment | Solar flux | W/m² | sun sensor, or 1361 W/m² times the sunlit state | 1361 × sunlit |
| Environment | Magnetic field | µT | magnetometer, or the IGRF model at the position | 18 to 44 µT, following the orbit |
| Environment | Radiation dose rate | µGy/h | active dosimeter; planning uses the dose model in `planner/DATA_SOURCES.md` | about 15 µGy/h in orbit, with spikes in the South Atlantic Anomaly |
| Your sample | Acceleration | µg, g | quasi-steady accelerometer next to the sample | launch and reentry load curves; about 5 µg in orbit |
| Your sample | Cartridge temperature | °C | thermistor or RTD in the cartridge | 22 °C with small changes by phase |
| Your sample | Cartridge pressure | kPa | pressure sensor in the sealed cartridge | 101.3 kPa with small changes |
| Your sample | Humidity | % RH | humidity sensor in the cartridge | about 12 % RH |
| Your sample | Vibration | g rms | accelerometer, band-limited rms | launch, reentry and landing bumps |
| Link and power | Downlink | dBm | the radio's received signal strength; "Blackout" in plasma | −58 to −86 dBm, blackout mid-reentry |
| Link and power | Battery | % | battery management system | charges in sunlight |

## Where the computed planning numbers come from

The planner computes them from real data. The method is in `planner/DATA_SOURCES.md` and the code in `planner/lib/physics.js`:
- orbital period and speed from μ = 398600.4418 km³/s² and Rₑ = 6378.137 km;
- thermospheric density from Vallado's table, scaled by F10.7 and Ap from NOAA SWPC;
- residual acceleration from drag, `½ ρ v² C_d A / m`;
- eclipse fraction and sunlit minutes per orbit from the beta angle;
- radiation dose from altitude, inclination, solar activity and shielding, labelled an estimate;
- loads, vibration, payload bay temperature and time to lab from platform constants, each with a basis sentence.

A page that shows planning numbers reads them from the plan JSON and never recomputes them with other constants. The mission page model uses R = 6371 km and the planner 6378.137 km, so their periods differ by about 0.15 %. Pick one per page and say which.

## Real telemetry from a provider

Agree on it in the interface control document (hardware-qualification): channels, units, sample rates, UTC time stamps and the packet format, often CCSDS space packets or JSON from the provider's API. Then:
- show the time of the last sample, and mark a row stale after three missed intervals;
- never interpolate across a gap; show the gap;
- show the sample's limit next to the value when it has one, from `spec.sample` (cabin-environment);
- keep raw values; round only for display.

## Formatting

- SI units, switching scale where it helps reading: m below 1 km, m/s below 1000 m/s, µg below 0.001 g, scientific notation for very low pressure.
- Fixed decimals per value so digits do not jump: altitude 1 to 2, velocity 3 in km/s, temperatures 1 to 2.
- "—" when a value does not apply (Mach above 90 km), "Vacuum" instead of an air temperature in space, "Blackout" instead of a signal level during plasma blackout.

## Check it

- Every simulated screen carries a visible "Simulated" label and a note in the results.
- Spot-check three values from first principles: the orbital speed at the stated altitude, the outside pressure at 10 km (about 26.5 kPa), and the reentry peak acceleration against the sample's limit.
- In a loop, a check reads the page config and the analysis and fails when they disagree (`loops/checks/config-matches.mjs`).
