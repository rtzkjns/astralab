# Market research: B2B space, robotics and lab services

Orbit Assay, researched on 5 December 2026 with web search. Sources are at the end. Figures marked "aggregator" come from secondary sites and must be checked before they go in front of an investor. "Assumption" means no source was found.

## The idea in one line

A marketplace where labs book experiment slots on real flights (rides, as in Uber) and capacity in space labs (stays, as in Airbnb), with agent loops doing the work around each booking: spec, compatibility, manifest, integration paperwork and results.

## Buyer and job

- **Buyers:** university and institute labs paid by grants (NIH, NSF, NASA, ESA), and pharma and materials R&D groups. Scout finds them in NIH RePORTER, NSF awards and OpenAlex papers on simulated microgravity, clinostats and random positioning machines.
- **Job:** fly a sample in microgravity for seconds to weeks, often with return, and have it back in the lab fast enough to measure.
- **Today:** a lab finds an implementation partner or a flight programme (ISS National Lab solicitations, NASA Flight Opportunities), then spends months on integration, safety reviews and manifests. Assumption: 12 to 24 months from first contact to flight for the ISS. The planner uses 180 days as the minimum integration lead time.

## Supply

| Segment | State in December 2026 | Source |
|---|---|---|
| ISS | Planned retirement in 2030. NASA has to decide soon whether a commercial station will be ready or the ISS must be extended, and its transition plan was in flux in May 2026. Research capacity is declining as facilities are decommissioned. A budget proposal cut the ISS by $508M and reduced crew size. | GAO-26-107805; Payload op-ed; Payload 2025 roundup |
| Commercial stations | Vast Haven-1 is pitched as a bridge, with eight payload facilities; Starlab and others follow. Operators say running a station is very expensive. | ISS National Lab; Kratos |
| Return capsules | Varda has flown five missions and returned four capsules (aggregator). Its FAA Part 450 licence of June 2025 covers W-series returns without a licence per mission; the FAA still oversees each flight. Its first return request was denied in September 2023 and approved in February 2024. | New Space Economy (aggregator); AIAA; TechCrunch |
| Other capsules | Mostly before their first full return: ATMOS Phoenix 1 flew in April 2025 with Phoenix 2 not done; Inversion Arc first flight expected in 2026; Outpost first reentry planned for 2027; The Exploration Company's Mission Possible (June 2025) without a verified recovery; Space Forge ran a furnace above 1000 °C in orbit; SpaceX placed a return capsule in orbit in June 2026; a Dream Chaser free flight targeted for late 2026. | New Space Economy (aggregator) |
| Rideshare to orbit | SpaceX Transporter: $350,000 for up to 50 kg to sun-synchronous orbit, then $7,000 per kg (February 2026). It started at $5,000 per kg. Small payloads pay the 50 kg minimum, about $35,000 per kg for 10 kg. | New Space Economy; Payload |
| Launch marketplaces | Precious Payload's Launch.ctrl lets satellite operators book launches, insurance, licensing and ground stations, with launchers such as Rocket Factory Augsburg, Maritime Launch and Exos listed. It serves satellites, not experiments with return. | SatNews; Via Satellite |
| In-space robotics | Starfish Space raised more than $100M in April 2026 and holds a $54.5M Space Force contract. One aggregator says no GITAI arm has yet worked on a free-flying spacecraft. | GeekWire; Built In; Space Bandits (aggregator) |

## Analogs in lab services and robotics

| Company | Model | Lesson |
|---|---|---|
| Scientist.com (formerly Assay Depot) | Research-services marketplace. Tried a $250,000 a year pharma subscription, then fees on suppliers; since 2015 free for both sides with a 5 % cut of closed deals, sold through pharma procurement. | Discovery alone did not sell. Procurement integration and a small take rate did. |
| Science Exchange | B2B marketplace for outsourced research, more than $60M raised. Its CEO says enterprise customers move from a take rate to a subscription. | Large buyers want contracts, compliance and catalogs more than a fee per deal. |
| Strateos, Emerald Cloud Lab | Remote robotic labs. Strateos moved to on-site private cloud labs in 2023; cloud labs are expensive, with long contracts, and mostly serve industry. | Academic labs cannot pay for their own staff and a cloud lab. Automation sells as on-site infrastructure. |
| B2B robotics in general | Integration is the bottleneck: each deployment risks becoming a consulting project. Sales cycles are long, hardware needs financing, and robots as a service needs service, uptime and fleet support. | Win a narrow, valuable task and own the whole workflow. |

## Bottlenecks

| # | Bottleneck | Type | Can software fix it? |
|---|---|---|---|
| 1 | Few flights with return; ISS capacity shrinking toward 2030 | supply, physics | No. It can only fill what exists. |
| 2 | Months of integration, safety reviews, manifests and paperwork for every experiment | coordination | Largely |
| 3 | Labs do not know which platform fits their science (seconds or weeks of microgravity, return, loads) | information | Yes |
| 4 | Price opacity: no public prices for capsules or stations, and rideshare minimums punish small payloads | money, information | Partly: estimates, and pooling small payloads into one slot |
| 5 | Grants and procurement are slow; flights are booked a year or more ahead | money, habit | Partly: match early, plan around grant dates |
| 6 | Reentry licensing (FAA Part 450) and payload safety reviews | regulation | Partly: prepare documents; nobody but the regulator grants licences |
| 7 | Hardware qualification, and autonomous operation where no crew is aboard | hardware, robotics | Partly: plans, checks, digital twins |
| 8 | A lab flies rarely, so a marketplace habit is hard to form | habit | Partly: bring demand to each flight instead of waiting for it |
| 9 | A few providers hold most of the capacity | supply | No |

## Comparison with Orbit Assay

| Bottleneck | Orbit Assay today | Evidence in the repo | Missing |
|---|---|---|---|
| 2 coordination | Loops turn a booking into a spec, analysis, manifest, brief, page and release, with gates for the lab, the provider and ops | `loops/`, the real run in `loops/README.md` | The provider's own documents: interface control and safety data |
| 3 information | The planner ranks platforms with 14 checks on real data | `planner/`, `planner/DATA_SOURCES.md` | Validation with real labs |
| 4 price opacity | Fare = ride + stay + return + 12 % fee, all labelled estimates | `planner/lib/market/` | One real provider price |
| 5 slow procurement | Scout matches labs to rides before their grants end | `planner/lib/scout/` | Signed pilots |
| 8 low frequency | Scout brings demand to a ride and shows providers the demand held | Scout console | Proof that labs reply |
| 6, 7 regulation and hardware | Skills draft qualification and robotic-ops plans; the flight-review loop checks a flight against a payload | `plugins/space-factory/`, `loops/pipelines/flight-review.json` | Acceptance by a provider or regulator |
| 1, 9 supply | Not touched | none | Partnerships with capsule operators |

## Verdict

- The wedge is bottleneck 2, the work around each flight. Software and agent loops really remove it, and it grows with launch cadence, which is the RFS on abundant space access.
- The weakest assumption: providers will let a marketplace sell their capacity and accept its paperwork. Precious Payload shows launchers do list on a marketplace; nobody has shown it yet for experiments with return.
- The analogs say a pure take-rate marketplace for rare, high-touch purchases stalls, and the winners sell into procurement and become the system of record. Plan enterprise contracts with pharma and agencies next to the 12 % fee.

## Three tests before building more

1. Ask 20 labs found by Scout for a deposit or a letter of intent for a matched slot. Pass: 3 say yes.
2. Ask 3 providers or integrators for one real price and slot. Pass: one quote replaces an estimate.
3. Run one real booking end to end through the loops with a provider's actual documents. Measure hours saved against their current process.

## Sources

- GAO-26-107805, ISS transition: https://www.gao.gov/products/GAO-26-107805
- Payload, op-ed on the microgravity research gap: https://payloadspace.com/op-ed-congress-must-act-to-prevent-gap-in-microgravity-research/
- Payload, commercial stations 2025 wrapped: https://payloadspace.com/clds-2025-wrapped/
- ISS National Lab, commercial LEO platforms: https://issnationallab.org/?p=60375
- Kratos, commercial station era: https://www.kratosdefense.com/constellations/articles/entering-the-commercial-space-station-era
- New Space Economy, reentry companies (July 2026, aggregator): https://newspaceeconomy.ca/2026/07/29/which-global-reentry-vehicle-companies-are-building-the-return-economy/
- AIAA, FAA approves unlimited Varda reentries (June 2025): https://aiaa.org/2025/06/26/faa-approves-varda-space-for-unlimited-space-reentries/
- TechCrunch, Varda's first reentry approval (February 2024): https://techcrunch.com/2024/02/14/varda-space-industries-finally-gets-approval-to-bring-its-drug-manufacturing-spacecraft-back-to-earth/
- New Space Economy, SpaceX rideshare pricing (February 2026): https://newspaceeconomy.ca/2026/02/27/spacex-rideshare-pricing-as-of-february-2026-what-it-costs-whats-included-and-how-buyers-budget-a-mission/
- Payload, SpaceX raises rideshare prices: https://payloadspace.com/spacex-increases-rideshare-prices
- SatNews, Precious Payload and Maritime Launch: https://satnews.com/2022/12/09/precious-payload-allies-with-maritime-launch-adds-canadas-1st-commercial-spaceport-to-the-launch-ctrl-marketplace-for-smallsat-interests/
- Via Satellite, Arkisys and Precious Payload: https://www.satellitetoday.com/in-space-services/2022/11/16/arkisys-and-precious-payload-partner-to-enable-hosted-payload-launches/
- GeekWire, Starfish Space raises more than $100M (2026): https://www.geekwire.com/2026/starfish-space-raises-more-than-100m-to-scale-up-its-satellite-servicing-missions/
- Built In, Starfish Space Series B: https://builtin.com/articles/starfish-space-raises-100m-series-b-20260409
- Space Bandits, GITAI profile (aggregator): https://spacebandits.io/startups/gitai
- Inc., Scientist.com history and model: https://www.inc.com/michelle-cheng/2018-inc5000-scientist-drug-research.html
- Scientist.com, marketplaces and value propositions: https://www.scientist.com/blog/online-marketplaces-and-multiple-value-propositions
- Science Exchange: https://en.wikipedia.org/wiki/Science_Exchange_(company)
- Outsourcing-Pharma, Strateos shifts to on-site cloud labs (2023): https://www.outsourcing-pharma.com/Article/2023/04/24/strateos-shifts-strategy-to-on-site-cloud-labs
- The Scientist, cloud labs and remote research: https://www.the-scientist.com/how-cloud-labs-and-remote-research-shape-science-71734
- Bessemer, lessons from robotics founders: https://www.bvp.com/atlas/seven-lessons-from-founders-building-robotics-businesses-set-to-scale
- The Robot Report, why RaaS needs more than a subscription: https://www.therobotreport.com/why-raas-needs-more-than-a-subscription-model/
- Scale VP, observations on robotics startups: https://www.scalevp.com/blog/from-lab-to-value-observations-on-robotics-startups
