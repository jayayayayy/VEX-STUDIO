import { useEffect, useRef, useState } from 'react';

/** How often a live event checks for new results. The server keeps answers this long. */
export const LIVE_REFRESH_MS = 60_000;

/**
 * Calls `refresh` every minute while `active`. It waits while the window is
 * hidden, and catches up as soon as it is shown again or the network returns.
 * Returns when the next check is due, or null when none is planned.
 */
export function useLiveRefresh(active: boolean, refresh: () => void): number | null {
  const [due, setDue] = useState<number | null>(null);
  const latest = useRef(refresh);
  latest.current = refresh;
  useEffect(() => {
    if (!active) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let last = Date.now();
    const schedule = () => {
      clearTimeout(timer);
      const at = last + LIVE_REFRESH_MS;
      setDue(at);
      timer = setTimeout(run, Math.max(0, at - Date.now()));
    };
    const run = () => {
      if (document.visibilityState === 'hidden') {
        setDue(null);
        return;
      }
      last = Date.now();
      latest.current();
      schedule();
    };
    const onVisible = () => {
      if (document.visibilityState === 'hidden') return;
      if (Date.now() - last >= LIVE_REFRESH_MS) run();
      else schedule();
    };
    schedule();
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', run);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', run);
      setDue(null);
    };
  }, [active]);
  return due;
}

/** "next check in 42 s", counting down on its own so the page around it stays still. */
export function NextCheck({ due }: { due: number | null }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (due === null) return;
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [due]);
  if (due === null) return null;
  const seconds = Math.max(0, Math.ceil((due - now) / 1000));
  return (
    <span className="muted small next-check" aria-hidden="true">
      · next check in {seconds} s
    </span>
  );
}
