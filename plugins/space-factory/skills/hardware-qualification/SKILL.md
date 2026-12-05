---
name: hardware-qualification
description: "Check that a payload or experiment hardware is ready to fly: requirements traced to tests, environmental test levels from the launch vehicle, margins, interfaces with the provider, failure modes and safety reviews. Use for: is this hardware flight-ready, test plan, qualification checklist, what tests does the provider need."
allowed-tools: Read, Grep, Glob, Bash
---

# Hardware qualification

Hardware is flight-ready when every requirement has evidence, not when it works on the bench. Turn the provider's requirements and the sample's needs into a verification matrix, plan the tests from the real vehicle levels, and keep the evidence next to each line.

## 1. Requirements and verification matrix

List every requirement with an ID: the provider's interface rules, the vehicle's environments, and the lab's own success criteria. Give each a method (test, analysis, inspection or demonstration), the evidence file and a status. Nothing without a method; nothing passed without evidence.

## 2. Environmental tests

Levels come from the launch vehicle's payload user's guide (the maximum predicted environment, MPE) and the provider's rules. Common practice, in the style of NASA GSFC's GEVS: acceptance at MPE, qualification at MPE + 3 dB for longer, protoflight at MPE + 3 dB for acceptance duration.

| Test | When it applies |
|---|---|
| Random vibration, sine sweep | always; compare grms with the sample's limit |
| Shock (SRS) | separation and landing shock |
| Thermal cycling or thermal vacuum | always; range = predicted ± margin |
| Pressure and leak | sealed cartridges and anything with fluids |
| EMC | anything powered |
| Offgassing, flammability, toxicity | crewed vehicles (NASA-STD-6001 style) |

## 3. Margins and budgets

- Structural factors of safety per the provider, typically 1.25 on yield and 1.4 on ultimate for tested metallic parts (NASA-STD-5001 style).
- Mass margin of at least 10 to 20 % early in design, shrinking as parts are measured. Power and data budgets get margins too.

## 4. Interfaces

Write an interface control document with the provider: mounting, envelope, mass and centre of mass, power, data, thermal path, and handover and late-load timing. Every number appears in both the ICD and the matrix.

## 5. Failure modes and safety

- An FMEA lists each failure mode, its effect on the sample and the vehicle, how it is detected, and the mitigation. Single points of failure are listed separately.
- Crewed vehicles: containment levels for hazardous materials and phased safety reviews with the provider (Phase 0/I/II/III on the ISS).

## Output

`out/qualification.json`: `{ "requirements": [{ "id": "R-012", "text": "…", "method": "test", "evidence": "tests/vibe-2027-01-10.pdf", "status": "open|pass|fail" }], "tests": [{ "name": "random vibration", "levels": "MPE+3dB, 2 min/axis", "source": "vehicle user guide rev …" }], "margins": {...}, "fmea": [...], "open_items": [...] }`. A check counts open items and fails the card while any blocking item is open.
