---
name: flight-cost-model
description: "Predict what a flight costs for a given order size (mass, volume, units, power, crew time, cold stowage, return), with batch effects, the marketplace fee and the payment schedule. Use for: quote this order, price per sample, what if they send 10, cost when launch gets 100x cheaper."
allowed-tools: Read, Grep, Glob, Bash
---

# Flight cost model

Every number traces to a source: the planner's catalog, a provider's quote, or an assumption written down. The model never makes up a price. Quotes are estimates until a provider confirms them, and they say so.

## Sources

- `planner/lib/catalog.js`, the `cost` field of each platform: `low`, `estimate`, `high`, `ref_mass_kg`, `per_kg_above` and `basis`. The ISS model uses about $20,000/kg up, $40,000/kg down and about $130,000 per crew hour as widely reported, plus an implementation partner fee. Verify before quoting.
- `planner/MARKET.md`: the 12 % marketplace fee, payments of 20 % at booking, 60 % at handover and 20 % at delivery, and the units (middeck locker, 1U box, capsule slot, cold stowage).
- A provider's own quote always beats the catalog. Record it with its date.

## The order size

| Dimension | Unit | Notes |
|---|---|---|
| Mass up | kg | include the cartridge and packaging |
| Mass down | kg | return is often priced higher than ascent |
| Volume | litres or standard units | a 1U box is a 10 cm cube; a middeck locker is about 57 L and up to about 25 kg |
| Power | W, and Wh over the run | unpowered is cheaper |
| Crew time | hours | ISS only |
| Thermal | +4 °C, −80 °C stowage | and the late-load handover |
| Samples and flights | count | a campaign of several flights |

## Price

```
platform = estimate + per_kg_above · max(0, mass_up − ref_mass_kg)     (or the ISS model)
extras   = return_kg · down_rate + crew_h · crew_rate + cold_stowage + power
subtotal = max(minimum_charge, platform + extras) · (1 − batch_discount)
price    = subtotal + integration_fee
lab_pays = price · (1 + 0.12)            split 20 / 60 / 20
```

- The batch discount is a marketplace policy, not physics. Until the team sets it, use and label: 2 to 4 samples on one flight −10 %, 5 or more −20 %, a campaign of 3 or more flights −15 % on later flights.
- Show the low and high bands from the catalog, not only the estimate.

## Required outputs

1. A quote table for several order sizes, for example 1, 2, 5 and 10 units, or 0.25, 1, 5 and 25 kg: total, price per sample, and the marginal cost of one more.
2. The break-even against a dedicated flight or a larger unit.
3. A sensitivity line: which input moves the price most.
4. The abundant-access case for the YC RFS: scale the launch share of the price by 1/10 and 1/100 and show what dominates afterwards (usually integration, operations and return).

## Checks

Recompute the table with a script. Totals must grow with order size, and price per sample must not grow. Every line cites its source or assumption. Anything over the lab's budget (`spec.budget_usd`) is flagged to the lab as a question, never hidden.

## Output

`out/quote.json`: `{ "currency": "USD", "basis": [...], "rows": [{ "size": "…", "total": 0, "per_sample": 0, "low": 0, "high": 0 }], "fee": 0.12, "payments": [0.2, 0.6, 0.2], "assumptions": [...], "over_budget": false }`
