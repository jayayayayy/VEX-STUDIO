# Roadmap

Where VEX IQ Studio stands and what comes next. Version numbers are planning labels from the specification, not promises.

## Where it stands (2026-11-11)

**Tier 1 progress**

| Milestone                    | Status                                                            |
| ---------------------------- | ----------------------------------------------------------------- |
| v0.1 Application foundation  | Done                                                              |
| v0.2 Code Studio             | Done, except the items listed under "Finish Code Studio"          |
| v0.3 Blocks Studio           | Not started                                                       |
| v0.4 Programming integration | Not started                                                       |
| v0.5 Product polish          | Partly done (redesign, high-contrast theme, accessibility basics) |

**Compared with the VEX VS Code extension**

|                                        | VEX IQ Studio                           | VEX extension for VS Code                           |
| -------------------------------------- | --------------------------------------- | --------------------------------------------------- |
| Editor                                 | Monaco (VS Code's editor)               | VS Code                                             |
| VEX completions, hover, parameter help | Yes, from the whole official reference  | Yes                                                 |
| Checks while typing                    | Python syntax and VEX API use           | Python language server (more general Python checks) |
| Download to the Brain, run, see output | No. Copy or export, then use VEXcode IQ | Yes, over USB                                       |
| Setup                                  | Open the app                            | Install VS Code, the extension and its tools        |

The gap that matters is downloading to the robot. The specification says to use official tools for that and not to build on undocumented protocols. VEX does not publish the protocol its tools use to talk to the Brain, so VEX IQ Studio hands programs to VEXcode IQ instead of talking to the Brain itself.

## Next: finish Code Studio (v0.2)

Small items that make everyday coding smoother:

1. ~~**More language help.**~~ Done: the AI Vision Sensor, and types for what a call returns where the reference says (so far `take_snapshot`). Not done: types for other returned values, because the reference rarely states them, and the MicroPython libraries.
2. ~~**General Python checks.**~~ Done: misspelled names, unused variables, missing `global`, handlers called instead of passed, argument counts, unreachable code. Not done: types, imports other than `vex`.
3. ~~**Snippets.**~~ Done: loops, functions, Bumper / Touch LED / controller handlers, threads.
4. **Format on save** for indentation and spacing.

## Blocks Studio: what is next

Built in v0.3: the workspace, VEX blocks for drivetrain, motors, looks, control, sensing, operators, variables and functions, the devices panel, live Python, problems on blocks, and the VEX IR.

Next:

1. ~~Event blocks~~ Done: Bumper, Touch LED, controller button and joystick events.
2. More blocks: random numbers, text joining, maths functions, Touch LED brightness and fade, pneumatics, Brain sounds.
3. ~~Keyboard navigation for blocks~~ Done with Blockly 13's built-in navigation, tested, with a shortcuts list. Still to do: a manual pass with a screen reader.
4. Python-to-Blocks for code that only uses supported blocks (Tier 2, 3.4).

## Flow Studio: what is next

Built: the canvas, 15 step types, structured compile to Python, the Steps list, problems on steps, templates.

Next: event steps (Bumper, controller), variables and values from sensors, a Brain screen or sensor step set matching the Blocks categories, automatic layout, and a manual screen-reader pass.

## v0.4 Programming integration

1. IR validation, unsupported-command warnings and a translation test suite.
2. **VEXcode IQ's project files** (`.iqpython`, `.iqblocks`). Investigated: both are JSON. Opening `.iqpython` is done. Not done: `.iqblocks` (VEXcode's own blocks differ from ours) and export (needs confirming in VEXcode that it accepts what we write).
3. A device setup panel: choose what is plugged into each of the 12 Smart Ports and generate the setup lines. This is the first, small step towards the Tier 2 Robot Designer.

## v0.5 Polish, then the Tier 1 review

Theme import/export and the theme editor are done. Shortcut customisation, a screen-reader pass, Windows testing, signed installers, and performance budgets enforced in CI. Then a review before any Tier 2 work.

## Later tiers (not started; need approval)

Robot Designer, Mission Builder, AI assistant, Git, Experiment Lab. Tier 3 research includes direct hardware integration, only if VEX documents a supported interface.
