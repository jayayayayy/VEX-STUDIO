import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';

type Tracked = Page & { problems: string[] };

async function createProject(page: Page, name: string, template = 'hello-brain') {
  await page.getByRole('button', { name: 'New Project' }).first().click();
  const dlg = page.getByRole('dialog', { name: 'New project' });
  await dlg.getByLabel('Project name').fill(name);
  await dlg.getByLabel('Template').selectOption(template);
  await dlg.getByRole('button', { name: 'Create project' }).click();
  await expect(page.getByRole('textbox', { name: 'Editing src/main.py' })).toBeAttached({
    timeout: 15_000,
  });
  await expect(page.locator('.lines-content .view-lines')).toBeVisible();
}

/** The code the editor shows (Monaco renders spaces as non-breaking spaces). */
async function editorText(page: Page): Promise<string> {
  return (await page.locator('.lines-content .view-lines').innerText()).replace(/\u00a0/g, ' ');
}

/**
 * Replaces the whole file by typing, the way a person would. Text is selected
 * with Shift+arrows: headless Chromium does not deliver Cmd+A to Monaco, even
 * though it works in a real browser.
 */
async function replaceCode(page: Page, text: string) {
  // Click at the very start of the first line. Monaco layers its input element over the lines,
  // so this clicks by position rather than on the line element.
  // The main text area; Monaco's sticky-scroll header has its own hidden lines.
  // Force: Monaco layers its input element over the lines; the click still lands on line 1.
  await page
    .locator('.monaco-editor .lines-content .view-lines > .view-line')
    .first()
    .click({ position: { x: 1, y: 5 }, force: true });
  await expect(page.locator('.monaco-editor.focused')).toBeVisible();
  await page.keyboard.press('Home');
  for (let i = 0; i < 40; i++) await page.keyboard.press('Shift+ArrowDown');
  await page.keyboard.press('Shift+End');
  await page.keyboard.type(text);
}

async function menu(page: Page, button: string, item: string) {
  await page.getByRole('button', { name: button }).click();
  await page.getByRole('menuitem', { name: item }).click();
}

test.beforeEach(async ({ page }) => {
  const problems: string[] = [];
  page.on('console', (m) => m.type() === 'error' && problems.push(m.text()));
  page.on('pageerror', (e) => problems.push(String(e)));
  (page as Tracked).problems = problems;
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Projects', level: 1 })).toBeVisible();
});

test.afterEach(async ({ page }) => {
  // Catches Content-Security-Policy violations and uncaught errors in the production build.
  expect((page as Tracked).problems).toEqual([]);
});

test('a project survives save and reload', async ({ page }) => {
  await createProject(page, 'Rover');
  expect(await editorText(page)).toContain('brain.screen.print("Hello, Robot!")');
  await replaceCode(page, 'wait(1, SECONDS)');
  await expect(page.getByRole('status')).toHaveText('Unsaved changes');
  await page.keyboard.press('ControlOrMeta+s');
  await expect(page.getByRole('status')).toHaveText('Saved');

  await page.reload();
  await expect(page.locator('.lines-content .view-lines')).toBeVisible();
  expect((await editorText(page)).trim()).toBe('wait(1, SECONDS)');
  await expect(page.getByRole('navigation', { name: 'Breadcrumb' })).toContainText('Rover');

  await page
    .getByRole('navigation', { name: 'Workspaces' })
    .getByRole('button', { name: 'Home' })
    .click();
  await expect(page.getByRole('button', { name: 'Open Rover' })).toBeVisible();
});

test('the editor suggests verified VEX commands', async ({ page }) => {
  await createProject(page, 'Rover', 'empty');
  await replaceCode(page, 'drivetrain.tu');
  const suggestions = page.locator('.suggest-widget');
  await expect(suggestions).toBeVisible();
  await expect(suggestions).toContainText('turn_for');
  await page.keyboard.press('Escape');
});

test('the editor checks VEX code as you type', async ({ page }) => {
  await createProject(page, 'Rover', 'drivetrain-basics');
  const problems = page.getByRole('button', { name: /errors, .* warnings/ });
  await expect(problems).toHaveAccessibleName('0 errors, 0 warnings');
  // Typed in pieces with Escape between them, so auto-closing brackets and the suggestion list cannot change the text.
  await replaceCode(page, 'drivetrain.drve(FORWARD');
  await page.keyboard.press('Escape');
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  await page.keyboard.type('y = 1 +');
  await page.keyboard.press('Escape');
  await expect(problems).toHaveAccessibleName('1 errors, 1 warnings', { timeout: 10_000 });
  await expect(page.locator('.squiggly-warning').first()).toBeAttached({ timeout: 10_000 });
  await expect(page.locator('.squiggly-error').first()).toBeAttached({ timeout: 10_000 });

  // The quick-fix list offers the fix (what the fix changes is covered by the unit tests).
  await replaceCode(page, 'drivetrain.drve(FORWARD)');
  await expect(problems).toHaveAccessibleName('0 errors, 1 warnings', { timeout: 10_000 });
  await expect(async () => {
    const squiggle = (await page.locator('.squiggly-warning').first().boundingBox())!;
    await page.mouse.move(squiggle.x + squiggle.width / 2 + 1, squiggle.y + squiggle.height / 2);
    await page.locator('.monaco-hover').getByText('Quick Fix').click({ timeout: 3000 });
    await expect(page.getByText('Change to drive')).toBeVisible({ timeout: 3000 });
  }).toPass({ timeout: 20_000 });
  await page.keyboard.press('Escape');
});

test('the editor finds a misspelled name and offers the fix', async ({ page }) => {
  await createProject(page, 'Rover', 'empty');
  const problems = page.getByRole('button', { name: /errors, .* warnings/ });
  await replaceCode(page, 'print(brian)');
  await expect(problems).toHaveAccessibleName('0 errors, 1 warnings', { timeout: 10_000 });
  await expect(async () => {
    const squiggle = (await page.locator('.squiggly-warning').first().boundingBox())!;
    await page.mouse.move(squiggle.x + squiggle.width / 2 + 1, squiggle.y + squiggle.height / 2);
    const hover = page.locator('.monaco-hover:not(.hidden)');
    await expect(hover).toContainText('Did you mean brain?', { timeout: 3000 });
    await hover.getByText('Quick Fix').click({ timeout: 3000 });
    await page.getByText('Change to brain').click({ timeout: 3000 });
  }).toPass({ timeout: 20_000 });
  await expect(problems).toHaveAccessibleName('0 errors, 0 warnings', { timeout: 10_000 });
  expect(await editorText(page)).toContain('print(brain)');
});

test('the editor catches a handler that is called instead of passed', async ({ page }) => {
  await createProject(page, 'Rover', 'empty');
  const problems = page.getByRole('button', { name: /errors, .* warnings/ });
  await replaceCode(page, 'controller.buttonRUp.pressed(on_press())');
  await expect(problems).toHaveAccessibleName('0 errors, 1 warnings', { timeout: 10_000 });
  await expect(async () => {
    const squiggle = (await page.locator('.squiggly-warning').first().boundingBox())!;
    await page.mouse.move(squiggle.x + squiggle.width / 2 + 1, squiggle.y + squiggle.height / 2);
    const hover = page.locator('.monaco-hover:not(.hidden)');
    await expect(hover).toContainText('runs it right now', { timeout: 3000 });
    await hover.getByText('Quick Fix').click({ timeout: 3000 });
    await page.getByText('Change to on_press').click({ timeout: 3000 });
  }).toPass({ timeout: 20_000 });
  await expect(problems).toHaveAccessibleName('0 errors, 0 warnings', { timeout: 10_000 });
  expect(await editorText(page)).toContain('pressed(on_press)');
});

test('the editor shows parameter help inside a call', async ({ page }) => {
  await createProject(page, 'Rover', 'empty');
  await replaceCode(page, 'drivetrain.drive_for(');
  const help = page.locator('.parameter-hints-widget');
  await expect(help).toBeVisible();
  await expect(help).toContainText('drivetrain.drive_for(direction, distance');
  await expect(page.locator('.suggest-widget')).toContainText('FORWARD');
});

test('Blocks Studio edits blocks and shows the Python they make', async ({ page }) => {
  await page.getByRole('button', { name: 'New Project' }).first().click();
  const dlg = page.getByRole('dialog', { name: 'New project' });
  await dlg.getByLabel('Project name').fill('Squares');
  await dlg.getByLabel('Template').selectOption('blocks-square');
  await dlg.getByRole('button', { name: 'Create project' }).click();

  const python = page.getByLabel('Generated Python');
  await expect(page.locator('.blocklySvg').first()).toBeVisible();
  await expect(python).toContainText('drivetrain.drive_for(FORWARD, 200, MM)');

  // Change a number in a block.
  await page.locator('.blocklyEditableField', { hasText: '200' }).first().click();
  const input = page.locator('.blocklyHtmlInput');
  await input.fill('300');
  await input.press('Enter');
  await expect(python).toContainText('drivetrain.drive_for(FORWARD, 300, MM)');
  await expect(page.locator('.save-state')).toHaveText('Unsaved changes');

  // Add a device; the program creates it.
  await page.getByRole('tab', { name: 'Devices' }).click();
  await page.getByRole('button', { name: 'Motor', exact: true }).click();
  await page.getByRole('tab', { name: 'Python' }).click();
  await expect(python).toContainText('motor_1 = Motor(Ports.PORT2)');

  await page.keyboard.press('ControlOrMeta+s');
  await expect(page.locator('.save-state')).toHaveText('Saved');
  await page.reload();
  await expect(page.getByLabel('Generated Python')).toContainText(
    'drivetrain.drive_for(FORWARD, 300, MM)',
  );
  await expect(page.getByLabel('Generated Python')).toContainText('motor_1 = Motor(Ports.PORT2)');
  await expect(page.getByRole('tab', { name: 'Problems' })).toBeVisible();

  // Going Home and back keeps the blocks on screen, including an edit made just before leaving.
  await page.locator('.blocklyEditableField', { hasText: '300' }).first().click();
  await page.locator('.blocklyHtmlInput').fill('350');
  await page.locator('.blocklyHtmlInput').press('Enter');
  await page.getByRole('button', { name: 'Home', exact: true }).click();
  await page.getByRole('button', { name: /Back to Editor/ }).click();
  await expect(page.locator('.blocklyEditableField', { hasText: '350' }).first()).toBeVisible();
  await expect(page.getByLabel('Generated Python')).toContainText(
    'drivetrain.drive_for(FORWARD, 350, MM)',
  );

  // The menu bar reaches the blocks editor: hide the details panel from View.
  await page.getByRole('menuitem', { name: 'View' }).click();
  await page.getByRole('menuitemcheckbox', { name: 'Blocks Details Panel' }).click();
  await expect(page.getByLabel('Generated Python')).toBeHidden();
  await page.getByRole('button', { name: 'Show details panel' }).click();
  await expect(page.getByLabel('Generated Python')).toBeVisible();
});

test('Blocks Studio event blocks become functions registered with the device', async ({ page }) => {
  await page.getByRole('button', { name: 'New Project' }).first().click();
  const dlg = page.getByRole('dialog', { name: 'New project' });
  await dlg.getByLabel('Project name').fill('Reactions');
  await dlg.getByLabel('Template').selectOption('blocks-square');
  await dlg.getByRole('button', { name: 'Create project' }).click();
  await expect(page.locator('.blocklySvg').first()).toBeVisible();

  await page.getByRole('tab', { name: 'Devices' }).click();
  await page.getByRole('button', { name: 'Bumper Switch', exact: true }).click();
  await page.getByRole('tab', { name: 'Python' }).click();

  // Drag "when bumper" from the Events flyout onto the workspace.
  await page.locator('.blocklyToolboxCategory', { hasText: 'Events' }).click();
  const flyoutBlock = page.locator('.blocklyFlyout .blocklyDraggable', { hasText: 'when' }).nth(1);
  await expect(flyoutBlock).toBeVisible();
  const from = (await flyoutBlock.boundingBox())!;
  await page.mouse.move(from.x + 12, from.y + 12);
  await page.mouse.down();
  await page.mouse.move(from.x + 320, from.y + 220, { steps: 8 });
  await page.mouse.up();

  const python = page.getByLabel('Generated Python');
  await expect(python).toContainText('def on_bumper_1_pressed():');
  await expect(python).toContainText('bumper_1.pressed(on_bumper_1_pressed)');
});

test('unsaved edits are offered for restore after a reload', async ({ page }) => {
  await createProject(page, 'Rover');
  await replaceCode(page, '# not saved yet');
  await page.waitForTimeout(900); // longer than the draft delay
  await page.reload();
  const dlg = page.getByRole('dialog', { name: 'Restore unsaved changes?' });
  await dlg.getByRole('button', { name: 'Restore changes' }).click();
  await expect(page.locator('.lines-content .view-lines')).toContainText('# not saved yet');
  await expect(page.getByRole('status')).toHaveText('Unsaved changes');
});

test('theme and preferences persist and apply before first paint', async ({ page }) => {
  await page
    .getByRole('navigation', { name: 'App' })
    .getByRole('button', { name: 'Settings' })
    .click();
  await page.getByText('Studio Light').click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(255, 255, 255)');
  await page.getByRole('radio', { name: 'Compact' }).check({ force: true });

  // Block the app bundle on the next load: the cached theme must already be applied without it.
  await page.route('**/assets/*.js', (route) => route.abort());
  await page.goto('/');
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(255, 255, 255)');
  await page.unroute('**/assets/*.js');
  (page as Tracked).problems.length = 0; // the aborted requests are expected

  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await expect(page.locator('html')).toHaveAttribute('data-density', 'compact');
});

test('the theme editor previews live, saves a new theme, and cancel restores the saved one', async ({
  page,
}) => {
  await page
    .getByRole('navigation', { name: 'App' })
    .getByRole('button', { name: 'Settings' })
    .click();
  const accent = () =>
    page.evaluate(() =>
      getComputedStyle(document.documentElement).getPropertyValue('--viq-accent').trim(),
    );
  const original = await accent();

  // Editing shows in the whole app straight away.
  await page.getByRole('button', { name: 'Edit colours…' }).click();
  const editor = page.getByRole('region', { name: 'Theme editor' });
  await editor.getByLabel('Accent colour value').fill('#ff00aa');
  await expect.poll(accent).toBe('#ff00aa');

  // Cancel puts the saved theme back.
  await editor.getByRole('button', { name: 'Cancel' }).click();
  await expect.poll(accent).toBe(original);

  // A bad colour is not applied.
  await page.getByRole('button', { name: 'Edit colours…' }).click();
  await editor.getByLabel('Accent colour value').fill('not-a-colour');
  await expect(editor.getByLabel('Accent colour value')).toHaveAttribute('aria-invalid', 'true');
  expect(await accent()).toBe(original);

  // Save as a new theme: it is selected, listed, and survives a reload.
  await editor.getByLabel('Accent colour value').fill('#ff00aa');
  await editor.getByLabel('Theme name').fill('Hot pink');
  await editor.getByRole('button', { name: 'Save as a new theme' }).click();
  await expect(page.getByRole('radio', { name: /Hot pink/ })).toBeChecked();
  await expect.poll(accent).toBe('#ff00aa');
  await page.reload();
  await expect.poll(accent).toBe('#ff00aa');
  await expect(page.getByRole('radio', { name: /Hot pink/ })).toBeChecked();

  // Editing it again updates it in place.
  await page.getByRole('button', { name: 'Edit colours…' }).click();
  await editor.getByLabel('Accent colour value').fill('#00ffaa');
  await editor.getByRole('button', { name: 'Save changes' }).click();
  await expect.poll(accent).toBe('#00ffaa');
  await expect(page.getByRole('radio', { name: /Hot pink/ })).toHaveCount(1);
});

test('export then import produces an identical second project', async ({ page }) => {
  await createProject(page, 'Rover', 'drivetrain-basics');
  await page
    .getByRole('navigation', { name: 'Workspaces' })
    .getByRole('button', { name: 'Home' })
    .click();
  const download = page.waitForEvent('download');
  await menu(page, 'More actions for Rover', 'Export…');
  const file = await download;
  expect(file.suggestedFilename()).toBe('rover.viqproj');
  const path = await file.path();
  const bundle = JSON.parse(await readFile(path, 'utf8'));
  expect(bundle.format).toBe('viq-project-bundle');
  expect(bundle.contents['src/main.py']).toContain('drivetrain.drive_for(FORWARD, 200, MM)');

  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Import', exact: true }).click();
  await (await chooser).setFiles(path);
  await expect(page.getByRole('button', { name: 'Open Rover' })).toHaveCount(2);
});

test('a VEXcode IQ Python file opens as a project; a Blocks file is explained, not guessed', async ({
  page,
}) => {
  const vexcode = (mode: string) =>
    JSON.stringify({
      mode,
      textContent:
        '#region VEXcode Generated Robot Configuration\nfrom vex import *\nbrain=Brain()\n#endregion\nbrain.screen.print("From VEXcode")\n',
      textLanguage: 'python',
      platform: 'IQ',
      targetBrainGen: 'Second',
    });
  const chooseFile = async (name: string, text: string) => {
    const chooser = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: 'Import', exact: true }).click();
    await (
      await chooser
    ).setFiles({ name, mimeType: 'application/json', buffer: Buffer.from(text) });
  };

  await chooseFile('Practice run.iqblocks', vexcode('Blocks'));
  await expect(page.getByText('VEXcode Blocks projects cannot be opened here yet')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Open Practice run' })).toHaveCount(0);

  await chooseFile('Practice run.iqpython', vexcode('Text'));
  await page.getByRole('button', { name: 'Open Practice run' }).click();
  await expect(page.getByRole('textbox', { name: 'Editing src/main.py' })).toBeAttached({
    timeout: 15_000,
  });
  expect(await editorText(page)).toContain('From VEXcode');
});

test('delete asks for confirmation and removes the project for good', async ({ page }) => {
  await createProject(page, 'Temp');
  await page
    .getByRole('navigation', { name: 'Workspaces' })
    .getByRole('button', { name: 'Home' })
    .click();
  await menu(page, 'More actions for Temp', 'Delete…');
  await page
    .getByRole('dialog', { name: 'Delete project?' })
    .getByRole('button', { name: 'Cancel' })
    .click();
  await expect(page.getByRole('button', { name: 'Open Temp' })).toBeVisible();
  await menu(page, 'More actions for Temp', 'Delete…');
  await page
    .getByRole('dialog', { name: 'Delete project?' })
    .getByRole('button', { name: 'Delete project' })
    .click();
  await expect(page.getByText('Start your first robot program')).toBeVisible();
  await page.reload();
  await expect(page.getByText('Start your first robot program')).toBeVisible();
});

test('the command palette works from the keyboard', async ({ page }) => {
  await page.keyboard.press('ControlOrMeta+k');
  await page.getByRole('combobox', { name: 'Search commands' }).fill('go develop');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'No project open' })).toBeVisible();
  await expect(page).toHaveURL(/#\/develop$/);
});

test('the layout fits a small laptop and a narrow window without horizontal scrolling', async ({
  page,
}) => {
  await createProject(page, 'Rover');
  for (const size of [
    { width: 1024, height: 600 },
    { width: 640, height: 480 },
    { width: 375, height: 667 },
  ]) {
    await page.setViewportSize(size);
    for (const hash of ['home', 'develop', 'tools']) {
      await page.goto(`/#/${hash}`);
      await expect(page.locator('main')).toBeVisible();
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      expect(overflow, `${hash} at ${size.width}px`).toBeLessThanOrEqual(0);
    }
  }
});

test('Blocks Studio can be used from the keyboard alone', async ({ page }) => {
  await page.getByRole('button', { name: 'New Project' }).first().click();
  const dlg = page.getByRole('dialog', { name: 'New project' });
  await dlg.getByLabel('Project name').fill('Keys');
  await dlg.getByLabel('Template').selectOption('blocks-square');
  await dlg.getByRole('button', { name: 'Create project' }).click();
  await expect(page.locator('.blocklySvg').first()).toBeVisible();

  // Tab goes from the toolbar to the block categories, then into the blocks.
  await page.getByRole('button', { name: 'Hide details panel' }).focus();
  for (let i = 0; i < 2; i++) await page.keyboard.press('Tab');
  const focused = () =>
    page.evaluate(() => document.activeElement?.getAttribute('aria-label') ?? '');
  await expect.poll(focused).toContain('has input');

  // Arrow keys walk the blocks; T opens the categories; Enter takes a block from the list.
  await page
    .locator('.blocklySvg')
    .first()
    .click({ position: { x: 500, y: 450 } });
  await page.keyboard.press('ArrowDown');
  await expect.poll(focused).toContain('when started');
  await page.keyboard.press('t');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowRight');
  // The first Enter takes the block out of the list; the second drops it where it is offered.
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await expect(page.getByLabel('Generated Python')).toContainText('brain.screen.print', {
    timeout: 5_000,
  });

  // W goes back to the workspace; Delete removes the block that is selected there.
  await page.keyboard.press('w');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await expect.poll(focused).toContain('print');
  await page.keyboard.press('Delete');
  await expect(page.getByLabel('Generated Python')).not.toContainText('brain.screen.print');

  // The shortcuts are listed in a panel that Esc closes.
  const help = page.getByRole('button', { name: 'Keyboard shortcuts' });
  await help.click();
  await expect(page.getByRole('region', { name: 'Keyboard shortcuts' })).toContainText('Delete');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('region', { name: 'Keyboard shortcuts' })).toBeHidden();
  await expect(help).toBeFocused();
});

test('Flow Studio edits a flow chart and shows the Python it makes', async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.getByRole('button', { name: 'New Project' }).first().click();
  const dlg = page.getByRole('dialog', { name: 'New project' });
  await dlg.getByLabel('Project name').fill('Flow square');
  await dlg.getByLabel('Template').selectOption('flow-square');
  await dlg.getByRole('button', { name: 'Create project' }).click();

  const python = page.getByLabel('Generated Python');
  await expect(page.locator('.react-flow__node')).toHaveCount(6);
  await expect(python).toContainText('for repeat_count in range(4):');
  await expect(python).toContainText('drivetrain.drive_for(FORWARD, 200, MM)');

  // Change a number on a step.
  await page.getByLabel('Repeat: Times').fill('3');
  await expect(python).toContainText('range(3)');
  await expect(page.locator('.save-state')).toHaveText('Unsaved changes');

  // Add a step from the palette, then connect Print -> Wait by dragging.
  await page
    .getByRole('navigation', { name: 'Add a step' })
    .getByRole('button', { name: 'Wait', exact: true })
    .click();
  await expect(page.locator('.react-flow__node')).toHaveCount(7);
  const wait = page.locator('.react-flow__node').filter({ hasText: 'Seconds' });
  await page
    .locator('.react-flow__node[data-id="print"] .react-flow__handle.source')
    .dragTo(wait.locator('.react-flow__handle.target'));
  await expect(python).toContainText('wait(1, SECONDS)');
  await expect(python).toContainText('brain.screen.print("Done")');

  // Undo takes the connection back out.
  await page.getByRole('button', { name: /^Undo/ }).click();
  await expect(python).not.toContainText('wait(1, SECONDS)');

  // The same connection can be made without dragging, from the Steps list.
  await page.getByRole('tab', { name: 'Steps' }).click();
  await page.getByLabel('Print on Brain: then goes to').selectOption({ label: 'Wait' });
  await page.getByRole('tab', { name: 'Python' }).click();
  await expect(python).toContainText('wait(1, SECONDS)');

  // A step with nothing to run on says so, on the step and in Problems.
  await page
    .getByRole('navigation', { name: 'Add a step' })
    .getByRole('button', { name: 'Spin motor' })
    .click();
  await expect(page.getByRole('tab', { name: /Problems/ })).toBeVisible();
  await page.getByRole('tab', { name: /Problems/ }).click();
  await expect(page.locator('.problem-list')).toContainText('not connected to Start');

  // It survives a save made straight after an edit, and a reload.
  await expect(page.locator('.react-flow__node')).toHaveCount(8);
  await page.keyboard.press('ControlOrMeta+s');
  await expect(page.locator('.save-state')).toHaveText('Saved');
  await page.reload();
  await expect(page.locator('.react-flow__node')).toHaveCount(8);
  await expect(page.getByLabel('Generated Python')).toContainText('wait(1, SECONDS)');
});
