import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, effectiveThemeId, parseSettings, themeChoice } from './settings';

const dec = new Date(2026, 11, 10);
const nov = new Date(2026, 10, 10);
const oct = new Date(2026, 9, 31);
const jan = new Date(2027, 0, 2);
const dec2027 = new Date(2027, 11, 1);

describe('seasonal themes', () => {
  it('are on by default and follow the month', () => {
    expect(DEFAULT_SETTINGS.seasonalThemes).toBe(true);
    expect(effectiveThemeId(DEFAULT_SETTINGS, dec)).toBe('christmas');
    expect(effectiveThemeId(DEFAULT_SETTINGS, oct)).toBe('halloween');
    expect(effectiveThemeId(DEFAULT_SETTINGS, new Date(2027, 1, 14))).toBe('valentines');
    expect(effectiveThemeId(DEFAULT_SETTINGS, new Date(2027, 3, 20))).toBe('spring');
    expect(effectiveThemeId(DEFAULT_SETTINGS, nov)).toBe('dark');
    expect(effectiveThemeId(DEFAULT_SETTINGS, jan)).toBe('dark');
  });

  it('keep the chosen theme for the months between', () => {
    const s = { ...DEFAULT_SETTINGS, themeId: 'ocean' };
    expect(effectiveThemeId(s, dec)).toBe('christmas');
    expect(effectiveThemeId(s, jan)).toBe('ocean');
  });

  it('choosing another theme skips only this season', () => {
    const skipped = { ...DEFAULT_SETTINGS, ...themeChoice('paper', dec) };
    expect(skipped.seasonalThemes).toBe(true);
    expect(effectiveThemeId(skipped, dec)).toBe('paper');
    expect(effectiveThemeId(skipped, jan)).toBe('paper');
    expect(effectiveThemeId(skipped, dec2027)).toBe('christmas'); // next year it comes back
    const back = { ...skipped, ...themeChoice('christmas', dec) };
    expect(effectiveThemeId(back, dec)).toBe('christmas');
    expect(effectiveThemeId(back, jan)).toBe('paper');
  });

  it('turned off, never switch by themselves', () => {
    const off = { ...DEFAULT_SETTINGS, seasonalThemes: false, themeId: 'forest' };
    expect(effectiveThemeId(off, dec)).toBe('forest');
    expect(effectiveThemeId(off, oct)).toBe('forest');
  });

  it('outside a season, choosing a theme just chooses it', () => {
    expect(themeChoice('forest', nov)).toEqual({ themeId: 'forest' });
  });

  it('a seasonal theme saved earlier falls back to the default out of season', () => {
    const s = { ...DEFAULT_SETTINGS, seasonalThemes: false, themeId: 'christmas' };
    expect(effectiveThemeId(s, jan)).toBe('dark');
  });

  it('reads the setting from stored settings', () => {
    expect(parseSettings(JSON.stringify({ seasonalThemes: false })).seasonalThemes).toBe(false);
    expect(parseSettings(JSON.stringify({ seasonalThemes: 'yes' })).seasonalThemes).toBe(true);
  });
});
