---
name: robotic-ops
description: "Plan and verify automated or robotic payload operations in flight: command sequences as specs, rehearsal on a digital twin, interlocks, fault detection and recovery, command windows and confirmation from telemetry. Use for: write the ops sequence, can this run unattended, FDIR table, rehearse before upload."
allowed-tools: Read, Grep, Glob, Bash
---

# Robotic operations

Most experiments on free-flyers run unattended: a furnace heats, a pump moves fluid, an arm swaps samples. Nobody can walk over and fix it, and a command sent at the wrong moment can ruin the sample. Every sequence is therefore a spec, rehearsed on a twin, guarded by interlocks, and confirmed by telemetry.

## 1. The sequence is a spec

Write the operation as a state machine with numbered steps. Each step has a precondition, a command, an expected telemetry change with a tolerance and time limit, and a step to go to on success and on failure. Version it; the uploaded sequence is exactly the reviewed version.

## 2. Rehearse on the twin

Run the sequence on a simulator of the payload (thermal, power and mechanical model, with the robot's kinematics if there is an arm) before upload. Compare the expected telemetry with the twin's. Inject the faults from the FDIR table and check that each one ends in a safe state. For arms, check joint limits, collisions in the twin and force limits.

## 3. Interlocks

Hardware or software conditions that block a command: heater only when the cartridge is sealed and below its limit, motion only with doors closed, nothing that exceeds the power budget of the current orbit phase.

## 4. Fault detection, isolation and recovery (FDIR)

| Fault | Detected by | Isolation | Response |
|---|---|---|---|
| Over-temperature | two sensors over the red limit, or a fast rise | heater circuit | heater off, safe mode, downlink |
| Stuck actuator | no position change within the time limit | that axis | stop, retry once, then safe mode |
| Lost link | no ground contact for N orbits | – | continue the stored plan, or hold safe |
| Watchdog | software heartbeat missed | processor | reboot into safe mode |

Every fault maps to exactly one response, and safe mode is always reachable.

## 5. Command windows and confirmation

- Uploads go in ground station passes from the position-tracking skill; time-tagged commands run outside passes.
- Every command is acknowledged, and telemetry must show its effect within the step's time limit.
- Irreversible commands (release, cut, fire, vent) need two steps, arm then execute, and a person's approval in the inbox.

## 6. Logs

Keep a command log with who approved, when, the sequence version and the telemetry that confirmed it. That log answers what happened to the sample.

## Output

`ops/sequence.json` (the state machine), `ops/fdir.json` (the table above), `ops/rehearsal.json` (twin runs, injected faults and results). The check fails if a fault has no response, if any step lacks an expected telemetry change, or if the uploaded version differs from the rehearsed one.
