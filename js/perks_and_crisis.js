/**
 * perks_and_crisis.js — Batch E 動態覺醒特質（9 項）與地緣衝突世界線危機
 * 純 ES6 模組，零 DOM 依賴。
 */

import { getActiveBorrowedTraitEffects, getStatCaps } from './vitals.js';

function isPlainObject(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

function asArray(v) {
  return Array.isArray(v) ? v : [];
}

function clamp(n, lo, hi) {
  return Math.max(lo, Math.min(hi, n));
}

export function getLivingConfig(gameData) {
  return isPlainObject(gameData?.livingRoomAndPerks) ? gameData.livingRoomAndPerks : {};
}

/* ------------------------------------------------------------------ */
/* 9 項動態覺醒特質                                                     */
/* ------------------------------------------------------------------ */

export function checkTraitCondition(traitId, run, meta, gameData) {
  if (!run) return false;
  const skills = isPlainObject(run.skills) ? run.skills : {};
  const attrs = isPlainObject(run.attributes) ? run.attributes : {};
  const trackers = isPlainObject(run.awakenedTrackers) ? run.awakenedTrackers : {};
  const luxuryCount = asArray(run.wealth?.luxuryIds).length;
  const challenges = asArray(run.originConfig?.challengeIds);

  const normId = String(traitId || '').replace(/^trait_/, 'awaken_');
  switch (normId) {
    case 'awaken_iron_body': {
      const survivedCount = asArray(run.survivedCrisesThisRun).length;
      return (Number(trackers.highHealthStreak) || 0) >= 8 || survivedCount >= 2;
    }
    case 'awaken_fast_learner': {
      if (Number(run.age) > 22.25) return false;
      return Object.values(skills).some((v) => Number(v) >= 40);
    }
    case 'awaken_artist_soul': {
      return (Number(skills.art) || 0) >= 50 && luxuryCount >= 1;
    }
    case 'awaken_golden_muse': {
      const npcs = asArray(gameData?.npcs);
      const goldenIds = new Set(
        npcs
          .filter((n) => n && (n.isGolden || n.tier === 'golden' || n.rarity === 'golden' || String(n.id || '').startsWith('golden_npc_')))
          .map((n) => n.id)
      );
      const npcState = isPlainObject(run.npcState) ? run.npcState : {};
      for (const [id, st] of Object.entries(npcState)) {
        if (!st || !goldenIds.has(id)) continue;
        if ((Number(st.affection) || 0) >= 85 && Boolean(st.questCompleted)) {
          return true;
        }
      }
      return false;
    }
    case 'awaken_oracle_mind': {
      const profitable = Number(trackers.profitableMarketTrades) || 0;
      const knownHist = asArray(meta?.knownHistoryEvents).length;
      return profitable >= 2 || knownHist >= 4;
    }
    case 'awaken_lucky_star': {
      return (Number(attrs.luck) || 0) >= 25 || (Number(trackers.greatSuccessCount) || 0) >= 3;
    }
    case 'awaken_blank_observer': {
      return asArray(meta?.arkAnomalyLogs).length >= 3;
    }
    case 'awaken_frame_bound': {
      return challenges.length >= 1 && Number(run.age) >= 40;
    }
    case 'awaken_workaholic_king': {
      const compStage = Number(run.company?.stage) || 0;
      return (Number(skills.work) || 0) >= 50 || compStage >= 3;
    }
    default:
      return false;
  }
}

export function evaluateAwakenedTraits(run, meta, gameData) {
  if (!run) return { newlyAwakened: [], allAwakened: [] };
  if (!Array.isArray(run.awakenedTraits)) run.awakenedTraits = [];
  if (!isPlainObject(run.awakenedTrackers)) {
    run.awakenedTrackers = { highHealthStreak: 0, profitableMarketTrades: 0, greatSuccessCount: 0 };
  }

  // 更新連續健康 >= 90 計數
  if ((Number(run.health) || 0) >= 90) {
    run.awakenedTrackers.highHealthStreak = (Number(run.awakenedTrackers.highHealthStreak) || 0) + 1;
  } else {
    run.awakenedTrackers.highHealthStreak = 0;
  }

  const catalog = asArray(getLivingConfig(gameData).awakenedTraits);
  const newlyAwakened = [];
  for (const def of catalog) {
    if (!def || !def.id) continue;
    if (run.awakenedTraits.includes(def.id)) continue;
    if (checkTraitCondition(def.id, run, meta, gameData)) {
      run.awakenedTraits.push(def.id);
      newlyAwakened.push(def);
      if (Array.isArray(run.logs)) {
        run.logs.push({
          turn: run.turn,
          age: run.age,
          text: `【特質覺醒・${def.name}】${def.desc}`,
          type: 'gold',
        });
      }
      if (run.chronicle && Array.isArray(run.chronicle.highlights)) {
        run.chronicle.highlights.push({
          age: run.age,
          turn: run.turn,
          tag: `覺醒特質：${def.name}`,
        });
      }
    }
  }
  return { newlyAwakened, allAwakened: [...run.awakenedTraits] };
}

export function getAwakenedTraitModifiers(run, gameData) {
  const mods = {
    healthDecayReduction: 0,
    skillXpBonus: 0,
    artOutputBonus: 0,
    turnEnergyBonus: 0,
    turnMoodBonus: 0,
    marketFeeDiscount: 0,
    oracleLookaheadBonus: 0,
    companyGrowthBonus: 0,
    karmaBonus: 0,
    workIncomeBonus: 0,
  };
  if (!run) return mods;
  const active = new Set(asArray(run.awakenedTraits));
  const activeNorm = new Set([...active].map((id) => String(id).replace(/^trait_/, 'awaken_')));
  if (active.size === 0) return mods;
  const catalog = asArray(getLivingConfig(gameData).awakenedTraits);
  for (const def of catalog) {
    if (!def || (!active.has(def.id) && !activeNorm.has(String(def.id).replace(/^trait_/, 'awaken_'))) || !isPlainObject(def.effects)) continue;
    for (const [k, v] of Object.entries(def.effects)) {
      if (Object.prototype.hasOwnProperty.call(mods, k) && Number.isFinite(Number(v))) {
        mods[k] += Number(v);
      }
    }
  }
  return mods;
}

export function getAwakenedTraitsSummary(run, meta, gameData) {
  const catalog = asArray(getLivingConfig(gameData).awakenedTraits);
  const ownedRaw = new Set(asArray(run?.awakenedTraits));
  const ownedNorm = new Set([...ownedRaw].map((id) => String(id).replace(/^trait_/, 'awaken_')));
  return {
    unlockedCount: catalog.filter((def) => def && (ownedRaw.has(def.id) || ownedNorm.has(String(def.id).replace(/^trait_/, 'awaken_')))).length,
    totalCount: catalog.length,
    traits: catalog.map((def) => ({
      ...def,
      unlocked: ownedRaw.has(def.id) || ownedNorm.has(String(def.id).replace(/^trait_/, 'awaken_')),
    })),
    modifiers: getAwakenedTraitModifiers(run, gameData),
  };
}

/* ------------------------------------------------------------------ */
/* 地緣衝突世界線危機（接線 evt_world_war_outbreak.png）                 */
/* ------------------------------------------------------------------ */

export function evaluateGeopoliticalCrisis(run, meta, gameData, options = {}) {
  const cfg = getLivingConfig(gameData).geopoliticalCrisis;
  if (!run || !isPlainObject(cfg)) return { triggered: false, crisis: null };
  if (!isPlainObject(run.geopoliticalCrisis)) {
    run.geopoliticalCrisis = {
      triggered: false,
      resolved: false,
      choiceId: null,
      triggeredAge: null,
      pendingModal: false,
    };
  }
  if (run.geopoliticalCrisis.triggered) {
    return { triggered: false, crisis: run.geopoliticalCrisis.pendingModal ? cfg : null };
  }

  const age = Number(run.age) || 6;
  const minAge = Number(cfg.minAge) || 42;
  const maxAge = Number(cfg.maxAge) || 58;
  const force = Boolean(options.force);
  const ageInWindow = age >= minAge && age <= maxAge;
  const roll = typeof options.rng === 'function' ? options.rng() : Math.random();
  // 在 42–58 歲視窗中每季 12% 機率觸發；達 52 歲若尚未發生則保底觸發
  const shouldTrigger = force || (ageInWindow && (age >= 52 || roll < 0.12));

  if (!shouldTrigger) {
    return { triggered: false, crisis: null };
  }

  run.geopoliticalCrisis.triggered = true;
  run.geopoliticalCrisis.triggeredAge = age;
  run.geopoliticalCrisis.pendingModal = true;

  // 立即施加首波市場衝擊（若選擇和平干預會在結算時反彈修復）
  const borrowFx = getActiveBorrowedTraitEffects(run, gameData);
  const geoMult = Number(borrowFx.geoCrisisDamageMult) > 0 && Number(borrowFx.geoCrisisDamageMult) < 1
    ? Number(borrowFx.geoCrisisDamageMult)
    : 1;
  if (isPlainObject(run.market?.indices) && isPlainObject(cfg.marketShock)) {
    for (const [mktId, deltaRate] of Object.entries(cfg.marketShock)) {
      const idx = run.market.indices[mktId];
      if (!idx) continue;
      const cur = Number(idx.price) || 100;
      const rawRate = Number(deltaRate);
      const effRate = rawRate < 0 ? rawRate * geoMult : rawRate;
      const next = Math.max(25, Math.round(cur * (1 + effRate) * 100) / 100);
      idx.prevPrice = cur;
      idx.price = next;
      if (Array.isArray(idx.history)) {
        idx.history = [...idx.history.slice(-15), next];
      }
    }
  }

  if (Array.isArray(run.logs)) {
    run.logs.push({
      turn: run.turn,
      age,
      text: `【世界線危機】${cfg.title}！四大產業市場劇烈震盪${geoMult < 1 ? '（最高行政特權已啟動，衝擊減半！）' : ''}，請立即做出應對抉擇。`,
      type: 'warning',
    });
  }

  return { triggered: true, crisis: cfg };
}

export function resolveGeopoliticalCrisisChoice(run, meta, gameData, choiceId) {
  const cfg = getLivingConfig(gameData).geopoliticalCrisis;
  if (!run || !isPlainObject(cfg)) return { ok: false, reason: '找不到地緣危機設定' };
  if (!isPlainObject(run.geopoliticalCrisis)) {
    return { ok: false, reason: '目前沒有待處理的地緣衝突危機' };
  }
  const choice = asArray(cfg.choices).find((c) => c && c.id === choiceId);
  if (!choice) return { ok: false, reason: '無效的應對選項' };

  const fx = isPlainObject(choice.effects) ? choice.effects : {};

  // 檢查高階和平干預門檻（須年滿 40 歲或資產 >= 1 億或持有家辦專案）
  if (fx.completePeaceProject) {
    const canIntervene =
      Number(run.age) >= 40 ||
      Number(run.money) >= 100000000 ||
      asArray(run.wealth?.worldProjectIds).length >= 1;
    if (!canIntervene) {
      return { ok: false, reason: '需年滿 40 歲或資產達 $1 億以上方可發起跨國停火談判' };
    }
  }

  let donated = 0;
  const borrowFxRes = getActiveBorrowedTraitEffects(run, gameData);
  const geoMultRes = Number(borrowFxRes.geoCrisisDamageMult) > 0 && Number(borrowFxRes.geoCrisisDamageMult) < 1
    ? Number(borrowFxRes.geoCrisisDamageMult)
    : 1;
  const capsRes = getStatCaps(run, gameData);
  if (Number(fx.donateRate) > 0 && Number(run.money) > 0) {
    donated = Math.min(
      Number(fx.donateCap) || 5000000,
      Math.round(Number(run.money) * Number(fx.donateRate) * geoMultRes)
    );
    run.money = Math.max(0, Math.round(Number(run.money) - donated));
  }
  if (Number.isFinite(Number(fx.mood))) {
    const rawM = Number(fx.mood);
    const effM = rawM < 0 ? Math.round(rawM * geoMultRes) : rawM;
    run.mood = clamp(Math.round((Number(run.mood) || 50) + effM), 0, capsRes.mood);
  }
  if (Number.isFinite(Number(fx.energy))) {
    const rawE = Number(fx.energy);
    const effE = rawE < 0 ? Math.round(rawE * geoMultRes) : rawE;
    run.energy = clamp(Math.round((Number(run.energy) || 50) + effE), 0, capsRes.energy);
  }
  if (Number.isFinite(Number(fx.worldlyScore))) {
    run.worldlyScore = Math.max(0, Math.round((Number(run.worldlyScore) || 0) + Number(fx.worldlyScore)));
  }
  if (Number.isFinite(Number(fx.charityCount))) {
    run.charityCount = (Number(run.charityCount) || 0) + Number(fx.charityCount);
  }
  if (Number.isFinite(Number(fx.skillSocial)) && isPlainObject(run.skills)) {
    run.skills.social = clamp((Number(run.skills.social) || 0) + Number(fx.skillSocial), 0, 100);
  }

  // 和平干預：回補四大市場並推進家辦「終結戰火」專案
  if (fx.healMarkets && isPlainObject(run.market?.indices)) {
    for (const idx of Object.values(run.market.indices)) {
      if (!idx) continue;
      const cur = Number(idx.price) || 100;
      const rebound = Math.round(cur * 1.16 * 100) / 100;
      idx.prevPrice = cur;
      idx.price = rebound;
      if (Array.isArray(idx.history)) {
        idx.history = [...idx.history.slice(-15), rebound];
      }
    }
  }
  if (fx.completePeaceProject) {
    if (!isPlainObject(run.wealth)) run.wealth = { staffIds: [], luxuryIds: [], worldProjectIds: [], celebrityCooldowns: {}, partnerSeats: { cio: null, cho: null, cco: null } };
    if (!Array.isArray(run.wealth.worldProjectIds)) run.wealth.worldProjectIds = [];
    if (!run.wealth.worldProjectIds.includes('proj_peace')) {
      run.wealth.worldProjectIds.push('proj_peace');
    }
    if (meta && Array.isArray(meta.rewrittenWorldProjects) && !meta.rewrittenWorldProjects.includes('proj_peace')) {
      meta.rewrittenWorldProjects.push('proj_peace');
    }
  }

  run.geopoliticalCrisis.resolved = true;
  run.geopoliticalCrisis.choiceId = choiceId;
  run.geopoliticalCrisis.pendingModal = false;

  if (Array.isArray(run.logs)) {
    run.logs.push({
      turn: run.turn,
      age: run.age,
      text: `【地緣危機結算】${choice.resultText}${donated > 0 ? `（投入援助 $${donated.toLocaleString()}）` : ''}`,
      type: fx.completePeaceProject ? 'gold' : 'system',
    });
  }
  if (run.chronicle && Array.isArray(run.chronicle.highlights)) {
    run.chronicle.highlights.push({
      age: run.age,
      turn: run.turn,
      tag: fx.completePeaceProject ? '促成全球停火協議' : '度過地緣衝突危機',
    });
  }

  return {
    ok: true,
    choice,
    donated,
    resultText: choice.resultText,
  };
}
