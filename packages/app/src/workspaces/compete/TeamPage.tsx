import { useMemo, useState } from 'react';
import {
  isPlayed,
  eventDates,
  isUpcoming,
  placeOf,
  skillsStandings,
  sortMatches,
  teamworkOf,
  type Award,
  qualificationsOf,
  type Event,
  type Match,
  type Ranking,
  type Skill,
  type Team,
} from '@viq/vex-events';
import { Icon } from '../../shell/Icon';
import { useApp } from '../../state/store';
import { events, go, gradeOf, openEvent, setRouteTab, togglePin, useLoad, useSeason } from './data';
import {
  AwardList,
  EventRow,
  MatchTable,
  QualEvent,
  OrgLink,
  Stars,
  Status,
  Tabs,
  TeamAvatar,
  fmt,
} from './ui';
import { Zh } from './Zh';
import { ScoreTrend, SkillsByEvent } from './charts';
import { RATINGS, TAGS, emptyNote, saveNote, useScouting } from './scouting';

// ── Team page ───────────────────────────────────────────────────────────────

type TeamTab = 'events' | 'matches' | 'skills' | 'awards' | 'notes';

export function TeamPage({ number }: { number: string }) {
  const res = useLoad(`team:${number}`, () => events.findTeam(number));
  return (
    <Status res={res}>
      {(team) =>
        team ? (
          <TeamDetail team={team} />
        ) : (
          <div className="compete-note">
            <p>
              No VEX IQ team has the number <strong>{number}</strong>. Check the number, including
              the letter.
            </p>
          </div>
        )
      }
    </Status>
  );
}

function PinButton({ number }: { number: string }) {
  const pinned = useApp((s) => s.settings.myTeams.includes(number));
  return (
    <button
      className={pinned ? 'btn pinned' : 'btn'}
      aria-pressed={pinned}
      onClick={() => togglePin(number)}
    >
      <Icon name="pin" size={14} /> {pinned ? 'Pinned' : 'Pin'}
    </button>
  );
}

function TeamDetail({ team }: { team: Team }) {
  const { season } = useSeason();
  const routeTab = useApp((s) => ('tab' in s.compete.route ? s.compete.route.tab : undefined));
  const tab: TeamTab = (['events', 'matches', 'skills', 'awards', 'notes'] as string[]).includes(
    routeTab ?? '',
  )
    ? (routeTab as TeamTab)
    : 'events';
  const setTab = (t: TeamTab) => setRouteTab(t);
  const key = season === null ? null : `${team.id}:${season}`;
  const data = useLoad(key, async () => {
    const [evs, matches, rankings, skills, awards] = await Promise.all([
      events.teamEvents(team.id, season!),
      events.teamMatches(team.id, season!),
      events.teamRankings(team.id, season!),
      events.teamSkills(team.id, season!),
      events.teamAwards(team.id, season!),
    ]);
    return { evs, matches, rankings, skills, awards };
  });
  // Finals placings are listed per event, so they load after the rest of the page.
  const finals = useLoad(data.data && key ? `finals:${key}` : null, async () => {
    const places = new Map<number, number>();
    // One at a time, to be gentle with the request limit.
    for (const r of data.data!.rankings) {
      if (r.team.id !== team.id || !r.event || !r.division) continue;
      const list = await events
        .finalistRankings(r.event.id, r.division.id)
        .catch(() => [] as Ranking[]);
      const place = list.find((x) => x.team.id === team.id)?.rank;
      if (place != null) places.set(r.event.id, place);
    }
    return places;
  });
  return (
    <>
      <header className="compete-head">
        <div className="team-hero">
          <TeamAvatar number={team.number} name={team.team_name} />
          <div>
            <p className="eyebrow">VEX IQ team{team.grade ? ` · ${team.grade}` : ''}</p>
            <h1 className="large-title">
              {team.number}
              {team.team_name && (
                <span className="title-sub">
                  {' '}
                  <Zh text={team.team_name} />
                </span>
              )}
            </h1>
            <p className="muted">
              {team.organization && (
                <>
                  <OrgLink name={team.organization} />
                  {placeOf(team.location) ? ' · ' : ''}
                </>
              )}
              <Zh text={placeOf(team.location)} />
              {team.robot_name ? ` · Robot: ${team.robot_name}` : ''}
            </p>
          </div>
        </div>
        <div className="row-actions">
          <PinButton number={team.number} />
          <button
            className="btn"
            onClick={() => {
              const mine = useApp.getState().settings.myTeams.filter((n) => n !== team.number);
              go({ view: 'compare', teams: [team.number, ...mine].slice(0, 4) });
            }}
          >
            <Icon name="users" size={14} /> Compare
          </button>
        </div>
      </header>
      <Status res={data}>
        {(d) => (
          <>
            <TeamStats d={d} team={team} />
            <QualifiedFor awards={d.awards} />
            <div className="viz-pair">
              <ScoreTrend matches={d.matches} evs={d.evs} />
              <SkillsByEvent skills={d.skills} evs={d.evs} />
            </div>
            <Tabs<TeamTab>
              label="Team details"
              value={tab}
              onChange={setTab}
              tabs={[
                ['events', `Events (${d.evs.length})`],
                ['matches', `Matches (${d.matches.length})`],
                ['skills', 'Skills'],
                ['awards', `Awards (${d.awards.length})`],
                ['notes', 'My Notes'],
              ]}
            />
            <div className="tab-panel" key={tab}>
              {tab === 'events' && <TeamEvents team={team} d={d} finals={finals.data} />}
              {tab === 'matches' && <TeamMatches team={team} matches={d.matches} evs={d.evs} />}
              {tab === 'skills' && <TeamSkills skills={d.skills} evs={d.evs} />}
              {tab === 'awards' && <AwardList awards={d.awards} showEvent />}
              {tab === 'notes' && <ScoutCard number={team.number} />}
            </div>
          </>
        )}
      </Status>
    </>
  );
}

interface TeamData {
  evs: Event[];
  matches: Match[];
  rankings: Ranking[];
  skills: Skill[];
  awards: Award[];
}

function TeamStats({ d, team }: { d: TeamData; team: Team }) {
  const best = skillsStandings(d.skills)[0];
  const scores = d.matches
    .filter((m) => m.round === 2 && isPlayed(m))
    .map((m) => teamworkOf(m).score ?? 0);
  const avg = scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : null;
  const high = scores.length ? Math.max(...scores) : null;
  return (
    <dl className="stat-row">
      <div>
        <dt>Events</dt>
        <dd>{d.evs.length}</dd>
      </div>
      <div>
        <dt>Best skills</dt>
        <dd>{best ? best.combined : '—'}</dd>
        {best && (
          <dd className="muted small">
            {best.driver} driver + {best.programming} prog.
          </dd>
        )}
      </div>
      <div>
        <dt>TeamWork average</dt>
        <dd>{fmt(avg, 1)}</dd>
      </div>
      <div>
        <dt>TeamWork high</dt>
        <dd>{fmt(high)}</dd>
      </div>
      <WorldRank team={team} />
      <div>
        <dt>Awards</dt>
        <dd>{d.awards.length}</dd>
      </div>
    </dl>
  );
}

/** 1 → "1st", 12 → "12th", 23 → "23rd". */
function ordinal(n: number): string {
  const tens = n % 100;
  const suffix = tens >= 11 && tens <= 13 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th');
  return `${n}${suffix}`;
}

function TeamEvents({
  team,
  d,
  finals,
}: {
  team: Team;
  d: TeamData;
  /** Finals placing by event id, once loaded. */
  finals: Map<number, number> | undefined;
}) {
  const rows = [...d.evs].sort((a, b) => (b.start ?? '').localeCompare(a.start ?? ''));
  if (rows.length === 0) return <p className="muted compete-empty">No events this season.</p>;
  return (
    <ul className="event-list">
      {rows.map((e) => {
        const rank = d.rankings.find((r) => r.event?.id === e.id && r.team.id === team.id);
        const place = finals?.get(e.id);
        const upcoming = isUpcoming(e);
        return (
          <EventRow
            key={e.id}
            event={e}
            extra={
              upcoming ? (
                <span className="badge accent">Upcoming</span>
              ) : (
                <>
                  {rank?.rank != null && <span className="badge">Rank {rank.rank}</span>}
                  {place != null && (
                    <span className="badge gold" title={`Finished ${ordinal(place)} in the finals`}>
                      <Icon name="trophy" size={11} /> Finals {ordinal(place)}
                    </span>
                  )}
                </>
              )
            }
          />
        );
      })}
    </ul>
  );
}

function TeamMatches({ team, matches, evs }: { team: Team; matches: Match[]; evs: Event[] }) {
  const groups = useMemo(() => {
    const byEvent = new Map<number, Match[]>();
    for (const m of sortMatches(matches)) {
      const id = m.event?.id ?? 0;
      byEvent.set(id, [...(byEvent.get(id) ?? []), m]);
    }
    return [...byEvent.entries()].sort(([a], [b]) => {
      const ea = evs.find((e) => e.id === a)?.start ?? '';
      const eb = evs.find((e) => e.id === b)?.start ?? '';
      return eb.localeCompare(ea);
    });
  }, [matches, evs]);
  if (groups.length === 0) return <p className="muted compete-empty">No matches this season.</p>;
  return (
    <div className="match-groups">
      {groups.map(([eventId, list]) => {
        const ev = evs.find((e) => e.id === eventId);
        return (
          <section key={eventId} className="match-group">
            <h3 className="group-heading">
              <button className="link-btn" onClick={() => openEvent(eventId)}>
                <Zh text={ev?.name ?? list[0]?.event?.name} />
              </button>
              {ev && <span className="muted small"> · {eventDates(ev)}</span>}
            </h3>
            <MatchTable matches={list} focus={team.id} />
          </section>
        );
      })}
    </div>
  );
}

interface SkillsAtEvent {
  id: number;
  ev: Event | undefined;
  driver: Skill | undefined;
  programming: Skill | undefined;
  combined: number;
}

function TeamSkills({ skills, evs }: { skills: Skill[]; evs: Event[] }) {
  const rows = useMemo<SkillsAtEvent[]>(() => {
    const map = new Map<number, SkillsAtEvent>();
    const best = (a: Skill | undefined, b: Skill) => (!a || b.score > a.score ? b : a);
    for (const s of skills) {
      const id = s.event?.id ?? 0;
      const r = map.get(id) ?? {
        id,
        ev: evs.find((e) => e.id === id),
        driver: undefined,
        programming: undefined,
        combined: 0,
      };
      if (s.type === 'driver') r.driver = best(r.driver, s);
      else if (s.type === 'programming') r.programming = best(r.programming, s);
      r.combined = (r.driver?.score ?? 0) + (r.programming?.score ?? 0);
      map.set(id, r);
    }
    return [...map.values()].sort((a, b) => (b.ev?.start ?? '').localeCompare(a.ev?.start ?? ''));
  }, [skills, evs]);
  if (rows.length === 0) return <p className="muted compete-empty">No skills runs this season.</p>;

  const top = (pick: (r: SkillsAtEvent) => number) =>
    rows.reduce((a, b) => (pick(b) > pick(a) ? b : a));
  const bestD = top((r) => r.driver?.score ?? 0);
  const bestP = top((r) => r.programming?.score ?? 0);
  const bestC = top((r) => r.combined);
  // Bars share one scale: the best combined score this season.
  const scale = Math.max(1, bestC.combined);
  const short = (r: SkillsAtEvent) => (r.ev ? eventDates(r.ev) : 'Event');

  return (
    <>
      <dl className="stat-row skills-bests">
        <div>
          <dt>Best driver</dt>
          <dd>{bestD.driver?.score ?? '—'}</dd>
          <dd className="muted small">{short(bestD)}</dd>
        </div>
        <div>
          <dt>Best autonomous coding</dt>
          <dd>{bestP.programming?.score ?? '—'}</dd>
          <dd className="muted small">{short(bestP)}</dd>
        </div>
        <div>
          <dt>Best combined</dt>
          <dd>{bestC.combined}</dd>
          <dd className="muted small">{short(bestC)}</dd>
        </div>
      </dl>
      <ul className="skills-events">
        {rows.map((r) => (
          <li key={r.id} className="skills-event">
            <div className="skills-event-head">
              <button
                className="link-btn skills-event-name"
                onClick={() => openEvent(r.id)}
                title={r.ev?.name}
              >
                {r.ev?.name ?? 'Event'}
              </button>
              <span className="muted small">
                {r.ev ? eventDates(r.ev) : ''}
                {r.ev && placeOf(r.ev.location) ? ` · ${placeOf(r.ev.location)}` : ''}
              </span>
            </div>
            <div
              className="skills-split"
              role="img"
              aria-label={`${r.driver?.score ?? 0} driver plus ${r.programming?.score ?? 0} autonomous coding`}
            >
              <span
                className="sw-1"
                style={{ width: `${((r.driver?.score ?? 0) / scale) * 100}%` }}
              />
              <span
                className="sw-2"
                style={{ width: `${((r.programming?.score ?? 0) / scale) * 100}%` }}
              />
            </div>
            <dl className="skills-nums">
              <SkillNum label="Driver" swatch="sw-1" s={r.driver} />
              <SkillNum label="Autonomous" swatch="sw-2" s={r.programming} />
              <div className="skills-total">
                <dt>Combined</dt>
                <dd>{r.combined}</dd>
              </div>
            </dl>
          </li>
        ))}
      </ul>
    </>
  );
}

function SkillNum({ label, swatch, s }: { label: string; swatch: string; s: Skill | undefined }) {
  return (
    <div>
      <dt>
        <i className={`sw ${swatch}`} aria-hidden="true" /> {label}
      </dt>
      <dd>{s ? s.score : '—'}</dd>
      {s && (s.rank != null || s.attempts != null) && (
        <dd className="muted small">
          {[
            s.rank != null ? `#${s.rank} at event` : null,
            s.attempts != null ? `${s.attempts} ${s.attempts === 1 ? 'try' : 'tries'}` : null,
          ]
            .filter(Boolean)
            .join(' · ')}
        </dd>
      )}
    </div>
  );
}

/** The team's place in the world skills standings for the selected season. */
function WorldRank({ team }: { team: Team }) {
  const { season } = useSeason();
  const grade = gradeOf(team.grade);
  const res = useLoad(season && grade ? `world:${season}:${grade}` : null, () =>
    events.worldSkills(season!, grade!),
  );
  const row = res.data?.find((r) => r.team.team === team.number);
  return (
    <div>
      <dt>World skills</dt>
      <dd>{res.loading ? '…' : row ? `#${row.rank}` : '—'}</dd>
      {row && res.data && (
        <dd className="muted small">
          of {res.data.length.toLocaleString()} · {row.scores.score} pts
        </dd>
      )}
      {!row && res.data && <dd className="muted small">No skills score yet</dd>}
    </div>
  );
}

/** The user's own scouting notes for a team (saved on this device only). */
export function ScoutCard({ number }: { number: string }) {
  const note = useScouting((s) => s.notes[number]) ?? emptyNote();
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <section className="scout-card" aria-label={`Scouting for ${number}`}>
      <div className="scout-ratings">
        {RATINGS.map(([id, label]) => (
          <div key={id} className="scout-rating">
            <span>{label}</span>
            <Stars
              value={note.ratings[id]}
              label={`${label} rating for ${number}`}
              onChange={(v) => saveNote(number, { ratings: { ...note.ratings, [id]: v } })}
            />
          </div>
        ))}
      </div>
      <div className="scout-tags" role="group" aria-label="Tags">
        {TAGS.map((t) => {
          const on = note.tags.includes(t);
          return (
            <button
              key={t}
              className={on ? 'chip on' : 'chip'}
              aria-pressed={on}
              onClick={() =>
                saveNote(number, {
                  tags: on ? note.tags.filter((x) => x !== t) : [...note.tags, t],
                })
              }
            >
              {t}
            </button>
          );
        })}
      </div>
      <label className="scout-notes">
        <span className="muted small">Notes</span>
        <textarea
          rows={5}
          placeholder="Robot design, strategy, what they are good at, who to talk to…"
          value={draft ?? note.notes}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={() => {
            if (draft !== null && draft !== note.notes) saveNote(number, { notes: draft });
            setDraft(null);
          }}
        />
      </label>
      <p className="muted small">
        {note.updatedAt
          ? `Saved on this device · ${new Date(note.updatedAt).toLocaleString()}`
          : 'Notes are saved on this device only. Export them from an event’s Teams tab.'}
      </p>
    </section>
  );
}

/** Championships this team has qualified for through its awards this season. */
function QualifiedFor({ awards }: { awards: Award[] }) {
  const seen = new Set<string>();
  const items: { key: string; level?: string; code?: string; from: string }[] = [];
  for (const a of awards) {
    const q = qualificationsOf(a);
    const from = `${a.title.replace(/\s*\(IQ\)$/, '')}${a.event ? ` at ${a.event.name}` : ''}`;
    for (const level of q.levels) {
      if (!seen.has(`l:${level}`)) items.push({ key: `l:${level}`, level, from });
      seen.add(`l:${level}`);
    }
    for (const code of q.events) {
      if (!seen.has(`e:${code}`)) items.push({ key: `e:${code}`, code, from });
      seen.add(`e:${code}`);
    }
  }
  if (items.length === 0) return null;
  return (
    <section className="qual-banner" aria-label="Qualified for">
      <span className="qual-banner-icon" aria-hidden="true">
        <Icon name="flag" size={16} />
      </span>
      <div className="qual-banner-body">
        <strong>Qualified this season</strong>
        <div className="qual-row">
          {items.map((it) =>
            it.level ? (
              <span key={it.key} className="qual-chip" title={`Through the ${it.from}`}>
                {it.level}
              </span>
            ) : (
              <QualEvent key={it.key} code={it.code!} />
            ),
          )}
        </div>
        <span className="muted small">
          From the award qualifications VEX Events lists. Spots passed down when a winner had
          already qualified are not listed there, so they are not shown.
        </span>
      </div>
    </section>
  );
}
