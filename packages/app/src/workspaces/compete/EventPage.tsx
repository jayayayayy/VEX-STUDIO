import { Fragment, useContext, useMemo, useState } from 'react';
import {
  eventDates,
  eventPageUrl,
  isEventLive,
  isPlayed,
  isUpcoming,
  movement,
  type Movement,
  placeOf,
  skillsStandings,
  sortMatches,
  teamworkOf,
  championForecast,
  DEFAULT_MATCHES_PER_TEAM,
  darkHorses,
  insights,
  qualificationSummaries,
  excellenceEligibility,
  hasGradeExcellence,
  DEFAULT_EXCELLENCE_SHARE,
  type Award,
  type SkillsStanding,
  type EligibilityGroup,
  type EligibilityRow,
  type ChampionForecast,
  type DarkHorse,
  type Contribution,
  type Insights,
  type Event,
  type Match,
  type QualSummary,
  type Ranking,
  type Skill,
  type Team,
} from '@viq/vex-events';
import { Icon } from '../../shell/Icon';
import { openDocs } from '../../state/actions';
import { useApp } from '../../state/store';
import { Agenda } from './Agenda';
import { Zh } from './Zh';
import { events, setRouteTab, useLoad, useSeasonSkills } from './data';
import {
  AwardList,
  ExportCsv,
  MatchTable,
  OrgLink,
  RankCell,
  Stars,
  StatTile,
  Status,
  Tabs,
  TeamLink,
  TeamNames,
  fmt,
  timeOf,
  useSort,
  Collapse,
  HelpButton,
} from './ui';
import { RATINGS, overall, useScouting } from './scouting';
import { NextCheck, useLiveRefresh } from './live';
import { SegmentIndicator } from '../../shell/SegmentIndicator';

// ── Event page ──────────────────────────────────────────────────────────────

type EventTab =
  'rankings' | 'agenda' | 'matches' | 'predictions' | 'excellence' | 'skills' | 'teams' | 'awards';

export function EventPage({ id }: { id: number }) {
  const res = useLoad(`event:${id}`, () => events.event(id));
  return <Status res={res}>{(e) => <EventDetail event={e} />}</Status>;
}

function EventDetail({ event: e }: { event: Event }) {
  const divisions = e.divisions ?? [];
  const [division, setDivision] = useState(divisions[0]?.id ?? 1);
  const routeTab = useApp((s) => ('tab' in s.compete.route ? s.compete.route.tab : undefined));
  const tab: EventTab = (
    [
      'rankings',
      'agenda',
      'matches',
      'predictions',
      'excellence',
      'skills',
      'teams',
      'awards',
    ] as string[]
  ).includes(routeTab ?? '')
    ? (routeTab as EventTab)
    : 'rankings';
  const setTab = (t: EventTab) => setRouteTab(t);
  const mine = useApp((s) => s.settings.myTeams);
  const data = useLoad(`event-data:${e.id}:${division}`, async () => {
    const [teams, matches, rankings, finalists, skills, awards] = await Promise.all([
      events.eventTeams(e.id),
      events.divisionMatches(e.id, division),
      events.divisionRankings(e.id, division),
      events.finalistRankings(e.id, division).catch(() => [] as Ranking[]),
      events.eventSkills(e.id),
      events.eventAwards(e.id),
    ]);
    return { teams, matches: sortMatches(matches), rankings, finalists, skills, awards };
  });
  const upcoming = isUpcoming(e);
  const onNow = isEventLive(e, data.data?.matches);
  const [live, setLive] = useState(true);
  // Only this event's lists are asked for again; the large season lists stay cached.
  const poll = data.poll;
  const due = useLiveRefresh(onNow && live, () => {
    events.forgetEvent(e.id);
    poll();
  });
  // Season skills give predictions a starting point (see insights()). The
  // lists are large and change slowly, so they load after the event data and
  // predictions improve when they arrive.
  const season = e.season?.id;
  const seasonSkills = useSeasonSkills(season);
  const skillsMap = useMemo(() => {
    if (!data.data) return null;
    // Best of the season list and this event's own skills runs.
    const skills = new Map(seasonSkills.data);
    for (const s of skillsStandings(data.data.skills)) {
      skills.set(s.team.id, Math.max(skills.get(s.team.id) ?? 0, s.combined));
    }
    return skills;
  }, [data.data, seasonSkills.data]);
  const ins = useMemo(
    () => (data.data && skillsMap ? insights(data.data.matches, { skills: skillsMap }) : null),
    [data.data, skillsMap],
  );
  const progress = useMemo(() => progressOf(data.data?.matches ?? []), [data.data]);
  const moves = useMovement(ins, progress.played, `${e.id}:${division}`);
  const forecast = useMemo(
    () =>
      data.data && skillsMap
        ? championForecast(data.data.matches, {
            skills: skillsMap,
            teams: data.data.teams.map((t) => ({ id: t.id, name: t.number, code: null })),
          })
        : null,
    [data.data, skillsMap],
  );
  // Before an event has rankings: its registered teams, best season skills first.
  const projected = useMemo(() => {
    if (!data.data || !skillsMap || data.data.rankings.length > 0) return [];
    return data.data.teams
      .flatMap((t) => (skillsMap.has(t.id) ? [{ team: t, skills: skillsMap.get(t.id)! }] : []))
      .sort((a, b) => b.skills - a.skills)
      .slice(0, 25);
  }, [data.data, skillsMap]);
  const horses = useMemo(
    () => (data.data && skillsMap ? darkHorses(data.data.matches, { skills: skillsMap }) : []),
    [data.data, skillsMap],
  );
  return (
    <>
      <header className="event-hero">
        <div className="event-hero-main">
          <div className="chip-row">
            <span className={`status-chip ${onNow ? 'live' : upcoming ? 'soon' : 'done'}`}>
              {onNow ? 'Today' : upcoming ? 'Upcoming' : 'Finished'}
            </span>
            {e.level && e.level !== 'Other' && <span className="status-chip level">{e.level}</span>}
            <span className="muted small mono">{e.sku}</span>
          </div>
          <h1 className="large-title event-title">
            <Zh text={e.name} />
          </h1>
          <p className="muted event-where">
            <span>
              <Icon name="calendar" size={13} /> {eventDates(e)}
            </span>
            <span>
              <Icon name="place" size={13} />{' '}
              {[e.location?.venue, placeOf(e.location)].filter(Boolean).join(', ')}
            </span>
          </p>
        </div>
        <div className="row-actions">
          {onNow && (
            <label className="live-toggle" title="Get new results every minute">
              <input type="checkbox" checked={live} onChange={(ev) => setLive(ev.target.checked)} />
              <span className={live ? 'live-dot on' : 'live-dot'} aria-hidden="true" /> Live
            </label>
          )}
          {data.updatedAt && (
            <span className="muted small updated" aria-live="polite">
              {data.refreshing
                ? 'Refreshing…'
                : `Updated ${timeOf(new Date(data.updatedAt).toISOString())}`}
            </span>
          )}
          {!data.refreshing && <NextCheck due={due} />}
          <button
            className={data.refreshing ? 'btn refreshing' : 'btn'}
            onClick={data.reload}
            disabled={data.refreshing}
            title="Get the latest results"
          >
            <Icon name="refresh" size={14} /> Refresh
          </button>
          <button className="btn" onClick={() => openDocs(eventPageUrl(e.sku))}>
            VEX Events <Icon name="external" size={13} />
          </button>
        </div>
      </header>
      {divisions.length > 1 && (
        <label className="division-pick">
          <span className="muted">Division</span>
          <select value={division} onChange={(ev) => setDivision(Number(ev.target.value))}>
            {divisions.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <Status res={data}>
        {(d) => (
          <TeamNames.Provider value={namesOf(d.teams)}>
            <EventBody
              d={d}
              e={e}
              tab={tab}
              setTab={setTab}
              mine={mine}
              ins={ins}
              forecast={forecast}
              projected={projected}
              horses={horses}
              upcoming={upcoming}
              progress={progress}
              moves={moves}
              live={onNow && live}
            />
          </TeamNames.Provider>
        )}
      </Status>
    </>
  );
}

const namesCache = new WeakMap<Team[], Map<string, string>>();
/** Number → name for an event's teams; cached per list so the context value is stable. */
function namesOf(teams: Team[]): Map<string, string> {
  let m = namesCache.get(teams);
  if (!m) {
    m = new Map(teams.filter((t) => t.team_name).map((t) => [t.number, t.team_name!]));
    namesCache.set(teams, m);
  }
  return m;
}

function EventBody({
  d,
  e,
  tab,
  setTab,
  mine,
  ins,
  forecast,
  projected,
  horses,
  upcoming,
  progress,
  moves,
  live,
}: {
  d: EventData;
  e: Event;
  tab: EventTab;
  setTab: (t: EventTab) => void;
  mine: string[];
  ins: Insights | null;
  forecast: ChampionForecast | null;
  projected: { team: Team; skills: number }[];
  horses: DarkHorse[];
  upcoming: boolean;
  progress: Progress;
  moves: Moves;
  live: boolean;
}) {
  const myMatches = d.matches.filter((m) => teamworkOf(m).teams.some((t) => mine.includes(t.name)));
  return (
    <>
      <EventStats d={d} />
      {ins && <NextUp matches={d.matches} mine={mine} predict={ins.predict} />}
      {upcoming && d.matches.length === 0 && (
        <p className="compete-note">
          This event has not started. {d.teams.length} teams are registered so far.
        </p>
      )}
      <Tabs<EventTab>
        label="Event details"
        value={tab}
        onChange={setTab}
        tabs={[
          ['rankings', 'Rankings'],
          ['agenda', 'Agenda'],
          ['matches', `Matches (${d.matches.length})`],
          ['predictions', 'Predictions'],
          ['excellence', 'Excellence'],
          ['skills', 'Skills'],
          ['teams', `Teams (${d.teams.length})`],
          ['awards', `Awards (${d.awards.length})`],
        ]}
      />
      <div className="tab-panel" key={tab}>
        {tab === 'rankings' && (
          <Rankings
            rankings={d.rankings}
            finalists={d.finalists}
            eventName={e.name}
            matches={d.matches}
            projected={projected}
          />
        )}
        {tab === 'agenda' && (
          <Agenda
            eventSku={e.sku}
            matches={d.matches}
            teams={d.teams}
            mine={mine}
            predict={ins?.predict}
          />
        )}
        {tab === 'matches' &&
          (d.matches.length === 0 ? (
            <p className="muted compete-empty">No matches have been scheduled yet.</p>
          ) : (
            <>
              {myMatches.length > 0 && myMatches.length < d.matches.length && (
                <section className="match-group">
                  <h3 className="group-heading">My teams</h3>
                  <MatchTable matches={myMatches} predict={ins?.predict} />
                </section>
              )}
              <section className="match-group">
                <div className="table-head">
                  {myMatches.length > 0 && <h3 className="group-heading">All matches</h3>}
                  <span className="spacer" />
                  <ExportCsv name={`${e.sku} matches`} rows={() => matchRows(d.matches)} />
                </div>
                <MatchTable matches={d.matches} predict={ins?.predict} />
              </section>
            </>
          ))}
        {tab === 'predictions' && <ProgressStrip progress={progress} moves={moves} live={live} />}
        {tab === 'predictions' &&
          (ins && ins.contributions.length > 0 ? (
            <Predictions
              ins={ins}
              eventName={e.sku}
              forecast={forecast}
              horses={horses}
              moves={moves.byTeam}
            />
          ) : forecast ? (
            <Champions forecast={forecast} />
          ) : (
            <p className="muted compete-empty">
              Predictions appear once teams have season skills scores or matches have been played.
            </p>
          ))}
        {tab === 'excellence' && (
          <ExcellenceTab
            rankings={d.rankings}
            skills={d.skills}
            teams={d.teams}
            awards={d.awards}
            eventName={e.sku}
          />
        )}
        {tab === 'skills' && <SkillsTable skills={d.skills} eventName={e.sku} />}
        {tab === 'teams' && (
          <TeamTable teams={d.teams} contributions={ins?.contributions ?? []} eventName={e.sku} />
        )}
        {tab === 'awards' && <AwardList awards={d.awards} />}
      </div>
    </>
  );
}

/**
 * One team's qualification matches at this event. VEX IQ drops a team's lowest score for every
 * four matches it has played, so a team with 4 to 7 matches has one left out of its average and
 * one with 8 has two. The listed average is the one VEX Events shows.
 */
function QualDetail({ q, listed }: { q: QualSummary; listed: Ranking }) {
  const matches = q.entries;
  const differs = listed.total_points != null && Math.abs(q.total - listed.total_points) > 0.5;
  return (
    <div className="rank-detail-body">
      <p className="rank-detail-sum">
        <strong>{q.played}</strong> played · <strong>{q.dropped}</strong> dropped ·{' '}
        <strong>{q.counted}</strong> counted · average of the counted{' '}
        <strong>{fmt(q.average, 1)}</strong>
        {q.dropped > 0 && (
          <span className="muted">
            {' '}
            (with the dropped: {fmt(matches.reduce((n, m) => n + m.score, 0) / q.played, 1)})
          </span>
        )}
      </p>
      <ol className="rank-matches">
        {matches.map((m) => (
          <li key={m.matchId} className={m.dropped ? 'dropped' : undefined}>
            <span className="rank-match-name">{m.name}</span>
            <span className="muted">{m.partner ? `with ${m.partner}` : ''}</span>
            <strong className="num">{m.score}</strong>
            {m.dropped ? <span className="badge">Dropped</span> : <span />}
          </li>
        ))}
      </ol>
      {differs && (
        <p className="muted small">
          VEX Events lists a total of {fmt(listed.total_points)}, which differs from the{' '}
          {fmt(q.total)} worked out here; the event may count matches differently.
        </p>
      )}
    </div>
  );
}

function Rankings({
  rankings,
  finalists,
  eventName,
  matches,
  projected,
}: {
  rankings: Ranking[];
  finalists: Ranking[];
  eventName: string;
  matches: Match[];
  projected: { team: Team; skills: number }[];
}) {
  const [which, setWhich] = useState<'quals' | 'finals'>('quals');
  const [open, setOpen] = useState<ReadonlySet<number>>(new Set());
  // Each team's qualification matches, with the lowest scores marked as dropped.
  const quals = useMemo(() => {
    const out = new Map<number, QualSummary>();
    for (const r of rankings) {
      const s = qualificationSummaries(matches, r.team.id, r.team.name)[0];
      if (s) out.set(r.team.id, s);
    }
    return out;
  }, [rankings, matches]);
  const toggle = (id: number) =>
    setOpen((cur) => {
      const next = new Set(cur);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  const names = useContext(TeamNames);
  const list = which === 'finals' ? finalists : rankings;
  const { sorted, th } = useSort<Ranking, 'rank' | 'team' | 'avg' | 'high' | 'total'>(
    list,
    (r, k) =>
      k === 'rank'
        ? r.rank
        : k === 'team'
          ? r.team.name
          : k === 'avg'
            ? r.average_points
            : k === 'high'
              ? r.high_score
              : r.total_points,
    { key: 'rank', dir: 'asc' },
  );
  return (
    <>
      <div className="table-head">
        {finalists.length > 0 && (
          <div className="segmented compete-subtabs" role="tablist" aria-label="Ranking round">
            <SegmentIndicator />
            {(
              [
                ['quals', 'Qualification'],
                ['finals', 'Finals'],
              ] as const
            ).map(([id, text]) => (
              <button
                key={id}
                role="tab"
                aria-selected={which === id}
                className={which === id ? 'segment on' : 'segment'}
                onClick={() => setWhich(id)}
              >
                {text}
              </button>
            ))}
          </div>
        )}
        <span className="spacer" />
        {list.length > 0 && (
          <ExportCsv
            name={`${eventName} ${which === 'finals' ? 'finals' : 'rankings'}`}
            rows={() => [
              ['Rank', 'Team', 'Name', 'Average', 'High', 'Total'],
              ...list.map((r) => [
                r.rank,
                r.team.name,
                names.get(r.team.name) ?? '',
                r.average_points,
                r.high_score,
                r.total_points,
              ]),
            ]}
          />
        )}
      </div>
      {list.length === 0 ? (
        <>
          <p className="muted compete-empty">No rankings yet.</p>
          {projected.length > 0 && <ProjectedOrder projected={projected} />}
        </>
      ) : (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                {th('rank', 'Rank', { num: true, first: 'asc' })}
                {th('team', 'Team')}
                {which === 'quals' ? (
                  <>
                    {th('avg', 'Average', { num: true })}
                    {th('high', 'High', { num: true })}
                    {th('total', 'Total', { num: true })}
                    <th scope="col" className="num">
                      Matches
                    </th>
                  </>
                ) : (
                  th('high', 'Finals score', { num: true })
                )}
              </tr>
            </thead>
            <tbody>
              {sorted.map((r, i) => {
                const q = which === 'quals' ? quals.get(r.team.id) : undefined;
                const isOpen = open.has(r.team.id);
                return (
                  <Fragment key={`${r.team.id}-${i}`}>
                    <tr>
                      <RankCell rank={r.rank} />
                      <td>
                        <TeamLink team={r.team} named />
                      </td>
                      {which === 'quals' ? (
                        <>
                          <td className="num strong">{fmt(r.average_points, 1)}</td>
                          <td className="num">{fmt(r.high_score)}</td>
                          <td className="num">{fmt(r.total_points)}</td>
                          <td className="num">
                            {q ? (
                              <button
                                className="rank-expand"
                                aria-expanded={isOpen}
                                aria-label={`${isOpen ? 'Hide' : 'Show'} the matches of ${r.team.name}`}
                                onClick={() => toggle(r.team.id)}
                              >
                                {q.played}
                                {q.dropped > 0 && (
                                  <span className="muted small"> · {q.dropped} dropped</span>
                                )}
                                <Icon name="chevronDown" size={14} />
                              </button>
                            ) : (
                              <span className="muted">—</span>
                            )}
                          </td>
                        </>
                      ) : (
                        <td className="num strong">{fmt(r.high_score)}</td>
                      )}
                    </tr>
                    {q && isOpen && (
                      <tr className="rank-detail">
                        <td colSpan={6}>
                          <QualDetail q={q} listed={r} />
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

function SkillsTable({ skills, eventName }: { skills: Skill[]; eventName: string }) {
  const rows = useMemo(() => skillsStandings(skills), [skills]);
  const { sorted, th } = useSort<
    SkillsStanding,
    'rank' | 'team' | 'driver' | 'programming' | 'combined'
  >(rows, (r, k) => (k === 'team' ? r.team.name : r[k]), { key: 'rank', dir: 'asc' });
  if (rows.length === 0) return <p className="muted compete-empty">No skills runs yet.</p>;
  return (
    <>
      <div className="table-head">
        <span className="spacer" />
        <ExportCsv
          name={`${eventName} skills`}
          rows={() => [
            ['Rank', 'Team', 'Driver', 'Programming', 'Combined'],
            ...rows.map((r) => [r.rank, r.team.name, r.driver, r.programming, r.combined]),
          ]}
        />
      </div>
      <div className="table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              {th('rank', 'Rank', { num: true, first: 'asc' })}
              {th('team', 'Team')}
              {th('driver', 'Driver', { num: true })}
              {th('programming', 'Programming', { num: true })}
              {th('combined', 'Combined', { num: true })}
            </tr>
          </thead>
          <tbody>
            {sorted.map((r) => (
              <tr key={r.team.id}>
                <RankCell rank={r.rank} />
                <td>
                  <TeamLink team={r.team} named />
                </td>
                <td className="num">{r.driver}</td>
                <td className="num">{r.programming}</td>
                <td className="num strong">{r.combined}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="muted small table-note">
          Best driver plus best programming score. Ties go to the higher programming score, then the
          higher driver score.
        </p>
      </div>
    </>
  );
}

function TeamTable({
  teams,
  contributions,
  eventName,
}: {
  teams: Team[];
  contributions: Contribution[];
  eventName: string;
}) {
  const notes = useScouting((st) => st.notes);
  const byTeam = new Map(contributions.map((c) => [c.team.name, c.contribution]));
  const sorted = [...teams].sort((a, b) =>
    a.number.localeCompare(b.number, undefined, { numeric: true }),
  );
  if (sorted.length === 0) return <p className="muted compete-empty">No teams registered yet.</p>;
  return (
    <>
      <div className="table-head">
        <span className="spacer" />
        <ExportCsv
          name={`${eventName} teams and scouting`}
          rows={() => [
            [
              'Team',
              'Name',
              'Organization',
              'Place',
              'Grade',
              'Contribution',
              ...RATINGS.map(([, l]) => l),
              'Tags',
              'Notes',
            ],
            ...sorted.map((t) => {
              const n = notes[t.number];
              const c = byTeam.get(t.number);
              return [
                t.number,
                t.team_name,
                t.organization,
                placeOf(t.location),
                t.grade,
                c == null ? '' : c.toFixed(1),
                ...RATINGS.map(([id]) => (n?.ratings[id] ? n.ratings[id] : '')),
                n?.tags.join('; ') ?? '',
                n?.notes ?? '',
              ];
            }),
          ]}
        />
      </div>
      <div className="table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th scope="col">Team</th>
              <th scope="col">Name</th>
              <th scope="col">Organization</th>
              <th scope="col">Grade</th>
              <th scope="col" className="num" title="Estimated points added per TeamWork match">
                Contribution
              </th>
              <th scope="col">My rating</th>
            </tr>
          </thead>
          <tbody>
            {sorted.map((t) => {
              const c = byTeam.get(t.number);
              const o = overall(notes[t.number]);
              return (
                <tr key={t.id}>
                  <td>
                    <TeamLink team={{ name: t.number }} />
                  </td>
                  <td>
                    <Zh text={t.team_name} />
                  </td>
                  <td className="muted">
                    <OrgLink name={t.organization} />
                  </td>
                  <td className="muted">{t.grade?.replace(' School', '')}</td>
                  <td className="num">{c == null ? '—' : fmt(c, 1)}</td>
                  <td>
                    {o == null ? (
                      <span className="muted">—</span>
                    ) : (
                      <Stars value={o} label={`Rating for ${t.number}`} />
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}

/** A chance as a percentage that never claims certainty: more than 99% or less than 1% at the ends. */
const pct = (x: number) => (x < 0.005 ? '<1%' : x > 0.995 ? '>99%' : `${Math.round(x * 100)}%`);

/** Teams ranked below the top three whose partners held them back, or who have played little. */
function DarkHorses({ horses }: { horses: DarkHorse[] }) {
  const [help, setHelp] = useState(false);
  const ord = (n: number) =>
    `${n}${['th', 'st', 'nd', 'rd'][n % 100 > 10 && n % 100 < 14 ? 0 : n % 10 < 4 ? n % 10 : 0]}`;
  return (
    <section className="contenders horses" aria-label="Dark horses">
      <div className="contenders-head">
        <h3 className="group-heading">Dark horses</h3>
        <HelpButton open={help} onClick={() => setHelp(!help)} label="What is a dark horse?" />
      </div>
      <Collapse open={help}>
        <div className="insight-card">
          <p className="small">
            A dark horse is outside the top three by average score, but looks stronger than that
            once partners are taken into account, and still has a real chance of finishing in the
            top three. Either its partners were weaker than most, or it has played fewer than four
            matches so its estimate can still rise. A team helped by strong partners is not listed.
          </p>
          <p className="muted small">
            The average here is the plain average of the matches played, without dropped scores.
            Like the top 3, this is an estimate from the matches so far.
          </p>
        </div>
      </Collapse>
      {horses.length === 0 && (
        <p className="muted small">
          No dark horses right now. Teams show up here when their partners held them back or they
          have played little, and they still have a real chance at the top three.
        </p>
      )}
      <ol>
        {horses.map((h) => (
          <li key={h.team.id}>
            <span className="contender-place horse">↑</span>
            <span className="contender-team">
              <TeamLink team={h.team} named />
            </span>
            <span className="contender-chance">
              <strong>{pct(h.chanceTop3)}</strong>
              <span className="muted small"> top 3 chance</span>
            </span>
            <span className="muted small contender-why">
              {ord(h.placeByAverage)} by average, {ord(h.placeByStrength)} by strength
              {h.partnerAverage < h.fieldAverage
                ? ` · partners averaged ${fmt(h.partnerAverage, 0)} vs ${fmt(h.fieldAverage, 0)}`
                : ` · only ${h.played} played`}
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** Before an event has rankings: its teams in order of season skills, clearly not official. */
function ProjectedOrder({ projected }: { projected: { team: Team; skills: number }[] }) {
  return (
    <section className="projected" aria-label="Expected order">
      <h3 className="group-heading">Expected order</h3>
      <p className="muted small">
        Not official: the registered teams by season skills score, until the first matches are
        played. Rankings replace this as soon as there are results.
      </p>
      <div className="table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th scope="col" className="num">
                #
              </th>
              <th scope="col">Team</th>
              <th scope="col" className="num">
                Season skills
              </th>
            </tr>
          </thead>
          <tbody>
            {projected.map((p, i) => (
              <tr key={p.team.id}>
                <td className="num">{i + 1}</td>
                <td>
                  <TeamLink team={{ id: p.team.id, name: p.team.number, code: null }} named />
                </td>
                <td className="num">{p.skills}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/** The alliances most likely to win the finals. The explanation is behind a "?" button. */
function Champions({ forecast }: { forecast: ChampionForecast | null }) {
  const [help, setHelp] = useState(false);
  if (!forecast || (forecast.alliances.length === 0 && forecast.topTeams.length === 0)) return null;
  const { alliances, scheduled, finalists, remaining } = forecast;
  if (forecast.basis === 'skills') {
    return (
      <section className="contenders" aria-label="Teams to watch">
        <div className="contenders-head">
          <h3 className="group-heading">Teams to watch</h3>
          <HelpButton open={help} onClick={() => setHelp(!help)} label="How is this worked out?" />
        </div>
        <Collapse open={help}>
          <div className="insight-card">
            <p className="small">
              No match has been played yet, so this rests on each team’s season skills score. The
              event is replayed 2,000 times with random partners ({DEFAULT_MATCHES_PER_TEAM}{' '}
              qualification matches each), teams are ranked, the top ones are paired into finals
              alliances (1st with 2nd, 3rd with 4th, and so on) and the best alliance wins. The
              chance is how often a team was on the winning alliance.
            </p>
            <p className="muted small">
              Checked on 32 finished 2026–27 events with every match hidden: at least one champion
              was among the six teams listed in 88% of them (picking six teams at random would
              manage about 35%), and both champions in 47%. Skills are a rough guide, so it cannot
              name the winning pair. Teams with no season skills score are left out, since nothing
              is known about them. It gets much sharper once matches are played.
            </p>
          </div>
        </Collapse>
        <ol>
          {forecast.topTeams.map((t, i) => (
            <li key={t.team.id}>
              <span className="contender-place">{i + 1}</span>
              <span className="contender-team">
                <TeamLink team={t.team} named />
              </span>
              <span className="contender-chance">
                <strong>{pct(t.chance)}</strong>
                <span className="muted small"> to be on the winning alliance</span>
              </span>
            </li>
          ))}
        </ol>
      </section>
    );
  }
  return (
    <section className="contenders" aria-label="Likely champions">
      <div className="contenders-head">
        <h3 className="group-heading">Likely champions</h3>
        <HelpButton open={help} onClick={() => setHelp(!help)} label="How is this worked out?" />
      </div>
      <Collapse open={help}>
        <div className="insight-card">
          <p className="small">
            The Teamwork Champions are the finals alliance with the highest score, and finals
            alliances are formed from the qualification ranking: 1st with 2nd, 3rd with 4th, and so
            on. So the champion is the best <em>pair</em>, and who is paired depends on how the
            ranking ends.
          </p>
          <p className="small">
            {scheduled
              ? 'The finals alliances are already set, so only the finals scores are replayed.'
              : `The rest of the event is replayed 2,000 times: the ${remaining} qualification matches still to play get scores from each team’s estimated level, teams are ranked with their lowest scores dropped, the top ${finalists * 2} are paired by rank into ${finalists} alliances (assumed, until the event sets the number), and the best alliance wins.`}{' '}
            The chances are how often each alliance won.
          </p>
          <p className="muted small">
            Checked on 37 finished 2026–27 events, with the last quarter of qualification hidden:
            the real champion alliance was the top pick 57% of the time and among the top three 70%
            of the time, and at least one of the champions was on those three alliances 89% of the
            time. Chances are kept modest on purpose while there is qualification left to play, and
            more so the more of it remains, because a single finals match has a lot of luck in it;
            in those tests they ran a little lower than what actually happened. It knows nothing
            about robot changes or breakdowns, and it is least sure early in an event.
          </p>
        </div>
      </Collapse>
      <ol>
        {alliances.map((a, i) => (
          <li key={a.teams.map((t) => t.id).join('-')}>
            <span className="contender-place">{i + 1}</span>
            <span className="contender-team">
              {a.teams.map((t, j) => (
                <span key={t.id}>
                  {j > 0 && <span className="muted"> + </span>}
                  <TeamLink team={t} />
                </span>
              ))}
            </span>
            <span className="contender-chance">
              <strong>{pct(a.chanceWin)}</strong>
              <span className="muted small">
                {' '}
                to win
                {scheduled
                  ? ''
                  : remaining === 0
                    ? ' · paired'
                    : ` · ${pct(a.chanceFormed)} to be paired`}
              </span>
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}

function Predictions({
  ins,
  eventName,
  forecast,
  horses,
  moves,
}: {
  ins: Insights;
  eventName: string;
  forecast: ChampionForecast | null;
  horses: DarkHorse[];
  moves: Map<number, Movement>;
}) {
  const [help, setHelp] = useState(false);
  const c = ins.contributions;
  if (c.length === 0)
    return (
      <p className="muted compete-empty">
        Predictions appear once TeamWork matches have been played.
      </p>
    );
  const avg = c.reduce((s, x) => s + x.average, 0) / c.length;
  return (
    <>
      <Champions forecast={forecast} />
      <DarkHorses horses={horses.slice(0, 3)} />
      <section className="contribution" aria-label="Contribution">
        <div className="contenders-head contribution-head">
          <h3 className="group-heading">Contribution</h3>
          <HelpButton
            open={help}
            onClick={() => setHelp(!help)}
            label="How are contributions worked out?"
          />
          <span className="spacer" />
          <ExportCsv
            name={`${eventName} contributions`}
            rows={() => [
              ['Rank', 'Team', 'Contribution', 'Average score', 'Matches'],
              ...c.map((x, i) => [
                i + 1,
                x.team.name,
                x.contribution.toFixed(1),
                x.average.toFixed(1),
                x.played,
              ]),
            ]}
          />
        </div>
        <Collapse open={help}>
          <div className="insight-card">
            <p>
              <strong>Contribution</strong> estimates how many points each team adds to a TeamWork
              match. Two teams’ contributions added together give the expected score of their match.
            </p>
            <p className="muted small">
              {ins.usesSkills
                ? 'Each team starts from what its season skills score suggests, and every match it plays here moves the estimate towards its real results. Teams that have not played yet are predicted from skills alone.'
                : 'Worked out from the matches played here so far. Teams with only a match or two stay close to average until they have played more. Season skills will be used once enough teams with skills scores have played.'}
            </p>
            {ins.accuracy ? (
              <p className="muted small">
                How good is it? Predicting each of {ins.accuracy.matches} played matches without
                looking at its result, the estimate was off by{' '}
                <strong>{fmt(ins.accuracy.meanError, 1)}</strong> points on average. Always guessing
                the event’s average score would be off by {fmt(ins.accuracy.baselineError, 1)}. It
                gets better as more matches are played.
              </p>
            ) : (
              <p className="muted small">
                Too few matches have been played to measure accuracy yet.
              </p>
            )}
            <p className="muted small">
              Every match counts the same, whether it was played first or last. A team’s estimate
              moves as more of its matches come in, but newer matches are not given extra weight.
            </p>
          </div>
        </Collapse>
        <div className="table-wrap">
          <table className={moves.size > 0 ? 'data-table with-change' : 'data-table'}>
            <thead>
              <tr>
                <th scope="col" className="num">
                  #
                </th>
                <th scope="col">Team</th>
                <th scope="col" className="num">
                  Contribution
                </th>
                {moves.size > 0 && <th scope="col">Change</th>}
                <th scope="col" className="bar-col" aria-hidden="true" />
                <th scope="col" className="num">
                  Average score
                </th>
                <th scope="col" className="num">
                  Matches
                </th>
              </tr>
            </thead>
            <tbody>
              {c.map((x, i) => (
                <tr key={x.team.id}>
                  <td className="num">{i + 1}</td>
                  <td>
                    <TeamLink team={x.team} named />
                  </td>
                  <td className="num strong">{fmt(x.contribution, 1)}</td>
                  {moves.size > 0 && (
                    <td>
                      <MoveBadge move={moves.get(x.team.id)} />
                    </td>
                  )}
                  <td className="bar-col" aria-hidden="true">
                    <span
                      className="bar"
                      style={{
                        width: `${Math.max(0, Math.min(100, (x.contribution / (c[0]!.contribution || 1)) * 100))}%`,
                      }}
                    />
                  </td>
                  <td className="num">{fmt(x.average, 1)}</td>
                  <td className="num">{x.played}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="muted small table-note">
            Average match score at this event: {fmt(avg, 1)}.
          </p>
        </div>
      </section>
    </>
  );
}

/** The next unplayed matches of the user's pinned teams, with expected scores. */
function NextUp({
  matches,
  mine,
  predict,
}: {
  matches: Match[];
  mine: string[];
  predict: (m: Match) => number | null;
}) {
  if (mine.length === 0) return null;
  const next = mine.flatMap((n) => {
    const m = matches.find((x) => !isPlayed(x) && teamworkOf(x).teams.some((t) => t.name === n));
    return m ? [{ n, m }] : [];
  });
  if (next.length === 0) return null;
  return (
    <section className="next-up" aria-label="Next matches for my teams">
      {next.map(({ n, m }) => {
        const partner = teamworkOf(m).teams.find((t) => t.name !== n);
        const exp = predict(m);
        return (
          <div key={n} className="next-card">
            <span className="eyebrow">Next for {n}</span>
            <span className="next-title">{m.name}</span>
            <span className="muted small">
              {[timeOf(m.scheduled), m.field].filter(Boolean).join(' · ')}
            </span>
            <span className="small">
              {partner ? (
                <>
                  With <TeamLink team={partner} />
                </>
              ) : (
                'Partner not set'
              )}
              {exp != null && <> · expected ≈ {Math.round(exp)}</>}
            </span>
          </div>
        );
      })}
    </section>
  );
}

function matchRows(matches: Match[]) {
  return [
    ['Match', 'Team 1', 'Team 2', 'Score', 'Field', 'Scheduled'],
    ...matches.map((m) => {
      const tw = teamworkOf(m);
      return [
        m.name,
        tw.teams[0]?.name,
        tw.teams[1]?.name,
        isPlayed(m) ? tw.score : '',
        m.field,
        m.scheduled,
      ];
    }),
  ];
}

interface Progress {
  played: number;
  total: number;
  /** The most recently played qualification match. */
  latest: Match | null;
}

function progressOf(matches: Match[]): Progress {
  const quals = matches.filter((m) => m.round === 2);
  const played = quals.filter((m) => isPlayed(m));
  const when = (m: Match) => Date.parse(m.started ?? m.scheduled ?? '') || 0;
  const latest = played.reduce<Match | null>(
    (best, m) => (!best || when(m) >= when(best) ? m : best),
    null,
  );
  return { played: played.length, total: quals.length, latest };
}

interface Moves {
  /** Change per team since before the newest results, empty until some arrive. */
  byTeam: Map<number, Movement>;
  /** Results that arrived in the last update that had any. */
  fresh: number;
}

/**
 * Remembers the estimates from before the newest results, so the page can show
 * who moved. It starts empty when the page opens or the division changes.
 */
function useMovement(ins: Insights | null, played: number, key: string): Moves {
  interface Snapshot {
    key: string;
    played: number;
    ins: Insights;
    now: Insights['contributions'];
    before: Insights['contributions'] | null;
    fresh: number;
  }
  const [snap, setSnap] = useState<Snapshot | null>(null);
  if (ins && (snap?.ins !== ins || snap.key !== key)) {
    const same = snap?.key === key ? snap : null;
    const arrived = same ? played - same.played : 0;
    setSnap({
      key,
      played,
      ins,
      now: ins.contributions,
      before: arrived > 0 ? same!.now : (same?.before ?? null),
      fresh: arrived > 0 ? arrived : (same?.fresh ?? 0),
    });
  }
  return useMemo(
    () => ({
      byTeam: snap?.key === key && snap.before ? movement(snap.before, snap.now) : new Map(),
      fresh: snap?.key === key ? snap.fresh : 0,
    }),
    [snap, key],
  );
}

/** What the predictions rest on right now. */
function ProgressStrip({
  progress,
  moves,
  live,
}: {
  progress: Progress;
  moves: Moves;
  live: boolean;
}) {
  const { played, total, latest } = progress;
  if (total === 0) return null;
  return (
    <div className="predict-progress" role="status" aria-label="What predictions are based on">
      <div className="predict-progress-text">
        <strong>
          {played} of {total}
        </strong>{' '}
        qualification matches counted
        {latest && (
          <span className="muted">
            {' '}
            · latest {latest.name}
            {latest.started ? ` at ${timeOf(latest.started)}` : ''}
          </span>
        )}
        {moves.fresh > 0 && (
          <span className="predict-fresh">
            {moves.fresh} new {moves.fresh === 1 ? 'result' : 'results'}
          </span>
        )}
        {live && played < total && <span className="muted"> · updates as results are posted</span>}
      </div>
      <div className="predict-track" aria-hidden="true">
        <span style={{ width: `${(played / total) * 100}%` }} />
      </div>
    </div>
  );
}

/** Places climbed or lost, with the change in estimated points under it. */
function MoveBadge({ move }: { move: Movement | undefined }) {
  if (!move) return <span className="muted small">new</span>;
  const { places, points } = move;
  const steady = places === 0;
  const up = places > 0;
  const label = steady
    ? 'Same place'
    : `${up ? 'Up' : 'Down'} ${Math.abs(places)} ${Math.abs(places) === 1 ? 'place' : 'places'}`;
  const change =
    Math.abs(points) < 0.05 ? null : `${points > 0 ? '+' : '−'}${fmt(Math.abs(points), 1)} pts`;
  return (
    <span className="move">
      <span className={steady ? 'muted' : up ? 'up' : 'down'} title={label}>
        <span aria-hidden="true">{steady ? '—' : `${up ? '▲' : '▼'} ${Math.abs(places)}`}</span>
        <span className="sr-only">{label}</span>
      </span>
      {change && <span className="muted small">{change}</span>}
    </span>
  );
}

interface EventData {
  teams: Team[];
  matches: Match[];
  rankings: Ranking[];
  finalists: Ranking[];
  skills: Skill[];
  awards: Award[];
}

/** The event at a glance: teams, matches played, best scores. */
function EventStats({ d }: { d: EventData }) {
  const quals = d.matches.filter((m) => m.round === 2);
  const played = quals.filter((m) => isPlayed(m));
  const scores = played.map((m) => teamworkOf(m).score ?? 0);
  const high = scores.length ? Math.max(...scores) : null;
  const highMatch = high == null ? null : played[scores.indexOf(high)];
  const top = skillsStandings(d.skills)[0];
  return (
    <dl className="stat-row">
      <StatTile label="Teams" value={d.teams.length} />
      <StatTile
        label="Matches played"
        value={quals.length ? `${played.length}` : '—'}
        sub={quals.length ? `of ${quals.length} qualification matches` : 'Not scheduled yet'}
      />
      <StatTile
        label="High score"
        value={fmt(high)}
        sub={
          highMatch
            ? teamworkOf(highMatch)
                .teams.map((t) => t.name)
                .join(' + ')
            : undefined
        }
      />
      <StatTile
        label="Average score"
        value={scores.length ? fmt(scores.reduce((a, b) => a + b, 0) / scores.length, 1) : '—'}
      />
      <StatTile label="Top skills" value={top ? top.combined : '—'} sub={top?.team.name} />
    </dl>
  );
}

const SHARES = [0.3, 0.4, 0.5];

/** Short labels for what keeps a team from being eligible. */
const MISS_LABEL: Record<string, string> = {
  'qualification ranking': 'Qualification',
  'Robot Skills ranking': 'Robot Skills',
  'autonomous coding ranking': 'Autonomous',
  'no autonomous coding score': 'No autonomous score',
};

/** Which teams meet the on-field requirements for the Excellence Award. */
function ExcellenceTab({
  rankings,
  skills,
  teams,
  awards,
  eventName,
}: {
  rankings: Ranking[];
  skills: Skill[];
  teams: Team[];
  awards: Award[];
  eventName: string;
}) {
  const [share, setShare] = useState(DEFAULT_EXCELLENCE_SHARE);
  const auto = hasGradeExcellence(awards);
  const [byGrade, setByGrade] = useState<boolean | null>(null);
  const grades = byGrade ?? auto;
  const groups = useMemo(
    () =>
      excellenceEligibility({
        rankings,
        skills,
        teams: teams.map((t) => ({ number: t.number, grade: t.grade })),
        awards,
        share,
        byGrade: grades,
      }),
    [rankings, skills, teams, awards, share, grades],
  );
  const pct = Math.round(share * 100);
  if (rankings.length === 0)
    return (
      <p className="muted compete-empty">
        Eligibility appears once qualification rankings are posted.
      </p>
    );
  return (
    <>
      <div className="insight-card">
        <p>
          To be considered for the <strong>Excellence Award</strong>, a team must finish in the top{' '}
          {pct}% of {grades ? 'its grade' : 'the event'} in <strong>all three</strong>:
          qualification rankings, Robot Skills rankings, and Autonomous Coding Skills rankings (with
          a score above zero). Judges then decide using the engineering notebook and interview,
          which are not in this data.
        </p>
        <p className="muted small">
          Based on the REC Foundation Guide to Judging (2025–26), the latest version we could
          confirm. The 2026–27 rules are published by the new competition organisation; check them
          with your event partner. Cut-offs are rounded up.
        </p>
        <div className="filters">
          <label className="check-field">
            Top
            <select
              value={share}
              onChange={(e) => setShare(Number(e.target.value))}
              aria-label="Share of teams"
            >
              {SHARES.map((s) => (
                <option key={s} value={s}>
                  {Math.round(s * 100)}%
                </option>
              ))}
            </select>
          </label>
          <label className="check-field">
            <input
              type="checkbox"
              checked={grades}
              onChange={(e) => setByGrade(e.target.checked)}
            />
            Count each grade separately{auto ? ' (this event has grade Excellence Awards)' : ''}
          </label>
        </div>
      </div>
      {groups.map((g) => (
        <ExcellenceGroup key={g.grade ?? 'all'} g={g} pct={pct} eventName={eventName} />
      ))}
    </>
  );
}

type ExKey = 'team' | 'qual' | 'skills' | 'auto' | 'status';

function ExcellenceGroup({
  g,
  pct,
  eventName,
}: {
  g: EligibilityGroup;
  pct: number;
  eventName: string;
}) {
  const eligible = g.rows.filter((r) => r.eligible);
  const { sorted, th } = useSort<EligibilityRow, ExKey>(
    g.rows,
    (r, k) =>
      k === 'team'
        ? r.team.name
        : k === 'qual'
          ? r.qualRank
          : k === 'skills'
            ? r.skillsRank
            : k === 'auto'
              ? r.autoRank
              : (r.eligible ? 0 : 10) + r.misses.length,
    { key: 'status', dir: 'asc' },
  );
  const cell = (rank: number | null, extra?: string) => {
    const ok = rank !== null && rank <= g.cutoff;
    return (
      <td className={ok ? 'num pass' : 'num fail'}>
        <span className="pf" aria-hidden="true">
          {ok ? '✓' : '✗'}
        </span>{' '}
        {rank ?? '—'}
        {extra && <span className="muted small"> {extra}</span>}
      </td>
    );
  };
  return (
    <section className="match-group">
      <div className="table-head">
        <h3 className="group-heading">
          {g.grade ?? 'All teams'}{' '}
          <span className="muted small">
            · top {pct}% = {g.cutoff} of {g.teams} teams · {eligible.length} eligible
          </span>
        </h3>
        <span className="spacer" />
        <ExportCsv
          name={`${eventName} excellence ${g.grade ?? 'all'}`}
          rows={() => [
            [
              'Team',
              'Grade',
              'Qualification',
              'Robot Skills',
              'Autonomous coding',
              'Eligible',
              'Missing',
            ],
            ...g.rows.map((r) => [
              r.team.name,
              r.grade,
              r.qualRank,
              r.skillsRank,
              r.autoRank,
              r.eligible ? 'yes' : 'no',
              r.misses.join('; '),
            ]),
          ]}
        />
      </div>
      <div className="table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              {th('team', 'Team')}
              {th('qual', 'Qualification', { num: true, first: 'asc' })}
              {th('skills', 'Robot Skills', { num: true, first: 'asc' })}
              {th('auto', 'Autonomous', { num: true, first: 'asc' })}
              {th('status', 'Status', { first: 'asc' })}
            </tr>
          </thead>
          <tbody>
            {sorted.map((r) => (
              <tr key={r.team.id} className={r.eligible ? 'row-eligible' : undefined}>
                <td>
                  <TeamLink team={r.team} named />
                  {g.winners.includes(r.team.name) && (
                    <span className="badge gold" title="Won the Excellence Award here">
                      <Icon name="trophy" size={11} /> Excellence
                    </span>
                  )}
                </td>
                {cell(r.qualRank)}
                {cell(r.skillsRank, `(${r.driver + r.programming})`)}
                {cell(r.autoRank, `(${r.programming})`)}
                <td>
                  {r.eligible ? (
                    <span className="status-chip ok">✓ Eligible</span>
                  ) : (
                    <span className="miss-list">
                      {r.misses.map((m) => (
                        <span key={m} className="miss">
                          {MISS_LABEL[m] ?? m}
                        </span>
                      ))}
                    </span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
