/**
 * ui_room_life.js — Batch E 活著的房間 UI：四季粒子光影、親友訪客氣泡、成就陳列架、9 項覺醒特質與地緣衝突危機
 */

const esc = (s) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

export function createRoomLifeUI({ getState, gameData, actions, helpers }) {
  const { openModal, closeModal, showToast, renderAll } = helpers;
  let activeQuoteVisitorId = null;

  function renderSeasonAndDecorInRoom() {
    const { meta } = getState();
    const summary = actions.getRoomLifeSummary();
    if (!summary) return;

    // 1. HUD 季節徽章
    const seasonBadge = document.getElementById('hud-season-badge');
    if (seasonBadge && summary.season) {
      seasonBadge.textContent = summary.season.badge || summary.season.name;
      seasonBadge.title = summary.season.ambientText || '';
    }

    // 2. 四季光影與輕量粒子層
    const layer = document.getElementById('room-season-layer');
    if (layer && summary.season) {
      layer.style.background = summary.season.tint || 'transparent';
      layer.dataset.season = summary.season.id || 'spring';
      const particlesOn = meta?.uiPrefs?.particlesEnabled !== false;
      if (!particlesOn) {
        layer.innerHTML = '';
      } else if (layer.dataset.renderedSeason !== summary.season.id) {
        layer.dataset.renderedSeason = summary.season.id;
        const ch = summary.season.particleChar || '✦';
        const color = summary.season.particleColor || '#ffd54f';
        const flakes = Array.from({ length: 14 }, (_, i) => {
          const left = ((i * 7.3 + 4) % 94).toFixed(1);
          const delay = ((i * 0.65) % 6).toFixed(2);
          const dur = (6 + (i % 4) * 1.8).toFixed(1);
          return `<span class="season-particle" style="left:${left}%;animation-delay:${delay}s;animation-duration:${dur}s;color:${esc(color)}">${esc(ch)}</span>`;
        }).join('');
        layer.innerHTML = flakes;
      }
    }

    // 3. 房間牆面成就陳列架徽章
    const wall = document.getElementById('room-decor-wall');
    if (wall) {
      const equipped = (summary.decorList || []).filter((d) => d.equipped);
      const expSum = typeof actions.getExpeditionSummary === 'function' ? actions.getExpeditionSummary() : null;
      const equippedRelics = (expSum?.relics || []).filter((r) => r.equipped);
      if (equipped.length === 0 && equippedRelics.length === 0) {
        wall.innerHTML = '';
        wall.hidden = true;
      } else {
        wall.hidden = false;
        const decorHtml = equipped
          .map(
            (d) => `
          <button class="room-decor-chip" type="button" data-open-decor="1" title="${esc(d.name)}：${esc(d.desc)}">
            ${esc(d.badge || d.name)}
          </button>
        `
          )
          .join('');
        const relicHtml = equippedRelics
          .map(
            (r) => `
          <button class="room-relic-chip" type="button" data-open-relic-shelf="1" title="【${esc(r.abilityName)}】${esc(r.name)}：${esc(r.shortRule)}">
            <img src="./${esc(r.icon)}" alt="${esc(r.name)}">
            <span>${esc(r.abilityName)}</span>
          </button>
        `
          )
          .join('');
        wall.innerHTML = decorHtml + relicHtml;
        wall.querySelectorAll('[data-open-decor]').forEach((btn) => {
          btn.addEventListener('click', () => openRoomDecorModal());
        });
        wall.querySelectorAll('[data-open-relic-shelf]').forEach((btn) => {
          btn.addEventListener('click', () => openModal('expedition'));
        });
      }
    }

    // 4. 房間親友／配偶／子女訪客立繪與點擊氣泡
    renderRoomVisitors(summary.visitors || []);
  }

  function renderRoomVisitors(visitors) {
    const wrap = document.getElementById('room-visitors-layer');
    if (!wrap) return;
    if (!Array.isArray(visitors) || visitors.length === 0) {
      wrap.innerHTML = '';
      wrap.hidden = true;
      return;
    }
    wrap.hidden = false;
    wrap.innerHTML = visitors
      .map((v) => {
        const showBubble = activeQuoteVisitorId === v.id;
        const avatarHtml = v.portrait
          ? `<img class="room-visitor__img" src="${esc(v.portrait)}" alt="${esc(v.name)}" />`
          : `<span class="room-visitor__avatar-fallback">${v.kind === 'child' ? '🧒' : '👤'}</span>`;
        return `
          <div class="room-visitor ${v.clickedThisTurn ? 'is-interacted' : ''}">
            ${
              showBubble
                ? `<div class="room-visitor__bubble"><strong>${esc(v.name)}：</strong>${esc(v.quote)}</div>`
                : ''
            }
            <button class="room-visitor__btn" type="button" data-visitor-id="${esc(v.id)}" title="點擊與 ${esc(v.name)} 互動（${esc(v.roleLabel)}）">
              ${avatarHtml}
              <span class="room-visitor__tag">${esc(v.roleLabel)} · ${esc(v.name)}${v.clickedThisTurn ? ' ✓' : ' 💬'}</span>
            </button>
          </div>
        `;
      })
      .join('');

    wrap.querySelectorAll('[data-visitor-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const vid = btn.dataset.visitorId;
        const res = actions.interactVisitor(vid);
        if (res?.ok) {
          activeQuoteVisitorId = vid;
          if (!res.alreadyClicked && res.gainText) {
            showToast(`與 ${res.visitor.name} 寒暄互動：${res.gainText}`, 'gold');
          }
          renderAll();
        }
      });
    });
  }

  function openRoomDecorModal() {
    renderRoomDecorModal();
    openModal('room-decor');
  }

  function renderRoomDecorModal() {
    const body = document.getElementById('room-decor-modal-body');
    if (!body) return;
    const { meta } = getState();
    const summary = actions.getRoomLifeSummary();
    const particlesOn = meta?.uiPrefs?.particlesEnabled !== false;

    const cards = (summary.decorList || [])
      .map(
        (d) => `
      <div class="decor-card ${d.unlocked ? 'is-unlocked' : 'is-locked'} ${d.equipped ? 'is-equipped' : ''}">
        <div class="decor-card__head">
          <strong>${esc(d.badge || d.name)}</strong>
          <span class="px-badge ${d.equipped ? 'px-badge--gold' : ''}">${d.equipped ? '展示中' : d.unlocked ? '已解鎖' : '未解鎖'}</span>
        </div>
        <div class="decor-card__name">${esc(d.name)}</div>
        <p class="decor-card__desc">${esc(d.unlocked ? d.desc : `解鎖條件：${d.unlockConditionText}`)}</p>
        <div class="decor-card__foot">
          <span class="decor-card__bonus">每回合 心態 +${d.bonuses?.mood || 0} / 精力 +${d.bonuses?.energy || 0}</span>
          ${
            d.unlocked
              ? `<button class="px-btn px-btn--tiny ${d.equipped ? '' : 'px-btn--gold'}" type="button" data-toggle-decor="${esc(d.id)}">
                  ${d.equipped ? '卸下' : '擺上展示架'}
                </button>`
              : '<button class="px-btn px-btn--tiny" type="button" disabled>未達門檻</button>'
          }
        </div>
      </div>
    `
      )
      .join('');

    body.innerHTML = `
      <div class="decor-summary-bar">
        <div>
          <strong>${esc(summary.season?.badge || '春季')}</strong> · ${esc(summary.season?.ambientText || '')}
          <div class="decor-summary-sub">已解鎖陳列品 ${summary.unlockedCount} / ${(summary.decorList || []).length} · 當前總被動加成：心態 +${summary.bonuses.mood}、精力 +${summary.bonuses.energy}（總上限 +${summary.bonuses.cap}）</div>
        </div>
        <button class="px-btn px-btn--small" type="button" id="btn-toggle-season-fx">
          ${particlesOn ? '✨ 四季粒子：開啟' : '🌙 四季粒子：關閉'}
        </button>
      </div>
      <div class="decor-grid">${cards}</div>
    `;

    body.querySelector('#btn-toggle-season-fx')?.addEventListener('click', () => {
      actions.setUiPref('particlesEnabled', !particlesOn);
      renderRoomDecorModal();
      renderSeasonAndDecorInRoom();
    });
    body.querySelectorAll('[data-toggle-decor]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const res = actions.toggleRoomDecor(btn.dataset.toggleDecor);
        if (res?.ok) {
          showToast(res.equipped ? `已展示「${res.item.name}」於房間牆面！` : `已收起「${res.item.name}」。`, 'gold');
          renderRoomDecorModal();
          renderSeasonAndDecorInRoom();
        }
      });
    });
  }

  /* ---------------------------------------------------------------- */
  /* 9 項動態覺醒特質面板（嵌入鏡子面板）                                */
  /* ---------------------------------------------------------------- */

  function buildAwakenedTraitsHtml() {
    const summary = actions.getAwakenedTraitsSummary();
    if (!summary) return '';
    const items = (summary.traits || [])
      .map(
        (t) => `
      <div class="awakened-trait-card ${t.unlocked ? 'is-unlocked' : 'is-locked'}">
        <img class="awakened-trait-card__icon" src="./${esc(t.icon)}" alt="${esc(t.name)}" />
        <div class="awakened-trait-card__info">
          <div class="awakened-trait-card__head">
            <strong>${esc(t.name)}</strong>
            <span class="px-badge ${t.unlocked ? 'px-badge--gold' : ''}">${t.unlocked ? '已覺醒' : '未覺醒'}</span>
          </div>
          <div class="awakened-trait-card__desc">${esc(t.unlocked ? t.desc : `條件：${t.conditionText}`)}</div>
        </div>
      </div>
    `
      )
      .join('');
    return `
      <section class="mirror-awakened-section">
        <div class="mirror-awakened-head">
          <h4>⚡ 動態覺醒特質（${summary.unlockedCount} / ${summary.totalCount}）</h4>
          <span class="mirror-awakened-sub">單局達成人生里程碑自動覺醒，提供跨系統永久被動增益</span>
        </div>
        <div class="awakened-trait-grid">${items}</div>
      </section>
    `;
  }

  /* ---------------------------------------------------------------- */
  /* 地緣衝突世界線危機彈窗（evt_world_war_outbreak.png）                */
  /* ---------------------------------------------------------------- */

  function checkAndOpenGeopoliticalCrisis() {
    const { run } = getState();
    const cfg = gameData?.livingRoomAndPerks?.geopoliticalCrisis;
    if (!run?.geopoliticalCrisis?.pendingModal || !cfg) return false;
    const body = document.getElementById('geo-crisis-modal-body');
    if (!body) return false;

    const shockTags = Object.entries(cfg.marketShock || {})
      .map(([k, v]) => {
        const pct = Math.round(Number(v) * 100);
        const labelMap = { mkt_compute: '算力科技', mkt_finance: '金融資本', mkt_biotech: '生技能源', mkt_culture: '人文星際' };
        return `<span class="px-badge ${pct >= 0 ? 'px-badge--green' : 'px-badge--red'}">${labelMap[k] || k} ${pct >= 0 ? '+' : ''}${pct}%</span>`;
      })
      .join('');

    const choicesHtml = (cfg.choices || [])
      .map(
        (c) => `
      <button class="px-btn geo-crisis-choice-btn" type="button" data-geo-choice="${esc(c.id)}">
        ${esc(c.label)}
      </button>
    `
      )
      .join('');

    body.innerHTML = `
      <div class="geo-crisis-visual">
        <img class="geo-crisis-cg" src="./${esc(cfg.cg)}" alt="${esc(cfg.title)}" />
      </div>
      <h4 class="geo-crisis-title">${esc(cfg.title)}</h4>
      <p class="geo-crisis-desc">${esc(cfg.desc)}</p>
      <div class="geo-crisis-shocks">首波市場衝擊：${shockTags}</div>
      <div class="geo-crisis-choices">${choicesHtml}</div>
    `;

    body.querySelectorAll('[data-geo-choice]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const res = actions.resolveGeopoliticalCrisis(btn.dataset.geoChoice);
        if (!res?.ok) {
          showToast(res?.reason || '無法執行該選項', 'warning');
          return;
        }
        closeModal('geo-crisis');
        showToast(res.resultText, 'gold');
        renderAll();
      });
    });

    openModal('geo-crisis');
    return true;
  }

  return {
    renderSeasonAndDecorInRoom,
    openRoomDecorModal,
    renderRoomDecorModal,
    buildAwakenedTraitsHtml,
    checkAndOpenGeopoliticalCrisis,
  };
}
