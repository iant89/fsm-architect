import { describe, expect, it } from 'vitest';
import { compileGraph } from '../fsm/compiler/compile';
import { getLevel } from '../levels';
import type { LevelDef } from '../levels/types';
import type { EditorGraph, GuardExpr } from '../fsm/model/types';
import { verifyMachine } from './verifier/verifier';
import { E, G, N, setOut } from '../test-helpers';
import { pcmp, vcmp, andG, orG, sets, incVar, decVar, setVar, startT, cancelT, emitEv, mk, referenceSolution } from './solutions/cert07';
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
