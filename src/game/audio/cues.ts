import { isStoryNodeAtOrAfter, isStoryNodeWithin } from '../storyOrder';
import type { GameScreen, SpecialInteractionKind } from '../types';

export const MUSIC_CUES = ['main', 'first-contact', 'memory', 'decipher', 'crisis', 'farewell'] as const;
export type MusicCue = typeof MUSIC_CUES[number];
export type MusicScene = MusicCue | null;

export function musicAssetUrl(cue: MusicCue, base = '/'): string {
  return `${base}assets/audio/${cue}.mp3`;
}

/** First and last node of each stretch that leaves the main theme. */
export const CRISIS_STRETCH = ['CH03-0125', 'CH03-0166'] as const;
export const MEMORY_STRETCHES: ReadonlyArray<readonly [string, string]> = [
  ['CH01-0120', 'CH01-0169'],
  ['CH01-0190', 'CH01-0210'],
  ['CH02-0073', 'CH02-0242'],
  ['CH03-0001', 'CH03-0045'],
  ['CH04-0060', 'CH04-0100'],
  ['CH05B-0052', 'CH05B-0075'],
];

function isMemoryStretch(nodeId: string): boolean {
  return MEMORY_STRETCHES.some(([first, last]) => isStoryNodeWithin(nodeId, first, last));
}

export function resolveMusicCue(input: {
  screen: GameScreen;
  nodeId?: string | null;
  interaction?: SpecialInteractionKind;
  reboot08?: boolean;
}): MusicScene {
  const { screen, nodeId, interaction, reboot08 } = input;
  if (screen === 'menu') return reboot08 ? null : 'main';
  if (!nodeId) return null;
  if (/^END-B-/.test(nodeId) || /^CH03-015[2-7]$/.test(nodeId)) return null;
  if (nodeId === 'CH05B-0107' || /^FIN-000[1-5]$/.test(nodeId)) return null;
  if (interaction === 'memory-seal' || interaction === 'memory-restore') return 'memory';
  if (interaction === 'sealed-record-order') return 'decipher';
  if (interaction) return 'crisis';
  if (/^END-[TN]-|^EPILOGUE-/.test(nodeId)) return 'farewell';
  if (nodeId.startsWith('FIN-')) return 'farewell';
  if (nodeId.startsWith('PRO-')) return isStoryNodeAtOrAfter(nodeId, 'PRO-0011') ? 'first-contact' : null;
  if (nodeId.startsWith('CH05A-')) return 'decipher';
  if (isMemoryStretch(nodeId)) return 'memory';
  if (nodeId.startsWith('CH05B-') || isStoryNodeWithin(nodeId, ...CRISIS_STRETCH)) return 'crisis';
  return 'main';
}

export const MUSIC_STORAGE_KEY = 'seventh-reboot-music-v1';
export type MusicPreferences = { enabled: boolean; volume: number };
export const DEFAULT_MUSIC_PREFERENCES: MusicPreferences = { enabled: true, volume: 0.65 };

export function parseMusicPreferences(raw: string | null): MusicPreferences {
  try {
    const value: unknown = JSON.parse(raw ?? 'null');
    if (!value || typeof value !== 'object') return { ...DEFAULT_MUSIC_PREFERENCES };
    const stored = value as Record<string, unknown>;
    return {
      enabled: typeof stored.enabled === 'boolean' ? stored.enabled : true,
      volume: typeof stored.volume === 'number' && Number.isFinite(stored.volume)
        ? Math.min(1, Math.max(0, stored.volume)) : DEFAULT_MUSIC_PREFERENCES.volume,
    };
  } catch { return { ...DEFAULT_MUSIC_PREFERENCES }; }
}
