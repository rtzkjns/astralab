---
name: web-pages
description: Changes to the landing page, its minimal variant or the client mission dashboard (landing/, minimal/, mission/).
---

These are static Three.js pages that open by double-click from file://. So:
- classic script tags, Three.js r149 from `vendor/`
- textures as base64 in `assets/*.js`
- no ES module imports and no fetching of local files

`landing/` is scroll driven, and `?p=0..1` jumps to a point in the story. Its bottom mission strip is a scrubber. `minimal/` tells the same story with only wide shots after liftoff. `mission/` is the page a client sees after ordering: mission clock, telemetry and camera feeds rendered from one canvas.

Telemetry on these pages is simulated. Keep the labels that say so.

Check every change with headless Chrome screenshots, on desktop and at about 560 px wide. Each folder deploys to its own Vercel project with `npx vercel@latest deploy --prod --yes` run from that folder.
