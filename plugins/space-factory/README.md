# Space factory

A Claude Code plugin that turns Claude into a team for space, hardware and robotics startups, plus the loop engineering that runs that team on real work. It is built from Orbit Assay, a marketplace where labs book experiments on real flights. Everything here was used or written for that product, so it works on real data, not toy examples.

## Install

In Claude Code:

```
/plugin install space-factory --marketplace rtzkjns/orbit-assay
```

On older versions: `/plugin marketplace add rtzkjns/orbit-assay`, then `/plugin install space-factory@orbit-assay`. To try it without installing: `claude --plugin-dir plugins/space-factory`. Inside the Orbit Assay repo the skills load on their own: `.claude/skills` points here.

Start with the `space-factory` skill. It routes any task to the right skill, agent or loop.

## Skills

| Area | Skills |
|---|---|
| Space UI and data | `earth-globe` (3D Earth, real Sun, trajectories), `telemetry-values` (every on-screen number, its real source, the demo model, units and labels), `space-data-apis` (Launch Library 2, CelesTrak, NOAA SWPC, Open-Meteo, Space-Track, OpenAlex, NIH, NSF and more, with caching and fallbacks), `spacecraft-lookup` (what a spacecraft is, where it is, how high and fast, passes) |
| Flight physics and operations | `trajectory-check`, `cabin-environment`, `flight-cost-model`, `position-tracking` |
| Hardware and robotics | `hardware-qualification`, `robotic-ops` |
| Demand | `lab-demand-scout` (find labs that will need a flight, draft the offer; drafts only) |
| Market and reviews | `space-market-research` (bottlenecks, analogs, comparison; includes the December 2026 research for Orbit Assay), `yc-office-hours`, `rfs-match`, `investor-diligence`, `hackathon-judge`, `improvement-plan` |
| The factory | `loop-engineering` (verify, evaluator and human loops; how to write pipelines and checks), `space-factory` (the router) |

## Agents

`flight-engineer`, `space-ui-engineer`, `robotics-engineer`, `lab-scout`, `market-analyst` and `idea-reviewer`. Each one names the skills it uses and what it must check before it reports.

## Loops

The skills also run inside loops: agents do the cards, machine checks recompute their numbers, an independent evaluator sends work back, and people decide only at gates. The engine and pipelines live in `loops/` of the Orbit Assay repo:

| Pipeline | Cards | Gate |
|---|---|---|
| `booking` | spec, analysis, manifest, brief, mission page, page evaluator, brief reviewer, release | lab approves the spec, provider confirms the slot, ops deploys |
| `flight-review` | trajectory, cabin environment, quote by order size, qualification, environment reviewer, go or no-go | the lab decides whether to fly |
| `idea-review` | market research, RFS match, office hours, diligence, judge, market critic, improvement plan | the founders pick what to do |

```sh
node loops/bin/loops.mjs start loops/bookings/OA-0418.json --pipeline flight-review --serve
node loops/bin/loops.mjs start loops/inputs/idea-orbit-assay.json --pipeline idea-review --serve
```

## Use it for another startup

1. Install the plugin.
2. Copy `loops/` from the Orbit Assay repo. It needs Node and the `claude` CLI.
3. Write a pipeline for the work that repeats most, one role file per card and one check per output. The loop-engineering skill shows how.

## Rules every skill keeps

- Numbers come from data or documented physics. Estimates say "estimate", simulations say "simulated", samples say "sample".
- Every computed number is rechecked a second way.
- Agents draft; people send, sign, deploy and spend.
- No real company logos or branding, and named providers are not partners.
