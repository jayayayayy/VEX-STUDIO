import { useCallback, useEffect, useRef, useState } from 'react';
import {
  EventsApiError,
  createEventsClient,
  normalizeTeamNumber,
  type GradeLevel,
} from '@viq/vex-events';
import { navigate, toast, updateSettings } from '../../state/actions';
import { useApp, type CompeteRoute } from '../../state/store';
import { competeHash } from '../../state/compete-route';

/**
 * The VEX IQ Studio proxy (a Cloudflare Worker that holds a key), from
 * .env.local at build time. Everyone can use Compete through it without a key.
 */
export const PROXY_URL = (import.meta.env.VITE_VEX_EVENTS_PROXY_URL ?? '').trim();

/** Whether Compete can make requests (a personal key, or the proxy). */
export function useHasKey(): boolean {
  return useApp((s) => s.settings.eventsApiKey.trim() !== '') || PROXY_URL !== '';
}

/**
 * One client for the app. A personal key from Settings goes straight to VEX
 * Events; without one, requests go through the proxy. Read on every request,
 * so a change in Settings applies at once.
 */
let lastStaleNote = 0;
export const events = createEventsClient({
  apiKey: () => useApp.getState().settings.eventsApiKey,
  proxy: () => PROXY_URL,
  // Tell people once in a while, not on every request.
  onStale: () => {
    if (Date.now() - lastStaleNote < 120_000) return;
    lastStaleNote = Date.now();
    toast('VEX Events is busy, so some of this is the last data we had. Refresh in a minute.');
  },
});

export interface Loaded<T> {
  data: T | undefined;
  error: string | null;
  /** True when the failure is the key (missing or refused), so the view can offer Settings. */
  keyProblem: boolean;
  loading: boolean;
  /** True while a Refresh is fetching; the old data stays on screen meanwhile. */
  refreshing: boolean;
  /** When the shown data arrived. */
  updatedAt: number | null;
  /** Fetches again after forgetting every cached answer. */
  reload: () => void;
  /** Fetches again, keeping the cache except for what the caller forgot. */
  poll: () => void;
}

/**
 * Runs `load` when `key` changes and keeps the latest answer. An older request
 * that finishes late is ignored, so fast clicking never shows the wrong page.
 */
export function useLoad<T>(key: string | null, load: () => Promise<T>): Loaded<T> {
  const [state, setState] = useState<{
    key: string | null;
    data?: T | undefined;
    error: string | null;
    keyProblem: boolean;
    tick: number;
    at: number | null;
  }>({
    key: null,
    error: null,
    keyProblem: false,
    tick: -1,
    at: null,
  });
  const [tick, setTick] = useState(0);
  const loadRef = useRef(load);
  loadRef.current = load;
  const apiKey = useApp((s) => s.settings.eventsApiKey);

  useEffect(() => {
    if (key === null) return;
    let live = true;
    loadRef.current().then(
      (data) =>
        live && setState({ key, data, error: null, keyProblem: false, tick, at: Date.now() }),
      (err: unknown) => {
        if (!live) return;
        const kind = err instanceof EventsApiError ? err.kind : null;
        // A failed refresh keeps what is already on screen.
        setState((prev) => ({
          key,
          data: prev.key === key ? prev.data : undefined,
          error: err instanceof Error ? err.message : String(err),
          keyProblem: kind === 'no-key' || kind === 'unauthorized' || kind === 'proxy',
          tick,
          at: prev.key === key ? prev.at : null,
        }));
      },
    );
    return () => {
      live = false;
    };
  }, [key, tick, apiKey]);

  const reload = useCallback(() => {
    events.clearCache();
    setTick((t) => t + 1);
  }, []);

  const poll = useCallback(() => setTick((t) => t + 1), []);

  const current = state.key === key;
  return {
    data: current ? state.data : undefined,
    error: current ? state.error : null,
    keyProblem: current && state.keyProblem,
    loading: key !== null && (!current || (state.data === undefined && state.error === null)),
    refreshing: current && state.data !== undefined && state.tick !== tick,
    updatedAt: current ? state.at : null,
    reload,
    poll,
  };
}

/** The selected VIQRC season, defaulting to the newest one. */
export function useSeason(): {
  season: number | null;
  seasons: Loaded<Awaited<ReturnType<typeof events.seasons>>>;
} {
  const hasKey = useHasKey();
  const chosen = useApp((s) => s.compete.season);
  const seasons = useLoad(hasKey ? 'seasons' : null, () => events.seasons());
  return { season: chosen ?? seasons.data?.[0]?.id ?? null, seasons };
}

export function setSeason(season: number): void {
  const c = useApp.getState().compete;
  useApp.setState({ compete: { ...c, season } });
}

/** Shows a Compete page. It becomes a browser history entry, so Back and reload work. */
export function go(route: CompeteRoute): void {
  const c = useApp.getState().compete;
  const same = JSON.stringify(route) === JSON.stringify(c.route);
  if (!same) {
    useApp.setState({ compete: { ...c, route, back: [...c.back, c.route].slice(-30) } });
    const hash = competeHash(route);
    if (location.hash !== hash) history.pushState(null, '', hash);
  }
  if (useApp.getState().workspace !== 'compete') navigate('compete');
  document.getElementById('main')?.scrollTo?.({ top: 0 });
}

export function goBack(): void {
  if (useApp.getState().compete.back.length > 0) history.back();
}

/** Remembers the open tab of a team or event page in the address (no new history entry). */
export function setRouteTab(tab: string): void {
  const c = useApp.getState().compete;
  if (c.route.view !== 'team' && c.route.view !== 'event') return;
  const route = { ...c.route, tab };
  useApp.setState({ compete: { ...c, route } });
  history.replaceState(null, '', competeHash(route));
}

export const openTeam = (number: string) =>
  go({ view: 'team', number: normalizeTeamNumber(number) });
export const openEvent = (id: number) => go({ view: 'event', id });

export function isPinned(number: string): boolean {
  return useApp.getState().settings.myTeams.includes(normalizeTeamNumber(number));
}

export function togglePin(number: string): void {
  const n = normalizeTeamNumber(number);
  const mine = useApp.getState().settings.myTeams;
  updateSettings({ myTeams: mine.includes(n) ? mine.filter((t) => t !== n) : [...mine, n] });
}

/** The world skills grade list a team belongs to. */
export function gradeOf(grade: string | null | undefined): GradeLevel | null {
  if (!grade) return null;
  if (/elementary/i.test(grade)) return 'Elementary';
  if (/middle/i.test(grade)) return 'Middle School';
  return null;
}

/**
 * Every team's season skills score (driver + autonomous coding) by team id,
 * from both grades' world skills lists. Used as the starting point for
 * predictions and ratings. The lists are large, so callers should not wait on
 * them to show other data.
 */
export function useSeasonSkills(season: number | null | undefined): Loaded<Map<number, number>> {
  return useLoad(season ? `season-skills:${season}` : null, async () => {
    const lists = await Promise.all(
      (['Middle School', 'Elementary'] as const).map((g) =>
        events.worldSkills(season!, g).catch(() => []),
      ),
    );
    return new Map(lists.flat().map((w) => [w.team.id, w.scores.score]));
  });
}
