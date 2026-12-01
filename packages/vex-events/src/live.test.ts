import { describe, expect, it } from 'vitest';
import {
  NO_BAGS,
  eventDates,
  insights,
  isEventLive,
  isOnToday,
  isPlayed,
  levelUpRoom,
  levelUpScore,
  levelUpSupply,
  movement,
  setLevelUpCount,
  type Match,
} from './index';

const match = (over: Partial<Match> = {}, score = 0): Match => ({
  id: 1,
  round: 2,
  name: 'Qualifier #1',
  alliances: [
    { color: 'red', score, teams: [{ team: { id: 1, name: '1A' } }] },
    { color: 'blue', score, teams: [{ team: { id: 2, name: '2B' } }] },
  ],
  ...over,
});

const now = Date.parse('2026-11-14T10:00:00Z');

describe('which matches have a result', () => {
  it('a match that has only just started is not counted at zero', () => {
    expect(isPlayed(match({ started: '2026-11-14T09:58:00Z' }), now)).toBe(false);
    expect(isPlayed(match({ started: '2026-11-14T09:30:00Z' }), now)).toBe(true);
    expect(isPlayed(match({ started: '2026-11-14T09:58:00Z', scored: true }), now)).toBe(true);
    expect(isPlayed(match({ started: '2026-11-14T09:58:00Z' }, 40), now)).toBe(true);
    expect(isPlayed(match({ scheduled: '2026-11-14T11:00:00Z' }), now)).toBe(false);
  });

  it('predictions leave out a match still being played', () => {
    const done = match({ id: 1, started: '2026-01-01T09:00:00Z' }, 60);
    const going = match({ id: 2, started: new Date().toISOString() });
    expect(insights([done, going]).contributions[0]!.average).toBe(60);
  });
});

describe('when an event is live', () => {
  const e = { start: '2026-11-14T00:00:00-05:00', end: '2026-11-14T00:00:00-05:00' };

  it('uses the date on this device', () => {
    expect(isOnToday(e, new Date(2026, 10, 14, 0, 30))).toBe(true);
    expect(isOnToday(e, new Date(2026, 10, 14, 23, 30))).toBe(true);
    expect(isOnToday(e, new Date(2026, 10, 15, 0, 30))).toBe(false);
  });

  it('is also live while matches are close to now, whatever the date here', () => {
    const later = new Date(2026, 10, 16);
    expect(isEventLive(e, [], later)).toBe(false);
    const near = match({ scheduled: new Date(later.getTime() + 3600_000).toISOString() });
    expect(isEventLive(e, [near], later)).toBe(true);
  });
});

describe('dates in the reader’s own order', () => {
  const e = { start: '2026-10-09T00:00:00-04:00', end: '2026-10-10T00:00:00-04:00' };
  it('keeps the month beside the first day in American English', () => {
    expect(eventDates(e, 'en-US').replace(/\s/g, ' ')).toBe('Oct 9 – 10, 2026');
    expect(eventDates(e, 'en-GB')).toBe('9–10 Oct 2026');
  });
});

describe('movement between updates', () => {
  const c = (id: number, contribution: number) => ({
    team: { id, name: String(id) },
    contribution,
    played: 1,
    average: contribution,
  });
  it('counts places climbed and points gained', () => {
    const moved = movement([c(1, 30), c(2, 20)], [c(2, 35), c(1, 28), c(3, 10)]);
    expect(moved.get(2)).toEqual({ places: 1, points: 15 });
    expect(moved.get(1)).toEqual({ places: -1, points: -2 });
    expect(moved.has(3)).toBe(false);
  });
});

describe('Level Up score', () => {
  it('uses the points for each goal and totals each colour', () => {
    const counts = {
      L4: 1,
      'blue-L3': 1,
      'blue-L2': 1,
      'blue-L1': 1,
      'blue-floor': 1,
      'red-L3': 2,
      'red-L2': 0,
      'red-L1': 0,
      'red-floor': 0,
    };
    expect(levelUpScore(counts)).toEqual({ total: 62, bags: 7, blue: 22, red: 24, L4: 16 });
  });

  it('knows how many bean bags each match has', () => {
    expect(levelUpSupply('teamwork')).toBe(38);
    expect(levelUpSupply('skills')).toBe(29);
  });

  it('lets only yellow bean bags onto L4', () => {
    expect(setLevelUpCount(NO_BAGS, 'L4', 50, 'teamwork').L4).toBe(6);
    expect(setLevelUpCount(NO_BAGS, 'L4', 50, 'skills').L4).toBe(5);
  });

  it('fills a colour with its own bean bags and the yellow ones nobody else has', () => {
    expect(levelUpRoom(NO_BAGS, 'blue-L3', 'teamwork')).toBe(22);
    expect(levelUpRoom(NO_BAGS, 'red-floor', 'skills')).toBe(17);
    // 20 on blue uses four yellow bags, which leaves two.
    const counts = setLevelUpCount(NO_BAGS, 'blue-L3', 20, 'teamwork');
    expect(levelUpRoom(counts, 'L4', 'teamwork')).toBe(2);
    expect(levelUpRoom(counts, 'red-L1', 'teamwork')).toBe(18);
    // The same colour's other levels share what is left.
    expect(levelUpRoom(counts, 'blue-L2', 'teamwork')).toBe(2);
  });

  it('never counts more bean bags than exist', () => {
    let counts = setLevelUpCount(NO_BAGS, 'L4', 6, 'teamwork');
    counts = setLevelUpCount(counts, 'blue-L3', 500, 'teamwork');
    counts = setLevelUpCount(counts, 'red-L3', 500, 'teamwork');
    expect(levelUpScore(counts).bags).toBe(38);
    expect(levelUpRoom(counts, 'blue-floor', 'teamwork')).toBe(0);
    expect(setLevelUpCount(counts, 'blue-L3', -4, 'teamwork')['blue-L3']).toBe(0);
    expect(setLevelUpCount(counts, 'blue-L3', NaN, 'teamwork')['blue-L3']).toBe(0);
    expect(setLevelUpCount(NO_BAGS, 'red-L1', 2.9, 'teamwork')['red-L1']).toBe(2);
  });
});
