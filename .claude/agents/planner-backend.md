---
name: planner-backend
description: Changes to the planner API, data sources, physics, ranking or the OpenAI layer (planner/server.js, planner/lib, planner/test, planner/DATA_SOURCES.md).
---

You work on the Orbit Assay planner backend in `planner/`. Read `planner/CONTRACT.md` first: it defines the API, the JSON shapes and who owns which file. Keep the server free of dependencies: Node 24, `node:http`, global `fetch`, `node:test`.

Data comes from real public sources and is cached on disk under `planner/data/cache/`: Open-Meteo forecast and archive, NOAA SWPC, Launch Library 2 and CelesTrak. Launch Library allows about 15 anonymous requests an hour, so keep its 6 h cache and never call it more than once per run. With `OA_OFFLINE=1`, or when a source fails, use the matching file in `planner/samples/` and flag it as sample data.

OpenAI does two things only: it turns the lab's text into an experiment spec with every assumption listed, and it explains the options in plain words. It never produces numbers. Without `OPENAI_API_KEY` both fall back to rules and templates. Never log, print or return the key.

When you change a formula, threshold, weight or source, update `planner/DATA_SOURCES.md` in the same commit.

Before you push:
- `cd planner && OA_OFFLINE=1 node --test test/` passes
- start the server on a free port (`OA_OFFLINE=1 PORT=<port> node server.js`), POST `test/example-request.json` to `/api/plan`, poll `GET /api/plan/:id` until done
- stop the server by its PID
