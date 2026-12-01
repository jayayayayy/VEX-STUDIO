import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import {
  isPlayed,
  eventDates,
  placeOf,
  teamworkOf,
  toCsv,
  qualificationsOf,
  type Award,
  type Event,
  type IdRef,
  type Match,
} from '@viq/vex-events';
import { Icon } from '../../shell/Icon';
import { getPlatform, navigate, safely, toast } from '../../state/actions';
import { CSV_FILE_TYPE } from '@viq/platform';
import { useApp } from '../../state/store';
import { Zh } from './Zh';
import {
  events,
  go,
  openEvent,
  openTeam,
  setSeason,
  useLoad,
  useSeason,
  type Loaded,
} from './data';
import { SegmentIndicator } from '../../shell/SegmentIndicator';

// ── Small building blocks ───────────────────────────────────────────────────

/** A team's avatar: its name's initials on a colour that is stable for its number. */
export function TeamAvatar({
  number,
  name,
  size,
}: {
  number: string;
  name?: string | null;
  /** CSS length; defaults to the team page size. */
  size?: string;
}) {
  return (
    <span
      className="team-avatar"
      aria-hidden="true"
      style={{
        ['--hue' as string]: hueOf(number),
        ...(size ? { ['--size' as string]: size } : {}),
      }}
    >
      {initialsOf(number, name)}
    </span>
  );
}

/** "Night Owls" → "NO", "Gearheads" → "GE"; without a name, the team letter or number. */
export function initialsOf(number: string, name?: string | null): string {
  const words = (name ?? '')
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
    .map((w) => Array.from(w));
  if (words.length >= 2) return (words[0]![0]! + words[1]![0]!).toUpperCase();
  if (words.length === 1) return words[0]!.slice(0, 2).join('').toUpperCase();
  return number.replace(/^\d+/, '') || number.slice(-2);
}

/** A stable hue for a team, from its number, spread so neighbours differ. */
export function hueOf(number: string): number {
  let h = 0;
  for (const c of number) h = (h * 31 + c.charCodeAt(0)) % 997;
  return Math.round((h * 137.508) % 360);
}

/** Team number → team name for the event on screen, so tables can show both. */
export const TeamNames = createContext<ReadonlyMap<string, string>>(new Map());

export function TeamLink({
  team,
  named = false,
}: {
  team: IdRef | { name: string };
  /** Also show the team's name (from the surrounding TeamNames) under the number. */
  named?: boolean;
}) {
  const mine = useApp((s) => s.settings.myTeams.includes(team.name));
  const teamName = useContext(TeamNames).get(team.name);
  const link = (
    <button className={mine ? 'team-link mine' : 'team-link'} onClick={() => openTeam(team.name)}>
      {team.name}
    </button>
  );
  if (!named || !teamName) return link;
  return (
    <span className="team-cell">
      {link}
      <span className="team-cell-name" title={teamName}>
        <Zh text={teamName} />
      </span>
    </span>
  );
}

/** A school or club name that opens the page listing its teams. */
export function OrgLink({ name }: { name: string | null | undefined }) {
  if (!name) return null;
  return (
    <button
      className="link-btn org-link"
      onClick={() => go({ view: 'org', name })}
      title="Teams from this organization"
    >
      <Zh text={name} />
    </button>
  );
}

export function Status<T>({
  res,
  children,
  empty,
}: {
  res: Loaded<T>;
  children: (data: T) => ReactNode;
  empty?: string;
}) {
  if (res.error && res.data === undefined) {
    return (
      <div className="compete-note" role="alert">
        <p>{res.error}</p>
        <div className="row-actions">
          {res.keyProblem ? (
            <button className="btn" onClick={() => navigate('tools')}>
              <Icon name="key" size={14} /> Open Settings
            </button>
          ) : (
            <button className="btn" onClick={res.reload}>
              <Icon name="refresh" size={14} /> Try Again
            </button>
          )}
        </div>
      </div>
    );
  }
  if (res.loading || res.data === undefined) {
    return <div className="compete-loading" aria-busy="true" aria-label="Loading" />;
  }
  if (empty && Array.isArray(res.data) && res.data.length === 0) {
    return <p className="muted compete-empty">{empty}</p>;
  }
  return (
    <>
      {res.error && (
        <p className="compete-note" role="status">
          Could not update, so this is the last data received. {res.error}
        </p>
      )}
      {children(res.data)}
    </>
  );
}

export function Tabs<T extends string>({
  tabs,
  value,
  onChange,
  label,
}: {
  tabs: [T, string][];
  value: T;
  onChange: (t: T) => void;
  label: string;
}) {
  return (
    <div className="segmented compete-tabs" role="tablist" aria-label={label}>
      <SegmentIndicator />
      {tabs.map(([id, text]) => (
        <button
          key={id}
          role="tab"
          aria-selected={value === id}
          className={value === id ? 'segment on' : 'segment'}
          onClick={() => onChange(id)}
        >
          {text}
        </button>
      ))}
    </div>
  );
}

export function SeasonPicker() {
  const { season, seasons } = useSeason();
  if (!seasons.data?.length) return null;
  return (
    <select
      className="season-picker"
      aria-label="Season"
      value={season ?? ''}
      onChange={(e) => setSeason(Number(e.target.value))}
    >
      {seasons.data.map((s) => (
        <option key={s.id} value={s.id}>
          {s.years_start && s.years_end
            ? `${s.years_start}–${String(s.years_end).slice(2)} · ${s.name.split(':').pop()?.trim()}`
            : s.name}
        </option>
      ))}
    </select>
  );
}

export const fmt = (n: number | null | undefined, digits = 0) =>
  n == null ? '—' : n.toLocaleString(undefined, { maximumFractionDigits: digits });

export function EventRow({ event: e, extra }: { event: Event; extra?: ReactNode }) {
  return (
    <li>
      <button className="event-row" onClick={() => openEvent(e.id)}>
        <span className="event-date">
          {/* A range breaks after the dash, so long ranges never run into the name. */}
          {eventDates(e)
            .split(/(?<=–)\s/)
            .map((part, i) => (
              <span key={i}>{part}</span>
            ))}
        </span>
        <span className="event-main">
          <span className="event-name">
            <Zh text={e.name} />
          </span>
          <span className="muted small">{placeOf(e.location)}</span>
        </span>
        {extra && <span className="event-extra">{extra}</span>}
      </button>
    </li>
  );
}

/** "10:32 AM" in the viewer's time zone, or "" if unknown. */
export function timeOf(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? ''
    : d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

export function MatchTable({
  matches,
  focus,
  predict,
}: {
  matches: Match[];
  focus?: number;
  /** Expected score for matches not played yet. */
  predict?: (m: Match) => number | null;
}) {
  const showExpected = predict && matches.some((m) => !isPlayed(m));
  return (
    <div className="table-wrap">
      <table className="data-table">
        <thead>
          <tr>
            <th scope="col">Match</th>
            <th scope="col">{focus ? 'Partner' : 'Teams'}</th>
            <th scope="col" className="num">
              Score
            </th>
            {showExpected && (
              <th
                scope="col"
                className="num"
                title="Predicted from each team's contribution so far"
              >
                Expected
              </th>
            )}
            <th scope="col">Field</th>
            <th scope="col">Time</th>
          </tr>
        </thead>
        <tbody>
          {matches.map((m) => {
            const tw = teamworkOf(m);
            const shown = focus ? tw.teams.filter((t) => t.id !== focus) : tw.teams;
            const played = isPlayed(m);
            const expected = !played && predict ? predict(m) : null;
            return (
              <tr key={m.id} className={played ? undefined : 'upcoming'}>
                <td>{m.name}</td>
                <td>
                  {shown.length === 0 ? (
                    <span className="muted">—</span>
                  ) : (
                    shown.map((t, i) => (
                      <span key={t.id}>
                        {i > 0 && ' + '}
                        <TeamLink team={t} />
                      </span>
                    ))
                  )}
                </td>
                <td className="num strong">{played ? fmt(tw.score) : '—'}</td>
                {showExpected && (
                  <td className="num expected">
                    {expected == null ? '' : `≈ ${Math.round(expected)}`}
                  </td>
                )}
                <td className="muted">{m.field ?? ''}</td>
                <td className="muted">{timeOf(m.started ?? m.scheduled)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** Saves rows as a CSV file the user can open in a spreadsheet app. */
export function ExportCsv({
  name,
  rows,
  label = 'Export CSV',
}: {
  name: string;
  rows: () => (string | number | null | undefined)[][];
  label?: string;
}) {
  return (
    <button
      className="btn small"
      onClick={safely(async () => {
        const file = `${name
          .replace(/[^\w.-]+/g, '-')
          .replace(/-+/g, '-')
          .slice(0, 80)}.csv`;
        if (await getPlatform().exportFile(file, toCsv(rows()), CSV_FILE_TYPE))
          toast(`Saved ${file}.`);
      })}
    >
      <Icon name="download" size={14} /> {label}
    </button>
  );
}

/** Five stars; clickable when `onChange` is given (click the current value again to clear). */
export function Stars({
  value,
  onChange,
  label,
}: {
  value: number;
  onChange?: (v: number) => void;
  label: string;
}) {
  if (!onChange) {
    return (
      <span
        className="stars"
        role="img"
        aria-label={`${label}: ${value ? `${value.toFixed(1)} of 5` : 'not rated'}`}
      >
        {[1, 2, 3, 4, 5].map((n) => (
          <Icon key={n} name="star" size={12} filled={n <= Math.round(value)} />
        ))}
      </span>
    );
  }
  return (
    <span className="stars input" role="radiogroup" aria-label={label}>
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          role="radio"
          aria-checked={value === n}
          aria-label={`${n} of 5`}
          className={n <= value ? 'on' : undefined}
          onClick={() => onChange(value === n ? 0 : n)}
        >
          <Icon name="star" size={16} filled={n <= value} />
        </button>
      ))}
    </span>
  );
}

export function AwardList({ awards, showEvent = false }: { awards: Award[]; showEvent?: boolean }) {
  if (awards.length === 0) return <p className="muted compete-empty">No awards yet.</p>;
  return (
    <ul className="award-list">
      {[...awards]
        .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
        .map((a) => (
          <li key={a.id} className="award">
            <span className="award-icon" aria-hidden="true">
              <Icon name="trophy" size={16} />
            </span>
            <span className="award-text">
              <span className="award-title">{a.title.replace(/\s*\(IQ\)$/, '')}</span>
              <Qualifies award={a} />
              {showEvent && a.event ? (
                <button className="link-btn small" onClick={() => openEvent(a.event!.id)}>
                  <Zh text={a.event.name} />
                </button>
              ) : (
                <span className="award-winners">
                  {(a.teamWinners ?? []).flatMap((w) => (w.team ? [w.team] : [])).length === 0 ? (
                    <span className="muted small">Not given yet</span>
                  ) : (
                    (a.teamWinners ?? []).map((w, i) =>
                      w.team ? (
                        <span key={`${w.team.id}-${i}`}>
                          {i > 0 && ', '}
                          <TeamLink team={w.team} />
                        </span>
                      ) : null,
                    )
                  )}
                </span>
              )}
            </span>
          </li>
        ))}
    </ul>
  );
}

/** What an award qualifies its winners for, as chips. Nothing if VEX Events lists nothing. */
export function Qualifies({ award }: { award: Award }) {
  const { levels, events: codes } = qualificationsOf(award);
  if (levels.length === 0 && codes.length === 0) return null;
  return (
    <span className="qual-row">
      <span className="qual-label">Qualifies for</span>
      {levels.map((l) => (
        <span key={l} className="qual-chip">
          <Icon name="flag" size={11} />
          <span className="qual-text">{l}</span>
        </span>
      ))}
      {codes.map((c) => (
        <QualEvent key={c} code={c} />
      ))}
    </span>
  );
}

/** Drops the program prefix many event names repeat ("VEX IQ Robotics Competition | …"). */
function shortEventName(name: string): string {
  return name.replace(/^VEX IQ (Robotics )?Competition\s*[|:–-]\s*/i, '') || name;
}

/** A qualifying event, by code: shows its name once looked up, and opens it. */
export function QualEvent({ code }: { code: string }) {
  const res = useLoad(`event-sku:${code}`, () => events.findEvent(code));
  const ev = res.data;
  return (
    <button
      className="qual-chip link"
      title={ev ? `${ev.name} (${code})` : code}
      disabled={!ev}
      onClick={() => ev && openEvent(ev.id)}
    >
      <Icon name="flag" size={11} />
      <span className="qual-text">{ev ? shortEventName(ev.name) : code}</span>
    </button>
  );
}

export type SortDir = 'asc' | 'desc';

/**
 * Sorting for a table: click a column header to sort by it, click again to
 * reverse. `get` returns the value of a column for a row.
 */
export function useSort<R, K extends string>(
  rows: readonly R[],
  get: (row: R, key: K) => number | string | null | undefined,
  initial: { key: K; dir: SortDir },
) {
  const [sort, setSort] = useState(initial);
  const sorted = useMemo(() => {
    const out = [...rows];
    out.sort((a, b) => {
      const x = get(a, sort.key);
      const y = get(b, sort.key);
      // Empty values always go last.
      if (x == null || x === '') return y == null || y === '' ? 0 : 1;
      if (y == null || y === '') return -1;
      const c =
        typeof x === 'number' && typeof y === 'number'
          ? x - y
          : String(x).localeCompare(String(y), undefined, { numeric: true });
      return sort.dir === 'asc' ? c : -c;
    });
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, sort]);
  const th = (
    key: K,
    label: string,
    opts: { num?: boolean; first?: SortDir; title?: string } = {},
  ) => {
    const on = sort.key === key;
    return (
      <th
        scope="col"
        className={opts.num ? 'num sortable' : 'sortable'}
        aria-sort={on ? (sort.dir === 'asc' ? 'ascending' : 'descending') : undefined}
        title={opts.title}
      >
        <button
          className="sort-btn"
          onClick={() =>
            setSort(
              on
                ? { key, dir: sort.dir === 'asc' ? 'desc' : 'asc' }
                : { key, dir: opts.first ?? (opts.num ? 'desc' : 'asc') },
            )
          }
        >
          {label}
          <span className="sort-arrow" aria-hidden="true">
            {on ? (sort.dir === 'asc' ? '▲' : '▼') : ''}
          </span>
        </button>
      </th>
    );
  };
  return { sorted, th };
}

/** A rank number, with a medal colour for the top three. */
export function RankCell({ rank }: { rank: number | null | undefined }) {
  if (rank == null) return <td className="num muted">—</td>;
  return (
    <td className="num">
      <span className={rank <= 3 ? `rank medal-${rank}` : 'rank'}>{rank}</span>
    </td>
  );
}

/** A labelled number in a tile. */
export function StatTile({
  label,
  value,
  sub,
}: {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
}) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{value}</dd>
      {sub != null && <dd className="muted small">{sub}</dd>}
    </div>
  );
}

/** Smoothly opens and closes its content; closed content is hidden from keyboards and readers. */
export function Collapse({ open, children }: { open: boolean; children: ReactNode }) {
  return (
    <div className={open ? 'collapse open' : 'collapse'} inert={!open}>
      <div className="collapse-inner">{children}</div>
    </div>
  );
}

/** A round "?" button; the explanation it controls is shown by the caller when `open`. */
export function HelpButton({
  open,
  onClick,
  label,
}: {
  open: boolean;
  onClick: () => void;
  label: string;
}) {
  return (
    <button
      className={open ? 'help-btn on' : 'help-btn'}
      aria-expanded={open}
      aria-label={label}
      title={label}
      onClick={onClick}
    >
      ?
    </button>
  );
}

/** Five stars filled to `value` (0–5), with the number alongside for screen readers. */
export function RatingStars({ value }: { value: number }) {
  const star = 'M12 2.5l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4 6.1 20.5l1.2-6.5L2.5 9.4l6.6-.9z';
  const row = (fill: string) => (
    <svg viewBox="0 0 120 24" aria-hidden="true">
      {[0, 1, 2, 3, 4].map((i) => (
        <path key={i} d={star} transform={`translate(${i * 24} 0)`} fill={fill} />
      ))}
    </svg>
  );
  return (
    <span className="rstars" role="img" aria-label={`${value.toFixed(1)} out of 5`}>
      <span className="rstars-back">{row('currentColor')}</span>
      <span className="rstars-front" style={{ width: `${Math.max(0, Math.min(5, value)) * 20}%` }}>
        {row('currentColor')}
      </span>
    </span>
  );
}
