import * as v from 'valibot';
import {
  DEFAULT_THEME_ID,
  isThemeAvailable,
  parseTheme,
  seasonalThemeFor,
  type ThemeFile,
} from '@viq/themes';

export const SETTINGS_KEY = 'settings';
export const SETTINGS_VERSION = 1;

export const SIDEBAR_MIN = 180;
export const SIDEBAR_MAX = 480;

export const MAX_CUSTOM_THEMES = 12;

const range = (min: number, max: number) => v.pipe(v.number(), v.minValue(min), v.maxValue(max));

const fields = {
  version: v.literal(SETTINGS_VERSION),
  themeId: v.pipe(v.string(), v.maxLength(48)),
  density: v.picklist(['comfortable', 'compact']),
  uiFontSize: range(12, 18),
  editorFontSize: range(10, 28),
  editorLineHeight: range(1.2, 2),
  reducedMotion: v.picklist(['system', 'on', 'off']),
  wordWrap: v.boolean(),
  minimap: v.boolean(),
  sidebarWidth: range(SIDEBAR_MIN, SIDEBAR_MAX),
  sidebarCollapsed: v.boolean(),
  favorites: v.pipe(v.array(v.pipe(v.string(), v.maxLength(64))), v.maxLength(500)),
  lastOpened: v.record(v.pipe(v.string(), v.maxLength(64)), v.pipe(v.string(), v.maxLength(40))),
  openProjectId: v.nullable(v.pipe(v.string(), v.maxLength(64))),
  /** The user's own VEX Events API key. Kept only in local settings, never in projects or exports. */
  eventsApiKey: v.pipe(v.string(), v.maxLength(4096)),
  /** Themes the user imported. Re-validated on every load, so a damaged one is dropped. */
  customThemes: v.pipe(v.array(v.unknown()), v.maxLength(MAX_CUSTOM_THEMES)),
  /** Team numbers pinned in Compete, e.g. "1234A". */
  /** Show Pinyin beside Chinese team, school and event names. Off by default. */
  pinyinNames: v.boolean(),
  /**
   * Switch to the month's seasonal theme (Valentine's, Spring, Halloween,
   * Christmas) while it lasts.
   */
  seasonalThemes: v.boolean(),
  /** A season skipped by choosing another theme during it, e.g. "christmas-2026". */
  seasonSkipped: v.pipe(v.string(), v.maxLength(40)),
  /** A glass sidebar, toolbar and menus (the system's Liquid Glass on macOS). */
  liquidGlass: v.boolean(),
  myTeams: v.pipe(v.array(v.pipe(v.string(), v.regex(/^\d{1,6}[A-Z]?$/))), v.maxLength(20)),
};

export type Settings = { [K in keyof typeof fields]: v.InferOutput<(typeof fields)[K]> };

export const DEFAULT_SETTINGS: Settings = {
  version: SETTINGS_VERSION,
  themeId: DEFAULT_THEME_ID,
  density: 'comfortable',
  uiFontSize: 13,
  editorFontSize: 14,
  editorLineHeight: 1.5,
  reducedMotion: 'system',
  wordWrap: false,
  minimap: true,
  sidebarWidth: 240,
  sidebarCollapsed: false,
  favorites: [],
  lastOpened: {},
  openProjectId: null,
  eventsApiKey: '',
  customThemes: [],
  pinyinNames: false,
  seasonalThemes: true,
  seasonSkipped: '',
  liquidGlass: true,
  myTeams: [],
};

const seasonKey = (id: string, date: Date) => `${id}-${date.getFullYear()}`;

/**
 * The theme to show today: the month's seasonal theme when seasonal themes are
 * on and this season was not skipped, otherwise the chosen one (a seasonal
 * theme chosen earlier falls back to the default outside its month).
 */
export function effectiveThemeId(
  s: Pick<Settings, 'themeId' | 'seasonalThemes' | 'seasonSkipped'>,
  date: Date = new Date(),
): string {
  const season = seasonalThemeFor(date);
  if (season && s.seasonalThemes && s.seasonSkipped !== seasonKey(season, date)) return season;
  return isThemeAvailable(s.themeId, date) ? s.themeId : DEFAULT_THEME_ID;
}

/**
 * The settings change for choosing a theme. During a season, choosing another
 * theme skips just this season; choosing the seasonal theme brings it back.
 */
export function themeChoice(id: string, date: Date = new Date()): Partial<Settings> {
  const season = seasonalThemeFor(date);
  if (!season) return { themeId: id };
  if (id === season) return { seasonalThemes: true, seasonSkipped: '' };
  return { themeId: id, seasonSkipped: seasonKey(season, date) };
}

/**
 * Reads stored settings field by field. A missing, damaged or out-of-range
 * value falls back to its default without discarding the other settings.
 */
export function parseSettings(text: string | null): Settings {
  let raw: Record<string, unknown> = {};
  if (text) {
    try {
      const parsed: unknown = JSON.parse(text);
      if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) {
        raw = parsed as Record<string, unknown>;
      }
    } catch {
      // fall through to defaults
    }
  }
  const out: Record<string, unknown> = { ...DEFAULT_SETTINGS };
  for (const key of Object.keys(fields) as (keyof typeof fields)[]) {
    if (!Object.hasOwn(raw, key)) continue;
    const res = v.safeParse(fields[key], raw[key]);
    if (res.success) out[key] = res.output;
  }
  out.version = SETTINGS_VERSION;
  // Keep only custom themes that still pass the theme validator (never trust stored colours).
  out.customThemes = (out.customThemes as unknown[]).flatMap((t) => {
    const r = parseTheme(t);
    return r.ok ? [r.theme] : [];
  });
  return out as Settings;
}

/** Applies non-colour preferences to the document. Cheap; safe to call on every change. */
export function applyPreferences(s: Settings, doc: Document = document): void {
  const root = doc.documentElement;
  root.dataset.density = s.density;
  root.style.setProperty('--viq-ui-font-size', `${s.uiFontSize}px`);
  root.style.setProperty('--viq-editor-font-size', `${s.editorFontSize}px`);
  root.style.setProperty('--viq-editor-line-height', String(s.editorLineHeight));
  const systemReduced =
    doc.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  const reduced = s.reducedMotion === 'on' || (s.reducedMotion === 'system' && systemReduced);
  root.dataset.reducedMotion = String(reduced);
}

/** The imported themes in settings, as validated theme files. */
export function customThemesOf(s: Pick<Settings, 'customThemes'>): ThemeFile[] {
  return s.customThemes as ThemeFile[];
}
