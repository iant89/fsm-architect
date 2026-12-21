import { describe, expect, it } from 'vitest';
import { compileGraph } from '../fsm/compiler/compile';
import { getLevel } from '../levels';
import type { LevelDef } from '../levels/types';
import type { EditorGraph, GuardExpr, Scalar, CmpOp } from '../fsm/model/types';
import { verifyMachine } from './verifier/verifier';
import { E, G, N, setOut } from '../test-helpers';

const pcmp = (name: string, op: CmpOp, value: Scalar): GuardExpr => ({
  kind: 'cmp',
  target: 'payload',
  name,
  op,
  value,
});

/** Entry actions setting a batch of outputs at once. */
const sets = (...pairs: [string, boolean][]) => pairs.map(([o, v]) => setOut(o, v));

/* Reference solutions for Certification 03. */

function referenceSolution(levelId: number): EditorGraph {
  switch (levelId) {
    case 21:
      return G(
        [
          N.start(),
          N.state('idle', 'Idle', sets(['positionerActive', false], ['fillerActive', false], ['releaseActive', false], ['rejectActive', false])),
          N.state('positioning', 'Positioning', sets(['positionerActive', true])),
          N.state('filling', 'Filling', sets(['fillerActive', true], ['positionerActive', false])),
          N.state('verifying', 'Verifying', sets(['fillerActive', false])),
          N.state('releasing', 'Releasing', sets(['releaseActive', true])),
          N.state('rejecting', 'Rejecting', sets(['rejectActive', true], ['releaseActive', false])),
        ],
        [
          E('start', 'idle'),
          E('idle', 'positioning', { event: 'bottleDetected' }),
          E('positioning', 'filling', { event: 'bottlePositioned' }),
          E('filling', 'verifying', { event: 'fillComplete' }),
          E('verifying', 'releasing', { event: 'levelPassed' }),
          E('verifying', 'rejecting', { event: 'levelFailed' }),
          E('releasing', 'idle', { event: 'bottleReleased' }),
          E('rejecting', 'idle', { event: 'bottleReleased' }),
        ],
      );
    case 22:
      return G(
        [
          N.start(),
          N.state('idle', 'Idle', sets(['gripperClosed', false], ['armMoving', false], ['objectPlaced', false])),
          N.state('gripping', 'Gripping', sets(['gripperClosed', true], ['objectPlaced', false])),
          N.state('verifying', 'Verifying'),
          N.state('moving', 'Moving', sets(['armMoving', true])),
          N.state('placed', 'Placed', sets(['objectPlaced', true], ['armMoving', false], ['gripperClosed', false])),
          N.state('missed', 'Missed', sets(['gripperClosed', false], ['armMoving', false])),
        ],
        [
          E('start', 'idle'),
          E('idle', 'gripping', { event: 'objectDetected' }),
          E('placed', 'gripping', { event: 'objectDetected' }),
          E('missed', 'gripping', { event: 'objectDetected' }),
          E('gripping', 'verifying', { event: 'gripped' }),
          E('verifying', 'moving', { event: 'gripOk' }),
          E('verifying', 'missed', { event: 'gripFailed' }),
          E('moving', 'placed', { event: 'placed' }),
        ],
      );
    case 23:
      return G(
        [
          N.start(),
          N.state('idle', 'Idle', sets(['conveyorActive', false], ['washerRunning', false], ['rinserRunning', false], ['dryerRunning', false], ['exitOpen', false])),
          N.state('positioning', 'Positioning', sets(['conveyorActive', true])),
          N.state('washing', 'Washing', sets(['washerRunning', true], ['conveyorActive', false])),
          N.state('rinsing', 'Rinsing', sets(['rinserRunning', true], ['washerRunning', false])),
          N.state('drying', 'Drying', sets(['dryerRunning', true], ['rinserRunning', false])),
          N.state('released', 'Released', sets(['exitOpen', true], ['dryerRunning', false])),
        ],
        [
          E('start', 'idle'),
          E('idle', 'positioning', { event: 'vehicleDetected' }),
          E('positioning', 'washing', { event: 'vehiclePositioned' }),
          E('washing', 'rinsing', { event: 'washComplete' }),
          E('rinsing', 'drying', { event: 'rinseComplete' }),
          E('drying', 'released', { event: 'dryComplete' }),
          E('released', 'idle', { event: 'vehicleReleased' }),
        ],
      );
    case 24:
      return G(
        [
          N.start(),
          N.state('idle', 'Idle', sets(['packerActive', false], ['sealerActive', false], ['ejectActive', false], ['goodPackage', false], ['rejectedPackage', false])),
          N.state('loading', 'Loading', sets(['packerActive', true])),
          N.state('sealing', 'Sealing', sets(['sealerActive', true], ['packerActive', false])),
          N.state('inspecting', 'Inspecting', sets(['sealerActive', false])),
          N.state('ejectGood', 'Eject good', sets(['ejectActive', true], ['goodPackage', true], ['rejectedPackage', false])),
          N.state('ejectBad', 'Eject bad', sets(['ejectActive', true], ['rejectedPackage', true], ['goodPackage', false])),
        ],
        [
          E('start', 'idle'),
          E('idle', 'loading', { event: 'productReceived' }),
          E('loading', 'sealing', { event: 'packagingLoaded' }),
          E('sealing', 'inspecting', { event: 'sealComplete' }),
          E('inspecting', 'ejectGood', { event: 'inspectionPassed' }),
          E('inspecting', 'ejectBad', { event: 'inspectionFailed' }),
          E('ejectGood', 'idle', { event: 'ejected' }),
          E('ejectBad', 'idle', { event: 'ejected' }),
        ],
      );
    case 25:
      return G(
        [
          N.start(),
          N.state('idle', 'Idle', sets(['conveyorRunning', false], ['approvedChute', false], ['defectiveChute', false])),
          N.state('conveying', 'Conveying', sets(['conveyorRunning', true], ['approvedChute', false], ['defectiveChute', false])),
          N.condition('chk', pcmp('defective', '==', true), 'Defective?'),
          N.state('approved', 'Approved', sets(['approvedChute', true], ['conveyorRunning', false], ['defectiveChute', false])),
          N.state('defectiveS', 'Defective', sets(['defectiveChute', true], ['conveyorRunning', false], ['approvedChute', false])),
        ],
        [
          E('start', 'idle'),
          E('idle', 'conveying', { event: 'itemArrived' }),
          E('approved', 'conveying', { event: 'itemArrived' }),
          E('defectiveS', 'conveying', { event: 'itemArrived' }),
          E('conveying', 'chk', { event: 'inspectionResult' }),
          E('chk', 'defectiveS', { branch: 'true' }),
          E('chk', 'approved', { branch: 'false' }),
        ],
      );
    case 26:
      return G(
        [
          N.start(),
          N.state('idle', 'Idle', sets(['filterRunning', false], ['treaterRunning', false], ['releaseValve', false], ['recirculatePump', false])),
          N.condition('chkSupply', pcmp('supplyOk', '==', true), 'Supply ok?'),
          N.state('filtering', 'Filtering', sets(['filterRunning', true], ['recirculatePump', false], ['releaseValve', false])),
          N.state('treating', 'Treating', sets(['treaterRunning', true], ['filterRunning', false])),
          N.state('verifying', 'Verifying', sets(['treaterRunning', false])),
          N.state('releasing', 'Releasing', sets(['releaseValve', true])),
          N.state('recirculating', 'Recirculating', sets(['recirculatePump', true], ['releaseValve', false])),
        ],
        [
          E('start', 'idle'),
          E('idle', 'chkSupply', { event: 'supplyChecked' }),
          E('chkSupply', 'filtering', { branch: 'true' }),
          E('chkSupply', 'idle', { branch: 'false' }),
          E('filtering', 'treating', { event: 'filterComplete' }),
          E('treating', 'verifying', { event: 'treatComplete' }),
          E('verifying', 'releasing', { event: 'qualityPassed' }),
          E('verifying', 'recirculating', { event: 'qualityFailed' }),
          E('releasing', 'idle', { event: 'released' }),
          E('recirculating', 'filtering', { event: 'recirculated' }),
        ],
      );
    case 27:
      // Destination is read from the detection event itself: Idle routes
      // straight through the condition chain (conveyor runs during diversion).
      return G(
        [
          N.start(),
          N.state('idle', 'Idle', sets(['conveyorRunning', false], ['diverterA', false], ['diverterB', false], ['diverterC', false], ['deliveryConfirmed', false])),
          N.condition('chkA', pcmp('destination', '==', 'dockA'), 'Dock A?'),
          N.condition('chkB', pcmp('destination', '==', 'dockB'), 'Dock B?'),
          N.state('divA', 'Diverter A', sets(['diverterA', true], ['conveyorRunning', true], ['deliveryConfirmed', false])),
          N.state('divB', 'Diverter B', sets(['diverterB', true], ['conveyorRunning', true], ['deliveryConfirmed', false])),
          N.state('divC', 'Diverter C', sets(['diverterC', true], ['conveyorRunning', true], ['deliveryConfirmed', false])),
          N.state('verifying', 'Verifying', sets(['deliveryConfirmed', true], ['diverterA', false], ['diverterB', false], ['diverterC', false], ['conveyorRunning', false])),
        ],
        [
          E('start', 'idle'),
          E('idle', 'chkA', { event: 'packageDetected' }),
          E('chkA', 'divA', { branch: 'true' }),
          E('chkA', 'chkB', { branch: 'false' }),
          E('chkB', 'divB', { branch: 'true' }),
          E('chkB', 'divC', { branch: 'false' }),
          E('divA', 'verifying', { event: 'packageRouted' }),
          E('divB', 'verifying', { event: 'packageRouted' }),
          E('divC', 'verifying', { event: 'packageRouted' }),
          E('verifying', 'idle', { event: 'deliveryVerified' }),
        ],
      );
    case 28:
      return G(
        [
          N.start(),
          N.state('idle', 'Idle', sets(['stage1Running', false], ['stage2Running', false], ['reworkActive', false], ['unloadActive', false])),
          N.state('stage1', 'Stage 1', sets(['stage1Running', true], ['reworkActive', false], ['unloadActive', false])),
          N.state('stage2', 'Stage 2', sets(['stage2Running', true], ['stage1Running', false])),
          N.state('inspecting', 'Inspecting', sets(['stage2Running', false])),
          N.state('reworking', 'Reworking', sets(['reworkActive', true])),
          N.state('unloading', 'Unloading', sets(['unloadActive', true], ['reworkActive', false])),
        ],
        [
          E('start', 'idle'),
          E('idle', 'stage1', { event: 'materialLoaded' }),
          E('unloading', 'idle', { event: 'unloaded' }),
          E('stage1', 'stage2', { event: 'stage1Complete' }),
          E('stage2', 'inspecting', { event: 'stage2Complete' }),
          E('inspecting', 'unloading', { event: 'inspectionPassed' }),
          E('inspecting', 'reworking', { event: 'inspectionFailed' }),
          E('reworking', 'stage1', { event: 'reworkComplete' }),
        ],
      );
    case 29:
      return G(
        [
          N.start(),
          N.state('idle', 'Idle', sets(['clampEngaged', false], ['pressActive', false], ['pressureReleasing', false], ['pressCycleDone', false])),
          N.state('safetyCheck', 'Safety check', sets(['pressCycleDone', false])),
          N.condition('chk', pcmp('safe', '==', true), 'Zone safe?'),
          N.state('clamping', 'Clamping', sets(['clampEngaged', true])),
          N.state('pressing', 'Pressing', sets(['pressActive', true])),
          N.state('releasing', 'Releasing', sets(['pressureReleasing', true], ['pressActive', false])),
          N.state('done', 'Done', sets(['pressCycleDone', true], ['clampEngaged', false], ['pressureReleasing', false])),
        ],
        [
          E('start', 'idle'),
          E('idle', 'safetyCheck', { event: 'cycleStart' }),
          E('done', 'safetyCheck', { event: 'cycleStart' }),
          E('safetyCheck', 'chk', { event: 'safetyVerified' }),
          E('chk', 'clamping', { branch: 'true' }),
          E('chk', 'idle', { branch: 'false' }),
          E('clamping', 'pressing', { event: 'clamped' }),
          E('pressing', 'releasing', { event: 'pressComplete' }),
          E('releasing', 'done', { event: 'pressureReleased' }),
        ],
      );
    case 30:
      return G(
        [
          N.start(),
          N.state('idle', 'Idle', sets(['conveyorRunning', false], ['crusherRunning', false], ['blockageLamp', false], ['materialProcessed', false])),
          N.condition('chkHopper', pcmp('loaded', '==', true), 'Loaded?'),
          N.state('convStart', 'Conveyor start', sets(['conveyorRunning', true], ['materialProcessed', false])),
          N.state('crushing', 'Crushing', sets(['crusherRunning', true], ['blockageLamp', false])),
          N.condition('chkFlow', pcmp('flowing', '==', true), 'Flowing?'),
          N.state('blocked', 'Blocked', sets(['blockageLamp', true], ['crusherRunning', false], ['conveyorRunning', false])),
          N.state('processed', 'Processed', sets(['materialProcessed', true], ['crusherRunning', false], ['conveyorRunning', false])),
        ],
        [
          E('start', 'idle'),
          E('processed', 'chkHopper', { event: 'hopperCheck' }),
          E('idle', 'chkHopper', { event: 'hopperCheck' }),
          E('chkHopper', 'convStart', { branch: 'true' }),
          E('chkHopper', 'idle', { branch: 'false' }),
          E('convStart', 'crushing', { event: 'conveyorReady' }),
          E('crushing', 'chkFlow', { event: 'outputChecked' }),
          E('chkFlow', 'processed', { branch: 'true' }),
          E('chkFlow', 'blocked', { branch: 'false' }),
          E('blocked', 'crushing', { event: 'blockageCleared' }),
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

describe('Certification 03 solvability', () => {
  for (let id = 21; id <= 30; id += 1) {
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
  it('Level 26 recirculating straight to Treating also passes', () => {
    const level = getLevel(26)!;
    const base = referenceSolution(26);
    // Rewire the recirculate return: Recirculating -> Treating (skip re-filter).
    const alt: EditorGraph = {
      ...base,
      edges: base.edges.map((e) =>
        e.id && e.source === 'recirculating' && e.target === 'filtering'
          ? { ...e, target: 'treating' }
          : e,
      ),
    };
    const result = verify(level, alt);
    expect(result.passed).toBe(true);
    expect(result.requirementResults.filter((r) => !r.passed)).toEqual([]);
  });
});

describe('interlock violations fail safety (§12.2)', () => {
  it('a press without the safety interlock fails inspection', () => {
    const level = getLevel(29)!;
    const reckless = G(
      [
        N.start(),
        N.state('idle', 'Idle', sets(['clampEngaged', false], ['pressActive', false], ['pressureReleasing', false], ['pressCycleDone', false])),
        N.state('clamping', 'Clamping', sets(['clampEngaged', true])),
        N.state('pressing', 'Pressing', sets(['pressActive', true])),
        N.state('releasing', 'Releasing', sets(['pressureReleasing', true], ['pressActive', false])),
        N.state('done', 'Done', sets(['pressCycleDone', true], ['clampEngaged', false], ['pressureReleasing', false])),
      ],
      [
        E('start', 'idle'),
        E('idle', 'clamping', { event: 'cycleStart' }), // no safety check at all
        E('clamping', 'pressing', { event: 'clamped' }),
        E('pressing', 'releasing', { event: 'pressComplete' }),
        E('releasing', 'done', { event: 'pressureReleased' }),
      ],
    );
    const result = verify(level, reckless);
    expect(result.safetyViolation).toBe(true);
    expect(result.passed).toBe(false);
    expect(result.score).toBeLessThan(500);
  });
});
