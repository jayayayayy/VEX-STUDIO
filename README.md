# VEX IQ Studio

**Build. Program. Compete. Improve.**

A lightweight, open-source programming environment for VEX IQ (2nd gen) robots, for desktop and web.

> VEX IQ Studio is an independent project. It is not affiliated with or endorsed by VEX Robotics or Innovation First. "VEX" and "VEX IQ" are their trademarks.

## Status: v0.1 — Application Foundation

v0.1 is the foundation that later releases build on. What works today:

- **Projects**: create from a template, open, rename, duplicate, delete, import and export.
- **Code editor**: Monaco, the editor inside VS Code, with Python highlighting, tabs, find and replace, folding and minimap.
- **VEX IQ language help** from the whole official reference: device-aware completions, parameter help, hover documentation, live error and warning checks with quick fixes.
- **Blocks Studio**: build programs from VEX blocks with a devices panel, live Python and problems shown on the blocks.
- **Getting code onto a robot**: Copy Program or Export as .py, then download with VEXcode IQ.
- **Files**: add, rename and delete files in a project, shown as a folder tree.
- **Safe saving**: saves are all-or-nothing, and unsaved edits are kept as a draft and offered for restore after a crash or accidental close.
- **Workspaces**: Home, Develop and Settings, with a command palette (`Ctrl/Cmd+K`) and keyboard shortcuts.
- **Themes**: dark, light and high-contrast, switchable without restarting.
- **Preferences**: density, font sizes, line height, word wrap and reduced motion, all saved.
- **Desktop and web** from one shared codebase.

What it does **not** do yet:

- It does not download to a Brain. VEXcode IQ does that; see [the roadmap](docs/product/roadmap.md) for why.
- Python checks cover syntax and VEX API use, not general Python mistakes such as undefined variables.
- It does not compile programs or talk to a VEX Brain. Copy your code into VEXcode IQ to download it.
- No custom theme editor or theme import in the interface. The theme file format and validator exist; the editor is v0.5.

See [CHANGELOG.md](CHANGELOG.md) for details and [known limitations](docs/development/known-limitations.md).

## Quick start

Requirements: Node.js 22 or newer and pnpm 12. The desktop app also needs Rust and the [Tauri prerequisites](https://tauri.app/start/prerequisites/) for your system.

```bash
pnpm install
```

```bash
pnpm dev:web
```

```bash
pnpm dev:desktop
```

Full instructions are in [docs/development/setup.md](docs/development/setup.md).

## Repository layout

```
apps/web            Web host: entry point and browser platform wiring
apps/desktop        Desktop host: Tauri shell and the only code that calls Tauri
packages/app        The shared application: shell, workspaces, state
packages/themes     Design tokens, theme format, validation, built-in themes
packages/project-core  Project format, validation, migrations, pure operations
packages/platform   Platform interfaces and storage (IndexedDB, filesystem)
tests/e2e           End-to-end tests against the production web build
docs                Architecture, development and performance notes
```

## Documentation

- [Architecture overview](docs/architecture/overview.md) and the [original review](docs/architecture/0001-architecture-review.md)
- [Project and theme file formats](docs/architecture/formats.md)
- [Development setup](docs/development/setup.md)
- [Performance measurements](docs/performance/v0.1.md)
- [Product](PRODUCT.md), [roadmap](docs/product/roadmap.md) and [design system](DESIGN.md)
- [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md)

## Licence

[MIT](LICENSE)
