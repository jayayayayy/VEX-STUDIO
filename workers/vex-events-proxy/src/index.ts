import { handle, type Env } from './proxy';

/** Cloudflare Worker entry point. The logic lives in proxy.ts. */
export default {
  async fetch(
    req: Request,
    env: Env,
    ctx: { waitUntil(p: Promise<unknown>): void },
  ): Promise<Response> {
    // The Workers runtime provides a shared HTTP cache at caches.default.
    const cache = (globalThis as unknown as { caches: { default: Cache } }).caches.default;
    return handle(req, env, {
      fetch: (url, init) => fetch(url, init),
      cache: {
        match: (key) => cache.match(key),
        put: (key, res) => cache.put(key, res),
      },
      waitUntil: (p) => ctx.waitUntil(p),
    });
  },
};
