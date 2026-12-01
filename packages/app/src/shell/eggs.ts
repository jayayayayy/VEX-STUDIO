/**
 * Easter eggs: small surprises that never touch projects or settings.
 * Anything can call `playEgg`; the <EasterEggs/> layer in the shell draws it.
 */

export type Egg = 'shower' | 'robot' | 'spin';

export const EGG_EVENT = 'viq-egg';

export function playEgg(egg: Egg): void {
  window.dispatchEvent(new CustomEvent<Egg>(EGG_EVENT, { detail: egg }));
}

/** Up Up Down Down Left Right Left Right B A */
export const KONAMI = [
  'ArrowUp',
  'ArrowUp',
  'ArrowDown',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'ArrowLeft',
  'ArrowRight',
  'b',
  'a',
] as const;

/** Feeds keys in one at a time; returns true on the key that completes the code. */
export function konamiMatcher(): (key: string) => boolean {
  let recent: string[] = [];
  return (key) => {
    const k = key.length === 1 ? key.toLowerCase() : key;
    recent = [...recent, k].slice(-KONAMI.length);
    const done = recent.length === KONAMI.length && recent.every((r, i) => r === KONAMI[i]);
    if (done) recent = [];
    return done;
  };
}

/** Commands that appear in the command palette only when their secret word is typed in full. */
const SECRETS: Record<string, { id: string; title: string; egg: Egg }> = {
  beep: { id: 'egg.robot', title: 'Beep boop: send the robot out', egg: 'robot' },
  beanbag: { id: 'egg.shower', title: 'Bean bag shower', egg: 'shower' },
  spin: { id: 'egg.spin', title: 'Do a spin turn', egg: 'spin' },
};

export interface SecretCommand {
  id: string;
  title: string;
  shortcut?: string;
  run: () => void;
}

export function secretCommand(query: string): SecretCommand | null {
  const word = query.trim().toLowerCase();
  const secret = Object.hasOwn(SECRETS, word) ? SECRETS[word]! : null;
  if (!secret) return null;
  return { id: secret.id, title: secret.title, run: () => playEgg(secret.egg) };
}

/** Clicks on the version number in Settings needed to wake the robot. */
export const VERSION_CLICKS = 7;
