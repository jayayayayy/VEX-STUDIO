import { Effect, EffectState, getCurrentWindow } from '@tauri-apps/api/window';
import { open, save } from '@tauri-apps/plugin-dialog';
import {
  BaseDirectory,
  exists,
  mkdir,
  readDir,
  readTextFile,
  remove,
  rename,
  writeTextFile,
} from '@tauri-apps/plugin-fs';
import { openUrl } from '@tauri-apps/plugin-opener';
import {
  createFsProjectStore,
  isAllowedExternalUrl,
  PROJECT_FILE_TYPE,
  type FsLike,
  type KeyValueStore,
  type Platform,
} from '@viq/platform';

/**
 * Desktop host. This is the only file in the repository that talks to Tauri.
 * File access is limited by src-tauri/capabilities/default.json to the
 * projects folder and the app's own config folder.
 */

/** Relative to the user's Documents folder. */
export const PROJECTS_ROOT = 'VEX IQ Studio/Projects';
const DOCS = { baseDir: BaseDirectory.Document };
const CONFIG = { baseDir: BaseDirectory.AppConfig };

const documentsFs: FsLike = {
  readText: (path) => readTextFile(path, DOCS),
  writeText: (path, text) => writeTextFile(path, text, DOCS),
  rename: (from, to) =>
    rename(from, to, {
      oldPathBaseDir: BaseDirectory.Document,
      newPathBaseDir: BaseDirectory.Document,
    }),
  mkdirp: (path) => mkdir(path, { ...DOCS, recursive: true }),
  list: async (path) =>
    (await readDir(path, DOCS)).map((e) => ({ name: e.name, isDirectory: e.isDirectory })),
  remove: (path, opts) => remove(path, { ...DOCS, recursive: opts?.recursive ?? false }),
  exists: (path) => exists(path, DOCS),
};

/** Settings live in one small JSON file in the app config folder, written atomically. */
function createConfigStore(file = 'settings.json'): KeyValueStore {
  let cache: Promise<Record<string, string>> | undefined;
  const load = () =>
    (cache ??= (async () => {
      try {
        if (!(await exists(file, CONFIG))) return {};
        const raw: unknown = JSON.parse(await readTextFile(file, CONFIG));
        if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return {};
        return Object.fromEntries(
          Object.entries(raw).filter((e): e is [string, string] => typeof e[1] === 'string'),
        );
      } catch {
        return {};
      }
    })());
  let queue: Promise<void> = Promise.resolve();
  const persist = (data: Record<string, string>) => {
    // Writes are queued so two quick changes cannot interleave on disk.
    queue = queue
      .catch(() => undefined)
      .then(async () => {
        await mkdir('', { ...CONFIG, recursive: true });
        await writeTextFile(`${file}.tmp`, JSON.stringify(data, null, 2), CONFIG);
        await rename(`${file}.tmp`, file, {
          oldPathBaseDir: BaseDirectory.AppConfig,
          newPathBaseDir: BaseDirectory.AppConfig,
        });
      });
    return queue;
  };
  return {
    async get(key) {
      return (await load())[key] ?? null;
    },
    async set(key, value) {
      const data = await load();
      data[key] = value;
      await persist(data);
    },
    async remove(key) {
      const data = await load();
      delete data[key];
      await persist(data);
    },
  };
}

/** Liquid Glass on macOS 26 and later; the sidebar material on older versions. */
async function windowGlass(on: boolean, appearance: 'light' | 'dark'): Promise<boolean> {
  const win = getCurrentWindow();
  await win.setTheme(appearance);
  if (!on) {
    await win.clearEffects();
    return false;
  }
  await win.setEffects({
    effects: [Effect.LiquidGlassRegular, Effect.Sidebar],
    state: EffectState.FollowsWindowActiveState,
  });
  return true;
}

export function createDesktopPlatform(): Platform {
  return {
    kind: 'desktop',
    projects: createFsProjectStore(documentsFs, PROJECTS_ROOT),
    settings: createConfigStore(),
    storageDescription: 'Projects are stored as folders in Documents/VEX IQ Studio/Projects.',
    async exportFile(suggestedName, text, type = PROJECT_FILE_TYPE) {
      const path = await save({ defaultPath: suggestedName, filters: [type] });
      if (!path) return false;
      // The path the user picked in the native dialog is added to the allowed scope by Tauri.
      await writeTextFile(path, text);
      return true;
    },
    async copyText(text) {
      await navigator.clipboard.writeText(text);
    },
    async importFile(extensions) {
      const path = await open({
        multiple: false,
        directory: false,
        filters: [{ name: 'VEX IQ Studio project', extensions }],
      });
      if (typeof path !== 'string') return null;
      const name = path.split(/[\\/]/).pop() ?? 'project';
      return { name, text: await readTextFile(path) };
    },
    async openExternal(url) {
      if (!isAllowedExternalUrl(url)) throw new Error('Blocked link to an unknown site.');
      await openUrl(url);
    },
    // Only the macOS window is see-through (tauri.macos.conf.json).
    ...(/Mac/.test(navigator.userAgent) ? { windowGlass } : {}),
  };
}
