import { describe, expect, it } from 'vitest';
import { championForecast, FINALS_ROUND, temperWeight, type Match } from './index';

let id = 0;
const team = (n: number) => ({ id: n, name: `${n}A`, code: null });
const m = (a: number, b: number, score: number | null, round = 2): Match => ({
  id: ++id,
  round,
  instance: 1,
  matchnum: id,
  scheduled: `2026-11-07T10:${String(id % 60).padStart(2, '0')}:00-05:00`,
  started: score === null ? null : 'yes',
  field: 'A',
  scored: false,
  name: round === FINALS_ROUND ? `Match #1-${id}` : `TeamWork #${id}`,
  alliances: [
    { color: 'blue', score, teams: [{ team: team(a), sitting: false }] },
    { color: 'red', score, teams: [{ team: team(b), sitting: false }] },
  ],
});

// Twelve teams; team n has true level 10 * (13 - n), so 1 is the strongest.
const level = (n: number) => 10 * (13 - n);
const pairs: [number, number][] = [];
for (let a = 1; a <= 12; a++) for (let b = a + 1; b <= 12; b++) pairs.push([a, b]);
const quals = (upto = pairs.length) =>
  pairs.slice(0, upto).map(([a, b]) => m(a, b, level(a) + level(b)));

describe('championForecast', () => {
  it('pairs by rank and picks the strongest pair when qualification is over', () => {
    const f = championForecast(quals())!;
    expect(f.scheduled).toBe(false);
    expect(f.remaining).toBe(0);
    const top = f.alliances[0]!;
    expect(top.teams.map((t) => t.id).sort((a, b) => a - b)).toEqual([1, 2]);
    expect(top.chanceFormed).toBeGreaterThan(0.9);
    expect(top.chanceWin).toBeGreaterThan(0.4);
  });

  it('gives the same answer for the same data, and sensible chances', () => {
    const matches = quals();
    expect(championForecast(matches)).toEqual(championForecast(matches));
    const f = championForecast(matches, { limit: 10, rawChances: true })!;
    const total = f.alliances.reduce((n, a) => n + a.chanceWin, 0);
    expect(total).toBeGreaterThan(0.99);
    expect(total).toBeLessThanOrEqual(1.0001);
    for (const a of f.alliances) expect(a.chanceFormed).toBeGreaterThanOrEqual(a.chanceWin);
  });

  it('replays the matches still to be played, and is less sure while they are', () => {
    const played = pairs.slice(0, 36).map(([a, b]) => m(a, b, level(a) + level(b)));
    const to = pairs.slice(36).map(([a, b]) => m(a, b, null));
    const f = championForecast([...played, ...to])!;
    expect(f.remaining).toBe(pairs.length - 36);
    const done = championForecast(quals())!;
    expect(f.alliances[0]!.chanceWin).toBeLessThanOrEqual(done.alliances[0]!.chanceWin + 0.05);
    expect(f.alliances.length).toBeGreaterThan(0);
  });

  it('uses finals alliances that are on the schedule, with the real scores of those played', () => {
    const finals = [
      m(1, 2, 90, FINALS_ROUND),
      m(3, 4, 150, FINALS_ROUND),
      m(5, 6, 20, FINALS_ROUND),
    ];
    const f = championForecast([...quals(), ...finals])!;
    expect(f.scheduled).toBe(true);
    expect(f.finalists).toBe(3);
    expect(f.alliances[0]!.teams.map((t) => t.id).sort((a, b) => a - b)).toEqual([3, 4]);
    expect(f.alliances[0]!.chanceWin).toBeGreaterThan(0.99);
    expect(f.teamChances.get(3)).toBeGreaterThan(0.99);
  });

  it('treats a tiebreaker match for the same pair as one alliance', () => {
    const f = championForecast([
      ...quals(),
      m(1, 2, 100, FINALS_ROUND),
      m(1, 2, 120, FINALS_ROUND),
      m(3, 4, 110, FINALS_ROUND),
    ])!;
    expect(f.finalists).toBe(2);
    expect(f.alliances[0]!.teams.map((t) => t.id).sort((a, b) => a - b)).toEqual([1, 2]);
  });

  it('has nothing to say without matches', () => {
    expect(championForecast([])).toBeNull();
    expect(championForecast(quals(2))).toBeNull();
  });

  it('before any match is played, points to the teams with the best season skills', () => {
    const teams = Array.from({ length: 12 }, (_, i) => team(i + 1));
    // Team 1 has the best season skills, team 12 the worst.
    const skills = new Map(teams.map((t) => [t.id, 400 - t.id * 25]));
    const f = championForecast([], { teams, skills })!;
    expect(f.basis).toBe('skills');
    expect(f.scheduled).toBe(false);
    expect(f.topTeams.length).toBe(6);
    expect(f.topTeams[0]!.team.id).toBeLessThanOrEqual(3);
    // The strongest teams are far likelier than the weakest, but nothing is certain this early.
    expect(f.topTeams[0]!.chance).toBeGreaterThan(f.teamChances.get(12) ?? 0);
    for (const t of f.topTeams) expect(t.chance).toBeLessThan(0.95);
    expect(championForecast([], { teams })).toBeNull();
    // Teams with no skills score, or a score of zero, never appear: nothing is known about them.
    const sparse = new Map<number, number>([
      [1, 300],
      [2, 280],
      [3, 260],
      [4, 240],
      [5, 220],
      [6, 0],
    ]);
    const g = championForecast([], { teams, skills: sparse })!;
    for (const x of g.topTeams) expect(x.team.id).toBeLessThanOrEqual(5);
    expect([...g.teamChances.keys()].every((id) => id <= 5)).toBe(true);
    expect(championForecast([], { teams: teams.slice(0, 3), skills })).toBeNull();
  });

  it('keeps chances modest while qualification is unfinished, and unlocks them as it ends', () => {
    const played = pairs.slice(0, 36).map(([a, b]) => m(a, b, level(a) + level(b)));
    const to = pairs.slice(36).map(([a, b]) => m(a, b, null));
    const raw = championForecast([...played, ...to], { rawChances: true })!;
    const soft = championForecast([...played, ...to])!;
    expect(soft.alliances[0]!.chanceWin).toBeLessThan(raw.alliances[0]!.chanceWin);
    expect(soft.alliances[0]!.chanceFormed).toBeLessThanOrEqual(0.97);
    // Finished qualification: pairs are settled, and chances are tempered only a little.
    const done = championForecast(quals())!;
    const doneRaw = championForecast(quals(), { rawChances: true })!;
    expect(done.alliances[0]!.chanceWin).toBeLessThan(doneRaw.alliances[0]!.chanceWin);
    expect(done.alliances[0]!.chanceWin).toBeGreaterThan(doneRaw.alliances[0]!.chanceWin - 0.2);
    expect(done.alliances[0]!.chanceFormed).toBeGreaterThan(0.99);
  });

  it('weighs tempering by how much is left, and not at all once finals are scored', () => {
    expect(temperWeight(0, false)).toBeCloseTo(0.12);
    expect(temperWeight(0.5, false)).toBeGreaterThan(temperWeight(0.1, false));
    expect(temperWeight(1, false)).toBe(0.5);
    expect(temperWeight(0.5, true)).toBe(0);
  });
});
