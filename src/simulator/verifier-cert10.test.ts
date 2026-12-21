import { describe, expect, it } from 'vitest';
import { compileGraph } from '../fsm/compiler/compile';
import { getLevel } from '../levels';
import type { LevelDef } from '../levels/types';
import type { EditorGraph, FSMAction } from '../fsm/model/types';
import { verifyMachine } from './verifier/verifier';
import { setOut } from '../test-helpers';
import { pcmp, vcmp, setVar, startT, cancelT, logA, mk, referenceSolution } from './solutions/cert10';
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
