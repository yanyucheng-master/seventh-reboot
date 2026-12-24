import assert from 'node:assert/strict';
import { existsSync, statSync } from 'node:fs';
import { CRISIS_STRETCH, MEMORY_STRETCHES, MUSIC_CUES, musicAssetUrl, parseMusicPreferences, resolveMusicCue } from '../src/game/audio/cues';
import { MusicEngine } from '../src/game/audio/MusicEngine';
import { softenLoopBoundary } from '../src/game/audio/loop';
import { storyNodes } from '../src/game/story';

const cases: Array<[string, () => void | Promise<void>]> = [];
const test = (name: string, run: () => void | Promise<void>) => cases.push([name, run]);
const cue = (nodeId: string) => resolveMusicCue({ screen: 'playing', nodeId });

test('First contact starts with Nova rather than the damaged predecessor recording', () => {
  assert.equal(cue('PRO-0004'), null);
  assert.equal(cue('PRO-0010'), null);
  assert.equal(cue('PRO-0011'), 'first-contact');
  assert.equal(cue('CH01-0002'), 'main');
});
test('Fatal outcomes and carrier search stay silent; farewell begins when the link returns', () => {
  for (const id of ['CH03-0152', 'CH03-0157', 'END-B-0001', 'END-B-0028', 'CH05B-0107', 'FIN-0003']) assert.equal(cue(id), null, id);
  for (const id of ['FIN-0006', 'END-T-0005', 'END-N-0007']) assert.equal(cue(id), 'farewell', id);
  assert.equal(resolveMusicCue({ screen: 'menu', reboot08: true }), null);
  assert.equal(resolveMusicCue({ screen: 'menu' }), 'main');
});
test('All nine actual interaction entry points receive the intended scene', () => {
  const expected = { 'bulkhead-isolation': 'crisis', 'sealed-record-order': 'decipher', 'power-routing': 'crisis', 'memory-seal': 'memory', 'course-lock': 'crisis', 'protocol-cut': 'crisis', 'memory-restore': 'memory' };
  const nodes = storyNodes.filter(node => node.interactionKind);
  assert.equal(nodes.length, 9);
  for (const node of nodes) assert.equal(resolveMusicCue({ screen: 'playing', nodeId: node.id, interaction: node.interactionKind }), expected[node.interactionKind!], node.id);
});
test('Memory, danger, repaired link and final isolation have intentional boundaries', () => {
  assert.equal(cue('CH01-0137'), 'memory');
  assert.equal(cue('CH02-0080'), 'memory');
  assert.equal(cue('CH03-0006'), 'memory');
  assert.equal(cue('CH03-0144'), 'crisis');
  assert.equal(cue('CH03-0167'), 'main');
  assert.equal(cue('CH05A-0050'), 'decipher');
  assert.equal(cue('CH05B-GRAV-0001'), 'crisis');
  assert.equal(cue('CH05B-0069'), 'memory');
  assert.equal(cue('CH05B-0080'), 'crisis');
});
test('Every music boundary still exists, so deleting a line cannot silently mute a stretch', () => {
  const position = new Map(storyNodes.map((node, index) => [node.id, index]));
  for (const [first, last] of [CRISIS_STRETCH, ...MEMORY_STRETCHES]) {
    assert.ok(position.has(first) && position.has(last), `${first} – ${last} points at a missing node`);
    assert.ok(position.get(first)! < position.get(last)!, `${first} – ${last} is reversed`);
  }
  // Lines added inside a stretch keep its music even though their numbers are higher.
  assert.equal(cue('CH04-0224'), 'memory');
  assert.equal(cue('CH03-0252'), 'memory');
});
test('Saved volume is validated and relative assets work in packaged builds', () => {
  assert.deepEqual(parseMusicPreferences('{bad'), { enabled: true, volume: 0.65 });
  assert.deepEqual(parseMusicPreferences('{"enabled":false,"volume":2}'), { enabled: false, volume: 1 });
  assert.deepEqual(parseMusicPreferences('{"enabled":"false","volume":"0"}'), { enabled: true, volume: 0.65 });
  assert.equal(musicAssetUrl('main', './'), './assets/audio/main.mp3');
});

class Param {
  value = 0;
  cancelScheduledValues() {}
  cancelAndHoldAtTime() {}
  setTargetAtTime(value: number) { this.value = value; }
  setValueAtTime(value: number) { this.value = value; }
  linearRampToValueAtTime(value: number) { this.value = value; }
}
class Source {
  buffer: unknown; loop = false; started = false; stops: number[] = []; onended?: () => void;
  connect() {} disconnect() {}
  start() { this.started = true; }
  stop(time = 0) { this.stops.push(time); }
}
class Context {
  state = 'suspended'; currentTime = 10; destination = {}; sources: Source[] = [];
  createGain() { return { gain: new Param(), connect() {}, disconnect() {} }; }
  createBufferSource() { const s = new Source(); this.sources.push(s); return s; }
  async decodeAudioData() { return { sampleRate: 44100, length: 44100, numberOfChannels: 2, getChannelData: () => new Float32Array(44100) } as AudioBuffer; }
  async resume() { this.state = 'running'; }
  async suspend() { this.state = 'suspended'; }
  async close() { this.state = 'closed'; }
}
const flush = async () => { for (let i = 0; i < 12; i++) await Promise.resolve(); };
function harness(fetchAudio: (url: string, signal: AbortSignal) => Promise<ArrayBuffer> = async () => new ArrayBuffer(8)) {
  const context = new Context();
  const statuses: string[] = [];
  const engine = new MusicEngine({ createContext: () => context as unknown as AudioContext, fetchAudio, onStatus: status => statuses.push(status) });
  return { engine, context, statuses };
}
test('Playback requires a gesture, loops on the audio clock, and same-cue messages do not restart it', async () => {
  const { engine, context } = harness();
  engine.setScene('main'); await flush(); assert.equal(context.sources.length, 0);
  await engine.unlock(); await flush();
  assert.equal(context.sources.length, 1); assert.equal(context.sources[0].loop, true);
  for (let i = 0; i < 20; i++) engine.setScene('main');
  await flush(); assert.equal(context.sources.length, 1);
  engine.setVisible(false); assert.equal(context.state, 'suspended');
  engine.setVisible(true); await flush(); assert.equal(context.sources.length, 1);
  engine.dispose(); assert.equal(context.state, 'closed');
});
test('Slow old requests cannot play after the story has moved to another scene', async () => {
  let release!: (bytes: ArrayBuffer) => void;
  const { engine, context } = harness(url => url.includes('main.mp3') ? new Promise(resolve => { release = resolve; }) : Promise.resolve(new ArrayBuffer(8)));
  engine.setScene('main'); await engine.unlock();
  engine.setScene('crisis'); await flush(); assert.equal(context.sources.length, 1);
  release(new ArrayBuffer(8)); await flush(); assert.equal(context.sources.length, 1);
  engine.dispose();
});
test('Mute cancels in-flight loading and silence prevents stale resurrection', async () => {
  let release!: (bytes: ArrayBuffer) => void;
  const { engine, context } = harness(() => new Promise(resolve => { release = resolve; }));
  engine.setScene('memory'); await engine.unlock();
  engine.setPreferences({ enabled: false, volume: 0.65 });
  release(new ArrayBuffer(8)); await flush(); assert.equal(context.sources.length, 0);
  engine.setScene(null); engine.setPreferences({ enabled: true, volume: 0.65 });
  await flush(); assert.equal(context.sources.length, 0);
  engine.dispose();
});
test('Failed downloads are recoverable and disposed contexts cannot start playback', async () => {
  let fail = true;
  const { engine, context, statuses } = harness(async () => { if (fail) throw new Error('offline'); return new ArrayBuffer(8); });
  engine.setScene('main'); await engine.unlock(); await flush(); assert.ok(statuses.includes('error'));
  fail = false; await engine.unlock(); await flush(); assert.equal(context.sources.length, 1);
  engine.dispose(); engine.setScene('farewell'); await engine.unlock(); await flush(); assert.equal(context.sources.length, 1);
});
test('Rapid route changes bound active voices and use scheduled crossfades', async () => {
  const { engine, context } = harness();
  await engine.unlock();
  for (const scene of MUSIC_CUES) { engine.setScene(scene); await flush(); }
  assert.ok(context.sources.slice(0, -1).every(source => source.stops.length > 0));
  assert.ok(context.sources.filter(source => !source.stops.includes(0)).length <= 2);
  engine.setScene(null); assert.ok(context.sources.at(-1)!.stops.length > 0);
  engine.dispose();
});
test('Every scene has a packaged audio asset', () => {
  for (const id of MUSIC_CUES) {
    const file = `public/assets/audio/${id}.mp3`;
    assert.ok(existsSync(file), file); assert.ok(statSync(file).size > 100_000, file);
  }
});
test('Decoded loop endpoints are continuous without changing the interior or duration', () => {
  const data = new Float32Array(1000).fill(0.5);
  softenLoopBoundary({ sampleRate: 1000, length: data.length, numberOfChannels: 1, getChannelData: () => data } as AudioBuffer);
  assert.equal(data[0], 0); assert.equal(data.at(-1), 0);
  assert.equal(data[4], 0.5); assert.equal(data[500], 0.5); assert.equal(data.length, 1000);
});

for (const [name, run] of cases) { await run(); console.log(`PASS ${name}`); }
console.log(`Music tests passed: ${cases.length}/${cases.length}`);
