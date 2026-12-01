# Architecture overview (as built, v0.1)

The reasoning behind these choices is in [0001-architecture-review.md](0001-architecture-review.md). This page describes what exists.

## Shape

```
apps/web ─────┐                         ┌─ packages/themes
              ├─ packages/app ──────────┼─ packages/project-core
apps/desktop ─┘        │                └─ packages/platform ── project-core
     │                 └── uses Platform interface
     └── implements Platform with Tauri
```

- `packages/app` is the whole application. It is given a `Platform` object at start-up and never touches browser storage or Tauri directly.
- Each host is a few lines: build a `Platform`, call `mountApp`.
- `apps/desktop/src/tauri-platform.ts` is the only file that imports Tauri. Lint blocks it anywhere else.

## Packages

| Package         | Responsibility                                                                                                                                            | Depends on                                       |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| `project-core`  | Project format, path rules, validation, migrations, templates, pure operations, export bundles                                                            | valibot                                          |
| `themes`        | Tokens, theme file format and validator, built-in themes, CSS generation and application                                                                  | valibot                                          |
| `platform`      | `Platform`, `ProjectStore` and `KeyValueStore` interfaces; IndexedDB store; filesystem store written against a small `FsLike` interface; browser platform | project-core, idb                                |
| `vex-gen2`      | Verified VEX IQ (2nd gen) Python API data and completion logic                                                                                            | none                                             |
| `vex-ir`        | VEX IR: a typed description of a program (devices, variables, functions, statements), its Python printer, and checks for missing inputs and invalid names | none                                             |
| `blocks-engine` | Blocks file format and device list, Blockly block definitions and toolbox (as data), and blocks → IR conversion with problems tied to block ids           | vex-ir, valibot                                  |
| `app`           | Shell, workspaces, commands, state, settings, the Monaco editor                                                                                           | all of the above, React, Zustand, Monaco, Lucide |

## State

One Zustand store holds plain data (`packages/app/src/state/store.ts`). All behaviour is in `state/actions.ts` as ordinary functions. Components read state with selectors and call actions.

The open project is held as a working copy that includes unsaved edits. `dirty` records whether it differs from what is stored.

## Saving and recovery

1. An edit updates the working copy and marks it dirty.
2. 600 ms after the last edit, and whenever the window is hidden, the working copy is written as a **draft**, separate from the saved project.
3. Save writes the project and then removes the draft.
4. Opening a project that has a draft asks whether to restore or discard it.

Storage guarantees:

- **Web**: a save is one IndexedDB transaction.
- **Desktop**: every file is written to `<name>.tmp` and renamed into place; the manifest is written last; files no longer in the project are removed only after the new manifest is in place, and only if the previous manifest listed them.

Both stores validate a project before writing and after reading.

## Workspaces and commands

`packages/app/src/workspaces.ts` declares every workspace. Each loads as its own chunk. Engineer is declared without a loader, so it is never rendered. Compete reads competition data through `packages/vex-events`, a typed client for the VEX Events API v2 (`https://events.vex.com/api/v2`, formerly RobotEvents) with Valibot-checked responses, a one-minute cache and clear errors. Without a personal key it goes through a VEX IQ Studio proxy (`workers/vex-events-proxy`, a Cloudflare Worker holding the key as a secret); a personal key from Settings goes straight to VEX Events. Compete pages live in the address (`state/compete-route.ts`) so reloads and Back work.

`packages/app/src/commands.ts` declares every command once. The command palette, the global shortcut handler and the shortcuts table in Settings all read that list.

## Themes

A theme is JSON with optional `app` and `editor` token sections. Applying one generates a single `:root { --viq-…: … }` rule and replaces the contents of one `<style>` element. The generated CSS is cached so the host page can apply it before the application script loads.

Default token values in `styles.css` use `:where(:root)` so the theme rule always takes precedence.

## Differences from the approved review

| Review said                                                | Built                                                                         | Why                                                                                                                                     |
| ---------------------------------------------------------- | ----------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| A preset theme references an app theme and an editor theme | A theme file holds `app` and/or `editor` sections directly                    | One self-contained file is easier to share and validate                                                                                 |
| Newer-format projects open read-only                       | They are refused with a message                                               | Nothing can be done with a read-only project in v0.1; refusing is the safest behaviour and never rewrites the file                      |
| Development performance overlay                            | Timings are listed under Settings › About and exposed to the benchmark script | Less code, same information                                                                                                             |
| Desktop start-up time and memory measured                  | Memory and size measured; start-up time not measured                          | No instrumentation yet; see the performance notes                                                                                       |
| TypeScript (latest)                                        | TypeScript 6                                                                  | The lint tooling does not support TypeScript 7 yet                                                                                      |
| CodeMirror 6 for the editor                                | Monaco 0.57                                                                   | Owner's choice on 2026-11-11, for the VS Code editing experience. Loaded lazily; only the core, editing features and Python are bundled |
