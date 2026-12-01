import {
  DRAFT_FILE,
  MANIFEST_FILE,
  ProjectError,
  parseManifest,
  slugify,
  summarize,
  validateProject,
  type ProjectManifest,
  type ProjectSummary,
} from '@viq/project-core';
import type { ProjectStore } from '../types';

/**
 * The few filesystem calls the store needs. The desktop app implements this
 * with Tauri's scoped fs plugin; tests use an in-memory version. Paths are
 * relative to a root the host controls and always use "/".
 */
export interface FsLike {
  readText(path: string): Promise<string>;
  writeText(path: string, text: string): Promise<void>;
  /** Must replace `to` if it exists. */
  rename(from: string, to: string): Promise<void>;
  mkdirp(path: string): Promise<void>;
  list(path: string): Promise<{ name: string; isDirectory: boolean }[]>;
  remove(path: string, opts?: { recursive?: boolean }): Promise<void>;
  exists(path: string): Promise<boolean>;
}

const dirname = (p: string) => p.slice(0, Math.max(0, p.lastIndexOf('/')));

/**
 * Stores each project as a plain folder:
 *
 *   <root>/<slug>-<id8>/project.viq.json   manifest
 *   <root>/<slug>-<id8>/src/main.py        ordinary files
 *   <root>/<slug>-<id8>/.draft.json        unsaved working copy, if any
 *
 * Every file is written to "<name>.tmp" and renamed into place, and the
 * manifest is written last, so an interrupted save never leaves a file half
 * written or a manifest pointing at files that are not there.
 */
export function createFsProjectStore(fs: FsLike, root: string): ProjectStore {
  /** id -> folder name, filled by scanning. */
  const folders = new Map<string, string>();

  async function writeAtomic(path: string, text: string): Promise<void> {
    const tmp = `${path}.tmp`;
    await fs.writeText(tmp, text);
    await fs.rename(tmp, path);
  }

  async function readManifest(folder: string): Promise<ProjectManifest> {
    return parseManifest(JSON.parse(await fs.readText(`${root}/${folder}/${MANIFEST_FILE}`)));
  }

  async function scan(): Promise<ProjectManifest[]> {
    await fs.mkdirp(root);
    const out: ProjectManifest[] = [];
    folders.clear();
    for (const entry of await fs.list(root)) {
      if (!entry.isDirectory) continue;
      try {
        const manifest = await readManifest(entry.name);
        if (folders.has(manifest.id)) continue; // a hand-copied folder; first one wins
        folders.set(manifest.id, entry.name);
        out.push(manifest);
      } catch (err) {
        console.warn(`Skipping unreadable project folder "${entry.name}"`, err);
      }
    }
    return out;
  }

  async function folderFor(id: string): Promise<string | undefined> {
    if (!folders.has(id)) await scan();
    return folders.get(id);
  }

  async function requireFolder(id: string): Promise<string> {
    const folder = await folderFor(id);
    if (!folder) throw new ProjectError('not-found', 'Project not found.');
    return folder;
  }

  return {
    async list(): Promise<ProjectSummary[]> {
      const manifests = await scan();
      return Promise.all(
        manifests.map(async (m) => {
          const folder = folders.get(m.id)!;
          const entry = await fs
            .readText(`${root}/${folder}/${m.settings.entryFile}`)
            .catch(() => '');
          return summarize(m, entry);
        }),
      );
    },

    async load(id) {
      const folder = await requireFolder(id);
      let manifest: ProjectManifest;
      try {
        manifest = await readManifest(folder);
      } catch (err) {
        if (err instanceof ProjectError) throw err;
        throw new ProjectError('invalid', 'Project file could not be read.');
      }
      const contents: Record<string, string> = {};
      for (const file of manifest.files) {
        try {
          contents[file.path] = await fs.readText(`${root}/${folder}/${file.path}`);
        } catch {
          throw new ProjectError('missing-file', `Project file "${file.path}" is missing.`);
        }
      }
      return validateProject(manifest, contents);
    },

    async save(input) {
      const data = validateProject(input.manifest, input.contents);
      const id = data.manifest.id;
      let folder = await folderFor(id);
      let previous: ProjectManifest | undefined;
      if (folder) {
        previous = await readManifest(folder).catch(() => undefined);
      } else {
        folder = `${slugify(data.manifest.name)}-${id.slice(0, 8)}`;
        folders.set(id, folder);
      }
      const base = `${root}/${folder}`;
      await fs.mkdirp(base);
      const made = new Set<string>([base]);
      for (const file of data.manifest.files) {
        const path = `${base}/${file.path}`;
        const dir = dirname(path);
        if (!made.has(dir)) {
          await fs.mkdirp(dir);
          made.add(dir);
        }
        await writeAtomic(path, data.contents[file.path]!);
      }
      await writeAtomic(`${base}/${MANIFEST_FILE}`, JSON.stringify(data.manifest, null, 2) + '\n');
      // Only after the new manifest is in place: remove files it no longer lists.
      // Only files the previous manifest listed are touched, never anything else in the folder.
      if (previous) {
        const keep = new Set(data.manifest.files.map((f) => f.path.toLowerCase()));
        for (const old of previous.files) {
          if (!keep.has(old.path.toLowerCase())) {
            await fs.remove(`${base}/${old.path}`).catch(() => undefined);
          }
        }
      }
    },

    async delete(id) {
      const folder = await folderFor(id);
      if (!folder) return;
      await fs.remove(`${root}/${folder}`, { recursive: true });
      folders.delete(id);
    },

    async saveDraft(data) {
      const folder = await folderFor(data.manifest.id);
      if (!folder) return; // never saved yet: nothing to attach a draft to
      await writeAtomic(
        `${root}/${folder}/${DRAFT_FILE}`,
        JSON.stringify({ manifest: data.manifest, contents: data.contents }),
      );
    },

    async loadDraft(id) {
      const folder = await folderFor(id);
      if (!folder) return null;
      const path = `${root}/${folder}/${DRAFT_FILE}`;
      try {
        if (!(await fs.exists(path))) return null;
        const raw = JSON.parse(await fs.readText(path)) as {
          manifest?: unknown;
          contents?: unknown;
        };
        const data = validateProject(raw.manifest, raw.contents);
        return data.manifest.id === id ? data : null;
      } catch {
        return null;
      }
    },

    async clearDraft(id) {
      const folder = await folderFor(id);
      if (!folder) return;
      const path = `${root}/${folder}/${DRAFT_FILE}`;
      if (await fs.exists(path)) await fs.remove(path);
    },
  };
}
