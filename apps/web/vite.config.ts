import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv, type Plugin } from 'vite';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));

/** The proxy's origin, so the security policy allows exactly that host. */
function proxyOrigin(mode: string): string {
  const url =
    loadEnv(mode, ROOT, 'VITE_').VITE_VEX_EVENTS_PROXY_URL ?? process.env.VITE_VEX_EVENTS_PROXY_URL;
  try {
    return url ? new URL(url).origin : '';
  } catch {
    return '';
  }
}

const cspFor = (proxy: string) =>
  [
    "default-src 'self'",
    "script-src 'self'",
    // The theme is applied by writing generated CSS into a <style> element.
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    // The code editor's icon font and its background worker.
    "font-src 'self' data:",
    "worker-src 'self' blob:",
    // Competition data from VEX Events (Compete workspace).
    `connect-src 'self' https://events.vex.com${proxy ? ` ${proxy}` : ''}`,
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
  ].join('; ');

/** Adds a strict Content-Security-Policy to production builds. Dev needs inline scripts for hot reload. */
function csp(mode: string): Plugin {
  return {
    name: 'viq-csp',
    apply: 'build',
    transformIndexHtml: () => [
      {
        tag: 'meta',
        attrs: { 'http-equiv': 'Content-Security-Policy', content: cspFor(proxyOrigin(mode)) },
        injectTo: 'head-prepend',
      },
    ],
  };
}

export default defineConfig(({ mode }) => ({
  // One .env.local at the repository root serves both apps.
  envDir: ROOT,
  plugins: [react(), csp(mode)],
  // The code editor chunk (Monaco) is about 3.5 MB and loads only when a file is opened.
  build: { target: 'es2022', sourcemap: false, chunkSizeWarningLimit: 4000 },
  server: { port: 5173, strictPort: true },
}));
