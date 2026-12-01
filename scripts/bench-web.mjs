// Measures web startup, project open and theme switch against the production
// build served by "pnpm preview:web". Prints medians over several runs.
// Usage: node scripts/bench-web.mjs [runs=7] [url=http://localhost:4173]
import { chromium } from '@playwright/test';

const runs = Number(process.argv[2] ?? 7);
const url = process.argv[3] ?? 'http://localhost:4173';
const median = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
const samples = {};
const add = (name, value) => (samples[name] ??= []).push(value);

const browser = await chromium.launch();
for (let i = 0; i < runs; i++) {
  // A new context has an empty cache and empty storage: a cold start.
  const context = await browser.newContext();
  const page = await context.newPage();
  const ready = () =>
    page.waitForFunction(() => window.__viqPerf?.()['projects-listed'] !== undefined);
  const marks = () => page.evaluate(() => window.__viqPerf());

  await page.goto(url);
  await ready();
  let m = await marks();
  add('cold: shell ready (ms)', m['shell-ready']);
  add('cold: projects listed (ms)', m['projects-listed']);

  await page.reload();
  await ready();
  m = await marks();
  add('warm: shell ready (ms)', m['shell-ready']);
  add('warm: projects listed (ms)', m['projects-listed']);

  await page.getByRole('button', { name: 'New Project' }).first().click();
  await page.getByLabel('Project name').fill('Bench');
  await page.getByRole('button', { name: 'Create project' }).click();
  const editorStart = await page.evaluate(() => performance.now());
  await page.locator('.monaco-editor .view-lines').waitFor();
  add(
    'editor ready after create (ms)',
    Math.round((await page.evaluate(() => performance.now())) - editorStart),
  );
  add('project open (ms)', (await marks())['project-open']);

  await page.keyboard.press('ControlOrMeta+k');
  await page.getByRole('combobox').fill('theme light');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.documentElement.dataset.theme === 'light');
  add('theme switch (ms)', (await marks())['theme-switch']);

  const heap = await page.evaluate(() => performance.memory?.usedJSHeapSize);
  if (heap) add('JS heap after use (MB)', Math.round((heap / 1048576) * 10) / 10);
  await context.close();
}
await browser.close();

console.log(`Median of ${runs} runs, headless Chromium, ${url}`);
for (const [name, values] of Object.entries(samples)) {
  console.log(
    `  ${name.padEnd(30)} ${median(values)}   (min ${Math.min(...values)}, max ${Math.max(...values)})`,
  );
}
