/**
 * Reference solution(s) for certification 01 — behaviourally verified against
 * the level contracts. Loaded lazily by the cheat menu (spec §10.8).
 */
import type { EditorGraph } from '../../fsm/model/types';
import { E, G, N, setOut } from './builders';

/* Reference solutions — deliberately plain topologies. The contract must
 * accept these (spec §19 Phase 4 gate) and reject broken machines. */

export function referenceSolution(levelId: number): EditorGraph {
  switch (levelId) {
    case 1:
      return G(
        [N.start(), N.state('idle', 'Idle', [setOut('light', false)]), N.state('on', 'On', [setOut('light', true)])],
        [
          E('start', 'idle'),
          E('idle', 'on', { event: 'switchPressed' }),
          E('idle', 'idle', { event: 'switchReleased' }),
          E('on', 'idle', { event: 'switchReleased' }),
          E('on', 'on', { event: 'switchPressed' }),
        ],
      );
    case 2:
      return G(
        [N.start(), N.state('closed', 'Closed', [setOut('doorOpen', false)]), N.state('open', 'Open', [setOut('doorOpen', true)])],
        [
          E('start', 'closed'),
          E('closed', 'open', { event: 'doorOpenCmd' }),
          E('open', 'closed', { event: 'doorCloseCmd' }),
          E('closed', 'closed', { event: 'doorCloseCmd' }),
          E('open', 'open', { event: 'doorOpenCmd' }),
        ],
      );
    case 3:
      return G(
        [N.start(), N.state('locked', 'Locked', [setOut('unlocked', false)]), N.state('unlocked', 'Unlocked', [setOut('unlocked', true)])],
        [
          E('start', 'locked'),
          E('locked', 'unlocked', { event: 'accessActivated' }),
          E('locked', 'locked', { event: 'resetPressed' }),
          E('unlocked', 'locked', { event: 'resetPressed' }),
          E('unlocked', 'unlocked', { event: 'accessActivated' }),
        ],
      );
    case 4:
      return G(
        [
          N.start(),
          N.state('red', 'Red', [setOut('signalRed', true), setOut('signalGreen', false), setOut('signalYellow', false)]),
          N.state('green', 'Green', [setOut('signalGreen', true), setOut('signalRed', false), setOut('signalYellow', false)]),
          N.state('yellow', 'Yellow', [setOut('signalYellow', true), setOut('signalRed', false), setOut('signalGreen', false)]),
        ],
        [
          E('start', 'red'),
          E('red', 'green', { event: 'cycleTick' }),
          E('green', 'yellow', { event: 'cycleTick' }),
          E('yellow', 'red', { event: 'cycleTick' }),
        ],
      );
    case 5:
      return G(
        [
          N.start(),
          N.state('f1', 'Floor 1', [setOut('atFloor1', true), setOut('atFloor2', false), setOut('doorsOpen', true)]),
          N.state('f2', 'Floor 2', [setOut('atFloor2', true), setOut('atFloor1', false), setOut('doorsOpen', true)]),
        ],
        [
          E('start', 'f1'),
          E('f1', 'f2', { event: 'requestFloor2' }),
          E('f2', 'f1', { event: 'requestFloor1' }),
          E('f1', 'f1', { event: 'requestFloor1' }),
          E('f2', 'f2', { event: 'requestFloor2' }),
        ],
      );
    case 6:
      return G(
        [
          N.start(),
          N.state('idle', 'Idle', [setOut('washing', false), setOut('cycleDone', false)]),
          N.state('w1', 'Wash 1', [setOut('washing', true), setOut('cycleDone', false)]),
          N.state('w2', 'Wash 2', [setOut('washing', true)]),
          N.state('w3', 'Wash 3', [setOut('washing', true)]),
          N.state('done', 'Done', [setOut('washing', false), setOut('cycleDone', true)]),
        ],
        [
          E('start', 'idle'),
          E('idle', 'w1', { event: 'startCycle' }),
          E('idle', 'idle', { event: 'washTick' }),
          E('w1', 'w2', { event: 'washTick' }),
          E('w2', 'w3', { event: 'washTick' }),
          E('w3', 'done', { event: 'washTick' }),
          E('done', 'idle', { event: 'resetPressed' }),
          E('done', 'done', { event: 'washTick' }),
        ],
      );
    case 7:
      return G(
        [
          N.start(),
          N.state('traffic', 'Traffic', [setOut('trafficFlow', true), setOut('crossingEnabled', false)]),
          N.state('crossing', 'Crossing', [setOut('trafficFlow', false), setOut('crossingEnabled', true)]),
        ],
        [
          E('start', 'traffic'),
          E('traffic', 'crossing', { event: 'crossingRequested' }),
          E('crossing', 'traffic', { event: 'crossingComplete' }),
          E('crossing', 'crossing', { event: 'crossingRequested' }),
          E('traffic', 'traffic', { event: 'crossingComplete' }),
        ],
      );
    case 8:
      return G(
        [
          N.start(),
          N.state('idle', 'Idle', [setOut('dispensing', false)]),
          N.state('busy', 'Busy', [setOut('dispensing', true), setOut('itemDispensed', false)]),
          N.action('signal', setOut('itemDispensed', true), 'Signal item'),
        ],
        [
          E('start', 'idle'),
          E('idle', 'busy', { event: 'paymentReceived' }),
          E('busy', 'signal', { event: 'dispenseComplete' }),
          E('signal', 'idle'),
          E('busy', 'busy', { event: 'paymentReceived' }),
        ],
      );
    case 9:
      return G(
        [
          N.start(),
          N.state('idle', 'Idle', [setOut('gateOpen', false)]),
          N.state('arrived', 'Arrived'),
          N.state('open', 'Open', [setOut('gateOpen', true)]),
        ],
        [
          E('start', 'idle'),
          E('idle', 'arrived', { event: 'vehicleArrived' }),
          E('arrived', 'open', { event: 'ticketValidated' }),
          E('open', 'idle', { event: 'vehiclePassed' }),
          E('idle', 'idle', { event: 'vehiclePassed' }),
        ],
      );
    case 10:
      return G(
        [
          N.start(),
          N.state('stopped', 'Stopped', [setOut('conveyorRunning', false)]),
          N.state('running', 'Running', [setOut('conveyorRunning', true)]),
        ],
        [
          E('start', 'stopped'),
          E('stopped', 'running', { event: 'startPressed' }),
          E('running', 'stopped', { event: 'stopPressed' }),
          E('stopped', 'stopped', { event: 'stopPressed' }),
          E('running', 'running', { event: 'startPressed' }),
        ],
      );
    default:
      throw new Error(`no reference for level ${levelId}`);
  }
}
