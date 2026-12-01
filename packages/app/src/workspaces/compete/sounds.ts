/**
 * The practice timer's sounds, made here rather than recorded. The start and
 * end cues recreate what a VEX IQ field plays, a bugle "charge" call and a
 * buzzer, matched by their notes, timing and main frequencies. They are not the
 * official files. The other cues are our own.
 */
import type { Cue } from './timer';

/** [frequency in Hz, strength] */
type Partial = readonly [number, number];

interface Note {
  /** Seconds from the start of the cue. */
  at: number;
  length: number;
  partials: readonly Partial[];
  level?: number;
  /** Seconds to reach full strength, and to fade at the end. */
  attack?: number;
  release?: number;
  /** Seconds for a struck sound to die away to about a third. */
  decay?: number;
}

const harmonics = (hz: number, strengths: readonly number[]): Partial[] =>
  strengths.map((s, i) => [hz * (i + 1), s]);

/** A brass note: each pitch of the call has its own balance of harmonics. */
const BRASS = {
  C4: harmonics(261.63, [0.3, 0.45, 0.3, 0.55, 0.3, 0.3, 0.1, 0.2]),
  F4: harmonics(349.23, [0.36, 0.68, 0.45, 0.28, 0.14, 0.12, 0.2]),
  A4: harmonics(440, [0.5, 0.55, 0.5, 0.3, 0.18, 0.1]),
  C5: harmonics(523.25, [0.28, 0.8, 0.26, 0.2, 0.22, 0.26]),
  E5: harmonics(659.25, [0.5, 0.7, 0.35, 0.22, 0.12]),
};

const call = (at: number, length: number, partials: Partial[], level = 1): Note => ({
  at,
  length,
  partials,
  level,
  attack: 0.014,
  release: 0.03,
});

/** A struck bell: partials that are not whole multiples, dying away. */
const bell = (at: number, hz: number, length: number): Note => ({
  at,
  length,
  partials: [
    [hz, 1],
    [hz * 2, 0.45],
    [hz * 2.76, 0.35],
    [hz * 5.4, 0.15],
  ],
  attack: 0.003,
  release: 0.05,
  decay: length / 3,
});

const pip = (hz: number, length: number): Note => ({
  at: 0,
  length,
  partials: harmonics(hz, [1, 0.25, 0.1]),
  attack: 0.006,
  release: 0.04,
});

/** The buzzer: a rough low tone with most of its bite around 2.5 kHz. */
const BUZZER: Partial[] = [
  [117, 0.12],
  [235, 0.36],
  [352, 0.2],
  [469, 0.06],
  [587, 0.15],
  [1292, 0.16],
  [1527, 0.17],
  [1880, 0.19],
  [2233, 0.15],
  [2468, 0.66],
  [2585, 0.46],
  [2703, 0.12],
];

const CUES: Record<Cue, { loudness: number; notes: Note[] }> = {
  count: { loudness: 0.4, notes: [pip(660, 0.14)] },
  start: {
    loudness: 0.85,
    notes: [
      call(0, 0.09, BRASS.C4, 0.7),
      call(0.096, 0.108, BRASS.F4, 0.85),
      call(0.208, 0.108, BRASS.A4, 0.85),
      call(0.32, 0.215, BRASS.C5, 0.95),
      call(0.544, 0.122, BRASS.A4, 0.9),
      call(0.672, 0.75, BRASS.C5),
    ],
  },
  switch: {
    loudness: 0.75,
    notes: [bell(0, 988, 0.5), bell(0.22, 988, 0.5), bell(0.44, 988, 0.8)],
  },
  'switch-end': { loudness: 0.65, notes: [bell(0, 740, 0.9)] },
  warning: {
    loudness: 0.65,
    notes: [call(0, 0.16, BRASS.E5), call(0.22, 0.28, BRASS.E5)],
  },
  tick: { loudness: 0.4, notes: [pip(988, 0.09)] },
  end: {
    loudness: 0.85,
    notes: [{ at: 0, length: 1.5, partials: BUZZER, attack: 0.008, release: 0.07 }],
  },
};

/** The cue as mono samples between -1 and 1. */
export function renderCue(cue: Cue, rate: number): Float32Array<ArrayBuffer> {
  const { notes, loudness } = CUES[cue];
  const length = Math.max(...notes.map((n) => n.at + n.length));
  const out = new Float32Array(Math.ceil(length * rate));
  for (const note of notes) {
    const from = Math.round(note.at * rate);
    const count = Math.min(out.length - from, Math.floor(note.length * rate));
    const { attack = 0.01, release = 0.03, decay, level = 1 } = note;
    note.partials.forEach(([hz, strength], k) => {
      if (hz >= rate / 2) return;
      const step = (2 * Math.PI * hz) / rate;
      // Spread the starting points so the partials do not all peak together.
      const phase = k * k * 2.4;
      // Higher partials speak a little later, as on a horn.
      const rise = attack * (1 + k * 0.18);
      for (let i = 0; i < count; i++) {
        const t = i / rate;
        const left = (count - 1 - i) / rate;
        const shape =
          Math.min(1, t / rise) *
          Math.min(1, left / release) *
          (decay ? Math.exp((-t / decay) * (1 + k * 0.35)) : 1);
        out[from + i]! += level * strength * shape * Math.sin(step * i + phase);
      }
    });
  }
  let peak = 0;
  for (const v of out) peak = Math.max(peak, Math.abs(v));
  if (peak > 0) for (let i = 0; i < out.length; i++) out[i]! *= loudness / peak;
  return out;
}

const made = new WeakMap<BaseAudioContext, Map<Cue, AudioBuffer>>();

function bufferFor(audio: BaseAudioContext, cue: Cue): AudioBuffer {
  let mine = made.get(audio);
  if (!mine) made.set(audio, (mine = new Map()));
  let buffer = mine.get(cue);
  if (!buffer) {
    const samples = renderCue(cue, audio.sampleRate);
    buffer = audio.createBuffer(1, samples.length, audio.sampleRate);
    buffer.copyToChannel(samples, 0);
    mine.set(cue, buffer);
  }
  return buffer;
}

/** Makes every sound ahead of time, so none is late in a match. */
export function prepareCues(audio: BaseAudioContext) {
  for (const cue of Object.keys(CUES) as Cue[]) bufferFor(audio, cue);
}

export function playCue(audio: BaseAudioContext, cue: Cue): AudioBufferSourceNode {
  const source = audio.createBufferSource();
  source.buffer = bufferFor(audio, cue);
  source.connect(audio.destination);
  source.start();
  return source;
}
