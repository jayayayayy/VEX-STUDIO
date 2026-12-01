/**
 * VEX IQ Level Up (2026–27) scoring, counted as bean bags in each goal. Points,
 * colour rules and bag supplies are from version 2.1 of the Game Manual (the
 * Skills supply is the field layout of rule RSC3); check it if it is updated.
 */

export type LevelUpMatch = 'teamwork' | 'skills';
export type LevelUpColour = 'blue' | 'red';

/** The levels of a coloured goal, highest first. The floor is its Floor Goal. */
export const LEVEL_UP_STACK = ['L3', 'L2', 'L1', 'floor'] as const;
export type LevelUpStep = (typeof LEVEL_UP_STACK)[number];

/** Each coloured level, and the two L4 Goals counted together. */
export type LevelUpSpot = 'L4' | `${LevelUpColour}-${LevelUpStep}`;

export const LEVEL_UP_POINTS: Record<'L4' | LevelUpStep, number> = {
  L4: 16,
  L3: 12,
  L2: 6,
  L1: 3,
  floor: 1,
};

/**
 * The bean bags a match has. Coloured goals take their own colour or yellow;
 * L4 takes only yellow.
 */
export const LEVEL_UP_BAGS: Record<LevelUpMatch, Record<LevelUpColour | 'yellow', number>> = {
  teamwork: { blue: 16, red: 16, yellow: 6 },
  skills: { blue: 12, red: 12, yellow: 5 },
};

export function levelUpSupply(match: LevelUpMatch): number {
  const { blue, red, yellow } = LEVEL_UP_BAGS[match];
  return blue + red + yellow;
}

export type LevelUpCounts = Record<LevelUpSpot, number>;

export const NO_BAGS: LevelUpCounts = {
  L4: 0,
  'blue-L3': 0,
  'blue-L2': 0,
  'blue-L1': 0,
  'blue-floor': 0,
  'red-L3': 0,
  'red-L2': 0,
  'red-L1': 0,
  'red-floor': 0,
};

/** Bean bags on one colour's goals, leaving out one spot if asked. */
function onColour(counts: LevelUpCounts, colour: LevelUpColour, except?: LevelUpSpot): number {
  return LEVEL_UP_STACK.reduce((n, step) => {
    const spot: LevelUpSpot = `${colour}-${step}`;
    return spot === except ? n : n + counts[spot];
  }, 0);
}

/**
 * The most bean bags one spot can take, given the rest. A colour's goals can
 * hold more than that colour's bags only by using yellow ones nobody else has.
 */
export function levelUpRoom(counts: LevelUpCounts, spot: LevelUpSpot, match: LevelUpMatch): number {
  const bags = LEVEL_UP_BAGS[match];
  const colour = spot === 'L4' ? null : spot.startsWith('blue') ? 'blue' : 'red';
  let spare = bags.yellow - (spot === 'L4' ? 0 : counts.L4);
  for (const other of ['blue', 'red'] as const) {
    if (other !== colour) spare -= Math.max(0, onColour(counts, other) - bags[other]);
  }
  const room = colour ? bags[colour] + spare - onColour(counts, colour, spot) : spare;
  return Math.max(0, room);
}

/** Sets one spot, kept to whole bean bags that exist. */
export function setLevelUpCount(
  counts: LevelUpCounts,
  spot: LevelUpSpot,
  value: number,
  match: LevelUpMatch,
): LevelUpCounts {
  const n = Number.isFinite(value) ? Math.floor(value) : 0;
  return { ...counts, [spot]: Math.max(0, Math.min(levelUpRoom(counts, spot, match), n)) };
}

/** The score, the bean bags counted, and each colour's share of the points. */
export function levelUpScore(counts: LevelUpCounts) {
  const points = (colour: LevelUpColour) =>
    LEVEL_UP_STACK.reduce((n, step) => n + counts[`${colour}-${step}`] * LEVEL_UP_POINTS[step], 0);
  const blue = points('blue');
  const red = points('red');
  const L4 = counts.L4 * LEVEL_UP_POINTS.L4;
  return {
    total: blue + red + L4,
    bags: counts.L4 + onColour(counts, 'blue') + onColour(counts, 'red'),
    blue,
    red,
    L4,
  };
}
