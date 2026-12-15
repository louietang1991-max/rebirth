/**
 * family.js — Batch C：戀愛深化、結婚（豪宅/海島/父母線/修羅場聯動）、
 *             首富多紅顏私邸管理與子女養成（保姆縮格／5 里程碑／三代同堂反哺）
 * Pure ES6 module. Zero DOM access.
 */

import { saveMeta, saveRun, createDefaultMarriageState, createDefaultFamilyArchive } from './state.js';
import { getNpcAttachmentInfo, getDynamicNpcBlockDef, getChildCompanionBlockDefs, canPlaceBlock, rotateShape } from './backpack.js';
import { formatMoneyShort, getWealthTierInfo, getWeddingTierPricing, getAssignableEstatesForPartners } from './wealth.js';
import { getCombinedSystemTraitBonuses } from './vitals.js';
import { unlockCgInMeta } from './legacy.js';

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const toNum = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};
const asArray = (v) => (Array.isArray(v) ? v : []);
const clamp = (v, min, max) => Math.min(max, Math.max(min, toNum(v)));

const CORE_SKILLS = ['study', 'work', 'invest', 'social', 'art'];
const SKILL_LABELS = {
  study: '學習研究',
  work: '職場管理',
  invest: '投資理財',
  social: '社交公關',
  art: '藝術創作',
};
const WEDDING_TIER_RANK = {
  registry: 1,
  hotel: 2,
  luxury_estate: 3,
  private_island: 4,
};

function pushLog(run, text, type = 'npc') {
  if (!Array.isArray(run.logs)) run.logs = [];
  run.logs.push({ turn: run.turn || 1, age: run.age || 6, text, type });
  if (run.logs.length > 1000) run.logs.splice(0, run.logs.length - 1000);
}

function findNpc(gameData, npcId) {
  return asArray(gameData?.npcs).find((n) => n && n.id === npcId) || null;
}

export function ensureFamilyState(run) {
  if (!isObj(run)) return null;
  if (!isObj(run.marriage)) {
    run.marriage = createDefaultMarriageState();
  } else {
    const def = createDefaultMarriageState();
    for (const [k, v] of Object.entries(def)) {
      if (run.marriage[k] === undefined) run.marriage[k] = v;
    }
    if (!Array.isArray(run.marriage.secretPartners)) run.marriage.secretPartners = [];
  }
  if (!Array.isArray(run.children)) run.children = [];
  if (!isObj(run.npcState)) run.npcState = {};
  return run.marriage;
}

export function ensureFamilyArchive(meta) {
  if (!isObj(meta)) return null;
  if (!isObj(meta.familyArchive)) {
    meta.familyArchive = createDefaultFamilyArchive();
  } else {
    const def = createDefaultFamilyArchive();
    for (const [k, v] of Object.entries(def)) {
      if (meta.familyArchive[k] === undefined) meta.familyArchive[k] = v;
    }
    if (!Array.isArray(meta.familyArchive.marriedNpcIds)) meta.familyArchive.marriedNpcIds = [];
  }
  return meta.familyArchive;
}

export function getNpcPrimarySkill(npcId, gameData) {
  const mentor = gameData?.skillMastery?.npcSkillMentors?.[npcId];
  if (mentor && CORE_SKILLS.includes(mentor.skill)) return mentor.skill;
  const npc = findNpc(gameData, npcId);
  const portVals = Object.values(npc?.ports || {});
  if (portVals.includes('art')) return 'art';
  if (portVals.includes('invest_home')) return 'invest';
  if (portVals.includes('social')) return 'social';
  if (portVals.includes('study_work')) return 'work';
  return 'study';
}

export function isParentsBlessingEligible(run) {
  const p = run?.parents;
  if (!isObj(p)) return false;
  const anyAlive = Boolean(p.fatherAlive || p.motherAlive);
  if (!anyAlive) return false;
  return Boolean(p.reconciled || toNum(p.harmony) >= 60);
}

export function renderFamilyEventTemplate(templateId, vars = {}, gameData = null) {
  const list = asArray(gameData?.familyAndMarriage?.events);
  const tpl = list.find((e) => e && e.id === templateId);
  if (!tpl) return null;
  const replaceVars = (str) =>
    String(str || '').replace(/\{\{(\w+)\}\}/g, (_, key) =>
      vars[key] !== undefined && vars[key] !== null ? String(vars[key]) : ''
    );
  return {
    ...tpl,
    isFamilyEvent: true,
    kind: tpl.category === 'shuraba' ? 'shuraba' : tpl.category === 'child' ? 'child_milestone' : (tpl.category || 'family'),
    title: replaceVars(tpl.title),
    body: replaceVars(tpl.body),
    description: replaceVars(tpl.body),
    choices: asArray(tpl.choices).map((ch) => ({
      ...ch,
      label: replaceVars(ch.label),
      text: replaceVars(ch.label),
    })),
    overlayNpcId: vars.overlayNpcId || null,
    npcId: vars.overlayNpcId || null,
    vars: { ...vars },
  };
}

export function getSpouseActiveBuff(run, gameData) {
  const m = ensureFamilyState(run);
  if (!m || m.stage !== 'married' || !m.spouseId || m.spouseBuffActive === false) {
    return null;
  }
  const npc = findNpc(gameData, m.spouseId);
  const skill = getNpcPrimarySkill(m.spouseId, gameData);
  const baseBuff = gameData?.familyAndMarriage?.spouseBuffsBySkill?.[skill] || {
    label: '知性同行',
    turnMoodRegen: 4,
    childTalentBonus: 6,
    desc: '配偶長期同行光環',
  };
  const { styleId, style } = getNpcAttachmentInfo(m.spouseId, gameData);
  const buffMult = toNum(style?.spouseBuffMult) || 1;
  return {
    active: true,
    spouseId: m.spouseId,
    spouseName: npc?.name || m.spouseId,
    skill,
    skillLabel: SKILL_LABELS[skill] || skill,
    label: baseBuff.label,
    desc: baseBuff.desc,
    attachmentStyle: styleId,
    attachmentLabel: style?.label || '獨立通達型',
    buffMult,
    turnMoodRegen: Math.round(toNum(baseBuff.turnMoodRegen) * buffMult),
    turnEnergyRegen: Math.round(toNum(baseBuff.turnEnergyRegen) * buffMult),
    checkBonus: Math.round(toNum(baseBuff.checkBonus) * buffMult),
    workIncomeMult: Number((toNum(baseBuff.workIncomeMult) * buffMult).toFixed(3)),
    investRateBonus: Number((toNum(baseBuff.investRateBonus) * buffMult).toFixed(3)),
    luxuryDiscount: toNum(baseBuff.luxuryDiscount),
    npcAffectionMult: Number((toNum(baseBuff.npcAffectionMult) * buffMult).toFixed(3)),
    crisisDiffReduction: Math.round(toNum(baseBuff.crisisDiffReduction) * buffMult),
    worldlyMult: Number((toNum(baseBuff.worldlyMult) * buffMult).toFixed(3)),
    childTalentBonus: Math.round(toNum(baseBuff.childTalentBonus) * buffMult),
  };
}

export function getOtherLovers(run, targetNpcId) {
  if (!isObj(run?.npcState)) return [];
  const secretIds = new Set(asArray(run?.marriage?.secretPartners).map((p) => p?.npcId));
  return Object.entries(run.npcState)
    .filter(([id, st]) => id !== targetNpcId && !secretIds.has(id) && st && st.met && st.relationship === 'lover')
    .map(([id]) => id);
}

export function isSecretPartnerUnlocked(run, gameData) {
  const cfg = gameData?.familyAndMarriage?.secretPartnerConfig || {};
  const threshold = toNum(cfg.unlockNetWorth) || 1e9;
  const tierInfo = getWealthTierInfo(run, gameData);
  if (tierInfo.netWorth >= threshold || toNum(run?.money) >= threshold) return true;
  if (cfg.unlockWithFamilyOffice !== false && toNum(run?.age) >= 40) {
    const hasStaff = asArray(run?.wealth?.staffIds).length > 0;
    const seats = run?.wealth?.partnerSeats || {};
    const hasSeat = Boolean(seats.cio || seats.cho || seats.cco);
    if (hasStaff || hasSeat) return true;
  }
  return false;
}

export function getNpcRomanceStatus(run, npcId, gameData) {
  const m = ensureFamilyState(run);
  const fm = gameData?.familyAndMarriage || {};
  const stages = fm.romanceStages || {};
  const npc = findNpc(gameData, npcId);
  const st = run?.npcState?.[npcId] || null;
  const met = Boolean(st?.met);
  const aff = toNum(st?.affection);
  const age = toNum(run?.age);
  const { styleId, style } = getNpcAttachmentInfo(npcId, gameData);

  const isSpouse = m.stage === 'married' && m.spouseId === npcId;
  const isEngaged = m.stage === 'engaged' && m.spouseId === npcId;
  const secretEntry = m.secretPartners.find((p) => p.npcId === npcId) || null;
  const isLover = !isSpouse && !secretEntry && (isEngaged || st?.relationship === 'lover');

  let stageKey = 'friend';
  let stageLabel = '摯友';
  if (!met) {
    stageKey = 'stranger';
    stageLabel = '未相識';
  } else if (isSpouse) {
    stageKey = 'married';
    stageLabel = stages.married?.label || '合法伴侶';
  } else if (secretEntry) {
    stageKey = 'secret_partner';
    stageLabel = secretEntry.assignedEstateId ? '紅顏知己（私邸）' : '紅顏知己';
  } else if (isEngaged) {
    stageKey = 'engaged';
    stageLabel = stages.engaged?.label || '訂婚同居';
  } else if (isLover) {
    stageKey = 'dating';
    stageLabel = stages.dating?.label || '熱戀交往';
  } else if (aff >= (toNum(stages.ambiguous?.minAffection) || 60)) {
    stageKey = 'ambiguous';
    stageLabel = stages.ambiguous?.label || '曖昧心動';
  } else if (aff < 30) {
    stageLabel = '初識';
  }

  const datingCells = asArray(style.datingShape).flat().filter((v) => v === 1).length;
  const marriedCells = asArray(style.marriedShape).flat().filter((v) => v === 1).length;
  const dynDef = npc ? getDynamicNpcBlockDef(npc, run, gameData) : null;
  const currentCells = dynDef ? asArray(dynDef.shape).flat().filter((v) => v === 1).length : 0;

  const minDatingAff = toNum(stages.dating?.minAffection) || 70;
  const minEngagedAff = toNum(stages.engaged?.minAffection) || 85;
  const minMarriedAff = toNum(stages.married?.minAffection) || 90;
  const minMarriageAge = toNum(stages.engaged?.minAge) || 22;
  const secretCfg = fm.secretPartnerConfig || {};
  const maxPartners = toNum(secretCfg.maxPartners) || 3;
  const minSecretAff = toNum(secretCfg.minAffection) || 75;

  const canConfess = met && !isSpouse && !secretEntry && !isLover && aff >= minDatingAff;
  const canEngage =
    met &&
    !isSpouse &&
    !secretEntry &&
    !isEngaged &&
    isLover &&
    m.stage !== 'married' &&
    age >= minMarriageAge &&
    aff >= minEngagedAff;
  const canMarry =
    met &&
    !isSpouse &&
    !secretEntry &&
    (isEngaged || isLover) &&
    m.stage !== 'married' &&
    age >= minMarriageAge &&
    aff >= minMarriedAff;
  const canAssignSecretPartner =
    met &&
    !isSpouse &&
    !secretEntry &&
    !isEngaged &&
    isSecretPartnerUnlocked(run, gameData) &&
    m.secretPartners.length < maxPartners &&
    aff >= minSecretAff;

  return {
    npcId,
    npcName: npc?.name || npcId,
    met,
    affection: aff,
    stageKey,
    stageLabel,
    isSpouse,
    isEngaged,
    isLover,
    isSecretPartner: Boolean(secretEntry),
    secretEntry,
    attachmentStyle: styleId,
    attachmentLabel: style.label,
    attachmentShortLabel: style.shortLabel,
    attachmentColor: style.badgeColor,
    attachmentDesc: style.desc,
    currentCells,
    datingCells,
    marriedCells,
    canConfess,
    canEngage,
    canMarry,
    canAssignSecretPartner,
    canDivorce: isSpouse,
    otherLoversCount: getOtherLovers(run, npcId).length,
  };
}

/* ------------------------------------------------------------------ */
/* 戀愛深化：告白、訂婚、攤牌之夜、結婚、離婚                            */
/* ------------------------------------------------------------------ */

export function confessToNpc(run, meta, npcId, gameData) {
  const m = ensureFamilyState(run);
  const npc = findNpc(gameData, npcId);
  if (!npc) return { ok: false, reason: '找不到指定角色。' };
  if (isNpcDeceased(run, npcId)) return { ok: false, reason: `${npc.name} 已於本局遇劫離世，無法再進行互動。` };
  const st = run.npcState[npcId];
  if (!st || !st.met) return { ok: false, reason: '尚未認識此角色。' };
  if (m.stage === 'married' && m.spouseId === npcId) {
    return { ok: false, reason: '你們已經是合法伴侶。' };
  }
  if (m.secretPartners.some((p) => p.npcId === npcId)) {
    return { ok: false, reason: '對方目前為紅顏知己關係。' };
  }
  const minAff = toNum(gameData?.familyAndMarriage?.romanceStages?.dating?.minAffection) || 70;
  if (toNum(st.affection) < minAff) {
    return { ok: false, reason: `需好感度達 ${minAff}% 才能正式告白（目前 ${toNum(st.affection)}%）。` };
  }
  if (st.relationship === 'lover') {
    return { ok: false, reason: `你與 ${npc.name} 已經在熱戀交往中。` };
  }
  const pureLoveActive = asArray(run.originConfig?.challengeIds).includes('chal_pure_love');
  if (pureLoveActive) {
    const alreadyMarried = m.stage === 'married' && m.spouseId && m.spouseId !== npcId;
    const existingOtherLovers = getOtherLovers(run, npcId);
    if (alreadyMarried || existingOtherLovers.length > 0) {
      return { ok: false, reason: '本局已簽署「純愛一生契約」，僅能專情於一位靈魂伴侶。' };
    }
  }

  st.relationship = 'lover';
  st.affection = Math.min(100, toNum(st.affection) + 5);
  run.mood = Math.min(100, toNum(run.mood) + 12);
  if (m.stage === 'single' || m.stage === 'divorced') {
    m.stage = 'dating';
  }
  const { style } = getNpcAttachmentInfo(npcId, gameData);
  const datingCells = asArray(style.datingShape).flat().filter((v) => v === 1).length;
  pushLog(
    run,
    `【戀愛深化】你向 ${npc.name} 告白成功，正式步入熱戀交往（${style.label}：時間背包方塊調整為 ${datingCells} 格）。`,
    'npc'
  );
  const event = renderFamilyEventTemplate(
    'fm_confess_success',
    { targetName: npc.name, overlayNpcId: npc.id },
    gameData
  );
  saveRun(run);
  if (isObj(meta)) saveMeta(meta);
  return { ok: true, npc, event };
}

export function proposeEngagement(run, meta, npcId, gameData) {
  const m = ensureFamilyState(run);
  const npc = findNpc(gameData, npcId);
  if (!npc) return { ok: false, reason: '找不到指定角色。' };
  if (isNpcDeceased(run, npcId)) return { ok: false, reason: `${npc.name} 已於本局遇劫離世，無法訂婚。` };
  const st = run.npcState[npcId];
  if (!st || !st.met) return { ok: false, reason: '尚未認識此角色。' };
  if (m.stage === 'married') return { ok: false, reason: '你已有合法配偶，法定婚姻同時僅限一人。' };
  const stages = gameData?.familyAndMarriage?.romanceStages || {};
  const minAge = toNum(stages.engaged?.minAge) || 22;
  const minAff = toNum(stages.engaged?.minAffection) || 85;
  if (toNum(run.age) < minAge) return { ok: false, reason: `需年滿 ${minAge} 歲才可正式訂婚。` };
  if (st.relationship !== 'lover') return { ok: false, reason: '請先向對方告白進入熱戀交往。' };
  if (toNum(st.affection) < minAff) {
    return { ok: false, reason: `需好感度達 ${minAff}% 才可訂婚（目前 ${toNum(st.affection)}%）。` };
  }

  m.stage = 'engaged';
  m.spouseId = npcId;
  m.engagedAge = toNum(run.age);
  st.affection = Math.min(100, toNum(st.affection) + 6);
  run.mood = Math.min(100, toNum(run.mood) + 16);
  run.worldlyScore = toNum(run.worldlyScore) + 350;

  let parentsBlessed = false;
  if (isParentsBlessingEligible(run)) {
    parentsBlessed = true;
    run.money = toNum(run.money) + 50000;
    run.mood = Math.min(100, toNum(run.mood) + 6);
    pushLog(run, `【見家長祝福】父母見你與 ${npc.name} 訂婚，欣慰送上 $50,000 見面紅封！`, 'gold');
  }
  pushLog(run, `【訂婚喜訊】你與 ${npc.name} 正式訂婚，現在可以隨時籌辦婚禮！`, 'gold');
  const event = renderFamilyEventTemplate(
    'fm_engage_proposal',
    { targetName: npc.name, overlayNpcId: npc.id },
    gameData
  );
  saveRun(run);
  if (isObj(meta)) saveMeta(meta);
  return { ok: true, npc, parentsBlessed, event };
}

export function resolveShowdownBeforeWedding(run, meta, targetNpcId, mode, gameData, forceRoll = null) {
  const m = ensureFamilyState(run);
  const others = getOtherLovers(run, targetNpcId);
  const targetNpc = findNpc(gameData, targetNpcId);
  if (others.length === 0) {
    m.jealousyResolved = true;
    saveRun(run);
    return { ok: true, mode, convertedIds: [], affectedIds: [], passed: true };
  }

  if (mode === 'honest') {
    const names = [];
    for (const oid of others) {
      const st = run.npcState[oid];
      if (!st) continue;
      st.relationship = 'friend';
      const n = findNpc(gameData, oid);
      names.push(n ? n.name : oid);
    }
    m.jealousyResolved = true;
    pushLog(
      run,
      `【攤牌之夜 · 真誠告別】你在求婚前向 ${names.join('、')} 坦誠交代，彼此和平退回摯友（無好感懲罰）。`,
      'npc'
    );
    saveRun(run);
    if (isObj(meta)) saveMeta(meta);
    return { ok: true, mode: 'honest', convertedIds: others, affectedIds: [], passed: true };
  }

  // mode === 'conceal'
  const socialLv = toNum(run.skills?.social);
  const roll = forceRoll !== null ? toNum(forceRoll) : Math.random();
  const successProb = clamp(0.15 + socialLv * 0.012, 0.15, 0.92);
  const passed = socialLv >= 65 || roll < successProb;
  m.jealousyResolved = true;
  if (passed) {
    for (const oid of others) {
      if (run.npcState[oid]) run.npcState[oid].relationship = 'friend';
    }
    pushLog(
      run,
      `【攤牌之夜 · 巧妙周旋】憑藉高超社交手腕（社交 Lv.${socialLv}），你低調平息了多線關係風波。`,
      'npc'
    );
    saveRun(run);
    return { ok: true, mode: 'conceal', convertedIds: others, affectedIds: [], passed: true };
  }

  // 隱瞞失敗：全體戀人好感重挫
  const hasPr = asArray(run.wealth?.staffIds).includes('staff_pr');
  const affDrop = hasPr ? 12 : 24;
  const affectedIds = [...others, targetNpcId];
  for (const id of affectedIds) {
    const st = run.npcState[id];
    if (!st) continue;
    st.affection = Math.max(0, toNum(st.affection) - affDrop);
    if (id !== targetNpcId) st.relationship = 'friend';
  }
  run.mood = Math.max(0, toNum(run.mood) - (hasPr ? 8 : 16));
  run.shurabaTotal = toNum(run.shurabaTotal) + 1;
  pushLog(
    run,
    `【攤牌之夜 · 修羅場爆發】隱瞞失敗！與 ${targetNpc?.name || targetNpcId} 等多方對質，相關角色好感 -${affDrop}！`,
    'shuraba'
  );
  saveRun(run);
  if (isObj(meta)) saveMeta(meta);
  return { ok: true, mode: 'conceal', convertedIds: others, affectedIds, passed: false, affDrop };
}

export function holdWedding(run, meta, npcId, tierId, gameData) {
  const m = ensureFamilyState(run);
  const archive = ensureFamilyArchive(meta);
  const npc = findNpc(gameData, npcId);
  if (!npc) return { ok: false, reason: '找不到配偶角色資料。' };
  if (isNpcDeceased(run, npcId)) return { ok: false, reason: `${npc.name} 已於本局遇劫離世，無法辦理婚禮。` };
  const st = run.npcState[npcId];
  if (!st || !st.met) return { ok: false, reason: '尚未認識此角色。' };
  if (m.stage === 'married') return { ok: false, reason: '你已經有合法配偶（如需另覓良緣須先協議離婚）。' };

  const stages = gameData?.familyAndMarriage?.romanceStages || {};
  const minAge = toNum(stages.married?.minAge) || 22;
  const minAff = toNum(stages.married?.minAffection) || 90;
  if (toNum(run.age) < minAge) return { ok: false, reason: `需年滿 ${minAge} 歲才可辦理結婚。` };
  if (toNum(st.affection) < minAff) {
    return { ok: false, reason: `需好感度達 ${minAff}% 才可步入婚姻（目前 ${toNum(st.affection)}%）。` };
  }
  if (st.relationship !== 'lover' && !(m.stage === 'engaged' && m.spouseId === npcId)) {
    return { ok: false, reason: '請先告白交往或訂婚後再籌辦婚禮。' };
  }

  // 多戀人前置《攤牌之夜》檢查
  const otherLovers = getOtherLovers(run, npcId);
  if (otherLovers.length > 0 && !m.jealousyResolved) {
    const showdownEvent = renderFamilyEventTemplate(
      'fm_showdown_night',
      {
        targetName: npc.name,
        loverCount: otherLovers.length + 1,
        overlayNpcId: npc.id,
      },
      gameData
    );
    return {
      ok: false,
      requireShowdown: true,
      otherLovers,
      event: showdownEvent,
      reason: `你目前同時有 ${otherLovers.length + 1} 位戀人，求婚完婚前必須先解決《攤牌之夜》！`,
    };
  }

  const pricing = getWeddingTierPricing(run, tierId, gameData);
  if (!pricing) return { ok: false, reason: '找不到該婚禮檔次設定。' };
  if (toNum(run.money) < pricing.finalCost) {
    return {
      ok: false,
      reason: `資金不足（${pricing.tier.name} 需要 ${formatMoneyShort(pricing.finalCost)}）。`,
    };
  }

  run.money = toNum(run.money) - pricing.finalCost;
  m.stage = 'married';
  m.spouseId = npcId;
  m.marriedAge = toNum(run.age);
  m.weddingTier = pricing.tier.id;
  m.anniversaryCount = 0;
  m.spouseBuffActive = true;
  st.relationship = 'lover';
  st.affection = Math.min(100, Math.max(92, toNum(st.affection) + 5));

  const eff = pricing.tier.effects || {};
  run.mood = Math.min(100, toNum(run.mood) + toNum(eff.mood));
  run.worldlyScore = toNum(run.worldlyScore) + toNum(eff.worldly);
  const allAffGain = toNum(eff.allMetNpcAffection);
  if (allAffGain > 0) {
    for (const [id, nst] of Object.entries(run.npcState)) {
      if (!nst || !nst.met || id === npcId) continue;
      nst.affection = Math.min(nst.moneyTrapped ? 70 : 100, toNum(nst.affection) + allAffGain);
    }
  }

  // 父母線聯動祝福
  let parentsBlessed = false;
  let parentsNote = '';
  const pBonus = gameData?.familyAndMarriage?.parentsBonus || {};
  if (isParentsBlessingEligible(run)) {
    parentsBlessed = true;
    const redPacket = toNum(pBonus.weddingRedPacket) || 200000;
    const pMood = toNum(pBonus.weddingMoodBonus) || 10;
    const pWs = toNum(pBonus.weddingWorldlyBonus) || 600;
    run.money = toNum(run.money) + redPacket;
    run.mood = Math.min(100, toNum(run.mood) + pMood);
    run.worldlyScore = toNum(run.worldlyScore) + pWs;
    parentsNote = `父母在主桌含淚送上祝福與傳家紅包 ${formatMoneyShort(redPacket)}，全場動容。`;
  }

  // 寫入跨周目家族圖鑑
  if (archive) {
    if (!archive.marriedNpcIds.includes(npcId)) archive.marriedNpcIds.push(npcId);
    const prevRank = WEDDING_TIER_RANK[archive.highestWeddingTier] || 0;
    const nextRank = WEDDING_TIER_RANK[pricing.tier.id] || 0;
    if (nextRank > prevRank) archive.highestWeddingTier = pricing.tier.id;
  }

  const spouseBuff = getSpouseActiveBuff(run, gameData);
  const { style } = getNpcAttachmentInfo(npcId, gameData);
  const marriedCells = asArray(style.marriedShape).flat().filter((v) => v === 1).length;
  pushLog(
    run,
    `【盛大完婚】你在「${pricing.ownedVenueName}」舉辦${pricing.tier.name}（花費 ${formatMoneyShort(pricing.finalCost)}${pricing.discounted ? '・自家場地折扣' : ''}），與 ${npc.name} 結為連理！解鎖枕邊人光環「${spouseBuff?.label || '伴侶同行'}」（方塊 ${marriedCells} 格）。`,
    'golden'
  );

  const tplMap = {
    registry: 'fm_wedding_registry',
    hotel: 'fm_wedding_hotel',
    luxury_estate: 'fm_wedding_estate',
    private_island: 'fm_wedding_island',
  };
  const event = renderFamilyEventTemplate(
    tplMap[pricing.tier.id] || 'fm_wedding_registry',
    {
      spouseName: npc.name,
      venueName: pricing.ownedVenueName,
      parentsNote,
      overlayNpcId: npc.id,
    },
    gameData
  );

  const spouseSlug = String(npc.id || '').startsWith('golden_npc_')
    ? String(npc.id).replace('golden_npc_', '')
    : String(npc.id || '');
  const spouseWeddingCg = spouseSlug ? `./assets/game/cg/events/evt_wedding_${spouseSlug}.jpg` : null;
  if (event && spouseWeddingCg) {
    event.cg = spouseWeddingCg;
  }
  if (isObj(meta)) {
    if (spouseWeddingCg) unlockCgInMeta(meta, spouseWeddingCg);
    if (pricing?.tier?.cg) unlockCgInMeta(meta, pricing.tier.cg);
  }

  saveRun(run);
  if (isObj(meta)) saveMeta(meta);
  return { ok: true, pricing, parentsBlessed, spouseBuff, weddingCg: spouseWeddingCg || pricing?.tier?.cg || null, event };
}

export function divorceSpouse(run, meta, gameData) {
  const m = ensureFamilyState(run);
  if (m.stage !== 'married' || !m.spouseId) {
    return { ok: false, reason: '目前沒有已登記的合法婚姻。' };
  }
  const exId = m.spouseId;
  const exNpc = findNpc(gameData, exId);
  const { style } = getNpcAttachmentInfo(exId, gameData);
  const rate = toNum(style?.divorceAlimonyRate) || 0.2;
  const alimony = Math.min(Math.max(0, toNum(run.money)), Math.round(Math.max(0, toNum(run.money)) * rate));
  run.money = Math.max(0, toNum(run.money) - alimony);
  run.mood = Math.max(0, toNum(run.mood) - 12);

  if (run.npcState[exId]) {
    run.npcState[exId].relationship = 'friend';
    run.npcState[exId].affection = Math.max(20, toNum(run.npcState[exId].affection) - 25);
  }
  m.stage = 'divorced';
  m.spouseId = null;
  m.engagedAge = null;
  m.marriedAge = null;
  m.weddingTier = null;
  m.jealousyResolved = false;
  m.divorceCount = toNum(m.divorceCount) + 1;

  // 若背包裡正好擺放著前配偶的膨脹方塊，先退回避免尺寸不一致
  if (Array.isArray(run.backpack?.placedBlocks)) {
    run.backpack.placedBlocks = run.backpack.placedBlocks.filter((b) => !(b && b.isNpcBlock && b.npcId === exId));
  }

  pushLog(
    run,
    `【協議離婚】你與 ${exNpc?.name || exId} 簽署離婚協議，支付贍養費 ${formatMoneyShort(alimony)}；既有子女關係不受影響，今後可重新展開戀情。`,
    'system'
  );
  const event = renderFamilyEventTemplate(
    'fm_divorce_settlement',
    {
      spouseName: exNpc?.name || exId,
      alimonyText: formatMoneyShort(alimony),
      overlayNpcId: exId,
    },
    gameData
  );
  saveRun(run);
  if (isObj(meta)) saveMeta(meta);
  return { ok: true, exSpouseId: exId, alimony, event };
}

/* ------------------------------------------------------------------ */
/* 首富多紅顏私邸管理與曝光修羅場                                        */
/* ------------------------------------------------------------------ */

export function assignSecretPartner(run, meta, npcId, gameData) {
  const m = ensureFamilyState(run);
  const cfg = gameData?.familyAndMarriage?.secretPartnerConfig || {};
  if (asArray(run.originConfig?.challengeIds).includes('chal_pure_love')) {
    return { ok: false, reason: '本局已簽署「純愛一生契約」，禁止開啟紅顏私邸。' };
  }
  if (!isSecretPartnerUnlocked(run, gameData)) {
    return { ok: false, reason: '需總資產達 $10 億或成立家族辦公室後，才可解鎖「安排私邸／紅顏知己」特權。' };
  }
  const npc = findNpc(gameData, npcId);
  if (!npc) return { ok: false, reason: '找不到指定角色。' };
  if (isNpcDeceased(run, npcId)) return { ok: false, reason: `${npc.name} 已於本局遇劫離世，無法安排紅顏私邸。` };
  const st = run.npcState[npcId];
  if (!st || !st.met) return { ok: false, reason: '尚未認識此角色。' };
  if (m.spouseId === npcId) return { ok: false, reason: '對方已是正宮／訂婚對象，不可重複設為紅顏。' };
  if (m.secretPartners.some((p) => p.npcId === npcId)) return { ok: false, reason: `${npc.name} 已在紅顏知己名單中。` };
  const maxP = toNum(cfg.maxPartners) || 3;
  if (m.secretPartners.length >= maxP) return { ok: false, reason: `最多同時安排 ${maxP} 位紅顏知己。` };
  const minAff = toNum(cfg.minAffection) || 75;
  if (toNum(st.affection) < minAff) {
    return { ok: false, reason: `需好感度達 ${minAff}% 才能安排私邸（目前 ${toNum(st.affection)}%）。` };
  }

  const entry = {
    npcId,
    assignedEstateId: null,
    loyalty: 75,
    addedAge: toNum(run.age),
    exposureStrikes: 0,
  };
  m.secretPartners.push(entry);
  // 轉為紅顏管理，不重複計入普通求婚攤牌戀人池
  st.relationship = 'friend';

  pushLog(
    run,
    `【豪門紅顏】你將 ${npc.name} 納為紅顏知己（未分私邸時佔 6 格；分配閒置豪宅或海島可縮回 3–4 格並大幅降低供養費）。`,
    'gold'
  );
  saveRun(run);
  if (isObj(meta)) saveMeta(meta);
  return { ok: true, partner: entry };
}

export function allocateEstateToPartner(run, meta, npcId, estateId, gameData) {
  const m = ensureFamilyState(run);
  const partner = m.secretPartners.find((p) => p.npcId === npcId);
  if (!partner) return { ok: false, reason: '該角色不在紅顏知己名單中。' };
  const npc = findNpc(gameData, npcId);

  if (!estateId) {
    partner.assignedEstateId = null;
    pushLog(run, `【私邸調整】已收回分配給 ${npc?.name || npcId} 的私邸，對方陪伴需求恢復為 6 格。`, 'system');
    saveRun(run);
    return { ok: true, partner, event: null };
  }

  const estates = getAssignableEstatesForPartners(run, gameData);
  const targetEstate = estates.find((e) => e.id === estateId);
  if (!targetEstate) {
    return { ok: false, reason: '你尚未持有此豪宅／海島資產，或該資產不可作為私邸分配。' };
  }
  if (targetEstate.assignedToNpcId && targetEstate.assignedToNpcId !== npcId) {
    const holder = findNpc(gameData, targetEstate.assignedToNpcId);
    return { ok: false, reason: `「${targetEstate.name}」目前已分配給 ${holder?.name || targetEstate.assignedToNpcId}，同一處私邸不可重複分配。` };
  }

  partner.assignedEstateId = estateId;
  partner.loyalty = Math.min(100, toNum(partner.loyalty) + 18);
  pushLog(
    run,
    `【私邸贈鑰】將「${targetEstate.name}」分配給紅顏 ${npc?.name || npcId}：時間背包方塊縮回基礎尺寸，每回合供養費降至 35%，忠誠度升至 ${partner.loyalty}%！`,
    'gold'
  );
  const event = renderFamilyEventTemplate(
    'fm_secret_partner_estate',
    {
      partnerName: npc?.name || npcId,
      venueName: targetEstate.name,
      overlayNpcId: npcId,
    },
    gameData
  );
  saveRun(run);
  if (isObj(meta)) saveMeta(meta);
  return { ok: true, partner, estate: targetEstate, event };
}

export function removeSecretPartner(run, meta, npcId, gameData) {
  const m = ensureFamilyState(run);
  const idx = m.secretPartners.findIndex((p) => p.npcId === npcId);
  if (idx < 0) return { ok: false, reason: '該角色不在紅顏知己名單中。' };
  m.secretPartners.splice(idx, 1);
  const npc = findNpc(gameData, npcId);
  pushLog(run, `【紅顏告別】你已和平結束與 ${npc?.name || npcId} 的私邸紅顏安排。`, 'system');
  saveRun(run);
  if (isObj(meta)) saveMeta(meta);
  return { ok: true };
}

export function calculateSecretPartnerExposureRisk(run, gameData) {
  const m = ensureFamilyState(run);
  if (!m || m.secretPartners.length === 0) return 0;
  const cfg = gameData?.familyAndMarriage?.secretPartnerConfig || {};
  const basePer = toNum(cfg.baseExposurePerPartner) || 0.14;
  let raw = 0;
  for (const p of m.secretPartners) {
    raw += p.assignedEstateId ? basePer * 0.72 : basePer * 1.15;
  }
  let sensitivity = 0.8;
  if (m.stage === 'married' && m.spouseId) {
    const { style } = getNpcAttachmentInfo(m.spouseId, gameData);
    sensitivity = toNum(style?.exposureSensitivity) || 1.0;
  }
  raw *= sensitivity;
  const socialLv = toNum(run.skills?.social);
  raw -= socialLv * (toNum(cfg.socialMitigationPerLevel) || 0.0025);
  const hasPr = asArray(run.wealth?.staffIds).includes('staff_pr');
  if (hasPr) {
    raw *= 1 - (toNum(cfg.prStaffReduction) || 0.35);
  }
  const sysFx = getCombinedSystemTraitBonuses(run, gameData);
  const expMult = toNum(sysFx.secretExposureMult) || 1;
  if (expMult !== 1) {
    raw *= expMult;
  }
  const cap = toNum(cfg.maxExposureChance) || 0.72;
  return Number(clamp(raw, 0.03, cap).toFixed(4));
}

export function resolveBillionaireShurabaChoice(run, meta, partnerNpcId, mode, gameData, forceRoll = null) {
  const m = ensureFamilyState(run);
  const cfg = gameData?.familyAndMarriage?.secretPartnerConfig || {};
  const pen = cfg.shurabaPenalty || {};
  const hasPr = asArray(run.wealth?.staffIds).includes('staff_pr');
  const prMult = hasPr ? 0.5 : 1.0;
  const spouseId = m.spouseId;
  const spouseNpc = spouseId ? findNpc(gameData, spouseId) : null;
  const partnerEntry = m.secretPartners.find((p) => p.npcId === partnerNpcId) || m.secretPartners[0] || null;

  const baseHush = Math.max(
    toNum(pen.hushMoneyMin) || 5000000,
    Math.round(Math.max(0, toNum(run.money)) * (toNum(pen.hushMoneyRate) || 0.06))
  );
  const hushCost = Math.round(baseHush * prMult);

  if (mode === 'pay') {
    const paid = Math.min(toNum(run.money), hushCost);
    run.money = Math.max(0, toNum(run.money) - paid);
    const smallAffDrop = Math.round(Math.abs(toNum(pen.spouseAffection) || 24) * 0.3 * prMult);
    if (spouseId && run.npcState[spouseId]) {
      run.npcState[spouseId].affection = Math.max(0, toNum(run.npcState[spouseId].affection) - smallAffDrop);
    }
    run.mood = Math.max(0, toNum(run.mood) - Math.round(6 * prMult));
    pushLog(
      run,
      `【豪門修羅場 · 重金壓下】斥資 ${formatMoneyShort(paid)} 緊急公關並贈送天價珠寶安撫 ${spouseNpc?.name || '正宮'}（好感僅 -${smallAffDrop}）${hasPr ? '（公關團隊減傷生效）' : ''}。`,
      'shuraba'
    );
    saveRun(run);
    if (isObj(meta)) saveMeta(meta);
    return { ok: true, mode: 'pay', paid, spouseAffDrop: smallAffDrop, worldlyDrop: 0, prReduced: hasPr };
  }

  // mode === 'talk'
  const socialLv = toNum(run.skills?.social);
  const roll = forceRoll !== null ? toNum(forceRoll) : Math.random();
  const passed = socialLv >= 72 || roll < clamp(0.18 + socialLv * 0.01, 0.18, 0.85);
  if (passed) {
    const minorDrop = Math.round(6 * prMult);
    if (spouseId && run.npcState[spouseId]) {
      run.npcState[spouseId].affection = Math.max(0, toNum(run.npcState[spouseId].affection) - minorDrop);
    }
    pushLog(run, `【豪門修羅場 · 公關化險】憑藉頂級社交手腕成功壓下緋聞頭條（正宮好感僅 -${minorDrop}）。`, 'npc');
    saveRun(run);
    return { ok: true, mode: 'talk', passed: true, spouseAffDrop: minorDrop, worldlyDrop: 0, prReduced: hasPr };
  }

  const spouseAffDrop = Math.round(Math.abs(toNum(pen.spouseAffection) || 24) * prMult);
  const moodDrop = Math.round(Math.abs(toNum(pen.mood) || 18) * prMult);
  const worldlyDrop = Math.round(Math.abs(toNum(pen.worldly) || 1200) * prMult);
  const partnerDrop = Math.round(Math.abs(toNum(pen.partnerLoyalty) || 20) * prMult);

  if (spouseId && run.npcState[spouseId]) {
    run.npcState[spouseId].affection = Math.max(0, toNum(run.npcState[spouseId].affection) - spouseAffDrop);
  }
  if (partnerEntry) {
    partnerEntry.loyalty = Math.max(0, toNum(partnerEntry.loyalty) - partnerDrop);
    partnerEntry.exposureStrikes = toNum(partnerEntry.exposureStrikes) + 1;
  }
  run.mood = Math.max(0, toNum(run.mood) - moodDrop);
  run.worldlyScore = Math.max(0, toNum(run.worldlyScore) - worldlyDrop);
  run.shurabaTotal = toNum(run.shurabaTotal) + 1;
  pushLog(
    run,
    `【豪門修羅場爆發】緋聞登上頭條！正宮好感 -${spouseAffDrop}、心態 -${moodDrop}、世俗分 -${worldlyDrop}${hasPr ? '（公關團隊減半傷害）' : ''}！`,
    'shuraba'
  );
  saveRun(run);
  if (isObj(meta)) saveMeta(meta);
  return { ok: true, mode: 'talk', passed: false, spouseAffDrop, moodDrop, worldlyDrop, prReduced: hasPr };
}

/* ------------------------------------------------------------------ */
/* 子女養成：生育／領養、保姆縮格、5 大成長里程碑與三代同堂反哺           */
/* ------------------------------------------------------------------ */

export function canPlanChild(run, gameData) {
  const m = ensureFamilyState(run);
  const cfg = gameData?.familyAndMarriage?.childConfig || {};
  const maxC = toNum(cfg.maxChildren) || 2;
  if (run.children.length >= maxC) {
    return { allowed: false, isAdoptedOnly: false, reason: `最多可撫養 ${maxC} 名子女。` };
  }
  const age = toNum(run.age);
  const minAge = toNum(cfg.minParentAge) || 23;
  const maxAge = toNum(cfg.maxParentAge) || 55;
  if (m.stage === 'married') {
    if (age < minAge || age > maxAge) {
      return { allowed: false, isAdoptedOnly: false, reason: `生育或領養適齡為 ${minAge}–${maxAge} 歲（目前 ${age} 歲）。` };
    }
    return { allowed: true, isAdoptedOnly: false, reason: null };
  }
  const singleAge = toNum(cfg.singleAdoptMinAge) || 30;
  const singleMoney = toNum(cfg.singleAdoptMinMoney) || 5000000;
  if (age >= singleAge && age <= maxAge && toNum(run.money) >= singleMoney) {
    return { allowed: true, isAdoptedOnly: true, reason: null };
  }
  return {
    allowed: false,
    isAdoptedOnly: true,
    reason: `需先結婚（${minAge}–${maxAge} 歲）或單身滿 ${singleAge} 歲且資產達 ${formatMoneyShort(singleMoney)} 領養。`,
  };
}

export function planChild(run, meta, options = {}, gameData = null) {
  const check = canPlanChild(run, gameData);
  if (!check.allowed) return { ok: false, reason: check.reason };
  const cfg = gameData?.familyAndMarriage?.childConfig || {};
  const gender = options.gender === 'M' || options.gender === 'F' ? options.gender : Math.random() < 0.5 ? 'F' : 'M';
  const pool = asArray(cfg.namePool?.[gender]);
  const usedNames = new Set(run.children.map((c) => c.name));
  const defaultName = pool.find((nm) => !usedNames.has(nm)) || (gender === 'M' ? '林星宇' : '林星澄');
  const customName = typeof options.name === 'string' && options.name.trim().length > 0
    ? options.name.trim().slice(0, 12)
    : defaultName;

  // 繼承玩家最高技能與配偶主專長中較強的一項
  let bestSkill = 'study';
  let bestVal = -1;
  for (const sk of CORE_SKILLS) {
    const v = toNum(run.skills?.[sk]);
    if (v > bestVal) {
      bestVal = v;
      bestSkill = sk;
    }
  }
  const spouseBuff = getSpouseActiveBuff(run, gameData);
  if (spouseBuff && spouseBuff.skill && bestVal < 35) {
    bestSkill = spouseBuff.skill;
  }

  let initTalent = clamp(24 + Math.floor(bestVal * 0.25) + toNum(spouseBuff?.childTalentBonus), 20, 65);
  let initBond = 65;
  let parentsBlessed = false;
  let parentsNote = '';
  const pBonus = gameData?.familyAndMarriage?.parentsBonus || {};
  if (isParentsBlessingEligible(run)) {
    parentsBlessed = true;
    const redPacket = toNum(pBonus.birthRedPacket) || 150000;
    const bondAdd = toNum(pBonus.birthChildBondBonus) || 15;
    run.money = toNum(run.money) + redPacket;
    initBond = Math.min(100, initBond + bondAdd);
    parentsNote = `父母歡喜抱孫，送上滿月紅包 ${formatMoneyShort(redPacket)}，孩子初始親密度 +${bondAdd}！`;
  }

  const child = {
    id: `child_${run.children.length + 1}_${toNum(run.turn)}`,
    name: customName,
    gender,
    bornAge: toNum(run.age),
    age: 0,
    isAdopted: Boolean(check.isAdoptedOnly || options.isAdopted),
    talentSkill: bestSkill,
    talentScore: initTalent,
    bond: initBond,
    nannyOutsourced: false,
    milestonesDone: ['birth'],
    careerTitle: null,
    isProdigy: false,
    familyOfficeSeat: false,
    legacyActive: false,
  };
  run.children.push(child);
  run.mood = Math.min(100, toNum(run.mood) + 20);
  run.worldlyScore = toNum(run.worldlyScore) + 600;

  pushLog(
    run,
    `【新生命降臨】歡迎孩子「${child.name}」來到家中（繼承天賦：${SKILL_LABELS[child.talentSkill]}，初始天賦 ${child.talentScore}、親密 ${child.bond}）！0–12 歲期間時間背包將提供「親子陪伴」萬用方塊。`,
    'golden'
  );
  const event = renderFamilyEventTemplate(
    'fm_child_birth',
    {
      childName: child.name,
      parentsNote,
      overlayNpcId: run.marriage?.spouseId || null,
    },
    gameData
  );
  saveRun(run);
  if (isObj(meta)) saveMeta(meta);
  return { ok: true, child, parentsBlessed, event };
}

export function toggleChildNanny(run, meta, childId, gameData) {
  ensureFamilyState(run);
  const child = run.children.find((c) => c && c.id === childId);
  if (!child) return { ok: false, reason: '找不到指定子女資料。' };
  const range = asArray(gameData?.familyAndMarriage?.childConfig?.companionAgeRange);
  const maxCompAge = range.length === 2 ? toNum(range[1]) : 12;
  if (toNum(child.age) > maxCompAge) {
    return { ok: false, reason: `${child.name} 已滿 ${toNum(child.age)} 歲，不再需要保姆照料。` };
  }

  child.nannyOutsourced = !child.nannyOutsourced;

  // 若時間背包中已擺放此子女方塊，同步調整形狀（如從 2 格變回 4 格發生碰撞則安全移回待放區）
  if (isObj(run.backpack) && Array.isArray(run.backpack.placedBlocks)) {
    const cDef = getChildCompanionBlockDefs(run, gameData).find((d) => d.childId === child.id);
    const idx = run.backpack.placedBlocks.findIndex((b) => b && b.isChildBlock && b.childId === child.id);
    if (idx >= 0 && cDef) {
      const blk = run.backpack.placedBlocks[idx];
      const nextShape = rotateShape(cDef.shape, blk.rotation || 0);
      if (canPlaceBlock(run.backpack, nextShape, blk.r, blk.c, blk.instanceId).valid) {
        blk.shape = nextShape;
      } else {
        run.backpack.placedBlocks.splice(idx, 1);
      }
    }
  }

  const upkeep = toNum(gameData?.familyAndMarriage?.childConfig?.nannyUpkeepPerTurn) || 80000;
  pushLog(
    run,
    child.nannyOutsourced
      ? `【頂級保姆啟用】已為 ${child.name} 聘請家政保姆（每回合 ${formatMoneyShort(upkeep)}），親子方塊縮至 2 格！`
      : `【親力親為】已停用 ${child.name} 的保姆外判，親子方塊恢復 4 格全額天賦與親密度成長。`,
    'system'
  );
  saveRun(run);
  if (isObj(meta)) saveMeta(meta);
  return { ok: true, child };
}

export function applyChildMilestoneChoice(run, meta, childId, choiceOrMilestoneKey, maybeChoiceIdOrGameData, maybeGameData = null) {
  ensureFamilyState(run);
  const child = run.children.find((c) => c && c.id === childId);
  if (!child) return { ok: false, reason: '找不到指定子女。' };
  let choice = isObj(choiceOrMilestoneKey) ? choiceOrMilestoneKey : null;
  const gameData = isObj(choiceOrMilestoneKey) ? maybeChoiceIdOrGameData : maybeGameData;
  if (!choice && isObj(maybeChoiceIdOrGameData)) {
    choice = maybeChoiceIdOrGameData;
  }
  if (!choice && typeof maybeChoiceIdOrGameData === 'string' && gameData) {
    const tplList = asArray(gameData?.familyAndMarriage?.events);
    for (const tpl of tplList) {
      const hit = asArray(tpl?.choices).find((c) => c && c.id === maybeChoiceIdOrGameData);
      if (hit) {
        choice = hit;
        break;
      }
    }
  }
  if (!isObj(choice)) return { ok: true, child, text: `${child.name} 的成長抉擇已記錄。` };
  const cd = isObj(choice.childDelta) ? choice.childDelta : {};
  if (cd.talentScore) child.talentScore = clamp(toNum(child.talentScore) + toNum(cd.talentScore), 0, 100);
  if (cd.bond) child.bond = clamp(toNum(child.bond) + toNum(cd.bond), 0, 100);
  const eff = isObj(choice.effects) ? choice.effects : {};
  if (eff.money) run.money = Math.max(0, toNum(run.money) + toNum(eff.money));
  if (eff.mood) run.mood = clamp(toNum(run.mood) + toNum(eff.mood), 0, 100);
  if (eff.energy) run.energy = clamp(toNum(run.energy) + toNum(eff.energy), 0, 100);
  if (eff.health) run.health = clamp(toNum(run.health) + toNum(eff.health), 0, 130);
  if (eff.worldly) run.worldlyScore = toNum(run.worldlyScore) + toNum(eff.worldly);
  saveRun(run);
  if (isObj(meta)) saveMeta(meta);
  const narrative = choice.successText ? String(choice.successText).replace(/\{\{childName\}\}/g, child.name).trim() : '';
  const suffix = narrative ? ` ${narrative}` : '';
  return { ok: true, child, text: `已為 ${child.name} 選擇「${choice.label || choice.text || '成長方向'}」！${suffix}` };
}

/* ------------------------------------------------------------------ */
/* 回合結算與回合推進接點（由 js/engine.js 呼叫）                         */
/* ------------------------------------------------------------------ */

export function applyFamilyTurnResolution(run, meta, evaluation, gameData) {
  const m = ensureFamilyState(run);
  const fm = gameData?.familyAndMarriage;
  if (!m || !fm) return { shurabaEvent: null };

  // 1. 配偶枕邊人光環每回合收益
  const spouseBuff = getSpouseActiveBuff(run, gameData);
  if (spouseBuff) {
    if (spouseBuff.turnMoodRegen > 0) run.mood = Math.min(100, toNum(run.mood) + spouseBuff.turnMoodRegen);
    if (spouseBuff.turnEnergyRegen > 0) run.energy = Math.min(100, toNum(run.energy) + spouseBuff.turnEnergyRegen);
    if (spouseBuff.workIncomeMult > 0) {
      const bonusCash = Math.round(Math.max(1500, toNum(run.skills?.work) * 600) * spouseBuff.workIncomeMult);
      run.money = toNum(run.money) + bonusCash;
    }
    if (spouseBuff.investRateBonus > 0 && toNum(run.money) > 0) {
      const capGain = Math.round(Math.min(5e8, toNum(run.money) * 0.015 * spouseBuff.investRateBonus));
      if (capGain > 0) run.money = toNum(run.money) + capGain;
    }
    if (spouseBuff.worldlyMult > 0) {
      run.worldlyScore = toNum(run.worldlyScore) + Math.round(80 * spouseBuff.worldlyMult);
    }
  }

  // 2. 首富紅顏每回合供養費、忠誠度與曝光檢定
  const secCfg = fm.secretPartnerConfig || {};
  const placedNpcIds = new Set(
    asArray(evaluation?.perBlockSummary)
      .filter((b) => b && b.isNpcBlock && !b.isChildBlock && b.npcId)
      .map((b) => b.npcId)
  );
  let totalPartnerUpkeep = 0;
  for (const p of m.secretPartners) {
    const baseUp = toNum(secCfg.baseUpkeepPerTurn) || 180000;
    const cost = p.assignedEstateId ? Math.round(baseUp * (toNum(secCfg.estateUpkeepMultiplier) || 0.35)) : baseUp;
    totalPartnerUpkeep += cost;
    if (p.assignedEstateId) {
      p.loyalty = Math.min(100, toNum(p.loyalty) + 4);
    } else if (placedNpcIds.has(p.npcId)) {
      p.loyalty = Math.min(100, toNum(p.loyalty) + 3);
    } else {
      p.loyalty = Math.max(0, toNum(p.loyalty) - 4);
    }
  }
  if (totalPartnerUpkeep > 0) {
    run.money = Math.max(0, toNum(run.money) - totalPartnerUpkeep);
  }

  // 曝光判定（僅當有紅顏且已婚時才觸發豪門修羅場）
  let shurabaEvent = null;
  if (m.stage === 'married' && m.spouseId && m.secretPartners.length > 0) {
    const risk = calculateSecretPartnerExposureRisk(run, gameData);
    const roll = run._forceExposureRoll !== undefined ? toNum(run._forceExposureRoll) : Math.random();
    if (run._forceExposureRoll !== undefined) delete run._forceExposureRoll;
    if (roll < risk) {
      const exposed = m.secretPartners[Math.floor(Math.random() * m.secretPartners.length)] || m.secretPartners[0];
      const partnerNpc = findNpc(gameData, exposed.npcId);
      const spouseNpc = findNpc(gameData, m.spouseId);
      const hasPr = asArray(run.wealth?.staffIds).includes('staff_pr');
      const pen = secCfg.shurabaPenalty || {};
      const baseHush = Math.max(
        toNum(pen.hushMoneyMin) || 5000000,
        Math.round(Math.max(0, toNum(run.money)) * (toNum(pen.hushMoneyRate) || 0.06))
      );
      const hushCost = hasPr ? Math.round(baseHush * 0.5) : baseHush;
      shurabaEvent = renderFamilyEventTemplate(
        'fm_billionaire_shuraba',
        {
          partnerName: partnerNpc?.name || exposed.npcId,
          spouseName: spouseNpc?.name || m.spouseId,
          hushCostText: formatMoneyShort(hushCost),
          prNote: hasPr ? '（你的公關與律政團隊已緊急進場，所有損失與公關費減半！）' : '',
          overlayNpcId: m.spouseId,
        },
        gameData
      );
      if (shurabaEvent) {
        shurabaEvent.partnerNpcId = exposed.npcId;
        shurabaEvent.partnerId = exposed.npcId;
        shurabaEvent.hushCost = hushCost;
      }
    }
  }

  // 3. 子女親子陪伴、保姆費與 30 歲以上反哺結算
  const cCfg = fm.childConfig || {};
  const gCfg = cCfg.turnGrowth || {};
  const range = asArray(cCfg.companionAgeRange);
  const maxCompAge = range.length === 2 ? toNum(range[1]) : 12;
  const accMap = new Map(asArray(evaluation?.accompaniedChildren).map((item) => [item.childId, item]));
  const nannyFee = toNum(cCfg.nannyUpkeepPerTurn) || 80000;
  const sysFx = getCombinedSystemTraitBonuses(run, gameData, meta);
  const childGrowthMult = 1 + clamp(toNum(sysFx.childGrowthBonus), 0, 0.85);

  for (const child of run.children) {
    if (!child) continue;
    const cAge = toNum(child.age);
    if (cAge <= maxCompAge) {
      let nannyActive = Boolean(child.nannyOutsourced);
      if (nannyActive) {
        if (toNum(run.money) >= nannyFee) {
          run.money = toNum(run.money) - nannyFee;
        } else {
          nannyActive = false;
          child.nannyOutsourced = false;
          pushLog(run, `【保姆暫停】資金不足以支付 ${child.name} 的保姆費（${formatMoneyShort(nannyFee)}），已暫停外判。`, 'system');
        }
      }
      const acc = accMap.get(child.id);
      const spouseChildBoost = Math.round(toNum(spouseBuff?.childTalentBonus) * 0.25);
      const studyLv = toNum(run.skills?.study);
      const passiveChildTalent = asArray(gameData?.skillMastery?.perks?.study).reduce(
        (sum, p) => (p && studyLv >= toNum(p.level) ? sum + toNum(p.effects?.passiveChildTalentBonus) : sum),
        0
      );
      if (acc) {
        const mult = nannyActive ? (toNum(gCfg.nannyAccompaniedMult) || 0.65) : 1;
        const studyMentorAdd = passiveChildTalent > 0 ? Math.round(passiveChildTalent * 0.6) : 0;
        const tGain = Math.max(1, Math.round(((toNum(gCfg.accompaniedTalent) || 7) * mult + spouseChildBoost + studyMentorAdd) * childGrowthMult));
        const bGain = Math.max(1, Math.round((toNum(gCfg.accompaniedBond) || 8) * mult * (1 + clamp(toNum(sysFx.childGrowthBonus) * 0.5, 0, 0.45))));
        child.talentScore = clamp(toNum(child.talentScore) + tGain, 0, 100);
        child.bond = clamp(toNum(child.bond) + bGain, 0, 100);
        pushLog(
          run,
          `【親子時光】本回合陪伴 ${child.name}${nannyActive ? '（保姆減壓）' : '（親力親為）'}：天賦 +${tGain}（${child.talentScore}）、親密 +${bGain}（${child.bond}）。`,
          'npc'
        );
      } else {
        const tGain = Math.max(1, Math.round(((toNum(gCfg.unaccompaniedTalent) || 2) + passiveChildTalent) * childGrowthMult));
        const rawBondDelta = nannyActive ? (toNum(gCfg.nannyUnaccompaniedBond) || -1) : (toNum(gCfg.unaccompaniedBond) || -4);
        const bDelta = passiveChildTalent > 0 ? Math.max(0, rawBondDelta) : rawBondDelta;
        child.talentScore = clamp(toNum(child.talentScore) + tGain, 0, 100);
        child.bond = clamp(toNum(child.bond) + bDelta, 0, 100);
      }
    }

    // 30 歲以上高親密子女三代同堂反哺
    if (child.legacyActive) {
      const baseCash = toNum(cCfg.legacyTurnCashBase) || 120000;
      const prodigyMult = child.isProdigy ? 2.0 : 1.0;
      const foMult = child.familyOfficeSeat ? 1.5 : 1.0;
      const cashBack = Math.round(baseCash * prodigyMult * foMult);
      const wsBack = Math.round((toNum(cCfg.legacyTurnWorldly) || 160) * prodigyMult);
      run.money = Math.min(9.99e13, toNum(run.money) + cashBack);
      run.worldlyScore = toNum(run.worldlyScore) + wsBack;
      run.mood = Math.min(100, toNum(run.mood) + 3);
      pushLog(
        run,
        `【三代同堂反哺】${child.name}（${child.careerTitle || '成材子女'}）孝親反哺 +${formatMoneyShort(cashBack)}、世俗分 +${wsBack}！`,
        'gold'
      );
    }
  }

  return { shurabaEvent };
}

export function advanceFamilyTurn(run, meta, gameData, ageStep = 1) {
  const m = ensureFamilyState(run);
  const archive = ensureFamilyArchive(meta);
  const fm = gameData?.familyAndMarriage;
  if (!m || !fm) return { triggeredEvents: [] };
  const triggeredEvents = [];

  // 1. 配偶婚後好感不衰減保護 & 每滿 5 年結婚紀念日事件
  if (m.stage === 'married' && m.spouseId) {
    const spSt = run.npcState?.[m.spouseId];
    if (spSt && toNum(spSt.affection) < 85 && m.divorceCount === 0) {
      // 除非觸發修羅場大扣分，日常不因未陪伴而自然跌破穩定區
    }
    const yearsMarried = Math.floor(toNum(run.age) - toNum(m.marriedAge));
    const expectedAnniv = Math.floor(yearsMarried / 5);
    if (yearsMarried >= 5 && expectedAnniv > toNum(m.anniversaryCount)) {
      m.anniversaryCount = expectedAnniv;
      const spNpc = findNpc(gameData, m.spouseId);
      const ev = renderFamilyEventTemplate(
        'fm_anniversary_5y',
        {
          spouseName: spNpc?.name || m.spouseId,
          anniversaryYears: expectedAnniv * 5,
          overlayNpcId: m.spouseId,
        },
        gameData
      );
      if (ev) triggeredEvents.push(ev);
      pushLog(run, `【結婚 ${expectedAnniv * 5} 週年】與 ${spNpc?.name || m.spouseId} 迎來結婚紀念日！`, 'gold');
    }
  }

  // 2. 子女年齡推進與 5 大里程碑觸發
  const cCfg = fm.childConfig || {};
  const deltaAge = Math.max(1, Math.round(toNum(ageStep) || 1));
  const prodigyThresh = toNum(cCfg.prodigyThreshold) || 85;
  const legacyBondThresh = toNum(cCfg.legacyBondThreshold) || 80;
  const titlesMap = cCfg.careerTitlesBySkill || {};

  for (const child of run.children) {
    if (!child) continue;
    child.age = toNum(child.age) + deltaAge;
    if (!Array.isArray(child.milestonesDone)) child.milestonesDone = [];

    // 4 歲：抓周與天賦啟蒙
    if (child.age >= 4 && !child.milestonesDone.includes('enlightenment')) {
      child.milestonesDone.push('enlightenment');
      const ev = renderFamilyEventTemplate(
        'fm_child_enlightenment',
        {
          childName: child.name,
          talentLabel: SKILL_LABELS[child.talentSkill] || child.talentSkill,
          overlayNpcId: m.spouseId || null,
        },
        gameData
      );
      if (ev) {
        ev.childId = child.id;
        ev.milestoneKey = 'enlightenment';
        triggeredEvents.push(ev);
      }
      pushLog(run, `【子女里程碑】${child.name} 滿 ${child.age} 歲，觸發「抓周與天賦啟蒙」！`, 'gold');
    }

    // 14 歲：青春期岔路抉擇（親子方塊 13 歲起已自然退場）
    if (child.age >= 14 && !child.milestonesDone.includes('teen')) {
      child.milestonesDone.push('teen');
      child.nannyOutsourced = false;
      const ev = renderFamilyEventTemplate(
        'fm_child_teen',
        {
          childName: child.name,
          overlayNpcId: m.spouseId || null,
        },
        gameData
      );
      if (ev) {
        ev.childId = child.id;
        ev.milestoneKey = 'teen';
        triggeredEvents.push(ev);
      }
      pushLog(run, `【子女里程碑】${child.name} 步入青春期（親子方塊退場，空間釋放）！`, 'npc');
    }

    // 22 歲：成年畢業與立業
    if (child.age >= 22 && !child.milestonesDone.includes('career')) {
      child.milestonesDone.push('career');
      child.isProdigy = toNum(child.talentScore) >= prodigyThresh;
      const skillTitles = titlesMap[child.talentSkill] || { normal: '專業菁英', prodigy: '世代奇才' };
      child.careerTitle = child.isProdigy ? skillTitles.prodigy : skillTitles.normal;
      if (archive) {
        archive.childrenRaisedCount = toNum(archive.childrenRaisedCount) + 1;
        if (child.isProdigy) archive.prodigyChildrenCount = toNum(archive.prodigyChildrenCount) + 1;
      }
      run.worldlyScore = toNum(run.worldlyScore) + (child.isProdigy ? 3200 : 1400);
      const ev = renderFamilyEventTemplate(
        'fm_child_career',
        {
          childName: child.name,
          careerTitle: child.careerTitle,
          prodigyNote: child.isProdigy ? '（獲封「世代神童」，寫入跨周目家族圖鑑！）' : '',
          overlayNpcId: m.spouseId || null,
        },
        gameData
      );
      if (ev) {
        ev.childId = child.id;
        ev.milestoneKey = 'career';
        triggeredEvents.push(ev);
      }
      pushLog(
        run,
        `【子女立業】${child.name} 22 歲成年畢業，成為「${child.careerTitle}」${child.isProdigy ? '（世代神童！）' : ''}！`,
        'golden'
      );
    }

    // 30 歲：三代同堂與晚年反哺
    if (child.age >= 30 && !child.milestonesDone.includes('legacy')) {
      child.milestonesDone.push('legacy');
      const highBond = toNum(child.bond) >= legacyBondThresh;
      const hasFo =
        toNum(run.age) >= 40 &&
        (asArray(run.wealth?.staffIds).length > 0 || Boolean(run.wealth?.partnerSeats?.cio || run.wealth?.partnerSeats?.cho || run.wealth?.partnerSeats?.cco));
      let legacyNote = '';
      if (highBond) {
        child.legacyActive = true;
        if (archive) archive.threeGenerationsEver = true;
        if (hasFo) child.familyOfficeSeat = true;
        legacyNote = child.familyOfficeSeat
          ? '孩子接下家族辦公室傳承席位，每回合反哺豐厚現金流與聲望，讓你晚年無憂。'
          : '孩子每回合固定孝親反哺並常回家探望，家中笑聲不斷。';
      } else {
        legacyNote = '雖因早年聚少離多略顯生疏，孩子仍在佳節帶著孫輩回來團聚。';
      }
      const ev = renderFamilyEventTemplate(
        'fm_child_legacy',
        {
          childName: child.name,
          legacyNote,
          overlayNpcId: m.spouseId || null,
        },
        gameData
      );
      if (ev) {
        ev.childId = child.id;
        ev.milestoneKey = 'legacy';
        triggeredEvents.push(ev);
      }
      pushLog(run, `【三代同堂】${child.name} 已滿 30 歲！${legacyNote}`, 'golden');
    }
  }

  return { triggeredEvents };
}

/* ------------------------------------------------------------------ */
/* 家庭與子女介面彙整（供 UI 面板與結局傳記讀取）                          */
/* ------------------------------------------------------------------ */

export function getFamilySummary(run, meta, gameData) {
  const m = ensureFamilyState(run);
  const archive = ensureFamilyArchive(meta);
  const spouseNpc = m.spouseId ? findNpc(gameData, m.spouseId) : null;
  const spouseBuff = getSpouseActiveBuff(run, gameData);
  const spouseAttach = m.spouseId ? getNpcAttachmentInfo(m.spouseId, gameData) : null;
  const weddingTiers = asArray(gameData?.familyAndMarriage?.weddingTiers).map((t) =>
    getWeddingTierPricing(run, t.id, gameData)
  );
  const assignableEstates = getAssignableEstatesForPartners(run, gameData);
  const estateById = new Map(assignableEstates.map((e) => [e.id, e]));
  const secretPartners = m.secretPartners.map((p) => {
    const n = findNpc(gameData, p.npcId);
    const est = p.assignedEstateId ? estateById.get(p.assignedEstateId) || null : null;
    const def = n ? getDynamicNpcBlockDef(n, run, gameData) : null;
    const cells = def ? asArray(def.shape).flat().filter((v) => v === 1).length : 6;
    return {
      ...p,
      npcName: n?.name || p.npcId,
      estateName: est?.name || null,
      cells,
    };
  });
  const exposureRisk = calculateSecretPartnerExposureRisk(run, gameData);
  const childCheck = canPlanChild(run, gameData);
  const children = run.children.map((c) => ({
    ...c,
    talentLabel: SKILL_LABELS[c.talentSkill] || c.talentSkill,
    hasBackpackBlock: toNum(c.age) <= 12,
    blockCells: toNum(c.age) <= 12 ? (c.nannyOutsourced ? 2 : 4) : 0,
  }));

  return {
    marriage: {
      ...m,
      spouseName: spouseNpc?.name || null,
      spouseAttachment: spouseAttach ? { id: spouseAttach.styleId, ...spouseAttach.style } : null,
      spouseBuff,
      yearsMarried: m.stage === 'married' && m.marriedAge !== null ? Math.max(0, Math.floor(toNum(run.age) - toNum(m.marriedAge))) : 0,
    },
    weddingTiers,
    secretPartnersUnlocked: isSecretPartnerUnlocked(run, gameData),
    secretPartners,
    assignableEstates,
    exposureRisk,
    exposureRiskPct: Math.round(exposureRisk * 100),
    hasPrStaff: asArray(run?.wealth?.staffIds).includes('staff_pr'),
    children,
    canPlanChild: childCheck,
    parentsBlessingEligible: isParentsBlessingEligible(run),
    familyArchive: archive || createDefaultFamilyArchive(),
  };
}

export function buildFamilyEndingNote(run, gameData) {
  const m = ensureFamilyState(run);
  const parts = [];
  if (m.stage === 'married' && m.spouseId) {
    const sp = findNpc(gameData, m.spouseId);
    const tier = asArray(gameData?.familyAndMarriage?.weddingTiers).find((t) => t.id === m.weddingTier);
    parts.push(`與配偶 ${sp?.name || m.spouseId} 相伴多年（${tier ? tier.name : '合法伴侶'}）`);
  }
  if (m.secretPartners.length > 0) {
    parts.push(`豪門紅顏知己 ${m.secretPartners.length} 位`);
  }
  if (run.children.length > 0) {
    const childDesc = run.children
      .map((c) => `${c.name}${c.careerTitle ? `（${c.careerTitle}${c.isProdigy ? '・世代神童' : ''}）` : ''}`)
      .join('、');
    parts.push(`膝下育有 ${childDesc}`);
  }
  if (parts.length === 0) return '';
  return `（家族傳承：${parts.join('，')}。）`;
}

/* ------------------------------------------------------------------ */
/* 4B：配偶領域專屬危機救援選項 ＋ 依戀風格實戰改寫                       */
/* ------------------------------------------------------------------ */

export function getSpouseDomain(run, gameData) {
  const m = ensureFamilyState(run);
  if (!m || m.stage !== 'married' || !m.spouseId) return null;
  const npc = findNpc(gameData, m.spouseId);
  const skill = getNpcPrimarySkill(m.spouseId, gameData);
  const idStr = String(m.spouseId || '').toLowerCase();
  const roleStr = `${npc?.role || ''} ${npc?.title || ''} ${npc?.bio || ''}`;

  if (idStr.includes('victoria') || idStr.includes('roth') || skill === 'invest' || /投資|金融|資本|基金|銀行|財閥/.test(roleStr)) {
    return {
      domain: 'finance_business',
      label: '金融商界',
      spouseId: m.spouseId,
      spouseName: npc?.name || m.spouseId,
      rescueTitle: '動用配偶金融與流動性人脈緊急對沖止血',
    };
  }
  if (idStr.includes('princess') || idStr.includes('pres') || skill === 'social' || /王室|總統|公關|名流|外交|政商/.test(roleStr)) {
    return {
      domain: 'power_elite',
      label: '政商名流',
      spouseId: m.spouseId,
      spouseName: npc?.name || m.spouseId,
      rescueTitle: '請配偶動用高層政商與公關資源直接斡旋解圍',
    };
  }
  if (idStr.includes('elena') || skill === 'study' || /科學|醫|研究|教授|學者/.test(roleStr)) {
    return {
      domain: 'tech_medical',
      label: '科研醫療',
      spouseId: m.spouseId,
      spouseName: npc?.name || m.spouseId,
      rescueTitle: '請配偶啟動頂尖專家會診與科研方案化險為夷',
    };
  }
  if (skill === 'art' || /影后|歌手|導演|畫家|藝術|超模/.test(roleStr)) {
    return {
      domain: 'art_media',
      label: '藝術傳媒',
      spouseId: m.spouseId,
      spouseName: npc?.name || m.spouseId,
      rescueTitle: '與配偶聯手發起輿論與文化界聲援扭轉局勢',
    };
  }
  return {
    domain: 'corporate_ops',
    label: '實業管理',
    spouseId: m.spouseId,
    spouseName: npc?.name || m.spouseId,
    rescueTitle: '與配偶共同調度團隊與資源穩健拆彈',
  };
}

export function buildSpouseCrisisRescueOption(run, event, gameData) {
  const dom = getSpouseDomain(run, gameData);
  if (!dom || !event) return null;
  const spSt = run.npcState?.[dom.spouseId];
  if (!spSt || toNum(spSt.affection) < 65) return null;

  const evType = String(event.type || event.kind || '').toLowerCase();
  const evText = `${event.title || ''} ${event.description || event.body || ''}`;
  const isCrisisLike =
    evType === 'mortality' ||
    evType === 'crisis' ||
    evType === 'geopolitical' ||
    /危機|死劫|股災|風暴|崩盤|手術|重病|訴訟|裁員|倒閉|醜聞|違約|風險|低谷|意外/.test(evText);
  if (!isCrisisLike) return null;

  return {
    id: `spouse_rescue_${dom.domain}`,
    label: `💍【配偶救援・${dom.spouseName}（${dom.label}）】${dom.rescueTitle}`,
    text: `💍【配偶救援・${dom.spouseName}（${dom.label}）】${dom.rescueTitle}`,
    isSpouseRescue: true,
    spouseId: dom.spouseId,
    effects: {
      health: evType === 'mortality' ? 14 : 6,
      mood: 10,
      energy: 4,
      worldlyScore: 180,
      affection: { [dom.spouseId]: 4 },
    },
    outcomeText: `${dom.spouseName}在關鍵時刻毫不猶豫挺身而出，憑藉${dom.label}領域的深厚能量替你擋下致命衝擊並穩住大局！`,
  };
}

export function getSpouseAttachmentCombatProfile(run, gameData) {
  const m = ensureFamilyState(run);
  const base = {
    active: false,
    styleId: 'independent',
    overworkReduction: 0,
    synergyBonusMult: 1,
    extraMoodPerTurn: 0,
    neglectMoodPenalty: 0,
    shurabaRiskMult: 1,
    companionOutputMult: 1,
  };
  if (!m || m.stage !== 'married' || !m.spouseId) return base;
  const { styleId } = getNpcAttachmentInfo(m.spouseId, gameData);
  const style = String(styleId || 'independent').toLowerCase();
  base.active = true;
  base.styleId = style;

  if (style === 'secure' || style === 'independent' || style === 'steady') {
    // 安全型：過勞壓力 -30%，每回合回心態 +3
    base.overworkReduction = 0.30;
    base.extraMoodPerTurn = 3;
  } else if (style === 'anxious' || style === 'clingy') {
    // 焦慮依戀：同行共鳴加成翻倍，但連續 2 回合未陪伴扣心態
    base.synergyBonusMult = 2.0;
    base.neglectMoodPenalty = 6;
  } else if (style === 'possessive') {
    // 佔有慾型：同行產出強化 +25%，但修羅場風險翻倍
    base.companionOutputMult = 1.25;
    base.shurabaRiskMult = 2.0;
  }
  return base;
}

export function applySpouseAttachmentTurnCheck(run, evaluation, gameData) {
  const m = ensureFamilyState(run);
  if (!m || m.stage !== 'married' || !m.spouseId) return null;
  const prof = getSpouseAttachmentCombatProfile(run, gameData);
  const placed = asArray(run.backpack?.placedBlocks);
  const spousePlaced = placed.some((b) => b && b.isNpcBlock && b.npcId === m.spouseId);
  const spouseLinked = asArray(evaluation?.activeLinks).some((l) => l && l.npcId === m.spouseId);

  const hasSocialWarmth = asArray(gameData?.skillMastery?.perks?.social).some(
    (p) => p && toNum(run.skills?.social) >= toNum(p.level) && toNum(p.effects?.passiveNpcWarmth) > 0
  );
  if (spousePlaced || hasSocialWarmth) {
    m.spouseNeglectStreak = 0;
  } else {
    m.spouseNeglectStreak = toNum(m.spouseNeglectStreak) + 1;
  }

  let moodDelta = 0;
  let note = '';
  if (prof.extraMoodPerTurn > 0) {
    moodDelta += prof.extraMoodPerTurn;
    note = `安全依戀護持：過勞壓力 -30%、心態 +${prof.extraMoodPerTurn}`;
  }
  if (prof.neglectMoodPenalty > 0 && !spousePlaced && toNum(m.spouseNeglectStreak) >= 2) {
    moodDelta -= prof.neglectMoodPenalty;
    note = `配偶連續 ${m.spouseNeglectStreak} 回合未被陪伴，思念焦慮令心態 -${prof.neglectMoodPenalty}`;
    pushLog(run, `【依戀風格提醒】${note}（多將配偶放入背包可觸發雙倍同行共鳴）。`, 'warning');
  } else if (prof.synergyBonusMult > 1 && spouseLinked) {
    moodDelta += 5;
    run.worldlyScore = Math.round(toNum(run.worldlyScore) + 80);
    note = '焦慮依戀雙倍共鳴觸發：心態 +5、世俗分 +80';
  }
  if (prof.companionOutputMult > 1 && spousePlaced) {
    const spSkill = getNpcPrimarySkill(m.spouseId, gameData);
    if (run.skills && run.skills[spSkill] !== undefined) {
      run.skills[spSkill] = Number(Math.min(100, toNum(run.skills[spSkill]) + 1.2).toFixed(2));
    }
    note = `佔有慾全心投入加成：${SKILL_LABELS[spSkill] || spSkill} 額外 +1.2`;
  }

  if (moodDelta !== 0) {
    run.mood = clamp(Math.round(toNum(run.mood) + moodDelta), 0, 150);
  }
  return { profile: prof, spousePlaced, spouseLinked, moodDelta, note };
}
import { isNpcDeceased } from './npc_crises.js';
