import { useEffect, useMemo, useRef, useState } from 'react';
import {
  TOOLBOX,
  compileBlocks,
  parseBlocksDoc,
  serializeBlocksDoc,
  type BlocksDoc,
  type BlocksProblem,
  type Device,
} from '@viq/blocks-engine';
import { formatShortcut } from '../commands';
import { Icon, type IconName } from '../shell/Icon';
import { CodePreview } from '../shell/PythonCode';
import { clearActiveEditor, setActiveEditor, type ActiveEditor } from '../editor/active';
import { copyProgram, editFile, safely } from '../state/actions';
import { useApp } from '../state/store';
import { Blockly, blocklyTheme, registerBlocks, setDevices } from './blockly';
import { DevicesPanel } from './DevicesPanel';
import { KeyboardHelp } from './KeyboardHelp';
import { SegmentIndicator } from '../shell/SegmentIndicator';

export interface BlocksStatus {
  errors: number;
  warnings: number;
}

interface Props {
  path: string;
  onProblems?: (s: BlocksStatus) => void;
}

type Panel = 'python' | 'devices' | 'problems';

const SAVE_DELAY_MS = 250;

/** Blocks belonging to problems, in order, for "next problem". */
let problemBlocks: string[] = [];
let problemIndex = -1;

function showBlockIn(ws: Blockly.WorkspaceSvg, id: string): void {
  const block = ws.getBlockById(id) as Blockly.BlockSvg | null;
  if (!block) return;
  ws.centerOnBlock(id);
  block.select();
}

/** Blockly marks a category's colour as a left border; the toolbox shows it as a dot instead. */
function paintCategoryDots(root: HTMLElement): void {
  for (const row of root.querySelectorAll<HTMLElement>('.blocklyToolboxCategory')) {
    const colour = row.style.borderLeftColor;
    if (colour) row.style.setProperty('--cat', colour);
  }
}

function runCommand(ws: Blockly.WorkspaceSvg, cmd: string): void {
  if (cmd === 'undo') ws.undo(false);
  else if (cmd === 'redo') ws.undo(true);
  else if (cmd === 'cleanUp') ws.cleanUp();
  else if (cmd === 'zoomFit') ws.zoomToFit();
  else if (cmd === 'zoomIn') ws.zoomCenter(1);
  else if (cmd === 'zoomOut') ws.zoomCenter(-1);
  else if (cmd === 'nextProblem' && problemBlocks.length) {
    problemIndex = (problemIndex + 1) % problemBlocks.length;
    showBlockIn(ws, problemBlocks[problemIndex]!);
  }
}

export default function BlocksEditor({ path, onProblems }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const wsRef = useRef<Blockly.WorkspaceSvg | null>(null);
  const docRef = useRef<BlocksDoc | null>(null);
  const lastWritten = useRef<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const content = useApp((s) => s.project?.contents[path] ?? '');
  const theme = useApp((s) => s.theme);
  const [panel, setPanel] = useState<Panel>('python');
  const [devices, setDeviceList] = useState<Device[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [compiled, setCompiled] = useState<{ python: string; problems: BlocksProblem[] }>({
    python: '',
    problems: [],
  });
  const problemsCb = useRef(onProblems);
  problemsCb.current = onProblems;

  /** Recompiles, shows problems on their blocks, and reports counts. */
  const refresh = (text: string) => {
    const res = compileBlocks(text, path);
    if (!res.ok) return;
    setCompiled({ python: res.python, problems: res.problems });
    problemBlocks = [...new Set(res.problems.flatMap((p) => (p.blockId ? [p.blockId] : [])))];
    problemIndex = -1;
    const ws = wsRef.current;
    if (ws) {
      const byBlock = new Map<string, string[]>();
      for (const p of res.problems)
        if (p.blockId) byBlock.set(p.blockId, [...(byBlock.get(p.blockId) ?? []), p.message]);
      for (const b of ws.getAllBlocks(false))
        b.setWarningText(byBlock.get(b.id)?.join('\n') ?? null);
    }
    problemsCb.current?.({
      errors: res.problems.filter((p) => p.severity === 'error').length,
      warnings: res.problems.filter((p) => p.severity === 'warning').length,
    });
  };

  const write = () => {
    const ws = wsRef.current;
    const doc = docRef.current;
    if (!ws || !doc) return;
    doc.workspace = Blockly.serialization.workspaces.save(ws) as Record<string, unknown>;
    const text = serializeBlocksDoc(doc);
    lastWritten.current = text;
    if (text !== useApp.getState().project?.contents[path]) editFile(path, text);
    refresh(text);
  };

  // Create the workspace once per file.
  useEffect(() => {
    if (!host.current) return;
    registerBlocks();
    const state = useApp.getState();
    const ws = Blockly.inject(host.current, {
      toolbox: TOOLBOX as unknown as Blockly.utils.toolbox.ToolboxDefinition,
      renderer: 'zelos',
      // Blockly's icons are served from the app itself; the security policy blocks other hosts.
      media: 'blockly-media/',
      theme: state.theme ? blocklyTheme(state.theme) : undefined,
      grid: { spacing: 24, length: 2, colour: '#80808033', snap: true },
      zoom: {
        // The blocks toolbar has its own zoom buttons.
        controls: false,
        wheel: false,
        startScale: 0.85,
        maxScale: 2,
        minScale: 0.4,
        scaleSpeed: 1.15,
      },
      move: { scrollbars: true, drag: true, wheel: true },
      trashcan: true,
      sounds: false,
    });
    wsRef.current = ws;
    paintCategoryDots(host.current);
    const onChange = (e: Blockly.Events.Abstract) => {
      if (e.isUiEvent || ws.isDragging()) return;
      clearTimeout(timer.current);
      timer.current = setTimeout(() => {
        timer.current = undefined;
        write();
      }, SAVE_DELAY_MS);
    };
    ws.addChangeListener(onChange);
    const resize = new ResizeObserver(() => Blockly.svgResize(ws));
    resize.observe(host.current);
    const handle: ActiveEditor = {
      kind: 'blocks',
      supports: ['undo', 'redo', 'cleanUp', 'zoomFit', 'zoomIn', 'zoomOut', 'nextProblem'],
      run: (cmd) => runCommand(ws, cmd),
      flush: () => {
        if (timer.current === undefined) return;
        clearTimeout(timer.current);
        timer.current = undefined;
        write();
      },
    };
    setActiveEditor(handle);
    return () => {
      // Save an edit made just before leaving (e.g. clicking Home straight after a change).
      if (timer.current !== undefined) {
        clearTimeout(timer.current);
        timer.current = undefined;
        write();
      }
      clearActiveEditor(handle);
      resize.disconnect();
      ws.dispose();
      wsRef.current = null;
      // A new workspace starts empty, so the file must be loaded into it again.
      lastWritten.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path]);

  // Load the file into the workspace, and reload when it changes outside the editor (e.g. restoring a draft).
  useEffect(() => {
    const ws = wsRef.current;
    if (!ws || content === lastWritten.current) return;
    const parsed = parseBlocksDoc(content);
    if (!parsed.ok) {
      setLoadError(parsed.error);
      return;
    }
    setLoadError(null);
    docRef.current = parsed.doc;
    setDevices(parsed.doc.devices);
    setDeviceList(parsed.doc.devices);
    Blockly.Events.disable();
    try {
      ws.clear();
      Blockly.serialization.workspaces.load(parsed.doc.workspace, ws);
    } finally {
      Blockly.Events.enable();
    }
    lastWritten.current = content;
    refresh(content);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [content, path]);

  useEffect(() => {
    if (theme && wsRef.current) {
      wsRef.current.setTheme(blocklyTheme(theme));
      if (host.current) paintCategoryDots(host.current);
    }
  }, [theme]);

  const changeDevices = (next: Device[], rename?: [string, string]) => {
    const doc = docRef.current;
    const ws = wsRef.current;
    if (!doc || !ws) return;
    setDevices(next);
    setDeviceList(next);
    doc.devices = next;
    if (rename) {
      // Keep blocks pointing at a renamed device.
      for (const b of ws.getAllBlocks(false)) {
        const f = b.getField('DEVICE');
        if (f && f.getValue() === rename[0]) f.setValue(rename[1]);
      }
    }
    write();
  };

  const showBlock = (id: string) => wsRef.current && showBlockIn(wsRef.current, id);
  const run = (cmd: string) => wsRef.current && runCommand(wsRef.current, cmd);
  const panelOpen = useApp((s) => s.blocksPanelOpen);

  const counts = useMemo(
    () => ({
      errors: compiled.problems.filter((p) => p.severity === 'error').length,
      warnings: compiled.problems.filter((p) => p.severity === 'warning').length,
    }),
    [compiled.problems],
  );

  const tool = (cmd: string, icon: IconName, label: string) => (
    <button className="tool-btn small" aria-label={label} title={label} onClick={() => run(cmd)}>
      <Icon name={icon} size={16} />
    </button>
  );

  return (
    <div className={panelOpen ? 'blocks-studio' : 'blocks-studio panel-closed'}>
      {loadError && (
        <div className="blocks-error" role="alert">
          <h2 className="heading-title">This blocks file cannot be opened</h2>
          <p className="muted">{loadError}</p>
        </div>
      )}
      <div className="blocks-main" hidden={!!loadError}>
        <div className="blocks-toolbar" role="toolbar" aria-label="Blocks">
          {tool('undo', 'undo', `Undo (${formatShortcut('mod+z')})`)}
          {tool('redo', 'redo', `Redo (${formatShortcut('mod+shift+z')})`)}
          <span className="toolbar-divider" aria-hidden="true" />
          {tool('zoomOut', 'zoomOut', 'Zoom out')}
          {tool('zoomIn', 'zoomIn', 'Zoom in')}
          {tool('zoomFit', 'fit', 'Fit all blocks on screen')}
          <span className="toolbar-divider" aria-hidden="true" />
          <button
            className="btn small"
            onClick={() => run('cleanUp')}
            title="Line up all block stacks"
          >
            <Icon name="tidy" size={14} /> Tidy Up
          </button>
          <span className="toolbar-spacer" />
          <KeyboardHelp />
          <button
            className={
              counts.errors
                ? 'status-pill error'
                : counts.warnings
                  ? 'status-pill warning'
                  : 'status-pill ok'
            }
            onClick={() => {
              useApp.setState({ blocksPanelOpen: true });
              setPanel('problems');
            }}
            title="Show problems"
          >
            {counts.errors + counts.warnings === 0
              ? 'Ready to copy'
              : `${counts.errors + counts.warnings} ${counts.errors + counts.warnings === 1 ? 'problem' : 'problems'}`}
          </button>
          <button
            className="tool-btn small"
            aria-pressed={panelOpen}
            aria-label={panelOpen ? 'Hide details panel' : 'Show details panel'}
            title={
              panelOpen ? 'Hide Python, Devices and Problems' : 'Show Python, Devices and Problems'
            }
            onClick={() => useApp.setState({ blocksPanelOpen: !panelOpen })}
          >
            <Icon name="panelRight" size={16} />
          </button>
        </div>
        <div
          ref={host}
          className="blocks-workspace"
          aria-label={`Blocks for ${path}`}
          role="application"
        />
      </div>
      <aside className="blocks-side" aria-label="Blocks details" hidden={!!loadError || !panelOpen}>
        <div className="segmented blocks-tabs" role="tablist" aria-label="Details">
          <SegmentIndicator />
          {(
            [
              ['python', 'Python'],
              ['devices', `Devices (${devices.length})`],
              [
                'problems',
                counts.errors + counts.warnings
                  ? `Problems (${counts.errors + counts.warnings})`
                  : 'Problems',
              ],
            ] as [Panel, string][]
          ).map(([id, label]) => (
            <button
              key={id}
              role="tab"
              aria-selected={panel === id}
              className={panel === id ? 'segment on' : 'segment'}
              onClick={() => setPanel(id)}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="blocks-panel" role="tabpanel">
          {panel === 'python' && (
            <>
              <div className="panel-intro">
                <p className="muted small">The Python these blocks make. It updates as you edit.</p>
                <button className="btn small" onClick={safely(copyProgram)}>
                  <Icon name="copy" size={14} /> Copy Program
                </button>
              </div>
              <CodePreview
                code={compiled.python.trimEnd()}
                className="blocks-python"
                label="Generated Python"
              />
            </>
          )}
          {panel === 'devices' && <DevicesPanel devices={devices} onChange={changeDevices} />}
          {panel === 'problems' &&
            (compiled.problems.length === 0 ? (
              <p className="muted small">No problems. The program is ready to copy.</p>
            ) : (
              <ul className="problem-list">
                {compiled.problems.map((p, i) => (
                  <li key={i}>
                    <button
                      className={`problem ${p.severity}`}
                      disabled={!p.blockId}
                      onClick={() => p.blockId && showBlock(p.blockId)}
                    >
                      <span
                        className={p.severity === 'error' ? 'dot-error on' : 'dot-warning on'}
                        aria-hidden="true"
                      />
                      <span>{p.message}</span>
                    </button>
                  </li>
                ))}
              </ul>
            ))}
        </div>
      </aside>
    </div>
  );
}
