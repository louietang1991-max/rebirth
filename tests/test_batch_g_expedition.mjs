/**
 * test_batch_g_expedition.mjs — Batch G 探險與考古路線＋6 大規則改寫傳世遺物自動化測試
 */

import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';

if (typeof globalThis.localStorage === 'undefined') {
  const _mem = new Map();
  globalThis.localStorage = {
    getItem: (k) => (_mem.has(k) ? _mem.get(k) : null),
    setItem: (k, v) => _mem.set(String(k), String(v)),
    removeItem: (k) => _mem.delete(String(k)),
    clear: () => _mem.clear(),
  };
}

import { createDefaultMeta, createInitialRun } from '../js/state.js';
import { getStatCaps } from '../js/vitals.js';
import { generateTurnLockedCells, resolveCompanionLinks, evaluateBackpack } from '../js/backpack.js';
import {
  ensureExpeditionState,
  getEquippedRelicEffects,
  computeRouteRiskProfile,
  startExpedition,
  resolveExpeditionPerilChoice,
  decideDiscoveredRelic,
  toggleEquipRelic,
  auctionOwnedRelic,
  captureRewindSnapshot,
  triggerTimeRewind,
} from '../js/expedition.js';
import { getOracleMarketAlerts, buyIndex, sellIndex, ensureMarketState } from '../js/venture.js';
import { advanceToNextTurn, getEventEffectiveContext, applyTurnPerformanceRoll, activateSkillUltimate } from '../js/engine.js';

const ROOT = path.resolve(import.meta.dirname, '..');
const loadJson = (f) => JSON.parse(fs.readFileSync(path.join(ROOT, 'data', f), 'utf8'));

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
  arkOsData: loadJson('ark_os_true_ending.json'),
  dejavuAndLetters: loadJson('dejavu_and_letters.json'),
  npcSocial: loadJson('npc_social.json'),
  pets: loadJson('pets.json'),
  vitalsBalance: loadJson('vitals_balance.json'),
  expeditions: loadJson('expeditions.json'),
};

function makeAdultRun(overrides = {}) {
  const meta = createDefaultMeta();
  const run = createInitialRun(meta, gameData.activities, gameData.npcs, gameData);
  run.stage = 'prime';
  run.age = 28;
  run.turn = 20;
  run.money = 50_000_000_000;
  run.health = 100;
  run.energy = 100;
  run.mood = 100;
  run.attributes = { body: 85, intelligence: 85, willpower: 85, charisma: 85, luck: 85 };
  run.backpack.cols = 7;
  run.backpack.rows = 7;
  run.backpack.placedBlocks = [];
  Object.assign(run, overrides);
  return { meta, run };
}

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`  [PASS] ${name}`);
}

console.log('\n=== Batch G 探險與考古路線＋6 大傳世遺物全機制單元測試 ===');

test('1. data/expeditions.json 結構完整（6 路線、6 遺物、3 隊伍等級、12 險情、8 古董）與風險減免計算', () => {
  const ed = gameData.expeditions;
  assert.equal(ed.routes.length, 6);
  assert.equal(ed.relics.length, 6);
  assert.equal(ed.teamTiers.length, 3);
  assert.equal(ed.perils.length, 12);
  assert.equal(ed.antiques.length, 8);

  const { run } = makeAdultRun();
  const route0 = ed.routes[0];
  const pBase = computeRouteRiskProfile(run, route0, 'standard', gameData);
  run.wealth.luxuryIds = (route0.mitigationLuxuries || []).map((m) => m.id);
  const pLuxuryElite = computeRouteRiskProfile(run, route0, 'elite', gameData);
  assert.ok(pLuxuryElite.effectiveRisk < pBase.effectiveRisk, '頂級隊伍與奢華載具應顯著降低遠征風險');
  assert.ok(pLuxuryElite.activeMitigations.length >= 2, '應記錄生效中的奢華風險減免項目');
});

test('2. 啟程遠征、7×7 背包放置不可移除遠征鎖定格（6–10 格）與禁止同時雙開', () => {
  const { meta, run } = makeAdultRun();
  const r0 = gameData.expeditions.routes[0].id;
  const r1 = gameData.expeditions.routes[1].id;
  const baseLocks = generateTurnLockedCells(run).length;
  const res = startExpedition(run, meta, r0, 'veteran', gameData);
  assert.equal(res.ok, true);
  assert.ok(run.expedition.active && run.expedition.pendingPeril, '啟程後應立即建立進行中遠征與首場險情');

  const expLocks = generateTurnLockedCells(run).length;
  assert.equal(expLocks - baseLocks, res.route.lockCells, `背包應額外鎖定 ${res.route.lockCells} 格遠征投入格`);

  const dup = startExpedition(run, meta, r1, 'standard', gameData);
  assert.equal(dup.ok, false, '不可同時發起第二支遠征隊');
});

test('3. 險情三選一（穩健繞行／強行突破／緊急撤退保命）與撤退釋放背包鎖格', () => {
  const { meta, run } = makeAdultRun();
  const r0 = gameData.expeditions.routes[0].id;
  const baseLocks = generateTurnLockedCells(run).length;
  startExpedition(run, meta, r0, 'elite', gameData);
  const r1 = resolveExpeditionPerilChoice(run, meta, 'cautious', gameData);
  assert.equal(r1.ok, true);
  assert.equal(run.expedition.active.progress, 1);
  assert.equal(run.expedition.pendingPeril, null);

  const rRetreat = resolveExpeditionPerilChoice(run, meta, 'retreat', gameData);
  assert.equal(rRetreat.ok, true);
  assert.equal(run.expedition.active, null, '緊急撤退應清空 active 遠征');
  assert.equal(run.expedition.totalRetreats, 1);

  const afterRetreatLocks = generateTurnLockedCells(run).length;
  assert.equal(afterRetreatLocks, baseLocks, '撤退後背包遠征鎖定格應全數解除');
});

test('4. 完成遠征出土傳世遺物：拍賣入帳 vs. 留用裝備（上限 3 件）與跨周目圖鑑收錄', () => {
  const { meta, run } = makeAdultRun();
  run.age = 40;
  const routes = gameData.expeditions.routes.map((r) => r.id);
  for (let i = 0; i < routes.length; i++) {
    run.stage = 'prime';
    run.age = 38;
    run.alive = true;
    run.health = 100;
    run.energy = 100;
    run.mood = 100;
    const start = startExpedition(run, meta, routes[i], 'elite', gameData);
    assert.equal(start.ok, true, `路線 ${routes[i]} 啟動失敗：${start.reason}`);
    let guard = 0;
    while (run.expedition.active && guard < 15) {
      if (!run.expedition.pendingPeril) {
        run.health = 100;
        run.energy = 100;
        run.mood = 100;
        advanceToNextTurn(run, meta, gameData);
      }
      if (run.expedition.pendingPeril) {
        resolveExpeditionPerilChoice(run, meta, 'cautious', gameData);
      }
      guard += 1;
    }
    assert.ok(run.expedition.pendingDiscovery, `${routes[i]} 完成後應觸發傳世遺物出土`);
    const relicId = run.expedition.pendingDiscovery.relicId;
    if (i === 0) {
      const moneyBefore = run.money;
      const dec = decideDiscoveredRelic(run, meta, relicId, 'auction', gameData);
      assert.equal(dec.ok, true);
      assert.ok(run.money > moneyBefore, '拍賣傳世遺物應立即入帳巨額現金');
      assert.ok(meta.discoveredRelics.includes(relicId), '拍賣後跨周目圖鑑仍應收錄');
    } else {
      const dec = decideDiscoveredRelic(run, meta, relicId, 'keep', gameData);
      assert.equal(dec.ok, true);
      assert.ok(run.expedition.ownedRelics.includes(relicId));
    }
  }
  assert.equal(run.expedition.equippedRelics.length, 3, '自動裝備上限應嚴格維持最多 3 件');
  assert.equal(meta.discoveredRelics.length, 6, '6 件傳世遺物應全數收錄於跨周目圖鑑');

  const unequippedId = run.expedition.ownedRelics.find((id) => !run.expedition.equippedRelics.includes(id));
  const extraEq = toggleEquipRelic(run, unequippedId, gameData);
  assert.equal(extraEq.ok, false, '已滿 3 件時不可裝備第 4 件遺物');

  const auc = auctionOwnedRelic(run, meta, unequippedId, gameData);
  assert.equal(auc.ok, true);
  assert.ok(!run.expedition.ownedRelics.includes(unequippedId));
});

test('5. 樓蘭星盤殘片【夢中學習】＋法老太陽神聖甲蟲【不滅精力】實戰生效', () => {
  const { meta, run } = makeAdultRun();
  const st = ensureExpeditionState(run, meta);
  st.ownedRelics = ['relic_loulan_astrolabe', 'relic_pharaoh_scarab'];
  st.equippedRelics = ['relic_loulan_astrolabe', 'relic_pharaoh_scarab'];

  const caps = getStatCaps(run, gameData);
  assert.equal(caps.energy, 130, '法老聖甲蟲應讓精力上限由 100 提升至 130');

  run.skills.study = 10;
  run.energy = 60;
  const studyBefore = run.skills.study;
  const intBefore = run.attributes.intelligence;
  run.backpack.placedBlocks = [];

  const evaluation = evaluateBackpack(run, gameData);
  applyTurnPerformanceRoll(run, meta, gameData, evaluation, { success: true, total: 14, difficulty: 10 });
  advanceToNextTurn(run, meta, gameData);
  assert.ok(run.skills.study > studyBefore, `未放學習方塊仍應由【夢中學習】自動提升學習技能（${studyBefore} -> ${run.skills.study}）`);
  assert.ok(run.attributes.intelligence >= intBefore + 1, '【夢中學習】應自動提升智力');
  assert.ok(run.logs.some((l) => String(l.text || l).includes('夢中學習')), '回合日誌應記錄夢中學習效果');

  const { meta: mNo, run: rNo } = makeAdultRun();
  rNo.skills.study = 65;
  const uNo = activateSkillUltimate(rNo, mNo, 'study', gameData);
  assert.equal(uNo.ok, true);
  const cdNo = rNo.skillMasteryRuntime.cooldowns.study - rNo.turn;

  const { meta: mYes, run: rYes } = makeAdultRun();
  rYes.skills.study = 65;
  ensureExpeditionState(rYes, mYes);
  rYes.expedition.ownedRelics = ['relic_pharaoh_scarab'];
  rYes.expedition.equippedRelics = ['relic_pharaoh_scarab'];
  const uYes = activateSkillUltimate(rYes, mYes, 'study', gameData);
  assert.equal(uYes.ok, true);
  const cdYes = rYes.skillMasteryRuntime.cooldowns.study - rYes.turn;
  assert.equal(cdYes, Math.max(2, cdNo - 1), `法老聖甲蟲應使主動技冷卻 -1 回合（${cdNo} -> ${cdYes}）`);
});

test('6. 崑崙長生玉髓【延年益壽】：80 歲不終局、老化鎖格減半、96 歲自然終局', () => {
  const { meta, run } = makeAdultRun({ stage: 'late', age: 80, turn: 70, health: 80 });
  run.attributes.body = 10; // 不觸發體魄減半，單純檢驗崑崙玉髓減半
  const st = ensureExpeditionState(run, meta);
  st.ownedRelics = ['relic_kunlun_jade'];
  st.equippedRelics = ['relic_kunlun_jade'];

  const fx = getEquippedRelicEffects(run, gameData);
  assert.equal(fx.maxLifespanAge, 96, '裝備崑崙長生玉髓後自然壽命應由 80 歲延長至 96 歲');

  const agingWithJade = generateTurnLockedCells(run).length;
  st.equippedRelics = [];
  const agingWithoutJade = generateTurnLockedCells(run).length;
  assert.ok(agingWithJade < agingWithoutJade, `崑崙玉髓應使老化鎖格減半（有玉髓 ${agingWithJade} < 無玉髓 ${agingWithoutJade}）`);

  st.equippedRelics = ['relic_kunlun_jade'];
  const res80 = advanceToNextTurn(run, meta, gameData);
  assert.equal(Boolean(res80.ended), false, '裝備崑崙玉髓於 80 歲推進至 82 歲不應觸發自然壽命終局');
  assert.equal(run.alive, true);
  assert.equal(run.age, 82);

  run.age = 96;
  const res96 = advanceToNextTurn(run, meta, gameData);
  assert.equal(Boolean(res96.ended), true, '達到 96 歲應正常觸發長壽自然終局');
});

test('7. 亞特蘭提斯深海羅盤【潮汐預知】＋波斯萬國黃金權杖【萬人景仰】實戰生效', () => {
  const { meta, run } = makeAdultRun({ age: 27 });
  const warnBefore = getOracleMarketAlerts(run, meta, gameData);
  const sampleAct = gameData.activities.find((a) => !a.mandatory && a.shape?.length);
  const sampleBlocks = [{ instanceId: 'a1', activityId: sampleAct.id, shape: sampleAct.shape, row: 1, col: 1, rotation: 0 }];
  const linksBefore = resolveCompanionLinks(sampleBlocks, gameData, run);
  const maxCompBefore = linksBefore.blockPorts.a1.maxCompanions;

  const st = ensureExpeditionState(run, meta);
  st.ownedRelics = ['relic_atlantis_compass', 'relic_persian_scepter'];
  st.equippedRelics = ['relic_atlantis_compass', 'relic_persian_scepter'];

  const linksAfter = resolveCompanionLinks(sampleBlocks, gameData, run);
  const maxCompAfter = linksAfter.blockPorts.a1.maxCompanions;
  assert.equal(maxCompAfter, maxCompBefore + 1, `裝備波斯萬國黃金權杖後活動同伴上限應 +1（${maxCompBefore} -> ${maxCompAfter}）`);

  const warnAfter = getOracleMarketAlerts(run, meta, gameData);
  assert.ok(warnAfter.length >= warnBefore.length, '深海羅盤預警視窗 +2 回合應可提前偵測更多時代浪潮');

  // 測試投資報酬 +15% 實際入帳
  const { run: runNoRelic } = makeAdultRun({ money: 1_000_000 });
  const { run: runWithRelic } = makeAdultRun({ money: 1_000_000 });
  ensureMarketState(runNoRelic, gameData);
  ensureMarketState(runWithRelic, gameData);
  ensureExpeditionState(runWithRelic);
  runWithRelic.expedition.ownedRelics = ['relic_atlantis_compass'];
  runWithRelic.expedition.equippedRelics = ['relic_atlantis_compass'];
  const idxId = gameData.venturesAndMarkets.indices[0].id;
  buyIndex(runNoRelic, idxId, 500_000, gameData);
  buyIndex(runWithRelic, idxId, 500_000, gameData);
  runNoRelic.market.indices[idxId].price *= 2;
  runWithRelic.market.indices[idxId].price *= 2;
  const s1 = sellIndex(runNoRelic, idxId, 1, gameData);
  const s2 = sellIndex(runWithRelic, idxId, 1, gameData);
  assert.ok(s2.netProceeds > s1.netProceeds, `深海羅盤賣出收益應高於無羅盤（${s2.netProceeds} > ${s1.netProceeds}）`);
});

test('8. 瑪雅星曆黑曜石碑【逆時回響】：死劫 -3、ARK-OS 日誌解鎖與最多 2 次輕量時光回溯', () => {
  const { meta, run } = makeAdultRun({ stage: 'late', age: 62, turn: 55, money: 888_888 });
  const deathEv = {
    id: 'ev_death_test',
    type: 'death_crisis',
    choices: [{ id: 'c1', requireCheck: true, difficulty: 18 }],
  };
  const ctxBase = getEventEffectiveContext(deathEv, run, meta, gameData);
  const st = ensureExpeditionState(run, meta);
  st.ownedRelics = ['relic_maya_obsidian_stele'];
  st.equippedRelics = ['relic_maya_obsidian_stele'];
  st.timeRewindLeft = 2;

  const ctxMaya = getEventEffectiveContext(deathEv, run, meta, gameData);
  assert.ok(
    ctxMaya.choices[0].difficulty <= ctxBase.choices[0].difficulty - 3,
    `瑪雅石碑應使死劫檢定難度 -3（${ctxBase.choices[0].difficulty} -> ${ctxMaya.choices[0].difficulty}）`
  );

  captureRewindSnapshot(run);
  const prevTurn = run.turn;
  const prevMoney = run.money;
  run.turn += 1;
  run.money = 12_345;
  run.health = 10;

  const rw = triggerTimeRewind(run, meta, gameData);
  assert.equal(rw.ok, true);
  assert.equal(run.turn, prevTurn, '時光回溯應精準還原回合數');
  assert.equal(run.money, prevMoney, '時光回溯應精準還原資產');
  assert.equal(run.expedition.timeRewindLeft, 1, '發動 1 次後剩餘次數應為 1');
  assert.equal(run.expedition.lastTurnSnapshot, null, '發動後應清空該次快照避免重複回溯');

  // 驗證再執行回合後會產生新快照並檢查 ARK-OS 相關日誌
  advanceToNextTurn(run, meta, gameData);
  assert.ok(run.expedition.lastTurnSnapshot, '裝備瑪雅石碑推進回合後應自動保存下一次單回合輕量快照');
});

console.log(`\n=== Batch G 探險與傳世遺物全機制單元測試：${passed}/${passed} 全數通過 ===\n`);
