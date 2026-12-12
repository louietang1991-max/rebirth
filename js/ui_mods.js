/**
 * ui_mods.js — 《人生》Mod 管理器與視覺化表單創作工坊 UI
 * 支援：
 * 1. 已安裝 Mod 管理（匯入 .lifemod.json、官方示範 Mod 一鍵體驗、啟用開關、排序、匯出、刪除）
 * 2. 免寫程式視覺化表單編輯器（角色含對話＋頭像上傳壓縮、事件含配圖與檢定選項、詞條、奢侈品）
 * 3. 進階 JSON 原始碼編輯與即時語法驗證
 * 4. 創作手冊與安全規範說明
 */

import {
  MOD_FORMAT_VERSION,
  MOD_LUXURY_CATEGORIES,
  MOD_PORT_COLORS,
  MOD_ARCHETYPE_OPTIONS,
  MOD_PRESET_PORTRAITS,
  MOD_PRESET_CGS,
  MOD_PRESET_LUX_SPRITES,
  slugifyModId,
  exportModToJsonString,
  parseAndValidateModJson,
} from './mods.js';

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

function createEmptyDraft() {
  return {
    formatVersion: MOD_FORMAT_VERSION,
    id: `my_mod_${Date.now().toString(36).slice(-4)}`,
    name: '我的自訂擴充包',
    author: '玩家創作者',
    version: '1.0.0',
    description: '在這裡寫下你的擴充包特色介紹。',
    enabled: true,
    content: {
      npcs: [],
      traits: [],
      events: [],
      luxuries: [],
    },
  };
}

function deepClone(v) {
  return JSON.parse(JSON.stringify(v));
}

/**
 * 將使用者上傳的本機圖片檔用 Canvas 自動縮放壓縮為輕量 WebP/JPEG DataURL
 */
function compressImageFileToDataUrl(file, maxW = 280, maxH = 280, quality = 0.82) {
  return new Promise((resolve, reject) => {
    if (!file || !file.type || !file.type.startsWith('image/')) {
      reject(new Error('請選擇 PNG / JPG / WebP 圖片檔案。'));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('讀取圖片失敗。'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('圖片格式無法解析。'));
      img.onload = () => {
        const scale = Math.min(1, maxW / Math.max(1, img.width), maxH / Math.max(1, img.height));
        const w = Math.max(16, Math.round(img.width * scale));
        const h = Math.max(16, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, w, h);
        let out = '';
        try {
          out = canvas.toDataURL('image/webp', quality);
        } catch {
          out = '';
        }
        if (!out || !out.startsWith('data:image/')) {
          out = canvas.toDataURL('image/png');
        }
        resolve(out);
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

function triggerJsonDownload(filename, jsonText) {
  const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function createModsUi({ actions, openModal, closeModal, toast, refreshMainView }) {
  const uiState = {
    mainTab: 'installed', // 'installed' | 'editor' | 'json' | 'guide'
    editorSubTab: 'npcs', // 'npcs' | 'events' | 'traits' | 'luxuries'
    draft: createEmptyDraft(),
    editingIndex: { npcs: -1, events: -1, traits: -1, luxuries: -1 },
    tempImages: { npc: '', event: '', luxury: '' },
  };

  function updateTopbarBadge() {
    const btn = document.getElementById('btn-open-mods');
    if (!btn || typeof actions.getModSummary !== 'function') return;
    const summary = actions.getModSummary();
    const active = num(summary?.activeCount, 0);
    btn.textContent = active > 0 ? `🧩 Mod (${active})` : '🧩 Mod';
    btn.classList.toggle('is-mod-active', active > 0);
  }

  function syncDraftMetaFromDom(bodyEl) {
    const idEl = bodyEl.querySelector('#mod-meta-id');
    const nameEl = bodyEl.querySelector('#mod-meta-name');
    const authorEl = bodyEl.querySelector('#mod-meta-author');
    const verEl = bodyEl.querySelector('#mod-meta-version');
    const descEl = bodyEl.querySelector('#mod-meta-desc');
    if (idEl) uiState.draft.id = slugifyModId(idEl.value);
    if (nameEl) uiState.draft.name = nameEl.value.trim() || uiState.draft.name;
    if (authorEl) uiState.draft.author = authorEl.value.trim() || '玩家創作者';
    if (verEl) uiState.draft.version = verEl.value.trim() || '1.0.0';
    if (descEl) uiState.draft.description = descEl.value.trim();
  }

  function renderInstalledTab(summary) {
    const mods = summary.installed || [];
    const cardsHtml =
      mods.length === 0
        ? `<div class="mod-empty-card">
            <div class="mod-empty-card__title">目前尚未安裝任何社群 Mod</div>
            <p class="mod-empty-card__desc">你可以一鍵載入內建的<strong>《霓虹茶室物語（官方示範 Mod）》</strong>立刻體驗新角色「沈知微」、新詞條、新事件與京都百年茶園，或直接切換至「🎨 視覺化創作工坊」零程式碼打造自己的角色與劇情！</p>
            <div class="mod-toolbar" style="justify-content:center;margin-top:10px;">
              <button class="px-btn px-btn--gold" type="button" id="btn-mod-install-demo-empty">✨ 一鍵載入官方示範 Mod</button>
              <button class="px-btn px-btn--primary" type="button" id="btn-mod-new-empty">🎨 開始創作我的第一個 Mod</button>
            </div>
          </div>`
        : `<div class="mod-card-list">
            ${mods
              .map((m, idx) => {
                const c = m.content || {};
                const nCount = (c.npcs || []).length;
                const eCount = (c.events || []).length;
                const tCount = (c.traits || []).length;
                const lCount = (c.luxuries || []).length;
                return `
                  <article class="mod-card${m.enabled ? ' is-enabled' : ' is-disabled'}" data-mod-id="${esc(m.id)}">
                    <div class="mod-card__head">
                      <div>
                        <div class="mod-card__title">${esc(m.name)} <span class="px-tag">v${esc(m.version || '1.0.0')}</span> ${m.enabled ? '<span class="px-tag px-tag--gold">已啟用</span>' : '<span class="px-tag">已停用</span>'}</div>
                        <div class="mod-card__meta">ID: <code>${esc(m.id)}</code> · 作者：${esc(m.author || '匿名')}</div>
                      </div>
                      <label class="mod-switch" title="切換啟用狀態（即時生效）">
                        <input type="checkbox" data-mod-toggle="${esc(m.id)}" ${m.enabled ? 'checked' : ''}>
                        <span>${m.enabled ? '啟用中' : '已停用'}</span>
                      </label>
                    </div>
                    ${m.description ? `<div class="mod-card__desc">${esc(m.description)}</div>` : ''}
                    <div class="mod-card__counts">
                      <span class="px-tag">👤 角色 ×${nCount}</span>
                      <span class="px-tag">📜 事件 ×${eCount}</span>
                      <span class="px-tag">✨ 詞條 ×${tCount}</span>
                      <span class="px-tag">💎 奢侈品 ×${lCount}</span>
                    </div>
                    <div class="mod-card__actions">
                      <button class="px-btn px-btn--tiny" type="button" data-mod-move-up="${esc(m.id)}" ${idx === 0 ? 'disabled' : ''}>▲ 上移</button>
                      <button class="px-btn px-btn--tiny" type="button" data-mod-move-down="${esc(m.id)}" ${idx === mods.length - 1 ? 'disabled' : ''}>▼ 下移</button>
                      <button class="px-btn px-btn--tiny px-btn--primary" type="button" data-mod-edit="${esc(m.id)}">✏️ 在工坊編輯</button>
                      <button class="px-btn px-btn--tiny px-btn--accent" type="button" data-mod-export="${esc(m.id)}">⬇️ 匯出分享檔</button>
                      <button class="px-btn px-btn--tiny px-btn--danger" type="button" data-mod-delete="${esc(m.id)}">🗑️ 刪除</button>
                    </div>
                  </article>
                `;
              })
              .join('')}
          </div>`;

    return `
      <div class="mod-toolbar">
        <label class="px-btn px-btn--small px-btn--primary" style="cursor:pointer;">
          ⬆️ 匯入 .lifemod.json
          <input id="input-mod-import-file" type="file" accept=".json,.lifemod.json,application/json" hidden>
        </label>
        <button class="px-btn px-btn--small px-btn--gold" type="button" id="btn-mod-install-demo">✨ 載入官方示範 Mod</button>
        <button class="px-btn px-btn--small px-btn--accent" type="button" id="btn-mod-create-new">➕ 新建空白 Mod</button>
        <span class="mod-toolbar__stat">目前啟用 <strong>${summary.activeCount}</strong> 個 Mod（+${summary.counts.npcs} 角色 / +${summary.counts.events} 事件 / +${summary.counts.traits} 詞條 / +${summary.counts.luxuries} 奢侈品）· 成就照常解鎖</span>
      </div>
      ${cardsHtml}
    `;
  }

  function renderEditorSubContent() {
    const c = uiState.draft.content;
    const sub = uiState.editorSubTab;

    if (sub === 'npcs') {
      const idx = uiState.editingIndex.npcs;
      const cur = idx >= 0 && c.npcs[idx] ? c.npcs[idx] : null;
      const imgPreview = uiState.tempImages.npc || cur?.customPortrait || '';
      const dlg0 = cur?.dialogues?.[0] || null;
      return `
        <div class="mod-item-pills">
          ${
            c.npcs.length === 0
              ? '<span class="empty-note">尚未加入角色，填寫下方表單即可新增。</span>'
              : c.npcs
                  .map(
                    (n, i) => `
                  <div class="mod-item-pill${i === idx ? ' is-editing' : ''}">
                    <span>👤 ${esc(n.name)}（${n.meetAge}歲）</span>
                    <button class="px-btn px-btn--tiny" type="button" data-ed-pick="npcs:${i}">編輯</button>
                    <button class="px-btn px-btn--tiny px-btn--danger" type="button" data-ed-del="npcs:${i}">✕</button>
                  </div>`
                  )
                  .join('')
          }
        </div>
        <div class="mod-form-grid">
          <label class="mod-field"><span>角色姓名 *</span><input id="f-npc-name" type="text" maxlength="28" value="${esc(cur?.name || '')}" placeholder="例：沈知微"></label>
          <label class="mod-field"><span>職業／身分</span><input id="f-npc-work" type="text" maxlength="36" value="${esc(cur?.work || '')}" placeholder="例：獨立調香師 · 茶室主理人"></label>
          <label class="mod-field"><span>相遇年齡（6–75）</span><input id="f-npc-age" type="number" min="6" max="75" value="${num(cur?.meetAge, 18)}"></label>
          <label class="mod-field"><span>依戀類型</span>
            <select id="f-npc-att">
              <option value="independent"${cur?.attachment === 'independent' ? ' selected' : ''}>🧭 獨立理智</option>
              <option value="affectionate"${cur?.attachment === 'affectionate' ? ' selected' : ''}>💞 甜蜜依戀</option>
              <option value="possessive"${cur?.attachment === 'possessive' ? ' selected' : ''}>🔒 高佔有慾</option>
            </select>
          </label>
          <label class="mod-field"><span>背包四邊插頭色</span>
            <select id="f-npc-port">
              ${MOD_PORT_COLORS.map((p) => `<option value="${p.id}"${(cur?.portColor || 'pink') === p.id ? ' selected' : ''}>${esc(p.label)}</option>`).join('')}
            </select>
          </label>
          <label class="mod-field"><span>內建頭像樣式（未上傳圖片時使用）</span>
            <select id="f-npc-preset">
              ${MOD_PRESET_PORTRAITS.map((p) => `<option value="${p.id}"${(cur?.presetPortrait || 'vienna') === p.id ? ' selected' : ''}>${esc(p.label)}</option>`).join('')}
            </select>
          </label>
          <label class="mod-field mod-field--full">
            <span>自訂角色頭像（選填，上傳 PNG/JPG/WebP 自動壓縮內嵌）</span>
            <div class="mod-upload-row">
              <input id="f-npc-upload" type="file" accept="image/png,image/jpeg,image/webp">
              ${imgPreview ? `<img class="mod-img-preview" src="${esc(imgPreview)}" alt="頭像預覽"><button class="px-btn px-btn--tiny" type="button" id="btn-clear-npc-img">清除自訂圖</button>` : '<span class="empty-note">未上傳自訂圖片，將套用上方內建頭像</span>'}
            </div>
          </label>
          <label class="mod-field mod-field--full"><span>角色簡介</span><textarea id="f-npc-desc" rows="2" maxlength="200" placeholder="角色背景與性格特色...">${esc(cur?.desc || '')}</textarea></label>
          <label class="mod-check"><input id="f-npc-romance" type="checkbox" ${cur?.isRomanceable !== false ? 'checked' : ''}> 可攻略戀愛與結婚</label>
          <label class="mod-check"><input id="f-npc-golden" type="checkbox" ${cur?.isGolden ? 'checked' : ''}> 標記為金色核心角色</label>
        </div>
        <div class="mod-subbox">
          <div class="mod-subbox__title">✨ 角色專屬可借詞條（選填，好感達標可借用）</div>
          <div class="mod-form-grid">
            <label class="mod-field"><span>詞條名稱</span><input id="f-npc-tname" type="text" maxlength="24" value="${esc(cur?.borrowTrait?.name || '')}" placeholder="例：冷萃定心術"></label>
            <label class="mod-field"><span>詞條說明</span><input id="f-npc-tdesc" type="text" maxlength="120" value="${esc(cur?.borrowTrait?.desc || '')}" placeholder="例：每回合心態回復 +2，社交修行 +12%"></label>
            <label class="mod-field"><span>每回合心態回復</span><input id="f-npc-tmood" type="number" min="0" max="15" value="${num(cur?.borrowTrait?.effects?.turnMoodRegen, 2)}"></label>
            <label class="mod-field"><span>全社交經驗倍率（1.0=無）</span><input id="f-npc-tsocial" type="number" step="0.05" min="1" max="2" value="${num(cur?.borrowTrait?.effects?.socialExpMultiplier, 1.1)}"></label>
          </div>
        </div>
        <div class="mod-subbox">
          <div class="mod-subbox__title">💬 專屬好友對話劇情（選填）</div>
          <div class="mod-form-grid">
            <label class="mod-field"><span>劇情標題</span><input id="f-npc-dtitle" type="text" maxlength="40" value="${esc(dlg0?.title || '')}" placeholder="例：霓虹巷尾的第一盞冷萃"></label>
            <label class="mod-field"><span>解鎖好感度（0–100）</span><input id="f-npc-daff" type="number" min="0" max="100" value="${num(dlg0?.minAffection, 15)}"></label>
            <label class="mod-field mod-field--full"><span>角色台詞 1</span><input id="f-npc-dl1" type="text" maxlength="200" value="${esc(dlg0?.lines?.[0]?.text || '')}" placeholder="例：外頭太吵了，進來喝杯熱茶吧。"></label>
            <label class="mod-field mod-field--full"><span>角色台詞 2（選填）</span><input id="f-npc-dl2" type="text" maxlength="200" value="${esc(dlg0?.lines?.[1]?.text || '')}" placeholder="例：下次累了記得來找我。"></label>
            <label class="mod-field"><span>玩家回應選項</span><input id="f-npc-dchoice" type="text" maxlength="80" value="${esc(dlg0?.choices?.[0]?.text || '')}" placeholder="例：一言為定，以後常來！"></label>
            <label class="mod-field"><span>對方回應台詞</span><input id="f-npc-dreply" type="text" maxlength="160" value="${esc(dlg0?.choices?.[0]?.replyText || '')}" placeholder="例：那我替你留個靠窗座位。"></label>
          </div>
        </div>
        <div class="mod-form-actions">
          <button class="px-btn px-btn--primary" type="button" id="btn-mod-commit-npc">${idx >= 0 ? '💾 更新此角色' : '➕ 加入此角色至 Mod'}</button>
          ${idx >= 0 ? '<button class="px-btn" type="button" data-ed-reset="npcs">取消編輯</button>' : ''}
        </div>
      `;
    }

    if (sub === 'events') {
      const idx = uiState.editingIndex.events;
      const cur = idx >= 0 && c.events[idx] ? c.events[idx] : null;
      const ch1 = cur?.choices?.[0] || {};
      const ch2 = cur?.choices?.[1] || {};
      const cgPreview = uiState.tempImages.event || cur?.customCg || '';
      return `
        <div class="mod-item-pills">
          ${
            c.events.length === 0
              ? '<span class="empty-note">尚未加入事件，填寫下方表單即可新增。</span>'
              : c.events
                  .map(
                    (e, i) => `
                  <div class="mod-item-pill${i === idx ? ' is-editing' : ''}">
                    <span>📜 ${esc(e.title)}（${e.minAge}–${e.maxAge}歲）</span>
                    <button class="px-btn px-btn--tiny" type="button" data-ed-pick="events:${i}">編輯</button>
                    <button class="px-btn px-btn--tiny px-btn--danger" type="button" data-ed-del="events:${i}">✕</button>
                  </div>`
                  )
                  .join('')
          }
        </div>
        <div class="mod-form-grid">
          <label class="mod-field mod-field--full"><span>事件標題 *</span><input id="f-ev-title" type="text" maxlength="48" value="${esc(cur?.title || '')}" placeholder="例：【Mod 事件】深夜賽博茶室的神秘對弈"></label>
          <label class="mod-field mod-field--full"><span>事件情節描述 *</span><textarea id="f-ev-desc" rows="3" maxlength="360" placeholder="敘述這場事件的背景與抉擇張力...">${esc(cur?.desc || '')}</textarea></label>
          <label class="mod-field"><span>最小觸發年齡（6–85）</span><input id="f-ev-minage" type="number" min="6" max="85" value="${num(cur?.minAge, 20)}"></label>
          <label class="mod-field"><span>最大觸發年齡（6–96）</span><input id="f-ev-maxage" type="number" min="6" max="96" value="${num(cur?.maxAge, 55)}"></label>
          <label class="mod-field"><span>適用流派</span>
            <select id="f-ev-arch">
              ${MOD_ARCHETYPE_OPTIONS.map((a) => `<option value="${a.id}"${(cur?.archetypes?.[0] || 'all') === a.id ? ' selected' : ''}>${esc(a.label)}</option>`).join('')}
            </select>
          </label>
          <label class="mod-field"><span>內建事件 CG</span>
            <select id="f-ev-cg">
              ${MOD_PRESET_CGS.map((g) => `<option value="${g.file}"${(cur?.cg || 'evt_life_cafe_encounter.png') === g.file ? ' selected' : ''}>${esc(g.label)}</option>`).join('')}
            </select>
          </label>
          <label class="mod-field mod-field--full">
            <span>自訂事件配圖（選填，上傳圖片自動壓縮為 480×270 WebP）</span>
            <div class="mod-upload-row">
              <input id="f-ev-upload" type="file" accept="image/png,image/jpeg,image/webp">
              ${cgPreview ? `<img class="mod-img-preview mod-img-preview--wide" src="${esc(cgPreview)}" alt="CG 預覽"><button class="px-btn px-btn--tiny" type="button" id="btn-clear-ev-img">清除自訂圖</button>` : '<span class="empty-note">未上傳則使用上方內建事件 CG</span>'}
            </div>
          </label>
        </div>
        <div class="mod-subbox">
          <div class="mod-subbox__title">🎯 選項 1（可設刮刮卡技能檢定）</div>
          <div class="mod-form-grid">
            <label class="mod-field mod-field--full"><span>選項文字 *</span><input id="f-ev-c1-text" type="text" maxlength="100" value="${esc(ch1.text || '')}" placeholder="例：沉著落子與前輩以茶論局"></label>
            <label class="mod-check"><input id="f-ev-c1-check" type="checkbox" ${ch1.requireCheck ? 'checked' : ''}> 需要刮刮卡檢定</label>
            <label class="mod-field"><span>檢定技能</span>
              <select id="f-ev-c1-skill">
                <option value="social"${ch1.checkSkill === 'social' ? ' selected' : ''}>社交</option>
                <option value="study"${ch1.checkSkill === 'study' ? ' selected' : ''}>學習</option>
                <option value="work"${ch1.checkSkill === 'work' ? ' selected' : ''}>職場</option>
                <option value="invest"${ch1.checkSkill === 'invest' ? ' selected' : ''}>投資</option>
                <option value="art"${ch1.checkSkill === 'art' ? ' selected' : ''}>藝術</option>
              </select>
            </label>
            <label class="mod-field"><span>檢定難度（6–30）</span><input id="f-ev-c1-diff" type="number" min="6" max="30" value="${num(ch1.difficulty, 14)}"></label>
            <label class="mod-field"><span>成功金錢增減</span><input id="f-ev-c1-money" type="number" step="10000" value="${num(ch1.successEffects?.money, 150000)}"></label>
            <label class="mod-field"><span>成功心態增減</span><input id="f-ev-c1-mood" type="number" min="-40" max="40" value="${num(ch1.successEffects?.mood, 10)}"></label>
            <label class="mod-field"><span>成功世俗分</span><input id="f-ev-c1-score" type="number" step="50" value="${num(ch1.successEffects?.worldlyScore, 180)}"></label>
          </div>
        </div>
        <div class="mod-subbox">
          <div class="mod-subbox__title">🌿 選項 2（穩健／休養選項，選填）</div>
          <div class="mod-form-grid">
            <label class="mod-field mod-field--full"><span>選項文字</span><input id="f-ev-c2-text" type="text" maxlength="100" value="${esc(ch2.text || '')}" placeholder="例：婉拒勝負，專心喝完這壺熱茶休養生息"></label>
            <label class="mod-field"><span>精力增減</span><input id="f-ev-c2-energy" type="number" min="-40" max="40" value="${num(ch2.successEffects?.energy, 15)}"></label>
            <label class="mod-field"><span>心態增減</span><input id="f-ev-c2-mood" type="number" min="-40" max="40" value="${num(ch2.successEffects?.mood, 12)}"></label>
            <label class="mod-field"><span>健康增減</span><input id="f-ev-c2-health" type="number" min="-30" max="30" value="${num(ch2.successEffects?.health, 4)}"></label>
          </div>
        </div>
        <div class="mod-form-actions">
          <button class="px-btn px-btn--primary" type="button" id="btn-mod-commit-event">${idx >= 0 ? '💾 更新此事件' : '➕ 加入此事件至 Mod'}</button>
          ${idx >= 0 ? '<button class="px-btn" type="button" data-ed-reset="events">取消編輯</button>' : ''}
        </div>
      `;
    }

    if (sub === 'traits') {
      const idx = uiState.editingIndex.traits;
      const cur = idx >= 0 && c.traits[idx] ? c.traits[idx] : null;
      const fx = cur?.effects || {};
      return `
        <div class="mod-item-pills">
          ${
            c.traits.length === 0
              ? '<span class="empty-note">尚未加入詞條，填寫下方表單即可新增。</span>'
              : c.traits
                  .map(
                    (t, i) => `
                  <div class="mod-item-pill${i === idx ? ' is-editing' : ''}">
                    <span>✨ ${esc(t.name)}</span>
                    <button class="px-btn px-btn--tiny" type="button" data-ed-pick="traits:${i}">編輯</button>
                    <button class="px-btn px-btn--tiny px-btn--danger" type="button" data-ed-del="traits:${i}">✕</button>
                  </div>`
                  )
                  .join('')
          }
        </div>
        <div class="mod-form-grid">
          <label class="mod-field"><span>詞條名稱 *</span><input id="f-tr-name" type="text" maxlength="28" value="${esc(cur?.name || '')}" placeholder="例：霓虹慢茶道"></label>
          <label class="mod-field"><span>稀有度</span>
            <select id="f-tr-rarity">
              <option value="common"${cur?.rarity === 'common' ? ' selected' : ''}>普通</option>
              <option value="rare"${(cur?.rarity || 'rare') === 'rare' ? ' selected' : ''}>稀有</option>
              <option value="gold"${cur?.rarity === 'gold' ? ' selected' : ''}>金色傳說</option>
            </select>
          </label>
          <label class="mod-field mod-field--full"><span>詞條說明 *</span><textarea id="f-tr-desc" rows="2" maxlength="180" placeholder="說明此詞條帶來的核心流派效果...">${esc(cur?.desc || '')}</textarea></label>
          <label class="mod-check mod-field--full"><input id="f-tr-starter" type="checkbox" ${cur?.isStarter !== false ? 'checked' : ''}> 啟用 Mod 後自動獲得此詞條（免抽卡即可於書架裝備）</label>
          <label class="mod-field"><span>心態上限加成</span><input id="f-tr-maxmood" type="number" min="0" max="40" value="${num(fx.maxMood, 10)}"></label>
          <label class="mod-field"><span>精力上限加成</span><input id="f-tr-maxenergy" type="number" min="0" max="40" value="${num(fx.maxEnergy, 0)}"></label>
          <label class="mod-field"><span>健康上限加成</span><input id="f-tr-maxhealth" type="number" min="0" max="40" value="${num(fx.maxHealth, 0)}"></label>
          <label class="mod-field"><span>每回合精力回復</span><input id="f-tr-regen-e" type="number" min="0" max="15" value="${num(fx.turnEnergyRegen, 2)}"></label>
          <label class="mod-field"><span>學習經驗倍率（1.0=無）</span><input id="f-tr-mstudy" type="number" step="0.05" min="1" max="2" value="${num(fx.studyExpMultiplier, 1)}"></label>
          <label class="mod-field"><span>投資經驗倍率（1.0=無）</span><input id="f-tr-minvest" type="number" step="0.05" min="1" max="2" value="${num(fx.investExpMultiplier, 1)}"></label>
          <label class="mod-field"><span>社交經驗倍率（1.0=無）</span><input id="f-tr-msocial" type="number" step="0.05" min="1" max="2" value="${num(fx.socialExpMultiplier, 1.15)}"></label>
          <label class="mod-field"><span>戀愛好感倍率（1.0=無）</span><input id="f-tr-mrom" type="number" step="0.05" min="1" max="2" value="${num(fx.romanceAffectionMult, 1.15)}"></label>
        </div>
        <div class="mod-form-actions">
          <button class="px-btn px-btn--primary" type="button" id="btn-mod-commit-trait">${idx >= 0 ? '💾 更新此詞條' : '➕ 加入此詞條至 Mod'}</button>
          ${idx >= 0 ? '<button class="px-btn" type="button" data-ed-reset="traits">取消編輯</button>' : ''}
        </div>
      `;
    }

    // luxuries
    const idx = uiState.editingIndex.luxuries;
    const cur = idx >= 0 && c.luxuries[idx] ? c.luxuries[idx] : null;
    const spPreview = uiState.tempImages.luxury || cur?.customSprite || '';
    return `
      <div class="mod-item-pills">
        ${
          c.luxuries.length === 0
            ? '<span class="empty-note">尚未加入奢侈品，填寫下方表單即可新增。</span>'
            : c.luxuries
                .map(
                  (l, i) => `
                <div class="mod-item-pill${i === idx ? ' is-editing' : ''}">
                  <span>💎 ${esc(l.name)}（$${Math.round(num(l.costMoney) / 10000).toLocaleString()}萬）</span>
                  <button class="px-btn px-btn--tiny" type="button" data-ed-pick="luxuries:${i}">編輯</button>
                  <button class="px-btn px-btn--tiny px-btn--danger" type="button" data-ed-del="luxuries:${i}">✕</button>
                </div>`
                )
                .join('')
        }
      </div>
      <div class="mod-form-grid">
        <label class="mod-field"><span>奢侈品名稱 *</span><input id="f-lux-name" type="text" maxlength="36" value="${esc(cur?.name || '')}" placeholder="例：京都百年古茶園私邸"></label>
        <label class="mod-field"><span>奢華館分類</span>
          <select id="f-lux-cat">
            ${MOD_LUXURY_CATEGORIES.map((cat) => `<option value="${esc(cat)}"${(cur?.category || '養生與生命科學') === cat ? ' selected' : ''}>${esc(cat)}</option>`).join('')}
          </select>
        </label>
        <label class="mod-field"><span>售價（元）</span><input id="f-lux-cost" type="number" min="10000" step="1000000" value="${num(cur?.costMoney, 50000000)}"></label>
        <label class="mod-field"><span>世俗聲望加成</span><input id="f-lux-score" type="number" min="0" step="100" value="${num(cur?.worldlyScore, 1000)}"></label>
        <label class="mod-field"><span>健康上限加成</span><input id="f-lux-caph" type="number" min="0" max="60" value="${num(cur?.capBonus?.health, 10)}"></label>
        <label class="mod-field"><span>精力上限加成</span><input id="f-lux-cape" type="number" min="0" max="60" value="${num(cur?.capBonus?.energy, 8)}"></label>
        <label class="mod-field"><span>心態上限加成</span><input id="f-lux-capm" type="number" min="0" max="60" value="${num(cur?.capBonus?.mood, 15)}"></label>
        <label class="mod-field"><span>每回合心態恢復</span><input id="f-lux-regm" type="number" min="0" max="20" value="${num(cur?.passiveRegen?.mood, 5)}"></label>
        <label class="mod-field"><span>內建奢華圖示</span>
          <select id="f-lux-sprite">
            ${MOD_PRESET_LUX_SPRITES.map((s) => `<option value="${s.file}"${(cur?.sprite || 'lux_item_tea_puer_cake.png') === s.file ? ' selected' : ''}>${esc(s.label)}</option>`).join('')}
          </select>
        </label>
        <label class="mod-field">
          <span>自訂圖示（選填）</span>
          <div class="mod-upload-row">
            <input id="f-lux-upload" type="file" accept="image/png,image/jpeg,image/webp">
            ${spPreview ? `<img class="mod-img-preview" src="${esc(spPreview)}" alt="圖示預覽"><button class="px-btn px-btn--tiny" type="button" id="btn-clear-lux-img">清除</button>` : ''}
          </div>
        </label>
        <label class="mod-field mod-field--full"><span>藏品介紹 *</span><textarea id="f-lux-desc" rows="2" maxlength="200" placeholder="介紹這件頂級藏品的故事與功效...">${esc(cur?.desc || '')}</textarea></label>
      </div>
      <div class="mod-form-actions">
        <button class="px-btn px-btn--primary" type="button" id="btn-mod-commit-lux">${idx >= 0 ? '💾 更新此奢侈品' : '➕ 加入此奢侈品至 Mod'}</button>
        ${idx >= 0 ? '<button class="px-btn" type="button" data-ed-reset="luxuries">取消編輯</button>' : ''}
      </div>
    `;
  }

  function renderEditorTab() {
    const d = uiState.draft;
    const c = d.content;
    return `
      <div class="mod-editor-meta">
        <div class="mod-form-grid">
          <label class="mod-field"><span>Mod 識別碼（英文／數字）</span><input id="mod-meta-id" type="text" maxlength="40" value="${esc(d.id)}"></label>
          <label class="mod-field"><span>Mod 名稱 *</span><input id="mod-meta-name" type="text" maxlength="48" value="${esc(d.name)}"></label>
          <label class="mod-field"><span>作者名稱</span><input id="mod-meta-author" type="text" maxlength="32" value="${esc(d.author)}"></label>
          <label class="mod-field"><span>版本號</span><input id="mod-meta-version" type="text" maxlength="16" value="${esc(d.version)}"></label>
          <label class="mod-field mod-field--full"><span>Mod 簡介</span><input id="mod-meta-desc" type="text" maxlength="240" value="${esc(d.description)}"></label>
        </div>
        <div class="mod-toolbar" style="margin-top:8px;">
          <button class="px-btn px-btn--gold" type="button" id="btn-mod-save-apply">💾 儲存並立即套用到遊戲</button>
          <button class="px-btn px-btn--accent" type="button" id="btn-mod-export-draft">⬇️ 匯出 .lifemod.json 分享檔</button>
        </div>
      </div>

      <div class="mod-subtabs">
        <button class="px-btn px-btn--tiny${uiState.editorSubTab === 'npcs' ? ' is-active' : ''}" type="button" data-ed-sub="npcs">👤 角色 (${c.npcs.length})</button>
        <button class="px-btn px-btn--tiny${uiState.editorSubTab === 'events' ? ' is-active' : ''}" type="button" data-ed-sub="events">📜 事件 (${c.events.length})</button>
        <button class="px-btn px-btn--tiny${uiState.editorSubTab === 'traits' ? ' is-active' : ''}" type="button" data-ed-sub="traits">✨ 詞條 (${c.traits.length})</button>
        <button class="px-btn px-btn--tiny${uiState.editorSubTab === 'luxuries' ? ' is-active' : ''}" type="button" data-ed-sub="luxuries">💎 奢侈品 (${c.luxuries.length})</button>
      </div>

      <div class="mod-editor-panel">
        ${renderEditorSubContent()}
      </div>
    `;
  }

  function renderJsonTab() {
    const jsonText = exportModToJsonString(uiState.draft);
    return `
      <div class="mod-toolbar">
        <button class="px-btn px-btn--small px-btn--gold" type="button" id="btn-mod-json-apply">✅ 驗證、儲存並套用</button>
        <button class="px-btn px-btn--small" type="button" id="btn-mod-json-format">✨ 格式化 JSON</button>
        <button class="px-btn px-btn--small px-btn--accent" type="button" id="btn-mod-json-download">⬇️ 下載 .lifemod.json</button>
      </div>
      <textarea id="mod-raw-json-area" class="mod-json-area" spellcheck="false">${esc(jsonText)}</textarea>
      <div id="mod-json-feedback" class="empty-note" style="margin-top:6px;">進階創作者可直接編輯上方 JSON（支援批次加入多位角色、多段對話與事件），按「驗證、儲存並套用」立即生效。</div>
    `;
  }

  function renderGuideTab() {
    return `
      <div class="mod-guide">
        <h4>🧩 《人生》社群 Mod 系統設計與分享指南</h4>
        <p><strong>1. 純資料安全沙盒</strong>：Mod 僅包含聲明式 JSON 與壓縮圖片（PNG / JPG / WebP DataURL），嚴格禁止執行第三方腳本，與朋友互傳 <code>.lifemod.json</code> 完全安心。</p>
        <p><strong>2. IndexedDB 大容量儲存</strong>：已安裝的 Mod 與內嵌立繪儲存在瀏覽器 IndexedDB，不會佔用遊戲本體的 <code>localStorage</code> 存檔上限。</p>
        <p><strong>3. 自動命名空間與安全卸載</strong>：每個 Mod 的所有 ID 會自動加上 <code>mod__&lt;modId&gt;__</code> 前綴，絕不覆蓋原作資料；中途停用或刪除 Mod 時，舊存檔會自動安全隱藏對應項目，不會當機或白屏。</p>
        <p><strong>4. 四大類內容生效位置</strong>：</p>
        <ul>
          <li><strong>👤 自訂角色</strong>：聯絡簿自動新增「🧩 Mod 圈」分頁，達到設定相遇年齡即可結識、邀請放入時間背包（支援四色插頭與依戀風格）、開啟專屬對話、告白結婚與借用詞條。</li>
          <li><strong>📜 自訂事件</strong>：依設定的年齡區間與流派自然混入隨機事件池，支援刮刮卡檢定與自訂配圖。</li>
          <li><strong>✨ 自訂詞條</strong>：勾選開局自動獲得時，啟用 Mod 後立刻出現在書架詞條清單中供自由裝備。</li>
          <li><strong>💎 自訂奢侈品</strong>：立即上架到對應的「奢華與養生藏館」分類，可購買並提供三維破百上限與每回合回血回精。</li>
        </ul>
        <p><strong>5. 成就與圖鑑規則</strong>：單機遊玩自由優先，啟用 Mod 時所有結局圖鑑、跨周目記憶與成就皆照常解鎖。</p>
      </div>
    `;
  }

  function renderModsModal() {
    const bodyEl = document.getElementById('mods-modal-body');
    if (!bodyEl || typeof actions.getModSummary !== 'function') return;
    const summary = actions.getModSummary();
    updateTopbarBadge();

    for (const tb of document.querySelectorAll('[data-mods-tab]')) {
      tb.classList.toggle('is-active', tb.dataset.modsTab === uiState.mainTab);
    }

    if (uiState.mainTab === 'installed') {
      bodyEl.innerHTML = renderInstalledTab(summary);
      bindInstalledEvents(bodyEl, summary);
    } else if (uiState.mainTab === 'editor') {
      bodyEl.innerHTML = renderEditorTab();
      bindEditorEvents(bodyEl);
    } else if (uiState.mainTab === 'json') {
      bodyEl.innerHTML = renderJsonTab();
      bindJsonEvents(bodyEl);
    } else {
      bodyEl.innerHTML = renderGuideTab();
    }
  }

  function bindInstalledEvents(bodyEl, summary) {
    const installDemo = async () => {
      const res = await actions.installOfficialDemoMod();
      if (!res.ok) {
        toast(res.reason || '載入示範 Mod 失敗', 'error');
      } else {
        toast('✨ 已載入並啟用《霓虹茶室物語（官方示範 Mod）》！快去聯絡簿、書架與奢華館看看吧！', 'gold');
        refreshMainView();
        renderModsModal();
      }
    };
    bodyEl.querySelector('#btn-mod-install-demo')?.addEventListener('click', installDemo);
    bodyEl.querySelector('#btn-mod-install-demo-empty')?.addEventListener('click', installDemo);

    const startNew = () => {
      uiState.draft = createEmptyDraft();
      uiState.editingIndex = { npcs: -1, events: -1, traits: -1, luxuries: -1 };
      uiState.tempImages = { npc: '', event: '', luxury: '' };
      uiState.mainTab = 'editor';
      uiState.editorSubTab = 'npcs';
      renderModsModal();
    };
    bodyEl.querySelector('#btn-mod-create-new')?.addEventListener('click', startNew);
    bodyEl.querySelector('#btn-mod-new-empty')?.addEventListener('click', startNew);

    const fileInput = bodyEl.querySelector('#input-mod-import-file');
    if (fileInput) {
      fileInput.addEventListener('change', async () => {
        const f = fileInput.files && fileInput.files[0];
        if (!f) return;
        try {
          const text = await f.text();
          const res = await actions.importModJson(text);
          if (!res.ok) {
            toast((res.errors || [res.reason || '匯入失敗']).join('；'), 'error');
          } else {
            toast(`🧩 成功匯入並啟用 Mod「${res.pkg.name}」！`, 'gold');
            refreshMainView();
            renderModsModal();
          }
        } catch (err) {
          toast(`讀取檔案失敗：${err.message}`, 'error');
        }
        fileInput.value = '';
      });
    }

    for (const cb of bodyEl.querySelectorAll('[data-mod-toggle]')) {
      cb.addEventListener('change', async () => {
        const res = await actions.toggleModEnabled(cb.dataset.modToggle, cb.checked);
        if (!res.ok) toast(res.reason || '切換失敗', 'error');
        else toast(cb.checked ? '已啟用 Mod 並即時生效！' : '已停用 Mod（存檔已安全降級）。', 'success');
        refreshMainView();
        renderModsModal();
      });
    }

    for (const btn of bodyEl.querySelectorAll('[data-mod-move-up]')) {
      btn.addEventListener('click', async () => {
        await actions.reorderMod(btn.dataset.modMoveUp, -1);
        refreshMainView();
        renderModsModal();
      });
    }
    for (const btn of bodyEl.querySelectorAll('[data-mod-move-down]')) {
      btn.addEventListener('click', async () => {
        await actions.reorderMod(btn.dataset.modMoveDown, 1);
        refreshMainView();
        renderModsModal();
      });
    }
    for (const btn of bodyEl.querySelectorAll('[data-mod-edit]')) {
      btn.addEventListener('click', () => {
        const found = (summary.installed || []).find((m) => m.id === btn.dataset.modEdit);
        if (!found) return;
        uiState.draft = deepClone(found);
        uiState.editingIndex = { npcs: -1, events: -1, traits: -1, luxuries: -1 };
        uiState.tempImages = { npc: '', event: '', luxury: '' };
        uiState.mainTab = 'editor';
        renderModsModal();
      });
    }
    for (const btn of bodyEl.querySelectorAll('[data-mod-export]')) {
      btn.addEventListener('click', () => {
        const res = actions.exportModJson(btn.dataset.modExport);
        if (!res.ok) {
          toast(res.reason || '匯出失敗', 'error');
          return;
        }
        triggerJsonDownload(`${btn.dataset.modExport}.lifemod.json`, res.json);
        toast('⬇️ 已下載 .lifemod.json 分享檔！', 'success');
      });
    }
    for (const btn of bodyEl.querySelectorAll('[data-mod-delete]')) {
      btn.addEventListener('click', async () => {
        const res = await actions.deleteMod(btn.dataset.modDelete);
        if (!res.ok) toast(res.reason || '刪除失敗', 'error');
        else toast('🗑️ 已移除該 Mod，原存檔資料已安全保護。', 'success');
        refreshMainView();
        renderModsModal();
      });
    }
  }

  function bindEditorEvents(bodyEl) {
    for (const sb of bodyEl.querySelectorAll('[data-ed-sub]')) {
      sb.addEventListener('click', () => {
        syncDraftMetaFromDom(bodyEl);
        uiState.editorSubTab = sb.dataset.edSub;
        renderModsModal();
      });
    }

    for (const btn of bodyEl.querySelectorAll('[data-ed-pick]')) {
      btn.addEventListener('click', () => {
        syncDraftMetaFromDom(bodyEl);
        const [kind, idxStr] = btn.dataset.edPick.split(':');
        uiState.editingIndex[kind] = Number(idxStr);
        uiState.tempImages = { npc: '', event: '', luxury: '' };
        renderModsModal();
      });
    }
    for (const btn of bodyEl.querySelectorAll('[data-ed-del]')) {
      btn.addEventListener('click', () => {
        syncDraftMetaFromDom(bodyEl);
        const [kind, idxStr] = btn.dataset.edDel.split(':');
        const idx = Number(idxStr);
        if (Array.isArray(uiState.draft.content[kind])) {
          uiState.draft.content[kind].splice(idx, 1);
          uiState.editingIndex[kind] = -1;
          renderModsModal();
        }
      });
    }
    for (const btn of bodyEl.querySelectorAll('[data-ed-reset]')) {
      btn.addEventListener('click', () => {
        uiState.editingIndex[btn.dataset.edReset] = -1;
        uiState.tempImages = { npc: '', event: '', luxury: '' };
        renderModsModal();
      });
    }

    // 圖片上傳壓縮處理
    const bindUpload = (inputId, tempKey, maxW, maxH) => {
      const inp = bodyEl.querySelector(inputId);
      if (!inp) return;
      inp.addEventListener('change', async () => {
        const f = inp.files && inp.files[0];
        if (!f) return;
        try {
          uiState.tempImages[tempKey] = await compressImageFileToDataUrl(f, maxW, maxH);
          toast('🖼️ 圖片已自動壓縮並載入預覽！', 'success');
          renderModsModal();
        } catch (err) {
          toast(err.message || '圖片處理失敗', 'error');
        }
      });
    };
    bindUpload('#f-npc-upload', 'npc', 256, 256);
    bindUpload('#f-ev-upload', 'event', 480, 270);
    bindUpload('#f-lux-upload', 'luxury', 256, 256);

    bodyEl.querySelector('#btn-clear-npc-img')?.addEventListener('click', () => {
      uiState.tempImages.npc = '';
      const idx = uiState.editingIndex.npcs;
      if (idx >= 0 && uiState.draft.content.npcs[idx]) uiState.draft.content.npcs[idx].customPortrait = '';
      renderModsModal();
    });
    bodyEl.querySelector('#btn-clear-ev-img')?.addEventListener('click', () => {
      uiState.tempImages.event = '';
      const idx = uiState.editingIndex.events;
      if (idx >= 0 && uiState.draft.content.events[idx]) uiState.draft.content.events[idx].customCg = '';
      renderModsModal();
    });
    bodyEl.querySelector('#btn-clear-lux-img')?.addEventListener('click', () => {
      uiState.tempImages.luxury = '';
      const idx = uiState.editingIndex.luxuries;
      if (idx >= 0 && uiState.draft.content.luxuries[idx]) uiState.draft.content.luxuries[idx].customSprite = '';
      renderModsModal();
    });

    // 提交角色
    bodyEl.querySelector('#btn-mod-commit-npc')?.addEventListener('click', () => {
      syncDraftMetaFromDom(bodyEl);
      const name = (bodyEl.querySelector('#f-npc-name')?.value || '').trim();
      if (!name) {
        toast('請填寫角色姓名。', 'error');
        return;
      }
      const idx = uiState.editingIndex.npcs;
      const prev = idx >= 0 ? uiState.draft.content.npcs[idx] : null;
      const tName = (bodyEl.querySelector('#f-npc-tname')?.value || '').trim();
      const dTitle = (bodyEl.querySelector('#f-npc-dtitle')?.value || '').trim();
      const dl1 = (bodyEl.querySelector('#f-npc-dl1')?.value || '').trim();
      const dl2 = (bodyEl.querySelector('#f-npc-dl2')?.value || '').trim();
      const dLines = [];
      if (dl1) dLines.push({ speaker: name, expression: 'normal', text: dl1 });
      if (dl2) dLines.push({ speaker: name, expression: 'happy', text: dl2 });

      const item = {
        id: prev?.id || slugifyModId(name),
        name,
        work: (bodyEl.querySelector('#f-npc-work')?.value || '').trim() || '社群自創角色',
        desc: (bodyEl.querySelector('#f-npc-desc')?.value || '').trim(),
        meetAge: num(bodyEl.querySelector('#f-npc-age')?.value, 18),
        deadlineAge: 75,
        isGolden: Boolean(bodyEl.querySelector('#f-npc-golden')?.checked),
        isRomanceable: Boolean(bodyEl.querySelector('#f-npc-romance')?.checked),
        attachment: bodyEl.querySelector('#f-npc-att')?.value || 'independent',
        portColor: bodyEl.querySelector('#f-npc-port')?.value || 'pink',
        presetPortrait: bodyEl.querySelector('#f-npc-preset')?.value || 'vienna',
        customPortrait: uiState.tempImages.npc || prev?.customPortrait || '',
        borrowTrait: tName
          ? {
              name: tName,
              desc: (bodyEl.querySelector('#f-npc-tdesc')?.value || '').trim() || '專屬詞條加成。',
              effects: {
                turnMoodRegen: num(bodyEl.querySelector('#f-npc-tmood')?.value, 0),
                socialExpMultiplier: num(bodyEl.querySelector('#f-npc-tsocial')?.value, 1),
              },
            }
          : null,
        dialogues:
          dTitle && dLines.length > 0
            ? [
                {
                  id: 'dlg_main',
                  title: dTitle,
                  relationship: 'friend',
                  minAge: num(bodyEl.querySelector('#f-npc-age')?.value, 18),
                  minAffection: num(bodyEl.querySelector('#f-npc-daff')?.value, 15),
                  lines: dLines,
                  choices: [
                    {
                      text: (bodyEl.querySelector('#f-npc-dchoice')?.value || '').trim() || '微笑回應',
                      replyText: (bodyEl.querySelector('#f-npc-dreply')?.value || '').trim() || '能和你聊聊真開心。',
                      effects: { affection: 12, mood: 8 },
                    },
                  ],
                },
              ]
            : prev?.dialogues || [],
      };
      if (idx >= 0) uiState.draft.content.npcs[idx] = item;
      else uiState.draft.content.npcs.push(item);
      uiState.editingIndex.npcs = -1;
      uiState.tempImages.npc = '';
      toast(`👤 角色「${name}」已加入草稿！別忘了按上方「儲存並立即套用」。`, 'success');
      renderModsModal();
    });

    // 提交事件
    bodyEl.querySelector('#btn-mod-commit-event')?.addEventListener('click', () => {
      syncDraftMetaFromDom(bodyEl);
      const title = (bodyEl.querySelector('#f-ev-title')?.value || '').trim();
      const desc = (bodyEl.querySelector('#f-ev-desc')?.value || '').trim();
      const c1Text = (bodyEl.querySelector('#f-ev-c1-text')?.value || '').trim();
      if (!title || !desc || !c1Text) {
        toast('請填寫事件標題、描述與選項 1 文字。', 'error');
        return;
      }
      const idx = uiState.editingIndex.events;
      const prev = idx >= 0 ? uiState.draft.content.events[idx] : null;
      const choices = [
        {
          text: c1Text,
          requireCheck: Boolean(bodyEl.querySelector('#f-ev-c1-check')?.checked),
          checkSkill: bodyEl.querySelector('#f-ev-c1-skill')?.value || 'social',
          difficulty: num(bodyEl.querySelector('#f-ev-c1-diff')?.value, 14),
          successEffects: {
            money: num(bodyEl.querySelector('#f-ev-c1-money')?.value, 0),
            mood: num(bodyEl.querySelector('#f-ev-c1-mood')?.value, 0),
            worldlyScore: num(bodyEl.querySelector('#f-ev-c1-score')?.value, 0),
          },
          failEffects: { mood: -8, energy: -6 },
        },
      ];
      const c2Text = (bodyEl.querySelector('#f-ev-c2-text')?.value || '').trim();
      if (c2Text) {
        choices.push({
          text: c2Text,
          requireCheck: false,
          successEffects: {
            energy: num(bodyEl.querySelector('#f-ev-c2-energy')?.value, 0),
            mood: num(bodyEl.querySelector('#f-ev-c2-mood')?.value, 0),
            health: num(bodyEl.querySelector('#f-ev-c2-health')?.value, 0),
          },
          failEffects: {},
        });
      }
      const item = {
        id: prev?.id || slugifyModId(title),
        title,
        desc,
        minAge: num(bodyEl.querySelector('#f-ev-minage')?.value, 20),
        maxAge: num(bodyEl.querySelector('#f-ev-maxage')?.value, 55),
        archetypes: [bodyEl.querySelector('#f-ev-arch')?.value || 'all'],
        cg: bodyEl.querySelector('#f-ev-cg')?.value || 'evt_life_cafe_encounter.png',
        customCg: uiState.tempImages.event || prev?.customCg || '',
        choices,
      };
      if (idx >= 0) uiState.draft.content.events[idx] = item;
      else uiState.draft.content.events.push(item);
      uiState.editingIndex.events = -1;
      uiState.tempImages.event = '';
      toast(`📜 事件「${title}」已加入草稿！`, 'success');
      renderModsModal();
    });

    // 提交詞條
    bodyEl.querySelector('#btn-mod-commit-trait')?.addEventListener('click', () => {
      syncDraftMetaFromDom(bodyEl);
      const name = (bodyEl.querySelector('#f-tr-name')?.value || '').trim();
      const desc = (bodyEl.querySelector('#f-tr-desc')?.value || '').trim();
      if (!name || !desc) {
        toast('請填寫詞條名稱與說明。', 'error');
        return;
      }
      const idx = uiState.editingIndex.traits;
      const prev = idx >= 0 ? uiState.draft.content.traits[idx] : null;
      const item = {
        id: prev?.id || slugifyModId(name),
        name,
        desc,
        rarity: bodyEl.querySelector('#f-tr-rarity')?.value || 'rare',
        isStarter: Boolean(bodyEl.querySelector('#f-tr-starter')?.checked),
        effects: {
          maxMood: num(bodyEl.querySelector('#f-tr-maxmood')?.value, 0),
          maxEnergy: num(bodyEl.querySelector('#f-tr-maxenergy')?.value, 0),
          maxHealth: num(bodyEl.querySelector('#f-tr-maxhealth')?.value, 0),
          turnEnergyRegen: num(bodyEl.querySelector('#f-tr-regen-e')?.value, 0),
          studyExpMultiplier: num(bodyEl.querySelector('#f-tr-mstudy')?.value, 1),
          investExpMultiplier: num(bodyEl.querySelector('#f-tr-minvest')?.value, 1),
          socialExpMultiplier: num(bodyEl.querySelector('#f-tr-msocial')?.value, 1),
          romanceAffectionMult: num(bodyEl.querySelector('#f-tr-mrom')?.value, 1),
        },
      };
      if (idx >= 0) uiState.draft.content.traits[idx] = item;
      else uiState.draft.content.traits.push(item);
      uiState.editingIndex.traits = -1;
      toast(`✨ 詞條「${name}」已加入草稿！`, 'success');
      renderModsModal();
    });

    // 提交奢侈品
    bodyEl.querySelector('#btn-mod-commit-lux')?.addEventListener('click', () => {
      syncDraftMetaFromDom(bodyEl);
      const name = (bodyEl.querySelector('#f-lux-name')?.value || '').trim();
      const desc = (bodyEl.querySelector('#f-lux-desc')?.value || '').trim();
      if (!name || !desc) {
        toast('請填寫奢侈品名稱與介紹。', 'error');
        return;
      }
      const idx = uiState.editingIndex.luxuries;
      const prev = idx >= 0 ? uiState.draft.content.luxuries[idx] : null;
      const costMoney = num(bodyEl.querySelector('#f-lux-cost')?.value, 50000000);
      const item = {
        id: prev?.id || slugifyModId(name),
        name,
        category: bodyEl.querySelector('#f-lux-cat')?.value || '養生與生命科學',
        costMoney,
        worldlyScore: num(bodyEl.querySelector('#f-lux-score')?.value, 1000),
        sprite: bodyEl.querySelector('#f-lux-sprite')?.value || 'lux_item_tea_puer_cake.png',
        customSprite: uiState.tempImages.luxury || prev?.customSprite || '',
        capBonus: {
          health: num(bodyEl.querySelector('#f-lux-caph')?.value, 0),
          energy: num(bodyEl.querySelector('#f-lux-cape')?.value, 0),
          mood: num(bodyEl.querySelector('#f-lux-capm')?.value, 0),
        },
        passiveRegen: {
          mood: num(bodyEl.querySelector('#f-lux-regm')?.value, 0),
        },
        desc,
      };
      if (idx >= 0) uiState.draft.content.luxuries[idx] = item;
      else uiState.draft.content.luxuries.push(item);
      uiState.editingIndex.luxuries = -1;
      uiState.tempImages.luxury = '';
      toast(`💎 奢侈品「${name}」已加入草稿！`, 'success');
      renderModsModal();
    });

    // 儲存並套用整包 Mod
    bodyEl.querySelector('#btn-mod-save-apply')?.addEventListener('click', async () => {
      syncDraftMetaFromDom(bodyEl);
      const res = await actions.saveModPackage(uiState.draft);
      if (!res.ok) {
        toast((res.errors || [res.reason || '儲存失敗']).join('；'), 'error');
        return;
      }
      uiState.draft = deepClone(res.pkg);
      toast(`🎉 Mod「${res.pkg.name}」已儲存並立即套用到遊戲！`, 'gold');
      refreshMainView();
      renderModsModal();
    });

    bodyEl.querySelector('#btn-mod-export-draft')?.addEventListener('click', () => {
      syncDraftMetaFromDom(bodyEl);
      const jsonText = exportModToJsonString(uiState.draft);
      triggerJsonDownload(`${slugifyModId(uiState.draft.id)}.lifemod.json`, jsonText);
      toast('⬇️ 已匯出 .lifemod.json 分享檔！', 'success');
    });
  }

  function bindJsonEvents(bodyEl) {
    const area = bodyEl.querySelector('#mod-raw-json-area');
    const fb = bodyEl.querySelector('#mod-json-feedback');
    bodyEl.querySelector('#btn-mod-json-format')?.addEventListener('click', () => {
      if (!area) return;
      try {
        area.value = JSON.stringify(JSON.parse(area.value), null, 2);
        if (fb) fb.textContent = '✓ JSON 格式合法並已重新縮排。';
      } catch (err) {
        if (fb) fb.textContent = `✕ JSON 語法錯誤：${err.message}`;
      }
    });
    bodyEl.querySelector('#btn-mod-json-apply')?.addEventListener('click', async () => {
      if (!area) return;
      const checked = parseAndValidateModJson(area.value);
      if (!checked.ok) {
        if (fb) fb.textContent = `✕ 驗證失敗：${checked.errors.join('；')}`;
        toast(checked.errors.join('；'), 'error');
        return;
      }
      const res = await actions.saveModPackage(checked.pkg);
      if (!res.ok) {
        toast(res.reason || '儲存失敗', 'error');
        return;
      }
      uiState.draft = deepClone(res.pkg);
      if (fb) fb.textContent = `✓ Mod「${res.pkg.name}」驗證通過並已即時套用！`;
      toast(`🎉 Mod「${res.pkg.name}」已套用！`, 'gold');
      refreshMainView();
      renderModsModal();
    });
    bodyEl.querySelector('#btn-mod-json-download')?.addEventListener('click', () => {
      if (!area) return;
      triggerJsonDownload(`${slugifyModId(uiState.draft.id)}.lifemod.json`, area.value);
      toast('⬇️ 已下載 .lifemod.json 檔案！', 'success');
    });
  }

  function init() {
    document.getElementById('btn-open-mods')?.addEventListener('click', () => {
      openModal('mods');
      renderModsModal();
    });
    for (const tb of document.querySelectorAll('[data-mods-tab]')) {
      tb.addEventListener('click', () => {
        const bodyEl = document.getElementById('mods-modal-body');
        if (uiState.mainTab === 'editor' && bodyEl) syncDraftMetaFromDom(bodyEl);
        uiState.mainTab = tb.dataset.modsTab;
        renderModsModal();
      });
    }
    updateTopbarBadge();
  }

  return {
    init,
    renderModsModal,
    updateTopbarBadge,
  };
}
