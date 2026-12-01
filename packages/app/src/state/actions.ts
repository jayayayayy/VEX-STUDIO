import { PYTHON_FILE_TYPE, type Platform } from '@viq/platform';
import {
  DEFAULT_TEMPLATE_ID,
  ProjectError,
  TEMPLATES,
  addFile,
  bundleFileName,
  checkProjectName,
  copyName,
  createProject,
  deleteFile,
  duplicateProject,
  exportBundle,
  importBundle,
  importVexcode,
  isVexcodeFile,
  VEXCODE_PICK_EXTENSIONS,
  newProjectId,
  renameFile,
  renameProject,
  setPreviewSource,
  slugify,
  touch,
  updateFile,
  updateProjectSettings,
  type ProjectData,
} from '@viq/project-core';
import {
  BUILTIN_THEMES,
  applyTheme,
  isBuiltinThemeId,
  loadBuiltinTheme,
  parseTheme,
  resolveWithBuiltin,
  themeIdFromName,
  serializeTheme,
  uniqueThemeId,
  MAX_THEME_BYTES,
  type ThemeFile,
} from '@viq/themes';
import { flushActiveEditor } from '../editor/active';
import { mark, measure } from '../perf';
import { competeHash, competeRouteFromHash } from './compete-route';
import { initialContent, isFlowFile, previewSource, pythonFor } from '../program';
import {
  DEFAULT_SETTINGS,
  MAX_CUSTOM_THEMES,
  SETTINGS_KEY,
  applyPreferences,
  customThemesOf,
  effectiveThemeId,
  parseSettings,
  themeChoice,
  type Settings,
} from './settings';
import {
  initialState,
  useApp,
  type AppState,
  type DialogRequest,
  type DialogResult,
  type WorkspaceId,
  type HomeFilter,
} from './store';

let platform: Platform;
let draftTimer: ReturnType<typeof setTimeout> | undefined;
let toastId = 0;

export const DRAFT_DELAY_MS = 600;
const WORKSPACES: WorkspaceId[] = ['home', 'develop', 'compete', 'tools'];

const get = () => useApp.getState();
const set = useApp.setState;
const now = () => new Date().toISOString();

export function getPlatform(): Platform {
  return platform;
}

// ── Feedback ────────────────────────────────────────────────────────────────

export function toast(message: string, kind: 'info' | 'error' = 'info'): void {
  const id = ++toastId;
  set((s) => ({ toasts: [...s.toasts.slice(-3), { id, kind, message }] }));
  setTimeout(() => dismissToast(id), kind === 'error' ? 10_000 : 4_000);
}

/** How long exit animations run (ms). Zero when the person has asked for less motion. */
export const EXIT_MS = 200;
/** The project delete animation is a little longer, so it can be seen. */
export const DELETE_MS = 380;
export function exitDelay(ms = EXIT_MS): number {
  const root = document.documentElement;
  if (root.dataset.reducedMotion === 'true') return 0;
  if (
    root.dataset.reducedMotion !== 'false' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  )
    return 0;
  return ms;
}

export function dismissToast(id: number): void {
  if (!get().toasts.some((t) => t.id === id && !t.leaving)) return;
  const wait = exitDelay();
  if (wait === 0) {
    set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
    return;
  }
  set((s) => ({ toasts: s.toasts.map((t) => (t.id === id ? { ...t, leaving: true } : t)) }));
  setTimeout(() => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })), wait);
}

/** Shows any failure to the user. Expected errors show their own message; others a generic one. */
export function report(err: unknown): void {
  if (err instanceof ProjectError) {
    toast(err.message, 'error');
  } else {
    console.error(err);
    toast(`Something went wrong: ${err instanceof Error ? err.message : String(err)}`, 'error');
  }
}

/** Wraps an action so a failure becomes a visible message instead of a silent rejection. */
export function safely<A extends unknown[]>(fn: (...args: A) => unknown): (...args: A) => void {
  return (...args) => {
    try {
      const out = fn(...args);
      if (out instanceof Promise) out.catch(report);
    } catch (err) {
      report(err);
    }
  };
}

export function openDialog(req: Omit<DialogRequest, 'resolve'>): Promise<DialogResult | null> {
  get().dialog?.resolve(null);
  return new Promise((resolve) => {
    set({
      dialog: {
        ...req,
        resolve: (result) => {
          set({ dialog: null });
          resolve(result);
        },
      },
    });
  });
}

function messageOf(fn: () => unknown): string | null {
  try {
    fn();
    return null;
  } catch (err) {
    if (err instanceof ProjectError) return err.message;
    throw err;
  }
}

// ── Startup, settings, navigation ───────────────────────────────────────────

function workspaceFromHash(): WorkspaceId {
  const id = globalThis.location?.hash.replace(/^#\/?/, '').split('/')[0];
  return WORKSPACES.includes(id as WorkspaceId) ? (id as WorkspaceId) : 'home';
}

async function applyThemeById(id: string): Promise<void> {
  const started = performance.now();
  // An imported theme if the id is one, otherwise a built-in (unknown ids fall back to the default).
  const custom = isBuiltinThemeId(id)
    ? undefined
    : customThemesOf(get().settings).find((t) => t.id === id);
  const theme = await resolveWithBuiltin(custom ?? (await loadBuiltinTheme(id)));
  applyTheme(theme);
  set({ theme });
  measure('theme-switch', started);
  void applyGlass();
}

/** System choices under which surfaces stay solid. */
export const SOLID_QUERIES = ['(prefers-reduced-transparency: reduce)', '(prefers-contrast: more)'];

let glassRun = 0;

/**
 * Turns Liquid Glass on or off to match the setting, the theme in use and the
 * system's accessibility choices.
 */
export async function applyGlass(): Promise<void> {
  const { settings, theme } = get();
  if (!theme) return;
  const on =
    settings.liquidGlass &&
    theme.id !== 'high-contrast' &&
    !SOLID_QUERIES.some((q) => globalThis.matchMedia?.(q).matches);
  const root = document.documentElement;
  root.dataset.glass = on ? 'on' : 'off';
  // Solid again before the material goes, so nothing shows through in between.
  if (!on) delete root.dataset.glassWindow;
  const run = ++glassRun;
  // Where the window cannot show glass, it keeps its solid background.
  const through = await (platform.windowGlass?.(on, theme.appearance).catch(() => false) ?? false);
  if (run !== glassRun) return;
  if (on && through) root.dataset.glassWindow = 'true';
  else delete root.dataset.glassWindow;
}

/** Loads settings and applies the theme. Runs before the first render. */
export async function init(p: Platform): Promise<void> {
  platform = p;
  setPreviewSource(previewSource);
  clearTimeout(draftTimer);
  const stored = await p.settings.get(SETTINGS_KEY).catch(() => null);
  const settings = parseSettings(stored);
  const fresh = initialState();
  set(
    {
      ...fresh,
      settings,
      workspace: workspaceFromHash(),
      compete: { ...fresh.compete, route: competeRouteFromHash(globalThis.location?.hash ?? '') },
    },
    true,
  );
  applyPreferences(settings);
  await applyThemeById(effectiveThemeId(settings));
  mark('settings-applied');
}

/** Loads the project list and reopens the last project. Runs after the first render. */
export async function startup(): Promise<void> {
  await refreshProjects();
  mark('projects-listed');
  const id = get().settings.openProjectId;
  if (id) {
    if (get().projects.some((p) => p.id === id)) await openProject(id, { navigate: false });
    else updateSettings({ openProjectId: null });
  }
}

export function updateSettings(patch: Partial<Settings>): void {
  const prev = get().settings;
  const settings = parseSettings(JSON.stringify({ ...prev, ...patch }));
  set({ settings });
  applyPreferences(settings);
  if (settings.liquidGlass !== prev.liquidGlass) void applyGlass();
  // Re-apply when another theme is chosen, or when the imported theme in use was edited in place.
  const inUse = (st: Settings) =>
    JSON.stringify(customThemesOf(st).find((t) => t.id === effectiveThemeId(st)));
  if (effectiveThemeId(settings) !== effectiveThemeId(prev) || inUse(settings) !== inUse(prev)) {
    applyThemeById(effectiveThemeId(settings)).catch(report);
  }
  platform.settings.set(SETTINGS_KEY, JSON.stringify(settings)).catch(report);
}

const THEME_FILE_TYPE = { name: 'VEX IQ Studio theme', extensions: ['json'] };

/** Lets the user pick a theme file; it is validated before it is kept. */
export async function importTheme(): Promise<void> {
  const file = await platform.importFile(['json']);
  if (!file) return;
  const result = parseTheme(file.text);
  if (!result.ok) {
    toast(`That is not a usable theme: ${result.errors[0] ?? 'unknown problem'}`, 'error');
    return;
  }
  const { customThemes } = get().settings;
  if (customThemes.length >= MAX_CUSTOM_THEMES) {
    toast(`You can keep up to ${MAX_CUSTOM_THEMES} imported themes. Remove one first.`, 'error');
    return;
  }
  const taken = [
    ...BUILTIN_THEMES.map((t) => t.id),
    ...customThemesOf(get().settings).map((t) => t.id),
  ];
  const theme: ThemeFile = { ...result.theme, id: uniqueThemeId(result.theme.id, taken) };
  updateSettings({ customThemes: [...customThemes, theme], ...themeChoice(theme.id) });
  toast(`Imported "${theme.name}" and switched to it.`);
}

/** Saves a theme (built-in or imported) as a file others can import. */
export async function exportTheme(id: string): Promise<void> {
  const custom = customThemesOf(get().settings).find((t) => t.id === id);
  const theme: ThemeFile = custom ?? (await loadBuiltinTheme(id));
  if (new TextEncoder().encode(serializeTheme(theme)).length > MAX_THEME_BYTES) return;
  const saved = await platform.exportFile(
    `${theme.id}.json`,
    serializeTheme(theme),
    THEME_FILE_TYPE,
  );
  if (saved) toast(`Saved "${theme.name}".`);
}

let previewSeq = 0;

/** Shows a theme everywhere without saving it: the theme editor's live preview. */
export async function previewTheme(theme: ThemeFile): Promise<void> {
  const seq = ++previewSeq;
  const resolved = await resolveWithBuiltin(theme);
  if (seq !== previewSeq) return; // a newer edit arrived while this one loaded
  applyTheme(resolved);
  set({ theme: resolved });
  void applyGlass();
}

/** Goes back to the saved theme after a preview. */
export function endThemePreview(): void {
  previewSeq++;
  applyThemeById(effectiveThemeId(get().settings)).catch(report);
}

/**
 * Keeps a theme made in the editor. `replace` updates an imported theme in
 * place; `new` adds a copy under an id made from its name. Returns a message
 * if it could not be kept.
 */
export function saveEditedTheme(theme: ThemeFile, mode: 'replace' | 'new'): string | null {
  const checked = parseTheme(theme);
  if (!checked.ok) return checked.errors[0] ?? 'This theme is not valid.';
  const custom = customThemesOf(get().settings);
  if (mode === 'replace' && custom.some((t) => t.id === theme.id)) {
    updateSettings({
      customThemes: custom.map((t) => (t.id === theme.id ? checked.theme : t)),
      ...themeChoice(theme.id),
    });
    return null;
  }
  if (custom.length >= MAX_CUSTOM_THEMES) {
    return `You can keep up to ${MAX_CUSTOM_THEMES} custom themes. Remove one first.`;
  }
  const taken = [...BUILTIN_THEMES.map((t) => t.id), ...custom.map((t) => t.id)];
  const id = uniqueThemeId(themeIdFromName(theme.name), taken);
  updateSettings({ customThemes: [...custom, { ...checked.theme, id }], ...themeChoice(id) });
  return null;
}

/** Removes an imported theme; if it was in use, falls back to the default. */
export function removeCustomTheme(id: string): void {
  const s = get().settings;
  updateSettings({
    customThemes: s.customThemes.filter((t) => (t as ThemeFile).id !== id),
    ...(s.themeId === id ? { themeId: DEFAULT_SETTINGS.themeId } : {}),
  });
}

export function navigate(workspace: WorkspaceId): void {
  set({ workspace });
  closeNarrowSidebar();
  if (typeof location === 'undefined') return;
  // Compete keeps its page in the address, so returning to it restores the page.
  const hash = workspace === 'compete' ? competeHash(get().compete.route) : `#/${workspace}`;
  if (location.hash !== hash) history.replaceState(null, '', hash);
}

/** Follows the address after Back/Forward or a typed link. */
export function syncFromHash(): void {
  const workspace = workspaceFromHash();
  if (workspace !== 'compete') return set({ workspace });
  const c = get().compete;
  const route = competeRouteFromHash(location.hash);
  if (JSON.stringify(route) === JSON.stringify(c.route)) return set({ workspace });
  const prev = c.back.at(-1);
  const back =
    prev && JSON.stringify(prev) === JSON.stringify(route)
      ? c.back.slice(0, -1)
      : [...c.back, c.route].slice(-30);
  set({ workspace, compete: { ...c, route, back } });
}

export function setHomeFilter(homeFilter: HomeFilter): void {
  set({ homeFilter });
  navigate('home');
}

/** The Compete start page (search and pinned teams). */
export function showCompeteStart(): void {
  const c = get().compete;
  if (c.route.view !== 'start') {
    set({ compete: { ...c, route: { view: 'start' }, back: [...c.back, c.route].slice(-30) } });
    if (typeof location !== 'undefined') history.pushState(null, '', '#/compete');
  }
  navigate('compete');
}

export const NARROW_QUERY = '(max-width: 860px)';
export const isNarrow = () => globalThis.matchMedia?.(NARROW_QUERY).matches ?? false;

export function toggleSidebar(): void {
  if (isNarrow()) set({ narrowSidebarOpen: !get().narrowSidebarOpen });
  else updateSettings({ sidebarCollapsed: !get().settings.sidebarCollapsed });
}

/** On narrow windows, picking a destination closes the floating sidebar. */
function closeNarrowSidebar(): void {
  if (get().narrowSidebarOpen) set({ narrowSidebarOpen: false });
}

export function setPaletteOpen(open: boolean): void {
  set({ paletteOpen: open });
}

export function openDocs(url: string): void {
  platform.openExternal(url).catch(report);
}

// ── Project list ────────────────────────────────────────────────────────────

export async function refreshProjects(): Promise<void> {
  const projects = await platform.projects.list();
  set({ projects, projectsLoaded: true });
}

/** Most recently opened first, then most recently changed. */
export function sortByRecent<T extends { id: string; updatedAt: string }>(
  projects: readonly T[],
  lastOpened: Record<string, string>,
): T[] {
  const key = (p: T) => {
    const opened = lastOpened[p.id] ?? '';
    return opened > p.updatedAt ? opened : p.updatedAt;
  };
  return [...projects].sort((a, b) => key(b).localeCompare(key(a)));
}

function forgetProject(id: string): void {
  const s = get().settings;
  const { [id]: _gone, ...lastOpened } = s.lastOpened;
  updateSettings({
    favorites: s.favorites.filter((f) => f !== id),
    lastOpened,
    openProjectId: s.openProjectId === id ? null : s.openProjectId,
  });
}

export function toggleFavorite(id: string): void {
  const favs = get().settings.favorites;
  updateSettings({ favorites: favs.includes(id) ? favs.filter((f) => f !== id) : [...favs, id] });
}

/** A free project name based on the template, e.g. "Drivetrain basics 2". */
function suggestName(templateId: string): string {
  const base =
    templateId === DEFAULT_TEMPLATE_ID
      ? 'My Robot'
      : (TEMPLATES.find((t) => t.id === templateId)?.name ?? 'My Robot');
  const taken = new Set(get().projects.map((p) => p.name.toLowerCase()));
  if (!taken.has(base.toLowerCase())) return base;
  for (let n = 2; ; n++) if (!taken.has(`${base} ${n}`.toLowerCase())) return `${base} ${n}`;
}

export async function newProject(templateId: string = DEFAULT_TEMPLATE_ID): Promise<void> {
  const res = await openDialog({
    title: 'New project',
    fields: [
      { name: 'name', label: 'Project name', type: 'text', initial: suggestName(templateId) },
      {
        name: 'template',
        label: 'Template',
        type: 'select',
        initial: templateId,
        options: TEMPLATES.map((t) => ({ value: t.id, label: `${t.name} — ${t.description}` })),
      },
    ],
    buttons: [
      { id: 'create', label: 'Create project', kind: 'primary' },
      { id: 'cancel', label: 'Cancel' },
    ],
    validate: (v, b) => (b === 'create' ? messageOf(() => checkProjectName(v.name ?? '')) : null),
  });
  if (res?.button !== 'create') return;
  if (!(await confirmLeaveProject())) return;
  const data = createProject({
    id: newProjectId(),
    now: now(),
    name: res.values.name ?? '',
    templateId: res.values.template ?? DEFAULT_TEMPLATE_ID,
  });
  await platform.projects.save(data);
  await refreshProjects();
  await openProject(data.manifest.id);
}

export async function renameProjectById(id: string): Promise<void> {
  const current = get().projects.find((p) => p.id === id);
  if (!current) return;
  const res = await openDialog({
    title: 'Rename project',
    fields: [{ name: 'name', label: 'Project name', type: 'text', initial: current.name }],
    buttons: [
      { id: 'ok', label: 'Rename', kind: 'primary' },
      { id: 'cancel', label: 'Cancel' },
    ],
    validate: (v, b) => (b === 'ok' ? messageOf(() => checkProjectName(v.name ?? '')) : null),
  });
  if (res?.button !== 'ok') return;
  const name = res.values.name ?? '';
  const stored = await platform.projects.load(id);
  await platform.projects.save(touch(renameProject(stored, name), now()));
  const open = get().project;
  if (open?.manifest.id === id) set({ project: renameProject(open, name) });
  await refreshProjects();
}

export async function duplicateProjectById(id: string): Promise<void> {
  const stored = await platform.projects.load(id);
  const copy = duplicateProject(stored, {
    id: newProjectId(),
    now: now(),
    name: copyName(
      stored.manifest.name,
      get().projects.map((p) => p.name),
    ),
  });
  await platform.projects.save(copy);
  await refreshProjects();
  toast(`Created "${copy.manifest.name}".`);
}

export async function deleteProjectById(id: string): Promise<void> {
  const current = get().projects.find((p) => p.id === id);
  if (!current) return;
  const res = await openDialog({
    title: 'Delete project?',
    message: `"${current.name}" and all of its files will be permanently deleted. This cannot be undone.`,
    buttons: [
      { id: 'cancel', label: 'Cancel' },
      { id: 'delete', label: 'Delete project', kind: 'danger' },
    ],
  });
  if (res?.button !== 'delete') return;
  // Let the tile shrink away before it goes; the tiles after it then slide into the gap.
  const wait = exitDelay(DELETE_MS);
  if (wait > 0) {
    set((s) => ({ leavingProjects: [...s.leavingProjects, id] }));
    await new Promise((r) => setTimeout(r, wait));
  }
  if (get().project?.manifest.id === id) {
    clearTimeout(draftTimer);
    set({ project: null, activeFile: null, openFiles: [], dirty: false });
  }
  await platform.projects.delete(id);
  forgetProject(id);
  await refreshProjects();
  set((s) => ({ leavingProjects: s.leavingProjects.filter((x) => x !== id) }));
  toast(`Deleted "${current.name}".`);
}

export async function exportProjectById(id: string): Promise<void> {
  const open = get().project;
  const data = open?.manifest.id === id ? open : await platform.projects.load(id);
  const saved = await platform.exportFile(bundleFileName(data), exportBundle(data));
  if (saved) toast(`Exported "${data.manifest.name}".`);
}

export async function importProject(): Promise<void> {
  const file = await platform.importFile(['viqproj', 'json', ...VEXCODE_PICK_EXTENSIONS]);
  if (!file) return;
  const stamp = { id: newProjectId(), now: now() };
  // A VEXcode IQ file is read as one; anything else must be a VEX IQ Studio bundle.
  const data = isVexcodeFile(file.name)
    ? importVexcode(file.text, file.name, stamp)
    : importBundle(file.text, stamp);
  await platform.projects.save(data);
  await refreshProjects();
  toast(`Imported "${data.manifest.name}".`);
}

// ── Open project ────────────────────────────────────────────────────────────

/** Asks what to do with unsaved changes. Resolves false if the user cancels. */
export async function confirmLeaveProject(): Promise<boolean> {
  const { project, dirty } = get();
  if (!project || !dirty) return true;
  const res = await openDialog({
    title: 'Save changes?',
    message: `"${project.manifest.name}" has unsaved changes.`,
    buttons: [
      { id: 'save', label: 'Save', kind: 'primary' },
      { id: 'discard', label: "Don't save" },
      { id: 'cancel', label: 'Cancel' },
    ],
  });
  if (res?.button === 'save') {
    await saveProject();
    return !get().dirty;
  }
  if (res?.button === 'discard') {
    clearTimeout(draftTimer);
    await platform.projects.clearDraft(project.manifest.id);
    set({ dirty: false });
    return true;
  }
  return false;
}

export async function openProject(id: string, opts: { navigate?: boolean } = {}): Promise<void> {
  const go = () => opts.navigate !== false && navigate('develop');
  if (get().project?.manifest.id === id) return void go();
  if (!(await confirmLeaveProject())) return;
  const started = performance.now();
  // Start fetching the code editor now; it is the largest part of the app.
  void import('../editor/CodeEditor').catch(() => undefined);
  let data = await platform.projects.load(id);
  let dirty = false;
  const draft = await platform.projects.loadDraft(id).catch(() => null);
  if (draft) {
    const res = await openDialog({
      title: 'Restore unsaved changes?',
      message: `"${data.manifest.name}" was closed before its latest changes were saved.`,
      buttons: [
        { id: 'restore', label: 'Restore changes', kind: 'primary' },
        { id: 'discard', label: 'Discard changes' },
      ],
    });
    if (!res) return;
    if (res.button === 'restore') {
      data = draft;
      dirty = true;
    } else {
      await platform.projects.clearDraft(id);
    }
  }
  clearTimeout(draftTimer);
  const entry = data.manifest.settings.entryFile;
  set({ project: data, activeFile: entry, openFiles: [entry], dirty });
  measure('project-open', started);
  updateSettings({ openProjectId: id, lastOpened: { ...get().settings.lastOpened, [id]: now() } });
  go();
}

/** The program VEXcode needs: the entry file of the open project. */
function entryProgram(): { name: string; text: string } | null {
  flushActiveEditor();
  const project = get().project;
  if (!project) return null;
  const entry = project.manifest.settings.entryFile;
  const res = pythonFor(entry, project.contents[entry] ?? '');
  if (!res.ok) {
    toast(res.error, 'error');
    return null;
  }
  const errors = res.problems.filter((p) => p.severity === 'error').length;
  if (errors)
    toast(
      `The ${isFlowFile(entry) ? 'flow has' : 'blocks have'} ${errors} problem${errors === 1 ? '' : 's'} to fix before this program will run.`,
      'error',
    );
  return { name: `${slugify(project.manifest.name)}.py`, text: res.python };
}

export async function copyProgram(): Promise<void> {
  const program = entryProgram();
  if (!program) return;
  await platform.copyText(program.text);
  toast('Program copied. Paste it into a VEXcode IQ Python project.');
}

export async function exportPython(): Promise<void> {
  const program = entryProgram();
  if (!program) return;
  if (await platform.exportFile(program.name, program.text, PYTHON_FILE_TYPE))
    toast(`Saved ${program.name}.`);
}

export async function showRunGuide(): Promise<void> {
  const res = await openDialog({
    title: 'Run this program on your robot',
    message: [
      'VEX IQ Studio does not connect to the Brain. Use VEXcode IQ to download the program:',
      '1. Choose Copy Program.',
      '2. Open VEXcode IQ and start a new Python project.',
      '3. Select all of the code in VEXcode, then paste.',
      '4. Connect the Brain and choose Download, then Run.',
      'Programs made from these templates create their own devices with Motor(), Inertial() and so on, so you do not need to add devices in VEXcode\u2019s Devices window.',
    ].join('\n'),
    buttons: [
      { id: 'copy', label: 'Copy Program', kind: 'primary' },
      { id: 'close', label: 'Close' },
    ],
  });
  if (res?.button === 'copy') await copyProgram();
}

export async function closeProject(): Promise<void> {
  if (!(await confirmLeaveProject())) return;
  clearTimeout(draftTimer);
  set({ project: null, activeFile: null, openFiles: [], dirty: false });
  updateSettings({ openProjectId: null });
  navigate('home');
}

export async function saveProject(): Promise<void> {
  flushActiveEditor();
  const before = get().project;
  if (!before || get().saving) return;
  clearTimeout(draftTimer);
  const data = touch(before, now());
  set({ saving: true });
  try {
    await platform.projects.save(data);
    await platform.projects.clearDraft(data.manifest.id);
    // If the user kept typing while the save ran, their newer text stays and stays dirty.
    if (get().project === before) set({ project: data, dirty: false });
    else scheduleDraft();
    await refreshProjects();
  } finally {
    set({ saving: false });
  }
}

export async function flushDraft(): Promise<void> {
  clearTimeout(draftTimer);
  const { project, dirty } = get();
  if (project && dirty) await platform.projects.saveDraft(project);
}

function scheduleDraft(): void {
  clearTimeout(draftTimer);
  draftTimer = setTimeout(() => flushDraft().catch(report), DRAFT_DELAY_MS);
}

function change(
  fn: (p: ProjectData) => ProjectData,
  extra: Partial<Pick<AppState, 'activeFile' | 'openFiles'>> = {},
): void {
  const project = get().project;
  if (!project) return;
  const next = fn(project);
  if (next === project) return;
  set({ project: next, dirty: true, ...extra });
  scheduleDraft();
}

/** Opens a file in a tab (adding the tab if needed) and shows it. */
export function selectFile(path: string): void {
  closeNarrowSidebar();
  const { openFiles } = get();
  set({ activeFile: path, openFiles: openFiles.includes(path) ? openFiles : [...openFiles, path] });
}

/** The tab to show after `path` closes: the one to its left, else the one to its right. */
function neighbourTab(openFiles: string[], path: string): string | null {
  const i = openFiles.indexOf(path);
  const rest = openFiles.filter((f) => f !== path);
  return rest[Math.max(0, i - 1)] ?? null;
}

export function closeFile(path: string): void {
  const { openFiles, activeFile } = get();
  if (!openFiles.includes(path)) return;
  set({
    openFiles: openFiles.filter((f) => f !== path),
    activeFile: activeFile === path ? neighbourTab(openFiles, path) : activeFile,
  });
}

export function closeOtherFiles(path: string): void {
  if (!get().openFiles.includes(path)) return;
  set({ openFiles: [path], activeFile: path });
}

export function closeAllFiles(): void {
  set({ openFiles: [], activeFile: null });
}

/** Copies a file next to itself as "name copy.ext", "name copy 2.ext", … and opens it. */
export function duplicateFileInProject(path: string): void {
  const project = get().project;
  if (!project) return;
  const dot = path.lastIndexOf('.');
  const stem = dot > path.lastIndexOf('/') ? path.slice(0, dot) : path;
  const ext = dot > path.lastIndexOf('/') ? path.slice(dot) : '';
  const taken = new Set(project.manifest.files.map((f) => f.path.toLowerCase()));
  let to = `${stem}_copy${ext}`;
  for (let n = 2; taken.has(to.toLowerCase()); n++) to = `${stem}_copy${n}${ext}`;
  const problem = messageOf(() => addFile(project, to, project.contents[path] ?? ''));
  if (problem) return toast(problem, 'error');
  change((p) => addFile(p, to, p.contents[path] ?? ''), {
    activeFile: to,
    openFiles: [...get().openFiles, to],
  });
}

/** Makes `path` the program that Copy Program and Export use. */
export function setEntryFile(path: string): void {
  const project = get().project;
  if (!project || project.manifest.settings.entryFile === path) return;
  change((p) => updateProjectSettings(p, { entryFile: path }));
  toast(`${path} is now the entry file.`);
}

/** Copies a file's path for pasting elsewhere. */
export async function copyFilePath(path: string): Promise<void> {
  await platform.copyText(path);
  toast('Path copied.');
}

export function openContextMenu(
  x: number,
  y: number,
  label: string,
  items: NonNullable<AppState['contextMenu']>['items'],
): void {
  set({ contextMenu: { x, y, label, items } });
}

export function closeContextMenu(): void {
  if (get().contextMenu) set({ contextMenu: null });
}

export function toggleBlocksPanel(): void {
  set({ blocksPanelOpen: !get().blocksPanelOpen });
}

export function closeActiveFile(): void {
  const active = get().activeFile;
  if (active) closeFile(active);
}

export function editFile(path: string, content: string): void {
  change((p) => updateFile(p, path, content));
}

const PATH_HINT =
  'For example src/helpers.py or src/arm.blocks. Allowed types: .py, .blocks, .flow, .txt, .md';

export async function addFileToProject(): Promise<void> {
  const project = get().project;
  if (!project) return;
  const res = await openDialog({
    title: 'New file',
    fields: [{ name: 'path', label: 'File path', type: 'text', initial: 'src/', hint: PATH_HINT }],
    buttons: [
      { id: 'ok', label: 'Create file', kind: 'primary' },
      { id: 'cancel', label: 'Cancel' },
    ],
    validate: (v, b) =>
      b === 'ok' ? messageOf(() => addFile(get().project!, v.path ?? '')) : null,
  });
  if (res?.button !== 'ok') return;
  const path = res.values.path ?? '';
  change((p) => addFile(p, path, initialContent(path)), {
    activeFile: path,
    openFiles: [...get().openFiles, path],
  });
}

export async function renameFileInProject(path: string): Promise<void> {
  if (!get().project) return;
  const res = await openDialog({
    title: 'Rename file',
    fields: [{ name: 'path', label: 'File path', type: 'text', initial: path, hint: PATH_HINT }],
    buttons: [
      { id: 'ok', label: 'Rename', kind: 'primary' },
      { id: 'cancel', label: 'Cancel' },
    ],
    validate: (v, b) =>
      b === 'ok' ? messageOf(() => renameFile(get().project!, path, v.path ?? '')) : null,
  });
  if (res?.button !== 'ok') return;
  const to = res.values.path ?? '';
  const { activeFile, openFiles } = get();
  change((p) => renameFile(p, path, to), {
    activeFile: activeFile === path ? to : activeFile,
    openFiles: openFiles.map((f) => (f === path ? to : f)),
  });
}

export async function deleteFileFromProject(path: string): Promise<void> {
  const project = get().project;
  if (!project) return;
  const problem = messageOf(() => deleteFile(project, path));
  if (problem) return toast(problem, 'error');
  const res = await openDialog({
    title: 'Delete file?',
    message: `"${path}" will be removed from the project when you save.`,
    buttons: [
      { id: 'cancel', label: 'Cancel' },
      { id: 'delete', label: 'Delete file', kind: 'danger' },
    ],
  });
  if (res?.button !== 'delete') return;
  const { activeFile, openFiles } = get();
  const remaining = openFiles.filter((f) => f !== path);
  const next =
    activeFile === path
      ? (neighbourTab(openFiles, path) ?? project.manifest.settings.entryFile)
      : activeFile;
  change((p) => deleteFile(p, path), {
    activeFile: next,
    openFiles: next && !remaining.includes(next) ? [...remaining, next] : remaining,
  });
}

export async function editProjectSettings(): Promise<void> {
  const project = get().project;
  if (!project) return;
  const { settings, files } = project.manifest;
  const res = await openDialog({
    title: 'Project settings',
    fields: [
      {
        name: 'indentSize',
        label: 'Indent size',
        type: 'select',
        initial: String(settings.indentSize),
        options: [
          { value: '2', label: '2 spaces' },
          { value: '4', label: '4 spaces' },
        ],
      },
      {
        name: 'entryFile',
        label: 'Entry file',
        type: 'select',
        initial: settings.entryFile,
        options: files
          .filter((f) => f.kind !== 'text')
          .map((f) => ({ value: f.path, label: f.path })),
        hint: 'The main program file. It cannot be deleted.',
      },
    ],
    buttons: [
      { id: 'ok', label: 'Apply', kind: 'primary' },
      { id: 'cancel', label: 'Cancel' },
    ],
  });
  if (res?.button !== 'ok') return;
  const indentSize = res.values.indentSize === '2' ? 2 : 4;
  const entryFile = res.values.entryFile ?? settings.entryFile;
  if (indentSize === settings.indentSize && entryFile === settings.entryFile) return;
  change((p) => updateProjectSettings(p, { indentSize, entryFile }));
}
