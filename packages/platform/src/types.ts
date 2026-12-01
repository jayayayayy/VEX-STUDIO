import type { ProjectData, ProjectSummary } from '@viq/project-core';

/**
 * Where projects live. Implementations must make `save` all-or-nothing: after
 * a crash the stored project is either the old version or the new one.
 */
export interface ProjectStore {
  list(): Promise<ProjectSummary[]>;
  /** Loads and validates a project. Throws ProjectError when missing or damaged. */
  load(id: string): Promise<ProjectData>;
  save(data: ProjectData): Promise<void>;
  delete(id: string): Promise<void>;
  /** Unsaved working copy, kept so edits survive a crash or accidental close. */
  saveDraft(data: ProjectData): Promise<void>;
  loadDraft(id: string): Promise<ProjectData | null>;
  clearDraft(id: string): Promise<void>;
}

export interface KeyValueStore {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  remove(key: string): Promise<void>;
}

export interface FileType {
  name: string;
  extensions: string[];
}

export const PROJECT_FILE_TYPE: FileType = {
  name: 'VEX IQ Studio project',
  extensions: ['viqproj'],
};
export const PYTHON_FILE_TYPE: FileType = { name: 'Python', extensions: ['py'] };
export const CSV_FILE_TYPE: FileType = { name: 'CSV spreadsheet', extensions: ['csv'] };

export interface PickedFile {
  name: string;
  text: string;
}

/** Everything the shared app needs from its host. The app never touches host APIs directly. */
export interface Platform {
  kind: 'web' | 'desktop';
  projects: ProjectStore;
  settings: KeyValueStore;
  /** Shown to the user so they know where their projects are kept. */
  storageDescription: string;
  /** Lets the user save text to a file of their choice. Resolves false if cancelled. */
  exportFile(suggestedName: string, text: string, type?: FileType): Promise<boolean>;
  /** Puts text on the system clipboard. */
  copyText(text: string): Promise<void>;
  /** Lets the user pick one file to read. Resolves null if cancelled. */
  importFile(extensions: string[]): Promise<PickedFile | null>;
  openExternal(url: string): Promise<void>;
  /**
   * Desktop only: puts the system's glass material behind the window, or takes
   * it away, and matches the window to light or dark. Resolves true when the
   * window can now show what is behind it.
   */
  windowGlass?(on: boolean, appearance: 'light' | 'dark'): Promise<boolean>;
}

/** Only https links to known documentation hosts may be opened from the app. */
export const EXTERNAL_HOSTS = [
  'api.vex.com',
  'www.vexrobotics.com',
  'kb.vex.com',
  'events.vex.com',
  // VEX's short links to the current Game Manual.
  'link.vex.com',
];

export function isAllowedExternalUrl(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && EXTERNAL_HOSTS.includes(u.hostname);
  } catch {
    return false;
  }
}
