import type { Award, Event, IdRef, Match, Skill } from './schema';

export interface SkillsStanding {
  rank: number;
  team: IdRef;
  driver: number;
  programming: number;
  combined: number;
}

/**
 * Skills standings from individual skills results: each team's best driver
 * and best programming score, added together. Ties are broken by the higher
 * programming score, then the higher driver score (the VIQRC rule), and
 * share a rank if still equal.
 */
export function skillsStandings(skills: readonly Skill[]): SkillsStanding[] {
  const byTeam = new Map<number, Omit<SkillsStanding, 'rank' | 'combined'>>();
  for (const s of skills) {
    const row = byTeam.get(s.team.id) ?? { team: s.team, driver: 0, programming: 0 };
    if (s.type === 'driver') row.driver = Math.max(row.driver, s.score);
    else if (s.type === 'programming') row.programming = Math.max(row.programming, s.score);
    byTeam.set(s.team.id, row);
  }
  const rows = [...byTeam.values()]
    .map((r) => ({ ...r, combined: r.driver + r.programming }))
    .sort(
      (a, b) =>
        b.combined - a.combined ||
        b.programming - a.programming ||
        b.driver - a.driver ||
        a.team.name.localeCompare(b.team.name, undefined, { numeric: true }),
    );
  const out: SkillsStanding[] = [];
  rows.forEach((r, i) => {
    const prev = out[i - 1];
    const tied =
      prev &&
      prev.combined === r.combined &&
      prev.programming === r.programming &&
      prev.driver === r.driver;
    out.push({ ...r, rank: tied ? prev.rank : i + 1 });
  });
  return out;
}

/**
 * In VIQRC TeamWork matches two teams play together and share one score; the
 * API lists them as a red and a blue "alliance" with the same score.
 */
export function teamworkOf(match: Match): { teams: IdRef[]; score: number | null } {
  const teams = match.alliances.flatMap((a) =>
    a.teams.flatMap((t) => (t.team && !t.sitting ? [t.team] : [])),
  );
  const scores = match.alliances.map((a) => a.score).filter((s): s is number => s != null);
  return { teams, score: scores.length ? Math.max(...scores) : null };
}

/** How long after its start a match with no points yet is treated as still being scored. */
export const SCORING_WAIT_MS = 10 * 60_000;

/**
 * True once a match has a result: marked as scored, a score above zero, or a
 * start long enough ago that a score of zero is the result. A match that has
 * only just started shows zero until its score is entered, so it does not
 * count yet.
 */
export function isPlayed(match: Match, now: number = Date.now()): boolean {
  const { score } = teamworkOf(match);
  if (score === null) return false;
  if (match.scored === true || score > 0) return true;
  if (!match.started) return false;
  const started = Date.parse(match.started);
  return !Number.isFinite(started) || now - started >= SCORING_WAIT_MS;
}

/** A match this close to now, before or after, means the event is under way. */
const ACTIVE_WINDOW_MS = 3 * 3600_000;

/** "2026-11-14", the calendar date on this device. */
function localDate(d: Date): string {
  const two = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
}

/** Whether today, on this device's calendar, is one of the event's dates. */
export function isOnToday(e: Pick<Event, 'start' | 'end'>, now: Date = new Date()): boolean {
  const day = localDate(now);
  const start = (e.start ?? '').slice(0, 10);
  const end = (e.end ?? e.start ?? '').slice(0, 10);
  return start !== '' && start <= day && day <= end;
}

/**
 * Whether results may still be arriving: the event is on today, or a match was
 * played or is scheduled within a few hours. The second test covers events in
 * time zones where the date differs from the device's.
 */
export function isEventLive(
  e: Pick<Event, 'start' | 'end'>,
  matches: readonly Match[] = [],
  now: Date = new Date(),
): boolean {
  if (isOnToday(e, now)) return true;
  return matches.some((m) => {
    const at = Date.parse(m.started ?? m.scheduled ?? '');
    return Number.isFinite(at) && Math.abs(now.getTime() - at) <= ACTIVE_WINDOW_MS;
  });
}

/** Orders matches as the event ran them: by round, then instance, then match number. */
export function sortMatches<T extends Match>(matches: readonly T[]): T[] {
  return [...matches].sort(
    (a, b) =>
      (a.scheduled ?? '').localeCompare(b.scheduled ?? '') ||
      a.round - b.round ||
      (a.instance ?? 0) - (b.instance ?? 0) ||
      (a.matchnum ?? 0) - (b.matchnum ?? 0),
  );
}

/** "7 Nov 2026" or "7–8 Nov 2026", in the event's own calendar date. */
export function eventDates(e: Pick<Event, 'start' | 'end'>, locale?: string): string {
  const day = (iso: string | null | undefined) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso ?? '');
    return m ? new Date(Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!)) : null;
  };
  const a = day(e.start);
  const b = day(e.end) ?? a;
  if (!a || !b) return '';
  const format = new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
  // formatRange puts the shared month and year where the locale expects them.
  return a.getTime() >= b.getTime() ? format.format(a) : format.formatRange(a, b);
}

/** "Pleasanton, California, United States" */
export function placeOf(
  loc: { city?: string | null; region?: string | null; country?: string | null } | null | undefined,
): string {
  return [loc?.city, loc?.region, loc?.country].filter(Boolean).join(', ');
}

/** Whether an event is today or later (by its end date). */
export function isUpcoming(e: Pick<Event, 'end' | 'start'>, today: Date = new Date()): boolean {
  const end = (e.end ?? e.start ?? '').slice(0, 10);
  return end >= today.toISOString().slice(0, 10);
}

/** A team number as typed by people: trimmed, upper case, e.g. " 1234a " → "1234A". */
export function normalizeTeamNumber(s: string): string {
  return s.trim().toUpperCase().replace(/\s+/g, '');
}

/** VEX team numbers are 1–5 digits and an optional letter (e.g. 1234A); event codes look like RE-VIQRC-26-4654. */
export function classifyQuery(s: string): 'team' | 'event' | null {
  const q = normalizeTeamNumber(s);
  if (/^\d{1,6}[A-Z]?$/.test(q)) return 'team';
  if (/^[A-Z]{2}-[A-Z0-9]+-\d{2}-\d+$/.test(q)) return 'event';
  return null;
}

/** The event's public page on VEX Events. */
export function eventPageUrl(sku: string): string {
  return `https://events.vex.com/robot-competitions/vex-iq-competition/${encodeURIComponent(sku)}.html`;
}

/** An event code such as "RE-VIQRC-26-4588" or "VE-IQ-26-66513". */
const EVENT_CODE = /^[A-Z]{2,4}-[A-Z0-9]+-\d{2}-\d+$/;

/**
 * What an award qualifies its winners for, as VEX Events lists it: a level
 * ("National Championship", "Event Region Championship", …) and/or the codes
 * of specific events. Unknown shapes are ignored, so odd data shows nothing
 * rather than something wrong.
 */
export function qualificationsOf(award: Pick<Award, 'qualifications'>): {
  levels: string[];
  events: string[];
} {
  const raw = Array.isArray(award.qualifications) ? award.qualifications : [];
  const levels: string[] = [];
  const events: string[] = [];
  for (const q of raw) {
    if (typeof q !== 'string' || !q.trim()) continue;
    const s = q.trim();
    (EVENT_CODE.test(s) ? events : levels).push(s);
  }
  return { levels: [...new Set(levels)], events: [...new Set(events)] };
}
