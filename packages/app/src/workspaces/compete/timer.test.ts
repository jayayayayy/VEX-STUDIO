import { describe, expect, it } from 'vitest';
import { LEAD_MS, MATCH_MS, clockText, cuesBetween, phaseOf } from './timer';

describe('practice timer', () => {
  it('plays every cue once, in order, over a whole match', () => {
    const heard: string[] = [];
    let before = MATCH_MS + LEAD_MS + 1;
    for (let t = MATCH_MS + LEAD_MS; t >= 0; t -= 50) {
      heard.push(...cuesBetween(before, t, true));
      before = t;
    }
    expect(heard).toEqual([
      'count',
      'count',
      'count',
      'start',
      'switch',
      'switch-end',
      'warning',
      'tick',
      'tick',
      'tick',
      'end',
    ]);
  });

  it('leaves out the driver switch when it is off', () => {
    expect(cuesBetween(MATCH_MS, 20_000, false)).toEqual([]);
    expect(cuesBetween(MATCH_MS, 20_000, true)).toEqual(['switch', 'switch-end']);
  });

  it('shows 3, 2, 1 and then the match clock', () => {
    expect(clockText(MATCH_MS + LEAD_MS)).toBe('3');
    expect(clockText(MATCH_MS + 1)).toBe('1');
    expect(clockText(MATCH_MS)).toBe('1:00');
    expect(clockText(34_001)).toBe('0:35');
    expect(clockText(0)).toBe('0:00');
  });

  it('names the part of the match', () => {
    expect(phaseOf(MATCH_MS, false, true)).toBe('ready');
    expect(phaseOf(MATCH_MS + 10, true, true)).toBe('lead');
    expect(phaseOf(30_000, true, true)).toBe('switch');
    expect(phaseOf(30_000, true, false)).toBe('run');
    expect(phaseOf(9_000, true, true)).toBe('final');
    expect(phaseOf(0, true, true)).toBe('over');
  });
});
