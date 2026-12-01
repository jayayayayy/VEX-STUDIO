import type { BuiltinTheme } from '../builtin';

/** Charcoal and navy, blue accent. Editor colours follow VS Code's Dark+ so code reads the way students expect. */
const theme: BuiltinTheme = {
  format: 'viq-theme',
  formatVersion: 1,
  id: 'dark',
  name: 'Studio Dark',
  appearance: 'dark',
  app: {
    background: '#16181e',
    surface: '#1c1f26',
    surfaceElevated: '#252932',
    surfaceSunken: '#101217',
    foreground: '#eceef3',
    foregroundMuted: '#9ea6b6',
    accent: '#2a68dc',
    accentForeground: '#ffffff',
    border: '#2b2f39',
    focus: '#7aa9ff',
    success: '#3ecf8e',
    warning: '#f2b84b',
    error: '#ff6b6b',
    info: '#5fb3f6',
  },
  editor: {
    'editor.background': '#13151a',
    'editor.foreground': '#d9dde6',
    'editor.selection': '#264f78',
    'editor.cursor': '#aeccff',
    'editor.lineNumber': '#5b6273',
    'editor.activeLine': '#1b1e25',
    'syntax.keyword': '#569cd6',
    'syntax.string': '#ce9178',
    'syntax.number': '#b5cea8',
    'syntax.comment': '#6a9955',
    'syntax.function': '#dcdcaa',
    'syntax.variable': '#9cdcfe',
    'syntax.operator': '#d4d4d4',
    'syntax.type': '#4ec9b0',
  },
};
export default theme;
