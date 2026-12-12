/**
 * mods.js — 《人生》純前端資料驅動 Mod 系統核心模組
 * 特色：
 * 1. 純聲明式 JSON 資料（嚴禁第三方 JS 執行），安全可靠
 * 2. 瀏覽器端採用 IndexedDB 儲存（支援大型內嵌圖片，不受 localStorage 5MB 限制；Node 環境自動回退記憶體儲存）
 * 3. 自動命名空間隔離（mod__<modId>__<itemId>），絕不污染原廠 ID
 * 4. 支援 4 大類擴充：角色（含多段對話與依戀／插頭／詞條）、事件、詞條、奢侈品
 * 5. 熱重載合成 gameData ＋ 卸載／停用 Mod 安全優雅降級
 */

export const MOD_FORMAT_VERSION = 1;
export const MOD_DB_NAME = 'rebirth_life_mods_db_v1';
export const MOD_STORE_NAME = 'mods';

export const MOD_LUXURY_CATEGORIES = [
  '名車與飛行器',
  '豪宅與莊園',
  '頂級藏品',
  '養生與生命科學',
  '超階奇觀與傳奇資產',
];

export const MOD_PORT_COLORS = [
  { id: 'blue', label: '🔵 藍（學術／工作）' },
  { id: 'gold', label: '🟡 金（商業／投資）' },
  { id: 'pink', label: '🌸 粉（情感／社交）' },
  { id: 'purple', label: '🟣 紫（藝術／靈感）' },
  { id: 'any', label: '🌈 萬用四邊接口' },
];

export const MOD_ARCHETYPE_OPTIONS = [
  { id: 'all', label: '通用（全流派皆可觸發）' },
  { id: 'scholar', label: '學神科研' },
  { id: 'career', label: '職場商業' },
  { id: 'invest', label: '金融投資' },
  { id: 'social', label: '人脈名流' },
  { id: 'art', label: '藝術文創' },
];

export const MOD_PRESET_PORTRAITS = [
  { id: 'su_yingxue', label: '氣質影后風（內建素材）' },
  { id: 'lin_xingyao', label: '流行歌姬風（內建素材）' },
  { id: 'vienna', label: '文藝畫家風（內建素材）' },
  { id: 'rachel', label: '幹練警花風（內建素材）' },
  { id: 'linche', label: '溫潤文青風（內建素材）' },
  { id: 'ethan', label: '儒雅醫師風（內建素材）' },
  { id: 'gu_tingchuan', label: '冷峻影帝風（內建素材）' },
  { id: 'elena_von', label: '頂尖學者風（內建素材）' },
];

export const MOD_PRESET_CGS = [
  { file: 'evt_life_cafe_encounter.png', label: '溫馨咖啡館邂逅' },
  { file: 'evt_life_celebrity_gala.png', label: '星光盛典晚宴' },
  { file: 'evt_life_overtime_night.png', label: '深夜霓虹寫字樓' },
  { file: 'evt_world_ai_boom.png', label: '未來科技浪潮' },
  { file: 'evt_life_startup_pitch.png', label: '創業路演現場' },
  { file: 'evt_life_hospital_vigil.png', label: '深夜病房守候' },
  { file: 'evt_life_mountain_retreat.png', label: '山林秘境靜修' },
];

export const MOD_PRESET_LUX_SPRITES = [
  { file: 'lux_item_tea_puer_cake.png', label: '珍藏古茶／養生藏品' },
  { file: 'lux_estate_villa_pool.png', label: '奢華海景莊園' },
  { file: 'lux_vehicle_supercar_red.png', label: '限量超跑' },
  { file: 'lux_item_diamond_necklace.png', label: '稀世珠寶藏品' },
  { file: 'lux_vehicle_private_jet.png', label: '私人專機' },
];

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

function clamp(v, min, max) {
  return Math.min(max, Math.max(min, toNum(v, min)));
}

function deepClone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

export function slugifyModId(raw) {
  const s = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40);
  return s || `custom_mod_${Date.now().toString(36)}`;
}

export function sanitizeText(raw, maxLen = 240) {
  return String(raw ?? '').trim().slice(0, maxLen);
}

/**
 * 嚴格圖片路徑與 DataURL 守門：禁止 javascript: / html / 任意不安全協定
 */
export function sanitizeMediaRef(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=\s]+$/i.test(s)) {
    // 限制單張內嵌圖最大約 900KB base64，避免惡意塞爆記憶體
    if (s.length > 1200000) return '';
    return s;
  }
  if (/^\.?\/?assets\/game\/[A-Za-z0-9_./-]+\.(png|webp|jpg|jpeg)$/i.test(s) && !s.includes('..')) {
    return s.startsWith('./') ? s : `./${s.replace(/^\/+/, '')}`;
  }
  if (/^[A-Za-z0-9_-]+\.(png|webp|jpg|jpeg)$/i.test(s)) {
    return s;
  }
  return '';
}

export function makeNamespacedId(modId, kindPrefix, localId) {
  const safeMod = slugifyModId(modId);
  const safeLocal = slugifyModId(localId);
  const prefix = `mod__${safeMod}__`;
  if (safeLocal.startsWith(prefix)) return safeLocal;
  return `${prefix}${kindPrefix}_${safeLocal}`;
}

export function isModEntityId(id) {
  return typeof id === 'string' && id.startsWith('mod__');
}

/* ------------------------------------------------------------------ */
/* 官方示範 Mod 包（一鍵載入體驗 4 大類完整效果）                        */
/* ------------------------------------------------------------------ */

export function createOfficialDemoMod() {
  return {
    formatVersion: MOD_FORMAT_VERSION,
    id: 'demo_cyber_tea_house',
    name: '霓虹茶室物語（官方示範 Mod）',
    author: '《人生》官方工坊',
    version: '1.0.0',
    description: '完整示範 4 大類自訂內容：新角色「沈知微」（含雙段劇情與詞條）、新詞條「霓虹慢茶道」、新事件「深夜賽博茶室的神秘對弈」、新奢華養生資產「京都百年古茶園私邸」。',
    enabled: true,
    order: 0,
    updatedAt: Date.now(),
    content: {
      npcs: [
        {
          id: 'shen_zhiwei',
          name: '沈知微',
          work: '獨立調香師 · 霓虹茶室主理人',
          desc: '隱身在金融區舊巷裡的深夜茶室主理人，擅長以冷萃烏龍與調香替都市人安神解壓。',
          meetAge: 18,
          deadlineAge: 65,
          isGolden: true,
          isRomanceable: true,
          attachment: 'affectionate',
          presetPortrait: 'vienna',
          customPortrait: '',
          portColor: 'pink',
          borrowTrait: {
            name: '冷萃定心術',
            desc: '與沈知微共飲冷萃烏龍，每回合心態回復 +2，社交與藝術修行效率 +12%。',
            effects: {
              turnMoodRegen: 2,
              socialExpMultiplier: 1.12,
              artExpMultiplier: 1.12,
            },
          },
          dialogues: [
            {
              id: 'first_tea',
              title: '霓虹巷尾的第一盞冷萃',
              relationship: 'friend',
              minAge: 18,
              minAffection: 15,
              lines: [
                { speaker: '沈知微', expression: 'normal', text: '外頭的霓虹太吵了，難得有人願意推門進來聽水壺沸騰的聲音。' },
                { speaker: '沈知微', expression: 'happy', text: '這杯冷萃高山烏龍請你喝——下次加班累了，記得留一格時間來我這裡發呆。' },
              ],
              choices: [
                { text: '「這杯茶比咖啡管用多了，以後常來！」', replyText: '那我替你留一個靠窗的位置，隨時等你。', effects: { affection: 14, mood: 8 } },
                { text: '「你對香氣和茶湯的講究很有商業潛力！」', replyText: '哈哈，你果然眼光敏銳，不過我更想先做好眼前的每一杯茶。', effects: { affection: 10, skills: { invest: 2 } } },
              ],
            },
            {
              id: 'midnight_aroma',
              title: '打烊後的專屬調香',
              relationship: 'lover',
              minAge: 20,
              minAffection: 72,
              lines: [
                { speaker: '沈知微', expression: 'blush', text: '店門已經掛上休息牌了……這瓶雪松配白茶的香氛，是照著你身上的氣息調的。' },
                { speaker: '沈知微', expression: 'happy', text: '不管外面的世界多喧囂，只要你在，我這裡永遠亮著一盞暖燈。' },
              ],
              choices: [
                { text: '輕握她的手：「以後這間茶室，我也想陪你一起守下去。」', replyText: '一言為定，那你可不准輕易爽約喔。', effects: { affection: 16, mood: 15 } },
              ],
            },
          ],
        },
      ],
      traits: [
        {
          id: 'neon_tea_zen',
          name: '霓虹慢茶道',
          desc: '來自《霓虹茶室物語》的修心詞條：心態上限 +15、每回合精力 +3、戀愛與社交收益 +15%。',
          rarity: 'gold',
          isStarter: true,
          effects: {
            maxMood: 15,
            turnEnergyRegen: 3,
            socialExpMultiplier: 1.15,
            romanceAffectionMult: 1.15,
          },
        },
      ],
      events: [
        {
          id: 'cyber_tea_chess',
          title: '【Mod 事件】深夜賽博茶室的神秘對弈',
          desc: '深秋雨夜，你在霓虹巷尾的茶室遇見一位神秘的跨國投資老前輩，他邀你在茶香之中對弈一局，賭注是一張罕見的業界入場券。',
          minAge: 20,
          maxAge: 52,
          archetypes: ['all'],
          cg: 'evt_life_cafe_encounter.png',
          customCg: '',
          choices: [
            {
              text: '沉著落子與前輩以茶論局（社交判定 · 難度 14）',
              requireCheck: true,
              checkSkill: 'social',
              difficulty: 14,
              successEffects: { money: 280000, worldlyScore: 220, mood: 10 },
              failEffects: { mood: -6, energy: -5 },
            },
            {
              text: '誠懇請教投資心法並結交人脈（穩健收穫）',
              requireCheck: false,
              successEffects: { skills: { invest: 3, social: 2 }, mood: 6 },
              failEffects: {},
            },
            {
              text: '婉拒勝負，專心喝完這壺熱茶休養生息',
              requireCheck: false,
              successEffects: { energy: 15, mood: 14, health: 4 },
              failEffects: {},
            },
          ],
        },
      ],
      luxuries: [
        {
          id: 'kyoto_tea_estate',
          name: '京都百年古茶園私邸',
          category: '養生與生命科學',
          tierLabel: '千萬富豪',
          costMoney: 88000000,
          worldlyScore: 1450,
          sprite: 'lux_item_tea_puer_cake.png',
          customSprite: '',
          capBonus: { health: 12, energy: 8, mood: 18 },
          passiveRegen: { health: 3, energy: 4, mood: 6 },
          desc: '隱於嵐山雲霧間的私人古茶園與枯山水宅邸，四季茶香滋養身心，顯著拉升心態與健康上限。',
        },
      ],
    },
  };
}

/* ------------------------------------------------------------------ */
/* 嚴格結構驗證與標準化                                                 */
/* ------------------------------------------------------------------ */

export function validateModPackage(raw) {
  const errors = [];
  if (!isObj(raw)) {
    return { ok: false, errors: ['Mod 內容必須是合法的 JSON 物件。'], pkg: null };
  }

  const id = slugifyModId(raw.id || raw.name);
  const name = sanitizeText(raw.name, 48);
  if (!name) errors.push('缺少 Mod 名稱（name）。');

  const author = sanitizeText(raw.author || '匿名創作者', 32);
  const version = sanitizeText(raw.version || '1.0.0', 16);
  const description = sanitizeText(raw.description || '', 260);

  const src = isObj(raw.content) ? raw.content : raw;

  // 1. 驗證角色
  const npcs = [];
  for (const [idx, item] of asArray(src.npcs).slice(0, 30).entries()) {
    if (!isObj(item)) continue;
    const npcName = sanitizeText(item.name, 28);
    if (!npcName) {
      errors.push(`第 ${idx + 1} 位自訂角色缺少姓名。`);
      continue;
    }
    const localId = slugifyModId(item.id || `npc_${idx + 1}`);
    const meetAge = clamp(item.meetAge, 6, 75);
    const deadlineAge = clamp(item.deadlineAge || 75, meetAge + 4, 96);
    const attachment = ['independent', 'affectionate', 'possessive'].includes(item.attachment)
      ? item.attachment
      : 'independent';
    const portColor = ['blue', 'gold', 'pink', 'purple', 'any'].includes(item.portColor)
      ? item.portColor
      : 'pink';
    const customPortrait = sanitizeMediaRef(item.customPortrait);
    const presetPortrait = sanitizeText(item.presetPortrait || 'vienna', 40);

    let borrowTrait = null;
    if (isObj(item.borrowTrait) && sanitizeText(item.borrowTrait.name, 24)) {
      const fx = isObj(item.borrowTrait.effects) ? item.borrowTrait.effects : {};
      borrowTrait = {
        name: sanitizeText(item.borrowTrait.name, 24),
        desc: sanitizeText(item.borrowTrait.desc || '來自社群 Mod 角色的專屬詞條。', 140),
        effects: sanitizeTraitEffects(fx),
      };
    }

    const dialogues = [];
    for (const [dIdx, d] of asArray(item.dialogues).slice(0, 6).entries()) {
      if (!isObj(d) || !sanitizeText(d.title, 40)) continue;
      const lines = asArray(d.lines)
        .slice(0, 12)
        .filter((l) => isObj(l) && sanitizeText(l.text, 240))
        .map((l) => ({
          speaker: sanitizeText(l.speaker || npcName, 24),
          expression: ['normal', 'happy', 'blush', 'sad', 'angry', 'surprised', 'tender'].includes(l.expression)
            ? l.expression
            : 'normal',
          text: sanitizeText(l.text, 240),
        }));
      if (lines.length === 0) continue;
      const choices = asArray(d.choices)
        .slice(0, 4)
        .filter((c) => isObj(c) && sanitizeText(c.text, 80))
        .map((c) => ({
          text: sanitizeText(c.text, 80),
          replyText: sanitizeText(c.replyText || '謝謝你的陪伴。', 180),
          replyExpression: 'happy',
          effects: sanitizeSimpleEffects(c.effects),
        }));
      dialogues.push({
        id: slugifyModId(d.id || `dlg_${dIdx + 1}`),
        title: sanitizeText(d.title, 40),
        relationship: d.relationship === 'lover' ? 'lover' : 'friend',
        minAge: clamp(d.minAge, 6, 80),
        minAffection: clamp(d.minAffection, 0, 100),
        lines,
        choices: choices.length > 0 ? choices : [{ text: '微笑點頭', replyText: '能遇見你真好。', replyExpression: 'happy', effects: { affection: 8, mood: 5 } }],
      });
    }

    npcs.push({
      id: localId,
      name: npcName,
      work: sanitizeText(item.work || '自由創作者', 36),
      desc: sanitizeText(item.desc || '', 200),
      meetAge,
      deadlineAge,
      isGolden: Boolean(item.isGolden),
      isRomanceable: item.isRomanceable !== false,
      attachment,
      portColor,
      presetPortrait,
      customPortrait,
      borrowTrait,
      dialogues,
    });
  }

  // 2. 驗證詞條
  const traits = [];
  for (const [idx, item] of asArray(src.traits).slice(0, 30).entries()) {
    if (!isObj(item)) continue;
    const tName = sanitizeText(item.name, 28);
    if (!tName) {
      errors.push(`第 ${idx + 1} 個自訂詞條缺少名稱。`);
      continue;
    }
    traits.push({
      id: slugifyModId(item.id || `trait_${idx + 1}`),
      name: tName,
      desc: sanitizeText(item.desc || '玩家自訂詞條效果。', 180),
      rarity: ['common', 'rare', 'gold'].includes(item.rarity) ? item.rarity : 'rare',
      isStarter: Boolean(item.isStarter),
      customIcon: sanitizeMediaRef(item.customIcon),
      effects: sanitizeTraitEffects(item.effects),
    });
  }

  // 3. 驗證事件
  const events = [];
  for (const [idx, item] of asArray(src.events).slice(0, 40).entries()) {
    if (!isObj(item)) continue;
    const eTitle = sanitizeText(item.title, 48);
    const eDesc = sanitizeText(item.desc, 360);
    if (!eTitle || !eDesc) {
      errors.push(`第 ${idx + 1} 場自訂事件缺少標題或描述。`);
      continue;
    }
    const minAge = clamp(item.minAge ?? 18, 6, 85);
    const maxAge = clamp(item.maxAge ?? 65, minAge, 96);
    const choices = asArray(item.choices)
      .slice(0, 4)
      .filter((c) => isObj(c) && sanitizeText(c.text, 100))
      .map((c, cIdx) => {
        const requireCheck = Boolean(c.requireCheck);
        const checkSkill = ['study', 'work', 'invest', 'social', 'art'].includes(c.checkSkill) ? c.checkSkill : 'social';
        return {
          id: slugifyModId(c.id || `choice_${cIdx + 1}`),
          text: sanitizeText(c.text, 100),
          requireCheck,
          checkSkill: requireCheck ? checkSkill : undefined,
          difficulty: requireCheck ? clamp(c.difficulty ?? 14, 6, 30) : undefined,
          successEffects: sanitizeSimpleEffects(c.successEffects),
          failEffects: sanitizeSimpleEffects(c.failEffects),
        };
      });
    if (choices.length === 0) {
      errors.push(`自訂事件「${eTitle}」至少需要 1 個選項。`);
      continue;
    }
    const archetypes = asArray(item.archetypes).filter((a) => ['all', 'scholar', 'career', 'invest', 'social', 'art'].includes(a));
    events.push({
      id: slugifyModId(item.id || `event_${idx + 1}`),
      title: eTitle,
      desc: eDesc,
      minAge,
      maxAge,
      archetypes: archetypes.length > 0 ? archetypes : ['all'],
      cg: sanitizeMediaRef(item.cg) || 'evt_life_cafe_encounter.png',
      customCg: sanitizeMediaRef(item.customCg),
      choices,
    });
  }

  // 4. 驗證奢侈品
  const luxuries = [];
  for (const [idx, item] of asArray(src.luxuries).slice(0, 30).entries()) {
    if (!isObj(item)) continue;
    const lName = sanitizeText(item.name, 36);
    if (!lName) {
      errors.push(`第 ${idx + 1} 件自訂奢侈品缺少名稱。`);
      continue;
    }
    const cat = MOD_LUXURY_CATEGORIES.includes(item.category) ? item.category : '養生與生命科學';
    const costMoney = clamp(item.costMoney ?? item.price ?? 10000000, 10000, 500000000000);
    const cap = isObj(item.capBonus) ? item.capBonus : {};
    const regen = isObj(item.passiveRegen) ? item.passiveRegen : {};
    luxuries.push({
      id: slugifyModId(item.id || `lux_${idx + 1}`),
      name: lName,
      category: cat,
      tierLabel: sanitizeText(item.tierLabel || (costMoney >= 1e9 ? '億萬富豪' : costMoney >= 1e7 ? '千萬富豪' : '百萬新貴'), 16),
      costMoney,
      worldlyScore: clamp(item.worldlyScore ?? 500, 0, 50000),
      sprite: sanitizeMediaRef(item.sprite) || 'lux_item_tea_puer_cake.png',
      customSprite: sanitizeMediaRef(item.customSprite),
      capBonus: {
        health: clamp(cap.health ?? 0, 0, 60),
        energy: clamp(cap.energy ?? 0, 0, 60),
        mood: clamp(cap.mood ?? 0, 0, 60),
      },
      passiveRegen: {
        health: clamp(regen.health ?? 0, 0, 20),
        energy: clamp(regen.energy ?? 0, 0, 20),
        mood: clamp(regen.mood ?? 0, 0, 20),
      },
      desc: sanitizeText(item.desc || '玩家自訂奢華藏品。', 200),
    });
  }

  if (errors.length > 0) {
    return { ok: false, errors, pkg: null };
  }

  const pkg = {
    formatVersion: MOD_FORMAT_VERSION,
    id,
    name,
    author,
    version,
    description,
    enabled: raw.enabled !== false,
    order: toNum(raw.order, 100),
    updatedAt: toNum(raw.updatedAt, Date.now()),
    content: { npcs, traits, events, luxuries },
  };
  return { ok: true, errors: [], pkg };
}

function sanitizeTraitEffects(raw) {
  if (!isObj(raw)) return {};
  const out = {};
  const multKeys = [
    'studyExpMultiplier',
    'workExpMultiplier',
    'investExpMultiplier',
    'socialExpMultiplier',
    'artExpMultiplier',
    'moneyMultiplier',
    'romanceAffectionMult',
    'petBondMult',
    'expeditionSuccessMult',
  ];
  const flatKeys = [
    'maxHealth',
    'maxEnergy',
    'maxMood',
    'turnHealthRegen',
    'turnEnergyRegen',
    'turnMoodRegen',
    'scratchcardBonus',
    'body',
    'intelligence',
    'willpower',
    'charisma',
    'luck',
  ];
  for (const k of multKeys) {
    if (raw[k] !== undefined && raw[k] !== null && raw[k] !== '') {
      const val = clamp(raw[k], 0.5, 2.5);
      if (Math.abs(val - 1) > 0.001) out[k] = Number(val.toFixed(2));
    }
  }
  for (const k of flatKeys) {
    if (raw[k] !== undefined && raw[k] !== null && raw[k] !== '') {
      const val = Math.round(clamp(raw[k], -20, 40));
      if (val !== 0) out[k] = val;
    }
  }
  return out;
}

function sanitizeSimpleEffects(raw) {
  if (!isObj(raw)) return {};
  const out = {};
  if (raw.money) out.money = Math.round(clamp(raw.money, -1e9, 1e9));
  if (raw.worldlyScore) out.worldlyScore = Math.round(clamp(raw.worldlyScore, -5000, 10000));
  if (raw.energy) out.energy = Math.round(clamp(raw.energy, -50, 50));
  if (raw.mood) out.mood = Math.round(clamp(raw.mood, -50, 50));
  if (raw.health) out.health = Math.round(clamp(raw.health, -40, 40));
  if (raw.affection) out.affection = Math.round(clamp(raw.affection, -30, 35));
  if (isObj(raw.skills)) {
    const sk = {};
    for (const k of ['study', 'work', 'invest', 'social', 'art']) {
      if (raw.skills[k]) sk[k] = Math.round(clamp(raw.skills[k], -10, 15));
    }
    if (Object.keys(sk).length > 0) out.skills = sk;
  }
  return out;
}

export function parseAndValidateModJson(jsonText) {
  try {
    const parsed = JSON.parse(String(jsonText || ''));
    return validateModPackage(parsed);
  } catch (err) {
    return { ok: false, errors: [`JSON 語法解析失敗：${err.message}`], pkg: null };
  }
}

export function exportModToJsonString(pkg) {
  const clean = {
    formatVersion: MOD_FORMAT_VERSION,
    id: pkg.id,
    name: pkg.name,
    author: pkg.author,
    version: pkg.version,
    description: pkg.description,
    content: pkg.content,
  };
  return JSON.stringify(clean, null, 2);
}

/* ------------------------------------------------------------------ */
/* IndexedDB 持久化層（Node 測試環境自動回退記憶體儲存）                */
/* ------------------------------------------------------------------ */

const fallbackMemStore = new Map();

export function __resetModMemStoreForTest() {
  fallbackMemStore.clear();
}

function hasIndexedDb() {
  return typeof indexedDB !== 'undefined' && indexedDB !== null;
}

function openModDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(MOD_DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(MOD_STORE_NAME)) {
        db.createObjectStore(MOD_STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('無法開啟 Mod IndexedDB'));
  });
}

export async function listInstalledMods() {
  if (!hasIndexedDb()) {
    return Array.from(fallbackMemStore.values())
      .map((m) => deepClone(m))
      .sort((a, b) => toNum(a.order) - toNum(b.order) || toNum(a.updatedAt) - toNum(b.updatedAt));
  }
  try {
    const db = await openModDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(MOD_STORE_NAME, 'readonly');
      const req = tx.objectStore(MOD_STORE_NAME).getAll();
      req.onsuccess = () => {
        const list = asArray(req.result).sort((a, b) => toNum(a.order) - toNum(b.order) || toNum(a.updatedAt) - toNum(b.updatedAt));
        resolve(list);
      };
      req.onerror = () => reject(req.error);
    });
  } catch (err) {
    console.warn('[mods] IndexedDB 讀取失敗，回退記憶體儲存：', err);
    return Array.from(fallbackMemStore.values()).map((m) => deepClone(m));
  }
}

export async function saveModPackage(rawPkg) {
  const checked = validateModPackage(rawPkg);
  if (!checked.ok) return checked;
  const pkg = { ...checked.pkg, updatedAt: Date.now() };
  if (!hasIndexedDb()) {
    fallbackMemStore.set(pkg.id, deepClone(pkg));
    return { ok: true, pkg };
  }
  try {
    const db = await openModDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(MOD_STORE_NAME, 'readwrite');
      tx.objectStore(MOD_STORE_NAME).put(pkg);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    return { ok: true, pkg };
  } catch (err) {
    fallbackMemStore.set(pkg.id, deepClone(pkg));
    return { ok: true, pkg, warning: `IndexedDB 寫入失敗，已暫存於本次工作階段：${err.message}` };
  }
}

export async function deleteModPackage(modId) {
  const id = String(modId || '');
  if (!id) return { ok: false, reason: '無效的 Mod ID。' };
  fallbackMemStore.delete(id);
  if (!hasIndexedDb()) return { ok: true };
  try {
    const db = await openModDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(MOD_STORE_NAME, 'readwrite');
      tx.objectStore(MOD_STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    return { ok: true };
  } catch (err) {
    return { ok: false, reason: err.message };
  }
}

export async function setModEnabled(modId, enabled) {
  const mods = await listInstalledMods();
  const target = mods.find((m) => m.id === modId);
  if (!target) return { ok: false, reason: '找不到指定 Mod。' };
  target.enabled = Boolean(enabled);
  return saveModPackage(target);
}

export async function reorderInstalledMod(modId, delta) {
  const mods = await listInstalledMods();
  const idx = mods.findIndex((m) => m.id === modId);
  if (idx < 0) return { ok: false, reason: '找不到指定 Mod。' };
  const targetIdx = idx + (delta < 0 ? -1 : 1);
  if (targetIdx < 0 || targetIdx >= mods.length) return { ok: true, mods };
  const [moved] = mods.splice(idx, 1);
  mods.splice(targetIdx, 0, moved);
  for (let i = 0; i < mods.length; i += 1) {
    mods[i].order = i;
    await saveModPackage(mods[i]);
  }
  return { ok: true, mods };
}

/* ------------------------------------------------------------------ */
/* 合成 Mod 資料至執行期 gameData（熱重載 + 命名空間隔離）              */
/* ------------------------------------------------------------------ */

export function snapshotBaseGameData(gameData) {
  return deepClone(gameData);
}

function buildPortMapForColor(color) {
  const c = ['blue', 'gold', 'pink', 'purple', 'any'].includes(color) ? color : 'pink';
  return { top: c, right: c, bottom: c, left: c };
}

/**
 * 原地重置並重新合成 gameData（讓所有持有 gameData 參照的模組即時生效）
 */
export function applyActiveModsToGameData(targetGameData, baseSnapshot, installedMods) {
  if (!isObj(targetGameData) || !isObj(baseSnapshot)) return { activeMods: [], counts: { npcs: 0, traits: 0, events: 0, luxuries: 0 } };

  // 先從純淨基底還原所有會被 Mod 擴充的欄位
  const fresh = deepClone(baseSnapshot);
  targetGameData.npcs = asArray(fresh.npcs);
  targetGameData.traits = asArray(fresh.traits);
  targetGameData.events = asArray(fresh.events);
  targetGameData.dialogues = asArray(fresh.dialogues);
  targetGameData.wealth = isObj(fresh.wealth) ? fresh.wealth : { luxuries: [] };
  if (!Array.isArray(targetGameData.wealth.luxuries)) targetGameData.wealth.luxuries = [];
  targetGameData.npcSocial = isObj(fresh.npcSocial) ? fresh.npcSocial : { cohorts: [] };
  if (!Array.isArray(targetGameData.npcSocial.cohorts)) targetGameData.npcSocial.cohorts = [];
  targetGameData.backpackPorts = isObj(fresh.backpackPorts) ? fresh.backpackPorts : {};
  if (!isObj(targetGameData.backpackPorts.npcPorts)) targetGameData.backpackPorts.npcPorts = {};
  targetGameData.familyAndMarriage = isObj(fresh.familyAndMarriage) ? fresh.familyAndMarriage : {};
  if (!isObj(targetGameData.familyAndMarriage.npcAttachmentOverrides)) {
    targetGameData.familyAndMarriage.npcAttachmentOverrides = {};
  }

  const activeMods = asArray(installedMods)
    .filter((m) => isObj(m) && m.enabled !== false)
    .sort((a, b) => toNum(a.order) - toNum(b.order));

  const modNpcIds = [];
  const counts = { npcs: 0, traits: 0, events: 0, luxuries: 0 };

  for (const mod of activeMods) {
    const c = isObj(mod.content) ? mod.content : {};

    // 1. 注入自訂詞條
    for (const t of asArray(c.traits)) {
      const fullId = makeNamespacedId(mod.id, 'trait', t.id);
      if (targetGameData.traits.some((x) => x && x.id === fullId)) continue;
      targetGameData.traits.push({
        id: fullId,
        name: t.name,
        desc: t.desc,
        rarity: t.rarity || 'rare',
        isStarter: Boolean(t.isStarter),
        isModContent: true,
        modId: mod.id,
        modName: mod.name,
        modIcon: t.customIcon || null,
        effects: isObj(t.effects) ? { ...t.effects } : {},
      });
      counts.traits += 1;
    }

    // 2. 注入自訂角色（含依戀、四邊插頭、專屬借詞條、多段對話）
    for (const n of asArray(c.npcs)) {
      const fullId = makeNamespacedId(mod.id, 'npc', n.id);
      if (targetGameData.npcs.some((x) => x && x.id === fullId)) continue;
      const npcObj = {
        id: fullId,
        name: n.name,
        work: n.work,
        desc: n.desc,
        is_golden: Boolean(n.isGolden),
        is_romanceable: n.isRomanceable !== false,
        meetStage: n.meetAge < 18 ? 'student' : 'adult',
        meetAge: toNum(n.meetAge, 18),
        deadlineAge: toNum(n.deadlineAge, 75),
        shape: [[1, 1]],
        rotatable: true,
        isModContent: true,
        modId: mod.id,
        modName: mod.name,
        modPortrait: n.customPortrait || null,
        modPresetPortrait: n.presetPortrait || 'vienna',
        quest_block: {
          id: `${fullId}_block`,
          name: `陪伴 ${n.name}`,
          shape: [[1, 1]],
          rotatable: true,
          cost: { energy: 8 },
          effects: { affection: 10, mood: 6 },
        },
        stages: [
          { stage: 1, minAffection: 20, title: `與 ${n.name} 初識`, desc: n.desc || `你與 ${n.name} 逐漸熟悉起來。` },
          { stage: 2, minAffection: 55, title: `${n.name} 的信賴`, desc: `${n.name} 願意與你分享更多內心故事。` },
          { stage: 3, minAffection: 85, title: `與 ${n.name} 的深度羈絆`, desc: `你們成為彼此生命中不可或缺的重要存在。` },
        ],
      };
      if (isObj(n.borrowTrait) && n.borrowTrait.name) {
        npcObj.borrowTrait = {
          id: makeNamespacedId(mod.id, 'borrow', n.id),
          name: n.borrowTrait.name,
          desc: n.borrowTrait.desc || '來自自訂角色的專屬詞條。',
          effects: isObj(n.borrowTrait.effects) ? { ...n.borrowTrait.effects } : {},
        };
      }
      targetGameData.npcs.push(npcObj);
      modNpcIds.push(fullId);
      counts.npcs += 1;

      // 背包四邊插頭
      targetGameData.backpackPorts.npcPorts[fullId] = buildPortMapForColor(n.portColor);
      // 依戀風格
      if (['independent', 'affectionate', 'possessive'].includes(n.attachment)) {
        targetGameData.familyAndMarriage.npcAttachmentOverrides[fullId] = n.attachment;
      }
      // 對話劇情
      for (const dlg of asArray(n.dialogues)) {
        const dlgId = makeNamespacedId(mod.id, 'dlg', `${n.id}_${dlg.id}`);
        targetGameData.dialogues.push({
          id: dlgId,
          npcId: fullId,
          npcName: n.name,
          title: dlg.title,
          relationship: dlg.relationship === 'lover' ? 'lover' : 'friend',
          minAge: toNum(dlg.minAge, n.meetAge || 18),
          maxAge: 85,
          minAffection: toNum(dlg.minAffection, 15),
          bg: 'bg_scene_cafe_afternoon.png',
          isModContent: true,
          modId: mod.id,
          lines: asArray(dlg.lines),
          choices: asArray(dlg.choices),
        });
      }
    }

    // 3. 注入自訂事件
    for (const ev of asArray(c.events)) {
      const fullId = makeNamespacedId(mod.id, 'evt', ev.id);
      if (targetGameData.events.some((x) => x && x.id === fullId)) continue;
      targetGameData.events.push({
        id: fullId,
        type: 'random',
        title: ev.title,
        desc: ev.desc,
        minAge: toNum(ev.minAge, 18),
        maxAge: toNum(ev.maxAge, 65),
        archetypes: asArray(ev.archetypes).length > 0 ? [...ev.archetypes] : ['all'],
        cg: ev.customCg || ev.cg || 'evt_life_cafe_encounter.png',
        isModContent: true,
        modId: mod.id,
        modName: mod.name,
        choices: asArray(ev.choices).map((ch, idx) => ({
          id: `${fullId}_c${idx + 1}`,
          text: ch.text,
          requireCheck: Boolean(ch.requireCheck),
          checkSkill: ch.requireCheck ? ch.checkSkill || 'social' : undefined,
          difficulty: ch.requireCheck ? toNum(ch.difficulty, 14) : undefined,
          successEffects: isObj(ch.successEffects) ? { ...ch.successEffects } : {},
          failEffects: isObj(ch.failEffects) ? { ...ch.failEffects } : {},
        })),
      });
      counts.events += 1;
    }

    // 4. 注入自訂奢侈品
    for (const lux of asArray(c.luxuries)) {
      const fullId = makeNamespacedId(mod.id, 'lux', lux.id);
      if (targetGameData.wealth.luxuries.some((x) => x && x.id === fullId)) continue;
      targetGameData.wealth.luxuries.push({
        id: fullId,
        category: lux.category || '養生與生命科學',
        tierLabel: lux.tierLabel || '千萬富豪',
        sprite: lux.customSprite || lux.sprite || 'lux_item_tea_puer_cake.png',
        modSprite: lux.customSprite || null,
        name: lux.name,
        costMoney: toNum(lux.costMoney, 10000000),
        worldlyScore: toNum(lux.worldlyScore, 500),
        passiveMood: 0,
        capBonus: isObj(lux.capBonus) ? { ...lux.capBonus } : {},
        passiveRegen: isObj(lux.passiveRegen) ? { ...lux.passiveRegen } : {},
        desc: lux.desc || '來自社群 Mod 的自訂藏品。',
        isModContent: true,
        modId: mod.id,
        modName: mod.name,
      });
      counts.luxuries += 1;
    }
  }

  // 若有啟用中的 Mod 角色，動態新增「社群創作圈」分頁（無 Mod 角色時保持原廠介面零改動）
  if (modNpcIds.length > 0) {
    targetGameData.npcSocial.cohorts.push({
      id: 'cohort_community_mods',
      name: '社群 Mod 角色圈',
      shortName: 'Mod 角色',
      badge: '🧩 Mod 圈',
      color: '#9B59B6',
      kind: 'stage',
      ageRangeText: '全年齡',
      sceneDesc: '由你與社群創作者打造的自訂角色，會於各自設定的年齡與你相遇。',
      unlockHint: '啟用含自訂角色的 Mod 即可於對應年齡相遇',
      unlockRule: { type: 'age', minAge: 6 },
      memberIds: modNpcIds,
    });
  }

  targetGameData._activeModsMeta = {
    activeCount: activeMods.length,
    activeIds: activeMods.map((m) => m.id),
    activeNames: activeMods.map((m) => m.name),
    counts,
  };

  return { activeMods, counts };
}

/* ------------------------------------------------------------------ */
/* 卸載／停用 Mod 後對既有存檔進行優雅降級（防止空指針或白屏）           */
/* ------------------------------------------------------------------ */

export function sanitizeRunAgainstActiveGameData(run, gameData) {
  if (!isObj(run) || !isObj(gameData)) return { removedCount: 0, missingModRefs: [] };
  const validNpcIds = new Set(asArray(gameData.npcs).map((n) => n && n.id).filter(Boolean));
  const validTraitIds = new Set(asArray(gameData.traits).map((t) => t && t.id).filter(Boolean));
  const missingModRefs = [];
  let removedCount = 0;

  // 1. 清理背包中來自已停用 Mod 的 NPC 方塊
  if (Array.isArray(run.backpack?.placedBlocks)) {
    const before = run.backpack.placedBlocks.length;
    run.backpack.placedBlocks = run.backpack.placedBlocks.filter((b) => {
      if (b && b.isNpcBlock && isModEntityId(b.npcId) && !validNpcIds.has(b.npcId)) {
        missingModRefs.push(b.npcId);
        return false;
      }
      return true;
    });
    removedCount += before - run.backpack.placedBlocks.length;
  }

  // 2. 清理已停用 Mod 的借用詞條
  if (Array.isArray(run.borrowedNpcIds)) {
    const before = run.borrowedNpcIds.length;
    run.borrowedNpcIds = run.borrowedNpcIds.filter((id) => {
      if (isModEntityId(id) && !validNpcIds.has(id)) {
        missingModRefs.push(id);
        return false;
      }
      return true;
    });
    removedCount += before - run.borrowedNpcIds.length;
  }

  // 3. 清理已停用 Mod 的裝備詞條槽位（保留原始 run.traits 歷史，但從主動槽卸下防空指針）
  if (Array.isArray(run.equippedTraitIds)) {
    const before = run.equippedTraitIds.length;
    run.equippedTraitIds = run.equippedTraitIds.filter((id) => {
      if (isModEntityId(id) && !validTraitIds.has(id)) {
        missingModRefs.push(id);
        return false;
      }
      return true;
    });
    removedCount += before - run.equippedTraitIds.length;
  }

  // 4. 清理家辦合夥席位與房間訪客
  if (isObj(run.wealth?.partnerSeats)) {
    for (const seat of Object.keys(run.wealth.partnerSeats)) {
      const id = run.wealth.partnerSeats[seat];
      if (isModEntityId(id) && !validNpcIds.has(id)) {
        run.wealth.partnerSeats[seat] = null;
        missingModRefs.push(id);
        removedCount += 1;
      }
    }
  }
  if (Array.isArray(run.roomVisitors)) {
    const before = run.roomVisitors.length;
    run.roomVisitors = run.roomVisitors.filter((v) => !(v && isModEntityId(v.id) && !validNpcIds.has(v.id)));
    removedCount += before - run.roomVisitors.length;
  }

  return { removedCount, missingModRefs: Array.from(new Set(missingModRefs)) };
}
