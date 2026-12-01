/**
 * Named timing points used by the benchmark scripts and the Settings page.
 * Values are milliseconds since navigation start.
 */
const marks = new Map<string, number>();

export function mark(name: string): void {
  if (marks.has(name)) return;
  marks.set(name, Math.round(performance.now() * 10) / 10);
  try {
    performance.mark(`viq:${name}`);
  } catch {
    // performance.mark is unavailable in some test environments
  }
}

/** Records a duration for an operation that can happen many times; the latest value wins. */
export function measure(name: string, startedAt: number): void {
  marks.set(name, Math.round((performance.now() - startedAt) * 10) / 10);
}

export function getMarks(): Record<string, number> {
  return Object.fromEntries(marks);
}

declare global {
  interface Window {
    __viqPerf?: () => Record<string, number>;
  }
}

if (typeof window !== 'undefined') window.__viqPerf = getMarks;
