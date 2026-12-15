/**
 * expedition.js — Batch G 高風險長週期「探險與考古」路線與 6 大傳世規則改寫遺物
 * 純 ES6 模組，零 DOM 依賴。
 */

import { getStatCaps, getCombinedSystemTraitBonuses } from './vitals.js';

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const asArray = (v) => (Array.isArray(v) ? v : []);
const toNum = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

const DEFAULT_EXPEDITION_STATE = () => ({
  active: null,
  completedRoutes: [],
  ownedRelics: [],
  equippedRelics: [],
  soldRelics: [],
  giftedRelics: [],
  pendingPeril: null,
  pendingDiscovery: null,
  antiquesTotalEarned: 0,
  totalExpeditionsStarted: 0,
  totalRetreats: 0,
  timeRewindLeft: 0,
  timeRewindUsed: 0,
  scepterMediationUsed: false,
  tidalEdgeSaveYear: -1,
  lastTurnSnapshot: null,
});

export function ensureExpeditionState(run, meta = null) {
  if (isObj(run)) {
    if (!isObj(run.expedition)) run.expedition = DEFAULT_EXPEDITION_STATE();
    const raw = run.expedition;
    const def = DEFAULT_EXPEDITION_STATE();
    Object.assign(raw, {
      ...def,
      ...raw,
      completedRoutes: Array.isArray(raw.completedRoutes) ? Array.from(new Set(raw.completedRoutes)) : [],
      ownedRelics: Array.isArray(raw.ownedRelics) ? Array.from(new Set(raw.ownedRelics)) : [],
      equippedRelics: Array.isArray(raw.equippedRelics) ? Array.from(new Set(raw.equippedRelics)).slice(0, 3) : [],
      soldRelics: Array.isArray(raw.soldRelics) ? Array.from(new Set(raw.soldRelics)) : [],
      giftedRelics: Array.isArray(raw.giftedRelics) ? Array.from(new Set(raw.giftedRelics)) : [],
      active: isObj(raw.active) ? raw.active : null,
      pendingPeril: isObj(raw.pendingPeril) ? raw.pendingPeril : null,
      pendingDiscovery: isObj(raw.pendingDiscovery) ? raw.pendingDiscovery : null,
      lastTurnSnapshot: isObj(raw.lastTurnSnapshot) ? raw.lastTurnSnapshot : null,
      antiquesTotalEarned: toNum(raw.antiquesTotalEarned),
      totalExpeditionsStarted: toNum(raw.totalExpeditionsStarted),
      totalRetreats: toNum(raw.totalRetreats),
      timeRewindLeft: Math.max(0, toNum(raw.timeRewindLeft)),
      timeRewindUsed: Math.max(0, toNum(raw.timeRewindUsed)),
      scepterMediationUsed: Boolean(raw.scepterMediationUsed),
      tidalEdgeSaveYear: Number.isFinite(Number(raw.tidalEdgeSaveYear)) ? Number(raw.tidalEdgeSaveYear) : -1,
    });
  }
  if (isObj(meta)) {
    if (!Array.isArray(meta.discoveredRelics)) meta.discoveredRelics = [];
  }
  return run?.expedition || null;
}

export function getExpeditionsData(gameData) {
  const raw = isObj(gameData?.expeditions) ? gameData.expeditions : {};
  return {
    config: {
      maxEquippedRelics: 3,
      minExpeditionAge: 18,
      perilCg: 'assets/game/cg/events/evt_expedition_peril.png',
      discoveryCg: 'assets/game/cg/events/evt_expedition_discovery.png',
      retreatMoodPenalty: 8,
      maxRewindCharges: 2,
      ...(isObj(raw.config) ? raw.config : {}),
    },
    teamTiers: asArray(raw.teamTiers),
    routes: asArray(raw.routes),
    relics: asArray(raw.relics),
    antiques: asArray(raw.antiques),
    perils: asArray(raw.perils),
  };
}

export function getRelicDef(relicId, gameData) {
  return getExpeditionsData(gameData).relics.find((r) => r && r.id === relicId) || null;
}

export function getRouteDef(routeId, gameData) {
  return getExpeditionsData(gameData).routes.find((r) => r && r.id === routeId) || null;
}

/* ------------------------------------------------------------------ */
/* 傳世遺物「規則改寫級」被動效果聚合                                    */
/* ------------------------------------------------------------------ */

export function getEquippedRelicEffects(run, gameData) {
  const out = {
    equippedIds: [],
    dreamStudy: false,
    dreamStudySkillPoints: 0,
    dreamStudyIntelligence: 0,
    maxLifespanAge: 80,
    agingLockHalved: false,
    turnHealthRegen: 0,
    marketAlertExtraTurns: 0,
    investReturnBonus: 0,
    tidalEdgeSavePerYear: 0,
    companionCapBonus: 0,
    npcAffectionMult: 1,
    celebrityThresholdDiscount: 0,
    energyCapBonus: 0,
    turnEnergyRegen: 0,
    ultimateCooldownReduction: 0,
    deathCrisisDiffReduction: 0,
    hasTimeRewind: false,
    enterpriseRdBonus: 0,
    marketNextTurnSignal: false,
    overworkReduction: 0,
    scepterMediationAvailable: false,
  };
  if (!isObj(run?.expedition)) return out;
  const ownedSet = new Set(asArray(run.expedition.ownedRelics));
  const eq = asArray(run.expedition.equippedRelics).filter((id) => ownedSet.has(id)).slice(0, 3);
  out.equippedIds = eq;

  const relics = getExpeditionsData(gameData).relics;
  const byId = new Map(relics.filter((r) => r && r.id).map((r) => [r.id, r]));

  for (const id of eq) {
    const def = byId.get(id);
    const fx = isObj(def?.effects) ? def.effects : {};
    if (fx.dreamStudy) {
      out.dreamStudy = true;
      out.dreamStudySkillPoints += toNum(fx.dreamStudySkillPoints) || 5;
      out.dreamStudyIntelligence += toNum(fx.dreamStudyIntelligence) || 1;
    }
    if (toNum(fx.maxLifespanAge) > out.maxLifespanAge) {
      out.maxLifespanAge = toNum(fx.maxLifespanAge);
    }
    if (fx.agingLockHalved) out.agingLockHalved = true;
    out.turnHealthRegen += toNum(fx.turnHealthRegen);
    out.marketAlertExtraTurns += toNum(fx.marketAlertExtraTurns);
    out.investReturnBonus += toNum(fx.investReturnBonus);
    out.tidalEdgeSavePerYear += toNum(fx.tidalEdgeSavePerYear);
    out.companionCapBonus += toNum(fx.companionCapBonus);
    if (toNum(fx.npcAffectionMult) > 1) {
      out.npcAffectionMult *= toNum(fx.npcAffectionMult);
    }
    out.celebrityThresholdDiscount = Math.min(0.5, out.celebrityThresholdDiscount + toNum(fx.celebrityThresholdDiscount));
    out.energyCapBonus += toNum(fx.energyCapBonus);
    out.turnEnergyRegen += toNum(fx.turnEnergyRegen);
    out.ultimateCooldownReduction += toNum(fx.ultimateCooldownReduction);
    out.deathCrisisDiffReduction += toNum(fx.deathCrisisDiffReduction);
    if (toNum(fx.timeRewindCharges) > 0) {
      out.hasTimeRewind = true;
    }
    out.enterpriseRdBonus += toNum(fx.enterpriseRdBonus);
    if (fx.marketNextTurnSignal) out.marketNextTurnSignal = true;
    out.overworkReduction = Math.min(0.5, out.overworkReduction + toNum(fx.overworkReduction));
    if (toNum(fx.scepterMediationCharges) > 0 && !run.expedition?.scepterMediationUsed) {
      out.scepterMediationAvailable = true;
    }
  }
  return out;
}

export function canUseScepterMediation(run, gameData) {
  return Boolean(getEquippedRelicEffects(run, gameData).scepterMediationAvailable);
}

export function consumeScepterMediation(run, gameData) {
  if (!canUseScepterMediation(run, gameData)) {
    return { ok: false, reason: '需裝備波斯萬國黃金權杖且本局尚未動用斡旋。' };
  }
  const exp = ensureExpeditionState(run);
  exp.scepterMediationUsed = true;
  return { ok: true };
}

export function getEffectiveMaxAge(run, gameData) {
  return getEquippedRelicEffects(run, gameData).maxLifespanAge || 80;
}

export function syncRelicExtraCaps(run, gameData) {
  if (!isObj(run)) return;
  const fx = getEquippedRelicEffects(run, gameData);
  if (!isObj(run._extraCapBonus)) run._extraCapBonus = { health: 0, energy: 0, mood: 0 };
  run._extraCapBonus.energy = toNum(fx.energyCapBonus);
}

export function tryConsumeTidalEdgeSave(run, gameData, rollTotal, difficulty) {
  if (!isObj(run)) return false;
  const fx = getEquippedRelicEffects(run, gameData);
  if (fx.tidalEdgeSavePerYear <= 0) return false;
  const exp = ensureExpeditionState(run);
  const currentYear = Math.floor(toNum(run.age));
  if (exp.tidalEdgeSaveYear === currentYear) return false;
  const gap = toNum(difficulty) - toNum(rollTotal);
  if (gap > 0 && gap <= 2) {
    exp.tidalEdgeSaveYear = currentYear;
    return true;
  }
  return false;
}

/* ------------------------------------------------------------------ */
/* 遠征風險計算、發起、背包鎖格與回合險情抉擇                           */
/* ------------------------------------------------------------------ */

export function computeRouteRiskProfile(run, route, teamTierId, gameData) {
  const data = getExpeditionsData(gameData);
  const tier = data.teamTiers.find((t) => t.id === teamTierId) || data.teamTiers[0] || { id: 'standard', costMult: 1, riskReduction: 0 };
  const ownedLux = new Set(asArray(run?.wealth?.luxuryIds));
  const hiredStaff = new Set(asArray(run?.wealth?.staffIds));

  let reduction = toNum(tier.riskReduction);
  const activeMitigations = [];
  if (reduction > 0) activeMitigations.push(`${tier.name} (-${reduction}%)`);

  for (const m of asArray(route?.mitigationLuxuries)) {
    if (ownedLux.has(m.id)) {
      reduction += toNum(m.riskReduction);
      activeMitigations.push(`${m.label} (-${m.riskReduction}%)`);
    }
  }
  for (const m of asArray(route?.mitigationStaff)) {
    if (hiredStaff.has(m.id)) {
      reduction += toNum(m.riskReduction);
      activeMitigations.push(`${m.label} (-${m.riskReduction}%)`);
    }
  }

  const sysFx = getCombinedSystemTraitBonuses(run, gameData);
  const traitRiskPts = Math.round(toNum(sysFx.expeditionRiskReduction) * 100);
  if (traitRiskPts > 0) {
    reduction += traitRiskPts;
    activeMitigations.push(`探險詞條護航 (-${traitRiskPts}%)`);
  }
  const studyLvExp = toNum(run?.skills?.study);
  const studyRiskPts = Math.round(
    asArray(gameData?.skillMastery?.perks?.study).reduce(
      (sum, p) => (p && studyLvExp >= toNum(p.level) ? sum + toNum(p.effects?.expeditionRiskReduction) : sum),
      0
    )
  );
  if (studyRiskPts > 0) {
    reduction += studyRiskPts;
    activeMitigations.push(`諾獎級前沿洞察 (-${studyRiskPts}%)`);
  }
  const costDiscount = clamp(toNum(sysFx.expeditionCostDiscount), 0, 0.55);
  if (costDiscount > 0) {
    activeMitigations.push(`探險經費節省 (-${Math.round(costDiscount * 100)}%)`);
  }

  const effectiveRisk = clamp(toNum(route?.baseRisk) - reduction, 10, 92);
  const totalCost = Math.round(toNum(route?.costMoney) * (toNum(tier.costMult) || 1) * (1 - costDiscount));
  return {
    tier,
    baseRisk: toNum(route?.baseRisk),
    reduction,
    effectiveRisk,
    totalCost,
    activeMitigations,
    traitRiskPts,
    costDiscount,
  };
}

export function canStartExpedition(run, routeId, teamTierId = 'standard', gameData = null) {
  if (!isObj(run) || !run.alive) return { ok: false, reason: '當前狀態無法發起遠征。' };
  const exp = ensureExpeditionState(run);
  if (exp.active) return { ok: false, reason: '已有進行中的探險遠征，請先完成或緊急撤退。' };
  if (exp.pendingDiscovery) return { ok: false, reason: '請先決定已出土傳世遺物的去留（拍賣或留用）。' };

  const route = getRouteDef(routeId, gameData);
  if (!route) return { ok: false, reason: '找不到指定探險路線。' };
  if (exp.completedRoutes.includes(routeId)) return { ok: false, reason: '此秘境主遺物本局已出土完畢。' };

  const unlock = isExpeditionUnlocked(run, gameData);
  if (!unlock.unlocked) {
    return {
      ok: false,
      reason: `秘境遠征將於 ${unlock.minAge} 歲解鎖（或身家達 $${(unlock.earlyUnlockMoney / 10000).toLocaleString('en-US')} 萬提前啟程）。`,
    };
  }
  const routeMinAge = toNum(route.minAge);
  if (routeMinAge > unlock.minAge && toNum(run.age) < routeMinAge) {
    return { ok: false, reason: `此高階秘境需年滿 ${routeMinAge} 歲方可啟程。` };
  }

  const prof = computeRouteRiskProfile(run, route, teamTierId, gameData);
  if (toNum(run.money) < prof.totalCost) {
    return { ok: false, reason: `啟動資金不足（需 $${prof.totalCost.toLocaleString('en-US')}）。` };
  }
  if (toNum(run.health) < toNum(route.minHealth)) {
    return { ok: false, reason: `健康需達 ${route.minHealth} 以上（目前 ${Math.round(toNum(run.health))}）。` };
  }
  if (toNum(run.energy) < toNum(route.minEnergy)) {
    return { ok: false, reason: `精力需達 ${route.minEnergy} 以上（目前 ${Math.round(toNum(run.energy))}）。` };
  }
  return { ok: true, route, profile: prof, scaled: getScaledExpeditionParams(route, run.age) };
}

export function isExpeditionUnlocked(run, gameData = null) {
  const cfg = getExpeditionsData(gameData).config || {};
  const minAge = toNum(cfg.minExpeditionAge) || 30;
  const earlyUnlockMoney = toNum(cfg.earlyUnlockMoney) || 5000000;
  const age = toNum(run?.age);
  const money = toNum(run?.money);
  const unlockedByAge = age >= minAge;
  const unlockedByWealth = money >= earlyUnlockMoney;
  return {
    unlocked: unlockedByAge || unlockedByWealth,
    unlockedByAge,
    unlockedByWealth,
    minAge,
    earlyUnlockMoney,
  };
}

/**
 * 需求一：秘境遠征回合數與鎖格數隨當前時間流速動態縮放
 * - 35 歲前（0.25–0.5 年/回合）：原設定
 * - 35–54 歲中年守成期（1 年/回合）：回合數減半（無條件進位，最低 2 回合），鎖格數 +1 補償風險
 * - 55 歲起晚年終局期（2 年/回合）：固定 2–3 回合，鎖格數 +2
 */
export function getScaledExpeditionParams(route, age = 30) {
  const baseTurns = Math.max(2, toNum(route?.totalTurns) || 4);
  const baseLocks = Math.max(4, toNum(route?.lockCells) || 6);
  const a = toNum(age);
  if (a >= 55) {
    return {
      totalTurns: baseTurns >= 7 ? 3 : 2,
      lockCells: Math.min(16, baseLocks + 2),
      scaledMode: 'late',
    };
  }
  if (a >= 35) {
    return {
      totalTurns: Math.max(2, Math.ceil(baseTurns / 2)),
      lockCells: Math.min(14, baseLocks + 1),
      scaledMode: 'midlife',
    };
  }
  return {
    totalTurns: baseTurns,
    lockCells: baseLocks,
    scaledMode: 'prime',
  };
}

export function startExpedition(run, meta, routeId, teamTierId = 'standard', gameData = null) {
  const chk = canStartExpedition(run, routeId, teamTierId, gameData);
  if (!chk.ok) return chk;
  const exp = ensureExpeditionState(run, meta);
  const { route, profile } = chk;
  const scaled = chk.scaled || getScaledExpeditionParams(route, run.age);

  run.money = Math.max(0, Math.round(toNum(run.money) - profile.totalCost));
  exp.totalExpeditionsStarted += 1;
  exp.active = {
    routeId: route.id,
    routeName: route.name,
    terrain: route.terrain,
    progress: 0,
    totalTurns: scaled.totalTurns,
    riskScore: profile.effectiveRisk,
    teamTier: profile.tier.id,
    lockCells: scaled.lockCells,
    antiquesFound: [],
    startedTurn: toNum(run.turn),
    log: [
      `第 ${run.turn} 回合啟程前往「${route.name}」（預計 ${scaled.totalTurns} 回合、有效風險 ${profile.effectiveRisk}%、背包投入 ${scaled.lockCells} 格）。`,
    ],
  };
  exp.pendingPeril = null;
  generateTurnExpeditionPeril(run, gameData);
  return { ok: true, active: exp.active, route, profile, scaled };
}

export function getActiveExpeditionLockCount(run, gameData = null) {
  const active = run?.expedition?.active;
  if (!isObj(active)) return 0;
  if (toNum(active.lockCells) > 0) return toNum(active.lockCells);
  const route = getRouteDef(active.routeId, gameData);
  return toNum(route?.lockCells) || 6;
}

export function generateTurnExpeditionPeril(run, gameData) {
  const exp = ensureExpeditionState(run);
  if (!exp?.active) return null;
  if (exp.pendingPeril && exp.pendingPeril.turn === toNum(run.turn)) return exp.pendingPeril;

  const data = getExpeditionsData(gameData);
  const route = getRouteDef(exp.active.routeId, gameData);
  const terrain = exp.active.terrain || route?.terrain || 'desert';
  const pool = data.perils.filter((p) => asArray(p.terrains).includes(terrain));
  const chosen = pool.length > 0 ? pool[(toNum(run.turn) + toNum(exp.active.progress)) % pool.length] : data.perils[0];
  if (!chosen) return null;

  // 依路線有效風險微調險情檢定難度
  const riskOffset = Math.round((toNum(exp.active.riskScore) - 45) / 15);
  const effDiff = clamp(toNum(chosen.difficulty) + riskOffset, 8, 18);

  exp.pendingPeril = {
    turn: toNum(run.turn),
    stage: toNum(exp.active.progress) + 1,
    totalTurns: toNum(exp.active.totalTurns),
    routeId: exp.active.routeId,
    routeName: exp.active.routeName,
    perilId: chosen.id,
    title: chosen.title,
    desc: chosen.desc,
    difficulty: effDiff,
    cg: data.config.perilCg,
    pushFailDamage: { ...(chosen.pushFailDamage || {}) },
    cautiousCost: { ...(chosen.cautiousCost || {}) },
  };
  return exp.pendingPeril;
}

export function resolveExpeditionPerilChoice(run, meta, choiceKey, gameData, forcedRoll = null) {
  const exp = ensureExpeditionState(run, meta);
  if (!exp?.active) return { ok: false, reason: '目前沒有進行中的探險遠征。' };
  const peril = exp.pendingPeril || generateTurnExpeditionPeril(run, gameData);
  if (!peril) return { ok: false, reason: '目前無待處理的遠征險情。' };

  const data = getExpeditionsData(gameData);
  const route = getRouteDef(exp.active.routeId, gameData);
  const caps = getStatCaps(run, gameData);
  const sysFx = getCombinedSystemTraitBonuses(run, gameData, meta);
  const vitalSaveMult = 1 - clamp(toNum(sysFx.expeditionVitalSave), 0, 0.65);
  const lootMult = Math.max(1, toNum(sysFx.expeditionLootMult) || 1);

  // 選項 C：緊急撤退止損（立即保命結束本次遠征，保留已撿古董）
  if (choiceKey === 'retreat') {
    const keptAntiques = asArray(exp.active.antiquesFound).length;
    const moodPen = toNum(data.config.retreatMoodPenalty) || 8;
    run.mood = clamp(Math.round(toNum(run.mood) - moodPen), 0, caps.mood);
    exp.totalRetreats += 1;
    const summaryText = `【緊急撤退】果斷中止「${exp.active.routeName}」遠征保命（保留 ${keptAntiques} 件沿途古董，心態 -${moodPen}）。`;
    exp.active = null;
    exp.pendingPeril = null;
    return { ok: true, outcome: 'retreat', summaryText, keptAntiques };
  }

  let success = true;
  let rollTotal = 0;
  let antiqueFound = null;
  let summaryText = '';

  if (choiceKey === 'cautious') {
    // 穩健繞行：消耗少量資金與精力，幾乎必過（僅極端高險有小幅擦傷）
    const cCost = peril.cautiousCost || {};
    const moneyLoss = Math.min(toNum(run.money), toNum(cCost.money));
    const energyLoss = Math.max(1, Math.round((toNum(cCost.energy) || 10) * vitalSaveMult));
    run.money = Math.max(0, Math.round(toNum(run.money) - moneyLoss));
    run.energy = clamp(Math.round(toNum(run.energy) - energyLoss), 0, caps.energy);
    const minorDmg = Math.max(1, Math.round((toNum(exp.active.riskScore) >= 65 ? 5 : 2) * vitalSaveMult));
    run.health = clamp(Math.round(toNum(run.health) - minorDmg), 0, caps.health);
    exp.active.progress += 1;
    summaryText = `【穩健推進】於「${peril.title}」選擇繞行排雷，耗費 $${moneyLoss.toLocaleString('en-US')}、精力 -${energyLoss}、健康 -${minorDmg}，安全推進至 ${exp.active.progress}/${exp.active.totalTurns}。`;
  } else {
    // 強行突破：結算屬性檢定（體魄 + 運氣 + 意志 + 2d6），成功推進並有機會撿古董，失敗扣重血！
    const bodyBonus = Math.floor(toNum(run.attributes?.body) / 6);
    const luckBonus = Math.floor(toNum(run.attributes?.luck) / 8);
    const dice = Number.isFinite(Number(forcedRoll))
      ? Number(forcedRoll)
      : Math.floor(Math.random() * 6) + 1 + Math.floor(Math.random() * 6) + 1;
    rollTotal = dice + bodyBonus + luckBonus;
    success = rollTotal >= toNum(peril.difficulty);
    if (!success && tryConsumeTidalEdgeSave(run, gameData, rollTotal, peril.difficulty)) {
      success = true;
    }

    if (success) {
      exp.active.progress += 1;
      // 撿獲一般古董拍賣獎金
      if (data.antiques.length > 0) {
        const ant = data.antiques[(toNum(run.turn) + exp.active.progress) % data.antiques.length];
        const antiqueVal = Math.round(toNum(ant.value) * lootMult);
        antiqueFound = { ...ant, value: antiqueVal };
        exp.active.antiquesFound.push(ant.id);
        exp.antiquesTotalEarned += antiqueVal;
        run.money = Math.round(toNum(run.money) + antiqueVal);
        run.worldlyScore = Math.round(toNum(run.worldlyScore) + toNum(ant.worldly));
      }
      const pushEnergy = Math.max(1, Math.round(8 * vitalSaveMult));
      run.energy = clamp(Math.round(toNum(run.energy) - pushEnergy), 0, caps.energy);
      summaryText = `【險情突破成功】檢定 ${rollTotal}/${peril.difficulty} 化險為夷！推進至 ${exp.active.progress}/${exp.active.totalTurns}${
        antiqueFound ? `，並沿途發掘古董「${antiqueFound.name}」變現 $${toNum(antiqueFound.value).toLocaleString('en-US')}` : ''
      }。`;
    } else {
      const dmg = peril.pushFailDamage || {};
      const hLoss = Math.max(2, Math.round((toNum(dmg.health) || 18) * vitalSaveMult));
      const eLoss = Math.max(2, Math.round((toNum(dmg.energy) || 14) * vitalSaveMult));
      const mLoss = Math.min(toNum(run.money), toNum(dmg.money) || 500000);
      run.health = clamp(Math.round(toNum(run.health) - hLoss), 0, caps.health);
      run.energy = clamp(Math.round(toNum(run.energy) - eLoss), 0, caps.energy);
      run.money = Math.max(0, Math.round(toNum(run.money) - mLoss));
      run.mood = clamp(Math.round(toNum(run.mood) - 8), 0, caps.mood);
      summaryText = `【險情受創】檢定 ${rollTotal}/${peril.difficulty} 失利！健康 -${hLoss}、精力 -${eLoss}、緊急救援費 $${mLoss.toLocaleString('en-US')}（進度停留在 ${exp.active.progress}/${exp.active.totalTurns}）。`;
      if (run.health <= 0) {
        run.alive = false;
        run.deathReason = `於「${exp.active.routeName}」遠征險情中重傷不治。`;
      }
    }
  }

  exp.active.log.push(summaryText);
  if (exp.active.log.length > 16) exp.active.log = exp.active.log.slice(-16);
  exp.pendingPeril = null;

  // 檢查是否達成最後階段 → 傳世遺物出土！
  let discoveredRelic = null;
  if (run.alive && exp.active && exp.active.progress >= exp.active.totalTurns) {
    const relic = getRelicDef(route?.relicId, gameData);
    exp.completedRoutes.push(exp.active.routeId);
    exp.active = null;
    if (relic) {
      discoveredRelic = relic;
      exp.pendingDiscovery = {
        relicId: relic.id,
        routeId: route.id,
        routeName: route.name,
        cg: route?.discoveryCg || data.config.discoveryCg,
      };
      if (isObj(meta) && !meta.discoveredRelics.includes(relic.id)) {
        meta.discoveredRelics.push(relic.id);
      }
    }
  }

  return {
    ok: true,
    outcome: success ? 'advance' : 'fail',
    rollTotal,
    difficulty: peril.difficulty,
    antiqueFound,
    discoveredRelic,
    summaryText,
  };
}

/* ------------------------------------------------------------------ */
/* 傳世遺物出土抉擇（拍賣 vs. 留用裝備）與逆時回響                       */
/* ------------------------------------------------------------------ */

export function decideDiscoveredRelic(run, meta, relicId, decision, gameData) {
  const exp = ensureExpeditionState(run, meta);
  const relic = getRelicDef(relicId, gameData);
  if (!relic) return { ok: false, reason: '找不到指定傳世遺物。' };
  if (isObj(meta) && !meta.discoveredRelics.includes(relic.id)) {
    meta.discoveredRelics.push(relic.id);
  }

  exp.pendingDiscovery = null;

  if (decision === 'auction') {
    const sysFx = getCombinedSystemTraitBonuses(run, gameData, meta);
    const artLvExp = toNum(run?.skills?.art);
    const artAuctionBonus = asArray(gameData?.skillMastery?.perks?.art).reduce(
      (sum, p) => (p && artLvExp >= toNum(p.level) ? sum + toNum(p.effects?.relicAuctionBonus) : sum),
      0
    );
    const lootMult = Math.max(1, (toNum(sysFx.expeditionLootMult) || 1) + Math.max(0, artAuctionBonus));
    const price = Math.round(toNum(relic.auctionPrice) * lootMult);
    const ws = toNum(relic.worldlyScore);
    run.money = Math.round(toNum(run.money) + price);
    run.worldlyScore = Math.round(toNum(run.worldlyScore) + ws);
    if (!exp.soldRelics.includes(relic.id)) exp.soldRelics.push(relic.id);
    return {
      ok: true,
      decision: 'auction',
      relic,
      cashEarned: price,
      worldlyEarned: ws,
    };
  }

  // 4B：贈予對應領域金色／傳奇 NPC（直接結識＋大幅好感＋推進心結）
  if (decision === 'gift_npc') {
    const targetId = relic.giftNpcId;
    const targetNpc = asArray(gameData?.npcs).find((n) => n && n.id === targetId) || null;
    const targetName = targetNpc?.name || relic.giftNpcName || '傳奇名流';
    if (targetId) {
      if (!isObj(run.npcState)) run.npcState = {};
      if (!isObj(run.npcState[targetId])) {
        run.npcState[targetId] = {
          met: true,
          affection: 0,
          relationship: 'acquaintance',
          questCompleted: false,
          questProgress: 0,
          seenDialogues: [],
        };
      }
      const st = run.npcState[targetId];
      st.met = true;
      st.affection = Math.min(100, toNum(st.affection) + 45);
      st.questProgress = Math.max(toNum(st.questProgress) + 2, 2);
      if (st.affection >= 60 && st.relationship === 'acquaintance') {
        st.relationship = 'friend';
      }
      if (isObj(meta)) {
        if (!Array.isArray(meta.metNpcIds)) meta.metNpcIds = [];
        if (!meta.metNpcIds.includes(targetId)) meta.metNpcIds.push(targetId);
      }
    }
    const ws = Math.round(toNum(relic.worldlyScore) * 1.15);
    run.worldlyScore = Math.round(toNum(run.worldlyScore) + ws);
    if (!exp.giftedRelics.includes(relic.id)) exp.giftedRelics.push(relic.id);
    if (!Array.isArray(run.logs)) run.logs = [];
    run.logs.push({
      turn: run.turn || 1,
      age: run.age || 25,
      type: 'gold',
      text: `【傳世重禮】你將「${relic.name}」親手贈予 ${targetName}！對方大為震動（好感 +45、心結大幅推進、世俗分 +${ws}）。`,
    });
    return {
      ok: true,
      decision: 'gift_npc',
      relic,
      npcId: targetId,
      npcName: targetName,
      affectionGain: 45,
      worldlyEarned: ws,
    };
  }

  // decision === 'keep'
  if (!exp.ownedRelics.includes(relic.id)) exp.ownedRelics.push(relic.id);
  const maxEq = toNum(getExpeditionsData(gameData).config.maxEquippedRelics) || 3;
  let autoEquipped = false;
  if (exp.equippedRelics.length < maxEq && !exp.equippedRelics.includes(relic.id)) {
    exp.equippedRelics.push(relic.id);
    autoEquipped = true;
  }

  // 瑪雅星曆黑曜石碑專屬：賦予 2 次回溯充能 + 解鎖 1 段未獲得 ARK-OS 異常日誌
  let unlockedArkLog = null;
  if (relic.id === 'relic_maya_obsidian_stele') {
    const charges = toNum(relic.effects?.timeRewindCharges) || 2;
    if (exp.timeRewindLeft + exp.timeRewindUsed < charges) {
      exp.timeRewindLeft = charges - exp.timeRewindUsed;
    }
    const allLogs = asArray(gameData?.arkOsData?.anomalyLogs || gameData?.arkOsData?.logs);
    const ownedLogs = isObj(meta) && Array.isArray(meta.arkAnomalyLogs) ? meta.arkAnomalyLogs : [];
    const nextLog = allLogs.find((lg) => lg && lg.id && !ownedLogs.includes(lg.id));
    if (nextLog && isObj(meta)) {
      if (!Array.isArray(meta.arkAnomalyLogs)) meta.arkAnomalyLogs = [];
      meta.arkAnomalyLogs.push(nextLog.id);
      unlockedArkLog = nextLog;
    }
  }

  syncRelicExtraCaps(run, gameData);
  return {
    ok: true,
    decision: 'keep',
    relic,
    autoEquipped,
    unlockedArkLog,
  };
}

export function toggleEquipRelic(run, relicId, gameData) {
  const exp = ensureExpeditionState(run);
  if (!exp.ownedRelics.includes(relicId)) {
    return { ok: false, reason: '尚未持有該傳世遺物。' };
  }
  const idx = exp.equippedRelics.indexOf(relicId);
  if (idx >= 0) {
    exp.equippedRelics.splice(idx, 1);
    syncRelicExtraCaps(run, gameData);
    return { ok: true, equipped: false, equippedRelics: [...exp.equippedRelics] };
  }
  const maxEq = toNum(getExpeditionsData(gameData).config.maxEquippedRelics) || 3;
  if (exp.equippedRelics.length >= maxEq) {
    return { ok: false, reason: `最多同時裝備 ${maxEq} 件傳世遺物，請先卸下一件。` };
  }
  exp.equippedRelics.push(relicId);
  syncRelicExtraCaps(run, gameData);
  return { ok: true, equipped: true, equippedRelics: [...exp.equippedRelics] };
}

export function auctionOwnedRelic(run, meta, relicId, gameData) {
  const exp = ensureExpeditionState(run, meta);
  const idx = exp.ownedRelics.indexOf(relicId);
  if (idx < 0) return { ok: false, reason: '藏庫中沒有此傳世遺物。' };
  const relic = getRelicDef(relicId, gameData);
  if (!relic) return { ok: false, reason: '找不到遺物資料。' };

  exp.ownedRelics.splice(idx, 1);
  exp.equippedRelics = exp.equippedRelics.filter((id) => id !== relicId);
  if (!exp.soldRelics.includes(relicId)) exp.soldRelics.push(relicId);

  const sysFx = getCombinedSystemTraitBonuses(run, gameData, meta);
  const lootMult = Math.max(1, toNum(sysFx.expeditionLootMult) || 1);
  const price = Math.round(toNum(relic.auctionPrice) * lootMult);
  const ws = Math.round(toNum(relic.worldlyScore) * 0.6);
  run.money = Math.round(toNum(run.money) + price);
  run.worldlyScore = Math.round(toNum(run.worldlyScore) + ws);
  syncRelicExtraCaps(run, gameData);
  return { ok: true, relic, cashEarned: price, worldlyEarned: ws };
}

/* ------------------------------------------------------------------ */
/* 【逆時回響】輕量單回合快照與時光回溯                                  */
/* ------------------------------------------------------------------ */

export function captureRewindSnapshot(run) {
  if (!isObj(run) || !run.alive) return;
  const exp = ensureExpeditionState(run);
  // 僅在持有瑪雅石碑或已有回溯次數時保存快照，避免無謂佔用存檔體積
  if (exp.timeRewindLeft <= 0 && !exp.ownedRelics.includes('relic_maya_obsidian_stele')) {
    exp.lastTurnSnapshot = null;
    return;
  }
  const clone = JSON.parse(JSON.stringify(run));
  if (clone.expedition) {
    clone.expedition.lastTurnSnapshot = null;
  }
  // 精簡日誌保留最近 12 筆，確保序列化體積輕量
  if (Array.isArray(clone.logs) && clone.logs.length > 12) {
    clone.logs = clone.logs.slice(-12);
  }
  exp.lastTurnSnapshot = clone;
}

export function triggerTimeRewind(run, meta, gameData) {
  const exp = ensureExpeditionState(run, meta);
  const fx = getEquippedRelicEffects(run, gameData);
  if (!fx.hasTimeRewind && !exp.equippedRelics.includes('relic_maya_obsidian_stele')) {
    return { ok: false, reason: '需裝備「瑪雅星曆黑曜石碑」方可發動【逆時回響】。' };
  }
  if (exp.timeRewindLeft <= 0) {
    return { ok: false, reason: '本局【逆時回響】充能已全數耗盡。' };
  }
  if (!isObj(exp.lastTurnSnapshot)) {
    return { ok: false, reason: '尚未記錄可回溯的上一回合時間快照。' };
  }

  const remaining = exp.timeRewindLeft - 1;
  const used = exp.timeRewindUsed + 1;
  const snap = JSON.parse(JSON.stringify(exp.lastTurnSnapshot));

  // 原地還原 run 物件，維持呼叫端參考不中斷
  for (const key of Object.keys(run)) {
    delete run[key];
  }
  Object.assign(run, snap);
  const restoredExp = ensureExpeditionState(run, meta);
  restoredExp.timeRewindLeft = remaining;
  restoredExp.timeRewindUsed = used;
  restoredExp.lastTurnSnapshot = null;
  run.alive = true;
  run.deathReason = null;
  syncRelicExtraCaps(run, gameData);

  return {
    ok: true,
    restoredTurn: run.turn,
    restoredAge: run.age,
    timeRewindLeft: remaining,
  };
}

export function getExpeditionSummary(run, meta, gameData) {
  const exp = ensureExpeditionState(run, meta);
  const data = getExpeditionsData(gameData);
  const effects = getEquippedRelicEffects(run, gameData);
  const unlockStatus = isExpeditionUnlocked(run, gameData);
  const studyLvSum = toNum(run?.skills?.study);
  const artLvSum = toNum(run?.skills?.art);
  const studyRiskReduction = Math.round(
    asArray(gameData?.skillMastery?.perks?.study).reduce(
      (sum, p) => (p && studyLvSum >= toNum(p.level) ? sum + toNum(p.effects?.expeditionRiskReduction) : sum),
      0
    )
  );
  const artAuctionBonus = asArray(gameData?.skillMastery?.perks?.art).reduce(
    (sum, p) => (p && artLvSum >= toNum(p.level) ? sum + toNum(p.effects?.relicAuctionBonus) : sum),
    0
  );
  return {
    state: exp,
    config: data.config,
    unlockStatus,
    studyRiskReduction,
    artAuctionBonus,
    teamTiers: data.teamTiers,
    routes: data.routes.map((rt) => {
      const scaled = getScaledExpeditionParams(rt, run?.age);
      return {
        ...rt,
        effectiveTurns: scaled.totalTurns,
        effectiveLockCells: scaled.lockCells,
        scaledMode: scaled.scaledMode,
        completed: exp.completedRoutes.includes(rt.id),
        isActive: exp.active?.routeId === rt.id,
        relic: getRelicDef(rt.relicId, gameData),
        profiles: Object.fromEntries(
          data.teamTiers.map((t) => [t.id, computeRouteRiskProfile(run, rt, t.id, gameData)])
        ),
        checkStandard: canStartExpedition(run, rt.id, 'standard', gameData),
      };
    }),
    relics: data.relics.map((rl) => ({
      ...rl,
      owned: exp.ownedRelics.includes(rl.id),
      equipped: exp.equippedRelics.includes(rl.id),
      sold: exp.soldRelics.includes(rl.id),
      discoveredInMeta: asArray(meta?.discoveredRelics).includes(rl.id),
    })),
    effects,
    canRewind: Boolean(
      (effects.hasTimeRewind || exp.equippedRelics.includes('relic_maya_obsidian_stele')) &&
        exp.timeRewindLeft > 0 &&
        isObj(exp.lastTurnSnapshot)
    ),
  };
}
