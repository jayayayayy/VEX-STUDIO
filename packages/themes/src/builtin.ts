import type { ThemeFile } from './schema';
import type { AppTokens, Appearance, EditorTokens } from './tokens';

/** A built-in theme defines every token, so it can act as the fallback for partial themes. */
export type BuiltinTheme = ThemeFile & { app: AppTokens; editor: EditorTokens };

export interface ThemeInfo {
  id: string;
  name: string;
  appearance: Appearance;
}

/** Metadata only. Token data is loaded on demand so unused themes cost nothing at startup. */
export const BUILTIN_THEMES: readonly ThemeInfo[] = [
  { id: 'dark', name: 'Studio Dark', appearance: 'dark' },
  { id: 'light', name: 'Studio Light', appearance: 'light' },
  { id: 'midnight', name: 'Midnight', appearance: 'dark' },
  { id: 'graphite', name: 'Graphite', appearance: 'dark' },
  { id: 'ocean', name: 'Ocean', appearance: 'dark' },
  { id: 'forest', name: 'Forest', appearance: 'dark' },
  { id: 'dusk', name: 'Dusk', appearance: 'dark' },
  { id: 'paper', name: 'Paper', appearance: 'light' },
  { id: 'high-contrast', name: 'High Contrast', appearance: 'dark' },
  { id: 'valentines', name: 'Valentine’s', appearance: 'light' },
  { id: 'spring', name: 'Spring', appearance: 'light' },
  { id: 'halloween', name: 'Halloween', appearance: 'dark' },
  { id: 'christmas', name: 'Christmas', appearance: 'dark' },
];

/** Themes offered only in one month (0 = January … 11 = December). */
export const SEASONAL_THEMES: Readonly<Record<string, number>> = {
  valentines: 1,
  spring: 3,
  halloween: 9,
  christmas: 11,
};

/** The seasonal theme for this date's month, if there is one. */
export function seasonalThemeFor(date: Date = new Date()): string | null {
  const month = date.getMonth();
  return Object.keys(SEASONAL_THEMES).find((id) => SEASONAL_THEMES[id] === month) ?? null;
}

/** Whether a theme can be chosen and shown on this date. Non-seasonal themes always can. */
export function isThemeAvailable(id: string, date: Date = new Date()): boolean {
  const month = SEASONAL_THEMES[id];
  return month === undefined || date.getMonth() === month;
}

/** The built-in themes to offer on this date (seasonal ones only in their month). */
export function availableThemes(date: Date = new Date()): readonly ThemeInfo[] {
  return BUILTIN_THEMES.filter((t) => isThemeAvailable(t.id, date));
}

export const DEFAULT_THEME_ID = 'dark';

const loaders: Record<string, () => Promise<{ default: BuiltinTheme }>> = {
  dark: () => import('./builtin/dark'),
  light: () => import('./builtin/light'),
  midnight: () => import('./builtin/midnight'),
  graphite: () => import('./builtin/graphite'),
  ocean: () => import('./builtin/ocean'),
  forest: () => import('./builtin/forest'),
  dusk: () => import('./builtin/dusk'),
  paper: () => import('./builtin/paper'),
  'high-contrast': () => import('./builtin/high-contrast'),
  valentines: () => import('./builtin/valentines'),
  spring: () => import('./builtin/spring'),
  halloween: () => import('./builtin/halloween'),
  christmas: () => import('./builtin/christmas'),
};

export function isBuiltinThemeId(id: string): boolean {
  return Object.hasOwn(loaders, id);
}

/** Loads a built-in theme. Unknown ids fall back to the default theme. */
export async function loadBuiltinTheme(id: string): Promise<BuiltinTheme> {
  const load = loaders[isBuiltinThemeId(id) ? id : DEFAULT_THEME_ID]!;
  return (await load()).default;
}
