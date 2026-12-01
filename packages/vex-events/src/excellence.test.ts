import { describe, expect, it } from 'vitest';
import {
  excellenceEligibility,
  hasGradeExcellence,
  type Award,
  type Ranking,
  type Skill,
} from './index';

const ref = (id: number) => ({ id, name: `${id}A`, code: null });
const rank = (id: number, r: number): Ranking => ({ rank: r, team: ref(id) });
const skill = (id: number, type: 'driver' | 'programming', score: number): Skill => ({
  team: ref(id),
  type,
  score,
});
const award = (title: string, winner?: number): Award => ({
  id: title.length,
  title,
  teamWinners: winner ? [{ team: ref(winner), division: null }] : [],
  qualifications: [],
  individualWinners: [],
});

// Ten teams, ranked 1..10 in qualification by id.
const rankings = Array.from({ length: 10 }, (_, i) => rank(i + 1, i + 1));
const teams = rankings.map((r) => ({
  number: r.team.name,
  grade: r.team.id <= 5 ? 'Middle School' : 'Elementary School',
}));

describe('Excellence eligibility', () => {
  it('requires the top 40% in qualification, Robot Skills and autonomous coding', () => {
    const skills = [
      // Team 1: great in matches and skills.
      skill(1, 'driver', 100),
      skill(1, 'programming', 90),
      // Team 2: strong skills but no autonomous score.
      skill(2, 'driver', 150),
      // Team 3: good everywhere.
      skill(3, 'driver', 80),
      skill(3, 'programming', 70),
      // Team 4: inside the cut on matches, weak skills.
      skill(4, 'driver', 10),
      skill(4, 'programming', 5),
      // Team 9: best skills but ranked 9th in matches.
      skill(9, 'driver', 200),
      skill(9, 'programming', 120),
      skill(10, 'driver', 60),
      skill(10, 'programming', 60),
    ];
    const [g] = excellenceEligibility({ rankings, skills, teams });
    expect(g!.grade).toBeNull();
    expect(g!.teams).toBe(10);
    expect(g!.cutoff).toBe(4); // 40% of 10
    const by = Object.fromEntries(g!.rows.map((r) => [r.team.name, r]));
    expect(by['1A']!.eligible).toBe(true);
    expect(by['3A']!.eligible).toBe(true);
    expect(by['2A']!.misses).toEqual(['no autonomous coding score']);
    expect(by['4A']!.misses).toEqual(['Robot Skills ranking', 'autonomous coding ranking']);
    expect(by['9A']!.misses).toEqual(['qualification ranking']);
    expect(by['9A']!.skillsRank).toBe(1);
  });

  it('rounds the cut-off up and lets the percentage be changed', () => {
    const r7 = rankings.slice(0, 7);
    expect(excellenceEligibility({ rankings: r7, skills: [], teams })[0]!.cutoff).toBe(3); // 2.8 → 3
    expect(excellenceEligibility({ rankings, skills: [], teams, share: 0.3 })[0]!.cutoff).toBe(3);
  });

  it('counts each grade separately when the event has grade Excellence Awards', () => {
    const awards = [
      award('Excellence Award - Middle School (IQ)', 1),
      award('Excellence Award - Elementary School (IQ)', 6),
    ];
    expect(hasGradeExcellence(awards)).toBe(true);
    const skills = [
      skill(1, 'driver', 50),
      skill(1, 'programming', 50),
      skill(6, 'driver', 40),
      skill(6, 'programming', 30),
    ];
    const groups = excellenceEligibility({ rankings, skills, teams, awards });
    expect(groups.map((g) => [g.grade, g.teams, g.cutoff, g.winners])).toEqual([
      ['Elementary School', 5, 2, ['6A']],
      ['Middle School', 5, 2, ['1A']],
    ]);
    // Team 6 is 6th overall but 1st among elementary teams.
    const es = groups[0]!.rows.find((r) => r.team.name === '6A')!;
    expect(es.qualRank).toBe(1);
    expect(es.eligible).toBe(true);
  });

  it('gives tied skills scores the same place', () => {
    const skills = [
      skill(1, 'programming', 50),
      skill(2, 'programming', 50),
      skill(3, 'programming', 10),
    ];
    const rows = excellenceEligibility({ rankings, skills, teams })[0]!.rows;
    expect(rows.slice(0, 3).map((r) => r.autoRank)).toEqual([1, 1, 3]);
  });
});
