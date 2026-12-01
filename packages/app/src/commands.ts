import { VEX_DOCS_URL } from '@viq/project-core';
import { availableThemes } from '@viq/themes';
import {
  addFileToProject,
  closeActiveFile,
  closeAllFiles,
  closeProject,
  duplicateFileInProject,
  exportProjectById,
  renameFileInProject,
  renameProjectById,
  setEntryFile,
  toggleBlocksPanel,
  copyProgram,
  exportPython,
  showRunGuide,
  editProjectSettings,
  importProject,
  navigate,
  newProject,
  openDocs,
  saveProject,
  setPaletteOpen,
  toggleSidebar,
  updateSettings,
} from './state/actions';
import { useApp, type AppState } from './state/store';
import { themeChoice } from './state/settings';
import { competeHash } from './state/compete-route';
import { editorSupports, runEditorCommand, type EditorCommand } from './editor/active';

export const isMac = () => /mac|iphone|ipad/i.test(globalThis.navigator?.platform ?? '');

export interface Command {
  id: string;
  title: string;
  /** e.g. "mod+s", "alt+n". "mod" is Cmd on macOS and Ctrl elsewhere. */
  shortcut?: string;
  /** A key the editor itself handles, shown in menus only (not bound globally). */
  keys?: string;
  enabled?: (s: AppState) => boolean;
  run: () => unknown;
}

const hasProject = (s: AppState) => s.project !== null;
const hasFile = (s: AppState) => s.activeFile !== null;
const can = (cmd: EditorCommand) => (s: AppState) => s.editorKind !== null && editorSupports(cmd);
const editCmd = (id: string, title: string, cmd: EditorCommand, keys?: string): Command => ({
  id,
  title,
  ...(keys ? { keys } : {}),
  enabled: can(cmd),
  run: () => runEditorCommand(cmd),
});

/** Opens one of Compete's practice tools; the address is what Compete reads. */
function openPractice(view: 'calculator' | 'timer') {
  navigate('compete');
  const c = useApp.getState().compete;
  if (c.route.view === view) return;
  useApp.setState({ compete: { ...c, route: { view }, back: [...c.back, c.route].slice(-30) } });
  history.pushState(null, '', competeHash({ view }));
}

/** Every action in the app is registered here once, so it is reachable from the palette and keyboard. */
export const COMMANDS: readonly Command[] = [
  {
    id: 'palette',
    title: 'Show all commands',
    shortcut: 'mod+k',
    run: () => setPaletteOpen(!useApp.getState().paletteOpen),
  },
  { id: 'go.home', title: 'Go to Home', shortcut: 'alt+1', run: () => navigate('home') },
  { id: 'go.develop', title: 'Go to Develop', shortcut: 'alt+2', run: () => navigate('develop') },
  { id: 'go.compete', title: 'Go to Compete', shortcut: 'alt+3', run: () => navigate('compete') },
  { id: 'go.calculator', title: 'Open Score Calculator', run: () => openPractice('calculator') },
  { id: 'go.timer', title: 'Open Practice Timer', run: () => openPractice('timer') },
  { id: 'go.tools', title: 'Go to Settings', shortcut: 'mod+,', run: () => navigate('tools') },
  { id: 'project.new', title: 'New project…', shortcut: 'alt+n', run: () => newProject() },
  { id: 'project.import', title: 'Import project…', run: importProject },
  {
    id: 'project.save',
    title: 'Save project',
    shortcut: 'mod+s',
    enabled: hasProject,
    run: saveProject,
  },
  {
    id: 'project.settings',
    title: 'Project settings…',
    enabled: hasProject,
    run: editProjectSettings,
  },
  { id: 'project.close', title: 'Close project', enabled: hasProject, run: closeProject },
  { id: 'file.new', title: 'New file…', enabled: hasProject, run: addFileToProject },
  {
    id: 'file.close',
    title: 'Close file',
    shortcut: 'alt+w',
    enabled: hasFile,
    run: closeActiveFile,
  },
  { id: 'file.closeAll', title: 'Close all files', enabled: hasFile, run: closeAllFiles },
  {
    id: 'file.rename',
    title: 'Rename file…',
    enabled: hasFile,
    run: () => renameFileInProject(useApp.getState().activeFile!),
  },
  {
    id: 'file.duplicate',
    title: 'Duplicate file',
    enabled: hasFile,
    run: () => duplicateFileInProject(useApp.getState().activeFile!),
  },
  {
    id: 'file.entry',
    title: 'Set as entry file',
    enabled: (s) =>
      s.activeFile !== null &&
      s.activeFile !== s.project?.manifest.settings.entryFile &&
      !/\.(txt|md)$/.test(s.activeFile),
    run: () => setEntryFile(useApp.getState().activeFile!),
  },
  {
    id: 'project.rename',
    title: 'Rename project…',
    enabled: hasProject,
    run: () => renameProjectById(useApp.getState().project!.manifest.id),
  },
  {
    id: 'project.export',
    title: 'Export project…',
    enabled: hasProject,
    run: () => exportProjectById(useApp.getState().project!.manifest.id),
  },
  editCmd('edit.undo', 'Undo', 'undo', 'mod+z'),
  editCmd('edit.redo', 'Redo', 'redo', 'mod+shift+z'),
  editCmd('edit.find', 'Find', 'find', 'mod+f'),
  editCmd('edit.replace', 'Replace', 'replace', isMac() ? 'mod+alt+f' : 'mod+h'),
  editCmd('edit.comment', 'Toggle line comment', 'comment', 'mod+/'),
  editCmd('edit.selectAll', 'Select all', 'selectAll', 'mod+a'),
  editCmd('blocks.tidy', 'Tidy up blocks', 'cleanUp'),
  editCmd('blocks.fit', 'Fit blocks on screen', 'zoomFit'),
  editCmd('blocks.zoomIn', 'Zoom in on blocks', 'zoomIn'),
  editCmd('blocks.zoomOut', 'Zoom out on blocks', 'zoomOut'),
  {
    id: 'blocks.panel',
    title: 'Toggle blocks details panel',
    enabled: (s) => s.editorKind === 'blocks' || s.editorKind === 'flow',
    run: toggleBlocksPanel,
  },
  editCmd('program.nextProblem', 'Go to next problem', 'nextProblem', 'f8'),
  {
    id: 'program.copy',
    title: 'Copy program for VEXcode',
    shortcut: 'mod+shift+c',
    enabled: hasProject,
    run: copyProgram,
  },
  { id: 'program.export', title: 'Export program as .py…', enabled: hasProject, run: exportPython },
  { id: 'program.run', title: 'How to run on a robot…', enabled: hasProject, run: showRunGuide },
  { id: 'view.sidebar', title: 'Toggle sidebar', shortcut: 'mod+b', run: toggleSidebar },
  {
    id: 'view.minimap',
    title: 'Toggle minimap',
    run: () => updateSettings({ minimap: !useApp.getState().settings.minimap }),
  },
  {
    id: 'view.wordWrap',
    title: 'Toggle word wrap',
    run: () => updateSettings({ wordWrap: !useApp.getState().settings.wordWrap }),
  },
  ...availableThemes().map((t) => ({
    id: `theme.${t.id}`,
    title: `Theme: ${t.name}`,
    run: () => updateSettings(themeChoice(t.id)),
  })),
  { id: 'docs.vex', title: 'Open VEX IQ Python API reference', run: () => openDocs(VEX_DOCS_URL) },
];

export function matchesShortcut(e: KeyboardEvent, shortcut: string, mac = isMac()): boolean {
  const parts = shortcut.split('+');
  const key = parts[parts.length - 1]!;
  const want = {
    mod: parts.includes('mod'),
    alt: parts.includes('alt'),
    shift: parts.includes('shift'),
  };
  const mod = mac ? e.metaKey : e.ctrlKey;
  const otherMod = mac ? e.ctrlKey : e.metaKey;
  if (mod !== want.mod || otherMod || e.altKey !== want.alt || e.shiftKey !== want.shift)
    return false;
  // With Alt held, macOS reports a different character in `key`, so compare the physical key too.
  return (
    e.key.toLowerCase() === key || e.code === `Key${key.toUpperCase()}` || e.code === `Digit${key}`
  );
}

export function formatShortcut(shortcut: string, mac = isMac()): string {
  return shortcut
    .split('+')
    .map((p) => {
      if (p === 'mod') return mac ? '⌘' : 'Ctrl';
      if (p === 'alt') return mac ? '⌥' : 'Alt';
      if (p === 'shift') return mac ? '⇧' : 'Shift';
      return p.toUpperCase();
    })
    .join(mac ? '' : '+');
}

export function findCommandForEvent(e: KeyboardEvent, state: AppState): Command | undefined {
  return COMMANDS.find(
    (c) => c.shortcut && matchesShortcut(e, c.shortcut) && (c.enabled?.(state) ?? true),
  );
}
