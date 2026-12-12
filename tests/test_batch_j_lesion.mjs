import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { createDefaultMeta as createInitialMeta, createInitialRun, normalizeRun } from '../js/state.js';
import {
  LESION_CONFIG,
  getLesionCellKeys,
  getLesionSpawnChance,
  generateTurnLesions,
  computePrivateLesionCost,
  getLesionCareCompanions,
  prepareLesionTreatment,
  checkLesionHospitalization,
  resolveLesionTreatment,
  setLesionCoexist,
  getLesionSummary,
} from '../js/backpack.js';
import { getLesionRiskMultiplier, getVitalsConfig } from '../js/vitals.js';
import { advanceToNextTurn } from '../js/engine.js';
import {
  ASSET_POLICY,
  AGE_STAGE_KEYS,
  getAgeStageKey,
  collectStageWarmPaths,
  warmCurrentStage,
  warmAssets,
  getPreloadStats,
  resetPreloader,
  findOnDemandViolations,
} from '../js/assets.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

function loadJson(rel) {
  return JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));
}

const gameData = {
  activities: loadJson('data/activities.json'),
  events: loadJson('data/events.json'),
  traits: loadJson('data/traits.json'),
  npcs: loadJson('data/npcs.json'),
  wealth: loadJson('data/wealth.json'),
  arkOsData: loadJson('data/ark_os_true_ending.json'),
  parentsArc: loadJson('data/parents_arc.json'),
  npcSocial: loadJson('data/npc_social.json'),
  pets: loadJson('data/pets.json'),
  skillMastery: loadJson('data/skill_mastery.json'),
  familyAndMarriage: loadJson('data/family_and_marriage.json'),
  venturesAndMarkets: loadJson('data/ventures_and_markets.json'),
  legacyAndEndings: loadJson('data/legacy_and_endings.json'),
  livingRoomAndPerks: loadJson('data/living_room_and_perks.json'),
  vitalsBalance: loadJson('data/vitals_balance.json'),
  expeditions: loadJson('data/expeditions.json'),
  assetsManifest: loadJson('data/assets_manifest.json'),
};

/** 以指定序列取代 Math.random，確保生成／擴散路徑完全確定。 */
function withRandom(values, fn) {
  const orig = Math.random;
  let i = 0;
  Math.random = () => {
    const v = values[Math.min(i, values.length - 1)];
    i += 1;
    return v;
  };
  try {
    return fn();
  } finally {
    Math.random = orig;
  }
}

/** 建立 7×7 空背包的 60 歲以上角色。 */
function makeElderRun(overrides = {}) {
  const run = createInitialRun(createInitialMeta());
  run.age = 62;
  run.stage = 'late';
  run.turn = 10;
  run.health = 80;
  run.mood = 80;
  run.money = 1000000;
  run.backpack = {
    cols: 7,
    rows: 7,
    gridSize: '7x7',
    lockedCells: [],
    pendingPenaltyLocks: 0,
    outsourcedMandatoryIds: [],
    placedBlocks: [],
    nextPlacedOrder: 1,
    lastTurnLayout: [],
    lesionCells: [],
    lesionCoexistCells: [],
    lesionStats: { spawned: 0, cured: 0, spread: 0, coexist: 0, hospitalizations: 0 },
    lesionLastTreatTurn: 0,
    lesionSpawnTurn: 0,
  };
  Object.assign(run, overrides);
  return run;
}

/** 7×7 棋盤的中央 3×3 範圍（rows 2–4 / cols 2–4）。 */
const CENTER_KEYS = new Set([
  '2,2', '2,3', '2,4',
  '3,2', '3,3', '3,4',
  '4,2', '4,3', '4,4',
]);

console.log('=== Batch J 需求五「60 歲中央病變灰格」＋ 三項體感／工程補強專項測試 ===');

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`  [PASS] ${passed}. ${name}`);
}

// 1. 60 歲門檻與機率曲線
test('病變只在 60 歲後生成，機率隨年齡遞增、隨健康惡化上升並封頂 45%', () => {
  const young = makeElderRun({ age: 40 });
  assert.equal(getLesionSpawnChance(young, gameData), 0, '40 歲不應有病變生成機率');
  assert.equal(generateTurnLesions(young, gameData).spawned, false);
  assert.equal(generateTurnLesions(young, gameData).reason, '尚未達 60 歲');
  assert.equal(young.backpack.lesionCells.length, 0);

  const at60 = makeElderRun({ age: 60, health: 100 });
  const at70 = makeElderRun({ age: 70, health: 100 });
  assert.ok(Math.abs(getLesionSpawnChance(at60, gameData) - 0.1) < 1e-9, '60 歲且健康滿值機率應為基準 10%');
  assert.ok(getLesionSpawnChance(at70, gameData) > getLesionSpawnChance(at60, gameData), '機率應隨年齡遞增');

  const weak = makeElderRun({ age: 60, health: 20 });
  assert.ok(getLesionSpawnChance(weak, gameData) > getLesionSpawnChance(at60, gameData), '健康越差機率越高');

  const extreme = makeElderRun({ age: 79, health: 5 });
  assert.equal(getLesionSpawnChance(extreme, gameData), LESION_CONFIG.spawn.maxChance, '機率上限應封頂在 45%');
});

// 2. 養生資源降低發病風險
test('崑崙長生玉髓 ×0.6、私人御醫 ×0.7 疊加後受限於 0.35 下限', () => {
  const base = makeElderRun({ age: 70 });
  assert.equal(getLesionRiskMultiplier(base, gameData).multiplier, 1);

  const jade = makeElderRun({ age: 70 });
  jade.expedition = { equippedRelics: ['relic_kunlun_jade'] };
  const jadeMul = getLesionRiskMultiplier(jade, gameData);
  assert.ok(Math.abs(jadeMul.multiplier - 0.6) < 1e-9);
  assert.ok(jadeMul.breakdown.some((b) => b.label.includes('崑崙')));

  const doctor = makeElderRun({ age: 70 });
  doctor.wealth.staffIds = ['staff_doctor'];
  assert.ok(Math.abs(getLesionRiskMultiplier(doctor, gameData).multiplier - 0.7) < 1e-9);

  const both = makeElderRun({ age: 70 });
  both.expedition = { equippedRelics: ['relic_kunlun_jade'] };
  both.wealth.staffIds = ['staff_doctor'];
  assert.ok(Math.abs(getLesionRiskMultiplier(both, gameData).multiplier - 0.42) < 1e-9);
  assert.ok(getLesionRiskMultiplier(both, gameData).multiplier >= 0.35);
});

// 3. 生成位置限定中央 3×3 並避開鎖格與已佔用格
test('病變灰格只在中央 3×3 生成，且不覆蓋邊緣老化鎖格與已放置方塊', () => {
  const run = makeElderRun();
  run.backpack.lockedCells = ['2,2'];
  run.backpack.placedBlocks = [{ id: 'blk_a', shape: [[1]], r: 4, c: 4, activityId: 'work_overtime' }];

  const blockedPool = new Set(['2,2', '4,4']);
  const hits = new Set();
  for (let i = 0; i < 7; i++) {
    run.backpack.lesionCells = [];
    // 第一個隨機值用於通過機率檢定，第二個用於挑選空格
    const res = withRandom([0, i / 7], () => generateTurnLesions(run, gameData));
    assert.equal(res.spawned, true);
    assert.ok(CENTER_KEYS.has(res.cellKey), `生成位置 ${res.cellKey} 應落在中央 3×3`);
    assert.equal(blockedPool.has(res.cellKey), false, `不可生成於 ${res.cellKey}`);
    hits.add(res.cellKey);
  }
  assert.equal(hits.size, 7, '中央 3×3 扣除封鎖格後 7 格應都能被抽到');
});

// 4. 活性上限 6 格
test('活性病變達 6 格上限後不再生成新灰格', () => {
  const run = makeElderRun();
  run.backpack.lesionCells = ['2,2', '2,3', '2,4', '3,2', '3,3', '3,4'];
  const res = withRandom([0, 0], () => generateTurnLesions(run, gameData));
  assert.equal(res.spawned, false);
  assert.equal(res.reason, '已達病變格上限');
  assert.equal(run.backpack.lesionCells.length, 6);
});

// 5. 公營醫療
test('基礎公營醫療：$20,000、檢定難度 13、體魄加值、額外鎖定 2 格休養並於成功後清除灰格', () => {
  const run = makeElderRun();
  run.backpack.lesionCells = ['3,3'];
  run.attributes.body = 20;

  const prep = prepareLesionTreatment(run, '3,3', 'public', gameData);
  assert.equal(prep.ok, true, prep.reason || '');
  assert.equal(prep.cost, 20000);
  assert.equal(prep.extraRestLocks, 2);
  assert.equal(prep.check.difficulty, 13);
  assert.equal(prep.check.attrKey, 'body', '治療檢定應以體魄加值');
  assert.equal(prep.check.skillKey, null, '治療檢定不綁定技能');
  assert.equal(prep.check.attrValue, 20);

  const moneyBefore = run.money;
  const res = resolveLesionTreatment(run, '3,3', 'public', true, gameData);
  assert.equal(res.success, true);
  assert.deepEqual(res.cleared, ['3,3']);
  assert.equal(run.money, moneyBefore - 20000);
  assert.equal(run.backpack.pendingPenaltyLocks, 2);
  assert.deepEqual(run.backpack.lesionCells, []);
  assert.equal(run.backpack.lesionStats.cured, 1);
});

// 6. 頂級私家治療
test('頂級私家／標靶治療：固定 $30 萬＋總資產 0.4%（封頂 20 億），私人御醫半價並檢定 +3', () => {
  const poor = makeElderRun({ money: 100000000 });
  assert.equal(computePrivateLesionCost(poor, gameData), 300000 + 100000000 * 0.004);

  // 資產 0.4% 觸頂時不得超過 20 億上限
  const rich = makeElderRun({ money: 1000000000000 });
  assert.equal(computePrivateLesionCost(rich, gameData), LESION_CONFIG.treatments.private.maxCost);

  const doctor = makeElderRun({ money: 100000000 });
  doctor.wealth.staffIds = ['staff_doctor'];
  assert.equal(computePrivateLesionCost(doctor, gameData), Math.round((300000 + 400000) * 0.5));

  doctor.backpack.lesionCells = ['3,3'];
  const prep = prepareLesionTreatment(doctor, '3,3', 'private', gameData);
  assert.equal(prep.ok, true, prep.reason || '');
  assert.equal(prep.check.bonusFlat, 3, '私人御醫應提供檢定 +3');
  assert.equal(prep.check.difficulty, 9);
});

// 7. 親友貼身護理
test('親友貼身護理：須有配偶／子女／陳醫生方塊正交相鄰才可啟動，加值分別 +4 / +3 / +6', () => {
  const run = makeElderRun();
  run.backpack.lesionCells = ['3,3'];
  run.marriage = { spouseId: 'npc_spouse_x' };

  assert.equal(prepareLesionTreatment(run, '3,3', 'care', gameData).ok, false, '無相鄰護理人選時應拒絕');

  run.backpack.placedBlocks = [
    { id: 'p_spouse', shape: [[1]], r: 2, c: 3, isNpcBlock: true, npcId: 'npc_spouse_x' },
    { id: 'p_child', shape: [[1]], r: 4, c: 3, isChildBlock: true },
  ];
  const care = getLesionCareCompanions(run, '3,3');
  assert.equal(care.spouse, true);
  assert.equal(care.child, true);
  assert.equal(care.bonus, 4 + 3);

  const prep = prepareLesionTreatment(run, '3,3', 'care', gameData);
  assert.equal(prep.ok, true);
  assert.equal(prep.check.bonusFlat, 7);
  assert.equal(prep.check.difficulty, 11);

  // 斜角不算正交相鄰
  run.backpack.placedBlocks = [
    { id: 'p_diag', shape: [[1]], r: 2, c: 2, isNpcBlock: true, npcId: 'npc_spouse_x' },
  ];
  assert.equal(prepareLesionTreatment(run, '3,3', 'care', gameData).ok, false);

  // 未救下陳醫生時不算加值
  const ethanRun = makeElderRun();
  ethanRun.backpack.lesionCells = ['3,3'];
  ethanRun.npcCrises = { rescuedIds: [] };
  ethanRun.backpack.placedBlocks = [
    { id: 'p_ethan', shape: [[1]], r: 3, c: 4, isNpcBlock: true, npcId: 'golden_npc_ethan' },
  ];
  assert.equal(getLesionCareCompanions(ethanRun, '3,3').bonus, 0);
  ethanRun.npcCrises = { rescuedIds: ['golden_npc_ethan'] };
  assert.equal(getLesionCareCompanions(ethanRun, '3,3').bonus, 6);
});

// 8. 治療失敗擴散
test('治療失敗：病變向正交鄰格擴散 1 格並扣健康 -5、心態 -3', () => {
  const run = makeElderRun();
  run.backpack.lesionCells = ['3,3'];
  const healthBefore = run.health;
  const moodBefore = run.mood;

  const res = withRandom([0], () => resolveLesionTreatment(run, '3,3', 'public', false, gameData));
  assert.equal(res.ok, true);
  assert.equal(res.success, false);
  assert.ok(res.spreadTo, '應向周邊擴散 1 格');
  assert.deepEqual(new Set(run.backpack.lesionCells), new Set(['3,3', res.spreadTo]));
  assert.equal(run.health, healthBefore - LESION_CONFIG.spread.healthPenalty);
  assert.equal(run.mood, moodBefore - LESION_CONFIG.spread.moodPenalty);
  assert.equal(run.backpack.lesionStats.spread, 1);
  assert.equal(res.hospitalized, false, '未達 6 格不應觸發強制住院');
});

// 9. 每回合限一次治療
test('每回合僅能進行一次治療介入', () => {
  const run = makeElderRun();
  run.backpack.lesionCells = ['2,2', '4,4'];
  assert.equal(prepareLesionTreatment(run, '2,2', 'public', gameData).ok, true);
  resolveLesionTreatment(run, '2,2', 'public', true, gameData);

  const again = prepareLesionTreatment(run, '4,4', 'public', gameData);
  assert.equal(again.ok, false);
  assert.ok(again.reason.includes('本回合'));

  run.turn += 1;
  assert.equal(prepareLesionTreatment(run, '4,4', 'public', gameData).ok, true, '下一回合應可再次治療');
});

// 10. 6 格上限強制住院
test('活性病變達 6 格上限觸發強制住院：沿用既有住院扣款、清除 2 格並將健康拉回 38', () => {
  const run = makeElderRun({ health: 20 });
  run.money = 1000000;
  run.backpack.lesionCells = ['2,2', '2,3', '2,4', '3,2', '3,3', '3,4'];

  const cfg = getVitalsConfig(gameData).hospitalization;
  const hos = checkLesionHospitalization(run, gameData);
  assert.equal(hos.triggered, true);
  assert.equal(hos.cleared.length, LESION_CONFIG.hospitalization.clearCount);
  assert.equal(hos.fee, Math.round(1000000 * cfg.moneyRatio));
  assert.equal(run.money, 1000000 - hos.fee);
  assert.equal(run.backpack.lesionCells.length, 4);
  assert.equal(run.backpack.lesionStats.hospitalizations, 1);
  assert.equal(run.backpack.lesionStats.cured, 2);
  assert.equal(run.health, LESION_CONFIG.hospitalization.stabilizeHealthTo);

  // 扣款下限與上限仍受 vitals 參數約束
  const broke = makeElderRun({ health: 20 });
  broke.money = 10000;
  broke.backpack.lesionCells = ['2,2', '2,3', '2,4', '3,2', '3,3', '3,4'];
  assert.equal(checkLesionHospitalization(broke, gameData).fee, cfg.minFee);

  const tycoon = makeElderRun({ health: 20 });
  tycoon.money = 100000000;
  tycoon.backpack.lesionCells = ['2,2', '2,3', '2,4', '3,2', '3,3', '3,4'];
  assert.equal(checkLesionHospitalization(tycoon, gameData).fee, cfg.maxFee);
});

// 11. 帶病共存安全閥
test('帶病共存安全閥：活性灰格轉為永久共存格後不再擴散也不再計入活性上限', () => {
  const run = makeElderRun();
  run.backpack.lesionCells = ['3,3'];

  const res = setLesionCoexist(run, '3,3', gameData);
  assert.equal(res.ok, true);
  const sets = getLesionCellKeys(run);
  assert.deepEqual(sets.active, []);
  assert.deepEqual(sets.coexist, ['3,3']);
  assert.equal(run.backpack.lesionStats.coexist, 1);

  const sum = getLesionSummary(run, gameData);
  assert.equal(sum.active, 0);
  assert.equal(sum.coexist, 1);
  assert.equal(sum.maxCells, 6);
  assert.equal(sum.treatedThisTurn, true, '共存操作視為本回合已介入');

  // 共存格不會被再次生成覆蓋，也不算活性上限
  const gen = withRandom([0, 0], () => generateTurnLesions(run, gameData));
  assert.equal(gen.spawned, true);
  assert.notEqual(gen.cellKey, '3,3');
  assert.equal(run.backpack.lesionCells.length, 1);
});

// 12. 引擎接線
test('engine.advanceToNextTurn 於 60 歲後寫入病變生成日誌與灰格', () => {
  const meta = createInitialMeta();
  const run = makeElderRun({ age: 61 });
  run.backpack = { cols: 7, rows: 7, gridSize: '7x7', placedBlocks: [], lockedCells: [], pendingPenaltyLocks: 0, nextPlacedOrder: 1 };

  withRandom([0, 0], () => advanceToNextTurn(run, meta, gameData));

  assert.equal(run.backpack.lesionCells.length, 1, '60 歲後回合推進應生成 1 格病變灰格');
  assert.ok(CENTER_KEYS.has(run.backpack.lesionCells[0]), '生成位置應落在中央 3×3');
  assert.equal(run.backpack.lesionStats.spawned, 1);
  assert.ok(
    run.logs.some((l) => String(l.text || '').includes('突發病變')),
    '應寫入突發病變日誌'
  );
});

// 13. 舊存檔相容
test('舊存檔 normalizeRun 無痛補齊病變欄位、npcFocusIds 且聚焦名單上限 8 位', () => {
  const legacy = normalizeRun({
    turn: 5,
    age: 70,
    stage: 'late',
    money: 1000,
    backpack: { cols: 7, rows: 7, gridSize: '7x7', placedBlocks: [], lockedCells: [] },
  });
  assert.deepEqual(legacy.backpack.lesionCells, []);
  assert.deepEqual(legacy.backpack.lesionCoexistCells, []);
  assert.deepEqual(legacy.backpack.lesionStats, {
    spawned: 0,
    cured: 0,
    spread: 0,
    coexist: 0,
    hospitalizations: 0,
  });
  assert.equal(legacy.backpack.lesionLastTreatTurn, 0);
  assert.deepEqual(legacy.npcFocusIds, []);

  // 非法座標與重複值過濾
  const dirty = normalizeRun({
    turn: 5,
    age: 70,
    stage: 'late',
    backpack: {
      lesionCells: ['3,3', '3,3', 'bad', '', null, ' 4,4 '],
      lesionCoexistCells: ['4,4', '9,9'],
      lesionLastTreatTurn: -3,
    },
    npcFocusIds: Array.from({ length: 12 }, (_, i) => `npc_${i}`),
  });
  assert.deepEqual(dirty.backpack.lesionCells, ['3,3', '4,4']);
  assert.deepEqual(dirty.backpack.lesionCoexistCells, ['9,9'], '共存格不可與活性格重疊');
  assert.equal(dirty.backpack.lesionLastTreatTurn, 0);
  assert.equal(dirty.npcFocusIds.length, 8, 'NPC 單局聚焦名單最多 8 位');
});

// 14. 補強 C：分階段懶載入策略
test('分階段懶載入：只暖機當前年齡段立繪與當前房間，結局／事件 CG 與音檔一律維持按需載入', () => {
  // 策略稽核表：高風險分組必須維持按需載入，不得被暖機清單納入
  for (const group of ['endings_cg', 'events_cg', 'luxury', 'relics', 'audio', 'icons', 'badges', 'traits', 'scenes']) {
    assert.equal(ASSET_POLICY[group].warm, false, `${group} 應維持按需載入`);
  }
  for (const group of ['rooms', 'furniture', 'player_portraits', 'portraits']) {
    assert.equal(ASSET_POLICY[group].warm, true, `${group} 允許低併發暖機`);
  }

  // 年齡段分級
  assert.equal(getAgeStageKey(6), 'child');
  assert.equal(getAgeStageKey(15), 'teen');
  assert.equal(getAgeStageKey(25), 'young_adult');
  assert.equal(getAgeStageKey(45), 'middle_age');
  assert.equal(getAgeStageKey(70), 'senior');
  assert.equal(AGE_STAGE_KEYS.length, 5);

  resetPreloader();
  const manifest = gameData.assetsManifest;
  const paths = collectStageWarmPaths({
    manifest,
    age: 62,
    gender: 'male',
    tier: 2,
    portraitKeys: ['ethan'],
  });
  assert.ok(paths.length > 0, '應組出當前階段暖機清單');
  assert.ok(paths.every((p) => !p.includes('/cg/')), '暖機清單不可混入任何 CG');
  assert.ok(paths.every((p) => !p.includes('/audio/')), '暖機清單不可混入音檔');
  assert.ok(paths.some((p) => p.includes('player_male_senior_')), '應包含當前一性別／年齡段玩家立繪');
  assert.ok(paths.some((p) => p.includes('tier2_')), '應只包含當前財富階級房間素材');
  assert.equal(findOnDemandViolations(paths).length, 0, '暖機清單不得含按需載入資源');

  const run = makeElderRun({ age: 62 });
  const first = warmCurrentStage(run, gameData, { tier: 2, portraitKeys: ['ethan'] });
  assert.equal(first.ok, true);
  assert.equal(first.warmed, true);
  const second = warmCurrentStage(run, gameData, { tier: 2, portraitKeys: ['ethan'] });
  assert.equal(second.warmed, false, '同一階段＋房間＋隊友組合只暖機一次');
  assert.equal(getPreloadStats().currentStageKey.split('|')[0], 'senior');

  // 稽核函式能正確攔截違規路徑
  const violations = findOnDemandViolations([
    './assets/game/cg/endings/cg_ending_good.png',
    './assets/game/cg/events/evt_death_1.png',
    './assets/game/audio/bgm_main.mp3',
    './assets/game/player_portraits/player_male_senior_normal.png',
  ]);
  assert.equal(violations.length, 3);
  assert.deepEqual(new Set(violations.map((v) => v.group)), new Set(['endings_cg', 'events_cg', 'audio']));

  // Node 環境下暖機必須 no-op：不建立 Image、不進入飛行中，且同一路徑終身只排入一次
  const beforeStats = getPreloadStats();
  const nodeWarm = warmAssets(['./assets/game/rooms/x.png', './assets/game/rooms/x.png']);
  assert.deepEqual(nodeWarm.queued, ['./assets/game/rooms/x.png']);
  assert.equal(nodeWarm.skipped, 1, '重複路徑應被去重');
  assert.equal(getPreloadStats().inFlight, 0, 'Node 環境不進行實際下載');
  assert.equal(getPreloadStats().unique, beforeStats.unique + 1);
});

// 15. 補強 C：按需載入屬性覆核
test('<img> 標籤於遠征與結局 CG 一律標註 loading="lazy" 以配合分階段懶載入', () => {
  const targets = ['js/ui_expedition.js', 'js/ui_legacy.js', 'js/ui_room.js'];
  const imgRe = /<img\b[^>]*>/g;
  const offenders = [];

  for (const rel of targets) {
    const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    for (const tag of src.match(imgRe) || []) {
      const isCg = /exp-cg-img|exp-relic-icon|cg-|cg__|lightbox/.test(tag);
      if (!isCg) continue;
      if (!/loading="lazy"/.test(tag)) offenders.push(`${rel}: ${tag.slice(0, 90)}`);
    }
  }
  assert.deepEqual(offenders, [], `以下 CG 圖片缺 loading="lazy"：\n${offenders.join('\n')}`);
});

console.log(`🎉 Batch J 專項測試全部通過：${passed} / ${passed}`);
