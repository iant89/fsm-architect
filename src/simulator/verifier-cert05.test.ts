import { describe, expect, it } from 'vitest';
import { compileGraph } from '../fsm/compiler/compile';
import { getLevel } from '../levels';
import type { LevelDef } from '../levels/types';
import type { EditorGraph, FSMAction, GuardExpr, Scalar, CmpOp } from '../fsm/model/types';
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

/** Entry actions setting a batch of outputs at once. */
const sets = (...pairs: [string, boolean][]) => pairs.map(([o, v]) => setOut(o, v));
const incVar = (variable: string, by = 1): FSMAction => ({ kind: 'increment', variable, by });
const decVar = (variable: string, by = 1): FSMAction => ({ kind: 'decrement', variable, by });
const setVar = (variable: string, value: Scalar): FSMAction => ({ kind: 'setVar', variable, value });
const emitEv = (event: string): FSMAction => ({ kind: 'emit', event });

/*
 * NOTE on reference topology: guards on one folded transition are evaluated
 * before that transition's path actions run, so a condition never sees an
 * update made earlier on the SAME transition. References therefore land
 * counter updates via path actions that emit an internal event back into a
 * resting state, and branch on the variable in the follow-up transition.
 */

/* Reference solutions for Certification 05. */

function referenceSolution(levelId: number): EditorGraph {
  switch (levelId) {
    case 41:
      return G(
        [
          N.start(),
          N.state('idle', 'Idle', [...sets(['readyLamp', false], ['vendLamp', false], ['changeLamp', false]), setVar('balance', 0)]),
          N.state('credited', 'Credited', sets(['readyLamp', false])),
          N.condition('chkCoin', pcmp('amount', '==', 2), '2-credit coin?'),
          N.action('inc1', incVar('balance', 1), 'Add 1 credit'),
          N.action('inc2', incVar('balance', 2), 'Add 2 credits'),
          N.action('emitCounted', emitEv('creditCounted'), 'Recheck credit'),
          N.condition('chkBal', vcmp('balance', '>=', 3), 'Credit ≥ 3?'),
          N.state('ready', 'Ready', sets(['readyLamp', true])),
          N.state('vending', 'Vending', [...sets(['vendLamp', true], ['readyLamp', false]), decVar('balance', 3)]),
          N.condition('chkChange', vcmp('balance', '>', 0), 'Change owed?'),
          N.state('returning', 'Returning change', sets(['changeLamp', true], ['vendLamp', false], ['readyLamp', false])),
        ],
        [
          E('start', 'idle'),
          E('idle', 'chkCoin', { event: 'coinInserted' }),
          E('credited', 'chkCoin', { event: 'coinInserted' }),
          E('ready', 'chkCoin', { event: 'coinInserted' }),
          E('chkCoin', 'inc2', { branch: 'true' }),
          E('chkCoin', 'inc1', { branch: 'false' }),
          E('inc1', 'emitCounted'),
          E('inc2', 'emitCounted'),
          E('emitCounted', 'credited'),
          E('credited', 'chkBal', { event: 'creditCounted' }),
          E('chkBal', 'ready', { branch: 'true' }),
          E('chkBal', 'credited', { branch: 'false' }),
          E('credited', 'credited', { event: 'selectItem' }),
          E('ready', 'vending', { event: 'selectItem' }),
          E('vending', 'chkChange', { event: 'vendComplete' }),
          E('chkChange', 'returning', { branch: 'true' }),
          E('chkChange', 'idle', { branch: 'false' }),
          E('credited', 'returning', { event: 'cancelPressed' }),
          E('ready', 'returning', { event: 'cancelPressed' }),
          E('returning', 'idle', { event: 'changeCollected' }),
        ],
      );
    case 42: {
      const stage = (n: number, digit: number): GuardExpr => ({
        kind: 'and',
        exprs: [vcmp('progress', '==', n), pcmp('digit', '==', digit)],
      });
      return G(
        [
          N.start(),
          N.state('locked', 'Locked', sets(['lockedLamp', true], ['unlockedLamp', false])),
          N.condition('chk1', stage(0, 3), 'Stage 0 · digit 3?'),
          N.action('setP1', setVar('progress', 1), 'Progress = 1'),
          N.condition('chk2', stage(1, 1), 'Stage 1 · digit 1?'),
          N.action('setP2', setVar('progress', 2), 'Progress = 2'),
          N.condition('chk3', stage(2, 4), 'Stage 2 · digit 4?'),
          N.action('resetP', setVar('progress', 0), 'Reset progress'),
          N.state('unlocked', 'Unlocked', [...sets(['unlockedLamp', true], ['lockedLamp', false]), setVar('progress', 0)]),
        ],
        [
          E('start', 'locked'),
          E('locked', 'chk1', { event: 'digitEntered' }),
          E('chk1', 'setP1', { branch: 'true' }),
          E('chk1', 'chk2', { branch: 'false' }),
          E('setP1', 'locked'),
          E('chk2', 'setP2', { branch: 'true' }),
          E('chk2', 'chk3', { branch: 'false' }),
          E('setP2', 'locked'),
          E('chk3', 'unlocked', { branch: 'true' }),
          E('chk3', 'resetP', { branch: 'false' }),
          E('resetP', 'locked'),
          E('unlocked', 'unlocked', { event: 'digitEntered' }),
          E('unlocked', 'locked', { event: 'lockPressed' }),
        ],
      );
    }
    case 43:
      return G(
        [
          N.start(),
          N.state('counting', 'Counting', sets(['vacantLamp', true], ['fullLamp', false])),
          N.action('inc', incVar('occupied', 1), 'Car enters'),
          N.action('dec', decVar('occupied', 1), 'Car leaves'),
          N.action('emitCounted', emitEv('counted'), 'Recheck capacity'),
          N.condition('chkFull', vcmp('occupied', '>=', 3), 'Full?'),
          N.state('full', 'Full', sets(['fullLamp', true], ['vacantLamp', false])),
        ],
        [
          E('start', 'counting'),
          E('counting', 'inc', { event: 'vehicleArrived' }),
          E('inc', 'emitCounted'),
          E('emitCounted', 'counting'),
          E('counting', 'chkFull', { event: 'counted' }),
          E('chkFull', 'full', { branch: 'true' }),
          E('chkFull', 'counting', { branch: 'false' }),
          E('full', 'full', { event: 'vehicleArrived' }),
          E('counting', 'dec', { event: 'vehicleDeparted' }),
          E('full', 'dec', { event: 'vehicleDeparted' }),
          E('dec', 'emitCounted'),
        ],
      );
    case 44:
      return G(
        [
          N.start(),
          N.state('idle', 'Idle', [...sets(['fillingLamp', false], ['targetLamp', false]), setVar('dispensed', 0)]),
          N.state('filling', 'Filling', sets(['fillingLamp', true], ['targetLamp', false])),
          N.action('inc', incVar('dispensed', 1), 'Dispense one'),
          N.action('emitCounted', emitEv('counted'), 'Recheck target'),
          N.condition('chkTarget', vcmp('dispensed', '>=', 5), 'Target 5?'),
          N.state('done', 'Done', sets(['fillingLamp', false], ['targetLamp', true])),
        ],
        [
          E('start', 'idle'),
          E('idle', 'filling', { event: 'startFill' }),
          E('idle', 'idle', { event: 'dispensePulse' }),
          E('filling', 'inc', { event: 'dispensePulse' }),
          E('inc', 'emitCounted'),
          E('emitCounted', 'filling'),
          E('filling', 'chkTarget', { event: 'counted' }),
          E('chkTarget', 'done', { branch: 'true' }),
          E('chkTarget', 'filling', { branch: 'false' }),
          E('filling', 'idle', { event: 'stopPressed' }),
          E('done', 'done', { event: 'dispensePulse' }),
          E('done', 'idle', { event: 'resetPressed' }),
        ],
      );
    case 45:
      return G(
        [
          N.start(),
          N.condition('chkStock', vcmp('stock', '>', 0), 'Stock > 0?'),
          N.state('ready', 'Ready', sets(['readyLamp', true], ['emptyLamp', false], ['dispenseLamp', false])),
          N.state('empty', 'Empty', sets(['emptyLamp', true], ['readyLamp', false], ['dispenseLamp', false])),
          N.state('boot', 'Boot', [emitEv('checkStock')]),
          N.state('dispensing', 'Dispensing', [setOut('dispenseLamp', true), decVar('stock', 1)]),
          N.action('restock', incVar('stock', 2), 'Restock +2'),
          N.action('emitRestocked', emitEv('restocked'), 'Recheck stock'),
        ],
        [
          E('start', 'boot'),
          E('boot', 'chkStock', { event: 'checkStock' }),
          E('chkStock', 'ready', { branch: 'true' }),
          E('chkStock', 'empty', { branch: 'false' }),
          E('ready', 'dispensing', { event: 'requestItem' }),
          E('dispensing', 'chkStock', { event: 'itemTaken' }),
          E('empty', 'empty', { event: 'requestItem' }),
          E('ready', 'restock', { event: 'restockPressed' }),
          E('empty', 'restock', { event: 'restockPressed' }),
          E('restock', 'emitRestocked'),
          E('emitRestocked', 'ready'),
          E('ready', 'chkStock', { event: 'restocked' }),
        ],
      );
    case 46:
      return G(
        [
          N.start(),
          N.state('login', 'Login', sets(['welcomeLamp', false], ['lockedLamp', false])),
          N.condition('chkOk', pcmp('success', '==', true), 'Credentials valid?'),
          N.action('incFail', incVar('failures', 1), 'Count failure'),
          N.action('emitCounted', emitEv('failureCounted'), 'Recheck limit'),
          N.condition('chkLimit', vcmp('failures', '>=', 3), 'Failures ≥ 3?'),
          N.state('welcome', 'Welcome', [...sets(['welcomeLamp', true], ['lockedLamp', false]), setVar('failures', 0)]),
          N.state('locked', 'Locked', sets(['lockedLamp', true], ['welcomeLamp', false])),
          N.action('resetFail', setVar('failures', 0), 'Clear failures'),
        ],
        [
          E('start', 'login'),
          E('login', 'chkOk', { event: 'loginAttempt' }),
          E('chkOk', 'welcome', { branch: 'true' }),
          E('chkOk', 'incFail', { branch: 'false' }),
          E('incFail', 'emitCounted'),
          E('emitCounted', 'login'),
          E('login', 'chkLimit', { event: 'failureCounted' }),
          E('chkLimit', 'locked', { branch: 'true' }),
          E('chkLimit', 'login', { branch: 'false' }),
          E('welcome', 'login', { event: 'logout' }),
          E('locked', 'locked', { event: 'loginAttempt' }),
          E('locked', 'resetFail', { event: 'unlockPressed' }),
          E('resetFail', 'login'),
        ],
      );
    case 47:
      return G(
        [
          N.start(),
          N.state('idle', 'Idle', sets(['runningLamp', false], ['doneLamp', false])),
          N.state('producing', 'Producing', sets(['runningLamp', true], ['doneLamp', false])),
          N.action('inc', incVar('produced', 1), 'Unit complete'),
          N.action('emitCounted', emitEv('unitCounted'), 'Recheck target'),
          N.condition('chkTarget', vcmp('produced', '>=', 4), 'Target 4?'),
          N.state('reached', 'Target reached', sets(['runningLamp', false], ['doneLamp', true])),
          N.action('resetCount', setVar('produced', 0), 'Reset counter'),
        ],
        [
          E('start', 'idle'),
          E('idle', 'producing', { event: 'startProduction' }),
          E('idle', 'idle', { event: 'unitCompleted' }),
          E('producing', 'inc', { event: 'unitCompleted' }),
          E('inc', 'emitCounted'),
          E('emitCounted', 'producing'),
          E('producing', 'chkTarget', { event: 'unitCounted' }),
          E('chkTarget', 'reached', { branch: 'true' }),
          E('chkTarget', 'producing', { branch: 'false' }),
          E('producing', 'idle', { event: 'stopProduction' }),
          E('reached', 'reached', { event: 'unitCompleted' }),
          E('reached', 'resetCount', { event: 'resetPressed' }),
          E('resetCount', 'idle'),
        ],
      );
    case 48:
      return G(
        [
          N.start(),
          N.state('idle', 'Idle', [...sets(['fuelingLamp', false], ['stoppedLamp', false], ['fullLamp', false]), setVar('volume', 0), setVar('paid', 0)]),
          N.action('addPay', incVar('paid', 5), 'Add 5 credits'),
          N.state('holding', 'Holding credit', sets(['fuelingLamp', false])),
          N.state('fueling', 'Fueling', sets(['fuelingLamp', true])),
          N.condition('chkPay', vcmp('paid', '>', 0), 'Credit left?'),
          N.action('incVol', incVar('volume', 1), 'Dispense 1 unit'),
          N.action('decPay', decVar('paid', 1), 'Spend 1 credit'),
          N.action('emitDispensed', emitEv('unitDispensed'), 'Recheck tank'),
          N.condition('chkCap', vcmp('volume', '>=', 12), 'Tank full?'),
          N.state('stoppedPaid', 'Stopped — paid up', sets(['fuelingLamp', false], ['stoppedLamp', true], ['fullLamp', false])),
          N.state('stoppedFull', 'Stopped — full', sets(['fuelingLamp', false], ['stoppedLamp', true], ['fullLamp', true])),
        ],
        [
          E('start', 'idle'),
          E('idle', 'addPay', { event: 'insertPayment' }),
          E('addPay', 'holding'),
          E('holding', 'addPay', { event: 'insertPayment' }),
          E('holding', 'fueling', { event: 'startFueling' }),
          E('idle', 'fueling', { event: 'startFueling' }),
          E('fueling', 'chkPay', { event: 'pulseDelivered' }),
          E('chkPay', 'stoppedPaid', { branch: 'false' }),
          E('chkPay', 'incVol', { branch: 'true' }),
          E('incVol', 'decPay'),
          E('decPay', 'emitDispensed'),
          E('emitDispensed', 'fueling'),
          E('fueling', 'chkCap', { event: 'unitDispensed' }),
          E('chkCap', 'stoppedFull', { branch: 'true' }),
          E('chkCap', 'fueling', { branch: 'false' }),
          E('fueling', 'stoppedPaid', { event: 'stopFueling' }),
          E('stoppedPaid', 'stoppedPaid', { event: 'pulseDelivered' }),
          E('stoppedFull', 'stoppedFull', { event: 'pulseDelivered' }),
          E('stoppedPaid', 'idle', { event: 'nozzleReturned' }),
          E('stoppedFull', 'idle', { event: 'nozzleReturned' }),
        ],
      );
    case 49:
      return G(
        [
          N.start(),
          N.state('collecting', 'Collecting', sets(['collectLamp', true], ['alertLamp', false])),
          N.condition('chkVal2', pcmp('value', '==', 2), 'Reading 2?'),
          N.action('decB', decVar('balance', 1), 'Balance −1'),
          N.condition('chkVal4', pcmp('value', '==', 4), 'Reading 4?'),
          N.action('incB', incVar('balance', 1), 'Balance +1'),
          N.action('count', incVar('readings', 1), 'Count reading'),
          N.action('emitCounted', emitEv('readingCounted'), 'Recheck average'),
          N.condition('chkAvg', { kind: 'and', exprs: [vcmp('readings', '>=', 3), vcmp('balance', '>', 0)] }, 'Average > 3?'),
          N.state('triggered', 'Triggered', sets(['alertLamp', true], ['collectLamp', false])),
          N.action('resetBal', setVar('balance', 0), 'Balance = 0'),
          N.action('resetCount', setVar('readings', 0), 'Count = 0'),
        ],
        [
          E('start', 'collecting'),
          E('collecting', 'chkVal2', { event: 'readingReceived' }),
          E('chkVal2', 'decB', { branch: 'true' }),
          E('chkVal2', 'chkVal4', { branch: 'false' }),
          E('chkVal4', 'incB', { branch: 'true' }),
          E('chkVal4', 'count', { branch: 'false' }),
          E('decB', 'count'),
          E('incB', 'count'),
          E('count', 'emitCounted'),
          E('emitCounted', 'collecting'),
          E('collecting', 'chkAvg', { event: 'readingCounted' }),
          E('chkAvg', 'triggered', { branch: 'true' }),
          E('chkAvg', 'collecting', { branch: 'false' }),
          E('triggered', 'triggered', { event: 'readingReceived' }),
          E('collecting', 'resetBal', { event: 'resetPressed' }),
          E('triggered', 'resetBal', { event: 'resetPressed' }),
          E('resetBal', 'resetCount'),
          E('resetCount', 'collecting'),
        ],
      );
    case 50:
      return G(
        [
          N.start(),
          N.condition('chkStock', vcmp('stock', '>', 0), 'Stock > 0?'),
          N.state('stocked', 'Stocked', sets(['readyLamp', true], ['shortageLamp', false])),
          N.state('shortage', 'Shortage', sets(['shortageLamp', true], ['readyLamp', false])),
          N.state('boot', 'Boot', [emitEv('checkStock')]),
          N.action('decStock', decVar('stock', 1), 'Pick 1 unit'),
          N.action('emitChanged', emitEv('stockChanged'), 'Recheck stock'),
          N.action('incShort', incVar('shortages', 1), 'Book shortage'),
          N.action('addStock', incVar('stock', 3), 'Delivery +3'),
          N.action('clearShort', setVar('shortages', 0), 'Clear shortages'),
        ],
        [
          E('start', 'boot'),
          E('boot', 'chkStock', { event: 'checkStock' }),
          E('chkStock', 'stocked', { branch: 'true' }),
          E('chkStock', 'shortage', { branch: 'false' }),
          E('stocked', 'decStock', { event: 'orderReceived' }),
          E('decStock', 'emitChanged'),
          E('emitChanged', 'stocked'),
          E('stocked', 'chkStock', { event: 'stockChanged' }),
          E('shortage', 'incShort', { event: 'orderReceived' }),
          E('incShort', 'shortage'),
          E('stocked', 'addStock', { event: 'stockDelivered' }),
          E('shortage', 'addStock', { event: 'stockDelivered' }),
          E('addStock', 'emitChanged'),
          E('stocked', 'clearShort', { event: 'reconcilePressed' }),
          E('shortage', 'clearShort', { event: 'reconcilePressed' }),
          E('clearShort', 'chkStock'),
        ],
      );
    default:
      throw new Error(`no reference for level ${levelId}`);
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

describe('Certification 05 solvability', () => {
  for (let id = 41; id <= 50; id += 1) {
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
  it('Level 43 capacity checked before counting also passes', () => {
    const level = getLevel(43)!;
    // Capacity is tested on arrival (before incrementing) as well as after.
    const alt = G(
      [
        N.start(),
        N.state('counting', 'Counting', sets(['vacantLamp', true], ['fullLamp', false])),
        N.condition('chkPre', vcmp('occupied', '>=', 3), 'Already full?'),
        N.action('inc', incVar('occupied', 1), 'Car enters'),
        N.action('dec', decVar('occupied', 1), 'Car leaves'),
        N.action('emitCounted', emitEv('counted'), 'Recheck capacity'),
        N.condition('chkPost', vcmp('occupied', '>=', 3), 'Full now?'),
        N.state('full', 'Full', sets(['fullLamp', true], ['vacantLamp', false])),
      ],
      [
        E('start', 'counting'),
        E('counting', 'chkPre', { event: 'vehicleArrived' }),
        E('chkPre', 'full', { branch: 'true' }),
        E('chkPre', 'inc', { branch: 'false' }),
        E('inc', 'emitCounted'),
        E('emitCounted', 'counting'),
        E('counting', 'chkPost', { event: 'counted' }),
        E('chkPost', 'full', { branch: 'true' }),
        E('chkPost', 'counting', { branch: 'false' }),
        E('full', 'full', { event: 'vehicleArrived' }),
        E('counting', 'dec', { event: 'vehicleDeparted' }),
        E('full', 'dec', { event: 'vehicleDeparted' }),
        E('dec', 'emitCounted'),
      ],
    );
    const result = verify(level, alt);
    expect(result.passed).toBe(true);
    expect(result.requirementResults.filter((r) => !r.passed)).toEqual([]);
  });

  it('Level 46 failure count encoded in prompt states also passes', () => {
    const level = getLevel(46)!;
    // Counting lives in the states (Prompt0/1/2), mirrored into the
    // failures variable by entry actions so totals still land correctly.
    const prompt = (id: string, name: string, entry: FSMAction) =>
      N.state(id, name, [setOut('welcomeLamp', false), setOut('lockedLamp', false), entry]);
    const alt = G(
      [
        N.start(),
        prompt('prompt0', 'Prompt · 0 fails', setVar('failures', 0)),
        prompt('prompt1', 'Prompt · 1 fail', incVar('failures', 1)),
        prompt('prompt2', 'Prompt · 2 fails', incVar('failures', 1)),
        N.condition('chkOk0', pcmp('success', '==', true), 'Valid?'),
        N.condition('chkOk1', pcmp('success', '==', true), 'Valid?'),
        N.condition('chkOk2', pcmp('success', '==', true), 'Valid?'),
        N.state('welcome', 'Welcome', [...sets(['welcomeLamp', true], ['lockedLamp', false]), setVar('failures', 0)]),
        N.state('locked', 'Locked', [...sets(['lockedLamp', true], ['welcomeLamp', false]), incVar('failures', 1)]),
        N.state('lockedAck', 'Locked'),
      ],
      [
        E('start', 'prompt0'),
        E('prompt0', 'chkOk0', { event: 'loginAttempt' }),
        E('chkOk0', 'welcome', { branch: 'true' }),
        E('chkOk0', 'prompt1', { branch: 'false' }),
        E('prompt1', 'chkOk1', { event: 'loginAttempt' }),
        E('chkOk1', 'welcome', { branch: 'true' }),
        E('chkOk1', 'prompt2', { branch: 'false' }),
        E('prompt2', 'chkOk2', { event: 'loginAttempt' }),
        E('chkOk2', 'welcome', { branch: 'true' }),
        E('chkOk2', 'locked', { branch: 'false' }),
        E('welcome', 'prompt0', { event: 'logout' }),
        E('locked', 'lockedAck', { event: 'loginAttempt' }),
        E('lockedAck', 'lockedAck', { event: 'loginAttempt' }),
        E('locked', 'prompt0', { event: 'unlockPressed' }),
        E('lockedAck', 'prompt0', { event: 'unlockPressed' }),
      ],
    );
    const result = verify(level, alt);
    expect(result.passed).toBe(true);
    expect(result.requirementResults.filter((r) => !r.passed)).toEqual([]);
  });
});

describe('threshold violations fail safety (§12.2)', () => {
  it('a filler that never checks its target fails inspection', () => {
    const level = getLevel(44)!;
    const reckless = G(
      [
        N.start(),
        N.state('idle', 'Idle', [...sets(['fillingLamp', false], ['targetLamp', false]), setVar('dispensed', 0)]),
        // Counts on entry, self-loops forever — the target check is missing.
        N.state('filling', 'Filling', [setOut('fillingLamp', true), incVar('dispensed', 1)]),
      ],
      [
        E('start', 'idle'),
        E('idle', 'filling', { event: 'startFill' }),
        E('idle', 'idle', { event: 'dispensePulse' }),
        E('filling', 'filling', { event: 'dispensePulse' }),
        E('filling', 'idle', { event: 'stopPressed' }),
      ],
    );
    const result = verify(level, reckless);
    expect(result.safetyViolation).toBe(true);
    expect(result.passed).toBe(false);
    expect(result.score).toBeLessThan(500);
  });
});
