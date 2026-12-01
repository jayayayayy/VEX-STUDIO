/**
 * The practice timer's clock. Time is the milliseconds remaining; before a
 * match starts it runs through a short lead-in above the match length.
 */

export const MATCH_MS = 60_000;
export const LEAD_MS = 3000;

export type TimerMode = 'teamwork' | 'driver' | 'auto';

export const TIMER_MODES: readonly { id: TimerMode; name: string; switches: boolean }[] = [
  // In a Teamwork match the drivers swap between 0:35 and 0:25 (rule GG11).
  { id: 'teamwork', name: 'Teamwork', switches: true },
  { id: 'driver', name: 'Driving Skills', switches: false },
  // No controller hand-off in Autonomous Coding Skills (rule RSC6).
  { id: 'auto', name: 'Autonomous', switches: false },
];

export const SWITCH_OPENS_MS = 35_000;
export const SWITCH_CLOSES_MS = 25_000;
const WARNING_MS = 10_000;

export type Cue = 'count' | 'start' | 'switch' | 'switch-end' | 'warning' | 'tick' | 'end';

const MARKS: readonly { at: number; cue: Cue }[] = [
  { at: MATCH_MS + 3000, cue: 'count' },
  { at: MATCH_MS + 2000, cue: 'count' },
  { at: MATCH_MS + 1000, cue: 'count' },
  { at: MATCH_MS, cue: 'start' },
  { at: SWITCH_OPENS_MS, cue: 'switch' },
  { at: SWITCH_CLOSES_MS, cue: 'switch-end' },
  { at: WARNING_MS, cue: 'warning' },
  { at: 3000, cue: 'tick' },
  { at: 2000, cue: 'tick' },
  { at: 1000, cue: 'tick' },
  { at: 0, cue: 'end' },
];

/** The cues passed while the clock went from `before` down to `after`. */
export function cuesBetween(before: number, after: number, switching: boolean): Cue[] {
  return MARKS.filter(
    (m) =>
      before > m.at &&
      after <= m.at &&
      (switching || (m.cue !== 'switch' && m.cue !== 'switch-end')),
  ).map((m) => m.cue);
}

/** What the big display shows: the lead-in counts 3, 2, 1; then minutes and seconds. */
export function clockText(remaining: number): string {
  if (remaining > MATCH_MS) return String(Math.ceil((remaining - MATCH_MS) / 1000));
  const s = Math.ceil(Math.max(0, remaining) / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export type Phase = 'ready' | 'lead' | 'run' | 'switch' | 'final' | 'over';

export function phaseOf(remaining: number, started: boolean, switching: boolean): Phase {
  if (!started) return 'ready';
  if (remaining > MATCH_MS) return 'lead';
  if (remaining <= 0) return 'over';
  if (remaining <= WARNING_MS) return 'final';
  if (switching && remaining <= SWITCH_OPENS_MS && remaining > SWITCH_CLOSES_MS) return 'switch';
  return 'run';
}
