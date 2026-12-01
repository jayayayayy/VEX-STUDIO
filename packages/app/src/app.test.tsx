import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMemoryPlatform } from '@viq/platform/testing';
import { loadBuiltinTheme } from '@viq/themes';
import { TEMPLATES, createProject, exportBundle, importBundle } from '@viq/project-core';
import { analyze } from '@viq/vex-gen2';
import { COMMANDS, formatShortcut, matchesShortcut } from './commands';
import { Shell } from './shell/Shell';
import {
  closeOtherFiles,
  exportTheme,
  flushDraft,
  importTheme,
  init,
  removeCustomTheme,
  saveEditedTheme,
  sortByRecent,
  startup,
} from './state/actions';
import { DEFAULT_SETTINGS, SETTINGS_KEY, parseSettings } from './state/settings';
import { useApp } from './state/store';
import { WORKSPACES } from './workspaces';

// Monaco needs a real browser. Tests use a plain text area wired to the same store actions;
// the real editor is covered by the end-to-end tests.
vi.mock('./editor/CodeEditor', async () => {
  const { useApp: store } = await import('./state/store');
  const { editFile } = await import('./state/actions');
  return {
    pruneModels: () => undefined,
    default: function MockEditor({ path }: { path: string }) {
      const value = store((st) => st.project?.contents[path] ?? '');
      return (
        <textarea
          aria-label={`Editing ${path}`}
          value={value}
          onChange={(e) => editFile(path, e.target.value)}
        />
      );
    },
  };
});

// Blockly needs a real browser too; the stand-in shows the file's path so tests can tell which editor is open.
vi.mock('./blocks/BlocksEditor', () => ({
  default: function MockBlocks({ path }: { path: string }) {
    return <div role="application" aria-label={`Blocks for ${path}`} />;
  },
}));

type Ctx = ReturnType<typeof createMemoryPlatform>;
const NOW = '2026-11-10T12:00:00.000Z';
const seed = (ctx: Ctx, id: string, name: string, templateId = 'hello-brain') =>
  ctx.platform.projects.save(
    createProject({ id: id.repeat(8) + '-0000', now: NOW, name, templateId }),
  );

/** Starts the app the way a host does. `wait: false` is for tests where startup opens a dialog. */
async function boot(ctx: Ctx = createMemoryPlatform(), wait = true): Promise<Ctx> {
  cleanup();
  await init(ctx.platform);
  render(<Shell />);
  const started = startup();
  if (wait) await started;
  return ctx;
}

const user = userEvent.setup();
const editor = () => screen.findByRole<HTMLTextAreaElement>('textbox', { name: /^Editing / });
const storedSettings = (ctx: Ctx) => parseSettings(ctx.settings.data.get(SETTINGS_KEY) ?? null);

/** Opens an item from a "More actions" style menu. */
async function menu(button: string, item: string) {
  await user.click(await screen.findByRole('button', { name: button }));
  await user.click(await screen.findByRole('menuitem', { name: item }));
}

async function createViaUi(name: string, template = 'hello-brain', waitForEditor = true) {
  await user.click((await screen.findAllByRole('button', { name: 'New Project' }))[0]!);
  const dlg = await screen.findByRole('dialog', { name: 'New project' });
  await user.clear(within(dlg).getByLabelText('Project name'));
  await user.type(within(dlg).getByLabelText('Project name'), name);
  await user.selectOptions(within(dlg).getByLabelText('Template'), template);
  await user.click(within(dlg).getByRole('button', { name: 'Create project' }));
  if (!waitForEditor) return null as unknown as HTMLTextAreaElement;
  return editor();
}

beforeEach(() => {
  history.replaceState(null, '', '#/home');
  localStorage.clear();
});
afterEach(cleanup);

describe('settings', () => {
  it('uses defaults for missing or damaged data', () => {
    expect(parseSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings('{oops')).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings('[1]')).toEqual(DEFAULT_SETTINGS);
  });

  it('keeps valid fields and replaces only the invalid ones', () => {
    const s = parseSettings(
      JSON.stringify({
        themeId: 'light',
        uiFontSize: 999,
        density: 'tiny',
        editorFontSize: 20,
        extra: 1,
      }),
    );
    expect(s).toEqual({ ...DEFAULT_SETTINGS, themeId: 'light', editorFontSize: 20 });
  });
});

describe('templates', () => {
  it.each(TEMPLATES.map((t) => [t.id, t] as const))(
    '%s is a valid VEX IQ program with no problems',
    (_id, t) => {
      expect(analyze(t.files[t.entryFile]!)).toEqual([]);
    },
  );
});

describe('commands', () => {
  const key = (init: KeyboardEventInit) => new KeyboardEvent('keydown', init);

  it('matches shortcuts per platform and rejects extra modifiers', () => {
    expect(matchesShortcut(key({ key: 's', ctrlKey: true }), 'mod+s', false)).toBe(true);
    expect(matchesShortcut(key({ key: 's', metaKey: true }), 'mod+s', true)).toBe(true);
    expect(matchesShortcut(key({ key: 's', metaKey: true }), 'mod+s', false)).toBe(false);
    expect(matchesShortcut(key({ key: 's', ctrlKey: true, shiftKey: true }), 'mod+s', false)).toBe(
      false,
    );
    expect(matchesShortcut(key({ key: 's' }), 'mod+s', false)).toBe(false);
    // macOS reports a different character when Option is held; the physical key still matches.
    expect(matchesShortcut(key({ key: '˜', code: 'KeyN', altKey: true }), 'alt+n', true)).toBe(
      true,
    );
    expect(matchesShortcut(key({ key: '¡', code: 'Digit1', altKey: true }), 'alt+1', true)).toBe(
      true,
    );
  });

  it('formats shortcuts for display', () => {
    expect(formatShortcut('mod+k', false)).toBe('Ctrl+K');
    expect(formatShortcut('mod+k', true)).toBe('⌘K');
    expect(formatShortcut('alt+n', false)).toBe('Alt+N');
  });

  it('has unique ids and unique shortcuts', () => {
    const ids = COMMANDS.map((c) => c.id);
    const keys = COMMANDS.flatMap((c) => c.shortcut ?? []);
    expect(new Set(ids).size).toBe(ids.length);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('sorts projects by most recent activity', () => {
    const list = [
      { id: 'a', updatedAt: '2026-01-01' },
      { id: 'b', updatedAt: '2026-03-01' },
      { id: 'c', updatedAt: '2026-02-01' },
    ];
    expect(sortByRecent(list, { a: '2026-04-01' }).map((p) => p.id)).toEqual(['a', 'b', 'c']);
  });
});

describe('navigation', () => {
  it('shows only implemented workspaces and switches between them', async () => {
    await boot();
    const rail = screen.getByRole('navigation', { name: 'Workspaces' });
    expect(
      within(rail)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['Home', 'Develop', 'Compete']);
    const app = screen.getByRole('navigation', { name: 'App' });
    // Reserved workspaces are declared but must not be reachable until they are built.
    expect(WORKSPACES.filter((w) => !w.load).map((w) => w.id)).toEqual(['engineer']);
    expect(screen.queryByText('Engineer')).toBeNull();

    // Compete without a key explains how to connect and makes no requests.
    await user.click(within(rail).getByRole('button', { name: 'Compete' }));
    expect(await screen.findByRole('heading', { name: 'Connect to VEX Events' })).toBeTruthy();

    await user.click(within(rail).getByRole('button', { name: 'Develop' }));
    expect(await screen.findByRole('heading', { name: 'No project open' })).toBeTruthy();
    expect(location.hash).toBe('#/develop');
    expect(within(rail).getByRole('button', { name: 'Develop' }).getAttribute('aria-current')).toBe(
      'page',
    );

    await user.click(within(app).getByRole('button', { name: 'Settings' }));
    expect(await screen.findByRole('heading', { name: 'Appearance' })).toBeTruthy();
  });

  it('starts on the workspace named in the URL', async () => {
    history.replaceState(null, '', '#/tools');
    await boot();
    expect(await screen.findByRole('heading', { name: 'Settings', level: 1 })).toBeTruthy();
  });

  it('runs commands from the palette with the keyboard and persists the theme', async () => {
    const ctx = await boot();
    await user.keyboard('{Control>}k{/Control}');
    const palette = await screen.findByRole('dialog', { name: 'Command palette' });
    await user.type(within(palette).getByRole('combobox'), 'theme light');
    expect(within(palette).getAllByRole('option')).toHaveLength(1);
    await user.keyboard('{Enter}');
    await waitFor(() => expect(document.documentElement.dataset.theme).toBe('light'));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(storedSettings(ctx).themeId).toBe('light');
    expect(document.getElementById('viq-theme')!.textContent).toContain('color-scheme:light');
  });

  it('closes the palette with Escape and hides commands that need a project', async () => {
    await boot();
    await user.keyboard('{Control>}k{/Control}');
    const palette = await screen.findByRole('dialog', { name: 'Command palette' });
    expect(within(palette).queryByRole('option', { name: /Save project/ })).toBeNull();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('settings page', () => {
  it('applies and persists preferences immediately', async () => {
    history.replaceState(null, '', '#/tools');
    const ctx = await boot();
    await user.click(await screen.findByRole('radio', { name: 'Compact' }));
    expect(document.documentElement.dataset.density).toBe('compact');
    await user.click(screen.getByRole('radio', { name: /High Contrast/ }));
    await waitFor(() => expect(document.documentElement.dataset.theme).toBe('high-contrast'));
    await user.click(screen.getByRole('radio', { name: 'Reduce' }));
    expect(document.documentElement.dataset.reducedMotion).toBe('true');
    expect(storedSettings(ctx)).toMatchObject({
      density: 'compact',
      themeId: 'high-contrast',
      reducedMotion: 'on',
    });

    // A restart restores them.
    await boot(ctx);
    expect(document.documentElement.dataset.density).toBe('compact');
    expect(document.documentElement.dataset.theme).toBe('high-contrast');
  });
});

describe('projects', () => {
  it('validates the name, then creates, opens and stores a project', async () => {
    const ctx = await boot();
    await user.click(await screen.findByRole('button', { name: 'New Project' }));
    const dlg = await screen.findByRole('dialog', { name: 'New project' });
    // The name starts with a suggestion.
    expect((within(dlg).getByLabelText('Project name') as HTMLInputElement).value).toBe('My Robot');
    await user.clear(within(dlg).getByLabelText('Project name'));
    await user.click(within(dlg).getByRole('button', { name: 'Create project' }));
    expect(within(dlg).getByRole('alert').textContent).toBe('Project name is required.');
    await user.type(within(dlg).getByLabelText('Project name'), 'Rover{Enter}');

    expect((await editor()).value).toContain('VEX IQ (2nd gen) Python');
    expect(location.hash).toBe('#/develop');
    expect(screen.getByRole('navigation', { name: 'Breadcrumb' }).textContent).toBe(
      'Roversrc/main.py',
    );
    expect(await ctx.platform.projects.list()).toMatchObject([{ name: 'Rover', fileCount: 1 }]);
    expect(storedSettings(ctx).openProjectId).toBe(useApp.getState().project!.manifest.id);
  });

  it('edits, saves with the keyboard and reopens the project after a restart', async () => {
    const ctx = await boot();
    const ed = await createViaUi('Rover');
    expect(screen.getByRole('status').textContent).toBe('Saved');
    await user.type(ed, 'wait(1, SECONDS)');
    expect(screen.getByRole('status').textContent).toBe('Unsaved changes');
    await user.keyboard('{Control>}s{/Control}');
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe('Saved'));

    const id = useApp.getState().project!.manifest.id;
    expect((await ctx.platform.projects.load(id)).contents['src/main.py']).toMatch(
      /wait\(1, SECONDS\)$/,
    );
    expect(await ctx.platform.projects.loadDraft(id)).toBeNull();

    history.replaceState(null, '', '#/develop');
    await boot(ctx);
    expect((await editor()).value).toMatch(/wait\(1, SECONDS\)$/);
  });

  it('offers to restore unsaved changes after an unexpected close', async () => {
    const ctx = await boot();
    await user.type(await createViaUi('Rover'), '# unsaved line');
    await flushDraft();
    const id = useApp.getState().project!.manifest.id;

    history.replaceState(null, '', '#/develop');
    await boot(ctx, false);
    const dlg = await screen.findByRole('dialog', { name: 'Restore unsaved changes?' });
    await user.click(within(dlg).getByRole('button', { name: 'Restore changes' }));
    expect((await editor()).value).toMatch(/# unsaved line$/);
    expect(screen.getByRole('status').textContent).toBe('Unsaved changes');
    // The saved copy is untouched until the user saves.
    expect((await ctx.platform.projects.load(id)).contents['src/main.py']).not.toContain(
      '# unsaved line',
    );

    await boot(ctx, false);
    await user.click(await screen.findByRole('button', { name: 'Discard changes' }));
    await waitFor(() => expect(useApp.getState().project).not.toBeNull());
    expect(await ctx.platform.projects.loadDraft(id)).toBeNull();
    expect(useApp.getState().dirty).toBe(false);
  });

  it('duplicates a file, makes it the entry file and closes other tabs', async () => {
    await boot();
    await createViaUi('Dup');
    await menu('Actions for src/main.py', 'Duplicate');
    expect((await editor()).getAttribute('aria-label')).toBe('Editing src/main_copy.py');
    await menu('Actions for src/main_copy.py', 'Set as Entry File');
    await waitFor(() =>
      expect(useApp.getState().project?.manifest.settings.entryFile).toBe('src/main_copy.py'),
    );
    expect(useApp.getState().openFiles).toEqual(['src/main.py', 'src/main_copy.py']);
    closeOtherFiles('src/main_copy.py');
    expect(useApp.getState().openFiles).toEqual(['src/main_copy.py']);
  });

  it('adds, renames and deletes files, protecting the entry file', async () => {
    const ctx = await boot();
    await createViaUi('Rover');
    await user.click(screen.getByRole('button', { name: 'New file' }));
    let dlg = await screen.findByRole('dialog', { name: 'New file' });
    await user.type(within(dlg).getByLabelText('File path'), '../evil.py{Enter}');
    expect(within(dlg).getByRole('alert').textContent).toMatch(/cannot contain/);
    await user.clear(within(dlg).getByLabelText('File path'));
    await user.type(within(dlg).getByLabelText('File path'), 'src/helpers.py{Enter}');
    expect((await editor()).getAttribute('aria-label')).toBe('Editing src/helpers.py');

    await menu('Actions for src/helpers.py', 'Rename…');
    dlg = await screen.findByRole('dialog', { name: 'Rename file' });
    await user.clear(within(dlg).getByLabelText('File path'));
    await user.type(within(dlg).getByLabelText('File path'), 'src/main.py{Enter}');
    expect(within(dlg).getByRole('alert').textContent).toMatch(/already exists/);
    await user.clear(within(dlg).getByLabelText('File path'));
    await user.type(within(dlg).getByLabelText('File path'), 'lib/util.py{Enter}');
    expect((await editor()).getAttribute('aria-label')).toBe('Editing lib/util.py');

    // The entry file cannot be deleted: its Delete item is disabled.
    await user.click(await screen.findByRole('button', { name: 'Actions for src/main.py' }));
    expect(
      (await screen.findByRole('menuitem', { name: 'Delete…' })).hasAttribute('disabled'),
    ).toBe(true);
    await user.keyboard('{Escape}');

    await menu('Actions for lib/util.py', 'Delete…');
    await user.click(
      within(await screen.findByRole('dialog', { name: 'Delete file?' })).getByRole('button', {
        name: 'Delete file',
      }),
    );
    await user.keyboard('{Control>}s{/Control}');
    await waitFor(() => expect(useApp.getState().dirty).toBe(false));
    const stored = await ctx.platform.projects.load(useApp.getState().project!.manifest.id);
    expect(Object.keys(stored.contents)).toEqual(['src/main.py']);
  });

  it('opens files in tabs and closes them', async () => {
    await boot();
    await createViaUi('Rover');
    await user.click(screen.getByRole('button', { name: 'New file' }));
    await user.type(
      within(await screen.findByRole('dialog')).getByLabelText('File path'),
      'a.py{Enter}',
    );
    const tabs = () =>
      screen.getAllByRole('tab').map((t) => [t.textContent, t.getAttribute('aria-selected')]);
    expect(tabs()).toEqual([
      ['main.py', 'false'],
      ['a.py', 'true'],
    ]);
    await user.click(screen.getByRole('tab', { name: /main\.py/ }));
    expect((await editor()).getAttribute('aria-label')).toBe('Editing src/main.py');
    await user.click(screen.getByRole('button', { name: 'Close main.py' }));
    expect(tabs()).toEqual([['a.py', 'true']]);
    expect((await editor()).getAttribute('aria-label')).toBe('Editing src/a.py');
    await user.click(screen.getByRole('button', { name: 'Close a.py' }));
    expect(screen.queryByRole('tab')).toBeNull();
    expect(screen.getByText('No file open.')).toBeTruthy();
    // Choosing a file in the sidebar opens it again.
    await user.click(screen.getByRole('button', { name: 'src/main.py' }));
    expect(tabs()).toEqual([['main.py', 'true']]);
  });

  it('renames, duplicates, favorites and deletes from Home', async () => {
    const ctx = createMemoryPlatform();
    await seed(ctx, 'a', 'Alpha');
    await seed(ctx, 'b', 'Beta');
    await boot(ctx);

    await menu('More actions for Alpha', 'Rename…');
    let dlg = await screen.findByRole('dialog', { name: 'Rename project' });
    await user.clear(within(dlg).getByLabelText('Project name'));
    await user.type(within(dlg).getByLabelText('Project name'), 'Gamma{Enter}');
    expect(await screen.findByRole('button', { name: 'Open Gamma' })).toBeTruthy();

    await menu('More actions for Gamma', 'Duplicate');
    expect(await screen.findByRole('button', { name: 'Open Gamma copy' })).toBeTruthy();

    await menu('More actions for Beta', 'Add to Favorites');
    expect(storedSettings(ctx).favorites).toHaveLength(1);
    await user.click(screen.getByRole('button', { name: /^Favorites/ }));
    expect(await screen.findByRole('heading', { name: 'Favorites', level: 1 })).toBeTruthy();
    expect(
      screen.getAllByRole('button', { name: /^Open / }).map((b) => b.getAttribute('aria-label')),
    ).toEqual(['Open Beta']);
    // Home is the full library; only one sidebar item is marked current at a time.
    expect(screen.getByRole('button', { name: 'Home' }).getAttribute('aria-current')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Home' }));
    expect(screen.getByRole('button', { name: 'Home' }).getAttribute('aria-current')).toBe('page');
    expect(
      screen.getByRole('button', { name: /^Favorites/ }).getAttribute('aria-current'),
    ).toBeNull();

    await menu('More actions for Beta', 'Delete…');
    dlg = await screen.findByRole('dialog', { name: 'Delete project?' });
    // Cancel has focus, so pressing Enter must not delete.
    expect(document.activeElement).toBe(within(dlg).getByRole('button', { name: 'Cancel' }));
    await user.keyboard('{Enter}');
    expect((await ctx.platform.projects.list()).map((p) => p.name).sort()).toEqual([
      'Beta',
      'Gamma',
      'Gamma copy',
    ]);

    await menu('More actions for Beta', 'Delete…');
    dlg = await screen.findByRole('dialog', { name: 'Delete project?' });
    await user.click(within(dlg).getByRole('button', { name: 'Delete project' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Open Beta' })).toBeNull());
    expect((await ctx.platform.projects.list()).map((p) => p.name).sort()).toEqual([
      'Gamma',
      'Gamma copy',
    ]);
    expect(storedSettings(ctx).favorites).toEqual([]);
  });

  it('asks before leaving a project with unsaved changes', async () => {
    const ctx = createMemoryPlatform();
    await seed(ctx, 'a', 'Alpha');
    await seed(ctx, 'b', 'Beta');
    await boot(ctx);
    await user.click(await screen.findByRole('button', { name: 'Open Alpha' }));
    await user.type(await editor(), '# edit');
    await user.click(screen.getByRole('button', { name: 'Home' }));
    await user.click(await screen.findByRole('button', { name: 'Open Beta' }));

    let dlg = await screen.findByRole('dialog', { name: 'Save changes?' });
    await user.click(within(dlg).getByRole('button', { name: 'Cancel' }));
    expect(useApp.getState().project!.manifest.name).toBe('Alpha');
    expect(useApp.getState().dirty).toBe(true);

    await user.click(screen.getByRole('button', { name: 'Open Beta' }));
    dlg = await screen.findByRole('dialog', { name: 'Save changes?' });
    await user.click(within(dlg).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(useApp.getState().project!.manifest.name).toBe('Beta'));
    const alpha = (await ctx.platform.projects.list()).find((p) => p.name === 'Alpha')!;
    expect((await ctx.platform.projects.load(alpha.id)).contents['src/main.py']).toMatch(/# edit$/);
  });

  it('exports a project and imports it back as a separate copy', async () => {
    const ctx = createMemoryPlatform();
    await seed(ctx, 'a', 'Alpha');
    await boot(ctx);
    await menu('More actions for Alpha', 'Export…');
    await waitFor(() => expect(ctx.exported).toHaveLength(1));
    expect(ctx.exported[0]!.name).toBe('alpha.viqproj');
    expect(importBundle(ctx.exported[0]!.text, { id: 'x'.repeat(8), now: NOW }).manifest.name).toBe(
      'Alpha',
    );

    ctx.io.nextImport = { name: 'alpha.viqproj', text: ctx.exported[0]!.text };
    await user.click(screen.getByRole('button', { name: 'Import' }));
    await waitFor(async () => expect(await ctx.platform.projects.list()).toHaveLength(2));
    expect(await screen.findAllByRole('button', { name: 'Open Alpha' })).toHaveLength(2);
  });

  it('rejects an invalid import with a clear message and stores nothing', async () => {
    const ctx = await boot();
    ctx.io.nextImport = { name: 'bad.viqproj', text: '<html>not a project</html>' };
    await user.click(await screen.findByRole('button', { name: 'Import' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/not a VEX IQ Studio project/);

    const tampered = JSON.parse(
      exportBundle(createProject({ id: 'y'.repeat(8), now: NOW, name: 'T', templateId: 'empty' })),
    );
    tampered.manifest.files[0].path = '../../outside.py';
    ctx.io.nextImport = { name: 't.viqproj', text: JSON.stringify(tampered) };
    await user.click(screen.getByRole('button', { name: 'Import' }));
    await waitFor(() => expect(screen.getAllByRole('alert')).toHaveLength(2));
    expect(await ctx.platform.projects.list()).toEqual([]);
  });

  it('copies the program for VEXcode and explains how to run it', async () => {
    const ctx = await boot();
    await createViaUi('Rover');
    await user.click(screen.getByRole('button', { name: 'Copy Program' }));
    await waitFor(() => expect(ctx.copied).toHaveLength(1));
    expect(ctx.copied[0]).toContain('from vex import *');
    expect(ctx.copied[0]).toContain('brain.screen.print("Hello, Robot!")');
    await menu('Program actions', 'How to Run on a Robot…');
    expect(
      await screen.findByRole('dialog', { name: 'Run this program on your robot' }),
    ).toBeTruthy();
    await user.keyboard('{Escape}');
    await menu('Program actions', 'Export as .py File…');
    await waitFor(() => expect(ctx.exported.at(-1)?.name).toBe('rover.py'));
  });

  it('opens blocks files in Blocks Studio and copies the Python they make', async () => {
    const ctx = await boot();
    await createViaUi('Squares', 'blocks-square', false);
    expect(
      await screen.findByRole('application', { name: 'Blocks for src/main.blocks' }),
    ).toBeTruthy();
    expect(screen.getByRole('tab', { name: /main\.blocks/ })).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Copy Program' }));
    await waitFor(() => expect(ctx.copied).toHaveLength(1));
    expect(ctx.copied[0]).toContain(
      'drivetrain = SmartDrive(left_drive_smart, right_drive_smart, brain_inertial, 200)',
    );
    expect(ctx.copied[0]).toContain('for repeat_count in range(4):');
    expect(analyze(ctx.copied[0]!)).toEqual([]);
  });

  it('starts new .blocks files with the blocks starter', async () => {
    await boot();
    await createViaUi('Rover');
    await user.click(screen.getByRole('button', { name: 'New file' }));
    await user.type(
      within(await screen.findByRole('dialog')).getByLabelText('File path'),
      'arm.blocks{Enter}',
    );
    expect(
      await screen.findByRole('application', { name: 'Blocks for src/arm.blocks' }),
    ).toBeTruthy();
    const text = useApp.getState().project!.contents['src/arm.blocks']!;
    expect(JSON.parse(text).format).toBe('viq-blocks');
  });

  it('opens documentation links through the platform', async () => {
    history.replaceState(null, '', '#/tools');
    const ctx = await boot();
    await user.click(await screen.findByRole('button', { name: /Python API reference/ }));
    expect(ctx.opened).toEqual(['https://api.vex.com/iq2/home/python/index.html']);
  });
});

describe('error handling', () => {
  it('shows storage failures instead of failing silently', async () => {
    const ctx = createMemoryPlatform();
    await boot(ctx);
    const ed = await createViaUi('Rover');
    await user.type(ed, 'x');
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    ctx.mem.state.failOn = (op) => op === 'write';
    await user.keyboard('{Control>}s{/Control}');
    expect((await screen.findByRole('alert')).textContent).toMatch(
      /Something went wrong: simulated failure/,
    );
    // The edit is still in the editor and still marked unsaved.
    expect(screen.getByRole('status').textContent).toBe('Unsaved changes');
    expect(ed.value).toMatch(/x$/);
  });

  describe('imported themes', () => {
    const theme = (over: Record<string, unknown> = {}) =>
      JSON.stringify({
        format: 'viq-theme',
        formatVersion: 1,
        id: 'sunset',
        name: 'Sunset',
        appearance: 'dark',
        app: { accent: '#ff7a00', accentForeground: '#000000' },
        ...over,
      });

    it('imports a valid theme, uses it, keeps it after a restart, and can remove it', async () => {
      const ctx = createMemoryPlatform();
      await boot(ctx);
      ctx.io.nextImport = { name: 'sunset.json', text: theme() };
      await importTheme();
      expect(useApp.getState().settings.themeId).toBe('sunset');
      await waitFor(() => expect(document.documentElement.dataset.theme).toBe('sunset'));
      expect(document.getElementById('viq-theme')?.textContent).toContain('--viq-accent:#ff7a00');

      await boot(ctx);
      expect(useApp.getState().settings.themeId).toBe('sunset');
      expect(useApp.getState().settings.customThemes).toHaveLength(1);

      removeCustomTheme('sunset');
      await waitFor(() => expect(document.documentElement.dataset.theme).toBe('dark'));
      expect(useApp.getState().settings.customThemes).toHaveLength(0);
    });

    it('gives an imported theme with a built-in id a new id instead of replacing it', async () => {
      const ctx = createMemoryPlatform();
      await boot(ctx);
      ctx.io.nextImport = { name: 'dark.json', text: theme({ id: 'dark', name: 'My dark' }) };
      await importTheme();
      expect(useApp.getState().settings.themeId).toBe('dark-2');
    });

    it('refuses files that are not themes, or that carry anything but colours', async () => {
      const ctx = createMemoryPlatform();
      await boot(ctx);
      for (const text of ['not json', theme({ app: { accent: 'url(https://evil.example/x)' } })]) {
        ctx.io.nextImport = { name: 'bad.json', text };
        await importTheme();
      }
      expect(useApp.getState().settings.customThemes).toHaveLength(0);
      expect(useApp.getState().settings.themeId).toBe('dark');
    });

    it('drops a damaged stored theme without touching the other settings', () => {
      const s = parseSettings(
        JSON.stringify({
          ...DEFAULT_SETTINGS,
          density: 'compact',
          customThemes: [{ format: 'nope' }],
        }),
      );
      expect(s.customThemes).toEqual([]);
      expect(s.density).toBe('compact');
    });

    it('keeps a theme made in the editor, updating an imported one in place', async () => {
      const ctx = createMemoryPlatform();
      await boot(ctx);
      const base = await loadBuiltinTheme('ocean');
      const edited = { ...base, name: 'Ocean at night', app: { ...base.app, accent: '#ff00aa' } };
      expect(saveEditedTheme(edited, 'new')).toBeNull();
      expect(useApp.getState().settings.themeId).toBe('ocean-at-night');
      await waitFor(() =>
        expect(document.getElementById('viq-theme')?.textContent).toContain('--viq-accent:#ff00aa'),
      );

      // Editing the imported theme again replaces it rather than adding another.
      const again = { ...edited, id: 'ocean-at-night', app: { ...edited.app, accent: '#00ffaa' } };
      expect(saveEditedTheme(again, 'replace')).toBeNull();
      expect(useApp.getState().settings.customThemes).toHaveLength(1);
      await waitFor(() =>
        expect(document.getElementById('viq-theme')?.textContent).toContain('--viq-accent:#00ffaa'),
      );
      // A copy gets its own id.
      expect(saveEditedTheme({ ...again, name: 'Ocean at night' }, 'new')).toBeNull();
      expect(useApp.getState().settings.themeId).toBe('ocean-at-night-2');
    });

    it('refuses an edited theme that is not valid', () => {
      expect(
        saveEditedTheme(
          {
            format: 'viq-theme',
            formatVersion: 1,
            id: 'x',
            name: 'x',
            appearance: 'dark',
            app: { accent: 'url(x)' },
          },
          'new',
        ),
      ).toMatch(/colour/);
    });

    it('exports a built-in theme as a file that imports back', async () => {
      const ctx = createMemoryPlatform();
      await boot(ctx);
      await exportTheme('ocean');
      expect(ctx.exported[0]?.name).toBe('ocean.json');
      ctx.io.nextImport = { name: 'ocean.json', text: ctx.exported[0]!.text };
      await importTheme();
      expect(useApp.getState().settings.themeId).toBe('ocean-2');
    });
  });
});
