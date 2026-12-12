/**
 * stress_family_marriage.mjs — Batch C 全生命週期長程無頭壓測（15 局：三種路線各 5 局，6 → 80 歲）
 * 1. 溫馨神童家庭路線（獨立/黏人配偶 + 修復父母線 + 2 名子女親陪養出神童與 30 歲三代同堂反哺）
 * 2. 高佔有慾 U/H 凹槽連攜路線（高佔有慾配偶 Vienna + 凹槽嵌套活動 + 1 名保姆縮格子女）
 * 3. 首富多紅顏私邸與離婚再婚路線（15 億首富 + 正宮 + 2 名紅顏私邸減格 + 危機公關 + 離婚再婚）
 *
 * 執行：node tests/stress_family_marriage.mjs
 */

import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';

import { createInitialRun, createDefaultMeta } from '../js/state.js';
import {
  getDynamicNpcBlockDef,
  getChildCompanionBlockDefs,
  canPlaceBlock,
  evaluateBackpack,
} from '../js/backpack.js';
import {
  prepareTurnResolution,
  applyTurnPerformanceRoll,
  advanceToNextTurn,
  computeEnding,
  confessToNpc,
  holdWedding,
  divorceSpouse,
  assignSecretPartner,
  allocateEstateToPartner,
  resolveBillionaireShurabaChoice,
  planChild,
  toggleChildNanny,
  applyChildMilestoneChoice,
} from '../js/engine.js';

const ROOT = path.resolve(process.cwd());
const loadJson = (rel) => JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));

const gameData = {
  activities: loadJson('data/activities.json'),
  npcs: loadJson('data/npcs.json'),
  events: loadJson('data/events.json'),
  traits: loadJson('data/traits.json'),
  wealth: loadJson('data/wealth.json'),
  dejavuAndLetters: loadJson('data/dejavu_and_letters.json'),
  arkOsData: loadJson('data/ark_os_true_ending.json'),
  parentsArc: loadJson('data/parents_arc.json'),
  npcSocial: loadJson('data/npc_social.json'),
  pets: loadJson('data/pets.json'),
  skillMastery: loadJson('data/skill_mastery.json'),
  backpackPorts: loadJson('data/backpack_ports.json'),
  familyAndMarriage: loadJson('data/family_and_marriage.json'),
};

function assertNoNaN(run, label) {
  for (const k of ['age', 'money', 'health', 'energy', 'mood', 'worldlyScore']) {
    assert.equal(Number.isFinite(Number(run[k])), true, `${label}: run.${k} 非有限數 (${run[k]})`);
  }
  for (const ch of run.children || []) {
    assert.equal(Number.isFinite(Number(ch.age)), true, `${label}: child.age NaN`);
    assert.equal(Number.isFinite(Number(ch.talentScore)), true, `${label}: child.talentScore NaN`);
    assert.equal(Number.isFinite(Number(ch.bond)), true, `${label}: child.bond NaN`);
  }
}

function tryPlaceOnGrid(bp, blockSpec) {
  for (let r = 0; r < bp.rows; r++) {
    for (let c = 0; c < bp.cols; c++) {
      const chk = canPlaceBlock(bp, blockSpec.shape, r, c);
      if (chk.valid && chk.overdraftCells.length === 0) {
        bp.placedBlocks.push({ ...blockSpec, r, c, rotation: 0, placedOrder: bp.placedBlocks.length + 1 });
        return true;
      }
    }
  }
  return false;
}

function runScenario(scenarioKey, runIdx) {
  const meta = createDefaultMeta();
  const run = createInitialRun(meta, gameData);
  run.wealth.careerId = 'career_ceo';
  let shurabaHandled = 0;
  let milestonesHandled = 0;
  let divorcedOnce = false;
  let remarriedOnce = false;

  const restAct = gameData.activities.find((a) => a.id === 'vanilla_act_rest') || gameData.activities[0];
  const studyAct = gameData.activities.find((a) => a.category === 'study' && !a.isMandatory) || gameData.activities[0];
  const artAct = gameData.activities.find((a) => a.category === 'art' && !a.isMandatory) || studyAct;

  for (let step = 0; step < 95 && run.alive && run.age < 80; step++) {
    // 保底維生避免壓測因無關隨機死亡提前終止
    run.health = Math.max(run.health, 75);
    run.energy = Math.max(run.energy, 70);
    run.mood = Math.max(run.mood, 65);
    run.backpack.lockedCells = [];

    // 階段觸發點設定
    if (run.age >= 24 && run.marriage.stage === 'single') {
      if (scenarioKey === 'warm_prodigy') {
        run.money = Math.max(run.money, 40000000);
        run.skills.study = Math.max(run.skills.study, 65);
        run.parents.reconciled = true;
        run.parents.fatherAlive = true;
        run.parents.motherAlive = true;
        run.wealth.luxuryIds = ['lux_chateau'];
        const sp = 'golden_npc_rachel';
        run.npcState[sp].met = true;
        run.npcState[sp].affection = 96;
        confessToNpc(run, meta, sp, gameData);
        const w = holdWedding(run, meta, sp, 'luxury_estate', gameData);
        assert.equal(w.ok, true, `warm_prodigy 婚禮應成功: ${w.reason}`);
      } else if (scenarioKey === 'possessive_embrace') {
        run.money = Math.max(run.money, 10000000);
        run.skills.art = Math.max(run.skills.art, 70);
        const sp = 'golden_npc_vienna';
        run.npcState[sp].met = true;
        run.npcState[sp].affection = 96;
        confessToNpc(run, meta, sp, gameData);
        const w = holdWedding(run, meta, sp, 'hotel', gameData);
        assert.equal(w.ok, true, `possessive_embrace 婚禮應成功: ${w.reason}`);
      } else if (scenarioKey === 'billionaire_harem') {
        run.money = Math.max(run.money, 2500000000);
        run.skills.social = Math.max(run.skills.social, 75);
        run.wealth.luxuryIds = ['lux_villa', 'lux_superyacht', 'lux_private_island'];
        if (!run.wealth.staffIds.includes('staff_pr')) run.wealth.staffIds.push('staff_pr');
        if (!run.wealth.staffIds.includes('staff_cio')) run.wealth.staffIds.push('staff_cio');
        const sp = 'golden_npc_joyce';
        run.npcState[sp].met = true;
        run.npcState[sp].affection = 96;
        confessToNpc(run, meta, sp, gameData);
        const w = holdWedding(run, meta, sp, 'private_island', gameData);
        assert.equal(w.ok, true, `billionaire_harem 海島婚禮應成功: ${w.reason}`);
        for (const [pid, est] of [['golden_npc_karen', 'lux_villa'], ['golden_npc_nora', 'lux_superyacht']]) {
          run.npcState[pid].met = true;
          run.npcState[pid].affection = 88;
          assert.equal(assignSecretPartner(run, meta, pid, gameData).ok, true);
          assert.equal(allocateEstateToPartner(run, meta, pid, est, gameData).ok, true);
        }
      }
    }

    // 生育規劃
    if (run.marriage.stage === 'married') {
      if (scenarioKey === 'warm_prodigy' && run.children.length < 2 && (run.age >= 26 && (run.children.length === 0 || run.age >= 29))) {
        const b = planChild(run, meta, { name: `星河${run.children.length + 1}`, gender: run.children.length % 2 === 0 ? 'F' : 'M' }, gameData);
        assert.equal(b.ok, true);
      } else if (scenarioKey === 'possessive_embrace' && run.children.length < 1 && run.age >= 27) {
        const b = planChild(run, meta, { name: '知微', gender: 'F' }, gameData);
        assert.equal(b.ok, true);
        toggleChildNanny(run, meta, b.child.id, gameData);
      } else if (scenarioKey === 'billionaire_harem' && run.children.length < 1 && run.age >= 26) {
        const b = planChild(run, meta, { name: '繼承者', gender: 'M' }, gameData);
        assert.equal(b.ok, true);
      }
    }

    // 首富路線 42 歲測試離婚與 44 歲再婚
    if (scenarioKey === 'billionaire_harem' && !divorcedOnce && run.age >= 42 && run.marriage.stage === 'married') {
      const d = divorceSpouse(run, meta, gameData);
      assert.equal(d.ok, true);
      divorcedOnce = true;
    }
    if (scenarioKey === 'billionaire_harem' && divorcedOnce && !remarriedOnce && run.age >= 44 && run.marriage.stage === 'divorced') {
      const sp2 = 'golden_npc_rachel';
      run.npcState[sp2].met = true;
      run.npcState[sp2].affection = 95;
      confessToNpc(run, meta, sp2, gameData);
      const w2 = holdWedding(run, meta, sp2, 'hotel', gameData);
      assert.equal(w2.ok, true);
      remarriedOnce = true;
    }

    // 排入背包：休息 + 配偶/子女方塊 + 活動
    run.backpack.placedBlocks = run.backpack.placedBlocks.filter((b) => b && b.isMandatory);
    tryPlaceOnGrid(run.backpack, {
      instanceId: `rest_${step}`,
      activityId: restAct.id,
      shape: restAct.shape || [[1, 1]],
      isMandatory: false,
      isNpcBlock: false,
    });
    if (run.marriage.spouseId) {
      const spNpc = gameData.npcs.find((n) => n.id === run.marriage.spouseId);
      const spDef = spNpc ? getDynamicNpcBlockDef(spNpc, run, gameData) : null;
      if (spDef) {
        tryPlaceOnGrid(run.backpack, {
          instanceId: `sp_${step}`,
          npcId: spNpc.id,
          shape: spDef.shape,
          isMandatory: false,
          isNpcBlock: true,
        });
      }
    }
    for (const cDef of getChildCompanionBlockDefs(run, gameData)) {
      tryPlaceOnGrid(run.backpack, {
        instanceId: `ch_${cDef.childId}_${step}`,
        npcId: cDef.id,
        childId: cDef.childId,
        shape: cDef.shape,
        isMandatory: false,
        isNpcBlock: true,
        isChildBlock: true,
      });
    }
    tryPlaceOnGrid(run.backpack, {
      instanceId: `act_${step}`,
      activityId: artAct.id,
      shape: artAct.shape || [[1, 1]],
      isMandatory: false,
      isNpcBlock: false,
    });

    const ev = evaluateBackpack(run, gameData);
    assert.ok(ev && typeof ev === 'object');
    const prep = prepareTurnResolution(run, meta, gameData);
    if (!prep.ok) break;
    applyTurnPerformanceRoll(run, meta, gameData, prep.evaluation, { tier: 'success', scratchedNumber: 12, total: 24 });
    const adv = advanceToNextTurn(run, meta, gameData);

    for (const fe of adv.familyEvents || []) {
      if (fe.kind === 'shuraba') {
        resolveBillionaireShurabaChoice(run, meta, fe.partnerId, 'talk', gameData);
        shurabaHandled += 1;
      } else if (fe.kind === 'child_milestone' && Array.isArray(fe.choices) && fe.choices[0]) {
        applyChildMilestoneChoice(run, meta, fe.childId, fe.milestoneKey, fe.choices[0].id, gameData);
        milestonesHandled += 1;
      }
    }
    assertNoNaN(run, `${scenarioKey}#${runIdx}@age${run.age}`);
    if (adv.ended) break;
  }

  const ending = computeEnding(run, meta, gameData);
  assert.ok(ending && ending.endingDesc.includes('家族傳承'), `${scenarioKey}#${runIdx} 終局應含家族傳承敘事`);
  assert.equal(meta.familyArchive.marriedNpcIds.length >= 1, true);
  if (scenarioKey === 'warm_prodigy') {
    assert.equal(run.children.length, 2);
    assert.equal(run.children.some((c) => c.legacyActive), true, 'warm_prodigy 應達成 30 歲三代同堂反哺');
    assert.equal(meta.familyArchive.threeGenerationsEver, true);
  }
  if (scenarioKey === 'billionaire_harem') {
    assert.equal(divorcedOnce && remarriedOnce, true, 'billionaire_harem 應完成離婚與再婚');
    assert.equal(meta.familyArchive.marriedNpcIds.length >= 2, true);
  }
  return { age: run.age, children: run.children.length, milestonesHandled, shurabaHandled, marriedCount: meta.familyArchive.marriedNpcIds.length };
}

const scenarios = ['warm_prodigy', 'possessive_embrace', 'billionaire_harem'];
let totalPassed = 0;
for (const sc of scenarios) {
  for (let i = 1; i <= 5; i++) {
    const out = runScenario(sc, i);
    totalPassed += 1;
    console.log(`✅ [${sc} #${i}] 終局年齡 ${out.age} · 子女 ${out.children} · 里程碑 ${out.milestonesHandled} · 修羅場 ${out.shurabaHandled} · 歷任配偶 ${out.marriedCount}`);
  }
}

console.log(`\n🎉 Batch C 長程無頭壓測全部通過：${totalPassed} / 15 局（0 NaN、0 崩潰）`);
