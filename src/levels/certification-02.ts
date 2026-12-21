/**
 * Certification 02 — Conditional Logic (Levels 11–20).
 *
 * Introduces Condition nodes: guards over event payloads (password codes,
 * temperatures, weights, dimensions), one boolean variable (armed), and
 * multi-clause guards (AND combinations), building to chained conditions
 * for role-based access and multi-factor clearance.
 *
 * Contracts stay behavioral (spec §10.2): they observe outputs over traces,
 * never which condition topology the player chose — a series of Conditions
 * and a single multi-clause Condition are equally acceptable.
 */

import type { LevelDef } from './types';
import { ev, starter } from './shared';

const ALL_NODES: LevelDef['allowedNodes'] = ['start', 'state', 'condition', 'action', 'end'];

export const CERT02_LEVELS: LevelDef[] = [
  {
    id: 11,
    title: 'Password door',
    certification: 2,
    endResult: 'A door unlocks only for a valid password.',
    steps: ['Receive password', 'Validate', 'Unlock if correct', 'Reject if incorrect'],
    description:
      'Staff enter a password at the keypad. The valid password is "sesame". A correct attempt unlocks the door; anything else is rejected and the denial must be signalled.',
    catalogs: {
      events: [
        {
          name: 'passwordAttempt',
          label: 'Password attempt',
          description: 'Someone typed a password at the keypad.',
          payloadFields: [{ name: 'code', label: 'Code', type: 'string' }],
        },
      ],
      outputs: [
        { name: 'doorUnlocked', label: 'Door unlocked', initial: false },
        { name: 'accessDenied', label: 'Access denied', initial: false },
      ],
      variables: [],
    },
    allowedNodes: ALL_NODES,
    constraints: ['The valid password is "sesame" (lowercase). Wrong codes must raise the denied signal.'],
    acceptance: [
      'Correct password ("sesame") unlocks the door',
      'Wrong password raises the denied signal instead',
      'After a rejection, a correct attempt still unlocks',
      'No attempts, no unlock',
    ],
    passScore: 700,
    parNodes: 6,
    hints: [
      'Every attempt must reach a decision point — a Condition testing the code.',
      'A valid password unlocks; an invalid one signals denial — decide this before changing the lock state.',
      'Compare the payload field "code" against ’sesame’. Both branches should reset the other output.',
    ],
    scenarios: [
      {
        name: 'Correct password',
        category: 'standard',
        events: [ev(1, 'passwordAttempt', { code: 'sesame' })],
        requirements: [
          { id: 'l11-open', text: 'Door unlocks for the correct password', expectation: { kind: 'outputAtEnd', output: 'doorUnlocked', value: true } },
          { id: 'l11-open2', text: 'No denial is signalled', expectation: { kind: 'outputAtEnd', output: 'accessDenied', value: false } },
        ],
      },
      {
        name: 'Wrong password',
        category: 'standard',
        events: [ev(1, 'passwordAttempt', { code: 'hunter2' })],
        requirements: [
          { id: 'l11-deny', text: 'Wrong password signals denial', expectation: { kind: 'outputAtEnd', output: 'accessDenied', value: true } },
          { id: 'l11-deny2', text: 'Door stays locked', expectation: { kind: 'outputAtEnd', output: 'doorUnlocked', value: false } },
        ],
      },
      {
        name: 'Case matters',
        category: 'edge',
        events: [ev(1, 'passwordAttempt', { code: 'Sesame' })],
        requirements: [
          { id: 'l11-case', text: '“Sesame” (capital S) is not the password', expectation: { kind: 'neverOutput', output: 'doorUnlocked', value: true } },
        ],
      },
      {
        name: 'Retry after rejection',
        category: 'recovery',
        events: [ev(1, 'passwordAttempt', { code: 'nope' }), ev(3, 'passwordAttempt', { code: 'sesame' })],
        requirements: [
          { id: 'l11-retry', text: 'Correct attempt after a rejection unlocks', expectation: { kind: 'outputAtEnd', output: 'doorUnlocked', value: true } },
          { id: 'l11-retry2', text: 'Denial clears once unlocked', expectation: { kind: 'outputAtEnd', output: 'accessDenied', value: false } },
        ],
      },
      {
        name: 'No attempts',
        category: 'safety',
        events: [],
        requirements: [
          { id: 'l11-safe', text: 'Without an attempt the door never unlocks', expectation: { kind: 'neverOutput', output: 'doorUnlocked', value: true } },
        ],
      },
    ],
    starterGraph: starter(),
  },

  {
    id: 12,
    title: 'Temperature fan',
    certification: 2,
    endResult: 'A fan runs above a temperature threshold and stops below it.',
    steps: ['Read temperature', 'Compare threshold', 'Activate or deactivate fan'],
    description:
      'A cooling fan watches a temperature sensor. Whenever the reported temperature is above 25°, the fan must run; at 25° or below it must stop.',
    catalogs: {
      events: [
        {
          name: 'temperatureReported',
          label: 'Temperature reported',
          payloadFields: [{ name: 'temp', label: 'Temperature °', type: 'number' }],
        },
      ],
      outputs: [{ name: 'fanRunning', label: 'Fan running', initial: false }],
      variables: [],
    },
    allowedNodes: ALL_NODES,
    constraints: ['Fan runs only when temp is strictly above 25. At exactly 25 it must be off.'],
    acceptance: [
      'Above 25° the fan runs',
      'At or below 25° the fan is off',
      'The fan keeps following later readings',
      'No readings, no fan',
    ],
    passScore: 700,
    parNodes: 5,
    hints: [
      'Each reading is a fresh decision — route every report through the comparison.',
      'The decision depends on the payload value; successful and failed attempts must both leave the door in a defined resting condition.',
      'Each temperature reading sets the fan on above 25 and off otherwise; every later reading must be judged the same way again.',
    ],
    scenarios: [
      {
        name: 'Hot room',
        category: 'standard',
        events: [ev(1, 'temperatureReported', { temp: 30 })],
        requirements: [
          { id: 'l12-hot', text: 'Fan runs above 25°', expectation: { kind: 'outputAtEnd', output: 'fanRunning', value: true } },
        ],
      },
      {
        name: 'Cool room',
        category: 'standard',
        events: [ev(1, 'temperatureReported', { temp: 20 })],
        requirements: [
          { id: 'l12-cool', text: 'Fan stays off below 25°', expectation: { kind: 'neverOutput', output: 'fanRunning', value: true } },
        ],
      },
      {
        name: 'Exactly at threshold',
        category: 'edge',
        events: [ev(1, 'temperatureReported', { temp: 25 })],
        requirements: [
          { id: 'l12-edge', text: 'At exactly 25° the fan is off', expectation: { kind: 'outputAtEnd', output: 'fanRunning', value: false } },
          { id: 'l12-edge2', text: '…and never started', expectation: { kind: 'neverOutput', output: 'fanRunning', value: true } },
        ],
      },
      {
        name: 'Just above',
        category: 'edge',
        events: [ev(1, 'temperatureReported', { temp: 26 })],
        requirements: [
          { id: 'l12-edge3', text: '26° starts the fan', expectation: { kind: 'outputAtEnd', output: 'fanRunning', value: true } },
        ],
      },
      {
        name: 'Temperature falls',
        category: 'recovery',
        events: [ev(1, 'temperatureReported', { temp: 31 }), ev(3, 'temperatureReported', { temp: 24 })],
        requirements: [
          { id: 'l12-fall', text: 'Fan stops when the room cools', expectation: { kind: 'outputAtEnd', output: 'fanRunning', value: false } },
          { id: 'l12-seq', text: 'Fan ran, then stopped', expectation: { kind: 'outputSequence', output: 'fanRunning', values: [true, false] } },
        ],
      },
      {
        name: 'Hovering at the line',
        category: 'recovery',
        events: [ev(1, 'temperatureReported', { temp: 26 }), ev(2, 'temperatureReported', { temp: 25 }), ev(3, 'temperatureReported', { temp: 26 })],
        requirements: [
          { id: 'l12-hover', text: 'Fan follows every reading across the threshold', expectation: { kind: 'outputAtEnd', output: 'fanRunning', value: true } },
        ],
      },
      {
        name: 'No sensor data',
        category: 'safety',
        events: [],
        requirements: [
          { id: 'l12-safe', text: 'Without readings the fan never runs', expectation: { kind: 'neverOutput', output: 'fanRunning', value: true } },
        ],
      },
    ],
    starterGraph: starter(),
  },

  {
    id: 13,
    title: 'Product acceptance gate',
    certification: 2,
    endResult: 'Only approved product types pass inspection.',
    steps: ['Receive item', 'Inspect type', 'Accept approved items', 'Reject others'],
    description:
      'An inspection station classifies each item. Only "standard" items may pass to the packing line; "fragile" and "hazardous" items are diverted to the rejection route.',
    catalogs: {
      events: [
        {
          name: 'itemInspected',
          label: 'Item inspected',
          payloadFields: [
            { name: 'itemType', label: 'Item type', type: 'enum', values: ['standard', 'fragile', 'hazardous'] },
          ],
        },
      ],
      outputs: [
        { name: 'acceptedRoute', label: 'Accepted route', initial: false },
        { name: 'rejectedRoute', label: 'Rejected route', initial: false },
      ],
      variables: [],
    },
    allowedNodes: ALL_NODES,
    constraints: ['Only type "standard" is accepted. The two routes must never both be active.'],
    acceptance: [
      'Standard items take the accepted route',
      'Fragile and hazardous items are rejected',
      'Routing follows each new item',
      'Both routes are never active at once',
    ],
    passScore: 700,
    parNodes: 6,
    hints: [
      'The decision is the item type in the event payload.',
      'One route per branch, and each resting state must clear the other route.',
      'Items of type standard are accepted; any other type is rejected.',
    ],
    scenarios: [
      {
        name: 'Standard item',
        category: 'standard',
        events: [ev(1, 'itemInspected', { itemType: 'standard' })],
        requirements: [
          { id: 'l13-acc', text: 'Standard item is accepted', expectation: { kind: 'outputAtEnd', output: 'acceptedRoute', value: true } },
          { id: 'l13-acc2', text: 'Not rejected', expectation: { kind: 'outputAtEnd', output: 'rejectedRoute', value: false } },
        ],
      },
      {
        name: 'Fragile item',
        category: 'standard',
        events: [ev(1, 'itemInspected', { itemType: 'fragile' })],
        requirements: [
          { id: 'l13-frag', text: 'Fragile item is rejected', expectation: { kind: 'outputAtEnd', output: 'rejectedRoute', value: true } },
          { id: 'l13-frag2', text: 'Not accepted', expectation: { kind: 'outputAtEnd', output: 'acceptedRoute', value: false } },
        ],
      },
      {
        name: 'Hazardous item',
        category: 'edge',
        events: [ev(1, 'itemInspected', { itemType: 'hazardous' })],
        requirements: [
          { id: 'l13-haz', text: 'Hazardous item is rejected', expectation: { kind: 'outputAtEnd', output: 'rejectedRoute', value: true } },
          { id: 'l13-haz2', text: 'Hazardous item is never accepted', expectation: { kind: 'neverOutput', output: 'acceptedRoute', value: true } },
        ],
      },
      {
        name: 'Mixed stream',
        category: 'recovery',
        events: [
          ev(1, 'itemInspected', { itemType: 'standard' }),
          ev(2, 'itemInspected', { itemType: 'fragile' }),
          ev(3, 'itemInspected', { itemType: 'standard' }),
        ],
        requirements: [
          { id: 'l13-mix', text: 'Routing follows the latest item', expectation: { kind: 'outputAtEnd', output: 'acceptedRoute', value: true } },
          { id: 'l13-mix2', text: 'Accepted route clears after rejection and returns', expectation: { kind: 'outputSequence', output: 'acceptedRoute', values: [true, false, true] } },
        ],
      },
      {
        name: 'Routes never clash',
        category: 'safety',
        events: [
          ev(1, 'itemInspected', { itemType: 'hazardous' }),
          ev(2, 'itemInspected', { itemType: 'standard' }),
          ev(3, 'itemInspected', { itemType: 'fragile' }),
        ],
        requirements: [
          {
            id: 'l13-safe',
            text: 'Accepted and rejected routes are never both active',
            expectation: {
              kind: 'invariant',
              guard: {
                kind: 'not',
                expr: {
                  kind: 'and',
                  exprs: [
                    { kind: 'cmp', target: 'output', name: 'acceptedRoute', op: '==', value: true },
                    { kind: 'cmp', target: 'output', name: 'rejectedRoute', op: '==', value: true },
                  ],
                },
              },
            },
          },
        ],
      },
    ],
    starterGraph: starter(),
  },

  {
    id: 14,
    title: 'Armed door alarm',
    certification: 2,
    endResult: 'An alarm activates if a monitored door opens while armed.',
    steps: ['Arm system', 'Monitor door', 'Trigger alarm if opened', 'Disarm safely'],
    description:
      'A burglar alarm. Pressing arm sets the internal "armed" variable. If the door opens while armed, the alarm sounds; opening it while disarmed does nothing. Disarming silences the alarm.',
    catalogs: {
      events: [
        { name: 'armPressed', label: 'Arm pressed' },
        { name: 'disarmPressed', label: 'Disarm pressed' },
        { name: 'doorOpened', label: 'Door opened' },
      ],
      outputs: [{ name: 'alarmSounding', label: 'Alarm sounding', initial: false }],
      variables: [{ name: 'armed', label: 'Armed', type: 'boolean', initial: false }],
    },
    allowedNodes: ALL_NODES,
    constraints: ['The alarm may only sound while the "armed" variable is true. Disarming must silence it.'],
    acceptance: [
      'Opening the door while armed triggers the alarm',
      'Opening it while disarmed does nothing',
      'Arming sets the armed variable; disarming clears it',
      'Disarming silences a sounding alarm',
    ],
    passScore: 700,
    parNodes: 8,
    hints: [
      'This time the decision reads a variable, not the event payload.',
      'Arm/disarm buttons should write the "armed" variable via Action nodes; the door event checks it via a Condition.',
      'When the door opens while the system is armed, the alarm activates; while disarmed, opening changes nothing. Disarming clears both the armed flag and the alarm.',
    ],
    scenarios: [
      {
        name: 'Intruder while armed',
        category: 'standard',
        events: [ev(1, 'armPressed'), ev(3, 'doorOpened')],
        requirements: [
          { id: 'l14-alarm', text: 'Alarm sounds when the door opens while armed', expectation: { kind: 'outputAtEnd', output: 'alarmSounding', value: true } },
          { id: 'l14-armed', text: 'Armed variable is set', expectation: { kind: 'finalVar', variable: 'armed', op: '==', value: true } },
        ],
      },
      {
        name: 'Door opened while disarmed',
        category: 'standard',
        events: [ev(1, 'doorOpened')],
        requirements: [
          { id: 'l14-calm', text: 'No alarm while disarmed', expectation: { kind: 'neverOutput', output: 'alarmSounding', value: true } },
          { id: 'l14-calm2', text: 'Armed stays false', expectation: { kind: 'finalVar', variable: 'armed', op: '==', value: false } },
        ],
      },
      {
        name: 'Arm then disarm',
        category: 'edge',
        events: [ev(1, 'armPressed'), ev(2, 'disarmPressed'), ev(4, 'doorOpened')],
        requirements: [
          { id: 'l14-disarmed', text: 'Door opening after disarm stays silent', expectation: { kind: 'neverOutput', output: 'alarmSounding', value: true } },
        ],
      },
      {
        name: 'Repeated door events',
        category: 'edge',
        events: [ev(1, 'armPressed'), ev(2, 'doorOpened'), ev(3, 'doorOpened')],
        requirements: [
          { id: 'l14-twice', text: 'Alarm keeps sounding on repeat door events', expectation: { kind: 'outputAtEnd', output: 'alarmSounding', value: true } },
        ],
      },
      {
        name: 'Disarm the alarm',
        category: 'recovery',
        events: [ev(1, 'armPressed'), ev(2, 'doorOpened'), ev(4, 'disarmPressed')],
        requirements: [
          { id: 'l14-silence', text: 'Disarming silences the alarm', expectation: { kind: 'outputAtEnd', output: 'alarmSounding', value: false } },
          { id: 'l14-silence2', text: 'Armed variable cleared', expectation: { kind: 'finalVar', variable: 'armed', op: '==', value: false } },
        ],
      },
      {
        name: 'No false alarms',
        category: 'safety',
        events: [ev(1, 'doorOpened'), ev(2, 'doorOpened')],
        requirements: [
          { id: 'l14-safe', text: 'Without arming, the alarm never sounds', expectation: { kind: 'neverOutput', output: 'alarmSounding', value: true } },
        ],
      },
    ],
    starterGraph: starter(),
  },

  {
    id: 15,
    title: 'Ambient lighting',
    certification: 2,
    endResult: 'Lighting responds to ambient brightness.',
    steps: ['Read brightness', 'Compare threshold', 'Activate or deactivate lighting'],
    description:
      'A light sensor reports ambient brightness in lux. When it falls below 80 lux the lamps must come on; at 80 lux or above they stay off.',
    catalogs: {
      events: [
        {
          name: 'brightnessReported',
          label: 'Brightness reported',
          payloadFields: [{ name: 'lux', label: 'Brightness (lux)', type: 'number' }],
        },
      ],
      outputs: [{ name: 'lightOn', label: 'Light on', initial: false }],
      variables: [],
    },
    allowedNodes: ALL_NODES,
    constraints: ['Lighting is on only when lux is strictly below 80. At exactly 80 it must be off.'],
    acceptance: [
      'Below 80 lux the lighting turns on',
      'At or above 80 lux it stays off',
      'Lighting follows later readings both ways',
      'No readings, no light',
    ],
    passScore: 700,
    parNodes: 5,
    hints: [
      'Same shape as any threshold watcher: one Condition, two resting states.',
      'Every reading loops back through the comparison.',
      'Each light reading turns the lights on below 80 lux and off at 80 or above.',
    ],
    scenarios: [
      {
        name: 'Dusk falls',
        category: 'standard',
        events: [ev(1, 'brightnessReported', { lux: 40 })],
        requirements: [
          { id: 'l15-dark', text: 'Lights turn on below 80 lux', expectation: { kind: 'outputAtEnd', output: 'lightOn', value: true } },
        ],
      },
      {
        name: 'Bright room',
        category: 'standard',
        events: [ev(1, 'brightnessReported', { lux: 120 })],
        requirements: [
          { id: 'l15-bright', text: 'Lights stay off at 120 lux', expectation: { kind: 'neverOutput', output: 'lightOn', value: true } },
        ],
      },
      {
        name: 'Exactly at threshold',
        category: 'edge',
        events: [ev(1, 'brightnessReported', { lux: 80 })],
        requirements: [
          { id: 'l15-edge', text: 'At exactly 80 lux the lights are off', expectation: { kind: 'outputAtEnd', output: 'lightOn', value: false } },
          { id: 'l15-edge2', text: '…and never came on', expectation: { kind: 'neverOutput', output: 'lightOn', value: true } },
        ],
      },
      {
        name: 'Just below',
        category: 'edge',
        events: [ev(1, 'brightnessReported', { lux: 79 })],
        requirements: [
          { id: 'l15-edge3', text: '79 lux turns the lights on', expectation: { kind: 'outputAtEnd', output: 'lightOn', value: true } },
        ],
      },
      {
        name: 'Dawn breaks',
        category: 'recovery',
        events: [ev(1, 'brightnessReported', { lux: 30 }), ev(4, 'brightnessReported', { lux: 200 })],
        requirements: [
          { id: 'l15-dawn', text: 'Lights go off when it brightens', expectation: { kind: 'outputAtEnd', output: 'lightOn', value: false } },
          { id: 'l15-seq', text: 'Lights were on, then off', expectation: { kind: 'outputSequence', output: 'lightOn', values: [true, false] } },
        ],
      },
      {
        name: 'Overcast flicker',
        category: 'recovery',
        events: [
          ev(1, 'brightnessReported', { lux: 79 }),
          ev(2, 'brightnessReported', { lux: 80 }),
          ev(3, 'brightnessReported', { lux: 79 }),
        ],
        requirements: [
          { id: 'l15-flicker', text: 'Lights follow each reading across the threshold', expectation: { kind: 'outputAtEnd', output: 'lightOn', value: true } },
        ],
      },
      {
        name: 'No sensor data',
        category: 'safety',
        events: [],
        requirements: [
          { id: 'l15-safe', text: 'Without readings the lights never turn on', expectation: { kind: 'neverOutput', output: 'lightOn', value: true } },
        ],
      },
    ],
    starterGraph: starter(),
  },

  {
    id: 16,
    title: 'Sufficient-payment dispenser',
    certification: 2,
    endResult: 'A dispenser operates only when payment covers the price.',
    steps: ['Receive payment', 'Compare cost', 'Dispense if sufficient', 'Reject insufficient payment'],
    description:
      'The item costs 5 credits. Insert at least 5 and the mechanism dispenses; insert less and the payment is rejected with the mechanism staying still. Starting a dispense signals completion back to idle.',
    catalogs: {
      events: [
        {
          name: 'paymentInserted',
          label: 'Payment inserted',
          payloadFields: [{ name: 'amount', label: 'Amount (credits)', type: 'number' }],
        },
        { name: 'dispenseComplete', label: 'Dispense finished' },
      ],
      outputs: [
        { name: 'dispensing', label: 'Dispensing', initial: false },
        { name: 'paymentRejected', label: 'Payment rejected', initial: false },
      ],
      variables: [],
    },
    allowedNodes: ALL_NODES,
    constraints: ['Price is 5 credits: dispensing requires amount ≥ 5. Exact price is sufficient.'],
    acceptance: [
      'Payment of 5 or more dispenses',
      'Payment below 5 is rejected, mechanism still',
      'Completion returns the machine to idle',
      'A rejected payment never dispenses, even repeatedly',
    ],
    passScore: 700,
    parNodes: 6,
    hints: [
      'Validate before you move: payment should hit a Condition first.',
      'Payments of at least 5 start dispensing; smaller amounts signal rejection and leave the mechanism untouched.',
      'After a rejection, the next payment must be judged afresh — loop both resting states back to the Condition.',
    ],
    scenarios: [
      {
        name: 'Exact price',
        category: 'standard',
        events: [ev(1, 'paymentInserted', { amount: 5 })],
        requirements: [
          { id: 'l16-exact', text: 'Exact price (5) dispenses', expectation: { kind: 'outputAtEnd', output: 'dispensing', value: true } },
          { id: 'l16-exact2', text: 'Not rejected', expectation: { kind: 'outputAtEnd', output: 'paymentRejected', value: false } },
        ],
      },
      {
        name: 'Overpayment',
        category: 'standard',
        events: [ev(1, 'paymentInserted', { amount: 10 }), ev(3, 'dispenseComplete')],
        requirements: [
          { id: 'l16-over', text: 'Dispense completes and returns to idle', expectation: { kind: 'outputAtEnd', output: 'dispensing', value: false } },
          { id: 'l16-seq', text: 'Mechanism ran, then stopped', expectation: { kind: 'outputSequence', output: 'dispensing', values: [true, false] } },
        ],
      },
      {
        name: 'Short by one',
        category: 'edge',
        events: [ev(1, 'paymentInserted', { amount: 4 })],
        requirements: [
          { id: 'l16-short', text: '4 credits is rejected', expectation: { kind: 'outputAtEnd', output: 'paymentRejected', value: true } },
          { id: 'l16-short2', text: 'Mechanism never runs', expectation: { kind: 'neverOutput', output: 'dispensing', value: true } },
        ],
      },
      {
        name: 'Free attempt',
        category: 'edge',
        events: [ev(1, 'paymentInserted', { amount: 0 })],
        requirements: [
          { id: 'l16-free', text: 'Zero payment is rejected', expectation: { kind: 'outputAtEnd', output: 'paymentRejected', value: true } },
        ],
      },
      {
        name: 'Top up after rejection',
        category: 'recovery',
        events: [ev(1, 'paymentInserted', { amount: 3 }), ev(3, 'paymentInserted', { amount: 6 })],
        requirements: [
          { id: 'l16-retry', text: 'Adequate payment after a rejection dispenses', expectation: { kind: 'outputAtEnd', output: 'dispensing', value: true } },
          { id: 'l16-retry2', text: 'Rejection signal clears', expectation: { kind: 'outputAtEnd', output: 'paymentRejected', value: false } },
        ],
      },
      {
        name: 'Never dispenses short',
        category: 'safety',
        events: [ev(1, 'paymentInserted', { amount: 1 }), ev(2, 'paymentInserted', { amount: 2 })],
        requirements: [
          { id: 'l16-safe', text: 'Repeated short payments never dispense', expectation: { kind: 'neverOutput', output: 'dispensing', value: true } },
        ],
      },
    ],
    starterGraph: starter(),
  },

  {
    id: 17,
    title: 'Smart irrigation',
    certification: 2,
    endResult: 'Watering occurs only when soil is dry and rain is not detected.',
    steps: ['Check soil moisture', 'Check rain', 'Evaluate both conditions', 'Water only when permitted'],
    description:
      'Each sensor update reports soil moisture (%) and whether it is raining. Watering is permitted only when the soil is dry (below 30%) AND it is not raining. Both conditions must hold, every update.',
    catalogs: {
      events: [
        {
          name: 'sensorUpdate',
          label: 'Sensor update',
          payloadFields: [
            { name: 'soilMoisture', label: 'Soil moisture %', type: 'number' },
            { name: 'raining', label: 'Raining', type: 'boolean' },
          ],
        },
      ],
      outputs: [{ name: 'watering', label: 'Watering', initial: false }],
      variables: [],
    },
    allowedNodes: ALL_NODES,
    constraints: ['Water only when soilMoisture < 30 AND raining is false. Either one alone is not enough.'],
    acceptance: [
      'Dry soil + no rain → watering',
      'Rain blocks watering even on dry soil',
      'Wet soil blocks watering even without rain',
      'Every update is re-evaluated',
    ],
    passScore: 700,
    parNodes: 5,
    hints: [
      'This decision needs two facts at once — one Condition can AND two clauses, or you can chain two Conditions.',
      'Both branches must be re-checked on every sensor update.',
      'Watering happens only when soil moisture is below 30 and it is not raining; all other conditions leave the sprinkler off.',
    ],
    scenarios: [
      {
        name: 'Dry and fair',
        category: 'standard',
        events: [ev(1, 'sensorUpdate', { soilMoisture: 20, raining: false })],
        requirements: [
          { id: 'l17-go', text: 'Dry soil without rain waters', expectation: { kind: 'outputAtEnd', output: 'watering', value: true } },
        ],
      },
      {
        name: 'Dry but raining',
        category: 'standard',
        events: [ev(1, 'sensorUpdate', { soilMoisture: 10, raining: true })],
        requirements: [
          { id: 'l17-rain', text: 'Rain blocks watering on dry soil', expectation: { kind: 'neverOutput', output: 'watering', value: true } },
        ],
      },
      {
        name: 'Wet and fair',
        category: 'edge',
        events: [ev(1, 'sensorUpdate', { soilMoisture: 60, raining: false })],
        requirements: [
          { id: 'l17-wet', text: 'Wet soil blocks watering without rain', expectation: { kind: 'neverOutput', output: 'watering', value: true } },
        ],
      },
      {
        name: 'Boundary moisture',
        category: 'edge',
        events: [ev(1, 'sensorUpdate', { soilMoisture: 30, raining: false })],
        requirements: [
          { id: 'l17-edge', text: 'At exactly 30% moisture there is no watering', expectation: { kind: 'neverOutput', output: 'watering', value: true } },
        ],
      },
      {
        name: 'Just dry enough',
        category: 'edge',
        events: [ev(1, 'sensorUpdate', { soilMoisture: 29, raining: false })],
        requirements: [
          { id: 'l17-edge2', text: '29% moisture waters', expectation: { kind: 'outputAtEnd', output: 'watering', value: true } },
        ],
      },
      {
        name: 'Rain arrives',
        category: 'recovery',
        events: [
          ev(1, 'sensorUpdate', { soilMoisture: 15, raining: false }),
          ev(3, 'sensorUpdate', { soilMoisture: 15, raining: true }),
        ],
        requirements: [
          { id: 'l17-stop', text: 'Watering stops when rain starts', expectation: { kind: 'outputAtEnd', output: 'watering', value: false } },
          { id: 'l17-seq', text: 'Watered, then stopped', expectation: { kind: 'outputSequence', output: 'watering', values: [true, false] } },
        ],
      },
      {
        name: 'Both blockers',
        category: 'safety',
        events: [
          ev(1, 'sensorUpdate', { soilMoisture: 80, raining: true }),
          ev(2, 'sensorUpdate', { soilMoisture: 5, raining: true }),
        ],
        requirements: [
          { id: 'l17-safe', text: 'Any blocking condition prevents watering', expectation: { kind: 'neverOutput', output: 'watering', value: true } },
        ],
      },
    ],
    starterGraph: starter(),
  },

  {
    id: 18,
    title: 'Role-based access',
    certification: 2,
    endResult: 'Credentials determine which areas a user may enter.',
    steps: ['Read credentials', 'Determine access level', 'Evaluate area permission', 'Allow or deny'],
    description:
      'Badge readers report a role and a requested area. Rules: admins may enter anywhere; staff may enter lobby and lab; guests may enter the lobby only. Every other combination is denied.',
    catalogs: {
      events: [
        {
          name: 'accessRequest',
          label: 'Access request',
          payloadFields: [
            { name: 'role', label: 'Role', type: 'enum', values: ['guest', 'staff', 'admin'] },
            { name: 'area', label: 'Area', type: 'enum', values: ['lobby', 'lab', 'vault'] },
          ],
        },
      ],
      outputs: [
        { name: 'accessGranted', label: 'Access granted', initial: false },
        { name: 'accessDenied', label: 'Access denied', initial: false },
      ],
      variables: [],
    },
    allowedNodes: ALL_NODES,
    constraints: ['Admin → any area. Staff → lobby/lab. Guest → lobby only. All other requests are denied.'],
    acceptance: [
      'Admin is granted everywhere, including the vault',
      'Staff is denied the vault',
      'Guest is granted the lobby only',
      'Denials never grant access',
    ],
    passScore: 700,
    parNodes: 9,
    hints: [
      'This is a permission table — work through it with chained Conditions.',
      'Test the strongest credential first, then relax the rules step by step.',
      'Admins are always granted; staff are granted except in the vault; guests are granted only in the lobby.',
    ],
    scenarios: [
      {
        name: 'Admin to the vault',
        category: 'standard',
        events: [ev(1, 'accessRequest', { role: 'admin', area: 'vault' })],
        requirements: [
          { id: 'l18-admin', text: 'Admin is granted everywhere', expectation: { kind: 'outputAtEnd', output: 'accessGranted', value: true } },
          { id: 'l18-admin2', text: 'No denial signalled', expectation: { kind: 'outputAtEnd', output: 'accessDenied', value: false } },
        ],
      },
      {
        name: 'Staff to the lab',
        category: 'standard',
        events: [ev(1, 'accessRequest', { role: 'staff', area: 'lab' })],
        requirements: [
          { id: 'l18-staff', text: 'Staff may enter the lab', expectation: { kind: 'outputAtEnd', output: 'accessGranted', value: true } },
        ],
      },
      {
        name: 'Staff to the vault',
        category: 'edge',
        events: [ev(1, 'accessRequest', { role: 'staff', area: 'vault' })],
        requirements: [
          { id: 'l18-staffv', text: 'Staff is denied the vault', expectation: { kind: 'outputAtEnd', output: 'accessDenied', value: true } },
          { id: 'l18-staffv2', text: 'Staff is never granted the vault', expectation: { kind: 'neverOutput', output: 'accessGranted', value: true } },
        ],
      },
      {
        name: 'Guest to the lobby',
        category: 'edge',
        events: [ev(1, 'accessRequest', { role: 'guest', area: 'lobby' })],
        requirements: [
          { id: 'l18-guest', text: 'Guest may enter the lobby', expectation: { kind: 'outputAtEnd', output: 'accessGranted', value: true } },
        ],
      },
      {
        name: 'Guest to the lab',
        category: 'edge',
        events: [ev(1, 'accessRequest', { role: 'guest', area: 'lab' })],
        requirements: [
          { id: 'l18-guest2', text: 'Guest is denied the lab', expectation: { kind: 'neverOutput', output: 'accessGranted', value: true } },
          { id: 'l18-guest3', text: 'Denial is signalled', expectation: { kind: 'outputAtEnd', output: 'accessDenied', value: true } },
        ],
      },
      {
        name: 'Wrong badge, then right badge',
        category: 'recovery',
        events: [
          ev(1, 'accessRequest', { role: 'guest', area: 'vault' }),
          ev(3, 'accessRequest', { role: 'staff', area: 'lab' }),
        ],
        requirements: [
          { id: 'l18-retry', text: 'A valid request after a denial is granted', expectation: { kind: 'outputAtEnd', output: 'accessGranted', value: true } },
          { id: 'l18-retry2', text: 'Denial clears on grant', expectation: { kind: 'outputAtEnd', output: 'accessDenied', value: false } },
        ],
      },
      {
        name: 'No guest in the vault',
        category: 'safety',
        events: [ev(1, 'accessRequest', { role: 'guest', area: 'vault' })],
        requirements: [
          { id: 'l18-safe', text: 'Guest is never granted the vault', expectation: { kind: 'neverOutput', output: 'accessGranted', value: true } },
        ],
      },
    ],
    starterGraph: starter(),
  },

  {
    id: 19,
    title: 'Weight sorter',
    certification: 2,
    endResult: 'Packages are routed according to weight bands.',
    steps: ['Weigh package', 'Classify weight', 'Activate corresponding sorting output'],
    description:
      'A conveyor scale weighs each package. Under 10 kg goes to the small chute; 10 kg up to (but not including) 50 kg goes to medium; 50 kg and over goes to large. Exactly one chute is active per package.',
    catalogs: {
      events: [
        {
          name: 'packageWeighed',
          label: 'Package weighed',
          payloadFields: [{ name: 'weight', label: 'Weight (kg)', type: 'number' }],
        },
      ],
      outputs: [
        { name: 'chuteSmall', label: 'Small chute', initial: false },
        { name: 'chuteMedium', label: 'Medium chute', initial: false },
        { name: 'chuteLarge', label: 'Large chute', initial: false },
      ],
      variables: [],
    },
    allowedNodes: ALL_NODES,
    constraints: ['< 10 kg → small · 10–49 kg → medium · ≥ 50 kg → large. Never zero or two chutes for one package.'],
    acceptance: [
      'Under 10 kg routes to the small chute',
      '10–49 kg routes to medium',
      '50 kg and over routes to large',
      'Exactly one chute per package',
    ],
    passScore: 700,
    parNodes: 8,
    hints: [
      'Three bands usually means two comparisons in a chain.',
      'Test the extremes first, then let the middle band be what remains.',
      'Packages under 10 go to small, 50 or more to large, and everything between to medium; only one chute indicator may be lit at a time.',
    ],
    scenarios: [
      {
        name: 'Featherweight',
        category: 'standard',
        events: [ev(1, 'packageWeighed', { weight: 5 })],
        requirements: [
          { id: 'l19-small', text: 'Under 10 kg goes to the small chute', expectation: { kind: 'outputAtEnd', output: 'chuteSmall', value: true } },
          { id: 'l19-small2', text: 'Other chutes stay off', expectation: { kind: 'outputAtEnd', output: 'chuteMedium', value: false } },
        ],
      },
      {
        name: 'Midweight',
        category: 'standard',
        events: [ev(1, 'packageWeighed', { weight: 25 })],
        requirements: [
          { id: 'l19-med', text: '25 kg goes to the medium chute', expectation: { kind: 'outputAtEnd', output: 'chuteMedium', value: true } },
        ],
      },
      {
        name: 'Heavyweight',
        category: 'standard',
        events: [ev(1, 'packageWeighed', { weight: 80 })],
        requirements: [
          { id: 'l19-large', text: '80 kg goes to the large chute', expectation: { kind: 'outputAtEnd', output: 'chuteLarge', value: true } },
        ],
      },
      {
        name: 'Lower boundary',
        category: 'edge',
        events: [ev(1, 'packageWeighed', { weight: 10 })],
        requirements: [
          { id: 'l19-b10', text: 'Exactly 10 kg is medium, not small', expectation: { kind: 'outputAtEnd', output: 'chuteMedium', value: true } },
          { id: 'l19-b10b', text: '10 kg never touches the small chute', expectation: { kind: 'neverOutput', output: 'chuteSmall', value: true } },
        ],
      },
      {
        name: 'Upper boundary',
        category: 'edge',
        events: [ev(1, 'packageWeighed', { weight: 50 })],
        requirements: [
          { id: 'l19-b50', text: 'Exactly 50 kg is large', expectation: { kind: 'outputAtEnd', output: 'chuteLarge', value: true } },
        ],
      },
      {
        name: 'Just under',
        category: 'edge',
        events: [ev(1, 'packageWeighed', { weight: 49 })],
        requirements: [
          { id: 'l19-b49', text: '49 kg is still medium', expectation: { kind: 'outputAtEnd', output: 'chuteMedium', value: true } },
          { id: 'l19-b49b', text: '49 kg never touches the large chute', expectation: { kind: 'neverOutput', output: 'chuteLarge', value: true } },
        ],
      },
      {
        name: 'Three packages',
        category: 'recovery',
        events: [
          ev(1, 'packageWeighed', { weight: 3 }),
          ev(2, 'packageWeighed', { weight: 60 }),
          ev(3, 'packageWeighed', { weight: 20 }),
        ],
        requirements: [
          { id: 'l19-stream', text: 'Each package routes by its own weight', expectation: { kind: 'outputAtEnd', output: 'chuteMedium', value: true } },
        ],
      },
      {
        name: 'One chute at a time',
        category: 'safety',
        events: [
          ev(1, 'packageWeighed', { weight: 5 }),
          ev(2, 'packageWeighed', { weight: 90 }),
          ev(3, 'packageWeighed', { weight: 30 }),
        ],
        requirements: [
          {
            id: 'l19-safe',
            text: 'Never two chutes active at once',
            expectation: {
              kind: 'invariant',
              guard: {
                kind: 'and',
                exprs: [
                  { kind: 'not', expr: { kind: 'and', exprs: [
                    { kind: 'cmp', target: 'output', name: 'chuteSmall', op: '==', value: true },
                    { kind: 'cmp', target: 'output', name: 'chuteMedium', op: '==', value: true },
                  ] } },
                  { kind: 'not', expr: { kind: 'and', exprs: [
                    { kind: 'cmp', target: 'output', name: 'chuteSmall', op: '==', value: true },
                    { kind: 'cmp', target: 'output', name: 'chuteLarge', op: '==', value: true },
                  ] } },
                  { kind: 'not', expr: { kind: 'and', exprs: [
                    { kind: 'cmp', target: 'output', name: 'chuteMedium', op: '==', value: true },
                    { kind: 'cmp', target: 'output', name: 'chuteLarge', op: '==', value: true },
                  ] } },
                ],
              },
            },
          },
        ],
      },
    ],
    starterGraph: starter(),
  },

  {
    id: 20,
    title: 'Tunnel vehicle clearance',
    certification: 2,
    endResult: 'A vehicle enters only when dimensions and tunnel availability are safe.',
    steps: ['Check height', 'Check width', 'Check tunnel availability', 'Approve or deny'],
    description:
      'Before a vehicle enters the tunnel, sensors report its height and width (metres) and whether the tunnel is currently available. Clearance is granted only if height ≤ 4.0 m AND width ≤ 2.5 m AND the tunnel is available.',
    catalogs: {
      events: [
        {
          name: 'clearanceCheck',
          label: 'Clearance check',
          payloadFields: [
            { name: 'height', label: 'Height (m)', type: 'number' },
            { name: 'width', label: 'Width (m)', type: 'number' },
            { name: 'tunnelAvailable', label: 'Tunnel available', type: 'boolean' },
          ],
        },
      ],
      outputs: [
        { name: 'clearanceGranted', label: 'Granted', initial: false },
        { name: 'clearanceDenied', label: 'Denied', initial: false },
      ],
      variables: [],
    },
    allowedNodes: ALL_NODES,
    constraints: ['Grant only if height ≤ 4.0 AND width ≤ 2.5 AND tunnelAvailable is true. Any single failure denies.'],
    acceptance: [
      'Compliant vehicle + available tunnel → granted',
      'Too tall, too wide, or tunnel busy → denied',
      'Limit values themselves (4.0 / 2.5) pass',
      'A denial never grants clearance',
    ],
    passScore: 700,
    parNodes: 6,
    hints: [
      'Three facts must all hold — think AND, not OR.',
      'One Condition with three clauses, or chain checks and deny on the first failure.',
      'Access is granted only when height is at most 4, width at most 2.5, and the tunnel is available; any other combination is denied.',
    ],
    scenarios: [
      {
        name: 'Compliant vehicle',
        category: 'standard',
        events: [ev(1, 'clearanceCheck', { height: 3.5, width: 2.0, tunnelAvailable: true })],
        requirements: [
          { id: 'l20-go', text: 'Compliant vehicle is granted', expectation: { kind: 'outputAtEnd', output: 'clearanceGranted', value: true } },
          { id: 'l20-go2', text: 'Not denied', expectation: { kind: 'outputAtEnd', output: 'clearanceDenied', value: false } },
        ],
      },
      {
        name: 'Too tall',
        category: 'standard',
        events: [ev(1, 'clearanceCheck', { height: 4.5, width: 2.0, tunnelAvailable: true })],
        requirements: [
          { id: 'l20-tall', text: 'Too tall is denied', expectation: { kind: 'outputAtEnd', output: 'clearanceDenied', value: true } },
          { id: 'l20-tall2', text: 'Too tall is never granted', expectation: { kind: 'neverOutput', output: 'clearanceGranted', value: true } },
        ],
      },
      {
        name: 'Too wide',
        category: 'edge',
        events: [ev(1, 'clearanceCheck', { height: 3.0, width: 2.8, tunnelAvailable: true })],
        requirements: [
          { id: 'l20-wide', text: 'Too wide is denied', expectation: { kind: 'neverOutput', output: 'clearanceGranted', value: true } },
          { id: 'l20-wide2', text: 'Denial signalled', expectation: { kind: 'outputAtEnd', output: 'clearanceDenied', value: true } },
        ],
      },
      {
        name: 'Tunnel busy',
        category: 'edge',
        events: [ev(1, 'clearanceCheck', { height: 3.0, width: 2.0, tunnelAvailable: false })],
        requirements: [
          { id: 'l20-busy', text: 'Unavailable tunnel denies even a compliant vehicle', expectation: { kind: 'neverOutput', output: 'clearanceGranted', value: true } },
        ],
      },
      {
        name: 'At the limits',
        category: 'edge',
        events: [ev(1, 'clearanceCheck', { height: 4.0, width: 2.5, tunnelAvailable: true })],
        requirements: [
          { id: 'l20-limits', text: 'Exactly 4.0 m × 2.5 m still passes', expectation: { kind: 'outputAtEnd', output: 'clearanceGranted', value: true } },
        ],
      },
      {
        name: 'Just over',
        category: 'edge',
        events: [ev(1, 'clearanceCheck', { height: 4.1, width: 2.5, tunnelAvailable: true })],
        requirements: [
          { id: 'l20-over', text: '4.1 m is denied', expectation: { kind: 'neverOutput', output: 'clearanceGranted', value: true } },
        ],
      },
      {
        name: 'Denied, then compliant',
        category: 'recovery',
        events: [
          ev(1, 'clearanceCheck', { height: 5.0, width: 2.0, tunnelAvailable: true }),
          ev(3, 'clearanceCheck', { height: 3.0, width: 2.0, tunnelAvailable: true }),
        ],
        requirements: [
          { id: 'l20-retry', text: 'Compliant vehicle after a denial is granted', expectation: { kind: 'outputAtEnd', output: 'clearanceGranted', value: true } },
          { id: 'l20-retry2', text: 'Denial clears on grant', expectation: { kind: 'outputAtEnd', output: 'clearanceDenied', value: false } },
        ],
      },
      {
        name: 'Every blocker',
        category: 'safety',
        events: [ev(1, 'clearanceCheck', { height: 9.0, width: 9.0, tunnelAvailable: false })],
        requirements: [
          { id: 'l20-safe', text: 'A vehicle failing everything is never granted', expectation: { kind: 'neverOutput', output: 'clearanceGranted', value: true } },
        ],
      },
    ],
    starterGraph: starter(),
  },
];
