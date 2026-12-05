---
name: rfs-match
description: "Match an idea against YC's Requests for Startups (Winter 2027 list), score the fit, quote the RFS line it answers and suggest the reframe that fits best. Use for: RFS matching, which RFS fits, is our RFS link thin, reframe for YC."
allowed-tools: Read, Grep, Glob, WebSearch, WebFetch
---

# RFS match

A thin link to an RFS is worse than none: judges notice when a product is dressed up to fit. Score honestly, quote the partner's own words, and say what would make the fit real.

## The Winter 2027 list

| RFS | Partner | The ask in short |
|---|---|---|
| Startups in a World of Abundant Space Access | Ankit Gupta | Launch cost per kg is about to fall 100× or more as Starship flies often. Start now the companies whose business models don't quite work today but will then. Open-ended. |
| The $15-an-Hour Expert | Brad Flora | AI that turns ordinary workers into experts instead of replacing them. |
| Robots Made in America | Diana Hu | Robot hardware and its supply chain built in the US, including parts like magnets and batteries. |
| LLMs That Write Well | Jared Friedman | Models that write with voice and style, which labs optimizing for code won't prioritize. |
| Plaid for Government Benefits | Gustaf Alströmer | Verify income, household and residency once and reuse it everywhere, against AI-forged documents. |
| Wall Street for the Physical Buildout | Brad Flora | Financing instruments for robots, GPU clusters and data centers. |
| Vertical Foundation Models | Diana Hu | Specialized foundation models for manufacturing, energy and biology. |
| AI for City Hall | Gustaf Alströmer | Permits, plan review and zoning checks done by AI, starting with permits. |
| Data Center Supply Chain | Jared Friedman | Non-obvious bottlenecks in the data-center buildout beyond GPUs, power and electricians. |
| AI for the Air-Gapped Economy | Brad Flora | AI that runs inside buildings with no internet: deployment tooling and accreditation. |
| Own Your Intelligence | Jon Xu | Companies owning their models: improving them on their own data and running them where they choose. |

Check ycombinator.com/rfs for the current wording before quoting, and quote it exactly.

## Score each plausible RFS

- **3, direct:** the RFS describes this product or its market in so many words.
- **2, strong:** the product is a clear instance of what the RFS asks for, explained in one sentence.
- **1, adjacent:** the link needs a paragraph.
- **0, thin:** the link is a buzzword.

For the top three, give the exact RFS sentence the product answers, why it scores that, and the reframe: one sentence that states the product in the RFS's terms without changing what it does. Add what evidence would raise the score: a user quote, a number, a demo moment.

## Orbit Assay

The fit is to Abundant Space Access. Today's flights are scarce and expensive, so labs fly rarely. When launches are 100× cheaper, the bottleneck moves from the rocket to the work around each flight: matching, specs, compatibility, manifests, integration and results. A marketplace whose operations run as agent loops is built for that volume. Say this with numbers from the loops: minutes and dollars per booking.

## Output

`out/rfs-match.md`: a table of the top three with score, quote and reframe, followed by the recommended framing and the evidence still missing.
