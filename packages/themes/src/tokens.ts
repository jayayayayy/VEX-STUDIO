/** Semantic colour tokens for the application UI. Components reference only these. */
export const APP_TOKENS = [
  'background',
  'surface',
  'surfaceElevated',
  'surfaceSunken',
  'foreground',
  'foregroundMuted',
  'accent',
  'accentForeground',
  'border',
  'focus',
  'success',
  'warning',
  'error',
  'info',
] as const;

/** Tokens for the code editor surface and syntax colours. */
export const EDITOR_TOKENS = [
  'editor.background',
  'editor.foreground',
  'editor.selection',
  'editor.cursor',
  'editor.lineNumber',
  'editor.activeLine',
  'syntax.keyword',
  'syntax.string',
  'syntax.number',
  'syntax.comment',
  'syntax.function',
  'syntax.variable',
  'syntax.operator',
  'syntax.type',
] as const;

export type AppToken = (typeof APP_TOKENS)[number];
export type EditorToken = (typeof EDITOR_TOKENS)[number];
export type Appearance = 'dark' | 'light';

export type AppTokens = Record<AppToken, string>;
export type EditorTokens = Record<EditorToken, string>;

/** `surfaceElevated` -> `--viq-surface-elevated`, `editor.lineNumber` -> `--viq-editor-line-number` */
export function cssVar(token: AppToken | EditorToken): string {
  const kebab = token.replace(/\./g, '-').replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
  return `--viq-${kebab}`;
}
