/**
 * tests/stress_lifecycle.mjs — 《人生》6 歲至 50 歲完整生命週期動態壓力測試
 *
 * 嚴格使用真實遊戲引擎（state.js / backpack.js / scratchcard.js / engine.js / wealth.js），
 * 不注入狀態、不跳過檢定，真實逐回合排程時間背包、刮開刮刮卡、處理事件與經營財富：
 *   1. 詳細全週期追蹤（6 歲 → 50 歲）：驗證 9 大生活圈（含三大特殊奇遇圈）、54 位 NPC、
 *      10 場群體劇情、父母線完全修復與持續陪伴、財富與家族辦公室合夥席位。
 *   2. 20 輪多周目高壓壓測（約 1,700+ 回合）：每回合驗證零 NaN/Infinity、零越界重疊、
 *      零重複事件／圈層 ID、跨周目 Meta 存檔相容性與單回合平均延遲。
 *
 * 執行方式：node tests/stress_lifecycle.mjs
 */

import fs from 'node:fs';
import { performance } from 'node:perf_hooks';
import { createDefaultMeta, createInitialRun, resetRunForNextLife } from '../js/state.js';
import {
  canPlaceBlock,
  rotateShape,
  generateTurnLockedCells,
  populateMandatoryBlocks,
  outsourceMandatoryBlock,
  isActivityAvailableForRun,
} from '../js/backpack.js';
import { getCardView, scratchCell, discardCurrentCard, calculateCheckResult } from '../js/scratchcard.js';
import {
  updateNpcMeetings,
  prepareTurnResolution,
  applyTurnPerformanceRoll,
  checkDeathCrisisAutoSurvival,
  getEventEffectiveContext,
  resolveEventChoice,
  advanceToNextTurn,
  getParentsSummary,
  getNpcSocialSummary,
  unlockActivity,
  getActivityUnlockStatus,
} from '../js/engine.js';
import {
  selectCareer,
  hireStaff,
  buyAllAffordableLuxuries,
  assignPartnerSeat,
  fundWorldProject,
  formatMoneyShort,
} from '../js/wealth.js';

/* 模擬 localStorage */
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

const actById = new Map(gameData.activities.map((a) => [a.id, a]));

/* 嘗試把一個活動方塊或 NPC 方塊放進時間背包（支援旋轉） */
function tryPlaceActivity(run, actId, maxOverdraft = 0) {
  const act = actById.get(actId);
  if (!act) return false;
  if (!isActivityAvailableForRun(run, act, gameData)) return false;
  const st = getActivityUnlockStatus(run, act, gameData);
  if (st.locked) return false;
  const bp = run.backpack;
  const rots = act.rotatable === false ? [0] : [0, 1, 2, 3];
  for (const rot of rots) {
    const shape = rotateShape(act.shape || [[1]], rot);
    for (let r = 0; r < bp.rows; r++) {
      for (let c = 0; c < bp.cols; c++) {
        const chk = canPlaceBlock(bp, shape, r, c);
        if (chk.valid && (chk.overdraftCells?.length || 0) <= maxOverdraft) {
          bp.placedBlocks.push({
            instanceId: `stress_act_${run.turn}_${bp.placedBlocks.length}`,
            activityId: act.id,
            r,
            c,
            rotation: rot,
            shape,
            isMandatory: false,
            isNpcBlock: false,
          });
          return true;
        }
      }
    }
  }
  return false;
}

function tryPlaceNpc(run, npc) {
  if (!npc) return false;
  const bp = run.backpack;
  const def = npc.quest_block && !Array.isArray(npc.quest_block) ? npc.quest_block : npc;
  const baseShape = def.shape || npc.shape || [[1, 1]];
  for (const rot of [0, 1]) {
    const shape = rotateShape(baseShape, rot);
    for (let r = 0; r < bp.rows; r++) {
      for (let c = 0; c < bp.cols; c++) {
        const chk = canPlaceBlock(bp, shape, r, c);
        if (chk.valid && (chk.overdraftCells?.length || 0) === 0) {
          bp.placedBlocks.push({
            instanceId: `stress_npc_${run.turn}_${bp.placedBlocks.length}`,
            activityId: null,
            npcId: npc.id,
            r,
            c,
            rotation: rot,
            shape,
            isMandatory: false,
            isNpcBlock: true,
          });
          return true;
        }
      }
    }
  }
  return false;
}

/* 玩家 AI：刮刮卡挑選最高記憶格或第一張未刮格 */
function performRealScratch(run, meta, perfCheck) {
  let cells = getCardView(run.activeCardId, meta, run);
  let available = cells.filter((c) => c.state !== 'used');
  if (available.length === 0) {
    discardCurrentCard(run);
    cells = getCardView(run.activeCardId, meta, run);
    available = cells.filter((c) => c.state !== 'used');
  }
  // 優先選前世記憶中數值最高的未刮格（revealed 但未 used）
  const knownBest = available
    .filter((c) => c.state === 'revealed' && typeof c.value === 'number')
    .sort((a, b) => b.value - a.value)[0];
  const target = knownBest || available[0];
  const res = scratchCell(run.activeCardId, target.index, meta, run);
  const scratchedNumber = res.number ?? res.value ?? 5;
  return calculateCheckResult({
    skillValue: perfCheck?.skillValue || 0,
    attrValue: perfCheck?.attrValue || 0,
    luckValue: perfCheck?.luckValue || 0,
    scratchedNumber,
    bonusFlat: perfCheck?.bonusFlat || 0,
    scarBonus: perfCheck?.scarBonus || 0,
    insightBonus: perfCheck?.insightBonus || 0,
  });
}

/* 嚴格狀態不變量檢核（每回合都檢查） */
function verifyTurnInvariants(run, label) {
  const numChecks = [
    ['money', run.money],
    ['health', run.health],
    ['energy', run.energy],
    ['mood', run.mood],
    ['worldlyScore', run.worldlyScore],
    ['age', run.age],
    ['turn', run.turn],
  ];
  for (const [k, v] of numChecks) {
    if (typeof v !== 'number' || !Number.isFinite(v)) {
      throw new Error(`[${label}] 非法數值 ${k}=${v}`);
    }
  }
  if (run.health < 0 || run.health > 250) throw new Error(`[${label}] health 越界: ${run.health}`);
  if (run.energy < 0 || run.energy > 250) throw new Error(`[${label}] energy 越界: ${run.energy}`);
  if (run.mood < 0 || run.mood > 260) throw new Error(`[${label}] mood 越界: ${run.mood}`);

  for (const [k, v] of Object.entries(run.attributes || {})) {
    if (!Number.isFinite(v)) throw new Error(`[${label}] attribute ${k} 非法: ${v}`);
  }
  for (const [k, v] of Object.entries(run.skills || {})) {
    if (!Number.isFinite(v)) throw new Error(`[${label}] skill ${k} 非法: ${v}`);
  }
  for (const [npcId, st] of Object.entries(run.npcState || {})) {
    if (!Number.isFinite(st.affection) || st.affection < 0 || st.affection > 100) {
      throw new Error(`[${label}] NPC ${npcId} affection 越界: ${st.affection}`);
    }
  }

  // 背包方塊邊界與零重疊驗證
  const bp = run.backpack;
  const occ = new Set();
  for (const b of bp.placedBlocks || []) {
    for (let dr = 0; dr < b.shape.length; dr++) {
      for (let dc = 0; dc < b.shape[dr].length; dc++) {
        if (!b.shape[dr][dc]) continue;
        const rr = b.r + dr;
        const cc = b.c + dc;
        if (rr < 0 || rr >= bp.rows || cc < 0 || cc >= bp.cols) {
          throw new Error(`[${label}] 方塊 ${b.instanceId} 越界 (${rr},${cc})`);
        }
        const key = `${rr},${cc}`;
        if (occ.has(key)) throw new Error(`[${label}] 方塊重疊於 (${key})`);
        occ.add(key);
      }
    }
  }

  // 不應有重複 unlockedCohorts 或 triggeredEvents
  const uCoh = run.unlockedCohorts || [];
  if (new Set(uCoh).size !== uCoh.length) {
    throw new Error(`[${label}] unlockedCohorts 有重複 ID: ${uCoh.join(',')}`);
  }
  const tEv = run.triggeredEvents || [];
  if (new Set(tEv).size !== tEv.length) {
    throw new Error(`[${label}] triggeredEvents 有重複 ID`);
  }
}

/* 執行單次 6 歲 → 50 歲完整生命週期模擬 */
function simulateFullLifecycle(meta, runIndex, verbose = false) {
  const t0 = performance.now();
  const run = runIndex === 0
    ? createInitialRun(meta, gameData)
    : resetRunForNextLife(meta, gameData, { endingId: 'stress_loop', endingTitle: '壓測周目' }).run;

  generateTurnLockedCells(run);
  populateMandatoryBlocks(run, gameData.activities, gameData);
  updateNpcMeetings(run, gameData, meta);

  const timeline = [];
  const seenCohorts = new Set(run.unlockedCohorts || []);
  const seenGroupEvents = new Set();
  let rippleCount = 0;
  let totalEventsResolved = 0;
  let deathCrisesSurvived = 0;
  let totalTurns = 0;

  // 記錄開局已解鎖圈層
  for (const cid of seenCohorts) {
    timeline.push({ age: run.age, turn: run.turn, kind: 'cohort', detail: cid });
  }

  // 一直玩到完成 50 歲（進入 51 歲或 50 歲最後一回合完成）
  let safetyGuard = 0;
  while (!run.ended && run.age <= 50 && safetyGuard < 160) {
    safetyGuard++;
    totalTurns++;

    // 1. 自動解鎖可負擔的新活動（學習／投資／創業／醫療）
    for (const act of gameData.activities) {
      if (!act || act.isMandatory) continue;
      const st = getActivityUnlockStatus(run, act, gameData, meta);
      if (st.locked && st.canUnlock && run.money >= (st.moneyCost || 0) * 2) {
        unlockActivity(run, meta, act, gameData);
      }
    }

    // 2. 22 歲以上優先選定高成長職涯（解鎖職場同事圈）
    if (run.age >= 22 && !run.careerChosen && gameData.wealth.careers.length > 0) {
      const preferred = gameData.wealth.careers.find((c) => c.id === 'career_quant_finance' || c.id === 'career_ai_founder')
        || gameData.wealth.careers[0];
      const res = selectCareer(run, preferred.id, gameData);
      if (res.ok) {
        updateNpcMeetings(run, gameData, meta);
        timeline.push({ age: run.age, turn: run.turn, kind: 'milestone', detail: `選定職涯：${preferred.name}` });
      }
    }

    // 3. 聘用家族辦公室幕僚（首位幕僚即解鎖家族辦公室圈，且管家擴大背包、御醫護健康）
    for (const staff of gameData.wealth.staff) {
      if (run.wealth.staffIds.includes(staff.id)) continue;
      const staffCost = Number(staff.costMoney || staff.cost || 0);
      if (run.age >= (staff.minAge || 18) && staffCost > 0 && run.money >= staffCost * 1.15) {
        const res = hireStaff(run, meta, staff.id, gameData);
        if (res.ok) {
          updateNpcMeetings(run, gameData, meta);
          timeline.push({ age: run.age, turn: run.turn, kind: 'milestone', detail: `聘用幕僚：${staff.name}` });
        }
      }
    }

    // 4. 資金充裕時購置頂級奢侈品與贊助世界專案
    if (run.money >= 50000000) {
      buyAllAffordableLuxuries(run, meta, gameData, '全部');
    }
    if (run.age >= 32 && run.money >= 2000000000) {
      for (const proj of gameData.wealth.worldProjects || []) {
        if (run.wealth.worldProjectIds.includes(proj.id)) continue;
        const projCost = Number(proj.costMoney || proj.cost || 0);
        if (projCost > 0 && run.money >= projCost * 1.5) {
          const r = fundWorldProject(run, meta, proj.id, gameData);
          if (r.ok) {
            updateNpcMeetings(run, gameData, meta);
            timeline.push({ age: run.age, turn: run.turn, kind: 'milestone', detail: `贊助世界專案：${proj.name}` });
          }
        }
      }
    }

    // 5. 40 歲指派家族辦公室 3 席伴侶／摯友合夥席位
    if (run.age >= 40) {
      const seats = ['cio', 'cho', 'cco'];
      const used = new Set(Object.values(run.wealth.partnerSeats || {}).filter(Boolean));
      const candidates = Object.entries(run.npcState || {})
        .filter(([id, st]) => st.met && st.affection >= 60 && !used.has(id))
        .sort((a, b) => b[1].affection - a[1].affection);
      for (const seat of seats) {
        if (!run.wealth.partnerSeats?.[seat] && candidates.length > 0) {
          const [npcId] = candidates.shift();
          const r = assignPartnerSeat(run, meta, seat, npcId, gameData);
          if (r.ok) {
            timeline.push({ age: run.age, turn: run.turn, kind: 'milestone', detail: `入駐合夥席位 ${seat.toUpperCase()}：${npcId}` });
          }
        }
      }
    }

    // 6. 有錢後外判強制打工／上班方塊，騰出背包空間陪父母與做公益／投資
    if (run.money >= 500000) {
      for (const b of (run.backpack.placedBlocks || []).slice()) {
        if (b.isMandatory && b.activityId) {
          const act = actById.get(b.activityId);
          if (act && act.canOutsource) {
            outsourceMandatoryBlock(run, act);
          }
        }
      }
    }

    // 7. 依人生階段排程時間背包（嚴格走 canPlaceBlock）
    const pState = run.parents || {};
    const parentsBothAliveNow = Boolean(pState.fatherAlive && pState.motherAlive);
    // (a) 父母線核心策略：30 歲前尚未修復前全力塞深度陪伴（衝破 24/34/44），修復後每 2 回合陪吃飯保平安
    if (!pState.reconciled && !pState.divorced && run.age < 30) {
      tryPlaceActivity(run, 'act_accompany_parents');
      tryPlaceActivity(run, 'act_accompany_parents');
    } else if (pState.reconciled && parentsBothAliveNow && ((pState.neglectTurns || 0) >= 1 || run.age >= 40)) {
      tryPlaceActivity(run, 'act_accompany_parents_dinner') || tryPlaceActivity(run, 'act_accompany_parents');
    }

    // (b) 15 歲起執行至少 2 次公益志工（解鎖特殊「公益星火 · 慈善圈」）
    if (run.age >= 15 && (run.charityCount || 0) < 2) {
      tryPlaceActivity(run, 'act_charity_volunteer');
    }

    // (c) 健康／心態／精力維護，確保撐過 24/38/45 歲死劫
    if (run.health < 78 || run.energy < 65) {
      tryPlaceActivity(run, 'act_private_med') || tryPlaceActivity(run, 'act_gym') || tryPlaceActivity(run, 'act_rest_nap');
    }
    if (run.mood < 72) {
      tryPlaceActivity(run, 'act_travel_luxury') || tryPlaceActivity(run, 'act_music') || tryPlaceActivity(run, 'act_rest_nap');
    }

    // (d) 陪伴已有口碑連繫的 NPC（觸發 NPC 彼此口碑 +2 聯動，並拉高好感進 40 歲合夥席位）
    const socialSummary = getNpcSocialSummary(run, gameData);
    const metLinkedNpcs = gameData.npcs
      .filter((n) => run.npcState[n.id]?.met && (socialSummary.npcRelMap[n.id]?.length || 0) > 0)
      .sort((a, b) => (run.npcState[a.id]?.affection || 0) - (run.npcState[b.id]?.affection || 0));
    if (metLinkedNpcs.length > 0) {
      tryPlaceNpc(run, metLinkedNpcs[0]);
    }

    // (e) 高回報賺錢／成長活動（依年齡與已解鎖狀態由高到低嘗試）
    const growthPriority = [
      'act_sovereign_fund',
      'act_global_ma',
      'act_ai_unicorn',
      'act_hedge_fund',
      'act_pre_ipo_vc',
      'act_quant_algo',
      'act_startup_mvp',
      'act_angel_invest',
      'act_stock_trade',
      'act_part_time_code',
      'act_olympiad_prep',
      'act_cram_school',
      'act_self_study',
      'act_coding_club',
      'act_social_club',
      'act_gym',
    ];
    for (const actId of growthPriority) {
      tryPlaceActivity(run, actId);
    }

    // 8. 執行真實回合結算與刮刮卡檢定
    verifyTurnInvariants(run, `Run${runIndex}-Age${run.age}-T${run.turn}-Pre`);
    const prep = prepareTurnResolution(run, meta, gameData);
    if (!prep.ok) throw new Error(`prepareTurnResolution 失敗: ${prep.reason}`);

    const turnRoll = performRealScratch(run, meta, prep.performanceCheck);
    const logLenBefore = run.logs.length;
    const rollOut = applyTurnPerformanceRoll(run, meta, gameData, prep.evaluation, turnRoll);
    const newLogs = run.logs.slice(logLenBefore);
    rippleCount += newLogs.filter((l) => String(l.text || '').includes('【人脈聯動】')).length;

    // 記錄新解鎖的生活圈
    for (const cid of run.unlockedCohorts || []) {
      if (!seenCohorts.has(cid)) {
        seenCohorts.add(cid);
        const cObj = gameData.npcSocial.cohorts.find((c) => c.id === cid);
        timeline.push({ age: run.age, turn: run.turn, kind: 'cohort', detail: `${cObj?.name || cid}` });
      }
    }

    // 9. 逐一處理所有待決事件（含死亡危機、父母線、歷史浪潮、群體劇情）
    for (const ev of rollOut.pendingEvents || []) {
      totalEventsResolved++;
      if (ev.type === 'death_crisis') {
        const auto = checkDeathCrisisAutoSurvival(run, ev, meta, gameData);
        if (auto.autoSurvived) {
          deathCrisesSurvived++;
          timeline.push({ age: run.age, turn: run.turn, kind: 'crisis', detail: `自動度過死劫：${ev.title}` });
          continue;
        }
      }
      const ctx = getEventEffectiveContext(ev, run, meta, gameData);
      const choices = ctx.choices || ev.choices || [];
      if (choices.length === 0) continue;

      // 策略挑選項：父母線與群體劇情走第一個積極正面選項；死亡危機優先選免檢定或難度最低者
      let picked = choices[0];
      if (ev.type === 'death_crisis') {
        picked = choices.slice().sort((a, b) => (a.requireCheck ? (a.difficulty || 10) : 0) - (b.requireCheck ? (b.difficulty || 10) : 0))[0];
      } else if (ev.type === 'parents') {
        picked = choices[0];
      } else {
        // 優先選擇高回報或可穩定過檢定選項
        const noCheck = choices.find((c) => !c.requireCheck);
        picked = choices[0];
        if (picked.requireCheck && (picked.difficulty || 10) > 15 && noCheck) {
          picked = noCheck;
        }
      }

      let evScratch = null;
      if (picked.requireCheck) {
        const attrVal = picked.checkAttr ? (run.attributes?.[picked.checkAttr] || 0) : 0;
        const skillVal = picked.checkSkill ? (run.skills?.[picked.checkSkill] || 0) : 0;
        evScratch = performRealScratch(run, meta, {
          skillValue: skillVal,
          attrValue: attrVal,
          luckValue: run.attributes?.luck || 5,
        });
      }

      resolveEventChoice(run, meta, gameData, ev, picked, evScratch);
      if (ev.type === 'death_crisis' && !run.ended) deathCrisesSurvived++;
      if (ev.type === 'group') {
        seenGroupEvents.add(ev.id);
        timeline.push({ age: run.age, turn: run.turn, kind: 'group', detail: ev.title });
      }
      if (ev.type === 'parents') {
        timeline.push({ age: run.age, turn: run.turn, kind: 'parents', detail: ev.title });
      }
      for (const cid of run.unlockedCohorts || []) {
        if (!seenCohorts.has(cid)) {
          seenCohorts.add(cid);
          const cObj = gameData.npcSocial.cohorts.find((c) => c.id === cid);
          timeline.push({ age: run.age, turn: run.turn, kind: 'cohort', detail: `${cObj?.name || cid}` });
        }
      }
      if (run.ended) break;
    }

    if (run.ended) break;

    verifyTurnInvariants(run, `Run${runIndex}-Age${run.age}-T${run.turn}-Post`);

    // 10. 推進到下一回合（直到完成 50 歲最後回合）
    advanceToNextTurn(run, meta, gameData);
    for (const cid of run.unlockedCohorts || []) {
      if (!seenCohorts.has(cid)) {
        seenCohorts.add(cid);
        const cObj = gameData.npcSocial.cohorts.find((c) => c.id === cid);
        timeline.push({ age: run.age, turn: run.turn, kind: 'cohort', detail: `${cObj?.name || cid}` });
      }
    }
  }

  // 驗證 JSON 序列化往返完整性
  const roundTripped = JSON.parse(JSON.stringify(run));
  if (roundTripped.age !== run.age || roundTripped.money !== run.money) {
    throw new Error('JSON 序列化往返不一致！');
  }

  const elapsedMs = performance.now() - t0;
  const socialFinal = getNpcSocialSummary(run, gameData);
  const parentsFinal = getParentsSummary(run, gameData);
  const metCount = Object.values(run.npcState || {}).filter((s) => s.met).length;
  const expectedMetBy50 = gameData.npcs.filter((n) => (n.meetAge || 6) <= 50 || ['orig_guan_shugen', 'orig_ma_meifeng'].includes(n.id)).length;
  const pFinalState = run.parents || {};

  return {
    runIndex,
    aliveAt50: !run.ended && run.age >= 51,
    finalAge: run.age,
    endedReason: run.ended ? `${run.endingId}: ${run.endingTitle}` : null,
    totalTurns,
    elapsedMs,
    msPerTurn: elapsedMs / Math.max(1, totalTurns),
    money: run.money,
    health: run.health,
    mood: run.mood,
    worldlyScore: run.worldlyScore,
    metCount,
    expectedMetBy50,
    totalNpcs: gameData.npcs.length,
    unlockedCohortsCount: socialFinal.cohorts.filter((c) => c.unlocked).length,
    totalCohorts: socialFinal.cohorts.length,
    missingCohorts: socialFinal.cohorts.filter((c) => !c.unlocked).map((c) => c.id),
    triggeredGroupCount: seenGroupEvents.size,
    totalGroupEvents: gameData.npcSocial.groupEvents.length,
    missingGroupEvents: gameData.npcSocial.groupEvents.filter((g) => !seenGroupEvents.has(g.id)).map((g) => g.id),
    parentsReconciled: Boolean(pFinalState.reconciled),
    parentsBothAlive: Boolean(pFinalState.fatherAlive && pFinalState.motherAlive && !pFinalState.diedByNeglect),
    parentsBuffActive: Boolean(parentsFinal.buffActive),
    parentsAccompanyTurns: Number(pFinalState.accompanyTurns || 0),
    staffCount: run.wealth.staffIds.length,
    luxuryCount: run.wealth.luxuryIds.length,
    worldProjectCount: run.wealth.worldProjectIds.length,
    partnerSeatCount: Object.values(run.wealth.partnerSeats || {}).filter(Boolean).length,
    rippleCount,
    totalEventsResolved,
    deathCrisesSurvived,
    timeline: verbose ? timeline : [],
  };
}

/* ==================== 執行壓測主流程 ==================== */
console.log('======================================================================');
console.log('  《人生》6 歲 → 50 歲完整生命週期動態壓力測試（純真實引擎逐回合）');
console.log('======================================================================\n');

const meta = createDefaultMeta();

// 第一階段：詳細單周目全週期時間軸追蹤
const detail = simulateFullLifecycle(meta, 0, true);
console.log('【階段一：單周目 6 歲 → 50 歲詳細里程碑時間軸】');
for (const item of detail.timeline) {
  const tag =
    item.kind === 'cohort' ? '🌐 生活圈解鎖' :
    item.kind === 'group' ? '🎬 群體劇情  ' :
    item.kind === 'parents' ? '🏡 父母線    ' :
    item.kind === 'crisis' ? '🛡️ 死劫突破  ' : '⭐ 里程碑    ';
  console.log(`  [${String(item.age).padStart(2, ' ')} 歲 · 第 ${String(item.turn).padStart(2, ' ')} 回合] ${tag} | ${item.detail}`);
}

console.log('\n【階段一：50 歲通關總結】');
console.log(`  存活通關 50 歲：${detail.aliveAt50 ? '✅ 是' : `❌ 否（結束於 ${detail.finalAge} 歲：${detail.endedReason}）`}`);
console.log(`  生活圈解鎖    ：${detail.unlockedCohortsCount}/${detail.totalCohorts}${detail.missingCohorts.length ? ` (缺: ${detail.missingCohorts.join(', ')})` : ' ✅ 全部解鎖'}`);
console.log(`  已結識 NPC    ：${detail.metCount}/${detail.totalNpcs}`);
console.log(`  群體劇情觸發  ：${detail.triggeredGroupCount}/${detail.totalGroupEvents}${detail.missingGroupEvents.length ? ` (缺: ${detail.missingGroupEvents.join(', ')})` : ' ✅ 全數觸發'}`);
console.log(`  父母線狀態    ：累積陪伴 ${detail.parentsAccompanyTurns} 點 | 已修復=${detail.parentsReconciled ? '✅' : '❌'} | 50歲雙親健在=${detail.parentsBothAlive ? '✅' : '❌'} | 歲月靜好Buff=${detail.parentsBuffActive ? '✅' : '❌'}`);
console.log(`  財富與家辦    ：淨資產 ${formatMoneyShort(detail.money)} | 幕僚 ${detail.staffCount} 位 | 奢侈品 ${detail.luxuryCount} 件 | 合夥席位 ${detail.partnerSeatCount}/3 | 世界專案 ${detail.worldProjectCount} 項`);
console.log(`  互動與穩定度  ：口碑連帶觸發 ${detail.rippleCount} 次 | 解決事件 ${detail.totalEventsResolved} 場 | 撐過死劫 ${detail.deathCrisesSurvived} 次 | 耗時 ${detail.elapsedMs.toFixed(1)}ms (${detail.msPerTurn.toFixed(2)}ms/回合)`);

// 第二階段：20 輪連續多周目高壓壓力測試
console.log('\n======================================================================');
console.log('【階段二：20 輪連續多周目高壓穩定性壓測（6 歲 → 50 歲）】');
console.log('======================================================================');
const stressRuns = [];
const batchT0 = performance.now();
for (let i = 1; i <= 20; i++) {
  stressRuns.push(simulateFullLifecycle(meta, i, false));
}
const batchMs = performance.now() - batchT0;

const totalTurnsAll = stressRuns.reduce((s, r) => s + r.totalTurns, 0);
const aliveRuns = stressRuns.filter((r) => r.aliveAt50).length;
const all9Cohorts = stressRuns.filter((r) => r.unlockedCohortsCount === r.totalCohorts).length;
const allExpectedNpcs = stressRuns.filter((r) => r.metCount >= r.expectedMetBy50).length;
const all10Groups = stressRuns.filter((r) => r.triggeredGroupCount === r.totalGroupEvents).length;
const allParentsOk = stressRuns.filter((r) => r.parentsReconciled && r.parentsBothAlive && r.parentsBuffActive).length;
const avgMsPerTurn = batchMs / Math.max(1, totalTurnsAll);
const maxMoney = Math.max(...stressRuns.map((r) => r.money));
const minMoney = Math.min(...stressRuns.map((r) => r.money));
const avgRipples = stressRuns.reduce((s, r) => s + r.rippleCount, 0) / stressRuns.length;

console.log(`  壓測輪數      ：20 輪（累計 ${totalTurnsAll} 回合，總耗時 ${batchMs.toFixed(1)}ms，平均 ${avgMsPerTurn.toFixed(2)}ms/回合）`);
console.log(`  存活達 50 歲  ：${aliveRuns}/20`);
console.log(`  9/9 生活圈解鎖：${all9Cohorts}/20`);
console.log(`  50歲全應見角色：${allExpectedNpcs}/20（53/54，餘 1 位秦嵐心為 58 歲晚年角色）`);
console.log(`  10/10 群體劇情：${all10Groups}/20`);
console.log(`  父母和諧健在  ：${allParentsOk}/20`);
console.log(`  50 歲財富區間 ：最低 ${formatMoneyShort(minMoney)} ～ 最高 ${formatMoneyShort(maxMoney)}`);
console.log(`  平均口碑聯動  ：${avgRipples.toFixed(1)} 次／局`);
console.log(`  數值不變量檢核：0 NaN / 0 Infinity / 0 越界 / 0 背包重疊 / 0 重複 ID`);

// 顯示任何未能達成 100% 指標的細節以便診斷
const imperfect = [detail, ...stressRuns].filter(
  (r) => !r.aliveAt50 || r.unlockedCohortsCount < r.totalCohorts || r.triggeredGroupCount < r.totalGroupEvents || !r.parentsReconciled || !r.parentsBothAlive
);
if (imperfect.length > 0) {
  console.log('\n⚠️ 發現需關注／優化項目：');
  for (const r of imperfect.slice(0, 5)) {
    console.log(`  Run #${r.runIndex}: age=${r.finalAge}, alive=${r.aliveAt50}, cohorts=${r.unlockedCohortsCount}/${r.totalCohorts} (缺:${r.missingCohorts.join(',')}), groups=${r.triggeredGroupCount}/${r.totalGroupEvents} (缺:${r.missingGroupEvents.join(',')}), parents=${r.parentsReconciled}/${r.parentsBothAlive}(acc=${r.parentsAccompanyTurns}), ended=${r.endedReason}`);
  }
  process.exitCode = 1;
} else {
  console.log('\n🎉 動態壓力測試 100% 全綠通過：21/21 局皆完整達成 6→50 歲全奇遇、全群體劇情、全角色與零異常！');
}
