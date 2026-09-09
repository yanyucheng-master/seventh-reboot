import type { GlitchLevel, MessageType } from '../types';

export type SignalGlitchTone = 'error' | 'success' | 'neutral';
export type SignalGlitchStyle = 'standard' | 'fragment' | 'disconnect';
export type SignalGlitchCue = {
  level: GlitchLevel;
  tone: SignalGlitchTone;
  style: SignalGlitchStyle;
  duration: number;
  bypassCooldown: boolean;
  affectsCooldown: boolean;
  haptic: boolean;
};

type SignalNode = { id: string; type: MessageType; glitchLevel?: GlitchLevel; isGlitch?: boolean };
type AuthoredCue = Pick<SignalGlitchCue, 'level' | 'tone'> & Partial<SignalGlitchCue>;

// Stable story events own the performance; translated prose never classifies it.
const EVENT_CUES: Readonly<Record<string, AuthoredCue | null>> = {
  'PRO-0003': { level: 2, tone: 'neutral', style: 'fragment', duration: 680, bypassCooldown: true, affectsCooldown: false, haptic: false },
  'PRO-0005': null, // The message itself drops out; the whole screen stays readable.
  'PRO-0008': { level: 2, tone: 'error', style: 'disconnect', duration: 980, bypassCooldown: true, haptic: false },
  'CH03-0107': { level: 1, tone: 'neutral' },
  'CH03-0108': null, // Physiology telemetry is not a second communications fault.
  'CH03-0152': { level: 2, tone: 'error' },
  'CH03-0155': { level: 3, tone: 'error' },
  'CH03-0156': { level: 2, tone: 'neutral' },
  'CH03-0160': { level: 2, tone: 'neutral' },
  'CH03-0163': { level: 2, tone: 'error', style: 'disconnect' },
  'CH03-0164': { level: 1, tone: 'neutral' },
  'CH03-0165': { level: 2, tone: 'error', duration: 1300 },
  'CH03-0166': { level: 2, tone: 'error', duration: 1300 },
  'CH03-0167': { level: 1, tone: 'success', bypassCooldown: true, haptic: false },
  'CH05B-0020': { level: 2, tone: 'error' },
  'CH05B-0103': { level: 1, tone: 'success', haptic: false },
  'CH05B-0104': { level: 2, tone: 'neutral' },
  'CH05B-0107': { level: 3, tone: 'error', style: 'disconnect' },
  'END-B-0004': { level: 3, tone: 'error' },
  'END-B-0005': { level: 2, tone: 'error' },
  'END-B-0006': { level: 2, tone: 'error' },
  'END-B-0007': { level: 2, tone: 'error' },
  'END-B-0016': { level: 1, tone: 'neutral' },
  'END-B-0017': { level: 1, tone: 'neutral' },
  'END-B-0018': { level: 1, tone: 'neutral' },
  'END-B-0019': { level: 2, tone: 'neutral', bypassCooldown: true, haptic: false },
};

export const SIGNAL_GLITCH_COOLDOWN_MS = 9000;
export const REBOOT_RECOVERY_DURATION_MS = 3600;

export function getSignalGlitchCue(node: SignalNode): SignalGlitchCue | null {
  let authored = EVENT_CUES[node.id];
  if (authored === null) return null;
  if (!authored) {
    if (node.type === 'disconnect' || node.type === 'reconnectFailed' || node.type === 'signalError') {
      authored = { level: node.glitchLevel ?? 2, tone: 'error' };
    } else if (node.type === 'glitch' || node.isGlitch) {
      authored = { level: node.glitchLevel ?? 1, tone: 'neutral' };
    } else {
      return null;
    }
  }
  return {
    style: 'standard',
    duration: authored.level === 3 ? 1600 : authored.level === 2 ? 1250 : 880,
    bypassCooldown: false,
    affectsCooldown: true,
    haptic: authored.tone === 'error',
    ...authored,
  };
}

export function getSignalGlitchLevel(node: SignalNode): GlitchLevel | null {
  return getSignalGlitchCue(node)?.level ?? null;
}
