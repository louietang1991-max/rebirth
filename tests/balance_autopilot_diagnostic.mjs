/**
 * balance_autopilot_diagnostic.mjs — 需求四前置診斷：凍結陣型「掛機」量測
 *
 * 目的：用數據回答「35 歲後是否真的只要一套陣型按到結局」這個設計問題，
 *      再決定需求四（突發插隊／錨定／高壓互斥留白）該做幾項、從幾歲開始生效。
 *
 * 方法：玩家 22 歲第一次進入黃金衝刺期時「收斂一次陣型」，之後每回合原樣照抄座標、
 *      不對任何事件或狀態變化反應，一路跑到 80 歲。共量測兩條路線：
 *
 *        A 節能永續型：淨能量收支 ≤ 0、塞不下就放棄該方塊
 *                      （＝真人長期會收斂到的可持續陣型）
 *        B 塞滿棋盤型：不看能量、硬塞到棋盤滿為止，塞不下才壓在灰格上透支
 *                      （＝需求四假設的「懶得想、一套陣型硬塞到底」玩家）
 *
 *      22 歲前一律用「節能順序」成長（幼兒不可能過勞），22 歲才依路線分歧。
 *
 * 量測指標：
 *        (1) 原樣照抄成功／計畫被迫改變的回合比例 → 掛機是否可行
 *        (2) 棋盤飽和度、剩餘空格、是否仍存在 2×2 空位、平均被迫放棄方塊數
 *            → 需求四「突發插隊方塊」的形狀是否塞得下
 *        (3) 能否活到 80 歲與收尾資產 → 現行規則是否已經在懲罰零反應玩家
 *
 * 本腳本只斷言「不崩潰、0 NaN」等不變量；其餘為診斷輸出，不做假設性斷言。
 *
 * 已知刻意簡化：機器人未呼叫 prepareTurnResolution / resolveEventChoice，
 * 因此存活率只反映棋盤與能量懲罰，不含隨機事件風險（真實存活率只會更低）。
 */

import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';

if (typeof globalThis.localStorage === 'undefined') {
  const _mem = new Map();
  globalThis.localStorage = {
    getItem: (k) => (_mem.has(k) ? _mem.get(k) : null),
    setItem: (k, v) => _mem.set(String(k), String(v)),
    removeItem: (k) => _mem.delete(k),
    clear: () => _mem.clear(),
  };
}

import { createDefaultMeta, createInitialRun } from '../js/state.js';
import { populateMandatoryBlocks, canPlaceBlock, evaluateBackpack, getOccupiedCells } from '../js/backpack.js';
import { advanceToNextTurn, applyTurnPerformanceRoll, getStageInfo } from '../js/engine.js';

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

const actMap = new Map(gameData.activities.filter((a) => a && a.id).map((a) => [a.id, a]));

/** 塞滿棋盤型的候選順序（工作／學習優先，越前面越先被塞進棋盤）。 */
const WORK_ORDER = [
  'vanilla_act_part_time',
  'act_freelance',
  'act_read_books',
  'vanilla_act_self_study',
  'act_soc_dinner',
  'act_soc_call',
  'act_sport_jog',
  'act_sport_gym',
  'act_art_watercolor',
  'act_music_guitar',
  'act_ent_pc',
  'vanilla_act_cafe',
  'vanilla_act_rest',
  'act_travel_domestic',
];

/**
 * 節能永續型的候選順序：先放供能的休息／咖啡（淨能量為負），
 * 再依淨耗能由低到高塞入，直到累計淨耗能超過 0 為止。
 */
const SUSTAIN_ORDER = [
  'vanilla_act_rest',
  'vanilla_act_cafe',
  'act_read_books',
  'act_soc_call',
  'act_ent_pc',
  'vanilla_act_self_study',
  'act_soc_dinner',
  'act_art_watercolor',
  'act_sport_jog',
  'act_music_guitar',
  'act_travel_domestic',
  'act_sport_gym',
  'act_freelance',
  'vanilla_act_part_time',
];

const PROFILES = [
  { key: 'sustain', label: 'A 節能永續型', order: SUSTAIN_ORDER, energyNeutral: true, allowOverdraft: false },
  { key: 'maxfill', label: 'B 塞滿棋盤型', order: WORK_ORDER, energyNeutral: false, allowOverdraft: true },
];

const RUNS = 40;
const PHASES = [
  { key: 'prime', label: '黃金衝刺期 22–34.75' },
  { key: 'midlife', label: '中年守成期 35–54' },
  { key: 'late', label: '晚年終局期 55–80' },
];

/** 方塊的淨能量收支（消耗 − 回復）；≤ 0 代表這個方塊自己養得起自己。 */
function netEnergy(def) {
  const cost = Number(def?.cost?.energy) || 0;
  const gain = Number(def?.effects?.energy) || 0;
  return cost - gain;
}

/** 可重現的 PRNG，讓「掛機診斷」每次跑出同一組數字。 */
function mulberry32(seed) {
  let a = seed >>> 0;
  return function rand() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function newPhaseAcc() {
  return {
    turns: 0,
    exactMatch: 0,
    planIntact: 0,
    planChanged: 0,
    droppedSum: 0,
    occPctSum: 0,
    freeCellsSum: 0,
    free2x2Turns: 0,
    overdraftSum: 0,
    minFreeCells: Number.POSITIVE_INFINITY,
    lockedSum: 0,
    lesionSum: 0,
    // 收尾快照（每局離開該階段時累加一次，顯示時除以 reachedRuns）
    endMoney: 0,
    endHealth: 0,
    endMood: 0,
    reachedRuns: 0,
  };
}

/** 依序找落點：優先無透支（不壓鎖格／病變格）的位置；allowOverdraft 決定要不要退而求其次。 */
function pickSpot(bp, shape, allowOverdraft) {
  let fallback = null;
  for (let r = 0; r < bp.rows; r++) {
    for (let c = 0; c < bp.cols; c++) {
      const chk = canPlaceBlock(bp, shape, r, c);
      if (!chk.valid) continue;
      if (chk.overdraftCells.length === 0) return { r, c, overdraft: false };
      if (allowOverdraft && !fallback) fallback = { r, c, overdraft: true };
    }
  }
  return fallback;
}

function placeAt(run, act, r, c, tag) {
  const bp = run.backpack;
  bp.placedBlocks.push({
    instanceId: `bot_${tag}_${act.id}_${run.turn}_${r}_${c}`,
    activityId: act.id,
    r,
    c,
    rotation: 0,
    shape: act.shape,
    isMandatory: false,
    isNpcBlock: false,
    placedOrder: (bp.nextPlacedOrder = (bp.nextPlacedOrder || 1) + 1),
  });
}

/** 建立「收斂陣型」：依序貪婪塞入候選清單，記錄每個方塊的座標。 */
function buildTemplate(run, order, { energyNeutral = false, allowOverdraft = false } = {}) {
  const tpl = [];
  let net = 0;
  for (const actId of order) {
    const act = actMap.get(actId);
    if (!act || !Array.isArray(act.shape)) continue;
    const n = netEnergy(act);
    // 節能型：一旦再放下去就會入不敷出，就停止擴張陣型
    if (energyNeutral && tpl.length > 0 && net + n > 0) continue;
    const spot = pickSpot(run.backpack, act.shape, allowOverdraft);
    if (!spot) continue;
    placeAt(run, act, spot.r, spot.c, 'tpl');
    tpl.push({ id: actId, r: spot.r, c: spot.c, shape: act.shape });
    net += n;
  }
  return tpl;
}

/** 凍結陣型機器人：每回合原樣照抄，不因任何事件或狀態改變決定。 */
function applyTemplate(run, tpl, allowOverdraft) {
  const bp = run.backpack;
  const plan = [];
  let blockedAtTemplate = 0;
  let dropped = 0;
  let overdraftPlaces = 0;

  for (const e of tpl) {
    const act = actMap.get(e.id);
    const exact = canPlaceBlock(bp, e.shape, e.r, e.c);
    if (exact.valid) {
      placeAt(run, act, e.r, e.c, 'bot');
      plan.push(e.id);
      if (exact.overdraftCells.length > 0) overdraftPlaces += 1;
      continue;
    }
    blockedAtTemplate += 1;
    const spot = pickSpot(bp, e.shape, allowOverdraft);
    if (spot) {
      placeAt(run, act, spot.r, spot.c, 'bot');
      plan.push(e.id);
      if (spot.overdraft) overdraftPlaces += 1;
    } else {
      plan.push(null);
      dropped += 1;
    }
  }
  return { plan, blockedAtTemplate, dropped, overdraftPlaces };
}

/** 目前棋盤的空格統計（鎖格與病變格都不可放插隊方塊）。 */
function boardStats(run) {
  const bp = run.backpack;
  const rows = bp.rows;
  const cols = bp.cols;
  const blocked = new Set();
  for (const k of bp.lockedCells || []) blocked.add(k);
  for (const k of bp.lesionCells || []) blocked.add(k);
  for (const k of bp.lesionCoexistCells || []) blocked.add(k);

  const occupied = new Set();
  for (const pb of bp.placedBlocks || []) {
    if (!pb || !Array.isArray(pb.shape)) continue;
    for (const cell of getOccupiedCells(pb.shape, pb.r, pb.c)) occupied.add(cell.key);
  }

  let freeCells = 0;
  const freeGrid = [];
  for (let r = 0; r < rows; r++) {
    freeGrid.push([]);
    for (let c = 0; c < cols; c++) {
      const key = `${r},${c}`;
      const isFree = !blocked.has(key) && !occupied.has(key);
      freeGrid[r].push(isFree);
      if (isFree) freeCells += 1;
    }
  }

  let free2x2 = false;
  for (let r = 0; r + 1 < rows && !free2x2; r++) {
    for (let c = 0; c + 1 < cols; c++) {
      if (freeGrid[r][c] && freeGrid[r][c + 1] && freeGrid[r + 1][c] && freeGrid[r + 1][c + 1]) {
        free2x2 = true;
        break;
      }
    }
  }

  const usable = Math.max(1, rows * cols - blocked.size);
  const occPct = Math.round((occupied.size / usable) * 100);
  return { occPct, freeCells, free2x2, locked: (bp.lockedCells || []).length, lesion: (bp.lesionCells || []).length };
}

const acc = Object.fromEntries(
  PROFILES.map((pf) => [pf.key, Object.fromEntries(PHASES.map((p) => [p.key, newPhaseAcc()]))])
);
const survived80 = Object.fromEntries(PROFILES.map((pf) => [pf.key, 0]));
const turnCounts = Object.fromEntries(PROFILES.map((pf) => [pf.key, []]));
let crashes = 0;
let nanTurns = 0;

console.log(`\n=== 需求四前置診斷：凍結陣型掛機量測（${RUNS} 局 × ${PROFILES.length} 路線、固定陣型、零反應） ===`);

for (let i = 0; i < RUNS; i++) {
  const realRandom = Math.random;
  Math.random = mulberry32(1000 + i * 7919);
  try {
    for (const pf of PROFILES) {
      const meta = createDefaultMeta();
      meta.runCount = 1;
      const run = createInitialRun(meta, gameData, { originId: 'origin_classic', challengeIds: [] });
      run.unlockedActivities.push(...WORK_ORDER, ...SUSTAIN_ORDER);
      populateMandatoryBlocks(run, gameData.activities, gameData);

      let tpl = null;
      let childTpl = null;
      let prevPlan = null;
      let guard = 0;
      let lastPhase = null;

      while (run.alive && run.age < 80 && guard < 160) {
        guard += 1;
        const stage = getStageInfo(run.age);

        if (stage.stage === 'prime' && !tpl) {
          // 22 歲第一次進入黃金衝刺期：收斂出「這輩子就打這套」的陣型
          tpl = buildTemplate(run, pf.order, { energyNeutral: pf.energyNeutral, allowOverdraft: pf.allowOverdraft });
          prevPlan = JSON.stringify(tpl.map((e) => e.id));
        }

        let frozen = null;
        if (tpl) {
          frozen = applyTemplate(run, tpl, pf.allowOverdraft);
        } else {
          // 22 歲前的成長期：一律用節能順序填滿，不列入診斷統計
          if (!childTpl) childTpl = buildTemplate(run, SUSTAIN_ORDER, { energyNeutral: true });
          applyTemplate(run, childTpl, false);
        }

        const stats = boardStats(run);
        const a = acc[pf.key][stage.stage];
        if (a) {
          a.turns += 1;
          a.occPctSum += stats.occPct;
          a.freeCellsSum += stats.freeCells;
          a.lockedSum += stats.locked;
          a.lesionSum += stats.lesion;
          if (stats.free2x2) a.free2x2Turns += 1;
          if (stats.freeCells < a.minFreeCells) a.minFreeCells = stats.freeCells;
          if (frozen) {
            const planSig = JSON.stringify(frozen.plan);
            if (frozen.blockedAtTemplate === 0) a.exactMatch += 1;
            if (frozen.dropped === 0) a.planIntact += 1;
            if (planSig !== prevPlan) a.planChanged += 1;
            a.droppedSum += frozen.dropped;
            a.overdraftSum += frozen.overdraftPlaces;
            prevPlan = planSig;
          }
          if (lastPhase && lastPhase !== stage.stage) {
            const done = acc[pf.key][lastPhase];
            done.endMoney += run.money;
            done.endHealth += run.health;
            done.endMood += run.mood;
          }
          lastPhase = stage.stage;
        }

        const ev = evaluateBackpack(run, gameData);
        applyTurnPerformanceRoll(run, meta, gameData, ev, { total: 22 });
        const adv = advanceToNextTurn(run, meta, gameData);

        for (const v of [run.age, run.money, run.health, run.energy, run.mood, run.worldlyScore]) {
          if (!Number.isFinite(v)) nanTurns += 1;
        }

        if (adv?.ended) break;
      }

      if (run.age >= 80) survived80[pf.key] += 1;
      for (const p of PHASES) {
        const a = acc[pf.key][p.key];
        if (lastPhase === p.key) {
          a.endMoney += run.money;
          a.endHealth += run.health;
          a.endMood += run.mood;
        }
        if (a.turns > 0) a.reachedRuns += 1;
      }
      turnCounts[pf.key].push(guard);
    }
  } catch (err) {
    crashes += 1;
    console.log(`  [局 ${i + 1}] 例外：${err && err.message}`);
  } finally {
    Math.random = realRandom;
  }
}

console.log(`\n  模擬局數：${RUNS} 局／路線（例外 ${crashes} 局、非有限數值 ${nanTurns} 回合）`);
for (const pf of PROFILES) {
  const avg = turnCounts[pf.key].reduce((s, v) => s + v, 0) / Math.max(1, turnCounts[pf.key].length);
  console.log(
    `  ${pf.label}：活至 80 歲 ${survived80[pf.key]}/${RUNS} 局（${Math.round(
      (survived80[pf.key] / RUNS) * 100
    )}%）、平均壽命回合 ${avg.toFixed(1)}`
  );
}
console.log('  註：機器人未呼叫 resolveEventChoice，上述存活率未含隨機事件風險（真實只會更低）。');
console.log('      「透支落點」＝平均每回合有多少個方塊被迫壓在鎖格／病變格上；>0 代表棋盤已無乾淨空位。');

console.log(
  '\n  階段                 | 回合數 | 原樣照抄成功 | 計畫未被逼改 | 計畫曾被逼改 | 平均放棄 | 平均佔格 | 平均空格 | 有 2×2 空位 | 最低空格 | 透支落點 | 鎖格 | 病變'
);
console.log(
  '  ---------------------|--------|--------------|--------------|--------------|----------|----------|----------|-------------|----------|----------|------|------'
);
for (const pf of PROFILES) {
  for (const p of PHASES) {
    const a = acc[pf.key][p.key];
    if (a.turns === 0) continue;
    const t = a.turns;
    const runs = Math.max(1, a.reachedRuns);
    const pct = (n) => `${Math.round((n / t) * 100)}%`;
    const minFree = Number.isFinite(a.minFreeCells) ? a.minFreeCells : 0;
    console.log(
      `  ${`${pf.label.slice(0, 1)} ${p.label}`.padEnd(19)} | ${String(Math.round(t / runs)).padStart(6)} | ` +
        `${pct(a.exactMatch).padStart(12)} | ${pct(a.planIntact).padStart(12)} | ${pct(a.planChanged).padStart(12)} | ` +
        `${(a.droppedSum / t).toFixed(1).padStart(8)} | ${String(Math.round(a.occPctSum / t)).padStart(7)}% | ` +
        `${(a.freeCellsSum / t).toFixed(1).padStart(8)} | ${pct(a.free2x2Turns).padStart(11)} | ${String(minFree).padStart(8)} | ` +
        `${(a.overdraftSum / t).toFixed(1).padStart(8)} | ${(a.lockedSum / t).toFixed(1).padStart(4)} | ${(a.lesionSum / t).toFixed(2).padStart(5)}`
    );
  }
}

console.log('\n  階段收尾快照（平均）          | 現金 | 健康 | 心態');
console.log('  ------------------------------|------|------|------');
for (const pf of PROFILES) {
  for (const p of PHASES) {
    const a = acc[pf.key][p.key];
    if (a.turns === 0) continue;
    const runs = Math.max(1, a.reachedRuns);
    console.log(
      `  ${`${pf.label.slice(0, 1)} ${p.label}`.padEnd(29)} | ${Math.round(a.endMoney / runs).toLocaleString('en-US').padStart(4)} | ` +
        `${Math.round(a.endHealth / runs).toString().padStart(4)} | ${Math.round(a.endMood / runs).toString().padStart(4)}`
    );
  }
}

// 只斷言不變量：不崩潰、0 NaN
assert.equal(nanTurns, 0, `出現 ${nanTurns} 個非有限數值`);
assert.ok(crashes === 0, `診斷過程出現 ${crashes} 局例外`);
for (const pf of PROFILES) {
  assert.ok(acc[pf.key].prime.turns > 0, `${pf.label} 未產生任何黃金衝刺期樣本`);
}
assert.ok(acc.sustain.midlife.turns > 0, '節能永續型未產生任何中年守成期樣本');

console.log('\n=== 診斷完成（僅斷言 0 崩潰 / 0 NaN，結論請見上方量測表） ===\n');
