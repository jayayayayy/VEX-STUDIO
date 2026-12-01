# Development setup

## Requirements

| Tool                 | Version       | Needed for       |
| -------------------- | ------------- | ---------------- |
| Node.js              | 22 or newer   | Everything       |
| pnpm                 | 12            | Everything       |
| Rust (stable)        | 1.77 or newer | Desktop app only |
| Platform build tools | See below     | Desktop app only |

Desktop build tools:

- **Windows**: Microsoft C++ Build Tools and WebView2 (preinstalled on Windows 11).
- **macOS**: Xcode Command Line Tools.
- **Linux**: WebKitGTK and related packages. Linux is best effort and untested in v0.1.

Details for each system are in the [Tauri prerequisites](https://tauri.app/start/prerequisites/).

If `corepack enable` does not give you pnpm, install it with `npm install -g pnpm`.

## Install

```bash
pnpm install
```

## Run

Web app with hot reload, at http://localhost:5173:

```bash
pnpm dev:web
```

Desktop app with hot reload (the first run compiles Rust and takes a few minutes):

```bash
pnpm dev:desktop
```

## Build

Web build, output in `apps/web/dist`:

```bash
pnpm build:web
```

Desktop build, output in `apps/desktop/src-tauri/target/release/bundle`:

```bash
pnpm build:desktop
```

A desktop build produces an installer only for the system it runs on. Windows installers are built on Windows (or by CI).

## Test

| Command                            | What it runs                                                           |
| ---------------------------------- | ---------------------------------------------------------------------- |
| `pnpm test`                        | Unit and integration tests (Vitest, jsdom, fake IndexedDB)             |
| `pnpm e2e`                         | End-to-end tests in headless Chromium against the production web build |
| `pnpm --filter @viq/desktop smoke` | Desktop smoke test: real file access through Tauri                     |
| `pnpm typecheck`                   | TypeScript, strict mode                                                |
| `pnpm lint`                        | ESLint, including the platform boundary rules                          |
| `pnpm check`                       | Type check, lint, unit tests, web build and bundle report              |

End-to-end tests need a build and a browser first:

```bash
pnpm build:web
```

```bash
pnpm exec playwright install chromium
```

The desktop smoke test opens the app window briefly, creates and deletes a temporary project named "Smoke Test" in `Documents/VEX IQ Studio/Projects`, and prints a pass or fail line per step.

## Measure

```bash
pnpm size
```

```bash
pnpm bench:web
```

`pnpm bench:web` needs `pnpm preview:web` running in another terminal. Record results in `docs/performance/`.

## Where things are stored

|          | Web                               | Desktop                                         |
| -------- | --------------------------------- | ----------------------------------------------- |
| Projects | IndexedDB database `viq-studio`   | `Documents/VEX IQ Studio/Projects/<name>-<id>/` |
| Settings | `localStorage` key `viq.settings` | `settings.json` in the app config folder        |

To reset the web app, clear site data for its origin. To reset the desktop app, delete the two locations above.

## Adding a workspace

1. Create `packages/app/src/workspaces/<name>/<Name>.tsx` exporting `Main` and optionally `Sidebar`.
2. Add a `load` function to its entry in `packages/app/src/workspaces.ts`.
3. Register its commands in `packages/app/src/commands.ts`.

The shell needs no changes. Entries without `load` are reserved and never shown.
