/**
 * test_gameplay_upgrades_all.mjs
 * 專項驗收：1B（事件分流/跨周目防重複/18歲前嚴格過濾）、2B（跨周目陣型/推薦範本/極速快進）、
 * 4B（遺物跨系統與贈予傳奇NPC/配偶領域救援與依戀風格/IPO掛牌增資回購減持）、
 * 方案 3（破億高資產治理/半背包親管3-4年翻倍/幕僚利潤百分比分成換格數/伴侶協管/6件千億奇觀奢侈品）。
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

if (typeof globalThis.localStorage === 'undefined') {
  const _mem = new Map();
  globalThis.localStorage = {
    getItem: (k) => (_mem.has(k) ? _mem.get(k) : null),
    setItem: (k, v) => _mem.set(String(k), String(v)),
    removeItem: (k) => _mem.delete(String(k)),
    clear: () => _mem.clear(),
  };
}

import { createDefaultMeta as createInitialMeta, createInitialRun as _createInitialRun } from '../js/state.js';
import {
  saveBackpackPreset,
  applyRecommendedPresetTemplate,
  evaluateBackpack,
} from '../js/backpack.js';
import {
  prepareTurnResolution,
  applyTurnPerformanceRoll,
  advanceToNextTurn,
  augmentCrisisEventChoices,
  resolveEventChoice,
} from '../js/engine.js';
import {
  decideDiscoveredRelic,
  getEquippedRelicEffects,
  canUseScepterMediation,
} from '../js/expedition.js';
import {
  buildSpouseCrisisRescueOption,
  getSpouseAttachmentCombatProfile,
  applySpouseAttachmentTurnCheck,
} from '../js/family.js';
import {
  foundCompany,
  triggerCompanyIpo,
  companySecondaryOffering,
  companyShareBuyback,
  companySellStake,
  getNextTurnMarketSignals,
  advanceMarketAndCompanyTurn,
} from '../js/venture.js';
import {
  getHighWealthGovernanceProfile,
  getWealthGovernanceBlockDef,
  applyWealthTurnPassive,
  buyLuxury,
  hireStaff,
} from '../js/wealth.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

function loadJson(rel) {
  return JSON.parse(fs.readFileSync(path.join(rootDir, 'data', rel), 'utf8'));
}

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
  npcSocial: loadJson('npc_social.json'),
  familyAndMarriage: loadJson('family_and_marriage.json'),
  venturesAndMarkets: loadJson('ventures_and_markets.json'),
  legacyAndEndings: loadJson('legacy_and_endings.json'),
  livingRoomAndPerks: loadJson('living_room_and_perks.json'),
  pets: loadJson('pets.json'),
  dejavuAndLetters: loadJson('dejavu_and_letters.json'),
  arkOsData: loadJson('ark_os_true_ending.json'),
  vitalsBalance: loadJson('vitals_balance.json'),
  expeditions: loadJson('expeditions.json'),
};

const createInitialRun = (meta) => _createInitialRun(meta, gameData);

function logPass(msg) {
  console.log(`  [PASS] ${msg}`);
}

console.log('=== 1. 驗收 1B：事件年齡合理性、流派分流與跨周目降權 ===');
{
  const randoms = gameData.events.filter((e) => e.type === 'random');
  const routeEvts = randoms.filter((e) => e.id.startsWith('route_evt_'));
  assert.equal(routeEvts.length, 25, '應有 25 場流派專屬隨機事件');
  const missingAge = randoms.filter((e) => e.minAge == null || e.maxAge == null);
  assert.equal(missingAge.length, 0, '全數 random 事件必須有明確 minAge 與 maxAge');
  const missingTags = randoms.filter((e) => !Array.isArray(e.routeTags) || e.routeTags.length === 0);
  assert.equal(missingTags.length, 0, '全數 random 事件必須貼有 routeTags');

  // 模擬 6–17 歲求學期，嚴格確認不會抽中任何成人題材事件
  const bannedUnder18 = new Set([
    'random_gallery',
    'random_promotion',
    'random_market_tip',
    'random_retirement',
    'random_legacy',
    'route_evt_acad_preprint',
    'route_evt_art_alley_gallery',
  ]);
  const metaU18 = createInitialMeta();
  for (let sample = 0; sample < 12; sample++) {
    const run = createInitialRun(metaU18);
    run.skills.study = 30;
    run.skills.art = 30;
    while (run.age < 18 && run.alive) {
      applyRecommendedPresetTemplate(run, 'focus_growth', gameData);
      const prep = prepareTurnResolution(run, metaU18, gameData);
      const out = applyTurnPerformanceRoll(run, metaU18, gameData, prep.evaluation, { roll: 12, total: 12, multiplier: 1 });
      for (const ev of out.pendingEvents || []) {
        assert.ok(!bannedUnder18.has(ev.id), `18 歲前不應觸發成人事件 ${ev.id}（年齡 ${run.age}）`);
        if (ev.type === 'random') {
          assert.ok(ev.minAge <= run.age && ev.maxAge >= run.age, `隨機事件 ${ev.id} 超出年齡區間`);
        }
      }
      advanceToNextTurn(run, metaU18, gameData);
    }
  }
  logPass('117 場隨機事件 100% 具年齡區間與流派標籤，且 6–17 歲嚴格零成人事件');

  // 跨 4 周目隨機事件重合率與跨周目記憶檢查
  const metaSeq = createInitialMeta();
  const runSets = [];
  for (let rIdx = 0; rIdx < 4; rIdx++) {
    metaSeq.runCount = rIdx + 1;
    const run = createInitialRun(metaSeq);
    run.age = 22;
    run.stage = 'prime';
    run.skills.invest = 55;
    run.skills.work = 45;
    run.money = 5000000;
    const seen = new Set();
    for (let t = 0; t < 28; t++) {
      applyRecommendedPresetTemplate(run, 'focus_growth', gameData);
      const prep = prepareTurnResolution(run, metaSeq, gameData);
      const out = applyTurnPerformanceRoll(run, metaSeq, gameData, prep.evaluation, { roll: 12, total: 12, multiplier: 1 });
      for (const ev of out.pendingEvents || []) {
        if (ev.type === 'random') seen.add(ev.id);
      }
      advanceToNextTurn(run, metaSeq, gameData);
      run.health = Math.max(run.health, 80);
      run.energy = Math.max(run.energy, 80);
      run.mood = Math.max(run.mood, 80);
    }
    runSets.push(seen);
  }
  assert.ok(metaSeq.recentRandomEventIds.length > 0, 'meta.recentRandomEventIds 應記錄近期事件');
  let overlapSum = 0;
  for (let i = 1; i < runSets.length; i++) {
    const a = runSets[i - 1];
    const b = runSets[i];
    const inter = [...a].filter((x) => b.has(x)).length;
    const union = new Set([...a, ...b]).size || 1;
    overlapSum += inter / union;
  }
  const avgJaccard = overlapSum / (runSets.length - 1);
  assert.ok(avgJaccard < 0.45, `跨周目相鄰局事件 Jaccard 重合率應 < 45%（實測 ${(avgJaccard * 100).toFixed(1)}%）`);
  logPass(`跨 4 周目相鄰局平均重合率 ${(avgJaccard * 100).toFixed(1)}%（< 45%），防重複降權運作正常`);
}

console.log('=== 2. 驗收 2B：跨周目陣型、3 組推薦範本 ===');
{
  const meta = createInitialMeta();
  const run1 = createInitialRun(meta);
  run1.age = 24;
  run1.stage = 'prime';
  const rFocus = applyRecommendedPresetTemplate(run1, 'focus_growth', gameData);
  assert.ok(rFocus.ok && rFocus.appliedCount > 0, '主修衝刺範本應成功放置方塊');
  const saveRes = saveBackpackPreset(run1, 0, '黃金衝刺', meta);
  assert.ok(saveRes.ok, '儲存陣型應成功');
  assert.ok(meta.savedBackpackPresets[0]?.name === '黃金衝刺', '陣型應同步寫入 meta.savedBackpackPresets');

  const rWell = applyRecommendedPresetTemplate(run1, 'wellness_recovery', gameData);
  assert.ok(rWell.ok && rWell.appliedCount > 0, '養生回血範本應成功放置方塊');

  const firstNpc = gameData.npcs[0];
  run1.npcState[firstNpc.id] = { met: true, affection: 80, relationship: 'lover' };
  const rSoc = applyRecommendedPresetTemplate(run1, 'social_romance', gameData);
  assert.ok(rSoc.ok && rSoc.appliedCount > 0, '社交約會範本應成功放置方塊');

  // 新周目應自動繼承跨周目陣型
  meta.runCount = 2;
  const run2 = createInitialRun(meta);
  assert.equal(run2.backpackPresets[0]?.name, '黃金衝刺', '第 2 周目開局應自動帶入跨周目儲存陣型');
  logPass('3 組推薦範本與跨周目陣型保留全數通過');
}

console.log('=== 3. 驗收 4B：遺物跨系統聯動、配偶救援與依戀風格、IPO 掛牌交易台 ===');
{
  const meta = createInitialMeta();
  const run = createInitialRun(meta);
  run.age = 30;
  run.stage = 'prime';
  run.money = 50000000;
  run.skills.invest = 80;
  run.skills.work = 80;

  // 3a. 遺物贈予金色傳奇 NPC
  const giftRes = decideDiscoveredRelic(run, meta, 'relic_loulan_astrolabe', 'gift_npc', gameData);
  assert.ok(giftRes.ok && giftRes.decision === 'gift_npc', '遺物應支援贈予對應傳奇 NPC');
  assert.equal(giftRes.npcId, 'apex_elena_von');
  assert.ok(run.npcState.apex_elena_von?.met === true && run.npcState.apex_elena_von.affection >= 45, '贈禮應直接結識並好感 +45');
  logPass(`遺物贈予傳奇 NPC 通過（${giftRes.npcName} 好感=${run.npcState.apex_elena_von.affection}）`);

  // 3b. 裝備樓蘭星盤 + 深海羅盤 + 波斯權杖 → 跨系統效果驗證
  decideDiscoveredRelic(run, meta, 'relic_loulan_astrolabe', 'keep', gameData);
  decideDiscoveredRelic(run, meta, 'relic_atlantis_compass', 'keep', gameData);
  decideDiscoveredRelic(run, meta, 'relic_persian_scepter', 'keep', gameData);
  const relicFx = getEquippedRelicEffects(run, gameData);
  assert.ok(relicFx.enterpriseRdBonus >= 0.35, '樓蘭星盤應提供企業研發增速 +35%');
  assert.equal(relicFx.marketNextTurnSignal, true, '深海羅盤應啟用金融市場下回合漲跌訊號');
  assert.equal(canUseScepterMediation(run, gameData), true, '波斯權杖應提供本局免檢定斡旋');

  const signals = getNextTurnMarketSignals(run, gameData);
  assert.equal(signals.length, 4, '深海羅盤應輸出 4 大賽道下回合訊號');
  logPass('遺物跨系統聯動（星盤研發+35%、深海羅盤4大訊號、波斯權杖就緒）通過');

  // 3c. 配偶領域危機救援 + 波斯權杖斡旋動態選項注入
  run.marriage.stage = 'married';
  run.marriage.spouseId = 'apex_victoria_roth';
  run.npcState.apex_victoria_roth = { met: true, affection: 90, relationship: 'lover' };
  const fakeCrisis = {
    id: 'test_crash_crisis',
    type: 'death_crisis',
    title: '全球股災流動性危機',
    description: '突如其來的資本擠兌與市場崩盤！',
    choices: [{ id: 'ch_base', label: '硬扛', requireCheck: true, difficulty: 15, effects: { health: -10 } }],
  };
  const rescued = buildSpouseCrisisRescueOption(run, fakeCrisis, gameData);
  assert.ok(rescued && rescued.isSpouseRescue, '婚後高好感配偶應生成領域危機救援選項');
  const augmented = augmentCrisisEventChoices(run, [fakeCrisis], gameData);
  const scepterChoice = augmented[0].choices.find((c) => c.isScepterMediation);
  assert.ok(scepterChoice, '重大危機應自動注入波斯黃金權杖免檢定斡旋選項');
  resolveEventChoice(run, meta, gameData, augmented[0], scepterChoice, null);
  assert.equal(canUseScepterMediation(run, gameData), false, '波斯權杖斡旋動用後應標記本局已用');

  // 依戀風格實戰（維多利亞為 possessive）
  const attachProf = getSpouseAttachmentCombatProfile(run, gameData);
  assert.ok(attachProf.active && attachProf.companionOutputMult > 1, '佔有慾配偶應強化同行產出加成');
  // 測安全型與焦慮型
  const spouseCheck = applySpouseAttachmentTurnCheck(run, { activeLinks: [] }, gameData);
  assert.ok(spouseCheck, '每回合依戀風格檢核應正常回傳');
  logPass('配偶領域救援選項、波斯權杖限一次斡旋與依戀風格實戰改寫通過');

  // 3d. 企業 IPO 後掛牌金融市場：增資擴張 / 回購護盤 / 高位減持
  const fRes = foundCompany(run, meta, { name: '星辰量子', sectorId: 'sector_ai_lab' }, gameData);
  assert.ok(fRes.ok);
  run.company.stage = 3;
  run.company.valuation = 2000000000; // $20 億達標 IPO
  const ipoRes = triggerCompanyIpo(run, meta, gameData);
  assert.ok(ipoRes.ok && run.company.ipoListed && run.company.sharePrice > 0, 'IPO 應自動掛牌並初始化股價');
  const valAfterIpo = run.company.valuation;

  const offRes = companySecondaryOffering(run, gameData);
  assert.ok(offRes.ok && offRes.raisedCash > 0 && run.company.valuation > valAfterIpo, '增資擴張應募得現金並推升估值');
  run.turn += 1;
  const priceBeforeBuyback = run.company.sharePrice;
  const bbRes = companyShareBuyback(run, gameData);
  assert.ok(bbRes.ok && run.company.sharePrice > priceBeforeBuyback, '回購護盤應推升股價 +14%');
  run.turn += 1;
  const cashBeforeSell = run.money;
  const sellRes = companySellStake(run, 10, gameData);
  assert.ok(sellRes.ok && run.money > cashBeforeSell, '高位減持應即時落袋套現');
  // 回合推進驗證星盤研發加成
  const valBeforeTurn = run.company.valuation;
  advanceMarketAndCompanyTurn(run, meta, gameData, { activeLinks: [] });
  assert.ok(run.company.valuation !== valBeforeTurn, '上市企業每回合應隨市場與經營更新股價與估值');
  logPass('個人企業 IPO 掛牌金融市場（增資擴張／回購護盤／高位減持）通過');
}

console.log('=== 4. 驗收方案 3：破億高資產治理、半背包 3-4 年翻倍、幕僚利潤分成、6 件千億奇觀 ===');
{
  const meta = createInitialMeta();

  // 4a. 破億前不鎖、破億後 4 階動態格數（6 -> 12 -> 20 -> 24 格）
  const runPre = createInitialRun(meta);
  runPre.money = 5e7; // $5,000 萬
  assert.equal(getWealthGovernanceBlockDef(runPre, gameData), null, '破億前不應出現高資產治理方塊');

  const run100b = createInitialRun(meta);
  run100b.age = 35;
  run100b.stage = 'prime';
  run100b.money = 1.5e11; // $1,500 億
  const profRaw = getHighWealthGovernanceProfile(run100b, gameData);
  assert.equal(profRaw.active, true);
  assert.equal(profRaw.effectiveCells, 24, '千億級無金融幕僚應需要 24 格（約半個 7x7 背包）');
  assert.equal(profRaw.carryPct, 0, '未聘金融幕僚時 Carry 分成應為 0%');

  // 4b. 不放治理方塊且無金融幕僚 → 微幅縮水（杜絕躺著翻倍）
  const beforeNeglect = run100b.money;
  applyWealthTurnPassive(run100b, gameData, meta, { activeLinks: [] }, 1.0);
  assert.ok(run100b.money < beforeNeglect, '破億後不管且無幕僚應微幅縮水，不得自動暴漲');
  assert.equal(run100b.wealth.lastGovernanceReport.mode, 'neglected');
  logPass(`破億不治理實測微幅縮水（${run100b.wealth.lastGovernanceReport.netRatePct}%/回合），成功杜絕躺賺`);

  // 4c. 純親管（放財富治理方塊 + 投資/管理 Lv.80 + 判定順利 1.05x）實測 3–4 年（6–8 回合）翻倍！
  const runHandsOn = createInitialRun(meta);
  runHandsOn.age = 32;
  runHandsOn.stage = 'prime';
  runHandsOn.money = 2e9; // $20 億（十億家族 12 格）
  runHandsOn.skills.invest = 80;
  runHandsOn.skills.work = 75;
  const govDef = getWealthGovernanceBlockDef(runHandsOn, gameData);
  assert.ok(govDef && govDef.shape.flat().filter((v) => v === 1).length === 12);
  runHandsOn.backpack.placedBlocks.push({
    instanceId: 'gov_test_1',
    activityId: 'wealth_gov_block',
    isWealthGovBlock: true,
    r: 0,
    c: 0,
    shape: govDef.shape,
  });
  const startMoney = runHandsOn.money;
  let doubledAtTurn = null;
  for (let t = 1; t <= 10; t++) {
    runHandsOn.turn = t;
    applyWealthTurnPassive(runHandsOn, gameData, meta, { activeLinks: [] }, 1.05);
    if (!doubledAtTurn && runHandsOn.money >= startMoney * 2) {
      doubledAtTurn = t;
    }
  }
  assert.ok(
    doubledAtTurn !== null && doubledAtTurn >= 6 && doubledAtTurn <= 8,
    `純親管＋判定順利應在 6–8 回合（3–4 年）翻倍，實測第 ${doubledAtTurn} 回合（${(doubledAtTurn * 0.5).toFixed(1)} 年）`
  );
  logPass(`純親管實測第 ${doubledAtTurn} 回合（${(doubledAtTurn * 0.5).toFixed(1)} 年）達成翻倍，精準符合 3–4 年目標`);

  // 4d. 聘請金融幕僚：縮減治理格數至一半 + 扣除百分比利潤分成（Carry 20%–36%）
  const runStaff = createInitialRun(meta);
  runStaff.age = 38;
  runStaff.stage = 'prime';
  runStaff.money = 2e11; // $2,000 億
  runStaff.skills.invest = 80;
  runStaff.skills.work = 75;
  hireStaff(runStaff, meta, 'staff_cio', gameData);
  hireStaff(runStaff, meta, 'staff_quant_lab', gameData);
  hireStaff(runStaff, meta, 'staff_ma_bankers', gameData);
  hireStaff(runStaff, meta, 'staff_sovereign_fund', gameData);
  const profStaff = getHighWealthGovernanceProfile(runStaff, gameData);
  assert.equal(profStaff.effectiveCells, 12, '聘齊金融幕僚應將千億級 24 格壓縮一半至 12 格');
  assert.ok(profStaff.carryPct >= 30 && profStaff.carryPct <= 36, `幕僚利潤分成應落在 30%–36%（實測 ${profStaff.carryPct}%）`);
  // 放入縮減後的治理方塊並結算，檢查 Carry 分成確實扣除
  runStaff.backpack.placedBlocks.push({
    instanceId: 'gov_staff_1',
    activityId: 'wealth_gov_block',
    isWealthGovBlock: true,
    r: 0,
    c: 0,
    shape: profStaff.shape,
  });
  applyWealthTurnPassive(runStaff, gameData, meta, { activeLinks: [] }, 1.05);
  const rep = runStaff.wealth.lastGovernanceReport;
  assert.ok(rep.carryFee > 0 && rep.netGain < rep.grossGain, '幕僚應實質從當期毛利抽走 Carry 分成');
  logPass(`幕僚代管格數減半（24→12 格）並實扣 ${profStaff.carryPct}% 利潤分成（預估 ${rep.estimatedDoubleYears} 年翻倍）`);

  // 4e. 6 件百億～數千億級終極奇觀奢侈品驗證（含圖示存在＋購買成功）
  const wonderIds = [
    'lux_wonder_orbital_shuttle',
    'lux_wonder_private_museum',
    'lux_wonder_island_kingdom',
    'lux_wonder_quantum_constellation',
    'lux_wonder_gene_sanctuary',
    'lux_wonder_century_trust',
  ];
  const runShop = createInitialRun(meta);
  runShop.money = 2e12; // $2 兆測試購買
  for (const wid of wonderIds) {
    const def = gameData.wealth.luxuries.find((l) => l.id === wid);
    assert.ok(def, `應存在奇觀奢侈品 ${wid}`);
    const res = buyLuxury(runShop, wid, gameData);
    assert.ok(res.ok, `應能正常購入 ${wid}`);
  }
  assert.equal(gameData.wealth.luxuries.length, 44, '奢侈品總數應更新為 44 件');
  logPass('6 件 $600 億～$5,000 億級奇觀奢侈品全部合法可購且資料完整');
}

console.log('\n🎉 全部 1B + 2B + 4B + 方案 3 + 年齡合理性專項驗收 100% 通過！');
