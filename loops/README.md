# Loops

Loop engineering for the Orbit Assay marketplace.

Orbit Assay matches labs that want to run an experiment in space with the providers that fly them. Every booking (a lab takes a slot on a provider's flight) comes with ops work: a spec both sides agree on, a check that the sample survives the flight, a cargo manifest for the provider, a brief and a mission page for the lab. Here each booking runs through a loop of agents that does that work. People only make the decisions.

We don't write those documents and pages by hand, and we don't prompt agents one by one. We engineer the loops that produce them: an agent does a job, machines check it, an independent agent judges it, and the work goes around again until it passes.

## The booking loop

| Agent | Works for | Writes | Checked by |
|---|---|---|---|
| Booking spec writer | both sides | `spec/mission.spec.md`, `out/mission.json` | `mission-json` check, then the lab approves and the provider confirms |
| Flight analyst | lab | `out/analysis.json` | `analysis` check recomputes the period, orbit count, launch azimuth and sample limits |
| Manifest writer | provider | `out/manifest.json` | `manifest` check against the sample and the flight timeline |
| Lab liaison | lab | `out/client-brief.md` | `brief` check, then the brief reviewer |
| Page builder | lab | `site/mission.config.js` | `config-matches` and screenshot checks, then the page evaluator |
| Page evaluator | lab | a verdict | can send the page back with fixes |
| Brief reviewer | lab | a verdict | can send the brief back with fixes |
| Release manager | ops | `out/release-notes.md` | `release` check, then ops approves the deploy |

The spec comes first and gates everything: once the lab and the provider sign it off, the analyst, the manifest writer and the liaison start in parallel. The page waits for the analysis, the evaluators wait for what they judge, and the release waits for all of it.

Three loops run inside each other:

1. **Verify loop**, inside every card. The agent works in its own git worktree. Then the loop checks the scope, runs the card's checks and sends the failures back to the same agent, up to three tries.
2. **Evaluator loop**. An agent that did not build the work judges it and either passes it or sends it back with fixes, up to two rounds.
3. **Human loop**. Gates and questions wait in the inbox for the side that owns the answer: lab, provider or ops. A send-back reaches the agent with the person's own words.

The marketplace is the outer loop: every new booking starts a run.

Each loop has the four properties of a well-built loop:

- **State across runs.** `board.json`, `inbox.json` and `ledger.jsonl` live on disk, and a crashed run resumes where it stopped.
- **Checked by something other than the agent.** The checks in `checks/` recompute the numbers (Kepler period, launch azimuth, manifest against the sample) and screenshot the page. Evaluators never judge their own work.
- **Bounded cost.** Each card and each run has a budget, cheap models handle work a check can catch, and the number of iterations is capped.
- **People step in only at decisions.** Each decision is one click in the control pane or one CLI command, with the files it rests on cited.

## Permissions

- Each role has its own tool allowlist (`tools:` in `agents/*.md`). A tool call that would change something and is not on the list is refused.
- A PreToolUse hook (`hooks/scope-guard.mjs`) blocks Write and Edit calls outside the card's scope before they happen, including writes through the shared page assets.
- When the agent finishes, the loop throws away any other change outside the scope, however it was made.
- Agents never deploy. Ops approves the deploy in the inbox, then the loop runs it.
- Agent sessions run clean: no user plugins or hooks, no MCP servers, no saved sessions.

## Run it

```sh
node loops/bin/loops.mjs start loops/bookings/OA-0418.json --mock --serve   # scripted agents, no tokens
node loops/bin/loops.mjs start loops/bookings/OA-0418.json --serve          # real agents through claude -p
node loops/bin/loops.mjs start --booking bk_ab12cd --serve                   # a booking made in the marketplace
open http://127.0.0.1:4317                                                  # control pane
node loops/bin/loops.mjs status
node loops/bin/loops.mjs approve <run> <item> [answer]
node loops/bin/loops.mjs reject <run> <item> "what to change"
node loops/bin/loops.mjs run <run>                                          # resume a stopped run
```

Real agents need Claude Code (`claude`) signed in. Models per role, budgets and the deploy command are set in `loops.config.json`. Screenshot checks use headless Chrome.

Mock mode makes two deliberate mistakes so you can watch the loops close: the analyst's first orbital period is wrong (the check catches it), and the page builder's first accent colour clashes with the page (the evaluator sends it back).

`--booking` takes a booking made in the marketplace (`POST /api/bookings`), reads it and its plan from `planner/data/cache/`, and writes the loop's own booking file to `loops/bookings/`.

The sample booking `bookings/OA-0418.json` is option `opt_3` from the planner's saved result: a free-flyer with a return capsule from Vandenberg, 15 days at 520 km, landing in Utah. The lab and the provider are fictional.

## First real run

5 December 2026, booking OA-0418, with real agents: Sonnet for the spec, the page and the page evaluator, Haiku for the rest.

- 8 agents, 5.9 minutes, $0.76 in total.
- Every card passed its checks on the first try, and both evaluators passed.
- The agents put 27 questions to the lab, the provider and ops. Among them:
  - the flight is estimated at about $450,000, against the lab's $150,000 budget;
  - the planner's period of 95.1 min differs from Kepler's 94.88 min at 520 km;
  - the page template hard-coded "Splashdown" for a landing on land and labelled simulated camera feeds "Live".

  Both template problems have been fixed since.
- The page is live at https://orbit-assay-oa-0418.vercel.app.

## Files

- `bin/loops.mjs`: the CLI
- `lib/engine.mjs`: the scheduler and the three loops
- `lib/runner.mjs`: launches one agent (`claude -p`, stream-json) or a scripted one
- `lib/prompt.mjs`: builds each agent's brief from its role, skills, card, the upstream handoffs and the human decisions
- `lib/git.mjs`: one worktree per card, then a merge into the run's main branch
- `lib/store.mjs`, `lib/server.mjs`: run state on disk and the control pane API
- `lib/intake.mjs`: turns a marketplace booking into a loop booking
- `agents/`: roles; `skills/`: shared know-how; `pipelines/booking.json`: the loop graph
- `checks/`: the verifiers; `hooks/`: the scope guard; `pane/`: the control pane
- `runs/` (not in git): one folder per run with `board.json`, `inbox.json`, `ledger.jsonl`, `workspace/` (its own git repo, one merge per card) and `cards/<id>/` (prompts, transcripts, check output)

## Space factory skills

A card's `skills` list can name any skill in `loops/skills/` or in the space-factory plugin (`plugins/space-factory/skills/`; `.claude/skills` in the repo points there): space UI and data, flight physics and operations, hardware and robotics, demand, market research and reviews. The plugin packages these skills, its agents and these loops for other space, hardware and robotics startups; see `plugins/space-factory/README.md`.

## Two more loops on the same engine

A pipeline can set `intro` (what its agents are part of) and `context` (repo files copied read-only into the workspace as `context/`).

**Flight review** (`pipelines/flight-review.json`): is the flight a lab picked right for its payload? It takes a booking file, like the booking loop.

```sh
node loops/bin/loops.mjs start loops/bookings/OA-0418.json --pipeline flight-review --serve
```

| Card | Role | Skills | Checked by |
|---|---|---|---|
| `trajectory` | trajectory-analyst | trajectory-check | `checks/trajectory.mjs`: period, speed, orbit count, launch azimuth, J2 nodal regression, sun-synchronous flag, ground-track shift, deorbit range |
| `environment` | environment-analyst | cabin-environment | `checks/environment.mjs`: sourced phases, worst cases not below the planner's metrics, margins against the sample's limits, `within_limits` |
| `quote` | cost-analyst | flight-cost-model | `checks/quote.mjs`: 12 % fee, 20/60/20 payments, per-sample arithmetic, totals that grow and per-sample prices that do not, budget flag, closeness to the planner's estimate |
| `qualify` | qualification-engineer | hardware-qualification, robotic-ops | `checks/sections.mjs` |
| `review` | flight-reviewer, evaluates `environment` | cabin-environment | sends the envelope back with fixes |
| `decision` | flight-decision-writer | honesty | `checks/sections.mjs`, then the lab's gate: fly on it or find another flight |

**Idea review** (`pipelines/idea-review.json`): the market research and the review skills as a loop, ending in a plan the founders pick from.

```sh
node loops/bin/loops.mjs start loops/inputs/idea-orbit-assay.json --pipeline idea-review --serve
```

`market` (space-market-research, at least 8 sources) runs next to `rfs` and `judge`; `office-hours` and `diligence` build on the market research; `critic` evaluates the market research and sends it back when a number has no source; `plan` (improvement-plan) waits for all of them, and the founders' gate closes the run. Every output is checked by `checks/sections.mjs` for required sections, word limits and sources.

Neither loop has a `--mock` script yet; they run with real agents. The checks were tested on correct and deliberately broken outputs.

## More loops to come

The next two:

- **Listing loop** for the supply side: a provider lists a flight; agents verify the vehicle data, compute the environment it offers and publish the listing for labs to book.
- **Rematch loop** when a flight slips: agents rerun the planner for every affected booking and offer each lab the next-best slot to approve.
