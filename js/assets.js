/**
 * assets.js — 《人生》(Rebirth Life) 分階段資源懶載入管理器
 *
 * 設計原則：
 * 1. 純前端靜態頁面資源量大（64 立繪 + 80 事件／結局 CG + 60 奢華品 + 4 首 BGM），
 *    行動瀏覽器（尤其 iOS Safari）若一次抓完容易初始載入過慢或記憶體閃退。
 * 2. 因此**不做全量預載**：只暖機「當前年齡段會出現的立繪」與「當前房間」，
 *    並透過 `ASSET_POLICY` 明確標示哪些分組一律維持按需載入。
 * 3. 暖機一律在瀏覽器閒置時以有限併發進行，且同一路徑終身只抓一次；
 *    在 Node.js 環境（測試／壓測）下完全 no-op，只記錄統計。
 *
 * 零 DOM 依賴（僅在需要時觸碰 Image），可直接被 node 匯入。
 */

/** 依年齡階段切分的立繪分組鍵（對應 player_*_{stage}_*.png 與 NPC 立繪命名）。 */
export const AGE_STAGE_KEYS = [
  { id: 'child', label: '童年期', minAge: 0, maxAge: 11 },
  { id: 'teen', label: '青少年期', minAge: 12, maxAge: 17 },
  { id: 'young_adult', label: '青年期', minAge: 18, maxAge: 30 },
  { id: 'middle_age', label: '中年期', minAge: 31, maxAge: 50 },
  { id: 'senior', label: '高齡期', minAge: 51, maxAge: Infinity },
];

/**
 * 資源分組載入策略稽核表。
 * - `warm: true` → 允許在當前年齡段／房間確定後低併發暖機。
 * - `warm: false` → 一律按需載入（搭配 <img loading="lazy">），禁止任何形式預載。
 */
export const ASSET_POLICY = {
  rooms: { group: 'rooms', warm: true, note: '只暖機當前財富階級房間背景' },
  furniture: { group: 'furniture', warm: true, note: '只暖機當前房間階級家具精靈' },
  player_portraits: { group: 'player_portraits', warm: true, note: '只暖機當前性別＋當前年齡段' },
  portraits: { group: 'portraits', warm: true, note: '只暖機已星標常駐隊友的當前年齡段立繪' },
  icons: { group: 'icons', warm: false, note: '背包方塊圖示量大，維持按需載入' },
  scenes: { group: 'scenes', warm: false, note: '事件場景背景按需載入' },
  events_cg: { group: 'events_cg', warm: false, note: '事件 CG 按需載入，避免初始載入膨脹' },
  endings_cg: { group: 'endings_cg', warm: false, note: '結局 CG 一律按需載入（最高風險分組）' },
  luxury: { group: 'luxury', warm: false, note: '奢華品圖按需載入' },
  relics: { group: 'relics', warm: false, note: '遠征遺物圖按需載入' },
  traits: { group: 'traits', warm: false, note: '特質圖示按需載入' },
  badges: { group: 'badges', warm: false, note: '徽章圖按需載入' },
  audio: { group: 'audio', warm: false, note: 'BGM／SFX 由 audio.js 於首次播放時載入' },
};

/** 取得指定年齡所屬的階段鍵。 */
export function getAgeStageKey(age) {
  const n = Number(age);
  const safe = Number.isFinite(n) ? n : 0;
  const found = AGE_STAGE_KEYS.find((s) => safe >= s.minAge && safe <= s.maxAge);
  return found ? found.id : 'young_adult';
}

const MAX_CONCURRENT = 2;
const MAX_WARM_PATHS = 48;

const requested = new Set();
const completed = new Set();
let active = 0;
const queue = [];
let currentStageKey = '';

const stats = { requested: 0, loaded: 0, failed: 0, skipped: 0, stages: 0 };

function hasWindow() {
  return typeof window !== 'undefined' && typeof Image !== 'undefined';
}

function scheduleIdle(fn) {
  if (typeof requestIdleCallback === 'function') {
    requestIdleCallback(fn, { timeout: 1500 });
    return;
  }
  setTimeout(fn, 50);
}

function pump() {
  if (!hasWindow()) {
    // 無瀏覽器環境（Node 測試）：直接視為已完成，不保留待辦
    queue.length = 0;
    return;
  }
  while (active < MAX_CONCURRENT && queue.length > 0) {
    const path = queue.shift();
    active += 1;
    const img = new Image();
    img.decoding = 'async';
    const settle = (ok) => {
      active -= 1;
      if (ok) {
        completed.add(path);
        stats.loaded += 1;
      } else {
        stats.failed += 1;
      }
      pump();
    };
    img.onload = () => settle(true);
    img.onerror = () => settle(false);
    img.src = path;
  }
}

/**
 * 低併發暖機一批圖片路徑（去重、閒置排程、上限保護）。
 * @param {string[]} paths
 * @param {{limit?: number}} [opts]
 * @returns {{queued: string[], skipped: number}}
 */
export function warmAssets(paths, opts = {}) {
  const list = Array.isArray(paths) ? paths : [];
  const limit = Math.max(0, Math.min(MAX_WARM_PATHS, Number(opts.limit) || MAX_WARM_PATHS));
  const accepted = [];
  let skipped = 0;

  for (const raw of list) {
    if (accepted.length >= limit) break;
    if (typeof raw !== 'string' || !raw) continue;
    if (requested.has(raw) || completed.has(raw)) {
      skipped += 1;
      continue;
    }
    requested.add(raw);
    accepted.push(raw);
  }

  stats.requested += accepted.length;
  stats.skipped += skipped;
  if (accepted.length > 0) {
    queue.push(...accepted);
    scheduleIdle(pump);
  }
  return { queued: accepted, skipped };
}

/** 暖機統計（供 UI 顯示與測試斷言）。 */
export function getPreloadStats() {
  return {
    ...stats,
    pending: queue.length,
    inFlight: active,
    unique: requested.size,
    currentStageKey,
  };
}

/** 重設暖機狀態（測試與新周目使用）。 */
export function resetPreloader() {
  requested.clear();
  completed.clear();
  queue.length = 0;
  active = 0;
  currentStageKey = '';
  stats.requested = 0;
  stats.loaded = 0;
  stats.failed = 0;
  stats.skipped = 0;
  stats.stages = 0;
}

/**
 * 依「當前年齡段 + 當前房間 + 已星標隊友」組出暖機清單。
 * 呼叫端負責把 NPC id 解析成 manifest 的 portraits 鍵（見 ui_room.js 的別名表）。
 *
 * @param {{manifest: object, age: number, gender?: string, tier?: number, portraitKeys?: string[], stageKeys?: string[]}} ctx
 * @returns {string[]}
 */
export function collectStageWarmPaths(ctx = {}) {
  const manifest = ctx.manifest || {};
  const age = Number(ctx.age);
  const stageKey = getAgeStageKey(Number.isFinite(age) ? age : 0);
  const gender = ctx.gender === 'female' ? 'female' : 'male';
  const tier = Math.max(1, Math.min(4, Math.trunc(Number(ctx.tier) || 1)));
  const out = [];

  // 1. 當前房間背景與家具（只在該階級會出現）
  for (const room of manifest.rooms || []) {
    if (typeof room === 'string' && room.includes(`tier${tier}_`)) out.push(room);
  }
  const furn = manifest.furniture && manifest.furniture[`tier${tier}`];
  if (Array.isArray(furn)) out.push(...furn.filter((p) => typeof p === 'string' && p));

  // 2. 當前性別＋當前年齡段的玩家立繪
  for (const p of manifest.player_portraits || []) {
    if (typeof p === 'string' && p.includes(`player_${gender}_${stageKey}_`)) out.push(p);
  }

  // 3. 已星標常駐隊友的當前年齡段立繪（最多 8 位，避免清單膨脹）
  const keys = Array.isArray(ctx.portraitKeys) ? ctx.portraitKeys.slice(0, 8) : [];
  const portraits = manifest.portraits || {};
  for (const key of keys) {
    const variants = portraits[key];
    if (!Array.isArray(variants)) continue;
    for (const p of variants) {
      if (typeof p === 'string' && p.includes(`_${stageKey}_`)) out.push(p);
    }
  }

  return out;
}

/**
 * 暖機當前階段資源。同一組（階段＋房間＋性別＋隊友）只執行一次，
 * 除非明確傳入 `force`。
 *
 * @param {object} run
 * @param {object} gameData
 * @param {{portraitKeys?: string[], force?: boolean}} [opts]
 * @returns {{ok: boolean, warmed: boolean, key: string, paths: string[]}}
 */
export function warmCurrentStage(run, gameData, opts = {}) {
  const manifest = gameData && gameData.assetsManifest;
  if (!run || !manifest) return { ok: false, warmed: false, key: '', paths: [] };

  const stageKey = getAgeStageKey(run.age);
  const gender = run.gender === 'female' ? 'female' : 'male';
  const tier = Math.max(1, Math.min(4, Math.trunc(Number(opts.tier) || Number(run.wealth && run.wealth.tier) || 1)));
  const keys = Array.isArray(opts.portraitKeys) ? opts.portraitKeys.slice(0, 8) : [];
  const key = `${stageKey}|${gender}|${tier}|${keys.join(',')}`;

  if (!opts.force && key === currentStageKey) {
    return { ok: true, warmed: false, key, paths: [] };
  }
  currentStageKey = key;
  stats.stages += 1;

  const paths = collectStageWarmPaths({
    manifest,
    age: run.age,
    gender,
    tier,
    portraitKeys: keys,
  });
  warmAssets(paths);
  return { ok: true, warmed: true, key, paths };
}

/**
 * 稽核：回報清單中是否混入了「應維持按需載入」的分組資源。
 * 測試用於確保結局 CG／事件 CG／遠征素材永遠不會被預載。
 *
 * @param {string[]} paths
 * @returns {{path: string, group: string}[]}
 */
export function findOnDemandViolations(paths) {
  const onDemand = Object.values(ASSET_POLICY).filter((p) => !p.warm);
  const list = Array.isArray(paths) ? paths : [];
  const hits = [];
  for (const p of list) {
    if (typeof p !== 'string') continue;
    for (const entry of onDemand) {
      const group = entry.group;
      if (group === 'audio') {
        if (p.includes('/audio/')) hits.push({ path: p, group });
        continue;
      }
      if (p.includes(`/cg/endings/`) && group === 'endings_cg') {
        hits.push({ path: p, group });
      } else if (p.includes('/cg/events/') && group === 'events_cg') {
        hits.push({ path: p, group });
      } else if (p.includes('/luxury/') && group === 'luxury') {
        hits.push({ path: p, group });
      } else if (p.includes('/relics/') && group === 'relics') {
        hits.push({ path: p, group });
      } else if (p.includes('/icons/') && group === 'icons') {
        hits.push({ path: p, group });
      } else if (p.includes('/badges/') && group === 'badges') {
        hits.push({ path: p, group });
      } else if (p.includes('/traits/') && group === 'traits') {
        hits.push({ path: p, group });
      }
    }
  }
  return hits;
}
