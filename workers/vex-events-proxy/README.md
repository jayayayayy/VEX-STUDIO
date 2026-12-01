# VEX Events proxy (Cloudflare Worker)

Lets everyone use **Compete** in VEX IQ Studio without their own VEX Events API
key, and without shipping a key inside the apps.

- The key is a **Worker secret** on Cloudflare. It is never in the apps, the
  repository, or this folder.
- Only the read-only requests Compete makes are forwarded (seasons, teams,
  events, rankings, matches, skills, awards, world skills). Anything else gets 404.
- Only VEX IQ Studio's own origins may call it (`ALLOWED_ORIGINS` in
  `wrangler.toml`); other websites get 403.
- Answers are cached at Cloudflare (1 minute for live event data, 5 minutes for
  team and event lists, 30 minutes for world skills, 6 hours for seasons), so
  many users cost few requests to VEX Events.
- Free plan limits: 100,000 requests a day, which is plenty here.

## Deploy (about 5 minutes)

You need a free Cloudflare account (https://dash.cloudflare.com/sign-up).
Run these from the repository root.

1. **Sign in** (opens your browser once):

   ```bash
   pnpm --filter @viq/vex-events-proxy exec wrangler login
   ```

2. **Deploy the Worker**:

   ```bash
   pnpm --filter @viq/vex-events-proxy run deploy
   ```

   It prints the Worker's address, e.g.
   `https://vex-iq-studio-events.<your-account>.workers.dev`.

3. **Store the key as a secret.** This reads `VEX_EVENTS_KEY` from `.env.local`
   and sends it to Cloudflare, so you never paste it anywhere:

   ```bash
   pnpm --filter @viq/vex-events-proxy run secret
   ```

4. **Check it**: open `https://<the address>/health` — it should say
   `{"ok":true,...}`.

5. **Point the apps at it.** In `.env.local`, set

   ```
   VITE_VEX_EVENTS_PROXY_URL=https://vex-iq-studio-events.<your-account>.workers.dev
   ```

   then restart `pnpm dev:desktop` / `pnpm dev:web`, or rebuild. The desktop
   app's security policy already allows any `*.workers.dev` address.

6. **If you host the web app somewhere**, add its address to `ALLOWED_ORIGINS`
   in `wrangler.toml` (comma-separated) and run step 2 again.

## Run it locally

```bash
pnpm --filter @viq/vex-events-proxy run dev
```

Starts the Worker on http://localhost:8787 with the key from `.env.local`
(written to the git-ignored `.dev.vars`). With
`VITE_VEX_EVENTS_PROXY_URL=http://localhost:8787` the apps use it.

## Changing or revoking the key

Make a new key on VEX Events, put it in `.env.local` as `VEX_EVENTS_KEY`, and run
step 3 again. The apps do not need rebuilding.

## Tests

`src/proxy.test.ts` covers forwarding, caching, refusing other sites, paths and
methods, CORS preflight, and error handling (`pnpm test` from the root).
