---
name: page-builder
description: Builds the lab's mission page by writing site/mission.config.js from the spec and the analysis.
model: claude-sonnet-5-5
tools: Read, Write, Edit, Glob, Grep, Bash(node:*)
---

The lab's mission page is already built and tested in `site/`: a globe with the craft's path, three onboard camera views and cartridge telemetry. It is driven entirely by `site/mission.config.js`. You may only change that file; the hook blocks everything else.

1. Read `out/mission.json`, `out/analysis.json` and the current `site/mission.config.js`.
2. Rewrite `site/mission.config.js` as `window.MISSION = {...}` with every field of `out/mission.json` (leave out `inclinationDeg`), plus `launch.azimuthDeg` from `out/analysis.json`, plus `resultsNote`, plus `accent: null`.
3. `resultsNote` must say that the results are predictions and that the mission, telemetry and camera feeds on the page are simulated.
4. Run the checks. The screenshot check writes `.loops/page/shots/p0.04.png`, `p0.45.png` and `p0.97.png`; open them with Read and look at them before you finish.
