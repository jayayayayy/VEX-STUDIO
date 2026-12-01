import type { IdRef, Match } from './schema';
import { gauss, rng } from './random';
import { eventEstimates, playedTeamwork, type InsightOptions } from './insights';

/**
 * Who is likely to win: a ranking of the teams most likely to finish on top.
 *
 * It builds on the contribution estimates (points a team adds to a TeamWork match,
 * worked out so a strong partner does not flatter a team) and on how sure those
 * estimates are. Each team's true level is treated as a normal distribution around
 * its estimate, with the standard error from `eventEstimates`. The event is then
 * "replayed" many times: every run draws a level for each team, ranks them, and
 * records who finished first and who finished in the top three. The share of runs
 * is the chance shown.
 *
 * This is an estimate of strength, not a forecast of the finals: it does not know
 * the alliance selection or finals format, and it ignores a team's skills runs
 * unless the contribution model was given them. A team with few matches played
 * gets a wide spread, so the chances stay spread out until more has been played.
 */
export interface Contender {
  team: IdRef;
  /** Estimated points added to a TeamWork match. */
  contribution: number;
  /** Matches played at this event. */
  played: number;
  /** Chance (0–1) this team has the highest level of all. */
  chanceFirst: number;
  /** Chance (0–1) this team is among the three highest. */
  chanceTop3: number;
}

export interface ContenderOptions extends InsightOptions {
  /** How many times to replay the event. */
  runs?: number;
  /** Fixes the random draws, so the same data always gives the same answer. */
  seed?: number;
  /** Teams that have played fewer matches than this are left out. */
  minPlayed?: number;
}

/** Every team's chances, in no particular order, or [] with too little to go on. */
function simulate(matches: readonly Match[], options: ContenderOptions): Contender[] {
  const est = eventEstimates(matches, options);
  if (!est) return [];
  const minPlayed = options.minPlayed ?? 1;
  const refs = new Map<number, IdRef>();
  for (const m of matches) {
    if (m.round !== 2) continue;
    for (const a of m.alliances) for (const t of a.teams) if (t.team) refs.set(t.team.id, t.team);
  }
  const field = [...est.teams.entries()]
    .filter(([id, e]) => e.played >= minPlayed && refs.has(id))
    .map(([id, e]) => ({ team: refs.get(id)!, ...e }));
  if (field.length === 0) return [];

  const runs = Math.max(200, options.runs ?? 4000);
  const rand = rng(options.seed ?? 1);
  const first = new Array<number>(field.length).fill(0);
  const top3 = new Array<number>(field.length).fill(0);
  const draw = new Array<number>(field.length).fill(0);
  const order = field.map((_, i) => i);
  for (let r = 0; r < runs; r++) {
    for (let i = 0; i < field.length; i++) {
      draw[i] = field[i]!.contribution + gauss(rand) * field[i]!.se;
    }
    order.sort((a, b) => draw[b]! - draw[a]!);
    first[order[0]!]!++;
    for (let k = 0; k < Math.min(3, order.length); k++) top3[order[k]!]!++;
  }
  return field.map((f, i) => ({
    team: f.team,
    contribution: f.contribution,
    played: f.played,
    chanceFirst: first[i]! / runs,
    chanceTop3: top3[i]! / runs,
  }));
}

/** The teams most likely to finish on top, best first, or [] with too little to go on. */
export function contenders(
  matches: readonly Match[],
  options: ContenderOptions = {},
  limit = 3,
): Contender[] {
  return simulate(matches, options)
    .sort(
      (a, b) =>
        b.chanceFirst - a.chanceFirst ||
        b.chanceTop3 - a.chanceTop3 ||
        b.contribution - a.contribution,
    )
    .slice(0, limit);
}

/** A team with fewer matches than this has not yet shown what it can do. */
const FEW_MATCHES = 4;

export interface DarkHorse extends Contender {
  /** The team's average TeamWork score so far, and its place by that average (1 = best). */
  average: number;
  placeByAverage: number;
  /** Its place by estimated strength (1 = strongest). */
  placeByStrength: number;
  /** Average contribution of the partners it was paired with, against the field's average. */
  partnerAverage: number;
  fieldAverage: number;
}

/**
 * Teams whose results understate how strong they look: not in the top three by average
 * score, but with a real chance (at least `minChance`) of finishing there once partners are
 * accounted for. It must have a reason: its partners were weaker than the field's average, or
 * it has played fewer than four matches (so the estimate has room to rise). A team lifted by
 * strong partners is not an underdog. Ordered by that chance.
 *
 * The average here is the plain average of the matches played, without dropped scores.
 */
export function darkHorses(
  matches: readonly Match[],
  options: ContenderOptions = {},
  limit = 3,
  minChance = 0.08,
): DarkHorse[] {
  const field = simulate(matches, options);
  if (field.length < 6) return [];
  const played = playedTeamwork(matches);
  const sums = new Map<number, { total: number; n: number; partners: number[] }>();
  const level = new Map(field.map((f) => [f.team.id, f.contribution]));
  for (const p of played) {
    for (const t of p.teams) {
      const s = sums.get(t) ?? { total: 0, n: 0, partners: [] };
      s.total += p.score;
      s.n++;
      for (const o of p.teams) if (o !== t && level.has(o)) s.partners.push(level.get(o)!);
      sums.set(t, s);
    }
  }
  const avg = (id: number) => {
    const s = sums.get(id);
    return s && s.n ? s.total / s.n : 0;
  };
  const byAverage = [...field].sort((a, b) => avg(b.team.id) - avg(a.team.id));
  const byStrength = [...field].sort((a, b) => b.contribution - a.contribution);
  const fieldAverage = field.reduce((n, f) => n + f.contribution, 0) / field.length;
  return field
    .map((f) => {
      const partners = sums.get(f.team.id)?.partners ?? [];
      return {
        ...f,
        average: avg(f.team.id),
        placeByAverage: byAverage.findIndex((x) => x.team.id === f.team.id) + 1,
        placeByStrength: byStrength.findIndex((x) => x.team.id === f.team.id) + 1,
        partnerAverage: partners.length
          ? partners.reduce((n, x) => n + x, 0) / partners.length
          : fieldAverage,
        fieldAverage,
      };
    })
    .filter(
      (d) =>
        d.placeByAverage > 3 &&
        d.chanceTop3 >= minChance &&
        // Held back by partners, or too few matches to have shown what it can do.
        (d.partnerAverage < d.fieldAverage || d.played < FEW_MATCHES),
    )
    .sort((a, b) => b.chanceTop3 - a.chanceTop3 || a.placeByStrength - b.placeByStrength)
    .slice(0, limit);
}
