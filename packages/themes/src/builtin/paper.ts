import type { BuiltinTheme } from '../builtin';

/** Warm off-white, like a printed notebook. */
const theme: BuiltinTheme = {
  format: 'viq-theme',
  formatVersion: 1,
  id: 'paper',
  name: 'Paper',
  appearance: 'light',
  app: {
    background: '#fbf8f2',
    surface: '#f4efe6',
    surfaceElevated: '#fffdf9',
    surfaceSunken: '#ece6da',
    foreground: '#2a2620',
    foregroundMuted: '#635c50',
    accent: '#a34a12',
    accentForeground: '#ffffff',
    border: '#ddd5c6',
    focus: '#a34a12',
    success: '#2f7a3a',
    warning: '#8a5a00',
    error: '#b3261e',
    info: '#1f5f99',
  },
  editor: {
    'editor.background': '#fdfaf4',
    'editor.foreground': '#2a2620',
    'editor.selection': '#f3dcc2',
    'editor.cursor': '#a34a12',
    'editor.lineNumber': '#9a9284',
    'editor.activeLine': '#f6f1e7',
    'syntax.keyword': '#9a3d8a',
    'syntax.string': '#3d7a2a',
    'syntax.number': '#a5530f',
    'syntax.comment': '#5f6a54',
    'syntax.function': '#2b5fa6',
    'syntax.variable': '#2a2620',
    'syntax.operator': '#4a443a',
    'syntax.type': '#0f7472',
  },
};
export default theme;
