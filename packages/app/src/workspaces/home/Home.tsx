import { useMemo, useState } from 'react';
import { TEMPLATES, previewOf, type ProjectSummary } from '@viq/project-core';
import { Icon } from '../../shell/Icon';
import { MenuButton } from '../../shell/Overlays';
import { CodePreview } from '../../shell/PythonCode';
import { TemplatePreview } from '../../shell/TemplatePreview';
import { isBlocksFile, isFlowFile, previewSource } from '../../program';
import { useFlip } from '../../shell/useFlip';
import {
  deleteProjectById,
  duplicateProjectById,
  exportProjectById,
  getPlatform,
  importProject,
  newProject,
  openContextMenu,
  openProject,
  renameProjectById,
  safely,
  setHomeFilter,
  sortByRecent,
  toggleFavorite,
} from '../../state/actions';
import { useApp, type MenuItem } from '../../state/store';

function formatWhen(iso: string): string {
  const then = new Date(iso);
  const mins = Math.round((Date.now() - then.getTime()) / 60_000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins} min ago`;
  const days = Math.floor(mins / 1440);
  if (days < 1)
    return `Today, ${then.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`;
  if (days < 2) return 'Yesterday';
  if (days < 7) return then.toLocaleDateString([], { weekday: 'long' });
  return then.toLocaleDateString([], { year: 'numeric', month: 'short', day: 'numeric' });
}

function projectMenu(id: string, favorite: boolean): MenuItem[] {
  return [
    { id: 'open', label: 'Open', icon: 'code', run: () => openProject(id) },
    {
      id: 'favorite',
      label: favorite ? 'Remove from Favorites' : 'Add to Favorites',
      icon: 'star',
      run: () => toggleFavorite(id),
    },
    {
      id: 'rename',
      label: 'Rename…',
      icon: 'edit',
      separated: true,
      run: () => renameProjectById(id),
    },
    { id: 'duplicate', label: 'Duplicate', icon: 'duplicate', run: () => duplicateProjectById(id) },
    { id: 'export', label: 'Export…', icon: 'download', run: () => exportProjectById(id) },
    {
      id: 'delete',
      label: 'Delete…',
      icon: 'trash',
      danger: true,
      separated: true,
      run: () => deleteProjectById(id),
    },
  ];
}

function ProjectTile({
  project,
  favorite,
  isOpen,
}: {
  project: ProjectSummary;
  favorite: boolean;
  isOpen: boolean;
}) {
  const { id, name } = project;
  const items = projectMenu(id, favorite);
  const leaving = useApp((s) => s.leavingProjects.includes(id));
  return (
    <li
      className={leaving ? 'tile leaving' : 'tile'}
      onContextMenu={(e) => {
        e.preventDefault();
        openContextMenu(e.clientX, e.clientY, `Actions for ${name}`, items);
      }}
    >
      <button
        className="tile-open"
        onClick={safely(() => openProject(id))}
        aria-label={`Open ${name}`}
      >
        <CodePreview code={project.preview} />
        <span className="tile-meta">
          <span className="tile-name">
            {name}
            {isBlocksFile(project.entryFile) && <span className="badge">Blocks</span>}
            {isFlowFile(project.entryFile) && <span className="badge">Flow</span>}
            {isOpen && <span className="badge accent">Open</span>}
          </span>
          <span className="tile-sub">
            {formatWhen(project.updatedAt)} · {project.fileCount}{' '}
            {project.fileCount === 1 ? 'file' : 'files'}
          </span>
        </span>
      </button>
      <button
        className={favorite ? 'tile-star on' : 'tile-star'}
        aria-label={favorite ? `Remove ${name} from Favorites` : `Add ${name} to Favorites`}
        aria-pressed={favorite}
        title={favorite ? 'Remove from Favorites' : 'Add to Favorites'}
        onClick={() => toggleFavorite(id)}
      >
        <Icon name="star" filled={favorite} size={14} />
      </button>
      <MenuButton className="tile-more" label={`More actions for ${name}`} items={items} />
    </li>
  );
}

/** The two ways to start: write Python, or snap blocks together. */
function StartCards() {
  return (
    <div className="start-cards">
      <button className="start-card" onClick={safely(() => newProject('empty'))}>
        <span className="start-icon python" aria-hidden="true">
          <Icon name="python" size={22} />
        </span>
        <span className="start-text">
          <span className="start-title">New Python Project</span>
          <span className="start-sub">Type code with completions, hints and error checks.</span>
        </span>
      </button>
      <button className="start-card" onClick={safely(() => newProject('blocks-empty'))}>
        <span className="start-icon blocks" aria-hidden="true">
          <Icon name="blocks" size={22} />
        </span>
        <span className="start-text">
          <span className="start-title">New Blocks Project</span>
          <span className="start-sub">Snap blocks together and see the Python they make.</span>
        </span>
      </button>
      <button className="start-card" onClick={safely(() => newProject('flow-empty'))}>
        <span className="start-icon flow" aria-hidden="true">
          <Icon name="flow" size={22} />
        </span>
        <span className="start-text">
          <span className="start-title">New Flow Project</span>
          <span className="start-sub">Connect steps on a canvas and see the Python they make.</span>
        </span>
      </button>
      <button className="start-card" onClick={safely(importProject)}>
        <span className="start-icon import" aria-hidden="true">
          <Icon name="upload" size={22} />
        </span>
        <span className="start-text">
          <span className="start-title">Import Project</span>
          <span className="start-sub">Open a .viqproj file, or a VEXcode .iqpython file.</span>
        </span>
      </button>
    </div>
  );
}

/** A shortcut back into the project you were last working on. */
function ContinueCard({ project }: { project: ProjectSummary }) {
  const isOpen = useApp((s) => s.project?.manifest.id === project.id);
  const activeFile = useApp((s) => (isOpen ? s.activeFile : null));
  return (
    <button className="continue-card" onClick={safely(() => openProject(project.id))}>
      <span className="continue-text">
        <span className="eyebrow">{isOpen ? 'Open now' : 'Pick up where you left off'}</span>
        <span className="continue-name">{project.name}</span>
        <span className="muted">
          {activeFile ?? project.entryFile} · edited {formatWhen(project.updatedAt).toLowerCase()}
        </span>
      </span>
      <span className="btn primary">
        {isOpen ? 'Back to Editor' : 'Continue'} <Icon name="arrow" size={14} />
      </span>
    </button>
  );
}

const TEMPLATE_KINDS: { label: string; note: string; match: (entry: string) => boolean }[] = [
  {
    label: 'Python',
    note: 'Write the code yourself.',
    match: (e) => !isBlocksFile(e) && !isFlowFile(e),
  },
  { label: 'Blocks', note: 'Snap blocks together.', match: isBlocksFile },
  { label: 'Flow chart', note: 'Connect steps on a canvas.', match: isFlowFile },
];

function TemplateStrip({ heading }: { heading: string }) {
  return (
    <section aria-labelledby="tpl-heading" className="section">
      <h2 id="tpl-heading" className="section-title">
        {heading}
      </h2>
      {TEMPLATE_KINDS.map((kind) => {
        const list = TEMPLATES.filter((t) => kind.match(t.entryFile));
        if (!list.length) return null;
        return (
          <div key={kind.label} className="template-group">
            <h3 className="template-kind">
              {kind.label} <span className="muted small">{kind.note}</span>
            </h3>
            <ul
              className={kind.label === 'Python' ? 'tiles templates' : 'tiles templates pictured'}
            >
              {list.map((t) => (
                <li key={t.id} className="tile template">
                  <button
                    className="tile-open"
                    onClick={safely(() => newProject(t.id))}
                    aria-label={`New project from ${t.name}`}
                  >
                    {kind.label === 'Python' ? (
                      <CodePreview
                        code={previewOf(previewSource(t.entryFile, t.files[t.entryFile] ?? ''), 6)}
                      />
                    ) : (
                      <TemplatePreview path={t.entryFile} text={t.files[t.entryFile] ?? ''} />
                    )}
                    <span className="tile-meta">
                      <span className="tile-name">
                        {t.name}
                        {kind.label !== 'Python' && <span className="badge">{kind.label}</span>}
                      </span>
                      <span className="tile-sub">{t.description}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </section>
  );
}

export function Main() {
  const projects = useApp((s) => s.projects);
  const loaded = useApp((s) => s.projectsLoaded);
  const favorites = useApp((s) => s.settings.favorites);
  const lastOpened = useApp((s) => s.settings.lastOpened);
  const filter = useApp((s) => s.homeFilter);
  const openId = useApp((s) => s.project?.manifest.id);
  const [query, setQuery] = useState('');

  const sorted = useMemo(() => sortByRecent(projects, lastOpened), [projects, lastOpened]);
  const scoped = filter === 'favorites' ? sorted.filter((p) => favorites.includes(p.id)) : sorted;
  const needle = query.trim().toLowerCase();
  const shown = needle ? scoped.filter((p) => p.name.toLowerCase().includes(needle)) : scoped;
  const tilesRef = useFlip<HTMLUListElement>(shown.map((p) => p.id).join(','));
  const title = filter === 'favorites' ? 'Favorites' : 'Projects';

  return (
    <div className="page wide">
      <header className="page-head">
        <div>
          <h1 className="large-title">{title}</h1>
          {loaded && (
            <p className="muted">
              {scoped.length} {scoped.length === 1 ? 'project' : 'projects'}
            </p>
          )}
        </div>
        {projects.length > 0 && (
          <input
            type="search"
            className="filter"
            placeholder="Filter by name"
            aria-label="Filter projects"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        )}
      </header>

      {!loaded ? (
        <ul className="tiles" aria-busy="true" aria-label="Loading projects">
          {[0, 1, 2].map((i) => (
            <li key={i} className="tile skeleton" />
          ))}
        </ul>
      ) : projects.length === 0 ? (
        <>
          <div className="empty-state">
            <h2 className="heading-title">Start your first robot program</h2>
            <p className="muted">
              Write Python, snap blocks together, or connect steps in a flow chart. Every project is
              a real VEX IQ program you can copy into VEXcode IQ to run on your robot.
            </p>
          </div>
          <StartCards />
          <TemplateStrip heading="Or start from an example" />
        </>
      ) : (
        <>
          {filter === 'all' && !needle && sorted[0] && <ContinueCard project={sorted[0]} />}
          {filter === 'all' && !needle && <StartCards />}
          <section aria-labelledby="projects-heading" className="section">
            <h2 id="projects-heading" className="section-title">
              {filter === 'favorites' ? 'Favorite projects' : 'All projects'}
            </h2>
            {shown.length === 0 ? (
              <p className="muted">
                {needle
                  ? `No projects match “${query}”.`
                  : 'No favorites yet. Choose Add to Favorites from a project’s menu to pin it here.'}
              </p>
            ) : (
              <ul className="tiles" ref={tilesRef}>
                {shown.map((p) => (
                  <ProjectTile
                    key={p.id}
                    project={p}
                    favorite={favorites.includes(p.id)}
                    isOpen={p.id === openId}
                  />
                ))}
              </ul>
            )}
          </section>
          {filter === 'all' && <TemplateStrip heading="Start from an example" />}
        </>
      )}

      <footer className="footnote">
        <p>{getPlatform().storageDescription}</p>
        <p>
          VEX IQ Studio is an independent open-source project, not affiliated with or endorsed by
          VEX Robotics or Innovation First. To run a program on a Brain, copy it into VEXcode IQ.
        </p>
      </footer>
    </div>
  );
}

export function Sidebar() {
  const filter = useApp((s) => s.homeFilter);
  const workspace = useApp((s) => s.workspace);
  const projects = useApp((s) => s.projects);
  const favorites = useApp((s) => s.settings.favorites);
  const lastOpened = useApp((s) => s.settings.lastOpened);
  const openId = useApp((s) => s.project?.manifest.id);
  const leavingIds = useApp((s) => s.leavingProjects);
  const recent = useMemo(
    () => sortByRecent(projects, lastOpened).slice(0, 5),
    [projects, lastOpened],
  );
  const favCount = projects.filter((p) => favorites.includes(p.id)).length;
  // Home itself is the full library, so only Favorites is listed here.
  const item = (id: 'favorites', label: string, icon: 'star', count: number) => (
    <button
      className="nav-item"
      aria-current={workspace === 'home' && filter === id ? 'true' : undefined}
      onClick={() => setHomeFilter(id)}
    >
      <Icon name={icon} />
      <span className="nav-label">{label}</span>
      <span className="nav-count">{count}</span>
    </button>
  );
  return (
    <>
      <div className="nav" role="group" aria-labelledby="library-heading">
        <h2 id="library-heading" className="nav-heading">
          Library
        </h2>
        {item('favorites', 'Favorites', 'star', favCount)}
      </div>
      {recent.length > 0 && (
        <div className="nav" role="group" aria-labelledby="recent-heading">
          <h2 id="recent-heading" className="nav-heading">
            Recent
          </h2>
          {recent.map((p) => (
            <button
              key={p.id}
              className={leavingIds.includes(p.id) ? 'nav-item leaving' : 'nav-item'}
              title={`Open ${p.name}`}
              onClick={safely(() => openProject(p.id))}
              onContextMenu={(e) => {
                e.preventDefault();
                openContextMenu(
                  e.clientX,
                  e.clientY,
                  `Actions for ${p.name}`,
                  projectMenu(p.id, favorites.includes(p.id)),
                );
              }}
            >
              <Icon
                name={
                  isBlocksFile(p.entryFile) ? 'blocks' : isFlowFile(p.entryFile) ? 'flow' : 'python'
                }
              />
              <span className="nav-label truncate">{p.name}</span>
              {p.id === openId && <span className="nav-dot" aria-label="Open" />}
            </button>
          ))}
        </div>
      )}
    </>
  );
}

export function Toolbar() {
  return (
    <div className="toolbar-actions">
      <button className="btn" onClick={safely(importProject)}>
        <Icon name="upload" /> Import
      </button>
      <button className="btn primary" onClick={safely(() => newProject())}>
        <Icon name="plus" /> New Project
      </button>
    </div>
  );
}
