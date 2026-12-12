/**
 * npc_crises.js — 核心 NPC 命運死劫救援系統
 * 4 位關鍵角色各自擁有獨立命運死劫：
 *   1. 林澈（26 歲｜雨夜孤獨消逝劫）
 *   2. 黃詠詩 Rachel（32 歲｜碼頭臥底埋伏殉職劫）
 *   3. 蘇映雪（38 歲｜娛樂圈資本圍剿與片場致命意外劫）
 *   4. 陳醫生 Ethan（47 歲｜重症感染與隱疾危象劫）
 * 規則：救援失敗或錯過將在本局永久退場（deceased），並寫入跨周目宿命記憶；
 * 二周目起提前 2 年發布宿命預警，可提前佈局逆天改命。
 */

function isObj(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

function asArray(v) {
  return Array.isArray(v) ? v : [];
}

function toNum(v, fallback = 0) {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function pushLog(run, text, type = 'event') {
  if (!isObj(run)) return;
  if (!Array.isArray(run.log)) run.log = [];
  run.log.push({
    turn: toNum(run.turn),
    age: toNum(run.age),
    type,
    text,
  });
  if (run.log.length > 260) run.log.splice(0, run.log.length - 260);
}

export const NPC_CRISIS_DEFS = [
  {
    id: 'npc_crisis_linche_26',
    npcId: 'golden_npc_linche',
    npcName: '林澈',
    roleLabel: '《留白》宿命羈絆',
    triggerMode: 'met_only',
    triggerAge: 26,
    warnAge: 24,
    cg: 'assets/game/cg/events/evt_life_overtime_night.png',
    title: '【命運死劫 · 林澈】暴雨夜天台的最後一則未發訊息',
    descMet:
      '二十六歲那年的深秋暴雨夜，你突然想起林澈手機裡那則寫到一半卻始終沒有按出的告別訊息。他獨自站在老城舊天台的護欄邊，長年壓抑的孤獨與舊傷幾乎將他吞沒——這正是前世無人拉住他的「填不上的留白」。',
    descUnmet:
      '二十六歲深秋暴雨夜，老城區傳來一名叫「林澈」的年輕人在舊天台失聯的緊急尋人通報。冥冥中你心口猛然一緊，彷彿這道來不及填上的留白與你前世的某段軌跡深深重疊……',
    oracleWarn:
      '⚠️【宿命死劫預警 · 林澈】前世記憶浮現：26 歲深秋暴雨夜，林澈將在老城舊天台面臨生死消逝劫！請務必於 26 歲前先結識並維繫陪伴，或備妥 $50 萬緊急醫療與心理支援。',
    failHeadline: '26 歲深秋暴雨夜於老城失聯離世，成為這輩子再也填不上的留白',
    letterText:
      '「如果有人能在那天雨夜多等我十分鐘就好了……謝謝你曾短暫照亮過我的留白。下一輩子，別再讓我一個人站在風裡。」',
    rescueBonusDesc: '逆命羈絆生效：林澈好感大幅躍升，詞條免門檻開放借用，心態上限獲得鼓舞。',
  },
  {
    id: 'npc_crisis_rachel_32',
    npcId: 'golden_npc_rachel',
    npcName: '黃詠詩 / Rachel Wong',
    roleLabel: '重案組督察',
    triggerMode: 'met_or_news',
    triggerAge: 32,
    warnAge: 30,
    cg: 'assets/game/cg/events/evt_world_war_outbreak.png',
    title: '【命運死劫 · 黃詠詩】舊貨櫃碼頭臥底收網埋伏戰',
    newsTitle: '【突發新聞 · 黃詠詩】舊貨櫃碼頭爆發重大警匪伏擊，重案組督察孤軍危在旦夕',
    descMet:
      '三十二歲午夜，重案組針對跨國黑幫的舊碼頭收網行動遭遇內鬼洩密！黃詠詩帶隊孤軍深入，三面遭到重火伏擊、通訊全斷。若沒有場外關鍵情報與即時支援，她將在這場槍戰中殉職。',
    descUnmet:
      '三十二歲午夜，電視與手機同時彈出紅色【突發新聞】快訊：舊貨櫃碼頭爆發重大警匪交火，帶隊的重案組督察黃詠詩疑遭內鬼洩密、三面受敵通訊中斷！你雖尚未與她結識，但若擁有足夠資本或影響力，仍可於黃金窗口匿名調度資源跨界馳援。',
    oracleWarn:
      '⚠️【宿命死劫預警 · 黃詠詩】前世記憶浮現：32 歲舊貨櫃碼頭收網行動將遭內鬼洩密，黃詠詩督察面臨殉職死劫！請提前提升人脈社交／體格，或備妥 $800 萬私人安保支援。',
    failHeadline: '32 歲於舊貨櫃碼頭掃黑收網行動中遭伏擊壯烈殉職',
    letterText:
      '「別替我難過，重案組的徽章本來就重。如果有下一次重來的機會，幫我把碼頭那個內鬼早點揪出來吧。」',
    rescueBonusDesc: '逆命羈絆生效：黃詠詩破格記功並與你結下過命交情，詞條免門檻開放借用。',
  },
  {
    id: 'npc_crisis_su_yingxue_38',
    npcId: 'apex_su_yingxue',
    npcName: '蘇映雪',
    roleLabel: '娛樂圈三金國際影后',
    triggerMode: 'met_or_news',
    triggerAge: 38,
    warnAge: 36,
    cg: 'assets/game/cg/events/evt_life_celebrity_gala.png',
    title: '【命運死劫 · 蘇映雪】娛樂圈資本圍剿與高空片場致命意外',
    newsTitle: '【娛樂頭條 · 蘇映雪】三金影后遭資本圍剿封殺，深夜片場驚傳高空威亞致命危機',
    descMet:
      '三十八歲這年，三金影后蘇映雪因拒絕向跨國娛樂資本低頭，一夜間遭全網水軍造謠封殺；更致命的是，高空夜戲片場的威亞鋼索被人動了手腳！她正孤身懸於聚光燈與深淵邊緣。',
    descUnmet:
      '三十八歲這年，全網熱搜被一條震撼【娛樂頭條】徹底引爆：三金大滿貫國際影后「蘇映雪」疑遭跨國娛樂資本聯手圍剿封殺，更在深夜高空片場驚傳威亞意外命懸一線！你雖尚未踏入她的圈層，但若坐擁雄厚資本，仍可作為神秘白衣騎士跨界破局救人。',
    oracleWarn:
      '⚠️【宿命死劫預警 · 蘇映雪】前世頭條記憶浮現：38 歲那年三金影后蘇映雪將遭資本圍剿並於片場遭遇致命威亞意外！請提前儲備藝術／人脈實力，或備妥 $5,000 萬（有公關團隊 $2,500 萬）資本反擊救場。',
    failHeadline: '38 歲遭娛樂資本圍剿並於深夜片場威亞意外殞落，舉世震驚',
    letterText:
      '「銀幕上的掌聲震耳欲聾，散場後卻冷得刺骨。真希望在最黑暗的那個片場夜裡，曾有人不問代價地替我亮過一盞燈。」',
    rescueBonusDesc: '逆命羈絆生效：蘇映雪震撼全網浴火重生，與你直接結識並締結生死情誼！',
  },
  {
    id: 'npc_crisis_ethan_47',
    npcId: 'golden_npc_ethan',
    npcName: '陳醫生 / Ethan Chan',
    roleLabel: '法醫與醫療權威',
    triggerMode: 'met_only',
    triggerAge: 47,
    warnAge: 45,
    cg: 'assets/game/cg/events/evt_life_hospital_vigil.png',
    title: '【命運死劫 · 陳醫生】高危病源前線感染與急性心肺衰竭',
    descMet:
      '四十七歲冬夜，長年超負荷堅守解剖室與急症前線的陳醫生，在追查新型高危病原體時不幸重度感染併發急性心肺衰竭，常規加護病房已宣告束手無策，只剩最後黃金搶救窗口。',
    descUnmet:
      '四十七歲冬夜，醫界傳出權威法醫陳醫生（Ethan Chan）於追查新型高危病原體時重度感染病危的消息。常規療法已難以逆轉，唯有頂尖醫學科研突破或跨國私人頂級醫療資源才能扭轉生死。',
    oracleWarn:
      '⚠️【宿命死劫預警 · 陳醫生】前世記憶浮現：47 歲冬夜陳醫生將在追查高危病原體時重度感染病危！請務必於 47 歲前先結識對方，並提前精進學習研究，或備妥「萬能藥」、私人醫療專機或 $1.5 億全球醫療團隊資金。',
    failHeadline: '47 歲冬夜於高危病源搶救前線重度感染併發心肺衰竭辭世',
    letterText:
      '「我一生都在替無聲的人尋找真相，沒想到最後連告別都來不及說出口。照顧好你的健康，替我多看幾眼這個世界。」',
    rescueBonusDesc: '逆命羈絆生效：陳醫生奇蹟康復並守護你餘生健康，詞條免門檻開放借用！',
  },
];

export function ensureNpcCrisesState(run) {
  if (!isObj(run)) return { triggeredIds: [], warnedIds: [], rescuedIds: [], deceasedIds: [] };
  if (!isObj(run.npcCrises)) {
    run.npcCrises = {
      triggeredIds: [],
      warnedIds: [],
      rescuedIds: [],
      deceasedIds: [],
    };
  }
  const nc = run.npcCrises;
  if (!Array.isArray(nc.triggeredIds)) nc.triggeredIds = [];
  if (!Array.isArray(nc.warnedIds)) nc.warnedIds = [];
  if (!Array.isArray(nc.rescuedIds)) nc.rescuedIds = [];
  if (!Array.isArray(nc.deceasedIds)) nc.deceasedIds = [];
  return nc;
}

export function ensureMetaNpcCrises(meta) {
  if (!isObj(meta)) return;
  if (!Array.isArray(meta.knownNpcCrises)) meta.knownNpcCrises = [];
  if (!Array.isArray(meta.rescuedNpcCrises)) meta.rescuedNpcCrises = [];
}

export function getNpcCrisisByNpcId(npcId) {
  return NPC_CRISIS_DEFS.find((d) => d.npcId === npcId) || null;
}

export function getNpcCrisisById(crisisId) {
  return NPC_CRISIS_DEFS.find((d) => d.id === crisisId) || null;
}

export function isNpcDeceased(run, npcId) {
  if (!isObj(run) || !npcId) return false;
  if (run.npcState && run.npcState[npcId] && run.npcState[npcId].deceased === true) return true;
  if (run.npcCrises && Array.isArray(run.npcCrises.deceasedIds) && run.npcCrises.deceasedIds.includes(npcId)) {
    return true;
  }
  return false;
}

export function isNpcRescued(run, npcId) {
  if (!isObj(run) || !npcId) return false;
  if (run.npcState && run.npcState[npcId] && run.npcState[npcId].rescuedFromCrisis === true) return true;
  const def = getNpcCrisisByNpcId(npcId);
  if (def && run.npcCrises && Array.isArray(run.npcCrises.rescuedIds) && run.npcCrises.rescuedIds.includes(def.id)) {
    return true;
  }
  return false;
}

/**
 * 取得給聯絡簿／HUD 顯示的 NPC 死劫預警或已故狀態摘要
 */
export function getNpcCrisisStatusForUi(run, meta, npcId) {
  const def = getNpcCrisisByNpcId(npcId);
  if (!def) return null;
  const nc = ensureNpcCrisesState(run);
  const st = run?.npcState?.[npcId] || {};
  if (isNpcDeceased(run, npcId)) {
    return {
      status: 'deceased',
      crisisId: def.id,
      age: st.deceasedAge || def.triggerAge,
      reason: st.deceasedReason || def.failHeadline,
      letterText: def.letterText,
    };
  }
  if (isNpcRescued(run, npcId)) {
    return {
      status: 'rescued',
      crisisId: def.id,
      age: def.triggerAge,
      label: `✨ 已逆命救贖（渡過 ${def.triggerAge} 歲死劫）`,
    };
  }
  const known = Array.isArray(meta?.knownNpcCrises) && meta.knownNpcCrises.includes(def.id);
  const curAge = toNum(run?.age);
  if (known && curAge >= def.warnAge && curAge <= def.triggerAge && !nc.triggeredIds.includes(def.id)) {
    return {
      status: 'warning',
      crisisId: def.id,
      triggerAge: def.triggerAge,
      warnText: def.oracleWarn,
    };
  }
  return {
    status: 'pending',
    crisisId: def.id,
    known,
    triggerAge: def.triggerAge,
  };
}

/**
 * 回合推進時檢查是否需要發出二周目「宿命死劫預警」
 */
export function collectNpcCrisisOracleWarnings(run, meta) {
  if (!isObj(run) || !isObj(meta)) return [];
  ensureMetaNpcCrises(meta);
  const nc = ensureNpcCrisesState(run);
  const curAge = toNum(run.age);
  const hints = [];
  for (const def of NPC_CRISIS_DEFS) {
    if (!meta.knownNpcCrises.includes(def.id)) continue;
    if (nc.triggeredIds.includes(def.id) || nc.warnedIds.includes(def.id)) continue;
    if (isNpcDeceased(run, def.npcId) || isNpcRescued(run, def.npcId)) continue;
    if (curAge >= def.warnAge && curAge < def.triggerAge) {
      nc.warnedIds.push(def.id);
      hints.push(def.oracleWarn);
    }
  }
  return hints;
}

/**
 * 依據當前局勢動態建構 4 場 NPC 命運死劫救援事件物件
 */
export function buildNpcCrisisEvent(def, run, meta, gameData) {
  const st = (run.npcState && run.npcState[def.npcId]) || {};
  const isMet = Boolean(st.met);
  const aff = toNum(st.affection);
  const compCount = toNum(st.companionCount);
  const knownFromPrev = Array.isArray(meta?.knownNpcCrises) && meta.knownNpcCrises.includes(def.id);
  const staffIds = asArray(run.wealth?.staffIds);
  const luxIds = asArray(run.wealth?.luxuryIds);
  const worldIds = asArray(run.wealth?.worldProjectIds);
  const money = toNum(run.money);
  const narrativeDiffRed = run.narrativeMode || run.originConfig?.narrativeMode ? 3 : 0;

  let choices = [];

  if (def.id === 'npc_crisis_linche_26') {
    const bondDiscount = (isMet && (compCount >= 4 || aff >= 60) ? 5 : isMet && aff >= 30 ? 2 : 0) + (knownFromPrev ? 3 : 0);
    const diff = Math.max(5, 17 - bondDiscount - narrativeDiffRed);
    const hasCareFunds = money >= 500000;
    choices = [
      {
        id: 'linche_rush_rooftop',
        text: `🏃 冒雨衝上老城天台緊緊拉住他（人脈社交判定 · 難度 ${diff}${bondDiscount > 0 ? `，已因羈絆／前世記憶降難 -${bondDiscount}` : ''}）`,
        requireCheck: true,
        checkSkill: 'social',
        checkAttr: 'willpower',
        difficulty: diff,
        npcCrisisAction: { crisisId: def.id, npcId: def.npcId, onPass: 'rescue', onFail: 'deceased' },
        successEffects: { mood: 15, energy: -10, worldlyScore: 300 },
        failEffects: { mood: -22, energy: -10 },
      },
      {
        id: 'linche_medical_support',
        text: hasCareFunds
          ? '🏥 動用 $50 萬緊急聯繫私人心理與急救團隊同步馳援（免檢定 100% 救回）'
          : '🔒 緊急私人心理與醫療團隊馳援（需 $50 萬，資金不足）',
        disabled: !hasCareFunds,
        requireCheck: false,
        npcCrisisAction: { crisisId: def.id, npcId: def.npcId, onPass: 'rescue', onFail: 'deceased' },
        successEffects: { money: -500000, mood: 12, energy: -12, worldlyScore: 350 },
        failEffects: {},
      },
      {
        id: 'linche_miss',
        text: '🌧️ 終究慢了一步，沒能趕上那場深秋暴雨（林澈將本局永久退場）',
        requireCheck: false,
        npcCrisisAction: { crisisId: def.id, npcId: def.npcId, onPass: 'deceased', onFail: 'deceased' },
        successEffects: { mood: -20 },
        failEffects: { mood: -20 },
      },
    ];
  } else if (def.id === 'npc_crisis_rachel_32') {
    const knownRed = knownFromPrev ? 3 : 0;
    const intelDiff = Math.max(7, 18 - knownRed - (aff >= 50 ? 2 : 0) - narrativeDiffRed);
    const combatDiff = Math.max(8, 19 - knownRed - narrativeDiffRed);
    const hasSecTeam = staffIds.includes('staff_pr') || staffIds.includes('staff_butler');
    const secCost = hasSecTeam ? 4000000 : 8000000;
    const canPaySec = money >= secCost;
    if (!isMet) {
      choices = [
        {
          id: 'rachel_private_security',
          text: canPaySec
            ? `🚁 看完快訊火速砸下 $${(secCost / 10000).toLocaleString()} 萬匿名調動頂級私人安保與高層警政支援（免檢定 100% 救回＋直接結識黃詠詩！）`
            : `🔒 匿名跨界調動私人安保與高層支援（需 $${(secCost / 10000).toLocaleString()} 萬，資金不足）`,
          disabled: !canPaySec,
          requireCheck: false,
          npcCrisisAction: { crisisId: def.id, npcId: def.npcId, onPass: 'rescue', onFail: 'deceased' },
          successEffects: { money: -secCost, mood: 15, worldlyScore: 800 },
          failEffects: {},
        },
        {
          id: 'rachel_news_watch',
          text: '📺 作為普通市民隔著新聞螢幕唏噓哀悼，隔晨報紙證實重案組督察殉職（黃詠詩本局永久退場，宿命記憶將銘記下周目）',
          requireCheck: false,
          npcCrisisAction: { crisisId: def.id, npcId: def.npcId, onPass: 'deceased', onFail: 'deceased' },
          successEffects: { mood: -6 },
          failEffects: { mood: -6 },
        },
      ];
    } else {
      choices = [
        {
          id: 'rachel_intel_intercept',
          text: `📡 動用黑白兩道人脈提前截獲內鬼情報、通報重案組撤離（人脈社交判定 · 難度 ${intelDiff}）`,
          requireCheck: true,
          checkSkill: 'social',
          checkAttr: 'intelligence',
          difficulty: intelDiff,
          npcCrisisAction: { crisisId: def.id, npcId: def.npcId, onPass: 'rescue', onFail: 'deceased' },
          successEffects: { mood: 14, worldlyScore: 600 },
          failEffects: { mood: -24 },
        },
        {
          id: 'rachel_dock_cover',
          text: `🛡️ 冒險趕赴舊貨櫃碼頭接應突圍（職場應變＋體格判定 · 難度 ${combatDiff}，自身健康 -10）`,
          requireCheck: true,
          checkSkill: 'work',
          checkAttr: 'body',
          difficulty: combatDiff,
          npcCrisisAction: { crisisId: def.id, npcId: def.npcId, onPass: 'rescue', onFail: 'deceased' },
          successEffects: { health: -10, mood: 18, worldlyScore: 700 },
          failEffects: { health: -15, mood: -25 },
        },
        {
          id: 'rachel_private_security',
          text: canPaySec
            ? `🚁 砸下 $${(secCost / 10000).toLocaleString()} 萬調動頂級私人安保與高層警政資源強行清場（免檢定 100% 救回）`
            : `🔒 頂級私人安保與高層支援（需 $${(secCost / 10000).toLocaleString()} 萬，資金不足）`,
          disabled: !canPaySec,
          requireCheck: false,
          npcCrisisAction: { crisisId: def.id, npcId: def.npcId, onPass: 'rescue', onFail: 'deceased' },
          successEffects: { money: -secCost, mood: 15, worldlyScore: 800 },
          failEffects: {},
        },
        {
          id: 'rachel_miss',
          text: '🚔 遠水救不了近火，只能無力看著碼頭警笛長鳴（黃詠詩將本局永久退場）',
          requireCheck: false,
          npcCrisisAction: { crisisId: def.id, npcId: def.npcId, onPass: 'deceased', onFail: 'deceased' },
          successEffects: { mood: -22 },
          failEffects: { mood: -22 },
        },
      ];
    }
  } else if (def.id === 'npc_crisis_su_yingxue_38') {
    const knownRed = knownFromPrev ? 3 : 0;
    const metRed = isMet && aff >= 50 ? 4 : isMet ? 2 : 0;
    const artDiff = Math.max(9, 22 - knownRed - metRed - narrativeDiffRed);
    const hasPrOrMed = staffIds.includes('staff_pr') || staffIds.includes('staff_doctor');
    const rescueCost = hasPrOrMed ? 25000000 : 50000000;
    const canPayBailout = money >= rescueCost;
    if (!isMet) {
      choices = [
        {
          id: 'su_yingxue_white_knight',
          text: canPayBailout
            ? `💎 看到娛樂頭條後豪擲 $${(rescueCost / 10000).toLocaleString()} 萬充當神秘白衣騎士收購黑料媒體並派急救團隊護航（免檢定 100% 救回＋直接結識影后！）`
            : `🔒 跨界充當神秘白衣騎士資本反殺救場（需 $${(rescueCost / 10000).toLocaleString()} 萬，資金不足）`,
          disabled: !canPayBailout,
          requireCheck: false,
          npcCrisisAction: { crisisId: def.id, npcId: def.npcId, onPass: 'rescue', onFail: 'deceased' },
          successEffects: { money: -rescueCost, mood: 20, worldlyScore: 2500 },
          failEffects: {},
        },
        {
          id: 'su_yingxue_news_watch',
          text: '📺 刷著全網頭條與哀悼熱搜無奈嘆息，一代三金影后就此殞落（蘇映雪本局永久退場，宿命記憶將銘記下周目）',
          requireCheck: false,
          npcCrisisAction: { crisisId: def.id, npcId: def.npcId, onPass: 'deceased', onFail: 'deceased' },
          successEffects: { mood: -5 },
          failEffects: { mood: -5 },
        },
      ];
    } else {
      choices = [
        {
          id: 'su_yingxue_expose_and_save',
          text: `🎬 聯手藝壇與媒體破局拆穿黑幕並直衝片場搶救威亞事故（藝術創作判定 · 難度 ${artDiff}${metRed + knownRed > 0 ? `，已減難 -${metRed + knownRed}` : ''}）`,
          requireCheck: true,
          checkSkill: 'art',
          checkAttr: 'charisma',
          difficulty: artDiff,
          npcCrisisAction: { crisisId: def.id, npcId: def.npcId, onPass: 'rescue', onFail: 'deceased' },
          successEffects: { mood: 18, worldlyScore: 1800 },
          failEffects: { mood: -22 },
        },
        {
          id: 'su_yingxue_white_knight',
          text: canPayBailout
            ? `💎 豪擲 $${(rescueCost / 10000).toLocaleString()} 萬收購黑料媒體、壓制封殺並出動急救團隊護航（免檢定 100% 救回）`
            : `🔒 白衣騎士資本反殺救場（需 $${(rescueCost / 10000).toLocaleString()} 萬，資金不足）`,
          disabled: !canPayBailout,
          requireCheck: false,
          npcCrisisAction: { crisisId: def.id, npcId: def.npcId, onPass: 'rescue', onFail: 'deceased' },
          successEffects: { money: -rescueCost, mood: 20, worldlyScore: 2500 },
          failEffects: {},
        },
        {
          id: 'su_yingxue_miss',
          text: '📺 眼睜睜看著全網頭條陷入哀悼，無力介入娛樂圈風暴（蘇映雪將本局永久退場）',
          requireCheck: false,
          npcCrisisAction: { crisisId: def.id, npcId: def.npcId, onPass: 'deceased', onFail: 'deceased' },
          successEffects: { mood: -18 },
          failEffects: { mood: -18 },
        },
      ];
    }
  } else if (def.id === 'npc_crisis_ethan_47') {
    const knownRed = knownFromPrev ? 3 : 0;
    const studyDiff = Math.max(10, 24 - knownRed - (aff >= 60 ? 3 : 0) - narrativeDiffRed);
    const hasFreeWonderMed = worldIds.includes('world_panacea') || luxIds.includes('lux_wellness_med_jet') || luxIds.includes('lux_wellness_longevity_inst');
    const medCost = hasFreeWonderMed ? 0 : 150000000;
    const canPayMed = hasFreeWonderMed || money >= medCost;
    choices = [
      {
        id: 'ethan_research_protocol',
        text: `🔬 調動頂尖學術與醫學數據擬定非常規搶救方案（學習研究判定 · 難度 ${studyDiff}）`,
        requireCheck: true,
        checkSkill: 'study',
        checkAttr: 'intelligence',
        difficulty: studyDiff,
        npcCrisisAction: { crisisId: def.id, npcId: def.npcId, onPass: 'rescue', onFail: 'deceased' },
        successEffects: { mood: 16, health: 4, worldlyScore: 1200 },
        failEffects: { mood: -25 },
      },
      {
        id: 'ethan_apex_medical',
        text: hasFreeWonderMed
          ? '💉 緊急啟用你的「萬能藥／私人空中醫療專機／長壽研究院」全力搶救（免費免檢定 100% 救回！）'
          : canPayMed
            ? '🏥 砸下 $1.5 億調集全球頂尖心肺與傳染病專家包機搶救（免檢定 100% 救回）'
            : '🔒 全球頂尖專家醫療團隊搶救（需 $1.5 億，或持有萬能藥／醫療專機）',
        disabled: !canPayMed,
        requireCheck: false,
        npcCrisisAction: { crisisId: def.id, npcId: def.npcId, onPass: 'rescue', onFail: 'deceased' },
        successEffects: { money: -medCost, mood: 18, health: 8, worldlyScore: 1600 },
        failEffects: {},
      },
      {
        id: 'ethan_miss',
        text: '🕯️ 站在加護病房玻璃窗外無力回天（陳醫生將本局永久退場）',
        requireCheck: false,
        npcCrisisAction: { crisisId: def.id, npcId: def.npcId, onPass: 'deceased', onFail: 'deceased' },
        successEffects: { mood: -24 },
        failEffects: { mood: -24 },
      },
    ];
  }

  return {
    id: def.id,
    type: 'npc_crisis',
    npcId: def.npcId,
    npcName: def.npcName,
    triggerAge: def.triggerAge,
    isNewsMode: !isMet && def.triggerMode === 'met_or_news',
    cg: def.cg,
    title: !isMet && def.newsTitle ? def.newsTitle : def.title,
    desc: isMet ? def.descMet : def.descUnmet,
    knownFromPrev,
    choices,
  };
}

/**
 * 在 pickPendingEvents 中收集本回合應觸發的 NPC 命運死劫事件
 * - 林澈（26 歲）、陳醫生（47 歲）：必須本局已結識（met_only）才會觸發死劫與退場
 * - 黃詠詩（32 歲）、蘇映雪（38 歲）：已結識觸發親赴救援線；未結識則以突發新聞（met_or_news）觸發
 */
export function pickPendingNpcCrisisEvents(run, meta, gameData) {
  if (!isObj(run)) return [];
  const nc = ensureNpcCrisesState(run);
  const curAge = toNum(run.age);
  const result = [];
  for (const def of NPC_CRISIS_DEFS) {
    if (curAge < def.triggerAge || curAge > def.triggerAge + 2) continue;
    if (nc.triggeredIds.includes(def.id)) continue;
    if (Array.isArray(run.triggeredEvents) && run.triggeredEvents.includes(def.id)) continue;
    if (isNpcDeceased(run, def.npcId) || isNpcRescued(run, def.npcId)) continue;
    const isMet = Boolean(run.npcState?.[def.npcId]?.met);
    if (def.triggerMode === 'met_only' && !isMet) continue;
    result.push(buildNpcCrisisEvent(def, run, meta, gameData));
  }
  return result;
}

/**
 * 標記 NPC 救援失敗並在本局永久退場，安全清理所有關聯引用
 */
export function markNpcDeceased(run, meta, gameData, npcId, crisisDef) {
  if (!isObj(run) || !npcId) return { ok: false };
  const nc = ensureNpcCrisesState(run);
  ensureMetaNpcCrises(meta);
  if (!isObj(run.npcState)) run.npcState = {};
  if (!isObj(run.npcState[npcId])) {
    run.npcState[npcId] = { met: false, affection: 0, companionCount: 0, relationship: 'friend', unlockedStages: [] };
  }
  const st = run.npcState[npcId];
  st.deceased = true;
  st.deceasedAge = Math.floor(toNum(run.age) || crisisDef?.triggerAge || 30);
  st.deceasedReason = crisisDef?.failHeadline || '於命運死劫中不幸離世';
  st.deceasedCrisisId = crisisDef?.id || null;
  st.relationship = 'deceased';

  if (crisisDef?.id && !nc.triggeredIds.includes(crisisDef.id)) nc.triggeredIds.push(crisisDef.id);
  if (!nc.deceasedIds.includes(npcId)) nc.deceasedIds.push(npcId);
  if (isObj(meta) && crisisDef?.id && !meta.knownNpcCrises.includes(crisisDef.id)) {
    meta.knownNpcCrises.push(crisisDef.id);
  }

  // 1. 移除詞條借用
  if (Array.isArray(run.borrowedNpcIds)) {
    run.borrowedNpcIds = run.borrowedNpcIds.filter((id) => id !== npcId);
  }

  // 2. 移除背包中已放置與記憶的該 NPC 方塊
  if (isObj(run.backpack)) {
    if (Array.isArray(run.backpack.placedBlocks)) {
      run.backpack.placedBlocks = run.backpack.placedBlocks.filter((b) => !(b && b.isNpcBlock && b.npcId === npcId));
    }
    if (Array.isArray(run.backpack.lastTurnLayout)) {
      run.backpack.lastTurnLayout = run.backpack.lastTurnLayout.filter((b) => !(b && b.isNpcBlock && b.npcId === npcId));
    }
  }

  // 3. 若為現任配偶或紅顏，妥善處理喪偶與清理
  if (isObj(run.marriage)) {
    if (run.marriage.spouseId === npcId) {
      run.marriage.stage = 'widowed';
      run.marriage.spouseId = null;
      run.marriage.spouseBuffActive = false;
      run.mood = Math.max(0, toNum(run.mood) - 25);
      pushLog(run, `【天人永隔】摯愛伴侶 ${crisisDef?.npcName || npcId} 未能渡過死劫，留下一室餘溫與無盡思念（心態 -25）。`, 'death');
    }
    if (Array.isArray(run.marriage.secretPartners)) {
      run.marriage.secretPartners = run.marriage.secretPartners.filter((p) => (typeof p === 'string' ? p !== npcId : p?.npcId !== npcId));
    }
  }

  // 4. 若為家族辦公室合夥人，釋放席位
  if (isObj(run.wealth?.partnerSeats)) {
    for (const seat of Object.keys(run.wealth.partnerSeats)) {
      if (run.wealth.partnerSeats[seat] === npcId) {
        run.wealth.partnerSeats[seat] = null;
        pushLog(run, `【家辦席位空缺】${crisisDef?.npcName || npcId} 離世，原擔任的合夥人席位已空出。`, 'system');
      }
    }
  }

  // 5. 移除房間訪客
  if (Array.isArray(run.roomVisitors)) {
    run.roomVisitors = run.roomVisitors.filter((v) => v && v.id !== npcId && v.targetId !== npcId);
  }

  // 6. 寫入跨周目未竟之約遺信（若尚未為同周目同劫寫過）
  if (isObj(meta) && crisisDef) {
    if (!Array.isArray(meta.unsentLetters)) meta.unsentLetters = [];
    const lid = `npc_crisis_letter_${crisisDef.id}_r${toNum(meta.runCount, 1)}`;
    if (!meta.unsentLetters.some((l) => l && l.id === lid)) {
      meta.unsentLetters.push({
        id: lid,
        npcId,
        npcName: crisisDef.npcName,
        crisisId: crisisDef.id,
        crisisTitle: crisisDef.title,
        deathAge: st.deceasedAge,
        createdAtRun: toNum(meta.runCount, 1),
        letterText: crisisDef.letterText,
        fulfilled: false,
        fulfilledAtRun: null,
        isNpcCrisisLetter: true,
      });
    }
  }

  pushLog(
    run,
    `【🕯️ 永別 · ${crisisDef?.npcName || npcId}】${st.deceasedReason}。該角色已於本局永久退場，宿命記憶已刻入輪迴——下周目將提前兩年預警！`,
    'death'
  );
  return { ok: true, outcome: 'deceased', npcId, npcName: crisisDef?.npcName || npcId, crisisId: crisisDef?.id || null };
}

/**
 * 標記 NPC 救援成功，締結逆命羈絆並補完前世遺信
 */
export function markNpcRescued(run, meta, gameData, npcId, crisisDef) {
  if (!isObj(run) || !npcId) return { ok: false };
  const nc = ensureNpcCrisesState(run);
  ensureMetaNpcCrises(meta);
  if (!isObj(run.npcState)) run.npcState = {};
  if (!isObj(run.npcState[npcId])) {
    run.npcState[npcId] = { met: true, affection: 0, companionCount: 0, relationship: 'friend', unlockedStages: [] };
  }
  const st = run.npcState[npcId];
  const wasUnmet = !st.met;
  st.met = true;
  st.deceased = false;
  st.rescuedFromCrisis = true;
  st.affection = Math.min(100, Math.max(78, toNum(st.affection) + 40));

  if (wasUnmet) {
    run.npcMetTotal = toNum(run.npcMetTotal) + 1;
  }

  if (crisisDef?.id && !nc.triggeredIds.includes(crisisDef.id)) nc.triggeredIds.push(crisisDef.id);
  if (crisisDef?.id && !nc.rescuedIds.includes(crisisDef.id)) nc.rescuedIds.push(crisisDef.id);

  if (isObj(meta)) {
    if (crisisDef?.id && !meta.knownNpcCrises.includes(crisisDef.id)) meta.knownNpcCrises.push(crisisDef.id);
    if (crisisDef?.id && !meta.rescuedNpcCrises.includes(crisisDef.id)) meta.rescuedNpcCrises.push(crisisDef.id);
    if (!Array.isArray(meta.metNpcsEver)) meta.metNpcsEver = [];
    if (!meta.metNpcsEver.includes(npcId)) meta.metNpcsEver.push(npcId);
    if (!isObj(meta.npcFamiliarity)) meta.npcFamiliarity = {};
    meta.npcFamiliarity[npcId] = Math.max(toNum(meta.npcFamiliarity[npcId]), st.affection);

    // 補完過往周目因該 NPC 遇劫留下的遺憾遺信
    if (Array.isArray(meta.unsentLetters)) {
      for (const l of meta.unsentLetters) {
        if (l && l.isNpcCrisisLetter && l.npcId === npcId && !l.fulfilled) {
          l.fulfilled = true;
          l.fulfilledAtRun = toNum(meta.runCount, 1);
        }
      }
    }
  }

  pushLog(
    run,
    `【✨ 逆命救贖成功 · ${crisisDef?.npcName || npcId}】你成功扭轉了 ${crisisDef?.triggerAge || run.age} 歲生死死劫！${crisisDef?.npcName || npcId} 好感度飆升至 ${st.affection}%，${crisisDef?.rescueBonusDesc || '締結生死羈絆！'}`,
    'gold'
  );
  return { ok: true, outcome: 'rescued', npcId, npcName: crisisDef?.npcName || npcId, crisisId: crisisDef?.id || null, affection: st.affection };
}

/**
 * 供事件結算呼叫：依選擇與判定結果處理 NPC 死劫結局（含波斯權杖免檢定斡旋）
 */
export function resolveNpcCrisisOutcome(run, meta, gameData, eventObj, choiceObj, passed) {
  if (!isObj(eventObj) || eventObj.type !== 'npc_crisis') return null;
  const def = getNpcCrisisById(eventObj.id);
  if (!def) return null;

  // 若使用 4B 波斯萬國黃金權杖免檢定斡旋，直接判定救援成功！
  if (choiceObj?.isScepterMediation) {
    return markNpcRescued(run, meta, gameData, def.npcId, def);
  }
  const act = isObj(choiceObj?.npcCrisisAction) ? choiceObj.npcCrisisAction : null;
  const targetOutcome = act ? (passed ? act.onPass : act.onFail) : passed ? 'rescue' : 'deceased';
  if (targetOutcome === 'rescue') {
    return markNpcRescued(run, meta, gameData, def.npcId, def);
  }
  return markNpcDeceased(run, meta, gameData, def.npcId, def);
}

/**
 * 觀測者記憶室彙整：4 位角色命運死劫救援錄
 */
export function getNpcCrisesObserverSummary(run, meta) {
  const knownSet = new Set(asArray(meta?.knownNpcCrises));
  const rescuedSet = new Set(asArray(meta?.rescuedNpcCrises));
  return {
    total: NPC_CRISIS_DEFS.length,
    rescuedCount: NPC_CRISIS_DEFS.filter((d) => rescuedSet.has(d.id)).length,
    knownCount: NPC_CRISIS_DEFS.filter((d) => knownSet.has(d.id)).length,
    items: NPC_CRISIS_DEFS.map((d) => ({
      id: d.id,
      npcId: d.npcId,
      npcName: d.npcName,
      roleLabel: d.roleLabel,
      triggerAge: d.triggerAge,
      known: knownSet.has(d.id),
      rescued: rescuedSet.has(d.id),
      deceasedThisRun: isNpcDeceased(run, d.npcId),
      rescuedThisRun: isNpcRescued(run, d.npcId),
    })),
  };
}
