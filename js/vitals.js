/**
 * vitals.js — Batch F 精力／心態／健康實戰重平衡、動態破百上限與養生生命科學
 * 純 ES6 模組，零 DOM 依賴。
 */

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const asArray = (v) => (Array.isArray(v) ? v : []);
const toNum = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

const DEFAULT_VITALS_CONFIG = {
  baseCaps: { health: 100, energy: 100, mood: 100 },
  hardCap: 240,
  turnEnergyRestore: { student: 30, prime: 22, elder: 18 },
  overloadTax: {
    minAge: 22,
    severeOccupancyThreshold: 0.82,
    moderateOccupancyThreshold: 0.65,
    minRecoveryCellsForRelief: 4,
    severePenalty: { energy: 10, mood: 8, health: 4 },
    moderatePenalty: { energy: 6, mood: 5, health: 2 },
  },
  highStressFriction: {
    minAge: 40,
    anchorMinAge: 35,
    moodPerPair: 4,
    healthPerPair: 3,
    maxPairsCounted: 6,
    breathingMoodBonus: 2,
    breathingMoodBonusCap: 6,
    anchorMoodBonus: 1,
    anchorEnergyBonus: 1,
    anchorBonusCap: 3,
  },
  moodPacing: {
    hedonicHighThreshold: 75,
    hedonicHighScale: 0.5,
    hedonicPeakThreshold: 90,
    hedonicPeakScale: 0.25,
    eventMoodGainScale: 0.55,
    adultStressMinAge: 22,
    adultStressDrainPrime: 3,
    adultStressDrainLate: 2,
  },
  activityPreferences: {
    loveMoodBonus: 2,
    loveSkillXpMult: 1.1,
    dislikeMoodPenalty: 6,
    dislikeMandatoryUnoutsourceableMult: 0.5,
    dislikePositiveMoodMult: 0.5,
  },
  thresholds: {
    energyLow: 25,
    moodLow: 25,
    healthWarn: 35,
    healthHospitalize: 15,
  },
  penalties: {
    energyLowSkillXpMult: 0.7,
    energyLowCheckPenalty: -2,
    moodLowAffectionMult: 0.6,
    moodLowCashflowMult: 0.75,
    healthWarnCrisisDiffDelta: 2,
    healthWarnEarlyAgingLocks: 3,
  },
  hospitalization: {
    minFee: 3000,
    maxFee: 500000,
    moneyRatio: 0.06,
    lockPenalty: 4,
    medJetLockPenalty: 2,
    stabilizeHealthTo: 38,
  },
  ageHealthDecay: [
    { minAge: 70, drain: 6 },
    { minAge: 60, drain: 4 },
    { minAge: 45, drain: 2 },
  ],
  freeRegenCaps: { energy: 8, mood: 6, health: 4 },
  healthCrisisEventIds: [
    'death_heart',
    'death_overwork_collapse',
    'death_global_pandemic_surge',
    'death_illness',
    'death_cardiovascular_emergency',
  ],
};

export function getVitalsConfig(gameData) {
  const raw = isObj(gameData?.vitalsBalance) ? gameData.vitalsBalance : {};
  return {
    baseCaps: { ...DEFAULT_VITALS_CONFIG.baseCaps, ...(isObj(raw.baseCaps) ? raw.baseCaps : {}) },
    hardCap: toNum(raw.hardCap) || DEFAULT_VITALS_CONFIG.hardCap,
    turnEnergyRestore: {
      ...DEFAULT_VITALS_CONFIG.turnEnergyRestore,
      ...(isObj(raw.turnEnergyRestore) ? raw.turnEnergyRestore : {}),
    },
    overloadTax: {
      ...DEFAULT_VITALS_CONFIG.overloadTax,
      ...(isObj(raw.overloadTax) ? raw.overloadTax : {}),
      severePenalty: {
        ...DEFAULT_VITALS_CONFIG.overloadTax.severePenalty,
        ...(isObj(raw.overloadTax?.severePenalty) ? raw.overloadTax.severePenalty : {}),
      },
      moderatePenalty: {
        ...DEFAULT_VITALS_CONFIG.overloadTax.moderatePenalty,
        ...(isObj(raw.overloadTax?.moderatePenalty) ? raw.overloadTax.moderatePenalty : {}),
      },
    },
    thresholds: { ...DEFAULT_VITALS_CONFIG.thresholds, ...(isObj(raw.thresholds) ? raw.thresholds : {}) },
    highStressFriction: {
      ...DEFAULT_VITALS_CONFIG.highStressFriction,
      ...(isObj(raw.highStressFriction) ? raw.highStressFriction : {}),
    },
    moodPacing: {
      ...DEFAULT_VITALS_CONFIG.moodPacing,
      ...(isObj(raw.moodPacing) ? raw.moodPacing : {}),
    },
    activityPreferences: {
      ...DEFAULT_VITALS_CONFIG.activityPreferences,
      ...(isObj(raw.activityPreferences) ? raw.activityPreferences : {}),
    },
    penalties: { ...DEFAULT_VITALS_CONFIG.penalties, ...(isObj(raw.penalties) ? raw.penalties : {}) },
    hospitalization: {
      ...DEFAULT_VITALS_CONFIG.hospitalization,
      ...(isObj(raw.hospitalization) ? raw.hospitalization : {}),
    },
    ageHealthDecay:
      Array.isArray(raw.ageHealthDecay) && raw.ageHealthDecay.length > 0
        ? raw.ageHealthDecay
        : DEFAULT_VITALS_CONFIG.ageHealthDecay,
    freeRegenCaps: {
      ...DEFAULT_VITALS_CONFIG.freeRegenCaps,
      ...(isObj(raw.freeRegenCaps) ? raw.freeRegenCaps : {}),
    },
    healthCrisisEventIds:
      Array.isArray(raw.healthCrisisEventIds) && raw.healthCrisisEventIds.length > 0
        ? raw.healthCrisisEventIds
        : DEFAULT_VITALS_CONFIG.healthCrisisEventIds,
  };
}

export function ensureVitalsStats(run) {
  if (!isObj(run)) return null;
  if (!isObj(run.vitalsStats)) {
    run.vitalsStats = {
      overloadTurns: 0,
      lowEnergyTurns: 0,
      lowMoodTurns: 0,
      lowHealthTurns: 0,
      hospitalizations: 0,
      peakHealth: toNum(run.health) || 100,
      peakEnergy: toNum(run.energy) || 100,
      peakMood: toNum(run.mood) || 80,
      lastOverloadLabel: '',
    };
  }
  return run.vitalsStats;
}

/* ------------------------------------------------------------------ */
/* Batch H 共用：已啟用 NPC 借用詞條聚合（純函式，避免跨模組循環依賴）      */
/* ------------------------------------------------------------------ */

function resolveActiveBorrowTraitForNpc(npc, st) {
  if (!isObj(npc)) return null;
  const aff = toNum(st?.affection);
  if (Array.isArray(npc.borrowTraits) && npc.borrowTraits.length > 0) {
    const unlocked = npc.borrowTraits
      .filter((t) => isObj(t) && aff >= toNum(t.minAffection))
      .sort((a, b) => toNum(b.level || b.minAffection) - toNum(a.level || a.minAffection));
    return unlocked[0] || null;
  }
  return isObj(npc.borrowTrait) ? npc.borrowTrait : null;
}

export function getActiveBorrowedTraitEffects(run, gameData) {
  const out = {
    studyExpMultiplier: 1,
    artExpMultiplier: 1,
    socialExpMultiplier: 1,
    workExpMultiplier: 1,
    investExpMultiplier: 1,
    workIncomeMultiplier: 1,
    worldlyScoreMultiplier: 1,
    npcAffectionMult: 1,
    scratchcardBonus: 0,
    turnHealthRegen: 0,
    turnMoodRegen: 0,
    turnEnergyRegen: 0,
    charismaBonus: 0,
    intelligenceBonus: 0,
    healthCapBonus: 0,
    energyCapBonus: 0,
    moodCapBonus: 0,
    deathCrisisDiffReduction: 0,
    luxuryDiscount: 0,
    investReturnBonus: 0,
    worldProjectSpeedBonus: 0,
    geoCrisisDamageMult: 1,
    lowMoodShield: false,
    arkScientistInsight: false,
    // 統一收口既有特例欄位（原寫死於 backpack.js / wealth.js / 未接線 materialShift）
    energyCostMult: 1,
    cioBonusMult: 1,
    materialShiftBonus: 0,
    // 毛孩寵物系統
    petBuffMult: 1,
    petInteractBonus: 0,
    petUpkeepDiscount: 0,
    petNeedDecayMult: 1,
    petLongevityBonus: 0,
    // 戀愛、婚姻與子女系統
    romanceAffectionMult: 1,
    weddingCostDiscount: 0,
    secretExposureMult: 1,
    childGrowthBonus: 0,
    familyHarmonyBonus: 0,
    // 秘境探險與傳世遺物系統
    expeditionRiskReduction: 0,
    expeditionCostDiscount: 0,
    expeditionLootMult: 1,
    expeditionVitalSave: 0,
    // 金融市場與個人創業系統
    marketFeeDiscount: 0,
    companyGrowthBonus: 0,
    ipoValuationBonus: 0,
    ventureCostDiscount: 0,
    marketAlertBonusTurns: 0,
  };
  const borrowedIds = asArray(run?.borrowedNpcIds);
  if (borrowedIds.length === 0) return out;
  const npcs = asArray(gameData?.npcs);
  if (npcs.length === 0) return out;
  const byId = new Map(npcs.filter((n) => n && n.id).map((n) => [n.id, n]));

  for (const npcId of borrowedIds) {
    const npc = byId.get(npcId);
    const st = run?.npcState ? run.npcState[npcId] : null;
    const bt = resolveActiveBorrowTraitForNpc(npc, st);
    const eff = isObj(bt?.effects) ? bt.effects : null;
    if (!eff) continue;
    if (eff.studyExpMultiplier) out.studyExpMultiplier *= toNum(eff.studyExpMultiplier);
    if (eff.artExpMultiplier) out.artExpMultiplier *= toNum(eff.artExpMultiplier);
    if (eff.socialExpMultiplier) out.socialExpMultiplier *= toNum(eff.socialExpMultiplier);
    if (eff.workExpMultiplier) out.workExpMultiplier *= toNum(eff.workExpMultiplier);
    if (eff.investExpMultiplier) out.investExpMultiplier *= toNum(eff.investExpMultiplier);
    if (eff.workIncomeMultiplier) out.workIncomeMultiplier *= toNum(eff.workIncomeMultiplier);
    if (eff.worldlyScoreMultiplier) out.worldlyScoreMultiplier *= toNum(eff.worldlyScoreMultiplier);
    if (eff.npcAffectionMult) out.npcAffectionMult *= toNum(eff.npcAffectionMult);
    if (eff.scratchcardBonus) out.scratchcardBonus += toNum(eff.scratchcardBonus);
    if (eff.turnHealthRegen) out.turnHealthRegen += toNum(eff.turnHealthRegen);
    if (eff.turnMoodRegen) out.turnMoodRegen += toNum(eff.turnMoodRegen);
    if (eff.turnEnergyRegen) out.turnEnergyRegen += toNum(eff.turnEnergyRegen);
    if (eff.charismaBonus) out.charismaBonus += toNum(eff.charismaBonus);
    if (eff.intelligenceBonus) out.intelligenceBonus += toNum(eff.intelligenceBonus);
    if (eff.healthCapBonus) out.healthCapBonus += toNum(eff.healthCapBonus);
    if (eff.energyCapBonus) out.energyCapBonus += toNum(eff.energyCapBonus);
    if (eff.moodCapBonus) out.moodCapBonus += toNum(eff.moodCapBonus);
    if (eff.deathCrisisDiffReduction) out.deathCrisisDiffReduction += toNum(eff.deathCrisisDiffReduction);
    if (eff.luxuryDiscount) out.luxuryDiscount += toNum(eff.luxuryDiscount);
    if (eff.investReturnBonus) out.investReturnBonus += toNum(eff.investReturnBonus);
    if (eff.worldProjectSpeedBonus) out.worldProjectSpeedBonus += toNum(eff.worldProjectSpeedBonus);
    if (toNum(eff.geoCrisisDamageMult) > 0 && toNum(eff.geoCrisisDamageMult) < out.geoCrisisDamageMult) {
      out.geoCrisisDamageMult = toNum(eff.geoCrisisDamageMult);
    }
    if (eff.lowMoodShield) out.lowMoodShield = true;
    if (eff.arkScientistInsight) out.arkScientistInsight = true;
    if (toNum(eff.energyCostMult) > 0 && toNum(eff.energyCostMult) < 1) {
      out.energyCostMult *= toNum(eff.energyCostMult);
    }
    if (toNum(eff.cioBonusMult) > 1) {
      out.cioBonusMult *= toNum(eff.cioBonusMult);
    }
    if (eff.materialShift) {
      // 物質→精神昇華：藝術/世俗產出 +8% 與每回合額外回心態 +1
      out.materialShiftBonus += 0.08;
      out.turnMoodRegen += 1;
    }
    // 寵物
    if (eff.petBuffMult) out.petBuffMult *= toNum(eff.petBuffMult);
    if (eff.petInteractBonus) out.petInteractBonus += toNum(eff.petInteractBonus);
    if (eff.petUpkeepDiscount) out.petUpkeepDiscount += toNum(eff.petUpkeepDiscount);
    if (toNum(eff.petNeedDecayMult) > 0 && toNum(eff.petNeedDecayMult) < 1) {
      out.petNeedDecayMult *= toNum(eff.petNeedDecayMult);
    }
    if (eff.petLongevityBonus) out.petLongevityBonus += toNum(eff.petLongevityBonus);
    // 戀愛與家庭
    if (eff.romanceAffectionMult) out.romanceAffectionMult *= toNum(eff.romanceAffectionMult);
    if (eff.weddingCostDiscount) out.weddingCostDiscount += toNum(eff.weddingCostDiscount);
    if (toNum(eff.secretExposureMult) > 0 && toNum(eff.secretExposureMult) < 1) {
      out.secretExposureMult *= toNum(eff.secretExposureMult);
    }
    if (eff.childGrowthBonus) out.childGrowthBonus += toNum(eff.childGrowthBonus);
    if (eff.familyHarmonyBonus) out.familyHarmonyBonus += toNum(eff.familyHarmonyBonus);
    // 探險與遺物
    if (eff.expeditionRiskReduction) out.expeditionRiskReduction += toNum(eff.expeditionRiskReduction);
    if (eff.expeditionCostDiscount) out.expeditionCostDiscount += toNum(eff.expeditionCostDiscount);
    if (eff.expeditionLootMult) out.expeditionLootMult *= toNum(eff.expeditionLootMult);
    if (eff.expeditionVitalSave) out.expeditionVitalSave += toNum(eff.expeditionVitalSave);
    // 金融市場與創業
    if (eff.marketFeeDiscount) out.marketFeeDiscount += toNum(eff.marketFeeDiscount);
    if (eff.companyGrowthBonus) out.companyGrowthBonus += toNum(eff.companyGrowthBonus);
    if (eff.ipoValuationBonus) out.ipoValuationBonus += toNum(eff.ipoValuationBonus);
    if (eff.ventureCostDiscount) out.ventureCostDiscount += toNum(eff.ventureCostDiscount);
    if (eff.marketAlertBonusTurns) out.marketAlertBonusTurns += toNum(eff.marketAlertBonusTurns);
  }
  out.luxuryDiscount = clamp(out.luxuryDiscount, 0, 0.3);
  out.investReturnBonus = clamp(out.investReturnBonus, 0, 0.6);
  out.worldProjectSpeedBonus = clamp(out.worldProjectSpeedBonus, 0, 1.0);
  out.energyCostMult = clamp(out.energyCostMult, 0.65, 1);
  out.cioBonusMult = clamp(out.cioBonusMult, 1, 1.6);
  out.materialShiftBonus = clamp(out.materialShiftBonus, 0, 0.32);
  out.petUpkeepDiscount = clamp(out.petUpkeepDiscount, 0, 0.65);
  out.petNeedDecayMult = clamp(out.petNeedDecayMult, 0.3, 1);
  out.petLongevityBonus = clamp(out.petLongevityBonus, 0, 8);
  out.weddingCostDiscount = clamp(out.weddingCostDiscount, 0, 0.55);
  out.secretExposureMult = clamp(out.secretExposureMult, 0.3, 1);
  out.childGrowthBonus = clamp(out.childGrowthBonus, 0, 0.75);
  out.expeditionRiskReduction = clamp(out.expeditionRiskReduction, 0, 0.5);
  out.expeditionCostDiscount = clamp(out.expeditionCostDiscount, 0, 0.5);
  out.expeditionVitalSave = clamp(out.expeditionVitalSave, 0, 0.6);
  out.marketFeeDiscount = clamp(out.marketFeeDiscount, 0, 0.7);
  out.companyGrowthBonus = clamp(out.companyGrowthBonus, 0, 0.75);
  out.ipoValuationBonus = clamp(out.ipoValuationBonus, 0, 0.5);
  out.ventureCostDiscount = clamp(out.ventureCostDiscount, 0, 0.5);
  out.marketAlertBonusTurns = clamp(out.marketAlertBonusTurns, 0, 4);
  return out;
}

/* ------------------------------------------------------------------ */
/* 通用詞條槽位制（常駐天賦 + 6~8 格核心槽位）與倍率軟上限聚合            */
/* ------------------------------------------------------------------ */

export function isTraitPermanent(traitDef) {
  if (!isObj(traitDef)) return false;
  return Boolean(traitDef.isStarter || traitDef.isGoldenReward || traitDef.id === 'trait_frame_bound');
}

export function getMaxEquippedTraitSlots(meta = null) {
  const runCount = Math.max(1, toNum(meta?.runCount) || 1);
  return 6 + Math.min(2, runCount - 1); // 1周目 6 格、2周目 7 格、3周目+ 8 格
}

export function softCapMultiplier(raw, knee = 2.2, overflowRate = 0.35, hardMax = 3.2) {
  const v = toNum(raw);
  if (!Number.isFinite(v) || v <= 0) return 1;
  if (v <= knee) return Math.round(v * 1000) / 1000;
  const capped = knee + (v - knee) * overflowRate;
  return Math.round(Math.min(hardMax, capped) * 1000) / 1000;
}

export function getActiveTraitIds(run, gameData, meta = null) {
  const owned = asArray(run?.traits);
  if (owned.length === 0) return { activeIds: [], permanentIds: [], equippedIds: [], maxSlots: getMaxEquippedTraitSlots(meta) };
  const catalog = asArray(gameData?.traits);
  const byId = new Map(catalog.filter((t) => t && t.id).map((t) => [t.id, t]));
  const maxSlots = getMaxEquippedTraitSlots(meta);
  const permanentIds = [];
  const slottableOwned = [];
  for (const id of owned) {
    const def = byId.get(id);
    if (!def || isTraitPermanent(def)) permanentIds.push(id);
    else slottableOwned.push(id);
  }
  let equippedIds;
  if (Array.isArray(run?.equippedTraitIds)) {
    const ownedSet = new Set(slottableOwned);
    equippedIds = run.equippedTraitIds.filter((id) => ownedSet.has(id)).slice(0, maxSlots);
  } else {
    // 舊存檔無縫回填前 maxSlots 個成長詞條
    equippedIds = slottableOwned.slice(0, maxSlots);
  }
  return {
    activeIds: [...new Set([...permanentIds, ...equippedIds])],
    permanentIds,
    equippedIds,
    slottableOwned,
    maxSlots,
  };
}

const CORE_TRAIT_MULT_KEYS = [
  'studyExpMultiplier',
  'artExpMultiplier',
  'socialExpMultiplier',
  'workExpMultiplier',
  'investExpMultiplier',
  'workIncomeMultiplier',
  'worldlyScoreMultiplier',
  'artMoodMultiplier',
  'petBuffMult',
  'romanceAffectionMult',
  'expeditionLootMult',
];

const CORE_TRAIT_SUM_KEYS = [
  'maxHealth',
  'scratchcardBonus',
  'turnHealthRegen',
  'turnMoodRegen',
  'turnEnergyRegen',
  'petUpkeepDiscount',
  'childGrowthBonus',
  'expeditionRiskReduction',
  'expeditionCostDiscount',
  'marketFeeDiscount',
  'investReturnBonus',
  'companyGrowthBonus',
];

export function getActiveTraitEffects(run, gameData, meta = null) {
  const out = {
    studyExpMultiplier: 1,
    artExpMultiplier: 1,
    socialExpMultiplier: 1,
    workExpMultiplier: 1,
    investExpMultiplier: 1,
    workIncomeMultiplier: 1,
    worldlyScoreMultiplier: 1,
    artMoodMultiplier: 1,
    petBuffMult: 1,
    romanceAffectionMult: 1,
    expeditionLootMult: 1,
    maxHealth: 0,
    scratchcardBonus: 0,
    turnHealthRegen: 0,
    turnMoodRegen: 0,
    turnEnergyRegen: 0,
    petUpkeepDiscount: 0,
    childGrowthBonus: 0,
    expeditionRiskReduction: 0,
    expeditionCostDiscount: 0,
    marketFeeDiscount: 0,
    investReturnBonus: 0,
    companyGrowthBonus: 0,
    oracleHistory: false,
    randomEventInsight: false,
    viennaAffectionCap: null,
  };
  const catalog = asArray(gameData?.traits);
  if (catalog.length === 0) return out;
  const byId = new Map(catalog.filter((t) => t && t.id).map((t) => [t.id, t]));
  const { activeIds } = getActiveTraitIds(run, gameData, meta);
  for (const id of activeIds) {
    const def = byId.get(id);
    if (!def || !isObj(def.effects)) continue;
    for (const [k, v] of Object.entries(def.effects)) {
      if (CORE_TRAIT_MULT_KEYS.includes(k)) {
        out[k] *= toNum(v) || 1;
      } else if (CORE_TRAIT_SUM_KEYS.includes(k)) {
        out[k] += toNum(v);
      } else if (k === 'oracleHistory' || k === 'randomEventInsight') {
        if (v) out[k] = true;
      } else if (k === 'viennaAffectionCap') {
        out.viennaAffectionCap = toNum(v) || 70;
      } else {
        out[k] = v;
      }
    }
  }
  // 套用軟上限避免二、三周目連乘失控摧毀 Batch F 三維與經濟曲線
  for (const k of CORE_TRAIT_MULT_KEYS) {
    out[k] = softCapMultiplier(out[k]);
  }
  out.scratchcardBonus = Math.min(24, out.scratchcardBonus);
  out.turnHealthRegen = Math.min(14, out.turnHealthRegen);
  out.turnMoodRegen = Math.min(16, out.turnMoodRegen);
  out.turnEnergyRegen = Math.min(14, out.turnEnergyRegen);
  return out;
}

/**
 * 彙總「通用啟用詞條 + NPC 借用詞條」的四大新系統實戰加成，供 pets / family / expedition / venture / ui 共用。
 */
export function getCombinedSystemTraitBonuses(run, gameData, meta = null) {
  const tr = getActiveTraitEffects(run, gameData, meta);
  const br = getActiveBorrowedTraitEffects(run, gameData);
  return {
    traitEffects: tr,
    borrowedEffects: br,
    // 寵物
    petBuffMult: Math.min(2.2, tr.petBuffMult * br.petBuffMult),
    petInteractBonus: br.petInteractBonus,
    petUpkeepDiscount: clamp(tr.petUpkeepDiscount + br.petUpkeepDiscount, 0, 0.75),
    petNeedDecayMult: br.petNeedDecayMult,
    petLongevityBonus: br.petLongevityBonus,
    // 戀愛與家庭
    romanceAffectionMult: Math.min(2.0, tr.romanceAffectionMult * br.romanceAffectionMult),
    weddingCostDiscount: clamp(br.weddingCostDiscount, 0, 0.55),
    secretExposureMult: br.secretExposureMult,
    childGrowthBonus: clamp(tr.childGrowthBonus + br.childGrowthBonus, 0, 0.85),
    familyHarmonyBonus: br.familyHarmonyBonus,
    // 秘境探險與遺物
    expeditionRiskReduction: clamp(tr.expeditionRiskReduction + br.expeditionRiskReduction, 0, 0.55),
    expeditionCostDiscount: clamp(tr.expeditionCostDiscount + br.expeditionCostDiscount, 0, 0.55),
    expeditionLootMult: Math.min(2.2, tr.expeditionLootMult * br.expeditionLootMult),
    expeditionVitalSave: clamp(br.expeditionVitalSave, 0, 0.65),
    // 金融市場與創業
    marketFeeDiscount: clamp(tr.marketFeeDiscount + br.marketFeeDiscount, 0, 0.75),
    investReturnBonus: clamp(tr.investReturnBonus + br.investReturnBonus, 0, 0.75),
    companyGrowthBonus: clamp(tr.companyGrowthBonus + br.companyGrowthBonus, 0, 0.85),
    ipoValuationBonus: clamp(br.ipoValuationBonus, 0, 0.5),
    ventureCostDiscount: clamp(br.ventureCostDiscount, 0, 0.5),
    marketAlertBonusTurns: clamp((tr.oracleHistory ? 1 : 0) + br.marketAlertBonusTurns, 0, 5),
  };
}

/* ------------------------------------------------------------------ */
/* 奢華藏品與養生生命科學上限／被動回復聚合                              */
/* ------------------------------------------------------------------ */

export function getLuxuryVitalsBonuses(run, gameData) {
  const out = {
    capBonus: { health: 0, energy: 0, mood: 0 },
    passiveRegen: { health: 0, energy: 0, mood: 0 },
    ageDecayReduction: 0,
    healthCrisisDiffReduction: 0,
    longevityAgingShield: false,
    wellnessOwnedCount: 0,
  };
  const ownedIds = asArray(run?.wealth?.luxuryIds);
  if (ownedIds.length === 0) return out;

  const catalog = asArray(gameData?.wealth?.luxuries);
  const byId = new Map(catalog.filter((x) => x && x.id).map((x) => [x.id, x]));

  for (const id of ownedIds) {
    const lx = byId.get(id);
    if (!lx) continue;
    if (lx.category === '養生與生命科學' || String(lx.id).startsWith('lux_wellness_')) {
      out.wellnessOwnedCount += 1;
    }
    if (isObj(lx.capBonus)) {
      out.capBonus.health += toNum(lx.capBonus.health);
      out.capBonus.energy += toNum(lx.capBonus.energy);
      out.capBonus.mood += toNum(lx.capBonus.mood);
    }
    if (isObj(lx.passiveRegen)) {
      out.passiveRegen.health += toNum(lx.passiveRegen.health);
      out.passiveRegen.energy += toNum(lx.passiveRegen.energy);
      out.passiveRegen.mood += toNum(lx.passiveRegen.mood);
    } else if (toNum(lx.passiveMood) > 0) {
      out.passiveRegen.mood += toNum(lx.passiveMood);
    }
    if (toNum(lx.ageDecayReduction) > 0) {
      out.ageDecayReduction += toNum(lx.ageDecayReduction);
    }
    if (toNum(lx.healthCrisisDiffReduction) > 0) {
      out.healthCrisisDiffReduction += toNum(lx.healthCrisisDiffReduction);
    }
    if (lx.longevityAgingShield) {
      out.longevityAgingShield = true;
    }
  }

  out.ageDecayReduction = clamp(out.ageDecayReduction, 0, 0.75);
  return out;
}

/* ------------------------------------------------------------------ */
/* 需求五：高齡突發病變（中央病變灰格）風險修正                          */
/* ------------------------------------------------------------------ */

/**
 * 60 歲後每回合突發疾病的機率修正係數（越小越不容易病變）。
 * 來源：養生與生命科學奢華品、崑崙長生玉髓、私人御醫團隊。
 *
 * @returns {{ multiplier: number, breakdown: { label: string, factor: number }[] }}
 */
export function getLesionRiskMultiplier(run, gameData) {
  const breakdown = [];
  let multiplier = 1;

  const lux = getLuxuryVitalsBonuses(run, gameData);
  if (lux.wellnessOwnedCount > 0) {
    const factor = Math.max(0.35, Math.pow(0.85, lux.wellnessOwnedCount));
    multiplier *= factor;
    breakdown.push({ label: `養生與生命科學設施 ×${factor.toFixed(2)}`, factor });
  }

  const eqRelics = asArray(run?.expedition?.equippedRelics);
  if (eqRelics.includes('relic_kunlun_jade')) {
    multiplier *= 0.6;
    breakdown.push({ label: '崑崙長生玉髓 ×0.60', factor: 0.6 });
  }

  const staffIds = asArray(run?.wealth?.staffIds);
  if (staffIds.includes('staff_doctor')) {
    multiplier *= 0.7;
    breakdown.push({ label: '私人御醫團隊 ×0.70', factor: 0.7 });
  }

  return { multiplier: clamp(multiplier, 0.35, 1), breakdown };
}

/* ------------------------------------------------------------------ */
/* 動態三維破百上限 getStatCaps(run, gameData, traitEffects)             */
/* ------------------------------------------------------------------ */

export function getStatCaps(run, gameData, traitEffects = null) {
  const cfg = getVitalsConfig(gameData);
  const hardCap = cfg.hardCap;

  const baseH = toNum(cfg.baseCaps.health) || 100;
  const baseE = toNum(cfg.baseCaps.energy) || 100;
  const baseM = toNum(cfg.baseCaps.mood) || 100;

  if (!isObj(run)) {
    return {
      health: baseH,
      energy: baseE,
      mood: baseM,
      hardCap,
      breakdown: { health: [], energy: [], mood: [] },
    };
  }

  const breakdown = { health: [], energy: [], mood: [] };

  // 1. 特質上限加成（含既有 trait_iron_body 與 Batch E 覺醒特質）
  const effTraits = isObj(traitEffects) ? traitEffects : getActiveTraitEffects(run, gameData);
  let traitHealth = toNum(effTraits?.maxHealth);
  if (traitHealth <= 0 && (asArray(run.traits).includes('trait_iron_body'))) {
    traitHealth = 15;
  }
  if (traitHealth > 0) breakdown.health.push({ label: '詞條健康上限加成', value: traitHealth });

  // 2. 家族辦公室幕僚與健康長
  const staffIds = asArray(run.wealth?.staffIds);
  const doctorBonus = staffIds.includes('staff_doctor') ? 30 : 0;
  if (doctorBonus > 0) breakdown.health.push({ label: '私人御醫團隊', value: doctorBonus });

  const choBonus = run.wealth?.partnerSeats?.cho ? 10 : 0;
  if (choBonus > 0) breakdown.health.push({ label: '健康長合夥人', value: choBonus });

  // 3. 毛孩健康上限（保留既有寵物加成）
  let petHealth = toNum(run._petMaxHealthBonus);
  if (petHealth <= 0 && Array.isArray(run.pets?.owned) && Array.isArray(gameData?.pets?.breeds)) {
    const breedMap = new Map(gameData.pets.breeds.filter((b) => b && b.id).map((b) => [b.id, b]));
    for (const pet of run.pets.owned) {
      if (!pet || !pet.alive) continue;
      const b = breedMap.get(pet.breedId);
      petHealth += toNum(b?.turnBuff?.maxHealth);
    }
  }
  if (petHealth > 0) breakdown.health.push({ label: '毛孩陪伴', value: petHealth });

  // 4. 奢華藏品與養生生命科學
  const lux = getLuxuryVitalsBonuses(run, gameData);
  if (lux.capBonus.health > 0) breakdown.health.push({ label: '奢華與養生設施', value: lux.capBonus.health });
  if (lux.capBonus.energy > 0) breakdown.energy.push({ label: '奢華與養生設施', value: lux.capBonus.energy });
  if (lux.capBonus.mood > 0) breakdown.mood.push({ label: '奢華與養生設施', value: lux.capBonus.mood });

  // 5. 預留給 Batch G 傳世遺物／Batch H 殿堂名流詞條的擴充掛點
  const extraH = toNum(run._extraCapBonus?.health);
  const eqRelics = asArray(run.expedition?.equippedRelics);
  const scarabBonus = eqRelics.includes('relic_pharaoh_scarab') ? 30 : 0;
  const extraE = Math.max(toNum(run._extraCapBonus?.energy), scarabBonus);
  const extraM = toNum(run._extraCapBonus?.mood);
  const borrowFx = getActiveBorrowedTraitEffects(run, gameData);
  const borrowH = toNum(borrowFx.healthCapBonus);
  const borrowE = toNum(borrowFx.energyCapBonus);
  const borrowM = toNum(borrowFx.moodCapBonus);
  if (extraH > 0) breakdown.health.push({ label: '傳世遺物加成', value: extraH });
  if (extraE > 0) breakdown.energy.push({ label: scarabBonus > 0 ? '法老太陽神聖甲蟲' : '傳世遺物加成', value: extraE });
  if (extraM > 0) breakdown.mood.push({ label: '傳世遺物加成', value: extraM });
  if (borrowH > 0) breakdown.health.push({ label: '殿堂名流詞條', value: borrowH });
  if (borrowE > 0) breakdown.energy.push({ label: '殿堂名流詞條', value: borrowE });
  if (borrowM > 0) breakdown.mood.push({ label: '殿堂名流詞條', value: borrowM });

  const health = clamp(baseH + traitHealth + doctorBonus + choBonus + petHealth + lux.capBonus.health + extraH + borrowH, 100, hardCap);
  const energy = clamp(baseE + lux.capBonus.energy + extraE + borrowE, 100, hardCap);
  const mood = clamp(baseM + lux.capBonus.mood + extraM + borrowM, 100, hardCap);

  return { health, energy, mood, hardCap, breakdown };
}

/* ------------------------------------------------------------------ */
/* 成年高密度排程過勞稅                                                  */
/* ------------------------------------------------------------------ */

const RECOVERY_CATEGORIES = new Set(['leisure', 'rest', 'health', 'family', 'pet']);

function isRecoveryBlock(block, actMap) {
  if (!block) return false;
  if (block.isChildBlock) return true;
  if (block.activityId === 'mandatory_sleep' || block.activityId === 'mandatory_health_care') return true;
  const eff = isObj(block.effects) ? block.effects : {};
  const costs = isObj(block.costs) ? block.costs : {};
  if (toNum(eff.parentsAccompany) > 0 || toNum(eff.petCarePoints) > 0) return true;
  if (block.isNpcBlock) return true;

  const act = block.activityId ? actMap.get(block.activityId) : null;
  const cat = String(act?.category || '').toLowerCase();
  if (RECOVERY_CATEGORIES.has(cat)) return true;

  // 明確以恢復精力、健康或高心態為主的活動視為休養格
  if (toNum(eff.energy) > 0 && toNum(costs.energy) === 0) return true;
  if (toNum(eff.health) >= 4 && toNum(costs.energy) <= 8) return true;
  if (toNum(eff.mood) >= 6 && toNum(costs.energy) <= 8) return true;
  return false;
}

function countShapeCells(shape) {
  if (!Array.isArray(shape)) return 1;
  let count = 0;
  for (const row of shape) {
    if (!Array.isArray(row)) continue;
    for (const cell of row) {
      if (cell) count += 1;
    }
  }
  return Math.max(1, count);
}

export function evaluateBackpackOverloadTax(run, evaluation, gameData) {
  const cfg = getVitalsConfig(gameData);
  const ot = cfg.overloadTax;
  const zero = {
    triggered: false,
    tier: 'none',
    occupancyPct: 0,
    grindOccupancyPct: 0,
    grindCells: 0,
    recoveryCells: 0,
    usableCells: 0,
    energyLoss: 0,
    moodLoss: 0,
    healthLoss: 0,
    label: '',
  };
  if (!isObj(run) || toNum(run.age) < toNum(ot.minAge)) return zero;
  // 需求三：漫遊敘事模式關閉過勞稅懲罰
  if (run.narrativeMode || run.originConfig?.narrativeMode) return zero;

  const bp = isObj(run.backpack) ? run.backpack : {};
  const totalCells = Math.max(1, (toNum(bp.rows) || 7) * (toNum(bp.cols) || 7));
  const lockedCount = asArray(bp.lockedCells).length;
  const usableCells = Math.max(4, totalCells - lockedCount);

  const actMap = new Map(asArray(gameData?.activities).filter((a) => a && a.id).map((a) => [a.id, a]));
  const placedBlocks = asArray(bp.placedBlocks);
  const summaryByInstance = new Map(
    asArray(evaluation?.perBlockSummary)
      .filter((b) => b && b.instanceId)
      .map((b) => [b.instanceId, b])
  );

  let occupiedCells = 0;
  let grindCells = 0;
  let recoveryCells = 0;

  for (const pb of placedBlocks) {
    if (!pb) continue;
    const cells = countShapeCells(pb.shape);
    occupiedCells += cells;
    const sumBlock = summaryByInstance.get(pb.instanceId) || pb;
    if (isRecoveryBlock(sumBlock, actMap)) {
      recoveryCells += cells;
    } else {
      grindCells += cells;
    }
  }

  const totalRatio = occupiedCells / usableCells;
  const grindRatio = grindCells / usableCells;
  const occupancyPct = Math.round(totalRatio * 100);
  const grindOccupancyPct = Math.round(grindRatio * 100);

  if (grindRatio >= toNum(ot.severeOccupancyThreshold) || (totalRatio >= toNum(ot.severeOccupancyThreshold) && recoveryCells === 0 && grindCells >= 12)) {
    return {
      triggered: true,
      tier: 'severe',
      occupancyPct,
      grindOccupancyPct,
      grindCells,
      recoveryCells,
      usableCells,
      energyLoss: toNum(ot.severePenalty.energy) || 10,
      moodLoss: toNum(ot.severePenalty.mood) || 8,
      healthLoss: toNum(ot.severePenalty.health) || 4,
      label: `重度過勞稅（高強度佔格 ${grindOccupancyPct}%，精力 -${toNum(ot.severePenalty.energy) || 10}、心態 -${toNum(ot.severePenalty.mood) || 8}、健康 -${toNum(ot.severePenalty.health) || 4}）`,
    };
  }

  if (grindRatio >= toNum(ot.moderateOccupancyThreshold) && recoveryCells < toNum(ot.minRecoveryCellsForRelief)) {
    return {
      triggered: true,
      tier: 'moderate',
      occupancyPct,
      grindOccupancyPct,
      grindCells,
      recoveryCells,
      usableCells,
      energyLoss: toNum(ot.moderatePenalty.energy) || 6,
      moodLoss: toNum(ot.moderatePenalty.mood) || 5,
      healthLoss: toNum(ot.moderatePenalty.health) || 2,
      label: `中度過勞稅（高強度佔格 ${grindOccupancyPct}% 且缺乏休養，精力 -${toNum(ot.moderatePenalty.energy) || 6}、心態 -${toNum(ot.moderatePenalty.mood) || 5}、健康 -${toNum(ot.moderatePenalty.health) || 2}）`,
    };
  }

  return {
    ...zero,
    occupancyPct,
    grindOccupancyPct,
    grindCells,
    recoveryCells,
    usableCells,
  };
}

/* ------------------------------------------------------------------ */
/* 需求四 35/40 歲起：錨定紅利、高壓方塊正交摩擦與留白喘息                 */
/* ------------------------------------------------------------------ */

/** 只往右與往下檢查，避免同一組相鄰被重複計對 */
const FRICTION_NEIGHBOR_OFFSETS = [[0, 1], [1, 0]];

function expandBlockCellKeys(block) {
  const baseR = toNum(block?.r);
  const baseC = toNum(block?.c);
  const shape = Array.isArray(block?.shape) ? block.shape : null;
  if (!shape) return [`${baseR},${baseC}`];
  const keys = [];
  for (let ri = 0; ri < shape.length; ri++) {
    const row = shape[ri];
    if (!Array.isArray(row)) continue;
    for (let ci = 0; ci < row.length; ci++) {
      if (row[ci]) keys.push(`${baseR + ri},${baseC + ci}`);
    }
  }
  return keys.length > 0 ? keys : [`${baseR},${baseC}`];
}

/** 高壓方塊：需求四指定的資本治理／個人創業／高強度職場加班（含個人企業經營方塊） */
function isHighStressBlock(block, actMap) {
  if (!block || block.isMandatory === true) return false;
  if (block.isCompanyBlock === true) return true;
  const act = block.activityId ? actMap.get(block.activityId) : null;
  return act?.highStress === true;
}

/**
 * 需求四機關三：
 *   - 錨定紅利（35 歲起）：與上一回合同位置連續留守的方塊，提供穩定心態／精力紅利
 *   - 焦慮摩擦（40 歲起）：任兩塊 highStress 方塊正交相鄰，每對扣心態與健康
 *   - 留白喘息（40 歲起）：完全沒被其他高壓方塊貼邊的高壓方塊，回饋心態
 */
export function evaluateHighStressFriction(run, gameData) {
  const cfg = getVitalsConfig(gameData);
  const hf = isObj(cfg.highStressFriction) ? cfg.highStressFriction : {};
  const zero = {
    active: false,
    frictionActive: false,
    anchorActive: false,
    pairs: 0,
    countedPairs: 0,
    moodLoss: 0,
    healthLoss: 0,
    breathingBlocks: 0,
    breathingBonus: 0,
    anchoredCount: 0,
    anchorMoodBonus: 0,
    anchorEnergyBonus: 0,
    label: '',
    anchorLabel: '',
  };
  if (!isObj(run)) return zero;
  // 需求三：漫遊敘事模式不施加中年高壓摩擦
  if (run.narrativeMode || run.originConfig?.narrativeMode) return zero;

  const age = toNum(run.age);
  const frictionActive = age >= (toNum(hf.minAge) || 40);
  const anchorActive = age >= (toNum(hf.anchorMinAge) || 35);
  if (!frictionActive && !anchorActive) return zero;

  const bp = isObj(run.backpack) ? run.backpack : {};
  const blocks = asArray(bp.placedBlocks).filter((b) => b && b.isMandatory !== true);

  // ---- 錨定紅利：同一活動方塊連續兩回合擺在同一座標 ----
  let anchoredCount = 0;
  let anchorMoodBonus = 0;
  let anchorEnergyBonus = 0;
  if (anchorActive) {
    const prevKeys = new Set(
      asArray(bp.prevTurnLayout)
        .filter((b) => b && b.activityId)
        .map((b) => `${b.activityId}@${toNum(b.r)},${toNum(b.c)}`)
    );
    for (const block of blocks) {
      if (!block.activityId) continue;
      if (prevKeys.has(`${block.activityId}@${toNum(block.r)},${toNum(block.c)}`)) anchoredCount += 1;
    }
    const bonusCount = Math.min(anchoredCount, toNum(hf.anchorBonusCap) || 3);
    anchorMoodBonus = bonusCount * (toNum(hf.anchorMoodBonus) || 1);
    anchorEnergyBonus = bonusCount * (toNum(hf.anchorEnergyBonus) || 1);
  }

  // ---- 焦慮摩擦與留白喘息 ----
  let pairs = 0;
  let countedPairs = 0;
  let moodLoss = 0;
  let healthLoss = 0;
  let breathingBlocks = 0;
  let breathingBonus = 0;
  let label = '';
  if (frictionActive) {
    const actMap = new Map(asArray(gameData?.activities).filter((a) => a && a.id).map((a) => [a.id, a]));
    const stressed = [];
    for (const block of blocks) {
      if (!isHighStressBlock(block, actMap)) continue;
      stressed.push(expandBlockCellKeys(block));
    }
    if (stressed.length > 0) {
      const cellOwner = new Map();
      stressed.forEach((cells, idx) => {
        for (const key of cells) cellOwner.set(key, idx);
      });
      const touching = new Set();
      stressed.forEach((cells, idx) => {
        for (const key of cells) {
          const [r, c] = key.split(',').map((n) => Number(n));
          for (const [dr, dc] of FRICTION_NEIGHBOR_OFFSETS) {
            const owner = cellOwner.get(`${r + dr},${c + dc}`);
            if (owner === undefined || owner === idx) continue;
            pairs += 1;
            touching.add(idx);
            touching.add(owner);
          }
        }
      });
      const maxPairs = toNum(hf.maxPairsCounted) > 0 ? toNum(hf.maxPairsCounted) : pairs;
      countedPairs = Math.min(pairs, maxPairs);
      moodLoss = countedPairs * (toNum(hf.moodPerPair) || 4);
      healthLoss = countedPairs * (toNum(hf.healthPerPair) || 3);
      breathingBlocks = stressed.filter((_, idx) => !touching.has(idx)).length;
      breathingBonus = Math.min(
        breathingBlocks * (toNum(hf.breathingMoodBonus) || 2),
        toNum(hf.breathingMoodBonusCap) || 6
      );
      if (countedPairs > 0) {
        label =
          `高壓方塊正交貼邊 ${pairs} 對（計入 ${countedPairs} 對，心態 -${moodLoss}、健康 -${healthLoss}）；` +
          '以留白或休閒／陪伴方塊隔開即可消除摩擦。';
      }
    }
  }

  return {
    active: Boolean(label || anchorMoodBonus > 0 || breathingBonus > 0),
    frictionActive,
    anchorActive,
    pairs,
    countedPairs,
    moodLoss,
    healthLoss,
    breathingBlocks,
    breathingBonus,
    anchoredCount,
    anchorMoodBonus,
    anchorEnergyBonus,
    label,
    anchorLabel: anchorMoodBonus > 0 ? `錨定方塊 ${anchoredCount} 塊留守原陣位，節奏穩定` : '',
  };
}

/* ------------------------------------------------------------------ */
/* 三維低值警戒懲罰與死劫難度修正                                        */
/* ------------------------------------------------------------------ */

export function getActiveVitalPenalties(run, gameData) {
  const cfg = getVitalsConfig(gameData);
  const th = cfg.thresholds;
  const pn = cfg.penalties;
  const energy = toNum(run?.energy);
  const mood = toNum(run?.mood);
  const health = toNum(run?.health);

  const energyLow = energy < toNum(th.energyLow);
  const moodLow = mood < toNum(th.moodLow);
  const healthWarn = health < toNum(th.healthWarn);
  const healthCritical = health < toNum(th.healthHospitalize);

  const lux = getLuxuryVitalsBonuses(run, gameData);
  const borrowFx = getActiveBorrowedTraitEffects(run, gameData);
  const effectiveMoodLow = moodLow && !borrowFx.lowMoodShield;
  const alerts = [];
  if (energyLow) {
    alerts.push(`精力透支（< ${th.energyLow}）：技能經驗 -30%、事件檢定 ${pn.energyLowCheckPenalty}`);
  }
  if (effectiveMoodLow) {
    alerts.push(`情緒低谷（< ${th.moodLow}）：NPC 好感 -40%、職場與企業現金流 -25%`);
  }
  if (healthCritical) {
    alerts.push(`健康危急（< ${th.healthHospitalize}）：將觸發強制住院休養（負擔醫藥費並鎖定下回合背包格）`);
  } else if (healthWarn) {
    alerts.push(`亞健康紅燈（< ${th.healthWarn}）：紅色死劫難度 +${pn.healthWarnCrisisDiffDelta}、提前老化鎖格 +${pn.healthWarnEarlyAgingLocks}`);
  }

  return {
    energyLow,
    moodLow: effectiveMoodLow,
    healthWarn,
    healthCritical,
    skillXpMult: energyLow ? toNum(pn.energyLowSkillXpMult) || 0.7 : 1,
    checkPenalty: energyLow ? toNum(pn.energyLowCheckPenalty) : 0,
    affectionMult: effectiveMoodLow ? toNum(pn.moodLowAffectionMult) || 0.6 : 1,
    cashflowMult: effectiveMoodLow ? toNum(pn.moodLowCashflowMult) || 0.75 : 1,
    crisisDiffDelta: healthWarn ? toNum(pn.healthWarnCrisisDiffDelta) || 2 : 0,
    healthCrisisDiffReduction: lux.healthCrisisDiffReduction,
    earlyAgingLocks: healthWarn ? toNum(pn.healthWarnEarlyAgingLocks) || 3 : 0,
    lowMoodShielded: moodLow && Boolean(borrowFx.lowMoodShield),
    alerts,
  };
}

export function getCrisisVitalDifficultyDelta(run, eventId, gameData) {
  const cfg = getVitalsConfig(gameData);
  const pen = getActiveVitalPenalties(run, gameData);
  let delta = pen.crisisDiffDelta;
  if (cfg.healthCrisisEventIds.includes(eventId) && pen.healthCrisisDiffReduction > 0) {
    delta -= pen.healthCrisisDiffReduction;
  }
  return delta;
}

/* ------------------------------------------------------------------ */
/* 年齡自然衰退與強制住院休養                                            */
/* ------------------------------------------------------------------ */

export function getAgeHealthDecay(run, gameData) {
  if (!isObj(run)) return { baseDrain: 0, finalDrain: 0, reductionPct: 0 };
  const cfg = getVitalsConfig(gameData);
  const age = toNum(run.age);
  const sorted = cfg.ageHealthDecay.slice().sort((a, b) => toNum(b.minAge) - toNum(a.minAge));
  let baseDrain = 0;
  for (const row of sorted) {
    if (age >= toNum(row.minAge)) {
      baseDrain = toNum(row.drain);
      break;
    }
  }
  if (baseDrain <= 0) return { baseDrain: 0, finalDrain: 0, reductionPct: 0 };
  const lux = getLuxuryVitalsBonuses(run, gameData);
  // 接線 Batch E 覺醒特質 awaken_iron_body（healthDecayReduction -20%）
  const awakenedList = asArray(run.awakenedTraits);
  const hasAwakenIron = awakenedList.includes('awaken_iron_body') || awakenedList.includes('trait_iron_body');
  const awakenDecayRed = hasAwakenIron ? 0.2 : 0;
  const totalDecayRed = clamp(lux.ageDecayReduction + awakenDecayRed, 0, 0.85);
  // 需求一：35–54 歲中年守成期為 1 年/回合（原 2 年/回合），45–54 歲每回合衰減減半以維持跨年節奏一致
  const stageScale = age >= 35 && age < 55 ? 0.5 : 1;
  const finalDrain = Math.max(0, Math.round(baseDrain * stageScale * (1 - totalDecayRed)));
  return {
    baseDrain,
    finalDrain,
    reductionPct: Math.round(totalDecayRed * 100),
  };
}

export function checkAndApplyHospitalization(run, gameData) {
  if (!isObj(run) || !run.alive) return { hospitalized: false };
  const cfg = getVitalsConfig(gameData);
  const health = toNum(run.health);
  if (health <= 0 || health >= toNum(cfg.thresholds.healthHospitalize)) {
    return { hospitalized: false };
  }

  const hosp = cfg.hospitalization;
  const hasDoctor = asArray(run.wealth?.staffIds).includes('staff_doctor');
  const hasMedJet = asArray(run.wealth?.luxuryIds).includes('lux_wellness_med_jet');
  const vs = ensureVitalsStats(run);
  const priorHosp = toNum(vs?.hospitalizations);
  const rawFee = clamp(Math.round(toNum(run.money) * toNum(hosp.moneyRatio)), toNum(hosp.minFee), toNum(hosp.maxFee));
  const baseFee = hasDoctor || hasMedJet ? Math.round(rawFee * 0.5) : rawFee;
  const fee = Math.min(Math.max(0, toNum(run.money)), Math.round(baseFee * (1 + Math.min(3, priorHosp) * 0.4)));
  const baseLocks = hasMedJet ? toNum(hosp.medJetLockPenalty) : toNum(hosp.lockPenalty);
  const locksAdded = Math.min(10, baseLocks + Math.min(3, priorHosp) * 2);
  // 連續反覆住院會令身體機能下滑，無法當成無限回血盾牌
  const baseRestore = toNum(hosp.stabilizeHealthTo) || 38;
  const targetHealth = Math.max(health, Math.max(20, baseRestore - Math.min(3, priorHosp) * 6));

  run.money = Math.max(0, toNum(run.money) - fee);
  run.health = targetHealth;
  if (priorHosp >= 1) {
    run.mood = Math.max(0, toNum(run.mood) - 8);
  }
  if (!isObj(run.backpack)) run.backpack = { placedBlocks: [], lockedCells: [], pendingPenaltyLocks: 0 };
  run.backpack.pendingPenaltyLocks = toNum(run.backpack.pendingPenaltyLocks) + locksAdded;

  if (vs) vs.hospitalizations += 1;

  return {
    hospitalized: true,
    fee,
    locksAdded,
    restoredHealth: targetHealth,
  };
}

export function recordVitalsTelemetry(run, gameData, overloadInfo = null) {
  if (!isObj(run)) return;
  const vs = ensureVitalsStats(run);
  const pen = getActiveVitalPenalties(run, gameData);
  if (overloadInfo?.triggered) {
    vs.overloadTurns += 1;
    vs.lastOverloadLabel = overloadInfo.label || '';
  } else {
    vs.lastOverloadLabel = '';
  }
  if (pen.energyLow) vs.lowEnergyTurns += 1;
  if (pen.moodLow) vs.lowMoodTurns += 1;
  if (pen.healthWarn) vs.lowHealthTurns += 1;
  vs.peakHealth = Math.max(toNum(vs.peakHealth), toNum(run.health));
  vs.peakEnergy = Math.max(toNum(vs.peakEnergy), toNum(run.energy));
  vs.peakMood = Math.max(toNum(vs.peakMood), toNum(run.mood));
}

export function getVitalsSummary(run, gameData, traitEffects = null) {
  const caps = getStatCaps(run, gameData, traitEffects);
  const penalties = getActiveVitalPenalties(run, gameData);
  const luxBonuses = getLuxuryVitalsBonuses(run, gameData);
  const decay = getAgeHealthDecay(run, gameData);
  return {
    health: Math.round(toNum(run?.health)),
    energy: Math.round(toNum(run?.energy)),
    mood: Math.round(toNum(run?.mood)),
    caps,
    penalties,
    luxBonuses,
    ageDecay: decay,
    stats: isObj(run?.vitalsStats) ? run.vitalsStats : null,
  };
}

/* ------------------------------------------------------------------ */
/* 本世偏好（最熱愛／最排斥）與心態池節奏（享樂適應＋生活壓力基線）         */
/* ------------------------------------------------------------------ */

export const PREFERENCE_AXES = ['study', 'work', 'art', 'social'];
export const PREFERENCE_AXIS_LABELS = {
  study: '📚 學習',
  work: '💼 工作',
  art: '🎨 藝術',
  social: '💬 社交',
};
const PREFERENCE_EXEMPT_IDS = new Set(['act_accompany_parents', 'act_family_reunion_trip']);

export function normalizeActivityPreferences(raw) {
  const love = typeof raw?.love === 'string' && PREFERENCE_AXES.includes(raw.love) ? raw.love : null;
  let dislike = typeof raw?.dislike === 'string' && PREFERENCE_AXES.includes(raw.dislike) ? raw.dislike : null;
  if (love && dislike && love === dislike) dislike = null;
  return { love, dislike };
}

export function getActivityPreferenceAxis(act, block = null) {
  if (block && block.isNpcBlock) return null;
  if (block && block.isCompanyBlock) return 'work';
  const id = act?.id || block?.activityId || '';
  if (PREFERENCE_EXEMPT_IDS.has(id)) return null;
  const cat = act?.category || block?.category || '';
  if (cat === 'academic') return 'study';
  if (cat === 'work' || cat === 'finance' || cat === 'business') return 'work';
  if (cat === 'art') return 'art';
  if (cat === 'social') return 'social';
  return null;
}

export function getBlockPreferenceEffect(run, block, act, gameData) {
  const neutral = { relation: 'neutral', axis: null, moodDelta: 0, skillXpMult: 1, positiveMoodMult: 1 };
  if (!isObj(run) || !block || block.isNpcBlock) return neutral;
  const axis = getActivityPreferenceAxis(act, block);
  if (!axis) return neutral;

  const prefs = normalizeActivityPreferences(run.preferences || run.originConfig?.preferences);
  const cfg = getVitalsConfig(gameData).activityPreferences;
  const isNarrative = Boolean(run.narrativeMode || run.originConfig?.narrativeMode);

  if (prefs.love && axis === prefs.love) {
    return {
      relation: 'love',
      axis,
      moodDelta: toNum(cfg.loveMoodBonus) || 2,
      skillXpMult: toNum(cfg.loveSkillXpMult) || 1.1,
      positiveMoodMult: 1,
    };
  }
  if (!isNarrative && prefs.dislike && axis === prefs.dislike) {
    const basePenalty = toNum(cfg.dislikeMoodPenalty) || 6;
    const isUnoutsourceableMandatory = Boolean(act?.isMandatory === true && act?.canOutsource === false);
    const mult = isUnoutsourceableMandatory ? (toNum(cfg.dislikeMandatoryUnoutsourceableMult) || 0.5) : 1;
    return {
      relation: 'dislike',
      axis,
      moodDelta: -Math.round(basePenalty * mult),
      skillXpMult: 1,
      positiveMoodMult: clamp(toNum(cfg.dislikePositiveMoodMult) || 0.5, 0, 1),
    };
  }
  return { ...neutral, axis };
}

export function scaleMoodGain(currentMood, rawGain, gameData, { isEvent = false, narrativeMode = false } = {}) {
  const gain = toNum(rawGain);
  if (gain <= 0) return gain;
  if (narrativeMode) return gain;
  const mp = getVitalsConfig(gameData).moodPacing;
  let scaled = gain;
  if (isEvent) {
    scaled *= clamp(toNum(mp.eventMoodGainScale) || 0.55, 0.1, 1.5);
  }
  const cur = toNum(currentMood);
  const peakTh = toNum(mp.hedonicPeakThreshold) || 90;
  const highTh = toNum(mp.hedonicHighThreshold) || 75;
  if (cur >= peakTh) {
    scaled *= clamp(toNum(mp.hedonicPeakScale) || 0.25, 0.05, 1);
  } else if (cur >= highTh) {
    scaled *= clamp(toNum(mp.hedonicHighScale) || 0.5, 0.1, 1);
  }
  return Math.max(1, Math.round(scaled));
}

export function getAdultMoodStressDrain(run, gameData) {
  if (!isObj(run)) return 0;
  if (run.narrativeMode || run.originConfig?.narrativeMode) return 0;
  const mp = getVitalsConfig(gameData).moodPacing;
  const age = toNum(run.age);
  if (age < (toNum(mp.adultStressMinAge) || 22)) return 0;
  return age >= 60 ? (toNum(mp.adultStressDrainLate) || 2) : (toNum(mp.adultStressDrainPrime) || 3);
}
