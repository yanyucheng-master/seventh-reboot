import assert from 'node:assert/strict';
import { storyNodes } from '../src/game/story';
import { applyStoryLocale } from '../src/i18n/storyResolver';
import { createStars, gasFlowStrength, gasParticleOpacity, starCount, starPosition } from '../src/game/effects/ambient';
import { resolveStoredMotion, shouldReduceMotion } from '../src/game/effects/motion';
import { getSignalGlitchCue } from '../src/game/effects/signalCues';

const tests: Array<[string, () => void]> = [];
const test = (name: string, run: () => void) => tests.push([name, run]);

test('Motion preferences follow the system and retain an explicit user override', () => {
  assert.equal(shouldReduceMotion('system', true), true);
  assert.equal(shouldReduceMotion('system', false), false);
  assert.equal(shouldReduceMotion('reduced', false), true);
  assert.equal(shouldReduceMotion('full', true), false);
  assert.equal(resolveStoredMotion(null, 'true'), 'reduced');
  assert.equal(resolveStoredMotion(null, 'false'), 'system');
  assert.equal(resolveStoredMotion('full', 'true'), 'full');
  assert.equal(resolveStoredMotion('invalid', null), 'system');
});

test('The same elapsed time produces the same star position across refresh rates', () => {
  const star = createStars(1, () => 0.5)[0];
  const atRefreshRate = (fps: number) => {
    let seconds = 0;
    for (let frame = 0; frame < fps * 10; frame += 1) seconds += 1 / fps;
    return starPosition(star, seconds);
  };
  const sixty = atRefreshRate(60);
  const oneTwenty = atRefreshRate(120);
  const twoForty = atRefreshRate(240);
  assert.ok(Math.abs(sixty.y - oneTwenty.y) < 1e-10);
  assert.ok(Math.abs(sixty.y - twoForty.y) < 1e-10);
  assert.ok(sixty.y > star.y);
  const wrapped = starPosition({ ...star, y: 0.999, speed: 0.01 }, 1);
  assert.ok(wrapped.y >= 0 && wrapped.y < 1);
});

test('Star count respects a small viewport and an upper bound on very large screens', () => {
  assert.ok(starCount(390, 844, false) < starCount(1280, 720, false));
  assert.ok(starCount(7680, 4320, true) <= 150);
  assert.ok(starCount(7680, 4320, false) <= 100);
});

test('A static gas particle remains visible even at its birth and end of life', () => {
  for (const life of [0, 0.5, 1]) {
    assert.ok(gasParticleOpacity(life, 0.7, true) > 0.1);
  }
  assert.ok(gasParticleOpacity(1, 0.7, false) < 1e-10);
  assert.ok(gasParticleOpacity(0.5, 0.7, false) > 0.1);
});

test('Pressure feedback settles at equilibrium and saturates under a large difference', () => {
  assert.equal(gasFlowStrength(0), 0);
  assert.ok(gasFlowStrength(2) < gasFlowStrength(12));
  assert.equal(gasFlowStrength(-12), gasFlowStrength(12));
  assert.equal(gasFlowStrength(100), 1);
  assert.equal(gasFlowStrength(Number.NaN), 0);
});

test('Localized prose cannot change a story event performance', () => {
  const zh = applyStoryLocale(storyNodes, 'zh-CN');
  const en = applyStoryLocale(storyNodes, 'en-US');
  for (let index = 0; index < zh.length; index += 1) {
    assert.deepEqual(getSignalGlitchCue(zh[index]), getSignalGlitchCue(en[index]), zh[index].id);
  }
});

test('Explanations of reboots and countdowns do not become a screen fault', () => {
  const explanation = storyNodes.find(node => node.id === 'CH05A-0220')!;
  assert.equal(getSignalGlitchCue(explanation), null);
  assert.equal(getSignalGlitchCue({ id: 'discussion', type: 'text' }), null);
});

test('The prologue retains fragment, text-only dropout and disconnect staging', () => {
  assert.equal(getSignalGlitchCue({ id: 'PRO-0003', type: 'glitch' })?.style, 'fragment');
  assert.equal(getSignalGlitchCue({ id: 'PRO-0005', type: 'glitch' }), null);
  assert.equal(getSignalGlitchCue({ id: 'PRO-0008', type: 'glitch' })?.style, 'disconnect');
  assert.equal(getSignalGlitchCue({ id: 'PRO-0008', type: 'glitch' })?.haptic, false);
});

test('A recovered link can interrupt fault cooldown and successful isolation is not an alarm', () => {
  const restored = getSignalGlitchCue({ id: 'CH03-0167', type: 'glitch' });
  assert.equal(restored?.tone, 'success');
  assert.equal(restored?.bypassCooldown, true);
  assert.equal(restored?.haptic, false);
  assert.equal(getSignalGlitchCue({ id: 'CH05B-0103', type: 'status' })?.tone, 'success');
});

for (const [name, run] of tests) { run(); console.log(`PASS ${name}`); }
console.log(`Effects tests passed: ${tests.length}/${tests.length}`);
