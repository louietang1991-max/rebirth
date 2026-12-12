/**
 * ui_backpack_presets.js — Batch E 時間背包 3 組陣型記憶槽、全域快捷鍵總線與響應式頂欄抽屜
 */

const esc = (s) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

export function createBackpackPresetsAndShortcutsUI({ getState, actions, helpers }) {
  const { openModal, closeModal, showToast, renderBackpack, openBackpack, openVenture, openFamily, openPhone, openObserver, openSaveLoad, openRoomDecor, openOnboarding, castQuickUltimate } = helpers;

  function renderPresetBar() {
    const bar = document.getElementById('backpack-preset-bar');
    if (!bar) return;
    const { run } = getState();
    const presets = Array.isArray(run?.backpackPresets) ? run.backpackPresets : [null, null, null];

    bar.innerHTML = `
      <span class="bp-preset-bar__lbl" title="陣型會跨周目自動保留">📋 跨周目陣型：</span>
      <div class="bp-preset-slots">
        ${[0, 1, 2]
          .map((idx) => {
            const p = presets[idx];
            const count = Array.isArray(p?.blocks) ? p.blocks.length : 0;
            return `
              <div class="bp-preset-slot ${p ? 'has-data' : ''}">
                <button class="px-btn px-btn--tiny" type="button" data-preset-save="${idx}" title="將目前背包排法存入跨周目陣型 ${idx + 1}">💾 存${idx + 1}</button>
                <button class="px-btn px-btn--tiny ${p ? 'px-btn--gold' : ''}" type="button" data-preset-apply="${idx}" ${p ? '' : 'disabled'} title="${p ? `套用「${esc(p.name)}」（${count} 塊）` : '尚未儲存陣型'}">
                  ▶ ${p ? `${esc(p.name)}(${count})` : `空槽${idx + 1}`}
                </button>
                ${
                  p
                    ? `<button class="px-btn px-btn--tiny" type="button" data-preset-clear="${idx}" title="清除陣型 ${idx + 1}">✕</button>`
                    : ''
                }
              </div>
            `;
          })
          .join('')}
        <div class="bp-preset-templates" aria-label="推薦陣型一鍵範本">
          <button class="px-btn px-btn--tiny" type="button" data-preset-tpl="focus_growth" title="依最高主修技能自動配置衝刺排程">🎯 主修衝刺</button>
          <button class="px-btn px-btn--tiny" type="button" data-preset-tpl="wellness_recovery" title="一鍵排入睡眠、運動與放鬆回血">💚 養生回血</button>
          <button class="px-btn px-btn--tiny" type="button" data-preset-tpl="social_romance" title="一鍵排入高好感伴侶／NPC 與社交方塊">💞 社交約會</button>
        </div>
      </div>
    `;

    bar.querySelectorAll('[data-preset-save]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.presetSave);
        const res = actions.saveBackpackPreset(idx, `陣型 ${idx + 1}`);
        if (!res?.ok) {
          showToast(res?.reason || '儲存陣型失敗', 'warning');
          return;
        }
        showToast(`已將目前排程儲存至「${res.preset.name}」（共 ${res.preset.blocks.length} 塊）！`, 'gold');
        renderPresetBar();
      });
    });

    bar.querySelectorAll('[data-preset-apply]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.presetApply);
        const res = actions.applyBackpackPreset(idx);
        if (!res?.ok) {
          showToast(res?.reason || '套用陣型失敗', 'warning');
          return;
        }
        const skipNote = res.skippedCount > 0 ? `（另有 ${res.skippedCount} 塊因鎖格或條件限制已安全略過）` : '';
        showToast(`已套用「${res.presetName}」，成功放回 ${res.appliedCount} 塊${skipNote}`, 'gold');
        if (typeof renderBackpack === 'function') renderBackpack();
      });
    });

    bar.querySelectorAll('[data-preset-clear]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.presetClear);
        actions.clearBackpackPreset(idx);
        showToast(`已清空陣型槽 ${idx + 1}`, 'info');
        renderPresetBar();
      });
    });

    bar.querySelectorAll('[data-preset-tpl]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tplId = btn.dataset.presetTpl;
        if (typeof actions.applyRecommendedPresetTemplate !== 'function') return;
        const res = actions.applyRecommendedPresetTemplate(tplId);
        if (!res?.ok) {
          showToast(res?.reason || '套用推薦範本失敗', 'warning');
          return;
        }
        showToast(`已一鍵套用「${res.templateName}」（配置 ${res.appliedCount} 塊）！`, 'gold');
        if (typeof renderBackpack === 'function') renderBackpack();
      });
    });
  }

  function renderShortcutsModal() {
    const body = document.getElementById('shortcuts-modal-body');
    if (!body) return;
    const rows = [
      ['B', '開啟／關閉「時間背包」'],
      ['M', '開啟「時代市場與個人創業」'],
      ['F', '開啟「家庭與子女中心」'],
      ['P', '開啟「電話簿與生活圈」'],
      ['O', '開啟「觀測者記憶室」'],
      ['D', '開啟「房間佈置與成就陳列架」'],
      ['S', '開啟「多槽位存／讀檔」'],
      ['K', '快速施放房間就緒主動技'],
      ['R', '在時間背包中旋轉當前選取方塊'],
      ['?', '開啟／關閉本快捷鍵說明'],
      ['Esc', '關閉最上層彈窗'],
    ];
    body.innerHTML = `
      <div class="shortcuts-grid">
        ${rows
          .map(
            ([k, desc]) => `
          <div class="shortcut-row">
            <kbd class="shortcut-kbd">${esc(k)}</kbd>
            <span>${esc(desc)}</span>
          </div>
        `
          )
          .join('')}
      </div>
    `;
  }

  function bindGlobalShortcutsAndDrawer() {
    // 1. 頂欄「更多功能」抽屜切換（桌面與平板皆預設折疊次要功能，點擊按鈕或外部自動收合）
    const moreBtn = document.getElementById('btn-topbar-more');
    const actionsRow = document.querySelector('.top-bar__right');
    if (moreBtn && actionsRow) {
      const setDrawerOpen = (open) => {
        actionsRow.classList.toggle('is-drawer-open', open);
        moreBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
        moreBtn.textContent = open ? '✕ 收合選單' : '☰ 更多功能';
      };
      moreBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        setDrawerOpen(!actionsRow.classList.contains('is-drawer-open'));
      });
      actionsRow.addEventListener('click', (e) => {
        if (e.target.closest('.topbar-secondary')) {
          setDrawerOpen(false);
        }
      });
      document.addEventListener('click', (e) => {
        if (actionsRow.classList.contains('is-drawer-open') && !e.target.closest('.top-bar__right')) {
          setDrawerOpen(false);
        }
      });
    }

    // 2. 全域鍵盤快捷鍵（忽略輸入框內打字）
    document.addEventListener('keydown', (e) => {
      const tag = (e.target && e.target.tagName) ? e.target.tagName.toUpperCase() : '';
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.target?.isContentEditable) {
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      const key = e.key;
      if (key === '?' || (key === '/' && e.shiftKey)) {
        e.preventDefault();
        const modal = document.getElementById('modal-shortcuts');
        if (modal && !modal.hidden) {
          closeModal('shortcuts');
        } else {
          renderShortcutsModal();
          openModal('shortcuts');
        }
        return;
      }

      // 若已有彈窗打開（非背包），不觸發單鍵導航以免誤觸
      const anyModalOpen = Array.from(document.querySelectorAll('.modal')).some((m) => !m.hidden);
      if (anyModalOpen) return;

      const lower = key.toLowerCase();
      if (lower === 'b' && openBackpack) { e.preventDefault(); openBackpack(); }
      else if (lower === 'm' && openVenture) { e.preventDefault(); openVenture(); }
      else if (lower === 'f' && openFamily) { e.preventDefault(); openFamily(); }
      else if (lower === 'p' && openPhone) { e.preventDefault(); openPhone(); }
      else if (lower === 'o' && openObserver) { e.preventDefault(); openObserver(); }
      else if (lower === 's' && openSaveLoad) { e.preventDefault(); openSaveLoad(); }
      else if (lower === 'd' && openRoomDecor) { e.preventDefault(); openRoomDecor(); }
      else if (lower === 'k' && castQuickUltimate) { e.preventDefault(); castQuickUltimate(); }
      else if (lower === 'i' && openOnboarding) { e.preventDefault(); openOnboarding(); }
    });
  }

  return {
    renderPresetBar,
    renderShortcutsModal,
    bindGlobalShortcutsAndDrawer,
  };
}
