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

const incVar = (variable: string, by = 1): FSMAction => ({ kind: 'increment', variable, by });
const decVar = (variable: string, by = 1): FSMAction => ({ kind: 'decrement', variable, by });
const setVar = (variable: string, value: Scalar): FSMAction => ({ kind: 'setVar', variable, value });
const startT = (timer: string, duration: number): FSMAction => ({ kind: 'startTimer', timer, duration });
const cancelT = (timer: string): FSMAction => ({ kind: 'cancelTimer', timer });
const emitEv = (event: string): FSMAction => ({ kind: 'emit', event });
const logA: FSMAction = { kind: 'log', message: 'route' };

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

/* Reference solutions for Certification 10. */

/** L91 — fan tiers × belt variants behind one hub; gas payload bands land
 *  both the reading and the evacuation latch before re-routing. */
function ref91(): EditorGraph {
  const b = mk();
  b.state('hub91', 'Hub');
  const tiers = ['f1', 'f2', 'f3', 'ev'] as const;
  const beltVars = ['o', 'b', 'e'] as const;
  const resting: string[] = ['hub91'];
  for (const t of tiers) {
    for (const v of beltVars) {
      const id = `${t}${v}`;
      const entry: FSMAction[] = [
        setOut('fan1Lamp', t === 'f1'),
        setOut('fan2Lamp', t === 'f2'),
        setOut('fan3Lamp', t === 'f3' || t === 'ev'),
        setOut('evacLamp', t === 'ev'),
        setOut('beltLamp', v === 'b'),
        setOut('estopLamp', v === 'e'),
        setVar('fanSpeed', t === 'ev' ? 3 : Number(t[1])),
      ];
      if (v === 'b') entry.push(startT('belt', 10));
      else entry.push(cancelT('belt'));
      b.state(id, id, entry);
      resting.push(id);
    }
  }
  b.state('landP', 'Person landing', [decVar('miners'), emitEv('p91')]);
  resting.push('landP');
  b.w('start', 'f1o');

  const land = (actions: FSMAction[]) => {
    const ch = b.acts([...actions, emitEv('r91')], 'Land');
    b.w(ch.tail, 'hub91');
    return ch.head;
  };
  const leaf = (target: string, actions: FSMAction[]) => {
    const ch = b.acts(actions.length ? actions : [logA], 'Go');
    b.w(ch.tail, target);
    return ch.head;
  };

  // Belt split under a fan tier. alarmActions run on the path (before entry).
  const beltSplit = (tier: string, alarmActions: FSMAction[]) => {
    const cEstop = b.cond(vcmp('estopped', '==', true), 'Stopped?');
    const cRun = b.cond(andG(vcmp('beltOn', '==', true), vcmp('tons', '<', 3)), 'Belt on?');
    const cDone = b.cond(andG(vcmp('beltOn', '==', true), vcmp('tons', '>=', 3)), 'Belt done?');
    b.w(cEstop, leaf(`${tier}e`, alarmActions), { branch: 'true' });
    b.w(cEstop, cRun, { branch: 'false' });
    b.w(cRun, leaf(`${tier}b`, alarmActions), { branch: 'true' });
    b.w(cRun, cDone, { branch: 'false' });
    b.w(cDone, leaf(`${tier}o`, [...alarmActions, setVar('beltOn', false)]), { branch: 'true' });
    b.w(cDone, leaf(`${tier}o`, alarmActions), { branch: 'false' });
    return cEstop;
  };

  // Hub ladder on r91: evacuation latch first, then fan tiers.
  const cEvacSet = b.cond(andG(vcmp('evacuating', '==', false), vcmp('gas', '>=', 8)), 'Evacuate?');
  const cEvacClr = b.cond(andG(vcmp('evacuating', '==', true), vcmp('gas', '<', 3)), 'All clear?');
  const cEvac = b.cond(vcmp('evacuating', '==', true), 'Evacuating?');
  const evGasHi = b.cond(vcmp('gas', '>=', 6), 'Evac gas high?');
  const g6 = b.cond(vcmp('gas', '>=', 6), 'Gas 6+?');
  const g3 = b.cond(vcmp('gas', '>=', 3), 'Gas 3+?');
  const aOk2 = b.cond(vcmp('airflowOk', '==', true), 'Airflow?');
  b.w('hub91', cEvacSet, { event: 'r91' });
  b.w(cEvacSet, leaf('hub91', [setVar('evacuating', true), emitEv('r91')]), { branch: 'true' });
  b.w(cEvacSet, cEvacClr, { branch: 'false' });
  b.w(cEvacClr, leaf('hub91', [setVar('evacuating', false), emitEv('r91')]), { branch: 'true' });
  b.w(cEvacClr, cEvac, { branch: 'false' });
  // Evacuating: fan 3 (ev tier); alarm follows the current gas band.
  b.w(cEvac, evGasHi, { branch: 'true' });
  b.w(evGasHi, beltSplit('ev', [setOut('alarmLamp', true)]), { branch: 'true' });
  b.w(evGasHi, beltSplit('ev', [setOut('alarmLamp', false)]), { branch: 'false' });
  // Not evacuating: tiers by gas band, boosted one speed on lost airflow.
  b.w(cEvac, g6, { branch: 'false' });
  b.w(g6, beltSplit('f3', [setOut('alarmLamp', true)]), { branch: 'true' });
  b.w(g6, g3, { branch: 'false' });
  b.w(g3, aOk2, { branch: 'true' });
  const aOk3 = b.cond(vcmp('airflowOk', '==', true), 'Airflow (low)?');
  b.w(g3, aOk3, { branch: 'false' });
  b.w(aOk3, beltSplit('f1', [setOut('alarmLamp', false)]), { branch: 'true' });
  b.w(aOk3, beltSplit('f2', [setOut('alarmLamp', false)]), { branch: 'false' });
  b.w(aOk2, beltSplit('f2', [setOut('alarmLamp', false)]), { branch: 'true' });
  b.w(aOk2, beltSplit('f3', [setOut('alarmLamp', false)]), { branch: 'false' });

  // Event landings (shared heads).
  const gas8 = land([setVar('gas', 8), setVar('evacuating', true)]);
  const gas6 = land([setVar('gas', 6)]);
  const gas3 = land([setVar('gas', 3)]);
  const gas0 = land([setVar('gas', 0), setVar('evacuating', false)]);
  const pc8 = b.cond(pcmp('value', '>=', 8), 'Gas 8+?');
  const pc6 = b.cond(pcmp('value', '>=', 6), 'Gas 6+?');
  const pc3 = b.cond(pcmp('value', '>=', 3), 'Gas 3+?');
  b.w(pc8, gas8, { branch: 'true' }); b.w(pc8, pc6, { branch: 'false' });
  b.w(pc6, gas6, { branch: 'true' }); b.w(pc6, pc3, { branch: 'false' });
  b.w(pc3, gas3, { branch: 'true' }); b.w(pc3, gas0, { branch: 'false' });

  const airOk = land([setVar('airflowOk', true)]);
  const airBad = land([setVar('airflowOk', false)]);
  const pcAir = b.cond(pcmp('ok', '==', true), 'Airflow ok?');
  b.w(pcAir, airOk, { branch: 'true' }); b.w(pcAir, airBad, { branch: 'false' });

  const denyIn = land([incVar('denied'), setOut('deniedLamp', true)]);
  const admitIn = land([incVar('miners'), setOut('gateLamp', true), setOut('deniedLamp', false)]);
  const pcEvac = b.cond(vcmp('evacuating', '==', true), 'Evacuating?');
  b.w(pcEvac, denyIn, { branch: 'true' }); b.w(pcEvac, admitIn, { branch: 'false' });

  const startBelt = land([setVar('beltOn', true)]);
  const stopBelt = land([setVar('beltOn', false)]);
  const estopHit = land([setVar('estopped', true)]);
  const inspDone = land([setVar('inspected', true)]);
  const resetOk = land([setVar('estopped', false), setVar('inspected', false)]);
  const resetNo = land([]);
  const pcReset = b.cond(andG(vcmp('estopped', '==', true), vcmp('inspected', '==', true)), 'Resettable?');
  b.w(pcReset, resetOk, { branch: 'true' }); b.w(pcReset, resetNo, { branch: 'false' });

  const beltDone = land([incVar('tons')]);
  const timerNoop = land([]);
  const pcBelt = b.cond(pcmp('timer', '==', 'belt'), 'Belt timer?');
  b.w(pcBelt, beltDone, { branch: 'true' }); b.w(pcBelt, timerNoop, { branch: 'false' });

  // Person-out landing checks miners after decrement.
  const gateOff = land([setOut('gateLamp', false)]);
  const gateStay = land([]);
  const pcMiners = b.cond(vcmp('miners', '==', 0), 'Nobody down?');
  b.w(pcMiners, gateOff, { branch: 'true' }); b.w(pcMiners, gateStay, { branch: 'false' });
  b.w('landP', pcMiners, { event: 'p91' });

  for (const s of resting) {
    b.w(s, pc8, { event: 'gasReading' });
    b.w(s, pcAir, { event: 'airflowChanged' });
    b.w(s, pcEvac, { event: 'personIn' });
    b.w(s, 'landP', { event: 'personOut' });
    b.w(s, startBelt, { event: 'startConveyor' });
    b.w(s, stopBelt, { event: 'stopConveyor' });
    b.w(s, estopHit, { event: 'estopPressed' });
    b.w(s, inspDone, { event: 'inspectDone' });
    b.w(s, pcReset, { event: 'resetPressed' });
    b.w(s, pcBelt, { event: 'timerExpired' });
  }
  return b.done();
}

/** L92 — berth/crane/yard tuples behind one hub; dispatch and departure are
 *  hub leaves that re-route until stable. */
function ref92(): EditorGraph {
  const b = mk();
  b.state('hub92', 'Hub');
  const idOf = (vh: number, b1: number, b2: number, full: number, anyF: number) => `s${vh}${b1}${b2}${full}${anyF}`;
  const resting: string[] = ['hub92'];
  for (const vh of [0, 1]) for (const b1 of [0, 1]) for (const b2 of [0, 1]) for (const full of [0, 1]) for (const anyF of [0, 1]) {
    const id = idOf(vh, b1, b2, full, anyF);
    b.state(id, id, [
      setOut('berthLamp', vh === 1),
      setOut('crane1Lamp', b1 === 1),
      setOut('crane2Lamp', b2 === 1),
      setOut('yardFullLamp', full === 1),
      setOut('faultLamp', anyF === 1),
    ]);
    resting.push(id);
  }
  b.state('turn92', 'Turnaround', [setOut('berthLamp', false), setOut('crane1Lamp', false), setOut('crane2Lamp', false), startT('turn', 4)]);
  resting.push('turn92');
  b.w('start', idOf(0, 0, 0, 0, 0));

  const land = (actions: FSMAction[]) => {
    const ch = b.acts([...actions, emitEv('r92')], 'Land');
    b.w(ch.tail, 'hub92');
    return ch.head;
  };
  const leaf = (target: string, actions: FSMAction[]) => {
    const ch = b.acts(actions.length ? actions : [logA], 'Go');
    b.w(ch.tail, target);
    return ch.head;
  };
  const anyFault = orG(vcmp('fault1', '==', true), vcmp('fault2', '==', true));
  const noFault = andG(vcmp('fault1', '==', false), vcmp('fault2', '==', false));

  // Ladder: depart -> dispatch1 -> dispatch2 -> turnaround -> tuple state.
  const cDepart = b.cond(andG(vcmp('vesselHere', '==', true), vcmp('cargo', '==', 0), vcmp('busy1', '==', false), vcmp('busy2', '==', false)), 'Depart?');
  const cDisp1 = b.cond(andG(
    vcmp('vesselHere', '==', true), vcmp('cargo', '>=', 1), vcmp('busy1', '==', false), vcmp('fault1', '==', false),
    vcmp('yard', '<', 3), orG(vcmp('yard', '<', 2), vcmp('busy2', '==', false)),
  ), 'Dispatch 1?');
  const cDisp2 = b.cond(andG(
    vcmp('vesselHere', '==', true), vcmp('cargo', '>=', 1), vcmp('busy2', '==', false), vcmp('fault2', '==', false),
    vcmp('yard', '<', 3), orG(vcmp('yard', '<', 2), vcmp('busy1', '==', false)),
  ), 'Dispatch 2?');
  const cTurn = b.cond(andG(vcmp('vesselHere', '==', false), vcmp('waitingVessel', '==', true)), 'Turnaround?');
  b.w('hub92', cDepart, { event: 'r92' });
  b.w(cDepart, leaf('hub92', [setVar('vesselHere', false), incVar('departed'), emitEv('r92')]), { branch: 'true' });
  b.w(cDepart, cDisp1, { branch: 'false' });
  b.w(cDisp1, leaf('hub92', [setVar('busy1', true), setVar('craneSrc1', 1), decVar('cargo'), startT('move1', 12), emitEv('r92')]), { branch: 'true' });
  b.w(cDisp1, cDisp2, { branch: 'false' });
  b.w(cDisp2, leaf('hub92', [setVar('busy2', true), setVar('craneSrc2', 1), decVar('cargo'), startT('move2', 12), emitEv('r92')]), { branch: 'true' });
  b.w(cDisp2, cTurn, { branch: 'false' });
  b.w(cTurn, leaf('turn92', []), { branch: 'true' });

  // Tuple state leaves (last one is the catch-all false branch).
  let tailGuardNode: string | null = null;
  const tuples: [number, number, number, number, number][] = [];
  for (const vh of [0, 1]) for (const b1 of [0, 1]) for (const b2 of [0, 1]) for (const full of [0, 1]) for (const anyF of [0, 1]) {
    tuples.push([vh, b1, b2, full, anyF]);
  }
  tuples.forEach(([vh, b1, b2, full, anyF], i) => {
    const guard = andG(
      vcmp('vesselHere', '==', vh === 1),
      vcmp('busy1', '==', b1 === 1),
      vcmp('busy2', '==', b2 === 1),
      full === 1 ? vcmp('yard', '>=', 3) : vcmp('yard', '<', 3),
      anyF === 1 ? anyFault : noFault,
    );
    const node = b.cond(guard, `Tuple ${vh}${b1}${b2}${full}${anyF}`);
    const target = idOf(vh, b1, b2, full, anyF);
    if (i === 0) b.w(cTurn, node, { branch: 'false' });
    else b.w(tailGuardNode!, node, { branch: 'false' });
    b.w(node, leaf(target, []), { branch: 'true' });
    if (i === tuples.length - 1) b.w(node, leaf(target, []), { branch: 'false' });
    tailGuardNode = node;
  });

  // vesselArrives: berth (by load), queue, or ignore.
  const berthBy = (cargo: number) => land([setVar('vesselHere', true), setVar('cargo', cargo)]);
  const qBerth2 = berthBy(2);
  const qBerth1 = berthBy(1);
  const qBerth0 = berthBy(0);
  const qBerth3 = berthBy(3);
  const pcLoad3 = b.cond(pcmp('load', '>=', 3), 'Load 3+?');
  const pcLoad2 = b.cond(pcmp('load', '==', 2), 'Load 2?');
  const pcLoad1 = b.cond(pcmp('load', '==', 1), 'Load 1?');
  b.w(pcLoad3, qBerth3, { branch: 'true' }); b.w(pcLoad3, pcLoad2, { branch: 'false' });
  b.w(pcLoad2, qBerth2, { branch: 'true' }); b.w(pcLoad2, pcLoad1, { branch: 'false' });
  b.w(pcLoad1, qBerth1, { branch: 'true' }); b.w(pcLoad1, qBerth0, { branch: 'false' });
  const cCanBerth = b.cond(andG(vcmp('vesselHere', '==', false), vcmp('waitingVessel', '==', false)), 'Berth free?');
  const cCanQueue = b.cond(andG(vcmp('vesselHere', '==', true), vcmp('waitingVessel', '==', false)), 'Queue?');
  const qQueue = land([setVar('waitingVessel', true)]);
  const qNoop = land([]);
  b.w(cCanBerth, pcLoad3, { branch: 'true' }); b.w(cCanBerth, cCanQueue, { branch: 'false' });
  b.w(cCanQueue, qQueue, { branch: 'true' }); b.w(cCanQueue, qNoop, { branch: 'false' });

  const collectYes = land([decVar('yard')]);
  const pcHasYard = b.cond(vcmp('yard', '>', 0), 'Yard nonempty?');
  b.w(pcHasYard, collectYes, { branch: 'true' }); b.w(pcHasYard, qNoop, { branch: 'false' });

  // Crane fault / repair by payload.
  const fault1Busy = land([setVar('fault1', true), setVar('busy1', false), setVar('craneSrc1', 0), incVar('cargo'), cancelT('move1')]);
  const fault1Idle = land([setVar('fault1', true)]);
  const fault2Busy = land([setVar('fault2', true), setVar('busy2', false), setVar('craneSrc2', 0), incVar('cargo'), cancelT('move2')]);
  const fault2Idle = land([setVar('fault2', true)]);
  const pcBusy1 = b.cond(andG(vcmp('busy1', '==', true), vcmp('craneSrc1', '==', 1)), 'Crane1 carrying?');
  const pcBusy2 = b.cond(andG(vcmp('busy2', '==', true), vcmp('craneSrc2', '==', 1)), 'Crane2 carrying?');
  b.w(pcBusy1, fault1Busy, { branch: 'true' }); b.w(pcBusy1, fault1Idle, { branch: 'false' });
  b.w(pcBusy2, fault2Busy, { branch: 'true' }); b.w(pcBusy2, fault2Idle, { branch: 'false' });
  const pcCrane1 = b.cond(pcmp('crane', '==', 'crane1'), 'Crane 1?');
  b.w(pcCrane1, pcBusy1, { branch: 'true' }); b.w(pcCrane1, pcBusy2, { branch: 'false' });

  const fix1 = land([setVar('fault1', false)]);
  const fix2 = land([setVar('fault2', false)]);
  // separate cond for repair fork
  const pcCrane1R = b.cond(pcmp('crane', '==', 'crane1'), 'Crane 1 (repair)?');
  b.w(pcCrane1R, fix1, { branch: 'true' }); b.w(pcCrane1R, fix2, { branch: 'false' });

  // Timer expiries (shared; turnaround handled specially below).
  const done1 = land([setVar('busy1', false), setVar('craneSrc1', 0), incVar('yard'), incVar('moved')]);
  const done2 = land([setVar('busy2', false), setVar('craneSrc2', 0), incVar('yard'), incVar('moved')]);
  const pcMove2 = b.cond(pcmp('timer', '==', 'move2'), 'Move2?');
  const pcMove1 = b.cond(pcmp('timer', '==', 'move1'), 'Move1?');
  b.w(pcMove1, done1, { branch: 'true' }); b.w(pcMove1, pcMove2, { branch: 'false' });
  b.w(pcMove2, done2, { branch: 'true' }); b.w(pcMove2, qNoop, { branch: 'false' });

  const turnBerth = land([setVar('vesselHere', true), setVar('waitingVessel', false), setVar('cargo', 2)]);
  const pcTurn = b.cond(pcmp('timer', '==', 'turn'), 'Turn timer?');
  b.w(pcTurn, turnBerth, { branch: 'true' }); b.w(pcTurn, qNoop, { branch: 'false' });

  for (const s of resting) {
    if (s !== 'hub92') b.w(s, qNoop, { event: 'r92' });
    b.w(s, cCanBerth, { event: 'vesselArrives' });
    b.w(s, pcHasYard, { event: 'shipCollected' });
    b.w(s, pcCrane1, { event: 'craneFault' });
    b.w(s, pcCrane1R, { event: 'craneFixed' });
    b.w(s, s === 'turn92' ? pcTurn : pcMove1, { event: 'timerExpired' });
  }
  return b.done();
}

/** L93 — signal phase states × brownout split; queue/budget stay variables.
 *  Green-expiry decisions enumerate (serving queue band × other queue ×
 *  emergency claim) because guards read pre-action values. */
function ref93(): EditorGraph {
  const b = mk();
  b.state('hub93', 'Hub');
  const phases = ['gns', 'ens', 'gew', 'eew', 'clrn', 'clre'] as const;
  const resting: string[] = ['hub93'];
  for (const ph of phases) {
    for (const z of [0, 1]) {
      const id = `${ph}${z}`;
      const entry: FSMAction[] = [
        setOut('nsLamp', ph === 'gns' || ph === 'ens'),
        setOut('ewLamp', ph === 'gew' || ph === 'eew'),
        setOut('emergLamp', ph === 'ens' || ph === 'eew'),
        setOut('streetLamp', z === 0),
        setOut('alertLamp', z === 1),
      ];
      if (ph === 'clrn' || ph === 'clre') entry.push(startT('clear', 5));
      else entry.push(startT('green', 20));
      b.state(id, id, entry);
      resting.push(id);
    }
  }
  b.w('start', 'gns0');

  const land = (actions: FSMAction[]) => {
    const ch = b.acts([...actions, emitEv('r93')], 'Land');
    b.w(ch.tail, 'hub93');
    return ch.head;
  };
  const leaf = (target: string, actions: FSMAction[]) => {
    const ch = b.acts(actions.length ? actions : [logA], 'Go');
    b.w(ch.tail, target);
    return ch.head;
  };

  // Hub ladder: (phase, emergency, clearance target) × brownout.
  type LeafSpec = { ph: GuardExpr; target: string };
  const specs: LeafSpec[] = [];
  for (const z of [0, 1]) {
    const zc = z === 1 ? vcmp('budget', '==', 0) : vcmp('budget', '>', 0);
    specs.push({ ph: andG(vcmp('phase', '==', 'ns'), vcmp('emergDir', '==', 'none'), zc), target: `gns${z}` });
    specs.push({ ph: andG(vcmp('phase', '==', 'ns'), vcmp('emergDir', '==', 'ns'), zc), target: `ens${z}` });
    specs.push({ ph: andG(vcmp('phase', '==', 'ew'), vcmp('emergDir', '==', 'none'), zc), target: `gew${z}` });
    specs.push({ ph: andG(vcmp('phase', '==', 'ew'), vcmp('emergDir', '==', 'ew'), zc), target: `eew${z}` });
    specs.push({ ph: andG(vcmp('phase', '==', 'clr'), vcmp('clrTarget', '==', 'ns'), zc), target: `clrn${z}` });
    specs.push({ ph: andG(vcmp('phase', '==', 'clr'), vcmp('clrTarget', '==', 'ew'), zc), target: `clre${z}` });
  }
  let tail: string | null = null;
  specs.forEach((sp, i) => {
    const node = b.cond(sp.ph, `Route ${sp.target}`);
    if (i === 0) b.w('hub93', node, { event: 'r93' });
    else b.w(tail!, node, { branch: 'false' });
    b.w(node, leaf(sp.target, []), { branch: 'true' });
    if (i === specs.length - 1) b.w(node, leaf(sp.target, []), { branch: 'false' });
    tail = node;
  });

  // Car arrivals.
  const carNS = land([incVar('nsQ')]);
  const carEW = land([incVar('ewQ')]);
  const pcDirNS = b.cond(pcmp('dir', '==', 'ns'), 'Direction NS?');
  b.w(pcDirNS, carNS, { branch: 'true' }); b.w(pcDirNS, carEW, { branch: 'false' });

  // Emergency vehicle: same-direction green claims it directly; anything
  // else routes through a clearance to that direction.
  const emergChain = (dir: 'ns' | 'ew') => {
    const direct = land([setVar('emergDir', dir)]);
    const viaClr = land([setVar('emergDir', dir), setVar('phase', 'clr'), setVar('clrTarget', dir)]);
    const cPhase = b.cond(vcmp('phase', '==', dir), `Serving ${dir}?`);
    b.w(cPhase, direct, { branch: 'true' }); b.w(cPhase, viaClr, { branch: 'false' });
    return cPhase;
  };
  const emNS = emergChain('ns');
  const emEW = emergChain('ew');
  const pcEmNS = b.cond(pcmp('dir', '==', 'ns'), 'Emergency NS?');
  b.w(pcEmNS, emNS, { branch: 'true' }); b.w(pcEmNS, emEW, { branch: 'false' });

  // Power budget.
  const spikeYes = land([decVar('budget')]);
  const noopLand = land([]);
  const pcBudget = b.cond(vcmp('budget', '>', 0), 'Budget left?');
  b.w(pcBudget, spikeYes, { branch: 'true' }); b.w(pcBudget, noopLand, { branch: 'false' });
  const easeYes = land([incVar('budget')]);
  const pcRoom = b.cond(vcmp('budget', '<', 2), 'Budget room?');
  b.w(pcRoom, easeYes, { branch: 'true' }); b.w(pcRoom, noopLand, { branch: 'false' });

  // Green expiry decisions. Bands: sQ in {0,1,>=2}, oQ in {0,>=1},
  // emerg in {serving, none}. Swap iff oQ>=1; decrement iff sQ>=1;
  // clear the emergency claim when serving it.
  const greenExpiry = (s: 'ns' | 'ew') => {
    const o = s === 'ns' ? 'ew' : 'ns';
    const sQ = `${s}Q`;
    const oQ = `${o}Q`;
    const bandGuards = (sq: number, oq: number, emServing: boolean): GuardExpr => {
      const parts: GuardExpr[] = [
        vcmp('phase', '==', s),
        sq === 0 ? vcmp(sQ, '==', 0) : sq === 1 ? vcmp(sQ, '==', 1) : vcmp(sQ, '>=', 2),
        oq === 0 ? vcmp(oQ, '==', 0) : vcmp(oQ, '>=', 1),
        emServing ? vcmp('emergDir', '==', s) : vcmp('emergDir', '==', 'none'),
      ];
      return andG(...parts);
    };
    let chainHead: string | null = null;
    let prevCond: string | null = null;
    const combos: [number, number, boolean][] = [];
    for (const em of [true, false]) for (const sq of [0, 1, 2]) for (const oq of [0, 1]) combos.push([sq, oq, em]);
    combos.forEach(([sq, oq, em], i) => {
      const actions: FSMAction[] = [];
      if (sq >= 1) actions.push(decVar(sQ));
      if (em) actions.push(setVar('emergDir', 'none'));
      if (oq >= 1) actions.push(setVar('phase', 'clr'), setVar('clrTarget', o));
      const node = b.cond(bandGuards(sq, oq, em), `Expiry ${s} ${sq}/${oq}/em${em ? 1 : 0}`);
      const leafNode = leaf('hub93', [...actions, emitEv('r93')]);
      b.w(node, leafNode, { branch: 'true' });
      if (i === 0) chainHead = node;
      else b.w(prevCond!, node, { branch: 'false' });
      if (i === combos.length - 1) b.w(node, leafNode, { branch: 'false' });
      prevCond = node;
    });
    return chainHead!;
  };
  const expNS = greenExpiry('ns');
  const expEW = greenExpiry('ew');
  const pcPhNS = b.cond(vcmp('phase', '==', 'ns'), 'Phase NS?');
  const pcPhEW = b.cond(vcmp('phase', '==', 'ew'), 'Phase EW?');
  b.w(pcPhNS, expNS, { branch: 'true' }); b.w(pcPhNS, pcPhEW, { branch: 'false' });
  b.w(pcPhEW, expEW, { branch: 'true' }); b.w(pcPhEW, noopLand, { branch: 'false' });

  // Clearance expiry.
  const clrToNS = land([setVar('phase', 'ns')]);
  const clrToEW = land([setVar('phase', 'ew')]);
  const pcClrTgt = b.cond(andG(vcmp('phase', '==', 'clr'), vcmp('clrTarget', '==', 'ns')), 'Clear to NS?');
  const pcClrPh = b.cond(andG(vcmp('phase', '==', 'clr'), vcmp('clrTarget', '==', 'ew')), 'Clear to EW?');
  b.w(pcClrTgt, clrToNS, { branch: 'true' }); b.w(pcClrTgt, pcClrPh, { branch: 'false' });
  b.w(pcClrPh, clrToEW, { branch: 'true' }); b.w(pcClrPh, noopLand, { branch: 'false' });

  const pcTGreen = b.cond(pcmp('timer', '==', 'green'), 'Green timer?');
  const pcTClear = b.cond(pcmp('timer', '==', 'clear'), 'Clear timer?');
  b.w(pcTGreen, pcPhNS, { branch: 'true' }); b.w(pcTGreen, pcTClear, { branch: 'false' });
  b.w(pcTClear, pcClrTgt, { branch: 'true' }); b.w(pcTClear, noopLand, { branch: 'false' });

  for (const s of resting) {
    b.w(s, pcDirNS, { event: 'carArrived' });
    b.w(s, pcEmNS, { event: 'emergencyVehicle' });
    b.w(s, pcBudget, { event: 'demandSpike' });
    b.w(s, pcRoom, { event: 'demandEase' });
    b.w(s, pcTGreen, { event: 'timerExpired' });
  }
  return b.done();
}

/** L94 — buffered pipeline: busy flags + fault + pile-full index 32 tuple
 *  states; hub leaves dispatch idle stages and park at three tons. */
function ref94(): EditorGraph {
  const b = mk();
  b.state('hub94', 'Hub');
  const idOf = (h: number, c: number, s: number, f: number, p: number) => `t${h}${c}${s}${f}${p}`;
  const resting: string[] = ['hub94'];
  for (const h of [0, 1]) for (const c of [0, 1]) for (const s of [0, 1]) for (const f of [0, 1]) for (const p of [0, 1]) {
    const id = idOf(h, c, s, f, p);
    const entry: FSMAction[] = [
      setOut('haulLamp', h === 1),
      setOut('crushLamp', c === 1),
      setOut('sepLamp', s === 1),
      setOut('faultLamp', f === 1),
    ];
    if (p === 1) entry.push(cancelT('digT'));
    else entry.push(startT('digT', 12));
    b.state(id, id, entry);
    resting.push(id);
  }
  b.state('idle94', 'Idle line', [setOut('digLamp', false), setOut('haulLamp', false), setOut('crushLamp', false), setOut('sepLamp', false), setOut('faultLamp', false)]);
  b.state('park94', 'Parked', [
    setOut('digLamp', false), setOut('haulLamp', false), setOut('crushLamp', false), setOut('sepLamp', false), setOut('faultLamp', false),
    cancelT('digT'), cancelT('haulT'), cancelT('crushT'), cancelT('sepT'),
  ]);
  resting.push('idle94', 'park94');
  b.w('start', 'idle94');

  const land = (actions: FSMAction[]) => {
    const ch = b.acts([...actions, emitEv('r94')], 'Land');
    b.w(ch.tail, 'hub94');
    return ch.head;
  };
  const leaf = (target: string, actions: FSMAction[]) => {
    const ch = b.acts(actions.length ? actions : [logA], 'Go');
    b.w(ch.tail, target);
    return ch.head;
  };

  // Ladder: park -> idle -> separate -> crush -> haul dispatch -> tuple.
  const cPark = b.cond(vcmp('stock', '>=', 3), 'Stocked out?');
  const cIdle = b.cond(andG(
    vcmp('pile', '==', 0), vcmp('crusherIn', '==', 0), vcmp('sepIn', '==', 0), vcmp('stock', '==', 0),
    vcmp('hauling', '==', false), vcmp('crushing', '==', false), vcmp('separating', '==', false), vcmp('crushFault', '==', false),
    { kind: 'cmp', target: 'output', name: 'digLamp', op: '==', value: false },
  ), 'Not started?');
  const cSep = b.cond(andG(vcmp('separating', '==', false), vcmp('sepIn', '>', 0)), 'Separate?');
  const cCrush = b.cond(andG(vcmp('crushing', '==', false), vcmp('crushFault', '==', false), vcmp('crusherIn', '>', 0)), 'Crush?');
  const cHaul = b.cond(andG(vcmp('hauling', '==', false), vcmp('pile', '>', 0)), 'Haul?');
  b.w('hub94', cPark, { event: 'r94' });
  b.w(cPark, leaf('park94', [setVar('hauling', false), setVar('crushing', false), setVar('separating', false)]), { branch: 'true' });
  b.w(cPark, cIdle, { branch: 'false' });
  b.w(cIdle, leaf('idle94', []), { branch: 'true' });
  b.w(cIdle, cSep, { branch: 'false' });
  b.w(cSep, leaf('hub94', [setVar('separating', true), decVar('sepIn'), startT('sepT', 8), emitEv('r94')]), { branch: 'true' });
  b.w(cSep, cCrush, { branch: 'false' });
  b.w(cCrush, leaf('hub94', [setVar('crushing', true), decVar('crusherIn'), startT('crushT', 10), emitEv('r94')]), { branch: 'true' });
  b.w(cCrush, cHaul, { branch: 'false' });
  b.w(cHaul, leaf('hub94', [setVar('hauling', true), decVar('pile'), startT('haulT', 8), emitEv('r94')]), { branch: 'true' });

  let tail: string | null = null;
  const tuples94: [number, number, number, number, number][] = [];
  for (const h of [0, 1]) for (const c of [0, 1]) for (const s of [0, 1]) for (const f of [0, 1]) for (const p of [0, 1]) tuples94.push([h, c, s, f, p]);
  tuples94.forEach(([h, c, s, f, p], i) => {
    const guard = andG(
      vcmp('hauling', '==', h === 1),
      vcmp('crushing', '==', c === 1),
      vcmp('separating', '==', s === 1),
      vcmp('crushFault', '==', f === 1),
      p === 1 ? vcmp('pile', '>=', 2) : vcmp('pile', '<', 2),
    );
    const node = b.cond(guard, `Tuple ${h}${c}${s}${f}${p}`);
    const target = idOf(h, c, s, f, p);
    if (i === 0) b.w(cHaul, node, { branch: 'false' });
    else b.w(tail!, node, { branch: 'false' });
    b.w(node, leaf(target, []), { branch: 'true' });
    if (i === tuples94.length - 1) b.w(node, leaf(target, []), { branch: 'false' });
    tail = node;
  });

  const startLine = land([setOut('digLamp', true)]);
  const breakdown = land([setVar('crushFault', true), cancelT('crushT')]);
  const repairBusy = land([setVar('crushFault', false), startT('crushT', 10)]);
  const repairIdle = land([setVar('crushFault', false)]);
  const pcCrushing = b.cond(vcmp('crushing', '==', true), 'Ton wedged?');
  b.w(pcCrushing, repairBusy, { branch: 'true' }); b.w(pcCrushing, repairIdle, { branch: 'false' });

  const tDig = land([incVar('pile')]);
  const tHaul = land([setVar('hauling', false), incVar('crusherIn')]);
  const tCrush = land([setVar('crushing', false), incVar('sepIn')]);
  const tSep = land([setVar('separating', false), incVar('stock'), setOut('stockLamp', true)]);
  const tNoop = land([]);
  const pcSep = b.cond(pcmp('timer', '==', 'sepT'), 'Sep?');
  const pcCrush = b.cond(pcmp('timer', '==', 'crushT'), 'Crush?');
  const pcHaul = b.cond(pcmp('timer', '==', 'haulT'), 'Haul?');
  const pcDig = b.cond(pcmp('timer', '==', 'digT'), 'Dig?');
  b.w(pcSep, tSep, { branch: 'true' }); b.w(pcSep, pcCrush, { branch: 'false' });
  b.w(pcCrush, tCrush, { branch: 'true' }); b.w(pcCrush, pcHaul, { branch: 'false' });
  b.w(pcHaul, tHaul, { branch: 'true' }); b.w(pcHaul, pcDig, { branch: 'false' });
  b.w(pcDig, tDig, { branch: 'true' }); b.w(pcDig, tNoop, { branch: 'false' });

  for (const s of resting) {
    if (s !== 'hub94') b.w(s, tNoop, { event: 'r94' });
    b.w(s, startLine, { event: 'startLine' });
    b.w(s, breakdown, { event: 'crusherBreakdown' });
    b.w(s, pcCrushing, { event: 'crusherRepaired' });
    b.w(s, pcSep, { event: 'timerExpired' });
  }
  return b.done();
}

/** L95 — power phase machine with UPS bridges both ways; thermal ladder
 *  writes heat/cool/alarm lamps directly on the reading path. */
function ref95(): EditorGraph {
  const b = mk();
  b.state('hub95', 'Hub');
  b.state('mains95', 'Mains', [setOut('mainsLamp', true), setOut('genLamp', false), setOut('upsLamp', false), setOut('lifeSupportLamp', true), cancelT('switch')]);
  b.state('ups95', 'UPS bridge', [setOut('mainsLamp', false), setOut('genLamp', false), setOut('upsLamp', true), setOut('lifeSupportLamp', true), startT('switch', 5)]);
  b.state('gen95', 'Generator', [setOut('mainsLamp', false), setOut('genLamp', true), setOut('upsLamp', false), setOut('lifeSupportLamp', true), cancelT('switch')]);
  b.state('back95', 'Return bridge', [setOut('mainsLamp', false), setOut('genLamp', false), setOut('upsLamp', true), setOut('lifeSupportLamp', true), startT('switch', 5)]);
  b.state('dark95', 'Dark', [setOut('mainsLamp', false), setOut('genLamp', false), setOut('upsLamp', false), setOut('lifeSupportLamp', false), cancelT('switch')]);
  const resting = ['hub95', 'mains95', 'ups95', 'gen95', 'back95', 'dark95'];
  b.w('start', 'mains95');

  const land = (actions: FSMAction[]) => {
    const ch = b.acts([...actions, emitEv('r95')], 'Land');
    b.w(ch.tail, 'hub95');
    return ch.head;
  };
  const leaf = (target: string, actions: FSMAction[]) => {
    const ch = b.acts(actions.length ? actions : [logA], 'Go');
    b.w(ch.tail, target);
    return ch.head;
  };

  // Ladder leaves move phase var then land in the matching state directly.
  const phLeaf = (phase: string, target: string) => leaf(target, [setVar('phase', phase)]);
  const cM = b.cond(vcmp('phase', '==', 'mains'), 'Phase mains?');
  const cMfail = b.cond(vcmp('aOk', '==', false), 'Mains down?');
  const cGenOk1 = b.cond(vcmp('genOk', '==', true), 'Gen ok?');
  b.w(cM, cMfail, { branch: 'true' });
  b.w(cMfail, cGenOk1, { branch: 'true' });
  b.w(cGenOk1, phLeaf('ups', 'ups95'), { branch: 'true' });
  b.w(cGenOk1, phLeaf('dark', 'dark95'), { branch: 'false' });
  b.w(cMfail, phLeaf('mains', 'mains95'), { branch: 'false' });

  const cU = b.cond(vcmp('phase', '==', 'ups'), 'Phase ups?');
  const cUgen = b.cond(vcmp('genOk', '==', true), 'Gen ready?');
  b.w(cM, cU, { branch: 'false' });
  b.w(cU, cUgen, { branch: 'true' });
  b.w(cUgen, phLeaf('gen', 'gen95'), { branch: 'true' });
  b.w(cUgen, phLeaf('dark', 'dark95'), { branch: 'false' });

  const cG = b.cond(vcmp('phase', '==', 'gen'), 'Phase gen?');
  const cGfail = b.cond(vcmp('genOk', '==', false), 'Gen down?');
  const cGaOk = b.cond(vcmp('aOk', '==', true), 'Mains back?');
  const cGaOk2 = b.cond(vcmp('aOk', '==', true), 'Mains back?');
  b.w(cU, cG, { branch: 'false' });
  b.w(cG, cGfail, { branch: 'true' });
  b.w(cGfail, cGaOk, { branch: 'true' });
  b.w(cGaOk, phLeaf('back', 'back95'), { branch: 'true' });
  b.w(cGaOk, phLeaf('dark', 'dark95'), { branch: 'false' });
  b.w(cGfail, cGaOk2, { branch: 'false' });
  b.w(cGaOk2, phLeaf('back', 'back95'), { branch: 'true' });
  b.w(cGaOk2, phLeaf('gen', 'gen95'), { branch: 'false' });

  const cB = b.cond(vcmp('phase', '==', 'back'), 'Phase back?');
  const cBaOk = b.cond(vcmp('aOk', '==', true), 'Mains ok?');
  const cBgen = b.cond(vcmp('genOk', '==', true), 'Gen ok?');
  b.w(cG, cB, { branch: 'false' });
  b.w(cB, cBaOk, { branch: 'true' });
  b.w(cBaOk, phLeaf('mains', 'mains95'), { branch: 'true' });
  b.w(cBaOk, cBgen, { branch: 'false' });
  b.w(cBgen, phLeaf('gen', 'gen95'), { branch: 'true' });
  b.w(cBgen, phLeaf('dark', 'dark95'), { branch: 'false' });

  // Dark (catch-all).
  const cDaOk = b.cond(vcmp('aOk', '==', true), 'Mains ok?');
  const cDgen = b.cond(vcmp('genOk', '==', true), 'Gen ok?');
  b.w(cB, cDaOk, { branch: 'false' });
  b.w(cDaOk, phLeaf('mains', 'mains95'), { branch: 'true' });
  b.w(cDaOk, cDgen, { branch: 'false' });
  b.w(cDgen, phLeaf('gen', 'gen95'), { branch: 'true' });
  b.w(cDgen, phLeaf('dark', 'dark95'), { branch: 'false' });

  b.w('hub95', cM, { event: 'r95' });

  const mainsFail = land([setVar('aOk', false)]);
  const mainsFix = land([setVar('aOk', true)]);
  const genFail = land([setVar('genOk', false)]);
  const genFix = land([setVar('genOk', true)]);
  const timerNoop95 = land([]);

  // Thermal bands by payload (30+/26-29/20-25/16-19/below).
  const band = (temp: number, heat: boolean, cool: boolean, alarm: boolean) =>
    land([setVar('temp', temp), setOut('heatLamp', heat), setOut('coolLamp', cool), setOut('alarmLamp', alarm)]);
  const bandHot = band(30, false, true, true);
  const bandWarm = band(28, false, true, false);
  const bandOk = band(23, false, false, false);
  const bandCool = band(19, true, false, false);
  const bandCold = band(16, true, false, true);
  const pcT30 = b.cond(pcmp('value', '>=', 30), 'Very hot?');
  const pcT26 = b.cond(pcmp('value', '>=', 26), 'Warm?');
  const pcT20 = b.cond(pcmp('value', '>=', 20), 'Comfortable?');
  const pcT16 = b.cond(pcmp('value', '>=', 16), 'Cool?');
  b.w(pcT30, bandHot, { branch: 'true' }); b.w(pcT30, pcT26, { branch: 'false' });
  b.w(pcT26, bandWarm, { branch: 'true' }); b.w(pcT26, pcT20, { branch: 'false' });
  b.w(pcT20, bandOk, { branch: 'true' }); b.w(pcT20, pcT16, { branch: 'false' });
  b.w(pcT16, bandCool, { branch: 'true' }); b.w(pcT16, bandCold, { branch: 'false' });

  for (const s of resting) {
    if (s !== 'hub95') b.w(s, timerNoop95, { event: 'r95' });
    b.w(s, mainsFail, { event: 'mainsFailed' });
    b.w(s, mainsFix, { event: 'mainsRepaired' });
    b.w(s, genFail, { event: 'genFailed' });
    b.w(s, genFix, { event: 'genRepaired' });
    b.w(s, pcT30, { event: 'tempReading' });
    b.w(s, timerNoop95, { event: 'timerExpired' });
  }
  return b.done();
}

/** L96 — priority allocator over (faulted × gen × demoted) = 48 states;
 *  entries are computed from the allocator in the builder. */
function ref96(): EditorGraph {
  const b = mk();
  b.state('hub96', 'Hub');
  const feeds = ['hospital', 'industry', 'residential'] as const;
  const opt = ['none', ...feeds] as const;
  const resting: string[] = ['hub96'];
  const idOf = (f: string, g: number, d: string) => `g_${f}_${g}_${d}`;
  for (const f of opt) {
    for (const g of [0, 1, 2, 3]) {
      for (const d of opt) {
        const order = feeds.filter((x) => x !== d);
        if (d !== 'none') order.push(d as (typeof feeds)[number]);
        const servedList = order.filter((x) => x !== f).slice(0, g);
        b.state(idOf(f, g, d), `${f}/${g}/${d}`, [
          setOut('hospitalLamp', servedList.includes('hospital')),
          setOut('industryLamp', servedList.includes('industry')),
          setOut('resLamp', servedList.includes('residential')),
          setOut('shedLamp', servedList.length < 3),
          setOut('faultLamp', f !== 'none'),
          setVar('served', servedList.length),
        ]);
        resting.push(idOf(f, g, d));
      }
    }
  }
  b.w('start', idOf('none', 3, 'none'));

  const land = (actions: FSMAction[]) => {
    const ch = b.acts([...actions, emitEv('r96')], 'Land');
    b.w(ch.tail, 'hub96');
    return ch.head;
  };
  const leaf = (target: string, actions: FSMAction[]) => {
    const ch = b.acts(actions.length ? actions : [logA], 'Go');
    b.w(ch.tail, target);
    return ch.head;
  };

  // Ramp leaves first (gen steps to the ordered level), then state leaves.
  // Leaves are per-fault generated so the served-count variable stays in
  // sync at every hub entry (the safety invariant reads it).
  const rampSpecs: { from: number; to: number; wanted: GuardExpr }[] = [
    { from: 0, to: 1, wanted: vcmp('genWanted', '>=', 1) },
    { from: 1, to: 2, wanted: vcmp('genWanted', '>=', 2) },
    { from: 2, to: 3, wanted: vcmp('genWanted', '>=', 3) },
    { from: 3, to: 2, wanted: vcmp('genWanted', '<=', 2) },
    { from: 2, to: 1, wanted: vcmp('genWanted', '<=', 1) },
    { from: 1, to: 0, wanted: vcmp('genWanted', '==', 0) },
  ];
  const rampNodes: string[] = [];
  for (const f of opt) {
    const avail = f === 'none' ? 3 : 2;
    for (const rs of rampSpecs) {
      const guard = andG(vcmp('gen', '==', rs.from), rs.wanted, vcmp('faulted', '==', f));
      const node = b.cond(guard, `Ramp ${f} ${rs.from}->${rs.to}`);
      const step = rs.to > rs.from ? incVar('gen') : decVar('gen');
      b.w(node, leaf('hub96', [step, setVar('served', Math.min(rs.to, avail)), emitEv('r96')]), { branch: 'true' });
      rampNodes.push(node);
    }
  }
  b.w('hub96', rampNodes[0], { event: 'r96' });
  for (let i = 0; i + 1 < rampNodes.length; i += 1) b.w(rampNodes[i], rampNodes[i + 1], { branch: 'false' });
  const rLast = rampNodes[rampNodes.length - 1];

  let tail: string | null = null;
  let first = true;
  const combos: [string, number, string][] = [];
  for (const f of opt) for (const g of [0, 1, 2, 3]) for (const d of opt) combos.push([f, g, d]);
  combos.forEach(([f, g, d]) => {
    const guard = andG(vcmp('faulted', '==', f), vcmp('gen', '==', g), vcmp('demoted', '==', d));
    const node = b.cond(guard, `State ${f}/${g}/${d}`);
    const target = idOf(f, g, d);
    if (first) { b.w(rLast, node, { branch: 'false' }); first = false; }
    else b.w(tail!, node, { branch: 'false' });
    b.w(node, leaf(target, []), { branch: 'true' });
    tail = node;
  });
  b.w(tail!, leaf(idOf('none', 3, 'none'), []), { branch: 'false' });

  const setWanted = (n: number) => land([setVar('genWanted', n)]);
  const w3 = setWanted(3);
  const w2 = setWanted(2);
  const w1 = setWanted(1);
  const w0 = setWanted(0);
  const pcU3 = b.cond(pcmp('units', '>=', 3), 'Units 3+?');
  const pcU2 = b.cond(pcmp('units', '==', 2), 'Units 2?');
  const pcU1 = b.cond(pcmp('units', '==', 1), 'Units 1?');
  b.w(pcU3, w3, { branch: 'true' }); b.w(pcU3, pcU2, { branch: 'false' });
  b.w(pcU2, w2, { branch: 'true' }); b.w(pcU2, pcU1, { branch: 'false' });
  b.w(pcU1, w1, { branch: 'true' }); b.w(pcU1, w0, { branch: 'false' });

  const faultChain = (feed: string) => land([setVar('faulted', feed), setVar('demoted', 'none')]);
  const clearChain = (feed: string) => land([setVar('faulted', 'none'), setVar('demoted', feed)]);
  const fh = { hospital: faultChain('hospital'), industry: faultChain('industry'), residential: faultChain('residential') };
  const fc = { hospital: clearChain('hospital'), industry: clearChain('industry'), residential: clearChain('residential') };
  const pcFH = b.cond(pcmp('feed', '==', 'hospital'), 'Hospital?');
  const pcFI = b.cond(pcmp('feed', '==', 'industry'), 'Industry?');
  b.w(pcFH, fh.hospital, { branch: 'true' }); b.w(pcFH, pcFI, { branch: 'false' });
  b.w(pcFI, fh.industry, { branch: 'true' }); b.w(pcFI, fh.residential, { branch: 'false' });
  const pcCH = b.cond(pcmp('feed', '==', 'hospital'), 'Hospital (clear)?');
  const pcCI = b.cond(pcmp('feed', '==', 'industry'), 'Industry (clear)?');
  b.w(pcCH, fc.hospital, { branch: 'true' }); b.w(pcCH, pcCI, { branch: 'false' });
  b.w(pcCI, fc.industry, { branch: 'true' }); b.w(pcCI, fc.residential, { branch: 'false' });

  const noop96 = land([]);
  for (const s of resting) {
    if (s !== 'hub96') b.w(s, noop96, { event: 'r96' });
    b.w(s, pcU3, { event: 'genSet' });
    b.w(s, pcFH, { event: 'faultHit' });
    b.w(s, pcCH, { event: 'faultCleared' });
    b.w(s, noop96, { event: 'timerExpired' });
  }
  return b.done();
}

/** L97 — three independent subsystems: belt × reactor × evacuation tuple
 *  states (32), each recovery landing its own flag through the hub. */
function ref97(): EditorGraph {
  const b = mk();
  b.state('hub97', 'Hub');
  const resting: string[] = ['hub97'];
  const idOf = (bon: number, su: number, ron: number, qn: number, e: number) => `x${bon}${su}${ron}${qn}${e}`;
  for (const bon of [0, 1]) for (const su of [0, 1]) for (const ron of [0, 1]) for (const qn of [0, 1]) for (const e of [0, 1]) {
    const id = idOf(bon, su, ron, qn, e);
    const beltRunning = bon === 1 && su === 0;
    const reactorRunning = ron === 1 && qn === 0;
    const entry: FSMAction[] = [
      setOut('beltLamp', beltRunning),
      setOut('surgeLamp', su === 1),
      setOut('reactorLamp', reactorRunning),
      setOut('quenchLamp', qn === 1),
      setOut('fanLamp', e === 1),
      setOut('evacLamp', e === 1),
    ];
    void beltRunning; void reactorRunning;
    b.state(id, id, entry);
    resting.push(id);
  }
  b.w('start', idOf(0, 0, 0, 0, 0));

  const land = (actions: FSMAction[]) => {
    const ch = b.acts([...actions, emitEv('r97')], 'Land');
    b.w(ch.tail, 'hub97');
    return ch.head;
  };
  const leaf = (target: string, actions: FSMAction[]) => {
    const ch = b.acts(actions.length ? actions : [logA], 'Go');
    b.w(ch.tail, target);
    return ch.head;
  };

  const cPark = b.cond(andG(vcmp('beltOn', '==', true), vcmp('surge', '==', false), vcmp('tons', '>=', 3)), 'Belt done?');
  b.w('hub97', cPark, { event: 'r97' });
  b.w(cPark, leaf('hub97', [setVar('beltOn', false), emitEv('r97')]), { branch: 'true' });

  let tail: string | null = null;
  let first = true;
  const combos: [number, number, number, number, number][] = [];
  for (const bon of [0, 1]) for (const su of [0, 1]) for (const ron of [0, 1]) for (const qn of [0, 1]) for (const e of [0, 1]) combos.push([bon, su, ron, qn, e]);
  combos.forEach(([bon, su, ron, qn, e]) => {
    const guard = andG(
      vcmp('beltOn', '==', bon === 1),
      vcmp('surge', '==', su === 1),
      vcmp('reactorOn', '==', ron === 1),
      vcmp('quenchNeeded', '==', qn === 1),
      vcmp('evacuating', '==', e === 1),
    );
    const node = b.cond(guard, `State ${bon}${su}${ron}${qn}${e}`);
    const target = idOf(bon, su, ron, qn, e);
    if (first) { b.w(cPark, node, { branch: 'false' }); first = false; }
    else b.w(tail!, node, { branch: 'false' });
    b.w(node, leaf(target, []), { branch: 'true' });
    tail = node;
  });
  b.w(tail!, leaf(idOf(0, 0, 0, 0, 0), []), { branch: 'false' });

  const startBelt = land([setVar('beltOn', true), startT('belt', 10)]);
  const startReactor = land([setVar('reactorOn', true), startT('heat', 6)]);
  const surgeHit = land([setVar('surge', true), cancelT('belt')]);
  const runawayHit = land([setVar('quenchNeeded', true), cancelT('heat')]);
  const inspDone = land([setVar('beltInspected', true)]);

  const evacSet = land([setVar('evacuating', true)]);
  const evacClr = land([setVar('evacuating', false)]);
  const noop97 = land([]);
  const pcG8 = b.cond(pcmp('value', '>=', 8), 'Gas 8+?');
  const pcG3 = b.cond(pcmp('value', '<', 3), 'Gas aired?');
  b.w(pcG8, evacSet, { branch: 'true' }); b.w(pcG8, pcG3, { branch: 'false' });
  b.w(pcG3, evacClr, { branch: 'true' }); b.w(pcG3, noop97, { branch: 'false' });

  const quenchRun = land([setVar('quenchNeeded', false), setVar('quenched', true), startT('heat', 6)]);
  const quenchOk = land([setVar('quenchNeeded', false), setVar('quenched', true)]);
  const quenchNoop = land([setVar('quenched', true)]);
  const pcQuenchRun = b.cond(andG(vcmp('reactorOn', '==', true), vcmp('quenchNeeded', '==', true)), 'Quench restarts reactor?');
  const pcQuench = b.cond(vcmp('quenchNeeded', '==', true), 'Quench needed?');
  b.w(pcQuenchRun, quenchRun, { branch: 'true' }); b.w(pcQuenchRun, pcQuench, { branch: 'false' });
  b.w(pcQuench, quenchOk, { branch: 'true' }); b.w(pcQuench, quenchNoop, { branch: 'false' });

  const resetRun = land([setVar('surge', false), setVar('beltInspected', false), startT('belt', 10)]);
  const resetOk = land([setVar('surge', false), setVar('beltInspected', false)]);
  const pcResetRun = b.cond(andG(vcmp('surge', '==', true), vcmp('beltInspected', '==', true), vcmp('beltOn', '==', true)), 'Reset restarts belt?');
  const pcReset = b.cond(andG(vcmp('surge', '==', true), vcmp('beltInspected', '==', true)), 'Belt resettable?');
  b.w(pcResetRun, resetRun, { branch: 'true' }); b.w(pcResetRun, pcReset, { branch: 'false' });
  b.w(pcReset, resetOk, { branch: 'true' }); b.w(pcReset, noop97, { branch: 'false' });

  const beltTick = land([incVar('tons'), startT('belt', 10)]);
  const pcBeltOk = b.cond(andG(vcmp('surge', '==', false), vcmp('tons', '<', 3)), 'Belt may advance?');
  b.w(pcBeltOk, beltTick, { branch: 'true' }); b.w(pcBeltOk, noop97, { branch: 'false' });
  const heatTick = land([incVar('consumed'), startT('heat', 6)]);
  const pcHeat = b.cond(pcmp('timer', '==', 'heat'), 'Heat?');
  const pcBeltT = b.cond(pcmp('timer', '==', 'belt'), 'Belt?');
  b.w(pcHeat, heatTick, { branch: 'true' }); b.w(pcHeat, pcBeltT, { branch: 'false' });
  b.w(pcBeltT, pcBeltOk, { branch: 'true' }); b.w(pcBeltT, noop97, { branch: 'false' });

  for (const s of resting) {
    if (s !== 'hub97') b.w(s, noop97, { event: 'r97' });
    b.w(s, startBelt, { event: 'startBelt' });
    b.w(s, startReactor, { event: 'startReactor' });
    b.w(s, pcG8, { event: 'gasReading' });
    b.w(s, surgeHit, { event: 'beltSurge' });
    b.w(s, runawayHit, { event: 'runaway' });
    b.w(s, inspDone, { event: 'inspectDone' });
    b.w(s, pcQuenchRun, { event: 'quenchDone' });
    b.w(s, pcResetRun, { event: 'resetPressed' });
    b.w(s, pcHeat, { event: 'timerExpired' });
  }
  return b.done();
}

/** L98 — single-bore reservation: (bore × waiting × faulted) states;
 *  the hub dispatches a queued train whenever the bore frees. */
function ref98(): EditorGraph {
  const b = mk();
  b.state('hub98', 'Hub');
  const dirs = ['none', 'ab', 'ba'] as const;
  const resting: string[] = ['hub98'];
  const idOf = (bore: string, wait: string, f: number) => `x_${bore}_${wait}_${f}`;
  for (const bore of dirs) {
    for (const wait of dirs) {
      for (const f of [0, 1]) {
        const id = idOf(bore, wait, f);
        const running = bore !== 'none' && f === 0;
        const entry: FSMAction[] = [
          setOut('abLamp', bore === 'ab' && f === 0),
          setOut('baLamp', bore === 'ba' && f === 0),
          setOut('waitLamp', wait !== 'none'),
          setOut('faultLamp', f === 1),
          setOut('evacLamp', f === 1),
        ];
        entry.push(running ? startT('leg', 12) : cancelT('leg'));
        b.state(id, id, entry);
        resting.push(id);
      }
    }
  }
  b.w('start', idOf('none', 'none', 0));

  const land = (actions: FSMAction[]) => {
    const ch = b.acts([...actions, emitEv('r98')], 'Land');
    b.w(ch.tail, 'hub98');
    return ch.head;
  };
  const leaf = (target: string, actions: FSMAction[]) => {
    const ch = b.acts(actions.length ? actions : [logA], 'Go');
    b.w(ch.tail, target);
    return ch.head;
  };

  const cDispAB = b.cond(andG(vcmp('faulted', '==', false), vcmp('boreDir', '==', 'none'), vcmp('waiting', '==', 'ab')), 'Dispatch AB?');
  const cDispBA = b.cond(andG(vcmp('faulted', '==', false), vcmp('boreDir', '==', 'none'), vcmp('waiting', '==', 'ba')), 'Dispatch BA?');
  b.w('hub98', cDispAB, { event: 'r98' });
  b.w(cDispAB, leaf(idOf('ab', 'none', 0), [setVar('boreDir', 'ab'), setVar('waiting', 'none')]), { branch: 'true' });
  b.w(cDispAB, cDispBA, { branch: 'false' });
  b.w(cDispBA, leaf(idOf('ba', 'none', 0), [setVar('boreDir', 'ba'), setVar('waiting', 'none')]), { branch: 'true' });

  let tail: string | null = null;
  let first = true;
  for (const bore of dirs) {
    for (const wait of dirs) {
      for (const f of [0, 1]) {
        const guard = andG(vcmp('boreDir', '==', bore), vcmp('waiting', '==', wait), vcmp('faulted', '==', f === 1));
        const node = b.cond(guard, `State ${bore}/${wait}/${f}`);
        const target = idOf(bore, wait, f);
        if (first) { b.w(cDispBA, node, { branch: 'false' }); first = false; }
        else b.w(tail!, node, { branch: 'false' });
        b.w(node, leaf(target, []), { branch: 'true' });
        tail = node;
      }
    }
  }
  b.w(tail!, leaf(idOf('none', 'none', 0), []), { branch: 'false' });

  const noop98 = land([]);
  const departChain = (dir: 'ab' | 'ba') => {
    const book = land([setVar('boreDir', dir)]);
    const queue = land([setVar('waiting', dir)]);
    const cSame = b.cond(vcmp('boreDir', '==', dir), 'Already running?');
    const cFree = b.cond(vcmp('boreDir', '==', 'none'), 'Bore free?');
    b.w(cSame, noop98, { branch: 'true' }); b.w(cSame, cFree, { branch: 'false' });
    b.w(cFree, book, { branch: 'true' }); b.w(cFree, queue, { branch: 'false' });
    return cSame;
  };
  const depAB = departChain('ab');
  const depBA = departChain('ba');
  const pcFaulted = b.cond(vcmp('faulted', '==', true), 'Tunnel faulted?');
  b.w(pcFaulted, noop98, { branch: 'true' });
  const pcDirAB = b.cond(pcmp('dir', '==', 'ab'), 'Direction AB?');
  b.w(pcFaulted, pcDirAB, { branch: 'false' });
  b.w(pcDirAB, depAB, { branch: 'true' }); b.w(pcDirAB, depBA, { branch: 'false' });

  const clearBore = land([setVar('boreDir', 'none')]);
  const faultHit = land([setVar('faulted', true)]);
  const inspDone = land([setVar('inspected', true)]);
  const resetOk = land([setVar('faulted', false), setVar('inspected', false), setVar('boreDir', 'none')]);
  const pcReset = b.cond(andG(vcmp('faulted', '==', true), vcmp('inspected', '==', true)), 'Resettable?');
  b.w(pcReset, resetOk, { branch: 'true' }); b.w(pcReset, noop98, { branch: 'false' });

  const legAB = land([incVar('tripsAB'), setVar('boreDir', 'none')]);
  const legBA = land([incVar('tripsBA'), setVar('boreDir', 'none')]);
  const pcLegAB = b.cond(andG(vcmp('faulted', '==', false), vcmp('boreDir', '==', 'ab')), 'AB arrived?');
  const pcLegBA = b.cond(andG(vcmp('faulted', '==', false), vcmp('boreDir', '==', 'ba')), 'BA arrived?');
  b.w(pcLegAB, legAB, { branch: 'true' }); b.w(pcLegAB, pcLegBA, { branch: 'false' });
  b.w(pcLegBA, legBA, { branch: 'true' }); b.w(pcLegBA, noop98, { branch: 'false' });

  for (const s of resting) {
    b.w(s, pcFaulted, { event: 'trainDepart' });
    b.w(s, clearBore, { event: 'clearTunnel' });
    b.w(s, faultHit, { event: 'tunnelFault' });
    b.w(s, inspDone, { event: 'inspectDone' });
    b.w(s, pcReset, { event: 'resetPressed' });
    b.w(s, pcLegAB, { event: 'timerExpired' });
  }
  return b.done();
}

/** L99 — three-station allocator: per-station dims (idle/hold/wait-young/
 *  wait-escalated) index 64 states; hub grant leaves run escalated
 *  requests first, then fresh ones in sender order. */
function ref99(): EditorGraph {
  const b = mk();
  b.state('hub99', 'Hub');
  const stations = ['a', 'b', 'c'] as const;
  const up = (s: string) => s.toUpperCase();
  const resting: string[] = ['hub99'];
  // digit per station: 0 idle, 1 hold, 2 wait-young, 3 wait-escalated.
  const idOf = (da: number, db: number, dc: number) => `y${da}${db}${dc}`;
  const combos: [number, number, number][] = [];
  for (const da of [0, 1, 2, 3]) for (const db of [0, 1, 2, 3]) for (const dc of [0, 1, 2, 3]) combos.push([da, db, dc]);
  for (const [da, db, dc] of combos) {
    const ds = [da, db, dc];
    const entry: FSMAction[] = [
      setOut('aLamp', da === 1),
      setOut('bLamp', db === 1),
      setOut('cLamp', dc === 1),
      setOut('waitLamp', ds.some((d) => d >= 2)),
      setOut('escLamp', ds.some((d) => d === 3)),
      setVar('holders', ds.filter((d) => d === 1).length),
    ];
    entry.push(ds.some((d) => d >= 2) ? startT('tick', 4) : cancelT('tick'));
    b.state(idOf(da, db, dc), idOf(da, db, dc), entry);
    resting.push(idOf(da, db, dc));
  }
  b.w('start', idOf(0, 0, 0));

  const land = (actions: FSMAction[]) => {
    const ch = b.acts([...actions, emitEv('r99')], 'Land');
    b.w(ch.tail, 'hub99');
    return ch.head;
  };
  const leaf = (target: string, actions: FSMAction[]) => {
    const ch = b.acts(actions.length ? actions : [logA], 'Go');
    b.w(ch.tail, target);
    return ch.head;
  };

  const escW = (s: string) => andG(vcmp(`wait${up(s)}`, '==', true), vcmp(`age${up(s)}`, '>=', 3));
  const escAny = orG(escW('a'), escW('b'), escW('c'));
  const grant = (s: string, guard: GuardExpr) => {
    const node = b.cond(guard, `Grant ${up(s)}?`);
    b.w(node, leaf('hub99', [setVar(`hold${up(s)}`, true), setVar(`wait${up(s)}`, false), setVar(`age${up(s)}`, 0), incVar('holders'), emitEv('r99')]), { branch: 'true' });
    return node;
  };
  const free2 = vcmp('holders', '<', 2);
  const gAesc = grant('a', andG(escW('a'), free2));
  const gBesc = grant('b', andG(escW('b'), free2, notG(escW('a'))));
  const gCesc = grant('c', andG(escW('c'), free2, notG(escW('a')), notG(escW('b'))));
  const gAfresh = grant('a', andG(vcmp('waitA', '==', true), vcmp('ageA', '<', 3), free2, notG(escAny)));
  const gBfresh = grant('b', andG(vcmp('waitB', '==', true), vcmp('ageB', '<', 3), free2, notG(escAny)));
  const gCfresh = grant('c', andG(vcmp('waitC', '==', true), vcmp('ageC', '<', 3), free2, notG(escAny)));
  b.w('hub99', gAesc, { event: 'r99' });
  b.w(gAesc, gBesc, { branch: 'false' });
  b.w(gBesc, gCesc, { branch: 'false' });
  b.w(gCesc, gAfresh, { branch: 'false' });
  b.w(gAfresh, gBfresh, { branch: 'false' });
  b.w(gBfresh, gCfresh, { branch: 'false' });

  const dimGuard = (s: string, d: number): GuardExpr => {
    const S = up(s);
    if (d === 0) return andG(vcmp(`hold${S}`, '==', false), vcmp(`wait${S}`, '==', false));
    if (d === 1) return vcmp(`hold${S}`, '==', true);
    if (d === 2) return andG(vcmp(`wait${S}`, '==', true), vcmp(`age${S}`, '<', 3));
    return andG(vcmp(`wait${S}`, '==', true), vcmp(`age${S}`, '>=', 3));
  };
  let tail: string | null = null;
  combos.forEach(([da, db, dc], i) => {
    const guard = andG(dimGuard('a', da), dimGuard('b', db), dimGuard('c', dc));
    const node = b.cond(guard, `State ${da}${db}${dc}`);
    const target = idOf(da, db, dc);
    if (i === 0) b.w(gCfresh, node, { branch: 'false' });
    else b.w(tail!, node, { branch: 'false' });
    b.w(node, leaf(target, []), { branch: 'true' });
    if (i === combos.length - 1) b.w(node, leaf(target, []), { branch: 'false' });
    tail = node;
  });

  const noop99 = land([]);
  const reqChain = (s: string) => {
    const S = up(s);
    const join = land([setVar(`wait${S}`, true), setVar(`age${S}`, 0)]);
    const cWait = b.cond(vcmp(`wait${S}`, '==', true), `${S} waiting?`);
    const cHold = b.cond(vcmp(`hold${S}`, '==', true), `${S} holding?`);
    b.w(cHold, noop99, { branch: 'true' }); b.w(cHold, cWait, { branch: 'false' });
    b.w(cWait, noop99, { branch: 'true' }); b.w(cWait, join, { branch: 'false' });
    return cHold;
  };
  const relChain = (s: string) => {
    const S = up(s);
    const rel = land([setVar(`hold${S}`, false), decVar('holders')]);
    const cHold = b.cond(vcmp(`hold${S}`, '==', true), `${S} holding?`);
    b.w(cHold, rel, { branch: 'true' }); b.w(cHold, noop99, { branch: 'false' });
    return cHold;
  };
  const reqA = reqChain('a'); const reqB = reqChain('b'); const reqC = reqChain('c');
  const relA = relChain('a'); const relB = relChain('b'); const relC = relChain('c');
  const fork = (headA: string, headB: string, headC: string) => {
    const pcA = b.cond(pcmp('station', '==', 'a'), 'Station A?');
    const pcB = b.cond(pcmp('station', '==', 'b'), 'Station B?');
    b.w(pcA, headA, { branch: 'true' }); b.w(pcA, pcB, { branch: 'false' });
    b.w(pcB, headB, { branch: 'true' }); b.w(pcB, headC, { branch: 'false' });
    return pcA;
  };
  const pcReq = fork(reqA, reqB, reqC);
  const pcRel = fork(relA, relB, relC);

  const surgeOn = land([setVar('surgeOn', true)]);
  const surgeOff = land([setVar('surgeOn', false)]);

  // Tick: age every waiter, then re-route.
  const tickDone = land([]);
  const incChain = (i: number): string => {
    if (i === 3) return tickDone;
    const s = stations[i];
    const S = up(s);
    const inc = b.acts([incVar(`age${S}`)], 'Age');
    const next = incChain(i + 1);
    b.w(inc.tail, next);
    const cWait = b.cond(vcmp(`wait${S}`, '==', true), `${S} waiting?`);
    b.w(cWait, inc.head, { branch: 'true' });
    b.w(cWait, next, { branch: 'false' });
    return cWait;
  };
  const tickHead = incChain(0);

  for (const s of resting) {
    if (s !== 'hub99') b.w(s, noop99, { event: 'r99' });
    b.w(s, pcReq, { event: 'request' });
    b.w(s, pcRel, { event: 'release' });
    b.w(s, surgeOn, { event: 'surge' });
    b.w(s, surgeOff, { event: 'surgeOver' });
    b.w(s, tickHead, { event: 'timerExpired' });
  }
  return b.done();
}

/** L100 — full facility: power phases (7 effective) × pipeline stages (5)
 *  behind one hub; brownout/dark entries hold the stage timer off, and the
 *  stage resumes from its variable on restore. Global e-stop has a leaf
 *  ahead of all power routing. */
function ref100(): EditorGraph {
  const b = mk();
  b.state('hub100', 'Hub');
  const phases = ['mains', 'ups', 'gen', 'back', 'dark', 'brownM', 'brownG'] as const;
  const stages = ['idle', 'cls', 'pack', 'insp', 'rew'] as const;
  const powered = new Set(['mains', 'ups', 'gen', 'back']);
  const resting: string[] = ['hub100'];
  const idOf = (ph: string, st: string) => `p_${ph}_${st}`;
  for (const ph of phases) {
    for (const st of stages) {
      const isPow = powered.has(ph);
      const entry: FSMAction[] = [
        setOut('mainsLamp', ph === 'mains' || ph === 'brownM'),
        setOut('genLamp', ph === 'gen' || ph === 'brownG'),
        setOut('upsLamp', ph === 'ups' || ph === 'back'),
        setOut('darkLamp', ph === 'dark'),
        setOut('beltLamp', isPow && st !== 'idle'),
        setOut('packLamp', isPow && st === 'pack'),
        setOut('estopLamp', false),
      ];
      if (st === 'cls') entry.push(setOut('defectLamp', false));
      if (isPow) {
        if (st === 'cls') entry.push(startT('cls', 8));
        else if (st === 'pack') entry.push(startT('packT', 6));
        else if (st === 'insp') entry.push(startT('inspT', 5));
        else if (st === 'rew') entry.push(startT('rewT', 4));
        else entry.push(cancelT('cls'), cancelT('packT'), cancelT('inspT'), cancelT('rewT'));
      } else {
        entry.push(cancelT('cls'), cancelT('packT'), cancelT('inspT'), cancelT('rewT'));
      }
      if (ph === 'ups' || ph === 'back') entry.push(startT('pwr', 5));
      else if (!isPow) entry.push(cancelT('pwr'));
      b.state(idOf(ph, st), `${ph}/${st}`, entry);
      resting.push(idOf(ph, st));
    }
  }
  b.state('estop100', 'E-stopped', [
    setOut('mainsLamp', false), setOut('genLamp', false), setOut('upsLamp', false), setOut('darkLamp', false),
    setOut('beltLamp', false), setOut('packLamp', false), setOut('estopLamp', true),
    cancelT('cls'), cancelT('packT'), cancelT('inspT'), cancelT('rewT'), cancelT('pwr'),
  ]);
  resting.push('estop100');
  b.w('start', idOf('mains', 'idle'));

  const land = (actions: FSMAction[]) => {
    const ch = b.acts([...actions, emitEv('r100')], 'Land');
    b.w(ch.tail, 'hub100');
    return ch.head;
  };
  const leaf = (target: string, actions: FSMAction[]) => {
    const ch = b.acts(actions.length ? actions : [logA], 'Go');
    b.w(ch.tail, target);
    return ch.head;
  };
  const reroute = (actions: FSMAction[]) => leaf('hub100', [...actions, emitEv('r100')]);

  // Ladder (ordered): estop clear, estopped, brownout sandwich, power
  // transfer leaves, park, then stage leaves.
  const ladder: { guard: GuardExpr; head: string }[] = [];
  const rung = (guard: GuardExpr, actions: FSMAction[]) => {
    const node = b.cond(guard, 'Route?');
    ladder.push({ guard, head: node });
    b.w(node, reroute(actions), { branch: 'true' });
    return node;
  };
  const cEstopClr = rung(andG(vcmp('estopped', '==', true), vcmp('inspected', '==', true)),
    [setVar('estopped', false), setVar('inspected', false), setVar('phase', 'mains')]);
  const cEstopped = b.cond(vcmp('estopped', '==', true), 'E-stopped?');
  b.w(cEstopped, leaf('estop100', []), { branch: 'true' });
  const afterEstop = cEstopped;
  const ph = (v: string) => vcmp('phase', '==', v);
  const phRungs: [GuardExpr, string][] = [
    [andG(vcmp('brownoutOn', '==', true), orG(ph('mains'), ph('gen'))), 'brown'],
    [andG(ph('brown'), vcmp('brownoutOn', '==', false), vcmp('aOk', '==', true)), 'mains'],
    [andG(ph('brown'), vcmp('brownoutOn', '==', false), vcmp('aOk', '==', false), vcmp('genOk', '==', true)), 'ups'],
    [andG(ph('brown'), vcmp('brownoutOn', '==', false), vcmp('aOk', '==', false), vcmp('genOk', '==', false)), 'dark'],
    [andG(ph('mains'), vcmp('aOk', '==', false), vcmp('genOk', '==', true)), 'ups'],
    [andG(ph('mains'), vcmp('aOk', '==', false), vcmp('genOk', '==', false)), 'dark'],
    [andG(ph('ups'), vcmp('genOk', '==', true)), 'gen'],
    [andG(ph('ups'), vcmp('genOk', '==', false)), 'dark'],
    [andG(ph('gen'), vcmp('genOk', '==', false), vcmp('aOk', '==', true)), 'back'],
    [andG(ph('gen'), vcmp('genOk', '==', false), vcmp('aOk', '==', false)), 'dark'],
    [andG(ph('gen'), vcmp('genOk', '==', true), vcmp('aOk', '==', true)), 'back'],
    [andG(ph('back'), vcmp('aOk', '==', true)), 'mains'],
    [andG(ph('back'), vcmp('aOk', '==', false), vcmp('genOk', '==', true)), 'gen'],
    [andG(ph('back'), vcmp('aOk', '==', false), vcmp('genOk', '==', false)), 'dark'],
    [andG(ph('dark'), vcmp('aOk', '==', true)), 'mains'],
    [andG(ph('dark'), vcmp('aOk', '==', false), vcmp('genOk', '==', true)), 'gen'],
  ];
  const phNodes = phRungs.map(([g, to]) => {
    const node = b.cond(g, `Power->${to}?`);
    b.w(node, reroute([setVar('phase', to)]), { branch: 'true' });
    return node;
  });
  const cPark100 = b.cond(andG(vcmp('lineOn', '==', true), vcmp('packed', '>=', 2)), 'Parked?');
  b.w(cPark100, reroute([setVar('lineOn', false)]), { branch: 'true' });

  // Stage leaves: (!lineOn -> idle) + (lineOn × stage) per phase variant.
  const stageLeaves: { guard: GuardExpr; target: string }[] = [];
  const phaseGuard = (p: string): GuardExpr => {
    if (p === 'brownM') return andG(ph('brown'), vcmp('aOk', '==', true));
    if (p === 'brownG') return andG(ph('brown'), vcmp('aOk', '==', false));
    return ph(p);
  };
  for (const p of phases) {
    stageLeaves.push({ guard: andG(phaseGuard(p), vcmp('lineOn', '==', false)), target: idOf(p, 'idle') });
    for (const st of stages) {
      stageLeaves.push({ guard: andG(phaseGuard(p), vcmp('lineOn', '==', true), vcmp('stage', '==', st)), target: idOf(p, st) });
    }
  }
  let tailChainHead: string | null = null;
  // Wire ladder: hub -> estopClr -> estopped -> power rungs -> park -> stages.
  b.w('hub100', cEstopClr, { event: 'r100' });
  b.w(cEstopClr, afterEstop, { branch: 'false' });
  b.w(afterEstop, phNodes[0], { branch: 'false' });
  phNodes.forEach((n, i) => {
    if (i + 1 < phNodes.length) b.w(n, phNodes[i + 1], { branch: 'false' });
    else b.w(n, cPark100, { branch: 'false' });
  });
  let prevStage: string | null = null;
  stageLeaves.forEach((sl, i) => {
    const node = b.cond(sl.guard, `Stage ${sl.target}`);
    if (i === 0) { b.w(cPark100, node, { branch: 'false' }); tailChainHead = node; }
    else b.w(prevStage!, node, { branch: 'false' });
    b.w(node, leaf(sl.target, []), { branch: 'true' });
    if (i === stageLeaves.length - 1) b.w(node, leaf(sl.target, []), { branch: 'false' });
    prevStage = node;
  });
  void tailChainHead;

  // Event landings.
  const startLine = land([setVar('lineOn', true), setVar('stage', 'cls')]);
  const suspectHit = land([setVar('suspectFlag', true)]);
  const brownHit = land([setVar('brownoutOn', true)]);
  const brownClr = land([setVar('brownoutOn', false)]);
  const mainsFail = land([setVar('aOk', false)]);
  const mainsFix = land([setVar('aOk', true)]);
  const genFail = land([setVar('genOk', false)]);
  const genFix = land([setVar('genOk', true)]);
  const estopHit = land([setVar('estopped', true)]);
  const inspDone = land([setVar('inspected', true)]);
  const noop100 = land([]);

  const clsSuspect = land([incVar('defects'), setOut('defectLamp', true), setVar('suspectFlag', false), setVar('stage', 'rew')]);
  const clsGood = land([setVar('stage', 'insp')]);
  const pcSuspect = b.cond(vcmp('suspectFlag', '==', true), 'Suspect unit?');
  b.w(pcSuspect, clsSuspect, { branch: 'true' }); b.w(pcSuspect, clsGood, { branch: 'false' });
  const inspDoneT = land([setVar('stage', 'pack')]);
  const packDone = land([incVar('packed'), setVar('stage', 'cls')]);
  const rewDone = land([setVar('stage', 'cls')]);

  const pcCls = b.cond(pcmp('timer', '==', 'cls'), 'Classify?');
  const pcPack = b.cond(pcmp('timer', '==', 'packT'), 'Pack?');
  const pcInsp = b.cond(pcmp('timer', '==', 'inspT'), 'Inspect?');
  const pcRew = b.cond(pcmp('timer', '==', 'rewT'), 'Rework?');
  b.w(pcCls, pcSuspect, { branch: 'true' }); b.w(pcCls, pcPack, { branch: 'false' });
  b.w(pcPack, packDone, { branch: 'true' }); b.w(pcPack, pcInsp, { branch: 'false' });
  b.w(pcInsp, inspDoneT, { branch: 'true' }); b.w(pcInsp, pcRew, { branch: 'false' });
  b.w(pcRew, rewDone, { branch: 'true' }); b.w(pcRew, noop100, { branch: 'false' });

  for (const s of resting) {
    b.w(s, startLine, { event: 'startLine' });
    b.w(s, suspectHit, { event: 'suspect' });
    b.w(s, brownHit, { event: 'brownout' });
    b.w(s, brownClr, { event: 'powerBack' });
    b.w(s, mainsFail, { event: 'mainsFailed' });
    b.w(s, mainsFix, { event: 'mainsRepaired' });
    b.w(s, genFail, { event: 'genFailed' });
    b.w(s, genFix, { event: 'genRepaired' });
    b.w(s, estopHit, { event: 'estopPressed' });
    b.w(s, inspDone, { event: 'inspectDone' });
    b.w(s, noop100, { event: 'resetPressed' });
    b.w(s, pcCls, { event: 'timerExpired' });
  }
  return b.done();
}

/* ------------------------------------------------------------------ driver */

function referenceSolution(id: number): EditorGraph {
  switch (id) {
    case 91: return ref91();
    case 92: return ref92();
    case 93: return ref93();
    case 94: return ref94();
    case 95: return ref95();
    case 96: return ref96();
    case 97: return ref97();
    case 98: return ref98();
    case 99: return ref99();
    case 100: return ref100();
    default: throw new Error(`no reference for level ${id}`);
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

describe('Certification 10 solvability', () => {
  for (let id = 91; id <= 100; id += 1) {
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

/* ------------------------------------------------------------------ alt95 */
/** Alternate L95 topology: direct state-to-state power edges (no hub);
 *  thermal landings return to the same state. With `broken`, the dark
 *  state lights life support (the unsafe variant). */
function alt95Machine(broken: boolean): EditorGraph {
  const b = mk();
  const life = (on: boolean): FSMAction[] => [setOut('lifeSupportLamp', on)];
  b.state('mS', 'Mains', [setOut('mainsLamp', true), setOut('genLamp', false), setOut('upsLamp', false), ...life(true), cancelT('switch'), setVar('phase', 'mains')]);
  b.state('uS', 'UPS->Gen', [setOut('mainsLamp', false), setOut('genLamp', false), setOut('upsLamp', true), ...life(true), startT('switch', 5), setVar('phase', 'ups')]);
  b.state('gS', 'Generator', [setOut('mainsLamp', false), setOut('genLamp', true), setOut('upsLamp', false), ...life(true), cancelT('switch'), setVar('phase', 'gen')]);
  b.state('bS', 'Gen->Mains', [setOut('mainsLamp', false), setOut('genLamp', false), setOut('upsLamp', true), ...life(true), startT('switch', 5), setVar('phase', 'back')]);
  b.state('dS', 'Dark', [setOut('mainsLamp', false), setOut('genLamp', false), setOut('upsLamp', false), ...life(broken), cancelT('switch'), setVar('phase', 'dark')]);
  const all = ['mS', 'uS', 'gS', 'bS', 'dS'];
  b.w('start', 'mS');

  const leaf = (target: string, actions: FSMAction[]) => {
    const ch = b.acts(actions.length ? actions : [logA], 'Go');
    b.w(ch.tail, target);
    return ch.head;
  };
  const pcGenOk = () => b.cond(vcmp('genOk', '==', true), 'Gen ok?');
  const pcAok = () => b.cond(vcmp('aOk', '==', true), 'Mains ok?');
  const pcSwitch = () => b.cond(pcmp('timer', '==', 'switch'), 'Switch timer?');

  // Mains state.
  {
    const c = pcGenOk();
    b.w(c, leaf('uS', [setVar('aOk', false)]), { branch: 'true' });
    b.w(c, leaf('dS', [setVar('aOk', false)]), { branch: 'false' });
    b.w('mS', c, { event: 'mainsFailed' });
    b.w('mS', leaf('mS', [setVar('aOk', true)]), { event: 'mainsRepaired' });
    b.w('mS', leaf('mS', [setVar('genOk', false)]), { event: 'genFailed' });
    b.w('mS', leaf('mS', [setVar('genOk', true)]), { event: 'genRepaired' });
    const cs = pcSwitch();
    b.w(cs, leaf('mS', []), { branch: 'true' });
    b.w(cs, leaf('mS', []), { branch: 'false' });
    b.w('mS', cs, { event: 'timerExpired' });
  }
  // UPS bridge state.
  {
    const cs = pcSwitch();
    b.w(cs, leaf('gS', []), { branch: 'true' });
    b.w(cs, leaf('uS', []), { branch: 'false' });
    b.w('uS', cs, { event: 'timerExpired' });
    b.w('uS', leaf('dS', [setVar('genOk', false)]), { event: 'genFailed' });
    b.w('uS', leaf('uS', [setVar('genOk', true)]), { event: 'genRepaired' });
    b.w('uS', leaf('uS', [setVar('aOk', false)]), { event: 'mainsFailed' });
    b.w('uS', leaf('uS', [setVar('aOk', true)]), { event: 'mainsRepaired' });
  }
  // Generator state.
  {
    const c = pcAok();
    b.w(c, leaf('bS', [setVar('genOk', false)]), { branch: 'true' });
    b.w(c, leaf('dS', [setVar('genOk', false)]), { branch: 'false' });
    b.w('gS', c, { event: 'genFailed' });
    b.w('gS', leaf('bS', [setVar('aOk', true)]), { event: 'mainsRepaired' });
    b.w('gS', leaf('gS', [setVar('aOk', false)]), { event: 'mainsFailed' });
    b.w('gS', leaf('gS', [setVar('genOk', true)]), { event: 'genRepaired' });
    const cs = pcSwitch();
    b.w(cs, leaf('gS', []), { branch: 'true' });
    b.w(cs, leaf('gS', []), { branch: 'false' });
    b.w('gS', cs, { event: 'timerExpired' });
  }
  // Return bridge state.
  {
    const cs = pcSwitch();
    b.w(cs, leaf('mS', []), { branch: 'true' });
    b.w(cs, leaf('bS', []), { branch: 'false' });
    b.w('bS', cs, { event: 'timerExpired' });
    const c = pcGenOk();
    b.w(c, leaf('gS', [setVar('aOk', false)]), { branch: 'true' });
    b.w(c, leaf('dS', [setVar('aOk', false)]), { branch: 'false' });
    b.w('bS', c, { event: 'mainsFailed' });
    b.w('bS', leaf('bS', [setVar('aOk', true)]), { event: 'mainsRepaired' });
    b.w('bS', leaf('bS', [setVar('genOk', false)]), { event: 'genFailed' });
    b.w('bS', leaf('bS', [setVar('genOk', true)]), { event: 'genRepaired' });
  }
  // Dark state.
  {
    b.w('dS', leaf('mS', [setVar('aOk', true)]), { event: 'mainsRepaired' });
    b.w('dS', leaf('gS', [setVar('genOk', true)]), { event: 'genRepaired' });
    b.w('dS', leaf('dS', [setVar('aOk', false)]), { event: 'mainsFailed' });
    b.w('dS', leaf('dS', [setVar('genOk', false)]), { event: 'genFailed' });
    const cs = pcSwitch();
    b.w(cs, leaf('dS', []), { branch: 'true' });
    b.w(cs, leaf('dS', []), { branch: 'false' });
    b.w('dS', cs, { event: 'timerExpired' });
  }
  // Thermal ladder returns to the same state (per-state copies).
  for (const s of all) {
    const bandLeaf = (temp: number, heat: boolean, cool: boolean, alarm: boolean) =>
      leaf(s, [setVar('temp', temp), setOut('heatLamp', heat), setOut('coolLamp', cool), setOut('alarmLamp', alarm)]);
    const hot = bandLeaf(30, false, true, true);
    const warm = bandLeaf(28, false, true, false);
    const ok = bandLeaf(23, false, false, false);
    const coolB = bandLeaf(19, true, false, false);
    const cold = bandLeaf(16, true, false, true);
    const pc30 = b.cond(pcmp('value', '>=', 30), 'Very hot?');
    const pc26 = b.cond(pcmp('value', '>=', 26), 'Warm?');
    const pc20 = b.cond(pcmp('value', '>=', 20), 'Comfortable?');
    const pc16 = b.cond(pcmp('value', '>=', 16), 'Cool?');
    b.w(pc30, hot, { branch: 'true' }); b.w(pc30, pc26, { branch: 'false' });
    b.w(pc26, warm, { branch: 'true' }); b.w(pc26, pc20, { branch: 'false' });
    b.w(pc20, ok, { branch: 'true' }); b.w(pc20, pc16, { branch: 'false' });
    b.w(pc16, coolB, { branch: 'true' }); b.w(pc16, cold, { branch: 'false' });
    b.w(s, pc30, { event: 'tempReading' });
  }
  return b.done();
}

describe('Certification 10 alternate and unsafe machines', () => {
  it('Alternate L95 machine (direct edges, no hub) passes its contract', () => {
    const level = getLevel(95)!;
    const result = verify(level, alt95Machine(false));
    const failures = result.requirementResults.filter((r) => !r.passed);
    expect(failures.map((f) => `${f.scenario} :: ${f.requirement.id} :: ${f.detail}`)).toEqual([]);
    expect(result.passed).toBe(true);
    expect(result.score).toBeGreaterThanOrEqual(700);
  });

  it('Unsafe L95 machine (life support lit in the dark) fails under the safety cap', () => {
    const level = getLevel(95)!;
    const result = verify(level, alt95Machine(true));
    expect(result.passed).toBe(false);
    expect(result.score).toBeLessThanOrEqual(499);
  });
});
