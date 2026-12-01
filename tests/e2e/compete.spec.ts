import { readFile } from 'node:fs/promises';
import { expect, test, type Page, type Route } from '@playwright/test';

/**
 * Compete against a stand-in for the VEX Events API. The responses follow the
 * shapes the real API returned on 2026-11-11, with made-up teams and events.
 * The test build points at a stand-in proxy, https://proxy.e2e.test (see
 * playwright.config.ts); no real key or proxy is used in tests.
 */

const PROXY = 'https://proxy.e2e.test';
const OWN_KEY = 'test-own-key-for-e2e';
const ref = (id: number, name: string) => ({ id, name, code: null });
const loc = (city: string) => ({
  venue: 'Test Gym',
  address_1: '',
  address_2: null,
  city,
  region: 'Ohio',
  postcode: '43000',
  country: 'United States',
});
const page = (data: unknown[]) => ({
  meta: { current_page: 1, last_page: 1, total: data.length, per_page: 250 },
  data,
});

const SEASON = {
  id: 203,
  name: 'VEX IQ Robotics Competition 2026-2027: Level Up',
  program: ref(41, 'VEX IQ Robotics Competition'),
  start: '2026-04-30T17:00:00-04:00',
  end: '2027-04-30T17:00:00-04:00',
  years_start: 2026,
  years_end: 2027,
};

const team = (id: number, number: string, name: string) => ({
  id,
  number,
  team_name: name,
  robot_name: '',
  organization: 'Test Robotics Club',
  location: loc('Columbus'),
  registered: true,
  program: ref(41, 'VEX IQ Robotics Competition'),
  grade: 'Middle School',
});
type T = ReturnType<typeof team>;
const A = team(11, '1001A', 'Gearheads');
const B = team(22, '2002B', 'Sprockets');
const C = team(33, '3003C', 'Axles');
const D = team(44, '4004D', 'Pulleys');
const TEAMS = [A, B, C, D];

const event = (id: number, sku: string, name: string, day: string, level = 'Other') => ({
  id,
  sku,
  name,
  start: `${day}T00:00:00-05:00`,
  end: `${day}T00:00:00-05:00`,
  season: ref(203, SEASON.name),
  program: ref(41, 'VEX IQ Robotics Competition'),
  location: loc('Dayton'),
  divisions: [{ id: 1, name: 'Division 1', order: 1 }],
  level,
  ongoing: false,
  awards_finalized: true,
});
const PAST = event(500, 'RE-VIQRC-26-0500', 'Fall Qualifier', '2026-10-10');
const FUTURE = event(600, 'RE-VIQRC-26-0600', 'Spring Invitational', '2099-03-01', 'Signature');

// Contributions: A = 80, B = 60, C = 40, D = 20; every played score is the exact sum.
const POINTS: Record<number, number> = { 11: 80, 22: 60, 33: 40, 44: 20 };
let n = 0;
const match = (a: T, b: T, played = true) => {
  n++;
  const score = played ? POINTS[a.id]! + POINTS[b.id]! : 0;
  const mm = String(n).padStart(2, '0');
  return {
    id: n,
    event: ref(500, PAST.name),
    division: ref(1, 'Division 1'),
    round: 2,
    instance: 1,
    matchnum: n,
    scheduled: `2026-10-10T10:${mm}:00-05:00`,
    started: played ? `2026-10-10T10:${mm}:30-05:00` : null,
    field: 'Field 1',
    scored: false,
    name: `TeamWork #${n}`,
    alliances: [
      { color: 'blue', score, teams: [{ team: ref(a.id, a.number), sitting: false }] },
      { color: 'red', score, teams: [{ team: ref(b.id, b.number), sitting: false }] },
    ],
  };
};
const MATCHES = [
  match(A, B),
  match(A, C),
  match(A, D),
  match(B, C),
  match(B, D),
  match(C, D),
  match(A, B),
  match(C, D),
  match(A, D, false), // not played yet: expected 100
];

const ranking = (t: T, rank: number, avg: number) => ({
  id: rank,
  event: ref(500, PAST.name),
  division: ref(1, 'Division 1'),
  rank,
  team: ref(t.id, t.number),
  wins: 0,
  losses: 0,
  ties: 0,
  wp: 0,
  ap: 0,
  sp: 0,
  high_score: avg + 15,
  average_points: avg,
  total_points: avg * 2,
});
const RANKINGS = [ranking(A, 1, 135), ranking(B, 2, 120), ranking(C, 3, 105), ranking(D, 4, 90)];

const skill = (t: T, type: string, score: number) => ({
  id: score + t.id,
  event: ref(500, PAST.name),
  team: ref(t.id, t.number),
  type,
  season: ref(203, SEASON.name),
  division: null,
  rank: 1,
  score,
  attempts: 2,
});
const SKILLS = [
  skill(A, 'driver', 100),
  skill(A, 'programming', 60),
  skill(B, 'driver', 130),
  skill(B, 'programming', 40),
];

const AWARDS = [
  {
    id: 1,
    event: ref(500, PAST.name),
    order: 80,
    title: 'Excellence Award - Middle School (IQ)',
    qualifications: ['National Championship'],
    designation: null,
    classification: null,
    teamWinners: [{ division: ref(1, 'Division 1'), team: ref(11, '1001A') }],
    individualWinners: { 0: 'Someone' },
  },
];

const world = (t: T, rank: number, driver: number, programming: number, region = 'Ohio') => ({
  rank,
  team: {
    id: t.id,
    team: t.number,
    teamName: t.number,
    organization: t.organization,
    city: 'Columbus',
    region,
    country: 'United States',
    gradeLevel: 'Middle School',
    eventRegion: region,
  },
  event: { sku: PAST.sku, startDate: '2026-10-10' },
  scores: {
    score: driver + programming,
    programming,
    driver,
    maxProgramming: programming,
    maxDriver: driver,
  },
  eligible: true,
});
const WORLD = [world(B, 1, 130, 40), world(A, 2, 100, 60), world(C, 3, 50, 10, 'Texas')];

function answer(path: string, params: URLSearchParams): unknown {
  if (path === '/seasons') return page([SEASON]);
  if (path === '/teams') return page(TEAMS.filter((t) => t.number === params.get('number[]')));
  if (path === '/events') {
    const sku = params.get('sku[]');
    if (sku) return page([PAST, FUTURE].filter((e) => e.sku === sku));
    const level = params.get('level[]');
    const start = params.get('start');
    return page(
      [PAST, FUTURE].filter(
        (e) => (!level || e.level === level) && (!start || e.start.slice(0, 10) >= start),
      ),
    );
  }
  const t = /^\/teams\/(\d+)\/(\w+)$/.exec(path);
  if (t) {
    const id = Number(t[1]);
    const mine = <X extends { team?: { id: number } }>(list: X[]) =>
      list.filter((x) => x.team?.id === id);
    switch (t[2]) {
      case 'events':
        return page(id === 11 ? [PAST, FUTURE] : [PAST]);
      case 'matches':
        return page(
          MATCHES.filter((m) => m.alliances.some((a) => a.teams.some((x) => x.team.id === id))),
        );
      case 'rankings':
        return page(mine(RANKINGS));
      case 'skills':
        return page(mine(SKILLS));
      case 'awards':
        return page(AWARDS.filter((a) => a.teamWinners.some((w) => w.team.id === id)));
    }
  }
  if (path === '/events/500') return PAST;
  if (path === '/events/600') return FUTURE;
  if (path === '/events/500/teams') return page(TEAMS);
  if (path === '/events/600/teams') return page([A]);
  if (path === '/events/500/divisions/1/matches') return page(MATCHES);
  if (path === '/events/500/divisions/1/rankings') return page(RANKINGS);
  if (/^\/events\/600\/divisions\/1\/(matches|rankings)$/.test(path)) return page([]);
  if (/finalistRankings$/.test(path)) return page([]);
  if (path === '/events/500/skills') return page(SKILLS);
  if (path === '/events/500/awards') return page(AWARDS);
  if (/^\/events\/600\/(skills|awards)$/.test(path)) return page([]);
  return null;
}

interface Call {
  host: string;
  path: string;
  auth: string | undefined;
}

async function fakeApi(p: Page, calls: Call[]) {
  const cors = { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/json' };
  const world = (route: Route) => {
    const url = new URL(route.request().url());
    calls.push({
      host: url.host,
      path: url.pathname,
      auth: route.request().headers()['authorization'],
    });
    const grade = url.searchParams.get('grade_level');
    return route.fulfill({
      status: 200,
      headers: cors,
      body: JSON.stringify(grade === 'Middle School' ? WORLD : []),
    });
  };
  const api = (viaProxy: boolean) => async (route: Route) => {
    const req = route.request();
    const url = new URL(req.url());
    const path = url.pathname.replace('/api/v2', '');
    const auth = req.headers()['authorization'];
    calls.push({ host: url.host, path, auth });
    // The proxy adds its own key; direct requests must carry the user's key.
    if (!viaProxy && auth !== `Bearer ${OWN_KEY}`) {
      return route.fulfill({ status: 401, headers: cors, body: '{"message":"Unauthenticated."}' });
    }
    const body = answer(path, url.searchParams);
    if (body === null) return route.fulfill({ status: 404, headers: cors, body: '{}' });
    return route.fulfill({ status: 200, headers: cors, body: JSON.stringify(body) });
  };
  await p.route(`${PROXY}/api/seasons/**`, world);
  await p.route(`${PROXY}/api/v2/**`, api(true));
  await p.route('https://events.vex.com/api/seasons/**', world);
  await p.route('https://events.vex.com/api/v2/**', api(false));
}

let problems: string[] = [];
let calls: Call[] = [];

test.beforeEach(async ({ page: p }) => {
  problems = [];
  calls = [];
  p.on('pageerror', (e) => problems.push(String(e)));
  p.on('console', (m) => {
    // A 401 from the stand-in API (wrong key test) is logged by the browser; that is expected.
    if (m.type() === 'error' && !/401/.test(m.text())) problems.push(m.text());
  });
  await fakeApi(p, calls);
  await p.setViewportSize({ width: 1280, height: 860 });
});

test.afterEach(() => {
  expect(problems).toEqual([]);
});

const heading = (p: Page) => p.getByRole('heading', { level: 1 });

test('Compete works out of the box through the proxy: team, predictions, notes', async ({
  page: p,
}) => {
  await p.goto('/#/compete');
  // No setup needed: requests go through the VEX IQ Studio proxy.
  await expect(p.getByLabel('Team number or event code')).toBeVisible();

  await p.getByLabel('Team number or event code').fill(' 1001a ');
  await p.getByRole('button', { name: 'Look Up', exact: true }).click();
  await expect(heading(p)).toContainText('1001A');
  await expect(p.locator('.stat-row')).toContainText('160'); // 100 driver + 60 programming
  await expect(p.locator('.stat-row')).toContainText('#2'); // world skills rank
  // Award qualifications listed by VEX Events show on the team page.
  await expect(p.getByRole('region', { name: 'Qualified for' })).toContainText(
    'National Championship',
  );
  await expect(p.locator('.team-avatar')).toHaveText('GE'); // "Gearheads"
  await expect(p.getByRole('region', { name: 'Team rating' })).toHaveCount(0);
  await expect(p.getByRole('region', { name: 'Qualification matches' })).toHaveCount(0);
  await expect(p.locator('.event-row', { hasText: 'Spring Invitational' })).toContainText(
    'Upcoming',
  );
  await expect(p.locator('.event-row', { hasText: 'Fall Qualifier' })).toContainText('Rank 1');
  // Season charts, with a summary for screen readers.
  await expect(p.getByText('TeamWork scores this season')).toBeVisible();
  await expect(p.getByRole('img', { name: /TeamWork scores in 4 matches/ })).toBeVisible();
  await expect(p.getByText('Best skills score at each event')).toBeVisible();
  // Everything went through the proxy, and no key was ever sent from the app.
  expect(calls.length).toBeGreaterThan(0);
  expect(calls.every((c) => c.host === 'proxy.e2e.test')).toBe(true);
  expect(calls.every((c) => !c.auth)).toBe(true);

  // Scouting notes are saved on the device.
  await p.getByRole('tab', { name: 'My Notes' }).click();
  await p
    .getByRole('radiogroup', { name: 'Driving rating for 1001A' })
    .getByRole('radio', { name: '4 of 5' })
    .click();
  await p.getByRole('button', { name: 'Reliable' }).click();
  await p.getByLabel('Notes').fill('Fast lift, great driver.');
  await p.getByLabel('Notes').blur();
  await expect(p.getByText(/Saved on this device/)).toBeVisible();

  // Pin, then open the event.
  await p.getByRole('button', { name: 'Pin', exact: true }).click();
  await p.getByRole('tab', { name: /Events/ }).click();
  await p.locator('.event-row', { hasText: 'Fall Qualifier' }).click();
  await expect(heading(p)).toHaveText('Fall Qualifier');

  // My team's next match, with the expected score (80 + 20).
  await expect(p.getByRole('region', { name: 'Next matches for my teams' })).toContainText('≈ 100');

  // Agenda: my pinned team's day, in order, with the played count and the expected score.
  await p.getByRole('tab', { name: 'Agenda' }).click();
  const agenda = p.getByRole('region', { name: 'Agenda' });
  // The organizers' agenda lives on the VEX Events page; the match schedule is worked out here.
  await expect(agenda.getByRole('button', { name: 'Open the agenda on VEX Events' })).toBeVisible();
  await expect(agenda).toContainText('Qualification matches');
  // The organizers' agenda can be pasted in and stays on this device.
  await agenda.getByRole('button', { name: /Paste the agenda here/ }).click();
  await agenda.getByRole('textbox').fill('Test Event Agenda\n8:30 : Open\n12:00~13:00 Lunch');
  await agenda.getByRole('button', { name: 'Save agenda' }).click();
  const saved = agenda.getByRole('list', { name: 'Event agenda' });
  await expect(saved.locator('li').nth(1)).toContainText('8:30');
  await expect(saved.locator('li').nth(1)).toContainText('Open');
  await expect(saved.locator('li.heading')).toHaveText('Test Event Agenda');
  await expect(agenda.getByLabel('Team')).toHaveValue('1001A');
  await expect(agenda).toContainText('4 of 5');
  await expect(agenda.locator('.agenda-item')).toHaveCount(5);
  await expect(agenda.locator('.agenda-item.done')).toHaveCount(4);
  await expect(agenda.locator('.agenda-item').last()).toContainText('≈ 100');

  // Predictions: contributions ranked from shared scores, with honest accuracy.
  // Too few matches have both teams' skills here, so the model says it uses matches only.
  await p.getByRole('tab', { name: 'Predictions' }).click();
  const rows = p.locator('.data-table tbody tr');
  await expect(rows.nth(0)).toContainText('1001A');
  await expect(rows.nth(3)).toContainText('4004D');
  await p.getByRole('button', { name: /How are contributions/ }).click();
  await expect(p.locator('.insight-card').last()).toContainText('stay close to average');
  await expect(p.locator('.insight-card').last()).toContainText('off by');

  await p.getByRole('tab', { name: /Matches/ }).click();
  await expect(p.locator('tr.upcoming td.expected').first()).toHaveText('≈ 100');

  // Excellence: top 40% of 4 teams = 2, in qualification, Robot Skills and autonomous coding.
  await p.getByRole('tab', { name: 'Excellence' }).click();
  await expect(p.getByText('top 40% = 2 of 4 teams · 2 eligible')).toBeVisible();
  const ex = (team: string) => p.locator('.data-table tbody tr', { hasText: team });
  await expect(ex('1001A')).toContainText('Eligible');
  await expect(ex('1001A')).toContainText('Excellence'); // the actual winner is marked
  await expect(ex('2002B')).toContainText('Eligible');
  await expect(ex('3003C')).toContainText('No autonomous score');
  // A stricter share changes the cut-off.
  await p.getByLabel('Share of teams').selectOption('0.3');
  await expect(p.getByText('top 30% = 2 of 4 teams')).toBeVisible();

  // Reloading keeps the page and tab; Back returns to the team.
  await expect(p).toHaveURL(/#\/compete\/event\/500\/excellence$/);
  await p.reload();
  await expect(heading(p)).toHaveText('Fall Qualifier');
  await expect(p.getByRole('tab', { name: 'Excellence' })).toHaveAttribute('aria-selected', 'true');
  await p.goBack();
  await expect(heading(p)).toContainText('1001A');
  await p.goForward();
  await expect(heading(p)).toHaveText('Fall Qualifier');

  // Rankings sort by any column.
  await p.getByRole('tab', { name: 'Rankings' }).click();
  // Matches played, with a drop-down for each team: 4 played, the lowest (100) dropped.
  await p.getByRole('button', { name: 'Show the matches of 1001A' }).click();
  const detail = p.locator('.rank-detail');
  await expect(detail).toContainText('4 played');
  await expect(detail).toContainText('1 dropped');
  await expect(detail.locator('li.dropped')).toHaveCount(1);
  await expect(detail.locator('li.dropped')).toContainText('100');
  await expect(detail.locator('li.dropped')).toContainText('Dropped');
  await p.getByRole('button', { name: 'Hide the matches of 1001A' }).click();
  await expect(detail).toHaveCount(0);
  const firstRow = p.locator('.data-table tbody tr').first();
  await expect(firstRow).toContainText('1001A');
  await p.getByRole('button', { name: 'Average' }).click();
  await expect(firstRow).toContainText('1001A'); // highest first
  await p.getByRole('button', { name: 'Average' }).click();
  await expect(firstRow).toContainText('4004D'); // lowest first

  // The Teams tab shows contributions and my rating, and exports scouting as CSV.
  await p.getByRole('tab', { name: /Teams/ }).click();
  await expect(p.getByRole('img', { name: /Rating for 1001A: 4.0 of 5/ })).toBeVisible();
  const download = p.waitForEvent('download');
  await p.getByRole('button', { name: 'Export CSV' }).click();
  const csv = await readFile((await (await download).path())!, 'utf8');
  expect(csv).toContain('1001A,Gearheads');
  expect(csv).toContain('Fast lift, great driver.');
  expect(csv).toContain('Reliable');

  // Skills standings and awards.
  await p.getByRole('tab', { name: 'Skills' }).click();
  await expect(rows.first()).toContainText('2002B');
  await expect(rows.first()).toContainText('170');
  await p.getByRole('tab', { name: /Awards/ }).click();
  await expect(p.getByText('Excellence Award - Middle School')).toBeVisible();

  // Notes survive a reload.
  await p.reload();
  await p.getByRole('group', { name: 'My Teams' }).getByRole('button', { name: '1001A' }).click();
  await p.getByRole('tab', { name: 'My Notes' }).click();
  await expect(p.getByLabel('Notes')).toHaveValue('Fast lift, great driver.');
});

test('Compete explore: find events, world skills, compare, and a personal key', async ({
  page: p,
}) => {
  await p.goto('/#/compete');

  // Find Events: whole season, then filtered by level.
  await p
    .getByRole('group', { name: 'Explore' })
    .getByRole('button', { name: 'Find Events' })
    .click();
  await expect(heading(p)).toHaveText('Find Events');
  await p.getByRole('tab', { name: 'Whole season' }).click();
  await expect(p.getByRole('button', { name: /Fall Qualifier/ })).toBeVisible();
  await p.getByLabel('Level').selectOption('Signature');
  await expect(p.getByRole('button', { name: /Spring Invitational/ })).toBeVisible();
  await expect(p.getByRole('button', { name: /Fall Qualifier/ })).toHaveCount(0);

  // Rules: organised in tabs, with a dropped-scores calculator and links to the official manual.
  await p.getByRole('group', { name: 'Explore' }).getByRole('button', { name: 'Rules' }).click();
  await expect(heading(p)).toHaveText('Rules');
  await expect(p.getByRole('list', { name: 'At a glance' })).toContainText('60 s');
  await expect(p.getByRole('region', { name: 'A match in four steps' })).toBeVisible();
  await p.getByRole('tab', { name: 'Ranking' }).click();
  await expect(p.getByRole('region', { name: 'From first match to champions' })).toContainText(
    '1st with 2nd',
  );
  const calc = p.getByRole('group', { name: 'Dropped scores calculator' });
  await calc.getByRole('spinbutton').fill('8');
  await expect(calc).toContainText('2 lowest scores are dropped, so 6 count');
  await calc.getByRole('spinbutton').fill('3');
  await expect(calc).toContainText('0 lowest scores are dropped, so 3 count');
  await p.getByRole('tab', { name: 'Glossary' }).click();
  await expect(p.getByRole('region', { name: 'Glossary' })).toContainText('Alliance');
  await p.getByRole('tab', { name: 'Official rules' }).click();
  await expect(p.getByRole('button', { name: 'Game Manual' })).toBeVisible();

  // World Skills: region filter and search.
  await p
    .getByRole('group', { name: 'Explore' })
    .getByRole('button', { name: 'World Skills' })
    .click();
  await expect(heading(p)).toHaveText('World Skills');
  const rows = p.locator('.data-table tbody tr');
  await expect(rows).toHaveCount(3);
  await p.getByLabel('Region').selectOption('Texas');
  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText('3003C');
  await p.getByLabel('Region').selectOption('');
  await p.getByLabel('Search teams').fill('2002');
  await expect(rows).toHaveCount(1);

  // Find Teams: search by number, then open the team.
  await p
    .getByRole('group', { name: 'Explore' })
    .getByRole('button', { name: 'Find Teams' })
    .click();
  await expect(heading(p)).toHaveText('Find Teams');
  await expect(p.locator('.find-team')).toHaveCount(3);
  await p.getByLabel('Search teams').fill('3003');
  await expect(p.locator('.find-team')).toHaveCount(1);
  await p.locator('.find-team').click();
  await expect(heading(p)).toContainText('3003C');

  // Compare: the best value in each row is marked.
  await p
    .getByRole('group', { name: 'Explore' })
    .getByRole('button', { name: 'Compare Teams' })
    .click();
  await p.getByLabel('Add a team').fill('1001a');
  await p.getByLabel('Add a team').press('Enter');
  await p.getByLabel('Add a team').fill('2002B');
  await p.getByLabel('Add a team').press('Enter');
  const best = p.getByRole('row', { name: /Best skills/ });
  await expect(best).toContainText('160');
  await expect(best.locator('td.best')).toHaveText('170');
  await expect(p.getByRole('row', { name: /World skills rank/ }).locator('td.best')).toHaveText(
    '#1',
  );

  // A personal key replaces the shared one; a wrong key is refused first.
  await p.getByRole('button', { name: 'Settings' }).click();
  await expect(p.getByText('VEX IQ Studio connection', { exact: true })).toBeVisible();
  await p.getByLabel('Your own key (optional)').fill('wrong');
  await p.getByRole('button', { name: 'Save' }).click();
  await expect(p.getByText('VEX Events did not accept the API key')).toBeVisible();
  await p.getByLabel('Your own key (optional)').fill(OWN_KEY);
  await p.getByRole('button', { name: 'Save' }).click();
  await expect(p.getByText('Saved · ends in …or-e2e')).toBeVisible();
  calls.length = 0;
  await p.getByRole('button', { name: 'Compete', exact: true }).click();
  await p.getByLabel('Team number or event code').fill('re-viqrc-26-0600');
  await p.getByRole('button', { name: 'Look Up', exact: true }).click();
  await expect(heading(p)).toHaveText('Spring Invitational');
  await expect(p.getByText('This event has not started.')).toBeVisible();
  // Before the first match: an expected order from season skills, and a note on predictions.
  await expect(p.getByRole('region', { name: 'Expected order' })).toContainText('Not official');
  await p.getByRole('tab', { name: 'Predictions' }).click();
  await expect(p.getByText('Predictions appear once teams have season skills')).toBeVisible();
  expect(calls.length).toBeGreaterThan(0);
  // With a personal key, requests go straight to VEX Events, with that key on API v2
  // (the world skills list is public and gets no key).
  expect(calls.every((c) => c.host === 'events.vex.com')).toBe(true);
  expect(
    calls.every((c) => c.path.startsWith('/api/seasons/') || c.auth === `Bearer ${OWN_KEY}`),
  ).toBe(true);
  expect(
    calls.filter((c) => c.path.startsWith('/api/seasons/')).every((c) => c.auth === undefined),
  ).toBe(true);

  // Unknown teams are reported plainly.
  await p.getByRole('button', { name: 'Compete', exact: true }).click();
  await p.getByLabel('Team number or event code').fill('9999Z');
  await p.getByRole('button', { name: 'Look Up', exact: true }).click();
  await expect(p.getByText(/No VEX IQ team has the number/)).toBeVisible();
});

test('Organization page lists the teams of a school or club', async ({ page: p }) => {
  await p.goto('/#/compete/team/1001A');
  await expect(heading(p)).toContainText('1001A');
  await p.getByRole('button', { name: 'Test Robotics Club' }).click();
  await expect(heading(p)).toHaveText('Test Robotics Club');
  await expect(p).toHaveURL(/#\/compete\/org\/Test%20Robotics%20Club$/);
  // Each team appears once, even though the skills lists are fetched per grade.
  const rows = p.locator('.data-table tbody tr');
  await expect(rows.first()).toContainText('2002B');
  const teams = (await rows.locator('.org-team strong').allInnerTexts()).sort();
  expect(new Set(teams).size).toBe(teams.length);
  await rows.filter({ hasText: '1001A' }).getByRole('button').click();
  await expect(heading(p)).toContainText('1001A');
});
