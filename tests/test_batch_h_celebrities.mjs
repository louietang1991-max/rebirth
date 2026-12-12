/**
 * test_batch_h_celebrities.mjs — Batch H（Cohort 10「頂流名流與殿堂權貴圈」10 位全新立繪 NPC）單元測試
 */

import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';

import { createInitialRun, createDefaultMeta } from '../js/state.js';
import {
  isCohortUnlocked,
  isNpcIndividuallyUnlocked,
  updateNpcMeetings,
  getNpcSocialSummary,
  getEventEffectiveContext,
} from '../js/engine.js';
import { getStatCaps, getActiveVitalPenalties, getActiveBorrowedTraitEffects } from '../js/vitals.js';
import { buyLuxury, fundWorldProject } from '../js/wealth.js';
import { evaluateGeopoliticalCrisis, resolveGeopoliticalCrisisChoice } from '../js/perks_and_crisis.js';
import { ensureMarketState, buyIndex, sellIndex } from '../js/venture.js';
import {
  confessToNpc,
  proposeEngagement,
  holdWedding,
  assignSecretPartner,
  allocateEstateToPartner,
} from '../js/family.js';
import {
  getNpcAttachmentInfo,
  getDynamicNpcBlockDef,
  canPlaceBlock,
  evaluateBackpack,
} from '../js/backpack.js';

const ROOT = path.resolve(import.meta.dirname, '..');
const readJson = (rel) => JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));

function loadGameData() {
  return {
    npcs: readJson('data/npcs.json'),
    npcSocial: readJson('data/npc_social.json'),
    backpackPorts: readJson('data/backpack_ports.json'),
    familyAndMarriage: readJson('data/family_and_marriage.json'),
    skillMastery: readJson('data/skill_mastery.json'),
    dejavuAndLetters: readJson('data/dejavu_and_letters.json'),
    dialogues: readJson('data/dialogues.json'),
    wealth: readJson('data/wealth.json'),
    activities: readJson('data/activities.json'),
    events: readJson('data/events.json'),
    traits: readJson('data/traits.json'),
    expeditions: readJson('data/expeditions.json'),
    vitalsBalance: readJson('data/vitals_balance.json'),
    livingRoomAndPerks: readJson('data/living_room_and_perks.json'),
    venturesAndMarkets: readJson('data/ventures_and_markets.json'),
    arkOsData: readJson('data/ark_os_true_ending.json'),
    assetsManifest: readJson('data/assets_manifest.json'),
  };
}

const gameData = loadGameData();
const createDefaultRun = () => createInitialRun();
const APEX_IDS = [
  'apex_su_yingxue',
  'apex_lin_xingyao',
  'apex_lu_zhenxiao',
  'apex_gu_tingchuan',
  'apex_isabella_vale',
  'apex_chen_mohan',
  'apex_victoria_roth',
  'apex_princess_astrid',
  'apex_pres_alexander',
  'apex_elena_von',
];

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`  [PASS] ${name}`);
}

console.log('\n=== Batch H：Cohort 10「頂流名流與殿堂權貴圈」單元測試 ===');

test('1. 完整保留既有 54 位 NPC 並新增 10 位 apex_* 殿堂名流（總計 64 位、10 大生活圈、全系統資料齊備）', () => {
  assert.equal(gameData.npcs.length, 64, `總 NPC 應為 64 位，實際 ${gameData.npcs.length}`);
  assert.equal(gameData.npcSocial.cohorts.length, 10, `生活圈應為 10 個，實際 ${gameData.npcSocial.cohorts.length}`);
  const apexCohort = gameData.npcSocial.cohorts.find((c) => c.id === 'cohort_apex_celebrities');
  assert.ok(apexCohort, '應存在 cohort_apex_celebrities');
  assert.deepEqual(apexCohort.memberIds, APEX_IDS);

  const apexNpcs = gameData.npcs.filter((n) => APEX_IDS.includes(n.id));
  assert.equal(apexNpcs.length, 10);
  const starCount = apexNpcs.filter((n) => n.tier === 'star').length;
  const legendCount = apexNpcs.filter((n) => n.tier === 'legend').length;
  assert.equal(starCount, 6, '第一梯隊頂流明星應為 6 位');
  assert.equal(legendCount, 4, '第二梯隊世界巔峰傳奇應為 4 位');

  for (const id of APEX_IDS) {
    assert.ok(gameData.backpackPorts.npcs[id], `backpack_ports 缺少 ${id}`);
    assert.ok(gameData.familyAndMarriage.npcAttachmentMap[id], `npcAttachmentMap 缺少 ${id}`);
    assert.ok(gameData.skillMastery.npcSkillMentors[id], `npcSkillMentors 缺少 ${id}`);
    assert.ok(gameData.dejavuAndLetters.npcs[id], `dejavuAndLetters 缺少 ${id}`);
    assert.ok(Array.isArray(gameData.assetsManifest.portraits[id]) && gameData.assetsManifest.portraits[id].length >= 1, `assetsManifest portraits 缺少 ${id}`);
    const dlgCount = gameData.dialogues.filter((d) => d.npcId === id).length;
    assert.ok(dlgCount >= 3, `${id} 應有至少 3 場對話，實際 ${dlgCount}`);
  }
  const apexGroupEvents = gameData.npcSocial.groupEvents.filter((g) => g.cohortId === 'cohort_apex_celebrities');
  assert.equal(apexGroupEvents.length, 3, '殿堂名流圈應有 3 場專屬群體劇情');
});

test('2. 嚴格階梯門檻：普通資產無法觸碰殿堂圈；達億萬→十億→百億→千億逐階解鎖', () => {
  const apexCohort = gameData.npcSocial.cohorts.find((c) => c.id === 'cohort_apex_celebrities');
  const run = createDefaultRun();
  run.age = 30;
  run.money = 5_000_000; // $500萬，遠未達 $1億
  run.worldlyScore = 2000;
  assert.equal(isCohortUnlocked(apexCohort, run, gameData), false, '普通資產不應解鎖殿堂名流圈');
  updateNpcMeetings(run, gameData, createDefaultMeta());
  for (const id of APEX_IDS) {
    assert.equal(Boolean(run.npcState[id]?.met), false, `未達門檻時不應遇見 ${id}`);
  }

  // 階梯 1：$1.5 億 + 健康 90 → 應解鎖蘇映雪、林星瑤、陸震霄，但未達 $2億顧霆川、$5億伊莎貝拉、$100億維多利亞
  run.money = 150_000_000;
  run.health = 90;
  assert.equal(isCohortUnlocked(apexCohort, run, gameData), true, '$1.5 億應解鎖殿堂圈總入口');
  updateNpcMeetings(run, gameData, createDefaultMeta());
  assert.equal(run.npcState.apex_su_yingxue?.met, true, '應遇見蘇映雪');
  assert.equal(run.npcState.apex_lin_xingyao?.met, true, '應遇見林星瑤');
  assert.equal(run.npcState.apex_lu_zhenxiao?.met, true, '應遇見陸震霄');
  assert.equal(Boolean(run.npcState.apex_gu_tingchuan?.met), false, '$1.5 億尚未達顧霆川 $2 億門檻');
  assert.equal(Boolean(run.npcState.apex_isabella_vale?.met), false, '尚未達伊莎貝拉 $5 億＋3 件奢華品門檻');
  assert.equal(Boolean(run.npcState.apex_victoria_roth?.met), false, '尚未達維多利亞百億門檻');

  // 階梯 2：$8 億 + 3 件奢華品 → 解鎖顧霆川、伊莎貝拉、陳默寒，仍未達百億傳奇
  run.money = 800_000_000;
  run.wealth.luxuryIds = ['lux_watch_tourbillon', 'lux_supercar', 'lux_villa'];
  updateNpcMeetings(run, gameData, createDefaultMeta());
  assert.equal(run.npcState.apex_gu_tingchuan?.met, true, '應遇見顧霆川');
  assert.equal(run.npcState.apex_isabella_vale?.met, true, '應遇見伊莎貝拉');
  assert.equal(run.npcState.apex_chen_mohan?.met, true, '應遇見陳默寒');
  assert.equal(Boolean(run.npcState.apex_victoria_roth?.met), false, '未達百億不應解鎖維多利亞');

  // 階梯 3：$500 億 + 家辦 + 歐洲古堡 → 全部 10 位解鎖
  run.money = 50_000_000_000;
  run.wealth.staffIds = ['staff_butler'];
  run.wealth.luxuryIds.push('lux_royal_castle');
  updateNpcMeetings(run, gameData, createDefaultMeta());
  for (const id of APEX_IDS) {
    assert.equal(run.npcState[id]?.met, true, `千億頂級條件應解鎖 ${id}`);
  }
});

test('3. 波斯萬國黃金權杖【萬人景仰】-25% 名流門檻折扣於圈層入口與個人門檻同步生效', () => {
  const apexCohort = gameData.npcSocial.cohorts.find((c) => c.id === 'cohort_apex_celebrities');
  const suNpc = gameData.npcs.find((n) => n.id === 'apex_su_yingxue');
  const vicNpc = gameData.npcs.find((n) => n.id === 'apex_victoria_roth');
  const run = createDefaultRun();
  run.age = 30;
  run.money = 80_000_000; // $8,000萬（正常未達 $1億，但 -25% 折扣後門檻為 $7,500萬）
  run.worldlyScore = 1000;

  assert.equal(isCohortUnlocked(apexCohort, run, gameData), false, '無權杖時 $8,000萬不應解鎖殿堂圈');
  assert.equal(isNpcIndividuallyUnlocked(suNpc, run, gameData).unlocked, false, '無權杖時 $8,000萬不應解鎖蘇映雪');

  // 裝備波斯萬國黃金權杖
  run.expedition = { active: null, completedIds: [], ownedRelics: ['relic_persian_scepter'], equippedRelics: ['relic_persian_scepter'], stats: {} };
  assert.equal(isCohortUnlocked(apexCohort, run, gameData), true, '裝備波斯權杖後 $8,000萬應解鎖殿堂圈');
  assert.equal(isNpcIndividuallyUnlocked(suNpc, run, gameData).unlocked, true, '裝備波斯權杖後 $8,000萬應解鎖蘇映雪');

  // 百億女首富在 -25% 折扣後，$75億＋家辦即可解鎖
  run.money = 7_600_000_000;
  run.wealth.staffIds = ['staff_butler'];
  assert.equal(isNpcIndividuallyUnlocked(vicNpc, run, gameData).unlocked, true, '裝備波斯權杖後 $76億＋家辦應解鎖維多利亞');

  const social = getNpcSocialSummary(run, gameData);
  assert.equal(social.celebrityThresholdDiscountPct, 25, '社群總覽應回傳 25% 權杖折扣');
});

test('4. 借用詞條實戰加成：林星瑤（心態破百＋低谷護盾）、陸震霄（健康/精力破百＋死劫減難）與艾琳娜（74歲ARK洞察）', () => {
  const run = createDefaultRun();
  const meta = createDefaultMeta();
  run.age = 30;
  run.npcState.apex_lin_xingyao = { met: true, affection: 70, companionCount: 4, relationship: 'friend', unlockedStages: [] };
  run.npcState.apex_lu_zhenxiao = { met: true, affection: 70, companionCount: 4, relationship: 'friend', unlockedStages: [] };
  run.npcState.apex_elena_von = { met: true, affection: 70, companionCount: 4, relationship: 'friend', unlockedStages: [] };

  const capsBefore = getStatCaps(run, gameData);
  assert.equal(capsBefore.health, 100);
  assert.equal(capsBefore.energy, 100);
  assert.equal(capsBefore.mood, 100);

  run.borrowedNpcIds = ['apex_lin_xingyao', 'apex_lu_zhenxiao', 'apex_elena_von'];
  const capsAfter = getStatCaps(run, gameData);
  assert.equal(capsAfter.health, 120, '陸震霄 Lv2 應使健康上限 100→120');
  assert.equal(capsAfter.energy, 112, '陸震霄 Lv2 應使精力上限 100→112');
  assert.equal(capsAfter.mood, 115, '林星瑤 Lv2 應使心態上限 100→115');

  // 低谷情緒護盾
  run.mood = 15;
  const pen = getActiveVitalPenalties(run, gameData);
  assert.equal(pen.lowMoodShielded, true, '林星瑤 Lv2 應啟動低谷情緒護盾');
  assert.equal(pen.affectionMult, 1, '有護盾時低心態不扣好感');
  assert.equal(pen.cashflowMult, 1, '有護盾時低心態不扣現金流');

  // 死劫難度減免
  const deathEvt = gameData.events.find((e) => e.type === 'death_crisis');
  assert.ok(deathEvt, '應存在死劫事件');
  const ctxWithBorrow = getEventEffectiveContext(deathEvt, run, meta, gameData);
  run.borrowedNpcIds = [];
  const ctxWithoutBorrow = getEventEffectiveContext(deathEvt, run, meta, gameData);
  const chkWith = ctxWithBorrow.choices.find((c) => c.requireCheck);
  const chkWithout = ctxWithoutBorrow.choices.find((c) => c.requireCheck);
  assert.ok(chkWith && chkWithout, '死劫應有需要檢定的選項');
  assert.ok(
    chkWith.difficulty < chkWithout.difficulty,
    '陸震霄借用詞條應降低死劫檢定難度'
  );

  // 74 歲 ARK-OS 真相事件：即使日誌未滿 6 篇，攜帶艾琳娜詞條也能解鎖量子共振校驗分支
  run.borrowedNpcIds = ['apex_elena_von'];
  const arkTruthEvt = gameData.events.find((e) => e.id === gameData.arkOsData.truthBranchAge74.triggerEventId);
  if (arkTruthEvt) {
    meta.arkAnomalyLogs = ['ark_log_01'];
    const ctxArk = getEventEffectiveContext(arkTruthEvt, run, meta, gameData);
    assert.ok(
      ctxArk.choices.some((c) => c._isArkTruthBranch && c._elenaScientistInsight),
      '艾琳娜詞條應於 74 歲 ARK 事件解鎖量子共振真相分支'
    );
  }
});

test('5. 借用詞條實戰加成：伊莎貝拉奢華品 -12%、亞歷山大總統地緣減傷 50% 與世界專案加速、維多利亞投資 +20%', () => {
  // 5a. 伊莎貝拉奢華品折扣
  const runA = createDefaultRun();
  const runB = createDefaultRun();
  runA.money = 100_000_000;
  runB.money = 100_000_000;
  runB.npcState.apex_isabella_vale = { met: true, affection: 70, companionCount: 4, relationship: 'friend', unlockedStages: [] };
  runB.borrowedNpcIds = ['apex_isabella_vale'];
  const lux = gameData.wealth.luxuries.find((x) => x.costMoney >= 1_000_000 && x.costMoney <= 20_000_000);
  assert.ok(lux);
  assert.equal(buyLuxury(runA, lux.id, gameData).ok, true);
  assert.equal(buyLuxury(runB, lux.id, gameData).ok, true);
  const spentA = 100_000_000 - runA.money;
  const spentB = 100_000_000 - runB.money;
  assert.ok(spentB < spentA && Math.abs(spentB / spentA - 0.88) < 0.02, `伊莎貝拉 Lv2 應享 88 折（原價 ${spentA}、折後 ${spentB}）`);

  // 5b. 亞歷山大總統：地緣衝突危機減傷 50% ＋ 世界專案預算減免與世俗分放大
  const runGeoA = createDefaultRun();
  const runGeoB = createDefaultRun();
  runGeoA.age = 48;
  runGeoB.age = 48;
  ensureMarketState(runGeoA, gameData);
  ensureMarketState(runGeoB, gameData);
  runGeoB.npcState.apex_pres_alexander = { met: true, affection: 70, companionCount: 4, relationship: 'friend', unlockedStages: [] };
  runGeoB.borrowedNpcIds = ['apex_pres_alexander'];
  const beforePrice = runGeoA.market.indices.mkt_finance.price;
  evaluateGeopoliticalCrisis(runGeoA, createDefaultMeta(), gameData, { force: true });
  evaluateGeopoliticalCrisis(runGeoB, createDefaultMeta(), gameData, { force: true });
  const dropA = beforePrice - runGeoA.market.indices.mkt_finance.price;
  const dropB = beforePrice - runGeoB.market.indices.mkt_finance.price;
  assert.ok(dropB < dropA && Math.abs(dropB / dropA - 0.5) < 0.1, `亞歷山大詞條應使地緣危機市場跌幅減半（無 ${dropA.toFixed(1)} vs 有 ${dropB.toFixed(1)}）`);

  runGeoA.money = 500_000_000_000;
  runGeoB.money = 500_000_000_000;
  const proj = gameData.wealth.worldProjects[0];
  assert.ok(proj);
  fundWorldProject(runGeoA, createDefaultMeta(), proj.id, gameData);
  fundWorldProject(runGeoB, createDefaultMeta(), proj.id, gameData);
  assert.ok(runGeoB.money > runGeoA.money && runGeoB.worldlyScore > runGeoA.worldlyScore, '亞歷山大總統應減少世界專案預算並放大世俗分');

  // 5c. 維多利亞投資獲利 +20%
  const runInvA = createDefaultRun();
  const runInvB = createDefaultRun();
  runInvA.age = 30;
  runInvB.age = 30;
  runInvA.money = 10_000_000;
  runInvB.money = 10_000_000;
  runInvB.npcState.apex_victoria_roth = { met: true, affection: 70, companionCount: 4, relationship: 'friend', unlockedStages: [] };
  runInvB.borrowedNpcIds = ['apex_victoria_roth'];
  buyIndex(runInvA, 'mkt_finance', 5_000_000, gameData);
  buyIndex(runInvB, 'mkt_finance', 5_000_000, gameData);
  runInvA.market.indices.mkt_finance.price *= 1.5;
  runInvB.market.indices.mkt_finance.price *= 1.5;
  const sellA = sellIndex(runInvA, 'mkt_finance', 1, gameData);
  const sellB = sellIndex(runInvB, 'mkt_finance', 1, gameData);
  assert.ok(sellB.pnl > sellA.pnl, `維多利亞詞條應放大投資獲利（無 ${sellA.pnl} vs 有 ${sellB.pnl}）`);
});

test('6. Batch B 四色插頭相容 ＋ Batch C 依戀風格（伊莎貝拉＆維多利亞 possessive 抱抱形、婚戀＆紅顏私邸安置）', () => {
  assert.equal(getNpcAttachmentInfo('apex_isabella_vale', gameData).styleId, 'possessive');
  assert.equal(getNpcAttachmentInfo('apex_victoria_roth', gameData).styleId, 'possessive');
  assert.equal(getNpcAttachmentInfo('apex_su_yingxue', gameData).styleId, 'affectionate');
  assert.equal(getNpcAttachmentInfo('apex_elena_von', gameData).styleId, 'independent');

  const run = createDefaultRun();
  const meta = createDefaultMeta();
  run.age = 32;
  run.money = 50_000_000_000;
  run.wealth.luxuryIds = ['lux_royal_castle', 'lux_grand_estate', 'lux_chateau'];
  for (const id of ['apex_isabella_vale', 'apex_victoria_roth', 'apex_princess_astrid']) {
    run.npcState[id] = { met: true, affection: 95, companionCount: 6, relationship: 'friend', unlockedStages: [] };
  }

  // 與維多利亞告白 → 訂婚 → 世紀婚禮 → 檢查 possessive 婚後抱抱形方塊尺寸（≥ 10 格）
  assert.equal(confessToNpc(run, meta, 'apex_victoria_roth', gameData).ok, true);
  assert.equal(proposeEngagement(run, meta, 'apex_victoria_roth', gameData).ok, true);
  assert.equal(holdWedding(run, meta, 'apex_victoria_roth', 'luxury_estate', gameData).ok, true);
  assert.equal(run.marriage.spouseId, 'apex_victoria_roth');
  const vicNpc = gameData.npcs.find((n) => n.id === 'apex_victoria_roth');
  const marriedBlock = getDynamicNpcBlockDef(vicNpc, run, gameData);
  const cellCount = marriedBlock.shape.flat().filter((v) => v === 1).length;
  assert.ok(cellCount >= 10, `維多利亞 possessive 婚後應放大為抱抱形方塊（實際 ${cellCount} 格）`);

  // 千億首富於閒置法國古堡安置伊莎貝拉作為秘密伴侶
  assert.equal(confessToNpc(run, meta, 'apex_isabella_vale', gameData).ok, true);
  const secRes = assignSecretPartner(run, meta, 'apex_isabella_vale', gameData);
  assert.equal(secRes.ok, true, `應可建立伊莎貝拉秘密伴侶關係：${secRes.reason || ''}`);
  const estRes = allocateEstateToPartner(run, meta, 'apex_isabella_vale', 'lux_chateau', gameData);
  assert.equal(estRes.ok, true, `應可於閒置私邸安置伊莎貝拉：${estRes.reason || ''}`);

  // 驗證四色插頭與時間背包可正常放置與評估
  run.backpack.cols = 7;
  run.backpack.rows = 7;
  run.backpack.placedBlocks = [];
  run.backpack.lockedCells = [];
  const suNpc = gameData.npcs.find((n) => n.id === 'apex_su_yingxue');
  run.npcState.apex_su_yingxue = { met: true, affection: 60, companionCount: 2, relationship: 'friend', unlockedStages: [] };
  const suDef = getDynamicNpcBlockDef(suNpc, run, gameData);
  assert.equal(canPlaceBlock(run.backpack, suDef.shape, 0, 0).valid, true, '殿堂名流方塊應可順利放入背包');
  run.backpack.placedBlocks.push({
    instanceId: 'test_apex_su',
    kind: 'npc',
    defId: suNpc.id,
    name: suNpc.name,
    shape: suDef.shape,
    r: 0,
    c: 0,
    rotation: 0,
    placedOrder: 1,
    color: suDef.color || '#f472b6',
  });
  const evRes = evaluateBackpack(run, gameData);
  assert.ok(evRes && Array.isArray(evRes.perBlockSummary) && evRes.perBlockSummary.length === 1, '背包評估應正確計入殿堂名流方塊');
});

console.log(`\n=== Batch H 殿堂名流圈單元測試：${passed}/${passed} 全數通過 ===\n`);
