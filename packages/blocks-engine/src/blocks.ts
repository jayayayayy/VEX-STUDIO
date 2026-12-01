import type { DeviceType } from './doc';

/**
 * VEX blocks, as Blockly JSON definitions. This module is plain data so it
 * can be tested without a browser; the editor registers it with Blockly.
 *
 * Every block maps to calls shown in the official API reference
 * (api.vex.com/iq2); see `to-ir.ts` for the exact Python each one produces.
 *
 * A dropdown with `deviceType` lists the project's devices of that type; the
 * editor fills its options at run time.
 */

export type BlockDefinition = Record<string, unknown> & { type: string };

const dropdown = (name: string, options: [string, string][]) => ({
  type: 'field_dropdown',
  name,
  options,
});
const device = (type: DeviceType) => ({
  type: 'field_dropdown',
  name: 'DEVICE',
  options: [['…', '']],
  deviceType: type,
});
const value = (name: string, check?: string) => ({
  type: 'input_value',
  name,
  ...(check ? { check } : {}),
});
const stack = (name: string) => ({ type: 'input_statement', name });

const DIRECTION = dropdown('DIRECTION', [
  ['forward', 'FORWARD'],
  ['reverse', 'REVERSE'],
]);
const TURN = dropdown('DIRECTION', [
  ['right', 'RIGHT'],
  ['left', 'LEFT'],
]);
const STOPPING = dropdown('MODE', [
  ['brake', 'BRAKE'],
  ['coast', 'COAST'],
  ['hold', 'HOLD'],
]);
/** The Touch LED colours the reference lists for set_color. */
const LED_COLOR = dropdown('COLOR', [
  ['red', 'Color.RED'],
  ['green', 'Color.GREEN'],
  ['blue', 'Color.BLUE'],
  ['white', 'Color.WHITE'],
  ['yellow', 'Color.YELLOW'],
  ['orange', 'Color.ORANGE'],
  ['purple', 'Color.PURPLE'],
  ['red violet', 'Color.RED_VIOLET'],
  ['violet', 'Color.VIOLET'],
  ['blue violet', 'Color.BLUE_VIOLET'],
  ['blue green', 'Color.BLUE_GREEN'],
  ['yellow green', 'Color.YELLOW_GREEN'],
  ['yellow orange', 'Color.YELLOW_ORANGE'],
  ['red orange', 'Color.RED_ORANGE'],
]);

const BRAIN_BUTTONS = dropdown('BUTTON', [
  ['check', 'buttonCheck'],
  ['left', 'buttonLeft'],
  ['right', 'buttonRight'],
]);
const CONTROLLER_BUTTONS = dropdown('BUTTON', [
  ['E up', 'buttonEUp'],
  ['E down', 'buttonEDown'],
  ['F up', 'buttonFUp'],
  ['F down', 'buttonFDown'],
  ['L up', 'buttonLUp'],
  ['L down', 'buttonLDown'],
  ['R up', 'buttonRUp'],
  ['R down', 'buttonRDown'],
  ['L3', 'buttonL3'],
  ['R3', 'buttonR3'],
]);
const CONTROLLER_AXES = dropdown('AXIS', [
  ['A', 'axisA'],
  ['B', 'axisB'],
  ['C', 'axisC'],
  ['D', 'axisD'],
]);
const PRESS_EVENT = dropdown('EVENT', [
  ['is pressed', 'pressed'],
  ['is released', 'released'],
]);

const cmd = (
  type: string,
  style: string,
  message0: string,
  args0: unknown[],
  tooltip: string,
): BlockDefinition => ({
  type,
  message0,
  args0,
  previousStatement: null,
  nextStatement: null,
  inputsInline: true,
  style,
  tooltip,
});
const reporter = (
  type: string,
  style: string,
  message0: string,
  args0: unknown[],
  output: 'Number' | 'Boolean',
  tooltip: string,
): BlockDefinition => ({
  type,
  message0,
  args0,
  output,
  inputsInline: true,
  style,
  tooltip,
});

export const BLOCK_DEFINITIONS: readonly BlockDefinition[] = [
  // Events
  {
    type: 'viq_when_started',
    message0: 'when started',
    nextStatement: null,
    style: 'viq_events',
    hat: 'cap',
    tooltip: 'The blocks under this one run when the program starts.',
  },
  {
    type: 'viq_when_bumper',
    message0: 'when %1 %2',
    args0: [device('bumper'), PRESS_EVENT],
    nextStatement: null,
    inputsInline: true,
    style: 'viq_events',
    hat: 'cap',
    tooltip: 'The blocks under this one run each time the Bumper is pressed or released.',
  },
  {
    type: 'viq_when_touchled',
    message0: 'when %1 %2',
    args0: [device('touchled'), PRESS_EVENT],
    nextStatement: null,
    inputsInline: true,
    style: 'viq_events',
    hat: 'cap',
    tooltip: 'The blocks under this one run each time the Touch LED is pressed or released.',
  },
  {
    type: 'viq_when_controller_button',
    message0: 'when controller %1 %2',
    args0: [CONTROLLER_BUTTONS, PRESS_EVENT],
    nextStatement: null,
    inputsInline: true,
    style: 'viq_events',
    hat: 'cap',
    tooltip:
      'The blocks under this one run each time the controller button is pressed or released.',
  },
  {
    type: 'viq_when_controller_axis',
    message0: 'when controller axis %1 changes',
    args0: [CONTROLLER_AXES],
    nextStatement: null,
    inputsInline: true,
    style: 'viq_events',
    hat: 'cap',
    tooltip: 'The blocks under this one run each time the joystick axis changes.',
  },

  // Drivetrain
  cmd(
    'viq_drive',
    'viq_drive',
    'drive %1',
    [DIRECTION],
    'Drive forward or in reverse until told to stop.',
  ),
  cmd(
    'viq_drive_for',
    'viq_drive',
    'drive %1 for %2 %3',
    [
      DIRECTION,
      value('DISTANCE', 'Number'),
      dropdown('UNITS', [
        ['mm', 'MM'],
        ['inches', 'INCHES'],
      ]),
    ],
    'Drive a set distance, then continue.',
  ),
  cmd('viq_turn', 'viq_drive', 'turn %1', [TURN], 'Turn until told to stop.'),
  cmd(
    'viq_turn_for',
    'viq_drive',
    'turn %1 for %2 degrees',
    [TURN, value('ANGLE', 'Number')],
    'Turn a set number of degrees, then continue.',
  ),
  cmd(
    'viq_turn_to_heading',
    'viq_drive',
    'turn to heading %1 degrees',
    [value('HEADING', 'Number')],
    'Turn to face a heading.',
  ),
  cmd('viq_drive_stop', 'viq_drive', 'stop driving', [], 'Stop the drivetrain.'),
  cmd(
    'viq_set_drive_velocity',
    'viq_drive',
    'set drive velocity to %1 %%',
    [value('VELOCITY', 'Number')],
    'How fast to drive, from 0 to 100 percent.',
  ),
  cmd(
    'viq_set_turn_velocity',
    'viq_drive',
    'set turn velocity to %1 %%',
    [value('VELOCITY', 'Number')],
    'How fast to turn, from 0 to 100 percent.',
  ),
  cmd(
    'viq_set_drive_stopping',
    'viq_drive',
    'set drive stopping to %1',
    [STOPPING],
    'How the drivetrain stops.',
  ),
  reporter(
    'viq_drive_heading',
    'viq_drive',
    'drive heading in degrees',
    [],
    'Number',
    'The drivetrain heading, 0 to 359 degrees.',
  ),
  reporter(
    'viq_drive_is_done',
    'viq_drive',
    'drive is done?',
    [],
    'Boolean',
    'True when the drivetrain has finished moving.',
  ),

  // Motors
  cmd(
    'viq_motor_spin',
    'viq_motor',
    'spin %1 %2',
    [device('motor'), DIRECTION],
    'Spin a motor until told to stop.',
  ),
  cmd(
    'viq_motor_spin_for',
    'viq_motor',
    'spin %1 %2 for %3 %4',
    [
      device('motor'),
      DIRECTION,
      value('AMOUNT', 'Number'),
      dropdown('UNITS', [
        ['degrees', 'DEGREES'],
        ['turns', 'TURNS'],
      ]),
    ],
    'Spin a motor a set amount, then continue.',
  ),
  cmd(
    'viq_motor_spin_to',
    'viq_motor',
    'spin %1 to position %2 degrees',
    [device('motor'), value('POSITION', 'Number')],
    'Spin a motor to a position.',
  ),
  cmd('viq_motor_stop', 'viq_motor', 'stop %1', [device('motor')], 'Stop a motor.'),
  cmd(
    'viq_motor_set_velocity',
    'viq_motor',
    'set %1 velocity to %2 %%',
    [device('motor'), value('VELOCITY', 'Number')],
    'How fast a motor spins, from 0 to 100 percent.',
  ),
  cmd(
    'viq_motor_set_stopping',
    'viq_motor',
    'set %1 stopping to %2',
    [device('motor'), STOPPING],
    'How a motor stops.',
  ),
  reporter(
    'viq_motor_position',
    'viq_motor',
    '%1 position in degrees',
    [device('motor')],
    'Number',
    'The motor position in degrees.',
  ),
  reporter(
    'viq_motor_is_spinning',
    'viq_motor',
    '%1 is spinning?',
    [device('motor')],
    'Boolean',
    'True while the motor is spinning.',
  ),

  // Sensing
  reporter(
    'viq_bumper_pressing',
    'viq_sensing',
    '%1 pressed?',
    [device('bumper')],
    'Boolean',
    'True while the Bumper Switch is pressed.',
  ),
  cmd(
    'viq_touchled_set_color',
    'viq_sensing',
    'set %1 color to %2',
    [device('touchled'), LED_COLOR],
    'Set the Touch LED colour.',
  ),
  reporter(
    'viq_touchled_pressing',
    'viq_sensing',
    '%1 pressed?',
    [device('touchled')],
    'Boolean',
    'True while the Touch LED is pressed.',
  ),
  reporter(
    'viq_distance_found',
    'viq_sensing',
    '%1 found an object?',
    [device('distance')],
    'Boolean',
    'True when the Distance Sensor detects an object.',
  ),
  reporter(
    'viq_distance_value',
    'viq_sensing',
    '%1 distance in %2',
    [
      device('distance'),
      dropdown('UNITS', [
        ['mm', 'MM'],
        ['inches', 'INCHES'],
      ]),
    ],
    'Number',
    'Distance to the detected object.',
  ),
  reporter(
    'viq_optical_near',
    'viq_sensing',
    '%1 found an object?',
    [device('optical')],
    'Boolean',
    'True when the Optical Sensor detects a nearby object.',
  ),
  reporter(
    'viq_optical_brightness',
    'viq_sensing',
    '%1 brightness',
    [device('optical')],
    'Number',
    'Brightness the Optical Sensor detects.',
  ),
  reporter(
    'viq_optical_hue',
    'viq_sensing',
    '%1 hue',
    [device('optical')],
    'Number',
    'Hue the Optical Sensor detects, 0 to 359.',
  ),
  reporter(
    'viq_inertial_heading',
    'viq_sensing',
    'Brain heading in degrees',
    [],
    'Number',
    'Heading from the Brain’s built-in Inertial Sensor.',
  ),
  reporter(
    'viq_brain_button',
    'viq_sensing',
    'Brain %1 button pressed?',
    [BRAIN_BUTTONS],
    'Boolean',
    'True while the Brain button is pressed.',
  ),
  reporter(
    'viq_controller_button',
    'viq_sensing',
    'controller %1 pressed?',
    [CONTROLLER_BUTTONS],
    'Boolean',
    'True while the controller button is pressed.',
  ),
  reporter(
    'viq_controller_axis',
    'viq_sensing',
    'controller axis %1 position',
    [CONTROLLER_AXES],
    'Number',
    'Joystick axis position.',
  ),
  reporter(
    'viq_timer',
    'viq_sensing',
    'timer in seconds',
    [],
    'Number',
    'Seconds since the program started or the timer was reset.',
  ),
  cmd('viq_timer_reset', 'viq_sensing', 'reset timer', [], 'Set the timer back to 0.'),

  // Looks
  cmd(
    'viq_print',
    'viq_looks',
    'print %1 on Brain',
    [value('VALUE')],
    'Print on the Brain screen at the cursor.',
  ),
  cmd(
    'viq_set_cursor',
    'viq_looks',
    'set cursor to row %1 column %2',
    [value('ROW', 'Number'), value('COLUMN', 'Number')],
    'Move the Brain screen cursor.',
  ),
  cmd(
    'viq_next_row',
    'viq_looks',
    'set cursor to next row',
    [],
    'Move the cursor to the start of the next row.',
  ),
  cmd('viq_clear_screen', 'viq_looks', 'clear Brain screen', [], 'Clear the Brain screen.'),
  cmd(
    'viq_console_print',
    'viq_looks',
    'print %1 in console',
    [value('VALUE')],
    'Print in VEXcode’s output console.',
  ),

  // Control
  cmd(
    'viq_wait',
    'viq_control',
    'wait %1 seconds',
    [value('SECONDS', 'Number')],
    'Pause before the next block.',
  ),
  cmd(
    'viq_wait_until',
    'viq_control',
    'wait until %1',
    [value('CONDITION', 'Boolean')],
    'Pause until the condition is true.',
  ),
  {
    ...cmd(
      'viq_forever',
      'viq_control',
      'forever %1 %2',
      [{ type: 'input_dummy' }, stack('DO')],
      'Repeat the blocks inside forever.',
    ),
    nextStatement: undefined,
    inputsInline: false,
  },
  {
    ...cmd(
      'viq_repeat',
      'viq_control',
      'repeat %1 %2 %3',
      [value('TIMES', 'Number'), { type: 'input_dummy' }, stack('DO')],
      'Repeat the blocks inside a number of times.',
    ),
    inputsInline: false,
  },
  {
    ...cmd(
      'viq_repeat_until',
      'viq_control',
      'repeat until %1 %2 %3',
      [value('CONDITION', 'Boolean'), { type: 'input_dummy' }, stack('DO')],
      'Repeat until the condition is true.',
    ),
    inputsInline: false,
  },
  {
    ...cmd(
      'viq_while',
      'viq_control',
      'while %1 %2 %3',
      [value('CONDITION', 'Boolean'), { type: 'input_dummy' }, stack('DO')],
      'Repeat while the condition is true.',
    ),
    inputsInline: false,
  },
  {
    ...cmd('viq_break', 'viq_control', 'break', [], 'Leave the loop this block is in.'),
    nextStatement: undefined,
  },
];

/** Block types from Blockly's standard library that the converter supports. */
export const STANDARD_BLOCKS = [
  'controls_if',
  'logic_compare',
  'logic_operation',
  'logic_negate',
  'logic_boolean',
  'math_number',
  'math_arithmetic',
  'text',
  'variables_get',
  'variables_set',
  'math_change',
  'procedures_defnoreturn',
  'procedures_defreturn',
  'procedures_callnoreturn',
  'procedures_callreturn',
] as const;

const num = (n: number) => ({ shadow: { type: 'math_number', fields: { NUM: n } } });
const text = (t: string) => ({ shadow: { type: 'text', fields: { TEXT: t } } });

/** The toolbox, in Blockly's JSON format. Category styles match the editor's theme. */
export const TOOLBOX = {
  kind: 'categoryToolbox',
  contents: [
    {
      kind: 'category',
      name: 'Drivetrain',
      categorystyle: 'viq_drive',
      contents: [
        { kind: 'block', type: 'viq_drive_for', inputs: { DISTANCE: num(200) } },
        { kind: 'block', type: 'viq_turn_for', inputs: { ANGLE: num(90) } },
        { kind: 'block', type: 'viq_drive' },
        { kind: 'block', type: 'viq_turn' },
        { kind: 'block', type: 'viq_turn_to_heading', inputs: { HEADING: num(90) } },
        { kind: 'block', type: 'viq_drive_stop' },
        { kind: 'block', type: 'viq_set_drive_velocity', inputs: { VELOCITY: num(50) } },
        { kind: 'block', type: 'viq_set_turn_velocity', inputs: { VELOCITY: num(50) } },
        { kind: 'block', type: 'viq_set_drive_stopping' },
        { kind: 'block', type: 'viq_drive_heading' },
        { kind: 'block', type: 'viq_drive_is_done' },
      ],
    },
    {
      kind: 'category',
      name: 'Motors',
      categorystyle: 'viq_motor',
      contents: [
        { kind: 'block', type: 'viq_motor_spin_for', inputs: { AMOUNT: num(90) } },
        { kind: 'block', type: 'viq_motor_spin' },
        { kind: 'block', type: 'viq_motor_spin_to', inputs: { POSITION: num(90) } },
        { kind: 'block', type: 'viq_motor_stop' },
        { kind: 'block', type: 'viq_motor_set_velocity', inputs: { VELOCITY: num(50) } },
        { kind: 'block', type: 'viq_motor_set_stopping' },
        { kind: 'block', type: 'viq_motor_position' },
        { kind: 'block', type: 'viq_motor_is_spinning' },
      ],
    },
    {
      kind: 'category',
      name: 'Looks',
      categorystyle: 'viq_looks',
      contents: [
        { kind: 'block', type: 'viq_print', inputs: { VALUE: text('Hello') } },
        { kind: 'block', type: 'viq_set_cursor', inputs: { ROW: num(1), COLUMN: num(1) } },
        { kind: 'block', type: 'viq_next_row' },
        { kind: 'block', type: 'viq_clear_screen' },
        { kind: 'block', type: 'viq_console_print', inputs: { VALUE: text('Hello') } },
      ],
    },
    {
      kind: 'category',
      name: 'Events',
      categorystyle: 'viq_events',
      contents: [
        { kind: 'block', type: 'viq_when_started' },
        { kind: 'block', type: 'viq_when_bumper' },
        { kind: 'block', type: 'viq_when_touchled' },
        { kind: 'block', type: 'viq_when_controller_button' },
        { kind: 'block', type: 'viq_when_controller_axis' },
      ],
    },
    {
      kind: 'category',
      name: 'Control',
      categorystyle: 'viq_control',
      contents: [
        { kind: 'block', type: 'viq_wait', inputs: { SECONDS: num(1) } },
        { kind: 'block', type: 'viq_repeat', inputs: { TIMES: num(10) } },
        { kind: 'block', type: 'viq_forever' },
        { kind: 'block', type: 'controls_if' },
        { kind: 'block', type: 'controls_if', extraState: { hasElse: true } },
        { kind: 'block', type: 'viq_wait_until' },
        { kind: 'block', type: 'viq_repeat_until' },
        { kind: 'block', type: 'viq_while' },
        { kind: 'block', type: 'viq_break' },
      ],
    },
    {
      kind: 'category',
      name: 'Sensing',
      categorystyle: 'viq_sensing',
      contents: [
        { kind: 'block', type: 'viq_bumper_pressing' },
        { kind: 'block', type: 'viq_touchled_set_color' },
        { kind: 'block', type: 'viq_touchled_pressing' },
        { kind: 'block', type: 'viq_distance_found' },
        { kind: 'block', type: 'viq_distance_value' },
        { kind: 'block', type: 'viq_optical_near' },
        { kind: 'block', type: 'viq_optical_brightness' },
        { kind: 'block', type: 'viq_optical_hue' },
        { kind: 'block', type: 'viq_inertial_heading' },
        { kind: 'block', type: 'viq_brain_button' },
        { kind: 'block', type: 'viq_controller_button' },
        { kind: 'block', type: 'viq_controller_axis' },
        { kind: 'block', type: 'viq_timer' },
        { kind: 'block', type: 'viq_timer_reset' },
      ],
    },
    {
      kind: 'category',
      name: 'Operators',
      categorystyle: 'viq_operators',
      contents: [
        { kind: 'block', type: 'math_arithmetic', inputs: { A: num(1), B: num(1) } },
        { kind: 'block', type: 'logic_compare', inputs: { A: num(0), B: num(0) } },
        { kind: 'block', type: 'logic_operation' },
        { kind: 'block', type: 'logic_negate' },
        { kind: 'block', type: 'logic_boolean' },
        { kind: 'block', type: 'math_number' },
        { kind: 'block', type: 'text' },
      ],
    },
    { kind: 'category', name: 'Variables', categorystyle: 'viq_variables', custom: 'VARIABLE' },
    { kind: 'category', name: 'My Blocks', categorystyle: 'viq_functions', custom: 'PROCEDURE' },
  ],
} as const;
