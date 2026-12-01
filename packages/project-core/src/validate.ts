import * as v from 'valibot';
import { ProjectError } from './errors';
import {
  MAX_FILE_BYTES,
  ManifestSchema,
  PROJECT_FORMAT,
  PROJECT_FORMAT_VERSION,
  type ProjectData,
  type ProjectManifest,
} from './schema';

type Migration = (raw: Record<string, unknown>) => Record<string, unknown>;

/**
 * Migrations keyed by the version they upgrade FROM.
 */
export const MIGRATIONS: Record<number, Migration> = {
  // 1 -> 2 only added the `blocks` file kind; existing projects are unchanged.
  1: (raw) => ({ ...raw, formatVersion: 2 }),
  // 2 -> 3 only added the `flow` file kind; existing projects are unchanged.
  2: (raw) => ({ ...raw, formatVersion: 3 }),
};

function issuesToMessage(issues: readonly v.BaseIssue<unknown>[]): string {
  return issues
    .slice(0, 5)
    .map((i) => {
      const path = i.path?.map((p) => String(p.key)).join('.');
      return path ? `${path}: ${i.message}` : i.message;
    })
    .join('; ');
}

/**
 * Turns untrusted manifest data into a current-version manifest.
 * Never rewrites data from a newer format: that is refused so it cannot be damaged.
 */
export function parseManifest(
  input: unknown,
  migrations = MIGRATIONS,
  current = PROJECT_FORMAT_VERSION,
): ProjectManifest {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    throw new ProjectError('not-a-project', 'This is not a VEX IQ Studio project.');
  }
  let raw = input as Record<string, unknown>;
  if (raw.format !== PROJECT_FORMAT) {
    throw new ProjectError('not-a-project', 'This is not a VEX IQ Studio project.');
  }
  let version = raw.formatVersion;
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) {
    throw new ProjectError('invalid', 'Project has an invalid format version.');
  }
  if (version > current) {
    throw new ProjectError(
      'newer-version',
      'This project was saved by a newer version of VEX IQ Studio. Update the app to open it.',
    );
  }
  while ((version as number) < current) {
    const step = migrations[version as number];
    if (!step)
      throw new ProjectError('invalid', `No migration from project format ${String(version)}.`);
    raw = step(raw);
    version = raw.formatVersion;
  }
  const result = v.safeParse(ManifestSchema, raw);
  if (!result.success) {
    throw new ProjectError(
      'invalid',
      `Project is damaged or invalid (${issuesToMessage(result.issues)}).`,
    );
  }
  return result.output as ProjectManifest;
}

const encoder = new TextEncoder();

/** Checks the rules that span the manifest and file contents. Returns the validated project. */
export function validateProject(manifestInput: unknown, contentsInput: unknown): ProjectData {
  const manifest = parseManifest(manifestInput);
  if (typeof contentsInput !== 'object' || contentsInput === null || Array.isArray(contentsInput)) {
    throw new ProjectError('invalid', 'Project file contents are missing.');
  }
  const source = contentsInput as Record<string, unknown>;
  const seen = new Set<string>();
  const contents: Record<string, string> = {};
  for (const file of manifest.files) {
    const key = file.path.toLowerCase();
    if (seen.has(key))
      throw new ProjectError('duplicate-file', `Project lists "${file.path}" more than once.`);
    seen.add(key);
    const text = Object.hasOwn(source, file.path) ? source[file.path] : undefined;
    if (typeof text !== 'string')
      throw new ProjectError('missing-file', `Project file "${file.path}" is missing.`);
    if (encoder.encode(text).length > MAX_FILE_BYTES) {
      throw new ProjectError('too-large', `"${file.path}" is larger than 1 MB.`);
    }
    contents[file.path] = text;
  }
  if (!seen.has(manifest.settings.entryFile.toLowerCase())) {
    throw new ProjectError('entry-file', 'Project entry file does not exist.');
  }
  // Contents not listed in the manifest are dropped, never stored.
  return { manifest, contents };
}
