import { describe, expect, it } from 'vitest';
import { compileGraph } from '../fsm/compiler/compile';
import { getLevel } from '../levels';
import type { LevelDef } from '../levels/types';
import { verifyMachine } from './verifier/verifier';
import type { EditorGraph, FSMAction } from '../fsm/model/types';
import { pcmp, vcmp, sets, incVar, setVar, startT, cancelT, mk, referenceSolution } from './solutions/cert09';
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
