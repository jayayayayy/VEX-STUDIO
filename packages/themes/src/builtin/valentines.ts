import type { BuiltinTheme } from '../builtin';

/** Rose pink and warm white. Offered in February only. */
const theme: BuiltinTheme = {
  format: 'viq-theme',
  formatVersion: 1,
  id: 'valentines',
  name: 'Valentine’s',
  appearance: 'light',
  app: {
    background: '#fff6f8',
    surface: '#ffeef2',
    surfaceElevated: '#ffffff',
    surfaceSunken: '#fbe3ea',
    foreground: '#2b1a20',
    foregroundMuted: '#6e4a56',
    accent: '#c2185b',
    accentForeground: '#ffffff',
    border: '#f3cdd8',
    focus: '#c2185b',
    success: '#2f7a3a',
    warning: '#8a5a00',
    error: '#b3261e',
    info: '#1f5f99',
  },
  editor: {
    'editor.background': '#fffafb',
    'editor.foreground': '#2b1a20',
    'editor.selection': '#f8d3de',
    'editor.cursor': '#c2185b',
    'editor.lineNumber': '#a8848f',
    'editor.activeLine': '#fff0f4',
    'syntax.keyword': '#b0175a',
    'syntax.string': '#2f7a3a',
    'syntax.number': '#a5530f',
    'syntax.comment': '#6d5a60',
    'syntax.function': '#7a3fb0',
    'syntax.variable': '#2b1a20',
    'syntax.operator': '#4a3a40',
    'syntax.type': '#0f7472',
  },
};
export default theme;
