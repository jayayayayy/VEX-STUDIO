import { eventEstimates, type InsightOptions, type TeamEstimate } from './insights';
import type { Match } from './schema';

/**
 * A team's season rating: the points it adds to a TeamWork match.
 *
 * Each event the team played is modelled on its own with the same model as
 * match predictions (contribution from that event's matches, starting from
 * season skills, so a strong or weak partner is accounted for). The events are
 * then combined, each weighted by how certain its estimate is (more matches,
 * steadier scores → more weight) and by how recent it is, because robots
 * improve during a season.
 */

/** An event's weight halves for every this many days before the latest event. */
export const RATING_HALF_LIFE_DAYS = 45;
/** The shown range covers about 80% of outcomes (±1.28 standard errors). */
const RANGE_Z = 1.2816;

export interface EventMatches {
  eventId: number;
  /** ISO date the event started, for recency. */
  start: string | null | undefined;
  /** All matches of the team's division at that event. */
  matches: readonly Match[];
}

export interface EventRating extends TeamEstimate {
  eventId: number;
  start: string | null | undefined;
  /** Share of the season rating that comes from this event (0–1). */
  weight: number;
  /** How the team ranks by contribution among teams at this event. */
  place: number;
  of: number;
}

export interface SeasonRating {
  pointsAdded: number;
  /** The likely range (about 80%). */
  low: number;
  high: number;
  matches: number;
  events: EventRating[];
  /** Share of teams the team out-rated at its events, 0–100, matched by event. */
  percentile: number;
  /** Number of different teams behind the percentile (a team met at two events counts once). */
  comparedWith: number;
}

const DAY = 86_400_000;
const time = (iso: string | null | undefined) => {
  const t = Date.parse((iso ?? '').slice(0, 10));
  return Number.isNaN(t) ? null : t;
};

export function seasonRating(
  teamId: number,
  events: readonly EventMatches[],
  options: InsightOptions & { halfLifeDays?: number } = {},
): SeasonRating | null {
  const halfLife = options.halfLifeDays ?? RATING_HALF_LIFE_DAYS;
  const found: Omit<EventRating, 'weight'>[] = [];
  // Each other team counts once, however many of the team's events it appeared at: where
  // they met more than once, the share of those events in which this team out-rated it.
  const metTeams = new Map<number, { below: number; shared: number }>();
  for (const ev of events) {
    const est = eventEstimates(ev.matches, options);
    const mine = est?.teams.get(teamId);
    if (!est || !mine) continue;
    const others = [...est.teams.entries()].filter(([t]) => t !== teamId);
    const below = others.filter(([, e]) => e.contribution < mine.contribution).length;
    for (const [t, e] of others) {
      const tally = metTeams.get(t) ?? { below: 0, shared: 0 };
      tally.shared += 1;
      if (e.contribution < mine.contribution) tally.below += 1;
      metTeams.set(t, tally);
    }
    found.push({
      ...mine,
      eventId: ev.eventId,
      start: ev.start,
      place: others.length - below + 1,
      of: others.length + 1,
    });
  }
  if (found.length === 0) return null;
  const compared = metTeams.size;
  const beaten = [...metTeams.values()].reduce((s, t) => s + t.below / t.shared, 0);

  const latest = Math.max(...found.map((f) => time(f.start) ?? 0));
  const raw = found.map((f) => {
    const t = time(f.start);
    const age = t === null || latest === 0 ? 0 : Math.max(0, (latest - t) / DAY);
    return (1 / f.se ** 2) * 0.5 ** (age / halfLife);
  });
  const total = raw.reduce((a, b) => a + b, 0);
  const pointsAdded = found.reduce((s, f, i) => s + f.contribution * raw[i]!, 0) / total;
  // Standard error of the weighted mean (weights need not be inverse variances).
  const se = Math.sqrt(found.reduce((s, f, i) => s + (raw[i]! / total) ** 2 * f.se ** 2, 0));
  return {
    pointsAdded,
    low: pointsAdded - RANGE_Z * se,
    high: pointsAdded + RANGE_Z * se,
    matches: found.reduce((s, f) => s + f.played, 0),
    events: found
      .map((f, i) => ({ ...f, weight: raw[i]! / total }))
      .sort((a, b) => (b.start ?? '').localeCompare(a.start ?? '')),
    percentile: compared ? Math.round((beaten / compared) * 100) : 50,
    comparedWith: compared,
  };
}

/** Distinct (event, division) pairs in a team's season matches, for loading full events. */
export function eventsOf(matches: readonly Match[]): { eventId: number; division: number }[] {
  const seen = new Map<string, { eventId: number; division: number }>();
  for (const m of matches) {
    if (m.round !== 2 || !m.event) continue;
    const division = m.division?.id ?? 1;
    seen.set(`${m.event.id}:${division}`, { eventId: m.event.id, division });
  }
  return [...seen.values()];
}

/**
 * A rating out of five from the share (0–100) of teams a team out-rated at its events:
 * 100% is 5.0 and 50% is 2.5. It is relative to the teams it met, to one decimal.
 */
export function starRating(percentile: number): number {
  const p = Math.max(0, Math.min(100, percentile));
  return Math.round((p / 100) * 50) / 10;
}
