/**
 * test_batch_e_polish.mjs — Batch E 核心模組單元測試（12 組斷言）
 */

import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';

import { createDefaultMeta, createInitialRun, normalizeMeta, normalizeRun } from '../js/state.js';
import {
  evaluateAwakenedTraits,
  getAwakenedTraitModifiers,
  getAwakenedTraitsSummary,
  evaluateGeopoliticalCrisis,
  resolveGeopoliticalCrisisChoice,
} from '../js/perks_and_crisis.js';
import {
  getSeasonInfo,
  syncUnlockedRoomDecor,
  toggleRoomDecorSlot,
  getRoomDecorBonuses,
  generateTurnVisitors,
  interactWithVisitor,
  getRoomLifeSummary,
} from '../js/room_life.js';
import {
  populateMandatoryBlocks,
  canPlaceBlock,
  saveBackpackPreset,
  applyBackpackPreset,
  clearBackpackPreset,
} from '../js/backpack.js';
import { buyIndex, sellIndex, getTradeFeeRate, foundCompany } from '../js/venture.js';
import { settleRunLegacyAndKarma } from '../js/legacy.js';

const ROOT = path.resolve(import.meta.dirname, '..');
const loadJson = (name) => JSON.parse(fs.readFileSync(path.join(ROOT, 'data', name), 'utf8'));

const gameData = {
  activities: loadJson('activities.json'),
  npcs: loadJson('npcs.json'),
  events: loadJson('events.json'),
  traits: loadJson('traits.json'),
  wealth: loadJson('wealth.json'),
  dialogues: loadJson('dialogues.json'),
  parentsArc: loadJson('parents_arc.json'),
  skillMastery: loadJson('skill_mastery.json'),
  backpackPorts: loadJson('backpack_ports.json'),
  familyAndMarriage: loadJson('family_and_marriage.json'),
  venturesAndMarkets: loadJson('ventures_and_markets.json'),
  legacyAndEndings: loadJson('legacy_and_endings.json'),
  livingRoomAndPerks: loadJson('living_room_and_perks.json'),
};

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`  [PASS] ${name}`);
}

console.log('\n=== Batch E 核心功能單元測試開始 ===');

test('1. 狀態遷移：舊版 run / meta 無縫補齊 Batch E 欄位（playerName、awakenedTraits、roomDecor、3 陣型槽）', () => {
  const oldMeta = normalizeMeta({ runCount: 2 });
  assert.equal(oldMeta.tutorialDone, false);
  assert.equal(oldMeta.uiPrefs.particlesEnabled, true);

  const oldRun = normalizeRun({ age: 25, turn: 20, money: 50000 });
  assert.equal(oldRun.playerName, '林晨');
  assert.deepEqual(oldRun.awakenedTraits, []);
  assert.equal(oldRun.backpackPresets.length, 3);
  assert.equal(oldRun.geopoliticalCrisis.triggered, false);
});

test('2. 四季輪替：每 4 回合嚴格循環 春 → 夏 → 秋 → 冬 → 春', () => {
  const seq = [1, 2, 3, 4, 5].map((t) => getSeasonInfo(t, gameData).id);
  assert.deepEqual(seq, ['spring', 'summer', 'autumn', 'winter', 'spring']);
});

test('3. 9 項動態覺醒特質：達標後自動解鎖且被動加成正確加總', () => {
  const meta = createDefaultMeta();
  meta.arkAnomalyLogs = ['ark_log_01', 'ark_log_02', 'ark_log_03'];
  meta.knownHistoryEvents = ['h1', 'h2', 'h3', 'h4'];
  const run = createInitialRun(meta, gameData, { originId: 'origin_classic', challengeIds: ['chal_time_compression'] });

  // 模擬條件逐一達成
  run.age = 20;
  run.skills.study = 42; // trait_fast_learner
  run.skills.art = 55;
  run.skills.work = 55; // trait_workaholic_king
  run.wealth.luxuryIds = ['lux_watch']; // trait_artist_soul
  run.attributes.luck = 26; // trait_lucky_star
  run.survivedCrisesThisRun = ['c1', 'c2']; // trait_iron_body
  const goldenNpc = gameData.npcs.find((n) => n && (n.isGolden || n.tier === 'golden' || String(n.id || '').startsWith('golden_npc_')));
  if (goldenNpc) {
    run.npcState[goldenNpc.id] = { met: true, affection: 90, questCompleted: true }; // trait_golden_muse
  }
  evaluateAwakenedTraits(run, meta, gameData);
  // 升到 40 歲解鎖 trait_frame_bound
  run.age = 40;
  evaluateAwakenedTraits(run, meta, gameData);

  const summary = getAwakenedTraitsSummary(run, meta, gameData);
  assert.equal(summary.totalCount, 9);
  assert.equal(summary.unlockedCount, 9, `全部 9 項特質皆應覺醒，實際 ${summary.unlockedCount}：${run.awakenedTraits.join(',')}`);

  const mods = getAwakenedTraitModifiers(run, gameData);
  assert.ok(mods.skillXpBonus >= 0.12);
  assert.ok(mods.turnEnergyBonus >= 7);
  assert.ok(mods.karmaBonus >= 0.27);
  assert.ok(mods.marketFeeDiscount >= 0.002);
});

test('4. 先知洞察眼減免市場手續費，且市場獲利交易計入 profitableMarketTrades', () => {
  const meta = createDefaultMeta();
  const run = createInitialRun(meta, gameData);
  run.age = 24;
  run.money = 500000;
  const feeBefore = getTradeFeeRate(run, gameData);
  run.awakenedTraits.push('trait_oracle_mind');
  const feeAfter = getTradeFeeRate(run, gameData);
  assert.ok(feeAfter < feeBefore, `覺醒先知洞察眼應降低手續費 (${feeBefore} -> ${feeAfter})`);

  buyIndex(run, 'mkt_compute', 100000, gameData);
  run.market.indices.mkt_compute.price = 140;
  const s = sellIndex(run, 'mkt_compute', 1, gameData);
  assert.equal(s.ok, true);
  assert.ok(s.pnl > 0);
  assert.equal(run.awakenedTrackers.profitableMarketTrades, 1);
});

test('5. 覺醒特質（留白觀測者 + 破框行者）正確放大終局輪迴記憶點結算', () => {
  const meta1 = createDefaultMeta();
  const run1 = createInitialRun(meta1, gameData);
  run1.age = 80;
  const baseRes = settleRunLegacyAndKarma(run1, meta1, gameData, { endingId: 'ending_ordinary', endingTitle: '平淡謝幕' });

  const meta2 = createDefaultMeta();
  const run2 = createInitialRun(meta2, gameData);
  run2.age = 80;
  run2.awakenedTraits = ['trait_blank_observer', 'trait_frame_bound'];
  const boostedRes = settleRunLegacyAndKarma(run2, meta2, gameData, { endingId: 'ending_ordinary', endingTitle: '平淡謝幕' });
  assert.ok(boostedRes.karmaEarned > baseRes.karmaEarned, `覺醒特質應提升輪迴點 (${baseRes.karmaEarned} -> ${boostedRes.karmaEarned})`);
});

test('6. 地緣衝突危機觸發：重挫市場並載入 evt_world_war_outbreak.png', () => {
  const meta = createDefaultMeta();
  const run = createInitialRun(meta, gameData);
  run.age = 48;
  run.market.indices.mkt_finance.price = 120;
  const res = evaluateGeopoliticalCrisis(run, meta, gameData, { force: true });
  assert.equal(res.triggered, true);
  assert.equal(res.crisis.cg, 'assets/game/cg/events/evt_world_war_outbreak.png');
  assert.equal(run.geopoliticalCrisis.pendingModal, true);
  assert.ok(run.market.indices.mkt_finance.price < 120, '地緣危機爆發後金融指數應下挫');
});

test('7. 地緣衝突危機選擇和平干預：回補市場並自動推進家辦 proj_peace 專案', () => {
  const meta = createDefaultMeta();
  const run = createInitialRun(meta, gameData);
  run.age = 50;
  run.money = 200000000;
  evaluateGeopoliticalCrisis(run, meta, gameData, { force: true });
  const crashedPrice = run.market.indices.mkt_finance.price;

  const res = resolveGeopoliticalCrisisChoice(run, meta, gameData, 'peace_intervention');
  assert.equal(res.ok, true);
  assert.equal(run.geopoliticalCrisis.resolved, true);
  assert.equal(run.geopoliticalCrisis.pendingModal, false);
  assert.ok(run.market.indices.mkt_finance.price > crashedPrice, '和平干預應帶動市場止跌反彈');
  assert.ok(run.wealth.worldProjectIds.includes('proj_peace'), '和平干預應完成家辦終結戰火專案');
});

test('8. 地緣衝突危機選擇人道援助：依 5% 上限 $500 萬捐助並加慈善與社交', () => {
  const meta = createDefaultMeta();
  const run = createInitialRun(meta, gameData);
  run.age = 46;
  run.money = 300000000; // 5% = 1500萬，但上限封頂 500萬
  evaluateGeopoliticalCrisis(run, meta, gameData, { force: true });
  const res = resolveGeopoliticalCrisisChoice(run, meta, gameData, 'humanitarian_aid');
  assert.equal(res.ok, true);
  assert.equal(res.donated, 5000000);
  assert.ok(run.charityCount >= 1);
});

test('9. 房間成就陳列架：6 項皆可解鎖、切換裝備且被動總加成嚴格封頂 ≤ 6', () => {
  const meta = createDefaultMeta();
  meta.grandmasterSeals = ['study'];
  meta.unlockedEndingCgs = ['a.png', 'b.png', 'c.png'];
  const run = createInitialRun(meta, gameData);
  run.age = 35;
  run.money = 5000000;
  foundCompany(run, meta, { name: '測試科技', sectorId: 'sector_ai' }, gameData);
  run.company.stage = 4;
  run.company.ipoDone = true;
  run.marriage.stage = 'married';
  run.marriage.spouseId = 'golden_npc_vienna';
  run.wealth.luxuryIds = ['lux_1', 'lux_2'];
  run.wealth.worldProjectIds = ['proj_peace'];

  syncUnlockedRoomDecor(run, meta, gameData);
  assert.equal(run.roomDecor.unlockedIds.length, 6, '滿足條件時全部 6 件陳列品應解鎖');

  // 全部裝備
  for (const id of run.roomDecor.unlockedIds) {
    if (!run.roomDecor.equippedIds.includes(id)) {
      toggleRoomDecorSlot(run, meta, gameData, id);
    }
  }
  const bonuses = getRoomDecorBonuses(run, gameData);
  assert.equal(bonuses.total, 6, `全部 6 件裝備後總加成必須嚴格封頂於 6，實際 ${bonuses.total}`);
});

test('10. 活著的房間訪客：配偶與子女優先入室，點擊互動每回合限領 1 次回饋', () => {
  const meta = createDefaultMeta();
  const run = createInitialRun(meta, gameData);
  run.age = 30;
  run.mood = 70;
  run.marriage.stage = 'married';
  run.marriage.spouseId = 'golden_npc_vienna';
  run.npcState['golden_npc_vienna'] = { met: true, affection: 80 };
  run.children = [{ id: 'ch_1', name: '林星澄', age: 4, bond: 75 }];

  const visitors = generateTurnVisitors(run, gameData);
  assert.equal(visitors.length, 2);
  assert.equal(visitors[0].kind, 'spouse');
  assert.equal(visitors[1].kind, 'child');

  const first = interactWithVisitor(run, gameData, visitors[0].id);
  assert.equal(first.ok, true);
  assert.equal(first.alreadyClicked, false);
  assert.equal(run.mood, 72);
  assert.equal(run.npcState['golden_npc_vienna'].affection, 81);

  const second = interactWithVisitor(run, gameData, visitors[0].id);
  assert.equal(second.alreadyClicked, true);
  assert.equal(run.mood, 72, '同回合重複點擊不應重複加值');
});

test('11. 時間背包 3 組陣型記憶槽：儲存、套用、清除，遇鎖格衝突自動安全跳過', () => {
  const meta = createDefaultMeta();
  const run = createInitialRun(meta, gameData);
  run.age = 24;
  run.stage = 'prime';
  run.backpack.cols = 7;
  run.backpack.rows = 7;
  run.backpack.gridSize = '7x7';
  populateMandatoryBlocks(run, gameData.activities, gameData);
  run.backpack.placedBlocks = run.backpack.placedBlocks.filter((b) => b.isMandatory);
  run.unlockedActivities.push('act_read_poetry');

  const poetryAct = gameData.activities.find((a) => a.id === 'act_read_poetry');
  let freeR = -1;
  let freeC = -1;
  for (let r = 0; r < run.backpack.rows && freeR < 0; r += 1) {
    for (let c = 0; c < run.backpack.cols; c += 1) {
      if (canPlaceBlock(run.backpack, poetryAct.shape, r, c).valid) {
        freeR = r;
        freeC = c;
        break;
      }
    }
  }
  assert.ok(freeR >= 0 && freeC >= 0, '應能找到可放置 act_read_poetry 的空位');
  run.backpack.placedBlocks.push({
    instanceId: 'test_poetry_1',
    activityId: 'act_read_poetry',
    r: freeR,
    c: freeC,
    rotation: 0,
    shape: poetryAct.shape,
    isMandatory: false,
    isNpcBlock: false,
    placedOrder: 1,
  });

  const saved = saveBackpackPreset(run, 0, '留白讀詩陣');
  assert.equal(saved.ok, true);
  assert.equal(run.backpackPresets[0].name, '留白讀詩陣');

  // 清空並套用
  run.backpack.placedBlocks = run.backpack.placedBlocks.filter((b) => b.isMandatory);
  const applied = applyBackpackPreset(run, 0, gameData);
  assert.equal(applied.ok, true);
  assert.equal(applied.appliedCount, 1);
  assert.equal(applied.skippedCount, 0);

  // 鎖住 (0,0) 再套用 → 應安全跳過且不報錯
  run.backpack.placedBlocks = run.backpack.placedBlocks.filter((b) => b.isMandatory);
  run.backpack.placedBlocks.push({
    instanceId: 'mandatory_blocker_test',
    activityId: 'mandatory_sleep',
    r: freeR,
    c: freeC,
    rotation: 0,
    shape: [[1]],
    isMandatory: true,
    isNpcBlock: false,
    placedOrder: 0,
  });
  const conflictRes = applyBackpackPreset(run, 0, gameData);
  assert.equal(conflictRes.ok, true);
  assert.equal(conflictRes.appliedCount, 0);
  assert.equal(conflictRes.skippedCount, 1);

  const cleared = clearBackpackPreset(run, 0);
  assert.equal(cleared.ok, true);
  assert.equal(run.backpackPresets[0], null);
});

test('12. 四項新增高階文化／旅行活動與系統圖示路徑皆已正確綁定', () => {
  const expected = [
    ['act_read_poetry', 'assets/game/icons/act_read_poetry.png'],
    ['act_create_column', 'assets/game/icons/act_create_column.png'],
    ['act_create_bestseller', 'assets/game/icons/act_create_bestseller.png'],
    ['act_travel_camera', 'assets/game/icons/act_travel_camera.png'],
  ];
  for (const [id, icon] of expected) {
    const act = gameData.activities.find((a) => a.id === id);
    assert.ok(act, `缺少活動 ${id}`);
    assert.equal(act.icon, icon);
  }
  const summary = getRoomLifeSummary(createInitialRun(createDefaultMeta(), gameData), createDefaultMeta(), gameData);
  assert.equal(summary.systemIcons.companyHq, 'assets/game/icons/act_work_startup.png');
  assert.equal(summary.tutorialSteps.length, 5);
});

console.log(`\n=== Batch E 單元測試：${passed}/${passed} 全數通過 ===\n`);
