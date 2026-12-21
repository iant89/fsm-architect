import { describe, expect, it } from 'vitest';
import { compileGraph } from '../fsm/compiler/compile';
import { getLevel } from '../levels';
import type { LevelDef } from '../levels/types';
import type { EditorGraph } from '../fsm/model/types';
import { verifyMachine } from './verifier/verifier';
import { E, G, N, setOut } from '../test-helpers';
import { referenceSolution } from './solutions/cert01';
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

describe('Certification 01 solvability (spec §19 Phase 4 gate)', () => {
  for (let id = 1; id <= 10; id += 1) {
    it(`Level ${id} reference machine passes its contract`, () => {
      const level = getLevel(id)!;
      const result = verify(level, referenceSolution(id));
      const failures = result.requirementResults.filter((r) => !r.passed);
      expect(failures.map((f) => `${f.scenario} :: ${f.requirement.id} :: ${f.detail}`)).toEqual([]);
      expect(result.passed).toBe(true);
      expect(result.score).toBeGreaterThanOrEqual(700);
    });
  }

  it('Level 1 reference machine earns a Master Engineer score', () => {
    const result = verify(getLevel(1)!, referenceSolution(1));
    expect(result.score).toBeGreaterThanOrEqual(950);
    expect(result.medal).toBe('Master Engineer');
  });
});

describe('behavioral equivalence — alternate topologies pass (§2.2)', () => {
  it('Level 1 via Action nodes (instead of entry actions) also passes', () => {
    const level = getLevel(1)!;
    const alt = G(
      [
        N.start(),
        N.state('idle', 'Idle'),
        N.action('turnOn', setOut('light', true), 'Lamp on'),
        N.state('held', 'Held'),
        N.action('turnOff', setOut('light', false), 'Lamp off'),
      ],
      [
        E('start', 'idle'),
        E('idle', 'turnOn', { event: 'switchPressed' }),
        E('turnOn', 'held'),
        E('held', 'turnOff', { event: 'switchReleased' }),
        E('turnOff', 'idle'),
        E('held', 'held', { event: 'switchPressed' }),
      ],
    );
    const result = verify(level, alt);
    expect(result.passed).toBe(true);
  });

  it('Level 10 routed through a Condition node also passes', () => {
    const level = getLevel(10)!;
    const alt = G(
      [
        N.start(),
        N.state('stopped', 'Stopped', [setOut('conveyorRunning', false)]),
        N.condition('running?', {
          kind: 'cmp',
          target: 'output',
          name: 'conveyorRunning',
          op: '==',
          value: true,
        }),
        N.state('running', 'Running', [setOut('conveyorRunning', true)]),
      ],
      [
        E('start', 'stopped'),
        E('stopped', 'running?', { event: 'startPressed' }),
        E('running?', 'running', { branch: 'false' }),
        E('running?', 'running', { branch: 'true' }),
        E('running', 'running?', { event: 'startPressed' }),
        E('running', 'stopped', { event: 'stopPressed' }),
        E('stopped', 'stopped', { event: 'stopPressed' }),
      ],
    );
    const result = verify(level, alt);
    expect(result.passed).toBe(true);
  });
});

describe('faulty machines fail with diagnostic-only feedback (§2.3, §10.5)', () => {
  it('an empty Level 1 machine fails and names the violated requirement', () => {
    const level = getLevel(1)!;
    const broken = G([N.start(), N.state('idle', 'Idle')], [E('start', 'idle')]);
    const result = verify(level, broken);
    expect(result.passed).toBe(false);
    const failed = result.requirementResults.find((r) => r.requirement.id === 'l1-on');
    expect(failed?.passed).toBe(false);
    expect(failed?.detail).toContain('Light');
    // Diagnostics never prescribe wiring.
    for (const r of result.requirementResults) {
      expect(r.detail).not.toMatch(/wire|connect .* to/i);
    }
  });

  it('a gate that opens on validation alone fails the sequence contract', () => {
    const level = getLevel(9)!;
    const broken = G(
      [
        N.start(),
        N.state('idle', 'Idle', [setOut('gateOpen', false)]),
        N.state('open', 'Open', [setOut('gateOpen', true)]),
      ],
      [
        E('start', 'idle'),
        E('idle', 'open', { event: 'ticketValidated' }),
        E('open', 'idle', { event: 'vehiclePassed' }),
      ],
    );
    const result = verify(level, broken);
    expect(result.passed).toBe(false);
    const phantom = result.requirementResults.find((r) => r.requirement.id === 'l9-phantom');
    expect(phantom?.passed).toBe(false);
  });

  it('a traffic signal that lights two lamps fails the safety invariant', () => {
    const level = getLevel(4)!;
    const broken = G(
      [
        N.start(),
        N.state('red', 'Red', [setOut('signalRed', true), setOut('signalGreen', false), setOut('signalYellow', false)]),
        N.state('green', 'Green', [setOut('signalGreen', true)]), // forgets to clear red
        N.state('yellow', 'Yellow', [setOut('signalYellow', true), setOut('signalGreen', false), setOut('signalRed', false)]),
      ],
      [
        E('start', 'red'),
        E('red', 'green', { event: 'cycleTick' }),
        E('green', 'yellow', { event: 'cycleTick' }),
        E('yellow', 'red', { event: 'cycleTick' }),
      ],
    );
    const result = verify(level, broken);
    expect(result.passed).toBe(false);
    const safety = result.requirementResults.find((r) => r.requirement.id === 'l4-one');
    expect(safety?.passed).toBe(false);
    expect(safety?.detail).toContain('exactly');
  });
});
