---
name: lab-demand-scout
description: "Predict which labs will need a flight soon and with which conditions (altitude, temperature, pressure, microgravity time, return), match them to upcoming rides, and draft a short outreach for a person to send. Use for: who needs this flight, find labs for this ride, outreach drafts, demand forecast."
allowed-tools: Read, Grep, Glob, Bash, WebSearch, WebFetch
---

# Lab demand scout

Labs rarely search for a flight on the day they are ready to fly. The scout notices earlier, works out when a lab will need a flight and what conditions it needs, and checks whether a ride already on the schedule fits. If one does, it drafts a short note: "saw what you're working on, we have a flight soon that fits, want to look?"

The scout drafts. A person reviews and sends. Never send anything yourself.

In Orbit Assay this skill is built into the product as Scout (`planner/lib/scout/`, spec `planner/SCOUT.md`, console `public/scout.html`): it reads NIH RePORTER, NSF awards and OpenAlex, scores leads 0 to 100 and drafts offers a person approves. Use its API (`GET /api/scout/labs`, `GET /api/scout/for-ride/:id`) before deriving anything again. The method below is how to build the same in another product.

## 1. Collect signals

Strongest first. Every signal needs a source you can cite: a URL, or an internal record path.

| Signal | Where | What it tells you |
|---|---|---|
| Ran the planner but did not book | `planner/data/cache/plans/*.json` (`result.input.experiment`, `result.spec`) with no matching booking in `planner/data/cache/bookings/` | exact requirements, and that they are already looking |
| Booked before | `planner/data/cache/bookings/` | flight cadence and the next likely run |
| Says it plans to fly | lab or company site, press release, conference talk | intent and rough timing |
| Funding for microgravity or space research | NSF awards (`api.nsf.gov/services/v1/awards.json?keyword=`), NIH RePORTER (`api.reporter.nih.gov/v2/projects/search`), ESA and national agency calls | start date and budget |
| Ground work that needs gravity removed | arXiv (`export.arxiv.org/api/query`), Crossref (`api.crossref.org/works`), patents | topic and maturity |
| Hiring for it | public job posts that mention microgravity, flight hardware or payload integration | hardware is being built |

Use public, professional information only. Nothing behind a login, no personal contact data scraped from private sources, no guessing at people's emails.

## 2. Turn the work into flight requirements

Map what the lab does to the conditions it needs. Take numbers from the lab's own words or the planner's spec when they exist; otherwise use these starting points and label them as assumptions.

| Kind of work | Microgravity time | Temperature | Pressure | Return | Other |
|---|---|---|---|---|---|
| Protein crystal growth | days to weeks | 4 to 22 °C, stable to ±1 °C | pressurized | within 48 to 72 h, upright, cold chain | vibration under the platform's quiet limit |
| Alloy solidification, furnaces | hours to days | furnace to about 1,000 °C inside a sealed cartridge | either | not time-critical | power and heat rejection |
| Cell and tissue biology | days to weeks | 37 °C incubation, then +4 °C or −80 °C | pressurized | fast, often under 48 h | CO2 and humidity control |
| Fluids, foams, combustion | minutes to hours | ambient | either | optional | a sounding rocket or drop tower may be enough |
| Radiation and materials exposure | weeks to months | wide swings are the point | vacuum, outside | yes | known orbit and dose |

## 3. Predict when they need it

- **Ready date.** The earliest date the experiment could fly. Take the funding start date or the stated milestone, then add typical preparation time: 3 to 6 months for an existing apparatus, 6 to 12 months for a new cartridge, 12 to 24 months for new flight hardware. A lab that ran the planner is ready about now.
- **Decision deadline.** For a ride this is launch minus the handover cutoff for its unit, minus about 3 weeks for the lab to get internal approval. Cutoffs: ISS L−30 days (cold late load L−2 days), orbital rideshare L−60 days, suborbital L−7 days.
- **Need window.** From the ready date to about 9 months after it. Reach out when a fitting ride's decision deadline falls inside the window and is at least 3 weeks away.
- **Confidence.** Add up the evidence and keep the weights in the output so they can be tuned: planner run 0.4, stated intent 0.3, current funding 0.15, recent paper or patent 0.1, hiring 0.05. Cap the total at 1.0.

## 4. Match a ride

Never decide fit yourself. Use the marketplace:

- Upcoming rides with free slots: `GET /api/rides?has_slots=1`.
- Fit for this lab: run the planner with its requirements (`POST /api/plan`), or reuse its saved plan, and keep only options whose `compatibility` passes.
- If nothing fits, put the lab on a watchlist with the condition that would trigger outreach, for example "≥7 days of microgravity, return ≤72 h, +4 °C stowage".

## 5. Draft the note

The draft is short and casual, specific, and honest. Write three or four sentences: what you noticed, the ride and the conditions that matter to them, one question, and the real deadline.

> Hey Dr. Sato, saw your group's preprint on lysozyme crystals grown with less convection. We have a free-flyer leaving Vandenberg on 28 Feb with 14 days of microgravity at 18 to 24 °C, and your samples would be back in your lab within 48 hours. That looks close to what your setup needs. Want the details? The handover cutoff is 18 Feb.

- Name one real signal and link it in the record, not in the note.
- Use the ride's actual date, site and conditions from the API. No adjectives about the ride.
- No prices unless the planner gave them, and then say they are estimates.
- One note per lab per ride, at most one a month, and stop for good if they say no.
- Every note ends up in front of a person, with its evidence, before it is sent.

## 6. Output

`out/prospects.json`:

```json
[{
  "lab": "…", "contact_role": "PI", "signals": [{ "kind": "planner_run", "source": "planner/data/cache/plans/pl_….json" }],
  "requirements": { "microgravity_days": 14, "temp_c": [18, 24], "pressure": "pressurized", "return_h": 48, "assumed": ["temp_c"] },
  "ready_date": "2027-01-15", "need_window": ["2027-01-15", "2027-10-15"],
  "confidence": 0.7, "weights": { "planner_run": 0.4, "funding": 0.15, "paper": 0.1, "hiring": 0.05 },
  "match": { "ride_id": "…", "option_id": "…", "decision_deadline": "2027-02-18" },
  "action": "draft" | "watch",
  "draft": "out/outreach/<lab-slug>.md"
}]
```

## 7. Close the loop

Record what happened to each note: replied, booked, ignored or opted out. Once a month, compare predicted confidence with what happened and adjust the weights. A scout whose "0.8" labs book less often than its "0.5" labs is miscalibrated: fix the weights before you send more.
