import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

// The Content-Security-Policy for the desktop app is set in src-tauri/tauri.conf.json.
export default defineConfig({
  // One .env.local at the repository root serves both apps.
  envDir: fileURLToPath(new URL('../..', import.meta.url)),
  plugins: [react()],
  clearScreen: false,
  build: { target: 'es2022', sourcemap: false, chunkSizeWarningLimit: 4000 },
  server: { port: 5174, strictPort: true },
});
