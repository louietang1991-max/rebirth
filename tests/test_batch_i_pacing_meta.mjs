import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  createDefaultMeta as createInitialMeta,
  createInitialRun,
  normalizeRun,
} from '../js/state.js';
import {
  getStageInfo,
  getEventEffectiveContext,
  pickPendingEvents,
  resolveEventChoice,
  advanceToNextTurn,
  activateSkillUltimate,
  recordAnomalyHeat,
  getParentsSummary,
  applyTurnPerformanceRoll,
} from '../js/engine.js';
import {
  evaluateBackpackOverloadTax,
  getAgeHealthDecay,
} from '../js/vitals.js';
import {
  applyWealthTurnPassive,
  getHighWealthGovernanceProfile,
} from '../js/wealth.js';
import {
  advanceMarketAndCompanyTurn,
  foundCompany,
} from '../js/venture.js';
import {
  isExpeditionUnlocked,
  getScaledExpeditionParams,
  canStartExpedition,
  startExpedition,
} from '../js/expedition.js';
import { isActivityAvailableForRun } from '../js/backpack.js';
import { buildNpcCrisisEvent, NPC_CRISIS_DEFS } from '../js/npc_crises.js';
import {
  getEffectiveCardGrid,
  getCardView,
  scratchCell,
  triggerArkCardInterference,
} from '../js/scratchcard.js';
import { settleRunLegacyAndKarma } from '../js/legacy.js';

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
};

console.log('=== Batch I 系統升級專項測試（需求 1、2、3、6 ＋ 中年投資複利校準）===');

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`  [PASS] ${passed}. ${name}`);
}

// 1. 需求一：四階段時間流速與 midlife 相容
test('四階段時間流速（6-21: 0.5 / 22-34: 0.25 / 35-54: 1 / 55-80: 2）與總回合數校準', () => {
  assert.deepEqual(getStageInfo(6), { stage: 'student', label: '求學期', ageStep: 0.5 });
  assert.deepEqual(getStageInfo(21.5), { stage: 'student', label: '求學期', ageStep: 0.5 });
  assert.deepEqual(getStageInfo(22), { stage: 'prime', label: '黃金衝刺期', ageStep: 0.25 });
  assert.deepEqual(getStageInfo(34.75), { stage: 'prime', label: '黃金衝刺期', ageStep: 0.25 });
  assert.deepEqual(getStageInfo(35), { stage: 'midlife', label: '中年守成期', ageStep: 1 });
  assert.deepEqual(getStageInfo(54), { stage: 'midlife', label: '中年守成期', ageStep: 1 });
  assert.deepEqual(getStageInfo(55), { stage: 'late', label: '晚年終局期', ageStep: 2 });
  assert.deepEqual(getStageInfo(78), { stage: 'late', label: '晚年終局期', ageStep: 2 });

  // 模擬 6 歲走到 80 歲：32 + 52 + 20 + 13 = 117 回合，其中 35-54 歲精準佔 20 回合
  let age = 6;
  let totalTurns = 0;
  let midlifeTurns = 0;
  while (age < 80) {
    const info = getStageInfo(age);
    if (info.stage === 'midlife') midlifeTurns += 1;
    age = Math.round((age + info.ageStep) * 100) / 100;
    totalTurns += 1;
  }
  assert.equal(midlifeTurns, 20, '35–54 歲應精準為 20 回合（1 年/回合）');
  assert.equal(totalTurns, 117, '6–80 歲總回合應為 117 回合');

  // 確認 midlife 能相容原標註 ['late'] 的活動方塊
  const lateOnlyAct = gameData.activities.find(
    (a) => Array.isArray(a.stages) && a.stages.includes('late') && !a.stages.includes('prime')
  );
  if (lateOnlyAct) {
    const runMid = createInitialRun(createInitialMeta());
    runMid.age = Math.max(40, Number(lateOnlyAct.minAge) || 40);
    runMid.stage = 'midlife';
    assert.equal(
      isActivityAvailableForRun(lateOnlyAct, runMid),
      true,
      `midlife 階段應相容原 late 活動 ${lateOnlyAct.id}`
    );
  }
});

// 2. 需求一（關鍵校準）：35–54 歲投資與資產複利等比校準，避免翻倍快一倍
test('35–54 歲高資產治理、破億前幕僚、投資方塊與個人企業複利等比校準（2 回合 midlife ≈ 1 回合 late）', () => {
  const meta = createInitialMeta();

  // (a) 破億高資產治理（$2 億親管）
  const runMidGov = createInitialRun(meta);
  runMidGov.age = 40;
  runMidGov.stage = 'midlife';
  runMidGov.money = 2e8;
  runMidGov.skills.invest = 30;
  runMidGov.backpack.placedBlocks = [{ id: 'wg_1', activityId: 'wealth_gov_block', isWealthGovBlock: true, cells: 24 }];
  const evalObj = { blocks: [{ activityId: 'wealth_gov_block', isWealthGovBlock: true, cells: 24 }] };
  applyWealthTurnPassive(runMidGov, meta, gameData, evalObj, 1.0);
  runMidGov.age = 41;
  applyWealthTurnPassive(runMidGov, meta, gameData, evalObj, 1.0);
  const midGovGrowth2Yrs = runMidGov.money / 2e8 - 1;

  const runLateGov = createInitialRun(meta);
  runLateGov.age = 56;
  runLateGov.stage = 'late';
  runLateGov.money = 2e8;
  runLateGov.skills.invest = 30;
  runLateGov.backpack.placedBlocks = [{ id: 'wg_2', activityId: 'wealth_gov_block', isWealthGovBlock: true, cells: 24 }];
  applyWealthTurnPassive(runLateGov, meta, gameData, evalObj, 1.0);
  const lateGovGrowth2Yrs = runLateGov.money / 2e8 - 1;

  assert.ok(midGovGrowth2Yrs > 0 && lateGovGrowth2Yrs > 0, '破億親管應產生正向複利成長');
  const diffRatioGov = Math.abs(midGovGrowth2Yrs - lateGovGrowth2Yrs) / Math.max(0.0001, lateGovGrowth2Yrs);
  assert.ok(
    diffRatioGov < 0.05,
    `破億親管 2 年期複利應等價（midlife 2回合=${(midGovGrowth2Yrs * 100).toFixed(2)}% vs late 1回合=${(lateGovGrowth2Yrs * 100).toFixed(2)}%）`
  );

  // (b) 破億前首席投資官（$2,000 萬）
  const runMidCio = createInitialRun(meta);
  runMidCio.age = 42;
  runMidCio.stage = 'midlife';
  runMidCio.money = 2e7;
  runMidCio.wealth.staffIds = ['staff_cio'];
  applyWealthTurnPassive(runMidCio, meta, gameData, null, 1.0);
  runMidCio.age = 43;
  applyWealthTurnPassive(runMidCio, meta, gameData, null, 1.0);
  const midCioGrowth = runMidCio.money / 2e7 - 1;

  const runLateCio = createInitialRun(meta);
  runLateCio.age = 56;
  runLateCio.stage = 'late';
  runLateCio.money = 2e7;
  runLateCio.wealth.staffIds = ['staff_cio'];
  applyWealthTurnPassive(runLateCio, meta, gameData, null, 1.0);
  const lateCioGrowth = runLateCio.money / 2e7 - 1;

  const diffRatioCio = Math.abs(midCioGrowth - lateCioGrowth) / Math.max(0.0001, lateCioGrowth);
  assert.ok(
    diffRatioCio < 0.05,
    `破億前 CIO 2 年期複利應等價（midlife=${(midCioGrowth * 100).toFixed(2)}% vs late=${(lateCioGrowth * 100).toFixed(2)}%）`
  );

  // (c) 45–54 歲自然健康衰減減半、40–54 歲父母疏離寬限倍增
  const run46 = createInitialRun(meta);
  run46.age = 46;
  run46.stage = 'midlife';
  const dec46 = getAgeHealthDecay(run46, gameData);
  const run60 = createInitialRun(meta);
  run60.age = 60;
  run60.stage = 'late';
  const dec60 = getAgeHealthDecay(run60, gameData);
  assert.ok(dec46.finalDrain <= Math.ceil(dec46.baseDrain * 0.5), '45–54 歲每回合健康衰減應減半');
  assert.ok(dec60.finalDrain > dec46.finalDrain, '60 歲 2 年/回合健康衰減應高於 46 歲 1 年/回合');

  const pSum42 = getParentsSummary(run46, gameData);
  assert.equal(pSum42.neglectLimits.warn, 4, '40–54 歲父母疏離警訊應為 4 回合（4 年）');
  assert.equal(pSum42.neglectLimits.fatal, 8, '40–54 歲父母疏離生離死別應為 8 回合（8 年）');

  // (d) 個人企業分紅於中年期減半
  const firstSectorId = gameData.venturesAndMarkets?.companyConfig?.sectors?.[0]?.id || 'ai_software';
  const runCoMid = createInitialRun(meta);
  runCoMid.age = 40;
  runCoMid.stage = 'midlife';
  runCoMid.money = 5e7;
  const fMid = foundCompany(runCoMid, meta, { name: '測試雲端', sectorId: firstSectorId }, gameData);
  assert.equal(fMid.ok, true, `應可成立測試公司：${fMid.reason || ''}`);
  runCoMid.company.valuation = 1e8;
  const midCoRes = advanceMarketAndCompanyTurn(runCoMid, meta, gameData, null);
  const midDiv = runCoMid.company.cashFlow;

  const runCoLate = createInitialRun(meta);
  runCoLate.age = 58;
  runCoLate.stage = 'late';
  runCoLate.money = 5e7;
  const fLate = foundCompany(runCoLate, meta, { name: '測試雲端2', sectorId: firstSectorId }, gameData);
  assert.equal(fLate.ok, true, `應可成立測試公司2：${fLate.reason || ''}`);
  runCoLate.company.valuation = 1e8;
  advanceMarketAndCompanyTurn(runCoLate, meta, gameData, null);
  const lateDiv = runCoLate.company.cashFlow;
  assert.ok(midCoRes && midDiv > 0 && lateDiv > midDiv * 1.4, '中年期單回合企業分紅應約為晚年期單回合的 50%');
});

// 3. 需求一：遠征回合／鎖格動態縮放與主動技冷卻縮短
test('中晚年期秘境遠征回合縮放與技能主動技冷卻縮短（35 歲起基礎 ≤2 回合）', () => {
  const sampleRoute = gameData.expeditions.routes.find((r) => r.totalTurns >= 6) || gameData.expeditions.routes[0];
  const pPrime = getScaledExpeditionParams(sampleRoute, 30);
  const pMid = getScaledExpeditionParams(sampleRoute, 42);
  const pLate = getScaledExpeditionParams(sampleRoute, 62);
  assert.equal(pPrime.totalTurns, sampleRoute.totalTurns);
  assert.equal(pMid.totalTurns, Math.max(2, Math.ceil(sampleRoute.totalTurns / 2)));
  assert.equal(pMid.lockCells, Math.min(14, sampleRoute.lockCells + 1));
  assert.ok(pLate.totalTurns >= 2 && pLate.totalTurns <= 3);
  assert.equal(pLate.lockCells, Math.min(16, sampleRoute.lockCells + 2));

  // 主動技冷卻：35 歲起基礎 ≤ 2 回合，裝備聖甲蟲降至 1 回合
  const meta = createInitialMeta();
  const runMid = createInitialRun(meta);
  runMid.age = 42;
  runMid.turn = 20;
  runMid.skills.study = 60;
  runMid.energy = 80;
  runMid.mood = 80;
  const ult1 = activateSkillUltimate(runMid, meta, 'study', gameData);
  assert.equal(ult1.ok, true);
  assert.ok(runMid.skillMasteryRuntime.cooldowns.study - runMid.turn <= 2, '35 歲起主動技冷卻應縮短至最多 2 回合');

  runMid.turn = 30;
  runMid.expedition = { ownedRelics: ['relic_pharaoh_scarab'], equippedRelics: ['relic_pharaoh_scarab'], completedRoutes: [], soldRelics: [], antiquesBag: [] };
  const ult2 = activateSkillUltimate(runMid, meta, 'study', gameData);
  assert.equal(ult2.ok, true);
  assert.equal(runMid.skillMasteryRuntime.cooldowns.study - runMid.turn, 1, '35 歲起＋太陽神聖甲蟲冷卻應可降至 1 回合');
});

// 4. 需求二：18–25 歲減負（遠征延至 30 歲／$500 萬提前解鎖＋非侵入式里程碑解鎖提示）
test('秘境遠征延至 30 歲或身家 $500 萬解鎖，並於跨越年齡門檻時寫入 recentUnlocks', () => {
  const meta = createInitialMeta();
  const run24Poor = createInitialRun(meta);
  run24Poor.age = 24;
  run24Poor.money = 1000000;
  run24Poor.health = 90;
  run24Poor.energy = 90;
  assert.equal(isExpeditionUnlocked(run24Poor, gameData).unlocked, false, '24 歲且身家不足 500 萬應未解鎖遠征');
  const chkFail = canStartExpedition(run24Poor, gameData.expeditions.routes[0].id, 'standard', gameData);
  assert.equal(chkFail.ok, false);
  assert.ok(chkFail.reason.includes('30') && chkFail.reason.includes('500'), '拒絕理由應清楚標示 30 歲或 $500 萬門檻');

  // 身家達 $500 萬提前解鎖
  run24Poor.money = 6000000;
  const unlWealth = isExpeditionUnlocked(run24Poor, gameData);
  assert.equal(unlWealth.unlocked, true);
  assert.equal(unlWealth.unlockedByWealth, true);
  const startEarly = startExpedition(run24Poor, meta, gameData.expeditions.routes[0].id, 'standard', gameData);
  assert.equal(startEarly.ok, true, '身家突破 $500 萬應可於 24 歲提前啟程遠征');

  // 30 歲以年齡解鎖
  const run30 = createInitialRun(meta);
  run30.age = 30;
  run30.money = 500000;
  assert.equal(isExpeditionUnlocked(run30, gameData).unlockedByAge, true);

  // 推進年齡跨越 18 歲與 20 歲觸發一次性 recentUnlocks
  const runStep = createInitialRun(meta);
  runStep.age = 17.5;
  runStep.stage = 'student';
  advanceToNextTurn(runStep, meta, gameData);
  assert.ok(runStep.recentUnlocks.some((u) => u.id === 'market_pets_18'), '滿 18 歲應觸發市場與毛孩解鎖提示');
  advanceToNextTurn(runStep, meta, gameData);
  assert.equal(runStep.recentUnlocks.some((u) => u.id === 'market_pets_18'), false, '同一里程碑不應重複提醒');
});

// 5. 需求三：漫遊敘事模式（與挑戰互斥、免過勞稅、父母 40 歲死線、檢定 -3、輪迴點 ×0.5）
test('漫遊敘事模式：互斥挑戰、免過勞稅、父母 40 歲死線、死劫／NPC 死劫 -3、輪迴點 ×0.5 且 CG 照常解鎖', () => {
  // 與挑戰契約強制互斥
  const cfg = createInitialRun(createInitialMeta(), gameData, {
    originId: 'origin_classic',
    challengeIds: ['chal_time_crunch', 'chal_iron_cards'],
    narrativeMode: true,
  }).originConfig;
  assert.equal(cfg.narrativeMode, true);
  assert.deepEqual(cfg.challengeIds, [], '啟用漫遊敘事模式必須強制清空挑戰契約');

  const meta = createInitialMeta();
  const runNar = createInitialRun(meta, gameData, { narrativeMode: true });
  runNar.age = 26;
  runNar.stage = 'prime';
  // 塞滿成年 7×7 背包高壓格也不應觸發過勞稅
  runNar.backpack = {
    cols: 7,
    rows: 7,
    gridSize: '7x7',
    placedBlocks: Array.from({ length: 12 }, (_, i) => ({
      id: `blk_${i}`,
      activityId: 'work_overtime',
      category: 'work',
      cells: 4,
    })),
    lockedCells: [],
  };
  const taxNar = evaluateBackpackOverloadTax(runNar, gameData);
  assert.equal(taxNar.healthLoss, 0, '漫遊敘事模式應完全關閉過勞稅');

  // 父母線修復死線放寬至 40 歲（32 歲不觸發離婚，40 歲才觸發）
  runNar.age = 32;
  runNar.parents.reconciled = false;
  runNar.parents.divorced = false;
  const pSumNar = getParentsSummary(runNar, gameData);
  assert.equal(pSumNar.thresholds.deadlineAge, 40, '漫遊敘事模式父母修復死線應放寬至 40 歲');
  const pending32 = pickPendingEvents(runNar, meta, gameData);
  assert.equal(
    pending32.some((e) => e.phase === 'divorce_fail'),
    false,
    '漫遊模式 32 歲不應觸發父母離婚結局'
  );
  runNar.age = 40;
  const pending40 = pickPendingEvents(runNar, meta, gameData);
  assert.equal(
    pending40.some((e) => e.phase === 'divorce_fail'),
    true,
    '漫遊模式滿 40 歲未修復才應觸發父母離婚事件'
  );

  // 死劫與核心 NPC 死劫檢定難度統一 -3
  const crisisEv = gameData.events.find((e) => e.type === 'death_crisis' && e.choices?.some((c) => c.requireCheck));
  const runStd = createInitialRun(meta);
  runStd.age = crisisEv.triggerAge || 24;
  runNar.age = crisisEv.triggerAge || 24;
  const ctxStd = getEventEffectiveContext(crisisEv, runStd, meta, gameData);
  const ctxNar = getEventEffectiveContext(crisisEv, runNar, meta, gameData);
  const checkIdx = crisisEv.choices.findIndex((c) => c.requireCheck);
  assert.equal(
    ctxStd.choices[checkIdx].difficulty - ctxNar.choices[checkIdx].difficulty,
    3,
    '漫遊模式死劫檢定難度應比標準模式低 3'
  );

  const linDef = NPC_CRISIS_DEFS.find((d) => d.id === 'npc_crisis_linche_26');
  const linStd = buildNpcCrisisEvent(linDef, runStd, meta, gameData);
  const linNar = buildNpcCrisisEvent(linDef, runNar, meta, gameData);
  assert.equal(
    linStd.choices[0].difficulty - linNar.choices[0].difficulty,
    3,
    '漫遊模式核心 NPC 死劫檢定難度應統一 -3'
  );

  // 結算輪迴點 ×0.5，且結局 CG 照常解鎖
  const metaStd = createInitialMeta();
  const metaNar = createInitialMeta();
  runStd.age = 80;
  runStd.money = 5000000;
  runNar.age = 80;
  runNar.money = 5000000;
  const settleStd = settleRunLegacyAndKarma(runStd, metaStd, 'end_peaceful_elder', gameData);
  const settleNar = settleRunLegacyAndKarma(runNar, metaNar, 'end_peaceful_elder', gameData);
  assert.ok(
    settleNar.karmaEarned <= Math.ceil(settleStd.karmaEarned * 0.52) && settleNar.karmaEarned > 0,
    `漫遊模式輪迴點應為標準模式 0.5x（nar=${settleNar.karmaEarned} vs std=${settleStd.karmaEarned}）`
  );
  assert.ok(settleNar.newlyUnlockedCgs.length >= 1, '漫遊模式結局 CG 必須照常解鎖');
});

// 6. 需求六：第 4 周目起 ARK-OS 動態反制（4 格重排、1-20 唯一性、不污染基準記憶、突破 +15% 輪迴點）
test('第 4 周目起 ARK-OS 動態反制：1-3 周目不觸發，第 4 周目洗牌 4 格、嚴守 1-20 唯一且突破 +15% 輪迴點', () => {
  // 3 周目不觸發
  const meta3 = createInitialMeta();
  meta3.runCount = 3;
  const run3 = createInitialRun(meta3);
  const res3 = recordAnomalyHeat(run3, meta3, 50, '測試', gameData);
  assert.equal(res3.triggered, false, '第 3 周目不應觸發 ARK-OS 刮刮卡反制');

  // 4 周目建立部分記憶與已刮格
  const meta4 = createInitialMeta();
  meta4.runCount = 4;
  const baseGrid = getEffectiveCardGrid(1, null);
  meta4.cardMemory = {
    1: {
      0: baseGrid[0],
      1: baseGrid[1],
      2: baseGrid[2],
      3: baseGrid[3],
      4: baseGrid[4],
      5: baseGrid[5],
    },
  };
  const run4 = createInitialRun(meta4);
  run4.activeCardId = 1;
  // 先刮開 index 0（已使用格絕不可被反制更動）
  const firstScratch = scratchCell(1, 0, meta4, run4);
  assert.equal(firstScratch.usedPriorMemory, true);
  assert.equal(firstScratch.value, baseGrid[0]);

  // 觸發異常度達 40 -> 啟動 ARK-OS 4 格局部反制
  const heatHit = recordAnomalyHeat(run4, meta4, 45, '連續使用前世記憶格', gameData);
  assert.equal(heatHit.triggered, true, '第 4 周目異常度達 40 應觸發 ARK-OS 反制');
  assert.ok(heatHit.interference.shuffledIndices.length >= 2 && heatHit.interference.shuffledIndices.length <= 4);
  assert.equal(heatHit.interference.shuffledIndices.includes(0), false, '已刮開的格位絕對不可被反制重排');

  // 驗證有效牌面嚴格保有 1-20 唯一性
  const effGrid = getEffectiveCardGrid(1, run4);
  assert.equal(effGrid.length, 20);
  const uniqueSet = new Set(effGrid);
  assert.equal(uniqueSet.size, 20, '洗牌後牌面仍須嚴格保有 1–20 不重複');
  for (let v = 1; v <= 20; v++) {
    assert.ok(uniqueSet.has(v), `洗牌後缺漏數字 ${v}`);
  }
  assert.equal(effGrid[0], baseGrid[0], '已刮格數值不可變動');

  // 驗證 UI 視圖標記 state === 'glitched' 且刮開不污染基準 meta.cardMemory
  const view = getCardView(1, meta4, run4);
  const gIdx = heatHit.interference.shuffledIndices[0];
  const gCell = view[gIdx];
  assert.equal(gCell.state, 'glitched', '干擾格在 UI 視圖應呈現 glitched 狀態');
  const origMemVal = meta4.cardMemory[1][gIdx];
  const glitchScratch = scratchCell(1, gIdx, meta4, run4);
  assert.equal(glitchScratch.wasGlitched, true);
  assert.equal(meta4.cardMemory[1][gIdx], origMemVal, '刮開 ARK-OS 暫時干擾格不可污染基準記憶表');

  // 在干擾下通過事件檢定 -> arkInterferenceSurvivedCount +1，每 2 次自動破譯日誌，結算 +15% 輪迴點
  const dummyEv = {
    id: 'test_ark_evt',
    type: 'random',
    title: '測試干擾檢定',
    choices: [{ id: 'c1', text: '突破', requireCheck: true, difficulty: 10, successEffects: { mood: 2 } }],
  };
  const r1 = resolveEventChoice(run4, meta4, gameData, dummyEv, dummyEv.choices[0], { total: 18, wasGlitched: true });
  assert.equal(r1.passed, true);
  assert.equal(run4.arkInterferenceSurvivedCount, 1);
  const logsBefore = meta4.arkAnomalyLogs.length;
  resolveEventChoice(run4, meta4, gameData, dummyEv, dummyEv.choices[0], { total: 18, wasGlitched: true });
  assert.equal(run4.arkInterferenceSurvivedCount, 2);
  assert.equal(meta4.arkAnomalyLogs.length, logsBefore + 1, '每突破 2 次 ARK-OS 干擾應加速解鎖 1 段異常日誌');

  // 驗證結算 +15% 輪迴點加成
  const metaBase = createInitialMeta();
  const runBase = createInitialRun(metaBase);
  runBase.age = 80;
  runBase.money = 5000000;
  run4.age = 80;
  run4.money = 5000000;
  const sBase = settleRunLegacyAndKarma(runBase, metaBase, 'end_peaceful_elder', gameData);
  const sArk = settleRunLegacyAndKarma(run4, meta4, 'end_peaceful_elder', gameData);
  assert.ok(
    sArk.breakdown.some((b) => b.label.includes('ARK-OS')),
    '突破干擾應於輪迴結算明細顯示 ARK-OS 加成'
  );
  assert.ok(sArk.karmaEarned > sBase.karmaEarned, '突破 ARK-OS 干擾應獲得額外 +15% 輪迴點');
});

// 7. 舊存檔向下相容
test('舊存檔 normalizeRun 無痛補齊 Batch I 新增欄位', () => {
  const legacyRun = { turn: 5, age: 8, stage: 'student', money: 1000 };
  const norm = normalizeRun(legacyRun);
  assert.equal(norm.narrativeMode, false);
  assert.ok(Array.isArray(norm.unlockedFeatureNotified));
  assert.ok(Array.isArray(norm.recentUnlocks));
  assert.equal(norm.anomalyHeat, 0);
  assert.equal(typeof norm.arkCardShuffles, 'object');
  assert.equal(typeof norm.arkGlitchedCells, 'object');
});

console.log(`🎉 Batch I 專項測試全部通過：${passed} / ${passed}`);
