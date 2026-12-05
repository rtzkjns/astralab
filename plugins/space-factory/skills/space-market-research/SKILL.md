---
name: space-market-research
description: "Research a B2B market in space, hardware, robotics or lab science: who buys and how they buy today, the bottlenecks and challenges that block them, the analog companies that tried, and a point-by-point comparison of an idea against those bottlenecks. Every number has a source or the label assumption. Use for: market research, bottlenecks, challenges, competitive landscape, compare our idea with the market, is there demand, B2B space, robotics, lab services."
allowed-tools: Read, Write, Grep, Glob, WebSearch, WebFetch
---

# Space market research

Build the picture from the buyer's workflow, not from a market-size headline. A top-down "trillion-dollar space economy" tells a founder nothing about whether one lab manager will sign.

## 1. The buyer and the job

Name the buyer (title, organisation type, where the money comes from), the job in one sentence (for example "fly a 2 kg sample for four weeks and have it back in the lab within 48 hours"), how they do it today, and what that costs in money, months and people.

## 2. Supply, demand and money

- **Supply:** who flies or operates (launchers, stations, return capsules, aircraft, drop towers, robot makers, cloud labs), their cadence, published prices, and capacity limits.
- **Demand:** count buyers from the bottom up, from public records: grants (NIH RePORTER, NSF, ESA, JAXA), papers (OpenAlex), past flight manifests (ISS National Lab, NASA Flight Opportunities). In Orbit Assay, Scout already does this (`planner/lib/scout/`).
- **Money:** who pays (a grant, corporate R&D, a government contract), the payment terms, and how long one purchase takes.

## 3. Bottlenecks and challenges

Write each as a claim with evidence and a date, and sort it by type: physics and hardware, regulation and safety, money and procurement, information and coordination, people and habit. Software removes coordination and information problems and part of the money ones. Say which ones it cannot touch.

## 4. Analogs

Find companies that tried the same shape (marketplace, broker, integrator, tooling) in this market and in adjacent ones. For each: the model, what worked, what failed and the lesson. Two analogs that failed teach more than ten that raised money.

## 5. Compare the idea

A table: bottleneck, whether the idea removes it, reduces it or does not touch it, the evidence in the product, and what is missing. Then the three riskiest assumptions, each with the cheapest test that would settle it.

## Rules

- Every number has a source link and a date, or the label "assumption".
- Prefer primary sources: agency reports (GAO, NASA OIG), company announcements, regulators (FAA licences), price pages. Treat aggregator blogs as leads to verify.
- Put the date of the research at the top: this field moves every month.
- No flattery. A bottleneck the idea does not touch is said plainly.

## Output

`out/market.md` with these sections: Buyer and job, Supply, Demand, Money, Bottlenecks, Analogs, Comparison, Risky assumptions, Sources. Under 1200 words.

The December 2026 research for Orbit Assay is in `orbit-assay-2026-12.md` next to this file. Start from it and update what has moved.
