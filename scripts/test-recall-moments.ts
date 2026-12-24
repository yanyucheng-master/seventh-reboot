import assert from 'node:assert/strict';
import { ANCHOR_ARCHIVE_IDS, ARCHIVE_ENTRIES } from '../src/game/archive.ts';
import { createDefaultNovaAvatarState } from '../src/game/avatarState.ts';
import { canSkipReadText, getRuntimeStoryNode, shouldStopReadSkip } from '../src/game/cycleState.ts';
import { resolveFinalEndingNode } from '../src/game/endings.ts';
import { getLocalizedEpilogueNodes } from '../src/game/epilogues.ts';
import { applySpecialInteractionCompletion } from '../src/game/interactions/logic.ts';
import {
  countToldRecalls,
  getMissedRecalls,
  isDerivedConditionKey,
  isObserverReliable,
  normalizeObserverName,
  pickEndingHint,
  RECALL_IDS,
  resolveStoryCondition,
  TRUE_ENDING_MIN_TOLD,
} from '../src/game/recall.ts';
import { applyStoryChoiceEffects } from '../src/game/state.ts';
import {
  clearAllData,
  createNewGameStats,
  createSaveData,
  defaultStats,
  loadGame,
  loadPersistentProgress,
  normalizeGameStats,
  PERSISTENT_PROGRESS_KEY,
  SAVE_KEY,
  saveGame,
  STORY_CONTENT_VERSION,
} from '../src/game/storage.ts';
import { storyNodeMap, storyNodes, type StoryNode } from '../src/game/story.ts';
import type { DisplayMessage, EndingHintId, GameStats, RecallId, RecallOutcomes } from '../src/game/types.ts';
import uiEn from '../src/i18n/locales/en-US/ui.json';
import uiZh from '../src/i18n/locales/zh-CN/ui.json';
import { getLocalizedArchiveEntries } from '../src/i18n/archiveResolver.ts';
import { relocalizeDisplayMessages } from '../src/i18n/messageLocalizer.ts';
import { createLocalizedStoryNodeMap } from '../src/i18n/storyResolver.ts';
import { walkStory, type WalkPolicy } from './story-walker.ts';

class MemoryStorage implements Storage {
  private readonly values = new Map<string, string>();
  get length() { return this.values.size; }
  clear() { this.values.clear(); }
  getItem(key: string) { return this.values.get(key) ?? null; }
  key(index: number) { return [...this.values.keys()][index] ?? null; }
  removeItem(key: string) { this.values.delete(key); }
  setItem(key: string, value: string) { this.values.set(key, String(value)); }
}
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: new MemoryStorage() });

const tests: Array<[string, () => void]> = [];
function test(name: string, run: () => void) { tests.push([name, run]); }

function node(id: string): StoryNode {
  const value = storyNodeMap.get(id);
  assert.ok(value, `Missing story node ${id}`);
  return value;
}

const ALL_TOLD = Object.fromEntries(RECALL_IDS.map(id => [id, 'told'])) as RecallOutcomes;

function statsWith(recallOutcomes: RecallOutcomes, patch: Partial<GameStats> = {}): GameStats {
  return {
    ...defaultStats,
    memoryAnchors: [],
    recallOutcomes,
    acceptFarewell: true,
    finalChoice: 'accept_farewell',
    firstMessageCorrect: true,
    ...patch,
  };
}

/** The question itself, not the last-minute confession inside the true ending. */
const moments = new Map<RecallId, StoryNode>();
for (const item of storyNodes) {
  for (const choice of item.choices ?? []) {
    if (choice.recall && !item.id.startsWith('END-T-')) {
      const known = moments.get(choice.recall.id);
      assert.ok(!known || known === item, `${choice.recall.id} is asked twice`);
      moments.set(choice.recall.id, item);
    }
  }
}

function targets(item: StoryNode): string[] {
  return [
    item.nextId,
    item.timeoutNextId,
    item.conditionElseNextId,
    item.directConditionNextId,
    ...Object.values(item.interactionNextIds ?? {}),
    ...Object.values(item.specialInputNextIds ?? {}),
    ...(item.choices ?? []).map(choice => choice.nextId),
    ...(item.id === 'FIN-0044' ? ['END-T-0001'] : []),
  ].filter((value): value is string => Boolean(value));
}

function reachableWithout(removedId: string | null, goal: string): boolean {
  const visited = new Set<string>();
  const queue = ['PRO-0001'];
  while (queue.length) {
    const id = queue.pop()!;
    if (id === removedId || visited.has(id)) continue;
    if (id === goal) return true;
    visited.add(id);
    const item = storyNodeMap.get(id);
    if (item) queue.push(...targets(item));
  }
  return false;
}

/** Honest everywhere except once; at the very end the player either owns up or keeps quiet. */
function walkWithOneMiss(id: RecallId, confess: boolean) {
  return walkStory({
    choose: (item, visible) => {
      const recall = visible.findIndex(choice => choice.recall
        && choice.recall.outcome === (choice.recall.id === id && !item.id.startsWith('END-T-') ? 'soothed' : 'told'));
      if (recall >= 0) return recall;
      if (item.id === 'FIN-0040') return visible.findIndex(choice => choice.firstMessageCorrect);
      const admit = visible.findIndex(choice => /我没跟你说实话/.test(choice.text));
      return admit >= 0 && confess ? admit : 0;
    },
  });
}

test('01 六个记错时刻各问一次，都能说实话，也都能不说', () => {
  assert.deepEqual([...moments.keys()], [...RECALL_IDS], 'the moments must appear in story order');
  for (const [id, item] of moments) {
    assert.ok(item.choices!.every(choice => choice.recall?.id === id), `${item.id} has an answer that is not recorded`);
    const outcomes = new Set(item.choices!.map(choice => choice.recall!.outcome));
    assert.ok(outcomes.has('told') && outcomes.size > 1, `${item.id} leaves no real decision`);
    assert.equal(item.choiceTimeoutMs, undefined, `${item.id} must leave time to look back`);
    assert.ok(item.choices!.every(choice => choice.trustDelta === undefined), `${item.id} hints at the answer through trust`);
  }
  const honestPositions = [...moments.values()].map(item => item.choices!.findIndex(choice => choice.recall!.outcome === 'told'));
  assert.ok(new Set(honestPositions).size > 1, 'the honest answer always sits in the same place');
});

test('02 每个真相在提问之前必定已经说过，没有人会因为没看到而答错', () => {
  const facts: Record<RecallId, Array<[string, RegExp]>> = {
    n7: [['CH01-0128', /N7/], ['CH01-0130', /七岁/]],
    board: [['CH01-0051', /眼睛其实是我贴的/]],
    fear: [['CH03-0214', /害怕/]],
    candy: [['CH02-0139', /三颗牛奶糖/]],
    dream: [['CH03-0050', /观测室/], ['CH03-0054', /别去/]],
    flower: [['CH03-0017', /先观察/], ['CH03-0252', /没报/]],
  };
  for (const id of RECALL_IDS) {
    const goal = moments.get(id)!.id;
    assert.ok(reachableWithout(null, goal));
    for (const [factId, text] of facts[id]) {
      assert.match(node(factId).content, text, `${factId} no longer states the fact behind ${id}`);
      assert.equal(reachableWithout(factId, goal), false, `${factId} can be skipped before ${goal}`);
    }
  }
  assert.equal(reachableWithout('PRO-0011', 'FIN-0040'), false, 'the first message can be skipped');
});

test('03 真结局要求六次里至少五次说实话，并答对第一句话', () => {
  assert.equal(TRUE_ENDING_MIN_TOLD, 5);
  assert.equal(resolveFinalEndingNode(statsWith(ALL_TOLD)), 'END-T-0001');
  for (const id of RECALL_IDS) {
    for (const outcome of ['soothed', 'dodged'] as const) {
      const oneMissed = statsWith({ ...ALL_TOLD, [id]: outcome });
      assert.equal(countToldRecalls(oneMissed), 5);
      assert.equal(resolveFinalEndingNode(oneMissed), 'END-T-0001', `one ${outcome} answer on ${id} must stay within reach`);
      const other = RECALL_IDS.find(item => item !== id)!;
      assert.equal(resolveFinalEndingNode(statsWith({ ...oneMissed.recallOutcomes, [other]: outcome })), 'END-N-0001');
    }
  }
  assert.equal(resolveFinalEndingNode(statsWith(ALL_TOLD, { firstMessageCorrect: false })), 'END-N-0001');
  assert.equal(resolveFinalEndingNode(statsWith({})), 'END-N-0001');
  assert.equal(resolveFinalEndingNode(statsWith(ALL_TOLD, { acceptFarewell: false })), 'END-B-0001');
});

test('04 信任和锚点不影响结局', () => {
  for (const trust of [0, 6]) {
    for (const memoryAnchors of [[], Object.keys(ANCHOR_ARCHIVE_IDS)] as GameStats['memoryAnchors'][]) {
      assert.equal(resolveFinalEndingNode(statsWith(ALL_TOLD, { trust, memoryAnchors })), 'END-T-0001');
      assert.equal(resolveFinalEndingNode(statsWith({}, { trust, memoryAnchors })), 'END-N-0001');
    }
  }
});

test('05 剧情里用到的条件都真实存在', () => {
  const plainKeys = new Set(Object.keys(normalizeGameStats({})));
  for (const item of storyNodes) {
    for (const condition of [item.directCondition, item.interactionPrerequisite]) {
      if (!condition) continue;
      assert.ok(
        isDerivedConditionKey(condition.key) || plainKeys.has(condition.key),
        `${item.id} uses an unknown condition: ${condition.key}`,
      );
    }
    if (item.directCondition) assert.ok(item.directConditionNextId, `${item.id} has a condition without a target`);
  }
  assert.equal(isDerivedConditionKey('toldCandies'), false);
  assert.equal(resolveStoryCondition(statsWith({ board: 'dodged' }), 'missedBoard'), true);
  assert.equal(resolveStoryCondition(statsWith({ board: 'dodged' }), 'soothedBoard'), false);
  assert.equal(resolveStoryCondition(statsWith({ board: 'told' }), 'toldBoard'), true);
  assert.equal(resolveStoryCondition(statsWith({}), 'missedBoard'), true);
});

test('06 舰长那一问与第七天的坦白前后一致，不受最后一个时刻影响', () => {
  const told = { n7: 'told', board: 'told', fear: 'told', candy: 'told', dream: 'told' } as const;
  assert.equal(isObserverReliable(statsWith(told)), true);
  assert.equal(isObserverReliable(statsWith({ ...told, n7: 'soothed' })), true);
  assert.equal(isObserverReliable(statsWith({ ...told, dream: 'soothed' })), false, 'she caught this one herself');
  assert.equal(isObserverReliable(statsWith({ ...told, n7: 'soothed', candy: 'dodged' })), false);
  for (const flower of ['told', 'soothed', 'dodged'] as const) {
    assert.equal(isObserverReliable(statsWith({ ...told, flower })), true);
  }
  const say = (id: RecallId, outcome: string): WalkPolicy => ({
    choose: (item, visible) => {
      const recall = visible.findIndex(choice => choice.recall?.outcome === (choice.recall?.id === id ? outcome : 'told'));
      return recall >= 0 ? recall : 0;
    },
  });
  const honest = walkStory(say('n7', 'told')).seen;
  const caught = walkStory(say('dream', 'soothed')).seen;
  const lineOf = (text: string) => storyNodes.find(item => item.content === text)!.id;
  assert.ok(honest.includes(lineOf('我说，你从来不挑好听的跟我说')) && honest.includes(lineOf('核心一停，我们就断了')));
  assert.ok(honest.includes(lineOf('昨晚说好的')) && !honest.includes(lineOf('我怕你劝我别关')));
  assert.ok(caught.includes(lineOf('可你中午跟我说，是你说的')) && caught.includes(lineOf('他说，他问的不是这个')));
  assert.ok(caught.includes(lineOf('我怕你劝我别关')) && !caught.includes(lineOf('昨晚说好的')));
});

test('07 牛奶糖、小白花和维修板的后果与玩家说过的话一致', () => {
  const answer = (outcome: string): WalkPolicy => ({
    choose: (_item, visible) => Math.max(0, visible.findIndex(choice => choice.recall?.outcome === outcome)),
  });
  const honest = walkStory(answer('told')).seen;
  const comforting = walkStory(answer('soothed')).seen;
  assert.ok(honest.includes('FIN-0049') && !comforting.includes('FIN-0049'), 'three candies only if the player said three');
  assert.ok(comforting.some(id => node(id).content === '抽屉里那两颗牛奶糖'));
  assert.ok(honest.some(id => node(id).content === '第一句是，花还活着'));
  assert.ok(comforting.some(id => node(id).content === '那朵花冻掉了'));
  assert.ok(comforting.some(id => node(id).content === '你不是说，是老霍搞错了吗'), 'the restored anchor must contradict the comforting answer');
});

test('08 真结局里最后坦白一次，记录就全部对上；继续瞒着，外部索引会指出来', () => {
  for (const id of RECALL_IDS) {
    const admitted = walkWithOneMiss(id, true);
    assert.equal(admitted.endNodeId, 'END-T-0006', `${id} alone must not block the true ending`);
    assert.deepEqual(getMissedRecalls(admitted.stats), []);
    assert.equal(pickEndingHint(admitted.stats), null);
    const kept = walkWithOneMiss(id, false);
    assert.equal(kept.endNodeId, 'END-T-0006');
    assert.equal(pickEndingHint(kept.stats), id);
  }
});

test('09 结束时的提示只指出时间和话题，不说出答案', () => {
  const missed = statsWith({ ...ALL_TOLD, board: 'soothed', candy: 'dodged' });
  assert.equal(pickEndingHint(missed, () => 0), 'board');
  assert.equal(pickEndingHint(missed, () => 0.999), 'candy');
  assert.equal(pickEndingHint(statsWith(ALL_TOLD, { firstMessageCorrect: false })), 'first_message');
  assert.equal(pickEndingHint(statsWith({ ...ALL_TOLD, board: 'soothed' }, { firstMessageCorrect: false })), 'first_message');
  assert.equal(pickEndingHint(statsWith(ALL_TOLD)), null);
  const ids: EndingHintId[] = [...RECALL_IDS, 'first_message'];
  for (const [locale, ui] of [['zh', uiZh], ['en', uiEn]] as const) {
    const hints = ui.endingHint as Record<string, string>;
    assert.deepEqual(Object.keys(hints).sort(), [...ids].sort());
    for (const text of Object.values(hints)) {
      assert.doesNotMatch(text, /三颗|两颗|老霍|害怕|没报|真的有人|\b(?:two|three) (?:milk )?cand|Huo|scared|reported|really get/i);
      if (locale === 'en') assert.doesNotMatch(text, /\p{Script=Han}/u);
    }
  }
  // The day and time in each hint must be the ones the player saw above that question.
  const stamps: Record<RecallId, string> = { n7: '21:09', board: '15:20', fear: '18:33', candy: '07:11', dream: '11:52', flower: '08:01' };
  const order = storyNodes.map(item => item.id);
  for (const id of RECALL_IDS) {
    const before = storyNodes.slice(0, order.indexOf(moments.get(id)!.id)).reverse();
    assert.ok(before.find(item => item.type === 'timestamp')!.content.includes(stamps[id]), `${id} hint points at the wrong time`);
    assert.ok((uiZh.endingHint as Record<string, string>)[id].includes(stamps[id]));
    assert.ok((uiEn.endingHint as Record<string, string>)[id].includes(stamps[id]));
  }
});

test('10 随机走完整局 400 次：不会卡住，结局与规则一致，隐藏的选项不会选到', () => {
  let state = 20261224;
  const random = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
  const endings = new Map<string, number>();
  const seen = new Set(RECALL_IDS.flatMap(id => [...walkWithOneMiss(id, true).seen, ...walkWithOneMiss(id, false).seen]));
  const anchors = ['maintenance_board', 'white_flower', 'goodnight'] as const;
  for (let run = 0; run < 400; run += 1) {
    const lean = random();
    const result = walkStory({
      sealedAnchor: anchors[run % anchors.length],
      choose: (item, visible) => {
        if (item.choiceTimeoutMs && random() < 0.15) return 'timeout';
        const honest = visible.findIndex(choice => choice.recall?.outcome === 'told');
        if (honest >= 0 && random() < lean) return honest;
        return Math.floor(random() * visible.length);
      },
    });
    result.seen.forEach(id => seen.add(id));
    endings.set(result.endNodeId, (endings.get(result.endNodeId) ?? 0) + 1);
    if (result.endNodeId === 'END-T-0006') assert.ok(countToldRecalls(result.stats) >= TRUE_ENDING_MIN_TOLD);
  }
  assert.ok(endings.get('END-T-0006') && endings.get('END-N-0007'), 'both ordinary endings must be reachable');
  // Failed interactions, the Reboot 08 link and the other @6 readings are covered by their own tests.
  const never = storyNodes
    .filter(item => item.speaker === 'nova' && !seen.has(item.id))
    .map(item => item.id)
    .filter(id => !/^(?:CH03-01(?:49|5[0-4]|7[23])|CH05A-00(?:18|8[3-9])|CH05B-00(?:2[1-9]|3[0-4]|8[56])|FIN-0018)$/.test(id));
  assert.deepEqual(never, [], 'these lines can never be shown');
});

test('11 换了剧情版本：结局、档案和后记保留，进行中的一局从头开始', () => {
  clearAllData();
  localStorage.setItem(PERSISTENT_PROGRESS_KEY, JSON.stringify({
    version: 6,
    unlockedArchives: ['ending_bad', 'photo_candy'],
    endingsUnlocked: ['ending_normal', 'ending_bad'],
    commemorativeArchiveSaved: true,
    normalEpilogueUnlocked: true,
    trueEpilogueUnlocked: false,
    readNodeIds: ['PRO-0001', 'CH01-0051'],
    currentRebootNumber: 8,
    fatalRebootCount: 1,
    fatalEndingTriggered: true,
    reboot08TitleUnlocked: true,
    reboot08FallbackUsed: true,
    failedCycles: [{ cycleId: 'old', rebootNumber: 7, failedAt: 1, failedInteractionId: 'CH03-0144', failureCause: 'bulkhead_failure' }],
  }));
  localStorage.setItem(SAVE_KEY, JSON.stringify({
    ...createSaveData('CH04-0048', [], createDefaultNovaAvatarState(), 'named', defaultStats),
    storyContentVersion: 'v1.0-aug04-gravity-20260804',
  }));
  assert.equal(loadGame(), null, 'an old run must not continue inside the new story');
  const progress = loadPersistentProgress();
  assert.deepEqual(progress.endingsUnlocked, ['ending_normal', 'ending_bad']);
  assert.ok(progress.unlockedArchives.includes('photo_candy') && progress.commemorativeArchiveSaved);
  assert.equal(progress.normalEpilogueUnlocked, true);
  assert.deepEqual(progress.readNodeIds, [], 'rewritten lines must not count as read');
  assert.equal(progress.reboot08TitleUnlocked, false, 'an old bad ending must not lock the new story');
  assert.equal(progress.currentRebootNumber, 7);
  assert.equal(progress.reboot08FallbackUsed, false);
  assert.equal(progress.failedCycles.length, 1, 'the history tab keeps its records');

  // The first save of the new run writes the upgraded progress, and it stays upgraded.
  saveGame(createSaveData('PRO-0011', [], createDefaultNovaAvatarState(), 'unknown', createNewGameStats()));
  const stored = JSON.parse(localStorage.getItem(PERSISTENT_PROGRESS_KEY)!) as { storyContentVersion: string };
  assert.equal(stored.storyContentVersion, STORY_CONTENT_VERSION);
  assert.equal(loadPersistentProgress().reboot08TitleUnlocked, false);
  assert.deepEqual(loadPersistentProgress().endingsUnlocked, ['ending_normal', 'ending_bad']);
  assert.ok(loadGame(), 'the new run must be resumable');
});

test('12 回答会随存档保存，新的一局从零开始', () => {
  clearAllData();
  const answered = applyStoryChoiceEffects(createNewGameStats(), moments.get('n7')!.choices![0]);
  assert.equal(answered.recallOutcomes.n7, 'told');
  saveGame(createSaveData('CH02-0217', [], createDefaultNovaAvatarState(), 'named', answered));
  assert.equal(loadGame()?.stats.recallOutcomes.n7, 'told');
  assert.deepEqual(createNewGameStats().recallOutcomes, {});
  assert.deepEqual(normalizeGameStats({ recallOutcomes: { n7: 'told', board: 'maybe', ghost: 'told' } }).recallOutcomes, { n7: 'told' });
  const sealed = applySpecialInteractionCompletion(answered, { kind: 'memory-seal', routeKey: 'goodnight', anchor: 'goodnight' });
  assert.deepEqual(sealed.recallOutcomes, answered.recallOutcomes);
});

test('13 玩家留下的名字会出现在台词和后记里，并且只留一行', () => {
  assert.equal(normalizeObserverName('  阿远\n '), '阿远');
  assert.equal(normalizeObserverName('一二三四五六七八九十十一十二'), '一二三四五六七八九十十一');
  assert.equal(normalizeObserverName('\u200b\n'), '');
  assert.equal(normalizeObserverName(42), '');

  const spoken = storyNodes.find(item => item.content === '{observerName}')!;
  assert.equal(getRuntimeStoryNode(spoken, { rebootNumber: 7, observerName: '阿远' }).content, '阿远');
  const asked = storyNodes.find(item => item.inputVariable === 'observerName')!;
  assert.equal(asked.nextId, spoken.id);
  assert.equal(asked.inputMaxLength, 12);

  clearAllData();
  const named: GameStats = { ...createNewGameStats(), observerName: '阿远' };
  saveGame(createSaveData('END-T-0002', [], createDefaultNovaAvatarState(), 'verified', named));
  assert.equal(loadGame()?.stats.observerName, '阿远');
  assert.equal(loadPersistentProgress().observerName, '阿远');
  assert.equal(createNewGameStats().observerName, '', 'a new run must ask again');

  for (const locale of ['zh-CN', 'en-US'] as const) {
    const plain = getLocalizedEpilogueNodes('true', locale);
    const withName = getLocalizedEpilogueNodes('true', locale, 'Lin');
    assert.ok(withName.find(item => item.id === 'EPI-T-0008')!.content.includes('Lin'));
    assert.deepEqual(
      withName.filter((item, index) => item.content !== plain[index].content).map(item => item.id),
      ['EPI-T-0008', 'EPI-T-0009'],
    );
    assert.ok(![...plain, ...withName].some(item => item.content.includes('{')));
  }
});

test('14 切换语言或继续存档后，编号、名字和玩家输入都不会变回占位符', () => {
  const spoken = storyNodes.find(item => item.content === '{observerName}')!;
  const asked = storyNodes.find(item => item.inputVariable === 'observerName')!;
  const messages: DisplayMessage[] = [
    { id: 'a', speaker: 'system', type: 'comm-log', content: 'x', sourceNodeId: 'PRO-0001' },
    { id: 'b', speaker: 'player', type: 'text', content: '阿远', sourceNodeId: asked.id },
    { id: 'c', speaker: 'nova', type: 'text', content: '阿远', sourceNodeId: spoken.id },
    { id: 'd', speaker: 'system', type: 'status', content: 'x', sourceNodeId: 'END-N-0007', uiKind: 'endingHint', uiKey: 'endingHint.board' },
  ];
  const translate = (key: string) => (uiEn.endingHint as Record<string, string>)[key.split('.')[1]] ?? key;
  const localized = relocalizeDisplayMessages(
    messages,
    createLocalizedStoryNodeMap(storyNodeMap, 'en-US'),
    translate,
    {} as Parameters<typeof relocalizeDisplayMessages>[3],
    item => getRuntimeStoryNode(item, { rebootNumber: 7, observerName: '阿远' }).content,
  );
  assert.ok(localized[0].content.includes('07') && !localized[0].content.includes('{'));
  assert.equal(localized[1].content, '阿远');
  assert.equal(localized[2].content, '阿远');
  assert.equal(localized[3].content, uiEn.endingHint.board);
});

test('15 通关一次后可以跳过已读，未显示的分支不会让它停下', () => {
  assert.equal(canSkipReadText({ damagedSeventh: false }, []), false);
  assert.equal(canSkipReadText({ damagedSeventh: true }, []), true);
  assert.equal(canSkipReadText({ damagedSeventh: false }, ['ending_normal']), true);
  assert.equal(shouldStopReadSkip(node('FIN-0044'), []), false, 'an invisible route node must not stop the skip');
  for (const item of moments.values()) assert.equal(shouldStopReadSkip(item, [item.id]), true, 'every recall moment must be answered again');
});

test('16 第一次通关之前，档案不会直接给出第一句话的原话', () => {
  for (const [locale, line] of [['zh-CN', '真的有人收到了'], ['en-US', 'really get this']] as const) {
    const read = (stats: GameStats) => getLocalizedArchiveEntries(ARCHIVE_ENTRIES, stats, 'verified', locale)
      .find(entry => entry.id === 'anchor_first_message')!;
    const first = read(statsWith({}, { memoryAnchors: ['first_message'] }));
    assert.equal(first.unlocked, true);
    assert.equal(JSON.stringify(first).includes(line), false);
    const later = read(statsWith({}, { memoryAnchors: ['first_message'], endingsUnlocked: ['ending_normal'] }));
    assert.ok(later.quote?.includes(line));
  }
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
clearAllData();
console.log(`\nRecall moment checks: ${passed}/${tests.length} passed.`);
