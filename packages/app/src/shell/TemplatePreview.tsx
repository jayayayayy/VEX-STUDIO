import { useMemo } from 'react';
import { NODE_SPEC, parseFlowDoc } from '@viq/flow-engine';
import { GROUP_COLOUR } from '../flow/colours';
import { isBlocksFile, isFlowFile } from '../program';
import { BlocksSnapshot } from './BlocksSnapshot';

/**
 * A small picture of a Blocks or Flow file for template tiles. Blocks are drawn by the
 * same Blockly renderer as the editor; Flow steps are a simplified drawing.
 */

const NODE_W = 216;
const NODE_H = 52;

function FlowArt({ text }: { text: string }) {
  const parsed = useMemo(() => parseFlowDoc(text), [text]);
  if (!parsed.ok) return null;
  const { nodes, edges } = parsed.doc;
  const minX = Math.min(...nodes.map((n) => n.x));
  const minY = Math.min(...nodes.map((n) => n.y));
  const maxX = Math.max(...nodes.map((n) => n.x + NODE_W));
  const maxY = Math.max(...nodes.map((n) => n.y + NODE_H));
  const w = Math.max(maxX - minX + 40, 420);
  const h = Math.max(maxY - minY + 40, w / 2.6);
  const at = (id: string) => nodes.find((n) => n.id === id)!;
  return (
    <svg
      viewBox={`${minX - 20} ${minY - (h - (maxY - minY)) / 2} ${w} ${h}`}
      preserveAspectRatio="xMidYMid meet"
      aria-hidden="true"
    >
      {edges.map((e) => {
        const from = at(e.source);
        const to = at(e.target);
        const x1 = from.x + NODE_W;
        const y1 = from.y + NODE_H / 2;
        const x2 = to.x;
        const y2 = to.y + NODE_H / 2;
        const mid = Math.max(30, Math.abs(x2 - x1) / 2);
        return (
          <path
            key={e.id}
            d={`M${x1} ${y1} C${x1 + mid} ${y1} ${x2 - mid} ${y2} ${x2} ${y2}`}
            className="art-edge"
          />
        );
      })}
      {nodes.map((n) => {
        const spec = NODE_SPEC.get(n.type);
        const colour =
          n.type === 'start'
            ? 'var(--viq-accent)'
            : n.type === 'end'
              ? 'var(--viq-error)'
              : GROUP_COLOUR[spec?.group ?? 'Flow'];
        return (
          <g key={n.id}>
            <rect x={n.x} y={n.y} width={NODE_W} height={NODE_H} rx={12} className="art-node" />
            <rect x={n.x + 12} y={n.y} width={NODE_W - 24} height={7} fill={colour} />
            <text x={n.x + 18} y={n.y + 36} className="art-text art-title">
              {spec?.title ?? n.type}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

/** The picture for a template tile, or null for a Python file (which shows its code instead). */
export function TemplatePreview({ path, text }: { path: string; text: string }) {
  if (!isBlocksFile(path) && !isFlowFile(path)) return null;
  return (
    <span className="template-art" role="img" aria-label="Preview of the template">
      {isBlocksFile(path) ? <BlocksSnapshot text={text} /> : <FlowArt text={text} />}
    </span>
  );
}
