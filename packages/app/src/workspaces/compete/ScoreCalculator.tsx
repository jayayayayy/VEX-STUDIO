import { useState, type CSSProperties } from 'react';
import {
  LEVEL_UP_BAGS,
  LEVEL_UP_POINTS,
  LEVEL_UP_STACK,
  NO_BAGS,
  levelUpRoom,
  levelUpScore,
  levelUpSupply,
  setLevelUpCount,
  type LevelUpColour,
  type LevelUpCounts,
  type LevelUpMatch,
  type LevelUpSpot,
} from '@viq/vex-events';
import { Icon } from '../../shell/Icon';
import { SegmentIndicator } from '../../shell/SegmentIndicator';
import { openDocs } from '../../state/actions';
import { L4Art, PyramidArt, ROW_Y, STACK_VIEW, L4_VIEW } from './calculatorArt';

const MANUAL = 'https://link.vex.com/docs/26-27/viqrc/game-manual';

/** A Teamwork match, or one of the two kinds of Robot Skills match. */
type Sheet = 'teamwork' | 'driving' | 'coding';

const SKILLS_RUNS: readonly { id: 'driving' | 'coding'; name: string }[] = [
  { id: 'driving', name: 'Driving' },
  { id: 'coding', name: 'Autonomous Coding' },
];

// Kept while the app is open, so leaving the page does not lose the count.
let keptSheet: Sheet = 'teamwork';
let keptCounts: Record<Sheet, LevelUpCounts> = {
  teamwork: NO_BAGS,
  driving: NO_BAGS,
  coding: NO_BAGS,
};

const matchOf = (sheet: Sheet): LevelUpMatch => (sheet === 'teamwork' ? 'teamwork' : 'skills');

/** Where a control sits over the artwork, in the artwork's own units. */
const place = (view: { w: number; h: number }, y: number): CSSProperties => ({
  top: `${((y - 29) / view.h) * 100}%`,
  height: `${(58 / view.h) * 100}%`,
});

interface StepperProps {
  name: string;
  value: number;
  room: number;
  style: CSSProperties;
  className?: string;
  onStep: (by: number) => void;
  onSet: (value: number) => void;
}

function Stepper({ name, value, room, style, className, onStep, onSet }: StepperProps) {
  return (
    <span className={className ? `calc-stepper ${className}` : 'calc-stepper'} style={style}>
      <button aria-label={`One fewer on ${name}`} disabled={value === 0} onClick={() => onStep(-1)}>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M6 12h12" />
        </svg>
      </button>
      <input
        type="number"
        inputMode="numeric"
        min={0}
        max={room}
        aria-label={`Bean bags on ${name}`}
        value={value}
        onFocus={(e) => e.target.select()}
        onChange={(e) => onSet(Number(e.target.value))}
      />
      <button aria-label={`One more on ${name}`} disabled={value >= room} onClick={() => onStep(1)}>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M6 12h12M12 6v12" />
        </svg>
      </button>
    </span>
  );
}

/** A Level Up score from the number of bean bags in each goal. */
export function ScoreCalculator() {
  const [sheet, setSheet] = useState(keptSheet);
  const [all, setAll] = useState(keptCounts);
  const match = matchOf(sheet);
  const counts = all[sheet];
  const score = levelUpScore(counts);
  const supply = LEVEL_UP_BAGS[match];

  const show = (next: Sheet) => setSheet((keptSheet = next));
  // Works from the latest counts, so quick taps are never lost.
  const change = (next: (c: LevelUpCounts) => LevelUpCounts) =>
    setAll((a) => (keptCounts = { ...a, [sheet]: next(a[sheet]) }));
  const stepper = (spot: LevelUpSpot, name: string, style: CSSProperties, className?: string) => (
    <Stepper
      name={name}
      value={counts[spot]}
      room={levelUpRoom(counts, spot, match)}
      style={style}
      className={className}
      onStep={(by) => change((c) => setLevelUpCount(c, spot, c[spot] + by, match))}
      onSet={(n) => change((c) => setLevelUpCount(c, spot, n, match))}
    />
  );

  const colour = (id: LevelUpColour, name: string) => (
    <section className={`calc-stack ${id}`} aria-label={`${name} goals`}>
      <PyramidArt points={score[id]} />
      {LEVEL_UP_STACK.map((step) => (
        <span key={step}>
          {stepper(
            `${id}-${step}`,
            `${name} ${step === 'floor' ? 'Floor Goal' : step}`,
            place(STACK_VIEW, ROW_Y[step]),
          )}
        </span>
      ))}
    </section>
  );

  const combined = levelUpScore(all.driving).total + levelUpScore(all.coding).total;

  return (
    <>
      <header className="page-head">
        <div>
          <h1 className="large-title">Score Calculator</h1>
          <p className="muted">Level Up, 2026–27. Count the bean bags in each goal.</p>
        </div>
      </header>
      <div className="segmented calc-modes" role="radiogroup" aria-label="Match type">
        <SegmentIndicator />
        {(['teamwork', 'skills'] as const).map((m) => (
          <button
            key={m}
            role="radio"
            aria-checked={match === m}
            className={match === m ? 'segment on' : 'segment'}
            onClick={() => show(m === 'teamwork' ? 'teamwork' : 'driving')}
          >
            {m === 'teamwork' ? 'Teamwork' : 'Skills'}
          </button>
        ))}
      </div>

      <div className="calc">
        {match === 'skills' && (
          <div className="calc-runs">
            {SKILLS_RUNS.map((run) => (
              <button
                key={run.id}
                className="calc-run"
                aria-pressed={sheet === run.id}
                onClick={() => show(run.id)}
              >
                <span>{run.name}</span>
                <strong>{levelUpScore(all[run.id]).total}</strong>
              </button>
            ))}
            <p className="calc-combined">
              <span>Combined</span>
              <strong>{combined}</strong>
            </p>
          </div>
        )}
        <div className="calc-total">
          <output aria-live="polite" aria-label="Score">
            {score.total}
          </output>
          <span className="muted small">
            {score.bags} of {levelUpSupply(match)} bean bags
          </span>
          <button className="btn" disabled={score.bags === 0} onClick={() => change(() => NO_BAGS)}>
            <Icon name="refresh" size={14} /> Clear
          </button>
        </div>
        <div className="calc-field">
          {colour('blue', 'Blue')}
          {colour('red', 'Red')}
          <section className="calc-l4" aria-label="L4 goals">
            <L4Art />
            {stepper('L4', 'L4 Goals', place(L4_VIEW, L4_VIEW.h / 2), 'l4')}
          </section>
        </div>
      </div>

      <p className="muted small calc-note">
        {LEVEL_UP_POINTS.L4} points on L4 (yellow only), {LEVEL_UP_POINTS.L3} on L3,{' '}
        {LEVEL_UP_POINTS.L2} on L2, {LEVEL_UP_POINTS.L1} on L1 and {LEVEL_UP_POINTS.floor} in a
        Floor Goal. Coloured goals take their own colour or yellow, and a bean bag counts once, for
        the highest level it scores on.{' '}
        {match === 'teamwork' ? 'A Teamwork match' : 'A Skills match'} has {levelUpSupply(match)}{' '}
        bean bags: {supply.blue} blue, {supply.red} red and {supply.yellow} yellow.
        {match === 'skills' && ' Robot Skills ranks teams by both kinds of match combined.'} From
        Game Manual version 2.1; the{' '}
        <button className="link-btn" onClick={() => openDocs(MANUAL)}>
          current manual
        </button>{' '}
        is the rulebook.
      </p>
    </>
  );
}
