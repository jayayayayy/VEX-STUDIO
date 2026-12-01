// Reports the size of the production web bundle, raw and gzipped.
// Usage: node scripts/bundle-report.mjs [--json]
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const dist = fileURLToPath(new URL('../apps/web/dist/', import.meta.url));
const walk = (dir) =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path) : [path];
  });

let files;
try {
  files = walk(dist);
} catch {
  console.error('No build found. Run "pnpm build:web" first.');
  process.exit(1);
}

const html = readFileSync(join(dist, 'index.html'), 'utf8');
const rows = files
  .map((path) => {
    const buf = readFileSync(path);
    const name = relative(dist, path);
    // "initial" = referenced directly by index.html, so it is downloaded before anything renders.
    return {
      name,
      raw: buf.length,
      gzip: gzipSync(buf).length,
      initial: name === 'index.html' || html.includes(name),
    };
  })
  .sort((a, b) => b.raw - a.raw);

const sum = (list, key) => list.reduce((n, r) => n + r[key], 0);
const kb = (n) => (n / 1024).toFixed(1).padStart(8) + ' kB';
const initial = rows.filter((r) => r.initial);
const summary = {
  total: { raw: sum(rows, 'raw'), gzip: sum(rows, 'gzip') },
  initial: { raw: sum(initial, 'raw'), gzip: sum(initial, 'gzip') },
  files: rows,
};

if (process.argv.includes('--json')) {
  console.log(JSON.stringify(summary, null, 2));
} else {
  console.log('file'.padEnd(40) + '       raw        gzip');
  for (const r of rows)
    console.log((r.initial ? '* ' : '  ') + r.name.padEnd(38) + kb(r.raw) + kb(r.gzip));
  console.log('-'.repeat(62));
  console.log('  initial load (*)'.padEnd(40) + kb(summary.initial.raw) + kb(summary.initial.gzip));
  console.log('  everything'.padEnd(40) + kb(summary.total.raw) + kb(summary.total.gzip));
}
