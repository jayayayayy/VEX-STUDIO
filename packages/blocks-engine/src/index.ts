export * from './doc';
export { BLOCK_DEFINITIONS, STANDARD_BLOCKS, TOOLBOX, type BlockDefinition } from './blocks';
export {
  blocksToIR,
  deviceDecls,
  toIdentifier,
  type BlocksProblem,
  type Conversion,
} from './to-ir';
export { BLOCKS_TEMPLATES } from './templates';

import { toPython } from '@viq/vex-ir';
import { parseBlocksDoc } from './doc';
import { blocksToIR, type BlocksProblem } from './to-ir';

export type BlocksCompileResult =
  { ok: true; python: string; problems: BlocksProblem[] } | { ok: false; error: string };

/** Blocks file text -> Python, with problems. */
export function compileBlocks(text: string, sourcePath: string): BlocksCompileResult {
  const parsed = parseBlocksDoc(text);
  if (!parsed.ok) return parsed;
  const { program, problems } = blocksToIR(parsed.doc, sourcePath);
  return { ok: true, python: toPython(program), problems };
}
