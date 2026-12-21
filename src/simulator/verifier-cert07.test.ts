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

/** Entry actions setting a batch of outputs at once. */
const sets = (...pairs: [string, boolean][]) => pairs.map(([o, v]) => setOut(o, v));
const incVar = (variable: string, by = 1): FSMAction => ({ kind: 'increment', variable, by });
const decVar = (variable: string, by = 1): FSMAction => ({ kind: 'decrement', variable, by });
const setVar = (variable: string, value: Scalar): FSMAction => ({ kind: 'setVar', variable, value });
const startT = (timer: string, duration: number): FSMAction => ({ kind: 'startTimer', timer, duration });
const cancelT = (timer: string): FSMAction => ({ kind: 'cancelTimer', timer });
const emitEv = (event: string): FSMAction => ({ kind: 'emit', event });

/**
 * Small graph builder for the larger Cert 07 references: shared action and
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

/* Reference solutions for Certification 07. */

/** L61 — per-lane greens with counted-event landing; lastDir stores the next lane during clearance. */
function ref61(): EditorGraph {
  const b = mk();
  const counted = 'counted';
  b.state('nsRest', 'NS rest', [...sets(['nsGreenLamp', true], ['ewGreenLamp', false], ['allRedLamp', false]), cancelT('green'), cancelT('clearance')]);
  b.state('nsGreen', 'NS green', [...sets(['nsGreenLamp', true], ['ewGreenLamp', false], ['allRedLamp', false]), cancelT('clearance'), startT('green', 40)]);
  b.state('ewGreen', 'EW green', [...sets(['ewGreenLamp', true], ['nsGreenLamp', false], ['allRedLamp', false]), cancelT('clearance'), startT('green', 40)]);
  b.state('ewRest', 'EW rest', [...sets(['ewGreenLamp', true], ['nsGreenLamp', false], ['allRedLamp', false]), cancelT('green'), cancelT('clearance')]);
  b.state('clearance', 'Clearance', [...sets(['nsGreenLamp', false], ['ewGreenLamp', false], ['allRedLamp', true]), cancelT('green'), startT('clearance', 5)]);

  // Landing paths are per-state (a shared chain tail would fork the fold):
  // update counters, emit `counted`, return to the same resting state.
  const land = (from: string, event: string, actions: FSMAction[], name: string) => {
    const p = b.acts(actions, name);
    b.w(from, p.head, { event });
    b.w(p.tail, from);
  };
  for (const s of ['nsRest', 'nsGreen', 'ewRest', 'ewGreen', 'clearance']) {
    land(s, 'nsArrived', [incVar('nsQueue'), emitEv(counted)], 'Count NS arrival');
    land(s, 'ewArrived', [incVar('ewQueue'), emitEv(counted)], 'Count EW arrival');
  }
  land('nsRest', 'vehiclePassed', [emitEv(counted)], 'Recheck queues');
  land('nsGreen', 'vehiclePassed', [decVar('nsQueue'), emitEv(counted)], 'Count NS pass');
  land('ewRest', 'vehiclePassed', [emitEv(counted)], 'Recheck queues');
  land('ewGreen', 'vehiclePassed', [decVar('ewQueue'), emitEv(counted)], 'Count EW pass');
  land('clearance', 'vehiclePassed', [emitEv(counted)], 'Recheck queues');
  b.w('clearance', 'clearance', { event: counted });
  const nextEW = b.act(setVar('lastDir', 'ew'), 'Next: EW');
  const nextNS = b.act(setVar('lastDir', 'ns'), 'Next: NS');

  // Counted branching in the NS states: switch only when NS empty and EW waiting.
  const nsCounted = (from: string, idleTarget: () => string) => {
    const cEmpty = b.cond(vcmp('nsQueue', '==', 0), 'NS empty?');
    const cWait = b.cond(vcmp('ewQueue', '>', 0), 'EW waiting?');
    b.w(from, cEmpty, { event: counted });
    b.w(cEmpty, cWait, { branch: 'true' });
    b.w(cEmpty, from, { branch: 'false' });
    b.w(cWait, nextEW, { branch: 'true' }); b.w(nextEW, 'clearance');
    b.w(cWait, idleTarget(), { branch: 'false' });
  };
  nsCounted('nsGreen', () => 'nsGreen');
  // nsRest counted: own queue > 0 resumes green; EW waiting alone triggers clearance.
  {
    const cOwn = b.cond(vcmp('nsQueue', '>', 0), 'NS waiting?');
    const cWait = b.cond(vcmp('ewQueue', '>', 0), 'EW waiting?');
    b.w('nsRest', cOwn, { event: counted });
    b.w(cOwn, 'nsGreen', { branch: 'true' });
    b.w(cOwn, cWait, { branch: 'false' });
    b.w(cWait, nextEW, { branch: 'true' }); b.w(nextEW, 'clearance');
    b.w(cWait, 'nsRest', { branch: 'false' });
  }
  // Counted branching in the EW states (mirror).
  const ewCounted = (from: string) => {
    const cEmpty = b.cond(vcmp('ewQueue', '==', 0), 'EW empty?');
    const cWait = b.cond(vcmp('nsQueue', '>', 0), 'NS waiting?');
    b.w(from, cEmpty, { event: counted });
    b.w(cEmpty, cWait, { branch: 'true' });
    b.w(cEmpty, from, { branch: 'false' });
    b.w(cWait, nextNS, { branch: 'true' }); b.w(nextNS, 'clearance');
    b.w(cWait, from, { branch: 'false' });
  };
  ewCounted('ewGreen');
  {
    const cOwn = b.cond(vcmp('ewQueue', '>', 0), 'EW waiting?');
    const cWait = b.cond(vcmp('nsQueue', '>', 0), 'NS waiting?');
    b.w('ewRest', cOwn, { event: counted });
    b.w(cOwn, 'ewGreen', { branch: 'true' });
    b.w(cOwn, cWait, { branch: 'false' });
    b.w(cWait, nextNS, { branch: 'true' }); b.w(nextNS, 'clearance');
    b.w(cWait, 'ewRest', { branch: 'false' });
  }

  // Green extension timers: expiry hands over only if the other side waits, else quiet rest in-lane.
  const greenTimer = (from: string, otherBusy: GuardExpr, handOver: string, rest: string) => {
    const cTimer = b.cond(pcmp('timer', '==', 'green'), 'Green timer?');
    const cWait = b.cond(otherBusy, 'Other side waiting?');
    b.w(from, cTimer, { event: 'timerExpired' });
    b.w(cTimer, cWait, { branch: 'true' });
    b.w(cTimer, from, { branch: 'false' });
    b.w(cWait, handOver, { branch: 'true' });
    b.w(cWait, rest, { branch: 'false' });
  };
  greenTimer('nsGreen', vcmp('ewQueue', '>', 0), nextEW, 'nsRest');
  greenTimer('ewGreen', vcmp('nsQueue', '>', 0), nextNS, 'ewRest');
  // Stray timer expiries in rest states: harmless self-loops.
  b.w('nsRest', 'nsRest', { event: 'timerExpired' });
  b.w('ewRest', 'ewRest', { event: 'timerExpired' });
  // Clearance expiry releases the next lane recorded in lastDir.
  {
    const cTimer = b.cond(pcmp('timer', '==', 'clearance'), 'Clearance timer?');
    const cNext = b.cond(vcmp('lastDir', '==', 'ew'), 'EW next?');
    b.w('clearance', cTimer, { event: 'timerExpired' });
    b.w(cTimer, cNext, { branch: 'true' });
    b.w(cTimer, 'clearance', { branch: 'false' });
    b.w(cNext, 'ewGreen', { branch: 'true' });
    b.w(cNext, 'nsGreen', { branch: 'false' });
  }

  b.w('start', 'nsRest');
  return b.done();
}

/** L62 — one coordinator state; every event lands, then lamps sync to the counters. */
function ref62(): EditorGraph {
  const b = mk();
  const evaluate = 'evaluate';
  b.state('coord', 'Coordinator');
  const onJob = b.acts([incVar('queued'), emitEv(evaluate)], 'Queue job');
  const onDone = b.acts([decVar('busyRobots'), emitEv(evaluate)], 'Robot free');
  const dispatch = b.acts([decVar('queued'), incVar('busyRobots'), emitEv(evaluate)], 'Dispatch job');
  b.w('coord', onJob.head, { event: 'jobReceived' }); b.w(onJob.tail, 'coord');
  b.w('coord', onDone.head, { event: 'jobCompleted' }); b.w(onDone.tail, 'coord');
  // Dispatch loop first, then lamp sync by busy count.
  const cCan = b.cond(andG(vcmp('queued', '>', 0), vcmp('busyRobots', '<', 2)), 'Can dispatch?');
  b.w('coord', cCan, { event: evaluate });
  b.w(cCan, dispatch.head, { branch: 'true' }); b.w(dispatch.tail, 'coord');
  const c0 = b.cond(vcmp('busyRobots', '==', 0), 'None busy?');
  const c1 = b.cond(vcmp('busyRobots', '==', 1), 'One busy?');
  b.w(cCan, c0, { branch: 'false' });
  const syncOff = b.acts([setOut('dispatchLamp', false), setOut('saturatedLamp', false)], 'Lamps off');
  const syncOne = b.acts([setOut('dispatchLamp', true), setOut('saturatedLamp', false)], 'One busy');
  const syncTwo = b.acts([setOut('dispatchLamp', true), setOut('saturatedLamp', true)], 'Saturated');
  b.w(c0, syncOff.head, { branch: 'true' }); b.w(syncOff.tail, 'coord');
  b.w(c0, c1, { branch: 'false' });
  b.w(c1, syncOne.head, { branch: 'true' }); b.w(syncOne.tail, 'coord');
  b.w(c1, syncTwo.head, { branch: 'false' }); b.w(syncTwo.tail, 'coord');
  b.w('start', 'coord');
  return b.done();
}

/** L63 — single active car (A primary, B covers while A busy, depth-1 queue). Timer names are shared
 *  per phase, so expiries are interpreted against busyCar/phase; restarting a timer invalidates
 *  the other car's stale firing via generation checks. */
function ref63(): EditorGraph {
  const b = mk();
  const evaluate = 'evaluate';
  b.state('hub', 'Hub');
  b.state('idle', 'Idle', sets(['idleLamp', true], ['carALamp', false], ['carBLamp', false], ['doorsLampA', false], ['doorsLampB', false]));
  b.state('movA', 'A travelling', [...sets(['carALamp', true], ['idleLamp', false], ['doorsLampA', false], ['carBLamp', false], ['doorsLampB', false]), startT('travel', 15)]);
  b.state('doorsA', 'A doors', [...sets(['doorsLampA', true], ['carALamp', false], ['idleLamp', false], ['carBLamp', false], ['doorsLampB', false]), startT('doors', 5)]);
  b.state('movB', 'B travelling', [...sets(['carBLamp', true], ['idleLamp', false], ['doorsLampB', false], ['doorsLampA', false]), startT('travel', 15)]);
  b.state('doorsB', 'B doors', [...sets(['doorsLampB', true], ['carBLamp', false], ['idleLamp', false], ['doorsLampA', false]), startT('doors', 5)]);
  const all = ['hub', 'idle', 'movA', 'doorsA', 'movB', 'doorsB'];

  // Call stores: payload floor 1–3 maps to callFloor 0–2.
  const storeCall = (floorVar: number) => b.acts([setVar('callFloor', floorVar), setVar('hasCall', true), emitEv(evaluate)], 'Store call');
  const cF1 = b.cond(pcmp('floor', '==', 1), 'Floor 1?');
  const cF2 = b.cond(pcmp('floor', '==', 2), 'Floor 2?');
  const cF3 = b.cond(pcmp('floor', '==', 3), 'Floor 3?');
  const s1 = storeCall(0); const s2 = storeCall(1); const s3 = storeCall(2);
  const sElse = b.acts([emitEv(evaluate)], 'Ignore call');
  for (const s of all) b.w(s, cF1, { event: 'callButton' });
  b.w(cF1, s1.head, { branch: 'true' }); b.w(cF1, cF2, { branch: 'false' });
  b.w(cF2, s2.head, { branch: 'true' }); b.w(cF2, cF3, { branch: 'false' });
  b.w(cF3, s3.head, { branch: 'true' }); b.w(cF3, sElse.head, { branch: 'false' });
  for (const t of [s1, s2, s3, sElse]) b.w(t.tail, 'hub');

  // Timer expiries: travel = active car arrived; doors frees only in doors phase.
  const toDoors = b.acts([setVar('phase', 'doors'), emitEv(evaluate)], 'Arrived');
  const freeCar = b.acts([setVar('busyCar', 'none'), setVar('phase', 'idle'), emitEv(evaluate)], 'Car free');
  const justEval = b.acts([emitEv(evaluate)], 'Re-evaluate');
  const cTravel = b.cond(pcmp('timer', '==', 'travel'), 'Travel timer?');
  const cDoors = b.cond(pcmp('timer', '==', 'doors'), 'Doors timer?');
  const cPhase = b.cond(vcmp('phase', '==', 'doors'), 'In doors phase?');
  for (const s of all) b.w(s, cTravel, { event: 'timerExpired' });
  b.w(cTravel, toDoors.head, { branch: 'true' }); b.w(cTravel, cDoors, { branch: 'false' });
  b.w(cDoors, cPhase, { branch: 'true' }); b.w(cDoors, justEval.head, { branch: 'false' });
  b.w(cPhase, freeCar.head, { branch: 'true' }); b.w(cPhase, justEval.head, { branch: 'false' });
  for (const t of [toDoors, freeCar, justEval]) b.w(t.tail, 'hub');

  // Stray evaluates from resting configurations route straight back to the hub.
  for (const s of ['idle', 'movA', 'doorsA', 'movB', 'doorsB']) b.w(s, 'hub', { event: evaluate });

  // Position-match ladder: (pos==0∧call==0) ∨ (pos==1∧call==1) ∨ (pos==2∧call==2).
  const matchLadder = (posVar: string, car: string) => {
    const pairs = [0, 1, 2].map((f) => ({
      pos: b.cond(vcmp(posVar, '==', f), `${car} at floor ${f + 1}?`),
      call: b.cond(vcmp('callFloor', '==', f), `Call at floor ${f + 1}?`),
    }));
    for (let i = 0; i < 3; i += 1) {
      b.w(pairs[i].pos, pairs[i].call, { branch: 'true' });
      if (i < 2) {
        b.w(pairs[i].pos, pairs[i + 1].pos, { branch: 'false' });
        b.w(pairs[i].call, pairs[i + 1].pos, { branch: 'false' });
      }
    }
    return {
      head: pairs[0].pos,
      matchFrom: pairs.map((pr) => pr.call),
      mismatchFrom: [pairs[2].pos, pairs[2].call],
    };
  };

  const assign = (car: 'A' | 'B') => {
    const posVar = car === 'A' ? 'posA' : 'posB';
    const mov = car === 'A' ? 'movA' : 'movB';
    const doors = car === 'A' ? 'doorsA' : 'doorsB';
    const doorsPath = b.acts([setVar('busyCar', car), setVar('phase', 'doors'), setVar('hasCall', false)], `Send ${car} (doors)`);
    b.w(doorsPath.tail, doors);
    const movPaths = [0, 1, 2].map((f) => {
      const p = b.acts([setVar(posVar, f), setVar('busyCar', car), setVar('phase', 'moving'), setVar('hasCall', false)], `Send ${car} to floor ${f + 1}`);
      b.w(p.tail, mov);
      return p.head;
    });
    const movElse = b.acts([setVar('busyCar', car), setVar('phase', 'moving'), setVar('hasCall', false)], `Send ${car}`);
    b.w(movElse.tail, mov);
    // Mismatch: copy callFloor into the car's position by condition.
    const mc0 = b.cond(vcmp('callFloor', '==', 0), 'Call floor 1?');
    const mc1 = b.cond(vcmp('callFloor', '==', 1), 'Call floor 2?');
    const mc2 = b.cond(vcmp('callFloor', '==', 2), 'Call floor 3?');
    b.w(mc0, movPaths[0], { branch: 'true' }); b.w(mc0, mc1, { branch: 'false' });
    b.w(mc1, movPaths[1], { branch: 'true' }); b.w(mc1, mc2, { branch: 'false' });
    b.w(mc2, movPaths[2], { branch: 'true' }); b.w(mc2, movElse.head, { branch: 'false' });
    const ladder = matchLadder(posVar, car);
    for (const cf of ladder.matchFrom) b.w(cf, doorsPath.head, { branch: 'true' });
    for (const mf of ladder.mismatchFrom) b.w(mf, mc0, { branch: 'false' });
    return ladder.head;
  };
  const assignAHead = assign('A');
  const assignBHead = assign('B');

  // Hub routing: none∧call → A; A∧call → B; busy → resume that car's phase state.
  const cNone = b.cond(vcmp('busyCar', '==', 'none'), 'No car committed?');
  const cHas1 = b.cond(vcmp('hasCall', '==', true), 'Call waiting?');
  const cIsA = b.cond(vcmp('busyCar', '==', 'A'), 'Car A committed?');
  const cHas2 = b.cond(vcmp('hasCall', '==', true), 'Call waiting?');
  const cMovA = b.cond(vcmp('phase', '==', 'moving'), 'A moving?');
  const cMovB = b.cond(vcmp('phase', '==', 'moving'), 'B moving?');
  b.w('hub', cNone, { event: evaluate });
  b.w(cNone, cHas1, { branch: 'true' });
  b.w(cNone, cIsA, { branch: 'false' });
  b.w(cHas1, assignAHead, { branch: 'true' });
  b.w(cHas1, 'idle', { branch: 'false' });
  b.w(cIsA, cHas2, { branch: 'true' });
  b.w(cIsA, cMovB, { branch: 'false' });
  b.w(cHas2, assignBHead, { branch: 'true' });
  b.w(cHas2, cMovA, { branch: 'false' });
  b.w(cMovA, 'movA', { branch: 'true' }); b.w(cMovA, 'doorsA', { branch: 'false' });
  b.w(cMovB, 'movB', { branch: 'true' }); b.w(cMovB, 'doorsB', { branch: 'false' });

  b.w('start', 'idle');
  return b.done();
}

/** L64 — composite resting configurations; busy flags and lamps always move together
 *  (chains clear them before the hub, assignments set them on hub paths), so the
 *  lamp⇒booked invariant holds at every boundary including the hub. */
function ref64(): EditorGraph {
  const b = mk();
  const evaluate = 'evaluate';
  b.state('hub', 'Hub');
  b.state('idle', 'Idle', sets(['st1Lamp', false], ['st2Lamp', false]));
  b.state('s1', 'Station 1', sets(['st1Lamp', true], ['st2Lamp', false]));
  b.state('s2', 'Station 2', sets(['st1Lamp', false], ['st2Lamp', true]));
  b.state('both', 'Both stations', sets(['st1Lamp', true], ['st2Lamp', true]));
  const all = ['hub', 'idle', 's1', 's2', 'both'];

  const onItem = b.acts([incVar('queued'), emitEv(evaluate)], 'Queue item');
  for (const s of all) { b.w(s, onItem.head, { event: 'itemArrived' }); }
  b.w(onItem.tail, 'hub');

  const free1 = b.acts([setVar('s1Busy', false), setOut('st1Lamp', false), emitEv(evaluate)], 'Station 1 free');
  const free2 = b.acts([setVar('s2Busy', false), setOut('st2Lamp', false), emitEv(evaluate)], 'Station 2 free');
  const justEval = b.acts([emitEv(evaluate)], 'Re-evaluate');
  const cP1 = b.cond(pcmp('timer', '==', 'proc1'), 'Station 1 done?');
  const cP2 = b.cond(pcmp('timer', '==', 'proc2'), 'Station 2 done?');
  for (const s of all) b.w(s, cP1, { event: 'timerExpired' });
  b.w(cP1, free1.head, { branch: 'true' }); b.w(cP1, cP2, { branch: 'false' });
  b.w(cP2, free2.head, { branch: 'true' }); b.w(cP2, justEval.head, { branch: 'false' });
  for (const t of [free1, free2, justEval]) b.w(t.tail, 'hub');

  for (const s of ['idle', 's1', 's2', 'both']) b.w(s, 'hub', { event: evaluate });

  const assign1 = b.acts([decVar('queued'), setVar('s1Busy', true), setOut('st1Lamp', true), startT('proc1', 12), emitEv(evaluate)], 'Start station 1');
  const assign2 = b.acts([decVar('queued'), setVar('s2Busy', true), setOut('st2Lamp', true), startT('proc2', 12), emitEv(evaluate)], 'Start station 2');
  b.w(assign1.tail, 'hub'); b.w(assign2.tail, 'hub');
  const cQ = b.cond(vcmp('queued', '>', 0), 'Items waiting?');
  const cS1 = b.cond(vcmp('s1Busy', '==', true), 'Station 1 busy?');
  const cS2 = b.cond(vcmp('s2Busy', '==', true), 'Station 2 busy?');
  const cS1b = b.cond(vcmp('s1Busy', '==', true), 'Station 1 busy?');
  const cS2b = b.cond(vcmp('s2Busy', '==', true), 'Station 2 busy?');
  const cS2b2 = b.cond(vcmp('s2Busy', '==', true), 'Station 2 busy?');
  b.w('hub', cQ, { event: evaluate });
  b.w(cQ, cS1, { branch: 'true' }); b.w(cQ, cS1b, { branch: 'false' });
  b.w(cS1, cS2, { branch: 'true' }); b.w(cS1, assign1.head, { branch: 'false' });
  b.w(cS2, 'both', { branch: 'true' }); b.w(cS2, assign2.head, { branch: 'false' });
  b.w(cS1b, cS2b, { branch: 'true' }); b.w(cS1b, cS2b2, { branch: 'false' });
  b.w(cS2b, 'both', { branch: 'true' }); b.w(cS2b, 's1', { branch: 'false' });
  b.w(cS2b2, 's2', { branch: 'true' }); b.w(cS2b2, 'idle', { branch: 'false' });
  b.w('start', 'idle');
  return b.done();
}

/** L65 — two bays, priority queues, critical preempts routine (bay 1 first). */
function ref65(): EditorGraph {
  const b = mk();
  const evaluate = 'evaluate';
  b.state('hub', 'Hub');
  b.state('idle', 'Idle', sets(['bay1Lamp', false], ['bay2Lamp', false]));
  b.state('b1', 'Bay 1', sets(['bay1Lamp', true], ['bay2Lamp', false]));
  b.state('b2', 'Bay 2', sets(['bay1Lamp', false], ['bay2Lamp', true]));
  b.state('both', 'Both bays', sets(['bay1Lamp', true], ['bay2Lamp', true]));
  const all = ['hub', 'idle', 'b1', 'b2', 'both'];

  const incCrit = b.acts([incVar('critQ'), emitEv(evaluate)], 'Critical arrived');
  const incUrg = b.acts([incVar('urgQ'), emitEv(evaluate)], 'Urgent arrived');
  const incRout = b.acts([incVar('routQ'), emitEv(evaluate)], 'Routine arrived');
  const cCrit = b.cond(pcmp('severity', '==', 'critical'), 'Critical?');
  const cUrg = b.cond(pcmp('severity', '==', 'urgent'), 'Urgent?');
  for (const s of all) b.w(s, cCrit, { event: 'patientArrived' });
  b.w(cCrit, incCrit.head, { branch: 'true' }); b.w(cCrit, cUrg, { branch: 'false' });
  b.w(cUrg, incUrg.head, { branch: 'true' }); b.w(cUrg, incRout.head, { branch: 'false' });
  for (const t of [incCrit, incUrg, incRout]) b.w(t.tail, 'hub');

  const free1 = b.acts([setVar('bay1Class', 'none'), setOut('bay1Lamp', false), emitEv(evaluate)], 'Bay 1 free');
  const free2 = b.acts([setVar('bay2Class', 'none'), setOut('bay2Lamp', false), emitEv(evaluate)], 'Bay 2 free');
  const justEval = b.acts([emitEv(evaluate)], 'Re-evaluate');
  const cT1 = b.cond(pcmp('timer', '==', 'bay1'), 'Bay 1 done?');
  const cT2 = b.cond(pcmp('timer', '==', 'bay2'), 'Bay 2 done?');
  for (const s of all) b.w(s, cT1, { event: 'timerExpired' });
  b.w(cT1, free1.head, { branch: 'true' }); b.w(cT1, cT2, { branch: 'false' });
  b.w(cT2, free2.head, { branch: 'true' }); b.w(cT2, justEval.head, { branch: 'false' });
  for (const t of [free1, free2, justEval]) b.w(t.tail, 'hub');

  for (const s of ['idle', 'b1', 'b2', 'both']) b.w(s, 'hub', { event: evaluate });

  const preempt1 = b.acts([incVar('routQ'), decVar('critQ'), setVar('bay1Class', 'critical'), setOut('bay1Lamp', true), startT('bay1', 20), emitEv(evaluate)], 'Preempt bay 1');
  const preempt2 = b.acts([incVar('routQ'), decVar('critQ'), setVar('bay2Class', 'critical'), setOut('bay2Lamp', true), startT('bay2', 20), emitEv(evaluate)], 'Preempt bay 2');
  b.w(preempt1.tail, 'hub'); b.w(preempt2.tail, 'hub');

  const assignBay = (bay: 1 | 2) => {
    const clsVar = bay === 1 ? 'bay1Class' : 'bay2Class';
    const lamp = bay === 1 ? 'bay1Lamp' : 'bay2Lamp';
    const timer = bay === 1 ? 'bay1' : 'bay2';
    const mkA = (q: string, cls: string) => {
      const p = b.acts([decVar(q), setVar(clsVar, cls), setOut(lamp, true), startT(timer, 20), emitEv(evaluate)], `Bay ${bay}: ${cls}`);
      b.w(p.tail, 'hub');
      return p.head;
    };
    const aCrit = mkA('critQ', 'critical');
    const aUrg = mkA('urgQ', 'urgent');
    const aRout = mkA('routQ', 'routine');
    const cC = b.cond(vcmp('critQ', '>', 0), 'Critical waiting?');
    const cU = b.cond(vcmp('urgQ', '>', 0), 'Urgent waiting?');
    const cR = b.cond(vcmp('routQ', '>', 0), 'Routine waiting?');
    b.w(cC, aCrit, { branch: 'true' }); b.w(cC, cU, { branch: 'false' });
    b.w(cU, aUrg, { branch: 'true' }); b.w(cU, cR, { branch: 'false' });
    return { head: cC, routHead: aRout, routCond: cR };
  };
  const bay2Assign = assignBay(2);
  const bay1Assign = assignBay(1);

  // Occupancy routing (no assignment possible).
  const occ2 = b.cond(vcmp('bay2Class', '==', 'none'), 'Bay 2 free?');
  const occ1 = b.cond(vcmp('bay1Class', '==', 'none'), 'Bay 1 free?');
  b.w(occ1, occ2, { branch: 'true' }); b.w(occ1, 'b1', { branch: 'false' });
  b.w(occ2, 'idle', { branch: 'true' }); b.w(occ2, 'b2', { branch: 'false' });
  const routeBoth = b.cond(vcmp('bay2Class', '==', 'none'), 'Bay 2 free?');
  b.w(routeBoth, 'b1', { branch: 'true' }); b.w(routeBoth, 'both', { branch: 'false' });

  const cBay2Free = b.cond(vcmp('bay2Class', '==', 'none'), 'Bay 2 free?');
  b.w(cBay2Free, bay2Assign.head, { branch: 'true' }); b.w(cBay2Free, occ1, { branch: 'false' });
  b.w(bay2Assign.routCond, bay2Assign.routHead, { branch: 'true' });
  b.w(bay2Assign.routCond, occ1, { branch: 'false' });

  const cBay1Free = b.cond(vcmp('bay1Class', '==', 'none'), 'Bay 1 free?');
  b.w(cBay1Free, bay1Assign.head, { branch: 'true' }); b.w(cBay1Free, cBay2Free, { branch: 'false' });
  b.w(bay1Assign.routCond, bay1Assign.routHead, { branch: 'true' });
  b.w(bay1Assign.routCond, cBay2Free, { branch: 'false' });

  // Preemption first, then allocation.
  const cCritQ = b.cond(vcmp('critQ', '>', 0), 'Critical waiting?');
  const cB1Rout = b.cond(vcmp('bay1Class', '==', 'routine'), 'Bay 1 routine?');
  const cB2Rout = b.cond(vcmp('bay2Class', '==', 'routine'), 'Bay 2 routine?');
  b.w('hub', cCritQ, { event: evaluate });
  b.w(cCritQ, cB1Rout, { branch: 'true' }); b.w(cCritQ, cBay1Free, { branch: 'false' });
  b.w(cB1Rout, preempt1.head, { branch: 'true' }); b.w(cB1Rout, cB2Rout, { branch: 'false' });
  b.w(cB2Rout, preempt2.head, { branch: 'true' }); b.w(cB2Rout, cBay1Free, { branch: 'false' });

  b.w('start', 'idle');
  return b.done();
}

/** L66 — demand bands × failure flags recomputed at the hub after every change. */
function ref66(): EditorGraph {
  const b = mk();
  const evaluate = 'evaluate';
  b.state('hub', 'Hub');
  const cfg = (id: string, on: [boolean, boolean, boolean]) =>
    b.state(id, id, sets(['pump1Lamp', on[0]], ['pump2Lamp', on[1]], ['pump3Lamp', on[2]]));
  cfg('none66', [false, false, false]);
  cfg('p1', [true, false, false]);
  cfg('p2', [false, true, false]);
  cfg('p3', [false, false, true]);
  cfg('p12', [true, true, false]);
  cfg('p13', [true, false, true]);
  cfg('p23', [false, true, true]);
  cfg('p123', [true, true, true]);
  const all = ['hub', 'none66', 'p1', 'p2', 'p3', 'p12', 'p13', 'p23', 'p123'];

  const up = b.acts([incVar('demand'), emitEv(evaluate)], 'Demand up');
  const down = b.acts([decVar('demand'), emitEv(evaluate)], 'Demand down');
  for (const s of all) {
    b.w(s, up.head, { event: 'demandUp' }); b.w(s, down.head, { event: 'demandDown' });
  }
  b.w(up.tail, 'hub'); b.w(down.tail, 'hub');

  const flagChain = (value: boolean, verb: string) => {
    const mkA = (flag: string, pump: string) => {
      const p = b.acts([setVar(flag, value), emitEv(evaluate)], `${verb} ${pump}`);
      b.w(p.tail, 'hub');
      return p.head;
    };
    const a1 = mkA('failed1', 'p1'); const a2 = mkA('failed2', 'p2'); const a3 = mkA('failed3', 'p3');
    const c1 = b.cond(pcmp('pump', '==', 'p1'), 'Pump 1?');
    const c2 = b.cond(pcmp('pump', '==', 'p2'), 'Pump 2?');
    return { c1, c2, a1, a2, a3 };
  };
  const fc = flagChain(true, 'Fail');
  const rc = flagChain(false, 'Repair');
  const justEval = b.acts([emitEv(evaluate)], 'Re-evaluate');
  b.w(justEval.tail, 'hub');
  for (const s of all) {
    b.w(s, fc.c1, { event: 'pumpFailed' });
    b.w(s, rc.c1, { event: 'pumpRepaired' });
  }
  b.w(fc.c1, fc.a1, { branch: 'true' }); b.w(fc.c1, fc.c2, { branch: 'false' });
  b.w(fc.c2, fc.a2, { branch: 'true' }); b.w(fc.c2, fc.a3, { branch: 'false' });
  b.w(rc.c1, rc.a1, { branch: 'true' }); b.w(rc.c1, rc.c2, { branch: 'false' });
  b.w(rc.c2, rc.a2, { branch: 'true' }); b.w(rc.c2, rc.a3, { branch: 'false' });

  for (const s of all.slice(1)) b.w(s, 'hub', { event: evaluate });

  // Sequential-if ladder over (guard → target) with an else target.
  const ladder = (pairs: [GuardExpr, string][], els: string) => {
    let tail = els;
    let head = els;
    for (let i = pairs.length - 1; i >= 0; i -= 1) {
      const c = b.cond(pairs[i][0], 'Band check');
      b.w(c, pairs[i][1], { branch: 'true' });
      b.w(c, tail, { branch: 'false' });
      tail = c;
      head = c;
    }
    return head;
  };
  const f = (n: number, v: boolean) => vcmp(`failed${n}`, '==', v);
  const firstHealthy = ladder([
    [f(1, false), 'p1'],
    [f(2, false), 'p2'],
    [f(3, false), 'p3'],
  ], 'none66');
  const firstTwo = ladder([
    [andG(f(1, false), f(2, false)), 'p12'],
    [andG(f(1, false), f(2, true), f(3, false)), 'p13'],
    [andG(f(1, false), f(2, true), f(3, true)), 'p1'],
    [andG(f(1, true), f(2, false), f(3, false)), 'p23'],
    [andG(f(1, true), f(2, false), f(3, true)), 'p2'],
    [andG(f(1, true), f(2, true), f(3, false)), 'p3'],
  ], 'none66');
  const allHealthy = ladder([
    [andG(f(1, false), f(2, false), f(3, false)), 'p123'],
    [andG(f(1, false), f(2, false), f(3, true)), 'p12'],
    [andG(f(1, false), f(2, true), f(3, false)), 'p13'],
    [andG(f(1, true), f(2, false), f(3, false)), 'p23'],
    [andG(f(1, false), f(2, true), f(3, true)), 'p1'],
    [andG(f(1, true), f(2, false), f(3, true)), 'p2'],
    [andG(f(1, true), f(2, true), f(3, false)), 'p3'],
  ], 'none66');
  const bandHead = ladder([
    [vcmp('demand', '==', 0), 'none66'],
    [vcmp('demand', '<=', 2), firstHealthy],
    [vcmp('demand', '<=', 4), firstTwo],
  ], allHealthy);
  b.w('hub', bandHead, { event: evaluate });

  b.w('start', 'none66');
  return b.done();
}

/** L67 — priority sorter; sorting states take their bag on entry, recheck states
 *  hand it back on entry, so misroutes round-trip through the queues. */
function ref67(): EditorGraph {
  const b = mk();
  const evaluate = 'evaluate';
  b.state('hub', 'Hub');
  b.state('idle', 'Idle', sets(['chuteALamp', false], ['chuteBLamp', false], ['chuteCLamp', false], ['alarmLamp', false]));
  b.state('sortA', 'Sort A', [...sets(['chuteALamp', true], ['chuteBLamp', false], ['chuteCLamp', false], ['alarmLamp', false]), decVar('qA'), startT('sort', 10)]);
  b.state('sortB', 'Sort B', [...sets(['chuteBLamp', true], ['chuteALamp', false], ['chuteCLamp', false], ['alarmLamp', false]), decVar('qB'), startT('sort', 10)]);
  b.state('sortC', 'Sort C', [...sets(['chuteCLamp', true], ['chuteALamp', false], ['chuteBLamp', false], ['alarmLamp', false]), decVar('qC'), startT('sort', 10)]);
  b.state('recheckA', 'Recheck A', [...sets(['alarmLamp', true], ['chuteALamp', false], ['chuteBLamp', false], ['chuteCLamp', false]), cancelT('sort'), incVar('qA'), startT('recheck', 8)]);
  b.state('recheckB', 'Recheck B', [...sets(['alarmLamp', true], ['chuteALamp', false], ['chuteBLamp', false], ['chuteCLamp', false]), cancelT('sort'), incVar('qB'), startT('recheck', 8)]);
  b.state('recheckC', 'Recheck C', [...sets(['alarmLamp', true], ['chuteALamp', false], ['chuteBLamp', false], ['chuteCLamp', false]), cancelT('sort'), incVar('qC'), startT('recheck', 8)]);
  const all = ['hub', 'idle', 'sortA', 'sortB', 'sortC', 'recheckA', 'recheckB', 'recheckC'];

  const incFor = (dest: string, q: string) => {
    const p = b.acts([incVar(q), emitEv(evaluate)], `Bag for ${dest}`);
    b.w(p.tail, 'hub');
    return p.head;
  };
  const cA = b.cond(pcmp('dest', '==', 'A'), 'Dest A?');
  const cB = b.cond(pcmp('dest', '==', 'B'), 'Dest B?');
  const justEval = b.acts([emitEv(evaluate)], 'Re-evaluate');
  b.w(justEval.tail, 'hub');
  for (const s of all) {
    b.w(s, cA, { event: 'bagArrived' });
    b.w(s, justEval.head, { event: 'timerExpired' });
  }
  b.w(cA, incFor('A', 'qA'), { branch: 'true' }); b.w(cA, cB, { branch: 'false' });
  b.w(cB, incFor('B', 'qB'), { branch: 'true' }); b.w(cB, incFor('C', 'qC'), { branch: 'false' });

  // Misroute diverts the active sort into its recheck; elsewhere it is a no-op.
  b.w('sortA', 'recheckA', { event: 'misrouteDetected' });
  b.w('sortB', 'recheckB', { event: 'misrouteDetected' });
  b.w('sortC', 'recheckC', { event: 'misrouteDetected' });
  for (const s of ['hub', 'idle', 'recheckA', 'recheckB', 'recheckC']) b.w(s, justEval.head, { event: 'misrouteDetected' });

  for (const s of all.slice(1)) b.w(s, 'hub', { event: evaluate });

  const cQA = b.cond(vcmp('qA', '>', 0), 'A queued?');
  const cQB = b.cond(vcmp('qB', '>', 0), 'B queued?');
  const cQC = b.cond(vcmp('qC', '>', 0), 'C queued?');
  b.w('hub', cQA, { event: evaluate });
  b.w(cQA, 'sortA', { branch: 'true' }); b.w(cQA, cQB, { branch: 'false' });
  b.w(cQB, 'sortB', { branch: 'true' }); b.w(cQB, cQC, { branch: 'false' });
  b.w(cQC, 'sortC', { branch: 'true' }); b.w(cQC, 'idle', { branch: 'false' });

  b.w('start', 'idle');
  return b.done();
}

/** L68 — downstream-first draining; stage transfers happen on the stage state's own expiry. */
function ref68(): EditorGraph {
  const b = mk();
  const evaluate = 'evaluate';
  b.state('hub', 'Hub');
  b.state('idle', 'Idle', sets(['stage1Lamp', false], ['stage2Lamp', false], ['stage3Lamp', false], ['haltLamp', false]));
  b.state('st1', 'Stage 1', [...sets(['stage1Lamp', true], ['stage2Lamp', false], ['stage3Lamp', false], ['haltLamp', false]), startT('stage', 10)]);
  b.state('st2', 'Stage 2', [...sets(['stage2Lamp', true], ['stage1Lamp', false], ['stage3Lamp', false], ['haltLamp', false]), startT('stage', 10)]);
  b.state('st3', 'Stage 3', [...sets(['stage3Lamp', true], ['stage1Lamp', false], ['stage2Lamp', false], ['haltLamp', false]), startT('stage', 10)]);
  b.state('haltedSt', 'Halted', [...sets(['haltLamp', true], ['stage1Lamp', false], ['stage2Lamp', false], ['stage3Lamp', false]), cancelT('stage')]);
  const all = ['hub', 'idle', 'st1', 'st2', 'st3', 'haltedSt'];

  const onDeposit = b.acts([incVar('buf1'), emitEv(evaluate)], 'Deposit');
  const onBlocked = b.acts([setVar('halted', true), emitEv(evaluate)], 'Block line');
  const onClear = b.acts([setVar('halted', false), emitEv(evaluate)], 'Clear blockage');
  for (const s of all) {
    b.w(s, onDeposit.head, { event: 'materialDeposited' });
    b.w(s, onBlocked.head, { event: 'crusherBlocked' });
    b.w(s, onClear.head, { event: 'clearBlockage' });
  }
  for (const t of [onDeposit, onBlocked, onClear]) b.w(t.tail, 'hub');

  const transfer = (from: string, dec: string, inc: string) => {
    const p = b.acts([decVar(dec), incVar(inc), emitEv(evaluate)], `Transfer ${dec}→${inc}`);
    b.w(from, p.head, { event: 'timerExpired' });
    b.w(p.tail, 'hub');
  };
  transfer('st1', 'buf1', 'buf2');
  transfer('st2', 'buf2', 'buf3');
  transfer('st3', 'buf3', 'processed');
  const justEval = b.acts([emitEv(evaluate)], 'Re-evaluate');
  b.w(justEval.tail, 'hub');
  for (const s of ['hub', 'idle', 'haltedSt']) b.w(s, justEval.head, { event: 'timerExpired' });

  for (const s of all.slice(1)) b.w(s, 'hub', { event: evaluate });

  const cHalt = b.cond(vcmp('halted', '==', true), 'Halted?');
  const cB3 = b.cond(vcmp('buf3', '>', 0), 'Buffer 3 loaded?');
  const cB2 = b.cond(vcmp('buf2', '>', 0), 'Buffer 2 loaded?');
  const cB1 = b.cond(vcmp('buf1', '>', 0), 'Buffer 1 loaded?');
  b.w('hub', cHalt, { event: evaluate });
  b.w(cHalt, 'haltedSt', { branch: 'true' }); b.w(cHalt, cB3, { branch: 'false' });
  b.w(cB3, 'st3', { branch: 'true' }); b.w(cB3, cB2, { branch: 'false' });
  b.w(cB2, 'st2', { branch: 'true' }); b.w(cB2, cB1, { branch: 'false' });
  b.w(cB1, 'st1', { branch: 'true' }); b.w(cB1, 'idle', { branch: 'false' });

  b.w('start', 'idle');
  return b.done();
}

/** L69 — eligibility is demand ∧ ¬fault; two heat slots in A>B>C priority. */
function ref69(): EditorGraph {
  const b = mk();
  const evaluate = 'evaluate';
  b.state('hub', 'Hub');
  const cfg = (id: string, heat: [boolean, boolean, boolean], wait: boolean) =>
    b.state(id, id, sets(['heatALamp', heat[0]], ['heatBLamp', heat[1]], ['heatCLamp', heat[2]], ['waitLamp', wait]));
  cfg('idle', [false, false, false], false);
  cfg('hA', [true, false, false], false);
  cfg('hB', [false, true, false], false);
  cfg('hC', [false, false, true], false);
  cfg('hAB', [true, true, false], false);
  cfg('hAC', [true, false, true], false);
  cfg('hBC', [false, true, true], false);
  cfg('hABw', [true, true, false], true);
  const all = ['hub', 'idle', 'hA', 'hB', 'hC', 'hAB', 'hAC', 'hBC', 'hABw'];

  const justEval = b.acts([emitEv(evaluate)], 'Re-evaluate');
  b.w(justEval.tail, 'hub');

  // zoneCall stores demand flags by payload zone+active.
  const zoneChain = (event: string, build: (zone: string) => string) => {
    const heads = ['A', 'B', 'C'].map((z) => build(z));
    const cA = b.cond(pcmp('zone', '==', 'A'), 'Zone A?');
    const cB = b.cond(pcmp('zone', '==', 'B'), 'Zone B?');
    for (const s of all) b.w(s, cA, { event });
    b.w(cA, heads[0], { branch: 'true' }); b.w(cA, cB, { branch: 'false' });
    b.w(cB, heads[1], { branch: 'true' }); b.w(cB, heads[2], { branch: 'false' });
  };
  zoneChain('zoneCall', (z) => {
    const cOn = b.cond(pcmp('active', '==', true), 'Calling?');
    const on = b.acts([setVar(`demand${z}`, true), emitEv(evaluate)], `Demand ${z} on`);
    const off = b.acts([setVar(`demand${z}`, false), emitEv(evaluate)], `Demand ${z} off`);
    b.w(on.tail, 'hub'); b.w(off.tail, 'hub');
    b.w(cOn, on.head, { branch: 'true' }); b.w(cOn, off.head, { branch: 'false' });
    return cOn;
  });
  zoneChain('sensorFailed', (z) => {
    const p = b.acts([setVar(`fault${z}`, true), setOut(`fault${z}Lamp`, true), emitEv(evaluate)], `Sensor ${z} failed`);
    b.w(p.tail, 'hub');
    return p.head;
  });
  zoneChain('sensorRepaired', (z) => {
    const p = b.acts([setVar(`fault${z}`, false), setOut(`fault${z}Lamp`, false), emitEv(evaluate)], `Sensor ${z} repaired`);
    b.w(p.tail, 'hub');
    return p.head;
  });

  for (const s of all.slice(1)) b.w(s, 'hub', { event: evaluate });

  const e = (z: string) => andG(vcmp(`demand${z}`, '==', true), vcmp(`fault${z}`, '==', false));
  const ladder69: [GuardExpr, string][] = [
    [andG(e('A'), e('B'), e('C')), 'hABw'],
    [andG(e('A'), e('B')), 'hAB'],
    [andG(e('A'), e('C')), 'hAC'],
    [e('A'), 'hA'],
    [andG(e('B'), e('C')), 'hBC'],
    [e('B'), 'hB'],
    [e('C'), 'hC'],
  ];
  let tail69: string = 'idle';
  let head69 = 'idle';
  for (let i = ladder69.length - 1; i >= 0; i -= 1) {
    const c = b.cond(ladder69[i][0], 'Eligible?');
    b.w(c, ladder69[i][1], { branch: 'true' });
    b.w(c, tail69, { branch: 'false' });
    tail69 = c;
    head69 = c;
  }
  b.w('hub', head69, { event: evaluate });

  b.w('start', 'idle');
  return b.done();
}

/** L70 — one coordinator state; phase variables carry per-cell state, lamps sync at the end
 *  of every evaluation (dock lamp and dock booking always move together). */
function ref70(): EditorGraph {
  const b = mk();
  const evaluate = 'evaluate';
  b.state('coord', 'Coordinator');

  const onParts = b.acts([incVar('parts', 3), emitEv(evaluate)], 'Parts delivered');
  b.w('coord', onParts.head, { event: 'partsDelivered' }); b.w(onParts.tail, 'coord');

  const cellChain = (event: string, build: (cell: string) => string) => {
    const h1 = build('cell1');
    const h2 = build('cell2');
    const c1 = b.cond(pcmp('cell', '==', 'cell1'), 'Cell 1?');
    const c2 = b.cond(pcmp('cell', '==', 'cell2'), 'Cell 2?');
    const miss = b.acts([emitEv(evaluate)], 'Re-evaluate');
    b.w(miss.tail, 'coord');
    b.w('coord', c1, { event });
    b.w(c1, h1, { branch: 'true' }); b.w(c1, c2, { branch: 'false' });
    b.w(c2, h2, { branch: 'true' }); b.w(c2, miss.head, { branch: 'false' });
  };
  cellChain('cellDown', (cell) => {
    const n = cell === 'cell1' ? '1' : '2';
    const shipPath = b.acts([setVar(`phase${n}`, 'offline'), setOut(`cell${n}Lamp`, false), setVar('dockBusy', false), setOut('dockLamp', false), cancelT(`ship${n}`), cancelT(`proc${n}`), emitEv(evaluate)], `${cell} down (shipping)`);
    const procPath = b.acts([setVar(`phase${n}`, 'offline'), setOut(`cell${n}Lamp`, false), cancelT(`proc${n}`), emitEv(evaluate)], `${cell} down (processing)`);
    const idlePath = b.acts([setVar(`phase${n}`, 'offline'), setOut(`cell${n}Lamp`, false), emitEv(evaluate)], `${cell} down`);
    for (const p of [shipPath, procPath, idlePath]) b.w(p.tail, 'coord');
    const cShip = b.cond(vcmp(`phase${n}`, '==', 'shipping'), 'Was shipping?');
    const cProc = b.cond(vcmp(`phase${n}`, '==', 'processing'), 'Was processing?');
    b.w(cShip, shipPath.head, { branch: 'true' }); b.w(cShip, cProc, { branch: 'false' });
    b.w(cProc, procPath.head, { branch: 'true' }); b.w(cProc, idlePath.head, { branch: 'false' });
    return cShip;
  });
  cellChain('cellUp', (cell) => {
    const n = cell === 'cell1' ? '1' : '2';
    const p = b.acts([setVar(`phase${n}`, 'idle'), emitEv(evaluate)], `${cell} repaired`);
    b.w(p.tail, 'coord');
    return p.head;
  });

  const timerChain = (build: (timer: string) => string) => {
    const names = ['proc1', 'proc2', 'ship1', 'ship2'];
    const heads = names.map((t) => build(t));
    const missAll = b.acts([emitEv(evaluate)], 'Re-evaluate');
    b.w(missAll.tail, 'coord');
    let tail: string = missAll.head;
    for (let i = names.length - 1; i >= 0; i -= 1) {
      const c = b.cond(pcmp('timer', '==', names[i]), `${names[i]}?`);
      b.w(c, heads[i], { branch: 'true' });
      b.w(c, tail, { branch: 'false' });
      tail = c;
    }
    b.w('coord', tail, { event: 'timerExpired' });
  };
  timerChain((timer) => {
    const n = timer.slice(-1);
    const isShip = timer.startsWith('ship');
    const fromPhase = isShip ? 'shipping' : 'processing';
    const hit = isShip
      ? b.acts([setVar(`phase${n}`, 'idle'), setVar('dockBusy', false), setOut('dockLamp', false), incVar('produced'), emitEv(evaluate)], `${timer} done`)
      : b.acts([setVar(`phase${n}`, 'holding'), emitEv(evaluate)], `${timer} done`);
    const miss = b.acts([emitEv(evaluate)], 'Re-evaluate');
    b.w(hit.tail, 'coord'); b.w(miss.tail, 'coord');
    const cPhase = b.cond(vcmp(`phase${n}`, '==', fromPhase), `Cell ${n} ${fromPhase}?`);
    b.w(cPhase, hit.head, { branch: 'true' }); b.w(cPhase, miss.head, { branch: 'false' });
    return cPhase;
  });

  // Evaluation: shipping claims first, then new processing, then lamp sync.
  const evalNext = (pairs: [GuardExpr, string][], els: string) => {
    let tail = els;
    let head = els;
    for (let i = pairs.length - 1; i >= 0; i -= 1) {
      const c = b.cond(pairs[i][0], 'Evaluate');
      b.w(c, pairs[i][1], { branch: 'true' });
      b.w(c, tail, { branch: 'false' });
      tail = c;
      head = c;
    }
    return head;
  };
  const ship1 = b.acts([setVar('phase1', 'shipping'), setVar('dockBusy', true), setOut('dockLamp', true), setOut('cell1Lamp', true), startT('ship1', 8), emitEv(evaluate)], 'Cell 1 ships');
  const ship2 = b.acts([setVar('phase2', 'shipping'), setVar('dockBusy', true), setOut('dockLamp', true), setOut('cell2Lamp', true), startT('ship2', 8), emitEv(evaluate)], 'Cell 2 ships');
  const proc1 = b.acts([decVar('parts'), setVar('phase1', 'processing'), setOut('cell1Lamp', true), startT('proc1', 15), emitEv(evaluate)], 'Cell 1 processes');
  const proc2 = b.acts([decVar('parts'), setVar('phase2', 'processing'), setOut('cell2Lamp', true), startT('proc2', 15), emitEv(evaluate)], 'Cell 2 processes');
  for (const t of [ship1, ship2, proc1, proc2]) b.w(t.tail, 'coord');
  const syncOff1 = b.acts([setOut('cell1Lamp', false)], 'Cell 1 lamp off');
  const syncOn1 = b.acts([setOut('cell1Lamp', true)], 'Cell 1 lamp on');
  const syncOff2 = b.acts([setOut('cell2Lamp', false)], 'Cell 2 lamp off');
  const syncOn2 = b.acts([setOut('cell2Lamp', true)], 'Cell 2 lamp on');
  const syncDockOn = b.acts([setOut('dockLamp', true)], 'Dock lamp on');
  const syncDockOff = b.acts([setOut('dockLamp', false)], 'Dock lamp off');
  const cSync1 = b.cond(orG(vcmp('phase1', '==', 'idle'), vcmp('phase1', '==', 'offline')), 'Cell 1 inactive?');
  const cSync2 = b.cond(orG(vcmp('phase2', '==', 'idle'), vcmp('phase2', '==', 'offline')), 'Cell 2 inactive?');
  const cSyncD = b.cond(vcmp('dockBusy', '==', true), 'Dock busy?');
  for (const t of [syncOff1, syncOn1]) b.w(t.tail, cSync2);
  for (const t of [syncOff2, syncOn2]) b.w(t.tail, cSyncD);
  b.w(syncDockOn.tail, 'coord'); b.w(syncDockOff.tail, 'coord');
  b.w(cSync1, syncOff1.head, { branch: 'true' }); b.w(cSync1, syncOn1.head, { branch: 'false' });
  b.w(cSync2, syncOff2.head, { branch: 'true' }); b.w(cSync2, syncOn2.head, { branch: 'false' });
  b.w(cSyncD, syncDockOn.head, { branch: 'true' }); b.w(cSyncD, syncDockOff.head, { branch: 'false' });
  const evalHead = evalNext([
    [andG(vcmp('phase1', '==', 'holding'), vcmp('dockBusy', '==', false)), ship1.head],
    [andG(vcmp('phase2', '==', 'holding'), vcmp('dockBusy', '==', false)), ship2.head],
    [andG(vcmp('phase1', '==', 'idle'), vcmp('parts', '>', 0)), proc1.head],
    [andG(vcmp('phase2', '==', 'idle'), vcmp('parts', '>', 0)), proc2.head],
  ], cSync1);
  b.w('coord', evalHead, { event: evaluate });

  b.w('start', 'coord');
  return b.done();
}

function referenceSolution(levelId: number): EditorGraph {
  switch (levelId) {
    case 61: return ref61();
    case 62: return ref62();
    case 63: return ref63();
    case 64: return ref64();
    case 65: return ref65();
    case 66: return ref66();
    case 67: return ref67();
    case 68: return ref68();
    case 69: return ref69();
    case 70: return ref70();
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

describe('Certification 07 solvability', () => {
  for (let id = 61; id <= 70; id += 1) {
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

describe('alternate topologies (§2.2)', () => {
  it('Level 67 decrementing on sort expiry (not entry) also passes', () => {
    const level = getLevel(67)!;
    // Queues decrement when a sort COMPLETES; a misrouted bag was never
    // decremented, so recheck simply alarms and the hub re-sorts it.
    const b = mk();
    const evaluate = 'evaluate';
    b.state('hub', 'Hub');
    b.state('idle', 'Idle', sets(['chuteALamp', false], ['chuteBLamp', false], ['chuteCLamp', false], ['alarmLamp', false]));
    b.state('sortA', 'Sort A', [...sets(['chuteALamp', true], ['chuteBLamp', false], ['chuteCLamp', false], ['alarmLamp', false]), startT('sort', 10)]);
    b.state('sortB', 'Sort B', [...sets(['chuteBLamp', true], ['chuteALamp', false], ['chuteCLamp', false], ['alarmLamp', false]), startT('sort', 10)]);
    b.state('sortC', 'Sort C', [...sets(['chuteCLamp', true], ['chuteALamp', false], ['chuteBLamp', false], ['alarmLamp', false]), startT('sort', 10)]);
    b.state('recheckA', 'Recheck A', [...sets(['alarmLamp', true], ['chuteALamp', false], ['chuteBLamp', false], ['chuteCLamp', false]), cancelT('sort'), startT('recheck', 8)]);
    b.state('recheckB', 'Recheck B', [...sets(['alarmLamp', true], ['chuteALamp', false], ['chuteBLamp', false], ['chuteCLamp', false]), cancelT('sort'), startT('recheck', 8)]);
    b.state('recheckC', 'Recheck C', [...sets(['alarmLamp', true], ['chuteALamp', false], ['chuteBLamp', false], ['chuteCLamp', false]), cancelT('sort'), startT('recheck', 8)]);
    const all = ['hub', 'idle', 'sortA', 'sortB', 'sortC', 'recheckA', 'recheckB', 'recheckC'];
    const incFor = (q: string) => {
      const p = b.acts([incVar(q), emitEv(evaluate)], 'Queue bag');
      b.w(p.tail, 'hub');
      return p.head;
    };
    const cA = b.cond(pcmp('dest', '==', 'A'), 'Dest A?');
    const cB = b.cond(pcmp('dest', '==', 'B'), 'Dest B?');
    const justEval = b.acts([emitEv(evaluate)], 'Re-evaluate');
    b.w(justEval.tail, 'hub');
    for (const s of all) b.w(s, cA, { event: 'bagArrived' });
    b.w(cA, incFor('qA'), { branch: 'true' }); b.w(cA, cB, { branch: 'false' });
    b.w(cB, incFor('qB'), { branch: 'true' }); b.w(cB, incFor('qC'), { branch: 'false' });
    // Sort completion decrements; other expiries just re-evaluate.
    const doneSort = (from: string, q: string) => {
      const p = b.acts([decVar(q), emitEv(evaluate)], 'Bag sorted');
      b.w(from, p.head, { event: 'timerExpired' });
      b.w(p.tail, 'hub');
    };
    doneSort('sortA', 'qA'); doneSort('sortB', 'qB'); doneSort('sortC', 'qC');
    for (const s of ['hub', 'idle', 'recheckA', 'recheckB', 'recheckC']) b.w(s, justEval.head, { event: 'timerExpired' });
    b.w('sortA', 'recheckA', { event: 'misrouteDetected' });
    b.w('sortB', 'recheckB', { event: 'misrouteDetected' });
    b.w('sortC', 'recheckC', { event: 'misrouteDetected' });
    for (const s of ['hub', 'idle', 'recheckA', 'recheckB', 'recheckC']) b.w(s, justEval.head, { event: 'misrouteDetected' });
    for (const s of all.slice(1)) b.w(s, 'hub', { event: evaluate });
    const cQA = b.cond(vcmp('qA', '>', 0), 'A queued?');
    const cQB = b.cond(vcmp('qB', '>', 0), 'B queued?');
    const cQC = b.cond(vcmp('qC', '>', 0), 'C queued?');
    b.w('hub', cQA, { event: evaluate });
    b.w(cQA, 'sortA', { branch: 'true' }); b.w(cQA, cQB, { branch: 'false' });
    b.w(cQB, 'sortB', { branch: 'true' }); b.w(cQB, cQC, { branch: 'false' });
    b.w(cQC, 'sortC', { branch: 'true' }); b.w(cQC, 'idle', { branch: 'false' });
    b.w('start', 'idle');
    const result = verify(level, b.done());
    expect(result.passed).toBe(true);
    expect(result.requirementResults.filter((r) => !r.passed)).toEqual([]);
  });

  it('Level 69 single-state lamp-sync design also passes', () => {
    const level = getLevel(69)!;
    const b = mk();
    const evaluate = 'evaluate';
    b.state('ctrl', 'Controller');
    const justEval = b.acts([emitEv(evaluate)], 'Re-evaluate');
    b.w(justEval.tail, 'ctrl');
    const zoneChain = (event: string, build: (zone: string) => string) => {
      const heads = ['A', 'B', 'C'].map((z) => build(z));
      const cA = b.cond(pcmp('zone', '==', 'A'), 'Zone A?');
      const cB = b.cond(pcmp('zone', '==', 'B'), 'Zone B?');
      b.w('ctrl', cA, { event });
      b.w(cA, heads[0], { branch: 'true' }); b.w(cA, cB, { branch: 'false' });
      b.w(cB, heads[1], { branch: 'true' }); b.w(cB, heads[2], { branch: 'false' });
    };
    zoneChain('zoneCall', (z) => {
      const cOn = b.cond(pcmp('active', '==', true), 'Calling?');
      const on = b.acts([setVar(`demand${z}`, true), emitEv(evaluate)], `Demand ${z} on`);
      const off = b.acts([setVar(`demand${z}`, false), emitEv(evaluate)], `Demand ${z} off`);
      b.w(on.tail, 'ctrl'); b.w(off.tail, 'ctrl');
      b.w(cOn, on.head, { branch: 'true' }); b.w(cOn, off.head, { branch: 'false' });
      return cOn;
    });
    zoneChain('sensorFailed', (z) => {
      const p = b.acts([setVar(`fault${z}`, true), setOut(`fault${z}Lamp`, true), emitEv(evaluate)], `Sensor ${z} failed`);
      b.w(p.tail, 'ctrl');
      return p.head;
    });
    zoneChain('sensorRepaired', (z) => {
      const p = b.acts([setVar(`fault${z}`, false), setOut(`fault${z}Lamp`, false), emitEv(evaluate)], `Sensor ${z} repaired`);
      b.w(p.tail, 'ctrl');
      return p.head;
    });
    // Lamp sync: each evaluate re-derives every lamp from eligibility. No emit
    // loops — the chain ends back at the same state.
    const e = (z: string): GuardExpr => andG(vcmp(`demand${z}`, '==', true), vcmp(`fault${z}`, '==', false));
    const notE = (z: string): GuardExpr => ({ kind: 'not', expr: e(z) });
    const setLamp = (output: string, value: boolean, next: string) => {
      const p = b.act(setOut(output, value), `Set ${output}`);
      b.w(p, next);
      return p;
    };
    const cW = b.cond(andG(e('A'), e('B'), e('C')), 'All eligible?');
    const wOn = setLamp('waitLamp', true, 'ctrl');
    const wOff = setLamp('waitLamp', false, 'ctrl');
    b.w(cW, wOn, { branch: 'true' }); b.w(cW, wOff, { branch: 'false' });
    const cHC = b.cond(andG(e('C'), orG(notE('A'), notE('B'))), 'C heated?');
    const hCOn = setLamp('heatCLamp', true, cW);
    const hCOff = setLamp('heatCLamp', false, cW);
    b.w(cHC, hCOn, { branch: 'true' }); b.w(cHC, hCOff, { branch: 'false' });
    const cHB = b.cond(e('B'), 'B heated?');
    const hBOn = setLamp('heatBLamp', true, cHC);
    const hBOff = setLamp('heatBLamp', false, cHC);
    b.w(cHB, hBOn, { branch: 'true' }); b.w(cHB, hBOff, { branch: 'false' });
    const cHA = b.cond(e('A'), 'A heated?');
    const hAOn = setLamp('heatALamp', true, cHB);
    const hAOff = setLamp('heatALamp', false, cHB);
    b.w(cHA, hAOn, { branch: 'true' }); b.w(cHA, hAOff, { branch: 'false' });
    b.w('ctrl', cHA, { event: evaluate });
    b.w('start', 'ctrl');
    const result = verify(level, b.done());
    expect(result.passed).toBe(true);
    expect(result.requirementResults.filter((r) => !r.passed)).toEqual([]);
  });
});

describe('interlock violations fail safety (§12.2)', () => {
  it('a station lamp lit without a booking fails inspection', () => {
    const level = getLevel(64)!;
    // Station 1's lamp lights but the booking flag is never set.
    const reckless = G(
      [
        N.start(),
        N.state('idle', 'Idle', sets(['st1Lamp', false], ['st2Lamp', false])),
        N.state('s1', 'Station 1', sets(['st1Lamp', true])),
      ],
      [
        E('start', 'idle'),
        E('idle', 's1', { event: 'itemArrived' }),
      ],
    );
    const result = verify(level, reckless);
    expect(result.safetyViolation).toBe(true);
    expect(result.passed).toBe(false);
    expect(result.score).toBeLessThan(500);
  });
});
