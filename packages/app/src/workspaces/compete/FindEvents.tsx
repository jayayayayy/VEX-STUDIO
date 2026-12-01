import { useMemo, useState } from 'react';
import { eventDates, type Event } from '@viq/vex-events';
import { Icon } from '../../shell/Icon';
import { events, useLoad, useSeason } from './data';
import { EventRow, ExportCsv, Status } from './ui';
import { SegmentIndicator } from '../../shell/SegmentIndicator';

type When = 'week' | 'month' | 'past' | 'season';

/** Event levels the API uses for VIQRC (checked 2026-11-11). */
const LEVELS = ['World', 'National', 'Signature', 'State', 'Regional', 'Other'] as const;

const day = (d: Date) => d.toISOString().slice(0, 10);

function rangeFor(when: When, now = new Date()): { start?: string; end?: string } {
  const plus = (n: number) => day(new Date(now.getTime() + n * 86_400_000));
  if (when === 'week') return { start: day(now), end: plus(7) };
  if (when === 'month') return { start: day(now), end: plus(30) };
  if (when === 'past') return { start: plus(-30), end: day(now) };
  return {};
}

/** Browse VIQRC events by date, level, region and name. */
export function FindEvents() {
  const { season } = useSeason();
  const [when, setWhen] = useState<When>('week');
  const [level, setLevel] = useState('');
  const [region, setRegion] = useState('');
  const [regionDraft, setRegionDraft] = useState('');
  const [name, setName] = useState('');
  const range = rangeFor(when);
  const key = season === null ? null : `find:${season}:${when}:${range.start}:${level}:${region}`;
  const res = useLoad(key, () => events.findEvents(season!, { ...range, level, region }));

  const needle = name.trim().toLowerCase();
  const shown = useMemo(() => {
    const list = (res.data ?? []).filter(
      (e) =>
        !needle ||
        e.name.toLowerCase().includes(needle) ||
        e.sku.toLowerCase().includes(needle) ||
        (e.location?.city ?? '').toLowerCase().includes(needle),
    );
    return list.sort((a, b) =>
      when === 'past'
        ? (b.start ?? '').localeCompare(a.start ?? '')
        : (a.start ?? '').localeCompare(b.start ?? ''),
    );
  }, [res.data, needle, when]);

  // Group by start date so a weekend reads as a list of days.
  const groups = useMemo(() => {
    const map = new Map<string, Event[]>();
    for (const e of shown) {
      const k = eventDates({ start: e.start, end: e.start });
      map.set(k, [...(map.get(k) ?? []), e]);
    }
    return [...map.entries()];
  }, [shown]);

  return (
    <>
      <header className="page-head">
        <div>
          <h1 className="large-title">Find Events</h1>
          <p className="muted">VEX IQ Robotics Competition events this season.</p>
        </div>
      </header>
      <div className="filters" role="search">
        <div className="segmented" role="tablist" aria-label="When">
          <SegmentIndicator />
          {(
            [
              ['week', 'Next 7 days'],
              ['month', 'Next 30 days'],
              ['past', 'Last 30 days'],
              ['season', 'Whole season'],
            ] as [When, string][]
          ).map(([id, label]) => (
            <button
              key={id}
              role="tab"
              aria-selected={when === id}
              className={when === id ? 'segment on' : 'segment'}
              onClick={() => setWhen(id)}
            >
              {label}
            </button>
          ))}
        </div>
        <select aria-label="Level" value={level} onChange={(e) => setLevel(e.target.value)}>
          <option value="">All levels</option>
          {LEVELS.map((l) => (
            <option key={l} value={l}>
              {l === 'Other' ? 'Local' : l}
            </option>
          ))}
        </select>
        <form
          className="filter-field"
          onSubmit={(e) => {
            e.preventDefault();
            setRegion(regionDraft.trim());
          }}
        >
          <Icon name="place" size={14} />
          <input
            type="search"
            aria-label="Region"
            placeholder="State or region, e.g. Ohio"
            value={regionDraft}
            onChange={(e) => {
              setRegionDraft(e.target.value);
              if (!e.target.value) setRegion('');
            }}
            onBlur={() => setRegion(regionDraft.trim())}
          />
        </form>
        <div className="filter-field">
          <Icon name="search" size={14} />
          <input
            type="search"
            aria-label="Filter by name"
            placeholder="Name, code or city"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </div>
      </div>
      <Status res={res}>
        {() =>
          shown.length === 0 ? (
            <p className="muted compete-empty">
              No events match. Try a wider date range{region ? ' or another region' : ''}.
            </p>
          ) : (
            <>
              <div className="table-head">
                <span className="muted">
                  {shown.length} {shown.length === 1 ? 'event' : 'events'}
                </span>
                <span className="spacer" />
                <ExportCsv
                  name={`VIQRC events ${when}`}
                  rows={() => [
                    ['Code', 'Name', 'Start', 'End', 'Level', 'City', 'Region', 'Country'],
                    ...shown.map((e) => [
                      e.sku,
                      e.name,
                      e.start?.slice(0, 10),
                      e.end?.slice(0, 10),
                      e.level,
                      e.location?.city,
                      e.location?.region,
                      e.location?.country,
                    ]),
                  ]}
                />
              </div>
              {groups.map(([date, list]) => (
                <section key={date} className="match-group">
                  <h2 className="group-heading">{date}</h2>
                  <ul className="event-list">
                    {list.map((e) => (
                      <EventRow
                        key={e.id}
                        event={e}
                        extra={
                          e.level && e.level !== 'Other' ? (
                            <span className="badge accent">{e.level}</span>
                          ) : undefined
                        }
                      />
                    ))}
                  </ul>
                </section>
              ))}
            </>
          )
        }
      </Status>
    </>
  );
}
