import * as v from 'valibot';
import { APP_TOKENS, EDITOR_TOKENS, type AppToken, type EditorToken } from './tokens';

export const THEME_FORMAT = 'viq-theme';
export const THEME_FORMAT_VERSION = 1;
/** Imported theme files larger than this are rejected before parsing. */
export const MAX_THEME_BYTES = 64 * 1024;

const NUM = String.raw`-?\d{1,3}(?:\.\d{1,4})?`;
const SEP = String.raw`\s*[,\s]\s*`;
const ALPHA = String.raw`(?:\s*[,/]\s*(?:0|1|0?\.\d{1,4}|\d{1,3}%))?`;

/**
 * The only colour syntaxes a theme may use. Anything else (including `url()`,
 * `var()`, `calc()`, keywords, or strings containing `;` or `}`) is rejected,
 * so a theme value can never carry CSS beyond a single colour.
 */
export const COLOR_PATTERN = new RegExp(
  '^(?:' +
    String.raw`#(?:[0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})` +
    '|' +
    String.raw`rgba?\(\s*${NUM}${SEP}${NUM}${SEP}${NUM}${ALPHA}\s*\)` +
    '|' +
    String.raw`hsla?\(\s*${NUM}(?:deg)?${SEP}${NUM}%${SEP}${NUM}%${ALPHA}\s*\)` +
    ')$',
);

const Color = v.pipe(
  v.string(),
  v.maxLength(64),
  v.regex(COLOR_PATTERN, 'must be a hex, rgb() or hsl() colour'),
);

function tokenObject<T extends string>(tokens: readonly T[]) {
  const entries = Object.fromEntries(tokens.map((t) => [t, v.optional(Color)])) as Record<
    T,
    v.OptionalSchema<typeof Color, undefined>
  >;
  // v.object drops unknown keys, so tokens from a newer format are ignored, not applied.
  return v.object(entries);
}

export const ThemeFileSchema = v.pipe(
  v.object({
    format: v.literal(THEME_FORMAT),
    formatVersion: v.literal(THEME_FORMAT_VERSION),
    id: v.pipe(
      v.string(),
      v.regex(/^[a-z0-9][a-z0-9-]{0,47}$/, 'must be lowercase letters, digits and hyphens'),
    ),
    name: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(64)),
    appearance: v.picklist(['dark', 'light']),
    /** Application UI colours. */
    app: v.optional(tokenObject(APP_TOKENS)),
    /** Code editor and syntax colours. */
    editor: v.optional(tokenObject(EDITOR_TOKENS)),
  }),
  v.check(
    (t) => t.app !== undefined || t.editor !== undefined,
    'theme must contain "app" or "editor" tokens',
  ),
);

/**
 * A theme file. One with only `app` is an application theme, one with only
 * `editor` is an editor theme, and one with both is a combined preset.
 */
export interface ThemeFile {
  format: typeof THEME_FORMAT;
  formatVersion: typeof THEME_FORMAT_VERSION;
  id: string;
  name: string;
  appearance: 'dark' | 'light';
  app?: Partial<Record<AppToken, string>>;
  editor?: Partial<Record<EditorToken, string>>;
}

export type ThemeParseResult = { ok: true; theme: ThemeFile } | { ok: false; errors: string[] };

/** Validates untrusted theme input (a JSON string or an already-parsed value). Never throws. */
export function parseTheme(input: unknown): ThemeParseResult {
  let raw = input;
  if (typeof input === 'string') {
    if (new TextEncoder().encode(input).length > MAX_THEME_BYTES) {
      return { ok: false, errors: [`Theme file is larger than ${MAX_THEME_BYTES / 1024} KB.`] };
    }
    try {
      raw = JSON.parse(input);
    } catch {
      return { ok: false, errors: ['Theme file is not valid JSON.'] };
    }
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return { ok: false, errors: ['Theme file must be a JSON object.'] };
  }
  const rec = raw as Record<string, unknown>;
  if (rec.format !== THEME_FORMAT) {
    return { ok: false, errors: ['This is not a VEX IQ Studio theme file.'] };
  }
  if (typeof rec.formatVersion === 'number' && rec.formatVersion > THEME_FORMAT_VERSION) {
    return { ok: false, errors: ['This theme was made with a newer version of VEX IQ Studio.'] };
  }
  const result = v.safeParse(ThemeFileSchema, raw);
  if (!result.success) {
    return {
      ok: false,
      errors: result.issues.map((i) => {
        const path = i.path?.map((p) => String(p.key)).join('.');
        return path ? `${path}: ${i.message}` : i.message;
      }),
    };
  }
  const out = result.output;
  const strip = <T extends object>(o: T | undefined) =>
    o && (Object.fromEntries(Object.entries(o).filter(([, val]) => val !== undefined)) as T);
  return {
    ok: true,
    theme: { ...out, app: strip(out.app), editor: strip(out.editor) } as ThemeFile,
  };
}

export function serializeTheme(theme: ThemeFile): string {
  return JSON.stringify(theme, null, 2) + '\n';
}

/**
 * An id for an imported theme that collides with neither a built-in theme nor
 * one already imported: "my-theme", then "my-theme-2", "my-theme-3", …
 */
export function uniqueThemeId(id: string, taken: Iterable<string>): string {
  const used = new Set(taken);
  if (!used.has(id)) return id;
  for (let n = 2; ; n++) {
    const next = `${id.slice(0, 44)}-${n}`;
    if (!used.has(next)) return next;
  }
}

/** A theme id from a name the user typed: "Sunset Glow!" → "sunset-glow". */
export function themeIdFromName(name: string): string {
  const id = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/g, '');
  return id || 'my-theme';
}
