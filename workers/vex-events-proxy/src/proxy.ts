/**
 * The proxy's logic, free of Cloudflare specifics so it can be unit-tested.
 *
 * It forwards read-only VEX Events requests that VEX IQ Studio makes, adds the
 * key (a Worker secret), and caches answers so that many users cost few
 * upstream requests. Anything else is refused.
 */

export const UPSTREAM = 'https://events.vex.com';

/** How long the backup copy of an answer lives, used only when VEX Events cannot answer. */
const STALE_SECONDS = 7 * 24 * 3600;
const staleKey = (upstream: string) => `${upstream}#backup`;

export interface Env {
  /** The VEX Events API key (set with `wrangler secret put VEX_EVENTS_KEY`). */
  VEX_EVENTS_KEY?: string;
  /** Comma-separated browser origins allowed to call the proxy. */
  ALLOWED_ORIGINS?: string;
}

export interface CacheLike {
  match(key: string): Promise<Response | undefined>;
  put(key: string, res: Response): Promise<void>;
}

export interface Deps {
  fetch: (url: string, init: RequestInit) => Promise<Response>;
  cache: CacheLike;
  /** Lets cache writes finish after the response is sent (ctx.waitUntil). */
  waitUntil: (p: Promise<unknown>) => void;
}

/** Paths the app uses. Seasons, teams and events, and the world skills list. */
const ALLOWED: { re: RegExp; ttl: number }[] = [
  // Live event data: matches, rankings, skills, awards change during an event.
  {
    re: /^\/api\/v2\/events\/\d+\/(divisions\/\d+\/(matches|rankings|finalistRankings)|skills|awards)$/,
    ttl: 60,
  },
  { re: /^\/api\/v2\/teams\/\d+\/(events|matches|rankings|skills|awards)$/, ttl: 300 },
  { re: /^\/api\/v2\/(events|teams)(\/\d+(\/teams)?)?$/, ttl: 300 },
  { re: /^\/api\/v2\/seasons$/, ttl: 6 * 3600 },
  { re: /^\/api\/seasons\/\d+\/skills$/, ttl: 30 * 60 },
];

/** Query keys the app sends; anything else is dropped so the cache is not split by junk. */
const QUERY_KEYS = new Set([
  'page',
  'per_page',
  'program[]',
  'season[]',
  'number[]',
  'sku[]',
  'level[]',
  'region',
  'start',
  'end',
  'post_season',
  'grade_level',
]);

/**
 * What browsers are told. The shared copy at Cloudflare keeps its TTL, but
 * browsers must ask again each time: the app has its own short cache, and a
 * second browser-side copy would make Refresh replay old results.
 */
const BROWSER_CACHE = 'no-store';

function originsOf(env: Env): string[] {
  return (env.ALLOWED_ORIGINS ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

function cors(origin: string | null, env: Env): Record<string, string> {
  if (!origin || !originsOf(env).includes(origin)) return {};
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Access-Control-Allow-Headers': 'Accept',
    'Access-Control-Max-Age': '86400',
    'Access-Control-Expose-Headers': 'X-Proxy-Cache',
    Vary: 'Origin',
  };
}

function json(status: number, body: unknown, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  });
}

export async function handle(req: Request, env: Env, deps: Deps): Promise<Response> {
  const url = new URL(req.url);
  const origin = req.headers.get('Origin');
  const corsHeaders = cors(origin, env);

  if (url.pathname === '/' || url.pathname === '/health') {
    return json(200, { ok: true, service: 'vex-iq-studio-events' }, corsHeaders);
  }
  // Only the app's own pages may use the proxy from a browser.
  if (!origin || !corsHeaders['Access-Control-Allow-Origin']) {
    return json(403, { message: 'This proxy only serves VEX IQ Studio.' });
  }
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders });
  if (req.method !== 'GET') return json(405, { message: 'Only GET is allowed.' }, corsHeaders);

  const rule = ALLOWED.find((r) => r.re.test(url.pathname));
  if (!rule) return json(404, { message: 'Not available through this proxy.' }, corsHeaders);
  if (!env.VEX_EVENTS_KEY) {
    return json(503, { message: 'The proxy has no VEX Events key yet.' }, corsHeaders);
  }

  // Normalise the query so equal requests share a cache entry.
  const params = [...url.searchParams.entries()]
    .filter(([k]) => QUERY_KEYS.has(k))
    .sort(([a, x], [b, y]) => a.localeCompare(b) || x.localeCompare(y));
  const qs = new URLSearchParams(params).toString();
  const upstream = `${UPSTREAM}${url.pathname}${qs ? `?${qs}` : ''}`;

  const hit = await deps.cache.match(upstream);
  if (hit) {
    const res = new Response(hit.body, hit);
    for (const [k, v] of Object.entries(corsHeaders)) res.headers.set(k, v);
    res.headers.set('X-Proxy-Cache', 'HIT');
    res.headers.set('Cache-Control', BROWSER_CACHE);
    return res;
  }

  /** The last good answer, when VEX Events is busy or down: old data beats an error. */
  const backup = async (): Promise<Response | null> => {
    const old = await deps.cache.match(staleKey(upstream));
    if (!old) return null;
    const res = new Response(old.body, old);
    for (const [k, v] of Object.entries(corsHeaders)) res.headers.set(k, v);
    res.headers.set('X-Proxy-Cache', 'STALE');
    res.headers.set('Cache-Control', BROWSER_CACHE);
    return res;
  };

  let up: Response;
  try {
    up = await deps.fetch(upstream, {
      headers: {
        Accept: 'application/json',
        // The world skills list is public; the key goes only to API v2.
        ...(url.pathname.startsWith('/api/v2/')
          ? { Authorization: `Bearer ${env.VEX_EVENTS_KEY}` }
          : {}),
      },
      redirect: 'manual',
    });
  } catch {
    return (await backup()) ?? json(502, { message: 'Could not reach VEX Events.' }, corsHeaders);
  }

  // A refused key is the proxy's problem, not the user's: say so plainly.
  if (up.status === 401 || up.status === 403 || (up.status >= 300 && up.status < 400)) {
    return json(502, { message: 'VEX Events refused the proxy key.' }, corsHeaders);
  }
  if (up.status === 429 || up.status >= 500) {
    const old = await backup();
    if (old) return old;
  }
  if (up.status === 429) {
    const retry = up.headers.get('Retry-After');
    return json(
      429,
      { message: 'VEX Events is busy.' },
      {
        ...corsHeaders,
        ...(retry ? { 'Retry-After': retry } : {}),
      },
    );
  }
  if (!up.ok) return json(up.status, { message: `VEX Events answered ${up.status}.` }, corsHeaders);

  const body = await up.text();
  const headers = {
    'Content-Type': 'application/json',
    'Cache-Control': `public, max-age=${rule.ttl}`,
  };
  deps.waitUntil(deps.cache.put(upstream, new Response(body, { status: 200, headers })));
  deps.waitUntil(
    deps.cache.put(
      staleKey(upstream),
      new Response(body, {
        status: 200,
        headers: { ...headers, 'Cache-Control': `public, max-age=${STALE_SECONDS}` },
      }),
    ),
  );
  return new Response(body, {
    status: 200,
    headers: {
      ...headers,
      ...corsHeaders,
      'Cache-Control': BROWSER_CACHE,
      'X-Proxy-Cache': 'MISS',
    },
  });
}
