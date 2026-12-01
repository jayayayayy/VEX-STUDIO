/**
 * Code snippets offered at the start of a line. Each one is plain Python plus
 * calls the official VEX IQ reference lists; `uses` names every VEX member a
 * snippet relies on ("Bumper.pressed", or "wait" for a module function), and a
 * test checks each against the API data so a snippet can never invent one.
 */
export interface Snippet {
  /** What the user types to find it. */
  prefix: string;
  title: string;
  /** Monaco snippet syntax: ${1:name} are tab stops, and repeating a number mirrors it. */
  body: string;
  uses: string[];
}

export const SNIPPETS: readonly Snippet[] = [
  {
    prefix: 'while True',
    title: 'Loop forever, with a short wait',
    body: 'while True:\n    ${1:pass}\n    wait(20, MSEC)',
    uses: ['wait'],
  },
  {
    prefix: 'for range',
    title: 'Repeat a number of times',
    body: 'for ${1:i} in range(${2:4}):\n    ${3:pass}',
    uses: [],
  },
  {
    prefix: 'def',
    title: 'Define a function',
    body: 'def ${1:my_function}():\n    ${2:pass}',
    uses: [],
  },
  {
    prefix: 'bumper pressed',
    title: 'Run a function when a Bumper is pressed',
    body: 'def ${1:on_pressed}():\n    ${2:pass}\n\n${3:bumper_1}.pressed(${1:on_pressed})',
    uses: ['Bumper.pressed'],
  },
  {
    prefix: 'touchled pressed',
    title: 'Run a function when a Touch LED is pressed',
    body: 'def ${1:on_pressed}():\n    ${2:pass}\n\n${3:touchled_1}.pressed(${1:on_pressed})',
    uses: ['Touchled.pressed'],
  },
  {
    prefix: 'controller button pressed',
    title: 'Run a function when a controller button is pressed',
    body: 'def ${1:on_pressed}():\n    ${2:pass}\n\ncontroller.${3:buttonRUp}.pressed(${1:on_pressed})',
    uses: ['Controller.buttonRUp', 'ControllerButton.pressed'],
  },
  {
    prefix: 'controller axis changed',
    title: 'Run a function when a controller joystick moves',
    body: 'def ${1:on_changed}():\n    ${2:pass}\n\ncontroller.${3:axisA}.changed(${1:on_changed})',
    uses: ['Controller.axisA', 'ControllerAxis.changed'],
  },
  {
    prefix: 'thread',
    title: 'Run a function at the same time as the main program',
    body: 'def ${1:my_function}():\n    ${2:pass}\n\n${3:thread} = Thread(${1:my_function})',
    uses: ['Thread'],
  },
];
