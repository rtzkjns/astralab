---
name: improvement-plan
description: "Turn the judges' and partners' verdicts into a ranked plan of improvements: each with the change, the owner area in the repo, the time it takes, what it raises and how to verify it, plus what to cut. Use for: what should we improve, next steps after review, prioritize fixes before the deadline."
allowed-tools: Read, Grep, Glob, Bash
---

# Improvement plan

Reviews are only useful if they become a short list someone can execute. Read the outputs of the other review skills (`out/office-hours.md`, `out/rfs-match.md`, `out/judge.md`, `out/diligence.md`) and the repo, then write the plan.

## Each improvement

- **Problem:** quote the review it comes from.
- **Change:** what concretely changes, in one or two sentences.
- **Where:** the area and its owner from `AGENTS.md` (planner, landing, mission, loops). A change in someone else's area is flagged.
- **Effort:** in hours.
- **Raises:** which criterion or risk it moves, and from what to what.
- **Verify:** the test, check, screenshot or number that proves it is done.

## Order and cuts

Rank by impact divided by hours, then fit the list to the time left before the deadline. Name at least one thing to stop doing or remove: a plan that only adds is not a plan. Anything that needs a user conversation or real data goes first, because building is fast and evidence is slow.

## Output

`out/improvements.md`: a ranked table, the cut list, and the first three actions to start now.
