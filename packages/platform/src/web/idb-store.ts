import { openDB, type IDBPDatabase } from 'idb';
import {
  ProjectError,
  parseManifest,
  summarize,
  validateProject,
  type ProjectSummary,
} from '@viq/project-core';
import type { ProjectStore } from '../types';

export const DB_NAME = 'viq-studio';
export const DB_VERSION = 1;

interface FileRecord {
  projectId: string;
  path: string;
  content: string;
}

function open(name: string): Promise<IDBPDatabase> {
  return openDB(name, DB_VERSION, {
    upgrade(db) {
      // v1 schema. Later versions add `if (oldVersion < 2) { ... }` blocks here.
      db.createObjectStore('projects', { keyPath: 'id' });
      const files = db.createObjectStore('files', { keyPath: ['projectId', 'path'] });
      files.createIndex('byProject', 'projectId');
      db.createObjectStore('drafts');
    },
  });
}

/** Browser project storage. Each save is a single transaction, so it is all-or-nothing. */
export function createIdbProjectStore(dbName = DB_NAME): ProjectStore {
  let dbPromise: Promise<IDBPDatabase> | undefined;
  const db = () => (dbPromise ??= open(dbName));
  let askedForPersistence = false;

  return {
    async list() {
      const database = await db();
      const all: unknown[] = await database.getAll('projects');
      const out: ProjectSummary[] = [];
      for (const raw of all) {
        try {
          const manifest = parseManifest(raw);
          const entry = (await database.get('files', [
            manifest.id,
            manifest.settings.entryFile,
          ])) as FileRecord | undefined;
          out.push(summarize(manifest, entry?.content ?? ''));
        } catch (err) {
          console.warn('Skipping unreadable project record', err);
        }
      }
      return out;
    },

    async load(id) {
      const tx = (await db()).transaction(['projects', 'files'], 'readonly');
      const [manifest, files] = await Promise.all([
        tx.objectStore('projects').get(id) as Promise<unknown>,
        tx.objectStore('files').index('byProject').getAll(id) as Promise<FileRecord[]>,
        tx.done,
      ]);
      if (manifest === undefined) throw new ProjectError('not-found', 'Project not found.');
      const contents: Record<string, string> = {};
      for (const f of files) contents[f.path] = f.content;
      return validateProject(manifest, contents);
    },

    async save(input) {
      const data = validateProject(input.manifest, input.contents);
      if (!askedForPersistence) {
        askedForPersistence = true;
        // Ask the browser not to evict our data under storage pressure. Best effort.
        void globalThis.navigator?.storage?.persist?.().catch(() => undefined);
      }
      const id = data.manifest.id;
      const tx = (await db()).transaction(['projects', 'files'], 'readwrite');
      const files = tx.objectStore('files');
      const oldKeys = await files.index('byProject').getAllKeys(id);
      await Promise.all([
        ...oldKeys.map((k) => files.delete(k)),
        ...data.manifest.files.map((f) =>
          files.put({
            projectId: id,
            path: f.path,
            content: data.contents[f.path]!,
          } satisfies FileRecord),
        ),
        tx.objectStore('projects').put(data.manifest),
        tx.done,
      ]);
    },

    async delete(id) {
      const tx = (await db()).transaction(['projects', 'files', 'drafts'], 'readwrite');
      const files = tx.objectStore('files');
      const keys = await files.index('byProject').getAllKeys(id);
      await Promise.all([
        ...keys.map((k) => files.delete(k)),
        tx.objectStore('projects').delete(id),
        tx.objectStore('drafts').delete(id),
        tx.done,
      ]);
    },

    async saveDraft(data) {
      await (
        await db()
      ).put('drafts', { manifest: data.manifest, contents: data.contents }, data.manifest.id);
    },

    async loadDraft(id) {
      const raw = (await (await db()).get('drafts', id)) as
        { manifest?: unknown; contents?: unknown } | undefined;
      if (!raw) return null;
      try {
        const data = validateProject(raw.manifest, raw.contents);
        return data.manifest.id === id ? data : null;
      } catch {
        return null;
      }
    },

    async clearDraft(id) {
      await (await db()).delete('drafts', id);
    },
  };
}
