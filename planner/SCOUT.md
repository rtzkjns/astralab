# Scout and the lab app: shared spec

Two additions to the marketplace in `MARKET.md`:

- **Scout:** reverse marketing. Instead of waiting for labs and providers to find us, an agent finds them. It reads public research and launch data, picks out the labs that already need a flight, matches each one to a real upcoming ride, explains why, and drafts an offer. A person approves every message before it goes out. It finds providers the same way and shows how much demand we already hold for each.
- **Lab app:** the client side, a mobile-first installable web app (PWA) at `/app/`. A lab signs up, describes its experiment, gets matched, books and follows its trip. An invite link from Scout opens the app with the lab and its research already filled in.

**The growth loop:** Scout finds a lab, a person approves the offer, the lab opens the invite in the app, requests a ride and books it, the provider accepts, and the booking's ops run through `loops/`. Every step uses the APIs that already exist; the new parts are the lead finding, the invite and the app.

## Honesty and ethics (shown in the UI)

- **What leads contain:** only public, professional information: the researcher's name as published, the institution, and titles, dates, amounts and links of papers and grants. No email harvesting or scraping of personal pages, and no contact details we were not given.
- **Outreach:** drafts are labelled "AI draft". Nothing is sent automatically. A person approves the draft, then sends it from their own mail, and marks it sent here. Rejected leads stay rejected.
- **Numbers:** scores are deterministic and documented (`score_parts`). Prices and dates come from the engine and the rides API, never from the model.
- **Sources:** every source is cited with a link and a fetch time. Saved samples are used offline and flagged as samples.

## Owners

| Files | Owner |
| --- | --- |
| `lib/scout/**`, `lib/clients/**`, `test/scout*.test.js`, `samples/scout_*.json`; after the marketplace integration finishes: the scout and application routes in `server.js` and a "Scout" section in `DATA_SOURCES.md` | scout backend agent |
| `public/scout.html`, `public/scout.js`, `public/scout.css` | scout UI agent |
| `public/app/**` (index.html, app.css, main.js, manifest.webmanifest, sw.js, icons) | lab app agent |
| nav entries in `market.js`, cross-page links, README and AGENTS docs | final integration agent |

## Sources

The scout backend saves one real response of each to `samples/` for offline mode:

- **OpenAlex works**, free, no key; send `mailto` only if a generic address is configured, never a personal one. Example: `https://api.openalex.org/works?search=simulated%20microgravity&filter=from_publication_date:2025-01-01&per-page=50&select=id,doi,title,publication_date,authorships,cited_by_count,abstract_inverted_index,primary_location,topics`. Also search for "clinostat", "random positioning machine", "microgravity" crossed with crystallization, two-phase flow, organoid, bone loss and solidification. The last author (or the corresponding author when flagged) is the lab head; take the institution from the authorship.
- **NIH RePORTER v2**: `POST https://api.reporter.nih.gov/v2/projects/search` with `advanced_text_search` "microgravity" or "spaceflight" or "simulated microgravity", fiscal years 2025 and 2026. Use the contact PI, organization, award amount, project title and abstract, and the project URL `https://reporter.nih.gov/project-details/<appl_id>`.
- **NSF awards**: `https://api.nsf.gov/services/v1/awards.json?keyword=microgravity&dateStart=01/01/2024&printFields=id,title,awardeeName,awardeeCity,awardeeStateCode,piFirstName,piLastName,fundsObligatedAmt,startDate,expDate,abstractText`. Titles starting "ISS:" are NSF–CASIS station awards. Award URL: `https://www.nsf.gov/awardsearch/showAward?AWD_ID=<id>`.
- **Providers:**
  - launch providers from the marketplace rides (Launch Library 2 cache; never call it again);
  - a curated host catalog: ISS implementation partners, return-capsule companies, suborbital, parabolic, sounding-rocket and drop-tower operators. Use names and public website URLs only, no claims of partnership.
- **Caching and limits:** cache each source on disk under `data/cache/scout/` for 12 h. Timeout 15 s, User-Agent `orbit-assay-scout (hackathon demo)`, at most 3 requests in parallel per source. With `OA_OFFLINE=1` use the samples.

## Lead model

```json
{ "id": "lab_<hash>", "kind": "lab", "name": "Arun Sharma", "institution": "Cedars-Sinai Medical Center", "country": "US",
  "experiment_class": "tissue-chips|cell-biology|fluids|materials|crystallization|combustion|physics|other",
  "summary": "Organ chips of heart and other tissues to model inflammaging in microgravity",
  "evidence": [ { "type": "grant|paper|award", "source": "NIH RePORTER", "title": "...", "date": "2026-..", "amount_usd": 1184098, "url": "https://..." } ],
  "signals": { "uses_simulated_microgravity": true, "flew_before": false, "funding_usd": 1184098, "latest": "2026-07-01", "papers": 2, "grants": 1 },
  "needs": { "microgravity": "weeks", "return_required": true, "temperature": "37 °C incubation", "basis": "rules from the abstract" },
  "fit": { "platform": "orbital-return|iss|suborbital|parabolic|drop-tower|sounding-rocket", "stay_id": "kibo", "ride": RideSummary|null, "est_total_usd": 310000, "why": ["...", "..."] },
  "score": 87, "score_parts": { "intent": 30, "funding": 20, "recency": 15, "fit": 22 },
  "outreach": { "subject": "...", "body": "...", "label": "AI draft", "invite_url": "/app/?invite=lab_<hash>" },
  "status": "new|approved|sent|replied|rejected" }
```

Provider leads use `{ "kind": "provider", "id": "prov_<slug>", "name", "type": "launch|capsule|iss-partner|suborbital|parabolic|sounding-rocket|drop-tower", "website", "evidence": [...], "capacity": { "rides_next_6_months": 4, "next_ride": RideSummary|null }, "demand": { "matching_labs": 23, "est_value_usd": 4100000 }, "score", "outreach", "status" }`.

**Scoring** (deterministic, total 0–100):
- **intent:** up to 35, for using simulated microgravity, a spaceflight mention, or an earlier ISS or NSF–CASIS award
- **funding:** up to 25, active grant amount on a log scale
- **recency:** up to 15
- **fit:** up to 25, how well the needs fit a platform with a real ride before the lead's likely deadline

**Classes and needs** come from rules on the title and abstract, or from OpenAI with a strict JSON schema when `OPENAI_API_KEY` is set:
- crystallization and materials solidification: weeks, return required
- tissue chips and cell biology: days to weeks, 37 °C, return required
- two-phase flow and combustion: seconds to minutes, so parabolic flight or the drop tower is enough
- fundamental physics: depends on the work, from minutes to weeks

## API

- `GET /api/scout/summary` returns KPIs: labs found, total active funding, by class, by platform, providers, and the outreach pipeline counts.
- `GET /api/scout/labs?class=&platform=&min_score=&q=&limit=` returns `{ "updated_at", "sources": [...], "total", "leads": [Lead] }`, sorted by score.
- `GET /api/scout/labs/:id` returns `{ "lead": Lead, "plan_request": PlanRequest }`, a request prefilled from the lead's research that the app and `/api/plan` can use.
- `GET /api/scout/for-ride/:rideId` returns `{ "ride", "leads": [Lead] }`: the labs that best fit this one slot (destination, duration, return, dates). This is how we find **the** lab for an unsold slot.
- `GET /api/scout/providers` returns `{ "leads": [ProviderLead] }`.
- `POST /api/scout/leads/:id/action` takes `{ "action": "approve|reject|mark_sent|mark_replied|reset", "outreach"?: { "subject", "body" } }` and returns the Lead. State lives in `data/cache/scout/state.json`.
- `POST /api/applications` takes `{ "lab": { "name", "institution", "role", "email"? }, "experiment": { ...PlanRequest subset }, "source": "app|invite|web", "lead_id"? }` and returns 201 with Application. Lengths are limited and input sanitised. Stored in `data/cache/applications/`.
- `GET /api/applications` returns `{ "applications": [...] }`, newest first.

## Lab app (`/app/`)

- **Platform:** mobile-first at 375–430 px, centred in a phone-width column on desktop. Installable: the manifest has name, short_name, theme and background colours, standalone display and PNG icons (192 and 512, generated with `node:zlib`, no dependencies), plus an apple-touch-icon. `sw.js` caches the shell; the API stays network-first.
- **Look:** the marketplace tokens (navy, accent, Figtree with Michroma labels), in a native-app style: large tap targets, bottom tab bar, bottom sheets, a big primary button, a safe-area inset. Respects reduced motion.
- **Onboarding:** on first run the lab gives its name, institution and role (email optional). This POSTs `/api/applications` and is remembered in `localStorage`.
  - `?invite=<lead_id>` loads `/api/scout/labs/:id` and shows "We found your work on …" with the evidence. It prefills the lab and the experiment, and the lab confirms.
- **Tabs:**
  - **Home:** a big "Where does your experiment need to go?" field (the Uber "Where to?"), suggested labs, a strip of next rides with slots, and space weather now in one line.
  - **Request:** short form, then "Finding your ride" with the plan steps, then matches with fare, ETA and fit, then Book. Use `POST /api/plan` and `GET /api/plan/:id/matches`, then `POST /api/bookings`.
  - **Trips:** this lab's bookings with status, milestones, "Watch your ride" (`trip.html?plan=..&option=..&back=/app/`) and the policy.
  - **Account:** the lab profile, the application status, and "Install the app" hints.
- **States and safety:** empty, loading and error states. Every API string is escaped.

## Checks

- `cd planner && OA_OFFLINE=1 node --test test/` passes.
- Screenshots: `node tools/shot.js` at 1440 wide and 390 wide (the app at 390x844), with zero console errors. Run the invite path from a real lead to a booking with `tools/cdp.js`.
- Stop servers and Chrome by PID. Don't commit.
