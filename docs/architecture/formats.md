# File formats

All formats are JSON with a `format` name and an integer `formatVersion`. Readers reject a version newer than they understand and never rewrite it.

## Project manifest — `viq-project`, version 2

Version 2 added the `blocks` file kind. Version 1 manifests are upgraded on load.

Stored as `project.viq.json` in the project folder on desktop, and as a record in IndexedDB on the web.

```json
{
  "format": "viq-project",
  "formatVersion": 2,
  "id": "0b9f1c1e-6f0a-4d53-9f43-0d1d6f1f2a77",
  "name": "My Robot",
  "createdAt": "2026-11-10T12:00:00.000Z",
  "updatedAt": "2026-11-10T12:30:00.000Z",
  "template": "hello-brain",
  "target": { "platform": "vex-iq-gen2", "language": "python" },
  "settings": { "indentSize": 4, "entryFile": "src/main.py" },
  "files": [{ "path": "src/main.py", "kind": "python" }]
}
```

| Field                 | Rules                                     |
| --------------------- | ----------------------------------------- |
| `id`                  | 8–64 letters, digits or hyphens           |
| `name`                | 1–80 characters after trimming            |
| `settings.indentSize` | 2 or 4                                    |
| `settings.entryFile`  | Must be one of `files`                    |
| `files`               | 1–200 entries; paths unique ignoring case |
| `files[].kind`        | `python` or `text`                        |

File path rules: relative; `/` as separator; no `.` or `..` segments; segments use letters, digits, space, `.`, `_`, `-` and start with a letter, digit or `_`; no Windows reserved names; at most 200 characters; extension `.py`, `.blocks`, `.txt` or `.md`. Each file is at most 1 MB.

File contents are stored outside the manifest: as real files on desktop, and as one record per file on the web.

## Project bundle — `viq-project-bundle`, version 1

The export and import format, file extension `.viqproj`.

```json
{
  "format": "viq-project-bundle",
  "formatVersion": 1,
  "manifest": { "…": "a project manifest" },
  "contents": { "src/main.py": "…file text…" }
}
```

Maximum size 8 MB. Importing validates everything above, drops contents not listed in the manifest, and assigns a new `id`.

## Draft

`.draft.json` in the project folder on desktop, or a record in the `drafts` store on the web: `{ "manifest": …, "contents": … }` with the same rules as a bundle.

## Blocks file — `viq-blocks`, version 1

A `.blocks` file in a project.

```json
{
  "format": "viq-blocks",
  "formatVersion": 1,
  "devices": [
    {
      "type": "drivetrain",
      "name": "drivetrain",
      "leftPort": 1,
      "rightPort": 6,
      "gyro": "inertial",
      "wheelTravel": 200
    },
    { "type": "motor", "name": "arm", "port": 10, "reversed": false },
    { "type": "bumper", "name": "bumper_1", "port": 8 }
  ],
  "workspace": { "blocks": { "languageVersion": 0, "blocks": [] } }
}
```

- `devices`: at most 24; types `drivetrain`, `motor`, `bumper`, `touchled`, `distance`, `optical`; ports 1–12; names are Python names and may not be `brain`, `brain_inertial`, `controller`, `left_drive_smart` or `right_drive_smart`. At most one drivetrain.
- `workspace`: Blockly's JSON serialisation (`Blockly.serialization.workspaces.save`).
- The Python a blocks file stands for is generated, never stored. It starts with a comment saying it was made from the blocks file.

## Theme — `viq-theme`, version 1

```json
{
  "format": "viq-theme",
  "formatVersion": 1,
  "id": "midnight",
  "name": "Midnight",
  "appearance": "dark",
  "app": { "background": "#0f1420", "accent": "#3b82f6" },
  "editor": { "editor.background": "#0b0f17", "syntax.keyword": "#7aa7ff" }
}
```

- At least one of `app` and `editor` is required. A file with both is a combined preset.
- Tokens that are missing fall back to the built-in theme with the same `appearance`.
- Every value must be a hex colour, `rgb()`/`rgba()` or `hsl()`/`hsla()`. Nothing else is accepted.
- Unknown tokens and unknown top-level keys are ignored.
- Maximum size 64 KB.

App tokens: `background`, `surface`, `surfaceElevated`, `surfaceSunken`, `foreground`, `foregroundMuted`, `accent`, `accentForeground`, `border`, `focus`, `success`, `warning`, `error`, `info`.

Editor tokens: `editor.background`, `editor.foreground`, `editor.selection`, `editor.cursor`, `editor.lineNumber`, `editor.activeLine`, `syntax.keyword`, `syntax.string`, `syntax.number`, `syntax.comment`, `syntax.function`, `syntax.variable`, `syntax.operator`, `syntax.type`.

Each token becomes a CSS custom property: `surfaceElevated` → `--viq-surface-elevated`, `editor.lineNumber` → `--viq-editor-line-number`.

## Settings — version 1

One JSON object with fields `themeId`, `density`, `uiFontSize`, `editorFontSize`, `editorLineHeight`, `reducedMotion`, `wordWrap`, `sidebarWidth`, `sidebarCollapsed`, `favorites`, `lastOpened`, `openProjectId`. Each field is validated on its own; an invalid one is replaced by its default.

## Changing a format

1. Increase the version constant.
2. Add a migration from the previous version to `MIGRATIONS` in `packages/project-core/src/validate.ts`.
3. Add tests that load a file of the old version.
4. Document the change here.
