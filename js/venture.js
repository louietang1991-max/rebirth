/**
 * venture.js — Batch D：時代金融市場（4大賽道指數＋前世先知預警＋多空交易）與個人創業企業系統
 *
 * Pure ES6+ module. Zero external dependencies. No DOM access.
 */

import { getAwakenedTraitModifiers } from './perks_and_crisis.js';
import { getActiveVitalPenalties, getCombinedSystemTraitBonuses } from './vitals.js';
import { getEquippedRelicEffects } from './expedition.js';

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const asArray = (v) => (Array.isArray(v) ? v : []);
const toNum = (v, fallback = 0) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
};
const clamp = (v, min, max) => Math.min(max, Math.max(min, v));

function pushLog(run, text, type = 'system') {
  if (!isObj(run)) return;
  if (!Array.isArray(run.logs)) run.logs = [];
  run.logs.push({
    turn: toNum(run.turn, 1),
    age: toNum(run.age, 6),
    text,
    type,
  });
  if (run.logs.length > 260) run.logs.splice(0, run.logs.length - 260);
}

function pushChronicleHighlight(run, icon, title, detail = '') {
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

export function getMarketConfig(gameData = null) {
  return isObj(gameData?.venturesAndMarkets) ? gameData.venturesAndMarkets : {};
}

export function getIndexDefs(gameData = null) {
  const cfg = getMarketConfig(gameData);
  return asArray(cfg.indices);
}

export function getSectorDefs(gameData = null) {
  const cfg = getMarketConfig(gameData);
  return asArray(cfg.companyConfig?.sectors);
}

export function getCompanyStageDefs(gameData = null) {
  const cfg = getMarketConfig(gameData);
  return asArray(cfg.companyConfig?.stages);
}

export function ensureMarketState(run, gameData = null) {
  if (!isObj(run)) return null;
  if (!isObj(run.market)) {
    run.market = {
      indices: {},
      positions: {},
      shorts: {},
      realizedPnl: 0,
      totalDividend: 0,
      oracleAlerts: [],
      tradeCount: 0,
    };
  }
  if (!isObj(run.market.indices)) run.market.indices = {};
  if (!isObj(run.market.positions)) run.market.positions = {};
  if (!isObj(run.market.shorts)) run.market.shorts = {};
  if (!Array.isArray(run.market.oracleAlerts)) run.market.oracleAlerts = [];

  const defs = getIndexDefs(gameData);
  const fallbackIds = ['mkt_compute', 'mkt_finance', 'mkt_biotech', 'mkt_culture'];
  const ids = defs.length > 0 ? defs.map((d) => d.id) : fallbackIds;
  for (const id of ids) {
    const def = defs.find((d) => d.id === id);
    const basePrice = toNum(def?.basePrice, 100);
    if (!isObj(run.market.indices[id])) {
      run.market.indices[id] = { price: basePrice, prevPrice: basePrice, history: [basePrice] };
    } else {
      const idxSt = run.market.indices[id];
      idxSt.price = Math.max(1, toNum(idxSt.price, basePrice));
      idxSt.prevPrice = Math.max(1, toNum(idxSt.prevPrice, idxSt.price));
      if (!Array.isArray(idxSt.history) || idxSt.history.length === 0) {
        idxSt.history = [idxSt.price];
      }
    }
  }
  return run.market;
}

export function isMarketUnlocked(run, gameData = null) {
  const cfg = getMarketConfig(gameData);
  const minAge = toNum(cfg.marketUnlockAge, 18);
  return toNum(run?.age, 6) >= minAge;
}

export function isShortUnlocked(run, gameData = null) {
  if (!isMarketUnlocked(run, gameData)) return false;
  const cfg = getMarketConfig(gameData);
  const reqLv = toNum(cfg.shortUnlockInvestLevel, 30);
  const reqMoney = toNum(cfg.shortUnlockMoney, 1000000);
  return toNum(run?.skills?.invest, 0) >= reqLv || toNum(run?.money, 0) >= reqMoney;
}

export function getTradeFeeRate(run, gameData = null) {
  const investLv = clamp(toNum(run?.skills?.invest, 0), 0, 100);
  const hasZeroFee = asArray(gameData?.skillMastery?.perks?.invest).some(
    (p) => p && investLv >= toNum(p.level) && p.effects?.zeroTradeFee === true
  );
  if (hasZeroFee) return 0;
  const cfg = getMarketConfig(gameData);
  const base = toNum(cfg.baseTradeFeeRate, 0.015);
  const minRate = toNum(cfg.minTradeFeeRate, 0.002);
  const traitMods = getAwakenedTraitModifiers(run, gameData);
  const discount = toNum(traitMods.marketFeeDiscount, 0);
  const sysFx = getCombinedSystemTraitBonuses(run, gameData);
  const feePctDiscount = clamp(toNum(sysFx.marketFeeDiscount, 0), 0, 0.75);
  const raw = base - investLv * 0.00013 - discount;
  const floored = Math.min(base, Math.max(minRate - discount, raw));
  return Number(Math.max(0.0008, floored * (1 - feePctDiscount)).toFixed(4));
}

export function computeMarketPortfolioValue(run, gameData = null) {
  const mkt = ensureMarketState(run, gameData);
  if (!mkt) return { longValue: 0, longCost: 0, shortEquity: 0, totalMarketValue: 0, unrealizedPnl: 0 };

  let longValue = 0;
  let longCost = 0;
  for (const [id, pos] of Object.entries(mkt.positions || {})) {
    const shares = toNum(pos?.shares, 0);
    const avgCost = toNum(pos?.avgCost, 0);
    const price = toNum(mkt.indices?.[id]?.price, 100);
    if (shares <= 0) continue;
    longValue += shares * price;
    longCost += shares * avgCost;
  }

  let shortEquity = 0;
  let shortMargin = 0;
  for (const [id, sh] of Object.entries(mkt.shorts || {})) {
    const shares = toNum(sh?.shares, 0);
    const entryPrice = toNum(sh?.entryPrice, 100);
    const margin = toNum(sh?.margin, shares * entryPrice);
    const price = toNum(mkt.indices?.[id]?.price, 100);
    if (shares <= 0) continue;
    const pnl = (entryPrice - price) * shares;
    // 限額做空：最大虧損鎖死為保證金本身，不會出現負債穿倉
    const eq = Math.max(0, margin + pnl);
    shortEquity += eq;
    shortMargin += margin;
  }

  const totalMarketValue = Math.round(longValue + shortEquity);
  const unrealizedPnl = Math.round((longValue - longCost) + (shortEquity - shortMargin));
  return {
    longValue: Math.round(longValue),
    longCost: Math.round(longCost),
    shortEquity: Math.round(shortEquity),
    totalMarketValue,
    unrealizedPnl,
  };
}

export function computeCompanyEquityValue(run) {
  if (!isObj(run?.company)) return 0;
  const val = Math.max(0, toNum(run.company.valuation, 0));
  const own = clamp(toNum(run.company.ownership, 100), 0, 100) / 100;
  return Math.round(val * own);
}

export function computeNetWorth(run, gameData = null) {
  if (!isObj(run)) return 0;
  const cash = Math.max(0, toNum(run.money, 0));
  const mkt = computeMarketPortfolioValue(run, gameData);
  const compEq = computeCompanyEquityValue(run);
  return Math.round(cash + mkt.totalMarketValue + compEq);
}

/* ------------------------------------------------------------------ */
/* 前世先知浪潮預警（整合 meta.knownHistoryEvents × data/events.json）   */
/* ------------------------------------------------------------------ */

export function getOracleMarketAlerts(run, meta, gameData = null) {
  const cfg = getMarketConfig(gameData);
  const impacts = isObj(cfg.historyEventImpacts) ? cfg.historyEventImpacts : {};
  const knownSet = new Set(asArray(meta?.knownHistoryEvents));
  const events = asArray(gameData?.events);
  const curAge = toNum(run?.age, 6);
  const alerts = [];
  const sysFx = getCombinedSystemTraitBonuses(run, gameData, meta);
  const traitAlertBonus = toNum(sysFx.marketAlertBonusTurns, 0);

  for (const ev of events) {
    if (!ev || ev.type !== 'history') continue;
    if (!knownSet.has(ev.id)) continue;
    const trigAge = toNum(ev.triggerAge, -1);
    const hasAtlantisCompass = asArray(run?.expedition?.equippedRelics).includes('relic_atlantis_compass');
    const lookahead =
      5 +
      toNum(getAwakenedTraitModifiers(run, gameData).oracleLookaheadBonus, 0) * 2 +
      (hasAtlantisCompass ? 2 : 0) +
      traitAlertBonus * 2;
    if (trigAge < curAge || trigAge > curAge + lookahead) continue;
    const imp = impacts[ev.id];
    if (!imp) continue;
    const idxDef = getIndexDefs(gameData).find((d) => d.id === imp.indexId);
    alerts.push({
      eventId: ev.id,
      title: ev.title,
      triggerAge: trigAge,
      yearsAway: Math.max(0, Math.round(trigAge - curAge)),
      indexId: imp.indexId,
      indexName: idxDef?.shortName || imp.indexId,
      direction: imp.direction === 'bear' ? 'bear' : 'bull',
      shockPct: toNum(imp.shockPct, 0),
      hint: imp.hint || `${ev.title} 即將衝擊市場！`,
    });
  }
  alerts.sort((a, b) => a.triggerAge - b.triggerAge);
  return alerts.slice(0, 5);
}

/* ------------------------------------------------------------------ */
/* 交易操作：做多買入／賣出、限額做空開倉／平倉                          */
/* ------------------------------------------------------------------ */

export function buyIndex(run, indexId, amount, gameData = null) {
  if (!isObj(run) || !run.alive) return { ok: false, reason: '本局已結束，無法交易。' };
  if (!isMarketUnlocked(run, gameData)) return { ok: false, reason: '須年滿 18 歲才能開啟時代交易所帳戶。' };
  const mkt = ensureMarketState(run, gameData);
  const def = getIndexDefs(gameData).find((d) => d.id === indexId);
  const idxSt = mkt.indices[indexId];
  if (!def || !idxSt) return { ok: false, reason: '找不到該市場指數。' };

  const rawAmt = Math.round(toNum(amount, 0));
  if (rawAmt < 1000) return { ok: false, reason: '單筆最低買入金額為 $1,000。' };
  if (toNum(run.money, 0) < rawAmt) return { ok: false, reason: `現金不足（需要 $${rawAmt.toLocaleString()}）。` };

  const curPos = mkt.positions[indexId] || { shares: 0, avgCost: 0 };
  const curVal = curPos.shares * idxSt.price;
  const maxPos = toNum(def.maxPositionValue, 20000000000);
  if (curVal + rawAmt > maxPos) {
    return { ok: false, reason: `單一指數持倉上限為 $${(maxPos / 1e8).toFixed(0)} 億，請分散配置。` };
  }

  const feeRate = getTradeFeeRate(run, gameData);
  const fee = feeRate <= 0 ? 0 : Math.max(1, Math.round(rawAmt * feeRate));
  const netInvest = Math.max(1, rawAmt - fee);
  const addedShares = netInvest / idxSt.price;
  const newTotalShares = curPos.shares + addedShares;
  const newAvgCost = (curPos.shares * curPos.avgCost + netInvest) / newTotalShares;

  run.money = Math.max(0, Math.round(toNum(run.money) - rawAmt));
  mkt.positions[indexId] = {
    shares: Number(newTotalShares.toFixed(4)),
    avgCost: Number(newAvgCost.toFixed(2)),
  };
  mkt.tradeCount = toNum(mkt.tradeCount) + 1;

  pushLog(
    run,
    `【交易所買入】以 ${idxSt.price.toFixed(1)} 點買入「${def.shortName}」$${rawAmt.toLocaleString()}（手續費 ${(feeRate * 100).toFixed(2)}%）。`,
    'system'
  );
  return { ok: true, indexId, sharesAdded: addedShares, fee, price: idxSt.price, position: mkt.positions[indexId] };
}

export function sellIndex(run, indexId, ratio = 1, gameData = null) {
  if (!isObj(run) || !run.alive) return { ok: false, reason: '本局已結束，無法交易。' };
  const mkt = ensureMarketState(run, gameData);
  const def = getIndexDefs(gameData).find((d) => d.id === indexId);
  const idxSt = mkt.indices[indexId];
  const pos = mkt.positions[indexId];
  if (!def || !idxSt || !pos || toNum(pos.shares) <= 0) {
    return { ok: false, reason: '目前沒有該指數的多單持倉。' };
  }

  const frac = clamp(toNum(ratio, 1), 0.05, 1);
  const sellShares = frac >= 0.999 ? pos.shares : pos.shares * frac;
  const grossProceeds = sellShares * idxSt.price;
  const feeRate = getTradeFeeRate(run, gameData);
  const fee = feeRate <= 0 ? 0 : Math.max(1, Math.round(grossProceeds * feeRate));
  const costBasis = sellShares * pos.avgCost;
  const hasAtlantisCompass = asArray(run?.expedition?.equippedRelics).includes('relic_atlantis_compass');
  const rawNet = Math.max(0, Math.round(grossProceeds - fee));
  const rawPnl = Math.round(rawNet - costBasis);
  const sysFxSell = getCombinedSystemTraitBonuses(run, gameData);
  const investBonusRate = (hasAtlantisCompass ? 0.15 : 0) + Math.max(0, toNum(sysFxSell.investReturnBonus));
  const extraProfitBonus = investBonusRate > 0 && rawPnl > 0 ? Math.round(rawPnl * investBonusRate) : 0;
  const netProceeds = rawNet + extraProfitBonus;
  const pnl = rawPnl + extraProfitBonus;

  run.money = Math.round(toNum(run.money) + netProceeds);
  mkt.realizedPnl = Math.round(toNum(mkt.realizedPnl) + pnl);
  mkt.tradeCount = toNum(mkt.tradeCount) + 1;
  if (pnl > 0) {
    if (!isObj(run.awakenedTrackers)) run.awakenedTrackers = { highHealthStreak: 0, profitableMarketTrades: 0, greatSuccessCount: 0 };
    run.awakenedTrackers.profitableMarketTrades = toNum(run.awakenedTrackers.profitableMarketTrades) + 1;
  }

  const remShares = pos.shares - sellShares;
  if (remShares <= 0.001) {
    delete mkt.positions[indexId];
  } else {
    mkt.positions[indexId] = { shares: Number(remShares.toFixed(4)), avgCost: pos.avgCost };
  }

  const sign = pnl >= 0 ? '+' : '';
  pushLog(
    run,
    `【交易所賣出】以 ${idxSt.price.toFixed(1)} 點平倉「${def.shortName}」收回 $${netProceeds.toLocaleString()}（實現損益 ${sign}$${pnl.toLocaleString()}）。`,
    pnl >= 0 ? 'gold' : 'warning'
  );
  return { ok: true, indexId, netProceeds, fee, pnl, price: idxSt.price };
}

export function openShortPosition(run, indexId, marginAmount, gameData = null) {
  if (!isObj(run) || !run.alive) return { ok: false, reason: '本局已結束，無法操作。' };
  if (!isShortUnlocked(run, gameData)) {
    return { ok: false, reason: '需「投資 Lv.30」或現金達 $100 萬才可啟用限額做空。' };
  }
  const mkt = ensureMarketState(run, gameData);
  const def = getIndexDefs(gameData).find((d) => d.id === indexId);
  const idxSt = mkt.indices[indexId];
  if (!def || !idxSt) return { ok: false, reason: '找不到該市場指數。' };
  if (mkt.shorts[indexId] && toNum(mkt.shorts[indexId].shares) > 0) {
    return { ok: false, reason: '該指數已有進行中的空單，請先平倉後再開新單。' };
  }

  const margin = Math.round(toNum(marginAmount, 0));
  if (margin < 10000) return { ok: false, reason: '做空最低保證金為 $10,000。' };
  if (toNum(run.money, 0) < margin) return { ok: false, reason: `現金不足以凍結保證金 $${margin.toLocaleString()}。` };

  const feeRate = getTradeFeeRate(run, gameData);
  const fee = feeRate <= 0 ? 0 : Math.max(1, Math.round(margin * feeRate));
  const effMargin = Math.max(1, margin - fee);
  const shares = effMargin / idxSt.price;

  run.money = Math.max(0, Math.round(toNum(run.money) - margin));
  mkt.shorts[indexId] = {
    shares: Number(shares.toFixed(4)),
    entryPrice: Number(idxSt.price.toFixed(2)),
    margin: effMargin,
  };
  mkt.tradeCount = toNum(mkt.tradeCount) + 1;

  pushLog(
    run,
    `【限額做空開倉】於 ${idxSt.price.toFixed(1)} 點建立「${def.shortName}」空單（保證金 $${margin.toLocaleString()}，最大虧損鎖死不穿倉）。`,
    'system'
  );
  return { ok: true, indexId, short: mkt.shorts[indexId], fee };
}

export function closeShortPosition(run, indexId, gameData = null) {
  if (!isObj(run) || !run.alive) return { ok: false, reason: '本局已結束，無法操作。' };
  const mkt = ensureMarketState(run, gameData);
  const def = getIndexDefs(gameData).find((d) => d.id === indexId);
  const idxSt = mkt.indices[indexId];
  const sh = mkt.shorts[indexId];
  if (!def || !idxSt || !sh || toNum(sh.shares) <= 0) {
    return { ok: false, reason: '目前沒有該指數的空單。' };
  }

  const rawPnl = (sh.entryPrice - idxSt.price) * sh.shares;
  const grossReturn = Math.max(0, sh.margin + rawPnl);
  const feeRate = getTradeFeeRate(run, gameData);
  const fee = grossReturn > 0 ? Math.round(grossReturn * feeRate) : 0;
  const netReturn = Math.max(0, Math.round(grossReturn - fee));
  const netPnl = Math.round(netReturn - sh.margin);

  run.money = Math.round(toNum(run.money) + netReturn);
  mkt.realizedPnl = Math.round(toNum(mkt.realizedPnl) + netPnl);
  mkt.tradeCount = toNum(mkt.tradeCount) + 1;
  delete mkt.shorts[indexId];

  const sign = netPnl >= 0 ? '+' : '';
  pushLog(
    run,
    `【做空平倉】以 ${idxSt.price.toFixed(1)} 點回補「${def.shortName}」空單，取回 $${netReturn.toLocaleString()}（損益 ${sign}$${netPnl.toLocaleString()}）。`,
    netPnl >= 0 ? 'gold' : 'warning'
  );
  return { ok: true, indexId, netReturn, netPnl, fee, price: idxSt.price };
}

/* ------------------------------------------------------------------ */
/* 個人創業與企業經營（6 賽道 × 5 階段 × 時間背包動態方塊 × IPO／接班）     */
/* ------------------------------------------------------------------ */

export function getCompanyStageMeta(stage, gameData = null) {
  const stages = getCompanyStageDefs(gameData);
  const s = clamp(Math.floor(toNum(stage, 1)), 1, 5);
  return (
    stages.find((item) => item.stage === s) || {
      stage: s,
      label: s >= 5 ? '跨國控股帝國' : `階段 ${s}`,
      shape: s <= 2 ? [[1, 1], [1, 1]] : s === 3 ? [[1, 1, 1]] : s === 4 ? [[1, 1]] : [],
      delegatedShape: s <= 2 ? [[1, 1], [1, 1]] : s <= 4 ? [[1, 1]] : [],
      ports: s >= 3 ? { E: 'invest_home', N: 'study_work', S: 'social' } : { E: 'invest_home', N: 'study_work' },
      dividendMult: 1,
      worldlyPerTurn: 100,
    }
  );
}

/**
 * 供 backpack.js / ui_room.js 調用：取得個人企業目前在時間背包中的動態經營方塊定義。
 * Stage 5（跨國控股帝國）已全面自動化，回傳 null（0 格免佔背包）。
 */
export function getCompanyBackpackBlockDef(run, gameData = null) {
  if (!isObj(run?.company)) return null;
  const comp = run.company;
  const stMeta = getCompanyStageMeta(comp.stage, gameData);
  const rawShape = comp.delegatedCeo && comp.stage >= 3 ? stMeta.delegatedShape : stMeta.shape;
  if (!Array.isArray(rawShape) || rawShape.length === 0) return null;

  const sector = getSectorDefs(gameData).find((s) => s.id === comp.sectorId);
  return {
    id: 'company_block_hq',
    activityId: 'company_block_hq',
    companyId: comp.id,
    name: `經營 · ${comp.name}`,
    sectorName: sector?.name || '個人企業',
    stageLabel: stMeta.label,
    stage: comp.stage,
    shape: rawShape.map((row) => row.slice()),
    rotatable: true,
    color: sector?.color || '#f59e0b',
    ports: { ...(stMeta.ports || { E: 'invest_home', N: 'study_work' }) },
    _dynamicPorts: { ...(stMeta.ports || { E: 'invest_home', N: 'study_work' }) },
    maxCompanions: comp.stage >= 3 ? 2 : 1,
    isMandatory: false,
    isNpcBlock: false,
    isChildBlock: false,
    isCompanyBlock: true,
    cost: {
      energy: comp.delegatedCeo ? 6 : (comp.stage <= 2 ? 14 : 10),
      health: 0,
      money: 0,
      mood: 0,
    },
    effects: {
      work: comp.stage >= 3 ? 2 : 1,
      invest: 1,
      worldlyScore: Math.round(toNum(stMeta.worldlyPerTurn, 60) * 0.4),
    },
    icon: 'assets/game/icons/act_work_startup.png',
    desc: `親自主導「${comp.name}」（${stMeta.label}）核心業務：本回合估值成長額外 +32%，與合夥人／配偶插頭接通再 +30%！`,
  };
}

export function foundCompany(run, meta, { name, sectorId, cofounderNpcId = null } = {}, gameData = null) {
  if (!isObj(run) || !run.alive) return { ok: false, reason: '本局已結束，無法創業。' };
  if (isObj(run.company)) return { ok: false, reason: `你目前已創辦「${run.company.name}」，每人同時只能專注經營一間主體企業。` };

  const cfg = getMarketConfig(gameData).companyConfig || {};
  const minAge = toNum(cfg.minFoundAge, 20);
  const sysFxFound = getCombinedSystemTraitBonuses(run, gameData);
  const ventureDiscount = clamp(toNum(sysFxFound.ventureCostDiscount, 0), 0, 0.5);
  const minMoney = Math.round(toNum(cfg.minFoundMoney, 200000) * (1 - ventureDiscount));
  const initCap = Math.round(toNum(cfg.initialCapital, 200000) * (1 - ventureDiscount));

  if (toNum(run.age, 6) < minAge) return { ok: false, reason: `須年滿 ${minAge} 歲才可註冊個人公司。` };
  if (toNum(run.money, 0) < minMoney) return { ok: false, reason: `創業啟動資金不足（需要 $${minMoney.toLocaleString()}）。` };

  const sector = getSectorDefs(gameData).find((s) => s.id === sectorId) || getSectorDefs(gameData)[0];
  if (!sector) return { ok: false, reason: '找不到所選創業賽道。' };

  let validCofounder = null;
  if (cofounderNpcId) {
    const npcSt = run.npcState?.[cofounderNpcId];
    const reqAff = toNum(cfg.cofounderMinAffection, 60);
    if (npcSt && npcSt.met && toNum(npcSt.affection) >= reqAff) {
      validCofounder = cofounderNpcId;
    }
  }

  const trimmedName = typeof name === 'string' && name.trim().length > 0
    ? name.trim().slice(0, 20)
    : (asArray(sector.defaultNames)[0] || `${sector.name}新創`);

  run.money = Math.max(0, Math.round(toNum(run.money) - initCap));
  const initialValuation = Math.round(initCap * (validCofounder ? 3.2 : 2.5));

  run.company = {
    id: `comp_${run.turn}_${Date.now()}`,
    name: trimmedName,
    sectorId: sector.id,
    linkedIndexId: sector.linkedIndexId || 'mkt_compute',
    foundedAge: Math.round(toNum(run.age, 20)),
    stage: 1,
    valuation: initialValuation,
    ownership: validCofounder ? 82 : 100,
    cashFlow: Math.round(initialValuation * toNum(sector.cashFlowRate, 0.03)),
    delegatedCeo: false,
    ipoCompleted: false,
    ipoAge: null,
    cofounderNpcId: validCofounder,
    successorChildId: null,
    neglectTurns: 0,
    totalDividends: 0,
    restructured: false,
  };

  if (isObj(run.chronicle)) {
    run.chronicle.companyFoundedAge = run.company.foundedAge;
  }
  const cofounderName = validCofounder
    ? asArray(gameData?.npcs).find((n) => n.id === validCofounder)?.name || validCofounder
    : null;
  pushLog(
    run,
    `【個人創業啟航】你注資 $${initCap.toLocaleString()} 創立「${trimmedName}」（${sector.name}）${cofounderName ? `，並邀請 ${cofounderName} 擔任聯合創辦人` : ''}！快把企業方塊放進時間背包加速成長吧。`,
    'gold'
  );
  pushChronicleHighlight(
    run,
    '🚀',
    `創立「${trimmedName}」`,
    `${sector.name}，種子估值 $${(initialValuation / 10000).toFixed(0)} 萬`
  );
  return { ok: true, company: run.company };
}

export function toggleDelegateCeo(run, gameData = null) {
  if (!isObj(run?.company)) return { ok: false, reason: '目前沒有經營中的個人企業。' };
  const cfg = getMarketConfig(gameData).companyConfig || {};
  const minStage = toNum(cfg.delegateCeoMinStage, 3);
  if (toNum(run.company.stage, 1) < minStage) {
    return { ok: false, reason: `需達第 ${minStage} 階段（獨角獸擴張）才可聘任職業經理人 CEO。` };
  }
  run.company.delegatedCeo = !run.company.delegatedCeo;
  pushLog(
    run,
    run.company.delegatedCeo
      ? `【企業授權】已為「${run.company.name}」聘請職業經理人 CEO，每回合支付 $${toNum(cfg.delegateCeoUpkeep, 450000).toLocaleString()} 薪酬，背包經營方塊縮減並免於荒廢。`
      : `【收回經營權】你重新親自出任「${run.company.name}」執行長。`,
    'system'
  );
  return { ok: true, delegatedCeo: run.company.delegatedCeo };
}

export function triggerCompanyIpo(run, meta, gameData = null) {
  if (!isObj(run?.company)) return { ok: false, reason: '目前沒有經營中的個人企業。' };
  const comp = run.company;
  if (comp.ipoCompleted) return { ok: false, reason: '本公司已完成主板掛牌 IPO。' };
  const cfg = getMarketConfig(gameData).companyConfig || {};
  const minStage = toNum(cfg.ipoMinStage, 3);
  const minVal = toNum(cfg.ipoMinValuation, 1000000000);
  if (toNum(comp.stage) < minStage || toNum(comp.valuation) < minVal) {
    return {
      ok: false,
      reason: `IPO 掛牌條件：企業達第 ${minStage} 階段且估值 ≥ $${(minVal / 1e8).toFixed(0)} 億（目前 $${(comp.valuation / 1e8).toFixed(2)} 億）。`,
    };
  }

  // IPO 掛牌溢價 +28%（含詞條估值加成），並釋出 10% 舊股套現進個人帳戶
  const sysFxIpo = getCombinedSystemTraitBonuses(run, gameData, meta);
  const ipoBonus = clamp(toNum(sysFxIpo.ipoValuationBonus, 0), 0, 0.5);
  comp.valuation = Math.round(comp.valuation * (1.28 + ipoBonus));
  const cashOutPct = Math.min(10, Math.max(0, comp.ownership - 51));
  const ipoCashOut = Math.round(comp.valuation * (cashOutPct / 100));
  comp.ownership = Number((comp.ownership - cashOutPct).toFixed(1));
  comp.ipoCompleted = true;
  comp.ipoAge = Math.round(toNum(run.age, 35));
  comp.stage = Math.max(4, comp.stage);
  comp.neglectTurns = 0;
  // 4B：IPO 後掛牌金融市場公開交易欄位
  comp.ipoListed = true;
  comp.ipoTicker = `MY-${String(comp.sectorId || 'CORP').replace(/^sec_/, '').slice(0, 4).toUpperCase()}`;
  comp.totalShares = 100000000;
  comp.sharePrice = Number(Math.max(1, comp.valuation / comp.totalShares).toFixed(2));
  comp.prevSharePrice = comp.sharePrice;
  comp.lastPriceChangePct = 28.0;
  comp.ipoOpsTurn = -1;

  run.money = Math.round(toNum(run.money) + ipoCashOut);
  run.worldlyScore = Math.round(toNum(run.worldlyScore) + 2500);
  run.mood = clamp(toNum(run.mood, 60) + 25, 0, 100);

  if (isObj(run.chronicle)) {
    run.chronicle.companyIpoAge = comp.ipoAge;
  }
  pushLog(
    run,
    `【敲鐘 IPO 上市！】「${comp.name}」於主板盛大掛牌，市值躍升至 $${(comp.valuation / 1e8).toFixed(1)} 億！釋股套現入帳 $${ipoCashOut.toLocaleString()}，世俗分 +2,500！`,
    'gold'
  );
  pushChronicleHighlight(
    run,
    '🔔',
    `「${comp.name}」主板 IPO 敲鐘`,
    `市值 $${(comp.valuation / 1e8).toFixed(1)} 億，套現 $${(ipoCashOut / 1e8).toFixed(2)} 億`
  );
  return { ok: true, company: comp, ipoCashOut, valuation: comp.valuation };
}

/* ------------------------------------------------------------------ */
/* 4B：IPO 上市公司公開市場資本運作（增資擴張／回購護盤／高位減持套現）    */
/* ------------------------------------------------------------------ */

function ensureListedFields(comp) {
  if (!isObj(comp) || !comp.ipoCompleted) return false;
  comp.ipoListed = true;
  if (!comp.ipoTicker) {
    comp.ipoTicker = `MY-${String(comp.sectorId || 'CORP').replace(/^sec_/, '').slice(0, 4).toUpperCase()}`;
  }
  if (!toNum(comp.totalShares)) comp.totalShares = 100000000;
  if (!toNum(comp.sharePrice)) {
    comp.sharePrice = Number(Math.max(1, toNum(comp.valuation) / comp.totalShares).toFixed(2));
  }
  if (!toNum(comp.prevSharePrice)) comp.prevSharePrice = comp.sharePrice;
  return true;
}

export function companySecondaryOffering(run, gameData = null) {
  if (!isObj(run?.company) || !run.company.ipoCompleted) {
    return { ok: false, reason: '需先完成主板 IPO 上市方可進行增資擴張。' };
  }
  const comp = run.company;
  ensureListedFields(comp);
  if (toNum(comp.ipoOpsTurn, -1) === toNum(run.turn)) {
    return { ok: false, reason: '本回合已執行過上市公司資本運作，請下回合再操作。' };
  }
  if (toNum(comp.ownership) < 25) {
    return { ok: false, reason: '個人持股已低於 25%，為保住控制權無法再度稀釋增資。' };
  }
  const dilutePct = 8;
  const raisedCash = Math.round(toNum(comp.valuation) * (dilutePct / 100) * 0.96);
  comp.ownership = Number(Math.max(15, toNum(comp.ownership) - dilutePct).toFixed(1));
  // 增資入帳並擴張產能估值 +12%
  comp.valuation = Math.round(toNum(comp.valuation) * 1.12);
  comp.prevSharePrice = comp.sharePrice;
  comp.sharePrice = Number(Math.max(1, comp.valuation / comp.totalShares).toFixed(2));
  comp.lastPriceChangePct = Number((((comp.sharePrice - comp.prevSharePrice) / Math.max(0.01, comp.prevSharePrice)) * 100).toFixed(1));
  comp.ipoOpsTurn = toNum(run.turn);
  run.money = Math.round(toNum(run.money) + raisedCash);
  pushLog(
    run,
    `【上市公司增資擴張】「${comp.name}」（${comp.ipoTicker}）定向增發稀釋 ${dilutePct}% 持股，募資 +$${raisedCash.toLocaleString()} 並推升公司估值至 $${(comp.valuation / 1e8).toFixed(1)} 億！`,
    'gold'
  );
  return { ok: true, action: 'secondary_offering', raisedCash, ownership: comp.ownership, valuation: comp.valuation, sharePrice: comp.sharePrice };
}

export function companyShareBuyback(run, gameData = null) {
  if (!isObj(run?.company) || !run.company.ipoCompleted) {
    return { ok: false, reason: '需先完成主板 IPO 上市方可回購護盤。' };
  }
  const comp = run.company;
  ensureListedFields(comp);
  if (toNum(comp.ipoOpsTurn, -1) === toNum(run.turn)) {
    return { ok: false, reason: '本回合已執行過上市公司資本運作，請下回合再操作。' };
  }
  if (toNum(comp.ownership) >= 92) {
    return { ok: false, reason: '目前持股已逼近上限，無需再回購流通股。' };
  }
  const buyPct = Math.min(6, 95 - toNum(comp.ownership));
  const buyCost = Math.round(toNum(comp.valuation) * (buyPct / 100));
  if (toNum(run.money) < buyCost) {
    return { ok: false, reason: `回購 ${buyPct}% 流通股需要現金 $${buyCost.toLocaleString()}。` };
  }
  run.money = Math.max(0, Math.round(toNum(run.money) - buyCost));
  comp.ownership = Number(Math.min(95, toNum(comp.ownership) + buyPct).toFixed(1));
  // 回購護盤強勢提振市場信心：股價與估值 +14%
  comp.valuation = Math.round(toNum(comp.valuation) * 1.14);
  comp.prevSharePrice = comp.sharePrice;
  comp.sharePrice = Number(Math.max(1, comp.valuation / comp.totalShares).toFixed(2));
  comp.lastPriceChangePct = Number((((comp.sharePrice - comp.prevSharePrice) / Math.max(0.01, comp.prevSharePrice)) * 100).toFixed(1));
  comp.ipoOpsTurn = toNum(run.turn);
  run.worldlyScore = Math.round(toNum(run.worldlyScore) + 350);
  pushLog(
    run,
    `【上市公司回購護盤】斥資 $${buyCost.toLocaleString()} 回購「${comp.name}」${buyPct}% 股份，股價跳漲至 $${comp.sharePrice}（+14%），世俗分 +350！`,
    'gold'
  );
  return { ok: true, action: 'buyback', buyCost, buyPct, ownership: comp.ownership, valuation: comp.valuation, sharePrice: comp.sharePrice };
}

export function companySellStake(run, pct = 10, gameData = null) {
  if (!isObj(run?.company) || !run.company.ipoCompleted) {
    return { ok: false, reason: '需先完成主板 IPO 上市方可高位減持套現。' };
  }
  const comp = run.company;
  ensureListedFields(comp);
  if (toNum(comp.ipoOpsTurn, -1) === toNum(run.turn)) {
    return { ok: false, reason: '本回合已執行過上市公司資本運作，請下回合再操作。' };
  }
  const sellPct = clamp(Math.round(toNum(pct, 10)), 5, 20);
  if (toNum(comp.ownership) - sellPct < 10) {
    return { ok: false, reason: '為維持創辦人董事席位，減持後持股不得低於 10%。' };
  }
  const proceeds = Math.round(toNum(comp.valuation) * (sellPct / 100) * 0.97);
  comp.ownership = Number((toNum(comp.ownership) - sellPct).toFixed(1));
  // 大宗減持帶來小幅短期賣壓 -4%
  comp.valuation = Math.max(100000, Math.round(toNum(comp.valuation) * 0.96));
  comp.prevSharePrice = comp.sharePrice;
  comp.sharePrice = Number(Math.max(1, comp.valuation / comp.totalShares).toFixed(2));
  comp.lastPriceChangePct = Number((((comp.sharePrice - comp.prevSharePrice) / Math.max(0.01, comp.prevSharePrice)) * 100).toFixed(1));
  comp.ipoOpsTurn = toNum(run.turn);
  run.money = Math.round(toNum(run.money) + proceeds);
  pushLog(
    run,
    `【高位減持套現】於公開市場大宗減持「${comp.name}」${sellPct}% 持股，即時落袋現金 +$${proceeds.toLocaleString()}（剩餘持股 ${comp.ownership}%）。`,
    'gold'
  );
  return { ok: true, action: 'sell_stake', sellPct, proceeds, ownership: comp.ownership, valuation: comp.valuation, sharePrice: comp.sharePrice };
}

export function getNextTurnMarketSignals(run, gameData = null) {
  const relicFx = getEquippedRelicEffects(run, gameData);
  if (!relicFx.marketNextTurnSignal) return [];
  const cfg = getMarketConfig(gameData);
  const impacts = isObj(cfg.historyEventImpacts) ? cfg.historyEventImpacts : {};
  const events = asArray(gameData?.events);
  const nextAge = toNum(run?.age, 18) + 0.5;
  const mkt = ensureMarketState(run, gameData);

  return getIndexDefs(gameData).map((def) => {
    let upcomingShock = 0;
    let shockTitle = '';
    for (const ev of events) {
      if (!ev || ev.type !== 'history') continue;
      const trig = toNum(ev.triggerAge, -999);
      if (trig >= toNum(run?.age, 18) && trig <= nextAge + 1.2) {
        const imp = impacts[ev.id];
        if (imp && imp.indexId === def.id) {
          upcomingShock += toNum(imp.shockPct, 0);
          shockTitle = ev.title;
        }
      }
    }
    const idxSt = mkt.indices[def.id] || { price: 100, prevPrice: 100 };
    const recentPct = (idxSt.price - idxSt.prevPrice) / Math.max(1, idxSt.prevPrice);
    const bias = toNum(def.driftPerTurn, 0.025) + upcomingShock - recentPct * 0.15;
    const signal = bias >= 0.05 ? 'strong_bull' : bias >= 0.01 ? 'bull' : bias <= -0.04 ? 'bear' : 'neutral';
    const signalLabel =
      signal === 'strong_bull' ? '🔥 強勢多頭訊號' : signal === 'bull' ? '📈 偏多震盪' : signal === 'bear' ? '⚠️ 走弱警訊' : '⚖️ 橫盤整理';
    return {
      indexId: def.id,
      shortName: def.shortName,
      signal,
      signalLabel,
      note: shockTitle ? `羅盤感應到「${shockTitle}」潮汐衝擊` : `動能偏${bias >= 0 ? '多' : '空'}（預測傾向 ${(bias * 100).toFixed(1)}%）`,
    };
  });
}

export function sellCompany(run, meta, gameData = null) {
  if (!isObj(run?.company)) return { ok: false, reason: '目前沒有可出售的個人企業。' };
  const comp = run.company;
  const sysFxSellComp = getCombinedSystemTraitBonuses(run, gameData, meta);
  const ipoBonus = clamp(toNum(sysFxSellComp.ipoValuationBonus, 0), 0, 0.5);
  const buyoutProceeds = Math.round(comp.valuation * (comp.ownership / 100) * (0.92 + ipoBonus * 0.6));
  const soldName = comp.name;
  run.money = Math.round(toNum(run.money) + buyoutProceeds);
  run.worldlyScore = Math.round(toNum(run.worldlyScore) + (comp.stage >= 3 ? 1200 : 300));
  run.company = null;

  pushLog(
    run,
    `【併購套現離場】你將「${soldName}」全數持股出售予跨國買家，實拿現金 $${buyoutProceeds.toLocaleString()}！`,
    'gold'
  );
  pushChronicleHighlight(
    run,
    '💼',
    `高價併購出售「${soldName}」`,
    `套現 $${(buyoutProceeds / 10000).toFixed(0)} 萬功成身退`
  );
  return { ok: true, soldName, buyoutProceeds };
}

export function assignCompanySuccessor(run, childId, gameData = null) {
  if (!isObj(run?.company)) return { ok: false, reason: '目前沒有經營中的個人企業。' };
  const child = asArray(run.children).find((c) => c && c.id === childId);
  if (!child) return { ok: false, reason: '找不到指定子女。' };
  if (toNum(child.age) < 18) return { ok: false, reason: `${child.name} 尚未成年（需滿 18 歲才能接掌企業）。` };
  if (toNum(child.bond) < 70) return { ok: false, reason: `與 ${child.name} 的親密度不足（需 ≥ 70）。` };

  run.company.successorChildId = child.id;
  run.company.delegatedCeo = true;
  run.company.neglectTurns = 0;
  child.familyOfficeSeat = true;

  pushLog(
    run,
    `【世代交替・子女接班】${child.name} 正式接任「${run.company.name}」掌舵人！企業免受荒廢且每回合家族分紅提升至 165%！`,
    'gold'
  );
  pushChronicleHighlight(
    run,
    '👑',
    `${child.name} 接班「${run.company.name}」`,
    '跨世代實業傳承完成'
  );
  return { ok: true, successorChildId: child.id, childName: child.name };
}

/* ------------------------------------------------------------------ */
/* 每回合推進：4 大指數走勢、浪潮衝擊、股息與個人企業估值成長              */
/* ------------------------------------------------------------------ */

export function advanceMarketAndCompanyTurn(run, meta, gameData = null, evaluation = null) {
  const mkt = ensureMarketState(run, gameData);
  const cfg = getMarketConfig(gameData);
  const maxHist = toNum(cfg.maxHistoryLength, 16);
  const impacts = isObj(cfg.historyEventImpacts) ? cfg.historyEventImpacts : {};
  const events = asArray(gameData?.events);
  const curAge = toNum(run?.age, 6);
  // 需求一：35–54 歲改為 1 年/回合（原 2 年/回合密度翻倍），市場漂移、波動、股息與企業成長等比校準以防資產翻倍過快
  const isMidlife = curAge >= 35 && curAge < 55;
  const midlifeLinear = isMidlife ? 0.5 : 1;
  const scaleCompRate = (r) => {
    if (!isMidlife) return r;
    if (r > 0) return Math.sqrt(1 + r) - 1;
    if (r < 0) return r * 0.5;
    return 0;
  };

  // 檢查本年齡是否有對應歷史浪潮衝擊市場
  const ageShocks = {};
  for (const ev of events) {
    if (!ev || ev.type !== 'history') continue;
    const trig = toNum(ev.triggerAge, -999);
    if (Math.abs(trig - curAge) < 0.6) {
      const imp = impacts[ev.id];
      if (imp && imp.indexId) {
        ageShocks[imp.indexId] = (ageShocks[imp.indexId] || 0) + toNum(imp.shockPct, 0);
      }
    }
  }

  let marketDividendTotal = 0;
  let crashShieldRebate = 0;
  const investLvMarket = clamp(toNum(run?.skills?.invest, 0), 0, 100);
  const crashShieldRatio = clamp(
    asArray(gameData?.skillMastery?.perks?.invest).reduce(
      (sum, p) => (p && investLvMarket >= toNum(p.level) ? sum + toNum(p.effects?.marketCrashShield) : sum),
      0
    ),
    0,
    0.75
  );
  const indexMovers = [];

  for (const def of getIndexDefs(gameData)) {
    const idxSt = mkt.indices[def.id];
    if (!idxSt) continue;
    const prev = idxSt.price;
    const drift = toNum(def.driftPerTurn, 0.025) * midlifeLinear;
    const vol = toNum(def.volatility, 0.12) * (isMidlife ? Math.SQRT1_2 : 1);
    // 結合微小均值回歸與常態化隨機波動，避免指數無限發散或跌穿地板
    const rand = (Math.random() - 0.48) * 2 * vol;
    const shock = toNum(ageShocks[def.id], 0);
    const pctChange = clamp(drift + rand + shock, -0.45, 0.65);
    const nextPrice = Number(
      clamp(prev * (1 + pctChange), toNum(def.minPrice, 20), toNum(def.maxPrice, 12000)).toFixed(2)
    );
    idxSt.prevPrice = prev;
    idxSt.price = nextPrice;
    idxSt.history = [...asArray(idxSt.history), nextPrice].slice(-maxHist);

    indexMovers.push({
      id: def.id,
      shortName: def.shortName,
      prev,
      price: nextPrice,
      pct: Number((((nextPrice - prev) / Math.max(1, prev)) * 100).toFixed(1)),
      shock,
    });

    // 多單現金股息（18 歲後）與全球資本神諭暴跌自動避險對沖
    const pos = mkt.positions[def.id];
    if (pos && toNum(pos.shares) > 0) {
      const div = Math.round(pos.shares * nextPrice * toNum(def.dividendYield, 0.008) * midlifeLinear);
      if (div > 0) {
        marketDividendTotal += div;
      }
      if (crashShieldRatio > 0 && nextPrice < prev && (nextPrice - prev) / Math.max(1, prev) <= -0.1) {
        const dropLoss = pos.shares * (prev - nextPrice);
        const rebate = Math.round(dropLoss * crashShieldRatio);
        if (rebate > 0) crashShieldRebate += rebate;
      }
    }
  }

  if (crashShieldRebate > 0) {
    run.money = Math.round(toNum(run.money) + crashShieldRebate);
    pushLog(
      run,
      `【全球資本神諭・自動避險對沖】持倉指數單回合暴跌，預設衍生品對沖即時回補現金 +$${crashShieldRebate.toLocaleString()}！`,
      'gold'
    );
  }

  if (marketDividendTotal > 0) {
    const hasAtlantisCompass = asArray(run?.expedition?.equippedRelics).includes('relic_atlantis_compass');
    const sysFxDiv = getCombinedSystemTraitBonuses(run, gameData, meta);
    const divBoost = 1 + (hasAtlantisCompass ? 0.15 : 0) + Math.max(0, toNum(sysFxDiv.investReturnBonus));
    if (divBoost > 1) {
      marketDividendTotal = Math.round(marketDividendTotal * divBoost);
    }
    run.money = Math.round(toNum(run.money) + marketDividendTotal);
    mkt.totalDividend = Math.round(toNum(mkt.totalDividend) + marketDividendTotal);
    pushLog(run, `【交易所配息】持有指數基金本回合入帳現金股息 +$${marketDividendTotal.toLocaleString()}。`, 'system');
  }

  // 更新前世先知浪潮預警清單
  mkt.oracleAlerts = getOracleMarketAlerts(run, meta, gameData);

  // 推進個人創業企業
  let companyReport = null;
  if (isObj(run.company)) {
    const comp = run.company;
    const compCfg = cfg.companyConfig || {};
    const sector = getSectorDefs(gameData).find((s) => s.id === comp.sectorId);
    const stages = getCompanyStageDefs(gameData);
    const stMeta = getCompanyStageMeta(comp.stage, gameData);

    // 判斷本回合是否有把「企業方塊」放進背包，以及是否接通 NPC 插頭
    const placed = asArray(run.backpack?.placedBlocks);
    const companyBlock = placed.find((b) => b && (b.isCompanyBlock || b.activityId === 'company_block_hq'));
    const wasPlaced = Boolean(companyBlock);
    const hadSynergy = Boolean(
      companyBlock &&
      asArray(evaluation?.activeLinks).some((l) => l && l.actInstanceId === companyBlock.instanceId)
    );

    const hasWorkAutoManage = asArray(gameData?.skillMastery?.perks?.work).some(
      (p) => p && toNum(run.skills?.work) >= toNum(p.level) && p.effects?.autoManageCompany === true
    );

    // 若聘任 CEO，扣除本回合職業經理人年薪（現金不足時暫停授權；商業帝國總舵手免額外年薪）
    if (comp.delegatedCeo && !comp.successorChildId && comp.stage < 5 && !hasWorkAutoManage) {
      const upkeep = Math.round(toNum(compCfg.delegateCeoUpkeep, 450000) * midlifeLinear);
      if (toNum(run.money) >= upkeep) {
        run.money = Math.round(toNum(run.money) - upkeep);
      } else {
        comp.delegatedCeo = false;
        pushLog(run, `【企業提醒】現金不足以支付職業經理人薪資，已暫時收回「${comp.name}」經營權。`, 'warning');
      }
    }

    // 荒廢檢查（Stage 5 跨國控股／已聘 CEO／已指定子女接班／work Lv.90 商業帝國總舵手不荒廢）
    if (wasPlaced || comp.delegatedCeo || comp.successorChildId || comp.stage >= 5 || hasWorkAutoManage) {
      comp.neglectTurns = 0;
    } else {
      comp.neglectTurns = toNum(comp.neglectTurns) + 1;
    }

    // 計算本回合估值成長率
    const baseGrowth = toNum(sector?.baseGrowthRate, 0.18);
    const primarySkillLv = clamp(toNum(run.skills?.[sector?.primarySkill || 'work'], 0), 0, 100);
    const skillBonus = primarySkillLv * 0.004; // Lv.100 => +40%
    const basePlacedBonus = toNum(compCfg.backpackPlacedGrowthBonus, 0.32);
    const placedBonus = wasPlaced ? basePlacedBonus : (hasWorkAutoManage ? Number((basePlacedBonus * 0.75).toFixed(4)) : 0);
    const synergyBonus = hadSynergy ? toNum(compCfg.backpackSynergyBonus, 0.30) : 0;
    const cofounderBonus = comp.cofounderNpcId ? toNum(compCfg.cofounderGrowthBonus, 0.25) : 0;

    // 連動大盤指數漲跌幅（佔 35% 係數）
    const linkedMover = indexMovers.find((m) => m.id === comp.linkedIndexId);
    const marketPull = linkedMover ? (linkedMover.pct / 100) * 0.35 : 0;

    // 挑戰契約「商海爭霸」加成
    const activeChallenges = asArray(run.originConfig?.challengeIds);
    const founderRushMult = activeChallenges.includes('chal_founder_rush') ? 1.35 : 1;
    const sysFxComp = getCombinedSystemTraitBonuses(run, gameData, meta);
    const traitGrowthBonus =
      toNum(getAwakenedTraitModifiers(run, gameData).companyGrowthBonus, 0) +
      clamp(toNum(sysFxComp.companyGrowthBonus, 0), 0, 0.85);
    // 4B：樓蘭星盤殘片（+35%）與瑪雅石碑（+15%）跨系統企業研發加速
    const relicCompFx = getEquippedRelicEffects(run, gameData);
    const relicRdBonus = clamp(toNum(relicCompFx.enterpriseRdBonus, 0), 0, 0.6);

    let growthRate = (baseGrowth + skillBonus + placedBonus + synergyBonus + cofounderBonus + marketPull + traitGrowthBonus + relicRdBonus) * founderRushMult;
    if (comp.neglectTurns > 0) {
      growthRate = -toNum(compCfg.neglectDecayPerTurn, 0.08) * comp.neglectTurns;
    }
    // 高階段自然降速避免天文數字爆表
    if (comp.stage === 4) growthRate *= 0.65;
    if (comp.stage >= 5) growthRate *= 0.38;
    growthRate = scaleCompRate(growthRate);
    growthRate = clamp(growthRate, -0.25, 1.15);

    const prevVal = comp.valuation;
    comp.valuation = Math.max(100000, Math.min(800000000000, Math.round(prevVal * (1 + growthRate))));
    if (comp.ipoCompleted) {
      ensureListedFields(comp);
      comp.prevSharePrice = comp.sharePrice;
      comp.sharePrice = Number(Math.max(1, comp.valuation / comp.totalShares).toFixed(2));
      comp.lastPriceChangePct = Number((((comp.sharePrice - comp.prevSharePrice) / Math.max(0.01, comp.prevSharePrice)) * 100).toFixed(1));
    }

    // 自動晉級階段（Stage 4 需透過 IPO 敲鐘，或估值突破 $500 億直登跨國控股帝國）
    const prevStage = comp.stage;
    for (const sDef of stages) {
      if (sDef.stage === 4 && !comp.ipoCompleted) continue;
      if (comp.valuation >= toNum(sDef.minValuation, 0) && sDef.stage > comp.stage) {
        if (sDef.stage === 5 && !comp.ipoCompleted) continue;
        comp.stage = sDef.stage;
      }
    }
    if (comp.stage > prevStage) {
      const nextStMeta = getCompanyStageMeta(comp.stage, gameData);
      pushLog(run, `【企業晉級！】「${comp.name}」邁入「${nextStMeta.label}」，最新估值 $${(comp.valuation / 1e8).toFixed(2)} 億！`, 'gold');
      if (comp.stage === 5) {
        pushChronicleHighlight(run, '🌐', `「${comp.name}」晉升跨國控股帝國`, '全面自動化營運，不再佔用個人背包格數');
      }
    }

    // 連續 5 回合荒廢 → 重整縮編（保底留 35% 殘值，絕不軟鎖）
    const maxNeglect = toNum(compCfg.maxNeglectTurnsBeforeRestructure, 5);
    if (comp.neglectTurns >= maxNeglect) {
      comp.valuation = Math.max(200000, Math.round(comp.valuation * 0.55));
      comp.neglectTurns = 0;
      comp.restructured = true;
      pushLog(run, `【企業重整預警】「${comp.name}」因長期未投入經營被迫縮編重整，估值下修至 $${(comp.valuation / 10000).toFixed(0)} 萬。`, 'warning');
    }

    // 企業年度現金流分紅入帳（依持股比例 × 階段係數 × 子女接班加成）
    const cashRate = toNum(sector?.cashFlowRate, 0.03);
    const succMult = comp.successorChildId ? toNum(compCfg.childSuccessorDividendMult, 1.65) : 1;
    const vitalPen = getActiveVitalPenalties(run, gameData);
    const rawDividend =
      comp.valuation *
      cashRate *
      toNum(stMeta.dividendMult, 1) *
      (comp.ownership / 100) *
      succMult *
      toNum(vitalPen.cashflowMult, 1) *
      midlifeLinear;
    const dividend = Math.max(0, Math.round(rawDividend));
    comp.cashFlow = dividend;
    if (dividend > 0) {
      run.money = Math.round(toNum(run.money) + dividend);
      comp.totalDividends = Math.round(toNum(comp.totalDividends) + dividend);
      const worldlyGain = Math.round(toNum(stMeta.worldlyPerTurn, 40) * (wasPlaced || comp.delegatedCeo || comp.stage >= 5 ? 1 : 0.4) * midlifeLinear);
      run.worldlyScore = Math.round(toNum(run.worldlyScore) + worldlyGain);
      pushLog(
        run,
        `【企業分紅】「${comp.name}」（${getCompanyStageMeta(comp.stage, gameData).label}）分派現金紅利 +$${dividend.toLocaleString()}，估值 ${growthRate >= 0 ? '▲' : '▼'}${Math.abs(growthRate * 100).toFixed(1)}%。`,
        growthRate >= 0 ? 'system' : 'warning'
      );
    }

    companyReport = {
      name: comp.name,
      stage: comp.stage,
      prevVal,
      valuation: comp.valuation,
      growthPct: Number((growthRate * 100).toFixed(1)),
      dividend,
      wasPlaced,
      hadSynergy,
    };
  }

  return {
    indexMovers,
    marketDividendTotal,
    oracleAlerts: mkt.oracleAlerts,
    companyReport,
  };
}

/* ------------------------------------------------------------------ */
/* UI 與自動化測試讀取彙整                                              */
/* ------------------------------------------------------------------ */

export function getMarketAndCompanySummary(run, meta, gameData = null) {
  const mkt = ensureMarketState(run, gameData);
  const portfolio = computeMarketPortfolioValue(run, gameData);
  const feeRate = getTradeFeeRate(run, gameData);
  const unlocked = isMarketUnlocked(run, gameData);
  const shortUnlocked = isShortUnlocked(run, gameData);
  const alerts = getOracleMarketAlerts(run, meta, gameData);
  mkt.oracleAlerts = alerts;

  const indices = getIndexDefs(gameData).map((def) => {
    const st = mkt.indices[def.id] || { price: 100, prevPrice: 100, history: [100] };
    const pos = mkt.positions[def.id] || null;
    const sh = mkt.shorts[def.id] || null;
    const pctChange = Number((((st.price - st.prevPrice) / Math.max(1, st.prevPrice)) * 100).toFixed(1));
    const longValue = pos ? Math.round(pos.shares * st.price) : 0;
    const longPnl = pos ? Math.round(pos.shares * (st.price - pos.avgCost)) : 0;
    const shortEquity = sh ? Math.max(0, Math.round(sh.margin + (sh.entryPrice - st.price) * sh.shares)) : 0;
    const shortPnl = sh ? Math.round(shortEquity - sh.margin) : 0;
    return {
      ...def,
      price: st.price,
      prevPrice: st.prevPrice,
      pctChange,
      history: st.history,
      position: pos ? { ...pos, marketValue: longValue, pnl: longPnl } : null,
      short: sh ? { ...sh, equity: shortEquity, pnl: shortPnl } : null,
      alerts: alerts.filter((a) => a.indexId === def.id),
    };
  });

  const comp = run?.company || null;
  const compCfg = getMarketConfig(gameData).companyConfig || {};
  const sectors = getSectorDefs(gameData);
  let companySummary = null;
  if (comp) {
    const sector = sectors.find((s) => s.id === comp.sectorId) || null;
    const stageMeta = getCompanyStageMeta(comp.stage, gameData);
    const canIpo = !comp.ipoCompleted && comp.stage >= toNum(compCfg.ipoMinStage, 3) && comp.valuation >= toNum(compCfg.ipoMinValuation, 1e9);
    const canDelegate = comp.stage >= toNum(compCfg.delegateCeoMinStage, 3) && comp.stage < 5;
    const eligibleSuccessors = asArray(run.children).filter((c) => c && toNum(c.age) >= 18 && toNum(c.bond) >= 70);
    companySummary = {
      ...comp,
      sectorName: sector?.name || '個人企業',
      sectorColor: sector?.color || '#f59e0b',
      stageLabel: stageMeta.label,
      equityValue: computeCompanyEquityValue(run),
      canIpo,
      canDelegate,
      delegateUpkeep: toNum(compCfg.delegateCeoUpkeep, 450000),
      eligibleSuccessors,
      blockDef: getCompanyBackpackBlockDef(run, gameData),
      ipoTicker: comp.ipoCompleted ? (comp.ipoTicker || `MY-${String(comp.sectorId || 'CORP').replace(/^sec_/, '').slice(0, 4).toUpperCase()}`) : null,
      sharePrice: comp.ipoCompleted ? Number(Math.max(1, toNum(comp.sharePrice, comp.valuation / 100000000)).toFixed(2)) : null,
      lastPriceChangePct: comp.ipoCompleted ? toNum(comp.lastPriceChangePct, 0) : 0,
      canRunIpoOp: Boolean(comp.ipoCompleted && toNum(comp.ipoOpsTurn, -1) !== toNum(run.turn)),
    };
  }

  const eligibleCofounders = asArray(gameData?.npcs)
    .filter((n) => n && run?.npcState?.[n.id]?.met && toNum(run.npcState[n.id].affection) >= toNum(compCfg.cofounderMinAffection, 60))
    .map((n) => ({ id: n.id, name: n.name, affection: toNum(run.npcState[n.id].affection) }));

  return {
    unlocked,
    shortUnlocked,
    feeRate,
    feeRateText: `${(feeRate * 100).toFixed(2)}%`,
    indices,
    portfolio,
    realizedPnl: toNum(mkt.realizedPnl),
    totalDividend: toNum(mkt.totalDividend),
    tradeCount: toNum(mkt.tradeCount),
    oracleAlerts: alerts,
    compassSignals: getNextTurnMarketSignals(run, gameData),
    netWorth: computeNetWorth(run, gameData),
    company: companySummary,
    canFoundCompany: !comp && toNum(run?.age, 6) >= toNum(compCfg.minFoundAge, 20) && toNum(run?.money, 0) >= toNum(compCfg.minFoundMoney, 200000),
    minFoundAge: toNum(compCfg.minFoundAge, 20),
    minFoundMoney: toNum(compCfg.minFoundMoney, 200000),
    sectors,
    eligibleCofounders,
  };
}
