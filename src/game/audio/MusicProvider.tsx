import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { MUSIC_STORAGE_KEY, parseMusicPreferences, type MusicPreferences, type MusicScene } from './cues';
import { MusicEngine, type MusicStatus } from './MusicEngine';

type MusicContextValue = MusicPreferences & {
  status: MusicStatus;
  cue: MusicScene;
  setEnabled: (enabled: boolean) => void;
  setVolume: (volume: number) => void;
  setScene: (scene: MusicScene) => void;
};
const MusicContext = createContext<MusicContextValue | null>(null);

export function MusicProvider({ children }: { children: ReactNode }) {
  const [preferences, setPreferences] = useState(() => {
    try { return parseMusicPreferences(localStorage.getItem(MUSIC_STORAGE_KEY)); }
    catch { return parseMusicPreferences(null); }
  });
  const [status, setStatus] = useState<MusicStatus>('idle');
  const [cue, setCue] = useState<MusicScene>(null);
  const engineRef = useRef<MusicEngine | null>(null);
  const sceneRef = useRef<MusicScene>(null);
  const preferencesRef = useRef(preferences);
  useEffect(() => {
    const engine = new MusicEngine({ base: import.meta.env.BASE_URL, onStatus: setStatus });
    engineRef.current = engine;
    engine.setPreferences(preferencesRef.current);
    engine.setVisible(!document.hidden);
    engine.setScene(sceneRef.current);
    const unlock = () => { void engine.unlock(); };
    const visibility = () => engine.setVisible(!document.hidden);
    document.addEventListener('pointerdown', unlock, true);
    document.addEventListener('keydown', unlock, true);
    document.addEventListener('visibilitychange', visibility);
    return () => {
      document.removeEventListener('pointerdown', unlock, true);
      document.removeEventListener('keydown', unlock, true);
      document.removeEventListener('visibilitychange', visibility);
      engine.dispose(); engineRef.current = null;
    };
  }, []);
  useEffect(() => {
    preferencesRef.current = preferences;
    engineRef.current?.setPreferences(preferences);
    try { localStorage.setItem(MUSIC_STORAGE_KEY, JSON.stringify(preferences)); } catch { /* Session controls remain available. */ }
  }, [preferences]);
  const setScene = useCallback((scene: MusicScene) => { sceneRef.current = scene; setCue(scene); engineRef.current?.setScene(scene); }, []);
  const setEnabled = useCallback((enabled: boolean) => setPreferences(current => ({ ...current, enabled })), []);
  const setVolume = useCallback((volume: number) => setPreferences(current => ({ ...current, volume: Number.isFinite(volume) ? Math.min(1, Math.max(0, volume)) : current.volume })), []);
  const value = useMemo(() => ({ ...preferences, status, cue, setScene, setEnabled, setVolume }), [preferences, status, cue, setScene, setEnabled, setVolume]);
  return <MusicContext.Provider value={value}>{children}</MusicContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components -- provider and hook share one context
export function useMusic() {
  const value = useContext(MusicContext);
  if (!value) throw new Error('useMusic requires MusicProvider');
  return value;
}
