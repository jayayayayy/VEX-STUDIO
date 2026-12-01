import { BaseDirectory, readDir, readTextFile, writeTextFile } from '@tauri-apps/plugin-fs';
import type { Platform } from '@viq/platform';
import { addFile, createProject, deleteFile, newProjectId, updateFile } from '@viq/project-core';

/**
 * Development-only smoke test for the desktop platform. It runs the real
 * Tauri file APIs under the real capability file, which unit tests cannot do.
 *
 *   pnpm --filter @viq/desktop smoke
 *
 * The result is written to Documents/VEX IQ Studio/smoke-result.json.
 * This module is not included in production builds.
 */
export const SMOKE_RESULT_FILE = 'VEX IQ Studio/smoke-result.json';

interface Step {
  name: string;
  ok: boolean;
  detail?: string;
}

/** JSON with object keys sorted, so two equal values always produce the same text. */
function canonical(value: unknown): string {
  return JSON.stringify(value, (_key, v: unknown) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b)))
      : v,
  );
}

function same(a: unknown, b: unknown, what: string): void {
  if (canonical(a) !== canonical(b)) throw new Error(`${what} differs`);
}

async function mustFail(what: string, fn: () => Promise<unknown>): Promise<void> {
  let reached = false;
  try {
    await fn();
    reached = true;
  } catch {
    // expected: blocked by the capability scope
  }
  if (reached) throw new Error(`${what} was allowed but must be blocked`);
}

export async function runSmoke(platform: Platform): Promise<void> {
  const steps: Step[] = [];
  const report = (finished: boolean) =>
    writeTextFile(
      SMOKE_RESULT_FILE,
      JSON.stringify({ finished, ok: finished && steps.every((s) => s.ok), steps }, null, 2),
      { baseDir: BaseDirectory.Document },
    );
  const step = async (name: string, fn: () => Promise<void>) => {
    // A step that hangs is reported as a failure instead of stalling the whole run.
    const timeout = new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error('timed out')), 15_000),
    );
    try {
      await Promise.race([fn(), timeout]);
      steps.push({ name, ok: true });
    } catch (err) {
      steps.push({ name, ok: false, detail: String(err) });
    }
    await report(false).catch(() => undefined);
  };
  const { projects, settings } = platform;
  const id = newProjectId();
  let p = createProject({
    id,
    now: new Date().toISOString(),
    name: 'Smoke Test',
    templateId: 'hello-brain',
  });

  await step('the app shell renders with the macOS title bar layout', async () => {
    // Wait for the shell and the lazily loaded workspace: a page heading, or the editor when a project reopens.
    const ready = () =>
      document.querySelector('.window .sidebar') && document.querySelector('main h1, main .ide');
    for (let i = 0; i < 80 && !ready(); i++) await new Promise((r) => setTimeout(r, 100));
    if (!ready()) throw new Error('shell or workspace did not render');
    const bg = getComputedStyle(document.body).backgroundColor;
    if (
      bg === 'rgba(0, 0, 0, 0)' ||
      (bg === 'rgb(255, 255, 255)' && document.documentElement.dataset.theme !== 'light')
    ) {
      throw new Error(`theme not applied (body background ${bg})`);
    }
    if (
      /Mac/.test(navigator.userAgent) &&
      document.documentElement.dataset.titlebar !== 'overlay'
    ) {
      throw new Error('overlay title bar not enabled');
    }
  });
  await step('the code editor loads in the system web view', async () => {
    const m = await import('@viq/app/editor-probe');
    await m.probeEditor();
  });
  await step(
    'Blocks Studio loads and turns blocks into Python in the system web view',
    async () => {
      const m = await import('@viq/app/blocks-probe');
      await m.probeBlocks();
    },
  );
  await step('VEX Events can be reached through the security policy (needs internet)', async () => {
    // No key is sent, so the API must answer 401. A blocked request (CSP or CORS) throws instead.
    const { createEventsClient } = await import('@viq/vex-events');
    const api = createEventsClient({ apiKey: () => 'not-a-real-key' });
    try {
      await api.seasons();
      throw new Error('an invalid key was accepted');
    } catch (err) {
      const kind = (err as { kind?: string }).kind;
      if (kind !== 'unauthorized')
        throw new Error(`expected "unauthorized", got "${kind ?? err}"`, { cause: err });
    }
  });
  await step(
    'Compete reads VEX Events through the proxy, without a key (when one is set up)',
    async () => {
      const proxy = (import.meta.env.VITE_VEX_EVENTS_PROXY_URL ?? '').trim();
      if (!proxy) return; // no proxy in this build: nothing to check
      const { createEventsClient } = await import('@viq/vex-events');
      const seasons = await createEventsClient({ apiKey: () => '', proxy: () => proxy }).seasons();
      if (seasons.length === 0) throw new Error('the proxy returned no seasons');
    },
  );
  await step('save a new project', () => projects.save(p));
  await step('list includes it', async () => {
    if (!(await projects.list()).some((s) => s.id === id)) throw new Error('not listed');
  });
  await step('load returns exactly what was saved', async () =>
    same(await projects.load(id), p, 'project'),
  );
  await step('second save replaces existing files and adds a nested one', async () => {
    p = addFile(
      updateFile(p, 'src/main.py', 'print("changed") # żółw'),
      'lib/deep/util.py',
      'x = 1\n',
    );
    await projects.save(p);
    same(await projects.load(id), p, 'project after overwrite');
  });
  await step('a file removed from the project is removed from disk', async () => {
    p = deleteFile(p, 'lib/deep/util.py');
    await projects.save(p);
    same(Object.keys((await projects.load(id)).contents), ['src/main.py'], 'file list');
  });
  await step('draft is written, read back and cleared (dot-file)', async () => {
    const draft = updateFile(p, 'src/main.py', 'unsaved');
    await projects.saveDraft(draft);
    same(await projects.loadDraft(id), draft, 'draft');
    same(await projects.load(id), p, 'saved project while a draft exists');
    await projects.clearDraft(id);
    if ((await projects.loadDraft(id)) !== null) throw new Error('draft not cleared');
  });
  await step('settings are written and read back', async () => {
    const previous = await settings.get('smoke');
    await settings.set('smoke', 'one');
    await settings.set('smoke', 'two');
    same(await settings.get('smoke'), 'two', 'setting');
    await settings.remove('smoke');
    same(await settings.get('smoke'), previous, 'setting after remove');
  });
  await step('reading a system file is blocked', () =>
    mustFail('/etc/hosts', () => readTextFile('/etc/hosts')),
  );
  await step('listing the Documents folder itself is blocked', () =>
    mustFail('Documents', () => readDir('', { baseDir: BaseDirectory.Document })),
  );
  await step('escaping the app folder with ".." is blocked', () =>
    mustFail('..', () => readDir('VEX IQ Studio/..', { baseDir: BaseDirectory.Document })),
  );
  await step('delete removes the project', async () => {
    await projects.delete(id);
    if ((await projects.list()).some((s) => s.id === id)) throw new Error('still listed');
  });

  await report(true);
}
