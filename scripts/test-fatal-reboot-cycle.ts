import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createDefaultNovaAvatarState } from '../src/game/avatarState';
import {
  createCurrentCycleState,
  createStableCheckpointSnapshot,
  getFailedInteractionId,
  getStoryNodeForReboot,
  markCycleNodeCompleted,
  restoreDamagedSeventhCheckpoint,
  shouldStopReadSkip,
} from '../src/game/cycleState';
import { createDefaultChatDeliveryRuntime } from '../src/game/delivery/state';
import { applySpecialInteractionCompletion } from '../src/game/interactions/logic';
import { storyNodeMap } from '../src/game/story';
import {
  archiveFatalCycle,
  canStartOverFromReboot08,
  clearAllData,
  clearSave,
  createNewGameStats,
  createSaveData,
  defaultContactStage,
  defaultStats,
  leaveReboot08,
  loadGame,
  loadPersistentProgress,
  markReboot08FallbackUsed,
  saveGame,
} from '../src/game/storage';
import type { CurrentCycleState, DisplayMessage, GameStats, SaveData } from '../src/game/types';

class TestStorage implements Storage {
  private data = new Map<string, string>();
  get length() { return this.data.size; }
  clear() { this.data.clear(); }
  getItem(key: string) { return this.data.get(key) ?? null; }
  key(index: number) { return [...this.data.keys()][index] ?? null; }
  removeItem(key: string) { this.data.delete(key); }
  setItem(key: string, value: string) { this.data.set(key, String(value)); }
  snapshot() { return new Map(this.data); }
  restore(snapshot: Map<string, string>) { this.data = new Map(snapshot); }
}

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const storage = new TestStorage();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: storage });

function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function freshStats(): GameStats {
  return {
    ...defaultStats,
    memoryAnchors: [],
    unlockedArchives: [],
    endingsUnlocked: [],
  };
}

function makeFatalSave(statsPatch: Partial<GameStats> = {}): SaveData {
  const stats: GameStats = {
    ...freshStats(),
    trust: 3,
    recallOutcomes: { n7: 'told', board: 'soothed' },
    nova06RollbackAuthorizationAvailable: true,
    ...statsPatch,
  };
  const messages: DisplayMessage[] = [{
    id: 'fixture-message',
    speaker: 'nova',
    type: 'text',
    content: '我把备用线路接上了',
    sourceNodeId: 'CH05B-0005',
    isNew: true,
  }];
  const avatarState = createDefaultNovaAvatarState();
  const deliveryRuntime = createDefaultChatDeliveryRuntime();
  const completedCycle = markCycleNodeCompleted(
    createCurrentCycleState(7, undefined, 1_700_000_000_000),
    'CH05B-0005',
  );
  const checkpoint = createStableCheckpointSnapshot(
    'CH05B-0028',
    completedCycle,
    stats,
    messages,
    defaultContactStage,
    avatarState,
    deliveryRuntime,
    1_700_000_050_000,
  );
  const cycle: CurrentCycleState = { ...completedCycle, lastStableCheckpoint: checkpoint };
  const fatalStats = {
    ...applySpecialInteractionCompletion(stats, {
      kind: 'power-routing',
      routeKey: 'fatal',
      attempt: 2,
      failureReason: 'timeout',
    }),
    fatalSourceNodeId: 'CH05B-0028',
  };
  return createSaveData(
    'END-B-0001',
    messages,
    avatarState,
    defaultContactStage,
    fatalStats,
    deliveryRuntime,
    cycle,
  );
}

function seedFatalArchive(statsPatch: Partial<GameStats> = {}) {
  clearAllData();
  const fatalSave = makeFatalSave(statsPatch);
  return { fatalSave, progress: archiveFatalCycle(fatalSave) };
}

const tests: Array<[string, () => void]> = [];
function test(name: string, run: () => void) { tests.push([name, run]); }

test('01 隔离舱致死失败与超时都会启动回溯', () => {
  const wrongDoor = applySpecialInteractionCompletion(freshStats(), {
    kind: 'bulkhead-isolation', routeKey: 'fatal', failureReason: 'wrong_observation_door',
  });
  const timeout = applySpecialInteractionCompletion(freshStats(), {
    kind: 'bulkhead-isolation', routeKey: 'fatal', failureReason: 'seal_timeout',
  });
  check(wrongDoor.earlyFailureCause === 'bulkhead_failure' && wrongDoor.pendingReboot08, 'wrong-door fatal was not armed');
  check(timeout.bulkheadFailureReason === 'seal_timeout' && timeout.pendingReboot08, 'bulkhead timeout was not armed');
});

test('02 供能第二次失败与超时都会启动回溯', () => {
  const secondFailure = applySpecialInteractionCompletion(freshStats(), {
    kind: 'power-routing', routeKey: 'fatal', attempt: 2, failureReason: 'core_scan_underpowered',
  });
  const timeout = applySpecialInteractionCompletion(freshStats(), {
    kind: 'power-routing', routeKey: 'fatal', attempt: 2, failureReason: 'timeout',
  });
  check(secondFailure.earlyFailureCause === 'power_routing_failure' && secondFailure.pendingReboot08, 'second power failure was not fatal');
  check(timeout.powerRoutingResult === 'fatal' && timeout.pendingReboot08, 'second power timeout was not fatal');
});

test('03 非致死失败不会误触发第八次重启', () => {
  const firstFailure = applySpecialInteractionCompletion(freshStats(), {
    kind: 'power-routing', routeKey: 'fail', attempt: 1, failureReason: 'life_support_below_minimum',
  });
  const orderRetry = applySpecialInteractionCompletion(freshStats(), {
    kind: 'sealed-record-order', routeKey: 'retry',
  });
  check(!firstFailure.pendingReboot08 && !firstFailure.earlyFailureCause, 'first power failure became fatal');
  check(!orderRetry.pendingReboot08 && !orderRetry.earlyFailureCause, 'record-order retry became fatal');
});

test('04 致死记录保留最近稳定检查点', () => {
  const save = makeFatalSave();
  const progress = archiveFatalCycle(save);
  const record = progress.failedCycles.at(-1);
  check(record?.lastStableCheckpoint?.nodeId === 'CH05B-0028', 'stable checkpoint was not archived');
  check(record.lastStableCheckpoint.messages[0]?.isNew === false, 'checkpoint retained transient new-message state');
  check(record.lastStableCheckpoint.stats.trust === 3, 'checkpoint relationship state changed during archive');
  check(record.lastStableCheckpoint.stats.recallOutcomes.board === 'soothed', 'checkpoint lost what the player told Nova');
});

test('05 第八次标题、失败历史与刷新持久化', () => {
  const { progress } = seedFatalArchive();
  check(progress.reboot08TitleUnlocked && progress.currentRebootNumber === 8, 'Reboot 08 title was not unlocked');
  check(progress.fatalRebootCount === 1 && progress.failedCycles.length === 1, 'fatal history count mismatch');
  check(loadGame() === null, 'fatal active save remained loadable');
  const snapshot = storage.snapshot();
  const reopened = new TestStorage();
  reopened.restore(snapshot);
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: reopened });
  check(loadPersistentProgress().reboot08TitleUnlocked, 'Reboot 08 state disappeared after reopening');
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: storage });
});

test('06 一次性回退恢复受损第七次且清除旧授权', () => {
  const { progress } = seedFatalArchive();
  const restored = restoreDamagedSeventhCheckpoint(progress.failedCycles.at(-1));
  check(restored, 'damaged seventh checkpoint could not be restored');
  check(restored.nodeId === 'CH05B-0028' && restored.cycleState.currentRebootNumber === 7, 'fallback target mismatch');
  check(restored.stats.damagedSeventh && restored.stats.binaryScarUI, 'damaged presentation state is missing');
  check(!restored.stats.nova06RollbackAuthorizationAvailable, 'NOVA-06 rollback authorization survived fallback');
  check(!restored.stats.nova06RollbackAuthorizationUsed && !restored.stats.aiEmergencyRollbackExecuted, 'unused rollback history changed during fallback');
  check(restored.stats.nova06RecordingDamaged && restored.stats.reboot08FallbackUsed, 'fallback cost was not applied');
  check(!restored.cycleState.lastStableCheckpoint, 'fallback remained recursively reusable');
});

test('06B 一次性回读保留已经发生的 AI 安全回退历史', () => {
  const { progress } = seedFatalArchive({
    nova06RollbackAuthorizationAvailable: false,
    nova06RollbackAuthorizationUsed: true,
    aiEmergencyRollbackExecuted: true,
  });
  const restored = restoreDamagedSeventhCheckpoint(progress.failedCycles.at(-1));
  check(restored, 'used-authorization fallback fixture could not be restored');
  check(restored.stats.nova06RollbackAuthorizationUsed, 'fallback erased authorization-used history');
  check(restored.stats.aiEmergencyRollbackExecuted, 'fallback erased AI rollback history');
  check(!restored.stats.nova06RollbackAuthorizationAvailable, 'fallback restored a consumed authorization');
});

test('07 回退消费标记全局持久化且受损存档仍可读取', () => {
  const { progress } = seedFatalArchive();
  const restored = restoreDamagedSeventhCheckpoint(progress.failedCycles.at(-1));
  check(restored, 'missing fallback fixture');
  markReboot08FallbackUsed();
  const damagedSave = createSaveData(
    restored.nodeId,
    restored.messages,
    restored.avatarState,
    restored.contactStage,
    restored.stats,
    restored.deliveryRuntime,
    restored.cycleState,
  );
  saveGame(damagedSave);
  const loaded = loadGame();
  check(loadPersistentProgress().reboot08FallbackUsed, 'fallback usage did not persist');
  check(loaded?.cycleState.currentRebootNumber === 7 && loaded.stats.damagedSeventh, 'damaged seventh save was rejected');
});

test('08 受损第七次再次死亡进入永久断联且不会生成第二个回退点', () => {
  const { progress } = seedFatalArchive();
  const restored = restoreDamagedSeventhCheckpoint(progress.failedCycles.at(-1));
  check(restored, 'missing damaged seventh fixture');
  markReboot08FallbackUsed();
  const secondFatalStats = {
    ...applySpecialInteractionCompletion(restored.stats, {
      kind: 'power-routing', routeKey: 'fatal', attempt: 2, failureReason: 'timeout',
    }),
    fatalSourceNodeId: 'CH05B-0028',
  };
  const secondSave = createSaveData(
    'END-B-0001',
    restored.messages,
    restored.avatarState,
    restored.contactStage,
    secondFatalStats,
    restored.deliveryRuntime,
    restored.cycleState,
  );
  const afterSecondDeath = archiveFatalCycle(secondSave);
  check(afterSecondDeath.fatalRebootCount === 2 && afterSecondDeath.failedCycles.length === 2, 'second fatal cycle was not archived');
  check(!afterSecondDeath.failedCycles.at(-1)?.lastStableCheckpoint, 'second death created another fallback checkpoint');
  check(afterSecondDeath.reboot08FallbackUsed, 'permanent disconnect lost fallback consumption state');
});

test('09 REBOOT 08 空链路与一次性 07-DAMAGED 路由完整', () => {
  check(storyNodeMap.get('END-B-0015')?.type === 'route', 'empty-link route node is missing');
  check(storyNodeMap.get('END-B-0020')?.type === 'title-state', 'binary fallback transition is missing');
  check(storyNodeMap.get('END-B-0021')?.stateWrites?.reboot08FallbackUsed === true, 'fallback state write is missing');
  check(storyNodeMap.get('END-B-0022')?.dynamicNextKey === 'lastStableCheckpoint', 'checkpoint jump is missing');
  check(storyNodeMap.get('END-B-0028')?.type === 'end', 'permanent empty ending is missing');
});

test('10 第八次标题使用正式双语图片且没有旧叠字方案', () => {
  const component = fs.readFileSync(path.join(root, 'src/game/components/GameTitle.tsx'), 'utf8');
  const css = fs.readFileSync(path.join(root, 'src/index.css'), 'utf8');
  check(component.includes('menu-title-official08'), 'official Reboot 08 title state is missing');
  check(!component.includes('menu-title-eight-lockup') && !component.includes('menu-title-eight-en'), 'withdrawn title overlay remains');
  check(css.includes('eighth_reboot_title_wordmark_zh.png') && css.includes('eighth_reboot_title_wordmark_en.png'), 'official title assets are not wired');
  check(fs.existsSync(path.join(root, 'public/assets/eighth_reboot_title_wordmark_zh.png')), 'Chinese Reboot 08 asset is missing');
  check(fs.existsSync(path.join(root, 'public/assets/eighth_reboot_title_wordmark_en.png')), 'English Reboot 08 asset is missing');
});

test('11 新回退流程不再调用旧整轮同步界面', () => {
  const app = fs.readFileSync(path.join(root, 'src/game/GameApp.tsx'), 'utf8');
  check(!app.includes('CycleSyncOverlay') && !app.includes('replayFailedCycle'), 'legacy full-cycle replay remains in runtime');
  check(app.includes('restoreDamagedSeventhCheckpoint') && app.includes('RebootFallbackOverlay'), 'damaged fallback runtime is not connected');
  check(!fs.existsSync(path.join(root, 'src/game/components/CycleSyncOverlay.tsx')), 'legacy sync overlay file still exists');
});

test('12 序章编号与致死边界映射准确', () => {
  const prologue = storyNodeMap.get('PRO-0001');
  check(prologue, 'PRO-0001 missing');
  check(getStoryNodeForReboot(prologue, 7).content.includes('07'), 'Reboot 07 access number was not resolved');
  check(getStoryNodeForReboot(prologue, 8).content.includes('08'), 'Reboot 08 access number was not resolved');
  check(getFailedInteractionId('bulkhead_failure') === 'CH03-0144', 'bulkhead checkpoint mapping mismatch');
  check(getFailedInteractionId('power_routing_failure') === 'CH05B-0028', 'power checkpoint mapping mismatch');
  check(getFailedInteractionId('course_lock_failure') === 'CH05B-0080', 'course checkpoint mapping mismatch');
  check(getFailedInteractionId('protocol_rollback') === 'CH05B-0091', 'protocol rollback checkpoint mapping mismatch');
  check(getFailedInteractionId('protocol_cut_failure') === 'CH05B-0102', 'protocol cut checkpoint mapping mismatch');
});

test('13 普通已读跳过遇到新内容、选择与互动都会停止', () => {
  const text = storyNodeMap.get('PRO-0001');
  const choice = storyNodeMap.get('PRO-0012');
  const interaction = storyNodeMap.get('CH03-0144');
  check(text && choice && interaction, 'read-skip fixtures are missing');
  check(!shouldStopReadSkip(text, ['PRO-0001']), 'read text incorrectly stopped read-skip');
  check(shouldStopReadSkip(text, []), 'new text did not stop read-skip');
  check(shouldStopReadSkip(choice, ['PRO-0012']), 'choice did not stop read-skip');
  check(shouldStopReadSkip(interaction, ['CH03-0144']), 'interaction did not stop read-skip');
});

/** Puts the player inside the damaged seventh, exactly as the runtime does after the readback. */
function enterDamagedSeventh() {
  const { progress } = seedFatalArchive();
  const restored = restoreDamagedSeventhCheckpoint(progress.failedCycles.at(-1));
  check(restored, 'missing damaged seventh fixture');
  markReboot08FallbackUsed();
  const save = (nodeId: string, stats: GameStats) => saveGame(createSaveData(
    nodeId, restored.messages, restored.avatarState, restored.contactStage, stats, restored.deliveryRuntime, restored.cycleState,
  ));
  save(restored.nodeId, restored.stats);
  return { restored, save };
}

test('14 “重新开始”只在回读用掉以后出现', () => {
  clearAllData();
  check(!canStartOverFromReboot08(loadPersistentProgress()), 'start-over leaked into the normal menu state');
  const { progress } = seedFatalArchive();
  check(!canStartOverFromReboot08(progress), 'start-over appeared while a readback was still waiting');
  markReboot08FallbackUsed();
  check(canStartOverFromReboot08(loadPersistentProgress()), 'start-over is missing after the readback was spent');
});

test('15 没有可回读的检查点时也不会把玩家锁在第八次重启', () => {
  clearAllData();
  const save = makeFatalSave();
  const progress = archiveFatalCycle({ ...save, cycleState: { ...save.cycleState, lastStableCheckpoint: undefined } });
  check(progress.reboot08TitleUnlocked && !progress.reboot08FallbackUsed, 'fixture should be a fresh Reboot 08');
  check(canStartOverFromReboot08(progress), 'player is locked in Reboot 08 with nothing to read back');
});

test('16 从头开始会回到完整的第七次，并保留记录', () => {
  const { restored } = enterDamagedSeventh();
  check(loadPersistentProgress().currentRebootNumber === 8, 'fixture should still be in Reboot 08');
  const before = loadPersistentProgress();
  leaveReboot08();
  clearSave();
  const stats = createNewGameStats();
  check(!stats.reboot08TitleUnlocked && !stats.reboot08FallbackUsed && !stats.fatalEndingTriggered, 'new run inherited the Reboot 08 state');
  check(!stats.damagedSeventh && Object.keys(stats.recallOutcomes).length === 0, 'new run inherited what the player told Nova');
  check(stats.nova06RollbackAuthorizationAvailable === defaultStats.nova06RollbackAuthorizationAvailable, 'new run lost the NOVA-06 authorization');
  saveGame(createSaveData('PRO-0001', [], restored.avatarState, defaultContactStage, stats, createDefaultChatDeliveryRuntime(), createCurrentCycleState(7)));
  const after = loadPersistentProgress();
  check(!after.reboot08TitleUnlocked && after.currentRebootNumber === 7, 'Reboot 08 came back after the first save of the new run');
  check(after.endingsUnlocked.includes('ending_bad') === before.endingsUnlocked.includes('ending_bad'), 'unlocked endings changed');
  check(after.failedCycles.length === before.failedCycles.length && after.fatalRebootCount === before.fatalRebootCount, 'failure history was lost');
  check(after.readNodeIds.length >= before.readNodeIds.length, 'read marks were lost');
  check(loadGame()?.pendingNodeId === 'PRO-0001', 'new run could not be resumed');
});

test('17 新的一局再次失败时有自己的一次回读', () => {
  enterDamagedSeventh();
  leaveReboot08();
  clearSave();
  const second = makeFatalSave();
  const progress = archiveFatalCycle({ ...second, cycleState: { ...second.cycleState, cycleId: 'cycle-07-second-run' } });
  check(progress.reboot08TitleUnlocked && !progress.reboot08FallbackUsed, 'second run did not get a fresh Reboot 08');
  check(progress.failedCycles.length === 2, 'second failure was not added to the history');
  check(!progress.failedCycles[0].lastStableCheckpoint && progress.failedCycles[1].lastStableCheckpoint, 'readback would restore the wrong run');
  check(!canStartOverFromReboot08(progress), 'second run skipped its readback');
});

test('18 受损第七次救下 Nova 后，标题不再停在第八次重启', () => {
  const { restored, save } = enterDamagedSeventh();
  leaveReboot08();
  // The runtime clears the same flags on the live stats before the end screen is saved.
  save('END-N-0007', { ...restored.stats, ending: 'normal', fatalEndingTriggered: false, reboot08TitleUnlocked: false, reboot08FallbackUsed: false });
  check(!loadPersistentProgress().reboot08TitleUnlocked, 'saving the end screen restored Reboot 08');
  check(loadGame()?.stats.damagedSeventh, 'finished damaged seventh could not be reopened');
  const app = fs.readFileSync(path.join(root, 'src/game/GameApp.tsx'), 'utf8');
  check(/savedNova && statsRef\.current\.reboot08TitleUnlocked/.test(app), 'good endings no longer leave Reboot 08');
});

let passed = 0;
for (const [name, run] of tests) {
  try {
    run();
    passed += 1;
    console.log(`PASS ${name}`);
  } catch (error) {
    console.error(`FAIL ${name}`);
    throw error;
  }
}
console.log(`\nFatal reboot cycle checks: ${passed}/${tests.length} passed.`);
