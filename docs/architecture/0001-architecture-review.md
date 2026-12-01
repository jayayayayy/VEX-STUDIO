# VEX IQ Studio — Architecture Review and v0.1 Plan

Status: **Accepted** on 2026-11-10 (all nine decisions approved). What was built, including where it differs from this proposal, is recorded in [overview.md](overview.md). Scope: Tier 1 only.

**About the numbers in this document.** Nothing here has been measured on this project yet, because no code exists. Size and memory figures are typical ranges from the tools' own documentation and public comparisons, and are marked "typical". Each is replaced by a measured value at the milestone noted. Performance budgets are set after v0.1 is measured, as the specification requires.

---

## Part A — Review

### 1. Tauri versus Electron

| Criterion                | Tauri 2                                                                  | Electron                                      |
| ------------------------ | ------------------------------------------------------------------------ | --------------------------------------------- |
| Installer size (typical) | 3–10 MB                                                                  | 80–120 MB                                     |
| Installed size (typical) | 10–25 MB                                                                 | 250–350 MB                                    |
| Idle memory (typical)    | Lower; shares the OS webview                                             | Higher; own Chromium plus Node process        |
| Cold start               | Usually faster; depends on webview warm-up                               | Consistent, usually slower                    |
| Rendering consistency    | Differs per OS: WebView2 (Windows), WKWebView (macOS), WebKitGTK (Linux) | Identical everywhere                          |
| File access              | Scoped, deny-by-default permissions                                      | Full Node access; must be locked down by hand |
| Native code              | Rust                                                                     | JavaScript                                    |
| Maintenance              | Small surface if we stay on official plugins                             | Frequent Chromium security upgrades           |

**Recommendation: Tauri 2.**

- The primary target is Windows, where the webview is WebView2. WebView2 is Chromium-based, so the desktop app and the web app in Chrome or Edge run on effectively the same engine. This removes most of the usual "webview differences" objection for the main platform.
- The specification's two top constraints are footprint and restricted filesystem access. Tauri is stronger on both by design.
- The Rust requirement is small in practice. Tier 1 needs file access, native dialogs and opening external links, all of which are official plugins. I expect close to zero hand-written Rust in v0.1.

Costs accepted with this choice:

- macOS (WKWebView) and Linux (WebKitGTK) need their own testing. Linux is the weakest of the three and should be labelled "best effort" until tested.
- Automated desktop UI tests are not available on macOS, because WKWebView has no WebDriver. Desktop end-to-end tests can only run on Windows and Linux CI.
- Windows 10 machines without WebView2 need the bootstrapper, which the Tauri installer can include.

Reversal cost is low. All desktop code sits behind platform adapters, so switching to Electron later means rewriting one adapter and the `apps/desktop` shell.

### 2. Monaco versus CodeMirror 6

| Criterion                                     | Monaco                                                                           | CodeMirror 6                                                 |
| --------------------------------------------- | -------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| Bundle (typical, minified + gzip)             | 1–2 MB plus web workers                                                          | 120–200 KB for our feature set                               |
| Python support                                | Syntax colouring only; its rich language services are for TS, JSON, CSS and HTML | Lezer Python parser with a real syntax tree                  |
| Completion                                    | Custom provider API                                                              | Custom completion sources                                    |
| Theming                                       | Themes defined in JS, limited token set                                          | Styled through CSS, maps directly onto CSS custom properties |
| Touch and small screens                       | Poor                                                                             | Good                                                         |
| Lazy loading and disposal                     | Heavy, global state                                                              | Modular, per-instance                                        |
| Find/replace, folding, line numbers, wrapping | Built in                                                                         | Official extensions                                          |

**Recommendation: CodeMirror 6.**

- Monaco's main advantage is its built-in language intelligence, and that does not exist for Python. For VEX Python we must write completions from the official API data either way.
- CodeMirror's syntax tree gives us basic diagnostics (syntax errors, unknown VEX names) without a language server.
- Its CSS-based theming fits the token system in section 5. Custom editor themes become data, not code.
- The size difference is roughly ten times, on the single heaviest Tier 1 dependency after Blockly.

This is decided for planning purposes and confirmed in v0.2 by measuring the real bundle and memory with our extension set. The editor lives behind a `code-editor` package interface, so the choice stays replaceable.

### 3. Desktop and web shared architecture

One React application, two thin hosts.

- `packages/app` holds the whole user interface and all feature logic. It never imports Tauri.
- `apps/web` and `apps/desktop` each contain an entry file that builds a `Platform` object and passes it to the app. `apps/desktop` also contains the Tauri shell.
- The `Platform` interface covers: project storage, settings storage, file import/export dialogs, opening external links, and a capabilities flag set.

Tauri imports exist only in `apps/desktop`, so they cannot leak into the browser bundle. A lint rule enforces this.

UI framework: **React 19**. Considered Preact, Solid and Svelte for size. React costs about 60 KB gzipped (typical), which is small next to Blockly, and it keeps React Flow available for the Tier 2 Mission Builder without a framework change.

### 4. Local storage strategy

| Data                     | Web                                                 | Desktop                               |
| ------------------------ | --------------------------------------------------- | ------------------------------------- |
| Projects                 | IndexedDB                                           | A real folder per project on disk     |
| Settings                 | `localStorage` (small, readable before first paint) | JSON file in the app config directory |
| Custom themes            | IndexedDB                                           | JSON files in the app data directory  |
| Unsaved-changes recovery | IndexedDB draft record                              | Draft file beside the project         |

- **No SQLite.** Tier 1 has no relational or large data. Revisit for the Tier 2 competition cache.
- **Desktop projects are plain folders** containing a manifest and ordinary `.py` files. Users can inspect them, back them up, and later put them under Git.
- **Safe saving.** Desktop writes go to a temporary file and are then renamed over the original, so a crash cannot leave a half-written file. Web saves use a single IndexedDB transaction.
- **Recovery.** Edits are written to a draft record on a short debounce. If the app closes with unsaved changes, the next launch offers to restore them.
- **Export/import** uses one portable JSON bundle file, identical on both platforms. Imports are validated against the schema before anything is stored.

### 5. Theme architecture

Three layers:

1. **Semantic tokens** as CSS custom properties (`--viq-surface`, `--viq-accent`, …). Components only ever reference tokens.
2. **Theme files**: versioned JSON, with separate `app` and `editor` kinds and a `preset` kind that references one of each.
3. **Applier**: writes all tokens into one stylesheet rule in a single operation, so a theme switch causes one style recalculation and no restart.

Safety rules for imported themes:

- Schema validation with a size limit.
- Colour values must match a strict colour grammar (hex, `rgb()`, `hsl()`). No `url()`, no arbitrary CSS strings, no script.
- Font choices are picked from an allow-list plus system fonts; themes cannot load remote fonts.

Density, typography and reduced motion are user preferences stored in settings, applied as data attributes, and independent of the colour theme. Reduced motion defaults to the operating system setting.

Only the active theme is loaded. Built-in themes are small modules loaded on demand; the last applied token set is cached so the first paint has the right colours.

### 6. Adaptive workspace design

- **Workspace rail** (narrow, left): Home, Develop, and Tools at the bottom. Compete and Engineer exist as disabled entries in the workspace registry and are **not rendered** until implemented.
- **Context sidebar**: content changes with the workspace. Home shows nothing; Develop shows the project explorer. Resizable and collapsible.
- **Main area**: the active workspace.
- **Breadcrumb bar** (top): workspace › project › file, plus save state.
- **Command palette** (`Ctrl/Cmd+K`): every action is registered once and reachable by keyboard.

Each workspace is a lazily loaded module that registers its own sidebar, commands and shortcuts. Adding Compete later is one new registry entry, with no shell changes.

Layout collapses the sidebar to an overlay below roughly 900 px width.

### 7. Performance strategy

- The startup bundle contains only the shell, the Home workspace and the theme applier.
- Develop, Settings, the editor (v0.2) and Blockly (v0.3) are separate lazy chunks.
- Styling is plain CSS with custom properties. No runtime CSS-in-JS.
- A bundle-size report script runs on every build and in CI, and fails on regression once budgets exist.
- In-app `performance.mark` points (shell ready, project opened, theme switched) feed a development-only overlay and the benchmark scripts.

### 8. Minimum dependencies

Runtime dependencies proposed for v0.1:

| Package                                                          | Purpose                                          | Why not hand-written                                              |
| ---------------------------------------------------------------- | ------------------------------------------------ | ----------------------------------------------------------------- |
| `react`, `react-dom`                                             | UI                                               | —                                                                 |
| `zustand`                                                        | App state (about 1 KB)                           | Could be hand-written; this is smaller than the bug risk          |
| `valibot`                                                        | Schema validation for projects, themes, settings | Tree-shakes to a few KB; untrusted input needs a proven validator |
| `idb`                                                            | IndexedDB promise wrapper (about 1 KB)           | Raw IndexedDB is error-prone                                      |
| `@tauri-apps/api`, `plugin-fs`, `plugin-dialog`, `plugin-opener` | Desktop only                                     | —                                                                 |

Deliberately not used: a router library (workspace routing is a few lines), Tailwind, a component library, an icon font (inline SVG icons instead), a date library, and a zip library.

### 9. Tier 1 implementation order

The roadmap order is right, with one proposed change.

**Proposed change: build the thin VEX IR in v0.3, not v0.4.** The roadmap generates Python from blocks in v0.3 and introduces the shared IR in v0.4. That means writing a Blockly-to-Python generator and then replacing it one release later. Building Blocks → IR → Python from the start costs little extra and avoids the rewrite. v0.4 then covers IR validation, warnings, the test suite and export workflows.

### 10. Major technical risks

| Risk                                                                                                   | Impact                                                                 | Mitigation                                                                                                     |
| ------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Windows cannot be tested on this machine (macOS, Apple Silicon)                                        | The primary target is verified only through CI                         | GitHub Actions Windows build from v0.1; you or a tester run the installer by hand                              |
| VEXcode project file formats (`.iqpython`, `.iqblocks`) are not officially documented as far as I know | Native export may not be possible                                      | v0.1–v0.3 export plain `.py` only; investigate formats in v0.4 and enable native export only if verified       |
| VEX API accuracy                                                                                       | Wrong completions or generated code                                    | Build the API data in `vex-gen2` from api.vex.com/iq2 with a source link per entry; nothing from memory        |
| "VEX" and "VEX IQ" are trademarks of Innovation First                                                  | A naming or takedown request for an open-source project using the name | Add a clear "unofficial, not affiliated" notice; consider whether the public name should change before release |
| Blockly size (typical 200+ KB gzipped)                                                                 | Startup cost                                                           | Lazy chunk, loaded only when Blocks Studio opens                                                               |
| WebKit differences on macOS and Linux                                                                  | Layout or editor bugs                                                  | Manual smoke test per release; Linux labelled best effort                                                      |
| Browser storage can be evicted                                                                         | Web users lose projects                                                | Request persistent storage, show an export reminder, document the limitation                                   |

---

## Part B — Proposals

### Monorepo structure for v0.1

```
vex-iq-studio/
  apps/
    web/                 Vite entry + web Platform wiring
    desktop/             Vite entry + desktop Platform (Tauri) + src-tauri/
  packages/
    app/                 Shared React app: shell, workspaces, features, UI primitives
    themes/              Token definitions, theme schema, validation, built-in themes, applier
    project-core/        Project schema, validation, migrations, pure project operations
    platform/            Platform interfaces + browser implementation (IndexedDB, localStorage)
  docs/
    architecture/  development/  performance/
  tests/e2e/             Playwright tests against the web build
  .github/workflows/
  README.md  CONTRIBUTING.md  SECURITY.md  LICENSE
  package.json  pnpm-workspace.yaml  tsconfig.base.json
```

Differences from the suggested structure, following the "no empty packages" rule:

- `ui` is folded into `app` until a second consumer exists.
- `design-tokens` and `themes` are one package; tokens have no use without the theme code.
- `storage` and `platform-adapters` are one package; storage is the main adapter.
- `code-editor` and `vex-gen2` arrive in v0.2, `blocks-engine` and `vex-ir` in v0.3.

### Initial development dependencies

TypeScript (strict), Vite, Vitest, Testing Library, `fake-indexeddb`, Playwright, ESLint, Prettier, Tauri CLI. Package manager: pnpm through Corepack.

### Design-token architecture

```
Colour tokens (per theme)         Preference tokens (per user)
  background  surface               density: compact | comfortable
  surfaceElevated  surfaceSunken    uiFont, uiFontSize
  foreground  foregroundMuted       editorFont, editorFontSize, editorLineHeight
  accent  accentForeground          reducedMotion: system | on | off
  border  focus
  success  warning  error  info
Editor tokens (per editor theme, used from v0.2)
  editor.background / foreground / selection / cursor
  editor.lineNumber / activeLine
  syntax.keyword / string / number / comment / function / variable / operator / type
```

Theme file:

```json
{
  "format": "viq-theme",
  "formatVersion": 1,
  "kind": "app",
  "id": "midnight",
  "name": "Midnight",
  "appearance": "dark",
  "tokens": { "background": "#0f1420", "accent": "#3b82f6" }
}
```

Missing tokens fall back to the built-in theme with the same `appearance`.

### Project data schema (format version 1)

Manifest, stored as `project.viq.json` on desktop and as a record in IndexedDB on web:

```json
{
  "format": "viq-project",
  "formatVersion": 1,
  "id": "uuid",
  "name": "My Robot",
  "createdAt": "ISO-8601",
  "updatedAt": "ISO-8601",
  "template": "blank-python",
  "target": { "platform": "vex-iq-gen2", "language": "python" },
  "settings": { "indentSize": 4, "entryFile": "src/main.py" },
  "files": [{ "path": "src/main.py", "kind": "python" }]
}
```

- File contents are stored separately from the manifest: real files on desktop, per-file records on web.
- Paths are relative, forward-slash, and validated to reject `..`, absolute paths and reserved names.
- The export bundle is the manifest plus a `contents` map, with `"format": "viq-project-bundle"`.
- Every load goes through `migrate(formatVersion → current)`. A file with a newer version than the app understands is opened read-only with a warning, never rewritten.

### v0.1 implementation checklist

1. Monorepo, tooling, strict TypeScript, lint, format, CI.
2. `themes`: tokens, schema, validator, dark, light and high-contrast themes, applier.
3. `project-core`: schema, validator, migrations, operations (create, rename, duplicate, add/rename/delete file).
4. `platform`: interfaces and the browser implementation.
5. `app` shell: rail, context sidebar, breadcrumbs, command palette, shortcuts, error boundary, resizable sidebar.
6. Home workspace: recent projects, quick actions, favourites.
7. Project Hub: create from template, open, rename, duplicate, delete with confirmation, import, export.
8. Develop workspace: project explorer and a **plain-text file editor** with save and draft recovery.
9. Settings: theme, density, typography, reduced motion; persisted.
10. `apps/web` build.
11. `apps/desktop`: Tauri shell and desktop Platform with scoped file permissions.
12. Tests, bundle report, measurements, setup documentation, milestone report.

Item 8 needs a note. Code Studio is v0.2, but saving and loading cannot be shown to work without editing a file. v0.1 therefore ships a plain `<textarea>` editor with no highlighting. It is real, working functionality and is replaced by CodeMirror in v0.2.

Not in v0.1: syntax highlighting, completion, Blockly, any Tier 2 or Tier 3 feature, theme editor (v0.5), custom theme import (v0.5; the validator is written and tested now).

### Testing strategy

| Level       | Tool                                                          | Covers                                                                                        |
| ----------- | ------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| Unit        | Vitest                                                        | Schemas, migrations, project operations, theme validation, path safety                        |
| Integration | Vitest + `fake-indexeddb`                                     | Storage adapters, save/load round trips, draft recovery, settings persistence                 |
| Component   | Testing Library                                               | Navigation, command palette, dialogs, keyboard access                                         |
| End-to-end  | Playwright on the web build                                   | Create project → edit → save → reload → still there; theme persists; import/export round trip |
| Desktop     | Adapter tests with a mocked Tauri API; manual smoke checklist | File operations, dialogs                                                                      |

Desktop end-to-end automation is limited to Windows and Linux CI and is proposed for v0.5, not v0.1.

### Performance measurement strategy

| Metric                                   | Method                                                                | Available in v0.1                           |
| ---------------------------------------- | --------------------------------------------------------------------- | ------------------------------------------- |
| Production bundle size                   | Build script reporting raw and gzip size per chunk                    | Yes                                         |
| Web cold and warm start                  | Playwright, reading `performance.mark` values, median of several runs | Yes                                         |
| Project open, theme switch               | Same marks, driven by Playwright                                      | Yes                                         |
| Desktop installer and installed size     | Measured from the build output                                        | macOS here; Windows from CI artefacts       |
| Desktop cold and warm start, idle memory | Scripted launch and process sampling                                  | macOS here; Windows needs a Windows machine |
| Editor load, Blocks load                 | Same marks                                                            | From v0.2 and v0.3                          |

Results are recorded in `docs/performance/` per milestone. Budgets are proposed from the v0.1 numbers.

---

## Decisions needing approval

1. Tauri 2 for desktop.
2. CodeMirror 6 for the code editor (confirmed by measurement in v0.2).
3. React 19, Zustand, Valibot, plain CSS.
4. Four packages for v0.1 instead of the ten suggested.
5. Folder-per-project on desktop, IndexedDB on web, JSON export bundle, no SQLite.
6. A plain-text editor in v0.1 so save and load are real.
7. Moving the thin VEX IR from v0.4 to v0.3.
8. Licence: MIT proposed (Blockly is Apache-2.0, CodeMirror and Tauri are MIT-compatible).
9. Installing the Rust toolchain on this machine, which Tauri requires and which is not currently installed.
