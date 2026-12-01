import { useMemo, useState } from 'react';
import type { GradeLevel, WorldSkill } from '@viq/vex-events';
import { Icon } from '../../shell/Icon';
import { useApp } from '../../state/store';
import { events, useLoad, useSeason } from './data';
import { ExportCsv, OrgLink, RankCell, Status, TeamLink, useSort } from './ui';
import { SegmentIndicator } from '../../shell/SegmentIndicator';

const PAGE = 100;

/** The world skills standings, with search, region filter and the user's teams. */
export function WorldSkills() {
  const { season } = useSeason();
  const mine = useApp((s) => s.settings.myTeams);
  const [grade, setGrade] = useState<GradeLevel>('Middle School');
  const [query, setQuery] = useState('');
  const [region, setRegion] = useState('');
  const [onlyMine, setOnlyMine] = useState(false);
  const [limit, setLimit] = useState(PAGE);
  const res = useLoad(season === null ? null : `world:${season}:${grade}`, () =>
    events.worldSkills(season!, grade),
  );

  const regions = useMemo(
    () =>
      [
        ...new Set((res.data ?? []).map((r) => r.team.eventRegion).filter(Boolean) as string[]),
      ].sort(),
    [res.data],
  );
  const needle = query.trim().toLowerCase();
  const rows = useMemo(
    () =>
      (res.data ?? []).filter(
        (r) =>
          (!onlyMine || mine.includes(r.team.team)) &&
          (!region || r.team.eventRegion === region) &&
          (!needle ||
            r.team.team.toLowerCase().includes(needle) ||
            (r.team.teamName ?? '').toLowerCase().includes(needle) ||
            (r.team.organization ?? '').toLowerCase().includes(needle) ||
            (r.team.city ?? '').toLowerCase().includes(needle)),
      ),
    [res.data, onlyMine, mine, region, needle],
  );
  const myRows = (res.data ?? []).filter((r) => mine.includes(r.team.team));
  const { sorted, th } = useSort<
    WorldSkill,
    'rank' | 'team' | 'org' | 'region' | 'driver' | 'prog' | 'score'
  >(
    rows,
    (r, k) =>
      k === 'rank'
        ? r.rank
        : k === 'team'
          ? r.team.team
          : k === 'org'
            ? r.team.organization
            : k === 'region'
              ? (r.team.eventRegion ?? r.team.country)
              : k === 'driver'
                ? r.scores.driver
                : k === 'prog'
                  ? r.scores.programming
                  : r.scores.score,
    { key: 'rank', dir: 'asc' },
  );

  return (
    <>
      <header className="page-head">
        <div>
          <h1 className="large-title">World Skills</h1>
          <p className="muted">
            Every team’s best driver plus programming score this season, ranked worldwide.
          </p>
        </div>
      </header>
      <div className="filters">
        <div className="segmented" role="tablist" aria-label="Grade">
          <SegmentIndicator />
          {(['Middle School', 'Elementary'] as GradeLevel[]).map((g) => (
            <button
              key={g}
              role="tab"
              aria-selected={grade === g}
              className={grade === g ? 'segment on' : 'segment'}
              onClick={() => {
                setGrade(g);
                setLimit(PAGE);
              }}
            >
              {g === 'Elementary' ? 'Elementary School' : g}
            </button>
          ))}
        </div>
        <select
          aria-label="Region"
          value={region}
          onChange={(e) => {
            setRegion(e.target.value);
            setLimit(PAGE);
          }}
        >
          <option value="">All regions</option>
          {regions.map((r) => (
            <option key={r} value={r}>
              {r}
            </option>
          ))}
        </select>
        <div className="filter-field">
          <Icon name="search" size={14} />
          <input
            type="search"
            aria-label="Search teams"
            placeholder="Team, name, organization or city"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setLimit(PAGE);
            }}
          />
        </div>
        {mine.length > 0 && (
          <label className="check-field">
            <input
              type="checkbox"
              checked={onlyMine}
              onChange={(e) => setOnlyMine(e.target.checked)}
            />
            My teams only
          </label>
        )}
      </div>
      <Status res={res}>
        {(all) => (
          <>
            {myRows.length > 0 && !onlyMine && (
              <div className="my-ranks">
                {myRows.map((r) => (
                  <div key={r.team.id} className="my-rank">
                    <TeamLink team={{ name: r.team.team }} />
                    <span className="my-rank-num">#{r.rank}</span>
                    <span className="muted small">
                      {r.scores.score} pts · top{' '}
                      {Math.max(1, Math.ceil((r.rank / all.length) * 100))}%
                    </span>
                  </div>
                ))}
              </div>
            )}
            <div className="table-head">
              <span className="muted">
                {rows.length.toLocaleString()} of {all.length.toLocaleString()} teams
              </span>
              <span className="spacer" />
              <ExportCsv
                name={`World skills ${grade}`}
                rows={() => [
                  [
                    'Rank',
                    'Team',
                    'Organization',
                    'Region',
                    'Country',
                    'Driver',
                    'Programming',
                    'Score',
                  ],
                  ...rows.map((r) => [
                    r.rank,
                    r.team.team,
                    r.team.organization,
                    r.team.eventRegion,
                    r.team.country,
                    r.scores.driver,
                    r.scores.programming,
                    r.scores.score,
                  ]),
                ]}
              />
            </div>
            {rows.length === 0 ? (
              <p className="muted compete-empty">No teams match.</p>
            ) : (
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      {th('rank', 'Rank', { num: true, first: 'asc' })}
                      {th('team', 'Team')}
                      {th('org', 'Organization')}
                      {th('region', 'Region')}
                      {th('driver', 'Driver', { num: true })}
                      {th('prog', 'Programming', { num: true })}
                      {th('score', 'Score', { num: true })}
                    </tr>
                  </thead>
                  <tbody>
                    {sorted.slice(0, limit).map((r) => (
                      <tr key={r.team.id}>
                        <RankCell rank={r.rank} />
                        <td>
                          <TeamLink team={{ name: r.team.team }} />
                        </td>
                        <td className="muted truncate-cell">
                          <OrgLink name={r.team.organization} />
                        </td>
                        <td className="muted">{r.team.eventRegion ?? r.team.country}</td>
                        <td className="num">{r.scores.driver}</td>
                        <td className="num">{r.scores.programming}</td>
                        <td className="num strong">{r.scores.score}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {rows.length > limit && (
                  <div className="table-note">
                    <button className="btn small" onClick={() => setLimit(limit + PAGE * 4)}>
                      Show more ({(rows.length - limit).toLocaleString()} left)
                    </button>
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </Status>
      <p className="muted small">
        From the VEX Events skills standings, refreshed every 30 minutes. Ties and eligibility
        follow VEX Events’ own ranking.
      </p>
    </>
  );
}
