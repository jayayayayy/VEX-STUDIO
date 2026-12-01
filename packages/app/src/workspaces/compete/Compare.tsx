import { useState, type ReactNode } from 'react';
import {
  isPlayed,
  classifyQuery,
  normalizeTeamNumber,
  skillsStandings,
  teamworkOf,
  eventsOf,
  seasonRating,
  type SeasonRating,
  type Team,
} from '@viq/vex-events';
import { Icon } from '../../shell/Icon';
import { Zh } from './Zh';
import { events, go, gradeOf, useLoad, useSeason } from './data';
import { overall, useScouting } from './scouting';
import { Stars, Status, TeamLink, fmt } from './ui';

const MAX = 4;

interface Row {
  team: Team;
  events: number;
  bestSkills: number | null;
  driver: number | null;
  programming: number | null;
  avg: number | null;
  high: number | null;
  awards: number;
  worldRank: number | null;
  rating: SeasonRating | null;
}

async function loadRow(number: string, season: number): Promise<Row | null> {
  const team = await events.findTeam(number);
  if (!team) return null;
  const grade = gradeOf(team.grade);
  const [evs, matches, skills, awards, world] = await Promise.all([
    events.teamEvents(team.id, season),
    events.teamMatches(team.id, season),
    events.teamSkills(team.id, season),
    events.teamAwards(team.id, season),
    grade ? events.worldSkills(season, grade).catch(() => []) : Promise.resolve([]),
  ]);
  const rating = await ratingOf(team.id, matches, evs, season);
  const best = skillsStandings(skills)[0];
  const scores = matches
    .filter((m) => m.round === 2 && isPlayed(m))
    .map((m) => teamworkOf(m).score ?? 0);
  return {
    team,
    events: evs.length,
    bestSkills: best?.combined ?? null,
    driver: best?.driver ?? null,
    programming: best?.programming ?? null,
    avg: scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : null,
    high: scores.length ? Math.max(...scores) : null,
    awards: awards.length,
    worldRank: world.find((w) => w.team.team === team.number)?.rank ?? null,
    rating,
  };
}

/** The team's points-added rating, from the full matches of each event it played. */
async function ratingOf(
  teamId: number,
  matches: Awaited<ReturnType<typeof events.teamMatches>>,
  evs: Awaited<ReturnType<typeof events.teamEvents>>,
  season: number,
): Promise<SeasonRating | null> {
  const [lists, loaded] = await Promise.all([
    Promise.all(
      (['Middle School', 'Elementary'] as const).map((g) =>
        events.worldSkills(season, g).catch(() => []),
      ),
    ),
    Promise.all(
      eventsOf(matches).map(async (w) => ({
        eventId: w.eventId,
        start: evs.find((e) => e.id === w.eventId)?.start,
        matches: await events.divisionMatches(w.eventId, w.division).catch(() => []),
      })),
    ),
  ]);
  const skills = new Map(lists.flat().map((x) => [x.team.id, x.scores.score]));
  return seasonRating(teamId, loaded, { skills });
}

/** Side-by-side season numbers for up to four teams; the best value in each row is marked. */
export function Compare({ teams }: { teams: string[] }) {
  const { season } = useSeason();
  const notes = useScouting((s) => s.notes);
  const [draft, setDraft] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const res = useLoad(season === null ? null : `compare:${season}:${teams.join(',')}`, () =>
    Promise.all(teams.map((t) => loadRow(t, season!))),
  );
  const setTeams = (next: string[]) => go({ view: 'compare', teams: next });

  const add = () => {
    const n = normalizeTeamNumber(draft);
    if (classifyQuery(n) !== 'team') return setProblem('Type a team number like 1234A.');
    if (teams.includes(n)) return setProblem(`${n} is already here.`);
    if (teams.length >= MAX) return setProblem(`Compare up to ${MAX} teams at a time.`);
    setDraft('');
    setTeams([...teams, n]);
  };

  return (
    <>
      <header className="page-head">
        <div>
          <h1 className="large-title">Compare Teams</h1>
          <p className="muted">
            This season’s numbers side by side. The best in each row is marked.
          </p>
        </div>
      </header>
      <div className="filters">
        {teams.map((t) => (
          <span key={t} className="chip on">
            {t}
            <button
              className="chip-x"
              aria-label={`Remove ${t}`}
              onClick={() => setTeams(teams.filter((x) => x !== t))}
            >
              <Icon name="close" size={12} />
            </button>
          </span>
        ))}
        {teams.length < MAX && (
          <form
            className="filter-field"
            onSubmit={(e) => {
              e.preventDefault();
              add();
            }}
          >
            <Icon name="plus" size={14} />
            <input
              aria-label="Add a team"
              placeholder="Add team, e.g. 1234A"
              value={draft}
              onChange={(e) => {
                setDraft(e.target.value);
                setProblem(null);
              }}
            />
          </form>
        )}
        {problem && (
          <span className="field-error small" role="alert">
            {problem}
          </span>
        )}
      </div>
      {teams.length === 0 ? (
        <p className="muted compete-empty">Add teams to compare them.</p>
      ) : (
        <Status res={res}>
          {(rows) => {
            const found = rows.filter((r): r is Row => r !== null);
            const missing = teams.filter((t, i) => rows[i] === null);
            const line = (
              label: string,
              get: (r: Row) => number | null,
              show: (r: Row) => ReactNode = (r) => fmt(get(r), 1),
              lowerIsBetter = false,
            ) => {
              const vals = found.map(get).filter((v): v is number => v !== null);
              const best =
                vals.length > 1 ? (lowerIsBetter ? Math.min(...vals) : Math.max(...vals)) : null;
              return (
                <tr>
                  <th scope="row">{label}</th>
                  {found.map((r) => (
                    <td
                      key={r.team.id}
                      className={best !== null && get(r) === best ? 'num best' : 'num'}
                    >
                      {show(r)}
                    </td>
                  ))}
                </tr>
              );
            };
            return (
              <>
                {missing.length > 0 && (
                  <p className="compete-note">No VEX IQ team found for {missing.join(', ')}.</p>
                )}
                {found.length > 0 && (
                  <div className="table-wrap">
                    <table className="data-table compare-table">
                      <thead>
                        <tr>
                          <th scope="col" />
                          {found.map((r) => (
                            <th key={r.team.id} scope="col" className="num">
                              <TeamLink team={{ name: r.team.number }} />
                              <span className="compare-sub">
                                <Zh text={r.team.team_name} />
                              </span>
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {line(
                          'Points added',
                          (r) => r.rating?.pointsAdded ?? null,
                          (r) =>
                            r.rating ? (
                              <>
                                ≈ {Math.round(r.rating.pointsAdded)}
                                <span className="compare-sub">
                                  {Math.round(Math.max(0, r.rating.low))}–
                                  {Math.round(r.rating.high)}
                                </span>
                              </>
                            ) : (
                              '—'
                            ),
                        )}
                        {line(
                          'Events',
                          (r) => r.events,
                          (r) => r.events,
                        )}
                        {line(
                          'Best skills',
                          (r) => r.bestSkills,
                          (r) => r.bestSkills ?? '—',
                        )}
                        {line(
                          'Driver skills',
                          (r) => r.driver,
                          (r) => r.driver ?? '—',
                        )}
                        {line(
                          'Programming skills',
                          (r) => r.programming,
                          (r) => r.programming ?? '—',
                        )}
                        {line(
                          'World skills rank',
                          (r) => r.worldRank,
                          (r) => (r.worldRank ? `#${r.worldRank}` : '—'),
                          true,
                        )}
                        {line('TeamWork average', (r) => r.avg)}
                        {line(
                          'TeamWork high',
                          (r) => r.high,
                          (r) => fmt(r.high),
                        )}
                        {line(
                          'Awards',
                          (r) => r.awards,
                          (r) => r.awards,
                        )}
                        {line(
                          'My rating',
                          (r) => overall(notes[r.team.number]),
                          (r) => {
                            const o = overall(notes[r.team.number]);
                            return o == null ? (
                              '—'
                            ) : (
                              <Stars value={o} label={`Rating for ${r.team.number}`} />
                            );
                          },
                        )}
                      </tbody>
                    </table>
                  </div>
                )}
              </>
            );
          }}
        </Status>
      )}
    </>
  );
}
