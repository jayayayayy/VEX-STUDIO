# Design

The visual system of VEX IQ Studio as built. Tokens live in `packages/themes`; styles in `packages/app/src/styles.css`.

## Direction

Pinned by the owner: Apple-style interface craft (the apple-design skill) on the specification's dark-first charcoal-and-navy palette with a blue accent. Mode: Operate (people come to do work), so the interface follows familiar desktop-app conventions and the character lives in type, colour, density and one signature move.

**Signature move: projects are shown as their code.** Project and template tiles show the first lines of the program, numbered and coloured like the editor, instead of icons or thumbnails.

## Structure

- **Window:** one sidebar (source list) beside the content, a translucent toolbar over the content, no separate icon rail.
- **Sidebar:** workspace destinations at the top (Home, Develop with the open project's name), a contextual section in the middle (Library on Home, the file tree in Develop), Settings at the bottom. Heavier, darker material than the content.
- **Toolbar:** sidebar toggle, breadcrumb title, workspace actions on the right, a search field that opens the command palette. On macOS the desktop app draws the traffic lights into this area (`data-titlebar="overlay"`).
- **Develop:** VS Code-style editor tabs, Monaco, and a status bar (language, indentation, cursor position).
- **Settings:** grouped rows in the System Settings tradition, with segmented controls and switches.

## Colour

Restrained strategy: tinted neutrals plus one accent. Accent marks primary actions, selection and focus only.

| Token                            | Studio Dark | Studio Light |
| -------------------------------- | ----------- | ------------ |
| background (content)             | #16181e     | #ffffff      |
| surface (tiles, groups)          | #1c1f26     | #f5f6f8      |
| surfaceElevated (menus, dialogs) | #252932     | #ffffff      |
| surfaceSunken (sidebar, fields)  | #101217     | #eef0f3      |
| foreground                       | #eceef3     | #1b1d22      |
| foregroundMuted                  | #9ea6b6     | #5d6470      |
| accent                           | #2a68dc     | #0a63d8      |
| border                           | #2b2f39     | #dcdfe5      |
| focus                            | #7aa9ff     | #0a63d8      |

Editor and syntax colours follow VS Code's Dark+ and Light+ so code reads the way students expect. Hover, pressed and selected fills are derived from tokens with `color-mix`, so custom themes stay coherent. Every built-in theme is tested for WCAG AA contrast.

## Type

System font stack (SF Pro on macOS, Segoe UI on Windows). All sizes are in rem against the user's text-size setting (default 13 px, the macOS body size).

| Role                  | Size         | Weight | Tracking |
| --------------------- | ------------ | ------ | -------- |
| Large title           | 1.92rem      | 700    | -0.022em |
| Title                 | 1.31rem      | 650    | -0.014em |
| Section / group title | 1rem         | 650    | -0.006em |
| Body                  | 1rem         | 400    | -0.003em |
| Secondary, captions   | 0.85–0.92rem | 400    | 0        |

Code uses the platform monospace (SF Mono, Cascadia Code, Menlo, Consolas).

## Shape, depth, density

- Radii: 6 px (small controls), 8 px (buttons, fields, menus), 12 px (tiles, groups, dialogs).
- Shadows always have offset and blur; three steps (sm, md, lg). Lighter in the light theme.
- Row height 30 px comfortable, 26 px compact. Toolbar 52 px / 46 px.

## Motion

- Press feedback on pointer-down: buttons and tiles scale to 0.97 in 120 ms.
- Menus grow from the button that opened them; dialogs and toasts rise 6 px while fading in; 120–180 ms, ease-out.
- The sidebar resizer tracks the pointer 1:1.
- Reduced motion (system setting or the app's own) removes transforms and shortens animations to near zero. Reduced transparency makes the toolbar and menus solid. Increased contrast strengthens separators.

## Icons

Lucide, 1.75 px stroke, 14–17 px. No emoji or glyph icons.

## Components

Buttons (default, primary, danger), tool buttons, segmented control, switch, menu (anchored, keyboard operable), dialog, command palette, toast, tabs, file tree, project tile, settings group and row. Every interactive element has hover, pressed, focus-visible and disabled states.
