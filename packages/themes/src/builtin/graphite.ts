import type { BuiltinTheme } from '../builtin';

/** Warm greys with an amber accent. */
const theme: BuiltinTheme = {
  format: 'viq-theme',
  formatVersion: 1,
  id: 'graphite',
  name: 'Graphite',
  appearance: 'dark',
  app: {
    background: '#1e1d1b',
    surface: '#252321',
    surfaceElevated: '#2e2c29',
    surfaceSunken: '#171614',
    foreground: '#ece8e1',
    foregroundMuted: '#a9a39a',
    accent: '#b0561f',
    accentForeground: '#ffffff',
    border: '#383531',
    focus: '#f0a46a',
    success: '#7fc97f',
    warning: '#e8b34b',
    error: '#ff7a6b',
    info: '#7fb8d8',
  },
  editor: {
    'editor.background': '#1b1a18',
    'editor.foreground': '#e0dbd2',
    'editor.selection': '#4a3b2c',
    'editor.cursor': '#f0a46a',
    'editor.lineNumber': '#6a655d',
    'editor.activeLine': '#24221f',
    'syntax.keyword': '#e5935a',
    'syntax.string': '#a9c77a',
    'syntax.number': '#d4a5e0',
    'syntax.comment': '#8c857a',
    'syntax.function': '#e8c872',
    'syntax.variable': '#e0dbd2',
    'syntax.operator': '#c8c1b5',
    'syntax.type': '#8fc5c0',
  },
};
export default theme;
