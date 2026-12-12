/**
 * ui_onboarding.js — 新遊戲簡介與主角創建（男女中性＋必填熱愛／排斥）與動作式手把手互動教學
 */

const esc = (s) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const STAGE_PREVIEW = [
  { key: 'child', label: '童年（6–12 歲）' },
  { key: 'teen', label: '少年（13–17 歲）' },
  { key: 'young_adult', label: '青年（18–34 歲）' },
  { key: 'middle_age', label: '中年（35–59 歲）' },
  { key: 'senior', label: '晚年（60–80 歲）' },
];

const PREF_OPTIONS = [
  ['study', '📚 學習'],
  ['work', '💼 工作'],
  ['art', '🎨 藝術'],
  ['social', '💬 社交'],
];

const TURN1_TUTORIAL_STEPS = [
  {
    id: 'open_desk',
    target: '[data-object="desk"]',
    title: '第 1 步：時間有限，人生就是取捨',
    text: '你的人生被濃縮成一張張時間畫布——每一格都是這半年的真實光陰，填滿就不能再塞；成長、休息與陪伴永遠需要取捨。先點「書檯」打開時間背包吧！',
    ctaLabel: '👉 立即打開書檯',
    ctaAction: 'open_backpack',
  },
  {
    id: 'place_block',
    target: '#block-palette',
    title: '第 2 步：大塊高回報，點 ↻ 旋轉再拖入',
    text: '灰框「強制方塊」是人生必盡責任（如上學）；越大的方塊回報越高也越佔空間。從左側拖 1 個活動方塊進空格，點卡片右上角「↻」（或按 R）可先旋轉再拖出！',
    ctaLabel: null,
    ctaAction: null,
  },
  {
    id: 'finish_turn',
    target: '#backpack-summary',
    title: '第 3 步：讀懂右欄 4 數值，記得留空位休息',
    text: '看右邊「即時結算」：精力不夠會過勞鎖格、心態影響成長效率、健康歸零會病變、金錢支撐花費。建議再拖 1 個「🌿 休養」方塊回血防過勞，最後按右下角確認排程！',
    ctaLabel: null,
    ctaAction: null,
  },
];

const TURN2_COMPANION_STEPS = [
  {
    id: 'open_npc_tab',
    target: '[data-bp-cat="npc"]',
    title: '親友教學 1/2：獨行快，同行遠',
    text: '你在小學結識了同班同學！以後可隨時在「電話簿」聯絡他們。現在打開時間背包，切到左側「👥 親友」分頁看看他們的陪伴方塊。',
    ctaLabel: '👥 打開書檯並切到「親友」分頁',
    ctaAction: 'open_backpack_npc',
  },
  {
    id: 'link_ports',
    target: '#backpack-grid',
    title: '親友教學 2/2：對齊同色插頭，接通連攜光橋！',
    text: '把同班同學方塊拖到活動方塊旁邊，讓邊緣的「同色插頭」（或休養塊的白色萬用插頭）相鄰緊貼；點卡片「↻」或按 R 可旋轉方向。亮起光橋即可雙倍成長並培養情誼！',
    ctaLabel: null,
    ctaAction: null,
  },
];

const CONTEXT_TIPS = {
  overdraft: {
    title: '⚠️ 首次透支灰格：向未來借時間',
    text: '硬塞進鎖定灰格雖能救急，但每透支 1 格會讓下回合隨機鎖死 3 格！非必要時建議透過旋轉或取捨避開灰格。',
  },
  event_check: {
    title: '🎲 首次事件檢定：屬性決定成敗',
    text: '帶檢定標記的選項會比對你的五維屬性（體魄／智力／意志／魅力／運氣）與對應技能，平時多鍛鍊能大幅提高大成功機率！',
  },
  adult_18: {
    title: '🚀 18 歲成年新賽道解鎖',
    text: '恭喜成年！你已解鎖進階職涯、時代交易所與個人創業等新玩法，善用 7×7 時間背包在賺錢、成長與健康之間取得平衡。',
  },
  skill_lv40: {
    title: '⚡ 流派主動技解鎖（技能達 Lv.40）',
    text: '你的拿手技能突破 Lv.40 了！可從主房間右側快捷鈕或頂欄「⚡ 主動技」施放強力主動技，關鍵時刻扭轉局勢。',
  },
};

export function createOnboardingUI({ getState, gameData, actions, helpers }) {
  const { openModal, closeModal, showToast, renderAll, openOriginBuilder, closeTitleScreen, onNewGameStarted, onTutorialCta } = helpers;

  let draftGender = null;
  let draftName = null;
  let draftNarrativeMode = null;
  let draftLove = null;
  let draftDislike = null;
  let newGameMode = false;
  let prefTouched = false;
  let tutorialPhase = 'turn1'; // 'turn1' | 'turn2_companion'
  let tutorialStepIdx = 0;
  let tutorialActive = false;

  function clearSpotlight() {
    document.querySelectorAll('.tutorial-spotlight-ring').forEach((el) => {
      el.classList.remove('tutorial-spotlight-ring');
    });
  }

  /** U5：按需一次性語境小貼士（全周目每種只彈一次、不鎖操作、點「我知道了」即收起） */
  function showContextTip(tipKey) {
    const def = CONTEXT_TIPS[tipKey];
    if (!def) return;
    const { meta } = getState();
    if (!meta) return;
    if (!meta.uiPrefs || typeof meta.uiPrefs !== 'object') meta.uiPrefs = {};
    if (!meta.uiPrefs.seenContextTips || typeof meta.uiPrefs.seenContextTips !== 'object') {
      meta.uiPrefs.seenContextTips = {};
    }
    if (meta.uiPrefs.seenContextTips[tipKey]) return;
    meta.uiPrefs.seenContextTips[tipKey] = true;
    try {
      localStorage.setItem('rebirth_meta_v1', JSON.stringify(meta));
    } catch (_) {
      /* 忽略私密模式儲存限制 */
    }

    let tipEl = document.getElementById('context-tip-float');
    if (!tipEl) {
      tipEl = document.createElement('aside');
      tipEl.id = 'context-tip-float';
      tipEl.className = 'context-tip-float';
      tipEl.setAttribute('aria-live', 'polite');
      document.body.appendChild(tipEl);
    }
    tipEl.innerHTML = `
      <div class="context-tip-float__head">
        <strong>${esc(def.title)}</strong>
        <button class="px-btn px-btn--tiny px-btn--gold" type="button" id="btn-context-tip-ok">我知道了</button>
      </div>
      <p class="context-tip-float__text">${esc(def.text)}</p>
    `;
    tipEl.hidden = false;
    tipEl.querySelector('#btn-context-tip-ok')?.addEventListener('click', () => {
      tipEl.hidden = true;
    });
  }

  function resolvePortraitPath(gender, stageKey, mood = 'happy') {
    const pool = Array.isArray(gameData?.assetsManifest?.player_portraits)
      ? gameData.assetsManifest.player_portraits
      : [];
    const exact = pool.find((p) => p.includes(`player_${gender}_${stageKey}_${mood}`));
    if (exact) return exact.startsWith('./') || exact.startsWith('assets/') ? exact : `./${exact}`;
    const anyStage = pool.find((p) => p.includes(`player_${gender}_${stageKey}_`));
    if (anyStage) return anyStage.startsWith('./') || anyStage.startsWith('assets/') ? anyStage : `./${anyStage}`;
    return `./assets/game/player_portraits/player_${gender}_${stageKey}_${mood}.png`;
  }

  function openOnboardingModal(opts = {}) {
    const { run } = getState();
    newGameMode = Boolean(opts && opts.isNewGame);
    prefTouched = false;
    draftGender = newGameMode ? 'neutral' : (run?.playerGender || 'neutral');
    draftName = newGameMode ? '林晨' : (run?.playerName || '林晨');
    draftNarrativeMode = newGameMode ? false : Boolean(run?.narrativeMode || run?.originConfig?.narrativeMode);
    draftLove = newGameMode ? '' : (run?.preferences?.love || '');
    draftDislike = newGameMode ? '' : (run?.preferences?.dislike || '');
    /* 開場簡介與主角設定合併在同一頁：標題隨情境切換，讓玩家知道自己正處於「一頁完成開局」 */
    const titleEl = document.getElementById('onboarding-title');
    if (titleEl) {
      titleEl.textContent = newGameMode
        ? '✨ 開始新人生 · 開場簡介與主角設定（一頁完成）'
        : '✨ 主角設定 · 五階段立繪與啟程導覽';
    }
    renderOnboardingModal();
    openModal('onboarding');
  }

  function renderOnboardingModal() {
    const body = document.getElementById('onboarding-modal-body');
    if (!body) return;
    const { run, meta } = getState();
    const curGender = draftGender || run?.playerGender || 'neutral';
    const curName = draftName !== null ? draftName : (run?.playerName || '林晨');
    const curNarrative = draftNarrativeMode !== null ? Boolean(draftNarrativeMode) : Boolean(run?.narrativeMode);
    const curLove = draftLove !== null ? draftLove : (run?.preferences?.love || '');
    const curDislike = draftDislike !== null ? draftDislike : (run?.preferences?.dislike || '');

    const hasBothPrefs = Boolean(curLove && curDislike && curLove !== curDislike);
    const hasPartialPref = Boolean((curLove && !curDislike) || (!curLove && curDislike));
    const requireBothNow = newGameMode || prefTouched || hasPartialPref;
    const canSubmit = requireBothNow ? hasBothPrefs : true;

    const prefHintHtml = !canSubmit
      ? `<div class="onboard-pref-warn">⚠️ 請同時選擇 <strong>1 項最熱愛</strong> 與 <strong>1 項最排斥</strong>（不可重複、不可只選其一）。</div>`
      : hasBothPrefs
        ? `<div class="onboard-pref-ok">✓ 已完成本世心態傾向設定（熱愛加心態與成長，排斥考驗心態取捨）。</div>`
        : '';

    const portraitCards = STAGE_PREVIEW.map((st) => {
      const src = resolvePortraitPath(curGender, st.key, 'happy');
      return `
        <div class="onboard-portrait-card">
          <img src="${esc(src)}" alt="${esc(st.label)}" />
          <span>${esc(st.label)}</span>
        </div>
      `;
    }).join('');

    const introBannerHtml = newGameMode
      ? `
        <div class="onboard-intro-grid">
          <div class="onboard-intro-step">
            <span class="onboard-intro-step__num">① 規劃時間</span>
            <p>點擊書檯開啟「時間背包」，把學習、工作、休養等方塊拖進格子裡。</p>
          </div>
          <div class="onboard-intro-step">
            <span class="onboard-intro-step__num">② 摯友連攜</span>
            <p>6 歲起隨人生階段認識 64 位人物，把夥伴貼在同色插頭旁可雙倍成長。</p>
          </div>
          <div class="onboard-intro-step">
            <span class="onboard-intro-step__num">③ 改寫命運</span>
            <p>上床睡覺刮開命運卡，經歷時代大事與多周目輪迴，解鎖 18 種人生結局。</p>
          </div>
        </div>
      `
      : '';

    body.innerHTML = `
      <div class="onboard-hero">
        <div class="onboard-hero__badge">${newGameMode ? '✨ 開始全新人生 · 從 6 歲啟程' : `第 ${meta?.runCount || 1} 周目 · 當前 ${Math.floor(Number(run?.age) || 6)} 歲`}</div>
        <p class="onboard-hero__desc">${
          newGameMode
            ? '設定你在這一世的名字、立繪性別風格，以及天生的「最熱愛」與「最排斥」領域，即可踏入屬於你的房間。'
            : '自訂你在這一世的姓名、五階段主角立繪與熱愛／排斥傾向，也能隨時重啟手把手新手教學。'
        }</p>
      </div>

      ${introBannerHtml}

      <div class="onboard-form-row">
        <label class="venture-field">
          <span>主角姓名</span>
          <input id="input-player-name" type="text" maxlength="16" value="${esc(curName)}" placeholder="請輸入姓名（預設：林晨）" />
        </label>
        <div class="onboard-gender-group">
          <span class="onboard-gender-lbl">外觀與立繪風格（男／女／中性 · 30 款五階段表情）</span>
          <div class="onboard-gender-btns">
            ${[
              ['male', '👦 男性'],
              ['female', '👧 女性'],
              ['neutral', '✨ 中性'],
            ]
              .map(
                ([g, lbl]) => `
              <button class="px-btn px-btn--small ${curGender === g ? 'px-btn--primary' : ''}" type="button" data-onboard-gender="${g}">
                ${lbl}
              </button>
            `
              )
              .join('')}
          </div>
        </div>
      </div>

      <div class="onboard-portraits-grid">${portraitCards}</div>

      <div class="onboard-pref-box">
        <div class="onboard-pref-box__head">
          <strong>⚖️ 本世性格傾向（必選：1 項最熱愛 ＋ 1 項最排斥）</strong>
          <button class="px-btn px-btn--tiny" type="button" id="btn-onboard-rand-pref">🎲 隨機配對</button>
        </div>
        <div class="onboard-gender-group">
          <span class="onboard-gender-lbl">💛 最熱愛（放該領域方塊：心態 +2、技能成長 +10%）</span>
          <div class="onboard-gender-btns">
            ${PREF_OPTIONS.map(
              ([k, lbl]) => `
              <button class="px-btn px-btn--tiny ${curLove === k ? 'px-btn--gold' : ''}" type="button" data-onboard-love="${k}">
                ${lbl}
              </button>`
            ).join('')}
          </div>
        </div>
        <div class="onboard-gender-group">
          <span class="onboard-gender-lbl">🌧️ 最排斥（放該領域方塊：心態 -6、正心態回復減半；家人與休養豁免）</span>
          <div class="onboard-gender-btns">
            ${PREF_OPTIONS.map(
              ([k, lbl]) => `
              <button class="px-btn px-btn--tiny ${curDislike === k ? 'px-btn--primary' : ''}" type="button" data-onboard-dislike="${k}" ${k === curLove ? 'disabled' : ''}>
                ${lbl}
              </button>`
            ).join('')}
          </div>
        </div>
        ${prefHintHtml}
      </div>

      <label class="challenge-card narrative-mode-card ${curNarrative ? 'is-selected' : ''}" style="margin-top:10px;">
        <input type="checkbox" id="chk-onboard-narrative-mode" ${curNarrative ? 'checked' : ''}>
        <div class="challenge-card__body">
          <div class="challenge-card__head">
            <strong>🌿 漫遊敘事模式（輕鬆體驗劇情與角色羈絆）</strong>
            <span class="px-tag">關閉過勞稅 · 死劫 -3 · 父母修復延至 40 歲</span>
          </div>
          <div class="challenge-card__desc">輪迴記憶點結算為標準模式 ×0.5，全部 18 種結局與 CG 圖鑑皆照常解鎖（與高難挑戰契約互斥）。</div>
        </div>
      </label>

      <div class="onboard-footer-actions">
        ${
          !newGameMode
            ? '<button class="px-btn px-btn--small" type="button" id="btn-onboard-replay-tut">🧭 重啟首回合教學</button>'
            : ''
        }
        ${
          !newGameMode && typeof openOriginBuilder === 'function'
            ? '<button class="px-btn px-btn--small px-btn--cyan" type="button" id="btn-onboard-open-ng">🌀 前往 NG+ 輪迴構築</button>'
            : ''
        }
        <button class="px-btn px-btn--gold" type="button" id="btn-onboard-save" ${canSubmit ? '' : 'disabled'}>
          ${newGameMode ? '✨ 踏入 6 歲新人生' : '✓ 儲存主角設定並進入人生'}
        </button>
      </div>
    `;

    const nameInp = body.querySelector('#input-player-name');
    if (nameInp) {
      nameInp.addEventListener('input', () => {
        draftName = nameInp.value;
      });
    }
    body.querySelectorAll('[data-onboard-gender]').forEach((btn) => {
      btn.addEventListener('click', () => {
        draftGender = btn.dataset.onboardGender;
        renderOnboardingModal();
      });
    });
    body.querySelectorAll('[data-onboard-love]').forEach((btn) => {
      btn.addEventListener('click', () => {
        prefTouched = true;
        draftLove = btn.dataset.onboardLove || '';
        if (draftLove && draftLove === draftDislike) draftDislike = '';
        renderOnboardingModal();
      });
    });
    body.querySelectorAll('[data-onboard-dislike]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const val = btn.dataset.onboardDislike || '';
        if (val && val === curLove) return;
        prefTouched = true;
        draftDislike = val;
        renderOnboardingModal();
      });
    });
    body.querySelector('#btn-onboard-rand-pref')?.addEventListener('click', () => {
      const keys = PREF_OPTIONS.map((p) => p[0]);
      const a = keys[Math.floor(Math.random() * keys.length)];
      const rest = keys.filter((k) => k !== a);
      const b = rest[Math.floor(Math.random() * rest.length)];
      prefTouched = true;
      draftLove = a;
      draftDislike = b;
      renderOnboardingModal();
    });
    body.querySelector('#chk-onboard-narrative-mode')?.addEventListener('change', (e) => {
      draftNarrativeMode = Boolean(e.target.checked);
      renderOnboardingModal();
    });
    body.querySelector('#btn-onboard-save')?.addEventListener('click', () => {
      if (requireBothNow && !hasBothPrefs) {
        showToast('請同時選擇 1 項「最熱愛」與 1 項「最排斥」領域！', 'error');
        return;
      }
      if (newGameMode && typeof actions.startFreshGameWithIdentity === 'function') {
        const res = actions.startFreshGameWithIdentity({
          name: draftName || '林晨',
          gender: curGender,
          narrativeMode: curNarrative,
          preferences: { love: curLove, dislike: curDislike },
        });
        if (!res?.ok) {
          showToast(res?.reason || '無法建立新人生，請檢查設定。', 'error');
          return;
        }
        newGameMode = false;
        if (typeof closeTitleScreen === 'function') closeTitleScreen();
        closeModal('onboarding');
        actions.markTutorialDone(false);
        tutorialPhase = 'turn1';
        tutorialStepIdx = 0;
        tutorialActive = true;
        renderAll();
        renderTutorialFloat();
        showToast(`歡迎回到 6 歲，${res.playerName}！先跟著右下角導引打開書檯吧。`, 'gold');
        if (typeof onNewGameStarted === 'function') onNewGameStarted(res);
        return;
      }
      const payload = {
        name: draftName || '林晨',
        gender: curGender,
        narrativeMode: curNarrative,
      };
      if (hasBothPrefs) {
        payload.preferences = { love: curLove, dislike: curDislike };
      }
      const res = actions.setPlayerIdentity(payload);
      if (!res?.ok) {
        showToast(res?.reason || '儲存失敗', 'error');
        return;
      }
      showToast(
        res.narrativeMode
          ? `已更新主角設定：${res.playerName}（漫遊敘事模式已開啟）`
          : `已更新主角設定：${res.playerName}`,
        'gold'
      );
      closeModal('onboarding');
      renderAll();
    });
    body.querySelector('#btn-onboard-replay-tut')?.addEventListener('click', () => {
      actions.markTutorialDone(false);
      tutorialStepIdx = 0;
      tutorialActive = true;
      closeModal('onboarding');
      renderTutorialFloat();
      showToast('已重啟首回合手把手教學！', 'info');
    });
    body.querySelector('#btn-onboard-open-ng')?.addEventListener('click', () => {
      closeModal('onboarding');
      if (typeof openOriginBuilder === 'function') openOriginBuilder();
    });
  }

  function renderTutorialFloat() {
    const el = document.getElementById('tutorial-guide-float');
    if (!el) return;
    const { run, meta } = getState();
    const steps = tutorialPhase === 'turn2_companion' ? TURN2_COMPANION_STEPS : TURN1_TUTORIAL_STEPS;

    const titleEl = document.getElementById('title-screen');
    const titleOpen = Boolean(titleEl && !titleEl.hidden);
    const onboardEl = document.getElementById('modal-onboarding');
    const onboardOpen = Boolean(onboardEl && !onboardEl.hidden);
    const blockingModalOpen = ['modal-scratchcard', 'modal-turn-settle', 'modal-event', 'modal-classmate-intro'].some(
      (id) => {
        const m = document.getElementById(id);
        return Boolean(m && !m.hidden);
      }
    );

    /* 只有真正開始人生（曾進入房間）之後才自動顯示教學，避免在主角設定／首頁就彈出來 */
    const autoEligible =
      Boolean(meta?.uiPrefs?.onboardingShown) &&
      !titleOpen &&
      !onboardOpen &&
      !blockingModalOpen &&
      !meta?.tutorialDone &&
      Number(meta?.runCount || 1) === 1 &&
      Number(run?.turn || 1) === 1 &&
      tutorialPhase === 'turn1' &&
      run?.alive;

    if (blockingModalOpen || (!autoEligible && !tutorialActive) || steps.length === 0) {
      el.hidden = true;
      clearSpotlight();
      return;
    }

    tutorialActive = true;
    const idx = Math.max(0, Math.min(steps.length - 1, tutorialStepIdx));
    const step = steps[idx];

    clearSpotlight();

    const headTitle =
      tutorialPhase === 'turn2_companion'
        ? `👥 親友與插頭教學（${idx + 1} / ${steps.length}）`
        : `🧭 新手導引（${idx + 1} / ${steps.length}）`;

    el.hidden = false;
    const bpOpen = Boolean(document.getElementById('modal-backpack') && !document.getElementById('modal-backpack').hidden);
    el.classList.toggle('is-backpack-bar', bpOpen);

    const targetEl = step.target ? document.querySelector(step.target) : null;
    if (targetEl) targetEl.classList.add('tutorial-spotlight-ring');

    const navBtnsHtml = `
      ${idx > 0 ? '<button class="px-btn px-btn--tiny" type="button" id="btn-tut-prev">上一步</button>' : ''}
      ${
        idx < steps.length - 1
          ? '<button class="px-btn px-btn--tiny px-btn--gold" type="button" id="btn-tut-next">下一步 →</button>'
          : '<button class="px-btn px-btn--tiny px-btn--primary" type="button" id="btn-tut-finish">✓ 我懂了</button>'
      }
    `;

    el.innerHTML = bpOpen
      ? `
      <div class="tut-card__head">
        <strong>${headTitle} · ${esc(step.title)}</strong>
        <div class="tut-card__nav">
          ${navBtnsHtml}
          <button class="px-btn px-btn--tiny" type="button" id="btn-tut-skip">略過</button>
        </div>
      </div>
      <p class="tut-card__text">${esc(step.text)}</p>
      `
      : `
      <div class="tut-card__head">
        <strong>${headTitle}</strong>
        <button class="px-btn px-btn--tiny" type="button" id="btn-tut-skip">略過</button>
      </div>
      <div class="tut-card__title">${esc(step.title)}</div>
      <p class="tut-card__text">${esc(step.text)}</p>
      ${
        step.ctaLabel
          ? `<div class="tut-card__cta-row"><button class="px-btn px-btn--small px-btn--gold" type="button" id="btn-tut-cta">${esc(step.ctaLabel)}</button></div>`
          : ''
      }
      <div class="tut-card__actions">
        <button class="px-btn px-btn--tiny" type="button" id="btn-tut-identity">🎨 主角設定</button>
        <div class="tut-card__nav">
          ${navBtnsHtml}
        </div>
      </div>
    `;

    el.querySelector('#btn-tut-cta')?.addEventListener('click', () => {
      if (typeof onTutorialCta === 'function' && step.ctaAction) {
        onTutorialCta(step.ctaAction);
      }
    });
    el.querySelector('#btn-tut-skip')?.addEventListener('click', () => {
      tutorialActive = false;
      actions.markTutorialDone(true);
      clearSpotlight();
      el.hidden = true;
      showToast('已略過教學，隨時可從「✨ 啟程／導覽」重新開啟。', 'info');
    });
    el.querySelector('#btn-tut-prev')?.addEventListener('click', () => {
      tutorialStepIdx = Math.max(0, idx - 1);
      renderTutorialFloat();
    });
    el.querySelector('#btn-tut-next')?.addEventListener('click', () => {
      tutorialStepIdx = Math.min(steps.length - 1, idx + 1);
      renderTutorialFloat();
    });
    el.querySelector('#btn-tut-finish')?.addEventListener('click', () => {
      tutorialActive = false;
      if (tutorialPhase === 'turn2_companion') {
        actions.markTutorialDone(true);
        showToast('🎉 新手教學全部完成！盡情探索這一生的人脈與命運吧。', 'gold');
      } else {
        showToast('第 1 回合教學完成！進入 6.5 歲後還會解鎖同班同學與插頭連攜教學。', 'gold');
      }
      clearSpotlight();
      el.hidden = true;
    });
    el.querySelector('#btn-tut-identity')?.addEventListener('click', () => {
      openOnboardingModal({ isNewGame: false });
    });
  }

  function startCompanionTutorial() {
    const { meta } = getState();
    if (meta?.tutorialDone) return;
    tutorialPhase = 'turn2_companion';
    tutorialStepIdx = 0;
    tutorialActive = true;
    renderTutorialFloat();
  }

  function notifyTutorialAction(actionName) {
    if (!tutorialActive) return;
    const steps = tutorialPhase === 'turn2_companion' ? TURN2_COMPANION_STEPS : TURN1_TUTORIAL_STEPS;
    const idxOf = (id) => {
      const i = steps.findIndex((s) => s.id === id);
      return i < 0 ? 0 : i;
    };
    const curId = steps[Math.max(0, Math.min(steps.length - 1, tutorialStepIdx))]?.id;

    if (tutorialPhase === 'turn1') {
      if (actionName === 'open_backpack' && curId === 'open_desk') {
        tutorialStepIdx = idxOf('place_block');
        renderTutorialFloat();
      } else if (actionName === 'place_block' || actionName === 'place_npc') {
        if (curId === 'place_block') {
          tutorialStepIdx = idxOf('finish_turn');
          renderTutorialFloat();
        }
      } else if (actionName === 'finish_turn') {
        // 第 1 回合結束後先收起，保留未完成狀態等待第 2 回合（6.5 歲）認識同班同學後銜接親友與插頭教學
        tutorialActive = false;
        clearSpotlight();
        const el = document.getElementById('tutorial-guide-float');
        if (el) el.hidden = true;
      }
    } else if (tutorialPhase === 'turn2_companion') {
      if ((actionName === 'open_npc_cat' || actionName === 'open_backpack') && tutorialStepIdx === 0) {
        tutorialStepIdx = 1;
        renderTutorialFloat();
      } else if (actionName === 'place_npc' || actionName === 'finish_turn') {
        tutorialActive = false;
        actions.markTutorialDone(true);
        clearSpotlight();
        const el = document.getElementById('tutorial-guide-float');
        if (el) el.hidden = true;
        showToast('🎉 學會親友方塊與插頭連攜了！全部新手教學圓滿完成。', 'gold');
      }
    }
  }

  return {
    openOnboardingModal,
    renderOnboardingModal,
    renderTutorialFloat,
    notifyTutorialAction,
    startCompanionTutorial,
    showContextTip,
  };
}
