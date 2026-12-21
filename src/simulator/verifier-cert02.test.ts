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
const andG = (...exprs: GuardExpr[]): GuardExpr => ({ kind: 'and', exprs });

/* Reference solutions for Certification 02. */

function referenceSolution(levelId: number): EditorGraph {
  switch (levelId) {
    case 11:
      return G(
        [
          N.start(),
          N.state('idle', 'Idle', [setOut('doorUnlocked', false), setOut('accessDenied', false)]),
          N.condition('chk', pcmp('code', '==', 'sesame'), 'Is sesame?'),
          N.state('unlocked', 'Unlocked', [setOut('doorUnlocked', true), setOut('accessDenied', false)]),
          N.state('denied', 'Denied', [setOut('accessDenied', true), setOut('doorUnlocked', false)]),
        ],
        [
          E('start', 'idle'),
          E('idle', 'chk', { event: 'passwordAttempt' }),
          E('unlocked', 'chk', { event: 'passwordAttempt' }),
          E('denied', 'chk', { event: 'passwordAttempt' }),
          E('chk', 'unlocked', { branch: 'true' }),
          E('chk', 'denied', { branch: 'false' }),
        ],
      );
    case 12:
      return G(
        [
          N.start(),
          N.state('idle', 'Idle', [setOut('fanRunning', false)]),
          N.condition('chk', pcmp('temp', '>', 25), 'Over 25°?'),
          N.state('running', 'Running', [setOut('fanRunning', true)]),
        ],
        [
          E('start', 'idle'),
          E('idle', 'chk', { event: 'temperatureReported' }),
          E('running', 'chk', { event: 'temperatureReported' }),
          E('chk', 'running', { branch: 'true' }),
          E('chk', 'idle', { branch: 'false' }),
        ],
      );
    case 13:
      return G(
        [
          N.start(),
          N.state('idle', 'Idle', [setOut('acceptedRoute', false), setOut('rejectedRoute', false)]),
          N.condition('chk', pcmp('itemType', '==', 'standard'), 'Standard?'),
          N.state('accepted', 'Accepted', [setOut('acceptedRoute', true), setOut('rejectedRoute', false)]),
          N.state('rejected', 'Rejected', [setOut('rejectedRoute', true), setOut('acceptedRoute', false)]),
        ],
        [
          E('start', 'idle'),
          E('idle', 'chk', { event: 'itemInspected' }),
          E('accepted', 'chk', { event: 'itemInspected' }),
          E('rejected', 'chk', { event: 'itemInspected' }),
          E('chk', 'accepted', { branch: 'true' }),
          E('chk', 'rejected', { branch: 'false' }),
        ],
      );
    case 14:
      return G(
        [
          N.start(),
          N.state('disarmed', 'Disarmed', [setOut('alarmSounding', false)]),
          N.action('armIt', { kind: 'setVar', variable: 'armed', value: true }, 'Arm'),
          N.state('armedS', 'Armed'),
          N.condition('chk', { kind: 'var', name: 'armed' }, 'Armed?'),
          N.state('alarmS', 'Alarm', [setOut('alarmSounding', true)]),
          N.action('disarmIt', { kind: 'setVar', variable: 'armed', value: false }, 'Disarm'),
        ],
        [
          E('start', 'disarmed'),
          E('disarmed', 'armIt', { event: 'armPressed' }),
          E('armIt', 'armedS'),
          E('disarmed', 'chk', { event: 'doorOpened' }),
          E('armedS', 'chk', { event: 'doorOpened' }),
          E('armedS', 'disarmIt', { event: 'disarmPressed' }),
          E('disarmIt', 'disarmed'),
          E('alarmS', 'disarmIt', { event: 'disarmPressed' }),
          E('alarmS', 'alarmS', { event: 'doorOpened' }),
          E('chk', 'alarmS', { branch: 'true' }),
          E('chk', 'disarmed', { branch: 'false' }),
        ],
      );
    case 15:
      return G(
        [
          N.start(),
          N.state('idle', 'Idle', [setOut('lightOn', false)]),
          N.condition('chk', pcmp('lux', '<', 80), 'Below 80 lux?'),
          N.state('lit', 'Lit', [setOut('lightOn', true)]),
        ],
        [
          E('start', 'idle'),
          E('idle', 'chk', { event: 'brightnessReported' }),
          E('lit', 'chk', { event: 'brightnessReported' }),
          E('chk', 'lit', { branch: 'true' }),
          E('chk', 'idle', { branch: 'false' }),
        ],
      );
    case 16:
      return G(
        [
          N.start(),
          N.state('idle', 'Idle', [setOut('dispensing', false), setOut('paymentRejected', false)]),
          N.condition('chk', pcmp('amount', '>=', 5), 'Amount ≥ 5?'),
          N.state('dispensing', 'Dispensing', [setOut('dispensing', true), setOut('paymentRejected', false)]),
          N.state('rejected', 'Rejected', [setOut('paymentRejected', true), setOut('dispensing', false)]),
        ],
        [
          E('start', 'idle'),
          E('idle', 'chk', { event: 'paymentInserted' }),
          E('rejected', 'chk', { event: 'paymentInserted' }),
          E('chk', 'dispensing', { branch: 'true' }),
          E('chk', 'rejected', { branch: 'false' }),
          E('dispensing', 'idle', { event: 'dispenseComplete' }),
        ],
      );
    case 17:
      return G(
        [
          N.start(),
          N.state('idle', 'Idle', [setOut('watering', false)]),
          N.condition('chk', andG(pcmp('soilMoisture', '<', 30), pcmp('raining', '==', false)), 'Dry & fair?'),
          N.state('watering', 'Watering', [setOut('watering', true)]),
        ],
        [
          E('start', 'idle'),
          E('idle', 'chk', { event: 'sensorUpdate' }),
          E('watering', 'chk', { event: 'sensorUpdate' }),
          E('chk', 'watering', { branch: 'true' }),
          E('chk', 'idle', { branch: 'false' }),
        ],
      );
    case 18:
      return G(
        [
          N.start(),
          N.state('idle', 'Idle', [setOut('accessGranted', false), setOut('accessDenied', false)]),
          N.state('granted', 'Granted', [setOut('accessGranted', true), setOut('accessDenied', false)]),
          N.state('denied', 'Denied', [setOut('accessDenied', true), setOut('accessGranted', false)]),
          N.condition('c1', pcmp('role', '==', 'admin'), 'Admin?'),
          N.condition('c2', pcmp('role', '==', 'staff'), 'Staff?'),
          N.condition('c3', pcmp('area', '!=', 'vault'), 'Not vault?'),
          N.condition('c4', andG(pcmp('role', '==', 'guest'), pcmp('area', '==', 'lobby')), 'Guest+lobby?'),
        ],
        [
          E('start', 'idle'),
          E('idle', 'c1', { event: 'accessRequest' }),
          E('granted', 'c1', { event: 'accessRequest' }),
          E('denied', 'c1', { event: 'accessRequest' }),
          E('c1', 'granted', { branch: 'true' }),
          E('c1', 'c2', { branch: 'false' }),
          E('c2', 'c3', { branch: 'true' }),
          E('c2', 'c4', { branch: 'false' }),
          E('c3', 'granted', { branch: 'true' }),
          E('c3', 'denied', { branch: 'false' }),
          E('c4', 'granted', { branch: 'true' }),
          E('c4', 'denied', { branch: 'false' }),
        ],
      );
    case 19:
      return G(
        [
          N.start(),
          N.state('idle', 'Idle', [setOut('chuteSmall', false), setOut('chuteMedium', false), setOut('chuteLarge', false)]),
          N.state('small', 'Small', [setOut('chuteSmall', true), setOut('chuteMedium', false), setOut('chuteLarge', false)]),
          N.state('medium', 'Medium', [setOut('chuteSmall', false), setOut('chuteMedium', true), setOut('chuteLarge', false)]),
          N.state('large', 'Large', [setOut('chuteSmall', false), setOut('chuteMedium', false), setOut('chuteLarge', true)]),
          N.condition('c1', pcmp('weight', '<', 10), '< 10 kg?'),
          N.condition('c2', pcmp('weight', '>=', 50), '≥ 50 kg?'),
        ],
        [
          E('start', 'idle'),
          E('idle', 'c1', { event: 'packageWeighed' }),
          E('small', 'c1', { event: 'packageWeighed' }),
          E('medium', 'c1', { event: 'packageWeighed' }),
          E('large', 'c1', { event: 'packageWeighed' }),
          E('c1', 'small', { branch: 'true' }),
          E('c1', 'c2', { branch: 'false' }),
          E('c2', 'large', { branch: 'true' }),
          E('c2', 'medium', { branch: 'false' }),
        ],
      );
    case 20:
      return G(
        [
          N.start(),
          N.state('idle', 'Idle', [setOut('clearanceGranted', false), setOut('clearanceDenied', false)]),
          N.condition(
            'chk',
            andG(pcmp('height', '<=', 4.0), pcmp('width', '<=', 2.5), pcmp('tunnelAvailable', '==', true)),
            'Fits & free?',
          ),
          N.state('granted', 'Granted', [setOut('clearanceGranted', true), setOut('clearanceDenied', false)]),
          N.state('denied', 'Denied', [setOut('clearanceDenied', true), setOut('clearanceGranted', false)]),
        ],
        [
          E('start', 'idle'),
          E('idle', 'chk', { event: 'clearanceCheck' }),
          E('granted', 'chk', { event: 'clearanceCheck' }),
          E('denied', 'chk', { event: 'clearanceCheck' }),
          E('chk', 'granted', { branch: 'true' }),
          E('chk', 'denied', { branch: 'false' }),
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

describe('Certification 02 solvability', () => {
  for (let id = 11; id <= 20; id += 1) {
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
  it('Level 17 as two chained Conditions also passes (vs one AND condition)', () => {
    const level = getLevel(17)!;
    const alt = G(
      [
        N.start(),
        N.state('idle', 'Idle', [setOut('watering', false)]),
        N.condition('dry?', pcmp('soilMoisture', '<', 30), 'Dry?'),
        N.condition('rain?', pcmp('raining', '==', false), 'Not raining?'),
        N.state('watering', 'Watering', [setOut('watering', true)]),
      ],
      [
        E('start', 'idle'),
        E('idle', 'dry?', { event: 'sensorUpdate' }),
        E('watering', 'dry?', { event: 'sensorUpdate' }),
        E('dry?', 'rain?', { branch: 'true' }),
        E('dry?', 'idle', { branch: 'false' }),
        E('rain?', 'watering', { branch: 'true' }),
        E('rain?', 'idle', { branch: 'false' }),
      ],
    );
    const result = verify(level, alt);
    expect(result.passed).toBe(true);
    expect(result.requirementResults.filter((r) => !r.passed)).toEqual([]);
  });
});

describe('unsafe machines fail the inspection (§12.2)', () => {
  it('a clearance gate that grants everything fails safety and caps the score', () => {
    const level = getLevel(20)!;
    const reckless = G(
      [
        N.start(),
        N.state('idle', 'Idle', [setOut('clearanceGranted', false), setOut('clearanceDenied', false)]),
        N.condition('chk', { kind: 'always' }, 'Wave through'),
        N.state('granted', 'Granted', [setOut('clearanceGranted', true), setOut('clearanceDenied', false)]),
        N.state('denied', 'Denied', [setOut('clearanceDenied', true), setOut('clearanceGranted', false)]),
      ],
      [
        E('start', 'idle'),
        E('idle', 'chk', { event: 'clearanceCheck' }),
        E('chk', 'granted', { branch: 'true' }),
        E('chk', 'denied', { branch: 'false' }),
      ],
    );
    const result = verify(level, reckless);
    expect(result.safetyViolation).toBe(true);
    expect(result.passed).toBe(false);
    expect(result.score).toBeLessThan(500);
    const safety = result.requirementResults.find((r) => r.requirement.id === 'l20-safe');
    expect(safety?.passed).toBe(false);
  });
});
