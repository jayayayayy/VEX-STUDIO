# Known limitations in v0.1

## Not verified

- **Windows.** The primary target has not been run. Development and all testing were on macOS 26 (Apple Silicon). The CI workflow that builds on Windows has been written but has never been executed.
- **Linux desktop.** Not built or run.
- **Desktop interface testing.** The desktop app was launched and its storage layer was tested through Tauri with the smoke test. Its interface was not driven by automated tests, because macOS has no WebDriver for its system webview. The interface is the same code as the web app, which is covered by end-to-end tests in Chromium, not in WebKit.
- **Desktop startup time.** Not measured; there is no instrumentation for it yet.
- **Screen readers.** Roles, labels, focus handling and contrast are tested automatically, but no manual pass with VoiceOver or NVDA has been done.

## By design, for now

- The editor checks Python syntax, VEX API use and some general mistakes (misspelled names, unused variables, missing `global`, argument counts of your own functions, unreachable code). It does not check types or imports other than `vex`, and it cannot tell that a name with no near match is undefined, because `from vex import *` brings in names it does not list.
- VEX language help covers the AI Vision Sensor but not the MicroPython libraries.
- Device types are worked out from `name = Constructor(...)` lines and the reference's default names (`brain`, `drivetrain`, `brain_inertial`, `controller`). Devices passed around through functions or lists are not typed, so they get no completions or checks.
- Return values are typed only where the reference says what they are (`take_snapshot` gives a tuple of objects). Most methods return plain numbers or booleans, which need no completion; the checker does not follow values through your own functions or lists.
- Monaco adds about 0.9 MB (gzip) the first time a file is opened. It is cached after that.
- Template programs create their own devices. If you also add devices in VEXcode's Devices window, VEXcode adds its own setup lines; remove one set so each device is created once.
- VEXcode IQ Python projects (`.iqpython`) can be imported, but not VEXcode Blocks projects (`.iqblocks`), and nothing exports to VEXcode's format. Projects export as `.viqproj` (this app's format). Copy and paste is the route into VEXcode IQ.
- The theme editor changes colours only: no fonts or spacing, and no transparency picker (a colour's transparency is kept but cannot be changed with the picker; type it in the text box).
- A project saved by a newer version of the app is refused with a message, not opened read-only.
- The file tree groups files by their folder but does not support creating empty folders or dragging files.
- Deleting a project is permanent. It does not go to the system trash.

## Blocks Studio

- Only one "when started" stack runs, and only one block handles each event (a second for the same event is skipped with a warning). Events exist for Bumper, Touch LED and the controller; not yet for other sensors or Brain buttons.
- Blocks can be used from the keyboard (see the Keyboard shortcuts button). The "pick up and move" key (M) was not verified and is not listed. No manual test with a screen reader has been done.
- The generated Python cannot be turned back into blocks. Editing the copied Python does not change the blocks.
- A device that is removed while blocks still use it leaves those blocks showing a problem until a device is chosen.

## Flow Studio

- Steps are the 15 listed in the editor; there are no variables, no maths, and an If or Wait until can check only five things (bumper, Touch LED, distance found, distance below a number, optical near an object).
- Only the first Start step runs, and there are no event steps yet (Blocks has them).
- The flow must read as structured code. A connection back to an earlier step, or an If whose paths join in a way that skips into a loop, is reported rather than compiled. Paths that end separately, or meet again, are fine.
- A node's position is saved, but there is no automatic layout. On a narrow canvas a wide flow shows small until zoomed (Fit and the zoom buttons help).
- The canvas library shows a small "React Flow" credit in a corner.
- Dragging a connection needs a mouse or touch. The Steps tab does the same with a keyboard, and has been tested only with automated tests.

## Behaviours to be aware of

- **Web storage can be cleared by the browser.** The app asks for persistent storage, but the browser may refuse. Export projects you care about.
- **Desktop project folders keep their original name.** Renaming a project changes the name in the app, not the folder name on disk.
- **Do not edit a desktop project's files in another program while it is open in the app.** The app does not watch for outside changes and will overwrite them on save.
- **Removing a file leaves its empty parent folder on disk.**
- Two windows or tabs with the same project open can overwrite each other's saves.
- The desktop app is not code-signed. macOS and Windows will show a warning for downloaded builds.
