/**
 * scratchcard.js — 刮刮卡算牌、棄卡止蝕、跨周目透視記憶系統
 * 每張卡固定編號，內含 4 × 5 = 20 格，數字 1–20 各出現一次；
 * 基於固定 Seed 生成，跨周目位置不變。
 * 支援 #01「前世刮痕殘影（每層 +2，上限 3 層）」與「先知金箔券（差值 ≤ 2 翻盤）」。
 */

export const CARD_CELLS = 20;
export const CARD_COLS = 4;
export const CARD_ROWS = 5;
export const MAX_SCAR_STACKS = 3;
export const SCAR_BONUS_PER_STACK = 2;
export const ORACLE_FOIL_MAX_GAP = 2;
const HIGH_THRESHOLD = 15; // 15–20 視為「大數」
const SEED_PREFIX = 'rebirth_card_';

/* ------------------------------------------------------------------ */
/* 確定性隨機數（Seeded PRNG）                                          */
/* ------------------------------------------------------------------ */

function hashString(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function createCardRng(cardId) {
  return mulberry32(hashString(SEED_PREFIX + String(cardId)));
}

/* ------------------------------------------------------------------ */
/* 卡片網格                                                            */
/* ------------------------------------------------------------------ */

export function generateCardGrid(cardId) {
  const rng = createCardRng(cardId);
  const grid = Array.from({ length: CARD_CELLS }, (_, i) => i + 1);
  for (let i = grid.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = grid[i];
    grid[i] = grid[j];
    grid[j] = tmp;
  }
  return grid;
}

function cardKeyOf(cardId) {
  return String(cardId);
}

function usedSetOf(cardId, run) {
  const key = cardKeyOf(cardId);
  const arr = run?.cardUsedCells?.[key];
  return new Set(Array.isArray(arr) ? arr.map(Number) : []);
}

function memoryMapOf(cardId, meta) {
  const key = cardKeyOf(cardId);
  const map = meta?.cardMemory?.[key];
  return map && typeof map === 'object' ? map : {};
}

function hasOwn(obj, prop) {
  return Object.prototype.hasOwnProperty.call(obj, prop);
}

function isValidCardPermutation(arr) {
  if (!Array.isArray(arr) || arr.length !== CARD_CELLS) return false;
  const seen = new Set();
  for (const v of arr) {
    const n = Number(v);
    if (!Number.isInteger(n) || n < 1 || n > CARD_CELLS || seen.has(n)) return false;
    seen.add(n);
  }
  return seen.size === CARD_CELLS;
}

export function getEffectiveCardGrid(cardId, run = null) {
  const cardKey = cardKeyOf(cardId);
  const custom = run?.arkCardShuffles?.[cardKey];
  if (isValidCardPermutation(custom)) {
    return custom.map(Number);
  }
  return generateCardGrid(cardId);
}

function glitchedSetOf(cardId, run) {
  const key = cardKeyOf(cardId);
  const arr = run?.arkGlitchedCells?.[key];
  return new Set(Array.isArray(arr) ? arr.map(Number) : []);
}

/**
 * 需求六：高周目 ARK-OS 母親 AI 動態反制——針對當前刮刮卡尚未刮開的最多 4 個格子重新洗牌。
 * 嚴格保證 1–20 數字唯一性不破損，已刮開的格子絕不被更動。
 */
export function triggerArkCardInterference(cardId, run, meta = null, opts = {}) {
  if (!run || typeof run !== 'object') {
    return { triggered: false, reason: '缺少單局狀態 run', shuffledIndices: [] };
  }
  const cardKey = cardKeyOf(cardId);
  const grid = getEffectiveCardGrid(cardId, run).slice();
  const usedSet = usedSetOf(cardKey, run);
  const unusedIndices = [];
  for (let i = 0; i < CARD_CELLS; i++) {
    if (!usedSet.has(i)) unusedIndices.push(i);
  }
  if (unusedIndices.length < 2) {
    return { triggered: false, reason: '剩餘未刮開格數不足，跳過干擾', shuffledIndices: [] };
  }

  const targetCount = Math.min(Math.max(2, Number(opts.count) || 4), unusedIndices.length);
  const seedStr = `ark_glitch_${cardKey}_r${Number(meta?.runCount) || 4}_t${Number(run.turn) || 1}_c${Number(run.arkInterferenceCount) || 0}`;
  const rng = mulberry32(hashString(seedStr));

  // 優先挑選玩家前世已記憶的未刮開格，打破純背板碾壓；不足 4 格再補其餘未刮格
  const memMap = memoryMapOf(cardKey, meta);
  const knownUnused = unusedIndices.filter((idx) => hasOwn(memMap, String(idx)));
  const unknownUnused = unusedIndices.filter((idx) => !hasOwn(memMap, String(idx)));
  const shuffleArr = (arr) => {
    const copy = arr.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = copy[i];
      copy[i] = copy[j];
      copy[j] = tmp;
    }
    return copy;
  };
  const picked = [...shuffleArr(knownUnused), ...shuffleArr(unknownUnused)].slice(0, targetCount);
  const pickedVals = picked.map((idx) => grid[idx]);
  let perm = shuffleArr(pickedVals);
  // 若碰巧全數原位不動，則做一次循環位移確保確實洗牌
  if (perm.every((v, i) => v === pickedVals[i])) {
    perm = [...pickedVals.slice(1), pickedVals[0]];
  }
  for (let i = 0; i < picked.length; i++) {
    grid[picked[i]] = perm[i];
  }

  if (!run.arkCardShuffles || typeof run.arkCardShuffles !== 'object') run.arkCardShuffles = {};
  if (!run.arkGlitchedCells || typeof run.arkGlitchedCells !== 'object') run.arkGlitchedCells = {};
  run.arkCardShuffles[cardKey] = grid;
  const prevGlitched = glitchedSetOf(cardKey, run);
  for (const idx of picked) prevGlitched.add(idx);
  run.arkGlitchedCells[cardKey] = [...prevGlitched].sort((a, b) => a - b);
  run.arkInterferenceCount = Math.max(0, Number(run.arkInterferenceCount) || 0) + 1;
  run.arkGlitchNotice = {
    cardId: Number(cardId) || 1,
    turn: Number(run.turn) || 1,
    shuffledCount: picked.length,
    shuffledIndices: picked.slice(),
    message: `ARK-OS 正在修正觀測變數：卡 #${String(cardId).padStart(3, '0')} 的 ${picked.length} 格未刮開區域已遭動態重排！`,
  };

  return {
    triggered: true,
    cardId: Number(cardId) || 1,
    shuffledIndices: picked.slice(),
    grid,
    message: run.arkGlitchNotice.message,
  };
}

export function getCardView(cardId, meta, run) {
  const cardKey = cardKeyOf(cardId);
  const grid = getEffectiveCardGrid(cardId, run);
  const usedSet = usedSetOf(cardKey, run);
  const glitchedSet = glitchedSetOf(cardKey, run);
  const memoryMap = memoryMapOf(cardKey, meta);

  const cells = [];
  for (let index = 0; index < CARD_CELLS; index++) {
    if (usedSet.has(index)) {
      cells.push({ index, state: 'used', value: grid[index], glitched: false });
    } else if (glitchedSet.has(index)) {
      cells.push({ index, state: 'glitched', value: null, glitched: true });
    } else if (hasOwn(memoryMap, String(index))) {
      cells.push({ index, state: 'revealed', value: memoryMap[String(index)], glitched: false });
    } else {
      cells.push({ index, state: 'unknown', value: null, glitched: false });
    }
  }
  return cells;
}

/* ------------------------------------------------------------------ */
/* 算牌統計                                                            */
/* ------------------------------------------------------------------ */

export function getCardStats(cardId, run) {
  const grid = getEffectiveCardGrid(cardId, run);
  const usedSet = usedSetOf(cardKeyOf(cardId), run);

  const remaining = grid.filter((_, index) => !usedSet.has(index));
  const remainingCount = remaining.length;

  const pct = (count) => (remainingCount > 0 ? Math.round((count / remainingCount) * 1000) / 10 : 0);

  const highCount = remaining.filter((v) => v >= HIGH_THRESHOLD).length;
  const has20 = remaining.includes(20);
  const has1 = remaining.includes(1);
  const sum = remaining.reduce((acc, v) => acc + v, 0);

  return {
    remainingCount,
    probHigh: pct(highCount),
    prob20: pct(has20 ? 1 : 0),
    prob1: pct(has1 ? 1 : 0),
    highCount,
    expectedValue: remainingCount > 0 ? Math.round((sum / remainingCount) * 10) / 10 : 0
  };
}

/* ------------------------------------------------------------------ */
/* 刮卡                                                               */
/* ------------------------------------------------------------------ */

export function scratchCell(cardId, cellIndex, meta, run) {
  const idx = Number(cellIndex);
  if (!Number.isInteger(idx) || idx < 0 || idx >= CARD_CELLS) {
    throw new RangeError(`[刮刮卡] 無效格位索引：${cellIndex}（有效範圍 0–${CARD_CELLS - 1}）`);
  }
  if (!run || typeof run !== 'object') {
    throw new Error('[刮刮卡] 缺少單局狀態 run');
  }
  if (!meta || typeof meta !== 'object') {
    throw new Error('[刮刮卡] 缺少跨周目資料 meta');
  }

  const cardKey = cardKeyOf(cardId);
  if (!run.cardUsedCells || typeof run.cardUsedCells !== 'object') run.cardUsedCells = {};
  const usedArr = Array.isArray(run.cardUsedCells[cardKey]) ? run.cardUsedCells[cardKey] : [];
  if (usedArr.map(Number).includes(idx)) {
    throw new Error(`[刮刮卡] 第 ${idx} 格本周目已經刮過`);
  }

  if (!meta.cardMemory || typeof meta.cardMemory !== 'object') meta.cardMemory = {};
  if (!meta.cardMemory[cardKey] || typeof meta.cardMemory[cardKey] !== 'object') {
    meta.cardMemory[cardKey] = {};
  }

  const hadMemoryBefore = hasOwn(meta.cardMemory[cardKey], String(idx));
  const wasGlitched = glitchedSetOf(cardKey, run).has(idx);
  const grid = getEffectiveCardGrid(cardId, run);
  const value = grid[idx];

  usedArr.push(idx);
  usedArr.sort((a, b) => a - b);
  run.cardUsedCells[cardKey] = usedArr;
  // 若該卡正處於 ARK-OS 動態干擾中，不以暫時洗牌值污染永久基準記憶
  if (!run.arkCardShuffles?.[cardKey]) {
    meta.cardMemory[cardKey][String(idx)] = value;
  }
  if (wasGlitched && Array.isArray(run.arkGlitchedCells?.[cardKey])) {
    run.arkGlitchedCells[cardKey] = run.arkGlitchedCells[cardKey].filter((n) => Number(n) !== idx);
  }

  return {
    value,
    isCrit20: value === 20,
    isFail1: value === 1,
    usedPriorMemory: hadMemoryBefore && !wasGlitched,
    wasGlitched,
  };
}

export function isCardExhausted(cardId, run) {
  return usedSetOf(cardKeyOf(cardId), run).size >= CARD_CELLS;
}

export function isCardAvailable(cardId, run) {
  const key = cardKeyOf(cardId);
  const discarded = Array.isArray(run?.discardedCards) ? run.discardedCards.map(Number) : [];
  return !discarded.includes(Number(cardId)) && !isCardExhausted(key, run);
}

export function discardCurrentCard(run) {
  if (!run || typeof run !== 'object') {
    throw new Error('[刮刮卡] 缺少單局狀態 run');
  }

  if (!Array.isArray(run.discardedCards)) run.discardedCards = [];
  const current = Number(run.activeCardId);
  if (Number.isInteger(current) && current > 0 && !run.discardedCards.map(Number).includes(current)) {
    run.discardedCards.push(current);
  }

  let nextId = 1;
  for (let guard = 0; guard < 100000; guard++) {
    if (nextId !== current && isCardAvailable(nextId, run)) break;
    nextId++;
  }

  run.activeCardId = nextId;
  return nextId;
}

/* ------------------------------------------------------------------ */
/* #01 前世刮痕殘影 & 先知金箔券                                         */
/* ------------------------------------------------------------------ */

export function makeScarKey(eventId, choiceId) {
  if (!eventId || !choiceId) return '';
  return `${eventId}::${choiceId}`;
}

export function getScratchScarInfo(meta, eventId, choiceId) {
  const key = makeScarKey(eventId, choiceId);
  if (!key || !meta || !meta.scratchScars || typeof meta.scratchScars !== 'object') {
    return { key, stacks: 0, bonus: 0 };
  }
  const raw = Math.floor(Number(meta.scratchScars[key]) || 0);
  const stacks = Math.max(0, Math.min(MAX_SCAR_STACKS, raw));
  return { key, stacks, bonus: stacks * SCAR_BONUS_PER_STACK };
}

export function recordScratchScar(meta, eventId, choiceId) {
  const key = makeScarKey(eventId, choiceId);
  if (!key || !meta || typeof meta !== 'object') return { key, stacks: 0, bonus: 0 };
  if (!meta.scratchScars || typeof meta.scratchScars !== 'object') meta.scratchScars = {};
  const prev = Math.max(0, Math.floor(Number(meta.scratchScars[key]) || 0));
  const stacks = Math.min(MAX_SCAR_STACKS, prev + 1);
  meta.scratchScars[key] = stacks;
  return { key, stacks, bonus: stacks * SCAR_BONUS_PER_STACK };
}

export function canUseOracleFoil(checkResult, difficulty, meta) {
  const diff = Number(difficulty);
  const total = Number(checkResult?.total);
  const tickets = Math.max(0, Math.floor(Number(meta?.oracleFoilTickets) || 0));
  if (!Number.isFinite(diff) || diff <= 0 || !Number.isFinite(total)) return { eligible: false, gap: 0, tickets };
  const gap = diff - total;
  return {
    eligible: gap > 0 && gap <= ORACLE_FOIL_MAX_GAP && tickets > 0,
    gap,
    tickets
  };
}

/* ------------------------------------------------------------------ */
/* 判定公式                                                            */
/* ------------------------------------------------------------------ */

/**
 * 最終判定值 = min(12, floor(sqrt(技能×0.14 + 能力×0.22 + 運氣×0.2) × 2.2)) + luckTierBonus + bonusFlat + scarBonus + insightBonus + 刮出數字 + (出1減10 / 出20加10)
 */
export function calculateCheckResult({
  skillValue = 0,
  attrValue = 0,
  luckValue = 0,
  scratchedNumber = 0,
  bonusFlat = 0,
  scarBonus = 0,
  insightBonus = 0
} = {}) {
  const effLuck = Math.max(0, Number(luckValue) || 0);
  const rawStat =
    Math.max(0, Number(skillValue) || 0) * 0.14 +
    Math.max(0, Number(attrValue) || 0) * 0.22 +
    effLuck * 0.2;
  const statBase = Math.min(12, Math.floor(Math.sqrt(rawStat) * 2.2));
  const luckTierBonus = effLuck >= 60 ? 2 : effLuck >= 35 ? 1 : 0;
  const base =
    statBase +
    luckTierBonus +
    (Number(bonusFlat) || 0) +
    (Number(scarBonus) || 0) +
    (Number(insightBonus) || 0);
  const bonus = scratchedNumber === 1 ? -10 : scratchedNumber === 20 ? 10 : 0;
  const total = base + scratchedNumber + bonus;
  return {
    total,
    base,
    statBase,
    roll: scratchedNumber,
    bonus,
    critFail: scratchedNumber === 1,
    critSuccess: scratchedNumber === 20,
    scarBonus: Number(scarBonus) || 0,
    insightBonus: Number(insightBonus) || 0
  };
}
