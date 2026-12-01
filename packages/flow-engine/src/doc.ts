import * as v from 'valibot';
import { DEFAULT_DEVICES, DeviceSchema, type Device } from '@viq/blocks-engine';
import { NODE_TYPES, defaultData } from './nodes';

/**
 * A flow file (`.flow`): the robot's devices plus a graph of steps. Each step
 * is a node placed on a canvas; an edge says which step runs next. The graph
 * is compiled to the same VEX IR the Blocks editor uses, so both produce the
 * same Python.
 */
export const FLOW_FORMAT = 'viq-flow';
export const FLOW_FORMAT_VERSION = 1;
export const MAX_NODES = 300;
export const MAX_EDGES = 600;

const Id = v.pipe(v.string(), v.regex(/^[A-Za-z0-9_-]{1,40}$/, 'must be a short id'));
const Coord = v.pipe(v.number(), v.minValue(-100000), v.maxValue(100000));

const NodeSchema = v.object({
  id: Id,
  type: v.picklist(NODE_TYPES),
  x: Coord,
  y: Coord,
  data: v.record(
    v.pipe(v.string(), v.maxLength(40)),
    v.union([v.string(), v.number(), v.boolean()]),
  ),
});

const EdgeSchema = v.object({
  id: Id,
  source: Id,
  /** Which exit of the source step the edge leaves from: next, body, yes or no. */
  sourceHandle: v.picklist(['next', 'body', 'yes', 'no']),
  target: Id,
});

const DocSchema = v.object({
  format: v.literal(FLOW_FORMAT),
  formatVersion: v.literal(FLOW_FORMAT_VERSION),
  devices: v.pipe(v.array(DeviceSchema), v.maxLength(24)),
  nodes: v.pipe(v.array(NodeSchema), v.maxLength(MAX_NODES)),
  edges: v.pipe(v.array(EdgeSchema), v.maxLength(MAX_EDGES)),
});

export type FlowNode = v.InferOutput<typeof NodeSchema>;
export type FlowEdge = v.InferOutput<typeof EdgeSchema>;
export type PortId = FlowEdge['sourceHandle'];

export interface FlowDoc {
  format: typeof FLOW_FORMAT;
  formatVersion: typeof FLOW_FORMAT_VERSION;
  devices: Device[];
  nodes: FlowNode[];
  edges: FlowEdge[];
}

export type FlowParseResult = { ok: true; doc: FlowDoc } | { ok: false; error: string };

/** Reads a flow file. Never throws: a damaged file is reported, not loaded. */
export function parseFlowDoc(text: string): FlowParseResult {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, error: 'This flow file is not valid JSON.' };
  }
  const ver = (raw as { formatVersion?: unknown } | null)?.formatVersion;
  if (typeof ver === 'number' && ver > FLOW_FORMAT_VERSION) {
    return { ok: false, error: 'This flow file was made by a newer version of VEX IQ Studio.' };
  }
  const res = v.safeParse(DocSchema, raw);
  if (!res.success) {
    const i = res.issues[0];
    const path = i.path?.map((p) => String(p.key)).join('.');
    return {
      ok: false,
      error: `This flow file is damaged (${path ? `${path}: ` : ''}${i.message}).`,
    };
  }
  const doc = res.output as FlowDoc;
  const ids = new Set<string>();
  for (const n of doc.nodes) {
    if (ids.has(n.id))
      return { ok: false, error: `This flow file is damaged (two steps share the id "${n.id}").` };
    ids.add(n.id);
  }
  return { ok: true, doc };
}

export function serializeFlowDoc(doc: FlowDoc): string {
  return JSON.stringify(doc, null, 1) + '\n';
}

export function newFlowDoc(
  nodes: FlowNode[],
  edges: FlowEdge[],
  devices = DEFAULT_DEVICES,
): FlowDoc {
  return {
    format: FLOW_FORMAT,
    formatVersion: FLOW_FORMAT_VERSION,
    devices: structuredClone(devices),
    nodes,
    edges,
  };
}

/** A new step with its default values. */
export function newNode(id: string, type: string, x: number, y: number): FlowNode {
  return { id, type, x, y, data: defaultData(type) };
}

const edge = (source: string, sourceHandle: PortId, target: string): FlowEdge => ({
  id: `${source}-${sourceHandle}`,
  source,
  sourceHandle,
  target,
});

/** Starter flow files, as file text. */
export const FLOW_TEMPLATES = {
  empty: serializeFlowDoc(newFlowDoc([newNode('start', 'start', 0, 0)], [])),
  square: serializeFlowDoc(
    newFlowDoc(
      [
        newNode('start', 'start', 0, 0),
        { ...newNode('repeat', 'repeat', 244, 0), data: { count: 4 } },
        { ...newNode('print', 'print', 488, 0), data: { text: 'Done' } },
        newNode('end', 'end', 732, 0),
        {
          ...newNode('drive', 'drive', 488, 170),
          data: { direction: 'FORWARD', distance: 200, units: 'MM' },
        },
        { ...newNode('turn', 'turn', 732, 170), data: { direction: 'RIGHT', angle: 90 } },
      ],
      [
        edge('start', 'next', 'repeat'),
        edge('repeat', 'body', 'drive'),
        edge('drive', 'next', 'turn'),
        edge('repeat', 'next', 'print'),
        edge('print', 'next', 'end'),
      ],
    ),
  ),
};
