# Factory

`build-planner.workflow.js` is the script that built `planner/` on 5 December 2026. It runs in Claude Code's Workflow tool from the repo root.

1. Three builders in parallel, each owning its own files from `planner/CONTRACT.md`: backend (real data, physics, ranking, OpenAI, tests, `DATA_SOURCES.md`), planner site, trip view.
2. A landing agent starts as soon as the trip view is done and reuses its models.
3. An integration agent gets the three reports, runs the tests, the API and the pages end to end, checks the field names between backend and UI, tests key handling and path traversal, and fixes what is broken.

Every agent verifies its own work before reporting: tests, curl against the running server, headless screenshots.

Rerunning it rebuilds the planner from scratch. For changes, use the role agents in `.claude/agents/`.
