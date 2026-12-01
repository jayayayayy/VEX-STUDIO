import { LEVEL_UP_POINTS, LEVEL_UP_STACK, type LevelUpStep } from '@viq/vex-events';

/*
 * Our own drawings of the goals for the Score Calculator. A coloured section
 * sets `--alliance`; everything else follows the theme.
 */

export const STACK_VIEW = { w: 720, h: 470 };
export const L4_VIEW = { w: 720, h: 190 };

/** The middle of each level's row, where its band starts and its buttons sit. */
export const ROW_Y: Record<LevelUpStep, number> = { L3: 57, L2: 142, L1: 228, floor: 313 };

/** How far right each band runs before it passes behind its step. */
const BAND_RUN: Record<LevelUpStep, number> = { L3: 262, L2: 212, L1: 164, floor: 112 };
const BAND_SLOPE = 0.64;

function band(step: LevelUpStep): string {
  const y = ROW_Y[step];
  const run = BAND_RUN[step];
  const to = y + run * BAND_SLOPE;
  return `M284 ${y - 33} H376 L${376 + run} ${to - 33} V${to + 33} L376 ${y + 33} H284 Z`;
}

/** The front and right edges every step of the pyramid shares. */
const FRONT = 660;
const SIDE = 704;
const RISE = 26;
const SLOPE = 0.52;
const STRIPE = 24;

/** The three steps from the bottom up: left corner, front top and height. */
const STEPS = [
  { left: 480, top: 398, height: 54 },
  { left: 530, top: 320, height: 78 },
  { left: 582, top: 242, height: 78 },
];

function Step({ left, top, height }: (typeof STEPS)[number]) {
  const back = top - (FRONT - left) * SLOPE;
  const faces = [
    // Left face, then the narrow right face.
    { x1: left, y1: back, x2: FRONT, y2: top, shade: 'front' },
    { x1: FRONT, y1: top, x2: SIDE, y2: top - RISE, shade: 'side' },
  ];
  return (
    <g>
      {faces.map((f) => (
        <g key={f.shade}>
          <path
            className={`art-face ${f.shade}`}
            d={`M${f.x1} ${f.y1} L${f.x2} ${f.y2} v${height} L${f.x1} ${f.y1 + height} Z`}
          />
          <path
            className="art-stripe"
            d={`M${f.x1} ${f.y1} L${f.x2} ${f.y2} v${STRIPE} L${f.x1} ${f.y1 + STRIPE} Z`}
          />
        </g>
      ))}
      <path
        className="art-top"
        d={`M${left} ${back} L${FRONT} ${top} L${SIDE} ${top - RISE} L${left + SIDE - FRONT} ${back - RISE} Z`}
      />
    </g>
  );
}

/** A bean bag seen at an angle, centred on (x, y). */
function Bag({ x, y, kind }: { x: number; y: number; kind: 'yellow' | 'own' }) {
  return (
    <path
      className={`art-bag ${kind}`}
      transform={`translate(${x} ${y})`}
      d="M-36 -2 Q-18 -18 -2 -21 Q20 -12 36 1 Q20 16 4 21 Q-18 12 -36 -2 Z"
    />
  );
}

export function PyramidArt({ points }: { points: number }) {
  return (
    <svg
      className="calc-art"
      viewBox={`0 0 ${STACK_VIEW.w} ${STACK_VIEW.h}`}
      aria-hidden="true"
      focusable="false"
    >
      {LEVEL_UP_STACK.map((step) => (
        <path key={step} className="art-band" d={band(step)} />
      ))}
      {/* The Floor Goal's edge. */}
      <path className="art-edge" d="M590 404 L476 462 L462 454 L576 396 Z" />
      {STEPS.map((s) => (
        <Step key={s.top} {...s} />
      ))}
      <Bag x={498} y={394} kind="own" />
      <Bag x={448} y={423} kind="yellow" />
      {LEVEL_UP_STACK.map((step) => (
        <g key={step}>
          <text className="art-level" x={298} y={ROW_Y[step] + 4}>
            {step === 'floor' ? 'Floor' : step}
          </text>
          <text className="art-points" x={298} y={ROW_Y[step] + 25}>
            {LEVEL_UP_POINTS[step]} {LEVEL_UP_POINTS[step] === 1 ? 'pt' : 'pts'}
          </text>
        </g>
      ))}
      <text className="art-subtotal" x={704} y={70}>
        {points}
      </text>
    </svg>
  );
}

/** One of the L4 Goals: a tray on a post. */
export function L4Art() {
  return (
    <svg
      className="calc-art"
      viewBox={`0 0 ${L4_VIEW.w} ${L4_VIEW.h}`}
      aria-hidden="true"
      focusable="false"
    >
      <path className="art-post" d="M143 128 h14 v56 h-14 Z" />
      <path className="art-cup" d="M96 80 L130 124 H170 L204 80 Z" />
      <path className="art-tray" d="M122 14 H178 L206 34 V70 L178 92 H122 L94 70 V34 Z" />
      <Bag x={150} y={52} kind="yellow" />
      <text className="art-level" x={236} y={96}>
        L4
      </text>
      <text className="art-points" x={236} y={120}>
        {LEVEL_UP_POINTS.L4} pts
      </text>
    </svg>
  );
}
