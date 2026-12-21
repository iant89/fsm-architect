import { describe, expect, it } from 'vitest';
import { compileGraph } from '../fsm/compiler/compile';
import { getLevel } from '../levels';
import type { LevelDef } from '../levels/types';
import type { EditorGraph, FSMAction } from '../fsm/model/types';
import { verifyMachine } from './verifier/verifier';
import { setOut } from '../test-helpers';
import { pcmp, vcmp, andG, sets, incVar, decVar, setVar, emitEv, mk, referenceSolution } from './solutions/cert08';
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
