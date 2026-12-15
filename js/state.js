/**
 * state.js — 單局狀態與跨周目 Meta 存檔管理 (localStorage)
 * 純 ES6 模組，零外部依賴。
 */

export const META_KEY = 'rebirth_meta_v1';
export const RUN_KEY = 'rebirth_run_v1';
export const SAVE_SLOTS_KEY = 'rebirth_slots_v1';
export const MANUAL_SLOT_COUNT = 5;

/* ------------------------------------------------------------------ */
/* localStorage 安全存取（即使被 mock / 不可用也不會拋錯）                */
/* ------------------------------------------------------------------ */

function getStorage() {
  try {
    const ls = typeof globalThis !== 'undefined' ? globalThis.localStorage : undefined;
    if (ls && typeof ls.getItem === 'function') return ls;
  } catch (e) {
    // 存取 localStorage 可能因安全政策而拋錯
  }
  return null;
}

function readJSON(key) {
  const ls = getStorage();
  if (!ls) return null;
  try {
    const raw = ls.getItem(key);
    if (raw === null || raw === undefined || raw === '') return null;
    return JSON.parse(raw);
  } catch (e) {
    console.warn(`[state] 讀取存檔失敗（${key}），已忽略損毀資料：`, e);
    return null;
  }
}

function writeJSON(key, value) {
  const ls = getStorage();
  if (!ls) {
    console.warn(`[state] localStorage 不可用，無法儲存 ${key}`);
    return false;
  }
  try {
    ls.setItem(key, JSON.stringify(value));
    return true;
  } catch (e) {
    console.warn(`[state] 儲存失敗（${key}）：`, e);
    return false;
  }
}

function removeKey(key) {
  const ls = getStorage();
  if (!ls) return;
  try {
    ls.removeItem(key);
  } catch (e) {
    console.warn(`[state] 刪除失敗（${key}）：`, e);
  }
}

/* ------------------------------------------------------------------ */
/* 工具                                                               */
/* ------------------------------------------------------------------ */

function isPlainObject(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

function cloneDeep(v) {
  if (v === undefined) return undefined;
  try {
    return JSON.parse(JSON.stringify(v));
  } catch (e) {
    return v;
  }
}

function uniqueStrings(arr) {
  return [...new Set((Array.isArray(arr) ? arr : []).filter((x) => typeof x === 'string' && x.length > 0))];
}

const VALID_PREFERENCE_AXES = ['study', 'work', 'art', 'social'];
function normalizeRunPreferences(raw) {
  const love = typeof raw?.love === 'string' && VALID_PREFERENCE_AXES.includes(raw.love) ? raw.love : null;
  let dislike = typeof raw?.dislike === 'string' && VALID_PREFERENCE_AXES.includes(raw.dislike) ? raw.dislike : null;
  if (love && dislike && love === dislike) dislike = null;
  return { love, dislike };
}

function freshCardUsedCells() {
  return { '1': [] };
}

/* ------------------------------------------------------------------ */
/* Meta（跨周目永久存檔，向後相容舊版）                                  */
/* ------------------------------------------------------------------ */

export function createDefaultMeta() {
  return {
    runCount: 1,
    cardMemory: {},
    unlockedTraits: [],
    discoveredActivities: [],
    peakSkills: {},
    npcFamiliarity: {},
    knownHistoryEvents: [],
    achievedEndings: [],
    // Batch 8–10 新增跨周目元敘事欄位
    scratchScars: {}, // { "eventId::choiceId": 1..3 }
    oracleFoilTickets: 1, // 先知金箔券
    unlockedEraRelics: [], // 已解鎖的超時代遺物 ID
    equippedEraRelics: [], // 時間背包已裝備的超時代遺物 ID（最多 3 件）
    survivedCrises: [], // 跨周目曾渡過的紅色死劫 ID（共 9 個）
    crisisCompanionNpcIds: [], // 曾共歷危機的 NPC ID（用於 38 歲過勞救援）
    unsentLetters: [], // 記憶聖殿：死亡中斷留下的未寄出遺信
    arkAnomalyLogs: [], // ARK-OS 異常日誌碎片 ID（共 6 段）
    achievements: [], // 12 枚成就徽章 ID
    rewrittenWorldProjects: [], // 跨周目曾完成的世界線干預專案 ID
    metNpcsEver: [], // 跨周目曾經認識的 NPC ID
    dejaVuTriggeredNpcs: [], // 跨周目已觸發既視感暗號的 NPC ID
    eraSurferTracks: [], // 跨周目曾啟用「時代造浪者」的歷史軌道
    zeroWorldlineUnlocked: false, // 是否已完成 74 歲 ARK-OS 校驗碼核對
    paradoxWarningsCount: 0, // 跨周目累計觸發悖論警告次數
    parentsReconciledEver: false, // 跨周目是否曾成功修復父母關係
    petCollection: [], // 跨周目曾經領養過的貓狗品種 ID
    grandmasterSeals: [], // Batch A：前世宗師印記（跨周目曾達 Lv.100 的技能鍵）
    familyArchive: createDefaultFamilyArchive(), // Batch C：跨周目家族與伴侶圖鑑
    // Batch D：輪迴記憶點、出身解鎖、挑戰通關、34 張結局 CG 圖鑑與編年史典藏館
    karmaPoints: 0,
    unlockedOrigins: ['origin_classic', 'origin_humble'],
    completedChallenges: [],
    unlockedEndingCgs: [],
    chronicleHall: [],
    // Batch E：首周目導覽與介面偏好
    tutorialDone: false,
    uiPrefs: {
      particlesEnabled: true,
      onboardingShown: false,
      quickResolve: false,
      autoSafeMinorEvents: false,
    },
    completedLegacyBlueprints: [],
    // 1B：近兩局已觸發隨機事件記憶（跨周目降權防重複）
    recentRandomEventIds: [],
    // 2B：跨周目持久化 3 組時間背包陣型
    savedBackpackPresets: [null, null, null],
    // 核心 NPC 命運死劫：跨周目宿命記憶與逆命救贖紀錄
    knownNpcCrises: [],
    rescuedNpcCrises: []
  };
}

export function createDefaultFamilyArchive() {
  return {
    marriedNpcIds: [],
    childrenRaisedCount: 0,
    prodigyChildrenCount: 0,
    highestWeddingTier: null,
  };
}

const WEDDING_TIER_RANK = {
  registry: 1,
  hotel: 2,
  luxury_estate: 3,
  private_island: 4,
};

function normalizeFamilyArchive(raw) {
  const def = createDefaultFamilyArchive();
  if (!isPlainObject(raw)) return def;
  const tier = typeof raw.highestWeddingTier === 'string' && WEDDING_TIER_RANK[raw.highestWeddingTier]
    ? raw.highestWeddingTier
    : null;
  const raised = Number(raw.childrenRaisedCount);
  const prodigy = Number(raw.prodigyChildrenCount);
  return {
    marriedNpcIds: uniqueStrings(raw.marriedNpcIds),
    childrenRaisedCount: Number.isFinite(raised) && raised >= 0 ? Math.floor(raised) : 0,
    prodigyChildrenCount: Number.isFinite(prodigy) && prodigy >= 0 ? Math.floor(prodigy) : 0,
    highestWeddingTier: tier,
  };
}

function normalizeScratchScars(raw) {
  if (!isPlainObject(raw)) return {};
  const out = {};
  for (const [k, v] of Object.entries(raw)) {
    const n = Math.floor(Number(v));
    if (k && Number.isFinite(n) && n > 0) {
      out[k] = Math.min(3, n);
    }
  }
  return out;
}

function normalizeUnsentLetters(raw) {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item) => isPlainObject(item) && typeof item.npcId === 'string')
    .map((item) => ({
      id: typeof item.id === 'string' && item.id ? item.id : `letter_${item.npcId}_${item.deathAge || 30}`,
      npcId: item.npcId,
      npcName: String(item.npcName || item.npcId),
      deathAge: Number.isFinite(Number(item.deathAge)) ? Number(item.deathAge) : 30,
      crisisId: typeof item.crisisId === 'string' ? item.crisisId : '',
      crisisTitle: String(item.crisisTitle || '突發危機'),
      letterText: String(item.letterText || ''),
      createdAtRun: Number.isFinite(Number(item.createdAtRun)) ? Math.floor(Number(item.createdAtRun)) : 1,
      fulfilled: Boolean(item.fulfilled),
      fulfilledAtRun: Number.isFinite(Number(item.fulfilledAtRun)) ? Math.floor(Number(item.fulfilledAtRun)) : null,
      memorialTitle: typeof item.memorialTitle === 'string' ? item.memorialTitle : ''
    }));
}

export function normalizeMeta(raw) {
  const defaults = createDefaultMeta();
  if (!isPlainObject(raw)) return defaults;

  const meta = { ...defaults, ...cloneDeep(raw) };

  const rc = Number(meta.runCount);
  meta.runCount = Number.isFinite(rc) && rc >= 1 ? Math.floor(rc) : 1;
  meta.cardMemory = isPlainObject(meta.cardMemory) ? meta.cardMemory : {};
  meta.peakSkills = isPlainObject(meta.peakSkills) ? meta.peakSkills : {};
  meta.npcFamiliarity = isPlainObject(meta.npcFamiliarity) ? meta.npcFamiliarity : {};
  meta.unlockedTraits = uniqueStrings(meta.unlockedTraits);
  meta.discoveredActivities = uniqueStrings(meta.discoveredActivities);
  meta.knownHistoryEvents = uniqueStrings(meta.knownHistoryEvents);
  meta.achievedEndings = uniqueStrings(meta.achievedEndings);

  // 新增跨周目欄位向後相容標準化
  meta.scratchScars = normalizeScratchScars(meta.scratchScars);
  const tickets = Number(meta.oracleFoilTickets);
  meta.oracleFoilTickets = Number.isFinite(tickets) && tickets >= 0 ? Math.floor(tickets) : 1;
  meta.unlockedEraRelics = uniqueStrings(meta.unlockedEraRelics);
  meta.equippedEraRelics = uniqueStrings(meta.equippedEraRelics)
    .filter((id) => meta.unlockedEraRelics.includes(id))
    .slice(0, 3);
  meta.survivedCrises = uniqueStrings(meta.survivedCrises);
  meta.crisisCompanionNpcIds = uniqueStrings(meta.crisisCompanionNpcIds);
  meta.unsentLetters = normalizeUnsentLetters(meta.unsentLetters);
  meta.arkAnomalyLogs = uniqueStrings(meta.arkAnomalyLogs);
  meta.achievements = uniqueStrings(meta.achievements);
  meta.rewrittenWorldProjects = uniqueStrings(meta.rewrittenWorldProjects);
  meta.metNpcsEver = uniqueStrings([
    ...uniqueStrings(meta.metNpcsEver),
    ...Object.keys(meta.npcFamiliarity).filter((id) => Number(meta.npcFamiliarity[id]) > 0)
  ]);
  meta.dejaVuTriggeredNpcs = uniqueStrings(meta.dejaVuTriggeredNpcs);
  meta.eraSurferTracks = uniqueStrings(meta.eraSurferTracks);
  meta.zeroWorldlineUnlocked = Boolean(meta.zeroWorldlineUnlocked);
  const pw = Number(meta.paradoxWarningsCount);
  meta.paradoxWarningsCount = Number.isFinite(pw) && pw >= 0 ? Math.floor(pw) : 0;
  meta.parentsReconciledEver = Boolean(meta.parentsReconciledEver);
  meta.petCollection = uniqueStrings(meta.petCollection);
  meta.grandmasterSeals = uniqueStrings(meta.grandmasterSeals).filter((k) =>
    ['study', 'work', 'invest', 'social', 'art'].includes(k)
  );
  meta.familyArchive = normalizeFamilyArchive(meta.familyArchive);

  // Batch D：輪迴記憶點、出身、挑戰與 34 張 CG 圖鑑向後相容正規化
  const rawKarma = raw.karmaPoints;
  if (Number.isFinite(Number(rawKarma)) && Number(rawKarma) >= 0) {
    meta.karmaPoints = Math.floor(Number(rawKarma));
  } else {
    // 舊存檔首次升級：依歷史周目、成就與已達成結局追補輪迴記憶點
    const retroRuns = Math.max(0, meta.runCount - 1) * 60;
    const retroAch = meta.achievements.length * 30;
    const retroEnd = meta.achievedEndings.length * 50;
    meta.karmaPoints = retroRuns + retroAch + retroEnd;
  }
  meta.unlockedOrigins = uniqueStrings([
    'origin_classic',
    'origin_humble',
    ...uniqueStrings(meta.unlockedOrigins)
  ]);
  meta.completedChallenges = uniqueStrings(meta.completedChallenges);
  meta.unlockedEndingCgs = uniqueStrings(meta.unlockedEndingCgs);
  meta.chronicleHall = Array.isArray(meta.chronicleHall)
    ? meta.chronicleHall.filter((e) => isPlainObject(e)).slice(0, 8)
    : [];
  meta.tutorialDone = Boolean(meta.tutorialDone);
  meta.uiPrefs = {
    particlesEnabled: isPlainObject(meta.uiPrefs) ? meta.uiPrefs.particlesEnabled !== false : true,
    onboardingShown: isPlainObject(meta.uiPrefs) ? Boolean(meta.uiPrefs.onboardingShown) : false,
    quickResolve: isPlainObject(meta.uiPrefs) ? Boolean(meta.uiPrefs.quickResolve) : false,
    autoSafeMinorEvents: isPlainObject(meta.uiPrefs) ? Boolean(meta.uiPrefs.autoSafeMinorEvents) : false,
  };
  meta.completedLegacyBlueprints = uniqueStrings(meta.completedLegacyBlueprints);
  meta.recentRandomEventIds = uniqueStrings(meta.recentRandomEventIds).slice(-120);
  meta.savedBackpackPresets = normalizeBackpackPresets(meta.savedBackpackPresets);
  meta.knownNpcCrises = uniqueStrings(meta.knownNpcCrises);
  meta.rescuedNpcCrises = uniqueStrings(meta.rescuedNpcCrises);

  return meta;
}

export function loadMeta() {
  return normalizeMeta(readJSON(META_KEY));
}

export function saveMeta(meta) {
  return writeJSON(META_KEY, normalizeMeta(meta));
}

/* ------------------------------------------------------------------ */
/* Run（單局存檔，向後相容舊版）                                         */
/* ------------------------------------------------------------------ */

export function createDefaultParentsState() {
  return {
    disabled: false,
    harmony: 30,
    omenSeen: 0,
    accompanyTurns: 0,
    accompanyAfterReconcile: 0,
    lastAccompanyTurn: 0,
    neglectTurns: 0,
    neglectWarned: false,
    rootCauseFound: false,
    repairStage: 0,
    reconciled: false,
    divorced: false,
    fatherAlive: true,
    motherAlive: true,
    fatherDeathAge: null,
    motherDeathAge: null,
    diedByNeglect: false,
    peacefulDad: false,
    peacefulMom: false,
    harmonyLegacy: false
  };
}

function normalizeParentsState(raw) {
  const defaults = createDefaultParentsState();
  if (!isPlainObject(raw)) return defaults;
  const p = { ...defaults, ...cloneDeep(raw) };
  p.disabled = Boolean(p.disabled);
  p.harmony = Math.max(0, Math.min(100, Number.isFinite(Number(p.harmony)) ? Math.round(Number(p.harmony)) : 30));
  p.omenSeen = Math.max(0, Number.isFinite(Number(p.omenSeen)) ? Math.floor(Number(p.omenSeen)) : 0);
  p.accompanyTurns = Math.max(0, Number.isFinite(Number(p.accompanyTurns)) ? Math.floor(Number(p.accompanyTurns)) : 0);
  p.accompanyAfterReconcile = Math.max(0, Number.isFinite(Number(p.accompanyAfterReconcile)) ? Math.floor(Number(p.accompanyAfterReconcile)) : 0);
  p.lastAccompanyTurn = Math.max(0, Number.isFinite(Number(p.lastAccompanyTurn)) ? Math.floor(Number(p.lastAccompanyTurn)) : 0);
  p.neglectTurns = Math.max(0, Number.isFinite(Number(p.neglectTurns)) ? Math.floor(Number(p.neglectTurns)) : 0);
  p.neglectWarned = Boolean(p.neglectWarned);
  p.rootCauseFound = Boolean(p.rootCauseFound);
  p.repairStage = Math.max(0, Math.min(3, Number.isFinite(Number(p.repairStage)) ? Math.floor(Number(p.repairStage)) : 0));
  p.reconciled = Boolean(p.reconciled);
  p.divorced = Boolean(p.divorced);
  p.fatherAlive = typeof p.fatherAlive === 'boolean' ? p.fatherAlive : true;
  p.motherAlive = typeof p.motherAlive === 'boolean' ? p.motherAlive : true;
  p.fatherDeathAge = Number.isFinite(Number(p.fatherDeathAge)) ? Number(p.fatherDeathAge) : null;
  p.motherDeathAge = Number.isFinite(Number(p.motherDeathAge)) ? Number(p.motherDeathAge) : null;
  p.diedByNeglect = Boolean(p.diedByNeglect);
  p.peacefulDad = Boolean(p.peacefulDad);
  p.peacefulMom = Boolean(p.peacefulMom);
  p.harmonyLegacy = Boolean(p.harmonyLegacy);
  return p;
}

export function createDefaultMarriageState() {
  return {
    stage: 'single', // 'single' | 'dating' | 'engaged' | 'married' | 'divorced' | 'widowed'
    spouseId: null,
    engagedAge: null,
    marriedAge: null,
    weddingTier: null,
    anniversaryCount: 0,
    jealousyResolved: false,
    divorceCount: 0,
    spouseBuffActive: true,
    secretPartners: [],
  };
}

function normalizeMarriageState(raw) {
  const def = createDefaultMarriageState();
  if (!isPlainObject(raw)) return def;
  const m = { ...def, ...cloneDeep(raw) };
  const validStages = ['single', 'dating', 'engaged', 'married', 'divorced', 'widowed'];
  m.stage = validStages.includes(m.stage) ? m.stage : 'single';
  m.spouseId = typeof m.spouseId === 'string' && m.spouseId ? m.spouseId : null;
  m.engagedAge = Number.isFinite(Number(m.engagedAge)) ? Number(m.engagedAge) : null;
  m.marriedAge = Number.isFinite(Number(m.marriedAge)) ? Number(m.marriedAge) : null;
  m.weddingTier = typeof m.weddingTier === 'string' && WEDDING_TIER_RANK[m.weddingTier] ? m.weddingTier : null;
  m.anniversaryCount = Number.isFinite(Number(m.anniversaryCount)) && Number(m.anniversaryCount) >= 0
    ? Math.floor(Number(m.anniversaryCount))
    : 0;
  m.jealousyResolved = Boolean(m.jealousyResolved);
  m.divorceCount = Number.isFinite(Number(m.divorceCount)) && Number(m.divorceCount) >= 0
    ? Math.floor(Number(m.divorceCount))
    : 0;
  m.spouseBuffActive = m.spouseBuffActive !== false;
  m.secretPartners = Array.isArray(m.secretPartners)
    ? m.secretPartners
        .filter((p) => isPlainObject(p) && typeof p.npcId === 'string' && p.npcId)
        .slice(0, 3)
        .map((p) => ({
          npcId: p.npcId,
          assignedEstateId: typeof p.assignedEstateId === 'string' && p.assignedEstateId ? p.assignedEstateId : null,
          loyalty: Math.max(0, Math.min(100, Number.isFinite(Number(p.loyalty)) ? Math.round(Number(p.loyalty)) : 70)),
          addedAge: Number.isFinite(Number(p.addedAge)) ? Number(p.addedAge) : 30,
          exposureStrikes: Number.isFinite(Number(p.exposureStrikes)) ? Math.max(0, Math.floor(Number(p.exposureStrikes))) : 0,
        }))
    : [];
  return m;
}

function normalizeChildren(raw) {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((c) => isPlainObject(c) && typeof c.id === 'string' && c.id)
    .slice(0, 2)
    .map((c, idx) => ({
      id: c.id || `child_${idx + 1}`,
      name: String(c.name || `孩子${idx + 1}`),
      gender: c.gender === 'M' ? 'M' : 'F',
      bornAge: Number.isFinite(Number(c.bornAge)) ? Number(c.bornAge) : 28,
      age: Math.max(0, Number.isFinite(Number(c.age)) ? Math.floor(Number(c.age)) : 0),
      isAdopted: Boolean(c.isAdopted),
      talentSkill: ['study', 'work', 'invest', 'social', 'art'].includes(c.talentSkill) ? c.talentSkill : 'study',
      talentScore: Math.max(0, Math.min(100, Number.isFinite(Number(c.talentScore)) ? Math.round(Number(c.talentScore)) : 25)),
      bond: Math.max(0, Math.min(100, Number.isFinite(Number(c.bond)) ? Math.round(Number(c.bond)) : 60)),
      nannyOutsourced: Boolean(c.nannyOutsourced),
      milestonesDone: uniqueStrings(c.milestonesDone),
      careerTitle: typeof c.careerTitle === 'string' && c.careerTitle ? c.careerTitle : null,
      isProdigy: Boolean(c.isProdigy),
      familyOfficeSeat: Boolean(c.familyOfficeSeat),
      legacyActive: Boolean(c.legacyActive),
    }));
}

export function createDefaultMarketState() {
  const mkIdx = () => ({ price: 100, prevPrice: 100, history: [100] });
  return {
    indices: {
      mkt_compute: mkIdx(),
      mkt_finance: mkIdx(),
      mkt_biotech: mkIdx(),
      mkt_culture: mkIdx(),
    },
    positions: {},
    shorts: {},
    realizedPnl: 0,
    totalDividend: 0,
    oracleAlerts: [],
    tradeCount: 0,
  };
}

function normalizeMarketState(raw) {
  const def = createDefaultMarketState();
  if (!isPlainObject(raw)) return def;
  const out = createDefaultMarketState();
  if (isPlainObject(raw.indices)) {
    for (const id of Object.keys(def.indices)) {
      const src = raw.indices[id];
      if (!isPlainObject(src)) continue;
      const price = Number.isFinite(Number(src.price)) && Number(src.price) > 0 ? Number(src.price) : 100;
      const prevPrice = Number.isFinite(Number(src.prevPrice)) && Number(src.prevPrice) > 0 ? Number(src.prevPrice) : price;
      const history = Array.isArray(src.history) && src.history.length > 0
        ? src.history.map((v) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : 100)).slice(-16)
        : [price];
      out.indices[id] = { price, prevPrice, history };
    }
  }
  if (isPlainObject(raw.positions)) {
    for (const [id, pos] of Object.entries(raw.positions)) {
      if (!isPlainObject(pos)) continue;
      const shares = Number(pos.shares);
      const avgCost = Number(pos.avgCost);
      if (Number.isFinite(shares) && shares > 0 && Number.isFinite(avgCost) && avgCost > 0) {
        out.positions[id] = { shares: Number(shares.toFixed(4)), avgCost: Number(avgCost.toFixed(2)) };
      }
    }
  }
  if (isPlainObject(raw.shorts)) {
    for (const [id, sh] of Object.entries(raw.shorts)) {
      if (!isPlainObject(sh)) continue;
      const shares = Number(sh.shares);
      const entryPrice = Number(sh.entryPrice);
      const margin = Number(sh.margin);
      if (Number.isFinite(shares) && shares > 0 && Number.isFinite(entryPrice) && entryPrice > 0) {
        out.shorts[id] = {
          shares: Number(shares.toFixed(4)),
          entryPrice: Number(entryPrice.toFixed(2)),
          margin: Number.isFinite(margin) && margin > 0 ? Math.round(margin) : Math.round(shares * entryPrice),
        };
      }
    }
  }
  out.realizedPnl = Number.isFinite(Number(raw.realizedPnl)) ? Math.round(Number(raw.realizedPnl)) : 0;
  out.totalDividend = Number.isFinite(Number(raw.totalDividend)) ? Math.round(Number(raw.totalDividend)) : 0;
  out.oracleAlerts = Array.isArray(raw.oracleAlerts) ? raw.oracleAlerts.filter((a) => isPlainObject(a)).slice(0, 6) : [];
  out.tradeCount = Number.isFinite(Number(raw.tradeCount)) && Number(raw.tradeCount) >= 0 ? Math.floor(Number(raw.tradeCount)) : 0;
  return out;
}

function normalizeCompanyState(raw) {
  if (!isPlainObject(raw) || typeof raw.sectorId !== 'string' || !raw.sectorId) return null;
  const stage = Math.max(1, Math.min(5, Math.floor(Number(raw.stage) || 1)));
  const valuation = Math.max(50000, Math.round(Number(raw.valuation) || 500000));
  const ownership = Math.max(10, Math.min(100, Number(raw.ownership) || 100));
  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id : `comp_${Date.now()}`,
    name: String(raw.name || '我的新創公司').slice(0, 24),
    sectorId: raw.sectorId,
    linkedIndexId: typeof raw.linkedIndexId === 'string' && raw.linkedIndexId ? raw.linkedIndexId : 'mkt_compute',
    foundedAge: Number.isFinite(Number(raw.foundedAge)) ? Number(raw.foundedAge) : 22,
    stage,
    valuation,
    ownership,
    cashFlow: Number.isFinite(Number(raw.cashFlow)) ? Math.round(Number(raw.cashFlow)) : 0,
    delegatedCeo: Boolean(raw.delegatedCeo),
    ipoCompleted: Boolean(raw.ipoCompleted),
    ipoAge: Number.isFinite(Number(raw.ipoAge)) ? Number(raw.ipoAge) : null,
    cofounderNpcId: typeof raw.cofounderNpcId === 'string' && raw.cofounderNpcId ? raw.cofounderNpcId : null,
    successorChildId: typeof raw.successorChildId === 'string' && raw.successorChildId ? raw.successorChildId : null,
    neglectTurns: Number.isFinite(Number(raw.neglectTurns)) && Number(raw.neglectTurns) >= 0 ? Math.floor(Number(raw.neglectTurns)) : 0,
    totalDividends: Number.isFinite(Number(raw.totalDividends)) && Number(raw.totalDividends) >= 0 ? Math.round(Number(raw.totalDividends)) : 0,
    restructured: Boolean(raw.restructured),
  };
}

export function createDefaultChronicleState() {
  return {
    snapshots: [],
    highlights: [],
    peakMoney: 500,
    peakNetWorth: 500,
    companyFoundedAge: null,
    companyIpoAge: null,
  };
}

function normalizeChronicleState(raw) {
  const def = createDefaultChronicleState();
  if (!isPlainObject(raw)) return def;
  return {
    snapshots: Array.isArray(raw.snapshots) ? raw.snapshots.filter((s) => isPlainObject(s)).slice(-45) : [],
    highlights: Array.isArray(raw.highlights) ? raw.highlights.filter((h) => isPlainObject(h)).slice(-40) : [],
    peakMoney: Number.isFinite(Number(raw.peakMoney)) ? Math.max(0, Math.round(Number(raw.peakMoney))) : 500,
    peakNetWorth: Number.isFinite(Number(raw.peakNetWorth)) ? Math.max(0, Math.round(Number(raw.peakNetWorth))) : 500,
    companyFoundedAge: Number.isFinite(Number(raw.companyFoundedAge)) ? Number(raw.companyFoundedAge) : null,
    companyIpoAge: Number.isFinite(Number(raw.companyIpoAge)) ? Number(raw.companyIpoAge) : null,
  };
}

export function createDefaultOriginConfig() {
  return {
    originId: 'origin_classic',
    challengeIds: [],
  };
}

function normalizeOriginConfig(raw) {
  if (!isPlainObject(raw)) return createDefaultOriginConfig();
  const narrativeMode = Boolean(raw.narrativeMode);
  return {
    originId: typeof raw.originId === 'string' && raw.originId ? raw.originId : 'origin_classic',
    challengeIds: narrativeMode ? [] : uniqueStrings(raw.challengeIds).slice(0, 6),
    narrativeMode,
  };
}

export function createDefaultRoomDecorState() {
  return {
    unlockedIds: [],
    equippedIds: [],
  };
}

function normalizeRoomDecorState(raw) {
  if (!isPlainObject(raw)) return createDefaultRoomDecorState();
  return {
    unlockedIds: uniqueStrings(raw.unlockedIds),
    equippedIds: uniqueStrings(raw.equippedIds).slice(0, 6),
  };
}

export function createDefaultAwakenedTrackers() {
  return {
    highHealthStreak: 0,
    profitableMarketTrades: 0,
    greatSuccessCount: 0,
  };
}

function normalizeAwakenedTrackers(raw) {
  const def = createDefaultAwakenedTrackers();
  if (!isPlainObject(raw)) return def;
  return {
    highHealthStreak: Math.max(0, Math.floor(Number(raw.highHealthStreak) || 0)),
    profitableMarketTrades: Math.max(0, Math.floor(Number(raw.profitableMarketTrades) || 0)),
    greatSuccessCount: Math.max(0, Math.floor(Number(raw.greatSuccessCount) || 0)),
  };
}

export function createDefaultGeopoliticalCrisisState() {
  return {
    triggered: false,
    resolved: false,
    choiceId: null,
    triggeredAge: null,
    pendingModal: false,
  };
}

export function createDefaultWindfallTrackState() {
  return {
    stage: 0,
    completedIds: [],
    prep: null,
    prepCompletedIds: [],
  };
}

function normalizeWindfallTrackState(raw) {
  const def = createDefaultWindfallTrackState();
  if (!isPlainObject(raw)) return def;
  let prep = null;
  if (isPlainObject(raw.prep) && typeof raw.prep.targetEventId === 'string' && raw.prep.targetEventId) {
    prep = {
      targetEventId: raw.prep.targetEventId,
      name: String(raw.prep.name || '資本籌備').slice(0, 32),
      turnsRemaining: Math.max(0, Math.floor(Number(raw.prep.turnsRemaining) || 0)),
      totalTurns: Math.max(1, Math.floor(Number(raw.prep.totalTurns) || 2)),
      lockCells: Math.max(0, Math.min(12, Math.floor(Number(raw.prep.lockCells) || 6))),
    };
    if (prep.turnsRemaining <= 0) prep = null;
  }
  return {
    stage: Math.max(0, Math.floor(Number(raw.stage) || 0)),
    completedIds: uniqueStrings(raw.completedIds),
    prep,
    prepCompletedIds: uniqueStrings(raw.prepCompletedIds),
  };
}

function normalizeGeopoliticalCrisisState(raw) {
  const def = createDefaultGeopoliticalCrisisState();
  if (!isPlainObject(raw)) return def;
  return {
    triggered: Boolean(raw.triggered),
    resolved: Boolean(raw.resolved),
    choiceId: typeof raw.choiceId === 'string' && raw.choiceId ? raw.choiceId : null,
    triggeredAge: Number.isFinite(Number(raw.triggeredAge)) ? Number(raw.triggeredAge) : null,
    pendingModal: Boolean(raw.pendingModal),
  };
}

function normalizeBackpackPresets(raw) {
  const slots = [null, null, null];
  if (!Array.isArray(raw)) return slots;
  for (let i = 0; i < 3; i++) {
    const item = raw[i];
    if (isPlainObject(item) && Array.isArray(item.blocks)) {
      slots[i] = {
        name: String(item.name || `陣型 ${i + 1}`).slice(0, 16),
        savedAtAge: Number.isFinite(Number(item.savedAtAge)) ? Number(item.savedAtAge) : 6,
        blocks: cloneDeep(item.blocks).slice(0, 24),
      };
    }
  }
  return slots;
}

export function normalizeRun(raw) {
  if (!isPlainObject(raw)) return null;
  if (!isPlainObject(raw.wealth)) {
    raw.wealth = { staffIds: [], luxuryIds: [], worldProjectIds: [], celebrityCooldowns: {}, partnerSeats: { cio: null, cho: null, cco: null } };
  }
  if (!isPlainObject(raw.wealth.partnerSeats)) {
    raw.wealth.partnerSeats = { cio: null, cho: null, cco: null };
  }
  if (!Number.isFinite(Number(raw.worldlineDrift))) raw.worldlineDrift = 0;
  if (typeof raw.paradoxWarningTriggered !== 'boolean') raw.paradoxWarningTriggered = false;
  if (!isPlainObject(raw.trackStreaks)) {
    raw.trackStreaks = { compute: 0, finance: 0, biotech: 0, culture: 0 };
  }
  if (!Array.isArray(raw.eraSurferTracks)) raw.eraSurferTracks = [];
  if (!isPlainObject(raw.twinCalamityFlags)) {
    raw.twinCalamityFlags = {
      age24History: false,
      age24Crisis: false,
      age38History: false,
      age38Crisis: false,
      awarded24: false,
      awarded38: false,
      insightCards: 0
    };
  }
  if (!Array.isArray(raw.dejaVuShownThisRun)) raw.dejaVuShownThisRun = [];
  if (typeof raw.overworkRescueSmsSent !== 'boolean') raw.overworkRescueSmsSent = false;
  if (raw.overworkRescueNpcId === undefined) raw.overworkRescueNpcId = null;
  if (!Array.isArray(raw.fulfilledLettersThisRun)) raw.fulfilledLettersThisRun = [];
  if (typeof raw.arkTruthVerified !== 'boolean') raw.arkTruthVerified = false;
  if (!Array.isArray(raw.survivedCrisesThisRun)) raw.survivedCrisesThisRun = [];
  if (!isPlainObject(raw.npcCrises)) {
    raw.npcCrises = { triggeredIds: [], warnedIds: [], rescuedIds: [], deceasedIds: [] };
  } else {
    raw.npcCrises.triggeredIds = uniqueStrings(raw.npcCrises.triggeredIds);
    raw.npcCrises.warnedIds = uniqueStrings(raw.npcCrises.warnedIds);
    raw.npcCrises.rescuedIds = uniqueStrings(raw.npcCrises.rescuedIds);
    raw.npcCrises.deceasedIds = uniqueStrings(raw.npcCrises.deceasedIds);
  }
  if (!Number.isFinite(Number(raw.usedOracleFoilThisRun))) raw.usedOracleFoilThisRun = 0;
  raw.parents = normalizeParentsState(raw.parents);
  raw.marriage = normalizeMarriageState(raw.marriage);
  raw.children = normalizeChildren(raw.children);
  raw.market = normalizeMarketState(raw.market);
  raw.company = normalizeCompanyState(raw.company);
  raw.chronicle = normalizeChronicleState(raw.chronicle);
  raw.originConfig = normalizeOriginConfig(raw.originConfig);
  // 需求三：漫遊敘事模式（與高難度挑戰契約互斥）
  if (typeof raw.narrativeMode !== 'boolean') {
    raw.narrativeMode = Boolean(raw.originConfig.narrativeMode);
  }
  if (raw.narrativeMode) {
    raw.originConfig.narrativeMode = true;
    raw.originConfig.challengeIds = [];
  } else {
    raw.originConfig.narrativeMode = false;
  }
  // 需求二：系統里程碑非侵入解鎖微提示紀錄
  if (!Array.isArray(raw.unlockedFeatureNotified)) raw.unlockedFeatureNotified = [];
  if (!Array.isArray(raw.recentUnlocks)) raw.recentUnlocks = [];
  // 需求六：高周目 ARK-OS 觀測異常度與動態反制干擾狀態
  if (!Number.isFinite(Number(raw.anomalyHeat))) raw.anomalyHeat = 0;
  if (!isPlainObject(raw.arkCardShuffles)) raw.arkCardShuffles = {};
  if (!isPlainObject(raw.arkGlitchedCells)) raw.arkGlitchedCells = {};
  if (!isPlainObject(raw.arkGlitchNotice)) raw.arkGlitchNotice = null;
  if (!Number.isFinite(Number(raw.arkInterferenceCount))) raw.arkInterferenceCount = 0;
  if (!Number.isFinite(Number(raw.arkInterferenceSurvivedCount))) raw.arkInterferenceSurvivedCount = 0;
  // Batch E：主角名稱、覺醒特質、地緣危機、房間裝飾、訪客與 3 組背包陣型
  raw.playerName = typeof raw.playerName === 'string' && raw.playerName.trim() ? raw.playerName.trim().slice(0, 16) : '林晨';
  const LEGACY_AWAKENED_MAP = {
    trait_iron_body: 'awaken_iron_body',
    trait_fast_learner: 'awaken_fast_learner',
    trait_artist_soul: 'awaken_artist_soul',
    trait_golden_muse: 'awaken_golden_muse',
    trait_oracle_mind: 'awaken_oracle_mind',
    trait_lucky_star: 'awaken_lucky_star',
    trait_blank_observer: 'awaken_blank_observer',
    trait_frame_bound: 'awaken_frame_bound',
    trait_workaholic_king: 'awaken_workaholic_king',
  };
  raw.awakenedTraits = uniqueStrings(
    (Array.isArray(raw.awakenedTraits) ? raw.awakenedTraits : []).map((id) => LEGACY_AWAKENED_MAP[id] || id)
  );
  if (Array.isArray(raw.equippedTraitIds)) {
    raw.equippedTraitIds = uniqueStrings(raw.equippedTraitIds);
  } else {
    raw.equippedTraitIds = null;
  }
  raw.awakenedTrackers = normalizeAwakenedTrackers(raw.awakenedTrackers);
  raw.geopoliticalCrisis = normalizeGeopoliticalCrisisState(raw.geopoliticalCrisis);
  raw.windfallTrack = normalizeWindfallTrackState(raw.windfallTrack);
  raw.roomDecor = normalizeRoomDecorState(raw.roomDecor);
  raw.roomVisitors = Array.isArray(raw.roomVisitors)
    ? raw.roomVisitors.filter((v) => isPlainObject(v) && typeof v.id === 'string').slice(0, 3)
    : [];
  raw.backpackPresets = normalizeBackpackPresets(raw.backpackPresets);
  raw.turnsSinceRandomEvent = Number.isFinite(Number(raw.turnsSinceRandomEvent))
    ? Math.max(0, Math.floor(Number(raw.turnsSinceRandomEvent)))
    : 0;
  // Batch F：三維實戰重平衡與破百上限遙測紀錄
  if (!isPlainObject(raw.vitalsStats)) {
    raw.vitalsStats = {
      overloadTurns: 0,
      lowEnergyTurns: 0,
      lowMoodTurns: 0,
      lowHealthTurns: 0,
      hospitalizations: 0,
      peakHealth: Number(raw.health) || 100,
      peakEnergy: Number(raw.energy) || 100,
      peakMood: Number(raw.mood) || 80,
      lastOverloadLabel: '',
    };
  }
  // Batch G：探險與考古路線＋6 大傳世遺物狀態正規化
  if (!isPlainObject(raw.expedition)) {
    raw.expedition = {
      active: null,
      completedRoutes: [],
      ownedRelics: [],
      equippedRelics: [],
      soldRelics: [],
      pendingPeril: null,
      pendingDiscovery: null,
      antiquesTotalEarned: 0,
      totalExpeditionsStarted: 0,
      totalRetreats: 0,
      timeRewindLeft: 0,
      timeRewindUsed: 0,
      tidalEdgeSaveYear: -1,
      lastTurnSnapshot: null,
    };
  } else {
    if (!Array.isArray(raw.expedition.completedRoutes)) raw.expedition.completedRoutes = [];
    if (!Array.isArray(raw.expedition.ownedRelics)) raw.expedition.ownedRelics = [];
    if (!Array.isArray(raw.expedition.equippedRelics)) raw.expedition.equippedRelics = [];
    if (!Array.isArray(raw.expedition.soldRelics)) raw.expedition.soldRelics = [];
  }
  if (!Array.isArray(raw.unlockedCohorts)) raw.unlockedCohorts = [];
  if (!Number.isFinite(Number(raw.charityCount))) raw.charityCount = 0;
  if (!isPlainObject(raw.pets)) {
    raw.pets = {
      owned: [],
      nextSeq: 1,
      totalAdopted: 0,
      totalNaturalPassed: 0,
      totalNeglectDeaths: 0
    };
  } else {
    if (!Array.isArray(raw.pets.owned)) raw.pets.owned = [];
    if (!Number.isFinite(Number(raw.pets.nextSeq))) raw.pets.nextSeq = raw.pets.owned.length + 1;
    if (!Number.isFinite(Number(raw.pets.totalAdopted))) raw.pets.totalAdopted = raw.pets.owned.length;
    if (!Number.isFinite(Number(raw.pets.totalNaturalPassed))) raw.pets.totalNaturalPassed = 0;
    if (!Number.isFinite(Number(raw.pets.totalNeglectDeaths))) raw.pets.totalNeglectDeaths = 0;
  }
  // 選項 A：舊存檔移除已廢棄的 4 項性格屬性，維持向後相容不報錯
  if ('personality' in raw) {
    delete raw.personality;
  }
  // 5 維核心屬性正規化：清掉舊版 NPC 方塊寫入的幽靈屬性鍵，僅保留標準 5 維
  if (!isPlainObject(raw.attributes)) {
    raw.attributes = { body: 10, intelligence: 10, willpower: 10, charisma: 10, luck: 10 };
  } else {
    const cleanAttr = {};
    for (const ak of ['body', 'intelligence', 'willpower', 'charisma', 'luck']) {
      const v = Number(raw.attributes[ak]);
      cleanAttr[ak] = Number.isFinite(v) ? Math.max(1, Math.min(999, Math.floor(v))) : 10;
    }
    raw.attributes = cleanAttr;
  }
  // 技能宗師系統：5 大技能上限 0-100、小數進度與已聘專家私教
  if (!isPlainObject(raw.skills)) {
    raw.skills = { study: 5, work: 0, invest: 0, social: 5, art: 0 };
  } else {
    for (const sk of ['study', 'work', 'invest', 'social', 'art']) {
      const v = Number(raw.skills[sk]);
      raw.skills[sk] = Number.isFinite(v) ? Math.max(0, Math.min(100, Math.floor(v))) : 0;
    }
  }
  if (!isPlainObject(raw.skillProgress)) {
    raw.skillProgress = { study: 0, work: 0, invest: 0, social: 0, art: 0 };
  } else {
    for (const sk of ['study', 'work', 'invest', 'social', 'art']) {
      const v = Number(raw.skillProgress[sk]);
      raw.skillProgress[sk] = Number.isFinite(v) ? Math.max(0, Math.min(0.9999, v)) : 0;
    }
  }
  if (!isPlainObject(raw.skillTutors)) {
    raw.skillTutors = {};
  }
  if (!isPlainObject(raw.skillMasteryRuntime)) {
    raw.skillMasteryRuntime = createDefaultSkillMasteryRuntime();
  } else {
    const defRt = createDefaultSkillMasteryRuntime();
    raw.skillMasteryRuntime.cooldowns = isPlainObject(raw.skillMasteryRuntime.cooldowns)
      ? raw.skillMasteryRuntime.cooldowns
      : {};
    raw.skillMasteryRuntime.activeBuffs = {
      ...defRt.activeBuffs,
      ...(isPlainObject(raw.skillMasteryRuntime.activeBuffs) ? raw.skillMasteryRuntime.activeBuffs : {}),
    };
    for (const k of [
      'patents', 'acquisitions', 'macroStrikes', 'summitsHosted', 'masterpieces',
      'patentPassiveTotal', 'workPassiveTotal', 'artPassiveTotal'
    ]) {
      const n = Number(raw.skillMasteryRuntime[k]);
      raw.skillMasteryRuntime[k] = Number.isFinite(n) && n >= 0 ? Math.floor(n) : 0;
    }
  }
  // Batch B：時間背包 placedOrder 與 nextPlacedOrder 舊存檔向下相容正規化
  if (isPlainObject(raw.backpack)) {
    if (!Array.isArray(raw.backpack.placedBlocks)) raw.backpack.placedBlocks = [];
    let maxOrd = Number(raw.backpack.nextPlacedOrder) || 0;
    raw.backpack.placedBlocks.forEach((b, idx) => {
      if (!isPlainObject(b)) return;
      if (!Number.isFinite(Number(b.placedOrder))) {
        b.placedOrder = b.isMandatory ? 0 : idx + 1;
      }
      if (Number(b.placedOrder) > maxOrd) maxOrd = Number(b.placedOrder);
    });
    raw.backpack.nextPlacedOrder = Math.max(1, maxOrd + 1);
    // 需求四：錨定方塊判定所需的「上一回合陣型」向下相容
    if (!Array.isArray(raw.backpack.prevTurnLayout)) raw.backpack.prevTurnLayout = [];
    // 需求五：60 歲後中央病變灰格與醫療／護理／擴散狀態向下相容
    raw.backpack.lesionCells = uniqueStrings(
      (Array.isArray(raw.backpack.lesionCells) ? raw.backpack.lesionCells : [])
        .filter((k) => typeof k === 'string' && /^\d+,\d+$/.test(k.trim()))
        .map((k) => k.trim())
    );
    raw.backpack.lesionCoexistCells = uniqueStrings(
      (Array.isArray(raw.backpack.lesionCoexistCells) ? raw.backpack.lesionCoexistCells : [])
        .filter((k) => typeof k === 'string' && /^\d+,\d+$/.test(k.trim()))
        .map((k) => k.trim())
        .filter((k) => !raw.backpack.lesionCells.includes(k))
    );
    if (!isPlainObject(raw.backpack.lesionStats)) {
      raw.backpack.lesionStats = {
        spawned: 0,
        cured: 0,
        spread: 0,
        coexist: 0,
        hospitalizations: 0,
      };
    } else {
      for (const key of ['spawned', 'cured', 'spread', 'coexist', 'hospitalizations']) {
        const n = Number(raw.backpack.lesionStats[key]);
        raw.backpack.lesionStats[key] = Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
      }
    }
    const lastTreat = Number(raw.backpack.lesionLastTreatTurn);
    raw.backpack.lesionLastTreatTurn = Number.isFinite(lastTreat) && lastTreat > 0 ? Math.floor(lastTreat) : 0;
    const spawnTurn = Number(raw.backpack.lesionSpawnTurn);
    raw.backpack.lesionSpawnTurn = Number.isFinite(spawnTurn) && spawnTurn > 0 ? Math.floor(spawnTurn) : 0;
  }
  // 需求 B：NPC 單局聚焦（星標置頂）名單
  raw.npcFocusIds = uniqueStrings(
    (Array.isArray(raw.npcFocusIds) ? raw.npcFocusIds : []).filter((id) => typeof id === 'string' && id)
  ).slice(0, 8);
  // 本世偏好（最熱愛／最排斥）向下相容
  raw.preferences = normalizeRunPreferences(raw.preferences || raw.originConfig?.preferences);
  // 晚年 50+ 歲「傳世藍圖」終極代表作狀態向下相容
  if (!isPlainObject(raw.legacyBlueprints)) {
    raw.legacyBlueprints = { active: [], completed: [] };
  } else {
    if (!Array.isArray(raw.legacyBlueprints.active)) raw.legacyBlueprints.active = [];
    if (!Array.isArray(raw.legacyBlueprints.completed)) raw.legacyBlueprints.completed = [];
  }
  if (!isPlainObject(raw.npcStoryFlags)) raw.npcStoryFlags = {};
  if (!isPlainObject(raw.npcFates)) raw.npcFates = {};
  return raw;
}

export function createDefaultSkillMasteryRuntime() {
  return {
    cooldowns: {},
    activeBuffs: {
      studyInsightTurns: 0,
      investShieldTurns: 0,
      socialPatronTurns: 0,
      socialShieldCharges: 0,
      artInspirationCharges: 0,
    },
    patents: 0,
    acquisitions: 0,
    macroStrikes: 0,
    summitsHosted: 0,
    masterpieces: 0,
    patentPassiveTotal: 0,
    workPassiveTotal: 0,
    artPassiveTotal: 0,
  };
}

export function loadRun() {
  return normalizeRun(readJSON(RUN_KEY));
}

export function saveRun(run) {
  if (!isPlainObject(run)) return false;
  return writeJSON(RUN_KEY, run);
}

/**
 * 從 data 中挑出初始詞條：
 * 1. 優先使用 meta.unlockedTraits 中存在的詞條；
 * 2. 不足 2 個時，以 gameData.traits 中 isStarter === true 的補足。
 */
function pickStarterTraits(gameData, meta, count = 2) {
  const traitList = Array.isArray(gameData?.traits) ? gameData.traits : [];
  const knownIds = new Set(traitList.map((t) => (isPlainObject(t) ? t.id : t)));
  const picked = [];

  for (const id of uniqueStrings(meta?.unlockedTraits)) {
    if (picked.length >= count) break;
    if (knownIds.size > 0 && !knownIds.has(id)) continue;
    if (!picked.includes(id)) picked.push(id);
  }

  for (const t of traitList) {
    if (picked.length >= count) break;
    const obj = isPlainObject(t) ? t : { id: t };
    if (obj.isStarter !== true) continue;
    if (typeof obj.id !== 'string' || picked.includes(obj.id)) continue;
    picked.push(obj.id);
  }

  return picked.slice(0, count);
}

function createNpcState(gameData) {
  const npcState = {};
  for (const npc of Array.isArray(gameData?.npcs) ? gameData.npcs : []) {
    const id = typeof npc === 'string' ? npc : npc?.id;
    if (!id || Object.prototype.hasOwnProperty.call(npcState, id)) continue;
    npcState[id] = {
      met: false,
      affection: 0,
      companionCount: 0,
      unlockedStages: [],
      questCompleted: false,
      moneyTrapped: false,
      primeConsecutive: 0
    };
  }
  return npcState;
}

export function createInitialRun(meta, gameData, originConfig = null) {
  const safeMeta = normalizeMeta(meta);
  const normalizedOrigin = normalizeOriginConfig(originConfig);
  const legacyData = isPlainObject(gameData?.legacyAndEndings) ? gameData.legacyAndEndings : null;
  const originDef = Array.isArray(legacyData?.origins)
    ? legacyData.origins.find((o) => o && o.id === normalizedOrigin.originId) || legacyData.origins[0]
    : null;
  const challengeDefs = Array.isArray(legacyData?.challenges)
    ? normalizedOrigin.challengeIds
        .map((cid) => legacyData.challenges.find((c) => c && c.id === cid))
        .filter(Boolean)
    : [];
  const disableSealStartLevel = challengeDefs.some((c) => c.modifiers && c.modifiers.disableSealStartLevel);
  const traits = pickStarterTraits(gameData, safeMeta, 2);
  const startSkills = { study: 5, work: 0, invest: 0, social: 5, art: 0 };
  const sealStartLv = Math.max(1, Math.floor(Number(gameData?.skillMastery?.grandmasterSeal?.startLevel) || 5));
  const activeSeals = Array.isArray(safeMeta.grandmasterSeals) ? safeMeta.grandmasterSeals : [];
  if (!disableSealStartLevel) {
    for (const sk of activeSeals) {
      if (Object.prototype.hasOwnProperty.call(startSkills, sk)) {
        startSkills[sk] = Math.max(startSkills[sk], sealStartLv);
      }
    }
  }
  let startMoney = 500;
  let startMood = 80;
  const startAttributes = { body: 10, intelligence: 10, willpower: 10, charisma: 10, luck: 10 };
  const startParents = createDefaultParentsState();
  if (originDef && isPlainObject(originDef.effects)) {
    const fx = originDef.effects;
    if (Number.isFinite(Number(fx.moneyDelta))) startMoney += Number(fx.moneyDelta);
    if (Number.isFinite(Number(fx.moneyMult))) startMoney = Math.round(startMoney * Number(fx.moneyMult));
    if (isPlainObject(fx.attrBonus)) {
      for (const [k, v] of Object.entries(fx.attrBonus)) {
        if (Object.prototype.hasOwnProperty.call(startAttributes, k) && Number.isFinite(Number(v))) {
          startAttributes[k] += Number(v);
        }
      }
    }
    if (isPlainObject(fx.skillBonus)) {
      for (const [k, v] of Object.entries(fx.skillBonus)) {
        if (Object.prototype.hasOwnProperty.call(startSkills, k) && Number.isFinite(Number(v))) {
          startSkills[k] = Math.min(100, startSkills[k] + Number(v));
        }
      }
    }
    if (Number.isFinite(Number(fx.parentsHarmonyDelta))) {
      startParents.harmony = Math.max(0, Math.min(100, startParents.harmony + Number(fx.parentsHarmonyDelta)));
    }
    if (fx.skipParentsBurden) {
      startParents.disabled = true;
      startParents.reconciled = false;
      startParents.fatherAlive = false;
      startParents.motherAlive = false;
      startParents.harmony = 0;
      startMood = Math.min(100, startMood + 10);
    }
  }
  for (const ch of challengeDefs) {
    if (ch.modifiers && Number.isFinite(Number(ch.modifiers.capStartMoney))) {
      startMoney = Math.min(startMoney, Number(ch.modifiers.capStartMoney));
    }
  }
  const sealNames = activeSeals.map((k) => SKILL_LABEL_MAP[k] || k);
  const initLogs = [
    {
      turn: 1,
      age: 6,
      text: `第 ${safeMeta.runCount} 周目開始：你重新回到了 6 歲這一年。`,
      type: 'system'
    }
  ];
  if (originDef && originDef.id !== 'origin_classic') {
    initLogs.push({
      turn: 1,
      age: 6,
      text: `【輪迴起點・${originDef.name}】${originDef.desc}`,
      type: 'gold'
    });
  }
  if (challengeDefs.length > 0) {
    initLogs.push({
      turn: 1,
      age: 6,
      text: `【挑戰契約生效】本局已簽署：${challengeDefs.map((c) => c.name).join('、')}。`,
      type: 'warning'
    });
  }
  if (normalizedOrigin.narrativeMode) {
    initLogs.push({
      turn: 1,
      age: 6,
      text: '【漫遊敘事模式啟用】過勞稅已關閉、父母修復死線放寬至 40 歲、死劫與關鍵事件難度 -3（本局輪迴點結算 ×0.5，CG 與 18 結局照常解鎖）。',
      type: 'gold'
    });
  }
  if (sealNames.length > 0 && !disableSealStartLevel) {
    initLogs.push({
      turn: 1,
      age: 6,
      text: `【前世宗師印記覺醒】靈魂深處的「${sealNames.join('、')}」宗師印記共鳴，開局自帶 Lv.${sealStartLv} 且成長速度永久 +15%！`,
      type: 'gold'
    });
  }
  const startChronicle = createDefaultChronicleState();
  startChronicle.peakMoney = startMoney;
  startChronicle.peakNetWorth = startMoney;
  startChronicle.snapshots.push({
    age: 6,
    turn: 1,
    money: startMoney,
    netWorth: startMoney,
    worldlyScore: 0,
    mood: startMood,
    health: 100,
  });

  return {
    age: 6,
    turn: 1,
    stage: 'student',
    alive: true,
    deathReason: null,
    endingId: null,
    endingTitle: null,
    endingDesc: null,
    money: startMoney,
    health: 100,
    energy: 100,
    mood: startMood,
    worldlyScore: 0,
    attributes: startAttributes,
    skills: startSkills,
    skillProgress: { study: 0, work: 0, invest: 0, social: 0, art: 0 },
    skillTutors: {},
    skillMasteryRuntime: createDefaultSkillMasteryRuntime(),
    traits,
    equippedTraitIds: [],
    unlockedActivities: [],
    activityUsage: {},
    bestExamScore: 0,
    examPassedCount: 0,
    careerId: null,
    careerChosen: false,
    borrowedNpcIds: [],
    wealth: {
      staffIds: [],
      luxuryIds: [],
      worldProjectIds: [],
      celebrityCooldowns: {},
      partnerSeats: { cio: null, cho: null, cco: null }
    },
    activeCardId: 1,
    cardUsedCells: freshCardUsedCells(),
    discardedCards: [],
    backpack: {
      cols: 5,
      rows: 5,
      gridSize: '5x5',
      lockedCells: [],
      pendingPenaltyLocks: 0,
      outsourcedMandatoryIds: [],
      placedBlocks: [],
      nextPlacedOrder: 1,
      lastTurnLayout: [],
      prevTurnLayout: [],
      lesionCells: [],
      lesionCoexistCells: [],
      lesionStats: { spawned: 0, cured: 0, spread: 0, coexist: 0, hospitalizations: 0 },
      lesionLastTreatTurn: 0,
      lesionSpawnTurn: 0
    },
    npcState: createNpcState(gameData),
    npcStoryFlags: {},
    npcFates: {},
    triggeredEvents: [],
    // 新增單局元敘事狀態
    worldlineDrift: 0,
    paradoxWarningTriggered: false,
    trackStreaks: { compute: 0, finance: 0, biotech: 0, culture: 0 },
    eraSurferTracks: [],
    twinCalamityFlags: {
      age24History: false,
      age24Crisis: false,
      age38History: false,
      age38Crisis: false,
      awarded24: false,
      awarded38: false,
      insightCards: 0
    },
    dejaVuShownThisRun: [],
    overworkRescueNpcId: null,
    overworkRescueSmsSent: false,
    fulfilledLettersThisRun: [],
    arkTruthVerified: false,
    survivedCrisesThisRun: [],
    npcCrises: { triggeredIds: [], warnedIds: [], rescuedIds: [], deceasedIds: [] },
    usedOracleFoilThisRun: 0,
    parents: startParents,
    marriage: createDefaultMarriageState(),
    children: [],
    market: createDefaultMarketState(),
    company: null,
    chronicle: startChronicle,
    originConfig: normalizedOrigin,
    narrativeMode: Boolean(normalizedOrigin.narrativeMode),
    preferences: normalizeRunPreferences(originConfig?.preferences || normalizedOrigin?.preferences),
    legacyBlueprints: { active: [], completed: [] },
    unlockedFeatureNotified: [],
    recentUnlocks: [],
    npcFocusIds: [],
    anomalyHeat: 0,
    arkCardShuffles: {},
    arkGlitchedCells: {},
    arkGlitchNotice: null,
    arkInterferenceCount: 0,
    arkInterferenceSurvivedCount: 0,
    playerName: '林晨',
    awakenedTraits: [],
    awakenedTrackers: createDefaultAwakenedTrackers(),
    geopoliticalCrisis: createDefaultGeopoliticalCrisisState(),
    windfallTrack: createDefaultWindfallTrackState(),
    roomDecor: createDefaultRoomDecorState(),
    roomVisitors: [],
    backpackPresets: normalizeBackpackPresets(meta?.savedBackpackPresets),
    turnsSinceRandomEvent: 0,
    unlockedCohorts: [],
    charityCount: 0,
    pets: {
      owned: [],
      nextSeq: 1,
      totalAdopted: 0,
      totalNaturalPassed: 0,
      totalNeglectDeaths: 0
    },
    logs: initLogs
  };
}

export function resetRunForNextLife(meta, gameData, endingSummary, originConfig = null) {
  const nextMeta = normalizeMeta(meta);
  nextMeta.runCount += 1;
  // 每開啟新周目補充 1 張「先知金箔券」（上限 5 張）
  nextMeta.oracleFoilTickets = Math.min(5, (nextMeta.oracleFoilTickets || 0) + 1);
  const legacyData = isPlainObject(gameData?.legacyAndEndings) ? gameData.legacyAndEndings : null;
  const originDef = Array.isArray(legacyData?.origins)
    ? legacyData.origins.find((o) => o && o.id === originConfig?.originId)
    : null;
  if (originDef && originDef.effects && Number(originDef.effects.extraOracleFoil) > 0) {
    nextMeta.oracleFoilTickets = Math.min(6, nextMeta.oracleFoilTickets + Number(originDef.effects.extraOracleFoil));
  }
  if (!nextMeta.achievements.includes('ach_first_rebirth')) {
    nextMeta.achievements.push('ach_first_rebirth');
  }

  const endingId = endingSummary?.endingId ?? endingSummary?.id ?? null;
  if (typeof endingId === 'string' && endingId && !nextMeta.achievedEndings.includes(endingId)) {
    nextMeta.achievedEndings.push(endingId);
  }
  const endingCg = endingSummary?.cg || null;
  if (typeof endingCg === 'string' && endingCg) {
    const cgKey = endingCg.split('/').pop();
    if (cgKey && !nextMeta.unlockedEndingCgs.includes(cgKey)) {
      nextMeta.unlockedEndingCgs.push(cgKey);
    }
  }

  saveMeta(nextMeta);
  const run = createInitialRun(nextMeta, gameData, originConfig);
  saveRun(run);
  return { meta: nextMeta, run };
}

export function hardResetAll(clearSlots = false) {
  removeKey(META_KEY);
  removeKey(RUN_KEY);
  if (clearSlots === true) {
    removeKey(SAVE_SLOTS_KEY);
  }
}

/* ------------------------------------------------------------------ */
/* Batch 0：多槽位手動 Save / Load ＋ 整機 JSON 備份匯出／匯入            */
/* （嚴守 Meta 與單局分離：讀檔僅還原單局 run，不回溯跨周目 meta）          */
/* ------------------------------------------------------------------ */

const SKILL_KEYS = ['study', 'work', 'invest', 'social', 'art'];
const SKILL_LABEL_MAP = {
  study: '學習',
  work: '職場',
  invest: '投資',
  social: '社交',
  art: '藝術',
};
const STAGE_LABEL_MAP = {
  student: '求學期',
  prime: '黃金衝刺期',
  late: '晚年期',
  career: '衝刺期',
  family: '成熟期',
  senior: '晚年期',
};

function isValidSlotId(slotId) {
  const n = Number(slotId);
  return Number.isInteger(n) && n >= 1 && n <= MANUAL_SLOT_COUNT;
}

export function buildRunSummary(run, meta = null) {
  if (!isPlainObject(run)) return null;
  const skills = isPlainObject(run.skills) ? run.skills : {};
  let topSkillKey = 'study';
  let topSkillValue = -1;
  for (const sk of SKILL_KEYS) {
    const v = Number(skills[sk]) || 0;
    if (v > topSkillValue) {
      topSkillValue = v;
      topSkillKey = sk;
    }
  }
  const npcState = isPlainObject(run.npcState) ? run.npcState : {};
  let metNpcCount = 0;
  let loverCount = 0;
  for (const st of Object.values(npcState)) {
    if (isPlainObject(st) && st.met) {
      metNpcCount += 1;
      if (st.relationship === 'lover') loverCount += 1;
    }
  }
  const petCount = Array.isArray(run.pets?.owned) ? run.pets.owned.filter((p) => p && p.alive).length : 0;
  const marriageStage = isPlainObject(run.marriage) ? String(run.marriage.stage || 'single') : 'single';
  const spouseId = isPlainObject(run.marriage) && typeof run.marriage.spouseId === 'string' ? run.marriage.spouseId : null;
  const childrenCount = Array.isArray(run.children) ? run.children.length : 0;
  const secretPartnersCount = Array.isArray(run.marriage?.secretPartners) ? run.marriage.secretPartners.length : 0;
  return {
    runCount: Math.max(1, Math.floor(Number(meta?.runCount) || 1)),
    age: Number(run.age) || 6,
    turn: Number(run.turn) || 1,
    stage: String(run.stage || 'student'),
    stageLabel: STAGE_LABEL_MAP[run.stage] || '人生旅途',
    alive: run.alive !== false,
    money: Number(run.money) || 0,
    worldlyScore: Math.round(Number(run.worldlyScore) || 0),
    health: Math.round(Number(run.health) || 0),
    energy: Math.round(Number(run.energy) || 0),
    mood: Math.round(Number(run.mood) || 0),
    topSkillKey,
    topSkillLabel: SKILL_LABEL_MAP[topSkillKey] || topSkillKey,
    topSkillValue: Math.max(0, Math.floor(topSkillValue)),
    metNpcCount,
    loverCount,
    petCount,
    parentsReconciled: Boolean(run.parents?.reconciled),
    marriageStage,
    spouseId,
    childrenCount,
    secretPartnersCount,
    companyName: run.company?.name || null,
    companyStage: run.company?.stage || 0,
    endingTitle: run.endingTitle || null,
  };
}

function normalizeSaveSlotsStore(raw) {
  const out = { version: 1, slots: {} };
  const srcSlots = isPlainObject(raw?.slots) ? raw.slots : {};
  for (let i = 1; i <= MANUAL_SLOT_COUNT; i++) {
    const key = String(i);
    const entry = srcSlots[key];
    if (!isPlainObject(entry) || !isPlainObject(entry.run)) {
      out.slots[key] = null;
      continue;
    }
    const normalizedRun = normalizeRun(cloneDeep(entry.run));
    if (!normalizedRun) {
      out.slots[key] = null;
      continue;
    }
    out.slots[key] = {
      slotId: key,
      note: typeof entry.note === 'string' ? entry.note.trim().slice(0, 40) : '',
      savedAt: typeof entry.savedAt === 'string' && entry.savedAt ? entry.savedAt : new Date().toISOString(),
      summary: isPlainObject(entry.summary) ? entry.summary : buildRunSummary(normalizedRun),
      run: normalizedRun,
    };
  }
  return out;
}

export function loadSaveSlots() {
  return normalizeSaveSlotsStore(readJSON(SAVE_SLOTS_KEY));
}

function writeSaveSlots(store) {
  return writeJSON(SAVE_SLOTS_KEY, normalizeSaveSlotsStore(store));
}

export function listSaveSlotsMeta(meta = null) {
  const store = loadSaveSlots();
  const autoRun = loadRun();
  const slots = [];
  for (let i = 1; i <= MANUAL_SLOT_COUNT; i++) {
    const key = String(i);
    const entry = store.slots[key];
    if (!entry) {
      slots.push({ slotId: key, empty: true, note: '', savedAt: null, summary: null });
    } else {
      slots.push({
        slotId: key,
        empty: false,
        note: entry.note || '',
        savedAt: entry.savedAt,
        summary: entry.summary || buildRunSummary(entry.run, meta),
      });
    }
  }
  return {
    autoSave: autoRun
      ? {
          exists: true,
          summary: buildRunSummary(autoRun, meta),
        }
      : { exists: false, summary: null },
    slots,
  };
}

export function saveRunToSlot(slotId, run, meta = null, customNote = '') {
  if (!isValidSlotId(slotId)) return { ok: false, reason: '無效的存檔槽編號（僅支援 1–5 號槽）。' };
  if (!isPlainObject(run)) return { ok: false, reason: '目前沒有可儲存的單局進度。' };
  const key = String(Number(slotId));
  const store = loadSaveSlots();
  const snapshot = normalizeRun(cloneDeep(run));
  if (!snapshot) return { ok: false, reason: '單局資料格式無效，無法儲存。' };
  const prevNote = store.slots[key]?.note || '';
  const note =
    typeof customNote === 'string' && customNote.trim().length > 0
      ? customNote.trim().slice(0, 40)
      : prevNote || `${snapshot.age}歲・第${snapshot.turn}回合`;
  const entry = {
    slotId: key,
    note,
    savedAt: new Date().toISOString(),
    summary: buildRunSummary(snapshot, meta),
    run: snapshot,
  };
  store.slots[key] = entry;
  const saved = writeSaveSlots(store);
  if (!saved) return { ok: false, reason: '寫入本機存檔空間失敗（可能空間不足或遭瀏覽器限制）。' };
  return {
    ok: true,
    slot: {
      slotId: key,
      empty: false,
      note: entry.note,
      savedAt: entry.savedAt,
      summary: entry.summary,
    },
  };
}

export function loadRunFromSlot(slotId) {
  if (!isValidSlotId(slotId)) return { ok: false, reason: '無效的存檔槽編號。' };
  const key = String(Number(slotId));
  const store = loadSaveSlots();
  const entry = store.slots[key];
  if (!entry || !isPlainObject(entry.run)) {
    return { ok: false, reason: `槽位 #${key} 目前沒有存檔。` };
  }
  const restoredRun = normalizeRun(cloneDeep(entry.run));
  if (!restoredRun) return { ok: false, reason: `槽位 #${key} 存檔損毀，無法讀取。` };
  saveRun(restoredRun);
  return {
    ok: true,
    slot: {
      slotId: key,
      empty: false,
      note: entry.note,
      savedAt: entry.savedAt,
      summary: entry.summary,
    },
    run: restoredRun,
  };
}

export function renameSaveSlot(slotId, newNote = '') {
  if (!isValidSlotId(slotId)) return { ok: false, reason: '無效的存檔槽編號。' };
  const key = String(Number(slotId));
  const store = loadSaveSlots();
  const entry = store.slots[key];
  if (!entry) return { ok: false, reason: `槽位 #${key} 目前是空的。` };
  entry.note = String(newNote || '').trim().slice(0, 40) || `${entry.summary?.age || 6}歲存檔`;
  const ok = writeSaveSlots(store);
  return ok ? { ok: true, slotId: key, note: entry.note } : { ok: false, reason: '儲存備註失敗。' };
}

export function deleteSaveSlot(slotId) {
  if (!isValidSlotId(slotId)) return { ok: false, reason: '無效的存檔槽編號。' };
  const key = String(Number(slotId));
  const store = loadSaveSlots();
  if (!store.slots[key]) return { ok: false, reason: `槽位 #${key} 本身已為空。` };
  store.slots[key] = null;
  const ok = writeSaveSlots(store);
  return ok ? { ok: true, slotId: key } : { ok: false, reason: '刪除存檔失敗。' };
}

export function exportFullBackupBundle(currentRun = null, currentMeta = null) {
  const meta = normalizeMeta(currentMeta || loadMeta());
  const autoRun = normalizeRun(cloneDeep(currentRun || loadRun()));
  const slotsStore = loadSaveSlots();
  return {
    format: 'rebirth_life_backup_v1',
    version: 1,
    exportedAt: new Date().toISOString(),
    meta,
    autoRun,
    slots: slotsStore.slots,
  };
}

export function importFullBackupBundle(rawInput) {
  let parsed = rawInput;
  if (typeof rawInput === 'string') {
    try {
      parsed = JSON.parse(rawInput);
    } catch (err) {
      return { ok: false, reason: 'JSON 格式解析失敗，請確認檔案未損毀。' };
    }
  }
  if (!isPlainObject(parsed)) {
    return { ok: false, reason: '備份檔案內容無效。' };
  }
  const hasRecognizedFields =
    parsed.format === 'rebirth_life_backup_v1' ||
    isPlainObject(parsed.meta) ||
    isPlainObject(parsed.autoRun) ||
    isPlainObject(parsed.slots);
  if (!hasRecognizedFields) {
    return { ok: false, reason: '無法辨識此檔案為《人生》備份格式。' };
  }

  const nextMeta = isPlainObject(parsed.meta) ? normalizeMeta(parsed.meta) : loadMeta();
  saveMeta(nextMeta);

  let nextRun = null;
  if (isPlainObject(parsed.autoRun)) {
    nextRun = normalizeRun(cloneDeep(parsed.autoRun));
    if (nextRun) saveRun(nextRun);
  }

  let importedSlotsCount = 0;
  if (isPlainObject(parsed.slots)) {
    const normalizedStore = normalizeSaveSlotsStore({ version: 1, slots: parsed.slots });
    writeSaveSlots(normalizedStore);
    for (const v of Object.values(normalizedStore.slots)) {
      if (v) importedSlotsCount += 1;
    }
  }

  return {
    ok: true,
    meta: nextMeta,
    run: nextRun,
    importedSlotsCount,
    hasAutoRun: Boolean(nextRun),
  };
}
