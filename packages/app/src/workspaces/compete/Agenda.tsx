import { useEffect, useMemo, useState } from 'react';
import {
  eventPageUrl,
  isPlayed,
  sortMatches,
  teamworkOf,
  type Match,
  type Team,
} from '@viq/vex-events';
import { openDocs } from '../../state/actions';
import { loadAgendas, parseAgenda, saveAgenda, useAgendas, MAX_AGENDA_CHARS } from './agendaNotes';
import { TeamLink, fmt, timeOf } from './ui';
import { Zh } from './Zh';

const MINUTE = 60_000;

/** The current time, refreshed every half minute so "in 12 min" stays right. */
function useNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), MINUTE / 2);
    return () => clearInterval(t);
  }, []);
  return now;
}

const when = (m: Match): number | null => {
  const t = Date.parse(m.started ?? m.scheduled ?? '');
  return Number.isNaN(t) ? null : t;
};

/** "in 25 min", "in 2 h 10 min", "5 min ago". */
function relative(ms: number): string {
  const min = Math.round(Math.abs(ms) / MINUTE);
  const text =
    min < 1
      ? 'now'
      : min < 60
        ? `${min} min`
        : `${Math.floor(min / 60)} h${min % 60 ? ` ${min % 60} min` : ''}`;
  if (min < 1) return 'now';
  return ms >= 0 ? `in ${text}` : `${text} ago`;
}

const dayOf = (m: Match): string => {
  const t = when(m);
  return t === null
    ? 'Time not set'
    : new Date(t).toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'short' });
};

/**
 * A team's day at an event, in order: when each match is, which field, who the partner is, and
 * what is next. Times are in the viewer's own time zone.
 */
export function Agenda({
  eventSku,
  matches,
  teams,
  mine,
  predict,
}: {
  eventSku: string;
  matches: Match[];
  teams: Team[];
  mine: string[];
  predict?: (m: Match) => number | null;
}) {
  const inEvent = useMemo(() => new Set(teams.map((t) => t.number)), [teams]);
  const first = mine.find((n) => inEvent.has(n)) ?? '';
  const [chosen, setChosen] = useState<string | null>(null);
  const number = chosen ?? first;
  const now = useNow();

  const list = useMemo(
    () =>
      number
        ? sortMatches(matches).filter((m) => teamworkOf(m).teams.some((t) => t.name === number))
        : [],
    [matches, number],
  );
  const team = teams.find((t) => t.number === number);
  const next = list.find((m) => !isPlayed(m) && (when(m) ?? Infinity) >= now - 5 * MINUTE);
  const played = list.filter(isPlayed);
  const myAverage =
    played.length > 0
      ? played.reduce((n, m) => n + (teamworkOf(m).score ?? 0), 0) / played.length
      : null;

  const ordered = [...teams].sort(
    (a, b) =>
      Number(mine.includes(b.number)) - Number(mine.includes(a.number)) ||
      a.number.localeCompare(b.number, undefined, { numeric: true }),
  );
  const days = new Map<string, Match[]>();
  for (const m of list) days.set(dayOf(m), [...(days.get(dayOf(m)) ?? []), m]);

  return (
    <section className="agenda" aria-label="Agenda">
      <EventSchedule sku={eventSku} matches={matches} />
      <h3 className="group-heading">Team schedule</h3>
      <div className="agenda-pick">
        <label>
          <span className="muted small">Team</span>
          <select value={number} onChange={(e) => setChosen(e.target.value)}>
            <option value="">Choose a team…</option>
            {ordered.map((t) => (
              <option key={t.id} value={t.number}>
                {mine.includes(t.number) ? '★ ' : ''}
                {t.number}
                {t.team_name ? ` ${t.team_name}` : ''}
              </option>
            ))}
          </select>
        </label>
        <p className="muted small">
          Times are in your time zone. The schedule can change during the event.
        </p>
      </div>

      {!number ? (
        <p className="muted compete-empty">
          Choose a team to see its day. Teams you pin with the star on their page come first.
        </p>
      ) : list.length === 0 ? (
        <p className="muted compete-empty">
          {team?.number ?? number} has no matches scheduled at this event yet.
        </p>
      ) : (
        <>
          <div className="agenda-summary">
            {next ? (
              <div className="agenda-next" role="status">
                <span className="eyebrow">Next match</span>
                <strong>
                  {next.name}
                  {next.field ? ` · ${next.field}` : ''}
                </strong>
                <span>
                  {timeOf(next.scheduled)}
                  {when(next) !== null && ` · ${relative((when(next) as number) - now)}`}
                </span>
                <span className="muted small">
                  with{' '}
                  {teamworkOf(next)
                    .teams.filter((t) => t.name !== number)
                    .map((t) => t.name)
                    .join(' + ') || 'a team to be named'}
                </span>
              </div>
            ) : (
              <div className="agenda-next done" role="status">
                <span className="eyebrow">Next match</span>
                <strong>None scheduled</strong>
                <span className="muted small">Every listed match has been played.</span>
              </div>
            )}
            <dl className="agenda-stats">
              <div>
                <dt>Played</dt>
                <dd>
                  {played.length}
                  <span className="muted"> of {list.length}</span>
                </dd>
              </div>
              <div>
                <dt>Average so far</dt>
                <dd>{fmt(myAverage, 1)}</dd>
              </div>
            </dl>
          </div>

          {[...days.entries()].map(([day, ms]) => (
            <div key={day} className="agenda-day">
              <h3 className="group-heading">{day}</h3>
              <ol className="agenda-list">
                {ms.map((m) => {
                  const tw = teamworkOf(m);
                  const done = isPlayed(m);
                  const t = when(m);
                  const expected = !done && predict ? predict(m) : null;
                  const partners = tw.teams.filter((x) => x.name !== number);
                  return (
                    <li
                      key={m.id}
                      className={`agenda-item${done ? ' done' : ''}${m === next ? ' next' : ''}`}
                    >
                      <span className="agenda-time">{timeOf(m.scheduled ?? m.started) || '—'}</span>
                      <span className="agenda-what">
                        <strong>{m.name}</strong>
                        <span className="muted small">{m.field ?? ''}</span>
                      </span>
                      <span className="agenda-with">
                        {partners.length === 0 ? (
                          <span className="muted">Partner to be named</span>
                        ) : (
                          partners.map((p) => (
                            <span key={p.id}>
                              <TeamLink team={{ name: p.name }} />
                              {teams.find((x) => x.number === p.name)?.team_name && (
                                <span className="muted small">
                                  {' '}
                                  <Zh text={teams.find((x) => x.number === p.name)?.team_name} />
                                </span>
                              )}
                            </span>
                          ))
                        )}
                      </span>
                      <span className="agenda-result">
                        {done ? (
                          <strong>{fmt(tw.score)}</strong>
                        ) : (
                          <span className="muted">
                            {expected == null ? '' : `≈ ${Math.round(expected)}`}
                            {t !== null && <span className="small"> {relative(t - now)}</span>}
                          </span>
                        )}
                      </span>
                    </li>
                  );
                })}
              </ol>
            </div>
          ))}
        </>
      )}
    </section>
  );
}

const roundLabel = (m: Match): string =>
  m.round === 1
    ? 'Practice'
    : m.round === 2
      ? 'Qualification'
      : m.name.replace(/[#\s\d]+$/, '').trim() || `Round ${m.round}`;

const clock = (t: number) =>
  new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

/**
 * The event's general schedule. The organizers' own agenda (arrival, inspection, lunch, awards)
 * is written on the event's VEX Events page and is not part of the data VEX Events shares with
 * apps, so it is a link. Below it is the match schedule worked out from the matches themselves:
 * for each day and round, when the first match is scheduled and when the last one is.
 */
function EventSchedule({ sku, matches }: { sku: string; matches: Match[] }) {
  const rows = useMemo(() => {
    const groups = new Map<
      string,
      { day: string; label: string; first: number; last: number; n: number }
    >();
    for (const m of matches) {
      const t = Date.parse(m.scheduled ?? m.started ?? '');
      if (Number.isNaN(t)) continue;
      const day = new Date(t).toLocaleDateString([], {
        weekday: 'long',
        day: 'numeric',
        month: 'short',
      });
      const label = roundLabel(m);
      const key = `${day}|${label}`;
      const g = groups.get(key) ?? { day, label, first: t, last: t, n: 0 };
      g.first = Math.min(g.first, t);
      g.last = Math.max(g.last, t);
      g.n += 1;
      groups.set(key, g);
    }
    return [...groups.values()].sort((a, b) => a.first - b.first);
  }, [matches]);
  const days = [...new Set(rows.map((r) => r.day))];
  return (
    <div className="event-schedule">
      <div className="event-schedule-head">
        <div>
          <h3 className="group-heading">Event agenda</h3>
          <p className="muted small">
            The organizers’ agenda (arrival, inspection, lunch, awards) is on the event’s VEX Events
            page. VEX Events does not share it with apps, so it opens there.
          </p>
        </div>
        <button className="btn" onClick={() => openDocs(eventPageUrl(sku))}>
          Open the agenda on VEX Events
        </button>
      </div>
      <PastedAgenda sku={sku} />
      {rows.length > 0 && (
        <>
          <h3 className="group-heading">Match schedule</h3>
          {days.map((day) => (
            <ol key={day} className="schedule-list" aria-label={day}>
              <li className="schedule-day">{day}</li>
              {rows
                .filter((r) => r.day === day)
                .map((r) => (
                  <li key={r.label}>
                    <span className="agenda-time">
                      {clock(r.first)}
                      {r.last > r.first ? ` – ${clock(r.last)}` : ''}
                    </span>
                    <span>
                      {r.label} matches
                      <span className="muted small"> · {r.n} scheduled</span>
                    </span>
                  </li>
                ))}
            </ol>
          ))}
          <p className="muted small">
            Worked out from the match schedule, in your time zone. Breaks, ceremonies and anything
            else the organizers plan are only on their agenda.
          </p>
        </>
      )}
    </div>
  );
}

/**
 * The organizers' agenda, pasted from the VEX Events page. It stays on this device. Copy the
 * Agenda box from the event page, paste it here, and it is shown with the times in a column.
 */
function PastedAgenda({ sku }: { sku: string }) {
  const saved = useAgendas((s) => s.agendas[sku]);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  useEffect(() => {
    void loadAgendas();
  }, []);
  const lines = useMemo(() => (saved ? parseAgenda(saved.text) : []), [saved]);

  if (editing || !saved) {
    return (
      <div className="agenda-paste">
        {!editing ? (
          <button
            className="link-btn"
            onClick={() => {
              setDraft('');
              setEditing(true);
            }}
          >
            Paste the agenda here to keep it with this event
          </button>
        ) : (
          <>
            <label>
              <span className="muted small">
                Copy the Agenda from the event page and paste it (kept on this device only)
              </span>
              <textarea
                value={draft}
                maxLength={MAX_AGENDA_CHARS}
                rows={8}
                spellCheck={false}
                onChange={(e) => setDraft(e.target.value)}
              />
            </label>
            <div className="row-actions">
              <button
                className="btn primary"
                disabled={!draft.trim()}
                onClick={() => {
                  saveAgenda(sku, draft);
                  setEditing(false);
                }}
              >
                Save agenda
              </button>
              <button className="btn" onClick={() => setEditing(false)}>
                Cancel
              </button>
            </div>
          </>
        )}
      </div>
    );
  }
  return (
    <div className="agenda-saved">
      <ul className="agenda-lines" aria-label="Event agenda">
        {lines.map((l, i) => (
          <li key={i} className={l.time ? undefined : 'heading'}>
            {l.time && <span className="agenda-time">{l.time}</span>}
            <span>{l.text}</span>
          </li>
        ))}
      </ul>
      <div className="row-actions">
        <button
          className="link-btn"
          onClick={() => {
            setDraft(saved.text);
            setEditing(true);
          }}
        >
          Edit
        </button>
        <button className="link-btn" onClick={() => saveAgenda(sku, '')}>
          Remove
        </button>
        <span className="muted small">
          Pasted by you on {new Date(saved.updatedAt).toLocaleDateString()}. Check the event page
          for changes.
        </span>
      </div>
    </div>
  );
}
