import { describe, expect, it, vi } from 'vitest';
import {
  qualificationsOf,
  EventsApiError,
  buildUrl,
  classifyQuery,
  createEventsClient,
  eventDates,
  isUpcoming,
  normalizeTeamNumber,
  skillsStandings,
  sortMatches,
  teamworkOf,
  type Match,
  type Skill,
} from './index';

const page = (data: unknown[], current = 1, last = 1) => ({
  meta: { current_page: current, last_page: last, total: data.length },
  data,
});

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

// Shapes copied from live responses (2026-11-11), trimmed.
const TEAM = {
  id: 174553,
  number: '81777A',
  team_name: 'Spicy Noodle',
  robot_name: 'SHIN',
  organization: 'Magikid Cupertino Robotics Lab',
  location: {
    venue: null,
    address_1: '',
    city: 'Cupertino',
    region: 'California',
    postcode: '95014',
    country: 'United States',
  },
  registered: true,
  program: { id: 41, name: 'VEX IQ Robotics Competition', code: 'VIQRC' },
  grade: 'Middle School',
};

const MATCH: Match = {
  id: 1,
  round: 2,
  instance: 1,
  matchnum: 1,
  scheduled: '2026-11-07T12:30:00-05:00',
  started: '2026-11-07T12:30:32-05:00',
  field: 'DRC',
  scored: false,
  name: 'TeamWork #1',
  alliances: [
    {
      color: 'blue',
      score: 96,
      teams: [{ team: { id: 1, name: '94321B', code: null }, sitting: false }],
    },
    {
      color: 'red',
      score: 96,
      teams: [{ team: { id: 2, name: '77718W', code: null }, sitting: false }],
    },
  ],
};

describe('client', () => {
  it('builds URLs with the API array form', () => {
    expect(buildUrl('https://x/api', '/teams', { number: ['1234A'], program: [41], page: 2 })).toBe(
      'https://x/api/teams?number%5B%5D=1234A&program%5B%5D=41&page=2',
    );
  });

  it('sends the key as a bearer token and asks for JSON', async () => {
    const fetch = vi.fn(async () => json(page([TEAM])));
    const api = createEventsClient({ apiKey: () => ' secret ', fetch });
    const team = await api.findTeam(' 81777a ');
    expect(team?.team_name).toBe('Spicy Noodle');
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toContain('/teams?number%5B%5D=81777A&program%5B%5D=41');
    expect(init.headers).toEqual({ Authorization: 'Bearer secret', Accept: 'application/json' });
    expect(init.credentials).toBe('omit');
  });

  it('does not call the API without a key', async () => {
    const fetch = vi.fn();
    const api = createEventsClient({ apiKey: () => '', fetch });
    await expect(api.seasons()).rejects.toMatchObject({ kind: 'no-key' });
    expect(fetch).not.toHaveBeenCalled();
  });

  it('turns HTTP failures into clear errors', async () => {
    const cases: [number, string][] = [
      [401, 'unauthorized'],
      [404, 'not-found'],
      [429, 'rate-limited'],
      [500, 'network'],
    ];
    for (const [status, kind] of cases) {
      const api = createEventsClient({
        apiKey: () => 'k',
        fetch: async () => json({}, status),
        sleep: async () => undefined,
      });
      await expect(api.team(1)).rejects.toMatchObject({ kind });
    }
    const offline = createEventsClient({
      apiKey: () => 'k',
      fetch: async () => {
        throw new TypeError('Failed to fetch');
      },
    });
    await expect(offline.team(1)).rejects.toBeInstanceOf(EventsApiError);
    const odd = createEventsClient({ apiKey: () => 'k', fetch: async () => json({ nope: 1 }) });
    await expect(odd.team(1)).rejects.toMatchObject({ kind: 'bad-response' });
  });

  it('reads every page of a list', async () => {
    const fetch = vi.fn(async (url: string | URL | Request) => {
      const p = Number(new URL(String(url)).searchParams.get('page'));
      return json(page([{ ...TEAM, id: p, number: `${p}A` }], p, 3));
    });
    const api = createEventsClient({ apiKey: () => 'k', fetch });
    const teams = await api.eventTeams(9);
    expect(teams.map((t) => t.number)).toEqual(['1A', '2A', '3A']);
    expect(String(fetch.mock.calls[0]![0])).toContain('per_page=250');
  });

  it('shares one request for the same question within a minute', async () => {
    let t = 0;
    const fetch = vi.fn(async () => json(TEAM));
    const api = createEventsClient({ apiKey: () => 'k', fetch, now: () => t });
    await api.team(1);
    await api.team(1);
    expect(fetch).toHaveBeenCalledTimes(1);
    t = 61_000;
    await api.team(1);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('accepts awards whose individual winners come as an object', async () => {
    const award = {
      id: 283578,
      order: 82,
      title: 'Teamwork Champion Award (IQ)',
      qualifications: [],
      designation: null,
      classification: null,
      teamWinners: [
        {
          division: { id: 1, name: 'Division 1', code: null },
          team: { id: 174553, name: '81777A', code: null },
        },
      ],
      individualWinners: { '0': 'Alto Lab' },
    };
    const api = createEventsClient({ apiKey: () => 'k', fetch: async () => json(page([award])) });
    expect((await api.teamAwards(174553, 203))[0]?.title).toBe('Teamwork Champion Award (IQ)');
  });

  it('does not keep failed requests in the cache', async () => {
    const fetch = vi.fn().mockResolvedValueOnce(json({}, 500)).mockResolvedValueOnce(json(TEAM));
    const api = createEventsClient({ apiKey: () => 'k', fetch });
    await expect(api.team(1)).rejects.toBeTruthy();
    expect((await api.team(1)).number).toBe('81777A');
  });
});

describe('rate limits', () => {
  const noWait = async () => {};
  it('shows the last good answer when VEX Events is limiting requests', async () => {
    let t = 0;
    const onStale = vi.fn();
    const fetch = vi.fn().mockResolvedValueOnce(json(TEAM)).mockResolvedValue(json({}, 429));
    const api = createEventsClient({
      apiKey: () => 'k',
      fetch,
      sleep: noWait,
      now: () => t,
      onStale,
    });
    expect((await api.team(1)).number).toBe('81777A');
    t += 5 * 60_000; // the cached copy has expired
    expect((await api.team(1)).number).toBe('81777A');
    expect(onStale).toHaveBeenCalledTimes(1);
  });

  it('still reports the limit when there is nothing old to show', async () => {
    const api = createEventsClient({
      apiKey: () => 'k',
      fetch: async () => json({}, 429),
      sleep: noWait,
    });
    await expect(api.team(1)).rejects.toMatchObject({ kind: 'rate-limited' });
  });

  it('keeps the data of a long-finished event for hours, not a minute', async () => {
    let t = Date.parse('2026-11-12T12:00:00Z');
    const EVENT = {
      id: 77,
      sku: 'RE-VIQRC-26-0001',
      name: 'Old event',
      start: '2026-10-01T09:00:00-05:00',
      end: '2026-10-01T17:00:00-05:00',
      season: { id: 203, name: 's', code: null },
      program: { id: 41, name: 'p', code: 'VIQRC' },
      location: { venue: null, address_1: '', city: '', region: '', postcode: '', country: '' },
      divisions: [],
      level: 'Other',
    };
    const fetch = vi.fn(async (url: RequestInfo | URL) =>
      String(url).includes('/skills') ? json(page([])) : json(EVENT),
    );
    const api = createEventsClient({ apiKey: () => 'k', fetch, now: () => t });
    await api.event(77);
    await api.eventSkills(77);
    t += 30 * 60_000;
    await api.eventSkills(77);
    expect(fetch.mock.calls.filter(([u]) => String(u).includes('/skills'))).toHaveLength(1);
  });
});

describe('qualificationsOf', () => {
  it('splits levels from event codes and ignores junk', () => {
    expect(
      qualificationsOf({
        qualifications: [
          'National Championship',
          'RE-VIQRC-26-4588',
          'VE-IQ-26-66513',
          '',
          7,
          'National Championship',
        ],
      }),
    ).toEqual({
      levels: ['National Championship'],
      events: ['RE-VIQRC-26-4588', 'VE-IQ-26-66513'],
    });
    expect(qualificationsOf({ qualifications: null })).toEqual({ levels: [], events: [] });
    expect(qualificationsOf({ qualifications: 'World Championship' })).toEqual({
      levels: [],
      events: [],
    });
  });
});

describe('summaries', () => {
  const skill = (team: string, type: string, score: number): Skill => ({
    team: { id: Number(team.replace(/\D/g, '')), name: team, code: null },
    type,
    score,
  });

  it('ranks skills by combined best scores, then programming, then driver', () => {
    const rows = skillsStandings([
      skill('1A', 'driver', 100),
      skill('1A', 'driver', 120),
      skill('1A', 'programming', 50),
      skill('2A', 'driver', 90),
      skill('2A', 'programming', 80),
      skill('3A', 'driver', 120),
      skill('3A', 'programming', 50),
      skill('4A', 'driver', 10),
    ]);
    expect(rows.map((r) => [r.team.name, r.combined, r.rank])).toEqual([
      ['2A', 170, 1],
      ['1A', 170, 2],
      ['3A', 170, 2],
      ['4A', 10, 4],
    ]);
  });

  it('reads a TeamWork match as two teams with one shared score', () => {
    expect(teamworkOf(MATCH)).toEqual({
      teams: [
        { id: 1, name: '94321B', code: null },
        { id: 2, name: '77718W', code: null },
      ],
      score: 96,
    });
  });

  it('orders matches by schedule', () => {
    const later = { ...MATCH, id: 2, scheduled: '2026-11-07T13:00:00-05:00' };
    expect(sortMatches([later, MATCH]).map((m) => m.id)).toEqual([1, 2]);
  });

  it('formats event dates from the calendar date, not the time zone', () => {
    expect(
      eventDates({ start: '2026-11-07T00:00:00-05:00', end: '2026-11-07T00:00:00-05:00' }, 'en-GB'),
    ).toBe('7 Nov 2026');
    expect(
      eventDates({ start: '2026-11-07T00:00:00-05:00', end: '2026-11-08T00:00:00-05:00' }, 'en-GB'),
    ).toBe('7–8 Nov 2026');
    expect(
      isUpcoming({ start: '2026-11-07', end: '2026-11-07' }, new Date('2026-11-07T23:00:00Z')),
    ).toBe(true);
    expect(
      isUpcoming({ start: '2026-11-07', end: '2026-11-07' }, new Date('2026-11-08T01:00:00Z')),
    ).toBe(false);
  });

  it('recognises team numbers and event codes', () => {
    expect(normalizeTeamNumber(' 1234 a ')).toBe('1234A');
    expect(classifyQuery('1234a')).toBe('team');
    expect(classifyQuery('RE-VIQRC-26-4654')).toBe('event');
    expect(classifyQuery('hello')).toBeNull();
  });
});
