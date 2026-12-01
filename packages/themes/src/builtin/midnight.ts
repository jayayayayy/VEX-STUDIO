import type { BuiltinTheme } from '../builtin';

/** Near-black neutral greys with a quiet blue accent, for long sessions in a dark room. */
const theme: BuiltinTheme = {
  format: 'viq-theme',
  formatVersion: 1,
  id: 'midnight',
  name: 'Midnight',
  appearance: 'dark',
  app: {
    background: '#141414',
    surface: '#1a1a1a',
    surfaceElevated: '#222222',
    surfaceSunken: '#0e0e0e',
    foreground: '#e4e4e4',
    foregroundMuted: '#a0a0a0',
    accent: '#2f6ae0',
    accentForeground: '#ffffff',
    border: '#2a2a2a',
    focus: '#7aa9ff',
    success: '#4fd18b',
    warning: '#f0b44c',
    error: '#ff7070',
    info: '#6cb6ff',
  },
  editor: {
    'editor.background': '#181818',
    'editor.foreground': '#d6d6d6',
    'editor.selection': '#2c4a73',
    'editor.cursor': '#ffffff',
    'editor.lineNumber': '#5c5c5c',
    'editor.activeLine': '#202020',
    'syntax.keyword': '#c792ea',
    'syntax.string': '#c3e88d',
    'syntax.number': '#f78c6c',
    'syntax.comment': '#7f848e',
    'syntax.function': '#82aaff',
    'syntax.variable': '#f07178',
    'syntax.operator': '#89ddff',
    'syntax.type': '#ffcb6b',
  },
};
export default theme;
