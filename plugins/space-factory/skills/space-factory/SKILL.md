---
name: space-factory
description: "Start here for any space, hardware, robotics or lab-marketplace task: picks the right space-factory skill, agent or loop pipeline. Use for: which skill should I use, help with a space startup, a hardware or robotics project, what can the space factory do."
allowed-tools: Read, Grep, Glob
---

# Space factory

Skills, agents and loops for building space, hardware and robotics products, taken from Orbit Assay (a marketplace where labs book experiments on real flights). Pick by the job:

| Job | Skill | Agent |
|---|---|---|
| Show the Earth, orbits, trajectories and the real day and night | earth-globe | space-ui-engineer |
| Decide, compute and label the numbers on screen | telemetry-values | space-ui-engineer |
| Environment inside the spacecraft by flight phase, margins against the sample's limits | cabin-environment | flight-engineer |
| Fetch real data: launches, orbital elements, space weather, launch weather, research demand | space-data-apis | space-ui-engineer |
| What a spacecraft is, where it is now, how high and how fast, when it passes over | spacecraft-lookup | flight-engineer |
| Track a flight during the mission and recheck the position at any time | position-tracking | flight-engineer |
| Check and predict a trajectory: launch direction, orbit, ground track, deorbit and landing | trajectory-check | flight-engineer |
| Price a flight by order size | flight-cost-model | flight-engineer |
| Is the hardware ready to fly | hardware-qualification | robotics-engineer |
| Run a robot or an autonomous payload safely | robotic-ops | robotics-engineer |
| Find labs that will need a flight and draft the offer | lab-demand-scout | lab-scout |
| Market, bottlenecks, analogs, compare the idea | space-market-research | market-analyst |
| Partner office hours, RFS fit, investor memo, hackathon score, what to fix first | yc-office-hours, rfs-match, investor-diligence, hackathon-judge, improvement-plan | idea-reviewer |
| Make agents do recurring work in checked loops | loop-engineering | none, it is the engine |

Loop pipelines that use these skills live in `loops/pipelines/` of the Orbit Assay repo: `booking` (a booked slot to a live mission page), `flight-review` (is this flight right for this payload) and `idea-review` (market research and partner-style reviews to an improvement plan). See loop-engineering.

## Rules every skill shares

- Numbers come from data or documented physics. Estimates say "estimate", simulated screens say "simulated", samples say "sample".
- Recheck every computed number a second, independent way before it is shown or handed off.
- Agents draft; people send, sign, deploy and spend.
- No real company logos or branding. A provider named in an output is not a partner unless a contract says so.
- Keys stay on the server and in `.env`, never in a browser, a commit or an agent prompt.
