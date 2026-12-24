import type { GameScreen, SpecialInteractionKind } from '../types';

export const MUSIC_CUES = ['main', 'first-contact', 'memory', 'decipher', 'crisis', 'farewell'] as const;
export type MusicCue = typeof MUSIC_CUES[number];
export type MusicScene = MusicCue | null;

export function musicAssetUrl(cue: MusicCue, base = '/'): string {
  return `${base}assets/audio/${cue}.mp3`;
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
  if (nodeId.startsWith('PRO-')) return Number(nodeId.slice(4)) >= 11 ? 'first-contact' : null;
  if (nodeId.startsWith('CH05A-')) return 'decipher';
  if (nodeId.startsWith('CH05B-')) {
    const n = Number(nodeId.slice(6));
    if (n >= 49 && n <= 75) return 'memory';
    return 'crisis';
  }
  const match = /^CH(\d{2})-(\d{4})$/.exec(nodeId);
  if (match) {
    const chapter = Number(match[1]);
    const n = Number(match[2]);
    if (chapter === 3 && n >= 125 && n <= 166) return 'crisis';
    if ((chapter === 1 && ((n >= 120 && n <= 169) || n >= 190))
      || (chapter === 2 && n >= 70)
      || (chapter === 3 && n <= 45)
      || (chapter === 4 && n >= 60 && n <= 100)) return 'memory';
  }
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
