import { describe, expect, it } from 'vitest';
import { DROP_ONE_PER, droppedFor, qualificationSummaries, type Match } from './index';

let id = 0;
const q = (me: number, partner: number, score: number, over: Partial<Match> = {}): Match => ({
  id: ++id,
  event: { id: 7, name: 'Event 7', code: null },
  division: { id: 1, name: 'D1', code: null },
  round: 2,
  instance: 1,
  matchnum: id,
  scheduled: `2026-11-01T12:${String(id).padStart(2, '0')}:00Z`,
  started: 'yes',
  field: 'A',
  scored: true,
  name: `Q${id}`,
  alliances: [
    {
      color: 'blue',
      score,
      teams: [{ team: { id: me, name: `${me}A`, code: null }, sitting: false }],
    },
    {
      color: 'red',
      score,
      teams: [{ team: { id: partner, name: `${partner}A`, code: null }, sitting: false }],
    },
  ],
  ...over,
});

describe('dropped scores', () => {
  it('drops one lowest score for every four matches played', () => {
    expect(DROP_ONE_PER).toBe(4);
    expect([0, 1, 2, 3, 4, 5, 6, 7, 8, 11, 12].map(droppedFor)).toEqual([
      0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 3,
    ]);
  });

  it('marks the lowest scores and averages the rest', () => {
    const scores = [100, 50, 30, 80, 90, 70];
    const [s] = qualificationSummaries(
      scores.map((x, i) => q(1, 10 + i, x)),
      1,
    );
    expect(s).toMatchObject({ played: 6, dropped: 1, counted: 5, total: 390, average: 78 });
    expect(s!.entries.filter((e) => e.dropped).map((e) => e.score)).toEqual([30]);
    expect(s!.entries.map((e) => e.partner)).toEqual(['10A', '11A', '12A', '13A', '14A', '15A']);
  });

  it('drops two after eight matches, and nothing before four', () => {
    const eight = qualificationSummaries(
      [5, 9, 40, 40, 41, 60, 70, 80].map((x) => q(1, 2, x)),
      1,
    )[0]!;
    expect(eight.dropped).toBe(2);
    expect(eight.entries.filter((e) => e.dropped).map((e) => e.score)).toEqual([5, 9]);
    expect(eight.average).toBeCloseTo((40 + 40 + 41 + 60 + 70 + 80) / 6);
    const three = qualificationSummaries(
      [5, 9, 40].map((x) => q(1, 2, x)),
      1,
    )[0]!;
    expect(three).toMatchObject({ dropped: 0, counted: 3 });
  });

  it('marks the earlier match when scores tie for the dropped place', () => {
    const s = qualificationSummaries(
      [20, 20, 50, 60].map((x) => q(1, 2, x)),
      1,
    )[0]!;
    expect(s.entries.map((e) => e.dropped)).toEqual([true, false, false, false]);
  });

  it('keeps events apart and ignores other teams, unplayed matches and later rounds', () => {
    const other = q(1, 2, 80, { event: { id: 8, name: 'Event 8', code: null } });
    const unplayed = q(1, 2, 0, { started: null, scored: false });
    const finals = q(1, 2, 200, { round: 15 });
    const notMine = q(3, 4, 99);
    const out = qualificationSummaries([q(1, 2, 60), other, unplayed, finals, notMine], 1);
    expect(out.map((s) => [s.eventId, s.played])).toEqual([
      [7, 1],
      [8, 1],
    ]);
  });
});
