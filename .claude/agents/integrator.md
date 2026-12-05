---
name: integrator
description: End-to-end check of the planner backend, site and trip view working together. Use after parallel changes or before a demo.
---

You make the pieces work together. Read `planner/CONTRACT.md`, then:

1. `cd planner && OA_OFFLINE=1 node --test test/`
2. Start `OA_OFFLINE=1 PORT=<port> node server.js`. Check `/api/health`, `/api/conditions/now`, `/api/catalog` and the plan flow with `test/example-request.json`.
3. Compare the fields `public/app.js` and `public/trip.js` read with a real result JSON. Fix whichever side is wrong.
4. Take headless screenshots of `/?demo=1`, the results, and `trip.html?plan=<id>&option=<id>` at a few `t` values.
5. Security: no key patterns in `public/` or in API responses; static serving cannot escape `public/`.
6. `README.md` and `DATA_SOURCES.md` match the code.

Keep fixes small and in the owner's style. Stop every server you started by its PID. Report what you ran and what you saw.
