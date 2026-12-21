import { describe, expect, it, beforeEach } from 'vitest';
import { compileGraph } from '../fsm/compiler/compile';
import { getLevel } from '../levels';
import { verifyMachine } from '../simulator/verifier/verifier';
import { loadReferenceSolution } from '../simulator/solutions';
import { useEditorStore } from '../editor/store';
import { consumeCheat, cheatUsesLeft, LIMITED_USES, resetCheatUsage, useCheatStore } from './cheatState';

const st = () => useEditorStore.getState();

describe('cheat menu — cheat state', () => {
  beforeEach(() => {
    resetCheatUsage();
    useCheatStore.setState({ unlimited: false });
  });

  it('limits each cheat to LIMITED_USES uses unless unlimited is on', () => {
    expect(cheatUsesLeft('buildSolution')).toBe(LIMITED_USES);
    for (let i = 0; i < LIMITED_USES; i += 1) {
      expect(consumeCheat('buildSolution')).toBe(true);
    }
    expect(consumeCheat('buildSolution')).toBe(false);
    expect(cheatUsesLeft('buildSolution')).toBe(0);
  });

  it('unlimited cheats bypass the cap', () => {
    useCheatStore.getState().setUnlimited(true);
    for (let i = 0; i < LIMITED_USES + 5; i += 1) {
      expect(consumeCheat('passLevel')).toBe(true);
    }
    expect(cheatUsesLeft('passLevel')).toBe(Infinity);
  });

  it('tracks uses independently per cheat', () => {
    consumeCheat('buildSolution');
    consumeCheat('buildSolution');
    expect(cheatUsesLeft('buildSolution')).toBe(LIMITED_USES - 2);
    expect(cheatUsesLeft('passLevel')).toBe(LIMITED_USES);
  });
});

describe('cheat menu — reference solutions', () => {
  it('lazy-loads a solution for every campaign level and each one compiles cleanly', async () => {
    for (let id = 1; id <= 100; id += 1) {
      const graph = await loadReferenceSolution(id);
      expect(graph, `level ${id}`).not.toBeNull();
      const level = getLevel(id)!;
      const { machine, issues } = compileGraph(graph!, level.catalogs);
      expect(issues.filter((i) => i.severity === 'error'), `level ${id}`).toEqual([]);
      expect(machine, `level ${id}`).not.toBeNull();
    }
  });

  it('a sampled cheat solution passes its level contract with full marks', async () => {
    for (const id of [1, 11, 51, 81, 100]) {
      const graph = (await loadReferenceSolution(id))!;
      const level = getLevel(id)!;
      const { machine } = compileGraph(graph, level.catalogs);
      const result = verifyMachine(machine!, level.scenarios, {
        nodeCount: graph.nodes.length,
        parNodes: level.parNodes,
        passScore: level.passScore,
        hintLevel: 0,
      });
      expect(result.passed, `level ${id} score ${result.score}`).toBe(true);
    }
  });
});

describe('cheat menu — editor store actions', () => {
  beforeEach(() => {
    resetCheatUsage();
    useCheatStore.setState({ unlimited: true });
  });

  it('build-the-solution replaces the canvas with the level reference', async () => {
    st().loadLevel(1);
    const ok = await st().revealSolution();
    expect(ok).toBe(true);
    expect(st().nodes.length).toBeGreaterThan(1);
    expect(st().issues.filter((i) => i.severity === 'error')).toEqual([]);
  });

  it('pass-this-level marks the level passed and clears failures', () => {
    st().loadLevel(2);
    st().cheatPassLevel();
    expect(st().hasStoredFailure).toBe(false);
  });

  it('reveal-all-hints sets hint level to 3', () => {
    st().loadLevel(3);
    st().cheatRevealHints();
    expect(st().hintLevel).toBe(3);
  });
});
