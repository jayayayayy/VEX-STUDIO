import type { BuiltinTheme } from '../builtin';

/** Fresh leaf green and cherry-blossom pink. Offered in April only. */
const theme: BuiltinTheme = {
  format: 'viq-theme',
  formatVersion: 1,
  id: 'spring',
  name: 'Spring',
  appearance: 'light',
  app: {
    background: '#f7fbf3',
    surface: '#eef6e8',
    surfaceElevated: '#ffffff',
    surfaceSunken: '#e3efda',
    foreground: '#1d2a1a',
    foregroundMuted: '#4f6249',
    accent: '#2e7d32',
    accentForeground: '#ffffff',
    border: '#cfe2c4',
    focus: '#d6427a',
    success: '#2e7d32',
    warning: '#8a5a00',
    error: '#b3261e',
    info: '#1f5f99',
  },
  editor: {
    'editor.background': '#fbfdf8',
    'editor.foreground': '#1d2a1a',
    'editor.selection': '#dcefd0',
    'editor.cursor': '#d6427a',
    'editor.lineNumber': '#90a389',
    'editor.activeLine': '#f1f8eb',
    'syntax.keyword': '#b5306a',
    'syntax.string': '#2e7d32',
    'syntax.number': '#a5530f',
    'syntax.comment': '#56684f',
    'syntax.function': '#2b5fa6',
    'syntax.variable': '#1d2a1a',
    'syntax.operator': '#3d4a39',
    'syntax.type': '#0f7472',
  },
};
export default theme;
