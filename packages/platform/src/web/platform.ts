import { isAllowedExternalUrl, type KeyValueStore, type Platform } from '../types';
import { createIdbProjectStore } from './idb-store';

/** Settings are tiny and are needed before first paint, so they use localStorage. */
export function createLocalStorageStore(
  prefix = 'viq.',
  storage: Storage = localStorage,
): KeyValueStore {
  return {
    async get(key) {
      return storage.getItem(prefix + key);
    },
    async set(key, value) {
      storage.setItem(prefix + key, value);
    },
    async remove(key) {
      storage.removeItem(prefix + key);
    },
  };
}

function download(name: string, text: string): void {
  const mime = name.endsWith('.py') ? 'text/x-python' : 'application/json';
  const url = URL.createObjectURL(new Blob([text], { type: mime }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

function pickFile(extensions: string[]): Promise<{ name: string; text: string } | null> {
  return new Promise((resolve, reject) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = extensions.map((e) => `.${e}`).join(',');
    input.style.display = 'none';
    input.addEventListener('change', () => {
      const file = input.files?.[0];
      input.remove();
      if (!file) return resolve(null);
      file.text().then((text) => resolve({ name: file.name, text }), reject);
    });
    input.addEventListener('cancel', () => {
      input.remove();
      resolve(null);
    });
    document.body.appendChild(input);
    input.click();
  });
}

export function createWebPlatform(): Platform {
  return {
    kind: 'web',
    projects: createIdbProjectStore(),
    settings: createLocalStorageStore(),
    storageDescription:
      'Projects are stored in this browser on this device. Export a project to back it up or move it.',
    async exportFile(name, text) {
      download(name, text);
      return true;
    },
    importFile: pickFile,
    async copyText(text) {
      await navigator.clipboard.writeText(text);
    },
    async openExternal(url) {
      if (!isAllowedExternalUrl(url)) throw new Error('Blocked link to an unknown site.');
      window.open(url, '_blank', 'noopener,noreferrer');
    },
  };
}
