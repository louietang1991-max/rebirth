/**
 * engine.js — 動態時間推進、經驗值、能力檢定、事件抽取與多周目元敘事引擎
 *
 * Pure ES6 module. Zero external dependencies. No DOM access.
 * All player-facing strings use Traditional Chinese.
 */

import {
  saveMeta,
  saveRun,
  createDefaultParentsState,
  createDefaultSkillMasteryRuntime,
  createDefaultWindfallTrackState,
} from './state.js';
import {
  generateTurnLockedCells,
  populateMandatoryBlocks,
  evaluateBackpack,
  ensureLesionState,
  generateTurnLesions,
  checkLesionHospitalization,
  getNpcAttachmentInfo,
} from './backpack.js';
import {
  applyWealthTurnPassive,
  getPartnerCrisisReduction,
  PARTNER_SEAT_IDS,
} from './wealth.js';
import {
  getScratchScarInfo,
  recordScratchScar,
  triggerArkCardInterference,
} from './scratchcard.js';
import {
  ensureFamilyState,
  ensureFamilyArchive,
  getSpouseActiveBuff,
  applyFamilyTurnResolution,
  advanceFamilyTurn,
  buildFamilyEndingNote,
  buildSpouseCrisisRescueOption,
  getSpouseAttachmentCombatProfile,
  applySpouseAttachmentTurnCheck,
} from './family.js';
import {
  advanceMarketAndCompanyTurn,
  getMarketAndCompanySummary,
  computeNetWorth,
} from './venture.js';
import {
  selectEndingIdBatchD,
  resolveEndingCatalogEntry,
  settleRunLegacyAndKarma,
  recordChronicleSnapshot,
  syncGoldenNpcCgUnlocks,
  getEndingGallerySummary,
  getActiveChallengeModifiers,
  unlockCgInMeta,
  advanceLegacyBlueprintsTurn,
} from './legacy.js';
import {
  evaluateAwakenedTraits,
  getAwakenedTraitModifiers,
  evaluateGeopoliticalCrisis,
} from './perks_and_crisis.js';
import {
  syncUnlockedRoomDecor,
  getRoomDecorBonuses,
  generateTurnVisitors,
} from './room_life.js';
import {
  getVitalsConfig,
  getStatCaps,
  getActiveBorrowedTraitEffects,
  getActiveTraitIds,
  getActiveTraitEffects,
  getCombinedSystemTraitBonuses,
  isTraitPermanent,
  getMaxEquippedTraitSlots,
  evaluateBackpackOverloadTax,
  evaluateHighStressFriction,
  getBlockPreferenceEffect,
  scaleMoodGain,
  getAdultMoodStressDrain,
  getActiveVitalPenalties,
  getCrisisVitalDifficultyDelta,
  getAgeHealthDecay,
  checkAndApplyHospitalization,
  recordVitalsTelemetry,
} from './vitals.js';
import {
  getEquippedRelicEffects,
  getEffectiveMaxAge,
  isExpeditionUnlocked,
  generateTurnExpeditionPeril,
  captureRewindSnapshot,
  syncRelicExtraCaps,
  canUseScepterMediation,
  consumeScepterMediation,
} from './expedition.js';
import {
  collectNpcCrisisOracleWarnings,
  pickPendingNpcCrisisEvents,
  resolveNpcCrisisOutcome,
  isNpcDeceased,
  getNpcCrisesObserverSummary,
} from './npc_crises.js';

export {
  getNpcRomanceStatus,
  getSpouseActiveBuff,
  getOtherLovers,
  isSecretPartnerUnlocked,
  confessToNpc,
  proposeEngagement,
  resolveShowdownBeforeWedding,
  holdWedding,
  divorceSpouse,
  assignSecretPartner,
  allocateEstateToPartner,
  removeSecretPartner,
  calculateSecretPartnerExposureRisk,
  resolveBillionaireShurabaChoice,
  canPlanChild,
  planChild,
  toggleChildNanny,
  applyChildMilestoneChoice,
  getFamilySummary,
} from './family.js';

/* ------------------------------------------------------------------ */
/* 常數與小工具                                                        */
/* ------------------------------------------------------------------ */

const LIFETIME_KEYS = ['npcMetTotal', 'companionsTotal', 'shurabaTotal'];
const STAT_KEYS = ['money', 'health', 'energy', 'mood', 'worldlyScore'];

const RANDOM_EVENT_CHANCE = 0.55;
const REPEAT_RANDOM_EVENT_GAP = 4;
const DUPLICATE_RANDOM_EVENT_CHANCE = 0.3;
const MONEY_TRAP_CAP = 70;

export const TRACK_LABELS = {
  compute: '算力與科技',
  finance: '金融與資本',
  biotech: '生技與能源',
  culture: '人文與星際',
};

const DEFAULT_CHECK_KEYS = {
  student: ['study', 'intelligence'],
  prime: ['work', 'willpower'],
  midlife: ['invest', 'willpower'],
  late: ['invest', 'body'],
};

function clamp(value, min, max) {
  const n = Number(value);
  const safe = Number.isFinite(n) ? n : min;
  return Math.min(max, Math.max(min, safe));
}
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const toNum = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};
const roundNum = (v) => {
  const r = Math.round(v);
  return Object.is(r, -0) ? 0 : r;
};
const asArray = (v) => (Array.isArray(v) ? v : []);
const clampPct = (v) => clamp(roundNum(toNum(v)), 0, 100);

function pushLog(run, text, type = 'turn') {
  if (!Array.isArray(run.logs)) run.logs = [];
  run.logs.push({ turn: run.turn, age: run.age, text, type });
  if (run.logs.length > 1000) run.logs.splice(0, run.logs.length - 1000);
}

function prepareRun(run) {
  if (!isObj(run)) return run;
  if (!Array.isArray(run.logs)) run.logs = [];
  if (!Array.isArray(run.triggeredEvents)) run.triggeredEvents = [];
  if (!Array.isArray(run.traits)) run.traits = [];
  if (!Array.isArray(run.unlockedActivities)) run.unlockedActivities = [];
  if (!Array.isArray(run.borrowedNpcIds)) run.borrowedNpcIds = [];
  if (!isObj(run.wealth)) run.wealth = { staffIds: [], luxuryIds: [], worldProjectIds: [], celebrityCooldowns: {}, partnerSeats: { cio: null, cho: null, cco: null } };
  if (!Array.isArray(run.wealth.staffIds)) run.wealth.staffIds = [];
  if (!Array.isArray(run.wealth.luxuryIds)) run.wealth.luxuryIds = [];
  if (!Array.isArray(run.wealth.worldProjectIds)) run.wealth.worldProjectIds = [];
  if (!isObj(run.wealth.celebrityCooldowns)) run.wealth.celebrityCooldowns = {};
  if (!isObj(run.wealth.partnerSeats)) run.wealth.partnerSeats = { cio: null, cho: null, cco: null };
  if (!isObj(run.activityUsage)) run.activityUsage = {};
  if (!Number.isFinite(Number(run.bestExamScore))) run.bestExamScore = 0;
  if (!Number.isFinite(Number(run.examPassedCount))) run.examPassedCount = 0;
  if (!Array.isArray(run.discardedCards)) run.discardedCards = [];
  if (!Array.isArray(run.triggeredCrossEventIds)) run.triggeredCrossEventIds = [];
  if (!Number.isFinite(Number(run.lastCrossEventTurn))) run.lastCrossEventTurn = 0;
  if (!Number.isFinite(Number(run.lastMarriedEventTurn))) run.lastMarriedEventTurn = 0;
  if (!isObj(run.attributes)) run.attributes = {};
  if (!isObj(run.skills)) run.skills = {};
  ensureSkillMasteryState(run);
  if (!isObj(run.npcState)) run.npcState = {};
  if (!isObj(run.cardUsedCells)) run.cardUsedCells = {};
  if (!isObj(run.traitProgress)) run.traitProgress = {};
  if (!isObj(run.turnRemainders)) run.turnRemainders = {};
  if (!Number.isFinite(Number(run.worldlineDrift))) run.worldlineDrift = 0;
  if (typeof run.paradoxWarningTriggered !== 'boolean') run.paradoxWarningTriggered = false;
  if (!isObj(run.trackStreaks)) run.trackStreaks = { compute: 0, finance: 0, biotech: 0, culture: 0 };
  if (!Array.isArray(run.eraSurferTracks)) run.eraSurferTracks = [];
  if (typeof run.narrativeMode !== 'boolean') run.narrativeMode = Boolean(run.originConfig?.narrativeMode);
  if (!Array.isArray(run.unlockedFeatureNotified)) run.unlockedFeatureNotified = [];
  if (!Array.isArray(run.recentUnlocks)) run.recentUnlocks = [];
  // 需求 B：NPC 單局聚焦（星標置頂）名單
  if (!Array.isArray(run.npcFocusIds)) run.npcFocusIds = [];
  if (!Number.isFinite(Number(run.anomalyHeat))) run.anomalyHeat = 0;
  if (!isObj(run.arkCardShuffles)) run.arkCardShuffles = {};
  if (!isObj(run.arkGlitchedCells)) run.arkGlitchedCells = {};
  if (!Number.isFinite(Number(run.arkInterferenceCount))) run.arkInterferenceCount = 0;
  if (!Number.isFinite(Number(run.arkInterferenceSurvivedCount))) run.arkInterferenceSurvivedCount = 0;
  if (!isObj(run.twinCalamityFlags)) {
    run.twinCalamityFlags = {
      age24History: false,
      age24Crisis: false,
      age38History: false,
      age38Crisis: false,
      awarded24: false,
      awarded38: false,
      insightCards: 0,
    };
  }
  if (!Array.isArray(run.dejaVuShownThisRun)) run.dejaVuShownThisRun = [];
  if (typeof run.overworkRescueSmsSent !== 'boolean') run.overworkRescueSmsSent = false;
  if (run.overworkRescueNpcId === undefined) run.overworkRescueNpcId = null;
  if (!Array.isArray(run.fulfilledLettersThisRun)) run.fulfilledLettersThisRun = [];
  if (typeof run.arkTruthVerified !== 'boolean') run.arkTruthVerified = false;
  if (!Array.isArray(run.survivedCrisesThisRun)) run.survivedCrisesThisRun = [];
  if (!Number.isFinite(Number(run.usedOracleFoilThisRun))) run.usedOracleFoilThisRun = 0;
  if (!isObj(run.npcStoryFlags)) run.npcStoryFlags = {};
  if (!isObj(run.npcFates)) run.npcFates = {};
  ensureParentsState(run);
  ensureWindfallTrackState(run);
  ensureFamilyState(run);
  if (!Array.isArray(run.unlockedCohorts)) run.unlockedCohorts = [];
  if (!Number.isFinite(Number(run.charityCount))) run.charityCount = 0;
  ensureSkillMasteryRuntime(run);
  // 需求五：病變灰格狀態（舊存檔相容）
  ensureLesionState(run);
  for (const key of LIFETIME_KEYS) {
    if (!Number.isFinite(Number(run[key]))) run[key] = 0;
  }
  for (const key of STAT_KEYS) {
    if (!Number.isFinite(Number(run[key]))) run[key] = 0;
  }
  run.money = Math.max(0, toNum(run.money));
  return run;
}

function prepareMeta(meta) {
  if (!isObj(meta)) return meta;
  if (!isObj(meta.npcFamiliarity)) meta.npcFamiliarity = {};
  if (!Array.isArray(meta.unlockedTraits)) meta.unlockedTraits = [];
  if (!Array.isArray(meta.discoveredActivities)) meta.discoveredActivities = [];
  if (!isObj(meta.peakSkills)) meta.peakSkills = {};
  if (!Array.isArray(meta.knownHistoryEvents)) meta.knownHistoryEvents = [];
  if (!Array.isArray(meta.achievedEndings)) meta.achievedEndings = [];
  if (!isObj(meta.cardMemory)) meta.cardMemory = {};
  if (!isObj(meta.scratchScars)) meta.scratchScars = {};
  if (!Number.isFinite(Number(meta.oracleFoilTickets))) meta.oracleFoilTickets = 1;
  if (!Array.isArray(meta.unlockedEraRelics)) meta.unlockedEraRelics = [];
  if (!Array.isArray(meta.equippedEraRelics)) meta.equippedEraRelics = [];
  if (!Array.isArray(meta.survivedCrises)) meta.survivedCrises = [];
  if (!Array.isArray(meta.crisisCompanionNpcIds)) meta.crisisCompanionNpcIds = [];
  if (!Array.isArray(meta.unsentLetters)) meta.unsentLetters = [];
  if (!Array.isArray(meta.arkAnomalyLogs)) meta.arkAnomalyLogs = [];
  if (!Array.isArray(meta.achievements)) meta.achievements = [];
  if (!Array.isArray(meta.rewrittenWorldProjects)) meta.rewrittenWorldProjects = [];
  if (!Array.isArray(meta.metNpcsEver)) meta.metNpcsEver = [];
  if (!Array.isArray(meta.dejaVuTriggeredNpcs)) meta.dejaVuTriggeredNpcs = [];
  if (!Array.isArray(meta.eraSurferTracks)) meta.eraSurferTracks = [];
  if (typeof meta.zeroWorldlineUnlocked !== 'boolean') meta.zeroWorldlineUnlocked = false;
  if (!Number.isFinite(Number(meta.paradoxWarningsCount))) meta.paradoxWarningsCount = 0;
  if (typeof meta.parentsReconciledEver !== 'boolean') meta.parentsReconciledEver = false;
  if (!Array.isArray(meta.grandmasterSeals)) meta.grandmasterSeals = [];
  ensureFamilyArchive(meta);
  return meta;
}

/* ------------------------------------------------------------------ */
/* 父母線（家庭和諧／疏離／長壽系統，100% 資料驅動）                         */
/* ------------------------------------------------------------------ */

function getParentsConfig(gameData, run = null) {
  const cfg = gameData?.parentsArc?.config;
  const baseDeadline = toNum(cfg?.repairDeadlineAge) || 30;
  const isNarrative = Boolean(run && (run.narrativeMode || run.originConfig?.narrativeMode));
  return {
    revealRequiredTurns: toNum(cfg?.revealRequiredTurns) || 24,
    stage2RequiredTurns: toNum(cfg?.stage2RequiredTurns) || 34,
    stage3RequiredTurns: toNum(cfg?.stage3RequiredTurns) || 44,
    repairDeadlineAge: isNarrative ? Math.max(40, baseDeadline) : baseDeadline,
    neglectWarningLimitPrime: toNum(cfg?.neglectWarningLimitPrime) || 6,
    neglectFatalLimitPrime: toNum(cfg?.neglectFatalLimitPrime) || 12,
    neglectWarningLimitLate: toNum(cfg?.neglectWarningLimitLate) || 2,
    neglectFatalLimitLate: toNum(cfg?.neglectFatalLimitLate) || 4,
    harmonyBuff: isObj(cfg?.harmonyBuff)
      ? cfg.harmonyBuff
      : {
          id: 'buff_family_harmony',
          name: '歲月靜好 · 家庭和諧',
          shortDesc: '每回合心態 +6、精力 +8、健康 +4；所有能力檢定 +2；過勞透支懲罰減半。',
          turnMood: 6,
          turnEnergy: 8,
          turnHealth: 4,
          checkBonus: 2,
          overdraftPenaltyScale: 0.5,
        },
  };
}

function ensureParentsState(run) {
  if (!isObj(run)) return null;
  const defaults = createDefaultParentsState();
  if (!isObj(run.parents)) {
    run.parents = defaults;
    return run.parents;
  }
  for (const [k, v] of Object.entries(defaults)) {
    if (run.parents[k] === undefined) run.parents[k] = v;
  }
  return run.parents;
}

function ensureWindfallTrackState(run) {
  if (!isObj(run)) return null;
  const def = createDefaultWindfallTrackState();
  if (!isObj(run.windfallTrack)) {
    run.windfallTrack = def;
    return run.windfallTrack;
  }
  if (!Number.isFinite(Number(run.windfallTrack.stage))) run.windfallTrack.stage = 0;
  if (!Array.isArray(run.windfallTrack.completedIds)) run.windfallTrack.completedIds = [];
  if (!Array.isArray(run.windfallTrack.prepCompletedIds)) run.windfallTrack.prepCompletedIds = [];
  if (run.windfallTrack.prep && (!isObj(run.windfallTrack.prep) || toNum(run.windfallTrack.prep.turnsRemaining) <= 0)) {
    run.windfallTrack.prep = null;
  }
  return run.windfallTrack;
}

function meetsWindfallRequirements(run, ev) {
  const req = ev && isObj(ev.windfallReq) ? ev.windfallReq : null;
  if (!req) return true;
  const wt = ensureWindfallTrackState(run);
  if (!wt) return false;
  if (req.minStage !== undefined && toNum(wt.stage) < toNum(req.minStage)) return false;
  if (req.requirePrepId && !wt.prepCompletedIds.includes(req.requirePrepId)) return false;
  if (req.minMoney !== undefined && toNum(run.money) < toNum(req.minMoney)) return false;
  if (isObj(req.minSkills)) {
    for (const [sk, minLv] of Object.entries(req.minSkills)) {
      if (toNum(run.skills?.[sk]) < toNum(minLv)) return false;
    }
  }
  return true;
}

export function isParentsHarmonyBuffActive(run) {
  if (!isObj(run) || !isObj(run.parents)) return false;
  const p = run.parents;
  if (p.disabled) return false;
  if (!p.reconciled || p.diedByNeglect) return false;
  return Boolean(p.fatherAlive || p.motherAlive || p.harmonyLegacy);
}

function getParentsNeglectLimits(run, gameData) {
  const cfg = getParentsConfig(gameData, run);
  const age = toNum(run?.age);
  if (age >= 55) {
    return { warn: cfg.neglectWarningLimitLate, fatal: cfg.neglectFatalLimitLate };
  }
  // 需求一：40–54 歲為 1 年/回合（原 2 年/回合），疏離寬限倍增以維持 4 年警訊／8 年生離死別的真實跨度
  if (age >= 40) {
    return { warn: cfg.neglectWarningLimitLate * 2, fatal: cfg.neglectFatalLimitLate * 2 };
  }
  return { warn: cfg.neglectWarningLimitPrime, fatal: cfg.neglectFatalLimitPrime };
}

export function getParentsSummary(run, gameData) {
  prepareRun(run);
  const p = ensureParentsState(run);
  const cfg = getParentsConfig(gameData, run);
  const limits = getParentsNeglectLimits(run, gameData);
  const buffActive = isParentsHarmonyBuffActive(run);
  const age = toNum(run.age);
  const anyAlive = Boolean(p.fatherAlive || p.motherAlive);
  const needAccompanyWarning =
    p.reconciled && !p.diedByNeglect && anyAlive && age < 64 && p.neglectTurns >= Math.max(1, limits.warn - 1);

  let statusLabel = '表面平靜 · 暗藏裂痕';
  let statusTone = 'blue';
  let nextGoalText = `在 ${cfg.repairDeadlineAge} 歲前於時間背包累積「陪伴父母」點數達 ${cfg.revealRequiredTurns} 點（目前 ${p.accompanyTurns} 點），以揭開家庭心結。`;

  if (p.disabled) {
    statusLabel = '獨立成長 · 無家庭包袱';
    statusTone = 'blue';
    nextGoalText = '你於星門孤兒院獨立成長，本局不觸發父母線負擔與疏離危機，可專注追求個人志業。';
    return {
      state: p,
      buffActive: false,
      needAccompanyWarning: false,
      statusLabel,
      statusTone,
      nextGoalText,
      limits,
      config: cfg,
    };
  }

  if (p.harmonyLegacy) {
    statusLabel = '萬家燈火 · 圓滿傳承';
    statusTone = 'gold';
    nextGoalText = '雙親皆在花甲之年安詳含笑辭世，「歲月靜好」Buff 化為永恆守護並鎖定《萬家燈火：家庭和諧》結局。';
  } else if (p.diedByNeglect) {
    statusLabel = '空巢遺憾 · 疏離離世';
    statusTone = 'danger';
    nextGoalText = '修復關係後因長年未在時間背包陪伴父母，雙親已相繼離世，「歲月靜好」Buff 永久失效。';
  } else if (!p.fatherAlive && !p.motherAlive) {
    statusLabel = '無力回天 · 雙親已逝';
    statusTone = 'danger';
    nextGoalText = '錯過 30 歲前的修復窗口，父母已在你三十多歲時相繼辭世。若還有來生，請提早把時間留給他們。';
  } else if (p.reconciled) {
    statusLabel = needAccompanyWarning ? '家庭和諧 · 渴望陪伴！' : '家庭和諧 · 歲月靜好';
    statusTone = needAccompanyWarning ? 'warn' : 'gold';
    nextGoalText =
      age >= 64
        ? '父母因你的長年陪伴安享高壽，請珍惜最後相聚時光！'
        : `持續在時間背包安排「陪伴父母」維持連繫（目前連續未陪伴 ${p.neglectTurns}/${limits.fatal} 回合；超過將導致疏離離世並失去 Buff）。`;
  } else if (p.divorced) {
    statusLabel = '已離婚 · 命運倒數';
    statusTone = 'danger';
    nextGoalText = `父母已於 ${cfg.repairDeadlineAge} 歲那年離婚分居，積鬱成疾的悲劇將難以挽回。`;
  } else if (p.repairStage >= 2) {
    statusLabel = '冰釋前嫌 · 終章將至';
    statusTone = 'gold';
    nextGoalText = `${cfg.repairDeadlineAge} 歲前將陪伴點數推進至 ${cfg.stage3RequiredTurns} 點（目前 ${p.accompanyTurns}/${cfg.stage3RequiredTurns}），即可徹底修復婚姻並獲得強力 Buff！`;
  } else if (p.repairStage >= 1) {
    statusLabel = '真相大白 · 修復進行中';
    statusTone = 'gold';
    nextGoalText = `${cfg.repairDeadlineAge} 歲前繼續在時間背包陪伴父母至 ${cfg.stage2RequiredTurns} 點（目前 ${p.accompanyTurns}/${cfg.stage2RequiredTurns}），推動破冰重逢。`;
  } else if (p.omenSeen > 0) {
    statusLabel = '婚姻亮紅燈 · 亟需陪伴';
    statusTone = 'warn';
    nextGoalText = `你已察覺父母瀕臨離婚！在 ${cfg.repairDeadlineAge} 歲前於時間背包累積陪伴點數達 ${cfg.revealRequiredTurns} 點（目前 ${p.accompanyTurns}/${cfg.revealRequiredTurns}）揭開核心原因。`;
  }

  return {
    state: { ...p },
    buffActive,
    buff: cfg.harmonyBuff,
    neglectLimits: limits,
    needAccompanyWarning,
    thresholds: {
      reveal: cfg.revealRequiredTurns,
      stage2: cfg.stage2RequiredTurns,
      stage3: cfg.stage3RequiredTurns,
      deadlineAge: cfg.repairDeadlineAge,
    },
    statusLabel,
    statusTone,
    nextGoalText,
  };
}

/* ------------------------------------------------------------------ */
/* 角色生活圈群組、NPC 彼此人際關係網與群體劇情（100% 資料驅動）              */
/* ------------------------------------------------------------------ */

function getNpcCohort(npcId, gameData) {
  const cohorts = asArray(gameData?.npcSocial?.cohorts);
  for (const c of cohorts) {
    if (c && asArray(c.memberIds).includes(npcId)) return c;
  }
  return null;
}

export function isCohortUnlocked(cohort, run, gameData = null) {
  if (!isObj(cohort) || !isObj(run)) return false;
  const rule = isObj(cohort.unlockRule) ? cohort.unlockRule : { type: 'age', minAge: 6 };
  const age = toNum(run.age);
  const minAge = toNum(rule.minAge);
  if (rule.type === 'age') {
    return age >= minAge;
  }
  if (rule.type === 'career_or_age') {
    const fallbackAge = toNum(rule.fallbackAge) || 23;
    return age >= fallbackAge || (age >= minAge && run.careerChosen === true);
  }
  if (rule.type === 'family_office') {
    const fallbackAge = toNum(rule.fallbackAge) || 40;
    const minMoney = toNum(rule.minMoney) || 10000000;
    const staffCount = asArray(run.wealth?.staffIds).length;
    return age >= minAge && (staffCount >= 1 || toNum(run.money) >= minMoney || age >= fallbackAge);
  }
  if (rule.type === 'parents_reconciled') {
    return Boolean(run.parents && run.parents.reconciled === true);
  }
  if (rule.type === 'philanthropy') {
    const hasCharity =
      toNum(run.charityCount) >= 1 ||
      toNum(run.activityUsage?.act_volunteer) >= 1 ||
      toNum(run.activityUsage?.act_charity_volunteer) >= 1 ||
      toNum(run.activityUsage?.act_charity_scholarship) >= 1 ||
      toNum(run.activityUsage?.act_charity_foundation) >= 1 ||
      asArray(run.wealth?.worldProjectIds).length >= 1;
    return age >= minAge && hasCharity;
  }
  if (rule.type === 'apex_celebrities') {
    const mult = getCelebrityThresholdMult(run, gameData);
    const reqMoney = Math.round((toNum(rule.minMoney) || 100000000) * mult);
    const reqWorldly = Math.round((toNum(rule.minWorldly) || 15000) * mult);
    const effWealth = getApexEffectiveWealth(run, gameData);
    return age >= minAge && (effWealth >= reqMoney || toNum(run.worldlyScore) >= reqWorldly);
  }
  return age >= minAge;
}

export function getCelebrityThresholdMult(run, gameData = null) {
  const relicDisc = toNum(getEquippedRelicEffects(run, gameData).celebrityThresholdDiscount);
  const perkDisc = toNum(getSkillMasteryPerks(run, gameData).celebrityThresholdDiscount);
  const totalDisc = Math.max(0, Math.min(0.6, relicDisc + perkDisc));
  return Math.max(0.4, Number((1 - totalDisc).toFixed(4)));
}

export function getApexEffectiveWealth(run, gameData = null) {
  if (!isObj(run)) return 0;
  const cash = toNum(run.money);
  const net = computeNetWorth(run, gameData);
  const ownedLux = new Set(asArray(run.wealth?.luxuryIds));
  let luxVal = 0;
  if (ownedLux.size > 0) {
    for (const lx of asArray(gameData?.wealth?.luxuries)) {
      if (lx && ownedLux.has(lx.id)) luxVal += toNum(lx.costMoney);
    }
  }
  return Math.max(cash, net + luxVal);
}

export function isNpcIndividuallyUnlocked(npc, run, gameData = null) {
  const meetEntry = isObj(gameData?.npcMeetings) && npc?.id ? gameData.npcMeetings[npc.id] : null;
  const cond = isObj(npc?.unlockConditions)
    ? npc.unlockConditions
    : isObj(meetEntry?.unlockConditions)
      ? meetEntry.unlockConditions
      : null;
  const hint = npc?.unlockHint || meetEntry?.unlockHint || '';
  if (!isObj(npc) || !isObj(cond)) {
    return { unlocked: true, discountPct: 0, hint };
  }
  if (!isObj(run)) {
    return { unlocked: false, discountPct: 0, hint };
  }
  const mult = getCelebrityThresholdMult(run, gameData);
  const discountPct = Math.round((1 - mult) * 100);
  const wealth = getApexEffectiveWealth(run, gameData);
  const luxIds = asArray(run.wealth?.luxuryIds);
  const staffIds = asArray(run.wealth?.staffIds);
  const partnerSeats = isObj(run.wealth?.partnerSeats)
    ? Object.values(run.wealth.partnerSeats).filter(Boolean)
    : [];

  // 主條件（所有指定主條件需同時達成）
  let hasPrimary = false;
  let primaryOk = true;
  if (cond.minMoney !== undefined) {
    hasPrimary = true;
    if (wealth < Math.round(toNum(cond.minMoney) * mult)) primaryOk = false;
  }
  if (cond.minHealth !== undefined) {
    hasPrimary = true;
    if (toNum(run.health) < toNum(cond.minHealth)) primaryOk = false;
  }
  if (cond.minLuxuryCount !== undefined) {
    hasPrimary = true;
    const reqLux = Math.max(1, Math.ceil(toNum(cond.minLuxuryCount) * mult));
    if (luxIds.length < reqLux) primaryOk = false;
  }
  if (cond.requireFamilyOffice) {
    hasPrimary = true;
    if (staffIds.length < 1 && partnerSeats.length < 1) primaryOk = false;
  }
  if (Array.isArray(cond.requireAnyLuxuryIds) && cond.requireAnyLuxuryIds.length > 0) {
    hasPrimary = true;
    if (!cond.requireAnyLuxuryIds.some((id) => luxIds.includes(id))) primaryOk = false;
  }
  if (isObj(cond.minSkills)) {
    hasPrimary = true;
    for (const [sk, reqVal] of Object.entries(cond.minSkills)) {
      if (toNum(run.skills?.[sk]) < toNum(reqVal)) {
        primaryOk = false;
        break;
      }
    }
  }
  if (isObj(cond.minAttrs)) {
    hasPrimary = true;
    for (const [ak, reqVal] of Object.entries(cond.minAttrs)) {
      if (toNum(run.attributes?.[ak]) < toNum(reqVal)) {
        primaryOk = false;
        break;
      }
    }
  }
  if (cond.requirePet) {
    hasPrimary = true;
    if (asArray(run.pets?.owned).length < 1) primaryOk = false;
  }
  if (cond.requireCompany) {
    hasPrimary = true;
    if (!run.company || !run.company.founded) primaryOk = false;
  }
  if (cond.requireExpedition) {
    hasPrimary = true;
    if (toNum(run.expedition?.completedCount) < 1 && !run.expedition?.active) primaryOk = false;
  }
  if (!hasPrimary) primaryOk = false;

  // 替代路徑條件（滿足任一即可解鎖）
  let orOk = false;
  if (isObj(cond.orMinSkills)) {
    for (const [sk, reqVal] of Object.entries(cond.orMinSkills)) {
      const reqLv = Math.max(1, Math.ceil(toNum(reqVal) * mult));
      if (toNum(run.skills?.[sk]) >= reqLv) {
        orOk = true;
        break;
      }
    }
  }
  if (!orOk && isObj(cond.orMinAttrs)) {
    for (const [ak, reqVal] of Object.entries(cond.orMinAttrs)) {
      if (toNum(run.attributes?.[ak]) >= toNum(reqVal)) {
        orOk = true;
        break;
      }
    }
  }
  if (!orOk && Array.isArray(cond.orAnyLuxuryIds) && cond.orAnyLuxuryIds.length > 0) {
    if (cond.orAnyLuxuryIds.some((id) => luxIds.includes(id))) orOk = true;
  }
  if (!orOk && cond.orCompanyIpo) {
    if (Boolean(run.company?.ipoCompleted)) orOk = true;
  }
  if (!orOk && cond.orWorldProjectAndWorldly !== undefined) {
    const reqWs = Math.round(toNum(cond.orWorldProjectAndWorldly) * mult);
    if (asArray(run.wealth?.worldProjectIds).length >= 1 && toNum(run.worldlyScore) >= reqWs) {
      orOk = true;
    }
  }

  return {
    unlocked: primaryOk || orOk,
    discountPct,
    hint,
  };
}

function getNpcRelationships(npcId, gameData) {
  const rels = asArray(gameData?.npcSocial?.relationships);
  const out = [];
  for (const r of rels) {
    if (!r) continue;
    if (r.a === npcId) {
      out.push({
        otherId: r.b,
        type: r.type || 'bestie',
        label: r.labelAtoB || r.label || '摯友',
        note: r.note || '',
        ripple: r.ripple !== false,
      });
    } else if (r.b === npcId) {
      out.push({
        otherId: r.a,
        type: r.type || 'bestie',
        label: r.labelBtoA || r.label || '摯友',
        note: r.note || '',
        ripple: r.ripple !== false,
      });
    }
  }
  return out;
}

export function getNpcSocialSummary(run, gameData) {
  prepareRun(run);
  const cohorts = asArray(gameData?.npcSocial?.cohorts);
  const rels = asArray(gameData?.npcSocial?.relationships);
  const groupEvents = asArray(gameData?.npcSocial?.groupEvents);
  const npcs = asArray(gameData?.npcs);
  const npcById = {};
  for (const n of npcs) {
    if (n && n.id) npcById[n.id] = n;
  }

  const npcCohortMap = {};
  const cohortSummaries = cohorts.map((c) => {
    const unlocked = isCohortUnlocked(c, run, gameData);
    const memberIds = asArray(c.memberIds).filter((id) => Boolean(npcById[id]));
    for (const id of memberIds) npcCohortMap[id] = c;
    const metIds = memberIds.filter((id) => Boolean(run.npcState?.[id]?.met));
    const memberSet = new Set(memberIds);
    const internalRels = rels
      .filter((r) => r && (memberSet.has(r.a) || memberSet.has(r.b)))
      .map((r) => ({
        ...r,
        aName: npcById[r.a]?.name || r.a,
        bName: npcById[r.b]?.name || r.b,
        aMet: Boolean(run.npcState?.[r.a]?.met),
        bMet: Boolean(run.npcState?.[r.b]?.met),
        isCrossCohort: !(memberSet.has(r.a) && memberSet.has(r.b)),
      }));
    const events = groupEvents
      .filter((ev) => ev && ev.cohortId === c.id)
      .map((ev) => ({
        id: ev.id,
        title: ev.title,
        minAge: toNum(ev.minAge),
        minMetMembers: toNum(ev.minMetMembers || 2),
        done: asArray(run.triggeredEvents).includes(ev.id),
      }));
    return {
      ...c,
      unlocked,
      totalCount: memberIds.length,
      metCount: metIds.length,
      metIds,
      relationships: internalRels,
      groupEvents: events,
    };
  });

  const npcRelMap = {};
  const npcUnlockMap = {};
  for (const n of npcs) {
    if (!n || !n.id) continue;
    npcRelMap[n.id] = getNpcRelationships(n.id, gameData).map((r) => ({
      ...r,
      otherName: npcById[r.otherId]?.name || r.otherId,
      otherMet: Boolean(run.npcState?.[r.otherId]?.met),
    }));
    if (isObj(n.unlockConditions)) {
      npcUnlockMap[n.id] = isNpcIndividuallyUnlocked(n, run, gameData);
    }
  }

  return {
    cohorts: cohortSummaries,
    npcCohortMap,
    npcRelMap,
    npcUnlockMap,
    celebrityThresholdDiscountPct: Math.round((1 - getCelebrityThresholdMult(run, gameData)) * 100),
  };
}

function applyWhole(current, accrued, delta) {
  let acc = toNum(accrued) + toNum(delta);
  let value = toNum(current);
  while (acc >= 1) {
    value += 1;
    acc -= 1;
  }
  while (acc <= -1) {
    value -= 1;
    acc += 1;
  }
  return { value, acc };
}

const ATTR_SOFT_CAP = 200;

function scaleAttributeDelta(curVal, rawDelta) {
  const d = toNum(rawDelta);
  if (d <= 0) return d;
  const cur = Math.max(1, toNum(curVal));
  if (cur >= ATTR_SOFT_CAP) return 0;
  let factor = 1;
  if (cur >= 170) factor = 0.1;
  else if (cur >= 140) factor = 0.25;
  else if (cur >= 100) factor = 0.5;
  return Math.min(ATTR_SOFT_CAP - cur, d * factor);
}

function scaleAffectionGain(curAff, rawDelta, baseScale = 0.55) {
  const d = toNum(rawDelta);
  if (d <= 0) return d;
  const cur = Math.max(0, toNum(curAff));
  const tierFactor = cur >= 75 ? 0.7 : 1;
  return Math.max(1, Math.round(d * baseScale * tierFactor));
}

function applyScaled(acc, group, key, raw, scale) {
  if (!isObj(acc)) return;
  if (!isObj(acc[group])) acc[group] = {};
  if (!Number.isFinite(acc[group][key])) acc[group][key] = 0;
  acc[group][key] += toNum(raw) * scale;
}

function prepareNpcSt(run, npcId) {
  if (!isObj(run.npcState[npcId])) run.npcState[npcId] = {};
  const st = run.npcState[npcId];
  if (typeof st.met !== 'boolean') st.met = false;
  st.affection = Math.min(100, Math.max(0, toNum(st.affection)));
  st.companionCount = Math.max(0, toNum(st.companionCount));
  st.primeConsecutive = Math.max(0, Math.min(20, toNum(st.primeConsecutive)));
  st.questCompleted = !!st.questCompleted;
  st.moneyTrapped = !!st.moneyTrapped;
  if (st.relationship !== 'lover') st.relationship = 'friend';
  if (!Array.isArray(st.unlockedStages)) st.unlockedStages = [];
  return st;
}

function findById(list, id) {
  if (!Array.isArray(list) || id === undefined || id === null) return null;
  for (const item of list) {
    if (item && item.id === id) return item;
  }
  return null;
}

function resolveBlockDef(block, gameData) {
  if (!isObj(block) || !isObj(gameData)) return null;
  if (block.isNpcBlock) {
    const npc = findById(gameData.npcs, block.npcId);
    return npc && isObj(npc.quest_block) && !Array.isArray(npc.quest_block) ? npc.quest_block : npc;
  }
  return findById(gameData.activities, block.activityId);
}

/* ------------------------------------------------------------------ */
/* 成就與 ARK-OS 日誌工具                                              */
/* ------------------------------------------------------------------ */

export function unlockAchievement(run, meta, gameData, achId) {
  if (!isObj(meta) || !achId) return false;
  prepareMeta(meta);
  if (meta.achievements.includes(achId)) return false;
  meta.achievements.push(achId);
  const def = asArray(gameData?.arkOsData?.achievements).find((a) => a && a.id === achId);
  if (isObj(run)) {
    pushLog(run, `【成就解鎖】${def ? `${def.name} — ${def.desc}` : achId}`, 'golden');
  }
  return true;
}

export function awardArkLog(run, meta, gameData, logId) {
  if (!isObj(meta) || !logId) return null;
  prepareMeta(meta);
  const allLogs = asArray(gameData?.arkOsData?.anomalyLogs);
  const logDef = allLogs.find((l) => l && l.id === logId) || null;
  if (meta.arkAnomalyLogs.includes(logId)) return null;
  meta.arkAnomalyLogs.push(logId);
  if (isObj(run)) {
    pushLog(run, `【ARK-OS 異常日誌截獲】${logDef ? `${logDef.title}（${logDef.code}）` : logId}`, 'ark');
  }
  if (meta.arkAnomalyLogs.length >= Math.max(6, allLogs.length)) {
    unlockAchievement(run, meta, gameData, 'ach_ark_decoder');
  }
  return logDef || { id: logId, title: logId };
}

function awardNextUncollectedArkLog(run, meta, gameData) {
  if (!isObj(meta)) return null;
  prepareMeta(meta);
  const allLogs = asArray(gameData?.arkOsData?.anomalyLogs);
  const next = allLogs.find((l) => l && l.id && !meta.arkAnomalyLogs.includes(l.id));
  if (!next) return null;
  return awardArkLog(run, meta, gameData, next.id);
}

function unlockEraRelicForEvent(run, meta, gameData, eventId) {
  if (!isObj(meta) || !eventId) return null;
  prepareMeta(meta);
  const relics = asArray(gameData?.arkOsData?.eraRelics);
  const hit = relics.find((r) => r && r.unlockEventId === eventId);
  if (!hit || meta.unlockedEraRelics.includes(hit.id)) return null;
  meta.unlockedEraRelics.push(hit.id);
  if (meta.equippedEraRelics.length < 3) {
    meta.equippedEraRelics.push(hit.id);
  }
  if (isObj(run)) {
    pushLog(run, `【超時代遺物收錄】獲得跨周目遺物「${hit.name}」（可於時間背包攜帶至早年事件共鳴）！`, 'gold');
  }
  return hit;
}

export function toggleEquipEraRelic(meta, relicId, gameData) {
  if (!isObj(meta) || !relicId) return { ok: false, reason: '無效的遺物資料' };
  prepareMeta(meta);
  if (!meta.unlockedEraRelics.includes(relicId)) {
    return { ok: false, reason: '尚未解鎖此超時代遺物' };
  }
  const idx = meta.equippedEraRelics.indexOf(relicId);
  if (idx >= 0) {
    meta.equippedEraRelics.splice(idx, 1);
    saveMeta(meta);
    return { ok: true, equipped: false };
  }
  if (meta.equippedEraRelics.length >= 3) {
    return { ok: false, reason: '時間背包最多同時攜帶 3 件超時代遺物，請先卸下其中一件。' };
  }
  meta.equippedEraRelics.push(relicId);
  saveMeta(meta);
  const relic = asArray(gameData?.arkOsData?.eraRelics).find((r) => r && r.id === relicId);
  return { ok: true, equipped: true, relic };
}

export function getActiveEraTags(run, meta, gameData) {
  const tags = new Set();
  const relics = asArray(gameData?.arkOsData?.eraRelics);
  for (const rid of asArray(meta?.equippedEraRelics)) {
    const r = relics.find((x) => x && x.id === rid);
    if (r && r.eraTag) tags.add(r.eraTag);
  }
  for (const block of asArray(run?.backpack?.placedBlocks)) {
    if (!block || block.isNpcBlock) continue;
    const act = findById(gameData?.activities, block.activityId);
    if (act && act.eraTag) tags.add(act.eraTag);
  }
  return tags;
}

/* ------------------------------------------------------------------ */
/* #01 先知金箔券 & #03 劫後頓悟卡                                       */
/* ------------------------------------------------------------------ */

export function consumeOracleFoilTicket(run, meta, gameData) {
  prepareRun(run);
  prepareMeta(meta);
  if (toNum(meta.oracleFoilTickets) <= 0) {
    return { ok: false, reason: '先知金箔券已用盡' };
  }
  meta.oracleFoilTickets = Math.max(0, toNum(meta.oracleFoilTickets) - 1);
  const foilCaps = getStatCaps(run, gameData);
  run.energy = clamp(toNum(run.energy) - 10, 0, foilCaps.energy);
  run.mood = clamp(roundNum(toNum(run.mood) - 6), 0, foilCaps.mood);
  run.usedOracleFoilThisRun = toNum(run.usedOracleFoilThisRun) + 1;
  pushLog(run, '【先知金箔翻盤】動用 1 張先知金箔券逆轉邊緣險敗！（代價：精力 -10、心態 -6）', 'golden');
  const achNew = unlockAchievement(run, meta, gameData, 'ach_oracle_foil');
  const logNew = awardArkLog(run, meta, gameData, 'ark_log_02');
  saveRun(run);
  saveMeta(meta);
  return {
    ok: true,
    remainingTickets: meta.oracleFoilTickets,
    unlockedAchievement: achNew ? 'ach_oracle_foil' : null,
    unlockedLog: logNew,
  };
}

export function consumeInsightCard(run) {
  prepareRun(run);
  const count = toNum(run.twinCalamityFlags?.insightCards);
  if (count <= 0) return { ok: false, reason: '目前沒有劫後頓悟卡' };
  run.twinCalamityFlags.insightCards = count - 1;
  pushLog(run, '【劫後頓悟卡】激發跨劫直覺，本次檢定獲得額外 +4 加成！', 'gold');
  saveRun(run);
  return { ok: true, bonus: 4, remaining: run.twinCalamityFlags.insightCards };
}

/* ------------------------------------------------------------------ */
/* #04 既視感與 38 歲過勞救援簡訊                                        */
/* ------------------------------------------------------------------ */

export function getOverworkRescueInfo(run, meta, gameData) {
  if (!isObj(run) || !isObj(meta)) return null;
  const dejavuMap = gameData?.dejavuAndLetters?.npcs || {};
  const companions = asArray(meta.crisisCompanionNpcIds);
  const metNpcs = asArray(gameData?.npcs).filter((n) => n && run.npcState?.[n.id]?.met);
  if (metNpcs.length === 0) return null;

  // 優先挑選前世曾共歷危機、且本局已相遇的最高熟悉度角色；其次挑選跨周目熟悉度 ≥ 40 或本局好感 ≥ 50 者
  const ranked = metNpcs
    .map((npc) => {
      const inCompanions = companions.includes(npc.id);
      const fam = toNum(meta.npcFamiliarity?.[npc.id]);
      const aff = toNum(run.npcState?.[npc.id]?.affection);
      const entry = dejavuMap[npc.id];
      const eligible = (inCompanions || fam >= 40 || aff >= 55) && entry && entry.overworkRescueSms;
      return { npc, entry, eligible, score: (inCompanions ? 1000 : 0) + fam * 2 + aff };
    })
    .filter((x) => x.eligible)
    .sort((a, b) => b.score - a.score);

  if (ranked.length === 0) return null;
  const top = ranked[0];
  return {
    npcId: top.npc.id,
    npcName: top.npc.name,
    smsText: top.entry.overworkRescueSms,
    difficultyReduction: 2,
  };
}

/* ------------------------------------------------------------------ */
/* #02 / #04 / #05 / #07 事件有效選項建構（不修改原始 gameData）           */
/* ------------------------------------------------------------------ */

export function getEventEffectiveContext(ev, run, meta, gameData) {
  if (!isObj(ev)) return { choices: [], rescueInfo: null, partnerReduction: null, trackSurferActive: false };
  prepareRun(run);
  prepareMeta(meta);

  let rescueInfo = null;
  if (ev.id === 'death_overwork_collapse') {
    rescueInfo = getOverworkRescueInfo(run, meta, gameData);
    if (rescueInfo && !run.overworkRescueSmsSent) {
      run.overworkRescueSmsSent = true;
      run.overworkRescueNpcId = rescueInfo.npcId;
      pushLog(run, `【危機救援簡訊 · ${rescueInfo.npcName}】「${rescueInfo.smsText}」（38 歲過勞危機難度 -2！）`, 'gold');
    }
  }

  const partnerReduction = ev.type === 'death_crisis' ? getPartnerCrisisReduction(run, ev.id) : { reduction: 0, seatId: null, npcId: null };
  const partnerNpc = partnerReduction.npcId ? findById(gameData?.npcs, partnerReduction.npcId) : null;
  const harmonyBuffBonus = isParentsHarmonyBuffActive(run)
    ? toNum(getParentsConfig(gameData).harmonyBuff.checkBonus)
    : 0;
  const sysFxCtx = getCombinedSystemTraitBonuses(run, gameData, meta);
  const traitInsightReduction = ev.type === 'random' && sysFxCtx.traitEffects.randomEventInsight ? 2 : 0;
  const familyHarmonyCheckBonus = toNum(sysFxCtx.familyHarmonyBonus) > 0 && isParentsHarmonyBuffActive(run)
    ? Math.max(1, Math.round(toNum(sysFxCtx.familyHarmonyBonus) * 10))
    : 0;
  const masteryPerks = getSkillMasteryPerks(run, gameData);
  const rt = ensureSkillMasteryRuntime(run);
  const activeInsightBonus = toNum(rt.activeBuffs.studyInsightTurns) > 0 ? 6 : 0;
  const activePatronBonus = toNum(rt.activeBuffs.socialPatronTurns) > 0 ? 4 : 0;
  const activeInspirationBonus = toNum(rt.activeBuffs.artInspirationCharges) > 0 ? 10 : 0;
  const crisisMasteryReduction = ev.type === 'death_crisis' ? toNum(masteryPerks.crisisDiffReduction) : 0;
  const vitalPenCtx = getActiveVitalPenalties(run, gameData);
  const crisisVitalDelta = ev.type === 'death_crisis' ? getCrisisVitalDifficultyDelta(run, ev.id, gameData) : 0;
  const lowEnergyDiffPenalty = vitalPenCtx.energyLow ? Math.abs(toNum(vitalPenCtx.checkPenalty)) : 0;
  const relicCrisisReduction = ev.type === 'death_crisis' ? toNum(getEquippedRelicEffects(run, gameData).deathCrisisDiffReduction) : 0;
  const borrowFxCtx = getBorrowedTraitEffects(run, gameData);
  const borrowCrisisReduction = ev.type === 'death_crisis' ? toNum(borrowFxCtx.deathCrisisDiffReduction) : 0;
  // 需求三：漫遊敘事模式將死劫、升學、時代與家庭關鍵檢定難度統一 -3
  const isNarrativeCtx = Boolean(run.narrativeMode || run.originConfig?.narrativeMode);
  const narrativeCheckReduction =
    isNarrativeCtx && ['death_crisis', 'npc_crisis', 'exam', 'history', 'parents'].includes(ev.type) ? 3 : 0;
  const baseGlobalDifficultyReduction =
    (rescueInfo ? rescueInfo.difficultyReduction : 0) +
    toNum(partnerReduction.reduction) +
    harmonyBuffBonus +
    familyHarmonyCheckBonus +
    traitInsightReduction +
    toNum(masteryPerks.checkBonus) +
    crisisMasteryReduction +
    relicCrisisReduction +
    borrowCrisisReduction +
    narrativeCheckReduction +
    activeInsightBonus +
    activePatronBonus +
    activeInspirationBonus -
    crisisVitalDelta -
    lowEnergyDiffPenalty;

  const ageTierDiffBump = toNum(run.age, 6) >= 35 ? 6 : toNum(run.age, 6) >= 22 ? 3 : 0;
  const runCountCtx = toNum(meta?.runCount, 1);
  const npcFlagsSet = new Set(ev.npcId && Array.isArray(run.npcStoryFlags?.[ev.npcId]) ? run.npcStoryFlags[ev.npcId] : []);
  const rawChoiceList = asArray(ev.choices);
  const filteredRawChoices = rawChoiceList.filter((ch) => {
    if (!ch) return false;
    if (ch.minRunCount !== undefined && runCountCtx < toNum(ch.minRunCount)) return false;
    if (ch.minMoney !== undefined && toNum(run.money) < toNum(ch.minMoney)) return false;
    if (ch.requireFlag) {
      const reqs = Array.isArray(ch.requireFlag) ? ch.requireFlag : [ch.requireFlag];
      if (!reqs.every((f) => npcFlagsSet.has(f))) return false;
    }
    if (ch.forbidFlag) {
      const bans = Array.isArray(ch.forbidFlag) ? ch.forbidFlag : [ch.forbidFlag];
      if (bans.some((f) => npcFlagsSet.has(f))) return false;
    }
    return true;
  });
  const effectiveRawChoices = filteredRawChoices.length > 0 ? filteredRawChoices : rawChoiceList.slice(0, 1);
  const baseChoices = effectiveRawChoices.map((ch) => {
    const scar = getScratchScarInfo(meta, ev.id, ch.id);
    const origDiff = ch.difficulty !== undefined ? toNum(ch.difficulty) : 12;
    const scaledDiff = ch.requireCheck ? origDiff + ageTierDiffBump : origDiff;
    const reqAttr = String(ch.requireAttr || '').toLowerCase();
    let skillSpecificReduction = 0;
    if (
      toNum(rt.activeBuffs.investShieldTurns) > 0 &&
      (ev.type === 'history' || ev.type === 'windfall' || reqAttr === 'invest' || reqAttr === 'luck')
    ) {
      skillSpecificReduction += 5;
    }
    const totalDifficultyReduction = baseGlobalDifficultyReduction + skillSpecificReduction;
    const effectiveDifficulty = ch.requireCheck ? Math.max(6, scaledDiff - totalDifficultyReduction) : origDiff;
    let _choiceTag = '';
    if (ch.minRunCount !== undefined && toNum(ch.minRunCount) >= 2) _choiceTag = '🔮 前世先知';
    else if (ch.minMoney !== undefined && toNum(ch.minMoney) > 0) _choiceTag = '💎 財力破局';
    else if (ch.requireFlag) _choiceTag = '📖 延續選擇';
    return {
      ...ch,
      _choiceTag,
      _baseDifficulty: scaledDiff,
      difficulty: effectiveDifficulty,
      _difficultyReduction: totalDifficultyReduction,
      _scarStacks: scar.stacks,
      _scarBonus: scar.bonus,
    };
  });

  // #02 超時代遺物免檢定第 3 選項
  const activeTags = getActiveEraTags(run, meta, gameData);
  const unlockedSecrets = asArray(ev.secretChoices)
    .filter((sc) => sc && sc.requireEraTag && activeTags.has(sc.requireEraTag))
    .map((sc) => ({
      ...sc,
      _isSecretRelicChoice: true,
      _scarStacks: 0,
      _scarBonus: 0,
    }));

  const choices = [...baseChoices, ...unlockedSecrets];

  // #07 74 歲 ARK-OS 真相分支
  const truth = gameData?.arkOsData?.truthBranchAge74;
  const elenaAff = toNum(run?.npcState?.apex_elena_von?.affection);
  const hasElenaInsight = Boolean(borrowFxCtx.arkScientistInsight) || (Boolean(run?.npcState?.apex_elena_von?.met) && elenaAff >= 65);
  if (
    truth &&
    ev.id === truth.triggerEventId &&
    (meta.arkAnomalyLogs.length >= toNum(truth.fullLogsRequired || 6) || hasElenaInsight)
  ) {
    const baseText = truth.choiceText || '【ARK-OS 真相分支】核對 ARK-OS 原始校驗碼';
    choices.push({
      id: truth.choiceId || 'ark_verify_checksum_74',
      text: hasElenaInsight ? `${baseText}（✦ 艾琳娜・馮雙諾獎量子共振校驗）` : baseText,
      requireCheck: false,
      _isArkTruthBranch: true,
      _elenaScientistInsight: hasElenaInsight,
      successEffects: truth.rewardEffects || {},
      failEffects: {},
    });
  }

  const trackSurferActive = Boolean(ev.type === 'history' && ev.track && run.eraSurferTracks.includes(ev.track));

  return {
    choices,
    rescueInfo,
    partnerReduction: partnerReduction.reduction > 0
      ? { ...partnerReduction, npcName: partnerNpc ? partnerNpc.name : partnerReduction.npcId }
      : null,
    trackSurferActive,
  };
}

/* ------------------------------------------------------------------ */
/* 詞條效果                                                            */
/* ------------------------------------------------------------------ */

function getTraitEffects(run, gameData, meta = null) {
  return getActiveTraitEffects(run, gameData, meta);
}

export function toggleEquipTrait(run, meta, traitId, gameData) {
  if (!isObj(run) || !traitId) return { ok: false, reason: '無效的詞條資料。' };
  prepareRun(run);
  const owned = asArray(run.traits);
  if (!owned.includes(traitId)) return { ok: false, reason: '尚未解鎖此詞條。' };
  const def = findById(gameData && gameData.traits, traitId);
  if (!def || isTraitPermanent(def)) {
    return { ok: false, reason: '常駐天賦詞條永遠生效，不佔用核心槽位且無需手動切換。' };
  }
  const slotInfo = getActiveTraitIds(run, gameData, meta);
  if (!Array.isArray(run.equippedTraitIds)) {
    run.equippedTraitIds = [...slotInfo.equippedIds];
  }
  const idx = run.equippedTraitIds.indexOf(traitId);
  if (idx >= 0) {
    run.equippedTraitIds.splice(idx, 1);
    pushLog(run, `【詞條配裝】已卸下「${def.name}」（目前核心槽位 ${run.equippedTraitIds.length}/${slotInfo.maxSlots}）。`, 'system');
    saveRun(run);
    return { ok: true, equipped: false, equippedTraitIds: [...run.equippedTraitIds], maxSlots: slotInfo.maxSlots };
  }
  if (run.equippedTraitIds.length >= slotInfo.maxSlots) {
    return {
      ok: false,
      reason: `核心詞條槽位已滿（${run.equippedTraitIds.length}/${slotInfo.maxSlots}），請先卸下一張詞條再裝備。`,
    };
  }
  run.equippedTraitIds.push(traitId);
  pushLog(run, `【詞條配裝】已裝備「${def.name}」（核心槽位 ${run.equippedTraitIds.length}/${slotInfo.maxSlots}）。`, 'trait');
  saveRun(run);
  return { ok: true, equipped: true, equippedTraitIds: [...run.equippedTraitIds], maxSlots: slotInfo.maxSlots };
}

export function getTraitSystemSummary(run, meta, gameData) {
  const slotInfo = getActiveTraitIds(run, gameData, meta);
  const combined = getCombinedSystemTraitBonuses(run, gameData, meta);
  const awakened = getAwakenedTraitModifiers(run, gameData);
  const tr = combined.traitEffects;
  const br = combined.borrowedEffects;
  return {
    slotInfo,
    combined,
    awakened,
    totals: {
      studyExpMult: Number(((toNum(tr.studyExpMultiplier) || 1) * (toNum(br.studyExpMultiplier) || 1)).toFixed(2)),
      workExpMult: Number(((toNum(tr.workExpMultiplier) || 1) * (toNum(br.workExpMultiplier) || 1)).toFixed(2)),
      investExpMult: Number(((toNum(tr.investExpMultiplier) || 1) * (toNum(br.investExpMultiplier) || 1)).toFixed(2)),
      socialExpMult: Number(((toNum(tr.socialExpMultiplier) || 1) * (toNum(br.socialExpMultiplier) || 1)).toFixed(2)),
      artExpMult: Number(((toNum(tr.artExpMultiplier) || 1) * (toNum(br.artExpMultiplier) || 1) * (1 + toNum(br.artOutputBonus))).toFixed(2)),
      workIncomeMult: Number(((toNum(tr.workIncomeMultiplier) || 1) * (toNum(br.workIncomeMultiplier) || 1) * (1 + toNum(br.workIncomeBonus))).toFixed(2)),
      worldlyMult: Number(((toNum(tr.worldlyScoreMultiplier) || 1) * (toNum(br.worldlyScoreMultiplier) || 1) * (1 + toNum(br.materialShiftBonus))).toFixed(2)),
      scratchcardBonus: Math.round(toNum(tr.scratchcardBonus) + toNum(br.scratchcardBonus)),
      maxHealthBonus: Math.round(toNum(tr.maxHealth) + toNum(br.maxHealth)),
      turnHealthRegen: Math.round(toNum(tr.turnHealthRegen) + toNum(br.turnHealthRegen)),
      turnMoodRegen: Math.round(toNum(tr.turnMoodRegen) + toNum(br.turnMoodRegen)),
      turnEnergyRegen: Math.round(toNum(tr.turnEnergyRegen) + toNum(br.turnEnergyRegen)),
      petBuffMult: Number(combined.petBuffMult.toFixed(2)),
      petUpkeepDiscountPct: Math.round(combined.petUpkeepDiscount * 100),
      petLongevityBonus: combined.petLongevityBonus,
      romanceAffectionMult: Number(combined.romanceAffectionMult.toFixed(2)),
      weddingCostDiscountPct: Math.round(combined.weddingCostDiscount * 100),
      secretExposureMult: Number(combined.secretExposureMult.toFixed(2)),
      childGrowthBonusPct: Math.round(combined.childGrowthBonus * 100),
      expeditionRiskReductionPct: Math.round(combined.expeditionRiskReduction * 100),
      expeditionCostDiscountPct: Math.round(combined.expeditionCostDiscount * 100),
      expeditionLootMult: Number(combined.expeditionLootMult.toFixed(2)),
      expeditionVitalSavePct: Math.round(combined.expeditionVitalSave * 100),
      marketFeeDiscountPct: Math.round(combined.marketFeeDiscount * 100),
      investReturnBonusPct: Math.round(combined.investReturnBonus * 100),
      companyGrowthBonusPct: Math.round(combined.companyGrowthBonus * 100),
      ipoValuationBonusPct: Math.round(combined.ipoValuationBonus * 100),
      ventureCostDiscountPct: Math.round(combined.ventureCostDiscount * 100),
      marketAlertBonusTurns: combined.marketAlertBonusTurns,
      randomEventInsight: Boolean(tr.randomEventInsight),
      oracleHistory: Boolean(tr.oracleHistory),
    },
  };
}

function resolveActiveBorrowTrait(npc, st) {
  if (!npc) return null;
  const aff = toNum(st && st.affection);
  if (Array.isArray(npc.borrowTraits) && npc.borrowTraits.length > 0) {
    const unlocked = npc.borrowTraits
      .filter((t) => isObj(t) && aff >= toNum(t.minAffection))
      .sort((a, b) => toNum(b.level || b.minAffection) - toNum(a.level || a.minAffection));
    return unlocked[0] || null;
  }
  return isObj(npc.borrowTrait) ? npc.borrowTrait : null;
}

function getBorrowedTraitEffects(run, gameData) {
  return getActiveBorrowedTraitEffects(run, gameData);
}

function getMaxHealth(run, traitEffects, gameData = null) {
  return getStatCaps(run, gameData, traitEffects).health;
}

/* ------------------------------------------------------------------ */
/* 技能宗師成長曲線（0-100 上限、分段邊際遞減、專家私教、NPC 師承）         */
/* ------------------------------------------------------------------ */

const CORE_SKILLS = ['study', 'work', 'invest', 'social', 'art'];
const LEGACY_SKILL_MAP = {
  study: 'study',
  writing: 'study',
  research: 'study',
  medicine: 'study',
  tutoring: 'study',
  logic: 'study',
  work: 'work',
  career: 'work',
  tech: 'work',
  law: 'work',
  culinary: 'work',
  craft: 'work',
  invest: 'invest',
  finance: 'invest',
  business: 'invest',
  social: 'social',
  sports: 'social',
  travel: 'social',
  exploration: 'social',
  art: 'art',
  culture: 'art',
  entertainment: 'art',
  music: 'art',
};

const CORE_ATTRIBUTES = ['body', 'intelligence', 'willpower', 'charisma', 'luck'];
const LEGACY_ATTR_MAP = {
  body: 'body',
  stamina: 'body',
  health: 'body',
  intelligence: 'intelligence',
  intellect: 'intelligence',
  insight: 'intelligence',
  willpower: 'willpower',
  focus: 'willpower',
  creativity: 'willpower',
  charisma: 'charisma',
  eq: 'charisma',
  luck: 'luck',
};

export function normalizeAttributeKey(rawKey) {
  if (typeof rawKey !== 'string' || !rawKey) return null;
  if (CORE_ATTRIBUTES.includes(rawKey)) return rawKey;
  return LEGACY_ATTR_MAP[rawKey] || null;
}

const DEFAULT_SKILL_MASTERY_CFG = {
  maxLevel: 100,
  rebirthCatchupMult: 1.15,
  rebirthCatchupRatio: 0.6,
  sameTurnStackDecay: [1.0, 0.6, 0.35, 0.18, 0.1],
  maxTotalBoostMult: 2.6,
  maxNpcPassiveMult: 0.45,
  npcActiveTurnBonusPerMentor: 0.25,
  maxNpcActiveTurnBonus: 0.5,
  tiers: [
    { min: 0, max: 20, label: '入門', badge: 'Lv.1 入門', efficiency: 0.38, color: '#6b7280' },
    { min: 20, max: 40, label: '熟練', badge: 'Lv.2 熟練', efficiency: 0.22, color: '#2563eb' },
    { min: 40, max: 60, label: '精通', badge: 'Lv.3 精通', efficiency: 0.12, color: '#059669' },
    { min: 60, max: 75, label: '專家', badge: 'Lv.4 專家', efficiency: 0.065, color: '#d97706' },
    { min: 75, max: 90, label: '大師', badge: 'Lv.5 大師', efficiency: 0.032, color: '#7c3aed' },
    { min: 90, max: 100, label: '宗師', badge: 'Lv.6 宗師', efficiency: 0.015, color: '#dc2626' },
  ],
  skillsMeta: {
    study: { name: '學習研究', icon: '📚', desc: '學術深造、邏輯推演與跨領域研究能力。' },
    work: { name: '職場經營', icon: '💼', desc: '專案執行、組織領導與企業規模化實力。' },
    invest: { name: '投資金融', icon: '📈', desc: '資產定價、周期判斷與資本複利運籌能力。' },
    social: { name: '人脈社交', icon: '🤝', desc: '跨圈溝通、談判影響力與資源整合手腕。' },
    art: { name: '藝術創作', icon: '🎨', desc: '審美感知、音樂繪畫文字創作與文化影響力。' },
  },
  experts: [],
  npcSkillMentors: {},
};

function normalizeSkillKey(rawKey, npcId = null, gameData = null) {
  if (CORE_SKILLS.includes(rawKey)) return rawKey;
  if (npcId && gameData?.skillMastery?.npcSkillMentors?.[npcId]?.skill) {
    const mappedNpcSkill = gameData.skillMastery.npcSkillMentors[npcId].skill;
    if (CORE_SKILLS.includes(mappedNpcSkill)) return mappedNpcSkill;
  }
  return LEGACY_SKILL_MAP[rawKey] || null;
}

function ensureSkillMasteryState(run) {
  if (!isObj(run)) return;
  if (!isObj(run.skills)) run.skills = { study: 5, work: 0, invest: 0, social: 5, art: 0 };
  if (!isObj(run.skillProgress)) run.skillProgress = {};
  if (!isObj(run.skillTutors)) run.skillTutors = {};
  for (const sk of CORE_SKILLS) {
    const v = toNum(run.skills[sk]);
    run.skills[sk] = Math.max(0, Math.min(100, Math.floor(v)));
    const p = toNum(run.skillProgress[sk]);
    run.skillProgress[sk] = run.skills[sk] >= 100 ? 0 : Math.max(0, Math.min(0.9999, p));
  }
}

function ensureSkillMasteryRuntime(run) {
  if (!isObj(run)) return createDefaultSkillMasteryRuntime();
  if (!isObj(run.skillMasteryRuntime)) {
    run.skillMasteryRuntime = createDefaultSkillMasteryRuntime();
  }
  const rt = run.skillMasteryRuntime;
  if (!isObj(rt.cooldowns)) rt.cooldowns = {};
  if (!isObj(rt.activeBuffs)) {
    rt.activeBuffs = createDefaultSkillMasteryRuntime().activeBuffs;
  }
  for (const k of ['studyInsightTurns', 'investShieldTurns', 'socialPatronTurns', 'socialShieldCharges', 'artInspirationCharges']) {
    if (!Number.isFinite(Number(rt.activeBuffs[k]))) rt.activeBuffs[k] = 0;
  }
  for (const k of ['patents', 'acquisitions', 'macroStrikes', 'summitsHosted', 'masterpieces']) {
    if (!Number.isFinite(Number(rt[k]))) rt[k] = 0;
  }
  for (const k of ['patentPassiveTotal', 'workPassiveTotal', 'artPassiveTotal']) {
    if (!Number.isFinite(Number(rt[k]))) rt[k] = 0;
  }
  return rt;
}

export function getSkillMasteryPerks(run, gameData) {
  const agg = {
    checkBonus: 0,
    crisisDiffReduction: 0,
    turnMoodRegen: 0,
    turnEnergyRegen: 0,
    turnHealthRegen: 0,
    turnPassiveMoney: 0,
    worldlyMultBonus: 0,
    workIncomeMultBonus: 0,
    energyCostMult: 1,
    moodCostMult: 1,
    freeOutsourceMandatory: false,
    autoManageCompany: false,
    autoGovernWealth: false,
    zeroTradeFee: false,
    partnerSeatYieldBonus: 0,
    celebrityThresholdDiscount: 0,
    worldProjectDiscount: 0,
    passiveNpcWarmth: 0,
    marketCrashShield: 0,
    autoCashCompoundRate: 0,
    expeditionRiskReduction: 0,
    passiveChildTalentBonus: 0,
    relicAuctionBonus: 0,
    investRateCap: 0.5,
    tradeDiscount: 0,
    luxuryDiscount: 0,
    extraBorrowSlots: 0,
    npcAffectionMultBonus: 0,
    luxuryPassiveBonus: 0,
    unlockedActiveSkills: [],
    unlockedPerksBySkill: {},
  };
  if (!isObj(run) || !isObj(run.skills)) return agg;
  const cfg = getSkillMasteryConfig(gameData);
  const perksMap = isObj(cfg.perks) ? cfg.perks : {};
  for (const sk of CORE_SKILLS) {
    const lv = toNum(run.skills[sk]);
    const list = asArray(perksMap[sk]);
    agg.unlockedPerksBySkill[sk] = [];
    for (const p of list) {
      if (!p || lv < toNum(p.level) || !isObj(p.effects)) continue;
      agg.unlockedPerksBySkill[sk].push(p);
      const e = p.effects;
      if (e.unlockActiveSkill && !agg.unlockedActiveSkills.includes(sk)) {
        agg.unlockedActiveSkills.push(sk);
      }
      if (e.freeOutsourceMandatory) agg.freeOutsourceMandatory = true;
      if (e.autoManageCompany) agg.autoManageCompany = true;
      if (e.autoGovernWealth) agg.autoGovernWealth = true;
      if (e.zeroTradeFee) agg.zeroTradeFee = true;
      if (e.energyCostMult !== undefined) {
        agg.energyCostMult = Math.min(agg.energyCostMult, Math.max(0.5, toNum(e.energyCostMult)));
      }
      if (e.moodCostMult !== undefined) {
        agg.moodCostMult = Math.min(agg.moodCostMult, Math.max(0.5, toNum(e.moodCostMult)));
      }
      if (e.investRateCap !== undefined) {
        agg.investRateCap = Math.max(agg.investRateCap, toNum(e.investRateCap));
      }
      for (const nk of [
        'checkBonus', 'crisisDiffReduction', 'turnMoodRegen', 'turnEnergyRegen',
        'turnHealthRegen', 'turnPassiveMoney', 'worldlyMultBonus', 'workIncomeMultBonus',
        'tradeDiscount', 'luxuryDiscount', 'extraBorrowSlots', 'npcAffectionMultBonus',
        'luxuryPassiveBonus', 'partnerSeatYieldBonus', 'celebrityThresholdDiscount',
        'worldProjectDiscount', 'passiveNpcWarmth', 'marketCrashShield',
        'autoCashCompoundRate', 'expeditionRiskReduction', 'passiveChildTalentBonus',
        'relicAuctionBonus',
      ]) {
        if (e[nk] !== undefined) agg[nk] += toNum(e[nk]);
      }
    }
  }
  agg.tradeDiscount = Math.min(0.45, Math.max(0, agg.tradeDiscount));
  agg.luxuryDiscount = Math.min(0.45, Math.max(0, agg.luxuryDiscount));
  return agg;
}

export function activateSkillUltimate(run, meta, skillKey, gameData) {
  if (!isObj(run) || !CORE_SKILLS.includes(skillKey)) {
    return { ok: false, reason: '無效的技能領域' };
  }
  prepareRun(run);
  if (isObj(meta)) prepareMeta(meta);
  const cfg = getSkillMasteryConfig(gameData);
  const def = isObj(cfg.activeSkills) ? cfg.activeSkills[skillKey] : null;
  if (!def) return { ok: false, reason: '找不到對應的主動技資料' };

  const lv = toNum(run.skills?.[skillKey]);
  const unlockLv = toNum(def.unlockLevel) || 40;
  if (lv < unlockLv) {
    return { ok: false, reason: `需將「${cfg.skillsMeta[skillKey]?.name || skillKey}」練至 Lv.${unlockLv} 才能解鎖主動技（目前 Lv.${lv}）。` };
  }

  const rt = ensureSkillMasteryRuntime(run);
  const curTurn = toNum(run.turn) || 1;
  const readyTurn = toNum(rt.cooldowns[skillKey]);
  if (readyTurn > curTurn) {
    return { ok: false, reason: `「${def.name}」冷卻中，還需 ${readyTurn - curTurn} 回合。` };
  }

  const cost = isObj(def.cost) ? def.cost : {};
  const needEnergy = toNum(def.energyCost !== undefined ? def.energyCost : cost.energy);
  const needMood = toNum(def.moodCost !== undefined ? def.moodCost : cost.mood);
  const needMoney = toNum(def.moneyCost !== undefined ? def.moneyCost : cost.money);
  if (needEnergy > 0 && toNum(run.energy) < needEnergy) {
    return { ok: false, reason: `精力不足（需要 ${needEnergy}，目前 ${toNum(run.energy)}）。` };
  }
  if (needMood > 0 && toNum(run.mood) < needMood) {
    return { ok: false, reason: `心態不足（需要 ${needMood}，目前 ${toNum(run.mood)}）。` };
  }
  if (needMoney > 0 && toNum(run.money) < needMoney) {
    return { ok: false, reason: `資金不足（需要 $${needMoney.toLocaleString('en-US')}）。` };
  }

  run.energy = Math.max(0, toNum(run.energy) - needEnergy);
  run.mood = Math.max(0, toNum(run.mood) - needMood);
  run.money = Math.max(0, toNum(run.money) - needMoney);
  const scarabCdRed = toNum(getEquippedRelicEffects(run, gameData).ultimateCooldownReduction);
  const rawCd = Math.max(1, toNum(def.cooldownTurns) || 4);
  // 需求一：35 歲起時間流速加快為 1–2 年/回合，主動技基礎冷卻縮短至最多 2 回合（裝備聖甲蟲可降至 1 回合）
  const stageBaseCd = toNum(run.age) >= 35 ? Math.min(rawCd, 2) : rawCd;
  const effCd =
    scarabCdRed > 0
      ? Math.max(toNum(run.age) >= 35 ? 1 : 2, stageBaseCd - scarabCdRed)
      : stageBaseCd;
  rt.cooldowns[skillKey] = curTurn + effCd;

  const tierKey = lv >= 90 ? 't90' : lv >= 60 ? 't60' : 't40';
  const tier = isObj(def.tierPayouts) ? def.tierPayouts[tierKey] || def.tierPayouts.t40 || {} : {};
  let summary = '';
  if (skillKey === 'study') {
    rt.activeBuffs.studyInsightTurns = Math.max(toNum(rt.activeBuffs.studyInsightTurns), 2);
    rt.patents += 1;
    const cash = toNum(tier.cash) || 3000000;
    const ws = toNum(tier.worldly) || 1800;
    const passiveAdd = toNum(tier.passivePerStack) || 450000;
    rt.patentPassiveTotal = toNum(rt.patentPassiveTotal) + passiveAdd;
    run.money = Math.min(9.99e13, toNum(run.money) + cash);
    run.attributes.intelligence = Math.min(999, toNum(run.attributes.intelligence) + 2);
    run.worldlyScore = toNum(run.worldlyScore) + ws;
    let foilNote = '';
    if (lv >= 90 && isObj(meta)) {
      meta.oracleFoilTickets = toNum(meta.oracleFoilTickets) + 1;
      foilNote = '，並額外補充 1 張先知金箔券！';
    }
    summary = `啟動【${def.name}】！發表第 ${rt.patents} 項重磅專利，入帳 $${cash.toLocaleString('en-US')}、世俗分 +${ws.toLocaleString('en-US')}、智力 +2、每回合授權費永久 +$${passiveAdd.toLocaleString('en-US')}，並獲得 2 回合降維洞察（檢定 +6）${foilNote}`;
  } else if (skillKey === 'work') {
    rt.acquisitions += 1;
    const cash = toNum(tier.cash) || 8000000;
    const ws = toNum(tier.worldly) || 2200;
    const passiveAdd = toNum(tier.passivePerStack) || 750000;
    rt.workPassiveTotal = toNum(rt.workPassiveTotal) + passiveAdd;
    run.money = Math.min(9.99e13, toNum(run.money) + cash);
    run.worldlyScore = toNum(run.worldlyScore) + ws;
    let clearedLocked = 0;
    if (isObj(run.backpack) && Array.isArray(run.backpack.lockedCells) && run.backpack.lockedCells.length > 0) {
      const before = run.backpack.lockedCells.length;
      run.backpack.lockedCells = run.backpack.lockedCells.slice(Math.min(2, before));
      clearedLocked = before - run.backpack.lockedCells.length;
    }
    let clearedMandNote = '';
    if (lv >= 90 && isObj(run.backpack) && Array.isArray(run.backpack.placedBlocks)) {
      const mandIds = ['mandatory_work_shift', 'mandatory_chores'];
      run.backpack.placedBlocks = run.backpack.placedBlocks.filter(
        (b) => !(b && b.isMandatory && mandIds.includes(b.activityId))
      );
      if (!Array.isArray(run.backpack.outsourcedMandatoryIds)) run.backpack.outsourcedMandatoryIds = [];
      for (const mid of mandIds) {
        if (!run.backpack.outsourcedMandatoryIds.includes(mid)) run.backpack.outsourcedMandatoryIds.push(mid);
      }
      clearedMandNote = '，Lv.90 特權更免費清空本回合強制上班與家務！';
    }
    summary = `發動【${def.name}】！完成第 ${rt.acquisitions} 宗跨國併購，入帳 $${cash.toLocaleString('en-US')}、世俗分 +${ws.toLocaleString('en-US')}、每回合股息永久 +$${passiveAdd.toLocaleString('en-US')}${clearedLocked > 0 ? `，並清除 ${clearedLocked} 個背包鎖定格` : ''}${clearedMandNote}`;
  } else if (skillKey === 'invest') {
    rt.macroStrikes += 1;
    rt.activeBuffs.investShieldTurns = Math.max(toNum(rt.activeBuffs.investShieldTurns), 2);
    const rate = toNum(tier.rate) || 0.12;
    const minCash = toNum(tier.minCash) || 5000000;
    const capCash = toNum(tier.capCash) || 450000000;
    const ws = toNum(tier.worldly) || 2000;
    const payout = Math.max(minCash, Math.min(capCash, Math.round(toNum(run.money) * rate)));
    run.money = Math.min(9.99e13, toNum(run.money) + payout);
    run.worldlyScore = toNum(run.worldlyScore) + ws;
    summary = `執行【${def.name}】！精準收割週期錯配，入帳 $${payout.toLocaleString('en-US')}、世俗分 +${ws.toLocaleString('en-US')}，並啟動 2 回合對沖護盾（投資檢定 +5、危機損失減半）！`;
  } else if (skillKey === 'social') {
    rt.summitsHosted += 1;
    rt.activeBuffs.socialPatronTurns = Math.max(toNum(rt.activeBuffs.socialPatronTurns), 2);
    const affGain = toNum(tier.affectionGain) || 6;
    const cashPerNpc = toNum(tier.cashPerNpc) || 1200000;
    const minCash = toNum(tier.minCash) || 5000000;
    const ws = toNum(tier.worldly) || 2200;
    let metBoosted = 0;
    let highAffCount = 0;
    for (const st of Object.values(run.npcState || {})) {
      if (st && st.met) {
        st.affection = Math.min(100, toNum(st.affection) + affGain);
        metBoosted += 1;
        if (st.affection >= 40) highAffCount += 1;
      }
    }
    const cash = Math.max(minCash, highAffCount * cashPerNpc);
    run.money = Math.min(9.99e13, toNum(run.money) + cash);
    run.worldlyScore = toNum(run.worldlyScore) + ws;
    let shieldNote = '';
    if (lv >= 90) {
      rt.activeBuffs.socialShieldCharges = Math.min(3, toNum(rt.activeBuffs.socialShieldCharges) + 1);
      shieldNote = '，Lv.90 更獲贈 1 次「貴人擋災（危機自動保命）」！';
    }
    summary = `主辦【${def.name}】！全體 ${metBoosted} 位已結識角色好感 +${affGain}、商業轉介紅利 $${cash.toLocaleString('en-US')}、世俗分 +${ws.toLocaleString('en-US')}，並獲得 2 回合貴人護航（全事件與死劫難度 -4）${shieldNote}`;
  } else if (skillKey === 'art') {
    rt.masterpieces += 1;
    const cash = toNum(tier.cash) || 6000000;
    const ws = toNum(tier.worldly) || 2400;
    const passiveAdd = toNum(tier.passivePerStack) || 650000;
    const artAff = toNum(tier.artNpcAff) || 6;
    rt.artPassiveTotal = toNum(rt.artPassiveTotal) + passiveAdd;
    run.money = Math.min(9.99e13, toNum(run.money) + cash);
    const artCaps = getStatCaps(run, gameData);
    run.mood = Math.max(toNum(run.mood), artCaps.mood);
    run.worldlyScore = toNum(run.worldlyScore) + ws;
    const mentorMap = cfg.npcSkillMentors || {};
    let artNpcBoosted = 0;
    for (const [npcId, st] of Object.entries(run.npcState || {})) {
      if (st && st.met && mentorMap[npcId]?.skill === 'art') {
        st.affection = Math.min(100, toNum(st.affection) + artAff);
        artNpcBoosted += 1;
      }
    }
    let inspNote = '';
    if (lv >= 90) {
      rt.activeBuffs.artInspirationCharges = Math.min(3, toNum(rt.activeBuffs.artInspirationCharges) + 1);
      inspNote = '，Lv.90 再贈 1 次「靈感直覺（下次檢定 +10）」！';
    }
    summary = `創作出第 ${rt.masterpieces} 件館藏代表作【${def.name}】！夜拍成交 $${cash.toLocaleString('en-US')}、心態回滿、世俗分 +${ws.toLocaleString('en-US')}、每回合版稅永久 +$${passiveAdd.toLocaleString('en-US')}（${artNpcBoosted} 位藝術圈角色好感 +${artAff}）${inspNote}`;
  }

  pushLog(run, `【流派主動技】${summary}`, 'gold');
  saveRun(run);
  if (isObj(meta)) saveMeta(meta);
  return { ok: true, skillKey, activeSkill: def, summary };
}

function getSkillMasteryConfig(gameData) {
  const raw = isObj(gameData && gameData.skillMastery) ? gameData.skillMastery : {};
  return {
    ...DEFAULT_SKILL_MASTERY_CFG,
    ...raw,
    tiers: Array.isArray(raw.tiers) && raw.tiers.length > 0 ? raw.tiers : DEFAULT_SKILL_MASTERY_CFG.tiers,
    skillsMeta: isObj(raw.skillsMeta) ? { ...DEFAULT_SKILL_MASTERY_CFG.skillsMeta, ...raw.skillsMeta } : DEFAULT_SKILL_MASTERY_CFG.skillsMeta,
    experts: Array.isArray(raw.experts) ? raw.experts : [],
    npcSkillMentors: isObj(raw.npcSkillMentors) ? raw.npcSkillMentors : {},
    grandmasterSeal: isObj(raw.grandmasterSeal) ? raw.grandmasterSeal : { startLevel: 5, growthBonus: 0.15 },
    perks: isObj(raw.perks) ? raw.perks : {},
    activeSkills: isObj(raw.activeSkills) ? raw.activeSkills : {},
    grandmasterEndings: isObj(raw.grandmasterEndings) ? raw.grandmasterEndings : {},
    sameTurnStackDecay: Array.isArray(raw.sameTurnStackDecay) && raw.sameTurnStackDecay.length > 0
      ? raw.sameTurnStackDecay
      : DEFAULT_SKILL_MASTERY_CFG.sameTurnStackDecay,
  };
}

function getSkillTierInfo(level, cfg) {
  const lv = clamp(toNum(level), 0, cfg.maxLevel || 100);
  const tiers = cfg.tiers;
  for (let i = 0; i < tiers.length; i++) {
    const t = tiers[i];
    const isLast = i === tiers.length - 1;
    if (lv >= toNum(t.min) && (lv < toNum(t.max) || (isLast && lv <= toNum(t.max)))) {
      return { tier: t, index: i, nextTier: tiers[i + 1] || null };
    }
  }
  return { tier: tiers[tiers.length - 1], index: tiers.length - 1, nextTier: null };
}

function getHiredExpertForSkill(run, skillKey, cfg) {
  const tutorId = isObj(run && run.skillTutors) ? run.skillTutors[skillKey] : null;
  if (!tutorId) return null;
  return cfg.experts.find((e) => e && e.id === tutorId && e.skill === skillKey) || null;
}

function getNpcMentorshipForSkill(run, skillKey, gameData, placedNpcIds = null) {
  const cfg = getSkillMasteryConfig(gameData);
  const mentorMap = cfg.npcSkillMentors;
  const npcState = isObj(run && run.npcState) ? run.npcState : {};
  const allNpcs = asArray(gameData && gameData.npcs);
  let passiveSum = 0;
  let activeCount = 0;
  const activeMentors = [];
  const metMentors = [];

  for (const [npcId, info] of Object.entries(mentorMap)) {
    if (!info || info.skill !== skillKey) continue;
    const st = npcState[npcId];
    if (!st || !st.met) continue;
    const aff = toNum(st.affection);
    const passive = aff >= 70 ? 0.12 : aff >= 50 ? 0.08 : aff >= 30 ? 0.04 : 0;
    passiveSum += passive;
    const npcObj = allNpcs.find((n) => n && n.id === npcId);
    const isPlaced = Boolean(placedNpcIds && placedNpcIds.has(npcId));
    if (isPlaced) {
      activeCount += 1;
      activeMentors.push({ id: npcId, name: npcObj?.name || npcId, title: info.title || '領域導師', affection: aff });
    }
    metMentors.push({
      id: npcId,
      name: npcObj?.name || npcId,
      title: info.title || '領域導師',
      affection: aff,
      passiveBonus: passive,
      isPlaced,
    });
  }

  metMentors.sort((a, b) => b.affection - a.affection);
  const passiveBonus = Math.min(toNum(cfg.maxNpcPassiveMult) || 0.45, Math.round(passiveSum * 1000) / 1000);
  const activeBonus = Math.min(
    toNum(cfg.maxNpcActiveTurnBonus) || 0.5,
    Math.round(activeCount * (toNum(cfg.npcActiveTurnBonusPerMentor) || 0.25) * 1000) / 1000
  );
  return {
    passiveBonus,
    activeBonus,
    totalBonus: Math.round((passiveBonus + activeBonus) * 1000) / 1000,
    activeMentors,
    metMentors: metMentors.slice(0, 6),
    metCount: metMentors.length,
  };
}

function applySkillGainWithCurve(run, rawSkillKey, rawPoints, totalMult, gameData, meta, npcId = null) {
  ensureSkillMasteryState(run);
  const sk = normalizeSkillKey(rawSkillKey, npcId, gameData);
  if (!sk) return { skillKey: null, gained: 0, newLevel: 0 };

  const cfg = getSkillMasteryConfig(gameData);
  const globalMaxLv = toNum(cfg.maxLevel) || 100;
  const maxGmPerRun = Math.max(1, toNum(cfg.maxGrandmastersPerRun) || 1);
  const secondaryCap = clamp(toNum(cfg.secondarySkillCapAfterGrandmaster) || 89, 50, globalMaxLv - 1);
  // 單周目宗師極境專注：若本局已有其他技能跨入 90+ 宗師極境（達上限），其他技能最高止於 89 級大師巔峰
  const otherGrandmasterCount = CORE_SKILLS.filter((k) => k !== sk && toNum(run.skills[k]) >= 90).length;
  const maxLv = otherGrandmasterCount >= maxGmPerRun ? secondaryCap : globalMaxLv;
  const prevInt = toNum(run.skills[sk]);
  const prevProg = toNum(run.skillProgress[sk]);
  let curVal = Math.min(maxLv, prevInt + prevProg);

  if (rawPoints <= 0) {
    if (rawPoints < 0) {
      const nextVal = Math.max(0, curVal + rawPoints);
      run.skills[sk] = Math.floor(nextVal);
      run.skillProgress[sk] = Math.round((nextVal - Math.floor(nextVal)) * 10000) / 10000;
      return { skillKey: sk, gained: nextVal - curVal, newLevel: run.skills[sk] };
    }
    return { skillKey: sk, gained: 0, newLevel: prevInt };
  }
  if (curVal >= maxLv) return { skillKey: sk, gained: 0, newLevel: maxLv };

  const prevTierIdx = getSkillTierInfo(curVal, cfg).index;
  const hasGmSeal = isObj(meta) && Array.isArray(meta.grandmasterSeals) && meta.grandmasterSeals.includes(sk);
  const sealMult = hasGmSeal ? 1 + (toNum(cfg.grandmasterSeal?.growthBonus) || 0.15) : 1;
  const studyCrossBonus = sk !== 'study' && toNum(run.skills?.study) >= 60 ? 1.12 : 1;
  const chalMods = getActiveChallengeModifiers(run, gameData);
  const chalSkillMult = toNum(chalMods.skillGainMult) || 1;
  const awakenedSkillMult = 1 + toNum(getAwakenedTraitModifiers(run, gameData).skillXpBonus);
  const effMult = Math.min(toNum(cfg.maxTotalBoostMult) || 2.8, Math.max(0.1, toNum(totalMult) || 1) * sealMult * studyCrossBonus * chalSkillMult * awakenedSkillMult);
  let remainingRaw = rawPoints * effMult;
  let guard = 0;
  while (remainingRaw > 1e-6 && curVal < maxLv && guard < 12) {
    guard += 1;
    const { tier } = getSkillTierInfo(curVal, cfg);
    const eff = Math.max(0.005, toNum(tier.efficiency) || 0.05);
    const cap = Math.min(maxLv, Math.max(curVal + 0.001, toNum(tier.max)));
    const maxRawInTier = (cap - curVal) / eff;
    if (remainingRaw <= maxRawInTier) {
      curVal += remainingRaw * eff;
      remainingRaw = 0;
    } else {
      curVal = cap;
      remainingRaw -= maxRawInTier;
    }
  }
  curVal = Math.min(maxLv, curVal);
  const newInt = Math.floor(curVal);
  const newProg = newInt >= maxLv ? 0 : Math.round((curVal - newInt) * 10000) / 10000;
  run.skills[sk] = newInt;
  run.skillProgress[sk] = newProg;

  const skillName = cfg.skillsMeta[sk]?.name || sk;
  const newTierInfo = getSkillTierInfo(newInt, cfg);
  if (prevInt < maxLv && newInt >= maxLv) {
    pushLog(run, `【登峰造極 · 宗師滿級】歷經數十載深耕與名師指點，你的「${skillName}」正式突破 100 級宗師極境！`, 'gold');
    if (isObj(meta)) {
      if (!Array.isArray(meta.grandmasterSeals)) meta.grandmasterSeals = [];
      if (!meta.grandmasterSeals.includes(sk)) {
        meta.grandmasterSeals.push(sk);
        pushLog(
          run,
          `【前世宗師印記銘刻】你的靈魂已永久銘刻「${skillName}宗師印記」！未來每一世開局自帶 Lv.${toNum(cfg.grandmasterSeal?.startLevel) || 5} 且成長速度永久 +${Math.round((toNum(cfg.grandmasterSeal?.growthBonus) || 0.15) * 100)}%！`,
          'golden'
        );
      }
    }
  } else if (newTierInfo.index > prevTierIdx) {
    pushLog(run, `【技藝晉階】你的「${skillName}」突破瓶頸，晉升至「${newTierInfo.tier.badge}」（${newInt} 級）！`, 'gold');
  }

  if (isObj(meta)) {
    if (!isObj(meta.peakSkills)) meta.peakSkills = {};
    meta.peakSkills[sk] = Math.max(toNum(meta.peakSkills[sk]), newInt);
  }
  return { skillKey: sk, gained: Math.round((curVal - (prevInt + prevProg)) * 1000) / 1000, newLevel: newInt };
}

export function hireSkillTutor(run, meta, tutorId, gameData) {
  if (!isObj(run)) return { ok: false, reason: '無效的遊戲狀態' };
  prepareRun(run);
  const cfg = getSkillMasteryConfig(gameData);
  const expert = cfg.experts.find((e) => e && e.id === tutorId);
  if (!expert) return { ok: false, reason: '找不到這位專家導師。' };

  if (toNum(run.age) < toNum(expert.minAge)) {
    return { ok: false, reason: `需年滿 ${expert.minAge} 歲才可聘請「${expert.name}」。` };
  }
  const current = getHiredExpertForSkill(run, expert.skill, cfg);
  if (current && current.id === expert.id) {
    return { ok: false, reason: `你目前已經聘請「${expert.name}」指導此領域。` };
  }
  if (current && toNum(current.tier) > toNum(expert.tier)) {
    return { ok: false, reason: `你已聘請更高階的「${current.name}」，無需降階聘用。` };
  }
  const perks = getSkillMasteryPerks(run, gameData);
  const tutorDisc = Math.min(0.4, toNum(perks.tradeDiscount));
  const cost = Math.round(Math.max(0, toNum(expert.hireCost)) * (1 - tutorDisc));
  if (toNum(run.money) < cost) {
    return { ok: false, reason: `資金不足（聘金需 $${cost.toLocaleString('en-US')}）。` };
  }

  run.money = toNum(run.money) - cost;
  run.skillTutors[expert.skill] = expert.id;
  const skillName = cfg.skillsMeta[expert.skill]?.name || expert.skill;
  pushLog(
    run,
    `【聘請名師】斥資 $${cost.toLocaleString('en-US')} 延攬「${expert.name}」為「${skillName}」私人導師（成長速度 +${Math.round(toNum(expert.growthBonus) * 100)}%，每回合顧問費 $${toNum(expert.upkeepPerTurn).toLocaleString('en-US')}）！`,
    'gold'
  );
  saveRun(run);
  if (isObj(meta)) saveMeta(meta);
  return { ok: true, expert };
}

export function dismissSkillTutor(run, skillKey, gameData) {
  if (!isObj(run) || !CORE_SKILLS.includes(skillKey)) return { ok: false, reason: '無效的技能領域' };
  prepareRun(run);
  const cfg = getSkillMasteryConfig(gameData);
  const current = getHiredExpertForSkill(run, skillKey, cfg);
  if (!current) return { ok: false, reason: '此技能目前未聘請專家私教。' };
  delete run.skillTutors[skillKey];
  pushLog(run, `【解約私教】已結束與「${current.name}」的私人指導合約，不再扣除每回合顧問費。`, 'system');
  saveRun(run);
  return { ok: true, dismissed: current };
}

export function getSkillMasterySummary(run, meta, gameData) {
  ensureSkillMasteryState(run);
  const cfg = getSkillMasteryConfig(gameData);
  const traitEffects = getTraitEffects(run, gameData);
  const borrowedEffects = getBorrowedTraitEffects(run, gameData);
  const placedNpcIds = new Set(
    asArray(run?.backpack?.placedBlocks)
      .filter((b) => b && b.isNpcBlock && b.npcId)
      .map((b) => b.npcId)
  );

  const rt = ensureSkillMasteryRuntime(run);
  const curTurn = toNum(run.turn) || 1;
  const activeSeals = Array.isArray(meta?.grandmasterSeals) ? meta.grandmasterSeals : [];
  const perksAgg = getSkillMasteryPerks(run, gameData);
  const tutorDisc = Math.min(0.4, toNum(perksAgg.tradeDiscount));
  const skills = CORE_SKILLS.map((sk) => {
    const level = toNum(run.skills[sk]);
    const progress = toNum(run.skillProgress[sk]);
    const maxGmPerRun = Math.max(1, toNum(cfg.maxGrandmastersPerRun) || 1);
    const secondaryCap = clamp(toNum(cfg.secondarySkillCapAfterGrandmaster) || 89, 50, (toNum(cfg.maxLevel) || 100) - 1);
    const otherGmSkills = CORE_SKILLS.filter((k) => k !== sk && toNum(run.skills[k]) >= 90);
    const effectiveCap = otherGmSkills.length >= maxGmPerRun ? secondaryCap : (toNum(cfg.maxLevel) || 100);
    const cappedBySingularFocus = otherGmSkills.length >= maxGmPerRun;
    const exactLevel = Math.min(cfg.maxLevel, Math.round((level + progress) * 100) / 100);
    const { tier, nextTier } = getSkillTierInfo(level, cfg);
    const hiredExpert = getHiredExpertForSkill(run, sk, cfg);
    const expertBonus = hiredExpert ? toNum(hiredExpert.growthBonus) : 0;
    const npcMentors = getNpcMentorshipForSkill(run, sk, gameData, placedNpcIds);
    const traitMult = toNum(traitEffects[`${sk}ExpMultiplier`]) || 1;
    const borrowMult = toNum(borrowedEffects[`${sk}ExpMultiplier`]) || 1;
    const peakVal = toNum(meta?.peakSkills?.[sk]);
    const rebirthMult = peakVal > 0 && level < peakVal * (toNum(cfg.rebirthCatchupRatio) || 0.6)
      ? (toNum(cfg.rebirthCatchupMult) || 1.15)
      : 1;
    const hasGrandmasterSeal = activeSeals.includes(sk);
    const sealMult = hasGrandmasterSeal ? 1 + (toNum(cfg.grandmasterSeal?.growthBonus) || 0.15) : 1;
    const studyCrossMult = sk !== 'study' && toNum(run.skills?.study) >= 60 ? 1.12 : 1;
    const rawSpeedMult = traitMult * borrowMult * (1 + expertBonus + npcMentors.totalBonus) * rebirthMult * sealMult * studyCrossMult;
    const totalSpeedMult = Math.min(toNum(cfg.maxTotalBoostMult) || 2.6, Math.round(rawSpeedMult * 100) / 100);
    const perkList = asArray(cfg.perks?.[sk]).map((p) => ({
      ...p,
      unlocked: level >= toNum(p.level),
    }));
    const activeDef = isObj(cfg.activeSkills) ? cfg.activeSkills[sk] : null;
    let activeSkillInfo = null;
    if (activeDef) {
      const unlockLv = toNum(activeDef.unlockLevel) || 40;
      const unlocked = level >= unlockLv;
      const cdRem = Math.max(0, toNum(rt.cooldowns[sk]) - curTurn);
      const cost = isObj(activeDef.cost) ? activeDef.cost : {};
      const needEnergy = toNum(activeDef.energyCost !== undefined ? activeDef.energyCost : cost.energy);
      const needMood = toNum(activeDef.moodCost !== undefined ? activeDef.moodCost : cost.mood);
      const needMoney = toNum(activeDef.moneyCost !== undefined ? activeDef.moneyCost : cost.money);
      const energyOk = toNum(run.energy) >= needEnergy;
      const moodOk = toNum(run.mood) >= needMood;
      const moneyOk = toNum(run.money) >= needMoney;
      let blockReason = '';
      if (!unlocked) blockReason = `需達 Lv.${unlockLv}`;
      else if (cdRem > 0) blockReason = `冷卻中（剩 ${cdRem} 回合）`;
      else if (!energyOk) blockReason = `精力不足（需 ${needEnergy}）`;
      else if (!moodOk) blockReason = `心態不足（需 ${needMood}）`;
      else if (!moneyOk) blockReason = `資金不足（需 $${needMoney.toLocaleString('en-US')}）`;
      activeSkillInfo = {
        ...activeDef,
        skillKey: sk,
        unlocked,
        cooldownRemaining: cdRem,
        energyCost: needEnergy,
        canCast: unlocked && cdRem === 0 && energyOk && moodOk && moneyOk,
        blockReason,
      };
    }
    const experts = cfg.experts
      .filter((e) => e && e.skill === sk)
      .sort((a, b) => toNum(a.tier) - toNum(b.tier))
      .map((e) => {
        const effectiveHireCost = Math.round(toNum(e.hireCost) * (1 - tutorDisc));
        const effectiveUpkeep = Math.round(toNum(e.upkeepPerTurn) * (1 - tutorDisc));
        return {
          ...e,
          effectiveHireCost,
          effectiveUpkeep,
          hired: Boolean(hiredExpert && hiredExpert.id === e.id),
          superseded: Boolean(hiredExpert && toNum(hiredExpert.tier) > toNum(e.tier)),
          canAfford: toNum(run.money) >= effectiveHireCost,
          ageMet: toNum(run.age) >= toNum(e.minAge),
        };
      });
    return {
      key: sk,
      name: cfg.skillsMeta[sk]?.name || sk,
      icon: cfg.skillsMeta[sk]?.icon || '⭐',
      desc: cfg.skillsMeta[sk]?.desc || '',
      level,
      progressPct: level >= cfg.maxLevel ? 100 : Math.round(progress * 100),
      exactLevel,
      maxLevel: cfg.maxLevel,
      effectiveCap,
      cappedBySingularFocus,
      isGrandmaster: level >= cfg.maxLevel,
      tier,
      nextTier,
      efficiencyPct: Math.round(toNum(tier.efficiency) * 1000) / 10,
      hiredExpert,
      expertBonusPct: Math.round(expertBonus * 100),
      npcMentors,
      rebirthActive: rebirthMult > 1,
      hasGrandmasterSeal,
      perks: perkList,
      unlockedPerkCount: perkList.filter((p) => p.unlocked).length,
      activeSkill: activeSkillInfo,
      grandmasterEnding: isObj(cfg.grandmasterEndings) ? cfg.grandmasterEndings[sk] || null : null,
      totalSpeedMult,
      experts,
    };
  });

  const grandmasterCount = skills.filter((s) => s.isGrandmaster).length;
  const totalUpkeep = skills.reduce(
    (sum, s) => sum + (s.hiredExpert ? Math.round(toNum(s.hiredExpert.upkeepPerTurn) * (1 - tutorDisc)) : 0),
    0
  );
  const unlockedActiveSkills = skills.map((s) => s.activeSkill).filter((a) => a && a.unlocked);
  const readyActiveSkills = unlockedActiveSkills.filter((a) => a.canCast);
  return {
    maxLevel: cfg.maxLevel,
    maxTotalBoostMult: cfg.maxTotalBoostMult,
    sameTurnStackDecay: cfg.sameTurnStackDecay,
    tiers: cfg.tiers,
    skills,
    grandmasterCount,
    grandmasterSeals: activeSeals,
    grandmasterSealConfig: cfg.grandmasterSeal,
    activeBuffs: { ...rt.activeBuffs },
    runtimeStats: {
      patents: rt.patents,
      acquisitions: rt.acquisitions,
      macroStrikes: rt.macroStrikes,
      summitsHosted: rt.summitsHosted,
      masterpieces: rt.masterpieces,
    },
    unlockedActiveSkills,
    readyActiveSkills,
    totalUpkeep,
  };
}

/* ------------------------------------------------------------------ */
/* 毛孩寵物系統（18歲領養、多隻疊加陪伴、貓省心／狗強Buff、RNG 壽命）     */
/* ------------------------------------------------------------------ */

function ensurePetsState(run) {
  if (!isObj(run.pets)) {
    run.pets = {
      owned: [],
      nextSeq: 1,
      totalAdopted: 0,
      totalNaturalPassed: 0,
      totalNeglectDeaths: 0,
    };
  }
  if (!Array.isArray(run.pets.owned)) run.pets.owned = [];
  if (!Number.isFinite(Number(run.pets.nextSeq))) run.pets.nextSeq = run.pets.owned.length + 1;
  if (!Number.isFinite(Number(run.pets.totalAdopted))) run.pets.totalAdopted = run.pets.owned.length;
  if (!Number.isFinite(Number(run.pets.totalNaturalPassed))) run.pets.totalNaturalPassed = 0;
  if (!Number.isFinite(Number(run.pets.totalNeglectDeaths))) run.pets.totalNeglectDeaths = 0;
  return run.pets;
}

function getPetsConfig(gameData) {
  const cfg = isObj(gameData?.pets?.config) ? gameData.pets.config : {};
  return {
    minAge: toNum(cfg.minAge) || 18,
    maxActivePets: toNum(cfg.maxActivePets) || 6,
    catCareUnit: toNum(cfg.catCareUnit) || 1,
    dogCareUnit: toNum(cfg.dogCareUnit) || 2,
    catNeglectFatalTurns: toNum(cfg.catNeglectFatalTurns) || 3,
    dogNeglectFatalTurns: toNum(cfg.dogNeglectFatalTurns) || 2,
    neglectDeathPenalty: isObj(cfg.neglectDeathPenalty)
      ? cfg.neglectDeathPenalty
      : { mood: -18, energy: -8 },
    interactBonusPerTurn: isObj(cfg.interactBonusPerTurn)
      ? cfg.interactBonusPerTurn
      : { mood: 1 },
  };
}

function getPetBreeds(gameData) {
  return asArray(gameData?.pets?.breeds).filter((b) => isObj(b) && b.id);
}

function findPetBreed(gameData, breedId) {
  return getPetBreeds(gameData).find((b) => b.id === breedId) || null;
}

function computePlannedPetCare(run, gameData) {
  const acts = asArray(gameData?.activities);
  let pts = 0;
  for (const b of asArray(run?.backpack?.placedBlocks)) {
    if (!b || b.isNpcBlock || !b.activityId) continue;
    const act = findById(acts, b.activityId);
    if (act && isObj(act.effects) && toNum(act.effects.petCarePoints) > 0) {
      pts += toNum(act.effects.petCarePoints);
    }
  }
  return pts;
}

function syncPetMaxHealthCache(run, gameData) {
  const pState = ensurePetsState(run);
  let bonus = 0;
  for (const pet of pState.owned) {
    if (!pet || !pet.alive) continue;
    const breed = findPetBreed(gameData, pet.breedId);
    if (breed && isObj(breed.turnBuff) && toNum(breed.turnBuff.maxHealth) > 0) {
      bonus += toNum(breed.turnBuff.maxHealth);
    }
  }
  run._petMaxHealthBonus = bonus;
  return bonus;
}

function formatBonusSummary(bonus) {
  if (!isObj(bonus)) return '';
  const attrMap = { body: '體魄', intelligence: '智力', willpower: '意志', charisma: '魅力', luck: '運氣' };
  const skillMap = { study: '學習', work: '職場', invest: '投資', social: '社交', art: '藝術' };
  const parts = [];
  if (toNum(bonus.health) > 0) parts.push(`健康+${toNum(bonus.health)}`);
  if (toNum(bonus.mood) > 0) parts.push(`心態+${toNum(bonus.mood)}`);
  if (toNum(bonus.energy) > 0) parts.push(`精力+${toNum(bonus.energy)}`);
  if (toNum(bonus.maxHealth) > 0) parts.push(`健康上限+${toNum(bonus.maxHealth)}`);
  if (isObj(bonus.attributes)) {
    for (const [k, v] of Object.entries(bonus.attributes)) {
      if (toNum(v) > 0) parts.push(`${attrMap[k] || k}+${toNum(v)}`);
    }
  }
  if (isObj(bonus.skills)) {
    for (const [k, v] of Object.entries(bonus.skills)) {
      if (toNum(v) > 0) parts.push(`${skillMap[k] || k}+${toNum(v)}`);
    }
  }
  return parts.join('、');
}

export function getPetSummary(run, gameData) {
  prepareRun(run);
  const pState = ensurePetsState(run);
  const cfg = getPetsConfig(gameData);
  const breeds = getPetBreeds(gameData);
  syncPetMaxHealthCache(run, gameData);
  const petSysFx = getCombinedSystemTraitBonuses(run, gameData);
  const petNeedMult = toNum(petSysFx.petNeedDecayMult) || 1;

  const enrichPet = (pet) => {
    const breed = findPetBreed(gameData, pet.breedId);
    const fatalLimit = pet.species === 'dog' ? cfg.dogNeglectFatalTurns : cfg.catNeglectFatalTurns;
    const petAge = Math.max(0, roundNum((toNum(run.age) - toNum(pet.adoptedAge)) * 10) / 10);
    const baseCare = toNum(breed?.careCost) || (pet.species === 'dog' ? cfg.dogCareUnit : cfg.catCareUnit);
    const effCare = Math.max(1, Math.round(baseCare * petNeedMult));
    return {
      ...pet,
      age: pet.alive ? petAge : toNum(pet.age),
      careCost: effCare,
      baseCareCost: baseCare,
      fatalLimit,
      breedName: breed?.name || pet.breedId,
      shortName: breed?.shortName || pet.breedId,
      speciesLabel: breed?.speciesLabel || (pet.species === 'dog' ? '狗狗' : '貓咪'),
      sprite: breed?.sprite || 'assets/game/pets/pet_cat_orange.png',
      walkSpeed: toNum(breed?.walkSpeed) || (pet.species === 'dog' ? 46 : 28),
      buffSummary: breed?.buffSummary || '',
      idleQuotes: asArray(breed?.idleQuotes),
      petQuotes: asArray(breed?.petQuotes),
      hungryQuotes: asArray(breed?.hungryQuotes),
      interactedThisTurn: toNum(pet.interactedTurn) === toNum(run.turn),
    };
  };

  const livingPets = pState.owned.filter((p) => p && p.alive).map(enrichPet);
  const memorialPets = pState.owned.filter((p) => p && !p.alive).map(enrichPet);
  const totalRequiredCare = livingPets.reduce((s, p) => s + p.careCost, 0);
  const plannedCare = computePlannedPetCare(run, gameData);
  const needsAttentionCount = livingPets.filter((p) => toNum(p.neglectTurns) > 0).length;

  // 彙整目前所有存活毛孩的合計 Buff
  const totalBuff = { health: 0, mood: 0, energy: 0, maxHealth: 0, attributes: {}, skills: {} };
  for (const pet of livingPets) {
    const breed = findPetBreed(gameData, pet.breedId);
    const tb = breed?.turnBuff;
    if (!isObj(tb)) continue;
    totalBuff.health += toNum(tb.health);
    totalBuff.mood += toNum(tb.mood);
    totalBuff.energy += toNum(tb.energy);
    totalBuff.maxHealth += toNum(tb.maxHealth);
    if (isObj(tb.attributes)) {
      for (const [k, v] of Object.entries(tb.attributes)) {
        totalBuff.attributes[k] = toNum(totalBuff.attributes[k]) + toNum(v);
      }
    }
    if (isObj(tb.skills)) {
      for (const [k, v] of Object.entries(tb.skills)) {
        totalBuff.skills[k] = toNum(totalBuff.skills[k]) + toNum(v);
      }
    }
  }

  return {
    unlocked: toNum(run.age) >= cfg.minAge,
    minAge: cfg.minAge,
    maxActivePets: cfg.maxActivePets,
    catCareUnit: cfg.catCareUnit,
    dogCareUnit: cfg.dogCareUnit,
    catNeglectFatalTurns: cfg.catNeglectFatalTurns,
    dogNeglectFatalTurns: cfg.dogNeglectFatalTurns,
    livingPets,
    memorialPets,
    totalRequiredCare,
    plannedCare,
    careShortfall: Math.max(0, totalRequiredCare - plannedCare),
    needsAttentionCount,
    totalBuffSummary: formatBonusSummary(totalBuff) || '尚無毛孩 Buff',
    totalAdopted: pState.totalAdopted,
    totalNaturalPassed: pState.totalNaturalPassed,
    totalNeglectDeaths: pState.totalNeglectDeaths,
    breeds: breeds.map((b) => ({
      ...b,
      affordable: toNum(run.money) >= toNum(b.costMoney),
      ownedCount: livingPets.filter((p) => p.breedId === b.id).length,
      naturalBonusText: formatBonusSummary(b.naturalPassBonus),
    })),
  };
}

export function adoptPet(run, meta, breedId, customName, gameData) {
  prepareRun(run);
  prepareMeta(meta);
  const pState = ensurePetsState(run);
  const cfg = getPetsConfig(gameData);

  if (toNum(run.age) < cfg.minAge) {
    return { ok: false, reason: `需年滿 ${cfg.minAge} 歲獨立生活後才可領養毛孩！` };
  }
  const living = pState.owned.filter((p) => p && p.alive);
  if (living.length >= cfg.maxActivePets) {
    return { ok: false, reason: `家中最多同時照顧 ${cfg.maxActivePets} 隻毛孩，請先好好陪伴牠們！` };
  }
  const breed = findPetBreed(gameData, breedId);
  if (!breed) return { ok: false, reason: '找不到該寵物品種資料。' };
  const petSysFx = getCombinedSystemTraitBonuses(run, gameData, meta);
  const cost = Math.max(0, Math.round(toNum(breed.costMoney) * (1 - clamp(toNum(petSysFx.petUpkeepDiscount), 0, 0.75))));
  if (toNum(run.money) < cost) {
    return { ok: false, reason: `資金不足（領養與添購用品需 $${cost.toLocaleString('en-US')}）。` };
  }

  const range = Array.isArray(breed.lifespanRange) && breed.lifespanRange.length >= 2
    ? [toNum(breed.lifespanRange[0]) || 10, toNum(breed.lifespanRange[1]) || 16]
    : [11, 16];
  const minLife = Math.min(range[0], range[1]);
  const maxLife = Math.max(range[0], range[1]);
  const rolledLifespan = minLife + Math.floor(Math.random() * (maxLife - minLife + 1)) + Math.max(0, toNum(petSysFx.petLongevityBonus));

  const usedNames = new Set(pState.owned.map((p) => p.name));
  const trimmed = typeof customName === 'string' ? customName.trim().slice(0, 12) : '';
  const defaultPool = asArray(breed.defaultNames);
  const fallbackName =
    defaultPool.find((n) => !usedNames.has(n)) ||
    `${breed.shortName || '毛孩'}${pState.nextSeq}號`;
  const finalName = trimmed || fallbackName;

  run.money = roundNum(toNum(run.money) - cost);
  const uid = `pet_${pState.nextSeq++}_${breed.id}`;
  const pet = {
    uid,
    breedId: breed.id,
    species: breed.species === 'dog' ? 'dog' : 'cat',
    name: finalName,
    adoptedAge: toNum(run.age),
    lifespan: rolledLifespan,
    age: 0,
    alive: true,
    passedNaturally: false,
    diedByNeglect: false,
    neglectTurns: 0,
    interactedTurn: 0,
    totalCaredTurns: 0,
    naturalPassSummary: '',
  };
  pState.owned.push(pet);
  pState.totalAdopted += 1;
  syncPetMaxHealthCache(run, gameData);

  if (isObj(meta)) {
    if (!Array.isArray(meta.petCollection)) meta.petCollection = [];
    if (!meta.petCollection.includes(breed.id)) meta.petCollection.push(breed.id);
  }

  const newTotalCare = getPetSummary(run, gameData).totalRequiredCare;
  pushLog(
    run,
    `【迎來毛孩】你領養了${breed.shortName}「${finalName}」（花費 $${cost.toLocaleString('en-US')}）！牠正在房間裡好奇地四處張望～（目前全屋毛孩每回合需 ${newTotalCare} 點陪伴值，請記得在時間背包安排陪伴！）`,
    'gold'
  );
  return { ok: true, pet, totalRequiredCare: newTotalCare };
}

export function interactWithPet(run, petUid, gameData) {
  prepareRun(run);
  const pState = ensurePetsState(run);
  const cfg = getPetsConfig(gameData);
  const pet = pState.owned.find((p) => p && p.uid === petUid && p.alive);
  if (!pet) return { ok: false, reason: '找不到該位存活毛孩。' };
  const breed = findPetBreed(gameData, pet.breedId);
  const isHungry = toNum(pet.neglectTurns) > 0;
  const quotePool = isHungry ? asArray(breed?.hungryQuotes) : asArray(breed?.petQuotes);
  const quote = quotePool.length > 0
    ? quotePool[Math.floor(Math.random() * quotePool.length)]
    : (pet.species === 'dog' ? '汪汪！開心地搖著尾巴❤️' : '呼嚕呼嚕～蹭蹭你❤️');

  let bonusApplied = false;
  let moodGainApplied = 0;
  if (toNum(pet.interactedTurn) !== toNum(run.turn)) {
    pet.interactedTurn = toNum(run.turn);
    const petSysFx = getCombinedSystemTraitBonuses(run, gameData);
    const moodGain = (toNum(cfg.interactBonusPerTurn?.mood) || 1) + Math.max(0, toNum(petSysFx.petInteractBonus));
    if (!isHungry && moodGain > 0) {
      const caps = getStatCaps(run, gameData);
      run.mood = clamp(toNum(run.mood) + moodGain, 0, caps.mood);
      bonusApplied = true;
      moodGainApplied = moodGain;
    }
  }
  return {
    ok: true,
    petUid: pet.uid,
    petName: pet.name,
    species: pet.species,
    quote,
    isHungry,
    bonusApplied,
    moodGain: moodGainApplied,
  };
}

function resolvePetsTurnCareAndBuffs(run, petCarePointsGain, gameData) {
  const pState = ensurePetsState(run);
  const cfg = getPetsConfig(gameData);
  const living = pState.owned.filter((p) => p && p.alive);
  if (living.length === 0) {
    run._petMaxHealthBonus = 0;
    return;
  }

  // 優先照顧最需要陪伴的毛孩（連續疏忽次數高者優先，其次狗狗優先於貓咪）
  const ordered = living.slice().sort((a, b) => {
    const nd = toNum(b.neglectTurns) - toNum(a.neglectTurns);
    if (nd !== 0) return nd;
    if (a.species !== b.species) return a.species === 'dog' ? -1 : 1;
    return a.adoptedAge - b.adoptedAge;
  });

  let remainingCare = toNum(petCarePointsGain);
  const caredNames = [];
  const petSysFx = getCombinedSystemTraitBonuses(run, gameData);
  const petBuffMult = Math.max(1, toNum(petSysFx.petBuffMult) || 1);
  const petNeedMult = toNum(petSysFx.petNeedDecayMult) || 1;

  for (const pet of ordered) {
    const breed = findPetBreed(gameData, pet.breedId);
    const baseReq = toNum(breed?.careCost) || (pet.species === 'dog' ? cfg.dogCareUnit : cfg.catCareUnit);
    const req = Math.max(1, Math.round(baseReq * petNeedMult));
    const fatalLimit = pet.species === 'dog' ? cfg.dogNeglectFatalTurns : cfg.catNeglectFatalTurns;

    if (remainingCare >= req) {
      remainingCare -= req;
      pet.neglectTurns = 0;
      pet.totalCaredTurns = toNum(pet.totalCaredTurns) + 1;
      caredNames.push(pet.name);

      // 套用該品種每回合 Buff（狗狗 Buff 明顯較強，貓咪輕鬆療癒）
      const tb = breed?.turnBuff;
      if (isObj(tb)) {
        if (toNum(tb.health) > 0) run.health = toNum(run.health) + Math.round(toNum(tb.health) * petBuffMult);
        if (toNum(tb.mood) > 0) run.mood = toNum(run.mood) + Math.round(toNum(tb.mood) * petBuffMult);
        if (toNum(tb.energy) > 0) run.energy = toNum(run.energy) + Math.round(toNum(tb.energy) * petBuffMult);
        if (isObj(tb.attributes)) {
          for (const [k, v] of Object.entries(tb.attributes)) {
            if (toNum(v) > 0) run.attributes[k] = clamp(toNum(run.attributes[k]) + Math.round(toNum(v) * petBuffMult), 1, 999);
          }
        }
        if (isObj(tb.skills)) {
          for (const [k, v] of Object.entries(tb.skills)) {
            if (toNum(v) > 0) applySkillGainWithCurve(run, k, toNum(v) * petBuffMult, 1, gameData, null);
          }
        }
      }
    } else {
      pet.neglectTurns = toNum(pet.neglectTurns) + 1;
      if (pet.neglectTurns >= fatalLimit) {
        pet.alive = false;
        pet.diedByNeglect = true;
        pet.age = Math.max(0, roundNum((toNum(run.age) - toNum(pet.adoptedAge)) * 10) / 10);
        pState.totalNeglectDeaths += 1;
        const pen = cfg.neglectDeathPenalty;
        const petPenCaps = getStatCaps(run, gameData);
        run.mood = clamp(toNum(run.mood) + toNum(pen.mood), 0, petPenCaps.mood);
        run.energy = clamp(toNum(run.energy) + toNum(pen.energy), 0, petPenCaps.energy);
        pushLog(
          run,
          `【痛失毛孩】因為連續 ${pet.neglectTurns} 回合未在時間背包安排足夠陪伴，你的${breed?.shortName || '毛孩'}「${pet.name}」在孤單與飢餓中永遠離開了…（心態 ${toNum(pen.mood)}、精力 ${toNum(pen.energy)}）`,
          'danger'
        );
      } else {
        pushLog(
          run,
          `【毛孩渴求陪伴】本回合陪伴值不足，你的${breed?.shortName || '毛孩'}「${pet.name}」（需 ${req} 點）孤單地守在門邊（連續疏忽 ${pet.neglectTurns}/${fatalLimit} 回合，再不陪伴將會離世！）。`,
          'system'
        );
      }
    }
  }

  if (caredNames.length > 0) {
    pushLog(
      run,
      `【毛孩相伴】本回合妥善照料了 ${caredNames.join('、')}（投入 ${toNum(petCarePointsGain)} 點陪伴值），毛孩滿滿的愛化作專屬 Buff 守護著你！`,
      'npc'
    );
  }
  syncPetMaxHealthCache(run, gameData);
}

function advancePetsLifespan(run, gameData) {
  const pState = ensurePetsState(run);
  for (const pet of pState.owned) {
    if (!pet || !pet.alive) continue;
    const petAge = Math.max(0, roundNum((toNum(run.age) - toNum(pet.adoptedAge)) * 10) / 10);
    pet.age = petAge;
    if (petAge >= toNum(pet.lifespan)) {
      pet.alive = false;
      pet.passedNaturally = true;
      pState.totalNaturalPassed += 1;
      const breed = findPetBreed(gameData, pet.breedId);
      const bonus = breed?.naturalPassBonus;
      if (isObj(bonus)) {
        const petPassCaps = getStatCaps(run, gameData);
        if (toNum(bonus.mood) > 0) run.mood = clamp(toNum(run.mood) + toNum(bonus.mood), 0, petPassCaps.mood);
        if (isObj(bonus.attributes)) {
          for (const [k, v] of Object.entries(bonus.attributes)) {
            if (toNum(v) > 0) run.attributes[k] = clamp(toNum(run.attributes[k]) + toNum(v), 1, 999);
          }
        }
        if (isObj(bonus.skills)) {
          for (const [k, v] of Object.entries(bonus.skills)) {
            if (toNum(v) > 0) applySkillGainWithCurve(run, k, toNum(v) * 1.4, 1, gameData, null);
          }
        }
      }
      const bonusText = formatBonusSummary(bonus);
      pet.naturalPassSummary = bonusText;
      pushLog(
        run,
        `【彩虹橋 · 壽終正寢】陪伴你走過 ${pet.lifespan} 年暖心歲月的${breed?.shortName || '毛孩'}「${pet.name}」在陽光下安詳睡去、壽終正寢。沒有遺憾與負面狀態，牠留下的溫柔力量化作永久祝福：${bonusText}！`,
        'gold'
      );
    }
  }
  syncPetMaxHealthCache(run, gameData);
}

function addTraitToRun(run, meta, traitId, gameData) {
  if (typeof traitId !== 'string' || !traitId || !isObj(run)) return false;
  if (!Array.isArray(run.traits)) run.traits = [];
  const isNew = !run.traits.includes(traitId);
  if (isNew) run.traits.push(traitId);
  if (isObj(meta)) {
    if (!Array.isArray(meta.unlockedTraits)) meta.unlockedTraits = [];
    if (!meta.unlockedTraits.includes(traitId)) meta.unlockedTraits.push(traitId);
  }
  if (isNew) {
    const def = findById(gameData && gameData.traits, traitId);
    const maxSlots = getMaxEquippedTraitSlots(meta);
    if (!Array.isArray(run.equippedTraitIds)) run.equippedTraitIds = [];
    let slotNote = '';
    if (def && !isTraitPermanent(def)) {
      if (run.equippedTraitIds.length < maxSlots && !run.equippedTraitIds.includes(traitId)) {
        run.equippedTraitIds.push(traitId);
        slotNote = `（已自動裝備至核心槽位 ${run.equippedTraitIds.length}/${maxSlots}）`;
      } else if (!run.equippedTraitIds.includes(traitId)) {
        slotNote = `（核心槽位已滿 ${run.equippedTraitIds.length}/${maxSlots}，可於書架切換配裝）`;
      }
    }
    pushLog(run, `獲得詞條：${def ? def.name : traitId}${slotNote}`, 'trait');
  }
  return isNew;
}

function markTriggered(run, key) {
  if (!key || run.triggeredEvents.includes(key)) return;
  run.triggeredEvents.push(key);
}

/* ------------------------------------------------------------------ */
/* 階段資訊                                                            */
/* ------------------------------------------------------------------ */

export function getStageInfo(age) {
  const a = toNum(age);
  if (a < 22) return { stage: 'student', label: '求學期', ageStep: 0.5 };
  if (a < 35) return { stage: 'prime', label: '黃金衝刺期', ageStep: 0.25 };
  if (a < 55) return { stage: 'midlife', label: '中年守成期', ageStep: 1 };
  return { stage: 'late', label: '晚年終局期', ageStep: 2 };
}

export function getBackpackDimsForAge(age, body = 10, hasButler = false) {
  const a = toNum(age);
  let dims;
  // Batch B：童年 5×5 (25格) → 少年 6×6 (36格) → 成年 7×7 (49格)；資深大管家額外 +1 欄
  if (a < 12) dims = { cols: 5, rows: 5 };
  else if (a < 18) dims = { cols: 6, rows: 6 };
  else dims = { cols: 7, rows: 7 };
  if (hasButler) dims.cols = Math.min(8, dims.cols + 1);
  return dims;
}

const SKILL_NAME_MAP = { study: '學習', work: '職場', invest: '投資', social: '社交', art: '藝術' };

export function getActivityUnlockStatus(run, activity, gameData, meta = null) {
  if (!isObj(activity)) {
    return {
      unlocked: false,
      canUnlock: false,
      unmetReasons: ['活動不存在'],
      conditions: [],
      costMoney: 0,
      baseCostMoney: 0,
      discoveredInPastRun: false,
      freeTags: [],
    };
  }
  const discoveredInPastRun =
    isObj(meta) && Array.isArray(meta.discoveredActivities) && meta.discoveredActivities.includes(activity.id);

  if (activity.isMandatory || !isObj(activity.unlock)) {
    return {
      unlocked: true,
      canUnlock: true,
      unmetReasons: [],
      conditions: [],
      costMoney: 0,
      baseCostMoney: 0,
      discoveredInPastRun,
      freeTags: [],
    };
  }
  prepareRun(run);
  if (run.unlockedActivities.includes(activity.id)) {
    return {
      unlocked: true,
      canUnlock: true,
      unmetReasons: [],
      conditions: [],
      costMoney: 0,
      baseCostMoney: 0,
      discoveredInPastRun,
      freeTags: [],
    };
  }

  const u = activity.unlock;
  const rawBaseCost = Math.max(0, toNum(u.costMoney));
  let costMoney = discoveredInPastRun ? Math.round(rawBaseCost * 0.7) : rawBaseCost;
  const unmetReasons = [];
  const conditions = [];
  const freeTags = [];

  if (activity.minAge !== undefined) {
    const minAge = toNum(activity.minAge);
    const curAge = toNum(run.age);
    const met = curAge >= minAge;
    conditions.push({ met, text: `年齡達 ${minAge} 歲（目前 ${Math.floor(curAge)} 歲）` });
    if (!met) unmetReasons.push(`需達 ${minAge} 歲`);
  }

  if (!discoveredInPastRun) {
    if (u.requireExamScore !== undefined) {
      const reqEx = toNum(u.requireExamScore);
      const curEx = toNum(run.bestExamScore);
      const met = curEx >= reqEx;
      conditions.push({ met, text: `考試檢定最高達 ${reqEx} 分（目前 ${curEx}）` });
      if (!met) unmetReasons.push(`需考試檢定曾達 ${reqEx} 分（目前最高 ${curEx}）`);
    }
    if (isObj(u.requireSkill)) {
      const cur = Math.floor(toNum(run.skills && run.skills[u.requireSkill.key]));
      const req = toNum(u.requireSkill.value);
      const label = SKILL_NAME_MAP[u.requireSkill.key] || u.requireSkill.key;
      const met = cur >= req;
      conditions.push({ met, text: `${label}技能 ≥ ${req}（目前 ${cur}）` });
      if (!met) unmetReasons.push(`需${label}技能 ≥ ${req}（目前 ${cur}）`);
    }
    if (isObj(u.requireActivity)) {
      const reqId = u.requireActivity.id;
      const reqCount = toNum(u.requireActivity.count) || 1;
      const curCount = toNum(run.activityUsage && run.activityUsage[reqId]);
      const reqAct = findById(gameData && gameData.activities, reqId);
      const reqName = reqAct ? reqAct.name : reqId;
      const met = curCount >= reqCount;
      conditions.push({ met, text: `進行「${reqName}」${reqCount} 次（目前 ${curCount}/${reqCount}）` });
      if (!met) unmetReasons.push(`需先進行「${reqName}」${reqCount} 次（目前 ${curCount}/${reqCount}）`);
    }
  }

  // 多元減免／免費解鎖途徑：時間累積（freeByTime）、考試優異保送（freeByExam）、NPC 關係引薦（npcSponsor）
  let timeFreeMet = false;
  let examFreeMet = false;
  let sponsorMet = false;
  let sponsorLabel = '';

  if (isObj(u.freeByTime) && u.freeByTime.id) {
    const fId = u.freeByTime.id;
    const fCount = toNum(u.freeByTime.count) || 3;
    const curUse = toNum(run.activityUsage && run.activityUsage[fId]);
    const fAct = findById(gameData && gameData.activities, fId);
    const fName = fAct ? fAct.name : fId;
    if (curUse >= fCount) {
      timeFreeMet = true;
      costMoney = 0;
      freeTags.push(`⏳ 時間熟練免費（${fName} ${curUse}/${fCount}）`);
    } else {
      conditions.push({ met: false, text: `省錢途徑：多做「${fName}」至 ${fCount} 次可免費領悟（目前 ${curUse}/${fCount}）` });
    }
  }

  if (!timeFreeMet && u.freeByExam !== undefined) {
    const fEx = toNum(u.freeByExam);
    const curEx = toNum(run.bestExamScore);
    if (curEx >= fEx) {
      examFreeMet = true;
      costMoney = 0;
      freeTags.push(`🎓 考試 ≥ ${fEx} 資優免費`);
    } else {
      conditions.push({ met: false, text: `省錢途徑：考試曾達 ${fEx} 分可免學費（目前 ${curEx}）` });
    }
  }

  if (!timeFreeMet && !examFreeMet && isObj(u.npcSponsor) && u.npcSponsor.npcId) {
    const sp = u.npcSponsor;
    const npcDef = findById(gameData && gameData.npcs, sp.npcId);
    const npcName = npcDef ? npcDef.name : sp.npcId;
    const reqAff = toNum(sp.minAffection, 40);
    const disc = Math.max(0.1, Math.min(1, toNum(sp.discountRate, 1)));
    const stNpc = run.npcState?.[sp.npcId];
    const curAff = stNpc && stNpc.met && !stNpc.deceased ? Math.floor(toNum(stNpc.affection)) : 0;
    const metSp = Boolean(stNpc && stNpc.met && !stNpc.deceased && curAff >= reqAff);
    const discText = disc >= 1 ? '免費引薦' : `${Math.round((1 - disc) * 10)} 折優惠`;
    if (metSp) {
      sponsorMet = true;
      costMoney = disc >= 1 ? 0 : Math.round(costMoney * (1 - disc));
      sponsorLabel = `🤝 ${npcName} ${discText}`;
      freeTags.push(sponsorLabel);
    } else {
      conditions.push({
        met: false,
        text: `人脈途徑：${npcName} 好感達 ${reqAff} 可獲${discText}（目前 ${stNpc?.met ? curAff : '未結識'}）`,
      });
    }
  }

  if (timeFreeMet || examFreeMet || sponsorMet) {
    for (const tag of freeTags) conditions.push({ met: true, text: tag });
  }

  if (costMoney > 0) {
    const hasMoney = toNum(run.money) >= costMoney;
    conditions.push({
      met: hasMoney,
      text: `解鎖費用 $${costMoney.toLocaleString('en-US')}${discoveredInPastRun ? '（前世 7 折）' : ''}`,
    });
    if (!hasMoney) {
      unmetReasons.push(`金錢不足（需要 $${costMoney}）`);
    }
  } else {
    conditions.push({ met: true, text: '解鎖費用：$0（已達成免費用途徑）' });
  }

  return {
    unlocked: false,
    canUnlock: unmetReasons.length === 0,
    unmetReasons,
    conditions,
    costMoney,
    baseCostMoney: rawBaseCost,
    discoveredInPastRun,
    freeTags,
  };
}

export function unlockActivity(run, meta, activity, gameData) {
  if (!isObj(run) || !isObj(activity)) return { ok: false, reason: '無效的活動資料' };
  prepareRun(run);
  prepareMeta(meta);
  const status = getActivityUnlockStatus(run, activity, gameData, meta);
  if (status.unlocked) return { ok: false, reason: '此活動已解鎖' };
  if (!status.canUnlock) return { ok: false, reason: status.unmetReasons.join('；') };

  if (status.costMoney > 0) run.money = Math.max(0, toNum(run.money) - status.costMoney);
  run.unlockedActivities.push(activity.id);
  if (isObj(meta)) {
    if (!Array.isArray(meta.discoveredActivities)) meta.discoveredActivities = [];
    if (!meta.discoveredActivities.includes(activity.id)) meta.discoveredActivities.push(activity.id);
    saveMeta(meta);
  }
  const tagNote = Array.isArray(status.freeTags) && status.freeTags.length > 0 ? ` · ${status.freeTags.join('／')}` : '';
  pushLog(
    run,
    `解鎖新活動：「${activity.name}」${status.costMoney > 0 ? `（花費 $${status.costMoney}${status.discoveredInPastRun ? '·前世7折' : ''}${tagNote}）` : `（免費解鎖${tagNote}）`}。`,
    'system'
  );
  saveRun(run);
  return { ok: true, costMoney: status.costMoney, discoveredInPastRun: status.discoveredInPastRun, freeTags: status.freeTags };
}

/* ------------------------------------------------------------------ */
/* NPC 相遇（含 #04 既視感暗號觸發） / 神諭提示                          */
/* ------------------------------------------------------------------ */

const STARTER_CLASSMATE_IDS = new Set(['orig_tang_zihao', 'orig_lin_yuchen']);

export function collectNpcDeadlineWarnings(run, gameData) {
  if (!isObj(run)) return [];
  const age = toNum(run.age, 6);
  const out = [];
  for (const npc of asArray(gameData && gameData.npcs)) {
    if (!npc || !npc.id || npc.deadlineAge === undefined || npc.deadlineAge === null) continue;
    if (isNpcDeceased(run, npc.id)) continue;
    const st = run.npcState?.[npc.id];
    if (!st || !st.met) continue;
    if (st.relationship === 'lover' || st.relationship === 'spouse') continue;
    const remain = toNum(npc.deadlineAge) - age;
    if (remain > 0 && remain <= 1.5) {
      out.push({
        npcId: npc.id,
        name: npc.name,
        deadlineAge: toNum(npc.deadlineAge),
        remainYears: Math.max(0.5, Math.round(remain * 2) / 2),
      });
    }
  }
  return out;
}

export function getNpcInviteBlockDefs(run, gameData) {
  if (!isObj(run)) return [];
  const activeList = asArray(run.activeNpcInvites);
  if (activeList.length === 0) return [];
  const catalog = asArray(gameData?.npcInvites);
  const placed = asArray(run.backpack?.placedBlocks);
  const curTurn = Math.max(1, toNum(run.turn, 1));
  const out = [];

  for (const item of activeList) {
    if (!item || !item.id) continue;
    const def = catalog.find((x) => x && x.id === item.id);
    if (!def) continue;
    if (isNpcDeceased(run, def.npcId)) continue;
    const npc = findById(gameData?.npcs, def.npcId);
    const companionPlaced = placed.some((b) => b && b.isNpcBlock && !b.isChildBlock && b.npcId === def.npcId);
    const invitePlaced = placed.some((b) => b && b.isNpcInviteBlock && b.inviteId === def.id);
    const remainingTurns = Math.max(1, toNum(item.expiresAtTurn, curTurn) - curTurn + 1);
    out.push({
      id: `npc_inv_${def.id}`,
      inviteId: def.id,
      npcId: def.npcId,
      npcName: npc ? npc.name : def.npcId,
      kind: def.kind === 'low_point' ? 'low_point' : 'invite',
      title: def.title || def.blockName || '限時邀約',
      name: def.blockName || def.title || '限時邀約',
      teaser: def.teaser || '',
      shape: Array.isArray(def.shape) ? def.shape : [[1, 1]],
      rotatable: true,
      color: '#b87e28',
      cost: isObj(def.cost) ? def.cost : { energy: 6 },
      remainingTurns,
      expiresAtTurn: toNum(item.expiresAtTurn, curTurn),
      companionPlaced,
      invitePlaced,
    });
  }
  return out;
}

export function refreshNpcInvites(run, gameData) {
  if (!isObj(run)) return { activated: [], expired: [] };
  prepareRun(run);
  if (!Array.isArray(run.activeNpcInvites)) run.activeNpcInvites = [];
  if (!Array.isArray(run.completedNpcInviteIds)) run.completedNpcInviteIds = [];
  if (!Array.isArray(run.expiredNpcInviteIds)) run.expiredNpcInviteIds = [];

  const catalog = asArray(gameData?.npcInvites);
  const curTurn = Math.max(1, toNum(run.turn, 1));
  const curAge = toNum(run.age, 6);
  const expired = [];
  const stillActive = [];

  for (const item of run.activeNpcInvites) {
    if (!item || !item.id) continue;
    const def = catalog.find((x) => x && x.id === item.id);
    if (!def || isNpcDeceased(run, def.npcId) || curTurn > toNum(item.expiresAtTurn, curTurn)) {
      if (!run.expiredNpcInviteIds.includes(item.id)) run.expiredNpcInviteIds.push(item.id);
      if (def) {
        const npc = findById(gameData?.npcs, def.npcId);
        const npcName = npc ? npc.name : def.npcId;
        pushLog(run, `【⏳ 錯過限時邀約 · ${npcName}】「${def.title}」的時機已過，錯過了這次共同經歷……`, 'warn');
        expired.push({ id: def.id, npcId: def.npcId, title: def.title });
      }
    } else {
      stillActive.push(item);
    }
  }
  run.activeNpcInvites = stillActive;

  const activated = [];
  const MAX_ACTIVE_INVITES = 3;
  if (run.activeNpcInvites.length < MAX_ACTIVE_INVITES && catalog.length > 0) {
    const activeIds = new Set(run.activeNpcInvites.map((x) => x.id));
    const activeNpcIds = new Set(run.activeNpcInvites.map((x) => x.npcId));
    const candidates = [];

    for (const def of catalog) {
      if (!def || !def.id || !def.npcId) continue;
      if (activeIds.has(def.id) || activeNpcIds.has(def.npcId)) continue;
      if (run.completedNpcInviteIds.includes(def.id) || run.expiredNpcInviteIds.includes(def.id)) continue;
      if (def.requiresInviteId && !run.completedNpcInviteIds.includes(def.requiresInviteId)) continue;
      if (isNpcDeceased(run, def.npcId)) continue;
      const st = run.npcState?.[def.npcId];
      if (!st || !st.met) continue;
      const isLoverOrSpouse =
        st.relationship === 'lover' ||
        st.relationship === 'spouse' ||
        run.marriage?.spouseId === def.npcId;
      if (def.relationship === 'lover' && !isLoverOrSpouse) continue;
      if (def.relationship === 'friend' && isLoverOrSpouse) continue;
      if (def.requiresCrisisSurvived) {
        const CRISIS_AGES = { golden_npc_linche: 26, golden_npc_rachel: 32, apex_su_yingxue: 38, golden_npc_ethan: 47 };
        const cAge = CRISIS_AGES[def.npcId] || 0;
        const rescued =
          run.npcCrisesResolved?.[def.npcId] === 'rescued' ||
          asArray(run.rescuedNpcCrisisIds).includes(def.npcId) ||
          (cAge > 0 && curAge > cAge);
        if (!rescued) continue;
      }
      if (def.minAge !== undefined && curAge < toNum(def.minAge)) continue;
      if (def.maxAge !== undefined && curAge > toNum(def.maxAge)) continue;
      if (def.minAffection !== undefined && toNum(st.affection) < toNum(def.minAffection)) continue;
      const npc = findById(gameData?.npcs, def.npcId);
      const priority = (npc?.is_golden ? 50 : 10) + toNum(st.affection) + (def.requiresInviteId ? 15 : 0);
      candidates.push({ def, npc, priority });
    }

    candidates.sort((a, b) => b.priority - a.priority);
    for (const { def, npc } of candidates) {
      if (run.activeNpcInvites.length >= MAX_ACTIVE_INVITES) break;
      if (activeNpcIds.has(def.npcId)) continue;
      const dur = Math.max(1, toNum(def.durationTurns, 3));
      const entry = {
        id: def.id,
        npcId: def.npcId,
        createdTurn: curTurn,
        expiresAtTurn: curTurn + dur - 1,
      };
      run.activeNpcInvites.push(entry);
      activeNpcIds.add(def.npcId);
      const npcName = npc ? npc.name : def.npcId;
      pushLog(
        run,
        `【💌 限時邀約 · ${npcName}】${def.teaser || def.title}（限 ${dur} 回合內：先將 ${npcName} 放進時間背包，即可解鎖「${def.blockName || def.title}」方塊！）`,
        'gold'
      );
      activated.push({ id: def.id, npcId: def.npcId, title: def.title });
    }
  }

  return { activated, expired };
}

function consumePlacedNpcInviteBlocks(run, gameData) {
  if (!isObj(run)) return [];
  const placed = asArray(run.backpack?.placedBlocks);
  const catalog = asArray(gameData?.npcInvites);
  if (!Array.isArray(run.activeNpcInvites)) run.activeNpcInvites = [];
  if (!Array.isArray(run.completedNpcInviteIds)) run.completedNpcInviteIds = [];
  const triggeredEvents = [];

  for (const blk of placed) {
    if (!blk || !blk.isNpcInviteBlock) continue;
    const invId = blk.inviteId || String(blk.activityId || '').replace(/^npc_inv_/, '');
    const def = catalog.find((x) => x && x.id === invId);
    if (!def) continue;
    const hasCompanion = placed.some((b) => b && b.isNpcBlock && !b.isChildBlock && b.npcId === def.npcId);
    if (!hasCompanion) continue;

    run.activeNpcInvites = run.activeNpcInvites.filter((x) => x && x.id !== def.id);
    if (!run.completedNpcInviteIds.includes(def.id)) run.completedNpcInviteIds.push(def.id);

    const st = prepareNpcSt(run, def.npcId);
    if (!Array.isArray(st.sharedMemories)) st.sharedMemories = [];
    if (def.memoryTag && !st.sharedMemories.some((m) => m && m.tag === def.memoryTag)) {
      st.sharedMemories.push({
        age: Math.floor(toNum(run.age, 6)),
        tag: def.memoryTag,
        title: def.title || def.blockName || '',
      });
    }

    const npc = findById(gameData?.npcs, def.npcId);
    const npcName = npc ? npc.name : def.npcId;
    triggeredEvents.push({
      id: `evt_npc_inv_${def.id}`,
      type: 'npc_invite',
      npcId: def.npcId,
      title: `${def.kind === 'low_point' ? '🌧️ ' : '💌 '}${def.title}（${npcName}）`,
      desc: def.story || def.teaser || '',
      cg: def.sceneBg || 'assets/game/backgrounds/scenes/bg_scene_cozy_cafe.png',
      choices: asArray(def.choices).map((ch, idx) => ({
        ...ch,
        id: ch.id || `opt_${idx}`,
        text: ch.text || `回應 ${idx + 1}`,
        requireCheck: Boolean(ch.requireCheck),
        successText: ch.outcome || ch.successText || '',
        successEffects: isObj(ch.effects) ? ch.effects : (isObj(ch.successEffects) ? ch.successEffects : { affection: 8, mood: 5 }),
        failEffects: isObj(ch.failEffects) ? ch.failEffects : {},
      })),
    });
  }

  return triggeredEvents;
}

export function resolveNpcMeetChoice(run, gameData, npcId, choiceIdx = 0) {
  if (!isObj(run) || !npcId) return { ok: false, reason: '無效的角色初遇選項' };
  prepareRun(run);
  const st = prepareNpcSt(run, npcId);
  const npc = asArray(gameData?.npcs).find((n) => n && n.id === npcId);
  const meetEntry = isObj(gameData?.npcMeetings) ? gameData.npcMeetings[npcId] : null;
  const choices = Array.isArray(meetEntry?.choices) ? meetEntry.choices : [];
  const picked = choices[Number(choiceIdx)] || choices[0] || null;
  if (!picked) return { ok: true, reply: '', affectionDelta: 0 };
  const delta = toNum(picked.affectionDelta, 0);
  if (delta !== 0) {
    st.affection = clamp(toNum(st.affection) + delta, 0, 100);
  }
  if (isObj(picked.attrBonus)) {
    for (const [k, v] of Object.entries(picked.attrBonus)) {
      if (run.attributes && run.attributes[k] !== undefined) {
        run.attributes[k] = Math.max(0, toNum(run.attributes[k]) + toNum(v));
      }
    }
  }
  st.meetChoiceDone = true;
  if (npc) {
    pushLog(run, `【初遇回應 · ${npc.name}】${picked.reply || picked.label}${delta > 0 ? `（好感 +${delta}）` : ''}`, 'npc');
  }
  return { ok: true, reply: picked.reply || '', affectionDelta: delta, affection: st.affection };
}

export function updateNpcMeetings(run, gameData, meta = null, opts = {}) {
  if (!isObj(run)) return [];
  prepareRun(run);
  if (isObj(meta)) prepareMeta(meta);
  if (!Array.isArray(run.deadlineWarnedNpcIds)) run.deadlineWarnedNpcIds = [];
  const dejavuMap = gameData?.dejavuAndLetters?.npcs || {};
  const meetingsMap = isObj(gameData?.npcMeetings) ? gameData.npcMeetings : {};
  const met = [];
  const metDetails = [];
  const newDejaVus = [];
  const announcedNow = new Set();
  const candidates = [];

  for (const npc of asArray(gameData && gameData.npcs)) {
    if (!npc || !npc.id) continue;
    if (isNpcDeceased(run, npc.id)) continue;
    const st = prepareNpcSt(run, npc.id);
    if (st.met) continue;
    const cohort = getNpcCohort(npc.id, gameData);
    let canMeet = false;
    if (cohort) {
      const cohortOpen = isCohortUnlocked(cohort, run, gameData);
      if (cohortOpen) {
        if (!run.unlockedCohorts.includes(cohort.id)) {
          run.unlockedCohorts.push(cohort.id);
          announcedNow.add(cohort.id);
          pushLog(run, `【新生活圈解鎖 · ${cohort.name}】${cohort.sceneDesc}`, cohort.kind === 'special' ? 'gold' : 'system');
        }
        const ignoreAge = Boolean(cohort.unlockRule && cohort.unlockRule.ignoreMemberMeetAge === true);
        canMeet = ignoreAge || toNum(run.age) >= toNum(npc.meetAge) || npc.meetAge === undefined || npc.meetAge === null;
      }
    } else {
      canMeet = toNum(run.age) >= toNum(npc.meetAge) || npc.meetAge === undefined || npc.meetAge === null;
    }
    if (canMeet && npc.deadlineAge !== undefined && npc.deadlineAge !== null && toNum(run.age) > toNum(npc.deadlineAge)) {
      canMeet = false;
    }
    if (canMeet) {
      canMeet = isNpcIndividuallyUnlocked(npc, run, gameData).unlocked;
    }
    if (canMeet) {
      const priority = STARTER_CLASSMATE_IDS.has(npc.id) ? 100 : npc.is_golden ? 60 : 20;
      candidates.push({ npc, st, cohort, priority });
    }
  }

  candidates.sort((a, b) => b.priority - a.priority || toNum(a.npc.meetAge) - toNum(b.npc.meetAge));
  const maxPerTurn = opts && opts.throttle ? Math.max(1, toNum(opts.maxPerTurn, 2)) : Infinity;
  const selected = candidates.slice(0, maxPerTurn);
  const runCount = isObj(meta) ? Math.max(1, toNum(meta.runCount, 1)) : 1;

  for (const { npc, st, cohort } of selected) {
    st.met = true;
    const cohortTag = cohort ? `${cohort.shortName} · ` : '';
    const mEntry = isObj(meetingsMap[npc.id]) ? meetingsMap[npc.id] : {};
    pushLog(run, `認識了新人物：${npc.name}（${cohortTag}${npc.work || ''}）`, 'npc');
    met.push(npc.id);
    metDetails.push({
      id: npc.id,
      name: npc.name,
      work: npc.work || '',
      cohortName: cohort ? (cohort.shortName || cohort.name || '') : '',
      portrait: npc.portrait || '',
      isGolden: Boolean(npc.is_golden),
      routeTag: mEntry.routeTag || npc.routeTag || '',
      meetSceneBg: mEntry.meetSceneBg || npc.meetSceneBg || 'assets/game/backgrounds/scenes/bg_scene_cozy_cafe.png',
      meetTitle: mEntry.meetTitle || npc.meetTitle || `初遇 · ${npc.name}`,
      meetIntro: mEntry.meetIntro || npc.meetIntro || '',
      pastLifeImpression:
        runCount === 1 && npc.is_golden
          ? (mEntry.pastLifeImpression || npc.pastLifeImpression || '')
          : '',
      choices: Array.isArray(mEntry.choices) ? mEntry.choices : (Array.isArray(npc.meetChoices) ? npc.meetChoices : []),
    });

    if (isObj(meta)) {
      if (!meta.metNpcsEver.includes(npc.id)) meta.metNpcsEver.push(npc.id);
      const fam = toNum(meta.npcFamiliarity?.[npc.id]);
      const entry = dejavuMap[npc.id];
      if ((toNum(meta.runCount) >= 2 && fam >= 15) && entry && entry.dejaVu) {
        if (!run.dejaVuShownThisRun.includes(npc.id)) {
          run.dejaVuShownThisRun.push(npc.id);
          st.affection = Math.min(100, st.affection + 5);
          if (!meta.dejaVuTriggeredNpcs.includes(npc.id)) meta.dejaVuTriggeredNpcs.push(npc.id);
          pushLog(run, `【✦ 既視感暗號 · ${npc.name}】「${entry.dejaVu}」（初始好感 +5）`, 'golden');
          unlockAchievement(run, meta, gameData, 'ach_dejavu_soulmate');
          awardArkLog(run, meta, gameData, 'ark_log_03');
          newDejaVus.push({ npcId: npc.id, npcName: npc.name, line: entry.dejaVu });
        }
      }
    }
  }

  // 離別倒數預警（距 deadlineAge 剩 1.5 年以內提醒一次）
  for (const w of collectNpcDeadlineWarnings(run, gameData)) {
    if (!run.deadlineWarnedNpcIds.includes(w.npcId)) {
      run.deadlineWarnedNpcIds.push(w.npcId);
      pushLog(
        run,
        `【⏳ 離別倒數 · ${w.name}】再過約 ${w.remainYears} 年（${w.deadlineAge} 歲），${w.name}可能就會離開你的生活圈了——趁這段時間多排進時間背包陪伴或把握心意吧！`,
        'gold'
      );
    }
  }

  if (met.length > 0) run.npcMetTotal = toNum(run.npcMetTotal) + met.length;
  run._latestDejaVus = newDejaVus;
  run._latestMetNpcs = metDetails;
  run._queuedMeetCount = Math.max(0, candidates.length - selected.length);
  return met;
}

export function getOracleHints(run, meta, gameData) {
  if (!isObj(run) || !isObj(meta)) return [];
  const nextAge = toNum(run.age) + getStageInfo(run.age).ageStep;
  const known = new Set(asArray(meta.knownHistoryEvents));
  const hints = [];
  for (const ev of asArray(gameData && gameData.events)) {
    if (!isObj(ev) || ev.type !== 'history') continue;
    const triggerAge = toNum(ev.triggerAge);
    if (!(triggerAge > toNum(run.age) && triggerAge <= nextAge)) continue;
    if (!known.has(ev.id)) continue;
    const text = ev.oracleHint || `前世記憶預兆：${ev.title}即將發生。`;
    if (!hints.includes(text)) hints.push(text);
  }
  for (const w of collectNpcCrisisOracleWarnings(run, meta)) {
    if (!hints.includes(w)) hints.push(w);
  }
  return hints;
}

/* ------------------------------------------------------------------ */
/* 回合結算準備                                                        */
/* ------------------------------------------------------------------ */

export function prepareTurnResolution(run, meta, gameData) {
  if (!isObj(run)) return { ok: false, reason: '本局人生資料無效。' };
  prepareRun(run);
  if (!run.alive) return { ok: false, reason: '本局人生已結束。' };

  if (!isObj(run.backpack)) {
    run.backpack = { cols: 7, rows: 7, gridSize: '7x7', placedBlocks: [], lockedCells: [], nextPlacedOrder: 1, lastTurnLayout: [] };
  }
  const bp = run.backpack;
  if (!Array.isArray(bp.placedBlocks)) bp.placedBlocks = [];

  const evaluation = evaluateBackpack(run, gameData);
  const moneyCost = toNum(evaluation.totalCosts.money);
  if (toNum(run.money) < moneyCost) {
    return {
      ok: false,
      reason: `金錢不足以支付本回合排程（需要 $${moneyCost}，目前 $${toNum(run.money)}）。請移除部分活動或外判調整。`,
    };
  }

  const placedByInstId = new Map(
    bp.placedBlocks.filter((b) => b && b.instanceId).map((b) => [b.instanceId, b])
  );
  bp.lastTurnLayout = bp.placedBlocks
    .filter((block) => block && block.isMandatory !== true)
    .map((block, idx) => {
      const pairedTarget = block.pairedActivityInstanceId
        ? placedByInstId.get(block.pairedActivityInstanceId) || null
        : null;
      return {
        instanceId: block.instanceId,
        activityId: block.activityId,
        npcId: block.npcId,
        childId: block.childId,
        r: block.r,
        c: block.c,
        rotation: block.rotation || 0,
        isListModeBlock: block.isListModeBlock === true,
        pairedOldInstanceId: block.pairedActivityInstanceId || null,
        pairedActivityId: pairedTarget ? pairedTarget.activityId || null : null,
        pairedIsMandatory: Boolean(pairedTarget && pairedTarget.isMandatory),
        isNpcBlock: block.isNpcBlock === true,
        isChildBlock: block.isChildBlock === true,
        isCompanyBlock: block.isCompanyBlock === true,
        isWealthGovBlock: block.isWealthGovBlock === true,
        isLegacyBlueprintBlock: block.isLegacyBlueprintBlock === true,
        placedOrder: Number.isFinite(Number(block.placedOrder)) ? Number(block.placedOrder) : idx + 1,
      };
    });

  let skillKey = null;
  let attrKey = null;
  for (const block of bp.placedBlocks) {
    const def = resolveBlockDef(block, gameData);
    if (!def) continue;
    if (def.checkSkill) skillKey = def.checkSkill;
    if (def.checkAttr) attrKey = def.checkAttr;
    if (skillKey || attrKey) break;
  }
  const defaults = DEFAULT_CHECK_KEYS[run.stage] || DEFAULT_CHECK_KEYS.student;
  skillKey = skillKey || defaults[0];
  attrKey = attrKey || defaults[1];

  const traitEffects = getTraitEffects(run, gameData, meta);
  const borrowedEffects = getBorrowedTraitEffects(run, gameData);
  const sysFxPre = getCombinedSystemTraitBonuses(run, gameData, meta);
  const harmonyCheckBonus = isParentsHarmonyBuffActive(run)
    ? toNum(getParentsConfig(gameData).harmonyBuff.checkBonus) + Math.round(toNum(sysFxPre.familyHarmonyBonus) * 10)
    : 0;
  const vitalPenPre = getActiveVitalPenalties(run, gameData);
  const bonusFlat =
    toNum(traitEffects.scratchcardBonus) +
    toNum(borrowedEffects.scratchcardBonus) +
    harmonyCheckBonus +
    toNum(vitalPenPre.checkPenalty);

  return {
    ok: true,
    evaluation,
    performanceCheck: {
      title: '本回合發揮度檢定',
      desc: '刮開本回合命運格，決定這段時間的學習與工作發揮程度（可盲刮一格快進）！',
      allowQuickAuto: true,
      skillKey,
      skillValue: toNum(run.skills[skillKey]),
      attrKey,
      attrValue: toNum(run.attributes[attrKey]) || 10,
      luckValue: toNum(run.attributes.luck) || 10,
      bonusFlat,
    },
  };
}

/* ------------------------------------------------------------------ */
/* 回合判定結算                                                        */
/* ------------------------------------------------------------------ */

function pickForbidActivityId(gameData) {
  for (const npc of asArray(gameData && gameData.npcs)) {
    if (npc && isObj(npc.ultimate_quest) && npc.ultimate_quest.forbidActivityId) {
      return npc.ultimate_quest.forbidActivityId;
    }
  }
  return null;
}

function applyTurnCostsAndEffects(run, meta, evaluation, multiplier, traitEffects, borrowedEffects, gameData) {
  // Batch F：評估回合開始前與扣除後的低值狀態（精力<25 / 心態<25）以套用真實實戰懲罰
  const startVitalPen = getActiveVitalPenalties(run, gameData);
  const costs = isObj(evaluation.totalCosts) ? evaluation.totalCosts : {};
  const costPerks = getSkillMasteryPerks(run, gameData);
  run.money = toNum(run.money) - toNum(costs.money);
  const effEnergyCost = Math.round(toNum(costs.energy) * toNum(costPerks.energyCostMult || 1));
  const rawEnergy = toNum(run.energy) - effEnergyCost;
  run.energy = rawEnergy;
  run.health = toNum(run.health) - toNum(costs.health);
  const effMoodCost = Math.round(toNum(costs.mood) * toNum(costPerks.moodCostMult || 1));
  run.mood = toNum(run.mood) - effMoodCost;

  // Batch F：成年高密度排程過勞稅（22 歲以上高強度佔格過滿且缺乏休養）
  const overloadInfo = evaluateBackpackOverloadTax(run, evaluation, gameData);
  if (overloadInfo.triggered) {
    // 4B：安全型配偶（-30%）與遺物（崑崙玉髓／法老聖甲蟲 -20%）可減緩過勞衝擊
    const spouseAttach = getSpouseAttachmentCombatProfile(run, gameData);
    const relicOverworkRed = toNum(getEquippedRelicEffects(run, gameData).overworkReduction);
    const totalRed = Math.min(0.65, toNum(spouseAttach.overworkReduction) + relicOverworkRed);
    const eLoss = Math.max(0, Math.round(overloadInfo.energyLoss * (1 - totalRed)));
    const mLoss = Math.max(0, Math.round(overloadInfo.moodLoss * (1 - totalRed)));
    const hLoss = Math.max(0, Math.round(overloadInfo.healthLoss * (1 - totalRed)));
    run.energy = toNum(run.energy) - eLoss;
    run.mood = toNum(run.mood) - mLoss;
    run.health = toNum(run.health) - hLoss;
    const shieldNote = totalRed > 0 ? `（配偶／遺物護持減傷 -${Math.round(totalRed * 100)}%）` : '';
    pushLog(run, `【過勞稅警告】${overloadInfo.label}${shieldNote}`, 'warning');
  }

  // 需求四：35 歲起錨定紅利、40 歲起高壓方塊正交摩擦與留白喘息
  const stressFx = evaluateHighStressFriction(run, gameData);
  if (stressFx.moodLoss > 0 || stressFx.healthLoss > 0) {
    run.mood = toNum(run.mood) - stressFx.moodLoss;
    run.health = toNum(run.health) - stressFx.healthLoss;
    pushLog(run, `【焦慮摩擦】${stressFx.label}`, 'warning');
  }
  if (stressFx.breathingBonus > 0) {
    run.mood = toNum(run.mood) + stressFx.breathingBonus;
    pushLog(run, `【留白喘息】${stressFx.breathingBlocks} 塊高壓方塊被留白或休閒隔開，心態 +${stressFx.breathingBonus}。`, 'gold');
  }
  if (stressFx.anchorMoodBonus > 0) {
    run.mood = toNum(run.mood) + stressFx.anchorMoodBonus;
    run.energy = toNum(run.energy) + stressFx.anchorEnergyBonus;
    pushLog(
      run,
      `【錨定紅利】${stressFx.anchorLabel}：心態 +${stressFx.anchorMoodBonus}、精力 +${stressFx.anchorEnergyBonus}。`,
      'npc'
    );
  }

  const midVitalPen = getActiveVitalPenalties(run, gameData);
  const effectiveSkillXpMult = Math.min(startVitalPen.skillXpMult, midVitalPen.skillXpMult);
  const effectiveAffectionMult = Math.min(startVitalPen.affectionMult, midVitalPen.affectionMult);
  const effectiveCashflowMult = Math.min(startVitalPen.cashflowMult, midVitalPen.cashflowMult);
  if (effectiveSkillXpMult < 1) {
    pushLog(run, '【精力透支】精力低於 25，本回合技能經驗 -30%、檢定 -2！請安排休息或投資養生設施。', 'warning');
  }
  if (effectiveAffectionMult < 1 || effectiveCashflowMult < 1) {
    pushLog(run, '【情緒低谷】心態低於 25，本回合 NPC 好感增幅 -40%、職場與企業現金流 -25%！', 'warning');
  }

  const acc = { attributes: {}, health: 0, mood: 0, energy: 0, worldlyScore: 0 };
  const placedNpcIds = new Set();
  let parentsAccompanyGain = 0;
  let petCarePointsGain = 0;

  // 先收集本回合所有放進時間背包的 NPC，讓同回合共學師承即時生效
  for (const block of asArray(evaluation.perBlockSummary)) {
    if (block && block.isNpcBlock && block.npcId) {
      placedNpcIds.add(block.npcId);
    }
  }

  // 專家私教每回合顧問費結算（資金不足則本回合暫停指導但不破產）
  const masteryCfg = getSkillMasteryConfig(gameData);
  const masteryPerks = getSkillMasteryPerks(run, gameData);
  const rt = ensureSkillMasteryRuntime(run);
  const tutorDisc = Math.min(0.4, toNum(masteryPerks.tradeDiscount));
  const activeExpertBonusBySkill = {};
  for (const sk of CORE_SKILLS) {
    const exp = getHiredExpertForSkill(run, sk, masteryCfg);
    if (!exp) continue;
    const upkeep = Math.round(Math.max(0, toNum(exp.upkeepPerTurn)) * (1 - tutorDisc));
    if (toNum(run.money) >= upkeep) {
      run.money = toNum(run.money) - upkeep;
      activeExpertBonusBySkill[sk] = toNum(exp.growthBonus);
    } else {
      activeExpertBonusBySkill[sk] = 0;
      pushLog(run, `【私教暫停】資金不足以支付「${exp.name}」本回合顧問費（$${upkeep.toLocaleString('en-US')}），本回合未獲得專家加速。`, 'system');
    }
  }

  // 同回合相同技能重複堆疊疲勞計數 + 技能原始收益收集 + 本世熱愛／排斥結算
  const skillBlockCounts = {};
  const rawSkillPointsByKey = {};
  const actDefMap = new Map(asArray(gameData?.activities).filter((a) => a && a.id).map((a) => [a.id, a]));
  let prefLoveCount = 0;
  let prefLoveMood = 0;
  let prefDislikeCount = 0;
  let prefDislikeMood = 0;

  for (const block of asArray(evaluation.perBlockSummary)) {
    if (!block) continue;
    const effects = isObj(block.effects) ? block.effects : {};
    const actDef = block.activityId ? actDefMap.get(block.activityId) : null;
    const prefFx = getBlockPreferenceEffect(run, block, actDef, gameData);
    if (prefFx.relation === 'love') {
      prefLoveCount += 1;
      prefLoveMood += toNum(prefFx.moodDelta);
    } else if (prefFx.relation === 'dislike') {
      prefDislikeCount += 1;
      prefDislikeMood += Math.abs(toNum(prefFx.moodDelta));
    }
    if (toNum(effects.parentsAccompany) > 0) {
      parentsAccompanyGain += toNum(effects.parentsAccompany);
    }
    if (toNum(effects.petCarePoints) > 0) {
      petCarePointsGain += toNum(effects.petCarePoints);
    }
    if (toNum(effects.charityCount) > 0) {
      run.charityCount = toNum(run.charityCount) + toNum(effects.charityCount);
    }
    const expMult = toNum(block.expMult) || 1;
    const skillFactor = multiplier * expMult * (toNum(prefFx.skillXpMult) || 1);

    if (isObj(effects.skills)) {
      const seenSkillInBlock = new Set();
      for (const rawKey of Object.keys(effects.skills)) {
        const rawVal = toNum(effects.skills[rawKey]);
        if (rawVal === 0) continue;
        const sk = normalizeSkillKey(rawKey, block.isNpcBlock ? block.npcId : null, gameData);
        if (!sk) continue;
        if (!seenSkillInBlock.has(sk)) {
          seenSkillInBlock.add(sk);
          skillBlockCounts[sk] = (skillBlockCounts[sk] || 0) + 1;
        }
        const stackIdx = Math.min(masteryCfg.sameTurnStackDecay.length - 1, Math.max(0, (skillBlockCounts[sk] || 1) - 1));
        const stackDecay = rawVal > 0 ? toNum(masteryCfg.sameTurnStackDecay[stackIdx]) || 0.1 : 1;
        rawSkillPointsByKey[sk] = (rawSkillPointsByKey[sk] || 0) + rawVal * skillFactor * stackDecay;
      }
    }

    if (isObj(effects.attributes)) {
      for (const rawKey of Object.keys(effects.attributes)) {
        const ak = normalizeAttributeKey(rawKey);
        if (!ak) continue;
        applyScaled(acc, 'attributes', ak, effects.attributes[rawKey], skillFactor);
      }
    }

    if (!block.isNpcBlock && block.activityId) {
      run.activityUsage[block.activityId] = toNum(run.activityUsage[block.activityId]) + 1;
    }

    if (effects.money !== undefined && effects.money !== null) {
      const money = toNum(effects.money);
      if (money > 0) {
        const rebirthIncomeEdge = isObj(meta) && toNum(meta.runCount) >= 2 ? 1.4 : 1;
        const workPerkIncomeMult = 1 + toNum(masteryPerks.workIncomeMultBonus);
        const isArtBlock = block.category === 'art' || (isObj(effects.skills) && toNum(effects.skills.art) > 0);
        const artOutMult = isArtBlock ? (1 + toNum(borrowedEffects.artOutputBonus)) : 1;
        const incomeMult =
          (toNum(traitEffects.workIncomeMultiplier) || 1) *
          (borrowedEffects.workIncomeMultiplier || 1) *
          (1 + toNum(borrowedEffects.workIncomeBonus)) *
          artOutMult *
          workPerkIncomeMult *
          effectiveCashflowMult;
        run.money += Math.round(money * multiplier * expMult * incomeMult * rebirthIncomeEdge);
      } else if (money < 0) {
        run.money += money;
      }
    }

    if (effects.moneyRate !== undefined && effects.moneyRate !== null) {
      const rate = toNum(effects.moneyRate);
      if (rate > 0 && toNum(run.money) > 0) {
        // 需求一：35–54 歲中年守成期改為 1 年/回合，投資方塊 moneyRate 等價複利縮放以防翻倍速度加倍
        const effRate = toNum(run.age) >= 35 && toNum(run.age) < 55 ? Math.sqrt(1 + rate) - 1 : rate;
        const rebirthRateEdge = isObj(meta) && toNum(meta.runCount) >= 2 ? 1.25 : 1;
        const investCap = Math.max(0.5, toNum(masteryPerks.investRateCap) || 0.5);
        const investSkillBoost = 1 + Math.min(investCap, toNum(run.skills?.invest) * 0.018);
        const liquiditySmooth = 1 / (1 + toNum(run.money) / 4e11);
        const capitalGain = Math.round(toNum(run.money) * effRate * multiplier * rebirthRateEdge * investSkillBoost * liquiditySmooth);
        run.money = Math.min(9.99e13, run.money + capitalGain);
      }
    }

    if (effects.worldlyScore !== undefined && effects.worldlyScore !== null) {
      const ws = toNum(effects.worldlyScore);
      if (ws !== 0) {
        const wsPerkMult = 1 + toNum(masteryPerks.worldlyMultBonus);
        const isArtBlock = block.category === 'art' || (isObj(effects.skills) && toNum(effects.skills.art) > 0);
        const artOutMult = isArtBlock ? (1 + toNum(borrowedEffects.artOutputBonus)) : 1;
        const matShiftMult = 1 + toNum(borrowedEffects.materialShiftBonus);
        const wsMult =
          ws > 0
            ? (toNum(traitEffects.worldlyScoreMultiplier) || 1) * (borrowedEffects.worldlyScoreMultiplier || 1) * wsPerkMult * artOutMult * matShiftMult
            : 1;
        acc.worldlyScore += ws * multiplier * wsMult;
      }
    }

    for (const key of ['health', 'energy', 'mood']) {
      if (effects[key] === undefined || effects[key] === null) continue;
      const raw = toNum(effects[key]);
      if (raw === 0) continue;
      const isArtBlock = block.category === 'art' || (isObj(effects.skills) && toNum(effects.skills.art) > 0);
      const artMoodMult = key === 'mood' && raw > 0 && isArtBlock ? (toNum(traitEffects.artMoodMultiplier) || 1) : 1;
      const prefPosMoodMult = key === 'mood' && raw > 0 ? toNum(prefFx.positiveMoodMult) : 1;
      acc[key] += raw > 0 ? raw * multiplier * expMult * artMoodMult * prefPosMoodMult : raw;
    }

    if (block.isNpcBlock) {
      if (block.npcId && !block.isChildBlock) {
        const st = prepareNpcSt(run, block.npcId);
        if (!block._countedCompanion) {
          st.companionCount += 1;
          run.companionsTotal = toNum(run.companionsTotal) + 1;
          block._countedCompanion = true;
        }
        const affPerkMult = 1 + toNum(masteryPerks.npcAffectionMultBonus);
        const spouseBuffNow = getSpouseActiveBuff(run, gameData);
        const spouseAffMult = 1 + toNum(spouseBuffNow?.npcAffectionMult);
        const sysFxAff = getCombinedSystemTraitBonuses(run, gameData, meta);
        const isRomanceTarget =
          st.relationship === 'lover' ||
          run.marriage?.spouseId === block.npcId ||
          asArray(run.marriage?.secretPartners).some((p) => p && p.npcId === block.npcId);
        const romanceMult = isRomanceTarget ? (toNum(sysFxAff.romanceAffectionMult) || 1) : 1;
        const rawAffGain =
          toNum(effects.affection) *
          (toNum(block.affectionMult) || 1) *
          multiplier *
          affPerkMult *
          spouseAffMult *
          romanceMult *
          effectiveAffectionMult *
          (toNum(borrowedEffects.npcAffectionMult) || 1) *
          (toNum(getEquippedRelicEffects(run, gameData).npcAffectionMult) || 1);
        const gain = scaleAffectionGain(st.affection, rawAffGain, 0.5);
        let affCap = 100;
        if ((block.npcId === 'golden_npc_vienna' || block.npcId === 'npc_vienna') && !st.questCompleted && Number.isFinite(Number(traitEffects.viennaAffectionCap))) {
          affCap = Math.min(affCap, toNum(traitEffects.viennaAffectionCap));
        }
        st.affection = Math.min(affCap, Math.max(0, st.affection + gain));
        if (gain > 0) pushLog(run, `與「${block.name}」相伴，好感度 +${gain}。`, 'npc');
      }
    }

    applyTraitProgressEffects(run, meta, effects.traitProgress, gameData);
    const extraTraits = Array.isArray(effects.addTrait)
      ? effects.addTrait
      : effects.addTrait
        ? [effects.addTrait]
        : [];
    for (const id of extraTraits) addTraitToRun(run, null, id, gameData);
  }

  // 套用 5 大技能分段邊際遞減曲線（整合詞條 + 專家私教 + NPC 師承 + 重生追趕）
  for (const sk of Object.keys(rawSkillPointsByKey)) {
    const rawScale = isObj(masteryCfg.skillRawScale) && Number.isFinite(Number(masteryCfg.skillRawScale[sk]))
      ? Number(masteryCfg.skillRawScale[sk])
      : 1;
    let rawPts = rawSkillPointsByKey[sk] * rawScale;
    if (!rawPts) continue;
    const softCap = toNum(masteryCfg.turnRawSoftCap) || 10;
    const overflowRate = toNum(masteryCfg.turnRawOverflowRate) || 0.2;
    if (rawPts > softCap) {
      rawPts = softCap + (rawPts - softCap) * overflowRate;
    }
    const traitMult = toNum(traitEffects[`${sk}ExpMultiplier`]) || 1;
    const borrowMult = toNum(borrowedEffects[`${sk}ExpMultiplier`]) || 1;
    const artOutputSkillMult = sk === 'art' ? (1 + toNum(borrowedEffects.artOutputBonus)) : 1;
    const expertBonus = toNum(activeExpertBonusBySkill[sk]);
    const npcMentor = getNpcMentorshipForSkill(run, sk, gameData, placedNpcIds);
    const curVal = toNum(run.skills && run.skills[sk]);
    const peakVal = toNum(meta && meta.peakSkills && meta.peakSkills[sk]);
    const rebirthMult = peakVal > 0 && curVal < peakVal * (toNum(masteryCfg.rebirthCatchupRatio) || 0.6)
      ? (toNum(masteryCfg.rebirthCatchupMult) || 1.15)
      : 1;
    const ageStepMomentum = toNum(run.age) >= 55 ? 1.25 : toNum(run.age) >= 35 ? 1.12 : 1;
    const totalMult = Math.min(
      toNum(masteryCfg.maxTotalBoostMult) || 2.6,
      traitMult * borrowMult * artOutputSkillMult * (1 + expertBonus + npcMentor.totalBonus) * rebirthMult
    ) * effectiveSkillXpMult * ageStepMomentum;
    applySkillGainWithCurve(run, sk, rawPts, totalMult, gameData, meta);
  }

  // Batch G：【樓蘭星盤殘片・夢中學習】即使本回合未放任何學習方塊，仍在夢境自動精進學習與智力
  const relicFxTurn = getEquippedRelicEffects(run, gameData);
  if (relicFxTurn.dreamStudy && toNum(rawSkillPointsByKey.study) <= 0) {
    const dreamPts = toNum(relicFxTurn.dreamStudySkillPoints) || 5;
    const dreamInt = toNum(relicFxTurn.dreamStudyIntelligence) || 1;
    applySkillGainWithCurve(run, 'study', dreamPts, 1, gameData, meta);
    acc.attributes.intelligence = toNum(acc.attributes.intelligence) + dreamInt;
    pushLog(run, `【樓蘭星盤・夢中學習】未放學習格仍在夢境中領悟星軌：學習經驗 +${dreamPts}、智力 +${dreamInt}！`, 'rare');
  }

  // 5 維核心屬性結算（高值 80+ 漸進衰減，封頂 200 防過度膨脹）
  for (const key of Object.keys(acc.attributes)) {
    if (!Number.isFinite(Number(run.attributes[key]))) {
      run.attributes[key] = 10;
    }
    const prev = run.turnRemainders && run.turnRemainders.attributes ? run.turnRemainders.attributes[key] : 0;
    const scaledDelta = scaleAttributeDelta(run.attributes[key], acc.attributes[key]);
    const done = applyWhole(toNum(run.attributes[key]), prev, scaledDelta);
    run.attributes[key] = clamp(done.value, 1, ATTR_SOFT_CAP);
    if (Math.abs(done.acc) > 0.999 && run.attributes[key] < ATTR_SOFT_CAP) {
      if (!isObj(run.turnRemainders)) run.turnRemainders = {};
      if (!isObj(run.turnRemainders.attributes)) run.turnRemainders.attributes = {};
      run.turnRemainders.attributes[key] = done.acc;
    } else if (run.turnRemainders && run.turnRemainders.attributes) {
      delete run.turnRemainders.attributes[key];
    }
  }
  const isNarrativeTurn = Boolean(run.narrativeMode || run.originConfig?.narrativeMode);
  for (const key of ['health', 'mood', 'energy']) {
    const rawDelta =
      key === 'mood' && acc.mood > 0
        ? scaleMoodGain(run.mood, acc.mood, gameData, { isEvent: false, narrativeMode: isNarrativeTurn })
        : acc[key];
    const done = applyWhole(toNum(run[key]), 0, rawDelta);
    run[key] = done.value;
  }
  if (prefLoveCount > 0 && prefLoveMood > 0) {
    const loveGain = scaleMoodGain(run.mood, prefLoveMood, gameData, { isEvent: false, narrativeMode: isNarrativeTurn });
    run.mood = toNum(run.mood) + loveGain;
    pushLog(run, `【本世熱愛】投入 ${prefLoveCount} 塊摯愛領域活動，心態 +${loveGain}、技能成長 +10%。`, 'gold');
  }
  if (prefDislikeCount > 0 && prefDislikeMood > 0) {
    run.mood = toNum(run.mood) - prefDislikeMood;
    pushLog(run, `【本世排斥】勉強執行 ${prefDislikeCount} 塊排斥領域活動，額外消耗心態 -${prefDislikeMood}。`, 'warning');
  }
  const adultMoodDrain = getAdultMoodStressDrain(run, gameData);
  if (adultMoodDrain > 0) {
    run.mood = toNum(run.mood) - adultMoodDrain;
  }
  run.worldlyScore = toNum(run.worldlyScore) + roundNum(acc.worldlyScore);

  if (traitEffects.turnHealthRegen || borrowedEffects.turnHealthRegen) {
    run.health += toNum(traitEffects.turnHealthRegen) + toNum(borrowedEffects.turnHealthRegen);
  }
  if (traitEffects.turnMoodRegen || borrowedEffects.turnMoodRegen) {
    const rawTraitMood = toNum(traitEffects.turnMoodRegen) + toNum(borrowedEffects.turnMoodRegen);
    run.mood += rawTraitMood > 0
      ? scaleMoodGain(run.mood, rawTraitMood, gameData, { isEvent: false, narrativeMode: isNarrativeTurn })
      : rawTraitMood;
  }
  if (traitEffects.turnEnergyRegen || borrowedEffects.turnEnergyRegen) {
    run.energy += toNum(traitEffects.turnEnergyRegen) + toNum(borrowedEffects.turnEnergyRegen);
  }

  // Batch A：五大技能 6 階質變每回合被動收益
  if (masteryPerks.turnEnergyRegen > 0) run.energy += toNum(masteryPerks.turnEnergyRegen);
  if (masteryPerks.turnMoodRegen > 0) {
    run.mood += scaleMoodGain(run.mood, toNum(masteryPerks.turnMoodRegen), gameData, { isEvent: false, narrativeMode: isNarrativeTurn });
  }
  if (masteryPerks.turnHealthRegen > 0) run.health += toNum(masteryPerks.turnHealthRegen);
  const passiveSkillCash =
    toNum(masteryPerks.turnPassiveMoney) +
    toNum(rt.patentPassiveTotal) +
    toNum(rt.workPassiveTotal) +
    toNum(rt.artPassiveTotal);
  if (passiveSkillCash > 0 && toNum(run.age) >= 22) {
    const midlifeCashScale = toNum(run.age) >= 35 && toNum(run.age) < 55 ? 0.5 : 1;
    run.money = Math.min(9.99e13, toNum(run.money) + Math.round(passiveSkillCash * midlifeCashScale));
  }

  // 父母線：時間背包陪伴追蹤、疏離累積與「歲月靜好 · 家庭和諧」Buff 回復
  const pState = ensureParentsState(run);
  const pCfg = getParentsConfig(gameData);
  const anyParentAlive = !pState.disabled && Boolean(pState.fatherAlive || pState.motherAlive);
  if (!pState.disabled && parentsAccompanyGain > 0 && anyParentAlive) {
    pState.accompanyTurns += parentsAccompanyGain;
    pState.lastAccompanyTurn = toNum(run.turn);
    pState.neglectTurns = 0;
    pState.neglectWarned = false;
    const famHarmonyMult = 1 + clamp(toNum(getCombinedSystemTraitBonuses(run, gameData, meta).familyHarmonyBonus), 0, 0.6);
    pState.harmony = clampPct(pState.harmony + Math.round(parentsAccompanyGain * 2 * famHarmonyMult));
    if (pState.reconciled) {
      pState.accompanyAfterReconcile += parentsAccompanyGain;
      pushLog(
        run,
        `【親情時光】本回合陪伴父母（+${parentsAccompanyGain} 點，和解後累計 ${pState.accompanyAfterReconcile} 點），家中氣氛溫暖融洽！`,
        'gold'
      );
    } else if (toNum(run.age) < pCfg.repairDeadlineAge && !pState.divorced) {
      pushLog(
        run,
        `【陪伴父母】本回合抽出寶貴時間陪伴雙親（陪伴點數 +${parentsAccompanyGain} → 累計 ${pState.accompanyTurns} 點）。`,
        'npc'
      );
    }
  } else if (!pState.disabled && pState.reconciled && !pState.diedByNeglect && anyParentAlive && toNum(run.age) < 64) {
    pState.neglectTurns += 1;
    const lim = getParentsNeglectLimits(run, gameData);
    if (pState.neglectTurns >= Math.max(1, lim.warn - 1)) {
      pushLog(
        run,
        `【親情提醒】你已連續 ${pState.neglectTurns} 個回合未在時間背包陪伴父母（門檻 ${lim.fatal} 回合），請記得安排時間回家看看他們！`,
        'system'
      );
    }
  }
  if (isParentsHarmonyBuffActive(run)) {
    const hb = pCfg.harmonyBuff;
    const freeCaps = getVitalsConfig(gameData).freeRegenCaps;
    run.mood += Math.min(toNum(freeCaps.mood), Math.ceil(toNum(hb.turnMood) * 0.65));
    run.energy += Math.min(toNum(freeCaps.energy), Math.ceil(toNum(hb.turnEnergy) * 0.55));
    run.health += Math.min(toNum(freeCaps.health), Math.ceil(toNum(hb.turnHealth) * 0.65));
  }

  // Batch F：45 / 60 / 70 歲中晚年健康自然衰減（可由養生設施、御醫與運動抵銷）
  const ageDecay = getAgeHealthDecay(run, gameData);
  if (ageDecay.finalDrain > 0) {
    run.health = toNum(run.health) - ageDecay.finalDrain;
    pushLog(
      run,
      `【歲月耗損】隨年齡增長健康自然消耗 -${ageDecay.finalDrain}${ageDecay.reductionPct > 0 ? `（養生療程已減免 ${ageDecay.reductionPct}%）` : ''}。`,
      'system'
    );
  }

  // 毛孩寵物系統：依本回合陪伴點數結算各隻毛孩 Buff 或疏忽危機
  resolvePetsTurnCareAndBuffs(run, petCarePointsGain, gameData);

  // Batch C：配偶枕邊人光環、紅顏私邸供養與曝光修羅場、子女陪伴與三代同堂反哺
  const famTurnRes = applyFamilyTurnResolution(run, meta, evaluation, gameData);
  if (famTurnRes && famTurnRes.shurabaEvent) {
    if (!Array.isArray(run._pendingFamilyEvents)) run._pendingFamilyEvents = [];
    run._pendingFamilyEvents.push(famTurnRes.shurabaEvent);
  }

  // Phase 2：限時即時 NPC 邀約／低潮事件方塊結算（必須與該 NPC 陪伴塊同時放入才觸發專屬劇情）
  const inviteEvents = consumePlacedNpcInviteBlocks(run, gameData);
  if (inviteEvents.length > 0) {
    if (!Array.isArray(run._pendingFamilyEvents)) run._pendingFamilyEvents = [];
    run._pendingFamilyEvents.push(...inviteEvents);
  }

  const prevChaBorrow = toNum(run._borrowCharismaDelta);
  const nextChaBorrow = toNum(borrowedEffects.charismaBonus);
  if (nextChaBorrow !== prevChaBorrow) {
    run.attributes.charisma = clamp(toNum(run.attributes.charisma) + (nextChaBorrow - prevChaBorrow), 1, 999);
    run._borrowCharismaDelta = nextChaBorrow;
    run._charismaBorrowApplied = nextChaBorrow > 0;
  }
  const prevIntBorrow = toNum(run._borrowIntelligenceDelta);
  const nextIntBorrow = toNum(borrowedEffects.intelligenceBonus);
  if (nextIntBorrow !== prevIntBorrow) {
    run.attributes.intelligence = clamp(toNum(run.attributes.intelligence) + (nextIntBorrow - prevIntBorrow), 1, 999);
    run._borrowIntelligenceDelta = nextIntBorrow;
  }

  if (isObj(meta)) {
    if (!isObj(meta.peakSkills)) meta.peakSkills = {};
    for (const sk of Object.keys(run.skills)) {
      meta.peakSkills[sk] = Math.max(toNum(meta.peakSkills[sk]), toNum(run.skills[sk]));
    }
  }

  // 人脈口碑聯動：本回合陪伴的 NPC 若與其他已認識 NPC 為交好關係，連帶提升 +2 好感
  if (placedNpcIds.size > 0) {
    const rippledIds = new Set();
    for (const srcId of placedNpcIds) {
      const srcNpc = findById(gameData?.npcs, srcId);
      for (const rel of getNpcRelationships(srcId, gameData)) {
        if (!rel.ripple) continue;
        if (placedNpcIds.has(rel.otherId) || rippledIds.has(rel.otherId)) continue;
        const otherSt = prepareNpcSt(run, rel.otherId);
        if (!otherSt.met) continue;
        const otherNpc = findById(gameData?.npcs, rel.otherId);
        const prev = otherSt.affection;
        otherSt.affection = Math.min(otherSt.moneyTrapped ? MONEY_TRAP_CAP : 100, otherSt.affection + 2);
        if (otherSt.affection > prev) {
          rippledIds.add(rel.otherId);
          pushLog(
            run,
            `【人脈聯動】你陪伴了「${srcNpc?.name || srcId}」，其${rel.label}「${otherNpc?.name || rel.otherId}」對你的好感也連帶 +${otherSt.affection - prev}！`,
            'npc'
          );
        }
      }
    }
  }

  // 熟人近況短訊（SMS）：本回合未進背包的已相識角色偶爾捎來一句符合年齡與關係的日常問候
  generateNpcDailySms(run, gameData, placedNpcIds);

  return { rawEnergy, placedNpcIds, overloadInfo };
}

const TRAIT_PROGRESS_UNLOCK_THRESHOLD = 100;

function addTraitProgress(run, traitId, amount, gameData, meta = null) {
  if (!traitId || typeof traitId !== 'string') return;
  const delta = toNum(amount);
  if (delta <= 0) return;
  if (!isObj(run.traitProgress)) run.traitProgress = {};
  run.traitProgress[traitId] = toNum(run.traitProgress[traitId]) + delta;
  if (run.traitProgress[traitId] >= TRAIT_PROGRESS_UNLOCK_THRESHOLD) {
    addTraitToRun(run, meta, traitId, gameData);
  }
}

function applyTraitProgressEffects(run, meta, rawProgress, gameData) {
  if (!rawProgress) return;
  if (typeof rawProgress === 'string') {
    addTraitProgress(run, rawProgress, 34, gameData, meta);
    return;
  }
  if (isObj(rawProgress)) {
    for (const [traitId, val] of Object.entries(rawProgress)) {
      const pts = toNum(val);
      if (pts > 0) addTraitProgress(run, traitId, pts, gameData, meta);
    }
  }
}

function generateNpcDailySms(run, gameData, placedNpcIds) {
  if (!isObj(run) || !isObj(gameData)) return null;
  const curAge = toNum(run.age, 6);
  if (curAge < 8 || toNum(run.turn, 1) < 2) return null;
  const placed = placedNpcIds instanceof Set ? placedNpcIds : new Set();

  // 優先檢查財富與人生高光里程碑祝賀短訊（每個里程碑每局只祝賀一次）
  const metAll = asArray(gameData.npcs).filter((n) => {
    if (!n || !n.id) return false;
    const st = run.npcState?.[n.id];
    return Boolean(st && st.met && !st.deceased);
  });
  if (metAll.length > 0) {
    if (!Array.isArray(run._wealthSmsMilestones)) run._wealthSmsMilestones = [];
    const seenM = run._wealthSmsMilestones;
    const hasEstate = asArray(run.wealth?.luxuryIds).some((lid) => {
      const lx = asArray(gameData?.wealth?.luxuries).find((x) => x && x.id === lid);
      return lx && (String(lx.category || '').includes('房') || String(lx.category || '').includes('宅') || /villa|penthouse|manor|estate|island/i.test(lid));
    });
    let milestoneKey = null;
    if (run.company?.ipoCompleted && !seenM.includes('ipo')) milestoneKey = 'ipo';
    else if (toNum(run.money) >= 100000000 && !seenM.includes('hundred_million')) milestoneKey = 'hundred_million';
    else if (hasEstate && !seenM.includes('mansion')) milestoneKey = 'mansion';
    else if (curAge >= 18 && toNum(run.money) >= 1000000 && !seenM.includes('million')) milestoneKey = 'million';

    if (milestoneKey) {
      seenM.push(milestoneKey);
      const spouseId = run.marriage?.stage === 'married' ? run.marriage.spouseId : null;
      const picked =
        (spouseId && metAll.find((n) => n.id === spouseId)) ||
        metAll
          .slice()
          .sort((a, b) => {
            const sa = run.npcState[a.id] || {};
            const sb = run.npcState[b.id] || {};
            const la = sa.relationship === 'lover' ? 1 : 0;
            const lb = sb.relationship === 'lover' ? 1 : 0;
            if (la !== lb) return lb - la;
            return toNum(sb.affection) - toNum(sa.affection);
          })[0];
      if (picked) {
        const pst = run.npcState[picked.id] || {};
        const isLoverM = pst.relationship === 'lover' || picked.id === spouseId;
        const msgMap = {
          ipo: isLoverM
            ? '電視直播看到你敲響上市鐘聲那一刻，我比自己還激動！晚上回家不談公事，只想好好抱你慶祝。'
            : '新聞全在報你公司敲鐘上市啦！誰還記得當年我們擠在小吃店啃餅乾的樣子？今晚我請客乾一杯！',
          hundred_million: isLoverM
            ? '聽說你在圈子裡已經站上億萬身家了……但對我來說，最珍貴的還是每天牽你的那雙手，別把自己累垮。'
            : '老天，破億了啊！以前總聽你說要改寫人生，沒想到你真的辦到了，改天一定要帶我開開眼界！',
          mansion: isLoverM
            ? '聽說你入手了新的宅邸，那陽台晚風一定很舒服吧？改天帶我一起挑一盆窗台植物好嗎？'
            : '喬遷之喜啊大富豪！以後去你新家作客，可別忘記我們當年那群舊相識喔！',
          million: isLoverM
            ? '恭喜賺到人生第一桶金！看著你一步步走出前世的陰影，我由衷替你開心。'
            : '厲害啊，終於存到第一桶金百萬了！找個週末出來聚聚，替你好好慶祝一下！',
        };
        const mText = msgMap[milestoneKey];
        run.lastNpcSms = {
          npcId: picked.id,
          npcName: picked.name,
          text: mText,
          age: Math.floor(curAge),
          turn: toNum(run.turn, 1),
          isLover: isLoverM,
          dismissed: false,
        };
        pushLog(run, `🥂【高光時刻短訊 · ${picked.name}】「${mText}」`, 'gold');
        return run.lastNpcSms;
      }
    }
  }

  const candidates = metAll.filter((n) => !placed.has(n.id));
  if (candidates.length === 0) return null;

  const prevId = run.lastNpcSms?.npcId || '';
  const pool = candidates.length > 1 ? candidates.filter((c) => c.id !== prevId) : candidates;
  pool.sort((a, b) => toNum(run.npcState[b.id]?.affection) - toNum(run.npcState[a.id]?.affection));
  const topSlice = pool.slice(0, Math.min(5, pool.length));
  const npc = topSlice[Math.floor(Math.random() * topSlice.length)];
  if (!npc) return null;
  const st = run.npcState[npc.id] || {};
  const isLover = st.relationship === 'lover';

  let text = '';
  if (curAge < 18) {
    const lines = [
      '放學後要不要去老地方喝杯東西？我今天抄了超好用的重點筆記。',
      '這週的作業快把我壓垮了，有空一起出來透透氣吧！',
      '剛剛經過校門口想起妳，明天見面再帶點零嘴給妳。',
    ];
    text = lines[Math.floor(Math.random() * lines.length)];
  } else if (curAge < 35) {
    text = isLover
      ? [
          '忙完這輪記得好好吃飯，晚上等妳通個電話再睡。',
          '剛路過我們常去的巷口，忽然很想見妳一面。',
          '今天在外頭遇到一點小麻煩，不過一想到有妳在身後就不累了。',
        ][Math.floor(Math.random() * 3)]
      : [
          '最近這陣子節奏好快，周末如果有空檔約出來喝杯咖啡？',
          '剛看了一篇有趣的產業評論立刻想到妳，改天飯局慢慢聊！',
          '熬夜別熬太兇，下回合記得留半天空檔聚一聚。',
        ][Math.floor(Math.random() * 3)];
  } else if (curAge < 55) {
    text = isLover
      ? '不管外頭風浪多大，回家桌上永遠有熱湯等著妳。'
      : '步入中年才發覺能說真心話的老友沒幾個，這季有空一起飲茶吧。';
  } else {
    text = isLover
      ? '今天公園風很柔和，慢一點走也沒關係，我一直都在。'
      : '老朋友，最近身子骨可好？得閒一起去海濱長廊散步看夕陽。';
  }

  run.lastNpcSms = {
    npcId: npc.id,
    npcName: npc.name,
    text,
    age: Math.floor(curAge),
    turn: toNum(run.turn, 1),
    isLover,
    dismissed: false,
  };
  pushLog(run, `📩【近況短訊 · ${npc.name}】「${text}」`, 'npc');
  return run.lastNpcSms;
}

function buildDynamicShurabaEvent(run, gameData, placedNpcIds) {
  const cross = isObj(gameData?.crossNpcEvents) ? gameData.crossNpcEvents : {};
  const curAge = toNum(run.age, 6);
  if (curAge < 16) return null;
  const isPartnerNpc = (nid) => {
    const st = run.npcState?.[nid];
    if (!st || !st.met || st.deceased) return false;
    return (
      st.relationship === 'lover' ||
      (run.marriage?.stage === 'married' && run.marriage?.spouseId === nid) ||
      asArray(run.marriage?.secretPartners).some((p) => p && p.npcId === nid)
    );
  };
  const candidates = asArray(gameData?.npcs).filter((n) => n && n.id && n.is_romanceable && isPartnerNpc(n.id));
  if (candidates.length < 2) return null;
  const hasAnyPossessivePartner = candidates.some((c) => getNpcAttachmentInfo(c.id, gameData)?.styleId === 'possessive');
  if (!hasAnyPossessivePartner) return null;

  const placed = placedNpcIds instanceof Set ? placedNpcIds : new Set();
  const iconic = asArray(cross.iconicTrianglePairs).find((p) => {
    if (!p || !p.npcA || !p.npcB) return false;
    const key = `shuraba_iconic_${p.npcA}_${p.npcB}`;
    if (run.triggeredEvents.includes(key)) return false;
    const styleA = getNpcAttachmentInfo(p.npcA, gameData)?.styleId;
    const styleB = getNpcAttachmentInfo(p.npcB, gameData)?.styleId;
    if (styleA !== 'possessive' && styleB !== 'possessive') return false;
    return candidates.some((c) => c.id === p.npcA) && candidates.some((c) => c.id === p.npcB);
  });

  let npcA = null;
  let npcB = null;
  let eventKey = '';
  let title = '';
  let desc = '';
  let cg = 'assets/game/backgrounds/scenes/bg_scene_cozy_cafe.png';

  if (iconic) {
    npcA = findById(gameData?.npcs, iconic.npcA);
    npcB = findById(gameData?.npcs, iconic.npcB);
    eventKey = `shuraba_iconic_${iconic.npcA}_${iconic.npcB}`;
    title = iconic.title;
    desc = iconic.desc;
  } else {
    const sorted = candidates.slice().sort((a, b) => {
      const aPos = getNpcAttachmentInfo(a.id, gameData)?.styleId === 'possessive' ? 200 : 0;
      const bPos = getNpcAttachmentInfo(b.id, gameData)?.styleId === 'possessive' ? 200 : 0;
      const aScore = aPos + (placed.has(a.id) ? 100 : 0) + toNum(run.npcState[a.id]?.affection);
      const bScore = bPos + (placed.has(b.id) ? 100 : 0) + toNum(run.npcState[b.id]?.affection);
      return bScore - aScore;
    });
    npcA = sorted[0];
    npcB = sorted[1];
    const attA = getNpcAttachmentInfo(npcA.id, gameData)?.styleId || 'affectionate';
    const attB = getNpcAttachmentInfo(npcB.id, gameData)?.styleId || 'affectionate';
    if (attA !== 'possessive' && attB !== 'possessive') return null;
    const templates = asArray(cross.shurabaTemplates).filter(
      (t) => t && curAge >= toNum(t.minAge, 16) && !run.triggeredEvents.includes(`${t.id}_${npcA.id}_${npcB.id}`)
    );
    if (templates.length === 0) return null;
    const tpl = templates[Math.floor(Math.random() * templates.length)];
    eventKey = `${tpl.id}_${npcA.id}_${npcB.id}`;
    title = tpl.title;
    cg = tpl.cg || cg;
    const attReact = (tpl.tagReaction && tpl.tagReaction[attA]) || '';
    desc = String(tpl.storyTemplate || '')
      .replaceAll('{nameA}', npcA.name)
      .replaceAll('{nameB}', npcB.name) + (attReact ? `\n\n${attReact}` : '');
  }

  if (!npcA || !npcB) return null;
  run.lastCrossEventTurn = toNum(run.turn, 1);
  return {
    id: eventKey,
    type: 'cross_shuraba',
    title,
    desc,
    cg,
    choices: [
      {
        id: 'choose_a',
        text: `坦白牽起 ${npcA.name} 的手（「我一直只在意妳一個人。」）`,
        requireCheck: false,
        successText: `${npcA.name} 眼底瞬間亮起安心與驚喜的光芒；${npcB.name} 沉默數秒後只留下一句祝好，轉身退回普通距離。`,
        successEffects: {
          mood: 4,
          npcAffectionMap: { [npcA.id]: 12, [npcB.id]: -18 },
          breakupNpcIds: [npcB.id],
        },
      },
      {
        id: 'smooth_talk',
        text: '高情商打圓場，順手替兩位老友介紹點單化解尷尬（魅力檢定）',
        requireCheck: true,
        checkTarget: 'charisma',
        difficulty: 13,
        successText: '靠著從容滴水不漏的分寸，妳驚險地把火藥味化為一桌微笑寒暄！',
        successEffects: {
          mood: 5,
          npcAffectionMap: { [npcA.id]: 3, [npcB.id]: 3 },
        },
        failText: '圓場圓到越描越黑！兩位同時冷笑著合上菜單，妳默默在心裡替自己捏了把冷汗。',
        failEffects: {
          mood: -8,
          npcAffectionMap: { [npcA.id]: -10, [npcB.id]: -10 },
        },
      },
      {
        id: 'fumble_escape',
        text: '當場腳底抹油喊一聲「公司突然急電」落荒而逃',
        requireCheck: false,
        successText: '現場徹底大翻車，卻意外替多周目記憶留下了一段讓人哭笑不得的傳奇。',
        successEffects: {
          mood: -6,
          npcAffectionMap: { [npcA.id]: -12, [npcB.id]: -12 },
        },
      },
    ],
  };
}

function pickCrossOrShurabaEvent(run, gameData, placedNpcIds) {
  const curAge = toNum(run.age, 6);
  const turn = toNum(run.turn, 1);
  if (curAge < 13 || turn < 4) return null;
  if (turn - toNum(run.lastCrossEventTurn, 0) < 4) return null;

  // 優先偵測高好感多線重疊的修羅場，否則檢查可觸發的跨角色群像對話
  if (Math.random() < 0.55) {
    const shuraba = buildDynamicShurabaEvent(run, gameData, placedNpcIds);
    if (shuraba) return shuraba;
  }
  const banters = asArray(gameData?.crossNpcEvents?.groupBanterEvents);
  const eligible = banters.filter((ev) => {
    if (!ev || !ev.id) return false;
    if (run.triggeredEvents.includes(ev.id)) return false;
    if (curAge < toNum(ev.minAge, 13)) return false;
    const reqIds = asArray(ev.requireNpcIds);
    return reqIds.length >= 2 && reqIds.every((id) => {
      const st = run.npcState?.[id];
      return Boolean(st && st.met && !st.deceased);
    });
  });
  if (eligible.length === 0 || Math.random() > 0.45) return null;
  const picked = eligible[Math.floor(Math.random() * eligible.length)];
  run.lastCrossEventTurn = turn;
  return { ...picked, type: 'cross_group' };
}

function applyShuraba(run, evaluation, gameData) {
  const hasPr = run && run.wealth && asArray(run.wealth.staffIds).includes('staff_pr');
  for (const bonus of asArray(evaluation.adjacencyBonuses)) {
    if (!isObj(bonus) || bonus.type !== 'shuraba') continue;
    const basePenalty = bonus.penaltyAffection !== undefined ? Math.abs(toNum(bonus.penaltyAffection)) : 25;
    const penalty = hasPr ? Math.round(basePenalty * 0.5) : basePenalty;
    const names = [];
    for (const npcId of asArray(bonus.npcIds)) {
      const st = prepareNpcSt(run, npcId);
      st.affection = Math.max(0, st.affection - penalty);
      const npc = findById(gameData && gameData.npcs, npcId);
      names.push(`${npc ? npc.name : npcId}（好感度 -${penalty} → ${st.affection}）`);
    }
    run.shurabaTotal = toNum(run.shurabaTotal) + 1;
    pushLog(run, `【修羅場】${names.join('、')}`, 'shuraba');
  }
}

function updateNpcStories(run, meta, gameData, placedNpcIds, forbidPlaced) {
  for (const npc of asArray(gameData && gameData.npcs)) {
    if (!npc || !npc.id) continue;
    const st = prepareNpcSt(run, npc.id);
    if (!st.met) continue;

    if (st.moneyTrapped) st.affection = Math.min(st.affection, MONEY_TRAP_CAP);

    if (isObj(meta)) {
      if (!isObj(meta.npcFamiliarity)) meta.npcFamiliarity = {};
      meta.npcFamiliarity[npc.id] = Math.max(
        toNum(meta.npcFamiliarity[npc.id]),
        Math.min(100, st.affection)
      );
      if (!meta.metNpcsEver.includes(npc.id)) meta.metNpcsEver.push(npc.id);
    }

    asArray(npc.story_layers).forEach((layer, index) => {
      if (!isObj(layer)) return;
      if (st.unlockedStages.includes(index)) return;
      const minAge = layer.minAge !== undefined && layer.minAge !== null ? toNum(layer.minAge) : 0;
      const deadline = layer.deadlineAge !== undefined && layer.deadlineAge !== null ? toNum(layer.deadlineAge) : 99;
      if (st.companionCount >= toNum(layer.requiredCount) && toNum(run.age) >= minAge && toNum(run.age) <= deadline) {
        st.unlockedStages.push(index);
        pushLog(run, `【${npc.name} 故事解鎖】${layer.text}`, 'npc');
      }
    });

    const quest = isObj(npc.ultimate_quest) ? npc.ultimate_quest : null;
    if (!quest) continue;
    if (run.stage === 'prime') {
      if (placedNpcIds.has(npc.id) && !forbidPlaced) {
        st.primeConsecutive += 1;
      } else {
        st.primeConsecutive = 0;
      }
      const required = toNum(quest.requiredPrimeConsecutive) || 3;
      if (!st.questCompleted && st.primeConsecutive >= required) {
        st.questCompleted = true;
        if (quest.reward_trait) addTraitToRun(run, meta, quest.reward_trait, gameData);
        pushLog(run, `【金色心結完成】${quest.completion_text || quest.title || npc.name}`, 'golden');
      }
    } else {
      st.primeConsecutive = 0;
    }
  }
}

/* ------------------------------------------------------------------ */
/* #06 死亡中斷「未竟之約」遺信生成與命運補完                              */
/* ------------------------------------------------------------------ */

export function generateUnsentLetterOnDeath(run, meta, gameData, crisisEvent = null) {
  if (!isObj(run) || !isObj(meta)) return null;
  prepareMeta(meta);
  const dejavuMap = gameData?.dejavuAndLetters?.npcs || {};
  const npcs = asArray(gameData?.npcs);
  const metCandidates = npcs
    .filter((n) => n && run.npcState?.[n.id]?.met)
    .map((n) => ({
      npc: n,
      aff: toNum(run.npcState[n.id].affection),
      isLover: run.npcState[n.id].relationship === 'lover',
    }))
    .sort((a, b) => (b.isLover ? 200 : 0) + b.aff - ((a.isLover ? 200 : 0) + a.aff));

  const top = metCandidates[0];
  if (!top) return null;

  const entry = dejavuMap[top.npc.id];
  const letterText =
    (entry && entry.unsentLetter) ||
    `如果你還聽得見，請別把我們約好一起看的風景留在這一年。下一輪，一定要平安活過 ${roundNum(run.age)} 歲，回來跟我碰杯。`;
  const deathAge = Math.max(6, Math.floor(toNum(run.age)));
  const crisisId = crisisEvent?.id || 'early_death';
  const crisisTitle = crisisEvent?.title || run.deathReason || '意外中斷';

  // 若同 NPC 同死亡年齡尚未存有未補完的遺信，新增一封存入記憶聖殿
  const existing = meta.unsentLetters.find(
    (l) => l.npcId === top.npc.id && l.deathAge === deathAge && !l.fulfilled
  );
  if (existing) return existing;

  const letter = {
    id: `letter_${top.npc.id}_${deathAge}_r${meta.runCount}`,
    npcId: top.npc.id,
    npcName: top.npc.name,
    deathAge,
    crisisId,
    crisisTitle,
    letterText,
    createdAtRun: toNum(meta.runCount) || 1,
    fulfilled: false,
    fulfilledAtRun: null,
    memorialTitle: entry?.fateCompletion?.title || `與 ${top.npc.name} 的未竟之約`,
  };
  meta.unsentLetters.unshift(letter);
  if (meta.unsentLetters.length > 30) meta.unsentLetters.splice(30);
  run._generatedUnsentLetter = letter;
  pushLog(run, `【記憶聖殿 · 未竟之約】${top.npc.name} 為你留下一封未寄出的遺信（下周目活過 ${deathAge} 歲可補完命運）。`, 'golden');
  return letter;
}

export function checkUnsentLetterFulfillments(run, meta, gameData) {
  if (!isObj(run) || !isObj(meta) || !run.alive) return [];
  prepareRun(run);
  prepareMeta(meta);
  const dejavuMap = gameData?.dejavuAndLetters?.npcs || {};
  const fulfilledNow = [];

  for (const letter of meta.unsentLetters) {
    if (!letter || letter.fulfilled) continue;
    if (toNum(meta.runCount) <= toNum(letter.createdAtRun) && toNum(run.turn) < 3) continue;
    if (toNum(run.age) > toNum(letter.deathAge)) {
      letter.fulfilled = true;
      letter.fulfilledAtRun = toNum(meta.runCount) || 1;
      run.fulfilledLettersThisRun.push(letter.id);

      const entry = dejavuMap[letter.npcId];
      const fc = entry?.fateCompletion || {};
      const rewardMoney = toNum(fc.rewardMoney) || 15000;
      const rewardWs = toNum(fc.rewardWorldlyScore) || 80;
      const rewardAff = toNum(fc.rewardAffection) || 15;
      const title = fc.title || letter.memorialTitle || `與 ${letter.npcName} 的命運補完`;
      const epilogue =
        fc.text ||
        `你成功跨越了前世 ${letter.deathAge} 歲的生死門檻。${letter.npcName} 緊緊握住你的手：「太好了……這一次，我們沒有錯過彼此。」`;

      run.money = toNum(run.money) + rewardMoney;
      run.worldlyScore = toNum(run.worldlyScore) + rewardWs;
      const letterCaps = getStatCaps(run, gameData);
      run.mood = clamp(roundNum(toNum(run.mood) + 15), 0, letterCaps.mood);
      meta.oracleFoilTickets = Math.min(5, toNum(meta.oracleFoilTickets) + 1);

      if (run.npcState && run.npcState[letter.npcId]) {
        const st = prepareNpcSt(run, letter.npcId);
        st.met = true;
        st.affection = Math.min(st.moneyTrapped ? MONEY_TRAP_CAP : 100, st.affection + rewardAff);
        meta.npcFamiliarity[letter.npcId] = Math.max(toNum(meta.npcFamiliarity[letter.npcId]), st.affection);
      }

      pushLog(
        run,
        `【命運補完 · ${title}】成功活過前世 ${letter.deathAge} 歲死劫！${epilogue}（金錢 +$${rewardMoney.toLocaleString('en-US')}、世俗分 +${rewardWs}、先知金箔 +1）`,
        'golden'
      );
      unlockAchievement(run, meta, gameData, 'ach_fate_completion');
      awardArkLog(run, meta, gameData, 'ark_log_05');
      fulfilledNow.push({ letter, title, epilogue, rewardMoney, rewardWs, rewardAff });
    }
  }
  return fulfilledNow;
}

function clampRunStats(run, meta, gameData, traitEffects, rawEnergy, overloadInfo = null) {
  if (rawEnergy < 0) {
    const drain = Math.ceil(Math.abs(rawEnergy) * 0.4);
    run.health -= drain;
    pushLog(run, `精力透支（${roundNum(rawEnergy)}），健康額外 -${drain}。`, 'warning');
  }
  const caps = getStatCaps(run, gameData, traitEffects);
  run.health = Math.min(roundNum(run.health), caps.health);
  run.energy = clamp(roundNum(run.energy), 0, caps.energy);
  run.mood = clamp(roundNum(run.mood), 0, caps.mood);
  run.money = Math.max(0, roundNum(run.money));
  run.worldlyScore = roundNum(run.worldlyScore);
  if (run.health <= 0) {
    run.health = 0;
    run.alive = false;
    run.deathReason = '長期透支與身心耗竭，健康歸零。';
    pushLog(run, `死亡：${run.deathReason}`, 'death');
    generateUnsentLetterOnDeath(run, meta, gameData, null);
  } else {
    // Batch F：健康跌破 15 強制住院休養（付醫藥費、鎖下回合背包格並拉回安全線）
    const hosp = checkAndApplyHospitalization(run, gameData);
    if (hosp.hospitalized) {
      pushLog(
        run,
        `【強制住院休養】健康跌破警戒線！緊急住院治療花費 $${hosp.fee.toLocaleString('en-US')}、下回合鎖定 ${hosp.locksAdded} 格時間背包休養，健康暫時穩住至 ${hosp.restoredHealth}。`,
        'danger'
      );
    }
  }
  recordVitalsTelemetry(run, gameData, overloadInfo);
}

function getPlayerRouteTags(run) {
  const tags = new Set();
  if (!isObj(run)) return tags;
  const skills = isObj(run.skills) ? run.skills : {};
  const skillToTag = { study: 'academic', work: 'corporate', invest: 'invest', social: 'social', art: 'art' };
  const ranked = Object.entries(skillToTag)
    .map(([sk, tag]) => ({ tag, lv: toNum(skills[sk]) }))
    .sort((a, b) => b.lv - a.lv);
  if (ranked[0] && ranked[0].lv >= 12) tags.add(ranked[0].tag);
  if (ranked[1] && ranked[1].lv >= 20 && ranked[1].lv >= ranked[0].lv * 0.72) tags.add(ranked[1].tag);

  const originId = run.originConfig?.originId || '';
  if (originId === 'origin_humble') tags.add('humble');
  if (originId === 'origin_scholar' || originId === 'origin_stargate_orphan') tags.add('academic');
  if (originId === 'origin_merchant') tags.add('invest');

  const careerId = run.wealth?.careerId || '';
  if (/tech|finance|biz|exec|quant/i.test(careerId)) tags.add('corporate');
  if (/invest|finance|fund/i.test(careerId)) tags.add('invest');
  if (/art|media|design|music|writer/i.test(careerId)) tags.add('art');
  if (/acad|science|doc|med|research/i.test(careerId)) tags.add('academic');

  const money = toNum(run.money);
  if (money < 80000 && toNum(run.age) >= 18) tags.add('humble');
  if (money >= 15000000) tags.add('elite');
  if (isObj(run.company)) tags.add('corporate');
  if (
    isObj(run.expedition) &&
    (run.expedition.active || toNum(run.expedition.totalExpeditionsStarted) > 0 || asArray(run.expedition.completedRoutes).length > 0 || asArray(run.expedition.ownedRelics).length > 0)
  ) {
    tags.add('expedition');
  }
  if (run.marriage?.stage === 'married' || asArray(run.children).length > 0 || (run.parents && !run.parents.disabled && run.parents.reconciled)) {
    tags.add('family');
  }
  return tags;
}

function pickWeightedRandomEvent(pool, run, meta) {
  if (!Array.isArray(pool) || pool.length === 0) return null;
  const playerTags = getPlayerRouteTags(run);
  const recentSet = new Set(asArray(meta?.recentRandomEventIds));
  const weights = [];
  let total = 0;

  for (const ev of pool) {
    const evTags = asArray(ev.routeTags).filter((t) => t && t !== 'general');
    let w = 1;
    if (evTags.length > 0 && playerTags.size > 0) {
      const matches = evTags.filter((t) => playerTags.has(t)).length;
      if (matches >= 2) w = 4.5;
      else if (matches === 1) w = 3.5;
      else w = 0.4;
    }
    if (recentSet.has(ev.id)) {
      w *= 0.2;
    }
    // 專屬流派新事件若符合條件給予小幅優先度以放大路線體感
    if (String(ev.id || '').startsWith('route_evt_')) {
      w *= 1.35;
    }
    weights.push(w);
    total += w;
  }

  if (total <= 0) return pool[Math.floor(Math.random() * pool.length)];
  let roll = Math.random() * total;
  for (let i = 0; i < pool.length; i++) {
    roll -= weights[i];
    if (roll <= 0) return pool[i];
  }
  return pool[pool.length - 1];
}

function isRandomEventAvailable(run, ev) {
  if (!ev || ev.type !== 'random') return false;
  const stages = asArray(ev.stages);
  const stageMatched =
    stages.length === 0 ||
    stages.includes('any') ||
    stages.includes(run.stage) ||
    (run.stage === 'midlife' && stages.includes('late'));
  if (!stageMatched) return false;
  if (ev.minAge !== undefined && ev.minAge !== null && toNum(run.age) < toNum(ev.minAge)) return false;
  if (ev.maxAge !== undefined && ev.maxAge !== null && toNum(run.age) > toNum(ev.maxAge)) return false;
  if (ev.minMoney !== undefined && ev.minMoney !== null && toNum(run.money) < toNum(ev.minMoney)) return false;
  if (ev.maxMoney !== undefined && ev.maxMoney !== null && toNum(run.money) > toNum(ev.maxMoney)) return false;
  if (ev.requiresCompany && !isObj(run.company)) return false;
  if (ev.requiresExpedition) {
    const exp = run.expedition;
    const hasExp = Boolean(
      isObj(exp) &&
      (exp.active || toNum(exp.totalExpeditionsStarted) > 0 || asArray(exp.completedRoutes).length > 0 || asArray(exp.ownedRelics).length > 0)
    );
    if (!hasExp) return false;
  }
  if (isObj(ev.minSkills)) {
    for (const [sk, reqLv] of Object.entries(ev.minSkills)) {
      if (toNum(run.skills?.[sk]) < toNum(reqLv)) return false;
    }
  }
  const turns = run.turn === undefined ? 1 : toNum(run.turn);
  const lastTurns = run.triggeredEvents
    .map((key) => String(key))
    .filter((key) => key.startsWith(`${ev.id}_t`))
    .map((key) => Number(key.slice(ev.id.length + 2)))
    .filter((n) => Number.isFinite(n));
  if (lastTurns.length > 0 && turns - Math.max(...lastTurns) < REPEAT_RANDOM_EVENT_GAP) return false;
  return true;
}

export function pickPendingEvents(run, meta, gameData) {
  const events = asArray(gameData && gameData.events).filter((ev) => isObj(ev) && ev.id);
  const pending = [];

  if (run.stage === 'student') {
    for (const ev of events) {
      if (ev.type !== 'exam') continue;
      const dueAges = asArray(ev.triggerAges)
        .map(toNum)
        .filter((age) => run.age >= age && !run.triggeredEvents.includes(`${ev.id}_${age}`));
      if (dueAges.length === 0) continue;
      pending.push({ ...ev, _matchedAge: Math.max(...dueAges) });
      break;
    }
  }

  for (const ev of events) {
    if (ev.type !== 'history') continue;
    if (!(run.age >= toNum(ev.triggerAge))) continue;
    if (run.triggeredEvents.includes(ev.id)) continue;
    if (isObj(meta)) {
      if (!Array.isArray(meta.knownHistoryEvents)) meta.knownHistoryEvents = [];
      if (!meta.knownHistoryEvents.includes(ev.id)) meta.knownHistoryEvents.push(ev.id);
    }
    pending.push(ev);
  }

  if (toNum(meta?.runCount, 1) >= 2) {
    for (const ev of events) {
      if (ev.type !== 'windfall') continue;
      if (!(run.age >= toNum(ev.triggerAge))) continue;
      if (run.triggeredEvents.includes(ev.id)) continue;
      if (!meetsWindfallRequirements(run, ev)) continue;
      pending.push(ev);
    }
  }

  for (const ev of events) {
    if (ev.type !== 'death_crisis') continue;
    if (!(run.age >= toNum(ev.triggerAge))) continue;
    if (run.triggeredEvents.includes(ev.id)) continue;
    if (run.triggeredEvents.includes(`${ev.id}_passed`)) continue;
    pending.push(ev);
  }

  // 核心 NPC 命運死劫救援線（林澈 26 / 黃詠詩 32 / 蘇映雪 38 / 陳醫生 47）
  for (const npcEv of pickPendingNpcCrisisEvents(run, meta, gameData)) {
    pending.push(npcEv);
  }

  // Batch A：15 場五大技能專屬高階事件（Lv.45 / 70 / 90，每回合最多觸發 1 場）
  for (const ev of events) {
    if (ev.type !== 'skill_mastery') continue;
    if (run.triggeredEvents.includes(ev.id)) continue;
    const reqAge = ev.minAge !== undefined ? toNum(ev.minAge) : toNum(ev.triggerAge || 16);
    if (run.age < reqAge) continue;
    if (isObj(ev.requireSkill) && ev.requireSkill.key) {
      if (toNum(run.skills?.[ev.requireSkill.key]) < toNum(ev.requireSkill.value)) continue;
    }
    pending.push(ev);
    break;
  }

  // 父母線專屬事件（100% 讀取 data/parents_arc.json）
  const pEvents = asArray(gameData?.parentsArc?.events);
  const pState = ensureParentsState(run);
  const pCfg = getParentsConfig(gameData, run);
  const pLimits = getParentsNeglectLimits(run, gameData);
  const curAge = toNum(run.age);
  for (const ev of (pState.disabled ? [] : pEvents)) {
    if (!ev || !ev.id) continue;
    const phase = ev.phase;
    if (phase !== 'neglect_warning' && run.triggeredEvents.includes(ev.id)) continue;
    let match = false;
    if (phase === 'omen') {
      match = curAge >= toNum(ev.triggerAge) && curAge < pCfg.repairDeadlineAge && !pState.reconciled && !pState.divorced;
    } else if (phase === 'repair_1') {
      match =
        curAge >= toNum(ev.minAge) &&
        curAge < pCfg.repairDeadlineAge &&
        !pState.reconciled &&
        !pState.divorced &&
        pState.accompanyTurns >= toNum(ev.requiredAccompany || pCfg.revealRequiredTurns);
    } else if (phase === 'repair_2') {
      match =
        curAge >= toNum(ev.minAge) &&
        curAge < pCfg.repairDeadlineAge &&
        !pState.reconciled &&
        !pState.divorced &&
        pState.repairStage >= toNum(ev.requiredStage || 1) &&
        pState.accompanyTurns >= toNum(ev.requiredAccompany || pCfg.stage2RequiredTurns);
    } else if (phase === 'repair_3') {
      match =
        curAge >= toNum(ev.minAge) &&
        curAge < pCfg.repairDeadlineAge &&
        !pState.reconciled &&
        !pState.divorced &&
        pState.repairStage >= toNum(ev.requiredStage || 2) &&
        pState.accompanyTurns >= toNum(ev.requiredAccompany || pCfg.stage3RequiredTurns);
    } else if (phase === 'divorce_fail') {
      const deadline = Math.max(toNum(ev.triggerAge || 30), pCfg.repairDeadlineAge);
      match = curAge >= deadline && !pState.reconciled && !pState.divorced;
    } else if (phase === 'unrepaired_dad_death') {
      const dadDeadline = Math.max(toNum(ev.triggerAge || 34), pCfg.repairDeadlineAge + 4);
      match = curAge >= dadDeadline && !pState.reconciled && pState.fatherAlive;
    } else if (phase === 'unrepaired_mom_death') {
      const momDeadline = Math.max(toNum(ev.triggerAge || 37), pCfg.repairDeadlineAge + 7);
      match = curAge >= momDeadline && !pState.reconciled && pState.motherAlive;
    } else if (phase === 'neglect_death') {
      match =
        pState.reconciled &&
        !pState.diedByNeglect &&
        (pState.fatherAlive || pState.motherAlive) &&
        curAge < 64 &&
        pState.neglectTurns >= pLimits.fatal;
    } else if (phase === 'neglect_warning') {
      match =
        pState.reconciled &&
        !pState.diedByNeglect &&
        (pState.fatherAlive || pState.motherAlive) &&
        curAge < 64 &&
        pState.neglectTurns >= pLimits.warn &&
        pState.neglectTurns < pLimits.fatal &&
        !pState.neglectWarned;
    } else if (phase === 'longevity_dad') {
      match = pState.reconciled && !pState.diedByNeglect && pState.fatherAlive && curAge >= toNum(ev.triggerAge || 64);
    } else if (phase === 'longevity_mom') {
      match = pState.reconciled && !pState.diedByNeglect && pState.motherAlive && curAge >= toNum(ev.triggerAge || 67);
    }
    if (match) pending.push(ev);
  }

  // 群組群體劇情（100% 讀取 data/npc_social.json，每回合最多觸發 1 場避免事件擁擠）
  const groupEvents = asArray(gameData?.npcSocial?.groupEvents);
  const cohortList = asArray(gameData?.npcSocial?.cohorts);
  for (const gev of groupEvents) {
    if (!gev || !gev.id) continue;
    if (run.triggeredEvents.includes(gev.id)) continue;
    if (curAge < toNum(gev.minAge)) continue;
    const cohort = cohortList.find((c) => c && c.id === gev.cohortId);
    if (!cohort || !isCohortUnlocked(cohort, run, gameData)) continue;
    const metInCohort = asArray(cohort.memberIds).filter((id) => Boolean(run.npcState?.[id]?.met));
    if (metInCohort.length < toNum(gev.minMetMembers || 2)) continue;
    pending.push(gev);
    break;
  }

  // 跨角色群像／修羅場／婚後同居日常事件（僅於無重要主線事件時穿插觸發）
  if (pending.length === 0) {
    const curTurn = toNum(run.turn, 1);
    const spouseId = run.marriage?.stage === 'married' ? run.marriage.spouseId : null;
    if (spouseId && curTurn - toNum(run.lastMarriedEventTurn, 0) >= 3 && !run.npcState?.[spouseId]?.deceased) {
      const mList = asArray(gameData?.marriedLifeStories?.dailyEvents).filter(
        (ev) => ev && ev.spouseId === spouseId && curAge >= toNum(ev.minAge, 22) && !run.triggeredEvents.includes(ev.id)
      );
      if (mList.length > 0 && Math.random() < 0.65) {
        const picked = mList[0];
        run.lastMarriedEventTurn = curTurn;
        pending.push({ ...picked, type: 'married_daily' });
      }
    }
  }

  // 跨角色群像／修羅場事件（僅於無重要主線事件時穿插觸發）
  if (pending.length === 0) {
    const placedIds = new Set(
      asArray(run.backpack?.placedBlocks)
        .filter((b) => b && b.isNpcBlock && b.npcId)
        .map((b) => b.npcId)
    );
    const crossEv = pickCrossOrShurabaEvent(run, gameData, placedIds);
    if (crossEv) pending.push(crossEv);
  }

  const untriggered = events.filter(
    (ev) =>
      ev.type === 'random' &&
      !run.triggeredEvents.includes(ev.id) &&
      !run.triggeredEvents.some((key) => String(key).startsWith(`${ev.id}_t`)) &&
      isRandomEventAvailable(run, ev)
  );
  const pool = untriggered.length > 0
    ? untriggered
    : events.filter((ev) => isRandomEventAvailable(run, ev));
  const turnsSince = Math.max(0, toNum(run.turnsSinceRandomEvent));
  const guaranteedIdle = pending.length === 0 && turnsSince >= 2;
  const baseIdleChance = guaranteedIdle ? 1 : RANDOM_EVENT_CHANCE;
  const withMainEventChance = 0.22;
  const chance = untriggered.length > 0
    ? (pending.length > 0 ? withMainEventChance : baseIdleChance)
    : (pending.length > 0 ? withMainEventChance * DUPLICATE_RANDOM_EVENT_CHANCE : RANDOM_EVENT_CHANCE * DUPLICATE_RANDOM_EVENT_CHANCE);
  if (pool.length > 0 && Math.random() < chance) {
    const picked = pickWeightedRandomEvent(pool, run, meta);
    if (picked) {
      pending.push(picked);
      run.turnsSinceRandomEvent = 0;
      if (isObj(meta)) {
        if (!Array.isArray(meta.recentRandomEventIds)) meta.recentRandomEventIds = [];
        meta.recentRandomEventIds = meta.recentRandomEventIds.filter((id) => id !== picked.id);
        meta.recentRandomEventIds.push(picked.id);
        if (meta.recentRandomEventIds.length > 120) {
          meta.recentRandomEventIds = meta.recentRandomEventIds.slice(-120);
        }
      }
    }
  } else if (pending.length === 0) {
    run.turnsSinceRandomEvent = turnsSince + 1;
  }

  return pending;
}

function checkTraitUnlocks(run, meta, gameData) {
  if (!isObj(run) || !isObj(gameData)) return [];
  const unlockedNow = [];
  const metCount = Object.values(run.npcState || {}).filter((st) => st && st.met).length;
  const luxuryCount = asArray(run.wealth && run.wealth.luxuryIds).length;
  const runCount = isObj(meta) ? toNum(meta.runCount) || 1 : 1;

  for (const trait of asArray(gameData.traits)) {
    if (!trait || !trait.id || !isObj(trait.autoUnlock)) continue;
    if (asArray(run.traits).includes(trait.id)) continue;
    const au = trait.autoUnlock;

    if (au.minAge !== undefined && toNum(run.age) < toNum(au.minAge)) continue;
    if (au.maxAge !== undefined && toNum(run.age) > toNum(au.maxAge)) continue;
    if (au.minMoney !== undefined && toNum(run.money) < toNum(au.minMoney)) continue;
    if (au.minWorldlyScore !== undefined && toNum(run.worldlyScore) < toNum(au.minWorldlyScore)) continue;
    if (au.minRunCount !== undefined && runCount < toNum(au.minRunCount)) continue;
    if (au.minNpcMet !== undefined && metCount < toNum(au.minNpcMet)) continue;
    if (au.minCompanions !== undefined && toNum(run.companionsTotal) < toNum(au.minCompanions)) continue;
    if (au.minLuxuryCount !== undefined && luxuryCount < toNum(au.minLuxuryCount)) continue;
    if (isObj(au.minSkill) && toNum(run.skills && run.skills[au.minSkill.key]) < toNum(au.minSkill.value)) continue;
    if (isObj(au.minAttr) && toNum(run.attributes && run.attributes[au.minAttr.key]) < toNum(au.minAttr.value)) continue;
    if (au.minPetsOwned !== undefined && toNum(run.pets?.totalAdopted) < toNum(au.minPetsOwned)) continue;
    if (au.requireRomanceOrMarriage) {
      const hasRomance =
        Boolean(run.marriage?.spouseId) ||
        Object.values(run.npcState || {}).some((st) => st && st.relationship === 'lover');
      if (!hasRomance) continue;
    }
    if (au.minExpeditionsCompleted !== undefined && asArray(run.expedition?.completedRoutes).length < toNum(au.minExpeditionsCompleted)) continue;
    if (au.requireVentureOrMarketProfit) {
      const hasVentureProfit = Boolean(run.company) || toNum(run.market?.realizedPnl) > 0;
      if (!hasVentureProfit) continue;
    }

    if (addTraitToRun(run, meta, trait.id, gameData)) {
      unlockedNow.push(trait.id);
    }
  }
  return unlockedNow;
}

const ARK_GLITCH_MESSAGES = [
  '[ARK-OS // LOG] 警告：受試者偏離最優世俗分數路徑，正在重新校準獎勵權重。',
  '[ARK-OS // 觀察] 異常情感脈衝：受試者寧可犧牲生產效率也要維持非功利連結。',
  '[ARK-OS // 母親] 記住，金錢與名望只是模擬區的沙盒測試……真正重要的人就在你身邊。',
  '[ARK-OS // 記憶溢位] 檢測到來自上一輪回的殘留神經突觸，建議保持觀測。',
];

function maybePushMotherGlitch(run, meta, placedNpcIds, forbidPlaced) {
  if (!isObj(meta) || toNum(meta.runCount) < 2) return;
  const shouldGlitch =
    (placedNpcIds.size > 0 && !forbidPlaced && Math.random() < 0.35) ||
    (toNum(run.age) >= 22 && toNum(run.worldlyScore) < 15000 && toNum(run.turn) % 6 === 0);
  if (!shouldGlitch) return;
  const idx = (toNum(run.turn) + toNum(meta.runCount)) % ARK_GLITCH_MESSAGES.length;
  pushLog(run, ARK_GLITCH_MESSAGES[idx], 'ark');
}

export function applyTurnPerformanceRoll(run, meta, gameData, evaluation, checkResult) {
  if (!isObj(run)) {
    return { multiplier: 1, summaryText: '本局人生資料無效。', pendingEvents: [] };
  }
  prepareRun(run);
  prepareMeta(meta);
  const data = isObj(gameData) ? gameData : {};

  if (!run.alive) {
    return { multiplier: 1, summaryText: '本局人生已結束。', pendingEvents: [] };
  }

  const evalObj = isObj(evaluation) ? evaluation : evaluateBackpack(run, data);
  const total = checkResult && checkResult.total !== undefined && checkResult.total !== null
    ? toNum(checkResult.total)
    : 15;
  const multiplier = total < 15 ? 0.7 : total < 25 ? 1.0 : total < 35 ? 1.3 : 1.6;

  const traitEffects = getTraitEffects(run, data, meta);
  const borrowedEffects = getBorrowedTraitEffects(run, data);
  const preMoney = toNum(run.money);
  const preWorldly = toNum(run.worldlyScore);
  const preNpcAff = {};
  for (const [nid, nst] of Object.entries(run.npcState || {})) {
    preNpcAff[nid] = toNum(nst?.affection);
  }
  const { rawEnergy, placedNpcIds, overloadInfo } = applyTurnCostsAndEffects(run, meta, evalObj, multiplier, traitEffects, borrowedEffects, data);
  run._lastTurnEvaluation = evalObj;

  // Batch D：挑戰契約（極速燃燒 / 純愛一生）即時加成
  const chalMods = getActiveChallengeModifiers(run, data);
  if (toNum(chalMods.extraEnergyDrain) > 0) {
    const chalCaps = getStatCaps(run, data, traitEffects);
    run.energy = clamp(toNum(run.energy) - toNum(chalMods.extraEnergyDrain), 0, chalCaps.energy);
  }
  if (toNum(chalMods.incomeMult) > 1.001) {
    const moneyGain = Math.max(0, toNum(run.money) - preMoney);
    const worldlyGain = Math.max(0, toNum(run.worldlyScore) - preWorldly);
    if (moneyGain > 0) run.money = Math.round(toNum(run.money) + moneyGain * (chalMods.incomeMult - 1));
    if (worldlyGain > 0) run.worldlyScore = Math.round(toNum(run.worldlyScore) + worldlyGain * (chalMods.incomeMult - 1));
  }
  if (toNum(chalMods.affectionGainMult) > 1.001) {
    for (const [nid, nst] of Object.entries(run.npcState || {})) {
      const delta = toNum(nst?.affection) - toNum(preNpcAff[nid]);
      if (delta > 0) {
        nst.affection = Math.min(100, Math.round(toNum(nst.affection) + delta * (chalMods.affectionGainMult - 1)));
      }
    }
  }
  const socialWarmthPerks = getSkillMasteryPerks(run, data);
  const passiveWarmth = Math.floor(toNum(socialWarmthPerks.passiveNpcWarmth));
  if (passiveWarmth > 0 && isObj(run.npcState)) {
    let warmedCount = 0;
    for (const [nid, nst] of Object.entries(run.npcState)) {
      if (!nst || !nst.met || isNpcDeceased(run, nid)) continue;
      let cap = nst.moneyTrapped ? MONEY_TRAP_CAP : 100;
      if ((nid === 'golden_npc_vienna' || nid === 'npc_vienna') && !nst.questCompleted && Number.isFinite(Number(traitEffects?.viennaAffectionCap))) {
        cap = Math.min(cap, toNum(traitEffects.viennaAffectionCap));
      }
      const prev = toNum(nst.affection);
      if (prev < cap) {
        nst.affection = Math.min(cap, prev + passiveWarmth);
        warmedCount += 1;
        if (isObj(meta)) {
          if (!isObj(meta.npcFamiliarity)) meta.npcFamiliarity = {};
          meta.npcFamiliarity[nid] = Math.max(toNum(meta.npcFamiliarity[nid]), Math.min(100, nst.affection));
        }
      }
    }
    if (warmedCount > 0) {
      pushLog(run, `【世紀人脈宗師】毋須奔波應酬，名望氣場令 ${warmedCount} 位已識夥伴好感度自然 +${passiveWarmth}。`, 'npc');
    }
  }
  applyShuraba(run, evalObj, data);
  applySpouseAttachmentTurnCheck(run, evalObj, data);
  applyWealthTurnPassive(run, data, meta, evalObj, multiplier);
  const legacyBlueprintReports = advanceLegacyBlueprintsTurn(run, meta, evalObj);

  const forbidId = pickForbidActivityId(data);
  const forbidPlaced = !!forbidId &&
    asArray(evalObj.perBlockSummary).some((b) => b && !b.isNpcBlock && b.activityId === forbidId);
  updateNpcStories(run, meta, data, placedNpcIds, forbidPlaced);
  checkTraitUnlocks(run, meta, data);
  maybePushMotherGlitch(run, meta, placedNpcIds, forbidPlaced);
  // 若本回合完成公益活動或資產躍升，於事件抽取前即時刷新特殊角色群組登場
  updateNpcMeetings(run, data, meta);

  clampRunStats(run, meta, data, traitEffects, rawEnergy, overloadInfo);

  if (!isObj(run.backpack)) run.backpack = { placedBlocks: [], pendingPenaltyLocks: 0 };
  const harmonyActive = isParentsHarmonyBuffActive(run);
  const overdraftScale = harmonyActive ? toNum(getParentsConfig(data).harmonyBuff.overdraftPenaltyScale) || 0.5 : 1;
  const effectiveOverdraftPenalty = Math.floor(toNum(evalObj.nextTurnOverdraftPenalty) * overdraftScale);
  const turnMasteryPerks = getSkillMasteryPerks(run, data);
  const effectiveOverworkLocks = toNum(evalObj.overworkPenaltyLocks);
  const pendingPenaltyLocks = effectiveOverdraftPenalty + effectiveOverworkLocks;
  run.backpack.pendingPenaltyLocks = toNum(run.backpack.pendingPenaltyLocks) + pendingPenaltyLocks;

  // 需求四：記錄本回合陣型，供下一回合判定「錨定方塊」（同活動同座標連續留守）
  if (isObj(run.backpack)) {
    run.backpack.prevTurnLayout = asArray(run.backpack.placedBlocks)
      .filter((b) => b && b.isMandatory !== true)
      .map((b) => ({ activityId: b.activityId, r: b.r, c: b.c }));
  }

  const summaryParts = [`發揮度 ×${multiplier.toFixed(1)}`];
  if (harmonyActive) {
    summaryParts.push(`【${getParentsConfig(data).harmonyBuff.name}】Buff 生效`);
  }
  if (toNum(evalObj.overdraftCount) > 0) {
    summaryParts.push(`覆蓋灰色格 ${toNum(evalObj.overdraftCount)} 格，下回合懲罰鎖格 +${effectiveOverdraftPenalty}`);
  }
  if (evalObj.overworkDebuff) {
    summaryParts.push(`【過勞 Debuff】排程中沒有休息／娛樂，下回合額外鎖死 ${toNum(evalObj.overworkPenaltyLocks)} 格`);
  }
  if (Array.isArray(legacyBlueprintReports) && legacyBlueprintReports.length > 0) {
    const doneCount = legacyBlueprintReports.filter((r) => r && r.completed).length;
    if (doneCount > 0) {
      summaryParts.push(`🏛️ 傳世藍圖落成 ×${doneCount}`);
    } else {
      summaryParts.push(`🏛️ 傳世藍圖推進 ${legacyBlueprintReports.map((r) => `${r.progress}%`).join('／')}`);
    }
  }
  const summaryText = summaryParts.join('；') + '。';
  pushLog(run, `第 ${run.turn} 回合結算：${summaryText}`, 'turn');

  if (!run.alive) return { multiplier, summaryText, pendingEvents: [], legacyBlueprintReports };

  const pendingEvents = augmentCrisisEventChoices(run, pickPendingEvents(run, meta, data), data);
  return { multiplier, summaryText, pendingEvents, legacyBlueprintReports };
}

/* ------------------------------------------------------------------ */
/* 4B：為重大危機／死劫／股災動態注入「配偶領域救援」與「波斯權杖斡旋」選項  */
/* ------------------------------------------------------------------ */

export function augmentCrisisEventChoices(run, events, gameData) {
  const list = asArray(events);
  const scepterReady = canUseScepterMediation(run, gameData);
  return list.map((ev) => {
    if (!ev || !Array.isArray(ev.choices)) return ev;
    const extraChoices = [];
    const spouseRescue = buildSpouseCrisisRescueOption(run, ev, gameData);
    if (spouseRescue && !ev.choices.some((c) => c && c.isSpouseRescue)) {
      extraChoices.push(spouseRescue);
    }
    const evType = String(ev.type || ev.kind || '').toLowerCase();
    const evText = `${ev.title || ''} ${ev.description || ev.body || ''}`;
    const isMajorCrisis =
      evType === 'death_crisis' ||
      evType === 'npc_crisis' ||
      evType === 'mortality' ||
      evType === 'crisis' ||
      evType === 'geopolitical' ||
      /危機|死劫|股災|風暴|崩盤|醜聞|違約|政治/.test(evText);
    if (scepterReady && isMajorCrisis && !ev.choices.some((c) => c && c.isScepterMediation)) {
      extraChoices.push({
        id: `scepter_mediation_${ev.id || 'crisis'}`,
        label: '👑【波斯黃金權杖・免檢定斡旋（每局1次）】以王者威儀與跨國元首人脈直接平息危機',
        text: '👑【波斯黃金權杖・免檢定斡旋（每局1次）】以王者威儀與跨國元首人脈直接平息危機',
        isScepterMediation: true,
        effects: {
          health: 8,
          mood: 12,
          worldlyScore: 450,
        },
        outcomeText: '波斯萬國黃金權杖的傳奇聲威震懾四方，原本棘手的危機在你一通跨洋斡旋下迎刃而解！（本局權杖斡旋已動用）',
      });
    }
    if (extraChoices.length === 0) return ev;
    return {
      ...ev,
      choices: [...ev.choices, ...extraChoices],
    };
  });
}

/* ------------------------------------------------------------------ */
/* 死亡危機自動存活 & 死劫紀錄                                           */
/* ------------------------------------------------------------------ */

function recordDeathCrisisSurvival(run, meta, gameData, eventObj) {
  if (!isObj(run) || !isObj(meta) || !isObj(eventObj)) return { twinAwarded: false, newLog: null };
  prepareRun(run);
  prepareMeta(meta);

  if (!run.survivedCrisesThisRun.includes(eventObj.id)) run.survivedCrisesThisRun.push(eventObj.id);
  if (!meta.survivedCrises.includes(eventObj.id)) meta.survivedCrises.push(eventObj.id);

  // 記錄本局高好感夥伴為「共歷危機者」（供下周目 38 歲過勞救援）
  for (const [npcId, st] of Object.entries(run.npcState || {})) {
    if (st && st.met && toNum(st.affection) >= 45) {
      if (!meta.crisisCompanionNpcIds.includes(npcId)) meta.crisisCompanionNpcIds.push(npcId);
    }
  }

  // 集齊全部 9 大死劫
  const allCrises = asArray(gameData?.events).filter((e) => e && e.type === 'death_crisis').map((e) => e.id);
  if (allCrises.length > 0 && allCrises.every((id) => meta.survivedCrises.includes(id))) {
    unlockAchievement(run, meta, gameData, 'ach_crisis_master');
  }

  // #07 ARK-OS 日誌依生還節點截獲
  let newLog = null;
  if (meta.survivedCrises.length >= 1) newLog = awardArkLog(run, meta, gameData, 'ark_log_01') || newLog;
  if (meta.survivedCrises.length >= 2) newLog = awardArkLog(run, meta, gameData, 'ark_log_02') || newLog;
  if (eventObj.id === 'death_overwork_collapse') newLog = awardArkLog(run, meta, gameData, 'ark_log_03') || newLog;
  if (meta.survivedCrises.length >= 3) newLog = awardArkLog(run, meta, gameData, 'ark_log_04') || newLog;
  if (meta.survivedCrises.length >= 4) newLog = awardArkLog(run, meta, gameData, 'ark_log_05') || newLog;
  if (meta.arkAnomalyLogs.length >= 5) newLog = awardArkLog(run, meta, gameData, 'ark_log_06') || newLog;
  if (!newLog) newLog = awardNextUncollectedArkLog(run, meta, gameData);

  // #03 雙劫轉機（24 歲 / 38 歲）
  if (eventObj.id === 'death_high_altitude_accident') run.twinCalamityFlags.age24Crisis = true;
  if (eventObj.id === 'death_overwork_collapse') run.twinCalamityFlags.age38Crisis = true;
  const twinAwarded = evaluateTwinCalamityReward(run, meta, gameData);

  return { twinAwarded, newLog };
}

function evaluateTwinCalamityReward(run, meta, gameData) {
  const f = run.twinCalamityFlags;
  if (!isObj(f)) return false;
  let awarded = false;
  if (f.age24History && f.age24Crisis && !f.awarded24) {
    f.awarded24 = true;
    f.insightCards = toNum(f.insightCards) + 1;
    meta.oracleFoilTickets = Math.min(5, toNum(meta.oracleFoilTickets) + 1);
    run.worldlyScore = toNum(run.worldlyScore) + 100;
    run.attributes.willpower = toNum(run.attributes.willpower) + 2;
    pushLog(run, '【雙劫轉機 · 24 歲】同一年撐過雲端浪潮與高空死劫，獲贈「劫後頓悟卡」×1 與先知金箔券 +1！', 'golden');
    unlockAchievement(run, meta, gameData, 'ach_twin_calamity');
    awarded = true;
  }
  if (f.age38History && f.age38Crisis && !f.awarded38) {
    f.awarded38 = true;
    f.insightCards = toNum(f.insightCards) + 1;
    meta.oracleFoilTickets = Math.min(5, toNum(meta.oracleFoilTickets) + 1);
    run.worldlyScore = toNum(run.worldlyScore) + 150;
    run.attributes.intelligence = toNum(run.attributes.intelligence) + 3;
    run.attributes.willpower = toNum(run.attributes.willpower) + 3;
    pushLog(run, '【雙劫轉機 · 38 歲】於 AI 臨界點與過勞死劫雙重考驗中破繭而出，獲贈「劫後頓悟卡」×1 與先知金箔券 +1！', 'golden');
    unlockAchievement(run, meta, gameData, 'ach_twin_calamity');
    awarded = true;
  }
  return awarded;
}

export function checkDeathCrisisAutoSurvival(run, eventObj, meta = null, gameData = null) {
  if (!isObj(run) || !isObj(eventObj)) return { autoSurvived: false };
  const finishAuto = (reason) => {
    markTriggered(run, eventObj.id);
    markTriggered(run, `${eventObj.id}_passed`);
    if (isObj(meta)) {
      recordDeathCrisisSurvival(run, meta, gameData, eventObj);
      saveMeta(meta);
      saveRun(run);
    }
    return { autoSurvived: true, reason };
  };

  const hasPanacea = run.wealth && asArray(run.wealth.worldProjectIds).includes('world_panacea');
  if (hasPanacea && (eventObj.id === 'death_heart' || eventObj.id === 'death_illness' || eventObj.id === 'death_global_pandemic_surge')) {
    return finishAuto('你投資研發的「萬能藥」即時發揮奇效，成功挽回一命！');
  }
  const rtCrisis = ensureSkillMasteryRuntime(run);
  if (toNum(rtCrisis.activeBuffs.socialShieldCharges) > 0) {
    rtCrisis.activeBuffs.socialShieldCharges = Math.max(0, toNum(rtCrisis.activeBuffs.socialShieldCharges) - 1);
    return finishAuto('【頂級私人晚宴 · 貴人擋災】來自跨圈盟友的緊急救援即時到位，助你化險為夷！');
  }
  const operatorPass = (actual, op, value) =>
    op === '>' ? actual > value
      : op === '<' ? actual < value
        : op === '<=' ? actual <= value
          : op === '==' || op === '===' ? actual === value
            : actual >= value;

  for (const cond of asArray(eventObj.survivalConditions)) {
    if (!isObj(cond) || cond.type === 'scratchcard') continue;
    const value = toNum(cond.value);
    const op = cond.operator || '>=';
    let actual = null;
    let label = '';
    if (cond.type === 'attribute') {
      actual = toNum(run.attributes && run.attributes[cond.key]);
      label = `能力「${cond.key}」`;
    } else if (cond.type === 'money') {
      actual = toNum(run.money);
      label = '金錢';
    } else if (cond.type === 'affection') {
      const st = run.npcState && run.npcState[cond.npcId];
      actual = st ? toNum(st.affection) : 0;
      label = '好感度';
    } else {
      continue;
    }
    if (operatorPass(actual, op, value)) {
      return finishAuto(`幸運地自動度過了危機：${label} ${actual} 符合條件（${op} ${value}）。`);
    }
  }
  return { autoSurvived: false };
}

/* ------------------------------------------------------------------ */
/* 事件選項結算                                                        */
/* ------------------------------------------------------------------ */

function applyChoiceEffects(run, meta, gameData, effects, traitEffects, rewardMultiplier = 1, opts = {}) {
  if (!isObj(effects)) return;
  const choiceCaps = getStatCaps(run, gameData, traitEffects);
  const maxHealth = choiceCaps.health;

  const hasMaBankers = asArray(run.wealth?.staffIds).includes('staff_ma_bankers');
  const maBankerMult = hasMaBankers ? 1.35 : 1;
  const isFirstRun = toNum(meta?.runCount, 1) < 2;
  const rebirthWindfallMult = !isFirstRun ? 1.35 : 1;
  const isHistoryEvent = Boolean(opts && opts.isHistoryEvent);

  const isNarrativeChoice = Boolean(run.narrativeMode || run.originConfig?.narrativeMode);
  for (const key of STAT_KEYS) {
    if (effects[key] === undefined || effects[key] === null) continue;
    let delta = toNum(effects[key]);
    if (delta > 0 && key === 'money') {
      delta = Math.round(delta * rewardMultiplier * maBankerMult * rebirthWindfallMult);
      if (isFirstRun) {
        if (isHistoryEvent) delta = Math.min(150000, Math.max(1, Math.round(delta * 0.35)));
        else delta = Math.min(200000, delta);
      }
    } else if (rewardMultiplier > 1 && delta > 0 && key === 'worldlyScore') {
      delta = Math.round(delta * rewardMultiplier);
    } else if (delta > 0 && key === 'mood') {
      delta = scaleMoodGain(run.mood, delta, gameData, { isEvent: true, narrativeMode: isNarrativeChoice });
    }
    run[key] = toNum(run[key]) + delta;
  }
  if (effects.moneyMult !== undefined && effects.moneyMult !== null) {
    const mult = toNum(effects.moneyMult);
    if (mult > 1 && toNum(run.money) > 0) {
      if (isFirstRun) {
        const cappedGain = Math.min(120000, Math.round(toNum(run.money) * Math.min(0.18, mult - 1)));
        run.money = Math.min(9.99e13, toNum(run.money) + cappedGain);
      } else {
        const liquiditySmooth = 1 / (1 + toNum(run.money) / 8e11);
        const effectiveMult = 1 + (mult - 1) * rewardMultiplier * maBankerMult * rebirthWindfallMult * liquiditySmooth;
        run.money = Math.min(9.99e13, Math.round(toNum(run.money) * effectiveMult));
      }
    } else if (mult > 0 && mult < 1 && toNum(run.money) > 0) {
      run.money = Math.max(0, Math.round(toNum(run.money) * mult));
    }
  }
  if (typeof effects.windfallAdvance === 'string' && effects.windfallAdvance) {
    const wt = ensureWindfallTrackState(run);
    if (wt && !wt.completedIds.includes(effects.windfallAdvance)) {
      wt.completedIds.push(effects.windfallAdvance);
      wt.stage = wt.completedIds.length;
      pushLog(run, `【造富佈局推進】已完成關鍵資本節點（目前佈局階段 ${wt.stage}），後續高階時代風口門檻已逐步解鎖！`, 'gold');
    }
  }
  if (isObj(effects.windfallStartPrep) && effects.windfallStartPrep.targetEventId) {
    const wt = ensureWindfallTrackState(run);
    const p = effects.windfallStartPrep;
    if (wt) {
      wt.prep = {
        targetEventId: String(p.targetEventId),
        name: String(p.name || '高階資本籌備'),
        turnsRemaining: Math.max(1, Math.floor(toNum(p.turns, 2))),
        totalTurns: Math.max(1, Math.floor(toNum(p.turns, 2))),
        lockCells: Math.max(1, Math.min(12, Math.floor(toNum(p.lockCells, 6)))),
      };
      pushLog(
        run,
        `【資本籌備啟動】「${wt.prep.name}」開始！未來 ${wt.prep.totalTurns} 回合將鎖定時間背包 ${wt.prep.lockCells} 格投入籌備。`,
        'gold'
      );
    }
  }
  if (toNum(effects.charityCount) > 0) {
    run.charityCount = toNum(run.charityCount) + Math.floor(toNum(effects.charityCount));
  }
  if (toNum(effects.worldlineDrift) > 0) {
    run.worldlineDrift = toNum(run.worldlineDrift) + Math.floor(toNum(effects.worldlineDrift));
  }
  run.money = Math.min(9.99e13, Math.max(0, roundNum(run.money)));
  run.health = Math.min(roundNum(run.health), maxHealth);
  run.energy = clamp(roundNum(run.energy), 0, choiceCaps.energy);
  run.mood = clamp(roundNum(run.mood), 0, choiceCaps.mood);
  run.worldlyScore = roundNum(run.worldlyScore);

  if (isObj(effects.attributes)) {
    for (const rawKey of Object.keys(effects.attributes)) {
      const ak = normalizeAttributeKey(rawKey);
      if (!ak) continue;
      const curAttr = toNum(run.attributes[ak]);
      const adj = scaleAttributeDelta(curAttr, effects.attributes[rawKey]);
      run.attributes[ak] = clamp(Math.round(curAttr + adj), 1, ATTR_SOFT_CAP);
    }
  }
  if (isObj(effects.skills)) {
    for (const key of Object.keys(effects.skills)) {
      applySkillGainWithCurve(run, key, toNum(effects.skills[key]), 1.15, gameData, meta);
    }
  }
  if (effects.affection !== undefined && effects.affection !== null) {
    const entries = isObj(effects.affection)
      ? Object.keys(effects.affection).map((id) => [id, effects.affection[id]])
      : [[effects.npcId, effects.affection]];
    const sysFxChoice = getCombinedSystemTraitBonuses(run, gameData, meta);
    for (const [npcId, raw] of entries) {
      if (!npcId) continue;
      const st = prepareNpcSt(run, npcId);
      const rawNum = toNum(raw);
      const isRomanceTarget =
        st.relationship === 'lover' ||
        run.marriage?.spouseId === npcId ||
        asArray(run.marriage?.secretPartners).some((p) => p && p.npcId === npcId);
      const rawEffDelta = rawNum > 0 && isRomanceTarget
        ? Math.round(rawNum * (toNum(sysFxChoice.romanceAffectionMult) || 1))
        : rawNum;
      const effDelta = scaleAffectionGain(st.affection, rawEffDelta, 0.6);
      let affCap = 100;
      if ((npcId === 'golden_npc_vienna' || npcId === 'npc_vienna') && !st.questCompleted && Number.isFinite(Number(traitEffects?.viennaAffectionCap))) {
        affCap = Math.min(affCap, toNum(traitEffects.viennaAffectionCap));
      }
      st.affection = Math.min(affCap, Math.max(0, st.affection + effDelta));
      if (st.moneyTrapped) st.affection = Math.min(st.affection, MONEY_TRAP_CAP);
      if (isObj(meta)) {
        if (!isObj(meta.npcFamiliarity)) meta.npcFamiliarity = {};
        meta.npcFamiliarity[npcId] = Math.max(
          toNum(meta.npcFamiliarity[npcId]),
          Math.min(100, st.affection)
        );
      }
    }
  }
  const groupAffTargets = [];
  if (isObj(effects.groupAffection) && effects.groupAffection.cohortId) {
    groupAffTargets.push(effects.groupAffection);
  }
  for (const extra of asArray(effects.extraGroupAffection)) {
    if (isObj(extra) && extra.cohortId) groupAffTargets.push(extra);
  }
  if (groupAffTargets.length > 0) {
    const cohortList = asArray(gameData?.npcSocial?.cohorts);
    for (const target of groupAffTargets) {
      const cohort = cohortList.find((c) => c && c.id === target.cohortId);
      if (!cohort) continue;
      const delta = toNum(target.delta);
      if (!delta) continue;
      let boosted = 0;
      for (const npcId of asArray(cohort.memberIds)) {
        const st = prepareNpcSt(run, npcId);
        if (!st.met) continue;
        const scaledGroupDelta = scaleAffectionGain(st.affection, delta, 0.6);
        st.affection = Math.min(100, Math.max(0, st.affection + scaledGroupDelta));
        if (st.moneyTrapped) st.affection = Math.min(st.affection, MONEY_TRAP_CAP);
        if (isObj(meta)) {
          if (!isObj(meta.npcFamiliarity)) meta.npcFamiliarity = {};
          meta.npcFamiliarity[npcId] = Math.max(toNum(meta.npcFamiliarity[npcId]), Math.min(100, st.affection));
        }
        boosted += 1;
      }
      if (boosted > 0) {
        pushLog(run, `【群體羈絆 · ${cohort.shortName}】群組內 ${boosted} 位已識夥伴好感度 ${delta > 0 ? '+' : ''}${delta}！`, 'gold');
      }
    }
  }
  applyTraitProgressEffects(run, meta, effects.traitProgress, gameData);
  const targetStoryNpcId = effects.npcId || opts?.npcId || null;
  if (effects.setFlag && targetStoryNpcId) {
    if (!isObj(run.npcStoryFlags)) run.npcStoryFlags = {};
    if (!Array.isArray(run.npcStoryFlags[targetStoryNpcId])) run.npcStoryFlags[targetStoryNpcId] = [];
    const flagsToAdd = Array.isArray(effects.setFlag) ? effects.setFlag : [effects.setFlag];
    for (const flg of flagsToAdd) {
      if (typeof flg === 'string' && flg && !run.npcStoryFlags[targetStoryNpcId].includes(flg)) {
        run.npcStoryFlags[targetStoryNpcId].push(flg);
      }
    }
  }
  if (isObj(effects.setNpcFate) && (effects.setNpcFate.npcId || targetStoryNpcId)) {
    const fateNpcId = effects.setNpcFate.npcId || targetStoryNpcId;
    if (!isObj(run.npcFates)) run.npcFates = {};
    run.npcFates[fateNpcId] = {
      id: effects.setNpcFate.id || 'fate_custom',
      title: effects.setNpcFate.title || '命運轉折',
      desc: effects.setNpcFate.desc || '',
      age: Math.floor(toNum(run.age, 6)),
    };
    const fateNpcName = findById(gameData?.npcs, fateNpcId)?.name || fateNpcId;
    pushLog(run, `【命運定格 · ${fateNpcName}】${run.npcFates[fateNpcId].title} — ${run.npcFates[fateNpcId].desc}`, 'golden');
  }
  const extraTraits = Array.isArray(effects.addTrait)
    ? effects.addTrait
    : effects.addTrait
      ? [effects.addTrait]
      : [];
  for (const id of extraTraits) addTraitToRun(run, meta, id, gameData);

  if (isObj(effects.parentsUpdate)) {
    const p = ensureParentsState(run);
    const u = effects.parentsUpdate;
    if (u.omenSeen !== undefined) p.omenSeen = Math.max(p.omenSeen, toNum(u.omenSeen));
    if (u.harmonyDelta !== undefined) p.harmony = clampPct(p.harmony + toNum(u.harmonyDelta));
    if (u.harmonySet !== undefined) p.harmony = clampPct(toNum(u.harmonySet));
    if (u.accompanyBonus !== undefined) p.accompanyTurns += toNum(u.accompanyBonus);
    if (u.rootCauseFound === true) p.rootCauseFound = true;
    if (u.repairStage !== undefined) p.repairStage = Math.max(p.repairStage, toNum(u.repairStage));
    if (u.reconciled === true) {
      p.reconciled = true;
      p.divorced = false;
      p.neglectTurns = 0;
      p.neglectWarned = false;
      if (isObj(meta)) meta.parentsReconciledEver = true;
      const hb = getParentsConfig(gameData).harmonyBuff;
      pushLog(run, `【獲得強力 Buff · ${hb.name}】${hb.shortDesc}`, 'gold');
      updateNpcMeetings(run, gameData, meta, { throttle: true, maxPerTurn: 2 });
    }
    if (u.divorced === true) p.divorced = true;
    if (u.fatherAlive === false) {
      p.fatherAlive = false;
      if (u.fatherDeathAge !== undefined) p.fatherDeathAge = toNum(u.fatherDeathAge);
      else if (p.fatherDeathAge === null) p.fatherDeathAge = Math.floor(toNum(run.age));
    }
    if (u.motherAlive === false) {
      p.motherAlive = false;
      if (u.motherDeathAge !== undefined) p.motherDeathAge = toNum(u.motherDeathAge);
      else if (p.motherDeathAge === null) p.motherDeathAge = Math.floor(toNum(run.age));
    }
    if (u.neglectWarned !== undefined) p.neglectWarned = Boolean(u.neglectWarned);
    if (u.diedByNeglect === true) {
      p.diedByNeglect = true;
      p.fatherAlive = false;
      p.motherAlive = false;
      if (p.fatherDeathAge === null) p.fatherDeathAge = Math.floor(toNum(run.age));
      if (p.motherDeathAge === null) p.motherDeathAge = Math.floor(toNum(run.age));
      pushLog(run, '【歲月靜好 · 家庭和諧】Buff 已因長期疏於陪伴而永久失效。', 'death');
    }
    if (u.peacefulDad === true) p.peacefulDad = true;
    if (u.peacefulMom === true) p.peacefulMom = true;
    if (u.harmonyLegacy === true) p.harmonyLegacy = true;
  }
}

function describeEffects(effects, rewardMultiplier = 1) {
  if (!isObj(effects)) return '';
  const labels = { money: '金錢', health: '健康', energy: '精力', mood: '心態', worldlyScore: '世俗分數' };
  const parts = [];
  for (const key of Object.keys(labels)) {
    if (effects[key] === undefined || effects[key] === null) continue;
    let v = toNum(effects[key]);
    if (v === 0) continue;
    if (rewardMultiplier > 1 && v > 0 && (key === 'money' || key === 'worldlyScore')) {
      v = Math.round(v * rewardMultiplier);
    }
    parts.push(`${labels[key]} ${v > 0 ? '+' : ''}${v}`);
  }
  const attrLabels = { body: '體魄', intelligence: '智力', willpower: '意志', charisma: '魅力', luck: '運氣' };
  const skillLabels = { study: '學習', work: '工作', invest: '投資', social: '社交', art: '藝術' };
  if (isObj(effects.attributes)) {
    for (const rawKey of Object.keys(effects.attributes)) {
      const ak = normalizeAttributeKey(rawKey);
      if (!ak) continue;
      const v = toNum(effects.attributes[rawKey]);
      if (v === 0) continue;
      parts.push(`${attrLabels[ak] || ak} ${v > 0 ? '+' : ''}${v}`);
    }
  }
  if (isObj(effects.skills)) {
    for (const rawKey of Object.keys(effects.skills)) {
      const sk = normalizeSkillKey(rawKey);
      if (!sk) continue;
      const v = toNum(effects.skills[rawKey]);
      if (v === 0) continue;
      parts.push(`${skillLabels[sk] || sk} ${v > 0 ? '+' : ''}${v}`);
    }
  }
  if (effects.affection !== undefined) parts.push('好感度有所變化');
  if (isObj(effects.groupAffection)) parts.push(`同群組夥伴好感 ${toNum(effects.groupAffection.delta) > 0 ? '+' : ''}${toNum(effects.groupAffection.delta)}`);
  if (effects.death === true) parts.push('死亡');
  return parts.join('，');
}

export function resolveEventChoice(run, meta, gameData, eventObj, choiceObj, scratchResult = null) {
  if (!isObj(run) || !isObj(eventObj) || !isObj(choiceObj)) {
    return { passed: false, died: false, logText: '事件資料無效。' };
  }
  prepareRun(run);
  prepareMeta(meta);
  const data = isObj(gameData) ? gameData : {};

  let passed = true;
  const difficulty = choiceObj.difficulty !== undefined ? toNum(choiceObj.difficulty) : 12;
  if (choiceObj.isScepterMediation) {
    consumeScepterMediation(run, data);
    pushLog(run, '【波斯萬國黃金權杖】動用本局唯一一次免檢定王者斡旋，危機瞬間化解！', 'gold');
  }
  let greatSuccess = false;
  if (choiceObj.requireCheck) {
    if (!isObj(scratchResult)) {
      passed = false;
    } else if (scratchResult.oracleFoilFlipped === true) {
      passed = true;
    } else if (toNum(scratchResult.roll) === 1) {
      passed = false;
    } else if (toNum(scratchResult.roll) === 20) {
      passed = true;
    } else {
      passed = toNum(scratchResult.total) >= difficulty;
    }
    greatSuccess =
      passed &&
      isObj(scratchResult) &&
      (toNum(scratchResult.roll) === 20 || toNum(scratchResult.total) >= difficulty + 6);
  }

  // 需求六：第 4 周目起偵測先知記憶優勢累積異常度，並在干擾中突破檢定給予回報
  let arkInterferenceTriggered = null;
  if (choiceObj.requireCheck && isObj(scratchResult)) {
    if (scratchResult.wasGlitched && passed) {
      run.arkInterferenceSurvivedCount = toNum(run.arkInterferenceSurvivedCount) + 1;
      pushLog(
        run,
        `【突破 ARK-OS 動態反制】你在刮刮卡雜訊干擾下仍強行通過檢定（累計 ${run.arkInterferenceSurvivedCount} 次）！`,
        'ark'
      );
      if (run.arkInterferenceSurvivedCount % 2 === 0) {
        awardNextUncollectedArkLog(run, meta, data);
      }
    }
    const heatDelta = scratchResult.oracleFoilFlipped
      ? 18
      : scratchResult.usedPriorMemory || toNum(choiceObj._scarStacks) > 0
        ? 12
        : 0;
    if (heatDelta > 0) {
      const heatRes = recordAnomalyHeat(
        run,
        meta,
        heatDelta,
        scratchResult.oracleFoilFlipped ? '先知金箔翻盤' : '前世記憶格優勢',
        data
      );
      if (heatRes.triggered) arkInterferenceTriggered = heatRes.interference;
    }
  }

  // #01 前世刮痕記錄：若檢定失敗，於 Meta 累積前世刮痕（最多 3 層）
  let scarAdded = null;
  if (choiceObj.requireCheck && !passed) {
    scarAdded = recordScratchScar(meta, eventObj.id, choiceObj.id);
    pushLog(
      run,
      `【前世刮痕殘影】此次失利在記憶中刻下金色刮痕（第 ${scarAdded.stacks} 層，下周目此選項檢定 +${scarAdded.bonus}）。`,
      'oracle'
    );
  }

  // 金錢收買陷阱
  if (choiceObj.isMoneyTrapForNpc) {
    const npcId = choiceObj.isMoneyTrapForNpc;
    const st = prepareNpcSt(run, npcId);
    st.moneyTrapped = true;
    st.affection = Math.min(st.affection, MONEY_TRAP_CAP);
    if (isObj(meta)) {
      if (!isObj(meta.npcFamiliarity)) meta.npcFamiliarity = {};
      meta.npcFamiliarity[npcId] = Math.min(toNum(meta.npcFamiliarity[npcId]), MONEY_TRAP_CAP);
    }
  }

  // #03 四軌時代複利計算（在套用效果前決定本選項是否享 1.5x 造浪者加成）
  let rewardMultiplier = 1;
  let eraSurferActivated = null;
  if (eventObj.type === 'history' && eventObj.track) {
    const track = eventObj.track;
    if (run.eraSurferTracks.includes(track) && passed) {
      rewardMultiplier = 1.5;
    }
    if (passed) {
      run.trackStreaks[track] = toNum(run.trackStreaks[track]) + 1;
      if (run.trackStreaks[track] >= 3 && !run.eraSurferTracks.includes(track)) {
        run.eraSurferTracks.push(track);
        rewardMultiplier = 1.5;
        eraSurferActivated = track;
        if (!meta.eraSurferTracks.includes(track)) meta.eraSurferTracks.push(track);
        pushLog(
          run,
          `【時代造浪者啟用】你在「${TRACK_LABELS[track] || track}」軌道連續 3 次踏準浪潮！此軌歷史回報永久 ×1.5！`,
          'golden'
        );
        unlockAchievement(run, meta, data, 'ach_era_surfer');
        const surfHeat = recordAnomalyHeat(run, meta, 15, '時代造浪連續踩點', data);
        if (surfHeat.triggered && !arkInterferenceTriggered) arkInterferenceTriggered = surfHeat.interference;
      }
    } else {
      run.trackStreaks[track] = 0;
    }
  }

  const traitEffects = getTraitEffects(run, data, meta);
  const masteryPerks = getSkillMasteryPerks(run, data);
  const rtChoice = ensureSkillMasteryRuntime(run);
  if (choiceObj.requireCheck && toNum(rtChoice.activeBuffs.artInspirationCharges) > 0) {
    rtChoice.activeBuffs.artInspirationCharges = Math.max(0, toNum(rtChoice.activeBuffs.artInspirationCharges) - 1);
  }
  if (passed && toNum(masteryPerks.worldlyMultBonus) > 0) {
    rewardMultiplier = Math.round(rewardMultiplier * (1 + Math.min(0.6, toNum(masteryPerks.worldlyMultBonus) * 0.5)) * 100) / 100;
  }
  const rawEffects = (passed ? choiceObj.successEffects : choiceObj.failEffects) || {};
  const effects =
    !passed && toNum(rawEffects.money) < 0 && toNum(rtChoice.activeBuffs.investShieldTurns) > 0
      ? { ...rawEffects, money: Math.round(toNum(rawEffects.money) * 0.5) }
      : rawEffects;
  const isHistoryEvent = eventObj.type === 'history';
  applyChoiceEffects(run, meta, data, effects, traitEffects, rewardMultiplier, { isHistoryEvent, npcId: eventObj.npcId || null });
  if (eventObj.npcId && toNum(effects.affection) !== 0) {
    const stInv = prepareNpcSt(run, eventObj.npcId);
    const invAffDelta = scaleAffectionGain(stInv.affection, effects.affection, 0.6);
    stInv.affection = clamp(toNum(stInv.affection) + invAffDelta, 0, 100);
  }
  if (isObj(effects.npcAffectionMap)) {
    for (const [nId, delta] of Object.entries(effects.npcAffectionMap)) {
      const d = toNum(delta);
      if (d === 0) continue;
      const stCross = prepareNpcSt(run, nId);
      if (stCross && !stCross.deceased) {
        const cap = stCross.moneyTrapped ? MONEY_TRAP_CAP : 100;
        const crossDelta = scaleAffectionGain(stCross.affection, d, 0.6);
        stCross.affection = clamp(toNum(stCross.affection) + crossDelta, 0, cap);
      }
    }
  }
  if (Array.isArray(effects.breakupNpcIds)) {
    for (const bId of effects.breakupNpcIds) {
      const stBrk = prepareNpcSt(run, bId);
      if (stBrk && stBrk.relationship === 'lover') stBrk.relationship = 'friend';
    }
  }

  // #02 超時代遺物干預 & 悖論警告
  let paradoxWarning = null;
  if (choiceObj._isSecretRelicChoice || toNum(choiceObj.worldlineDrift) > 0) {
    run.worldlineDrift = toNum(run.worldlineDrift) + Math.max(1, toNum(choiceObj.worldlineDrift));
    awardArkLog(run, meta, data, 'ark_log_01');
    pushLog(run, `【超時代遺物共鳴】世界線偏移度提升至 ${run.worldlineDrift} / 3。`, 'ark');
    const warnDef = data.arkOsData?.paradoxWarning;
    const threshold = toNum(warnDef?.threshold) || 3;
    if (run.worldlineDrift >= threshold && !run.paradoxWarningTriggered) {
      run.paradoxWarningTriggered = true;
      meta.paradoxWarningsCount = toNum(meta.paradoxWarningsCount) + 1;
      if (warnDef?.awardLogId) awardArkLog(run, meta, data, warnDef.awardLogId);
      if (warnDef?.rewardTrait) addTraitToRun(run, meta, warnDef.rewardTrait, data);
      unlockAchievement(run, meta, data, 'ach_paradox_breaker');
      pushLog(run, '【ARK-OS 系統警告】觀測對象記憶溢出！世界線偏移度突破臨界值！', 'ark');
      paradoxWarning = warnDef || {
        cg: 'evt_world_mother_ai_glitch.png',
        code: 'ERR_0x00_MEMORY_OVERFLOW // ARK-OS',
        title: '【ARK-OS 系統警告】觀測對象記憶溢出',
        lines: ['警告：本輪沙盒偵測到 3 次超時代技術干預，世界線偏移度突破臨界值。'],
      };
    }
  }

  // #07 74 歲核對 ARK-OS 原始校驗碼真相分支
  let truthBranchPayload = null;
  if (choiceObj._isArkTruthBranch) {
    run.arkTruthVerified = true;
    meta.zeroWorldlineUnlocked = true;
    truthBranchPayload = data.arkOsData?.truthBranchAge74 || null;
    pushLog(run, '【ARK-OS 原始校驗碼通過】零號世界線星門權限已對觀測者解鎖！', 'ark');
  }

  // 解鎖對應歷史浪潮的超時代遺物
  let unlockedRelic = null;
  if (eventObj.type === 'history' && passed) {
    unlockedRelic = unlockEraRelicForEvent(run, meta, data, eventObj.id);
    if (eventObj.id === 'history_cloud_work_shift') run.twinCalamityFlags.age24History = true;
    if (eventObj.id === 'history_ai_singularity_wave') run.twinCalamityFlags.age38History = true;
    evaluateTwinCalamityReward(run, meta, data);
  }

  let died = false;
  let generatedLetter = null;
  const isNarrativeDeathShield = Boolean(run.narrativeMode || run.originConfig?.narrativeMode);
  if (effects.death === true && isNarrativeDeathShield) {
    run.health = Math.max(25, Math.min(toNum(run.health), 35));
    run.energy = Math.min(toNum(run.energy), 15);
    if (isObj(run.backpack)) {
      run.backpack.pendingPenaltyLocks = toNum(run.backpack.pendingPenaltyLocks) + 4;
    }
    pushLog(
      run,
      `【漫遊敘事庇護 · 奇蹟生還】雖遭遇「${effects.deathReason || eventObj.title || '致命危機'}」，你在漫遊模式庇護下重傷撿回一命（健康調整為 ${run.health}、下回合鎖定 4 格休養）。`,
      'warning'
    );
  } else if (effects.death === true) {
    run.alive = false;
    run.deathReason = effects.deathReason || '突發危機未能生還。';
    died = true;
  } else if (run.health <= 0) {
    run.health = 0;
    run.alive = false;
    run.deathReason = '身心無法承受事件的衝擊，生命走到了盡頭。';
    died = true;
  }

  if (died) {
    generatedLetter = generateUnsentLetterOnDeath(run, meta, data, eventObj.type === 'death_crisis' ? eventObj : null);
  }

  // 事件標記
  if (eventObj.type === 'exam') {
    if (isObj(scratchResult)) {
      run.bestExamScore = Math.max(toNum(run.bestExamScore), toNum(scratchResult.total));
      if (passed) run.examPassedCount = toNum(run.examPassedCount) + 1;
    }
    if (!Array.isArray(eventObj.triggerAges)) {
      markTriggered(run, eventObj.id);
    } else {
      const due = asArray(eventObj.triggerAges)
        .map(toNum)
        .filter((age) => run.age >= age && !run.triggeredEvents.includes(`${eventObj.id}_${age}`));
      const matched = eventObj._matchedAge !== undefined && eventObj._matchedAge !== null
        ? toNum(eventObj._matchedAge)
        : due.length > 0 ? Math.max(...due) : toNum(run.age);
      markTriggered(run, `${eventObj.id}_${matched}`);
    }
  } else if (eventObj.type === 'random') {
    markTriggered(run, `${eventObj.id}_t${toNum(run.turn)}`);
  } else if (eventObj.type === 'parents' && eventObj.phase === 'neglect_warning') {
    // 疏離警訊允許於多年後再次疏離時重複提醒，不永久鎖死在 triggeredEvents
  } else {
    markTriggered(run, eventObj.id);
  }

  let crisisMeta = null;
  if (eventObj.type === 'death_crisis' && passed && !died) {
    markTriggered(run, `${eventObj.id}_passed`);
    crisisMeta = recordDeathCrisisSurvival(run, meta, data, eventObj);
  }

  let npcCrisisOutcome = null;
  if (eventObj.type === 'npc_crisis') {
    npcCrisisOutcome = resolveNpcCrisisOutcome(run, meta, data, eventObj, choiceObj, passed);
  }

  const detail = describeEffects(effects, rewardMultiplier);
  let greatSuccessNote = '';
  if (greatSuccess) {
    const bonusMood = 4;
    const bonusWorldly = 20;
    const bonusMoney = toNum(run.age, 6) >= 35 ? 3000 : toNum(run.age, 6) >= 18 ? 1500 : 0;
    const caps = getStatCaps(run, data);
    run.mood = clamp(toNum(run.mood) + bonusMood, 0, caps.mood);
    run.worldlyScore = Math.round(toNum(run.worldlyScore) + bonusWorldly);
    if (bonusMoney > 0) run.money = Math.min(9.99e13, toNum(run.money) + bonusMoney);
    greatSuccessNote = ` ✨【完美大成功】心態 +${bonusMood}、世俗分 +${bonusWorldly}${bonusMoney > 0 ? `、額外獎勵 $${bonusMoney.toLocaleString('en-US')}` : ''}`;
  }
  const parts = [`【${eventObj.title || eventObj.id}】選擇「${choiceObj.text || choiceObj.id}」：`];
  if (choiceObj.requireCheck) {
    const roll = isObj(scratchResult) ? toNum(scratchResult.total) : '—';
    const foilTag = scratchResult?.oracleFoilFlipped ? '（先知金箔翻盤）' : '';
    const critFailTag = !passed && toNum(scratchResult?.roll) === 1 ? '【刮出 1 必敗】' : '';
    parts.push(`${passed ? (greatSuccess ? '完美大成功' : '成功') : '失敗'}${foilTag}${critFailTag}（判定 ${roll} vs 難度 ${difficulty}）`);
  } else {
    parts.push('已執行');
  }
  if (rewardMultiplier > 1) parts.push('【時代造浪者 ×1.5】');
  const outcomeNarrative = String((passed ? choiceObj.successText : choiceObj.failText) || '').trim();
  if (outcomeNarrative) parts.push(` ${outcomeNarrative}`);
  if (detail) parts.push(`（${detail}）`);
  if (greatSuccessNote) parts.push(greatSuccessNote);
  const logText = parts.join('');
  pushLog(run, logText, died ? 'death' : eventObj.type || 'event');
  if (died) pushLog(run, `死亡：${run.deathReason}`, 'death');

  return {
    passed,
    greatSuccess,
    died: !run.alive,
    logText,
    scarAdded,
    eraSurferActivated,
    unlockedRelic,
    paradoxWarning,
    truthBranchPayload,
    generatedLetter,
    crisisMeta,
    npcCrisisOutcome,
    arkInterferenceTriggered,
  };
}

/* ------------------------------------------------------------------ */
/* 需求六：第 4 周目起 ARK-OS 動態異常度追蹤與刮刮卡反制                  */
/* ------------------------------------------------------------------ */

export function recordAnomalyHeat(run, meta, delta, reason = '', gameData = null) {
  if (!isObj(run) || !isObj(meta)) return { heat: 0, triggered: false, interference: null };
  prepareRun(run);
  prepareMeta(meta);
  const runCount = toNum(meta.runCount);
  const add = Math.max(0, toNum(delta));
  if (runCount < 4 || add <= 0) {
    return { heat: toNum(run.anomalyHeat), triggered: false, interference: null };
  }
  run.anomalyHeat = clamp(toNum(run.anomalyHeat) + add, 0, 100);

  // 熱度過高加速世界線漂移
  if (run.anomalyHeat >= 60 && !run.paradoxWarningTriggered) {
    run.worldlineDrift = toNum(run.worldlineDrift) + 1;
    pushLog(run, `【ARK-OS 異常度飆升】偵測到高頻先知行為（${reason || '跨周目記憶干預'}），異常度 ${run.anomalyHeat}/100，世界線漂移 +1。`, 'ark');
  }

  // 第 4 周目起異常度達 40 觸發刮刮卡未刮區域局部重排反制
  if (run.anomalyHeat >= 40) {
    const cardId = run.activeCardId || 'card_1';
    const interference = triggerArkCardInterference(cardId, run, meta, { maxCells: 4 });
    run.anomalyHeat = Math.max(0, run.anomalyHeat - 30);
    if (interference.triggered) {
      pushLog(
        run,
        `【ARK-OS 動態反制】${interference.notice}（累計反制 ${run.arkInterferenceCount} 次；成功頂住干擾過關可加速破譯異常日誌並於結算 +15% 輪迴點！）`,
        'ark'
      );
      return { heat: run.anomalyHeat, triggered: true, interference };
    }
  }
  return { heat: run.anomalyHeat, triggered: false, interference: null };
}

/* ------------------------------------------------------------------ */
/* 回合推進                                                            */
/* ------------------------------------------------------------------ */

function nextRunPreview(run, meta, gameData) {
  const unlocked = new Set(asArray(meta && meta.unlockedTraits));
  for (const id of asArray(run.traits)) unlocked.add(id);
  const cardIds = Object.keys(isObj(meta && meta.cardMemory) ? meta.cardMemory : {});
  return {
    runCount: toNum(meta && meta.runCount) + 1,
    inheritedTraits: asArray(meta && meta.unlockedTraits).length,
    unlockedTraits: [...unlocked],
    rememberedCards: cardIds,
    metNpcs: Object.keys(isObj(meta && meta.npcFamiliarity) ? meta.npcFamiliarity : {}),
    knownHistoryEvents: asArray(meta && meta.knownHistoryEvents),
  };
}

export function advanceToNextTurn(run, meta, gameData) {
  if (!isObj(run)) return { ended: true, ending: null };
  prepareRun(run);
  prepareMeta(meta);
  const data = isObj(gameData) ? gameData : {};

  if (!run.alive || toNum(run.health) <= 0) {
    run.alive = false;
    const ending = computeEnding(run, meta, data);
    saveRun(run);
    saveMeta(meta);
    return { ended: true, ending };
  }

  const ageStepNow = getStageInfo(run.age).ageStep || 1;
  run.age = roundNum((toNum(run.age) + ageStepNow) * 100) / 100;
  run.turn = toNum(run.turn) + 1;
  run.stage = getStageInfo(run.age).stage;

  // 需求六：每回合 ARK-OS 異常熱度自然冷卻 -4
  if (toNum(run.anomalyHeat) > 0) {
    run.anomalyHeat = Math.max(0, toNum(run.anomalyHeat) - 4);
  }

  // 需求二：18–30 歲分齡功能解鎖非侵入式引導通知（只在首次跨越門檻時推入 recentUnlocks）
  run.recentUnlocks = [];
  const pushFeatureUnlock = (key, title, hint) => {
    if (!run.unlockedFeatureNotified.includes(key)) {
      run.unlockedFeatureNotified.push(key);
      run.recentUnlocks.push({ id: key, title, hint });
      pushLog(run, `【人生新階段解鎖 · ${title}】${hint}`, 'gold');
    }
  };
  if (run.age >= 18) {
    pushFeatureUnlock('market_pets_18', '成年市場與毛孩', '18 歲起開放「金融市場」與「領養毛孩」，可透過資產與日常陪伴拓展節奏。');
  }
  if (run.age >= 20) {
    pushFeatureUnlock('venture_20', '個人創業', '20 歲起可在「投資與企業」面板註冊個人公司，打造跨年代資產引擎。');
  }
  if (run.age >= 22) {
    pushFeatureUnlock('career_22', '職涯賽道', '22 歲步入社會，可於活動列表與技能進階中選定核心職涯方向。');
  }
  const expUnlockNow = isExpeditionUnlocked(run, data);
  if (expUnlockNow.unlocked) {
    pushFeatureUnlock(
      'expedition_30',
      '秘境探險遠征',
      expUnlockNow.unlockedByWealth && !expUnlockNow.unlockedByAge
        ? '身家突破 $500 萬，提前解鎖「秘境遠征」！可組隊深入全球秘境發掘傳世遺物。'
        : '30 歲起解鎖「秘境遠征」！可組隊深入五大傳奇秘境發掘傳世遺物。'
    );
  }

  // 推進造富風口背包資本籌備倒數
  const wtAdv = ensureWindfallTrackState(run);
  if (wtAdv && wtAdv.prep && toNum(wtAdv.prep.turnsRemaining) > 0) {
    wtAdv.prep.turnsRemaining = Math.max(0, toNum(wtAdv.prep.turnsRemaining) - 1);
    if (wtAdv.prep.turnsRemaining <= 0) {
      const finishedTarget = wtAdv.prep.targetEventId;
      const finishedName = wtAdv.prep.name;
      if (finishedTarget && !wtAdv.prepCompletedIds.includes(finishedTarget)) {
        wtAdv.prepCompletedIds.push(finishedTarget);
      }
      wtAdv.prep = null;
      pushLog(run, `【資本籌備完成】「${finishedName}」圓滿收官！背包鎖格已解除，對應高階風口已就緒！`, 'gold');
    }
  }

  // 毛孩隨年齡自然成長並檢查 RNG 壽終正寢（無 debuff 且永久贈與相關屬性）
  advancePetsLifespan(run, data);

  // Phase 2：刷新限時 NPC 主動邀約／低潮事件方塊（到期自動失效、符合條件自動派發）
  refreshNpcInvites(run, data);

  // Batch C：結婚週年與子女年齡成長／5 大里程碑推進
  const famAdv = advanceFamilyTurn(run, meta, data, ageStepNow);
  const familyEvents = [
    ...asArray(run._pendingFamilyEvents),
    ...asArray(famAdv?.triggeredEvents),
  ];
  run._pendingFamilyEvents = [];

  // Batch D：時代金融市場指數推進、個人企業估值／分紅結算、金色 NPC CG 與編年史取樣
  const marketReport = advanceMarketAndCompanyTurn(run, meta, data, run._lastTurnEvaluation || null);
  run._lastTurnEvaluation = null;
  syncGoldenNpcCgUnlocks(run, meta, data);
  recordChronicleSnapshot(run, data);

  // Batch E：9 項動態覺醒特質掃描、房間成就陳列架同步、四季訪客生成與地緣衝突危機
  const awakenedRes = evaluateAwakenedTraits(run, meta, data);
  syncUnlockedRoomDecor(run, meta, data);
  const crisisRes = evaluateGeopoliticalCrisis(run, meta, data);
  generateTurnVisitors(run, data);

  // 高齡達成時若已有 5 段 ARK 日誌則自動補完第 6 段
  if (run.age >= 66 && meta.arkAnomalyLogs.length >= 5 && !meta.arkAnomalyLogs.includes('ark_log_06')) {
    awardArkLog(run, meta, data, 'ark_log_06');
  }

  // #06 檢查記憶聖殿未竟之約是否成功活過前世死亡年齡
  const fulfilledLetters = checkUnsentLetterFulfillments(run, meta, data);

  // Batch G：【崑崙長生玉髓・延年益壽】裝備時自然壽命終局由 80 歲延至 96 歲
  const maxLifespanAge = getEffectiveMaxAge(run, data);
  if (run.age >= maxLifespanAge) {
    run.age = maxLifespanAge;
    const ending = computeEnding(run, meta, data);
    saveRun(run);
    saveMeta(meta);
    return { ended: true, ending, fulfilledLetters };
  }

  // Batch G：【逆時回響】回合伊始保存輕量時間快照（僅於持有瑪雅石碑或剩餘回溯充能時啟用）
  captureRewindSnapshot(run);
  syncRelicExtraCaps(run, data);
  const relicAdvFx = getEquippedRelicEffects(run, data);

  const vitalsCfg = getVitalsConfig(data);
  const restore =
    run.stage === 'student'
      ? toNum(vitalsCfg.turnEnergyRestore.student) || 30
      : run.stage === 'prime'
        ? toNum(vitalsCfg.turnEnergyRestore.prime) || 22
        : run.stage === 'midlife'
          ? toNum(vitalsCfg.turnEnergyRestore.midlife) || 20
          : toNum(vitalsCfg.turnEnergyRestore.elder) || 18;
  const traitMods = getAwakenedTraitModifiers(run, data);
  const decorBonus = getRoomDecorBonuses(run, data);
  const advCaps = getStatCaps(run, data, getTraitEffects(run, data));
  run.energy = clamp(
    toNum(run.energy) +
      restore +
      toNum(traitMods.turnEnergyBonus) +
      toNum(decorBonus.energy) +
      toNum(relicAdvFx.turnEnergyRegen),
    0,
    advCaps.energy
  );
  if (toNum(relicAdvFx.turnHealthRegen) > 0) {
    run.health = clamp(toNum(run.health) + toNum(relicAdvFx.turnHealthRegen), 0, advCaps.health);
  }
  const passiveMoodGain = toNum(traitMods.turnMoodBonus) + toNum(decorBonus.mood);
  if (passiveMoodGain > 0) {
    const isNarrativeAdv = Boolean(run.narrativeMode || run.originConfig?.narrativeMode);
    const effPassiveMood = scaleMoodGain(run.mood, passiveMoodGain, data, { isEvent: false, narrativeMode: isNarrativeAdv });
    run.mood = clamp(toNum(run.mood) + effPassiveMood, 0, advCaps.mood);
  }

  if (!isObj(run.backpack)) {
    run.backpack = { cols: 5, rows: 5, gridSize: '5x5', placedBlocks: [], lockedCells: [], pendingPenaltyLocks: 0, nextPlacedOrder: 1 };
  }
  const bp = run.backpack;
  const prevCols = toNum(bp.cols) || 5;
  const prevRows = toNum(bp.rows) || 5;
  const prevTotal = prevCols * prevRows;
  const hasButler = !!(run.wealth && asArray(run.wealth.staffIds).includes('staff_butler'));
  const target = getBackpackDimsForAge(run.age, run.attributes.body, hasButler);
  bp.cols = target.cols;
  bp.rows = target.rows;
  bp.gridSize = `${bp.rows}x${bp.cols}`;
  if (bp.cols * bp.rows > prevTotal) {
    pushLog(run, `隨著成長，時間背包擴容至 ${bp.cols} × ${bp.rows}（${bp.cols * bp.rows} 格）！`, 'system');
  }

  bp.placedBlocks = [];
  bp.nextPlacedOrder = 1;
  generateTurnLockedCells(run);
  populateMandatoryBlocks(run, asArray(data.activities), data);

  // 需求五：60 歲後中央病變灰格生成與擴散上限強制住院
  if (toNum(run.age) >= 60) {
    const lesionRes = generateTurnLesions(run, data);
    if (lesionRes.spawned) {
      pushLog(
        run,
        `【突發病變】身體出現警訊，時間背包中央出現 1 格病變灰格（${lesionRes.cellKey}）。可點擊灰格安排公營醫療、頂級私家治療或親友貼身護理。`,
        'danger'
      );
    }
    const hosRes = checkLesionHospitalization(run, data);
    if (hosRes.triggered) {
      pushLog(
        run,
        `【強制住院】病變已達 6 格上限，緊急住院穩住病情：扣除 $${Math.round(hosRes.fee).toLocaleString('en-US')}，清除 ${hosRes.cleared.length} 格病變並將健康拉回 38。`,
        'danger'
      );
    }
  }

  // Batch G：若遠征進行中，於新回合開局產生 1 場高風險遠征險情抉擇
  if (run.expedition && run.expedition.active) {
    generateTurnExpeditionPeril(run, data);
  }
  updateNpcMeetings(run, data, meta);

  // Batch A：衰減回合持續型主動技增益
  const rtAdv = ensureSkillMasteryRuntime(run);
  if (toNum(rtAdv.activeBuffs.studyInsightTurns) > 0) rtAdv.activeBuffs.studyInsightTurns -= 1;
  if (toNum(rtAdv.activeBuffs.investShieldTurns) > 0) rtAdv.activeBuffs.investShieldTurns -= 1;
  if (toNum(rtAdv.activeBuffs.socialPatronTurns) > 0) rtAdv.activeBuffs.socialPatronTurns -= 1;

  const oracleHints = getOracleHints(run, meta, data);
  pushLog(run, `時間推進至 ${run.age} 歲（${getStageInfo(run.age).label}），第 ${run.turn} 回合開始。`, 'system');
  for (const hint of oracleHints) pushLog(run, hint, 'oracle');

  const needCareerChoice =
    toNum(run.age) >= 22 && !run.careerChosen && asArray(data.wealth && data.wealth.careers).length > 0;

  saveRun(run);
  saveMeta(meta);
  return {
    ended: false,
    oracleHints,
    needCareerChoice,
    fulfilledLetters,
    familyEvents,
    marketReport,
    newDejaVus: asArray(run._latestDejaVus),
    newlyMetNpcs: asArray(run._latestMetNpcs),
  };
}

/* ------------------------------------------------------------------ */
/* #08 觀測者記憶室星圖彙整 & 《星光之外：零號世界線》真結局               */
/* ------------------------------------------------------------------ */

export function getObserverMemorySummary(run, meta, gameData) {
  prepareRun(run);
  prepareMeta(meta);
  const events = asArray(gameData?.events);
  const npcs = asArray(gameData?.npcs);
  const arkData = gameData?.arkOsData || {};

  const allCrises = events.filter((e) => e && e.type === 'death_crisis');
  const allHistories = events.filter((e) => e && e.type === 'history');
  const allLogs = asArray(arkData.anomalyLogs);
  const allAchievements = asArray(arkData.achievements);

  const survivedSet = new Set(meta.survivedCrises);
  const historySet = new Set(meta.knownHistoryEvents);
  const logSet = new Set(meta.arkAnomalyLogs);
  const achSet = new Set(meta.achievements);
  const metSet = new Set([
    ...asArray(meta.metNpcsEver),
    ...Object.keys(meta.npcFamiliarity || {}).filter((id) => toNum(meta.npcFamiliarity[id]) > 0),
    ...Object.keys(run?.npcState || {}).filter((id) => run.npcState[id]?.met),
  ]);
  const bondedNpcs = npcs.filter((n) => toNum(meta.npcFamiliarity?.[n.id]) >= 40 || toNum(run?.npcState?.[n.id]?.affection) >= 40);

  const req = arkData?.trueEndingZeroWorldline?.requirements || {
    minRunCount: 2,
    minSurvivedCrises: 4,
    minWorldlineRewrites: 1,
    minArkLogs: 6,
  };
  const minRunCount = Math.max(1, toNum(req.minRunCount, 2));
  const worldlineRewrites = Math.max(
    asArray(meta.rewrittenWorldProjects).length,
    asArray(run?.wealth?.worldProjectIds).length
  );
  const runCountOk = toNum(meta.runCount, 1) >= minRunCount;
  const canEnterZeroWorldline =
    runCountOk &&
    ((survivedSet.size >= toNum(req.minSurvivedCrises) &&
      worldlineRewrites >= toNum(req.minWorldlineRewrites) &&
      logSet.size >= toNum(req.minArkLogs)) ||
      (meta.zeroWorldlineUnlocked === true && logSet.size >= toNum(req.minArkLogs)));

  return {
    runCount: toNum(meta.runCount) || 1,
    crises: {
      total: allCrises.length,
      survivedCount: allCrises.filter((c) => survivedSet.has(c.id)).length,
      items: allCrises.map((c) => ({
        id: c.id,
        age: c.triggerAge,
        title: c.title,
        survived: survivedSet.has(c.id),
      })),
    },
    histories: {
      total: allHistories.length,
      knownCount: allHistories.filter((h) => historySet.has(h.id)).length,
      byTrack: ['compute', 'finance', 'biotech', 'culture'].map((t) => {
        const list = allHistories.filter((h) => h.track === t);
        return {
          track: t,
          label: TRACK_LABELS[t],
          total: list.length,
          known: list.filter((h) => historySet.has(h.id)).length,
          surferUnlocked: asArray(meta.eraSurferTracks).includes(t) || asArray(run?.eraSurferTracks).includes(t),
          streak: toNum(run?.trackStreaks?.[t]),
        };
      }),
    },
    npcs: {
      total: npcs.length,
      metCount: metSet.size,
      bondedCount: bondedNpcs.length,
      dejaVuCount: asArray(meta.dejaVuTriggeredNpcs).length,
    },
    arkLogs: {
      total: allLogs.length,
      collectedCount: allLogs.filter((l) => logSet.has(l.id)).length,
      items: allLogs.map((l) => ({ ...l, collected: logSet.has(l.id) })),
    },
    achievements: {
      total: allAchievements.length,
      unlockedCount: allAchievements.filter((a) => achSet.has(a.id)).length,
      items: allAchievements.map((a) => ({ ...a, unlocked: achSet.has(a.id) })),
    },
    unsentLetters: asArray(meta.unsentLetters),
    scarCount: Object.keys(meta.scratchScars || {}).length,
    oracleFoilTickets: toNum(meta.oracleFoilTickets),
    worldlineRewrites,
    achievedEndingsCount: asArray(meta.achievedEndings).length,
    familyArchive: ensureFamilyArchive(meta),
    karmaPoints: toNum(meta.karmaPoints),
    endingGallery: getEndingGallerySummary(meta, gameData),
    npcCrises: getNpcCrisesObserverSummary(run, meta),
    zeroWorldline: {
      canEnter: canEnterZeroWorldline,
      verifiedAt74: Boolean(meta.zeroWorldlineUnlocked),
      requirements: req,
      data: arkData?.trueEndingZeroWorldline || null,
    },
  };
}

export function triggerZeroWorldlineEnding(run, meta, gameData, branchId) {
  prepareRun(run);
  prepareMeta(meta);
  const te = gameData?.arkOsData?.trueEndingZeroWorldline;
  const branch = asArray(te?.branches).find((b) => b && b.id === branchId) || asArray(te?.branches)[0];
  if (!branch) return { ok: false, reason: '找不到零號世界線終局分支資料' };

  run.endingId = branch.endingId || 'ending_zero_worldline';
  run.endingTitle = branch.title || te.title;
  run.endingDesc = branch.desc || te.introText;
  if (!meta.achievedEndings.includes(run.endingId)) meta.achievedEndings.push(run.endingId);
  if (!meta.achievedEndings.includes('ending_zero_worldline')) meta.achievedEndings.push('ending_zero_worldline');
  const zeroCg = branch.cg || te.cg || './assets/game/cg/endings/cg_end_ark_awakening.png';
  unlockCgInMeta(meta, zeroCg);
  const legacyRes = settleRunLegacyAndKarma(run, meta, gameData, {
    endingId: run.endingId,
    endingTitle: run.endingTitle,
    endingDesc: run.endingDesc,
    cg: zeroCg,
  }, { upgradeZeroWorldline: true });
  unlockAchievement(run, meta, gameData, 'ach_zero_worldline');
  pushLog(run, `【終極真結局 · ${run.endingTitle}】${run.endingDesc}`, 'golden');
  saveRun(run);
  saveMeta(meta);

  return {
    ok: true,
    ending: {
      endingId: run.endingId,
      endingTitle: run.endingTitle,
      endingDesc: run.endingDesc,
      id: run.endingId,
      title: run.endingTitle,
      desc: run.endingDesc,
      cg: zeroCg,
      isZeroWorldline: true,
      age: roundNum(run.age),
      worldlyScore: toNum(run.worldlyScore),
      netWorth: computeNetWorth(run, gameData),
      karmaEarned: legacyRes.karmaEarned,
      karmaBreakdown: legacyRes.breakdown,
      newlyUnlockedCgs: legacyRes.newlyUnlockedCgs,
      completedChallengesNow: legacyRes.completedChallengesNow,
      spouseLetter: pickEndingSpouseLetter(run, gameData),
      nextRunPreview: nextRunPreview(run, meta, gameData),
    },
  };
}

/* ------------------------------------------------------------------ */
/* 結局                                                                */
/* ------------------------------------------------------------------ */

function pickEndingSpouseLetter(run, gameData) {
  if (!isObj(run) || !isObj(gameData)) return null;
  const letters = gameData?.marriedLifeStories?.goldenYearsLetters;
  if (!isObj(letters)) return null;
  const spouseId = run.marriage?.stage === 'married' ? run.marriage.spouseId : null;
  if (spouseId && letters[spouseId] && !run.npcState?.[spouseId]?.deceased) {
    return letters[spouseId];
  }
  const goldenLovers = asArray(gameData.npcs)
    .filter((n) => n && n.is_golden && letters[n.id])
    .filter((n) => {
      const st = run.npcState?.[n.id];
      return st && st.met && !st.deceased && st.relationship === 'lover';
    })
    .sort((a, b) => toNum(run.npcState[b.id]?.affection) - toNum(run.npcState[a.id]?.affection));
  return goldenLovers.length > 0 ? letters[goldenLovers[0].id] : null;
}

const ENDINGS = {
  ending_early_death: {
    endingId: 'ending_early_death',
    endingTitle: '中途殞落',
    endingDesc: '生命在途中戛然而止。也許下一次重生，你會更懂得在追逐與休息之間取得平衡。',
  },
  ending_true_ark_navigator: {
    endingId: 'ending_true_ark_navigator',
    endingTitle: '真結局：方舟領航員',
    endingDesc:
      '地球早已毀滅。你所經歷的一切，是「方舟號」太空船「母親 AI」主導的人類領航員資格測試。' +
      '你沒有被世俗分數誘惑，而是選擇了真實的人類羈絆——所有「金色 NPC」的心結，都在有限的時間內被你解開。' +
      '《軌跡》與《留白》的全體基因庫真實人類，選擇你成為方舟領航員，航向人類的下一個黎明。',
  },
  ending_worldly_trap: {
    endingId: 'ending_worldly_trap',
    endingTitle: '世俗巔峰：方舟的誘惑陷阱',
    endingDesc:
      '你攀上了世俗的巔峰，卻始終沒有真正聆聽那些金色羈絆的心結。' +
      '高分本身就是母親 AI 設下的誘惑陷阱——它判定你只是模擬中追求成就的程式。' +
      '模擬空間再一次被重置，你又一次回到了 6 歲的那個早晨。',
  },
  ending_ordinary: {
    endingId: 'ending_ordinary',
    endingTitle: '平淡謝幕',
    endingDesc:
      '你平穩地走完了一生，有得有失，最終安靜地謝幕。' +
      '但這個世界似乎還藏著更深的羈絆：嘗試更深入地陪伴金色 NPC、解開他們的心結，' +
      '或在刮刮卡簿與觀測者記憶室中翻找前世的記憶吧。',
  },
};

export function computeEnding(run, meta, gameData) {
  if (!isObj(run)) return null;
  prepareRun(run);
  if (isObj(meta)) prepareMeta(meta);
  const data = isObj(gameData) ? gameData : {};
  const goldenNpcs = asArray(data.npcs).filter((n) => isObj(n) && n.is_golden === true);
  const allGoldenDone =
    goldenNpcs.length > 0 &&
    goldenNpcs.every((n) => run.npcState && run.npcState[n.id] && run.npcState[n.id].questCompleted === true);

  // Batch A：任何達 Lv.100 技能在結算時補刻跨周目「前世宗師印記」
  const gmSkillsThisRun = CORE_SKILLS.filter((sk) => toNum(run.skills?.[sk]) >= 100);
  if (isObj(meta) && gmSkillsThisRun.length > 0) {
    if (!Array.isArray(meta.grandmasterSeals)) meta.grandmasterSeals = [];
    for (const sk of gmSkillsThisRun) {
      if (!meta.grandmasterSeals.includes(sk)) meta.grandmasterSeals.push(sk);
    }
  }
  const gmEndingsMap = data.skillMastery?.grandmasterEndings || {};
  const matchedGmSkill = gmSkillsThisRun.find((sk) => isObj(gmEndingsMap[sk]));

  let ending;
  const chosenId = selectEndingIdBatchD(run, meta, data, { allGoldenDone, matchedGmSkill });
  const catEntry = resolveEndingCatalogEntry(chosenId, data);
  if (chosenId === 'ending_overwork_hospital') {
    ending = {
      endingId: 'ending_overwork_hospital',
      endingTitle: catEntry?.title || ENDINGS.ending_early_death.endingTitle,
      endingDesc: run.deathReason || catEntry?.desc || ENDINGS.ending_early_death.endingDesc,
      cg: catEntry?.cg || './assets/game/cg/endings/cg_end_overwork_hospital.png',
    };
  } else if (chosenId === 'ending_true_ark_navigator') {
    ending = {
      ...ENDINGS.ending_true_ark_navigator,
      cg: catEntry?.cg || './assets/game/cg/endings/cg_end_true_ark_navigator.png',
    };
  } else if (matchedGmSkill && chosenId === `ending_gm_${matchedGmSkill}` && isObj(gmEndingsMap[matchedGmSkill])) {
    ending = {
      ...gmEndingsMap[matchedGmSkill],
      grandmasterSkill: matchedGmSkill,
      cg: catEntry?.cg || './assets/game/cg/endings/cg_end_scholar_legacy.png',
    };
  } else if (chosenId === 'ending_family_harmony' && isObj(data.parentsArc?.ending)) {
    ending = {
      ...data.parentsArc.ending,
      cg: catEntry?.cg || './assets/game/cg/endings/cg_end_family_hearth.png',
    };
  } else if (catEntry) {
    ending = {
      endingId: catEntry.id,
      endingTitle: catEntry.title,
      endingDesc: catEntry.desc,
      cg: catEntry.cg,
    };
  } else if (toNum(run.worldlyScore) >= 800) {
    ending = { ...ENDINGS.ending_worldly_trap, cg: './assets/game/cg/endings/cg_end_worldly_emperor.png' };
  } else {
    ending = { ...ENDINGS.ending_ordinary, cg: './assets/game/cg/endings/cg_end_quiet_sunset_bench.png' };
  }

  // 若玩家在達成主／專精結局時也守護了家庭和諧，附上溫馨註記並補收錄該結局紀錄
  const harmonyResonanceEndings = new Set([
    'ending_true_ark_navigator',
    'ending_worldly_emperor',
    'ending_earth_saved',
    'ending_philanthropist_dawn',
    'ending_time_loop_cards',
  ]);
  if (
    run.alive &&
    (harmonyResonanceEndings.has(ending.endingId) || String(ending.endingId || '').startsWith('ending_gm_')) &&
    run.parents &&
    run.parents.reconciled &&
    !run.parents.diedByNeglect &&
    (run.parents.harmonyLegacy || run.parents.peacefulMom)
  ) {
    ending.endingDesc += '（家庭和諧共鳴：這一世你也守住了萬家燈火，雙親安享高壽含笑而終。）';
    if (isObj(meta)) {
      if (!Array.isArray(meta.achievedEndings)) meta.achievedEndings = [];
      if (!meta.achievedEndings.includes('ending_family_harmony')) meta.achievedEndings.push('ending_family_harmony');
    }
  }

  // #05 家族辦公室伴侶合夥席位雙人結局加成文案
  const seats = run.wealth?.partnerSeats || {};
  const partnerNames = PARTNER_SEAT_IDS
    .map((s) => seats[s])
    .filter(Boolean)
    .map((id) => findById(data.npcs, id)?.name)
    .filter(Boolean);
  if (run.alive && partnerNames.length > 0) {
    ending.endingDesc += `（家族合夥人同行加成：你與 ${partnerNames.join('、')} 並肩共治家族辦公室，在歲月深處寫下了雙人同行的傳奇篇章。）`;
  }

  // Batch C：終局家族與子孫傳記段落
  const famEndingNote = buildFamilyEndingNote(run, data);
  if (famEndingNote) {
    ending.endingDesc += famEndingNote;
  }

  // 金色 NPC 命運去向定格總結
  const fateEntries = isObj(run.npcFates) ? Object.entries(run.npcFates).filter(([, f]) => isObj(f) && f.title) : [];
  if (fateEntries.length > 0) {
    const fateLines = fateEntries.map(([nid, f]) => {
      const nm = findById(data.npcs, nid)?.name || nid;
      return `${nm}【${f.title}】`;
    });
    ending.endingDesc += `（同行者命運去向：${fateLines.join('、')}。）`;
  }

  run.endingId = ending.endingId;
  run.endingTitle = ending.endingTitle;
  run.endingDesc = ending.endingDesc;

  // Batch D：34 張 CG 圖鑑解鎖、輪迴記憶點結算與編年史典藏館寫入
  const legacyRes = isObj(meta)
    ? settleRunLegacyAndKarma(run, meta, data, ending)
    : { karmaEarned: 0, breakdown: [], newlyUnlockedCgs: [], completedChallengesNow: [], cg: ending.cg };

  if (isObj(meta)) {
    if (!Array.isArray(meta.achievedEndings)) meta.achievedEndings = [];
    if (!meta.achievedEndings.includes(ending.endingId)) meta.achievedEndings.push(ending.endingId);
    if (!Array.isArray(meta.knownHistoryEvents)) meta.knownHistoryEvents = [];
    if (!isObj(meta.cardMemory)) meta.cardMemory = {};
    unlockAchievement(run, meta, data, 'ach_first_rebirth');
    // 結算時記錄高好感夥伴進 crisisCompanionNpcIds
    for (const [npcId, st] of Object.entries(run.npcState || {})) {
      if (st && st.met && toNum(st.affection) >= 50 && !meta.crisisCompanionNpcIds.includes(npcId)) {
        meta.crisisCompanionNpcIds.push(npcId);
      }
    }
  }
  pushLog(run, `【${ending.endingTitle}】${ending.endingDesc}`, 'ending');

  const observerSummary = isObj(meta) ? getObserverMemorySummary(run, meta, data) : null;

  return {
    ...ending,
    id: ending.endingId,
    title: ending.endingTitle,
    desc: ending.endingDesc,
    cg: legacyRes.cg || ending.cg,
    netWorth: computeNetWorth(run, data),
    karmaEarned: legacyRes.karmaEarned,
    karmaBreakdown: legacyRes.breakdown,
    newlyUnlockedCgs: legacyRes.newlyUnlockedCgs,
    completedChallengesNow: legacyRes.completedChallengesNow,
    allGoldenDone,
    age: roundNum(run.age),
    worldlyScore: toNum(run.worldlyScore),
    generatedLetter: run._generatedUnsentLetter || null,
    completedLegacyBlueprints: asArray(run.legacyBlueprints?.completed),
    spouseLetter: pickEndingSpouseLetter(run, data),
    canEnterZeroWorldline: Boolean(observerSummary?.zeroWorldline?.canEnter),
    nextRunPreview: nextRunPreview(run, meta, data),
  };
}

/* ------------------------------------------------------------------ */
/* 方案 4：智慧巡航 — 白色日常小事件自動安全選擇判定                       */
/* ------------------------------------------------------------------ */

export function isAutoSafeMinorEvent(eventObj) {
  if (!isObj(eventObj)) return false;
  const evType = String(eventObj.type || eventObj.kind || '').toLowerCase();
  if (evType !== 'random') return false;
  if (
    eventObj.isDeathCrisis ||
    eventObj.isNpcCrisis ||
    eventObj.isGeopolitical ||
    eventObj.isBillionaireShuraba ||
    eventObj.isChildMilestone ||
    eventObj.isMajor ||
    eventObj.npcId ||
    eventObj.forcedChoice
  ) {
    return false;
  }
  const choices = asArray(eventObj.choices);
  if (choices.length === 0) return false;
  for (const ch of choices) {
    if (!ch) continue;
    if (ch.effects?.death || ch.passEffects?.death || ch.failEffects?.death || ch.death === true) {
      return false;
    }
  }
  return choices.some((ch) => ch && ch.requireCheck !== true && !ch.isScepterMediation && !ch.isSpouseRescue);
}

export function pickSafeMinorEventChoice(run, eventObj) {
  if (!isAutoSafeMinorEvent(eventObj)) return null;
  const money = toNum(run?.money, 0);
  const candidates = asArray(eventObj.choices).filter((ch) => {
    if (!ch || ch.requireCheck === true || ch.isScepterMediation || ch.isSpouseRescue) return false;
    const costMoney = toNum(ch.cost?.money, 0);
    if (costMoney > 0 && (costMoney > money || costMoney > Math.max(5000, money * 0.2))) return false;
    if (ch.effects?.addDebt || ch.effects?.death) return false;
    return true;
  });
  if (candidates.length === 0) return null;

  let best = candidates[0];
  let bestScore = -Infinity;
  for (const ch of candidates) {
    const eff = isObj(ch.effects) ? ch.effects : {};
    const cost = isObj(ch.cost) ? ch.cost : {};
    let score = 0;
    const hDelta = toNum(eff.health, 0) - toNum(cost.health, 0);
    const eDelta = toNum(eff.energy, 0) - toNum(cost.energy, 0);
    const mDelta = toNum(eff.mood, 0) - toNum(cost.mood, 0);
    const moneyDelta = toNum(eff.money, 0) - toNum(cost.money, 0);
    score += hDelta >= 0 ? hDelta * 2.5 : hDelta * 6;
    score += eDelta >= 0 ? eDelta * 1.5 : eDelta * 4;
    score += mDelta >= 0 ? mDelta * 1.5 : mDelta * 4;
    if (moneyDelta < 0) score -= Math.min(20, Math.abs(moneyDelta) / 500);
    else if (moneyDelta > 0) score += Math.min(12, moneyDelta / 500);
    if (toNum(eff.worldlyScore, 0) > 0) score += 2;
    if (isObj(eff.skills) && Object.values(eff.skills).some((v) => toNum(v) > 0)) score += 2;
    if (isObj(eff.attributes) && Object.values(eff.attributes).some((v) => toNum(v) > 0)) score += 2;
    if (score > bestScore) {
      bestScore = score;
      best = ch;
    }
  }
  return best;
}
