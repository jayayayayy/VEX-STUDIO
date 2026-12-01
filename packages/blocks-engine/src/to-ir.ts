import {
  call,
  constant,
  isIdentifier,
  validate,
  type BinaryOp,
  type DeviceDecl,
  type Expr,
  type FunctionDecl,
  type HandlerDecl,
  type Program,
  type Stmt,
} from '@viq/vex-ir';
import { BLOCK_DEFINITIONS } from './blocks';
import { deviceProblems, type BlocksDoc, type Device, type DeviceType } from './doc';

/** A problem shown on a block (`blockId`) or on the program as a whole. */
export interface BlocksProblem {
  severity: 'error' | 'warning';
  message: string;
  blockId?: string;
}

interface SBlock {
  type: string;
  id?: string;
  fields?: Record<string, unknown>;
  inputs?: Record<string, { block?: SBlock; shadow?: SBlock }>;
  next?: { block?: SBlock };
  extraState?: Record<string, unknown>;
}

const EVENT_BLOCKS = new Set([
  'viq_when_bumper',
  'viq_when_touchled',
  'viq_when_controller_button',
  'viq_when_controller_axis',
]);

const COMPARE: Record<string, BinaryOp> = {
  EQ: '==',
  NEQ: '!=',
  LT: '<',
  LTE: '<=',
  GT: '>',
  GTE: '>=',
};
const ARITH: Record<string, BinaryOp> = {
  ADD: '+',
  MINUS: '-',
  MULTIPLY: '*',
  DIVIDE: '/',
  POWER: '**',
};

/**
 * The values each fixed dropdown may hold, by block type and field name.
 * A saved file is untrusted input: a value outside these never reaches the Python.
 * (Device dropdowns are checked against the file's own devices instead.)
 */
const ALLOWED_CHOICES: Map<string, Map<string, Set<string>>> = (() => {
  const out = new Map<string, Map<string, Set<string>>>();
  for (const def of BLOCK_DEFINITIONS) {
    const args =
      (def.args0 as
        | { type?: string; name?: string; options?: [string, string][]; deviceType?: string }[]
        | undefined) ?? [];
    for (const a of args) {
      if (a.type !== 'field_dropdown' || !a.name || !a.options || a.deviceType) continue;
      const fields = out.get(def.type) ?? new Map<string, Set<string>>();
      fields.set(a.name, new Set(a.options.map((o) => o[1])));
      out.set(def.type, fields);
    }
  }
  return out;
})();

/** Turns any label into a Python name. */
export function toIdentifier(label: string, taken: Set<string>): string {
  let base = label
    .trim()
    .replace(/[^A-Za-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '');
  if (!base) base = 'item';
  if (/^\d/.test(base)) base = `_${base}`;
  if (!isIdentifier(base)) base = `${base}_`;
  let name = base;
  for (let n = 2; taken.has(name); n++) name = `${base}_${n}`;
  taken.add(name);
  return name;
}

export interface Conversion {
  program: Program;
  problems: BlocksProblem[];
}

/**
 * Converts a blocks file into VEX IR. Pure: works on the saved JSON, with
 * no Blockly runtime, so the same code runs in tests and in the editor.
 */
export function blocksToIR(doc: BlocksDoc, sourcePath = 'blocks'): Conversion {
  const problems: BlocksProblem[] = deviceProblems(doc.devices).map((message) => ({
    severity: 'error' as const,
    message,
  }));
  const ws = doc.workspace as {
    blocks?: { blocks?: SBlock[] };
    variables?: { id: string; name: string }[];
  };
  const top = ws.blocks?.blocks ?? [];

  const taken = new Set<string>([
    'brain',
    'brain_inertial',
    'controller',
    'left_drive_smart',
    'right_drive_smart',
    'repeat_count',
  ]);
  for (const d of doc.devices) taken.add(d.name);

  // Variables: Blockly ids -> Python names.
  const varNames = new Map<string, string>();
  for (const variable of ws.variables ?? [])
    varNames.set(variable.id, toIdentifier(variable.name, taken));
  // Functions: Blockly names -> Python names, assigned before bodies so calls resolve.
  const funcNames = new Map<string, string>();
  for (const b of top) {
    if (b.type.startsWith('procedures_def')) {
      const label = String(b.fields?.NAME ?? 'my block');
      if (!funcNames.has(label)) funcNames.set(label, toIdentifier(label, taken));
    }
  }

  const devicesByName = new Map(doc.devices.map((d) => [d.name, d]));
  const drivetrain = doc.devices.find((d) => d.type === 'drivetrain');
  let usesController = false;
  const problem = (b: SBlock, message: string, severity: 'error' | 'warning' = 'error') =>
    problems.push({ severity, message, ...(b.id ? { blockId: b.id } : {}) });

  const field = (b: SBlock, name: string): string => {
    const f = b.fields?.[name];
    const text =
      f && typeof f === 'object' && 'id' in (f as object)
        ? String((f as { id: unknown }).id)
        : f === undefined || f === null
          ? ''
          : String(f);
    const allowed = ALLOWED_CHOICES.get(b.type)?.get(name);
    if (allowed && text !== '' && !allowed.has(text)) {
      problem(b, `"${text.slice(0, 40)}" is not one of this block's choices. Choose again.`);
      return '';
    }
    return text;
  };
  const missing = (b: SBlock, what: string): Expr => ({
    k: 'missing',
    what,
    ...(b.id ? { src: b.id } : {}),
  });

  const deviceOf = (b: SBlock, type: DeviceType): string | undefined => {
    const name = field(b, 'DEVICE');
    const d = devicesByName.get(name);
    if (!d || d.type !== type) {
      problem(
        b,
        name
          ? `There is no ${type} named "${name}". Choose one in the block.`
          : `Add a ${type} in Devices, then choose it in this block.`,
      );
      return undefined;
    }
    return d.name;
  };
  const needDrivetrain = (b: SBlock): string | undefined => {
    if (!drivetrain) problem(b, 'Add a drivetrain in Devices to use drivetrain blocks.');
    return drivetrain?.name;
  };

  const input = (b: SBlock, name: string, what: string): Expr => {
    const slot = b.inputs?.[name];
    const child = slot?.block ?? slot?.shadow;
    if (!child) {
      problem(b, `Fill in ${what}.`);
      return missing(b, what);
    }
    return value(child);
  };

  const methodCall = (b: SBlock, target: string | undefined, name: string, args: Expr[]): Expr =>
    target ? call(target, name, args, b.id) : missing(b, 'a device');

  function value(b: SBlock): Expr {
    switch (b.type) {
      case 'math_number': {
        const n = Number(field(b, 'NUM'));
        return { k: 'num', value: Number.isFinite(n) ? n : 0 };
      }
      case 'text':
        return { k: 'str', value: field(b, 'TEXT') };
      case 'logic_boolean':
        return { k: 'bool', value: field(b, 'BOOL') === 'TRUE' };
      case 'logic_negate':
        return { k: 'not', value: input(b, 'BOOL', 'the condition') };
      case 'logic_compare':
        return {
          k: 'bin',
          op: COMPARE[field(b, 'OP')] ?? '==',
          left: input(b, 'A', 'the left side'),
          right: input(b, 'B', 'the right side'),
        };
      case 'logic_operation':
        return {
          k: 'bin',
          op: field(b, 'OP') === 'OR' ? 'or' : 'and',
          left: input(b, 'A', 'the left condition'),
          right: input(b, 'B', 'the right condition'),
        };
      case 'math_arithmetic':
        return {
          k: 'bin',
          op: ARITH[field(b, 'OP')] ?? '+',
          left: input(b, 'A', 'the first number'),
          right: input(b, 'B', 'the second number'),
        };
      case 'variables_get': {
        const name = varNames.get(field(b, 'VAR'));
        return name ? { k: 'var', name } : missing(b, 'a variable');
      }
      case 'procedures_callreturn':
        return callProcedure(b);
      case 'viq_drive_heading':
        return methodCall(b, needDrivetrain(b), 'heading', [constant('DEGREES')]);
      case 'viq_drive_is_done':
        return methodCall(b, needDrivetrain(b), 'is_done', []);
      case 'viq_motor_position':
        return methodCall(b, deviceOf(b, 'motor'), 'position', [constant('DEGREES')]);
      case 'viq_motor_is_spinning':
        return methodCall(b, deviceOf(b, 'motor'), 'is_spinning', []);
      case 'viq_bumper_pressing':
        return methodCall(b, deviceOf(b, 'bumper'), 'pressing', []);
      case 'viq_touchled_pressing':
        return methodCall(b, deviceOf(b, 'touchled'), 'pressing', []);
      case 'viq_distance_found':
        return methodCall(b, deviceOf(b, 'distance'), 'is_object_detected', []);
      case 'viq_distance_value':
        return methodCall(b, deviceOf(b, 'distance'), 'object_distance', [
          constant(field(b, 'UNITS') || 'MM'),
        ]);
      case 'viq_optical_near':
        return methodCall(b, deviceOf(b, 'optical'), 'is_near_object', []);
      case 'viq_optical_brightness':
        return methodCall(b, deviceOf(b, 'optical'), 'brightness', []);
      case 'viq_optical_hue':
        return methodCall(b, deviceOf(b, 'optical'), 'hue', []);
      case 'viq_inertial_heading':
        return call('brain_inertial', 'heading', [constant('DEGREES')], b.id);
      case 'viq_brain_button':
        return call(`brain.${field(b, 'BUTTON') || 'buttonCheck'}`, 'pressing', [], b.id);
      case 'viq_controller_button':
        usesController = true;
        return call(`controller.${field(b, 'BUTTON') || 'buttonEUp'}`, 'pressing', [], b.id);
      case 'viq_controller_axis':
        usesController = true;
        return call(`controller.${field(b, 'AXIS') || 'axisA'}`, 'position', [], b.id);
      case 'viq_timer':
        return call('brain.timer', 'time', [constant('SECONDS')], b.id);
      default:
        problem(b, `This block cannot be used as a value here.`);
        return missing(b, 'a value');
    }
  }

  function callProcedure(b: SBlock): Expr {
    const label = String((b.extraState?.name as string | undefined) ?? '');
    const name = funcNames.get(label);
    const params = (b.extraState?.params as string[] | undefined) ?? [];
    if (!name) {
      problem(b, `The block "${label}" has no definition.`);
      return missing(b, 'a block definition');
    }
    return call(
      undefined,
      name,
      params.map((_, i) => input(b, `ARG${i}`, `input ${i + 1}`)),
      b.id,
    );
  }

  function chain(first: SBlock | undefined): Stmt[] {
    const out: Stmt[] = [];
    for (let b = first; b; b = b.next?.block) out.push(...statement(b));
    return out;
  }
  const body = (b: SBlock, name: string) => chain(b.inputs?.[name]?.block);
  const expr = (b: SBlock, e: Expr): Stmt[] => [
    { k: 'expr', expr: e, ...(b.id ? { src: b.id } : {}) },
  ];
  const dir = (b: SBlock, fallback: string) => constant(field(b, 'DIRECTION') || fallback);

  function statement(b: SBlock): Stmt[] {
    const src = b.id ? { src: b.id } : {};
    switch (b.type) {
      case 'viq_drive':
        return expr(b, methodCall(b, needDrivetrain(b), 'drive', [dir(b, 'FORWARD')]));
      case 'viq_drive_for':
        return expr(
          b,
          methodCall(b, needDrivetrain(b), 'drive_for', [
            dir(b, 'FORWARD'),
            input(b, 'DISTANCE', 'the distance'),
            constant(field(b, 'UNITS') || 'MM'),
          ]),
        );
      case 'viq_turn':
        return expr(b, methodCall(b, needDrivetrain(b), 'turn', [dir(b, 'RIGHT')]));
      case 'viq_turn_for':
        return expr(
          b,
          methodCall(b, needDrivetrain(b), 'turn_for', [
            dir(b, 'RIGHT'),
            input(b, 'ANGLE', 'the angle'),
            constant('DEGREES'),
          ]),
        );
      case 'viq_turn_to_heading':
        return expr(
          b,
          methodCall(b, needDrivetrain(b), 'turn_to_heading', [
            input(b, 'HEADING', 'the heading'),
            constant('DEGREES'),
          ]),
        );
      case 'viq_drive_stop':
        return expr(b, methodCall(b, needDrivetrain(b), 'stop', []));
      case 'viq_set_drive_velocity':
        return expr(
          b,
          methodCall(b, needDrivetrain(b), 'set_drive_velocity', [
            input(b, 'VELOCITY', 'the velocity'),
            constant('PERCENT'),
          ]),
        );
      case 'viq_set_turn_velocity':
        return expr(
          b,
          methodCall(b, needDrivetrain(b), 'set_turn_velocity', [
            input(b, 'VELOCITY', 'the velocity'),
            constant('PERCENT'),
          ]),
        );
      case 'viq_set_drive_stopping':
        return expr(
          b,
          methodCall(b, needDrivetrain(b), 'set_stopping', [constant(field(b, 'MODE') || 'BRAKE')]),
        );
      case 'viq_motor_spin':
        return expr(b, methodCall(b, deviceOf(b, 'motor'), 'spin', [dir(b, 'FORWARD')]));
      case 'viq_motor_spin_for':
        return expr(
          b,
          methodCall(b, deviceOf(b, 'motor'), 'spin_for', [
            dir(b, 'FORWARD'),
            input(b, 'AMOUNT', 'the amount'),
            constant(field(b, 'UNITS') || 'DEGREES'),
          ]),
        );
      case 'viq_motor_spin_to':
        return expr(
          b,
          methodCall(b, deviceOf(b, 'motor'), 'spin_to_position', [
            input(b, 'POSITION', 'the position'),
            constant('DEGREES'),
          ]),
        );
      case 'viq_motor_stop':
        return expr(b, methodCall(b, deviceOf(b, 'motor'), 'stop', []));
      case 'viq_motor_set_velocity':
        return expr(
          b,
          methodCall(b, deviceOf(b, 'motor'), 'set_velocity', [
            input(b, 'VELOCITY', 'the velocity'),
            constant('PERCENT'),
          ]),
        );
      case 'viq_motor_set_stopping':
        return expr(
          b,
          methodCall(b, deviceOf(b, 'motor'), 'set_stopping', [
            constant(field(b, 'MODE') || 'BRAKE'),
          ]),
        );
      case 'viq_touchled_set_color':
        return expr(
          b,
          methodCall(b, deviceOf(b, 'touchled'), 'set_color', [
            constant(field(b, 'COLOR') || 'Color.RED'),
          ]),
        );
      case 'viq_timer_reset':
        return expr(b, call('brain.timer', 'clear', [], b.id));
      case 'viq_print':
        return expr(b, call('brain.screen', 'print', [input(b, 'VALUE', 'what to print')], b.id));
      case 'viq_set_cursor':
        return expr(
          b,
          call(
            'brain.screen',
            'set_cursor',
            [input(b, 'ROW', 'the row'), input(b, 'COLUMN', 'the column')],
            b.id,
          ),
        );
      case 'viq_next_row':
        return expr(b, call('brain.screen', 'next_row', [], b.id));
      case 'viq_clear_screen':
        return expr(b, call('brain.screen', 'clear_screen', [], b.id));
      case 'viq_console_print':
        return expr(b, call(undefined, 'print', [input(b, 'VALUE', 'what to print')], b.id));
      case 'viq_wait':
        return expr(
          b,
          call(undefined, 'wait', [input(b, 'SECONDS', 'the time'), constant('SECONDS')], b.id),
        );
      case 'viq_wait_until':
        return [
          {
            k: 'while',
            cond: { k: 'not', value: input(b, 'CONDITION', 'the condition') },
            body: expr(b, call(undefined, 'wait', [{ k: 'num', value: 5 }, constant('MSEC')])),
            ...src,
          },
        ];
      case 'viq_forever':
        return [{ k: 'while', cond: { k: 'bool', value: true }, body: body(b, 'DO'), ...src }];
      case 'viq_repeat':
        return [
          { k: 'repeat', count: input(b, 'TIMES', 'how many times'), body: body(b, 'DO'), ...src },
        ];
      case 'viq_repeat_until':
        return [
          {
            k: 'while',
            cond: { k: 'not', value: input(b, 'CONDITION', 'the condition') },
            body: body(b, 'DO'),
            ...src,
          },
        ];
      case 'viq_while':
        return [
          { k: 'while', cond: input(b, 'CONDITION', 'the condition'), body: body(b, 'DO'), ...src },
        ];
      case 'viq_break':
        return [{ k: 'break', ...src }];
      case 'controls_if': {
        const elseIfs = Number(b.extraState?.elseIfCount ?? 0);
        const branches = Array.from({ length: elseIfs + 1 }, (_, i) => ({
          cond: input(b, `IF${i}`, 'the condition'),
          body: body(b, `DO${i}`),
        }));
        return [
          {
            k: 'if',
            branches,
            ...(b.extraState?.hasElse ? { orelse: body(b, 'ELSE') } : {}),
            ...src,
          },
        ];
      }
      case 'variables_set': {
        const name = varNames.get(field(b, 'VAR'));
        if (!name) return (problem(b, 'Choose a variable.'), []);
        return [{ k: 'assign', name, value: input(b, 'VALUE', 'the value'), ...src }];
      }
      case 'math_change': {
        const name = varNames.get(field(b, 'VAR'));
        if (!name) return (problem(b, 'Choose a variable.'), []);
        return [{ k: 'augassign', name, op: '+', value: input(b, 'DELTA', 'the amount'), ...src }];
      }
      case 'procedures_callnoreturn':
        return expr(b, callProcedure(b));
      default:
        problem(b, 'This block cannot be used as a statement here.');
        return [];
    }
  }

  // Top-level stacks.
  let main: Stmt[] = [];
  let started = false;
  const functions: FunctionDecl[] = [];
  const handlers: HandlerDecl[] = [];
  const handlerKeys = new Set<string>();
  /** What an event block listens to: the object, the event, and a word for naming its function. */
  const eventOf = (
    b: SBlock,
  ): { target: string; event: HandlerDecl['event']; label: string } | undefined => {
    switch (b.type) {
      case 'viq_when_bumper':
      case 'viq_when_touchled': {
        const device = deviceOf(b, b.type === 'viq_when_bumper' ? 'bumper' : 'touchled');
        return device ? { target: device, event: pressEvent(b), label: device } : undefined;
      }
      case 'viq_when_controller_button': {
        usesController = true;
        const button = field(b, 'BUTTON') || 'buttonEUp';
        return { target: `controller.${button}`, event: pressEvent(b), label: button };
      }
      default: {
        usesController = true;
        const axis = field(b, 'AXIS') || 'axisA';
        return { target: `controller.${axis}`, event: 'changed', label: axis };
      }
    }
  };
  const pressEvent = (b: SBlock): 'pressed' | 'released' =>
    field(b, 'EVENT') === 'released' ? 'released' : 'pressed';
  for (const b of top) {
    if (b.type === 'viq_when_started') {
      if (started) {
        problem(
          b,
          'Only one "when started" stack runs. Join these blocks to the first one.',
          'warning',
        );
        continue;
      }
      started = true;
      main = chain(b.next?.block);
    } else if (b.type === 'procedures_defnoreturn' || b.type === 'procedures_defreturn') {
      const label = String(b.fields?.NAME ?? 'my block');
      const name = funcNames.get(label)!;
      if (functions.some((f) => f.name === name)) continue;
      const params = (
        (b.extraState?.params as { id?: string; name: string }[] | undefined) ?? []
      ).map((p) => (p.id && varNames.get(p.id)) || toIdentifier(p.name, taken));
      const fBody = chain(b.inputs?.STACK?.block);
      if (b.type === 'procedures_defreturn') {
        const ret = b.inputs?.RETURN?.block ?? b.inputs?.RETURN?.shadow;
        fBody.push({ k: 'return', ...(ret ? { value: value(ret) } : {}) });
      }
      functions.push({ name, params, body: fBody, ...(b.id ? { src: b.id } : {}) });
    } else if (EVENT_BLOCKS.has(b.type)) {
      const h = eventOf(b);
      if (!h) continue;
      const key = `${h.target}.${h.event}`;
      if (handlerKeys.has(key)) {
        problem(
          b,
          'Another block already handles this event. Join these blocks to the first one.',
          'warning',
        );
        continue;
      }
      handlerKeys.add(key);
      const name = toIdentifier(`on ${h.label} ${h.event}`, taken);
      functions.push({
        name,
        params: [],
        body: chain(b.next?.block),
        ...(b.id ? { src: b.id } : {}),
      });
      handlers.push({
        target: h.target,
        event: h.event,
        callback: name,
        ...(b.id ? { src: b.id } : {}),
      });
    } else {
      problem(b, 'This block is not connected to "when started", so it will not run.', 'warning');
    }
  }
  if (!started)
    problems.push({
      severity: 'warning',
      message: 'Add a "when started" block; nothing runs without one.',
    });

  const program: Program = {
    header: [
      `Made with VEX IQ Studio Blocks from ${sourcePath}.`,
      'Edit the blocks; changes made here are not copied back.',
    ],
    devices: deviceDecls(doc.devices, usesController),
    variables: [...varNames.values()].map((name) => ({
      name,
      initial: { k: 'num', value: 0 } as Expr,
    })),
    functions,
    ...(handlers.length ? { handlers } : {}),
    main,
  };
  for (const p of validate(program)) {
    // One message per block: the converter's wording is more specific than the IR check's.
    if (
      !problems.some((x) => x.message === p.message || (p.src !== undefined && x.blockId === p.src))
    ) {
      problems.push({
        severity: p.severity,
        message: p.message,
        ...(p.src ? { blockId: p.src } : {}),
      });
    }
  }
  return { program, problems };
}

const port = (n: number) => constant(`Ports.PORT${n}`);
/** The reference's examples pass the gear ratio as 1.0; written as is so the code matches them. */
const GEAR_1_TO_1: Expr = { k: 'const', name: '1.0' };

/**
 * Device setup lines. The forms follow the reference: `Brain()`, `Inertial()`,
 * `Motor(Ports.PORTx, 1.0, reversed)` and `SmartDrive(left, right, inertial, wheelTravel)`
 * from the Drivetrain page's examples; sensors take only a port.
 */
export function deviceDecls(devices: readonly Device[], usesController: boolean): DeviceDecl[] {
  const out: DeviceDecl[] = [
    { name: 'brain', create: call(undefined, 'Brain', []) },
    { name: 'brain_inertial', create: call(undefined, 'Inertial', []) },
  ];
  const bool = (b: boolean): Expr => ({ k: 'bool', value: b });
  for (const d of devices) {
    switch (d.type) {
      case 'drivetrain':
        out.push(
          {
            name: 'left_drive_smart',
            create: call(undefined, 'Motor', [port(d.leftPort), GEAR_1_TO_1, bool(false)]),
            comment: `Drivetrain: left motor in port ${d.leftPort}, right motor in port ${d.rightPort}`,
          },
          {
            name: 'right_drive_smart',
            create: call(undefined, 'Motor', [port(d.rightPort), GEAR_1_TO_1, bool(true)]),
          },
          {
            name: d.name,
            create:
              d.gyro === 'inertial'
                ? call(undefined, 'SmartDrive', [
                    { k: 'var', name: 'left_drive_smart' },
                    { k: 'var', name: 'right_drive_smart' },
                    { k: 'var', name: 'brain_inertial' },
                    { k: 'num', value: d.wheelTravel },
                  ])
                : call(undefined, 'DriveTrain', [
                    { k: 'var', name: 'left_drive_smart' },
                    { k: 'var', name: 'right_drive_smart' },
                    { k: 'num', value: d.wheelTravel },
                  ]),
          },
        );
        break;
      case 'motor':
        out.push({
          name: d.name,
          create: call(
            undefined,
            'Motor',
            d.reversed ? [port(d.port), GEAR_1_TO_1, bool(true)] : [port(d.port)],
          ),
        });
        break;
      case 'bumper':
        out.push({ name: d.name, create: call(undefined, 'Bumper', [port(d.port)]) });
        break;
      case 'touchled':
        out.push({ name: d.name, create: call(undefined, 'Touchled', [port(d.port)]) });
        break;
      case 'distance':
        out.push({ name: d.name, create: call(undefined, 'Distance', [port(d.port)]) });
        break;
      case 'optical':
        out.push({ name: d.name, create: call(undefined, 'Optical', [port(d.port)]) });
        break;
    }
  }
  if (usesController) out.push({ name: 'controller', create: call(undefined, 'Controller', []) });
  return out;
}
