import type { FsLike } from './fs/fs-store';
import { createFsProjectStore } from './fs/fs-store';
import type { KeyValueStore, PickedFile, Platform } from './types';

/** An in-memory filesystem for tests. `failOn` lets a test simulate a crash mid-save. */
export function createMemoryFs() {
  const files = new Map<string, string>();
  const dirs = new Set<string>();
  const state = {
    failOn: null as null | ((op: string, path: string) => boolean),
    log: [] as string[],
  };
  const guard = (op: string, path: string) => {
    state.log.push(`${op} ${path}`);
    if (state.failOn?.(op, path)) throw new Error(`simulated failure: ${op} ${path}`);
  };
  const fs: FsLike = {
    async readText(path) {
      const v = files.get(path);
      if (v === undefined) throw new Error(`ENOENT ${path}`);
      return v;
    },
    async writeText(path, text) {
      guard('write', path);
      files.set(path, text);
    },
    async rename(from, to) {
      guard('rename', to);
      const v = files.get(from);
      if (v === undefined) throw new Error(`ENOENT ${from}`);
      files.delete(from);
      files.set(to, v);
    },
    async mkdirp(path) {
      const parts = path.split('/');
      for (let i = 1; i <= parts.length; i++) dirs.add(parts.slice(0, i).join('/'));
    },
    async list(path) {
      const names = new Map<string, boolean>();
      const prefix = `${path}/`;
      for (const d of dirs) {
        if (d.startsWith(prefix) && !d.slice(prefix.length).includes('/'))
          names.set(d.slice(prefix.length), true);
      }
      for (const f of files.keys()) {
        if (f.startsWith(prefix) && !f.slice(prefix.length).includes('/'))
          names.set(f.slice(prefix.length), false);
      }
      return [...names].map(([name, isDirectory]) => ({ name, isDirectory }));
    },
    async remove(path, opts) {
      guard('remove', path);
      if (opts?.recursive) {
        for (const f of [...files.keys()]) if (f.startsWith(`${path}/`)) files.delete(f);
        for (const d of [...dirs]) if (d === path || d.startsWith(`${path}/`)) dirs.delete(d);
      }
      files.delete(path);
    },
    async exists(path) {
      return files.has(path) || dirs.has(path);
    },
  };
  return { fs, files, dirs, state };
}

export function createMemoryKeyValueStore(initial: Record<string, string> = {}): KeyValueStore & {
  data: Map<string, string>;
} {
  const data = new Map(Object.entries(initial));
  return {
    data,
    async get(key) {
      return data.get(key) ?? null;
    },
    async set(key, value) {
      data.set(key, value);
    },
    async remove(key) {
      data.delete(key);
    },
  };
}

/** A complete in-memory Platform for tests of the shared app. */
export function createMemoryPlatform() {
  const mem = createMemoryFs();
  const settings = createMemoryKeyValueStore();
  const exported: { name: string; text: string }[] = [];
  const opened: string[] = [];
  const copied: string[] = [];
  const io = { nextImport: null as PickedFile | null };
  const platform: Platform = {
    kind: 'web',
    projects: createFsProjectStore(mem.fs, 'projects'),
    settings,
    storageDescription: 'Projects are stored in memory (test).',
    async exportFile(name, text) {
      exported.push({ name, text });
      return true;
    },
    async copyText(text) {
      copied.push(text);
    },
    async importFile() {
      return io.nextImport;
    },
    async openExternal(url) {
      opened.push(url);
    },
  };
  return { platform, mem, settings, exported, opened, copied, io };
}
