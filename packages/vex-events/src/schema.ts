import * as v from 'valibot';

/**
 * Shapes of the VEX Events (formerly RobotEvents) API v2 responses that the
 * app uses, checked against live responses on 2026-11-11. Objects are loose:
 * extra fields are kept, and fields the API may leave empty are nullable.
 */

const str = v.nullish(v.string());
const num = v.nullish(v.number());

export const IdRef = v.looseObject({ id: v.number(), name: v.string(), code: str });

export const Location = v.looseObject({
  venue: str,
  address_1: str,
  city: str,
  region: str,
  postcode: v.nullish(v.union([v.string(), v.number()])),
  country: str,
});

export const Program = v.looseObject({ id: v.number(), abbr: str, name: v.string() });

export const Season = v.looseObject({
  id: v.number(),
  name: v.string(),
  program: v.nullish(IdRef),
  start: str,
  end: str,
  years_start: num,
  years_end: num,
});

export const Team = v.looseObject({
  id: v.number(),
  number: v.string(),
  team_name: str,
  robot_name: str,
  organization: str,
  location: v.nullish(Location),
  registered: v.nullish(v.boolean()),
  program: v.nullish(IdRef),
  grade: str,
});

export const Division = v.looseObject({ id: v.number(), name: v.string(), order: num });

export const Event = v.looseObject({
  id: v.number(),
  sku: v.string(),
  name: v.string(),
  start: str,
  end: str,
  season: v.nullish(IdRef),
  program: v.nullish(IdRef),
  location: v.nullish(Location),
  divisions: v.nullish(v.array(Division)),
  level: str,
  ongoing: v.nullish(v.boolean()),
  awards_finalized: v.nullish(v.boolean()),
});

export const AllianceTeam = v.looseObject({
  team: v.nullish(IdRef),
  sitting: v.nullish(v.boolean()),
});

export const Alliance = v.looseObject({
  color: v.string(),
  score: num,
  teams: v.array(AllianceTeam),
});

export const Match = v.looseObject({
  id: v.number(),
  event: v.nullish(IdRef),
  division: v.nullish(IdRef),
  round: v.number(),
  instance: num,
  matchnum: num,
  scheduled: str,
  started: str,
  field: str,
  scored: v.nullish(v.boolean()),
  name: v.string(),
  alliances: v.array(Alliance),
});

export const Ranking = v.looseObject({
  event: v.nullish(IdRef),
  division: v.nullish(IdRef),
  rank: num,
  team: IdRef,
  wins: num,
  losses: num,
  ties: num,
  wp: num,
  ap: num,
  sp: num,
  high_score: num,
  average_points: num,
  total_points: num,
});

export const Skill = v.looseObject({
  event: v.nullish(IdRef),
  team: IdRef,
  type: v.string(),
  season: v.nullish(IdRef),
  rank: num,
  score: v.number(),
  attempts: num,
});

export const Award = v.looseObject({
  id: v.number(),
  event: v.nullish(IdRef),
  order: num,
  title: v.string(),
  // Not shown by the app; their shape varies (individualWinners is sometimes an object).
  qualifications: v.unknown(),
  teamWinners: v.nullish(
    v.array(v.looseObject({ division: v.nullish(IdRef), team: v.nullish(IdRef) })),
  ),
  individualWinners: v.unknown(),
});

/** One row of the world skills standings (`/api/seasons/{id}/skills`, outside API v2). */
export const WorldSkill = v.looseObject({
  rank: v.number(),
  team: v.looseObject({
    id: v.number(),
    team: v.string(),
    teamName: str,
    organization: str,
    city: str,
    region: str,
    country: str,
    gradeLevel: str,
    eventRegion: str,
  }),
  event: v.nullish(v.looseObject({ sku: str, startDate: str })),
  scores: v.looseObject({
    score: v.number(),
    programming: v.number(),
    driver: v.number(),
    maxProgramming: num,
    maxDriver: num,
  }),
  eligible: v.nullish(v.boolean()),
});

export const Page = <T extends v.GenericSchema>(item: T) =>
  v.looseObject({
    meta: v.looseObject({ current_page: v.number(), last_page: v.number(), total: num }),
    data: v.array(item),
  });

export type Program = v.InferOutput<typeof Program>;
export type Season = v.InferOutput<typeof Season>;
export type Team = v.InferOutput<typeof Team>;
export type Event = v.InferOutput<typeof Event>;
export type Division = v.InferOutput<typeof Division>;
export type Match = v.InferOutput<typeof Match>;
export type Ranking = v.InferOutput<typeof Ranking>;
export type Skill = v.InferOutput<typeof Skill>;
export type Award = v.InferOutput<typeof Award>;
export type IdRef = v.InferOutput<typeof IdRef>;
export type WorldSkill = v.InferOutput<typeof WorldSkill>;
