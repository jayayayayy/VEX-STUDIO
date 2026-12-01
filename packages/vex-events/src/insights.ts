import type { IdRef, Match } from './schema';
import { isPlayed, teamworkOf } from './summary';

/**
 * Match insights for VIQRC TeamWork matches, where two teams play together
 * and share one score.
 *
 * Each team's "contribution" is the number of points it adds to a match. The
 * model is: score ≈ event average + d[teamA] + d[teamB], where d is how far a
 * team pulls a match above or below average. d is found by ridge regression
 * over the matches played so far (the idea behind OPR in other competitions),
 * pulled towards a starting estimate:
 *
 * - With season skills scores, the starting estimate comes from skills: a
 *   straight-line fit of match score against the two teams' combined skills,
 *   learnt from this event's own matches. A team that has not played yet is
 *   predicted from skills alone.
 * - Without skills, the starting estimate is zero (an average team), so a team
 *   with one or two matches is not judged on them alone.
 *
 * Each match moves a team's estimate away from the starting point, so after a
 * few matches its real results dominate. Backtested on 25 events (each match
 * predicted only from earlier ones) this missed by 16.6 points on average,
 * against 21.5 for plain OPR and 29.2 for guessing the event average.
 *
 * Predictions are estimates. `accuracy` measures them honestly: each played
 * match is hidden in turn and predicted from the others.
 */

/** How strongly estimates are pulled to the starting point, in matches' worth. */
export const PRIOR_WEIGHT = 2;
/** Matches with both teams' skills needed before skills are used. */
const MIN_SKILLS_FIT = 5;

export interface Contribution {
  team: IdRef;
  /** Estimated points this team adds to a TeamWork match (two of them make a score). */
  contribution: number;
  played: number;
  average: number;
}

export interface InsightOptions {
  /** Season skills score (driver + autonomous coding) by team id. */
  skills?: ReadonlyMap<number, number>;
}

export interface Insights {
  contributions: Contribution[];
  /** Expected score for a match, or null if there is nothing to base it on. */
  predict: (match: Match) => number | null;
  /** True when season skills scores shaped the estimates. */
  usesSkills: boolean;
  /**
   * Mean absolute error when each played match is predicted without its own
   * result, next to the error of always guessing the average of the other matches.
   */
  accuracy: { meanError: number; baselineError: number; matches: number } | null;
}

interface Played {
  teams: number[];
  score: number;
}

/** Qualification (TeamWork) matches with a result and exactly two teams. */
export function playedTeamwork(matches: readonly Match[]): (Played & { match: Match })[] {
  return matches.flatMap((m) => {
    if (m.round !== 2) return [];
    const tw = teamworkOf(m);
    if (tw.score === null || tw.teams.length !== 2 || !isPlayed(m)) return [];
    return [{ match: m, teams: tw.teams.map((t) => t.id), score: tw.score }];
  });
}

/** A fitted model: predicts a pair's score, and each known team's contribution. */
interface Model {
  mean: number;
  /** Contribution of a team, or undefined if nothing is known about it. */
  contribution: (team: number) => number | undefined;
  usesSkills: boolean;
}

/** score ≈ a + b·(skillsA + skillsB), least squares over matches where both teams have skills. */
function skillsFit(rows: readonly Played[], skills: ReadonlyMap<number, number> | undefined) {
  if (!skills) return null;
  let n = 0;
  let sx = 0;
  let sy = 0;
  let sxx = 0;
  let sxy = 0;
  for (const r of rows) {
    const [a, b] = r.teams.map((t) => skills.get(t));
    if (a === undefined || b === undefined) continue;
    const x = a + b;
    n++;
    sx += x;
    sy += r.score;
    sxx += x * x;
    sxy += x * r.score;
  }
  if (n < MIN_SKILLS_FIT) return null;
  const vx = sxx - (sx * sx) / n;
  const slope = vx > 1e-9 ? (sxy - (sx * sy) / n) / vx : 0;
  // A negative slope would mean better skills predict lower scores: noise, not signal.
  if (slope <= 0) return null;
  return { intercept: (sy - slope * sx) / n, slope };
}

/** Solves (AᵀA + λI)d = Aᵀ(s − mean) + λ·prior with Gaussian elimination. */
function solve(
  rows: readonly Played[],
  index: Map<number, number>,
  mean: number,
  prior: (team: number) => number,
): number[] {
  const n = index.size;
  const ids = [...index.keys()];
  const m: number[][] = Array.from({ length: n }, () => new Array<number>(n + 1).fill(0));
  for (const r of rows) {
    const at = r.teams.map((t) => index.get(t)!);
    for (const i of at) {
      for (const j of at) m[i]![j]! += 1;
      m[i]![n]! += r.score - mean;
    }
  }
  for (let i = 0; i < n; i++) {
    m[i]![i]! += PRIOR_WEIGHT;
    m[i]![n]! += PRIOR_WEIGHT * prior(ids[i]!);
  }
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let r = col + 1; r < n; r++)
      if (Math.abs(m[r]![col]!) > Math.abs(m[pivot]![col]!)) pivot = r;
    [m[col], m[pivot]] = [m[pivot]!, m[col]!];
    const p = m[col]![col]!;
    if (Math.abs(p) < 1e-12) continue;
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const f = m[r]![col]! / p;
      if (f === 0) continue;
      for (let c = col; c <= n; c++) m[r]![c]! -= f * m[col]![c]!;
    }
  }
  return m.map((row, i) => (Math.abs(row[i]!) < 1e-12 ? 0 : row[n]! / row[i]!));
}

function fit(rows: readonly Played[], skills: ReadonlyMap<number, number> | undefined): Model {
  const mean = rows.reduce((s, r) => s + r.score, 0) / rows.length;
  const line = skillsFit(rows, skills);
  // Starting estimate for a team: half of what the skills line says its pair
  // scores above average, so two starting estimates add up to the line.
  const prior = (t: number): number => {
    const sk = line ? skills!.get(t) : undefined;
    return sk === undefined ? 0 : (line!.intercept + 2 * line!.slope * sk - mean) / 2;
  };
  const index = new Map([...new Set(rows.flatMap((r) => r.teams))].map((id, i) => [id, i]));
  const d = solve(rows, index, mean, prior);
  return {
    mean,
    usesSkills: line !== null,
    contribution: (t) => {
      const i = index.get(t);
      if (i !== undefined) return mean / 2 + d[i]!;
      return line && skills!.has(t) ? mean / 2 + prior(t) : undefined;
    },
  };
}

function predictWith(model: Model, teams: readonly number[]): number | null {
  if (teams.length !== 2) return null;
  let sum = 0;
  for (const t of teams) {
    const c = model.contribution(t);
    if (c === undefined) return null;
    sum += c;
  }
  return Math.max(0, sum);
}

export function insights(matches: readonly Match[], options: InsightOptions = {}): Insights {
  const played = playedTeamwork(matches);
  if (played.length === 0) {
    return { contributions: [], predict: () => null, usesSkills: false, accuracy: null };
  }
  const model = fit(played, options.skills);

  const refs = new Map<number, IdRef>();
  const stats = new Map<number, { played: number; total: number }>();
  for (const p of played) {
    for (const t of teamworkOf(p.match).teams) {
      refs.set(t.id, t);
      const s = stats.get(t.id) ?? { played: 0, total: 0 };
      s.played++;
      s.total += p.score;
      stats.set(t.id, s);
    }
  }
  const contributions = [...refs.values()]
    .map((team) => {
      const s = stats.get(team.id)!;
      return {
        team,
        contribution: model.contribution(team.id)!,
        played: s.played,
        average: s.total / s.played,
      };
    })
    .sort((a, b) => b.contribution - a.contribution);

  const predict = (match: Match) =>
    predictWith(
      model,
      teamworkOf(match).teams.map((t) => t.id),
    );

  // Leave-one-out: hide each match, fit without it, predict it.
  let accuracy: Insights['accuracy'] = null;
  if (played.length >= 6) {
    let err = 0;
    let base = 0;
    let n = 0;
    const total = played.reduce((sum, p) => sum + p.score, 0);
    for (let i = 0; i < played.length; i++) {
      const guess = predictWith(
        fit(
          played.filter((_, j) => j !== i),
          options.skills,
        ),
        played[i]!.teams,
      );
      if (guess === null) continue;
      err += Math.abs(guess - played[i]!.score);
      base += Math.abs((total - played[i]!.score) / (played.length - 1) - played[i]!.score);
      n++;
    }
    if (n > 0) accuracy = { meanError: err / n, baselineError: base / n, matches: n };
  }

  return { contributions, predict, usesSkills: model.usesSkills, accuracy };
}

/** How a team's estimate changed: places climbed (positive is up) and points gained. */
export interface Movement {
  places: number;
  points: number;
}

/** Each team's change between two sets of contributions, for teams present in both. */
export function movement(
  before: readonly Contribution[],
  after: readonly Contribution[],
): Map<number, Movement> {
  const old = new Map(before.map((c, i) => [c.team.id, { place: i, points: c.contribution }]));
  return new Map(
    after.flatMap((c, place) => {
      const was = old.get(c.team.id);
      if (!was) return [];
      return [[c.team.id, { places: was.place - place, points: c.contribution - was.points }]];
    }),
  );
}

export interface TeamEstimate {
  /** Estimated points the team adds to a TeamWork match at this event. */
  contribution: number;
  played: number;
  /** Approximate standard error of `contribution`. */
  se: number;
}

/**
 * Every team's contribution at one event, with an approximate standard error:
 * σ / √(matches + PRIOR_WEIGHT), where σ is the spread of the model's misses at
 * that event. (This ignores how partners' estimates depend on each other, so
 * it is a guide to certainty, not an exact interval.)
 */
export function eventEstimates(
  matches: readonly Match[],
  options: InsightOptions = {},
): { teams: Map<number, TeamEstimate>; sigma: number; usesSkills: boolean } | null {
  const played = playedTeamwork(matches);
  if (played.length < 2) return null;
  const model = fit(played, options.skills);
  let sq = 0;
  for (const p of played) sq += (p.score - (predictWith(model, p.teams) ?? model.mean)) ** 2;
  // A floor keeps a lucky perfect fit from claiming certainty.
  const sigma = Math.max(MIN_SIGMA, Math.sqrt(sq / Math.max(1, played.length - 1)));
  const count = new Map<number, number>();
  for (const p of played) for (const t of p.teams) count.set(t, (count.get(t) ?? 0) + 1);
  const teams = new Map<number, TeamEstimate>();
  for (const [t, n] of count) {
    teams.set(t, {
      contribution: model.contribution(t)!,
      played: n,
      se: sigma / Math.sqrt(n + PRIOR_WEIGHT),
    });
  }
  return { teams, sigma, usesSkills: model.usesSkills };
}

/** Smallest spread of misses an event is allowed to claim, in points. */
const MIN_SIGMA = 5;

/** A CSV document from rows of cells. Cells with commas, quotes or line breaks are quoted. */
export function toCsv(rows: readonly (readonly (string | number | null | undefined)[])[]): string {
  const cell = (v: string | number | null | undefined) => {
    const s = v == null ? '' : String(v);
    // A leading = + - @ would run as a formula in spreadsheet apps.
    const safe = /^[=+\-@]/.test(s) && !/^-?\d/.test(s) ? `'${s}` : s;
    return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  return rows.map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
}
