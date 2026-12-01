import { useCallback, useEffect, useRef, useState } from 'react';
import { Icon } from '../../shell/Icon';
import { SegmentIndicator } from '../../shell/SegmentIndicator';
import { useApp } from '../../state/store';
import {
  LEAD_MS,
  MATCH_MS,
  SWITCH_CLOSES_MS,
  SWITCH_OPENS_MS,
  TIMER_MODES,
  clockText,
  cuesBetween,
  phaseOf,
  type Cue,
  type Phase,
  type TimerMode,
} from './timer';
import { playCue, prepareCues } from './sounds';

const PHASE_TEXT: Record<Phase, string> = {
  ready: 'Ready',
  lead: 'Get ready',
  run: 'Go',
  switch: 'Switch drivers',
  final: 'Last 10 seconds',
  over: 'Time',
};

/** The cues that can be heard on their own, to check the volume. */
const SAMPLES: readonly { cue: Cue; name: string }[] = [
  { cue: 'start', name: 'Match start' },
  { cue: 'switch', name: 'Driver switch' },
  { cue: 'warning', name: '10 seconds' },
  { cue: 'end', name: 'Match end' },
];

// Choices are kept while the app is open.
let keptMode: TimerMode = 'teamwork';
let keptSound = true;

interface Clock {
  remaining: number;
  /** When the clock reaches zero (performance.now), or null while it is stopped. */
  endsAt: number | null;
  started: boolean;
}

const FRESH: Clock = { remaining: MATCH_MS, endsAt: null, started: false };

export function PracticeTimer() {
  const [mode, setMode] = useState(keptMode);
  const [switching, setSwitching] = useState(
    () => TIMER_MODES.find((m) => m.id === keptMode)!.switches,
  );
  const [sound, setSound] = useState(keptSound);
  const [clock, setClock] = useState(FRESH);
  const audio = useRef<AudioContext | null>(null);
  const playing = useRef(new Set<AudioScheduledSourceNode>());
  const stage = useRef<HTMLElement>(null);
  // Fills the window, and the whole screen too where the system allows it.
  const [big, setBig] = useState(false);
  const last = useRef(MATCH_MS);
  const options = useRef({ sound, switching });
  options.current = { sound, switching };

  // Browsers only allow sound after a click or key press, so it starts from one.
  const wake = useCallback(() => {
    if (!audio.current && typeof AudioContext !== 'undefined') {
      audio.current = new AudioContext();
      prepareCues(audio.current);
    }
    void audio.current?.resume().catch(() => undefined);
  }, []);
  const play = useCallback((cue: Cue) => {
    if (!audio.current) return;
    const source = playCue(audio.current, cue);
    playing.current.add(source);
    source.onended = () => playing.current.delete(source);
  }, []);
  const silence = useCallback(() => {
    for (const source of playing.current) source.stop();
    playing.current.clear();
  }, []);

  const running = clock.endsAt !== null;
  const over = clock.started && clock.remaining <= 0;

  useEffect(() => {
    const endsAt = clock.endsAt;
    if (endsAt === null) return;
    const tick = () => {
      const remaining = Math.max(0, endsAt - performance.now());
      if (options.current.sound) {
        for (const cue of cuesBetween(last.current, remaining, options.current.switching))
          play(cue);
      }
      last.current = remaining;
      setClock({ remaining, endsAt: remaining > 0 ? endsAt : null, started: true });
    };
    tick();
    const t = setInterval(tick, 50);
    return () => clearInterval(t);
  }, [clock.endsAt, play]);

  useEffect(() => () => void audio.current?.close().catch(() => undefined), []);

  useEffect(() => {
    if (!big) return;
    const element = stage.current;
    void element?.requestFullscreen?.().catch(() => undefined);
    // Escape leaves the system's full screen by itself; follow it.
    const onChange = () => {
      if (!document.fullscreenElement) setBig(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setBig(false);
    };
    document.addEventListener('fullscreenchange', onChange);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('fullscreenchange', onChange);
      window.removeEventListener('keydown', onKey);
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    };
  }, [big]);

  const toggle = useCallback(() => {
    wake();
    // Pausing also stops a sound that is still going.
    silence();
    setClock((c) => {
      if (c.endsAt !== null) {
        return { ...c, endsAt: null, remaining: Math.max(0, c.endsAt - performance.now()) };
      }
      const fresh = !c.started || c.remaining <= 0;
      const remaining = fresh ? MATCH_MS + LEAD_MS : c.remaining;
      // One above, so the first mark is heard.
      last.current = fresh ? remaining + 1 : remaining;
      return { remaining, endsAt: performance.now() + remaining, started: true };
    });
  }, [wake, silence]);

  const reset = useCallback(() => {
    silence();
    last.current = MATCH_MS;
    setClock(FRESH);
  }, [silence]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      const state = useApp.getState();
      if (state.dialog || state.paletteOpen) return;
      // Controls keep their own Space and letters.
      if ((e.target as HTMLElement).closest?.('button, input, select, textarea, a')) return;
      if (e.code === 'Space') {
        e.preventDefault();
        toggle();
      } else if (e.code === 'KeyR') reset();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [toggle, reset]);

  const pick = (id: TimerMode) => {
    keptMode = id;
    setMode(id);
    setSwitching(TIMER_MODES.find((m) => m.id === id)!.switches);
    reset();
  };

  const phase = phaseOf(clock.remaining, clock.started, switching);
  const label = clock.started && !running && !over ? 'Paused' : PHASE_TEXT[phase];
  const used = Math.min(1, Math.max(0, 1 - clock.remaining / MATCH_MS));
  const at = (ms: number) => `${(1 - ms / MATCH_MS) * 100}%`;

  return (
    <>
      <header className="page-head">
        <div>
          <h1 className="large-title">Practice Timer</h1>
          <p className="muted">A 60-second match clock with sound cues.</p>
        </div>
      </header>
      <div className="segmented timer-modes" role="radiogroup" aria-label="Match type">
        <SegmentIndicator />
        {TIMER_MODES.map((m) => (
          <button
            key={m.id}
            role="radio"
            aria-checked={mode === m.id}
            className={mode === m.id ? 'segment on' : 'segment'}
            disabled={running}
            onClick={() => pick(m.id)}
          >
            {m.name}
          </button>
        ))}
      </div>
      <section
        // Prefixed: a bare "switch" would also pick up the toggle switch's style.
        className={big ? `timer big phase-${phase}` : `timer phase-${phase}`}
        ref={stage}
        aria-label="Match clock"
      >
        <span className="timer-phase" role="status">
          {label}
        </span>
        <span className="timer-clock" role="timer" aria-label="Time remaining">
          {clock.started ? clockText(clock.remaining) : clockText(MATCH_MS)}
        </span>
        <div className="timer-track" aria-hidden="true">
          {switching && (
            <i
              className="timer-window"
              style={{
                left: at(SWITCH_OPENS_MS),
                right: `${(SWITCH_CLOSES_MS / MATCH_MS) * 100}%`,
              }}
            />
          )}
          <span style={{ width: `${used * 100}%` }} />
        </div>
        <div className="timer-actions">
          <button className="btn primary timer-go" onClick={toggle}>
            <Icon name={running ? 'pause' : 'play'} size={16} />
            {running ? 'Pause' : over ? 'Run again' : clock.started ? 'Resume' : 'Start'}
          </button>
          <button className="btn" onClick={reset} disabled={!clock.started}>
            <Icon name="refresh" size={14} /> Reset
          </button>
          <button className="btn" aria-pressed={big} onClick={() => setBig((b) => !b)}>
            <Icon name="fit" size={14} /> {big ? 'Exit full screen' : 'Full screen'}
          </button>
        </div>
      </section>
      <div className="timer-options">
        <label>
          <input
            type="checkbox"
            checked={sound}
            onChange={(e) => setSound((keptSound = e.target.checked))}
          />{' '}
          Sound
        </label>
        {mode !== 'auto' && (
          <label>
            <input
              type="checkbox"
              checked={switching}
              disabled={running}
              onChange={(e) => setSwitching(e.target.checked)}
            />{' '}
            Driver switch cue (0:35 to 0:25)
          </label>
        )}
        <span className="muted small">
          <kbd>Space</kbd> start or pause · <kbd>R</kbd> reset
        </span>
      </div>
      <div className="timer-samples" role="group" aria-label="Hear a sound">
        <span className="small">Hear a sound:</span>
        {SAMPLES.map((s) => (
          <button
            key={s.cue}
            className="btn"
            disabled={running}
            onClick={() => {
              wake();
              silence();
              play(s.cue);
            }}
          >
            <Icon name="play" size={12} /> {s.name}
          </button>
        ))}
      </div>
      <p className="muted small">
        The start call and end buzzer are recreations of the VEX field sounds, not the official
        recordings.
      </p>
    </>
  );
}
