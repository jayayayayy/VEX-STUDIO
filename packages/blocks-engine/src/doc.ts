import * as v from 'valibot';

/**
 * A blocks file (`.blocks`): the robot's devices plus the Blockly workspace,
 * saved with Blockly's own JSON serialisation.
 */
export const BLOCKS_FORMAT = 'viq-blocks';
export const BLOCKS_FORMAT_VERSION = 1;
/** The IQ (2nd gen) Brain has 12 Smart Ports (VEX product page 228-6480). */
export const PORT_COUNT = 12;

const Name = v.pipe(
  v.string(),
  v.regex(/^[A-Za-z_][A-Za-z0-9_]{0,39}$/, 'must be a valid Python name'),
);
const Port = v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(PORT_COUNT));

const SensorTypes = ['bumper', 'touchled', 'distance', 'optical'] as const;

export const DeviceSchema = v.variant('type', [
  v.object({
    type: v.literal('drivetrain'),
    name: Name,
    leftPort: Port,
    rightPort: Port,
    gyro: v.picklist(['inertial', 'none']),
    wheelTravel: v.pipe(v.number(), v.minValue(10), v.maxValue(2000)),
  }),
  v.object({ type: v.literal('motor'), name: Name, port: Port, reversed: v.boolean() }),
  v.object({ type: v.picklist(SensorTypes), name: Name, port: Port }),
]);

export type Device = v.InferOutput<typeof DeviceSchema>;
export type DeviceType = Device['type'];
export type SensorType = (typeof SensorTypes)[number];

export const DEVICE_LABELS: Record<DeviceType, string> = {
  drivetrain: 'Drivetrain',
  motor: 'Motor',
  bumper: 'Bumper Switch',
  touchled: 'Touch LED',
  distance: 'Distance Sensor',
  optical: 'Optical Sensor',
};

const DocSchema = v.object({
  format: v.literal(BLOCKS_FORMAT),
  formatVersion: v.literal(BLOCKS_FORMAT_VERSION),
  devices: v.pipe(v.array(DeviceSchema), v.maxLength(24)),
  workspace: v.record(v.string(), v.unknown()),
});

export interface BlocksDoc {
  format: typeof BLOCKS_FORMAT;
  formatVersion: typeof BLOCKS_FORMAT_VERSION;
  devices: Device[];
  /** Blockly workspace serialisation (`Blockly.serialization.workspaces.save`). */
  workspace: Record<string, unknown>;
}

export type BlocksParseResult = { ok: true; doc: BlocksDoc } | { ok: false; error: string };

/** Reads a blocks file. Never throws: a damaged file is reported, not loaded. */
export function parseBlocksDoc(text: string): BlocksParseResult {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, error: 'This blocks file is not valid JSON.' };
  }
  if (
    typeof raw === 'object' &&
    raw !== null &&
    (raw as { formatVersion?: unknown }).formatVersion !== undefined
  ) {
    const ver = (raw as { formatVersion: unknown }).formatVersion;
    if (typeof ver === 'number' && ver > BLOCKS_FORMAT_VERSION) {
      return { ok: false, error: 'This blocks file was made by a newer version of VEX IQ Studio.' };
    }
  }
  const res = v.safeParse(DocSchema, raw);
  if (!res.success) {
    const i = res.issues[0];
    const path = i.path?.map((p) => String(p.key)).join('.');
    return {
      ok: false,
      error: `This blocks file is damaged (${path ? `${path}: ` : ''}${i.message}).`,
    };
  }
  return { ok: true, doc: res.output as BlocksDoc };
}

export function serializeBlocksDoc(doc: BlocksDoc): string {
  return JSON.stringify(doc, null, 1) + '\n';
}

/** Default devices for a new blocks file: the drivetrain from the reference's SmartDrive example. */
export const DEFAULT_DEVICES: Device[] = [
  {
    type: 'drivetrain',
    name: 'drivetrain',
    leftPort: 1,
    rightPort: 6,
    gyro: 'inertial',
    wheelTravel: 200,
  },
];

export function newBlocksDoc(
  workspace: Record<string, unknown> = startWorkspace(),
  devices = DEFAULT_DEVICES,
): BlocksDoc {
  return {
    format: BLOCKS_FORMAT,
    formatVersion: BLOCKS_FORMAT_VERSION,
    devices: structuredClone(devices),
    workspace,
  };
}

/** A workspace with only the "when started" block. */
export function startWorkspace(next?: Record<string, unknown>): Record<string, unknown> {
  return {
    blocks: {
      languageVersion: 0,
      blocks: [
        {
          type: 'viq_when_started',
          id: 'start',
          x: 40,
          y: 40,
          ...(next ? { next: { block: next } } : {}),
        },
      ],
    },
  };
}

/** Ports a device occupies. */
export function portsOf(d: Device): number[] {
  return d.type === 'drivetrain' ? [d.leftPort, d.rightPort] : [d.port];
}

/** Names the generated program defines itself; devices may not use them. */
export const RESERVED_NAMES = [
  'brain',
  'brain_inertial',
  'controller',
  'left_drive_smart',
  'right_drive_smart',
];

export function deviceProblems(devices: readonly Device[]): string[] {
  const out: string[] = [];
  const names = new Set<string>();
  const ports = new Map<number, string>();
  let drivetrains = 0;
  for (const d of devices) {
    if (RESERVED_NAMES.includes(d.name))
      out.push(`"${d.name}" is used by the program itself; choose another name.`);
    if (names.has(d.name)) out.push(`Two devices are named "${d.name}".`);
    names.add(d.name);
    for (const p of portsOf(d)) {
      const other = ports.get(p);
      if (other) out.push(`Port ${p} is used by both ${other} and ${d.name}.`);
      else ports.set(p, d.name);
    }
    if (d.type === 'drivetrain') drivetrains++;
  }
  if (drivetrains > 1) out.push('Only one drivetrain is supported.');
  return out;
}
