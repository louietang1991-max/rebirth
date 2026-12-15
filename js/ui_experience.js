/**
 * ui_experience.js — 沉浸體驗升級模組
 *  - Phase A：全螢幕 Title 首頁、NPC 新結識登場卡與聯絡簿邂逅預告
 *  - Phase B：時間背包 Pointer Events 絲滑 Drag & Drop（支援側欄拖出、網格內拖移、拖曳中旋轉、拖出收回）與白話效果摘要
 *  - Phase C：本階段小目標便條（原「主角漫步小人」依需求停用，保留 #room-player-layer 容器與對外 API）
 */

import { getBlockPreferenceEffect } from './vitals.js';

const esc = (s) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const num = (v, fb = 0) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : fb;
};

const SKILL_SHORT = {
  study: '學習',
  work: '工作',
  invest: '投資',
  social: '社交',
  art: '藝術',
};

const ATTR_SHORT = {
  body: '體魄',
  intelligence: '智力',
  willpower: '意志',
  charisma: '魅力',
  luck: '運氣',
};

/** 產生 3 秒看懂的活動方塊白話收益標籤（例如「📘 學習+4 · 💚 精力+12」） */
export function buildPlainEffectSummary(act) {
  if (!act || typeof act !== 'object') return '';
  const eff = act.effects || {};
  const cost = act.cost || {};
  const bits = [];

  if (act.isRestOrLeisure) {
    if (num(eff.energy) > 0) bits.push(`💚 精力+${eff.energy}`);
    if (num(eff.mood) > 0) bits.push(`😊 心態+${eff.mood}`);
    if (num(eff.health) > 0) bits.push(`❤️ 健康+${eff.health}`);
    bits.push('🛡️ 防過勞');
  } else {
    if (eff.skills && typeof eff.skills === 'object') {
      for (const [k, v] of Object.entries(eff.skills)) {
        if (num(v) > 0) bits.push(`📘 ${SKILL_SHORT[k] || k}+${v}`);
      }
    }
    if (eff.attributes && typeof eff.attributes === 'object') {
      for (const [k, v] of Object.entries(eff.attributes)) {
        if (num(v) > 0 && bits.length < 3) bits.push(`✨ ${ATTR_SHORT[k] || k}+${v}`);
      }
    }
    if (num(eff.money) > 0) bits.push(`💰 +$${num(eff.money).toLocaleString('en-US')}`);
    if (num(eff.worldlyScore) > 0 && bits.length < 3) bits.push(`🏆 世俗+${eff.worldlyScore}`);
    if (num(eff.mood) > 0 && bits.length < 3) bits.push(`😊 心態+${eff.mood}`);
    if (num(eff.health) > 0 && bits.length < 3) bits.push(`❤️ 健康+${eff.health}`);
  }

  if (num(cost.energy) > 0) bits.push(`⚡-${cost.energy}`);
  if (num(cost.money) > 0) bits.push(`💵-$${num(cost.money).toLocaleString('en-US')}`);
  return bits.slice(0, 4).join(' · ') || '日常安排';
}

/** 活動分類歸屬：growth | rest | special */
export function classifyActivityPaletteGroup(act) {
  if (!act) return 'growth';
  if (act.isRestOrLeisure || act.category === 'rest' || act.category === 'leisure' || act.treeGroup === 'wellness') {
    return 'rest';
  }
  return 'growth';
}

/** 聯絡簿「即將邂逅生活圈預告」HTML */
export function buildUpcomingCohortsHtml(cohorts) {
  const locked = (Array.isArray(cohorts) ? cohorts : []).filter((c) => c && !c.unlocked);
  if (locked.length === 0) return '';
  const items = locked
    .slice(0, 6)
    .map(
      (c) => `
      <div class="npc-upcoming-chip" data-upcoming-cohort="${esc(c.id)}" title="${esc(c.unlockHint || '')}">
        <span class="npc-upcoming-chip__name">🔒 ${esc(c.badge || c.shortName || c.name)}</span>
        <span class="npc-upcoming-chip__hint">${esc(c.unlockHint || '隨人生推進解鎖')}</span>
      </div>`
    )
    .join('');
  return `
    <div class="npc-upcoming-box">
      <div class="npc-upcoming-box__title">🗓️ 何時認識更多人物？即將邂逅的生活圈（點擊預覽）</div>
      <div class="npc-upcoming-grid">${items}</div>
    </div>
  `;
}

export function createExperienceUI({ getState, gameData, actions, helpers }) {
  const { openModal, closeModal, showToast, openOnboardingNewGame, openGallery, refreshMainView } = helpers;

  /* ================================================================== */
  /* 1. 全螢幕首頁（Title Screen）                                        */
  /* ================================================================== */
  function syncTitleScreen() {
    const screen = document.getElementById('title-screen');
    if (!screen) return;
    const { run, meta } = getState();
    const btnContinue = document.getElementById('btn-title-continue');
    const saveBadge = document.getElementById('title-save-badge');
    const metaEl = document.getElementById('title-meta-summary');

    const hasExistingProgress = Boolean(
      run &&
      (num(run.turn, 1) > 1 ||
        num(run.age, 6) > 6 ||
        Boolean(meta?.uiPrefs?.onboardingShown) ||
        num(meta?.runCount, 1) > 1)
    );
    if (btnContinue) {
      btnContinue.hidden = !hasExistingProgress;
      if (hasExistingProgress) {
        btnContinue.textContent = `▶ 繼續人生（${run.playerName || '林晨'} · ${Math.floor(num(run.age, 6))} 歲 · 第 ${num(meta?.runCount, 1)} 周目）`;
      }
    }
    if (saveBadge) {
      saveBadge.hidden = !hasExistingProgress;
      if (hasExistingProgress) {
        saveBadge.textContent = `目前進度：第 ${num(run.turn, 1)} 回合 · 身家 $${Math.round(num(run.money, 0)).toLocaleString('en-US')} · 世俗分 ${Math.round(num(run.worldlyScore, 0)).toLocaleString('en-US')}`;
      }
    }
    if (metaEl) {
      const endings = Array.isArray(meta?.achievedEndings) ? meta.achievedEndings.length : 0;
      const cgs = Array.isArray(meta?.unlockedEndingCgs) ? meta.unlockedEndingCgs.length : 0;
      const npcs = Array.isArray(meta?.metNpcsEver) ? meta.metNpcsEver.length : 0;
      const karma = num(meta?.karmaPoints, 0);
      metaEl.textContent = `跨周目檔案：已達結局 ${endings}/18 · 已收集 CG ${cgs}/34 · 曾結識人物 ${npcs}/64 · 輪迴記憶點 ${karma}`;
    }
    const videoEl = screen.querySelector('.title-screen__video');
    const sourceEl = videoEl?.querySelector('source');
    if (videoEl && sourceEl) {
      const useSeaview = num(run?.houseTier, 1) >= 2 || num(meta?.runCount, 1) >= 2;
      const wantSrc = useSeaview ? './assets/game/video/seaview_study_loop.mp4' : './assets/game/video/title_bg_loop.mp4';
      const wantPoster = useSeaview ? './assets/game/backgrounds/rooms/bg_room_tier2_apartment.jpg' : './assets/game/cg/events/evt_life_rebirth_memory_room.png';
      if (sourceEl.getAttribute('src') !== wantSrc) {
        sourceEl.setAttribute('src', wantSrc);
        videoEl.setAttribute('poster', wantPoster);
        videoEl.load();
      }
    }
  }

  function openTitleScreen() {
    const screen = document.getElementById('title-screen');
    if (!screen) return;
    syncTitleScreen();
    screen.hidden = false;
    document.body.classList.add('is-title-open');
  }

  function closeTitleScreen() {
    const screen = document.getElementById('title-screen');
    if (!screen) return;
    screen.hidden = true;
    document.body.classList.remove('is-title-open');
  }

  function initTitleScreen() {
    document.getElementById('btn-open-title')?.addEventListener('click', openTitleScreen);
    document.getElementById('btn-title-continue')?.addEventListener('click', () => {
      closeTitleScreen();
      refreshMainView();
    });
    document.getElementById('btn-title-new')?.addEventListener('click', () => {
      if (typeof openOnboardingNewGame === 'function') {
        openOnboardingNewGame();
      }
    });
    document.getElementById('btn-title-load')?.addEventListener('click', () => {
      closeTitleScreen();
      openModal('saveload');
    });
    document.getElementById('btn-title-gallery')?.addEventListener('click', () => {
      closeTitleScreen();
      if (typeof openGallery === 'function') openGallery();
      else openModal('observer');
    });
    document.getElementById('btn-title-observer')?.addEventListener('click', () => {
      closeTitleScreen();
      openModal('observer');
    });

    // 真實玩家開啟遊戲預設先看到首頁；自動化瀏覽器測試預設跳過首頁以免遮擋既有關卡
    const params = typeof window !== 'undefined' ? new URLSearchParams(window.location.search || '') : null;
    const forceTitle = params?.get('title') === '1';
    const isAutomated = typeof navigator !== 'undefined' && navigator.webdriver === true;
    if (forceTitle || !isAutomated) {
      openTitleScreen();
    } else {
      syncTitleScreen();
    }
  }

  /* ================================================================== */
  /* 2. NPC 新結識金光登場通知卡                                           */
  /* ================================================================== */
  let meetTimer = null;

  function resolveNpcAvatar(npcLike) {
    if (!npcLike) return '';
    const raw = npcLike.portrait || '';
    if (raw.startsWith('./') || raw.startsWith('/') || raw.startsWith('assets/')) {
      return raw.startsWith('assets/') ? `./${raw}` : raw;
    }
    const pool = Array.isArray(gameData?.assetsManifest?.portraits) ? gameData.assetsManifest.portraits : [];
    const hit = pool.find((p) => p.includes(npcLike.id) && p.includes('normal')) || pool.find((p) => p.includes(npcLike.id));
    if (hit) return hit.startsWith('./') ? hit : `./${hit}`;
    return '';
  }

  function showNewlyMetNpcsBanner(newlyMetList) {
    const el = document.getElementById('npc-meet-banner');
    if (!el || !Array.isArray(newlyMetList) || newlyMetList.length === 0) return;
    const sample = newlyMetList.slice(0, 3);
    const more = newlyMetList.length - sample.length;
    const avatarsHtml = sample
      .map((n) => {
        const src = resolveNpcAvatar(n);
        return src
          ? `<img class="npc-meet-banner__avatar" src="${esc(src)}" alt="${esc(n.name)}">`
          : `<span class="npc-meet-banner__avatar npc-meet-banner__avatar--txt">${esc((n.name || '?')[0])}</span>`;
      })
      .join('');
    const namesTxt = sample.map((n) => n.name).join('、') + (more > 0 ? ` 等 ${newlyMetList.length} 位` : '');
    const cohortTxt = sample[0]?.cohortName ? `【${sample[0].cohortName}】` : '';

    el.innerHTML = `
      <div class="npc-meet-banner__avatars">${avatarsHtml}</div>
      <div class="npc-meet-banner__body">
        <div class="npc-meet-banner__title">✨ 新結識人物 ${esc(cohortTxt)}</div>
        <div class="npc-meet-banner__desc">已認識 <strong>${esc(namesTxt)}</strong>！可於時間背包「👥 親友」分頁邀他們同行。</div>
      </div>
      <div class="npc-meet-banner__actions">
        <button class="px-btn px-btn--tiny px-btn--gold" type="button" data-meet-open-phone="1">查看聯絡簿</button>
        <button class="px-btn px-btn--tiny" type="button" data-meet-close="1">✕</button>
      </div>
    `;
    el.hidden = false;
    el.querySelector('[data-meet-open-phone]')?.addEventListener('click', () => {
      el.hidden = true;
      openModal('phone');
    });
    el.querySelector('[data-meet-close]')?.addEventListener('click', () => {
      el.hidden = true;
    });
    if (meetTimer) clearTimeout(meetTimer);
    meetTimer = setTimeout(() => {
      el.hidden = true;
    }, 9000);
  }

  /* ================================================================== */
  /* 3. 真房間主角漫步小人系統：依需求停用                                  */
  /*    保留 #room-player-layer 容器 DOM 與對外 API（供既有呼叫點使用），    */
  /*    但不渲染走動小人、不啟動任何計時器。                                */
  /* ================================================================== */
  /** 停用主角漫步：清空容器內容並保留容器 DOM 本身，避免外部 selector 失效 */
  function renderRoomPlayer() {
    const layer = document.getElementById('room-player-layer');
    if (layer) layer.innerHTML = '';
  }

  /** 停用主角漫步：點擊傢俬不再走動，保留 API 供既有呼叫點安全呼叫 */
  function walkPlayerToObject() {}

  function initRoomPlayerWalker() {
    renderRoomPlayer();
  }

  /* ================================================================== */
  /* 4. 本階段小目標便條（讓玩家隨時有明確方向）                             */
  /* ================================================================== */
  function renderRoomGoalNote() {
    const el = document.getElementById('room-goal-note');
    if (!el) return;
    const { meta, run } = getState();
    if (!run || !run.alive) {
      el.hidden = true;
      return;
    }
    const age = num(run.age, 6);
    const placed = Array.isArray(run.backpack?.placedBlocks) ? run.backpack.placedBlocks : [];
    const nonMandCount = placed.filter((b) => b && !b.isMandatory).length;
    const hasNpcPlaced = placed.some((b) => b && b.isNpcBlock);
    const maxSkill = Math.max(0, ...Object.values(run.skills || {}).map((v) => num(v)));

    const urgentGoals = [];
    const pState = run.parents;
    if (pState && !pState.disabled) {
      if (!pState.reconciled && !pState.divorced && age >= 12 && age <= 17) {
        urgentGoals.push({ done: false, text: '👨‍👩‍👧 雙親裂痕前兆：適時陪父母並在家庭事件居中調解' });
      } else if (pState.reconciled && num(pState.neglectTurns) >= 3 && (pState.fatherAlive || pState.motherAlive)) {
        urgentGoals.push({ done: false, text: '👨‍👩‍👧 雙親思念提醒：記得在時間背包安排「陪伴父母」防疏離' });
      }
    }
    if (num(meta?.runCount, 1) >= 2) {
      const knownCrises = new Set(Array.isArray(meta?.knownNpcCrises) ? meta.knownNpcCrises : []);
      const triggeredCrises = new Set(Array.isArray(run.npcCrises?.triggeredIds) ? run.npcCrises.triggeredIds : []);
      const rescuedCrises = new Set(Array.isArray(run.npcCrises?.rescuedIds) ? run.npcCrises.rescuedIds : []);
      const crisisWatch = [
        { id: 'npc_crisis_linche_26', npcName: '林澈', triggerAge: 26, tip: '先結識陪伴或備 $50 萬' },
        { id: 'npc_crisis_rachel_32', npcName: '黃詠詩', triggerAge: 32, tip: '社交體格或備 $800 萬' },
        { id: 'npc_crisis_su_yingxue_38', npcName: '蘇映雪', triggerAge: 38, tip: '藝文人脈或備 $5,000 萬' },
        { id: 'npc_crisis_ethan_47', npcName: '陳醫生', triggerAge: 47, tip: '先結識科研或私人醫療' },
      ];
      for (const cw of crisisWatch) {
        if (!knownCrises.has(cw.id) || triggeredCrises.has(cw.id) || rescuedCrises.has(cw.id)) continue;
        if (age >= cw.triggerAge - 2 && age <= cw.triggerAge) {
          urgentGoals.push({ done: false, text: `⚠️ 宿命倒數：${cw.npcName} ${cw.triggerAge} 歲死劫將至（${cw.tip}）` });
        }
      }
    }

    let stageTitle = '🌱 求學期目標';
    let goals = [];
    if (age < 6.5) {
      stageTitle = '🌱 第 1 回合目標';
      goals = [
        { done: nonMandCount > 0, text: '點書檯把活動與休養方塊拖進背包' },
        { done: num(run.turn, 1) > 1, text: '上床睡覺，看逐個方塊結算成效' },
        { done: num(run.npcMetTotal) > 0, text: '6.5 歲認識小學同班同學' },
      ];
    } else if (age < 18) {
      stageTitle = '🌱 求學期目標';
      goals = [
        { done: nonMandCount > 0, text: '點書檯把方塊拖進時間背包' },
        { done: hasNpcPlaced || num(run.npcMetTotal) > 4, text: '在背包「👥 親友」邀同班同學插頭連攜' },
        { done: maxSkill >= 25, text: '將任一拿手技能練至 Lv.25' },
      ];
    } else if (age < 35) {
      stageTitle = '🚀 青年黃金期目標';
      goals = [
        { done: Boolean(run.careerChosen), text: '22 歲選擇理想職業賽道' },
        { done: num(run.money) >= 1000000, text: '累積第一桶金 $1,000,000' },
        { done: maxSkill >= 60, text: '衝刺主力技能至 Lv.60' },
      ];
    } else if (age < 50) {
      stageTitle = '👑 中年鼎盛期目標';
      goals = [
        { done: maxSkill >= 90, text: '登頂任一技能宗師（Lv.90 免方塊特權）' },
        { done: num(run.money) >= 100000000, text: '資產破億解鎖家族辦公室治理' },
        { done: Boolean(run.marriage?.stage === 'married'), text: '締結婚姻或培養摯友聯盟' },
      ];
    } else {
      stageTitle = '🏛️ 晚年傳世目標';
      const bpDone = (run.legacyBlueprints?.completed || []).length;
      const bpActive = (run.legacyBlueprints?.active || []).length;
      goals = [
        { done: bpActive + bpDone > 0, text: '在背包立項 1–2 座傳世藍圖代表作' },
        { done: bpDone > 0, text: '連攜摯友加速完成首座傳世藍圖' },
        { done: num(run.health) >= 50, text: '維持健康 ≥50，安穩迎向終局' },
      ];
    }

    const finalGoals = [...urgentGoals, ...goals];
    el.hidden = false;
    el.innerHTML = `
      <div class="room-goal-note__head">${stageTitle}</div>
      <ul class="room-goal-note__list">
        ${finalGoals
          .map(
            (g) => `<li class="${g.done ? 'is-done' : ''}">${g.done ? '✅' : '⬜'} ${esc(g.text)}</li>`
          )
          .join('')}
      </ul>
    `;
  }

  /* ================================================================== */
  /* 5. 時間背包 Pointer Events 絲滑 Drag & Drop 引擎                      */
  /* ================================================================== */
  function createBackpackPointerDnd({
    getBrushFromPaletteBtn,
    getBrushFromPlacedBlock,
    selectBrush,
    rotateActiveBrush,
    setHoverCell,
    updateHoverPreview,
    placeBrushAt,
    movePlacedBlockTo,
    removePlacedBlock,
    renderBackpackModal,
    clearSelection,
  }) {
    let dragState = null; // { mode: 'palette'|'placed', instanceId?, brush, startX, startY, active, ghostEl }
    let suppressNextClickUntil = 0;

    function buildGhostElement(brush) {
      const el = document.createElement('div');
      el.className = 'bp-drag-ghost';
      updateGhostElement(el, brush);
      document.body.appendChild(el);
      return el;
    }

    function updateGhostElement(el, brush) {
      if (!el || !brush) return;
      const shape = brush.shape || [[1]];
      const rows = shape.length;
      const cols = Math.max(1, ...shape.map((r) => r.length));
      const cellPx = 38;
      el.style.gridTemplateColumns = `repeat(${cols}, ${cellPx}px)`;
      el.style.gridTemplateRows = `repeat(${rows}, ${cellPx}px)`;
      const cells = [];
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          if (shape[r]?.[c] === 1) {
            cells.push(`<span class="bp-drag-ghost__cell" style="--ghost-color:${esc(brush.color || '#4a90e2')}"></span>`);
          } else {
            cells.push('<span class="bp-drag-ghost__empty"></span>');
          }
        }
      }
      el.innerHTML = `${cells.join('')}<span class="bp-drag-ghost__tip">${esc(brush.name)} · R / 右鍵旋轉</span>`;
    }

    function hitTestGridCell(clientX, clientY, shape = [[1]]) {
      const grid = document.getElementById('backpack-grid');
      if (!grid) return null;
      const rect = grid.getBoundingClientRect();
      if (clientX < rect.left || clientX > rect.right || clientY < rect.top || clientY > rect.bottom) {
        return null;
      }
      const { run } = getState();
      const bp = run?.backpack || { cols: 7, rows: 7 };
      const cols = num(bp.cols, 7);
      const rows = num(bp.rows, 7);
      const shapeH = Array.isArray(shape) && shape.length > 0 ? shape.length : 1;
      const shapeW = Array.isArray(shape) && shape.length > 0 ? Math.max(1, ...shape.map((row) => (Array.isArray(row) ? row.length : 0))) : 1;
      const rawC = ((clientX - rect.left) / rect.width) * cols;
      const rawR = ((clientY - rect.top) / rect.height) * rows;
      const c = Math.max(0, Math.min(cols - shapeW, Math.floor(rawC - (shapeW - 1) / 2)));
      const r = Math.max(0, Math.min(rows - shapeH, Math.floor(rawR - (shapeH - 1) / 2)));
      if (r < 0 || r >= rows || c < 0 || c >= cols) return null;
      return { r, c };
    }

    function cleanupDrag() {
      if (dragState?.ghostEl) dragState.ghostEl.remove();
      document.body.classList.remove('is-bp-dragging');
      if (dragState?.sourceEl) dragState.sourceEl.classList.remove('is-dragging-source');
      dragState = null;
    }

    function onPointerMove(e) {
      if (!dragState) return;
      const dx = e.clientX - dragState.startX;
      const dy = e.clientY - dragState.startY;
      if (!dragState.active) {
        if (Math.hypot(dx, dy) < 7) return;
        dragState.active = true;
        document.body.classList.add('is-bp-dragging');
        if (dragState.sourceEl) dragState.sourceEl.classList.add('is-dragging-source');
        selectBrush(dragState.brush);
        dragState.ghostEl = buildGhostElement(dragState.brush);
      }
      if (dragState.ghostEl) {
        dragState.ghostEl.style.left = `${e.clientX}px`;
        dragState.ghostEl.style.top = `${e.clientY}px`;
      }
      const cell = hitTestGridCell(e.clientX, e.clientY, dragState.brush?.shape);
      setHoverCell(cell);
      updateHoverPreview(dragState.mode === 'placed' ? dragState.instanceId : null);
    }

    function onPointerUp(e) {
      if (!dragState) return;
      const stateSnap = dragState;
      cleanupDrag();
      if (!stateSnap.active) return;

      suppressNextClickUntil = Date.now() + 220;
      const cell = hitTestGridCell(e.clientX, e.clientY, stateSnap.brush?.shape);
      if (stateSnap.mode === 'palette') {
        if (cell) {
          placeBrushAt(cell.r, cell.c);
        } else {
          setHoverCell(null);
          updateHoverPreview();
        }
      } else if (stateSnap.mode === 'placed') {
        if (cell) {
          const rot = stateSnap.brush?.rotation || 0;
          movePlacedBlockTo(stateSnap.instanceId, cell.r, cell.c, rot);
        } else if (!stateSnap.mandatory) {
          // 拖離網格放手 = 移除收回（強制方塊不可移除，僅保留原位）
          removePlacedBlock(stateSnap.instanceId);
        }
        clearSelection();
        renderBackpackModal();
      }
    }

    function onKeyDown(e) {
      if (!dragState || !dragState.active) return;
      if (e.key === 'r' || e.key === 'R') {
        e.preventDefault();
        const updated = rotateActiveBrush();
        if (updated) {
          dragState.brush = updated;
          updateGhostElement(dragState.ghostEl, updated);
          updateHoverPreview(dragState.mode === 'placed' ? dragState.instanceId : null);
        }
      } else if (e.key === 'Escape') {
        cleanupDrag();
        setHoverCell(null);
        updateHoverPreview();
      }
    }

    function onContextMenuWhileDragging(e) {
      if (!dragState || !dragState.active) return;
      e.preventDefault();
      const updated = rotateActiveBrush();
      if (updated) {
        dragState.brush = updated;
        updateGhostElement(dragState.ghostEl, updated);
        updateHoverPreview(dragState.mode === 'placed' ? dragState.instanceId : null);
      }
    }

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', cleanupDrag);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('contextmenu', onContextMenuWhileDragging);

    return {
      bindPaletteItem(btn) {
        btn.addEventListener('pointerdown', (e) => {
          if (e.button !== 0) return;
          if (e.target && e.target.closest && e.target.closest('[data-rot-btn]')) return;
          const brush = getBrushFromPaletteBtn(btn);
          if (!brush) return;
          const rot = num(brush.rotation, 0) % 4;
          dragState = {
            mode: 'palette',
            brush: { ...brush, rotation: rot },
            startX: e.clientX,
            startY: e.clientY,
            active: false,
            ghostEl: null,
            sourceEl: btn,
          };
        });
      },
      bindPlacedPiece(innerEl, instanceId) {
        innerEl.addEventListener('pointerdown', (e) => {
          if (e.button !== 0) return;
          if (e.target.closest('[data-outsource]')) return;
          const brush = getBrushFromPlacedBlock(instanceId);
          if (!brush) return;
          dragState = {
            mode: 'placed',
            instanceId,
            brush,
            mandatory: Boolean(brush.mandatory),
            startX: e.clientX,
            startY: e.clientY,
            active: false,
            ghostEl: null,
            sourceEl: innerEl,
          };
        });
      },
      shouldSuppressClick() {
        return Date.now() < suppressNextClickUntil;
      },
      isDragging() {
        return Boolean(dragState && dragState.active);
      },
    };
  }

  /* ================================================================== */
  /* 6. 回合執行後「逐個方塊結算動畫」彈窗（可隨時跳過）                    */
  /* ================================================================== */
  let settleTimer = null;

  function openTurnSettleAnimation({ evaluation, rollOut, onDone }) {
    const modal = document.getElementById('modal-turn-settle');
    const titleEl = document.getElementById('turn-settle-title');
    const multEl = document.getElementById('turn-settle-mult');
    const progEl = document.getElementById('turn-settle-progress');
    const listEl = document.getElementById('turn-settle-list');
    const sumEl = document.getElementById('turn-settle-summary');
    const btnSkip = document.getElementById('btn-settle-skip');
    const btnCont = document.getElementById('btn-settle-continue');

    const blocks = Array.isArray(evaluation?.perBlockSummary) ? evaluation.perBlockSummary : [];
    if (!modal || !listEl || blocks.length === 0) {
      if (typeof onDone === 'function') onDone();
      return;
    }

    if (settleTimer) {
      clearInterval(settleTimer);
      settleTimer = null;
    }

    const { run } = getState();
    const mult = num(rollOut?.multiplier, 1);
    const activeLinks = Array.isArray(evaluation?.activeLinks) ? evaluation.activeLinks : [];
    const bpReports = Array.isArray(rollOut?.legacyBlueprintReports) ? rollOut.legacyBlueprintReports : [];
    const bpReportMap = new Map(bpReports.map((r) => [r.id, r]));

    if (titleEl) {
      titleEl.textContent = `📦 第 ${num(run?.turn, 1)} 回合 · ${run?.age ?? 6} 歲時間背包結算`;
    }
    if (multEl) {
      multEl.textContent = `本回發揮 ×${mult.toFixed(1)}`;
    }

    const cardsHtml = blocks.map((blk, idx) => {
      const actDef = !blk.isNpcBlock && blk.activityId
        ? (gameData.activities || []).find((a) => a.id === blk.activityId)
        : null;
      const npcDef = blk.isNpcBlock && blk.npcId
        ? (gameData.npcs || []).find((n) => n.id === blk.npcId)
        : null;
      const pref = !blk.isNpcBlock && actDef ? getBlockPreferenceEffect(run, blk, actDef) : { status: 'neutral', moodDelta: 0, skillMult: 1 };

      // ① 付出與心態標籤
      const costPills = [];
      if (num(blk.cost?.energy) > 0) costPills.push(`<span class="settle-pill settle-pill--cost">⚡ 精力 -${Math.round(num(blk.cost.energy))}</span>`);
      if (num(blk.cost?.money) > 0) costPills.push(`<span class="settle-pill settle-pill--cost">💵 -$${Math.round(num(blk.cost.money)).toLocaleString('en-US')}</span>`);
      if (num(blk.cost?.health) > 0) costPills.push(`<span class="settle-pill settle-pill--cost">❤️ 健康 -${Math.round(num(blk.cost.health))}</span>`);
      if (num(blk.cost?.mood) > 0) costPills.push(`<span class="settle-pill settle-pill--cost">😔 心態 -${Math.round(num(blk.cost.mood))}</span>`);
      if (pref.status === 'love') {
        costPills.push(`<span class="settle-pill settle-pill--love">💛 熱愛心態 +${pref.moodDelta} · 成長 +10%</span>`);
      } else if (pref.status === 'dislike') {
        costPills.push(`<span class="settle-pill settle-pill--dislike">🌧️ 排斥心態 ${pref.moodDelta}</span>`);
      }
      if (costPills.length === 0) {
        costPills.push('<span class="settle-pill settle-pill--neutral">無額外體力／心態消耗</span>');
      }

      // ② 本格成長與收益標籤
      const gainPills = [];
      const eff = blk.effects || {};
      const expMult = num(blk.expMult, 1);
      const totalSkillScale = mult * expMult * (pref.status === 'love' ? 1.1 : 1);

      if (eff.skills && typeof eff.skills === 'object') {
        for (const [sk, val] of Object.entries(eff.skills)) {
          const gained = Math.max(1, Math.round(num(val) * totalSkillScale));
          if (num(val) > 0) gainPills.push(`<span class="settle-pill settle-pill--gain">📘 ${SKILL_SHORT[sk] || sk} +${gained}</span>`);
        }
      }
      if (eff.attributes && typeof eff.attributes === 'object') {
        for (const [ak, val] of Object.entries(eff.attributes)) {
          const gained = Math.max(1, Math.round(num(val) * mult * expMult));
          if (num(val) > 0) gainPills.push(`<span class="settle-pill settle-pill--gain">✨ ${ATTR_SHORT[ak] || ak} +${gained}</span>`);
        }
      }
      if (num(eff.money) > 0) {
        const cash = Math.round(num(eff.money) * mult);
        gainPills.push(`<span class="settle-pill settle-pill--gold">💰 +$${cash.toLocaleString('en-US')}</span>`);
      }
      if (num(eff.energy) > 0) gainPills.push(`<span class="settle-pill settle-pill--rest">💚 精力 +${Math.round(num(eff.energy))}</span>`);
      if (num(eff.health) > 0) gainPills.push(`<span class="settle-pill settle-pill--rest">❤️ 健康 +${Math.round(num(eff.health))}</span>`);
      if (num(eff.mood) > 0) {
        const mVal = pref.status === 'dislike' ? Math.max(1, Math.round(num(eff.mood) * 0.5)) : Math.round(num(eff.mood));
        gainPills.push(`<span class="settle-pill settle-pill--rest">😊 心態 +${mVal}</span>`);
      }
      if (num(eff.worldlyScore) > 0) {
        gainPills.push(`<span class="settle-pill settle-pill--gold">🏆 世俗 +${Math.round(num(eff.worldlyScore) * mult)}</span>`);
      }

      // 親友連攜光橋與好感
      const linkedForThis = activeLinks.filter((l) => l && (l.actInstanceId === blk.instanceId || l.npcInstanceId === blk.instanceId));
      if (blk.isNpcBlock) {
        const affBase = num(eff.affection, 5);
        const affVal = Math.max(1, Math.round(affBase * num(blk.affectionMult, 1)));
        gainPills.push(`<span class="settle-pill settle-pill--npc">💗 ${esc(npcDef?.name || blk.name)} 好感 +${affVal}</span>`);
        if (linkedForThis.length > 0) {
          gainPills.push(`<span class="settle-pill settle-pill--link">⚡ 插頭連攜接通 ×${num(blk.affectionMult, 1).toFixed(1)}</span>`);
        }
      } else if (linkedForThis.length > 0) {
        const names = [...new Set(linkedForThis.map((l) => l.npcName).filter(Boolean))].join('、');
        gainPills.push(`<span class="settle-pill settle-pill--link">⚡ 與 ${esc(names)} 連攜加速 ×${expMult.toFixed(1)}</span>`);
      }

      // 傳世藍圖進度
      if (blk.activityId && bpReportMap.has(blk.activityId)) {
        const rep = bpReportMap.get(blk.activityId);
        gainPills.push(
          `<span class="settle-pill settle-pill--gold">🏛️ 藍圖進度 +${rep.gainPct}%（累計 ${rep.progress}%）${rep.completed ? ' ✨落成！' : ''}</span>`
        );
      }

      if (gainPills.length === 0) {
        gainPills.push('<span class="settle-pill settle-pill--neutral">完成本項日常行程</span>');
      }

      const kindBadge = blk.isMandatory
        ? '<span class="px-tag">強制</span>'
        : blk.isNpcBlock
          ? '<span class="px-tag px-tag--gold">👥 親友</span>'
          : actDef?.isRestOrLeisure
            ? '<span class="px-tag">🌿 休養</span>'
            : '<span class="px-tag">📘 活動</span>';

      const avatarSrc = npcDef ? resolveNpcAvatar(npcDef) : '';
      return `
        <div class="settle-card" data-settle-idx="${idx}">
          <div class="settle-card__head">
            <span class="settle-card__num">#${idx + 1}</span>
            ${avatarSrc ? `<img class="settle-card__avatar" src="${esc(avatarSrc)}" alt="">` : ''}
            <strong class="settle-card__name">${esc(blk.name)}</strong>
            ${kindBadge}
          </div>
          <div class="settle-card__row">
            <span class="settle-card__label">付出／心態</span>
            <div class="settle-card__pills">${costPills.join('')}</div>
          </div>
          <div class="settle-card__row">
            <span class="settle-card__label">獲得成效</span>
            <div class="settle-card__pills">${gainPills.join('')}</div>
          </div>
        </div>
      `;
    });

    const r1BannerHtml =
      num(run?.turn, 1) === 1
        ? `<div class="settle-tut-banner">💡 每個方塊的付出與回報都在這裡兌現——「💛 熱愛」領域成長更快、「🌧️ 排斥」領域更耗心態。看完本回合收穫後，按下方推進到 6.5 歲！</div>`
        : '';

    listEl.innerHTML = `${r1BannerHtml}${cardsHtml.join('')}`;
    const cardEls = Array.from(listEl.querySelectorAll('.settle-card'));

    const finishRevealAll = () => {
      if (settleTimer) {
        clearInterval(settleTimer);
        settleTimer = null;
      }
      cardEls.forEach((el) => el.classList.add('is-revealed'));
      if (progEl) progEl.textContent = `✓ 全部 ${blocks.length} 個方塊已結算完畢！`;
      if (sumEl) {
        const overworkTxt = evaluation.overworkDebuff
          ? '⚠️ 本回合未放休養方塊：觸發過勞，下回合額外鎖死 4 格'
          : '✅ 本回合有適當休養，未過勞';
        sumEl.hidden = false;
        sumEl.innerHTML = `
          <div class="turn-settle-summary__status">${overworkTxt}</div>
          <div class="turn-settle-summary__stats">
            <span>❤️ 健康 <strong>${Math.round(num(run?.health))}</strong></span>
            <span>⚡ 精力 <strong>${Math.round(num(run?.energy))}</strong></span>
            <span>😊 心態 <strong>${Math.round(num(run?.mood))}</strong></span>
            <span>💰 金錢 <strong>$${Math.round(num(run?.money)).toLocaleString('en-US')}</strong></span>
          </div>
        `;
      }
      if (btnSkip) btnSkip.hidden = true;
      if (btnCont) {
        btnCont.disabled = false;
        btnCont.textContent = '繼續進入本回合事件 →';
      }
    };

    if (sumEl) sumEl.hidden = true;
    if (btnSkip) btnSkip.hidden = false;
    if (btnCont) {
      btnCont.disabled = true;
      btnCont.textContent = `結算中（0 / ${blocks.length}）…`;
    }

    let revealed = 0;
    const revealNext = () => {
      if (revealed >= cardEls.length) {
        finishRevealAll();
        return;
      }
      const cur = cardEls[revealed];
      cur.classList.add('is-revealed');
      cur.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      revealed += 1;
      if (progEl) progEl.textContent = `正在逐格結算：第 ${revealed} / ${cardEls.length} 個方塊…`;
      if (btnCont) btnCont.textContent = `結算中（${revealed} / ${cardEls.length}）…`;
      if (revealed >= cardEls.length) {
        setTimeout(finishRevealAll, 240);
      }
    };

    if (btnSkip) {
      btnSkip.onclick = () => finishRevealAll();
    }
    if (btnCont) {
      btnCont.onclick = () => {
        if (settleTimer) {
          clearInterval(settleTimer);
          settleTimer = null;
        }
        modal.hidden = true;
        if (typeof onDone === 'function') onDone();
      };
    }

    modal.hidden = false;
    revealNext();
    if (cardEls.length > 1) {
      settleTimer = setInterval(revealNext, 420);
    }
  }

  /* ================================================================== */
  /* 7. 6.5 歲第 2 回合「小學同班同學初遇」專屬事件卡                        */
  /* ================================================================== */
  function openClassmateIntroModal(newlyMetList, onDone) {
    const modal = document.getElementById('modal-classmate-intro');
    const body = document.getElementById('classmate-intro-body');
    const btnOk = document.getElementById('btn-classmate-intro-ok');
    if (!modal || !body || !Array.isArray(newlyMetList) || newlyMetList.length === 0) {
      if (typeof onDone === 'function') onDone();
      return;
    }

    const cards = newlyMetList
      .map((n) => {
        const src = resolveNpcAvatar(n);
        return `
          <div class="classmate-card">
            ${src ? `<img class="classmate-card__avatar" src="${esc(src)}" alt="${esc(n.name)}">` : ''}
            <div>
              <div class="classmate-card__name">${esc(n.name)}</div>
              <div class="classmate-card__meta">小學同班同學 · 日後去向：${esc(n.work || '各有天涯')}</div>
            </div>
          </div>
        `;
      })
      .join('');

    const namesTxt = newlyMetList.map((n) => n.name).join('、');
    body.innerHTML = `
      <div class="classmate-hero">
        <img class="classmate-hero__bg" src="./assets/game/backgrounds/scenes/bg_scene_primary_classroom.png" alt="小學教室">
        <div class="classmate-hero__caption">6.5 歲 · 小學新學期</div>
      </div>
      <p class="classmate-desc">
        開學半年過去，你在課堂分組與操場放學路上，漸漸和同班同學 <strong>${esc(namesTxt)}</strong> 熟絡起來！
      </p>
      <div class="classmate-grid">${cards}</div>
      <div class="classmate-tip-box">
        <strong>💡 解鎖「聯絡簿」與「親友陪伴方塊」：</strong>
        <ul>
          <li>以後隨時可以點擊房間的 <strong>「電話簿」</strong> 聯絡他們、查看好感與專屬人生劇情。</li>
          <li>在時間背包的 <strong>「👥 親友」</strong> 分頁中，可以把同班同學方塊拖到活動方塊旁的<strong>同色插頭</strong>處接通光橋，獲得雙倍成長並培養深厚情誼！</li>
        </ul>
      </div>
    `;

    if (btnOk) {
      btnOk.onclick = () => {
        modal.hidden = true;
        if (typeof onDone === 'function') onDone();
      };
    }
    modal.hidden = false;
  }

  return {
    initTitleScreen,
    openTitleScreen,
    closeTitleScreen,
    syncTitleScreen,
    showNewlyMetNpcsBanner,
    initRoomPlayerWalker,
    renderRoomPlayer,
    walkPlayerToObject,
    renderRoomGoalNote,
    createBackpackPointerDnd,
    openTurnSettleAnimation,
    openClassmateIntroModal,
  };
}
