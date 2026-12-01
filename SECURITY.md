# Security

## Reporting a vulnerability

Please do not open a public issue for a security problem. Use GitHub's private vulnerability reporting ("Report a vulnerability" on the repository's Security tab). Include steps to reproduce and the affected version.

The project is pre-release and maintained by volunteers; there is no guaranteed response time yet.

## Security model

VEX IQ Studio is a local-first application. It has no server, no accounts and makes no network requests of its own. The only outbound action is opening documentation links in your browser.

Everything loaded from outside the app is treated as untrusted:

| Input                   | Protection                                                                                                                                                                                              |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Imported project files  | Size limit, schema validation, strict file path rules (relative, no `..`, no reserved names, allowed extensions only). A valid import always gets a new id, so it cannot overwrite an existing project. |
| Theme files             | Size limit, schema validation, and a strict colour grammar. A theme value can only be a single hex, `rgb()` or `hsl()` colour, so it cannot carry other CSS or script.                                  |
| Stored settings         | Validated field by field; invalid values fall back to defaults.                                                                                                                                         |
| Python code in projects | Stored and displayed as text only. The app never executes it.                                                                                                                                           |

Desktop app:

- File access is restricted by `apps/desktop/src-tauri/capabilities/default.json` to `Documents/VEX IQ Studio`, the app's own config folder, and files the user picks in a native dialog. The desktop smoke test checks that access outside these is refused.
- Only `https` links to an allow-list of documentation hosts can be opened.
- A Content-Security-Policy forbids remote and inline scripts.
- There is no custom native (Rust) command surface; only official Tauri plugins are used.

Web app: production builds ship a Content-Security-Policy that allows scripts only from the app's own origin.

## Known gaps

- Release binaries are not code-signed or notarised yet.
- The dependency tree has not had a formal audit.

## VEX Events API key

Compete uses the user's own VEX Events API key. It is entered in Settings, checked against the API before saving, stored only in the app's local settings (browser storage on the web, the app's config folder on the desktop), and sent only to `https://events.vex.com` as a bearer token with credentials omitted. It is never written into projects, bundles or exports, and never committed to this repository. Both Content-Security-Policies allow `connect-src https://events.vex.com` and nothing else outside the app.

### VEX IQ Studio proxy

By default Compete reads VEX Events through a Cloudflare Worker
(`workers/vex-events-proxy`) that holds a VEX Events key as a Worker secret.
The apps carry only the proxy's address (`VITE_VEX_EVENTS_PROXY_URL`), never a
key. The proxy forwards only the read-only paths Compete uses, accepts only the
app's own origins, sends the key only to API v2 (not to the public world skills
list), normalises queries, and caches answers. The local copy of the key lives
in the git-ignored `.env.local` as `VEX_EVENTS_KEY` (no `VITE_` prefix, so Vite
never bundles it) and, for local runs, the git-ignored `.dev.vars`. A user's own
key in Settings bypasses the proxy and goes straight to events.vex.com. Unit
tests blank the proxy address and browser tests use a stand-in, so tests never
touch the real proxy or key.
