import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import type { Platform } from '@viq/platform';
import { mark } from './perf';
import { Shell } from './shell/Shell';
import { init, report, startup } from './state/actions';

/** Starts the shared application inside `el`, using the host's platform implementation. */
export async function mountApp(el: HTMLElement, platform: Platform): Promise<void> {
  mark('boot');
  await init(platform);
  createRoot(el).render(
    <StrictMode>
      <Shell />
    </StrictMode>,
  );
  // The project list is not needed to paint the shell, so it loads after the first render.
  startup().catch(report);
}

export { getMarks } from './perf';
export { APP_VERSION } from './version';
