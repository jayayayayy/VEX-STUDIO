import { loadBuiltinTheme, type BuiltinTheme } from './builtin';
import type { ThemeFile } from './schema';
import {
  APP_TOKENS,
  EDITOR_TOKENS,
  cssVar,
  type AppTokens,
  type Appearance,
  type EditorTokens,
} from './tokens';

export interface ResolvedTheme {
  id: string;
  name: string;
  appearance: Appearance;
  app: AppTokens;
  editor: EditorTokens;
}

/** Fills tokens a theme does not define from a complete base theme. */
export function resolveTheme(theme: ThemeFile, base: BuiltinTheme): ResolvedTheme {
  return {
    id: theme.id,
    name: theme.name,
    appearance: theme.appearance,
    app: { ...base.app, ...theme.app },
    editor: { ...base.editor, ...theme.editor },
  };
}

/** Resolves a theme against the built-in theme with the same appearance. */
export async function resolveWithBuiltin(theme: ThemeFile): Promise<ResolvedTheme> {
  return resolveTheme(
    theme,
    await loadBuiltinTheme(theme.appearance === 'light' ? 'light' : 'dark'),
  );
}

export function themeToCss(theme: ResolvedTheme): string {
  const decls = [
    `color-scheme:${theme.appearance}`,
    ...APP_TOKENS.map((t) => `${cssVar(t)}:${theme.app[t]}`),
    ...EDITOR_TOKENS.map((t) => `${cssVar(t)}:${theme.editor[t]}`),
  ];
  return `:root{${decls.join(';')}}`;
}

export const THEME_STYLE_ID = 'viq-theme';
/** localStorage key holding the last applied CSS, read by the host page before first paint. */
export const THEME_CACHE_KEY = 'viq.theme.css';

/**
 * Applies a theme by replacing one stylesheet rule, so switching causes a
 * single style recalculation and never needs a restart.
 */
export function applyTheme(theme: ResolvedTheme, doc: Document = document): void {
  const css = themeToCss(theme);
  let style = doc.getElementById(THEME_STYLE_ID) as HTMLStyleElement | null;
  if (!style) {
    style = doc.createElement('style');
    style.id = THEME_STYLE_ID;
    doc.head.appendChild(style);
  }
  if (style.textContent !== css) style.textContent = css;
  doc.documentElement.dataset.appearance = theme.appearance;
  doc.documentElement.dataset.theme = theme.id;
  try {
    doc.defaultView?.localStorage.setItem(THEME_CACHE_KEY, css);
  } catch {
    // Storage may be unavailable (private mode); the cache is only an optimisation.
  }
}
