import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ProjectError,
  addFile,
  createProject,
  deleteFile,
  renameFile,
  renameProject,
  updateFile,
} from '@viq/project-core';
import { createFsProjectStore } from './fs/fs-store';
import { createMemoryFs } from './testing';
import type { ProjectStore } from './types';
import { isAllowedExternalUrl } from './types';
import { createIdbProjectStore } from './web/idb-store';
import { createLocalStorageStore } from './web/platform';

const ID = '11111111-1111-4111-8111-111111111111';
const ID2 = '22222222-2222-4222-8222-222222222222';
const NOW = '2026-11-10T12:00:00.000Z';
const make = (id = ID, name = 'My Robot') =>
  createProject({ id, now: NOW, name, templateId: 'hello-brain' });

let n = 0;
const backends: [string, () => ProjectStore][] = [
  ['IndexedDB store', () => createIdbProjectStore(`test-${n++}`)],
  ['filesystem store', () => createFsProjectStore(createMemoryFs().fs, 'root')],
];

describe.each(backends)('%s', (_name, create) => {
  let store: ProjectStore;
  beforeEach(() => {
    store = create();
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  });

  it('starts empty', async () => {
    expect(await store.list()).toEqual([]);
    await expect(store.load(ID)).rejects.toMatchObject({ code: 'not-found' });
    expect(await store.loadDraft(ID)).toBeNull();
  });

  it('saves and loads a project exactly', async () => {
    const p = addFile(make(), 'lib/util.py', 'x = "żółw 🤖"\n');
    await store.save(p);
    expect(await store.load(ID)).toEqual(p);
    expect(await store.list()).toEqual([
      {
        id: ID,
        name: 'My Robot',
        updatedAt: NOW,
        fileCount: 2,
        entryFile: 'src/main.py',
        preview: 'brain = Brain()\n\nbrain.screen.print("Hello, Robot!")',
      },
    ]);
  });

  it('overwrites on save and removes files that were deleted or renamed', async () => {
    let p = addFile(addFile(make(), 'a.py', '1'), 'b.py', '2');
    await store.save(p);
    p = renameProject(
      updateFile(renameFile(deleteFile(p, 'a.py'), 'b.py', 'c.py'), 'c.py', '3'),
      'Renamed',
    );
    await store.save(p);
    const loaded = await store.load(ID);
    expect(loaded).toEqual(p);
    expect(Object.keys(loaded.contents).sort()).toEqual(['c.py', 'src/main.py']);
    expect((await store.list())[0]!.name).toBe('Renamed');
  });

  it('keeps projects separate and deletes only the one asked for', async () => {
    await store.save(make(ID, 'One'));
    await store.save(make(ID2, 'Two'));
    await store.saveDraft(make(ID, 'One'));
    await store.delete(ID);
    expect((await store.list()).map((s) => s.name)).toEqual(['Two']);
    expect(await store.loadDraft(ID)).toBeNull();
    await expect(store.load(ID)).rejects.toBeInstanceOf(ProjectError);
    expect((await store.load(ID2)).manifest.name).toBe('Two');
    await store.delete(ID); // deleting twice is harmless
  });

  it('refuses to save an invalid project and leaves storage untouched', async () => {
    const good = make();
    await store.save(good);
    const bad = { ...good, contents: {} };
    await expect(store.save(bad)).rejects.toMatchObject({ code: 'missing-file' });
    expect(await store.load(ID)).toEqual(good);
  });

  it('stores, restores and clears drafts without changing the saved project', async () => {
    const saved = make();
    await store.save(saved);
    const draft = addFile(updateFile(saved, 'src/main.py', 'unsaved edit'), 'new.py', 'n');
    await store.saveDraft(draft);
    expect(await store.loadDraft(ID)).toEqual(draft);
    expect(await store.load(ID)).toEqual(saved);
    expect((await store.list())[0]!.fileCount).toBe(1);
    await store.clearDraft(ID);
    expect(await store.loadDraft(ID)).toBeNull();
    await store.clearDraft(ID);
  });
});

describe('filesystem store specifics', () => {
  beforeEach(() => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  });

  it('writes a readable folder layout', async () => {
    const mem = createMemoryFs();
    await createFsProjectStore(mem.fs, 'root').save(make());
    expect([...mem.files.keys()].sort()).toEqual([
      'root/my-robot-11111111/project.viq.json',
      'root/my-robot-11111111/src/main.py',
    ]);
    expect(JSON.parse(mem.files.get('root/my-robot-11111111/project.viq.json')!).name).toBe(
      'My Robot',
    );
  });

  it('finds projects written by an earlier session', async () => {
    const mem = createMemoryFs();
    await createFsProjectStore(mem.fs, 'root').save(make());
    const fresh = createFsProjectStore(mem.fs, 'root');
    expect((await fresh.load(ID)).manifest.name).toBe('My Robot');
  });

  it('keeps the previous version intact when a save fails part-way', async () => {
    const mem = createMemoryFs();
    const store = createFsProjectStore(mem.fs, 'root');
    const v1 = addFile(make(), 'a.py', 'old a');
    await store.save(v1);
    const v2 = addFile(
      deleteFile(updateFile(v1, 'src/main.py', 'new main'), 'a.py'),
      'b.py',
      'new b',
    );

    // Crash while writing the new manifest: the old manifest and every file it lists must survive.
    mem.state.failOn = (op, path) => op === 'write' && path.endsWith('project.viq.json.tmp');
    await expect(store.save(v2)).rejects.toThrow(/simulated/);
    mem.state.failOn = null;

    const after = await createFsProjectStore(mem.fs, 'root').load(ID);
    expect(after.manifest).toEqual(v1.manifest);
    expect(after.contents['a.py']).toBe('old a');
  });

  it('never writes a file in place', async () => {
    const mem = createMemoryFs();
    await createFsProjectStore(mem.fs, 'root').save(make());
    const writes = mem.state.log.filter((l) => l.startsWith('write '));
    expect(writes.length).toBeGreaterThan(0);
    expect(writes.every((l) => l.endsWith('.tmp'))).toBe(true);
  });

  it('skips damaged folders and files that are not projects', async () => {
    const mem = createMemoryFs();
    const store = createFsProjectStore(mem.fs, 'root');
    await store.save(make());
    await mem.fs.mkdirp('root/broken');
    mem.files.set('root/broken/project.viq.json', '{ not json');
    await mem.fs.mkdirp('root/newer');
    mem.files.set(
      'root/newer/project.viq.json',
      JSON.stringify({ ...make(ID2).manifest, formatVersion: 99 }),
    );
    mem.files.set('root/stray.txt', 'hello');
    expect((await store.list()).map((s) => s.id)).toEqual([ID]);
    // The newer-format project was not modified.
    expect(JSON.parse(mem.files.get('root/newer/project.viq.json')!).formatVersion).toBe(99);
  });

  it('reports a missing source file instead of loading a partial project', async () => {
    const mem = createMemoryFs();
    const store = createFsProjectStore(mem.fs, 'root');
    await store.save(make());
    mem.files.delete('root/my-robot-11111111/src/main.py');
    await expect(store.load(ID)).rejects.toMatchObject({ code: 'missing-file' });
  });

  it('ignores a draft that is damaged or belongs to another project', async () => {
    const mem = createMemoryFs();
    const store = createFsProjectStore(mem.fs, 'root');
    await store.save(make());
    mem.files.set('root/my-robot-11111111/.draft.json', '{ nope');
    expect(await store.loadDraft(ID)).toBeNull();
    mem.files.set('root/my-robot-11111111/.draft.json', JSON.stringify(make(ID2)));
    expect(await store.loadDraft(ID)).toBeNull();
  });
});

describe('settings store and link policy', () => {
  it('persists values under a prefix', async () => {
    const kv = createLocalStorageStore('t.');
    expect(await kv.get('a')).toBeNull();
    await kv.set('a', '1');
    expect(localStorage.getItem('t.a')).toBe('1');
    expect(await createLocalStorageStore('t.').get('a')).toBe('1');
    await kv.remove('a');
    expect(await kv.get('a')).toBeNull();
  });

  it('only allows https links to known documentation hosts', () => {
    expect(isAllowedExternalUrl('https://api.vex.com/iq2/home/python/index.html')).toBe(true);
    expect(isAllowedExternalUrl('https://link.vex.com/docs/26-27/viqrc/game-manual')).toBe(true);
    expect(isAllowedExternalUrl('http://api.vex.com/')).toBe(false);
    expect(isAllowedExternalUrl('https://api.vex.com.evil.example/')).toBe(false);
    expect(isAllowedExternalUrl('javascript:alert(1)')).toBe(false);
    expect(isAllowedExternalUrl('file:///etc/passwd')).toBe(false);
    expect(isAllowedExternalUrl('not a url')).toBe(false);
  });
});
