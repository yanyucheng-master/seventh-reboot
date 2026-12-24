import { hasEnoughRecalls } from './recall';
import type { EndingType, GameStats } from './types';

/**
 * 坏结局：拒绝关闭第七协议。
 * 真结局：接受告别，六个记错时刻至少五次说实话，并答对最后一问。
 * 其余为普通结局。信任、锚点和档案都不参与判定。
 */
export function determineEnding(stats: GameStats): EndingType {
  if (!stats.acceptFarewell || stats.finalChoice === 'refuse_farewell') {
    return 'bad';
  }
  return hasEnoughRecalls(stats) && stats.firstMessageCorrect ? 'true' : 'normal';
}

export function resolveEndingStart(requestedNextId: string): string {
  if (requestedNextId === 'END-B-0001') return 'END-B-0001';
  return requestedNextId;
}

export function resolveFinalEndingNode(stats: GameStats): 'END-T-0001' | 'END-N-0001' | 'END-B-0001' {
  const ending = determineEnding(stats);
  if (ending === 'bad') return 'END-B-0001';
  return ending === 'true' ? 'END-T-0001' : 'END-N-0001';
}
