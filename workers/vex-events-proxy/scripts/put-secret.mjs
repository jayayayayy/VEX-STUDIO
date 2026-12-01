// Stores the VEX Events key as the Worker secret VEX_EVENTS_KEY.
// Reads VEX_EVENTS_KEY from the repository's .env.local and pipes it to
// `wrangler secret put`, so the key is never typed or printed.
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const envFile = fileURLToPath(new URL('../../../.env.local', import.meta.url));
let key = '';
try {
  key =
    readFileSync(envFile, 'utf8')
      .match(/^VEX_EVENTS_KEY=(.+)$/m)?.[1]
      ?.trim() ?? '';
} catch {
  // handled below
}
if (!key) {
  console.error('No VEX_EVENTS_KEY= line in .env.local. Add your key there first.');
  process.exit(1);
}
const child = spawn('pnpm', ['exec', 'wrangler', 'secret', 'put', 'VEX_EVENTS_KEY'], {
  stdio: ['pipe', 'inherit', 'inherit'],
  shell: process.platform === 'win32',
});
child.stdin.end(key);
child.on('exit', (code) => process.exit(code ?? 1));
