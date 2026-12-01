import { describe, expect, it, vi } from 'vitest';
import { createEventsClient, insights, toCsv, type Match } from './index';

let id = 0;
/** A played TeamWork match between two teams with a shared score. */
const m = (a: number, b: number, score: number | null, played = true): Match => ({
  id: ++id,
  round: 2,
  instance: 1,
  matchnum: id,
  scheduled: `2026-11-07T10:${String(id).padStart(2, '0')}:00-05:00`,
  started: played ? 'yes' : null,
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

describe('insights', () => {
  // True contributions: team 1 = 80, 2 = 60, 3 = 40, 4 = 20. Every score is the exact sum.
  const truth: Record<number, number> = { 1: 80, 2: 60, 3: 40, 4: 20 };
  const pairs = [
    [1, 2],
    [1, 3],
    [1, 4],
    [2, 3],
    [2, 4],
    [3, 4],
    [1, 2],
    [3, 4],
  ] as const;
  const matches = pairs.map(([a, b]) => m(a, b, truth[a]! + truth[b]!));

  // Season skills that agree with the truth: skills = 2 × contribution + 10.
  const skills = new Map([1, 2, 3, 4].map((t) => [t, 2 * truth[t]! + 10]));
  skills.set(5, 2 * 30 + 10); // a team that has not played yet

  it('ranks teams from shared scores and, without skills, stays cautious', () => {
    const res = insights(matches);
    expect(res.usesSkills).toBe(false);
    expect(res.contributions.map((c) => c.team.name)).toEqual(['1A', '2A', '3A', '4A']);
    // Estimates are pulled towards an average team (50), never past the truth.
    for (const c of res.contributions) {
      const t = truth[c.team.id]!;
      expect(Math.abs(c.contribution - 50)).toBeLessThanOrEqual(Math.abs(t - 50) + 1e-9);
      expect(Math.abs(c.contribution - t)).toBeLessThan(15);
    }
  });

  it('recovers each team’s contribution when season skills agree', () => {
    const res = insights(matches, { skills });
    expect(res.usesSkills).toBe(true);
    for (const c of res.contributions) expect(c.contribution).toBeCloseTo(truth[c.team.id]!, 5);
  });

  it('predicts an unplayed match and reports hidden-match accuracy', () => {
    const res = insights([...matches, m(1, 4, null, false)], { skills });
    expect(res.predict(m(1, 4, null, false))).toBeCloseTo(100, 5);
    expect(res.accuracy?.matches).toBe(8);
    expect(res.accuracy!.meanError).toBeLessThan(2);
    expect(res.accuracy!.baselineError).toBeGreaterThan(20);
  });

  it('predicts a team that has not played from its skills alone', () => {
    expect(insights(matches, { skills }).predict(m(1, 5, null, false))).toBeCloseTo(110, 5);
  });

  it('does not predict for a team with no matches and no skills', () => {
    expect(insights(matches).predict(m(1, 99, null, false))).toBeNull();
    expect(insights(matches, { skills }).predict(m(1, 99, null, false))).toBeNull();
  });

  it('ignores skills that point the wrong way', () => {
    const backwards = new Map([...skills].map(([t, s]) => [t, 1000 - s]));
    expect(insights(matches, { skills: backwards }).usesSkills).toBe(false);
  });

  it('predicts nothing before any match is played', () => {
    const res = insights([m(1, 2, null, false)], { skills });
    expect(res.contributions).toEqual([]);
    expect(res.predict(m(1, 2, null, false))).toBeNull();
  });

  it('ignores unplayed matches and non-TeamWork rounds', () => {
    const finals = { ...m(1, 2, 500), round: 5 };
    const res = insights([m(1, 2, 140), m(1, 2, null, false), finals]);
    expect(res.contributions.every((c) => c.played === 1)).toBe(true);
    expect(res.accuracy).toBeNull(); // too few matches to judge
  });
});

describe('toCsv', () => {
  it('quotes cells that need it and neutralises spreadsheet formulas', () => {
    expect(
      toCsv([
        ['Team', 'Notes'],
        ['1234A', 'fast, "reliable"'],
        ['=HYPERLINK("x")', -5],
      ]),
    ).toBe('Team,Notes\r\n1234A,"fast, ""reliable"""\r\n"\'=HYPERLINK(""x"")",-5\r\n');
  });
});

describe('client extras', () => {
  const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
    new Response(JSON.stringify(body), { status, headers });

  it('retries a rate-limited request, then succeeds', async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(json({}, 429, { 'Retry-After': '2' }))
      .mockResolvedValueOnce(json({ id: 1, number: '1A' }));
    const sleep = vi.fn(async () => undefined);
    const api = createEventsClient({ apiKey: () => 'k', fetch, sleep });
    expect((await api.team(1)).number).toBe('1A');
    expect(sleep).toHaveBeenCalledWith(2000);
  });

  it('gives up after a few rate-limited tries', async () => {
    const api = createEventsClient({
      apiKey: () => 'k',
      fetch: async () => json({}, 429),
      sleep: async () => undefined,
    });
    await expect(api.team(1)).rejects.toMatchObject({ kind: 'rate-limited' });
  });

  it('uses the proxy without a key, and a personal key directly', async () => {
    const fetch = vi.fn(async (_url: string | URL | Request, _init?: RequestInit) =>
      json({ id: 1, number: '1A' }),
    );
    let key = '';
    const api = createEventsClient({
      apiKey: () => key,
      proxy: () => 'https://proxy.example/',
      fetch,
    });
    await api.team(1);
    let [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://proxy.example/api/v2/teams/1');
    expect(init.headers).toEqual({ Accept: 'application/json' });
    await api.worldSkills(203, 'Elementary').catch(() => undefined);
    expect(String((fetch.mock.calls[1] as unknown as [string])[0])).toMatch(
      /^https:\/\/proxy\.example\/api\/seasons\/203\/skills/,
    );
    key = 'mine';
    api.clearCache();
    await api.team(1);
    [url, init] = fetch.mock.calls[2] as unknown as [string, RequestInit];
    expect(url).toBe('https://events.vex.com/api/v2/teams/1');
    expect(init.headers).toEqual({ Authorization: 'Bearer mine', Accept: 'application/json' });
  });

  it('explains a broken proxy without blaming the user', async () => {
    const api = createEventsClient({
      apiKey: () => '',
      proxy: () => 'https://proxy.example',
      fetch: async () => json({ message: 'VEX Events refused the proxy key.' }, 502),
    });
    await expect(api.team(1)).rejects.toMatchObject({ kind: 'proxy' });
  });

  it('reads world skills without sending the key', async () => {
    const row = {
      rank: 1,
      team: {
        id: 7,
        team: '86995D',
        teamName: '86995D',
        organization: 'Club',
        city: 'X',
        region: 'Beijing',
        country: 'China',
        gradeLevel: 'Middle School',
        eventRegion: 'China - North',
      },
      event: { sku: 'VE-IQ-26-65767', startDate: '2026-10-04' },
      scores: { score: 350, programming: 174, driver: 176, maxProgramming: 174, maxDriver: 176 },
      eligible: false,
    };
    const fetch = vi.fn(async () => json([row]));
    const api = createEventsClient({ apiKey: () => '', fetch });
    const list = await api.worldSkills(203, 'Middle School');
    expect(list[0]?.scores.score).toBe(350);
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(
      'https://events.vex.com/api/seasons/203/skills?post_season=0&grade_level=Middle+School',
    );
    expect(init.headers).toEqual({ Accept: 'application/json' });
  });
});
