import type { BuiltinTheme } from '../builtin';

/** Pumpkin orange on a night-purple sky. Offered in October only. */
const theme: BuiltinTheme = {
  format: 'viq-theme',
  formatVersion: 1,
  id: 'halloween',
  name: 'Halloween',
  appearance: 'dark',
  app: {
    background: '#1a1324',
    surface: '#21182e',
    surfaceElevated: '#2b2040',
    surfaceSunken: '#130d1b',
    foreground: '#fbf1e6',
    foregroundMuted: '#c5b6d6',
    accent: '#e8701a',
    accentForeground: '#1a1324',
    border: '#3a2c52',
    focus: '#ffa24a',
    success: '#7ee08a',
    warning: '#ffc24a',
    error: '#ff9d9d',
    info: '#a9b8ff',
  },
  editor: {
    'editor.background': '#170f20',
    'editor.foreground': '#f4e9dd',
    'editor.selection': '#4a2e66',
    'editor.cursor': '#ffa24a',
    'editor.lineNumber': '#77688a',
    'editor.activeLine': '#1f1630',
    'syntax.keyword': '#ff9e4a',
    'syntax.string': '#c7f07a',
    'syntax.number': '#ffd08a',
    'syntax.comment': '#a596b8',
    'syntax.function': '#e5b3ff',
    'syntax.variable': '#ffd6b0',
    'syntax.operator': '#e8dccf',
    'syntax.type': '#8be0d4',
  },
};
export default theme;
