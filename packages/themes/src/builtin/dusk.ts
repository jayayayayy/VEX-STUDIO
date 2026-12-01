import type { BuiltinTheme } from '../builtin';

/** Indigo and violet, with pastel syntax colours. */
const theme: BuiltinTheme = {
  format: 'viq-theme',
  formatVersion: 1,
  id: 'dusk',
  name: 'Dusk',
  appearance: 'dark',
  app: {
    background: '#1a1726',
    surface: '#201c2f',
    surfaceElevated: '#2a253c',
    surfaceSunken: '#13111c',
    foreground: '#ebe7f5',
    foregroundMuted: '#a69fbf',
    accent: '#6d4bd8',
    accentForeground: '#ffffff',
    border: '#322c47',
    focus: '#b39dff',
    success: '#5fd4a0',
    warning: '#f2c46b',
    error: '#ff7b9c',
    info: '#8ec9ff',
  },
  editor: {
    'editor.background': '#181523',
    'editor.foreground': '#ded9ee',
    'editor.selection': '#3d3466',
    'editor.cursor': '#c9b8ff',
    'editor.lineNumber': '#5f587a',
    'editor.activeLine': '#201c2f',
    'syntax.keyword': '#c79bff',
    'syntax.string': '#f0b88a',
    'syntax.number': '#ff9ec7',
    'syntax.comment': '#857ea0',
    'syntax.function': '#8ec9ff',
    'syntax.variable': '#ded9ee',
    'syntax.operator': '#b8b1d1',
    'syntax.type': '#7fe0d0',
  },
};
export default theme;
