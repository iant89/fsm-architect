import { describe, expect, it } from 'vitest';
import { compileGraph } from '../fsm/compiler/compile';
import { getLevel } from '../levels';
import type { LevelDef } from '../levels/types';
import type { EditorGraph, EditorNode, EditorEdge, FSMAction, GuardExpr, Scalar, CmpOp } from '../fsm/model/types';
import { verifyMachine } from './verifier/verifier';
import { E, G, N, setOut } from '../test-helpers';

const pcmp = (name: string, op: CmpOp, value: Scalar): GuardExpr => ({
  kind: 'cmp',
  target: 'payload',
  name,
  op,
  value,
});
const vcmp = (name: string, op: CmpOp, value: Scalar): GuardExpr => ({
  kind: 'cmp',
  target: 'var',
  name,
  op,
  value,
});
const andG = (...exprs: GuardExpr[]): GuardExpr =>
  exprs.length === 1 ? exprs[0] : { kind: 'and', exprs };
const orG = (...exprs: GuardExpr[]): GuardExpr =>
  exprs.length === 1 ? exprs[0] : { kind: 'or', exprs };
const notG = (expr: GuardExpr): GuardExpr => ({ kind: 'not', expr });

/** Entry actions setting a batch of outputs at once. */
const sets = (...pairs: [string, boolean][]) => pairs.map(([o, v]) => setOut(o, v));
const incVar = (variable: string, by = 1): FSMAction => ({ kind: 'increment', variable, by });
const decVar = (variable: string, by = 1): FSMAction => ({ kind: 'decrement', variable, by });
const setVar = (variable: string, value: Scalar): FSMAction => ({ kind: 'setVar', variable, value });
const startT = (timer: string, duration: number): FSMAction => ({ kind: 'startTimer', timer, duration });
const cancelT = (timer: string): FSMAction => ({ kind: 'cancelTimer', timer });
const emitEv = (event: string): FSMAction => ({ kind: 'emit', event });

/**
 * Small graph builder for the larger Cert 08 references: shared action and
 * condition nodes can be wired from many resting states (the compiler folds
 * per source state), which keeps hub-and-spoke coordinators compact.
 * `acts` chains single-action nodes into one path.
 */
function mk() {
  const nodes: EditorNode[] = [N.start()];
  const edges: EditorEdge[] = [];
  let c = 0;
  const nid = (p: string) => `${p}${++c}`;
  const state = (id: string, name = id, entry: FSMAction[] = []) => {
    nodes.push(N.state(id, name, entry));
    return id;
  };
  const act = (action: FSMAction, name = 'Act') => {
    const id = nid('a');
    nodes.push(N.action(id, action, name));
    return id;
  };
  const acts = (actions: FSMAction[], name = 'Act') => {
    let head: string | null = null;
    let prev: string | null = null;
    for (const a of actions) {
      const id = act(a, name);
      if (prev) w(prev, id);
      prev = id;
      head ??= id;
    }
    return { head: head!, tail: prev! };
  };
  const cond = (guard: GuardExpr, name = 'Check') => {
    const id = nid('c');
    nodes.push(N.condition(id, guard, name));
    return id;
  };
  const w = (s: string, t: string, o: { event?: string; branch?: 'true' | 'false' } = {}) => {
    edges.push(E(s, t, o));
  };
  const done = () => G(nodes, edges);
  return { nodes, edges, state, act, acts, cond, w, done, nid };
}

/* Reference solutions for Certification 08. */

/** L71 — L63's single-commitment bank plus per-class priority pending slots.
 *  B's entry states clear A's lamps: B can be assigned while A is still
 *  travelling, and the car lamps must never coincide at a boundary. */
function ref71(): EditorGraph {
  const b = mk();
  const evaluate = 'evaluate';
  b.state('hub', 'Hub');
  b.state('idle', 'Idle', sets(['idleLamp', true], ['carALamp', false], ['carBLamp', false], ['doorsLampA', false], ['doorsLampB', false]));
  b.state('movA', 'A travelling', [...sets(['carALamp', true], ['idleLamp', false], ['doorsLampA', false], ['carBLamp', false], ['doorsLampB', false]), startT('travel', 15)]);
  b.state('doorsA', 'A doors', [...sets(['doorsLampA', true], ['carALamp', false], ['idleLamp', false], ['carBLamp', false], ['doorsLampB', false]), startT('doors', 5)]);
  b.state('movB', 'B travelling', [...sets(['carBLamp', true], ['carALamp', false], ['idleLamp', false], ['doorsLampB', false], ['doorsLampA', false]), startT('travel', 15)]);
  b.state('doorsB', 'B doors', [...sets(['doorsLampB', true], ['carBLamp', false], ['carALamp', false], ['idleLamp', false], ['doorsLampA', false]), startT('doors', 5)]);
  const all = ['hub', 'idle', 'movA', 'doorsA', 'movB', 'doorsB'];

  // Call stores: priority routes to a class slot; payload floor 1–3 → slot 0–2.
  const storeCall = (slotVar: string, flagVar: string, floorVar: number) =>
    b.acts([setVar(slotVar, floorVar), setVar(flagVar, true), emitEv(evaluate)], 'Store call');
  const floorLadder = (build: (f: number) => { head: string; tail: string }, elsHead: string) => {
    const c1 = b.cond(pcmp('floor', '==', 1), 'Floor 1?');
    const c2 = b.cond(pcmp('floor', '==', 2), 'Floor 2?');
    const c3 = b.cond(pcmp('floor', '==', 3), 'Floor 3?');
    const p1 = build(0); const p2 = build(1); const p3 = build(2);
    b.w(c1, p1.head, { branch: 'true' }); b.w(c1, c2, { branch: 'false' });
    b.w(c2, p2.head, { branch: 'true' }); b.w(c2, c3, { branch: 'false' });
    b.w(c3, p3.head, { branch: 'true' }); b.w(c3, elsHead, { branch: 'false' });
    return c1;
  };
  const justEval = b.acts([emitEv(evaluate)], 'Re-evaluate');
  b.w(justEval.tail, 'hub');
  const emergHead = floorLadder((f) => { const p = storeCall('emergFloor', 'hasEmerg', f); b.w(p.tail, 'hub'); return p; }, justEval.head);
  const normHead = floorLadder((f) => { const p = storeCall('normFloor', 'hasNorm', f); b.w(p.tail, 'hub'); return p; }, justEval.head);
  const cPrio = b.cond(pcmp('priority', '==', 'emergency'), 'Emergency?');
  for (const s of all) b.w(s, cPrio, { event: 'callButton' });
  b.w(cPrio, emergHead, { branch: 'true' }); b.w(cPrio, normHead, { branch: 'false' });

  // Timer expiries (same phase logic as L63).
  const toDoors = b.acts([setVar('phase', 'doors'), emitEv(evaluate)], 'Arrived');
  const freeCar = b.acts([setVar('busyCar', 'none'), setVar('phase', 'idle'), emitEv(evaluate)], 'Car free');
  const cTravel = b.cond(pcmp('timer', '==', 'travel'), 'Travel timer?');
  const cDoors = b.cond(pcmp('timer', '==', 'doors'), 'Doors timer?');
  const cPhase = b.cond(vcmp('phase', '==', 'doors'), 'In doors phase?');
  for (const s of all) b.w(s, cTravel, { event: 'timerExpired' });
  b.w(cTravel, toDoors.head, { branch: 'true' }); b.w(cTravel, cDoors, { branch: 'false' });
  b.w(cDoors, cPhase, { branch: 'true' }); b.w(cDoors, justEval.head, { branch: 'false' });
  b.w(cPhase, freeCar.head, { branch: 'true' }); b.w(cPhase, justEval.head, { branch: 'false' });
  for (const t of [toDoors, freeCar]) b.w(t.tail, 'hub');

  for (const s of ['idle', 'movA', 'doorsA', 'movB', 'doorsB']) b.w(s, 'hub', { event: evaluate });

  // Assignment site per car+slot: position-match ladder reading the slot
  // variable directly (it landed in the hub on an earlier transition, so
  // its guards are fresh). Doors/movement paths clear the slot flag.
  const assignSite = (car: 'A' | 'B', slotVar: string, flagVar: string) => {
    const posVar = car === 'A' ? 'posA' : 'posB';
    const mov = car === 'A' ? 'movA' : 'movB';
    const doors = car === 'A' ? 'doorsA' : 'doorsB';
    const doorsPath = b.acts([setVar('busyCar', car), setVar('phase', 'doors'), setVar(flagVar, false)], `Send ${car} (doors)`);
    b.w(doorsPath.tail, doors);
    const movPaths = [0, 1, 2].map((f) => {
      const p = b.acts([setVar(posVar, f), setVar('busyCar', car), setVar('phase', 'moving'), setVar(flagVar, false)], `Send ${car} to floor ${f + 1}`);
      b.w(p.tail, mov);
      return p.head;
    });
    const movElse = b.acts([setVar('busyCar', car), setVar('phase', 'moving'), setVar(flagVar, false)], `Send ${car}`);
    b.w(movElse.tail, mov);
    const mc0 = b.cond(vcmp(slotVar, '==', 0), 'Slot floor 1?');
    const mc1 = b.cond(vcmp(slotVar, '==', 1), 'Slot floor 2?');
    const mc2 = b.cond(vcmp(slotVar, '==', 2), 'Slot floor 3?');
    b.w(mc0, movPaths[0], { branch: 'true' }); b.w(mc0, mc1, { branch: 'false' });
    b.w(mc1, movPaths[1], { branch: 'true' }); b.w(mc1, mc2, { branch: 'false' });
    b.w(mc2, movPaths[2], { branch: 'true' }); b.w(mc2, movElse.head, { branch: 'false' });
    const pairs = [0, 1, 2].map((f) => ({
      pos: b.cond(vcmp(posVar, '==', f), `${car} at floor ${f + 1}?`),
      call: b.cond(vcmp(slotVar, '==', f), `Slot at floor ${f + 1}?`),
    }));
    for (let i = 0; i < 3; i += 1) {
      b.w(pairs[i].pos, pairs[i].call, { branch: 'true' });
      b.w(pairs[i].call, doorsPath.head, { branch: 'true' });
      if (i < 2) {
        b.w(pairs[i].pos, pairs[i + 1].pos, { branch: 'false' });
        b.w(pairs[i].call, pairs[i + 1].pos, { branch: 'false' });
      }
    }
    b.w(pairs[2].pos, mc0, { branch: 'false' });
    b.w(pairs[2].call, mc0, { branch: 'false' });
    return pairs[0].pos;
  };
  const matchEmergA = assignSite('A', 'emergFloor', 'hasEmerg');
  const matchNormA = assignSite('A', 'normFloor', 'hasNorm');
  const matchEmergB = assignSite('B', 'emergFloor', 'hasEmerg');
  const matchNormB = assignSite('B', 'normFloor', 'hasNorm');

  // Hub routing.
  const cNone = b.cond(vcmp('busyCar', '==', 'none'), 'No car committed?');
  const cHasE1 = b.cond(vcmp('hasEmerg', '==', true), 'Emergency waiting?');
  const cHasN1 = b.cond(vcmp('hasNorm', '==', true), 'Normal waiting?');
  const cIsA = b.cond(vcmp('busyCar', '==', 'A'), 'Car A committed?');
  const cHasE2 = b.cond(vcmp('hasEmerg', '==', true), 'Emergency waiting?');
  const cHasN2 = b.cond(vcmp('hasNorm', '==', true), 'Normal waiting?');
  const cMovA = b.cond(vcmp('phase', '==', 'moving'), 'A moving?');
  const cMovB = b.cond(vcmp('phase', '==', 'moving'), 'B moving?');
  b.w('hub', cNone, { event: evaluate });
  b.w(cNone, cHasE1, { branch: 'true' }); b.w(cNone, cIsA, { branch: 'false' });
  b.w(cHasE1, matchEmergA, { branch: 'true' }); b.w(cHasE1, cHasN1, { branch: 'false' });
  b.w(cHasN1, matchNormA, { branch: 'true' }); b.w(cHasN1, 'idle', { branch: 'false' });
  b.w(cIsA, cHasE2, { branch: 'true' }); b.w(cIsA, cMovB, { branch: 'false' });
  b.w(cHasE2, matchEmergB, { branch: 'true' }); b.w(cHasE2, cHasN2, { branch: 'false' });
  b.w(cHasN2, matchNormB, { branch: 'true' }); b.w(cHasN2, cMovA, { branch: 'false' });
  b.w(cMovA, 'movA', { branch: 'true' }); b.w(cMovA, 'doorsA', { branch: 'false' });
  b.w(cMovB, 'movB', { branch: 'true' }); b.w(cMovB, 'doorsB', { branch: 'false' });

  b.w('start', 'idle');
  return b.done();
}

/** L72 — mode variable routed at the hub; denied lamp owned by the chains. */
function ref72(): EditorGraph {
  const b = mk();
  const evaluate = 'evaluate';
  b.state('hub', 'Hub');
  b.state('auto', 'Automatic', sets(['autoLamp', true], ['manualLamp', false], ['runningLamp', true], ['faultLamp', false]));
  b.state('manual', 'Manual', sets(['manualLamp', true], ['autoLamp', false], ['faultLamp', false]));
  b.state('faulted', 'Faulted', sets(['faultLamp', true], ['runningLamp', false], ['autoLamp', false], ['manualLamp', false]));
  const all = ['hub', 'auto', 'manual', 'faulted'];

  const toHub = (actions: FSMAction[], name: string) => {
    const p = b.acts(actions, name);
    b.w(p.tail, 'hub');
    return p.head;
  };
  const ev1 = toHub([emitEv(evaluate)], 'Re-evaluate');

  // overrideRequested
  const accept = toHub([setVar('mode', 'manual'), incVar('overrides'), setOut('deniedLamp', false), setVar('manualRunning', false), setOut('runningLamp', false), emitEv(evaluate)], 'Accept override');
  const deny = toHub([incVar('denials'), setOut('deniedLamp', true), emitEv(evaluate)], 'Deny override');
  const cAuth = b.cond(pcmp('authorized', '==', true), 'Authorized?');
  const cModeAuto = b.cond(vcmp('mode', '==', 'auto'), 'Auto?');
  const cModeMan = b.cond(vcmp('mode', '==', 'manual'), 'Manual?');
  for (const s of all) b.w(s, cAuth, { event: 'overrideRequested' });
  b.w(cAuth, cModeAuto, { branch: 'true' }); b.w(cAuth, deny, { branch: 'false' });
  b.w(cModeAuto, accept, { branch: 'true' }); b.w(cModeAuto, cModeMan, { branch: 'false' });
  b.w(cModeMan, ev1, { branch: 'true' }); b.w(cModeMan, deny, { branch: 'false' });

  // overrideRelease
  const releaseM = toHub([setVar('mode', 'auto'), setOut('deniedLamp', false), emitEv(evaluate)], 'Release to auto');
  const releaseOther = toHub([setOut('deniedLamp', false), emitEv(evaluate)], 'Clear denial');
  const cRelMan = b.cond(vcmp('mode', '==', 'manual'), 'Manual?');
  for (const s of all) b.w(s, cRelMan, { event: 'overrideRelease' });
  b.w(cRelMan, releaseM, { branch: 'true' }); b.w(cRelMan, releaseOther, { branch: 'false' });

  // manualStart / manualStop
  const startM = toHub([setVar('manualRunning', true), setOut('runningLamp', true), emitEv(evaluate)], 'Manual start');
  const stopM = toHub([setVar('manualRunning', false), setOut('runningLamp', false), emitEv(evaluate)], 'Manual stop');
  const cMan1 = b.cond(vcmp('mode', '==', 'manual'), 'Manual?');
  const cMan2 = b.cond(vcmp('mode', '==', 'manual'), 'Manual?');
  for (const s of all) {
    b.w(s, cMan1, { event: 'manualStart' });
    b.w(s, cMan2, { event: 'manualStop' });
  }
  b.w(cMan1, startM, { branch: 'true' }); b.w(cMan1, ev1, { branch: 'false' });
  b.w(cMan2, stopM, { branch: 'true' }); b.w(cMan2, ev1, { branch: 'false' });

  // faultSignal / resetPressed
  const fault = toHub([setVar('mode', 'fault'), emitEv(evaluate)], 'Fault');
  const resetF = toHub([setVar('mode', 'auto'), setOut('deniedLamp', false), emitEv(evaluate)], 'Reset');
  const cFault = b.cond(vcmp('mode', '==', 'fault'), 'Faulted?');
  for (const s of all) {
    b.w(s, fault, { event: 'faultSignal' });
    b.w(s, cFault, { event: 'resetPressed' });
  }
  b.w(cFault, resetF, { branch: 'true' }); b.w(cFault, ev1, { branch: 'false' });

  for (const s of ['auto', 'manual', 'faulted']) b.w(s, 'hub', { event: evaluate });
  const cAuto = b.cond(vcmp('mode', '==', 'auto'), 'Auto?');
  const cManual = b.cond(vcmp('mode', '==', 'manual'), 'Manual?');
  b.w('hub', cAuto, { event: evaluate });
  b.w(cAuto, 'auto', { branch: 'true' }); b.w(cAuto, cManual, { branch: 'false' });
  b.w(cManual, 'manual', { branch: 'true' }); b.w(cManual, 'faulted', { branch: 'false' });

  b.w('start', 'auto');
  return b.done();
}

/** L73 — weakest healthy pack selection at the hub; levels 2/0/1 initially. */
function ref73(): EditorGraph {
  const b = mk();
  const evaluate = 'evaluate';
  b.state('hub', 'Hub');
  b.state('chg1', 'Charging 1', sets(['charge1Lamp', true], ['charge2Lamp', false], ['charge3Lamp', false]));
  b.state('chg2', 'Charging 2', sets(['charge2Lamp', true], ['charge1Lamp', false], ['charge3Lamp', false]));
  b.state('chg3', 'Charging 3', sets(['charge3Lamp', true], ['charge1Lamp', false], ['charge2Lamp', false]));
  b.state('noneCfg', 'No charging', sets(['charge1Lamp', false], ['charge2Lamp', false], ['charge3Lamp', false]));
  const all = ['hub', 'chg1', 'chg2', 'chg3', 'noneCfg'];

  const toHub = (actions: FSMAction[], name: string) => {
    const p = b.acts(actions, name);
    b.w(p.tail, 'hub');
    return p.head;
  };
  const ev1 = toHub([emitEv(evaluate)], 'Re-evaluate');

  // chargeTick → increment the selected pack.
  const tickPaths = ['p1', 'p2', 'p3'].map((_p, i) =>
    toHub([incVar(`lvl${i + 1}`), emitEv(evaluate)], 'Charge tick'));
  const cChg1 = b.cond(vcmp('charging', '==', 'p1'), 'Pack 1 charging?');
  const cChg2 = b.cond(vcmp('charging', '==', 'p2'), 'Pack 2 charging?');
  const cChg3 = b.cond(vcmp('charging', '==', 'p3'), 'Pack 3 charging?');
  for (const s of all) b.w(s, cChg1, { event: 'chargeTick' });
  b.w(cChg1, tickPaths[0], { branch: 'true' }); b.w(cChg1, cChg2, { branch: 'false' });
  b.w(cChg2, tickPaths[1], { branch: 'true' }); b.w(cChg2, cChg3, { branch: 'false' });
  b.w(cChg3, tickPaths[2], { branch: 'true' }); b.w(cChg3, ev1, { branch: 'false' });

  // packFailed / packRepaired chains.
  const failHead = (() => {
    const heads: string[] = [];
    for (let i = 1; i <= 3; i += 1) {
      heads.push(toHub([setVar(`failed${i}`, true), setOut('faultLamp', true), emitEv(evaluate)], `Fail pack ${i}`));
    }
    const c1 = b.cond(pcmp('pack', '==', 'p1'), 'Pack 1?');
    const c2 = b.cond(pcmp('pack', '==', 'p2'), 'Pack 2?');
    b.w(c1, heads[0], { branch: 'true' }); b.w(c1, c2, { branch: 'false' });
    b.w(c2, heads[1], { branch: 'true' }); b.w(c2, heads[2], { branch: 'false' });
    return c1;
  })();
  // Repairs need the fault-lamp clear only when the other two packs are healthy.
  const repairHead = (() => {
    const mkRepair = (i: number) => {
      const others = [1, 2, 3].filter((x) => x !== i);
      const clearPath = toHub([setVar(`failed${i}`, false), setOut('faultLamp', false), emitEv(evaluate)], `Repair pack ${i} (last fault)`);
      const plainPath = toHub([setVar(`failed${i}`, false), emitEv(evaluate)], `Repair pack ${i}`);
      const cO1 = b.cond(vcmp(`failed${others[0]}`, '==', true), 'Other faulted?');
      const cO2 = b.cond(vcmp(`failed${others[1]}`, '==', true), 'Other faulted?');
      b.w(cO1, plainPath, { branch: 'true' }); b.w(cO1, cO2, { branch: 'false' });
      b.w(cO2, plainPath, { branch: 'true' }); b.w(cO2, clearPath, { branch: 'false' });
      return cO1;
    };
    const r1 = mkRepair(1); const r2 = mkRepair(2); const r3 = mkRepair(3);
    const c1 = b.cond(pcmp('pack', '==', 'p1'), 'Pack 1?');
    const c2 = b.cond(pcmp('pack', '==', 'p2'), 'Pack 2?');
    b.w(c1, r1, { branch: 'true' }); b.w(c1, c2, { branch: 'false' });
    b.w(c2, r2, { branch: 'true' }); b.w(c2, r3, { branch: 'false' });
    return c1;
  })();
  for (const s of all) {
    b.w(s, failHead, { event: 'packFailed' });
    b.w(s, repairHead, { event: 'packRepaired' });
  }

  for (const s of all.slice(1)) b.w(s, 'hub', { event: evaluate });

  // Selection ladder: weakest healthy pack below level 3. Var≤var guards are
  // enumerated over the 0–3 level range (cmp targets are literals only).
  const varLe = (a: string, b: string): GuardExpr =>
    orG(
      vcmp(a, '==', 0),
      andG(vcmp(a, '==', 1), vcmp(b, '>=', 1)),
      andG(vcmp(a, '==', 2), vcmp(b, '>=', 2)),
      andG(vcmp(a, '==', 3), vcmp(b, '==', 3)),
    );
  const sel = (i: number) => {
    const others = [1, 2, 3].filter((x) => x !== i);
    const guards: GuardExpr[] = [
      vcmp(`failed${i}`, '==', false),
      vcmp(`lvl${i}`, '<', 3),
      ...others.map((o) => orG(vcmp(`failed${o}`, '==', true), varLe(`lvl${i}`, `lvl${o}`))),
    ];
    return andG(...guards);
  };
  const selPath = (i: number) => {
    const p = b.acts([setVar('charging', `p${i}`)], `Charge pack ${i}`);
    b.w(p.tail, `chg${i}`);
    return p.head;
  };
  const nonePath = b.acts([setVar('charging', 'none')], 'Charge none');
  b.w(nonePath.tail, 'noneCfg');
  const cSel3 = b.cond(sel(3), 'Pack 3 weakest healthy?');
  const cSel2 = b.cond(sel(2), 'Pack 2 weakest healthy?');
  const cSel1 = b.cond(sel(1), 'Pack 1 weakest healthy?');
  b.w(cSel3, selPath(3), { branch: 'true' }); b.w(cSel3, nonePath.head, { branch: 'false' });
  b.w(cSel2, selPath(2), { branch: 'true' }); b.w(cSel2, cSel3, { branch: 'false' });
  b.w(cSel1, selPath(1), { branch: 'true' }); b.w(cSel1, cSel2, { branch: 'false' });
  b.w('hub', cSel1, { event: evaluate });

  b.w('start', 'hub');
  return b.done();
}

/** L74 — four-state crossing sequence, no hub needed. */
function ref74(): EditorGraph {
  const b = mk();
  b.state('idle', 'Open', sets(['roadGreenLamp', true], ['roadRedLamp', false], ['barrierLamp', false], ['trainLamp', false]));
  b.state('securing', 'Securing', [...sets(['roadGreenLamp', false], ['roadRedLamp', true], ['barrierLamp', false], ['trainLamp', true]), startT('secure', 8)]);
  b.state('closed', 'Closed', sets(['roadGreenLamp', false], ['roadRedLamp', true], ['barrierLamp', true], ['trainLamp', true]));
  b.state('raising', 'Raising', [...sets(['roadGreenLamp', false], ['roadRedLamp', true], ['barrierLamp', false], ['trainLamp', true]), cancelT('secure'), startT('raise', 6)]);

  const countCross = b.acts([incVar('crossings')], 'Count crossing');
  const passedFromSecuring = countCross.head;
  b.w(countCross.tail, 'raising');

  b.w('idle', 'securing', { event: 'trainDetected' });
  b.w('idle', 'idle', { event: 'trainPassed' });
  b.w('idle', 'idle', { event: 'timerExpired' });

  b.w('securing', 'securing', { event: 'trainDetected' });
  b.w('securing', passedFromSecuring, { event: 'trainPassed' });
  b.w('securing', 'closed', { event: 'timerExpired' });

  b.w('closed', passedFromSecuring, { event: 'trainPassed' });
  b.w('closed', 'closed', { event: 'trainDetected' });
  b.w('closed', 'closed', { event: 'timerExpired' });

  b.w('raising', 'securing', { event: 'trainDetected' });
  b.w('raising', 'raising', { event: 'trainPassed' });
  b.w('raising', 'idle', { event: 'timerExpired' });

  b.w('start', 'idle');
  return b.done();
}


/* ------------------------------------------------------------------ ref75 */
/** L75 — two robots share one cell: the hub picks robot 1, then robot 2,
 *  pausing a robot whose zone is occupied; e-stop latches until inspection. */
function ref75(): EditorGraph {
  const b = mk();
  const choose = 'choose75';
  b.state('hub75', 'Hub');
  b.state('idle', 'Idle', [...sets(['robot1Lamp', false], ['robot2Lamp', false], ['estopLamp', false]), cancelT('cycle1'), cancelT('cycle2')]);
  b.state('mov1', 'Robot 1 running', [...sets(['robot1Lamp', true], ['robot2Lamp', false], ['estopLamp', false]), cancelT('cycle2'), startT('cycle1', 20)]);
  b.state('mov2', 'Robot 2 running', [...sets(['robot2Lamp', true], ['robot1Lamp', false], ['estopLamp', false]), cancelT('cycle1'), startT('cycle2', 20)]);
  b.state('hold1', 'Robot 1 paused', [...sets(['robot1Lamp', false], ['robot2Lamp', false], ['estopLamp', false]), cancelT('cycle1')]);
  b.state('hold2', 'Robot 2 paused', [...sets(['robot1Lamp', false], ['robot2Lamp', false], ['estopLamp', false]), cancelT('cycle2')]);
  b.state('estop', 'Emergency stop', [...sets(['robot1Lamp', false], ['robot2Lamp', false], ['estopLamp', true]), cancelT('cycle1'), cancelT('cycle2')]);
  const resting = ['idle', 'mov1', 'mov2', 'hold1', 'hold2', 'estop', 'hub75'];
  b.w('start', 'hub75');

  // Landing chains (tails -> hub); the hub ladder then picks the resting state.
  const land = (actions: FSMAction[]) => { const c = b.acts([...actions, emitEv(choose)], 'Land'); b.w(c.tail, 'hub75'); return c.head; };
  const startHead = land([setVar('work1', true), setVar('work2', true)]);
  const stopHead = land([setVar('work1', false), setVar('work2', false)]);
  const estopHead = land([setVar('estopped', true)]);
  const zoneLand = (occupied: boolean) => {
    const z1 = land([setVar('zone1Occ', occupied), setOut('zone1Lamp', occupied)]);
    const z2 = land([setVar('zone2Occ', occupied), setOut('zone2Lamp', occupied)]);
    const cz = b.cond(pcmp('zone', '==', 'z1'), 'Zone 1?');
    b.w(cz, z1, { branch: 'true' }); b.w(cz, z2, { branch: 'false' });
    return cz;
  };
  const zOccHead = zoneLand(true);
  const zClrHead = zoneLand(false);
  // Cycle completions land runs/work updates, then re-choose.
  const cyc1 = land([incVar('runs'), setVar('work1', false)]);
  const cyc2 = land([incVar('runs'), setVar('work2', false)]);
  const timerElse = land([]);
  const ct1 = b.cond(pcmp('timer', '==', 'cycle1'), 'Cycle 1?');
  const ct2 = b.cond(pcmp('timer', '==', 'cycle2'), 'Cycle 2?');
  b.w(ct1, cyc1, { branch: 'true' }); b.w(ct1, ct2, { branch: 'false' });
  b.w(ct2, cyc2, { branch: 'true' }); b.w(ct2, timerElse, { branch: 'false' });

  // Hub choose ladder: estop > robot 1 > robot 2 > holds > idle.
  const leaf = (dummyVar: string, dummyVal: Scalar, target: string) => {
    const c = b.acts([setVar(dummyVar, dummyVal)], 'Go');
    b.w(c.tail, target);
    return c.head;
  };
  const cEstop = b.cond(vcmp('estopped', '==', true), 'Stopped?');
  const cR1 = b.cond(andG(vcmp('work1', '==', true), vcmp('zone1Occ', '==', false)), 'Robot 1 free?');
  const cR2 = b.cond(andG(vcmp('work2', '==', true), vcmp('zone2Occ', '==', false)), 'Robot 2 free?');
  const cH1 = b.cond(vcmp('work1', '==', true), 'Robot 1 waiting?');
  const cH2 = b.cond(vcmp('work2', '==', true), 'Robot 2 waiting?');
  b.w('hub75', cEstop, { event: choose });
  b.w(cEstop, leaf('estopped', true, 'estop'), { branch: 'true' }); b.w(cEstop, cR1, { branch: 'false' });
  b.w(cR1, leaf('estopped', false, 'mov1'), { branch: 'true' }); b.w(cR1, cR2, { branch: 'false' });
  b.w(cR2, leaf('estopped', false, 'mov2'), { branch: 'true' }); b.w(cR2, cH1, { branch: 'false' });
  b.w(cH1, leaf('estopped', false, 'hold1'), { branch: 'true' }); b.w(cH1, cH2, { branch: 'false' });
  b.w(cH2, leaf('estopped', false, 'hold2'), { branch: 'true' }); b.w(cH2, leaf('estopped', false, 'idle'), { branch: 'false' });

  // Inspection / reset handling.
  const inspHere = b.acts([setVar('inspected', true)], 'Inspected');
  b.w(inspHere.tail, 'estop');
  const inspGo = land([setVar('inspected', true)]);
  const resetOk = land([setVar('estopped', false), setVar('inspected', false)]);
  const resetNo = b.acts([setVar('inspected', false)], 'Reset refused');
  b.w(resetNo.tail, 'estop');
  const cInsp = b.cond(vcmp('inspected', '==', true), 'Inspected?');
  b.w(cInsp, resetOk, { branch: 'true' }); b.w(cInsp, resetNo.head, { branch: 'false' });
  const resetGo = land([]);

  for (const s of resting) {
    b.w(s, startHead, { event: 'startWork' });
    b.w(s, stopHead, { event: 'stopWork' });
    b.w(s, estopHead, { event: 'estopPressed' });
    b.w(s, zOccHead, { event: 'zoneOccupied' });
    b.w(s, zClrHead, { event: 'zoneClear' });
    b.w(s, ct1, { event: 'timerExpired' });
    if (s === 'estop') {
      b.w(s, inspHere.head, { event: 'inspectDone' });
      b.w(s, cInsp, { event: 'resetPressed' });
    } else {
      b.w(s, inspGo, { event: 'inspectDone' });
      b.w(s, resetGo, { event: 'resetPressed' });
    }
  }
  return b.done();
}

/* ------------------------------------------------------------------ ref76 */
/** L76 — priority allocator: critical, then normal A, then normal B share
 *  `cap` units; the hub ladder recomputes lamps after every change. */
function ref76(): EditorGraph {
  const b = mk();
  const evaluate = 'eval76';
  const comboId = (c: number, a: number, bb: number, k: number) => `s${c}${a}${bb}${k}`;
  // Hub entry forces normBLamp off: the safety invariant mixes vars with
  // lamps, and at the hub boundary vars are fresh while lamps are stale.
  b.state('hub76', 'Hub', [setOut('normBLamp', false)]);
  const allStates: string[] = ['hub76'];
  for (let c = 0; c <= 1; c += 1) for (let a = 0; a <= 1; a += 1) for (let bb = 0; bb <= 1; bb += 1) {
    for (let k = 0; k <= 3; k += 1) {
      let rem = k;
      const critOn = c === 1 && rem > 0; if (critOn) rem -= 1;
      const aOn = a === 1 && rem > 0; if (aOn) rem -= 1;
      const bOn = bb === 1 && rem > 0;
      const shed = (c === 1 && !critOn) || (a === 1 && !aOn) || (bb === 1 && !bOn);
      const id = comboId(c, a, bb, k);
      b.state(id, 'Panel', sets(['critLamp', critOn], ['normALamp', aOn], ['normBLamp', bOn], ['shedLamp', shed]));
      allStates.push(id);
    }
  }
  b.w('start', 'hub76');
  // Two-phase: land vars into the hub, then allocate from fresh vars.
  const land = (actions: FSMAction[]) => { const ch = b.acts([...actions, emitEv(evaluate)], 'Land'); b.w(ch.tail, 'hub76'); return ch.head; };
  const circuitLand = (on: boolean) => {
    const heads = (['crit', 'normA', 'normB'] as const).map((cir) => land([setVar(`on${cir[0].toUpperCase()}${cir.slice(1)}`, on)]));
    const c1 = b.cond(pcmp('circuit', '==', 'crit'), 'Critical?');
    const c2 = b.cond(pcmp('circuit', '==', 'normA'), 'Normal A?');
    b.w(c1, heads[0], { branch: 'true' }); b.w(c1, c2, { branch: 'false' });
    b.w(c2, heads[1], { branch: 'true' }); b.w(c2, heads[2], { branch: 'false' });
    return c1;
  };
  const onHead = circuitLand(true);
  const offHead = circuitLand(false);
  const upHead = land([incVar('cap')]);
  const downHead = land([decVar('cap')]);

  // Sequential exact-match ladder over (onCrit, onNormA, onNormB, cap).
  let prevCond: string | null = null;
  let firstCond: string | null = null;
  for (let c = 0; c <= 1; c += 1) for (let a = 0; a <= 1; a += 1) for (let bb = 0; bb <= 1; bb += 1) for (let k = 0; k <= 3; k += 1) {
    const id = comboId(c, a, bb, k);
    const cond = b.cond(andG(
      vcmp('onCrit', '==', c === 1), vcmp('onNormA', '==', a === 1),
      vcmp('onNormB', '==', bb === 1), vcmp('cap', '==', k),
    ), 'Allocation?');
    if (firstCond === null) { firstCond = cond; b.w('hub76', cond, { event: evaluate }); }
    if (prevCond) b.w(prevCond, cond, { branch: 'false' });
    b.w(cond, id, { branch: 'true' });
    prevCond = cond;
  }
  const fallback = b.acts([setVar('onCrit', false)], 'Fallback');
  b.w(fallback.tail, comboId(0, 0, 0, 0));
  b.w(prevCond!, fallback.head, { branch: 'false' });
  void firstCond;

  for (const s of allStates) {
    b.w(s, onHead, { event: 'circuitOn' });
    b.w(s, offHead, { event: 'circuitOff' });
    b.w(s, upHead, { event: 'capacityUp' });
    b.w(s, downHead, { event: 'capacityDown' });
  }
  return b.done();
}

/* ------------------------------------------------------------------ ref77 */
/** L77 — ventilation: gas bands set the base fan speed, lost airflow adds
 *  one (silently), and the evacuation latch needs gas ≥ 8 or ≥ 5 with the
 *  airflow down; it clears below 3. */
function ref77(): EditorGraph {
  const b = mk();
  const evaluate = 'eval77';
  b.state('hub77', 'Hub');
  const fanSets = (speed: number, alarm: boolean, evac: boolean, airflow: boolean): FSMAction[] => sets(
    ['fan1Lamp', speed === 1], ['fan2Lamp', speed === 2], ['fan3Lamp', speed === 3],
    ['alarmLamp', alarm], ['evacLamp', evac], ['airflowLamp', airflow],
  );
  b.state('f1', 'Fan 1', fanSets(1, false, false, true));
  b.state('f2', 'Fan 2', fanSets(2, false, false, true));
  b.state('f2b', 'Fan 2 boost', fanSets(2, false, false, false));
  b.state('f2e', 'Fan 2 evacuating', fanSets(2, false, true, true));
  b.state('f3', 'Fan 3', fanSets(3, true, false, true));
  b.state('f3e', 'Fan 3 evacuating', fanSets(3, true, true, true));
  b.state('f3b', 'Fan 3 boost', fanSets(3, false, false, false));
  b.state('f3be', 'Fan 3 boost evacuating', fanSets(3, false, true, false));
  b.state('f3bae', 'Fan 3 alarm evacuating', fanSets(3, true, true, false));
  const resting = ['f1', 'f2', 'f2b', 'f2e', 'f3', 'f3e', 'f3b', 'f3be', 'f3bae', 'hub77'];
  b.w('start', 'f1');

  // Gas landing: enumerate the 0–10 reading range (setVar takes literals).
  const gasChains: string[] = [];
  for (let v = 0; v <= 10; v += 1) {
    const ch = b.acts([setVar('gas', v), emitEv(evaluate)], `Gas ${v}`);
    b.w(ch.tail, 'hub77');
    gasChains.push(ch.head);
  }
  let gasHead = gasChains[10];
  let nextCond: string | null = null;
  for (let v = 9; v >= 0; v -= 1) {
    const c = b.cond(pcmp('value', '==', v), `Gas ${v}?`);
    b.w(c, gasChains[v], { branch: 'true' });
    b.w(c, nextCond ?? gasChains[10], { branch: 'false' });
    nextCond = c;
    gasHead = c;
  }
  // Airflow landing.
  const airT = b.acts([setVar('airflowOk', true), emitEv(evaluate)], 'Airflow OK');
  const airF = b.acts([setVar('airflowOk', false), emitEv(evaluate)], 'Airflow lost');
  b.w(airT.tail, 'hub77'); b.w(airF.tail, 'hub77');
  const cAir = b.cond(pcmp('ok', '==', true), 'Airflow OK?');
  b.w(cAir, airT.head, { branch: 'true' }); b.w(cAir, airF.head, { branch: 'false' });

  // Hub ladder: each leaf fixes fanSpeed (+ the evacuation latch) then rests.
  type Leaf = { guard: GuardExpr; speed: number; evac: boolean | null; target: string };
  const g = vcmp('gas', '<', 3);
  const gHigh = vcmp('gas', '>=', 8);
  const g6 = vcmp('gas', '>=', 6);
  const g5 = vcmp('gas', '==', 5);
  const g34 = andG(vcmp('gas', '>=', 3), vcmp('gas', '<=', 4));
  const ok = vcmp('airflowOk', '==', true);
  const bad = notG(ok);
  const ev = vcmp('evacuating', '==', true);
  const nev = vcmp('evacuating', '==', false);
  const leaves: Leaf[] = [
    { guard: andG(g, ok), speed: 1, evac: false, target: 'f1' },
    { guard: andG(g, bad), speed: 2, evac: false, target: 'f2b' },
    { guard: andG(gHigh, ok), speed: 3, evac: true, target: 'f3e' },
    { guard: andG(gHigh, bad), speed: 3, evac: true, target: 'f3bae' },
    { guard: andG(g6, ok, ev), speed: 3, evac: null, target: 'f3e' },
    { guard: andG(g6, ok, nev), speed: 3, evac: null, target: 'f3' },
    { guard: andG(g6, bad), speed: 3, evac: true, target: 'f3bae' },
    { guard: andG(g5, ok, ev), speed: 2, evac: null, target: 'f2e' },
    { guard: andG(g5, ok, nev), speed: 2, evac: null, target: 'f2' },
    { guard: andG(g5, bad), speed: 3, evac: true, target: 'f3be' },
    { guard: andG(g34, ok, ev), speed: 2, evac: null, target: 'f2e' },
    { guard: andG(g34, ok, nev), speed: 2, evac: null, target: 'f2' },
    { guard: andG(g34, bad, ev), speed: 3, evac: null, target: 'f3be' },
    { guard: andG(g34, bad, nev), speed: 3, evac: null, target: 'f3b' },
  ];
  let prev: string | null = null;
  leaves.forEach((lf, i) => {
    const acts: FSMAction[] = [setVar('fanSpeed', lf.speed)];
    if (lf.evac !== null) acts.push(setVar('evacuating', lf.evac));
    const ch = b.acts(acts, 'Ventilate');
    b.w(ch.tail, lf.target);
    const c = b.cond(lf.guard, `Band ${i + 1}?`);
    if (prev === null) b.w('hub77', c, { event: evaluate });
    else b.w(prev, c, { branch: 'false' });
    b.w(c, ch.head, { branch: 'true' });
    prev = c;
  });
  const fb = b.acts([setVar('fanSpeed', 1), setVar('evacuating', false)], 'Fallback');
  b.w(fb.tail, 'f1');
  b.w(prev!, fb.head, { branch: 'false' });

  for (const s of resting) {
    b.w(s, gasHead, { event: 'gasReading' });
    b.w(s, cAir, { event: 'airflowChanged' });
  }
  return b.done();
}


/* ------------------------------------------------------------------ ref78 */
/** L78 — furnace sequence: sensor-gated start, purge → ignite → heat → run,
 *  flame-out retries (three strikes fault), fault/reset, shutdown cooling. */
function ref78(): EditorGraph {
  const b = mk();
  const allOff = sets(['purgeLamp', false], ['flameLamp', false], ['heatLamp', false], ['runningLamp', false], ['alarmLamp', false], ['deniedLamp', false]);
  b.state('hub78', 'Hub');
  b.state('idle', 'Idle', allOff);
  b.state('denied', 'Start denied', [...allOff, setOut('deniedLamp', true)]);
  b.state('purging', 'Purging', [setOut('purgeLamp', true), setOut('flameLamp', false), setOut('heatLamp', false), setOut('runningLamp', false), setOut('alarmLamp', false), setOut('deniedLamp', false), startT('purge', 10)]);
  b.state('igniting', 'Igniting', [...allOff, startT('ignite', 5)]);
  b.state('heating', 'Heating', [setOut('purgeLamp', false), setOut('flameLamp', true), setOut('heatLamp', true), setOut('runningLamp', false), setOut('alarmLamp', false), setOut('deniedLamp', false), startT('heat', 20)]);
  b.state('running', 'Running', [setOut('purgeLamp', false), setOut('flameLamp', true), setOut('heatLamp', false), setOut('runningLamp', true), setOut('alarmLamp', false), setOut('deniedLamp', false)]);
  b.state('fault', 'Fault', [setOut('purgeLamp', false), setOut('flameLamp', false), setOut('heatLamp', false), setOut('runningLamp', false), setOut('alarmLamp', true), setOut('deniedLamp', false)]);
  b.state('cooling', 'Cooling down', [...allOff, startT('cool', 8)]);
  const phases = ['idle', 'denied', 'purging', 'igniting', 'heating', 'running', 'fault', 'cooling'];
  const resting = [...phases, 'hub78'];
  b.w('start', 'idle');

  const leaf = (target: string, actions: FSMAction[]) => { const ch = b.acts(actions, 'Go'); b.w(ch.tail, target); return ch.head; };
  const toHub = (actions: FSMAction[]) => leaf('hub78', actions);

  // Phase timers advance mode and rest in the next phase.
  b.w('purging', leaf('igniting', [setVar('mode', 'igniting')]), { event: 'timerExpired' });
  b.w('igniting', leaf('heating', [setVar('mode', 'heating')]), { event: 'timerExpired' });
  b.w('heating', leaf('running', [setVar('mode', 'running')]), { event: 'timerExpired' });
  b.w('cooling', leaf('idle', [setVar('mode', 'idle')]), { event: 'timerExpired' });
  for (const s of ['idle', 'denied', 'fault', 'running', 'hub78']) b.w(s, toHub([emitEv('go78')]), { event: 'timerExpired' });

  // Start gate at the hub: idle + good sensor -> purging; bad sensor -> denied.
  const cMode = b.cond(vcmp('mode', '==', 'idle'), 'Idle?');
  const cSens = b.cond(vcmp('sensorOk', '==', true), 'Sensor OK?');
  b.w('hub78', cMode, { event: 'start78' });
  b.w(cMode, cSens, { branch: 'true' });
  b.w(cMode, toHub([emitEv('go78')]), { branch: 'false' });
  b.w(cSens, leaf('purging', [setVar('tries', 0), setVar('mode', 'purging')]), { branch: 'true' });
  b.w(cSens, leaf('denied', [incVar('denials')]), { branch: 'false' });

  // go78 ladder: rest in the phase the mode var names.
  const modeStates: [string, string][] = [
    ['idle', 'idle'], ['purging', 'purging'], ['igniting', 'igniting'],
    ['heating', 'heating'], ['running', 'running'], ['fault', 'fault'], ['shutdown', 'cooling'],
  ];
  let prevGo: string | null = null;
  for (const [mode, target] of modeStates) {
    const c = b.cond(vcmp('mode', '==', mode), `Mode ${mode}?`);
    if (prevGo === null) b.w('hub78', c, { event: 'go78' }); else b.w(prevGo, c, { branch: 'false' });
    b.w(c, leaf(target, [setVar('mode', mode)]), { branch: 'true' });
    prevGo = c;
  }
  b.w(prevGo!, leaf('idle', [setVar('mode', 'idle')]), { branch: 'false' });

  // Retry check: third failed ignition faults.
  const cRetry = b.cond(vcmp('tries', '>=', 3), 'Third strike?');
  b.w('hub78', cRetry, { event: 'retry78' });
  b.w(cRetry, leaf('fault', [setVar('mode', 'fault')]), { branch: 'true' });
  b.w(cRetry, 'igniting', { branch: 'false' });

  // Flame loss per phase.
  const retryChain = b.acts([incVar('tries'), emitEv('retry78')], 'Flame lost in ignition');
  b.w(retryChain.tail, 'hub78');
  b.w('igniting', retryChain.head, { event: 'flameLost' });
  for (const s of ['purging', 'heating', 'running']) b.w(s, leaf('fault', [setVar('mode', 'fault')]), { event: 'flameLost' });
  const selfMode: Record<string, string> = { idle: 'idle', denied: 'idle', fault: 'fault', cooling: 'shutdown' };
  for (const s of Object.keys(selfMode)) b.w(s, leaf(s, [setVar('mode', selfMode[s])]), { event: 'flameLost' });
  b.w('hub78', toHub([emitEv('go78')]), { event: 'flameLost' });

  // Reset: fault/denied return to idle; elsewhere re-route by mode.
  b.w('fault', leaf('idle', [setVar('mode', 'idle'), setVar('tries', 0)]), { event: 'resetPressed' });
  b.w('denied', leaf('idle', [setVar('mode', 'idle')]), { event: 'resetPressed' });
  for (const s of resting) {
    if (s !== 'fault' && s !== 'denied') b.w(s, toHub([emitEv('go78')]), { event: 'resetPressed' });
    b.w(s, toHub([emitEv('start78')]), { event: 'startPressed' });
  }
  // Shutdown: lit phases cool down; elsewhere re-route by mode.
  for (const s of resting) {
    if (s === 'heating' || s === 'running') b.w(s, leaf('cooling', [setVar('mode', 'shutdown')]), { event: 'shutdownPressed' });
    else b.w(s, toHub([emitEv('go78')]), { event: 'shutdownPressed' });
  }
  // Sensor changes land the var and re-rest in the same phase.
  for (const s of phases) {
    const c = b.cond(pcmp('ok', '==', true), 'Sensor OK?');
    b.w(c, leaf(s, [setVar('sensorOk', true)]), { branch: 'true' });
    b.w(c, leaf(s, [setVar('sensorOk', false)]), { branch: 'false' });
    b.w(s, c, { event: 'sensorOkChanged' });
  }
  b.w('hub78', toHub([emitEv('go78')]), { event: 'sensorOkChanged' });
  return b.done();
}

/* ------------------------------------------------------------------ ref79 */
/** L79 — single-reservation intersection: one holder at a time, an emergency
 *  request revokes a normal holder, pending slots are depth-1 per class. */
function ref79(): EditorGraph {
  const b = mk();
  const dirs = ['north', 'south', 'east', 'west'] as const;
  const grantSets = (d: string, emergency: boolean, revoke: boolean): FSMAction[] => sets(
    ['grantLamp', true], ['emergencyLamp', emergency], ['revokeLamp', revoke],
    ['northLamp', d === 'north'], ['southLamp', d === 'south'], ['eastLamp', d === 'east'], ['westLamp', d === 'west'],
  );
  b.state('hub79', 'Hub');
  b.state('idle', 'Idle', sets(['grantLamp', false], ['emergencyLamp', false], ['revokeLamp', false], ['northLamp', false], ['southLamp', false], ['eastLamp', false], ['westLamp', false]));
  const resting: string[] = ['idle', 'hub79'];
  for (const d of dirs) {
    b.state(`gN-${d}`, 'Normal granted', grantSets(d, false, false));
    b.state(`gE-${d}`, 'Emergency granted', grantSets(d, true, false));
    b.state(`gR-${d}`, 'Revoked grant', grantSets(d, true, true));
    resting.push(`gN-${d}`, `gE-${d}`, `gR-${d}`);
  }
  b.w('start', 'idle');

  const land = (actions: FSMAction[]) => { const ch = b.acts([...actions, emitEv('go79')], 'Land'); b.w(ch.tail, 'hub79'); return ch.head; };
  // reserveRequest: vehicle ladder × direction ladder into the class slot.
  const dirLadder = (emergency: boolean) => {
    let head: string | null = null;
    let prev: string | null = null;
    for (const d of dirs) {
      const ch = emergency
        ? land([setVar('pendEmergDir', d), setVar('hasPendEmerg', true)])
        : land([setVar('pendNormDir', d), setVar('hasPendNorm', true)]);
      const c = b.cond(pcmp('dir', '==', d), `${d}?`);
      b.w(c, ch, { branch: 'true' });
      if (prev) b.w(prev, c, { branch: 'false' });
      prev = c;
      head ??= c;
    }
    const fb = emergency
      ? land([setVar('pendEmergDir', 'north'), setVar('hasPendEmerg', true)])
      : land([setVar('pendNormDir', 'north'), setVar('hasPendNorm', true)]);
    b.w(prev!, fb, { branch: 'false' });
    return head!;
  };
  const cVeh = b.cond(pcmp('vehicle', '==', 'emergency'), 'Emergency?');
  b.w(cVeh, dirLadder(true), { branch: 'true' });
  b.w(cVeh, dirLadder(false), { branch: 'false' });
  // pathClear: only the current holder's class releases the reservation.
  const clearChain = (veh: string) => {
    const cHold = b.cond(vcmp('holder', '==', veh), 'Is holder?');
    b.w(cHold, land([setVar('holder', 'none'), setVar('resDir', 'none')]), { branch: 'true' });
    b.w(cHold, land([]), { branch: 'false' });
    return cHold;
  };
  const cVeh2 = b.cond(pcmp('vehicle', '==', 'emergency'), 'Emergency?');
  b.w(cVeh2, clearChain('emergency'), { branch: 'true' });
  b.w(cVeh2, clearChain('normal'), { branch: 'false' });

  // Hub ladder: re-grant > revoke > fresh emergency > fresh normal > idle.
  type Leaf = { guard: GuardExpr; actions: FSMAction[]; target: string };
  const leaves: Leaf[] = [];
  for (const d of dirs) leaves.push({ guard: andG(vcmp('holder', '==', 'emergency'), vcmp('resDir', '==', d)), actions: [setVar('holder', 'emergency')], target: `gE-${d}` });
  for (const d of dirs) leaves.push({ guard: andG(vcmp('holder', '==', 'normal'), vcmp('hasPendEmerg', '==', false), vcmp('resDir', '==', d)), actions: [setVar('holder', 'normal')], target: `gN-${d}` });
  for (const d of dirs) leaves.push({ guard: andG(vcmp('holder', '==', 'normal'), vcmp('hasPendEmerg', '==', true), vcmp('pendEmergDir', '==', d)), actions: [incVar('revocations'), setVar('holder', 'emergency'), setVar('resDir', d), setVar('hasPendEmerg', false)], target: `gR-${d}` });
  for (const d of dirs) leaves.push({ guard: andG(vcmp('holder', '==', 'none'), vcmp('hasPendEmerg', '==', true), vcmp('pendEmergDir', '==', d)), actions: [setVar('holder', 'emergency'), setVar('resDir', d), setVar('hasPendEmerg', false)], target: `gE-${d}` });
  for (const d of dirs) leaves.push({ guard: andG(vcmp('holder', '==', 'none'), vcmp('hasPendEmerg', '==', false), vcmp('hasPendNorm', '==', true), vcmp('pendNormDir', '==', d)), actions: [setVar('holder', 'normal'), setVar('resDir', d), setVar('hasPendNorm', false)], target: `gN-${d}` });
  let prevLeaf: string | null = null;
  leaves.forEach((lf, i) => {
    const ch = b.acts(lf.actions, 'Grant');
    b.w(ch.tail, lf.target);
    const c = b.cond(lf.guard, `Grant ${i + 1}?`);
    if (prevLeaf === null) b.w('hub79', c, { event: 'go79' });
    else b.w(prevLeaf, c, { branch: 'false' });
    b.w(c, ch.head, { branch: 'true' });
    prevLeaf = c;
  });
  const fb = b.acts([setVar('holder', 'none'), setVar('resDir', 'none')], 'Idle');
  b.w(fb.tail, 'idle');
  b.w(prevLeaf!, fb.head, { branch: 'false' });

  for (const s of resting) {
    b.w(s, cVeh, { event: 'reserveRequest' });
    b.w(s, cVeh2, { event: 'pathClear' });
  }
  return b.done();
}

/* ------------------------------------------------------------------ ref80 */
/** L80 — three-section grid: a faulted section goes dark, except north rides
 *  through on the tie line while either neighbour is healthy. */
function ref80(): EditorGraph {
  const b = mk();
  // Hub entry keeps the tie⇒faultN invariant safe at the hub boundary
  // (fault vars are fresh there, lamps still stale).
  b.state('hub80', 'Hub', [setOut('northLamp', true), setOut('tieLamp', false)]);
  const resting: string[] = ['hub80'];
  const comboId = (fN: boolean, fE: boolean, fS: boolean) => `c${fN ? 1 : 0}${fE ? 1 : 0}${fS ? 1 : 0}`;
  for (const fN of [false, true]) for (const fE of [false, true]) for (const fS of [false, true]) {
    const tie = fN && (!fE || !fS);
    b.state(comboId(fN, fE, fS), 'Grid', sets(
      ['northLamp', !fN || tie], ['eastLamp', !fE], ['southLamp', !fS],
      ['northFaultLamp', fN], ['eastFaultLamp', fE], ['southFaultLamp', fS], ['tieLamp', tie],
    ));
    resting.push(comboId(fN, fE, fS));
  }
  const boot = b.acts([emitEv('go80')], 'Boot');
  b.w('start', boot.head);
  b.w(boot.tail, 'hub80');

  const land = (actions: FSMAction[]) => { const ch = b.acts([...actions, emitEv('go80')], 'Land'); b.w(ch.tail, 'hub80'); return ch.head; };
  const sectionLadder = (fault: boolean) => {
    const cN = b.cond(pcmp('section', '==', 'north'), 'North?');
    const cE = b.cond(pcmp('section', '==', 'east'), 'East?');
    b.w(cN, land([setVar('faultN', fault)]), { branch: 'true' });
    b.w(cN, cE, { branch: 'false' });
    b.w(cE, land([setVar('faultE', fault)]), { branch: 'true' });
    b.w(cE, land([setVar('faultS', fault)]), { branch: 'false' });
    return cN;
  };
  const faultHead = sectionLadder(true);
  const repairHead = sectionLadder(false);

  let prev: string | null = null;
  for (const fN of [false, true]) for (const fE of [false, true]) for (const fS of [false, true]) {
    const c = b.cond(andG(vcmp('faultN', '==', fN), vcmp('faultE', '==', fE), vcmp('faultS', '==', fS)), 'Combo?');
    if (prev === null) b.w('hub80', c, { event: 'go80' });
    else b.w(prev, c, { branch: 'false' });
    b.w(c, comboId(fN, fE, fS), { branch: 'true' });
    prev = c;
  }
  const fb = b.acts([setVar('faultN', false)], 'Fallback');
  b.w(fb.tail, comboId(false, false, false));
  b.w(prev!, fb.head, { branch: 'false' });

  for (const s of resting) {
    b.w(s, faultHead, { event: 'sectionFault' });
    b.w(s, repairHead, { event: 'sectionRepaired' });
  }
  return b.done();
}

function referenceSolution(levelId: number): EditorGraph {
  switch (levelId) {
    case 71: return ref71();
    case 72: return ref72();
    case 73: return ref73();
    case 74: return ref74();
    case 75: return ref75();
    case 76: return ref76();
    case 77: return ref77();
    case 78: return ref78();
    case 79: return ref79();
    case 80: return ref80();
    default:
      return G([N.start(), N.state('idle', 'Idle')], [E('start', 'idle')]);
  }
}

function verify(level: LevelDef, graph: EditorGraph) {
  const { machine, issues } = compileGraph(graph, level.catalogs);
  expect(issues.filter((i) => i.severity === 'error')).toEqual([]);
  expect(machine).not.toBeNull();
  return verifyMachine(machine!, level.scenarios, {
    nodeCount: graph.nodes.length,
    parNodes: level.parNodes,
    passScore: level.passScore,
    hintLevel: 0,
  });
}


describe('Certification 08 solvability', () => {
  for (let id = 71; id <= 80; id += 1) {
    it(`Level ${id} reference machine passes its contract`, () => {
      const level = getLevel(id)!;
      expect(level).toBeDefined();
      const result = verify(level, referenceSolution(id));
      const failures = result.requirementResults.filter((r) => !r.passed);
      expect(failures.map((f) => `${f.scenario} :: ${f.requirement.id} :: ${f.detail}`)).toEqual([]);
      expect(result.passed).toBe(true);
      expect(result.score).toBeGreaterThanOrEqual(700);
    });
  }
});

/* ------------------------------------------------------------------ alt80 */
/** Alternate L80 topology (no allocation hub): each landing chain falls
 *  straight into a small ladder keyed on the two fault vars it did NOT just
 *  change, so every guard reads fresh values in a single transition. */
function alt80(): EditorGraph {
  const b = mk();
  b.state('hub80a', 'Hub', [setOut('northLamp', true), setOut('tieLamp', false)]);
  const comboId = (fN: boolean, fE: boolean, fS: boolean) => `c${fN ? 1 : 0}${fE ? 1 : 0}${fS ? 1 : 0}`;
  const resting: string[] = ['hub80a'];
  for (const fN of [false, true]) for (const fE of [false, true]) for (const fS of [false, true]) {
    const tie = fN && (!fE || !fS);
    b.state(comboId(fN, fE, fS), 'Grid', sets(
      ['northLamp', !fN || tie], ['eastLamp', !fE], ['southLamp', !fS],
      ['northFaultLamp', fN], ['eastFaultLamp', fE], ['southFaultLamp', fS], ['tieLamp', tie],
    ));
    resting.push(comboId(fN, fE, fS));
  }
  const boot = b.acts([emitEv('go80a')], 'Boot');
  b.w('start', boot.head);
  b.w(boot.tail, 'hub80a');
  b.w('hub80a', comboId(false, false, false), { event: 'go80a' });

  // Ladder over the two unchanged fault vars -> the matching combo state.
  const ladder = (changed: 'N' | 'E' | 'S', value: boolean) => {
    const others = (['N', 'E', 'S'] as const).filter((x) => x !== changed);
    const varOf = (x: string) => `fault${x}`;
    let head: string | null = null;
    let prev: string | null = null;
    for (const o1 of [false, true]) for (const o2 of [false, true]) {
      const combo: Record<string, boolean> = { N: false, E: false, S: false };
      combo[changed] = value;
      combo[others[0]] = o1;
      combo[others[1]] = o2;
      const leafCh = b.acts([setVar(varOf(changed), value)], 'Apply');
      b.w(leafCh.tail, comboId(combo.N, combo.E, combo.S));
      const c = b.cond(andG(vcmp(varOf(others[0]), '==', o1), vcmp(varOf(others[1]), '==', o2)), 'Combo?');
      b.w(c, leafCh.head, { branch: 'true' });
      if (prev) b.w(prev, c, { branch: 'false' });
      prev = c;
      head ??= c;
    }
    const fb = b.acts([setVar(varOf(changed), value)], 'Apply');
    b.w(fb.tail, comboId(changed === 'N' ? value : false, changed === 'E' ? value : false, changed === 'S' ? value : false));
    b.w(prev!, fb.head, { branch: 'false' });
    return head!;
  };
  const sectionTree = (fault: boolean) => {
    const chains: Record<string, string> = {};
    const secs: [string, 'N' | 'E' | 'S'][] = [['north', 'N'], ['east', 'E'], ['south', 'S']];
    for (const [name, code] of secs) {
      const ch = b.acts([setVar(`fault${code}`, fault)], `${name} ${fault ? 'fault' : 'repair'}`);
      b.w(ch.tail, ladder(code, fault));
      chains[name] = ch.head;
    }
    const cN = b.cond(pcmp('section', '==', 'north'), 'North?');
    const cE = b.cond(pcmp('section', '==', 'east'), 'East?');
    b.w(cN, chains.north, { branch: 'true' }); b.w(cN, cE, { branch: 'false' });
    b.w(cE, chains.east, { branch: 'true' }); b.w(cE, chains.south, { branch: 'false' });
    return cN;
  };
  const faultHead = sectionTree(true);
  const repairHead = sectionTree(false);
  for (const s of resting) {
    b.w(s, faultHead, { event: 'sectionFault' });
    b.w(s, repairHead, { event: 'sectionRepaired' });
  }
  return b.done();
}

/* ------------------------------------------------------------------ neg76 */
/** Unsafe L76 machine: powers normal circuits from the request bits alone
 *  and never powers critical — the safety invariant must cap its score. */
function neg76(): EditorGraph {
  const b = mk();
  const evaluate = 'eval76n';
  b.state('hub76n', 'Hub', [setOut('normBLamp', false)]);
  const resting: string[] = ['hub76n'];
  const comboId = (c: number, a: number, bb: number) => `n${c}${a}${bb}`;
  for (let c = 0; c <= 1; c += 1) for (let a = 0; a <= 1; a += 1) for (let bb = 0; bb <= 1; bb += 1) {
    b.state(comboId(c, a, bb), 'Panel', sets(
      ['critLamp', false], ['normALamp', a === 1], ['normBLamp', bb === 1], ['shedLamp', c === 1 || a === 1 || bb === 1],
    ));
    resting.push(comboId(c, a, bb));
  }
  b.w('start', 'hub76n');
  const land = (actions: FSMAction[]) => { const ch = b.acts([...actions, emitEv(evaluate)], 'Land'); b.w(ch.tail, 'hub76n'); return ch.head; };
  const circuitLand = (on: boolean) => {
    const heads = (['crit', 'normA', 'normB'] as const).map((cir) => land([setVar(`on${cir[0].toUpperCase()}${cir.slice(1)}`, on)]));
    const c1 = b.cond(pcmp('circuit', '==', 'crit'), 'Critical?');
    const c2 = b.cond(pcmp('circuit', '==', 'normA'), 'Normal A?');
    b.w(c1, heads[0], { branch: 'true' }); b.w(c1, c2, { branch: 'false' });
    b.w(c2, heads[1], { branch: 'true' }); b.w(c2, heads[2], { branch: 'false' });
    return c1;
  };
  const onHead = circuitLand(true);
  const offHead = circuitLand(false);
  const upHead = land([incVar('cap')]);
  const downHead = land([decVar('cap')]);
  let prev: string | null = null;
  for (let c = 0; c <= 1; c += 1) for (let a = 0; a <= 1; a += 1) for (let bb = 0; bb <= 1; bb += 1) {
    const cond = b.cond(andG(vcmp('onCrit', '==', c === 1), vcmp('onNormA', '==', a === 1), vcmp('onNormB', '==', bb === 1)), 'Requests?');
    if (prev === null) b.w('hub76n', cond, { event: evaluate }); else b.w(prev, cond, { branch: 'false' });
    b.w(cond, comboId(c, a, bb), { branch: 'true' });
    prev = cond;
  }
  const fb = b.acts([setVar('onCrit', false)], 'Fallback');
  b.w(fb.tail, comboId(0, 0, 0));
  b.w(prev!, fb.head, { branch: 'false' });
  for (const s of resting) {
    b.w(s, onHead, { event: 'circuitOn' });
    b.w(s, offHead, { event: 'circuitOff' });
    b.w(s, upHead, { event: 'capacityUp' });
    b.w(s, downHead, { event: 'capacityDown' });
  }
  return b.done();
}

describe('Certification 08 alternate and unsafe machines', () => {
  it('Alternate L80 machine (no allocation hub) passes its contract', () => {
    const level = getLevel(80)!;
    const result = verify(level, alt80());
    const failures = result.requirementResults.filter((r) => !r.passed);
    expect(failures.map((f) => `${f.scenario} :: ${f.requirement.id} :: ${f.detail}`)).toEqual([]);
    expect(result.passed).toBe(true);
    expect(result.score).toBeGreaterThanOrEqual(700);
  });

  it('Unsafe L76 machine (critical starved) fails under the safety cap', () => {
    const level = getLevel(76)!;
    const result = verify(level, neg76());
    expect(result.passed).toBe(false);
    expect(result.score).toBeLessThanOrEqual(499);
  });
});
