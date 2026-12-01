import type { Award, IdRef, Ranking, Skill } from './schema';

/**
 * Excellence Award on-field eligibility.
 *
 * The last published rule we could confirm (REC Foundation Guide to Judging,
 * 2025-26, Judged Awards Appendix) says a team must finish in the top 40% of
 * the event's teams in all three of:
 *   - qualification match rankings,
 *   - Robot Skills rankings (best driver + best autonomous coding score), and
 *   - Autonomous Coding Skills rankings, with a score above zero.
 * For events with one Excellence Award the percentage is of all teams; for
 * events with separate Elementary and Middle School Excellence Awards it is
 * worked out within each grade.
 *
 * The 2026-27 guide (published after VEX's split from the REC Foundation)
 * could not be checked, so the percentage is a parameter. This covers only the
 * on-field part: the notebook, interview and judges' decision are not in the
 * data. Checked against real events: every Excellence winner met it.
 */

export const DEFAULT_EXCELLENCE_SHARE = 0.4;

export interface EligibilityTeam {
  number: string;
  grade?: string | null;
}

export interface EligibilityRow {
  team: IdRef;
  grade: string | null;
  /** Place within the group (1 = best), or null if the team has no result there. */
  qualRank: number | null;
  skillsRank: number | null;
  autoRank: number | null;
  driver: number;
  programming: number;
  eligible: boolean;
  /** What keeps an ineligible team out, in plain words. */
  misses: string[];
}

export interface EligibilityGroup {
  /** "Middle School", "Elementary School", or null when all teams are counted together. */
  grade: string | null;
  teams: number;
  /** A team must place at or above this in all three rankings. */
  cutoff: number;
  rows: EligibilityRow[];
  /** Excellence winners at the event for this group, if awards are out. */
  winners: string[];
}

/** True when the event gives separate Elementary and Middle School Excellence Awards. */
export function hasGradeExcellence(awards: readonly Award[]): boolean {
  const titles = awards.map((a) => a.title.toLowerCase()).filter((t) => t.includes('excellence'));
  return titles.some((t) => t.includes('elementary')) && titles.some((t) => t.includes('middle'));
}

/** Places in a list sorted best-first; equal keys share a place. */
function places<T>(list: T[], same: (a: T, b: T) => boolean): number[] {
  const out: number[] = [];
  list.forEach((x, i) => out.push(i > 0 && same(list[i - 1]!, x) ? out[i - 1]! : i + 1));
  return out;
}

const normGrade = (g: string | null | undefined) =>
  !g ? null : /elementary/i.test(g) ? 'Elementary School' : /middle/i.test(g) ? 'Middle School' : g;

export function excellenceEligibility(opts: {
  rankings: readonly Ranking[];
  skills: readonly Skill[];
  teams: readonly EligibilityTeam[];
  awards?: readonly Award[];
  /** Share of teams that qualify in each ranking (0.4 = top 40%). */
  share?: number;
  /** Count each grade separately; defaults to what the event's awards show. */
  byGrade?: boolean;
}): EligibilityGroup[] {
  const share = opts.share ?? DEFAULT_EXCELLENCE_SHARE;
  const awards = opts.awards ?? [];
  const byGrade = opts.byGrade ?? hasGradeExcellence(awards);
  const gradeOf = new Map(opts.teams.map((t) => [t.number, normGrade(t.grade)]));

  // Teams that played qualification matches are the teams "at the event".
  const competed = [...opts.rankings]
    .filter((r) => r.rank != null)
    .sort((a, b) => a.rank! - b.rank!);

  const best = new Map<string, { driver: number; programming: number }>();
  for (const s of opts.skills) {
    const b = best.get(s.team.name) ?? { driver: 0, programming: 0 };
    if (s.type === 'driver') b.driver = Math.max(b.driver, s.score);
    if (s.type === 'programming') b.programming = Math.max(b.programming, s.score);
    best.set(s.team.name, b);
  }
  const sk = (n: string) => best.get(n) ?? { driver: 0, programming: 0 };

  const winnersFor = (grade: string | null) =>
    awards
      .filter((a) => /excellence/i.test(a.title))
      .filter(
        (a) =>
          !grade ||
          normGrade(a.title) === grade ||
          a.title.toLowerCase().includes(grade.split(' ')[0]!.toLowerCase()),
      )
      .flatMap((a) => (a.teamWinners ?? []).flatMap((w) => (w.team ? [w.team.name] : [])));

  const groups: (string | null)[] = byGrade
    ? [...new Set(competed.map((r) => gradeOf.get(r.team.name) ?? null))].sort()
    : [null];

  return groups.map((grade) => {
    const pool = competed.filter((r) => !byGrade || (gradeOf.get(r.team.name) ?? null) === grade);
    const n = pool.length;
    const cutoff = Math.max(1, Math.ceil(n * share - 1e-9));

    const qual = new Map(pool.map((r, i) => [r.team.name, i + 1]));

    const bySkills = [...pool]
      .filter((r) => sk(r.team.name).driver + sk(r.team.name).programming > 0)
      .sort((a, b) => {
        const x = sk(a.team.name);
        const y = sk(b.team.name);
        return (
          y.driver + y.programming - (x.driver + x.programming) ||
          y.programming - x.programming ||
          y.driver - x.driver
        );
      });
    const sp = places(bySkills, (a, b) => {
      const x = sk(a.team.name);
      const y = sk(b.team.name);
      return x.driver === y.driver && x.programming === y.programming;
    });
    const skillsRank = new Map(bySkills.map((r, i) => [r.team.name, sp[i]!]));

    const byAuto = [...pool]
      .filter((r) => sk(r.team.name).programming > 0)
      .sort((a, b) => sk(b.team.name).programming - sk(a.team.name).programming);
    const ap = places(
      byAuto,
      (a, b) => sk(a.team.name).programming === sk(b.team.name).programming,
    );
    const autoRank = new Map(byAuto.map((r, i) => [r.team.name, ap[i]!]));

    const rows: EligibilityRow[] = pool.map((r) => {
      const name = r.team.name;
      const q = qual.get(name) ?? null;
      const s = skillsRank.get(name) ?? null;
      const a = autoRank.get(name) ?? null;
      const misses: string[] = [];
      if (q === null || q > cutoff) misses.push('qualification ranking');
      if (s === null || s > cutoff) misses.push('Robot Skills ranking');
      if (a === null) misses.push('no autonomous coding score');
      else if (a > cutoff) misses.push('autonomous coding ranking');
      return {
        team: r.team,
        grade: gradeOf.get(name) ?? null,
        qualRank: q,
        skillsRank: s,
        autoRank: a,
        driver: sk(name).driver,
        programming: sk(name).programming,
        eligible: misses.length === 0,
        misses,
      };
    });

    return { grade, teams: n, cutoff, rows, winners: winnersFor(grade) };
  });
}
