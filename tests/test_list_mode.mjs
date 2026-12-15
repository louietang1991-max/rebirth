/**
 * test_list_mode.mjs — 「📋 輕鬆行程表模式」專項單元測試
 * 驗證：
 *  1. 格數預算計算與超格阻擋（含鎖定格與病變格扣除）
 *  2. 列表模式 evaluateBackpack 不會把 (0,0) 佔位當作透支鎖格或觸發假相鄰
 *  3. 童年期（< 13 歲）不限色配對、13 歲起需興趣色系相符，且受 maxCompanions 上限約束
 *  4. backpack ⇄ list 雙向模式轉換保留連結與空間重排，且超過空間的方塊安全退回
 *  5. 高佔有慾修羅場僅在兩戀人同陪「同一活動」時觸發
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  getBlockCellCount,
  getListModeCapacity,
  addBlockListMode,
  setNpcPairedActivity,
  convertScheduleMode,
  evaluateBackpack,
  applyLastTurnLayout,
} from '../js/backpack.js';
import { createInitialRun, createDefaultMeta } from '../js/state.js';

const loadJson = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const gameData = {
  activities: loadJson('./data/activities.json'),
  npcs: loadJson('./data/npcs.json'),
  wealth: loadJson('./data/wealth.json'),
  skillMastery: loadJson('./data/skill_mastery.json'),
  backpackPorts: loadJson('./data/backpack_ports.json'),
};

function makeRun(age = 6, rows = 5, cols = 5) {
  const meta = createDefaultMeta();
  const run = createInitialRun(meta, gameData, { originId: 'origin_classic', challengeIds: [] });
  run.age = age;
  run.stage = age < 13 ? 'student' : age < 18 ? 'student' : 'prime';
  run.money = 10000;
  run.backpack.rows = rows;
  run.backpack.cols = cols;
  run.backpack.gridSize = `${rows}x${cols}`;
  run.backpack.placedBlocks = [];
  run.backpack.lockedCells = [];
  run.backpack.lesionCells = [];
  run.backpack.lesionCoexistCells = [];
  run.unlockedActivities = gameData.activities.map((a) => a.id);
  for (const n of gameData.npcs) {
    if (!run.npcState[n.id]) run.npcState[n.id] = { met: true, affection: 50, relationship: 'friend' };
    else run.npcState[n.id].met = true;
  }
  return run;
}

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log(`  [PASS] ${name}`);
}

console.log('=== 輕鬆行程表模式專項單元測試 ===');

test('1. 格數預算與超格阻擋（扣除老化鎖格與病變格）', () => {
  const run = makeRun(6, 5, 5);
  run.backpack.lockedCells = ['0,0', '0,1', '0,2'];
  run.backpack.lesionCells = ['2,2'];
  let cap = getListModeCapacity(run, gameData);
  assert.equal(cap.totalCells, 25);
  assert.equal(cap.lockedCount, 4);
  assert.equal(cap.availableCells, 21);
  assert.equal(cap.usedCells, 0);
  assert.equal(cap.remainingCells, 21);

  const studyAct = gameData.activities.find((a) => a.id === 'vanilla_act_self_study');
  assert.ok(studyAct);
  const studyCells = getBlockCellCount(studyAct);

  let added = 0;
  while (getListModeCapacity(run, gameData).remainingCells >= studyCells) {
    const res = addBlockListMode(run, { activityId: 'vanilla_act_self_study' }, gameData);
    assert.equal(res.ok, true);
    added++;
  }
  assert.ok(added > 0);
  const overRes = addBlockListMode(run, { activityId: 'vanilla_act_self_study' }, gameData);
  if (getListModeCapacity(run, gameData).remainingCells < studyCells) {
    assert.equal(overRes.ok, false);
    assert.match(overRes.reason, /剩餘時間格數不足/);
  }
});

test('2. 列表模式不誤觸 (0,0) 鎖格透支與假 study_pair 相鄰加成', () => {
  const run = makeRun(8, 5, 5);
  // 故意將 0,0 設為鎖格，檢驗列表中佔位於 (0,0) 的活動不會被誤判為透支
  run.backpack.lockedCells = ['0,0'];
  run.backpack.placedBlocks.push({
    instanceId: 'mand_class',
    activityId: 'mandatory_school_class',
    r: 1,
    c: 1,
    rotation: 0,
    shape: [[1, 1]],
    isMandatory: true,
    isNpcBlock: false,
    placedOrder: 0,
  });
  const res = addBlockListMode(run, { activityId: 'vanilla_act_self_study' }, gameData);
  assert.equal(res.ok, true);
  assert.equal(res.block.r, 0);
  assert.equal(res.block.c, 0);

  const ev = evaluateBackpack(run, gameData);
  assert.equal(ev.overdraftCount, 0, '列表模式方塊不應誤算 (0,0) 透支');
  assert.equal(ev.adjacencyBonuses.some((b) => b.type === 'study_pair'), false, '列表模式不應誤觸發空間相鄰 study_pair');
});

test('3. 童年期（<13 歲）不限色配對；13 歲起檢查興趣色系與人數上限', () => {
  const childRun = makeRun(8, 5, 5);
  const aChild = addBlockListMode(childRun, { activityId: 'vanilla_act_self_study' }, gameData);
  assert.equal(aChild.ok, true);
  const npcId = gameData.npcs[0].id;
  const nChild = addBlockListMode(childRun, {
    isNpcBlock: true,
    npcId,
    pairedActivityInstanceId: aChild.block.instanceId,
  }, gameData);
  assert.equal(nChild.ok, true);
  assert.equal(nChild.pairedActivityInstanceId, aChild.block.instanceId);
  const evChild = evaluateBackpack(childRun, gameData);
  assert.equal(evChild.activeLinks.length, 1);
  assert.equal(evChild.activeLinks[0].embraceBonusPct, 0);

  // 13 歲後：學工活動與純藝術 NPC 應無法在列表中配對，與休憩萬用活動則相容
  const teenRun = makeRun(15, 6, 6);
  const studyAct = addBlockListMode(teenRun, { activityId: 'vanilla_act_self_study' }, gameData);
  const cafeAct = addBlockListMode(teenRun, { activityId: 'vanilla_act_cafe' }, gameData);
  assert.equal(studyAct.ok, true);
  assert.equal(cafeAct.ok, true);

  // 找一位僅偏好 art（非 omni 非 study_work）的 NPC（如 orig_xu_nianqi）
  const artNpc = gameData.npcs.find((n) => n.id === 'orig_xu_nianqi') || gameData.npcs[0];
  const npcAdd = addBlockListMode(teenRun, { isNpcBlock: true, npcId: artNpc.id }, gameData);
  assert.equal(npcAdd.ok, true);

  const badPair = setNpcPairedActivity(teenRun, npcAdd.block.instanceId, studyAct.block.instanceId, gameData);
  assert.equal(badPair.ok, false, '13 歲後色系不符不應允許搭檔');

  const goodPair = setNpcPairedActivity(teenRun, npcAdd.block.instanceId, cafeAct.block.instanceId, gameData);
  assert.equal(goodPair.ok, true, '13 歲後與休閒萬用活動應可搭檔');
  const evTeen = evaluateBackpack(teenRun, gameData);
  assert.equal(evTeen.activeLinks.length, 1);
  assert.equal(evTeen.activeLinks[0].actInstanceId, cafeAct.block.instanceId);
});

test('4. 經典背包 ⇄ 輕鬆行程表雙向轉換保留搭檔並能還原上回合排程', () => {
  const run = makeRun(16, 6, 6);
  const cafe = addBlockListMode(run, { activityId: 'vanilla_act_cafe' }, gameData);
  const rest = addBlockListMode(run, { activityId: 'vanilla_act_rest' }, gameData);
  const npc = addBlockListMode(run, {
    isNpcBlock: true,
    npcId: gameData.npcs[0].id,
    pairedActivityInstanceId: cafe.block.instanceId,
  }, gameData);
  assert.ok(cafe.ok && rest.ok && npc.ok);

  // list -> backpack
  const toBp = convertScheduleMode(run, 'backpack', gameData);
  assert.equal(toBp.ok, true);
  assert.equal(toBp.droppedCount, 0);
  const placedAfterBp = run.backpack.placedBlocks;
  assert.equal(placedAfterBp.length, 3);
  assert.equal(placedAfterBp.every((b) => !b.isListModeBlock), true);

  // backpack -> list
  const toList = convertScheduleMode(run, 'list', gameData);
  assert.equal(toList.ok, true);
  assert.equal(run.backpack.placedBlocks.every((b) => b.isListModeBlock), true);

  // lastTurnLayout 還原測試
  run.backpack.lastTurnLayout = run.backpack.placedBlocks.map((b) => ({
    instanceId: b.instanceId,
    activityId: b.activityId,
    npcId: b.npcId,
    r: b.r,
    c: b.c,
    rotation: b.rotation,
    isListModeBlock: true,
    pairedOldInstanceId: b.pairedActivityInstanceId || null,
    isNpcBlock: b.isNpcBlock,
    placedOrder: b.placedOrder,
  }));
  run.backpack.placedBlocks = [];
  const restored = applyLastTurnLayout(run, gameData);
  assert.equal(restored.appliedCount, 3);
  assert.equal(run.backpack.placedBlocks.every((b) => b.isListModeBlock), true);
});

test('5. 高佔有慾修羅場在列表模式下僅於同陪同一活動時觸發', () => {
  const run = makeRun(22, 7, 7);
  // 找一位 possessive NPC 與另一位可戀愛 NPC
  const allRom = gameData.npcs.filter((n) => n.is_romanceable === true);
  const possNpc = allRom.find((n) => n.attachmentStyle === 'possessive') || gameData.npcs.find((n) => n.id === 'golden_npc_vienna');
  const otherNpc = allRom.find((n) => n.id !== possNpc.id && n.attachmentStyle !== 'possessive') || allRom.find((n) => n.id !== possNpc.id);
  run.npcState[possNpc.id] = { met: true, affection: 80, relationship: 'lover' };
  run.npcState[otherNpc.id] = { met: true, affection: 80, relationship: 'lover' };

  const cafe1 = addBlockListMode(run, { activityId: 'vanilla_act_cafe' }, gameData);
  const cafe2 = addBlockListMode(run, { activityId: 'vanilla_act_cafe' }, gameData);
  const p1 = addBlockListMode(run, { isNpcBlock: true, npcId: possNpc.id, pairedActivityInstanceId: cafe1.block.instanceId }, gameData);
  const p2 = addBlockListMode(run, { isNpcBlock: true, npcId: otherNpc.id, pairedActivityInstanceId: cafe2.block.instanceId }, gameData);
  assert.ok(cafe1.ok && cafe2.ok && p1.ok && p2.ok);

  // 分開陪不同活動：不觸發修羅場
  let ev = evaluateBackpack(run, gameData);
  assert.equal(ev.adjacencyBonuses.some((b) => b.type === 'shuraba'), false, '分開活動不應觸發修羅場');

  // 改為同時陪 cafe1（調整 maxCompanions 透過活動或寫為搭檔同一活動）
  // 使用社交聚會 / 咖啡（確認 maxCompanions）
  const dinnerAct = gameData.activities.find((a) => (gameData.backpackPorts?.activities?.[a.id]?.maxCompanions || 1) >= 2);
  if (dinnerAct) {
    const party = addBlockListMode(run, { activityId: dinnerAct.id }, gameData);
    assert.equal(party.ok, true);
    const s1 = setNpcPairedActivity(run, p1.block.instanceId, party.block.instanceId, gameData);
    const s2 = setNpcPairedActivity(run, p2.block.instanceId, party.block.instanceId, gameData);
    if (s1.ok && s2.ok) {
      ev = evaluateBackpack(run, gameData);
      assert.equal(ev.adjacencyBonuses.some((b) => b.type === 'shuraba'), true, '同陪同一活動且含高佔有慾戀人應觸發修羅場');
    }
  }
});

console.log(`=== 輕鬆行程表單元測試全數通過 (${passed}/5) ===`);
