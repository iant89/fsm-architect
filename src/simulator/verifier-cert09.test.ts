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

const sets = (...pairs: [string, boolean][]) => pairs.map(([o, v]) => setOut(o, v));
const incVar = (variable: string, by = 1): FSMAction => ({ kind: 'increment', variable, by });
const decVar = (variable: string, by = 1): FSMAction => ({ kind: 'decrement', variable, by });
const setVar = (variable: string, value: Scalar): FSMAction => ({ kind: 'setVar', variable, value });
const startT = (timer: string, duration: number): FSMAction => ({ kind: 'startTimer', timer, duration });
const cancelT = (timer: string): FSMAction => ({ kind: 'cancelTimer', timer });
const emitEv = (event: string): FSMAction => ({ kind: 'emit', event });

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

/* Reference solutions for Certification 09. */

/** L81 — both ready flags land before the hub grants the handoff. */
function ref81(): EditorGraph {
  const b = mk();
  const choose = 'choose81';
  b.state('hub81', 'Hub', [setOut('syncLamp', false)]);
  b.state('idle', 'Idle', [...sets(['machineALamp', false], ['machineBLamp', false], ['syncLamp', false]), cancelT('cycleA'), cancelT('cycleB'), cancelT('transfer')]);
  b.state('producing', 'Producing', [...sets(['machineALamp', true], ['machineBLamp', true], ['syncLamp', false]), startT('cycleA', 15), startT('cycleB', 25)]);
  b.state('waitA', 'A ready, B cycling', sets(['machineALamp', false], ['machineBLamp', true], ['syncLamp', false]));
  b.state('waitB', 'B ready, A cycling', sets(['machineALamp', true], ['machineBLamp', false], ['syncLamp', false]));
  b.state('handoff', 'Handoff', [...sets(['machineALamp', false], ['machineBLamp', false], ['syncLamp', true]), startT('transfer', 5)]);
  const resting = ['idle', 'producing', 'waitA', 'waitB', 'handoff', 'hub81'];
  b.w('start', 'idle');

  const land = (actions: FSMAction[]) => { const ch = b.acts([...actions, emitEv(choose)], 'Land'); b.w(ch.tail, 'hub81'); return ch.head; };
  const startHead = land([setVar('running', true)]);
  const resetHead = land([setVar('running', false), setVar('readyA', false), setVar('readyB', false)]);
  const cycA = land([setVar('readyA', true)]);
  const cycB = land([setVar('readyB', true)]);
  const xfer = land([incVar('transfers'), setVar('readyA', false), setVar('readyB', false)]);
  const timerElse = land([]);
  const ctA = b.cond(pcmp('timer', '==', 'cycleA'), 'Cycle A?');
  const ctB = b.cond(pcmp('timer', '==', 'cycleB'), 'Cycle B?');
  const ctX = b.cond(pcmp('timer', '==', 'transfer'), 'Transfer?');
  b.w(ctA, cycA, { branch: 'true' }); b.w(ctA, ctB, { branch: 'false' });
  b.w(ctB, cycB, { branch: 'true' }); b.w(ctB, ctX, { branch: 'false' });
  b.w(ctX, xfer, { branch: 'true' }); b.w(ctX, timerElse, { branch: 'false' });

  const leaf = (target: string, actions: FSMAction[]) => { const ch = b.acts(actions, 'Go'); b.w(ch.tail, target); return ch.head; };
  const cRun = b.cond(vcmp('running', '==', false), 'Stopped?');
  const cQuota = b.cond(vcmp('transfers', '>=', 2), 'Quota met?');
  const cBoth = b.cond(andG(vcmp('readyA', '==', true), vcmp('readyB', '==', true)), 'Both ready?');
  const cA = b.cond(vcmp('readyA', '==', true), 'A ready?');
  const cB = b.cond(vcmp('readyB', '==', true), 'B ready?');
  b.w('hub81', cRun, { event: choose });
  b.w(cRun, leaf('idle', [setVar('running', false)]), { branch: 'true' }); b.w(cRun, cQuota, { branch: 'false' });
  b.w(cQuota, leaf('idle', [setVar('running', false)]), { branch: 'true' }); b.w(cQuota, cBoth, { branch: 'false' });
  b.w(cBoth, leaf('handoff', [setVar('readyA', true)]), { branch: 'true' }); b.w(cBoth, cA, { branch: 'false' });
  b.w(cA, leaf('waitA', [setVar('readyA', true)]), { branch: 'true' }); b.w(cA, cB, { branch: 'false' });
  b.w(cB, leaf('waitB', [setVar('readyB', true)]), { branch: 'true' }); b.w(cB, leaf('producing', [setVar('running', true)]), { branch: 'false' });

  for (const s of resting) {
    b.w(s, startHead, { event: 'startLine' });
    b.w(s, resetHead, { event: 'resetPressed' });
    b.w(s, ctA, { event: 'timerExpired' });
  }
  return b.done();
}

/** L82 — priority arbitration over one aisle, ack watchdog resends. */
function ref82(): EditorGraph {
  const b = mk();
  const choose = 'choose82';
  b.state('hub82', 'Hub');
  b.state('idle', 'Idle', [...sets(['aLamp', false], ['bLamp', false], ['revokeLamp', false], ['ackLamp', false]), cancelT('ack')]);
  b.state('holdA', 'A holds', [...sets(['aLamp', true], ['bLamp', false], ['revokeLamp', false]), startT('ack', 8)]);
  b.state('holdB', 'B holds', [...sets(['aLamp', false], ['bLamp', true], ['revokeLamp', false]), startT('ack', 8)]);
  b.state('holdARev', 'A revoked in', [...sets(['aLamp', true], ['bLamp', false], ['revokeLamp', true]), startT('ack', 8)]);
  b.state('holdBRev', 'B revoked in', [...sets(['aLamp', false], ['bLamp', true], ['revokeLamp', true]), startT('ack', 8)]);
  const resting = ['idle', 'holdA', 'holdB', 'holdARev', 'holdBRev', 'hub82'];
  b.w('start', 'idle');

  const land = (actions: FSMAction[]) => { const ch = b.acts([...actions, emitEv(choose)], 'Land'); b.w(ch.tail, 'hub82'); return ch.head; };
  const reqLand = (who: 'A' | 'B') => {
    const urg = land([setVar(`prio${who}`, 2), setVar(`pend${who}`, true)]);
    const std = land([setVar(`prio${who}`, 1), setVar(`pend${who}`, true)]);
    const c = b.cond(pcmp('prio', '==', 'urgent'), 'Urgent?');
    b.w(c, urg, { branch: 'true' }); b.w(c, std, { branch: 'false' });
    return c;
  };
  const reqAHead = reqLand('A');
  const reqBHead = reqLand('B');
  const clearHead = land([setVar('holder', 'none'), setVar('ackOk', false), setOut('ackLamp', false)]);
  const ackHead = land([setVar('ackOk', true), setOut('ackLamp', false)]);
  const lostHead = land([incVar('retries'), setOut('ackLamp', true)]);
  const timerChain = b.acts([emitEv('ackCheck82')], 'Ack watchdog');
  b.w(timerChain.tail, 'hub82');

  type Lf = { guard: GuardExpr; actions: FSMAction[]; target: string };
  const grantA: FSMAction[] = [setVar('holder', 'A'), setVar('pendA', false), setOut('ackLamp', true)];
  const grantB: FSMAction[] = [setVar('holder', 'B'), setVar('pendB', false), setOut('ackLamp', true)];
  const leaves: Lf[] = [
    { guard: andG(vcmp('holder', '==', 'A'), vcmp('pendB', '==', true), vcmp('prioB', '==', 2), vcmp('prioA', '==', 1)), actions: [incVar('conflicts'), setVar('holder', 'B'), setVar('pendB', false), setVar('pendA', true), setOut('ackLamp', true)], target: 'holdBRev' },
    { guard: andG(vcmp('holder', '==', 'B'), vcmp('pendA', '==', true), vcmp('prioA', '==', 2), vcmp('prioB', '==', 1)), actions: [incVar('conflicts'), setVar('holder', 'A'), setVar('pendA', false), setVar('pendB', true), setOut('ackLamp', true)], target: 'holdARev' },
    { guard: vcmp('holder', '==', 'A'), actions: [setVar('holder', 'A')], target: 'holdA' },
    { guard: vcmp('holder', '==', 'B'), actions: [setVar('holder', 'B')], target: 'holdB' },
    { guard: andG(vcmp('holder', '==', 'none'), vcmp('pendA', '==', true), vcmp('prioA', '==', 2)), actions: grantA, target: 'holdA' },
    { guard: andG(vcmp('holder', '==', 'none'), vcmp('pendB', '==', true), vcmp('prioB', '==', 2)), actions: grantB, target: 'holdB' },
    { guard: andG(vcmp('holder', '==', 'none'), vcmp('pendA', '==', true)), actions: grantA, target: 'holdA' },
    { guard: andG(vcmp('holder', '==', 'none'), vcmp('pendB', '==', true)), actions: grantB, target: 'holdB' },
  ];
  let prev: string | null = null;
  let firstCond: string | null = null;
  leaves.forEach((lf, i) => {
    const ch = b.acts(lf.actions, 'Arbitrate');
    b.w(ch.tail, lf.target);
    const c = b.cond(lf.guard, `Rule ${i + 1}?`);
    if (firstCond === null) firstCond = c;
    if (prev === null) b.w('hub82', c, { event: choose }); else b.w(prev, c, { branch: 'false' });
    b.w(c, ch.head, { branch: 'true' });
    prev = c;
  });
  const fb = b.acts([setVar('holder', 'none')], 'Idle');
  b.w(fb.tail, 'idle');
  b.w(prev!, fb.head, { branch: 'false' });

  // Ack watchdog: resend while unacknowledged, otherwise just re-rest.
  const ackLeaves: Lf[] = [
    { guard: andG(vcmp('ackOk', '==', false), vcmp('holder', '==', 'A')), actions: [incVar('retries'), setOut('ackLamp', true)], target: 'holdA' },
    { guard: andG(vcmp('ackOk', '==', false), vcmp('holder', '==', 'B')), actions: [incVar('retries'), setOut('ackLamp', true)], target: 'holdB' },
    { guard: vcmp('holder', '==', 'A'), actions: [setVar('ackOk', true)], target: 'holdA' },
    { guard: vcmp('holder', '==', 'B'), actions: [setVar('ackOk', true)], target: 'holdB' },
  ];
  let prevAck: string | null = null;
  let firstAckCond: string | null = null;
  ackLeaves.forEach((lf) => {
    const ch = b.acts(lf.actions, 'Ack check');
    b.w(ch.tail, lf.target);
    const c = b.cond(lf.guard, 'Ack?');
    if (firstAckCond === null) firstAckCond = c;
    if (prevAck === null) b.w('hub82', c, { event: 'ackCheck82' }); else b.w(prevAck, c, { branch: 'false' });
    b.w(c, ch.head, { branch: 'true' });
    prevAck = c;
  });
  const fbAck = b.acts([setVar('ackOk', false)], 'Ack idle');
  b.w(fbAck.tail, 'idle');
  b.w(prevAck!, fbAck.head, { branch: 'false' });

  for (const s of resting) {
    if (s !== 'hub82') {
      b.w(s, firstCond!, { event: choose });
      b.w(s, firstAckCond!, { event: 'ackCheck82' });
    }
    b.w(s, reqAHead, { event: 'requestA' });
    b.w(s, reqBHead, { event: 'requestB' });
    b.w(s, clearHead, { event: 'aisleClear' });
    b.w(s, ackHead, { event: 'ackReceived' });
    b.w(s, lostHead, { event: 'msgLost' });
    b.w(s, timerChain.head, { event: 'timerExpired' });
  }
  return b.done();
}

/** L83 — staged plant; constraint trips latch in the hub ladder. */
function ref83(): EditorGraph {
  const b = mk();
  const go = 'go83';
  const lamps = (mix: boolean, react: boolean, sep: boolean, alarm: boolean, doneL: boolean): FSMAction[] =>
    sets(['mixLamp', mix], ['reactLamp', react], ['sepLamp', sep], ['alarmLamp', alarm], ['doneLamp', doneL]);
  b.state('hub83', 'Hub');
  b.state('idle', 'Idle', lamps(false, false, false, false, false));
  b.state('mixing', 'Mixing', [...lamps(true, false, false, false, false), startT('stage', 10)]);
  b.state('reacting', 'Reacting', [...lamps(false, true, false, false, false), startT('stage', 15)]);
  b.state('separating', 'Separating', [...lamps(false, false, true, false, false), startT('stage', 10)]);
  b.state('done', 'Done', lamps(false, false, false, false, true));
  b.state('trip', 'Tripped', [...lamps(false, false, false, true, false), cancelT('stage')]);
  const resting = ['idle', 'mixing', 'reacting', 'separating', 'done', 'trip', 'hub83'];
  b.w('start', 'idle');

  const landGo = (actions: FSMAction[]) => { const ch = b.acts([...actions, emitEv(go)], 'Land'); b.w(ch.tail, 'hub83'); return ch.head; };
  const startChain = b.acts([emitEv('start83')], 'Start check');
  b.w(startChain.tail, 'hub83');
  const resetHead = landGo([setVar('phase', 'idle')]);
  const tempLadder = () => {
    const hi = landGo([setVar('temp', 90)]);
    const mid = landGo([setVar('temp', 70)]);
    const lo = landGo([setVar('temp', 40)]);
    const c80 = b.cond(pcmp('value', '>=', 80), 'Temp ≥ 80?');
    const c60 = b.cond(pcmp('value', '>=', 60), 'Temp ≥ 60?');
    b.w(c80, hi, { branch: 'true' }); b.w(c80, c60, { branch: 'false' });
    b.w(c60, mid, { branch: 'true' }); b.w(c60, lo, { branch: 'false' });
    return c80;
  };
  const pressLadder = () => {
    const hi = landGo([setVar('pressure', 12)]);
    const mid = landGo([setVar('pressure', 8)]);
    const lo = landGo([setVar('pressure', 5)]);
    const c10 = b.cond(pcmp('value', '>=', 10), 'Pressure ≥ 10?');
    const c7 = b.cond(pcmp('value', '>=', 7), 'Pressure ≥ 7?');
    b.w(c10, hi, { branch: 'true' }); b.w(c10, c7, { branch: 'false' });
    b.w(c7, mid, { branch: 'true' }); b.w(c7, lo, { branch: 'false' });
    return c10;
  };
  const tempHead = tempLadder();
  const pressHead = pressLadder();
  const timerElse = b.acts([emitEv(go)], 'Stage check');
  b.w(timerElse.tail, 'hub83');

  const leaf = (target: string, actions: FSMAction[]) => { const ch = b.acts(actions, 'Go'); b.w(ch.tail, target); return ch.head; };
  b.w('mixing', leaf('reacting', [setVar('phase', 'reacting')]), { event: 'timerExpired' });
  b.w('reacting', leaf('separating', [setVar('phase', 'separating')]), { event: 'timerExpired' });
  b.w('separating', leaf('done', [incVar('batches'), setVar('phase', 'done')]), { event: 'timerExpired' });
  for (const s of ['idle', 'done', 'trip', 'hub83']) b.w(s, timerElse.head, { event: 'timerExpired' });

  // Start gate.
  const cStart = b.cond(orG(vcmp('phase', '==', 'idle'), vcmp('phase', '==', 'done')), 'Idle or done?');
  b.w('hub83', cStart, { event: 'start83' });
  b.w(cStart, leaf('mixing', [setVar('phase', 'mixing')]), { branch: 'true' });
  b.w(cStart, leaf('hub83', [emitEv(go)]), { branch: 'false' });

  // go83 ladder: trips first, then phase routing.
  const tripCond = orG(vcmp('temp', '>=', 80), vcmp('pressure', '>=', 10));
  type Lf = { guard: GuardExpr; actions: FSMAction[]; target: string };
  const leaves: Lf[] = [
    { guard: andG(tripCond, vcmp('phase', '==', 'mixing')), actions: [setVar('phase', 'trip')], target: 'trip' },
    { guard: andG(tripCond, vcmp('phase', '==', 'reacting')), actions: [setVar('phase', 'trip')], target: 'trip' },
    { guard: andG(tripCond, vcmp('phase', '==', 'separating')), actions: [setVar('phase', 'trip')], target: 'trip' },
    { guard: vcmp('phase', '==', 'trip'), actions: [setVar('phase', 'trip')], target: 'trip' },
    { guard: vcmp('phase', '==', 'mixing'), actions: [setVar('phase', 'mixing')], target: 'mixing' },
    { guard: vcmp('phase', '==', 'reacting'), actions: [setVar('phase', 'reacting')], target: 'reacting' },
    { guard: vcmp('phase', '==', 'separating'), actions: [setVar('phase', 'separating')], target: 'separating' },
    { guard: vcmp('phase', '==', 'done'), actions: [setVar('phase', 'done')], target: 'done' },
  ];
  let prev: string | null = null;
  leaves.forEach((lf) => {
    const ch = b.acts(lf.actions, 'Route');
    b.w(ch.tail, lf.target);
    const c = b.cond(lf.guard, 'Route?');
    if (prev === null) b.w('hub83', c, { event: go }); else b.w(prev, c, { branch: 'false' });
    b.w(c, ch.head, { branch: 'true' });
    prev = c;
  });
  const fb = b.acts([setVar('phase', 'idle')], 'Idle');
  b.w(fb.tail, 'idle');
  b.w(prev!, fb.head, { branch: 'false' });

  for (const s of resting) {
    b.w(s, startChain.head, { event: 'startBatch' });
    b.w(s, resetHead, { event: 'resetPressed' });
    b.w(s, tempHead, { event: 'tempReading' });
    b.w(s, pressHead, { event: 'pressureReading' });
  }
  return b.done();
}

/** L84 — two trucks, one loader; positions index the resting states. */
function ref84(): EditorGraph {
  const b = mk();
  const go = 'go84';
  const posVals = ['idle', 'wait', 'load', 'haul', 'dump', 'broken'] as const;
  const active = (p: string) => p === 'load' || p === 'haul' || p === 'dump';
  const sid = (p1: string, p2: string) => `s-${p1}-${p2}`;
  const timersAll = ['load1', 'haul1', 'dump1', 'load2', 'haul2', 'dump2'];
  b.state('hub84', 'Hub');
  const resting: string[] = ['hub84'];
  for (const b1 of [false, true]) for (const b2 of [false, true]) {
    const id = `parked${b1 ? 1 : 0}${b2 ? 1 : 0}`;
    b.state(id, 'Parked', [...sets(['truck1Lamp', false], ['truck2Lamp', false], ['loaderLamp', false], ['dumpLamp', false], ['alertLamp', b1 || b2]), ...timersAll.map((t) => cancelT(t))]);
    resting.push(id);
  }
  for (const p1 of posVals) for (const p2 of posVals) {
    b.state(sid(p1, p2), 'Fleet', sets(
      ['truck1Lamp', active(p1)], ['truck2Lamp', active(p2)],
      ['loaderLamp', p1 === 'load' || p2 === 'load'],
      ['dumpLamp', p1 === 'dump' || p2 === 'dump'],
      ['alertLamp', p1 === 'broken' || p2 === 'broken'],
    ));
    resting.push(sid(p1, p2));
  }
  b.w('start', sid('idle', 'idle'));

  const land = (actions: FSMAction[]) => { const ch = b.acts([...actions, emitEv(go)], 'Land'); b.w(ch.tail, 'hub84'); return ch.head; };
  const startHead = land([setVar('pos1', 'wait'), setVar('pos2', 'wait')]);
  // Stage timers: advance only if the truck is not broken; start the next timer.
  const stageChain = (truck: 1 | 2, from: string, to: string, nextTimer: string | null, nextDur: number) => {
    const posVar = `pos${truck}`;
    const ok = land(nextTimer ? [setVar(posVar, to), startT(nextTimer, nextDur)] : [setVar(posVar, to)]);
    const dumpOk = land([incVar('dumps'), setVar(posVar, 'wait')]);
    const skip = land([]);
    return { ok: from === 'dump' ? dumpOk : ok, skip };
  };
  const stage = (truck: 1 | 2, name: string, from: string, to: string, nextTimer: string | null, nextDur: number) => {
    const { ok, skip } = stageChain(truck, from, to, nextTimer, nextDur);
    const c = b.cond(pcmp('timer', '==', name), `${name}?`);
    const cB = b.cond(notG(vcmp(`pos${truck}`, '==', 'broken')), 'Not broken?');
    b.w(c, cB, { branch: 'true' });
    b.w(cB, ok, { branch: 'true' }); b.w(cB, skip, { branch: 'false' });
    return c;
  };
  const st1 = stage(1, 'load1', 'load', 'haul', 'haul1', 15);
  const st2 = stage(1, 'haul1', 'haul', 'dump', 'dump1', 5);
  const st3 = stage(1, 'dump1', 'dump', 'wait', null, 0);
  const st4 = stage(2, 'load2', 'load', 'haul', 'haul2', 15);
  const st5 = stage(2, 'haul2', 'haul', 'dump', 'dump2', 5);
  const st6 = stage(2, 'dump2', 'dump', 'wait', null, 0);
  const timerElse = land([]);
  b.w(st1, st2, { branch: 'false' });
  b.w(st2, st3, { branch: 'false' });
  b.w(st3, st4, { branch: 'false' });
  b.w(st4, st5, { branch: 'false' });
  b.w(st5, st6, { branch: 'false' });
  b.w(st6, timerElse, { branch: 'false' });
  // Rewire timer ladder: the payload conds chain (stage() already wired true paths).
  // (false edges were added above sequentially.)

  const bdChain = (truck: 1 | 2) => land([setVar(`pos${truck}`, 'broken'), cancelT(`load${truck}`), cancelT(`haul${truck}`), cancelT(`dump${truck}`)]);
  const bd1 = bdChain(1);
  const bd2 = bdChain(2);
  const cBd = b.cond(pcmp('truck', '==', 't1'), 'Truck 1?');
  b.w(cBd, bd1, { branch: 'true' }); b.w(cBd, bd2, { branch: 'false' });
  const rpChain = (truck: 1 | 2) => {
    const ok = land([setVar(`pos${truck}`, 'wait')]);
    const no = land([]);
    const c = b.cond(vcmp(`pos${truck}`, '==', 'broken'), 'Broken?');
    b.w(c, ok, { branch: 'true' }); b.w(c, no, { branch: 'false' });
    return c;
  };
  const rp1 = rpChain(1);
  const rp2 = rpChain(2);
  const cRp = b.cond(pcmp('truck', '==', 't1'), 'Truck 1?');
  b.w(cRp, rp1, { branch: 'true' }); b.w(cRp, rp2, { branch: 'false' });

  // Hub ladder: quota park first, then per-position dispatch.
  type Lf = { guard: GuardExpr; actions: FSMAction[]; target: string };
  const leaves: Lf[] = [];
  for (const b1 of [false, true]) for (const b2 of [false, true]) {
    leaves.push({
      guard: andG(vcmp('dumps', '>=', 3), b1 ? vcmp('pos1', '==', 'broken') : notG(vcmp('pos1', '==', 'broken')), b2 ? vcmp('pos2', '==', 'broken') : notG(vcmp('pos2', '==', 'broken'))),
      actions: timersAll.map((t) => cancelT(t)),
      target: `parked${b1 ? 1 : 0}${b2 ? 1 : 0}`,
    });
  }
  for (const p1 of posVals) for (const p2 of posVals) {
    let acts: FSMAction[];
    if (p1 === 'wait' && p2 !== 'load') acts = [setVar('pos1', 'load'), startT('load1', 10)];
    else if (p2 === 'wait' && p1 !== 'load') acts = [setVar('pos2', 'load'), startT('load2', 10)];
    else acts = [setVar('pos1', p1)];
    leaves.push({ guard: andG(vcmp('pos1', '==', p1), vcmp('pos2', '==', p2)), actions: acts, target: sid(p1, p2) });
  }
  let prev: string | null = null;
  let firstCond84: string | null = null;
  leaves.forEach((lf) => {
    const ch = b.acts(lf.actions, 'Dispatch');
    b.w(ch.tail, lf.target);
    const c = b.cond(lf.guard, 'Positions?');
    if (firstCond84 === null) firstCond84 = c;
    if (prev === null) b.w('hub84', c, { event: go }); else b.w(prev, c, { branch: 'false' });
    b.w(c, ch.head, { branch: 'true' });
    prev = c;
  });
  const fb = b.acts([setVar('pos1', 'idle'), setVar('pos2', 'idle')], 'Idle');
  b.w(fb.tail, sid('idle', 'idle'));
  b.w(prev!, fb.head, { branch: 'false' });

  for (const s of resting) {
    if (s !== 'hub84') b.w(s, firstCond84!, { event: go });
    b.w(s, startHead, { event: 'startFleet' });
    b.w(s, cBd, { event: 'breakdown' });
    b.w(s, cRp, { event: 'repair' });
    b.w(s, st1, { event: 'timerExpired' });
  }
  return b.done();
}

/** L85 — flag-mask states; lamps are formulas of the flags. */
function ref85(): EditorGraph {
  const b = mk();
  const choose = 'choose85';
  const sid = (o: boolean, c: boolean, p: boolean, f: boolean) => `m${o ? 1 : 0}${c ? 1 : 0}${p ? 1 : 0}${f ? 1 : 0}`;
  b.state('hub85', 'Hub');
  const resting: string[] = ['hub85'];
  for (const o of [false, true]) for (const c of [false, true]) for (const p of [false, true]) for (const f of [false, true]) {
    const entry: FSMAction[] = sets(
      ['critLamp', o],
      ['warnLamp', !o && (c || p)],
      ['okLamp', !o && !c && !p && !f],
      ['commLamp', f],
      ['escalateLamp', f && (o || c || p)],
    );
    if (!f) entry.push(startT('wd', 12));
    b.state(sid(o, c, p, f), 'Monitor', entry);
    resting.push(sid(o, c, p, f));
  }
  b.w('start', sid(false, false, false, false));

  const land = (actions: FSMAction[]) => { const ch = b.acts([...actions, emitEv(choose)], 'Land'); b.w(ch.tail, 'hub85'); return ch.head; };
  const okLadder = (badVar: string) => {
    const bad = land([setVar(badVar, true), setVar('commFault', false)]);
    const good = land([setVar(badVar, false), setVar('commFault', false)]);
    const c = b.cond(pcmp('ok', '==', false), 'Unhealthy?');
    b.w(c, bad, { branch: 'true' }); b.w(c, good, { branch: 'false' });
    return c;
  };
  const ladO = okLadder('o2Bad');
  const ladC = okLadder('co2Bad');
  const ladP = okLadder('pwrBad');
  const cCo2 = b.cond(pcmp('device', '==', 'co2'), 'CO2?');
  const cO2 = b.cond(pcmp('device', '==', 'o2'), 'O2?');
  b.w(cO2, ladO, { branch: 'true' }); b.w(cO2, cCo2, { branch: 'false' });
  b.w(cCo2, ladC, { branch: 'true' }); b.w(cCo2, ladP, { branch: 'false' });
  const wdHead = land([setVar('commFault', true)]);

  let prev: string | null = null;
  for (const o of [false, true]) for (const c of [false, true]) for (const p of [false, true]) for (const f of [false, true]) {
    const cond = b.cond(andG(
      vcmp('o2Bad', '==', o), vcmp('co2Bad', '==', c), vcmp('pwrBad', '==', p), vcmp('commFault', '==', f),
    ), 'Flags?');
    if (prev === null) b.w('hub85', cond, { event: choose }); else b.w(prev, cond, { branch: 'false' });
    b.w(cond, sid(o, c, p, f), { branch: 'true' });
    prev = cond;
  }
  const fb = b.acts([setVar('o2Bad', false)], 'Fallback');
  b.w(fb.tail, sid(false, false, false, false));
  b.w(prev!, fb.head, { branch: 'false' });

  for (const s of resting) {
    b.w(s, cO2, { event: 'report' });
    b.w(s, wdHead, { event: 'timerExpired' });
  }
  return b.done();
}


/** L86 — crane configuration states; dispatch leaves start move timers. */
function ref86(): EditorGraph {
  const b = mk();
  const go = 'go86';
  const sid = (b1: number, b2: number, full: number, fany: number) => `s${b1}${b2}${full}${fany}`;
  b.state('hub86', 'Hub');
  const resting: string[] = ['hub86'];
  for (const b1 of [0, 1]) for (const b2 of [0, 1]) for (const full of [0, 1]) for (const fany of [0, 1]) {
    b.state(sid(b1, b2, full, fany), 'Terminal', sets(
      ['crane1Lamp', b1 === 1], ['crane2Lamp', b2 === 1], ['yardFullLamp', full === 1], ['faultLamp', fany === 1],
    ));
    resting.push(sid(b1, b2, full, fany));
  }
  b.w('start', sid(0, 0, 0, 0));

  const land = (actions: FSMAction[]) => { const ch = b.acts([...actions, emitEv(go)], 'Land'); b.w(ch.tail, 'hub86'); return ch.head; };
  const arrHead = land([incVar('queue')]);
  const shipHead = land([decVar('yard')]);
  const faultLadder = () => {
    const mk = (n: 1 | 2) => {
      const carrying = land([setVar(`fault${n}`, true), setVar(`busy${n}`, false), incVar('queue'), cancelT(`move${n}`)]);
      const idle = land([setVar(`fault${n}`, true)]);
      const c = b.cond(vcmp(`busy${n}`, '==', true), `Crane ${n} carrying?`);
      b.w(c, carrying, { branch: 'true' }); b.w(c, idle, { branch: 'false' });
      return c;
    };
    const c1 = b.cond(pcmp('crane', '==', 'crane1'), 'Crane 1?');
    b.w(c1, mk(1), { branch: 'true' }); b.w(c1, mk(2), { branch: 'false' });
    return c1;
  };
  const fixedLadder = () => {
    const c1 = b.cond(pcmp('crane', '==', 'crane1'), 'Crane 1?');
    b.w(c1, land([setVar('fault1', false)]), { branch: 'true' });
    b.w(c1, land([setVar('fault2', false)]), { branch: 'false' });
    return c1;
  };
  const timerLadder = () => {
    const mk = (n: 1 | 2) => {
      const done = land([incVar('moved'), incVar('yard'), setVar(`busy${n}`, false)]);
      const skip = land([]);
      const c = b.cond(vcmp(`busy${n}`, '==', true), `Crane ${n} busy?`);
      b.w(c, done, { branch: 'true' }); b.w(c, skip, { branch: 'false' });
      return c;
    };
    const c1 = b.cond(pcmp('timer', '==', 'move1'), 'Move 1?');
    b.w(c1, mk(1), { branch: 'true' }); b.w(c1, mk(2), { branch: 'false' });
    return c1;
  };
  const faultHead = faultLadder();
  const fixedHead = fixedLadder();
  const timerHead = timerLadder();

  type Lf = { guard: GuardExpr; actions: FSMAction[]; target: string };
  const leaves: Lf[] = [];
  const yardFree = vcmp('yard', '<=', 2);
  const hasQueue = vcmp('queue', '>=', 1);
  for (const b2 of [0, 1]) for (const f2 of [0, 1]) {
    leaves.push({
      guard: andG(vcmp('busy1', '==', false), vcmp('fault1', '==', false), hasQueue, yardFree, vcmp('busy2', '==', b2 === 1), vcmp('fault2', '==', f2 === 1)),
      actions: [decVar('queue'), setVar('busy1', true), startT('move1', 12)],
      target: sid(1, b2, 0, f2),
    });
  }
  for (const b1 of [0, 1]) for (const f1 of [0, 1]) {
    leaves.push({
      guard: andG(vcmp('busy2', '==', false), vcmp('fault2', '==', false), hasQueue, yardFree, vcmp('busy1', '==', b1 === 1), vcmp('fault1', '==', f1 === 1)),
      actions: [decVar('queue'), setVar('busy2', true), startT('move2', 12)],
      target: sid(b1, 1, 0, f1),
    });
  }
  for (const b1 of [0, 1]) for (const b2 of [0, 1]) for (const full of [0, 1]) for (const fany of [0, 1]) {
    leaves.push({
      guard: andG(
        vcmp('busy1', '==', b1 === 1), vcmp('busy2', '==', b2 === 1),
        full === 1 ? vcmp('yard', '==', 3) : vcmp('yard', '<=', 2),
        fany === 1 ? orG(vcmp('fault1', '==', true), vcmp('fault2', '==', true)) : andG(vcmp('fault1', '==', false), vcmp('fault2', '==', false)),
      ),
      actions: [setVar('busy1', b1 === 1)],
      target: sid(b1, b2, full, fany),
    });
  }
  let prev: string | null = null;
  let firstCond: string | null = null;
  leaves.forEach((lf) => {
    const ch = b.acts(lf.actions, 'Dispatch');
    b.w(ch.tail, lf.target);
    const c = b.cond(lf.guard, 'Terminal?');
    if (firstCond === null) firstCond = c;
    if (prev === null) b.w('hub86', c, { event: go }); else b.w(prev, c, { branch: 'false' });
    b.w(c, ch.head, { branch: 'true' });
    prev = c;
  });
  const fb = b.acts([setVar('busy1', false)], 'Fallback');
  b.w(fb.tail, sid(0, 0, 0, 0));
  b.w(prev!, fb.head, { branch: 'false' });

  for (const s of resting) {
    if (s !== 'hub86') b.w(s, firstCond!, { event: go });
    b.w(s, arrHead, { event: 'containerArrives' });
    b.w(s, shipHead, { event: 'shipCollected' });
    b.w(s, faultHead, { event: 'craneFault' });
    b.w(s, fixedHead, { event: 'craneFixed' });
    b.w(s, timerHead, { event: 'timerExpired' });
  }
  return b.done();
}

/** L87 — phase-variable power management with dwell anti-flap. */
function ref87(): EditorGraph {
  const b = mk();
  const go = 'go87';
  const entry = (a: boolean, bb: boolean, xfer: boolean, black: boolean): FSMAction[] =>
    sets(['srcALamp', a], ['srcBLamp', bb], ['transferLamp', xfer], ['blackoutLamp', black]);
  b.state('hub87', 'Hub');
  b.state('onA', 'On source A', entry(true, false, false, false));
  b.state('detect', 'Detecting failure', entry(false, false, false, false));
  b.state('xferAB', 'Transferring to B', entry(false, false, true, false));
  b.state('xferBA', 'Transferring to A', entry(false, false, true, false));
  b.state('onB', 'On source B', entry(false, true, false, false));
  b.state('dwell', 'Dwelling on B', [...entry(false, true, false, false), startT('dwell', 20)]);
  b.state('syncBack', 'Resynchronizing', entry(false, false, true, true));
  b.state('blackout', 'Blackout', entry(false, false, false, true));
  const resting = ['onA', 'detect', 'xferAB', 'xferBA', 'onB', 'dwell', 'syncBack', 'blackout', 'hub87'];
  b.w('start', 'onA');

  const land = (actions: FSMAction[]) => { const ch = b.acts([...actions, emitEv(go)], 'Land'); b.w(ch.tail, 'hub87'); return ch.head; };
  const failAHead = land([setVar('aOk', false), setOut('faultLamp', true)]);
  const repAHead = land([setVar('aOk', true), setOut('faultLamp', false)]);
  const failBHead = land([setVar('bOk', false)]);
  const repBHead = land([setVar('bOk', true)]);
  const timerElse = b.acts([emitEv(go)], 'Re-route');
  b.w(timerElse.tail, 'hub87');

  const leaf = (target: string, actions: FSMAction[]) => { const ch = b.acts(actions, 'Go'); b.w(ch.tail, target); return ch.head; };
  b.w('detect', leaf('xferAB', [setVar('phase', 'xferAB'), startT('xfer', 6)]), { event: 'timerExpired' });
  b.w('xferAB', leaf('dwell', [setVar('phase', 'dwell'), startT('dwell', 20)]), { event: 'timerExpired' });
  b.w('xferBA', leaf('onA', [setVar('phase', 'onA')]), { event: 'timerExpired' });
  b.w('syncBack', leaf('onA', [setVar('phase', 'onA')]), { event: 'timerExpired' });
  for (const s of ['onA', 'onB', 'dwell', 'blackout', 'hub87']) b.w(s, timerElse.head, { event: 'timerExpired' });

  type Lf = { guard: GuardExpr; actions: FSMAction[]; target: string };
  const ph = (p: string) => vcmp('phase', '==', p);
  const leaves: Lf[] = [
    { guard: andG(ph('onA'), vcmp('aOk', '==', false)), actions: [setVar('phase', 'detect'), startT('detect', 5)], target: 'detect' },
    { guard: andG(ph('detect'), vcmp('aOk', '==', true)), actions: [setVar('phase', 'onA'), cancelT('detect')], target: 'onA' },
    { guard: andG(ph('detect'), vcmp('bOk', '==', false)), actions: [setVar('phase', 'blackout'), cancelT('detect')], target: 'blackout' },
    { guard: andG(ph('dwell'), vcmp('bOk', '==', false), vcmp('aOk', '==', true)), actions: [setVar('phase', 'xferBA'), startT('xfer', 6), cancelT('dwell')], target: 'xferBA' },
    { guard: andG(ph('dwell'), vcmp('bOk', '==', false), vcmp('aOk', '==', false)), actions: [setVar('phase', 'blackout'), cancelT('dwell')], target: 'blackout' },
    { guard: andG(ph('dwell'), vcmp('aOk', '==', true)), actions: [setVar('phase', 'xferBA'), startT('xfer', 6), cancelT('dwell')], target: 'xferBA' },
    { guard: andG(ph('dwell'), vcmp('aOk', '==', false)), actions: [setVar('phase', 'onB')], target: 'onB' },
    { guard: andG(ph('onB'), vcmp('aOk', '==', true)), actions: [setVar('phase', 'xferBA'), startT('xfer', 6), cancelT('dwell')], target: 'xferBA' },
    { guard: andG(ph('onB'), vcmp('bOk', '==', false), vcmp('aOk', '==', false)), actions: [setVar('phase', 'blackout')], target: 'blackout' },
    { guard: andG(ph('blackout'), vcmp('aOk', '==', true)), actions: [setVar('phase', 'syncBack'), startT('sync', 2)], target: 'syncBack' },
    { guard: andG(ph('blackout'), vcmp('bOk', '==', true), vcmp('aOk', '==', false)), actions: [setVar('phase', 'xferAB'), startT('xfer', 6)], target: 'xferAB' },
  ];
  for (const p of ['onA', 'detect', 'xferAB', 'onB', 'dwell', 'xferBA', 'syncBack', 'blackout']) {
    leaves.push({ guard: ph(p), actions: [setVar('phase', p)], target: p });
  }
  let prev: string | null = null;
  let firstCond: string | null = null;
  leaves.forEach((lf) => {
    const ch = b.acts(lf.actions, 'Route');
    b.w(ch.tail, lf.target);
    const c = b.cond(lf.guard, 'Power?');
    if (firstCond === null) firstCond = c;
    if (prev === null) b.w('hub87', c, { event: go }); else b.w(prev, c, { branch: 'false' });
    b.w(c, ch.head, { branch: 'true' });
    prev = c;
  });
  const fb = b.acts([setVar('phase', 'onA')], 'Fallback');
  b.w(fb.tail, 'onA');
  b.w(prev!, fb.head, { branch: 'false' });

  for (const s of resting) {
    if (s !== 'hub87') b.w(s, firstCond!, { event: go });
    b.w(s, failAHead, { event: 'srcAFailed' });
    b.w(s, repAHead, { event: 'srcARepaired' });
    b.w(s, failBHead, { event: 'srcBFailed' });
    b.w(s, repBHead, { event: 'srcBRepaired' });
  }
  return b.done();
}

/** L88 — done/fault masks index the resting states. */
function ref88(): EditorGraph {
  const b = mk();
  const go = 'go88';
  const bits = (a: boolean, c: boolean, d: boolean) => `${a ? 1 : 0}${c ? 1 : 0}${d ? 1 : 0}`;
  const maskId = (dm: string, fm: string) => `s${dm}-${fm}`;
  const cellDone = (dm: string, i: number) => dm[i] === '1';
  const cellFault = (fm: string, i: number) => fm[i] === '1';
  b.state('hub88', 'Hub');
  b.state('sync88', 'Shipping set', [...sets(['cell1Lamp', false], ['cell2Lamp', false], ['cell3Lamp', false], ['readyLamp', true], ['alertLamp', false]), startT('ship', 3)]);
  b.state('parked88', 'Parked', sets(['cell1Lamp', false], ['cell2Lamp', false], ['cell3Lamp', false], ['readyLamp', false], ['alertLamp', false]));
  const resting: string[] = ['hub88', 'sync88', 'parked88'];
  for (let n = 0; n < 8; n += 1) for (let m = 0; m < 8; m += 1) {
    const dm = bits(!!(n & 4), !!(n & 2), !!(n & 1));
    const fm = bits(!!(m & 4), !!(m & 2), !!(m & 1));
    b.state(maskId(dm, fm), 'Cells', sets(
      ['cell1Lamp', !cellDone(dm, 0) && !cellFault(fm, 0)],
      ['cell2Lamp', !cellDone(dm, 1) && !cellFault(fm, 1)],
      ['cell3Lamp', !cellDone(dm, 2) && !cellFault(fm, 2)],
      ['readyLamp', false],
      ['alertLamp', fm !== '000'],
    ));
    resting.push(maskId(dm, fm));
  }
  b.w('start', maskId('000', '000'));

  const land = (actions: FSMAction[]) => { const ch = b.acts([...actions, emitEv(go)], 'Land'); b.w(ch.tail, 'hub88'); return ch.head; };
  const startHead = land([
    setVar('shipped', 0), setVar('done1', false), setVar('done2', false), setVar('done3', false),
    setVar('fault1', false), setVar('fault2', false), setVar('fault3', false),
    startT('c1', 12), startT('c2', 18), startT('c3', 24),
  ]);
  const cellLadder = (kind: 'fault' | 'repair') => {
    const cells: [string, string, number][] = [['c1', 'done1', 12], ['c2', 'done2', 18], ['c3', 'done3', 24]];
    let head: string | null = null;
    let prevC: string | null = null;
    cells.forEach(([name], idx) => {
      const i = idx + 1;
      const ch = kind === 'fault'
        ? land([setVar(`fault${i}`, true), cancelT(name)])
        : land([setVar(`fault${i}`, false), startT(name, [12, 18, 24][idx])]);
      const c = b.cond(pcmp('cell', '==', name), `Cell ${name}?`);
      b.w(c, ch, { branch: 'true' });
      if (prevC) b.w(prevC, c, { branch: 'false' });
      prevC = c;
      head ??= c;
    });
    const fb = kind === 'fault' ? land([setVar('fault1', true), cancelT('c1')]) : land([setVar('fault1', false), startT('c1', 12)]);
    b.w(prevC!, fb, { branch: 'false' });
    return head!;
  };
  const faultHead = cellLadder('fault');
  const repairHead = cellLadder('repair');
  const timerLadder = () => {
    const cells: [string, number][] = [['c1', 1], ['c2', 2], ['c3', 3]];
    let head: string | null = null;
    let prevC: string | null = null;
    for (const [name, i] of cells) {
      const done = land([setVar(`done${i}`, true)]);
      const skip = land([]);
      const cGuard = b.cond(andG(vcmp(`fault${i}`, '==', false), vcmp(`done${i}`, '==', false)), `Cell ${i} healthy?`);
      b.w(cGuard, done, { branch: 'true' }); b.w(cGuard, skip, { branch: 'false' });
      const c = b.cond(pcmp('timer', '==', name), `Timer ${name}?`);
      b.w(c, cGuard, { branch: 'true' });
      if (prevC) b.w(prevC, c, { branch: 'false' });
      prevC = c;
      head ??= c;
    }
    const fb = land([]);
    b.w(prevC!, fb, { branch: 'false' });
    return head!;
  };
  const timerHead = timerLadder();

  type Lf = { guard: GuardExpr; actions: FSMAction[]; target: string };
  const leaves: Lf[] = [];
  leaves.push({
    guard: vcmp('shipped', '>=', 2),
    actions: [cancelT('c1'), cancelT('c2'), cancelT('c3'), cancelT('ship')],
    target: 'parked88',
  });
  leaves.push({
    guard: andG(vcmp('done1', '==', true), vcmp('done2', '==', true), vcmp('done3', '==', true), vcmp('fault1', '==', false), vcmp('fault2', '==', false), vcmp('fault3', '==', false)),
    actions: [incVar('shipped'), setVar('done1', false), setVar('done2', false), setVar('done3', false), cancelT('c1'), cancelT('c2'), cancelT('c3')],
    target: 'sync88',
  });
  leaves.push({
    guard: andG(vcmp('done1', '==', false), vcmp('done2', '==', false), vcmp('done3', '==', false), vcmp('fault1', '==', false), vcmp('fault2', '==', false), vcmp('fault3', '==', false)),
    actions: [startT('c1', 12), startT('c2', 18), startT('c3', 24)],
    target: maskId('000', '000'),
  });
  for (let n = 0; n < 8; n += 1) for (let m = 0; m < 8; m += 1) {
    const dm = bits(!!(n & 4), !!(n & 2), !!(n & 1));
    const fm = bits(!!(m & 4), !!(m & 2), !!(m & 1));
    if (dm === '000' && fm === '000') continue;
    const guard = andG(
      vcmp('done1', '==', cellDone(dm, 0)), vcmp('done2', '==', cellDone(dm, 1)), vcmp('done3', '==', cellDone(dm, 2)),
      vcmp('fault1', '==', cellFault(fm, 0)), vcmp('fault2', '==', cellFault(fm, 1)), vcmp('fault3', '==', cellFault(fm, 2)),
    );
    leaves.push({ guard, actions: [setVar('done1', cellDone(dm, 0))], target: maskId(dm, fm) });
  }
  let prev: string | null = null;
  let firstCond: string | null = null;
  leaves.forEach((lf) => {
    const ch = b.acts(lf.actions, 'Route');
    b.w(ch.tail, lf.target);
    const c = b.cond(lf.guard, 'Cells?');
    if (firstCond === null) firstCond = c;
    if (prev === null) b.w('hub88', c, { event: go }); else b.w(prev, c, { branch: 'false' });
    b.w(c, ch.head, { branch: 'true' });
    prev = c;
  });
  const fb = b.acts([setVar('done1', false)], 'Fallback');
  b.w(fb.tail, maskId('000', '000'));
  b.w(prev!, fb.head, { branch: 'false' });

  for (const s of resting) {
    if (s !== 'hub88') b.w(s, firstCond!, { event: go });
    b.w(s, startHead, { event: 'startLine' });
    b.w(s, faultHead, { event: 'cellFault' });
    b.w(s, repairHead, { event: 'cellRepair' });
    b.w(s, timerHead, { event: 'timerExpired' });
  }
  return b.done();
}

/** L89 — crew slots with most-severe pending and sev3 preemption. */
function ref89(): EditorGraph {
  const b = mk();
  const go = 'go89';
  type Combo = { s1: number; s2: number; p: number; e: boolean };
  const cid = (c: Combo) => `k${c.s1}${c.s2}${c.p}${c.e ? 1 : 0}`;
  const combos: Combo[] = [];
  for (let s1 = 0; s1 <= 3; s1 += 1) for (let s2 = 0; s2 <= 3; s2 += 1) for (let p = 0; p <= 3; p += 1) {
    if (p > 0 && (s1 === 0 || s2 === 0)) continue;
    for (const e of [false, true]) combos.push({ s1, s2, p, e });
  }
  b.state('hub89', 'Hub');
  const resting: string[] = ['hub89'];
  for (const c of combos) {
    b.state(cid(c), 'Crews', sets(
      ['crew1Lamp', c.s1 > 0], ['crew2Lamp', c.s2 > 0],
      ['critLamp', c.s1 === 3 || c.s2 === 3],
      ['alertLamp', c.s1 > 0 || c.s2 > 0 || c.p > 0],
      ['escalateLamp', c.e],
    ));
    resting.push(cid(c));
  }
  b.w('start', cid({ s1: 0, s2: 0, p: 0, e: false }));

  const land = (actions: FSMAction[]) => { const ch = b.acts([...actions, emitEv(go)], 'Land'); b.w(ch.tail, 'hub89'); return ch.head; };
  const incidentChain = (sev: number) => {
    const take1 = land([setVar('slot1', sev), startT('esc', 30)]);
    const take2 = land([setVar('slot2', sev), startT('esc', 30)]);
    const pend = land([setVar('pendSev', sev)]);
    const skip = land([]);
    const cPend = b.cond(vcmp('pendSev', '<', sev), 'More severe?');
    b.w(cPend, pend, { branch: 'true' }); b.w(cPend, skip, { branch: 'false' });
    const c2 = b.cond(vcmp('slot2', '==', 0), 'Crew 2 free?');
    b.w(c2, take2, { branch: 'true' }); b.w(c2, cPend, { branch: 'false' });
    const c1 = b.cond(vcmp('slot1', '==', 0), 'Crew 1 free?');
    b.w(c1, take1, { branch: 'true' }); b.w(c1, c2, { branch: 'false' });
    return c1;
  };
  const chain1 = incidentChain(1);
  const chain2 = incidentChain(2);
  const chain3 = incidentChain(3);
  const cSev1 = b.cond(pcmp('sev', '==', 'sev1'), 'Sev 1?');
  const cSev2 = b.cond(pcmp('sev', '==', 'sev2'), 'Sev 2?');
  b.w(cSev1, chain1, { branch: 'true' }); b.w(cSev1, cSev2, { branch: 'false' });
  b.w(cSev2, chain2, { branch: 'true' }); b.w(cSev2, chain3, { branch: 'false' });

  const resHead = (() => {
    const c1c = land([setVar('slot1', 0), setVar('escalated', false), cancelT('esc')]);
    const c2c = land([setVar('slot2', 0), setVar('escalated', false), cancelT('esc')]);
    const c = b.cond(pcmp('crew', '==', 'c1'), 'Crew 1?');
    b.w(c, c1c, { branch: 'true' }); b.w(c, c2c, { branch: 'false' });
    return c;
  })();
  const timerHead = land([setVar('escalated', true)]);

  // Dispatch step computed per landed combo.
  const dispatch = (c: Combo): { actions: FSMAction[]; target: Combo } => {
    let { s1, s2, p } = c;
    const e = c.e;
    const acts: FSMAction[] = [];
    if (p > 0 && s1 === 0) { acts.push(setVar('slot1', p), setVar('pendSev', 0), startT('esc', 30)); s1 = p; p = 0; }
    else if (p > 0 && s2 === 0) { acts.push(setVar('slot2', p), setVar('pendSev', 0), startT('esc', 30)); s2 = p; p = 0; }
    if (p === 3 && s1 > 0 && s2 > 0) {
      const victim1 = s1 <= s2;
      const vsev = victim1 ? s1 : s2;
      if (vsev < 3) {
        acts.push(incVar('preemptions'), setVar(victim1 ? 'slot1' : 'slot2', 3), setVar('pendSev', vsev), startT('esc', 30));
        if (victim1) s1 = 3; else s2 = 3;
        p = vsev;
      }
    }
    if (acts.length === 0) acts.push(setVar('slot1', s1));
    return { actions: acts, target: { s1, s2, p, e } };
  };
  let prev: string | null = null;
  let firstCond: string | null = null;
  for (const c of combos) {
    const d = dispatch(c);
    const ch = b.acts(d.actions, 'Dispatch');
    b.w(ch.tail, cid(d.target));
    const cond = b.cond(andG(vcmp('slot1', '==', c.s1), vcmp('slot2', '==', c.s2), vcmp('pendSev', '==', c.p), vcmp('escalated', '==', c.e)), 'Crews?');
    if (firstCond === null) firstCond = cond;
    if (prev === null) b.w('hub89', cond, { event: go }); else b.w(prev, cond, { branch: 'false' });
    b.w(cond, ch.head, { branch: 'true' });
    prev = cond;
  }
  const fb = b.acts([setVar('slot1', 0), setVar('slot2', 0), setVar('pendSev', 0), setVar('escalated', false)], 'Stand down');
  b.w(fb.tail, cid({ s1: 0, s2: 0, p: 0, e: false }));
  b.w(prev!, fb.head, { branch: 'false' });

  for (const s of resting) {
    if (s !== 'hub89') b.w(s, firstCond!, { event: go });
    b.w(s, cSev1, { event: 'incident' });
    b.w(s, resHead, { event: 'resolved' });
    b.w(s, timerHead, { event: 'timerExpired' });
  }
  return b.done();
}

/** L90 — epoch-checked leader commands with partition-tolerant local mode. */
function ref90(): EditorGraph {
  const b = mk();
  const go = 'go90';
  const sid = (mode: string, part: boolean, phase: string, stale: boolean) => `s-${mode}-${part ? 1 : 0}-${phase}-${stale ? 1 : 0}`;
  b.state('hub90', 'Hub');
  const resting: string[] = ['hub90'];
  for (const mode of ['hold', 'run']) for (const part of [false, true]) for (const phase of ['normal', 'syncing']) for (const stale of [false, true]) {
    b.state(sid(mode, part, phase, stale), 'Controller', sets(
      ['runLamp', mode === 'run'], ['holdLamp', mode === 'hold'],
      ['localLamp', part], ['staleLamp', stale],
      ['syncLamp', !part && phase === 'normal'],
    ));
    resting.push(sid(mode, part, phase, stale));
  }
  b.w('start', sid('hold', false, 'normal', false));

  const land = (event: string, actions: FSMAction[]) => { const ch = b.acts([...actions, emitEv(event)], 'Land'); b.w(ch.tail, 'hub90'); return ch.head; };
  const leaderLadder = () => {
    let head: string | null = null;
    let prevC: string | null = null;
    for (const n of [1, 2, 3]) {
      const runC = land('cmd90', [setVar('cmdEpoch', n), setVar('cmdMode', 'run')]);
      const holdC = land('cmd90', [setVar('cmdEpoch', n), setVar('cmdMode', 'hold')]);
      const cM = b.cond(pcmp('mode', '==', 'run'), 'Run?');
      b.w(cM, runC, { branch: 'true' }); b.w(cM, holdC, { branch: 'false' });
      const cE = b.cond(pcmp('epoch', '==', n), `Epoch ${n}?`);
      b.w(cE, cM, { branch: 'true' });
      if (prevC) b.w(prevC, cE, { branch: 'false' });
      prevC = cE;
      head ??= cE;
    }
    const fb = land('cmd90', [setVar('cmdEpoch', 9), setVar('cmdMode', 'hold')]);
    b.w(prevC!, fb, { branch: 'false' });
    return head!;
  };
  const leaderHead = leaderLadder();
  const localHead = (() => {
    const runC = land('local90', [setVar('cmdMode', 'run')]);
    const holdC = land('local90', [setVar('cmdMode', 'hold')]);
    const c = b.cond(pcmp('mode', '==', 'run'), 'Run?');
    b.w(c, runC, { branch: 'true' }); b.w(c, holdC, { branch: 'false' });
    return c;
  })();
  const lostHead = land(go, [setVar('partitioned', true), setVar('synced', false)]);
  const healedHead = land(go, [setVar('partitioned', false)]);
  const timerHead = land(go, [incVar('epoch'), setVar('synced', true), setVar('phase', 'normal')]);

  type Lf = { guard: GuardExpr; actions: FSMAction[]; target: string };
  const ladder = (event: string, leaves: Lf[], fbTarget: string, fbActs: FSMAction[]) => {
    let prev: string | null = null;
    let first: string | null = null;
    leaves.forEach((lf) => {
      const ch = b.acts(lf.actions, 'Route');
      b.w(ch.tail, lf.target);
      const c = b.cond(lf.guard, 'Route?');
      if (first === null) first = c;
      if (prev === null) b.w('hub90', c, { event }); else b.w(prev, c, { branch: 'false' });
      b.w(c, ch.head, { branch: 'true' });
      prev = c;
    });
    const fb = b.acts(fbActs, 'Fallback');
    b.w(fb.tail, fbTarget);
    b.w(prev!, fb.head, { branch: 'false' });
    return first!;
  };

  // go90: resync trigger first, then plain routing.
  const goLeaves: Lf[] = [];
  for (const mode of ['hold', 'run']) for (const stale of [false, true]) {
    goLeaves.push({
      guard: andG(vcmp('partitioned', '==', false), vcmp('synced', '==', false), vcmp('phase', '==', 'normal'), vcmp('mode', '==', mode), vcmp('staleFlag', '==', stale)),
      actions: [setVar('phase', 'syncing'), startT('sync', 5)],
      target: sid(mode, false, 'syncing', stale),
    });
  }
  for (const mode of ['hold', 'run']) for (const part of [false, true]) for (const phase of ['normal', 'syncing']) for (const stale of [false, true]) {
    goLeaves.push({
      guard: andG(vcmp('mode', '==', mode), vcmp('partitioned', '==', part), vcmp('phase', '==', phase), vcmp('staleFlag', '==', stale)),
      actions: [setVar('mode', mode)],
      target: sid(mode, part, phase, stale),
    });
  }
  const firstGo = ladder(go, goLeaves, sid('hold', false, 'normal', false), [setVar('mode', 'hold')]);

  // cmd90: enumerated accepts, then catch-all rejects.
  const cmdLeaves: Lf[] = [];
  for (const m of ['run', 'hold']) for (const n of [1, 2, 3]) for (const e of [1, 2, 3, 4]) {
    if (e > n) continue;
    cmdLeaves.push({
      guard: andG(vcmp('cmdMode', '==', m), vcmp('cmdEpoch', '==', n), vcmp('epoch', '==', e), vcmp('partitioned', '==', false), vcmp('phase', '==', 'normal')),
      actions: [setVar('mode', m), setVar('epoch', n), setVar('staleFlag', false)],
      target: sid(m, false, 'normal', false),
    });
  }
  for (const mode of ['hold', 'run']) for (const part of [false, true]) for (const phase of ['normal', 'syncing']) {
    cmdLeaves.push({
      guard: andG(vcmp('mode', '==', mode), vcmp('partitioned', '==', part), vcmp('phase', '==', phase)),
      actions: [incVar('rejected'), setVar('staleFlag', true)],
      target: sid(mode, part, phase, true),
    });
  }
  const firstCmd = ladder('cmd90', cmdLeaves, sid('hold', false, 'normal', false), [setVar('staleFlag', false)]);

  // local90: local commands always land.
  const localLeaves: Lf[] = [];
  for (const m of ['run', 'hold']) for (const part of [false, true]) for (const phase of ['normal', 'syncing']) for (const mode of ['hold', 'run']) {
    localLeaves.push({
      guard: andG(vcmp('cmdMode', '==', m), vcmp('partitioned', '==', part), vcmp('phase', '==', phase), vcmp('mode', '==', mode)),
      actions: [setVar('mode', m), setVar('staleFlag', false)],
      target: sid(m, part, phase, false),
    });
  }
  const firstLocal = ladder('local90', localLeaves, sid('hold', false, 'normal', false), [setVar('mode', 'hold')]);

  for (const s of resting) {
    if (s !== 'hub90') {
      b.w(s, firstGo, { event: go });
      b.w(s, firstCmd, { event: 'cmd90' });
      b.w(s, firstLocal, { event: 'local90' });
    }
    b.w(s, leaderHead, { event: 'leaderCmd' });
    b.w(s, localHead, { event: 'localCmd' });
    b.w(s, lostHead, { event: 'partitionLost' });
    b.w(s, healedHead, { event: 'partitionHealed' });
    b.w(s, timerHead, { event: 'timerExpired' });
  }
  return b.done();
}

function referenceSolution(levelId: number): EditorGraph {
  switch (levelId) {
    case 81: return ref81();
    case 82: return ref82();
    case 83: return ref83();
    case 84: return ref84();
    case 85: return ref85();
    case 86: return ref86();
    case 87: return ref87();
    case 88: return ref88();
    case 89: return ref89();
    case 90: return ref90();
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

describe('Certification 09 solvability', () => {
  for (let id = 81; id <= 90; id += 1) {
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

/* ------------------------------------------------------------------ alt81 */
/** Alternate L81 topology: no hub — timer expiries route directly from the
 *  producing/waiting states. With `broken`, the wait states also light the
 *  sync lamp (the unsafe variant used by the negative test). */
function alt81Machine(broken: boolean): EditorGraph {
  const b = mk();
  b.state('idle', 'Idle', [...sets(['machineALamp', false], ['machineBLamp', false], ['syncLamp', false]), cancelT('cycleA'), cancelT('cycleB'), cancelT('transfer')]);
  b.state('producing', 'Producing', [...sets(['machineALamp', true], ['machineBLamp', true], ['syncLamp', false]), startT('cycleA', 15), startT('cycleB', 25)]);
  b.state('waitA', 'A ready, B cycling', sets(['machineALamp', false], ['machineBLamp', true], ['syncLamp', broken]));
  b.state('waitB', 'B ready, A cycling', sets(['machineALamp', true], ['machineBLamp', false], ['syncLamp', broken]));
  b.state('handoff', 'Handoff', [...sets(['machineALamp', false], ['machineBLamp', false], ['syncLamp', true]), startT('transfer', 5)]);
  const resting = ['idle', 'producing', 'waitA', 'waitB', 'handoff'];
  b.w('start', 'idle');

  const leaf = (target: string, actions: FSMAction[]) => { const ch = b.acts(actions, 'Go'); b.w(ch.tail, target); return ch.head; };
  const startLeaf = leaf('producing', [setVar('running', true), setVar('readyA', false), setVar('readyB', false)]);
  const resetLeaf = leaf('idle', [setVar('running', false), setVar('readyA', false), setVar('readyB', false)]);
  for (const s of resting) {
    b.w(s, startLeaf, { event: 'startLine' });
    b.w(s, resetLeaf, { event: 'resetPressed' });
  }
  // producing ladder: cycleA -> waitA; cycleB -> cond readyA -> handoff/waitB.
  const prodBHand = leaf('handoff', [setVar('readyB', true)]);
  const prodBWait = leaf('waitB', [setVar('readyB', true)]);
  const prodAWait = leaf('waitA', [setVar('readyA', true)]);
  const prodIgnore = leaf('producing', [setVar('running', true)]);
  const cReadyA = b.cond(vcmp('readyA', '==', true), 'A ready?');
  b.w(cReadyA, prodBHand, { branch: 'true' }); b.w(cReadyA, prodBWait, { branch: 'false' });
  const pCtB = b.cond(pcmp('timer', '==', 'cycleB'), 'Cycle B?');
  b.w(pCtB, cReadyA, { branch: 'true' }); b.w(pCtB, prodIgnore, { branch: 'false' });
  const pCtA = b.cond(pcmp('timer', '==', 'cycleA'), 'Cycle A?');
  b.w(pCtA, prodAWait, { branch: 'true' }); b.w(pCtA, pCtB, { branch: 'false' });
  b.w('producing', pCtA, { event: 'timerExpired' });
  // waitA ladder: cycleB -> handoff; anything else -> stay.
  const wACtB = b.cond(pcmp('timer', '==', 'cycleB'), 'Cycle B?');
  b.w(wACtB, leaf('handoff', [setVar('readyB', true)]), { branch: 'true' });
  b.w(wACtB, leaf('waitA', [setVar('readyA', true)]), { branch: 'false' });
  b.w('waitA', wACtB, { event: 'timerExpired' });
  // waitB ladder: cycleA -> handoff; anything else -> stay.
  const wBCtA = b.cond(pcmp('timer', '==', 'cycleA'), 'Cycle A?');
  b.w(wBCtA, leaf('handoff', [setVar('readyA', true)]), { branch: 'true' });
  b.w(wBCtA, leaf('waitB', [setVar('readyB', true)]), { branch: 'false' });
  b.w('waitB', wBCtA, { event: 'timerExpired' });
  // handoff ladder: transfer -> quota park or produce again.
  const parkLeaf = leaf('idle', [incVar('transfers'), setVar('running', false), setVar('readyA', false), setVar('readyB', false)]);
  const nextLeaf = leaf('producing', [incVar('transfers'), setVar('readyA', false), setVar('readyB', false)]);
  const cQuota = b.cond(vcmp('transfers', '>=', 1), 'Last transfer?');
  b.w(cQuota, parkLeaf, { branch: 'true' }); b.w(cQuota, nextLeaf, { branch: 'false' });
  const hCtX = b.cond(pcmp('timer', '==', 'transfer'), 'Transfer?');
  b.w(hCtX, cQuota, { branch: 'true' });
  b.w(hCtX, leaf('handoff', [setVar('readyA', true)]), { branch: 'false' });
  b.w('handoff', hCtX, { event: 'timerExpired' });
  // idle: swallow stray expiries.
  b.w('idle', leaf('idle', [setVar('running', false)]), { event: 'timerExpired' });
  return b.done();
}

describe('Certification 09 alternate and unsafe machines', () => {
  it('Alternate L81 machine (no hub) passes its contract', () => {
    const level = getLevel(81)!;
    const result = verify(level, alt81Machine(false));
    const failures = result.requirementResults.filter((r) => !r.passed);
    expect(failures.map((f) => `${f.scenario} :: ${f.requirement.id} :: ${f.detail}`)).toEqual([]);
    expect(result.passed).toBe(true);
    expect(result.score).toBeGreaterThanOrEqual(700);
  });

  it('Unsafe L81 machine (sync with one machine ready) fails under the safety cap', () => {
    const level = getLevel(81)!;
    const result = verify(level, alt81Machine(true));
    expect(result.passed).toBe(false);
    expect(result.score).toBeLessThanOrEqual(499);
  });
});
