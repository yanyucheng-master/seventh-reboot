import { storyNodes } from './story';

/**
 * Nodes added later get numbers at the end of their chapter but sit in the middle of the script,
 * so "earlier" and "later" must follow the script, never the digits in the id.
 */
const POSITIONS = new Map(storyNodes.map((node, index) => [node.id, index]));

export function isStoryNodeWithin(nodeId: string, firstId: string, lastId: string): boolean {
  const position = POSITIONS.get(nodeId);
  const first = POSITIONS.get(firstId);
  const last = POSITIONS.get(lastId);
  return position !== undefined && first !== undefined && last !== undefined
    && position >= first && position <= last;
}

export function isStoryNodeAtOrAfter(nodeId: string, referenceId: string): boolean {
  const position = POSITIONS.get(nodeId);
  const reference = POSITIONS.get(referenceId);
  return position !== undefined && reference !== undefined && position >= reference;
}
