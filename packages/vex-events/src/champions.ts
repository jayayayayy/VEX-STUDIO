import { droppedFor } from './qualification';
import { eventEstimates, playedTeamwork, type InsightOptions, type TeamEstimate } from './insights';
import { gauss, rng } from './random';
import type { IdRef, Match } from './schema';
import { isPlayed, teamworkOf } from './summary';

/**
 * Who is likely to win the Teamwork Champions title.
 *
 * At a VEX IQ event the finals alliances come from the qualification ranking: first with
 * second, third with fourth, and so on, and the alliance with the highest finals score wins
 * (Game Manual, Tournament rules). So the champion is the best *pair*, and who is paired
 * depends on the final ranking. This replays the rest of the event many times:
 *
 *  1. Each team's true level is drawn from its contribution estimate and how sure it is.
 *  2. The qualification matches still to play (the schedule names the partners) get scores
 *     from those levels, plus the usual match-to-match noise.
 *  3. Teams are ranked by average score with the lowest scores dropped, as at the event.
 *  4. The top teams are paired by rank into finals alliances.
 *  5. Each alliance's finals score is its two levels added, plus noise; the highest wins.
 *
 * If finals alliances are already on the schedule they are used as they are, and any finals
 * match already played keeps its real score. The share of replays an alliance wins is its
 * chance. It is an estimate: it knows nothing about robot changes or breakdowns.
 */

/** The `round` the VEX Events API uses for finals matches. */
export const FINALS_ROUND = 15;
/** Used when the event has not said how many alliances reach the finals. */
export const DEFAULT_FINALS_ALLIANCES = 5;

export interface ChampionAlliance {
  teams: IdRef[];
  /** Chance (0–1) this alliance wins the finals. */
  chanceWin: number;
  /** Chance (0–1) these two teams end up paired as a finals alliance. */
  chanceFormed: number;
}

export interface ChampionForecast {
  /** The likeliest champions, best first. */
  alliances: ChampionAlliance[];
  /** Chance (0–1) that each team is on the winning alliance, by team id. */
  teamChances: Map<number, number>;
  /** The teams most likely to be on the winning alliance, best first. */
  topTeams: { team: IdRef; chance: number }[];
  /** How many finals alliances were assumed or scheduled. */
  finalists: number;
  /** True when the finals alliances are already on the schedule. */
  scheduled: boolean;
  /** Qualification matches still to be played, which were replayed. */
  remaining: number;
  /** What the forecast rests on: the matches played so far, or only season skills. */
  basis: 'matches' | 'skills';
}

/**
 * Before any match is played the only evidence is each team's season skills score. Across 30
 * finished 2026-27 events the pair score rose about 0.3 to 0.5 points for each skills point
 * the two teams had (correlation 0.1 to 0.8, median about 0.55), so a team is taken to add
 * 0.3 points a match per skills point, with wide error bars.
 */
/** How much wider than measured the forecast lets teams' levels and match luck be (see the backtest). */
export const LEVEL_SPREAD = 1;
export const NOISE_SPREAD = 1;
export const SKILLS_POINTS_PER_POINT = 0.3;
const PRIOR_SE = 30;
const PRIOR_SIGMA = 40;
/** A local event has at least six qualification matches per team (Game Manual, tournament rules). */
export const DEFAULT_MATCHES_PER_TEAM = 6;

/**
 * A team with no season skills score (or a score of zero) has left no evidence at all, so it
 * is left out of the forecast rather than guessed at: with wide error bars a guess would
 * sometimes put a team that has never scored on the winning alliance.
 */
function skillsPrior(
  teams: readonly IdRef[],
  skills: ReadonlyMap<number, number> | undefined,
): { teams: Map<number, TeamEstimate>; sigma: number } | null {
  if (!skills) return null;
  const out = new Map<number, TeamEstimate>();
  for (const t of teams) {
    const sk = skills.get(t.id);
    if (sk === undefined || !(sk > 0)) continue;
    out.set(t.id, { contribution: SKILLS_POINTS_PER_POINT * sk, played: 0, se: PRIOR_SE });
  }
  return out.size >= 4 ? { teams: out, sigma: PRIOR_SIGMA } : null;
}

export interface ChampionOptions extends InsightOptions {
  /** The teams registered for the event, for forecasts made before any match is played. */
  teams?: readonly IdRef[];
  /** Qualification matches per team to assume when the schedule is not out yet. */
  matchesPerTeam?: number;
  runs?: number;
  seed?: number;
  /** How many finals alliances to assume when the event has not scheduled any. */
  alliances?: number;
  /** How many of the likeliest champions to return. */
  limit?: number;
  /** Widens how unsure each team's level is (1 = the estimate's own spread). */
  levelSpread?: number;
  /** Turns the tempering of extreme chances off (see `temperWeight`). Used by the backtest. */
  rawChances?: boolean;
  /** Widens match-to-match luck, in qualification and in the finals (1 = measured spread). */
  noiseSpread?: number;
}

/**
 * How far to pull the chances toward an even split. A single finals match has a lot of luck in it
 * (a robot can fail), and the more qualification there is left to play the less settled everything
 * is, so chances stay modest until few matches remain. Once every finals score is in, nothing is
 * pulled. (Measured on 37 finished events the untempered chances were close to right, so this is
 * a deliberate lean toward caution, not a correction of an error.)
 */
export function temperWeight(remainingShare: number, finalsAllPlayed: boolean): number {
  if (finalsAllPlayed) return 0;
  return Math.min(0.5, 0.12 + 0.4 * Math.max(0, Math.min(1, remainingShare)));
}

const pairKey = (a: number, b: number) => (a < b ? `${a}-${b}` : `${b}-${a}`);

/** The likeliest Teamwork Champions, or null when there is too little to go on. */
export function championForecast(
  matches: readonly Match[],
  options: ChampionOptions = {},
): ChampionForecast | null {
  const refs = new Map<number, IdRef>();
  for (const t of options.teams ?? []) refs.set(t.id, t);
  const fromMatches = eventEstimates(matches, options);
  const prior = fromMatches ? null : skillsPrior(options.teams ?? [], options.skills);
  const est = fromMatches ?? (prior ? { ...prior, usesSkills: true } : null);
  if (!est) return null;
  const pairOf = (m: Match): [number, number] | null => {
    const t = teamworkOf(m).teams;
    for (const x of t) refs.set(x.id, x);
    return t.length === 2 ? [t[0]!.id, t[1]!.id] : null;
  };

  // Qualification: what has been played, and what is still to come.
  const scores = new Map<number, number[]>();
  for (const p of playedTeamwork(matches)) {
    for (const t of p.teams) scores.set(t, [...(scores.get(t) ?? []), p.score]);
    for (const x of teamworkOf(p.match).teams) refs.set(x.id, x);
  }
  const remaining: [number, number][] = [];
  for (const m of matches) {
    if (m.round !== 2 || isPlayed(m)) continue;
    const pair = pairOf(m);
    if (pair) remaining.push(pair);
  }

  // Finals already on the schedule: those alliances are fixed. A pair that appears twice
  // (a tiebreaker match) is one alliance, with its highest score.
  const byPair = new Map<string, { pair: [number, number]; score: number | null }>();
  for (const m of matches) {
    if (m.round !== FINALS_ROUND) continue;
    const pair = pairOf(m);
    if (!pair) continue;
    const score = isPlayed(m) ? (teamworkOf(m).score ?? 0) : null;
    const key = pairKey(...pair);
    const old = byPair.get(key);
    byPair.set(key, {
      pair,
      score: old?.score == null ? score : score == null ? old.score : Math.max(old.score, score),
    });
  }
  const fixed = [...byPair.values()];

  const level = (id: number) => est.teams.get(id);
  const ranked = (prior ? [...est.teams.keys()] : [...scores.keys()]).filter((id) => level(id));
  // With no schedule yet, the qualification rounds are drawn at random in each replay.
  const randomRounds =
    prior && remaining.length === 0 ? (options.matchesPerTeam ?? DEFAULT_MATCHES_PER_TEAM) : 0;
  if (fixed.length === 0 && ranked.length < 4) return null;

  const runs = Math.max(200, options.runs ?? 2000);
  const rand = rng(options.seed ?? 1);
  const sigma = est.sigma * (options.noiseSpread ?? NOISE_SPREAD);
  const spread = options.levelSpread ?? LEVEL_SPREAD;
  const finalists = fixed.length
    ? fixed.length
    : Math.min(options.alliances ?? DEFAULT_FINALS_ALLIANCES, Math.floor(ranked.length / 2));
  const formed = new Map<string, number>();
  const won = new Map<string, number>();
  const teamWon = new Map<number, number>();
  const ids = new Set<number>([...ranked, ...fixed.flatMap((f) => f.pair)]);
  const draw = new Map<number, number>();

  for (let r = 0; r < runs; r++) {
    for (const id of ids) {
      const e = level(id);
      draw.set(id, e ? e.contribution + gauss(rand) * e.se * spread : 0);
    }
    let alliances: { pair: [number, number]; score: number | null }[];
    if (fixed.length) {
      alliances = fixed;
    } else {
      // Finish the qualification matches, then rank by average with the lowest dropped.
      const all = new Map<number, number[]>();
      for (const id of ranked) all.set(id, [...(scores.get(id) ?? [])]);
      for (let round = 0; round < randomRounds; round++) {
        const order = [...ranked];
        for (let i = order.length - 1; i > 0; i--) {
          const j = Math.floor(rand() * (i + 1));
          [order[i], order[j]] = [order[j]!, order[i]!];
        }
        for (let i = 0; i + 1 < order.length; i += 2) {
          const a = order[i]!;
          const b = order[i + 1]!;
          const s = Math.max(0, draw.get(a)! + draw.get(b)! + gauss(rand) * sigma);
          all.get(a)?.push(s);
          all.get(b)?.push(s);
        }
      }
      for (const [a, b] of remaining) {
        const s = Math.max(0, draw.get(a)! + draw.get(b)! + gauss(rand) * sigma);
        all.get(a)?.push(s);
        all.get(b)?.push(s);
      }
      const table = ranked
        .map((id) => {
          const list = all.get(id)!.sort((x, y) => x - y);
          const kept = list.slice(droppedFor(list.length));
          return { id, avg: kept.reduce((n, x) => n + x, 0) / Math.max(1, kept.length) };
        })
        .sort((x, y) => y.avg - x.avg);
      alliances = [];
      for (let i = 0; i < finalists; i++) {
        const a = table[2 * i];
        const b = table[2 * i + 1];
        if (a && b) alliances.push({ pair: [a.id, b.id], score: null });
      }
    }
    let best = -1;
    let bestScore = -Infinity;
    alliances.forEach((al, i) => {
      formed.set(pairKey(...al.pair), (formed.get(pairKey(...al.pair)) ?? 0) + 1);
      const score =
        al.score ??
        Math.max(0, draw.get(al.pair[0])! + draw.get(al.pair[1])! + gauss(rand) * sigma);
      if (score > bestScore) {
        bestScore = score;
        best = i;
      }
    });
    const win = alliances[best];
    if (!win) continue;
    won.set(pairKey(...win.pair), (won.get(pairKey(...win.pair)) ?? 0) + 1);
    for (const id of win.pair) teamWon.set(id, (teamWon.get(id) ?? 0) + 1);
  }

  const playedCount = playedTeamwork(matches).length;
  const remainingShare = remaining.length / Math.max(1, playedCount + remaining.length);
  const w = options.rawChances
    ? 0
    : temperWeight(remainingShare, fixed.length > 0 && fixed.every((f) => f.score !== null));
  // The pool the chances are pulled toward: an even split among the finalists, or among the teams.
  const evenAlliance = 1 / Math.max(1, finalists);
  const evenTeam = prior ? 2 / Math.max(1, ranked.length) : 1 / Math.max(1, finalists);
  const alliances: ChampionAlliance[] = [...won.entries()]
    .map(([key, n]) => ({
      teams: key
        .split('-')
        .map((id) => refs.get(Number(id))!)
        .filter(Boolean),
      chanceWin: (1 - w) * (n / runs) + w * evenAlliance,
      // Who is paired is settled once qualification is over; before that it is never called certain.
      chanceFormed:
        remaining.length === 0 && !prior
          ? (formed.get(key) ?? 0) / runs
          : Math.min(0.97, (formed.get(key) ?? 0) / runs),
    }))
    .filter((a) => a.teams.length === 2)
    .sort((a, b) => b.chanceWin - a.chanceWin || b.chanceFormed - a.chanceFormed)
    .slice(0, options.limit ?? 3);
  const teamChances = new Map(
    [...teamWon].map(([id, n]) => [id, (1 - w) * (n / runs) + w * evenTeam]),
  );
  const topTeams = [...teamChances.entries()]
    .map(([id, chance]) => ({ team: refs.get(id)!, chance }))
    .filter((t) => t.team)
    .sort((a, b) => b.chance - a.chance)
    .slice(0, 6);
  return {
    alliances,
    teamChances,
    topTeams,
    finalists,
    scheduled: fixed.length > 0,
    remaining: remaining.length,
    basis: prior ? 'skills' : 'matches',
  };
}
