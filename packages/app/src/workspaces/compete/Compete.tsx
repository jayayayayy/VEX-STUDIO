import { useEffect } from 'react';
import { Icon, type IconName } from '../../shell/Icon';
import { useApp, type CompeteRoute } from '../../state/store';
import { go, goBack, openTeam, useHasKey } from './data';
import { SeasonPicker } from './ui';
import { Start } from './Start';
import { TeamPage } from './TeamPage';
import { EventPage } from './EventPage';
import { FindEvents } from './FindEvents';
import { FindTeams } from './FindTeams';
import { Organization } from './Organization';
import { WorldSkills } from './WorldSkills';
import { Compare } from './Compare';
import { Rules } from './Rules';
import { ScoreCalculator } from './ScoreCalculator';
import { PracticeTimer } from './PracticeTimer';
import { loadScouting } from './scouting';

// ── Workspace parts ─────────────────────────────────────────────────────────

export function Main() {
  const route = useApp((s) => s.compete.route);
  useEffect(() => void loadScouting(), []);
  return (
    <div className="page wide compete">
      {/* Keyed by page (not tab), so moving to another page slides it in. */}
      <div className="route-view" key={pageKey(route)}>
        {route.view === 'start' && (
          <header className="page-head">
            <div>
              <h1 className="large-title">Compete</h1>
              <p className="muted">VEX IQ Robotics Competition results from VEX Events.</p>
            </div>
          </header>
        )}
        {route.view === 'start' && <Start />}
        {route.view === 'team' && <TeamPage key={route.number} number={route.number} />}
        {route.view === 'event' && <EventPage key={route.id} id={route.id} />}
        {route.view === 'events' && <FindEvents />}
        {route.view === 'teams' && <FindTeams />}
        {route.view === 'org' && <Organization key={route.name} name={route.name} />}
        {route.view === 'skills' && <WorldSkills />}
        {route.view === 'rules' && <Rules />}
        {route.view === 'calculator' && <ScoreCalculator />}
        {route.view === 'timer' && <PracticeTimer />}
        {route.view === 'compare' && <Compare teams={route.teams} />}
      </div>
      <footer className="footnote">
        <p>
          {route.view === 'calculator' || route.view === 'timer' ? '' : 'Data from VEX Events. '}
          VEX IQ Studio is not affiliated with or endorsed by VEX Robotics or the REC Foundation.
        </p>
      </footer>
    </div>
  );
}

export function Sidebar() {
  const mine = useApp((s) => s.settings.myTeams);
  const route = useApp((s) => s.compete.route);
  const workspace = useApp((s) => s.workspace);
  const here = workspace === 'compete';
  const link = (
    view: 'events' | 'teams' | 'skills' | 'compare' | 'rules' | 'calculator' | 'timer',
    label: string,
    icon: IconName,
    run: () => void,
  ) => (
    <button
      className="nav-item"
      aria-current={here && route.view === view ? 'true' : undefined}
      onClick={run}
    >
      <Icon name={icon} />
      <span className="nav-label">{label}</span>
    </button>
  );
  return (
    <>
      <div className="nav" role="group" aria-labelledby="explore-nav">
        <h2 id="explore-nav" className="nav-heading">
          Explore
        </h2>
        {link('teams', 'Find Teams', 'search', () => go({ view: 'teams' }))}
        {link('events', 'Find Events', 'calendar', () => go({ view: 'events' }))}
        {link('skills', 'World Skills', 'trophy', () => go({ view: 'skills' }))}
        {link('compare', 'Compare Teams', 'users', () =>
          go({ view: 'compare', teams: useApp.getState().settings.myTeams.slice(0, 4) }),
        )}
        {link('rules', 'Rules', 'book', () => go({ view: 'rules' }))}
      </div>
      <div className="nav" role="group" aria-labelledby="practice-nav">
        <h2 id="practice-nav" className="nav-heading">
          Practice
        </h2>
        {link('calculator', 'Score Calculator', 'grid', () => go({ view: 'calculator' }))}
        {link('timer', 'Practice Timer', 'play', () => go({ view: 'timer' }))}
      </div>
      <div className="nav" role="group" aria-labelledby="myteams-nav">
        <h2 id="myteams-nav" className="nav-heading">
          My Teams
        </h2>
        {mine.length === 0 && <p className="nav-note">Pin a team to list it here.</p>}
        {mine.map((n) => (
          <button
            key={n}
            className="nav-item"
            aria-current={here && route.view === 'team' && route.number === n ? 'true' : undefined}
            onClick={() => openTeam(n)}
          >
            <Icon name="pin" />
            <span className="nav-label">{n}</span>
          </button>
        ))}
      </div>
    </>
  );
}

export function Toolbar() {
  const canGoBack = useApp((s) => s.compete.back.length > 0);
  const hasKey = useHasKey();
  if (!hasKey) return null;
  return (
    <div className="toolbar-actions">
      <button
        className="tool-btn"
        aria-label="Back"
        title="Back"
        disabled={!canGoBack}
        onClick={goBack}
      >
        <Icon name="back" size={16} />
      </button>
      <SeasonPicker />
    </div>
  );
}

function pageKey(route: CompeteRoute): string {
  switch (route.view) {
    case 'team':
      return `team:${route.number}`;
    case 'event':
      return `event:${route.id}`;
    case 'compare':
      return `compare:${route.teams.join(',')}`;
    case 'org':
      return `org:${route.name}`;
    default:
      return route.view;
  }
}
