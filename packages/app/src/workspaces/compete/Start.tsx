import { useState, type FormEvent } from 'react';
import {
  EVENTS_API_KEY_URL,
  classifyQuery,
  isUpcoming,
  normalizeTeamNumber,
  type Event,
} from '@viq/vex-events';
import { Icon } from '../../shell/Icon';
import { navigate, openDocs } from '../../state/actions';
import { useApp } from '../../state/store';
import { events, go, openEvent, openTeam, useLoad, useSeason, useHasKey } from './data';
import { EventRow, Status } from './ui';

// ── Start page ──────────────────────────────────────────────────────────────

function KeySetup() {
  return (
    <section className="compete-setup">
      <span className="start-icon compete" aria-hidden="true">
        <Icon name="trophy" size={22} />
      </span>
      <div>
        <h2 className="heading-title">Connect to VEX Events</h2>
        <p className="muted">
          Compete shows teams, events, match results, rankings, skills scores and awards from VEX
          Events (formerly RobotEvents). It needs your own free API key:
        </p>
        <ol className="steps">
          <li>Sign in to VEX Events and open the API page.</li>
          <li>Create a key and copy it.</li>
          <li>Paste it under VEX Events in Settings.</li>
        </ol>
        <div className="row-actions">
          <button className="btn primary" onClick={() => navigate('tools')}>
            <Icon name="key" size={14} /> Add Key in Settings
          </button>
          <button className="btn" onClick={() => openDocs(EVENTS_API_KEY_URL)}>
            Open VEX Events <Icon name="external" size={13} />
          </button>
        </div>
        <p className="muted small">
          The key is stored only on this device and is sent only to events.vex.com.
        </p>
      </div>
    </section>
  );
}

function SearchBar({ autoFocus = false }: { autoFocus?: boolean }) {
  const [q, setQ] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const kind = classifyQuery(q);
    if (kind === 'team') return openTeam(q);
    if (kind === 'event') {
      setBusy(true);
      try {
        const found = await events.findEvent(q);
        if (found) openEvent(found.id);
        else setProblem(`No event has the code ${normalizeTeamNumber(q)}.`);
      } catch (err) {
        setProblem(err instanceof Error ? err.message : String(err));
      } finally {
        setBusy(false);
      }
      return;
    }
    setProblem('Type a team number like 1234A, or an event code like RE-VIQRC-26-4654.');
  };
  return (
    <form className="compete-search" onSubmit={submit} role="search">
      <Icon name="search" size={15} />
      <input
        type="search"
        aria-label="Team number or event code"
        placeholder="Team number (1234A) or event code (RE-VIQRC-…)"
        value={q}
        autoFocus={autoFocus}
        spellCheck={false}
        autoComplete="off"
        aria-invalid={problem ? true : undefined}
        onChange={(e) => {
          setQ(e.target.value);
          setProblem(null);
        }}
      />
      <button className="btn primary" type="submit" disabled={!q.trim() || busy}>
        {busy ? 'Looking…' : 'Look Up'}
      </button>
      {problem && (
        <p className="field-error small" role="alert">
          {problem}
        </p>
      )}
    </form>
  );
}

function MyTeamCard({ number }: { number: string }) {
  const res = useLoad(`team:${number}`, () => events.findTeam(number));
  const t = res.data;
  return (
    <li>
      <button className="team-card" onClick={() => openTeam(number)}>
        <span className="team-card-number">{number}</span>
        <span className="team-card-name">
          {res.error ? res.error : t === null ? 'Not found' : (t?.team_name ?? '…')}
        </span>
        <span className="muted small">
          {t ? [t.organization, t.grade].filter(Boolean).join(' · ') : ''}
        </span>
      </button>
    </li>
  );
}

function UpcomingForMyTeams({ season }: { season: number }) {
  const mine = useApp((s) => s.settings.myTeams);
  const res = useLoad(`upcoming:${season}:${mine.join(',')}`, async () => {
    const lists = await Promise.all(
      mine.map(async (n) => {
        const t = await events.findTeam(n);
        return t ? (await events.teamEvents(t.id, season)).map((e) => ({ e, team: n })) : [];
      }),
    );
    const byId = new Map<number, { e: Event; teams: string[] }>();
    for (const { e, team } of lists.flat()) {
      if (!isUpcoming(e)) continue;
      const row = byId.get(e.id) ?? { e, teams: [] };
      row.teams.push(team);
      byId.set(e.id, row);
    }
    return [...byId.values()].sort((a, b) => (a.e.start ?? '').localeCompare(b.e.start ?? ''));
  });
  if (mine.length === 0) return null;
  return (
    <section className="section" aria-labelledby="upcoming-heading">
      <h2 id="upcoming-heading" className="section-title">
        Coming up for my teams
      </h2>
      <Status res={res} empty="None of your teams is registered for an upcoming event this season.">
        {(rows) => (
          <ul className="event-list">
            {rows.map(({ e, teams }) => (
              <EventRow key={e.id} event={e} extra={teams.join(', ')} />
            ))}
          </ul>
        )}
      </Status>
    </section>
  );
}

export function Start() {
  const hasKey = useHasKey();
  const mine = useApp((s) => s.settings.myTeams);
  const { season } = useSeason();
  if (!hasKey) return <KeySetup />;
  return (
    <>
      <SearchBar autoFocus />
      <div className="start-cards">
        <button className="start-card" onClick={() => go({ view: 'teams' })}>
          <span className="start-icon blocks" aria-hidden="true">
            <Icon name="search" size={22} />
          </span>
          <span className="start-text">
            <span className="start-title">Find Teams</span>
            <span className="start-sub">By name, school or city, anywhere in the world.</span>
          </span>
        </button>
        <button className="start-card" onClick={() => go({ view: 'events' })}>
          <span className="start-icon python" aria-hidden="true">
            <Icon name="calendar" size={22} />
          </span>
          <span className="start-text">
            <span className="start-title">Find Events</span>
            <span className="start-sub">This weekend, this month, by level or region.</span>
          </span>
        </button>
        <button className="start-card" onClick={() => go({ view: 'skills' })}>
          <span className="start-icon compete" aria-hidden="true">
            <Icon name="trophy" size={22} />
          </span>
          <span className="start-text">
            <span className="start-title">World Skills</span>
            <span className="start-sub">Every team’s best skills score, ranked worldwide.</span>
          </span>
        </button>
        <button
          className="start-card"
          onClick={() =>
            go({ view: 'compare', teams: useApp.getState().settings.myTeams.slice(0, 4) })
          }
        >
          <span className="start-icon import" aria-hidden="true">
            <Icon name="users" size={22} />
          </span>
          <span className="start-text">
            <span className="start-title">Compare Teams</span>
            <span className="start-sub">
              Skills, scores, awards and your ratings, side by side.
            </span>
          </span>
        </button>
      </div>
      <section className="section" aria-labelledby="myteams-heading">
        <h2 id="myteams-heading" className="section-title">
          My teams
        </h2>
        {mine.length === 0 ? (
          <p className="muted">
            Look up a team and choose <strong>Pin</strong> to keep it here. Pinned teams are
            highlighted in every ranking and match list.
          </p>
        ) : (
          <ul className="team-cards">
            {mine.map((n) => (
              <MyTeamCard key={n} number={n} />
            ))}
          </ul>
        )}
      </section>
      {season !== null && <UpcomingForMyTeams season={season} />}
    </>
  );
}
