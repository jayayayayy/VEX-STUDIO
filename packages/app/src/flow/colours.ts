import type { NodeGroup } from '@viq/flow-engine';

/** The colour of each group of steps, shared by the canvas and template previews. */
export const GROUP_COLOUR: Record<NodeGroup, string> = {
  Flow: '#d9711f',
  Drive: '#6c5fe0',
  Motors: '#2b7fd4',
  Screen: '#a654c4',
  Sensing: '#1a98ab',
};
