/**
 * test_batch_c_family.mjs — Batch C（戀愛深化、結婚與子女養成系統）10 組專項單元測試
 * 執行：node tests/test_batch_c_family.mjs
 */

import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';

import { createInitialRun, createDefaultMeta, normalizeRun, normalizeMeta, saveRunToSlot, loadRunFromSlot } from '../js/state.js';
import {
  rotateShape,
  getOccupiedCells,
  canPlaceBlock,
  getNpcAttachmentInfo,
  getDynamicNpcBlockDef,
  getChildCompanionBlockDefs,
  evaluateBackpack,
  applyLastTurnLayout,
} from '../js/backpack.js';
import { getWeddingTierPricing, getAssignableEstatesForPartners } from '../js/wealth.js';
import {
  getNpcRomanceStatus,
  getSpouseActiveBuff,
  confessToNpc,
  proposeEngagement,
  resolveShowdownBeforeWedding,
  holdWedding,
  divorceSpouse,
  assignSecretPartner,
  allocateEstateToPartner,
  calculateSecretPartnerExposureRisk,
  resolveBillionaireShurabaChoice,
  planChild,
  toggleChildNanny,
  applyChildMilestoneChoice,
  applyFamilyTurnResolution,
  advanceFamilyTurn,
  getFamilySummary,
  buildFamilyEndingNote,
} from '../js/family.js';
import { computeEnding } from '../js/engine.js';

// Mock localStorage for Node
const storeMap = new Map();
globalThis.localStorage = {
  getItem: (k) => (storeMap.has(k) ? storeMap.get(k) : null),
  setItem: (k, v) => storeMap.set(k, String(v)),
  removeItem: (k) => storeMap.delete(k),
  clear: () => storeMap.clear(),
};

const ROOT = path.resolve(process.cwd());
function loadJson(rel) {
  return JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));
}

const gameData = {
  activities: loadJson('data/activities.json'),
  npcs: loadJson('data/npcs.json'),
  events: loadJson('data/events.json'),
  traits: loadJson('data/traits.json'),
  wealth: loadJson('data/wealth.json'),
  skillMastery: loadJson('data/skill_mastery.json'),
  backpackPorts: loadJson('data/backpack_ports.json'),
  parentsArc: loadJson('data/parents_arc.json'),
  familyAndMarriage: loadJson('data/family_and_marriage.json'),
};

let passed = 0;
function test(name, fn) {
  try {
    fn();
    passed += 1;
    console.log(`✅ [PASS] ${name}`);
  } catch (err) {
    console.error(`❌ [FAIL] ${name}`);
    console.error(err);
    process.exitCode = 1;
  }
}

function makeAdultRun(age = 26, money = 5000000) {
  const meta = createDefaultMeta();
  const run = createInitialRun(meta, gameData);
  run.age = age;
  run.stage = age >= 60 ? 'late' : age >= 18 ? 'prime' : 'student';
  run.money = money;
  run.backpack.rows = 7;
  run.backpack.cols = 7;
  run.backpack.gridSize = '7x7';
  run.backpack.placedBlocks = [];
  return { run, meta };
}

function countShapeCells(shape) {
  return shape.flat().filter((v) => v === 1).length;
}

// U-01: 戀愛四階段與門檻鎖定
test('U-01: 戀愛四階段（曖昧 60 / 告白 70 / 訂婚 85+22歲 / 結婚 90+22歲）與門檻鎖定', () => {
  const { run, meta } = makeAdultRun(20, 500000);
  const viennaId = 'golden_npc_vienna';
  run.npcState[viennaId].met = true;
  run.npcState[viennaId].affection = 59;
  assert.equal(getNpcRomanceStatus(run, viennaId, gameData).stageKey, 'friend');
  assert.equal(confessToNpc(run, meta, viennaId, gameData).ok, false);

  run.npcState[viennaId].affection = 60;
  assert.equal(getNpcRomanceStatus(run, viennaId, gameData).stageKey, 'ambiguous');

  run.npcState[viennaId].affection = 70;
  const confRes = confessToNpc(run, meta, viennaId, gameData);
  assert.equal(confRes.ok, true);
  assert.equal(run.npcState[viennaId].relationship, 'lover');
  assert.equal(run.marriage.stage, 'dating');

  // 未滿 22 歲不可訂婚
  run.npcState[viennaId].affection = 88;
  assert.equal(proposeEngagement(run, meta, viennaId, gameData).ok, false);

  // 滿 22 歲可訂婚
  run.age = 22;
  const engRes = proposeEngagement(run, meta, viennaId, gameData);
  assert.equal(engRes.ok, true);
  assert.equal(run.marriage.stage, 'engaged');
  assert.equal(run.marriage.spouseId, viennaId);
});

// U-02: 多戀人《攤牌之夜》
test('U-02: 多戀人求婚必先觸發《攤牌之夜》（真誠告別 vs 強行隱瞞）', () => {
  const { run, meta } = makeAdultRun(26, 2000000);
  const vId = 'golden_npc_vienna';
  const jId = 'golden_npc_joyce';
  run.npcState[vId].met = true;
  run.npcState[vId].affection = 92;
  run.npcState[vId].relationship = 'lover';
  run.npcState[jId].met = true;
  run.npcState[jId].affection = 85;
  run.npcState[jId].relationship = 'lover';

  const blocked = holdWedding(run, meta, vId, 'registry', gameData);
  assert.equal(blocked.ok, false);
  assert.equal(blocked.requireShowdown, true);
  assert.equal(blocked.otherLovers.length, 1);

  // 測試強行隱瞞失敗分支（在獨立 run 上測）
  const { run: r2, meta: m2 } = makeAdultRun(26, 2000000);
  r2.skills.social = 10;
  r2.npcState[vId].met = true;
  r2.npcState[vId].affection = 92;
  r2.npcState[vId].relationship = 'lover';
  r2.npcState[jId].met = true;
  r2.npcState[jId].affection = 85;
  r2.npcState[jId].relationship = 'lover';
  const concealRes = resolveShowdownBeforeWedding(r2, m2, vId, 'conceal', gameData, 0.99);
  assert.equal(concealRes.passed, false);
  assert.equal(r2.shurabaTotal, 1);
  assert.equal(r2.npcState[vId].affection, 68);

  // 測試真誠告別分支：無懲罰、解鎖完婚
  const honestRes = resolveShowdownBeforeWedding(run, meta, vId, 'honest', gameData);
  assert.equal(honestRes.ok, true);
  assert.equal(run.npcState[jId].relationship, 'friend');
  assert.equal(run.npcState[jId].affection, 85);
  const wedRes = holdWedding(run, meta, vId, 'registry', gameData);
  assert.equal(wedRes.ok, true);
  assert.equal(run.marriage.stage, 'married');
});

// U-03: 4 檔婚禮折扣與父母祝福
test('U-03: 4 檔婚禮豪宅 5 折／海島 4 折折扣與父母線修復祝福紅包', () => {
  const { run, meta } = makeAdultRun(28, 200000000);
  const rId = 'golden_npc_rachel';
  run.npcState[rId].met = true;
  run.npcState[rId].affection = 95;
  run.npcState[rId].relationship = 'lover';
  run.wealth.luxuryIds = ['lux_chateau', 'lux_private_island'];
  run.parents.reconciled = true;
  run.parents.fatherAlive = true;
  run.parents.motherAlive = true;

  const estPricing = getWeddingTierPricing(run, 'luxury_estate', gameData);
  assert.equal(estPricing.discounted, true);
  assert.equal(estPricing.finalCost, 15000000);

  const islPricing = getWeddingTierPricing(run, 'private_island', gameData);
  assert.equal(islPricing.discounted, true);
  assert.equal(islPricing.finalCost, 60000000);

  const beforeMoney = run.money;
  const wed = holdWedding(run, meta, rId, 'private_island', gameData);
  assert.equal(wed.ok, true);
  assert.equal(wed.parentsBlessed, true);
  assert.equal(run.money, beforeMoney - 60000000 + 200000);
  assert.equal(meta.familyArchive.marriedNpcIds.includes(rId), true);
  assert.equal(meta.familyArchive.highestWeddingTier, 'private_island');
});

// U-04: 依戀膨脹與 U/H 型旋轉碰撞
test('U-04: 3 種依戀類型方塊膨脹（4–5 / 8–9 / 11–12 格）與 U/H 型 4 向旋轉碰撞', () => {
  const { run, meta } = makeAdultRun(28, 10000000);
  const rachel = gameData.npcs.find((n) => n.id === 'golden_npc_rachel'); // independent
  const joyce = gameData.npcs.find((n) => n.id === 'golden_npc_joyce');   // affectionate
  const vienna = gameData.npcs.find((n) => n.id === 'golden_npc_vienna'); // possessive

  assert.equal(getNpcAttachmentInfo(rachel.id, gameData).styleId, 'independent');
  assert.equal(getNpcAttachmentInfo(joyce.id, gameData).styleId, 'affectionate');
  assert.equal(getNpcAttachmentInfo(vienna.id, gameData).styleId, 'possessive');

  run.npcState[rachel.id].met = true;
  run.npcState[rachel.id].relationship = 'lover';
  assert.equal(countShapeCells(getDynamicNpcBlockDef(rachel, run, gameData).shape), 4);

  run.npcState[joyce.id].met = true;
  run.npcState[joyce.id].relationship = 'lover';
  assert.equal(countShapeCells(getDynamicNpcBlockDef(joyce, run, gameData).shape), 8);

  run.npcState[vienna.id].met = true;
  run.npcState[vienna.id].affection = 95;
  run.npcState[vienna.id].relationship = 'lover';
  const datingU = getDynamicNpcBlockDef(vienna, run, gameData);
  assert.equal(countShapeCells(datingU.shape), 11);

  // 結婚後變為 12 格 H 型，且 4 個方向旋轉都維持 12 格並可合法放入 7×7
  run.marriage.jealousyResolved = true;
  holdWedding(run, meta, vienna.id, 'registry', gameData);
  const marriedH = getDynamicNpcBlockDef(vienna, run, gameData);
  assert.equal(countShapeCells(marriedH.shape), 12);
  assert.equal(marriedH.ports.N, 'omni');
  assert.equal(marriedH.ports.E, 'omni');
  assert.equal(marriedH.ports.S, 'omni');
  assert.equal(marriedH.ports.W, 'omni');

  for (let rot = 0; rot < 4; rot++) {
    const rShape = rotateShape(marriedH.shape, rot);
    assert.equal(countShapeCells(rShape), 12);
    assert.equal(canPlaceBlock(run.backpack, rShape, 0, 0).valid, true);
  }
});

// U-05: 凹槽環抱多邊連攜倍率（+15% / +30%）與 applyLastTurnLayout 膨脹安全保護
test('U-05: 高佔有慾 U 型凹槽三面環抱 +30% 連攜與上回合佈局膨脹安全退回', () => {
  const { run } = makeAdultRun(28, 1000000);
  const vienna = gameData.npcs.find((n) => n.id === 'golden_npc_vienna');
  run.npcState[vienna.id].met = true;
  run.npcState[vienna.id].relationship = 'lover';
  const uDef = getDynamicNpcBlockDef(vienna, run, gameData); // 4×5 U shape, inner bay rows 0..2 cols 1..3

  // 放一個 2×2 活動（如繪畫）嵌在 U 型凹槽底部 (r=1, c=1) → 同時觸及左(W)、下(S)、右(E) 三邊！
  const artAct = gameData.activities.find((a) => a.category === 'art') || gameData.activities[0];
  run.backpack.placedBlocks = [
    {
      instanceId: 'npc_u',
      npcId: vienna.id,
      r: 0,
      c: 0,
      rotation: 0,
      shape: uDef.shape,
      isMandatory: false,
      isNpcBlock: true,
      placedOrder: 1,
    },
    {
      instanceId: 'act_nested',
      activityId: artAct.id,
      r: 1,
      c: 1,
      rotation: 0,
      shape: [[1, 1, 1], [1, 1, 1]],
      isMandatory: false,
      isNpcBlock: false,
      placedOrder: 2,
    },
  ];
  // 驗證兩方塊互不重疊
  assert.equal(canPlaceBlock(run.backpack, [[1, 1, 1], [1, 1, 1]], 1, 1, 'act_nested').valid, true);

  const ev = evaluateBackpack(run, gameData);
  const link = ev.activeLinks.find((l) => l.npcId === vienna.id && l.actInstanceId === 'act_nested');
  assert.ok(link, '凹槽內活動應成功接通');
  assert.equal(link.distinctSidesCount >= 3, true);
  assert.equal(link.embraceBonusPct, 0.30);
  assert.equal(ev.adjacencyBonuses.some((b) => b.type === 'embrace_synergy'), true);

  // 測試上回合佈局：原本在 (5, 5) 放小方塊，戀愛膨脹為 4×5 後套用應安全跳過不拋錯
  run.backpack.lastTurnLayout = [
    { npcId: vienna.id, r: 5, c: 5, rotation: 0, isNpcBlock: true, placedOrder: 1 },
  ];
  const restored = applyLastTurnLayout(run, gameData);
  assert.equal(restored.appliedCount, 0);
  assert.equal(restored.skippedCount, 1);
});

// U-06: 首富紅顏門檻、私邸分配減格與重複分配防護
test('U-06: 首富 10 億門檻、紅顏未分私邸 6 格 → 分配豪宅縮回基礎格且禁重複分配', () => {
  const { run, meta } = makeAdultRun(35, 50000000); // 5 千萬未達 10 億
  const kId = 'golden_npc_karen';
  const nId = 'golden_npc_nora';
  run.npcState[kId].met = true;
  run.npcState[kId].affection = 82;
  run.npcState[nId].met = true;
  run.npcState[nId].affection = 82;
  assert.equal(assignSecretPartner(run, meta, kId, gameData).ok, false);

  run.money = 1200000000; // 12 億解鎖
  run.wealth.luxuryIds = ['lux_villa', 'lux_superyacht'];
  assert.equal(assignSecretPartner(run, meta, kId, gameData).ok, true);
  assert.equal(assignSecretPartner(run, meta, nId, gameData).ok, true);

  const karenNpc = gameData.npcs.find((n) => n.id === kId);
  const baseCells = countShapeCells(karenNpc.shape);
  assert.equal(countShapeCells(getDynamicNpcBlockDef(karenNpc, run, gameData).shape), 6);

  // 分配 lux_villa 給 Karen → 縮回基礎格數
  const alloc1 = allocateEstateToPartner(run, meta, kId, 'lux_villa', gameData);
  assert.equal(alloc1.ok, true);
  assert.equal(countShapeCells(getDynamicNpcBlockDef(karenNpc, run, gameData).shape), baseCells);

  // 同一棟 lux_villa 不可重複分給 Nora
  const dup = allocateEstateToPartner(run, meta, nId, 'lux_villa', gameData);
  assert.equal(dup.ok, false);
  assert.equal(getAssignableEstatesForPartners(run, gameData).length, 2);
});

// U-07: 曝光風險對比與 staff_pr 減傷
test('U-07: 高佔有慾正宮曝光風險高於獨立正宮，且 staff_pr 減低風險與修羅場懲罰減半', () => {
  const { run: rPos, meta: mPos } = makeAdultRun(38, 2000000000);
  const { run: rInd, meta: mInd } = makeAdultRun(38, 2000000000);
  for (const [r, m, spId] of [[rPos, mPos, 'golden_npc_vienna'], [rInd, mInd, 'golden_npc_rachel']]) {
    r.npcState[spId].met = true;
    r.npcState[spId].affection = 95;
    r.npcState[spId].relationship = 'lover';
    holdWedding(r, m, spId, 'registry', gameData);
    r.npcState['golden_npc_nora'].met = true;
    r.npcState['golden_npc_nora'].affection = 85;
    assignSecretPartner(r, m, 'golden_npc_nora', gameData);
  }
  const riskPos = calculateSecretPartnerExposureRisk(rPos, gameData);
  const riskInd = calculateSecretPartnerExposureRisk(rInd, gameData);
  assert.equal(riskPos > riskInd, true);

  // 聘請 staff_pr 降低曝光率並讓修羅場扣減減半
  rPos.wealth.staffIds.push('staff_pr');
  const riskPosPr = calculateSecretPartnerExposureRisk(rPos, gameData);
  assert.equal(riskPosPr < riskPos, true);

  const talkNoPr = resolveBillionaireShurabaChoice(rInd, mInd, 'golden_npc_nora', 'talk', gameData, 0.99);
  const talkWithPr = resolveBillionaireShurabaChoice(rPos, mPos, 'golden_npc_nora', 'talk', gameData, 0.99);
  assert.equal(talkWithPr.prReduced, true);
  assert.equal(talkWithPr.spouseAffDrop, Math.round(talkNoPr.spouseAffDrop * 0.5));
  assert.equal(talkWithPr.worldlyDrop, Math.round(talkNoPr.worldlyDrop * 0.5));
});

// U-08: 子女養成、保姆縮格 4→2、5 大里程碑、22 歲神童定職與 30 歲三代同堂反哺
test('U-08: 子女誕生、親子方塊 4→2 保姆縮格、5 里程碑、世代神童與 30 歲反哺', () => {
  const { run, meta } = makeAdultRun(28, 10000000);
  const spId = 'golden_npc_vienna';
  run.skills.art = 75;
  run.npcState[spId].met = true;
  run.npcState[spId].affection = 95;
  run.npcState[spId].relationship = 'lover';
  run.parents.reconciled = true;
  run.parents.motherAlive = true;
  holdWedding(run, meta, spId, 'registry', gameData);

  const born = planChild(run, meta, { name: '林星澄', gender: 'F' }, gameData);
  assert.equal(born.ok, true);
  assert.equal(born.parentsBlessed, true);
  const child = born.child;
  assert.equal(child.talentSkill, 'art');

  // 0 歲：4 格親子方塊
  let cDefs = getChildCompanionBlockDefs(run, gameData);
  assert.equal(cDefs.length, 1);
  assert.equal(countShapeCells(cDefs[0].shape), 4);

  // 開啟保姆縮至 2 格
  toggleChildNanny(run, meta, child.id, gameData);
  cDefs = getChildCompanionBlockDefs(run, gameData);
  assert.equal(countShapeCells(cDefs[0].shape), 2);

  // 停用保姆親自陪伴並結算成長
  toggleChildNanny(run, meta, child.id, gameData);
  const beforeTalent = child.talentScore;
  applyFamilyTurnResolution(run, meta, { accompaniedChildren: [{ childId: child.id, nannyOutsourced: false }], perBlockSummary: [] }, gameData);
  assert.equal(child.talentScore > beforeTalent, true);

  // 推進里程碑：4 歲 → 14 歲（退場 0 格）→ 22 歲（神童定職）→ 30 歲（三代同堂反哺）
  child.talentScore = 90;
  child.bond = 92;
  let adv = advanceFamilyTurn(run, meta, gameData, 4);
  assert.equal(child.milestonesDone.includes('enlightenment'), true);
  assert.equal(adv.triggeredEvents.some((e) => e.id === 'fm_child_enlightenment'), true);

  adv = advanceFamilyTurn(run, meta, gameData, 10); // age 14
  assert.equal(child.milestonesDone.includes('teen'), true);
  assert.equal(getChildCompanionBlockDefs(run, gameData).length, 0);

  adv = advanceFamilyTurn(run, meta, gameData, 8); // age 22
  assert.equal(child.milestonesDone.includes('career'), true);
  assert.equal(child.isProdigy, true);
  assert.ok(child.careerTitle);
  assert.equal(meta.familyArchive.childrenRaisedCount, 1);
  assert.equal(meta.familyArchive.prodigyChildrenCount, 1);

  run.age = 58;
  run.wealth.staffIds.push('staff_cio');
  adv = advanceFamilyTurn(run, meta, gameData, 8); // age 30
  assert.equal(child.milestonesDone.includes('legacy'), true);
  assert.equal(child.legacyActive, true);
  assert.equal(child.familyOfficeSeat, true);

  const cashBeforeLegacy = run.money;
  applyFamilyTurnResolution(run, meta, { accompaniedChildren: [], perBlockSummary: [] }, gameData);
  assert.equal(run.money > cashBeforeLegacy, true);
});

// U-09: 離婚與再婚流程
test('U-09: 協議離婚結算贍養費、保留子女並支援再婚與終局傳記', () => {
  const { run, meta } = makeAdultRun(30, 10000000);
  const sp1 = 'golden_npc_rachel';
  const sp2 = 'golden_npc_joyce';
  run.npcState[sp1].met = true;
  run.npcState[sp1].affection = 95;
  run.npcState[sp1].relationship = 'lover';
  holdWedding(run, meta, sp1, 'registry', gameData);
  planChild(run, meta, { name: '林知夏', gender: 'F' }, gameData);

  const div = divorceSpouse(run, meta, gameData);
  assert.equal(div.ok, true);
  assert.equal(run.marriage.stage, 'divorced');
  assert.equal(run.marriage.spouseId, null);
  assert.equal(run.children.length, 1);
  assert.equal(getSpouseActiveBuff(run, gameData), null);

  // 再婚
  run.npcState[sp2].met = true;
  run.npcState[sp2].affection = 95;
  confessToNpc(run, meta, sp2, gameData);
  const wed2 = holdWedding(run, meta, sp2, 'hotel', gameData);
  assert.equal(wed2.ok, true);
  assert.equal(run.marriage.spouseId, sp2);
  assert.equal(meta.familyArchive.marriedNpcIds.length, 2);

  const note = buildFamilyEndingNote(run, gameData);
  assert.ok(note.includes('Joyce') && note.includes('林知夏'));
  const ending = computeEnding(run, meta, gameData);
  assert.ok(ending.endingDesc.includes('家族傳承'));
});

// U-10: 舊存檔遷移與 Meta 分離
test('U-10: Batch 0-B 舊存檔 normalizeRun/normalizeMeta 無痛遷移與讀檔保留 familyArchive', () => {
  const legacyRun = {
    age: 32,
    turn: 18,
    stage: 'prime',
    alive: true,
    money: 500000,
    skills: { study: 20, work: 25, invest: 15, social: 18, art: 10 },
    backpack: { rows: 7, cols: 7, placedBlocks: [] },
    npcState: {},
  };
  const normRun = normalizeRun(legacyRun);
  assert.equal(normRun.marriage.stage, 'single');
  assert.deepEqual(normRun.marriage.secretPartners, []);
  assert.deepEqual(normRun.children, []);

  const normMeta = normalizeMeta({ runCount: 2 });
  assert.deepEqual(normMeta.familyArchive.marriedNpcIds, []);
  assert.equal(normMeta.familyArchive.childrenRaisedCount, 0);

  // 槽位存檔與 Meta 分離驗證
  const { run, meta } = makeAdultRun(30, 5000000);
  saveRunToSlot(1, run, meta, '求婚前');
  run.npcState['golden_npc_vienna'].met = true;
  run.npcState['golden_npc_vienna'].affection = 95;
  run.npcState['golden_npc_vienna'].relationship = 'lover';
  holdWedding(run, meta, 'golden_npc_vienna', 'registry', gameData);
  assert.equal(meta.familyArchive.marriedNpcIds.includes('golden_npc_vienna'), true);

  const loaded = loadRunFromSlot(1);
  assert.equal(loaded.ok, true);
  assert.equal(loaded.run.marriage.stage, 'single');
  // 跨周目 meta.familyArchive 不被回溯洗掉
  assert.equal(meta.familyArchive.marriedNpcIds.includes('golden_npc_vienna'), true);
  assert.ok(getFamilySummary(loaded.run, meta, gameData).familyArchive.marriedNpcIds.includes('golden_npc_vienna'));
});

console.log(`\n=== Batch C 單元測試完成：${passed}/10 通過 ===`);
