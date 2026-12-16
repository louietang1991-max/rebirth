/**
 * ui_room.js — 2D 互動像素房間、時間背包、刮刮卡與事件彈窗介面
 * 純 ES6 模組，直接對齊 index.html DOM IDs 與 main.js actions 契約。
 */

import { audioManager, playSfx, setBgmMood } from './audio.js';
import { TRACK_LABELS } from './engine.js';
import { getBlockPreferenceEffect, PREFERENCE_AXIS_LABELS } from './vitals.js';
import { formatMoneyShort, getWealthTierInfo } from './wealth.js';
import { renderVentureModal } from './ui_venture.js';
import { renderEndingGalleryInObserver, enhanceEndingModalWithLegacy, renderOriginModal, openCgLightbox } from './ui_legacy.js';
import { createOnboardingUI } from './ui_onboarding.js';
import { createRoomLifeUI } from './ui_room_life.js';
import { createBackpackPresetsAndShortcutsUI } from './ui_backpack_presets.js';
import { createExpeditionUi } from './ui_expedition.js';
import { createModsUi } from './ui_mods.js';
import {
  createExperienceUI,
  buildPlainEffectSummary,
  classifyActivityPaletteGroup,
  buildUpcomingCohortsHtml,
} from './ui_experience.js';
import { warmCurrentStage } from './assets.js';

const STAGE_META = {
  student: { label: '求學期', unit: '每回合 = 半年' },
  prime: { label: '黃金衝刺期', unit: '每回合 = 一季' },
  late: { label: '中晚年期', unit: '每回合 = 2 年' },
};

const TREE_GROUP_LABELS = {
  tutoring: '📚 補習與學習',
  sports: '🏃 運動體能',
  culture: '🎨 文化藝術',
  entertainment: '🎮 休閒娛樂',
  social: '💬 社交互動',
  travel: '🧭 旅行與探索',
  writing: '✍️ 閱讀與創作',
  leisure: '🌿 療癒與陪伴',
  career: '💼 職涯理財',
};
const SKILL_LABELS = { study: '學習', work: '工作', invest: '投資', social: '社交', art: '藝術' };

/* 時間背包左側分類：分類＝插頭色，同分類方塊同顏色，一眼看懂誰能接誰 */
const PORT_CATEGORY_META = {
  study_work: {
    label: '學習職場',
    icon: '🔵',
    color: '#3b82f6',
    shortDesc: '藍插頭 · 課業與職場成長',
    desc: '課業、考試與工作職涯類方塊。插頭是藍色，接上夥伴的同色藍插頭即可加倍技能成長。',
  },
  art: {
    label: '藝術創作',
    icon: '🟣',
    color: '#a855f7',
    shortDesc: '紫插頭 · 藝術與靈感創作',
    desc: '繪畫、音樂、寫作等創作方塊。插頭是紫色，與同色紫插頭連攜可觸發靈感共鳴。',
  },
  social: {
    label: '社交人脈',
    icon: '🟡',
    color: '#eab308',
    shortDesc: '黃插頭 · 聚會與人脈經營',
    desc: '交際、聚會、陪伴類方塊。插頭是黃色，接通同色黃插頭能擴展人脈網。',
  },
  invest_home: {
    label: '投資家務',
    icon: '🟢',
    color: '#22c55e',
    shortDesc: '綠插頭 · 理財與家務管理',
    desc: '理財投資與家務管理類方塊。插頭是綠色，接通同色綠插頭可累積家業與盤纏。',
  },
  rest: {
    label: '休養通用',
    icon: '⚪',
    color: '#9fb0c4',
    shortDesc: '白萬用 · 回補精力防過勞',
    desc: '休息、療癒與雜務方塊，四邊都是白色萬用插頭，轉哪一面都能接通，負責回補精力與心態。',
  },
  npc: {
    label: '親友陪伴',
    icon: '👥',
    color: '#f472b6',
    shortDesc: '貼近同色活動插頭 → 雙倍成長',
    desc: '摯友的陪伴方塊：顏色就是他自己的插頭色，靠在活動方塊的同色插頭旁即接通光橋，雙倍成長並提升好感。',
  },
  special: {
    label: '專項事業',
    icon: '🏛️',
    color: '#f2b134',
    shortDesc: '企業經營 · 財富治理 · 傳世藍圖',
    desc: '企業經營、破億財富治理與傳世藍圖等專項大塊，佔格多但收益與成就極高。',
  },
};

/* 左側分類面板的固定排序：活動四色 → 休養萬用 → 親友 → 專項 */
const PALETTE_CATEGORY_ORDER = ['study_work', 'art', 'social', 'invest_home', 'rest', 'npc', 'special'];

/** 依插頭方位表判斷分類（同分類＝同插頭色；四邊萬用歸休養） */
function resolvePortCategoryFromPorts(ports) {
  const table = ports || {};
  const typed = ['N', 'E', 'S', 'W'].map((d) => table[d]).filter((v) => v && v !== 'omni');
  if (typed.length === 0) return 'rest';
  return PORT_CATEGORY_META[typed[0]] ? typed[0] : 'study_work';
}

/** 依方塊插頭類型判斷它屬於哪個分類（同分類＝同插頭色） */
function resolveActivityPortCategory(act, pInfo) {
  return resolvePortCategoryFromPorts(pInfo?.rotatedPorts);
}

const ATTR_LABELS = { body: '體魄', intelligence: '智力', willpower: '意志', charisma: '魅力', luck: '運氣' };

const esc = (v) =>
  String(v ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');

const num = (v, fallback = 0) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
};

function getNpcBlockDef(npc) {
  if (!npc) return null;
  const qb = npc.quest_block && !Array.isArray(npc.quest_block) ? npc.quest_block : null;
  return {
    id: npc.id,
    npcId: npc.id,
    name: (qb && qb.name) || `陪伴 ${npc.name}`,
    shape: (qb && qb.shape) || npc.quest_block_shape || npc.shape || [[1]],
    color: (qb && qb.color) || (npc.is_golden ? '#f5a623' : '#ff8a80'),
    rotatable: qb && qb.rotatable !== undefined ? qb.rotatable : npc.rotatable !== false,
    isNpcBlock: true,
    isGolden: npc.is_golden === true,
    cost: (qb && qb.cost) || {},
    effects: (qb && qb.effects) || {},
    desc: (qb && qb.desc) || npc.bio || '',
  };
}

const NPC_PORTRAIT_ALIASES = {
  golden_npc_vienna: 'vienna',
  golden_npc_linche: 'ethan',
  npc_suqing: 'orig_su_wanyun',
  npc_ahao: 'orig_song_jiahao',
  npc_chen: 'orig_chen_kexin',
};

const ROOM_FURNITURE_MAP = {
  1: {
    bookshelf: 'furn_tier1_bookshelf.png',
    mirror: 'furn_tier1_window.png',
    phone: 'furn_tier1_lamp.png',
    bed: 'furn_tier1_bed.png',
    desk: 'furn_tier1_desk.png',
    drawer: 'furn_tier1_poster_wall.png',
  },
  2: {
    bookshelf: 'furn_tier2_cabinet.png',
    mirror: 'furn_tier2_window.png',
    phone: 'furn_tier2_coffee_table.png',
    bed: 'furn_tier2_sofa.png',
    desk: 'furn_tier2_desk.png',
    drawer: 'furn_tier2_plant.png',
  },
  3: {
    bookshelf: 'furn_tier3_display_vault.png',
    mirror: 'furn_tier3_panoramic_window.png',
    phone: 'furn_tier3_home_bar.png',
    bed: 'furn_tier3_leather_sofa.png',
    desk: 'furn_tier3_executive_desk.png',
    drawer: 'furn_tier3_chandelier.png',
  },
  4: {
    bookshelf: 'furn_tier4_museum_showcase.png',
    mirror: 'furn_tier4_estate_glass_wall.png',
    phone: 'furn_tier4_grand_piano.png',
    bed: 'furn_tier4_royal_sofa.png',
    desk: 'furn_tier4_family_office_desk.png',
    drawer: 'furn_tier4_fireplace.png',
  },
};

const ACTIVITY_ICON_MAP = {
  mandatory_school_class: 'act_study_textbook.png',
  mandatory_chores: 'act_fo_butler.png',
  mandatory_homework: 'act_study_exam.png',
  mandatory_work_shift: 'act_work_corporate.png',
  mandatory_health_care: 'act_health_checkup.png',
  vanilla_act_self_study: 'act_study_library.png',
  act_tutor_math: 'act_study_math_lab.png',
  act_tutor_lang: 'act_study_speech.png',
  act_tutor_elite: 'act_study_scholarship.png',
  act_study_research: 'act_study_math_lab.png',
  act_sport_jog: 'act_sport_running.png',
  act_sport_swim: 'act_sport_gym.png',
  act_sport_basketball: 'act_sport_basketball.png',
  act_sport_gym: 'act_sport_boxing.png',
  act_singing: 'act_art_vinyl.png',
  act_hobby_class: 'act_art_cooking.png',
  act_art_watercolor: 'act_art_painting.png',
  act_art_sketch: 'act_art_painting.png',
  act_art_oil: 'act_art_painting.png',
  act_art_exhibition: 'act_art_painting.png',
  act_music_piano: 'act_art_piano.png',
  act_music_violin: 'act_art_piano.png',
  act_music_guitar: 'act_art_vinyl.png',
  vanilla_act_rest: 'act_health_meditation.png',
  act_ent_mobile: 'act_sys_scratchcard.png',
  act_ent_pc: 'act_work_coding.png',
  act_ent_chess: 'act_sys_memory_gem.png',
  act_ent_boardgame: 'act_fo_salon.png',
  act_ent_escape: 'act_travel_map.png',
  vanilla_act_cafe: 'act_art_coffee.png',
  act_soc_call: 'act_fo_salon.png',
  act_soc_msg: 'act_fo_salon.png',
  act_soc_dinner: 'act_art_coffee.png',
  act_soc_movie: 'act_art_photography.png',
  act_soc_ktv: 'act_art_vinyl.png',
  act_travel_hike: 'act_travel_summit.png',
  act_travel_camp: 'act_travel_expedition.png',
  act_travel_domestic: 'act_travel_train.png',
  act_travel_overseas: 'act_travel_backpack.png',
  act_read_books: 'act_read_novel.png',
  act_write_diary: 'act_create_draft.png',
  act_write_indie: 'act_create_publish.png',
  act_volunteer: 'act_world_peace.png',
  act_charity_volunteer: 'act_world_peace.png',
  act_charity_scholarship: 'act_study_scholarship.png',
  act_charity_foundation: 'act_world_peace.png',
  vanilla_act_part_time: 'act_work_parttime.png',
  act_freelance: 'act_work_coding.png',
  vanilla_act_invest: 'act_biz_stocks.png',
  vanilla_act_business_expand: 'act_biz_venture.png',
  act_pet_care_light: 'act_health_meditation.png',
  act_pet_care_walk: 'act_sport_running.png',
  act_travel_camera: 'act_travel_camera.png',
};

const TREE_GROUP_ICON_MAP = {
  tutoring: 'act_study_textbook.png',
  sports: 'act_sport_running.png',
  culture: 'act_art_painting.png',
  entertainment: 'act_art_vinyl.png',
  social: 'act_art_coffee.png',
  travel: 'act_travel_backpack.png',
  writing: 'act_read_novel.png',
  leisure: 'act_travel_camera.png',
  career: 'act_work_corporate.png',
};

const WEALTH_SPRITE_MAP = {
  staff: {
    staff_cio: 'act_fo_manager.png',
    staff_butler: 'act_fo_butler.png',
    staff_doctor: 'act_fo_doctor.png',
    staff_pr: 'act_fo_salon.png',
  },
  luxury: {
    lux_supercar: 'lux_supercar_crimson.png',
    lux_classic_car: 'lux_vintage_coupe.png',
    lux_villa: 'lux_estate_penthouse_key.png',
    lux_chateau: 'lux_estate_vineyard.png',
    lux_diamond: 'lux_crown_diamond.png',
    lux_painting: 'lux_oil_painting.png',
    lux_jet: 'lux_private_jet.png',
  },
  celebrity: {
    celeb_tech: 'act_world_ai_core.png',
    celeb_artist: 'act_art_painting.png',
    celeb_economist: 'act_biz_stocks.png',
    celeb_director: 'act_art_photography.png',
  },
  world: {
    world_stop_war: 'act_world_peace.png',
    world_panacea: 'act_world_panacea.png',
    world_save_earth: 'act_world_fusion.png',
  },
};

const EVENT_VISUAL_MAP = {
  history_internet_wave: 'evt_life_startup_garage.png',
  history_subprime: 'evt_world_financial_crash.png',
  history_ai_bubble: 'evt_world_ai_singularity.png',
  history_orbit: 'evt_world_mars_launch.png',
  exam_school: 'evt_life_exam_cramming.png',
  exam_final: 'evt_life_exam_cramming.png',
  death_heart: 'evt_life_hospital_vigil.png',
  death_business: 'evt_life_overtime_night.png',
  death_illness: 'evt_life_hospital_vigil.png',
  random_first_friend: 'evt_life_first_day_school.png',
  random_library: 'bg_scene_quiet_library.png',
  random_gallery: 'bg_scene_art_gallery.png',
  random_promotion: 'evt_life_ipo_bell.png',
  random_market_tip: 'evt_life_family_office_deal.png',
  random_family: 'evt_life_celebrity_gala.png',
  random_mentor: 'bg_scene_cozy_cafe.png',
  random_accident: 'bg_scene_city_street_rain.png',
  random_retirement: 'evt_life_backpack_travel.png',
  random_legacy: 'evt_life_rebirth_memory_room.png',
};

function findManifestFile(list, filename) {
  if (!Array.isArray(list) || !filename) return null;
  const raw = String(filename).trim();
  const base = raw.split('/').pop();
  const suffix = `/${base}`;
  return list.find((p) => p === raw || p.endsWith(suffix)) || null;
}

function computeHousingTier(run) {
  const money = num(run?.money);
  const lux = (run?.wealth && Array.isArray(run.wealth.luxuryIds) ? run.wealth.luxuryIds : []);
  if (money >= 2000000 || lux.includes('lux_chateau')) return 4;
  if (money >= 200000 || lux.includes('lux_villa') || lux.includes('lux_jet')) return 3;
  if (money >= 15000 || (run && run.stage !== 'student')) return 2;
  return 1;
}

function resolveRoomBackground(tier, manifest) {
  const rooms = manifest?.rooms;
  if (!Array.isArray(rooms) || rooms.length === 0) return null;
  return rooms.find((p) => p.includes(`bg_room_tier${tier}_`)) || rooms[0] || null;
}

function resolveFurnitureSprite(kind, tier, manifest) {
  const key = `tier${tier}`;
  const list = manifest?.furniture?.[key];
  const file = ROOM_FURNITURE_MAP[tier]?.[kind];
  if (Array.isArray(list) && file) {
    const hit = findManifestFile(list, file);
    if (hit) return hit;
  }
  const tier1 = manifest?.furniture?.tier1;
  const fallbackFile = ROOM_FURNITURE_MAP[1]?.[kind];
  return findManifestFile(tier1, fallbackFile);
}

function resolvePortraitKey(npc) {
  if (!npc) return null;
  if (npc.modPresetPortrait) return npc.modPresetPortrait;
  if (NPC_PORTRAIT_ALIASES[npc.id]) return NPC_PORTRAIT_ALIASES[npc.id];
  return String(npc.id || '').replace(/^golden_npc_/, '');
}

function resolveNpcPortrait(npc, age, expr = 'normal', manifest, outfit = 'default') {
  if (npc && typeof npc.modPortrait === 'string' && npc.modPortrait) {
    return npc.modPortrait;
  }
  const portraits = manifest?.portraits;
  if (!portraits || !npc) return null;
  const key = resolvePortraitKey(npc);
  const files = portraits[key];
  if (!Array.isArray(files) || files.length === 0) return null;

  if (outfit === 'date_formal' || outfit === 'home_cozy') {
    const outfitFiles = files.filter((f) => f.includes(`_${outfit}_`));
    if (outfitFiles.length > 0) {
      if (expr === 'angry' || expr === 'surprised' || expr === 'tender') {
        const directExpr = files.find((f) => f.endsWith(`/${key}_${expr}.png`));
        if (directExpr) return directExpr;
      }
      if (expr === 'blush' || expr === 'happy' || expr === 'tender') {
        const happyHit = outfitFiles.find((f) => f.includes('_blush_happy.png'));
        if (happyHit) return happyHit;
      }
      return outfitFiles.find((f) => f.includes('_normal.png')) || outfitFiles[0];
    }
  }

  const directExpr = files.find((f) => f.endsWith(`/${key}_${expr}.png`));
  if (directExpr) return directExpr;

  const a = num(age, 18);
  const stagePrefs =
    a < 12
      ? ['_child_casual_', '_child_school_', '_teen_casual_', '_teen_school_']
      : a < 18
        ? ['_teen_casual_', '_teen_school_', '_young_adult_']
        : a < 31
          ? ['_young_adult_', '_date_formal_', '_home_cozy_']
          : a < 51
            ? ['_middle_age_', '_young_adult_']
            : ['_senior_', '_middle_age_'];

  for (const stageToken of stagePrefs) {
    const stageMatches = files.filter((f) => f.includes(stageToken));
    if (stageMatches.length > 0) {
      const exprHit =
        stageMatches.find((f) => f.includes(`_${expr}.png`)) ||
        stageMatches.find((f) => f.includes('_normal.png'));
      return exprHit || stageMatches[0];
    }
  }
  return files.find((f) => f.includes(`_${expr}.png`)) || files.find((f) => f.includes('_normal.png')) || files[0];
}

function resolveActivityIcon(act, manifest) {
  if (!act || !Array.isArray(manifest?.icons)) return null;
  const exact = ACTIVITY_ICON_MAP[act.id] || TREE_GROUP_ICON_MAP[act.treeGroup || 'career'];
  return findManifestFile(manifest.icons, exact);
}

function resolveWealthSprite(tab, item, manifest) {
  if (!item || !manifest) return null;
  if (typeof item.modSprite === 'string' && item.modSprite) return item.modSprite;
  if (typeof item.sprite === 'string' && item.sprite.startsWith('data:image/')) return item.sprite;
  const pool = tab === 'luxury' ? manifest.luxury : manifest.icons;
  if (!Array.isArray(pool) || pool.length === 0) return null;
  if (item.sprite) {
    const byField = findManifestFile(pool, item.sprite) || findManifestFile(manifest.luxury, item.sprite) || findManifestFile(manifest.icons, item.sprite);
    if (byField) return byField;
  }
  const mapped = WEALTH_SPRITE_MAP[tab]?.[item.id];
  if (mapped) {
    const exact = findManifestFile(pool, mapped);
    if (exact) return exact;
  }
  return findManifestFile(pool, `${item.id}.png`) || pool.find((p) => p.includes(item.id)) || null;
}

function resolveEventVisuals(ev, run, gameData) {
  const manifest = gameData?.assetsManifest;
  if (!ev || !manifest) return { cg: null, portrait: null, npcName: '' };
  const file = ev.cg || EVENT_VISUAL_MAP[ev.id];
  const directCg =
    typeof file === 'string' && (file.startsWith('data:image/') || file.startsWith('./assets/game/') || file.startsWith('assets/game/'))
      ? file
      : null;
  const cg =
    directCg ||
    findManifestFile(manifest.events_cg, file) ||
    findManifestFile(manifest.scenes, file) ||
    (ev.type === 'history'
      ? findManifestFile(manifest.events_cg, 'evt_world_worldline_rewrite.png')
      : ev.type === 'exam'
        ? findManifestFile(manifest.events_cg, 'evt_life_exam_cramming.png')
        : ev.type === 'death_crisis'
          ? findManifestFile(manifest.events_cg, 'evt_life_hospital_vigil.png')
          : null);

  let npc = null;
  if (ev.npcId) {
    npc = (gameData.npcs || []).find((n) => n.id === ev.npcId) || null;
  } else if (ev.id === 'random_gallery') {
    npc = (gameData.npcs || []).find((n) => n.id === 'golden_npc_vienna') || null;
  } else if (ev.id === 'random_library') {
    npc = (gameData.npcs || []).find((n) => n.id === 'golden_npc_linche') || null;
  } else if (ev.id === 'random_first_friend') {
    npc = (gameData.npcs || []).find((n) => n.id === 'npc_ahao') || null;
  }
  const portrait = npc ? resolveNpcPortrait(npc, run?.age, 'normal', manifest) : null;
  return { cg, portrait, npcName: npc ? npc.name : '' };
}

function resolveEndingCg(ending, run, gameData) {
  const manifest = gameData?.assetsManifest;
  if (!manifest) return null;
  const pickEnd = (name) =>
    findManifestFile(manifest.endings_cg, name) || findManifestFile(manifest.events_cg, name);

  if (ending?.endingId === 'ending_true_ark_navigator') {
    const completedGolden = (gameData.npcs || []).find(
      (n) => n.is_golden && run?.npcState?.[n.id]?.questCompleted
    );
    if (completedGolden) {
      const key = resolvePortraitKey(completedGolden);
      const hit = pickEnd(`cg_${key}_ending.png`);
      if (hit) return hit;
    }
    return pickEnd('cg_end_true_ark_navigator.png') || pickEnd('evt_life_golden_ending_starlight.png');
  }

  // Batch A：五大技能 Lv.100 專屬宗師結局 CG（直接讀取 data/skill_mastery.json 的 cg 欄位）
  const directCgName = ending?.cgFile || ending?.cg;
  if (directCgName) {
    const direct = pickEnd(directCgName);
    if (direct) return direct;
  }
  if (String(ending?.endingId || '').startsWith('ending_gm_')) {
    const gmMap = gameData?.skillMastery?.grandmasterEndings || {};
    const matched = Object.values(gmMap).find((g) => g && g.endingId === ending.endingId);
    const matchedCg = matched?.cgFile || matched?.cg;
    if (matchedCg) {
      const hit = pickEnd(matchedCg);
      if (hit) return hit;
    }
  }

  if (ending?.endingId === 'ending_worldly_trap') {
    return num(run?.money) >= 200000
      ? pickEnd('cg_end_worldly_emperor.png')
      : pickEnd('evt_life_celebrity_gala.png') || findManifestFile(manifest.scenes, 'bg_scene_boardroom_skyline.png');
  }

  const reason = `${ending?.deathReason || ''} ${ending?.endingDesc || ''} ${ending?.endingTitle || ''}`;
  if (reason.includes('資金') || reason.includes('破產') || reason.includes('對賭')) {
    return pickEnd('cg_end_bankrupt_rain.png');
  }
  if (reason.includes('心肌') || reason.includes('過勞') || reason.includes('隱疾') || reason.includes('病房') || reason.includes('健康')) {
    return pickEnd('cg_end_overwork_hospital.png');
  }

  const worldProjects = (run?.wealth && Array.isArray(run.wealth.worldProjectIds)) ? run.wealth.worldProjectIds : [];
  if (worldProjects.includes('world_save_earth')) return pickEnd('cg_end_earth_saved.png');
  if (worldProjects.includes('world_stop_war') || worldProjects.includes('world_panacea')) {
    return pickEnd('cg_end_philanthropist_dawn.png');
  }
  if (num(run?.money) >= 200000) return pickEnd('cg_end_worldly_emperor.png');
  if (num(run?.companionsTotal) >= 15) return pickEnd('cg_end_family_hearth.png');
  if (num(run?.skills?.art) >= 15) return pickEnd('cg_end_world_artist.png');
  if (num(run?.skills?.study) >= 15) return pickEnd('cg_end_scholar_legacy.png');
  if (num(run?.age) >= 60 && num(run?.attributes?.willpower) >= 55 && num(run?.money) < 5e7) return pickEnd('cg_end_hermit_mountain.png');
  if (num(run?.age) >= 60) return pickEnd('cg_end_quiet_sunset_bench.png');
  if (num(run?.turn) >= 12) return pickEnd('cg_end_lone_traveler.png');
  return pickEnd('cg_end_ark_awakening.png') || pickEnd('cg_end_time_loop_cards.png') || pickEnd('evt_life_rebirth_memory_room.png');
}

function getRoomSvg(kind, run) {
  const upgraded = run.stage !== 'student' || num(run.money) >= 3000;
  if (kind === 'bookshelf') {
    return `<svg viewBox="0 0 64 56" shape-rendering="crispEdges">
      <rect x="4" y="4" width="56" height="48" fill="#5e3a22" stroke="#231724" stroke-width="3"/>
      <rect x="8" y="8" width="48" height="12" fill="#3f2516"/>
      <rect x="8" y="23" width="48" height="12" fill="#3f2516"/>
      <rect x="8" y="38" width="48" height="10" fill="#3f2516"/>
      <rect x="10" y="9" width="6" height="11" fill="#e05a5a"/>
      <rect x="17" y="10" width="5" height="10" fill="#4a90e2"/>
      <rect x="23" y="8" width="7" height="12" fill="#ffd166"/>
      <rect x="33" y="10" width="6" height="10" fill="#3fbf6f"/>
      <rect x="42" y="9" width="8" height="11" fill="#9b6ee3"/>
      <rect x="11" y="24" width="7" height="11" fill="#f08a24"/>
      <rect x="20" y="25" width="6" height="10" fill="#4a90e2"/>
      <rect x="29" y="24" width="5" height="11" fill="#e05a5a"/>
      <rect x="38" y="25" width="12" height="10" fill="#ffd166"/>
      <rect x="12" y="39" width="14" height="9" fill="#d9cbb4"/>
      <rect x="32" y="39" width="18" height="9" fill="#7ed6df"/>
    </svg>`;
  }
  if (kind === 'mirror') {
    return `<svg viewBox="0 0 48 64" shape-rendering="crispEdges">
      <rect x="10" y="4" width="28" height="44" fill="#c9933b" stroke="#231724" stroke-width="3"/>
      <rect x="14" y="8" width="20" height="36" fill="#bce6ff"/>
      <polygon points="16,12 24,12 16,28" fill="#ffffff" opacity="0.65"/>
      <polygon points="22,38 32,20 32,28 26,38" fill="#ffffff" opacity="0.45"/>
      <rect x="18" y="48" width="12" height="6" fill="#7c4f2b" stroke="#231724" stroke-width="2"/>
      <rect x="12" y="54" width="24" height="6" fill="#5e3a22" stroke="#231724" stroke-width="2"/>
    </svg>`;
  }
  if (kind === 'phone') {
    if (upgraded) {
      return `<svg viewBox="0 0 48 56" shape-rendering="crispEdges">
        <rect x="12" y="4" width="24" height="44" rx="2" fill="#2c2b3c" stroke="#231724" stroke-width="3"/>
        <rect x="15" y="9" width="18" height="31" fill="#7ed6df"/>
        <rect x="17" y="12" width="6" height="6" fill="#ffd166"/>
        <rect x="25" y="12" width="6" height="6" fill="#ff8a80"/>
        <rect x="17" y="21" width="14" height="4" fill="#ffffff"/>
        <rect x="17" y="28" width="10" height="4" fill="#ffffff" opacity="0.8"/>
        <rect x="21" y="42" width="6" height="3" fill="#b8b5c8"/>
      </svg>`;
    }
    return `<svg viewBox="0 0 56 48" shape-rendering="crispEdges">
      <rect x="10" y="12" width="36" height="30" fill="#4a90e2" stroke="#231724" stroke-width="3"/>
      <rect x="14" y="16" width="28" height="22" fill="#f6ebcf"/>
      <rect x="18" y="20" width="8" height="8" fill="#e05a5a"/>
      <rect x="28" y="20" width="10" height="3" fill="#231724"/>
      <rect x="28" y="26" width="10" height="3" fill="#5b485b"/>
      <rect x="8" y="15" width="4" height="5" fill="#ffd166" stroke="#231724" stroke-width="2"/>
      <rect x="8" y="23" width="4" height="5" fill="#3fbf6f" stroke="#231724" stroke-width="2"/>
      <rect x="8" y="31" width="4" height="5" fill="#e05a5a" stroke="#231724" stroke-width="2"/>
    </svg>`;
  }
  if (kind === 'bed') {
    return `<svg viewBox="0 0 96 52" shape-rendering="crispEdges">
      <rect x="6" y="14" width="8" height="34" fill="#7c4f2b" stroke="#231724" stroke-width="3"/>
      <rect x="82" y="22" width="8" height="26" fill="#7c4f2b" stroke="#231724" stroke-width="3"/>
      <rect x="14" y="24" width="68" height="18" fill="#5e3a22" stroke="#231724" stroke-width="3"/>
      <rect x="14" y="19" width="68" height="10" fill="#fffaf0" stroke="#231724" stroke-width="2"/>
      <rect x="16" y="14" width="18" height="8" fill="#ffe9a8" stroke="#231724" stroke-width="2"/>
      <rect x="34" y="19" width="48" height="14" fill="#3b9a9c" stroke="#231724" stroke-width="2"/>
      <rect x="38" y="22" width="40" height="4" fill="#5ec2c4"/>
    </svg>`;
  }
  if (kind === 'drawer') {
    return `<svg viewBox="0 0 60 54" shape-rendering="crispEdges">
      <rect x="6" y="8" width="48" height="42" fill="#8b5a34" stroke="#231724" stroke-width="3"/>
      <rect x="10" y="12" width="40" height="10" fill="#a87043" stroke="#231724" stroke-width="2"/>
      <rect x="25" y="15" width="10" height="4" fill="#ffd166"/>
      <rect x="10" y="25" width="40" height="10" fill="#a87043" stroke="#231724" stroke-width="2"/>
      <rect x="25" y="28" width="10" height="4" fill="#ffd166"/>
      <rect x="10" y="38" width="40" height="9" fill="#a87043" stroke="#231724" stroke-width="2"/>
      <rect x="25" y="41" width="10" height="3" fill="#ffd166"/>
      <rect x="16" y="2" width="18" height="6" fill="#fff6d9" stroke="#231724" stroke-width="2"/>
    </svg>`;
  }
  // desk
  if (upgraded) {
    return `<svg viewBox="0 0 112 64" shape-rendering="crispEdges">
      <rect x="8" y="32" width="96" height="8" fill="#5e3a22" stroke="#231724" stroke-width="3"/>
      <rect x="14" y="40" width="10" height="20" fill="#3f2516" stroke="#231724" stroke-width="2"/>
      <rect x="88" y="40" width="10" height="20" fill="#3f2516" stroke="#231724" stroke-width="2"/>
      <rect x="36" y="8" width="38" height="22" fill="#2c2b3c" stroke="#231724" stroke-width="3"/>
      <rect x="40" y="12" width="30" height="14" fill="#5bc0eb"/>
      <rect x="43" y="15" width="14" height="3" fill="#fff"/>
      <rect x="43" y="20" width="22" height="3" fill="#ffd166"/>
      <rect x="51" y="30" width="8" height="3" fill="#5d5d66"/>
      <rect x="82" y="20" width="14" height="12" fill="#ffd166" stroke="#231724" stroke-width="2"/>
    </svg>`;
  }
  return `<svg viewBox="0 0 112 64" shape-rendering="crispEdges">
    <rect x="8" y="30" width="96" height="8" fill="#a87043" stroke="#231724" stroke-width="3"/>
    <rect x="14" y="38" width="10" height="22" fill="#7c4f2b" stroke="#231724" stroke-width="2"/>
    <rect x="88" y="38" width="10" height="22" fill="#7c4f2b" stroke="#231724" stroke-width="2"/>
    <rect x="24" y="18" width="24" height="12" fill="#f6ebcf" stroke="#231724" stroke-width="2"/>
    <rect x="28" y="21" width="16" height="2" fill="#4a90e2"/>
    <rect x="28" y="25" width="12" height="2" fill="#5b485b"/>
    <rect x="74" y="10" width="6" height="20" fill="#ffd166" stroke="#231724" stroke-width="2"/>
    <polygon points="68,10 86,10 82,4 72,4" fill="#e05a5a" stroke="#231724" stroke-width="2"/>
  </svg>`;
}

export function initRoomUI({ getState, gameData, actions }) {
  const ui = {
    brush: null, // { kind: 'activity'|'npc', id, name, shape, color, rotatable, rotation, cost, effects, desc }
    hoverCell: null, // { r, c }
    paletteTab: 'available',
    paletteCat: 'all',
    paletteRotations: new Map(), // U4：左欄各張方塊卡片的原地旋轉角度（key: `${kind}:${id}` → 0..3）
    manualRotatedKeys: new Set(), // 玩家手動按 R 或 ↻ 的方塊鍵值，放入時尊重其朝向不做自動重轉
    bookshelfTab: 'skills',
    wealthTab: 'staff',
    luxuryCategory: '全部',
    observerTab: 'starchart',
    phoneCohort: 'all_met',
    familyTab: 'marriage',
    ventureTab: 'market',
    pendingOriginEnding: null,
    weddingTargetNpcId: null,
    confirmDivorce: false,
    selectedDrawerCardId: 1,
    logExpanded: false,
    lastAnnouncedSmsKey: null,
    turnSession: null, // active turn/event/scratchcard flow state
    lesionCellKey: null, // 需求五：目前開啟治療面板的病變灰格
    selectedPlacedInstance: null, // 補強 A：觸控裝置選中的已放置方塊
    npcSortMode: 'focus', // 補強 B：星標與好感優先 / 好感 / 其他
    npcPortFilter: 'all', // 補強 B：插頭顏色篩選
    npcEventFilter: false, // 補強 B：僅顯示當前可觸發事件
    npcRenderLimit: 24, // 補強 B：聯絡簿分批渲染上限
    openCompanionPickerActId: null, // 輕鬆行程表模式：目前展開邀親友選單的活動 instanceId
  };

  function isListScheduleMode() {
    return typeof actions.getScheduleMode === 'function' && actions.getScheduleMode() === 'list';
  }

  function getLiveNpcBlockDef(npc) {
    if (!npc) return null;
    if (typeof actions.getDynamicNpcBlockDef === 'function') {
      const dyn = actions.getDynamicNpcBlockDef(npc.id);
      if (dyn) return dyn;
    }
    return getNpcBlockDef(npc);
  }

  function calcMaxHealth(run) {
    if (typeof actions.getStatCaps === 'function') {
      const caps = actions.getStatCaps();
      if (caps && Number.isFinite(Number(caps.health))) return Number(caps.health);
    }
    const doctorBonus = run && run.wealth && Array.isArray(run.wealth.staffIds) && run.wealth.staffIds.includes('staff_doctor') ? 30 : 0;
    const ironBonus = run && Array.isArray(run.traits) && run.traits.includes('trait_iron_body') ? 15 : 0;
    const choBonus = run && run.wealth && run.wealth.partnerSeats && run.wealth.partnerSeats.cho ? 10 : 0;
    return 100 + ironBonus + doctorBonus + choBonus;
  }

  const state = () => getState();

  function toast(msg, tone = 'info') {
    const stack = document.getElementById('toast-stack');
    if (!stack) return;
    // 同屏最多顯示 1 條通知：新通知直接取代舊通知，避免角落疊成兩張
    stack.replaceChildren();
    const el = document.createElement('div');
    el.className = 'toast';
    el.dataset.tone = tone;
    el.textContent = msg;
    stack.appendChild(el);
    setTimeout(() => el.remove(), 3200);
  }

  let experienceUI = null;
  let bpPointerDnd = null;

  function openModal(name) {
    const el = document.getElementById(`modal-${name}`);
    if (!el) return;
    el.hidden = false;
    if (
      name === 'backpack' ||
      name === 'phone' ||
      name === 'bookshelf' ||
      name === 'drawer' ||
      name === 'mirror' ||
      name === 'parents' ||
      name === 'family' ||
      name === 'pets' ||
      name === 'wealth' ||
      name === 'observer' ||
      name === 'decor' ||
      name === 'expedition'
    ) {
      playSfx('page_flip');
    }
    if (name === 'backpack') {
      // 開啟背包時先清掉殘留 toast，避免與頂部精簡教學橫條重疊
      document.getElementById('toast-stack')?.replaceChildren();
      setBgmMood('daily');
      renderBackpackModal();
      if (onboardingUI && typeof onboardingUI.notifyTutorialAction === 'function') {
        onboardingUI.notifyTutorialAction('open_backpack');
      }
      if (onboardingUI && typeof onboardingUI.renderTutorialFloat === 'function') {
        onboardingUI.renderTutorialFloat();
      }
      if (num(state().run?.age, 6) >= 13 && onboardingUI && typeof onboardingUI.showContextTip === 'function') {
        onboardingUI.showContextTip('ports_unlock_13');
      }
    }
    if (name === 'phone') {
      setBgmMood('romance');
      ui.npcRenderLimit = 24;
      renderPhoneModal();
    }
    if (name === 'bookshelf') renderBookshelfModal();
    if (name === 'lesion') renderLesionModal();
    if (name === 'drawer') renderDrawerModal();
    if (name === 'mirror') renderMirrorModal();
    if (name === 'wealth') {
      setBgmMood('era');
      renderWealthModal();
    }
    if (name === 'observer') {
      setBgmMood('crisis');
      renderObserverModal();
    }
    if (name === 'parents') {
      setBgmMood('romance');
      renderParentsModal();
    }
    if (name === 'pets') {
      setBgmMood('daily');
      renderPetsModal();
    }
    if (name === 'family') {
      setBgmMood('romance');
      ui.confirmDivorce = false;
      renderFamilyModal();
    }
    if (name === 'wedding') {
      setBgmMood('romance');
      renderWeddingModal();
    }
    if (name === 'saveload') {
      renderSaveLoadModal();
    }
    if (name === 'activeskills') {
      renderActiveSkillsModal();
    }
    if (name === 'venture') {
      setBgmMood('era');
      renderVentureModal({ actions, state, ui, toast, refreshMainView, closeModal, openModal });
    }
    if (name === 'onboarding' && onboardingUI) {
      onboardingUI.renderOnboardingModal();
    }
    if (name === 'room-decor' && roomLifeUI) {
      roomLifeUI.renderRoomDecorModal();
    }
    if (name === 'shortcuts' && bpPresetsUI) {
      bpPresetsUI.renderShortcutsModal();
    }
    if (name === 'expedition' && expeditionUI) {
      setBgmMood('era');
      expeditionUI.renderExpeditionModal();
    }
    if (name === 'mods' && modsUI) {
      modsUI.renderModsModal();
    }
    if (name === 'origin') {
      renderOriginModal({
        actions,
        state,
        pendingEnding: ui.pendingOriginEnding,
        toast,
        closeModal,
        refreshMainView,
        setBgmMood,
      });
    }
  }

  function closeModal(name, force = false) {
    const el = document.getElementById(`modal-${name}`);
    if (!el) return;
    if (!force && el.classList.contains('modal--mandatory')) return;
    el.hidden = true;
    if (name === 'backpack') {
      // 離開時間背包時一併收起方塊屬性浮卡，避免殘留於畫面角落；同時同步教學浮卡定位
      const hoverCard = document.getElementById('palette-hover-card');
      if (hoverCard) hoverCard.hidden = true;
      if (onboardingUI && typeof onboardingUI.renderTutorialFloat === 'function') {
        onboardingUI.renderTutorialFloat();
      }
    }
    if (['phone', 'wealth', 'observer', 'parents', 'pets', 'dialogue', 'event'].includes(name)) {
      setBgmMood('daily');
    }
    if (['family', 'wedding'].includes(name)) {
      setBgmMood('daily');
    }
  }

  function setBar(id, val, max = 100, opts = {}) {
    const bar = document.getElementById(id);
    if (!bar) return;
    const v = Math.max(0, Math.round(num(val)));
    const cap = Math.max(100, Math.round(num(max) || 100));
    const pct = Math.max(0, Math.min(100, Math.round((v / cap) * 100)));
    bar.setAttribute('aria-valuenow', String(v));
    bar.setAttribute('aria-valuemax', String(cap));
    const track = bar.querySelector('.stat-bar__track');
    const fill = bar.querySelector('.stat-bar__fill');
    const txt = bar.querySelector('.stat-bar__value');
    if (fill) fill.style.width = `${pct}%`;
    if (track) {
      let over = track.querySelector('.stat-bar__overcap');
      if (cap > 100 && v > 100) {
        if (!over) {
          over = document.createElement('span');
          over.className = 'stat-bar__overcap';
          track.appendChild(over);
        }
        const basePct = Math.round((100 / cap) * 100);
        const overPct = Math.max(2, Math.min(100 - basePct, Math.round(((v - 100) / cap) * 100)));
        over.style.left = `${basePct}%`;
        over.style.width = `${overPct}%`;
        over.hidden = false;
      } else if (over) {
        over.hidden = true;
        over.style.width = '0%';
      }
    }
    if (txt) txt.textContent = `${v}/${cap}`;
    bar.classList.toggle('is-overcap', cap > 100 && v > 100);
    bar.classList.toggle('is-cap-expanded', cap > 100);
    bar.classList.toggle('is-low', Boolean(opts.isLow));
    bar.classList.toggle('is-critical', Boolean(opts.isCritical));
    if (opts.tooltip) bar.title = opts.tooltip;
  }

  function formatPrefBadgeInfo(run, block, act) {
    const fx = getBlockPreferenceEffect(run, block || { activityId: act?.id }, act, gameData);
    if (fx.relation === 'love') {
      const tip = `本世熱愛：心態 +${fx.moodDelta}、技能成長 +${Math.round((fx.skillXpMult - 1) * 100)}%`;
      return {
        relation: 'love',
        pillHtml: `<span class="pref-badge pref-badge--love" title="${esc(tip)}">💛熱愛</span>`,
        gridTagHtml: `<span class="block-piece__pref block-piece__pref--love" title="${esc(tip)}">💛</span>`,
        tooltip: `｜💛 ${tip}`,
      };
    }
    if (fx.relation === 'dislike') {
      const tip = `本世排斥：心態 ${fx.moodDelta}、正心態回復減半`;
      return {
        relation: 'dislike',
        pillHtml: `<span class="pref-badge pref-badge--dislike" title="${esc(tip)}">🌧️排斥</span>`,
        gridTagHtml: `<span class="block-piece__pref block-piece__pref--dislike" title="${esc(tip)}">🌧️</span>`,
        tooltip: `｜🌧️ ${tip}`,
      };
    }
    return { relation: 'neutral', pillHtml: '', gridTagHtml: '', tooltip: '' };
  }

  function renderTopBar() {
    const { meta, run } = state();
    const st = STAGE_META[run.stage] || STAGE_META.student;
    const elAge = document.getElementById('tb-age');
    const elStage = document.getElementById('tb-stage-badge');
    const elTurn = document.getElementById('tb-turn');
    const elUnit = document.getElementById('tb-time-unit');
    const elRun = document.getElementById('tb-runcount');
    const elPref = document.getElementById('hud-pref-badge');
    const elMoney = document.getElementById('tb-money');
    const elWorldly = document.getElementById('tb-worldly');

    if (elAge) elAge.textContent = `年齡 ${run.age}`;
    if (elStage) elStage.textContent = st.label;
    if (elTurn) elTurn.textContent = `第 ${run.turn} 回合`;
    if (elUnit) elUnit.textContent = st.unit;
    if (elRun) elRun.textContent = `第 ${meta.runCount} 周目`;
    if (elPref) {
      const prefs = run.preferences || {};
      const parts = [];
      const tipParts = [];
      if (prefs.love && PREFERENCE_AXIS_LABELS[prefs.love]) {
        const short = PREFERENCE_AXIS_LABELS[prefs.love].replace(/^\S+\s*/, '');
        parts.push(`💛${short}`);
        tipParts.push(`熱愛「${short}」：心態 +2、技能成長 +10%`);
      }
      if (prefs.dislike && PREFERENCE_AXIS_LABELS[prefs.dislike]) {
        const short = PREFERENCE_AXIS_LABELS[prefs.dislike].replace(/^\S+\s*/, '');
        parts.push(`🌧️${short}`);
        tipParts.push(`排斥「${short}」：心態 -6、正心態回復減半${run.narrativeMode ? '（漫遊模式已豁免）' : ''}`);
      }
      if (parts.length > 0) {
        elPref.hidden = false;
        elPref.textContent = parts.join(' · ');
        elPref.title = `本世偏好（點擊調整）\n${tipParts.join('\n')}`;
      } else {
        elPref.hidden = true;
        elPref.textContent = '';
      }
    }
    if (elMoney) {
      const tierInfo = getWealthTierInfo(run, gameData);
      const badge = tierInfo?.current?.badge || '';
      const tierTitle = tierInfo?.current?.title || '';
      elMoney.textContent = `${badge} ${formatMoneyShort(run.money)}${tierTitle ? ` · ${tierTitle}` : ''}`;
      elMoney.title = `可用現金 $${num(run.money).toLocaleString('en-US')}（淨資產 ${formatMoneyShort(tierInfo.netWorth)}）`;
    }
    if (elWorldly) elWorldly.textContent = `世俗分: ${num(run.worldlyScore).toLocaleString('en-US')}`;

    const vitals = typeof actions.getVitalsSummary === 'function' ? actions.getVitalsSummary() : null;
    const caps = vitals?.caps || { health: calcMaxHealth(run), energy: 100, mood: 100 };
    const pen = vitals?.penalties || {};
    const luxV = vitals?.luxBonuses || { passiveRegen: {} };
    const healthTip = [
      `健康 ${Math.round(num(run.health))} / 上限 ${caps.health}`,
      luxV.passiveRegen?.health ? `奢華養生回復 +${luxV.passiveRegen.health}/回` : '',
      pen.healthWarn ? '⚠️ 健康 < 35：死劫難度 +2、提前老化鎖格 +3' : '',
      num(run.health) < 15 ? '🚨 危險：跌破 15 將觸發強制住院休養！' : '',
    ]
      .filter(Boolean)
      .join('｜');
    const energyTip = [
      `精力 ${Math.round(num(run.energy))} / 上限 ${caps.energy}`,
      luxV.passiveRegen?.energy ? `奢華養生回復 +${luxV.passiveRegen.energy}/回` : '',
      pen.energyLow ? '⚠️ 精力 < 25：技能經驗 -30%、事件檢定 -2' : '',
    ]
      .filter(Boolean)
      .join('｜');
    const moodTip = [
      `心態 ${Math.round(num(run.mood))} / 上限 ${caps.mood}`,
      luxV.passiveRegen?.mood ? `奢華養生回復 +${luxV.passiveRegen.mood}/回` : '',
      pen.moodLow ? '⚠️ 心態 < 25：NPC 好感 -40%、職場與企業現金流 -25%' : '',
    ]
      .filter(Boolean)
      .join('｜');
    setBar('bar-health', run.health, caps.health, {
      isLow: Boolean(pen.healthWarn),
      isCritical: num(run.health) < 20,
      tooltip: healthTip,
    });
    setBar('bar-energy', run.energy, caps.energy, {
      isLow: Boolean(pen.energyLow),
      isCritical: num(run.energy) < 12,
      tooltip: energyTip,
    });
    setBar('bar-mood', run.mood, caps.mood, {
      isLow: Boolean(pen.moodLow),
      isCritical: num(run.mood) < 12,
      tooltip: moodTip,
    });

    const btnParents = document.getElementById('btn-open-parents');
    if (btnParents && typeof actions.getParentsSummary === 'function') {
      const ps = actions.getParentsSummary();
      btnParents.classList.remove('is-harmony', 'is-warn', 'is-danger');
      if (ps.needAccompanyWarning) {
        btnParents.classList.add('is-warn');
        btnParents.textContent = `⚠️ 雙親渴望陪伴 (${ps.state.neglectTurns}/${ps.neglectLimits.fatal})`;
      } else if (ps.buffActive) {
        btnParents.classList.add('is-harmony');
        btnParents.textContent = '✨ 家庭和諧 Buff';
      } else if (ps.statusTone === 'danger') {
        btnParents.classList.add('is-danger');
        btnParents.textContent = `🕯️ ${ps.statusLabel.split(' · ')[0]}`;
      } else if (ps.statusTone === 'warn') {
        btnParents.classList.add('is-warn');
        btnParents.textContent = `💔 雙親裂痕 (${ps.state.accompanyTurns}/${ps.thresholds.stage3})`;
      } else {
        btnParents.textContent = `👨‍👩‍👧 雙親羈絆 (${ps.state.accompanyTurns})`;
      }
      btnParents.title = `${ps.statusLabel}：${ps.nextGoalText}`;
    }

    const btnPets = document.getElementById('btn-open-pets');
    if (btnPets && typeof actions.getPetSummary === 'function') {
      const petSum = actions.getPetSummary();
      btnPets.classList.remove('is-warn', 'is-active-pets', 'is-locked');
      if (!petSum.unlocked) {
        btnPets.classList.add('is-locked');
        btnPets.textContent = `🔒 毛孩 (${petSum.minAge}歲)`;
        btnPets.title = `年滿 ${petSum.minAge} 歲後可領養貓狗毛孩，陪伴牠們在房間走動互動！`;
      } else if (petSum.needsAttentionCount > 0) {
        btnPets.classList.add('is-warn');
        btnPets.textContent = `⚠️ 毛孩餓了 (${petSum.livingPets.length})`;
        btnPets.title = `有 ${petSum.needsAttentionCount} 隻毛孩渴望陪伴，請儘快在時間背包排入陪伴方塊！`;
      } else if (petSum.livingPets.length > 0 && petSum.careShortfall > 0) {
        btnPets.classList.add('is-warn');
        btnPets.textContent = `🐾 毛孩 (${petSum.livingPets.length}·缺${petSum.careShortfall}點)`;
        btnPets.title = `本回合毛孩需 ${petSum.totalRequiredCare} 點陪伴值（目前已排 ${petSum.plannedCare} 點）`;
      } else if (petSum.livingPets.length > 0) {
        btnPets.classList.add('is-active-pets');
        btnPets.textContent = `🐾 毛孩 (${petSum.livingPets.length}/${petSum.maxActivePets})`;
        btnPets.title = `目前 Buff：${petSum.totalBuffSummary}`;
      } else {
        btnPets.textContent = '🐾 毛孩之家';
        btnPets.title = '已達 18 歲！可領養可愛貓咪與狗狗（最多 6 隻）';
      }
    }

    const btnExp = document.getElementById('btn-open-expedition');
    if (btnExp && typeof actions.getExpeditionSummary === 'function') {
      const es = actions.getExpeditionSummary();
      btnExp.classList.remove('is-warn', 'is-danger');
      if (es.state.pendingDiscovery) {
        btnExp.classList.add('is-warn');
        btnExp.textContent = '✨ 遺物出土！';
        btnExp.title = '傳世遺物已出土，請決定送上拍賣會或留用裝備異能！';
      } else if (es.state.pendingPeril) {
        btnExp.classList.add('is-danger');
        btnExp.textContent = '⚠️ 遠征險情！';
        btnExp.title = `進行中遠征遭遇險情：${es.state.pendingPeril.title}`;
      } else if (es.state.active) {
        btnExp.textContent = `🧭 遠征 (${es.state.active.progress}/${es.state.active.totalTurns})`;
        btnExp.title = `正在探索「${es.state.active.routeName}」，鎖定時間背包 ${es.state.active.lockCells} 格`;
      } else if (es.state.equippedRelics.length > 0) {
        btnExp.textContent = `🧭 探險 · ${es.state.equippedRelics.length}遺物`;
        btnExp.title = `已裝備 ${es.state.equippedRelics.length}/3 件傳世遺物`;
      } else if (es.unlockStatus && !es.unlockStatus.unlocked) {
        btnExp.textContent = '🔒 秘境遠征 (30歲)';
        btnExp.title = '30 歲解鎖，或現金身家達 $500 萬提前啟程';
      } else {
        btnExp.textContent = '🧭 探險與遺物';
        btnExp.title = '高風險長週期探險與考古路線・6 大傳世遺物秘藏';
      }
    }
  }

  function renderParentsModal() {
    const body = document.getElementById('parents-modal-body');
    const btnGoBp = document.getElementById('btn-parents-go-backpack');
    if (!body || typeof actions.getParentsSummary !== 'function') return;
    const { run } = state();
    const ps = actions.getParentsSummary();
    const p = ps.state;
    const th = ps.thresholds;
    const lim = ps.neglectLimits;
    const anyAlive = Boolean(p.fatherAlive || p.motherAlive);
    if (btnGoBp) {
      btnGoBp.hidden = !anyAlive;
    }

    const fatherText = p.fatherAlive
      ? '健在'
      : p.peacefulDad
        ? `於你 ${p.fatherDeathAge || 64} 歲時安詳辭世（壽終正寢）`
        : p.diedByNeglect
          ? `於你 ${p.fatherDeathAge || Math.floor(num(run.age))} 歲時因疏離離世`
          : `於你 ${p.fatherDeathAge || 34} 歲時心梗驟逝（無力回天）`;
    const motherText = p.motherAlive
      ? '健在'
      : p.peacefulMom
        ? `於你 ${p.motherDeathAge || 67} 歲時安詳辭世（壽終正寢）`
        : p.diedByNeglect
          ? `於你 ${p.motherDeathAge || Math.floor(num(run.age))} 歲時因疏離離世`
          : `於你 ${p.motherDeathAge || 37} 歲時積鬱病逝（無力回天）`;

    const stages = [
      {
        done: p.omenSeen >= 1,
        title: '18 歲前 · 察覺家庭暗湧',
        desc: `9 / 13 / 16 歲觸發離婚預兆事件（已目睹 ${p.omenSeen}/3 幕）`,
      },
      {
        done: p.repairStage >= 1,
        title: `30 歲前 · 階段一：揭開核心真相（需陪伴 ${th.reveal} 點）`,
        desc: p.repairStage >= 1 ? '已發現鐵盒裡的欠條與工資單，解開二十年誤會！' : `目前累計陪伴 ${p.accompanyTurns}/${th.reveal} 點`,
      },
      {
        done: p.repairStage >= 2,
        title: `30 歲前 · 階段二：老街破冰重逢（需陪伴 ${th.stage2} 點）`,
        desc: p.repairStage >= 2 ? '父母已在老街糖水舖重拾牽絆！' : `目前累計陪伴 ${p.accompanyTurns}/${th.stage2} 點`,
      },
      {
        done: p.reconciled,
        title: `30 歲前 · 階段三：撕碎離婚協議書（需陪伴 ${th.stage3} 點）`,
        desc: p.reconciled ? '成功達成【家庭和諧】，解鎖強力 Buff！' : `目前累計陪伴 ${p.accompanyTurns}/${th.stage3} 點`,
      },
    ];

    let maintenanceHtml = '';
    if (p.reconciled && !p.diedByNeglect && anyAlive && num(run.age) < 64) {
      const neglectPct = Math.min(100, Math.round((p.neglectTurns / Math.max(1, lim.fatal)) * 100));
      maintenanceHtml = `
        <div class="parents-neglect-box${ps.needAccompanyWarning ? ' is-warn' : ''}">
          <div class="parents-neglect-box__head">
            <strong>🏡 持續陪伴維繫（修復後不可疏離）</strong>
            <span>連續未陪伴：<strong>${p.neglectTurns} / ${lim.fatal}</strong> 回合（和解後累計陪伴 ${p.accompanyAfterReconcile} 點）</span>
          </div>
          <div class="wealth-tier-bar">
            <div class="wealth-tier-bar__fill" style="width:${neglectPct}%;background:${ps.needAccompanyWarning ? '#d9483b' : '#2e9e63'};"></div>
          </div>
          <div class="parents-neglect-box__hint">
            修復婚姻後，請定期在時間背包放入「陪伴父母 · 家常晚飯」或「陪父母慢活出遊與體檢」。只要持續陪伴，父母可健康活到你 64～67 歲並解鎖《萬家燈火：家庭和諧》結局；若長期遺忘，雙親仍會孤單離世且 Buff 永久失效！
          </div>
        </div>
      `;
    }

    const curAge = num(run.age, 6);
    const parentStageScene = curAge >= 50
      ? { cg: './assets/game/cg/events/evt_parents_autumn.jpg', caption: '🍂 歲月靜好 · 牽手走過半世紀後的秋日散步' }
      : curAge >= 22
        ? { cg: './assets/game/cg/events/evt_parents_proud.jpg', caption: '💐 欣慰目光 · 父母永遠是替你鼓掌的後盾' }
        : { cg: './assets/game/cg/events/evt_parents_dinner.jpg', caption: '🍲 燈火晚餐 · 餐桌上永遠為你留一碗熱湯' };
    actions.unlockCg?.(parentStageScene.cg);

    body.innerHTML = `
      <div class="parents-cg-banner">
        <img class="parents-cg-banner__img" src="${esc(parentStageScene.cg)}" alt="雙親時光插畫" loading="lazy" />
        <div class="parents-cg-banner__cap">${esc(parentStageScene.caption)}</div>
      </div>

      <div class="parents-hero tone-${esc(ps.statusTone)}">
        <div class="parents-hero__head">
          <div>
            <div class="parents-hero__status">${esc(ps.statusLabel)}</div>
            <div class="parents-hero__goal">${esc(ps.nextGoalText)}</div>
          </div>
          <div class="parents-hero__harmony">
            <span>家庭和諧度</span>
            <strong>${p.harmony} / 100</strong>
          </div>
        </div>
        <div class="wealth-tier-bar">
          <div class="wealth-tier-bar__fill" style="width:${Math.min(100, Math.max(0, p.harmony))}%;background:${ps.buffActive ? '#f5b700' : ps.statusTone === 'danger' ? '#c93c37' : '#4a90e2'};"></div>
        </div>
      </div>

      <div class="parents-status-grid">
        <div class="parents-member-card${p.fatherAlive ? '' : ' is-gone'}">
          <div class="parents-member-card__role">👨 父親</div>
          <div class="parents-member-card__state">${esc(fatherText)}</div>
        </div>
        <div class="parents-member-card${p.motherAlive ? '' : ' is-gone'}">
          <div class="parents-member-card__role">👩 母親</div>
          <div class="parents-member-card__state">${esc(motherText)}</div>
        </div>
      </div>

      <div class="parents-buff-card${ps.buffActive ? ' is-active' : ''}">
        <div class="parents-buff-card__head">
          <strong>✨ ${esc(ps.buff.name)}</strong>
          <span class="lux-tier-pill">${ps.buffActive ? 'Buff 生效中' : p.diedByNeglect ? '已永久失效' : '尚未解鎖'}</span>
        </div>
        <div class="parents-buff-card__desc">${esc(ps.buff.shortDesc)}</div>
      </div>

      ${maintenanceHtml}

      <h3 class="panel-subtitle">父母線劇情進度（30 歲前關鍵修復窗口）</h3>
      <div class="parents-stage-list">
        ${stages
          .map(
            (s) => `
            <div class="parents-stage-item${s.done ? ' is-done' : ''}">
              <span class="parents-stage-item__icon">${s.done ? '✅' : '⏳'}</span>
              <div>
                <div class="parents-stage-item__title">${esc(s.title)}</div>
                <div class="parents-stage-item__desc">${esc(s.desc)}</div>
              </div>
            </div>`
          )
          .join('')}
      </div>
    `;
  }

  const DIEGETIC_ROOMS = {
    1: {
      bg: './assets/game/backgrounds/rooms/bg_room_tier1_empty.jpg',
      sprites: {
        bed: './assets/game/furniture/diegetic_tier1_bed.png',
        desk: './assets/game/furniture/diegetic_tier1_desk.png',
        bookshelf: './assets/game/furniture/diegetic_tier1_bookshelf.png',
        mirror: './assets/game/furniture/diegetic_tier1_mirror.png',
        phone: './assets/game/furniture/diegetic_tier1_phone.png',
        drawer: './assets/game/furniture/diegetic_tier1_drawer.png',
      },
    },
    2: {
      bg: './assets/game/backgrounds/rooms/bg_room_tier2_empty.jpg',
      sprites: {
        bed: './assets/game/furniture/diegetic_tier2_bed.png',
        desk: './assets/game/furniture/diegetic_tier2_desk.png',
        bookshelf: './assets/game/furniture/diegetic_tier2_bookshelf.png',
        mirror: './assets/game/furniture/diegetic_tier2_mirror.png',
        phone: './assets/game/furniture/diegetic_tier2_phone.png',
        drawer: './assets/game/furniture/diegetic_tier2_drawer.png',
      },
    },
    3: {
      bg: './assets/game/backgrounds/rooms/bg_room_tier3_empty.jpg',
      sprites: {
        bed: './assets/game/furniture/diegetic_tier3_bed.png',
        desk: './assets/game/furniture/diegetic_tier3_desk.png',
        bookshelf: './assets/game/furniture/diegetic_tier3_bookshelf.png',
        mirror: './assets/game/furniture/diegetic_tier3_mirror.png',
        phone: './assets/game/furniture/diegetic_tier3_phone.png',
        drawer: './assets/game/furniture/diegetic_tier3_drawer.png',
      },
    },
    4: {
      bg: './assets/game/backgrounds/rooms/bg_room_tier4_empty.jpg',
      sprites: {
        bed: './assets/game/furniture/diegetic_tier4_bed.png',
        desk: './assets/game/furniture/diegetic_tier4_desk.png',
        bookshelf: './assets/game/furniture/diegetic_tier4_bookshelf.png',
        mirror: './assets/game/furniture/diegetic_tier4_mirror.png',
        phone: './assets/game/furniture/diegetic_tier4_phone.png',
        drawer: './assets/game/furniture/diegetic_tier4_drawer.png',
      },
    },
  };

  function renderRoomArt() {
    const { run } = state();
    const manifest = gameData.assetsManifest;
    const tier = computeHousingTier(run);
    const diegeticRoom = DIEGETIC_ROOMS[tier] || DIEGETIC_ROOMS[1];
    const useDiegetic = Boolean(diegeticRoom);
    const scene = document.getElementById('room-scene');
    if (scene) {
      scene.dataset.roomTier = String(tier);
      scene.dataset.diegetic = useDiegetic ? 'true' : 'false';
      const bgUrl = useDiegetic
        ? diegeticRoom.bg
        : resolveRoomBackground(tier, manifest);
      if (bgUrl) {
        scene.dataset.hasBg = 'true';
        scene.style.backgroundImage = useDiegetic
          ? `url("${bgUrl}")`
          : `linear-gradient(180deg, rgba(250, 242, 226, 0.14), rgba(35, 23, 36, 0.22)), url("${bgUrl}")`;
      } else {
        scene.dataset.hasBg = 'false';
        scene.style.backgroundImage = '';
      }
    }
    for (const artEl of document.querySelectorAll('.room-object__art[data-art]')) {
      const kind = artEl.dataset.art;
      const spriteUrl = useDiegetic
        ? diegeticRoom.sprites[kind]
        : resolveFurnitureSprite(kind, tier, manifest);
      if (spriteUrl) {
        const img = document.createElement('img');
        img.className = 'room-object__sprite';
        img.src = spriteUrl;
        img.alt = '';
        img.loading = 'lazy';
        img.addEventListener('error', () => {
          artEl.innerHTML = getRoomSvg(kind, run);
        });
        artEl.innerHTML = '';
        artEl.appendChild(img);
      } else {
        artEl.innerHTML = getRoomSvg(kind, run);
      }
    }
    const upgraded = tier >= 2;
    const deskLabel = document.querySelector('.room-object--desk .room-object__label');
    const phoneLabel = document.querySelector('.room-object--phone .room-object__label');
    const bedLabel = document.querySelector('.room-object--bed .room-object__label');
    const bookshelfLabel = document.querySelector('.room-object--bookshelf .room-object__label');
    const mirrorLabel = document.querySelector('.room-object--mirror .room-object__label');
    const drawerLabel = document.querySelector('.room-object--drawer .room-object__label');
    if (deskLabel) {
      deskLabel.textContent = tier >= 4 ? '🧳 家族主控桌 · 時間背包' : tier === 3 ? '🧳 總裁書桌 · 時間背包' : upgraded ? '🧳 電腦桌 · 時間背包' : '🧳 書檯 · 時間背包';
    }
    if (phoneLabel) phoneLabel.textContent = upgraded ? '📞 人脈聯絡簿' : '📞 電話簿 · 聯絡親友';
    if (bedLabel) bedLabel.textContent = tier >= 2 ? '🌙 休憩 · 下一回合' : '🌙 上床睡覺 · 下一回合';
    if (bookshelfLabel) bookshelfLabel.textContent = '📚 書架 · 技能與詞條';
    if (mirrorLabel) mirrorLabel.textContent = '🪞 鏡子 · 屬性與宗師';
    if (drawerLabel) drawerLabel.textContent = '🃏 抽屜 · 刮刮卡簿';
  }

  function renderLogAndOracle() {
    const { meta, run } = state();
    const oracleBanner = document.getElementById('oracle-banner');
    const oracleList = document.getElementById('oracle-list');
    if (oracleBanner && oracleList) {
      const ageStep = (STAGE_META[run.stage]?.unit.includes('半年') ? 0.5 : STAGE_META[run.stage]?.unit.includes('季') ? 0.25 : 2);
      const nextAge = num(run.age) + ageStep;
      const known = new Set(meta.knownHistoryEvents || []);
      const hints = (gameData.events || [])
        .filter((ev) => ev.type === 'history' && ev.triggerAge > run.age && ev.triggerAge <= nextAge && known.has(ev.id))
        .map((ev) => ev.oracleHint || `前世記憶預兆：${ev.title}即將發生。`);
      if (hints.length > 0) {
        oracleBanner.hidden = false;
        oracleList.innerHTML = hints.map((h) => `<div class="oracle-hint">${esc(h)}</div>`).join('');
      } else {
        oracleBanner.hidden = true;
        oracleList.innerHTML = '';
      }
    }

    const logPanel = document.querySelector('.log-panel');
    if (logPanel) {
      logPanel.classList.toggle('is-collapsed', !ui.logExpanded);
      const sms = run.lastNpcSms && !run.lastNpcSms.dismissed ? run.lastNpcSms : null;
      let smsEl = document.getElementById('room-npc-sms');
      if (sms) {
        if (!smsEl) {
          smsEl = document.createElement('div');
          smsEl.id = 'room-npc-sms';
          smsEl.className = 'npc-sms-card';
          const logHead = logPanel.querySelector('.log-panel__head');
          if (logHead) logPanel.insertBefore(smsEl, logHead);
          else logPanel.prepend(smsEl);
        }
        const smsNpc = (gameData.npcs || []).find((n) => n.id === sms.npcId);
        const smsAvatar = smsNpc ? resolveNpcPortrait(smsNpc, run.age, sms.isLover ? 'happy' : 'normal', gameData.assetsManifest) : '';
        const smsKey = `${run.turn || 1}:${sms.npcId || ''}:${sms.age || 0}`;
        if (ui.lastAnnouncedSmsKey !== smsKey) {
          if (ui.lastAnnouncedSmsKey !== null || (run.turn || 1) > 1) {
            playSfx('sms_ding');
          }
          ui.lastAnnouncedSmsKey = smsKey;
        }
        smsEl.hidden = false;
        smsEl.innerHTML = `
          ${smsAvatar ? `<img class="npc-sms-card__avatar" src="${esc(smsAvatar)}" alt="${esc(sms.npcName)}" />` : ''}
          <div class="npc-sms-card__body">
            <div class="npc-sms-card__head">
              <strong>📩 ${esc(sms.npcName)}${sms.isLover ? ' 💕' : ''}</strong>
              <span>${esc(sms.age)}歲近況短訊</span>
            </div>
            <p class="npc-sms-card__text">「${esc(sms.text)}」</p>
          </div>
          <button class="npc-sms-card__close px-btn px-btn--tiny" type="button" aria-label="收起短訊">×</button>
        `;
        smsEl.querySelector('.npc-sms-card__close')?.addEventListener('click', () => {
          if (run.lastNpcSms) run.lastNpcSms.dismissed = true;
          smsEl.hidden = true;
        });
      } else if (smsEl) {
        smsEl.hidden = true;
      }
    }

    const logFeed = document.getElementById('log-feed');
    if (logFeed) {
      const limit = ui.logExpanded ? 40 : 5;
      const logs = actions.getLogs(limit).slice().reverse();
      logFeed.innerHTML = logs
        .map((l) => `<li class="log-entry" data-type="${esc(l.type || 'turn')}"><span class="log-entry__meta">[${esc(l.age)}歲·R${esc(l.turn)}]</span> ${esc(l.text)}</li>`)
        .join('');
    }
  }

  function refreshMainView() {
    renderTopBar();
    renderRoomArt();
    syncRoomPets();
    renderLogAndOracle();
    renderRoomActiveSkillButton();
    if (roomLifeUI) {
      roomLifeUI.renderSeasonAndDecorInRoom();
      roomLifeUI.checkAndOpenGeopoliticalCrisis();
    }
    if (onboardingUI) {
      onboardingUI.renderTutorialFloat();
    }
    if (experienceUI) {
      experienceUI.renderRoomPlayer();
      experienceUI.renderRoomGoalNote();
      experienceUI.syncTitleScreen();
    }
    warmStageAssets();
  }

  /**
   * 補強 C：分階段懶載入 —— 只暖機「當前年齡段立繪 + 當前房間」。
   * 結局 CG、事件 CG、奢華品與遠征素材一律維持按需載入（見 assets.js 的 ASSET_POLICY）。
   * warmCurrentStage 內部以階段鍵去重，因此這裡可以安全地掛在每次刷新上。
   */
  function warmStageAssets() {
    const { run } = state();
    if (!run) return;
    const npcs = typeof actions.getNpcList === 'function' ? actions.getNpcList() : [];
    const byId = new Map(npcs.map((n) => [n.id, n]));
    const portraitKeys = (Array.isArray(run.npcFocusIds) ? run.npcFocusIds : [])
      .map((id) => resolvePortraitKey(byId.get(id)))
      .filter(Boolean);
    warmCurrentStage(run, gameData, { tier: computeHousingTier(run), portraitKeys });
  }

  function renderRoomActiveSkillButton() {
    const btn = document.getElementById('btn-room-activeskill');
    if (!btn || typeof actions.getSkillMasterySummary !== 'function') return;
    const mastery = actions.getSkillMasterySummary();
    const unlockedCount = (mastery.unlockedActiveSkills || []).length;
    const readyCount = (mastery.readyActiveSkills || []).length;
    btn.classList.toggle('is-ready', readyCount > 0);
    btn.classList.toggle('is-unlocked', unlockedCount > 0);
    if (readyCount > 0) {
      btn.textContent = `⚡ 流派主動技（${readyCount} 招就緒）`;
      btn.title = `有 ${readyCount} 招流派主動技可立即施放！點擊開啟奧義面板`;
    } else if (unlockedCount > 0) {
      btn.textContent = `⚡ 流派主動技（冷卻中）`;
      btn.title = `已解鎖 ${unlockedCount} 招主動技，目前冷卻或資源不足`;
    } else {
      btn.textContent = '⚡ 流派主動技（Lv.40）';
      btn.title = '任意核心技能練至 Lv.40 即可解鎖專屬主動技！點擊預覽五大流派奧義';
    }
  }

  function renderActiveSkillsModal() {
    const body = document.getElementById('activeskills-modal-body');
    if (!body || typeof actions.getSkillMasterySummary !== 'function') return;
    const mastery = actions.getSkillMasterySummary();
    const buffs = mastery.activeBuffs || {};
    const stats = mastery.runtimeStats || {};
    const activeBuffTags = [];
    if (num(buffs.studyInsightTurns) > 0) activeBuffTags.push(`📚 降維洞察：事件檢定 +6（剩 ${buffs.studyInsightTurns} 回合）`);
    if (num(buffs.investShieldTurns) > 0) activeBuffTags.push(`🛡️ 對沖護盾：投資檢定 +5、危機損失減半（剩 ${buffs.investShieldTurns} 回合）`);
    if (num(buffs.socialPatronTurns) > 0) activeBuffTags.push(`🤝 貴人護航：全事件與死劫難度 -4（剩 ${buffs.socialPatronTurns} 回合）`);
    if (num(buffs.socialShieldCharges) > 0) activeBuffTags.push(`✨ 貴人擋災：危機自動保命 ×${buffs.socialShieldCharges}`);
    if (num(buffs.artInspirationCharges) > 0) activeBuffTags.push(`🎨 靈感直覺：下次事件檢定 +10（×${buffs.artInspirationCharges}）`);

    const buffStripHtml = activeBuffTags.length
      ? `<div class="activeskill-buffs">${activeBuffTags.map((t) => `<span class="activeskill-buff-pill">${esc(t)}</span>`).join('')}</div>`
      : `<div class="activeskill-buffs is-empty">目前尚未啟動流派主動技增益。任意核心技能達到 <strong>Lv.40</strong> 即可於房間直接施放奧義！</div>`;

    const cardsHtml = (mastery.skills || [])
      .map((s) => {
        const a = s.activeSkill;
        if (!a) return '';
        const costParts = [];
        const eCost = num(a.energyCost !== undefined ? a.energyCost : a.cost?.energy);
        if (eCost > 0) costParts.push(`精力 -${eCost}`);
        if (num(a.cost?.mood) > 0) costParts.push(`心態 -${a.cost.mood}`);
        if (num(a.cost?.money) > 0) costParts.push(`資金 -${formatMoneyShort(a.cost.money)}`);
        const costText = costParts.length ? costParts.join(' · ') : '無消耗';
        const btnLabel = a.canCast ? `⚡ 立即施放「${a.name}」` : `🔒 ${a.blockReason || '未就緒'}`;
        return `
          <article class="activeskill-card${a.canCast ? ' is-ready' : a.unlocked ? ' is-unlocked' : ' is-locked'}">
            <header class="activeskill-card__head">
              <div class="activeskill-card__title">
                <span>${a.icon || s.icon} ${esc(a.name)}</span>
                <span class="px-tag">${esc(s.name)} Lv.${s.level} / ${a.unlockLevel || 40}</span>
              </div>
              <span class="px-tag ${a.canCast ? 'px-tag--gold' : ''}">${a.canCast ? '✨ 就緒' : a.cooldownRemaining > 0 ? `冷卻 ${a.cooldownRemaining} 回合` : a.unlocked ? '資源不足' : '未解鎖'}</span>
            </header>
            <p class="activeskill-card__desc">${esc(a.desc)}</p>
            <div class="activeskill-card__meta">
              <span>消耗：${esc(costText)}</span>
              <span>冷卻：${a.cooldownTurns || 4} 回合</span>
            </div>
            <div class="activeskill-card__foot">
              <button
                class="px-btn px-btn--small ${a.canCast ? 'px-btn--accent' : ''}"
                type="button"
                data-cast-ultimate="${esc(s.key)}"
                ${a.canCast ? '' : 'disabled'}
              >
                ${esc(btnLabel)}
              </button>
            </div>
          </article>
        `;
      })
      .join('');

    const statsBar = `
      <div class="summary-strip" style="margin-bottom:10px;">
        <div class="summary-tile"><span class="summary-tile__label">發表專利</span><span class="summary-tile__value">${num(stats.patents)}</span></div>
        <div class="summary-tile"><span class="summary-tile__label">跨國併購</span><span class="summary-tile__value">${num(stats.acquisitions)}</span></div>
        <div class="summary-tile"><span class="summary-tile__label">宏觀狙擊</span><span class="summary-tile__value">${num(stats.macroStrikes)}</span></div>
        <div class="summary-tile"><span class="summary-tile__label">舉辦峰會</span><span class="summary-tile__value">${num(stats.summitsHosted)}</span></div>
        <div class="summary-tile"><span class="summary-tile__label">傳世傑作</span><span class="summary-tile__value">${num(stats.masterpieces)}</span></div>
      </div>
    `;

    body.innerHTML = `${statsBar}${buffStripHtml}<div class="activeskill-grid">${cardsHtml}</div>`;

    body.querySelectorAll('[data-cast-ultimate]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const res = actions.activateSkillUltimate(btn.dataset.castUltimate);
        if (!res || !res.ok) {
          toast(res?.reason || '施放失敗', 'error');
          return;
        }
        playSfx('gold');
        toast(res.summary, 'gold');
        refreshMainView();
        renderActiveSkillsModal();
      });
    });
  }

  /* ================================================================== */
  /* 🐾 毛孩之家彈窗 & 房間地板自由走動互動精靈引擎                        */
  /* ================================================================== */

  const roomPetWalkers = new Map();
  let petAnimRafId = null;
  let petAnimLastTs = 0;

  function showPetBubble(uid, text, durationMs = 3000, isWarn = false) {
    const w = roomPetWalkers.get(uid);
    if (!w || !w.bubbleEl) return;
    w.bubbleEl.textContent = text;
    w.bubbleEl.classList.toggle('is-warn', Boolean(isWarn));
    w.bubbleEl.classList.add('is-visible');
    w.bubbleUntil = performance.now() + durationMs;
  }

  function spawnPetHearts(el) {
    if (!el) return;
    const symbols = ['❤️', '🐾', '✨'];
    for (let i = 0; i < 3; i++) {
      const span = document.createElement('span');
      span.className = 'room-pet__heart';
      span.textContent = symbols[i % symbols.length];
      span.style.left = `${34 + (i - 1) * 18}%`;
      span.style.animationDelay = `${i * 80}ms`;
      el.appendChild(span);
      setTimeout(() => span.remove(), 1100);
    }
  }

  function handleRoomPetClick(petUid) {
    if (typeof actions.interactWithPet !== 'function') return;
    const res = actions.interactWithPet(petUid);
    if (!res || !res.ok) return;
    const w = roomPetWalkers.get(petUid);
    if (w && w.el) {
      w.el.classList.remove('is-happy');
      void w.el.offsetWidth;
      w.el.classList.add('is-happy');
      w.pausedUntil = performance.now() + 1800;
      spawnPetHearts(w.el);
      setTimeout(() => w.el && w.el.classList.remove('is-happy'), 700);
    }
    playSfx('good');
    const suffix = res.bonusApplied ? '（心態 +1）' : '';
    showPetBubble(petUid, `${res.quote}${suffix}`, 3200, res.isHungry);
    if (res.bonusApplied) {
      renderTopBar();
      toast(`🐾 摸了摸「${res.petName}」：${res.quote}（心態 +1）`, 'gold');
    }
  }

  function tickRoomPets(ts) {
    const layer = document.getElementById('room-pet-layer');
    if (!layer || roomPetWalkers.size === 0) {
      petAnimRafId = null;
      return;
    }
    const dt = petAnimLastTs ? Math.min(0.08, (ts - petAnimLastTs) / 1000) : 0.016;
    petAnimLastTs = ts;
    const widthPx = Math.max(320, layer.clientWidth || 800);

    for (const [uid, w] of roomPetWalkers.entries()) {
      if (!w.el || !w.el.isConnected) {
        roomPetWalkers.delete(uid);
        continue;
      }
      if (w.bubbleUntil > 0 && ts > w.bubbleUntil) {
        w.bubbleEl.classList.remove('is-visible');
        w.bubbleUntil = 0;
      }
      if (ts < w.pausedUntil) {
        w.el.classList.remove('is-walking');
        continue;
      }
      if (ts > w.nextDecisionTs) {
        w.nextDecisionTs = ts + 2600 + Math.random() * 3800;
        if (Math.random() < 0.34) {
          w.pausedUntil = ts + 1400 + Math.random() * 2200;
          w.el.classList.remove('is-walking');
          if (Math.random() < 0.55) {
            const pool = w.isHungry ? w.hungryQuotes : w.idleQuotes;
            if (pool && pool.length > 0) {
              showPetBubble(uid, pool[Math.floor(Math.random() * pool.length)], 2600, w.isHungry);
            }
          }
          continue;
        }
        if (Math.random() < 0.38) {
          w.dir *= -1;
        }
      }

      w.el.classList.add('is-walking');
      const deltaPct = ((w.speed * dt) / widthPx) * 100;
      w.xPct += w.dir * deltaPct;
      if (w.xPct <= 6) {
        w.xPct = 6;
        w.dir = 1;
      } else if (w.xPct >= 88) {
        w.xPct = 88;
        w.dir = -1;
      }
      w.el.style.left = `${w.xPct.toFixed(2)}%`;
      w.spriteWrap.style.transform = w.dir >= 0 ? 'scaleX(1)' : 'scaleX(-1)';
    }

    petAnimRafId = window.requestAnimationFrame(tickRoomPets);
  }

  function syncRoomPets() {
    const layer = document.getElementById('room-pet-layer');
    if (!layer || typeof actions.getPetSummary !== 'function') return;
    const petSum = actions.getPetSummary();
    const living = petSum.livingPets || [];
    const aliveIds = new Set(living.map((p) => p.uid));

    for (const [uid, w] of roomPetWalkers.entries()) {
      if (!aliveIds.has(uid)) {
        if (w.el) w.el.remove();
        roomPetWalkers.delete(uid);
      }
    }

    living.forEach((pet, idx) => {
      const existing = roomPetWalkers.get(pet.uid);
      const isHungry = num(pet.neglectTurns) > 0;
      if (existing) {
        existing.isHungry = isHungry;
        existing.idleQuotes = pet.idleQuotes || [];
        existing.hungryQuotes = pet.hungryQuotes || [];
        existing.el.classList.toggle('is-hungry', isHungry);
        if (existing.warnEl) existing.warnEl.hidden = !isHungry;
        return;
      }

      const el = document.createElement('button');
      el.type = 'button';
      el.className = `room-pet room-pet--${pet.species}${isHungry ? ' is-hungry' : ''}`;
      el.dataset.petUid = pet.uid;
      el.title = `點擊互動：${pet.name}（${pet.shortName} · ${pet.age} 歲）`;
      const startX = 14 + ((idx * 17) % 68);
      const laneBottom = 16 + (idx % 3) * 20;
      el.style.left = `${startX}%`;
      el.style.bottom = `${laneBottom}px`;
      el.style.zIndex = String(10 + (3 - (idx % 3)));

      el.innerHTML = `
        <span class="room-pet__bubble" aria-live="polite"></span>
        <span class="room-pet__warn" ${isHungry ? '' : 'hidden'}>⚠️ 餓</span>
        <span class="room-pet__sprite-wrap">
          <img class="room-pet__img" src="./${esc(pet.sprite)}" alt="${esc(pet.name)}" draggable="false">
        </span>
        <span class="room-pet__tag">${esc(pet.name)}</span>
      `;
      el.addEventListener('click', (ev) => {
        ev.stopPropagation();
        handleRoomPetClick(pet.uid);
      });
      layer.appendChild(el);

      const dir = idx % 2 === 0 ? 1 : -1;
      const spriteWrap = el.querySelector('.room-pet__sprite-wrap');
      if (spriteWrap) spriteWrap.style.transform = dir >= 0 ? 'scaleX(1)' : 'scaleX(-1)';
      roomPetWalkers.set(pet.uid, {
        uid: pet.uid,
        el,
        spriteWrap,
        bubbleEl: el.querySelector('.room-pet__bubble'),
        warnEl: el.querySelector('.room-pet__warn'),
        xPct: startX,
        dir,
        speed: pet.walkSpeed || (pet.species === 'dog' ? 46 : 28),
        pausedUntil: 0,
        nextDecisionTs: performance.now() + 1800 + Math.random() * 2500,
        bubbleUntil: 0,
        isHungry,
        idleQuotes: pet.idleQuotes || [],
        hungryQuotes: pet.hungryQuotes || [],
      });
    });

    if (roomPetWalkers.size > 0 && !petAnimRafId) {
      petAnimLastTs = 0;
      petAnimRafId = window.requestAnimationFrame(tickRoomPets);
    }
  }

  function renderPetsModal() {
    const body = document.getElementById('pets-modal-body');
    const btnGoBp = document.getElementById('btn-pets-go-backpack');
    if (!body || typeof actions.getPetSummary !== 'function') return;
    const { run } = state();
    const sum = actions.getPetSummary();
    if (btnGoBp) {
      btnGoBp.hidden = !sum.unlocked || sum.livingPets.length === 0;
    }

    const carePct = sum.totalRequiredCare > 0
      ? Math.min(100, Math.round((sum.plannedCare / sum.totalRequiredCare) * 100))
      : 100;

    const heroHtml = !sum.unlocked
      ? `
        <section class="pets-hero is-locked">
          <div class="pets-hero__title">🔒 年滿 ${sum.minAge} 歲獨立生活後解鎖「毛孩之家」</div>
          <p class="pets-hero__desc">目前年齡 ${run.age} 歲。滿 18 歲後你可以領養不同品種的貓咪與狗狗（最多同時養 ${sum.maxActivePets} 隻）：貓咪省心陪伴時間少、狗狗需要遛狗但提供更強 Buff！領養後毛孩會直接在房間地板自由散步並與你點擊互動。</p>
        </section>
      `
      : `
        <section class="pets-hero${sum.careShortfall > 0 || sum.needsAttentionCount > 0 ? ' is-warn' : ''}">
          <div class="pets-hero__top">
            <div>
              <div class="pets-hero__title">🐾 現役毛孩：${sum.livingPets.length} / ${sum.maxActivePets} 隻（貓需 ${sum.catCareUnit} 點 · 狗需 ${sum.dogCareUnit} 點陪伴）</div>
              <div class="pets-hero__desc">每回合合計 Buff：<strong>${esc(sum.totalBuffSummary)}</strong></div>
            </div>
            <div class="pets-care-badge${sum.careShortfall > 0 ? ' is-short' : ''}">
              本回合背包陪伴：<strong>${sum.plannedCare} / ${sum.totalRequiredCare}</strong> 點
            </div>
          </div>
          ${
            sum.livingPets.length > 0
              ? `<div class="wealth-tier-bar" style="margin-top:8px;">
                  <div class="wealth-tier-bar__fill" style="width:${carePct}%;background:${sum.careShortfall > 0 ? '#d9483b' : '#2e9e63'};"></div>
                </div>
                <div class="pets-hero__hint">
                  ${
                    sum.careShortfall > 0
                      ? `⚠️ 尚缺 ${sum.careShortfall} 點陪伴值！請到「時間背包」放入「陪伴毛孩 · 餵食鏟屎與擼貓（1 點）」或「帶毛孩散步放電（3 點）」。連續疏忽狗狗 ${sum.dogNeglectFatalTurns} 回合／貓咪 ${sum.catNeglectFatalTurns} 回合會導致毛孩離世！`
                      : '✅ 本回合所有毛孩都已安排妥善陪伴！關閉視窗後可在房間地板點擊牠們互動摸摸～'
                  }
                </div>`
              : '<div class="pets-hero__hint">挑選你的第一位毛孩夥伴吧！壽命由隨機 RNG 決定，妥善陪伴到壽終正寢完全無負面懲罰，還會永久贈與相關屬性祝福。</div>'
          }
        </section>
      `;

    const livingHtml = sum.livingPets.length > 0
      ? `
        <h3 class="panel-subtitle">🏠 家裡的毛孩夥伴（點擊房間內的牠們也能直接互動！）</h3>
        <div class="pet-owned-grid">
          ${sum.livingPets
            .map((p) => {
              const hungry = num(p.neglectTurns) > 0;
              return `
                <div class="pet-owned-card${hungry ? ' is-hungry' : ''}">
                  <img class="pet-owned-card__img" src="./${esc(p.sprite)}" alt="${esc(p.name)}">
                  <div class="pet-owned-card__info">
                    <div class="pet-owned-card__head">
                      <strong>${esc(p.name)}</strong>
                      <span class="px-tag">${esc(p.speciesLabel)} · ${esc(p.shortName)}</span>
                      <span class="px-tag">${p.age} 歲</span>
                    </div>
                    <div class="pet-owned-card__meta">每回合陪伴需求：<strong>${p.careCost} 點</strong> · 狀態：${hungry ? `<strong style="color:#c93c37;">⚠️ 疏忽 ${p.neglectTurns}/${p.fatalLimit} 回合</strong>` : '<strong style="color:#1f7a43;">健康開心</strong>'} · RNG 壽命中</div>
                    <div class="pet-owned-card__buff">✨ ${esc(p.buffSummary)}</div>
                    <div style="margin-top:6px;">
                      <button type="button" class="px-btn px-btn--tiny px-btn--accent" data-pet-interact="${esc(p.uid)}">
                        ${p.interactedThisTurn ? '🐾 再摸摸牠' : '❤️ 摸摸互動（心態+1）'}
                      </button>
                    </div>
                  </div>
                </div>
              `;
            })
            .join('')}
        </div>
      `
      : '';

    const renderBreedCards = (list) =>
      list
        .map(
          (b) => `
        <div class="pet-breed-card pet-breed-card--${esc(b.species)}">
          <div class="pet-breed-card__top">
            <img class="pet-breed-card__img" src="./${esc(b.sprite)}" alt="${esc(b.name)}">
            <div>
              <div class="pet-breed-card__name">${esc(b.name)}</div>
              <div class="pet-breed-card__tags">
                <span class="px-tag">${b.species === 'cat' ? '🐱 陪伴省心 1 點' : '🐶 遛狗需求 2 點'}</span>
                <span class="px-tag">RNG 壽命 ${b.lifespanRange[0]}–${b.lifespanRange[1]} 年</span>
                ${b.ownedCount > 0 ? `<span class="px-tag px-tag--gold">已養 ${b.ownedCount} 隻</span>` : ''}
              </div>
              <div class="pet-breed-card__price">$${num(b.costMoney).toLocaleString('en-US')}</div>
            </div>
          </div>
          <p class="pet-breed-card__desc">${esc(b.desc)}</p>
          <div class="pet-breed-card__buff">✨ ${esc(b.buffSummary)}</div>
          <div class="pet-breed-card__legacy">🌈 壽終正寢無負面，永久贈與：${esc(b.naturalBonusText)}</div>
          <div class="pet-breed-card__act">
            <button
              type="button"
              class="px-btn px-btn--small px-btn--primary"
              data-adopt-breed="${esc(b.id)}"
              ${!sum.unlocked || !b.affordable || sum.livingPets.length >= sum.maxActivePets ? 'disabled' : ''}
            >
              ${!sum.unlocked ? `🔒 18 歲解鎖` : sum.livingPets.length >= sum.maxActivePets ? '家中已滿員' : !b.affordable ? '資金不足' : '🐾 領養帶回家'}
            </button>
          </div>
        </div>`
        )
        .join('');

    const cats = sum.breeds.filter((b) => b.species === 'cat');
    const dogs = sum.breeds.filter((b) => b.species === 'dog');

    const memorialHtml = sum.memorialPets.length > 0
      ? `
        <h3 class="panel-subtitle">🌈 彩虹橋紀念冊（${sum.memorialPets.length} 位曾經相伴的小天使）</h3>
        <div class="pet-memorial-grid">
          ${sum.memorialPets
            .map(
              (p) => `
            <div class="pet-memorial-card${p.passedNaturally ? ' is-peaceful' : ' is-sad'}">
              <img class="pet-memorial-card__img" src="./${esc(p.sprite)}" alt="${esc(p.name)}">
              <div>
                <strong>${esc(p.name)}（${esc(p.shortName)}）</strong>
                <div style="font-size:12px;margin-top:2px;">
                  ${
                    p.passedNaturally
                      ? `🌟 陪伴 ${p.lifespan} 年後安詳壽終正寢 · 永久祝福：${esc(p.naturalPassSummary || '溫暖永存')}`
                      : `🕯️ 陪伴 ${p.age} 年後因疏於照料遺憾離世`
                  }
                </div>
              </div>
            </div>`
            )
            .join('')}
        </div>
      `
      : '';

    body.innerHTML = `
      ${heroHtml}
      ${livingHtml}
      <div class="pet-adopt-namebar">
        <label for="pet-custom-name">✏️ 自訂新毛孩暱稱（可留空使用預設可愛名字）：</label>
        <input id="pet-custom-name" type="text" maxlength="12" placeholder="例如：菠蘿油、小柴、雪球…">
      </div>
      <h3 class="panel-subtitle">🐱 貓咪區（陪伴需求少 · 每隻只需 1 點陪伴值）</h3>
      <div class="pet-breed-grid">${renderBreedCards(cats)}</div>
      <h3 class="panel-subtitle">🐶 狗狗區（陪伴需求較多 · 每隻需 2 點，但提供超強身心屬性 Buff！）</h3>
      <div class="pet-breed-grid">${renderBreedCards(dogs)}</div>
      ${memorialHtml}
    `;

    for (const btn of body.querySelectorAll('[data-adopt-breed]')) {
      btn.addEventListener('click', () => {
        const nameInput = document.getElementById('pet-custom-name');
        const customName = nameInput ? nameInput.value : '';
        const res = actions.adoptPet(btn.dataset.adoptBreed, customName);
        if (!res.ok) {
          toast(res.reason || '無法領養毛孩', 'error');
          return;
        }
        playSfx('achievement');
        toast(`🐾 歡迎新成員「${res.pet.name}」回家！牠已經在房間地板走來走去囉～`, 'gold');
        refreshMainView();
        renderPetsModal();
      });
    }
    for (const btn of body.querySelectorAll('[data-pet-interact]')) {
      btn.addEventListener('click', () => {
        handleRoomPetClick(btn.dataset.petInteract);
        renderPetsModal();
      });
    }
  }

  /* ================================================================== */
  /* 時間背包                                                            */
  /* ================================================================== */

  const PORT_DIR_LABEL = { N: '上', E: '右', S: '下', W: '左' };
  const PORT_DIR_DELTA = { N: [-1, 0], E: [0, 1], S: [1, 0], W: [0, -1] };
  const CELL_SIZE_PX = 42;
  const CELL_GAP_PX = 2;
  const CELL_PITCH_PX = CELL_SIZE_PX + CELL_GAP_PX;

  function formatPortTagsHtml(rotatedPorts, maxCompanions = null, isNpc = false) {
    const age = num(state().run?.age, 6);
    const portTypes = typeof actions.getPortTypes === 'function' ? actions.getPortTypes() : {};
    const parts = [];
    if (age >= 13) {
      const dirs = ['N', 'E', 'S', 'W'];
      const isAllOmni = dirs.every((d) => rotatedPorts && rotatedPorts[d] === 'omni');
      if (isAllOmni) {
        parts.push('<span class="port-tag port-tag--omni">⚪百搭萬用</span>');
      } else {
        const seenTypes = new Set();
        for (const d of dirs) {
          const pType = rotatedPorts && rotatedPorts[d];
          if (!pType || seenTypes.has(pType)) continue;
          seenTypes.add(pType);
          const meta = portTypes[pType] || {};
          const icon = meta.icon || '✨';
          const lbl = meta.shortLabel || pType;
          parts.push(`<span class="port-tag port-tag--${esc(pType)}">${isNpc ? '喜歡' : ''}${icon}${esc(lbl)}</span>`);
        }
      }
    }
    if (!isNpc && maxCompanions !== null && maxCompanions !== undefined) {
      if (maxCompanions <= 0) {
        parts.push('<span class="port-tag port-tag--solo">🧘獨處</span>');
      } else {
        parts.push(`<span class="port-tag port-tag--cap">👥限${maxCompanions}人</span>`);
      }
    }
    return parts.join('');
  }

  function miniShapeHtml(shape, color, cls = 'mini-shape', _rotatedPorts = null) {
    const rows = shape.length;
    const cols = Math.max(1, ...shape.map((r) => r.length));
    const cellCls = cls === 'palette-item__shape' ? 'palette-cell' : '';
    const cells = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const on = shape[r] && shape[r][c] === 1;
        if (cellCls) {
          cells.push(`<span class="${cellCls}${on ? ' is-on' : ''}" style="${on ? `--block-color:${esc(color)}` : ''}"></span>`);
        } else {
          cells.push(`<span class="${on ? 'is-on' : ''}" style="${on ? `--block-color:${esc(color)}` : ''}"></span>`);
        }
      }
    }
    return `<div class="${cls}" style="grid-template-columns:repeat(${cols},auto)">${cells.join('')}</div>`;
  }

  function formatCostText(cost) {
    if (!cost) return '無消耗';
    const parts = [];
    if (cost.energy) parts.push(`精力-${cost.energy}`);
    if (cost.money) parts.push(`$${cost.money}`);
    if (cost.mood) parts.push(`心態-${cost.mood}`);
    if (cost.health) parts.push(`健康-${cost.health}`);
    return parts.length ? parts.join(' ') : '無消耗';
  }

  function getPaletteRotation(kind, id) {
    const v = ui.paletteRotations.get(`${kind}:${id}`);
    return ((num(v, 0) % 4) + 4) % 4;
  }

  function setPaletteRotation(kind, id, rot) {
    ui.paletteRotations.set(`${kind}:${id}`, ((num(rot, 0) % 4) + 4) % 4);
  }

  /** U4：原地更新左／右欄指定方塊卡片的形狀縮圖、插頭標籤與 hover 屬性（不重繪整欄、不跳動捲軸） */
  function syncPaletteCardVisual(kind, id) {
    const modal = document.getElementById('modal-backpack');
    if (!modal) return;
    const rot = getPaletteRotation(kind, id);
    const pInfo = typeof actions.getBlockPortInfo === 'function'
      ? actions.getBlockPortInfo(kind, id, rot)
      : { rotatedPorts: {}, maxCompanions: 0 };
    const isNpcLike = kind === 'npc' || kind === 'child';
    const pTags = formatPortTagsHtml(pInfo.rotatedPorts, isNpcLike ? null : pInfo.maxCompanions, isNpcLike);
    const plainPorts = String(pTags || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();

    for (const btn of modal.querySelectorAll('.palette-item')) {
      if (btn.dataset.kind !== kind || btn.dataset.id !== id) continue;
      const brush = buildBrushFromPaletteBtn(btn);
      if (!brush) continue;
      const color = btn.dataset.hoverColor || brush.color;
      btn.dataset.rot = String(rot);
      if (plainPorts) btn.dataset.hoverPorts = plainPorts;
      const shapeEl = btn.querySelector('.palette-item__shape');
      if (shapeEl) {
        shapeEl.outerHTML = miniShapeHtml(brush.shape, color, 'palette-item__shape', pInfo.rotatedPorts);
      }
      const tagRow = btn.querySelector('.port-tag-row');
      if (tagRow) {
        tagRow.innerHTML = pTags;
      } else if (pTags) {
        const bodyEl = btn.querySelector('.palette-item__body');
        if (bodyEl) bodyEl.insertAdjacentHTML('beforeend', `<div class="port-tag-row">${pTags}</div>`);
      }
    }
  }

  function selectBrush(item, opts = {}) {
    if (!item) return;
    const baseShape = item.baseShape || item.shape;
    const rot = ((num(item.rotation, getPaletteRotation(item.kind, item.id)) % 4) + 4) % 4;
    if (!opts.keepManual && item.kind && item.id) {
      ui.manualRotatedKeys.delete(`${item.kind}:${item.id}`);
    }
    ui.brush = { ...item, baseShape, rotation: rot, shape: actions.rotateShape(baseShape, rot) };
    ui.selectedPlacedInstance = null;
    renderBrushInfo();
    renderPaletteSelection();
    updateHoverPreview();
    renderBackpackGrid();
  }

  function rotateCurrentBrush() {
    if (!ui.brush) return;
    if (ui.brush.rotatable === false) {
      toast('此方塊形狀固定，不可旋轉！', 'warn');
      return;
    }
    ui.brush.rotation = (ui.brush.rotation + 1) % 4;
    ui.brush.shape = actions.rotateShape(ui.brush.baseShape, ui.brush.rotation);
    if (ui.brush.kind && ui.brush.id) {
      ui.manualRotatedKeys.add(`${ui.brush.kind}:${ui.brush.id}`);
    }
    setPaletteRotation(ui.brush.kind, ui.brush.id, ui.brush.rotation);
    syncPaletteCardVisual(ui.brush.kind, ui.brush.id);
    renderBrushInfo();
    updateHoverPreview();
    renderBackpackGrid();
    playSfx('block_rotate');
  }

  function renderPaletteSelection() {
    for (const btn of document.querySelectorAll('#modal-backpack .palette-item')) {
      const match = ui.brush && btn.dataset.kind === ui.brush.kind && btn.dataset.id === ui.brush.id;
      btn.classList.toggle('is-selected', Boolean(match));
    }
  }

  function renderBrushInfo() {
    const info = document.getElementById('brush-info');
    const hint = document.getElementById('backpack-brush-hint');
    const btnRot = document.getElementById('btn-rotate');
    if (!ui.brush) {
      if (info) info.innerHTML = '<span class="brush-info__empty">直接拖曳左側方塊到網格中，或點卡片 ↻ 旋轉後拖出。</span>';
      if (hint) hint.textContent = '直接拖曳方塊進空格 · 點卡片「↻」可先旋轉再拖出';
      if (btnRot) btnRot.disabled = true;
      return;
    }
    if (btnRot) btnRot.disabled = ui.brush.rotatable === false;
    if (hint) {
      hint.textContent = `已選：${ui.brush.name}（${
        ui.brush.rotatable === false ? '形狀固定' : `已轉 ${ui.brush.rotation * 90}°，拖入或點空格放置 · R 旋轉`
      }）`;
    }
    if (!info) return;
    const portInfo = typeof actions.getBlockPortInfo === 'function'
      ? actions.getBlockPortInfo(ui.brush.kind, ui.brush.id, ui.brush.rotation)
      : { rotatedPorts: {}, maxCompanions: 0 };
    const portTags = formatPortTagsHtml(portInfo.rotatedPorts, ui.brush.kind === 'npc' ? null : portInfo.maxCompanions, ui.brush.kind === 'npc');
    info.innerHTML = `
      <div class="brush-info__row">
        ${miniShapeHtml(ui.brush.shape, ui.brush.color, 'mini-shape', portInfo.rotatedPorts)}
        <div>
          <div class="brush-info__name">${esc(ui.brush.name)}</div>
          <div>消耗：${esc(formatCostText(ui.brush.cost))}</div>
          ${portTags ? `<div class="port-tag-row">${portTags}</div>` : ''}
          <div class="brush-info__hint">${ui.brush.rotatable === false ? '異形固定方塊' : '點擊格子放置／按 R 旋轉（插頭同步轉動）'}</div>
        </div>
      </div>
    `;
  }

  function isActMatchingAgeStage(act, run) {
    if (!act || !run) return false;
    const age = num(run.age, 6);
    if (act.minAge !== undefined && act.minAge !== null && age < num(act.minAge)) return false;
    if (act.maxAge !== undefined && act.maxAge !== null && age > num(act.maxAge)) return false;
    const stageMatched =
      !Array.isArray(act.stages) ||
      act.stages.length === 0 ||
      act.stages.includes(run.stage) ||
      (run.stage === 'midlife' && act.stages.includes('late'));
    if (!stageMatched) return false;
    return true;
  }

  function renderUnlockChecklistHtml(st) {
    const conds = Array.isArray(st?.conditions) ? st.conditions : [];
    if (conds.length === 0) {
      return st?.unmetReasons?.length
        ? `<div class="tree-card__reasons">${esc(st.unmetReasons.join(' · '))}</div>`
        : '';
    }
    return `<ul class="tree-card__conds">${conds
      .map((c) => `<li class="tree-card__cond ${c.met ? 'is-met' : 'is-unmet'}">${c.met ? '✅' : '⬜'} ${esc(c.text)}</li>`)
      .join('')}</ul>`;
  }

  function renderUnlockBtnLabel(st) {
    if (st.costMoney > 0) return `解鎖 ($${st.costMoney.toLocaleString('en-US')})`;
    if (Array.isArray(st.freeTags) && st.freeTags.length > 0) return '✨ 免費解鎖';
    return '免費解鎖';
  }

  function getFogState(act) {
    const st = actions.getActivityUnlockStatus(act.id);
    if (st.unlocked) return { mode: 'unlocked', st };
    const parentAct = act.parentId ? (gameData.activities || []).find((a) => a.id === act.parentId) : null;
    const parentUnlocked = !parentAct || actions.getActivityUnlockStatus(parentAct.id).unlocked;
    if (parentUnlocked || st.discoveredInPastRun) return { mode: 'visible', st };
    return { mode: 'fog', st, parentName: parentAct ? parentAct.name : '' };
  }

  /** 去掉插頭標籤的 HTML 外殼，只留純文字供 hover 屬性卡顯示 */
  function stripTags(s) {
    return String(s ?? '')
      .replace(/<[^>]*>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  /** 供 hover 屬性卡使用的資料屬性（左／右欄方塊共用） */
  function hoverAttrStr(o) {
    return [
      `data-hover-name="${esc(o.name)}"`,
      `data-hover-cat="${esc(o.catLabel)}"`,
      `data-hover-color="${esc(o.color)}"`,
      `data-hover-cells="${num(o.cells)}"`,
      `data-hover-cost="${esc(o.cost)}"`,
      `data-hover-effect="${esc(o.effect)}"`,
      o.ports ? `data-hover-ports="${esc(stripTags(o.ports))}"` : '',
      o.extra ? `data-hover-extra="${esc(o.extra)}"` : '',
    ]
      .filter(Boolean)
      .join(' ');
  }

  function renderBackpackPalette() {
    const { run } = state();
    const palette = document.getElementById('block-palette');
    if (!palette) return;

    for (const tabBtn of document.querySelectorAll('[data-bp-tab]')) {
      tabBtn.classList.toggle('is-active', tabBtn.dataset.bpTab === ui.paletteTab);
    }
    const catBar = document.getElementById('palette-cat-tabs');
    if (catBar) {
      catBar.hidden = ui.paletteTab !== 'available';
      for (const cBtn of catBar.querySelectorAll('[data-bp-cat]')) {
        cBtn.classList.toggle('is-active', cBtn.dataset.bpCat === ui.paletteCat);
      }
    }

    if (ui.paletteTab === 'relics') {
      const { meta } = state();
      const relics = (gameData.arkOsData && gameData.arkOsData.eraRelics) || [];
      const unlockedSet = new Set(meta.unlockedEraRelics || []);
      const equippedSet = new Set(meta.equippedEraRelics || []);
      const html = [
        `<div class="drift-meter">世界線偏移度：${num(run.worldlineDrift)} / 3（達 3 次觸發 ARK-OS 悖論警告）<br>已攜帶遺物：${equippedSet.size} / 3</div>`,
        '<div class="palette-group-title palette-group-title--gold">超時代遺物共鳴槽（跨周目保留）</div>',
      ];
      for (const r of relics) {
        const unlocked = unlockedSet.has(r.id);
        const equipped = equippedSet.has(r.id);
        html.push(`
          <div class="relic-card${equipped ? ' is-equipped' : unlocked ? '' : ' is-locked'}">
            <div style="font-weight:700;">${unlocked ? '⏳' : '🔒'} ${esc(r.name)}</div>
            <div style="color:var(--ink-soft);font-size:11px;">標籤：<code>${esc(r.eraTag)}</code>${r.desc ? ` · ${esc(r.desc)}` : ''}</div>
            ${
              unlocked
                ? `<button class="px-btn px-btn--tiny ${equipped ? 'px-btn--danger' : 'px-btn--accent'}" type="button" data-toggle-relic="${esc(r.id)}">${equipped ? '卸下遺物' : '攜帶至時間背包'}</button>`
                : '<div style="font-size:11px;color:#7a6c5a;">完成對應歷史浪潮事件即可永久收錄</div>'
            }
          </div>
        `);
      }
      palette.innerHTML = html.join('');
      for (const btn of palette.querySelectorAll('[data-toggle-relic]')) {
        btn.addEventListener('click', () => {
          const res = actions.toggleEquipEraRelic(btn.dataset.toggleRelic);
          if (!res.ok) toast(res.reason || '操作失敗', 'error');
          else {
            playSfx('gold_foil');
            toast(res.equipped ? '已攜帶超時代遺物！早年歷史事件將解鎖免檢定第 3 選項。' : '已卸下超時代遺物。', 'gold');
          }
          renderBackpackModal();
        });
      }
      return;
    }

    if (ui.paletteTab === 'tree') {
      const unlockables = (gameData.activities || []).filter((a) => !a.isMandatory && a.unlock);
      const groups = Object.keys(TREE_GROUP_LABELS);
      const html = [];
      for (const grp of groups) {
        const list = unlockables.filter((a) => (a.treeGroup || 'career') === grp);
        if (list.length === 0) continue;
        html.push(`<div class="palette-group-title">${TREE_GROUP_LABELS[grp]}</div>`);
        for (const act of list) {
          const { mode, st, parentName } = getFogState(act);
          if (mode === 'fog') {
            html.push(`
              <div class="tree-card is-fog">
                <div class="tree-card__title">？？？ 未知技能（第 ${act.tier || 2} 階）</div>
                <div class="tree-card__desc">迷霧尚未散去：需先解鎖前置「${esc(parentName)}」</div>
              </div>
            `);
            continue;
          }
          const color = act.color || '#4a90e2';
          const actIcon = resolveActivityIcon(act, gameData.assetsManifest);
          const prefInfo = formatPrefBadgeInfo(run, { activityId: act.id }, act);
          html.push(`
            <div class="tree-card${st.unlocked ? ' is-unlocked' : st.canUnlock ? ' is-ready' : ''}">
              <div class="tree-card__head">
                ${actIcon ? `<img class="palette-item__icon" src="${esc(actIcon)}" alt="" loading="lazy">` : ''}
                ${miniShapeHtml(act.shape, color, 'palette-item__shape')}
                <div>
                  <div class="tree-card__title">${esc(act.name)} ${prefInfo.pillHtml} ${act.coOpWithFriend ? '<span class="co-op-badge">🤝共玩</span>' : ''} ${st.discoveredInPastRun && !st.unlocked ? '<span class="past-life-badge">✦ 前世記憶免前置7折</span>' : ''}</div>
                  <div class="tree-card__desc">${esc(act.unlock.desc || '')}</div>
                </div>
              </div>
              ${
                st.unlocked
                  ? '<div style="color:#1f7a43;font-weight:700;">✓ 已解鎖（切換到「可用方塊」即可放置）</div>'
                  : `
                    ${renderUnlockChecklistHtml(st)}
                    <button class="px-btn px-btn--tiny ${st.canUnlock ? 'px-btn--accent' : ''}" type="button" data-unlock-act="${esc(act.id)}" ${st.canUnlock ? '' : 'disabled'}>
                      ${renderUnlockBtnLabel(st)}
                    </button>
                  `
              }
            </div>
          `);
        }
      }
      palette.innerHTML = html.join('');
      for (const btn of palette.querySelectorAll('[data-unlock-act]')) {
        btn.addEventListener('click', () => {
          const res = actions.unlockActivity(btn.dataset.unlockAct);
          if (!res.ok) {
            toast(res.reason || '無法解鎖', 'error');
            return;
          }
          toast('解鎖成功！已加入「可用方塊」清單。', 'success');
          refreshMainView();
          renderBackpackModal();
        });
      }
      return;
    }

    const activities = (gameData.activities || []).filter(
      (a) => !a.isMandatory && isActMatchingAgeStage(a, run) && actions.getActivityUnlockStatus(a.id).unlocked
    );
    const metNpcs = (gameData.npcs || []).filter((n) => {
      const st = run.npcState && run.npcState[n.id];
      return st && st.met && !st.deceased && (n.deadlineAge === undefined || num(run.age) <= num(n.deadlineAge));
    });

    const cat = ui.paletteCat || 'all';
    const needRestNow = num(run.energy, 100) < 60 || num(run.health, 100) < 60 || num(run.mood, 80) < 50;
    const scoreActivityRec = (act) => {
      const pref = getBlockPreferenceEffect(run, { activityId: act.id }, act);
      let s = 0;
      if (pref.status === 'love') s += 40;
      if (pref.status === 'dislike') s -= 30;
      if (act.isRestOrLeisure) s += needRestNow ? 50 : 12;
      if (num(act.cost?.money) > num(run.money)) s -= 100;
      const effSkills = Object.values(act.effects?.skills || {}).reduce((a, b) => a + num(b), 0);
      s += effSkills * 3 + (num(act.effects?.money) > 0 ? 8 : 0);
      return s;
    };
    const recommendedIds = new Set();
    const sortedRec = [...activities].sort((a, b) => scoreActivityRec(b) - scoreActivityRec(a));
    const recRest = sortedRec.find((a) => classifyActivityPaletteGroup(a) === 'rest');
    if (recRest) recommendedIds.add(recRest.id);
    for (const a of sortedRec) {
      if (recommendedIds.size >= 4) break;
      recommendedIds.add(a.id);
    }

    const items = [];

    const childBlocks = typeof actions.getChildCompanionBlockDefs === 'function' ? actions.getChildCompanionBlockDefs() : [];

    /* 「全部」以外的分頁各自沿用既有清單；「親友」「專項」改由以下旗標控制 */
    const showActivities = cat === 'recommended' || cat === 'growth' || cat === 'rest';
    const showNpcs = cat === 'recommended' || cat === 'npc';
    const showSpecial = cat === 'special';

    const portInfoOf = (kind, id, rot = 0) =>
      typeof actions.getBlockPortInfo === 'function'
        ? actions.getBlockPortInfo(kind, id, rot)
        : { rotatedPorts: {}, maxCompanions: 0 };

    const rotBtnHtml = (rotatable) =>
      rotatable === false
        ? ''
        : '<span class="palette-item__rot" role="button" tabindex="0" data-rot-btn="1" title="點此旋轉 90°（再直接拖出）">↻</span>';

    const cellCountOf = (shape) => (shape || [[1]]).flat().filter((v) => v === 1).length;

    /* 活動方塊：底色一律用「該分類的插頭色」，做到同分類＝同顏色；卡片內建 ↻ 原地旋轉 */
    const activityItemHtml = (act, isRec) => {
      const rot = getPaletteRotation('activity', act.id);
      const basePortInfo = portInfoOf('activity', act.id, 0);
      const pInfo = rot === 0 ? basePortInfo : portInfoOf('activity', act.id, rot);
      const rotShape = actions.rotateShape(act.shape, rot);
      const catKey = resolveActivityPortCategory(act, basePortInfo);
      const meta = PORT_CATEGORY_META[catKey] || PORT_CATEGORY_META.rest;
      const actIcon = resolveActivityIcon(act, gameData.assetsManifest);
      const pTags = formatPortTagsHtml(pInfo.rotatedPorts, pInfo.maxCompanions, false);
      const prefInfo = formatPrefBadgeInfo(run, { activityId: act.id }, act);
      const plainEff = buildPlainEffectSummary(act);
      const itemTitle = `${act.name}（${plainEff}）${prefInfo.tooltip}`;
      const hover = hoverAttrStr({
        name: act.name,
        catLabel: meta.label,
        color: meta.color,
        cells: cellCountOf(act.shape),
        cost: formatCostText(act.cost),
        effect: plainEff,
        ports: pTags,
        extra: prefInfo.tooltip,
      });
      return `
        <button class="palette-item${isRec ? ' palette-item--rec' : ''}" type="button" data-kind="activity" data-id="${esc(act.id)}" data-cat="${catKey}" data-rot="${rot}" title="${esc(itemTitle)}" ${hover}>
          <div class="palette-item__top">
            ${miniShapeHtml(rotShape, meta.color, 'palette-item__shape', pInfo.rotatedPorts)}
            ${actIcon ? `<img class="palette-item__icon" src="${esc(actIcon)}" alt="" loading="lazy">` : ''}
            ${rotBtnHtml(act.rotatable !== false)}
          </div>
          <div class="palette-item__body">
            <div class="palette-item__name">${esc(act.name)} ${isRec ? '<span class="rec-mini-badge">⭐</span>' : ''}${prefInfo.pillHtml}</div>
            <div class="palette-item__effect">${esc(plainEff)}</div>
            ${pTags ? `<div class="port-tag-row">${pTags}</div>` : ''}
          </div>
        </button>
      `;
    };

    /* 摯友方塊：底色＝該摯友自己的插頭色；卡片內建 ↻ 原地旋轉 */
    const npcItemHtml = (npc) => {
      const def = getLiveNpcBlockDef(npc);
      if (!def) return '';
      const rot = getPaletteRotation('npc', npc.id);
      const portrait = resolveNpcPortrait(npc, run.age, 'normal', gameData.assetsManifest);
      const basePortInfo = portInfoOf('npc', npc.id, 0);
      const pInfo = rot === 0 ? basePortInfo : portInfoOf('npc', npc.id, rot);
      const rotShape = actions.rotateShape(def.shape, rot);
      const color = (PORT_CATEGORY_META[resolvePortCategoryFromPorts(basePortInfo.rotatedPorts)] || PORT_CATEGORY_META.rest).color;
      const pTags = formatPortTagsHtml(pInfo.rotatedPorts, null, true);
      const cellCount = cellCountOf(def.shape);
      const affNow = Math.round(num(run.npcState?.[npc.id]?.affection));
      const attInfo = typeof actions.getNpcAttachmentInfo === 'function' ? actions.getNpcAttachmentInfo(npc.id) : null;
      const relPill = def.relationTag === 'spouse'
        ? '<span class="romance-stage-pill romance-stage-pill--married">💍配偶</span>'
        : def.relationTag === 'secret_partner'
          ? `<span class="romance-stage-pill romance-stage-pill--secret">${def.hasAllocatedEstate ? '🏡私邸減格' : '🥂紅顏6格'}</span>`
          : def.relationTag === 'lover'
            ? `<span class="lover-badge">💕${attInfo ? esc(attInfo.label) : '戀人'}</span>`
            : '';
      const hover = hoverAttrStr({
        name: def.name,
        catLabel: '親友陪伴',
        color,
        cells: cellCount,
        cost: formatCostText(def.cost),
        effect: `好感 ${affNow} · ${cellCount} 格`,
        ports: pTags,
        extra: '貼在同色活動插頭旁即接通光橋，雙倍成長並提升好感',
      });
      return `
        <button class="palette-item" type="button" data-kind="npc" data-id="${esc(npc.id)}" data-cat="npc" data-rot="${rot}" ${hover}>
          <div class="palette-item__top">
            ${miniShapeHtml(rotShape, color, 'palette-item__shape', pInfo.rotatedPorts)}
            ${portrait ? `<img class="palette-item__avatar" src="${esc(portrait)}" alt="${esc(npc.name)}" loading="lazy">` : ''}
            ${rotBtnHtml(def.rotatable !== false)}
          </div>
          <div class="palette-item__body">
            <div class="palette-item__name">${esc(def.name)} ${def.isGolden ? '<span class="gold-badge">金色</span>' : ''} ${relPill}</div>
            <div class="palette-item__effect">💗 好感 ${affNow} · ${cellCount}格</div>
            ${pTags ? `<div class="port-tag-row">${pTags}</div>` : ''}
          </div>
        </button>
      `;
    };

    const childItemHtml = (cDef) => {
      const rot = getPaletteRotation('child', cDef.childId);
      const pInfo = portInfoOf('child', cDef.childId, rot);
      const rotShape = actions.rotateShape(cDef.shape, rot);
      const pTags = formatPortTagsHtml(pInfo.rotatedPorts, null, true);
      const cCells = cellCountOf(cDef.shape);
      const hover = hoverAttrStr({
        name: cDef.name,
        catLabel: '親子陪伴',
        color: cDef.color,
        cells: cCells,
        cost: formatCostText(cDef.cost),
        effect: `${cCells} 格 · ${cDef.age} 歲 · 四邊萬用接口`,
        ports: pTags,
      });
      return `
        <button class="palette-item" type="button" data-kind="child" data-id="${esc(cDef.childId)}" data-cat="npc" data-rot="${rot}" ${hover}>
          <div class="palette-item__top">
            ${miniShapeHtml(rotShape, cDef.color, 'palette-item__shape', pInfo.rotatedPorts)}
            ${rotBtnHtml(true)}
          </div>
          <div class="palette-item__body">
            <div class="palette-item__name">${esc(cDef.name)} ${cDef.nannyOutsourced ? '<span class="px-tag">👩‍🍼縮格</span>' : '<span class="px-tag px-tag--gold">親陪</span>'}</div>
            <div class="palette-item__effect">${cCells}格 · ${esc(cDef.age)}歲 · 萬用接口</div>
            ${pTags ? `<div class="port-tag-row">${pTags}</div>` : ''}
          </div>
        </button>
      `;
    };

    /* 親友／親子陪伴方塊區塊（摯友依好感由高至低排列） */
    const buildNpcSectionHtml = (topOnly) => {
      const out = [];
      const npcPool = topOnly
        ? [...metNpcs].sort((a, b) => num(run.npcState?.[b.id]?.affection) - num(run.npcState?.[a.id]?.affection)).slice(0, 3)
        : metNpcs;
      if (npcPool.length > 0) {
        out.push(
          `<div class="palette-group-title palette-group-title--gold">${topOnly ? '👥 推薦同行摯友（貼在同色插頭旁可雙倍成長）' : 'NPC 陪伴方塊（靠在活動同色插頭旁接通）'}</div>`
        );
        for (const npc of npcPool) out.push(npcItemHtml(npc));
      }
      if (childBlocks.length > 0) {
        out.push('<div class="palette-group-title palette-group-title--gold">👶 親子陪伴方塊（0–12 歲）</div>');
        for (const cDef of childBlocks) out.push(childItemHtml(cDef));
      }
      return out;
    };

    /* 專項事業區塊（企業經營／破億財富治理／傳世藍圖） */
    const buildSpecialSectionHtml = () => {
      const out = [];
      const compBlock = typeof actions.getCompanyBackpackBlockDef === 'function' ? actions.getCompanyBackpackBlockDef() : null;
      if (compBlock) {
        const rot = getPaletteRotation('activity', 'company_block_hq');
        const pInfo = portInfoOf('activity', 'company_block_hq', rot);
        const rotShape = actions.rotateShape(compBlock.shape, rot);
        const pTags = formatPortTagsHtml(pInfo.rotatedPorts, pInfo.maxCompanions, false);
        const cCells = cellCountOf(compBlock.shape);
        out.push('<div class="palette-group-title palette-group-title--gold">🏢 個人企業經營方塊</div>');
        out.push(`
          <button class="palette-item" type="button" data-kind="activity" data-id="company_block_hq" data-cat="special" data-rot="${rot}" ${hoverAttrStr({
            name: compBlock.name,
            catLabel: '專項事業',
            color: compBlock.color,
            cells: cCells,
            cost: formatCostText(compBlock.cost),
            effect: `${cCells}格 · 成長 +32%`,
            ports: pTags,
          })}>
            <div class="palette-item__top">
              ${miniShapeHtml(rotShape, compBlock.color, 'palette-item__shape', pInfo.rotatedPorts)}
              ${rotBtnHtml(true)}
            </div>
            <div class="palette-item__body">
              <div class="palette-item__name">${esc(compBlock.name)} <span class="px-tag px-tag--gold">${esc(compBlock.stageLabel)}</span></div>
              <div class="palette-item__effect">${cCells}格 · 成長 +32%</div>
              ${pTags ? `<div class="port-tag-row">${pTags}</div>` : ''}
            </div>
          </button>
        `);
      }

      const wealthGovBlock = typeof actions.getWealthGovernanceBlockDef === 'function' ? actions.getWealthGovernanceBlockDef() : null;
      if (wealthGovBlock) {
        const govProf = typeof actions.getHighWealthGovernance === 'function' ? actions.getHighWealthGovernance() : null;
        const rot = getPaletteRotation('activity', 'wealth_gov_block');
        const gInfo = portInfoOf('activity', 'wealth_gov_block', rot);
        const rotShape = actions.rotateShape(wealthGovBlock.shape, rot);
        const gTags = formatPortTagsHtml(gInfo.rotatedPorts, gInfo.maxCompanions, false);
        const gCells = cellCountOf(wealthGovBlock.shape);
        const carryTag = govProf && govProf.carryPct > 0 ? `幕僚分潤 ${govProf.carryPct}%` : '純親管 0% 抽成';
        out.push('<div class="palette-group-title palette-group-title--gold">⚖️ 破億高資產財富治理</div>');
        out.push(`
          <button class="palette-item" type="button" data-kind="activity" data-id="wealth_gov_block" data-cat="special" data-rot="${rot}" ${hoverAttrStr({
            name: wealthGovBlock.name,
            catLabel: '專項事業',
            color: wealthGovBlock.color,
            cells: gCells,
            cost: formatCostText(wealthGovBlock.cost),
            effect: `${gCells}格 · ${carryTag}`,
            ports: gTags,
          })}>
            <div class="palette-item__top">
              ${miniShapeHtml(rotShape, wealthGovBlock.color, 'palette-item__shape', gInfo.rotatedPorts)}
              ${rotBtnHtml(true)}
            </div>
            <div class="palette-item__body">
              <div class="palette-item__name">${esc(wealthGovBlock.name)} <span class="px-tag px-tag--gold">${esc(carryTag)}</span></div>
              <div class="palette-item__effect">${gCells}格 · 3–4 年翻倍</div>
              ${gTags ? `<div class="port-tag-row">${gTags}</div>` : ''}
            </div>
          </button>
        `);
      }

      const legacyBpSummary = typeof actions.getLegacyBlueprintsSummary === 'function' ? actions.getLegacyBlueprintsSummary() : null;
      if (legacyBpSummary && legacyBpSummary.unlocked) {
        const bpBlockDefs = typeof actions.getLegacyBlueprintBlockDefs === 'function' ? actions.getLegacyBlueprintBlockDefs() : [];
        const bpDefMap = new Map(bpBlockDefs.map((d) => [d.id, d]));
        out.push(
          `<div class="palette-group-title palette-group-title--gold">🏛️ 傳世藍圖（每局最多 ${legacyBpSummary.maxPerRun} 項 · 已用 ${legacyBpSummary.usedSlots}/${legacyBpSummary.maxPerRun}）</div>`
        );
        for (const bpDef of bpBlockDefs) {
          const rot = getPaletteRotation('activity', bpDef.id);
          const bpInfo = portInfoOf('activity', bpDef.id, rot);
          const rotShape = actions.rotateShape(bpDef.shape, rot);
          const bpTags = formatPortTagsHtml(bpInfo.rotatedPorts, bpInfo.maxCompanions, false);
          const bpCells = cellCountOf(bpDef.shape);
          const pct = Math.min(100, Math.round(num(bpDef.progress)));
          out.push(`
            <button class="palette-item" type="button" draggable="true" data-kind="activity" data-id="${esc(bpDef.id)}" data-cat="special" data-rot="${rot}" ${hoverAttrStr({
              name: bpDef.name,
              catLabel: '傳世藍圖',
              color: bpDef.color,
              cells: bpCells,
              cost: formatCostText(bpDef.cost),
              effect: `${bpCells}格 · 基礎 +12%/回，每連攜摯友 +3~4%`,
              ports: bpTags,
            })}>
              <div class="palette-item__top">
                ${miniShapeHtml(rotShape, bpDef.color, 'palette-item__shape', bpInfo.rotatedPorts)}
                ${rotBtnHtml(true)}
              </div>
              <div class="palette-item__body">
                <div class="palette-item__name">${esc(bpDef.name)} <span class="px-tag px-tag--gold">進行中</span></div>
                <div class="palette-item__effect">${bpCells}格 · +12%/回（${pct}%）</div>
                <div class="legacy-bp-bar"><div class="legacy-bp-bar__fill" style="width:${pct}%"></div></div>
                ${bpTags ? `<div class="port-tag-row">${bpTags}</div>` : ''}
              </div>
            </button>
          `);
        }
        for (const item of legacyBpSummary.items || []) {
          if (item.status === 'active' && bpDefMap.has(item.id)) continue;
          if (item.status === 'completed') {
            out.push(`
              <div class="legacy-bp-card is-completed">
                <div class="legacy-bp-card__head">
                  <span>${esc(item.icon)} ${esc(item.name)}</span>
                  <span class="gm-aura-badge">✨ 已落成銘刻</span>
                </div>
                <div class="legacy-bp-card__meta">於 ${item.completedAge} 歲竣工（匯聚 ${num(item.linkedCount)} 位摯友）· 終局輪迴記憶點 +65</div>
              </div>
            `);
          } else if (legacyBpSummary.remainingSlots > 0) {
            const costLabel = item.waived
              ? `憑 ${SKILL_LABELS[item.skill] || item.skill} Lv.${item.skillLevel} 免籌備金`
              : `籌備金 $${num(item.effectiveCost).toLocaleString('en-US')}（Lv.${item.freeSkillLevel} 免費）`;
            const canAfford = item.waived || num(run.money) >= num(item.effectiveCost);
            out.push(`
              <div class="legacy-bp-card">
                <div class="legacy-bp-card__head">
                  <span>${esc(item.icon)} ${esc(item.name)}</span>
                  <button class="px-btn px-btn--tiny px-btn--gold" type="button" data-start-legacy-bp="${esc(item.id)}" ${canAfford ? '' : 'disabled'}>立項啟動</button>
                </div>
                <div class="legacy-bp-card__meta">${esc(item.desc)}</div>
                <div class="legacy-bp-card__meta">${esc(costLabel)} · 完工世俗 +${num(item.rewardWorldly).toLocaleString('en-US')}、輪迴點 +65</div>
              </div>
            `);
          }
        }
      }
      return out;
    };

    if (cat === 'all') {
      /* 左欄專注活動與專項方塊（親友移至右欄專區）；單行極簡分類標頭＋緊湊 2 欄格，盡量免捲動一眼全覽 */
      const buckets = new Map();
      const pushTo = (key, html) => {
        if (!html) return;
        if (!buckets.has(key)) buckets.set(key, []);
        buckets.get(key).push(html);
      };
      for (const act of activities) {
        const pInfo = portInfoOf('activity', act.id, 0);
        pushTo(resolveActivityPortCategory(act, pInfo), activityItemHtml(act, recommendedIds.has(act.id)));
      }
      for (const html of buildSpecialSectionHtml()) pushTo('special', html);

      for (const key of PALETTE_CATEGORY_ORDER) {
        if (key === 'npc') continue;
        const list = buckets.get(key);
        if (!list || list.length === 0) continue;
        const meta = PORT_CATEGORY_META[key];
        const blockCount = list.reduce((acc, h) => acc + (h.match(/class="palette-item[\s"]/g) || []).length, 0);
        items.push(`
          <section class="palette-cat-panel is-open" data-cat-panel="${key}">
            <button class="palette-cat-panel__head" type="button" data-cat-toggle="${key}" title="${esc(meta.desc)}（點擊可收合／展開）">
              <span class="palette-cat-panel__chip" style="background:${meta.color}"></span>
              <span class="palette-cat-panel__icon">${meta.icon}</span>
              <span class="palette-cat-panel__name">${esc(meta.label)}</span>
              <span class="palette-cat-panel__short">${esc(meta.shortDesc || '')}</span>
              <span class="palette-cat-panel__count">${blockCount}</span>
            </button>
            <div class="palette-cat-panel__items palette-grid-2col">${list.join('')}</div>
          </section>
        `);
      }
    } else if (showActivities) {
      if (cat === 'recommended') {
        items.push('<div class="palette-group-title palette-group-title--gold">⭐ 本期最推薦（點 ↻ 旋轉後直接拖入）</div>');
        const recList = sortedRec.filter((a) => recommendedIds.has(a.id));
        for (const act of recList) {
          items.push(activityItemHtml(act, true));
        }
      } else {
        /* U4：切換單一分類時直接攤平 2 欄顯示全部方塊，免捲動一眼全覽 */
        const flatActs = activities
          .filter((a) => {
            const g = classifyActivityPaletteGroup(a);
            if (cat === 'growth') return g === 'growth';
            if (cat === 'rest') return g === 'rest';
            return true;
          })
          .sort((a, b) => (recommendedIds.has(b.id) ? 1 : 0) - (recommendedIds.has(a.id) ? 1 : 0));
        for (const act of flatActs) {
          items.push(activityItemHtml(act, recommendedIds.has(act.id)));
        }
      }
    }

    if (showSpecial && cat !== 'all') {
      for (const html of buildSpecialSectionHtml()) items.push(html);
    }

    if (items.length === 0) {
      items.push(
        `<div class="palette-empty-tip">${
          cat === 'special'
            ? '專項大事（企業經營、破億財富治理、50+ 歲傳世藍圖）將於創業、資產破億或 50 歲後解鎖。'
            : cat === 'npc'
              ? '目前尚無可同行夥伴，隨年齡與經歷推進將於各階段結識 64 位人物！'
              : '此分類暫無可用方塊，請切換其他分類或前往「🔒 技能樹解鎖」。'
        }</div>`
      );
    }

    palette.innerHTML = cat === 'all' ? items.join('') : `<div class="palette-grid-2col">${items.join('')}</div>`;

    for (const startBtn of palette.querySelectorAll('[data-start-legacy-bp]')) {
      startBtn.addEventListener('click', () => {
        if (typeof actions.startLegacyBlueprint !== 'function') return;
        const bpId = startBtn.dataset.startLegacyBp;
        const res = actions.startLegacyBlueprint(bpId);
        if (!res || !res.ok) {
          toast(res?.reason || '立項失敗', 'error');
          return;
        }
        playSfx('achievement');
        toast(`🏛️ 傳世藍圖「${res.blueprint.name}」正式立項！請將藍圖方塊排入時間背包推進工程。`, 'gold');
        renderBackpackModal();
        refreshMainView();
      });
    }

    const triggerCardRotate = (cardBtn) => {
      const kind = cardBtn.dataset.kind;
      const id = cardBtn.dataset.id;
      if (!kind || !id) return;
      const nextRot = (getPaletteRotation(kind, id) + 1) % 4;
      setPaletteRotation(kind, id, nextRot);
      syncPaletteCardVisual(kind, id);
      ui.manualRotatedKeys.add(`${kind}:${id}`);
      const brush = buildBrushFromPaletteBtn(cardBtn);
      if (brush) selectBrush(brush, { keepManual: true });
      playSfx('block_rotate');
    };

    for (const btn of palette.querySelectorAll('.palette-item')) {
      const rotEl = btn.querySelector('[data-rot-btn]');
      if (rotEl) {
        rotEl.addEventListener('pointerdown', (e) => {
          e.stopPropagation();
        });
        rotEl.addEventListener('click', (e) => {
          e.stopPropagation();
          e.preventDefault();
          triggerCardRotate(btn);
        });
        rotEl.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.stopPropagation();
            e.preventDefault();
            triggerCardRotate(btn);
          }
        });
      }
      btn.addEventListener('click', (e) => {
        if (e.target && e.target.closest && e.target.closest('[data-rot-btn]')) return;
        if (isListScheduleMode()) {
          handleListModePaletteClick(btn);
          return;
        }
        if (bpPointerDnd && bpPointerDnd.shouldSuppressClick()) return;
        selectBrush(buildBrushFromPaletteBtn(btn));
      });
      if (bpPointerDnd && !isListScheduleMode()) {
        bpPointerDnd.bindPaletteItem(btn);
      }
    }

    /* 分類抽屜：點標題可收合／展開（像手遊的分類面板） */
    for (const toggle of palette.querySelectorAll('[data-cat-toggle]')) {
      toggle.addEventListener('click', () => {
        const panel = toggle.closest('.palette-cat-panel');
        if (!panel) return;
        panel.classList.toggle('is-open');
        playSfx('click');
      });
    }

    /* Mouse over 方塊即顯示該方塊屬性卡（讀 data-hover-* 組卡） */
    bindPaletteHoverCards(palette);

    renderPaletteSelection();
  }

  /** 右欄親友方塊專區：顯示已結識親友／親子方塊、關係狀態、好感進度與可借詞條（直接可拖入與 ↻ 旋轉） */
  function renderBackpackNpcPanel() {
    const listEl = document.getElementById('backpack-npc-list');
    const countEl = document.getElementById('bp-npc-count');
    const filterBar = document.getElementById('bp-npc-filter-bar');
    if (!listEl) return;
    const { run } = state();
    const filter = ui.bpNpcFilter || 'all';

    if (filterBar) {
      for (const fBtn of filterBar.querySelectorAll('[data-bp-npc-filter]')) {
        fBtn.classList.toggle('is-active', fBtn.dataset.bpNpcFilter === filter);
      }
    }

    const portInfoOf = (kind, id, rot = 0) =>
      typeof actions.getBlockPortInfo === 'function'
        ? actions.getBlockPortInfo(kind, id, rot)
        : { rotatedPorts: {}, maxCompanions: 0 };
    const cellCountOf = (shape) => (Array.isArray(shape) ? shape.flat().filter((v) => v === 1).length : 1);
    const rotBtnHtml = (canRot) =>
      canRot
        ? '<span class="palette-item__rot" role="button" tabindex="0" data-rot-btn="1" title="旋轉 90°（或按 R 鍵）" aria-label="旋轉方塊 90 度">↻</span>'
        : '';

    const borrowedSet = new Set(Array.isArray(run.borrowedNpcIds) ? run.borrowedNpcIds : []);
    const metNpcs = (gameData.npcs || [])
      .filter((n) => {
        const st = run.npcState?.[n.id];
        return st && st.met && !st.deceased;
      })
      .sort((a, b) => num(run.npcState?.[b.id]?.affection) - num(run.npcState?.[a.id]?.affection));

    const childBlocks = typeof actions.getChildCompanionBlockDefs === 'function'
      ? actions.getChildCompanionBlockDefs()
      : [];

    const resolveNpcTraitView = (npc, aff) => {
      const tiers = Array.isArray(npc.borrowTraits) && npc.borrowTraits.length > 0
        ? npc.borrowTraits
        : npc.borrowTrait
          ? [npc.borrowTrait]
          : [];
      if (tiers.length === 0) return null;
      const sorted = [...tiers].sort((a, b) => num(a.minAffection, 30) - num(b.minAffection, 30));
      let activeTier = null;
      let activeIdx = -1;
      for (let i = 0; i < sorted.length; i += 1) {
        if (aff >= num(sorted[i].minAffection, 30)) {
          activeTier = sorted[i];
          activeIdx = i;
        }
      }
      const nextTier = sorted.find((t) => aff < num(t.minAffection, 30)) || null;
      return { activeTier, activeIdx, nextTier, totalTiers: sorted.length, isBorrowed: borrowedSet.has(npc.id) };
    };

    const filteredNpcs = metNpcs.filter((npc) => {
      const st = run.npcState?.[npc.id] || {};
      const aff = Math.round(num(st.affection));
      const def = getLiveNpcBlockDef(npc);
      if (filter === 'lover') {
        return st.relationship === 'lover' || def?.relationTag === 'lover' || def?.relationTag === 'spouse' || def?.relationTag === 'secret_partner';
      }
      if (filter === 'trait') {
        const tv = resolveNpcTraitView(npc, aff);
        return Boolean(tv && tv.activeTier);
      }
      return true;
    });

    if (countEl) {
      countEl.textContent = `${metNpcs.length + childBlocks.length} 位`;
    }

    const inviteDefs = typeof actions.getNpcInviteBlockDefs === 'function' ? actions.getNpcInviteBlockDefs() : [];
    if (inviteDefs.length > 0 && onboardingUI && typeof onboardingUI.showContextTip === 'function') {
      const bpEl = document.getElementById('modal-backpack');
      if (bpEl && !bpEl.hidden) onboardingUI.showContextTip('npc_invite_block');
    }
    const inviteSectionHtml = inviteDefs.length > 0
      ? `
        <section class="bp-invite-section" aria-label="限時即時邀約方塊">
          <div class="bp-invite-section__head">💌 限時即時事件方塊（先放親友塊解鎖）</div>
          ${inviteDefs.map((inv) => {
            const rot = getPaletteRotation('activity', inv.id);
            const rotShape = actions.rotateShape(inv.shape, rot);
            const kindBadge = inv.kind === 'low_point' ? '🌧️ 低潮求助' : '✨ 主動邀約';
            const cells = cellCountOf(inv.shape);
            if (inv.invitePlaced) {
              return `
                <div class="bp-invite-card is-placed">
                  <div class="bp-invite-card__head">
                    <strong>${esc(inv.name)}</strong>
                    <span class="px-tag px-tag--gold">✅ 本回結算觸發</span>
                  </div>
                  <div class="bp-invite-card__meta">${kindBadge} · ${esc(inv.npcName)} · ⏳ 剩 ${inv.remainingTurns} 回合</div>
                </div>
              `;
            }
            if (!inv.companionPlaced) {
              return `
                <div class="bp-invite-card is-locked" title="請先將「${esc(inv.npcName)}」的陪伴方塊放入棋盤，即可解鎖此限時事件方塊！">
                  <div class="bp-invite-card__head">
                    <strong>🔒 ${esc(inv.name)}</strong>
                    <span class="px-tag">⏳ 剩 ${inv.remainingTurns} 回合</span>
                  </div>
                  <div class="bp-invite-card__teaser">${esc(inv.teaser)}</div>
                  <div class="bp-invite-card__gate">需先將「${esc(inv.npcName)}」拖入棋盤才解鎖</div>
                </div>
              `;
            }
            const hover = hoverAttrStr({
              name: inv.name,
              catLabel: kindBadge,
              color: inv.color,
              cells,
              cost: formatCostText(inv.cost),
              effect: `與「${inv.npcName}」同時在場即觸發專屬事件`,
              extra: inv.teaser,
            });
            return `
              <button class="palette-item bp-invite-card is-unlocked" type="button" data-kind="activity" data-id="${esc(inv.id)}" data-cat="special" data-rot="${rot}" ${hover}>
                <div class="bp-npc-card__row">
                  <div class="bp-npc-card__info">
                    <div class="bp-invite-card__head">
                      <strong>💌 ${esc(inv.name)}</strong>
                      <span class="px-tag px-tag--gold">⏳ 剩 ${inv.remainingTurns} 回合</span>
                    </div>
                    <div class="bp-invite-card__teaser">${esc(inv.teaser)}</div>
                    <div class="bp-invite-card__ready">✨ 已解鎖！拖入棋盤即觸發專屬劇情</div>
                  </div>
                  <div class="bp-npc-card__right">
                    ${miniShapeHtml(rotShape, inv.color, 'palette-item__shape', {})}
                    ${rotBtnHtml(true)}
                  </div>
                </div>
              </button>
            `;
          }).join('')}
        </section>
      `
      : '';

    const cards = [];
    for (const npc of filteredNpcs) {
      const def = getLiveNpcBlockDef(npc);
      if (!def) continue;
      const rot = getPaletteRotation('npc', npc.id);
      const portrait = resolveNpcPortrait(npc, run.age, 'normal', gameData.assetsManifest);
      const basePortInfo = portInfoOf('npc', npc.id, 0);
      const pInfo = rot === 0 ? basePortInfo : portInfoOf('npc', npc.id, rot);
      const rotShape = actions.rotateShape(def.shape, rot);
      const color = (PORT_CATEGORY_META[resolvePortCategoryFromPorts(basePortInfo.rotatedPorts)] || PORT_CATEGORY_META.rest).color;
      const pTags = formatPortTagsHtml(pInfo.rotatedPorts, null, true);
      const cellCount = cellCountOf(def.shape);
      const st = run.npcState?.[npc.id] || {};
      const affNow = Math.round(num(st.affection));
      const pct = Math.max(0, Math.min(100, affNow));
      const attInfo = typeof actions.getNpcAttachmentInfo === 'function' ? actions.getNpcAttachmentInfo(npc.id) : null;
      const relPill = def.relationTag === 'spouse'
        ? '<span class="romance-stage-pill romance-stage-pill--married">💍配偶</span>'
        : def.relationTag === 'secret_partner'
          ? `<span class="romance-stage-pill romance-stage-pill--secret">${def.hasAllocatedEstate ? '🏡私邸' : '🥂紅顏'}</span>`
          : def.relationTag === 'lover' || st.relationship === 'lover'
            ? `<span class="lover-badge">💕${attInfo ? esc(attInfo.label) : '情侶'}</span>`
            : '<span class="bp-npc-rel-pill">🤝朋友</span>';

      const tv = resolveNpcTraitView(npc, affNow);
      let traitRowHtml = '<div class="bp-npc-trait bp-npc-trait--none">尚無可借詞條</div>';
      if (tv) {
        if (tv.activeTier) {
          const tName = tv.activeTier.name || tv.activeTier.label || '專屬詞條';
          const tLv = tv.totalTiers > 1 ? `Lv.${tv.activeIdx + 1} ` : '';
          const tDesc = tv.activeTier.desc || tv.activeTier.summary || '';
          traitRowHtml = `
            <div class="bp-npc-trait${tv.isBorrowed ? ' is-borrowed' : ' is-ready'}" title="${esc(tDesc)}">
              <span class="bp-npc-trait__label">✨ ${tLv}${esc(tName)}</span>
              <span class="bp-npc-trait__btn" role="button" tabindex="0" data-bp-borrow-npc="${esc(npc.id)}">${tv.isBorrowed ? '✓ 已借' : '借用'}</span>
            </div>
          `;
        } else if (tv.nextTier) {
          const nextName = tv.nextTier.name || tv.nextTier.label || '詞條';
          const needAff = num(tv.nextTier.minAffection, 30);
          traitRowHtml = `<div class="bp-npc-trait bp-npc-trait--locked" title="好感達 ${needAff}% 解鎖「${esc(nextName)}」">🔒 好感 ${needAff}% 解鎖「${esc(nextName)}」</div>`;
        }
      }

      const hover = hoverAttrStr({
        name: def.name,
        catLabel: '親友陪伴',
        color,
        cells: cellCount,
        cost: formatCostText(def.cost),
        effect: `好感 ${affNow}% · ${cellCount} 格`,
        ports: pTags,
        extra: tv && tv.activeTier ? `可借詞條：${tv.activeTier.name || ''}（${tv.activeTier.desc || ''}）` : '貼在同色活動插頭旁即接通光橋，雙倍成長並提升好感',
      });

      const mems = Array.isArray(st.sharedMemories) ? st.sharedMemories : [];
      const latestMem = mems.length > 0 ? mems[mems.length - 1] : null;
      const memHtml = latestMem
        ? `<div class="bp-npc-memory" title="共 ${mems.length} 段共同回憶">📖 ${latestMem.age}歲 · ${esc(latestMem.tag)}</div>`
        : '';

      cards.push(`
        <button class="palette-item bp-npc-card" type="button" data-kind="npc" data-id="${esc(npc.id)}" data-cat="npc" data-rot="${rot}" ${hover}>
          <div class="bp-npc-card__row">
            <div class="bp-npc-card__left">
              ${portrait ? `<img class="palette-item__avatar bp-npc-card__avatar" src="${esc(portrait)}" alt="${esc(npc.name)}" loading="lazy">` : '<span class="bp-npc-card__avatar bp-npc-card__avatar--empty"></span>'}
              <div class="bp-npc-card__info">
                <div class="palette-item__name">${esc(def.name)} ${def.isGolden ? '<span class="gold-badge">金</span>' : ''} ${relPill}</div>
                <div class="bp-npc-card__aff">
                  <span class="bp-npc-card__aff-bar"><span style="width:${pct}%;background:${esc(color)}"></span></span>
                  <span class="bp-npc-card__aff-num">💗${affNow} · ${cellCount}格</span>
                </div>
              </div>
            </div>
            <div class="bp-npc-card__right">
              ${miniShapeHtml(rotShape, color, 'palette-item__shape', pInfo.rotatedPorts)}
              ${rotBtnHtml(def.rotatable !== false)}
            </div>
          </div>
          ${pTags ? `<div class="port-tag-row">${pTags}</div>` : ''}
          ${traitRowHtml}
          ${memHtml}
        </button>
      `);
    }

    if (filter === 'all' && childBlocks.length > 0) {
      for (const cDef of childBlocks) {
        const rot = getPaletteRotation('child', cDef.childId);
        const pInfo = portInfoOf('child', cDef.childId, rot);
        const rotShape = actions.rotateShape(cDef.shape, rot);
        const pTags = formatPortTagsHtml(pInfo.rotatedPorts, null, true);
        const cCells = cellCountOf(cDef.shape);
        const hover = hoverAttrStr({
          name: cDef.name,
          catLabel: '親子陪伴',
          color: cDef.color,
          cells: cCells,
          cost: formatCostText(cDef.cost),
          effect: `${cCells} 格 · ${cDef.age} 歲 · 四邊萬用接口`,
          ports: pTags,
        });
        cards.push(`
          <button class="palette-item bp-npc-card" type="button" data-kind="child" data-id="${esc(cDef.childId)}" data-cat="npc" data-rot="${rot}" ${hover}>
            <div class="bp-npc-card__row">
              <div class="bp-npc-card__left">
                <span class="bp-npc-card__avatar bp-npc-card__avatar--child">👶</span>
                <div class="bp-npc-card__info">
                  <div class="palette-item__name">${esc(cDef.name)} ${cDef.nannyOutsourced ? '<span class="px-tag">👩‍🍼縮格</span>' : '<span class="px-tag px-tag--gold">親陪</span>'}</div>
                  <div class="bp-npc-card__aff-num">${cCells}格 · ${esc(cDef.age)}歲 · 萬用接口</div>
                </div>
              </div>
              <div class="bp-npc-card__right">
                ${miniShapeHtml(rotShape, cDef.color, 'palette-item__shape', pInfo.rotatedPorts)}
                ${rotBtnHtml(true)}
              </div>
            </div>
            ${pTags ? `<div class="port-tag-row">${pTags}</div>` : ''}
          </button>
        `);
      }
    }

    if (cards.length === 0 && !inviteSectionHtml) {
      listEl.innerHTML = `<div class="palette-empty-tip">${
        filter === 'lover'
          ? '目前尚無戀人／配偶。在「電話簿」提升好感並告白即可成為情侶。'
          : filter === 'trait'
            ? '尚無已解鎖可借詞條的親友（好感達 30% 起逐步解鎖 3 階詞條）。'
            : '尚未結識任何親友。推進至 6.5 歲上學或外出社交即可認識夥伴，拖進棋盤與活動對齊插頭即可雙倍成長！'
      }</div>`;
      return;
    }

    listEl.innerHTML = `${inviteSectionHtml}<div class="bp-npc-cards">${cards.join('')}</div>`;

    const triggerCardRotate = (cardBtn) => {
      const kind = cardBtn.dataset.kind;
      const id = cardBtn.dataset.id;
      if (!kind || !id) return;
      const nextRot = (getPaletteRotation(kind, id) + 1) % 4;
      setPaletteRotation(kind, id, nextRot);
      syncPaletteCardVisual(kind, id);
      ui.manualRotatedKeys.add(`${kind}:${id}`);
      const brush = buildBrushFromPaletteBtn(cardBtn);
      if (brush) selectBrush(brush, { keepManual: true });
      playSfx('block_rotate');
    };

    for (const btn of listEl.querySelectorAll('.palette-item')) {
      const rotEl = btn.querySelector('[data-rot-btn]');
      if (rotEl) {
        rotEl.addEventListener('pointerdown', (e) => e.stopPropagation());
        rotEl.addEventListener('click', (e) => {
          e.stopPropagation();
          e.preventDefault();
          triggerCardRotate(btn);
        });
        rotEl.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.stopPropagation();
            e.preventDefault();
            triggerCardRotate(btn);
          }
        });
      }
      const borrowEl = btn.querySelector('[data-bp-borrow-npc]');
      if (borrowEl) {
        borrowEl.addEventListener('pointerdown', (e) => e.stopPropagation());
        borrowEl.addEventListener('click', (e) => {
          e.stopPropagation();
          e.preventDefault();
          if (typeof actions.toggleBorrowNpcTrait !== 'function') return;
          const res = actions.toggleBorrowNpcTrait(borrowEl.dataset.bpBorrowNpc);
          if (!res?.ok) toast(res?.reason || '無法切換借用詞條', 'warn');
          else toast(res.borrowed ? `✨ 已借用詞條「${res.trait?.name || ''}」！` : '已卸下借用詞條。', 'gold');
          renderBackpackNpcPanel();
          renderBackpackSummary();
        });
      }
      btn.addEventListener('click', (e) => {
        if (e.target && e.target.closest && (e.target.closest('[data-rot-btn]') || e.target.closest('[data-bp-borrow-npc]'))) return;
        if (isListScheduleMode()) {
          handleListModePaletteClick(btn);
          return;
        }
        if (bpPointerDnd && bpPointerDnd.shouldSuppressClick()) return;
        selectBrush(buildBrushFromPaletteBtn(btn));
      });
      if (bpPointerDnd && !isListScheduleMode()) {
        bpPointerDnd.bindPaletteItem(btn);
      }
    }

    bindPaletteHoverCards(listEl);
    renderPaletteSelection();
  }

  /** 左側方塊屬性浮卡：滑鼠移到方塊上就能看到它的屬性（名稱／分類／佔格／花費／效果／插頭） */
  function bindPaletteHoverCards(palette) {
    let card = document.getElementById('palette-hover-card');
    if (!card) {
      card = document.createElement('div');
      card.id = 'palette-hover-card';
      card.className = 'palette-hover-card';
      card.hidden = true;
      document.body.appendChild(card);
    }

    const hide = () => {
      card.hidden = true;
    };

    const place = (ev) => {
      const pad = 14;
      const rect = card.getBoundingClientRect();
      let x = ev.clientX + pad;
      let y = ev.clientY + pad;
      if (x + rect.width > window.innerWidth - 8) x = ev.clientX - rect.width - pad;
      if (y + rect.height > window.innerHeight - 8) y = Math.max(8, window.innerHeight - rect.height - 8);
      card.style.left = `${Math.max(8, x)}px`;
      card.style.top = `${Math.max(8, y)}px`;
    };

    const show = (btn, ev) => {
      const d = btn.dataset;
      if (!d.hoverName) return;
      card.innerHTML = `
        <div class="palette-hover-card__head">
          <span class="palette-hover-card__chip" style="background:${esc(d.hoverColor || '#cbd5e1')}"></span>
          <span class="palette-hover-card__name">${esc(d.hoverName)}</span>
        </div>
        <div class="palette-hover-card__cat" style="color:${esc(d.hoverColor || '#cbd5e1')}">${esc(d.hoverCat || '')}</div>
        <dl class="palette-hover-card__rows">
          <div><dt>佔格</dt><dd>${esc(d.hoverCells || '1')} 格</dd></div>
          <div><dt>花費</dt><dd>${esc(d.hoverCost || '無')}</dd></div>
          ${d.hoverEffect ? `<div><dt>效果</dt><dd>${esc(d.hoverEffect)}</dd></div>` : ''}
        </dl>
        ${d.hoverPorts ? `<div class="palette-hover-card__ports">🔌 插頭方位：${esc(d.hoverPorts)}</div>` : ''}
        ${d.hoverExtra ? `<div class="palette-hover-card__extra">${esc(d.hoverExtra)}</div>` : ''}
      `;
      card.hidden = false;
      place(ev);
    };

    for (const btn of palette.querySelectorAll('.palette-item[data-hover-name]')) {
      btn.addEventListener('pointerenter', (ev) => show(btn, ev));
      btn.addEventListener('pointermove', (ev) => {
        if (!card.hidden) place(ev);
      });
      btn.addEventListener('pointerleave', hide);
    }
    palette.addEventListener('scroll', hide);
  }

  function buildBrushFromPaletteBtn(btn) {
    if (!btn) return null;
    const withRot = (obj) => {
      if (!obj) return null;
      const rot = obj.rotatable === false ? 0 : getPaletteRotation(obj.kind, obj.id);
      return {
        ...obj,
        rotation: rot,
        shape: actions.rotateShape(obj.baseShape, rot),
      };
    };
    if (btn.dataset.kind === 'child') {
      const cList = typeof actions.getChildCompanionBlockDefs === 'function' ? actions.getChildCompanionBlockDefs() : [];
      const cDef = cList.find((d) => d.childId === btn.dataset.id);
      if (!cDef) return null;
      return withRot({
        kind: 'child',
        id: cDef.childId,
        name: cDef.name,
        baseShape: cDef.shape,
        shape: cDef.shape,
        color: cDef.color,
        rotatable: true,
        cost: cDef.cost || {},
      });
    }
    if (btn.dataset.kind === 'npc') {
      const npc = (gameData.npcs || []).find((n) => n.id === btn.dataset.id);
      if (!npc) return null;
      const def = getLiveNpcBlockDef(npc);
      return withRot({
        kind: 'npc',
        id: npc.id,
        name: def.name,
        baseShape: def.shape,
        shape: def.shape,
        color: def.color,
        rotatable: def.rotatable,
        cost: def.cost,
      });
    }
    const act = (gameData.activities || []).find((a) => a.id === btn.dataset.id);
    if (!act && btn.dataset.id === 'company_block_hq' && typeof actions.getCompanyBackpackBlockDef === 'function') {
      const compDef = actions.getCompanyBackpackBlockDef();
      if (!compDef) return null;
      return withRot({
        kind: 'activity',
        id: 'company_block_hq',
        name: compDef.name,
        baseShape: compDef.shape,
        shape: compDef.shape,
        color: compDef.color,
        rotatable: true,
        cost: compDef.cost || {},
      });
    }
    if (!act && btn.dataset.id === 'wealth_gov_block' && typeof actions.getWealthGovernanceBlockDef === 'function') {
      const govDef = actions.getWealthGovernanceBlockDef();
      if (!govDef) return null;
      return withRot({
        kind: 'activity',
        id: 'wealth_gov_block',
        name: govDef.name,
        baseShape: govDef.shape,
        shape: govDef.shape,
        color: govDef.color,
        rotatable: true,
        cost: govDef.cost || {},
      });
    }
    if (!act && String(btn.dataset.id || '').startsWith('npc_inv_') && typeof actions.getNpcInviteBlockDefs === 'function') {
      const invDef = actions.getNpcInviteBlockDefs().find((d) => d.id === btn.dataset.id);
      if (!invDef) return null;
      return withRot({
        kind: 'activity',
        id: invDef.id,
        name: invDef.name,
        baseShape: invDef.shape,
        shape: invDef.shape,
        color: invDef.color,
        rotatable: true,
        cost: invDef.cost || {},
      });
    }
    if (!act && String(btn.dataset.id || '').startsWith('legacy_bp_') && typeof actions.getLegacyBlueprintBlockDefs === 'function') {
      const bpDef = actions.getLegacyBlueprintBlockDefs().find((d) => d.id === btn.dataset.id);
      if (!bpDef) return null;
      return withRot({
        kind: 'activity',
        id: bpDef.id,
        name: bpDef.name,
        baseShape: bpDef.shape,
        shape: bpDef.shape,
        color: bpDef.color,
        rotatable: true,
        cost: bpDef.cost || {},
      });
    }
    if (!act) return null;
    return withRot({
      kind: 'activity',
      id: act.id,
      name: act.name,
      baseShape: act.shape,
      shape: act.shape,
      color: act.color || (act.isRestOrLeisure ? '#3fbf6f' : '#4a90e2'),
      rotatable: act.rotatable !== false,
      cost: act.cost,
    });
  }

  function buildBrushFromPlacedBlock(instanceId) {
    const { run } = state();
    const block = (run?.backpack?.placedBlocks || []).find((b) => b && b.instanceId === instanceId);
    if (!block) return null;
    const mandatory = Boolean(block.isMandatory);
    if (block.isChildBlock) {
      const cDef = (typeof actions.getChildCompanionBlockDefs === 'function' ? actions.getChildCompanionBlockDefs() : [])
        .find((d) => d.childId === block.childId);
      if (!cDef) return null;
      return {
        kind: 'child',
        id: cDef.childId,
        name: cDef.name,
        baseShape: cDef.shape,
        shape: block.shape || cDef.shape,
        color: cDef.color,
        rotatable: true,
        rotation: block.rotation || 0,
        cost: cDef.cost || {},
      };
    }
    if (block.isNpcBlock) {
      const npc = (gameData.npcs || []).find((n) => n.id === block.npcId);
      if (!npc) return null;
      const def = getLiveNpcBlockDef(npc);
      return {
        kind: 'npc',
        id: npc.id,
        name: def.name,
        baseShape: def.shape,
        shape: block.shape || def.shape,
        color: def.color,
        rotatable: def.rotatable !== false,
        rotation: block.rotation || 0,
        cost: def.cost || {},
      };
    }
    let def = null;
    if (block.isCompanyBlock || block.activityId === 'company_block_hq') {
      def = typeof actions.getCompanyBackpackBlockDef === 'function' ? actions.getCompanyBackpackBlockDef() : null;
    } else if (block.isWealthGovBlock || block.activityId === 'wealth_gov_block') {
      def = typeof actions.getWealthGovernanceBlockDef === 'function' ? actions.getWealthGovernanceBlockDef() : null;
    } else if (block.isNpcInviteBlock || String(block.activityId || '').startsWith('npc_inv_')) {
      def = (typeof actions.getNpcInviteBlockDefs === 'function' ? actions.getNpcInviteBlockDefs() : [])
        .find((d) => d.id === block.activityId) || null;
    } else if (block.isLegacyBlueprintBlock || String(block.activityId || '').startsWith('legacy_bp_')) {
      def = (typeof actions.getLegacyBlueprintBlockDefs === 'function' ? actions.getLegacyBlueprintBlockDefs() : [])
        .find((d) => d.id === block.activityId) || null;
    } else {
      def = (gameData.activities || []).find((a) => a.id === block.activityId) || null;
    }
    if (!def) return null;
    return {
      kind: 'activity',
      id: block.activityId,
      name: def.name,
      baseShape: def.shape,
      shape: block.shape || def.shape,
      color: def.color || (mandatory ? '#8d8d96' : def.isRestOrLeisure ? '#3fbf6f' : '#4a90e2'),
      rotatable: def.rotatable !== false,
      mandatory,
      rotation: block.rotation || 0,
      cost: def.cost || {},
    };
  }

  function updateHoverPreview(ignoreInstanceId = null) {
    const { run } = state();
    const bp = run.backpack;
    const grid = document.getElementById('backpack-grid');
    const status = document.getElementById('backpack-status');
    if (!grid) return;

    for (const cell of grid.querySelectorAll('.backpack-cell')) {
      cell.classList.remove('is-over', 'is-over-overdraft', 'is-invalid', 'is-origin');
    }
    const linkLayer = document.getElementById('link-layer');
    if (linkLayer) {
      linkLayer.querySelectorAll('.port-bridge.is-preview').forEach((el) => el.remove());
    }

    if (!ui.brush || !ui.hoverCell) {
      if (status) {
        status.textContent = '';
        delete status.dataset.tone;
      }
      return;
    }

    const { r, c } = ui.hoverCell;
    const check = actions.canPlaceBlock(ui.brush.shape, r, c, ignoreInstanceId || undefined);
    const cellsToMark = [];
    for (let dr = 0; dr < ui.brush.shape.length; dr++) {
      for (let dc = 0; dc < ui.brush.shape[dr].length; dc++) {
        if (ui.brush.shape[dr][dc] === 1) cellsToMark.push({ rr: r + dr, cc: c + dc });
      }
    }

    const overdraftSet = new Set(check.overdraftCells || []);
    for (const pos of cellsToMark) {
      const cellEl = grid.querySelector(`.backpack-cell[data-r="${pos.rr}"][data-c="${pos.cc}"]`);
      if (!cellEl) continue;
      if (!check.valid) {
        cellEl.classList.add('is-invalid');
      } else if (overdraftSet.has(`${pos.rr},${pos.cc}`)) {
        cellEl.classList.add('is-over-overdraft');
      } else {
        cellEl.classList.add('is-over');
      }
      if (pos.rr === r && pos.cc === c) cellEl.classList.add('is-origin');
    }

    if (status) {
      if (!check.valid) {
        status.textContent = check.reason || '無法放置';
        status.dataset.tone = 'danger';
      } else if (overdraftSet.size > 0) {
        status.textContent = `⚠ 透支 ${overdraftSet.size} 格灰格 → 下回合隨機鎖死 ${overdraftSet.size * 3} 格`;
        status.dataset.tone = 'warn';
      } else {
        let preview = { activeLinks: [], overflowLinks: [] };
        if (typeof actions.previewBlockConnections === 'function') {
          preview = actions.previewBlockConnections({
            activityId: ui.brush.kind === 'activity' ? ui.brush.id : null,
            npcId: ui.brush.kind === 'npc' ? ui.brush.id : ui.brush.kind === 'child' ? `child_block_${ui.brush.id}` : undefined,
            childId: ui.brush.kind === 'child' ? ui.brush.id : undefined,
            isNpcBlock: ui.brush.kind === 'npc' || ui.brush.kind === 'child',
            isChildBlock: ui.brush.kind === 'child',
            r,
            c,
            rotation: ui.brush.rotation || 0,
            shape: ui.brush.shape,
          });
        }
        if (preview.activeLinks.length > 0) {
          const desc = preview.activeLinks
            .map((l) => `${l.portMeta?.icon || '⚡'}${l.actName}×${l.npcName}`)
            .join('、');
          status.textContent = `⚡ 預計接通：${desc}`;
          status.dataset.tone = 'ok';
        } else if (preview.overflowLinks.length > 0) {
          const ov = preview.overflowLinks[0];
          status.textContent = `🔒 預計滿員：「${ov.actName}」上限 ${ov.maxSlots} 人已由先放者佔滿`;
          status.dataset.tone = 'warn';
        } else {
          status.textContent = '可放置（對齊同色或白色萬用插頭即可接通）';
          status.dataset.tone = 'ok';
        }
        if (linkLayer && (preview.activeLinks.length > 0 || preview.overflowLinks.length > 0)) {
          const fragHtml = renderPortBridgesHtml(preview.activeLinks, preview.overflowLinks, true);
          if (fragHtml) linkLayer.insertAdjacentHTML('beforeend', fragHtml);
        }
      }
    }
  }

  function renderPortBridgesHtml(activeLinks, overflowLinks, isPreview = false) {
    const pieces = [];
    const buildBridge = (link, isOverflow) => {
      if (!link || !link.edge) return '';
      const { r, c, nr, nc } = link.edge;
      const horizontal = r === nr;
      const mx = ((c + nc) / 2) * CELL_PITCH_PX + CELL_SIZE_PX / 2;
      const my = ((r + nr) / 2) * CELL_PITCH_PX + CELL_SIZE_PX / 2;
      const color = isOverflow ? '#9ca3af' : (link.portMeta?.color || '#f8fafc');
      const glow = isOverflow ? 'rgba(156,163,175,0.45)' : (link.portMeta?.glow || 'rgba(255,250,220,0.9)');
      const icon = isOverflow ? '🔒' : (link.portMeta?.icon || '⚡');
      const hasEmbrace = !isOverflow && num(link.embraceBonusPct) > 0;
      const cls = [
        'port-bridge',
        horizontal ? 'port-bridge--h' : 'port-bridge--v',
        isOverflow ? 'is-overflow' : 'is-active',
        hasEmbrace ? 'is-embrace' : '',
        isPreview ? 'is-preview' : '',
      ].filter(Boolean).join(' ');
      const embraceTag = hasEmbrace
        ? `<span class="port-bridge__embrace">+${Math.round(num(link.embraceBonusPct) * 100)}%</span>`
        : '';
      const label = isOverflow
        ? `<span class="port-bridge__lock">🔒滿員</span>`
        : `<span class="port-bridge__spark" title="${esc(`${link.actName} × ${link.npcName}${hasEmbrace ? `（凹槽環抱 +${Math.round(num(link.embraceBonusPct) * 100)}%）` : ''}`)}">${icon}${embraceTag}</span>`;
      return `<div class="${cls}" data-link-port="${esc(link.matchedPort || '')}" data-overflow="${isOverflow}" data-act-id="${esc(link.activityId || '')}" data-npc-id="${esc(link.npcId || '')}" style="left:${mx}px;top:${my}px;--bridge-color:${esc(color)};--bridge-glow:${esc(glow)};">${label}</div>`;
    };
    for (const l of activeLinks || []) pieces.push(buildBridge(l, false));
    for (const o of overflowLinks || []) pieces.push(buildBridge(o, true));
    return pieces.join('');
  }

  function placeBrushAt(r, c) {
    if (!ui.brush) {
      toast('請先從左側點選一個活動方塊！', 'info');
      return;
    }
    const { run } = state();
    const brushKey = `${ui.brush.kind}:${ui.brush.id}`;
    let chosenRot = ui.brush.rotation;
    let autoRotatedToConnect = false;

    // 方案 B：若玩家未手動旋轉且年滿 13 歲，放入時自動嘗試 4 個朝向並選最多連攜光橋的角度
    if (
      !ui.manualRotatedKeys.has(brushKey) &&
      ui.brush.rotatable !== false &&
      num(run?.age, 6) >= 13 &&
      typeof actions.previewBlockConnections === 'function' &&
      ui.brush.baseShape
    ) {
      const evalRotLinks = (rotIdx) => {
        const sh = actions.rotateShape(ui.brush.baseShape, rotIdx);
        const chk = actions.canPlaceBlock(sh, r, c);
        if (!chk || !chk.valid || (chk.overdraftCells?.length || 0) > 0) return -1;
        const prev = actions.previewBlockConnections({
          activityId: ui.brush.kind === 'activity' ? ui.brush.id : null,
          npcId: ui.brush.kind === 'npc' ? ui.brush.id : ui.brush.kind === 'child' ? `child_block_${ui.brush.id}` : undefined,
          childId: ui.brush.kind === 'child' ? ui.brush.id : undefined,
          isNpcBlock: ui.brush.kind === 'npc' || ui.brush.kind === 'child',
          isChildBlock: ui.brush.kind === 'child',
          r,
          c,
          rotation: rotIdx,
          shape: sh,
        });
        return (prev.activeLinks || []).length;
      };
      let bestLinks = evalRotLinks(chosenRot);
      for (let step = 1; step < 4; step++) {
        const candRot = (ui.brush.rotation + step) % 4;
        const cnt = evalRotLinks(candRot);
        if (cnt > bestLinks) {
          bestLinks = cnt;
          chosenRot = candRot;
          autoRotatedToConnect = true;
        }
      }
    }

    const payload =
      ui.brush.kind === 'child'
        ? { childId: ui.brush.id, isChildBlock: true, isNpcBlock: true, r, c, rotation: chosenRot }
        : ui.brush.kind === 'npc'
          ? { npcId: ui.brush.id, isNpcBlock: true, r, c, rotation: chosenRot }
          : { activityId: ui.brush.id, isNpcBlock: false, r, c, rotation: chosenRot };
    const res = actions.placeBlock(payload);
    if (!res.ok) {
      toast(res.reason || '無法放置方塊', 'error');
      return;
    }
    ui.manualRotatedKeys.delete(brushKey);
    playSfx('block_place');
    if (autoRotatedToConnect) {
      toast('🔌 已自動旋轉至最佳插頭方向，成功亮起連攜光橋！', 'gold');
    }
    if (res.overdraftCells && res.overdraftCells.length > 0) {
      toast(`已透支 ${res.overdraftCells.length} 格灰格（下回合隨機鎖死 ${res.overdraftCells.length * 3} 格）`, 'warn');
      if (onboardingUI && typeof onboardingUI.showContextTip === 'function') {
        onboardingUI.showContextTip('overdraft');
      }
    }
    const placedIsNpc = ui.brush.kind === 'npc' || ui.brush.kind === 'child';
    renderBackpackModal();
    if (experienceUI) experienceUI.renderRoomGoalNote();
    if (onboardingUI && typeof onboardingUI.notifyTutorialAction === 'function') {
      onboardingUI.notifyTutorialAction(placedIsNpc ? 'place_npc' : 'place_block');
    }
  }

  /* ================================================================== */
  /* 需求五：病變灰格治療面板                                            */
  /* ================================================================== */

  /** 是否為觸控（粗指標）裝置：手機端改以「點選放置 + 浮動操作」為主。 */
  function isCoarsePointer() {
    return typeof window !== 'undefined'
      && typeof window.matchMedia === 'function'
      && window.matchMedia('(pointer: coarse)').matches;
  }

  function getLesionSets() {
    const { run } = state();
    const bp = (run && run.backpack) || {};
    return {
      active: new Set(Array.isArray(bp.lesionCells) ? bp.lesionCells : []),
      coexist: new Set(Array.isArray(bp.lesionCoexistCells) ? bp.lesionCoexistCells : []),
    };
  }

  function openLesionModal(cellKey) {
    ui.lesionCellKey = cellKey;
    renderLesionModal();
    openModal('lesion');
  }

  function renderLesionModal() {
    const content = document.getElementById('lesion-content');
    if (!content) return;
    const cellKey = ui.lesionCellKey;
    const summary = typeof actions.getLesionSummary === 'function' ? actions.getLesionSummary() : null;
    if (!cellKey) {
      content.innerHTML = '<p class="lesion-empty">請先點選棋盤上的病變灰格。</p>';
      return;
    }
    const { active, coexist } = getLesionSets();
    const isCoexist = coexist.has(cellKey);
    const treatedThisTurn = Boolean(summary && summary.treatedThisTurn);

    const chancePct = summary ? Math.round(num(summary.chance) * 100) : 0;
    const head = `
      <div class="lesion-head">
        <div class="lesion-head__row"><span>病變位置</span><strong>${esc(cellKey)}</strong></div>
        <div class="lesion-head__row"><span>活性病變格</span><strong>${summary ? summary.active : active.size} / ${summary ? summary.maxCells : 6}</strong></div>
        <div class="lesion-head__row"><span>帶病共存格</span><strong>${summary ? summary.coexist : coexist.size}</strong></div>
        <div class="lesion-head__row"><span>本回合下一格生成機率</span><strong>${chancePct}%</strong></div>
        ${summary && summary.stats
          ? `<div class="lesion-head__row"><span>累計</span><strong>生成 ${num(summary.stats.spawned)} · 治癒 ${num(summary.stats.cured)} · 擴散 ${num(summary.stats.spread)} · 共存 ${num(summary.stats.coexist)} · 住院 ${num(summary.stats.hospitalizations)}</strong></div>`
          : ''}
      </div>
    `;

    if (isCoexist) {
      content.innerHTML = `${head}
        <p class="lesion-note">此格已選擇「帶病共存」，永久變灰、不再擴散，也無法再介入治療。</p>`;
      return;
    }

    const optionHtml = (id, extraClass = '') => {
      const prep = typeof actions.prepareLesionTreatment === 'function'
        ? actions.prepareLesionTreatment(cellKey, id)
        : { ok: false, reason: '治療功能尚未就緒。' };
      const cfg = prep.ok ? prep : null;
      const costTxt = cfg
        ? (cfg.cost > 0 ? `$${Math.round(cfg.cost).toLocaleString('en-US')}` : '免費')
        : '—';
      const diffTxt = cfg ? `難度 ${cfg.check.difficulty}` : '不可用';
      const label = {
        public: '🏥 基礎公營醫療',
        private: '💎 頂級私家／標靶治療',
        care: '🧑‍⚕️ 親友貼身護理',
      }[id];
      const desc = {
        public: '低費用但療程保守：檢定難度高，當回合額外鎖定 2 格休養。',
        private: '固定底價 + 總資產 0.4%，療效最有效；聘有私人御醫或生命科學設施可半價並檢定 +3。',
        care: '免高額金錢，需將配偶、子女或已救下的陳醫生方塊擺在灰格正交相鄰處；陳醫生加值最高。',
      }[id];
      return `
        <div class="lesion-option ${extraClass}">
          <div class="lesion-option__top">
            <span class="lesion-option__label">${label}</span>
            <span class="lesion-option__meta">${costTxt} · ${diffTxt}</span>
          </div>
          <p class="lesion-option__desc">${desc}</p>
          ${cfg ? `<p class="lesion-option__extra">${esc(cfg.check.desc)}</p>` : `<p class="lesion-option__warn">${esc(prep.reason || '目前無法使用')}</p>`}
          <button class="px-btn px-btn--small px-btn--accent" type="button" data-lesion-treat="${id}" ${cfg ? '' : 'disabled'}>安排治療</button>
        </div>
      `;
    };

    content.innerHTML = `
      ${head}
      ${treatedThisTurn ? '<p class="lesion-note lesion-note--warn">本回合已完成一次治療介入，下回合才能再次嘗試。</p>' : ''}
      <div class="lesion-options">
        ${optionHtml('public')}
        ${optionHtml('private')}
        ${optionHtml('care')}
      </div>
      <div class="lesion-coexist">
        <div>
          <strong>安全閥：帶病共存</strong>
          <p>不花錢、不做風險判定、不再擴散；代價是該格永久變灰。</p>
        </div>
        <button class="px-btn px-btn--small px-btn--accent" type="button" data-lesion-coexist="1">啟用保守共存</button>
      </div>
    `;

    for (const btn of content.querySelectorAll('[data-lesion-treat]')) {
      btn.addEventListener('click', () => startLesionTreatment(btn.dataset.lesionTreat));
    }
    const coexistBtn = content.querySelector('[data-lesion-coexist]');
    if (coexistBtn) {
      coexistBtn.addEventListener('click', () => {
        const res = actions.setLesionCoexist(cellKey);
        if (!res.ok) {
          toast(res.reason || '無法啟用帶病共存', 'error');
          return;
        }
        playSfx('click');
        toast(`${cellKey} 已改為帶病共存，永久留白不再擴散。`, 'info');
        ui.lesionCellKey = null;
        closeModal('lesion', true);
        refreshMainView();
        renderBackpackModal();
      });
    }
  }

  function startLesionTreatment(treatmentId) {
    const cellKey = ui.lesionCellKey;
    if (!cellKey) return;
    const prep = actions.prepareLesionTreatment(cellKey, treatmentId);
    if (!prep.ok) {
      toast(prep.reason || '目前無法安排此治療', 'warn');
      return;
    }
    closeModal('lesion', true);
    renderScratchcardModal(prep.check, (checkRes) => {
      const passed = prep.check.difficulty ? checkRes.total >= prep.check.difficulty : checkRes.total >= 15;
      const res = actions.resolveLesionTreatment(cellKey, treatmentId, passed);
      if (!res.ok) {
        toast(res.reason || '治療結算失敗', 'error');
        return;
      }
      if (res.success) {
        playSfx('event_pop');
        toast(res.message, 'success');
      } else {
        playSfx('crisis_alert');
        toast(res.message, 'error');
        if (res.hospitalized && res.hospitalization) {
          toast(`病變達上限，強制住院：清除 ${res.hospitalization.cleared.length} 格、支出 $${Math.round(res.hospitalization.fee).toLocaleString('en-US')}。`, 'warn');
        }
      }
      ui.lesionCellKey = null;
      refreshMainView();
      renderBackpackModal();
    });
  }

  function renderBackpackGrid() {
    const { run } = state();
    const bp = run.backpack;
    const cols = num(bp.cols, 7);
    const rows = num(bp.rows, 7);
    const lockedSet = new Set(bp.lockedCells || []);
    const ev = actions.evaluateBackpack();
    const activeLinks = ev.activeLinks || [];
    const overflowLinks = ev.overflowLinks || [];
    const blockPorts = ev.blockPorts || {};
    const portTypes = typeof actions.getPortTypes === 'function' ? actions.getPortTypes() : {};

    const headMeta = document.getElementById('backpack-head-meta');
    if (headMeta) {
      const freeCount = cols * rows - lockedSet.size;
      const st = STAGE_META[run.stage] || STAGE_META.student;
      headMeta.textContent = `${st.label} · ${cols} × ${rows} = ${cols * rows} 格 · 可用 ${freeCount} 格 · 光橋 ${activeLinks.length} 條 · 盤纏 $${num(run.money)}`;
    }

    const grid = document.getElementById('backpack-grid');
    const blockLayer = document.getElementById('block-layer');
    const linkLayer = document.getElementById('link-layer');
    if (!grid || !blockLayer) return;

    grid.style.gridTemplateColumns = `repeat(${cols}, 42px)`;
    blockLayer.style.setProperty('--cols', String(cols));

    // 需求五：病變灰格與帶病共存格（與邊緣老化鎖格語意分離，視覺刻意區隔）
    const { active: lesionActiveSet, coexist: lesionCoexistSet } = getLesionSets();

    const cellHtml = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const key = `${r},${c}`;
        const locked = lockedSet.has(key);
        const lesionKind = lesionCoexistSet.has(key) ? 'coexist' : lesionActiveSet.has(key) ? 'active' : '';
        const lesionCls = lesionKind === 'coexist' ? ' is-lesion-coexist' : lesionKind === 'active' ? ' is-lesion-active' : '';
        const lesionDesc = lesionKind === 'coexist' ? ' 帶病共存（永久留白）' : lesionKind === 'active' ? ' 活性病變，點擊安排治療' : '';
        cellHtml.push(
          `<button class="backpack-cell${lesionCls}" type="button" data-r="${r}" data-c="${c}" data-locked="${locked}" data-lesion="${lesionKind}" aria-label="格 (${r + 1},${c + 1})${locked ? ' 已鎖死' : ''}${lesionDesc}"></button>`
        );
      }
    }
    grid.innerHTML = cellHtml.join('');

    // 補強 A：觸控裝置選定筆刷後直接高亮所有合法落點，拇指不必拖曳預覽
    const coarseBrush = Boolean(ui.brush) && isCoarsePointer();

    for (const cell of grid.querySelectorAll('.backpack-cell')) {
      const r = Number(cell.dataset.r);
      const c = Number(cell.dataset.c);
      if (coarseBrush) {
        const chk = actions.canPlaceBlock(ui.brush.shape, r, c);
        if (chk.ok) {
          cell.classList.add(
            Array.isArray(chk.overdraftCells) && chk.overdraftCells.length > 0 ? 'is-valid-overdraft' : 'is-valid-spot'
          );
        }
      }
      cell.addEventListener('mouseenter', () => {
        ui.hoverCell = { r, c };
        updateHoverPreview();
      });
      cell.addEventListener('click', () => {
        // 點擊病變灰格優先開啟治療面板（需求五：點擊灰格可選擇介入治療）
        const lesionKind = cell.dataset.lesion;
        if (lesionKind) {
          openLesionModal(`${r},${c}`);
          return;
        }
        placeBrushAt(r, c);
      });
      cell.addEventListener('dragover', (e) => {
        e.preventDefault();
        ui.hoverCell = { r, c };
        updateHoverPreview();
      });
      cell.addEventListener('drop', (e) => {
        e.preventDefault();
        placeBrushAt(r, c);
      });
    }

    grid.onmouseleave = () => {
      ui.hoverCell = null;
      updateHoverPreview();
    };

    // Render placed blocks cell-by-cell in block-layer so L/Z shapes never block inner empty slots!
    // 標記已接通／滿員的方塊邊，讓邊緣插頭凸點同步發光或變灰
    const activeEdgeKeys = new Set();
    const overflowEdgeKeys = new Set();
    const OPP = { N: 'S', E: 'W', S: 'N', W: 'E' };
    for (const l of activeLinks) {
      for (const e of l.edges || (l.edge ? [l.edge] : [])) {
        activeEdgeKeys.add(`${e.r},${e.c},${e.dir}`);
        activeEdgeKeys.add(`${e.nr},${e.nc},${OPP[e.dir]}`);
      }
    }
    for (const o of overflowLinks) {
      for (const e of o.edges || (o.edge ? [o.edge] : [])) {
        overflowEdgeKeys.add(`${e.r},${e.c},${e.dir}`);
        overflowEdgeKeys.add(`${e.nr},${e.nc},${OPP[e.dir]}`);
      }
    }

    const linkPartnersByInst = new Map();
    for (const l of activeLinks) {
      if (!l) continue;
      if (!linkPartnersByInst.has(l.actInstanceId)) linkPartnersByInst.set(l.actInstanceId, []);
      if (!linkPartnersByInst.has(l.npcInstanceId)) linkPartnersByInst.set(l.npcInstanceId, []);
      linkPartnersByInst.get(l.actInstanceId).push(l.npcName);
      linkPartnersByInst.get(l.npcInstanceId).push(l.actName);
    }

    // Contextual Highlighting：拿著方塊時，把棋盤上可相鄰連攜的對象亮出金框
    const brushPortTypes = [];
    let brushIsNpcLike = false;
    if (ui.brush && typeof actions.getBlockPortInfo === 'function') {
      brushIsNpcLike = ui.brush.kind === 'npc' || ui.brush.kind === 'child';
      const bpInf = actions.getBlockPortInfo(ui.brush.kind, ui.brush.id, ui.brush.rotation);
      for (const d of ['N', 'E', 'S', 'W']) {
        const pt = bpInf?.rotatedPorts?.[d];
        if (pt && !brushPortTypes.includes(pt)) brushPortTypes.push(pt);
      }
    }
    const isSimpleAge = num(run?.age, 6) < 13;
    const isTypeCompatible = (a, b) => a === b || a === 'omni' || b === 'omni';

    const piecesHtml = [];
    const childDefsMap = new Map(
      (typeof actions.getChildCompanionBlockDefs === 'function' ? actions.getChildCompanionBlockDefs() : []).map((d) => [d.childId, d])
    );
    const legacyBpDefsMap = new Map(
      (typeof actions.getLegacyBlueprintBlockDefs === 'function' ? actions.getLegacyBlueprintBlockDefs() : []).map((d) => [d.id, d])
    );
    const inviteDefsMap = new Map(
      (typeof actions.getNpcInviteBlockDefs === 'function' ? actions.getNpcInviteBlockDefs() : []).map((d) => [d.id, d])
    );
    for (const block of bp.placedBlocks || []) {
      const compBlockDef = (block.isCompanyBlock || block.activityId === 'company_block_hq') && typeof actions.getCompanyBackpackBlockDef === 'function'
        ? actions.getCompanyBackpackBlockDef()
        : null;
      const govBlockDef = (block.isWealthGovBlock || block.activityId === 'wealth_gov_block') && typeof actions.getWealthGovernanceBlockDef === 'function'
        ? actions.getWealthGovernanceBlockDef()
        : null;
      const legacyBpDef = (block.isLegacyBlueprintBlock || String(block.activityId || '').startsWith('legacy_bp_'))
        ? (legacyBpDefsMap.get(block.activityId) || null)
        : null;
      const inviteDef = (block.isNpcInviteBlock || String(block.activityId || '').startsWith('npc_inv_'))
        ? (inviteDefsMap.get(block.activityId) || null)
        : null;
      const act = block.isNpcBlock ? null : (compBlockDef || govBlockDef || inviteDef || legacyBpDef || (gameData.activities || []).find((a) => a.id === block.activityId));
      const childDef = block.isChildBlock ? (childDefsMap.get(block.childId) || null) : null;
      const npc = (block.isNpcBlock && !block.isChildBlock) ? (gameData.npcs || []).find((n) => n.id === block.npcId) : null;
      const npcDef = npc ? getLiveNpcBlockDef(npc) : null;
      const name = (act && act.name) || (childDef && childDef.name) || (npcDef && npcDef.name) || block.activityId || block.npcId;
      const color = (act && act.color) || (childDef && childDef.color) || (npcDef && npcDef.color) || (block.isMandatory ? '#8d8d96' : '#4a90e2');
      const shape = block.shape || [[1]];
      const cells = [];
      for (let dr = 0; dr < shape.length; dr++) {
        for (let dc = 0; dc < shape[dr].length; dc++) {
          if (shape[dr][dc] === 1) cells.push({ rr: block.r + dr, cc: block.c + dc });
        }
      }
      const hasOverlock = cells.some((pt) => lockedSet.has(`${pt.rr},${pt.cc}`));
      const localCellSet = new Set(cells.map((pt) => `${pt.rr},${pt.cc}`));
      const pInfo = blockPorts[block.instanceId] || {
        rotatedPorts: { N: null, E: null, S: null, W: null },
        maxCompanions: 0,
        activeCompanionCount: 0,
        overflowCompanionCount: 0,
        placedOrder: block.placedOrder || 0,
      };
      const rotPorts = pInfo.rotatedPorts || {};
      const hasActiveLink = pInfo.activeCompanionCount > 0;
      const hasOverflowLink = pInfo.overflowCompanionCount > 0;

      cells.forEach((pt, idx) => {
        const isFirst = idx === 0;
        const isLast = idx === cells.length - 1;
        const badgeIdx = cells.length > 1 ? 1 : 0;
        const isBadgeCell = idx === badgeIdx;
        const capBadge =
          isBadgeCell && !block.isNpcBlock && pInfo.maxCompanions > 0
            ? `<span class="block-piece__cap${hasOverflowLink ? ' is-full' : hasActiveLink ? ' is-linked' : ''}">👥${pInfo.activeCompanionCount}/${pInfo.maxCompanions}</span>`
            : '';
        const orderBadge =
          isBadgeCell && block.isNpcBlock && pInfo.placedOrder > 0
            ? `<span class="block-piece__order" title="放置順序 #${pInfo.placedOrder}（先放先得）">#${pInfo.placedOrder}</span>`
            : '';
        const prefInfo = !block.isNpcBlock ? formatPrefBadgeInfo(run, block, act) : { gridTagHtml: '', tooltip: '' };
        const isLegacyBp = Boolean(legacyBpDef || block.isLegacyBlueprintBlock || String(block.activityId || '').startsWith('legacy_bp_'));
        const npcAvatarUrl = isFirst && npc ? resolveNpcPortrait(npc, run.age, 'normal', gameData.assetsManifest) : '';
        const blockPortTypes = ['N', 'E', 'S', 'W'].map((d) => rotPorts[d]).filter(Boolean);
        let isCompatTarget = false;
        if (ui.brush && brushPortTypes.length > 0) {
          if (brushIsNpcLike && !block.isNpcBlock && pInfo.maxCompanions > 0) {
            isCompatTarget = isSimpleAge || blockPortTypes.some((bt) => brushPortTypes.some((qt) => isTypeCompatible(bt, qt)));
          } else if (!brushIsNpcLike && block.isNpcBlock && !block.isChildBlock) {
            isCompatTarget = isSimpleAge || blockPortTypes.some((bt) => brushPortTypes.some((qt) => isTypeCompatible(bt, qt)));
          }
        }
        const linkedNames = linkPartnersByInst.get(block.instanceId) || [];
        const dynamicLinkTip = linkedNames.length > 0 ? `（✨ 正與 ${linkedNames.join('、')} 相鄰連攜中！）` : '';
        piecesHtml.push(`
          <div class="block-piece" style="grid-column:${pt.cc + 1};grid-row:${pt.rr + 1};" data-mandatory="${!!block.isMandatory}" data-overlock="${hasOverlock}" data-linked="${hasActiveLink}" data-legacy-blueprint="${isLegacyBp}" data-is-npc="${!!block.isNpcBlock}">
            <div class="block-piece__inner${ui.selectedPlacedInstance === block.instanceId ? ' is-selected' : ''}${isCompatTarget ? ' is-compat-target' : ''}" style="--block-color:${esc(color)}" data-instance="${esc(block.instanceId)}" data-mandatory="${!!block.isMandatory}" data-activity="${esc(block.activityId || '')}" data-npc="${esc(block.npcId || '')}" title="${esc(name)}${dynamicLinkTip}${block.isMandatory ? '（固定責任塊：可按住拖移換位，不可移除，需外判才可免除）' : '（按住拖移換位／拖出收回 · 左鍵移除 · 右鍵旋轉90°）'}${esc(prefInfo.tooltip)}">
              ${npcAvatarUrl ? `<img class="block-piece__avatar" src="${esc(npcAvatarUrl)}" alt="" draggable="false">` : ''}
              ${isFirst ? `<span class="block-piece__name">${esc(name)}</span>` : ''}
              ${isFirst && npc && npc.is_golden ? '<span class="block-piece__badge">★</span>' : ''}
              ${isFirst && prefInfo.gridTagHtml ? prefInfo.gridTagHtml : ''}
              ${capBadge}
              ${orderBadge}
              ${isLast && block.isMandatory && act && act.canOutsource !== false && act.outsourceCost ? `<button class="block-piece__outsource" type="button" data-outsource="${esc(act.id)}">外判 $${act.outsourceCost}</button>` : ''}
            </div>
          </div>
        `);
      });
    }
    blockLayer.innerHTML = piecesHtml.join('');
    if (linkLayer) {
      linkLayer.innerHTML = renderPortBridgesHtml(activeLinks, overflowLinks, false);
    }

    for (const inner of blockLayer.querySelectorAll('.block-piece__inner')) {
      if (bpPointerDnd) {
        bpPointerDnd.bindPlacedPiece(inner, inner.dataset.instance);
      }
      inner.addEventListener('click', (e) => {
        if (bpPointerDnd && bpPointerDnd.shouldSuppressClick()) return;
        if (e.target.closest('[data-outsource]')) return;
        const instanceId = inner.dataset.instance;
        // 補強 A：觸控裝置改為「點選 → 浮動操作列」，避免手指直接誤觸移除
        if (isCoarsePointer()) {
          if (ui.selectedPlacedInstance === instanceId) {
            ui.selectedPlacedInstance = null;
          } else {
            ui.selectedPlacedInstance = instanceId;
            ui.brush = null;
            renderBrushInfo();
            renderPaletteSelection();
            updateHoverPreview();
          }
          renderBackpackGrid();
          return;
        }
        if (inner.dataset.mandatory === 'true') {
          toast('強制活動無法直接移除，請按「外判」花錢免除！', 'warn');
          return;
        }
        actions.removeBlock(instanceId);
        renderBackpackModal();
      });
      inner.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        const instanceId = inner.dataset.instance;
        const curBlock = (bp.placedBlocks || []).find((b) => b.instanceId === instanceId);
        if (!curBlock) return;
        const nextRot = ((curBlock.rotation || 0) + 1) % 4;
        const res = actions.moveBlock(instanceId, { r: curBlock.r, c: curBlock.c, rotation: nextRot });
        if (!res.ok) {
          toast(res.reason || '原地空間不足以旋轉，請先拖移到空曠處再旋轉！', 'warn');
          return;
        }
        playSfx('block_rotate');
        renderBackpackModal();
        if (curBlock.isMandatory && onboardingUI && typeof onboardingUI.notifyTutorialAction === 'function') {
          onboardingUI.notifyTutorialAction('move_mandatory');
        }
      });
    }
    for (const outBtn of blockLayer.querySelectorAll('[data-outsource]')) {
      outBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const res = actions.outsourceMandatory(outBtn.dataset.outsource);
        if (!res.ok) toast(res.reason || '外判失敗', 'error');
        else toast(`已花費 $${res.cost} 外判強制活動，騰出空間！`, 'success');
        refreshMainView();
        renderBackpackModal();
      });
    }

    syncFloatBar();
  }

  /* ================================================================== */
  /* 補強 A：觸控裝置浮動操作列（旋轉／移除／取消筆刷）                   */
  /* ================================================================== */

  function syncFloatBar() {
    const bar = document.getElementById('bp-float-bar');
    if (!bar) return;
    const { run } = state();
    const bp = run.backpack || {};
    const parts = [];

    if (ui.selectedPlacedInstance) {
      const block = (bp.placedBlocks || []).find((b) => b.instanceId === ui.selectedPlacedInstance);
      if (block) {
        const lockedByMandatory = Boolean(block.isMandatory);
        parts.push('<span class="bp-float-bar__label">已選取方塊</span>');
        parts.push('<button class="px-btn px-btn--small px-btn--accent" type="button" data-float="rotate">🔄 旋轉 90°</button>');
        parts.push(`<button class="px-btn px-btn--small" type="button" data-float="remove"${lockedByMandatory ? ' disabled' : ''}>🗑 移除</button>`);
        parts.push('<button class="px-btn px-btn--small" type="button" data-float="cancel">✕ 取消</button>');
      } else {
        ui.selectedPlacedInstance = null;
      }
    } else if (ui.brush) {
      const tapHint = isCoarsePointer() ? '（點棋盤空格即放）' : '';
      parts.push(`<span class="bp-float-bar__label">已選：${esc(ui.brush.name)}${tapHint}</span>`);
      if (ui.brush.rotatable !== false) {
        parts.push(`<button class="px-btn px-btn--small px-btn--accent" type="button" data-float="rotate-brush">↻ 旋轉（${ui.brush.rotation * 90}°）</button>`);
      }
      parts.push('<button class="px-btn px-btn--small" type="button" data-float="cancel-brush">✕ 取消選擇</button>');
    }

    if (parts.length === 0) {
      bar.hidden = true;
      bar.innerHTML = '';
      return;
    }
    bar.hidden = false;
    bar.innerHTML = parts.join('');
    for (const btn of bar.querySelectorAll('[data-float]')) {
      btn.addEventListener('click', () => handleFloatAction(btn.dataset.float));
    }
  }

  function handleFloatAction(action) {
    if (action === 'rotate' || action === 'remove') {
      const instanceId = ui.selectedPlacedInstance;
      if (!instanceId) return;
      const { run } = state();
      const block = (run.backpack.placedBlocks || []).find((b) => b.instanceId === instanceId);
      if (!block || (action === 'remove' && block.isMandatory)) {
        ui.selectedPlacedInstance = null;
        renderBackpackGrid();
        return;
      }
      if (action === 'rotate') {
        const nextRot = ((block.rotation || 0) + 1) % 4;
        const res = actions.moveBlock(instanceId, { r: block.r, c: block.c, rotation: nextRot });
        if (!res.ok) {
          toast(res.reason || '原地空間不足以旋轉，請先拖移到空曠處再旋轉！', 'warn');
          return;
        }
        playSfx('block_rotate');
        renderBackpackModal();
        if (block.isMandatory && onboardingUI && typeof onboardingUI.notifyTutorialAction === 'function') {
          onboardingUI.notifyTutorialAction('move_mandatory');
        }
        return;
      } else {
        actions.removeBlock(instanceId);
        ui.selectedPlacedInstance = null;
      }
      renderBackpackModal();
      return;
    }
    if (action === 'rotate-brush') {
      rotateCurrentBrush();
      return;
    }
    if (action === 'cancel-brush' || action === 'cancel') {
      ui.brush = null;
      ui.selectedPlacedInstance = null;
      ui.hoverCell = null;
      renderBrushInfo();
      renderPaletteSelection();
      updateHoverPreview();
      renderBackpackGrid();
    }
  }

  /** 右側親友表：摯友圖象＋他的陪伴方塊，關係（好感）愈好排得愈高 */
  function buildRelationsRosterHtml() {
    const { run } = state();
    const roster = (gameData.npcs || [])
      .filter((n) => {
        const st = run.npcState && run.npcState[n.id];
        return st && st.met && !st.deceased;
      })
      .map((npc) => ({ npc, sub: run.npcState[npc.id] || {} }))
      .sort((a, b) => num(b.sub.affection) - num(a.sub.affection));

    if (roster.length === 0) {
      return `<section class="relations-roster">
        <div class="panel-subtitle">💞 親友表（關係愈好排得愈高）</div>
        <div class="empty-note">尚未結識任何親友。推進人生、上學或外出社交即可結識夥伴。</div>
      </section>`;
    }

    const shown = roster.slice(0, 12);
    const rows = shown
      .map(({ npc, sub }) => {
        const def = getLiveNpcBlockDef(npc);
        const portrait = resolveNpcPortrait(npc, run.age, 'normal', gameData.assetsManifest);
        const pInfo =
          typeof actions.getBlockPortInfo === 'function'
            ? actions.getBlockPortInfo('npc', npc.id, 0)
            : { rotatedPorts: {} };
        const color = (PORT_CATEGORY_META[resolvePortCategoryFromPorts(pInfo.rotatedPorts)] || PORT_CATEGORY_META.rest).color;
        const aff = Math.round(num(sub.affection));
        const pct = Math.max(0, Math.min(100, aff));
        const shape = def ? miniShapeHtml(def.shape, color, 'relations-roster__shape', pInfo.rotatedPorts) : '';
        return `
          <li class="relations-roster__row" data-npc="${esc(npc.id)}" title="${esc(def ? def.name : npc.name)}｜好感 ${aff}">
            ${
              portrait
                ? `<img class="relations-roster__avatar" src="${esc(portrait)}" alt="${esc(npc.name)}" loading="lazy">`
                : '<span class="relations-roster__avatar relations-roster__avatar--empty"></span>'
            }
            <div class="relations-roster__body">
              <div class="relations-roster__name">${esc(npc.name)}</div>
              <div class="relations-roster__bar"><span style="width:${pct}%;background:${esc(color)}"></span></div>
              <div class="relations-roster__meta">💗 好感 ${aff}${def ? ` · ${(def.shape || [[1]]).flat().filter((v) => v === 1).length} 格` : ''}</div>
            </div>
            ${shape}
          </li>
        `;
      })
      .join('');

    const hidden = roster.length - shown.length;
    return `<section class="relations-roster">
      <div class="panel-subtitle">💞 親友表（關係愈好排得愈高，共 ${roster.length} 位）</div>
      <ul class="relations-roster__list">${rows}</ul>
      ${hidden > 0 ? `<div class="empty-note">另有 ${hidden} 位摯友依好感排序未顯示。</div>` : ''}
    </section>`;
  }

  function renderBackpackSummary() {
    const { run } = state();
    const summaryEl = document.getElementById('backpack-summary');
    if (!summaryEl) return;
    const ev = actions.evaluateBackpack();
    const costs = ev.totalCosts || {};

    const maxHealth = calcMaxHealth(run);

    /* U3：即時結算由「只列消耗」升級為「目前 → 預計淨變化」，拖入方塊立刻看到數值跳動。
       預估採基礎成效 ×1.0（實際結算會再乘上發揮度、特性、世界線與事件加成）。 */
    const pbByInstance = new Map((ev.perBlockSummary || []).map((pb) => [pb.instanceId, pb]));
    const gains = { energy: 0, health: 0, mood: 0, money: 0 };
    const skillGains = {};
    const attrGains = {};
    let loveCount = 0;
    let dislikeCount = 0;
    let companionCount = 0;

    for (const block of run.backpack.placedBlocks || []) {
      if (!block) continue;
      const pb = pbByInstance.get(block.instanceId) || null;
      const eff = (pb && pb.effects) || {};
      const expMult = Math.max(1, num(pb && pb.expMult, 1));
      const actDef = block.activityId ? (gameData.activities || []).find((a) => a.id === block.activityId) : null;
      const prefFx = block.isNpcBlock ? null : getBlockPreferenceEffect(run, block, actDef, gameData);
      const moodPosMult = Math.max(0, num(prefFx && prefFx.positiveMoodMult, 1));

      for (const key of ['energy', 'health']) {
        const raw = num(eff[key]);
        if (raw !== 0) gains[key] += raw > 0 ? raw * expMult : raw;
      }
      const rawMood = num(eff.mood);
      if (rawMood !== 0) gains.mood += rawMood > 0 ? rawMood * expMult * moodPosMult : rawMood;
      gains.money += num(eff.money) * expMult;

      if (eff.skills && typeof eff.skills === 'object') {
        for (const [k, v] of Object.entries(eff.skills)) {
          const xp = num(v);
          if (xp > 0) skillGains[k] = num(skillGains[k]) + Math.round(xp * expMult * Math.max(1, num(prefFx && prefFx.skillXpMult, 1)));
        }
      }
      if (eff.attributes && typeof eff.attributes === 'object') {
        for (const [k, v] of Object.entries(eff.attributes)) {
          if (num(v) > 0) attrGains[k] = num(attrGains[k]) + Math.round(num(v) * expMult);
        }
      }

      if (prefFx && prefFx.relation === 'love') {
        loveCount += 1;
        gains.mood += num(prefFx.moodDelta);
      } else if (prefFx && prefFx.relation === 'dislike') {
        dislikeCount += 1;
        gains.mood += num(prefFx.moodDelta);
      }
      if (block.isNpcBlock && !block.isChildBlock) companionCount += 1;
    }

    const rowMeta = [
      {
        key: 'energy',
        label: '精力',
        kind: 'energy',
        max: 100,
        hint: '過低：技能經驗 -30%、檢定變難',
        desc: '精力：本回合行動體力。過低會讓技能經驗 -30%、事件檢定變難；完全沒安排休息／娛樂還會觸發過勞鎖格。',
      },
      {
        key: 'money',
        label: '金錢',
        kind: 'money',
        max: Math.max(500, num(run.money)),
        hint: '不足：無法支付本回合排程',
        desc: '金錢：生活與投資資金。上床結算時若不足以支付本回合排程，本回合將無法執行。',
      },
      {
        key: 'health',
        label: '健康',
        kind: 'health',
        max: maxHealth,
        hint: '過低：亞健康紅燈、提前老化',
        desc: '健康：壽命底線。過低會亮亞健康紅燈並提前老化鎖格，再低將強制住院並鎖定下回合背包格。',
      },
      {
        key: 'mood',
        label: '心態',
        kind: 'mood',
        max: 100,
        hint: '過低：好感 -40%、現金流 -25%',
        desc: '心態：發揮狀態。過低會讓親友好感 -40%、職場與企業現金流 -25%。',
      },
    ];

    const barRow = (meta) => {
      const cur = num(run[meta.key]);
      const cost = num(costs[meta.key]);
      const gain = num(gains[meta.key]);
      const net = Math.round(gain - cost);
      const after = Math.max(0, Math.min(meta.max, cur - cost + gain));
      const isOver = cost > cur;
      const pct = Math.min(100, Math.round((after / Math.max(1, meta.max)) * 100));
      const tone = net > 0 ? 'is-up' : net < 0 ? 'is-down' : 'is-flat';
      const showMoney = meta.kind === 'money';
      const fmt = (v) => (showMoney ? formatMoneyShort(v) : String(Math.round(v)));
      const deltaText = net === 0 ? `${showMoney ? '$' : ''}0` : `${net > 0 ? '+' : '-'}${fmt(Math.abs(net))}`;
      return `
        <div class="resource-row" title="${esc(meta.desc)}">
          <span class="resource-row__label">${meta.label}</span>
          <div class="resource-bar">
            <span class="resource-bar__fill${isOver ? ' is-over' : ''}" data-kind="${meta.kind}" style="width:${pct}%"></span>
            <span class="resource-bar__text"><span class="resource-bar__text-inner">${fmt(cur)} → ${fmt(after)} <b class="bp-delta ${tone}">${deltaText}</b></span></span>
          </div>
          <span class="resource-row__hint">${meta.hint}</span>
        </div>
      `;
    };

    /* 本回預期收穫膠囊：拖入方塊即時回饋技能、屬性、收入與親友互動 */
    const gainPills = [];
    for (const [k, v] of Object.entries(skillGains)) {
      if (v > 0) gainPills.push(`<span class="bp-gain-pill">📘 ${esc(SKILL_LABELS[k] || k)} +${v}</span>`);
    }
    for (const [k, v] of Object.entries(attrGains)) {
      if (v > 0) gainPills.push(`<span class="bp-gain-pill">✨ ${esc(ATTR_LABELS[k] || k)} +${v}</span>`);
    }
    if (gains.money > 0) gainPills.push(`<span class="bp-gain-pill">💰 ${esc(formatMoneyShort(Math.round(gains.money)))}</span>`);
    if (companionCount > 0) gainPills.push(`<span class="bp-gain-pill">💗 親友互動 ×${companionCount}</span>`);
    if (loveCount > 0) gainPills.push(`<span class="bp-gain-pill is-love">💖 熱愛領域 ×${loveCount}</span>`);
    if (dislikeCount > 0) gainPills.push(`<span class="bp-gain-pill is-dislike">💔 排斥領域 ×${dislikeCount}</span>`);

    const mandatoryPlaced = (run.backpack.placedBlocks || [])
      .filter((b) => b.isMandatory)
      .map((b) => (gameData.activities || []).find((a) => a.id === b.activityId))
      .filter(Boolean);
    const outsourceableMandatory = mandatoryPlaced.filter((a) => a.canOutsource !== false && a.outsourceCost > 0);
    const fixedMandatory = mandatoryPlaced.filter((a) => a.canOutsource === false);

    const warnings = [];
    if (ev.overdraftCount > 0) {
      warnings.push(`<div class="warn-box warn-box--warn">⚠ 灰格透支 ${ev.overdraftCount} 格 → 下回合額外隨機鎖死 <strong>${ev.nextTurnOverdraftPenalty}</strong> 格！</div>`);
    }
    if (ev.overworkDebuff) {
      warnings.push(`<div class="warn-box warn-box--danger">⚠ 未安排任何休息/娛樂：觸發過勞 Debuff（下回合鎖死 4 格）！</div>`);
    } else {
      warnings.push(`<div class="warn-box warn-box--ok">✓ 已安排休息/娛樂，無過勞風險</div>`);
    }

    // 需求五：中央病變灰格狀態與治療入口（與邊緣老化鎖格明確區隔）
    const lesion = typeof actions.getLesionSummary === 'function' ? actions.getLesionSummary() : null;
    if (lesion && num(lesion.active) > 0) {
      warnings.push(`<div class="warn-box warn-box--lesion">🫀 中央病變灰格 <strong>${num(lesion.active)}/${num(lesion.maxCells, 6)}</strong> 格 · 帶病共存 ${num(lesion.coexist)} 格 · 下回合生成機率 ${Math.round(num(lesion.chance) * 100)}%</div>`);
    }

    const bonuses = (ev.adjacencyBonuses || []).map(
      (b) => `<li data-tone="${b.type === 'shuraba' ? 'conflict' : b.type === 'npc_overflow' ? 'overflow' : 'bonus'}">${esc(b.desc)}</li>`
    );
    const { meta } = state();
    const trackChips = Object.entries(TRACK_LABELS)
      .map(([k, lbl]) => {
        const isSurfer = (run.eraSurferTracks || []).includes(k);
        const streak = num(run.trackStreaks?.[k]);
        return `<span class="track-chip${isSurfer ? ' is-surfer' : ''}">${esc(lbl)} ${isSurfer ? '★×1.5' : `${streak}/3`}</span>`;
      })
      .join('');

    const activeLinkCount = (ev.activeLinks || []).length;
    const overflowLinkCount = (ev.overflowLinks || []).length;
    const hasLinkDetails = bonuses.length > 0 || activeLinkCount > 0 || overflowLinkCount > 0;

    const vitalsBarEl = document.getElementById('backpack-vitals-bar');
    if (vitalsBarEl) {
      vitalsBarEl.innerHTML = `
        <div class="bp-vitals-grid">
          ${rowMeta.map(barRow).join('')}
        </div>
        <div class="bp-vitals-warnings">${warnings.join('')}</div>
      `;
    }

    summaryEl.innerHTML = `
      <div class="bp-summary-bottom__head">
        <span class="panel-subtitle">本回預期收穫（基礎成效 ×1.0 預估）</span>
        ${fixedMandatory.length > 0 ? `<span class="bp-summary-note">必做：${fixedMandatory.map((a) => esc(a.name)).join('、')}</span>` : ''}
      </div>
      ${
        gainPills.length > 0
          ? `<div class="bp-gain-pills">${gainPills.join('')}</div>`
          : '<div class="empty-note">把左側活動或右側親友方塊拖進棋盤，這裡會即時顯示本回預期技能與收穫。</div>'
      }
      ${outsourceableMandatory.length > 0 || (lesion && lesion.cells && lesion.cells.length > 0) ? `
        <div class="bp-bottom-actions">
          ${outsourceableMandatory.map((a) => `<button class="px-btn px-btn--tiny px-btn--accent" type="button" data-summary-outsource="${esc(a.id)}">外判「${esc(a.name)}」($${a.outsourceCost})</button>`).join('')}
          ${(lesion && lesion.cells ? lesion.cells : []).map((k) => `<button class="px-btn px-btn--tiny" type="button" data-summary-lesion="${esc(k)}">🫀 治療病變 ${esc(k)}</button>`).join('')}
        </div>
      ` : ''}
      <div class="bp-bottom-folds">
        <details class="bp-summary-fold"${hasLinkDetails ? ' open' : ''}>
          <summary class="bp-summary-fold__head">插頭接通與相鄰效應 (⚡${activeLinkCount}${overflowLinkCount ? ` · 🔒${overflowLinkCount}` : ''})</summary>
          <div class="bp-summary-fold__body">
            ${bonuses.length ? `<ul class="effect-list">${bonuses.join('')}</ul>` : '<div class="empty-note">將左側活動與右側親友的同色（或白色萬用）插頭對齊相鄰即可發光接通！</div>'}
          </div>
        </details>
        <details class="bp-summary-fold">
          <summary class="bp-summary-fold__head">元敘事與浪潮複利 · 偏移 ${num(run.worldlineDrift)}/3 · 遺物 ${(meta.equippedEraRelics || []).length}/3</summary>
          <div class="bp-summary-fold__body">
            <div class="drift-meter">世界線偏移：${num(run.worldlineDrift)}/3 · 遺物 ${(meta.equippedEraRelics || []).length}/3 · 金箔券 ${num(meta.oracleFoilTickets)} 張${num(run.twinCalamityFlags?.insightCards) > 0 ? ` · 頓悟卡 ×${num(run.twinCalamityFlags.insightCards)}` : ''}</div>
            <div class="track-strip">${trackChips}</div>
            <div class="legend-row">
              <span class="lg-green">合法</span>
              <span class="lg-orange">透支灰格(×3)</span>
              <span class="lg-red">重疊/越界</span>
              <span class="lg-lesion">病變灰格(可治療)</span>
            </div>
          </div>
        </details>
      </div>
    `;

    for (const btn of summaryEl.querySelectorAll('[data-summary-lesion]')) {
      btn.addEventListener('click', () => openLesionModal(btn.dataset.summaryLesion));
    }
    for (const btn of summaryEl.querySelectorAll('[data-summary-outsource]')) {
      btn.addEventListener('click', () => {
        const res = actions.outsourceMandatory(btn.dataset.summaryOutsource);
        if (!res.ok) toast(res.reason || '外判失敗', 'error');
        else toast(`已花費 $${res.cost} 外判強制活動！`, 'success');
        refreshMainView();
        renderBackpackModal();
      });
    }
  }

  function renderPortLegendMode() {
    const bar = document.getElementById('port-legend-bar');
    if (!bar) return;
    const { run } = state();
    if (num(run?.age, 6) < 13) {
      bar.innerHTML = `<span class="port-legend-tip">🌱 童年期（6–12 歲）：親友擺在活動旁邊（上下左右相鄰）即直接連攜；13 歲起啟用人物喜好色配對！</span>`;
    } else {
      bar.innerHTML = `
        <span class="port-legend-item"><i class="port-dot port-dot--art"></i>🎨 藝文</span>
        <span class="port-legend-item"><i class="port-dot port-dot--study_work"></i>📘 學工</span>
        <span class="port-legend-item"><i class="port-dot port-dot--social"></i>💬 社交</span>
        <span class="port-legend-item"><i class="port-dot port-dot--invest_home"></i>💰 投家</span>
        <span class="port-legend-item"><i class="port-dot port-dot--omni"></i>⚪ 休閒百搭</span>
        <span class="port-legend-tip">把親友貼近其喜好色活動即連攜（不再限插頭方向，旋轉純用來拼形狀）</span>
      `;
    }
  }

  function arePortsCompatibleForList(actKind, actId, npcKind, npcId, runAge) {
    if (num(runAge, 6) < 13) return true;
    if (typeof actions.getBlockPortInfo !== 'function') return true;
    const actPorts = actions.getBlockPortInfo(actKind, actId, 0)?.rotatedPorts || {};
    const npcPorts = actions.getBlockPortInfo(npcKind, npcId, 0)?.rotatedPorts || {};
    const actTypes = ['N', 'E', 'S', 'W'].map((d) => actPorts[d]).filter(Boolean);
    const npcTypes = ['N', 'E', 'S', 'W'].map((d) => npcPorts[d]).filter(Boolean);
    return actTypes.some((a) => npcTypes.some((b) => a === b || a === 'omni' || b === 'omni'));
  }

  function autoPickCompatibleActForList(npcKind, npcId) {
    const { run } = state();
    const placed = Array.isArray(run?.backpack?.placedBlocks) ? run.backpack.placedBlocks : [];
    const acts = placed.filter((b) => b && !b.isNpcBlock);
    const orderedActs = [];
    if (ui.openCompanionPickerActId) {
      const picked = acts.find((a) => a.instanceId === ui.openCompanionPickerActId);
      if (picked) orderedActs.push(picked);
    }
    for (const a of acts) {
      if (!orderedActs.includes(a) && !a.isMandatory) orderedActs.push(a);
    }
    for (const a of acts) {
      if (!orderedActs.includes(a)) orderedActs.push(a);
    }
    for (const act of orderedActs) {
      const actPortInfo = typeof actions.getBlockPortInfo === 'function'
        ? actions.getBlockPortInfo('activity', act.activityId, 0)
        : { maxCompanions: 1 };
      const maxComp = num(actPortInfo.maxCompanions, 1);
      if (maxComp <= 0) continue;
      const curPaired = placed.filter((b) => b && b.isNpcBlock && b.pairedActivityInstanceId === act.instanceId).length;
      if (curPaired >= maxComp) continue;
      if (arePortsCompatibleForList('activity', act.activityId, npcKind, npcId, run?.age)) {
        return act;
      }
    }
    return null;
  }

  function handleListModePaletteClick(btn) {
    if (typeof actions.addBlockListMode !== 'function') return;
    const kind = btn.dataset.kind;
    const id = btn.dataset.id;
    if (!kind || !id) return;
    let spec = null;
    let autoAct = null;
    if (kind === 'child') {
      autoAct = autoPickCompatibleActForList('child', id);
      spec = { isNpcBlock: true, isChildBlock: true, childId: id, pairedActivityInstanceId: autoAct ? autoAct.instanceId : null };
    } else if (kind === 'npc') {
      autoAct = autoPickCompatibleActForList('npc', id);
      spec = { isNpcBlock: true, npcId: id, pairedActivityInstanceId: autoAct ? autoAct.instanceId : null };
    } else {
      spec = { activityId: id };
    }
    const res = actions.addBlockListMode(spec);
    if (!res || !res.ok) {
      toast(res?.reason || '無法加入行程', 'warn');
      return;
    }
    playSfx('block_place');
    const info = buildBrushFromPlacedBlock(res.block.instanceId);
    const cells = (res.block.shape || [[1]]).flat().filter((v) => v === 1).length || 1;
    if (autoAct && res.pairedActivityInstanceId) {
      const actInfo = buildBrushFromPlacedBlock(autoAct.instanceId);
      toast(`✨ 已將「${info?.name || id}」加入並搭檔「${actInfo?.name || '活動'}」（＋${cells} 格）`, 'gold');
    } else {
      toast(`已加入「${info?.name || id}」（佔 ${cells} 格）`, 'info');
    }
    renderBackpackModal();
  }

  function renderBackpackListView() {
    const view = document.getElementById('backpack-list-view');
    if (!view) return;
    const { run } = state();
    const cap = typeof actions.getListModeCapacity === 'function'
      ? actions.getListModeCapacity()
      : { gridSize: '7x7', totalCells: 49, lockedCount: 0, availableCells: 49, usedCells: 0, remainingCells: 49 };
    const ev = actions.evaluateBackpack();
    const activeLinks = ev.activeLinks || [];
    const placed = Array.isArray(run?.backpack?.placedBlocks) ? run.backpack.placedBlocks.filter(Boolean) : [];
    const activities = placed.filter((b) => !b.isNpcBlock);
    const npcs = placed.filter((b) => b.isNpcBlock);

    const headMeta = document.getElementById('backpack-head-meta');
    if (headMeta) {
      const st = STAGE_META[run.stage] || STAGE_META.student;
      headMeta.textContent = `${st.label} · 輕鬆行程表 · 已用 ${cap.usedCells}/${cap.availableCells} 格 · 連攜 ${activeLinks.length} 條 · 盤纏 $${num(run.money)}`;
    }
    const hint = document.getElementById('backpack-brush-hint');
    if (hint) {
      hint.textContent = '📋 輕鬆行程表模式：點擊左側活動或右側親友即可加入，免去拼格與旋轉';
    }
    const statusEl = document.getElementById('backpack-status');
    if (statusEl) {
      statusEl.textContent = `剩餘 ${cap.remainingCells} 格可用`;
    }

    const countShapeCells = (shape) => (Array.isArray(shape) ? shape.flat().filter((v) => v === 1).length || 1 : 1);
    const pct = Math.min(100, Math.round((cap.usedCells / Math.max(1, cap.availableCells)) * 100));
    const isFull = cap.remainingCells === 0;
    const ageNow = num(run?.age, 6);

    const metNpcs = (gameData.npcs || []).filter((n) => {
      const st = run.npcState && run.npcState[n.id];
      return st && st.met && !st.deceased && (n.deadlineAge === undefined || ageNow <= num(n.deadlineAge));
    });
    const childBlocks = typeof actions.getChildCompanionBlockDefs === 'function'
      ? actions.getChildCompanionBlockDefs()
      : [];
    const placedNpcIds = new Set(npcs.filter((b) => !b.isChildBlock && b.npcId).map((b) => b.npcId));
    const placedChildIds = new Set(npcs.filter((b) => b.isChildBlock && b.childId).map((b) => b.childId));

    const actIdSet = new Set(activities.map((a) => a.instanceId));
    const soloNpcs = npcs.filter((n) => !n.pairedActivityInstanceId || !actIdSet.has(n.pairedActivityInstanceId));

    const actCardsHtml = activities.map((act) => {
      const info = buildBrushFromPlacedBlock(act.instanceId) || { name: act.activityId, cost: {}, shape: act.shape };
      const actCells = countShapeCells(act.shape || info.shape);
      const actDef = (gameData.activities || []).find((a) => a.id === act.activityId) || null;
      const effCost = act.isMandatory && actDef && typeof actions.outsourceMandatory === 'function'
        ? (num(run.skills?.work) >= 60 ? 0 : num(actDef.outsourceCost))
        : 0;
      const canOutsource = Boolean(act.isMandatory && actDef && actDef.canOutsource !== false);
      const portInfo = typeof actions.getBlockPortInfo === 'function'
        ? actions.getBlockPortInfo('activity', act.activityId, 0)
        : { rotatedPorts: {}, maxCompanions: 1 };
      const maxComp = num(portInfo.maxCompanions, 1);
      const pTags = formatPortTagsHtml(portInfo.rotatedPorts, maxComp, false);
      const pairedHere = npcs.filter((n) => n.pairedActivityInstanceId === act.instanceId);
      const pickerOpen = ui.openCompanionPickerActId === act.instanceId;

      const rightAction = act.isMandatory
        ? (canOutsource
            ? `<button class="px-btn px-btn--tiny px-btn--accent" type="button" data-list-outsource="${esc(act.activityId)}">外判 ($${effCost})</button>`
            : '<span class="px-tag">固定責任</span>')
        : `<button class="px-btn px-btn--tiny" type="button" data-list-remove="${esc(act.instanceId)}">移除</button>`;

      const pairedChipsHtml = pairedHere.map((nBlock) => {
        const nInfo = buildBrushFromPlacedBlock(nBlock.instanceId) || { name: nBlock.npcId || nBlock.childId };
        const nCells = countShapeCells(nBlock.shape);
        return `
          <span class="bp-list-comp-chip">
            <span>🤝 ${esc(nInfo.name)} (${nCells}格)</span>
            <button class="bp-list-comp-chip__unpair" type="button" data-list-unpair="${esc(nBlock.instanceId)}" title="取消搭檔（保留單獨陪伴）" aria-label="取消搭檔">×</button>
          </span>
        `;
      }).join('');

      let pickerHtml = '';
      if (pickerOpen && maxComp > 0 && pairedHere.length < maxComp) {
        const opts = [];
        for (const sn of soloNpcs) {
          const snInfo = buildBrushFromPlacedBlock(sn.instanceId) || { name: sn.npcId };
          const nKind = sn.isChildBlock ? 'child' : 'npc';
          const nId = sn.isChildBlock ? sn.childId : sn.npcId;
          const compat = arePortsCompatibleForList('activity', act.activityId, nKind, nId, ageNow);
          opts.push(`
            <button class="bp-list-picker__opt" type="button" data-list-pair-existing="${esc(sn.instanceId)}" data-target-act="${esc(act.instanceId)}" ${compat ? '' : 'disabled title="13 歲後興趣色系不合"'}>
              <span>🔗 ${esc(snInfo.name)}（場上指派）</span>
            </button>
          `);
        }
        for (const npc of metNpcs) {
          if (placedNpcIds.has(npc.id)) continue;
          const def = getLiveNpcBlockDef(npc);
          const nCells = countShapeCells(def?.shape);
          const compat = arePortsCompatibleForList('activity', act.activityId, 'npc', npc.id, ageNow);
          const hasSpace = nCells <= cap.remainingCells;
          const reason = !compat ? '色系不合' : (!hasSpace ? '剩餘格數不足' : '');
          opts.push(`
            <button class="bp-list-picker__opt" type="button" data-list-add-pair-kind="npc" data-list-add-pair-id="${esc(npc.id)}" data-target-act="${esc(act.instanceId)}" ${compat && hasSpace ? '' : `disabled title="${esc(reason)}"`}>
              <span>＋ ${esc(npc.name)} (${nCells}格)${reason ? ` · ${reason}` : ''}</span>
            </button>
          `);
        }
        for (const cDef of childBlocks) {
          if (placedChildIds.has(cDef.childId)) continue;
          const cCells = countShapeCells(cDef.shape);
          const hasSpace = cCells <= cap.remainingCells;
          opts.push(`
            <button class="bp-list-picker__opt" type="button" data-list-add-pair-kind="child" data-list-add-pair-id="${esc(cDef.childId)}" data-target-act="${esc(act.instanceId)}" ${hasSpace ? '' : 'disabled title="剩餘格數不足"'}>
              <span>＋ ${esc(cDef.name)} (${cCells}格)${hasSpace ? '' : ' · 格數不足'}</span>
            </button>
          `);
        }
        pickerHtml = `
          <div class="bp-list-picker">
            ${opts.length > 0 ? opts.join('') : '<span class="bp-list-comp-lbl">目前無可邀請的同色或已結識親友（先認識更多人物吧！）</span>'}
          </div>
        `;
      }

      const companionsHtml = maxComp <= 0
        ? '<div class="bp-list-card__companions"><span class="bp-list-comp-lbl">🧘 獨處活動（不可搭檔）</span></div>'
        : `
          <div class="bp-list-card__companions">
            <span class="bp-list-comp-lbl">👥 搭檔 ${pairedHere.length}/${maxComp}：</span>
            ${pairedChipsHtml}
            ${pairedHere.length < maxComp ? `<button class="px-btn px-btn--tiny px-btn--gold" type="button" data-list-toggle-picker="${esc(act.instanceId)}">${pickerOpen ? '收起名單' : '＋ 邀親友搭檔'}</button>` : ''}
          </div>
          ${pickerHtml}
        `;

      return `
        <article class="bp-list-card${act.isMandatory ? ' is-mandatory' : ''}">
          <div class="bp-list-card__head">
            <div class="bp-list-card__title-wrap">
              <span class="bp-list-card__name">${act.isMandatory ? '🔒 ' : ''}${esc(info.name)}</span>
              <span class="bp-list-card__cells">佔 ${actCells} 格</span>
              ${pTags ? `<span class="port-tag-row">${pTags}</span>` : ''}
            </div>
            ${rightAction}
          </div>
          <div class="bp-list-card__meta">
            <span>消耗：${esc(formatCostText(info.cost))}</span>
          </div>
          ${companionsHtml}
        </article>
      `;
    }).join('');

    const soloHtml = soloNpcs.length > 0
      ? `
        <section class="bp-list-solo">
          <div class="bp-list-solo__head">🙋 單獨陪伴親友（尚未指定活動搭檔，結算時只計基礎陪伴）</div>
          ${soloNpcs.map((sn) => {
            const snInfo = buildBrushFromPlacedBlock(sn.instanceId) || { name: sn.npcId || sn.childId };
            const nCells = countShapeCells(sn.shape);
            const nKind = sn.isChildBlock ? 'child' : 'npc';
            const nId = sn.isChildBlock ? sn.childId : sn.npcId;
            const availAct = activities.find((a) => {
              const pInfo = typeof actions.getBlockPortInfo === 'function' ? actions.getBlockPortInfo('activity', a.activityId, 0) : { maxCompanions: 1 };
              const mx = num(pInfo.maxCompanions, 1);
              const cur = npcs.filter((x) => x.pairedActivityInstanceId === a.instanceId).length;
              return mx > 0 && cur < mx && arePortsCompatibleForList('activity', a.activityId, nKind, nId, ageNow);
            });
            const availInfo = availAct ? buildBrushFromPlacedBlock(availAct.instanceId) : null;
            return `
              <div class="bp-list-solo__row">
                <span>${esc(snInfo.name)}（佔 ${nCells} 格）</span>
                <div class="foot-actions">
                  ${availAct ? `<button class="px-btn px-btn--tiny px-btn--gold" type="button" data-list-pair-existing="${esc(sn.instanceId)}" data-target-act="${esc(availAct.instanceId)}">🔗 搭檔「${esc(availInfo?.name || '活動')}」</button>` : ''}
                  <button class="px-btn px-btn--tiny" type="button" data-list-remove="${esc(sn.instanceId)}">移除</button>
                </div>
              </div>
            `;
          }).join('')}
        </section>
      `
      : '';

    view.innerHTML = `
      <div class="bp-list-cap">
        <div class="bp-list-cap__top">
          <strong>📅 本回時間格數預算（${esc(cap.gridSize)} 規模）</strong>
          <span class="bp-list-cap__nums">${cap.usedCells} / ${cap.availableCells} 格（剩餘 ${cap.remainingCells} 格）</span>
        </div>
        <div class="bp-list-cap__bar"><div class="bp-list-cap__fill${isFull ? ' is-full' : ''}" style="width:${pct}%"></div></div>
        <div class="bp-list-cap__sub">
          ${cap.lockedCount > 0 ? `已扣除老化／遠征／病變鎖格 ${cap.lockedCount} 格 · ` : ''}${ageNow < 13 ? '🌱 童年期（6–12 歲）：搭檔不限色系皆可連攜！' : '🎨 13 歲起：須與親友喜好色相符（或休閒百搭）才能發動雙倍連攜。'}
        </div>
      </div>
      ${activities.length > 0 ? `<div class="bp-list-cards">${actCardsHtml}</div>` : '<div class="bp-list-empty">尚未安排活動，點擊左側「可用方塊」即可直接加入行程表！</div>'}
      ${soloHtml}
    `;

    for (const btn of view.querySelectorAll('[data-list-remove]')) {
      btn.addEventListener('click', () => {
        const res = actions.removeBlock(btn.dataset.listRemove);
        if (!res?.ok) toast(res?.reason || '無法移除', 'warn');
        else playSfx('click');
        renderBackpackModal();
      });
    }
    for (const btn of view.querySelectorAll('[data-list-outsource]')) {
      btn.addEventListener('click', () => {
        const res = actions.outsourceMandatory(btn.dataset.listOutsource);
        if (!res?.ok) toast(res?.reason || '外判失敗', 'error');
        else toast(`已花費 $${res.cost} 外判強制活動！`, 'success');
        refreshMainView();
        renderBackpackModal();
      });
    }
    for (const btn of view.querySelectorAll('[data-list-unpair]')) {
      btn.addEventListener('click', () => {
        const res = typeof actions.setNpcPairedActivity === 'function'
          ? actions.setNpcPairedActivity(btn.dataset.listUnpair, null)
          : { ok: false };
        if (res?.ok) playSfx('click');
        renderBackpackModal();
      });
    }
    for (const btn of view.querySelectorAll('[data-list-toggle-picker]')) {
      btn.addEventListener('click', () => {
        const id = btn.dataset.listTogglePicker;
        ui.openCompanionPickerActId = ui.openCompanionPickerActId === id ? null : id;
        renderBackpackListView();
      });
    }
    for (const btn of view.querySelectorAll('[data-list-pair-existing]')) {
      btn.addEventListener('click', () => {
        const npcInstId = btn.dataset.listPairExisting;
        const targetActId = btn.dataset.targetAct;
        const res = typeof actions.setNpcPairedActivity === 'function'
          ? actions.setNpcPairedActivity(npcInstId, targetActId)
          : { ok: false };
        if (!res?.ok) toast(res?.reason || '無法搭檔', 'warn');
        else playSfx('block_place');
        ui.openCompanionPickerActId = null;
        renderBackpackModal();
      });
    }
    for (const btn of view.querySelectorAll('[data-list-add-pair-kind]')) {
      btn.addEventListener('click', () => {
        if (typeof actions.addBlockListMode !== 'function') return;
        const k = btn.dataset.listAddPairKind;
        const id = btn.dataset.listAddPairId;
        const targetActId = btn.dataset.targetAct;
        const spec = k === 'child'
          ? { isNpcBlock: true, isChildBlock: true, childId: id, pairedActivityInstanceId: targetActId }
          : { isNpcBlock: true, npcId: id, pairedActivityInstanceId: targetActId };
        const res = actions.addBlockListMode(spec);
        if (!res?.ok) {
          toast(res?.reason || '無法加入搭檔', 'warn');
          return;
        }
        playSfx('block_place');
        ui.openCompanionPickerActId = null;
        renderBackpackModal();
      });
    }
  }

  function renderBackpackModal() {
    const listMode = isListScheduleMode();
    const modal = document.getElementById('modal-backpack');
    if (modal) modal.classList.toggle('is-list-mode', listMode);
    for (const btn of document.querySelectorAll('#bp-mode-toggle [data-schedule-mode]')) {
      const active = (btn.dataset.scheduleMode === 'list') === listMode;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-selected', active ? 'true' : 'false');
    }
    const gridWrap = document.querySelector('#modal-backpack .grid-wrap');
    const listView = document.getElementById('backpack-list-view');
    if (gridWrap) gridWrap.hidden = listMode;
    if (listView) listView.hidden = !listMode;

    renderBackpackPalette();
    renderBackpackNpcPanel();
    renderBrushInfo();
    if (listMode) {
      renderBackpackListView();
    } else {
      renderBackpackGrid();
    }
    renderBackpackSummary();
    renderPortLegendMode();
    if (bpPresetsUI) bpPresetsUI.renderPresetBar();
    syncQuickResolveControls();
  }

  function syncQuickResolveControls() {
    const { meta } = state();
    const unlocked = typeof actions.isQuickResolveUnlocked === 'function' && actions.isQuickResolveUnlocked();
    const enabled = Boolean(unlocked && meta?.uiPrefs?.quickResolve);
    const autoSafeMinor = Boolean(unlocked && meta?.uiPrefs?.autoSafeMinorEvents);
    const btnQuick = document.getElementById('btn-toggle-quick-resolve');
    const btnFast = document.getElementById('btn-fast-forward');
    const chkSafe = document.getElementById('chk-auto-safe-minor');
    const wrapSafe = document.getElementById('wrap-auto-safe-minor');
    if (btnQuick) {
      btnQuick.disabled = !unlocked;
      btnQuick.textContent = unlocked
        ? (enabled ? '⚡ 極速結算：開' : '⚡ 極速結算：關')
        : '🔒 極速結算（40歲/2周目解鎖）';
      btnQuick.classList.toggle('px-btn--accent', enabled);
    }
    if (chkSafe) {
      chkSafe.disabled = !unlocked;
      chkSafe.checked = autoSafeMinor;
    }
    if (wrapSafe) {
      wrapSafe.classList.toggle('is-disabled', !unlocked);
      wrapSafe.classList.toggle('is-enabled', autoSafeMinor);
    }
    if (btnFast) {
      btnFast.disabled = !unlocked;
      btnFast.title = unlocked
        ? (autoSafeMinor
          ? '智慧巡航：自動沿用排程並為純白色小事件選安全項；遇重大事件、傳世藍圖落成、遠征險情或紅燈警示立即煞車'
          : '智慧巡航：自動沿用排程並連續推進，直到遇見人生事件、傳世藍圖落成、遠征險情或紅燈警示為止')
        : '第 1 周目滿 40 歲或第 2 周目起解鎖';
    }
  }

  /* ================================================================== */
  /* 刮刮卡檢定與回合結算流程                                          */
  /* ================================================================== */

  function renderScratchcardModal(checkConfig, onResolved) {
    const modal = document.getElementById('modal-scratchcard');
    const titleEl = document.getElementById('scratch-title');
    const descEl = document.getElementById('scratch-desc');
    const formulaEl = document.getElementById('scratch-formula');
    const metaBarEl = document.getElementById('scratch-meta-bar');
    const cardIdEl = document.getElementById('scratch-card-id');
    const gridEl = document.getElementById('scratch-grid');
    const statsEl = document.getElementById('scratch-stats');
    const resultEl = document.getElementById('scratch-result');
    const btnDiscard = document.getElementById('btn-discard-card');
    const btnAuto = document.getElementById('btn-auto-scratch');
    if (!modal || !gridEl) return;

    const scarStacks = num(checkConfig.scarStacks);
    const scarBonus = num(checkConfig.scarBonus);
    let activeInsightBonus = 0;
    let usedInsightNow = false;
    let hasScratched = false;

    const renderFormulaAndMeta = () => {
      const { meta, run } = state();
      const preview = actions.calculateCheckResult({
        skillValue: checkConfig.skillValue,
        attrValue: checkConfig.attrValue,
        luckValue: checkConfig.luckValue,
        scratchedNumber: 0,
        bonusFlat: checkConfig.bonusFlat || 0,
        scarBonus,
        insightBonus: activeInsightBonus,
      });
      if (formulaEl) {
        const diffTxt = checkConfig.difficulty
          ? ` · 目標難度：${checkConfig.difficulty}（✨ 大成功 ≥ ${checkConfig.difficulty + 6}）`
          : '（✨ 大成功 ≥ 24）';
        const scarTxt = scarBonus > 0 ? ` + 前世刮痕${scarBonus}` : '';
        const insTxt = activeInsightBonus > 0 ? ` + 劫後頓悟${activeInsightBonus}` : '';
        formulaEl.textContent = `基礎分 = 能力加成(${SKILL_LABELS[checkConfig.skillKey] || checkConfig.skillKey || '技能'}/${ATTR_LABELS[checkConfig.attrKey] || checkConfig.attrKey || '能力'}/運氣，上限 12)${checkConfig.bonusFlat ? ` + 詞條${checkConfig.bonusFlat}` : ''}${scarTxt}${insTxt} = ${preview.base}${diffTxt}（出1必敗 / 出20必成）`;
      }
      if (metaBarEl) {
        const insightCount = num(run.twinCalamityFlags?.insightCards);
        const tickets = num(meta.oracleFoilTickets);
        const bits = [];
        if (scarStacks > 0) bits.push(`<span class="scar-badge">✨ 前世刮痕 ×${scarStacks}（記憶校正 +${scarBonus}）</span>`);
        bits.push(`<span>🪙 先知金箔券：<strong>${tickets}</strong> 張（差值 ≤ 2 可翻盤）</span>`);
        if (insightCount > 0 && !usedInsightNow && checkConfig.difficulty) {
          bits.push(`<button id="btn-use-insight" class="px-btn px-btn--tiny px-btn--gold" type="button">⚡ 使用劫後頓悟卡 (+4，餘 ${insightCount})</button>`);
        } else if (usedInsightNow) {
          bits.push('<span class="px-tag px-tag--gold">⚡ 已啟用劫後頓悟 +4</span>');
        }
        metaBarEl.hidden = false;
        metaBarEl.innerHTML = bits.join(' ');
        document.getElementById('btn-use-insight')?.addEventListener('click', () => {
          const res = actions.consumeInsightCard();
          if (!res.ok) {
            toast(res.reason || '無法使用', 'error');
            return;
          }
          usedInsightNow = true;
          activeInsightBonus = res.bonus;
          playSfx('gold_foil');
          toast('已啟用「劫後頓悟卡」，本次檢定 +4！', 'gold');
          renderFormulaAndMeta();
        });
      }
    };

    if (titleEl) titleEl.textContent = `🎰 ${checkConfig.title || '刮刮卡檢定'}`;
    if (descEl) descEl.textContent = checkConfig.desc || '按住拖曳塗層真正刮開銀箔（或輕點快速刮開｜已知前世記憶格會透出數字）。';
    renderFormulaAndMeta();

    if (resultEl) {
      resultEl.hidden = true;
      resultEl.innerHTML = '';
    }
    if (btnDiscard) btnDiscard.disabled = false;
    if (btnAuto) btnAuto.hidden = checkConfig.allowQuickAuto !== true;

    const renderScratchTutorialBanner = (cardDataNow) => {
      const oldBanner = modal.querySelector('#scratch-tut-banner');
      if (oldBanner) oldBanner.hidden = true;
      const hasRevealed = (cardDataNow?.cells || []).some((c) => c.state === 'revealed');
      if (onboardingUI && typeof onboardingUI.showContextTip === 'function') {
        onboardingUI.showContextTip(hasRevealed ? 'scratch_memory' : 'scratch_first');
      }
    };

    const drawFoilCanvas = (canvas, cell) => {
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const w = canvas.width;
      const h = canvas.height;
      ctx.globalCompositeOperation = 'source-over';
      if (cell.state === 'glitched') {
        const g = ctx.createLinearGradient(0, 0, w, h);
        g.addColorStop(0, '#271436');
        g.addColorStop(0.5, '#4c1b44');
        g.addColorStop(1, '#173545');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = 'rgba(125, 249, 255, 0.22)';
        for (let y = 0; y < h; y += 6) ctx.fillRect(0, y, w, 2);
        ctx.fillStyle = '#7df9ff';
        ctx.font = 'bold 26px serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('?', w / 2, h / 2 - 6);
        ctx.fillStyle = '#ff9ab8';
        ctx.font = 'bold 11px sans-serif';
        ctx.fillText('ARK干擾', w / 2, h - 13);
        return;
      }
      const g = ctx.createLinearGradient(0, 0, w, h);
      if (cell.state === 'revealed') {
        g.addColorStop(0, '#ead8a6');
        g.addColorStop(0.5, '#d5bc7e');
        g.addColorStop(1, '#c3a463');
      } else {
        g.addColorStop(0, '#d8dde4');
        g.addColorStop(0.5, '#bfc6cf');
        g.addColorStop(1, '#a9b1bc');
      }
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      // 斜紋金屬拉絲反光
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
      ctx.lineWidth = 4;
      for (let d = -h; d < w + h; d += 14) {
        ctx.beginPath();
        ctx.moveTo(d, 0);
        ctx.lineTo(d + h, h);
        ctx.stroke();
      }
      if (cell.state === 'revealed') {
        ctx.strokeStyle = 'rgba(184, 126, 40, 0.85)';
        ctx.lineWidth = 4;
        ctx.strokeRect(2, 2, w - 4, h - 4);
        ctx.fillStyle = 'rgba(92, 62, 20, 0.72)';
        ctx.font = 'bold 28px serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(cell.value ?? '?'), w / 2, h / 2 - 6);
        ctx.font = 'bold 11px sans-serif';
        ctx.fillText('前世記憶', w / 2, h - 13);
      } else {
        ctx.fillStyle = 'rgba(72, 78, 88, 0.75)';
        ctx.font = 'bold 28px serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('?', w / 2, h / 2 - 4);
        ctx.font = 'bold 10px sans-serif';
        ctx.fillStyle = 'rgba(72, 78, 88, 0.6)';
        ctx.fillText('刮開', w / 2, h - 12);
      }
    };

    const showScratchOutcome = (res) => {
      const checkRes = actions.calculateCheckResult({
        skillValue: checkConfig.skillValue,
        attrValue: checkConfig.attrValue,
        luckValue: checkConfig.luckValue,
        scratchedNumber: res.value,
        bonusFlat: checkConfig.bonusFlat || 0,
        scarBonus,
        insightBonus: activeInsightBonus,
      });
      checkRes.usedPriorMemory = Boolean(res.usedPriorMemory);
      checkRes.wasGlitched = Boolean(res.wasGlitched);

      if (resultEl) {
        const critFail = res.value === 1;
        const critSuccess = res.value === 20;
        const passed = critFail
          ? false
          : critSuccess
            ? true
            : checkConfig.difficulty
              ? checkRes.total >= checkConfig.difficulty
              : checkRes.total >= 15;
        const foilCheck = checkConfig.difficulty && !passed ? actions.canUseOracleFoil(checkRes, checkConfig.difficulty) : { eligible: false };

        const renderResultBox = (isFlipped = false) => {
          const finalPass = passed || isFlipped;
          const isGreat = finalPass && (critSuccess || (checkConfig.difficulty ? checkRes.total >= checkConfig.difficulty + 6 : checkRes.total >= 24));
          const bonusTag = res.isCrit20
            ? '【神抽 20 · 必成大成功！】'
            : res.isFail1
              ? '【刮出 1 · 必敗！】'
              : isGreat
                ? '【✨ 完美大成功！】'
                : '';
          resultEl.hidden = false;
          resultEl.dataset.state = finalPass ? 'success' : 'fail';
          resultEl.innerHTML = `
            <div class="scratch-result__roll">刮出 ${res.value} ${bonusTag}${isFlipped ? ' ✨ 先知金箔翻盤！' : ''}</div>
            <div class="scratch-result__title">最終判定總分：${checkRes.total}（基礎 ${checkRes.base} + 刮出 ${checkRes.roll}${checkRes.bonus ? ` ${checkRes.bonus > 0 ? `+${checkRes.bonus}` : checkRes.bonus}` : ''}）${checkConfig.difficulty ? ` vs 難度 ${checkConfig.difficulty}` : ''}</div>
            ${
              !isFlipped && foilCheck.eligible
                ? `<div class="foil-flip-box">
                    <div>⚠ 僅差 <strong>${foilCheck.gap}</strong> 點邊緣險敗！可消耗 1 張「先知金箔券」直接翻盤成功（餘 ${foilCheck.tickets} 張｜代價：精力 -10、心態 -6）。</div>
                    <button id="btn-oracle-foil-flip" class="px-btn px-btn--foil" type="button">✨ 動用先知金箔券翻盤！</button>
                  </div>`
                : ''
            }
            <button id="btn-scratch-continue" class="px-btn px-btn--primary" type="button">繼續</button>
          `;
          document.getElementById('btn-oracle-foil-flip')?.addEventListener('click', () => {
            const fRes = actions.consumeOracleFoilTicket();
            if (!fRes.ok) {
              toast(fRes.reason || '無法動用先知金箔券', 'error');
              return;
            }
            checkRes.oracleFoilFlipped = true;
            playSfx('gold_foil');
            if (fRes.unlockedAchievement) playSfx('achievement');
            toast('✨ 先知金箔翻盤成功！', 'gold');
            refreshMainView();
            renderResultBox(true);
          });
          document.getElementById('btn-scratch-continue')?.addEventListener('click', () => {
            if (onboardingUI && typeof onboardingUI.hideContextTip === 'function') {
              onboardingUI.hideContextTip();
            }
            closeModal('scratchcard', true);
            onResolved(checkRes);
          });
        };
        renderResultBox(false);
      } else {
        if (onboardingUI && typeof onboardingUI.hideContextTip === 'function') {
          onboardingUI.hideContextTip();
        }
        closeModal('scratchcard', true);
        onResolved(checkRes);
      }
    };

    const paintCard = () => {
      const data = actions.getCardData();
      renderScratchTutorialBanner(data);
      if (cardIdEl) cardIdEl.textContent = `卡 #${String(data.activeCardId).padStart(3, '0')}`;
      if (statsEl) {
        const st = data.stats;
        const glitchedCount = (data.cells || []).filter((c) => c.state === 'glitched').length;
        const glitchBanner =
          glitchedCount > 0 || data.arkGlitchNotice
            ? `<div class="ark-glitch-banner">⚡ <strong>ARK-OS 動態反制</strong>：${esc(
                data.arkGlitchNotice || `本卡有 ${glitchedCount} 格受雜訊重排，前世記憶暫時失效；突破檢定結算輪迴點 +15%！`
              )}</div>`
            : '';
        statsEl.innerHTML = `
          ${glitchBanner}
          <div class="panel-subtitle">算牌提示</div>
          <div class="stat-line"><span>剩餘未用格</span><span>${st.remainingCount} / 20</span></div>
          <div class="stat-line stat-line--high"><span>大數 (15–20) 機率</span><span>${st.probHigh}%</span></div>
          <div class="stat-line stat-line--gold"><span>神抽 (20) 機率</span><span>${st.prob20}%</span></div>
          <div class="stat-line stat-line--risk"><span>地雷 (1) 機率</span><span>${st.prob1}%</span></div>
          <div class="stat-line"><span>剩餘期望值</span><span>${st.expectedValue}</span></div>
          ${
            num(data.anomalyHeat) > 0
              ? `<div class="stat-line stat-line--risk"><span>ARK-OS 異常度</span><span>${num(data.anomalyHeat)} / 100</span></div>`
              : ''
          }
        `;
      }

      gridEl.innerHTML = data.cells
        .map((cell) => {
          const label = cell.state === 'unknown' || cell.state === 'glitched' ? '?' : String(cell.value);
          const isUsed = cell.state === 'used';
          const disabled = hasScratched || isUsed ? 'disabled' : '';
          const titleAttr =
            cell.state === 'glitched'
              ? ' title="ARK-OS 動態反制：此格已被局部重排，前世記憶暫時失效！"'
              : '';
          const foilHtml = !isUsed
            ? '<canvas class="scratch-cell__foil" width="96" height="96" aria-hidden="true"></canvas>'
            : '';
          return `<button class="scratch-cell" type="button" data-index="${cell.index}" data-state="${cell.state}"${titleAttr} ${disabled}><span class="scratch-cell__under">${label}</span>${foilHtml}</button>`;
        })
        .join('');

      for (const cellBtn of gridEl.querySelectorAll('.scratch-cell')) {
        const idx = Number(cellBtn.dataset.index);
        const cellObj = (data.cells || [])[idx];
        const canvas = cellBtn.querySelector('.scratch-cell__foil');
        if (canvas && cellObj && cellObj.state !== 'used') {
          drawFoilCanvas(canvas, cellObj);
        }
      }

      if (hasScratched) return;
      for (const cellBtn of gridEl.querySelectorAll('.scratch-cell')) {
        if (cellBtn.disabled) continue;
        let pointerStarted = false;
        const lockOtherCells = () => {
          hasScratched = true;
          if (onboardingUI && typeof onboardingUI.hideContextTip === 'function') {
            onboardingUI.hideContextTip();
          }
          if (btnDiscard) btnDiscard.disabled = true;
          if (btnAuto) btnAuto.disabled = true;
          for (const b of gridEl.querySelectorAll('.scratch-cell')) {
            if (b !== cellBtn) {
              b.disabled = true;
              b.classList.add('is-locked');
            }
          }
        };

        cellBtn.addEventListener('pointerdown', (e) => {
          if (hasScratched || e.button > 0) return;
          const canvas = cellBtn.querySelector('.scratch-cell__foil');
          const ctx = canvas?.getContext('2d');
          if (!canvas || !ctx) return;
          pointerStarted = true;
          e.preventDefault();
          const idx = Number(cellBtn.dataset.index);
          lockOtherCells();
          cellBtn.classList.add('is-scratching');
          playSfx('scratch');

          const res = actions.scratchActiveCard(idx);
          const underEl = cellBtn.querySelector('.scratch-cell__under');
          if (underEl) underEl.textContent = String(res.value);

          const toCanvasPos = (ev) => {
            const rect = canvas.getBoundingClientRect();
            const scaleX = rect.width > 0 ? canvas.width / rect.width : 1;
            const scaleY = rect.height > 0 ? canvas.height / rect.height : 1;
            return {
              x: (ev.clientX - rect.left) * scaleX,
              y: (ev.clientY - rect.top) * scaleY,
            };
          };

          let lastPos = toCanvasPos(e);
          let completed = false;
          ctx.globalCompositeOperation = 'destination-out';
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          ctx.lineWidth = 26;
          ctx.beginPath();
          ctx.arc(lastPos.x, lastPos.y, 14, 0, Math.PI * 2);
          ctx.fill();

          const calcClearedRatio = () => {
            try {
              const px = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
              let cleared = 0;
              let total = 0;
              for (let i = 3; i < px.length; i += 16) {
                total += 1;
                if (px[i] < 48) cleared += 1;
              }
              return total > 0 ? cleared / total : 1;
            } catch (_) {
              return 1;
            }
          };

          const finishScratch = () => {
            if (completed) return;
            completed = true;
            window.removeEventListener('pointermove', onMove);
            window.removeEventListener('pointerup', onUp);
            window.removeEventListener('pointercancel', onUp);
            cellBtn.classList.remove('is-scratching');
            paintCard();
            showScratchOutcome(res);
          };

          const runAutoWipe = () => {
            const steps = [
              [12, 16, 84, 24],
              [84, 24, 12, 52],
              [12, 52, 86, 62],
              [86, 62, 14, 84],
              [14, 84, 88, 86],
            ];
            let stepIdx = 0;
            ctx.globalCompositeOperation = 'destination-out';
            ctx.lineCap = 'round';
            ctx.lineWidth = 30;
            const tick = () => {
              if (completed) return;
              if (stepIdx >= steps.length) {
                finishScratch();
                return;
              }
              const [x1, y1, x2, y2] = steps[stepIdx++];
              ctx.beginPath();
              ctx.moveTo(x1, y1);
              ctx.lineTo(x2, y2);
              ctx.stroke();
              requestAnimationFrame(tick);
            };
            requestAnimationFrame(tick);
          };

          const onMove = (ev) => {
            if (completed) return;
            const pos = toCanvasPos(ev);
            ctx.beginPath();
            ctx.moveTo(lastPos.x, lastPos.y);
            ctx.lineTo(pos.x, pos.y);
            ctx.stroke();
            lastPos = pos;
            if (calcClearedRatio() >= 0.36) {
              finishScratch();
            }
          };

          const onUp = () => {
            window.removeEventListener('pointermove', onMove);
            window.removeEventListener('pointerup', onUp);
            window.removeEventListener('pointercancel', onUp);
            if (completed) return;
            if (calcClearedRatio() >= 0.36) {
              finishScratch();
            } else {
              runAutoWipe();
            }
          };

          window.addEventListener('pointermove', onMove);
          window.addEventListener('pointerup', onUp);
          window.addEventListener('pointercancel', onUp);
        });

        cellBtn.addEventListener('click', (e) => {
          if (pointerStarted) {
            pointerStarted = false;
            return;
          }
          if (hasScratched) return;
          // 鍵盤操作或程式觸發（E2E）直接結算
          e.preventDefault();
          const idx = Number(cellBtn.dataset.index);
          lockOtherCells();
          cellBtn.disabled = true;
          playSfx('scratch');
          const res = actions.scratchActiveCard(idx);
          paintCard();
          showScratchOutcome(res);
        });
      }
    };

    if (btnDiscard) {
      btnDiscard.onclick = () => {
        if (hasScratched) return;
        const next = actions.discardCard();
        toast(`已廢棄舊卡，切換至卡 #${String(next.activeCardId).padStart(3, '0')}`, 'info');
        paintCard();
      };
    }

    if (btnAuto) {
      btnAuto.disabled = false;
      btnAuto.onclick = () => {
        if (hasScratched) return;
        hasScratched = true;
        if (onboardingUI && typeof onboardingUI.hideContextTip === 'function') {
          onboardingUI.hideContextTip();
        }
        if (btnDiscard) btnDiscard.disabled = true;
        btnAuto.disabled = true;
        let data = actions.getCardData();
        let pool = data.cells.filter((c) => c.state === 'unknown');
        if (pool.length === 0) pool = data.cells.filter((c) => c.state !== 'used');
        if (pool.length === 0) {
          data = actions.discardCard();
          pool = data.cells.filter((c) => c.state !== 'used');
        }
        const picked = pool[Math.floor(Math.random() * pool.length)];
        playSfx('scratch');
        const res = actions.scratchActiveCard(picked.index);
        const checkRes = actions.calculateCheckResult({
          skillValue: checkConfig.skillValue,
          attrValue: checkConfig.attrValue,
          luckValue: checkConfig.luckValue,
          scratchedNumber: res.value,
          bonusFlat: checkConfig.bonusFlat || 0,
          scarBonus,
          insightBonus: activeInsightBonus,
        });
        toast(`⚡ 盲刮出 ${res.value}（總分 ${checkRes.total}）`, 'info');
        closeModal('scratchcard', true);
        onResolved(checkRes);
      };
    }

    paintCard();
    modal.hidden = false;
  }

  function showEndingModal(ending) {
    const { meta, run } = state();
    const modal = document.getElementById('modal-ending');
    if (!modal) return;
    const kindEl = document.getElementById('ending-kind');
    const titleEl = document.getElementById('ending-title');
    const visualEl = document.getElementById('ending-visual');
    const descEl = document.getElementById('ending-desc');
    const letterEl = document.getElementById('ending-unsent-letter');
    const statsEl = document.getElementById('ending-stats');
    const btnNext = document.getElementById('btn-next-run');
    const btnObs = document.getElementById('btn-ending-observer');
    const btnZero = document.getElementById('btn-ending-zero');

    const isTrue = ending.endingId === 'ending_true_ark_navigator' || ending.isZeroWorldline === true;
    const isTrap = ending.endingId === 'ending_worldly_trap';
    setBgmMood(isTrue ? 'era' : 'crisis');
    if (kindEl) {
      kindEl.textContent = ending.isZeroWorldline ? '終極真結局' : isTrue ? '真結局' : isTrap ? '世俗結局' : '人生結算';
      kindEl.dataset.kind = isTrue ? 'true' : isTrap ? 'secular' : 'dead';
    }
    if (titleEl) titleEl.textContent = ending.endingTitle || ending.title || '人生結束';
    if (visualEl) {
      const rawCg = ending.cg;
      const endingCg = rawCg && (rawCg.startsWith('./') || rawCg.startsWith('/'))
        ? rawCg
        : rawCg
        ? findManifestFile(gameData.assetsManifest?.events_cg, ending.cg) || findManifestFile(gameData.assetsManifest?.endings_cg, ending.cg)
        : resolveEndingCg(ending, run, gameData);
      if (endingCg) {
        visualEl.hidden = false;
        visualEl.innerHTML = `<img class="ending-visual__img" src="${esc(endingCg)}" alt="${esc(ending.endingTitle || '結局畫面')}" loading="lazy">`;
      } else {
        visualEl.hidden = true;
        visualEl.innerHTML = '';
      }
    }
    if (descEl) descEl.textContent = ending.endingDesc || ending.desc || '';

    if (letterEl) {
      const letter = ending.generatedLetter || run._generatedUnsentLetter;
      if (letter && !run.alive) {
        letterEl.hidden = false;
        letterEl.innerHTML = `
          <div class="unsent-letter-card">
            <div class="unsent-letter-card__head">
              <span>✉️ 未竟之約 · 來自 ${esc(letter.npcName)} 的未寄出遺信</span>
              <span class="wax-seal">已封存於記憶聖殿 · 門檻 ${letter.deathAge} 歲</span>
            </div>
            <div class="unsent-letter-card__body">「${esc(letter.letterText)}」</div>
          </div>
        `;
      } else {
        letterEl.hidden = true;
        letterEl.innerHTML = '';
      }
    }

    const goldenList = (gameData.npcs || []).filter((n) => n.is_golden);
    const goldenDone = goldenList.filter((n) => run.npcState?.[n.id]?.questCompleted).length;
    const completedBps = Array.isArray(ending.completedLegacyBlueprints)
      ? ending.completedLegacyBlueprints
      : Array.isArray(run.legacyBlueprints?.completed)
        ? run.legacyBlueprints.completed
        : [];
    if (statsEl) {
      const statRows = [
        ['最終年齡', `${run.age} 歲`],
        ['世俗總分', num(run.worldlyScore).toLocaleString('en-US')],
        ['累積金錢', `$${num(run.money).toLocaleString('en-US')}`],
        ['金色心結完成', `${goldenDone} / ${goldenList.length}`],
      ];
      if (completedBps.length > 0) {
        statRows.push(['🏛️ 傳世代表作', completedBps.map((b) => b.shortName || b.name).join(' · ')]);
      }
      statsEl.innerHTML = statRows
        .map(([l, v]) => `<div class="ending-stat"><span class="ending-stat__label">${l}</span><span class="ending-stat__value">${esc(v)}</span></div>`)
        .join('');
    }
    if (btnNext) {
      btnNext.textContent = `開啟第 ${meta.runCount + 1} 周目`;
      btnNext.onclick = () => {
        actions.startNextRun(ending);
        closeModal('ending', true);
        setBgmMood('daily');
        refreshMainView();
        toast(`第 ${meta.runCount + 1} 周目開始！跨周目卡簿記憶、刮痕與先知金箔券已保留。`, 'gold');
      };
    }
    enhanceEndingModalWithLegacy({
      actions,
      ending,
      toast,
      openOriginModal: (endObj) => {
        ui.pendingOriginEnding = endObj || ending;
        openModal('origin');
      },
    });
    if (btnObs) {
      btnObs.onclick = () => openModal('observer');
    }
    if (btnZero) {
      const summary = actions.getObserverMemorySummary();
      btnZero.hidden = !(summary.zeroWorldline.canEnter && !ending.isZeroWorldline);
      btnZero.onclick = () => openZeroWorldlineModal();
    }
    modal.hidden = false;
  }

  function openCareerChoiceModal() {
    const modal = document.getElementById('modal-career');
    const grid = document.getElementById('career-choices');
    const careers = (gameData.wealth && gameData.wealth.careers) || [];
    if (!modal || !grid || careers.length === 0) return;

    grid.innerHTML = careers
      .map((c) => {
        const shapeRows = c.shape.length;
        const shapeCols = c.shape[0]?.length || 1;
        return `
          <div class="career-card">
            <div>
              <div class="career-card__title">${esc(c.name)}</div>
              <div class="career-card__meta">強制上班 ${shapeRows}×${shapeCols}（${shapeRows * shapeCols} 格） · 每回薪水 $${num(c.effects?.money).toLocaleString('en-US')}</div>
              <div style="margin:8px 0;">${miniShapeHtml(c.shape, '#7A6F9B')}</div>
              <p class="career-card__desc">${esc(c.desc)}</p>
            </div>
            <button class="px-btn px-btn--primary" type="button" data-pick-career="${esc(c.id)}">選擇此賽道</button>
          </div>
        `;
      })
      .join('');

    for (const btn of grid.querySelectorAll('[data-pick-career]')) {
      btn.addEventListener('click', () => {
        const res = actions.selectCareer(btn.dataset.pickCareer);
        if (!res.ok) {
          toast(res.reason || '擇業失敗', 'error');
          return;
        }
        closeModal('career', true);
        refreshMainView();
        toast(`已選擇職業「${res.career.name}」！強制上班塊已更新。`, 'success');
      });
    }
    modal.hidden = false;
  }

  function processEventQueue(queue, opts = {}) {
    if (!queue || queue.length === 0) {
      if (opts && opts.isPostAdvance) {
        refreshMainView();
        setBgmMood('daily');
        return;
      }
      const adv = actions.finishTurn();
      refreshMainView();
      if (adv.ended && adv.ending) {
        showEndingModal(adv.ending);
      } else {
        setBgmMood('daily');
        if (adv.oracleHints && adv.oracleHints.length > 0) {
          toast(`前世記憶預兆：${adv.oracleHints[0]}`, 'gold');
        }
        if (adv.fulfilledLetters && adv.fulfilledLetters.length > 0) {
          playSfx('achievement');
          for (const fl of adv.fulfilledLetters) {
            toast(`✉️ 命運補完！${fl.title}（金錢 +$${fl.rewardMoney.toLocaleString('en-US')}、金箔券 +1）`, 'gold');
          }
        }
        if (adv.newDejaVus && adv.newDejaVus.length > 0) {
          playSfx('affection_up');
          toast(`✦ 既視感暗號觸發：與 ${adv.newDejaVus[0].npcName} 重逢！`, 'gold');
        }
        const latestRun = state()?.run;
        const latestMeta = state()?.meta;
        if (onboardingUI && typeof onboardingUI.notifyTutorialAction === 'function') {
          onboardingUI.notifyTutorialAction('finish_turn');
        }
        const isElementaryClassmateIntro =
          Array.isArray(adv.newlyMetNpcs) &&
          adv.newlyMetNpcs.length > 0 &&
          num(latestRun?.age, 0) >= 6.4 &&
          num(latestRun?.age, 0) <= 7.2 &&
          num(latestRun?.turn, 1) <= 3 &&
          !latestRun._classmateIntroShown;
        if (isElementaryClassmateIntro && experienceUI && typeof experienceUI.openClassmateIntroModal === 'function') {
          latestRun._classmateIntroShown = true;
          playSfx('affection_up');
          experienceUI.openClassmateIntroModal(adv.newlyMetNpcs, () => {
            if (onboardingUI && typeof onboardingUI.startCompanionTutorial === 'function' && !latestMeta?.tutorialDone) {
              onboardingUI.startCompanionTutorial();
            }
          });
        } else if (Array.isArray(adv.newlyMetNpcs) && adv.newlyMetNpcs.length > 0) {
          if (experienceUI) experienceUI.showNewlyMetNpcsBanner(adv.newlyMetNpcs);
          const withIntro = adv.newlyMetNpcs.filter((m) => m && m.meetIntro);
          if (withIntro.length > 0 && !ui.cruiseRunning) {
            openNpcMeetSequence(withIntro);
          }
        }
        if (Array.isArray(latestRun?.recentUnlocks) && latestRun.recentUnlocks.length > 0) {
          const u0 = latestRun.recentUnlocks[0];
          toast(`🔓 新功能解鎖【${u0.title}】：${u0.hint}`, 'gold');
        }
        if (onboardingUI && typeof onboardingUI.showContextTip === 'function' && latestRun) {
          const maxSk = Math.max(0, ...Object.values(latestRun.skills || {}).map((v) => num(v)));
          if (num(latestRun.age, 0) >= 18 && num(latestRun.age, 0) < 20) {
            onboardingUI.showContextTip('adult_18');
          } else if (maxSk >= 40) {
            onboardingUI.showContextTip('skill_lv40');
          }
        }
        if (Array.isArray(adv.familyEvents) && adv.familyEvents.length > 0) {
          processEventQueue(adv.familyEvents, { isPostAdvance: true, needCareerChoice: !!adv.needCareerChoice });
          return;
        }
        if (adv.needCareerChoice) {
          openCareerChoiceModal();
        }
      }
      return;
    }

    const ev = queue[0];
    const rest = queue.slice(1);
    const modal = document.getElementById('modal-event');
    const panel = document.getElementById('event-panel');
    const titleEl = document.getElementById('event-title');
    const tagEl = document.getElementById('event-type-tag');
    const visualEl = document.getElementById('event-visual');
    const descEl = document.getElementById('event-desc');
    const survEl = document.getElementById('event-survival');
    const choicesEl = document.getElementById('event-choices');
    const outcomeEl = document.getElementById('event-outcome');
    const btnCont = document.getElementById('btn-event-continue');
    if (!modal) return;

    const { meta, run } = state();
    const evCtx = actions.getEventContext(ev);
    const effectiveChoices = evCtx.choices || ev.choices || [];
    if (
      onboardingUI &&
      typeof onboardingUI.showContextTip === 'function' &&
      effectiveChoices.some((c) => c && c.check)
    ) {
      onboardingUI.showContextTip('event_check');
    }
    if (ev.type === 'death_crisis') {
      setBgmMood('crisis');
      playSfx('crisis_alert');
    } else if (ev.type === 'parents' && ev.color === 'red') {
      setBgmMood('crisis');
      playSfx('crisis_alert');
    } else if (ev.type === 'parents' && ev.color === 'gold') {
      setBgmMood('romance');
      playSfx('achievement');
    } else if (ev.type === 'group') {
      setBgmMood('romance');
      playSfx('achievement');
    } else if (ev.type === 'history') {
      setBgmMood('era');
      playSfx('event_pop');
    } else {
      playSfx('event_pop');
    }
    if (panel) panel.dataset.color = ev.color || 'white';
    if (titleEl) titleEl.textContent = ev.title || '事件';
    const typeMap = {
      history: '世界歷史',
      exam: '學業考試',
      death_crisis: '死亡危機',
      random: '生活事件',
      windfall: '時代風口',
      parents: '家庭 · 父母線',
      group: '群體劇情',
    };
    const trackLabel = ev.type === 'history' && ev.track ? ` · ${TRACK_LABELS[ev.track] || ev.track}` : '';
    if (tagEl) tagEl.textContent = `${typeMap[ev.type] || '事件'}${trackLabel}`;
    if (visualEl) {
      const { cg, portrait, npcName } = resolveEventVisuals(ev, run, gameData);
      if (cg) actions.unlockCg?.(cg);
      if (cg || portrait) {
        visualEl.hidden = false;
        visualEl.innerHTML = `
          ${cg ? `<img class="event-visual__cg" src="${esc(cg)}" alt="${esc(ev.title || '事件插圖')}" loading="lazy">` : ''}
          ${portrait ? `<img class="event-visual__portrait" src="${esc(portrait)}" alt="${esc(npcName)}" loading="lazy">` : ''}
        `;
      } else {
        visualEl.hidden = true;
        visualEl.innerHTML = '';
      }
    }
    if (descEl) descEl.textContent = ev.description || ev.desc || ev.body || ev.oracleHint || (ev.type === 'death_crisis' ? '突發致命危機，必須立刻應對！' : '請選擇你的應對方式。');
    if (outcomeEl) {
      outcomeEl.hidden = true;
      outcomeEl.textContent = '';
    }
    if (btnCont) btnCont.hidden = true;

    const finishThisEvent = (died) => {
      if (btnCont) {
        btnCont.hidden = false;
        btnCont.onclick = () => {
          closeModal('event', true);
          if (died) {
            processEventQueue([]);
          } else if (rest.length > 0) {
            processEventQueue(rest, opts);
          } else if (opts && opts.isPostAdvance) {
            refreshMainView();
            if (opts.needCareerChoice) openCareerChoiceModal();
          } else {
            processEventQueue([], opts);
          }
        };
      }
    };

    // Batch C 專屬家族／婚戀／子女事件卡片流程
    if (ev.isFamilyEvent) {
      if (tagEl) tagEl.textContent = ev.kind === 'shuraba' ? '豪門修羅場' : ev.kind === 'child_milestone' ? '子女里程碑' : '家庭 · 人生大事';
      if (survEl) survEl.hidden = true;
      const famChoices = Array.isArray(ev.choices) ? ev.choices : [];
      if (famChoices.length === 0) {
        if (choicesEl) choicesEl.innerHTML = '';
        finishThisEvent(false);
      } else if (choicesEl) {
        choicesEl.innerHTML = famChoices
          .map((c, idx) => `<button class="event-choice" type="button" data-fam-choice="${idx}"><span>${esc(c.text || c.label || '確認')}</span></button>`)
          .join('');
        for (const cBtn of choicesEl.querySelectorAll('[data-fam-choice]')) {
          cBtn.addEventListener('click', () => {
            const ch = famChoices[Number(cBtn.dataset.famChoice)];
            let msg = '已做出決定。';
            let tone = 'success';
            if (ev.kind === 'shuraba' && typeof actions.resolveBillionaireShurabaChoice === 'function') {
              const res = actions.resolveBillionaireShurabaChoice(ev.partnerNpcId || ev.partnerId, ch.id);
              msg = res.text || '修羅場已告一段落。';
              tone = res.passed === false ? 'fail' : 'success';
            } else if (ev.kind === 'child_milestone' && typeof actions.applyChildMilestoneChoice === 'function') {
              const res = actions.applyChildMilestoneChoice(ev.childId, ev.milestoneKey || ev.id, ch.id);
              msg = res.text || '子女成長抉擇已生效。';
              tone = 'success';
            }
            for (const b of choicesEl.querySelectorAll('.event-choice')) b.disabled = true;
            if (outcomeEl) {
              outcomeEl.hidden = false;
              outcomeEl.dataset.tone = tone;
              outcomeEl.textContent = msg;
            }
            refreshMainView();
            finishThisEvent(false);
          });
        }
      }
      modal.hidden = false;
      return;
    }

    if (ev.type === 'death_crisis') {
      const auto = actions.checkDeathAutoSurvival(ev);
      if (auto && auto.autoSurvived) {
        if (survEl) {
          survEl.hidden = false;
          survEl.textContent = `✓ ${auto.reason}`;
        }
        if (choicesEl) choicesEl.innerHTML = '';
        finishThisEvent(false);
        modal.hidden = false;
        return;
      }
    }

    if (survEl) survEl.hidden = true;
    const banners = [];
    if (evCtx.rescueInfo) {
      banners.push(`📱 【前世共歷危機救援簡訊 · ${esc(evCtx.rescueInfo.npcName)}】「${esc(evCtx.rescueInfo.smsText)}」 → 本次過勞危機難度 -${evCtx.rescueInfo.difficultyReduction}！`);
    }
    if (evCtx.partnerReduction) {
      banners.push(`🤝 【家族合夥席位守護 · ${esc(evCtx.partnerReduction.npcName)}】合夥人即時介入，危機檢定難度 -${evCtx.partnerReduction.reduction}！`);
    }
    if (evCtx.trackSurferActive) {
      banners.push(`🌊 【時代造浪者啟用】「${esc(TRACK_LABELS[ev.track] || ev.track)}」單軌連勝生效，本次歷史事件金錢與世俗分回報 ×1.5！`);
    }
    if (num(meta?.runCount, 1) >= 2 && (ev.type === 'history' || ev.type === 'windfall')) {
      const knownWave = Array.isArray(meta?.knownHistoryEvents) && meta.knownHistoryEvents.includes(ev.id);
      banners.push(
        knownWave
          ? `⚡ 【前世先知記憶覺醒】上輩子你曾眼白白錯過這場「${esc(ev.title || '時代浪潮')}」轉折——這一世你早已看穿風口所在，大膽佈局改寫命運吧！`
          : `⚡ 【重生先知直覺】前世記憶在腦海閃過一絲亮光：這正是當年最關鍵的財富分水嶺，把握先機！`
      );
    }
    if (ev.type === 'npc_crisis') {
      if (ev.isNewsMode) {
        banners.push(`📰 【突發新聞快訊 · ${esc(ev.npcName || '公眾人物')}】你雖尚未與對方結識，但若無力跨界馳援，新聞將證實對方於本局永久離世退場（宿命記憶會為你記下下周目預警）。`);
      } else {
        banners.push(`🚨 【核心角色命運死劫 · ${esc(ev.npcName || '關鍵人物')}】救援失敗或旁觀將導致此角色於本局永久離世退場，無法再互動、戀愛、合夥或借詞條！`);
      }
      if (ev.knownFromPrev) {
        banners.push(`🔮 【跨周目宿命記憶】你曾見證過這場劫難，提前掌握關鍵突破口（檢定難度與情報已自動標註）。`);
      }
    }
    if (survEl && banners.length > 0) {
      survEl.hidden = false;
      survEl.innerHTML = banners.map((b) => `<div>${b}</div>`).join('');
    }
    if (choicesEl) {
      choicesEl.innerHTML = effectiveChoices
        .map((c, idx) => {
          const checkTag = c.requireCheck
            ? `（刮刮卡檢定 · 難度 ${c.difficulty || 12}${c._difficultyReduction ? ` [原 ${c._baseDifficulty} -${c._difficultyReduction}]` : ''}）`
            : c._isSecretRelicChoice
              ? '（⏳ 超時代遺物共鳴 · 免檢定）'
              : (c.isScepterMediation || c._scepterMediation)
                ? '（👑 波斯權杖斡旋 · 免檢定救人）'
              : c._isArkTruthBranch
                ? '（🖥️ 6 段日誌齊備 · 真相校驗）'
                : '';
          const scarHtml = c._scarStacks > 0 ? `<span class="scar-badge">✨ 前世刮痕 ×${c._scarStacks} (+${c._scarBonus})</span>` : '';
          const tagHtml = c._choiceTag ? `<span class="event-choice-tag">${esc(c._choiceTag)}</span> ` : '';
          const extraCls = c._isArkTruthBranch
            ? ' event-choice--ark-truth'
            : (c._isSecretRelicChoice || c.isScepterMediation || c._scepterMediation || c._choiceTag)
              ? ' event-choice--relic'
              : c._scarStacks > 0
                ? ' event-choice--scar'
                : '';
          return `<button class="event-choice${extraCls}" type="button" data-choice-idx="${idx}"${c.disabled ? ' disabled' : ''}><span>${tagHtml}${esc(c.text)}${checkTag}${scarHtml}</span></button>`;
        })
        .join('');

      for (const cBtn of choicesEl.querySelectorAll('.event-choice')) {
        cBtn.addEventListener('click', () => {
          const choice = effectiveChoices[Number(cBtn.dataset.choiceIdx)];
          if (!choice || choice.disabled) return;
          const applyChoice = (scratchRes) => {
            const res = actions.resolveEvent(ev, choice, scratchRes);
            if (choice.outcomeCg && !res.died && res.passed !== false) {
              actions.unlockCg?.(choice.outcomeCg);
              if (visualEl) {
                visualEl.hidden = false;
                const prevCg = visualEl.querySelector('.event-visual__cg');
                if (prevCg) {
                  prevCg.src = choice.outcomeCg;
                } else {
                  visualEl.insertAdjacentHTML(
                    'afterbegin',
                    `<img class="event-visual__cg" src="${esc(choice.outcomeCg)}" alt="${esc(ev.title || '事件插圖')}" loading="lazy">`
                  );
                }
              }
            }
            for (const b of choicesEl.querySelectorAll('.event-choice')) b.disabled = true;
            if (outcomeEl) {
              outcomeEl.hidden = false;
              outcomeEl.dataset.tone = res.died ? 'fail' : res.passed ? 'success' : 'fail';
              outcomeEl.textContent = res.logText;
            }
            if (res.eraSurferActivated || res.unlockedRelic) {
              playSfx('achievement');
              if (res.unlockedRelic) toast(`⏳ 獲得超時代遺物「${res.unlockedRelic.name}」！`, 'gold');
            }
            if (res.npcCrisisOutcome) {
              if (res.npcCrisisOutcome.outcome === 'rescued') {
                playSfx('achievement');
                toast(`✨ 逆轉命運！成功救下 ${res.npcCrisisOutcome.npcName}，解鎖逆命羈絆與免門檻借詞條！`, 'gold');
              } else if (res.npcCrisisOutcome.outcome === 'deceased') {
                toast(`🕯️ ${res.npcCrisisOutcome.npcName} 已於本局遇劫離世，永久退場。`, 'error');
              }
            }
            if (res.paradoxWarning) {
              openArkGlitchModal(res.paradoxWarning);
            } else if (res.truthBranchPayload) {
              openArkTruthModal(res.truthBranchPayload);
            }
            refreshMainView();
            finishThisEvent(res.died);
          };

          if (choice.requireCheck) {
            const { run } = state();
            closeModal('event', true);
            renderScratchcardModal(
              {
                title: `${ev.title} — ${choice.text}`,
                desc: `刮開一格以進行事件檢定（目標難度 ${choice.difficulty || 12}）。`,
                skillKey: choice.checkSkill || 'study',
                skillValue: num(run.skills?.[choice.checkSkill]),
                attrKey: choice.checkAttr || 'luck',
                attrValue: num(run.attributes?.[choice.checkAttr], 10),
                luckValue: num(run.attributes?.luck, 10),
                difficulty: choice.difficulty || 12,
                scarStacks: choice._scarStacks || 0,
                scarBonus: choice._scarBonus || 0,
              },
              (checkRes) => {
                modal.hidden = false;
                applyChoice(checkRes);
              }
            );
          } else {
            applyChoice(null);
          }
        });
      }
    }

    modal.hidden = false;
  }

  function startTurnFlow() {
    const prep = actions.prepareTurn();
    if (!prep.ok) {
      toast(prep.reason || '無法執行本回合', 'error');
      return;
    }
    closeModal('backpack', true);
    if (onboardingUI && typeof onboardingUI.notifyTutorialAction === 'function') {
      onboardingUI.notifyTutorialAction('finish_turn');
    }
    const { meta } = state();
    const quickOn =
      typeof actions.isQuickResolveUnlocked === 'function' &&
      actions.isQuickResolveUnlocked() &&
      Boolean(meta?.uiPrefs?.quickResolve);
    if (quickOn) {
      const rawRoll = 6 + Math.floor(Math.random() * 11);
      const mult = rawRoll >= 15 ? 1.25 : rawRoll >= 10 ? 1.0 : 0.85;
      const tierLabel = rawRoll >= 15 ? '超常發揮' : rawRoll >= 10 ? '穩健發揮' : '略顯吃力';
      const rollOut = actions.completeTurnRoll(prep.evaluation, {
        roll: rawRoll,
        total: rawRoll,
        multiplier: mult,
        tierLabel,
      });
      refreshMainView();
      toast(`⚡ 極速結算（骰點 ${rawRoll}・${tierLabel}）｜${rollOut.summaryText}`, 'info');
      processEventQueue(rollOut.pendingEvents || []);
      return;
    }
    renderScratchcardModal(prep.performanceCheck, (checkRes) => {
      const rollOut = actions.completeTurnRoll(prep.evaluation, checkRes);
      refreshMainView();
      toast(rollOut.summaryText, 'info');
      const continueToEvents = () => processEventQueue(rollOut.pendingEvents || []);
      if (experienceUI && typeof experienceUI.openTurnSettleAnimation === 'function') {
        experienceUI.openTurnSettleAnimation({
          evaluation: prep.evaluation,
          rollOut,
          onDone: continueToEvents,
        });
      } else {
        continueToEvents();
      }
    });
  }

  /* ================================================================== */
  /* 其餘房間物件面板                                                    */
  /* ================================================================== */

  function openDialogueModal(scene, npc) {
    const { run } = state();
    const modal = document.getElementById('modal-dialogue');
    const titleEl = document.getElementById('dialogue-title');
    const metaEl = document.getElementById('dialogue-meta');
    const bgEl = document.getElementById('dialogue-bg');
    const spriteEl = document.getElementById('dialogue-sprite');
    const speakerEl = document.getElementById('dialogue-speaker');
    const textEl = document.getElementById('dialogue-text');
    const progEl = document.getElementById('dialogue-progress');
    const choicesEl = document.getElementById('dialogue-choices');
    const btnNext = document.getElementById('btn-dialogue-next');
    if (!modal || !scene) return;

    const manifest = gameData.assetsManifest;
    const bgPath = findManifestFile(manifest?.scenes, scene.bg);
    if (bgEl) {
      if (bgPath) {
        bgEl.src = bgPath;
        bgEl.hidden = false;
      } else {
        bgEl.hidden = true;
      }
    }
    if (titleEl) titleEl.textContent = `🎭 ${npc ? npc.name : scene.npcName} · ${scene.title}`;
    if (metaEl) metaEl.textContent = `${scene.minAge}–${scene.maxAge} 歲專屬劇情`;

    const lines = Array.isArray(scene.lines) ? scene.lines : [];
    let lineIdx = 0;
    let choicePicked = false;

    const renderLine = () => {
      const line = lines[lineIdx] || { speaker: npc?.name || '旁白', expression: 'normal', outfit: 'default', text: '...' };
      const spriteUrl = npc
        ? resolveNpcPortrait(npc, run.age, line.expression || 'normal', manifest, line.outfit || 'default')
        : null;
      if (spriteEl) {
        if (spriteUrl) {
          spriteEl.src = spriteUrl;
          spriteEl.hidden = false;
        } else {
          spriteEl.hidden = true;
        }
      }
      if (speakerEl) speakerEl.textContent = line.speaker || npc?.name || '旁白';
      if (textEl) textEl.textContent = line.text || '';
      if (progEl) progEl.textContent = `${lineIdx + 1} / ${lines.length}`;

      const isLast = lineIdx >= lines.length - 1;
      if (choicesEl) choicesEl.hidden = !isLast;
      if (btnNext) {
        btnNext.hidden = isLast && Array.isArray(scene.choices) && scene.choices.length > 0;
        btnNext.textContent = isLast ? '結束對話' : '下一句 ▶';
      }
    };

    if (choicesEl) {
      const choices = Array.isArray(scene.choices) ? scene.choices : [];
      choicesEl.innerHTML = choices
        .map((ch, idx) => `<button class="event-choice" type="button" data-dlg-choice="${idx}">${esc(ch.text)}</button>`)
        .join('');
      for (const chBtn of choicesEl.querySelectorAll('[data-dlg-choice]')) {
        chBtn.addEventListener('click', () => {
          if (choicePicked) return;
          choicePicked = true;
          const ch = choices[Number(chBtn.dataset.dlgChoice)];
          if (spriteEl && npc && ch.replyExpression) {
            const replyUrl = resolveNpcPortrait(npc, run.age, ch.replyExpression, manifest, lines[lines.length - 1]?.outfit || 'default');
            if (replyUrl) spriteEl.src = replyUrl;
          }
          if (speakerEl) speakerEl.textContent = npc ? npc.name : scene.npcName;
          if (textEl) textEl.textContent = ch.reply || '……';
          choicesEl.hidden = true;

          const res = actions.completeDialogueChoice({
            npcId: npc ? npc.id : scene.npcId,
            dialogueId: scene.id,
            title: scene.title,
            choiceText: ch.text,
            effects: ch.effects,
          });
          refreshMainView();
          renderPhoneModal();
          if (res.firstTime && ch.effects?.affection) {
            playSfx('affection_up');
            toast(`${npc ? npc.name : scene.npcName} 好感度 +${ch.effects.affection}！`, 'gold');
          } else {
            toast('已重溫互動回憶。', 'info');
          }
          if (btnNext) {
            btnNext.hidden = false;
            btnNext.textContent = '結束對話';
            btnNext.onclick = () => closeModal('dialogue');
          }
        });
      }
    }

    if (btnNext) {
      btnNext.onclick = () => {
        if (lineIdx < lines.length - 1) {
          lineIdx += 1;
          renderLine();
        } else {
          closeModal('dialogue');
        }
      };
    }

    renderLine();
    modal.hidden = false;
  }

  /* ================================================================== */
  /* NPC 初遇演出彈窗（場景圖＋立繪＋歲數自介＋金色前世印象＋2 選 1）       */
  /* ================================================================== */
  let npcMeetQueue = [];

  function openNpcMeetSequence(list) {
    if (!Array.isArray(list) || list.length === 0) return;
    npcMeetQueue = list.slice();
    renderCurrentNpcMeetModal();
  }

  function renderCurrentNpcMeetModal() {
    const modal = document.getElementById('modal-npc-meet');
    const body = document.getElementById('npc-meet-body');
    const titleEl = document.getElementById('npc-meet-title');
    const badgeEl = document.getElementById('npc-meet-route-badge');
    if (!modal || !body) return;
    const item = npcMeetQueue[0];
    if (!item) {
      closeModal('npc-meet');
      return;
    }
    const { run } = state();
    const npc = (gameData.npcs || []).find((n) => n && n.id === item.id) || {};
    const portrait = resolveNpcPortrait(npc, run?.age || 12, 'normal', gameData.assetsManifest);
    const bgPath = item.meetSceneBg || 'assets/game/backgrounds/scenes/bg_scene_cozy_cafe.png';
    const bgSrc = bgPath.startsWith('./') ? bgPath : `./${bgPath}`;
    if (titleEl) {
      titleEl.textContent = `${item.isGolden ? '🌟 ' : '✨ '}${item.meetTitle || `初遇 · ${item.name}`}`;
    }
    if (badgeEl) {
      badgeEl.textContent = item.routeTag || item.cohortName || (item.isGolden ? '金色人物' : '新結識');
    }

    const choices = Array.isArray(item.choices) && item.choices.length > 0
      ? item.choices
      : [
          { label: '主動打招呼認識（好感 +5）', reply: `${item.name}微笑著向你點頭，記下了彼此的聯絡方式。`, affectionDelta: 5 },
          { label: '禮貌寒暄並留個好印象（好感 +3）', reply: `${item.name}禮貌地回應，期待下次再碰面。`, affectionDelta: 3 },
        ];

    const pastLifeHtml = item.pastLifeImpression
      ? `
        <div class="npc-meet-pastlife">
          <div class="npc-meet-pastlife__label">✦ 模糊的前世印象（第一周目直覺）</div>
          <p class="npc-meet-pastlife__text">${esc(item.pastLifeImpression)}</p>
        </div>
      `
      : '';

    body.innerHTML = `
      <div class="npc-meet-stage">
        <img class="npc-meet-stage__bg" src="${esc(bgSrc)}" alt="" />
        <div class="npc-meet-stage__overlay">
          ${portrait ? `<img class="npc-meet-stage__portrait" src="${esc(portrait)}" alt="${esc(item.name)}" />` : ''}
          <div class="npc-meet-stage__meta">
            <div class="npc-meet-stage__name">${esc(item.name)} ${item.isGolden ? '<span class="gold-badge">金色人物</span>' : ''}</div>
            <div class="npc-meet-stage__work">${esc(item.work || '')}</div>
          </div>
        </div>
      </div>
      <div class="npc-meet-dialogue">
        <p class="npc-meet-dialogue__intro">${esc(item.meetIntro || `在 ${Math.floor(num(run?.age, 12))} 歲這一年，你結識了 ${item.name}。`)}</p>
        ${pastLifeHtml}
        <div id="npc-meet-reply-box" class="npc-meet-reply" hidden></div>
        <div id="npc-meet-choices" class="npc-meet-choices">
          ${choices
            .map(
              (ch, i) => `
            <button class="px-btn px-btn--small ${i === 0 ? 'px-btn--gold' : ''}" type="button" data-meet-choice="${i}">
              ${esc(ch.label || `回應 ${i + 1}`)}
            </button>
          `
            )
            .join('')}
        </div>
        <div id="npc-meet-next-row" class="npc-meet-next-row" hidden>
          <button class="px-btn px-btn--primary" type="button" id="btn-npc-meet-next">
            ${npcMeetQueue.length > 1 ? `認識下一位（尚餘 ${npcMeetQueue.length - 1} 位）→` : '收進聯絡簿，繼續人生 →'}
          </button>
        </div>
      </div>
    `;

    openModal('npc-meet');
    playSfx('affection_up');

    for (const btn of body.querySelectorAll('[data-meet-choice]')) {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.meetChoice || 0);
        const res = typeof actions.resolveNpcMeetChoice === 'function'
          ? actions.resolveNpcMeetChoice(item.id, idx)
          : { ok: true, reply: choices[idx]?.reply || '', affectionDelta: num(choices[idx]?.affectionDelta) };
        const replyBox = body.querySelector('#npc-meet-reply-box');
        const choiceBox = body.querySelector('#npc-meet-choices');
        const nextRow = body.querySelector('#npc-meet-next-row');
        if (choiceBox) choiceBox.hidden = true;
        if (replyBox) {
          replyBox.hidden = false;
          replyBox.innerHTML = `
            <p>${esc(res?.reply || choices[idx]?.reply || '彼此留下了不錯的第一印象。')}</p>
            ${num(res?.affectionDelta) > 0 ? `<span class="px-tag px-tag--gold">💗 好感 +${num(res.affectionDelta)}</span>` : ''}
          `;
        }
        if (nextRow) nextRow.hidden = false;
        refreshMainView();
      });
    }

    body.querySelector('#btn-npc-meet-next')?.addEventListener('click', () => {
      npcMeetQueue.shift();
      if (npcMeetQueue.length > 0) {
        renderCurrentNpcMeetModal();
      } else {
        closeModal('npc-meet');
      }
    });
  }

  function renderPhoneModal() {
    const { run } = state();
    const el = document.getElementById('phone-content');
    if (!el) return;
    const npcs = actions.getNpcList();
    const social = typeof actions.getNpcSocialSummary === 'function'
      ? actions.getNpcSocialSummary()
      : { cohorts: [], npcCohortMap: {}, npcRelMap: {} };
    const cohorts = social.cohorts || [];
    const npcCohortMap = social.npcCohortMap || {};
    const npcRelMap = social.npcRelMap || {};
    const npcUnlockMap = social.npcUnlockMap || {};
    const apexDiscountPct = num(social.celebrityThresholdDiscountPct, 0);
    const metNpcs = npcs.filter((n) => n.state?.met);
    let activeTab = ui.phoneCohort || 'all_met';
    let selectedCohort = cohorts.find((c) => c.id === activeTab) || null;
    if (activeTab !== 'all_met' && activeTab !== 'all_all' && !selectedCohort) {
      activeTab = 'all_met';
      ui.phoneCohort = 'all_met';
    }

    const visibleNpcs = activeTab === 'all_met'
      ? metNpcs
      : activeTab === 'all_all'
        ? npcs
        : selectedCohort
          ? npcs.filter((n) => (selectedCohort.memberIds || []).includes(n.id))
          : npcs;

    /* ---- 補強 B：單局聚焦（星標置頂）、排序與篩選 ---- */
    const focusSet = new Set(Array.isArray(run.npcFocusIds) ? run.npcFocusIds : []);
    const sortMode = ui.npcSortMode || 'focus';
    const portFilter = ui.npcPortFilter || 'all';

    // 每張卡片的插頭顏色集合（供篩選與資料驅動的選項清單使用）
    const npcPortsMap = new Map();
    const portUnion = new Set();
    if (typeof actions.getBlockPortInfo === 'function') {
      for (const npc of npcs) {
        const info = actions.getBlockPortInfo('npc', npc.id, 0);
        const rp = (info && info.rotatedPorts) || {};
        const set = new Set(Object.values(rp).filter(Boolean));
        npcPortsMap.set(npc.id, set);
        set.forEach((t) => portUnion.add(t));
      }
    }

    const hasReadyInteraction = (npc) => {
      const st = npc.state || {};
      if (st.deceased) return false;
      if (npc.crisisStatus && npc.crisisStatus.status === 'warning') return true;
      if (!st.met) return false;
      if (npc.is_romanceable && st.relationship !== 'lover' && num(st.affection) >= 60) return true;
      const tiers = Array.isArray(npc.borrowTraits) && npc.borrowTraits.length > 0 ? npc.borrowTraits : null;
      if (tiers && !(run.borrowedNpcIds || []).includes(npc.id)) {
        const active = tiers
          .filter((t) => num(st.affection) >= num(t.minAffection, 30))
          .sort((a, b) => num(a.minAffection) - num(b.minAffection))
          .slice(-1)[0];
        if (active) return true;
      }
      return false;
    };

    let listNpcs = visibleNpcs.slice();
    if (portFilter !== 'all') {
      listNpcs = listNpcs.filter((n) => (npcPortsMap.get(n.id) || new Set()).has(portFilter));
    }
    if (ui.npcEventFilter) {
      listNpcs = listNpcs.filter((n) => hasReadyInteraction(n));
    }
    const byAffection = (a, b) => num(b.state.affection) - num(a.state.affection);
    if (sortMode === 'affection') {
      listNpcs.sort(byAffection);
    } else if (sortMode === 'familiarity') {
      listNpcs.sort((a, b) => num(b.familiarity) - num(a.familiarity));
    } else {
      // 星標置頂（聚焦優先），其次好感最高
      listNpcs.sort((a, b) => {
        const fa = focusSet.has(a.id) ? 0 : 1;
        const fb = focusSet.has(b.id) ? 0 : 1;
        return fa !== fb ? fa - fb : byAffection(a, b);
      });
    }

    const renderLimit = Math.max(12, num(ui.npcRenderLimit, 24));
    const shownNpcs = listNpcs.slice(0, renderLimit);

    const portOptions = portUnion.size > 0
      ? (() => {
          const catalog = typeof actions.getPortTypes === 'function' ? actions.getPortTypes() : {};
          const chips = [...portUnion]
            .map((t) => {
              const meta = catalog[t] || {};
              return `<button type="button" class="npc-chip npc-chip--port${portFilter === t ? ' is-active' : ''}" data-npc-port="${esc(t)}" title="${esc(meta.label || t)}">
                <i class="port-dot port-dot--${esc(t)}"></i>${esc(meta.label || t)}
              </button>`;
            })
            .join('');
          return `<div class="npc-toolbar__group">
            <span class="npc-toolbar__label">插頭</span>
            <button type="button" class="npc-chip${portFilter === 'all' ? ' is-active' : ''}" data-npc-port="all">全部</button>
            ${chips}
          </div>`;
        })()
      : '';

    const socialLvPhone = num(run?.skills?.social);
    const socialAuraHtml = socialLvPhone >= 90
      ? `<div class="gm-aura-banner">${
          socialLvPhone >= 100
            ? '✨ 世紀人脈宗師生效中：免擺陪伴方塊全體已識夥伴每回好感自然 +2 · 配偶免冷落焦慮 · 借用詞條上限 5 格 · 殿堂名流門檻 8 折'
            : '🤝 全球斡旋傳奇生效中：殿堂名流結識門檻 8 折 · 資助世界專案再省 15%'
        }</div>`
      : '';

    const npcToolbarHtml = `
      ${socialAuraHtml}
      <div class="npc-toolbar">
        <div class="npc-toolbar__group">
          <span class="npc-toolbar__label">排序</span>
          <button type="button" class="npc-chip${sortMode === 'focus' ? ' is-active' : ''}" data-npc-sort="focus" title="已星標的常駐隊友置頂，其餘按好感排序">★ 聚焦優先</button>
          <button type="button" class="npc-chip${sortMode === 'affection' ? ' is-active' : ''}" data-npc-sort="affection">好感最高</button>
          <button type="button" class="npc-chip${sortMode === 'familiarity' ? ' is-active' : ''}" data-npc-sort="familiarity">跨周目熟悉</button>
        </div>
        ${portOptions}
        <div class="npc-toolbar__group">
          <button type="button" class="npc-chip${ui.npcEventFilter ? ' is-active' : ''}" data-npc-event-filter="1" title="僅顯示死劫預警中、可告白、或已達門檻可借用詞條的角色">⚡ 可即時互動</button>
          <span class="npc-toolbar__count">星標 ${focusSet.size}/8 · 顯示 ${shownNpcs.length}/${listNpcs.length}</span>
        </div>
      </div>
    `;

    const REL_ICONS = {
      bestie: '🤝',
      crush: '💞',
      partner: '🌟',
      comrade: '🛡️',
      mentor: '🎓',
      rival: '⚡',
      neighbor: '🏘️',
      family_friend: '🏡',
    };

    const tabsHtml = `
      <div class="cohort-tabs" role="tablist" aria-label="人物生活圈分組">
        <button type="button" class="cohort-tab${activeTab === 'all_met' ? ' is-active' : ''}" data-phone-cohort="all_met">
          🌐 已相識 (${metNpcs.length}/${npcs.length})
        </button>
        <button type="button" class="cohort-tab${activeTab === 'all_all' ? ' is-active' : ''}" data-phone-cohort="all_all">
          📋 全角色 (${npcs.length})
        </button>
        ${cohorts
          .map((c) => {
            const isSpec = c.kind === 'special';
            const lockMark = c.unlocked ? '' : '🔒 ';
            return `<button type="button" class="cohort-tab${activeTab === c.id ? ' is-active' : ''}${isSpec ? ' is-special' : ''}${c.unlocked ? '' : ' is-locked'}" data-phone-cohort="${esc(c.id)}" title="${esc(c.unlockHint || '')}">
              ${lockMark}${esc(c.badge)} (${c.metCount}/${c.totalCount})
            </button>`;
          })
          .join('')}
      </div>
    `;

    let cohortBannerHtml = '';
    if (selectedCohort) {
      const relItems = (selectedCohort.relationships || [])
        .map((r) => {
          const icon = REL_ICONS[r.type] || '🔗';
          const aLabel = r.aMet ? esc(r.aName) : `🔒 ${esc(r.aName)}`;
          const bLabel = r.bMet ? esc(r.bName) : `🔒 ${esc(r.bName)}`;
          return `<div class="cohort-rel-row${r.isCrossCohort ? ' is-cross' : ''}">
            <span class="cohort-rel-row__pair">${icon} <strong>${aLabel}</strong> ⇄ <strong>${bLabel}</strong></span>
            <span class="cohort-rel-row__tag">${esc(r.labelAtoB)}</span>
            ${r.ripple ? '<span class="cohort-rel-row__ripple">口碑聯動 +2</span>' : ''}
            <div class="cohort-rel-row__note">${esc(r.note || '')}</div>
          </div>`;
        })
        .join('');
      const grpItems = (selectedCohort.groupEvents || [])
        .map((ev) => `
          <div class="cohort-grp-item${ev.done ? ' is-done' : ''}">
            <span>${ev.done ? '✅ 已體驗' : `⏳ ${ev.minAge} 歲＋認識 ≥${ev.minMetMembers} 人觸發`}</span>
            <strong>${esc(ev.title)}</strong>
          </div>`)
        .join('');
      cohortBannerHtml = `
        <section class="cohort-banner${selectedCohort.kind === 'special' ? ' is-special' : ''}${selectedCohort.unlocked ? '' : ' is-locked'}" style="border-left:6px solid ${esc(selectedCohort.color || '#4a90e2')}">
          <div class="cohort-banner__head">
            <div>
              <h3 class="cohort-banner__title">${esc(selectedCohort.name)}</h3>
              <div class="cohort-banner__meta">${esc(selectedCohort.ageRangeText || '')} · 已結識 ${selectedCohort.metCount} / ${selectedCohort.totalCount} 位</div>
            </div>
            <span class="cohort-status-pill${selectedCohort.unlocked ? ' is-open' : ''}">${selectedCohort.unlocked ? '✨ 生活圈已解鎖' : '🔒 尚未解鎖'}</span>
          </div>
          <p class="cohort-banner__desc">${esc(selectedCohort.sceneDesc || '')}</p>
          ${!selectedCohort.unlocked ? `<div class="cohort-banner__unlock">🔑 解鎖條件：${esc(selectedCohort.unlockHint || '')}</div>` : ''}
          ${selectedCohort.id === 'cohort_apex_celebrities' ? `<div class="cohort-banner__unlock">👑 階梯門檻制：第一梯隊「頂流明星（6 位，億萬～十億級）」／ 第二梯隊「世界巔峰傳奇（4 位，百億～千億級）」${apexDiscountPct > 0 ? ` · ✨ 波斯萬國黃金權杖已啟用（全名流門檻 -${apexDiscountPct}%！）` : ''}</div>` : ''}
          ${grpItems ? `<div class="cohort-banner__section"><div class="cohort-banner__sub">🎬 同群組群體劇情</div>${grpItems}</div>` : ''}
          ${relItems ? `<div class="cohort-banner__section"><div class="cohort-banner__sub">🕸️ 角色彼此人際關係網（${selectedCohort.relationships.length} 條連繫）</div><div class="cohort-rel-grid">${relItems}</div></div>` : ''}
        </section>
      `;
    } else if (activeTab === 'all_met') {
      const unlockedSpecial = cohorts.filter((c) => c.kind === 'special' && c.unlocked);
      const lockedSpecial = cohorts.filter((c) => c.kind === 'special' && !c.unlocked);
      cohortBannerHtml = `
        <section class="cohort-overview">
          <div class="cohort-overview__line">
            人生會隨年齡階段與關鍵抉擇<strong>分批遇見</strong>不同生活圈的夥伴（已解鎖 ${cohorts.filter((c) => c.unlocked).length}/${cohorts.length} 個圈層）。點擊上方生活圈分頁可檢視<strong>人際關係網</strong>與<strong>同群組群體劇情</strong>！
          </div>
          ${
            lockedSpecial.length > 0
              ? `<div class="cohort-overview__hints">🔒 特殊奇遇圈待解鎖：${lockedSpecial
                  .map((c) => `<span class="cohort-hint-chip" title="${esc(c.unlockHint)}">${esc(c.badge)}（${esc(c.ageRangeText)}）</span>`)
                  .join('')}</div>`
              : unlockedSpecial.length > 0
                ? `<div class="cohort-overview__hints">✨ 已解鎖全部 ${unlockedSpecial.length} 個特殊奇遇生活圈！</div>`
                : ''
          }
          ${buildUpcomingCohortsHtml(cohorts)}
        </section>
      `;
    }

    el.innerHTML = `
      ${tabsHtml}
      ${npcToolbarHtml}
      ${cohortBannerHtml}
      <div class="npc-grid">
        ${shownNpcs.length === 0
          ? `<div class="empty-note" style="grid-column:1/-1;">${
              visibleNpcs.length === 0
                ? '目前尚未在此生活圈遇見任何人物。隨著年齡推進或達成特殊里程碑，新一批夥伴將會陸續登場！'
                : '目前篩選條件下沒有符合的角色，試著放寬排序或篩選。'
            }</div>`
          : shownNpcs
          .map((npc) => {
            const st = npc.state;
            const cohort = npcCohortMap[npc.id] || null;
            const rels = npcRelMap[npc.id] || [];
            const relHtml = rels.length > 0
              ? `<div class="npc-rel-box">
                  <div class="npc-rel-box__title">🕸️ 人際關係</div>
                  <div class="npc-rel-chips">
                    ${rels
                      .map((r) => {
                        const icon = REL_ICONS[r.type] || '🔗';
                        return `<span class="npc-rel-chip${r.otherMet ? '' : ' is-unmet'}" title="${esc(r.note || '')}">${icon} ${esc(r.label)}：<strong>${esc(r.otherName)}</strong>${r.otherMet ? '' : '（未相識）'}</span>`;
                      })
                      .join('')}
                  </div>
                </div>`
              : '';
            const layers = (npc.story_layers || [])
              .map((ly, i) => {
                const unlocked = st.unlockedStages.includes(i);
                const ageLock = `${ly.minAge ? `年滿 ${ly.minAge} 歲、` : ''}陪伴達 ${ly.requiredCount} 次${ly.deadlineAge ? `且 ≤ ${ly.deadlineAge} 歲` : ''}解鎖`;
                return `<div class="story-layer${unlocked ? ' is-unlocked' : ''}"><span>${unlocked ? '✓' : '🔒'}</span><span>${unlocked ? esc(ly.text) : ageLock}</span></div>`;
              })
              .join('');
            const uq = npc.ultimate_quest;
            const uqHtml = uq
              ? `<div class="quest-block-info">
                  <strong>金色心結：${esc(uq.title)}</strong><br>
                  ${esc(uq.true_condition || '')}<br>
                  狀態：${st.questCompleted ? '✅ 已完成！' : `黃金期連續陪伴 ${st.primeConsecutive}/${uq.requiredPrimeConsecutive || 3} 回合`}
                  ${st.moneyTrapped ? '<br><span style="color:#b83333;">⚠ 已觸發金錢陷阱，好感上限鎖死 70%</span>' : ''}
                </div>`
              : '';
            const portrait = resolveNpcPortrait(npc, run.age, st.affection >= 60 ? 'happy' : 'normal', gameData.assetsManifest);
            const completedInviteIds = new Set(Array.isArray(run.completedNpcInviteIds) ? run.completedNpcInviteIds : []);
            const npcAllInvites = (gameData.npcInvites || [])
              .filter((inv) => inv && inv.npcId === npc.id)
              .slice()
              .sort((a, b) => num(a.stage, 0) - num(b.stage, 0) || String(a.branch || '').localeCompare(String(b.branch || '')));
            const unlockedTimelineCount = npcAllInvites.filter((inv) => completedInviteIds.has(inv.id)).length;
            const memoryMapByTag = new Map(
              (Array.isArray(st.sharedMemories) ? st.sharedMemories : []).filter((m) => m && m.tag).map((m) => [m.tag, m])
            );
            const timelineHtml = npcAllInvites.length > 0
              ? `<details class="npc-memory-timeline">
                  <summary class="npc-memory-timeline__head">
                    <span>📖 歲月回憶時間軸</span>
                    <span class="npc-memory-timeline__count">已解鎖 ${unlockedTimelineCount} / ${npcAllInvites.length} 幕</span>
                  </summary>
                  <div class="npc-memory-timeline__list">
                    ${npcAllInvites
                      .map((inv) => {
                        const done = completedInviteIds.has(inv.id);
                        const branchLbl = inv.branch === 'lover' ? '💕 戀人線' : '🤝 摯友線';
                        const hasCustomCg = typeof inv.sceneBg === 'string' && inv.sceneBg.includes('cg/events/');
                        const memRec = inv.memoryTag ? memoryMapByTag.get(inv.memoryTag) : null;
                        if (!done) {
                          return `
                            <div class="npc-tl-item is-locked">
                              <span class="npc-tl-item__dot">🔒</span>
                              <div class="npc-tl-item__body">
                                <div class="npc-tl-item__top">
                                  <span class="npc-tl-item__tag">${branchLbl} · 第 ${num(inv.stage, 1)} 階段</span>
                                  <span class="npc-tl-item__age">${num(inv.minAge, 6)}歲+</span>
                                </div>
                                <div class="npc-tl-item__title">未解鎖回憶</div>
                                <div class="npc-tl-item__hint">${esc(inv.teaser || `好感達 ${num(inv.minAffection, 10)}% 並於限時邀約完成互動`)}</div>
                              </div>
                            </div>
                          `;
                        }
                        return `
                          <div class="npc-tl-item is-done">
                            <span class="npc-tl-item__dot">${inv.branch === 'lover' ? '💖' : '✨'}</span>
                            <div class="npc-tl-item__body">
                              <div class="npc-tl-item__top">
                                <span class="npc-tl-item__tag">${branchLbl}${memRec ? ` · ${memRec.age}歲記憶` : ''}</span>
                                ${hasCustomCg ? '<span class="npc-tl-item__cgbadge">🖼️ 專屬 CG</span>' : ''}
                              </div>
                              <div class="npc-tl-item__title">${esc(inv.title || inv.blockName || '專屬回憶')}</div>
                              <div class="npc-tl-item__story">${esc((inv.story || '').slice(0, 88))}${(inv.story || '').length > 88 ? '…' : ''}</div>
                              ${
                                hasCustomCg
                                  ? `<button class="npc-tl-cg-btn" type="button" data-open-timeline-cg="${esc(inv.id)}" title="點擊放大檢視專屬回憶 CG">
                                      <img class="npc-tl-cg-thumb" src="${esc(inv.sceneBg)}" alt="${esc(inv.title || npc.name)}" loading="lazy" />
                                      <span>🔍 點擊放大檢視 CG</span>
                                    </button>`
                                  : ''
                              }
                            </div>
                          </div>
                        `;
                      })
                      .join('')}
                  </div>
                </details>`
              : '';
            const fateObj = run.npcFates && run.npcFates[npc.id];
            const fateBadgeHtml = fateObj && fateObj.title
              ? `<div class="npc-fate-badge"><strong>✨ 命運去向：${esc(fateObj.title)}</strong><span>${esc(fateObj.desc || '')}</span></div>`
              : '';
            const borrowBlock = (() => {
              const tiers = Array.isArray(npc.borrowTraits) && npc.borrowTraits.length > 0 ? npc.borrowTraits : null;
              if (!tiers && !npc.borrowTrait) return '';
              const equipped = (run.borrowedNpcIds || []).includes(npc.id);
              if (tiers) {
                const sorted = tiers.slice().sort((a, b) => num(a.level || a.minAffection) - num(b.level || b.minAffection));
                const active = sorted.filter((t) => st.affection >= num(t.minAffection, 30)).slice(-1)[0] || null;
                const next = sorted.find((t) => st.affection < num(t.minAffection, 30)) || null;
                const minReq = num(sorted[0]?.minAffection, 30);
                const head = active
                  ? `<strong>借用詞條 Lv.${active.level || 1}：${esc(active.name)}</strong> — ${esc(active.desc)}`
                  : `<strong>Lv.1 專屬詞條：${esc(sorted[0].name)}</strong>（好感 ≥ ${minReq}% 解鎖）`;
                const nextLine = next && active
                  ? `<div style="color:#6c5c49;">下一階 Lv.${next.level || '?'}（好感 ≥ ${next.minAffection}%）：${esc(next.name)}</div>`
                  : next && !active
                    ? `<div style="color:#6c5c49;">滿階 Lv.${sorted[sorted.length - 1].level || 3}：${esc(sorted[sorted.length - 1].name)}</div>`
                    : `<div style="color:#1f7a43;">✓ 已達最高階段詞條</div>`;
                return `<div class="borrow-box">
                  <div>${head}</div>
                  ${nextLine}
                  <button class="px-btn px-btn--tiny ${equipped ? 'px-btn--danger' : active ? 'px-btn--accent' : ''}" type="button" data-borrow-npc="${esc(npc.id)}" ${active || equipped ? '' : 'disabled'}>
                    ${equipped ? '卸下詞條' : active ? `借用 Lv.${active.level || 1} 詞條` : `需好感 ≥ ${minReq}% 解鎖`}
                  </button>
                </div>`;
              }
              return `<div class="borrow-box">
                <div><strong>專屬詞條：${esc(npc.borrowTrait.name)}</strong> — ${esc(npc.borrowTrait.desc)}</div>
                <button class="px-btn px-btn--tiny ${equipped ? 'px-btn--danger' : st.affection >= 40 ? 'px-btn--accent' : ''}" type="button" data-borrow-npc="${esc(npc.id)}" ${st.affection >= 40 || equipped ? '' : 'disabled'}>
                  ${equipped ? '卸下詞條' : st.affection >= 40 ? '借用此詞條' : '需好感 ≥ 40% 解鎖'}
                </button>
              </div>`;
            })();
            const completedDlgs = Array.isArray(run.completedDialogues) ? run.completedDialogues : [];
            const isLover = st.relationship === 'lover';
            const npcScenes = (gameData.dialogues || []).filter((d) => d && d.npcId === npc.id);
            const friendScenes = npcScenes.filter((d) => d.relationship !== 'lover');
            const loverScenes = npcScenes.filter((d) => d.relationship === 'lover');
            const renderSceneBtn = (sc, kindLabel) => {
              const done = completedDlgs.includes(sc.id);
              const needLover = sc.relationship === 'lover';
              const unlocked =
                num(run.age) >= num(sc.minAge) &&
                st.affection >= num(sc.minAffection) &&
                (!needLover || isLover);
              const lockMsg = needLover && !isLover
                ? `🔒 需情侶＆${sc.minAge}歲＆好感${sc.minAffection}%：`
                : `🔒 ${sc.minAge}歲＆好感${sc.minAffection}%：`;
              return `<button class="px-btn px-btn--tiny ${done ? '' : unlocked ? (needLover ? 'px-btn--accent' : 'px-btn--primary') : ''}" type="button" data-open-dlg="${esc(sc.id)}" ${unlocked || done ? '' : 'disabled'}>
                ${done ? '✓ 已閱 · ' : unlocked ? kindLabel : lockMsg} ${esc(sc.title)}
              </button>`;
            };
            const dlgHtml = npcScenes.length
              ? `<div class="dialogue-list">
                  ${friendScenes.length ? `<div class="dialogue-section-label">💬 朋友路線</div>${friendScenes.map((sc) => renderSceneBtn(sc, '💬 好友劇情：')).join('')}` : ''}
                  ${loverScenes.length ? `<div class="dialogue-section-label dialogue-section-label--lover">💕 情侶專屬</div>${loverScenes.map((sc) => renderSceneBtn(sc, '💕 情侶劇情：')).join('')}` : ''}
                </div>`
              : '';
            const romSt = typeof actions.getNpcRomanceStatus === 'function'
              ? actions.getNpcRomanceStatus(npc.id)
              : { stageKey: isLover ? 'dating' : 'friend', label: isLover ? '情侶' : '朋友' };
            const attInfo = typeof actions.getNpcAttachmentInfo === 'function'
              ? actions.getNpcAttachmentInfo(npc.id)
              : null;
            const dynDef = getLiveNpcBlockDef(npc);
            const dynCells = dynDef && dynDef.shape ? dynDef.shape.flat().filter((v) => v === 1).length : 2;
            const secretUnlocked = typeof actions.isSecretPartnerUnlocked === 'function' && actions.isSecretPartnerUnlocked();
            const isMarriedRun = run.marriage && run.marriage.stage === 'married';
            const romBtns = [];
            if (st.met) {
              if (romSt.stageKey === 'ambiguous' || (romSt.stageKey === 'friend' && st.affection >= 70)) {
                if (st.affection >= 70) {
                  romBtns.push(`<button class="px-btn px-btn--tiny px-btn--gold" type="button" data-confess-npc="${esc(npc.id)}">💗 告白成為情侶</button>`);
                }
              }
              if (romSt.stageKey === 'dating' && num(run.age) >= 22 && st.affection >= 85 && (!run.marriage || run.marriage.stage !== 'married')) {
                romBtns.push(`<button class="px-btn px-btn--tiny px-btn--accent" type="button" data-engage-npc="${esc(npc.id)}">💍 求婚訂婚</button>`);
              }
              if ((romSt.stageKey === 'dating' || romSt.stageKey === 'engaged') && num(run.age) >= 22 && st.affection >= 90 && (!run.marriage || run.marriage.stage !== 'married')) {
                romBtns.push(`<button class="px-btn px-btn--tiny px-btn--primary" type="button" data-wedding-npc="${esc(npc.id)}">💒 籌辦婚禮</button>`);
              }
              if (romSt.stageKey === 'married') {
                romBtns.push(`<button class="px-btn px-btn--tiny px-btn--gold" type="button" data-open-family-from-phone="1">💍 前往家庭中心</button>`);
              }
              if (isMarriedRun && secretUnlocked && !romSt.isSpouse && !romSt.isSecretPartner && st.affection >= 80) {
                romBtns.push(`<button class="px-btn px-btn--tiny px-btn--accent" type="button" data-secret-npc="${esc(npc.id)}">🥂 安排紅顏私邸</button>`);
              }
            }
            const confessHtml = romBtns.length > 0 ? `<div class="romance-action-row">${romBtns.join('')}</div>` : '';
            const attBadgeHtml = attInfo
              ? `<span class="attachment-badge attachment-badge--${esc(attInfo.styleId)}" title="${esc(attInfo.desc || '')}">${attInfo.styleId === 'possessive' ? '🔒' : attInfo.styleId === 'affectionate' ? '💞' : '🧭'} ${esc(attInfo.label)}</span>`
              : '';
            const stageBadgeHtml = romSt.isSpouse
              ? '<span class="romance-stage-pill romance-stage-pill--married">💍 配偶</span>'
              : romSt.isSecretPartner
                ? '<span class="romance-stage-pill romance-stage-pill--secret">🥂 紅顏</span>'
                : romSt.stageKey === 'engaged'
                  ? '<span class="romance-stage-pill romance-stage-pill--engaged">💍 訂婚中</span>'
                  : isLover
                    ? '<span class="lover-badge">💕 情侶</span>'
                    : romSt.stageKey === 'ambiguous'
                      ? '<span class="romance-stage-pill">✨ 曖昧</span>'
                      : npc.is_romanceable
                        ? '<span class="px-tag">可攻略</span>'
                        : '';
            const isDeceased = !!st.deceased;
            const crisisSt = npc.crisisStatus || null;
            const isCrisisWarning = crisisSt && crisisSt.status === 'warning';
            const isCrisisRescued = !!st.rescuedFromCrisis || (crisisSt && crisisSt.status === 'rescued');
            const crisisBadgeHtml = isDeceased
              ? `<span class="deceased-badge">🕯️ 已故（${st.deceasedAge || crisisSt?.age || crisisSt?.triggerAge || '?'}歲）</span>`
              : isCrisisRescued
                ? '<span class="rescued-badge">✨ 逆命羈絆</span>'
                : isCrisisWarning
                  ? `<span class="crisis-warn-badge">⚠️ ${crisisSt.triggerAge}歲死劫預警</span>`
                  : '';
            const crisisWarnBannerHtml = (!isDeceased && isCrisisWarning)
              ? `<div class="npc-crisis-banner">${esc(crisisSt.warnText)}</div>`
              : '';
            return `
              <article class="npc-card" data-golden="${npc.is_golden}" data-unmet="${!st.met && !isDeceased}" data-lover="${isLover && !isDeceased}" data-deceased="${isDeceased}">
                <div class="npc-card__head">
                  ${portrait ? `<img class="npc-card__portrait" src="${esc(portrait)}" alt="${esc(npc.name)}" loading="lazy">` : ''}
                  <div class="npc-card__identity">
                    <span class="npc-card__name">${esc(npc.name)}</span>
                    <span class="npc-card__work">${esc(npc.work || '')}</span>
                  </div>
                  ${!isDeceased ? `<button class="npc-focus-btn${focusSet.has(npc.id) ? ' is-on' : ''}" type="button" data-npc-focus="${esc(npc.id)}" title="${focusSet.has(npc.id) ? '取消單局聚焦星標' : '設為單局聚焦（置頂顯示，最多 8 位）'}" aria-pressed="${focusSet.has(npc.id)}">★</button>` : ''}
                  <span class="npc-card__badges">
                    ${cohort ? `<span class="cohort-mini-badge" style="border-color:${esc(cohort.color || '#4a90e2')}">${esc(cohort.badge)}</span>` : ''}
                    ${npc.is_golden ? '<span class="gold-badge">金色</span>' : ''}
                    ${crisisBadgeHtml}
                    ${!isDeceased ? stageBadgeHtml : ''}
                    ${!isDeceased ? attBadgeHtml : ''}
                  </span>
                </div>
                ${
                  isDeceased
                    ? `<div class="npc-deceased-memorial">
                        <div class="npc-deceased-memorial__title">🕯️ 本局已永久退場 · ${st.deceasedAge || crisisSt?.age || '?'} 歲遇劫離世（${esc(st.deceasedReason || crisisSt?.reason || '命運死劫')}）</div>
                        <div class="npc-deceased-memorial__desc">該角色已離開這條時間線，本局無法再邀請同行、約會、戀愛、結婚、合夥或借用詞條。下周目提前 2 年將啟動宿命預警，待你逆轉悲劇。</div>
                        ${crisisSt?.letterText ? `<div class="npc-deceased-memorial__desc" style="margin-top:4px;font-style:italic;">遺言：${esc(crisisSt.letterText)}</div>` : ''}
                      </div>`
                    : !st.met
                    ? `<div class="empty-note">尚未相遇 · ${
                        npc.unlockHint
                          ? `🔑 個人門檻：${esc(npc.unlockHint)}${npc.meetAge ? `（年滿 ${npc.meetAge} 歲）` : ''}${apexDiscountPct > 0 ? ` · 權杖 -${apexDiscountPct}%` : ''}${cohort && !cohort.unlocked ? `；並須先解鎖【${esc(cohort.shortName)}】` : ''}`
                          : cohort
                            ? esc(cohort.unlockHint)
                            : `預計 ${npc.meetAge || 6} 歲後遇見`
                      }</div>${crisisWarnBannerHtml}${relHtml}`
                    : `
                    <div class="affection-bar">
                      <div class="affection-bar__fill" style="width:${st.affection}%"></div>
                      <span class="affection-bar__text">好感度 ${st.affection}% · ${esc(romSt.label || (isLover ? '戀人' : '朋友'))} · 背包 ${dynCells} 格 · 跨周目熟悉 ${npc.familiarity}%</span>
                    </div>
                    ${crisisWarnBannerHtml}
                    ${relHtml}
                    ${
                      npc.dejaVuLine
                        ? `<div class="dejavu-quote"><div class="dejavu-quote__label">✦ 多周目既視感暗號</div>「${esc(npc.dejaVuLine)}」</div>`
                        : ''
                    }
                    <div class="kv-row"><span>陪伴次數 / 期限</span><span>${st.companionCount} 次（≤ ${npc.deadlineAge || '∞'} 歲）</span></div>
                    ${confessHtml}
                    ${fateBadgeHtml}
                    ${layers}
                    ${uqHtml}
                    ${dlgHtml}
                    ${timelineHtml}
                    ${borrowBlock}
                  `
                }
              </article>
            `;
          })
          .join('')}
      </div>
      ${listNpcs.length > shownNpcs.length
        ? `<div class="npc-load-more"><button class="px-btn px-btn--small px-btn--accent" type="button" data-npc-load-more="1">載入更多（尚有 ${listNpcs.length - shownNpcs.length} 位）</button></div>`
        : ''}
      ${(() => {
        const deadlines = typeof actions.getNpcDeadlineWarnings === 'function' ? actions.getNpcDeadlineWarnings() : [];
        const dlHtml = deadlines.length > 0
          ? `<section class="phone-deadline-strip">
              <strong>⏳ 離別倒數提醒：</strong>
              ${deadlines.map((d) => `<span class="px-tag px-tag--gold">${esc(d.name)}（約剩 ${d.remainYears} 年 · ${d.deadlineAge} 歲離開）</span>`).join(' ')}
            </section>`
          : '';
        const meetingsMap = gameData.npcMeetings || {};
        const curAge = num(run.age, 6);
        const unmetClues = (gameData.npcs || [])
          .filter((n) => {
            if (!n || !n.id) return false;
            const st = run.npcState?.[n.id];
            if (st && (st.met || st.deceased)) return false;
            if (n.deadlineAge !== undefined && n.deadlineAge !== null && curAge > num(n.deadlineAge)) return false;
            return num(n.meetAge, 6) <= curAge + 10;
          })
          .sort((a, b) => num(a.meetAge, 6) - num(b.meetAge, 6))
          .slice(0, 16);
        if (unmetClues.length > 0 && onboardingUI && typeof onboardingUI.showContextTip === 'function') {
          const phoneEl = document.getElementById('modal-phone');
          if (phoneEl && !phoneEl.hidden) onboardingUI.showContextTip('npc_silhouette_clues');
        }
        const clueHtml = unmetClues.length > 0
          ? `<details class="phone-silhouette-box">
              <summary class="phone-silhouette-box__head">🔮 未結識人物剪影與邂逅線索（目前／近期可遇 ${unmetClues.length} 位 · 走對應路線即可邂逅）</summary>
              <div class="phone-silhouette-grid">
                ${unmetClues.map((n) => {
                  const mEntry = meetingsMap[n.id] || {};
                  const hint = mEntry.unlockHint || n.unlockHint || `年齡達 ${num(n.meetAge, 12)} 歲後有機會在對應路線遇見。`;
                  const rTag = mEntry.routeTag || n.routeTag || (n.is_golden ? '金色奇遇' : '路線邂逅');
                  const portrait = resolveNpcPortrait(n, Math.max(curAge, num(n.meetAge, 12)), 'normal', gameData.assetsManifest);
                  return `
                    <div class="phone-silhouette-card">
                      ${portrait ? `<img class="phone-silhouette-card__img" src="${esc(portrait)}" alt="未知人物剪影" loading="lazy" />` : '<span class="phone-silhouette-card__img phone-silhouette-card__img--empty">?</span>'}
                      <div class="phone-silhouette-card__body">
                        <div class="phone-silhouette-card__head">
                          <strong>??? ${n.is_golden ? '<span class="gold-badge">金色線索</span>' : ''}</strong>
                          <span class="px-tag">${esc(rTag)} · ${num(n.meetAge, 12)}歲+</span>
                        </div>
                        <p class="phone-silhouette-card__hint">${esc(hint)}</p>
                      </div>
                    </div>
                  `;
                }).join('')}
              </div>
            </details>`
          : '';
        return dlHtml + clueHtml;
      })()}
    `;
    for (const tab of el.querySelectorAll('[data-phone-cohort]')) {
      tab.addEventListener('click', () => {
        ui.phoneCohort = tab.dataset.phoneCohort;
        ui.npcRenderLimit = 24;
        renderPhoneModal();
      });
    }
    for (const upChip of el.querySelectorAll('[data-upcoming-cohort]')) {
      upChip.addEventListener('click', () => {
        ui.phoneCohort = upChip.dataset.upcomingCohort;
        ui.npcRenderLimit = 24;
        renderPhoneModal();
      });
    }
    for (const chip of el.querySelectorAll('[data-npc-sort]')) {
      chip.addEventListener('click', () => {
        ui.npcSortMode = chip.dataset.npcSort;
        ui.npcRenderLimit = 24;
        renderPhoneModal();
      });
    }
    for (const chip of el.querySelectorAll('[data-npc-port]')) {
      chip.addEventListener('click', () => {
        ui.npcPortFilter = chip.dataset.npcPort;
        ui.npcRenderLimit = 24;
        renderPhoneModal();
      });
    }
    for (const chip of el.querySelectorAll('[data-npc-event-filter]')) {
      chip.addEventListener('click', () => {
        ui.npcEventFilter = !ui.npcEventFilter;
        ui.npcRenderLimit = 24;
        renderPhoneModal();
      });
    }
    const loadMoreBtn = el.querySelector('[data-npc-load-more]');
    if (loadMoreBtn) {
      loadMoreBtn.addEventListener('click', () => {
        ui.npcRenderLimit = renderLimit + 24;
        renderPhoneModal();
      });
    }
    for (const btn of el.querySelectorAll('[data-npc-focus]')) {
      btn.addEventListener('click', () => {
        const res = actions.toggleNpcFocus(btn.dataset.npcFocus);
        if (!res.ok) {
          toast(res.reason || '無法更新單局聚焦', 'warn');
          return;
        }
        playSfx('click');
        if (!res.focused) ui.npcRenderLimit = 24;
        renderPhoneModal();
      });
    }
    for (const btn of el.querySelectorAll('[data-confess-npc]')) {
      btn.addEventListener('click', () => {
        const res = actions.confessToNpc(btn.dataset.confessNpc);
        if (!res.ok) toast(res.reason || '告白失敗', 'error');
        else {
          playSfx('confess_success');
          toast(`💕 告白成功！與 ${res.npc.name} 正式成為情侶！`, 'gold');
          if (res.event) processEventQueue([res.event], { isPostAdvance: true });
        }
        refreshMainView();
        renderPhoneModal();
      });
    }
    for (const btn of el.querySelectorAll('[data-engage-npc]')) {
      btn.addEventListener('click', () => {
        const res = actions.proposeEngagement(btn.dataset.engageNpc);
        if (!res.ok) toast(res.reason || '訂婚失敗', 'error');
        else {
          playSfx('achievement');
          toast(`💍 求婚成功！與 ${res.npc.name} 訂下終身之約！`, 'gold');
          if (res.event) processEventQueue([res.event], { isPostAdvance: true });
        }
        refreshMainView();
        renderPhoneModal();
      });
    }
    for (const btn of el.querySelectorAll('[data-wedding-npc]')) {
      btn.addEventListener('click', () => {
        ui.weddingTargetNpcId = btn.dataset.weddingNpc;
        openModal('wedding');
      });
    }
    for (const btn of el.querySelectorAll('[data-open-family-from-phone]')) {
      btn.addEventListener('click', () => {
        closeModal('phone');
        openModal('family');
      });
    }
    for (const btn of el.querySelectorAll('[data-secret-npc]')) {
      btn.addEventListener('click', () => {
        const targetNpcId = btn.dataset.secretNpc;
        const targetNpc = (gameData.npcs || []).find((n) => n.id === targetNpcId);
        const res = actions.assignSecretPartner(targetNpcId);
        if (!res.ok) toast(res.reason || '無法安排紅顏', 'error');
        else {
          playSfx('confess_success');
          toast(`🥂 已將 ${targetNpc ? targetNpc.name : targetNpcId} 納入首富紅顏清單，前往家庭中心可分配豪宅減格！`, 'gold');
        }
        refreshMainView();
        renderPhoneModal();
      });
    }
    for (const btn of el.querySelectorAll('[data-open-dlg]')) {
      btn.addEventListener('click', () => {
        const scene = (gameData.dialogues || []).find((d) => d && d.id === btn.dataset.openDlg);
        if (!scene) return;
        const npc = (gameData.npcs || []).find((n) => n.id === scene.npcId) || null;
        openDialogueModal(scene, npc);
      });
    }
    for (const btn of el.querySelectorAll('[data-open-timeline-cg]')) {
      btn.addEventListener('click', () => {
        const inv = (gameData.npcInvites || []).find((x) => x && x.id === btn.dataset.openTimelineCg);
        if (!inv || !inv.sceneBg) return;
        actions.unlockCg?.(inv.sceneBg);
        const npc = (gameData.npcs || []).find((n) => n.id === inv.npcId);
        openCgLightbox({
          cg: inv.sceneBg,
          title: `${npc ? npc.name + ' · ' : ''}${inv.title || '歲月回憶'}`,
          desc: inv.story || inv.teaser || '',
          unlocked: true,
        });
      });
    }
    for (const btn of el.querySelectorAll('[data-borrow-npc]')) {
      btn.addEventListener('click', () => {
        const res = actions.toggleBorrowNpcTrait(btn.dataset.borrowNpc);
        if (!res.ok) toast(res.reason || '操作失敗', 'error');
        else toast(res.equipped ? '已裝備 NPC 借用詞條！' : '已卸下借用詞條。', 'success');
        renderPhoneModal();
      });
    }
  }

  function renderBookshelfModal() {
    const { meta, run } = state();
    const content = document.getElementById('bookshelf-content');
    if (!content) return;
    for (const tabBtn of document.querySelectorAll('[data-bs-tab]')) {
      tabBtn.classList.toggle('is-active', tabBtn.dataset.bsTab === ui.bookshelfTab);
    }

    if (ui.bookshelfTab === 'skills') {
      const mastery = typeof actions.getSkillMasterySummary === 'function' ? actions.getSkillMasterySummary() : null;
      const skillItems = mastery?.skills || [];
      const skillsHtml = skillItems
        .map((s) => {
          const prodigy = s.rebirthActive ? '<span class="prodigy-tag">⚡ 前世×1.15溫故</span>' : '';
          const tutorTag = s.hiredExpert ? `<span class="mastery-mini-tag">🎓 ${esc(s.hiredExpert.name)}</span>` : '';
          const capNote = s.cappedBySingularFocus ? '<span class="mastery-cap-tag">上限89</span>' : '';
          return `<div class="skill-row skill-row--mastery">
            <span class="skill-row__name">${s.icon} ${esc(s.name)}</span>
            <div class="skill-row__bar">
              <div class="skill-row__fill" style="width:${Math.min(100, s.exactLevel)}%;background:${esc(s.tier.color)};"></div>
            </div>
            <span class="skill-row__value">
              <strong>${s.level}/${s.effectiveCap}</strong>
              <span class="mastery-tier-pill" style="background:${esc(s.tier.color)};">${esc(s.tier.label)}</span>
              <span class="mastery-mult-pill">×${s.totalSpeedMult.toFixed(2)}</span>
              ${prodigy}${tutorTag}${capNote}
            </span>
          </div>`;
        })
        .join('');
      const milestonesHtml = `
        <div class="quest-block-info" style="margin-top:8px;">
          <strong>技能宗師與里程碑：</strong>
          全技能採 0–100 分段邊際遞減，愈高階愈慢，單周目最多 1 項修至 100 級宗師。
          學習 Lv.10「寫功課」縮為 1×1 · Lv.15「上課」縮為 2×2 ｜
          職場 Lv.10 薪資 ×1.5 · Lv.18 上班方塊縮減 1 欄 ｜
          體魄 Lv.18 背包擴容 · Lv.20 老化灰格減半
          <div style="margin-top:6px;">
            <button class="px-btn px-btn--tiny px-btn--accent" type="button" data-jump-mastery="1">🎓 前往聘請專家私教與查看 NPC 師承</button>
          </div>
        </div>
      `;
      const RARITY_LABELS = { common: '普通', rare: '稀有', epic: '史詩', golden: '金色' };
      const traitSummary = typeof actions.getTraitSummary === 'function' ? actions.getTraitSummary() : null;
      const totals = traitSummary?.totals || {};
      const slotInfo = traitSummary?.slotInfo || { equippedIds: [], permanentIds: [], maxSlots: 6 };
      const borrowedIds = Array.isArray(run.borrowedNpcIds) ? run.borrowedNpcIds : [];
      const bonusChips = [];
      if (num(totals.studyExpMult) > 1.005) bonusChips.push(`📚 學習 ×${totals.studyExpMult}`);
      if (num(totals.workExpMult) > 1.005) bonusChips.push(`💼 職場 ×${totals.workExpMult}`);
      if (num(totals.investExpMult) > 1.005) bonusChips.push(`📈 投資 ×${totals.investExpMult}`);
      if (num(totals.socialExpMult) > 1.005) bonusChips.push(`🤝 社交 ×${totals.socialExpMult}`);
      if (num(totals.artExpMult) > 1.005) bonusChips.push(`🎨 藝術 ×${totals.artExpMult}`);
      if (num(totals.workIncomeMult) > 1.005) bonusChips.push(`💵 收入 ×${totals.workIncomeMult}`);
      if (num(totals.worldlyMult) > 1.005) bonusChips.push(`🏆 世俗 ×${totals.worldlyMult}`);
      if (num(totals.scratchcardBonus) > 0) bonusChips.push(`🎲 檢定 +${totals.scratchcardBonus}`);
      if (num(totals.maxHealthBonus) > 0) bonusChips.push(`❤️ 健康上限 +${totals.maxHealthBonus}`);
      if (num(totals.turnHealthRegen) > 0 || num(totals.turnMoodRegen) > 0 || num(totals.turnEnergyRegen) > 0) {
        bonusChips.push(`✨ 每回合回復 健+${num(totals.turnHealthRegen)}/心+${num(totals.turnMoodRegen)}/精+${num(totals.turnEnergyRegen)}`);
      }
      if (num(totals.petBuffMult) > 1.005 || num(totals.petUpkeepDiscountPct) > 0 || num(totals.petLongevityBonus) > 0) {
        bonusChips.push(`🐾 寵物 Buff×${totals.petBuffMult || 1}${totals.petUpkeepDiscountPct ? ` 開銷-${totals.petUpkeepDiscountPct}%` : ''}${totals.petLongevityBonus ? ` 壽命+${totals.petLongevityBonus}年` : ''}`);
      }
      if (num(totals.romanceAffectionMult) > 1.005 || num(totals.weddingCostDiscountPct) > 0 || num(totals.childGrowthBonusPct) > 0) {
        bonusChips.push(`💍 戀家 好感×${totals.romanceAffectionMult || 1}${totals.weddingCostDiscountPct ? ` 婚禮-${totals.weddingCostDiscountPct}%` : ''}${totals.childGrowthBonusPct ? ` 子女+${totals.childGrowthBonusPct}%` : ''}`);
      }
      if (num(totals.expeditionRiskReductionPct) > 0 || num(totals.expeditionCostDiscountPct) > 0 || num(totals.expeditionLootMult) > 1.005 || num(totals.expeditionVitalSavePct) > 0) {
        bonusChips.push(`🧭 探險 風險-${totals.expeditionRiskReductionPct || 0}% 拍賣×${totals.expeditionLootMult || 1}${totals.expeditionVitalSavePct ? ` 減傷-${totals.expeditionVitalSavePct}%` : ''}`);
      }
      if (num(totals.marketFeeDiscountPct) > 0 || num(totals.investReturnBonusPct) > 0 || num(totals.companyGrowthBonusPct) > 0 || num(totals.ipoValuationBonusPct) > 0 || num(totals.marketAlertBonusTurns) > 0) {
        bonusChips.push(`🏦 金融創業 費率-${totals.marketFeeDiscountPct || 0}% 報酬+${totals.investReturnBonusPct || 0}% 企業+${totals.companyGrowthBonusPct || 0}%${totals.ipoValuationBonusPct ? ` IPO+${totals.ipoValuationBonusPct}%` : ''}${totals.marketAlertBonusTurns ? ` 預警+${totals.marketAlertBonusTurns}` : ''}`);
      }
      if (totals.randomEventInsight) bonusChips.push('🔮 隨機事件洞察 +2');
      if (totals.oracleHistory) bonusChips.push('⏳ 歷史先知預警');
      const summaryPanelHtml = `
        <div class="trait-summary-panel" id="trait-summary-panel">
          <div class="trait-summary-panel__head">
            <div class="trait-summary-panel__title">📊 當前詞條總加成（軟上限保護：倍率 >2.2× 折減、硬封頂 3.2×）</div>
            <div class="trait-summary-panel__slots">
              <span class="px-tag px-tag--gold">核心成長槽：${slotInfo.equippedIds.length} / ${slotInfo.maxSlots}</span>
              <span class="px-tag">常駐天賦：${slotInfo.permanentIds.length}</span>
              <span class="px-tag">NPC 借用：${borrowedIds.length} / 2</span>
            </div>
          </div>
          <div class="trait-summary-panel__chips">
            ${bonusChips.length > 0 ? bonusChips.map((c) => `<span class="trait-bonus-chip">${esc(c)}</span>`).join('') : '<span class="muted">目前尚無主動數值倍率詞條生效，達成里程碑或向摯友借用詞條可啟動強大流派加成！</span>'}
          </div>
        </div>
      `;
      const traitsHtml = actions
        .getTraitList()
        .slice()
        .sort((a, b) => {
          const rank = (x) => (x.equipped ? 0 : x.owned ? 1 : x.unlocked ? 2 : 3);
          return rank(a) - rank(b);
        })
        .map((t) => {
          const rarity = t.rarity || (t.isGoldenReward ? 'golden' : t.isStarter ? 'common' : 'rare');
          const iconPath = findManifestFile(gameData.assetsManifest?.traits, t.icon || `${t.id}.png`);
          const statusLabel = !t.owned
            ? (t.unlocked ? '（他世已解鎖）' : '（未解鎖）')
            : t.permanent
              ? '（✨ 常駐天賦）'
              : t.equipped
                ? '（✅ 核心槽裝備中）'
                : '（📦 已獲得 · 備用中）';
          const equipBtnHtml = t.owned && !t.permanent
            ? `<button class="px-btn px-btn--tiny ${t.equipped ? 'px-btn--gold' : ''}" type="button" data-toggle-trait="${esc(t.id)}">${t.equipped ? '卸下' : '裝備'}</button>`
            : '';
          return `<div class="trait-card" data-active="${t.equipped}" data-owned="${t.owned}" data-golden="${!!t.isGoldenReward}" data-rarity="${esc(rarity)}">
            ${iconPath ? `<img class="trait-card__icon" src="${esc(iconPath)}" alt="${esc(t.name)}" loading="lazy">` : ''}
            <div class="trait-card__body">
              <div class="trait-card__name">
                ${esc(t.name)}
                <span class="trait-rarity" data-rarity="${esc(rarity)}">${RARITY_LABELS[rarity] || '普通'}</span>
                <span class="trait-card__status">${statusLabel}</span>
                ${equipBtnHtml}
              </div>
              <div class="trait-card__desc">${esc(t.desc)}</div>
              ${t.unlockCondition ? `<div class="trait-card__cond">條件：${esc(t.unlockCondition)}</div>` : ''}
            </div>
          </div>`;
        })
        .join('');
      content.innerHTML = `<div class="panel-subtitle">生活技能</div><div class="skill-grid">${skillsHtml}</div>${milestonesHtml}<div class="panel-subtitle" style="margin-top:12px;">詞條總覽與核心配裝</div>${summaryPanelHtml}<div class="trait-list">${traitsHtml}</div>`;
      const jumpBtn = content.querySelector('[data-jump-mastery]');
      if (jumpBtn) {
        jumpBtn.addEventListener('click', () => {
          ui.bookshelfTab = 'mastery';
          renderBookshelfModal();
        });
      }
      content.querySelectorAll('[data-toggle-trait]').forEach((btn) => {
        btn.addEventListener('click', () => {
          if (typeof actions.toggleEquipTrait !== 'function') return;
          const res = actions.toggleEquipTrait(btn.dataset.toggleTrait);
          if (!res.ok) {
            toast(res.reason || '無法切換詞條裝備狀態', 'error');
            return;
          }
          toast(res.equipped ? '已裝備至核心詞條槽位！' : '已從核心槽位卸下詞條。', 'success');
          renderBookshelfModal();
        });
      });
    } else if (ui.bookshelfTab === 'mastery') {
      const mastery = actions.getSkillMasterySummary();
      const tiersStrip = (mastery.tiers || [])
        .map((t) => `<span class="mastery-curve-chip" style="border-color:${esc(t.color)};color:${esc(t.color)};">${esc(t.label)} ${t.min}-${t.max} (${Math.round(num(t.efficiency) * 1000) / 10}%)</span>`)
        .join('');
      const sealsList = mastery.grandmasterSeals || [];
      const sealBannerHtml = `
        <div class="mastery-seal-banner${sealsList.length > 0 ? ' has-seals' : ''}">
          <div class="mastery-seal-banner__title">🏆 跨周目傳承 · 前世宗師印記（${sealsList.length} / 5）</div>
          <div class="mastery-seal-banner__desc">
            ${
              sealsList.length > 0
                ? `已銘刻印記：${sealsList
                    .map((k) => {
                      const skObj = (mastery.skills || []).find((x) => x.key === k);
                      return `<span class="mastery-seal-chip">👑 ${esc(skObj?.name || k)}宗師</span>`;
                    })
                    .join(' ')}（未來每局開局自帶 Lv.${mastery.grandmasterSealConfig?.startLevel || 5} 且成長速度永久 +${Math.round(num(mastery.grandmasterSealConfig?.growthBonus || 0.15) * 100)}%）`
                : '將任意核心技能練至 Lv.100 登峰造極，即可永久銘刻「前世宗師印記」——未來每一世開局自帶 Lv.5、成長速度永久 +15%，並解鎖該流派專屬宗師 CG 結局！'
            }
          </div>
        </div>
      `;
      const cardsHtml = (mastery.skills || [])
        .map((s) => {
          const expertsHtml = (s.experts || [])
            .map((e) => {
              const disabled = e.hired || e.superseded || !e.ageMet || !e.canAfford;
              const effHire = e.effectiveHireCost !== undefined ? e.effectiveHireCost : e.hireCost;
              const effUpkeep = e.effectiveUpkeep !== undefined ? e.effectiveUpkeep : e.upkeepPerTurn;
              const discPct = num(e.hireCost) > 0 ? Math.round((1 - effHire / num(e.hireCost)) * 100) : 0;
              const discTag = discPct > 0 ? `（議價-${discPct}%）` : '';
              const btnText = e.hired
                ? '✓ 指導中'
                : e.superseded
                  ? '已聘更高階'
                  : !e.ageMet
                    ? `需 ${e.minAge} 歲`
                    : !e.canAfford
                      ? `資金不足 (${formatMoneyShort(effHire)})`
                      : `聘請 (${formatMoneyShort(effHire)})`;
              return `<div class="mastery-expert-row${e.hired ? ' is-hired' : ''}">
                <div class="mastery-expert-row__info">
                  <div class="mastery-expert-row__name">Tier ${e.tier} · ${esc(e.name)} <span class="mastery-bonus-badge">+${Math.round(num(e.growthBonus) * 100)}%</span></div>
                  <div class="mastery-expert-row__desc">${esc(e.desc)}（顧問費 ${formatMoneyShort(effUpkeep)}/回合${discTag}）</div>
                </div>
                <div class="mastery-expert-row__actions">
                  ${
                    e.hired
                      ? `<button class="px-btn px-btn--tiny px-btn--danger" type="button" data-dismiss-tutor="${esc(s.key)}">解約</button>`
                      : `<button class="px-btn px-btn--tiny ${disabled ? '' : 'px-btn--accent'}" type="button" data-hire-tutor="${esc(e.id)}" ${disabled ? 'disabled' : ''}>${esc(btnText)}</button>`
                  }
                </div>
              </div>`;
            })
            .join('');
          const perksHtml = (s.perks || [])
            .map((p) => `<div class="mastery-perk-item${p.unlocked ? ' is-unlocked' : ''}">
              <div class="mastery-perk-item__head">
                <span class="mastery-perk-lv">Lv.${p.level}</span>
                <strong>${esc(p.name)}</strong>
                <span class="mastery-perk-state">${p.unlocked ? '✓ 已生效' : '未解鎖'}</span>
              </div>
              <div class="mastery-perk-item__desc">${esc(p.desc)}</div>
            </div>`)
            .join('');
          const actSkill = s.activeSkill;
          const activeSkillHtml = actSkill
            ? `<div class="mastery-active-box${actSkill.canCast ? ' is-ready' : actSkill.unlocked ? ' is-unlocked' : ''}">
                <div class="mastery-active-box__info">
                  <div class="mastery-active-box__name">${actSkill.icon || '⚡'} 流派主動技：${esc(actSkill.name)}（Lv.${actSkill.unlockLevel || 40} · CD ${actSkill.cooldownTurns || 4} 回合）</div>
                  <div class="mastery-active-box__desc">${esc(actSkill.desc)}</div>
                </div>
                <button class="px-btn px-btn--tiny ${actSkill.canCast ? 'px-btn--accent' : ''}" type="button" data-mastery-cast="${esc(s.key)}" ${actSkill.canCast ? '' : 'disabled'}>
                  ${actSkill.canCast ? '⚡ 施放' : esc(actSkill.blockReason || '未就緒')}
                </button>
              </div>`
            : '';
          const mentors = s.npcMentors?.metMentors || [];
          const mentorListHtml = mentors.length
            ? mentors
                .map((m) => `<span class="mastery-mentor-chip${m.isPlaced ? ' is-active' : ''}">${esc(m.name)}（${esc(m.title)} · 好感${m.affection}%${m.isPlaced ? ' · 🤝同回合+25%' : m.passiveBonus > 0 ? ` · 被動+${Math.round(m.passiveBonus * 100)}%` : ''}）</span>`)
                .join('')
            : '<span class="mastery-empty-mentor">尚未結識此領域師承 NPC（可透過各階段生活圈認識並提升好感，或放入時間背包共學加速）。</span>';
          return `<section class="mastery-card${s.isGrandmaster ? ' is-grandmaster' : ''}">
            <header class="mastery-card__head">
              <div class="mastery-card__title">
                <span>${s.icon} ${esc(s.name)}</span>
                <span class="mastery-tier-pill" style="background:${esc(s.tier.color)};">${esc(s.tier.badge)}</span>
                ${s.hasGrandmasterSeal ? '<span class="mastery-seal-mini">✦ 前世印記+15%</span>' : ''}
                ${s.isGrandmaster ? '<span class="mastery-gm-crown">👑 宗師登頂</span>' : ''}
                ${s.cappedBySingularFocus ? '<span class="mastery-cap-tag">本局已有宗師 · 上限 89</span>' : ''}
              </div>
              <div class="mastery-card__stats">
                <strong>Lv.${s.level}</strong>${s.level < s.effectiveCap ? `<small>.${String(s.progressPct).padStart(2, '0')}</small>` : ''} / ${s.effectiveCap}
                · 曲線效率 ${s.efficiencyPct}%
                · 總加速 <strong>×${s.totalSpeedMult.toFixed(2)}</strong>
              </div>
            </header>
            <div class="mastery-bar-track">
              <div class="mastery-bar-fill" style="width:${Math.min(100, s.exactLevel)}%;background:${esc(s.tier.color)};"></div>
            </div>
            ${activeSkillHtml}
            <div class="mastery-subblock">
              <div class="mastery-subblock__label">✨ 六階流派實戰質變（已解鎖 ${s.unlockedPerkCount || 0} / ${(s.perks || []).length}）</div>
              <div class="mastery-perk-ladder">${perksHtml}</div>
            </div>
            <div class="mastery-subblock">
              <div class="mastery-subblock__label">🤝 領域 NPC 師承（被動 +${Math.round(num(s.npcMentors?.passiveBonus) * 100)}% · 背包共學 +${Math.round(num(s.npcMentors?.activeBonus) * 100)}%）</div>
              <div class="mastery-mentor-list">${mentorListHtml}</div>
            </div>
            <div class="mastery-subblock">
              <div class="mastery-subblock__label">🎓 專家私教（目前加速 +${s.expertBonusPct}%）</div>
              <div class="mastery-expert-list">${expertsHtml}</div>
            </div>
          </section>`;
        })
        .join('');
      content.innerHTML = `
        <div class="summary-strip" style="margin-bottom:10px;">
          <div class="summary-tile"><span class="summary-tile__label">當前資金</span><span class="summary-tile__value">${formatMoneyShort(run.money)}</span></div>
          <div class="summary-tile"><span class="summary-tile__label">本局宗師數</span><span class="summary-tile__value">${mastery.grandmasterCount} / 1</span></div>
          <div class="summary-tile"><span class="summary-tile__label">已就緒主動技</span><span class="summary-tile__value">${(mastery.readyActiveSkills || []).length} / ${(mastery.unlockedActiveSkills || []).length}</span></div>
          <div class="summary-tile"><span class="summary-tile__label">每回合私教顧問費</span><span class="summary-tile__value">${formatMoneyShort(mastery.totalUpkeep)}</span></div>
        </div>
        ${sealBannerHtml}
        <div class="mastery-rule-box">
          <strong>分段邊際遞減曲線：</strong>${tiersStrip}
          <div style="margin-top:4px;font-size:11px;color:var(--ink-soft);">
            同回合重複堆疊同一技能會有疲勞遞減；專注單一領域、致富後聘請專家私教並與對應 NPC 共學，才能在一生中修至 100 級宗師極境並解鎖專屬宗師 CG 結局！
          </div>
        </div>
        <div class="mastery-grid">${cardsHtml}</div>
      `;
      for (const btn of content.querySelectorAll('[data-mastery-cast]')) {
        btn.addEventListener('click', () => {
          const res = actions.activateSkillUltimate(btn.dataset.masteryCast);
          if (!res || !res.ok) {
            toast(res?.reason || '施放失敗', 'error');
            return;
          }
          playSfx('gold');
          toast(res.summary, 'gold');
          refreshMainView();
          renderBookshelfModal();
        });
      }
      for (const btn of content.querySelectorAll('[data-hire-tutor]')) {
        btn.addEventListener('click', () => {
          const res = actions.hireSkillTutor(btn.dataset.hireTutor);
          if (!res || !res.ok) {
            toast(res?.reason || '聘請失敗', 'error');
            return;
          }
          playSfx('gold');
          toast(`成功聘請「${res.expert.name}」！技能成長效率大幅提升。`, 'success');
          refreshMainView();
          renderBookshelfModal();
        });
      }
      for (const btn of content.querySelectorAll('[data-dismiss-tutor]')) {
        btn.addEventListener('click', () => {
          const res = actions.dismissSkillTutor(btn.dataset.dismissTutor);
          if (!res || !res.ok) {
            toast(res?.reason || '解約失敗', 'error');
            return;
          }
          toast(`已與「${res.dismissed.name}」解約。`, 'info');
          refreshMainView();
          renderBookshelfModal();
        });
      }
    } else if (ui.bookshelfTab === 'tree') {
      const discoveredCount = (meta.discoveredActivities || []).length;
      const totalUnlockables = (gameData.activities || []).filter((a) => !a.isMandatory && a.unlock).length;
      const branchesHtml = Object.keys(TREE_GROUP_LABELS)
        .map((grp) => {
          const list = (gameData.activities || [])
            .filter((a) => !a.isMandatory && (a.treeGroup || 'career') === grp)
            .sort((a, b) => num(a.tier, 1) - num(b.tier, 1));
          if (list.length === 0) return '';
          const nodesHtml = list
            .map((act) => {
              const { mode, st, parentName } = getFogState(act);
              if (mode === 'fog') {
                return `<div class="tree-node is-fog">
                  <div class="tree-node__tier">Tier ${act.tier || 2} · 迷霧未解</div>
                  <div class="tree-node__name">？？？</div>
                  <div class="tree-node__desc">需先解鎖前置「${esc(parentName)}」</div>
                </div>`;
              }
              const color = act.color || '#4a90e2';
              return `<div class="tree-node${mode === 'unlocked' ? ' is-unlocked' : st.canUnlock ? ' is-ready' : ''}">
                <div>
                  <div class="tree-node__tier">Tier ${act.tier || 1}${act.minAge ? ` · ${act.minAge}歲+` : ''}</div>
                  <div class="tree-node__head">
                    ${miniShapeHtml(act.shape, color, 'palette-item__shape')}
                    <div>
                      <div class="tree-node__name">${esc(act.name)} ${act.coOpWithFriend ? '<span class="co-op-badge">🤝共玩</span>' : ''}</div>
                      ${st.discoveredInPastRun && mode !== 'unlocked' ? '<span class="past-life-badge">✦ 前世記憶免前置7折</span>' : ''}
                    </div>
                  </div>
                  <div class="tree-node__desc" style="margin-top:4px;">${esc(mode === 'unlocked' ? (act.desc || formatCostText(act.cost)) : (act.unlock?.desc || ''))}</div>
                </div>
                ${
                  mode === 'unlocked'
                    ? '<div style="color:#1f7a43;font-weight:700;font-size:11px;">✓ 已解鎖</div>'
                    : `<div>
                        ${renderUnlockChecklistHtml(st)}
                        <button class="px-btn px-btn--tiny ${st.canUnlock ? 'px-btn--accent' : ''}" style="width:100%;" type="button" data-tree-unlock="${esc(act.id)}" ${st.canUnlock ? '' : 'disabled'}>
                          ${renderUnlockBtnLabel(st)}
                        </button>
                      </div>`
                }
              </div>`;
            })
            .join('');
          return `<section class="tree-branch"><h3 class="tree-branch__title">${TREE_GROUP_LABELS[grp]}</h3><div class="tree-tiers">${nodesHtml}</div></section>`;
        })
        .join('');
      content.innerHTML = `
        <div class="summary-strip" style="margin-bottom:10px;">
          <div class="summary-tile"><span class="summary-tile__label">當前盤纏</span><span class="summary-tile__value">$${num(run.money).toLocaleString('en-US')}</span></div>
          <div class="summary-tile"><span class="summary-tile__label">跨周目已探索活動</span><span class="summary-tile__value">${discoveredCount} / ${totalUnlockables}</span></div>
        </div>
        <div class="tree-ladder">${branchesHtml}</div>
      `;
      for (const btn of content.querySelectorAll('[data-tree-unlock]')) {
        btn.addEventListener('click', () => {
          const res = actions.unlockActivity(btn.dataset.treeUnlock);
          if (!res.ok) {
            toast(res.reason || '無法解鎖', 'error');
            return;
          }
          toast('解鎖成功！下一階迷霧已散開，且已永久記錄至跨周目圖鑑。', 'success');
          refreshMainView();
          renderBookshelfModal();
          const bpModal = document.getElementById('modal-backpack');
          if (bpModal && !bpModal.hidden) renderBackpackModal();
        });
      }
    } else if (ui.bookshelfTab === 'history') {
      const hist = (gameData.events || []).filter((e) => e.type === 'history');
      const known = new Set(meta.knownHistoryEvents || []);
      content.innerHTML = `<div class="history-list">${hist
        .map((ev) => {
          const isKnown = known.has(ev.id);
          const triggered = (run.triggeredEvents || []).includes(ev.id);
          return `<div class="history-item${isKnown ? ' is-known' : ''}${triggered ? ' is-triggered' : ''}">
            <div class="history-item__title">${isKnown ? esc(ev.title) : '？？？未知歷史浪潮'}（${ev.triggerAge} 歲）</div>
            <div class="history-item__meta">${triggered ? '✓ 本局已親歷' : isKnown ? `✦ 前世記憶：${esc(ev.oracleHint || '')}` : '尚未在任何周目遇見'}</div>
          </div>`;
        })
        .join('')}</div>`;
    } else {
      const logs = actions.getLogs(80).slice().reverse();
      content.innerHTML = logs.length
        ? `<table class="log-table"><thead><tr><th>時間</th><th>內容</th></tr></thead><tbody>${logs.map((l) => `<tr><td>${esc(l.age)}歲·R${esc(l.turn)}</td><td>${esc(l.text)}</td></tr>`).join('')}</tbody></table>`
        : '<div class="empty-note">尚無人生記錄</div>';
    }
  }

  function renderDrawerModal() {
    const { meta, run } = state();
    const cards = actions.getCardBookData();
    if (!cards.some((c) => c.cardId === ui.selectedDrawerCardId)) {
      ui.selectedDrawerCardId = run.activeCardId || 1;
    }
    const active = cards.find((c) => c.cardId === ui.selectedDrawerCardId) || cards[0];
    const metaEl = document.getElementById('drawer-meta');
    const gridEl = document.getElementById('drawer-grid');
    const legendEl = document.getElementById('drawer-legend');
    const listEl = document.getElementById('drawer-card-list');
    const infoEl = document.getElementById('drawer-run-info');
    if (!active || !gridEl) return;

    const rememberedCount = Object.keys(meta.cardMemory?.[String(active.cardId)] || {}).length;
    if (metaEl) metaEl.textContent = `卡 #${String(active.cardId).padStart(3, '0')} · 跨周目已透視 ${rememberedCount}/20 格`;
    gridEl.innerHTML = active.cells
      .map((c) => `<div class="drawer-cell" data-state="${c.state}">${c.state === 'unknown' ? '?' : c.value}</div>`)
      .join('');
    if (legendEl) legendEl.innerHTML = '<span>? 未知格</span><span>金色：跨周目已透視</span><span>劃線：本局已刮開</span>';
    if (listEl) {
      listEl.innerHTML = cards
        .map((c) => {
          const memCnt = Object.keys(meta.cardMemory?.[String(c.cardId)] || {}).length;
          return `<button class="card-list-item${c.cardId === active.cardId ? ' is-active' : ''}" type="button" data-card-pick="${c.cardId}">
            <span>卡 #${String(c.cardId).padStart(3, '0')}</span>
            <span class="card-list-item__count">記憶 ${memCnt}/20 · 餘 ${c.stats.remainingCount}</span>
          </button>`;
        })
        .join('');
      for (const b of listEl.querySelectorAll('[data-card-pick]')) {
        b.addEventListener('click', () => {
          ui.selectedDrawerCardId = Number(b.dataset.cardPick);
          renderDrawerModal();
        });
      }
    }
    if (infoEl) {
      infoEl.innerHTML = `
        <div>目前持有卡：#${String(run.activeCardId).padStart(3, '0')}</div>
        <div>本局已廢棄：${(run.discardedCards || []).length} 張</div>
        <div>大數(15–20)機率：${active.stats.probHigh}%</div>
      `;
    }
  }

  function resolvePlayerPortrait(run, manifest) {
    const pool = manifest?.player_portraits;
    if (!Array.isArray(pool) || pool.length === 0) return null;
    const gender = run?.playerGender || 'neutral';
    const age = num(run?.age, 6);
    const stageToken = age < 12 ? 'child' : age < 18 ? 'teen' : age < 31 ? 'young_adult' : age < 51 ? 'middle_age' : 'senior';
    const expr = num(run?.mood, 70) >= 65 ? 'happy' : 'normal';
    const prefix = `player_${gender}_${stageToken}_`;
    return (
      pool.find((p) => p.includes(`${prefix}${expr}.png`)) ||
      pool.find((p) => p.includes(`${prefix}normal.png`)) ||
      pool.find((p) => p.includes(`player_${gender}_`)) ||
      pool[0]
    );
  }

  function renderMirrorModal() {
    const { run } = state();
    const el = document.getElementById('mirror-content');
    if (!el) return;
    const maxHealth = calcMaxHealth(run);
    const curGender = run.playerGender || 'neutral';
    const playerImg = resolvePlayerPortrait(run, gameData.assetsManifest);

    const attrsHtml = Object.entries(ATTR_LABELS)
      .map(([k, label]) => {
        const val = num(run.attributes?.[k], 10);
        return `<div class="attr-row"><span class="attr-row__label">${label}</span><div class="attr-row__bar"><div class="attr-row__fill" style="width:${Math.min(100, val * 3)}%"></div></div><span class="attr-row__value">${val}</span></div>`;
      })
      .join('');

    const mastery = typeof actions.getSkillMasterySummary === 'function' ? actions.getSkillMasterySummary() : null;
    const skillMasteryHtml = (mastery?.skills || [])
      .map((s) => `<div class="attr-row attr-row--skill">
        <span class="attr-row__label">${s.icon} ${esc(SKILL_LABELS[s.key] || s.name)}</span>
        <div class="attr-row__bar"><div class="attr-row__fill" style="width:${Math.min(100, s.exactLevel)}%;background:${esc(s.tier.color)};"></div></div>
        <span class="attr-row__value">${s.level}/${s.effectiveCap} <small style="color:${esc(s.tier.color)};">${esc(s.tier.label)}</small></span>
      </div>`)
      .join('');

    el.innerHTML = `
      <div class="mirror-hero">
        ${playerImg ? `<img class="mirror-portrait" src="${esc(playerImg)}" alt="主角鏡像" loading="lazy">` : ''}
        <div class="mirror-hero__info">
          <div style="font-weight:700;font-size:15px;">當前樣貌 · ${num(run.age)} 歲</div>
          <div style="font-size:12px;color:var(--ink-soft);">鏡中的你會隨歲月成長改變（童年／少年／青年／中年／銀髮）。</div>
          <div class="mirror-gender-tabs">
            ${[['male', '男主角'], ['female', '女主角'], ['neutral', '中性形象']]
              .map(([g, label]) => `<button class="px-btn px-btn--tiny ${curGender === g ? 'px-btn--primary' : ''}" type="button" data-set-gender="${g}">${label}</button>`)
              .join('')}
          </div>
        </div>
      </div>
      <div class="mirror-layout">
        <div>
          <div class="panel-subtitle">五維能力</div>
          ${attrsHtml}
        </div>
        <div>
          <div class="panel-subtitle">五大技能宗師（0–100）</div>
          ${skillMasteryHtml}
          <div style="margin-top:8px;">
            <button class="px-btn px-btn--tiny px-btn--accent" type="button" id="btn-mirror-open-mastery">🎓 聘請專家私教 · 查看 NPC 師承</button>
          </div>
        </div>
      </div>
      <div class="summary-strip" style="margin-top:14px;">
        <div class="summary-tile"><span class="summary-tile__label">健康</span><span class="summary-tile__value">${num(run.health)} / ${maxHealth}</span></div>
        <div class="summary-tile"><span class="summary-tile__label">精力</span><span class="summary-tile__value">${num(run.energy)} / 100</span></div>
        <div class="summary-tile"><span class="summary-tile__label">心態</span><span class="summary-tile__value">${num(run.mood)} / 100</span></div>
      </div>
      ${roomLifeUI ? roomLifeUI.buildAwakenedTraitsHtml() : ''}
    `;
    for (const b of el.querySelectorAll('[data-set-gender]')) {
      b.addEventListener('click', () => {
        actions.setPlayerGender(b.dataset.setGender);
        renderMirrorModal();
      });
    }
    const openMasteryBtn = el.querySelector('#btn-mirror-open-mastery');
    if (openMasteryBtn) {
      openMasteryBtn.addEventListener('click', () => {
        closeModal('mirror');
        ui.bookshelfTab = 'mastery';
        openModal('bookshelf');
      });
    }
  }

  function renderWealthModal() {
    const { run } = state();
    const content = document.getElementById('wealth-content');
    if (!content) return;
    for (const tb of document.querySelectorAll('[data-wealth-tab]')) {
      tb.classList.toggle('is-active', tb.dataset.wealthTab === ui.wealthTab);
    }
    const w = run.wealth || { staffIds: [], luxuryIds: [], worldProjectIds: [], celebrityCooldowns: {} };
    const wealthData = gameData.wealth || {};
    const money = num(run.money);

    let cardsHtml = '';
    if (ui.wealthTab === 'partners') {
      const summary = actions.getPartnerSeatSummary();
      if (!summary.unlocked) {
        cardsHtml = `<div class="empty-note" style="grid-column:1/-1;">🤝 伴侶合夥席位將於 <strong>40 歲</strong> 開放（目前 ${num(run.age)} 歲）。屆時可邀請高好感戀人／摯友擔任投資長（CIO）、健康長（CHO）或文化策略長（CCO），減免對應死亡危機門檻並啟用雙人結局加成！</div>`;
      } else {
        const workLvSeat = num(run?.skills?.work);
        const seatAuraBanner = workLvSeat >= 100
          ? `<div class="gm-aura-banner" style="grid-column:1/-1;margin-bottom:4px;">👑 傳奇商業教父宗師生效中：家族辦公室三大合夥席位（CIO／CHO／CCO）每回合被動收益全面 +35%！</div>`
          : '';
        cardsHtml = seatAuraBanner + summary.seats
          .map((seat) => {
            const currentPortrait = seat.assignedNpc
              ? resolveNpcPortrait(seat.assignedNpc, run.age, 'happy', gameData.assetsManifest)
              : null;
            const options = [
              '<option value="">— 空缺席位 —</option>',
              ...seat.candidates.map((cand) => {
                const sel = seat.assignedNpcId === cand.id ? 'selected' : '';
                const rel = cand.relationship === 'lover' ? '💕戀人' : '摯友';
                const fit = cand.recommended ? ' ★推薦' : '';
                return `<option value="${esc(cand.id)}" ${sel}>${esc(cand.name)}（${rel} · 好感${cand.affection}%${fit}）</option>`;
              }),
            ].join('');
            return `
              <div class="partner-seat-card">
                <div>
                  <div class="wealth-card__top">
                    ${currentPortrait ? `<img class="wealth-card__sprite" src="${esc(currentPortrait)}" alt="${esc(seat.assignedNpc.name)}" style="object-fit:cover;object-position:top;">` : ''}
                    <div>
                      <div class="wealth-card__title">${esc(seat.title)}</div>
                      <div class="wealth-card__meta">${seat.assignedNpc ? `現任：${esc(seat.assignedNpc.name)}` : '尚未任命合夥人'}</div>
                    </div>
                  </div>
                  <p class="wealth-card__desc">${esc(seat.desc)}</p>
                  <p class="wealth-card__meta" style="margin-top:4px;">✦ ${esc(seat.buff)}</p>
                </div>
                <select class="partner-seat-card__select" data-partner-seat="${esc(seat.seatId)}">${options}</select>
              </div>
            `;
          })
          .join('');
      }
    } else if (ui.wealthTab === 'staff') {
      const govProf = typeof actions.getHighWealthGovernance === 'function' ? actions.getHighWealthGovernance() : null;
      const hasGmAutoGov = num(run?.skills?.work) >= 100 || num(run?.skills?.invest) >= 100;
      const hasGmCashComp = num(run?.skills?.invest) >= 100;
      const govBannerHtml = govProf && govProf.active
        ? `<div class="wealth-card" style="grid-column:1/-1;border-color:#f59e0b;background:rgba(245,158,11,0.08);">
            <div class="wealth-card__title">⚖️ 破億高資產治理儀表板 · ${esc(govProf.tierLabel)} ${hasGmAutoGov ? '<span class="gm-aura-badge">👑 宗師遙控治理・免方塊不萎縮</span>' : ''}</div>
            <p class="wealth-card__desc" style="margin-top:6px;">
              目前財富治理方塊需求：<strong>${govProf.effectiveCells} 格</strong>（原 ${govProf.baseCells} 格${govProf.financeStaffCount > 0 ? `，已由 ${govProf.financeStaffCount} 支金融幕僚縮減` : ''}）｜
              幕僚利潤分成（Carry）：<strong>${govProf.carryPct}%</strong>｜
              本回合親管狀態：<strong>${govProf.blockPlaced ? '已放入背包' : (hasGmAutoGov ? '宗師遙控中（免擺方塊）' : '未放入背包')}</strong>${govProf.partnerAssisted ? ' ＋ 💍伴侶免費協管' : ''}｜
              預估淨報酬：<strong>${govProf.estimatedNetRatePerTurn >= 0 ? '+' : ''}${govProf.estimatedNetRatePerTurn}%/回合</strong>${govProf.estimatedDoubleYears ? `（約 ${govProf.estimatedDoubleYears} 年翻倍）` : '（未管理將微幅縮水）'}
            </p>
          </div>`
        : `<div class="wealth-card" style="grid-column:1/-1;opacity:0.9;">
            <div class="wealth-card__title">🌱 破億前自由成長期（現金 &lt; $1 億） ${hasGmCashComp ? '<span class="gm-aura-badge">📈 百年複利宗師・免方塊每回 +4%</span>' : ''}</div>
            <p class="wealth-card__desc" style="margin-top:4px;">資產達 $1 億後將啟動高資產治理：可親放「財富治理方塊」衝 3–4 年翻倍，或聘請金融幕僚分潤（16%–36% Carry）換取一半背包時間，亦可請配偶插頭免費協管！</p>
          </div>`;
      cardsHtml = govBannerHtml + (wealthData.staff || [])
        .map((s) => {
          const hired = (w.staffIds || []).includes(s.id);
          const sprite = resolveWealthSprite('staff', s, gameData.assetsManifest);
          return `<div class="wealth-card${hired ? ' is-owned' : ''}">
            <div>
              <div class="wealth-card__top">
                ${sprite ? `<img class="wealth-card__sprite" src="${esc(sprite)}" alt="${esc(s.name)}" loading="lazy">` : ''}
                <div>
                  <div class="wealth-card__title">${esc(s.name)}</div>
                  <div class="wealth-card__meta">${esc(s.role)} · 聘僱費 ${formatMoneyShort(s.costMoney)}</div>
                </div>
              </div>
              <p class="wealth-card__desc">${esc(s.desc)}</p>
            </div>
            ${
              hired
                ? '<div style="color:#1f7a43;font-weight:700;font-size:12px;">✓ 任職服務中</div>'
                : `<button class="px-btn px-btn--small px-btn--accent" type="button" data-hire-staff="${esc(s.id)}" ${money >= s.costMoney ? '' : 'disabled'}>聘僱 (${formatMoneyShort(s.costMoney)})</button>`
            }
          </div>`;
        })
        .join('');
    } else if (ui.wealthTab === 'luxury') {
      const allLux = wealthData.luxuries || [];
      const activeCat = ui.luxuryCategory || '全部';
      const filteredLux = allLux.filter((lx) => activeCat === '全部' || lx.category === activeCat);
      cardsHtml = filteredLux
        .map((lx) => {
          const owned = (w.luxuryIds || []).includes(lx.id);
          const sprite = resolveWealthSprite('luxury', lx, gameData.assetsManifest);
          const passiveTags = [];
          if (num(lx.passiveMood) > 0) passiveTags.push(`心態+${num(lx.passiveMood)}/回`);
          if (num(lx.passiveWorldly) > 0) passiveTags.push(`世俗+${num(lx.passiveWorldly)}/回`);
          const vitalPills = [];
          const cb = lx.capBonus || {};
          const pr = lx.passiveRegen || {};
          if (num(cb.health) > 0) vitalPills.push(`<span class="lux-vital-pill lux-vital-pill--cap">❤️上限+${num(cb.health)}</span>`);
          if (num(cb.energy) > 0) vitalPills.push(`<span class="lux-vital-pill lux-vital-pill--cap">⚡上限+${num(cb.energy)}</span>`);
          if (num(cb.mood) > 0) vitalPills.push(`<span class="lux-vital-pill lux-vital-pill--cap">😊上限+${num(cb.mood)}</span>`);
          if (num(pr.health) > 0) vitalPills.push(`<span class="lux-vital-pill lux-vital-pill--regen">❤️+${num(pr.health)}/回</span>`);
          if (num(pr.energy) > 0) vitalPills.push(`<span class="lux-vital-pill lux-vital-pill--regen">⚡+${num(pr.energy)}/回</span>`);
          if (num(pr.mood) > 0 && num(lx.passiveMood) <= 0) {
            vitalPills.push(`<span class="lux-vital-pill lux-vital-pill--regen">😊+${num(pr.mood)}/回</span>`);
          }
          if (lx.specialPerk) {
            vitalPills.push(`<span class="lux-vital-pill lux-vital-pill--perk">🧬 ${esc(lx.specialPerk)}</span>`);
          }
          if (num(lx.ageDecayReduction) > 0) {
            vitalPills.push(`<span class="lux-vital-pill lux-vital-pill--perk">🌿 老化衰退 -${Math.round(num(lx.ageDecayReduction) * 100)}%</span>`);
          }
          if (num(lx.healthCrisisDiffReduction) > 0) {
            vitalPills.push(`<span class="lux-vital-pill lux-vital-pill--perk">🛡️ 健康死劫 -${num(lx.healthCrisisDiffReduction)}</span>`);
          }
          if (lx.longevityAgingShield) {
            vitalPills.push('<span class="lux-vital-pill lux-vital-pill--perk">🧬 高齡鎖格減半</span>');
          }
          if (lx.id === 'lux_wellness_med_jet') {
            vitalPills.push('<span class="lux-vital-pill lux-vital-pill--perk">🚑 住院費減半・鎖格降至2</span>');
          }
          return `<div class="wealth-card${owned ? ' is-owned' : ''}">
            <div>
              <div class="wealth-card__top">
                ${sprite ? `<img class="wealth-card__sprite" src="${esc(sprite)}" alt="${esc(lx.name)}" loading="lazy">` : ''}
                <div>
                  <div class="wealth-card__title">${lx.tierLabel ? `<span class="lux-tier-pill">${esc(lx.tierLabel)}</span> ` : ''}${esc(lx.name)}</div>
                  <div class="wealth-card__meta">[${esc(lx.category)}] 售價 ${formatMoneyShort(lx.costMoney)} · 世俗分 +${num(lx.worldlyScore).toLocaleString('en-US')}${passiveTags.length ? ` · ${passiveTags.join(' / ')}` : ''}</div>
                </div>
              </div>
              <p class="wealth-card__desc">${esc(lx.desc)}</p>
              ${vitalPills.length ? `<div class="lux-vitals-tags">${vitalPills.join('')}</div>` : ''}
            </div>
            ${
              owned
                ? '<div style="color:#1f7a43;font-weight:700;font-size:12px;">✓ 已收入私人藏館</div>'
                : `<button class="px-btn px-btn--small px-btn--gold" type="button" data-buy-luxury="${esc(lx.id)}" ${money >= lx.costMoney ? '' : 'disabled'}>購入收藏 (${formatMoneyShort(lx.costMoney)})</button>`
            }
          </div>`;
        })
        .join('');
    } else if (ui.wealthTab === 'celebrity') {
      cardsHtml = (wealthData.celebrities || [])
        .map((cb) => {
          const onCd = num(w.celebrityCooldowns?.[cb.id]) === num(run.turn);
          const sprite = resolveWealthSprite('celebrity', cb, gameData.assetsManifest);
          return `<div class="wealth-card">
            <div>
              <div class="wealth-card__top">
                ${sprite ? `<img class="wealth-card__sprite" src="${esc(sprite)}" alt="${esc(cb.name)}" loading="lazy">` : ''}
                <div>
                  <div class="wealth-card__title">${esc(cb.name)}</div>
                  <div class="wealth-card__meta">邀約費 $${num(cb.costMoney).toLocaleString('en-US')}</div>
                </div>
              </div>
              <p class="wealth-card__desc">${esc(cb.desc)}</p>
            </div>
            <button class="px-btn px-btn--small px-btn--accent" type="button" data-invite-celeb="${esc(cb.id)}" ${!onCd && money >= cb.costMoney ? '' : 'disabled'}>
              ${onCd ? '本回合已交流' : `邀請交流 ($${num(cb.costMoney).toLocaleString('en-US')})`}
            </button>
          </div>`;
        })
        .join('');
    } else {
      cardsHtml = (wealthData.worldProjects || [])
        .map((wp) => {
          const done = (w.worldProjectIds || []).includes(wp.id);
          const sprite = resolveWealthSprite('world', wp, gameData.assetsManifest);
          const alt = wp.altSkillReq && typeof wp.altSkillReq === 'object' ? wp.altSkillReq : null;
          const skillQualifies = Boolean(alt && alt.skill && num(run.skills?.[alt.skill]) >= num(alt.level || 75));
          const effectiveCost = skillQualifies ? num(alt.costMoney) : num(wp.costMoney);
          const canAfford = money >= effectiveCost;
          const altMeta = alt
            ? `<div class="wealth-card__meta" style="color:${skillQualifies ? '#1f7a43' : '#64748b'};">雙軌專家路線：${esc(alt.label)}${skillQualifies ? '（✓ 已達標）' : ''}</div>`
            : '';
          return `<div class="wealth-card${done ? ' is-owned' : ''}">
            <div>
              <div class="wealth-card__top">
                ${sprite ? `<img class="wealth-card__sprite" src="${esc(sprite)}" alt="${esc(wp.name)}" loading="lazy">` : ''}
                <div>
                  <div class="wealth-card__title">${esc(wp.name)}</div>
                  <div class="wealth-card__meta">資本路線 ${formatMoneyShort(wp.costMoney)} · 世俗分 +${num(wp.worldlyScore)}</div>
                  ${altMeta}
                </div>
              </div>
              <p class="wealth-card__desc">${esc(wp.desc)}</p>
            </div>
            ${
              done
                ? '<div style="color:#1f7a43;font-weight:700;font-size:12px;">✓ 已改寫世界線</div>'
                : `<button class="px-btn px-btn--small px-btn--primary" type="button" data-fund-world="${esc(wp.id)}" ${canAfford ? '' : 'disabled'}>${skillQualifies ? `專家領銜推動 (${formatMoneyShort(effectiveCost)})` : `投入資金 (${formatMoneyShort(effectiveCost)})`}</button>`
            }
          </div>`;
        })
        .join('');
    }

    content.innerHTML = `
      ${(() => {
        const ti = getWealthTierInfo(run, gameData);
        const cur = ti.current || {};
        const nxt = ti.next;
        const nextHtml = nxt
          ? `距離下一階級【${esc(nxt.badge)} ${esc(nxt.title)} (${formatMoneyShort(nxt.minMoney)})】進度 <strong>${ti.progressPct}%</strong>`
          : '✨ 已登頂最高財富階級！這顆星球上再也沒有你買不起的東西！';
        return `
          <div class="wealth-tier-banner" style="border-color:${esc(cur.color || '#ffd166')};">
            <div class="wealth-tier-banner__head">
              <div class="wealth-tier-banner__title">${esc(cur.badge || '👑')} 當前階級：<strong>T${num(cur.tier) || 1} · ${esc(cur.title || '普通人家')}</strong></div>
              <div class="wealth-tier-banner__net">總淨資產（含藏館）<strong>${formatMoneyShort(ti.netWorth)}</strong></div>
            </div>
            ${cur.perkDesc ? `<div class="wealth-tier-banner__perk">${esc(cur.perkDesc)}</div>` : ''}
            <div class="wealth-tier-bar"><div class="wealth-tier-bar__fill" style="width:${ti.progressPct}%;background:${esc(cur.color || '#ffd166')};"></div></div>
            <div class="wealth-tier-banner__next">${nextHtml}</div>
          </div>
        `;
      })()}
      <div class="summary-strip" style="margin-bottom:10px;">
        <div class="summary-tile"><span class="summary-tile__label">家族可用現金</span><span class="summary-tile__value">${formatMoneyShort(money)}</span></div>
        <div class="summary-tile"><span class="summary-tile__label">已聘團隊</span><span class="summary-tile__value">${(w.staffIds || []).length} / ${(wealthData.staff || []).length}</span></div>
        <div class="summary-tile"><span class="summary-tile__label">奢華收藏</span><span class="summary-tile__value">${(w.luxuryIds || []).length} / ${(wealthData.luxuries || []).length}</span></div>
        <div class="summary-tile"><span class="summary-tile__label">影響世界線</span><span class="summary-tile__value">${(w.worldProjectIds || []).length} / ${(wealthData.worldProjects || []).length}</span></div>
      </div>
      ${ui.wealthTab === 'luxury' ? (() => {
        const allLux = wealthData.luxuries || [];
        const rawCats = Array.isArray(wealthData.luxuryCategories) && wealthData.luxuryCategories.length > 0
          ? wealthData.luxuryCategories
          : ['全部', ...new Set(allLux.map((lx) => lx.category).filter(Boolean))];
        const cats = Array.from(new Set(['全部', ...rawCats]));
        const activeCat = ui.luxuryCategory || '全部';
        const ownedSet = new Set(w.luxuryIds || []);
        const affordableCount = allLux.filter((lx) => !ownedSet.has(lx.id) && (activeCat === '全部' || lx.category === activeCat) && money >= num(lx.costMoney)).length;
        const catBtns = cats.map((cat) => {
          const sub = cat === '全部' ? allLux : allLux.filter((lx) => lx.category === cat);
          const subOwned = sub.filter((lx) => ownedSet.has(lx.id)).length;
          return `<button type="button" class="lux-cat-btn${activeCat === cat ? ' is-active' : ''}" data-lux-cat="${esc(cat)}">${esc(cat)} (${subOwned}/${sub.length})</button>`;
        }).join('');
        return `
          <div class="lux-toolbar">
            <div class="lux-cat-bar">${catBtns}</div>
            <button type="button" class="px-btn px-btn--small px-btn--foil" id="btn-buy-all-lux" ${affordableCount > 0 ? '' : 'disabled'}>
              👑 首富一鍵包場掃貨（可購 ${affordableCount} 件）
            </button>
          </div>
          ${(() => {
            const vSum = typeof actions.getVitalsSummary === 'function' ? actions.getVitalsSummary() : null;
            if (!vSum) return '';
            return `<div class="lux-cap-status-strip">
              <span>✨ 當前動態上限：<strong>❤️ ${vSum.caps.health}</strong> · <strong>⚡ ${vSum.caps.energy}</strong> · <strong>😊 ${vSum.caps.mood}</strong></span>
              <span>🌿 藏品每回合養生回復：❤️+${num(vSum.luxBonuses?.passiveRegen?.health)} / ⚡+${num(vSum.luxBonuses?.passiveRegen?.energy)} / 😊+${num(vSum.luxBonuses?.passiveRegen?.mood)}</span>
            </div>`;
          })()}
        `;
      })() : ''}
      <div class="${ui.wealthTab === 'partners' ? 'partner-seat-grid' : 'wealth-grid'}">${cardsHtml}</div>
    `;

    for (const sel of content.querySelectorAll('[data-partner-seat]')) {
      sel.addEventListener('change', () => {
        const res = actions.assignPartnerSeat(sel.dataset.partnerSeat, sel.value || null);
        if (!res.ok) toast(res.reason || '任命失敗', 'error');
        else {
          playSfx('affection_up');
          toast(res.npc ? `🤝 已任命 ${res.npc.name} 入駐家族辦公室合夥席位！` : '已空出該合夥席位。', 'gold');
        }
        refreshMainView();
        renderWealthModal();
      });
    }

    for (const b of content.querySelectorAll('[data-hire-staff]')) {
      b.addEventListener('click', () => {
        const res = actions.hireStaff(b.dataset.hireStaff);
        if (!res.ok) toast(res.reason, 'error');
        else toast(`成功聘僱「${res.staff.name}」！`, 'success');
        refreshMainView();
        renderWealthModal();
      });
    }
    for (const b of content.querySelectorAll('[data-buy-luxury]')) {
      b.addEventListener('click', () => {
        const res = actions.buyLuxury(b.dataset.buyLuxury);
        if (!res.ok) toast(res.reason, 'error');
        else {
          playSfx('achievement');
          toast(`👑 已豪氣購入「${res.luxury.name}」！`, 'gold');
        }
        refreshMainView();
        renderWealthModal();
      });
    }
    for (const cb of content.querySelectorAll('[data-lux-cat]')) {
      cb.addEventListener('click', () => {
        ui.luxuryCategory = cb.dataset.luxCat || '全部';
        renderWealthModal();
      });
    }
    content.querySelector('#btn-buy-all-lux')?.addEventListener('click', () => {
      const res = actions.buyAllAffordableLuxuries(ui.luxuryCategory || '全部');
      if (!res.ok) toast(res.reason, 'error');
      else {
        playSfx('achievement');
        toast(`👑 首富包場掃貨成功！一口氣買下 ${res.bought.length} 件頂級藏品（斥資 ${formatMoneyShort(res.totalSpent)}）！`, 'gold');
      }
      refreshMainView();
      renderWealthModal();
    });
    for (const b of content.querySelectorAll('[data-invite-celeb]')) {
      b.addEventListener('click', () => {
        const res = actions.inviteCelebrity(b.dataset.inviteCeleb);
        if (!res.ok) toast(res.reason, 'error');
        else toast(`已與「${res.celebrity.name}」進行私人交流！`, 'success');
        refreshMainView();
        renderWealthModal();
      });
    }
    for (const b of content.querySelectorAll('[data-fund-world]')) {
      b.addEventListener('click', () => {
        const res = actions.fundWorldProject(b.dataset.fundWorld);
        if (!res.ok) toast(res.reason, 'error');
        else {
          playSfx('achievement');
          toast(`已推動世界專案「${res.project.name}」！`, 'gold');
        }
        refreshMainView();
        renderWealthModal();
      });
    }
  }

  /* ================================================================== */
  /* #02 / #07 ARK-OS 悖論警告與真相校驗彈窗                               */
  /* ================================================================== */

  function openArkGlitchModal(payload) {
    const modal = document.getElementById('modal-ark-glitch');
    const titleEl = document.getElementById('ark-glitch-title');
    const codeEl = document.getElementById('ark-glitch-code');
    const visEl = document.getElementById('ark-glitch-visual');
    const bodyEl = document.getElementById('ark-glitch-body');
    const closeBtn = document.getElementById('btn-ark-glitch-close');
    if (!modal || !payload) return;

    setBgmMood('crisis');
    playSfx('ark_glitch');
    if (titleEl) titleEl.textContent = payload.title || '【ARK-OS 系統警告】';
    if (codeEl) codeEl.textContent = payload.code || 'ERR_0x00 // ARK-OS';
    if (visEl) {
      const cgName = payload.cg || 'evt_world_mother_ai_glitch.png';
      const cgUrl =
        findManifestFile(gameData.assetsManifest?.events_cg, cgName) ||
        findManifestFile(gameData.assetsManifest?.scenes, cgName) ||
        findManifestFile(gameData.assetsManifest?.endings_cg, cgName);
      if (cgUrl) {
        visEl.hidden = false;
        visEl.innerHTML = `<img class="event-visual__cg" src="${esc(cgUrl)}" alt="ARK-OS 系統雜訊">`;
      } else {
        visEl.hidden = true;
      }
    }
    if (bodyEl) {
      const lines = Array.isArray(payload.lines) ? payload.lines : [String(payload.text || '')];
      bodyEl.innerHTML = lines.map((ln) => `<div>&gt; ${esc(ln)}</div>`).join('');
    }
    if (closeBtn) {
      closeBtn.onclick = () => closeModal('ark-glitch', true);
    }
    modal.hidden = false;
  }

  function openArkTruthModal(truth) {
    if (!truth) return;
    const rawLines = Array.isArray(truth.lines) ? truth.lines : Array.isArray(truth.dialogue) ? truth.dialogue : [];
    const lines = rawLines.map((d) => (typeof d === 'string' ? d : `[${d.speaker || 'ARK-OS'}] ${d.text || ''}`));
    openArkGlitchModal({
      title: truth.title || '74 歲真相分支：核對 ARK-OS 原始校驗碼',
      code: 'CHECKSUM_OK // ZERO_WORLDLINE_OPEN',
      cg: truth.cg || 'evt_life_rebirth_memory_room.png',
      lines,
    });
  }

  /* ================================================================== */
  /* #08 觀測者記憶室星圖、Canvas PNG 分享圖卡與零號世界線真結局            */
  /* ================================================================== */

  function openZeroWorldlineModal() {
    const summary = actions.getObserverMemorySummary();
    const te = summary.zeroWorldline.data;
    const modal = document.getElementById('modal-zero-worldline');
    const visEl = document.getElementById('zero-visual');
    const bodyEl = document.getElementById('zero-body');
    const cancelBtn = document.getElementById('btn-zero-cancel');
    if (!modal || !te) return;

    setBgmMood('crisis');
    playSfx('ark_glitch');
    const cgUrl = findManifestFile(gameData.assetsManifest?.events_cg, te.cg || 'evt_life_golden_ending_starlight.png');
    if (visEl && cgUrl) {
      visEl.innerHTML = `<img class="ending-visual__img" src="${esc(cgUrl)}" alt="零號世界線"><video class="ending-visual__video" autoplay muted loop playsinline preload="metadata" poster="${esc(cgUrl)}"><source src="./assets/game/video/zero_worldline_loop.mp4" type="video/mp4"></video>`;
    }
    if (bodyEl) {
      const branchesHtml = (te.branches || [])
        .map(
          (b) => `
          <div class="zero-branch-card">
            <div>
              <h3 style="color:var(--gold);margin-bottom:6px;">${esc(b.title)}</h3>
              <p style="font-size:13px;line-height:1.65;">${esc(b.desc)}</p>
            </div>
            <button class="px-btn px-btn--primary" type="button" data-zero-branch="${esc(b.id)}">以此選擇迎向終極真結局</button>
          </div>`
        )
        .join('');
      bodyEl.innerHTML = `
        <div class="ark-glitch-body" style="border:2px solid var(--gold-deep);margin-bottom:10px;">
          <div style="color:var(--gold);font-weight:700;">${esc(te.subtitle || '')}</div>
          <div>${esc(te.introText || '')}</div>
        </div>
        <div class="zero-branch-grid">${branchesHtml}</div>
      `;
      for (const bBtn of bodyEl.querySelectorAll('[data-zero-branch]')) {
        bBtn.addEventListener('click', () => {
          const res = actions.triggerZeroWorldlineEnding(bBtn.dataset.zeroBranch);
          if (!res.ok) {
            toast(res.reason || '無法進入終局', 'error');
            return;
          }
          playSfx('achievement');
          closeModal('zero-worldline', true);
          closeModal('observer', true);
          showEndingModal(res.ending);
        });
      }
    }
    if (cancelBtn) {
      cancelBtn.onclick = () => closeModal('zero-worldline', true);
    }
    modal.hidden = false;
  }

  function exportObserverShareCardPng() {
    const summary = actions.getObserverMemorySummary();
    const { run } = state();
    const canvas = document.createElement('canvas');
    canvas.width = 1200;
    canvas.height = 675;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const grad = ctx.createLinearGradient(0, 0, 1200, 675);
    grad.addColorStop(0, '#120d21');
    grad.addColorStop(0.55, '#1f1636');
    grad.addColorStop(1, '#0d1924');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 1200, 675);

    for (let i = 0; i < 90; i++) {
      const sx = ((i * 197 + 43) % 1160) + 20;
      const sy = ((i * 131 + 29) % 635) + 20;
      ctx.fillStyle = i % 5 === 0 ? 'rgba(255,209,102,0.85)' : 'rgba(94,242,214,0.45)';
      ctx.fillRect(sx, sy, i % 4 === 0 ? 3 : 2, i % 4 === 0 ? 3 : 2);
    }

    ctx.strokeStyle = '#ffd166';
    ctx.lineWidth = 6;
    ctx.strokeRect(26, 26, 1148, 623);
    ctx.strokeStyle = '#5ef2d6';
    ctx.lineWidth = 2;
    ctx.strokeRect(38, 38, 1124, 599);

    ctx.fillStyle = '#ffd166';
    ctx.font = 'bold 38px "Microsoft JhengHei", "PingFang TC", sans-serif';
    ctx.fillText('《人生 Rebirth Life》觀測者記憶室 · 周目星圖', 68, 106);

    ctx.fillStyle = '#5ef2d6';
    ctx.font = '20px monospace';
    ctx.fillText(`ARK-OS OBSERVER RECORD // RUN #${summary.runCount} // AGE ${run.age}`, 68, 144);

    const cards = [
      ['九大死劫生還', `${summary.crises.survivedCount} / ${summary.crises.total}`],
      ['時代浪潮見證', `${summary.histories.knownCount} / ${summary.histories.total}`],
      ['54 角色羈絆', `${summary.npcs.bondedCount} 摯友 / ${summary.npcs.metCount} 相遇`],
      ['成就徽章收藏', `${summary.achievements.unlockedCount} / ${summary.achievements.total}`],
      ['ARK-OS 日誌', `${summary.arkLogs.collectedCount} / ${summary.arkLogs.total}`],
      ['既視感＆未竟之約', `${summary.npcs.dejaVuCount} 暗號 · ${summary.unsentLetters.length} 遺信`],
    ];
    cards.forEach(([lbl, val], idx) => {
      const col = idx % 3;
      const row = Math.floor(idx / 3);
      const x = 68 + col * 360;
      const y = 188 + row * 140;
      ctx.fillStyle = 'rgba(38, 28, 62, 0.92)';
      ctx.fillRect(x, y, 338, 118);
      ctx.strokeStyle = '#c9971c';
      ctx.lineWidth = 3;
      ctx.strokeRect(x, y, 338, 118);
      ctx.fillStyle = '#cbbdda';
      ctx.font = '18px "Microsoft JhengHei", sans-serif';
      ctx.fillText(lbl, x + 20, y + 40);
      ctx.fillStyle = '#ffd166';
      ctx.font = 'bold 30px "Microsoft JhengHei", sans-serif';
      ctx.fillText(val, x + 20, y + 88);
    });

    ctx.fillStyle = '#f6e8d0';
    ctx.font = '20px "Microsoft JhengHei", sans-serif';
    ctx.fillText(
      `本局世俗分：${num(run.worldlyScore).toLocaleString('en-US')}   ｜   前世刮痕：${summary.scarCount} 處   ｜   先知金箔券：${summary.oracleFoilTickets} 張`,
      68,
      516
    );
    ctx.fillStyle = summary.zeroWorldline.canEnter ? '#5ef2d6' : '#d6c8e8';
    ctx.font = 'bold 22px "Microsoft JhengHei", sans-serif';
    ctx.fillText(
      summary.zeroWorldline.canEnter
        ? '★ 已獲得《星光之外：零號世界線》終極真結局進入權限'
        : '持續跨越死劫與收集 ARK-OS 異常日誌，即可開啟零號世界線星門',
      68,
      564
    );
    ctx.fillStyle = 'rgba(255,233,168,0.65)';
    ctx.font = '15px monospace';
    ctx.fillText('PURE FRONTEND REBIRTH SIMULATION · GENERATED LOCALLY VIA HTML5 CANVAS', 68, 610);

    const link = document.createElement('a');
    link.download = `rebirth_observer_run${summary.runCount}.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
    playSfx('achievement');
    toast('📸 已匯出觀測者分享圖卡 PNG！', 'gold');
  }

  function renderObserverModal() {
    const summary = actions.getObserverMemorySummary();
    const content = document.getElementById('observer-content');
    const zeroBtn = document.getElementById('btn-enter-zero-worldline');
    if (!content) return;

    for (const tb of document.querySelectorAll('[data-obs-tab]')) {
      tb.classList.toggle('is-active', tb.dataset.obsTab === ui.observerTab);
    }
    if (zeroBtn) {
      zeroBtn.hidden = !summary.zeroWorldline.canEnter;
    }

    const sanctumBg = findManifestFile(gameData.assetsManifest?.scenes, 'bg_scene_rebirth_sanctum.png');
    const heroHtml = `
      <div class="observer-hero" style="${sanctumBg ? `background-image:url('${esc(sanctumBg)}')` : ''}">
        <div class="observer-hero__scrim">
          <div class="observer-kpi-grid">
            <div class="observer-kpi"><div class="observer-kpi__val">第 ${summary.runCount} 周目</div><div class="observer-kpi__lbl">累積重啟次數</div></div>
            <div class="observer-kpi"><div class="observer-kpi__val">${summary.crises.survivedCount} / ${summary.crises.total}</div><div class="observer-kpi__lbl">九大死劫生還</div></div>
            <div class="observer-kpi"><div class="observer-kpi__val">${summary.histories.knownCount} / ${summary.histories.total}</div><div class="observer-kpi__lbl">時代浪潮見證</div></div>
            <div class="observer-kpi"><div class="observer-kpi__val">${summary.npcs.bondedCount} / ${summary.npcs.total}</div><div class="observer-kpi__lbl">角色深度羈絆 (≥40%)</div></div>
            <div class="observer-kpi"><div class="observer-kpi__val">${summary.achievements.unlockedCount} / ${summary.achievements.total}</div><div class="observer-kpi__lbl">成就徽章解鎖</div></div>
            <div class="observer-kpi"><div class="observer-kpi__val">${summary.arkLogs.collectedCount} / ${summary.arkLogs.total}</div><div class="observer-kpi__lbl">ARK-OS 異常日誌</div></div>
          </div>
        </div>
      </div>
    `;

    if (ui.observerTab === 'starchart') {
      const crisisNodes = summary.crises.items
        .map(
          (c) => `<div class="crisis-node${c.survived ? ' is-survived' : ''}">
            <div style="font-weight:700;">${c.survived ? '✓' : '○'} ${c.age} 歲 · ${esc(c.title)}</div>
            <div style="font-size:11px;opacity:0.85;">${c.survived ? '已突破死劫' : '尚未生還紀錄'}</div>
          </div>`
        )
        .join('');
      const trackRows = summary.histories.byTrack
        .map(
          (t) => `<div class="crisis-node${t.surferUnlocked ? ' is-survived' : ''}">
            <div style="font-weight:700;">${esc(t.label)}</div>
            <div style="font-size:11px;">已見證 ${t.known}/${t.total} · 本局連勝 ${t.streak}/3 ${t.surferUnlocked ? '★ 造浪者 ×1.5' : ''}</div>
          </div>`
        )
        .join('');
      const req = summary.zeroWorldline.requirements;
      const npcCrises = summary.npcCrises || { total: 4, rescuedCount: 0, knownCount: 0, items: [] };
      const npcCrisisNodes = (npcCrises.items || [])
        .map(
          (nc) => `<div class="crisis-node${nc.rescued ? ' is-survived' : ''}">
            <div style="font-weight:700;">${nc.rescued ? '✨' : nc.known ? '⚠️' : '○'} ${nc.triggerAge} 歲 · ${esc(nc.npcName)}（${esc(nc.roleLabel || '')}）</div>
            <div style="font-size:11px;opacity:0.88;">${
              nc.rescued
                ? '已跨周目逆命救回（解鎖免門檻借詞條）'
                : nc.deceasedThisRun
                  ? '本局已遇劫永久退場（下周目提前 2 年預警）'
                  : nc.known
                    ? '已銘記宿命預警 · 待逆轉'
                    : '尚未觸及此角色死劫'
            }</div>
          </div>`
        )
        .join('');
      content.innerHTML = `
        ${heroHtml}
        <div class="panel-subtitle">九大死亡危機突破星圖 (${summary.crises.survivedCount}/${summary.crises.total})</div>
        <div class="crisis-node-grid">${crisisNodes}</div>
        <div class="panel-subtitle">核心 NPC 命運死劫救援錄 (${npcCrises.rescuedCount}/${npcCrises.total})</div>
        <div class="crisis-node-grid">${npcCrisisNodes}</div>
        <div class="panel-subtitle">四軌時代浪潮見證 (${summary.histories.knownCount}/${summary.histories.total})</div>
        <div class="crisis-node-grid">${trackRows}</div>
        <div class="drift-meter">
          《星光之外：零號世界線》解鎖進度：輪迴周目 ${summary.runCount}/${req.minRunCount || 2} · 生還死劫 ${summary.crises.survivedCount}/${req.minSurvivedCrises} · 改寫世界線專案 ${summary.worldlineRewrites}/${req.minWorldlineRewrites} · ARK-OS 日誌 ${summary.arkLogs.collectedCount}/${req.minArkLogs}
          ${summary.zeroWorldline.canEnter ? ' → ★ 條件已達成！點擊右下角按鈕即可踏入零號世界線。' : ''}
        </div>
        <div class="observer-clue-box">
          <div class="observer-clue-box__title">🔭 真結局與零號世界線探索線索</div>
          <ul class="observer-clue-box__list">
            <li><strong>《方舟領航員》真結局：</strong>完成核心金色夥伴們的心結任務，同時保持初心不被世俗貪念吞噬（世俗分低於 80,000，無需追求巨額財富）。</li>
            <li><strong>《星光之外：零號世界線》4 大條件指引：</strong>① 開啟第 2 周目以上 ② 生還並突破九大死亡危機 ③ 成年後於家族辦公室資助完成世界專案 ④ 透過時代浪潮動用超時代遺物、達成單軌 3 連勝（時代造浪者）或於高周目突破刮刮卡干擾，收集 <strong>ARK-OS 異常日誌</strong>。</li>
          </ul>
        </div>
      `;
    } else if (ui.observerTab === 'badges') {
      const badgeCards = summary.achievements.items
        .map((a) => {
          const imgPath = a.icon
            ? a.icon.startsWith('./') || a.icon.startsWith('/')
              ? a.icon
              : `./${a.icon}`
            : `./assets/game/badges/${a.badge || 'badge_first_rebirth.png'}`;
          return `
            <div class="badge-card${a.unlocked ? '' : ' is-locked'}">
              <img class="badge-card__img" src="${esc(imgPath)}" alt="${esc(a.name)}" loading="lazy">
              <div class="badge-card__name">${a.unlocked ? '★ ' : '🔒 '}${esc(a.name)}</div>
              <div class="badge-card__desc">${esc(a.desc)}</div>
            </div>
          `;
        })
        .join('');
      content.innerHTML = `${heroHtml}<div class="panel-subtitle">12 枚跨周目成就徽章</div><div class="badge-grid">${badgeCards}</div>`;
    } else if (ui.observerTab === 'letters') {
      const letters = summary.unsentLetters;
      const listHtml = letters.length
        ? letters
            .map(
              (l) => `
            <div class="unsent-letter-card${l.fulfilled ? ' is-fulfilled' : ''}" style="margin-bottom:10px;">
              <div class="unsent-letter-card__head">
                <span>✉️ ${esc(l.npcName)} · 第 ${l.createdAtRun} 周目 ${l.deathAge} 歲中斷（${esc(l.crisisTitle)}）</span>
                <span class="wax-seal">${l.fulfilled ? `✓ 已於第 ${l.fulfilledAtRun} 周目命運補完` : `待下周目活過 ${l.deathAge} 歲`}</span>
              </div>
              <div class="unsent-letter-card__body">「${esc(l.letterText)}」</div>
            </div>`
            )
            .join('')
        : '<div class="empty-note">記憶聖殿目前沒有未寄出的遺信。若於死亡危機或意外中斷人生，最高好感角色將留下專屬遺信。</div>';
      content.innerHTML = `${heroHtml}<div class="panel-subtitle">未竟之約 · 記憶聖殿封存遺信 (${letters.length})</div>${listHtml}`;
    } else if (ui.observerTab === 'family') {
      const fa = summary.familyArchive || { marriedNpcIds: [], highestWeddingTier: null, childrenRaisedCount: 0, prodigyChildrenCount: 0, threeGenerationsEver: false };
      const tierNames = { registry: '公證登記', hotel: '星級酒店宴會', luxury_estate: '豪宅莊園婚禮', private_island: '私人海島世紀婚禮' };
      const marriedCards = (fa.marriedNpcIds || []).map((nid) => {
        const npc = (gameData.npcs || []).find((n) => n.id === nid);
        const portrait = npc ? resolveNpcPortrait(npc, 30, 'happy', gameData.assetsManifest) : null;
        return `<div class="crisis-node is-survived" style="display:flex;align-items:center;gap:8px;">
          ${portrait ? `<img src="${esc(portrait)}" alt="${esc(npc?.name || nid)}" style="width:42px;height:42px;object-fit:cover;object-position:top;border:2px solid var(--gold);">` : ''}
          <div>
            <div style="font-weight:700;">💍 ${esc(npc ? npc.name : nid)}</div>
            <div style="font-size:11px;opacity:0.85;">已締結婚姻記憶</div>
          </div>
        </div>`;
      }).join('');
      content.innerHTML = `
        ${heroHtml}
        <div class="panel-subtitle">跨周目家族與子孫圖鑑（Batch C）</div>
        <div class="observer-kpi-grid" style="margin-bottom:12px;">
          <div class="observer-kpi"><div class="observer-kpi__val">${(fa.marriedNpcIds || []).length} 位</div><div class="observer-kpi__lbl">歷代曾結婚伴侶</div></div>
          <div class="observer-kpi"><div class="observer-kpi__val">${esc(tierNames[fa.highestWeddingTier] || '尚未舉辦')}</div><div class="observer-kpi__lbl">最高婚禮規格</div></div>
          <div class="observer-kpi"><div class="observer-kpi__val">${fa.childrenRaisedCount || 0} 位</div><div class="observer-kpi__lbl">累積養育成年子女</div></div>
          <div class="observer-kpi"><div class="observer-kpi__val">${fa.prodigyChildrenCount || 0} 位</div><div class="observer-kpi__lbl">世代神童總數</div></div>
          <div class="observer-kpi"><div class="observer-kpi__val">${fa.threeGenerationsEver ? '★ 已達成' : '未達成'}</div><div class="observer-kpi__lbl">三代同堂傳承</div></div>
        </div>
        <div class="panel-subtitle">歷代配偶名錄</div>
        ${marriedCards ? `<div class="crisis-node-grid">${marriedCards}</div>` : '<div class="empty-note">尚未於任何周目舉辦婚禮。年滿 22 歲且好感達 90% 即可開啟四檔婚禮籌辦！</div>'}
      `;
    } else if (ui.observerTab === 'endings') {
      renderEndingGalleryInObserver({
        container: content,
        heroHtml,
        actions,
        openOriginModal: (endObj) => {
          ui.pendingOriginEnding = endObj || null;
          openModal('origin');
        },
      });
    } else {
      const logsHtml = summary.arkLogs.items
        .map((log) => {
          const cgUrl =
            findManifestFile(gameData.assetsManifest?.events_cg, log.cg) ||
            findManifestFile(gameData.assetsManifest?.scenes, log.cg);
          const logBody = log.excerpt || log.text || '';
          const logHint = log.sourceHint || log.unlockHint || '';
          return `
            <div class="ark-log-card${log.collected ? '' : ' is-locked'}">
              ${cgUrl ? `<img class="ark-log-card__cg" src="${esc(cgUrl)}" alt="${esc(log.title)}" loading="lazy">` : ''}
              <div>
                <div style="color:var(--gold);font-weight:700;">${log.collected ? '✓' : '🔒'} ${esc(log.title)} <span style="opacity:0.75;font-size:11px;">(${esc(log.code)})</span></div>
                <div style="font-size:12px;margin-top:4px;line-height:1.55;">${log.collected ? esc(logBody) : `解鎖線索：${esc(logHint)}`}</div>
              </div>
            </div>
          `;
        })
        .join('');
      content.innerHTML = `${heroHtml}<div class="panel-subtitle">ARK-OS 異常日誌碎片 (${summary.arkLogs.collectedCount}/${summary.arkLogs.total}) · 集滿 6 段於 74 歲解鎖真相分支</div>${logsHtml}`;
    }
  }

  /* ================================================================== */
  /* Batch 0：存檔與讀檔中心（多槽位 ＋ 整機 JSON 備份）                   */
  /* ================================================================== */
  function renderWeddingModal() {
    const body = document.getElementById('wedding-modal-body');
    if (!body || typeof actions.getFamilySummary !== 'function') return;
    const { run } = state();
    const npcId = ui.weddingTargetNpcId || run.marriage?.spouseId;
    const npc = (gameData.npcs || []).find((n) => n.id === npcId);
    if (!npc) {
      body.innerHTML = '<div class="empty-note">請先從聯絡簿選擇年滿 22 歲且好感 ≥ 90% 的戀人籌辦婚禮。</div>';
      return;
    }
    const portrait = resolveNpcPortrait(npc, run.age, 'happy', gameData.assetsManifest);
    const attInfo = actions.getNpcAttachmentInfo(npc.id);
    const otherLovers = actions.getOtherLovers(npc.id);
    const needsShowdown = otherLovers.length > 0 && !run.marriage?.jealousyResolved;
    const famSum = actions.getFamilySummary();
    const tiers = (gameData.familyAndMarriage?.weddingTiers || []);
    const moneyFmt = (amt) => actions.formatMoneyShort(amt);

    const showdownHtml = needsShowdown
      ? `<div class="showdown-banner">
          <div class="showdown-banner__title">⚡ 婚前《攤牌之夜》：你同時仍有 ${otherLovers.length} 位其他戀人（${otherLovers.map((oid) => esc((gameData.npcs || []).find((n) => n.id === oid)?.name || oid)).join('、')}）</div>
          <p style="margin:0 0 8px;font-size:13px;">舉辦婚禮前必須決定如何面對這段多角關係：</p>
          <div class="romance-action-row">
            <button class="px-btn px-btn--small px-btn--primary" type="button" data-showdown-choice="honest">🕊️ 真誠告別（保留友誼好感，安全完婚）</button>
            <button class="px-btn px-btn--small px-btn--danger" type="button" data-showdown-choice="conceal">🎭 強行隱瞞（社交檢定，失敗引發修羅場！）</button>
          </div>
        </div>`
      : '';

    const tierCards = tiers
      .map((t) => {
        const pricing = actions.getWeddingTierPricing(t.id);
        const canAfford = num(run.money) >= num(pricing.finalCost);
        const eff = t.effects || {};
        return `
          <article class="wedding-tier-card${pricing.discounted ? ' is-discounted' : ''}" data-wedding-tier="${esc(t.id)}">
            <div>
              <div class="wedding-tier-card__title">${esc(t.name)}</div>
              <div style="margin:4px 0;">
                ${pricing.discounted ? `<span class="wedding-tier-card__strike">${esc(moneyFmt(pricing.baseCost))}</span>` : ''}
                <span class="wedding-tier-card__price">${esc(moneyFmt(pricing.finalCost))}</span>
                ${pricing.discounted ? `<span class="wedding-discount-badge">${esc(pricing.discountLabel)}</span>` : ''}
              </div>
              <div style="font-size:12px;color:var(--ink-soft);margin-bottom:6px;">${esc(t.desc)}</div>
              <div style="font-size:12px;">世俗分 +${num(eff.worldly)} · 心態 +${num(eff.mood)} · 全場好友好感 +${num(eff.allMetNpcAffection)}</div>
            </div>
            <button class="px-btn px-btn--small ${canAfford && !needsShowdown ? 'px-btn--primary' : ''}" type="button" data-confirm-wedding="${esc(t.id)}" ${canAfford && !needsShowdown ? '' : 'disabled'}>
              ${needsShowdown ? '需先完成攤牌之夜' : canAfford ? `舉辦「${esc(t.name)}」` : `資金不足（現有 ${esc(moneyFmt(run.money))}）`}
            </button>
          </article>
        `;
      })
      .join('');

    body.innerHTML = `
      <div class="wedding-hero">
        ${portrait ? `<img class="wedding-hero__portrait" src="${esc(portrait)}" alt="${esc(npc.name)}">` : ''}
        <div>
          <div style="font-size:17px;font-weight:800;">💒 與 ${esc(npc.name)} 步入禮堂</div>
          <div style="font-size:12px;margin-top:4px;">
            依戀類型：<span class="attachment-badge attachment-badge--${esc(attInfo.styleId)}">${esc(attInfo.label)}</span>
            · 婚後時間背包方塊將升級為四邊萬用接口（omni），且成為你的枕邊人專屬光環！
          </div>
          <div style="font-size:12px;margin-top:4px;color:${famSum.parentsBlessingEligible ? '#166534' : '#7c5329'};">
            ${famSum.parentsBlessingEligible
              ? '👨‍👩‍👧 雙親線已修復：父母將親臨主婚，額外贈與 $200,000 婚禮紅包、全場心態 +10、世俗分 +15！'
              : '👨‍👩‍👧 提示：若於「雙親羈絆」完成家庭修復，婚禮將獲得父母主婚紅包與祝福加成。'}
          </div>
        </div>
      </div>
      ${showdownHtml}
      <div class="wedding-tier-grid">${tierCards}</div>
    `;

    for (const btn of body.querySelectorAll('[data-showdown-choice]')) {
      btn.addEventListener('click', () => {
        const res = actions.resolveShowdownBeforeWedding(npc.id, btn.dataset.showdownChoice);
        if (!res.ok) toast(res.reason || '操作失敗', 'error');
        else {
          const msg = res.passed === false
            ? `⚡ 隱瞞失敗引發修羅場！相關好感 -${num(res.affDrop, 24)}。`
            : '🕊️ 已完成婚前攤牌之夜，現在可以安心籌辦婚禮！';
          toast(msg, res.passed === false ? 'warn' : 'gold');
        }
        refreshMainView();
        renderWeddingModal();
      });
    }
    for (const btn of body.querySelectorAll('[data-confirm-wedding]')) {
      btn.addEventListener('click', () => {
        const res = actions.holdWedding(npc.id, btn.dataset.confirmWedding);
        if (!res.ok) {
          toast(res.reason || '舉辦婚禮失敗', 'error');
          renderWeddingModal();
          return;
        }
        playSfx('achievement');
        closeModal('wedding');
        closeModal('phone');
        refreshMainView();
        toast(`🎉 恭喜完婚！與 ${npc.name} 舉行了「${res.pricing?.tier?.name || '婚禮'}」！`, 'gold');
        if (res.event) processEventQueue([res.event], { isPostAdvance: true });
      });
    }
  }

  function renderFamilyModal() {
    const body = document.getElementById('family-modal-body');
    if (!body || typeof actions.getFamilySummary !== 'function') return;
    const { run } = state();
    const sum = actions.getFamilySummary();
    const moneyFmt = (amt) => actions.formatMoneyShort(amt);

    for (const tb of document.querySelectorAll('[data-family-tab]')) {
      tb.classList.toggle('is-active', tb.dataset.familyTab === ui.familyTab);
    }

    if (ui.familyTab === 'marriage') {
      const m = sum.marriage;
      const sp = m.spouseId ? (gameData.npcs || []).find((n) => n.id === m.spouseId) || null : null;
      const spPortrait = sp ? resolveNpcPortrait(sp, run.age, 'happy', gameData.assetsManifest) : null;
      const spAtt = sp ? actions.getNpcAttachmentInfo(sp.id) : null;
      const spDyn = sp ? getLiveNpcBlockDef(sp) : null;
      const spCells = spDyn && spDyn.shape ? spDyn.shape.flat().filter((v) => v === 1).length : 0;
      const buff = m.spouseBuff || null;
      const tierMap = { registry: '公證登記', hotel: '星級酒店宴會', luxury_estate: '豪宅莊園婚禮', private_island: '私人海島世紀婚禮' };

      const marriageSection = sp && m.stage === 'married'
        ? `
          <section class="family-section">
            <div class="panel-subtitle">💍 現任配偶與枕邊人光環</div>
            <div class="family-spouse-card">
              ${spPortrait ? `<img class="family-spouse-card__portrait" src="${esc(spPortrait)}" alt="${esc(sp.name)}">` : ''}
              <div style="flex:1;min-width:220px;">
                <div style="font-size:16px;font-weight:800;">
                  ${esc(sp.name)}
                  <span class="romance-stage-pill romance-stage-pill--married">結婚第 ${m.yearsMarried || 0} 年</span>
                  ${spAtt ? `<span class="attachment-badge attachment-badge--${esc(spAtt.styleId)}">${esc(spAtt.label)} · ${spCells}格</span>` : ''}
                </div>
                <div style="font-size:12px;color:var(--ink-soft);margin-top:4px;">
                  婚禮規格：${esc(tierMap[m.weddingTier] || m.weddingTier || '公證登記')}
                  · 結婚年齡：${m.marriedAge} 歲
                  ${sum.parentsBlessingEligible ? ' · 👨‍👩‍👧 父母主婚祝福' : ''}
                </div>
                ${buff ? `<div class="family-buff-box"><strong>✨ 枕邊人光環 · ${esc(buff.label || buff.title || '伴侶同行')}</strong>：${esc(buff.desc)}</div>` : ''}
                <div class="romance-action-row" style="margin-top:8px;">
                  ${ui.confirmDivorce
                    ? `<button class="px-btn px-btn--tiny px-btn--danger" type="button" data-family-divorce="confirm">⚠ 確認協議離婚（支付 20% 贍養費，子女保留）</button>
                       <button class="px-btn px-btn--tiny" type="button" data-family-divorce="cancel">取消</button>`
                    : `<button class="px-btn px-btn--tiny" type="button" data-family-divorce="ask">💔 協議離婚</button>`}
                </div>
              </div>
            </div>
          </section>
        `
        : `
          <section class="family-section">
            <div class="panel-subtitle">💍 婚姻狀態：${m.stage === 'engaged' ? '訂婚中' : m.stage === 'dating' ? '熱戀中' : m.stage === 'divorced' ? '已離異（可再婚）' : '單身'}</div>
            <p style="margin:6px 0 0;font-size:13px;">
              ${m.stage === 'engaged' && sp
                ? `已與 <strong>${esc(sp.name)}</strong> 訂婚！好感度達 90% 後即可直接籌辦四檔婚禮。`
                : '前往「電話簿（NPC 聯絡簿）」與心儀對象培養好感至 70% 告白、年滿 22 歲且 90% 即可籌辦婚禮！'}
            </p>
            ${m.stage === 'engaged' && sp && num(run.npcState?.[sp.id]?.affection) >= 90
              ? `<button class="px-btn px-btn--small px-btn--primary" type="button" data-open-wedding-direct="${esc(sp.id)}" style="margin-top:8px;">💒 立即籌辦與 ${esc(sp.name)} 的婚禮</button>`
              : ''}
          </section>
        `;

      const estates = sum.assignableEstates || actions.getAssignableEstatesForPartners();
      const secCfg = gameData.familyAndMarriage?.secretPartnerConfig || {};
      const baseUpkeep = num(secCfg.baseUpkeepPerTurn, 180000);
      const estMult = num(secCfg.estateUpkeepMultiplier, 0.35);
      const assignedMap = new Map((sum.secretPartners || []).filter((p) => p.assignedEstateId).map((p) => [p.assignedEstateId, p.npcId]));
      const partnerCards = (sum.secretPartners || []).map((p) => {
        const pNpc = (gameData.npcs || []).find((n) => n.id === p.npcId);
        const pDyn = pNpc ? getLiveNpcBlockDef(pNpc) : null;
        const pCells = pDyn && pDyn.shape ? pDyn.shape.flat().filter((v) => v === 1).length : (p.cells || 6);
        const upkeep = p.assignedEstateId ? Math.round(baseUpkeep * estMult) : baseUpkeep;
        const optionsHtml = [
          '<option value="">（未分配私邸 · 佔用 6 格）</option>',
          ...estates.map((est) => {
            const owner = assignedMap.get(est.id);
            const takenByOther = owner && owner !== p.npcId;
            return `<option value="${esc(est.id)}" ${p.assignedEstateId === est.id ? 'selected' : ''} ${takenByOther ? 'disabled' : ''}>${esc(est.name)}${takenByOther ? '（已配他人）' : ''}</option>`;
          }),
        ].join('');
        return `
          <article class="secret-partner-card">
            <div class="child-card__head">
              <strong>🥂 ${esc(pNpc ? pNpc.name : p.npcId)}</strong>
              <span class="romance-stage-pill romance-stage-pill--secret">${p.assignedEstateId ? `🏡 私邸減格（${pCells}格）` : `未分私邸（${pCells}格）`}</span>
            </div>
            <div style="font-size:12px;color:var(--ink-soft);">每回合供養：${esc(moneyFmt(upkeep))} · 忠誠度 ${num(p.loyalty, 75)}% · 分配名下豪宅／遊艇／海島即可釋放背包格數！</div>
            <div class="family-form-row">
              <select class="family-select" data-alloc-estate-npc="${esc(p.npcId)}">${optionsHtml}</select>
              <button class="px-btn px-btn--tiny" type="button" data-remove-secret="${esc(p.npcId)}">體面告別</button>
            </div>
          </article>
        `;
      }).join('');

      const secretSection = `
        <section class="family-section">
          <div class="panel-subtitle">🥂 首富多紅顏與私邸分配（門檻：淨資產 ≥ 10 億）</div>
          ${sum.secretPartnersUnlocked
            ? `
              <div style="font-size:12px;">已解鎖首富紅顏系統！可於聯絡簿邀請其他好感 ≥ 75% 對象（目前 ${(sum.secretPartners || []).length}/${num(secCfg.maxPartners, 3)} 位），並為她們分配名下豪宅／海島把 6 格大塊縮回基礎格。</div>
              <div class="exposure-meter">
                🕵️ 目前每回合曝光風險：<strong>${Math.round(sum.exposureRisk * 100)}%</strong>
                ${(run.wealth?.staffIds || []).includes('staff_pr') ? ' · ✅ 危機公關團隊運作中（風險與修羅場懲罰減半）' : ' · ⚠ 尚未聘請危機公關（staff_pr）'}
              </div>
              ${partnerCards ? `<div class="family-grid">${partnerCards}</div>` : '<div class="empty-note" style="margin-top:8px;">尚未安排紅顏。已婚且淨資產達 10 億時，可至聯絡簿點擊「🥂 安排紅顏私邸」。</div>'}
            `
            : `<div class="empty-note">目前淨資產 ${esc(moneyFmt(run.money))}，達 $10 億或成立家族辦公室後解鎖首富多紅顏與私邸減格玩法。</div>`}
        </section>
      `;

      body.innerHTML = `${marriageSection}${secretSection}`;

      body.querySelector('[data-open-wedding-direct]')?.addEventListener('click', (e) => {
        ui.weddingTargetNpcId = e.currentTarget.dataset.openWeddingDirect;
        closeModal('family');
        openModal('wedding');
      });
      for (const btn of body.querySelectorAll('[data-family-divorce]')) {
        btn.addEventListener('click', () => {
          const act = btn.dataset.familyDivorce;
          if (act === 'ask') {
            ui.confirmDivorce = true;
            renderFamilyModal();
          } else if (act === 'cancel') {
            ui.confirmDivorce = false;
            renderFamilyModal();
          } else {
            const res = actions.divorceSpouse();
            ui.confirmDivorce = false;
            if (!res.ok) toast(res.reason || '無法離婚', 'error');
            else toast(`已辦理協議離婚，支付贍養費 ${moneyFmt(res.alimony)}。`, 'warn');
            refreshMainView();
            renderFamilyModal();
          }
        });
      }
      for (const sel of body.querySelectorAll('[data-alloc-estate-npc]')) {
        sel.addEventListener('change', () => {
          const res = actions.allocateEstateToPartner(sel.dataset.allocEstateNpc, sel.value || null);
          if (!res.ok) toast(res.reason || '分配私邸失敗', 'error');
          else toast(sel.value ? '🏡 私邸分配完成！該紅顏背包方塊已還原基礎格數！' : '已收回私邸，方塊恢復 6 格。', 'gold');
          refreshMainView();
          renderFamilyModal();
        });
      }
      for (const btn of body.querySelectorAll('[data-remove-secret]')) {
        btn.addEventListener('click', () => {
          const res = actions.removeSecretPartner(btn.dataset.removeSecret);
          if (res.ok) toast('已體面結束紅顏關係並釋放私邸。', 'info');
          refreshMainView();
          renderFamilyModal();
        });
      }
    } else {
      const canChild = sum.canPlanChild || actions.canPlanChild();
      const childCfg = gameData.familyAndMarriage?.childConfig || {};
      const maxChildren = num(childCfg.maxChildren, 2);
      const nannyFee = num(childCfg.nannyUpkeepPerTurn, 80000);
      const skillLabels = { study: '學習', work: '職場', invest: '投資', social: '社交', art: '藝術' };
      const msList = childCfg.milestones || [
        { key: 'birth', age: 0, title: '出生迎新' },
        { key: 'enlightenment', age: 4, title: '抓周啟蒙' },
        { key: 'teen', age: 14, title: '青春期岔路' },
        { key: 'career', age: 22, title: '成年立業' },
        { key: 'legacy', age: 30, title: '三代同堂' },
      ];

      const planBox = `
        <section class="family-section">
          <div class="panel-subtitle">👶 規劃迎接新生命（上限 ${maxChildren} 位 · 目前 ${sum.children.length}/${maxChildren}）</div>
          ${canChild.allowed
            ? `
              <div style="font-size:12px;">新生兒將遺傳你與配偶的優勢技能天賦；0–12 歲可放入時間背包親自陪伴（4 格）或聘保姆縮至 2 格！${sum.parentsBlessingEligible ? ' 👨‍👩‍👧 雙親線已修復：滿月紅包與親密度額外加成！' : ''}</div>
              <div class="family-form-row">
                <input id="input-child-name" class="family-input" type="text" maxlength="12" placeholder="自訂孩子姓名（留空隨機）">
                <select id="select-child-gender" class="family-select">
                  <option value="F">👧 女兒</option>
                  <option value="M">👦 兒子</option>
                </select>
                <button id="btn-plan-child" class="px-btn px-btn--small px-btn--primary" type="button">🍼 ${canChild.isAdoptedOnly ? '辦理單身領養' : '迎接新生命'}</button>
              </div>
            `
            : `<div class="empty-note">${esc(canChild.reason || '目前無法規劃子女。')}</div>`}
        </section>
      `;

      const hasStudyChildAura = num(run?.skills?.study) >= 100;
      const childCards = sum.children.map((ch) => {
        const ageNum = Math.floor(num(ch.age));
        const inBackpackPhase = num(ch.age) < 13;
        const msPills = msList.map((ms) => {
          const msId = ms.id || ms.key;
          const msAge = ms.childAge ?? ms.age ?? 0;
          const done = (ch.milestonesDone || []).includes(msId);
          return `<span class="child-ms-pill${done ? ' is-done' : ''}">${done ? '✓' : '○'} ${msAge}歲 ${esc(ms.title)}</span>`;
        }).join('');
        return `
          <article class="child-card${ch.isProdigy ? ' is-prodigy' : ''}" data-child-card="${esc(ch.id)}">
            <div class="child-card__head">
              <strong>${ch.gender === 'M' ? '👦' : '👧'} ${esc(ch.name)}（${ageNum} 歲）</strong>
              <span>
                ${ch.isProdigy ? '<span class="gold-badge">🌟 世代神童</span>' : ''}
                ${inBackpackPhase && hasStudyChildAura ? '<span class="gm-aura-badge">📚 學神耳濡目染・免方塊天賦+5</span>' : ''}
                ${ch.legacyActive ? '<span class="romance-stage-pill romance-stage-pill--married">👑 三代同堂反哺</span>' : ''}
              </span>
            </div>
            <div style="font-size:12px;">
              遺傳天賦：<strong>${esc(skillLabels[ch.talentSkill] || ch.talentSkill)} ${Math.round(num(ch.talentScore))}</strong>
              · 親子羈絆：<strong>${Math.round(num(ch.bond))}/100</strong>
              ${ch.careerTitle ? ` · 職業：<strong>${esc(ch.careerTitle)}</strong>` : ''}
            </div>
            <div class="child-milestones">${msPills}</div>
            ${inBackpackPhase
              ? `<div class="romance-action-row">
                  <button class="px-btn px-btn--tiny ${ch.nannyOutsourced ? 'px-btn--accent' : ''}" type="button" data-toggle-nanny="${esc(ch.id)}">
                    ${ch.nannyOutsourced ? `👩‍🍼 保姆外包中（2格 · ${esc(moneyFmt(nannyFee))}/回）→ 改回親陪` : '🤱 親自陪伴（4格 2×2）→ 聘保姆縮至 2 格'}
                  </button>
                </div>`
              : `<div style="font-size:11px;color:var(--ink-soft);">年滿 13 歲後獨立求學，不佔時間背包格數${ch.familyOfficeSeat ? ' · 🏛️ 已出任家族辦公室聯席董事' : ''}</div>`}
          </article>
        `;
      }).join('');

      body.innerHTML = `
        ${planBox}
        <section class="family-section">
          <div class="panel-subtitle">🌱 子女成長檔案與五階段里程碑</div>
          ${childCards ? `<div class="family-grid">${childCards}</div>` : '<div class="empty-note">尚未生育子女。結婚後即可規劃迎接新生命，見證從 0 歲啟蒙到 30 歲三代同堂反哺！</div>'}
        </section>
      `;

      body.querySelector('#btn-plan-child')?.addEventListener('click', () => {
        const nameVal = body.querySelector('#input-child-name')?.value?.trim() || '';
        const genderVal = body.querySelector('#select-child-gender')?.value || 'F';
        const res = actions.planChild({ name: nameVal, gender: genderVal });
        if (!res.ok) toast(res.reason || '規劃子女失敗', 'error');
        else {
          playSfx('achievement');
          toast(`👶 恭喜迎來新生命「${res.child.name}」！0–12 歲親子方塊已加入時間背包！`, 'gold');
          if (res.event) processEventQueue([res.event], { isPostAdvance: true });
        }
        refreshMainView();
        renderFamilyModal();
      });
      for (const btn of body.querySelectorAll('[data-toggle-nanny]')) {
        btn.addEventListener('click', () => {
          const res = actions.toggleChildNanny(btn.dataset.toggleNanny);
          if (!res.ok) toast(res.reason || '切換保姆失敗', 'error');
          else toast(res.child?.nannyOutsourced ? '👩‍🍼 已啟用保姆外包，親子方塊縮至 2 格！' : '🤱 已切回親自陪伴（4 格 2×2，成長率 100%）。', 'info');
          refreshMainView();
          renderFamilyModal();
        });
      }
    }
  }
  let pendingSlotConfirm = null; // { action: 'load'|'overwrite'|'delete', slotId: string }
  let editingSlotNoteId = null;

  function formatSaveTime(iso) {
    if (!iso) return '—';
    try {
      const d = new Date(iso);
      if (Number.isNaN(d.getTime())) return '—';
      const pad = (n) => String(n).padStart(2, '0');
      return `${d.getFullYear()}/${pad(d.getMonth() + 1)}/${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
    } catch {
      return '—';
    }
  }

  function renderSaveLoadModal() {
    const body = document.getElementById('saveload-modal-body');
    if (!body || typeof actions.getSaveSlotsOverview !== 'function') return;
    const data = actions.getSaveSlotsOverview();
    const cur = data.currentSummary || {};
    const ms = data.metaSummary || {};

    const moneyText = (amt) =>
      typeof actions.formatMoneyShort === 'function' ? actions.formatMoneyShort(amt) : `$${Math.round(num(amt)).toLocaleString()}`;

    const summaryPills = (s) => {
      if (!s) return '';
      return `
        <div class="saveload-pills">
          <span class="px-tag px-tag--gold">第 ${s.runCount || 1} 周目</span>
          <span class="px-tag">${s.age} 歲 · ${esc(s.stageLabel || '')}</span>
          <span class="px-tag">第 ${s.turn} 回合</span>
          <span class="px-tag">資產 ${esc(moneyText(s.money))}</span>
          <span class="px-tag">最強技能：${esc(s.topSkillLabel || '學習')} Lv.${s.topSkillValue ?? 0}</span>
          <span class="px-tag">世俗 ${Math.round(num(s.worldlyScore)).toLocaleString()}</span>
          ${s.loverCount > 0 ? `<span class="px-tag">❤️ 戀人 ${s.loverCount}</span>` : ''}
          ${s.spouseId ? `<span class="px-tag px-tag--gold">💍 已婚</span>` : ''}
          ${s.childrenCount > 0 ? `<span class="px-tag">👶 子女 ${s.childrenCount}</span>` : ''}
          ${s.petCount > 0 ? `<span class="px-tag">🐾 毛孩 ${s.petCount}</span>` : ''}
          ${s.parentsReconciled ? '<span class="px-tag">👨‍👩‍👧 家庭和諧</span>' : ''}
          ${s.alive === false ? '<span class="px-tag px-tag--danger">已結算結局</span>' : ''}
        </div>
      `;
    };

    const ruleBanner = `
      <div class="saveload-banner">
        <div class="saveload-banner__title">🔒 單局進度與跨周目記憶分離保護</div>
        <div class="saveload-banner__desc">
          讀取任何手動槽位<strong>只會還原當時的單局狀態</strong>，絕不回溯或清除你已解鎖的跨周目成就（${ms.achievementsCount || 0} 枚）、結局紀錄（${ms.achievedEndingsCount || 0} 個）、前世刮痕與記憶室進度。若需跨裝置轉移全部紀錄，請使用左下角「匯出整機備份 (.json)」。
        </div>
      </div>
    `;

    const autoCard = `
      <div class="saveload-card saveload-card--auto">
        <div class="saveload-card__head">
          <div>
            <span class="saveload-slot-badge saveload-slot-badge--auto">AUTO</span>
            <strong class="saveload-card__title">目前遊玩中（自動存檔即時同步）</strong>
          </div>
          <span class="saveload-time">每回合與操作皆自動儲存</span>
        </div>
        ${summaryPills(cur)}
      </div>
    `;

    const slotCards = (data.slots || [])
      .map((slot) => {
        const sid = slot.slotId;
        if (slot.empty) {
          return `
            <div class="saveload-card is-empty" data-slot-card="${esc(sid)}">
              <div class="saveload-card__head">
                <div>
                  <span class="saveload-slot-badge">槽位 #${esc(sid)}</span>
                  <span class="saveload-card__empty-label">尚未儲存紀錄</span>
                </div>
              </div>
              <div class="saveload-empty-row">
                <input
                  type="text"
                  class="saveload-note-input"
                  data-slot-note-input="${esc(sid)}"
                  maxlength="40"
                  placeholder="選填備註（例如：35歲首富前備份）"
                >
                <button class="px-btn px-btn--small px-btn--primary" type="button" data-slot-action="save" data-slot-id="${esc(sid)}">
                  💾 存入此槽位
                </button>
              </div>
            </div>
          `;
        }

        const isConfirmLoad = pendingSlotConfirm?.action === 'load' && pendingSlotConfirm?.slotId === sid;
        const isConfirmOverwrite = pendingSlotConfirm?.action === 'overwrite' && pendingSlotConfirm?.slotId === sid;
        const isConfirmDelete = pendingSlotConfirm?.action === 'delete' && pendingSlotConfirm?.slotId === sid;
        const isEditingNote = editingSlotNoteId === sid;

        const titleBlock = isEditingNote
          ? `
            <div class="saveload-rename-row">
              <input type="text" class="saveload-note-input" data-slot-rename-input="${esc(sid)}" maxlength="40" value="${esc(slot.note || '')}">
              <button class="px-btn px-btn--tiny px-btn--primary" type="button" data-slot-action="save-rename" data-slot-id="${esc(sid)}">✓ 確認</button>
              <button class="px-btn px-btn--tiny" type="button" data-slot-action="cancel-rename" data-slot-id="${esc(sid)}">取消</button>
            </div>
          `
          : `<strong class="saveload-card__title">${esc(slot.note || `存檔 #${sid}`)}</strong>`;

        return `
          <div class="saveload-card" data-slot-card="${esc(sid)}">
            <div class="saveload-card__head">
              <div class="saveload-card__title-wrap">
                <span class="saveload-slot-badge">槽位 #${esc(sid)}</span>
                ${titleBlock}
              </div>
              <span class="saveload-time">儲存於 ${esc(formatSaveTime(slot.savedAt))}</span>
            </div>
            ${summaryPills(slot.summary)}
            <div class="saveload-card__actions">
              <button
                class="px-btn px-btn--small ${isConfirmLoad ? 'px-btn--accent' : 'px-btn--primary'}"
                type="button"
                data-slot-action="load"
                data-slot-id="${esc(sid)}"
              >
                ${isConfirmLoad ? '⚠️ 再點一次確認讀取' : '📂 讀取此檔'}
              </button>
              <button
                class="px-btn px-btn--small ${isConfirmOverwrite ? 'px-btn--accent' : ''}"
                type="button"
                data-slot-action="overwrite"
                data-slot-id="${esc(sid)}"
              >
                ${isConfirmOverwrite ? '⚠️ 再點一次確認覆蓋' : '💾 覆蓋存檔'}
              </button>
              <button class="px-btn px-btn--small" type="button" data-slot-action="rename" data-slot-id="${esc(sid)}">
                ✏️ 改備註
              </button>
              <button
                class="px-btn px-btn--small ${isConfirmDelete ? 'px-btn--danger' : ''}"
                type="button"
                data-slot-action="delete"
                data-slot-id="${esc(sid)}"
              >
                ${isConfirmDelete ? '⚠️ 確認刪除？' : '🗑️ 刪除'}
              </button>
            </div>
          </div>
        `;
      })
      .join('');

    body.innerHTML = `${ruleBanner}${autoCard}<div class="panel-subtitle" style="margin-top:12px;">手動存檔槽（共 5 格）</div><div class="saveload-grid">${slotCards}</div>`;

    body.querySelectorAll('[data-slot-action]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const action = btn.dataset.slotAction;
        const sid = btn.dataset.slotId;

        if (action === 'save') {
          const inp = body.querySelector(`[data-slot-note-input="${sid}"]`);
          const note = inp ? inp.value : '';
          const res = actions.saveToSlot(sid, note);
          pendingSlotConfirm = null;
          editingSlotNoteId = null;
          if (res.ok) {
            playSfx('achievement');
            toast(`已儲存進度至槽位 #${sid}（${res.slot.note}）！`, 'success');
            renderSaveLoadModal();
          } else {
            toast(res.reason || '儲存失敗', 'error');
          }
          return;
        }

        if (action === 'overwrite') {
          if (!(pendingSlotConfirm?.action === 'overwrite' && pendingSlotConfirm?.slotId === sid)) {
            pendingSlotConfirm = { action: 'overwrite', slotId: sid };
            editingSlotNoteId = null;
            renderSaveLoadModal();
            return;
          }
          pendingSlotConfirm = null;
          const res = actions.saveToSlot(sid, '');
          if (res.ok) {
            playSfx('achievement');
            toast(`已覆蓋槽位 #${sid} 存檔！`, 'success');
            renderSaveLoadModal();
          } else {
            toast(res.reason || '覆蓋失敗', 'error');
          }
          return;
        }

        if (action === 'load') {
          if (!(pendingSlotConfirm?.action === 'load' && pendingSlotConfirm?.slotId === sid)) {
            pendingSlotConfirm = { action: 'load', slotId: sid };
            editingSlotNoteId = null;
            renderSaveLoadModal();
            return;
          }
          pendingSlotConfirm = null;
          const res = actions.loadFromSlot(sid);
          if (res.ok) {
            playSfx('event');
            closeModal('saveload');
            refreshMainView();
            toast(`已讀取槽位 #${sid}（${res.slot.note}），跨周目記憶已完整保留！`, 'success');
          } else {
            toast(res.reason || '讀取失敗', 'error');
          }
          return;
        }

        if (action === 'rename') {
          pendingSlotConfirm = null;
          editingSlotNoteId = sid;
          renderSaveLoadModal();
          const inp = body.querySelector(`[data-slot-rename-input="${sid}"]`);
          if (inp) {
            inp.focus();
            inp.select();
          }
          return;
        }

        if (action === 'cancel-rename') {
          editingSlotNoteId = null;
          renderSaveLoadModal();
          return;
        }

        if (action === 'save-rename') {
          const inp = body.querySelector(`[data-slot-rename-input="${sid}"]`);
          const res = actions.renameSaveSlot(sid, inp ? inp.value : '');
          editingSlotNoteId = null;
          if (res.ok) {
            toast(`已更新槽位 #${sid} 備註為「${res.note}」`, 'success');
            renderSaveLoadModal();
          } else {
            toast(res.reason || '修改備註失敗', 'error');
          }
          return;
        }

        if (action === 'delete') {
          if (!(pendingSlotConfirm?.action === 'delete' && pendingSlotConfirm?.slotId === sid)) {
            pendingSlotConfirm = { action: 'delete', slotId: sid };
            editingSlotNoteId = null;
            renderSaveLoadModal();
            return;
          }
          pendingSlotConfirm = null;
          const res = actions.deleteSaveSlot(sid);
          if (res.ok) {
            toast(`已刪除槽位 #${sid} 存檔`, 'info');
            renderSaveLoadModal();
          } else {
            toast(res.reason || '刪除失敗', 'error');
          }
        }
      });
    });
  }

  /* ================================================================== */
  /* 事件綁定                                                            */
  /* ================================================================== */

  // #10 音效系統初始化與控制列綁定
  audioManager.init();
  const btnMute = document.getElementById('btn-audio-mute');
  const sliderVol = document.getElementById('audio-volume');
  const syncAudioUI = () => {
    const st = audioManager.getState();
    if (btnMute) btnMute.textContent = st.muted ? '🔇' : st.volume > 0.5 ? '🔊' : '🔉';
    if (sliderVol) sliderVol.value = String(Math.round(st.volume * 100));
  };
  syncAudioUI();
  btnMute?.addEventListener('click', () => {
    audioManager.toggleMute();
    syncAudioUI();
    playSfx('click');
  });
  sliderVol?.addEventListener('input', (e) => {
    audioManager.setVolume(Number(e.target.value) / 100);
    syncAudioUI();
  });
  document.addEventListener('click', (e) => {
    if (e.target && e.target.closest && e.target.closest('.px-btn, .room-object, .event-choice')) {
      playSfx('click');
    }
  });

  // 房間物件點擊（主角走去該傢俬並打開對應面板）
  for (const objBtn of document.querySelectorAll('.room-object[data-object]')) {
    objBtn.addEventListener('click', () => {
      const obj = objBtn.dataset.object;
      if (experienceUI) experienceUI.walkPlayerToObject(obj);
      if (obj === 'desk') openModal('backpack');
      else if (obj === 'bed') startTurnFlow();
      else openModal(obj);
    });
  }

  // 關閉鈕與背景點擊
  for (const closeEl of document.querySelectorAll('[data-close]')) {
    closeEl.addEventListener('click', () => closeModal(closeEl.dataset.close));
  }

  document.addEventListener('keydown', (e) => {
    if (e.key === 'r' || e.key === 'R') {
      if (bpPointerDnd && bpPointerDnd.isDragging()) return;
      const bpModal = document.getElementById('modal-backpack');
      if (bpModal && !bpModal.hidden) {
        e.preventDefault();
        rotateCurrentBrush();
      }
    } else if (e.key === 'Escape') {
      for (const name of ['dialogue', 'backpack', 'phone', 'bookshelf', 'drawer', 'mirror', 'wealth', 'observer', 'confirm', 'lesion']) {
        closeModal(name);
      }
      closeModal('parents');
      closeModal('family');
      closeModal('wedding');
      closeModal('pets');
      closeModal('saveload');
      closeModal('activeskills');
      closeModal('venture');
      closeModal('origin');
    }
  });

  // 頂欄與快捷按鈕
  document.getElementById('btn-open-backpack')?.addEventListener('click', () => openModal('backpack'));
  document.getElementById('btn-open-parents')?.addEventListener('click', () => openModal('parents'));
  document.getElementById('btn-parents-go-backpack')?.addEventListener('click', () => {
    closeModal('parents');
    openModal('backpack');
  });
  document.getElementById('btn-open-family')?.addEventListener('click', () => openModal('family'));
  document.getElementById('btn-family-open-phone')?.addEventListener('click', () => {
    closeModal('family');
    openModal('phone');
  });
  document.getElementById('btn-family-go-backpack')?.addEventListener('click', () => {
    closeModal('family');
    openModal('backpack');
  });
  for (const ft of document.querySelectorAll('[data-family-tab]')) {
    ft.addEventListener('click', () => {
      ui.familyTab = ft.dataset.familyTab;
      renderFamilyModal();
    });
  }
  document.getElementById('btn-open-pets')?.addEventListener('click', () => openModal('pets'));
  document.getElementById('btn-open-venture')?.addEventListener('click', () => openModal('venture'));
  for (const vt of document.querySelectorAll('[data-venture-tab]')) {
    vt.addEventListener('click', () => {
      ui.ventureTab = vt.dataset.ventureTab;
      renderVentureModal({ actions, state, ui, toast, refreshMainView, closeModal, openModal });
    });
  }
  document.getElementById('btn-pets-go-backpack')?.addEventListener('click', () => {
    closeModal('pets');
    openModal('backpack');
  });
  document.getElementById('btn-open-wealth')?.addEventListener('click', () => openModal('wealth'));
  document.getElementById('btn-open-expedition')?.addEventListener('click', () => openModal('expedition'));
  document.getElementById('btn-open-observer')?.addEventListener('click', () => openModal('observer'));
  document.getElementById('btn-open-saveload')?.addEventListener('click', () => {
    pendingSlotConfirm = null;
    editingSlotNoteId = null;
    openModal('saveload');
  });
  document.getElementById('btn-export-backup')?.addEventListener('click', () => {
    if (typeof actions.exportBackupJson !== 'function') return;
    const res = actions.exportBackupJson();
    if (!res.ok) return;
    const blob = new Blob([res.jsonText], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = res.filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    playSfx('achievement');
    toast(`已匯出完整備份檔：${res.filename}`, 'success');
  });
  const inputImportBackup = document.getElementById('input-import-backup');
  document.getElementById('btn-import-backup')?.addEventListener('click', () => {
    if (inputImportBackup) {
      inputImportBackup.value = '';
      inputImportBackup.click();
    }
  });
  inputImportBackup?.addEventListener('change', async (e) => {
    const file = e.target?.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const res = actions.importBackupJson(text);
      if (res.ok) {
        playSfx('achievement');
        renderSaveLoadModal();
        refreshMainView();
        toast(`備份匯入成功！已還原跨周目記憶與 ${res.importedSlotsCount} 個手動存檔槽。`, 'success');
      } else {
        toast(res.reason || '匯入失敗', 'error');
      }
    } catch (err) {
      toast('讀取備份檔案失敗，請重試。', 'error');
    }
  });
  for (const ot of document.querySelectorAll('[data-obs-tab]')) {
    ot.addEventListener('click', () => {
      ui.observerTab = ot.dataset.obsTab;
      renderObserverModal();
    });
  }
  document.getElementById('btn-export-sharecard')?.addEventListener('click', exportObserverShareCardPng);
  document.getElementById('btn-enter-zero-worldline')?.addEventListener('click', openZeroWorldlineModal);
  for (const wt of document.querySelectorAll('[data-wealth-tab]')) {
    wt.addEventListener('click', () => {
      ui.wealthTab = wt.dataset.wealthTab;
      renderWealthModal();
    });
  }
  document.getElementById('btn-advance-turn')?.addEventListener('click', startTurnFlow);
  document.getElementById('btn-room-advance')?.addEventListener('click', startTurnFlow);
  document.getElementById('btn-dismiss-landscape-prompt')?.addEventListener('click', () => {
    document.body.classList.add('mobile-portrait-allowed');
  });
  document.getElementById('btn-room-activeskill')?.addEventListener('click', () => openModal('activeskills'));
  document.getElementById('btn-activeskills-open-mastery')?.addEventListener('click', () => {
    closeModal('activeskills');
    ui.bookshelfTab = 'mastery';
    openModal('bookshelf');
  });
  document.getElementById('btn-quick-advance')?.addEventListener('click', () => {
    const res = actions.applyLastLayout();
    refreshMainView();
    toast(`已沿用上回合 ${res.appliedCount} 個方塊${res.skippedCount ? `（略過 ${res.skippedCount} 個無法放置）` : ''}，開始結算！`, 'info');
    startTurnFlow();
  });

  // 背包按鈕
  for (const modeBtn of document.querySelectorAll('#bp-mode-toggle [data-schedule-mode]')) {
    modeBtn.addEventListener('click', () => {
      if (typeof actions.setScheduleMode !== 'function') return;
      const targetMode = modeBtn.dataset.scheduleMode === 'list' ? 'list' : 'backpack';
      const curMode = isListScheduleMode() ? 'list' : 'backpack';
      if (targetMode === curMode) return;
      const res = actions.setScheduleMode(targetMode);
      ui.openCompanionPickerActId = null;
      ui.brush = null;
      ui.selectedPlacedInstance = null;
      playSfx('click');
      renderBackpackModal();
      if (targetMode === 'list') {
        toast('已切換為「📋 輕鬆行程表」：點選活動與親友即可加入（免拼格）', 'info');
      } else if (res && res.droppedCount > 0) {
        toast(`已切回「🧩 經典背包」；有 ${res.droppedCount} 個方塊因形狀拼不進空格已退回（${res.droppedNames.join('、')}）`, 'warn');
      } else {
        toast('已切回「🧩 經典時間背包」拼圖模式！', 'info');
      }
    });
  }
  document.getElementById('btn-rotate')?.addEventListener('click', rotateCurrentBrush);
  document.getElementById('btn-apply-last')?.addEventListener('click', () => {
    const res = actions.applyLastLayout();
    toast(`已沿用 ${res.appliedCount} 個方塊${res.skippedCount ? `（略過 ${res.skippedCount} 個）` : ''}`, 'info');
    renderBackpackModal();
  });
  document.getElementById('btn-clear-non-mandatory')?.addEventListener('click', () => {
    actions.clearNonMandatory();
    renderBackpackModal();
  });
  // 方案 A：4 大優先目標「✨ 幫我排程」下拉按鈕與面板
  const bpFootLeft = document.querySelector('#modal-backpack .modal__foot .foot-actions');
  if (bpFootLeft && !document.getElementById('btn-auto-arrange-bp')) {
    const wrap = document.createElement('div');
    wrap.className = 'bp-auto-arrange-wrap';
    wrap.innerHTML = `
      <button id="btn-auto-arrange-bp" class="px-btn px-btn--small px-btn--gold" type="button" title="依本回合最優先目標自動挑選方塊並接通最多插頭（排後仍可手動微調）">✨ 幫我排程</button>
      <div id="bp-auto-arrange-menu" class="bp-auto-arrange-menu" hidden>
        <div class="bp-auto-arrange-menu__head">選擇本回合優先重心（1 秒自動排好）</div>
        <button class="px-btn px-btn--small" type="button" data-auto-mode="social">💬 親友與邀約優先</button>
        <button class="px-btn px-btn--small" type="button" data-auto-mode="growth">📘 成長與熱愛優先</button>
        <button class="px-btn px-btn--small" type="button" data-auto-mode="wealth">💰 賺錢與事業優先</button>
        <button class="px-btn px-btn--small" type="button" data-auto-mode="recovery">🌿 回血休養優先</button>
      </div>
    `;
    bpFootLeft.appendChild(wrap);
    const btnAutoBp = wrap.querySelector('#btn-auto-arrange-bp');
    const menuAutoBp = wrap.querySelector('#bp-auto-arrange-menu');
    const modeLabels = {
      social: '親友與邀約優先',
      growth: '成長與熱愛優先',
      wealth: '賺錢與事業優先',
      recovery: '回血休養優先',
    };
    btnAutoBp?.addEventListener('click', (e) => {
      e.stopPropagation();
      if (menuAutoBp) menuAutoBp.hidden = !menuAutoBp.hidden;
    });
    for (const mBtn of wrap.querySelectorAll('[data-auto-mode]')) {
      mBtn.addEventListener('click', () => {
        const mode = mBtn.dataset.autoMode || 'social';
        if (menuAutoBp) menuAutoBp.hidden = true;
        if (typeof actions.autoArrangeBackpack !== 'function') return;
        const res = actions.autoArrangeBackpack(mode);
        if (!res?.ok) {
          toast(res?.reason || '自動排程失敗', 'error');
          return;
        }
        playSfx('block_place');
        renderBackpackModal();
        toast(`✨ 已依「${modeLabels[mode] || mode}」排入 ${res.placedCount} 個方塊、接通 ${res.linkCount} 條光橋（仍可隨時手調）！`, 'gold');
      });
    }
    document.addEventListener('click', (e) => {
      if (menuAutoBp && !menuAutoBp.hidden && !wrap.contains(e.target)) {
        menuAutoBp.hidden = true;
      }
    });
  }
  document.getElementById('btn-confirm-backpack')?.addEventListener('click', startTurnFlow);
  document.getElementById('btn-toggle-quick-resolve')?.addEventListener('click', () => {
    if (typeof actions.toggleQuickResolve !== 'function') return;
    const res = actions.toggleQuickResolve();
    if (!res.ok) {
      toast(res.reason || '尚未解鎖極速結算', 'warning');
      return;
    }
    syncQuickResolveControls();
    toast(res.enabled ? '已開啟⚡極速結算：常規回合將自動擲骰跳過刮卡動畫' : '已關閉極速結算：恢復手動刮刮卡體驗', 'gold');
  });
  document.getElementById('chk-auto-safe-minor')?.addEventListener('change', (e) => {
    if (typeof actions.toggleAutoSafeMinorEvents !== 'function') return;
    const res = actions.toggleAutoSafeMinorEvents(Boolean(e.currentTarget.checked));
    if (!res.ok) {
      e.currentTarget.checked = false;
      toast(res.reason || '尚未解鎖智慧巡航', 'warning');
      return;
    }
    syncQuickResolveControls();
    toast(
      res.enabled
        ? '已開啟🛡️小事件自動選安全項：智慧巡航遇純白色日常小事件將自動選穩健選項；重大事件與危機仍立即煞車'
        : '已關閉小事件自動選安全項：遇任何事件皆會暫停巡航',
      'gold'
    );
  });
  document.getElementById('btn-fast-forward')?.addEventListener('click', () => {
    if (typeof actions.fastForwardTurns !== 'function') return;
    const res = actions.fastForwardTurns(8);
    if (!res.ok) {
      toast(res.reason || '尚未解鎖智慧巡航', 'warning');
      return;
    }
    closeModal('backpack', true);
    refreshMainView();
    const reasonLabels = {
      event: '觸發人生事件，已自動煞車',
      family_event: '觸發家庭里程碑事件，已自動煞車',
      career_choice: '抵達擇業節點，請選擇人生賽道',
      geopolitical: '觸發國際地緣危機，已自動煞車',
      legacy_completed: '🏛️ 傳世藍圖落成竣工！已自動暫停慶賀',
      vital_red: '健康／精力／心態進入紅燈警示，已自動煞車',
      expedition: '遠征遭遇險情或遺物出土，請前往處理',
      prep_blocked: res.lastSummary || '資源不足無法繼續巡航',
      dead: '生命迎來終點',
      max_age: '抵達壽命終局',
      limit: '已完成連續智慧巡航',
    };
    const autoTxt = num(res.autoResolvedMinorCount) > 0
      ? `（自動安全處理 ${res.autoResolvedMinorCount} 件白色小事件）`
      : '';
    const msg = `⏩ 已巡航 ${res.turnsAdvanced} 回合${autoTxt}｜${reasonLabels[res.stoppedReason] || '已暫停'}`;
    if (res.stoppedReason === 'legacy_completed') playSfx('achievement');
    toast(msg, res.stoppedReason === 'vital_red' || res.stoppedReason === 'geopolitical' ? 'error' : 'gold');
    if (Array.isArray(res.pendingEvents) && res.pendingEvents.length > 0) {
      processEventQueue(res.pendingEvents);
    } else if (Array.isArray(res.familyEvents) && res.familyEvents.length > 0) {
      processEventQueue(res.familyEvents, { isPostAdvance: true, needCareerChoice: Boolean(res.needCareerChoice) });
    } else if (res.needCareerChoice) {
      openCareerChoiceModal();
    } else if (res.stoppedReason === 'expedition') {
      openModal('expedition');
    } else if (res.stoppedReason === 'dead' || res.stoppedReason === 'max_age') {
      handleTurnCompletion();
    }
  });

  // 背包調色盤頁籤、分類膠囊與開啟完整圖鑑按鈕
  for (const bpTab of document.querySelectorAll('[data-bp-tab]')) {
    bpTab.addEventListener('click', () => {
      ui.paletteTab = bpTab.dataset.bpTab;
      renderBackpackPalette();
    });
  }
  for (const catBtn of document.querySelectorAll('#palette-cat-tabs [data-bp-cat]')) {
    catBtn.addEventListener('click', () => {
      ui.paletteCat = catBtn.dataset.bpCat || 'all';
      renderBackpackPalette();
    });
  }
  for (const npcFilterBtn of document.querySelectorAll('#bp-npc-filter-bar [data-bp-npc-filter]')) {
    npcFilterBtn.addEventListener('click', () => {
      ui.bpNpcFilter = npcFilterBtn.dataset.bpNpcFilter || 'all';
      renderBackpackNpcPanel();
      if (onboardingUI && typeof onboardingUI.notifyTutorialAction === 'function') {
        onboardingUI.notifyTutorialAction('open_npc_cat');
      }
    });
  }
  document.getElementById('btn-open-full-tree')?.addEventListener('click', () => {
    ui.bookshelfTab = 'tree';
    openModal('bookshelf');
  });

  // 書架頁籤
  for (const tabBtn of document.querySelectorAll('[data-bs-tab]')) {
    tabBtn.addEventListener('click', () => {
      ui.bookshelfTab = tabBtn.dataset.bsTab;
      renderBookshelfModal();
    });
  }

  // 日誌展開
  document.getElementById('btn-toggle-log')?.addEventListener('click', (e) => {
    ui.logExpanded = !ui.logExpanded;
    e.currentTarget.textContent = ui.logExpanded ? '收合' : '展開';
    renderLogAndOracle();
  });

  // 重置確認
  document.getElementById('btn-reset')?.addEventListener('click', () => openModal('confirm'));
  document.getElementById('btn-confirm-cancel')?.addEventListener('click', () => closeModal('confirm'));
  document.getElementById('btn-confirm-reset')?.addEventListener('click', () => {
    actions.hardReset();
    closeModal('confirm');
    refreshMainView();
    toast('已清除全部存檔並重新開始！', 'success');
  });

  // Batch A: 房間主畫面「流派主動技」快捷鈕與主動技中心跳轉書架按鈕
  document.getElementById('btn-room-activeskill')?.addEventListener('click', () => openModal('activeskills'));
  document.getElementById('btn-activeskills-open-mastery')?.addEventListener('click', () => {
    closeModal('activeskills');
    ui.bookshelfTab = 'mastery';
    openModal('bookshelf');
  });

  // Batch E：初始化主角設定與導覽、活著的房間與背包陣型／快捷鍵三支獨立 UI 模組
  const onboardingUI = createOnboardingUI({
    getState: state,
    gameData,
    actions,
    helpers: {
      openModal,
      closeModal,
      showToast: toast,
      renderAll: refreshMainView,
      openOriginBuilder: () => openModal('origin'),
      closeTitleScreen: () => experienceUI && experienceUI.closeTitleScreen(),
      onNewGameStarted: (res) => {
        ui.phoneCohort = 'all_met';
        ui.paletteCat = 'all';
        if (experienceUI && Array.isArray(res?.newlyMetNpcs) && res.newlyMetNpcs.length > 0) {
          experienceUI.showNewlyMetNpcsBanner(res.newlyMetNpcs);
        }
      },
      onTutorialCta: (act) => {
        if (act === 'open_backpack') {
          if (experienceUI) experienceUI.walkPlayerToObject('desk');
          openModal('backpack');
        } else if (act === 'open_backpack_npc') {
          if (experienceUI) experienceUI.walkPlayerToObject('desk');
          ui.paletteTab = 'available';
          ui.paletteCat = 'all';
          openModal('backpack');
          if (onboardingUI && typeof onboardingUI.notifyTutorialAction === 'function') {
            onboardingUI.notifyTutorialAction('open_npc_cat');
          }
        } else if (act === 'switch_cat_recommended') {
          ui.paletteTab = 'available';
          ui.paletteCat = 'recommended';
          renderBackpackPalette();
        } else if (act === 'switch_cat_npc') {
          ui.paletteTab = 'available';
          ui.paletteCat = 'all';
          renderBackpackPalette();
          if (onboardingUI && typeof onboardingUI.notifyTutorialAction === 'function') {
            onboardingUI.notifyTutorialAction('open_npc_cat');
          }
        }
      },
    },
  });
  experienceUI = createExperienceUI({
    getState: state,
    gameData,
    actions,
    helpers: {
      openModal,
      closeModal,
      showToast: toast,
      openOnboardingNewGame: () => onboardingUI.openOnboardingModal({ isNewGame: true }),
      openGallery: () => {
        ui.observerTab = 'gallery';
        openModal('observer');
      },
      refreshMainView,
    },
  });
  bpPointerDnd = experienceUI.createBackpackPointerDnd({
    getBrushFromPaletteBtn: buildBrushFromPaletteBtn,
    getBrushFromPlacedBlock: buildBrushFromPlacedBlock,
    selectBrush,
    rotateActiveBrush: () => {
      rotateCurrentBrush();
      return ui.brush;
    },
    setHoverCell: (cell) => {
      ui.hoverCell = cell;
    },
    updateHoverPreview,
    placeBrushAt,
    movePlacedBlockTo: (instanceId, r, c, rotation) => {
      const beforeBlock = (state()?.run?.backpack?.placedBlocks || []).find((b) => b && b.instanceId === instanceId);
      const isMand = Boolean(beforeBlock && beforeBlock.isMandatory);
      const prevR = beforeBlock ? beforeBlock.r : null;
      const prevC = beforeBlock ? beforeBlock.c : null;
      const prevRot = beforeBlock ? beforeBlock.rotation : null;
      const res = actions.moveBlock(instanceId, { r, c, rotation });
      if (!res || !res.ok) {
        toast(res?.reason || '無法移動到此位置', 'warn');
        return;
      }
      const changed = prevR !== r || prevC !== c || prevRot !== rotation;
      if (changed) {
        playSfx(prevRot !== rotation && prevR === r && prevC === c ? 'block_rotate' : 'block_place');
      }
      if (isMand && changed && onboardingUI && typeof onboardingUI.notifyTutorialAction === 'function') {
        onboardingUI.notifyTutorialAction('move_mandatory');
      }
    },
    removePlacedBlock: (instanceId) => {
      const res = actions.removeBlock(instanceId);
      if (res?.ok) {
        toast(
          res.removedInvites > 0
            ? '已移出親友方塊，並連帶收起其限時事件方塊。'
            : '已將方塊移出背包',
          'info'
        );
      }
    },
    renderBackpackModal,
    clearSelection: () => {
      ui.selectedPlacedInstance = null;
      ui.hoverCell = null;
      ui.brush = null;
    },
  });
  const roomLifeUI = createRoomLifeUI({
    getState: state,
    gameData,
    actions,
    helpers: {
      openModal,
      closeModal,
      showToast: toast,
      renderAll: refreshMainView,
    },
  });
  const expeditionUI = createExpeditionUi({
    actions,
    toast,
    playSfx,
    refreshMainView,
    formatMoneyShort,
  });
  const modsUI = createModsUi({
    actions,
    openModal,
    closeModal,
    toast,
    refreshMainView,
  });
  const bpPresetsUI = createBackpackPresetsAndShortcutsUI({
    getState: state,
    actions,
    helpers: {
      openModal,
      closeModal,
      showToast: toast,
      renderBackpack: renderBackpackModal,
      openBackpack: () => openModal('backpack'),
      openVenture: () => openModal('venture'),
      openFamily: () => openModal('family'),
      openPhone: () => openModal('phone'),
      openObserver: () => openModal('observer'),
      openSaveLoad: () => openModal('saveload'),
      openRoomDecor: () => roomLifeUI.openRoomDecorModal(),
      openOnboarding: () => onboardingUI.openOnboardingModal(),
      castQuickUltimate: () => openModal('activeskills'),
    },
  });
  document.getElementById('btn-open-decor')?.addEventListener('click', () => roomLifeUI.openRoomDecorModal());
  document.getElementById('btn-open-onboarding')?.addEventListener('click', () => onboardingUI.openOnboardingModal());
  document.getElementById('hud-pref-badge')?.addEventListener('click', () => onboardingUI.openOnboardingModal());
  document.getElementById('btn-open-shortcuts')?.addEventListener('click', () => openModal('shortcuts'));
  modsUI.init();
  bpPresetsUI.bindGlobalShortcutsAndDrawer();

  refreshMainView();
  experienceUI.initTitleScreen();
  experienceUI.initRoomPlayerWalker();
}
