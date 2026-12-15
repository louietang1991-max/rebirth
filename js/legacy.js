/**
 * legacy.js — Batch D：18種主支線結局判定、全34張結局CG圖鑑、人生編年史取樣與SVG輸出、NG+輪迴記憶點與挑戰契約
 *
 * Pure ES6+ module. Zero external dependencies. No DOM access.
 */

import { computeNetWorth } from './venture.js';
import { getEffectiveMaxAge } from './expedition.js';

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const asArray = (v) => (Array.isArray(v) ? v : []);
const toNum = (v, fallback = 0) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
};

export function getLegacyData(gameData = null) {
  return isObj(gameData?.legacyAndEndings) ? gameData.legacyAndEndings : {};
}

export function extractCgKey(cgPathOrKey) {
  if (typeof cgPathOrKey !== 'string' || !cgPathOrKey) return '';
  return cgPathOrKey.split('/').pop().trim();
}

export function unlockCgInMeta(meta, cgPathOrKey) {
  if (!isObj(meta)) return false;
  const key = extractCgKey(cgPathOrKey);
  if (!key) return false;
  if (!Array.isArray(meta.unlockedEndingCgs)) meta.unlockedEndingCgs = [];
  if (!meta.unlockedEndingCgs.includes(key)) {
    meta.unlockedEndingCgs.push(key);
    return true;
  }
  return false;
}

/* ------------------------------------------------------------------ */
/* 挑戰契約檢查輔助（供 backpack.js / engine.js / main.js 讀取）          */
/* ------------------------------------------------------------------ */

export function hasActiveChallenge(run, challengeId) {
  return asArray(run?.originConfig?.challengeIds).includes(challengeId);
}

export function getActiveChallengeModifiers(run, gameData = null) {
  const activeIds = asArray(run?.originConfig?.challengeIds);
  const allDefs = asArray(getLegacyData(gameData).challenges);
  const mods = {
    extraLockedCells: 0,
    skillGainMult: 1,
    singleRomanceOnly: false,
    affectionGainMult: 1,
    forbidDiscardCard: false,
    clearBonusFoil: 0,
    companyGrowthMult: 1,
    extraEnergyDrain: 0,
    incomeMult: 1,
    karmaMult: 1,
  };
  for (const cid of activeIds) {
    const def = allDefs.find((c) => c && c.id === cid);
    if (!def) continue;
    const m = def.modifiers || {};
    mods.extraLockedCells += toNum(m.extraLockedCells, 0);
    if (toNum(m.skillGainMult, 1) !== 1) mods.skillGainMult *= toNum(m.skillGainMult, 1);
    if (m.singleRomanceOnly) mods.singleRomanceOnly = true;
    if (toNum(m.affectionGainMult, 1) !== 1) mods.affectionGainMult *= toNum(m.affectionGainMult, 1);
    if (m.forbidDiscardCard) mods.forbidDiscardCard = true;
    mods.clearBonusFoil += toNum(m.clearBonusFoil, 0);
    if (toNum(m.companyGrowthMult, 1) !== 1) mods.companyGrowthMult *= toNum(m.companyGrowthMult, 1);
    mods.extraEnergyDrain += toNum(m.extraEnergyDrain, 0);
    if (toNum(m.incomeMult, 1) !== 1) mods.incomeMult *= toNum(m.incomeMult, 1);
    mods.karmaMult *= toNum(def.karmaMult, 1);
  }
  return mods;
}

/* ------------------------------------------------------------------ */
/* 人生編年史每回合取樣與里程碑記錄                                       */
/* ------------------------------------------------------------------ */

export function recordChronicleSnapshot(run, gameData = null) {
  if (!isObj(run)) return null;
  if (!isObj(run.chronicle)) {
    run.chronicle = { snapshots: [], highlights: [], peakMoney: 0, peakNetWorth: 0 };
  }
  if (!Array.isArray(run.chronicle.snapshots)) run.chronicle.snapshots = [];

  const money = Math.max(0, Math.round(toNum(run.money, 0)));
  const netWorth = computeNetWorth(run, gameData);
  run.chronicle.peakMoney = Math.max(toNum(run.chronicle.peakMoney, 0), money);
  run.chronicle.peakNetWorth = Math.max(toNum(run.chronicle.peakNetWorth, 0), netWorth);

  const snap = {
    age: Math.round(toNum(run.age, 6)),
    turn: toNum(run.turn, 1),
    money,
    netWorth,
    worldlyScore: Math.round(toNum(run.worldlyScore, 0)),
    mood: Math.round(toNum(run.mood, 60)),
    health: Math.round(toNum(run.health, 100)),
  };

  const list = run.chronicle.snapshots;
  if (list.length > 0 && list[list.length - 1].age === snap.age) {
    list[list.length - 1] = snap;
  } else {
    list.push(snap);
  }
  if (list.length > 45) list.splice(0, list.length - 45);
  return snap;
}

export function addChronicleHighlight(run, icon, title, detail = '') {
  if (!isObj(run)) return;
  if (!isObj(run.chronicle)) {
    run.chronicle = { snapshots: [], highlights: [], peakMoney: toNum(run.money), peakNetWorth: toNum(run.money) };
  }
  if (!Array.isArray(run.chronicle.highlights)) run.chronicle.highlights = [];
  if (run.chronicle.highlights.some((h) => h && h.title === title)) return;
  run.chronicle.highlights.push({
    age: Math.round(toNum(run.age, 6)),
    turn: toNum(run.turn, 1),
    icon,
    title,
    detail,
  });
  if (run.chronicle.highlights.length > 40) {
    run.chronicle.highlights.splice(0, run.chronicle.highlights.length - 40);
  }
}

/* ------------------------------------------------------------------ */
/* 金色 NPC 專屬轉折／終局 CG 解鎖（20 張實體圖全盤活）                   */
/* ------------------------------------------------------------------ */

export function syncGoldenNpcCgUnlocks(run, meta, gameData = null) {
  if (!isObj(run) || !isObj(meta)) return [];
  const goldenGallery = asArray(getLegacyData(gameData).goldenNpcCgGallery);
  const newlyUnlocked = [];
  for (const item of goldenGallery) {
    if (!item || !item.npcId) continue;
    const st = run.npcState?.[item.npcId];
    if (!st || !st.met) continue;
    const stages = asArray(st.unlockedStages).length;
    const aff = toNum(st.affection, 0);
    // 轉折 CG：好感達 50 或已推進至少 2 段專屬劇情
    if ((aff >= 50 || stages >= 2) && item.turningCg) {
      if (unlockCgInMeta(meta, item.turningCg)) {
        newlyUnlocked.push({ npcId: item.npcId, name: item.name, phase: 'turning', cg: item.turningCg });
      }
    }
    // 終局 CG：完成心結任務、或與該 NPC 結為夫妻、或好感達 95
    const marriedToThis = run.marriage?.stage === 'married' && run.marriage?.spouseId === item.npcId;
    if ((st.questCompleted || marriedToThis || aff >= 95) && item.endingCg) {
      if (unlockCgInMeta(meta, item.endingCg)) {
        newlyUnlocked.push({ npcId: item.npcId, name: item.name, phase: 'ending', cg: item.endingCg });
      }
    }
  }
  // 同步已完成的角色邀約專屬 CG（含戀人終章、摯友終章與金色轉折）
  const completedInvIds = new Set(asArray(run.completedNpcInviteIds));
  if (completedInvIds.size > 0 && Array.isArray(gameData?.npcInvites)) {
    for (const inv of gameData.npcInvites) {
      if (!inv || !completedInvIds.has(inv.id) || typeof inv.sceneBg !== 'string') continue;
      const key = extractCgKey(inv.sceneBg);
      if (/^(evt_|cg_)/i.test(key) && unlockCgInMeta(meta, inv.sceneBg)) {
        const npc = asArray(gameData?.npcs).find((n) => n && n.id === inv.npcId);
        newlyUnlocked.push({
          npcId: inv.npcId,
          name: npc?.name || inv.npcId,
          phase: inv.branch || 'invite',
          cg: inv.sceneBg,
        });
      }
    }
  }
  return newlyUnlocked;
}

/* ------------------------------------------------------------------ */
/* 18 種主支線多結局判定 + 輪迴記憶點結算 + 編年史典藏館寫入               */
/* ------------------------------------------------------------------ */

/* 世俗分（ω）門檻標定
 * 依 tests/balance_telemetry.mjs 100 局無頭遙測實測，各路線終局 ω 落在
 * 松風隱居 5.6 萬 ～ 投資大亨 52.8 萬，且 ω 全專案只增不減（純累積分數、無消耗途徑）。
 * 舊門檻 500 / 800 遠低於此量級，導致：
 *   #2 方舟領航員、#10 松風歸隱、#12 天涯行者 恆不可達，
 *   #11 世俗巔峰陷阱 退化成「什麼都沒達成」的預設結局（吃掉 34~45%）。
 * 同理，強制上班收入使終局淨資產最低仍有 3.9 億（松風隱居路線實測），
 * 故 #10 的「簡樸資產」門檻一併上調。 */
const WORLDLY_ASCETIC_MAX = 80000;
const NETWORTH_ASCETIC_MAX = 500000000;
const WORLDLY_TRAP_MIN = 100000;

export function resolveEndingCatalogEntry(endingId, gameData = null) {
  const catalog = asArray(getLegacyData(gameData).endingsCatalog);
  return catalog.find((e) => e && e.id === endingId) || null;
}

export function selectEndingIdBatchD(run, meta, gameData = null, { allGoldenDone = false, matchedGmSkill = null } = {}) {
  const age = toNum(run?.age, 6);
  const alive = run?.alive !== false;
  const netWorth = computeNetWorth(run, gameData);
  const worldly = toNum(run?.worldlyScore, 0);
  const mood = toNum(run?.mood, 60);
  const worldProjectsCount = asArray(run?.wealth?.worldProjectIds).length;
  const charityCount = toNum(run?.charityCount, 0);

  // 1. 提前離世（白衣病房：積勞成疾）
  const maxLifespanAge = getEffectiveMaxAge(run, gameData);
  if (!alive && age < maxLifespanAge) {
    return 'ending_overwork_hospital';
  }
  // 2. 真結局：方舟領航員（完成全部金色 NPC 心結，且未追逐世俗分）
  if (allGoldenDone && worldly < WORLDLY_ASCETIC_MAX) {
    return 'ending_true_ark_navigator';
  }
  // 3. 文明守望者：完成全部 3 項世界線干預專案
  if (worldProjectsCount >= 3) {
    return 'ending_earth_saved';
  }
  // 4. 五大技能 Lv.100 宗師結局
  if (matchedGmSkill) {
    return `ending_gm_${matchedGmSkill}`;
  }
  // 5. 商業帝皇：個人創業完成 IPO 且總資產破百億
  if (run?.company?.ipoCompleted && netWorth >= 10000000000) {
    return 'ending_worldly_emperor';
  }
  // 6. 萬家燈火：父母和解或三代同堂家族圓滿
  const parentsOk = Boolean(
    !run?.parents?.disabled &&
    run?.parents?.reconciled &&
    !run?.parents?.diedByNeglect &&
    (run.parents.harmonyLegacy || run.parents.peacefulMom || run.parents.fatherAlive || run.parents.motherAlive)
  );
  if (parentsOk) {
    return 'ending_family_harmony';
  }
  // 7. 大愛慈善家（需 5 次實質慈善行動；順位低於具體成就型結局，避免蓋掉創業／家庭線）
  if (charityCount >= 5) {
    return 'ending_philanthropist_dawn';
  }
  // 8. 驟雨長街：千金散盡（現金與總資產極低）
  if (netWorth < 1000) {
    return 'ending_bankrupt_rain';
  }
  // 9. 算牌先知：第 3 周目以上裝備超時代遺物且世界線偏移 ≥ 6
  if (toNum(meta?.runCount, 1) >= 3 && asArray(meta?.equippedEraRelics).length >= 1 && toNum(run?.worldlineDrift, 0) >= 6) {
    return 'ending_time_loop_cards';
  }
  // 10. 松風歸隱：低世俗慾望、高心態、簡樸資產
  if (worldly < WORLDLY_ASCETIC_MAX && mood >= 75 && netWorth < NETWORTH_ASCETIC_MAX) {
    return 'ending_hermit_mountain';
  }
  // 11. 世俗巔峰陷阱：世俗分 ≥ 陷阱門檻且未觸發更高順位結局
  if (worldly >= WORLDLY_TRAP_MIN) {
    return 'ending_worldly_trap';
  }
  // 12. 天涯行者：未婚無固定戀人、世俗分未達陷阱門檻、心態 ≥ 60 且結識 ≥ 18 位旅伴
  const npcStates = Object.values(run?.npcState || {});
  const metCount = npcStates.filter((st) => st && st.met).length;
  const hasAnyLover =
    npcStates.some((st) => st && st.relationship === 'lover') ||
    asArray(run?.marriage?.secretPartners).length > 0;
  const isUnmarried = !run?.marriage || run.marriage.stage === 'single';
  if (isUnmarried && !hasAnyLover && mood >= 60 && metCount >= 18) {
    return 'ending_lone_traveler';
  }
  // 13. 夕陽長椅：平凡而安穩的一生
  return 'ending_ordinary';
}

export function settleRunLegacyAndKarma(run, meta, gameData = null, endingObj = null, opts = {}) {
  if (!isObj(run) || !isObj(meta)) {
    return { karmaEarned: 0, breakdown: [], newlyUnlockedCgs: [], completedChallengesNow: [] };
  }
  recordChronicleSnapshot(run, gameData);
  const legacyData = getLegacyData(gameData);
  const rules = legacyData.karmaRules || {};
  const endingId = endingObj?.endingId || run.endingId || 'ending_ordinary';
  const catEntry = resolveEndingCatalogEntry(endingId, gameData);
  const cgPath = endingObj?.cg || catEntry?.cg || './assets/game/cg/endings/cg_end_quiet_sunset_bench.png';

  const newlyUnlockedCgs = [];
  if (unlockCgInMeta(meta, cgPath)) {
    newlyUnlockedCgs.push(extractCgKey(cgPath));
  }
  const goldenUnlocks = syncGoldenNpcCgUnlocks(run, meta, gameData);
  for (const g of goldenUnlocks) {
    newlyUnlockedCgs.push(extractCgKey(g.cg));
  }

  // 若先前已經算過本局輪迴點，避免重複疊加
  if (run._legacyKarmaSettled) {
    // B-08：若在常規終局結算後升級觸發零號世界線，補發首通獎勵並覆寫本世典藏館
    if (opts && opts.upgradeZeroWorldline) {
      const extraBreakdown = asArray(run._legacyKarmaBreakdown).slice();
      let extraPts = 0;
      if (!run._zeroWorldlineBonusPaid) {
        extraPts = toNum(rules.newEndingBonus, 80);
        meta.karmaPoints = Math.max(0, Math.floor(toNum(meta.karmaPoints, 0) + extraPts));
        extraBreakdown.push({
          label: `終極覺醒升級「${endingObj?.endingTitle || catEntry?.title || endingId}」`,
          points: extraPts,
        });
        run._legacyKarmaEarned = toNum(run._legacyKarmaEarned, 0) + extraPts;
        run._legacyKarmaBreakdown = extraBreakdown;
        run._zeroWorldlineBonusPaid = true;
      }
      if (!Array.isArray(meta.chronicleHall)) meta.chronicleHall = [];
      const existingIdx = meta.chronicleHall.findIndex((e) => e && e.runCount === toNum(meta.runCount, 1));
      if (existingIdx >= 0) {
        meta.chronicleHall[existingIdx] = {
          ...meta.chronicleHall[existingIdx],
          endingId,
          endingTitle: endingObj?.endingTitle || catEntry?.title || '零號世界線',
          endingCg: cgPath,
          karmaEarned: toNum(run._legacyKarmaEarned, 0),
          recordedAt: new Date().toISOString(),
        };
      }
    }
    return {
      karmaEarned: toNum(run._legacyKarmaEarned, 0),
      breakdown: asArray(run._legacyKarmaBreakdown),
      newlyUnlockedCgs,
      completedChallengesNow: [],
      cg: cgPath,
    };
  }

  const breakdown = [];
  let baseKarma = 0;

  const yearsSurvived = Math.max(0, Math.round(toNum(run.age, 6) - 6));
  const survivalPts = yearsSurvived * toNum(rules.perYearSurvived, 2);
  if (survivalPts > 0) {
    baseKarma += survivalPts;
    breakdown.push({ label: `存活 ${yearsSurvived} 年歲月沉澱`, points: survivalPts });
  }

  const wasNewEnding = !asArray(meta.achievedEndings).includes(endingId);
  if (wasNewEnding) {
    const newEndPts = toNum(rules.newEndingBonus, 80);
    baseKarma += newEndPts;
    breakdown.push({ label: `首次解鎖結局「${endingObj?.endingTitle || catEntry?.title || endingId}」`, points: newEndPts });
  }

  const goldenDoneCount = Object.values(run.npcState || {}).filter((st) => st && st.questCompleted).length;
  if (goldenDoneCount > 0) {
    const gPts = goldenDoneCount * toNum(rules.goldenQuestBonus, 35);
    baseKarma += gPts;
    breakdown.push({ label: `完成 ${goldenDoneCount} 位金色 NPC 心結`, points: gPts });
  }

  const prodigyCount = asArray(run.children).filter((c) => c && c.isProdigy).length;
  if (prodigyCount > 0) {
    const pPts = prodigyCount * toNum(rules.prodigyChildBonus, 40);
    baseKarma += pPts;
    breakdown.push({ label: `培育 ${prodigyCount} 位神童子女成才`, points: pPts });
  }

  if (run.company?.ipoCompleted) {
    const ipoPts = toNum(rules.ipoSuccessBonus, 45);
    baseKarma += ipoPts;
    breakdown.push({ label: `個人企業「${run.company.name}」成功 IPO`, points: ipoPts });
  }

  const completedBlueprints = asArray(run.legacyBlueprints?.completed);
  if (completedBlueprints.length > 0) {
    const bpPts = completedBlueprints.length * toNum(rules.legacyBlueprintBonus, 65);
    baseKarma += bpPts;
    breakdown.push({
      label: `完成 ${completedBlueprints.length} 座晚年傳世藍圖（${completedBlueprints.map((b) => b.shortName || b.name).join('、')}）`,
      points: bpPts,
    });
  }

  // 檢核本局挑戰契約通關（需活至 80 歲，商海爭霸則額外檢核 45 歲前 IPO）
  const activeChallenges = asArray(run.originConfig?.challengeIds);
  const completedChallengesNow = [];
  let karmaMult = 1;

  const originDef = asArray(legacyData.origins).find((o) => o && o.id === run.originConfig?.originId);
  if (originDef?.effects?.karmaMult) {
    karmaMult *= toNum(originDef.effects.karmaMult, 1);
  }
  // Batch E：覺醒特質輪迴記憶點加成（留白觀測者 +12%、破框行者 +15%）
  const awakened = asArray(run.awakenedTraits);
  let traitKarmaBonus = 0;
  if (awakened.includes('awaken_blank_observer') || awakened.includes('trait_blank_observer')) traitKarmaBonus += 0.12;
  if (awakened.includes('awaken_frame_bound') || awakened.includes('trait_frame_bound')) traitKarmaBonus += 0.15;
  if (traitKarmaBonus > 0) {
    karmaMult *= 1 + traitKarmaBonus;
    breakdown.push({ label: `覺醒特質輪迴共鳴（+${Math.round(traitKarmaBonus * 100)}%）`, points: 0 });
  }
  // 需求六：高周目頂住 ARK-OS 動態干擾過關獎勵 +15% 輪迴記憶點
  if (toNum(run.arkInterferenceSurvivedCount) > 0) {
    karmaMult *= 1.15;
    breakdown.push({
      label: `突破 ARK-OS 動態反制（${toNum(run.arkInterferenceSurvivedCount)} 次｜輪迴點 +15%）`,
      points: 0,
    });
  }
  // 需求三：漫遊敘事模式輪迴記憶點減半（×0.5），CG 與結局照常解鎖
  const isNarrative = Boolean(run.narrativeMode || run.originConfig?.narrativeMode);
  if (isNarrative) {
    karmaMult *= 0.5;
    breakdown.push({ label: '漫遊敘事模式（輪迴點 ×0.5）', points: 0 });
  }

  if (run.alive && toNum(run.age) >= 80 && activeChallenges.length > 0) {
    if (!Array.isArray(meta.completedChallenges)) meta.completedChallenges = [];
    for (const cid of activeChallenges) {
      const cDef = asArray(legacyData.challenges).find((c) => c && c.id === cid);
      if (!cDef) continue;
      if (cid === 'chal_founder_rush') {
        if (!(run.company?.ipoCompleted && toNum(run.company.ipoAge, 99) <= 45)) continue;
      }
      karmaMult *= toNum(cDef.karmaMult, 1);
      if (!meta.completedChallenges.includes(cid)) {
        meta.completedChallenges.push(cid);
        completedChallengesNow.push(cid);
        const clearPts = toNum(rules.challengeClearBonus, 90);
        baseKarma += clearPts;
        breakdown.push({ label: `首通挑戰「${cDef.name}」`, points: clearPts });
      }
      if (toNum(cDef.modifiers?.clearBonusFoil, 0) > 0) {
        meta.oracleFoilTickets = Math.min(8, toNum(meta.oracleFoilTickets, 0) + toNum(cDef.modifiers.clearBonusFoil, 0));
      }
    }
  }

  const totalKarma = Math.max(10, Math.round(baseKarma * karmaMult));
  if (Math.abs(karmaMult - 1) > 0.001) {
    breakdown.push({ label: `出身／契約／模式輪迴倍率（×${karmaMult.toFixed(2)}）`, points: totalKarma - baseKarma });
  }

  meta.karmaPoints = Math.max(0, Math.floor(toNum(meta.karmaPoints, 0) + totalKarma));
  run._legacyKarmaSettled = true;
  run._legacyKarmaEarned = totalKarma;
  run._legacyKarmaBreakdown = breakdown;

  // 寫入跨周目編年史典藏館（最多保留最近 8 世）
  if (!Array.isArray(meta.chronicleHall)) meta.chronicleHall = [];
  const spouseNpc = run.marriage?.spouseId
    ? asArray(gameData?.npcs).find((n) => n.id === run.marriage.spouseId)
    : null;
  const hallEntry = {
    runCount: toNum(meta.runCount, 1),
    age: Math.round(toNum(run.age, 80)),
    endingId,
    endingTitle: endingObj?.endingTitle || catEntry?.title || '人生終局',
    endingCg: cgPath,
    peakMoney: toNum(run.chronicle?.peakMoney, toNum(run.money)),
    netWorth: computeNetWorth(run, gameData),
    worldlyScore: Math.round(toNum(run.worldlyScore, 0)),
    spouseName: spouseNpc?.name || null,
    childrenCount: asArray(run.children).length,
    companyName: run.company?.name || null,
    companyIpo: Boolean(run.company?.ipoCompleted),
    originId: run.originConfig?.originId || 'origin_classic',
    challenges: activeChallenges.slice(),
    karmaEarned: totalKarma,
    snapshots: asArray(run.chronicle?.snapshots).slice(-35),
    highlights: asArray(run.chronicle?.highlights).slice(-12),
    recordedAt: new Date().toISOString(),
  };
  meta.chronicleHall = [hallEntry, ...meta.chronicleHall.filter((e) => e && e.runCount !== hallEntry.runCount)].slice(0, 8);

  return {
    karmaEarned: totalKarma,
    breakdown,
    newlyUnlockedCgs,
    completedChallengesNow,
    cg: cgPath,
    hallEntry,
  };
}

/* ------------------------------------------------------------------ */
/* 34 張結局 CG 圖鑑與 18 結局進度彙整                                   */
/* ------------------------------------------------------------------ */

const STORY_CG_LABELS = {
  'evt_prologue_01.jpg': { title: '序章 1/5 · 病床上的最後一頁', hint: '開啟新周目序章第 1 幕自動解鎖。' },
  'evt_prologue_02.jpg': { title: '序章 2/5 · 鏡子裡的孩子', hint: '開啟新周目序章第 2 幕自動解鎖。' },
  'evt_prologue_03.jpg': { title: '序章 3/5 · 牆上的舊日曆', hint: '開啟新周目序章第 3 幕自動解鎖。' },
  'evt_prologue_04.jpg': { title: '序章 4/5 · 立下今生誓願', hint: '開啟新周目序章第 4 幕自動解鎖。' },
  'evt_prologue_05.jpg': { title: '序章 5/5 · 消散的前世碎片', hint: '開啟新周目序章第 5 幕自動解鎖。' },
  'evt_parents_dinner.jpg': { title: '雙親時光 · 燈火晚餐', hint: '於 6–21 歲開啟「雙親羈絆」面板解鎖。' },
  'evt_parents_proud.jpg': { title: '雙親時光 · 欣慰目光', hint: '於 22–49 歲開啟「雙親羈絆」面板解鎖。' },
  'evt_parents_autumn.jpg': { title: '雙親時光 · 歲月靜好', hint: '於 50 歲後開啟「雙親羈絆」面板解鎖。' },
  'evt_rescue_linche.jpg': { title: '逆命救援 · 急診室外的林澈', hint: '在 26 歲命運死劫時成功救下林澈解鎖。' },
  'evt_rescue_rachel.jpg': { title: '逆命救援 · 雨夜手術後的詠詩', hint: '在 32 歲命運死劫時成功救下黃詠詩解鎖。' },
  'evt_rescue_su_yingxue.jpg': { title: '逆命救援 · 晨霧露台的蘇映雪', hint: '在 38 歲命運死劫時成功救下蘇映雪解鎖。' },
  'evt_rescue_ethan.jpg': { title: '逆命救援 · 休養小院的陳醫生', hint: '在 47 歲命運死劫時成功救下陳醫生解鎖。' },
  'cg_proposal_night.png': { title: '人生大事 · 星夜求婚', hint: '向深愛戀人於星夜求婚成功解鎖。' },
  'cg_proposal_sunset.png': { title: '人生大事 · 夕陽求婚', hint: '向深愛戀人於夕陽下求婚成功解鎖。' },
  'cg_wedding_warm.png': { title: '人生大事 · 溫馨婚禮', hint: '舉行甜蜜婚禮儀式解鎖。' },
  'cg_wedding_grand.png': { title: '人生大事 · 盛大婚典', hint: '於高階會場舉行盛大婚典解鎖。' },
  'cg_wedding_estate.jpg': { title: '人生大事 · 古堡莊園婚禮', hint: '舉辦「私人古堡莊園世紀婚禮」解鎖。' },
  'cg_wedding_island.jpg': { title: '人生大事 · 海島日落婚禮', hint: '舉辦「私人海島包機夢幻婚禮」解鎖。' },
  'cg_blueprint_academy.jpg': { title: '傳世藍圖 · 百年家族書院', hint: '於 50 歲後建成「百年思想全集與前沿研究院」解鎖。' },
  'cg_blueprint_greentech_park.jpg': { title: '傳世藍圖 · 零碳未來園區', hint: '於 50 歲後建成「跨世代產業聯盟憲章」解鎖。' },
  'cg_blueprint_med_foundation.jpg': { title: '傳世藍圖 · 全球醫研基金會', hint: '於 50 歲後建成「百年永續慈善母基金」解鎖。' },
  'cg_blueprint_museum.jpg': { title: '傳世藍圖 · 跨世紀藝術館', hint: '於 50 歲後建成「全球人文共榮常設峰會／傳世美術館」解鎖。' },
  'cg_era_dotcom_boom.jpg': { title: '時代浪潮 · 科網股狂潮', hint: '親歷「網際網路與科技浪潮」時代事件解鎖。' },
  'cg_era_2008_crisis.jpg': { title: '時代浪潮 · 維港金融風暴夜', hint: '親歷「全球樓市與次貸風暴」時代事件解鎖。' },
  'cg_era_ai_dawn.jpg': { title: '時代浪潮 · AI 紀元覺醒', hint: '親歷「AI 算力狂潮與泡沫」時代事件解鎖。' },
  'cg_era_family_office_summit.jpg': { title: '時代浪潮 · 家族辦公室峰會', hint: '觸發「家族辦公室憲章與合夥席位啟幕」解鎖。' },
  'cg_expedition_astrolabe.jpg': { title: '探險奇觀 · 古道青銅星盤', hint: '完成「絲路樓蘭古道」探險尋獲遺物解鎖。' },
  'cg_expedition_persian_scepter.jpg': { title: '探險奇觀 · 絲路波斯權杖', hint: '完成「波斯失落王陵」探險尋獲遺物解鎖。' },
  'cg_expedition_polar_compass.jpg': { title: '探險奇觀 · 極地古羅盤', hint: '完成「崑崙冰川秘境」探險尋獲遺物解鎖。' },
  'cg_expedition_golden_library.jpg': { title: '探險奇觀 · 失落黃金書庫', hint: '完成「尼羅河隱秘金字塔」探險尋獲遺物解鎖。' },
  'cg_child_birth.png': { title: '家庭時光 · 新生兒誕生', hint: '迎來第一位孩子誕生解鎖。' },
  'cg_child_daily.png': { title: '家庭時光 · 親子日常', hint: '陪伴孩子成長觸發親子事件解鎖。' },
  'cg_child_graduate.png': { title: '家庭時光 · 子女畢業禮', hint: '見證子女完成學業里程碑解鎖。' },
  'cg_family_generations.png': { title: '家庭時光 · 三代同堂', hint: '步入三代同堂幸福生活解鎖。' },
  'evt_life_backpack_travel.png': { title: '生活記憶 · 背包遠行', hint: '觸發旅行相關生活事件解鎖。' },
  'evt_life_book_publishing.png': { title: '生活記憶 · 新書出版', hint: '達成出版／寫作里程碑事件解鎖。' },
  'evt_life_butler_service.png': { title: '生活記憶 · 豪邸管家入駐', hint: '於家族辦公室聘請頂尖管家團隊解鎖。' },
  'evt_life_celebrity_gala.png': { title: '生活記憶 · 名流慈善晚宴', hint: '受邀參與上流名流晚宴事件解鎖。' },
  'evt_life_confession_sunset.png': { title: '生活記憶 · 黃昏告白', hint: '於青春或浪漫節點告白成功解鎖。' },
  'evt_life_exam_cramming.png': { title: '生活記憶 · 考前挑燈夜戰', hint: '參與學生時期升學考試事件解鎖。' },
  'evt_life_family_office_deal.png': { title: '生活記憶 · 家族辦公室簽約', hint: '達成高資產資本運作事件解鎖。' },
  'evt_life_first_day_school.png': { title: '生活記憶 · 開學第一天', hint: '踏入校園生涯觸發開學事件解鎖。' },
  'evt_life_first_salary.png': { title: '生活記憶 · 第一份薪水', hint: '踏入職場領取首份酬勞事件解鎖。' },
  'evt_life_golden_ending_starlight.png': { title: '生活記憶 · 星光羈絆時刻', hint: '與核心人物迎來星光重逢解鎖。' },
  'evt_life_graduation_toss.png': { title: '生活記憶 · 畢業拋帽瞬間', hint: '完成學業畢業典禮事件解鎖。' },
  'evt_life_hospital_vigil.png': { title: '生活記憶 · 病房守夜', hint: '經歷重大健康／危機事件解鎖。' },
  'evt_life_ipo_bell.png': { title: '生活記憶 · 敲響上市鐘聲', hint: '個人創業成功掛牌 IPO 解鎖。' },
  'evt_life_new_home_keys.png': { title: '生活記憶 · 接過新居鑰匙', hint: '購入更高階居所或喬遷事件解鎖。' },
  'evt_life_overtime_night.png': { title: '生活記憶 · 深夜辦公室燈火', hint: '經歷高壓加班或職場突發事件解鎖。' },
  'evt_life_private_clinic.png': { title: '生活記憶 · 私人醫療照護', hint: '使用高階醫療或私人診所照護解鎖。' },
  'evt_life_rebirth_memory_room.png': { title: '生活記憶 · 記憶室回響', hint: '深入探索觀測者記憶室線索解鎖。' },
  'evt_life_sports_victory.png': { title: '生活記憶 · 賽場奪冠時刻', hint: '於體能／競技事件中奪冠解鎖。' },
  'evt_life_startup_garage.png': { title: '生活記憶 · 車庫創業起點', hint: '成立個人創業公司解鎖。' },
  'evt_life_wedding_bells.png': { title: '生活記憶 · 鐘聲與誓言', hint: '經歷婚戀紀念慶典事件解鎖。' },
  'evt_expedition_peril.png': { title: '探險記憶 · 絕境逢生', hint: '展開長週期探險並遭遇險境事件解鎖。' },
  'evt_expedition_discovery.png': { title: '探險記憶 · 失落遺物現世', hint: '於海外探險發掘傳世遺物解鎖。' },
  'evt_world_ai_singularity.png': { title: '時代浪潮 · AI 奇點降臨', hint: '親歷 AI 時代歷史大事件解鎖。' },
  'evt_world_art_renaissance.png': { title: '時代浪潮 · 文藝復甦年代', hint: '親歷文化藝術浪潮事件解鎖。' },
  'evt_world_climate_typhoon.png': { title: '時代浪潮 · 極端氣候風暴', hint: '親歷全球氣候危機事件解鎖。' },
  'evt_world_earthquake_rescue.png': { title: '時代浪潮 · 大地震馳援', hint: '親歷震災救援歷史事件解鎖。' },
  'evt_world_energy_fusion.png': { title: '時代浪潮 · 核融合突破', hint: '親歷清潔能源革命時代事件解鎖。' },
  'evt_world_financial_crash.png': { title: '時代浪潮 · 金融海嘯衝擊', hint: '親歷全球金融危機時代事件解鎖。' },
  'evt_world_longevity_era.png': { title: '時代浪潮 · 長壽醫療新紀元', hint: '親歷生命科學延壽突破事件解鎖。' },
  'evt_world_market_bailout.png': { title: '時代浪潮 · 世紀救市風雲', hint: '於金融劇變年代經歷救市波瀾解鎖。' },
  'evt_world_mars_launch.png': { title: '時代浪潮 · 火星遠征啟航', hint: '親歷深空探索時代事件解鎖。' },
  'evt_world_mother_ai_glitch.png': { title: '時代浪潮 · 母體程式異變', hint: '觸發深層世界線異常干預事件解鎖。' },
  'evt_world_ocean_cleanup.png': { title: '時代浪潮 · 海洋淨化行動', hint: '親歷生態環境復育大事件解鎖。' },
  'evt_world_panacea_breakthrough.png': { title: '時代浪潮 · 萬能新藥問世', hint: '親歷醫學奇蹟突破時代事件解鎖。' },
  'evt_world_pandemic_lockdown.png': { title: '時代浪潮 · 全球封控歲月', hint: '親歷大流行病時代事件解鎖。' },
  'evt_world_peace_treaty.png': { title: '時代浪潮 · 跨國和平協議', hint: '親歷國際和解歷史轉折解鎖。' },
  'evt_world_war_outbreak.png': { title: '時代浪潮 · 動盪衝突年代', hint: '親歷地緣局勢動盪事件解鎖。' },
  'evt_world_worldline_rewrite.png': { title: '時代浪潮 · 重寫世界線', hint: '完成世界線重大干預事件解鎖。' },
  'evt_wedding_vienna.jpg': { title: '婚禮紀念 · Vienna', hint: '與 Vienna 攜手舉行婚禮解鎖。' },
  'evt_wedding_j.jpg': { title: '婚禮紀念 · J (Jayden)', hint: '與 J (Jayden) 攜手舉行婚禮解鎖。' },
  'evt_wedding_joyce.jpg': { title: '婚禮紀念 · Joyce', hint: '與 Joyce 攜手舉行婚禮解鎖。' },
  'evt_wedding_klay.jpg': { title: '婚禮紀念 · Klay', hint: '與 Klay 攜手舉行婚禮解鎖。' },
  'evt_wedding_npc_chloe_trajectories.jpg': { title: '婚禮紀念 · Chloe（軌跡）', hint: '與 Chloe（軌跡） 攜手舉行婚禮解鎖。' },
  'evt_wedding_ethan.jpg': { title: '婚禮紀念 · 陳醫生 / Ethan Chan', hint: '與 陳醫生 / Ethan Chan 攜手舉行婚禮解鎖。' },
  'evt_wedding_rachel.jpg': { title: '婚禮紀念 · 黃詠詩 / Rachel Wong', hint: '與 黃詠詩 / Rachel Wong 攜手舉行婚禮解鎖。' },
  'evt_wedding_nora.jpg': { title: '婚禮紀念 · Nora', hint: '與 Nora 攜手舉行婚禮解鎖。' },
  'evt_wedding_dave.jpg': { title: '婚禮紀念 · Dave', hint: '與 Dave 攜手舉行婚禮解鎖。' },
  'evt_wedding_npc_chloe_liubai.jpg': { title: '婚禮紀念 · 阿滿 / Chloe（留白）', hint: '與 阿滿 / Chloe（留白） 攜手舉行婚禮解鎖。' },
  'evt_wedding_npc_mandy.jpg': { title: '婚禮紀念 · 方芷晴 / Mandy', hint: '與 方芷晴 / Mandy 攜手舉行婚禮解鎖。' },
  'evt_wedding_npc_vicky.jpg': { title: '婚禮紀念 · Vicky', hint: '與 Vicky 攜手舉行婚禮解鎖。' },
  'evt_wedding_karen.jpg': { title: '婚禮紀念 · 許嘉琳 / Karen', hint: '與 許嘉琳 / Karen 攜手舉行婚禮解鎖。' },
  'evt_wedding_terry.jpg': { title: '婚禮紀念 · 方卓霖 / Terry', hint: '與 方卓霖 / Terry 攜手舉行婚禮解鎖。' },
  'evt_wedding_orig_tang_zihao.jpg': { title: '婚禮紀念 · 唐子豪', hint: '與 唐子豪 攜手舉行婚禮解鎖。' },
  'evt_wedding_orig_lin_yuchen.jpg': { title: '婚禮紀念 · 林語晨', hint: '與 林語晨 攜手舉行婚禮解鎖。' },
  'evt_wedding_orig_zhou_bocheng.jpg': { title: '婚禮紀念 · 周柏丞', hint: '與 周柏丞 攜手舉行婚禮解鎖。' },
  'evt_wedding_orig_xu_nianqi.jpg': { title: '婚禮紀念 · 許念琪', hint: '與 許念琪 攜手舉行婚禮解鎖。' },
  'evt_wedding_orig_he_peixuan.jpg': { title: '婚禮紀念 · 何沛軒', hint: '與 何沛軒 攜手舉行婚禮解鎖。' },
  'evt_wedding_orig_chen_kexin.jpg': { title: '婚禮紀念 · 陳可欣（Kiki）', hint: '與 陳可欣（Kiki） 攜手舉行婚禮解鎖。' },
  'evt_wedding_orig_zhang_shaofeng.jpg': { title: '婚禮紀念 · 張少鋒', hint: '與 張少鋒 攜手舉行婚禮解鎖。' },
  'evt_wedding_orig_ye_jiaying.jpg': { title: '婚禮紀念 · 葉家穎', hint: '與 葉家穎 攜手舉行婚禮解鎖。' },
  'evt_wedding_orig_lu_zhiyuan.jpg': { title: '婚禮紀念 · 陸致遠', hint: '與 陸致遠 攜手舉行婚禮解鎖。' },
  'evt_wedding_orig_shen_qinglan.jpg': { title: '婚禮紀念 · 沈清嵐', hint: '與 沈清嵐 攜手舉行婚禮解鎖。' },
  'evt_wedding_orig_gao_minghao.jpg': { title: '婚禮紀念 · 高銘浩（Leo）', hint: '與 高銘浩（Leo） 攜手舉行婚禮解鎖。' },
  'evt_wedding_orig_fang_ruoxi.jpg': { title: '婚禮紀念 · 方若曦', hint: '與 方若曦 攜手舉行婚禮解鎖。' },
  'evt_wedding_orig_zhong_wenbo.jpg': { title: '婚禮紀念 · 鍾文博', hint: '與 鍾文博 攜手舉行婚禮解鎖。' },
  'evt_wedding_orig_liang_yiting.jpg': { title: '婚禮紀念 · 梁苡婷', hint: '與 梁苡婷 攜手舉行婚禮解鎖。' },
  'evt_wedding_orig_han_jinyan.jpg': { title: '婚禮紀念 · 韓錦言', hint: '與 韓錦言 攜手舉行婚禮解鎖。' },
  'evt_wedding_orig_wu_shuyu.jpg': { title: '婚禮紀念 · 吳舒羽', hint: '與 吳舒羽 攜手舉行婚禮解鎖。' },
  'evt_wedding_orig_gu_chengze.jpg': { title: '婚禮紀念 · 顧承澤', hint: '與 顧承澤 攜手舉行婚禮解鎖。' },
  'evt_wedding_orig_zhuang_wanqing.jpg': { title: '婚禮紀念 · 莊婉晴（Stella）', hint: '與 莊婉晴（Stella） 攜手舉行婚禮解鎖。' },
  'evt_wedding_orig_zhao_tianyou.jpg': { title: '婚禮紀念 · 趙天佑', hint: '與 趙天佑 攜手舉行婚禮解鎖。' },
  'evt_wedding_orig_xu_manling.jpg': { title: '婚禮紀念 · 徐曼鈴', hint: '與 徐曼鈴 攜手舉行婚禮解鎖。' },
  'evt_wedding_orig_cheng_haoxuan.jpg': { title: '婚禮紀念 · 程浩軒（Marco）', hint: '與 程浩軒（Marco） 攜手舉行婚禮解鎖。' },
  'evt_wedding_orig_lu_yonglin.jpg': { title: '婚禮紀念 · 盧泳琳', hint: '與 盧泳琳 攜手舉行婚禮解鎖。' },
  'evt_wedding_orig_deng_zixian.jpg': { title: '婚禮紀念 · 鄧子賢', hint: '與 鄧子賢 攜手舉行婚禮解鎖。' },
  'evt_wedding_orig_luo_ziqi.jpg': { title: '婚禮紀念 · 羅紫琪', hint: '與 羅紫琪 攜手舉行婚禮解鎖。' },
  'evt_wedding_orig_huo_junting.jpg': { title: '婚禮紀念 · 霍峻廷', hint: '與 霍峻廷 攜手舉行婚禮解鎖。' },
  'evt_wedding_orig_bai_yunshu.jpg': { title: '婚禮紀念 · 白韻書（Claire）', hint: '與 白韻書（Claire） 攜手舉行婚禮解鎖。' },
  'evt_wedding_orig_song_jiahao.jpg': { title: '婚禮紀念 · 宋家豪（Jason）', hint: '與 宋家豪（Jason） 攜手舉行婚禮解鎖。' },
  'evt_wedding_orig_jiang_jingtong.jpg': { title: '婚禮紀念 · 江靜彤', hint: '與 江靜彤 攜手舉行婚禮解鎖。' },
  'evt_wedding_orig_wen_zhaoming.jpg': { title: '婚禮紀念 · 溫兆明', hint: '與 溫兆明 攜手舉行婚禮解鎖。' },
  'evt_wedding_orig_fu_peishan.jpg': { title: '婚禮紀念 · 傅佩珊（Serena）', hint: '與 傅佩珊（Serena） 攜手舉行婚禮解鎖。' },
  'evt_wedding_orig_guan_shugen.jpg': { title: '婚禮紀念 · 關樹根（根叔）', hint: '與 關樹根（根叔） 攜手舉行婚禮解鎖。' },
  'evt_wedding_orig_su_wanyun.jpg': { title: '婚禮紀念 · 蘇婉筠', hint: '與 蘇婉筠 攜手舉行婚禮解鎖。' },
  'evt_wedding_orig_mo_yanqing.jpg': { title: '婚禮紀念 · 莫彥清', hint: '與 莫彥清 攜手舉行婚禮解鎖。' },
  'evt_wedding_orig_ma_meifeng.jpg': { title: '婚禮紀念 · 馬美鳳（鳳姨）', hint: '與 馬美鳳（鳳姨） 攜手舉行婚禮解鎖。' },
  'evt_wedding_orig_yan_wuyan.jpg': { title: '婚禮紀念 · 嚴無言（阿無）', hint: '與 嚴無言（阿無） 攜手舉行婚禮解鎖。' },
  'evt_wedding_orig_qin_lanxin.jpg': { title: '婚禮紀念 · 秦嵐心', hint: '與 秦嵐心 攜手舉行婚禮解鎖。' },
  'evt_wedding_linche.jpg': { title: '婚禮紀念 · 林澈', hint: '與 林澈 攜手舉行婚禮解鎖。' },
  'evt_wedding_npc_suqing.jpg': { title: '婚禮紀念 · 蘇晴', hint: '與 蘇晴 攜手舉行婚禮解鎖。' },
  'evt_wedding_npc_ahao.jpg': { title: '婚禮紀念 · 阿豪', hint: '與 阿豪 攜手舉行婚禮解鎖。' },
  'evt_wedding_npc_chen.jpg': { title: '婚禮紀念 · 陳秘書', hint: '與 陳秘書 攜手舉行婚禮解鎖。' },
  'evt_wedding_apex_su_yingxue.jpg': { title: '婚禮紀念 · 蘇映雪', hint: '與 蘇映雪 攜手舉行婚禮解鎖。' },
  'evt_wedding_apex_lin_xingyao.jpg': { title: '婚禮紀念 · 林星瑤', hint: '與 林星瑤 攜手舉行婚禮解鎖。' },
  'evt_wedding_apex_lu_zhenxiao.jpg': { title: '婚禮紀念 · 陸震霄', hint: '與 陸震霄 攜手舉行婚禮解鎖。' },
  'evt_wedding_apex_gu_tingchuan.jpg': { title: '婚禮紀念 · 顧霆川', hint: '與 顧霆川 攜手舉行婚禮解鎖。' },
  'evt_wedding_apex_isabella_vale.jpg': { title: '婚禮紀念 · 伊莎貝拉・維爾', hint: '與 伊莎貝拉・維爾 攜手舉行婚禮解鎖。' },
  'evt_wedding_apex_chen_mohan.jpg': { title: '婚禮紀念 · 陳默寒', hint: '與 陳默寒 攜手舉行婚禮解鎖。' },
  'evt_wedding_apex_victoria_roth.jpg': { title: '婚禮紀念 · 維多利亞・羅斯柴爾德', hint: '與 維多利亞・羅斯柴爾德 攜手舉行婚禮解鎖。' },
  'evt_wedding_apex_princess_astrid.jpg': { title: '婚禮紀念 · 阿斯特麗德公主', hint: '與 阿斯特麗德公主 攜手舉行婚禮解鎖。' },
  'evt_wedding_apex_pres_alexander.jpg': { title: '婚禮紀念 · 亞歷山大・史特靈', hint: '與 亞歷山大・史特靈 攜手舉行婚禮解鎖。' },
  'evt_wedding_apex_elena_von.jpg': { title: '婚禮紀念 · 艾琳娜・馮', hint: '與 艾琳娜・馮 攜手舉行婚禮解鎖。' },
};

function normalizeCgSrc(p) {
  if (typeof p !== 'string' || !p) return '';
  if (p.startsWith('./') || p.startsWith('http') || p.startsWith('data:')) return p;
  return `./${p.replace(/^\/+/, '')}`;
}

export function getEndingGallerySummary(meta, gameData = null) {
  const legacyData = getLegacyData(gameData);
  const endingsCatalog = asArray(legacyData.endingsCatalog);
  const goldenGallery = asArray(legacyData.goldenNpcCgGallery);
  const achievedSet = new Set(asArray(meta?.achievedEndings));
  const unlockedCgSet = new Set(asArray(meta?.unlockedEndingCgs).map(extractCgKey));

  // 自動相容：凡已達成結局的對應 CG 一律視作已解鎖
  for (const e of endingsCatalog) {
    if (achievedSet.has(e.id) && e.cg) {
      unlockedCgSet.add(extractCgKey(e.cg));
    }
  }

  const endings = endingsCatalog.map((e) => {
    const cgKey = extractCgKey(e.cg);
    const unlocked = achievedSet.has(e.id);
    return {
      ...e,
      cgKey,
      unlocked,
    };
  });

  // 統計 14 張獨立主題結局 CG + 20 張金色 NPC 轉折／終局 CG = 34 張實體結局 CG（維持既有測試相容）
  const uniqueThemeCgs = [];
  const seenTheme = new Set();
  for (const e of endingsCatalog) {
    const key = extractCgKey(e.cg);
    if (!key || seenTheme.has(key)) continue;
    seenTheme.add(key);
    uniqueThemeCgs.push({
      id: e.id,
      cgKey: key,
      cg: e.cg,
      title: e.title,
      category: e.category,
      hint: e.hint,
      desc: e.desc,
      unlocked: unlockedCgSet.has(key),
    });
  }

  const goldenCgs = [];
  for (const g of goldenGallery) {
    const turnKey = extractCgKey(g.turningCg);
    const endKey = extractCgKey(g.endingCg);
    goldenCgs.push({
      id: `${g.npcId}_turning`,
      npcId: g.npcId,
      name: g.name,
      phase: 'turning',
      title: `${g.name}・命運轉折`,
      cgKey: turnKey,
      cg: g.turningCg,
      hint: `與 ${g.name} 建立深厚羈絆（好感 ≥ 50 或推進第 2 段劇情）解鎖。`,
      unlocked: unlockedCgSet.has(turnKey),
    });
    goldenCgs.push({
      id: `${g.npcId}_ending`,
      npcId: g.npcId,
      name: g.name,
      phase: 'ending',
      title: `${g.name}・羈絆終章`,
      cgKey: endKey,
      cg: g.endingCg,
      hint: `完成 ${g.name} 的金色心結任務或結為終生伴侶解鎖。`,
      unlocked: unlockedCgSet.has(endKey),
    });
  }

  const allCgs = [...uniqueThemeCgs, ...goldenCgs];
  const unlockedCgCount = allCgs.filter((c) => c.unlocked).length;
  const unlockedEndingsCount = endings.filter((e) => e.unlocked).length;

  // 擴充：全遊戲 219 張 events_cg（戀人終章 ×64、摯友終章 ×64、金色轉折 ×33、序章家庭救援 ×20、人生與時代事件 ×38）
  const npcMap = new Map(asArray(gameData?.npcs).map((n) => [n.id, n]));
  const inviteByCgKey = new Map();
  for (const inv of asArray(gameData?.npcInvites)) {
    if (!inv || typeof inv.sceneBg !== 'string') continue;
    const key = extractCgKey(inv.sceneBg);
    if (key && !inviteByCgKey.has(key)) inviteByCgKey.set(key, inv);
  }
  const eventByCgKey = new Map();
  for (const ev of asArray(gameData?.events)) {
    if (!ev || typeof ev.cg !== 'string') continue;
    const key = extractCgKey(ev.cg);
    if (key && !eventByCgKey.has(key)) eventByCgKey.set(key, ev);
  }

  const manifestEvents = asArray(gameData?.assetsManifest?.events_cg);
  const loverFinaleCgs = [];
  const friendFinaleCgs = [];
  const goldenArcCgs = [];
  const prologueFamilyCgs = [];
  const worldLifeCgs = [];
  const seenStoryKey = new Set();

  for (const rawPath of manifestEvents) {
    const key = extractCgKey(rawPath);
    if (!key || seenStoryKey.has(key)) continue;
    seenStoryKey.add(key);
    const src = normalizeCgSrc(rawPath);
    const unlocked = unlockedCgSet.has(key);
    const inv = inviteByCgKey.get(key);
    const npc = inv ? npcMap.get(inv.npcId) : null;
    const npcName = npc?.name || '';

    if (key.startsWith('evt_lover_finale_')) {
      loverFinaleCgs.push({
        id: `cg_${key}`,
        cgKey: key,
        cg: src,
        npcId: inv?.npcId || '',
        title: npcName ? `${npcName} · 戀人終章` : (inv?.title || key),
        desc: inv?.story || inv?.memoryTag || '',
        hint: npcName
          ? `與 ${npcName} 成為戀人並完成終章邀約「${inv?.title || '相守時刻'}」解鎖。`
          : '與對應角色發展為戀人並完成終章邀約解鎖。',
        unlocked,
      });
    } else if (key.startsWith('evt_friend_finale_')) {
      friendFinaleCgs.push({
        id: `cg_${key}`,
        cgKey: key,
        cg: src,
        npcId: inv?.npcId || '',
        title: npcName ? `${npcName} · 摯友終章` : (inv?.title || key),
        desc: inv?.story || inv?.memoryTag || '',
        hint: npcName
          ? `與 ${npcName} 維持摯友羈絆並完成終章邀約「${inv?.title || '歲月同行'}」解鎖。`
          : '與對應角色成為一生摯友並完成終章邀約解鎖。',
        unlocked,
      });
    } else if (key.startsWith('evt_arc_')) {
      goldenArcCgs.push({
        id: `cg_${key}`,
        cgKey: key,
        cg: src,
        npcId: inv?.npcId || '',
        title: npcName && inv?.title ? `${npcName} · ${inv.title}` : (inv?.title || key),
        desc: inv?.story || inv?.memoryTag || '',
        hint: npcName && inv
          ? `於 ${inv.minAge || 13}–${inv.maxAge || 65} 歲觸發 ${npcName} 的轉折邀約「${inv.title}」解鎖。`
          : '推進金色核心人物的階段轉折邀約解鎖。',
        unlocked,
      });
    } else if (
      key.startsWith('evt_prologue_') ||
      key.startsWith('evt_parents_') ||
      key.startsWith('evt_rescue_') ||
      key.startsWith('cg_')
    ) {
      const metaInfo = STORY_CG_LABELS[key] || {};
      prologueFamilyCgs.push({
        id: `cg_${key}`,
        cgKey: key,
        cg: src,
        title: metaInfo.title || key,
        desc: metaInfo.desc || metaInfo.hint || '',
        hint: metaInfo.hint || '體驗序章、雙親陪伴、婚戀家庭或核心救援劇情解鎖。',
        unlocked,
      });
    } else {
      const metaInfo = STORY_CG_LABELS[key] || {};
      const matchedEv = eventByCgKey.get(key);
      worldLifeCgs.push({
        id: `cg_${key}`,
        cgKey: key,
        cg: src,
        title: metaInfo.title || matchedEv?.title || key,
        desc: matchedEv?.description || metaInfo.hint || '',
        hint: metaInfo.hint || (matchedEv ? `觸發事件「${matchedEv.title}」解鎖。` : '於人生旅程或世界浪潮中觸發對應事件解鎖。'),
        unlocked,
      });
    }
  }

  const allMemoryCgs = [];
  const seenAll = new Set();
  for (const item of [
    ...allCgs,
    ...prologueFamilyCgs,
    ...goldenArcCgs,
    ...loverFinaleCgs,
    ...friendFinaleCgs,
    ...worldLifeCgs,
  ]) {
    if (!item || !item.cgKey || seenAll.has(item.cgKey)) continue;
    seenAll.add(item.cgKey);
    allMemoryCgs.push(item);
  }
  const unlockedAllCgCount = allMemoryCgs.filter((c) => c.unlocked).length;

  return {
    totalEndings: endings.length,
    unlockedEndingsCount,
    totalCgs: allCgs.length, // 14 + 20 = 34（維持既有契約）
    unlockedCgCount,
    totalAllCgs: allMemoryCgs.length,
    unlockedAllCgCount,
    endings,
    themeCgs: uniqueThemeCgs,
    goldenCgs,
    loverFinaleCgs,
    friendFinaleCgs,
    goldenArcCgs,
    prologueFamilyCgs,
    worldLifeCgs,
    allMemoryCgs,
    chronicleHall: asArray(meta?.chronicleHall),
  };
}

/* ------------------------------------------------------------------ */
/* NG+ 輪迴起點解鎖與挑戰契約彙整                                        */
/* ------------------------------------------------------------------ */

export function getOriginAndChallengeSummary(meta, gameData = null) {
  const legacyData = getLegacyData(gameData);
  const karmaPoints = Math.max(0, Math.floor(toNum(meta?.karmaPoints, 0)));
  const unlockedSet = new Set(['origin_classic', 'origin_humble', ...asArray(meta?.unlockedOrigins)]);
  const completedSet = new Set(asArray(meta?.completedChallenges));

  const origins = asArray(legacyData.origins).map((o) => ({
    ...o,
    unlocked: unlockedSet.has(o.id) || toNum(o.karmaCost, 0) <= 0,
    affordable: karmaPoints >= toNum(o.karmaCost, 0),
  }));
  const challenges = asArray(legacyData.challenges).map((c) => ({
    ...c,
    completed: completedSet.has(c.id),
  }));

  return {
    karmaPoints,
    runCount: toNum(meta?.runCount, 1),
    origins,
    challenges,
  };
}

export function unlockOriginWithKarma(meta, originId, gameData = null) {
  if (!isObj(meta)) return { ok: false, reason: '找不到跨周目檔案。' };
  const legacyData = getLegacyData(gameData);
  const origin = asArray(legacyData.origins).find((o) => o && o.id === originId);
  if (!origin) return { ok: false, reason: '找不到該輪迴起點。' };
  if (!Array.isArray(meta.unlockedOrigins)) meta.unlockedOrigins = ['origin_classic', 'origin_humble'];
  if (meta.unlockedOrigins.includes(originId) || toNum(origin.karmaCost, 0) <= 0) {
    return { ok: true, alreadyUnlocked: true, karmaPoints: toNum(meta.karmaPoints, 0) };
  }
  const cost = toNum(origin.karmaCost, 0);
  if (toNum(meta.karmaPoints, 0) < cost) {
    return { ok: false, reason: `輪迴記憶點不足（需要 ${cost} 點，目前 ${toNum(meta.karmaPoints, 0)} 點）。` };
  }
  meta.karmaPoints = Math.max(0, toNum(meta.karmaPoints, 0) - cost);
  meta.unlockedOrigins.push(originId);
  return { ok: true, origin, karmaPoints: meta.karmaPoints };
}

/* ------------------------------------------------------------------ */
/* 人生編年史 SVG 海報產生器（純字串，前端可內嵌預覽或轉 PNG 下載）        */
/* ------------------------------------------------------------------ */

function escapeXml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function fmtMoneyCompact(val) {
  const n = Math.round(toNum(val, 0));
  if (n >= 1e8) return `$${(n / 1e8).toFixed(2)}億`;
  if (n >= 1e4) return `$${(n / 1e4).toFixed(1)}萬`;
  return `$${n.toLocaleString()}`;
}

export function buildChronicleSvg(run, meta, gameData = null, endingSummary = null) {
  const snaps = asArray(run?.chronicle?.snapshots);
  const highlights = asArray(run?.chronicle?.highlights).slice(0, 6);
  const title = endingSummary?.endingTitle || run?.endingTitle || '人生編年史';
  const age = Math.round(toNum(run?.age, 80));
  const runNo = toNum(meta?.runCount, 1);
  const netWorth = computeNetWorth(run, gameData);
  const peakNet = Math.max(netWorth, toNum(run?.chronicle?.peakNetWorth, netWorth));
  const worldly = Math.round(toNum(run?.worldlyScore, 0));
  const spouseNpc = run?.marriage?.spouseId
    ? asArray(gameData?.npcs).find((n) => n.id === run.marriage.spouseId)
    : null;
  const companyLabel = run?.company
    ? `${run.company.name}${run.company.ipoCompleted ? ' (IPO)' : ''}`
    : '無個人企業';

  // 圖表繪製區座標 (x: 76..1124, y: 210..440)
  const chartX0 = 76;
  const chartX1 = 1124;
  const chartY0 = 210;
  const chartY1 = 435;
  const points = snaps.length >= 2
    ? snaps
    : [
        { age: 6, netWorth: 500 },
        { age: Math.max(7, age), netWorth: Math.max(500, netWorth) },
      ];
  const maxVal = Math.max(1000, ...points.map((p) => Math.max(0, toNum(p.netWorth, 0))));
  const minAge = toNum(points[0].age, 6);
  const maxAge = Math.max(minAge + 1, toNum(points[points.length - 1].age, 80));

  const coords = points.map((p) => {
    const tx = (toNum(p.age, minAge) - minAge) / (maxAge - minAge);
    // 使用 log10 曲線讓從 $500 到 $100 億的成長軌跡都清晰可讀
    const logCur = Math.log10(Math.max(100, toNum(p.netWorth, 100)));
    const logMax = Math.log10(Math.max(1000, maxVal));
    const logMin = Math.log10(100);
    const ty = Math.min(1, Math.max(0, (logCur - logMin) / Math.max(0.1, logMax - logMin)));
    const x = Number((chartX0 + tx * (chartX1 - chartX0)).toFixed(1));
    const y = Number((chartY1 - ty * (chartY1 - chartY0)).toFixed(1));
    return { x, y, age: p.age, netWorth: p.netWorth };
  });

  const polylinePts = coords.map((c) => `${c.x},${c.y}`).join(' ');
  const areaPts = `${chartX0},${chartY1} ${polylinePts} ${coords[coords.length - 1].x},${chartY1}`;

  const highlightNodes = highlights
    .map((h, i) => {
      const col = i % 3;
      const row = Math.floor(i / 3);
      const bx = 76 + col * 356;
      const by = 492 + row * 78;
      return `
        <g transform="translate(${bx}, ${by})">
          <rect width="340" height="64" rx="12" fill="rgba(30,41,59,0.88)" stroke="rgba(245,158,11,0.38)" stroke-width="1.2"/>
          <text x="16" y="27" fill="#fbbf24" font-size="14" font-weight="700">${escapeXml(`${h.age}歲 · ${h.title}`)}</text>
          <text x="16" y="48" fill="#cbd5e1" font-size="12">${escapeXml(h.detail || '人生重要里程碑')}</text>
        </g>`;
    })
    .join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 680" width="1200" height="680">
  <defs>
    <linearGradient id="bgGrad" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#0f172a"/>
      <stop offset="55%" stop-color="#1e1b4b"/>
      <stop offset="100%" stop-color="#0b1120"/>
    </linearGradient>
    <linearGradient id="areaGrad" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#f59e0b" stop-opacity="0.45"/>
      <stop offset="100%" stop-color="#f59e0b" stop-opacity="0.02"/>
    </linearGradient>
  </defs>
  <rect width="1200" height="680" rx="22" fill="url(#bgGrad)"/>
  <rect x="24" y="24" width="1152" height="632" rx="18" fill="none" stroke="rgba(245,158,11,0.35)" stroke-width="1.5"/>

  <text x="76" y="78" fill="#f59e0b" font-size="16" font-weight="700" letter-spacing="2">LIFE CHRONICLE · 第 ${runNo} 周目人生編年史</text>
  <text x="76" y="122" fill="#f8fafc" font-size="34" font-weight="800">${escapeXml(title)}</text>
  <text x="1124" y="84" text-anchor="end" fill="#94a3b8" font-size="15">終年 ${age} 歲 ｜ 世俗分 ${worldly.toLocaleString()}</text>
  <text x="1124" y="116" text-anchor="end" fill="#38bdf8" font-size="16" font-weight="700">峰值淨資產 ${escapeXml(fmtMoneyCompact(peakNet))}</text>

  <g transform="translate(76, 146)">
    <rect width="248" height="42" rx="10" fill="rgba(15,23,42,0.75)" stroke="rgba(148,163,184,0.28)"/>
    <text x="14" y="26" fill="#e2e8f0" font-size="13">終局淨資產：${escapeXml(fmtMoneyCompact(netWorth))}</text>
  </g>
  <g transform="translate(340, 146)">
    <rect width="252" height="42" rx="10" fill="rgba(15,23,42,0.75)" stroke="rgba(148,163,184,0.28)"/>
    <text x="14" y="26" fill="#e2e8f0" font-size="13">終生伴侶：${escapeXml(spouseNpc ? spouseNpc.name : '獨行未婚')}</text>
  </g>
  <g transform="translate(608, 146)">
    <rect width="240" height="42" rx="10" fill="rgba(15,23,42,0.75)" stroke="rgba(148,163,184,0.28)"/>
    <text x="14" y="26" fill="#e2e8f0" font-size="13">膝下子女：${asArray(run?.children).length} 名</text>
  </g>
  <g transform="translate(864, 146)">
    <rect width="260" height="42" rx="10" fill="rgba(15,23,42,0.75)" stroke="rgba(148,163,184,0.28)"/>
    <text x="14" y="26" fill="#e2e8f0" font-size="13">個人企業：${escapeXml(companyLabel)}</text>
  </g>

  <line x1="${chartX0}" y1="${chartY1}" x2="${chartX1}" y2="${chartY1}" stroke="rgba(148,163,184,0.35)" stroke-width="1"/>
  <line x1="${chartX0}" y1="${chartY0}" x2="${chartX1}" y2="${chartY0}" stroke="rgba(148,163,184,0.16)" stroke-dasharray="5 5"/>
  <polygon points="${areaPts}" fill="url(#areaGrad)"/>
  <polyline points="${polylinePts}" fill="none" stroke="#f59e0b" stroke-width="3.5" stroke-linejoin="round" stroke-linecap="round"/>
  ${coords.map((c) => `<circle cx="${c.x}" cy="${c.y}" r="3.5" fill="#fef3c7" stroke="#f59e0b" stroke-width="1.5"/>`).join('')}

  <text x="${chartX0}" y="${chartY0 - 8}" fill="#94a3b8" font-size="12">淨資產對數成長軌跡（最高 ${escapeXml(fmtMoneyCompact(maxVal))}）</text>
  <text x="${chartX0}" y="${chartY1 + 20}" fill="#94a3b8" font-size="12">${minAge} 歲</text>
  <text x="${chartX1}" y="${chartY1 + 20}" text-anchor="end" fill="#94a3b8" font-size="12">${maxAge} 歲</text>

  <text x="76" y="476" fill="#f8fafc" font-size="15" font-weight="700">核心人生里程碑</text>
  ${highlightNodes || '<text x="76" y="516" fill="#94a3b8" font-size="13">平穩走過歲月長河，每一格排程皆留有足跡。</text>'}
</svg>`;
}

/* ------------------------------------------------------------------ */
/* 方案 3：50+ 歲「傳世藍圖」終極代表作（每局限選 1–2 項，四色插頭連攜親友） */
/* ------------------------------------------------------------------ */

export const LEGACY_BLUEPRINT_UNLOCK_AGE = 50;
export const MAX_LEGACY_BLUEPRINTS_PER_RUN = 2;

export const LEGACY_BLUEPRINT_DEFS = [
  {
    id: 'legacy_bp_academy',
    name: '百年思想全集與前沿研究院',
    shortName: '百年研究院',
    skill: 'study',
    freeSkillLevel: 60,
    seedCost: 2000000,
    shape: [
      [1, 1, 1],
      [1, 1, 1],
      [0, 1, 0],
    ],
    color: '#3b82f6',
    ports: { N: 'study_work', E: 'art', S: 'social', W: 'invest_home' },
    maxCompanions: 3,
    energyCost: 10,
    cg: './assets/game/cg/events/cg_blueprint_academy.jpg',
    rewardWorldly: 8000,
    rewardMood: 15,
    rewardCharity: 2,
    icon: '🏛️',
    desc: '彙整畢生學養與前沿學說，邀跨領域同道共撰傳世典籍（基礎 +12%/回，四邊插頭連攜摯友每多 1 位再 +3~4%）。',
  },
  {
    id: 'legacy_bp_alliance',
    name: '跨世代產業聯盟憲章',
    shortName: '產業聯盟',
    skill: 'work',
    freeSkillLevel: 60,
    seedCost: 2000000,
    shape: [
      [1, 1, 0],
      [1, 1, 1],
      [0, 1, 1],
    ],
    color: '#d97706',
    ports: { N: 'study_work', E: 'invest_home', S: 'social', W: 'study_work' },
    maxCompanions: 3,
    energyCost: 10,
    cg: './assets/game/cg/events/cg_blueprint_greentech_park.jpg',
    rewardWorldly: 9000,
    rewardMood: 12,
    rewardCharity: 0,
    icon: '🌐',
    desc: '訂立跨國產業永續治理準則，集結老戰友與繼承人共築百年商界基石。',
  },
  {
    id: 'legacy_bp_endowment',
    name: '百年永續慈善母基金',
    shortName: '慈善母基金',
    skill: 'invest',
    freeSkillLevel: 60,
    seedCost: 2000000,
    shape: [
      [1, 1, 1],
      [1, 1, 1],
    ],
    color: '#10b981',
    ports: { N: 'invest_home', E: 'social', S: 'invest_home', W: 'study_work' },
    maxCompanions: 3,
    energyCost: 10,
    cg: './assets/game/cg/events/cg_blueprint_med_foundation.jpg',
    rewardWorldly: 8000,
    rewardMood: 16,
    rewardCharity: 10,
    icon: '💎',
    desc: '將資本複利轉化為跨越世紀的獎學金與醫療救濟母基金（完工額外計入 +10 慈善事蹟）。',
  },
  {
    id: 'legacy_bp_summit',
    name: '全球人文共榮常設峰會',
    shortName: '全球常設峰會',
    skill: 'social',
    freeSkillLevel: 60,
    seedCost: 2000000,
    shape: [
      [0, 1, 0],
      [1, 1, 1],
      [1, 1, 1],
    ],
    color: '#ec4899',
    ports: { N: 'social', E: 'art', S: 'study_work', W: 'invest_home' },
    maxCompanions: 3,
    energyCost: 10,
    cg: './assets/game/cg/events/cg_blueprint_museum.jpg',
    rewardWorldly: 8500,
    rewardMood: 18,
    rewardCharity: 4,
    icon: '🤝',
    desc: '號召一生結識的政商名流與知交好友共建跨文明對話平台，讓情誼化為時代燈塔。',
  },
  {
    id: 'legacy_bp_museum',
    name: '傳世個人美術館與巡迴大展',
    shortName: '傳世美術館',
    skill: 'art',
    freeSkillLevel: 60,
    seedCost: 2000000,
    shape: [
      [1, 1, 1],
      [1, 1, 0],
      [1, 1, 0],
    ],
    color: '#a855f7',
    ports: { N: 'art', E: 'social', S: 'art', W: 'study_work' },
    maxCompanions: 3,
    energyCost: 10,
    cg: './assets/game/cg/events/cg_blueprint_museum.jpg',
    rewardWorldly: 8500,
    rewardMood: 20,
    rewardCharity: 2,
    icon: '🖼️',
    desc: '以一生創作與收藏築起當代美學聖殿，邀摯愛與藝術同道共同揭幕永恆館藏。',
  },
];

export function ensureLegacyBlueprintsState(run) {
  if (!isObj(run)) return { active: [], completed: [] };
  if (!isObj(run.legacyBlueprints)) {
    run.legacyBlueprints = { active: [], completed: [] };
  }
  if (!Array.isArray(run.legacyBlueprints.active)) run.legacyBlueprints.active = [];
  if (!Array.isArray(run.legacyBlueprints.completed)) run.legacyBlueprints.completed = [];
  return run.legacyBlueprints;
}

export function getLegacyBlueprintDef(blueprintId) {
  return LEGACY_BLUEPRINT_DEFS.find((d) => d.id === blueprintId) || null;
}

export function getLegacyBlueprintsSummary(run, meta = null) {
  const st = ensureLegacyBlueprintsState(run);
  const age = toNum(run?.age, 6);
  const unlocked = age >= LEGACY_BLUEPRINT_UNLOCK_AGE;
  const usedSlots = st.active.length + st.completed.length;
  const remainingSlots = Math.max(0, MAX_LEGACY_BLUEPRINTS_PER_RUN - usedSlots);
  const metaDoneSet = new Set(asArray(meta?.completedLegacyBlueprints));
  const money = toNum(run?.money, 0);

  const items = LEGACY_BLUEPRINT_DEFS.map((def) => {
    const activeEntry = st.active.find((a) => a && a.id === def.id) || null;
    const completedEntry = st.completed.find((c) => c && c.id === def.id) || null;
    const skillLv = toNum(run?.skills?.[def.skill], 0);
    const waivedBySkill = skillLv >= def.freeSkillLevel;
    const effectiveCost = waivedBySkill ? 0 : def.seedCost;
    const canStart =
      unlocked &&
      !activeEntry &&
      !completedEntry &&
      remainingSlots > 0 &&
      money >= effectiveCost;
    return {
      ...def,
      status: completedEntry ? 'completed' : (activeEntry ? 'active' : 'available'),
      progress: completedEntry ? 100 : toNum(activeEntry?.progress, 0),
      turnsWorked: toNum(activeEntry?.turnsWorked, 0),
      completedAge: completedEntry?.completedAge ?? null,
      linkedNpcs: asArray(activeEntry?.linkedNpcs || completedEntry?.linkedNpcs),
      waivedBySkill,
      effectiveCost,
      canStart,
      everCompletedInMeta: metaDoneSet.has(def.id),
    };
  });

  return {
    unlocked,
    unlockAge: LEGACY_BLUEPRINT_UNLOCK_AGE,
    maxPerRun: MAX_LEGACY_BLUEPRINTS_PER_RUN,
    usedSlots,
    remainingSlots,
    activeCount: st.active.length,
    completedCount: st.completed.length,
    items,
  };
}

export function startLegacyBlueprint(run, meta, blueprintId) {
  if (!isObj(run) || !run.alive) return { ok: false, reason: '本局人生已結束。' };
  const def = getLegacyBlueprintDef(blueprintId);
  if (!def) return { ok: false, reason: '找不到指定的傳世藍圖。' };
  if (toNum(run.age, 6) < LEGACY_BLUEPRINT_UNLOCK_AGE) {
    return { ok: false, reason: `傳世藍圖將於 ${LEGACY_BLUEPRINT_UNLOCK_AGE} 歲起開放立項。` };
  }
  const st = ensureLegacyBlueprintsState(run);
  if (st.active.some((a) => a && a.id === def.id) || st.completed.some((c) => c && c.id === def.id)) {
    return { ok: false, reason: `「${def.shortName}」本局已立項或完工。` };
  }
  if (st.active.length + st.completed.length >= MAX_LEGACY_BLUEPRINTS_PER_RUN) {
    return { ok: false, reason: `每局最多立項 ${MAX_LEGACY_BLUEPRINTS_PER_RUN} 座傳世代表作，請先專注眼前志業。` };
  }
  const skillLv = toNum(run.skills?.[def.skill], 0);
  const waived = skillLv >= def.freeSkillLevel;
  const cost = waived ? 0 : def.seedCost;
  if (toNum(run.money, 0) < cost) {
    return {
      ok: false,
      reason: `籌備金不足（需要 $${cost.toLocaleString('en-US')}，或對應技能達 Lv.${def.freeSkillLevel} 免費立項）。`,
    };
  }
  if (cost > 0) run.money = Math.max(0, Math.round(toNum(run.money, 0) - cost));
  const entry = {
    id: def.id,
    startedAge: toNum(run.age, 50),
    progress: 0,
    turnsWorked: 0,
    linkedNpcs: [],
  };
  st.active.push(entry);
  if (!Array.isArray(run.logs)) run.logs = [];
  run.logs.push({
    turn: run.turn || 1,
    age: run.age || 50,
    type: 'golden',
    text: `【傳世藍圖立項】正式啟動「${def.name}」（${waived ? `憑 Lv.${skillLv} 威望免籌備金` : `投入籌備金 $${cost.toLocaleString('en-US')}`}）！請將藍圖方塊放進時間背包並以插頭連攜摯友加速完工。`,
  });
  return { ok: true, blueprint: def, entry, costPaid: cost, waived };
}

export function getLegacyBlueprintBlockDefs(run) {
  if (!isObj(run)) return [];
  const st = ensureLegacyBlueprintsState(run);
  const out = [];
  for (const active of st.active) {
    const def = getLegacyBlueprintDef(active?.id);
    if (!def) continue;
    out.push({
      id: def.id,
      blueprintId: def.id,
      name: `🏛️ ${def.shortName} (${Math.min(100, Math.round(toNum(active.progress)))}%)`,
      fullName: def.name,
      category: def.skill === 'study' ? 'academic' : def.skill === 'art' ? 'art' : def.skill === 'social' ? 'social' : 'work',
      shape: def.shape.map((r) => r.slice()),
      rotatable: true,
      color: def.color,
      ports: { ...def.ports },
      _dynamicPorts: { ...def.ports },
      maxCompanions: def.maxCompanions,
      isMandatory: false,
      isNpcBlock: false,
      isChildBlock: false,
      isCompanyBlock: false,
      isWealthGovBlock: false,
      isLegacyBlueprintBlock: true,
      cost: { energy: def.energyCost, health: 0, money: 0, mood: 0 },
      effects: {
        mood: 4,
        worldlyScore: 350,
        skills: { [def.skill]: 2 },
      },
      icon: def.icon,
      progress: toNum(active.progress),
      desc: def.desc,
    });
  }
  return out;
}

export function advanceLegacyBlueprintsTurn(run, meta, evaluation = null) {
  if (!isObj(run)) return [];
  const st = ensureLegacyBlueprintsState(run);
  if (st.active.length === 0) return [];

  const placed = asArray(run.backpack?.placedBlocks);
  const links = asArray(evaluation?.activeLinks);
  const reports = [];
  const remaining = [];

  for (const entry of st.active) {
    const def = getLegacyBlueprintDef(entry?.id);
    if (!def) continue;
    const block = placed.find(
      (b) => b && (b.isLegacyBlueprintBlock || String(b.activityId || '').startsWith('legacy_bp_')) && b.activityId === def.id
    );
    if (!block) {
      remaining.push(entry);
      continue;
    }
    const matchedLinks = links.filter((l) => l && l.actInstanceId === block.instanceId && l.npcId);
    const uniqueLinkedNpcIds = [...new Set(matchedLinks.map((l) => l.npcId))];
    let bonusPct = 0;
    for (const nid of uniqueLinkedNpcIds) {
      const aff = toNum(run.npcState?.[nid]?.affection, 0);
      bonusPct += 3 + (aff >= 75 ? 1 : 0);
      if (!entry.linkedNpcs.includes(nid)) entry.linkedNpcs.push(nid);
    }
    const gainPct = Math.min(24, 12 + bonusPct);
    entry.progress = Math.min(100, Math.round(toNum(entry.progress) + gainPct));
    entry.turnsWorked = toNum(entry.turnsWorked) + 1;

    if (entry.progress >= 100) {
      const doneRecord = {
        id: def.id,
        name: def.name,
        shortName: def.shortName,
        skill: def.skill,
        completedAge: toNum(run.age, 50),
        turnsWorked: entry.turnsWorked,
        linkedNpcs: entry.linkedNpcs.slice(),
        linkedCount: entry.linkedNpcs.length,
      };
      st.completed.push(doneRecord);
      if (isObj(meta)) {
        if (!Array.isArray(meta.completedLegacyBlueprints)) meta.completedLegacyBlueprints = [];
        if (!meta.completedLegacyBlueprints.includes(def.id)) meta.completedLegacyBlueprints.push(def.id);
        if (def.cg) unlockCgInMeta(meta, def.cg);
      }
      run.worldlyScore = Math.round(toNum(run.worldlyScore) + def.rewardWorldly);
      run.mood = Math.min(150, Math.round(toNum(run.mood) + def.rewardMood));
      if (def.rewardCharity > 0) {
        run.charityCount = toNum(run.charityCount) + def.rewardCharity;
      }
      if (!Array.isArray(run.logs)) run.logs = [];
      run.logs.push({
        turn: run.turn || 1,
        age: run.age || 50,
        type: 'golden',
        text: `【🏛️ 傳世藍圖落成】「${def.name}」正式竣工（共匯聚 ${doneRecord.linkedCount} 位摯友共鳴）！世俗分 +${def.rewardWorldly.toLocaleString('en-US')}、心態 +${def.rewardMood}${def.rewardCharity > 0 ? `、慈善 +${def.rewardCharity}` : ''}，終局將額外銘刻 +65 輪迴記憶點！`,
      });
      reports.push({ id: def.id, completed: true, gainPct, progress: 100, linkedCount: uniqueLinkedNpcIds.length });
    } else {
      remaining.push(entry);
      if (!Array.isArray(run.logs)) run.logs = [];
      run.logs.push({
        turn: run.turn || 1,
        age: run.age || 50,
        type: 'gold',
        text: `【傳世藍圖推進】「${def.shortName}」本回合推進 +${gainPct}%${uniqueLinkedNpcIds.length > 0 ? `（含 ${uniqueLinkedNpcIds.length} 位夥伴插頭連攜加速）` : ''} → 累計 ${entry.progress}%。`,
      });
      reports.push({ id: def.id, completed: false, gainPct, progress: entry.progress, linkedCount: uniqueLinkedNpcIds.length });
    }
  }

  st.active = remaining;
  return reports;
}
