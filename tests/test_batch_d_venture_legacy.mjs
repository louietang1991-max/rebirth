/**
 * tests/test_batch_d_venture_legacy.mjs
 * Batch D 核心引擎單元測試（12 組）
 * 覆蓋：時代交易所（多單／限額空單／手續費曲線／先知預警）、個人創業（創立／背包方塊演化與接通／CEO授權／IPO／併購／子女接班）、
 *       18 結局與 34 張實體 CG 對應檢核、輪迴記憶點與 5 家境／6 挑戰契約生效、編年史 SVG 生成、舊存檔遷移。
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { createDefaultMeta, createInitialRun, normalizeMeta, normalizeRun, resetRunForNextLife } from '../js/state.js';
import {
  buyIndex,
  sellIndex,
  openShortPosition,
  closeShortPosition,
  getTradeFeeRate,
  getOracleMarketAlerts,
  foundCompany,
  getCompanyBackpackBlockDef,
  toggleDelegateCeo,
  triggerCompanyIpo,
  sellCompany,
  assignCompanySuccessor,
  advanceMarketAndCompanyTurn,
  computeNetWorth,
} from '../js/venture.js';
import {
  getEndingGallerySummary,
  getOriginAndChallengeSummary,
  unlockOriginWithKarma,
  buildChronicleSvg,
  syncGoldenNpcCgUnlocks,
} from '../js/legacy.js';
import { generateTurnLockedCells, evaluateBackpack } from '../js/backpack.js';
import { computeEnding, advanceToNextTurn, confessToNpc, assignSecretPartner, getActivityUnlockStatus } from '../js/engine.js';
import { fundWorldProject } from '../js/wealth.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

function loadJson(rel) {
  return JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));
}

const gameData = {
  activities: loadJson('data/activities.json'),
  npcs: loadJson('data/npcs.json'),
  events: loadJson('data/events.json'),
  traits: loadJson('data/traits.json'),
  wealth: loadJson('data/wealth.json'),
  dialogues: loadJson('data/dialogues.json'),
  assetsManifest: loadJson('data/assets_manifest.json'),
  dejavuAndLetters: loadJson('data/dejavu_and_letters.json'),
  arkOsData: loadJson('data/ark_os_true_ending.json'),
  parentsArc: loadJson('data/parents_arc.json'),
  npcSocial: loadJson('data/npc_social.json'),
  pets: loadJson('data/pets.json'),
  skillMastery: loadJson('data/skill_mastery.json'),
  backpackPorts: loadJson('data/backpack_ports.json'),
  familyAndMarriage: loadJson('data/family_and_marriage.json'),
  venturesAndMarkets: loadJson('data/ventures_and_markets.json'),
  legacyAndEndings: loadJson('data/legacy_and_endings.json'),
};

let passed = 0;
function test(name, fn) {
  try {
    fn();
    passed += 1;
    console.log(`  [PASS] ${name}`);
  } catch (err) {
    console.error(`  [FAIL] ${name}`);
    throw err;
  }
}

console.log('=== Batch D 單元測試（時代市場・個人創業・34張CG與NG+契約）===');

test('1. 時代交易所：18 歲門檻、手續費隨投資等級下降、買入與分批賣出損益正確', () => {
  const meta = createDefaultMeta();
  const run = createInitialRun(meta, gameData);
  run.age = 17;
  run.money = 50000;
  const blocked = buyIndex(run, 'mkt_compute', 10000, gameData);
  assert.equal(blocked.ok, false, '未滿 18 歲不可交易');

  run.age = 22;
  const feeLv0 = getTradeFeeRate(run, gameData);
  run.skills.invest = 80;
  const feeLv80 = getTradeFeeRate(run, gameData);
  assert.ok(feeLv80 < feeLv0, `手續費應隨投資技能下降 (${feeLv0} -> ${feeLv80})`);

  const buyRes = buyIndex(run, 'mkt_compute', 20000, gameData);
  assert.equal(buyRes.ok, true);
  assert.equal(run.money, 30000);

  // 模擬大漲 50% 後平倉全部
  run.market.indices.mkt_compute.price = 150;
  const sellRes = sellIndex(run, 'mkt_compute', 1, gameData);
  assert.equal(sellRes.ok, true);
  assert.ok(sellRes.pnl > 8000, `上漲 50% 應實現正損益，實際 ${sellRes.pnl}`);
  assert.equal(run.market.positions.mkt_compute, undefined);
});

test('2. 限額做空：門檻驗證、空頭獲利與暴漲穿倉保護（餘額絕不為負）', () => {
  const meta = createDefaultMeta();
  const run = createInitialRun(meta, gameData);
  run.age = 25;
  run.money = 500000;
  run.skills.invest = 10;
  assert.equal(openShortPosition(run, 'mkt_finance', 100000, gameData).ok, false, '投資<30 且現金<100萬應拒絕做空');

  run.skills.invest = 35;
  run.market.indices.mkt_finance.price = 100;
  const openRes = openShortPosition(run, 'mkt_finance', 100000, gameData);
  assert.equal(openRes.ok, true);

  // 模擬金融風暴暴跌 35% → 做空大賺
  run.market.indices.mkt_finance.price = 65;
  const closeWin = closeShortPosition(run, 'mkt_finance', gameData);
  assert.equal(closeWin.ok, true);
  assert.ok(closeWin.netPnl > 25000, `指數跌 35% 做空應大賺，實際 ${closeWin.netPnl}`);

  // 再開空單並模擬暴漲 5 倍 → 最大虧損鎖死在保證金內，絕不穿倉成負債
  run.market.indices.mkt_finance.price = 100;
  assert.equal(openShortPosition(run, 'mkt_finance', 100000, gameData).ok, true);
  run.market.indices.mkt_finance.price = 500;
  const beforeCash = run.money;
  const closeLoss = closeShortPosition(run, 'mkt_finance', gameData);
  assert.equal(closeLoss.ok, true);
  assert.equal(closeLoss.netReturn, 0);
  assert.ok(run.money >= beforeCash && run.money >= 0, '做空暴漲穿倉保護應維持現金不扣穿');
});

test('3. 前世先知浪潮預警：精準讀取 meta.knownHistoryEvents 與 events.json 4 軌事件', () => {
  const meta = createDefaultMeta();
  meta.knownHistoryEvents = ['history_subprime', 'history_internet_wave'];
  const run = createInitialRun(meta, gameData);
  const subprimeEv = gameData.events.find((e) => e.id === 'history_subprime');
  assert.ok(subprimeEv, 'events.json 必須存在 history_subprime');
  run.age = subprimeEv.triggerAge - 2;

  const alerts = getOracleMarketAlerts(run, meta, gameData);
  assert.ok(alerts.some((a) => a.eventId === 'history_subprime' && a.direction === 'bear' && a.indexId === 'mkt_finance'));
});

test('4. 個人創業、背包企業方塊演化（2x2 -> 1x3 -> 1x2 -> 0）與插頭接通評估', () => {
  const meta = createDefaultMeta();
  const run = createInitialRun(meta, gameData);
  run.age = 24;
  run.money = 1000000;
  run.npcState.golden_npc_klay.met = true;
  run.npcState.golden_npc_klay.affection = 80;

  const fRes = foundCompany(run, meta, { name: '星辰智算', sectorId: 'sector_ai_lab', cofounderNpcId: 'golden_npc_klay' }, gameData);
  assert.equal(fRes.ok, true);
  assert.equal(run.company.stage, 1);

  const b1 = getCompanyBackpackBlockDef(run, gameData);
  assert.equal(b1.shape.flat().filter((v) => v === 1).length, 4, 'Stage 1 企業方塊應為 2x2 (4格)');

  // 驗證放入背包可正常被 evaluateBackpack 識別且不報錯
  run.backpack.rows = 7;
  run.backpack.cols = 7;
  run.backpack.placedBlocks = [{
    instanceId: 'comp_1',
    activityId: 'company_block_hq',
    isCompanyBlock: true,
    isNpcBlock: false,
    isMandatory: false,
    r: 0,
    c: 0,
    rotation: 0,
    shape: b1.shape,
    placedOrder: 1,
  }];
  const evRes = evaluateBackpack(run, gameData);
  assert.equal(evRes.perBlockSummary.length, 1);

  run.company.stage = 3;
  const b3 = getCompanyBackpackBlockDef(run, gameData);
  assert.equal(b3.shape.flat().filter((v) => v === 1).length, 3, 'Stage 3 企業方塊應為 1x3 (3格)');

  assert.equal(toggleDelegateCeo(run, gameData).ok, true);
  const b3Delegated = getCompanyBackpackBlockDef(run, gameData);
  assert.equal(b3Delegated.shape.flat().filter((v) => v === 1).length, 2, '聘任職業 CEO 後縮為 1x2 (2格)');

  run.company.stage = 5;
  assert.equal(getCompanyBackpackBlockDef(run, gameData), null, 'Stage 5 跨國控股帝國應為 0 格免佔背包');
});

test('5. 企業敲鐘 IPO、子女接班傳承與併購套現離場', () => {
  const meta = createDefaultMeta();
  const run = createInitialRun(meta, gameData);
  run.age = 36;
  run.money = 5000000;
  assert.equal(foundCompany(run, meta, { name: '方舟量化', sectorId: 'sector_quant_fund' }, gameData).ok, true);
  run.company.stage = 3;
  run.company.valuation = 1500000000;

  const ipoRes = triggerCompanyIpo(run, meta, gameData);
  assert.equal(ipoRes.ok, true);
  assert.equal(run.company.ipoCompleted, true);
  assert.equal(run.company.stage, 4);
  assert.ok(ipoRes.ipoCashOut > 100000000, 'IPO 釋股套現應入帳破億');

  // 子女成年接班
  run.children.push({
    id: 'child_1',
    name: '星辰',
    gender: 'F',
    bornAge: 28,
    age: 20,
    isAdopted: false,
    talentSkill: 'invest',
    talentScore: 88,
    bond: 85,
    nannyOutsourced: false,
    milestonesDone: [],
    careerTitle: '量化分析師',
    isProdigy: true,
    familyOfficeSeat: false,
    legacyActive: true,
  });
  const succRes = assignCompanySuccessor(run, 'child_1', gameData);
  assert.equal(succRes.ok, true);
  assert.equal(run.company.successorChildId, 'child_1');

  // 併購出售套現
  const cashBeforeSell = run.money;
  const sellRes = sellCompany(run, meta, gameData);
  assert.equal(sellRes.ok, true);
  assert.equal(run.company, null);
  assert.ok(run.money > cashBeforeSell + 500000000);
});

test('6. 34 張實體結局 CG 檔名 100% 匹配檔案系統且無缺圖', () => {
  const meta = createDefaultMeta();
  const gallery = getEndingGallerySummary(meta, gameData);
  assert.equal(gallery.totalEndings, 18, '結局主目錄應為 18 種');
  assert.equal(gallery.totalCgs, 34, `實體結局 CG 圖鑑總數應為 34（14 主題 + 20 金色 NPC），實際 ${gallery.totalCgs}`);

  const allPaths = [
    ...gallery.themeCgs.map((c) => c.cg),
    ...gallery.goldenCgs.map((c) => c.cg),
  ];
  for (const rel of allPaths) {
    const abs = path.join(ROOT, rel.replace(/^\.\//, ''));
    assert.ok(fs.existsSync(abs), `找不到實體 CG 檔案：${abs}`);
  }
});

test('7. 金色 NPC 轉折與終局 CG 自動解鎖（20 張全鏈路驗證）', () => {
  const meta = createDefaultMeta();
  const run = createInitialRun(meta, gameData);
  run.npcState.golden_npc_vienna.met = true;
  run.npcState.golden_npc_vienna.affection = 60;
  run.npcState.golden_npc_j.met = true;
  run.npcState.golden_npc_j.affection = 96;
  run.npcState.golden_npc_j.questCompleted = true;

  const unlocked = syncGoldenNpcCgUnlocks(run, meta, gameData);
  assert.ok(unlocked.length >= 3, '應解鎖 Vienna 轉折、J 轉折與 J 終局 CG');
  assert.ok(meta.unlockedEndingCgs.includes('cg_vienna_turning.png'));
  assert.ok(meta.unlockedEndingCgs.includes('cg_j_turning.png'));
  assert.ok(meta.unlockedEndingCgs.includes('cg_j_ending.png'));
});

test('8. 多結局分流與輪迴記憶點結算（商業帝皇 / 慈善家 / 山林隱士 / 千金散盡 / 積勞成疾）', () => {
  // 商業帝皇
  const m1 = createDefaultMeta();
  const r1 = createInitialRun(m1, gameData);
  r1.age = 80;
  r1.alive = true;
  r1.money = 12000000000;
  r1.company = { id: 'c1', name: '銀河控股', sectorId: 'sector_ai_lab', stage: 5, valuation: 60000000000, ownership: 70, ipoCompleted: true, ipoAge: 42 };
  const e1 = computeEnding(r1, m1, gameData);
  assert.equal(e1.endingId, 'ending_worldly_emperor');
  assert.ok(e1.karmaEarned >= 100);
  assert.ok(m1.unlockedEndingCgs.includes('cg_end_worldly_emperor.png'));

  // 慈善家
  const m2 = createDefaultMeta();
  const r2 = createInitialRun(m2, gameData);
  r2.age = 80;
  r2.charityCount = 6;
  const e2 = computeEnding(r2, m2, gameData);
  assert.equal(e2.endingId, 'ending_philanthropist_dawn');

  // 山林隱士
  const m3 = createDefaultMeta();
  const r3 = createInitialRun(m3, gameData);
  r3.age = 80;
  r3.money = 300000;
  r3.worldlyScore = 180;
  r3.mood = 88;
  const e3 = computeEnding(r3, m3, gameData);
  assert.equal(e3.endingId, 'ending_hermit_mountain');

  // 千金散盡
  const m4 = createDefaultMeta();
  const r4 = createInitialRun(m4, gameData);
  r4.age = 80;
  r4.money = 120;
  const e4 = computeEnding(r4, m4, gameData);
  assert.equal(e4.endingId, 'ending_bankrupt_rain');

  // 積勞成疾
  const m5 = createDefaultMeta();
  const r5 = createInitialRun(m5, gameData);
  r5.age = 42;
  r5.alive = false;
  r5.health = 0;
  const e5 = computeEnding(r5, m5, gameData);
  assert.equal(e5.endingId, 'ending_overwork_hospital');
});

test('9. NG+ 輪迴記憶點解鎖付費出身與開局套用（商賈之家／星門孤兒院）', () => {
  const meta = createDefaultMeta();
  meta.karmaPoints = 600;
  const u1 = unlockOriginWithKarma(meta, 'origin_merchant', gameData);
  assert.equal(u1.ok, true);
  assert.equal(meta.karmaPoints, 350);

  const next1 = resetRunForNextLife(meta, gameData, { endingId: 'ending_ordinary' }, {
    originId: 'origin_merchant',
    challengeIds: ['chal_time_compression'],
  });
  assert.ok(next1.run.money >= 100500, `商賈之家開局應帶 $100,500，實際 ${next1.run.money}`);
  assert.equal(next1.run.skills.invest, 6);
  assert.equal(next1.run.originConfig.originId, 'origin_merchant');
  assert.deepEqual(next1.run.originConfig.challengeIds, ['chal_time_compression']);
});

test('10. 挑戰契約實際生效：時間壓縮 (+6 鎖格) 與純愛一生（禁止多戀與紅顏）', () => {
  const meta = createDefaultMeta();
  const run = createInitialRun(meta, gameData, {
    originId: 'origin_classic',
    challengeIds: ['chal_time_compression', 'chal_pure_love'],
  });
  run.age = 24;
  run.backpack.rows = 7;
  run.backpack.cols = 7;
  const locked = generateTurnLockedCells(run);
  assert.equal(locked.length, 6, `24 歲無老化鎖格但簽署時間壓縮應鎖死 6 格，實際 ${locked.length}`);

  // 純愛一生限制單一伴侶與禁止紅顏
  run.money = 5000000000;
  run.npcState.golden_npc_vienna.met = true;
  run.npcState.golden_npc_vienna.affection = 85;
  run.npcState.golden_npc_joyce.met = true;
  run.npcState.golden_npc_joyce.affection = 85;
  assert.equal(confessToNpc(run, meta, 'golden_npc_vienna', gameData).ok, true);
  assert.equal(confessToNpc(run, meta, 'golden_npc_joyce', gameData).ok, false, '純愛契約應阻擋第二位戀人');
  assert.equal(assignSecretPartner(run, meta, 'golden_npc_joyce', gameData).ok, false, '純愛契約應阻擋紅顏私邸');
});

test('11. 人生編年史 SVG 生成與跨周目典藏館寫入', () => {
  const meta = createDefaultMeta();
  const run = createInitialRun(meta, gameData);
  run.age = 25;
  run.money = 1200000;
  advanceMarketAndCompanyTurn(run, meta, gameData, null);
  run.age = 80;
  const ending = computeEnding(run, meta, gameData);
  assert.equal(meta.chronicleHall.length, 1);

  const svg = buildChronicleSvg(run, meta, gameData, ending);
  assert.ok(svg.startsWith('<svg') && svg.includes('</svg>') && svg.includes('LIFE CHRONICLE'));
});

test('12. 舊存檔向下相容遷移：無 Batch D 欄位之舊 Meta 自動追補輪迴點並正規化 Run', () => {
  const legacyMetaRaw = {
    runCount: 4,
    achievements: ['ach_first_rebirth', 'ach_oracle_foil'],
    achievedEndings: ['ending_ordinary', 'ending_family_harmony'],
  };
  const migratedMeta = normalizeMeta(legacyMetaRaw);
  // (4-1)*60 + 2*30 + 2*50 = 180 + 60 + 100 = 340
  assert.equal(migratedMeta.karmaPoints, 340, `舊存檔追補輪迴點應為 340，實際 ${migratedMeta.karmaPoints}`);
  assert.ok(migratedMeta.unlockedOrigins.includes('origin_classic'));

  const legacyRunRaw = { age: 30, turn: 15, money: 88000, skills: { study: 20, work: 15, invest: 10, social: 12, art: 5 } };
  const migratedRun = normalizeRun(legacyRunRaw);
  assert.ok(migratedRun.market && migratedRun.market.indices.mkt_compute.price === 100);
  assert.equal(migratedRun.company, null);
  assert.ok(migratedRun.chronicle && Array.isArray(migratedRun.chronicle.snapshots));
  assert.equal(migratedRun.originConfig.originId, 'origin_classic');
  assert.ok(computeNetWorth(migratedRun, gameData) === 88000);
});

test('13. 慈善進階來源與繪畫 Tier 4 策展活動驗證（含圖示、世界專案計次與解鎖鏈）', () => {
  const byId = new Map(gameData.activities.map((a) => [a.id, a]));
  const vol = byId.get('act_volunteer');
  const t2 = byId.get('act_charity_scholarship');
  const t3 = byId.get('act_charity_foundation');
  const exh = byId.get('act_art_exhibition');

  assert.equal(vol?.effects?.charityCount, 1, '社區志工應累計 1 次慈善');
  assert.equal(t2?.parentId, 'act_charity_volunteer');
  assert.equal(t2?.effects?.charityCount, 2);
  assert.equal(t3?.parentId, 'act_charity_scholarship');
  assert.equal(t3?.effects?.charityCount, 3);
  assert.equal(exh?.parentId, 'act_art_oil');
  assert.equal(exh?.tier, 4);
  assert.ok(exh?.effects?.skills?.art >= 6);

  for (const act of [t2, t3, exh]) {
    assert.ok(act.icon && fs.existsSync(path.join(ROOT, act.icon)), `缺少活動圖示檔案：${act.icon}`);
  }

  // 解鎖鏈檢核：油畫未滿 2 次或藝術 < 35 時應上鎖，達標且有預算時可解鎖
  const meta = createDefaultMeta();
  const run = createInitialRun(meta, gameData);
  run.age = 30;
  run.money = 100000;
  run.skills.art = 20;
  assert.equal(getActivityUnlockStatus(run, exh, gameData).canUnlock, false);
  run.skills.art = 40;
  run.activityUsage.act_art_oil = 2;
  assert.equal(getActivityUnlockStatus(run, exh, gameData).canUnlock, true);

  // 資助世界專案應同步增加 charityCount
  const projId = gameData.wealth.worldProjects[0].id;
  run.money = 5e11;
  const beforeCharity = run.charityCount;
  const fundRes = fundWorldProject(run, meta, projId, gameData);
  assert.equal(fundRes.ok, true);
  assert.ok(run.charityCount >= beforeCharity + 2, `資助世界專案應累加 charityCount，實際 ${run.charityCount}`);
});

console.log(`\nBatch D 單元測試全部通過：${passed}/13`);
