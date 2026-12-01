import { describe, expect, it } from 'vitest';
import { eventsOf, seasonRating, starRating, type EventMatches, type Match } from './index';

let id = 0;
/** A played TeamWork match between two teams with a shared score. */
const m = (a: number, b: number, score: number, event = 1, division = 1): Match => ({
  id: ++id,
  event: { id: event, name: `Event ${event}`, code: null },
  division: { id: division, name: 'D1', code: null },
  round: 2,
  instance: 1,
  matchnum: id,
  scheduled: null,
  started: 'yes',
  field: 'A',
  scored: true,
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

const PAIRS = [
  [1, 2],
  [1, 3],
  [1, 4],
  [2, 3],
  [2, 4],
  [3, 4],
  [1, 2],
  [3, 4],
] as const;
/** An event where every score is the exact sum of the teams' true contributions. */
const event = (eventId: number, start: string, truth: Record<number, number>): EventMatches => ({
  eventId,
  start,
  matches: PAIRS.map(([a, b]) => m(a, b, truth[a]! + truth[b]!, eventId)),
});
const truth = { 1: 80, 2: 60, 3: 40, 4: 20 };
const skills = new Map(Object.entries(truth).map(([t, c]) => [Number(t), 2 * c + 10]));

describe('seasonRating', () => {
  it('recovers the points a team adds, with a range around it', () => {
    const r = seasonRating(1, [event(10, '2026-10-01', truth)], { skills })!;
    expect(r.pointsAdded).toBeCloseTo(80, 3);
    expect(r.low).toBeLessThan(80);
    expect(r.high).toBeGreaterThan(80);
    expect(r.matches).toBe(4);
    expect(r.events[0]).toMatchObject({ eventId: 10, place: 1, of: 4, weight: 1 });
    expect(r.percentile).toBe(100);
  });

  it('weights recent events more, because robots improve', () => {
    const early = event(10, '2026-09-01', { ...truth, 1: 40 });
    const late = event(11, '2026-11-01', truth);
    const r = seasonRating(1, [early, late], { skills })!;
    expect(r.pointsAdded).toBeGreaterThan(60); // closer to the recent 80 than the old 40
    expect(r.events.map((e) => e.eventId)).toEqual([11, 10]); // newest first
    expect(r.events[0]!.weight).toBeGreaterThan(r.events[1]!.weight);
    // Without recency, the newer event counts for less than with it.
    const flat = seasonRating(1, [early, late], { skills, halfLifeDays: Infinity })!;
    expect(flat.events[0]!.weight).toBeLessThan(r.events[0]!.weight);
  });

  it('counts each team it met once, even when it met them at two events', () => {
    const r = seasonRating(1, [event(10, '2026-10-01', truth), event(11, '2026-11-01', truth)], {
      skills,
    })!;
    // Teams 2, 3 and 4 were at both events: three teams, not six comparisons.
    expect(r.comparedWith).toBe(3);
    expect(r.percentile).toBe(100);
  });

  it('places a weak team low among the teams it met', () => {
    const r = seasonRating(4, [event(10, '2026-10-01', truth)], { skills })!;
    expect(r.events[0]).toMatchObject({ place: 4, of: 4 });
    expect(r.percentile).toBe(0);
  });

  it('is null for a team without TeamWork matches', () => {
    expect(seasonRating(99, [event(10, '2026-10-01', truth)], { skills })).toBeNull();
    expect(seasonRating(1, [])).toBeNull();
  });
});

describe('eventsOf', () => {
  it('lists each event and division once, from qualification matches only', () => {
    const finals = { ...m(1, 2, 100, 5, 2), round: 5 };
    expect(eventsOf([m(1, 2, 50, 5, 2), m(1, 3, 60, 5, 2), m(1, 4, 70, 6, 1), finals])).toEqual([
      { eventId: 5, division: 2 },
      { eventId: 6, division: 1 },
    ]);
  });
});

describe('starRating', () => {
  it('is the share of teams out-rated, out of five, to one decimal', () => {
    expect(starRating(100)).toBe(5);
    expect(starRating(50)).toBe(2.5);
    expect(starRating(87)).toBe(4.4);
    expect(starRating(0)).toBe(0);
    expect(starRating(250)).toBe(5);
    expect(starRating(-3)).toBe(0);
  });
});
