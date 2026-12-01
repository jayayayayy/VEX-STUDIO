import type { BuiltinTheme } from '../builtin';

/** White content on cool grey chrome, blue accent. Editor colours follow VS Code's Light+. */
const theme: BuiltinTheme = {
  format: 'viq-theme',
  formatVersion: 1,
  id: 'light',
  name: 'Studio Light',
  appearance: 'light',
  app: {
    background: '#ffffff',
    surface: '#f5f6f8',
    surfaceElevated: '#ffffff',
    surfaceSunken: '#eef0f3',
    foreground: '#1b1d22',
    foregroundMuted: '#5d6470',
    accent: '#0a63d8',
    accentForeground: '#ffffff',
    border: '#dcdfe5',
    focus: '#0a63d8',
    success: '#13804a',
    warning: '#8a5a00',
    error: '#c4283a',
    info: '#0b6c9c',
  },
  editor: {
    'editor.background': '#ffffff',
    'editor.foreground': '#1f1f1f',
    'editor.selection': '#add6ff',
    'editor.cursor': '#1f1f1f',
    'editor.lineNumber': '#8a8f98',
    'editor.activeLine': '#f3f5f8',
    'syntax.keyword': '#0000ff',
    'syntax.string': '#a31515',
    'syntax.number': '#098658',
    'syntax.comment': '#008000',
    'syntax.function': '#795e26',
    'syntax.variable': '#001080',
    'syntax.operator': '#1f1f1f',
    'syntax.type': '#267f99',
  },
};
export default theme;
