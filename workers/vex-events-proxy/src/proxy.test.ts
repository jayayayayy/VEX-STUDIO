import { describe, expect, it, vi } from 'vitest';
import { handle, type CacheLike, type Env } from './proxy';

const ENV: Env = {
  VEX_EVENTS_KEY: 'secret-key',
  ALLOWED_ORIGINS: 'http://localhost:5173,tauri://localhost',
};

function memoryCache(): CacheLike & { store: Map<string, Response> } {
  const store = new Map<string, Response>();
  return {
    store,
    match: async (k) => store.get(k)?.clone(),
    put: async (k, r) => void store.set(k, r),
  };
}

function setup(upstream: (url: string, init: RequestInit) => Promise<Response>) {
  const cache = memoryCache();
  const pending: Promise<unknown>[] = [];
  const fetch = vi.fn(upstream);
  const call = async (path: string, init: RequestInit & { origin?: string | null } = {}) => {
    const headers = new Headers(init.headers);
    if (init.origin !== null) headers.set('Origin', init.origin ?? 'http://localhost:5173');
    const res = await handle(
      new Request(`https://proxy.example${path}`, { ...init, headers }),
      ENV,
      {
        fetch,
        cache,
        waitUntil: (p) => pending.push(p),
      },
    );
    await Promise.all(pending);
    return res;
  };
  return { call, fetch, cache };
}

const ok = (body: unknown) => async () =>
  new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });

describe('VEX Events proxy', () => {
  it('forwards app requests with the secret key and allows the app origin', async () => {
    const { call, fetch } = setup(ok({ data: [1] }));
    const res = await call('/api/v2/teams?number[]=1234A&program[]=41');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ data: [1] });
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('http://localhost:5173');
    const [url, init] = fetch.mock.calls[0]!;
    expect(url).toBe('https://events.vex.com/api/v2/teams?number%5B%5D=1234A&program%5B%5D=41');
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer secret-key');
  });

  it('never sends the key to the public world skills list', async () => {
    const { call, fetch } = setup(ok([]));
    await call('/api/seasons/203/skills?post_season=0&grade_level=Middle%20School');
    expect(
      (fetch.mock.calls[0]![1].headers as Record<string, string>).Authorization,
    ).toBeUndefined();
  });

  it('caches answers so repeated questions cost one upstream request', async () => {
    const { call, fetch } = setup(ok({ data: [] }));
    const a = await call('/api/v2/seasons?program[]=41&page=1');
    // Same question with the parameters in another order and an unknown extra.
    const b = await call('/api/v2/seasons?page=1&program[]=41&utm=x');
    expect(a.headers.get('X-Proxy-Cache')).toBe('MISS');
    expect(b.headers.get('X-Proxy-Cache')).toBe('HIT');
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(b.headers.get('Access-Control-Allow-Origin')).toBe('http://localhost:5173');
    // Browsers must not keep their own copy, or Refresh would replay it.
    expect(a.headers.get('Cache-Control')).toBe('no-store');
    expect(b.headers.get('Cache-Control')).toBe('no-store');
  });

  it('refuses other sites, other paths and other methods', async () => {
    const { call, fetch } = setup(ok({}));
    expect((await call('/api/v2/teams', { origin: 'https://evil.example' })).status).toBe(403);
    expect((await call('/api/v2/teams', { origin: null })).status).toBe(403);
    expect((await call('/api/v2/users/me')).status).toBe(404);
    expect((await call('/auth/login')).status).toBe(404);
    expect((await call('/api/v2/teams', { method: 'POST' })).status).toBe(405);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('answers CORS preflight for the app', async () => {
    const { call } = setup(ok({}));
    const res = await call('/api/v2/teams', { method: 'OPTIONS', origin: 'tauri://localhost' });
    expect(res.status).toBe(204);
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('tauri://localhost');
  });

  it('reports a refused key as a proxy problem and passes busy signals on', async () => {
    const refused = setup(async () => new Response('{}', { status: 401 }));
    const r = await refused.call('/api/v2/seasons');
    expect(r.status).toBe(502);
    expect(await r.json()).toEqual({ message: 'VEX Events refused the proxy key.' });
    const busy = setup(
      async () => new Response('{}', { status: 429, headers: { 'Retry-After': '3' } }),
    );
    const b = await busy.call('/api/v2/seasons');
    expect(b.status).toBe(429);
    expect(b.headers.get('Retry-After')).toBe('3');
    expect(busy.cache.store.size).toBe(0);
  });

  it('says so when no key has been set', async () => {
    const { fetch } = setup(ok({}));
    const res = await handle(
      new Request('https://proxy.example/api/v2/seasons', {
        headers: { Origin: 'http://localhost:5173' },
      }),
      { ALLOWED_ORIGINS: ENV.ALLOWED_ORIGINS },
      { fetch, cache: memoryCache(), waitUntil: () => undefined },
    );
    expect(res.status).toBe(503);
  });

  it('serves the last good answer when VEX Events is rate limiting or down', async () => {
    let calls = 0;
    const { call, cache } = setup(async () => {
      calls++;
      if (calls === 1)
        return new Response('{"data":["fresh"]}', {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      return new Response('slow down', { status: calls === 2 ? 429 : 503 });
    });
    const path = '/api/v2/events/5/skills';
    expect((await call(path)).status).toBe(200);
    // The short-lived copy expires; the backup copy stays.
    for (const k of [...cache.store.keys()]) if (!k.endsWith('#backup')) cache.store.delete(k);
    const limited = await call(path);
    expect(limited.status).toBe(200);
    expect(limited.headers.get('X-Proxy-Cache')).toBe('STALE');
    expect(await limited.json()).toEqual({ data: ['fresh'] });
    const down = await call(path);
    expect(down.headers.get('X-Proxy-Cache')).toBe('STALE');
  });

  it('still says so when there is nothing to fall back on', async () => {
    const { call } = setup(async () => new Response('x', { status: 429 }));
    expect((await call('/api/v2/events/6/skills')).status).toBe(429);
  });
});
