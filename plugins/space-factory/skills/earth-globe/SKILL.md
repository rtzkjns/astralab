---
name: earth-globe
description: "Render a realistic and honest 3D Earth for a space product in three.js: day and night textures, city lights, clouds, relief, atmosphere, the real Sun position, launch and landing sites, trajectories, ground tracks and the cameras around them. Use for: show the Earth, globe view, orbit or trajectory visual, day and night terminator, mission or trip page, landing page hero."
allowed-tools: Read, Write, Edit, Bash, Grep, Glob
---

# Earth globe

The globe is the first thing a viewer sees and the easiest place to lie by accident: a Sun in the wrong place, a launch site on the wrong coast, a trajectory that ignores the inclination. Every position comes from data, and every artistic choice is labelled in the code.

Reference implementations in the Orbit Assay repo:
- `planner/public/trip.js`: the real subsolar point at the launch window and the trajectory of the chosen option. The model for physically placed scenes.
- `mission/main.js`: the client mission dashboard with three views (main, nadir camera, horizon camera), staged lighting for the story, HD textures loaded on demand.
- `landing/main.js`: the scroll-driven story; `?p=0.5` jumps to a scroll point.

## Building blocks

1. **Renderer.** three.js `WebGLRenderer` with antialias, device pixel ratio capped at 2, ACES filmic tone mapping and sRGB output. The pages vendor `three.min.js`, so they open from file:// with no build step.
2. **Textures.** Day colour, night lights (NASA Black Marble), clouds with alpha, and topography for relief. Small versions are embedded as base64 in `assets/textures.js` (`window.OA_TEX`), so file:// works. Large ones load later from `assets/hd/*.js`, only when `renderer.capabilities.maxTextureSize` is at least 8192 and the screen is not small. Credit the sources in the file header (here: three.js example textures, MIT, and NASA Black Marble).
3. **Earth shader.** One `ShaderMaterial` on a sphere of radius 1:
   - `d = dot(normal, sunDir)`; the day weight `smoothstep(-0.15, 0.35, d)` gives a soft terminator;
   - night lights only where `d < 0`, faded across the terminator;
   - relief from the topography map as a normal perturbation scaled by `relief`, which stays 0 until the HD map arrives;
   - a warm tint near the terminator for sunrise and sunset colour.
4. **Clouds.** A second sphere at radius 1.006 with its own lighting term, so clouds catch the light before the ground at dawn.
5. **Atmosphere.** A back-side sphere at radius 1.045 with additive blending, intensity `pow(0.68 - dot(viewNormal, z), 4)`, brighter on the sunlit side.
6. **Stars.** 1600 points on small screens and 3200 otherwise, on a far sphere, not tone-mapped.

## Positions

- **Latitude and longitude to a unit vector**, with the convention used here (texture seam at 180° longitude): `θ = (90 − lat)°`, `φ = (lon + 180)°`, `v = (−cos φ sin θ, cos θ, sin φ sin θ)`. Test it with a marker on a known place, such as Cape Canaveral at 28.56, −80.58, and a screenshot.
- **The Sun.** For a real instant, compute the subsolar point with the low-precision solar ephemeris in `trip.js` (`subsolar(ms)`, about 0.01°) and set `sunDir` to its unit vector. If a story needs dramatic lighting, as on the mission page, mark it as staged in a comment and never claim it is the real time of day.
- **Launch direction.** The trajectory leaves the pad along the launch azimuth from `sin(az) = cos(i) / cos(lat)` (trajectory-check). East is `cross(up, site)`, north is `cross(site, east)`, and the direction is `east · sin(az) + north · cos(az)`.
- **Orbit and ground track.** Draw the orbit as a circle tilted by the inclination at radius `1 + h / Rₑ`. For a real ground track, propagate positions (spacecraft-lookup) and rotate the Earth by the sidereal angle; a static ring is a drawing, not a track.
- **Scale.** With an Earth radius of 1, 400 km is 1.063. Exaggerate altitude only when the page says so.

## Performance and accessibility

- Spheres of 160 × 96 segments are enough at full screen; use 96 × 64 on small screens.
- One render loop, paused when the tab is hidden.
- Respect `prefers-reduced-motion`: no auto-rotation, and jump instead of glide.
- The canvas gets an `aria-label` that describes the scene, and every number drawn on it also exists as text.

## Check it

Screenshots, headless only: `node tools/shot.js <url> <out.png> [--wait "<js expr>"]` prints console errors too. In loops, `loops/checks/shoot.mjs site <dir> 0.04 0.45 0.97` renders scroll points with SwiftShader. Look for:
- a terminator that matches the subsolar point for the stated UTC time;
- the launch site on the right coast and the trajectory leaving in the right direction;
- no seam at the 180° meridian or the poles, and no flicker between clouds and ground;
- no console errors and no blank canvas under SwiftShader.
