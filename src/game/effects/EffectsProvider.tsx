import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react';
import { LEGACY_MOTION_STORAGE_KEY, MOTION_STORAGE_KEY, resolveStoredMotion, shouldReduceMotion, type MotionPreference } from './motion';

const MOTION_QUERY = '(prefers-reduced-motion: reduce)';
const forceReducedForPreview = import.meta.env.DEV
  && typeof window !== 'undefined'
  && new URLSearchParams(window.location.search).get('testReducedMotion') === '1';

function subscribeMotion(onChange: () => void) {
  const query = window.matchMedia(MOTION_QUERY);
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
}

function subscribeVisibility(onChange: () => void) {
  document.addEventListener('visibilitychange', onChange);
  return () => document.removeEventListener('visibilitychange', onChange);
}

type EffectsContextValue = {
  preference: MotionPreference;
  setPreference: (preference: MotionPreference) => void;
  reducedMotion: boolean;
  pageVisible: boolean;
};

const EffectsContext = createContext<EffectsContextValue>({
  preference: 'system',
  setPreference: () => {},
  reducedMotion: false,
  pageVisible: true,
});

export function EffectsProvider({ children }: { children: ReactNode }) {
  const [preference, setPreference] = useState<MotionPreference>(() => {
    try {
      return resolveStoredMotion(localStorage.getItem(MOTION_STORAGE_KEY), localStorage.getItem(LEGACY_MOTION_STORAGE_KEY));
    } catch {
      return 'system';
    }
  });
  const systemReduced = useSyncExternalStore(subscribeMotion, () => window.matchMedia(MOTION_QUERY).matches, () => false);
  const pageVisible = useSyncExternalStore(subscribeVisibility, () => !document.hidden, () => true);
  const reducedMotion = forceReducedForPreview || shouldReduceMotion(preference, systemReduced);

  useLayoutEffect(() => {
    const root = document.documentElement;
    root.dataset.motion = reducedMotion ? 'reduced' : 'full';
    root.dataset.effectsPaused = pageVisible ? 'false' : 'true';
    return () => {
      delete root.dataset.motion;
      delete root.dataset.effectsPaused;
    };
  }, [pageVisible, reducedMotion]);

  useEffect(() => {
    try {
      localStorage.setItem(MOTION_STORAGE_KEY, preference);
    } catch { /* The session setting still works without storage. */ }
  }, [preference]);

  const value = useMemo(() => ({ preference, setPreference, reducedMotion, pageVisible }), [preference, reducedMotion, pageVisible]);
  return <EffectsContext.Provider value={value}>{children}</EffectsContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components -- provider and hook share one context
export function useEffects() {
  return useContext(EffectsContext);
}
