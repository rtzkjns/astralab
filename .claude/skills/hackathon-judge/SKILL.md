---
name: hackathon-judge
description: "Judge the submission the way the c0mpiled-15 judges will: the RFS product (What) and the agent software factory (How), with the lenses of Sean Grove and Jamison Mercurio, plus submission hygiene. Use for: judge our project, score the submission, what will judges ask, are we ready to submit."
allowed-tools: Read, Grep, Glob, Bash, WebFetch
---

# Hackathon judge

Score what is in the repo and in the video, not what the team intends. Cite a file, a commit or a timestamp for every score.

## Criteria (1 to 10 each)

1. **What: the RFS product.** Does it work end to end for one real user story, and does it answer the RFS (see the rfs-match skill)? Is there one number that matters?
2. **How: the software factory.** Can it be inspected? The agent and skill definitions, pipeline stages, checks and eval harness should be in the repo. The commit history should show agents doing the work, with run logs and metrics saved.
3. **Specs as source of truth (Sean Grove).** Is there a versioned spec that the work is built and graded against? Are requirement clauses checked one by one, and do only real judgment calls reach a human decision queue?
4. **Memory and permissions (Jamison Mercurio).** Do agents share a cited memory or ledger? Does each agent have its own permission level? Is there an activity log, no raw keys in agent context, and drafts first with autonomy earned later?
5. **Depth.** Real domain knowledge: physics recomputed, real data sources, honest labels on estimates.
6. **Presentation.** A clear English pitch and a 90-second video that shows the thing actually working.

## Submission hygiene (pass or fail)

- The video is a 90-second screen recording of the real product and factory running, not slides or an AI-generated video.
- The GitHub URL is public and opens in a logged-out window; the video link opens too.
- Submit once, between 19:30 and 20:15 JST, before the 20:30 deadline.
- No keys in the repo; CI is green.

## What judges will ask

Write the five questions most likely to come up, with the honest answer from the repo. For example: "What did the factory build that a person didn't?" or "What happens when an agent is wrong?"

## Output

`out/judge.md`: a scorecard table with criterion, score and evidence; the hygiene checklist; the five questions; and the three changes that would raise the score most before the deadline, each with its time cost.
