import { BLOCKS_TEMPLATES, compileBlocks } from '@viq/blocks-engine';
import { FLOW_TEMPLATES, compileFlow } from '@viq/flow-engine';

export interface ProgramProblem {
  severity: 'error' | 'warning';
  message: string;
}

export type ProgramResult =
  { ok: true; python: string; problems: ProgramProblem[] } | { ok: false; error: string };

export const isBlocksFile = (path: string) => path.toLowerCase().endsWith('.blocks');
export const isFlowFile = (path: string) => path.toLowerCase().endsWith('.flow');
/** Files made by a visual editor, whose Python is generated. */
export const isVisualFile = (path: string) => isBlocksFile(path) || isFlowFile(path);

/** The Python a file stands for: itself for Python, the generated program for blocks and flows. */
export function pythonFor(path: string, text: string): ProgramResult {
  if (isBlocksFile(path)) return compileBlocks(text, path);
  if (isFlowFile(path)) return compileFlow(text, path);
  return { ok: true, python: text, problems: [] };
}

/** The part of a program worth previewing: for visual files, what runs after the device setup. */
export function previewSource(path: string, text: string): string {
  if (!isVisualFile(path)) return text;
  const res = pythonFor(path, text);
  if (!res.ok) return '';
  const cut = res.python.lastIndexOf('\n\n\n');
  return cut === -1 ? res.python : res.python.slice(cut + 3);
}

/** Starting content for a new file of this type. */
export function initialContent(path: string): string {
  if (isBlocksFile(path)) return BLOCKS_TEMPLATES.empty;
  if (isFlowFile(path)) return FLOW_TEMPLATES.empty;
  return '';
}
