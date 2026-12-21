# FSM Architect

**Design. Simulate. Solve.**

A premium logic-puzzle game in which every level is a practical engineering
job. You build a Finite State Machine on a visual canvas — states, events,
guards, actions — and submit it to a deterministic simulator that judges
**behavior, not graph similarity**. Any topology that behaves correctly earns
full marks; the game never shows a reference solution.

See [`docs/SPECIFICATION.md`](docs/SPECIFICATION.md) for the full game design
and technical specification (the `.docx`/`.pdf` in `docs/` contain the
complete document including the 100-level campaign appendix and UI mockups).

## Quick start

```bash
npm install
npm run dev       # dev server on http://localhost:5173
npm test          # Vitest unit suite (runtime / compiler / verifier / levels)
npm run build     # typecheck + production build
```

## What's implemented (spec §19 roadmap)

- **Phase 1 — Runtime foundation** ✅
  Pure TypeScript EFSM model (`src/fsm/model`), graph compiler
  (`src/fsm/compiler`) that folds flow paths through Action/Condition nodes
  into guarded transitions, and a deterministic runtime (`src/fsm/runtime`)
  with a virtual clock, event queue, timers, bounded variables, whitelisted
  declarative actions (never `eval`), and reproducible traces.
- **Phase 2 — Editor vertical slice** ✅
  `@xyflow/react` canvas with custom dark-graphite nodes, typed ports,
  orthogonal wires with True/False branches, palette (click or drag to place),
  inspector with action/guard editors, undo/redo, duplicate, delete,
  Space/middle-drag pan, minimap, autosave (localStorage + Zod validation).
- **Phase 3 — Simulator** ✅
  Scenario runner with trace playback (play/pause/step/scrub/speed), live
  variable/output inspection, clickable trace timeline, behavioral contract
  verifier (`src/simulator/verifier`) with diagnostics that explain
  observed-vs-expected without prescribing wiring, and 1,000-point scoring
  (correctness 400 · edge 150 · recovery 150 · safety 150 · efficiency 100 ·
  structure 50). Safety violations cap the score below 500.
- **Phase 4 — First levels** ✅
  Certification 01 *Basic Operations* (levels 1–10) and Certification 02
  *Conditional Logic* (levels 11–20: payload guards, variables, chained
  conditions) fully authored — briefs, catalogs, acceptance criteria, hints,
  hidden behavioral contracts. Tests prove every level is solvable and that
  alternate topologies pass. Editor panels collapse into toggleable drawers
  on narrow screens.
- **Certification 03 — Industrial Automation** ✅ levels 21–30: multi-stage
  sequences, quality gates with reject/rework loops, and safety interlocks,
  each proven solvable by behavioral reference tests.
- **Certification 04 — Time & Scheduling** ✅ levels 31–40: virtual-clock
  timers throughout — hold-open delays, exit countdowns, inactivity
  watchdogs, retry backoff with attempt limits, and staged shutdowns.
- **Certification 05 — Data & Memory** ✅ levels 41–50: declared variables
  with exact-value contracts — balances, combination progress, occupancy
  and stock counters, lockout streaks, dual fuel meters, and a running
  sensor average tracked as a signed balance.
- **Certification 06 — Fault Tolerance** ✅ levels 51–60: watchdogs,
  escalating reconnect backoff, redundant cooling, blockage recovery
  attempts, thermal disconnects, elevator rescue, pump isolation,
  inspection-failure suspension, sensor-disagreement fallback, and
  severity-classifying self-recovery.
- **Certification 07 — Complex Systems** ✅ levels 61–70: shared-resource
  coordination inside one EFSM — a two-lane intersection with clearance
  timing, a robot-fleet dispatcher, a two-car elevator bank, factory
  station routing, triage allocation with critical preemption, demand-band
  pump networks, priority baggage sorting, a three-stage conveyor mine,
  multi-zone climate allocation, and a distributed two-cell facility.
- **Certification 08 — Advanced Control** ✅ levels 71–80: priority dispatch
  with per-class pending slots, operator override interlocks, weakest-first
  battery balancing, railway crossing sequencing, a robotic cell with zone
  pauses and an inspected e-stop restart, capacity-priority power shedding,
  gas-band mine ventilation with evacuation latching, a sensor-gated furnace
  startup sequence, single-reservation autonomous intersection control with
  emergency revocation, and power-grid fault isolation with tie-line feed.
- **Certification 09 — Systems Engineering** ✅ levels 81–90: a both-ready
  production handshake, distributed warehouse arbitration with ack watchdog
  resends, a constraint-tripping chemical plant, a two-truck mining fleet
  sharing one loader, life-support alarm prioritization with silence
  escalation, crane/yard capacity coordination, redundant power with
  anti-flap dwell, three synchronized factory cells, severity-based
  emergency dispatch with preemption and escalation, and an epoch-checked
  partition-tolerant control network.
- **Certification 10 — Master Engineer** ✅ levels 91–100: integrated
  capstones composing earlier patterns under adversarial load — an
  autonomous underground mine, a container port with berth scheduling, a
  smart-city grid shedding streetlights before signals, a buffered mineral
  pipeline, hospital power with UPS ride-through, a priority-shedding
  regional grid, a multi-failure industrial complex with independent
  recoveries, a single-bore tunnel network with evacuation, a three-load
  resource arbitrator with aging escalation, and the full master systems
  integration challenge (power phases, quality rework, brownout, global
  e-stop). The campaign is complete: 100 levels, 10 certifications.
- **Sandbox Laboratory** ✅ — freeform bench with manual event injection,
  customizable signals (edit sandbox variables/outputs/initial values),
  JSON graph import/export, and full editing support shared with campaign
  levels.
- **Inspection Mode (§4.3)** ✅ — bounded state-space exploration with
  coverage, reachable-transition, variable, failure-trace and statistics
  tabs (opened from the top bar or the results modal).
- **Editing support (§7.7)** ✅ — undo/redo, multi-select, copy/paste,
  duplicate, lock position, align/distribute, automatic layout, node search
  (Ctrl/Cmd+K), quick-add on canvas double-click, right-click context menus,
  autosave. Wire ports validate type compatibility at drop time (§7.3);
  invalid connections explain themselves.
- **Issue taxonomy (§10.6)** — unreachable states, never-entered states,
  unhandled events, deadlocks/stalls, budget-exhausting loops, timer errors,
  resource conflicts, ambiguous guards and excessive complexity.
- **Actions (§8.5)** — set output, set variable, increment/decrement, emit
  event, start/cancel timer, reserve/release resource, record result, log.
- **Phase 5 — Presentation polish** partial: signal-palette styling per the
  art bible, wire flow animation during simulation, canvas vignette and
  ambient particles, node placement animation, synthesized UI sounds with
  layered volume control (WebAudio, no assets), reduced-motion support,
  high-contrast theme and text scaling. Menu/campaign/briefing screens
  included; per-level difficulty bands and constraint lists shown.
- **Multi-instance scheduler (§9.7)** ✅ — `src/fsm/runtime/concurrent.ts`
  runs several compiled machines on one virtual clock with a fixed
  deterministic priority order, broadcast events, and a shared resource table
  whose conflicts are recorded per instance. Covered by
  `src/fsm/concurrent.test.ts`.
- **Phases 6–7** (submachines, community) — partial; the campaign itself is
  complete with all ten certifications playable (100 levels). Submachine
  nodes (§8.9), the PixiJS particle layer (§15.4) and Playwright e2e/visual
  regression tests (§15.7) are not implemented; signal effects use DOM/CSS
  and the unit suite (Vitest, 26 files) covers the runtime, compiler,
  verifier, persistence and level contracts.

## Architecture

```
src/
├── app/          screens (menu, campaign, briefing), settings store
├── components/   icon set + logo
├── editor/       canvas, nodes, wires, store, palette, inspector, playback, results
├── fsm/
│   ├── model/    types, guard evaluation, action summaries
│   ├── compiler/ flow graph → EFSM transitions + diagnostics
│   └── runtime/  deterministic session executor + traces
├── simulator/
│   └── verifier/ behavioral contracts, scoring, coverage
├── levels/       certification metadata + Certification 01 definitions
├── persistence/  versioned storage (progress, graphs, settings)
└── effects/      synthesized UI sounds
```

Four data products stay separate (spec §16): the editor graph, the compiled
machine, the hidden level contract, and recorded traces.

## Testing

`npm test` runs the Vitest suite (node environment) covering runtime
determinism, timers, budgets, compiler validation (ambiguity, zero-time
loops, reachability), the full verifier and scoring model, end-to-end level
solvability across all ten certifications — including negative tests proving
faulty machines fail with diagnostic-only feedback — plus graph-file
validation, live-diagnostics store tests, state-space exploration and the
extended action set.
