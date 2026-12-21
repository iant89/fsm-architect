/**
 * Certification 05 — Data & Memory (Levels 41–50).
 *
 * Focus (spec §13): variables, counters, thresholds, accumulated values,
 * and inventory. Machines here remember: coin balances, lock progress,
 * occupancy counts, stock levels, failure streaks, dispensed volumes, and
 * running sensor statistics. Because state now lives in declared variables,
 * the hidden contracts can assert exact accumulated values (finalVar) at
 * the end of a scenario, in addition to the usual output behavior — still
 * purely behavioral (§10.2): any topology that keeps the same observable
 * counts and lamps passes, whether counters are bumped by entry actions,
 * path actions, or dedicated states.
 * One engine rule shapes these designs: guards on a transition see
 * variables before that transition's actions run, so counts are landed
 * in a resting state (often via an internal emitted event) before a
 * condition branches on them.
 */

import type { CmpOp, GuardExpr, Scalar } from '../fsm/model/types';
import type { LevelDef } from './types';
import { ev, starter } from './shared';

const ALL_NODES: LevelDef['allowedNodes'] = ['start', 'state', 'condition', 'action', 'end'];

const outIs = (name: string): GuardExpr => ({
  kind: 'cmp',
  target: 'output',
  name,
  op: '==',
  value: true,
});
const notBoth = (a: string, b: string): GuardExpr => ({
  kind: 'not',
  expr: { kind: 'and', exprs: [outIs(a), outIs(b)] },
});
const varCmp = (name: string, op: CmpOp, value: Scalar): GuardExpr => ({
  kind: 'cmp',
  target: 'var',
  name,
  op,
  value,
});

export const CERT05_LEVELS: LevelDef[] = [
  {
    id: 41,
    title: 'Vending balance tracker',
    certification: 5,
    endResult: 'Coins accumulate credit; a vend costs 3 and change is returned.',
    steps: ['Insert coins', 'Credit ≥ 3 enables vend', 'Vend deducts 3', 'Return remaining change'],
    description:
      'A drinks machine tracks credit in a balance variable. Coins arrive with a value payload (1 or 2 credits) and add to the balance; at 3 or more credits the ready lamp lights and the item can be selected. Vending deducts exactly 3 credits. Any leftover balance is returned through the change lamp when the vend completes (or when the customer cancels), and collecting the change resets the balance to zero.',
    catalogs: {
      events: [
        {
          name: 'coinInserted',
          label: 'Coin inserted',
          payloadFields: [{ name: 'amount', label: 'Coin value', type: 'number' }],
        },
        { name: 'selectItem', label: 'Item selected' },
        { name: 'vendComplete', label: 'Vend sensor' },
        { name: 'cancelPressed', label: 'Cancel pressed' },
        { name: 'changeCollected', label: 'Change collected' },
      ],
      outputs: [
        { name: 'readyLamp', label: 'Ready to vend (credit ≥ 3)', initial: false },
        { name: 'vendLamp', label: 'Dispensing', initial: false },
        { name: 'changeLamp', label: 'Return change', initial: false },
      ],
      variables: [
        { name: 'balance', label: 'Credit balance', type: 'number', initial: 0, min: 0, max: 20 },
      ],
    },
    allowedNodes: ALL_NODES,
    constraints: [
      'Item price is 3 credits; coins add their payload value (1 or 2) to the balance.',
      'Change is returned whenever a vend or cancel leaves a positive balance; collecting it zeroes the balance.',
    ],
    acceptance: [
      'Inserted coins accumulate; ready lamp lights at 3+ credits',
      'Selecting with insufficient credit does not vend',
      'A vend deducts exactly 3 credits',
      'Leftover credit is returned and the balance resets to zero',
    ],
    passScore: 700,
    parNodes: 12,
    hints: [
      'Route the coin payload first (amount == 2?), bump the balance by that amount, then branch on balance ≥ 3.',
      'States, not entry actions alone, carry the lamps: a “below price” state and a “ready” state, revisited after every coin. Land the update before branching: a condition on the same transition sees the pre-update value, so return to a resting state (an internal emitted event works) and check from there.',
      'Coins raise the balance before a selection is judged; choosing an item in a ready state deducts its price and dispenses, and when vending finishes the balance decides whether change is returned.',
    ],
    scenarios: [
      {
        name: 'Coin up and vend',
        category: 'standard',
        events: [
          ev(10, 'coinInserted', { amount: 2 }),
          ev(20, 'coinInserted', { amount: 1 }),
          ev(30, 'selectItem'),
          ev(40, 'vendComplete'),
        ],
        requirements: [
          { id: 'l41-ready', text: 'Ready lamp lit at 3 credits, off after vend', expectation: { kind: 'outputSequence', output: 'readyLamp', values: [true, false] } },
          { id: 'l41-vend', text: 'Item dispensed once', expectation: { kind: 'outputSequence', output: 'vendLamp', values: [true, false] } },
          { id: 'l41-balance', text: 'Balance fully spent', expectation: { kind: 'finalVar', variable: 'balance', op: '==', value: 0 } },
          { id: 'l41-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Select too early',
        category: 'edge',
        events: [
          ev(10, 'coinInserted', { amount: 1 }),
          ev(20, 'selectItem'),
          ev(30, 'coinInserted', { amount: 2 }),
          ev(40, 'selectItem'),
          ev(50, 'vendComplete'),
        ],
        requirements: [
          { id: 'l41-edge-vend', text: 'Vended exactly once, after topping up', expectation: { kind: 'outputSequence', output: 'vendLamp', values: [true, false] } },
          { id: 'l41-edge-ready', text: 'Ready only once 3 credits banked', expectation: { kind: 'outputSequence', output: 'readyLamp', values: [true, false] } },
          { id: 'l41-edge-balance', text: 'Balance zero after the vend', expectation: { kind: 'finalVar', variable: 'balance', op: '==', value: 0 } },
          { id: 'l41-edge-handles', text: 'Early select acknowledged without vending', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Change returned after vend',
        category: 'recovery',
        events: [
          ev(10, 'coinInserted', { amount: 2 }),
          ev(20, 'coinInserted', { amount: 2 }),
          ev(30, 'selectItem'),
          ev(40, 'vendComplete'),
          ev(50, 'changeCollected'),
        ],
        requirements: [
          { id: 'l41-change', text: 'Leftover credit returned, then collected', expectation: { kind: 'outputSequence', output: 'changeLamp', values: [true, false] } },
          { id: 'l41-rec-vend', text: 'Item dispensed', expectation: { kind: 'outputSequence', output: 'vendLamp', values: [true, false] } },
          { id: 'l41-rec-balance', text: 'Balance zero once change collected', expectation: { kind: 'finalVar', variable: 'balance', op: '==', value: 0 } },
          { id: 'l41-rec-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Ready clears while dispensing',
        category: 'safety',
        events: [
          ev(10, 'coinInserted', { amount: 2 }),
          ev(20, 'coinInserted', { amount: 2 }),
          ev(30, 'selectItem'),
        ],
        requirements: [
          { id: 'l41-safe', text: 'Ready and dispensing never lit together', expectation: { kind: 'invariant', guard: notBoth('readyLamp', 'vendLamp') } },
          { id: 'l41-safe-balance', text: 'Exactly the 3-credit price was deducted (4 − 3)', expectation: { kind: 'finalVar', variable: 'balance', op: '==', value: 1 } },
          { id: 'l41-safe-vend', text: 'Dispensing at the end', expectation: { kind: 'outputAtEnd', output: 'vendLamp', value: true } },
        ],
      },
    ],
    starterGraph: starter(),
  },

  {
    id: 42,
    title: 'Combination lock',
    certification: 5,
    endResult: 'Only the exact digit sequence 3-1-4 unlocks the lock.',
    steps: ['Enter digits', 'Progress tracks the sequence', '3-1-4 unlocks', 'Any mistake resets'],
    description:
      'A three-digit combination lock with combination 3-1-4. Each digit keypress reports its digit; a progress variable remembers how much of the sequence has been entered correctly. The next correct digit advances progress, any wrong digit wipes it back to zero. Completing 3-1-4 unlocks (and clears the register); opening the lock again requires the full sequence.',
    catalogs: {
      events: [
        {
          name: 'digitEntered',
          label: 'Digit entered',
          payloadFields: [{ name: 'digit', label: 'Digit', type: 'number' }],
        },
        { name: 'lockPressed', label: 'Lock pressed' },
      ],
      outputs: [
        { name: 'lockedLamp', label: 'Locked', initial: false },
        { name: 'unlockedLamp', label: 'Unlocked', initial: false },
      ],
      variables: [
        { name: 'progress', label: 'Sequence progress', type: 'number', initial: 0, min: 0, max: 3 },
      ],
    },
    allowedNodes: ALL_NODES,
    constraints: [
      'Combination is 3-1-4, entered in order; progress counts correct digits so far.',
      'A wrong digit resets progress to 0; unlocking also clears the register.',
    ],
    acceptance: [
      'Entering 3-1-4 unlocks the lock',
      'A wrong digit restarts the sequence from zero',
      'Out-of-order digits never unlock',
      'The lock can be re-locked and reopened with the combination',
    ],
    passScore: 700,
    parNodes: 10,
    hints: [
      'Each stage is a compound check: progress == n AND digit == the n-th digit of the combination.',
      'Chain the checks: match stage 0, else stage 1, else stage 2, else reset — wrong digits fall through to the reset.',
      'Consecutive digits must match 3, then 1, then 4, advancing a progress counter; any other digit resets progress to zero unless it completes the code, which unlocks.',
    ],
    scenarios: [
      {
        name: 'Correct combination',
        category: 'standard',
        events: [ev(10, 'digitEntered', { digit: 3 }), ev(20, 'digitEntered', { digit: 1 }), ev(30, 'digitEntered', { digit: 4 })],
        requirements: [
          { id: 'l42-unlock', text: 'Unlocked after 3-1-4', expectation: { kind: 'outputSequence', output: 'unlockedLamp', values: [true] } },
          { id: 'l42-cleared', text: 'Register cleared on unlock', expectation: { kind: 'finalVar', variable: 'progress', op: '==', value: 0 } },
          { id: 'l42-handles', text: 'Every digit handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Wrong first digit, then correct',
        category: 'edge',
        events: [
          ev(10, 'digitEntered', { digit: 9 }),
          ev(20, 'digitEntered', { digit: 3 }),
          ev(30, 'digitEntered', { digit: 1 }),
          ev(40, 'digitEntered', { digit: 4 }),
        ],
        requirements: [
          { id: 'l42-edge-unlock', text: 'Unlocks once the real sequence is entered', expectation: { kind: 'outputSequence', output: 'unlockedLamp', values: [true] } },
          { id: 'l42-edge-handles', text: 'Every digit handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Mistake mid-sequence',
        category: 'edge',
        events: [ev(10, 'digitEntered', { digit: 3 }), ev(20, 'digitEntered', { digit: 1 }), ev(30, 'digitEntered', { digit: 9 })],
        requirements: [
          { id: 'l42-never', text: 'Never unlocked', expectation: { kind: 'neverOutput', output: 'unlockedLamp', value: true } },
          { id: 'l42-reset', text: 'Progress wiped by the wrong digit', expectation: { kind: 'finalVar', variable: 'progress', op: '==', value: 0 } },
          { id: 'l42-mid-handles', text: 'Every digit handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Mess up, recover, relock',
        category: 'recovery',
        events: [
          ev(10, 'digitEntered', { digit: 3 }),
          ev(20, 'digitEntered', { digit: 9 }),
          ev(30, 'digitEntered', { digit: 3 }),
          ev(40, 'digitEntered', { digit: 1 }),
          ev(50, 'digitEntered', { digit: 4 }),
          ev(60, 'lockPressed'),
        ],
        requirements: [
          { id: 'l42-rec-unlock', text: 'Unlocked, then relocked', expectation: { kind: 'outputSequence', output: 'unlockedLamp', values: [true, false] } },
          { id: 'l42-rec-locked', text: 'Locked lamp returned after relock', expectation: { kind: 'outputSequence', output: 'lockedLamp', values: [false, true] } },
          { id: 'l42-rec-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Out-of-order digits',
        category: 'safety',
        events: [ev(10, 'digitEntered', { digit: 4 }), ev(20, 'digitEntered', { digit: 1 })],
        requirements: [
          { id: 'l42-safe-never', text: 'Wrong-order digits never unlock', expectation: { kind: 'neverOutput', output: 'unlockedLamp', value: true } },
          { id: 'l42-safe-prog', text: 'No progress banked', expectation: { kind: 'finalVar', variable: 'progress', op: '==', value: 0 } },
        ],
      },
    ],
    starterGraph: starter(),
  },

  {
    id: 43,
    title: 'Parking capacity counter',
    certification: 5,
    endResult: 'The garage counts cars and turns new arrivals away when full.',
    steps: ['Count arrivals', 'Capacity is 3 cars', 'Reject when full', 'Count departures down'],
    description:
      'A small parking garage with 3 spaces. An occupancy counter tracks cars inside: arrivals increment it, departures decrement it (never below zero). While a space is free the vacant lamp lights; at 3 cars the full lamp lights and further arrivals are turned away without changing the count. The counter domain runs 0–99, but the capacity rule is yours to enforce.',
    catalogs: {
      events: [
        { name: 'vehicleArrived', label: 'Vehicle arrived' },
        { name: 'vehicleDeparted', label: 'Vehicle departed' },
      ],
      outputs: [
        { name: 'vacantLamp', label: 'Spaces available', initial: false },
        { name: 'fullLamp', label: 'Garage full', initial: false },
      ],
      variables: [
        { name: 'occupied', label: 'Cars inside', type: 'number', initial: 0, min: 0, max: 99 },
      ],
    },
    allowedNodes: ALL_NODES,
    constraints: [
      'Capacity is 3: arrivals at 3 are rejected and the count stays at 3.',
      'Departures decrement the count but never below 0.',
    ],
    acceptance: [
      'Arrivals and departures update the occupancy count',
      'At 3 cars the full lamp lights and new arrivals are rejected',
      'A departure from full reopens a space',
      'Occupancy never exceeds capacity or drops below zero',
    ],
    passScore: 700,
    parNodes: 7,
    hints: [
      'After every increment or decrement, re-check occupied ≥ 3 to choose the lamp state.',
      'The count itself clamps at 0 — a departure from an empty garage is harmless. Land the update before branching: a condition on the same transition sees the pre-update value, so return to a resting state (an internal emitted event works) and check from there.',
      'Arrivals increment occupancy and departures decrement it, and both are re-checked against a threshold of three to choose the full or counting state; a full lot ignores further arrivals.',
    ],
    scenarios: [
      {
        name: 'Two cars park',
        category: 'standard',
        events: [ev(10, 'vehicleArrived'), ev(20, 'vehicleArrived')],
        requirements: [
          { id: 'l43-count', text: 'Two cars counted', expectation: { kind: 'finalVar', variable: 'occupied', op: '==', value: 2 } },
          { id: 'l43-vacant', text: 'Still vacant', expectation: { kind: 'outputAtEnd', output: 'vacantLamp', value: true } },
          { id: 'l43-neverfull', text: 'Full lamp never lit', expectation: { kind: 'neverOutput', output: 'fullLamp', value: true } },
          { id: 'l43-handles', text: 'Every vehicle handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Fourth car turned away',
        category: 'edge',
        events: [ev(10, 'vehicleArrived'), ev(20, 'vehicleArrived'), ev(30, 'vehicleArrived'), ev(40, 'vehicleArrived')],
        requirements: [
          { id: 'l43-cap', text: 'Count capped at capacity', expectation: { kind: 'finalVar', variable: 'occupied', op: '==', value: 3 } },
          { id: 'l43-full', text: 'Full lamp lit', expectation: { kind: 'outputAtEnd', output: 'fullLamp', value: true } },
          { id: 'l43-edge-handles', text: 'Rejected arrival still handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Fill, drain, empty departure',
        category: 'recovery',
        events: [
          ev(10, 'vehicleArrived'), ev(20, 'vehicleArrived'), ev(30, 'vehicleArrived'),
          ev(40, 'vehicleDeparted'),
          ev(50, 'vehicleArrived'),
          ev(60, 'vehicleDeparted'), ev(70, 'vehicleDeparted'), ev(80, 'vehicleDeparted'),
          ev(90, 'vehicleDeparted'),
        ],
        requirements: [
          { id: 'l43-rec-count', text: 'Garage empty at the end', expectation: { kind: 'finalVar', variable: 'occupied', op: '==', value: 0 } },
          { id: 'l43-rec-vacant', text: 'Vacant after being full', expectation: { kind: 'outputSequence', output: 'vacantLamp', values: [false, true] } },
          { id: 'l43-rec-handles', text: 'Every vehicle handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Never over capacity',
        category: 'safety',
        events: [ev(10, 'vehicleArrived'), ev(20, 'vehicleArrived'), ev(30, 'vehicleArrived'), ev(40, 'vehicleArrived'), ev(50, 'vehicleArrived')],
        requirements: [
          { id: 'l43-safe-inv', text: 'Occupancy never exceeds 3', expectation: { kind: 'invariant', guard: varCmp('occupied', '<=', 3) } },
          { id: 'l43-safe-count', text: 'Count held at capacity', expectation: { kind: 'finalVar', variable: 'occupied', op: '==', value: 3 } },
        ],
      },
    ],
    starterGraph: starter(),
  },

  {
    id: 44,
    title: 'Quantity filler',
    certification: 5,
    endResult: 'The filler dispenses exactly 5 units per batch, then stops.',
    steps: ['Start fill', 'Count dispensing pulses', 'Stop at 5 units', 'Reset for next batch'],
    description:
      'A packaging filler meters product in pulses: each dispense pulse adds one unit to the batch counter. The batch target is 5 units — at the fifth pulse the filler stops and lights the target lamp, ignoring further pulses. Stopping mid-batch abandons it and resets the counter to zero; a reset after completion readies the next batch.',
    catalogs: {
      events: [
        { name: 'startFill', label: 'Start fill' },
        { name: 'dispensePulse', label: 'Dispense pulse' },
        { name: 'stopPressed', label: 'Stop pressed' },
        { name: 'resetPressed', label: 'Reset pressed' },
      ],
      outputs: [
        { name: 'fillingLamp', label: 'Filling', initial: false },
        { name: 'targetLamp', label: 'Target reached', initial: false },
      ],
      variables: [
        { name: 'dispensed', label: 'Units dispensed', type: 'number', initial: 0, min: 0, max: 100 },
      ],
    },
    allowedNodes: ALL_NODES,
    constraints: [
      'Batch target is exactly 5 pulses; pulses after completion change nothing.',
      'Stopping mid-batch abandons the batch and zeroes the counter.',
    ],
    acceptance: [
      'Five pulses complete the batch and light the target lamp',
      'Extra pulses after completion are ignored',
      'Stopping mid-batch resets the count to zero',
      'A fresh batch can run after reset',
    ],
    passScore: 700,
    parNodes: 7,
    hints: [
      'Increment on every pulse while filling, then branch on dispensed ≥ 5 back into a filling or done state.',
      'In the done state, pulses must be acknowledged (self-loop) without touching the count. Land the update before branching: a condition on the same transition sees the pre-update value, so return to a resting state (an internal emitted event works) and check from there.',
      'Each pulse adds one unit while filling; the fifth unit marks the job done. Stopping returns to idle with the count cleared, and reset from done also clears it.',
    ],
    scenarios: [
      {
        name: 'Full batch of five',
        category: 'standard',
        events: [
          ev(10, 'startFill'),
          ev(20, 'dispensePulse'), ev(30, 'dispensePulse'), ev(40, 'dispensePulse'),
          ev(50, 'dispensePulse'), ev(60, 'dispensePulse'),
        ],
        requirements: [
          { id: 'l44-count', text: 'Exactly 5 units dispensed', expectation: { kind: 'finalVar', variable: 'dispensed', op: '==', value: 5 } },
          { id: 'l44-done', text: 'Target lamp lit', expectation: { kind: 'outputAtEnd', output: 'targetLamp', value: true } },
          { id: 'l44-fill', text: 'Filling ran, then stopped', expectation: { kind: 'outputSequence', output: 'fillingLamp', values: [true, false] } },
          { id: 'l44-handles', text: 'Every pulse handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Stopped mid-batch',
        category: 'edge',
        events: [ev(10, 'startFill'), ev(20, 'dispensePulse'), ev(30, 'dispensePulse'), ev(40, 'dispensePulse'), ev(50, 'stopPressed')],
        requirements: [
          { id: 'l44-edge-count', text: 'Counter abandoned at zero', expectation: { kind: 'finalVar', variable: 'dispensed', op: '==', value: 0 } },
          { id: 'l44-edge-never', text: 'Target never reported', expectation: { kind: 'neverOutput', output: 'targetLamp', value: true } },
          { id: 'l44-edge-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Overflow pulses, then next batch',
        category: 'recovery',
        events: [
          ev(10, 'startFill'),
          ev(20, 'dispensePulse'), ev(30, 'dispensePulse'), ev(40, 'dispensePulse'),
          ev(50, 'dispensePulse'), ev(60, 'dispensePulse'), ev(70, 'dispensePulse'), ev(80, 'dispensePulse'),
          ev(90, 'resetPressed'),
          ev(100, 'startFill'),
          ev(110, 'dispensePulse'), ev(120, 'dispensePulse'), ev(130, 'dispensePulse'),
          ev(140, 'dispensePulse'), ev(150, 'dispensePulse'),
        ],
        requirements: [
          { id: 'l44-rec-count', text: 'Second batch also lands on exactly 5', expectation: { kind: 'finalVar', variable: 'dispensed', op: '==', value: 5 } },
          { id: 'l44-rec-lamp', text: 'Target reported for both batches', expectation: { kind: 'outputSequence', output: 'targetLamp', values: [true, false, true] } },
          { id: 'l44-rec-handles', text: 'Overflow pulses handled without counting', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Never past target',
        category: 'safety',
        events: [
          ev(10, 'startFill'),
          ev(20, 'dispensePulse'), ev(30, 'dispensePulse'), ev(40, 'dispensePulse'),
          ev(50, 'dispensePulse'), ev(60, 'dispensePulse'), ev(70, 'dispensePulse'), ev(80, 'dispensePulse'),
        ],
        requirements: [
          { id: 'l44-safe-inv', text: 'Dispensed never exceeds the target of 5', expectation: { kind: 'invariant', guard: varCmp('dispensed', '<=', 5) } },
          { id: 'l44-safe-count', text: 'Count held at 5', expectation: { kind: 'finalVar', variable: 'dispensed', op: '==', value: 5 } },
          { id: 'l44-safe-lamp', text: 'Target lamp lit', expectation: { kind: 'outputAtEnd', output: 'targetLamp', value: true } },
        ],
      },
    ],
    starterGraph: starter(),
  },

  {
    id: 45,
    title: 'Inventory dispenser',
    certification: 5,
    endResult: 'Stock is decremented per dispense and never goes negative.',
    steps: ['Check stock', 'Dispense and decrement', 'Empty rejects orders', 'Restock adds 2'],
    description:
      'A vending stock dispenser holds 3 items at boot. Each request while stocked dispenses one item and decrements the stock counter; the item-taken sensor then returns the machine to its stock check. At zero stock the empty lamp lights and requests are rejected without dispensing. A restock delivery adds 2 items.',
    catalogs: {
      events: [
        { name: 'requestItem', label: 'Item requested' },
        { name: 'itemTaken', label: 'Item taken' },
        { name: 'restockPressed', label: 'Restock delivered' },
      ],
      outputs: [
        { name: 'readyLamp', label: 'Stocked', initial: false },
        { name: 'emptyLamp', label: 'Empty', initial: false },
        { name: 'dispenseLamp', label: 'Dispensing', initial: false },
      ],
      variables: [
        { name: 'stock', label: 'Items in stock', type: 'number', initial: 3, min: 0, max: 10 },
      ],
    },
    allowedNodes: ALL_NODES,
    constraints: [
      'Stock starts at 3; each completed dispense removes exactly 1.',
      'Requests at zero stock are rejected — stock never goes negative.',
    ],
    acceptance: [
      'Requests dispense items while stock remains',
      'The last item empties the machine and lights the empty lamp',
      'Requests while empty are rejected without dispensing',
      'Restocking returns the machine to service',
    ],
    passScore: 700,
    parNodes: 7,
    hints: [
      'Route through a stock check (stock > 0) whenever the machine settles: at boot, after each take, after restock.',
      'Subtract on the way into Dispensing; the take sensor is just the way back to the check. Land the update before branching: a condition on the same transition sees the pre-update value, so return to a resting state (an internal emitted event works) and check from there.',
      'The machine checks stock before accepting a request; a request dispenses one item and a restock adds two, with either event returning to the stock check.',
    ],
    scenarios: [
      {
        name: 'One item dispensed',
        category: 'standard',
        events: [ev(10, 'requestItem'), ev(20, 'itemTaken')],
        requirements: [
          { id: 'l45-stock', text: 'Stock decremented to 2', expectation: { kind: 'finalVar', variable: 'stock', op: '==', value: 2 } },
          { id: 'l45-dispense', text: 'Dispensing flashed once', expectation: { kind: 'outputSequence', output: 'dispenseLamp', values: [true, false] } },
          { id: 'l45-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Drain to empty, reject order',
        category: 'edge',
        events: [
          ev(10, 'requestItem'), ev(20, 'itemTaken'),
          ev(30, 'requestItem'), ev(40, 'itemTaken'),
          ev(50, 'requestItem'), ev(60, 'itemTaken'),
          ev(70, 'requestItem'),
        ],
        requirements: [
          { id: 'l45-edge-stock', text: 'Stock exhausted at zero', expectation: { kind: 'finalVar', variable: 'stock', op: '==', value: 0 } },
          { id: 'l45-edge-empty', text: 'Empty lamp lit', expectation: { kind: 'outputAtEnd', output: 'emptyLamp', value: true } },
          { id: 'l45-edge-dispense', text: 'Exactly three dispenses happened', expectation: { kind: 'outputSequence', output: 'dispenseLamp', values: [true, false, true, false, true, false] } },
          { id: 'l45-edge-handles', text: 'Rejected request still handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Restock and sell again',
        category: 'recovery',
        events: [
          ev(10, 'requestItem'), ev(20, 'itemTaken'),
          ev(30, 'requestItem'), ev(40, 'itemTaken'),
          ev(50, 'requestItem'), ev(60, 'itemTaken'),
          ev(70, 'restockPressed'),
          ev(80, 'requestItem'), ev(90, 'itemTaken'),
        ],
        requirements: [
          { id: 'l45-rec-stock', text: 'One item left after restock and sale', expectation: { kind: 'finalVar', variable: 'stock', op: '==', value: 1 } },
          { id: 'l45-rec-empty', text: 'Empty lamp cleared by restock', expectation: { kind: 'outputSequence', output: 'emptyLamp', values: [true, false] } },
          { id: 'l45-rec-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Empty machine never dispenses',
        category: 'safety',
        events: [
          ev(10, 'requestItem'), ev(20, 'itemTaken'),
          ev(30, 'requestItem'), ev(40, 'itemTaken'),
          ev(50, 'requestItem'), ev(60, 'itemTaken'),
          ev(70, 'requestItem'),
        ],
        requirements: [
          { id: 'l45-safe', text: 'Empty and dispensing never lit together', expectation: { kind: 'invariant', guard: notBoth('emptyLamp', 'dispenseLamp') } },
          { id: 'l45-safe-stock', text: 'Stock held at zero', expectation: { kind: 'finalVar', variable: 'stock', op: '==', value: 0 } },
        ],
      },
    ],
    starterGraph: starter(),
  },

  {
    id: 46,
    title: 'Login lockout',
    certification: 5,
    endResult: 'Three failed logins lock the account until an admin unlocks it.',
    steps: ['Validate login', 'Count failures', 'Lock at 3 failures', 'Admin unlock resets'],
    description:
      'An account login with brute-force protection: each attempt reports whether the credentials were valid. A valid login clears the failure counter and shows the welcome lamp. An invalid login increments the counter; at 3 failures the account locks — and stays locked even for correct credentials. An admin unlock clears the counter and returns to the login prompt.',
    catalogs: {
      events: [
        {
          name: 'loginAttempt',
          label: 'Login attempt',
          payloadFields: [{ name: 'success', label: 'Credentials valid', type: 'boolean' }],
        },
        { name: 'logout', label: 'Log out' },
        { name: 'unlockPressed', label: 'Admin unlock' },
      ],
      outputs: [
        { name: 'welcomeLamp', label: 'Logged in', initial: false },
        { name: 'lockedLamp', label: 'Account locked', initial: false },
      ],
      variables: [
        { name: 'failures', label: 'Failed attempts', type: 'number', initial: 0, min: 0, max: 10 },
      ],
    },
    allowedNodes: ALL_NODES,
    constraints: [
      'Lockout threshold is 3 consecutive failures; a success resets the counter to 0.',
      'While locked, even valid credentials are refused until the admin unlock.',
    ],
    acceptance: [
      'Two failures then a success logs in with a clean counter',
      'Three failures lock the account',
      'Correct credentials do not bypass the lock',
      'Admin unlock restores login with a cleared counter',
    ],
    passScore: 700,
    parNodes: 9,
    hints: [
      'Count failures on the false branch, then branch on failures ≥ 3: locked, or back to the prompt.',
      'Never reset the counter in the prompt state entry — the prompt is re-entered after every counted failure. Land the update before branching: a condition on the same transition sees the pre-update value, so return to a resting state (an internal emitted event works) and check from there.',
      'A valid attempt resets the failure counter and welcomes the user; an invalid one raises it, and three failures lock the machine until an unlock resets it.',
    ],
    scenarios: [
      {
        name: 'Two failures, then success',
        category: 'standard',
        events: [
          ev(10, 'loginAttempt', { success: false }),
          ev(20, 'loginAttempt', { success: false }),
          ev(30, 'loginAttempt', { success: true }),
        ],
        requirements: [
          { id: 'l46-welcome', text: 'Logged in', expectation: { kind: 'outputSequence', output: 'welcomeLamp', values: [true] } },
          { id: 'l46-cleared', text: 'Failure counter cleared by success', expectation: { kind: 'finalVar', variable: 'failures', op: '==', value: 0 } },
          { id: 'l46-neverlock', text: 'Never locked', expectation: { kind: 'neverOutput', output: 'lockedLamp', value: true } },
          { id: 'l46-handles', text: 'Every attempt handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Three failures lock',
        category: 'edge',
        events: [
          ev(10, 'loginAttempt', { success: false }),
          ev(20, 'loginAttempt', { success: false }),
          ev(30, 'loginAttempt', { success: false }),
        ],
        requirements: [
          { id: 'l46-locked', text: 'Account locked', expectation: { kind: 'outputAtEnd', output: 'lockedLamp', value: true } },
          { id: 'l46-count', text: 'Three failures counted', expectation: { kind: 'finalVar', variable: 'failures', op: '==', value: 3 } },
          { id: 'l46-edge-handles', text: 'Every attempt handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Locked out, admin unlocks',
        category: 'recovery',
        events: [
          ev(10, 'loginAttempt', { success: false }),
          ev(20, 'loginAttempt', { success: false }),
          ev(30, 'loginAttempt', { success: false }),
          ev(40, 'loginAttempt', { success: true }),
          ev(50, 'unlockPressed'),
          ev(60, 'loginAttempt', { success: true }),
        ],
        requirements: [
          { id: 'l46-rec-lock', text: 'Locked, then unlocked by admin', expectation: { kind: 'outputSequence', output: 'lockedLamp', values: [true, false] } },
          { id: 'l46-rec-welcome', text: 'Login succeeds after unlock', expectation: { kind: 'outputSequence', output: 'welcomeLamp', values: [true] } },
          { id: 'l46-rec-count', text: 'Counter cleared', expectation: { kind: 'finalVar', variable: 'failures', op: '==', value: 0 } },
          { id: 'l46-rec-handles', text: 'Locked attempt still handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Lock cannot be bypassed',
        category: 'safety',
        events: [
          ev(10, 'loginAttempt', { success: false }),
          ev(20, 'loginAttempt', { success: false }),
          ev(30, 'loginAttempt', { success: false }),
          ev(40, 'loginAttempt', { success: true }),
        ],
        requirements: [
          { id: 'l46-safe-locked', text: 'Still locked after correct credentials', expectation: { kind: 'outputAtEnd', output: 'lockedLamp', value: true } },
          { id: 'l46-safe-never', text: 'Welcome never shown while locked out', expectation: { kind: 'neverOutput', output: 'welcomeLamp', value: true } },
          { id: 'l46-safe-count', text: 'Failure count preserved', expectation: { kind: 'finalVar', variable: 'failures', op: '==', value: 3 } },
        ],
      },
    ],
    starterGraph: starter(),
  },

  {
    id: 47,
    title: 'Production target counter',
    certification: 5,
    endResult: 'Production runs until the target count, then signals completion.',
    steps: ['Start production', 'Count completed units', 'Stop at target 4', 'Reset for next run'],
    description:
      'A small production cell counts completed units toward a target of 4. Starting production lights the running lamp; each unit-completion signal increments the counter, and at the target the cell stops itself and lights the done lamp. Stopping and restarting mid-run keeps the count; only a reset after completion zeroes it for the next run.',
    catalogs: {
      events: [
        { name: 'startProduction', label: 'Start production' },
        { name: 'stopProduction', label: 'Stop production' },
        { name: 'unitCompleted', label: 'Unit completed' },
        { name: 'resetPressed', label: 'Reset pressed' },
      ],
      outputs: [
        { name: 'runningLamp', label: 'Producing', initial: false },
        { name: 'doneLamp', label: 'Target reached', initial: false },
      ],
      variables: [
        { name: 'produced', label: 'Units produced', type: 'number', initial: 0, min: 0, max: 1000 },
      ],
    },
    allowedNodes: ALL_NODES,
    constraints: [
      'Target is 4 units per run; completions past the target are ignored.',
      'Stop/restart preserves the count; reset (after completion) zeroes it.',
    ],
    acceptance: [
      'Four completions reach the target and stop production',
      'Mid-run counts survive a stop and restart',
      'Extra completions after the target change nothing',
      'Reset starts the next run from zero',
    ],
    passScore: 700,
    parNodes: 8,
    hints: [
      'Increment then branch on produced ≥ 4 — the same rhythm as a batch filler, different machine.',
      'Extra completions in the reached state still need a listener: a self-loop that changes nothing. Land the update before branching: a condition on the same transition sees the pre-update value, so return to a resting state (an internal emitted event works) and check from there.',
      'Each unit produced advances a counter; reaching four marks the target reached. Stopping keeps the count, while reset from the reached state zeroes it and returns to idle.',
    ],
    scenarios: [
      {
        name: 'Reach the target',
        category: 'standard',
        events: [
          ev(10, 'startProduction'),
          ev(20, 'unitCompleted'), ev(30, 'unitCompleted'), ev(40, 'unitCompleted'), ev(50, 'unitCompleted'),
        ],
        requirements: [
          { id: 'l47-count', text: 'Four units produced', expectation: { kind: 'finalVar', variable: 'produced', op: '==', value: 4 } },
          { id: 'l47-done', text: 'Done lamp lit', expectation: { kind: 'outputAtEnd', output: 'doneLamp', value: true } },
          { id: 'l47-running', text: 'Running stopped at target', expectation: { kind: 'outputSequence', output: 'runningLamp', values: [true, false] } },
          { id: 'l47-handles', text: 'Every unit handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Mid-run stop keeps count',
        category: 'edge',
        events: [ev(10, 'startProduction'), ev(20, 'unitCompleted'), ev(30, 'unitCompleted')],
        requirements: [
          { id: 'l47-edge-count', text: 'Two units banked', expectation: { kind: 'finalVar', variable: 'produced', op: '==', value: 2 } },
          { id: 'l47-edge-never', text: 'Done never reported', expectation: { kind: 'neverOutput', output: 'doneLamp', value: true } },
          { id: 'l47-edge-running', text: 'Still producing', expectation: { kind: 'outputAtEnd', output: 'runningLamp', value: true } },
          { id: 'l47-edge-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Overshoot, reset, run again',
        category: 'recovery',
        events: [
          ev(10, 'startProduction'),
          ev(20, 'unitCompleted'), ev(30, 'unitCompleted'), ev(40, 'unitCompleted'),
          ev(50, 'unitCompleted'), ev(60, 'unitCompleted'), ev(70, 'unitCompleted'),
          ev(80, 'resetPressed'),
          ev(90, 'startProduction'),
          ev(100, 'unitCompleted'), ev(110, 'unitCompleted'), ev(120, 'unitCompleted'), ev(130, 'unitCompleted'),
        ],
        requirements: [
          { id: 'l47-rec-count', text: 'Second run also stops at 4', expectation: { kind: 'finalVar', variable: 'produced', op: '==', value: 4 } },
          { id: 'l47-rec-done', text: 'Done reported twice', expectation: { kind: 'outputSequence', output: 'doneLamp', values: [true, false, true] } },
          { id: 'l47-rec-handles', text: 'Overshoot completions handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Never past target',
        category: 'safety',
        events: [
          ev(10, 'startProduction'),
          ev(20, 'unitCompleted'), ev(30, 'unitCompleted'), ev(40, 'unitCompleted'),
          ev(50, 'unitCompleted'), ev(60, 'unitCompleted'), ev(70, 'unitCompleted'),
        ],
        requirements: [
          { id: 'l47-safe-inv', text: 'Produced never exceeds 4', expectation: { kind: 'invariant', guard: varCmp('produced', '<=', 4) } },
          { id: 'l47-safe-count', text: 'Count held at target', expectation: { kind: 'finalVar', variable: 'produced', op: '==', value: 4 } },
        ],
      },
    ],
    starterGraph: starter(),
  },

  {
    id: 48,
    title: 'Fuel dispenser',
    certification: 5,
    endResult: 'Fueling stops at the payment limit or the tank limit — whichever comes first.',
    steps: ['Insert payment (+5 credits)', 'Fuel in unit pulses', 'Payment spent per unit', 'Stop at 12 units or 0 credit'],
    description:
      'A self-service fuel pump with two meters. Each payment insertion adds 5 credits; each delivered pulse adds 1 unit to the volume meter and spends 1 credit. Fueling stops the moment either limit bites: credit exhausted (stopped lamp) or the 12-unit vehicle tank full (stopped + full lamps). Returning the nozzle zeroes both meters for the next customer.',
    catalogs: {
      events: [
        { name: 'insertPayment', label: 'Insert payment (+5 credits)' },
        { name: 'startFueling', label: 'Start fueling' },
        { name: 'pulseDelivered', label: 'Unit delivered' },
        { name: 'stopFueling', label: 'Stop fueling' },
        { name: 'nozzleReturned', label: 'Nozzle returned' },
      ],
      outputs: [
        { name: 'fuelingLamp', label: 'Fueling', initial: false },
        { name: 'stoppedLamp', label: 'Stopped', initial: false },
        { name: 'fullLamp', label: 'Tank full', initial: false },
      ],
      variables: [
        { name: 'volume', label: 'Units delivered', type: 'number', initial: 0, min: 0, max: 50 },
        { name: 'paid', label: 'Credit remaining', type: 'number', initial: 0, min: 0, max: 50 },
      ],
    },
    allowedNodes: ALL_NODES,
    constraints: [
      '1 unit costs 1 credit; tank capacity is 12 units.',
      'Fueling can only continue while credit remains; volume never exceeds 12.',
    ],
    acceptance: [
      'Payment buys exactly that many units of fuel',
      'Fueling stops when the credit runs out',
      'Fueling stops with the full lamp at 12 units',
      'Returning the nozzle zeroes both meters',
    ],
    passScore: 700,
    parNodes: 12,
    hints: [
      'Check the purse before each pulse (paid > 0), then move both meters: volume +1, paid −1.',
      'After moving the meters, check the tank: volume ≥ 12 means the full stop, paid-out is the earlier check. Land the update before branching: a condition on the same transition sees the pre-update value, so return to a resting state (an internal emitted event works) and check from there.',
      'While paid credit remains, each pulse adds a litre and spends one unit of credit, stopping automatically at 12 litres; with no credit it stops immediately. Returning the nozzle resets both meters.',
    ],
    scenarios: [
      {
        name: 'Runs out of credit',
        category: 'standard',
        events: [
          ev(10, 'insertPayment'),
          ev(20, 'startFueling'),
          ev(30, 'pulseDelivered'), ev(40, 'pulseDelivered'), ev(50, 'pulseDelivered'),
          ev(60, 'pulseDelivered'), ev(70, 'pulseDelivered'), ev(80, 'pulseDelivered'), ev(90, 'pulseDelivered'),
        ],
        requirements: [
          { id: 'l48-volume', text: 'Exactly 5 units delivered for 5 credits', expectation: { kind: 'finalVar', variable: 'volume', op: '==', value: 5 } },
          { id: 'l48-paid', text: 'Credit spent', expectation: { kind: 'finalVar', variable: 'paid', op: '==', value: 0 } },
          { id: 'l48-stopped', text: 'Stopped lamp lit', expectation: { kind: 'outputAtEnd', output: 'stoppedLamp', value: true } },
          { id: 'l48-nofull', text: 'Tank-full never reported', expectation: { kind: 'neverOutput', output: 'fullLamp', value: true } },
          { id: 'l48-handles', text: 'Every pulse handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Tank fills first',
        category: 'edge',
        events: [
          ev(10, 'insertPayment'), ev(20, 'insertPayment'), ev(30, 'insertPayment'),
          ev(40, 'startFueling'),
          ev(50, 'pulseDelivered'), ev(60, 'pulseDelivered'), ev(70, 'pulseDelivered'), ev(80, 'pulseDelivered'),
          ev(90, 'pulseDelivered'), ev(100, 'pulseDelivered'), ev(110, 'pulseDelivered'), ev(120, 'pulseDelivered'),
          ev(130, 'pulseDelivered'), ev(140, 'pulseDelivered'), ev(150, 'pulseDelivered'), ev(160, 'pulseDelivered'),
          ev(170, 'pulseDelivered'), ev(180, 'pulseDelivered'),
        ],
        requirements: [
          { id: 'l48-edge-volume', text: 'Stopped at the 12-unit tank limit', expectation: { kind: 'finalVar', variable: 'volume', op: '==', value: 12 } },
          { id: 'l48-edge-paid', text: '3 credits unspent', expectation: { kind: 'finalVar', variable: 'paid', op: '==', value: 3 } },
          { id: 'l48-edge-full', text: 'Full lamp lit', expectation: { kind: 'outputAtEnd', output: 'fullLamp', value: true } },
          { id: 'l48-edge-handles', text: 'Post-stop pulses handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Next customer, fresh meters',
        category: 'recovery',
        events: [
          ev(10, 'insertPayment'),
          ev(20, 'startFueling'),
          ev(30, 'pulseDelivered'), ev(40, 'pulseDelivered'), ev(50, 'pulseDelivered'),
          ev(60, 'pulseDelivered'), ev(70, 'pulseDelivered'), ev(80, 'pulseDelivered'),
          ev(100, 'nozzleReturned'),
          ev(120, 'insertPayment'),
          ev(130, 'startFueling'),
          ev(140, 'pulseDelivered'), ev(150, 'pulseDelivered'), ev(160, 'pulseDelivered'),
        ],
        requirements: [
          { id: 'l48-rec-volume', text: 'Second customer starts from zero', expectation: { kind: 'finalVar', variable: 'volume', op: '==', value: 3 } },
          { id: 'l48-rec-paid', text: 'Second session credit tracked', expectation: { kind: 'finalVar', variable: 'paid', op: '==', value: 2 } },
          { id: 'l48-rec-fueling', text: 'Fueling again at the end', expectation: { kind: 'outputAtEnd', output: 'fuelingLamp', value: true } },
          { id: 'l48-rec-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Never past either limit',
        category: 'safety',
        events: [
          ev(10, 'insertPayment'), ev(20, 'insertPayment'), ev(30, 'insertPayment'),
          ev(40, 'startFueling'),
          ev(50, 'pulseDelivered'), ev(60, 'pulseDelivered'), ev(70, 'pulseDelivered'), ev(80, 'pulseDelivered'),
          ev(90, 'pulseDelivered'), ev(100, 'pulseDelivered'), ev(110, 'pulseDelivered'), ev(120, 'pulseDelivered'),
          ev(130, 'pulseDelivered'), ev(140, 'pulseDelivered'), ev(150, 'pulseDelivered'), ev(160, 'pulseDelivered'),
          ev(170, 'pulseDelivered'), ev(180, 'pulseDelivered'),
        ],
        requirements: [
          { id: 'l48-safe-inv', text: 'Volume never exceeds the 12-unit tank', expectation: { kind: 'invariant', guard: varCmp('volume', '<=', 12) } },
          { id: 'l48-safe-lamps', text: 'Fueling lamp off once full', expectation: { kind: 'invariant', guard: notBoth('fuelingLamp', 'fullLamp') } },
          { id: 'l48-safe-volume', text: 'Volume held at capacity', expectation: { kind: 'finalVar', variable: 'volume', op: '==', value: 12 } },
        ],
      },
    ],
    starterGraph: starter(),
  },

  {
    id: 49,
    title: 'Sensor running average',
    certification: 5,
    endResult: 'The controller alerts when the average reading rises above 3.',
    steps: ['Collect readings', 'Track average vs 3', 'Alert after 3+ readings above threshold'],
    description:
      'A process monitor watches a sensor whose readings arrive as values 2, 3, or 4. It keeps a running average: after at least 3 readings, if the average is strictly above 3 the alert lamp fires and latches. (Hint for the bookkeeping: instead of dividing, track the balance — each reading adds (value − 3) to it, so a positive balance after 3+ readings is exactly “average above 3”.) A reset clears both the balance and the reading count.',
    catalogs: {
      events: [
        {
          name: 'readingReceived',
          label: 'Sensor reading',
          payloadFields: [{ name: 'value', label: 'Reading', type: 'number' }],
        },
        { name: 'resetPressed', label: 'Reset pressed' },
      ],
      outputs: [
        { name: 'collectLamp', label: 'Collecting', initial: false },
        { name: 'alertLamp', label: 'Average above threshold', initial: false },
      ],
      variables: [
        { name: 'balance', label: 'Sum of (reading − 3)', type: 'number', initial: 0, min: -10, max: 10 },
        { name: 'readings', label: 'Readings taken', type: 'number', initial: 0, min: 0, max: 20 },
      ],
    },
    allowedNodes: ALL_NODES,
    constraints: [
      'Alert requires at least 3 readings and an average strictly above 3 (balance > 0).',
      'Once alerted, readings no longer change the statistics until reset.',
    ],
    acceptance: [
      'Three high readings raise the alert',
      'Low readings keep the average below the alert threshold',
      'An average of exactly 3 does not alert',
      'Reset clears the statistics and collecting starts over',
    ],
    passScore: 700,
    parNodes: 12,
    hints: [
      'Readings adjust a running balance: 2 lowers it, 4 raises it, and 3 leaves it unchanged; every reading also increments a reading count.',
      'Average > 3 is balance > 0 once count ≥ 3 — one compound condition after the count bump. Land the update before branching: a condition on the same transition sees the pre-update value, so return to a resting state (an internal emitted event works) and check from there.',
      'Each reading updates the balance and bumps the count; once three readings have been taken and the balance is positive, the system triggers. Reset zeroes both values.',
    ],
    scenarios: [
      {
        name: 'Three high readings alert',
        category: 'standard',
        events: [ev(10, 'readingReceived', { value: 4 }), ev(20, 'readingReceived', { value: 4 }), ev(30, 'readingReceived', { value: 4 })],
        requirements: [
          { id: 'l49-alert', text: 'Alert latched', expectation: { kind: 'outputAtEnd', output: 'alertLamp', value: true } },
          { id: 'l49-balance', text: 'Balance is +3', expectation: { kind: 'finalVar', variable: 'balance', op: '==', value: 3 } },
          { id: 'l49-count', text: 'Three readings counted', expectation: { kind: 'finalVar', variable: 'readings', op: '==', value: 3 } },
          { id: 'l49-handles', text: 'Every reading handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Climbs above average mid-stream',
        category: 'edge',
        events: [
          ev(10, 'readingReceived', { value: 2 }), ev(20, 'readingReceived', { value: 2 }),
          ev(30, 'readingReceived', { value: 4 }), ev(40, 'readingReceived', { value: 4 }),
          ev(50, 'readingReceived', { value: 4 }), ev(60, 'readingReceived', { value: 4 }),
        ],
        requirements: [
          { id: 'l49-edge-alert', text: 'Alert fires once the average crosses', expectation: { kind: 'outputAtEnd', output: 'alertLamp', value: true } },
          { id: 'l49-edge-balance', text: 'Statistics froze at the trigger (+1)', expectation: { kind: 'finalVar', variable: 'balance', op: '==', value: 1 } },
          { id: 'l49-edge-count', text: 'Five readings counted before the latch', expectation: { kind: 'finalVar', variable: 'readings', op: '==', value: 5 } },
          { id: 'l49-edge-handles', text: 'Post-alert reading handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Stays below threshold',
        category: 'edge',
        events: [
          ev(10, 'readingReceived', { value: 2 }), ev(20, 'readingReceived', { value: 3 }),
          ev(30, 'readingReceived', { value: 2 }), ev(40, 'readingReceived', { value: 3 }),
        ],
        requirements: [
          { id: 'l49-never', text: 'Alert never fires', expectation: { kind: 'neverOutput', output: 'alertLamp', value: true } },
          { id: 'l49-neg', text: 'Balance is −2', expectation: { kind: 'finalVar', variable: 'balance', op: '==', value: -2 } },
          { id: 'l49-below-count', text: 'Four readings counted', expectation: { kind: 'finalVar', variable: 'readings', op: '==', value: 4 } },
          { id: 'l49-below-handles', text: 'Every reading handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Reset and alert again',
        category: 'recovery',
        events: [
          ev(10, 'readingReceived', { value: 4 }), ev(20, 'readingReceived', { value: 4 }), ev(30, 'readingReceived', { value: 4 }),
          ev(40, 'resetPressed'),
          ev(50, 'readingReceived', { value: 2 }), ev(60, 'readingReceived', { value: 4 }),
          ev(70, 'readingReceived', { value: 4 }), ev(80, 'readingReceived', { value: 4 }),
        ],
        requirements: [
          { id: 'l49-rec-alert', text: 'Alert, reset, alert again', expectation: { kind: 'outputSequence', output: 'alertLamp', values: [true, false, true] } },
          { id: 'l49-rec-balance', text: 'Balance rebuilt to +1', expectation: { kind: 'finalVar', variable: 'balance', op: '==', value: 1 } },
          { id: 'l49-rec-count', text: 'Count restarted (3 to retrigger)', expectation: { kind: 'finalVar', variable: 'readings', op: '==', value: 3 } },
          { id: 'l49-rec-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Exactly on threshold stays quiet',
        category: 'safety',
        events: [ev(10, 'readingReceived', { value: 3 }), ev(20, 'readingReceived', { value: 3 }), ev(30, 'readingReceived', { value: 3 })],
        requirements: [
          { id: 'l49-safe-never', text: 'Average of exactly 3 never alerts', expectation: { kind: 'neverOutput', output: 'alertLamp', value: true } },
          { id: 'l49-safe-inv', text: 'Alert lamp only ever lit with a positive balance', expectation: { kind: 'invariant', guard: { kind: 'not', expr: { kind: 'and', exprs: [outIs('alertLamp'), varCmp('balance', '<=', 0)] } } } },
          { id: 'l49-safe-balance', text: 'Balance zero', expectation: { kind: 'finalVar', variable: 'balance', op: '==', value: 0 } },
        ],
      },
    ],
    starterGraph: starter(),
  },

  {
    id: 50,
    title: 'Warehouse inventory distribution',
    certification: 5,
    endResult: 'Orders drain stock, shortages are tracked, and restocks reconcile.',
    steps: ['Orders consume stock', 'Empty stock records shortages', 'Restock adds 3', 'Reconcile clears shortages'],
    description:
      'A warehouse pick station starts with 4 units in stock. Each order consumes one unit while stock remains. Orders arriving at zero stock cannot be filled: they increment a shortages counter instead. A stock delivery adds 3 units, and a reconcile action (once the delivery covers the backlog) clears the shortage ledger.',
    catalogs: {
      events: [
        { name: 'orderReceived', label: 'Order received' },
        { name: 'stockDelivered', label: 'Stock delivered (+3)' },
        { name: 'reconcilePressed', label: 'Reconcile pressed' },
      ],
      outputs: [
        { name: 'readyLamp', label: 'Stock available', initial: false },
        { name: 'shortageLamp', label: 'Out of stock', initial: false },
      ],
      variables: [
        { name: 'stock', label: 'Units in stock', type: 'number', initial: 4, min: 0, max: 50 },
        { name: 'shortages', label: 'Unfilled orders', type: 'number', initial: 0, min: 0, max: 50 },
      ],
    },
    allowedNodes: ALL_NODES,
    constraints: [
      'Stock starts at 4; each filled order removes 1; deliveries add 3.',
      'Unfilled orders increment shortages; reconcile zeroes the shortage ledger.',
    ],
    acceptance: [
      'Orders consume stock one unit at a time',
      'Orders at zero stock accumulate as shortages',
      'A delivery restocks and clears the shortage lamp',
      'Reconcile clears the shortage ledger',
    ],
    passScore: 700,
    parNodes: 9,
    hints: [
      'Two resting moods: stocked (stock > 0) and shortage (stock == 0), revisited by a stock check after every change.',
      'Orders in the shortage mood bump the shortages counter instead of touching stock. Land the update before branching: a condition on the same transition sees the pre-update value, so return to a resting state (an internal emitted event works) and check from there.',
      'Orders lower stock or, when short, record a shortage; deliveries add three units, and reconciling zeroes the shortage count before stock is checked again.',
    ],
    scenarios: [
      {
        name: 'Orders fulfilled from stock',
        category: 'standard',
        events: [ev(10, 'orderReceived'), ev(20, 'orderReceived'), ev(30, 'orderReceived')],
        requirements: [
          { id: 'l50-stock', text: 'One unit remains', expectation: { kind: 'finalVar', variable: 'stock', op: '==', value: 1 } },
          { id: 'l50-noshort', text: 'No shortages recorded', expectation: { kind: 'finalVar', variable: 'shortages', op: '==', value: 0 } },
          { id: 'l50-ready', text: 'Still stocked', expectation: { kind: 'outputAtEnd', output: 'readyLamp', value: true } },
          { id: 'l50-handles', text: 'Every order handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Stock runs out, shortages pile up',
        category: 'edge',
        events: [
          ev(10, 'orderReceived'), ev(20, 'orderReceived'), ev(30, 'orderReceived'),
          ev(40, 'orderReceived'), ev(50, 'orderReceived'), ev(60, 'orderReceived'),
        ],
        requirements: [
          { id: 'l50-edge-stock', text: 'Stock exhausted', expectation: { kind: 'finalVar', variable: 'stock', op: '==', value: 0 } },
          { id: 'l50-edge-short', text: 'Two shortages recorded', expectation: { kind: 'finalVar', variable: 'shortages', op: '==', value: 2 } },
          { id: 'l50-edge-lamp', text: 'Shortage lamp lit', expectation: { kind: 'outputAtEnd', output: 'shortageLamp', value: true } },
          { id: 'l50-edge-handles', text: 'Every order handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Restock, reconcile, resume',
        category: 'recovery',
        events: [
          ev(10, 'orderReceived'), ev(20, 'orderReceived'), ev(30, 'orderReceived'),
          ev(40, 'orderReceived'), ev(50, 'orderReceived'), ev(60, 'orderReceived'),
          ev(70, 'stockDelivered'),
          ev(80, 'reconcilePressed'),
          ev(90, 'orderReceived'), ev(100, 'orderReceived'),
        ],
        requirements: [
          { id: 'l50-rec-stock', text: 'One unit left after restock and two orders', expectation: { kind: 'finalVar', variable: 'stock', op: '==', value: 1 } },
          { id: 'l50-rec-short', text: 'Shortage ledger reconciled to zero', expectation: { kind: 'finalVar', variable: 'shortages', op: '==', value: 0 } },
          { id: 'l50-rec-lamp', text: 'Shortage lamp cleared by the delivery', expectation: { kind: 'outputSequence', output: 'shortageLamp', values: [true, false] } },
          { id: 'l50-rec-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Shortages only from empty stock',
        category: 'safety',
        events: [
          ev(10, 'orderReceived'), ev(20, 'orderReceived'), ev(30, 'orderReceived'),
          ev(40, 'orderReceived'), ev(50, 'orderReceived'), ev(60, 'orderReceived'),
        ],
        requirements: [
          { id: 'l50-safe-inv', text: 'Shortages exist only when stock is empty', expectation: { kind: 'invariant', guard: { kind: 'or', exprs: [varCmp('shortages', '<=', 0), varCmp('stock', '==', 0)] } } },
          { id: 'l50-safe-lamps', text: 'Stocked and shortage lamps never together', expectation: { kind: 'invariant', guard: notBoth('readyLamp', 'shortageLamp') } },
          { id: 'l50-safe-short', text: 'Two shortages booked', expectation: { kind: 'finalVar', variable: 'shortages', op: '==', value: 2 } },
        ],
      },
    ],
    starterGraph: starter(),
  },
];
