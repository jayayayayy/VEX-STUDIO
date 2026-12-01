import * as v from 'valibot';
import { validatePath, type FileKind } from './paths';

export const PROJECT_FORMAT = 'viq-project';
export const BUNDLE_FORMAT = 'viq-project-bundle';
/** 2: adds the `blocks` file kind. 3: adds the `flow` file kind. */
export const PROJECT_FORMAT_VERSION = 3;

export const MAX_FILES = 200;
export const MAX_FILE_BYTES = 1024 * 1024;
export const MAX_BUNDLE_BYTES = 8 * 1024 * 1024;
export const MAX_NAME_LENGTH = 80;

const IsoDate = v.pipe(
  v.string(),
  v.maxLength(40),
  v.check((s) => !Number.isNaN(Date.parse(s)), 'must be a date'),
);
const FilePath = v.pipe(
  v.string(),
  v.check((p) => validatePath(p) === null, 'is not a valid project file path'),
);

export const ProjectNameSchema = v.pipe(
  v.string(),
  v.trim(),
  v.minLength(1, 'Project name is required.'),
  v.maxLength(MAX_NAME_LENGTH, `Project name must be at most ${MAX_NAME_LENGTH} characters.`),
);

export const ManifestSchema = v.object({
  format: v.literal(PROJECT_FORMAT),
  formatVersion: v.literal(PROJECT_FORMAT_VERSION),
  id: v.pipe(v.string(), v.regex(/^[A-Za-z0-9-]{8,64}$/, 'is not a valid project id')),
  name: ProjectNameSchema,
  createdAt: IsoDate,
  updatedAt: IsoDate,
  template: v.pipe(v.string(), v.maxLength(64)),
  target: v.object({
    platform: v.literal('vex-iq-gen2'),
    language: v.literal('python'),
  }),
  settings: v.object({
    indentSize: v.picklist([2, 4]),
    entryFile: FilePath,
  }),
  files: v.pipe(
    v.array(v.object({ path: FilePath, kind: v.picklist(['python', 'blocks', 'flow', 'text']) })),
    v.minLength(1, 'A project needs at least one file.'),
    v.maxLength(MAX_FILES),
  ),
});

export interface ProjectFile {
  path: string;
  kind: FileKind;
}

export interface ProjectManifest {
  format: typeof PROJECT_FORMAT;
  formatVersion: typeof PROJECT_FORMAT_VERSION;
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  template: string;
  target: { platform: 'vex-iq-gen2'; language: 'python' };
  settings: { indentSize: 2 | 4; entryFile: string };
  files: ProjectFile[];
}

/** A whole project in memory: the manifest plus the text of every file. */
export interface ProjectData {
  manifest: ProjectManifest;
  contents: Record<string, string>;
}

export interface ProjectSummary {
  id: string;
  name: string;
  updatedAt: string;
  fileCount: number;
  entryFile: string;
  /** The first lines of code in the entry file, for project tiles. */
  preview: string;
}

export const PREVIEW_LINES = 10;
const PREVIEW_MAX_CHARS = 800;

/**
 * The first lines worth showing from a file: leading comments, blank lines and
 * imports are skipped when real code follows them, so tiles show what the program does.
 */
export function previewOf(text: string, lines = PREVIEW_LINES): string {
  const all = text.slice(0, 20_000).split(/\r?\n/);
  const first = all.findIndex((l) => {
    const t = l.trim();
    return t !== '' && !t.startsWith('#') && !/^(from\s+\S+\s+)?import\s/.test(t);
  });
  const start = first === -1 ? 0 : first;
  return all
    .slice(start, start + lines)
    .join('\n')
    .replace(/\s+$/, '')
    .slice(0, PREVIEW_MAX_CHARS);
}

/** Turns an entry file into the text a tile previews; blocks files preview their Python. */
export type PreviewSource = (path: string, text: string) => string;
let previewSource: PreviewSource = (_path, text) => text;
export function setPreviewSource(fn: PreviewSource): void {
  previewSource = fn;
}

export function summarize(manifest: ProjectManifest, entryText = ''): ProjectSummary {
  return {
    id: manifest.id,
    name: manifest.name,
    updatedAt: manifest.updatedAt,
    fileCount: manifest.files.length,
    entryFile: manifest.settings.entryFile,
    preview: previewOf(previewSource(manifest.settings.entryFile, entryText)),
  };
}
