import type { Match } from './schema';
import { isPlayed, sortMatches, teamworkOf } from './summary';

/**
 * Qualification averages and dropped scores.
 *
 * A VEX IQ team's qualification ranking is its average TeamWork score, with its
 * lowest score dropped for every four qualification matches it has played. The
 * rule is stated in the RECF knowledge base ("Attending a VEX IQ Robotics
 * Competition Event"), and was checked against the VEX Events rankings of nine
 * events: a team that played 4 to 7 matches had one score left out of
 * `total_points`, and one that played 8 had two. (A team with a 0 among its
 * scores cannot be told apart from one that dropped nothing, so those fit too.)
 */
export const DROP_ONE_PER = 4;

/** How many scores are dropped after `played` qualification matches. */
export const droppedFor = (played: number): number => Math.floor(played / DROP_ONE_PER);

export interface QualEntry {
  matchId: number;
  /** "Q12" style name, as the event calls the match. */
  name: string;
  field: string | null;
  scheduled: string | null;
  score: number;
  /** The team that shared this match, when the API names one. */
  partner: string | null;
  /** Left out of the average. */
  dropped: boolean;
}

export interface QualSummary {
  eventId: number;
  eventName: string | null;
  played: number;
  dropped: number;
  counted: number;
  /** Sum of the scores that count. */
  total: number;
  /** Average of the scores that count, or null with no matches. */
  average: number | null;
  entries: QualEntry[];
}

/**
 * Each event's qualification matches for a team, in the order they were played,
 * with the lowest scores marked as dropped. Matches not yet played are ignored.
 * When several scores tie for a dropped place, the earliest match is the one marked.
 */
export function qualificationSummaries(
  matches: readonly Match[],
  teamId: number,
  teamName?: string,
): QualSummary[] {
  const byEvent = new Map<number, Match[]>();
  for (const m of matches) {
    if (m.round !== 2 || !m.event) continue;
    if (!isPlayed(m)) continue;
    const tw = teamworkOf(m);
    if (!tw.teams.some((t) => t.id === teamId)) continue;
    byEvent.set(m.event.id, [...(byEvent.get(m.event.id) ?? []), m]);
  }
  return [...byEvent.entries()].map(([eventId, list]) => {
    const ordered = sortMatches(list);
    const entries: QualEntry[] = ordered.map((m) => {
      const tw = teamworkOf(m);
      const other = tw.teams.find((t) => t.id !== teamId && t.name !== teamName);
      return {
        matchId: m.id,
        name: m.name,
        field: m.field ?? null,
        scheduled: m.scheduled ?? null,
        score: tw.score ?? 0,
        partner: other?.name ?? null,
        dropped: false,
      };
    });
    const k = droppedFor(entries.length);
    const lowest = entries
      .map((e, i) => ({ i, score: e.score }))
      .sort((a, b) => a.score - b.score || a.i - b.i)
      .slice(0, k);
    for (const { i } of lowest) entries[i]!.dropped = true;
    const kept = entries.filter((e) => !e.dropped);
    const total = kept.reduce((s, e) => s + e.score, 0);
    return {
      eventId,
      eventName: ordered[0]?.event?.name ?? null,
      played: entries.length,
      dropped: k,
      counted: kept.length,
      total,
      average: kept.length ? total / kept.length : null,
      entries,
    };
  });
}
