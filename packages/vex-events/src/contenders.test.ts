import { describe, expect, it } from 'vitest';
import { contenders, darkHorses, type Match } from './index';

let id = 0;
const m = (a: number, b: number, score: number): Match => ({
  id: ++id,
  round: 2,
  instance: 1,
  matchnum: id,
  scheduled: `2026-11-07T10:${String(id).padStart(2, '0')}:00-05:00`,
  started: 'yes',
  field: 'A',
  scored: false,
  name: `TeamWork #${id}`,
  alliances: [
    {
      color: 'blue',
      score,
      teams: [{ team: { id: a, name: `${a}A`, code: null }, sitting: false }],
    },
    {
      color: 'red',
      score,
      teams: [{ team: { id: b, name: `${b}A`, code: null }, sitting: false }],
    },
  ],
});

describe('contenders', () => {
  const truth: Record<number, number> = { 1: 90, 2: 70, 3: 50, 4: 30, 5: 20, 6: 10 };
  const matches: Match[] = [];
  for (let round = 0; round < 6; round++)
    for (let a = 1; a <= 6; a++)
      for (let b = a + 1; b <= 6; b++) matches.push(m(a, b, truth[a]! + truth[b]!));

  it('puts the strongest teams first, with chances that make sense', () => {
    const top = contenders(matches);
    expect(top.map((c) => c.team.id)).toEqual([1, 2, 3]);
    expect(top[0]!.chanceFirst).toBeGreaterThan(0.6);
    for (const c of top) expect(c.chanceTop3).toBeGreaterThanOrEqual(c.chanceFirst);
  });

  it('gives the same answer for the same data', () => {
    expect(contenders(matches)).toEqual(contenders(matches));
  });

  it('stays uncertain when teams have played little', () => {
    const few = matches.slice(0, 4);
    const top = contenders(few);
    expect(top.length).toBeGreaterThan(0);
    expect(top[0]!.chanceFirst).toBeLessThan(0.95);
  });

  it('has nothing to say without matches', () => {
    expect(contenders([])).toEqual([]);
  });

  it('finds a strong team held back by weak partners as a dark horse', () => {
    // Team 3 is the third strongest (80) but only ever plays the two weakest teams.
    const levels: Record<number, number> = {
      1: 100,
      2: 90,
      3: 80,
      4: 70,
      5: 10,
      6: 20,
      7: 75,
      8: 65,
    };
    const ms: Match[] = [];
    const add = (a: number, b: number) => ms.push(m(a, b, levels[a]! + levels[b]!));
    for (let r = 0; r < 3; r++) {
      for (const [a, b] of [
        [1, 2],
        [1, 7],
        [2, 8],
        [7, 8],
        [4, 1],
        [4, 2],
        [4, 7],
        [8, 1],
      ] as const)
        add(a, b);
      add(3, 5);
      add(3, 6);
      // The weak teams also play others, so their level (and so team 3's) can be told apart.
      add(5, 2);
      add(6, 7);
      add(5, 8);
      add(6, 1);
    }
    const horses = darkHorses(ms, { minPlayed: 1 }, 5, 0);
    const three = horses.find((h) => h.team.id === 3);
    expect(three).toBeDefined();
    expect(three!.placeByAverage).toBeGreaterThan(3);
    expect(three!.placeByStrength).toBeLessThan(three!.placeByAverage);
    expect(three!.partnerAverage).toBeLessThan(three!.fieldAverage);
    // Teams lifted by strong partners are not underdogs.
    for (const h of horses) expect(h.partnerAverage < h.fieldAverage || h.played < 4).toBe(true);
  });

  it('names no dark horse with a tiny field or no matches', () => {
    expect(darkHorses([])).toEqual([]);
  });
});
