---
name: investor-diligence
description: "Write the seed investor's diligence memo on the idea: market from the bottom up, why now, business model, moat, unit economics, risks and kill criteria. Use for: VC view, investor memo, would a VC fund this, diligence."
allowed-tools: Read, Grep, Glob, WebSearch, WebFetch
---

# Investor diligence

Write the memo a seed partner writes after the first meeting. Every number gets a source or the label "assumption". The memo ends with a decision, not a summary.

## Sections

1. **One line:** who pays, for what outcome.
2. **Why now:** the change that opens the window. For Orbit Assay, launch cost per kg falling by orders of magnitude, so more flights than labs can easily use.
3. **Market, bottom up:** the number of buyers × flights per buyer per year × price per flight, for today and for the abundant-access case. Show the arithmetic. Never use a top-down "1 % of a $X B market".
4. **Business model:** take rate (12 % in `planner/MARKET.md`), payment terms (20/60/20), who carries launch-delay risk, and gross margin after operations.
5. **Unit economics:** the cost to serve one booking. Use the loops' measured numbers (minutes and dollars per booking from `loops/README.md`) against the hours of human operations they replace.
6. **Moat over time:** the network between labs and providers, flight-environment and outcome records nobody else has, and becoming the system of record for experiment flights. Say which of these is real today.
7. **Risks:** launch slips, concentration on a few providers, export control (ITAR and EAR) for some payloads, payload safety, and labs flying too rarely to form a habit.
8. **Kill criteria:** what result in the next 90 days would mean stop. Example: fewer than 3 of 20 contacted labs agree to a paid pilot.
9. **Decision:** invest, pass, or track, with the one fact that would change it.

## Output

`out/diligence.md`, under 700 words, in these sections.
