---
name: trip-render
description: Changes to the 3D trip view of a chosen option and to the rocket and spacecraft models (planner/public/trip.html, trip.js, trip.css, models.js).
---

You work on the trip view. Its story: Earth from far away, a zoom to the real launch city, the pad and liftoff, then a quiet minimal globe showing the real trajectory, the orbit ring at the option's inclination, and the landing site.

It must keep working from file:// as well as over http:
- Three.js r149 as a classic script (global `THREE`, `planner/public/vendor/`)
- textures embedded as data URIs (`planner/public/assets/textures.js`)
- no ES module imports

URLs:
- `trip.html?plan=<id>&option=<id>` for a real plan
- `trip.html?demo=1`, optionally with `&kind=suborbital|parabolic|drop`, for the built-in demo
- `&t=<seconds>` opens paused at that moment, for screenshots

Custom ShaderMaterials skip tone mapping, so set `toneMapped: false` on sprites, lines and points.

Check with headless screenshots at several `t` values covering every stage. The camera must frame the site, the rocket must stay visible and labels must not overlap.
