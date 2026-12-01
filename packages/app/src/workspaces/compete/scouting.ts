import * as v from 'valibot';
import { create } from 'zustand';
import { getPlatform, report } from '../../state/actions';

/**
 * Scouting notes, kept on this device only (in the app's settings store under
 * their own key). One entry per team number.
 */
export const SCOUTING_KEY = 'scouting';

export const RATINGS = [
  ['driving', 'Driving'],
  ['programming', 'Programming'],
  ['consistency', 'Consistency'],
  ['teamwork', 'Teamwork'],
] as const;
export type RatingId = (typeof RATINGS)[number][0];

/** Quick tags for common observations. */
export const TAGS = [
  'Fast',
  'Precise',
  'Reliable',
  'Strong autonomous',
  'Great communication',
  'Good partner',
  'Breaks down',
  'Needs practice',
] as const;

const Rating = v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(5));
const Note = v.object({
  ratings: v.object({
    driving: Rating,
    programming: Rating,
    consistency: Rating,
    teamwork: Rating,
  }),
  tags: v.pipe(v.array(v.pipe(v.string(), v.maxLength(40))), v.maxLength(20)),
  notes: v.pipe(v.string(), v.maxLength(4000)),
  updatedAt: v.pipe(v.string(), v.maxLength(40)),
});
export type ScoutNote = v.InferOutput<typeof Note>;

const Store = v.record(v.pipe(v.string(), v.regex(/^\d{1,6}[A-Z]?$/)), Note);

export const emptyNote = (): ScoutNote => ({
  ratings: { driving: 0, programming: 0, consistency: 0, teamwork: 0 },
  tags: [],
  notes: '',
  updatedAt: '',
});

/** Average of the ratings that were given (0 means "not rated"), or null. */
export function overall(n: ScoutNote | undefined): number | null {
  if (!n) return null;
  const given = Object.values(n.ratings).filter((r) => r > 0);
  return given.length ? given.reduce((a, b) => a + b, 0) / given.length : null;
}

export const useScouting = create<{ notes: Record<string, ScoutNote>; loaded: boolean }>(() => ({
  notes: {},
  loaded: false,
}));

/** Reads saved notes once. Damaged data is ignored rather than breaking Compete. */
export async function loadScouting(): Promise<void> {
  if (useScouting.getState().loaded) return;
  let notes: Record<string, ScoutNote> = {};
  try {
    const text = await getPlatform().settings.get(SCOUTING_KEY);
    if (text) {
      const res = v.safeParse(Store, JSON.parse(text));
      if (res.success) notes = res.output;
    }
  } catch {
    // keep empty
  }
  useScouting.setState({ notes, loaded: true });
}

let saveTimer: ReturnType<typeof setTimeout> | undefined;

export function saveNote(team: string, patch: Partial<ScoutNote>): void {
  const { notes } = useScouting.getState();
  const next: ScoutNote = {
    ...(notes[team] ?? emptyNote()),
    ...patch,
    updatedAt: new Date().toISOString(),
  };
  const empty =
    !next.notes.trim() && next.tags.length === 0 && Object.values(next.ratings).every((r) => !r);
  const { [team]: _old, ...rest } = notes;
  useScouting.setState({ notes: empty ? rest : { ...rest, [team]: next } });
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    getPlatform()
      .settings.set(SCOUTING_KEY, JSON.stringify(useScouting.getState().notes))
      .catch(report);
  }, 300);
}
