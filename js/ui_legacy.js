/**
 * ui_legacy.js — Batch D：34 張結局 CG 圖鑑燈箱、人生編年史 SVG/PNG 匯出與 NG+ 輪迴起點構築彈窗
 *
 * 獨立 ES6 模組，避免膨脹 ui_room.js。
 */

import { playSfx } from './audio.js';

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function fmtMoney(n) {
  const v = Math.round(Number(n) || 0);
  if (v >= 1e8) return `$${(v / 1e8).toFixed(2)}億`;
  if (v >= 1e4) return `$${(v / 1e4).toFixed(1)}萬`;
  return `$${v.toLocaleString('en-US')}`;
}

const ORIGIN_PREF_OPTIONS = [
  ['', '⚖️ 均衡不設'],
  ['study', '📚 學習'],
  ['work', '💼 工作'],
  ['art', '🎨 藝術'],
  ['social', '💬 社交'],
];

let galleryFilter = 'all';
let originDraft = {
  originId: 'origin_classic',
  challengeIds: [],
  narrativeMode: false,
  preferences: { love: null, dislike: null },
};

export function openCgLightbox({ cg, title, desc, hint, unlocked }) {
  let box = document.getElementById('modal-cg-lightbox');
  if (!box) {
    box = document.createElement('div');
    box.id = 'modal-cg-lightbox';
    box.className = 'modal';
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-modal', 'true');
    box.innerHTML = `
      <div class="modal__backdrop" data-close-lightbox="1"></div>
      <div class="modal__panel modal__panel--wide pixel-frame cg-lightbox-panel">
        <header class="modal__head">
          <h2 id="cg-lightbox-title" class="modal__title"></h2>
          <button class="px-btn px-btn--icon" type="button" data-close-lightbox="1" aria-label="關閉圖鑑檢視">×</button>
        </header>
        <div id="cg-lightbox-body" class="modal__body"></div>
      </div>
    `;
    document.body.appendChild(box);
    box.addEventListener('click', (e) => {
      if (e.target && e.target.closest('[data-close-lightbox]')) {
        box.hidden = true;
      }
    });
  }
  const tEl = box.querySelector('#cg-lightbox-title');
  const bEl = box.querySelector('#cg-lightbox-body');
  if (tEl) tEl.textContent = unlocked ? title : '未解鎖結局記憶';
  if (bEl) {
    bEl.innerHTML = unlocked
      ? `
        <div class="cg-lightbox-img-wrap">
          <img class="cg-lightbox-img" src="${esc(cg)}" alt="${esc(title)}" loading="lazy" decoding="async">
        </div>
        <p class="cg-lightbox-desc">${esc(desc || hint || '')}</p>
      `
      : `
        <div class="cg-lightbox-locked">
          <div style="font-size:34px;margin-bottom:8px;">🔒</div>
          <div style="font-weight:700;margin-bottom:6px;">${esc(title)}</div>
          <p class="muted">解鎖提示：${esc(hint || '於人生旅途中達成特定條件後解鎖此記憶畫面。')}</p>
        </div>
      `;
  }
  box.hidden = false;
  if (unlocked) playSfx('cg_unlock');
}

export function downloadChroniclePng(svgText, filename = 'life-chronicle.png') {
  try {
    const svgBlob = new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(svgBlob);
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = 1200;
      canvas.height = 680;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, 1200, 680);
      URL.revokeObjectURL(url);
      canvas.toBlob((pngBlob) => {
        if (!pngBlob) return;
        const pUrl = URL.createObjectURL(pngBlob);
        const a = document.createElement('a');
        a.href = pUrl;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(pUrl), 1200);
      }, 'image/png');
    };
    img.onerror = () => URL.revokeObjectURL(url);
    img.src = url;
    return true;
  } catch (err) {
    console.warn('[ui_legacy] 匯出編年史 PNG 失敗：', err);
    return false;
  }
}

/* ------------------------------------------------------------------ */
/* 記憶室分頁：34 張結局 CG 圖鑑與歷世編年史典藏館                         */
/* ------------------------------------------------------------------ */

export function renderEndingGalleryInObserver({ container, heroHtml, actions, openOriginModal }) {
  if (!container || typeof actions.getEndingGallerySummary !== 'function') return;
  const gallery = actions.getEndingGallerySummary();
  const originSummary = typeof actions.getOriginAndChallengeSummary === 'function'
    ? actions.getOriginAndChallengeSummary()
    : { karmaPoints: 0 };

  const allTotal = Number(gallery.totalAllCgs) || gallery.totalCgs;
  const allUnlocked = Number(gallery.unlockedAllCgCount) || gallery.unlockedCgCount;
  const allPct = allTotal > 0 ? Math.min(100, Math.round((allUnlocked / allTotal) * 100)) : 0;
  const loverCgs = Array.isArray(gallery.loverFinaleCgs) ? gallery.loverFinaleCgs : [];
  const friendCgs = Array.isArray(gallery.friendFinaleCgs) ? gallery.friendFinaleCgs : [];
  const goldenArcCgs = Array.isArray(gallery.goldenArcCgs) ? gallery.goldenArcCgs : [];
  const storyLifeCgs = [
    ...(Array.isArray(gallery.prologueFamilyCgs) ? gallery.prologueFamilyCgs : []),
    ...(Array.isArray(gallery.worldLifeCgs) ? gallery.worldLifeCgs : []),
  ];
  const everyCgList = Array.isArray(gallery.allMemoryCgs) && gallery.allMemoryCgs.length > 0
    ? gallery.allMemoryCgs
    : [...gallery.themeCgs, ...gallery.goldenCgs];

  const getFilteredItems = () => {
    if (galleryFilter === 'theme') return gallery.themeCgs;
    if (galleryFilter === 'golden') return gallery.goldenCgs;
    if (galleryFilter === 'lover') return loverCgs;
    if (galleryFilter === 'friend') return friendCgs;
    if (galleryFilter === 'golden_arc') return goldenArcCgs;
    if (galleryFilter === 'story_life') return storyLifeCgs;
    if (galleryFilter === 'every_cg') return everyCgList;
    return [...gallery.themeCgs, ...gallery.goldenCgs];
  };

  const filterBar = `
    <div class="gallery-toolbar">
      <div class="gallery-toolbar__stats">
        <span>🖼️ 全回憶 CG 收集：<strong>${allUnlocked} / ${allTotal}</strong> (${allPct}%)</span>
        <span>🎬 結局 CG：<strong>${gallery.unlockedCgCount} / ${gallery.totalCgs}</strong></span>
        <span>🏆 結局解鎖：<strong>${gallery.unlockedEndingsCount} / ${gallery.totalEndings}</strong></span>
        <span class="px-tag px-tag--gold">✨ 輪迴記憶點：${originSummary.karmaPoints}</span>
      </div>
      <div class="gallery-progress-wrap" role="progressbar" aria-valuenow="${allPct}" aria-valuemin="0" aria-valuemax="100" aria-label="全回憶 CG 收集進度">
        <div class="gallery-progress-track">
          <div class="gallery-progress-fill" style="width:${allPct}%;"></div>
        </div>
      </div>
      <div class="gallery-filter-row">
        <button class="px-btn px-btn--tiny ${galleryFilter === 'all' ? 'is-active' : ''}" type="button" data-gal-filter="all">全部結局 (${gallery.totalCgs})</button>
        <button class="px-btn px-btn--tiny ${galleryFilter === 'theme' ? 'is-active' : ''}" type="button" data-gal-filter="theme">主題結局 (${gallery.themeCgs.length})</button>
        <button class="px-btn px-btn--tiny ${galleryFilter === 'golden' ? 'is-active' : ''}" type="button" data-gal-filter="golden">金色 NPC 羈絆 (${gallery.goldenCgs.length})</button>
        ${loverCgs.length > 0 ? `<button class="px-btn px-btn--tiny ${galleryFilter === 'lover' ? 'is-active' : ''}" type="button" data-gal-filter="lover">💘 戀人終章 (${loverCgs.length})</button>` : ''}
        ${friendCgs.length > 0 ? `<button class="px-btn px-btn--tiny ${galleryFilter === 'friend' ? 'is-active' : ''}" type="button" data-gal-filter="friend">🤝 摯友終章 (${friendCgs.length})</button>` : ''}
        ${goldenArcCgs.length > 0 ? `<button class="px-btn px-btn--tiny ${galleryFilter === 'golden_arc' ? 'is-active' : ''}" type="button" data-gal-filter="golden_arc">✨ 金色轉折 (${goldenArcCgs.length})</button>` : ''}
        ${storyLifeCgs.length > 0 ? `<button class="px-btn px-btn--tiny ${galleryFilter === 'story_life' ? 'is-active' : ''}" type="button" data-gal-filter="story_life">🏡 序章與日常 (${storyLifeCgs.length})</button>` : ''}
        ${everyCgList.length > gallery.totalCgs ? `<button class="px-btn px-btn--tiny ${galleryFilter === 'every_cg' ? 'is-active' : ''}" type="button" data-gal-filter="every_cg">🌟 全圖鑑總覽 (${everyCgList.length})</button>` : ''}
        <button class="px-btn px-btn--tiny ${galleryFilter === 'hall' ? 'is-active' : ''}" type="button" data-gal-filter="hall">歷世編年史 (${gallery.chronicleHall.length})</button>
        <button id="btn-gal-open-origin" class="px-btn px-btn--tiny px-btn--accent" type="button">🌀 輪迴起點與契約</button>
      </div>
    </div>
  `;

  let bodyHtml = '';
  if (galleryFilter === 'hall') {
    if (gallery.chronicleHall.length === 0) {
      bodyHtml = `<div class="empty-tip">尚未封存任何一世的編年史（完成一局人生結算後將自動收錄於此）。</div>`;
    } else {
      bodyHtml = `<div class="chronicle-hall-grid">${gallery.chronicleHall.map((entry) => `
        <article class="chronicle-hall-card">
          <div class="chronicle-hall-card__head">
            <strong>第 ${entry.runCount} 周目 · ${esc(entry.endingTitle)}</strong>
            <span class="px-tag px-tag--gold">+${entry.karmaEarned || 0} 輪迴點</span>
          </div>
          <div class="chronicle-hall-card__meta">
            終年 ${entry.age} 歲 ｜ 淨資產 ${esc(fmtMoney(entry.netWorth))} ｜ 世俗分 ${(entry.worldlyScore || 0).toLocaleString()}
          </div>
          <div class="chronicle-hall-card__meta">
            伴侶：${esc(entry.spouseName || '獨行未婚')} ｜ 子女：${entry.childrenCount || 0} ｜ 企業：${esc(entry.companyName || '無')}${entry.companyIpo ? ' (IPO)' : ''}
          </div>
        </article>
      `).join('')}</div>`;
    }
  } else {
    const items = getFilteredItems();

    bodyHtml = `<div class="cg-gallery-grid">${items.map((item, idx) => `
      <button type="button" class="cg-card ${item.unlocked ? 'is-unlocked' : 'is-locked'}" data-cg-idx="${idx}">
        <div class="cg-card__thumb">
          ${item.unlocked
            ? `<img src="${esc(item.cg)}" alt="${esc(item.title)}" loading="lazy">`
            : `<div class="cg-card__silhouette"><span>🔒</span><small>未解鎖</small></div>`
          }
        </div>
        <div class="cg-card__info">
          <div class="cg-card__title">${esc(item.title)}</div>
          <div class="cg-card__hint">${esc(item.unlocked ? (item.desc || '點擊放大鑑賞') : item.hint)}</div>
        </div>
      </button>
    `).join('')}</div>`;
  }

  container.innerHTML = `${heroHtml}${filterBar}${bodyHtml}`;

  for (const fb of container.querySelectorAll('[data-gal-filter]')) {
    fb.addEventListener('click', () => {
      galleryFilter = fb.dataset.galFilter;
      renderEndingGalleryInObserver({ container, heroHtml, actions, openOriginModal });
    });
  }
  document.getElementById('btn-gal-open-origin')?.addEventListener('click', () => {
    if (typeof openOriginModal === 'function') openOriginModal(null);
  });

  if (galleryFilter !== 'hall') {
    const items = getFilteredItems();
    for (const card of container.querySelectorAll('[data-cg-idx]')) {
      card.addEventListener('click', () => {
        const item = items[Number(card.dataset.cgIdx)];
        if (item) openCgLightbox(item);
      });
    }
  }
}

/* ------------------------------------------------------------------ */
/* 結局彈窗強化：輪迴點明細、內嵌編年史 SVG 與 PNG 匯出                     */
/* ------------------------------------------------------------------ */

export function enhanceEndingModalWithLegacy({ actions, ending, toast, openOriginModal }) {
  const statsEl = document.getElementById('ending-stats');
  if (!statsEl) return;

  let extraWrap = document.getElementById('ending-legacy-extra');
  if (!extraWrap) {
    extraWrap = document.createElement('div');
    extraWrap.id = 'ending-legacy-extra';
    extraWrap.className = 'ending-legacy-extra';
    statsEl.insertAdjacentElement('afterend', extraWrap);
  }

  const karmaEarned = Number(ending?.karmaEarned) || 0;
  const breakdown = Array.isArray(ending?.karmaBreakdown) ? ending.karmaBreakdown : [];
  const svgText = typeof actions.buildChronicleSvg === 'function' ? actions.buildChronicleSvg(ending) : '';
  const spouseLetter = ending && typeof ending.spouseLetter === 'object' ? ending.spouseLetter : null;

  extraWrap.innerHTML = `
    ${spouseLetter ? `
      <div class="ending-spouse-letter">
        <div class="ending-spouse-letter__head">
          <strong>✉️ 伴侶晚年回顧手寫信 · ${esc(spouseLetter.npcName)}</strong>
          <span>白髮歲月的親筆告白</span>
        </div>
        <div class="ending-spouse-letter__salutation">${esc(spouseLetter.salutation)}</div>
        <p class="ending-spouse-letter__body">${esc(spouseLetter.body)}</p>
        <div class="ending-spouse-letter__sign">—— ${esc(spouseLetter.signature)}</div>
      </div>
    ` : ''}
    <div class="ending-karma-bar">
      <div class="ending-karma-bar__head">
        <span>✨ 本局結算獲得輪迴記憶點：<strong>+${karmaEarned}</strong></span>
        ${ending?.newlyUnlockedCgs?.length > 0 ? `<span class="px-tag px-tag--gold">🖼️ 新解鎖 ${ending.newlyUnlockedCgs.length} 張結局 CG</span>` : ''}
      </div>
      ${breakdown.length > 0 ? `<div class="ending-karma-pills">${breakdown.map((b) => `<span class="px-tag">${esc(b.label)} +${b.points}</span>`).join('')}</div>` : ''}
    </div>
    ${svgText ? `
      <div class="ending-chronicle-box">
        <div class="ending-chronicle-box__head">
          <span>📜 本世人生編年史（淨資產曲線與里程碑）</span>
          <div class="ending-chronicle-box__btns">
            <button id="btn-download-chronicle-png" class="px-btn px-btn--tiny px-btn--accent" type="button">📥 下載編年史海報 (PNG)</button>
            <button id="btn-ending-ng-origin" class="px-btn px-btn--tiny px-btn--gold" type="button">🌀 輪迴起點與挑戰契約 (NG+)</button>
          </div>
        </div>
        <div class="ending-chronicle-svg-wrap">${svgText}</div>
      </div>
    ` : ''}
  `;

  document.getElementById('btn-download-chronicle-png')?.addEventListener('click', () => {
    const ok = downloadChroniclePng(svgText, `life-chronicle-${Date.now()}.png`);
    toast(ok ? '已生成並下載人生編年史海報 (PNG)！' : '編年史匯出失敗。', ok ? 'gold' : 'error');
  });
  document.getElementById('btn-ending-ng-origin')?.addEventListener('click', () => {
    if (typeof openOriginModal === 'function') openOriginModal(ending);
  });
}

/* ------------------------------------------------------------------ */
/* NG+ 輪迴起點與挑戰契約構築彈窗                                        */
/* ------------------------------------------------------------------ */

export function renderOriginModal({ actions, state, pendingEnding, toast, closeModal, refreshMainView, setBgmMood }) {
  const body = document.getElementById('origin-modal-body');
  if (!body || typeof actions.getOriginAndChallengeSummary !== 'function') return;

  const summary = actions.getOriginAndChallengeSummary();
  const nextRunNo = (summary.runCount || 1) + 1;

  // 確保目前選中的出身已解鎖，否則退回經典起點
  const selectedOrigin = summary.origins.find((o) => o.id === originDraft.originId && o.unlocked) || summary.origins[0];
  originDraft.originId = selectedOrigin?.id || 'origin_classic';

  let totalKarmaMult = Number(selectedOrigin?.effects?.karmaMult) || 1;
  if (originDraft.narrativeMode) {
    originDraft.challengeIds = [];
    totalKarmaMult *= 0.5;
  } else {
    for (const cid of originDraft.challengeIds) {
      const ch = summary.challenges.find((c) => c.id === cid);
      if (ch) totalKarmaMult *= Number(ch.karmaMult) || 1;
    }
  }

  const originsHtml = summary.origins.map((o) => {
    const isSelected = originDraft.originId === o.id;
    return `
      <div class="origin-card ${isSelected ? 'is-selected' : ''} ${o.unlocked ? '' : 'is-locked'}">
        <div class="origin-card__head">
          <strong>${esc(o.name)}</strong>
          <span class="px-tag ${o.unlocked ? 'px-tag--gold' : ''}">${esc(o.badge)}</span>
        </div>
        <p class="origin-card__desc">${esc(o.desc)}</p>
        <div class="origin-card__foot">
          ${o.unlocked
            ? `<button type="button" class="px-btn px-btn--tiny ${isSelected ? 'px-btn--primary' : ''}" data-select-origin="${esc(o.id)}">${isSelected ? '✓ 已選用此起點' : '選用此起點'}</button>`
            : `<button type="button" class="px-btn px-btn--tiny px-btn--gold" data-unlock-origin="${esc(o.id)}" ${o.affordable ? '' : 'disabled'}>✨ 花費 ${o.karmaCost} 點永久解鎖</button>`
          }
        </div>
      </div>
    `;
  }).join('');

  const challengesHtml = summary.challenges.map((c) => {
    const checked = originDraft.challengeIds.includes(c.id);
    return `
      <label class="challenge-card ${checked ? 'is-selected' : ''}">
        <input type="checkbox" data-toggle-challenge="${esc(c.id)}" ${checked ? 'checked' : ''}>
        <div class="challenge-card__body">
          <div class="challenge-card__head">
            <strong>${esc(c.name)}</strong>
            <span class="px-tag px-tag--gold">${esc(c.badge)}</span>
            ${c.completed ? '<span class="px-tag">✓ 曾通關</span>' : ''}
          </div>
          <div class="challenge-card__desc">${esc(c.desc)}</div>
        </div>
      </label>
    `;
  }).join('');

  body.innerHTML = `
    <div class="origin-karma-banner">
      <div>✨ 目前可用輪迴記憶點：<strong>${summary.karmaPoints} 點</strong></div>
      <div>預估下一世輪迴倍率：<strong>×${totalKarmaMult.toFixed(2)}</strong>（${originDraft.narrativeMode ? '漫遊敘事模式' : `已簽署 ${originDraft.challengeIds.length} 項挑戰契約`}）</div>
    </div>
    <div class="panel-subtitle">一、選擇下一世出生家境（5 種起點，一次解鎖永久保有）</div>
    <div class="origin-grid">${originsHtml}</div>
    <div class="panel-subtitle">二、敘事難度模式（漫遊敘事模式與挑戰契約互斥）</div>
    <label class="challenge-card narrative-mode-card ${originDraft.narrativeMode ? 'is-selected' : ''}">
      <input type="checkbox" id="chk-origin-narrative-mode" ${originDraft.narrativeMode ? 'checked' : ''}>
      <div class="challenge-card__body">
        <div class="challenge-card__head">
          <strong>🌿 漫遊敘事模式（Story / Relaxed Mode）</strong>
          <span class="px-tag">輪迴點 ×0.5 · 全 CG 與 18 結局照常解鎖</span>
        </div>
        <div class="challenge-card__desc">關閉過勞稅懲罰、父母線修復死線放寬至 40 歲、死劫與關鍵檢定難度統一 -3；適合想專注劇情、角色羈絆與結局收集的玩家。</div>
      </div>
    </label>
    <div class="panel-subtitle">三、本世偏好（選填：選 1 項最熱愛與 1 項最排斥）</div>
    <div class="onboard-form-row" style="margin:6px 0 12px;flex-direction:column;gap:8px;">
      <div class="onboard-gender-group">
        <span class="onboard-gender-lbl">💛 最熱愛（該領域心態 +2、技能成長 +10%）</span>
        <div class="onboard-gender-btns">
          ${ORIGIN_PREF_OPTIONS.map(([k, lbl]) => {
            const curLove = originDraft.preferences?.love || '';
            return `<button type="button" class="px-btn px-btn--tiny ${curLove === k ? 'px-btn--gold' : ''}" data-origin-love="${k}">${lbl}</button>`;
          }).join('')}
        </div>
      </div>
      <div class="onboard-gender-group">
        <span class="onboard-gender-lbl">🌧️ 最排斥（該領域心態 -6、正心態回復減半；漫遊模式豁免）</span>
        <div class="onboard-gender-btns">
          ${ORIGIN_PREF_OPTIONS.map(([k, lbl]) => {
            const curLove = originDraft.preferences?.love || '';
            const curDislike = originDraft.preferences?.dislike || '';
            return `<button type="button" class="px-btn px-btn--tiny ${curDislike === k ? 'px-btn--primary' : ''}" data-origin-dislike="${k}" ${k && k === curLove ? 'disabled' : ''}>${lbl}</button>`;
          }).join('')}
        </div>
      </div>
    </div>
    <div class="panel-subtitle">四、勾選挑戰契約（可疊加，活至 80 歲即可領取通關大獎與倍率）</div>
    <div class="challenge-grid">${challengesHtml}</div>
    <div class="origin-launch-bar">
      <button id="btn-launch-ng-run" class="px-btn px-btn--primary" type="button">
        🌀 帶著所選起點與契約・開啟第 ${nextRunNo} 周目
      </button>
    </div>
  `;

  for (const btn of body.querySelectorAll('[data-origin-love]')) {
    btn.addEventListener('click', () => {
      const val = btn.dataset.originLove || null;
      if (!originDraft.preferences) originDraft.preferences = { love: null, dislike: null };
      originDraft.preferences.love = val;
      if (val && originDraft.preferences.dislike === val) originDraft.preferences.dislike = null;
      renderOriginModal({ actions, state, pendingEnding, toast, closeModal, refreshMainView, setBgmMood });
    });
  }
  for (const btn of body.querySelectorAll('[data-origin-dislike]')) {
    btn.addEventListener('click', () => {
      const val = btn.dataset.originDislike || null;
      if (!originDraft.preferences) originDraft.preferences = { love: null, dislike: null };
      if (val && originDraft.preferences.love === val) return;
      originDraft.preferences.dislike = val;
      renderOriginModal({ actions, state, pendingEnding, toast, closeModal, refreshMainView, setBgmMood });
    });
  }

  for (const btn of body.querySelectorAll('[data-select-origin]')) {
    btn.addEventListener('click', () => {
      originDraft.originId = btn.dataset.selectOrigin;
      renderOriginModal({ actions, state, pendingEnding, toast, closeModal, refreshMainView, setBgmMood });
    });
  }
  for (const btn of body.querySelectorAll('[data-unlock-origin]')) {
    btn.addEventListener('click', () => {
      const res = actions.unlockOriginWithKarma(btn.dataset.unlockOrigin);
      if (!res.ok) { toast(res.reason, 'error'); return; }
      originDraft.originId = btn.dataset.unlockOrigin;
      toast(`已永久解鎖輪迴起點「${res.origin.name}」！`, 'gold');
      renderOriginModal({ actions, state, pendingEnding, toast, closeModal, refreshMainView, setBgmMood });
    });
  }
  for (const chk of body.querySelectorAll('[data-toggle-challenge]')) {
    chk.addEventListener('change', () => {
      const cid = chk.dataset.toggleChallenge;
      if (chk.checked) {
        originDraft.narrativeMode = false;
        if (!originDraft.challengeIds.includes(cid)) originDraft.challengeIds.push(cid);
      } else {
        originDraft.challengeIds = originDraft.challengeIds.filter((id) => id !== cid);
      }
      renderOriginModal({ actions, state, pendingEnding, toast, closeModal, refreshMainView, setBgmMood });
    });
  }
  document.getElementById('chk-origin-narrative-mode')?.addEventListener('change', (e) => {
    originDraft.narrativeMode = Boolean(e.target.checked);
    if (originDraft.narrativeMode) originDraft.challengeIds = [];
    renderOriginModal({ actions, state, pendingEnding, toast, closeModal, refreshMainView, setBgmMood });
  });

  document.getElementById('btn-launch-ng-run')?.addEventListener('click', () => {
    const cfg = {
      originId: originDraft.originId,
      challengeIds: originDraft.narrativeMode ? [] : originDraft.challengeIds.slice(),
      narrativeMode: Boolean(originDraft.narrativeMode),
      preferences: {
        love: originDraft.preferences?.love || null,
        dislike: originDraft.preferences?.dislike || null,
      },
    };
    actions.startNextRun(pendingEnding || undefined, cfg);
    closeModal('origin', true);
    closeModal('ending', true);
    closeModal('observer', true);
    if (typeof setBgmMood === 'function') setBgmMood('daily');
    refreshMainView();
    toast(
      cfg.narrativeMode
        ? `第 ${nextRunNo} 周目啟程！已啟用「漫遊敘事模式」。`
        : `第 ${nextRunNo} 周目啟程！輪迴起點與 ${cfg.challengeIds.length} 項挑戰契約已生效。`,
      'gold'
    );
  });
}
