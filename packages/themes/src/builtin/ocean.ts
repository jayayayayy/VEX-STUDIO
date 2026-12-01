import type { BuiltinTheme } from '../builtin';

/** Deep blue-teal with cyan highlights. */
const theme: BuiltinTheme = {
  format: 'viq-theme',
  formatVersion: 1,
  id: 'ocean',
  name: 'Ocean',
  appearance: 'dark',
  app: {
    background: '#0f1a24',
    surface: '#13212d',
    surfaceElevated: '#1b2c3b',
    surfaceSunken: '#0a131b',
    foreground: '#e3eef6',
    foregroundMuted: '#93aabb',
    accent: '#0e7490',
    accentForeground: '#ffffff',
    border: '#22374a',
    focus: '#5ec8e6',
    success: '#4ad3a0',
    warning: '#f5c56b',
    error: '#ff7b85',
    info: '#6cb6ff',
  },
  editor: {
    'editor.background': '#0d1821',
    'editor.foreground': '#d4e3ee',
    'editor.selection': '#1f4a6a',
    'editor.cursor': '#5ec8e6',
    'editor.lineNumber': '#4d6578',
    'editor.activeLine': '#13212d',
    'syntax.keyword': '#6cb6ff',
    'syntax.string': '#9be3a6',
    'syntax.number': '#f6c177',
    'syntax.comment': '#7b93a6',
    'syntax.function': '#7ee0f0',
    'syntax.variable': '#d4e3ee',
    'syntax.operator': '#a3c4dc',
    'syntax.type': '#c3a6ff',
  },
};
export default theme;
