---
name: visual-qa
description: How to judge the mission page from its screenshots.
---

The screenshots are at three moments: `p0.04` just before liftoff, `p0.45` in orbit with the experiment running, `p0.97` with results ready.

Check, in this order:
1. Identity: booking id, lab name, provider, platform, launch and landing names match the spec.
2. Story: the globe shows the launch site at the start, the orbit in the middle, the landing site at the end; landing words match the landing kind (Touchdown on land, Splashdown at sea).
3. Honesty: the telemetry says Simulated; the results note says the results are predictions and the feeds are simulated.
4. Craft: nothing clipped, overlapping or unreadable; no blank panels; colours consistent with the house palette (blue flight path, gold landing).

Verdict: `fail` only for a concrete problem the page builder can fix in `site/mission.config.js`, one instruction per problem. Score out of 10.
