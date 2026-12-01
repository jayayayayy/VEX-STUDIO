import { describe, expect, it } from 'vitest';
import {
  APP_TOKENS,
  BUILTIN_THEMES,
  availableThemes,
  isThemeAvailable,
  seasonalThemeFor,
  COLOR_PATTERN,
  EDITOR_TOKENS,
  MAX_THEME_BYTES,
  THEME_CACHE_KEY,
  applyTheme,
  cssVar,
  loadBuiltinTheme,
  parseTheme,
  resolveTheme,
  resolveWithBuiltin,
  uniqueThemeId,
  themeIdFromName,
  contrastRatio,
  serializeTheme,
  themeToCss,
  toHex,
} from './index';

function luminance(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
}
function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

describe('tokens', () => {
  it('maps tokens to CSS custom property names', () => {
    expect(cssVar('surfaceElevated')).toBe('--viq-surface-elevated');
    expect(cssVar('editor.lineNumber')).toBe('--viq-editor-line-number');
  });
});

describe('built-in themes', () => {
  it.each(BUILTIN_THEMES.map((t) => t.id))(
    '%s defines every token and passes validation',
    async (id) => {
      const theme = await loadBuiltinTheme(id);
      expect(theme.id).toBe(id);
      for (const t of APP_TOKENS) expect(theme.app[t], t).toMatch(COLOR_PATTERN);
      for (const t of EDITOR_TOKENS) expect(theme.editor[t], t).toMatch(COLOR_PATTERN);
      expect(parseTheme(theme).ok).toBe(true);
    },
  );

  it.each(BUILTIN_THEMES.map((t) => t.id))('%s meets WCAG AA text contrast', async (id) => {
    const { app, editor } = await loadBuiltinTheme(id);
    for (const bg of [app.background, app.surface, app.surfaceElevated, app.surfaceSunken]) {
      expect(contrast(app.foreground, bg)).toBeGreaterThanOrEqual(7);
      expect(contrast(app.foregroundMuted, bg)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(app.error, bg)).toBeGreaterThanOrEqual(4.5);
    }
    expect(contrast(app.accentForeground, app.accent)).toBeGreaterThanOrEqual(4.5);
    expect(
      contrast(editor['editor.foreground'], editor['editor.background']),
    ).toBeGreaterThanOrEqual(7);
    expect(contrast(editor['syntax.comment'], editor['editor.background'])).toBeGreaterThanOrEqual(
      4.5,
    );
  });

  it('offers the Christmas theme in December only', () => {
    expect(isThemeAvailable('christmas', new Date(2026, 11, 1))).toBe(true);
    expect(isThemeAvailable('christmas', new Date(2026, 10, 30))).toBe(false);
    expect(isThemeAvailable('christmas', new Date(2027, 0, 1))).toBe(false);
    expect(isThemeAvailable('dark', new Date(2026, 6, 4))).toBe(true);
    expect(availableThemes(new Date(2026, 11, 25)).map((t) => t.id)).toContain('christmas');
    expect(availableThemes(new Date(2026, 5, 1)).map((t) => t.id)).not.toContain('christmas');
  });

  it('has one seasonal theme for February, April, October and December', () => {
    expect(seasonalThemeFor(new Date(2027, 1, 14))).toBe('valentines');
    expect(seasonalThemeFor(new Date(2027, 3, 1))).toBe('spring');
    expect(seasonalThemeFor(new Date(2026, 9, 31))).toBe('halloween');
    expect(seasonalThemeFor(new Date(2026, 11, 25))).toBe('christmas');
    expect(seasonalThemeFor(new Date(2026, 6, 4))).toBeNull();
    expect(availableThemes(new Date(2026, 9, 1)).map((t) => t.id)).toEqual(
      expect.arrayContaining(['dark', 'halloween']),
    );
    expect(availableThemes(new Date(2026, 9, 1)).map((t) => t.id)).not.toContain('christmas');
  });

  it('falls back to the default theme for unknown ids', async () => {
    expect((await loadBuiltinTheme('nope')).id).toBe('dark');
    expect((await loadBuiltinTheme('constructor')).id).toBe('dark');
  });
});

const valid = {
  format: 'viq-theme',
  formatVersion: 1,
  id: 'my-theme',
  name: 'My Theme',
  appearance: 'dark',
  app: { accent: '#ff8800' },
};

describe('parseTheme', () => {
  it('accepts a valid partial theme and round-trips through serialisation', () => {
    const res = parseTheme(JSON.stringify(valid));
    expect(res).toEqual({ ok: true, theme: valid });
    if (res.ok) expect(parseTheme(serializeTheme(res.theme))).toEqual(res);
  });

  it('accepts hex, rgb and hsl colours', () => {
    for (const c of [
      '#abc',
      '#aabbccdd',
      'rgb(1, 2, 3)',
      'rgba(1,2,3,0.5)',
      'hsl(210 50% 40%)',
      'hsl(210deg, 50%, 40%, 50%)',
    ]) {
      expect(parseTheme({ ...valid, app: { accent: c } }).ok, c).toBe(true);
    }
  });

  it.each([
    'url(https://evil.example/x.png)',
    'red; background: url(x)',
    '#fff} body{display:none',
    'var(--x)',
    'expression(alert(1))',
    'javascript:alert(1)',
    'red',
    '',
  ])('rejects unsafe or unsupported colour value %j', (c) => {
    expect(parseTheme({ ...valid, app: { accent: c } }).ok).toBe(false);
  });

  it('rejects wrong format, newer versions, bad ids and empty themes', () => {
    expect(parseTheme({ ...valid, format: 'other' }).ok).toBe(false);
    const newer = parseTheme({ ...valid, formatVersion: 2 });
    expect(newer.ok).toBe(false);
    if (!newer.ok) expect(newer.errors[0]).toMatch(/newer version/);
    expect(parseTheme({ ...valid, id: '../x' }).ok).toBe(false);
    expect(parseTheme({ ...valid, app: undefined }).ok).toBe(false);
    expect(parseTheme('{not json').ok).toBe(false);
    expect(parseTheme([valid]).ok).toBe(false);
    expect(parseTheme(null).ok).toBe(false);
  });

  it('rejects oversized files before parsing', () => {
    const res = parseTheme(' '.repeat(MAX_THEME_BYTES + 1));
    expect(res.ok).toBe(false);
  });

  it('drops unknown tokens and unknown top-level keys', () => {
    const res = parseTheme({
      ...valid,
      script: 'alert(1)',
      app: { accent: '#fff', bogus: '#000' },
    });
    expect(res.ok && res.theme).toEqual({ ...valid, app: { accent: '#fff' } });
  });
});

describe('resolve and apply', () => {
  it('fills missing tokens from the base theme', async () => {
    const dark = await loadBuiltinTheme('dark');
    const res = parseTheme(valid);
    if (!res.ok) throw new Error('expected valid');
    const resolved = resolveTheme(res.theme, dark);
    expect(resolved.app.accent).toBe('#ff8800');
    expect(resolved.app.background).toBe(dark.app.background);
    expect(resolved.editor).toEqual(dark.editor);
  });

  it('uses the base theme matching the appearance', async () => {
    const resolved = await resolveWithBuiltin({ ...valid, appearance: 'light' } as never);
    expect(resolved.app.background).toBe((await loadBuiltinTheme('light')).app.background);
  });

  it('writes one style element, updates it in place and caches the CSS', async () => {
    const dark = await resolveWithBuiltin(await loadBuiltinTheme('dark'));
    const light = await resolveWithBuiltin(await loadBuiltinTheme('light'));
    applyTheme(dark);
    applyTheme(light);
    const styles = document.querySelectorAll('style#viq-theme');
    expect(styles).toHaveLength(1);
    expect(styles[0]!.textContent).toBe(themeToCss(light));
    expect(styles[0]!.textContent).toContain('--viq-background:#ffffff');
    expect(document.documentElement.dataset.appearance).toBe('light');
    expect(localStorage.getItem(THEME_CACHE_KEY)).toBe(themeToCss(light));
  });
});

describe('toHex', () => {
  it.each([
    ['#ABC', '#aabbcc'],
    ['#fff', '#ffffff'],
    ['#abcd', '#aabbccdd'],
    ['#112233', '#112233'],
    ['#11223380', '#11223380'],
    ['rgb(255, 0, 128)', '#ff0080'],
    ['rgba(0,0,0,0.5)', '#00000080'],
    ['hsl(0 100% 50%)', '#ff0000'],
    ['hsl(120deg, 100%, 25%)', '#008000'],
    ['hsla(240, 100%, 50%, 50%)', '#0000ff80'],
  ])('%s -> %s', (input, out) => {
    expect(toHex(input)).toBe(out);
  });

  it('rejects anything that is not a theme colour', () => {
    expect(toHex('red')).toBeNull();
    expect(toHex('url(x)')).toBeNull();
  });
});

describe('uniqueThemeId', () => {
  it('keeps a free id and numbers a taken one', () => {
    expect(uniqueThemeId('mine', ['dark'])).toBe('mine');
    expect(uniqueThemeId('dark', ['dark'])).toBe('dark-2');
    expect(uniqueThemeId('dark', ['dark', 'dark-2'])).toBe('dark-3');
  });

  it('stays within the id length limit', () => {
    const long = 'a'.repeat(48);
    const next = uniqueThemeId(long, [long]);
    expect(next.length).toBeLessThanOrEqual(48);
    expect(
      parseTheme({
        format: 'viq-theme',
        formatVersion: 1,
        id: next,
        name: 'x',
        appearance: 'dark',
        app: {},
      }).ok,
    ).toBe(true);
  });
});

describe('theme editor helpers', () => {
  it('measures contrast the way WCAG does', () => {
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 5);
    expect(contrastRatio('#777777', '#777777')).toBeCloseTo(1, 5);
    expect(contrastRatio('rgb(0, 0, 0)', 'hsl(0 0% 100%)')).toBeCloseTo(21, 5);
    expect(contrastRatio('#fff', 'url(x)')).toBeNull();
  });

  it('makes ids from names', () => {
    expect(themeIdFromName('Sunset Glow!')).toBe('sunset-glow');
    expect(themeIdFromName('  Café ★ Noir  ')).toBe('caf-noir');
    expect(themeIdFromName('★★★')).toBe('my-theme');
    const long = themeIdFromName('x'.repeat(100));
    expect(long.length).toBeLessThanOrEqual(40);
    expect(
      parseTheme({
        format: 'viq-theme',
        formatVersion: 1,
        id: long,
        name: 'n',
        appearance: 'dark',
        app: {},
      }).ok,
    ).toBe(true);
  });
});
