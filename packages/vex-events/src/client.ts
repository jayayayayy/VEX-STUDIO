import * as v from 'valibot';
import {
  Award,
  Event,
  Match,
  Page,
  Ranking,
  Season,
  Skill,
  Team,
  WorldSkill,
  type Award as AwardT,
  type Event as EventT,
  type Match as MatchT,
  type Ranking as RankingT,
  type Season as SeasonT,
  type Skill as SkillT,
  type Team as TeamT,
  type WorldSkill as WorldSkillT,
} from './schema';

/** RobotEvents moved here in 2026; robotevents.com/api/v2 now answers 404. */
export const EVENTS_API_BASE = 'https://events.vex.com/api/v2';
/** Where people create an API key (needs a VEX Events account). */
export const EVENTS_API_KEY_URL = 'https://events.vex.com/api/v2';
/** The VEX IQ Robotics Competition's program id in the API. */
export const VIQRC_PROGRAM_ID = 41;

const PER_PAGE = 250;
/** A list longer than this many pages is cut off rather than spending the rate limit. */
const MAX_PAGES = 8;
const CACHE_MS = 60_000;
/** An event that ended more than a day ago no longer changes much. */
const FINISHED_CACHE_MS = 6 * 3600_000;
const FINISHED_AFTER_MS = 36 * 3600_000;
/** Old answers kept to fall back on when VEX Events is limiting requests. */
const MAX_STALE = 400;
/** Seasons and world skills change slowly. */
const SLOW_CACHE_MS = 30 * 60_000;
/** Waits before retrying a rate-limited request. */
const RETRIES = [1500, 4000];

/** The world skills standings are served outside API v2, without a key. */
export const WORLD_SKILLS_BASE = 'https://events.vex.com/api';
export type GradeLevel = 'Elementary' | 'Middle School';

export type EventsErrorKind =
  'no-key' | 'unauthorized' | 'not-found' | 'rate-limited' | 'network' | 'bad-response' | 'proxy';

export class EventsApiError extends Error {
  constructor(
    readonly kind: EventsErrorKind,
    message: string,
  ) {
    super(message);
    this.name = 'EventsApiError';
  }
}

const MESSAGES: Record<EventsErrorKind, string> = {
  'no-key': 'Add your VEX Events API key in Settings to look up teams and events.',
  unauthorized: 'VEX Events did not accept the API key. Check it in Settings.',
  'not-found': 'VEX Events has no record of that.',
  'rate-limited': 'VEX Events is limiting requests right now. Try again in a minute.',
  network: 'Could not reach VEX Events. Check your internet connection.',
  'bad-response': 'VEX Events sent a response this app does not understand.',
  proxy:
    'The VEX IQ Studio connection to VEX Events is not working right now. Try again later, or add your own key in Settings.',
};

const FALLBACK = new Set<EventsErrorKind>(['rate-limited', 'network', 'proxy']);

type Query = Record<string, string | number | readonly (string | number)[] | undefined>;

export interface EventsClientOptions {
  /** Returns the current key, so a key changed in Settings is used at once. */
  apiKey: () => string;
  /**
   * A VEX IQ Studio proxy (Cloudflare Worker) that holds a key. Used when
   * `apiKey()` is empty; requests to it carry no key.
   */
  proxy?: () => string;
  fetch?: typeof globalThis.fetch;
  baseUrl?: string;
  now?: () => number;
  /** Waits before a retry; replaced in tests. */
  sleep?: (ms: number) => Promise<void>;
  /** Called when an old answer is shown because VEX Events could not give a new one. */
  onStale?: () => void;
}

/** Builds `path?a=1&b[]=2&b[]=3`. Array parameters use the API's `name[]` form. */
export function buildUrl(base: string, path: string, query: Query = {}): string {
  const params = new URLSearchParams();
  for (const [k, value] of Object.entries(query)) {
    if (value === undefined) continue;
    if (Array.isArray(value)) for (const item of value) params.append(`${k}[]`, String(item));
    else params.append(k, String(value));
  }
  const qs = params.toString();
  return `${base}${path}${qs ? `?${qs}` : ''}`;
}

export function createEventsClient(opts: EventsClientOptions) {
  const viaProxy = () => !opts.apiKey().trim() && Boolean(opts.proxy?.().trim());
  const proxyRoot = () => opts.proxy!().trim().replace(/\/+$/, '');
  const base = () => (viaProxy() ? `${proxyRoot()}/api/v2` : (opts.baseUrl ?? EVENTS_API_BASE));
  const worldBase = () => (viaProxy() ? `${proxyRoot()}/api` : WORLD_SKILLS_BASE);
  const doFetch = opts.fetch ?? ((...a: Parameters<typeof fetch>) => globalThis.fetch(...a));
  const now = opts.now ?? Date.now;
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const cache = new Map<string, { at: number; ttl: number; value: Promise<unknown> }>();
  /** The last good answer for each address, kept past its time for fallback. */
  const lastGood = new Map<string, unknown>();
  /** Events seen to have finished long ago, whose data can be kept for hours. */
  const finished = new Set<number>();
  const noteEvents = (list: readonly EventT[]) => {
    for (const e of list) {
      const end = Date.parse(e.end ?? '');
      if (Number.isFinite(end) && now() - end > FINISHED_AFTER_MS) finished.add(e.id);
    }
  };
  const ttlFor = (url: string, ttl: number): number => {
    const id = /\/events\/(\d+)\//.exec(url)?.[1];
    return id && finished.has(Number(id)) ? Math.max(ttl, FINISHED_CACHE_MS) : ttl;
  };

  async function raw(url: string, needsKey = true): Promise<unknown> {
    const key = opts.apiKey().trim();
    const proxied = viaProxy();
    if (needsKey && !key && !proxied) throw new EventsApiError('no-key', MESSAGES['no-key']);
    // The proxy adds its own key; a personal key goes straight to VEX Events.
    const auth = needsKey && !proxied;
    let res: Response | undefined;
    // A shared key can briefly run out of requests; wait and try again a couple of times.
    for (let attempt = 0; attempt <= RETRIES.length; attempt++) {
      try {
        // Without Accept: application/json a bad key is answered with a redirect to a login page.
        res = await doFetch(url, {
          headers: auth
            ? { Authorization: `Bearer ${key}`, Accept: 'application/json' }
            : { Accept: 'application/json' },
          credentials: 'omit',
          redirect: 'error',
        });
      } catch {
        throw new EventsApiError('network', MESSAGES.network);
      }
      if (res.status !== 429 || attempt === RETRIES.length) break;
      const after = Number(res.headers.get('Retry-After'));
      await sleep(after > 0 && after <= 30 ? after * 1000 : RETRIES[attempt]!);
    }
    res = res!;
    if (proxied && (res.status === 502 || res.status === 503 || res.status === 403))
      throw new EventsApiError('proxy', MESSAGES.proxy);
    if (res.status === 401 || res.status === 403)
      throw new EventsApiError('unauthorized', MESSAGES.unauthorized);
    if (res.status === 404) throw new EventsApiError('not-found', MESSAGES['not-found']);
    if (res.status === 429) throw new EventsApiError('rate-limited', MESSAGES['rate-limited']);
    if (!res.ok) throw new EventsApiError('network', `VEX Events answered ${res.status}.`);
    // The proxy sends its last good copy when VEX Events is limiting requests.
    if (res.headers.get('X-Proxy-Cache') === 'STALE') opts.onStale?.();
    try {
      return await res.json();
    } catch {
      throw new EventsApiError('bad-response', MESSAGES['bad-response']);
    }
  }

  /** Cached (a minute by default): views that ask for the same thing share one request. */
  function cached(url: string, ttl = CACHE_MS, auth = true): Promise<unknown> {
    const hit = cache.get(url);
    if (hit && now() - hit.at < hit.ttl) return hit.value;
    const value = raw(url, auth).then(
      (data) => {
        lastGood.delete(url);
        lastGood.set(url, data);
        // Forget the oldest answers so memory stays bounded.
        if (lastGood.size > MAX_STALE) lastGood.delete(lastGood.keys().next().value!);
        return data;
      },
      (err: unknown) => {
        // When VEX Events cannot answer, an old answer is better than an error.
        const old = err instanceof EventsApiError && FALLBACK.has(err.kind);
        if (old && lastGood.has(url)) {
          opts.onStale?.();
          return lastGood.get(url);
        }
        throw err;
      },
    );
    cache.set(url, { at: now(), ttl: ttlFor(url, ttl), value });
    value.catch(() => cache.delete(url));
    return value;
  }

  function parse<T extends v.GenericSchema>(schema: T, data: unknown): v.InferOutput<T> {
    const res = v.safeParse(schema, data);
    if (!res.success) throw new EventsApiError('bad-response', MESSAGES['bad-response']);
    return res.output;
  }

  async function one<T extends v.GenericSchema>(
    schema: T,
    path: string,
    query?: Query,
    ttl?: number,
  ) {
    const out = parse(schema, await cached(buildUrl(base(), path, query), ttl));
    if (path.startsWith('/events/')) noteEvents([out as unknown as EventT]);
    return out;
  }

  /** Every page of a list, up to MAX_PAGES. */
  async function all<T extends v.GenericSchema>(
    item: T,
    path: string,
    query: Query = {},
    ttl?: number,
  ): Promise<v.InferOutput<T>[]> {
    const pageSchema = Page(item);
    const out: v.InferOutput<T>[] = [];
    for (let page = 1; page <= MAX_PAGES; page++) {
      const res = parse(
        pageSchema,
        await cached(buildUrl(base(), path, { ...query, per_page: PER_PAGE, page }), ttl),
      );
      out.push(...(res.data as v.InferOutput<T>[]));
      if (path === '/events' || path.endsWith('/events')) noteEvents(res.data as EventT[]);
      if (res.meta.current_page >= res.meta.last_page) break;
    }
    return out;
  }

  return {
    /** VIQRC seasons, newest first. */
    seasons: async (): Promise<SeasonT[]> =>
      (await all(Season, '/seasons', { program: [VIQRC_PROGRAM_ID] }, SLOW_CACHE_MS)).sort(
        (a, b) => (b.years_start ?? 0) - (a.years_start ?? 0) || b.id - a.id,
      ),
    /** A VIQRC team by its number, e.g. "1234A". Null when there is none. */
    findTeam: async (number: string): Promise<TeamT | null> => {
      const list = await all(Team, '/teams', {
        number: [number.trim().toUpperCase()],
        program: [VIQRC_PROGRAM_ID],
      });
      return list[0] ?? null;
    },
    team: (id: number): Promise<TeamT> => one(Team, `/teams/${id}`),
    teamEvents: (id: number, season: number): Promise<EventT[]> =>
      all(Event, `/teams/${id}/events`, { season: [season] }),
    teamMatches: (id: number, season: number): Promise<MatchT[]> =>
      all(Match, `/teams/${id}/matches`, { season: [season] }),
    teamRankings: (id: number, season: number): Promise<RankingT[]> =>
      all(Ranking, `/teams/${id}/rankings`, { season: [season] }),
    teamSkills: (id: number, season: number): Promise<SkillT[]> =>
      all(Skill, `/teams/${id}/skills`, { season: [season] }),
    teamAwards: (id: number, season: number): Promise<AwardT[]> =>
      all(Award, `/teams/${id}/awards`, { season: [season] }),
    event: (id: number): Promise<EventT> => one(Event, `/events/${id}`),
    /** An event by its code, e.g. "RE-VIQRC-26-4654". Null when there is none. */
    findEvent: async (sku: string): Promise<EventT | null> => {
      const list = await all(Event, '/events', { sku: [sku.trim().toUpperCase()] });
      return list[0] ?? null;
    },
    /** VIQRC events in a season, optionally only those starting in a date range. */
    events: (season: number, range: { start?: string; end?: string } = {}): Promise<EventT[]> =>
      all(Event, '/events', { season: [season], start: range.start, end: range.end }),
    eventTeams: (id: number): Promise<TeamT[]> => all(Team, `/events/${id}/teams`),
    divisionMatches: (id: number, division: number): Promise<MatchT[]> =>
      all(Match, `/events/${id}/divisions/${division}/matches`),
    divisionRankings: (id: number, division: number): Promise<RankingT[]> =>
      all(Ranking, `/events/${id}/divisions/${division}/rankings`),
    finalistRankings: (id: number, division: number): Promise<RankingT[]> =>
      all(Ranking, `/events/${id}/divisions/${division}/finalistRankings`),
    eventSkills: (id: number): Promise<SkillT[]> => all(Skill, `/events/${id}/skills`),
    eventAwards: (id: number): Promise<AwardT[]> => all(Award, `/events/${id}/awards`),
    /** VIQRC events in a season with filters, e.g. by level ("Signature") or region ("Ohio"). */
    findEvents: (
      season: number,
      f: { start?: string; end?: string; level?: string; region?: string } = {},
    ): Promise<EventT[]> =>
      all(Event, '/events', {
        season: [season],
        start: f.start,
        end: f.end,
        level: f.level ? [f.level] : undefined,
        region: f.region || undefined,
      }),
    /**
     * The world skills standings for a season and grade (no key needed). This
     * list is not part of API v2 and is larger (about 1 MB), so it is cached
     * for half an hour.
     */
    worldSkills: async (season: number, grade: GradeLevel): Promise<WorldSkillT[]> => {
      const url = buildUrl(worldBase(), `/seasons/${season}/skills`, {
        post_season: 0,
        grade_level: grade,
      });
      return parse(v.array(WorldSkill), await cached(url, SLOW_CACHE_MS, false));
    },
    /** Forgets cached answers, e.g. for a manual refresh. */
    clearCache: () => cache.clear(),
    /** Forgets one event's cached lists only, so a live update asks for nothing else. */
    forgetEvent: (id: number) => {
      for (const url of cache.keys()) if (url.includes(`/events/${id}/`)) cache.delete(url);
    },
  };
}

export type EventsClient = ReturnType<typeof createEventsClient>;
