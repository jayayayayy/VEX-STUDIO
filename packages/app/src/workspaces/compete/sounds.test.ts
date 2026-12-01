import { describe, expect, it } from 'vitest';
import { renderCue } from './sounds';
import type { Cue } from './timer';

const RATE = 22_050;
const CUES: Cue[] = ['count', 'start', 'switch', 'switch-end', 'warning', 'tick', 'end'];

/** How much of one frequency there is around a moment. */
function strength(samples: Float32Array, hz: number, at: number, length = 0.08): number {
  const from = Math.round(at * RATE);
  const count = Math.round(length * RATE);
  let re = 0;
  let im = 0;
  for (let i = 0; i < count; i++) {
    const angle = (2 * Math.PI * hz * i) / RATE;
    re += samples[from + i]! * Math.cos(angle);
    im += samples[from + i]! * Math.sin(angle);
  }
  return Math.hypot(re, im) / count;
}

describe('timer sounds', () => {
  it.each(CUES)('%s stays in range and starts and ends without a click', (cue) => {
    const samples = renderCue(cue, RATE);
    expect(samples.every((v) => Number.isFinite(v) && Math.abs(v) <= 1)).toBe(true);
    expect(samples.some((v) => Math.abs(v) > 0.3)).toBe(true);
    expect(Math.abs(samples[0]!)).toBeLessThan(0.01);
    expect(Math.abs(samples.at(-1)!)).toBeLessThan(0.01);
  });

  it('opens a match with the rising bugle call', () => {
    const start = renderCue('start', RATE);
    expect(start.length / RATE).toBeCloseTo(1.42, 1);
    // F, then A, then the long C, each loudest at its second harmonic or near it.
    expect(strength(start, 698, 0.11)).toBeGreaterThan(strength(start, 1047, 0.11));
    expect(strength(start, 880, 0.22)).toBeGreaterThan(strength(start, 1047, 0.22));
    expect(strength(start, 1047, 0.9)).toBeGreaterThan(5 * strength(start, 880, 0.9));
  });

  it('ends a match with a buzzer strongest near 2.5 kHz', () => {
    const end = renderCue('end', RATE);
    expect(end.length / RATE).toBeCloseTo(1.5, 1);
    expect(strength(end, 2468, 0.6, 0.2)).toBeGreaterThan(3 * strength(end, 1047, 0.6, 0.2));
  });
});
