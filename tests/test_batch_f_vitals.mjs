/**
 * test_batch_f_vitals.mjs — Batch F 三維實戰重平衡、動態破百上限、養生奢華品與真實策略取捨對照測試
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

import { createDefaultMeta, createInitialRun, normalizeRun } from '../js/state.js';
import { populateMandatoryBlocks, canPlaceBlock, evaluateBackpack, generateTurnLockedCells } from '../js/backpack.js';
import { advanceToNextTurn, applyTurnPerformanceRoll, getEventEffectiveContext } from '../js/engine.js';
import {
  getStatCaps,
  getLuxuryVitalsBonuses,
  evaluateBackpackOverloadTax,
  getActiveVitalPenalties,
  getCrisisVitalDifficultyDelta,
  getAgeHealthDecay,
  checkAndApplyHospitalization,
  evaluateHighStressFriction,
  getActivityPreferenceAxis,
  getBlockPreferenceEffect,
  scaleMoodGain,
  getAdultMoodStressDrain,
} from '../js/vitals.js';
import { buyLuxury, hireStaff, applyWealthTurnPassive } from '../js/wealth.js';
import { foundCompany, advanceMarketAndCompanyTurn } from '../js/venture.js';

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
  arkOsData: loadJson('ark_os_true_ending.json'),
  dejavuAndLetters: loadJson('dejavu_and_letters.json'),
  npcSocial: loadJson('npc_social.json'),
  pets: loadJson('pets.json'),
  vitalsBalance: loadJson('vitals_balance.json'),
};

let passed = 0;
function test(name, fn) {
  try {
    fn();
    console.log(`  ✅ ${name}`);
    passed += 1;
  } catch (err) {
    console.error(`  ❌ ${name}`);
    console.error(err);
    process.exitCode = 1;
  }
}

function placeActivity(run, actId, preferTag = null) {
  const act = gameData.activities.find((a) => a.id === actId);
  if (!act) return false;
  const cols = run.backpack.cols || 7;
  const rows = run.backpack.rows || 7;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (canPlaceBlock(run.backpack, act.shape, r, c).valid) {
        run.backpack.placedBlocks.push({
          instanceId: `bf_${actId}_${run.turn}_${r}_${c}_${Math.random().toString(36).slice(2, 6)}`,
          activityId: actId,
          r,
          c,
          rotation: 0,
          shape: act.shape,
          isMandatory: false,
          isNpcBlock: false,
          placedOrder: (run.backpack.nextPlacedOrder = (run.backpack.nextPlacedOrder || 1) + 1),
          tag: preferTag,
        });
        return true;
      }
    }
  }
  return false;
}

console.log('\n🧪 Batch F 三維實戰重平衡與動態破百上限測試\n');

test('1. data/vitals_balance.json 與 data/wealth.json（44 件奢華品＋養生與生命科學分類）資料結構完整', () => {
  assert.equal(gameData.vitalsBalance.baseCaps.health, 100);
  assert.equal(gameData.vitalsBalance.baseCaps.energy, 100);
  assert.equal(gameData.vitalsBalance.baseCaps.mood, 100);
  assert.equal(gameData.vitalsBalance.hardCap, 240);
  assert.ok(gameData.wealth.luxuryCategories.includes('養生與生命科學'), '應新增養生與生命科學分類');
  assert.equal(gameData.wealth.luxuryCategories.length, 8, '分類按鈕含全部應為 8 項');
  assert.equal(gameData.wealth.luxuries.length, 44, '既有 38 件 + 6 件千億級奇觀 = 44 件奢華品');
  const wellness = gameData.wealth.luxuries.filter((lx) => lx.category === '養生與生命科學');
  assert.ok(wellness.length >= 8, '養生與生命科學應至少 8 件');
  const upgraded = gameData.wealth.luxuries.filter((lx) => lx.capBonus || lx.passiveRegen);
  assert.equal(upgraded.length, gameData.wealth.luxuries.length, '全部奢華品皆應具備 capBonus 或 passiveRegen 實戰價值');
});

test('2. getStatCaps 動態破百上限：初始 100/100/100、中後期養生投資可破百並受硬頂 240 保護', () => {
  const meta = createDefaultMeta();
  const run = createInitialRun(meta);
  const base = getStatCaps(run, gameData);
  assert.equal(base.health, 100);
  assert.equal(base.energy, 100);
  assert.equal(base.mood, 100);

  run.age = 35;
  run.stage = 'prime';
  run.money = 1e12;
  hireStaff(run, meta, 'staff_doctor', gameData);
  buyLuxury(run, 'lux_wellness_chef', gameData);
  buyLuxury(run, 'lux_wellness_sleep_pod', gameData);
  buyLuxury(run, 'lux_wellness_swiss_clinic', gameData);
  buyLuxury(run, 'lux_wellness_iceland_spa', gameData);
  const mid = getStatCaps(run, gameData);
  assert.ok(mid.health > 160, `中階養生後健康上限應 > 160，實際 ${mid.health}`);
  assert.ok(mid.energy >= 120, `中階養生後精力上限應 >= 120，實際 ${mid.energy}`);
  assert.ok(mid.mood >= 120, `中階養生後心態上限應 >= 120，實際 ${mid.mood}`);

  // 買齊全地球 38 件藏品也不超過硬頂 240
  run.wealth.luxuryIds = gameData.wealth.luxuries.map((lx) => lx.id);
  const capped = getStatCaps(run, gameData);
  assert.ok(capped.health >= 180 && capped.health <= 240, `終局健康上限應落在 180..240，實際 ${capped.health}`);
  assert.ok(capped.energy >= 180 && capped.energy <= 240, `終局精力上限應落在 180..240，實際 ${capped.energy}`);
  assert.ok(capped.mood >= 180 && capped.mood <= 240, `終局心態上限應落在 180..240，實際 ${capped.mood}`);
});

test('3. 成年高密度背包過勞稅：無腦塞滿高壓格觸發過勞稅，留白或安排休養則不觸發', () => {
  const meta = createDefaultMeta();
  const run = createInitialRun(meta);
  run.age = 26;
  run.stage = 'prime';
  populateMandatoryBlocks(run, gameData.activities, gameData);

  // 高密度塞滿工作／學習格
  const grindPool = gameData.activities.filter(
    (a) => !a.mandatory && (a.category === 'work' || a.category === 'academic') && (a.stages || []).includes('prime')
  );
  for (let i = 0; i < 16; i++) {
    placeActivity(run, grindPool[i % grindPool.length].id);
  }
  const evalHard = evaluateBackpack(run, gameData);
  const taxHard = evaluateBackpackOverloadTax(run, evalHard, gameData);
  assert.equal(taxHard.triggered, true, `塞滿高壓工作應觸發過勞稅（佔格率 ${taxHard.occupancyPct}%）`);
  assert.ok(taxHard.energyLoss >= 6 && taxHard.healthLoss >= 2);

  // 改為適度留白 + 放置休息格
  run.backpack.placedBlocks = [];
  populateMandatoryBlocks(run, gameData.activities, gameData);
  placeActivity(run, 'vanilla_act_self_study');
  placeActivity(run, 'vanilla_act_rest');
  placeActivity(run, 'act_sport_gym');
  const evalBalanced = evaluateBackpack(run, gameData);
  const taxBalanced = evaluateBackpackOverloadTax(run, evalBalanced, gameData);
  assert.equal(taxBalanced.triggered, false, '適度留白且安排休息與健身時不應觸發過勞稅');
});

test('4. 低精力 (<25) 實戰懲罰：技能經驗 -30%、檢定 -2；低心態 (<25)：好感 -40%、企業現金流 -25%', () => {
  const meta = createDefaultMeta();
  const runLow = createInitialRun(meta);
  runLow.age = 28;
  runLow.stage = 'prime';
  runLow.energy = 18;
  runLow.mood = 18;
  runLow.health = 28;

  const pen = getActiveVitalPenalties(runLow, gameData);
  assert.equal(pen.energyLow, true);
  assert.equal(pen.moodLow, true);
  assert.equal(pen.healthWarn, true);
  assert.equal(pen.skillXpMult, 0.7);
  assert.equal(pen.checkPenalty, -2);
  assert.equal(pen.affectionMult, 0.6);
  assert.equal(pen.cashflowMult, 0.75);
  assert.equal(pen.earlyAgingLocks, 3);

  // 驗證企業分紅真的受低心態 -25% 影響
  const origRand = Math.random;
  Math.random = () => 0.5;
  let divHigh = 0;
  let divSad = 0;
  try {
  const runHigh = createInitialRun(meta);
  runHigh.age = 28;
  runHigh.stage = 'prime';
  runHigh.money = 5_000_000;
  runHigh.mood = 80;
  foundCompany(runHigh, meta, { name: '正常心態科技', sectorId: 'sec_ai_saas' }, gameData);
  runHigh.company.stage = 2;
  runHigh.company.valuation = 50_000_000;
  runHigh.company.delegatedCeo = true;
  const highBefore = runHigh.money;
  const resHigh = advanceMarketAndCompanyTurn(runHigh, meta, gameData, { placedBlocks: [] });
  divHigh = Number(runHigh.company.totalDividends || resHigh?.companyDividend || 0);

  const runSad = createInitialRun(meta);
  runSad.age = 28;
  runSad.stage = 'prime';
  runSad.money = 5_000_000;
  runSad.mood = 15;
  foundCompany(runSad, meta, { name: '崩潰心態科技', sectorId: 'sec_ai_saas' }, gameData);
  runSad.company.stage = 2;
  runSad.company.valuation = 50_000_000;
  runSad.company.delegatedCeo = true;
  const sadBefore = runSad.money;
  const resSad = advanceMarketAndCompanyTurn(runSad, meta, gameData, { placedBlocks: [] });
  divSad = Number(runSad.company.totalDividends || resSad?.companyDividend || 0);
  } finally {
    Math.random = origRand;
  }

  assert.ok(divHigh > 0 && divSad < divHigh, `低心態企業分紅 (${divSad}) 應明顯低於正常心態 (${divHigh})`);
  assert.ok(Math.abs(divSad / divHigh - 0.75) < 0.06, `分紅縮水比例應約 0.75，實際 ${(divSad / divHigh).toFixed(3)}`);
});

test('5. 低健康 (<35) 提升死劫難度 +2、提前老化鎖格 +3；健康 (<15) 強制住院休養', () => {
  const meta = createDefaultMeta();
  const run = createInitialRun(meta);
  run.age = 32;
  run.stage = 'prime';
  run.money = 500_000;
  run.health = 28;

  const locksLow = generateTurnLockedCells(run).length;
  assert.equal(locksLow, 3, '32 歲本無自然老化鎖格，但健康 < 35 應額外提前鎖 3 格');
  const crisisDelta = getCrisisVitalDifficultyDelta(run, 'evt_crisis_illness', gameData);
  assert.equal(crisisDelta, 2, '健康 < 35 應使死劫難度 +2');

  const deathEvent = gameData.events.find((e) => e.type === 'death_crisis');
  if (deathEvent) {
    const ctxLow = getEventEffectiveContext(deathEvent, run, meta, gameData);
    run.health = 90;
    const ctxHigh = getEventEffectiveContext(deathEvent, run, meta, gameData);
    const lowCheck = ctxLow.choices.find((c) => Number.isFinite(c.effectiveDifficulty));
    const highCheck = ctxHigh.choices.find((c) => Number.isFinite(c.effectiveDifficulty));
    if (lowCheck && highCheck) {
      assert.ok(
        lowCheck.effectiveDifficulty > highCheck.effectiveDifficulty,
        `低健康時死劫檢定有效難度 (${lowCheck.effectiveDifficulty}) 應高於高健康 (${highCheck.effectiveDifficulty})`
      );
    }
  }

  // 跌破 15 觸發強制住院
  run.health = 10;
  const hosp = checkAndApplyHospitalization(run, gameData);
  assert.equal(hosp.hospitalized, true);
  assert.equal(hosp.restoredHealth, 38);
  assert.equal(run.health, 38);
  assert.equal(run.backpack.pendingPenaltyLocks, 4);
  assert.equal(run.vitalsStats.hospitalizations, 1);
  assert.ok(hosp.fee >= 3000);
});

test('6. 中晚年自然衰減（45/60/70 歲）與全球長壽研究院老化鎖格減半', () => {
  const meta = createDefaultMeta();
  const run = createInitialRun(meta);
  run.age = 68;
  run.stage = 'elder';
  run.health = 80;

  const decayRaw = getAgeHealthDecay(run, gameData);
  assert.equal(decayRaw.baseDrain, 4, '60–69 歲基礎健康衰減為 -4');
  assert.equal(decayRaw.finalDrain, 4);

  const locksRaw = generateTurnLockedCells(run).length;
  run.wealth.luxuryIds.push('lux_wellness_swiss_clinic', 'lux_wellness_gene_lab', 'lux_wellness_longevity_inst');
  const decayMitigated = getAgeHealthDecay(run, gameData);
  assert.ok(decayMitigated.finalDrain < decayRaw.finalDrain, `養生設施應顯著減免自然衰減 (${decayMitigated.finalDrain} < ${decayRaw.finalDrain})`);

  const locksWithInst = generateTurnLockedCells(run).length;
  assert.ok(locksWithInst < locksRaw, `全球長壽科學研究院應令高齡鎖格減半 (${locksWithInst} < ${locksRaw})`);
});

test('7. 奢華養生每回合被動回復可將三維平滑推上破百區間', () => {
  const meta = createDefaultMeta();
  const run = createInitialRun(meta);
  run.age = 40;
  run.stage = 'prime';
  run.money = 1e12;
  run.health = 95;
  run.energy = 95;
  run.mood = 95;
  buyLuxury(run, 'lux_wellness_chef', gameData);
  buyLuxury(run, 'lux_wellness_sleep_pod', gameData);
  buyLuxury(run, 'lux_wellness_iceland_spa', gameData);
  buyLuxury(run, 'lux_wellness_gene_lab', gameData);

  const bon = getLuxuryVitalsBonuses(run, gameData);
  assert.ok(bon.passiveRegen.health > 0 && bon.passiveRegen.energy > 0 && bon.passiveRegen.mood > 0);
  applyWealthTurnPassive(run, gameData, meta);
  assert.ok(run.health > 100, `養生回復應可突破 100 健康，實際 ${run.health}`);
  assert.ok(run.energy > 100, `養生回復應可突破 100 精力，實際 ${run.energy}`);
  assert.ok(run.mood > 100, `養生回復應可突破 100 心態，實際 ${run.mood}`);
});

/**
 * 8. 核心實戰驗證：三策略真實取捨對照模擬（成年 22→56 歲，共 17 回合，零 Mock 真引擎）
 * 比較：
 *  - 策略 A（無腦硬塞過勞肝帝）：每回合死命塞滿高壓工作＋高強學習，絕不休息也不養生
 *  - 策略 B（留白節奏派）：工作＋學習搭配休息／健身／休閒，維持精力與心態安全線
 *  - 策略 C（頂級養生首富派）：配備御醫＋養生與生命科學奢華品後執行高強度衝刺
 */
function simulateAdultStrategy(strategyName, turns = 16) {
  const meta = createDefaultMeta();
  const run = createInitialRun(meta);
  run.age = 22;
  run.stage = 'prime';
  run.health = 90;
  run.energy = 90;
  run.mood = 75;
  run.money = strategyName === 'tycoon_wellness' ? 5e10 : 80_000;

  if (strategyName === 'tycoon_wellness') {
    hireStaff(run, meta, 'staff_doctor', gameData);
    buyLuxury(run, 'lux_wellness_chef', gameData);
    buyLuxury(run, 'lux_wellness_hyperbaric', gameData);
    buyLuxury(run, 'lux_wellness_sleep_pod', gameData);
    buyLuxury(run, 'lux_wellness_swiss_clinic', gameData);
    buyLuxury(run, 'lux_wellness_iceland_spa', gameData);
    buyLuxury(run, 'lux_wellness_gene_lab', gameData);
    buyLuxury(run, 'lux_wellness_longevity_inst', gameData);
    const caps = getStatCaps(run, gameData);
    run.health = Math.round(caps.health * 0.85);
    run.energy = Math.round(caps.energy * 0.85);
    run.mood = Math.round(caps.mood * 0.85);
  }

  let turnsPlayed = 0;
  let minEnergy = run.energy;
  let minMood = run.mood;
  let minHealth = run.health;
  let peakHealth = run.health;
  let peakEnergy = run.energy;
  let peakMood = run.mood;

  // 尋找不同強度活動 ID（依實際 activities.json 自動適配）
  const acts = gameData.activities;
  const primeActs = acts.filter((a) => !a.mandatory && (a.stages || []).includes('prime'));
  const pickIds = (pred) => primeActs.filter(pred).map((a) => a.id);
  const hardWorkIds = pickIds((a) => (a.category === 'work' || a.category === 'academic') && ((a.cost?.energy || 0) >= 7));
  const midWorkIds = pickIds((a) => a.category === 'work' && (a.cost?.energy || 0) <= 16);
  const studyIds = pickIds((a) => a.category === 'academic');
  const restIds = ['vanilla_act_rest', 'vanilla_act_cafe', 'act_sport_gym', 'act_sport_swim', 'act_travel_hike'];

  for (let t = 0; t < turns && run.alive; t++) {
    run.backpack.placedBlocks = [];
    populateMandatoryBlocks(run, gameData.activities, gameData);

    if (strategyName === 'blind_grind') {
      // 無腦硬塞：塞到不能再塞為止，全部塞高耗能工作與學習，完全不放休息
      let placed = 0;
      for (let k = 0; k < 30 && placed < 14; k++) {
        const pool = hardWorkIds.length ? hardWorkIds : midWorkIds;
        const id = pool[k % pool.length];
        if (placeActivity(run, id)) placed += 1;
      }
    } else if (strategyName === 'overwork_grinder') {
      // 頑固加班狂（不塞到瞬間暴斃，但長期 70%+ 高強度排程、極少休養）
      let placed = 0;
      for (let k = 0; k < 16 && placed < 5; k++) {
        const pool = hardWorkIds.length ? hardWorkIds : midWorkIds;
        if (placeActivity(run, pool[(t + k) % pool.length])) placed += 1;
      }
    } else if (strategyName === 'paced_balanced') {
      // 留白節奏派：精算三維水位，低了就補休／健身／放鬆，並刻意留白避免過勞稅
      if (run.energy < 60) placeActivity(run, 'vanilla_act_rest');
      if (run.health < 75) placeActivity(run, 'act_sport_gym');
      if (run.mood < 65) placeActivity(run, 'vanilla_act_cafe');
      // 穩定放 2 個工作 + 1 個學習 + 1 個休息/休閒（約佔 45%~58%，不超載）
      if (midWorkIds.length) placeActivity(run, midWorkIds[t % midWorkIds.length]);
      if (studyIds.length) placeActivity(run, studyIds[t % studyIds.length]);
      placeActivity(run, 'vanilla_act_rest');
    } else {
      // 頂級養生首富派：高強度衝刺 5 個工作/學習方塊 + 1 個休閒放鬆（靠破百上限與每回合養生回復支撐遠高於普通人的工作密度）
      let placed = 0;
      for (let k = 0; k < 16 && placed < 5; k++) {
        const pool = hardWorkIds.length ? hardWorkIds : midWorkIds;
        if (placeActivity(run, pool[(t + k) % pool.length])) placed += 1;
      }
      if (restIds.length) placeActivity(run, restIds[t % restIds.length]);
    }

    const evalObj = evaluateBackpack(run, gameData);
    applyTurnPerformanceRoll(run, meta, gameData, evalObj, { tier: 'normal', multiplier: 1.0, total: 10 });
    minEnergy = Math.min(minEnergy, run.energy);
    minMood = Math.min(minMood, run.mood);
    minHealth = Math.min(minHealth, run.health);
    peakHealth = Math.max(peakHealth, run.health);
    peakEnergy = Math.max(peakEnergy, run.energy);
    peakMood = Math.max(peakMood, run.mood);
    turnsPlayed += 1;
    if (!run.alive) break;
    advanceToNextTurn(run, meta, gameData);
    peakHealth = Math.max(peakHealth, run.health);
    peakEnergy = Math.max(peakEnergy, run.energy);
    peakMood = Math.max(peakMood, run.mood);
  }

  const totalSkillXp = Object.values(run.skills || {}).reduce((s, v) => s + Number(v || 0), 0);
  return {
    strategyName,
    alive: run.alive,
    endAge: run.age,
    turnsPlayed,
    endHealth: run.health,
    endEnergy: run.energy,
    endMood: run.mood,
    minHealth,
    minEnergy,
    minMood,
    peakHealth,
    peakEnergy,
    peakMood,
    caps: getStatCaps(run, gameData),
    totalSkillXp: Math.round(totalSkillXp),
    money: run.money,
    vitalsStats: { ...(run.vitalsStats || {}) },
  };
}

test('8. 【真實策略取捨驗證】無腦硬塞過勞肝帝 vs. 留白節奏派 vs. 頂級養生首富派（16 回合成年實戰對照）', () => {
  const grind = simulateAdultStrategy('blind_grind', 16);
  const overwork = simulateAdultStrategy('overwork_grinder', 16);
  const paced = simulateAdultStrategy('paced_balanced', 16);
  const tycoon = simulateAdultStrategy('tycoon_wellness', 16);

  console.log('\n    📊 四策略實戰對照表（成年 22 歲起跑 16 回合，真實 engine 結算）：');
  for (const r of [grind, overwork, paced, tycoon]) {
    console.log(
      `      - [${r.strategyName}] 存活=${r.alive}(終齡${r.endAge}) | 過勞稅=${r.vitalsStats.overloadTurns}回 | ` +
        `低精=${r.vitalsStats.lowEnergyTurns}回 | 低心態=${r.vitalsStats.lowMoodTurns}回 | 低健康=${r.vitalsStats.lowHealthTurns}回 | ` +
        `強制住院=${r.vitalsStats.hospitalizations}次 | 三維終值(健/精/心)=${r.endHealth}/${r.endEnergy}/${r.endMood} | ` +
        `峰值=${r.peakHealth}/${r.peakEnergy}/${r.peakMood} | 上限=${r.caps.health}/${r.caps.energy}/${r.caps.mood} | ` +
        `總技能XP=${r.totalSkillXp} | 現金=$${r.money.toLocaleString('en-US')}`
    );
  }

  // 斷言 A：無腦硬塞過勞肝帝「真的會付出沉重代價」（迅速過勞暴斃或嚴重崩盤）
  assert.ok(
    grind.vitalsStats.overloadTurns >= 3,
    `無腦硬塞派應頻繁觸發過勞稅（至少 3 回合），實際 ${grind.vitalsStats.overloadTurns}`
  );
  assert.ok(
    !grind.alive || grind.vitalsStats.hospitalizations >= 1,
    `無腦硬塞滿格絕不休息應直接逼出過勞危機／住院或死亡，實際 alive=${grind.alive} 住院=${grind.vitalsStats.hospitalizations}`
  );
  // 斷言 A2：頑固加班狂（不休養）會被三維低值懲罰與住院折磨，產出遭壓縮
  assert.ok(
    overwork.vitalsStats.lowEnergyTurns >= 5 || overwork.vitalsStats.lowMoodTurns >= 5 || overwork.vitalsStats.hospitalizations >= 1 || !overwork.alive,
    `頑固加班狂應長期陷入低精力／低心態懲罰或強制住院，實際 低精=${overwork.vitalsStats.lowEnergyTurns} 低心態=${overwork.vitalsStats.lowMoodTurns} 住院=${overwork.vitalsStats.hospitalizations}`
  );

  // 斷言 B：留白節奏派「真的能透過節奏取捨避免崩盤」
  assert.equal(paced.alive, true, '留白節奏派應穩健存活全場');
  assert.equal(paced.vitalsStats.overloadTurns, 0, `留白節奏派應 0 次過勞稅，實際 ${paced.vitalsStats.overloadTurns}`);
  assert.equal(paced.vitalsStats.hospitalizations, 0, `留白節奏派應 0 次強制住院，實際 ${paced.vitalsStats.hospitalizations}`);
  assert.ok(
    paced.totalSkillXp > grind.totalSkillXp,
    `留白節奏派因避免過勞崩盤與低精懲罰，累積技能 XP (${paced.totalSkillXp}) 應高於無腦硬塞派 (${grind.totalSkillXp})`
  );
  assert.ok(
    paced.endHealth > grind.endHealth,
    `留白節奏派終局健康 (${paced.endHealth}) 應優於無腦硬塞派 (${grind.endHealth})`
  );
  assert.ok(
    paced.vitalsStats.lowEnergyTurns + paced.vitalsStats.lowMoodTurns <
      overwork.vitalsStats.lowEnergyTurns + overwork.vitalsStats.lowMoodTurns,
    '留白節奏派陷入三維低值懲罰的回合數應顯著低於頑固加班狂'
  );

  // 斷言 C：頂級養生首富派「真的靠破百上限與養生回復駕馭高壓衝刺」
  assert.equal(tycoon.alive, true, '頂級養生首富派應穩健存活');
  assert.equal(tycoon.vitalsStats.hospitalizations, 0, '頂級養生首富派應 0 次住院');
  assert.ok(tycoon.peakHealth > 100 && tycoon.peakEnergy > 100 && tycoon.peakMood > 100, '頂級養生首富三維實戰峰值應全數突破 100');
  assert.ok(
    tycoon.totalSkillXp > paced.totalSkillXp && tycoon.endHealth > 120,
    `頂級養生首富在破百上限與養生回復加持下，應能安全承載更高工作強度並獲得更高技能產出 (${tycoon.totalSkillXp} > ${paced.totalSkillXp}) 且健康仍破百 (${tycoon.endHealth})`
  );
});

test('9. 需求四高壓互斥：正交相鄰高壓方塊扣心態／健康、留白隔開給喘息、連續留守給錨定紅利', () => {
  const hfCfg = gameData.vitalsBalance.highStressFriction;
  const meta = createDefaultMeta();
  const run = createInitialRun(meta);
  run.age = 42;
  run.stage = 'prime';

  const stressId = gameData.activities.find((a) => a.highStress === true)?.id;
  assert.ok(stressId, 'activities.json 應至少有一個 highStress 標記的活動');
  const pushStress = (r, c) => {
    run.backpack.placedBlocks.push({
      instanceId: `hf_${stressId}_${r}_${c}`,
      activityId: stressId,
      r,
      c,
      rotation: 0,
      shape: [[1]],
      isMandatory: false,
      isNpcBlock: false,
      placedOrder: (run.backpack.nextPlacedOrder = (run.backpack.nextPlacedOrder || 1) + 1),
    });
  };
  const reset = () => {
    run.backpack.placedBlocks = [];
    run.backpack.prevTurnLayout = [];
  };

  // A. 兩塊高壓方塊正交貼邊 → 同時扣心態與健康
  reset();
  pushStress(0, 0);
  pushStress(0, 1);
  const adjacent = evaluateHighStressFriction(run, gameData);
  assert.equal(adjacent.frictionActive, true, '40 歲起應啟動焦慮摩擦');
  assert.equal(adjacent.pairs, 1, `正交貼邊應計 1 對，實際 ${adjacent.pairs}`);
  assert.ok(adjacent.moodLoss > 0 && adjacent.healthLoss > 0, '貼邊應同時扣心態與健康');
  assert.equal(adjacent.breathingBonus, 0, '兩塊互相貼邊時不應給留白喘息');

  // B. 同兩塊改以留白隔開 → 摩擦歸零並獲得喘息加成
  reset();
  pushStress(0, 0);
  pushStress(2, 2);
  const apart = evaluateHighStressFriction(run, gameData);
  assert.equal(apart.pairs, 0, '以留白隔開後不應再計貼邊對數');
  assert.equal(apart.moodLoss, 0);
  assert.equal(apart.healthLoss, 0);
  assert.ok(apart.breathingBonus > 0, `被留白隔開的高壓方塊應給心態喘息加成，實際 ${apart.breathingBonus}`);

  // C. 錨定紅利：同一活動方塊連續兩回合留守同一座標
  run.backpack.prevTurnLayout = [
    { activityId: stressId, r: 0, c: 0 },
    { activityId: stressId, r: 2, c: 2 },
  ];
  const anchored = evaluateHighStressFriction(run, gameData);
  assert.equal(anchored.anchoredCount, 2, `應判定 2 塊留守原陣位，實際 ${anchored.anchoredCount}`);
  assert.equal(anchored.anchorMoodBonus, 2);
  assert.equal(anchored.anchorEnergyBonus, 2);

  // D. 年齡門檻：40 歲前無焦慮摩擦、35 歲前連錨定紅利也不給
  run.age = 38;
  const before40 = evaluateHighStressFriction(run, gameData);
  assert.equal(before40.frictionActive, false, '40 歲前不啟動焦慮摩擦');
  assert.equal(before40.moodLoss, 0);
  assert.ok(before40.anchorMoodBonus > 0, '35 歲起應已可獲得錨定紅利');
  run.age = 30;
  assert.equal(evaluateHighStressFriction(run, gameData).active, false, '35 歲前三個機關皆未啟動');

  // E. 漫遊模式完全豁免
  run.age = 42;
  run.narrativeMode = true;
  assert.equal(evaluateHighStressFriction(run, gameData).active, false, '漫遊模式應完全豁免高壓摩擦');
  run.narrativeMode = false;

  // F. 貼邊對數上限：超過 maxPairsCounted 不再累加
  reset();
  for (let i = 0; i < 8; i++) pushStress(0, i); // 一排 8 塊 → 7 對
  const capped = evaluateHighStressFriction(run, gameData);
  assert.equal(capped.pairs, 7, `一排 8 塊應計 7 對，實際 ${capped.pairs}`);
  assert.equal(capped.countedPairs, hfCfg.maxPairsCounted, `計入對數應受上限 ${hfCfg.maxPairsCounted} 保護`);
  assert.equal(capped.moodLoss, hfCfg.maxPairsCounted * hfCfg.moodPerPair);
  assert.equal(capped.healthLoss, hfCfg.maxPairsCounted * hfCfg.healthPerPair);

  // G. 0 NaN：所有數值欄位皆為有限數
  for (const [k, v] of Object.entries(adjacent)) {
    if (typeof v === 'number') assert.ok(Number.isFinite(v), `${k} 應為有限數，實際 ${v}`);
  }
});

test('10. 本世偏好（最熱愛／最排斥）四軸映射、親情豁免、享樂適應與成年生活壓力基線', () => {
  const byId = new Map(gameData.activities.map((a) => [a.id, a]));
  assert.equal(getActivityPreferenceAxis(byId.get('act_tutor_math')), 'study');
  assert.equal(getActivityPreferenceAxis(byId.get('act_freelance')), 'work');
  assert.equal(getActivityPreferenceAxis(byId.get('vanilla_act_invest')), 'work');
  assert.equal(getActivityPreferenceAxis(byId.get('act_art_oil')), 'art');
  assert.equal(getActivityPreferenceAxis(byId.get('act_soc_dinner')), 'social');
  // 親情線與休養／運動中立豁免
  assert.equal(getActivityPreferenceAxis(byId.get('act_accompany_parents')), null);
  assert.equal(getActivityPreferenceAxis(byId.get('act_family_reunion_trip')), null);
  assert.equal(getActivityPreferenceAxis(byId.get('vanilla_act_rest')), null);
  assert.equal(getActivityPreferenceAxis(byId.get('act_sport_gym')), null);

  const meta = createDefaultMeta();
  const run = createInitialRun(meta, gameData, {
    originId: 'origin_classic',
    challengeIds: [],
    preferences: { love: 'art', dislike: 'study' },
  });
  // 熱愛藝術：+2 心態、1.1x 經驗
  const artFx = getBlockPreferenceEffect(run, { activityId: 'act_art_oil' }, byId.get('act_art_oil'), gameData);
  assert.equal(artFx.relation, 'love');
  assert.equal(artFx.moodDelta, 2);
  assert.equal(artFx.skillXpMult, 1.1);

  // 排斥學習：普通補習全額 -6、不可外判強制上課減半 -3
  const tutorFx = getBlockPreferenceEffect(run, { activityId: 'act_tutor_math' }, byId.get('act_tutor_math'), gameData);
  assert.equal(tutorFx.relation, 'dislike');
  assert.equal(tutorFx.moodDelta, -6);
  assert.equal(tutorFx.positiveMoodMult, 0.5);
  const classFx = getBlockPreferenceEffect(run, { activityId: 'mandatory_school_class' }, byId.get('mandatory_school_class'), gameData);
  assert.equal(classFx.moodDelta, -3, '不可外判的強制上課排斥懲罰應減半為 -3');

  // 漫遊敘事模式豁免排斥懲罰但保留熱愛加成
  run.narrativeMode = true;
  assert.equal(getBlockPreferenceEffect(run, { activityId: 'act_tutor_math' }, byId.get('act_tutor_math'), gameData).relation, 'neutral');
  assert.equal(getBlockPreferenceEffect(run, { activityId: 'act_art_oil' }, byId.get('act_art_oil'), gameData).relation, 'love');
  run.narrativeMode = false;

  // 心態享樂適應與事件統一倍率
  assert.equal(scaleMoodGain(50, 10, gameData, { isEvent: false }), 10, '低中區間活動心態全額生效');
  assert.equal(scaleMoodGain(50, 10, gameData, { isEvent: true }), 6, '事件心態應套用 0.55 倍率');
  assert.ok(scaleMoodGain(80, 10, gameData, { isEvent: false }) === 5, 'mood>=75 應打 5 折');
  assert.ok(scaleMoodGain(95, 10, gameData, { isEvent: false }) <= 3, 'mood>=90 應打 25 折');

  // 成年生活壓力基線
  run.age = 18;
  assert.equal(getAdultMoodStressDrain(run, gameData), 0);
  run.age = 30;
  assert.equal(getAdultMoodStressDrain(run, gameData), 3);
  run.age = 65;
  assert.equal(getAdultMoodStressDrain(run, gameData), 2);

  // 舊存檔遷移與同項衝突防護
  const legacy = normalizeRun({ age: 25, preferences: { love: 'work', dislike: 'work' } });
  assert.deepEqual(legacy.preferences, { love: 'work', dislike: null });
});

console.log(`\n✨ Batch F 測試完成：${passed} 項全數檢核完畢。\n`);