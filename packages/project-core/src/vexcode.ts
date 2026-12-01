import { ProjectError } from './errors';
import {
  MAX_BUNDLE_BYTES,
  MAX_NAME_LENGTH,
  PROJECT_FORMAT,
  PROJECT_FORMAT_VERSION,
  type ProjectData,
} from './schema';
import { validateProject } from './validate';

/**
 * Opens a VEXcode IQ Python project (`.iqpython`).
 *
 * What this reads was measured on real files made by VEXcode IQ 4.62 and 4.68
 * (2026-11-11), not taken from documentation, because VEX publishes no
 * description of the format. A file is one JSON object:
 *
 *   mode "Text", textLanguage "python", textContent (the whole program,
 *   including the "VEXcode Generated Robot Configuration" region),
 *   robotConfig (the devices, which textContent already builds in code),
 *   platform "IQ", targetBrainGen "Second", fileFormat "2.0.0", slot,
 *   sdkVersion, appVersion, aiVisionSettings, target.
 *
 * Only `textContent` becomes a project file. The rest describes VEXcode's own
 * device panel and is not needed to run or edit the program here.
 * Blocks projects (`.iqblocks`) hold VEXcode's own Blockly blocks, which are a
 * different set from ours, so they are refused instead of guessed at.
 */
export const VEXCODE_EXTENSIONS = ['iqpython'] as const;

/** All the VEXcode IQ project types the file picker offers, so the others get a clear message. */
export const VEXCODE_PICK_EXTENSIONS = ['iqpython', 'iqblocks', 'iqcpp'] as const;

const MAIN = 'src/main.py';

/** A project name from the file name: no extension, no folder, within the length limit. */
function nameFrom(fileName: string): string {
  const base = fileName.replace(/^.*[\\/]/, '').replace(/\.[^.]*$/, '');
  const clean = base.replace(/\s+/g, ' ').trim().slice(0, MAX_NAME_LENGTH);
  return clean || 'VEXcode project';
}

export const isVexcodeFile = (fileName: string): boolean =>
  /\.(iqpython|iqblocks|iqcpp)$/i.test(fileName);

export function importVexcode(
  text: string,
  fileName: string,
  opts: { id: string; now: string },
): ProjectData {
  const ext = /\.([A-Za-z0-9]+)$/.exec(fileName)?.[1]?.toLowerCase();
  if (ext === 'iqblocks') {
    throw new ProjectError(
      'invalid',
      'VEXcode Blocks projects cannot be opened here yet. Their blocks are not the same as the blocks in VEX IQ Studio.',
    );
  }
  if (ext === 'iqcpp') {
    throw new ProjectError('invalid', 'VEX IQ Studio works with Python, not C++ projects.');
  }
  if (ext !== 'iqpython') {
    throw new ProjectError('not-a-project', 'This is not a VEXcode IQ Python project (.iqpython).');
  }
  if (text.length > MAX_BUNDLE_BYTES) {
    throw new ProjectError('too-large', 'Project file is too large to import.');
  }
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new ProjectError('not-a-project', 'This file is not a VEXcode IQ Python project.');
  }
  const file = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : null;
  if (!file || file.mode !== 'Text' || typeof file.textContent !== 'string') {
    throw new ProjectError('not-a-project', 'This file is not a VEXcode IQ Python project.');
  }
  if (file.textLanguage !== undefined && file.textLanguage !== 'python') {
    throw new ProjectError('invalid', 'This VEXcode project is not written in Python.');
  }
  if (file.platform !== undefined && file.platform !== 'IQ') {
    throw new ProjectError('invalid', 'This VEXcode project is for a different robot, not VEX IQ.');
  }
  if (file.targetBrainGen !== undefined && file.targetBrainGen !== 'Second') {
    throw new ProjectError(
      'invalid',
      'This project is for the VEX IQ 1st generation Brain. VEX IQ Studio supports the 2nd generation.',
    );
  }
  const manifest = {
    format: PROJECT_FORMAT,
    formatVersion: PROJECT_FORMAT_VERSION,
    id: opts.id,
    name: nameFrom(fileName),
    createdAt: opts.now,
    updatedAt: opts.now,
    template: 'vexcode-import',
    target: { platform: 'vex-iq-gen2', language: 'python' },
    settings: { indentSize: 4, entryFile: MAIN },
    files: [{ path: MAIN, kind: 'python' }],
  };
  return validateProject(manifest, { [MAIN]: file.textContent });
}
