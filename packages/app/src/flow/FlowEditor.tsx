import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
} from 'react';
import {
  Background,
  BackgroundVariant,
  Handle,
  MarkerType,
  MiniMap,
  Position,
  ReactFlow,
  ReactFlowProvider,
  applyEdgeChanges,
  applyNodeChanges,
  useReactFlow,
  type Connection,
  type Edge,
  type EdgeChange,
  type Node,
  type NodeChange,
  type NodeProps,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import {
  NODE_SPEC,
  NODE_SPECS,
  compileFlow,
  defaultData,
  deviceTypeForCheck,
  newFlowDoc,
  newNode,
  parseFlowDoc,
  serializeFlowDoc,
  type FlowDoc,
  type FlowProblem,
  type NodeGroup,
  type NodeSpec,
  type PortId,
} from '@viq/flow-engine';
import type { Device, DeviceType } from '@viq/blocks-engine';
import { clearActiveEditor, setActiveEditor, type ActiveEditor } from '../editor/active';
import { Icon, type IconName } from '../shell/Icon';
import { SegmentIndicator } from '../shell/SegmentIndicator';
import { CodePreview } from '../shell/PythonCode';
import { DevicesPanel } from '../blocks/DevicesPanel';
import { GROUP_COLOUR } from './colours';
import { copyProgram, editFile, safely } from '../state/actions';
import { useApp } from '../state/store';
import { formatShortcut } from '../commands';

type Values = Record<string, string | number | boolean>;
type StepData = { type: string; values: Values };
type StepNode = Node<StepData, 'step'>;

interface Props {
  path: string;
  onProblems?: (s: { errors: number; warnings: number }) => void;
}

type Panel = 'python' | 'steps' | 'devices' | 'problems';

const SAVE_DELAY_MS = 250;
const HISTORY_LIMIT = 100;

/** What the nodes need from the editor, without putting it in each node's data. */
interface FlowContext {
  devices: readonly Device[];
  problems: ReadonlyMap<string, FlowProblem[]>;
  setValue: (id: string, field: string, value: string | number) => void;
  checkpoint: () => void;
}
const Ctx = createContext<FlowContext | null>(null);

const newId = () => 'n' + Math.random().toString(36).slice(2, 10);
const edgeId = (source: string, handle: string) => `${source}-${handle}`;

// ── Converting between the saved file and the canvas ──────────────────────

function toStepNodes(doc: FlowDoc): StepNode[] {
  return doc.nodes.map((n) => ({
    id: n.id,
    type: 'step',
    position: { x: n.x, y: n.y },
    data: { type: n.type, values: { ...n.data } },
    deletable: n.type !== 'start',
  }));
}

function toEdges(doc: FlowDoc): Edge[] {
  const multi = new Set(
    doc.nodes.filter((n) => (NODE_SPEC.get(n.type)?.ports.length ?? 0) > 1).map((n) => n.id),
  );
  return doc.edges.map((e) => {
    const source = doc.nodes.find((n) => n.id === e.source);
    const label = multi.has(e.source)
      ? NODE_SPEC.get(source?.type ?? '')?.ports.find((p) => p.id === e.sourceHandle)?.label
      : undefined;
    return {
      id: e.id,
      source: e.source,
      sourceHandle: e.sourceHandle,
      target: e.target,
      type: 'smoothstep',
      markerEnd: { type: MarkerType.ArrowClosed },
      ...(label ? { label } : {}),
    };
  });
}

function toDoc(nodes: StepNode[], edges: Edge[], devices: Device[]): FlowDoc {
  const doc = newFlowDoc(
    nodes.map((n) => ({
      ...newNode(n.id, n.data.type, Math.round(n.position.x), Math.round(n.position.y)),
      data: { ...n.data.values },
    })),
    edges.map((e) => ({
      id: e.id,
      source: e.source,
      sourceHandle: (e.sourceHandle ?? 'next') as PortId,
      target: e.target,
    })),
    devices,
  );
  return doc;
}

// ── Steps on the canvas ───────────────────────────────────────────────────

function deviceTypeOf(spec: NodeSpec, values: Values): DeviceType | undefined {
  return spec.device ?? deviceTypeForCheck(String(values.check ?? ''));
}

function summary(spec: NodeSpec, values: Values): string {
  const parts: string[] = [];
  for (const f of spec.fields) {
    if (f.when && String(values[f.when.field] ?? '') !== f.when.equals) continue;
    const raw = values[f.name];
    if (raw === undefined || raw === '') continue;
    if (f.kind === 'choice') parts.push(f.options.find((o) => o[1] === raw)?.[0] ?? String(raw));
    else parts.push(String(raw));
  }
  return parts.join(' · ');
}

function StepCard({ id, data, selected }: NodeProps<StepNode>) {
  const ctx = useContext(Ctx)!;
  const spec = NODE_SPEC.get(data.type);
  if (!spec) return null;
  const problems = ctx.problems.get(id) ?? [];
  const worst = problems.some((p) => p.severity === 'error')
    ? 'error'
    : problems.length
      ? 'warning'
      : null;
  const deviceType = deviceTypeOf(spec, data.values);
  const choices = deviceType ? ctx.devices.filter((d) => d.type === deviceType) : [];
  return (
    <div
      className={`flow-step${selected ? ' selected' : ''}${worst ? ` has-${worst}` : ''} type-${data.type}`}
      style={
        data.type === 'start' || data.type === 'end'
          ? undefined
          : { ['--step-colour' as string]: GROUP_COLOUR[spec.group] }
      }
    >
      {data.type !== 'start' && (
        <Handle type="target" position={Position.Left} aria-label={`Into ${spec.title}`} />
      )}
      <header className="flow-step-head">
        <span className="flow-step-title">{spec.title}</span>
        {worst && (
          <span
            className={`flow-step-flag ${worst}`}
            role="img"
            aria-label={problems.map((p) => p.message).join(' ')}
            title={problems.map((p) => p.message).join('\n')}
          >
            <Icon name="flag" size={12} />
          </span>
        )}
      </header>
      {spec.fields.length > 0 && (
        <div className="flow-step-fields">
          {spec.fields.map((f) => {
            if (f.when && String(data.values[f.when.field] ?? '') !== f.when.equals) return null;
            const label = `${spec.title}: ${f.label}`;
            if (f.kind === 'device') {
              const value = String(data.values.device ?? '');
              return (
                <label key={f.name} className="flow-field">
                  <span>{f.label}</span>
                  <select
                    className="nodrag nowheel"
                    aria-label={label}
                    value={choices.some((d) => d.name === value) ? value : ''}
                    onFocus={ctx.checkpoint}
                    onChange={(e) => ctx.setValue(id, 'device', e.target.value)}
                  >
                    <option value="" disabled>
                      {choices.length ? 'Choose…' : `(add a ${deviceType ?? 'device'})`}
                    </option>
                    {choices.map((d) => (
                      <option key={d.name} value={d.name}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </label>
              );
            }
            if (f.kind === 'choice') {
              return (
                <label key={f.name} className="flow-field">
                  <span>{f.label}</span>
                  <select
                    className="nodrag nowheel"
                    aria-label={label}
                    value={String(data.values[f.name] ?? f.default)}
                    onFocus={ctx.checkpoint}
                    onChange={(e) => ctx.setValue(id, f.name, e.target.value)}
                  >
                    {f.options.map((o) => (
                      <option key={o[1]} value={o[1]}>
                        {o[0]}
                      </option>
                    ))}
                  </select>
                </label>
              );
            }
            if (f.kind === 'number') {
              return (
                <label key={f.name} className="flow-field">
                  <span>{f.label}</span>
                  <input
                    className="nodrag nowheel"
                    type="number"
                    aria-label={label}
                    value={String(data.values[f.name] ?? '')}
                    min={f.min}
                    max={f.max}
                    step="any"
                    onFocus={ctx.checkpoint}
                    onChange={(e) =>
                      ctx.setValue(id, f.name, e.target.value === '' ? '' : Number(e.target.value))
                    }
                  />
                </label>
              );
            }
            return (
              <label key={f.name} className="flow-field">
                <span>{f.label}</span>
                <input
                  className="nodrag nowheel"
                  type="text"
                  aria-label={label}
                  value={String(data.values[f.name] ?? '')}
                  maxLength={f.maxLength}
                  spellCheck={false}
                  onFocus={ctx.checkpoint}
                  onChange={(e) => ctx.setValue(id, f.name, e.target.value)}
                />
              </label>
            );
          })}
        </div>
      )}
      {spec.ports.length > 0 && (
        <ul className="flow-step-ports">
          {spec.ports.map((p) => (
            <li key={p.id}>
              <span>{p.label}</span>
              <Handle
                type="source"
                position={Position.Right}
                id={p.id}
                aria-label={`${spec.title}: ${p.label}`}
              />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const NODE_TYPES = { step: StepCard };

// ── The editor ────────────────────────────────────────────────────────────

/** Step names for lists: "Drive 2" counts each type from the top of the canvas. */
function stepNames(nodes: StepNode[]): Map<string, string> {
  const sorted = [...nodes].sort(
    (a, b) => a.position.y - b.position.y || a.position.x - b.position.x,
  );
  const seen = new Map<string, number>();
  const total = new Map<string, number>();
  for (const n of nodes) total.set(n.data.type, (total.get(n.data.type) ?? 0) + 1);
  const out = new Map<string, string>();
  for (const n of sorted) {
    const count = (seen.get(n.data.type) ?? 0) + 1;
    seen.set(n.data.type, count);
    const title = NODE_SPEC.get(n.data.type)?.title ?? n.data.type;
    out.set(n.id, (total.get(n.data.type) ?? 0) > 1 ? `${title} ${count}` : title);
  }
  return out;
}

function FlowEditorInner({ path, onProblems }: Props) {
  const content = useApp((s) => s.project?.contents[path] ?? '');
  const appearance = useApp((s) => s.theme?.appearance ?? 'dark');
  const panelOpen = useApp((s) => s.blocksPanelOpen);
  const flow = useReactFlow<StepNode, Edge>();
  const wrap = useRef<HTMLDivElement>(null);

  const [nodes, setNodes] = useState<StepNode[]>([]);
  const [edges, setEdges] = useState<Edge[]>([]);
  const [devices, setDevices] = useState<Device[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [panel, setPanel] = useState<Panel>('python');
  const [compiled, setCompiled] = useState<{ python: string; problems: FlowProblem[] }>({
    python: '',
    problems: [],
  });

  // Latest state for callbacks that outlive a render.
  const live = useRef({ nodes, edges, devices });
  live.current = { nodes, edges, devices };
  const lastWritten = useRef<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const history = useRef<{ undo: FlowDoc[]; redo: FlowDoc[] }>({ undo: [], redo: [] });
  const problemCb = useRef(onProblems);
  problemCb.current = onProblems;

  const snapshot = () => toDoc(live.current.nodes, live.current.edges, live.current.devices);

  const recompile = useCallback(
    (text: string) => {
      const res = compileFlow(text, path);
      if (!res.ok) return;
      setCompiled({ python: res.python, problems: res.problems });
      problemCb.current?.({
        errors: res.problems.filter((p) => p.severity === 'error').length,
        warnings: res.problems.filter((p) => p.severity === 'warning').length,
      });
    },
    [path],
  );

  const write = useCallback(() => {
    timer.current = undefined;
    const text = serializeFlowDoc(snapshot());
    lastWritten.current = text;
    if (text !== useApp.getState().project?.contents[path]) editFile(path, text);
    recompile(text);
  }, [path, recompile]);

  const scheduleWrite = useCallback(() => {
    clearTimeout(timer.current);
    timer.current = setTimeout(write, SAVE_DELAY_MS);
  }, [write]);

  /** Remembers the current state so Undo can come back to it. */
  const checkpoint = useCallback(() => {
    const h = history.current;
    const doc = snapshot();
    const last = h.undo[h.undo.length - 1];
    if (last && serializeFlowDoc(last) === serializeFlowDoc(doc)) return;
    h.undo.push(doc);
    if (h.undo.length > HISTORY_LIMIT) h.undo.shift();
    h.redo = [];
  }, []);

  const load = useCallback((doc: FlowDoc) => {
    setNodes(toStepNodes(doc));
    setEdges(toEdges(doc));
    setDevices(doc.devices);
  }, []);

  // Load the file, and again when it changes outside the editor (e.g. restoring a draft).
  useEffect(() => {
    if (content === lastWritten.current) return;
    const parsed = parseFlowDoc(content);
    if (!parsed.ok) {
      setLoadError(parsed.error);
      return;
    }
    setLoadError(null);
    lastWritten.current = content;
    load(parsed.doc);
    recompile(content);
    // A restored file starts a new history.
    history.current = { undo: [], redo: [] };
    setTimeout(() => void flow.fitView({ padding: 0.08, maxZoom: 1 }), 0);
  }, [content, load, recompile, flow]);

  // Save an edit made just before leaving.
  useEffect(
    () => () => {
      if (timer.current !== undefined) {
        clearTimeout(timer.current);
        write();
      }
    },
    [write],
  );

  // ── Editing ──
  const onNodesChange = useCallback(
    (changes: NodeChange<StepNode>[]) => {
      if (changes.some((c) => c.type === 'remove')) checkpoint();
      setNodes((ns) => applyNodeChanges(changes, ns));
      if (changes.some((c) => c.type === 'position' || c.type === 'remove')) scheduleWrite();
    },
    [checkpoint, scheduleWrite],
  );
  const onEdgesChange = useCallback(
    (changes: EdgeChange[]) => {
      if (changes.some((c) => c.type === 'remove')) checkpoint();
      setEdges((es) => applyEdgeChanges(changes, es));
      if (changes.some((c) => c.type === 'remove')) scheduleWrite();
    },
    [checkpoint, scheduleWrite],
  );

  /** Connects one exit to a step, replacing whatever that exit pointed at. */
  const connect = useCallback(
    (source: string, handle: string, target: string | null) => {
      checkpoint();
      const rest = live.current.edges.filter(
        (e) => !(e.source === source && e.sourceHandle === handle),
      );
      const next = target
        ? [...rest, { id: edgeId(source, handle), source, sourceHandle: handle, target }]
        : rest;
      // Rebuilt from the file form so exit labels (yes, no, each time) stay right.
      setEdges(toEdges(toDoc(live.current.nodes, next, live.current.devices)));
      scheduleWrite();
    },
    [checkpoint, scheduleWrite],
  );
  const onConnect = useCallback(
    (c: Connection) => {
      if (c.source && c.target && c.source !== c.target)
        connect(c.source, c.sourceHandle ?? 'next', c.target);
    },
    [connect],
  );

  const setValue = useCallback(
    (id: string, field: string, value: string | number) => {
      setNodes((ns) =>
        ns.map((n) =>
          n.id === id
            ? { ...n, data: { ...n.data, values: { ...n.data.values, [field]: value } } }
            : n,
        ),
      );
      scheduleWrite();
    },
    [scheduleWrite],
  );

  const addStep = useCallback(
    (type: string, at?: { x: number; y: number }) => {
      checkpoint();
      const box = wrap.current?.getBoundingClientRect();
      const position =
        at ??
        flow.screenToFlowPosition({
          x:
            (box?.left ?? 0) + (box?.width ?? 600) / 2 - 110 + (live.current.nodes.length % 5) * 24,
          y: (box?.top ?? 0) + (box?.height ?? 400) / 3 + (live.current.nodes.length % 5) * 24,
        });
      const id = newId();
      setNodes((ns) => [
        ...ns.map((n) => ({ ...n, selected: false })),
        {
          id,
          type: 'step',
          position,
          data: { type, values: defaultData(type) },
          selected: true,
          deletable: true,
        },
      ]);
      scheduleWrite();
    },
    [checkpoint, flow, scheduleWrite],
  );

  const changeDevices = (next: Device[], rename?: [string, string]) => {
    checkpoint();
    setDevices(next);
    if (rename) {
      // Keep steps pointing at a renamed device.
      setNodes((ns) =>
        ns.map((n) =>
          n.data.values.device === rename[0]
            ? { ...n, data: { ...n.data, values: { ...n.data.values, device: rename[1] } } }
            : n,
        ),
      );
    }
    scheduleWrite();
  };

  const restore = useCallback(
    (doc: FlowDoc) => {
      load(doc);
      scheduleWrite();
    },
    [load, scheduleWrite],
  );
  const undo = useCallback(() => {
    const h = history.current;
    const prev = h.undo.pop();
    if (!prev) return;
    h.redo.push(snapshot());
    restore(prev);
  }, [restore]);
  const redo = useCallback(() => {
    const h = history.current;
    const next = h.redo.pop();
    if (!next) return;
    h.undo.push(snapshot());
    restore(next);
  }, [restore]);

  // Toolbar and menu commands.
  const problemIndex = useRef(-1);
  const showStep = useCallback(
    (id: string) => {
      setNodes((ns) => ns.map((n) => ({ ...n, selected: n.id === id })));
      void flow.fitView({ nodes: [{ id }], duration: 250, maxZoom: 1.1, padding: 0.6 });
    },
    [flow],
  );
  const problemsById = useMemo(() => {
    const m = new Map<string, FlowProblem[]>();
    for (const p of compiled.problems)
      if (p.nodeId) m.set(p.nodeId, [...(m.get(p.nodeId) ?? []), p]);
    return m;
  }, [compiled.problems]);
  const flush = useCallback(() => {
    if (timer.current === undefined) return;
    clearTimeout(timer.current);
    write();
  }, [write]);
  const latest = useRef({ undo, redo, showStep, problemsById, flush });
  latest.current = { undo, redo, showStep, problemsById, flush };
  useEffect(() => {
    const handle: ActiveEditor = {
      kind: 'flow',
      flush: () => latest.current.flush(),
      supports: ['undo', 'redo', 'zoomFit', 'zoomIn', 'zoomOut', 'nextProblem'],
      run: (cmd) => {
        if (cmd === 'undo') latest.current.undo();
        else if (cmd === 'redo') latest.current.redo();
        else if (cmd === 'zoomFit') void flow.fitView({ padding: 0.08, maxZoom: 1, duration: 200 });
        else if (cmd === 'zoomIn') void flow.zoomIn({ duration: 150 });
        else if (cmd === 'zoomOut') void flow.zoomOut({ duration: 150 });
        else if (cmd === 'nextProblem') {
          const ids = [...latest.current.problemsById.keys()];
          if (!ids.length) return;
          problemIndex.current = (problemIndex.current + 1) % ids.length;
          latest.current.showStep(ids[problemIndex.current]!);
        }
      },
    };
    setActiveEditor(handle);
    return () => clearActiveEditor(handle);
  }, [flow]);

  const ctx = useMemo<FlowContext>(
    () => ({ devices, problems: problemsById, setValue, checkpoint }),
    [devices, problemsById, setValue, checkpoint],
  );

  const names = useMemo(() => stepNames(nodes), [nodes]);
  const counts = {
    errors: compiled.problems.filter((p) => p.severity === 'error').length,
    warnings: compiled.problems.filter((p) => p.severity === 'warning').length,
  };
  const problemTotal = counts.errors + counts.warnings;

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    const type = e.dataTransfer.getData('application/x-viq-step');
    if (type && NODE_SPEC.has(type))
      addStep(type, flow.screenToFlowPosition({ x: e.clientX, y: e.clientY }));
  };

  const tool = (onClick: () => void, icon: IconName, label: string) => (
    <button className="tool-btn small" aria-label={label} title={label} onClick={onClick}>
      <Icon name={icon} size={16} />
    </button>
  );
  const groups = (['Flow', 'Drive', 'Motors', 'Screen', 'Sensing'] as NodeGroup[]).map((g) => ({
    group: g,
    specs: NODE_SPECS.filter((s) => s.group === g && s.type !== 'start'),
  }));

  return (
    <div className={panelOpen ? 'blocks-studio' : 'blocks-studio panel-closed'}>
      {loadError && (
        <div className="blocks-error" role="alert">
          <h2 className="heading-title">This flow file cannot be opened</h2>
          <p className="muted">{loadError}</p>
        </div>
      )}
      <div className="blocks-main" hidden={!!loadError}>
        <div className="blocks-toolbar" role="toolbar" aria-label="Flow">
          {tool(undo, 'undo', `Undo (${formatShortcut('mod+z')})`)}
          {tool(redo, 'redo', `Redo (${formatShortcut('mod+shift+z')})`)}
          <span className="toolbar-divider" aria-hidden="true" />
          {tool(() => void flow.zoomOut({ duration: 150 }), 'zoomOut', 'Zoom out')}
          {tool(() => void flow.zoomIn({ duration: 150 }), 'zoomIn', 'Zoom in')}
          {tool(
            () => void flow.fitView({ padding: 0.08, maxZoom: 1, duration: 200 }),
            'fit',
            'Fit all steps on screen',
          )}
          <span className="toolbar-spacer" />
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
            {problemTotal === 0
              ? 'Ready to copy'
              : `${problemTotal} ${problemTotal === 1 ? 'problem' : 'problems'}`}
          </button>
          <button
            className="tool-btn small"
            aria-pressed={panelOpen}
            aria-label={panelOpen ? 'Hide details panel' : 'Show details panel'}
            title={panelOpen ? 'Hide Python, Steps, Devices and Problems' : 'Show details panel'}
            onClick={() => useApp.setState({ blocksPanelOpen: !panelOpen })}
          >
            <Icon name="panelRight" size={16} />
          </button>
        </div>
        <div className="flow-body">
          <nav className="flow-palette" aria-label="Add a step">
            {groups.map(({ group, specs }) => (
              <section key={group}>
                <h3 className="group-heading">{group}</h3>
                {specs.map((s) => (
                  <button
                    key={s.type}
                    className="flow-palette-item"
                    style={{ ['--step-colour' as string]: GROUP_COLOUR[s.group] }}
                    title={`${s.tip} Click to add, or drag onto the canvas.`}
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.setData('application/x-viq-step', s.type);
                      e.dataTransfer.effectAllowed = 'move';
                    }}
                    onClick={() => addStep(s.type)}
                  >
                    {s.title}
                  </button>
                ))}
              </section>
            ))}
          </nav>
          <div
            className="flow-canvas"
            ref={wrap}
            aria-label={`Flow for ${path}`}
            onDragOver={(e) => {
              e.preventDefault();
              e.dataTransfer.dropEffect = 'move';
            }}
            onDrop={onDrop}
          >
            <Ctx.Provider value={ctx}>
              <ReactFlow<StepNode, Edge>
                nodes={nodes}
                edges={edges}
                nodeTypes={NODE_TYPES}
                onNodesChange={onNodesChange}
                onEdgesChange={onEdgesChange}
                onConnect={onConnect}
                onNodeDragStart={checkpoint}
                colorMode={appearance}
                minZoom={0.25}
                maxZoom={1.6}
                deleteKeyCode={['Delete', 'Backspace']}
                snapToGrid
                snapGrid={[10, 10]}
                defaultEdgeOptions={{
                  type: 'smoothstep',
                  markerEnd: { type: MarkerType.ArrowClosed },
                }}
                fitView
                fitViewOptions={{ padding: 0.08, maxZoom: 1 }}
                aria-label="Flow canvas"
              >
                <Background variant={BackgroundVariant.Dots} gap={20} size={1.2} />
                <MiniMap pannable zoomable ariaLabel="Overview of the flow" />
              </ReactFlow>
            </Ctx.Provider>
          </div>
        </div>
      </div>
      <aside className="blocks-side" aria-label="Flow details" hidden={!!loadError || !panelOpen}>
        <div className="segmented blocks-tabs" role="tablist" aria-label="Details">
          <SegmentIndicator />
          {(
            [
              ['python', 'Python'],
              ['steps', 'Steps'],
              ['devices', 'Devices'],
              ['problems', problemTotal ? `Problems (${problemTotal})` : 'Problems'],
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
                <p className="muted small">The Python this flow makes. It updates as you edit.</p>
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
          {panel === 'steps' && (
            <StepsPanel
              nodes={nodes}
              edges={edges}
              names={names}
              onConnect={connect}
              onShow={showStep}
            />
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
                      disabled={!p.nodeId}
                      onClick={() => p.nodeId && showStep(p.nodeId)}
                    >
                      <span
                        className={p.severity === 'error' ? 'dot-error on' : 'dot-warning on'}
                        aria-hidden="true"
                      />
                      <span>
                        {p.nodeId && names.get(p.nodeId) ? `${names.get(p.nodeId)}: ` : ''}
                        {p.message}
                      </span>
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

/**
 * Every step with a menu for each of its exits. The same connections can be made on
 * the canvas by dragging; this list works with a keyboard and a screen reader.
 */
function StepsPanel({
  nodes,
  edges,
  names,
  onConnect,
  onShow,
}: {
  nodes: StepNode[];
  edges: Edge[];
  names: Map<string, string>;
  onConnect: (source: string, handle: string, target: string | null) => void;
  onShow: (id: string) => void;
}) {
  const ordered = [...nodes].sort(
    (a, b) =>
      (a.data.type === 'start' ? -1 : 0) - (b.data.type === 'start' ? -1 : 0) ||
      a.position.y - b.position.y ||
      a.position.x - b.position.x,
  );
  return (
    <div className="flow-steps">
      <p className="muted small">
        Choose which step each exit goes to. You can also drag from a dot on a step to another step.
      </p>
      <ul>
        {ordered.map((n) => {
          const spec = NODE_SPEC.get(n.data.type);
          if (!spec) return null;
          const name = names.get(n.id) ?? spec.title;
          const detail = summary(spec, n.data.values);
          return (
            <li key={n.id} className="flow-steps-item">
              <button className="flow-steps-name" onClick={() => onShow(n.id)}>
                <span
                  className="dot"
                  style={{ background: GROUP_COLOUR[spec.group] }}
                  aria-hidden="true"
                />
                {name}
                {detail && <span className="muted small"> {detail}</span>}
              </button>
              {spec.ports.map((p) => {
                const current =
                  edges.find((e) => e.source === n.id && e.sourceHandle === p.id)?.target ?? '';
                return (
                  <label key={p.id} className="flow-steps-exit">
                    <span>{p.label}</span>
                    <select
                      aria-label={`${name}: ${p.label} goes to`}
                      value={current}
                      onChange={(e) => onConnect(n.id, p.id, e.target.value || null)}
                    >
                      <option value="">Nothing (stops here)</option>
                      {ordered
                        .filter((o) => o.id !== n.id && o.data.type !== 'start')
                        .map((o) => (
                          <option key={o.id} value={o.id}>
                            {names.get(o.id)}
                          </option>
                        ))}
                    </select>
                  </label>
                );
              })}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export default function FlowEditor(props: Props) {
  return (
    <ReactFlowProvider>
      <FlowEditorInner {...props} />
    </ReactFlowProvider>
  );
}
