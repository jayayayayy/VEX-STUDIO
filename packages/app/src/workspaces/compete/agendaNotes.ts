import * as v from 'valibot';
import { create } from 'zustand';
import { getPlatform, report } from '../../state/actions';

/**
 * An event's organizer agenda, pasted in by the person using the app and kept on this device
 * only (under its own key in the settings store). VEX Events shows the agenda on the event's web
 * page but does not share it through its data for apps, so this is how it gets into the app.
 */
export const AGENDA_KEY = 'agendas';
export const MAX_AGENDA_CHARS = 6000;
const MAX_AGENDAS = 100;

const Agenda = v.object({
  text: v.pipe(v.string(), v.maxLength(MAX_AGENDA_CHARS)),
  updatedAt: v.pipe(v.string(), v.maxLength(40)),
});
const Store = v.pipe(
  v.record(v.pipe(v.string(), v.regex(/^[A-Z]{2,4}-[A-Z0-9]+-\d{2}-\d+$/)), Agenda),
  v.check((r) => Object.keys(r).length <= MAX_AGENDAS),
);
export type SavedAgenda = v.InferOutput<typeof Agenda>;

export const useAgendas = create<{ agendas: Record<string, SavedAgenda>; loaded: boolean }>(() => ({
  agendas: {},
  loaded: false,
}));

export async function loadAgendas(): Promise<void> {
  if (useAgendas.getState().loaded) return;
  let agendas: Record<string, SavedAgenda> = {};
  try {
    const text = await getPlatform().settings.get(AGENDA_KEY);
    if (text) {
      const res = v.safeParse(Store, JSON.parse(text));
      if (res.success) agendas = res.output;
    }
  } catch {
    // keep empty
  }
  useAgendas.setState({ agendas, loaded: true });
}

/** Saves an event's agenda text; empty text removes it. */
export function saveAgenda(sku: string, text: string): void {
  const { agendas } = useAgendas.getState();
  const { [sku]: _old, ...rest } = agendas;
  const clean = text.replace(/\r\n?/g, '\n').trim().slice(0, MAX_AGENDA_CHARS);
  const next = clean
    ? { ...rest, [sku]: { text: clean, updatedAt: new Date().toISOString() } }
    : rest;
  useAgendas.setState({ agendas: next });
  getPlatform().settings.set(AGENDA_KEY, JSON.stringify(next)).catch(report);
}

export interface AgendaLine {
  /** "4:50 pm" or "09:10~09:20", when the line starts with a time. */
  time: string | null;
  text: string;
}

const TIME =
  /^\s*(\d{1,2}[:.]\d{2}\s*(?:[ap]\.?m\.?)?(?:\s*[~–—-]\s*\d{1,2}[:.]\d{2}\s*(?:[ap]\.?m\.?)?)?)\s*[:|\-–—]?\s*(.*)$/i;

/** Splits pasted text into lines, picking out a leading time so it can sit in its own column. */
export function parseAgenda(text: string): AgendaLine[] {
  return text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => {
      const m = TIME.exec(l);
      return m && m[2] ? { time: m[1]!.trim(), text: m[2].trim() } : { time: null, text: l };
    });
}
