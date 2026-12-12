/**
 * test_trait_system_overhaul.mjs — 詞條系統全面重構 & 四大新系統 NPC 詞條配對專項單元測試
 */

import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';

import { createDefaultMeta, createInitialRun, normalizeRun } from '../js/state.js';
import {
  getStatCaps,
  getAgeHealthDecay,
  getActiveTraitIds,
  getActiveTraitEffects,
  getActiveBorrowedTraitEffects,
  getCombinedSystemTraitBonuses,
  softCapMultiplier,
  getMaxEquippedTraitSlots,
} from '../js/vitals.js';
import { evaluateBackpack, populateMandatoryBlocks } from '../js/backpack.js';
import { computeRouteRiskProfile, startExpedition, resolveExpeditionPerilChoice, decideDiscoveredRelic } from '../js/expedition.js';
import { getWeddingTierPricing, applyWealthTurnPassive, fundWorldProject, toggleBorrowNpcTrait, getHighWealthGovernanceProfile } from '../js/wealth.js';
import { calculateSecretPartnerExposureRisk, applyFamilyTurnResolution, applySpouseAttachmentTurnCheck } from '../js/family.js';
import { getTradeFeeRate, getOracleMarketAlerts, foundCompany, triggerCompanyIpo, sellCompany, advanceMarketAndCompanyTurn, buyIndex } from '../js/venture.js';
import {
  adoptPet,
  interactWithPet,
  getPetSummary,
  toggleEquipTrait,
  getTraitSystemSummary,
  getEventEffectiveContext,
  prepareTurnResolution,
  applyTurnPerformanceRoll,
  resolveEventChoice,
  normalizeAttributeKey,
  getCelebrityThresholdMult,
  isAutoSafeMinorEvent,
  pickSafeMinorEventChoice,
} from '../js/engine.js';
import {
  getLegacyBlueprintsSummary,
  startLegacyBlueprint,
  getLegacyBlueprintBlockDefs,
  settleRunLegacyAndKarma,
} from '../js/legacy.js';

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
  vitalsBalance: loadJson('vitals_balance.json'),
  expeditions: loadJson('expeditions.json'),
  pets: loadJson('pets.json'),
  npcSocial: loadJson('npc_social.json'),
};

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`  [PASS] ${name}`);
}

function borrowNpcs(run, npcIds, affection = 95) {
  run.borrowedNpcIds = [...npcIds];
  if (!run.npcState) run.npcState = {};
  for (const id of npcIds) {
    run.npcState[id] = { ...(run.npcState[id] || {}), met: true, affection };
  }
}

console.log('\n=== 詞條系統全面重構與四大新系統詞條測試開始 ===');

test('1. 資料完整性：44 個通用詞條 + 9 個獨立 awaken_* 覺醒特質，零 ID 撞名且舊存檔自動遷移', () => {
  assert.equal(gameData.traits.length, 44, 'traits.json 應為 44 個詞條（原 40 + 4 新系統成長詞條）');
  const traitIds = new Set(gameData.traits.map((t) => t.id));
  for (const id of ['trait_pet_whisperer', 'trait_soulmate_vow', 'trait_relic_hunter', 'trait_venture_mogul']) {
    assert.ok(traitIds.has(id), `缺少新系統詞條 ${id}`);
  }
  const awakenedList = gameData.livingRoomAndPerks.awakenedTraits || [];
  assert.equal(awakenedList.length, 9);
  for (const aw of awakenedList) {
    assert.ok(aw.id.startsWith('awaken_'), `覺醒特質 ${aw.id} 必須為 awaken_* 前綴`);
    assert.ok(!traitIds.has(aw.id), `覺醒特質 ${aw.id} 不得與 traits.json 撞名`);
  }
  const migrated = normalizeRun({
    age: 30,
    awakenedTraits: ['trait_iron_body', 'trait_oracle_mind', 'awaken_golden_muse'],
  });
  assert.deepEqual(migrated.awakenedTraits, ['awaken_iron_body', 'awaken_oracle_mind', 'awaken_golden_muse']);
});

test('2. 核心詞條槽位（6→8 格）＋常駐天賦不佔槽＋軟上限保護（>2.2x 折減、硬封頂 3.2x）', () => {
  const meta1 = createDefaultMeta();
  meta1.runCount = 1;
  const meta3 = createDefaultMeta();
  meta3.runCount = 3;
  assert.equal(getMaxEquippedTraitSlots(meta1), 6);
  assert.equal(getMaxEquippedTraitSlots(meta3), 8);

  const run = createInitialRun(meta1, gameData);
  const growthTraits = gameData.traits.filter((t) => !t.isStarter && !t.isGoldenReward && t.id !== 'trait_frame_bound').slice(0, 8);
  run.traits = ['trait_rich_kid', 'trait_golden_health', ...growthTraits.map((t) => t.id)];
  run.equippedTraitIds = growthTraits.slice(0, 6).map((t) => t.id);

  const info = getActiveTraitIds(run, gameData, meta1);
  assert.equal(info.permanentIds.length, 2, '開局與金色詞條應歸類為常駐天賦');
  assert.equal(info.equippedIds.length, 6, '1周目核心成長槽上限應為 6');

  // 槽滿裝備第 7 張應被擋下，卸下 1 張後可裝備第 7 張
  const failRes = toggleEquipTrait(run, meta1, growthTraits[6].id, gameData);
  assert.equal(failRes.ok, false);
  const unequipRes = toggleEquipTrait(run, meta1, growthTraits[0].id, gameData);
  assert.equal(unequipRes.ok, true);
  assert.equal(unequipRes.equipped, false);
  const equipRes = toggleEquipTrait(run, meta1, growthTraits[6].id, gameData);
  assert.equal(equipRes.ok, true);
  assert.equal(equipRes.equipped, true);

  // 軟上限檢驗
  assert.equal(softCapMultiplier(1.8), 1.8);
  assert.ok(softCapMultiplier(3.0) < 3.0 && softCapMultiplier(3.0) > 2.2);
  assert.equal(softCapMultiplier(9.0), 3.2);
});

test('3. getStatCaps 完整計入全部 4 個健康上限詞條，且 awaken_iron_body 減緩晚年健康衰減', () => {
  const meta = createDefaultMeta();
  const run = createInitialRun(meta, gameData);
  run.traits = [];
  run.equippedTraitIds = [];
  const baseCap = getStatCaps(run, gameData).health;

  run.traits = ['trait_iron_body', 'trait_marathon_runner', 'trait_longevity_secret', 'trait_crisis_survivor', 'trait_ark_witness'];
  run.equippedTraitIds = ['trait_marathon_runner', 'trait_longevity_secret', 'trait_crisis_survivor'];
  const boostedCap = getStatCaps(run, gameData).health;
  assert.ok(boostedCap >= baseCap + 100, `5 個健康上限詞條應大幅提升健康上限（base=${baseCap}, boosted=${boostedCap}）`);

  run.age = 62;
  const decayNormal = getAgeHealthDecay(run, gameData).finalDrain;
  run.awakenedTraits = ['awaken_iron_body'];
  const decayIron = getAgeHealthDecay(run, gameData).finalDrain;
  assert.ok(decayIron < decayNormal, `awaken_iron_body 應降低中晚年衰減（${decayNormal} → ${decayIron}）`);
});

test('4. 舊硬編碼收口（蘇晴 energyCostMult、陳秘書 cioBonusMult）與 viennaAffectionCap / randomEventInsight 生效', () => {
  const meta = createDefaultMeta();
  const run = createInitialRun(meta, gameData);
  run.age = 24;
  run.money = 1000000;
  populateMandatoryBlocks(run, gameData);
  const evalBase = evaluateBackpack(run, gameData);
  borrowNpcs(run, ['npc_suqing'], 95);
  const evalSuqing = evaluateBackpack(run, gameData);
  assert.ok(evalSuqing.totalCosts.energy <= evalBase.totalCosts.energy, '借用蘇晴詞條應經由 getActiveBorrowedTraitEffects 降低精力消耗');

  // 陳秘書 cioBonusMult
  run.wealth.staffIds = ['staff_cio'];
  const runNoChen = JSON.parse(JSON.stringify(run));
  runNoChen.borrowedNpcIds = [];
  runNoChen.npcState = {};
  applyWealthTurnPassive(runNoChen, gameData, meta);

  const runWithChen = JSON.parse(JSON.stringify(run));
  borrowNpcs(runWithChen, ['npc_chen'], 95);
  applyWealthTurnPassive(runWithChen, gameData, meta);
  assert.ok(runWithChen.money > runNoChen.money, '借用陳秘書詞條應經由 cioBonusMult 提升 CIO 收益');

  // viennaAffectionCap
  const runV = createInitialRun(meta, gameData);
  runV.traits = ['trait_frame_bound'];
  runV.npcState.golden_npc_vienna = { met: true, affection: 68, questCompleted: false };
  resolveEventChoice(
    runV,
    meta,
    gameData,
    { id: 'test_v_evt', type: 'random', title: '測試' },
    { id: 'c1', text: '送花', successEffects: { affection: { golden_npc_vienna: 20 } } }
  );
  assert.equal(runV.npcState.golden_npc_vienna.affection, 70, 'trait_frame_bound 應鎖定維也納好感上限於 70');

  // randomEventInsight
  const testRandomEv = {
    id: 'test_rand_ins',
    type: 'random',
    title: '隨機檢定',
    choices: [{ id: 'ch1', text: '應對', requireCheck: true, difficulty: 14 }],
  };
  const runNoIns = createInitialRun(meta, gameData);
  runNoIns.traits = [];
  runNoIns.equippedTraitIds = [];
  const ctxNoIns = getEventEffectiveContext(testRandomEv, runNoIns, meta, gameData);
  const runWithIns = createInitialRun(meta, gameData);
  runWithIns.traits = ['trait_blank_observer'];
  runWithIns.equippedTraitIds = ['trait_blank_observer'];
  const ctxWithIns = getEventEffectiveContext(testRandomEv, runWithIns, meta, gameData);
  assert.equal(ctxWithIns.choices[0].difficulty, ctxNoIns.choices[0].difficulty - 2, 'randomEventInsight 應降低隨機事件難度 2 點');
});

test('5. 寵物系統詞條：毛孩守護者 + 4 位寵物 NPC（Joyce/許念琪/馬美鳳/江靜彤）全面生效', () => {
  const meta = createDefaultMeta();
  const breed = gameData.pets.breeds.find((b) => b.species === 'dog') || gameData.pets.breeds[0];

  const runBase = createInitialRun(meta, gameData);
  runBase.age = 22;
  runBase.money = 100000;
  adoptPet(runBase, meta, breed.id, '小黃', gameData);
  const costBase = 100000 - runBase.money;
  const baseCare = getPetSummary(runBase, gameData).totalRequiredCare;

  const runBoost = createInitialRun(meta, gameData);
  runBoost.age = 22;
  runBoost.money = 100000;
  runBoost.traits = ['trait_pet_whisperer'];
  runBoost.equippedTraitIds = ['trait_pet_whisperer'];
  borrowNpcs(runBoost, ['golden_npc_joyce', 'orig_xu_nianqi'], 95);
  adoptPet(runBoost, meta, breed.id, '小橘', gameData);
  const costBoost = 100000 - runBoost.money;
  assert.ok(costBoost < costBase, `寵物詞條應折抵領養開銷（${costBase} → ${costBoost}）`);

  const pet = runBoost.pets.owned[0];
  const interactRes = interactWithPet(runBoost, pet.uid, gameData);
  assert.ok(interactRes.moodGain >= 2, `借用 Joyce 詞條後每日撫摸應獲得額外心態（實際 +${interactRes.moodGain}）`);

  // 借用江靜彤應延長領養壽命、馬美鳳應壓低陪伴值需求
  borrowNpcs(runBoost, ['orig_ma_meifeng', 'orig_jiang_jingtong'], 95);
  const boostedCare = getPetSummary(runBoost, gameData).totalRequiredCare;
  assert.ok(boostedCare <= baseCare, `馬美鳳詞條應降低毛孩陪伴值需求（${baseCare} → ${boostedCare}）`);
  const combPet = getCombinedSystemTraitBonuses(runBoost, gameData, meta);
  assert.ok(combPet.petLongevityBonus >= 2, '江靜彤詞條應提供壽命延長加成');
});

test('6. 戀愛與家庭詞條：情深似海 + 4 位戀家 NPC（Vienna/莊婉晴/傅佩珊/蘇婉筠）生效', () => {
  const meta = createDefaultMeta();
  const runBase = createInitialRun(meta, gameData);
  runBase.age = 28;
  runBase.money = 500000000;
  runBase.marriage.stage = 'married';
  runBase.marriage.spouseId = 'golden_npc_vienna';
  runBase.marriage.secretPartners = [{ npcId: 'npc_linxiao', assignedEstateId: null, loyalty: 80, addedAge: 28, exposureStrikes: 0 }];

  const baseWedding = getWeddingTierPricing(runBase, 'hotel', gameData);
  const baseExposure = calculateSecretPartnerExposureRisk(runBase, gameData);

  const runLove = JSON.parse(JSON.stringify(runBase));
  runLove.traits = ['trait_soulmate_vow'];
  runLove.equippedTraitIds = ['trait_soulmate_vow'];
  borrowNpcs(runLove, ['orig_zhuang_wanqing', 'orig_fu_peishan'], 95);
  const discWedding = getWeddingTierPricing(runLove, 'hotel', gameData);
  assert.ok(discWedding.finalCost < baseWedding.finalCost, `莊婉晴詞條應折抵婚禮費用（${baseWedding.finalCost} → ${discWedding.finalCost}）`);

  const discExposure = calculateSecretPartnerExposureRisk(runLove, gameData);
  assert.ok(discExposure < baseExposure, `傅佩珊詞條應降低紅顏曝光風險（${baseExposure} → ${discExposure}）`);

  // 子女成長加成驗證
  const childA = { id: 'c1', name: '小明', age: 6, talentSkill: 'study', talentScore: 20, bond: 50, nannyOutsourced: false };
  const childB = { ...childA };
  runBase.children = [childA];
  runLove.children = [childB];
  borrowNpcs(runLove, ['orig_su_wanyun'], 95);
  applyFamilyTurnResolution(runBase, meta, { accompaniedChildren: [{ childId: 'c1' }] }, gameData);
  applyFamilyTurnResolution(runLove, meta, { accompaniedChildren: [{ childId: 'c1' }] }, gameData);
  assert.ok(childB.talentScore > childA.talentScore, `情深似海+蘇婉筠應加速子女成長（${childA.talentScore} → ${childB.talentScore}）`);
});

test('7. 秘境探險與遺物詞條：秘境考古家 + 5 位探險 NPC（方若曦/唐子豪/白韻書/秦嵐心/嚴無言）生效', () => {
  const meta = createDefaultMeta();
  const route = gameData.expeditions.routes[0];

  const runBase = createInitialRun(meta, gameData);
  runBase.age = 25;
  runBase.money = 50000000;
  runBase.health = 100;
  runBase.energy = 100;
  const profBase = computeRouteRiskProfile(runBase, route, 'standard', gameData);

  const runExp = JSON.parse(JSON.stringify(runBase));
  runExp.traits = ['trait_relic_hunter'];
  runExp.equippedTraitIds = ['trait_relic_hunter'];
  borrowNpcs(runExp, ['orig_fang_ruoxi', 'orig_bai_yunshu'], 95);
  const profExp = computeRouteRiskProfile(runExp, route, 'standard', gameData);
  assert.ok(profExp.effectiveRisk < profBase.effectiveRisk, `探險詞條應降低路線風險（${profBase.effectiveRisk}% → ${profExp.effectiveRisk}%）`);
  assert.ok(profExp.totalCost < profBase.totalCost, `探險詞條應折抵遠征經費（${profBase.totalCost} → ${profExp.totalCost}）`);

  // 險情損耗減免 + 遺物拍賣倍率
  startExpedition(runBase, meta, route.id, 'standard', gameData);
  startExpedition(runExp, meta, route.id, 'standard', gameData);
  borrowNpcs(runExp, ['orig_qin_lanxin', 'orig_yan_wuyan'], 95);
  resolveExpeditionPerilChoice(runBase, meta, 'push', gameData, 2); // 強制失敗比較扣血
  resolveExpeditionPerilChoice(runExp, meta, 'push', gameData, 2);
  assert.ok(runExp.health > runBase.health, `秦嵐心詞條應減輕險情失敗扣血（${runBase.health} vs ${runExp.health}）`);

  const relic = gameData.expeditions.relics[0];
  const baseAuc = decideDiscoveredRelic(runBase, meta, relic.id, 'auction', gameData);
  const expAuc = decideDiscoveredRelic(runExp, meta, relic.id, 'auction', gameData);
  assert.ok(expAuc.cashEarned > baseAuc.cashEarned, `秘境考古家+嚴無言應大幅提高遺物拍賣價（${baseAuc.cashEarned} → ${expAuc.cashEarned}）`);
});

test('8. 金融市場與創業詞條：時代資本家 + 4 位金融創業 NPC（程浩軒/溫兆明/顧承澤/霍峻廷）生效', () => {
  const meta = createDefaultMeta();
  meta.knownHistoryEvents = gameData.events.filter((e) => e.type === 'history').map((e) => e.id);

  const runBase = createInitialRun(meta, gameData);
  runBase.age = 24;
  runBase.money = 5000000;
  const feeBase = getTradeFeeRate(runBase, gameData);

  const runFin = JSON.parse(JSON.stringify(runBase));
  runFin.traits = ['trait_venture_mogul', 'trait_oracle_mind'];
  runFin.equippedTraitIds = ['trait_venture_mogul', 'trait_oracle_mind'];
  borrowNpcs(runFin, ['orig_cheng_haoxuan', 'orig_huo_junting'], 95);
  const feeFin = getTradeFeeRate(runFin, gameData);
  assert.ok(feeFin < feeBase, `金融詞條應大幅壓低手續費（${feeBase} → ${feeFin}）`);

  // 創業啟動成本折扣 + IPO / 併購估值溢價
  borrowNpcs(runFin, ['orig_gu_chengze', 'orig_wen_zhaoming'], 95);
  const baseFoundBefore = runBase.money;
  foundCompany(runBase, meta, { sectorId: 'sector_ai', name: '基線科技', cofounderNpcId: null }, gameData);
  const baseFoundCost = baseFoundBefore - runBase.money;

  const finFoundBefore = runFin.money;
  foundCompany(runFin, meta, { sectorId: 'sector_ai', name: '資本帝國', cofounderNpcId: null }, gameData);
  const finFoundCost = finFoundBefore - runFin.money;
  assert.ok(finFoundCost < baseFoundCost, `顧承澤詞條應折抵創業啟動成本（${baseFoundCost} → ${finFoundCost}）`);

  // IPO 溢價對比
  runBase.company.stage = 3;
  runBase.company.valuation = 2000000000;
  runFin.company.stage = 3;
  runFin.company.valuation = 2000000000;
  const ipoBase = triggerCompanyIpo(runBase, meta, gameData);
  const ipoFin = triggerCompanyIpo(runFin, meta, gameData);
  assert.ok(ipoFin.valuation > ipoBase.valuation, `溫兆明詞條應提高 IPO 掛牌估值（${ipoBase.valuation} → ${ipoFin.valuation}）`);

  const sellBase = sellCompany(runBase, meta, gameData);
  const sellFin = sellCompany(runFin, meta, gameData);
  assert.ok(sellFin.buyoutProceeds > sellBase.buyoutProceeds, '溫兆明詞條應提高併購套現金額');

  // 詞條系統總覽 API 正常回傳
  const summary = getTraitSystemSummary(runFin, meta, gameData);
  assert.ok(summary.totals.companyGrowthBonusPct > 0);
  assert.ok(summary.totals.ipoValuationBonusPct > 0);
  assert.ok(summary.totals.marketAlertBonusTurns >= 1);
  assert.ok(Array.isArray(getOracleMarketAlerts(runFin, meta, gameData)));
});

test('9. traitProgress 同時支援字串型與物件型（22 個時代／死劫事件進度不再靜默失效）', () => {
  const meta = createDefaultMeta();
  const run = createInitialRun(meta, gameData);
  run.traits = [];
  run.age = 30;

  // 物件型：history_home_pc_dawn_a 給予 {"trait_fast_learner": 25}
  const evObj = gameData.events.find((e) => e.id === 'history_home_pc_dawn');
  const chObj = evObj.choices.find((c) => c.id === 'history_home_pc_dawn_a');
  resolveEventChoice(run, meta, gameData, evObj, chObj, { total: 99 });
  assert.equal(run.traitProgress.trait_fast_learner, 25, '物件型 traitProgress 應精準累積 25 點');
  assert.ok(!run.traits.includes('trait_fast_learner'), '未滿 100 點前不應提前解鎖');

  // 再觸發 3 次（總計 100）應自動解鎖 trait_fast_learner
  for (let i = 0; i < 3; i++) {
    resolveEventChoice(run, meta, gameData, evObj, chObj, { total: 99 });
  }
  assert.ok(run.traits.includes('trait_fast_learner'), '物件型 traitProgress 累積滿 100 點應自動解鎖特質');

  // 字串型：history_internet_wave/learn_web 給予 "trait_oracle_mind"（每次 +34，3 次滿 100 解鎖）
  const evStr = gameData.events.find((e) => e.id === 'history_internet_wave');
  const chStr = evStr.choices.find((c) => c.id === 'learn_web');
  resolveEventChoice(run, meta, gameData, evStr, chStr, { total: 99 });
  assert.equal(run.traitProgress.trait_oracle_mind, 34, '字串型 traitProgress 每次應推進 34 點');
  resolveEventChoice(run, meta, gameData, evStr, chStr, { total: 99 });
  assert.ok(!run.traits.includes('trait_oracle_mind'), '字串型 2 次（68 點）尚不應解鎖');
  resolveEventChoice(run, meta, gameData, evStr, chStr, { total: 99 });
  assert.ok(run.traits.includes('trait_oracle_mind'), '字串型 3 次（102 點）應解鎖特質');
});

test('10. 屬性別名正規化（消滅 56 筆 NPC 陪伴幽靈屬性）與舊存檔清理', () => {
  const expectedMap = {
    stamina: 'body',
    health: 'body',
    intellect: 'intelligence',
    insight: 'intelligence',
    focus: 'willpower',
    creativity: 'willpower',
    eq: 'charisma',
  };
  for (const [alias, core] of Object.entries(expectedMap)) {
    assert.equal(normalizeAttributeKey(alias), core, `別名 ${alias} 應映射到 ${core}`);
  }
  // 確認 npcs.json 全部陪伴方塊的 attributes 鍵都能被正規化到 5 維標準鍵
  for (const npc of gameData.npcs) {
    for (const k of Object.keys(npc.quest_block?.effects?.attributes || {})) {
      assert.ok(normalizeAttributeKey(k), `NPC ${npc.id} 陪伴方塊含無法正規化的屬性鍵：${k}`);
    }
  }

  // 實戰驗證：放入含舊屬性鍵（insight/creativity）的 NPC 陪伴方塊，只會加到標準 5 維
  const meta = createDefaultMeta();
  const run = createInitialRun(meta, gameData);
  run.age = 24;
  run.money = 100000;
  const npc = gameData.npcs.find((n) => n.id === 'orig_he_peixuan');
  run.npcState[npc.id] = { met: true, affection: 50, companionCount: 0, relationship: 'friend', unlockedStages: [] };
  const beforeInt = run.attributes.intelligence;
  const beforeWill = run.attributes.willpower;
  run.backpack.placedBlocks = [
    {
      instanceId: 'npc_test_attr',
      activityId: npc.quest_block.id,
      npcId: npc.id,
      r: 0,
      c: 0,
      rotation: 0,
      shape: npc.quest_block.shape,
      isNpcBlock: true,
      placedOrder: 1,
    },
  ];
  const ev = evaluateBackpack(run, gameData);
  applyTurnPerformanceRoll(run, meta, gameData, ev, { roll: 28, total: 28 });
  assert.ok(run.attributes.intelligence > beforeInt, 'insight 應實際轉為 intelligence 成長');
  assert.ok(run.attributes.willpower > beforeWill, 'creativity 應實際轉為 willpower 成長');
  assert.equal('insight' in run.attributes, false, '不應在 run.attributes 留下幽靈鍵 insight');
  assert.equal('creativity' in run.attributes, false, '不應在 run.attributes 留下幽靈鍵 creativity');

  // 舊存檔遷移：清掉殘留幽靈鍵
  const migrated = normalizeRun({
    attributes: { body: 20, intelligence: 25, willpower: 18, charisma: 22, luck: 15, insight: 99, health: 88 },
  });
  assert.deepEqual(Object.keys(migrated.attributes).sort(), ['body', 'charisma', 'intelligence', 'luck', 'willpower']);
});

test('11. 世俗門檻特質分層重標定與廢棄 personality 資料清零', () => {
  const byId = Object.fromEntries(gameData.traits.map((t) => [t.id, t]));
  assert.equal(byId.trait_crisis_survivor.autoUnlock.minWorldlyScore, 8000);
  assert.equal(byId.trait_tycoon_aura.autoUnlock.minWorldlyScore, 45000);
  assert.equal(byId.trait_world_architect.autoUnlock.minWorldlyScore, 150000);

  // 低世俗隱居（ω=28,000）不應解鎖世俗登頂者與世界線建築師
  const meta = createDefaultMeta();
  const runHermit = createInitialRun(meta, gameData);
  runHermit.age = 40;
  runHermit.worldlyScore = 28000;
  const evH = evaluateBackpack(runHermit, gameData);
  applyTurnPerformanceRoll(runHermit, meta, gameData, evH, { roll: 20, total: 20 });
  assert.ok(runHermit.traits.includes('trait_crisis_survivor'), '40 歲 ω=28,000 應可解鎖大難不死');
  assert.ok(!runHermit.traits.includes('trait_tycoon_aura'), 'ω=28,000 不應提前解鎖世俗登頂者');
  assert.ok(!runHermit.traits.includes('trait_world_architect'), 'ω=28,000 不應提前解鎖世界線建築師');

  // 確認主要資料檔不再殘留已廢棄的 personality 效果鍵
  for (const fname of ['events.json', 'activities.json', 'dialogues.json', 'wealth.json']) {
    const raw = fs.readFileSync(path.join(ROOT, 'data', fname), 'utf8');
    assert.equal(/"personality"\s*:/.test(raw), false, `${fname} 不應再殘留廢棄的 personality 效果欄位`);
  }
});

test('12. work / social Lv.90–100「免方塊垂簾聽政與存在即影響」特權完整生效', () => {
  const meta = createDefaultMeta();

  // 12a. work Lv.90：免擺企業方塊亦不荒廢且估值自動成長
  const runWork = createInitialRun(meta, gameData);
  runWork.age = 45;
  runWork.money = 50000000;
  runWork.skills.work = 90;
  foundCompany(runWork, meta, { sectorId: 'sector_ai', name: '教父控股', cofounderNpcId: null }, gameData);
  const valBefore = runWork.company.valuation;
  runWork.backpack.placedBlocks = [];
  advanceMarketAndCompanyTurn(runWork, meta, gameData, { activeLinks: [] });
  assert.equal(runWork.company.neglectTurns, 0, 'work Lv.90 免擺企業方塊不應算作荒廢');
  assert.ok(runWork.company.valuation > valBefore, `work Lv.90 免擺企業方塊估值仍應成長（${valBefore} → ${runWork.company.valuation}）`);

  // 12b. work Lv.100：破億治理免方塊不萎縮 + 家族辦公室合夥席位收益 +35%
  const runGovBase = createInitialRun(meta, gameData);
  runGovBase.age = 48;
  runGovBase.money = 500000000; // $5 億
  runGovBase.skills.work = 50;
  runGovBase.backpack.placedBlocks = [];
  const profBase = getHighWealthGovernanceProfile(runGovBase, gameData, { activeLinks: [] });
  assert.ok(profBase.estimatedNetRatePerTurn < 0, '未滿級且無幕僚無方塊時破億治理應為萎縮');

  const runGovGm = JSON.parse(JSON.stringify(runGovBase));
  runGovGm.skills.work = 100;
  const profGm = getHighWealthGovernanceProfile(runGovGm, gameData, { activeLinks: [] });
  assert.ok(profGm.estimatedNetRatePerTurn > 0, `work Lv.100 破億治理免方塊應穩健正報酬（實際 ${profGm.estimatedNetRatePerTurn}%）`);

  const runSeatBase = createInitialRun(meta, gameData);
  runSeatBase.age = 48;
  runSeatBase.money = 20000000;
  runSeatBase.skills.work = 50;
  runSeatBase.worldlyScore = 1000;
  runSeatBase.wealth.partnerSeats = { cio: 'golden_npc_vienna', cho: null, cco: 'golden_npc_j' };
  applyWealthTurnPassive(runSeatBase, gameData, meta, { activeLinks: [] }, 1);
  const wsGainBase = runSeatBase.worldlyScore - 1000;

  const runSeatGm = createInitialRun(meta, gameData);
  runSeatGm.age = 48;
  runSeatGm.money = 20000000;
  runSeatGm.skills.work = 100;
  runSeatGm.worldlyScore = 1000;
  runSeatGm.wealth.partnerSeats = { cio: 'golden_npc_vienna', cho: null, cco: 'golden_npc_j' };
  applyWealthTurnPassive(runSeatGm, gameData, meta, { activeLinks: [] }, 1);
  const wsGainGm = runSeatGm.worldlyScore - 1000;
  assert.ok(wsGainGm > wsGainBase, `work Lv.100 合夥席位 CCO 世俗收益應顯著高於基線（${wsGainBase} → ${wsGainGm}）`);

  // 12c. social Lv.90：殿堂名流門檻 8 折 + 世界專案再省 15%
  const runSocBase = createInitialRun(meta, gameData);
  runSocBase.age = 45;
  runSocBase.money = 50000000000;
  runSocBase.skills.social = 50;
  assert.equal(getCelebrityThresholdMult(runSocBase, gameData), 1);

  const runSoc90 = JSON.parse(JSON.stringify(runSocBase));
  runSoc90.skills.social = 90;
  assert.equal(getCelebrityThresholdMult(runSoc90, gameData), 0.8, 'social Lv.90 應使殿堂名流門檻打 8 折');

  const projId = gameData.wealth.worldProjects[0].id;
  const mBeforeBase = runSocBase.money;
  fundWorldProject(runSocBase, meta, projId, gameData);
  const costBase = mBeforeBase - runSocBase.money;

  const mBefore90 = runSoc90.money;
  fundWorldProject(runSoc90, meta, projId, gameData);
  const cost90 = mBefore90 - runSoc90.money;
  assert.ok(cost90 < costBase, `social Lv.90 資助世界專案應享額外 15% 折扣（${costBase} → ${cost90}）`);

  // 12d. social Lv.100：免擺方塊已識夥伴好感自動 +2、配偶免冷落焦慮、借詞條上限擴至 5 格
  const runSoc100 = createInitialRun(meta, gameData);
  runSoc100.age = 50;
  runSoc100.skills.social = 100;
  const fiveNpcs = ['golden_npc_vienna', 'golden_npc_j', 'golden_npc_joyce', 'golden_npc_klay', 'golden_npc_ethan'];
  for (const id of fiveNpcs) {
    runSoc100.npcState[id] = { met: true, affection: 80, companionCount: 4, relationship: 'friend', unlockedStages: [] };
  }
  runSoc100.backpack.placedBlocks = [];
  const evSoc = evaluateBackpack(runSoc100, gameData);
  applyTurnPerformanceRoll(runSoc100, meta, gameData, evSoc, { roll: 20, total: 20 });
  assert.equal(runSoc100.npcState.golden_npc_j.affection, 82, 'social Lv.100 免擺陪伴方塊已識夥伴好感應自動 +2');

  for (const id of fiveNpcs) {
    const res = toggleBorrowNpcTrait(runSoc100, id, gameData);
    assert.ok(res.ok && res.equipped, `social Lv.100 應允許借滿 5 格詞條（第 ${runSoc100.borrowedNpcIds.length} 格 ${id} 失敗：${res.reason}）`);
  }
  assert.equal(runSoc100.borrowedNpcIds.length, 5, 'social Lv.100 最多應可同時借用 5 個 NPC 詞條');

  // 焦慮依戀配偶免冷落焦慮
  const anxiousNpcId = Object.entries(gameData.familyAndMarriage.npcAttachmentMap).find(([, s]) => s === 'anxious')?.[0];
  if (anxiousNpcId) {
    runSoc100.marriage = { stage: 'married', spouseId: anxiousNpcId, spouseNeglectStreak: 3, secretPartners: [] };
    runSoc100.mood = 80;
    const chk = applySpouseAttachmentTurnCheck(runSoc100, { activeLinks: [] }, gameData);
    assert.equal(runSoc100.marriage.spouseNeglectStreak, 0, 'social Lv.100 即使未擺配偶方塊亦應清零冷落計數');
    assert.ok(chk.moodDelta >= 0, 'social Lv.100 不應觸發配偶冷落焦慮扣心態');
  }
});

test('13. invest / study / art Lv.90–100「存在即影響」特權完整生效', () => {
  const meta = createDefaultMeta();

  // 13a. invest Lv.90：市場 0% 免手續費 + 持倉暴跌 50% 自動避險對沖補償
  const runInv = createInitialRun(meta, gameData);
  runInv.age = 30;
  runInv.money = 10000000;
  runInv.skills.invest = 90;
  assert.equal(getTradeFeeRate(runInv, gameData), 0, 'invest Lv.90 應享市場交易 0% 免手續費');
  const firstIdxId = gameData.venturesAndMarkets.indices[0].id;
  const buyRes = buyIndex(runInv, firstIdxId, 1000000, gameData);
  assert.ok(buyRes.ok && buyRes.fee === 0, `invest Lv.90 買入指數手續費應為 0（實際 ${buyRes.fee}）`);

  // 模擬暴跌衝擊（透過真實 historyEventImpacts 注入 -0.4 衝擊）驗證對沖補償入帳
  const crashGameData = {
    ...gameData,
    events: [{ id: 'test_crash_evt', type: 'history', triggerAge: 30 }],
    venturesAndMarkets: {
      ...gameData.venturesAndMarkets,
      historyEventImpacts: { test_crash_evt: { indexId: firstIdxId, shockPct: -0.4 } },
    },
  };
  const moneyBeforeCrash = runInv.money;
  advanceMarketAndCompanyTurn(runInv, meta, crashGameData, { activeLinks: [] });
  assert.ok(
    runInv.money > moneyBeforeCrash + 50000,
    `invest Lv.90 持倉暴跌應觸發自動避險回補現金（before=${moneyBeforeCrash}, after=${runInv.money}）`
  );

  // 13b. invest Lv.100：破億前免方塊現金自動複利 +4% & 破億後免方塊不萎縮
  const runComp = createInitialRun(meta, gameData);
  runComp.age = 32;
  runComp.money = 50000000;
  runComp.skills.invest = 100;
  applyWealthTurnPassive(runComp, gameData, meta, { activeLinks: [] }, 1);
  assert.ok(runComp.money > 51500000, `invest Lv.100 破億前現金應免方塊自動複利成長（實際 ${runComp.money}）`);

  const runCompBig = createInitialRun(meta, gameData);
  runCompBig.age = 48;
  runCompBig.money = 500000000;
  runCompBig.skills.invest = 100;
  runCompBig.backpack.placedBlocks = [];
  const profInv = getHighWealthGovernanceProfile(runCompBig, gameData, { activeLinks: [] });
  assert.ok(profInv.estimatedNetRatePerTurn > 0, `invest Lv.100 破億後免方塊應穩健正報酬（實際 ${profInv.estimatedNetRatePerTurn}%）`);

  // 13c. study Lv.90：秘境遠征風險自然降低 12%；study Lv.100：免擺親子方塊子女天賦 +5 且親密不流失
  const route = gameData.expeditions.routes[0];
  const runStudyBase = createInitialRun(meta, gameData);
  runStudyBase.age = 40;
  runStudyBase.skills.study = 50;
  const riskBase = computeRouteRiskProfile(runStudyBase, route, 'standard', gameData);

  const runStudy90 = JSON.parse(JSON.stringify(runStudyBase));
  runStudy90.skills.study = 90;
  const risk90 = computeRouteRiskProfile(runStudy90, route, 'standard', gameData);
  assert.ok(risk90.effectiveRisk < riskBase.effectiveRisk, `study Lv.90 應降低遠征風險（${riskBase.effectiveRisk}% → ${risk90.effectiveRisk}%）`);

  const runChildBase = createInitialRun(meta, gameData);
  runChildBase.age = 35;
  runChildBase.skills.study = 50;
  runChildBase.children = [{ id: 'c_study_1', name: '書童A', age: 6, talentSkill: 'study', talentScore: 20, bond: 60, nannyOutsourced: false }];
  applyFamilyTurnResolution(runChildBase, meta, { accompaniedChildren: [] }, gameData);

  const runChildGm = createInitialRun(meta, gameData);
  runChildGm.age = 35;
  runChildGm.skills.study = 100;
  runChildGm.children = [{ id: 'c_study_2', name: '書童B', age: 6, talentSkill: 'study', talentScore: 20, bond: 60, nannyOutsourced: false }];
  applyFamilyTurnResolution(runChildGm, meta, { accompaniedChildren: [] }, gameData);
  assert.ok(
    runChildGm.children[0].talentScore >= runChildBase.children[0].talentScore + 4,
    `study Lv.100 免擺親子方塊子女天賦應明顯多長（${runChildBase.children[0].talentScore} vs ${runChildGm.children[0].talentScore}）`
  );
  assert.ok(
    runChildGm.children[0].bond >= 60,
    `study Lv.100 免擺親子方塊子女親密不應倒扣（實際 ${runChildGm.children[0].bond}）`
  );

  // 13d. art Lv.100：秘境出土遺物拍賣權威溢價 +35%
  const relic = gameData.expeditions.relics[0];
  const runArtBase = createInitialRun(meta, gameData);
  runArtBase.age = 45;
  runArtBase.skills.art = 50;
  const aucBase = decideDiscoveredRelic(runArtBase, meta, relic.id, 'auction', gameData);

  const runArt100 = createInitialRun(meta, gameData);
  runArt100.age = 45;
  runArt100.skills.art = 100;
  const auc100 = decideDiscoveredRelic(runArt100, meta, relic.id, 'auction', gameData);
  assert.ok(
    auc100.cashEarned >= Math.round(aucBase.cashEarned * 1.34),
    `art Lv.100 秘境遺物拍賣應享 +35% 權威溢價（${aucBase.cashEarned} → ${auc100.cashEarned}）`
  );
});

test('14. 方案 3：50+ 歲「傳世藍圖」終極代表作（每局限選 2 項、親友插頭連攜加速、落成銘刻 +65 輪迴點）', () => {
  const meta = createDefaultMeta();
  const run = createInitialRun(meta, gameData);
  run.age = 49;
  run.money = 10000000;

  // 49 歲未解鎖
  const s49 = getLegacyBlueprintsSummary(run, meta);
  assert.equal(s49.unlocked, false, '49 歲不應解鎖傳世藍圖');
  const blocked49 = startLegacyBlueprint(run, meta, 'legacy_bp_academy');
  assert.equal(blocked49.ok, false, '未滿 50 歲不可立項傳世藍圖');

  // 50 歲解鎖，study Lv.60 免籌備金
  run.age = 50;
  run.skills.study = 65;
  const s50 = getLegacyBlueprintsSummary(run, meta);
  assert.equal(s50.unlocked, true, '50 歲應解鎖傳世藍圖');
  assert.equal(s50.maxPerRun, 2, '每局上限應為 2 項代表作');

  const moneyBefore = run.money;
  const start1 = startLegacyBlueprint(run, meta, 'legacy_bp_academy');
  assert.equal(start1.ok, true, '第 1 座傳世藍圖應成功立項');
  assert.equal(start1.waived, true, 'study Lv.65 應享免籌備金立項');
  assert.equal(run.money, moneyBefore, '免籌備金不應扣款');

  // 第 2 座（未達 Lv.60 需付 $200 萬籌備金）
  const start2 = startLegacyBlueprint(run, meta, 'legacy_bp_museum');
  assert.equal(start2.ok, true, '第 2 座傳世藍圖應成功立項');
  assert.equal(start2.waived, false);
  assert.equal(run.money, moneyBefore - 2000000, '未達 Lv.60 應扣除 $200 萬籌備金');

  // 第 3 座應被每局限額 2 項擋下
  const start3 = startLegacyBlueprint(run, meta, 'legacy_bp_alliance');
  assert.equal(start3.ok, false, '每局最多立項 2 項，第 3 座應被拒');

  // 將第 1 座放進背包並連攜 1 位高好感 NPC（預期單回合推進 12 + 3 + 1 = 16%，第 6 回合 96%，第 7 回合落成！）
  const bpDefs = getLegacyBlueprintBlockDefs(run);
  const acadDef = bpDefs.find((d) => d.id === 'legacy_bp_academy');
  assert.ok(acadDef && acadDef.isLegacyBlueprintBlock, '進行中藍圖應產出背包異形方塊定義');
  const allyNpc = gameData.npcs[0];
  run.npcState[allyNpc.id] = { met: true, affection: 85, companionCount: 1, relationship: 'friend', unlockedStages: [] };

  const worldlyBefore = run.worldlyScore;
  const runBpTurn = () => {
    run.backpack.placedBlocks = [
      {
        instanceId: 'bp_test_1',
        activityId: 'legacy_bp_academy',
        r: 1,
        c: 1,
        rotation: 0,
        shape: acadDef.shape,
        isMandatory: false,
        isNpcBlock: false,
        isLegacyBlueprintBlock: true,
        placedOrder: 1,
      },
    ];
    const evalMock = {
      ...evaluateBackpack(run, gameData),
      activeLinks: [{ actInstanceId: 'bp_test_1', npcId: allyNpc.id }],
    };
    return applyTurnPerformanceRoll(run, meta, gameData, evalMock, { total: 20 });
  };

  const r1 = runBpTurn();
  assert.equal(r1.legacyBlueprintReports.length, 1);
  assert.equal(r1.legacyBlueprintReports[0].progress, 16, '基礎 12% + 高好感摯友連攜 4% 應推進 16%');
  assert.equal(r1.legacyBlueprintReports[0].completed, false);

  let r6 = null;
  for (let i = 2; i <= 6; i++) r6 = runBpTurn();
  assert.equal(r6.legacyBlueprintReports[0].progress, 96, '第 6 回合應累計至 96%');
  assert.equal(r6.legacyBlueprintReports[0].completed, false, '第 6 回合尚不應提前完工');

  const r7 = runBpTurn();
  assert.equal(r7.legacyBlueprintReports[0].completed, true, '第 7 回合達 100% 應正式落成');
  assert.ok(run.legacyBlueprints.completed.some((x) => x.id === 'legacy_bp_academy'), '應寫入本局完成紀錄');
  assert.ok(meta.completedLegacyBlueprints.includes('legacy_bp_academy'), '應寫入跨周目完成銘刻');
  assert.ok(run.worldlyScore >= worldlyBefore + 4500, '落成應大幅獎勵世俗分');

  // 結算輪迴記憶點應包含傳世藍圖 +65 加成
  const karmaRes = settleRunLegacyAndKarma(run, meta, gameData, { endingId: 'ending_ordinary_peace', endingTitle: '平靜終章' });
  assert.ok(
    karmaRes.breakdown.some((b) => String(b.label || '').includes('傳世藍圖') && b.points === 65),
    `輪迴記憶點明細應含傳世藍圖 +65（實際：${JSON.stringify(karmaRes.breakdown)}）`
  );
});

test('15. 方案 4：智慧巡航「白色小事件自動選安全項」分類與安全篩選', () => {
  const meta = createDefaultMeta();
  const run = createInitialRun(meta, gameData);
  run.money = 50000;

  // 歷史、死劫、風口、大考、宗師事件絕不可自動跳過
  for (const blockedType of ['history', 'death_crisis', 'windfall', 'exam', 'skill_mastery']) {
    const sample = gameData.events.find((e) => e.type === blockedType);
    assert.ok(sample, `events.json 應存在 ${blockedType} 事件`);
    assert.equal(isAutoSafeMinorEvent(sample), false, `${blockedType} 重大事件絕不可被自動略過`);
  }

  // 含死亡風險選項的隨機事件亦不可自動跳過
  const deadlyRandom = {
    id: 'test_deadly_random',
    type: 'random',
    title: '暗巷突襲',
    choices: [
      { id: 'c1', text: '反擊', effects: { death: true } },
      { id: 'c2', text: '逃跑', effects: { health: -5 } },
    ],
  };
  assert.equal(isAutoSafeMinorEvent(deadlyRandom), false, '含死亡選項的事件必須交給玩家親決');

  // 純白色日常隨機事件：應自動避開檢定項與扣健康項，挑選安全穩健項
  const benignRandom = {
    id: 'test_benign_random',
    type: 'random',
    title: '街角二手書店',
    choices: [
      { id: 'risk', text: '淘孤本（需檢定）', requireCheck: true, difficulty: 18, passEffects: { money: 20000 }, failEffects: { money: -5000 } },
      { id: 'hurt', text: '熬夜翻整夜', effects: { health: -12, skills: { study: 2 } } },
      { id: 'safe', text: '隨手翻閱散步', effects: { mood: 4, health: 2 } },
    ],
  };
  assert.equal(isAutoSafeMinorEvent(benignRandom), true, '純白色日常隨機事件應允許自動安全處理');
  const picked = pickSafeMinorEventChoice(run, benignRandom);
  assert.equal(picked?.id, 'safe', `應挑出安全穩健項 safe（實際：${picked?.id}）`);
});

console.log(`\n🎉 詞條系統全面重構專項測試全數通過（${passed}/${passed}）！`);
