import * as v from 'valibot';
import { ProjectError } from './errors';
import { kindForPath, validatePath } from './paths';
import {
  MAX_FILES,
  MAX_NAME_LENGTH,
  PROJECT_FORMAT,
  PROJECT_FORMAT_VERSION,
  ProjectNameSchema,
  type ProjectData,
} from './schema';
import { getTemplate } from './templates';

/** All operations are pure: they return a new project and never touch storage. */

export function newProjectId(): string {
  return crypto.randomUUID();
}

export function checkProjectName(name: string): string {
  const res = v.safeParse(ProjectNameSchema, name);
  if (!res.success) throw new ProjectError('invalid', res.issues[0].message);
  return res.output;
}

interface Stamp {
  id: string;
  now: string;
}

export function createProject(opts: Stamp & { name: string; templateId: string }): ProjectData {
  const template = getTemplate(opts.templateId);
  return {
    manifest: {
      format: PROJECT_FORMAT,
      formatVersion: PROJECT_FORMAT_VERSION,
      id: opts.id,
      name: checkProjectName(opts.name),
      createdAt: opts.now,
      updatedAt: opts.now,
      template: template.id,
      target: { platform: 'vex-iq-gen2', language: 'python' },
      settings: { indentSize: 4, entryFile: template.entryFile },
      files: Object.keys(template.files).map((path) => ({ path, kind: kindForPath(path) })),
    },
    contents: { ...template.files },
  };
}

export function renameProject(data: ProjectData, name: string): ProjectData {
  return { ...data, manifest: { ...data.manifest, name: checkProjectName(name) } };
}

/** "Robot" -> "Robot copy", "Robot copy" -> "Robot copy 2", avoiding names already taken. */
export function copyName(name: string, taken: readonly string[]): string {
  const base = name.replace(/ copy(?: \d+)?$/, '').slice(0, MAX_NAME_LENGTH - 10);
  const used = new Set(taken.map((n) => n.toLowerCase()));
  for (let n = 1; ; n++) {
    const candidate = n === 1 ? `${base} copy` : `${base} copy ${n}`;
    if (!used.has(candidate.toLowerCase())) return candidate;
  }
}

export function duplicateProject(data: ProjectData, opts: Stamp & { name: string }): ProjectData {
  return {
    manifest: {
      ...structuredClone(data.manifest),
      id: opts.id,
      name: checkProjectName(opts.name),
      createdAt: opts.now,
      updatedAt: opts.now,
    },
    contents: { ...data.contents },
  };
}

function hasFile(data: ProjectData, path: string): boolean {
  const lower = path.toLowerCase();
  return data.manifest.files.some((f) => f.path.toLowerCase() === lower);
}

function requireFile(data: ProjectData, path: string): void {
  if (!data.manifest.files.some((f) => f.path === path)) {
    throw new ProjectError('not-found', `File "${path}" does not exist.`);
  }
}

function checkNewPath(data: ProjectData, path: string, ignore?: string): void {
  const problem = validatePath(path);
  if (problem) throw new ProjectError('invalid', problem);
  // Case-insensitive, because Windows and macOS filesystems usually are.
  if (path.toLowerCase() !== ignore?.toLowerCase() && hasFile(data, path)) {
    throw new ProjectError('duplicate-file', `A file named "${path}" already exists.`);
  }
}

export function addFile(data: ProjectData, path: string, content = ''): ProjectData {
  checkNewPath(data, path);
  if (data.manifest.files.length >= MAX_FILES) {
    throw new ProjectError('invalid', `A project can have at most ${MAX_FILES} files.`);
  }
  const files = [...data.manifest.files, { path, kind: kindForPath(path) }].sort((a, b) =>
    a.path.localeCompare(b.path),
  );
  return { manifest: { ...data.manifest, files }, contents: { ...data.contents, [path]: content } };
}

export function updateFile(data: ProjectData, path: string, content: string): ProjectData {
  requireFile(data, path);
  return { ...data, contents: { ...data.contents, [path]: content } };
}

export function renameFile(data: ProjectData, from: string, to: string): ProjectData {
  requireFile(data, from);
  if (from === to) return data;
  checkNewPath(data, to, from);
  const { [from]: content = '', ...rest } = data.contents;
  const files = data.manifest.files
    .map((f) => (f.path === from ? { path: to, kind: kindForPath(to) } : f))
    .sort((a, b) => a.path.localeCompare(b.path));
  const settings =
    data.manifest.settings.entryFile === from
      ? { ...data.manifest.settings, entryFile: to }
      : data.manifest.settings;
  return { manifest: { ...data.manifest, files, settings }, contents: { ...rest, [to]: content } };
}

export function deleteFile(data: ProjectData, path: string): ProjectData {
  requireFile(data, path);
  if (data.manifest.settings.entryFile === path) {
    throw new ProjectError(
      'entry-file',
      'The entry file cannot be deleted. Choose another entry file first.',
    );
  }
  const { [path]: _removed, ...rest } = data.contents;
  return {
    manifest: { ...data.manifest, files: data.manifest.files.filter((f) => f.path !== path) },
    contents: rest,
  };
}

export function updateProjectSettings(
  data: ProjectData,
  patch: Partial<ProjectData['manifest']['settings']>,
): ProjectData {
  const settings = { ...data.manifest.settings, ...patch };
  requireFile(data, settings.entryFile);
  if (settings.indentSize !== 2 && settings.indentSize !== 4) {
    throw new ProjectError('invalid', 'Indent size must be 2 or 4.');
  }
  return { ...data, manifest: { ...data.manifest, settings } };
}

/** Stamps the modification time; call when persisting. */
export function touch(data: ProjectData, now: string): ProjectData {
  return { ...data, manifest: { ...data.manifest, updatedAt: now } };
}
