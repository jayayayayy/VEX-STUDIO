import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  isPlayed,
  skillsStandings,
  teamworkOf,
  type Event,
  type Match,
  type Skill,
} from '@viq/vex-events';

/**
 * Small season charts for a team page. Colours come from --viz-1/--viz-2
 * (validated for colour-blind separation in light and dark), text uses text
 * tokens, and every mark has a hover tooltip. The same numbers are in the
 * Matches and Skills tabs as tables.
 */

const H = 190;

/** Charts are drawn at their real width so text stays readable at any size. */
function useWidth(el: HTMLElement | null): number {
  const [w, setW] = useState(560);
  useLayoutEffect(() => {
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(([entry]) =>
      setW(Math.max(240, Math.round(entry!.contentRect.width))),
    );
    ro.observe(el);
    return () => ro.disconnect();
  }, [el]);
  return w;
}
const PAD = { top: 14, right: 12, bottom: 26, left: 34 };

/** A tidy axis maximum and 4 grid steps. */
function niceMax(v: number): { max: number; step: number } {
  if (v <= 0) return { max: 10, step: 2.5 };
  const raw = v / 4;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw)!;
  return { max: step * 4, step };
}

function Tip({ x, y, W, children }: { x: number; y: number; W: number; children: ReactNode }) {
  // Positioned in percentages of the chart box so it follows the responsive SVG.
  const left = (x / W) * 100;
  return (
    <div
      className="viz-tip"
      role="status"
      style={{
        left: `${left}%`,
        top: `${(y / H) * 100}%`,
        transform: `translate(${left > 70 ? 'calc(-100% - 10px)' : '10px'}, -50%)`,
      }}
    >
      {children}
    </div>
  );
}

function Grid({ max, step, W }: { max: number; step: number; W: number }) {
  const y = (v: number) => PAD.top + (1 - v / max) * (H - PAD.top - PAD.bottom);
  const lines = [];
  for (let v = 0; v <= max + 1e-9; v += step) lines.push(v);
  return (
    <g className="viz-grid" aria-hidden="true">
      {lines.map((v) => (
        <g key={v}>
          <line x1={PAD.left} x2={W - PAD.right} y1={y(v)} y2={y(v)} />
          <text x={PAD.left - 6} y={y(v)} dy="0.32em" textAnchor="end">
            {Math.round(v)}
          </text>
        </g>
      ))}
    </g>
  );
}

/** TeamWork scores across the season, one point per played qualification match. */
export function ScoreTrend({ matches, evs }: { matches: Match[]; evs: Event[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const svg = useRef<SVGSVGElement>(null);
  const [box, setBox] = useState<HTMLDivElement | null>(null);
  const W = useWidth(box);
  const points = useMemo(() => {
    const start = new Map(evs.map((e) => [e.id, e.start ?? '']));
    return matches
      .filter((m) => m.round === 2 && isPlayed(m))
      .map((m) => ({ m, score: teamworkOf(m).score ?? 0 }))
      .sort(
        (a, b) =>
          (start.get(a.m.event?.id ?? 0) ?? '').localeCompare(
            start.get(b.m.event?.id ?? 0) ?? '',
          ) || (a.m.started ?? '').localeCompare(b.m.started ?? ''),
      );
  }, [matches, evs]);
  if (points.length < 2) return null;

  const { max, step } = niceMax(Math.max(...points.map((p) => p.score)));
  const x = (i: number) =>
    PAD.left + (points.length === 1 ? 0.5 : i / (points.length - 1)) * (W - PAD.left - PAD.right);
  const y = (v: number) => PAD.top + (1 - v / max) * (H - PAD.top - PAD.bottom);
  const path = points
    .map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.score).toFixed(1)}`)
    .join('');
  // Event boundaries: a faint divider where the event changes.
  const breaks = points.flatMap((p, i) =>
    i > 0 && p.m.event?.id !== points[i - 1]!.m.event?.id ? [(x(i) + x(i - 1)) / 2] : [],
  );
  const avg = points.reduce((s, p) => s + p.score, 0) / points.length;
  const first = points.slice(0, Math.ceil(points.length / 2));
  const last = points.slice(Math.floor(points.length / 2));
  const mean = (l: typeof points) => l.reduce((s, p) => s + p.score, 0) / l.length;
  const trend = mean(last) - mean(first);

  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const r = svg.current!.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W;
    let best = 0;
    for (let i = 1; i < points.length; i++)
      if (Math.abs(x(i) - px) < Math.abs(x(best) - px)) best = i;
    setHover(best);
  };
  const h = hover === null ? null : points[hover]!;

  return (
    <figure className="viz">
      <figcaption>
        <span className="viz-title">TeamWork scores this season</span>
        <span className="muted small">
          {points.length} matches · average {avg.toFixed(1)}
          {Math.abs(trend) >= 1 &&
            ` · ${trend > 0 ? 'up' : 'down'} ${Math.abs(trend).toFixed(0)} from the first half`}
        </span>
      </figcaption>
      <div className="viz-box" ref={setBox}>
        <svg
          ref={svg}
          viewBox={`0 0 ${W} ${H}`}
          role="img"
          aria-label={`TeamWork scores in ${points.length} matches, from ${points[0]!.score} to ${points.at(-1)!.score}, average ${avg.toFixed(1)}.`}
          onPointerMove={onMove}
          onPointerLeave={() => setHover(null)}
        >
          <Grid max={max} step={step} W={W} />
          {breaks.map((bx) => (
            <line key={bx} className="viz-break" x1={bx} x2={bx} y1={PAD.top} y2={H - PAD.bottom} />
          ))}
          <line className="viz-avg" x1={PAD.left} x2={W - PAD.right} y1={y(avg)} y2={y(avg)} />
          <path className="viz-line" d={path} pathLength={1} />
          {h && (
            <line
              className="viz-cross"
              x1={x(hover!)}
              x2={x(hover!)}
              y1={PAD.top}
              y2={H - PAD.bottom}
            />
          )}
          {points.map((p, i) => (
            <circle
              key={p.m.id}
              className={i === hover ? 'viz-dot on' : 'viz-dot'}
              cx={x(i)}
              cy={y(p.score)}
              r={i === hover ? 5.5 : 4}
              // Dots appear as the line reaches them.
              style={{
                animationDelay: `${Math.round((i / Math.max(1, points.length - 1)) * 600)}ms`,
              }}
            />
          ))}
          <text className="viz-axis-note" x={W - PAD.right} y={H - 6} textAnchor="end">
            Season →
          </text>
          <text className="viz-axis-note" x={PAD.left} y={H - 6}>
            Dashed line: average
          </text>
        </svg>
        {h && (
          <Tip W={W} x={x(hover!)} y={y(h.score)}>
            <strong>{h.score} points</strong>
            <span>{h.m.name}</span>
            <span className="muted">
              with{' '}
              {teamworkOf(h.m)
                .teams.map((t) => t.name)
                .join(' + ')}
            </span>
            <span className="muted">
              {evs.find((e) => e.id === h.m.event?.id)?.name ?? h.m.event?.name}
            </span>
          </Tip>
        )}
      </div>
    </figure>
  );
}

/** Best driver and autonomous coding scores at each event, stacked. */
export function SkillsByEvent({ skills, evs }: { skills: Skill[]; evs: Event[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const [box, setBox] = useState<HTMLDivElement | null>(null);
  const W = useWidth(box);
  const rows = useMemo(() => {
    const byEvent = new Map<number, Skill[]>();
    for (const s of skills)
      byEvent.set(s.event?.id ?? 0, [...(byEvent.get(s.event?.id ?? 0) ?? []), s]);
    return [...byEvent.entries()]
      .map(([id, list]) => ({ ev: evs.find((e) => e.id === id), best: skillsStandings(list)[0]! }))
      .filter((r) => r.best)
      .sort((a, b) => (a.ev?.start ?? '').localeCompare(b.ev?.start ?? ''));
  }, [skills, evs]);
  if (rows.length === 0) return null;

  const { max, step } = niceMax(Math.max(...rows.map((r) => r.best.combined)));
  const slot = (W - PAD.left - PAD.right) / rows.length;
  const bw = Math.min(24, slot * 0.5);
  const y = (v: number) => PAD.top + (1 - v / max) * (H - PAD.top - PAD.bottom);
  const base = y(0);
  const SEAM = 0.5;
  const short = (e: Event | undefined) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(e?.start ?? '');
    return m
      ? new Date(Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!)).toLocaleDateString(undefined, {
          month: 'short',
          day: 'numeric',
          timeZone: 'UTC',
        })
      : '';
  };
  const h = hover === null ? null : rows[hover]!;

  return (
    <figure className="viz">
      <figcaption>
        <span className="viz-title">Best skills score at each event</span>
        <span className="viz-legend">
          <span>
            <i className="sw sw-1" /> Driver
          </span>
          <span>
            <i className="sw sw-2" /> Autonomous coding
          </span>
        </span>
      </figcaption>
      <div className="viz-box" ref={setBox}>
        <svg
          viewBox={`0 0 ${W} ${H}`}
          role="img"
          aria-label={`Best skills at ${rows.length} events: ${rows.map((r) => r.best.combined).join(', ')}.`}
          onPointerLeave={() => setHover(null)}
        >
          <Grid max={max} step={step} W={W} />
          {rows.map((r, i) => {
            const cx = PAD.left + slot * (i + 0.5);
            const yd = y(r.best.driver);
            const yt = y(r.best.combined);
            // The autonomous segment overlaps the driver one by half a pixel so
            // the two read as one solid bar, with no seam between them.
            const progH = Math.max(0, yd - yt + (r.best.driver > 0 ? SEAM : 0));
            return (
              <g
                key={i}
                className={hover === i ? 'viz-bar on' : 'viz-bar'}
                onPointerEnter={() => setHover(i)}
              >
                {/* A hit area wider than the bar. */}
                <rect
                  className="viz-hit"
                  x={cx - slot / 2}
                  y={PAD.top}
                  width={slot}
                  height={H - PAD.top - PAD.bottom}
                />
                {/* Bars grow up from the baseline, one after another. */}
                <g
                  className="viz-grow"
                  style={{ transformOrigin: `${cx}px ${base}px`, animationDelay: `${i * 60}ms` }}
                >
                  {r.best.driver > 0 && (
                    <path
                      className="viz-fill-1"
                      d={roundTop(cx - bw / 2, yd, bw, base - yd, r.best.programming > 0 ? 0 : 4)}
                    />
                  )}
                  {r.best.programming > 0 && (
                    <path className="viz-fill-2" d={roundTop(cx - bw / 2, yt, bw, progH, 4)} />
                  )}
                </g>
                <text className="viz-value" x={cx} y={yt - 5} textAnchor="middle">
                  {r.best.combined}
                </text>
                <text className="viz-xlabel" x={cx} y={H - 9} textAnchor="middle">
                  {short(r.ev)}
                </text>
              </g>
            );
          })}
        </svg>
        {h && (
          <Tip W={W} x={PAD.left + slot * (hover! + 0.5)} y={y(h.best.combined)}>
            <strong>{h.best.combined} combined</strong>
            <span>
              {h.best.driver} driver + {h.best.programming} autonomous
            </span>
            <span className="muted">{h.ev?.name ?? 'Event'}</span>
          </Tip>
        )}
      </div>
    </figure>
  );
}

/** A bar with rounded top corners and a square base. */
function roundTop(x: number, y: number, w: number, h: number, r: number): string {
  if (h <= 0) return '';
  const rr = Math.min(r, w / 2, h);
  return `M${x},${y + h}V${y + rr}Q${x},${y} ${x + rr},${y}H${x + w - rr}Q${x + w},${y} ${x + w},${y + rr}V${y + h}Z`;
}
