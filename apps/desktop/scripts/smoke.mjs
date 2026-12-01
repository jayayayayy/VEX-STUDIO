// Runs the desktop smoke test: starts the app in development mode with the
// self-test enabled, waits for its result file, prints it and exits non-zero on failure.
import { spawn } from 'node:child_process';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const result = join(homedir(), 'Documents', 'VEX IQ Studio', 'smoke-result.json');
rmSync(result, { force: true });
const config = JSON.stringify({ build: { devUrl: 'http://localhost:5174/?smoke' } });
const child = spawn('pnpm', ['tauri', 'dev', '--no-watch', '--config', config], {
  stdio: ['ignore', 'inherit', 'inherit'],
  detached: process.platform !== 'win32',
  shell: process.platform === 'win32',
});
const stop = () => {
  try {
    if (process.platform === 'win32') spawn('taskkill', ['/pid', String(child.pid), '/T', '/F']);
    else process.kill(-child.pid, 'SIGTERM');
  } catch {
    // already gone
  }
};
const deadline = Date.now() + Number(process.env.SMOKE_TIMEOUT_MS ?? 15 * 60_000);
const timer = setInterval(() => {
  const data = existsSync(result) ? JSON.parse(readFileSync(result, 'utf8') || '{}') : null;
  if (data?.finished) {
    clearInterval(timer);
    rmSync(result, { force: true });
    for (const s of data.steps)
      console.log(`${s.ok ? 'PASS' : 'FAIL'}  ${s.name}${s.detail ? `  — ${s.detail}` : ''}`);
    console.log(data.ok ? '\nDesktop smoke test passed.' : '\nDesktop smoke test FAILED.');
    stop();
    process.exit(data.ok ? 0 : 1);
  } else if (Date.now() > deadline || child.exitCode !== null) {
    clearInterval(timer);
    console.error(
      'Desktop smoke test did not finish.',
      data ? JSON.stringify(data.steps, null, 2) : 'No steps ran.',
    );
    stop();
    process.exit(1);
  }
}, 1000);
