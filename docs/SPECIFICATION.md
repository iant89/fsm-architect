# FSM ARCHITECT
## Game Design & Technical Specification

**Tagline:** Design. Simulate. Solve.

**Document Version:** 1.0 — Concept Baseline  
**Date:** December 20, 2026  
**Platform:** Web / Desktop  
**Technology:** React + TypeScript  
**Campaign:** 100 Levels  
**Simulation Model:** Deterministic Extended Finite State Machine (EFSM)

---

# Table of Contents

1. Executive Summary
2. Product Vision & Design Pillars
3. Core Gameplay Loop
4. Game Modes & Navigation
5. Visual Direction & Art Bible
6. Branding & Iconography
7. FSM Designer — Canvas & Interaction Specification
8. Node Types & Logic Model
9. FSM Runtime & Execution Semantics
10. Simulator, Verification & Diagnostics
11. Simulation UX & Trace Playback
12. Scoring, Mastery & Progression
13. Campaign Structure — 100 Levels
14. Level Authoring Standard
15. Technical Architecture
16. Data Model & Runtime Contracts
17. Performance, Reliability & Security
18. Accessibility, Audio & Feedback
19. Development Roadmap & Acceptance Gates
20. Risks & Mitigations
21. Release Definition & Success Criteria
22. Appendix A — Complete 100-Level Campaign
23. Appendix B — UI Mockups & Visual References

---

# 1. Executive Summary

## 1.1 Concept

FSM Architect is a premium logic-puzzle game in which every level presents a practical programming or automation task.

The player builds a finite state machine (FSM) on a visual canvas, connects nodes, configures transitions and actions, and submits the design to a deterministic simulation and behavioral verification system.

The game teaches state-based reasoning through progressively demanding engineering challenges rather than conventional coding exercises.

## 1.2 Player Promise

Think like a developer, design like a systems engineer, and prove that your machine behaves correctly.

## 1.3 Core Differentiator

The game evaluates **behavior, not graph similarity**.

Multiple machine topologies may satisfy the same contract. The player is never shown an optimal solution graph.

Instead, the simulator identifies violated requirements and observable failures without prescribing the correct wiring.

## 1.4 Target Experience

A premium engineering workstation featuring:

- A tactile visual node editor.
- Magnetic port connections.
- Automatically routed wires.
- Interactive signal particles.
- Live FSM simulation.
- Detailed diagnostics.
- Reproducible failure scenarios.
- A 100-level engineering campaign.
- Progressive introduction of advanced systems concepts.

---

# 2. Product Vision & Design Pillars

## 2.1 Engineering Over Syntax

Players manipulate:

- States.
- Events.
- Conditions.
- Guards.
- Actions.
- Timers.
- Variables.
- Counters.
- Transitions.
- Submachines.

The machine is the product; the graph is its design.

## 2.2 Behavioral Correctness

A submission is judged against an independently authored behavioral contract and test suite.

Structurally different but behaviorally equivalent machines must be accepted.

## 2.3 Learn Through Diagnosis

The simulator explains:

- What failed.
- When it failed.
- Which requirement was violated.
- What the machine actually did.
- What the expected behavior was.

It must not reveal the reference topology or exact corrective wiring.

## 2.4 Readable Complexity

The interface must remain understandable as graphs become larger.

Provide:

- Visual hierarchy.
- Automatic wire routing.
- Grouping.
- Minimap.
- Graph search.
- Trace playback.
- Inspection tools.
- Submachines.

## 2.5 Premium Presentation

The interface should feel like a purpose-built engineering product inside a high-quality game.

Use considered motion, layered surfaces, cinematic transitions, responsive sound, and restrained visual effects.

---

# 3. Core Gameplay Loop

Every level follows five stages.

### 1. Brief

Read the job description and understand:

- Desired end result.
- Required operational steps.
- Available inputs.
- Available outputs.
- Constraints.
- Acceptance criteria.

### 2. Design

Drag nodes onto the canvas, configure them, connect ports, and arrange the graph.

The editor assists with snapping, routing, alignment, and validation.

### 3. Simulate

Run the machine against predefined scenarios and generated edge cases.

Inspect:

- State changes.
- Events.
- Variable values.
- Timers.
- Outputs.
- Signal paths.

### 4. Diagnose

Review:

- Failures.
- Warnings.
- Coverage.
- Trace timelines.
- Reproducible scenarios.

Replay failing scenarios directly on the player's graph.

### 5. Refine and Submit

Revise the machine and submit it for scored evaluation.

Earn certification progress and optional mastery challenges.

---

# 4. Game Modes & Navigation

## 4.1 Campaign

The primary progression system.

- 100 levels.
- 10 engineering certifications.
- 10 levels per certification.
- Increasing mechanical complexity.
- Progressive introduction of new node types.

## 4.2 Sandbox / Laboratory

An unrestricted environment for building and testing custom FSMs.

Features:

- Manually injected events.
- Configurable variables.
- Custom machines.
- Simulation controls.
- Graph import/export.
- No campaign scoring requirements.

## 4.3 Inspection Mode

A post-run analysis environment displaying:

- State coverage.
- Transition coverage.
- Unreachable nodes.
- Never-fired transitions.
- Variable history.
- Failure traces.
- Runtime statistics.

## 4.4 Challenge Mode (Future)

Optional restrictions and challenges:

- Node budgets.
- No-timer challenges.
- 100-cycle reliability tests.
- Injected faults.
- Maximum transition counts.
- Restricted node types.

Challenge constraints must be separate from the base correctness score.

## 4.5 Main Navigation

Main Menu → Campaign → Certification → Job Briefing → Engineering Workstation → Simulation / Results → Next Level.

---

# 5. Visual Direction & Art Bible

## 5.1 Primary Direction

Premium technical workstation.

The visual language combines:

- Warm ivory engineering canvas.
- Fine, low-contrast grid.
- Dark graphite interface chrome.
- Floating inspector panels.
- Restrained teal signal accents.
- Amber and red diagnostic states.
- Layered depth and subtle environmental motion.

## 5.2 Canvas

Primary background:

`#F4F3EF`

Features:

- Fine graph grid.
- Optional dot-grid mode.
- Soft vignette around the edges.
- Subtle parallax.
- Restrained ambient particle field.

Grid contrast must never compete with node labels or wire paths.

## 5.3 Interface Chrome

Primary interface surface:

`#252B32`

Use:

- Thin neutral borders.
- Soft elevation shadows.
- Consistent typography.
- Clear hover states.
- Clear selected states.
- Clear keyboard-focus states.

## 5.4 Signal Palette

| Color | Meaning |
|---|---|
| Teal | Active or valid signals |
| Blue | Information and events |
| Amber | Conditions and warnings |
| Violet | Actions and processing |
| Red | Faults and forbidden outcomes |
| Gray | Inactive elements |

Color must always be paired with labels or iconography.

## 5.5 Motion Principles

Motion communicates cause and effect.

Do not constantly animate nodes or make the entire canvas float.

Animate meaningful interactions:

- Node placement.
- Selection.
- Connection.
- Event propagation.
- Transition execution.
- Validation.
- Errors.
- Completion.

## 5.6 Accessibility

Support:

- Reduced-motion mode.
- Color-independent status indicators.
- Scalable text.
- Keyboard navigation.
- High-contrast mode.
- Adjustable effects intensity.

---

# 6. Branding & Iconography

## 6.1 Game Title

**FSM ARCHITECT**

## 6.2 Tagline

**DESIGN. SIMULATE. SOLVE.**

## 6.3 Logo Concept

A compact geometric graph emblem consisting of four or five connected circular nodes forming an abstract A/FSM network.

The mark should:

- Remain legible at small sizes.
- Use a clean technical outline.
- Support a teal-to-violet accent.
- Work independently of the wordmark.

## 6.4 Icon System

Use a consistent outline icon family for node types, tools, status indicators, diagnostics, and campaign navigation.

Each node type must have a distinct silhouette and color.

Suggested symbols:

| Node | Symbol |
|---|---|
| State | Rounded rectangle / circle |
| Start | Play / entry marker |
| Condition | Diamond |
| Event | Pulse / lightning |
| Action | Gear / bolt |
| Terminal | Stop / end ring |
| Timer | Hourglass |
| Variable | Data cylinder |
| Submachine | Nested graph |

---

# 7. FSM Designer — Canvas & Interaction Specification

## 7.1 Canvas Model

An effectively unbounded 2D workspace.

Features:

- Pan.
- Zoom.
- Grid snapping.
- Minimap.
- Selection rectangle.
- Alignment guides.
- Grouping.
- Bookmarks.
- Optional automatic layout.

## 7.2 Node Placement

Nodes can be inserted by:

- Dragging from the node palette.
- Double-clicking the canvas.

New nodes should:

- Appear with a short scale/fade entrance.
- Snap to the grid.
- Remain responsive with large graphs.

## 7.3 Ports and Connections

Nodes expose typed input and output ports.

Dragging from an output creates a provisional wire.

Compatible ports magnetically attract within a configurable snap radius.

Invalid type combinations must be rejected with an explicit explanation.

## 7.4 Wire Routing

Use orthogonal A* routing.

Routing should account for:

- Inflated node obstacles.
- Bend penalties.
- Crossing penalties.
- Preferred routing corridors.
- Route caching.

Only affected connections should be recomputed after node movement.

Provide a manual waypoint mode for advanced users.

## 7.5 Wire Appearance

Default wire style:

- Rounded 90-degree bends.
- Directional arrows.
- Event and guard labels.
- Bridge or gap rendering at crossings.
- Clear source and destination highlighting.

Avoid ambiguous overlaps.

## 7.6 Interactions

| Interaction | Action |
|---|---|
| Left click | Select |
| Drag node | Move |
| Drag from port | Connect |
| Double-click node | Open properties |
| Middle mouse | Pan |
| Space + drag | Pan |
| Mouse wheel | Zoom |
| Delete | Remove selection |
| Ctrl/Cmd + Z | Undo |
| Ctrl/Cmd + Shift + Z | Redo |
| Ctrl/Cmd + D | Duplicate |
| Right click | Context menu |

## 7.7 Editing Support

- Undo/redo history.
- Multi-select.
- Copy/paste.
- Duplicate.
- Group/ungroup.
- Lock position.
- Align/distribute.
- Automatic layout.
- Search.
- Quick-add.
- Node comments.
- Autosave.

## 7.8 Responsive Behavior

Desktop-first editor with a usable tablet layout.

Mobile may support viewing, inspection, and simple edits, but dense graph authoring should not be compromised to fit a phone.

---

# 8. Node Types & Logic Model

## 8.1 Start / Initial

Defines the initial entry point and initial state.

A level may specify exactly one initial configuration unless a multi-process level defines one per machine.

## 8.2 State

Represents a stable machine condition.

Supports:

- Entry actions.
- Exit actions.
- Descriptive metadata.
- Outgoing transitions.

A terminal state is not inherently erroneous.

## 8.3 Event

Represents an incoming signal.

Examples:

- ButtonPressed.
- SensorTriggered.
- PaymentReceived.
- TimerExpired.
- MessageReceived.

## 8.4 Condition / Guard

Evaluates a typed boolean expression against current variables and event payload.

Branches must be explicit and deterministic.

## 8.5 Action

Performs a whitelisted operation:

- Set output.
- Update variable.
- Emit event.
- Start timer.
- Cancel timer.
- Reserve resource.
- Release resource.
- Record result.

## 8.6 Terminal / End

Represents:

- Successful completion.
- Cancellation.
- Failure.
- A defined terminal outcome.

The level contract specifies which terminal outcomes are acceptable.

## 8.7 Timer

Schedules a virtual-time event.

Timers must be:

- Deterministic.
- Cancellable.
- Bounded by the level execution budget.

## 8.8 Variable / Counter

Stores typed data such as:

- Booleans.
- Bounded integers.
- Enums.
- Finite-domain values.

Variable writes are explicit actions.

## 8.9 Submachine (Advanced)

Encapsulates a reusable FSM with declared inputs, outputs, and lifecycle.

Intended for later campaign levels and user-authored challenges.

---

# 9. FSM Runtime & Execution Semantics

## 9.1 Execution Model

Use a deterministic Extended Finite State Machine (EFSM).

A traditional FSM is sufficient for early levels.

Bounded variables, guards, timers, and actions extend the model for later tasks.

## 9.2 Transition Model

A transition is evaluated using:

- Active state.
- Incoming event.
- Guard.
- Priority/order policy.

If enabled, it executes its actions and moves to the target state.

## 9.3 Determinism

For a given initial configuration and ordered event sequence, execution must produce the same trace and outputs on every run.

Ambiguous simultaneously enabled transitions must be rejected or resolved by an explicit priority rule.

## 9.4 Virtual Clock

Simulation time is owned by the runtime, not browser timers or animation frames.

Events and timers are scheduled on a deterministic event queue.

The renderer visualizes recorded execution; it does not control execution.

## 9.5 Action Safety

Player-authored actions are declarative and interpreted from a whitelist.

Never evaluate arbitrary JavaScript from a level or player graph.

Apply:

- Instruction budgets.
- Transition budgets.
- Memory budgets.
- Event-queue budgets.

## 9.6 Bounded State Space

Use finite domains and explicit bounds for:

- Counters.
- Variables.
- Timers.
- Queues.

This enables meaningful bounded exhaustive exploration and prevents unbounded state explosion.

## 9.7 Concurrency

Advanced levels introduce multiple cooperating FSM instances.

Define:

- Deterministic scheduling.
- Message delivery semantics.
- Resource ownership.
- Timeout behavior.
- Shared-state rules.

Test interleavings where event ordering can affect correctness.

---

# 10. Simulator, Verification & Diagnostics

## 10.1 Behavioral Contract

Each level contains a hidden, independently authored contract describing:

- Required outputs.
- Forbidden outputs.
- Event responses.
- Invariants.
- Completion conditions.
- Timing constraints.
- Recovery requirements.
- Allowed nondeterminism.

## 10.2 No Graph Matching

Do not compare the player's node layout to a reference graph.

Compare observable behavior and contract properties.

Structurally different but behaviorally equivalent machines should be eligible for full marks.

## 10.3 Test Categories

- Standard flows.
- Invalid inputs.
- Boundary values.
- Unusual event sequences.
- Timeouts.
- Recovery.
- Safety invariants.
- Stress/repetition.
- Generated property-based scenarios.

## 10.4 Bounded Exploration

For tractable levels, enumerate reachable states and event sequences up to a configured depth.

For larger systems, use:

- Guided property-based generation.
- Coverage heuristics.
- Targeted fault injection.

## 10.5 Diagnostics

Report:

- Violated requirement.
- Scenario name.
- Event trace.
- Observed output.
- Expected contract outcome.
- Relevant player graph location, when unambiguous.

Never disclose the reference topology or exact corrective wiring.

## 10.6 Issue Taxonomy

The simulator should identify:

- Unreachable state.
- Deadlock.
- Missing event handling.
- Incorrect output.
- Invalid transition.
- Infinite/zero-time loop.
- Safety invariant violation.
- Failed recovery.
- Timer error.
- Resource conflict.
- Race/interleaving failure.
- Excessive complexity.

## 10.7 Terminal-State Nuance

A state without outgoing transitions is not automatically a deadlock.

The contract must distinguish valid terminal states from unintended stalls.

## 10.8 Anti-Solution-Leak Policy

Keep reference implementations and hidden test definitions out of client-delivered level assets.

For online competitive scoring, evaluate authoritatively on a server.

Local/offline mode can use bundled tests but should not claim tamper-proof secrecy.

---

# 11. Simulation UX & Trace Playback

## 11.1 Controls

- Play.
- Pause.
- Single-step.
- Step-back through recorded history.
- Restart.
- Speed control.
- Manual event injection.
- Scenario selection.

## 11.2 Live Inspection

Show:

- Active state.
- Incoming event.
- Evaluated guards.
- Action results.
- Variable values.
- Timer queue.
- Emitted outputs.
- Transition history.

## 11.3 Signal Animation

When a transition fires:

1. Illuminate the relevant wire.
2. Send a restrained particle pulse toward the target.
3. Highlight the destination state.
4. Display the executed action.

Conditions flash according to their result.

Faults use a brief red diagnostic marker.

## 11.4 Timeline

An interactive timeline records:

- Virtual time.
- Event receipt.
- Guard evaluation.
- Action execution.
- State entry/exit.
- Output changes.

Selecting a point restores the corresponding recorded snapshot.

## 11.5 Replay

Every failure stores a reproducible seed and event sequence.

The player can replay the scenario on their current graph after making edits.

---

# 12. Scoring, Mastery & Progression

## 12.1 Score Model

Recommended 1,000-point scale:

| Category | Points |
|---|---:|
| Functional correctness | 400 |
| Edge cases | 150 |
| Recovery | 150 |
| Safety / invariants | 150 |
| Efficiency | 100 |
| Structural quality | 50 |
| **Total** | **1,000** |

## 12.2 Scoring Principles

Correctness dominates.

A complex graph that fails the task must not beat a simple correct graph.

Do not penalize a different topology.

Penalize unreachable or redundant structures modestly, and unsafe behavior heavily.

## 12.3 Pass Thresholds

| Score | Result |
|---|---|
| 950–1,000 | Master Engineer |
| 850–949 | Excellent |
| 700–849 | Competent |
| 500–699 | Needs Improvement |
| Below 500 | Failed Inspection |

Each level may define a required passing threshold.

## 12.4 Hints

Three hint levels:

1. Broad problem category.
2. Logic category.
3. Detailed behavioral explanation.

Hints never prescribe node placement or exact wiring.

Hint use may reduce a bonus or maximum medal score, but must not block completion.

## 12.5 Mastery Challenges

Optional goals:

- 100% transition coverage.
- Fewer than N nodes.
- 100 consecutive successful cycles.
- All fault injections recovered.
- No unreachable states.
- No failed test runs.
- No timer usage.

## 12.6 Career Layer

- Engineering certifications.
- Project archive.
- Performance history.
- Achievements.
- Cosmetic node themes.
- Canvas skins.
- Unlockable simulation environments.

---

# 13. Campaign Structure — 100 Levels

The campaign is divided into ten certifications.

| Certification | Levels | Focus |
|---|---:|---|
| Basic Operations | 1–10 | States, transitions, inputs, outputs |
| Conditional Logic | 11–20 | Guards, branching, validation |
| Industrial Automation | 21–30 | Sensors, actuators, sequencing |
| Time & Scheduling | 31–40 | Timers, delays, deadlines |
| Data & Memory | 41–50 | Variables, counters, inventory |
| Fault Tolerance | 51–60 | Detection, retries, recovery |
| Complex Systems | 61–70 | Shared resources and coordination |
| Advanced Control | 71–80 | Priority, preemption, arbitration |
| Systems Engineering | 81–90 | Concurrent FSMs and synchronization |
| Master Engineer | 91–100 | Integrated systems and resilience |

---

# 14. Level Authoring Standard

## 14.1 Required Level Fields

Every level must define:

- ID.
- Title.
- Certification.
- Difficulty.
- Scenario brief.
- End result.
- Required operational steps.
- Available node capabilities.
- Input event catalog.
- Output catalog.
- Variable schema.
- Timing/resource constraints.
- Acceptance criteria.
- Hidden behavioral contract.
- Test suites.
- Scoring weights.
- Hint text.

## 14.2 Brief Quality

Describe the desired end result and required steps in plain language.

Avoid specifying the internal graph topology.

Required steps describe observable operations, not the exact state structure.

## 14.3 Test Alignment

Every written requirement must map to one or more executable acceptance properties.

No hidden test may contradict the job brief.

Include standard, negative, boundary, sequence, recovery, and safety cases where relevant.

## 14.4 Progression

Introduce at most one or two major mechanics at a time, then combine previously learned mechanics in later levels.

Increase complexity through interacting constraints, not merely longer prose.

---

# 15. Technical Architecture

## 15.1 Frontend

- React.
- TypeScript.
- Vite.
- Component-based UI.
- Dedicated editor subsystem.
- Zustand or equivalent for UI/editor state.

Keep simulation state outside React.

## 15.2 Graph Editor

Use `@xyflow/react` as an interaction foundation, heavily customized for the game's node visuals and ports.

Own the graph schema and persistence format.

## 15.3 Layout and Routing

- ELK.js for optional graph layout.
- Custom orthogonal A* routing for interactive wire paths.
- Route caching.
- Recompute only impacted connections.

## 15.4 Rendering and Effects

- DOM/CSS for standard UI and nodes where practical.
- PixiJS/WebGL for high-density particles and signal effects.
- Three.js only for selective 3D scenes or cinematic set pieces.

## 15.5 Runtime

A standalone TypeScript FSM compiler/runtime package with a pure deterministic execution core.

Run simulations in Web Workers to avoid blocking the UI.

## 15.6 Validation

Use Zod or equivalent schema validation for:

- Level assets.
- Graph definitions.
- Action parameters.
- Saved projects.

## 15.7 Testing

- Vitest for runtime/compiler/property tests.
- Playwright for editor interaction.
- Save/load tests.
- Campaign flow tests.
- Visual regression tests.

## 15.8 Persistence

Use IndexedDB for:

- Local projects.
- Campaign progress.
- Settings.
- Simulation traces.

Use versioned migrations and autosave checkpoints.

## 15.9 Suggested Source Structure

```text
src/
├── app/
├── game/
│   └── campaign/
├── editor/
│   ├── canvas/
│   ├── nodes/
│   └── routing/
├── fsm/
│   ├── model/
│   ├── compiler/
│   └── runtime/
├── simulator/
│   ├── runner/
│   └── verifier/
├── levels/
│   ├── definitions/
│   └── contracts/
├── effects/
├── persistence/
└── workers/

---

# 16. Data Model & Runtime Contracts

## 16.1 Graph Definition
FSMDefinition contains an ID, name, initial configuration, states, transitions, variables, and optional machine instances. Editor positions and presentation metadata should be stored separately from executable semantics.

## 16.2 State
FSMState contains stable ID, display name, entry actions, exit actions, and optional tags. State IDs are immutable across rename operations.

## 16.3 Transition
FSMTransition contains ID, source state, target state, trigger event, optional guard, action list, and explicit priority or ordering metadata.

## 16.4 Variable
FSMVariable defines name, finite type/domain, initial value, and bounds. Prefer booleans, enums, bounded integers, and finite-domain values for campaign verification.

## 16.5 Action
FSMAction uses a discriminated union of whitelisted action types with schema-validated parameters. Unknown action types fail compilation.

## 16.6 Separation
The editor graph, compiled runtime machine, level behavioral contract, and execution trace are separate data products with explicit versioned interfaces.

---

# 17. Performance, Reliability & Security

## 17.1 Responsiveness
Target 60 FPS on supported desktop hardware during ordinary editing. Keep graph interaction responsive with hundreds of nodes; use virtualization/culling and avoid unnecessary React rerenders.

## 17.2 Simulation
Run in a worker with cancellation, time budgets, transition limits, and memory budgets. Large test suites should report progress and allow cancellation.

## 17.3 Determinism
Use seeded randomness, stable event ordering, explicit numeric precision rules, and versioned runtime semantics. Store the runtime version with saved traces.

## 17.4 Security
Never use eval, Function constructors, or arbitrary user JavaScript for node actions. Interpret a safe action DSL. Validate imported projects and treat community levels as untrusted data.

## 17.5 Data Integrity
Autosave with versioned migrations, recoverable checkpoints, and corruption detection. A failed simulation must not corrupt the player's graph or campaign state.

---

# 18. Accessibility, Audio & Feedback

## 18.1 Accessibility
Keyboard-operable node selection and wiring, visible focus, scalable UI, color-independent state labels, reduced-motion mode, high contrast, adjustable particle density, and remappable shortcuts.

## 18.2 Audio Layers
Separate master, music, UI, and simulation-effect volumes. Node placement uses a soft mechanical click; port connection a magnetic snap; signal execution a subtle pulse; errors a restrained diagnostic tone; certification completion a short celebratory sting.

## 18.3 Feedback Restraint
Use sound and animation to reinforce meaningful events. Avoid constant ambient noise, excessive camera shake, flashing, or reward effects that obscure engineering information.

---

# 19. Development Roadmap & Acceptance Gates

- **Phase 1 — Runtime foundation** — Build graph-independent FSM model, compiler, deterministic clock, events, guards, actions, variables, and runtime tests. Gate: reproducible traces and complete unit coverage of core semantics.
- **Phase 2 — Editor vertical slice** — Implement canvas, five core node types, typed ports, snapping, auto-routing, selection, undo/redo, properties, and save/load. Gate: complete Level 1 can be authored and persisted.
- **Phase 3 — Simulator** — Implement worker execution, scenario runner, contract verifier, trace recording, failure replay, and diagnostics. Gate: intentionally faulty machines produce precise reproducible reports.
- **Phase 4 — First ten levels** — Author full contracts and acceptance suites for Certification 01. Gate: every written requirement maps to tests and alternate valid topologies pass.
- **Phase 5 — Presentation polish** — Implement particles, signal pulses, sound, transitions, campaign UI, briefing, results, and accessibility options. Gate: coherent premium experience without compromising readability.
- **Phase 6 — Full campaign** — Add variables, timers, fault recovery, resource sharing, concurrent FSMs, and all 100 level contracts. Gate: progressive mechanics and stable performance.
- **Phase 7 — Community and replayability** — Add sandbox sharing, custom level authoring, challenge modes, leaderboards, and optional online evaluation.

---

# 20. Risks & Mitigations

- **Graph complexity** — Large diagrams become unreadable. Mitigate with grouping, submachines, minimap, auto-layout, routing corridors, graph search, and progressive disclosure.
- **Verification explosion** — Exhaustive testing grows rapidly. Use bounded domains, depth limits, property-based generation, targeted invariants, and staged test budgets.
- **Solution leakage** — Client-side hidden tests can be inspected. Keep authoritative competitive tests server-side; treat offline secrecy as a deterrent, not a guarantee.
- **Ambiguous requirements** — Poorly specified jobs lead to unfair grading. Require contract-to-brief traceability and test review for every level.
- **Overengineering early** — Advanced concurrency can delay the core loop. Ship a high-quality single-machine vertical slice before introducing multi-agent systems.
- **Visual overload** — Particles and glow reduce readability. Keep effects event-driven, restrained, scalable, and disabled or reduced in accessibility settings.

---

# 21. Release Definition & Success Criteria

- **Minimum compelling release** — A polished editor, deterministic runtime, simulation/trace replay, behavioral scoring, diagnostic-only feedback, first 10 levels, local persistence, and a coherent campaign shell.
- **Full campaign release** — All 100 authored levels, ten certifications, all planned mechanics, robust progression, achievements, inspection mode, and optional mastery challenges.
- **Quality bar** — Players can understand each job, construct a machine without fighting the editor, reproduce failures, and improve through useful diagnostics. Alternate correct FSM designs are accepted. The interface remains readable under complexity.
- **North-star metric** — The player feels that they designed and proved a working machine—not that they guessed the developer's hidden diagram.

---

# Appendix A — Complete 100-Level Campaign

Each level states the intended end result and required operational steps. These steps describe player-visible behavior; they do not prescribe the hidden FSM topology.

## Certification 01 — Basic Operations

States, simple transitions, inputs, outputs, and terminal states.

| Level | End result | Required steps |
|---|---|---|
| 001 — **Light switch controller** | A light turns on while a switch is pressed and turns off when released. | Detect press; activate light; detect release; deactivate light. |
| 002 — **Automatic door** | A door responds to open and close commands. | Receive open command; open door; receive close command; close door. |
| 003 — **Basic access latch** | A door unlocks when an access button is activated and remains unlocked until reset. | Wait for activation; unlock; hold unlocked condition; reset to locked. |
| 004 — **Three-colour traffic signal** | A signal cycles red, green, yellow, then repeats. | Display red; change to green; change to yellow; return to red. |
| 005 — **Two-floor elevator** | An elevator travels between two floors and serves a request. | Receive floor request; travel; open doors; wait for next request. |
| 006 — **Washing machine cycle** | A washer moves from idle through washing to completion. | Start cycle; wash; finish; signal completion; await reset. |
| 007 — **Pedestrian crossing** | A crossing request safely interrupts vehicle flow. | Wait for request; stop traffic; enable crossing; restore traffic. |
| 008 — **Payment vending machine** | A vending machine dispenses an item after payment. | Wait for payment; accept payment; dispense item; return to idle. |
| 009 — **Parking entry gate** | A gate opens for a valid entry and closes after the vehicle passes. | Detect vehicle; validate ticket; open gate; detect departure; close gate. |
| 010 — **Conveyor start/stop** | A conveyor runs on command and stops on request. | Wait for start; activate conveyor; stop on request; return to idle. |

## Certification 02 — Conditional Logic

Boolean guards, branching, validation, and rejection.

| Level | End result | Required steps |
|---|---|---|
| 011 — **Password door** | A door unlocks only for a valid password. | Receive password; validate; unlock if correct; reject if incorrect. |
| 012 — **Temperature fan** | A fan runs above a temperature threshold and stops below it. | Read temperature; compare threshold; activate or deactivate fan. |
| 013 — **Product acceptance gate** | Only approved product types pass inspection. | Receive item; inspect type; accept approved items; reject others. |
| 014 — **Armed door alarm** | An alarm activates if a monitored door opens while armed. | Arm system; monitor door; trigger alarm if opened; disarm safely. |
| 015 — **Ambient lighting** | Lighting responds to ambient brightness. | Read brightness; compare threshold; activate or deactivate lighting. |
| 016 — **Sufficient-payment dispenser** | A dispenser operates only when payment covers the price. | Receive payment; compare cost; dispense if sufficient; reject insufficient payment. |
| 017 — **Smart irrigation** | Watering occurs only when soil is dry and rain is not detected. | Check soil moisture; check rain; evaluate both conditions; water only when permitted. |
| 018 — **Role-based access** | Credentials determine which areas a user may enter. | Read credentials; determine access level; evaluate area permission; allow or deny. |
| 019 — **Weight sorter** | Packages are routed according to weight bands. | Weigh package; classify weight; activate corresponding sorting output. |
| 020 — **Tunnel vehicle clearance** | A vehicle enters only when dimensions and tunnel availability are safe. | Check height; check width; check tunnel availability; approve or deny. |

## Certification 03 — Industrial Automation

Sensors, actuators, sequencing, and interlocks.

| Level | End result | Required steps |
|---|---|---|
| 021 — **Bottle filling line** | Bottles are positioned, filled, checked, and released. | Detect bottle; position; fill; verify level; release bottle. |
| 022 — **Pick-and-place arm** | A robot grips an object and moves it to a destination. | Detect object; grip; verify grip; move; release. |
| 023 — **Automatic car wash** | A vehicle passes through a controlled wash sequence. | Detect vehicle; position; wash; rinse; dry; release. |
| 024 — **Packaging machine** | Products are packaged, sealed, inspected, and ejected. | Receive product; load packaging; seal; inspect; eject. |
| 025 — **Defective product sorter** | Inspection results determine the product route. | Inspect product; classify; route defective items; route approved items. |
| 026 — **Water treatment sequence** | Water is filtered and treated before release. | Check supply; filter; treat; verify quality; release or recirculate. |
| 027 — **Warehouse loading conveyor** | Packages are routed to the correct destination. | Detect package; identify destination; route package; verify delivery. |
| 028 — **Multi-stage production line** | Material passes through two processing stages and inspection. | Load material; process stage one; process stage two; inspect; unload. |
| 029 — **Hydraulic press controller** | A press operates only after safety and clamping checks. | Verify safety; clamp material; press; release pressure; unclamp. |
| 030 — **Mine conveyor and crusher** | Material moves through a monitored conveyor/crusher process. | Check hopper; verify conveyor; activate crusher; monitor output; handle blockage. |

## Certification 04 — Time & Scheduling

Timers, delays, deadlines, and timeouts.

| Level | End result | Required steps |
|---|---|---|
| 031 — **Timed traffic light** | Traffic lights cycle using defined intervals. | Start red timer; switch green; start green timer; switch yellow; repeat. |
| 032 — **Timed automatic door** | A door closes after a delay unless obstructed. | Open door; start timer; close at timeout; reopen or hold if obstructed. |
| 033 — **Security arming countdown** | A security system allows cancellation before monitoring begins. | Receive arm command; start countdown; accept cancellation; activate monitoring. |
| 034 — **Operator inactivity shutdown** | A machine shuts down after a period without operator input. | Start idle timer; reset on activity; shut down on timeout. |
| 035 — **Timed irrigation** | Water flows for a configured duration when conditions allow. | Check conditions; open valve; water for duration; close valve. |
| 036 — **Timed cooking appliance** | A cooker heats, maintains temperature, and completes at the deadline. | Select program; heat; maintain temperature; finish at deadline. |
| 037 — **Elevator door timeout** | Elevator doors close after a maximum open interval unless obstructed. | Open doors; monitor timer; close at timeout; handle obstruction. |
| 038 — **Delayed retry controller** | A failed operation is retried after a delay, up to a limit. | Attempt operation; detect failure; wait; retry; terminate after retry limit. |
| 039 — **Battery charging station** | A charging station monitors voltage and duration. | Check battery; charge; monitor voltage and time; stop safely. |
| 040 — **Industrial shutdown sequence** | A process shuts down in a safe order. | Stop incoming material; finish active work; disable machinery; verify shutdown. |

## Certification 05 — Data & Memory

Variables, counters, thresholds, and accumulated values.

| Level | End result | Required steps |
|---|---|---|
| 041 — **Vending balance tracker** | A vending machine tracks deposited money and returns change. | Accept coins; update balance; verify cost; dispense; return change. |
| 042 — **Combination lock** | A lock validates a stored digit sequence. | Accept digits; store sequence; validate combination; unlock or reset. |
| 043 — **Parking capacity counter** | A garage rejects entries when full and tracks departures. | Count entries; compare capacity; reject when full; decrement on departure. |
| 044 — **Quantity filler** | A machine fills containers to a target quantity. | Measure quantity; add material; stop at target; verify final amount. |
| 045 — **Inventory dispenser** | A dispenser tracks stock and prevents negative inventory. | Check stock; dispense; decrement inventory; reject unavailable items. |
| 046 — **Login lockout** | Repeated failed logins trigger a temporary or configured lockout. | Validate login; increment failures; reset on success; lock at limit. |
| 047 — **Production target counter** | Production stops after a configured number of completed units. | Count completed products; compare target; stop production; signal completion. |
| 048 — **Fuel dispenser** | Fuel delivery stops at requested payment or tank capacity. | Track volume; monitor payment limit; monitor capacity; stop at first limit. |
| 049 — **Sensor running average** | A machine calculates an average and triggers at a threshold. | Collect readings; update stored data; calculate average; compare threshold. |
| 050 — **Warehouse inventory distribution** | Orders reserve stock, distribute available items, and reconcile shortages. | Receive orders; reserve stock; distribute available items; track shortages; reconcile. |

## Certification 06 — Fault Tolerance

Fault detection, retries, recovery, fallback, and safety.

| Level | End result | Required steps |
|---|---|---|
| 051 — **Motor failure monitor** | A machine detects motor failure and enters a safe fault condition. | Start motor; monitor feedback; detect failure; stop safely; report fault. |
| 052 — **Network reconnect controller** | A device reconnects with backoff after network loss. | Monitor connection; detect loss; retry; increase backoff; report permanent failure. |
| 053 — **Redundant cooling system** | Backup cooling engages when primary cooling fails. | Monitor temperature; activate primary; detect failure; engage backup. |
| 054 — **Conveyor blockage recovery** | A blocked conveyor stops and attempts a controlled recovery. | Monitor flow; detect blockage; stop; attempt clearing; recover or fault. |
| 055 — **Battery overheating protection** | Charging is reduced or disconnected at unsafe temperatures. | Monitor temperature; reduce charging; disconnect at critical threshold; require safe recovery. |
| 056 — **Elevator emergency response** | An elevator stops and enters an emergency procedure when required. | Monitor operation; detect emergency; stop movement; initiate rescue procedure; require inspection. |
| 057 — **Pump pressure-loss protection** | Pressure loss causes isolation and alarm. | Monitor pressure; detect loss; isolate system; activate alarm; verify recovery. |
| 058 — **Inspection equipment failure** | Production pauses safely when inspection equipment fails. | Detect inspection failure; suspend affected production; retry diagnostics; recover or shut down. |
| 059 — **Redundant sensor disagreement** | Disagreeing sensors trigger fallback behavior. | Compare readings; detect disagreement; use safe fallback; report sensor fault. |
| 060 — **Self-recovering process controller** | A controller isolates, classifies, and recovers from faults. | Detect faults; classify severity; isolate subsystem; recover when safe; escalate persistent faults. |

## Certification 07 — Complex Systems

Shared resources, interacting processes, queues, and coordination.

| Level | End result | Required steps |
|---|---|---|
| 061 — **Two-lane intersection** | Two traffic directions share an intersection without conflicting movement. | Monitor requests; grant safe passage; coordinate signals; prevent conflicting movements. |
| 062 — **Warehouse robot fleet** | Multiple robots share routes and work assignments. | Assign jobs; reserve paths; coordinate movement; release resources. |
| 063 — **Multi-floor elevator dispatch** | Multiple elevators coordinate requests and service priorities. | Accept requests; assign elevator; prioritize stops; manage doors; balance service. |
| 064 — **Factory station routing** | Products move through multiple shared production stations. | Route products; allocate stations; manage queues; track completion. |
| 065 — **Emergency triage allocator** | Patients are prioritized and resources allocated by urgency. | Receive patients; classify urgency; allocate resources; escalate critical cases. |
| 066 — **Multi-pump water network** | Pumps share demand while balancing capacity and failures. | Monitor demand; allocate pumps; balance capacity; isolate failures. |
| 067 — **Airport baggage routing** | Baggage is routed to destinations with misroute handling. | Identify luggage; route to destination; manage conveyor conflicts; handle misrouting. |
| 068 — **Multi-conveyor mine** | Multiple conveyors and crushers coordinate material flow. | Allocate routes; coordinate crushers; prevent overload; recover blocked routes. |
| 069 — **Multi-zone climate control** | Zones share heating/cooling capacity while meeting local demand. | Monitor zones; allocate capacity; regulate climate; handle sensor failures. |
| 070 — **Distributed production facility** | Independent production stations coordinate shared resources. | Coordinate work cells; allocate resources; synchronize output; recover from failures. |

## Certification 08 — Advanced Control

Priority, preemption, interlocks, and arbitration.

| Level | End result | Required steps |
|---|---|---|
| 071 — **Priority elevator dispatch** | Emergency and normal requests compete for elevator service. | Rank requests; assign elevators; handle emergencies; rebalance workload. |
| 072 — **Operator override machine** | Authorized overrides coexist with automatic operation and safety interlocks. | Monitor automatic operation; accept authorized override; enforce interlocks; restore control. |
| 073 — **Multi-pack battery manager** | Battery packs are balanced and defective packs isolated. | Monitor charge; balance packs; isolate defective packs; prioritize charging. |
| 074 — **Railway crossing controller** | Rail and road traffic are coordinated safely. | Detect approaching trains; secure crossing; verify barriers; restore road traffic. |
| 075 — **Robotic cell emergency stop** | Robots operate within exclusion zones and stop safely on emergency. | Coordinate robots; enforce zones; respond to stop; inspect before restart. |
| 076 — **Load-balancing power controller** | Critical loads are preserved during capacity shortages. | Monitor loads; prioritize circuits; shed noncritical loads; restore capacity safely. |
| 077 — **Mine ventilation controller** | Ventilation responds to gas and airflow readings with safe escalation. | Monitor gases and airflow; regulate fans; handle sensor disagreement; trigger evacuation conditions. |
| 078 — **Industrial furnace controller** | A furnace follows safe startup, heating, and shutdown behavior. | Validate startup; control heating; monitor combustion; handle flame failure; shut down safely. |
| 079 — **Autonomous intersection controller** | Vehicles reserve paths through an intersection without collision. | Process requests; reserve paths; avoid collisions; handle emergency vehicles. |
| 080 — **Power grid fault isolation** | Faulted grid sections are isolated while critical supply is preserved. | Detect abnormal conditions; isolate affected sections; maintain critical supply; verify restoration. |

## Certification 09 — Systems Engineering

Concurrent FSMs, synchronization, distributed messages, and invariants.

| Level | End result | Required steps |
|---|---|---|
| 081 — **Synchronized production pair** | Two machines coordinate work and transfer only when both are ready. | Coordinate startup; synchronize processing; prevent premature transfer; recover from delays. |
| 082 — **Distributed warehouse controllers** | Controllers exchange requests and reconcile conflicting reservations. | Exchange requests; synchronize inventory; resolve conflicts; recover from lost messages. |
| 083 — **Chemical processing plant** | Multiple processing stages maintain process constraints and safe shutdown. | Coordinate stages; enforce conditions; monitor safety; manage shutdowns. |
| 084 — **Autonomous mining fleet** | Vehicles coordinate loading, routes, unloading, and breakdown recovery. | Assign vehicles; manage routes; coordinate loading/unloading; handle breakdowns. |
| 085 — **Life-support monitoring network** | A network prioritizes alarms and escalates communication failures. | Monitor devices; prioritize alarms; detect communication failure; trigger safe escalation. |
| 086 — **Automated shipping terminal** | Cranes and yard systems coordinate container movement. | Coordinate cranes; assign containers; manage yard capacity; prevent collisions; track shipments. |
| 087 — **Redundant power management** | Power sources synchronize and transfer loads safely. | Synchronize sources; detect failures; transfer load; prevent unstable switching. |
| 088 — **Autonomous factory cells** | Independent work cells coordinate schedules and recover locally. | Schedule work; exchange signals; synchronize output; recover individual cells. |
| 089 — **Emergency response network** | Incidents are classified and resources coordinated. | Detect incidents; classify severity; allocate resources; coordinate responses; escalate unresolved incidents. |
| 090 — **Partition-tolerant control network** | Critical local operation continues during partial network failure. | Detect partitions; preserve local operation; manage stale data; resynchronize safely. |

## Certification 10 — Master Engineer

Integrated systems, adversarial events, cascading failures, and stability.

| Level | End result | Required steps |
|---|---|---|
| 091 — **Autonomous underground mine** | Mine subsystems coordinate personnel access, ventilation, conveyors, and emergencies. | Coordinate ventilation; control access; route material; monitor equipment; execute emergency procedures. |
| 092 — **Automated shipping port** | A port coordinates vessels, cranes, containers, and yard storage. | Schedule arrivals; allocate cranes; route containers; manage storage; coordinate departures. |
| 093 — **Smart city infrastructure** | City systems coordinate traffic, utilities, lighting, and emergency demand. | Coordinate traffic; manage lighting; balance water and power; prioritize emergency services. |
| 094 — **Autonomous mineral processing operation** | Mining, hauling, crushing, separation, and stockpiling operate as one system. | Coordinate excavation; haul material; crush; separate; stockpile; manage safety. |
| 095 — **Hospital infrastructure network** | Critical infrastructure systems coordinate under normal and emergency conditions. | Coordinate power; manage environmental controls; monitor medical equipment; escalate emergencies. |
| 096 — **Resilient regional electrical grid** | Generation, storage, transmission, and load control survive faults. | Coordinate generation; manage storage; balance load; isolate transmission faults; restore safely. |
| 097 — **Multi-failure industrial complex** | Multiple simultaneous failures are isolated while critical operations continue. | Detect faults; prioritize safety; isolate failures; maintain critical services; recover independently. |
| 098 — **Underground transportation network** | Vehicles, tunnels, stations, and passengers are coordinated safely. | Coordinate vehicles; reserve tunnel segments; manage stations; control passenger flow; evacuate safely. |
| 099 — **Self-managing industrial megafacility** | A large facility resolves competing demands and cascading failures. | Coordinate subsystems; arbitrate resources; maintain global safety; recover from cascading failures; prove stability. |
| 100 — **Master systems integration challenge** | Deliver an integrated facility controller that satisfies all operational contracts under prolonged operation, injected faults, and recovery cycles. | Coordinate all subsystems; enforce safety invariants; arbitrate shared resources; withstand simultaneous and cascading faults; recover safely; demonstrate stable operation across extended simulation. |

---

# Appendix B — UI Mockups & Visual References

Concept artwork generated to communicate the intended visual language. These images are illustrative references, not production UI assets or pixel-perfect implementation specifications.

- **Figure B1** — Engineering workstation: canvas, node palette, inspector, requirements, and minimap.
- **Figure B2** — Alternate editor direction: warm technical canvas, dark chrome, and node properties.
- **Figure B3** — Concept overview: campaign, gameplay loop, simulator feedback, and visual direction.
- **Figure B4** — Visual identity and campaign overview poster.

> The corresponding images are embedded in `FSM_Architect_Game_Design_and_Technical_Specification.docx` / `.pdf` in this folder.
