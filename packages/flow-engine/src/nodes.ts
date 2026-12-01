import type { DeviceType } from '@viq/blocks-engine';

/**
 * The steps a flow can contain. Every step turns into one call or statement
 * from the VEX IQ (2nd gen) Python reference (api.vex.com/iq2); the compiler
 * in compile.ts is the only place that writes them, so this file holds only
 * what an editor needs: names, ports and the fields to show.
 */

export type NodeGroup = 'Flow' | 'Drive' | 'Motors' | 'Screen' | 'Sensing';

export type FieldSpec =
  | { name: string; label: string; kind: 'number'; default: number; min?: number; max?: number }
  | { name: string; label: string; kind: 'text'; default: string; maxLength: number }
  | {
      name: string;
      label: string;
      kind: 'choice';
      default: string;
      options: readonly (readonly [label: string, value: string])[];
    }
  | { name: string; label: string; kind: 'device' };

/** A field that only applies when another field has a given value. */
export type FieldWhen = { field: string; equals: string };

export interface NodePort {
  id: 'next' | 'body' | 'yes' | 'no';
  label: string;
}

export interface NodeSpec {
  type: string;
  title: string;
  group: NodeGroup;
  /** One line shown in the palette. */
  tip: string;
  /** Where the flow can continue from this step. */
  ports: readonly NodePort[];
  fields: readonly (FieldSpec & { when?: FieldWhen })[];
  /** The device type the `device` field must name, when that is fixed. */
  device?: DeviceType;
}

const NEXT: NodePort = { id: 'next', label: 'then' };
const DIRECTION = [
  ['forward', 'FORWARD'],
  ['reverse', 'REVERSE'],
] as const;
const TURN = [
  ['right', 'RIGHT'],
  ['left', 'LEFT'],
] as const;

/** What a condition looks at, and the kind of device it needs. */
export const CHECKS = [
  ['bumper is pressed', 'bumper_pressed', 'bumper'],
  ['Touch LED is pressed', 'touchled_pressed', 'touchled'],
  ['distance sensor sees an object', 'distance_found', 'distance'],
  ['distance is less than (mm)', 'distance_below', 'distance'],
  ['optical sensor is near an object', 'optical_near', 'optical'],
] as const satisfies readonly (readonly [string, string, DeviceType])[];

export const deviceTypeForCheck = (check: string): DeviceType | undefined =>
  CHECKS.find((c) => c[1] === check)?.[2];

const CONDITION_FIELDS: NodeSpec['fields'] = [
  {
    name: 'check',
    label: 'Check that the',
    kind: 'choice',
    default: 'bumper_pressed',
    options: CHECKS.map((c) => [c[0], c[1]] as const),
  },
  { name: 'device', label: 'Device', kind: 'device' },
  {
    name: 'value',
    label: 'Millimetres',
    kind: 'number',
    default: 100,
    min: 0,
    max: 5000,
    when: { field: 'check', equals: 'distance_below' },
  },
];

export const NODE_SPECS: readonly NodeSpec[] = [
  {
    type: 'start',
    title: 'Start',
    group: 'Flow',
    tip: 'The program begins here.',
    ports: [NEXT],
    fields: [],
  },
  {
    type: 'end',
    title: 'End',
    group: 'Flow',
    tip: 'The program stops following the flow here.',
    ports: [],
    fields: [],
  },
  {
    type: 'repeat',
    title: 'Repeat',
    group: 'Flow',
    tip: 'Run the steps in "each time" a number of times, then carry on.',
    ports: [{ id: 'body', label: 'each time' }, NEXT],
    fields: [{ name: 'count', label: 'Times', kind: 'number', default: 4, min: 1, max: 1000 }],
  },
  {
    type: 'forever',
    title: 'Forever',
    group: 'Flow',
    tip: 'Run the steps in "each time" again and again.',
    ports: [{ id: 'body', label: 'each time' }],
    fields: [],
  },
  {
    type: 'if',
    title: 'If',
    group: 'Flow',
    tip: 'Choose a path by checking a sensor.',
    ports: [
      { id: 'yes', label: 'yes' },
      { id: 'no', label: 'no' },
    ],
    fields: CONDITION_FIELDS,
  },
  {
    type: 'wait_until',
    title: 'Wait until',
    group: 'Flow',
    tip: 'Pause until a sensor check is true.',
    ports: [NEXT],
    fields: CONDITION_FIELDS,
  },
  {
    type: 'wait',
    title: 'Wait',
    group: 'Flow',
    tip: 'Pause for a number of seconds.',
    ports: [NEXT],
    fields: [{ name: 'seconds', label: 'Seconds', kind: 'number', default: 1, min: 0, max: 3600 }],
  },
  {
    type: 'drive',
    title: 'Drive',
    group: 'Drive',
    tip: 'Drive a set distance, then continue.',
    ports: [NEXT],
    fields: [
      {
        name: 'direction',
        label: 'Direction',
        kind: 'choice',
        default: 'FORWARD',
        options: DIRECTION,
      },
      { name: 'distance', label: 'Distance', kind: 'number', default: 200, min: 0, max: 100000 },
      {
        name: 'units',
        label: 'Unit',
        kind: 'choice',
        default: 'MM',
        options: [
          ['mm', 'MM'],
          ['inches', 'INCHES'],
        ],
      },
    ],
  },
  {
    type: 'turn',
    title: 'Turn',
    group: 'Drive',
    tip: 'Turn by an angle, then continue.',
    ports: [NEXT],
    fields: [
      { name: 'direction', label: 'Direction', kind: 'choice', default: 'RIGHT', options: TURN },
      { name: 'angle', label: 'Degrees', kind: 'number', default: 90, min: 0, max: 3600 },
    ],
  },
  {
    type: 'speed',
    title: 'Drive speed',
    group: 'Drive',
    tip: 'Set how fast the robot drives.',
    ports: [NEXT],
    fields: [{ name: 'velocity', label: 'Percent', kind: 'number', default: 50, min: 0, max: 100 }],
  },
  {
    type: 'stop',
    title: 'Stop driving',
    group: 'Drive',
    tip: 'Stop the drivetrain.',
    ports: [NEXT],
    fields: [],
  },
  {
    type: 'spin',
    title: 'Spin motor',
    group: 'Motors',
    tip: 'Spin one motor by an amount, then continue.',
    ports: [NEXT],
    device: 'motor',
    fields: [
      { name: 'device', label: 'Motor', kind: 'device' },
      {
        name: 'direction',
        label: 'Direction',
        kind: 'choice',
        default: 'FORWARD',
        options: DIRECTION,
      },
      { name: 'amount', label: 'Amount', kind: 'number', default: 90, min: 0, max: 100000 },
      {
        name: 'units',
        label: 'Unit',
        kind: 'choice',
        default: 'DEGREES',
        options: [
          ['degrees', 'DEGREES'],
          ['turns', 'TURNS'],
        ],
      },
    ],
  },
  {
    type: 'print',
    title: 'Print on Brain',
    group: 'Screen',
    tip: 'Show text on the Brain screen.',
    ports: [NEXT],
    fields: [{ name: 'text', label: 'Text', kind: 'text', default: 'Hello', maxLength: 80 }],
  },
  {
    type: 'clear',
    title: 'Clear screen',
    group: 'Screen',
    tip: 'Clear the Brain screen.',
    ports: [NEXT],
    fields: [],
  },
  {
    type: 'led',
    title: 'Touch LED color',
    group: 'Sensing',
    tip: 'Set the colour of a Touch LED.',
    ports: [NEXT],
    device: 'touchled',
    fields: [
      { name: 'device', label: 'Touch LED', kind: 'device' },
      {
        name: 'color',
        label: 'Colour',
        kind: 'choice',
        default: 'Color.RED',
        options: [
          ['red', 'Color.RED'],
          ['green', 'Color.GREEN'],
          ['blue', 'Color.BLUE'],
          ['white', 'Color.WHITE'],
          ['yellow', 'Color.YELLOW'],
          ['orange', 'Color.ORANGE'],
          ['purple', 'Color.PURPLE'],
        ],
      },
    ],
  },
];

export const NODE_SPEC = new Map(NODE_SPECS.map((s) => [s.type, s]));
export const NODE_TYPES = NODE_SPECS.map((s) => s.type) as [string, ...string[]];

/** The values a node starts with when it is added. */
export function defaultData(type: string): Record<string, string | number | boolean> {
  const out: Record<string, string | number | boolean> = {};
  for (const f of NODE_SPEC.get(type)?.fields ?? []) {
    if (f.kind !== 'device') out[f.name] = f.default;
  }
  return out;
}
