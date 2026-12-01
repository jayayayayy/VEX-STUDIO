import { BLOCKS_TEMPLATES } from '@viq/blocks-engine';
import { FLOW_TEMPLATES } from '@viq/flow-engine';

export interface ProjectTemplate {
  id: string;
  name: string;
  description: string;
  entryFile: string;
  files: Record<string, string>;
}

export const VEX_DOCS_URL = 'https://api.vex.com/iq2/home/python/index.html';

const header = (title: string) => `# ${title}
# VEX IQ (2nd gen) Python. API reference: ${VEX_DOCS_URL}
# To run on a robot: Copy Program, then paste into a VEXcode IQ Python project.

from vex import *

`;

/**
 * Every line of template code uses only constructors and methods shown in
 * the official reference (api.vex.com/iq2). The setup lines follow the VEX
 * Library's 2nd-gen example (`from vex import *`, `brain = Brain()`,
 * `brain_inertial = Inertial()`) and the reference's SmartDrive example.
 * Port numbers are examples; change them to match your robot.
 */
export const TEMPLATES: readonly ProjectTemplate[] = [
  {
    id: 'empty',
    name: 'Empty program',
    description: 'The setup every program needs, and nothing else.',
    entryFile: 'src/main.py',
    files: {
      'src/main.py': `${header('My program')}brain = Brain()

# Your code here
`,
    },
  },
  {
    id: 'hello-brain',
    name: 'Hello, Robot',
    description: 'Prints a message on the Brain screen.',
    entryFile: 'src/main.py',
    files: {
      'src/main.py': `${header('Hello, Robot')}brain = Brain()

brain.screen.print("Hello, Robot!")
`,
    },
  },
  {
    id: 'drivetrain-basics',
    name: 'Drivetrain basics',
    description: 'Drives forward, turns right and drives back. Motors in ports 1 and 6.',
    entryFile: 'src/main.py',
    files: {
      'src/main.py': `${header('Drivetrain basics')}brain = Brain()
brain_inertial = Inertial()

# Left motor in port 1, right motor in port 6 (reversed so both wheels drive forward)
left_drive_smart = Motor(Ports.PORT1, 1.0, False)
right_drive_smart = Motor(Ports.PORT6, 1.0, True)
drivetrain = SmartDrive(left_drive_smart, right_drive_smart, brain_inertial, 200)

drivetrain.set_drive_velocity(50, PERCENT)

drivetrain.drive_for(FORWARD, 200, MM)
wait(1, SECONDS)
drivetrain.turn_for(RIGHT, 90, DEGREES)
wait(1, SECONDS)
drivetrain.drive_for(REVERSE, 200, MM)
drivetrain.stop()
`,
    },
  },
  {
    id: 'bumper-loop',
    name: 'Bumper switch',
    description: 'Shows on the screen whether a Bumper Switch in port 8 is pressed.',
    entryFile: 'src/main.py',
    files: {
      'src/main.py': `${header('Bumper switch')}brain = Brain()
bumper_1 = Bumper(Ports.PORT8)

while True:
    brain.screen.clear_screen()
    brain.screen.set_cursor(1, 1)
    if bumper_1.pressing():
        brain.screen.print("Pressed")
    else:
        brain.screen.print("Not pressed")
    wait(50, MSEC)
`,
    },
  },
  {
    id: 'blocks-empty',
    name: 'Blocks: empty',
    description: 'A blocks program with a drivetrain in ports 1 and 6.',
    entryFile: 'src/main.blocks',
    files: { 'src/main.blocks': BLOCKS_TEMPLATES.empty },
  },
  {
    id: 'blocks-square',
    name: 'Blocks: drive a square',
    description: 'Blocks that drive forward and turn, four times.',
    entryFile: 'src/main.blocks',
    files: { 'src/main.blocks': BLOCKS_TEMPLATES.square },
  },
  {
    id: 'flow-empty',
    name: 'Flow: empty',
    description: 'A flow chart program with a drivetrain in ports 1 and 6.',
    entryFile: 'src/main.flow',
    files: { 'src/main.flow': FLOW_TEMPLATES.empty },
  },
  {
    id: 'flow-square',
    name: 'Flow: drive a square',
    description: 'A flow of steps that drive forward and turn, four times.',
    entryFile: 'src/main.flow',
    files: { 'src/main.flow': FLOW_TEMPLATES.square },
  },
];
export const DEFAULT_TEMPLATE_ID = 'empty';

export function getTemplate(id: string): ProjectTemplate {
  return TEMPLATES.find((t) => t.id === id) ?? TEMPLATES[0]!;
}
