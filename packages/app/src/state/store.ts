import { create } from 'zustand';
import type { ProjectData, ProjectSummary } from '@viq/project-core';
import type { ResolvedTheme } from '@viq/themes';
import type { IconName } from '../shell/Icon';
import { DEFAULT_SETTINGS, type Settings } from './settings';

export type WorkspaceId = 'home' | 'develop' | 'compete' | 'tools';

/** What Compete is showing. */
export type CompeteRoute =
  | { view: 'start' }
  | { view: 'team'; number: string; tab?: string }
  | { view: 'event'; id: number; tab?: string }
  | { view: 'events' }
  | { view: 'teams' }
  | { view: 'org'; name: string }
  | { view: 'skills' }
  | { view: 'rules' }
  | { view: 'calculator' }
  | { view: 'timer' }
  | { view: 'compare'; teams: string[] };
export type HomeFilter = 'all' | 'favorites';

export interface DialogField {
  name: string;
  label: string;
  type: 'text' | 'select';
  initial: string;
  options?: { value: string; label: string }[];
  hint?: string;
}

export interface DialogButton {
  id: string;
  label: string;
  kind?: 'primary' | 'danger';
}

export interface DialogResult {
  button: string;
  values: Record<string, string>;
}

export interface DialogRequest {
  title: string;
  message?: string;
  fields?: DialogField[];
  /** The first primary or danger button is triggered by Enter. */
  buttons: DialogButton[];
  /** Return an error message to keep the dialog open. */
  validate?: (values: Record<string, string>, button: string) => string | null;
  resolve: (result: DialogResult | null) => void;
}

export interface MenuItem {
  id: string;
  label: string;
  icon?: IconName;
  /** Shortcut shown at the right, e.g. "mod+s". Display only. */
  shortcut?: string;
  disabled?: boolean;
  /** Shows a check mark, for on/off settings. */
  checked?: boolean;
  danger?: boolean;
  /** Draws a separator above this item. */
  separated?: boolean;
  run: () => unknown;
}

export interface Toast {
  id: number;
  kind: 'info' | 'error';
  message: string;
  /** Fading out; removed once the exit animation is done. */
  leaving?: boolean;
}

export interface AppState {
  workspace: WorkspaceId;
  settings: Settings;
  projects: ProjectSummary[];
  projectsLoaded: boolean;
  /** The open project's working copy, including unsaved edits. */
  project: ProjectData | null;
  activeFile: string | null;
  /** Files shown as editor tabs, in tab order. */
  openFiles: string[];
  homeFilter: HomeFilter;
  /** On narrow windows the sidebar floats over content and starts closed; this is not saved. */
  narrowSidebarOpen: boolean;
  /** The applied theme with every token resolved, for consumers that cannot read CSS variables. */
  theme: ResolvedTheme | null;
  dirty: boolean;
  saving: boolean;
  dialog: DialogRequest | null;
  /** Projects being deleted, so their tiles can animate out before they go. */
  leavingProjects: string[];
  toasts: Toast[];
  paletteOpen: boolean;
  /** Which editor is showing a file, so menus can offer its commands. */
  editorKind: 'code' | 'blocks' | 'flow' | null;
  /** A right-click menu, positioned at the pointer. */
  contextMenu: {
    x: number;
    y: number;
    label: string;
    items: MenuItem[];
  } | null;
  /** Compete's current page and the pages before it, for Back. */
  compete: { route: CompeteRoute; back: CompeteRoute[]; season: number | null };
  /** Whether the blocks details panel (Python, Devices, Problems) is shown. */
  blocksPanelOpen: boolean;
}

export function initialState(): AppState {
  return {
    workspace: 'home',
    settings: DEFAULT_SETTINGS,
    projects: [],
    projectsLoaded: false,
    project: null,
    activeFile: null,
    openFiles: [],
    homeFilter: 'all',
    narrowSidebarOpen: false,
    theme: null,
    dirty: false,
    saving: false,
    dialog: null,
    toasts: [],
    paletteOpen: false,
    editorKind: null,
    leavingProjects: [],
    contextMenu: null,
    compete: { route: { view: 'start' }, back: [], season: null },
    blocksPanelOpen: true,
  };
}

/** State is plain data. All behaviour lives in `actions.ts`. */
export const useApp = create<AppState>()(initialState);
