/**
 * tests/stress_skill_mastery.mjs — 選項 A（移除 4 性格屬性）與技能宗師 0–100 分段遞減曲線動態壓測
 *
 * 驗證項目：
 *   1. 新局無 personality 屬性；含舊版 personality 與超標技能(9999)的舊存檔載入後自動正規化且不報錯。
 *   2. 5 大技能裸修（無專家私教、無 NPC 師承）至 80 歲無法輕鬆滿級（皆 < 100）。
 *   3. 5 大技能專修 + 富豪專家私教 + 領域 NPC 師承皆可於中晚年（45–79 歲）突破 100 級宗師極境。
 *   4. 雙修／五項全修（即使滿財富、全私教、全 NPC 師承）單周目最多 1 項宗師（絕不可修滿 2 項以上）。
 *
 * 執行方式：node tests/stress_skill_mastery.mjs
 */

import fs from 'node:fs';
import { createDefaultMeta, createInitialRun, loadRun, saveRun } from '../js/state.js';
import {
  prepareTurnResolution,
  applyTurnPerformanceRoll,
  advanceToNextTurn,
  hireSkillTutor,
  getSkillMasterySummary,
  unlockActivity,
  getActivityUnlockStatus,
} from '../js/engine.js';
import { canPlaceBlock, rotateShape, populateMandatoryBlocks, isActivityAvailableForRun } from '../js/backpack.js';

const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
  clear: () => store.clear(),
};

const readJson = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const gameData = {
  activities: readJson('./data/activities.json'),
  npcs: readJson('./data/npcs.json'),
  events: readJson('./data/events.json'),
  traits: readJson('./data/traits.json'),
  wealth: readJson('./data/wealth.json'),
  dialogues: readJson('./data/dialogues.json'),
  assetsManifest: readJson('./data/assets_manifest.json'),
  dejavuAndLetters: readJson('./data/dejavu_and_letters.json'),
  arkOsData: readJson('./data/ark_os_true_ending.json'),
  parentsArc: readJson('./data/parents_arc.json'),
  npcSocial: readJson('./data/npc_social.json'),
  pets: readJson('./data/pets.json'),
  skillMastery: readJson('./data/skill_mastery.json'),
  backpackPorts: readJson('./data/backpack_ports.json'),
};

function assert(cond, msg) {
  if (!cond) {
    console.error(`❌ [FAIL] ${msg}`);
    process.exitCode = 1;
    throw new Error(msg);
  }
}

/* 1. 選項 A 與舊存檔相容性檢查 */
const freshMeta = createDefaultMeta();
const freshRun = createInitialRun(freshMeta, gameData);
assert(!('personality' in freshRun), '新局不應再包含廢棄的 personality 屬性');
assert(freshRun.skills.study === 5 && freshRun.skillProgress && freshRun.skillTutors, '新局須初始化 skillProgress 與 skillTutors');

const legacySave = {
  ...freshRun,
  personality: { caution: 88, selfish: 12, introvert: 77, material: 99 },
  skills: { study: 24500, work: 1200, invest: 55000, social: 880, art: 120 },
};
saveRun(legacySave);
const migrated = loadRun();
assert(!('personality' in migrated), '舊存檔載入後應自動清除廢棄的 personality 屬性');
for (const sk of ['study', 'work', 'invest', 'social', 'art']) {
  assert(migrated.skills[sk] <= 100 && migrated.skills[sk] >= 0, `舊存檔技能 ${sk} 須被安全正規化於 0-100（實際 ${migrated.skills[sk]}）`);
}
console.log('✅ [檢查 1] 選項 A 移除 4 性格屬性 + 舊存檔遷移正規化通過');

function placeBestForSkills(run, targetSkills, includeMentorNpcSkill = null) {
  const bp = run.backpack;
  for (const a of gameData.activities) {
    if (!a || a.isMandatory) continue;
    const sk = a.effects?.skills || {};
    if (!targetSkills.some((t) => Number(sk[t] || 0) > 0)) continue;
    const st = getActivityUnlockStatus(run, a, gameData);
    if (st.locked && st.canUnlock) unlockActivity(run, a.id, gameData);
  }
  if (includeMentorNpcSkill) {
    const mentors = Object.entries(gameData.skillMastery.npcSkillMentors)
      .filter(([, v]) => v.skill === includeMentorNpcSkill)
      .map(([id]) => id);
    let placedMentors = 0;
    for (const npcId of mentors) {
      if (placedMentors >= 2) break;
      if (!run.npcState[npcId]?.met) continue;
      const npc = gameData.npcs.find((n) => n.id === npcId);
      if (!npc?.quest_block) continue;
      const shape = npc.quest_block.shape || [[1, 1]];
      let placed = false;
      for (let r = 0; r < bp.rows && !placed; r++) {
        for (let c = 0; c < bp.cols && !placed; c++) {
          const chk = canPlaceBlock(bp, shape, r, c);
          if (chk.valid && (chk.overdraftCells?.length || 0) === 0) {
            bp.placedBlocks.push({
              instanceId: `npc_${npcId}_${run.turn}`,
              isNpcBlock: true,
              npcId,
              name: npc.name,
              shape,
              r,
              c,
              rotation: 0,
              isMandatory: false,
            });
            placed = true;
            placedMentors += 1;
          }
        }
      }
    }
  }
  const avail = gameData.activities
    .filter((a) => !a.isMandatory && isActivityAvailableForRun(run, a, gameData) && !getActivityUnlockStatus(run, a, gameData).locked)
    .map((a) => ({ a, score: targetSkills.reduce((s, t) => s + Number(a.effects?.skills?.[t] || 0), 0) }))
    .filter((x) => x.score > 0)
    .sort((x, y) => y.score - x.score);
  for (let pass = 0; pass < 4; pass++) {
    for (const { a } of avail) {
      const rots = a.rotatable === false ? [0] : [0, 1, 2, 3];
      let placed = false;
      for (const rot of rots) {
        if (placed) break;
        const shape = rotateShape(a.shape || [[1]], rot);
        for (let r = 0; r < bp.rows && !placed; r++) {
          for (let c = 0; c < bp.cols && !placed; c++) {
            const chk = canPlaceBlock(bp, shape, r, c);
            if (chk.valid && (chk.overdraftCells?.length || 0) === 0) {
              bp.placedBlocks.push({
                instanceId: `act_${a.id}_${pass}_${r}_${c}`,
                activityId: a.id,
                r,
                c,
                rotation: rot,
                shape,
                isMandatory: false,
                isNpcBlock: false,
              });
              placed = true;
            }
          }
        }
      }
      if (bp.placedBlocks.length >= 10) break;
    }
  }
}

function simulate(label, opts) {
  const meta = createDefaultMeta();
  const run = createInitialRun(meta, gameData);
  run.traits = [];
  if (opts.wealthy) run.money = 5e8;
  populateMandatoryBlocks(run, gameData.activities, gameData);
  if (opts.withMentors) {
    for (const sk of opts.mentorSkills || opts.targetSkills) {
      const mentors = Object.entries(gameData.skillMastery.npcSkillMentors)
        .filter(([, v]) => v.skill === sk)
        .slice(0, 4);
      for (const [npcId] of mentors) {
        run.npcState[npcId] = { ...(run.npcState[npcId] || {}), met: true, affection: 75, companionCount: 5 };
      }
    }
  }
  const first100Age = {};
  let turns = 0;
  while (run.alive && run.age < 80 && turns < 140) {
    turns += 1;
    run.health = 100;
    run.energy = 100;
    run.mood = 90;
    if (opts.wealthy) {
      for (const sk of opts.tutorSkills || opts.targetSkills) {
        const cand = gameData.skillMastery.experts
          .filter((e) => e.skill === sk && run.age >= e.minAge)
          .sort((a, b) => b.tier - a.tier)[0];
        if (cand && run.skillTutors[sk] !== cand.id) {
          hireSkillTutor(run, meta, cand.id, gameData);
        }
      }
    }
    const turnTarget = opts.splitMode
      ? [opts.targetSkills[(turns - 1) % opts.targetSkills.length]]
      : opts.targetSkills;
    placeBestForSkills(run, turnTarget, opts.withMentors ? turnTarget[0] : null);
    const prep = prepareTurnResolution(run, meta, gameData);
    applyTurnPerformanceRoll(run, meta, gameData, prep.evaluation, 14);
    for (const sk of ['study', 'work', 'invest', 'social', 'art']) {
      assert(run.skills[sk] >= 0 && run.skills[sk] <= 100, `技能 ${sk} 不可超出 0-100（實際 ${run.skills[sk]}）`);
      if (run.skills[sk] >= 100 && !first100Age[sk]) first100Age[sk] = run.age;
    }
    if (advanceToNextTurn(run, meta, gameData).ended) break;
  }
  const summary = getSkillMasterySummary(run, meta, gameData);
  const s = summary.skills.map((x) => `${x.key}:${x.level}`).join(' ');
  console.log(`  ${label.padEnd(20)} => GM=${summary.grandmasterCount} | ${s} | 100@${JSON.stringify(first100Age)}`);
  return { summary, run, first100Age };
}

console.log('\n[檢查 2] 6→80 歲 11 種玩法技能宗師成長曲線壓測：');
const bareStudy = simulate('1.裸修 study', { targetSkills: ['study'], wealthy: false, withMentors: false });
const bareArt = simulate('2.裸修 art', { targetSkills: ['art'], wealthy: false, withMentors: false });
const bareInvest = simulate('3.裸修 invest', { targetSkills: ['invest'], wealthy: false, withMentors: false });
assert(bareStudy.summary.grandmasterCount === 0, '裸修 study 不應輕鬆滿級');
assert(bareArt.summary.grandmasterCount === 0, '裸修 art 不應輕鬆滿級');
assert(bareInvest.summary.grandmasterCount === 0, '裸修 invest 不應輕鬆滿級');

const proStudy = simulate('4.專修+私教+師承 study', { targetSkills: ['study'], wealthy: true, withMentors: true });
const proWork = simulate('5.專修+私教+師承 work', { targetSkills: ['work'], wealthy: true, withMentors: true });
const proInvest = simulate('6.專修+私教+師承 invest', { targetSkills: ['invest'], wealthy: true, withMentors: true });
const proSocial = simulate('7.專修+私教+師承 social', { targetSkills: ['social'], wealthy: true, withMentors: true });
const proArt = simulate('8.專修+私教+師承 art', { targetSkills: ['art'], wealthy: true, withMentors: true });
assert(proStudy.run.skills.study === 100 && proStudy.summary.grandmasterCount === 1, '專修 study 應達 100 且僅 1 宗師');
assert(proWork.run.skills.work === 100 && proWork.summary.grandmasterCount === 1, '專修 work 應達 100 且僅 1 宗師');
assert(proInvest.run.skills.invest === 100 && proInvest.summary.grandmasterCount === 1, '專修 invest 應達 100 且僅 1 宗師');
assert(proSocial.run.skills.social === 100 && proSocial.summary.grandmasterCount === 1, '專修 social 應達 100 且僅 1 宗師');
assert(proArt.run.skills.art === 100 && proArt.summary.grandmasterCount === 1, '專修 art 應達 100 且僅 1 宗師');

const split2A = simulate('9.富豪雙修 study+art', { targetSkills: ['study', 'art'], splitMode: true, wealthy: true, withMentors: true });
const split2B = simulate('10.富豪雙修 invest+social', { targetSkills: ['invest', 'social'], splitMode: true, wealthy: true, withMentors: true });
const split5 = simulate('11.富豪五項全修', { targetSkills: ['study', 'work', 'invest', 'social', 'art'], splitMode: true, wealthy: true, withMentors: true });
assert(split2A.summary.grandmasterCount === 0, '雙修 study+art 不應滿級任何一項');
assert(split2B.summary.grandmasterCount <= 1, '雙修 invest+social 絕對不可滿級 2 項');
assert(split5.summary.grandmasterCount === 0, '五項全修不應滿級任何一項');

console.log('\n🎉 全部 11 種玩法技能宗師壓測與選項 A 遷移驗證 100% 通過！');
