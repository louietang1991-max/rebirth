/**
 * balance_telemetry.mjs — Batch E 100 局全路線無頭平衡遙測
 * 涵蓋 5 種出身家境、7 種挑戰契約與 6 大玩法路線，檢核存檔大小、0 NaN、結局多樣性與覺醒特質分佈。
 *
 * 本腳本以「策略機器人」模擬真實玩家的回合流程：
 *   規劃排程（依路線優先序放方塊）→ 修掉超出預算的方塊 → evaluateBackpack
 *   → applyTurnPerformanceRoll(真實簽名) → 結算待處理事件 → advanceToNextTurn
 *   → 解鎖新活動 / 結算地緣危機 / 執行路線專屬系統操作（創業、IPO、進出市場）
 *
 * 六條路線各自對準不同的結局條件，使「結局多樣性」斷言具備實際意義。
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
import { populateMandatoryBlocks, canPlaceBlock, evaluateBackpack } from '../js/backpack.js';
import {
  advanceToNextTurn,
  applyTurnPerformanceRoll,
  resolveEventChoice,
  checkDeathCrisisAutoSurvival,
  getActivityUnlockStatus,
  unlockActivity,
} from '../js/engine.js';
import { buyIndex, computeNetWorth, foundCompany, getCompanyBackpackBlockDef, triggerCompanyIpo } from '../js/venture.js';
import { resolveGeopoliticalCrisisChoice } from '../js/perks_and_crisis.js';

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
  expeditions: loadJson('expeditions.json'),
};

const ORIGINS = ['origin_classic', 'origin_humble', 'origin_scholar', 'origin_merchant', 'origin_stargate_orphan'];
const PREFERENCE_PRESETS = [
  { love: null, dislike: null },
  { love: 'study', dislike: 'social' },
  { love: 'work', dislike: 'art' },
  { love: 'art', dislike: 'work' },
  { love: 'social', dislike: 'study' },
];
const CHALLENGES = [
  [],
  ['chal_self_made'],
  ['chal_time_compression'],
  ['chal_pure_love'],
  ['chal_iron_cards'],
  ['chal_founder_rush'],
  ['chal_fast_burn'],
];

/* ------------------------------------------------------------------ */
/* 六條玩法路線定義                                                     */
/* ------------------------------------------------------------------ */
/* fill：每回合依序嘗試擺放的活動（重複出現代表同回合可放多塊）
   recovery：健康或心態低於門檻時優先插入的恢復方塊
   unlock：本路線逐回合花錢解鎖的活動願望清單
   checkTotal：本路線的算牌水平（影響發揮度倍率與事件檢定成敗） */

const ROUTES = [
  {
    key: 'balanced',
    label: '均衡上班族',
    unlock: ['act_freelance', 'act_soc_dinner'],
    fill: ['act_freelance', 'vanilla_act_rest', 'vanilla_act_cafe'],
    recovery: ['vanilla_act_rest', 'vanilla_act_cafe'],
    healthFloor: 50,
    moodFloor: 45,
    energyFloor: 0,
    checkTotal: 20,
    crisisChoice: 'hedge_defend',
  },
  {
    key: 'founder',
    label: '創業上市',
    unlock: ['act_domain_flip', 'act_quant_script', 'act_early_crypto', 'act_mobile_studio', 'act_angel_vc'],
    fill: ['act_early_crypto', 'act_quant_script', 'act_domain_flip', 'act_freelance', 'vanilla_act_rest'],
    recovery: ['vanilla_act_rest', 'vanilla_act_cafe'],
    healthFloor: 40,
    moodFloor: 35,
    energyFloor: 0,
    checkTotal: 24,
    crisisChoice: 'peace_intervention',
    onTurn(run, meta) {
      if (!run.company && Number(run.age) >= 22 && Number(run.money) >= 250000) {
        foundCompany(run, meta, { name: '遙測科技', sectorId: 'sector_ai' }, gameData);
      }
      if (run.company && !run.company.ipoCompleted && Number(run.company.stage) >= 3 && Number(run.company.valuation) >= 1e9) {
        triggerCompanyIpo(run, meta, gameData);
      }
    },
  },
  {
    key: 'artist',
    label: '藝術宗師',
    unlock: [
      'act_art_watercolor',
      'act_art_sketch',
      'act_art_oil',
      'act_art_exhibition',
      'act_music_piano',
      'act_music_violin',
      'act_create_column',
      'act_create_bestseller',
    ],
    fill: [
      'act_art_exhibition',
      'act_create_bestseller',
      'act_art_oil',
      'act_music_violin',
      'act_create_column',
      'act_art_sketch',
      'act_art_watercolor',
      'act_music_piano',
      'act_read_poetry',
      'vanilla_act_rest',
    ],
    recovery: ['vanilla_act_rest'],
    healthFloor: 55,
    moodFloor: 50,
    energyFloor: 0,
    checkTotal: 30,
    crisisChoice: 'hedge_defend',
  },
  {
    key: 'charity',
    label: '公益慈善',
    unlock: ['act_charity_scholarship', 'act_charity_foundation'],
    fill: [
      'act_charity_foundation',
      'act_charity_scholarship',
      'act_charity_volunteer',
      'act_freelance',
      'vanilla_act_rest',
      'vanilla_act_cafe',
    ],
    recovery: ['vanilla_act_rest', 'vanilla_act_cafe'],
    healthFloor: 55,
    moodFloor: 50,
    energyFloor: 0,
    checkTotal: 26,
    crisisChoice: 'humanitarian_aid',
  },
  {
    key: 'family',
    label: '家庭長壽',
    unlock: ['act_family_reunion_trip'],
    fill: ['act_accompany_parents', 'act_family_reunion_trip', 'act_freelance', 'vanilla_act_rest'],
    recovery: ['vanilla_act_rest', 'act_travel_hike'],
    healthFloor: 65,
    moodFloor: 55,
    energyFloor: 0,
    checkTotal: 28,
    crisisChoice: 'humanitarian_aid',
    eventPrefs: {
      parents_repair_1: 'rep1_gentle',
      parents_repair_2: 'rep2_quiet',
      parents_repair_3: 'rep3_toast',
    },
  },
  {
    key: 'tycoon',
    label: '投資大亨',
    unlock: [
      'vanilla_act_invest',
      'act_domain_flip',
      'act_quant_script',
      'act_early_crypto',
      'act_mobile_studio',
      'act_angel_vc',
      'act_hedge_fund',
      'act_unicorn_ipo',
      'act_ai_compute_empire',
      'act_sovereign_ma',
    ],
    fill: ['act_hedge_fund', 'act_unicorn_ipo', 'act_mobile_studio', 'act_early_crypto', 'act_quant_script', 'vanilla_act_rest'],
    recovery: ['vanilla_act_rest'],
    healthFloor: 45,
    moodFloor: 40,
    energyFloor: 0,
    checkTotal: 30,
    crisisChoice: 'peace_intervention',
    onTurn(run, meta, ctx) {
      if (Number(run.age) >= 18 && Number(run.money) >= 50000 && ctx.turn % 3 === 0) {
        buyIndex(run, 'mkt_compute', Math.min(50000, Math.floor(Number(run.money) * 0.2)), gameData);
      }
    },
  },
  {
    key: 'hermit',
    label: '松風隱居',
    unlock: ['act_travel_hike', 'act_read_poetry'],
    fill: ['act_read_poetry', 'act_travel_hike', 'vanilla_act_rest', 'vanilla_act_cafe'],
    recovery: ['vanilla_act_rest', 'vanilla_act_cafe', 'act_travel_hike'],
    healthFloor: 70,
    moodFloor: 70,
    energyFloor: 0,
    checkTotal: 22,
    crisisChoice: 'hedge_defend',
  },
  {
    key: 'burnout',
    label: '極限燃燒',
    unlock: ['act_freelance', 'vanilla_act_business_expand', 'act_quant_script'],
    fill: ['vanilla_act_business_expand', 'act_freelance', 'vanilla_act_part_time', 'act_domain_flip', 'act_quant_script'],
    recovery: [],
    healthFloor: -1,
    moodFloor: -1,
    energyFloor: Number.NEGATIVE_INFINITY,
    checkTotal: 8,
    crisisChoice: 'hedge_defend',
    allowOverdraft: true,
  },
];

const TOTAL_RUNS = 100;
const endingCounts = {};
const traitCounts = {};
const worldlyTraitCounts = { trait_crisis_survivor: 0, trait_tycoon_aura: 0, trait_world_architect: 0 };
const routeStats = {};
let maxSaveBytes = 0;
let survived80Count = 0;
let crisisResolvedCount = 0;
let totalKarma = 0;
let totalOverloadTurns = 0;
let totalHospitalizations = 0;
let totalLowVitalTurns = 0;
let totalWorldlyEnd = 0;
let totalSkillsEnd = 0;
let greatPerformanceTurns = 0;
let maxNetWorth = 0;

const toNum = (v, fallback = 0) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
};

const findActivity = (id) => gameData.activities.find((a) => a && a.id === id) || null;

function isAgeOk(act, age) {
  if (act.minAge !== undefined && act.minAge !== null && age < toNum(act.minAge)) return false;
  if (act.maxAge !== undefined && act.maxAge !== null && age > toNum(act.maxAge)) return false;
  return true;
}

function isUnlocked(run, meta, act) {
  return getActivityUnlockStatus(run, act, gameData, meta).unlocked === true;
}

/** 依真實守門規則逐步解鎖本路線願望清單（每回合上限 maxPerTurn 項） */
function tryUnlockWishlist(run, meta, route, maxPerTurn = 1) {
  let unlockedNow = 0;
  for (const id of route.unlock) {
    if (unlockedNow >= maxPerTurn) break;
    const act = findActivity(id);
    if (!act) continue;
    const status = getActivityUnlockStatus(run, act, gameData, meta);
    if (status.unlocked || !status.canUnlock) continue;
    const res = unlockActivity(run, meta, act, gameData);
    if (res && res.ok) unlockedNow += 1;
  }
  return unlockedNow;
}

/** 依 shape 掃描第一個不與既有方塊重疊、且不壓在鎖格上的位置 */
function placeBlock(run, act, allowOverdraft) {
  const bp = run.backpack;
  const rows = toNum(bp.rows, 5);
  const cols = toNum(bp.cols, 5);
  let fallback = null;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const chk = canPlaceBlock(bp, act.shape, r, c);
      if (!chk || !chk.valid) continue;
      const overdraft = Array.isArray(chk.overdraftCells) && chk.overdraftCells.length > 0;
      if (overdraft) {
        if (allowOverdraft && !fallback) fallback = { r, c };
        continue;
      }
      fallback = { r, c };
      r = rows;
      break;
    }
  }
  if (!fallback) return false;
  bp.placedBlocks.push({
    instanceId: `sim_${act.id}_${run.turn}_${bp.placedBlocks.length}`,
    activityId: act.id,
    r: fallback.r,
    c: fallback.c,
    rotation: 0,
    shape: act.shape,
    isMandatory: false,
    isNpcBlock: false,
    isCompanyBlock: act.isCompanyBlock === true,
    placedOrder: (bp.nextPlacedOrder = toNum(bp.nextPlacedOrder, 1) + 1),
  });
  return true;
}

/** 規劃本回合排程：企業經營方塊最優先 → 恢復優先（若三維偏低）→ 路線優先序 → 能量與金錢預算檢查 */
function planTurn(run, meta, route) {
  const energyStart = toNum(run.energy);
  const moneyStart = toNum(run.money);
  let netEnergy = 0;
  let moneyCost = 0;

  const urgent = toNum(run.health) < route.healthFloor || toNum(run.mood) < route.moodFloor;
  const queue = urgent ? [...route.recovery, ...route.fill] : [...route.fill, ...route.recovery];

  // 企業只在本回合有擺放經營方塊時才會成長估值，因此創業路線必須每回合親自主導
  const companyDef = run.company ? getCompanyBackpackBlockDef(run, gameData) : null;
  const ranked = companyDef ? [companyDef, ...queue] : queue;

  for (const entry of ranked) {
    const act = typeof entry === 'string' ? findActivity(entry) : entry;
    if (!act) continue;
    if (!isAgeOk(act, Number(run.age))) continue;
    if (!isUnlocked(run, meta, act)) continue;
    const cost = act.cost || {};
    const effects = act.effects || {};
    const dEnergy = toNum(effects.energy) - toNum(cost.energy);
    const dMoney = -toNum(cost.money);
    if (energyStart + netEnergy + dEnergy < route.energyFloor) continue;
    if (moneyStart + moneyCost + dMoney < 0) continue;
    if (!placeBlock(run, act, route.allowOverdraft === true)) continue;
    netEnergy += dEnergy;
    moneyCost += dMoney;
  }
  return { netEnergy, moneyCost };
}

/** 真實回合守門：金錢不足以支付本回合排程時，由後往前卸載可選方塊 */
function trimToAffordable(run) {
  let evaluation = evaluateBackpack(run, gameData);
  let guard = 0;
  while (toNum(run.money) < toNum(evaluation.totalCosts && evaluation.totalCosts.money) && guard < 40) {
    guard += 1;
    const list = run.backpack.placedBlocks;
    let removed = false;
    for (let i = list.length - 1; i >= 0; i--) {
      if (list[i] && list[i].isMandatory !== true) {
        list.splice(i, 1);
        removed = true;
        break;
      }
    }
    if (!removed) break;
    evaluation = evaluateBackpack(run, gameData);
  }
  return evaluation;
}

/** 事件選項策略：先套用路線偏好，其次優先選擇免檢定選項，最後取第一項 */
function pickEventChoice(route, eventObj) {
  const choices = Array.isArray(eventObj.choices) ? eventObj.choices.filter((c) => c && c.id) : [];
  if (choices.length === 0) return null;
  const prefs = route.eventPrefs || {};
  if (prefs[eventObj.id]) {
    const preferred = choices.find((c) => c.id === prefs[eventObj.id]);
    if (preferred) return preferred;
  }
  return choices.find((c) => c.requireCheck !== true) || choices[0];
}

/** 結算本回合事件：只處理「本回合實際呈現給玩家的那一份佇列」
 *（與 UI 一致：applyTurnPerformanceRoll 抽一次，之後只結算這份快照，不再重抽） */
function resolvePendingEvents(run, meta, route, queue) {
  const scratch = { roll: route.checkTotal, total: route.checkTotal };
  let count = 0;
  for (const eventObj of Array.isArray(queue) ? queue : []) {
    if (!eventObj || !eventObj.id) continue;
    if (eventObj.type === 'death_crisis') {
      const auto = checkDeathCrisisAutoSurvival(run, eventObj, meta, gameData);
      if (auto && auto.autoSurvived) {
        count += 1;
        continue;
      }
    }
    const choice = pickEventChoice(route, eventObj);
    if (!choice) continue;
    resolveEventChoice(run, meta, gameData, eventObj, choice, scratch);
    count += 1;
    if (!run.alive) break;
  }
  return count;
}

console.log(`\n=== Batch E 100 局全路線無頭平衡遙測開始 ===`);

for (let i = 0; i < TOTAL_RUNS; i++) {
  const meta = createDefaultMeta();
  meta.runCount = (i % 5) + 1;
  meta.knownHistoryEvents = ['history_subprime', 'history_ai_boom', 'history_mobile_internet', 'history_digital_art_renaissance'];
  if (i % 4 === 0) meta.arkAnomalyLogs = ['ark_log_01', 'ark_log_02', 'ark_log_03'];

  const originId = ORIGINS[i % ORIGINS.length];
  const challengeIds = CHALLENGES[i % CHALLENGES.length];
  const preferences = PREFERENCE_PRESETS[Math.floor(i / ROUTES.length) % PREFERENCE_PRESETS.length];
  const route = ROUTES[i % ROUTES.length];

  const run = createInitialRun(meta, gameData, { originId, challengeIds, preferences });
  populateMandatoryBlocks(run, gameData.activities, gameData);
  run.unlockedActivities.push('act_read_poetry', 'vanilla_act_cafe', 'vanilla_act_part_time', 'vanilla_act_rest');

  const stat = (routeStats[route.key] ||= {
    label: route.label,
    runs: 0,
    survived80: 0,
    endings: {},
    totalAge: 0,
    totalWorldly: 0,
    totalMood: 0,
    totalNetWorth: 0,
    totalTurns: 0,
    totalPlaced: 0,
    ipoRuns: 0,
    totalCharity: 0,
    totalMet: 0,
  });
  stat.runs += 1;

  let guard = 0;
  let ending = null;
  let placedTotal = 0;
  while (run.alive && run.age < 80 && guard < 140) {
    guard += 1;

    // 1. 新回合開始：解鎖願望清單、結算上一回合留下的地緣危機
    tryUnlockWishlist(run, meta, route);
    if (run.geopoliticalCrisis && run.geopoliticalCrisis.pendingModal) {
      const cr = resolveGeopoliticalCrisisChoice(run, meta, gameData, route.crisisChoice);
      if (cr && cr.ok) crisisResolvedCount += 1;
      else resolveGeopoliticalCrisisChoice(run, meta, gameData, 'hedge_defend');
    }

    // 2. 路線專屬系統操作（創業／上市／進出市場）
    if (typeof route.onTurn === 'function') {
      route.onTurn(run, meta, { turn: run.turn, guard });
    }

    // 3. 規劃並擺放本回合方塊
    planTurn(run, meta, route);
    const optionalPlaced = run.backpack.placedBlocks.filter((b) => b && b.isMandatory !== true).length;
    placedTotal += optionalPlaced;

    // 4. 真實回合結算管線
    const evaluation = trimToAffordable(run);
    const roll = applyTurnPerformanceRoll(run, meta, gameData, evaluation, {
      roll: route.checkTotal,
      total: route.checkTotal,
    });
    if (roll.multiplier > 1) greatPerformanceTurns += 1;

    // 5. 結算本回合事件（與 UI 相同：只結算這份快照佇列，不重新抽取）
    resolvePendingEvents(run, meta, route, roll.pendingEvents);

    // 6. 嚴格檢查 0 NaN
    for (const num of [run.age, run.money, run.health, run.energy, run.mood, run.worldlyScore]) {
      assert.ok(Number.isFinite(num), `第 ${i + 1} 局（${route.label}）第 ${guard} 回合出現非有限數值：${num}`);
    }
    if (run.company) {
      assert.ok(Number.isFinite(run.company.valuation), `第 ${i + 1} 局公司估值異常 NaN`);
    }

    const adv = advanceToNextTurn(run, meta, gameData);
    if (adv && adv.ended) {
      ending = adv.ending;
      break;
    }
  }

  // 檢核單局序列化存檔大小（上限 < 250 KB）
  const bytes = Buffer.byteLength(JSON.stringify(run), 'utf8');
  if (bytes > maxSaveBytes) maxSaveBytes = bytes;

  if (run.age >= 80) survived80Count += 1;
  totalOverloadTurns += toNum(run.vitalsStats && run.vitalsStats.overloadTurns);
  totalHospitalizations += toNum(run.vitalsStats && run.vitalsStats.hospitalizations);
  totalLowVitalTurns +=
    toNum(run.vitalsStats && run.vitalsStats.lowEnergyTurns) +
    toNum(run.vitalsStats && run.vitalsStats.lowMoodTurns) +
    toNum(run.vitalsStats && run.vitalsStats.lowHealthTurns);

  const endId = (ending && ending.endingId) || run.endingId || 'unknown';
  endingCounts[endId] = (endingCounts[endId] || 0) + 1;
  totalKarma += toNum(ending && ending.karmaEarned);
  for (const t of run.awakenedTraits || []) {
    traitCounts[t] = (traitCounts[t] || 0) + 1;
  }
  for (const wt of Object.keys(worldlyTraitCounts)) {
    if ((run.traits || []).includes(wt)) worldlyTraitCounts[wt] += 1;
  }

  // 「狀態必須變動」：確保成本與收益真的套用到三維／技能／資產
  const skillsSum = Object.values(run.skills || {}).reduce((a, b) => a + toNum(b), 0);
  totalWorldlyEnd += toNum(run.worldlyScore);
  totalSkillsEnd += skillsSum;
  maxNetWorth = Math.max(maxNetWorth, computeNetWorth(run, gameData));

  if (run.age >= 80) stat.survived80 += 1;
  stat.endings[endId] = (stat.endings[endId] || 0) + 1;
  stat.totalAge += toNum(run.age);
  stat.totalWorldly += toNum(run.worldlyScore);
  stat.totalMood += toNum(run.mood);
  stat.totalNetWorth += computeNetWorth(run, gameData);
  stat.totalTurns += guard;
  stat.totalPlaced += placedTotal;
  if (run.company && run.company.ipoCompleted) stat.ipoRuns += 1;
  stat.totalCharity += toNum(run.charityCount);
  stat.totalMet += Object.values(run.npcState || {}).filter((st) => st && st.met).length;
}

console.log(`  模擬局數：${TOTAL_RUNS} 局（0 崩潰、0 NaN）`);
console.log(`  活至 80 歲：${survived80Count}/${TOTAL_RUNS} 局`);
console.log(`  地緣危機觸發並結算：${crisisResolvedCount} 局`);
console.log(`  最大單局存檔體積：${(maxSaveBytes / 1024).toFixed(1)} KB（門檻 < 250 KB）`);
console.log(`  平均輪迴記憶點產出：${Math.round(totalKarma / TOTAL_RUNS)} 點／局`);
console.log(
  `  Batch F 三維壓力遙測：過勞稅累計 ${totalOverloadTurns} 回合、低值懲罰累計 ${totalLowVitalTurns} 回合、強制住院累計 ${totalHospitalizations} 次`
);
console.log(`  結局分佈（${Object.keys(endingCounts).length} 種）：`, endingCounts);
console.log(`  覺醒特質觸發分佈（${Object.keys(traitCounts).length} 種）：`, traitCounts);
console.log(`  世俗門檻特質解鎖率（/100 局）：`, worldlyTraitCounts);
console.log(`  發揮度加成回合（multiplier>1）：${greatPerformanceTurns} 回合`);

console.log(`\n  各路線終局遙測（平均年齡／世俗分／心態／總資產／回合數／每回合擺放數）：`);
for (const [key, s] of Object.entries(routeStats)) {
  console.log(
    `    ${key.padEnd(9)} ${s.label.padEnd(6)} n=${String(s.runs).padStart(3)} 活到80歲=${String(s.survived80).padStart(3)}` +
      ` age=${(s.totalAge / s.runs).toFixed(1)} ω=${Math.round(s.totalWorldly / s.runs)}` +
      ` mood=${Math.round(s.totalMood / s.runs)} nw=$${Math.round(s.totalNetWorth / s.runs).toLocaleString('en-US')}` +
      ` turns=${(s.totalTurns / s.runs).toFixed(0)} placed=${(s.totalPlaced / s.runs).toFixed(1)}` +
      ` ipo=${s.ipoRuns} 慈善=${(s.totalCharity / s.runs).toFixed(1)} 結識=${(s.totalMet / s.runs).toFixed(1)}` +
      ` 結局=${JSON.stringify(s.endings)}`
  );
}

assert.ok(maxSaveBytes < 250 * 1024, `單局存檔體積過大：${maxSaveBytes} bytes`);
assert.ok(
  Object.keys(endingCounts).length >= 4,
  `100 局模擬應觸發至少 4 種以上不同結局，實際 ${Object.keys(endingCounts).length} 種：${JSON.stringify(endingCounts)}`
);
assert.ok(Object.keys(traitCounts).length >= 3, '100 局模擬應觸發至少 3 種以上覺醒特質');
assert.ok(crisisResolvedCount >= 20, `100 局中應有足夠比例觸發地緣危機，實際 ${crisisResolvedCount}`);
assert.ok(
  totalWorldlyEnd > 0 && totalSkillsEnd > 0,
  '回合結算必須實際改變世俗分與技能（若 applyTurnPerformanceRoll 參數順序回歸，此斷言會失敗）'
);

console.log('\n=== Batch E 100 局平衡遙測全數達標 ===\n');
