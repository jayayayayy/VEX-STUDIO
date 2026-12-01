import { useState } from 'react';
import { DROP_ONE_PER, droppedFor } from '@viq/vex-events';
import { openDocs } from '../../state/actions';
import { useSeason } from './data';
import { Tabs } from './ui';

/**
 * A short guide to how a VEX IQ event works, with links to the official rules.
 *
 * It keeps to short facts in our own words and does not copy point values, size limits,
 * penalties, pictures or wording from the Game Manual: VEX updates the manual during the
 * season, and its copyright notice does not allow copies. The Game Manual is the rulebook.
 */

/** The season these rules and links were written for (its years_start in the API). */
const RULES_SEASON_START = 2026;
const MANUAL = 'https://link.vex.com/docs/26-27/viqrc/game-manual';
const VERSIONS = 'https://www.vexrobotics.com/26-27-manuals';
const QNA = 'https://events.vex.com/VIQRC/2026-2027/QA';

type RulesTab = 'overview' | 'ranking' | 'skills' | 'words' | 'official';

/** "2026-2027: Level Up" → "Level Up". */
const gameName = (name: string) => name.split(':').pop()?.trim() || name;

function Fact({ value, label }: { value: string; label: string }) {
  return (
    <div className="rules-fact">
      <strong>{value}</strong>
      <span className="muted small">{label}</span>
    </div>
  );
}

export function Rules() {
  const { season, seasons } = useSeason();
  const [tab, setTab] = useState<RulesTab>('overview');
  const list = seasons.data ?? [];
  // The game's name comes from VEX Events; "Level Up" is only used until it has loaded.
  const covered = list.find((s) => s.years_start === RULES_SEASON_START);
  const game = covered ? gameName(covered.name) : 'Level Up';
  const years = `${RULES_SEASON_START}–${String(RULES_SEASON_START + 1).slice(2)}`;
  const viewing = list.find((s) => s.id === season);
  const elsewhere = Boolean(viewing && viewing.years_start !== RULES_SEASON_START);

  return (
    <>
      <header className="page-head">
        <div>
          <h1 className="large-title">Rules</h1>
          <p className="muted">
            How a VEX IQ event works, in short. {years}: {game}.
          </p>
        </div>
      </header>
      {elsewhere && viewing && (
        <p className="compete-note">
          You are looking at {viewing.years_start}–{String(viewing.years_end ?? '').slice(2)}. These
          rules are for {years}: {game}.
        </p>
      )}

      <div className="rules-facts" role="list" aria-label="At a glance">
        <Fact value="60 s" label="a Teamwork match" />
        <Fact value="2" label="robots in an alliance" />
        <Fact value="1" label="bean bag carried at a time" />
        <Fact value={`1 in ${DROP_ONE_PER}`} label="lowest scores dropped" />
      </div>

      <Tabs<RulesTab>
        label="Rules sections"
        value={tab}
        onChange={setTab}
        tabs={[
          ['overview', 'Overview'],
          ['ranking', 'Ranking'],
          ['skills', 'Skills'],
          ['words', 'Glossary'],
          ['official', 'Official rules'],
        ]}
      />
      <div className="tab-panel rules-panel" key={tab}>
        {tab === 'overview' && <Overview game={game} />}
        {tab === 'ranking' && <Ranking />}
        {tab === 'skills' && <Skills />}
        {tab === 'words' && <Glossary />}
        {tab === 'official' && <Official />}
      </div>
    </>
  );
}

function Overview({ game }: { game: string }) {
  return (
    <div className="rules-grid">
      <section className="rules-card" aria-label="A match in four steps">
        <h2 className="group-heading">A match in four steps</h2>
        <ol className="rules-steps">
          <li>
            <strong>Two robots join forces.</strong> Two teams form an alliance and share the field.
          </li>
          <li>
            <strong>60 seconds.</strong> Both robots score as much as they can before time runs out.
          </li>
          <li>
            <strong>Bean bags into goals.</strong> In {game}, the goals are at different heights and
            the higher ones are worth more.
          </li>
          <li>
            <strong>One shared score.</strong> Both teams get the alliance’s score, so a good
            partner matters as much as a good robot.
          </li>
        </ol>
      </section>
      <section className="rules-card" aria-label="Where the app shows this">
        <h2 className="group-heading">Where this shows up in the app</h2>
        <ul className="rules-list">
          <li>
            <strong>Rankings</strong> on an event page show every team’s average, with the dropped
            scores marked.
          </li>
          <li>
            <strong>Predictions</strong> estimate how many points each team adds to a match, and who
            is likely to finish on top.
          </li>
          <li>
            <strong>Agenda</strong> lists the match schedule, and your teams’ own day.
          </li>
          <li>
            <strong>Skills</strong> and <strong>World Skills</strong> show the solo runs.
          </li>
        </ul>
      </section>
    </div>
  );
}

function DropCalculator() {
  const [played, setPlayed] = useState(8);
  const n = Math.max(0, Math.min(40, Math.floor(played) || 0));
  const dropped = droppedFor(n);
  return (
    <div className="rules-calc" role="group" aria-label="Dropped scores calculator">
      <label>
        <span>Matches a team has played</span>
        <input
          type="number"
          min={0}
          max={40}
          value={played}
          onChange={(e) => setPlayed(Number(e.target.value))}
        />
      </label>
      <p className="rules-calc-out" aria-live="polite">
        <strong>{dropped}</strong> lowest {dropped === 1 ? 'score is' : 'scores are'} dropped, so{' '}
        <strong>{Math.max(0, n - dropped)}</strong> {n - dropped === 1 ? 'counts' : 'count'}.
      </p>
    </div>
  );
}

function Ranking() {
  return (
    <div className="rules-grid">
      <section className="rules-card wide" aria-label="From first match to champions">
        <h2 className="group-heading">From first match to champions</h2>
        <ol className="rules-timeline">
          <li>
            <strong>Qualification matches.</strong>
            <span>
              Every team plays several Teamwork matches. Partners are picked at random by the event
              software.
            </span>
          </li>
          <li>
            <strong>Ranking.</strong>
            <span>
              A team’s rank is the <em>average</em> of its Teamwork scores, after its lowest scores
              are dropped. Equal averages are separated by dropping the next-lowest score and
              comparing again.
            </span>
          </li>
          <li>
            <strong>Finals alliances.</strong>
            <span>
              At the end of qualification, teams pair up by rank: 1st with 2nd, 3rd with 4th, and so
              on. How many teams reach the finals is the organizer’s choice.
            </span>
          </li>
          <li>
            <strong>Finals.</strong>
            <span>
              Each alliance plays a finals match. The highest finals score wins the Teamwork
              Champions title.
            </span>
          </li>
        </ol>
      </section>
      <section className="rules-card" aria-label="Dropped scores">
        <h2 className="group-heading">Dropped scores</h2>
        <p className="muted small">
          One lowest score is dropped for every {DROP_ONE_PER} matches a team has played. This
          protects a team from one bad match, for example a robot that broke. Try it:
        </p>
        <DropCalculator />
      </section>
      <section className="rules-card" aria-label="Good to know">
        <h2 className="group-heading">Good to know</h2>
        <ul className="rules-list">
          <li>Teams are ranked within their own division when an event has more than one.</li>
          <li>
            An extra match marked with an asterisk on the schedule does not count towards ranking.
          </li>
          <li>
            Because the finals pair neighbours in the ranking, finishing high matters twice: for the
            seed and for who you play with.
          </li>
        </ul>
      </section>
    </div>
  );
}

function Skills() {
  return (
    <div className="rules-grid">
      <section className="rules-card" aria-label="Two kinds of run">
        <h2 className="group-heading">Two kinds of run</h2>
        <ul className="rules-list">
          <li>
            <strong>Driver skills.</strong> One robot, driven by the team, scores as much as it can.
          </li>
          <li>
            <strong>Programming skills.</strong> The robot runs on its own, with no one driving it.
          </li>
        </ul>
        <p className="muted small">
          Skills runs are separate from Teamwork matches, and a robot plays them alone.
        </p>
      </section>
      <section className="rules-card" aria-label="How a skills score is made">
        <h2 className="group-heading">How the skills score is made</h2>
        <p>
          A team’s skills score is its <strong>best driver score</strong> plus its{' '}
          <strong>best programming score</strong>. World Skills ranks teams by this number, and it
          counts towards awards such as Excellence.
        </p>
      </section>
    </div>
  );
}

const WORDS: [string, string][] = [
  ['Alliance', 'The two teams that play a Teamwork match together.'],
  ['Teamwork score', 'The one score an alliance earns in a match. Both teams get it.'],
  [
    'Qualification matches',
    'The matches that decide a team’s ranking, with partners picked at random.',
  ],
  ['Finals', 'The last matches of an event, played by alliances of the top-ranked teams.'],
  ['Dropped score', 'A low qualification score left out of a team’s average.'],
  ['Division', 'A group of teams ranked separately, at events big enough to need more than one.'],
  ['Skills', 'Solo runs (driver and programming) that are scored apart from matches.'],
  ['Contribution', 'This app’s estimate of the points a team adds to an alliance’s score.'],
];

function Glossary() {
  return (
    <section className="rules-card wide" aria-label="Glossary">
      <h2 className="group-heading">Glossary</h2>
      <dl className="rules-words">
        {WORDS.map(([term, text]) => (
          <div key={term}>
            <dt>{term}</dt>
            <dd className="muted">{text}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function Link({ url, title, note }: { url: string; title: string; note: string }) {
  return (
    <li>
      <button className="link-btn" onClick={() => openDocs(url)}>
        {title}
      </button>
      <span className="muted small">{note}</span>
    </li>
  );
}

function Official() {
  return (
    <div className="rules-grid">
      <section className="rules-card wide" aria-label="The official rules">
        <h2 className="group-heading">The rulebook is the Game Manual</h2>
        <p className="muted small">
          Point values, robot size limits, what is allowed and what is penalised are in the Game
          Manual. They are not copied here: VEX updates the manual during the season, and its
          copyright notice does not allow copies. Read the current version before a match. When the
          manual and this page differ, the manual is right.
        </p>
        <ul className="rules-links">
          <Link
            url={MANUAL}
            title="Game Manual"
            note="The rulebook for the 2026–27 VEX IQ Robotics Competition, always the latest version."
          />
          <Link
            url={VERSIONS}
            title="Manual versions and update dates"
            note="Which version is in force on which date."
          />
          <Link
            url={QNA}
            title="Official Q&A"
            note="VEX’s official answers to rules questions from teams."
          />
        </ul>
      </section>
      <section className="rules-card" aria-label="What to read first">
        <h2 className="group-heading">What to read first</h2>
        <ol className="rules-list numbered">
          <li>The Scoring and Specific Game Rules sections: how points are earned.</li>
          <li>The Robot Rules: what your robot may be, and inspection.</li>
          <li>The General Game Rules: how drive teams behave during a match.</li>
          <li>The Tournament Rules: how an event is run and teams are ranked.</li>
          <li>The Q&A, for rulings that clarify any of these.</li>
        </ol>
      </section>
      <section className="rules-card" aria-label="About this page">
        <h2 className="group-heading">About this page</h2>
        <p className="muted small">
          VEX IQ Studio is not affiliated with VEX Robotics or the REC Foundation. The game name
          comes from VEX Events; the short explanations here are written in our own words.
        </p>
      </section>
    </div>
  );
}
