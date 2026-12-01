import { useEffect, useState, type CSSProperties } from 'react';
import { toast } from '../state/actions';
import { EGG_EVENT, konamiMatcher, playEgg, type Egg } from './eggs';
import { PixelRobot } from './PixelRobot';

const MESSAGES: Record<Egg, string> = {
  shower: 'Bean bag shower!',
  robot: 'Beep boop. You found the robot.',
  spin: 'Spin turn: 360 degrees.',
};

const DURATION: Record<Egg, number> = { shower: 4200, robot: 5200, spin: 1200 };

const BAG_COLORS = ['#e5384b', '#2f7be0', '#f7c21b'];

/** Fixed-looking but scattered positions, so the shower needs no random numbers. */
const BAGS = Array.from({ length: 42 }, (_, i) => ({
  left: (i * 61.8) % 100,
  delay: ((i * 37) % 20) / 10,
  turn: ((i * 53) % 360) - 180,
  color: BAG_COLORS[i % BAG_COLORS.length]!,
}));

/** Typing must never set an egg off. */
function typing(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  return !!el?.closest?.('input, textarea, select, [contenteditable="true"]');
}

export function EasterEggs() {
  const [playing, setPlaying] = useState<{ egg: Egg; run: number } | null>(null);

  useEffect(() => {
    const konami = konamiMatcher();
    let run = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const stop = () => {
      clearTimeout(timer);
      document.documentElement.classList.remove('egg-spin');
      setPlaying(null);
    };
    const onEgg = (e: Event) => {
      const egg = (e as CustomEvent<Egg>).detail;
      toast(MESSAGES[egg]);
      // With less motion asked for, the message is the whole surprise.
      if (document.documentElement.dataset.reducedMotion === 'true') return;
      stop();
      if (egg === 'spin') document.documentElement.classList.add('egg-spin');
      setPlaying({ egg, run: ++run });
      timer = setTimeout(stop, DURATION[egg]);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey || typing(e.target)) return;
      if (konami(e.key)) playEgg('shower');
    };
    window.addEventListener(EGG_EVENT, onEgg);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener(EGG_EVENT, onEgg);
      window.removeEventListener('keydown', onKey);
      stop();
    };
  }, []);

  if (!playing || playing.egg === 'spin') return null;
  return (
    <div className="egg-layer" aria-hidden="true" data-egg={playing.egg} key={playing.run}>
      {playing.egg === 'robot' ? (
        <PixelRobot />
      ) : (
        BAGS.map((b, i) => (
          <i
            key={i}
            className="egg-bag"
            style={
              {
                left: `${b.left}%`,
                background: b.color,
                animationDelay: `${b.delay}s`,
                '--turn': `${b.turn}deg`,
              } as CSSProperties
            }
          />
        ))
      )}
    </div>
  );
}
