/**
 * The easter egg robot, drawn as pixel art: one character is one pixel.
 * Original artwork. The wheels have two frames, so they turn like a sprite.
 */

const COLORS: Record<string, string> = {
  o: '#e6ebf2', // outline
  h: '#8a919c', // head
  s: '#0f3d91', // screen
  e: '#7ee0ff', // eyes
  d: '#3c4046', // body
  y: '#f7c21b', // lamp
  a: '#f26b1d', // antenna and claw
  k: '#15161a', // tyre
  w: '#c8ccd2', // spokes
};

export const BODY = [
  '...........aa...........',
  '...........oo...........',
  '......oooooooooooo......',
  '......ohhhhhhhhhho......',
  '......ohssssssssho......',
  '......ohseesseesho......',
  '......ohseesseesho......',
  '......ohssssssssho......',
  '......ohhhhhhhhhho......',
  '..oooooooooooooooooo....',
  '..oddddddddddddddddoaaa.',
  '..odyydddddddddddddo....',
  '..oddddddddddddddddoaaa.',
  '..oooooooooooooooooo....',
  '........................',
  '........................',
  '........................',
  '........................',
];

export const WHEELS = [
  ['.kkkk.', 'kkwwkk', 'kwwwwk', 'kwwwwk', 'kkwwkk', '.kkkk.'],
  ['.kkkk.', 'kwkkwk', 'kkwwkk', 'kkwwkk', 'kwkkwk', '.kkkk.'],
];

const WHEEL_AT = [3, 13];
const WHEEL_TOP = 12;

/** One rectangle for each run of the same colour in a row. */
function pixels(rows: readonly string[], left = 0, top = 0) {
  return rows.flatMap((row, y) =>
    [...row.matchAll(/([^.])\1*/g)].map((run) => (
      <rect
        key={`${left}:${y}:${run.index}`}
        x={left + run.index}
        y={top + y}
        width={run[0].length}
        height={1}
        fill={COLORS[run[1]!]}
      />
    )),
  );
}

export function PixelRobot() {
  return (
    <svg
      className="egg-robot"
      viewBox="0 0 24 18"
      width="120"
      height="90"
      shapeRendering="crispEdges"
    >
      {pixels(BODY)}
      {WHEELS.map((frame, i) => (
        <g key={i} className={`egg-frame egg-frame-${i}`}>
          {WHEEL_AT.map((x) => pixels(frame, x, WHEEL_TOP))}
        </g>
      ))}
    </svg>
  );
}
