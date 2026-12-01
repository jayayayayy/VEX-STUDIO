import { useRef, useState } from 'react';
import { availableThemes } from '@viq/themes';
import { customThemesOf, effectiveThemeId, themeChoice } from '../state/settings';
import { COMMANDS } from '../commands';
import { updateSettings } from '../state/actions';
import { useApp, type MenuItem } from '../state/store';
import type { IconName } from './Icon';
import { Menu } from './Overlays';

/** `null` draws a separator before the next item. */
type Entry = { id: string; icon?: IconName; checked?: () => boolean } | null;

const MENUS: { label: string; entries: Entry[] }[] = [
  {
    label: 'File',
    entries: [
      { id: 'project.new', icon: 'plus' },
      { id: 'project.import', icon: 'upload' },
      { id: 'go.home', icon: 'home' },
      null,
      { id: 'file.new', icon: 'newFile' },
      { id: 'file.duplicate', icon: 'duplicate' },
      { id: 'file.rename', icon: 'edit' },
      { id: 'file.entry', icon: 'flag' },
      null,
      { id: 'project.save' },
      { id: 'project.rename' },
      { id: 'project.export', icon: 'download' },
      { id: 'project.settings', icon: 'settings' },
      null,
      { id: 'file.close' },
      { id: 'file.closeAll' },
      { id: 'project.close', icon: 'close' },
    ],
  },
  {
    label: 'Edit',
    entries: [
      { id: 'edit.undo', icon: 'undo' },
      { id: 'edit.redo', icon: 'redo' },
      null,
      { id: 'edit.find', icon: 'search' },
      { id: 'edit.replace' },
      null,
      { id: 'edit.comment' },
      { id: 'edit.selectAll' },
      null,
      { id: 'blocks.tidy', icon: 'tidy' },
    ],
  },
  {
    label: 'View',
    entries: [
      { id: 'palette', icon: 'search' },
      null,
      { id: 'view.sidebar', icon: 'sidebar' },
      { id: 'blocks.panel', icon: 'panelRight', checked: () => useApp.getState().blocksPanelOpen },
      { id: 'view.minimap', checked: () => useApp.getState().settings.minimap },
      { id: 'view.wordWrap', checked: () => useApp.getState().settings.wordWrap },
      null,
      { id: 'blocks.zoomIn', icon: 'zoomIn' },
      { id: 'blocks.zoomOut', icon: 'zoomOut' },
      { id: 'blocks.fit', icon: 'fit' },
    ],
  },
  {
    label: 'Program',
    entries: [
      { id: 'program.copy', icon: 'copy' },
      { id: 'program.export', icon: 'download' },
      null,
      { id: 'program.nextProblem' },
      null,
      { id: 'program.run', icon: 'book' },
    ],
  },
  {
    label: 'Help',
    entries: [
      { id: 'docs.vex', icon: 'external' },
      { id: 'palette', icon: 'search' },
      { id: 'go.tools', icon: 'settings' },
    ],
  },
];

/** Short names for menus; the palette keeps the longer, searchable titles. */
const MENU_TITLES: Record<string, string> = {
  palette: 'Command Palette…',
  'go.home': 'Open Project…',
  'go.tools': 'Settings…',
  'view.sidebar': 'Sidebar',
  'blocks.panel': 'Blocks Details Panel',
  'view.minimap': 'Minimap',
  'view.wordWrap': 'Word Wrap',
  'blocks.zoomIn': 'Zoom In (Blocks)',
  'blocks.zoomOut': 'Zoom Out (Blocks)',
  'blocks.fit': 'Fit Blocks on Screen',
  'blocks.tidy': 'Tidy Up Blocks',
  'docs.vex': 'VEX IQ Python Reference',
};

const SMALL = new Set(['a', 'an', 'and', 'as', 'for', 'in', 'of', 'on', 'or', 'the', 'to']);
/** Menu items use title case, as desktop apps do: "Set as entry file" → "Set as Entry File". */
const titleCase = (t: string) =>
  t
    .split(' ')
    .map((w, i) => (i > 0 && SMALL.has(w) ? w : w.charAt(0).toUpperCase() + w.slice(1)))
    .join(' ');

function itemsFor(entries: Entry[]): MenuItem[] {
  const state = useApp.getState();
  const out: MenuItem[] = [];
  let sep = false;
  for (const e of entries) {
    if (!e) {
      sep = out.length > 0;
      continue;
    }
    const cmd = COMMANDS.find((c) => c.id === e.id);
    if (!cmd) continue;
    const shortcut = cmd.shortcut ?? cmd.keys;
    out.push({
      id: cmd.id,
      label: MENU_TITLES[cmd.id] ?? titleCase(cmd.title),
      ...(e.icon ? { icon: e.icon } : {}),
      ...(shortcut ? { shortcut } : {}),
      ...(e.checked ? { checked: e.checked() } : {}),
      disabled: !(cmd.enabled?.(state) ?? true),
      separated: sep,
      run: cmd.run,
    });
    sep = false;
  }
  return out;
}

function themeItems(): MenuItem[] {
  const settings = useApp.getState().settings;
  const { customThemes } = settings;
  const current = effectiveThemeId(settings);
  const all = [
    ...availableThemes().map((t) => ({ id: t.id, name: t.name })),
    ...customThemesOf({ customThemes }).map((t) => ({ id: t.id, name: t.name })),
  ];
  return all.map((t, i) => ({
    id: `theme.${t.id}`,
    label: `${t.name} Theme`,
    checked: t.id === current,
    separated: i === 0,
    run: () => updateSettings(themeChoice(t.id)),
  }));
}

/** File, Edit, View, Program and Help, like a desktop app's menu bar. */
export function MenuBar() {
  const [open, setOpen] = useState<number | null>(null);
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const move = (dir: -1 | 1) =>
    setOpen((i) => (i === null ? null : (i + dir + MENUS.length) % MENUS.length));
  return (
    <div className="menubar" role="menubar" aria-label="Main menu">
      {MENUS.map((m, i) => (
        <button
          key={m.label}
          ref={(el) => {
            buttons.current[i] = el;
          }}
          role="menuitem"
          className="menubar-item"
          aria-haspopup="menu"
          aria-expanded={open === i}
          onClick={() => setOpen(open === i ? null : i)}
          onPointerEnter={() => open !== null && open !== i && setOpen(i)}
        >
          {m.label}
        </button>
      ))}
      {open !== null && buttons.current[open] && (
        <Menu
          key={open}
          anchor={buttons.current[open]!}
          align="start"
          label={MENUS[open]!.label}
          items={[
            ...itemsFor(MENUS[open]!.entries),
            ...(MENUS[open]!.label === 'View' ? themeItems() : []),
          ]}
          onClose={() => setOpen(null)}
          onSideways={move}
        />
      )}
    </div>
  );
}
