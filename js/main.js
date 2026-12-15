/**
 * main.js — 入口、JSON 載入器、狀態初始化、UI 動作橋樑
 *
 * ES6 module，零外部依賴（ui_room.js 由平行開發，採用動態載入以避免循環依賴）。
 */

import {
  loadMeta,
  saveMeta,
  loadRun,
  saveRun,
  createInitialRun,
  resetRunForNextLife,
  hardResetAll,
  buildRunSummary,
  listSaveSlotsMeta,
  saveRunToSlot,
  loadRunFromSlot,
  renameSaveSlot,
  deleteSaveSlot,
  exportFullBackupBundle,
  importFullBackupBundle,
} from './state.js';
import {
  getCardView,
  getCardStats,
  scratchCell,
  discardCurrentCard,
  calculateCheckResult,
  getScratchScarInfo,
  canUseOracleFoil,
} from './scratchcard.js';
import {
  rotateShape,
  canPlaceBlock,
  generateTurnLockedCells,
  populateMandatoryBlocks,
  outsourceMandatoryBlock,
  evaluateBackpack,
  applyLastTurnLayout,
  isActivityAvailableForRun,
  getBasePorts,
  getRotatedPorts,
  getActivityMaxCompanions,
  getPortTypesCatalog,
  previewBlockConnections,
  getNpcAttachmentInfo,
  getDynamicNpcBlockDef,
  getChildCompanionBlockDefs,
  getLesionSummary,
  prepareLesionTreatment,
  resolveLesionTreatment,
  setLesionCoexist,
  getEffectiveMandatoryDef,
  getBlockCellCount,
  getListModeCapacity,
  addBlockListMode,
  setNpcPairedActivity,
  convertScheduleMode,
} from './backpack.js';
import {
  getBackpackDimsForAge,
  getActivityUnlockStatus,
  unlockActivity as engineUnlockActivity,
  updateNpcMeetings,
  resolveNpcMeetChoice as engineResolveNpcMeetChoice,
  collectNpcDeadlineWarnings,
  getNpcInviteBlockDefs,
  refreshNpcInvites,
  prepareTurnResolution,
  applyTurnPerformanceRoll,
  checkDeathCrisisAutoSurvival,
  resolveEventChoice,
  advanceToNextTurn,
  getEventEffectiveContext,
  toggleEquipEraRelic,
  consumeOracleFoilTicket,
  consumeInsightCard,
  getObserverMemorySummary,
  triggerZeroWorldlineEnding,
  getParentsSummary,
  getNpcSocialSummary,
  getPetSummary,
  adoptPet,
  interactWithPet,
  getSkillMasterySummary,
  getSkillMasteryPerks,
  activateSkillUltimate,
  hireSkillTutor,
  dismissSkillTutor,
  getNpcRomanceStatus,
  getSpouseActiveBuff,
  getOtherLovers,
  isSecretPartnerUnlocked,
  confessToNpc as engineConfessToNpc,
  proposeEngagement as engineProposeEngagement,
  resolveShowdownBeforeWedding as engineResolveShowdown,
  holdWedding as engineHoldWedding,
  divorceSpouse as engineDivorceSpouse,
  assignSecretPartner as engineAssignSecretPartner,
  allocateEstateToPartner as engineAllocateEstateToPartner,
  removeSecretPartner as engineRemoveSecretPartner,
  calculateSecretPartnerExposureRisk,
  resolveBillionaireShurabaChoice as engineResolveBillionaireShuraba,
  canPlanChild as engineCanPlanChild,
  planChild as enginePlanChild,
  toggleChildNanny as engineToggleChildNanny,
  applyChildMilestoneChoice as engineApplyChildMilestoneChoice,
  getFamilySummary as engineGetFamilySummary,
  toggleEquipTrait as engineToggleEquipTrait,
  getTraitSystemSummary as engineGetTraitSystemSummary,
  isAutoSafeMinorEvent,
  pickSafeMinorEventChoice,
} from './engine.js';
import {
  selectCareer,
  hireStaff,
  buyLuxury,
  buyAllAffordableLuxuries,
  inviteCelebrity,
  fundWorldProject,
  toggleBorrowNpcTrait,
  getPartnerSeatSummary,
  assignPartnerSeat,
  getWealthTierInfo,
  formatMoneyShort,
  getWeddingTierPricing,
  getAssignableEstatesForPartners,
  getHighWealthGovernanceProfile,
  getWealthGovernanceBlockDef,
} from './wealth.js';
import { isNpcDeceased, getNpcCrisisStatusForUi } from './npc_crises.js';
import {
  getMarketAndCompanySummary,
  getCompanyBackpackBlockDef,
  buyIndex as ventureBuyIndex,
  sellIndex as ventureSellIndex,
  openShortPosition as ventureOpenShort,
  closeShortPosition as ventureCloseShort,
  foundCompany as ventureFoundCompany,
  toggleDelegateCeo as ventureToggleDelegateCeo,
  triggerCompanyIpo as ventureTriggerIpo,
  sellCompany as ventureSellCompany,
  assignCompanySuccessor as ventureAssignSuccessor,
  companySecondaryOffering as ventureSecondaryOffering,
  companyShareBuyback as ventureShareBuyback,
  companySellStake as ventureSellStake,
  computeNetWorth,
} from './venture.js';
import {
  extractCgKey,
  unlockCgInMeta,
  getEndingGallerySummary,
  getOriginAndChallengeSummary,
  unlockOriginWithKarma,
  buildChronicleSvg,
  hasActiveChallenge,
  getLegacyBlueprintsSummary,
  startLegacyBlueprint,
  getLegacyBlueprintBlockDefs,
} from './legacy.js';
import {
  evaluateAwakenedTraits,
  getAwakenedTraitsSummary,
  evaluateGeopoliticalCrisis,
  resolveGeopoliticalCrisisChoice,
} from './perks_and_crisis.js';
import {
  getRoomLifeSummary,
  toggleRoomDecorSlot,
  generateTurnVisitors,
  interactWithVisitor,
  syncUnlockedRoomDecor,
} from './room_life.js';
import {
  saveBackpackPreset as bpSavePreset,
  applyBackpackPreset as bpApplyPreset,
  clearBackpackPreset as bpClearPreset,
  applyRecommendedPresetTemplate as bpApplyTemplate,
  autoArrangeBackpack as bpAutoArrange,
  isChildhoodSimplePorts,
} from './backpack.js';
import { getStatCaps, getVitalsSummary } from './vitals.js';
import {
  getExpeditionSummary,
  startExpedition as expStart,
  resolveExpeditionPerilChoice as expResolvePeril,
  decideDiscoveredRelic as expDecideRelic,
  toggleEquipRelic as expToggleRelic,
  auctionOwnedRelic as expAuctionRelic,
  triggerTimeRewind as expTriggerRewind,
  getEffectiveMaxAge,
} from './expedition.js';
import {
  listInstalledMods,
  saveModPackage as modsSavePackage,
  deleteModPackage as modsDeletePackage,
  setModEnabled as modsSetEnabled,
  reorderInstalledMod as modsReorder,
  parseAndValidateModJson,
  exportModToJsonString,
  createOfficialDemoMod,
  snapshotBaseGameData,
  applyActiveModsToGameData,
  sanitizeRunAgainstActiveGameData,
} from './mods.js';

/* ------------------------------------------------------------------ */
/* 常數                                                                */
/* ------------------------------------------------------------------ */

const DATA_FILES = {
  activities: './data/activities.json',
  npcs: './data/npcs.json',
  events: './data/events.json',
  traits: './data/traits.json',
  wealth: './data/wealth.json',
  dialogues: './data/dialogues.json',
  assetsManifest: './data/assets_manifest.json',
  dejavuAndLetters: './data/dejavu_and_letters.json',
  arkOsData: './data/ark_os_true_ending.json',
  parentsArc: './data/parents_arc.json',
  npcSocial: './data/npc_social.json',
  pets: './data/pets.json',
  skillMastery: './data/skill_mastery.json',
  backpackPorts: './data/backpack_ports.json',
  familyAndMarriage: './data/family_and_marriage.json',
  venturesAndMarkets: './data/ventures_and_markets.json',
  legacyAndEndings: './data/legacy_and_endings.json',
  livingRoomAndPerks: './data/living_room_and_perks.json',
  vitalsBalance: './data/vitals_balance.json',
  expeditions: './data/expeditions.json',
  npcMeetings: './data/npc_meetings.json',
  npcInvites: './data/npc_invites.json',
  crossNpcEvents: './data/cross_npc_events.json',
  marriedLifeStories: './data/married_life_stories.json',
};
const OVERRIDE_FILE = './mods/override.json';
const UI_ROOM_FILE = './ui_room.js';

const NAME_LABELS = {
  study: '學習', work: '職場', invest: '投資', social: '社交', art: '藝術',
  studyClass: '學業',
  body: '體', intelligence: '智', willpower: '意', charisma: '魅', luck: '運',
};
const CHECK_TARGET_LABELS = {
  health: '健康', money: '金錢', affection: '好感度', worldlyScore: '世俗分數',
  energy: '精力', mood: '心態',
  intelligence: '智力', charisma: '魅力', willpower: '意志', body: '體魄', luck: '運氣',
  study: '學習', work: '工作', invest: '投資', social: '社交', art: '藝術',
};

const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
const toNum = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const asArray = (v) => (Array.isArray(v) ? v : []);

/* ------------------------------------------------------------------ */
/* 小工具                                                              */
/* ------------------------------------------------------------------ */

const notifyListeners = (listeners, detail) => {
  for (const fn of listeners.slice()) {
    try {
      fn(detail);
    } catch (err) {
      console.error('[main] 狀態監聽器發生錯誤：', err);
    }
  }
};

async function importOptional(url) {
  return import(url);
}

/* ------------------------------------------------------------------ */
/* 資料載入                                                            */
/* ------------------------------------------------------------------ */

async function fetchJson(url) {
  const res = await fetch(url, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`HTTP ${res.status} ${res.statusText || ''}`.trim());
  return res.json();
}

function validateList(name, list) {
  if (!Array.isArray(list)) {
    console.warn(`[main] ${name} 資料格式錯誤（需要陣列），已改用空陣列。`);
    return [];
  }
  return list.filter((item) => isObj(item) || typeof item === 'string');
}

function mergeById(baseList, overrideList) {
  const base = Array.isArray(baseList) ? baseList.slice() : [];
  if (!Array.isArray(overrideList)) return base;
  for (const item of overrideList) {
    if (!item) continue;
    const id = isObj(item) ? item.id : undefined;
    if (id === undefined || id === null) {
      base.push(item);
      continue;
    }
    const index = base.findIndex((entry) => (isObj(entry) ? entry.id : undefined) === id);
    if (index >= 0) {
      base[index] = isObj(base[index]) && isObj(item) ? { ...base[index], ...item } : item;
    } else {
      base.push(item);
    }
  }
  return base;
}

function applyOverride(gameData, override) {
  if (!isObj(override)) return gameData;
  for (const key of ['activities', 'npcs', 'events', 'traits']) {
    if (Array.isArray(override[key])) {
      gameData[key] = mergeById(gameData[key], override[key]);
    }
  }
  for (const key of Object.keys(override)) {
    if (key === 'activities' || key === 'npcs' || key === 'events' || key === 'traits') continue;
    gameData[key] = override[key];
  }
  return gameData;
}

export async function loadGameData() {
  const loadOne = (key) =>
    fetchJson(DATA_FILES[key]).catch((err) => {
      console.warn(`[main] 無法載入 ${DATA_FILES[key]}：${err && err.message ? err.message : err}`);
      return [];
    });
  const loadObj = (key, fallback) =>
    fetchJson(DATA_FILES[key]).catch((err) => {
      console.warn(`[main] 無法載入 ${DATA_FILES[key]}：`, err);
      return fallback;
    });

  const [
    activities,
    npcs,
    events,
    traits,
    wealth,
    dialogues,
    assetsManifest,
    dejavuAndLetters,
    arkOsData,
    parentsArc,
    npcSocial,
    pets,
    skillMastery,
    backpackPorts,
    familyAndMarriage,
    venturesAndMarkets,
    legacyAndEndings,
    livingRoomAndPerks,
    vitalsBalance,
    expeditions,
    npcMeetings,
    npcInvites,
    crossNpcEvents,
    marriedLifeStories,
  ] = await Promise.all([
    loadOne('activities'),
    loadOne('npcs'),
    loadOne('events'),
    loadOne('traits'),
    loadObj('wealth', { careers: [], staff: [], luxuries: [], celebrities: [], worldProjects: [] }),
    loadOne('dialogues'),
    loadObj('assetsManifest', {}),
    loadObj('dejavuAndLetters', { officeSeats: {}, npcs: {} }),
    loadObj('arkOsData', { anomalyLogs: [], eraRelics: [], achievements: [] }),
    loadObj('parentsArc', { config: {}, stages: [], events: [], buff: {}, ending: {} }),
    loadObj('npcSocial', { cohorts: [], relationships: [], groupEvents: [] }),
    loadObj('pets', { config: {}, breeds: [] }),
    loadObj('skillMastery', { tiers: [], experts: [], npcSkillMentors: {} }),
    loadObj('backpackPorts', { portTypes: {}, activities: {}, npcs: {} }),
    loadObj('familyAndMarriage', {}),
    loadObj('venturesAndMarkets', { indices: [], companyConfig: {} }),
    loadObj('legacyAndEndings', { endingsCatalog: [], goldenNpcCgGallery: [], origins: [], challenges: [] }),
    loadObj('livingRoomAndPerks', { awakenedTraits: [], seasons: [], roomDecorCatalog: [], tutorialSteps: [], geopoliticalCrisis: null }),
    loadObj('vitalsBalance', {}),
    loadObj('expeditions', { config: {}, teamTiers: [], routes: [], relics: [], antiques: [], perils: [] }),
    loadObj('npcMeetings', {}),
    loadOne('npcInvites'),
    loadObj('crossNpcEvents', { groupBanterEvents: [], shurabaTemplates: [], iconicTrianglePairs: [] }),
    loadObj('marriedLifeStories', { dailyEvents: [], goldenYearsLetters: {} }),
  ]);

  const gameData = {
    activities: validateList('activities', activities),
    npcs: validateList('npcs', npcs),
    events: validateList('events', events),
    traits: validateList('traits', traits),
    wealth: isObj(wealth) ? wealth : { careers: [], staff: [], luxuries: [], celebrities: [], worldProjects: [] },
    dialogues: validateList('dialogues', dialogues),
    assetsManifest: isObj(assetsManifest) ? assetsManifest : {},
    dejavuAndLetters: isObj(dejavuAndLetters) ? dejavuAndLetters : { officeSeats: {}, npcs: {} },
    arkOsData: isObj(arkOsData) ? arkOsData : { anomalyLogs: [], eraRelics: [], achievements: [] },
    parentsArc: isObj(parentsArc) ? parentsArc : { config: {}, stages: [], events: [], buff: {}, ending: {} },
    npcSocial: isObj(npcSocial) ? npcSocial : { cohorts: [], relationships: [], groupEvents: [] },
    pets: isObj(pets) ? pets : { config: {}, breeds: [] },
    skillMastery: isObj(skillMastery) ? skillMastery : { tiers: [], experts: [], npcSkillMentors: {} },
    backpackPorts: isObj(backpackPorts) ? backpackPorts : { portTypes: {}, activities: {}, npcs: {} },
    familyAndMarriage: isObj(familyAndMarriage) ? familyAndMarriage : {},
    venturesAndMarkets: isObj(venturesAndMarkets) ? venturesAndMarkets : { indices: [], companyConfig: {} },
    legacyAndEndings: isObj(legacyAndEndings) ? legacyAndEndings : { endingsCatalog: [], goldenNpcCgGallery: [], origins: [], challenges: [] },
    livingRoomAndPerks: isObj(livingRoomAndPerks)
      ? livingRoomAndPerks
      : { awakenedTraits: [], seasons: [], roomDecorCatalog: [], tutorialSteps: [], geopoliticalCrisis: null },
    vitalsBalance: isObj(vitalsBalance) ? vitalsBalance : {},
    expeditions: isObj(expeditions)
      ? expeditions
      : { config: {}, teamTiers: [], routes: [], relics: [], antiques: [], perils: [] },
    npcMeetings: isObj(npcMeetings) ? npcMeetings : {},
    npcInvites: validateList('npcInvites', npcInvites),
    crossNpcEvents: isObj(crossNpcEvents)
      ? crossNpcEvents
      : { groupBanterEvents: [], shurabaTemplates: [], iconicTrianglePairs: [] },
    marriedLifeStories: isObj(marriedLifeStories)
      ? marriedLifeStories
      : { dailyEvents: [], goldenYearsLetters: {} },
  };

  try {
    const res = await fetch(OVERRIDE_FILE, { cache: 'no-cache' });
    if (res.ok) {
      const override = await res.json();
      applyOverride(gameData, override);
      console.info('[main] 已套用 mods/override.json 覆蓋設定。');
    }
  } catch (err) {
    // 無 override 檔案：靜默忽略
  }

  return gameData;
}

/* ------------------------------------------------------------------ */
/* 狀態初始化                                                          */
/* ------------------------------------------------------------------ */

function findActivity(gameData, id) {
  return asArray(gameData && gameData.activities).find((a) => a && a.id === id) || null;
}

function findNpc(gameData, id) {
  return asArray(gameData && gameData.npcs).find((n) => n && n.id === id) || null;
}

function resolveShape(def, rotation) {
  const times = def && def.rotatable === false ? 0 : rotation;
  return rotateShape((def && def.shape) || [[1]], times);
}

function ensureBackpackShape(run) {
  const hasButler = !!(run.wealth && Array.isArray(run.wealth.staffIds) && run.wealth.staffIds.includes('staff_butler'));
  const dims = getBackpackDimsForAge(run.age, run.attributes && run.attributes.body, hasButler);
  if (!isObj(run.backpack)) {
    run.backpack = {
      cols: dims.cols,
      rows: dims.rows,
      gridSize: `${dims.rows}x${dims.cols}`,
      lockedCells: [],
      pendingPenaltyLocks: 0,
      outsourcedMandatoryIds: [],
      placedBlocks: [],
      nextPlacedOrder: 1,
      lastTurnLayout: [],
    };
  }
  const bp = run.backpack;
  if (!Array.isArray(bp.placedBlocks)) bp.placedBlocks = [];
  if (!Array.isArray(bp.lockedCells)) bp.lockedCells = [];
  if (!Array.isArray(bp.outsourcedMandatoryIds)) bp.outsourcedMandatoryIds = [];
  if (!Array.isArray(bp.lastTurnLayout)) bp.lastTurnLayout = [];
  let maxOrd = toNum(bp.nextPlacedOrder);
  bp.placedBlocks.forEach((b, idx) => {
    if (!isObj(b)) return;
    if (!Number.isFinite(Number(b.placedOrder))) {
      b.placedOrder = b.isMandatory ? 0 : idx + 1;
    }
    if (Number(b.placedOrder) > maxOrd) maxOrd = Number(b.placedOrder);
  });
  bp.nextPlacedOrder = Math.max(1, maxOrd + 1);
  if (bp.placedBlocks.length === 0) {
    bp.cols = dims.cols;
    bp.rows = dims.rows;
  } else {
    bp.cols = Math.max(dims.cols, toNum(bp.cols) || dims.cols);
    bp.rows = Math.max(dims.rows, toNum(bp.rows) || dims.rows);
  }
  bp.gridSize = `${bp.rows}x${bp.cols}`;
}

function bootstrapRun(run, gameData, meta) {
  ensureBackpackShape(run);
  updateNpcMeetings(run, gameData, meta);
  generateTurnLockedCells(run);
  populateMandatoryBlocks(run, asArray(gameData.activities), gameData);
  return run;
}

function ensureLoadedRun(run, gameData, meta) {
  ensureBackpackShape(run);
  updateNpcMeetings(run, gameData, meta);
  if (asArray(run.backpack.lockedCells).length === 0 && toNum(run.age) >= 35) {
    generateTurnLockedCells(run);
  }
  populateMandatoryBlocks(run, asArray(gameData.activities), gameData);
  return run;
}

function createInstanceId(run, prefix) {
  if (!isObj(run.__seq)) run.__seq = {};
  const next = toNum(run.__seq[prefix]) + 1;
  run.__seq[prefix] = next;
  return `${prefix}_${run.turn}_${next}`;
}

/* ------------------------------------------------------------------ */
/* 動作（actions）                                                     */
/* ------------------------------------------------------------------ */

function buildActions(ctx) {
  const { gameData } = ctx;
  const state = () => ({ meta: ctx.meta, run: ctx.run });
  const notify = () => notifyListeners(ctx.listeners, state());
  const persist = (keys = ['run']) => {
    if (keys.includes('meta')) saveMeta(ctx.meta);
    if (keys.includes('run')) saveRun(ctx.run);
    notify();
  };
  const cardData = (cardId) => ({
    cardId,
    activeCardId: ctx.run.activeCardId,
    cells: getCardView(cardId, ctx.meta, ctx.run),
    stats: getCardStats(cardId, ctx.run),
    arkGlitchNotice: ctx.run.arkGlitchNotice || null,
    anomalyHeat: toNum(ctx.run.anomalyHeat),
    arkInterferenceCount: toNum(ctx.run.arkInterferenceCount),
  });

  const actions = {
    /* ---------------- 時間背包 ---------------- */
    placeBlock({ activityId, npcId, childId, isNpcBlock, isChildBlock, r, c, rotation } = {}) {
      const run = ctx.run;
      if (!run.alive) return { ok: false, reason: '本局人生已結束。', overdraftCells: [] };
      ensureBackpackShape(run);
      const bp = run.backpack;

      const childMode = isChildBlock === true || (!activityId && !!childId);
      const npcMode = childMode || isNpcBlock === true || (!activityId && !!npcId);
      const companyMode = activityId === 'company_block_hq';
      const wealthGovMode = activityId === 'wealth_gov_block';
      const legacyBpMode = typeof activityId === 'string' && activityId.startsWith('legacy_bp_');
      const inviteMode = typeof activityId === 'string' && activityId.startsWith('npc_inv_');
      let def = null;
      if (childMode) {
        const childDefs = getChildCompanionBlockDefs(run, gameData);
        def = childDefs.find((d) => d.childId === childId || d.id === npcId) || null;
        if (!def) return { ok: false, reason: '此子女目前不在 0–12 歲親子陪伴期，無法放入背包。', overdraftCells: [] };
        if (bp.placedBlocks.some((b) => b && (b.childId === def.childId || b.npcId === def.id))) {
          return { ok: false, reason: '此子女本回合已安排於時間背包中。', overdraftCells: [] };
        }
      } else if (inviteMode) {
        const invDefs = getNpcInviteBlockDefs(run, gameData);
        def = invDefs.find((d) => d.id === activityId) || null;
        if (!def) return { ok: false, reason: '此限時邀約已過期或已完成。', overdraftCells: [] };
        if (!def.companionPlaced) {
          return { ok: false, reason: `請先將「${def.npcName}」的陪伴方塊放入時間背包，才會解鎖此限時事件方塊！`, overdraftCells: [] };
        }
        if (bp.placedBlocks.some((b) => b && b.isNpcInviteBlock && b.inviteId === def.inviteId)) {
          return { ok: false, reason: '本回合已排入此限時事件方塊，結算時將自動觸發專屬劇情。', overdraftCells: [] };
        }
      } else if (companyMode) {
        def = getCompanyBackpackBlockDef(run, gameData);
        if (!def) return { ok: false, reason: '目前沒有需要排入時間背包的個人企業方塊。', overdraftCells: [] };
        if (bp.placedBlocks.some((b) => b && (b.isCompanyBlock || b.activityId === 'company_block_hq'))) {
          return { ok: false, reason: '本回合已安排「經營企業」方塊，無需重複放入。', overdraftCells: [] };
        }
      } else if (wealthGovMode) {
        def = getWealthGovernanceBlockDef(run, gameData);
        if (!def) return { ok: false, reason: '資產達 $1 億以上才會解鎖高資產「財富治理方塊」。', overdraftCells: [] };
        if (bp.placedBlocks.some((b) => b && (b.isWealthGovBlock || b.activityId === 'wealth_gov_block'))) {
          return { ok: false, reason: '本回合已安排「財富治理」方塊，無需重複放入。', overdraftCells: [] };
        }
      } else if (legacyBpMode) {
        const bpDefs = getLegacyBlueprintBlockDefs(run);
        def = bpDefs.find((d) => d.id === activityId) || null;
        if (!def) return { ok: false, reason: '此傳世藍圖尚未立項或已完工，無法放入時間背包。', overdraftCells: [] };
        if (bp.placedBlocks.some((b) => b && b.activityId === activityId)) {
          return { ok: false, reason: '本回合已排入此傳世藍圖工程方塊，無需重複放入。', overdraftCells: [] };
        }
      } else if (npcMode) {
        const npc = findNpc(gameData, npcId);
        if (!npc) return { ok: false, reason: '找不到該人物資料。', overdraftCells: [] };
        if (isNpcDeceased(run, npcId)) return { ok: false, reason: `${npc.name} 已於本局遇劫離世，無法再邀請同行。`, overdraftCells: [] };
        const st = run.npcState && run.npcState[npcId];
        if (!st || !st.met) return { ok: false, reason: '尚未認識這位人物。', overdraftCells: [] };
        if (npc.deadlineAge !== undefined && toNum(run.age) > toNum(npc.deadlineAge)) {
          return { ok: false, reason: `已錯過與 ${npc.name} 的緣分期限。`, overdraftCells: [] };
        }
        def = getDynamicNpcBlockDef(npc, run, gameData);
      } else {
        def = findActivity(gameData, activityId);
        if (!def) return { ok: false, reason: '找不到該活動資料。', overdraftCells: [] };
        if (!isActivityAvailableForRun(def, run)) {
          return { ok: false, reason: '此活動不符合目前年齡或人生階段。', overdraftCells: [] };
        }
        const unlockStatus = getActivityUnlockStatus(run, def, gameData, ctx.meta);
        if (!unlockStatus.unlocked) {
          return { ok: false, reason: `尚未解鎖「${def.name}」：${unlockStatus.unmetReasons.join('、')}`, overdraftCells: [] };
        }
        if (asArray(bp.outsourcedMandatoryIds).includes(activityId)) {
          return { ok: false, reason: '此強制活動已外判，不需再排入背包。', overdraftCells: [] };
        }
      }

      const rot = clamp(Math.trunc(toNum(rotation)), 0, 3);
      const shape = resolveShape(def, rot);
      const row = Math.trunc(toNum(r));
      const col = Math.trunc(toNum(c));
      const check = canPlaceBlock(bp, shape, row, col);
      if (!check.valid) {
        return { ok: false, reason: check.reason || '無法放置。', overdraftCells: [] };
      }

      const nextOrder = Math.max(1, toNum(bp.nextPlacedOrder) || (bp.placedBlocks.length + 1));
      bp.nextPlacedOrder = nextOrder + 1;
      const block = {
        instanceId: createInstanceId(run, childMode ? 'child' : (npcMode ? 'npc' : 'act')),
        activityId: npcMode ? null : activityId,
        npcId: childMode ? def.id : (npcMode ? npcId : undefined),
        childId: childMode ? def.childId : undefined,
        r: row,
        c: col,
        rotation: def.rotatable === false ? 0 : rot,
        shape,
        isMandatory: false,
        isNpcBlock: npcMode,
        isChildBlock: childMode,
        isCompanyBlock: companyMode,
        isWealthGovBlock: wealthGovMode,
        isLegacyBlueprintBlock: legacyBpMode,
        isNpcInviteBlock: inviteMode,
        inviteId: inviteMode ? def.inviteId : undefined,
        inviteNpcId: inviteMode ? def.npcId : undefined,
        placedOrder: nextOrder,
      };
      bp.placedBlocks.push(block);
      persist();
      return { ok: true, block, overdraftCells: check.overdraftCells || [] };
    },

    removeBlock(instanceId) {
      const run = ctx.run;
      ensureBackpackShape(run);
      const bp = run.backpack;
      const block = bp.placedBlocks.find((b) => b && b.instanceId === instanceId);
      if (!block) return { ok: false, reason: '找不到該方塊。' };
      if (block.isMandatory) {
        return { ok: false, reason: '強制方塊無法移除，請改用「外判」。' };
      }
      const removedNpcId = block.isNpcBlock && !block.isChildBlock ? block.npcId : null;
      let removedInvites = 0;
      bp.placedBlocks = bp.placedBlocks.filter((b) => {
        if (!b) return false;
        if (b.instanceId === instanceId) return false;
        if (removedNpcId && b.isNpcInviteBlock && b.inviteNpcId === removedNpcId) {
          removedInvites += 1;
          return false;
        }
        return true;
      });
      for (const b of bp.placedBlocks) {
        if (b && b.pairedActivityInstanceId === instanceId) {
          b.pairedActivityInstanceId = null;
        }
      }
      persist();
      return { ok: true, removedInvites };
    },

    moveBlock(instanceId, { r, c, rotation } = {}) {
      const run = ctx.run;
      ensureBackpackShape(run);
      const bp = run.backpack;
      const block = bp.placedBlocks.find((b) => b && b.instanceId === instanceId);
      if (!block) return { ok: false, reason: '找不到該方塊。' };
      // 強制方塊可自由搬移與旋轉以對齊插頭；移除仍需走「外判」
      const rawDef = block.isNpcBlock
        ? (block.isChildBlock
          ? getChildCompanionBlockDefs(run, gameData).find((d) => d.childId === block.childId || d.id === block.npcId) || null
          : (() => {
            const npc = findNpc(gameData, block.npcId);
            return npc ? getDynamicNpcBlockDef(npc, run, gameData) : null;
          })())
        : ((block.isCompanyBlock || block.activityId === 'company_block_hq')
          ? getCompanyBackpackBlockDef(run, gameData)
          : ((block.isWealthGovBlock || block.activityId === 'wealth_gov_block')
            ? getWealthGovernanceBlockDef(run, gameData)
            : ((block.isNpcInviteBlock || String(block.activityId || '').startsWith('npc_inv_'))
              ? (getNpcInviteBlockDefs(run, gameData).find((d) => d.id === block.activityId) || null)
              : ((block.isLegacyBlueprintBlock || String(block.activityId || '').startsWith('legacy_bp_'))
                ? (getLegacyBlueprintBlockDefs(run).find((d) => d.id === block.activityId) || null)
                : findActivity(gameData, block.activityId)))));
      const def = rawDef && block.isMandatory && !block.isNpcBlock
        ? getEffectiveMandatoryDef(rawDef, run, gameData)
        : rawDef;
      if (!def) return { ok: false, reason: '找不到方塊資料。' };

      const requested = rotation === undefined || rotation === null ? toNum(block.rotation) : toNum(rotation);
      const rot = def.rotatable === false ? (toNum(block.rotation) || 0) : ((Math.trunc(requested) % 4) + 4) % 4;
      const shape = resolveShape(def, rot);
      const row = r === undefined || r === null ? block.r : Math.trunc(toNum(r));
      const col = c === undefined || c === null ? block.c : Math.trunc(toNum(c));

      const check = canPlaceBlock(bp, shape, row, col, instanceId);
      if (!check.valid) {
        return { ok: false, reason: check.reason || '無法移動到此位置。', overdraftCells: [] };
      }
      block.r = row;
      block.c = col;
      block.rotation = rot;
      block.shape = shape;
      if (!Number.isFinite(Number(block.placedOrder))) {
        const nextOrder = Math.max(1, toNum(bp.nextPlacedOrder) || (bp.placedBlocks.length + 1));
        bp.nextPlacedOrder = nextOrder + 1;
        block.placedOrder = nextOrder;
      }
      persist();
      return { ok: true, overdraftCells: check.overdraftCells || [] };
    },

    outsourceMandatory(activityId) {
      const run = ctx.run;
      const activity = findActivity(gameData, activityId);
      if (!activity) return { ok: false, reason: '找不到該活動資料。' };
      const result = outsourceMandatoryBlock(run, activity);
      if (result.ok) persist();
      return result;
    },

    applyLastLayout() {
      const run = ctx.run;
      const result = applyLastTurnLayout(run, gameData);
      if (ctx.meta?.uiPrefs?.scheduleMode === 'list') {
        convertScheduleMode(run, 'list', gameData);
      }
      persist();
      return result;
    },

    getScheduleMode() {
      return ctx.meta?.uiPrefs?.scheduleMode === 'list' ? 'list' : 'backpack';
    },

    setScheduleMode(mode) {
      const target = mode === 'list' ? 'list' : 'backpack';
      if (!ctx.meta.uiPrefs || typeof ctx.meta.uiPrefs !== 'object') {
        ctx.meta.uiPrefs = { particlesEnabled: true, onboardingShown: false };
      }
      ctx.meta.uiPrefs.scheduleMode = target;
      let conv = { ok: true, mode: target, droppedCount: 0, droppedNames: [] };
      if (ctx.run && ctx.run.backpack) {
        conv = convertScheduleMode(ctx.run, target, gameData);
      }
      persist(['meta', 'run']);
      return conv;
    },

    getListModeCapacity() {
      return getListModeCapacity(ctx.run, gameData);
    },

    addBlockListMode(spec = {}) {
      const res = addBlockListMode(ctx.run, spec, gameData, {
        getActivityUnlockStatus,
        getNpcInviteBlockDefs,
        meta: ctx.meta,
      });
      if (res && res.ok) persist(['run']);
      return res;
    },

    setNpcPairedActivity(npcInstanceId, actInstanceId) {
      const res = setNpcPairedActivity(ctx.run, npcInstanceId, actInstanceId, gameData);
      if (res && res.ok) persist(['run']);
      return res;
    },

    clearNonMandatory() {
      const run = ctx.run;
      ensureBackpackShape(run);
      run.backpack.placedBlocks = run.backpack.placedBlocks.filter((b) => b && b.isMandatory);
      persist();
      return { ok: true, count: run.backpack.placedBlocks.length };
    },

    /* ---------------- 需求五：病變灰格治療 ---------------- */
    getLesionSummary() {
      return getLesionSummary(ctx.run, gameData);
    },

    prepareLesionTreatment(cellKey, treatmentId) {
      return prepareLesionTreatment(ctx.run, cellKey, treatmentId, gameData);
    },

    resolveLesionTreatment(cellKey, treatmentId, success) {
      const res = resolveLesionTreatment(ctx.run, cellKey, treatmentId, success, gameData);
      if (res.ok) persist();
      return res;
    },

    setLesionCoexist(cellKey) {
      const res = setLesionCoexist(ctx.run, cellKey, gameData);
      if (res.ok) persist();
      return res;
    },

    /* ---------------- 補強 B：NPC 單局聚焦（星標置頂） ---------------- */
    toggleNpcFocus(npcId) {
      const run = ctx.run;
      if (typeof npcId !== 'string' || !npcId) return { ok: false, reason: '無效的角色。' };
      if (!Array.isArray(run.npcFocusIds)) run.npcFocusIds = [];
      const idx = run.npcFocusIds.indexOf(npcId);
      if (idx >= 0) {
        run.npcFocusIds.splice(idx, 1);
        persist();
        return { ok: true, focused: false, count: run.npcFocusIds.length };
      }
      if (run.npcFocusIds.length >= 8) {
        return { ok: false, reason: '單局聚焦最多 8 位角色，請先取消其他星標。' };
      }
      run.npcFocusIds.push(npcId);
      persist();
      return { ok: true, focused: true, count: run.npcFocusIds.length };
    },

    toggleEquipEraRelic(relicId) {
      const res = toggleEquipEraRelic(ctx.meta, relicId, gameData);
      if (res.ok) persist(['meta']);
      return res;
    },

    evaluateBackpack: () => evaluateBackpack(ctx.run, gameData),
    rotateShape: (shape, times) => rotateShape(shape, times),
    canPlaceBlock: (shape, r, c, ignoreId) => canPlaceBlock(ctx.run.backpack, shape, r, c, ignoreId),
    getPortTypes: () => getPortTypesCatalog(gameData),
    getBlockPortInfo(kind, id, rotation = 0) {
      const isChild = kind === 'child';
      const isNpc = kind === 'npc' || isChild;
      let rawDef = null;
      if (isChild) {
        rawDef = getChildCompanionBlockDefs(ctx.run, gameData).find((d) => d.childId === id || d.id === id) || null;
      } else if (isNpc) {
        const npc = findNpc(gameData, id);
        rawDef = npc ? getDynamicNpcBlockDef(npc, ctx.run, gameData) : null;
      } else if (id === 'company_block_hq') {
        rawDef = getCompanyBackpackBlockDef(ctx.run, gameData);
      } else if (id === 'wealth_gov_block') {
        rawDef = getWealthGovernanceBlockDef(ctx.run, gameData);
      } else if (typeof id === 'string' && id.startsWith('legacy_bp_')) {
        rawDef = getLegacyBlueprintBlockDefs(ctx.run).find((d) => d.id === id) || null;
      } else {
        rawDef = findActivity(gameData, id);
      }
      const basePorts = getBasePorts(rawDef || { id, isNpcBlock: isNpc }, gameData, isNpc);
      const rotatedPorts = getRotatedPorts(basePorts, rotation);
      const maxCompanions = isNpc ? 0 : getActivityMaxCompanions(rawDef || { id }, gameData);
      return { basePorts, rotatedPorts, maxCompanions };
    },
    getDynamicNpcBlockDef(npcId) {
      const npc = findNpc(gameData, npcId);
      return npc ? getDynamicNpcBlockDef(npc, ctx.run, gameData) : null;
    },
    getChildCompanionBlockDefs() {
      return getChildCompanionBlockDefs(ctx.run, gameData);
    },
    getNpcAttachmentInfo(npcId) {
      return getNpcAttachmentInfo(npcId, gameData);
    },
    previewBlockConnections(candidate) {
      return previewBlockConnections(ctx.run.backpack, candidate, gameData, ctx.run);
    },
    getActivityUnlockStatus(activityId) {
      const activity = findActivity(gameData, activityId);
      return getActivityUnlockStatus(ctx.run, activity, gameData, ctx.meta);
    },
    unlockActivity(activityId) {
      const activity = findActivity(gameData, activityId);
      const res = engineUnlockActivity(ctx.run, ctx.meta, activity, gameData);
      if (res.ok) persist(['meta', 'run']);
      return res;
    },
    selectCareer(careerId) {
      const res = selectCareer(ctx.run, careerId, gameData);
      if (res.ok) {
        updateNpcMeetings(ctx.run, gameData, ctx.meta);
        persist(['meta', 'run']);
      }
      return res;
    },
    hireStaff(staffId) {
      const res = hireStaff(ctx.run, ctx.meta, staffId, gameData);
      if (res.ok) {
        updateNpcMeetings(ctx.run, gameData, ctx.meta);
        persist(['meta', 'run']);
      }
      return res;
    },
    buyLuxury(luxuryId) {
      const res = buyLuxury(ctx.run, luxuryId, gameData);
      if (res.ok) persist();
      return res;
    },
    buyAllAffordableLuxuries(category = '全部') {
      const res = buyAllAffordableLuxuries(ctx.run, ctx.meta, gameData, category);
      if (res.ok) persist(['meta', 'run']);
      return res;
    },
    getWealthTierInfo() {
      return getWealthTierInfo(ctx.run, gameData);
    },
    getStatCaps() {
      return getStatCaps(ctx.run, gameData);
    },
    getVitalsSummary() {
      return getVitalsSummary(ctx.run, gameData);
    },
    getExpeditionSummary() {
      return getExpeditionSummary(ctx.run, ctx.meta, gameData);
    },
    startExpedition(routeId, teamTier = 'standard') {
      const res = expStart(ctx.run, ctx.meta, routeId, teamTier, gameData);
      if (res.ok) {
        generateTurnLockedCells(ctx.run);
        saveRun(ctx.run);
        saveMeta(ctx.meta);
      }
      return res;
    },
    resolveExpeditionPeril(choiceKey, forcedRoll = null) {
      const res = expResolvePeril(ctx.run, ctx.meta, choiceKey, gameData, forcedRoll);
      if (res.ok) {
        if (!ctx.run.expedition?.active) generateTurnLockedCells(ctx.run);
        saveRun(ctx.run);
        saveMeta(ctx.meta);
      }
      return res;
    },
    decideDiscoveredRelic(relicId, decision) {
      const res = expDecideRelic(ctx.run, ctx.meta, relicId, decision, gameData);
      if (res.ok) {
        saveRun(ctx.run);
        saveMeta(ctx.meta);
      }
      return res;
    },
    toggleEquipRelic(relicId) {
      const res = expToggleRelic(ctx.run, relicId, gameData);
      if (res.ok) saveRun(ctx.run);
      return res;
    },
    auctionOwnedRelic(relicId) {
      const res = expAuctionRelic(ctx.run, ctx.meta, relicId, gameData);
      if (res.ok) {
        saveRun(ctx.run);
        saveMeta(ctx.meta);
      }
      return res;
    },
    triggerTimeRewind() {
      const res = expTriggerRewind(ctx.run, ctx.meta, gameData);
      if (res.ok) {
        saveRun(ctx.run);
        saveMeta(ctx.meta);
      }
      return res;
    },
    formatMoneyShort(amount) {
      return formatMoneyShort(amount);
    },
    inviteCelebrity(celebId) {
      const res = inviteCelebrity(ctx.run, celebId, gameData);
      if (res.ok) persist();
      return res;
    },
    fundWorldProject(projectId) {
      const res = fundWorldProject(ctx.run, ctx.meta, projectId, gameData);
      if (res.ok) {
        updateNpcMeetings(ctx.run, gameData, ctx.meta);
        persist(['meta', 'run']);
      }
      return res;
    },
    getPartnerSeatSummary() {
      return getPartnerSeatSummary(ctx.run, gameData);
    },
    assignPartnerSeat(seatId, npcId) {
      const res = assignPartnerSeat(ctx.run, ctx.meta, seatId, npcId, gameData);
      if (res.ok) persist(['meta', 'run']);
      return res;
    },
    toggleBorrowNpcTrait(npcId) {
      const res = toggleBorrowNpcTrait(ctx.run, npcId, gameData);
      if (res.ok) persist();
      return res;
    },

    getBackpackData() {
      const run = ctx.run;
      return {
        backpack: run.backpack,
        state: state(),
        activities: gameData.activities,
        npcs: gameData.npcs,
        childBlocks: getChildCompanionBlockDefs(run, gameData),
        companyBlock: getCompanyBackpackBlockDef(run, gameData),
        evaluation: evaluateBackpack(run, gameData),
      };
    },

    /* ---------------- 刮刮卡 (#01 前世刮痕 & 金箔券) ---------------- */
    getCardData() {
      const run = ctx.run;
      return cardData(run.activeCardId);
    },

    getCardBookData(cardId) {
      const run = ctx.run;
      if (cardId !== undefined && cardId !== null && cardId !== '') {
        return cardData(cardId);
      }
      const remembered = Object.keys(isObj(ctx.meta.cardMemory) ? ctx.meta.cardMemory : {})
        .map(Number)
        .filter((n) => Number.isFinite(n) && n > 0);
      const maxId = Math.max(5, toNum(run.activeCardId), ...remembered);
      const list = [];
      for (let id = 1; id <= maxId; id++) list.push(cardData(id));
      return list;
    },

    scratchActiveCard(cellIndex) {
      const run = ctx.run;
      const cardId = run.activeCardId;
      const result = scratchCell(cardId, cellIndex, ctx.meta, run);
      persist(['meta', 'run']);
      return { ...result, cardId, ...cardData(cardId) };
    },

    discardCard() {
      const run = ctx.run;
      if (hasActiveChallenge(run, 'chal_iron_cards')) {
        return { ok: false, reason: '已簽署「鐵人算牌契約」，本局禁止廢棄刮刮卡！', ...cardData(run.activeCardId) };
      }
      discardCurrentCard(run);
      persist();
      return cardData(run.activeCardId);
    },

    getScratchScarInfo(eventId, choiceId) {
      return getScratchScarInfo(ctx.meta, eventId, choiceId);
    },

    canUseOracleFoil(checkResult, difficulty) {
      return canUseOracleFoil(checkResult, difficulty, ctx.meta);
    },

    consumeOracleFoilTicket() {
      const res = consumeOracleFoilTicket(ctx.run, ctx.meta, gameData);
      if (res.ok) persist(['meta', 'run']);
      return res;
    },

    consumeInsightCard() {
      const res = consumeInsightCard(ctx.run);
      if (res.ok) persist(['run']);
      return res;
    },

    /* ---------------- 回合與事件流程 ---------------- */
    prepareTurn() {
      const result = prepareTurnResolution(ctx.run, ctx.meta, gameData);
      if (result.ok) persist();
      return result;
    },

    completeTurnRoll(evaluation, checkResult) {
      const result = applyTurnPerformanceRoll(ctx.run, ctx.meta, gameData, evaluation, checkResult);
      if (Array.isArray(result?.pendingEvents)) {
        for (const ev of result.pendingEvents) {
          const cgKey = extractCgKey(ev?.cg || '');
          if (cgKey && /^(evt_|cg_)/i.test(cgKey)) {
            unlockCgInMeta(ctx.meta, cgKey);
          }
        }
      }
      persist(['meta', 'run']);
      return result;
    },

    checkDeathAutoSurvival(eventObj) {
      const res = checkDeathCrisisAutoSurvival(ctx.run, eventObj, ctx.meta, gameData);
      if (res.autoSurvived) persist(['meta', 'run']);
      return res;
    },

    getEventContext(eventObj) {
      const res = getEventEffectiveContext(eventObj, ctx.run, ctx.meta, gameData);
      persist(['run']);
      return res;
    },

    resolveEvent(eventObj, choiceObj, scratchResult) {
      const result = resolveEventChoice(ctx.run, ctx.meta, gameData, eventObj, choiceObj, scratchResult);
      persist(['meta', 'run']);
      return result;
    },

    finishTurn() {
      const result = advanceToNextTurn(ctx.run, ctx.meta, gameData);
      persist(['meta', 'run']);
      return result;
    },

    /* ---------------- #08 觀測者記憶室 & 零號世界線 ---------------- */
    getObserverMemorySummary() {
      return getObserverMemorySummary(ctx.run, ctx.meta, gameData);
    },

    getParentsSummary() {
      return getParentsSummary(ctx.run, gameData);
    },

    getNpcSocialSummary() {
      return getNpcSocialSummary(ctx.run, gameData);
    },

    resolveNpcMeetChoice(npcId, choiceIdx = 0) {
      const res = engineResolveNpcMeetChoice(ctx.run, gameData, npcId, choiceIdx);
      if (res && res.ok) persist();
      return res;
    },

    getNpcDeadlineWarnings() {
      return collectNpcDeadlineWarnings(ctx.run, gameData);
    },

    getNpcInviteBlockDefs() {
      return getNpcInviteBlockDefs(ctx.run, gameData);
    },

    refreshNpcInvites() {
      const res = refreshNpcInvites(ctx.run, gameData);
      persist();
      return res;
    },

    getPetSummary() {
      return getPetSummary(ctx.run, gameData);
    },

    adoptPet(breedId, customName = '') {
      const res = adoptPet(ctx.run, ctx.meta, breedId, customName, gameData);
      if (res.ok) persist(['meta', 'run']);
      return res;
    },

    interactWithPet(petUid) {
      const res = interactWithPet(ctx.run, petUid, gameData);
      if (res.ok && res.bonusApplied) persist(['run']);
      return res;
    },

    triggerZeroWorldlineEnding(branchId) {
      const res = triggerZeroWorldlineEnding(ctx.run, ctx.meta, gameData, branchId);
      if (res.ok) persist(['meta', 'run']);
      return res;
    },

    startNextRun(endingSummary, originConfig = null) {
      const summary =
        endingSummary ||
        (ctx.run
          ? { endingId: ctx.run.endingId, endingTitle: ctx.run.endingTitle, endingDesc: ctx.run.endingDesc }
          : {});
      const next = resetRunForNextLife(ctx.meta, gameData, summary, originConfig);
      ctx.meta = next.meta;
      ctx.run = next.run;
      bootstrapRun(ctx.run, gameData, ctx.meta);
      saveMeta(ctx.meta);
      saveRun(ctx.run);
      notify();
      return state();
    },

    /* ---------------- Batch D：時代金融市場與個人創業 ---------------- */
    getMarketAndCompanySummary() {
      return getMarketAndCompanySummary(ctx.run, ctx.meta, gameData);
    },
    getCompanyBackpackBlockDef() {
      return getCompanyBackpackBlockDef(ctx.run, gameData);
    },
    computeNetWorth() {
      return computeNetWorth(ctx.run, gameData);
    },
    buyIndex(indexId, amount) {
      const res = ventureBuyIndex(ctx.run, indexId, amount, gameData);
      if (res.ok) persist();
      return res;
    },
    sellIndex(indexId, ratio = 1) {
      const res = ventureSellIndex(ctx.run, indexId, ratio, gameData);
      if (res.ok) persist();
      return res;
    },
    openShortPosition(indexId, marginAmount) {
      const res = ventureOpenShort(ctx.run, indexId, marginAmount, gameData);
      if (res.ok) persist();
      return res;
    },
    closeShortPosition(indexId) {
      const res = ventureCloseShort(ctx.run, indexId, gameData);
      if (res.ok) persist();
      return res;
    },
    foundCompany(opts) {
      const res = ventureFoundCompany(ctx.run, ctx.meta, opts, gameData);
      if (res.ok) persist(['meta', 'run']);
      return res;
    },
    toggleDelegateCeo() {
      const res = ventureToggleDelegateCeo(ctx.run, gameData);
      if (res.ok) persist();
      return res;
    },
    triggerCompanyIpo() {
      const res = ventureTriggerIpo(ctx.run, ctx.meta, gameData);
      if (res.ok) persist(['meta', 'run']);
      return res;
    },
    companySecondaryOffering() {
      const res = ventureSecondaryOffering(ctx.run, gameData);
      if (res.ok) persist(['run']);
      return res;
    },
    companyShareBuyback() {
      const res = ventureShareBuyback(ctx.run, gameData);
      if (res.ok) persist(['run']);
      return res;
    },
    companySellStake(pct = 10) {
      const res = ventureSellStake(ctx.run, pct, gameData);
      if (res.ok) persist(['run']);
      return res;
    },
    getHighWealthGovernance() {
      return getHighWealthGovernanceProfile(ctx.run, gameData, evaluateBackpack(ctx.run, gameData));
    },
    getWealthGovernanceBlockDef() {
      return getWealthGovernanceBlockDef(ctx.run, gameData);
    },
    sellCompany() {
      const res = ventureSellCompany(ctx.run, ctx.meta, gameData);
      if (res.ok) persist(['meta', 'run']);
      return res;
    },
    assignCompanySuccessor(childId) {
      const res = ventureAssignSuccessor(ctx.run, childId, gameData);
      if (res.ok) persist();
      return res;
    },

    /* ---------------- Batch D：34 張 CG 圖鑑、編年史與 NG+ 輪迴 ---------------- */
    getLegacyBlueprintsSummary() {
      return getLegacyBlueprintsSummary(ctx.run, ctx.meta);
    },
    startLegacyBlueprint(blueprintId) {
      const res = startLegacyBlueprint(ctx.run, ctx.meta, blueprintId);
      if (res && res.ok) persist(['meta', 'run']);
      return res;
    },
    getLegacyBlueprintBlockDefs() {
      return getLegacyBlueprintBlockDefs(ctx.run);
    },
    getEndingGallerySummary() {
      return getEndingGallerySummary(ctx.meta, gameData);
    },
    unlockCg(cgPathOrKey) {
      const key = extractCgKey(cgPathOrKey);
      if (!key || !/^(evt_|cg_)/i.test(key)) return false;
      const added = unlockCgInMeta(ctx.meta, key);
      if (added) persist(['meta']);
      return added;
    },
    getOriginAndChallengeSummary() {
      return getOriginAndChallengeSummary(ctx.meta, gameData);
    },
    unlockOriginWithKarma(originId) {
      const res = unlockOriginWithKarma(ctx.meta, originId, gameData);
      if (res.ok) persist(['meta']);
      return res;
    },
    buildChronicleSvg(endingSummary = null) {
      return buildChronicleSvg(ctx.run, ctx.meta, gameData, endingSummary);
    },

    hardReset() {
      hardResetAll();
      ctx.meta = loadMeta();
      ctx.run = createInitialRun(ctx.meta, gameData);
      bootstrapRun(ctx.run, gameData, ctx.meta);
      saveMeta(ctx.meta);
      saveRun(ctx.run);
      notify();
      return state();
    },

    /* ---------------- Batch 0：多槽位 Save / Load 與 JSON 備份 ---------------- */
    getSaveSlotsOverview() {
      const list = listSaveSlotsMeta(ctx.meta);
      return {
        ...list,
        currentSummary: buildRunSummary(ctx.run, ctx.meta),
        metaSummary: {
          runCount: ctx.meta.runCount || 1,
          achievementsCount: asArray(ctx.meta.achievements).length,
          achievedEndingsCount: asArray(ctx.meta.achievedEndings).length,
          metNpcsEverCount: asArray(ctx.meta.metNpcsEver).length,
        },
      };
    },

    saveToSlot(slotId, customNote = '') {
      const res = saveRunToSlot(slotId, ctx.run, ctx.meta, customNote);
      if (res.ok) notify();
      return res;
    },

    loadFromSlot(slotId) {
      const res = loadRunFromSlot(slotId);
      if (!res.ok || !res.run) return res;
      // 嚴守鐵律：僅還原單局 run，完全保留目前跨周目 meta！
      ctx.run = res.run;
      ensureBackpackShape(ctx.run);
      saveRun(ctx.run);
      notify();
      return { ok: true, slot: res.slot, state: state() };
    },

    renameSaveSlot(slotId, newNote) {
      const res = renameSaveSlot(slotId, newNote);
      if (res.ok) notify();
      return res;
    },

    deleteSaveSlot(slotId) {
      const res = deleteSaveSlot(slotId);
      if (res.ok) notify();
      return res;
    },

    exportBackupJson() {
      const bundle = exportFullBackupBundle(ctx.run, ctx.meta);
      const d = new Date();
      const pad = (n) => String(n).padStart(2, '0');
      const stamp = `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}`;
      return {
        ok: true,
        filename: `rebirth-life-backup-${stamp}.json`,
        jsonText: JSON.stringify(bundle, null, 2),
        bundle,
      };
    },

    importBackupJson(jsonText) {
      const res = importFullBackupBundle(jsonText);
      if (!res.ok) return res;
      ctx.meta = res.meta || loadMeta();
      if (res.run) {
        ctx.run = res.run;
      } else {
        ctx.run = loadRun() || createInitialRun(ctx.meta, gameData);
      }
      ensureBackpackShape(ctx.run);
      saveMeta(ctx.meta);
      saveRun(ctx.run);
      notify();
      return {
        ok: true,
        importedSlotsCount: res.importedSlotsCount,
        hasAutoRun: res.hasAutoRun,
        state: state(),
      };
    },

    calculateCheckResult,
    getCheckPreview(performanceCheck, scratchedNumber) {
      if (!isObj(performanceCheck)) return calculateCheckResult({});
      return calculateCheckResult({
        skillValue: performanceCheck.skillValue,
        attrValue: performanceCheck.attrValue,
        luckValue: performanceCheck.luckValue,
        scratchedNumber,
        bonusFlat: performanceCheck.bonusFlat || 0,
        scarBonus: performanceCheck.scarBonus || 0,
        insightBonus: performanceCheck.insightBonus || 0,
      });
    },
    checkTargetLabel: (key) => CHECK_TARGET_LABELS[key] || key,
    nameLabel: (key) => NAME_LABELS[key] || key,
    getLogs(limit = 50) {
      const logs = asArray(ctx.run && ctx.run.logs);
      const n = Math.max(0, Math.trunc(toNum(limit)) || 50);
      return logs.slice(-n);
    },
    getNpcList() {
      const run = ctx.run;
      const dejavuMap = gameData?.dejavuAndLetters?.npcs || {};
      return asArray(gameData.npcs)
        .filter((n) => n && n.id)
        .map((npc) => {
          const st = (run.npcState && run.npcState[npc.id]) || {};
          const fam = toNum(ctx.meta.npcFamiliarity && ctx.meta.npcFamiliarity[npc.id]);
          const dj = dejavuMap[npc.id] || null;
          const showDejaVu = Boolean(st.met && dj?.dejaVu && (toNum(ctx.meta.runCount) >= 2 && fam >= 15));
          return {
            ...npc,
            state: {
              met: !!st.met,
              affection: toNum(st.affection),
              companionCount: toNum(st.companionCount),
              unlockedStages: asArray(st.unlockedStages),
              questCompleted: !!st.questCompleted,
              moneyTrapped: !!st.moneyTrapped,
              relationship: st.relationship === 'lover' ? 'lover' : 'friend',
              primeConsecutive: toNum(st.primeConsecutive),
              deceased: !!st.deceased,
              deceasedAge: st.deceasedAge || null,
              deceasedReason: st.deceasedReason || null,
              rescuedFromCrisis: !!st.rescuedFromCrisis,
            },
            familiarity: fam,
            dejaVuLine: showDejaVu ? dj.dejaVu : null,
            officeRole: dj?.officeRole || null,
            officeTitle: dj?.officeTitle || null,
            crisisStatus: getNpcCrisisStatusForUi(run, ctx.meta, npc.id),
          };
        });
    },
    getTraitList() {
      const run = ctx.run;
      const summary = engineGetTraitSystemSummary(run, ctx.meta, gameData);
      const permanentSet = new Set(summary.slotInfo.permanentIds || []);
      const equippedSet = new Set(summary.slotInfo.equippedIds || []);
      const ownedSet = new Set(asArray(run.traits));
      return asArray(gameData.traits).filter((t) => t && t.id).map((trait) => {
        const owned = ownedSet.has(trait.id);
        const permanent = Boolean(trait.isStarter || trait.isGoldenReward || trait.id === 'trait_frame_bound' || permanentSet.has(trait.id));
        const equipped = owned && (permanent || equippedSet.has(trait.id));
        return {
          ...trait,
          owned,
          permanent,
          equipped,
          unlocked: asArray(ctx.meta.unlockedTraits).includes(trait.id),
        };
      });
    },
    getTraitSummary() {
      return engineGetTraitSystemSummary(ctx.run, ctx.meta, gameData);
    },
    toggleEquipTrait(traitId) {
      const res = engineToggleEquipTrait(ctx.run, ctx.meta, traitId, gameData);
      if (res.ok) notify();
      return res;
    },
    completeDialogueChoice({ npcId, dialogueId, title, choiceText, effects } = {}) {
      const run = ctx.run;
      if (!run || !npcId || !dialogueId) return { ok: false, reason: '無效的對話資料。' };
      if (!Array.isArray(run.completedDialogues)) run.completedDialogues = [];
      const firstTime = !run.completedDialogues.includes(dialogueId);
      if (firstTime) run.completedDialogues.push(dialogueId);

      const eff = isObj(effects) ? effects : {};
      const npcSt = isObj(run.npcState) && isObj(run.npcState[npcId]) ? run.npcState[npcId] : null;
      if (firstTime) {
        if (npcSt && eff.affection) {
          const cap = npcSt.moneyTrapped ? 70 : 100;
          npcSt.affection = clamp(toNum(npcSt.affection) + toNum(eff.affection), 0, cap);
          if (isObj(ctx.meta) && isObj(ctx.meta.npcFamiliarity)) {
            ctx.meta.npcFamiliarity[npcId] = Math.max(toNum(ctx.meta.npcFamiliarity[npcId]), npcSt.affection);
          }
        }
        if (eff.mood) run.mood = clamp(toNum(run.mood) + toNum(eff.mood), 0, 100);
        if (eff.worldlyScore) run.worldlyScore = toNum(run.worldlyScore) + toNum(eff.worldlyScore);
      }

      const npc = findNpc(gameData, npcId);
      if (!Array.isArray(run.logs)) run.logs = [];
      run.logs.push({
        turn: run.turn,
        age: run.age,
        type: 'npc',
        text: `【${npc ? npc.name : npcId} · ${title || '對話'}】選擇「${choiceText || ''}」${firstTime && eff.affection ? `（好感 +${eff.affection}）` : '（重溫回憶）'}`,
      });
      persist(['run', 'meta']);
      return { ok: true, firstTime };
    },
    confessToNpc(npcId) {
      const res = engineConfessToNpc(ctx.run, ctx.meta, npcId, gameData);
      if (res && res.ok) persist(['run', 'meta']);
      return res;
    },
    /* ---------------- Batch C：戀愛深化、結婚與子女養成 ---------------- */
    getFamilySummary() {
      return engineGetFamilySummary(ctx.run, ctx.meta, gameData);
    },
    getNpcRomanceStatus(npcId) {
      return getNpcRomanceStatus(ctx.run, npcId, gameData);
    },
    getSpouseActiveBuff() {
      return getSpouseActiveBuff(ctx.run, gameData);
    },
    getOtherLovers(excludeNpcId) {
      return getOtherLovers(ctx.run, excludeNpcId, gameData);
    },
    isSecretPartnerUnlocked() {
      return isSecretPartnerUnlocked(ctx.run, gameData);
    },
    getWeddingTierPricing(tierId) {
      return getWeddingTierPricing(ctx.run, tierId, gameData);
    },
    getAssignableEstatesForPartners() {
      return getAssignableEstatesForPartners(ctx.run, gameData);
    },
    proposeEngagement(npcId) {
      const res = engineProposeEngagement(ctx.run, ctx.meta, npcId, gameData);
      if (res && res.ok) persist(['run', 'meta']);
      return res;
    },
    resolveShowdownBeforeWedding(spouseId, choiceId) {
      const res = engineResolveShowdown(ctx.run, ctx.meta, spouseId, choiceId, gameData);
      if (res && res.ok) persist(['run', 'meta']);
      return res;
    },
    holdWedding(spouseId, tierId) {
      const res = engineHoldWedding(ctx.run, ctx.meta, spouseId, tierId, gameData);
      if (res && res.ok) persist(['run', 'meta']);
      return res;
    },
    divorceSpouse() {
      const res = engineDivorceSpouse(ctx.run, ctx.meta, gameData);
      if (res && res.ok) persist(['run', 'meta']);
      return res;
    },
    assignSecretPartner(npcId) {
      const res = engineAssignSecretPartner(ctx.run, ctx.meta, npcId, gameData);
      if (res && res.ok) persist(['run', 'meta']);
      return res;
    },
    allocateEstateToPartner(npcId, estateId) {
      const res = engineAllocateEstateToPartner(ctx.run, ctx.meta, npcId, estateId, gameData);
      if (res && res.ok) persist(['run', 'meta']);
      return res;
    },
    removeSecretPartner(npcId) {
      const res = engineRemoveSecretPartner(ctx.run, ctx.meta, npcId, gameData);
      if (res && res.ok) persist(['run', 'meta']);
      return res;
    },
    calculateSecretPartnerExposureRisk() {
      return calculateSecretPartnerExposureRisk(ctx.run, gameData);
    },
    resolveBillionaireShurabaChoice(partnerId, choiceId) {
      const res = engineResolveBillionaireShuraba(ctx.run, ctx.meta, partnerId, choiceId, gameData);
      if (res && res.ok) persist(['run', 'meta']);
      return res;
    },
    canPlanChild() {
      return engineCanPlanChild(ctx.run, gameData);
    },
    planChild(opts) {
      const res = enginePlanChild(ctx.run, ctx.meta, opts, gameData);
      if (res && res.ok) persist(['run', 'meta']);
      return res;
    },
    toggleChildNanny(childId) {
      const res = engineToggleChildNanny(ctx.run, ctx.meta, childId, gameData);
      if (res && res.ok) persist(['run', 'meta']);
      return res;
    },
    applyChildMilestoneChoice(childId, milestoneKey, choiceId) {
      const res = engineApplyChildMilestoneChoice(ctx.run, ctx.meta, childId, milestoneKey, choiceId, gameData);
      if (res && res.ok) persist(['run', 'meta']);
      return res;
    },
    setPlayerGender(gender) {
      if (!['male', 'female', 'neutral'].includes(gender)) return { ok: false };
      ctx.run.playerGender = gender;
      persist(['run']);
      return { ok: true, gender };
    },
    // ===== Batch E：首周目設定、活著的房間、覺醒特質、地緣危機與背包 3 陣型 =====
    setPlayerIdentity({ name, gender, narrativeMode, preferences } = {}) {
      if (typeof name === 'string' && name.trim()) {
        ctx.run.playerName = name.trim().slice(0, 16);
      }
      if (['male', 'female', 'neutral'].includes(gender)) {
        ctx.run.playerGender = gender;
      }
      if (typeof narrativeMode === 'boolean') {
        ctx.run.narrativeMode = narrativeMode;
        if (!isObj(ctx.run.originConfig)) {
          ctx.run.originConfig = { originId: 'origin_classic', challengeIds: [], narrativeMode };
        } else {
          ctx.run.originConfig.narrativeMode = narrativeMode;
          if (narrativeMode) ctx.run.originConfig.challengeIds = [];
        }
      }
      if (preferences && typeof preferences === 'object') {
        const validAxes = ['study', 'work', 'art', 'social'];
        const love = validAxes.includes(preferences.love) ? preferences.love : null;
        let dislike = validAxes.includes(preferences.dislike) ? preferences.dislike : null;
        if (love && dislike && love === dislike) {
          return { ok: false, reason: '最熱愛與最排斥不可選擇相同領域。' };
        }
        if ((love && !dislike) || (!love && dislike)) {
          return { ok: false, reason: '請同時選擇 1 項「最熱愛」與 1 項「最排斥」領域，不可只選其一。' };
        }
        ctx.run.preferences = { love, dislike };
        if (isObj(ctx.run.originConfig)) {
          ctx.run.originConfig.preferences = { love, dislike };
        }
      }
      if (!ctx.meta.uiPrefs) ctx.meta.uiPrefs = { particlesEnabled: true, onboardingShown: false };
      ctx.meta.uiPrefs.onboardingShown = true;
      persist(['run', 'meta']);
      return {
        ok: true,
        playerName: ctx.run.playerName,
        playerGender: ctx.run.playerGender || 'neutral',
        narrativeMode: Boolean(ctx.run.narrativeMode),
        preferences: ctx.run.preferences || { love: null, dislike: null },
      };
    },
    startFreshGameWithIdentity({ name, gender, narrativeMode, preferences } = {}) {
      const validAxes = ['study', 'work', 'art', 'social'];
      const love = validAxes.includes(preferences?.love) ? preferences.love : null;
      const dislike = validAxes.includes(preferences?.dislike) ? preferences.dislike : null;
      if (!love || !dislike || love === dislike) {
        return { ok: false, reason: '開局前請同時選擇 1 項「最熱愛」與 1 項「最排斥」領域（不可相同）。' };
      }
      const nextOrigin = {
        originId: 'origin_classic',
        challengeIds: [],
        narrativeMode: Boolean(narrativeMode),
        preferences: { love, dislike },
      };
      ctx.run = createInitialRun(ctx.meta, gameData, nextOrigin);
      ctx.run.playerName = typeof name === 'string' && name.trim() ? name.trim().slice(0, 16) : '林晨';
      ctx.run.playerGender = ['male', 'female', 'neutral'].includes(gender) ? gender : 'neutral';
      ctx.run.narrativeMode = Boolean(narrativeMode);
      ctx.run.preferences = { love, dislike };
      bootstrapRun(ctx.run, gameData, ctx.meta);
      let initialMetNpcs = asArray(ctx.run._latestMetNpcs);
      if (initialMetNpcs.length === 0) {
        initialMetNpcs = asArray(gameData?.npcs)
          .filter((n) => n && ctx.run.npcState?.[n.id]?.met)
          .map((n) => ({
            id: n.id,
            name: n.name,
            work: n.work || '',
            cohortName: '小學同學與舊巷玩伴',
            portrait: n.portrait || '',
            isGolden: Boolean(n.is_golden),
          }));
      }
      if (!ctx.meta.uiPrefs) ctx.meta.uiPrefs = { particlesEnabled: true, onboardingShown: false };
      ctx.meta.uiPrefs.onboardingShown = true;
      persist(['run', 'meta']);
      return {
        ok: true,
        playerName: ctx.run.playerName,
        playerGender: ctx.run.playerGender,
        narrativeMode: ctx.run.narrativeMode,
        preferences: ctx.run.preferences,
        newlyMetNpcs: initialMetNpcs,
      };
    },
    setNarrativeMode(enabled = false) {
      const flag = Boolean(enabled);
      ctx.run.narrativeMode = flag;
      if (!isObj(ctx.run.originConfig)) {
        ctx.run.originConfig = { originId: 'origin_classic', challengeIds: [], narrativeMode: flag };
      } else {
        ctx.run.originConfig.narrativeMode = flag;
        if (flag) ctx.run.originConfig.challengeIds = [];
      }
      persist(['run']);
      return { ok: true, narrativeMode: flag };
    },
    markTutorialDone(done = true) {
      ctx.meta.tutorialDone = Boolean(done);
      persist(['meta']);
      return { ok: true, tutorialDone: ctx.meta.tutorialDone };
    },
    setUiPref(key, value) {
      if (!ctx.meta.uiPrefs) ctx.meta.uiPrefs = { particlesEnabled: true, onboardingShown: false };
      if (key === 'particlesEnabled' || key === 'onboardingShown') {
        ctx.meta.uiPrefs[key] = Boolean(value);
        persist(['meta']);
        return { ok: true, uiPrefs: ctx.meta.uiPrefs };
      }
      return { ok: false, reason: '不支援的介面偏好鍵' };
    },
    getRoomLifeSummary() {
      if (!Array.isArray(ctx.run.roomVisitors) || ctx.run.roomVisitors.length === 0) {
        generateTurnVisitors(ctx.run, gameData);
      }
      return getRoomLifeSummary(ctx.run, ctx.meta, gameData);
    },
    toggleRoomDecor(decorId) {
      const res = toggleRoomDecorSlot(ctx.run, ctx.meta, gameData, decorId);
      if (res && res.ok) persist(['run']);
      return res;
    },
    interactVisitor(visitorId) {
      const res = interactWithVisitor(ctx.run, gameData, visitorId);
      if (res && res.ok) persist(['run']);
      return res;
    },
    getAwakenedTraitsSummary() {
      evaluateAwakenedTraits(ctx.run, ctx.meta, gameData);
      syncUnlockedRoomDecor(ctx.run, ctx.meta, gameData);
      return getAwakenedTraitsSummary(ctx.run, ctx.meta, gameData);
    },
    triggerGeopoliticalCrisisNow() {
      const res = evaluateGeopoliticalCrisis(ctx.run, ctx.meta, gameData, { force: true });
      if (res && res.triggered) persist(['run']);
      return res;
    },
    resolveGeopoliticalCrisis(choiceId) {
      const res = resolveGeopoliticalCrisisChoice(ctx.run, ctx.meta, gameData, choiceId);
      if (res && res.ok) persist(['run', 'meta']);
      return res;
    },
    saveBackpackPreset(slotIndex, name) {
      const res = bpSavePreset(ctx.run, slotIndex, name, ctx.meta);
      if (res && res.ok) persist(['run', 'meta']);
      return res;
    },
    applyBackpackPreset(slotIndex) {
      const res = bpApplyPreset(ctx.run, slotIndex, gameData);
      if (res && res.ok) persist(['run']);
      return res;
    },
    clearBackpackPreset(slotIndex) {
      const res = bpClearPreset(ctx.run, slotIndex, ctx.meta);
      if (res && res.ok) persist(['run', 'meta']);
      return res;
    },
    applyRecommendedPresetTemplate(templateId) {
      const res = bpApplyTemplate(ctx.run, templateId, gameData);
      if (res && res.ok && ctx.meta?.uiPrefs?.scheduleMode === 'list') {
        convertScheduleMode(ctx.run, 'list', gameData);
      }
      if (res && res.ok) persist(['run']);
      return res;
    },
    autoArrangeBackpack(mode = 'social') {
      const res = bpAutoArrange(ctx.run, ctx.meta, gameData, mode, {
        getActivityUnlockStatus,
        getNpcInviteBlockDefs,
        getCompanyBackpackBlockDef,
        getWealthGovernanceBlockDef,
      });
      if (res && res.ok && ctx.meta?.uiPrefs?.scheduleMode === 'list') {
        convertScheduleMode(ctx.run, 'list', gameData);
      }
      if (res && res.ok) persist(['run']);
      return res;
    },
    isChildhoodSimplePorts() {
      return isChildhoodSimplePorts(ctx.run);
    },
    isQuickResolveUnlocked() {
      return Number(ctx.meta?.runCount || 1) >= 2 || Number(ctx.run?.age || 6) >= 40;
    },
    toggleQuickResolve(forceVal = null) {
      if (!actions.isQuickResolveUnlocked()) {
        return { ok: false, reason: '極速結算將於第 1 周目滿 40 歲或第 2 周目起解鎖。', enabled: false };
      }
      if (!ctx.meta.uiPrefs || typeof ctx.meta.uiPrefs !== 'object') {
        ctx.meta.uiPrefs = { particlesEnabled: true, onboardingShown: false, quickResolve: false, autoSafeMinorEvents: false };
      }
      const next = typeof forceVal === 'boolean' ? forceVal : !ctx.meta.uiPrefs.quickResolve;
      ctx.meta.uiPrefs.quickResolve = next;
      persist(['meta']);
      return { ok: true, enabled: next };
    },
    toggleAutoSafeMinorEvents(forceVal = null) {
      if (!actions.isQuickResolveUnlocked()) {
        return { ok: false, reason: '智慧巡航將於第 1 周目滿 40 歲或第 2 周目起解鎖。', enabled: false };
      }
      if (!ctx.meta.uiPrefs || typeof ctx.meta.uiPrefs !== 'object') {
        ctx.meta.uiPrefs = { particlesEnabled: true, onboardingShown: false, quickResolve: false, autoSafeMinorEvents: false };
      }
      const next = typeof forceVal === 'boolean' ? forceVal : !ctx.meta.uiPrefs.autoSafeMinorEvents;
      ctx.meta.uiPrefs.autoSafeMinorEvents = next;
      persist(['meta']);
      return { ok: true, enabled: next };
    },
    fastForwardTurns(maxSteps = 8, opts = {}) {
      if (!actions.isQuickResolveUnlocked()) {
        return { ok: false, reason: '智慧巡航將於第 1 周目滿 40 歲或第 2 周目起解鎖。' };
      }
      const limit = Math.max(1, Math.min(16, Math.floor(Number(maxSteps) || 8)));
      const autoSafeMinor = typeof opts.autoSafeMinorEvents === 'boolean'
        ? opts.autoSafeMinorEvents
        : Boolean(ctx.meta?.uiPrefs?.autoSafeMinorEvents);
      const maxAge = getEffectiveMaxAge(ctx.run, gameData);
      let turnsAdvanced = 0;
      let stoppedReason = 'limit';
      let pendingEvents = [];
      let familyEvents = [];
      let needCareerChoice = false;
      let lastSummary = '';
      let autoResolvedMinorCount = 0;
      const autoResolvedMinorTitles = [];
      const completedBlueprints = [];

      for (let step = 0; step < limit; step++) {
        if (!ctx.run.alive || Number(ctx.run.age) >= maxAge) {
          stoppedReason = !ctx.run.alive ? 'dead' : 'max_age';
          break;
        }
        // 若當回合尚未擺放非強制方塊，優先套用上回合排程或智慧補齊（低健康／低精力自動改採養生回血範本）
        const nonMand = (ctx.run.backpack?.placedBlocks || []).filter((b) => b && !b.isMandatory);
        if (nonMand.length === 0) {
          if (Number(ctx.run.health) < 55 || Number(ctx.run.energy) < 50) {
            bpApplyTemplate(ctx.run, 'wellness_recovery', gameData);
          } else if (Array.isArray(ctx.run.backpack?.lastTurnLayout) && ctx.run.backpack.lastTurnLayout.length > 0) {
            actions.applyLastLayout();
          } else {
            bpApplyTemplate(ctx.run, 'focus_growth', gameData);
          }
        }
        const prep = prepareTurnResolution(ctx.run, ctx.meta, gameData);
        if (!prep.ok) {
          stoppedReason = 'prep_blocked';
          lastSummary = prep.reason || '無法繼續智慧巡航';
          break;
        }
        // 真實隨機擲骰（略過刮卡動畫）
        const rawRoll = 6 + Math.floor(Math.random() * 11);
        const mult = rawRoll >= 15 ? 1.25 : rawRoll >= 10 ? 1.0 : 0.85;
        const tierLabel = rawRoll >= 15 ? '超常發揮' : rawRoll >= 10 ? '穩健發揮' : '略顯吃力';
        const rollOut = applyTurnPerformanceRoll(ctx.run, ctx.meta, gameData, prep.evaluation, {
          roll: rawRoll,
          total: rawRoll,
          multiplier: mult,
          tierLabel,
        });
        turnsAdvanced += 1;
        lastSummary = rollOut.summaryText || '';

        const bpReports = Array.isArray(rollOut.legacyBlueprintReports) ? rollOut.legacyBlueprintReports : [];
        const completedNow = bpReports.filter((r) => r && r.completed);
        if (completedNow.length > 0) {
          completedBlueprints.push(...completedNow);
        }

        const rawEvs = Array.isArray(rollOut.pendingEvents) ? rollOut.pendingEvents : [];
        const unhandledEvs = [];
        for (const ev of rawEvs) {
          if (autoSafeMinor && isAutoSafeMinorEvent(ev)) {
            const safeChoice = pickSafeMinorEventChoice(ctx.run, ev);
            if (safeChoice) {
              resolveEventChoice(ctx.run, ctx.meta, gameData, ev, safeChoice, null);
              autoResolvedMinorCount += 1;
              if (ev.title) autoResolvedMinorTitles.push(ev.title);
              if (!Array.isArray(ctx.run.logs)) ctx.run.logs = [];
              ctx.run.logs.push({
                turn: ctx.run.turn || 1,
                age: ctx.run.age || 6,
                type: 'system',
                text: `【⏩ 智慧巡航】白色小事件「${ev.title || '日常插曲'}」已自動選擇安全項「${safeChoice.text || safeChoice.label || '穩健應對'}」。`,
              });
              continue;
            }
          }
          unhandledEvs.push(ev);
        }

        const hasVitalRed =
          Number(ctx.run.health) < 40 || Number(ctx.run.energy) < 30 || Number(ctx.run.mood) < 30;
        const hasExpPending = Boolean(
          ctx.run.expedition?.pendingPeril || ctx.run.expedition?.pendingDiscovery
        );
        const endedNow = !ctx.run.alive || Number(ctx.run.age) >= maxAge;

        if (unhandledEvs.length > 0) {
          pendingEvents = unhandledEvs;
          stoppedReason = 'event';
          break;
        }
        if (endedNow) {
          stoppedReason = !ctx.run.alive ? 'dead' : 'max_age';
          break;
        }
        if (completedNow.length > 0) {
          stoppedReason = 'legacy_completed';
          advanceToNextTurn(ctx.run, ctx.meta, gameData);
          break;
        }
        if (hasExpPending) {
          stoppedReason = 'expedition';
          break;
        }
        if (hasVitalRed) {
          stoppedReason = 'vital_red';
          advanceToNextTurn(ctx.run, ctx.meta, gameData);
          break;
        }
        const adv = advanceToNextTurn(ctx.run, ctx.meta, gameData);
        if (adv && adv.ended) {
          stoppedReason = !ctx.run.alive ? 'dead' : 'max_age';
          break;
        }
        if (Array.isArray(adv?.familyEvents) && adv.familyEvents.length > 0) {
          familyEvents = adv.familyEvents;
          stoppedReason = 'family_event';
          break;
        }
        if (adv?.needCareerChoice) {
          needCareerChoice = true;
          stoppedReason = 'career_choice';
          break;
        }
        if (ctx.run.geopoliticalCrisis && ctx.run.geopoliticalCrisis.active && !ctx.run.geopoliticalCrisis.handled) {
          stoppedReason = 'geopolitical';
          break;
        }
      }

      persist(['meta', 'run']);
      return {
        ok: true,
        turnsAdvanced,
        stoppedReason,
        pendingEvents,
        familyEvents,
        needCareerChoice,
        autoResolvedMinorCount,
        autoResolvedMinorTitles,
        completedBlueprints,
        lastSummary,
      };
    },
    getSkillMasterySummary() {
      return getSkillMasterySummary(ctx.run, ctx.meta, gameData);
    },
    getSkillMasteryPerks() {
      return getSkillMasteryPerks(ctx.run, gameData);
    },
    activateSkillUltimate(skillKey) {
      const res = activateSkillUltimate(ctx.run, ctx.meta, skillKey, gameData);
      if (res && res.ok) persist(['run', 'meta']);
      return res;
    },
    hireSkillTutor(tutorId) {
      const res = hireSkillTutor(ctx.run, ctx.meta, tutorId, gameData);
      if (res && res.ok) persist(['run', 'meta']);
      return res;
    },
    dismissSkillTutor(skillKey) {
      const res = dismissSkillTutor(ctx.run, skillKey, gameData);
      if (res && res.ok) persist(['run']);
      return res;
    },

    /* ---------- 社群 Mod 管理與熱套用 API ---------- */
    getModSummary() {
      const installed = asArray(ctx.installedMods);
      const activeMeta = gameData._activeModsMeta || {
        activeCount: installed.filter((m) => m && m.enabled !== false).length,
        activeIds: [],
        counts: { npcs: 0, traits: 0, events: 0, luxuries: 0 },
      };
      return {
        installed,
        activeCount: activeMeta.activeCount,
        activeIds: activeMeta.activeIds,
        counts: activeMeta.counts,
      };
    },
    async _reloadModsAndSync() {
      ctx.installedMods = await listInstalledMods();
      if (ctx.baseGameData) {
        applyActiveModsToGameData(gameData, ctx.baseGameData, ctx.installedMods);
      }
      const cleanup = sanitizeRunAgainstActiveGameData(ctx.run, gameData);
      // 自動同步啟用 Mod 中的 starter 詞條，並檢查已達齡的 Mod 角色結識
      if (Array.isArray(ctx.run.traits)) {
        for (const t of asArray(gameData.traits)) {
          if (t && t.isModContent && t.isStarter && !ctx.run.traits.includes(t.id)) {
            ctx.run.traits.push(t.id);
          }
        }
      }
      updateNpcMeetings(ctx.run, gameData, ctx.meta);
      persist(['run', 'meta']);
      return cleanup;
    },
    async installOfficialDemoMod() {
      const demo = createOfficialDemoMod();
      const res = await modsSavePackage(demo);
      if (!res.ok) return res;
      await actions._reloadModsAndSync();
      return { ok: true, pkg: res.pkg };
    },
    async importModJson(jsonText) {
      const checked = parseAndValidateModJson(jsonText);
      if (!checked.ok) return checked;
      const saved = await modsSavePackage(checked.pkg);
      if (!saved.ok) return saved;
      await actions._reloadModsAndSync();
      return { ok: true, pkg: saved.pkg };
    },
    async saveModPackage(rawPkg) {
      const saved = await modsSavePackage(rawPkg);
      if (!saved.ok) return saved;
      await actions._reloadModsAndSync();
      return { ok: true, pkg: saved.pkg };
    },
    async toggleModEnabled(modId, enabled) {
      const res = await modsSetEnabled(modId, enabled);
      if (!res.ok) return res;
      await actions._reloadModsAndSync();
      return { ok: true, pkg: res.pkg };
    },
    async reorderMod(modId, delta) {
      const res = await modsReorder(modId, delta);
      if (!res.ok) return res;
      await actions._reloadModsAndSync();
      return { ok: true };
    },
    async deleteMod(modId) {
      const res = await modsDeletePackage(modId);
      if (!res.ok) return res;
      await actions._reloadModsAndSync();
      return { ok: true };
    },
    exportModJson(modId) {
      const target = asArray(ctx.installedMods).find((m) => m && m.id === modId);
      if (!target) return { ok: false, reason: '找不到指定 Mod。' };
      return { ok: true, json: exportModToJsonString(target) };
    },
    getState: state,
    get gameData() {
      return gameData;
    },
  };

  return actions;
}

/* ------------------------------------------------------------------ */
/* 啟動                                                                */
/* ------------------------------------------------------------------ */

let store = null;

export function getStore() {
  return store;
}

const UI_ROOM_RETRY_MS = 3000;
const MAX_UI_LOAD_ATTEMPTS = 10;

async function mountRoomUI(storeRef, attempt = 0) {
  let mod = null;
  try {
    mod = await importOptional(UI_ROOM_FILE);
  } catch (err) {
    if (attempt === 0) {
      console.warn('[main] 暫時無法載入 ui_room.js（可能尚未建立），稍後重試。');
    } else {
      console.debug('[main] 重試載入 ui_room.js 失敗：', err && err.message ? err.message : err);
    }
  }
  const initRoomUI = mod && typeof mod.initRoomUI === 'function' ? mod.initRoomUI : null;
  if (!initRoomUI) {
    if (attempt + 1 >= MAX_UI_LOAD_ATTEMPTS) {
      console.warn('[main] 仍未取得 ui_room.js 的 initRoomUI，介面未掛載。');
      return;
    }
    setTimeout(() => {
      void mountRoomUI(storeRef, attempt + 1);
    }, UI_ROOM_RETRY_MS);
    return;
  }
  try {
    const mounted = initRoomUI({
      getState: storeRef.getState,
      gameData: storeRef.gameData,
      actions: storeRef.actions,
    });
    if (mounted && typeof mounted.catch === 'function') {
      await mounted.catch((err) => console.error('[main] initRoomUI 非同步錯誤：', err));
    }
  } catch (err) {
    console.error('[main] initRoomUI 執行失敗：', err);
  }
  notifyListeners(ctxRef.listeners, storeRef.getState());
}

let ctxRef = null;

async function boot() {
  let gameData;
  try {
    gameData = await loadGameData();
  } catch (err) {
    console.error('[main] 遊戲資料載入失敗：', err);
    const statusEl = typeof document !== 'undefined' ? document.getElementById('loading-status') : null;
    if (statusEl) statusEl.textContent = '遊戲資料載入失敗，請確認 data/*.json 是否存在。';
    return;
  }

  // 快照純淨原廠基底資料並套用已啟用的社群 Mod
  const baseGameData = snapshotBaseGameData(gameData);
  let installedMods = [];
  try {
    installedMods = await listInstalledMods();
    applyActiveModsToGameData(gameData, baseGameData, installedMods);
  } catch (err) {
    console.warn('[main] 載入已安裝 Mod 時發生異常（已安全降級為無印資料）：', err);
  }

  const meta = loadMeta();
  let run = loadRun();

  if (!run) {
    run = createInitialRun(meta, gameData);
    bootstrapRun(run, gameData, meta);
  } else {
    ensureLoadedRun(run, gameData, meta);
  }
  sanitizeRunAgainstActiveGameData(run, gameData);
  if (Array.isArray(run.traits)) {
    for (const t of asArray(gameData.traits)) {
      if (t && t.isModContent && t.isStarter && !run.traits.includes(t.id)) {
        run.traits.push(t.id);
      }
    }
  }
  updateNpcMeetings(run, gameData, meta);
  saveMeta(meta);
  saveRun(run);

  const ctx = { gameData, baseGameData, installedMods, meta, run, listeners: [] };
  ctxRef = ctx;
  const actions = buildActions(ctx);
  store = {
    get meta() {
      return ctx.meta;
    },
    get run() {
      return ctx.run;
    },
    gameData,
    actions,
    getState() {
      return { meta: ctx.meta, run: ctx.run };
    },
    subscribe(fn) {
      if (typeof fn !== 'function') return () => {};
      ctx.listeners.push(fn);
      return () => {
        const idx = ctx.listeners.indexOf(fn);
        if (idx >= 0) ctx.listeners.splice(idx, 1);
      };
    },
  };

  if (typeof window !== 'undefined') {
    window.RebirthLife = store;
  }

  await mountRoomUI(store);
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => void boot(), { once: true });
  } else {
    void boot();
  }
}
