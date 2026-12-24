import { resolveFinalEndingNode } from '../src/game/endings.ts';
import {
  applySpecialInteractionCompletion,
  matchesInteractionCondition,
  matchesInteractionPrerequisite,
} from '../src/game/interactions/logic.ts';
import {
  applyPersistentStoryNodeEffects,
  applyStoryChoiceEffects,
  applyTimedChoiceTimeoutEffects,
} from '../src/game/state.ts';
import { defaultStats } from '../src/game/storage.ts';
import { storyNodeMap, type Choice, type StoryNode } from '../src/game/story.ts';
import type { GameStats, SealableMemoryAnchor, SpecialInteractionCompletion } from '../src/game/types.ts';

export type WalkPolicy = {
  /** Return the index of a visible choice, or 'timeout' on a timed node. */
  choose(node: StoryNode, visible: Choice[], stats: GameStats): number | 'timeout';
  observerName?: string;
  sealedAnchor?: SealableMemoryAnchor;
};

export type WalkResult = {
  /** Nodes the player actually saw, in order. */
  seen: string[];
  stats: GameStats;
  endNodeId: string;
};

function visibleChoices(node: StoryNode, stats: GameStats): Choice[] {
  return (node.choices ?? []).filter(choice => {
    if (choice.visibilityCondition === 'n7-proof-succeeded') return stats.n7ProofSucceeded;
    // The @6 cards always leave exactly one of these readable; any single one is representative.
    return choice.visibilityCondition === undefined || choice.visibilityCondition === 'legacy-ef-both';
  });
}

function succeed(node: StoryNode, stats: GameStats, seal: SealableMemoryAnchor): SpecialInteractionCompletion {
  switch (node.interactionKind) {
    case 'bulkhead-isolation': return { kind: 'bulkhead-isolation', routeKey: 'safe' };
    case 'sealed-record-order': return { kind: 'sealed-record-order', routeKey: 'success' };
    case 'power-routing': return { kind: 'power-routing', routeKey: 'success', attempt: 1 };
    case 'memory-seal': return { kind: 'memory-seal', routeKey: seal, anchor: seal };
    case 'course-lock': return { kind: 'course-lock', routeKey: 'success' };
    case 'protocol-cut': return { kind: 'protocol-cut', routeKey: 'success' };
    default: {
      const anchor = stats.temporaryAnchorSealed;
      return anchor
        ? { kind: 'memory-restore', routeKey: anchor, anchor }
        : { kind: 'memory-restore', routeKey: 'none' };
    }
  }
}

/** Plays the story with the same routing rules as the app, always succeeding at interactions. */
export function walkStory(policy: WalkPolicy, startId = 'PRO-0001', startStats: Partial<GameStats> = {}): WalkResult {
  let stats: GameStats = { ...defaultStats, memoryAnchors: [], recallOutcomes: {}, ...startStats };
  const seen: string[] = [];
  let id = startId;
  for (let steps = 0; steps < 5000; steps += 1) {
    const node = storyNodeMap.get(id);
    if (!node) throw new Error(`Walk reached a missing node: ${id}`);
    stats = applyPersistentStoryNodeEffects(stats, id);
    if (node.directCondition && matchesInteractionPrerequisite(stats, node.directCondition)) {
      id = node.directConditionNextId!;
      continue;
    }
    if (node.interactionCondition && !matchesInteractionCondition(stats, node.interactionCondition)) {
      id = node.conditionElseNextId ?? node.nextId!;
      continue;
    }
    if (node.interactionPrerequisite && !matchesInteractionPrerequisite(stats, node.interactionPrerequisite)) {
      id = id === 'CH05B-0029' ? 'CH05B-0017' : node.nextId!;
      continue;
    }
    seen.push(id);
    if (node.memoryAnchor && !stats.memoryAnchors.includes(node.memoryAnchor)) {
      stats = { ...stats, memoryAnchors: [...stats.memoryAnchors, node.memoryAnchor] };
    }
    // A fatal run returns to the menu before the Reboot 08 link, so the walk stops there too.
    if (node.type === 'end' || node.type === 'menu') return { seen, stats, endNodeId: id };
    if (node.type === 'choice') {
      const visible = visibleChoices(node, stats);
      if (visible.length === 0) throw new Error(`${id} shows no choice`);
      const picked = policy.choose(node, visible, stats);
      if (picked === 'timeout') {
        if (!node.timeoutNextId) throw new Error(`${id} cannot time out`);
        stats = applyTimedChoiceTimeoutEffects(stats, id);
        id = node.timeoutNextId;
      } else {
        stats = applyStoryChoiceEffects(stats, visible[picked]);
        id = visible[picked].nextId;
      }
    } else if (node.type === 'interaction' && node.interactionKind) {
      const completion = succeed(node, stats, policy.sealedAnchor ?? 'maintenance_board');
      stats = applySpecialInteractionCompletion(stats, completion);
      id = node.interactionNextIds?.[completion.routeKey] ?? node.nextId!;
    } else if (node.type === 'input') {
      if (node.inputVariable === 'observerName') stats = { ...stats, observerName: policy.observerName ?? 'Lin' };
      id = node.nextId!;
    } else {
      id = id === 'FIN-0044' ? resolveFinalEndingNode(stats) : node.nextId!;
    }
  }
  throw new Error('Walk did not reach an ending');
}
