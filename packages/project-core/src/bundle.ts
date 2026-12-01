import { ProjectError } from './errors';
import { slugify } from './paths';
import {
  BUNDLE_FORMAT,
  MAX_BUNDLE_BYTES,
  PROJECT_FORMAT_VERSION,
  type ProjectData,
} from './schema';
import { validateProject } from './validate';

export const BUNDLE_EXTENSION = 'viqproj';

/** Serialises a project to one portable JSON file, identical on desktop and web. */
export function exportBundle(data: ProjectData): string {
  return (
    JSON.stringify(
      {
        format: BUNDLE_FORMAT,
        formatVersion: PROJECT_FORMAT_VERSION,
        manifest: data.manifest,
        contents: data.contents,
      },
      null,
      2,
    ) + '\n'
  );
}

export function bundleFileName(data: ProjectData): string {
  return `${slugify(data.manifest.name)}.${BUNDLE_EXTENSION}`;
}

/**
 * Parses and validates an untrusted bundle. The project always gets a fresh
 * id, so importing can never overwrite a project that is already stored.
 */
export function importBundle(text: string, opts: { id: string; now: string }): ProjectData {
  if (text.length > MAX_BUNDLE_BYTES) {
    throw new ProjectError('too-large', 'Project file is too large to import.');
  }
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new ProjectError('not-a-project', 'This file is not a VEX IQ Studio project.');
  }
  if (
    typeof raw !== 'object' ||
    raw === null ||
    (raw as { format?: unknown }).format !== BUNDLE_FORMAT
  ) {
    throw new ProjectError('not-a-project', 'This file is not a VEX IQ Studio project.');
  }
  const { manifest, contents } = raw as { manifest?: unknown; contents?: unknown };
  const data = validateProject(manifest, contents);
  return {
    manifest: { ...data.manifest, id: opts.id, updatedAt: opts.now },
    contents: data.contents,
  };
}
