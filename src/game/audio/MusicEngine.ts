import { musicAssetUrl, type MusicCue, type MusicScene, type MusicPreferences } from './cues';
import { softenLoopBoundary } from './loop';

export type MusicStatus = 'idle' | 'blocked' | 'loading' | 'playing' | 'paused' | 'error';
type Voice = { cue: MusicCue; source: AudioBufferSourceNode; gain: GainNode; fading: boolean };
type EngineOptions = {
  createContext?: () => AudioContext;
  fetchAudio?: (url: string, signal: AbortSignal) => Promise<ArrayBuffer>;
  base?: string;
  onStatus?: (status: MusicStatus) => void;
};

/** Decoded buffers loop on the audio clock, independent of React and message timers. */
export class MusicEngine {
  private options: EngineOptions;
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  private voices = new Set<Voice>();
  private cache = new Map<MusicCue, AudioBuffer>();
  private abort: AbortController | null = null;
  private desired: MusicScene = null;
  private preferences: MusicPreferences = { enabled: true, volume: 0.65 };
  private visible = true;
  private unlocked = false;
  private disposed = false;
  private revision = 0;
  private loading: MusicCue | null = null;

  constructor(options: EngineOptions = {}) { this.options = options; }

  private status(value: MusicStatus) { if (!this.disposed) this.options.onStatus?.(value); }

  async unlock() {
    if (this.disposed || !this.visible) return;
    try {
      if (!this.context) {
        this.context = this.options.createContext?.() ?? new AudioContext();
        this.master = this.context.createGain();
        this.master.gain.value = this.preferences.enabled ? this.preferences.volume : 0;
        this.master.connect(this.context.destination);
      }
      // resume() must be invoked in the trusted gesture's call stack.
      await this.context.resume();
      if (this.disposed) return;
      this.unlocked = this.context.state === 'running';
      if (this.unlocked) void this.sync();
      else this.status('blocked');
    } catch { this.status('blocked'); }
  }

  setScene(cue: MusicScene) {
    if (this.desired === cue) return;
    this.desired = cue;
    this.revision++;
    this.abort?.abort();
    this.loading = null;
    void this.sync();
  }

  setPreferences(preferences: MusicPreferences) {
    this.preferences = { ...preferences, volume: Math.min(1, Math.max(0, preferences.volume)) };
    if (this.context && this.master) {
      const now = this.context.currentTime;
      this.master.gain.cancelScheduledValues(now);
      this.master.gain.setTargetAtTime(preferences.enabled ? this.preferences.volume : 0, now, 0.08);
    }
    if (!preferences.enabled || preferences.volume === 0) {
      this.revision++;
      this.abort?.abort();
      this.loading = null;
      this.retireAll(0.25);
      this.status('paused');
    } else void this.sync();
  }

  setVisible(visible: boolean) {
    this.visible = visible;
    if (!this.context) return;
    if (!visible) {
      // Suspending preserves the exact playback position and stops background audio/CPU work.
      void this.context.suspend().catch(() => {});
      this.status('paused');
    } else if (this.unlocked) {
      void this.context.resume().then(() => { if (!this.disposed && this.visible) void this.sync(); }).catch(() => this.status('blocked'));
    }
  }

  private retire(voice: Voice, seconds: number) {
    if (!this.context || voice.fading) return;
    voice.fading = true;
    const now = this.context.currentTime;
    if (typeof voice.gain.gain.cancelAndHoldAtTime === 'function') voice.gain.gain.cancelAndHoldAtTime(now);
    else {
      const value = voice.gain.gain.value;
      voice.gain.gain.cancelScheduledValues(now);
      voice.gain.gain.setValueAtTime(value, now);
    }
    voice.gain.gain.linearRampToValueAtTime(0, now + seconds);
    voice.source.stop(now + seconds + 0.03);
  }

  private retireAll(seconds: number) { for (const voice of this.voices) this.retire(voice, seconds); }

  private async sync() {
    const cue = this.desired;
    if (this.disposed) return;
    if (!cue) { this.retireAll(1.5); this.status('idle'); return; }
    if (!this.preferences.enabled || this.preferences.volume === 0 || !this.visible) return;
    if (!this.context || !this.master || !this.unlocked || this.context.state !== 'running') { this.status('blocked'); return; }
    if ([...this.voices].some(voice => voice.cue === cue && !voice.fading)) { this.status('playing'); return; }
    if (this.loading === cue) return;
    const revision = this.revision;
    const context = this.context;
    this.loading = cue;
    const abort = new AbortController();
    this.abort = abort;
    this.status('loading');
    try {
      let buffer = this.cache.get(cue);
      if (!buffer) {
        const url = musicAssetUrl(cue, this.options.base);
        const bytes = this.options.fetchAudio
          ? await this.options.fetchAudio(url, abort.signal)
          : await fetch(url, { signal: abort.signal }).then(response => {
            if (!response.ok) throw new Error(`Music load failed: ${response.status}`);
            return response.arrayBuffer();
          });
        if (this.disposed || revision !== this.revision) return;
        buffer = await context.decodeAudioData(bytes);
        if (this.disposed || revision !== this.revision) return;
        softenLoopBoundary(buffer);
        this.cache.set(cue, buffer);
        // Keep memory bounded on mobile. Playing sources retain their own buffers until stopped.
        while (this.cache.size > 2) this.cache.delete(this.cache.keys().next().value!);
      }
      if (!this.visible || this.disposed || revision !== this.revision || !this.preferences.enabled) return;
      const source = context.createBufferSource();
      const gain = context.createGain();
      source.buffer = buffer;
      source.loop = true;
      source.connect(gain);
      gain.connect(this.master!);
      const voice: Voice = { cue, source, gain, fading: false };
      source.onended = () => { source.disconnect(); gain.disconnect(); this.voices.delete(voice); };
      // Rapid skips may leave retiring voices. Stop oldest voices before adding a third.
      while (this.voices.size >= 2) {
        const oldest = this.voices.values().next().value!;
        oldest.source.stop(); oldest.source.disconnect(); oldest.gain.disconnect(); this.voices.delete(oldest);
      }
      this.retireAll(2.5);
      const now = context.currentTime;
      gain.gain.setValueAtTime(0, now);
      gain.gain.linearRampToValueAtTime(1, now + 2.5);
      this.voices.add(voice);
      source.start();
      this.status('playing');
    } catch {
      if (!this.disposed && revision === this.revision && !abort.signal.aborted) {
        this.retireAll(1);
        this.status('error');
      }
    } finally { if (revision === this.revision) this.loading = null; }
  }

  dispose() {
    this.disposed = true;
    this.revision++;
    this.abort?.abort();
    for (const voice of this.voices) { voice.source.stop(); voice.source.disconnect(); voice.gain.disconnect(); }
    this.voices.clear(); this.cache.clear();
    void this.context?.close().catch(() => {});
  }
}
