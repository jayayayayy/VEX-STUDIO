import type { BuiltinTheme } from '../builtin';

/** Dark green-greys with a leaf-green accent. */
const theme: BuiltinTheme = {
  format: 'viq-theme',
  formatVersion: 1,
  id: 'forest',
  name: 'Forest',
  appearance: 'dark',
  app: {
    background: '#141a16',
    surface: '#19211c',
    surfaceElevated: '#212b25',
    surfaceSunken: '#0e1310',
    foreground: '#e4ede6',
    foregroundMuted: '#9db0a2',
    accent: '#2f7d4f',
    accentForeground: '#ffffff',
    border: '#29352d',
    focus: '#7fd69f',
    success: '#6fd38f',
    warning: '#e8c15b',
    error: '#ff7f73',
    info: '#78bde0',
  },
  editor: {
    'editor.background': '#121814',
    'editor.foreground': '#d6e2d9',
    'editor.selection': '#2d4f39',
    'editor.cursor': '#9fe0b5',
    'editor.lineNumber': '#556659',
    'editor.activeLine': '#19211c',
    'syntax.keyword': '#e6a96b',
    'syntax.string': '#b5d77f',
    'syntax.number': '#e0a3c8',
    'syntax.comment': '#7d9182',
    'syntax.function': '#8fd6c0',
    'syntax.variable': '#d6e2d9',
    'syntax.operator': '#b3c4b7',
    'syntax.type': '#e8d27c',
  },
};
export default theme;
