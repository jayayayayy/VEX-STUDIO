import '@viq/app/styles.css';
import { mountApp } from '@viq/app';
import { createDesktopPlatform } from './tauri-platform';

// On macOS the window's title bar is drawn by the app, with the traffic lights over the sidebar.
if (/Mac/.test(navigator.userAgent)) document.documentElement.dataset.titlebar = 'overlay';

const platform = createDesktopPlatform();
void mountApp(document.getElementById('root')!, platform);

// Development builds can run a self-test of real file access: `pnpm --filter @viq/desktop smoke`.
if (import.meta.env.DEV && new URLSearchParams(location.search).has('smoke')) {
  void import('./smoke').then((m) => m.runSmoke(platform));
}
