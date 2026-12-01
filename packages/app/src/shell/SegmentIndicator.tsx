import { useLayoutEffect, useRef } from 'react';

/**
 * A highlight that slides to the selected segment of the `.segmented` control
 * it is placed in. It follows the element with class `on` (or a checked radio's
 * label), so the control's own markup and state stay as they are.
 */
export function SegmentIndicator() {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    const group = el?.parentElement;
    if (!el || !group) return;
    const place = () => {
      const on = group.querySelector<HTMLElement>(':scope > .segment.on');
      if (!on) {
        el.style.opacity = '0';
        return;
      }
      el.style.opacity = '1';
      el.style.width = `${on.offsetWidth}px`;
      el.style.transform = `translateX(${on.offsetLeft}px)`;
    };
    place();
    // Animate only moves after the first placement.
    const raf = requestAnimationFrame(() => (el.dataset.ready = 'true'));
    const mo = new MutationObserver(place);
    mo.observe(group, {
      subtree: true,
      attributes: true,
      attributeFilter: ['class'],
      childList: true,
    });
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(place);
    ro?.observe(group);
    return () => {
      cancelAnimationFrame(raf);
      mo.disconnect();
      ro?.disconnect();
    };
  }, []);
  return <span ref={ref} className="seg-indicator" aria-hidden="true" />;
}
