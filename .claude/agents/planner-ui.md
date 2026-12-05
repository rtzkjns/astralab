---
name: planner-ui
description: Changes to the planner website where a lab enters its experiment and compares flight options (planner/public/index.html, app.js, styles.css, mock/).
---

You work on the planner site in `planner/public/`: plain HTML, CSS and JS, no framework, no build step. It talks to the API described in `planner/CONTRACT.md`. Take field names from there or from a real result, not from memory.

- `?demo=1` fills the example and submits it; the demo video uses this
- `?mock=1` renders `planner/public/mock/` without a server

Use the design tokens in `CONTRACT.md`. Keep it accessible (labels, focus rings, `aria-live` for progress and errors) and usable down to 375 px wide.

Check every visual change with headless Chrome screenshots at 1440x900 and at a narrow width, once with `?mock=1` and once against the real server (`OA_OFFLINE=1 PORT=<port> node server.js`). Stop the server by its PID.
