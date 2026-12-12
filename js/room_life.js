/**
 * room_life.js — Batch E 活著的房間：四季光影、成就陳列架與親友入室造訪
 * 純 ES6 模組，零 DOM 依賴。
 */
import { getStatCaps } from './vitals.js';

function isPlainObject(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

function asArray(v) {
  return Array.isArray(v) ? v : [];
}

function clamp(n, lo, hi) {
  return Math.max(lo, Math.min(hi, n));
}

function getLivingConfig(gameData) {
  return isPlainObject(gameData?.livingRoomAndPerks) ? gameData.livingRoomAndPerks : {};
}

/* ------------------------------------------------------------------ */
/* 四季判定（每 4 回合 = 1 年：春 → 夏 → 秋 → 冬）                       */
/* ------------------------------------------------------------------ */

export function getSeasonInfo(turn, gameData) {
  const seasons = asArray(getLivingConfig(gameData).seasons);
  const idx = ((Math.max(1, Math.floor(Number(turn) || 1)) - 1) % 4 + 4) % 4;
  if (seasons[idx]) return seasons[idx];
  const fallback = [
    { id: 'spring', index: 0, name: '春季', badge: '🌸 春季', tint: 'rgba(255,224,236,0.16)', particleChar: '❀', particleColor: '#f48fb1', ambientText: '春風拂面。' },
    { id: 'summer', index: 1, name: '夏季', badge: '☀️ 夏季', tint: 'rgba(255,241,184,0.14)', particleChar: '✦', particleColor: '#ffd54f', ambientText: '盛夏光影。' },
    { id: 'autumn', index: 2, name: '秋季', badge: '🍁 秋季', tint: 'rgba(255,204,153,0.16)', particleChar: '🍂', particleColor: '#e67e22', ambientText: '秋意靜好。' },
    { id: 'winter', index: 3, name: '冬季', badge: '❄️ 冬季', tint: 'rgba(187,222,251,0.17)', particleChar: '❄', particleColor: '#90caf9', ambientText: '冬日細雪。' },
  ];
  return fallback[idx];
}

/* ------------------------------------------------------------------ */
/* 房間成就陳列架（6 項解鎖、自由裝備、總加成封頂 +6）                     */
/* ------------------------------------------------------------------ */

function isDecorConditionMet(decorId, run, meta) {
  if (!run) return false;
  switch (decorId) {
    case 'decor_grandmaster_scroll': {
      const skills = isPlainObject(run.skills) ? run.skills : {};
      const highSkill = Object.values(skills).some((v) => Number(v) >= 60);
      return highSkill || asArray(meta?.grandmasterSeals).length >= 1;
    }
    case 'decor_ipo_bell':
      return Boolean(run.company && (run.company.ipoDone || Number(run.company.stage) >= 4));
    case 'decor_wedding_frame':
      return run.marriage?.stage === 'married' && Boolean(run.marriage?.spouseId);
    case 'decor_luxury_art':
      return asArray(run.wealth?.luxuryIds).length >= 2;
    case 'decor_world_monument':
      return (
        asArray(run.wealth?.worldProjectIds).length >= 1 ||
        Boolean(run.geopoliticalCrisis?.resolved)
      );
    case 'decor_ending_canvas':
      return asArray(meta?.unlockedEndingCgs).length >= 3;
    default:
      return false;
  }
}

export function syncUnlockedRoomDecor(run, meta, gameData) {
  if (!run) return [];
  if (!isPlainObject(run.roomDecor)) {
    run.roomDecor = { unlockedIds: [], equippedIds: [] };
  }
  const catalog = asArray(getLivingConfig(gameData).roomDecorCatalog);
  const newlyUnlocked = [];
  for (const item of catalog) {
    if (!item || !item.id) continue;
    if (run.roomDecor.unlockedIds.includes(item.id)) continue;
    if (isDecorConditionMet(item.id, run, meta)) {
      run.roomDecor.unlockedIds.push(item.id);
      if (run.roomDecor.equippedIds.length < 3) {
        run.roomDecor.equippedIds.push(item.id);
      }
      newlyUnlocked.push(item);
    }
  }
  return newlyUnlocked;
}

export function toggleRoomDecorSlot(run, meta, gameData, decorId) {
  if (!run) return { ok: false, reason: '找不到存檔' };
  syncUnlockedRoomDecor(run, meta, gameData);
  const catalog = asArray(getLivingConfig(gameData).roomDecorCatalog);
  const def = catalog.find((d) => d && d.id === decorId);
  if (!def) return { ok: false, reason: '找不到該陳列品' };
  if (!run.roomDecor.unlockedIds.includes(decorId)) {
    return { ok: false, reason: `尚未解鎖：${def.unlockConditionText}` };
  }
  const idx = run.roomDecor.equippedIds.indexOf(decorId);
  if (idx >= 0) {
    run.roomDecor.equippedIds.splice(idx, 1);
    return { ok: true, equipped: false, item: def };
  }
  run.roomDecor.equippedIds.push(decorId);
  return { ok: true, equipped: true, item: def };
}

export function getRoomDecorBonuses(run, gameData) {
  const cfg = getLivingConfig(gameData);
  const cap = Number(cfg.decorBonusCap) || 6;
  const catalog = asArray(cfg.roomDecorCatalog);
  const equipped = new Set(asArray(run?.roomDecor?.equippedIds));
  let mood = 0;
  let energy = 0;
  for (const item of catalog) {
    if (!item || !equipped.has(item.id) || !isPlainObject(item.bonuses)) continue;
    mood += Number(item.bonuses.mood) || 0;
    energy += Number(item.bonuses.energy) || 0;
  }
  // 總加成上限封頂（mood + energy <= cap）
  if (mood + energy > cap) {
    const ratio = cap / (mood + energy);
    mood = Math.floor(mood * ratio);
    energy = Math.max(0, cap - mood);
  }
  return { mood, energy, total: mood + energy, cap };
}

/* ------------------------------------------------------------------ */
/* 親友／配偶／子女入室造訪氣泡（取用 data/dialogues.json + 情境語錄）     */
/* ------------------------------------------------------------------ */

function pickDialogueQuote(npcId, role, seasonName, gameData) {
  const dialogues = isPlainObject(gameData?.dialogues) ? gameData.dialogues : {};
  const entry = dialogues[npcId];
  if (isPlainObject(entry)) {
    // 優先讀取日常或友好台詞陣列
    for (const key of ['greeting', 'daily', 'casual', 'friend', 'lover', 'lines']) {
      const list = entry[key];
      if (Array.isArray(list) && list.length > 0) {
        const raw = list[Math.floor(Math.random() * list.length)];
        const text = typeof raw === 'string' ? raw : raw?.text || raw?.line || '';
        if (text) return text.slice(0, 68);
      }
    }
  }
  if (role === 'spouse') {
    return `${seasonName}的風很舒服，忙完這一陣我們一起吃頓熱騰騰的晚餐吧。`;
  }
  if (role === 'child') {
    return `今天在學校學到新東西了！晚點可以一起玩嗎？`;
  }
  return `${seasonName}正好順路過來看看你，最近一切還順利嗎？`;
}

export function generateTurnVisitors(run, gameData) {
  if (!run) return [];
  const season = getSeasonInfo(run.turn, gameData);
  const npcs = asArray(gameData?.npcs);
  const npcMap = new Map(npcs.filter((n) => n && n.id).map((n) => [n.id, n]));
  const visitors = [];
  const usedIds = new Set();

  // 1. 配偶優先入室陪伴
  if (run.marriage?.stage === 'married' && run.marriage.spouseId) {
    const sp = npcMap.get(run.marriage.spouseId);
    if (sp) {
      usedIds.add(sp.id);
      visitors.push({
        id: `visitor_npc_${sp.id}`,
        kind: 'spouse',
        targetId: sp.id,
        name: sp.name || sp.id,
        roleLabel: '配偶',
        portrait: sp.portrait || '',
        quote: pickDialogueQuote(sp.id, 'spouse', season.name, gameData),
        clickedThisTurn: false,
      });
    }
  }

  // 2. 年幼或同住子女（年齡 <= 18）
  const homeChild = asArray(run.children).find((c) => c && (Number(c.age) || 0) <= 18);
  if (homeChild && visitors.length < 2) {
    visitors.push({
      id: `visitor_child_${homeChild.id}`,
      kind: 'child',
      targetId: homeChild.id,
      name: homeChild.name,
      roleLabel: `${Math.floor(Number(homeChild.age) || 0)} 歲子女`,
      portrait: '',
      quote: pickDialogueQuote('', 'child', season.name, gameData),
      clickedThisTurn: false,
    });
  }

  // 3. 好感最高的已認識好友補位（最多 2 名訪客）
  if (visitors.length < 2 && isPlainObject(run.npcState)) {
    const candidates = Object.entries(run.npcState)
      .filter(([id, st]) => st && st.met && !isNpcDeceased(run, id) && !usedIds.has(id) && npcMap.has(id))
      .sort((a, b) => (Number(b[1].affection) || 0) - (Number(a[1].affection) || 0));
    if (candidates.length > 0) {
      const [topId] = candidates[0];
      const npc = npcMap.get(topId);
      visitors.push({
        id: `visitor_npc_${topId}`,
        kind: 'friend',
        targetId: topId,
        name: npc.name || topId,
        roleLabel: '來訪摯友',
        portrait: npc.portrait || '',
        quote: pickDialogueQuote(topId, 'friend', season.name, gameData),
        clickedThisTurn: false,
      });
    }
  }

  run.roomVisitors = visitors;
  return visitors;
}

export function interactWithVisitor(run, gameData, visitorId) {
  if (!run || !Array.isArray(run.roomVisitors)) return { ok: false, reason: '目前沒有訪客' };
  const vis = run.roomVisitors.find((v) => v && v.id === visitorId);
  if (!vis) return { ok: false, reason: '找不到該位訪客' };
  if (vis.clickedThisTurn) {
    return { ok: true, alreadyClicked: true, visitor: vis, quote: vis.quote };
  }

  vis.clickedThisTurn = true;
  const caps = getStatCaps(run, gameData);
  run.mood = clamp(Math.round((Number(run.mood) || 50) + 2), 0, caps.mood);

  let gainText = '心態 +2';
  if (vis.kind === 'child') {
    const ch = asArray(run.children).find((c) => c && c.id === vis.targetId);
    if (ch) {
      ch.bond = clamp((Number(ch.bond) || 60) + 2, 0, 100);
      gainText = '心態 +2、親子親密 +2';
    }
  } else if (isPlainObject(run.npcState) && run.npcState[vis.targetId]) {
    const st = run.npcState[vis.targetId];
    st.affection = clamp((Number(st.affection) || 0) + 1, 0, 100);
    gainText = `心態 +2、${vis.name} 好感 +1`;
  }

  return {
    ok: true,
    alreadyClicked: false,
    visitor: vis,
    quote: vis.quote,
    gainText,
  };
}

export function getRoomLifeSummary(run, meta, gameData) {
  const cfg = getLivingConfig(gameData);
  const season = getSeasonInfo(run?.turn || 1, gameData);
  if (run) {
    syncUnlockedRoomDecor(run, meta, gameData);
  }
  const unlockedSet = new Set(asArray(run?.roomDecor?.unlockedIds));
  const equippedSet = new Set(asArray(run?.roomDecor?.equippedIds));
  const decorList = asArray(cfg.roomDecorCatalog).map((item) => ({
    ...item,
    unlocked: unlockedSet.has(item.id),
    equipped: equippedSet.has(item.id),
  }));
  const bonuses = getRoomDecorBonuses(run, gameData);
  return {
    season,
    decorList,
    equippedCount: equippedSet.size,
    unlockedCount: unlockedSet.size,
    bonuses,
    visitors: asArray(run?.roomVisitors),
    systemIcons: isPlainObject(cfg.systemIcons) ? cfg.systemIcons : {},
    tutorialSteps: asArray(cfg.tutorialSteps),
  };
}
import { isNpcDeceased } from './npc_crises.js';
