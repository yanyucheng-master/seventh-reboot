import type { EndingHintId, GameStats, RecallId, RecallOutcome } from './types';

/** In story order. */
export const RECALL_IDS: readonly RecallId[] = ['n7', 'board', 'fear', 'candy', 'dream', 'flower'];
export const RECALL_OUTCOMES: readonly RecallOutcome[] = ['told', 'soothed', 'dodged'];

/** The true ending needs an honest answer in at least this many of the six moments. */
export const TRUE_ENDING_MIN_TOLD = 5;

/** Trust only changes how a few lines sound. */
export const HIGH_TRUST_MIN = 4;

/** Moments that have already happened when the captain asks whether the player can be relied on. */
const RECALLS_BEFORE_CAPTAIN: readonly RecallId[] = ['n7', 'board', 'fear', 'candy', 'dream'];
const RELIABLE_MIN_TOLD = 4;

export function isRecallId(value: unknown): value is RecallId {
  return RECALL_IDS.includes(value as RecallId);
}

export function isRecallOutcome(value: unknown): value is RecallOutcome {
  return RECALL_OUTCOMES.includes(value as RecallOutcome);
}

function countTold(stats: GameStats, ids: readonly RecallId[]): number {
  return ids.filter(id => stats.recallOutcomes[id] === 'told').length;
}

export function countToldRecalls(stats: GameStats): number {
  return countTold(stats, RECALL_IDS);
}

export function getMissedRecalls(stats: GameStats): RecallId[] {
  return RECALL_IDS.filter(id => stats.recallOutcomes[id] !== 'told');
}

export function hasEnoughRecalls(stats: GameStats): boolean {
  return countToldRecalls(stats) >= TRUE_ENDING_MIN_TOLD;
}

/**
 * Stable from the sixth night on: the last moment (the flower) is deliberately left out, so the
 * captain scene and the seventh-day confession always agree with each other.
 */
export function isObserverReliable(stats: GameStats): boolean {
  return stats.recallOutcomes.dream !== 'soothed'
    && countTold(stats, RECALLS_BEFORE_CAPTAIN) >= RELIABLE_MIN_TOLD;
}

const RECALL_CONDITION = /^(told|soothed|dodged|missed)([A-Z][A-Za-z0-9]*)$/;

const DERIVED_CONDITIONS: Record<string, (stats: GameStats) => boolean> = {
  observerReliable: isObserverReliable,
  recallEnough: hasEnoughRecalls,
  recallPerfect: stats => countToldRecalls(stats) === RECALL_IDS.length,
  trustHigh: stats => stats.trust >= HIGH_TRUST_MIN,
  observerNamed: stats => stats.observerName.length > 0,
};

function parseRecallCondition(key: string): { mode: RecallOutcome | 'missed'; id: RecallId } | null {
  const match = RECALL_CONDITION.exec(key);
  if (!match) return null;
  const id = `${match[2][0].toLowerCase()}${match[2].slice(1)}`;
  return isRecallId(id) ? { mode: match[1] as RecallOutcome | 'missed', id } : null;
}

/** Condition keys a story node may use besides plain save fields, e.g. toldBoard or missedCandy. */
export function isDerivedConditionKey(key: string): boolean {
  return key in DERIVED_CONDITIONS || parseRecallCondition(key) !== null;
}

export function resolveStoryCondition(stats: GameStats, key: string): unknown {
  const recall = parseRecallCondition(key);
  if (recall) {
    const outcome = stats.recallOutcomes[recall.id];
    return recall.mode === 'missed' ? outcome !== 'told' : outcome === recall.mode;
  }
  const derived = DERIVED_CONDITIONS[key];
  if (derived) return derived(stats);
  return (stats as unknown as Record<string, unknown>)[key];
}

/**
 * When the link closes, pick one thing that did not match. It names a moment, never the answer.
 * A true ending can still have one left if the player kept it from her to the end.
 */
export function pickEndingHint(stats: GameStats, random: () => number = Math.random): EndingHintId | null {
  const candidates: EndingHintId[] = [...getMissedRecalls(stats)];
  if (!stats.firstMessageCorrect) candidates.push('first_message');
  // One missed moment is still within reach of the true ending, so it is not what went wrong.
  const relevant = hasEnoughRecalls(stats) && !stats.firstMessageCorrect
    ? (['first_message'] as EndingHintId[])
    : candidates;
  if (relevant.length === 0) return null;
  return relevant[Math.min(relevant.length - 1, Math.floor(random() * relevant.length))];
}

export const OBSERVER_NAME_MAX_LENGTH = 12;

/** The name is shown inside chat bubbles and the epilogue, so keep it to one clean line. */
export function normalizeObserverName(value: unknown): string {
  if (typeof value !== 'string') return '';
  const singleLine = value.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, ' ').replace(/\s+/g, ' ').trim();
  return [...singleLine].slice(0, OBSERVER_NAME_MAX_LENGTH).join('').trim();
}

const OBSERVER_NAME_TOKEN = '{observerName}';

export function fillObserverName(content: string, name: string): string {
  return content.includes(OBSERVER_NAME_TOKEN)
    ? content.split(OBSERVER_NAME_TOKEN).join(name || 'Observer-01')
    : content;
}
