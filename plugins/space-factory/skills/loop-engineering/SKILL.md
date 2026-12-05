---
name: loop-engineering
description: "Run a startup's recurring work as loops of agents: verify loops with machine checks, evaluator loops that send work back, and human gates only at real decisions, with state on disk and bounded cost. Shows how to define a pipeline of cards for a space, hardware or robotics product, write checks that recompute numbers, and run it with the loops engine. Use for: software factory, loop engineering, automate our workflow with agents, add a pipeline, make agents check each other, reuse the factory in another startup."
allowed-tools: Read, Write, Edit, Bash, Grep, Glob
---

# Loop engineering

A software factory is not more agents. It is work that closes its own loops: every output is checked by something other than its author, failures go back with concrete fixes, and a person only sees the decisions that are theirs.

## Three nested loops

1. **Verify loop**, per card, up to 3 tries: an agent does the card, deterministic checks recompute what it claims, and failures go back as words it can act on.
2. **Evaluator loop**, up to 2 rounds: an independent agent with another role judges the output against the acceptance criteria and sends it back with fixes.
3. **Human loop:** gates in an inbox for the people who own a decision (lab, provider, ops, founders). Everything else runs without them.

## Four properties

- **State on disk:** board, inbox, decisions and ledger are files, so a run can stop and resume.
- **Independent verification:** checks never trust the agent's report; they recompute.
- **Bounded cost:** a budget per card and per run, and cheap models for mechanical cards.
- **Humans only at decisions:** at most three questions per card, each offering a concrete choice.

## A pipeline

`loops/pipelines/<name>.json`:
- `name`, `title`, `intro` (what the agents are part of, shown at the top of every prompt), and optionally `template` (a folder copied into the workspace as `site/`) and `context` (repo files copied into `context/` for the agents to read);
- `cards[]` with `id`, `role` (a file in `loops/agents/`), `title`, `depends_on`, `skills` (loaded by name from `loops/skills/`, then from this plugin), `inputs`, `outputs`, `scope` (the only files the card may change), `acceptance`, `checks` (shell commands; `$LOOPS` is the loops folder) and `gates_after`;
- evaluator cards add `"kind": "evaluate"`, `"target": "<card id>"` and `"maxRounds": 2`.

Pipelines in the Orbit Assay repo:

| Pipeline | What it does | Skills |
|---|---|---|
| `booking` | a booked slot to a live mission page | handoff, mission-config, orbit-physics, honesty, visual-qa |
| `flight-review` | is this flight right for this payload: trajectory, cabin environment, quote by order size and qualification, then an evaluator and the lab's decision | trajectory-check, cabin-environment, flight-cost-model, hardware-qualification, robotic-ops |
| `idea-review` | market research, partner office hours, RFS match, diligence and judging, then an improvement plan the founders pick from | space-market-research, yc-office-hours, rfs-match, investor-diligence, hackathon-judge, improvement-plan |

## Checks make it a factory

A check is a small script that exits 1 and lists problems in plain words, or exits 0 with one line. Good checks recompute: the period from the altitude, the azimuth from latitude and inclination, a total from its unit prices, required sections and word limits, a source for every number. Examples are in `loops/checks/`; `checks/lib.mjs` has the helpers and `checks/sections.mjs` works for any Markdown output.

## Run it

```sh
node loops/bin/loops.mjs start loops/bookings/OA-0418.json --serve                         # booking loop
node loops/bin/loops.mjs start loops/bookings/OA-0418.json --pipeline flight-review --serve
node loops/bin/loops.mjs start loops/inputs/idea-orbit-assay.json --pipeline idea-review --serve
node loops/bin/loops.mjs approve <run> <item> ["answer"]                                   # a human decision
```

`--serve` opens the pane at http://127.0.0.1:4317. `--mock` replays scripted agents for the booking loop without spending tokens.

## Reuse it in another startup

1. Install the plugin for the skills and agents: `/plugin marketplace add rtzkjns/orbit-assay`, then `/plugin install space-factory@orbit-assay`.
2. Copy `loops/` into the new repo. It needs Node and the `claude` CLI, nothing else.
3. Write one pipeline for the job that repeats most (a booking, an order, a test campaign), one role file per card, and one check per output.
4. Run it on one real input, read the ledger, and tighten the acceptance criteria wherever the evaluator and you disagree.
