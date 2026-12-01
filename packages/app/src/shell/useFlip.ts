import { useLayoutEffect, useRef, type RefObject } from 'react';

/**
 * When the children of a list change places (for example after one is deleted), slides
 * each remaining child from where it was to where it is now, instead of letting it jump.
 * Does nothing when the person has asked for less motion.
 */
export function useFlip<T extends HTMLElement>(key: unknown): RefObject<T | null> {
  const ref = useRef<T>(null);
  const last = useRef(new Map<Element, DOMRect>());
  useLayoutEffect(() => {
    const parent = ref.current;
    if (!parent) return;
    const root = document.documentElement;
    const calm =
      root.dataset.reducedMotion === 'true' ||
      (root.dataset.reducedMotion !== 'false' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
    const next = new Map<Element, DOMRect>();
    for (const el of Array.from(parent.children)) {
      const now = el.getBoundingClientRect();
      next.set(el, now);
      const before = last.current.get(el);
      if (calm || !before || typeof el.animate !== 'function') continue;
      const dx = before.left - now.left;
      const dy = before.top - now.top;
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) continue;
      el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'translate(0, 0)' }], {
        duration: 260,
        easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
      });
    }
    last.current = next;
  }, [key]);
  return ref;
}
