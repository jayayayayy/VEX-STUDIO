import { useMemo } from 'react';
import type { GradeLevel } from '@viq/vex-events';
import { events, goBack, openTeam, useLoad, useSeason } from './data';
import { Status, TeamAvatar } from './ui';
import { Zh } from './Zh';

const GRADES: GradeLevel[] = ['Middle School', 'Elementary'];

/**
 * What can be said about a school or club from VEX Events: where it is, and its teams. VEX Events
 * has no page or lookup for organizations, so the teams listed are the ones with a skills score
 * this season (the same lists as Find Teams and World Skills), matched by the organization name
 * as the teams entered it. A team that has not posted a skills score is not listed here.
 */
export function Organization({ name }: { name: string }) {
  const { season } = useSeason();
  const res = useLoad(season === null ? null : `find-teams:${season}`, async () => {
    const lists = await Promise.all(GRADES.map((g) => events.worldSkills(season!, g)));
    return lists.flatMap((list, i) => list.map((r) => ({ ...r, grade: GRADES[i]! })));
  });
  const rows = useMemo(() => {
    const wanted = name.trim().toLowerCase();
    const seen = new Set<number>();
    return (
      (res.data ?? [])
        .filter((r) => (r.team.organization ?? '').trim().toLowerCase() === wanted)
        // One row per team, even if a team appears in both grade lists.
        .filter((r) => !seen.has(r.team.id) && seen.add(r.team.id))
        .sort((a, b) => b.scores.score - a.scores.score)
    );
  }, [res.data, name]);

  const first = rows[0]?.team;
  const place = [first?.city, first?.region, first?.country].filter(Boolean).join(', ');
  const best = rows[0];
  return (
    <>
      <header className="compete-head">
        <button className="link-btn" onClick={goBack}>
          ← Back
        </button>
        <p className="eyebrow">Organization</p>
        <h1 className="large-title">
          <Zh text={name} />
        </h1>
        {place && <p className="muted">{place}</p>}
      </header>
      <Status res={res}>
        {() =>
          rows.length === 0 ? (
            <p className="muted compete-empty">
              No team from this organization has a skills score this season yet.
            </p>
          ) : (
            <>
              <dl className="org-stats">
                <div>
                  <dt>Teams with a skills score</dt>
                  <dd>{rows.length}</dd>
                </div>
                <div>
                  <dt>Best skills score</dt>
                  <dd>{best?.scores.score}</dd>
                </div>
                <div>
                  <dt>Best world rank</dt>
                  <dd>
                    {Math.min(...rows.map((r) => r.rank))}
                    <span className="muted small"> in its grade</span>
                  </dd>
                </div>
              </dl>
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Team</th>
                      <th>Grade</th>
                      <th>Region</th>
                      <th className="num">Driver</th>
                      <th className="num">Programming</th>
                      <th className="num">Score</th>
                      <th className="num">World rank</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r) => (
                      <tr key={r.team.id}>
                        <td>
                          <button className="org-team" onClick={() => openTeam(r.team.team)}>
                            <TeamAvatar
                              number={r.team.team}
                              name={r.team.teamName}
                              size="1.75rem"
                            />
                            <span>
                              <strong>{r.team.team}</strong>
                              {r.team.teamName && (
                                <span className="muted">
                                  {' '}
                                  <Zh text={r.team.teamName} />
                                </span>
                              )}
                            </span>
                          </button>
                        </td>
                        <td className="muted">
                          {r.grade === 'Elementary' ? 'Elementary' : 'Middle'}
                        </td>
                        <td className="muted">{r.team.eventRegion ?? r.team.country}</td>
                        <td className="num">{r.scores.driver}</td>
                        <td className="num">{r.scores.programming}</td>
                        <td className="num strong">{r.scores.score}</td>
                        <td className="num">{r.rank}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="muted small">
                From this season’s skills lists. VEX Events has no organization pages, so teams
                without a skills score are not shown, and a school that entered its name in more
                than one way appears as more than one organization.
              </p>
            </>
          )
        }
      </Status>
    </>
  );
}
