import {
  lazy,
  Suspense,
  useEffect,
  useMemo,
  useState,
  type MouseEvent as ReactMouseEvent,
} from 'react';
import type { ProjectFile } from '@viq/project-core';
import { formatShortcut, isMac } from '../../commands';
import type { CursorInfo, ProblemCounts } from '../../editor/CodeEditor';
import { runEditorCommand } from '../../editor/active';
import { Icon } from '../../shell/Icon';
import { MenuButton } from '../../shell/Overlays';
import {
  addFileToProject,
  closeAllFiles,
  closeFile,
  closeOtherFiles,
  closeProject,
  copyFilePath,
  duplicateFileInProject,
  openContextMenu,
  renameProjectById,
  setEntryFile,
  copyProgram,
  exportPython,
  showRunGuide,
  deleteFileFromProject,
  editProjectSettings,
  exportProjectById,
  importProject,
  navigate,
  newProject,
  renameFileInProject,
  safely,
  saveProject,
  selectFile,
} from '../../state/actions';
import { useApp, type MenuItem } from '../../state/store';

const CodeEditor = lazy(() => import('../../editor/CodeEditor'));
const BlocksEditor = lazy(() => import('../../blocks/BlocksEditor'));
const FlowEditor = lazy(() => import('../../flow/FlowEditor'));

const iconFor = (kind: string | undefined) =>
  kind === 'python' ? 'python' : kind === 'blocks' ? 'blocks' : kind === 'flow' ? 'flow' : 'file';

const baseName = (path: string) => path.slice(path.lastIndexOf('/') + 1);
const dirName = (path: string) => path.slice(0, Math.max(0, path.lastIndexOf('/')));

interface Folder {
  name: string;
  files: ProjectFile[];
}

/** Groups files by folder, root files first, for the explorer. */
function groupFiles(files: readonly ProjectFile[]): Folder[] {
  const map = new Map<string, ProjectFile[]>();
  for (const f of files) {
    const dir = dirName(f.path);
    map.set(dir, [...(map.get(dir) ?? []), f]);
  }
  return [...map.entries()]
    .sort(([a], [b]) => (a === '' ? -1 : b === '' ? 1 : a.localeCompare(b)))
    .map(([name, list]) => ({ name, files: list }));
}

function fileMenu(path: string, entry: string): MenuItem[] {
  const canBeEntry = !/\.(txt|md)$/.test(path);
  return [
    { id: 'open', label: 'Open', icon: 'code', run: () => selectFile(path) },
    {
      id: 'entry',
      label: path === entry ? 'Entry File' : 'Set as Entry File',
      icon: 'flag',
      checked: path === entry ? true : undefined,
      disabled: path === entry || !canBeEntry,
      run: () => setEntryFile(path),
    },
    {
      id: 'rename',
      label: 'Rename…',
      icon: 'edit',
      separated: true,
      run: () => renameFileInProject(path),
    },
    {
      id: 'duplicate',
      label: 'Duplicate',
      icon: 'duplicate',
      run: () => duplicateFileInProject(path),
    },
    { id: 'path', label: 'Copy Path', icon: 'clipboard', run: () => copyFilePath(path) },
    {
      id: 'delete',
      label: 'Delete…',
      icon: 'trash',
      danger: true,
      separated: true,
      disabled: path === entry,
      run: () => deleteFileFromProject(path),
    },
  ];
}

function tabMenu(path: string, entry: string): MenuItem[] {
  return [
    { id: 'close', label: 'Close', icon: 'close', shortcut: 'alt+w', run: () => closeFile(path) },
    { id: 'others', label: 'Close Others', run: () => closeOtherFiles(path) },
    { id: 'all', label: 'Close All', run: closeAllFiles },
    ...fileMenu(path, entry)
      .filter((i) => i.id !== 'open' && i.id !== 'delete')
      .map((i, n) => (n === 0 ? { ...i, separated: true } : i)),
  ];
}

const contextAt = (label: string, items: MenuItem[]) => (e: ReactMouseEvent) => {
  e.preventDefault();
  openContextMenu(e.clientX, e.clientY, label, items);
};

export function Sidebar() {
  const manifest = useApp((s) => s.project?.manifest);
  const activeFile = useApp((s) => s.activeFile);
  const dirty = useApp((s) => s.dirty);
  const groups = useMemo(() => groupFiles(manifest?.files ?? []), [manifest?.files]);
  if (!manifest) return null;
  return (
    <div className="nav explorer" role="group" aria-labelledby="files-heading">
      <div className="nav-heading-row">
        <h2 id="files-heading" className="nav-heading">
          Files
        </h2>
        <button
          className="mini-btn"
          aria-label="New file"
          title="New file"
          onClick={safely(addFileToProject)}
        >
          <Icon name="plus" size={14} />
        </button>
        <MenuButton
          className="mini-btn"
          label="Project actions"
          items={[
            { id: 'newfile', label: 'New File…', icon: 'newFile', run: addFileToProject },
            {
              id: 'rename',
              label: 'Rename Project…',
              icon: 'edit',
              separated: true,
              run: () => renameProjectById(manifest.id),
            },
            {
              id: 'settings',
              label: 'Project Settings…',
              icon: 'settings',
              run: editProjectSettings,
            },
            {
              id: 'export',
              label: 'Export Project…',
              icon: 'download',
              run: () => exportProjectById(manifest.id),
            },
            {
              id: 'close',
              label: 'Close Project',
              icon: 'close',
              separated: true,
              run: closeProject,
            },
          ]}
        />
      </div>
      <ul className="file-tree" aria-label="Project files">
        {groups.map((g) => (
          <li key={g.name || '.'}>
            {g.name && (
              <div className="folder" title={g.name}>
                <Icon name="folder" size={14} />
                <span>{g.name}</span>
              </div>
            )}
            <ul>
              {g.files.map((f) => {
                const active = f.path === activeFile;
                return (
                  <li
                    key={f.path}
                    className={active ? 'file active' : 'file'}
                    data-depth={g.name ? 1 : 0}
                    onContextMenu={contextAt(
                      `Actions for ${f.path}`,
                      fileMenu(f.path, manifest.settings.entryFile),
                    )}
                  >
                    <button
                      className="file-open"
                      aria-current={active ? 'true' : undefined}
                      title={f.path}
                      aria-label={f.path}
                      onClick={() => selectFile(f.path)}
                    >
                      <Icon name={iconFor(f.kind)} size={14} />
                      <span className="file-name">{baseName(f.path)}</span>
                      {f.path === manifest.settings.entryFile && (
                        <span className="badge">entry</span>
                      )}
                    </button>
                    <MenuButton
                      className="mini-btn file-more"
                      label={`Actions for ${f.path}`}
                      items={fileMenu(f.path, manifest.settings.entryFile)}
                    />
                  </li>
                );
              })}
            </ul>
          </li>
        ))}
      </ul>
      {dirty && <p className="nav-note">Unsaved changes are kept as a draft until you save.</p>}
    </div>
  );
}

export function Toolbar() {
  const hasProject = useApp((s) => s.project !== null);
  const dirty = useApp((s) => s.dirty);
  const saving = useApp((s) => s.saving);
  if (!hasProject) return null;
  return (
    <div className="toolbar-actions">
      <span className={dirty ? 'save-state dirty' : 'save-state'} role="status">
        {saving ? 'Saving…' : dirty ? 'Unsaved changes' : 'Saved'}
      </span>
      <button
        className="btn"
        disabled={!dirty || saving}
        title={`Save project (${formatShortcut('mod+s')})`}
        onClick={safely(saveProject)}
      >
        Save
      </button>
      <button
        className="btn primary"
        onClick={safely(copyProgram)}
        title={`Copy the program for VEXcode IQ (${formatShortcut('mod+shift+c')})`}
      >
        <Icon name="copy" /> Copy Program
      </button>
      <MenuButton
        label="Program actions"
        items={[
          {
            id: 'copy',
            label: 'Copy Program',
            icon: 'copy',
            shortcut: 'mod+shift+c',
            run: copyProgram,
          },
          { id: 'export', label: 'Export as .py File…', icon: 'download', run: exportPython },
          {
            id: 'run',
            label: 'How to Run on a Robot…',
            icon: 'book',
            separated: true,
            run: showRunGuide,
          },
          {
            id: 'settings',
            label: 'Project Settings…',
            icon: 'settings',
            run: editProjectSettings,
          },
        ]}
      />
    </div>
  );
}

function Tabs() {
  const files = useApp((s) => s.project?.manifest.files);
  const openFiles = useApp((s) => s.openFiles);
  const activeFile = useApp((s) => s.activeFile);
  const entry = useApp((s) => s.project?.manifest.settings.entryFile ?? '');
  if (openFiles.length === 0) return null;
  return (
    <div className="tabs" role="tablist" aria-label="Open files">
      {openFiles.map((path) => {
        const active = path === activeFile;
        return (
          <div
            key={path}
            className={active ? 'tab active' : 'tab'}
            onContextMenu={contextAt(`Actions for ${path}`, tabMenu(path, entry))}
          >
            <button
              role="tab"
              aria-selected={active}
              aria-controls="editor-panel"
              className="tab-label"
              title={path}
              onClick={() => selectFile(path)}
              onAuxClick={(e) => e.button === 1 && closeFile(path)}
            >
              <Icon name={iconFor(files?.find((f) => f.path === path)?.kind)} size={14} />
              <span>{baseName(path)}</span>
            </button>
            <button
              className="tab-close"
              aria-label={`Close ${baseName(path)}`}
              onClick={() => closeFile(path)}
            >
              <Icon name="close" size={12} />
            </button>
          </div>
        );
      })}
    </div>
  );
}

function StatusBar({ cursor, problems }: { cursor: CursorInfo; problems: ProblemCounts }) {
  const indent = useApp((s) => s.project?.manifest.settings.indentSize ?? 4);
  const kind = useApp((s) => s.project?.manifest.files.find((f) => f.path === s.activeFile)?.kind);
  const tabKey = isMac() ? '⌃⇧M' : 'Ctrl+M';
  return (
    <footer className="editor-status" aria-label="Editor status">
      <span>
        {kind === 'python'
          ? 'Python · VEX IQ (2nd gen)'
          : kind === 'blocks'
            ? 'Blocks · VEX IQ (2nd gen)'
            : kind === 'flow'
              ? 'Flow · VEX IQ (2nd gen)'
              : 'Plain text'}
      </span>
      {kind !== 'blocks' && kind !== 'flow' && (
        <>
          <button
            className="status-btn"
            onClick={safely(editProjectSettings)}
            title="Change indentation"
          >
            Spaces: {indent}
          </button>
          <span className="status-hint" title="Toggle whether Tab inserts spaces or moves focus">
            {tabKey}: Tab moves focus
          </span>
        </>
      )}
      <span className="status-spacer" />
      <button
        className="status-btn problems"
        onClick={() => runEditorCommand('nextProblem')}
        title="Go to the next problem (F8)"
        aria-label={`${problems.errors} errors, ${problems.warnings} warnings`}
      >
        <span className={problems.errors ? 'dot-error on' : 'dot-error'} aria-hidden="true" />{' '}
        {problems.errors}
        <span
          className={problems.warnings ? 'dot-warning on' : 'dot-warning'}
          aria-hidden="true"
        />{' '}
        {problems.warnings}
      </button>
      {kind !== 'blocks' && kind !== 'flow' && (
        <span aria-live="off">
          Ln {cursor.line}, Col {cursor.column}
          {cursor.selected > 0 && ` (${cursor.selected} selected)`}
        </span>
      )}
    </footer>
  );
}

export function Main() {
  const projectId = useApp((s) => s.project?.manifest.id);
  const activeFile = useApp((s) => s.activeFile);
  const kind = useApp((s) => s.project?.manifest.files.find((f) => f.path === s.activeFile)?.kind);
  const [cursor, setCursor] = useState<CursorInfo>({ line: 1, column: 1, selected: 0 });
  const [problems, setProblems] = useState<ProblemCounts>({ errors: 0, warnings: 0 });
  useEffect(() => setCursor({ line: 1, column: 1, selected: 0 }), [activeFile]);

  if (!projectId) {
    return (
      <div className="page">
        <div className="empty-state">
          <h1 className="heading-title">No project open</h1>
          <p className="muted">Open a project from Home, or start a new one.</p>
          <div className="row-actions">
            <button className="btn primary" onClick={safely(() => newProject())}>
              <Icon name="plus" /> New Project
            </button>
            <button className="btn" onClick={safely(importProject)}>
              <Icon name="upload" /> Import
            </button>
            <button className="btn" onClick={() => navigate('home')}>
              Go to Home
            </button>
          </div>
        </div>
      </div>
    );
  }
  return (
    <div className="ide">
      <Tabs />
      <div id="editor-panel" role="tabpanel" className="editor-panel">
        {activeFile && kind ? (
          <Suspense fallback={<div className="editor-loading" aria-label="Loading editor" />}>
            {kind === 'blocks' ? (
              <BlocksEditor
                key={`${projectId}:${activeFile}`}
                path={activeFile}
                onProblems={setProblems}
              />
            ) : kind === 'flow' ? (
              <FlowEditor
                key={`${projectId}:${activeFile}`}
                path={activeFile}
                onProblems={setProblems}
              />
            ) : (
              <CodeEditor
                projectId={projectId}
                path={activeFile}
                language={kind === 'python' ? 'python' : 'plaintext'}
                onCursor={setCursor}
                onProblems={setProblems}
              />
            )}
          </Suspense>
        ) : (
          <div className="editor-empty muted">
            <p>No file open.</p>
            <p>Choose a file in the sidebar.</p>
          </div>
        )}
      </div>
      {activeFile && kind && <StatusBar cursor={cursor} problems={problems} />}
    </div>
  );
}
