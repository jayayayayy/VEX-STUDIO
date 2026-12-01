import { describe, expect, it } from 'vitest';
import { analyze } from '@viq/vex-gen2';
import {
  BLOCK_DEFINITIONS,
  BLOCKS_TEMPLATES,
  STANDARD_BLOCKS,
  TOOLBOX,
  blocksToIR,
  compileBlocks,
  deviceProblems,
  newBlocksDoc,
  parseBlocksDoc,
  serializeBlocksDoc,
  startWorkspace,
  toIdentifier,
  type Device,
} from './index';

const devices: Device[] = [
  {
    type: 'drivetrain',
    name: 'drivetrain',
    leftPort: 1,
    rightPort: 6,
    gyro: 'inertial',
    wheelTravel: 200,
  },
  { type: 'motor', name: 'arm', port: 10, reversed: true },
  { type: 'bumper', name: 'bumper_1', port: 8 },
  { type: 'touchled', name: 'led', port: 2 },
  { type: 'distance', name: 'eye', port: 3 },
  { type: 'optical', name: 'color_eye', port: 4 },
];
const n = (v: number) => ({ shadow: { type: 'math_number', fields: { NUM: v } } });
const b = (type: string, extra: Record<string, unknown> = {}) => ({ type, id: type, ...extra });
/** Builds a "when started" stack from blocks in order. */
function stack(...blocks: Record<string, unknown>[]) {
  let next: Record<string, unknown> | undefined;
  for (const blk of [...blocks].reverse())
    next = { ...blk, ...(next ? { next: { block: next } } : {}) };
  return next;
}
const compile = (ws: Record<string, unknown>, devs = devices) => {
  const res = compileBlocks(serializeBlocksDoc(newBlocksDoc(ws, devs)), 'src/main.blocks');
  if (!res.ok) throw new Error(res.error);
  return res;
};
const mainOf = (python: string) => python.slice(python.lastIndexOf('\n\n\n') + 3);
/** Problems the VEX checker finds in generated code (it must find none). */
const vexProblems = (python: string) => analyze(python);

describe('block definitions and toolbox', () => {
  it('defines every block the toolbox uses', () => {
    const defined = new Set([...BLOCK_DEFINITIONS.map((d) => d.type), ...STANDARD_BLOCKS]);
    const used = TOOLBOX.contents.flatMap((c) =>
      'contents' in c ? c.contents.map((x) => x.type) : [],
    );
    for (const t of used) expect(defined.has(t), t).toBe(true);
  });

  it('gives every VEX block a style and a tooltip', () => {
    for (const d of BLOCK_DEFINITIONS) {
      expect(d.style, d.type).toMatch(/^viq_/);
      expect(d.tooltip, d.type).toEqual(expect.any(String));
    }
  });
});

describe('blocks files', () => {
  it('round-trips and rejects bad files', () => {
    const doc = newBlocksDoc();
    expect(parseBlocksDoc(serializeBlocksDoc(doc))).toEqual({ ok: true, doc });
    expect(parseBlocksDoc('nope').ok).toBe(false);
    expect(parseBlocksDoc(JSON.stringify({ ...doc, formatVersion: 9 }))).toEqual({
      ok: false,
      error: 'This blocks file was made by a newer version of VEX IQ Studio.',
    });
    const bad = parseBlocksDoc(
      JSON.stringify({
        ...doc,
        devices: [{ type: 'motor', name: 'm', port: 13, reversed: false }],
      }),
    );
    expect(bad.ok).toBe(false);
  });

  it('finds device conflicts', () => {
    expect(deviceProblems(devices)).toEqual([]);
    expect(
      deviceProblems([
        { type: 'motor', name: 'brain', port: 1, reversed: false },
        { type: 'motor', name: 'm', port: 1, reversed: false },
        { type: 'bumper', name: 'm', port: 2 },
      ]),
    ).toEqual([
      '"brain" is used by the program itself; choose another name.',
      'Port 1 is used by both brain and m.',
      'Two devices are named "m".',
    ]);
  });

  it('makes safe Python names', () => {
    const taken = new Set(['score']);
    expect(toIdentifier('my score!', taken)).toBe('my_score');
    expect(toIdentifier('score', taken)).toBe('score_2');
    expect(toIdentifier('2 fast', taken)).toBe('_2_fast');
    expect(toIdentifier('while', taken)).toBe('while_');
    expect(toIdentifier('***', taken)).toBe('item');
  });
});

describe('blocks to Python', () => {
  it('compiles the drive-a-square template into a checked program', () => {
    const res = compileBlocks(BLOCKS_TEMPLATES.square, 'src/main.blocks');
    if (!res.ok) throw new Error(res.error);
    expect(res.problems).toEqual([]);
    expect(res.python).toBe(`# Made with VEX IQ Studio Blocks from src/main.blocks.
# Edit the blocks; changes made here are not copied back.

from vex import *

brain = Brain()
brain_inertial = Inertial()
# Drivetrain: left motor in port 1, right motor in port 6
left_drive_smart = Motor(Ports.PORT1, 1.0, False)
right_drive_smart = Motor(Ports.PORT6, 1.0, True)
drivetrain = SmartDrive(left_drive_smart, right_drive_smart, brain_inertial, 200)


drivetrain.set_drive_velocity(50, PERCENT)
for repeat_count in range(4):
    drivetrain.drive_for(FORWARD, 200, MM)
    drivetrain.turn_for(RIGHT, 90, DEGREES)
`);
    expect(vexProblems(res.python)).toEqual([]);
  });

  it('writes every device type with the reference forms', () => {
    const res = compile(startWorkspace(), devices);
    expect(res.python).toContain('arm = Motor(Ports.PORT10, 1.0, True)');
    expect(res.python).toContain('bumper_1 = Bumper(Ports.PORT8)');
    expect(res.python).toContain('led = Touchled(Ports.PORT2)');
    expect(res.python).toContain('eye = Distance(Ports.PORT3)');
    expect(res.python).toContain('color_eye = Optical(Ports.PORT4)');
    const noGyro = compile(startWorkspace(), [
      { type: 'drivetrain', name: 'dt', leftPort: 1, rightPort: 2, gyro: 'none', wheelTravel: 250 },
    ]);
    expect(noGyro.python).toContain('dt = DriveTrain(left_drive_smart, right_drive_smart, 250)');
    expect(
      compile(startWorkspace(), [{ type: 'motor', name: 'm', port: 5, reversed: false }]).python,
    ).toContain('m = Motor(Ports.PORT5)');
  });

  it('converts every VEX statement block', () => {
    const res = compile(
      startWorkspace(
        stack(
          b('viq_drive', { fields: { DIRECTION: 'REVERSE' } }),
          b('viq_drive_for', {
            fields: { DIRECTION: 'FORWARD', UNITS: 'INCHES' },
            inputs: { DISTANCE: n(10) },
          }),
          b('viq_turn', { fields: { DIRECTION: 'LEFT' } }),
          b('viq_turn_for', { fields: { DIRECTION: 'RIGHT' }, inputs: { ANGLE: n(45) } }),
          b('viq_turn_to_heading', { inputs: { HEADING: n(180) } }),
          b('viq_drive_stop'),
          b('viq_set_drive_velocity', { inputs: { VELOCITY: n(75) } }),
          b('viq_set_turn_velocity', { inputs: { VELOCITY: n(25) } }),
          b('viq_set_drive_stopping', { fields: { MODE: 'HOLD' } }),
          b('viq_motor_spin', { fields: { DEVICE: 'arm', DIRECTION: 'FORWARD' } }),
          b('viq_motor_spin_for', {
            fields: { DEVICE: 'arm', DIRECTION: 'REVERSE', UNITS: 'TURNS' },
            inputs: { AMOUNT: n(2) },
          }),
          b('viq_motor_spin_to', { fields: { DEVICE: 'arm' }, inputs: { POSITION: n(90) } }),
          b('viq_motor_stop', { fields: { DEVICE: 'arm' } }),
          b('viq_motor_set_velocity', { fields: { DEVICE: 'arm' }, inputs: { VELOCITY: n(30) } }),
          b('viq_motor_set_stopping', { fields: { DEVICE: 'arm', MODE: 'COAST' } }),
          b('viq_touchled_set_color', { fields: { DEVICE: 'led', COLOR: 'Color.GREEN' } }),
          b('viq_timer_reset'),
          b('viq_clear_screen'),
          b('viq_set_cursor', { inputs: { ROW: n(1), COLUMN: n(1) } }),
          b('viq_print', {
            inputs: { VALUE: { shadow: { type: 'text', fields: { TEXT: 'Hi' } } } },
          }),
          b('viq_next_row'),
          b('viq_console_print', { inputs: { VALUE: { block: { type: 'viq_timer' } } } }),
          b('viq_wait', { inputs: { SECONDS: n(0.5) } }),
          b('viq_wait_until', {
            inputs: {
              CONDITION: { block: { type: 'viq_bumper_pressing', fields: { DEVICE: 'bumper_1' } } },
            },
          }),
        ),
      ),
    );
    expect(res.problems).toEqual([]);
    expect(mainOf(res.python)).toBe(`drivetrain.drive(REVERSE)
drivetrain.drive_for(FORWARD, 10, INCHES)
drivetrain.turn(LEFT)
drivetrain.turn_for(RIGHT, 45, DEGREES)
drivetrain.turn_to_heading(180, DEGREES)
drivetrain.stop()
drivetrain.set_drive_velocity(75, PERCENT)
drivetrain.set_turn_velocity(25, PERCENT)
drivetrain.set_stopping(HOLD)
arm.spin(FORWARD)
arm.spin_for(REVERSE, 2, TURNS)
arm.spin_to_position(90, DEGREES)
arm.stop()
arm.set_velocity(30, PERCENT)
arm.set_stopping(COAST)
led.set_color(Color.GREEN)
brain.timer.clear()
brain.screen.clear_screen()
brain.screen.set_cursor(1, 1)
brain.screen.print("Hi")
brain.screen.next_row()
print(brain.timer.time(SECONDS))
wait(0.5, SECONDS)
while not bumper_1.pressing():
    wait(5, MSEC)
`);
    expect(vexProblems(res.python)).toEqual([]);
  });

  it('converts sensing reporters, control, logic, variables and functions', () => {
    const cond = (type: string, fields: Record<string, unknown> = {}) => ({
      block: { type, fields },
    });
    const ws = {
      variables: [{ id: 'v1', name: 'my count' }],
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: 'viq_when_started',
            id: 'start',
            next: {
              block: stack(
                b('variables_set', { fields: { VAR: { id: 'v1' } }, inputs: { VALUE: n(0) } }),
                b('viq_forever', {
                  inputs: {
                    DO: {
                      block: stack(
                        b('controls_if', {
                          extraState: { elseIfCount: 1, hasElse: true },
                          inputs: {
                            IF0: {
                              block: {
                                type: 'logic_operation',
                                fields: { OP: 'AND' },
                                inputs: {
                                  A: cond('viq_distance_found', { DEVICE: 'eye' }),
                                  B: {
                                    block: {
                                      type: 'logic_negate',
                                      inputs: {
                                        BOOL: cond('viq_optical_near', { DEVICE: 'color_eye' }),
                                      },
                                    },
                                  },
                                },
                              },
                            },
                            DO0: { block: b('viq_break') },
                            IF1: {
                              block: {
                                type: 'logic_compare',
                                fields: { OP: 'GTE' },
                                inputs: {
                                  A: cond('viq_controller_axis', { AXIS: 'axisC' }),
                                  B: n(50),
                                },
                              },
                            },
                            DO1: {
                              block: b('math_change', {
                                fields: { VAR: { id: 'v1' } },
                                inputs: { DELTA: n(1) },
                              }),
                            },
                            ELSE: {
                              block: b('procedures_callnoreturn', {
                                extraState: { name: 'show it', params: ['x'] },
                                inputs: {
                                  ARG0: {
                                    block: {
                                      type: 'math_arithmetic',
                                      fields: { OP: 'MULTIPLY' },
                                      inputs: {
                                        A: {
                                          block: {
                                            type: 'variables_get',
                                            fields: { VAR: { id: 'v1' } },
                                          },
                                        },
                                        B: n(2),
                                      },
                                    },
                                  },
                                },
                              }),
                            },
                          },
                        }),
                        b('viq_repeat_until', {
                          inputs: {
                            CONDITION: cond('viq_brain_button', { BUTTON: 'buttonLeft' }),
                            DO: { block: b('viq_drive_stop') },
                          },
                        }),
                        b('viq_while', {
                          inputs: {
                            CONDITION: cond('viq_controller_button', { BUTTON: 'buttonRUp' }),
                            DO: { block: b('viq_wait', { inputs: { SECONDS: n(1) } }) },
                          },
                        }),
                      ),
                    },
                  },
                }),
              ),
            },
          },
          {
            type: 'procedures_defnoreturn',
            id: 'def',
            fields: { NAME: 'show it' },
            extraState: { params: [{ name: 'x', id: 'px' }] },
            inputs: {
              STACK: {
                block: stack(
                  b('viq_print', {
                    inputs: {
                      VALUE: { block: { type: 'viq_motor_position', fields: { DEVICE: 'arm' } } },
                    },
                  }),
                  b('viq_print', {
                    inputs: {
                      VALUE: {
                        block: { type: 'viq_optical_hue', fields: { DEVICE: 'color_eye' } },
                      },
                    },
                  }),
                  b('viq_print', {
                    inputs: { VALUE: { block: { type: 'viq_inertial_heading' } } },
                  }),
                  b('variables_set', {
                    fields: { VAR: { id: 'v1' } },
                    inputs: {
                      VALUE: {
                        block: {
                          type: 'viq_distance_value',
                          fields: { DEVICE: 'eye', UNITS: 'MM' },
                        },
                      },
                    },
                  }),
                ),
              },
            },
          },
        ],
      },
    };
    const res = compile(ws);
    expect(res.problems).toEqual([]);
    expect(res.python).toContain('controller = Controller()');
    expect(res.python).toContain('my_count = 0');
    expect(res.python).toContain(`def show_it(x):
    global my_count
    brain.screen.print(arm.position(DEGREES))
    brain.screen.print(color_eye.hue())
    brain.screen.print(brain_inertial.heading(DEGREES))
    my_count = eye.object_distance(MM)`);
    expect(mainOf(res.python)).toBe(`my_count = 0
while True:
    if eye.is_object_detected() and not color_eye.is_near_object():
        break
    elif controller.axisC.position() >= 50:
        my_count += 1
    else:
        show_it(my_count * 2)
    while not brain.buttonLeft.pressing():
        drivetrain.stop()
    while controller.buttonRUp.pressing():
        wait(1, SECONDS)
`);
    expect(vexProblems(res.python)).toEqual([]);
  });

  it('reports problems on the right blocks', () => {
    const res = compile(
      startWorkspace(
        stack(
          b('viq_motor_spin', { fields: { DEVICE: 'nobody', DIRECTION: 'FORWARD' } }),
          b('viq_wait', { inputs: {} }),
          b('viq_break'),
        ),
      ),
      [],
    );
    expect(res.problems.map((p) => [p.blockId, p.message])).toEqual([
      ['viq_motor_spin', 'There is no motor named "nobody". Choose one in the block.'],
      ['viq_wait', 'Fill in the time.'],
      ['viq_break', '"Break" only works inside a loop.'],
    ]);
  });

  it('warns about drivetrain blocks without a drivetrain, loose blocks and missing start', () => {
    const doc = newBlocksDoc({ blocks: { languageVersion: 0, blocks: [b('viq_drive_stop')] } }, []);
    const { problems } = blocksToIR(doc);
    expect(problems.map((p) => p.message)).toEqual([
      'This block is not connected to "when started", so it will not run.',
      'Add a "when started" block; nothing runs without one.',
    ]);
    const res = compile(startWorkspace(b('viq_drive_stop')), []);
    expect(res.problems[0]!.message).toBe('Add a drivetrain in Devices to use drivetrain blocks.');
  });
});

describe('event blocks', () => {
  const print = (text: string) =>
    b('viq_print', { inputs: { VALUE: { shadow: { type: 'text', fields: { TEXT: text } } } } });
  const workspace = (...tops: Record<string, unknown>[]) => ({
    blocks: { languageVersion: 0, blocks: tops },
  });
  const top = (
    type: string,
    id: string,
    fields: Record<string, string>,
    ...body: Record<string, unknown>[]
  ) => ({
    type,
    id,
    fields,
    x: 0,
    y: 0,
    ...(body.length ? { next: { block: stack(...body) } } : {}),
  });

  it('turns each event block into a function registered with the call the reference shows', () => {
    const res = compile(
      workspace(
        { ...b('viq_when_started'), next: { block: print('go') } },
        top('viq_when_bumper', 'e1', { DEVICE: 'bumper_1', EVENT: 'pressed' }, print('hit')),
        top('viq_when_touchled', 'e2', { DEVICE: 'led', EVENT: 'released' }, print('let go')),
        top(
          'viq_when_controller_button',
          'e3',
          { BUTTON: 'buttonRUp', EVENT: 'pressed' },
          print('R'),
        ),
        top('viq_when_controller_axis', 'e4', { AXIS: 'axisA' }, print('moved')),
      ),
    );
    expect(res.problems).toEqual([]);
    expect(res.python).toContain('def on_bumper_1_pressed():\n    brain.screen.print("hit")');
    expect(res.python).toContain('def on_led_released():');
    expect(res.python).toContain('def on_buttonRUp_pressed():');
    expect(res.python).toContain('def on_axisA_changed():');
    // Registered after the functions, before the main program, with the controller created.
    expect(res.python).toContain(
      'bumper_1.pressed(on_bumper_1_pressed)\nled.released(on_led_released)\ncontroller.buttonRUp.pressed(on_buttonRUp_pressed)\ncontroller.axisA.changed(on_axisA_changed)',
    );
    expect(res.python).toContain('controller = Controller()');
    expect(res.python.indexOf('.changed(')).toBeLessThan(
      res.python.indexOf('brain.screen.print("go")'),
    );
    expect(vexProblems(res.python)).toEqual([]);
  });

  it('lets a handler change a variable by declaring it global', () => {
    const res = compile({
      blocks: {
        languageVersion: 0,
        blocks: [
          top(
            'viq_when_bumper',
            'e1',
            { DEVICE: 'bumper_1', EVENT: 'pressed' },
            b('math_change', { fields: { VAR: 'v1' }, inputs: { DELTA: n(1) } }),
          ),
        ],
      },
      variables: [{ id: 'v1', name: 'count' }],
    });
    expect(res.python).toContain('def on_bumper_1_pressed():\n    global count\n    count += 1');
  });

  it('handles each event once, and says so', () => {
    const res = compile(
      workspace(
        top('viq_when_bumper', 'e1', { DEVICE: 'bumper_1', EVENT: 'pressed' }, print('a')),
        top('viq_when_bumper', 'e2', { DEVICE: 'bumper_1', EVENT: 'pressed' }, print('b')),
      ),
    );
    expect(res.python).not.toContain('"b"');
    expect(res.problems).toContainEqual({
      severity: 'warning',
      message: 'Another block already handles this event. Join these blocks to the first one.',
      blockId: 'e2',
    });
  });

  it('asks for a device that exists', () => {
    const res = compile(workspace(top('viq_when_bumper', 'e1', { DEVICE: '', EVENT: 'pressed' })));
    expect(res.problems.map((p) => p.message)).toContain(
      'Add a bumper in Devices, then choose it in this block.',
    );
    expect(res.python).not.toContain('.pressed(');
  });

  it('never lets a tampered dropdown value into the Python', () => {
    const evil = 'buttonRUp.x\nimport os';
    const res = compile(
      workspace(
        { ...b('viq_when_started'), next: { block: print('go') } },
        top('viq_when_controller_button', 'e1', { BUTTON: evil, EVENT: 'pressed' }),
        {
          ...b('viq_touchled_set_color', {
            fields: { DEVICE: 'led', COLOR: 'Color.RED)\nimport os\n(' },
          }),
        },
      ),
    );
    expect(res.python).not.toContain('import os');
    expect(res.problems.some((p) => p.message.includes('is not one of this block'))).toBe(true);
  });
});
