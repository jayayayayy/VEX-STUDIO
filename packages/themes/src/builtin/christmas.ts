import type { BuiltinTheme } from '../builtin';

/** Bright evergreen with holly red, gold and snow. Offered in December only (see SEASONAL_THEMES). */
const theme: BuiltinTheme = {
  format: 'viq-theme',
  formatVersion: 1,
  id: 'christmas',
  name: 'Christmas',
  appearance: 'dark',
  app: {
    background: '#123f29',
    surface: '#174a31',
    surfaceElevated: '#1f5a3c',
    surfaceSunken: '#0d321f',
    foreground: '#fffaf0',
    foregroundMuted: '#d3e6d6',
    accent: '#d12a37',
    accentForeground: '#ffffff',
    border: '#2f6b4a',
    focus: '#ffd25a',
    success: '#6ee0a2',
    warning: '#ffd25a',
    error: '#ffb4b4',
    info: '#9fd8ff',
  },
  editor: {
    'editor.background': '#0f3823',
    'editor.foreground': '#fff7e8',
    'editor.selection': '#2f6a48',
    'editor.cursor': '#ffd25a',
    'editor.lineNumber': '#86ad94',
    'editor.activeLine': '#164530',
    'syntax.keyword': '#ff9a9a',
    'syntax.string': '#ffd25a',
    'syntax.number': '#c4f0b2',
    'syntax.comment': '#a3c9ad',
    'syntax.function': '#ffe0a8',
    'syntax.variable': '#bfe4ff',
    'syntax.operator': '#efeadc',
    'syntax.type': '#7ee6c0',
  },
};
export default theme;
