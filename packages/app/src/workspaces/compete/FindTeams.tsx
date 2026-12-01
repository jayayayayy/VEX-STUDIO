import { useMemo, useState } from 'react';
import { normalizeTeamNumber, type GradeLevel, type WorldSkill } from '@viq/vex-events';
import { Icon } from '../../shell/Icon';
import { SegmentIndicator } from '../../shell/SegmentIndicator';
import { useApp } from '../../state/store';
import { Zh } from './Zh';
import { events, openTeam, useLoad, useSeason } from './data';
import { Status, TeamAvatar } from './ui';

const PAGE = 60;
const GRADES: { id: 'all' | GradeLevel; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'Middle School', label: 'Middle School' },
  { id: 'Elementary', label: 'Elementary' },
];
const TEAM_NUMBER = /^\d{1,6}[A-Z]?$/;

type Row = WorldSkill & { grade: GradeLevel };

/**
 * Finds teams by number, name, school or city.
 *
 * VEX Events' team search only matches exact numbers, so names come from the
 * season's world skills lists (every team with a skills score). Any team can
 * still be opened by its exact number.
 */
export function FindTeams() {
  const { season } = useSeason();
  const mine = useApp((s) => s.settings.myTeams);
  const [query, setQuery] = useState('');
  const [grade, setGrade] = useState<'all' | GradeLevel>('all');
  const [country, setCountry] = useState('');
  const [limit, setLimit] = useState(PAGE);
  const res = useLoad(season === null ? null : `find-teams:${season}`, async () => {
    const grades: GradeLevel[] = ['Middle School', 'Elementary'];
    const lists = await Promise.all(grades.map((g) => events.worldSkills(season!, g)));
    return lists.flatMap((list, i) => list.map((r): Row => ({ ...r, grade: grades[i]! })));
  });

  const countries = useMemo(
    () =>
      [...new Set((res.data ?? []).map((r) => r.team.country).filter(Boolean) as string[])].sort(),
    [res.data],
  );
  const needle = query.trim().toLowerCase();
  const exact = normalizeTeamNumber(query);
  const rows = useMemo(() => {
    const list = (res.data ?? []).filter(
      (r) => (grade === 'all' || r.grade === grade) && (!country || r.team.country === country),
    );
    if (!needle) return list.sort((a, b) => b.scores.score - a.scores.score);
    // Exact number, then names that start with the query, then anything containing it.
    const score = (r: Row): number => {
      const num = r.team.team.toLowerCase();
      const name = (r.team.teamName ?? '').toLowerCase();
      if (num === needle) return 0;
      if (num.startsWith(needle)) return 1;
      if (name.startsWith(needle)) return 2;
      if (name.includes(needle)) return 3;
      const rest = [r.team.organization, r.team.city, r.team.region]
        .map((x) => (x ?? '').toLowerCase())
        .join(' ');
      return rest.includes(needle) ? 4 : -1;
    };
    return list
      .map((r) => [score(r), r] as const)
      .filter(([s]) => s >= 0)
      .sort((a, b) => a[0] - b[0] || b[1].scores.score - a[1].scores.score)
      .map(([, r]) => r);
  }, [res.data, grade, country, needle]);
  const exactListed = rows.some((r) => r.team.team === exact);

  return (
    <>
      <header className="page-head">
        <div>
          <h1 className="large-title">Find Teams</h1>
          <p className="muted">
            Search by team number, name, school or city. Lists every team with a skills score this
            season; any other team opens by its exact number.
          </p>
        </div>
      </header>
      <div className="filters">
        <div className="filter-field grow">
          <Icon name="search" size={14} />
          <input
            type="search"
            aria-label="Search teams"
            placeholder="e.g. 99999Z, Night Owls, Reykjavik"
            value={query}
            autoFocus
            onChange={(e) => {
              setQuery(e.target.value);
              setLimit(PAGE);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && TEAM_NUMBER.test(exact)) openTeam(exact);
            }}
          />
        </div>
        <div className="segmented" role="tablist" aria-label="Grade">
          <SegmentIndicator />
          {GRADES.map((g) => (
            <button
              key={g.id}
              role="tab"
              aria-selected={grade === g.id}
              className={grade === g.id ? 'segment on' : 'segment'}
              onClick={() => {
                setGrade(g.id);
                setLimit(PAGE);
              }}
            >
              {g.label}
            </button>
          ))}
        </div>
        <select
          aria-label="Country"
          value={country}
          onChange={(e) => {
            setCountry(e.target.value);
            setLimit(PAGE);
          }}
        >
          <option value="">All countries</option>
          {countries.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      </div>
      {TEAM_NUMBER.test(exact) && !exactListed && (
        <button className="compete-note lookup-note" onClick={() => openTeam(exact)}>
          <Icon name="search" size={14} /> Open team <strong>{exact}</strong> by its number
        </button>
      )}
      <Status res={res}>
        {() =>
          rows.length === 0 ? (
            <p className="muted compete-empty">No teams match.</p>
          ) : (
            <>
              <p className="muted small">
                {needle
                  ? `${rows.length.toLocaleString()} ${rows.length === 1 ? 'team' : 'teams'} found`
                  : `${rows.length.toLocaleString()} teams, highest skills first`}
              </p>
              <ul className="find-teams">
                {rows.slice(0, limit).map((r) => (
                  <li key={`${r.grade}-${r.team.id}`}>
                    <button
                      className={mine.includes(r.team.team) ? 'find-team mine' : 'find-team'}
                      onClick={() => openTeam(r.team.team)}
                    >
                      <TeamAvatar number={r.team.team} name={r.team.teamName} size="2.75rem" />
                      <span className="find-team-main">
                        <span className="find-team-title">
                          <strong>{r.team.team}</strong>
                          {r.team.teamName && (
                            <span>
                              {' '}
                              <Zh text={r.team.teamName} />
                            </span>
                          )}
                        </span>
                        <span className="muted small find-team-line">
                          <Zh text={r.team.organization} />
                        </span>
                        <span className="muted small find-team-line">
                          {[r.team.city, r.team.region, r.team.country].filter(Boolean).join(', ')}
                        </span>
                      </span>
                      <span className="find-team-side">
                        <span className="find-team-score">{r.scores.score}</span>
                        <span className="muted small">
                          skills · #{r.rank} {r.grade === 'Elementary' ? 'ES' : 'MS'}
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
              {rows.length > limit && (
                <button className="btn show-more" onClick={() => setLimit((l) => l + PAGE)}>
                  Show more ({(rows.length - limit).toLocaleString()} left)
                </button>
              )}
            </>
          )
        }
      </Status>
    </>
  );
}
