# Contributing

Thank you for helping. This project values small, tested, understandable changes.

## Before you start

1. Read [docs/architecture/overview.md](docs/architecture/overview.md).
2. Set up your machine with [docs/development/setup.md](docs/development/setup.md).
3. For anything larger than a bug fix, open an issue first so the approach can be agreed.

## Scope rules

The product is built in tiers. Only Tier 1 is in active development (see the architecture review).

- Do not add Tier 2 or Tier 3 features (competition data, Mission Builder, Robot Designer, AI, Git, simulation) without an approved issue.
- Do not add screens for features that do not work yet.
- Do not add VEX commands that are not in the official reference at <https://api.vex.com/iq2/>. Link the page you used.
- Do not claim hardware control or VEXcode compatibility that has not been verified.

## Code rules

- TypeScript strict mode. No `any` without a comment explaining why.
- Shared code (`packages/*`, `apps/web`) must run in a plain browser. Tauri may only be imported in `apps/desktop`; lint enforces this.
- The shared app reaches storage and the host only through the `Platform` interface.
- Treat project files, theme files and anything imported as untrusted: validate before use.
- Colours come from theme tokens (`--viq-*`), never hard-coded in components.
- Every dependency needs a reason. Check its licence and its size before adding it.
- Heavy features load lazily. Check `pnpm size` before and after your change.

## Before opening a pull request

```bash
pnpm check
```

```bash
pnpm e2e
```

`pnpm check` runs type checking, lint, unit tests, the web build and the bundle report. If you touched `apps/desktop` or `packages/platform/src/fs`, also run the desktop smoke test:

```bash
pnpm --filter @viq/desktop smoke
```

New behaviour needs a test. A bug fix needs a test that fails without the fix.

## Commit and pull request style

- One logical change per pull request.
- Describe what changed and why, and how you tested it.
- Update `CHANGELOG.md` and the docs when behaviour changes.
