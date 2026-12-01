// Runs the proxy locally with the key from the repository's .env.local.
// Wrangler reads local secrets from .dev.vars (git-ignored), written here.
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const key =
  readFileSync(`${root}.env.local`, 'utf8')
    .match(/^VEX_EVENTS_KEY=(.+)$/m)?.[1]
    ?.trim() ?? '';
if (!key) {
  console.error('No VEX_EVENTS_KEY= line in .env.local. Add your key there first.');
  process.exit(1);
}
writeFileSync(new URL('../.dev.vars', import.meta.url), `VEX_EVENTS_KEY=${key}\n`, { mode: 0o600 });
const child = spawn(
  'pnpm',
  ['exec', 'wrangler', 'dev', '--port', '8787', ...process.argv.slice(2)],
  {
    stdio: 'inherit',
    shell: process.platform === 'win32',
  },
);
child.on('exit', (code) => process.exit(code ?? 0));
