export type MotionPreference = 'system' | 'full' | 'reduced';

export const MOTION_STORAGE_KEY = 'seventh_reboot_effects_motion';
export const LEGACY_MOTION_STORAGE_KEY = 'seventh_reboot_interaction_reduced_motion';

export function resolveStoredMotion(value: string | null, legacy: string | null): MotionPreference {
  if (value === 'system' || value === 'full' || value === 'reduced') return value;
  // The old interaction screen also wrote false automatically on first mount.
  // Only an old true is evidence of a request to reduce motion.
  return legacy === 'true' ? 'reduced' : 'system';
}

export function shouldReduceMotion(preference: MotionPreference, systemReduced: boolean): boolean {
  return preference === 'reduced' || (preference === 'system' && systemReduced);
}
