/**
 * wealth.js — 擇業分叉、家族辦公室、伴侶合夥席位(#05)、奢侈品收藏、名人交流、世界線專案與 NPC 借用詞條
 * Pure ES6 module. Zero DOM access.
 */

import { saveMeta, saveRun } from './state.js';
import { populateMandatoryBlocks, outsourceMandatoryBlock } from './backpack.js';
import { getStatCaps, getLuxuryVitalsBonuses, getActiveBorrowedTraitEffects, getCombinedSystemTraitBonuses } from './vitals.js';

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const toNum = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};
const asArray = (v) => (Array.isArray(v) ? v : []);

export const PARTNER_SEAT_UNLOCK_AGE = 40;
export const PARTNER_SEAT_IDS = ['cio', 'cho', 'cco'];
export const HIGH_WEALTH_THRESHOLD = 1e8; // 破億啟動高資產治理機制
const FINANCE_STAFF_IDS = ['staff_cio', 'staff_quant_lab', 'staff_ma_bankers', 'staff_sovereign_fund'];

/**
 * 需求一：35–54 歲中年守成期改為 1 年/回合（相較原 2 年/回合密度翻倍）。
 * 以等價複利公式 (1 + r_mid)^2 = 1 + r_old 校準報酬率，確保跨年資產翻倍速度不變快一倍。
 */
function scaleRateForMidlife(rate, age) {
  const a = toNum(age);
  if (a >= 35 && a < 55) {
    if (rate > 0) return Math.sqrt(1 + rate) - 1;
    if (rate < 0) return rate * 0.5;
  }
  return rate;
}

function makeRectShape(rows, cols) {
  return Array.from({ length: rows }, () => Array.from({ length: cols }, () => 1));
}

/**
 * 方案 3：取得破億後的高資產治理檔案（所需方塊尺寸、幕僚 Carry 利潤分成、伴侶協管與預估翻倍年數）
 */
export function getHighWealthGovernanceProfile(run, gameData, evaluation = null) {
  const w = ensureWealthState(run);
  const cash = Math.max(0, toNum(run?.money));
  if (!w || cash < HIGH_WEALTH_THRESHOLD) {
    return {
      active: false,
      threshold: HIGH_WEALTH_THRESHOLD,
      tierKey: 'under_100m',
      tierLabel: '破億前自由成長期',
      baseCells: 0,
      effectiveCells: 0,
      shape: [],
      financeStaffCount: 0,
      carryRate: 0,
      carryPct: 0,
      blockPlaced: false,
      partnerAssisted: false,
      estimatedNetRatePerTurn: 0,
      estimatedDoubleYears: null,
    };
  }

  // 基礎格數隨資產階級擴大（百億～千億約佔 7×7 背包一半）
  let tierKey = 'tier_100m';
  let tierLabel = '億萬資產（1億～10億）';
  let baseDims = [2, 3]; // 6 格
  if (cash >= 1e11) {
    tierKey = 'tier_100b';
    tierLabel = '千億帝國（1,000億以上）';
    baseDims = [4, 6]; // 24 格（約 49% 背包）
  } else if (cash >= 1e10) {
    tierKey = 'tier_10b';
    tierLabel = '百億財閥（100億～1,000億）';
    baseDims = [4, 5]; // 20 格（約 41% 背包）
  } else if (cash >= 1e9) {
    tierKey = 'tier_1b';
    tierLabel = '十億家族（10億～100億）';
    baseDims = [3, 4]; // 12 格（約 25% 背包）
  }
  const baseCells = baseDims[0] * baseDims[1];

  // 統計已聘金融幕僚的利潤分成（Carry）與縮減格數
  const hiredFinanceStaff = FINANCE_STAFF_IDS.filter((id) => w.staffIds.includes(id));
  let rawCarry = 0;
  for (const sId of hiredFinanceStaff) {
    const def = findWealthItem(gameData, 'staff', sId);
    rawCarry += toNum(def?.carryRate) || (sId === 'staff_cio' ? 0.16 : 0.08);
  }
  // 幕僚總 Carry 落在 16%～36%
  const carryRate = Number(Math.min(0.36, rawCarry).toFixed(3));

  // 幕僚越多，需要親自投入的治理方塊越小（最多縮減約一半！）
  const staffCount = hiredFinanceStaff.length;
  let effDims = baseDims;
  if (staffCount >= 3) {
    if (tierKey === 'tier_100b') effDims = [3, 4]; // 24 -> 12 格
    else if (tierKey === 'tier_10b') effDims = [2, 5]; // 20 -> 10 格
    else if (tierKey === 'tier_1b') effDims = [2, 3]; // 12 -> 6 格
    else effDims = [2, 2]; // 6 -> 4 格
  } else if (staffCount === 2) {
    if (tierKey === 'tier_100b') effDims = [3, 5]; // 24 -> 15 格
    else if (tierKey === 'tier_10b') effDims = [3, 4]; // 20 -> 12 格
    else if (tierKey === 'tier_1b') effDims = [2, 4]; // 12 -> 8 格
    else effDims = [2, 2]; // 6 -> 4 格
  } else if (staffCount === 1) {
    if (tierKey === 'tier_100b') effDims = [3, 6]; // 24 -> 18 格
    else if (tierKey === 'tier_10b') effDims = [3, 5]; // 20 -> 15 格
    else if (tierKey === 'tier_1b') effDims = [3, 3]; // 12 -> 9 格
    else effDims = [2, 2]; // 6 -> 4 格
  }
  const shape = makeRectShape(effDims[0], effDims[1]);
  const effectiveCells = effDims[0] * effDims[1];

  // 檢查本回合是否放置「財富治理方塊」與是否接通伴侶／合夥人插頭
  const placed = asArray(run.backpack?.placedBlocks);
  const govBlock = placed.find((b) => b && (b.isWealthGovBlock || b.activityId === 'wealth_gov_block'));
  const blockPlaced = Boolean(govBlock);
  const linkedToGov = Boolean(
    govBlock &&
    asArray(evaluation?.activeLinks).some((l) => l && l.actInstanceId === govBlock.instanceId)
  );
  const spouseId = run?.marriage?.stage === 'married' ? run.marriage.spouseId : null;
  const spouseLinked = Boolean(
    govBlock &&
    spouseId &&
    asArray(evaluation?.activeLinks).some((l) => l && l.actInstanceId === govBlock.instanceId && l.npcId === spouseId)
  );
  const partnerCioAssigned = Boolean(w.partnerSeats?.cio);
  const partnerAssisted = linkedToGov || spouseLinked || partnerCioAssigned;

  // 預估正常發揮（1.0x）的每回合淨報酬率與翻倍年數
  const investLv = Math.min(100, Math.max(0, toNum(run.skills?.invest)));
  const workLv = Math.min(100, Math.max(0, toNum(run.skills?.work)));
  const skillRate = (investLv * 0.6 + workLv * 0.4) * 0.00028; // Lv.100 => +2.8%
  const autoGovernWealth = asArray(gameData?.skillMastery?.perks?.work).some(
    (p) => p && workLv >= toNum(p.level) && p.effects?.autoGovernWealth === true
  );
  const hasInvestAutoCompound = asArray(gameData?.skillMastery?.perks?.invest).some(
    (p) => p && investLv >= toNum(p.level) && toNum(p.effects?.autoCashCompoundRate) > 0
  );
  let estNet = -0.012;
  if (blockPlaced) {
    const gross = 0.08 + skillRate + (partnerAssisted ? 0.024 : 0) + Math.min(0.018, staffCount * 0.006) + (hasInvestAutoCompound ? 0.008 : 0);
    estNet = scaleRateForMidlife(gross, run.age) * (1 - carryRate);
  } else if (staffCount > 0 || partnerCioAssigned || autoGovernWealth || hasInvestAutoCompound) {
    const gross = 0.056 + Math.min(0.022, staffCount * 0.007) + skillRate * 0.35 + (partnerCioAssigned ? 0.014 : 0) + (hasInvestAutoCompound ? 0.008 : 0);
    estNet = scaleRateForMidlife(gross, run.age) * (1 - carryRate);
  } else {
    estNet = scaleRateForMidlife(estNet, run.age);
  }
  const turnYearFactor = toNum(run.age) >= 55 ? 2 : toNum(run.age) >= 35 ? 1 : 0.5;
  const estimatedDoubleYears =
    estNet > 0.003 ? Number(((Math.log(2) / Math.log(1 + estNet)) * turnYearFactor).toFixed(1)) : null;

  return {
    active: true,
    threshold: HIGH_WEALTH_THRESHOLD,
    tierKey,
    tierLabel,
    baseCells,
    effectiveCells,
    shape,
    financeStaffCount: staffCount,
    hiredFinanceStaff,
    carryRate,
    carryPct: Math.round(carryRate * 100),
    blockPlaced,
    linkedToGov,
    spouseLinked,
    partnerCioAssigned,
    partnerAssisted,
    estimatedNetRatePerTurn: Number((estNet * 100).toFixed(2)),
    estimatedDoubleYears,
  };
}

/**
 * 供 backpack.js / ui_room.js 調用：破億後於時間背包解鎖動態「高資產財富治理方塊」
 */
export function getWealthGovernanceBlockDef(run, gameData = null) {
  const prof = getHighWealthGovernanceProfile(run, gameData);
  if (!prof.active || !Array.isArray(prof.shape) || prof.shape.length === 0) return null;
  return {
    id: 'wealth_gov_block',
    activityId: 'wealth_gov_block',
    name: `財富治理 · ${prof.tierLabel.split('（')[0]}`,
    shape: prof.shape.map((row) => row.slice()),
    rotatable: true,
    color: '#d97706',
    ports: { N: 'study_work', E: 'invest_home', S: 'social', W: 'invest_home' },
    _dynamicPorts: { N: 'study_work', E: 'invest_home', S: 'social', W: 'invest_home' },
    maxCompanions: 2,
    isMandatory: false,
    isNpcBlock: false,
    isChildBlock: false,
    isWealthGovBlock: true,
    cost: {
      energy: Math.max(8, Math.round(prof.effectiveCells * 0.85)),
      health: 0,
      money: 0,
      mood: 0,
    },
    effects: {
      invest: 2,
      work: 1,
      worldlyScore: 120,
    },
    icon: 'assets/game/icons/act_fo_manager.png',
    desc: `親管龐大資產（${prof.effectiveCells} 格${prof.carryPct > 0 ? `，幕僚已縮減格數並抽成 ${prof.carryPct}% 利潤` : '，純親管 0% 抽成'}）。判定順利可達 3–4 年翻倍；接通配偶／合夥人插頭免抽成再加速！`,
  };
}

export function formatMoneyShort(amount) {
  const n = toNum(amount);
  const sign = n < 0 ? '-' : '';
  const abs = Math.abs(n);
  if (abs >= 1e12) return `${sign}$${(abs / 1e12).toFixed(2).replace(/\.00$/, '')}兆`;
  if (abs >= 1e8) {
    const yi = abs / 1e8;
    const str = yi >= 100 ? yi.toFixed(1).replace(/\.0$/, '') : yi.toFixed(2).replace(/\.?0+$/, '');
    return `${sign}$${Number(str).toLocaleString('en-US', { maximumFractionDigits: 2 })}億`;
  }
  if (abs >= 1e4) {
    const wan = abs / 1e4;
    const str = wan >= 100 ? wan.toFixed(0) : wan.toFixed(1).replace(/\.0$/, '');
    return `${sign}$${Number(str).toLocaleString('en-US', { maximumFractionDigits: 1 })}萬`;
  }
  return `${sign}$${Math.round(abs).toLocaleString('en-US')}`;
}

export function getWealthTierInfo(runOrMoney, gameData) {
  const money = isObj(runOrMoney) ? toNum(runOrMoney.money) : toNum(runOrMoney);
  const tiers = asArray(gameData?.wealth?.wealthTiers);
  const fallback = [
    { id: 'tier_ordinary', tier: 1, title: '普通人家', badge: '🌱', minMoney: 0, color: '#8b95a5', perkDesc: '' },
    { id: 'tier_centibillionaire', tier: 8, title: '千億全球首富', badge: '👑', minMoney: 1e11, color: '#ffd166', perkDesc: '' },
  ];
  const list = tiers.length > 0 ? tiers : fallback;
  let current = list[0];
  let next = null;
  for (let i = 0; i < list.length; i++) {
    if (money >= toNum(list[i].minMoney)) {
      current = list[i];
      next = list[i + 1] || null;
    }
  }
  let progressPct = 100;
  if (next) {
    const span = Math.max(1, toNum(next.minMoney) - toNum(current.minMoney));
    progressPct = Math.max(0, Math.min(100, Math.round(((money - toNum(current.minMoney)) / span) * 100)));
  }

  const luxuries = asArray(gameData?.wealth?.luxuries);
  const ownedIds = isObj(runOrMoney) ? asArray(runOrMoney.wealth?.luxuryIds) : [];
  const ownedSet = new Set(ownedIds);
  const collectionValue = luxuries
    .filter((lx) => lx && ownedSet.has(lx.id))
    .reduce((sum, lx) => sum + toNum(lx.costMoney), 0);
  const totalCatalogValue = luxuries.reduce((sum, lx) => sum + toNum(lx?.costMoney), 0);

  return {
    money,
    netWorth: money + collectionValue,
    current,
    next,
    progressPct,
    ownedCount: ownedIds.length,
    totalLuxuries: luxuries.length,
    collectionValue,
    totalCatalogValue,
  };
}

function ensureWealthState(run) {
  if (!isObj(run)) return null;
  if (!isObj(run.wealth)) run.wealth = {};
  if (!Array.isArray(run.wealth.staffIds)) run.wealth.staffIds = [];
  if (!Array.isArray(run.wealth.luxuryIds)) run.wealth.luxuryIds = [];
  if (!Array.isArray(run.wealth.worldProjectIds)) run.wealth.worldProjectIds = [];
  if (!isObj(run.wealth.celebrityCooldowns)) run.wealth.celebrityCooldowns = {};
  if (!isObj(run.wealth.partnerSeats)) run.wealth.partnerSeats = { cio: null, cho: null, cco: null };
  for (const seat of PARTNER_SEAT_IDS) {
    if (typeof run.wealth.partnerSeats[seat] !== 'string') run.wealth.partnerSeats[seat] = null;
  }
  if (!Array.isArray(run.borrowedNpcIds)) run.borrowedNpcIds = [];
  if (!Array.isArray(run.logs)) run.logs = [];
  return run.wealth;
}

function pushLog(run, text, type = 'system') {
  if (!Array.isArray(run.logs)) run.logs = [];
  run.logs.push({ turn: run.turn || 1, age: run.age || 6, text, type });
  if (run.logs.length > 1000) run.logs.splice(0, run.logs.length - 1000);
}

function grantAchievement(meta, achId) {
  if (!isObj(meta) || !achId) return false;
  if (!Array.isArray(meta.achievements)) meta.achievements = [];
  if (meta.achievements.includes(achId)) return false;
  meta.achievements.push(achId);
  return true;
}

function findWealthItem(gameData, section, id) {
  const list = asArray(gameData && gameData.wealth && gameData.wealth[section]);
  return list.find((item) => item && item.id === id) || null;
}

function getWealthSkillPerkMods(run, gameData) {
  const mods = {
    tradeDiscount: 0,
    luxuryDiscount: 0,
    worldProjectDiscount: 0,
    luxuryPassiveBonus: 0,
    extraBorrowSlots: 0,
    autoGovernWealth: false,
    autoCashCompoundRate: 0,
    partnerSeatYieldBonus: 0,
  };
  const perksBySkill = gameData?.skillMastery?.perks;
  if (!isObj(perksBySkill) || !isObj(run?.skills)) return mods;
  for (const [sk, list] of Object.entries(perksBySkill)) {
    const lv = toNum(run.skills[sk]);
    for (const p of asArray(list)) {
      if (!p || lv < toNum(p.level) || !isObj(p.effects)) continue;
      mods.tradeDiscount += toNum(p.effects.tradeDiscount);
      mods.luxuryDiscount += toNum(p.effects.luxuryDiscount);
      mods.worldProjectDiscount += toNum(p.effects.worldProjectDiscount);
      mods.luxuryPassiveBonus += toNum(p.effects.luxuryPassiveBonus);
      mods.extraBorrowSlots += toNum(p.effects.extraBorrowSlots);
      mods.partnerSeatYieldBonus += toNum(p.effects.partnerSeatYieldBonus);
      mods.autoCashCompoundRate += toNum(p.effects.autoCashCompoundRate);
      if (p.effects.autoGovernWealth) mods.autoGovernWealth = true;
    }
  }
  mods.tradeDiscount = Math.min(0.45, Math.max(0, mods.tradeDiscount));
  // Batch C：若配偶主專長為 invest（家族掌櫃），享奢侈品額外折扣
  if (run?.marriage?.stage === 'married' && run.marriage.spouseId && run.marriage.spouseBuffActive !== false) {
    const spouseMentor = gameData?.skillMastery?.npcSkillMentors?.[run.marriage.spouseId];
    const spouseSkill = spouseMentor?.skill || null;
    if (spouseSkill === 'invest') {
      const fmDisc = toNum(gameData?.familyAndMarriage?.spouseBuffsBySkill?.invest?.luxuryDiscount) || 0.08;
      mods.luxuryDiscount += fmDisc;
    }
  }
  // Batch H：借用殿堂名流詞條（如伊莎貝拉・維爾【時尚帝國】）享額外奢華品折扣
  const borrowFx = getActiveBorrowedTraitEffects(run, gameData);
  if (toNum(borrowFx.luxuryDiscount) > 0) {
    mods.luxuryDiscount += toNum(borrowFx.luxuryDiscount);
  }
  mods.luxuryDiscount = Math.min(0.55, Math.max(0, mods.luxuryDiscount));
  return mods;
}

export function selectCareer(run, careerId, gameData) {
  if (!isObj(run)) return { ok: false, reason: '無效的遊戲狀態' };
  const career = findWealthItem(gameData, 'careers', careerId);
  if (!career) return { ok: false, reason: '找不到該職業設定' };

  run.careerId = career.id;
  run.careerChosen = true;

  if (isObj(run.backpack) && Array.isArray(run.backpack.placedBlocks)) {
    run.backpack.placedBlocks = run.backpack.placedBlocks.filter(
      (b) => !(b && b.isMandatory && b.activityId === 'mandatory_work_shift')
    );
  }
  populateMandatoryBlocks(run, asArray(gameData && gameData.activities), gameData);
  pushLog(run, `人生抉擇：你選擇了「${career.name}」作為出社會後的主業方向。`, 'system');
  saveRun(run);
  return { ok: true, career };
}

export function hireStaff(run, meta, staffId, gameData) {
  const w = ensureWealthState(run);
  if (!w) return { ok: false, reason: '無效的遊戲狀態' };
  const staff = findWealthItem(gameData, 'staff', staffId);
  if (!staff) return { ok: false, reason: '找不到該職位設定' };
  if (w.staffIds.includes(staff.id)) return { ok: false, reason: '此團隊已經聘僱中' };

  const perkMods = getWealthSkillPerkMods(run, gameData);
  const cost = Math.round(Math.max(0, toNum(staff.costMoney)) * (1 - perkMods.tradeDiscount));
  if (toNum(run.money) < cost) return { ok: false, reason: `資金不足（需要 $${cost.toLocaleString('en-US')}）` };

  run.money = toNum(run.money) - cost;
  w.staffIds.push(staff.id);

  if (staff.id === 'staff_butler' && isObj(run.backpack)) {
    const baseCols = toNum(run.age) < 12 ? 5 : toNum(run.age) < 18 ? 6 : 7;
    run.backpack.cols = Math.min(8, Math.max(toNum(run.backpack.cols) || baseCols, baseCols + 1));
    run.backpack.gridSize = `${run.backpack.rows}x${run.backpack.cols}`;
    const chores = asArray(gameData && gameData.activities).find((a) => a && a.id === 'mandatory_chores');
    if (chores) {
      if (!Array.isArray(run.backpack.outsourcedMandatoryIds)) run.backpack.outsourcedMandatoryIds = [];
      if (!run.backpack.outsourcedMandatoryIds.includes('mandatory_chores')) {
        run.backpack.outsourcedMandatoryIds.push('mandatory_chores');
      }
      if (Array.isArray(run.backpack.placedBlocks)) {
        run.backpack.placedBlocks = run.backpack.placedBlocks.filter(
          (b) => !(b && b.isMandatory && b.activityId === 'mandatory_chores')
        );
      }
    } else {
      outsourceMandatoryBlock(run, { id: 'mandatory_chores', isMandatory: true, outsourceCost: 0 });
    }
  }

  pushLog(run, `【家族辦公室】聘僱了「${staff.name}」（花費 $${cost.toLocaleString('en-US')}）。`, 'system');
  saveRun(run);
  if (isObj(meta)) saveMeta(meta);
  return { ok: true, staff };
}

export function buyLuxury(run, luxuryId, gameData) {
  const w = ensureWealthState(run);
  if (!w) return { ok: false, reason: '無效的遊戲狀態' };
  const lux = findWealthItem(gameData, 'luxuries', luxuryId);
  if (!lux) return { ok: false, reason: '找不到該收藏品' };
  if (w.luxuryIds.includes(lux.id)) return { ok: false, reason: '已經收藏此項目' };

  const perkMods = getWealthSkillPerkMods(run, gameData);
  const cost = Math.round(Math.max(0, toNum(lux.costMoney)) * (1 - perkMods.luxuryDiscount));
  if (toNum(run.money) < cost) return { ok: false, reason: `資金不足（需要 $${cost.toLocaleString('en-US')}）` };

  run.money = toNum(run.money) - cost;
  w.luxuryIds.push(lux.id);
  const ws = toNum(lux.worldlyScore);
  run.worldlyScore = toNum(run.worldlyScore) + ws;
  const instantMood = Math.min(15, Math.max(3, toNum(lux.passiveMood) * 2 + 2));
  const capsAfterBuy = getStatCaps(run, gameData);
  run.mood = Math.min(capsAfterBuy.mood, toNum(run.mood) + instantMood);
  if (isObj(lux.capBonus)) {
    // 購入養生／上限奢華品時給予少量即時滋養回饋，讓玩家立刻感受到突破 100 效果
    if (toNum(lux.capBonus.health) > 0) {
      run.health = Math.min(capsAfterBuy.health, toNum(run.health) + Math.min(12, Math.ceil(toNum(lux.capBonus.health) * 0.5)));
    }
    if (toNum(lux.capBonus.energy) > 0) {
      run.energy = Math.min(capsAfterBuy.energy, toNum(run.energy) + Math.min(12, Math.ceil(toNum(lux.capBonus.energy) * 0.5)));
    }
  }

  pushLog(
    run,
    `【頂級消費】豪擲 ${formatMoneyShort(cost)} 買下「${lux.name}」（世俗分 +${ws.toLocaleString('en-US')}、心態 +${instantMood}）！`,
    'gold'
  );
  saveRun(run);
  return { ok: true, luxury: lux };
}

export function buyAllAffordableLuxuries(run, meta, gameData, category = '全部') {
  const w = ensureWealthState(run);
  if (!w) return { ok: false, reason: '無效的遊戲狀態', bought: [] };
  const luxuries = asArray(gameData?.wealth?.luxuries)
    .filter((lx) => lx && !w.luxuryIds.includes(lx.id) && (category === '全部' || lx.category === category))
    .sort((a, b) => toNum(a.costMoney) - toNum(b.costMoney));

  const perkMods = getWealthSkillPerkMods(run, gameData);
  const bought = [];
  let totalSpent = 0;
  let totalWorldly = 0;
  for (const lx of luxuries) {
    const cost = Math.round(Math.max(0, toNum(lx.costMoney)) * (1 - perkMods.luxuryDiscount));
    if (toNum(run.money) < cost) continue;
    run.money = toNum(run.money) - cost;
    w.luxuryIds.push(lx.id);
    const ws = toNum(lx.worldlyScore);
    run.worldlyScore = toNum(run.worldlyScore) + ws;
    totalSpent += cost;
    totalWorldly += ws;
    bought.push(lx);
  }
  if (bought.length === 0) {
    return { ok: false, reason: '目前沒有可負擔的未收藏奢華項目。', bought: [] };
  }
  const capsSweep = getStatCaps(run, gameData);
  run.mood = Math.min(capsSweep.mood, toNum(run.mood) + Math.min(30, bought.length * 4));
  const luxSweep = getLuxuryVitalsBonuses(run, gameData);
  if (luxSweep.capBonus.health > 0) run.health = Math.min(capsSweep.health, toNum(run.health) + Math.min(25, Math.round(luxSweep.capBonus.health * 0.25)));
  if (luxSweep.capBonus.energy > 0) run.energy = Math.min(capsSweep.energy, toNum(run.energy) + Math.min(25, Math.round(luxSweep.capBonus.energy * 0.25)));
  pushLog(
    run,
    `【首富包場掃貨】一口氣買下 ${bought.length} 件頂級藏品（共斥資 ${formatMoneyShort(totalSpent)}，世俗分 +${totalWorldly.toLocaleString('en-US')}）！`,
    'golden'
  );
  saveRun(run);
  if (isObj(meta)) saveMeta(meta);
  return { ok: true, bought, totalSpent, totalWorldly };
}

export function inviteCelebrity(run, celebId, gameData) {
  const w = ensureWealthState(run);
  if (!w) return { ok: false, reason: '無效的遊戲狀態' };
  const celeb = findWealthItem(gameData, 'celebrities', celebId);
  if (!celeb) return { ok: false, reason: '找不到該名人設定' };

  const turn = toNum(run.turn) || 1;
  if (toNum(w.celebrityCooldowns[celeb.id]) === turn) {
    return { ok: false, reason: '本回合已經與這位名人私人交流過了，請下回合再邀約。' };
  }
  const cost = Math.max(0, toNum(celeb.costMoney));
  if (toNum(run.money) < cost) return { ok: false, reason: `資金不足（需要 $${cost.toLocaleString('en-US')}）` };

  run.money = toNum(run.money) - cost;
  w.celebrityCooldowns[celeb.id] = turn;

  const eff = isObj(celeb.effects) ? celeb.effects : {};
  if (isObj(eff.attributes)) {
    if (!isObj(run.attributes)) run.attributes = {};
    for (const [k, v] of Object.entries(eff.attributes)) {
      run.attributes[k] = toNum(run.attributes[k]) + toNum(v);
    }
  }
  if (isObj(eff.skills)) {
    if (!isObj(run.skills)) run.skills = {};
    for (const [k, v] of Object.entries(eff.skills)) {
      const cur = toNum(run.skills[k]);
      const effRate = cur < 20 ? 0.45 : cur < 40 ? 0.3 : cur < 60 ? 0.18 : cur < 75 ? 0.1 : cur < 90 ? 0.05 : 0.025;
      const gain = Math.max(0, toNum(v) * effRate);
      const prevProg = isObj(run.skillProgress) ? toNum(run.skillProgress[k]) : 0;
      const nextTotal = Math.min(100, cur + prevProg + gain);
      run.skills[k] = Math.floor(nextTotal);
      if (!isObj(run.skillProgress)) run.skillProgress = {};
      run.skillProgress[k] = nextTotal >= 100 ? 0 : Math.round((nextTotal - Math.floor(nextTotal)) * 10000) / 10000;
    }
  }
  if (eff.mood) {
    const celebCaps = getStatCaps(run, gameData);
    run.mood = Math.max(0, Math.min(celebCaps.mood, toNum(run.mood) + toNum(eff.mood)));
  }
  if (eff.worldlyScore) run.worldlyScore = toNum(run.worldlyScore) + toNum(eff.worldlyScore);

  pushLog(run, `【名人交流】花費 $${cost.toLocaleString('en-US')} 邀請「${celeb.name}」閉門對談，獲益良多！`, 'system');
  saveRun(run);
  return { ok: true, celebrity: celeb };
}

export function fundWorldProject(run, meta, projectId, gameData) {
  const w = ensureWealthState(run);
  if (!w) return { ok: false, reason: '無效的遊戲狀態' };
  const proj = findWealthItem(gameData, 'worldProjects', projectId);
  if (!proj) return { ok: false, reason: '找不到該世界專案' };
  if (w.worldProjectIds.includes(proj.id)) return { ok: false, reason: '此世界專案已完成資助' };

  const perkMods = getWealthSkillPerkMods(run, gameData);
  const borrowFx = getActiveBorrowedTraitEffects(run, gameData);
  const speedBonus = toNum(borrowFx.worldProjectSpeedBonus);
  const speedCostDiscount = Math.min(0.35, speedBonus * 0.5);
  const totalProjDiscount = Math.min(0.7, perkMods.luxuryDiscount + perkMods.worldProjectDiscount + speedCostDiscount);
  const alt = isObj(proj.altSkillReq) ? proj.altSkillReq : null;
  const qualifiesBySkill = Boolean(
    alt && alt.skill && toNum(run.skills?.[alt.skill]) >= toNum(alt.level, 75)
  );
  const baseCost = qualifiesBySkill ? toNum(alt.costMoney, proj.costMoney) : toNum(proj.costMoney);
  const cost = Math.round(Math.max(0, baseCost) * (1 - totalProjDiscount));
  if (toNum(run.money) < cost) {
    const altHint = alt && !qualifiesBySkill ? `，或將對應技能練至 Lv.${toNum(alt.level, 75)} 改走專家路線` : '';
    return { ok: false, reason: `資金不足（需要 $${cost.toLocaleString('en-US')}${altHint}）` };
  }

  run.money = toNum(run.money) - cost;
  w.worldProjectIds.push(proj.id);
  run.charityCount = toNum(run.charityCount) + 2;
  const ws = Math.round(toNum(proj.worldlyScore) * (1 + speedBonus * 0.4));
  run.worldlyScore = toNum(run.worldlyScore) + ws;

  let unlockedAchievements = [];
  if (isObj(meta)) {
    if (!Array.isArray(meta.rewrittenWorldProjects)) meta.rewrittenWorldProjects = [];
    if (!meta.rewrittenWorldProjects.includes(proj.id)) {
      meta.rewrittenWorldProjects.push(proj.id);
    }
    const allProjects = asArray(gameData?.wealth?.worldProjects).map((p) => p.id);
    if (allProjects.length > 0 && allProjects.every((id) => meta.rewrittenWorldProjects.includes(id))) {
      if (grantAchievement(meta, 'ach_world_architect')) unlockedAchievements.push('ach_world_architect');
    }
    // 若已收集 5 段 ARK 日誌，推動世界線專案自動補完第 6 段
    if (!Array.isArray(meta.arkAnomalyLogs)) meta.arkAnomalyLogs = [];
    if (meta.arkAnomalyLogs.length >= 5 && !meta.arkAnomalyLogs.includes('ark_log_06')) {
      meta.arkAnomalyLogs.push('ark_log_06');
      pushLog(run, '【ARK-OS 異常日誌解鎖】已截獲第 006 號日誌：零號變數原始校驗碼！', 'ark');
      if (grantAchievement(meta, 'ach_ark_decoder')) unlockedAchievements.push('ach_ark_decoder');
    }
  }

  const routeText = qualifiesBySkill
    ? `憑藉頂尖專業領銜推動（投入經費 $${cost.toLocaleString('en-US')}）`
    : `砸下 $${cost.toLocaleString('en-US')} 資助推動`;
  pushLog(run, `【世界線干預】你${routeText}「${proj.name}」，徹底改寫世界走向！`, 'gold');
  if (speedBonus > 0) {
    pushLog(run, `【最高行政特權】世界專案推進效率 +${Math.round(speedBonus * 100)}%，行政資源協同節省預算並放大世俗聲望（+${ws.toLocaleString('en-US')}）！`, 'gold');
  }

  if (proj.id === 'world_panacea' && isObj(run.npcState)) {
    for (const npc of asArray(gameData && gameData.npcs)) {
      const st = npc && run.npcState[npc.id];
      if (!st || !st.met) continue;
      const cap = st.moneyTrapped ? 70 : 100;
      st.affection = Math.min(cap, toNum(st.affection) + 15);
      if (isObj(meta) && isObj(meta.npcFamiliarity)) {
        meta.npcFamiliarity[npc.id] = Math.max(toNum(meta.npcFamiliarity[npc.id]), st.affection);
      }
    }
    pushLog(run, '「萬能藥」問世解決了全球疫情，所有認識的朋友對你的好感度 +15！', 'npc');
  }

  if (proj.id === 'world_save_earth') {
    pushLog(
      run,
      '[ARK-OS // 嚴重異常] 偵測到受試者試圖以民間資本重建行星生態閉環……地球災變參數不可逆，為何仍不放棄？',
      'ark'
    );
  }

  saveRun(run);
  if (isObj(meta)) saveMeta(meta);
  return { ok: true, project: proj, unlockedAchievements };
}

/* ------------------------------------------------------------------ */
/* #05 家族辦公室「伴侶合夥席位」（40 歲開放 3 席）                       */
/* ------------------------------------------------------------------ */

export function getPartnerSeatSummary(run, gameData) {
  const w = ensureWealthState(run);
  const seats = (w && w.partnerSeats) || { cio: null, cho: null, cco: null };
  const data = gameData?.dejavuAndLetters || {};
  const seatDefs = isObj(data.officeSeats) ? data.officeSeats : {
    cio: { title: '投資長 (CIO)', desc: '減免金融／商業危機檢定門檻 -3，每回合額外創造家族現金流。' },
    cho: { title: '健康長 (CHO)', desc: '減免健康／疫情／過勞死劫門檻 -3，每回合穩定恢復健康並提高上限。' },
    cco: { title: '文化策略長 (CCO)', desc: '減免災害與公關危機門檻 -3，每回合提升世俗聲望與心態並開啟雙人結局加成。' }
  };
  const npcEntries = isObj(data.npcs) ? data.npcs : {};
  const npcs = asArray(gameData?.npcs);
  const unlocked = toNum(run?.age) >= PARTNER_SEAT_UNLOCK_AGE;

  const list = PARTNER_SEAT_IDS.map((seatId) => {
    const npcId = seats[seatId] || null;
    const npc = npcId ? npcs.find((n) => n && n.id === npcId) || null : null;
    const extra = npcId && isObj(npcEntries[npcId]) ? npcEntries[npcId] : null;
    const st = npcId && run?.npcState ? run.npcState[npcId] : null;
    const isMatchedRole = extra ? extra.officeRole === seatId : false;
    const candidates = npcs
      .map((n) => {
        if (!n || !n.id) return null;
        const nst = run?.npcState?.[n.id];
        if (!nst || !nst.met) return null;
        const aff = toNum(nst.affection);
        const isLover = nst.relationship === 'lover';
        if (!isLover && aff < 60) return null;
        const nExtra = isObj(npcEntries[n.id]) ? npcEntries[n.id] : null;
        return {
          id: n.id,
          name: n.name || n.id,
          affection: aff,
          relationship: isLover ? 'lover' : 'friend',
          recommended: Boolean(nExtra && nExtra.officeRole === seatId),
        };
      })
      .filter(Boolean)
      .sort((a, b) => Number(b.recommended) - Number(a.recommended) || b.affection - a.affection);
    const defaultBuffMap = {
      cio: '金融／商業危機檢定 -3，每回合額外創造家族現金流',
      cho: '健康／疫情／過勞死劫 -3，每回合回復健康並提升上限',
      cco: '災害危機 -3，每回合提升世俗分與心態並開啟雙人結局加成',
    };
    return {
      seatId,
      title: seatDefs[seatId]?.title || seatId.toUpperCase(),
      desc: seatDefs[seatId]?.desc || '',
      npcId,
      npc,
      assignedNpcId: npcId,
      assignedNpc: npc,
      buff: extra?.officeDesc || seatDefs[seatId]?.endingBonus || defaultBuffMap[seatId] || '',
      candidates,
      isLover: st?.relationship === 'lover',
      affection: toNum(st?.affection),
      officeTitle: extra?.officeTitle || seatDefs[seatId]?.title || '',
      officeDesc: extra?.officeDesc || '',
      isMatchedRole
    };
  });

  const filledCount = list.filter((s) => !!s.npcId).length;
  return { unlocked, unlockAge: PARTNER_SEAT_UNLOCK_AGE, filledCount, seats: list };
}

export function getPartnerCrisisReduction(run, crisisEventId) {
  const w = ensureWealthState(run);
  if (!w) return { reduction: 0, seatId: null, npcId: null };
  const seats = w.partnerSeats || {};
  const financeCrises = ['death_business', 'death_family_office_fraud'];
  const healthCrises = [
    'death_heart',
    'death_overwork_collapse',
    'death_global_pandemic_surge',
    'death_illness',
    'death_cardiovascular_emergency'
  ];
  const cultureCrises = ['death_high_altitude_accident', 'death_mega_quake_typhoon'];

  if (financeCrises.includes(crisisEventId) && seats.cio) {
    return { reduction: 3, seatId: 'cio', npcId: seats.cio };
  }
  if (healthCrises.includes(crisisEventId) && seats.cho) {
    return { reduction: 3, seatId: 'cho', npcId: seats.cho };
  }
  if (cultureCrises.includes(crisisEventId) && seats.cco) {
    return { reduction: 3, seatId: 'cco', npcId: seats.cco };
  }
  return { reduction: 0, seatId: null, npcId: null };
}

export function assignPartnerSeat(run, meta, seatId, npcId, gameData) {
  const w = ensureWealthState(run);
  if (!w) return { ok: false, reason: '無效的遊戲狀態' };
  if (!PARTNER_SEAT_IDS.includes(seatId)) return { ok: false, reason: '無效的合夥席位' };
  if (toNum(run.age) < PARTNER_SEAT_UNLOCK_AGE) {
    return { ok: false, reason: `家族辦公室伴侶合夥席位需年滿 ${PARTNER_SEAT_UNLOCK_AGE} 歲才開放！` };
  }

  // 卸任此席位
  if (!npcId) {
    const prevId = w.partnerSeats[seatId];
    w.partnerSeats[seatId] = null;
    if (prevId) {
      const prevNpc = asArray(gameData?.npcs).find((n) => n && n.id === prevId);
      pushLog(run, `【家族辦公室】已暫時空出合夥席位（原任：${prevNpc ? prevNpc.name : prevId}）。`, 'system');
    }
    saveRun(run);
    return { ok: true, seatId, npcId: null, unlockedAchievements: [] };
  }

  const npc = asArray(gameData?.npcs).find((n) => n && n.id === npcId);
  if (!npc) return { ok: false, reason: '找不到該角色資料' };
  if (isNpcDeceased(run, npcId)) return { ok: false, reason: `${npc.name} 已於本局遇劫離世，無法出任合夥人` };
  const st = run.npcState && run.npcState[npcId];
  if (!st || !st.met) return { ok: false, reason: '尚未認識此角色' };
  const isLover = st.relationship === 'lover';
  const aff = toNum(st.affection);
  if (!isLover && aff < 60) {
    return { ok: false, reason: `需為戀人或好感度達 60% 才能受邀擔任合夥人（目前 ${aff}%）` };
  }

  // 若該角色已任職於其他席位，先移出原席位
  for (const s of PARTNER_SEAT_IDS) {
    if (w.partnerSeats[s] === npcId) w.partnerSeats[s] = null;
  }
  w.partnerSeats[seatId] = npcId;

  const extra = gameData?.dejavuAndLetters?.npcs?.[npcId];
  const seatTitle = gameData?.dejavuAndLetters?.officeSeats?.[seatId]?.title || seatId.toUpperCase();
  const customTitle = extra?.officeTitle ? `「${extra.officeTitle}」` : '';
  pushLog(
    run,
    `【家族合夥人入駐】邀請${isLover ? '伴侶' : '摯友'} ${npc.name} 出任家族辦公室 ${seatTitle}${customTitle}！`,
    'gold'
  );

  const unlockedAchievements = [];
  const allFilled = PARTNER_SEAT_IDS.every((s) => !!w.partnerSeats[s]);
  if (allFilled && grantAchievement(meta, 'ach_office_partners')) {
    unlockedAchievements.push('ach_office_partners');
    pushLog(run, '【成就解鎖】雙人改寫世界：家族辦公室三大核心合夥席位全數滿編！', 'golden');
  }

  saveRun(run);
  if (isObj(meta)) saveMeta(meta);
  return { ok: true, seatId, npcId, npc, unlockedAchievements };
}

export function applyWealthTurnPassive(run, gameData, meta = null, evaluation = null, rollMultiplier = 1.0) {
  const w = ensureWealthState(run);
  if (!w) return;
  const caps = getStatCaps(run, gameData);
  const maxHealth = caps.health;
  const maxEnergy = caps.energy;
  const maxMood = caps.mood;

  const isReborn = isObj(meta) && toNum(meta.runCount) >= 2;
  const rebirthCapitalEdge = isReborn ? 1.15 : 1;
  const scaleLiquidity = (cash) => 1 / (1 + Math.max(0, cash) / 4e11);
  const MAX_SAFE_MONEY = 9.99e13;
  const cashBefore = Math.max(0, toNum(run.money));
  const govProfile = getHighWealthGovernanceProfile(run, gameData, evaluation);
  const wealthPerkMods = getWealthSkillPerkMods(run, gameData);

  if (govProfile.active) {
    // 方案 3：破億高資產治理模型（親管半背包 3–4 年翻倍 vs. 幕僚分潤省格 vs. 放任不管微幅縮水）
    const investLv = Math.min(100, Math.max(0, toNum(run.skills?.invest)));
    const workLv = Math.min(100, Math.max(0, toNum(run.skills?.work)));
    const skillRate = (investLv * 0.6 + workLv * 0.4) * 0.00028;
    const effRoll = Math.min(1.25, Math.max(0.8, toNum(rollMultiplier) || 1.0));
    const borrowFx = getActiveBorrowedTraitEffects(run, gameData);
    const cioBorrowBonus = toNum(borrowFx.cioBonusMult) > 1 ? 0.008 : 0;
    const liqFactor = 1 / (1 + Math.max(0, cashBefore - 1e11) / 3e12);

    const hasInvestAutoCompound = toNum(wealthPerkMods.autoCashCompoundRate) > 0;
    const oracleRateBonus = hasInvestAutoCompound ? 0.008 : 0;
    let mode = 'neglected';
    let grossRate = -0.012;
    if (govProfile.blockPlaced) {
      mode = govProfile.financeStaffCount > 0 ? 'hybrid' : 'hands_on';
      const baseGross =
        0.08 +
        skillRate +
        (govProfile.partnerAssisted ? 0.024 : 0) +
        Math.min(0.018, govProfile.financeStaffCount * 0.006) +
        cioBorrowBonus +
        oracleRateBonus;
      grossRate = Math.min(0.15, baseGross * effRoll * liqFactor);
    } else if (govProfile.financeStaffCount > 0 || govProfile.partnerCioAssigned || wealthPerkMods.autoGovernWealth || hasInvestAutoCompound) {
      mode = 'delegated';
      const baseGross =
        0.056 +
        Math.min(0.022, govProfile.financeStaffCount * 0.007) +
        skillRate * 0.35 +
        (govProfile.partnerCioAssigned ? 0.014 : 0) +
        cioBorrowBonus +
        oracleRateBonus;
      grossRate = Math.min(0.105, baseGross * (0.9 + (effRoll - 1) * 0.4) * liqFactor);
    }

    grossRate = scaleRateForMidlife(grossRate, run.age);
    const grossGain = Math.round(cashBefore * grossRate);
    const carryFee = grossGain > 0 ? Math.round(grossGain * govProfile.carryRate) : 0;
    const netGain = grossGain - carryFee;
    const netRate = cashBefore > 0 ? netGain / cashBefore : 0;
    run.money = Math.min(MAX_SAFE_MONEY, Math.max(0, cashBefore + netGain));

    // 金融幕僚專屬世俗聲望仍正常入帳
    for (const sId of ['staff_quant_lab', 'staff_ma_bankers', 'staff_sovereign_fund']) {
      if (!w.staffIds.includes(sId)) continue;
      const sDef = findWealthItem(gameData, 'staff', sId);
      if (sDef && toNum(sDef.worldlyBonus) > 0) {
        run.worldlyScore = toNum(run.worldlyScore) + toNum(sDef.worldlyBonus);
      }
    }

    const turnYearFactor = toNum(run.age) >= 55 ? 2 : toNum(run.age) >= 35 ? 1 : 0.5;
    const doubleYrs = netRate > 0.003 ? Number(((Math.log(2) / Math.log(1 + netRate)) * turnYearFactor).toFixed(1)) : null;
    w.lastGovernanceReport = {
      turn: run.turn || 1,
      mode,
      tierLabel: govProfile.tierLabel,
      effectiveCells: govProfile.effectiveCells,
      blockPlaced: govProfile.blockPlaced,
      partnerAssisted: govProfile.partnerAssisted,
      grossGain,
      carryRate: govProfile.carryRate,
      carryFee,
      netGain,
      netRatePct: Number((netRate * 100).toFixed(2)),
      estimatedDoubleYears: doubleYrs,
    };

    if (mode === 'neglected') {
      pushLog(
        run,
        `【高資產治理警訊】資產規模已達「${govProfile.tierLabel}」，本回合未投入財富治理方塊亦無金融幕僚代管，受通膨與配置失衡影響資產微幅縮水 ${formatMoneyShort(netGain)}（${(netRate * 100).toFixed(1)}%）。`,
        'warning'
      );
    } else {
      const modeLabel = mode === 'hands_on' ? '親管衝刺' : mode === 'hybrid' ? '半親管＋幕僚減負' : '幕僚全委代管';
      const carryText = carryFee > 0 ? `，幕僚抽成 ${govProfile.carryPct}%（-${formatMoneyShort(carryFee)}）` : '，0% 幕僚抽成';
      const partnerText = govProfile.partnerAssisted ? '＋伴侶免費協管' : '';
      pushLog(
        run,
        `【高資產治理・${modeLabel}】毛利 +${formatMoneyShort(grossGain)}${carryText}${partnerText} → 淨增 +${formatMoneyShort(netGain)}（+${(netRate * 100).toFixed(1)}%/回合${doubleYrs ? `，約 ${doubleYrs} 年翻倍` : ''}）。`,
        'gold'
      );
    }
  } else {
    // 破億前（< $1 億）：保留爽快重生累積曲線，讓玩家 30 歲左右順暢突破一億
    w.lastGovernanceReport = null;
    const isMidlife = toNum(run.age) >= 35 && toNum(run.age) < 55;
    const midlifeLinear = isMidlife ? 0.5 : 1;
    const autoCompound = toNum(wealthPerkMods.autoCashCompoundRate);
    if (autoCompound > 0 && toNum(run.money) > 0) {
      const effCompRate = scaleRateForMidlife(autoCompound, run.age);
      const compGain = Math.round(toNum(run.money) * effCompRate * scaleLiquidity(toNum(run.money)));
      if (compGain > 0) {
        run.money = Math.min(MAX_SAFE_MONEY, toNum(run.money) + compGain);
        pushLog(run, `【百年複利宗師】免擺投資方塊，帳面現金自動滾存複利 +${formatMoneyShort(compGain)}。`, 'gold');
      }
    }
    if (w.staffIds.includes('staff_cio')) {
      const cioDef = findWealthItem(gameData, 'staff', 'staff_cio');
      const rate = scaleRateForMidlife(toNum(cioDef?.passiveRate) || 0.045, run.age);
      const minGain = Math.round((toNum(cioDef?.minGain) || 5000) * midlifeLinear);
      let gain = Math.max(minGain, Math.round(toNum(run.money) * rate * rebirthCapitalEdge * scaleLiquidity(toNum(run.money))));
      const chenSt = run.npcState && run.npcState.npc_chen;
      const borrowFx = getActiveBorrowedTraitEffects(run, gameData);
      const cioMult = toNum(borrowFx.cioBonusMult) > 1 ? toNum(borrowFx.cioBonusMult) : 1;
      if (cioMult > 1) {
        gain = Math.round(gain * cioMult);
      } else if (chenSt && toNum(chenSt.affection) >= 40) {
        gain = Math.round(gain * 1.25);
      }
      if (w.partnerSeats && w.partnerSeats.cio) {
        gain = Math.round(gain * 1.15);
      }
      run.money = Math.min(MAX_SAFE_MONEY, toNum(run.money) + gain);
      pushLog(run, `【家族辦公室】首席投資官運作收益 +${formatMoneyShort(gain)}。`, 'system');
    }

    for (const sId of ['staff_quant_lab', 'staff_ma_bankers', 'staff_sovereign_fund']) {
      if (!w.staffIds.includes(sId)) continue;
      const sDef = findWealthItem(gameData, 'staff', sId);
      if (!sDef) continue;
      const rate = scaleRateForMidlife(toNum(sDef.passiveRate), run.age);
      const minGain = Math.round(toNum(sDef.minGain) * midlifeLinear);
      const gain = Math.max(minGain, Math.round(toNum(run.money) * rate * rebirthCapitalEdge * scaleLiquidity(toNum(run.money))));
      run.money = Math.min(MAX_SAFE_MONEY, toNum(run.money) + gain);
      if (toNum(sDef.worldlyBonus) > 0) {
        run.worldlyScore = toNum(run.worldlyScore) + toNum(sDef.worldlyBonus);
      }
      pushLog(run, `【家族財團 · ${sDef.name}】本回合資本滾雪球分紅 +${formatMoneyShort(gain)}！`, 'gold');
    }
  }

  if (w.staffIds.includes('staff_private_sec')) {
    run.health = Math.min(maxHealth, toNum(run.health) + 5);
    run.mood = Math.min(maxMood, toNum(run.mood) + 5);
  }

  if (w.luxuryIds.length > 0) {
    const luxList = asArray(gameData?.wealth?.luxuries);
    const perkMods = getWealthSkillPerkMods(run, gameData);
    const artLuxMult = 1 + perkMods.luxuryPassiveBonus;
    let luxWs = 0;
    for (const lxId of w.luxuryIds) {
      const lx = luxList.find((x) => x && x.id === lxId);
      if (!lx) continue;
      luxWs += toNum(lx.passiveWorldly);
    }
    const luxVitals = getLuxuryVitalsBonuses(run, gameData);
    const luxHealth = Math.min(32, Math.round(luxVitals.passiveRegen.health * artLuxMult));
    const luxEnergy = Math.min(32, Math.round(luxVitals.passiveRegen.energy * artLuxMult));
    const luxMood = Math.min(32, Math.round(luxVitals.passiveRegen.mood * artLuxMult));
    luxWs = Math.round(luxWs * artLuxMult);
    if (luxHealth > 0) run.health = Math.min(maxHealth, toNum(run.health) + luxHealth);
    if (luxEnergy > 0) run.energy = Math.min(maxEnergy, toNum(run.energy) + luxEnergy);
    if (luxMood > 0) run.mood = Math.min(maxMood, toNum(run.mood) + luxMood);
    if (luxWs > 0) run.worldlyScore = toNum(run.worldlyScore) + luxWs;
  }

  // #05 伴侶合夥席位每回合被動加成（work Lv.100 商業教父宗師再享 +35% 席位收益）
  if (w.partnerSeats) {
    const seatMult = 1 + Math.max(0, toNum(wealthPerkMods.partnerSeatYieldBonus));
    if (w.partnerSeats.cio && !govProfile.active) {
      const isMidlifeSeat = toNum(run.age) >= 35 && toNum(run.age) < 55;
      const seatRate = scaleRateForMidlife(0.03, run.age);
      const pGain = Math.round(Math.max(isMidlifeSeat ? 1500 : 3000, Math.round(toNum(run.money) * seatRate)) * seatMult);
      run.money = toNum(run.money) + pGain;
      const cioNpc = asArray(gameData?.npcs).find((n) => n && n.id === w.partnerSeats.cio);
      pushLog(run, `【合夥投資長 · ${cioNpc ? cioNpc.name : 'CIO'}】跨週期配置分紅 +$${pGain.toLocaleString('en-US')}。`, 'npc');
    }
    if (w.partnerSeats.cho) {
      run.health = Math.min(maxHealth, toNum(run.health) + Math.round(6 * seatMult));
    }
    if (w.partnerSeats.cco) {
      run.worldlyScore = toNum(run.worldlyScore) + Math.round(45 * seatMult);
      run.mood = Math.min(maxMood, toNum(run.mood) + Math.round(4 * seatMult));
    }
  }

  if (w.staffIds.includes('staff_doctor')) {
    run.health = Math.min(maxHealth, toNum(run.health) + 8);
  }

  if (w.staffIds.includes('staff_pr')) {
    run.worldlyScore = toNum(run.worldlyScore) + 35;
  }
}

function resolveBorrowTier(npc, affection) {
  if (!npc) return { minReq: 40, active: null };
  if (Array.isArray(npc.borrowTraits) && npc.borrowTraits.length > 0) {
    const valid = npc.borrowTraits.filter((t) => isObj(t));
    if (valid.length === 0) return { minReq: 40, active: null };
    const minReq = Math.min(...valid.map((t) => (t.minAffection !== undefined ? toNum(t.minAffection) : 30)));
    const unlocked = valid
      .filter((t) => affection >= (t.minAffection !== undefined ? toNum(t.minAffection) : 30))
      .sort((a, b) => toNum(b.level || b.minAffection) - toNum(a.level || a.minAffection));
    return { minReq, active: unlocked[0] || null, first: valid[0] };
  }
  if (isObj(npc.borrowTrait)) {
    return { minReq: 40, active: affection >= 40 ? npc.borrowTrait : null, first: npc.borrowTrait };
  }
  return { minReq: 40, active: null, first: null };
}

export function toggleBorrowNpcTrait(run, npcId, gameData) {
  ensureWealthState(run);
  const npc = asArray(gameData && gameData.npcs).find((n) => n && n.id === npcId);
  const st = run.npcState && run.npcState[npcId];
  if (isNpcDeceased(run, npcId)) return { ok: false, reason: `${npc ? npc.name : '此角色'} 已於本局遇劫離世，無法借用詞條` };
  const aff = st ? toNum(st.affection) : 0;
  const effectiveAff = st && st.rescuedFromCrisis ? Math.max(aff, 80) : aff;
  const { minReq, active, first } = resolveBorrowTier(npc, effectiveAff);
  if (!npc || (!active && !first)) return { ok: false, reason: '此角色沒有可借用的專屬詞條' };

  const idx = run.borrowedNpcIds.indexOf(npcId);
  if (idx >= 0) {
    run.borrowedNpcIds.splice(idx, 1);
    const label = (active || first).name;
    pushLog(run, `已卸下向 ${npc.name} 借用的詞條「${label}」。`, 'npc');
    saveRun(run);
    return { ok: true, equipped: false };
  }

  if (!st || !st.met || !active) {
    return { ok: false, reason: `需與 ${npc.name} 好感度達 ${minReq}% 才能借用詞條（目前 ${aff}%）` };
  }
  const perkMods = getWealthSkillPerkMods(run, gameData);
  const maxBorrowSlots = 2 + Math.min(3, Math.floor(perkMods.extraBorrowSlots));
  if (run.borrowedNpcIds.length >= maxBorrowSlots) {
    return { ok: false, reason: `最多同時借用 ${maxBorrowSlots} 個 NPC 詞條，請先卸下其中一個！` };
  }

  run.borrowedNpcIds.push(npcId);
  const lvTag = active.level ? `Lv.${active.level} ` : '';
  pushLog(run, `已向 ${npc.name} 借用${lvTag}詞條「${active.name}」！`, 'npc');
  saveRun(run);
  return { ok: true, equipped: true };
}

/* ------------------------------------------------------------------ */
/* Batch C：婚禮豪宅海島折扣與首富紅顏私邸配置輔助函式                    */
/* ------------------------------------------------------------------ */

/**
 * 計算指定婚禮檔次於本局的實際費用與豪宅／海島折扣資格。
 */
export function getWeddingTierPricing(run, tierId, gameData) {
  const tiers = asArray(gameData?.familyAndMarriage?.weddingTiers);
  const tier = tiers.find((t) => t && t.id === tierId) || null;
  if (!tier) return null;
  const ownedLuxIds = new Set(asArray(run?.wealth?.luxuryIds));
  const luxCatalog = asArray(gameData?.wealth?.luxuries);
  const discountIds = asArray(tier.discountLuxuryIds);
  const matchedLuxId = discountIds.find((id) => ownedLuxIds.has(id)) || null;
  const matchedLux = matchedLuxId ? luxCatalog.find((lx) => lx && lx.id === matchedLuxId) || null : null;
  const baseCost = Math.max(0, Math.round(toNum(tier.cost)));
  const mult = matchedLux ? (toNum(tier.discountMultiplier) || 1) : 1;
  const sysFx = getCombinedSystemTraitBonuses(run, gameData);
  const traitDiscount = Math.max(0, Math.min(0.55, toNum(sysFx.weddingCostDiscount)));
  const totalMult = mult * (1 - traitDiscount);
  const finalCost = Math.max(0, Math.round(baseCost * totalMult));
  const discountParts = [];
  if (matchedLux && mult < 1) {
    discountParts.push(`${tier.id === 'private_island' ? '自家私人海島' : '自有豪宅'} ${Math.round(mult * 100) / 10} 折（${matchedLux.name}）`);
  }
  if (traitDiscount > 0) {
    discountParts.push(`婚戀詞條 -${Math.round(traitDiscount * 100)}%`);
  }
  return {
    tier,
    baseCost,
    finalCost,
    discounted: finalCost < baseCost,
    discountMultiplier: Number(totalMult.toFixed(4)),
    discountLabel: discountParts.join(' ＋ '),
    ownedVenueId: matchedLux ? matchedLux.id : null,
    ownedVenueName: matchedLux ? matchedLux.name : tier.venueName,
    canAfford: toNum(run?.money) >= finalCost,
  };
}

/**
 * 列出玩家目前持有且可供分配給紅顏知己的私邸／豪宅／海島／超艇清冊。
 */
export function getAssignableEstatesForPartners(run, gameData) {
  const ownedLuxIds = new Set(asArray(run?.wealth?.luxuryIds));
  const luxCatalog = asArray(gameData?.wealth?.luxuries);
  const allowIds = asArray(gameData?.familyAndMarriage?.secretPartnerConfig?.assignableEstateIds);
  const partners = asArray(run?.marriage?.secretPartners);
  const assignedByEstate = {};
  for (const p of partners) {
    if (p && p.assignedEstateId) assignedByEstate[p.assignedEstateId] = p.npcId;
  }
  return allowIds
    .filter((id) => ownedLuxIds.has(id))
    .map((id) => {
      const lx = luxCatalog.find((item) => item && item.id === id);
      if (!lx) return null;
      return {
        id: lx.id,
        name: lx.name,
        category: lx.category,
        costMoney: toNum(lx.costMoney),
        assignedToNpcId: assignedByEstate[lx.id] || null,
      };
    })
    .filter(Boolean);
}
import { isNpcDeceased } from './npc_crises.js';
