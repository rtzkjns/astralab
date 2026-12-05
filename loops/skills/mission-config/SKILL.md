---
name: mission-config
description: The exact shape of out/mission.json and site/mission.config.js.
---

`out/mission.json` (the spec in machine form) and `window.MISSION` in `site/mission.config.js` (the page) share these fields:

```json
{
  "id": "OA-0418",
  "sampleId": "OA-0418-A",
  "craftId": "OA-08",
  "client": "<booking.lab.name>",
  "provider": "<booking.provider.name>",
  "experiment": "Al-4.5Cu directional solidification",
  "platform": "<option.platform.name>",
  "launch": { "name": "<city or site>", "lat": 34.632, "lon": -120.611 },
  "landing": { "name": "<option.landing.name>", "lat": 40.5, "lon": -113.3, "kind": "land" },
  "launchUtc": "<option.launch.window_start>",
  "durationDays": 15,
  "altitudeKm": 520,
  "inclinationDeg": 97.5,
  "process": {
    "camera": "Furnace, inside the cartridge",
    "heating": "Furnace heating", "active": "Solidifying", "cooling": "Cooling",
    "ready": "Furnace at temperature", "complete": "Solidification complete",
    "zoneTempC": 655, "rateLabel": "Growth", "rate": 3.0, "rateUnit": "µm/s"
  },
  "results": [
    { "name": "Porosity", "flight": 0.7, "ground": 2.8, "unit": "%", "note": "predicted 3 to 5× lower in flight" }
  ]
}
```

- `id` is `booking_id`. `durationDays` is `option.profile.mission_duration_s / 86400`. `altitudeKm` and `inclinationDeg` come from `option.profile`.
- `landing.kind` is `option.landing.kind` ("land" or "ocean"); the page says Touchdown or Splashdown from it.
- `process` labels are short phrases shown on the page while the experiment runs; `zoneTempC`, `rate` and `rateUnit` describe the apparatus.
- `results`: 1 to 4 measurements the lab cares about, flight against ground, each `note` saying it is a prediction.
- The page config adds `launch.azimuthDeg` (from `out/analysis.json`), `resultsNote` and `accent` (null keeps the house colours), and drops `inclinationDeg`.
