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
    targets: ['[data-object="desk"]'],
    requireAction: 'open_backpack',
    gateHint: '👆 請點擊框內的「書檯」打開時間背包',
    title: '第 1 步：時間有限，人生就是取捨',
    text: '你的人生被濃縮成一張張時間畫布——每一格都是這半年的真實光陰，填滿就不能再塞；成長、休息與陪伴永遠需要取捨。先點「書檯」打開時間背包吧！',
    ctaLabel: '👉 立即打開書檯',
    ctaAction: 'open_backpack',
  },
  {
    id: 'move_mandatory',
    target: '#backpack-grid',
    targets: ['#backpack-grid', '#bp-float-bar'],
    requireAction: 'move_mandatory',
    gateHint: '🔄 請拖移或點選強制方塊並轉一轉（按 R／旋轉鈕）',
    title: '第 2 步：人生逃避不了的「強制方塊」',
    text: '在每一個時段，都會有一些責任是不能逃避的——6 歲時，你一定要上課，也一定要跟家庭互動（家務與通勤），逃避不了。試著拖移或點選棋盤裡的強制方塊並轉一轉，把插頭轉向好接通的方向！',
    ctaLabel: null,
    ctaAction: null,
  },
  {
    id: 'place_block',
    target: '#block-palette',
    targets: ['#block-palette', '#backpack-grid'],
    requireAction: 'place_block',
    gateHint: '🧩 請從左側拖 1 個活動方塊放進中間棋盤空格',
    title: '第 3 步：大塊高回報，點 ↻ 旋轉再拖入',
    text: '越大的活動方塊回報越高也越佔空間。從左側拖 1 個活動方塊進中間空格，點卡片右上角「↻」（或按 R）可先旋轉方向再拖出！',
    ctaLabel: null,
    ctaAction: null,
  },
  {
    id: 'finish_turn',
    target: '#backpack-vitals-bar',
    targets: ['#backpack-vitals-bar', '#backpack-summary'],
    requireAction: null,
    gateHint: null,
    title: '第 4 步：讀懂上下即時結算，記得留空位休息',
    text: '看棋盤上方 4 維狀態（精力不夠會過勞鎖格、心態影響效率、健康是壽命底線、金錢支撐花費）與下方預期收穫；點「✓ 我懂了」即可自由補 1 個休養方塊並確認排程！',
    ctaLabel: null,
    ctaAction: null,
  },
];

const TURN2_COMPANION_STEPS = [
  {
    id: 'open_npc_tab',
    target: '#backpack-npc-panel',
    targets: ['[data-object="desk"]'],
    bpTargets: ['#backpack-npc-panel'],
    requireAction: 'open_backpack',
    gateHint: '👥 請點擊「書檯」打開時間背包查看右側親友',
    title: '親友教學 1/2：獨行快，同行遠',
    text: '你在小學結識了同班同學！打開時間背包，看右側「👥 親友方塊」專區——那裡直接列出每位夥伴的關係、好感與可借詞條。',
    ctaLabel: '👥 打開書檯看右側親友方塊',
    ctaAction: 'open_backpack_npc',
  },
  {
    id: 'link_ports',
    target: '#backpack-grid',
    targets: ['#backpack-grid', '#backpack-npc-panel'],
    requireAction: 'place_npc',
    gateHint: '🤝 請從右側拖 1 位親友方塊進棋盤，貼齊同色插頭',
    title: '親友教學 2/2：對齊同色插頭，接通連攜光橋！',
    text: '從右側把同班同學方塊拖到活動（含強制方塊）旁邊，讓邊緣的「同色插頭」或白色萬用插頭相鄰緊貼；點卡片「↻」或按 R 可旋轉方向。亮起光橋即可雙倍成長並培養情誼！',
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
  npc_invite_block: {
    title: '💌 首次出現限時 NPC 邀約方塊',
    text: '右欄出現了限時專屬事件方塊（過期即錯過）！必須先將該親友的陪伴方塊放入棋盤才會解鎖，兩者同時在場結算就能觸發專屬劇情並刻錄共同回憶。',
  },
  npc_silhouette_clues: {
    title: '🔮 首次發現未結識人物剪影線索',
    text: '不同人生路線會遇見不同夥伴！展開電話簿下方的「未結識剪影與邂逅線索」，即可查看走哪條技能或活動路線能邂逅還沒認識的關鍵人物。',
  },
  ports_unlock_13: {
    title: '🔌 13 歲解鎖：四色插頭與不同人物喜好',
    text: '長大後每個人都有自己的興趣與步調（藍學習／紫藝文／黃社交／綠理財）！現在起需把人物與活動的「同色插頭」或白色萬用插頭轉向對齊，才會亮起連攜光橋（也可用「✨ 幫我排程」一鍵對齊）。',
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
  let prologueStep = 0; // 0..4 五幕重生開場劇情
  let prologueSkipped = false;
  let tutorialPhase = 'turn1'; // 'turn1' | 'turn2_companion'
  let tutorialStepIdx = 0;
  let tutorialActive = false;

  let spotlightSelectors = null;
  let spotlightResizeBound = false;

  function ensureSpotlightLayer() {
    let layer = document.getElementById('tutorial-spotlight-layer');
    if (!layer) {
      layer = document.createElement('div');
      layer.id = 'tutorial-spotlight-layer';
      layer.className = 'tut-spotlight-layer';
      layer.hidden = true;
      layer.innerHTML = `
        <div class="tut-spotlight-scrim" data-scrim="top"></div>
        <div class="tut-spotlight-scrim" data-scrim="bottom"></div>
        <div class="tut-spotlight-scrim" data-scrim="left"></div>
        <div class="tut-spotlight-scrim" data-scrim="right"></div>
        <div class="tut-spotlight-frame" aria-hidden="true"></div>
      `;
      layer.addEventListener('click', (e) => {
        if (e.target && e.target.classList && e.target.classList.contains('tut-spotlight-scrim')) {
          const frame = layer.querySelector('.tut-spotlight-frame');
          if (frame) {
            frame.classList.remove('is-nudge');
            void frame.offsetWidth;
            frame.classList.add('is-nudge');
          }
        }
      });
      document.body.appendChild(layer);
    }
    if (!spotlightResizeBound) {
      spotlightResizeBound = true;
      window.addEventListener('resize', () => {
        if (spotlightSelectors) positionSpotlightMask(spotlightSelectors);
      });
    }
    return layer;
  }

  function positionSpotlightMask(selectors) {
    const layer = ensureSpotlightLayer();
    const list = Array.isArray(selectors) ? selectors : selectors ? [selectors] : [];
    const rects = [];
    for (const sel of list) {
      const el = document.querySelector(sel);
      if (!el || el.hidden) continue;
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) rects.push(r);
    }
    if (rects.length === 0) {
      layer.hidden = true;
      return;
    }
    const pad = 8;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const left = Math.max(0, Math.floor(Math.min(...rects.map((r) => r.left)) - pad));
    const top = Math.max(0, Math.floor(Math.min(...rects.map((r) => r.top)) - pad));
    const right = Math.min(vw, Math.ceil(Math.max(...rects.map((r) => r.right)) + pad));
    const bottom = Math.min(vh, Math.ceil(Math.max(...rects.map((r) => r.bottom)) + pad));
    const width = Math.max(0, right - left);
    const height = Math.max(0, bottom - top);

    const sTop = layer.querySelector('[data-scrim="top"]');
    const sBot = layer.querySelector('[data-scrim="bottom"]');
    const sLeft = layer.querySelector('[data-scrim="left"]');
    const sRight = layer.querySelector('[data-scrim="right"]');
    const frame = layer.querySelector('.tut-spotlight-frame');

    sTop.style.cssText = `top:0;left:0;width:100vw;height:${top}px;`;
    sBot.style.cssText = `top:${bottom}px;left:0;width:100vw;height:${Math.max(0, vh - bottom)}px;`;
    sLeft.style.cssText = `top:${top}px;left:0;width:${left}px;height:${height}px;`;
    sRight.style.cssText = `top:${top}px;left:${right}px;width:${Math.max(0, vw - right)}px;height:${height}px;`;
    frame.style.cssText = `top:${top}px;left:${left}px;width:${width}px;height:${height}px;`;
    layer.hidden = false;
  }

  function clearSpotlight() {
    spotlightSelectors = null;
    document.querySelectorAll('.tutorial-spotlight-ring').forEach((el) => {
      el.classList.remove('tutorial-spotlight-ring');
    });
    const layer = document.getElementById('tutorial-spotlight-layer');
    if (layer) layer.hidden = true;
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

  function resolveChildRoomPreview() {
    return './assets/game/cg/events/evt_life_rebirth_memory_room.png';
  }

  function openOnboardingModal(opts = {}) {
    const { run } = getState();
    newGameMode = Boolean(opts && opts.isNewGame);
    prefTouched = false;
    prologueStep = 0;
    prologueSkipped = false;
    draftGender = newGameMode ? 'neutral' : (run?.playerGender || 'neutral');
    draftName = newGameMode ? '林晨' : (run?.playerName || '林晨');
    draftNarrativeMode = newGameMode ? false : Boolean(run?.narrativeMode || run?.originConfig?.narrativeMode);
    draftLove = newGameMode ? '' : (run?.preferences?.love || '');
    draftDislike = newGameMode ? '' : (run?.preferences?.dislike || '');
    const titleEl = document.getElementById('onboarding-title');
    if (titleEl) {
      titleEl.textContent = newGameMode
        ? '🌙 重生序章 · 回到 6 歲那年'
        : '✨ 主角設定 · 五階段立繪與啟程導覽';
    }
    renderOnboardingModal();
    openModal('onboarding');
  }

  function commitNewOrUpdatedIdentity({ curGender, curName, curNarrative, curLove, curDislike, hasBothPrefs, requireBothNow }) {
    if (requireBothNow && !hasBothPrefs) {
      showToast('請同時選擇 1 項「最熱愛」與 1 項「最排斥」領域！', 'error');
      return;
    }
    if (newGameMode && typeof actions.startFreshGameWithIdentity === 'function') {
      const res = actions.startFreshGameWithIdentity({
        name: curName || '林晨',
        gender: curGender,
        narrativeMode: curNarrative,
        preferences: { love: curLove, dislike: curDislike },
      });
      if (!res?.ok) {
        showToast(res?.reason || '無法建立新人生，請檢查設定。', 'error');
        return;
      }
      newGameMode = false;
      prologueStep = 0;
      prologueSkipped = false;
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
      name: curName || '林晨',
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
  }

  function renderRebirthPrologue(body, ctx) {
    const { curGender, curName, curNarrative, curLove, curDislike, hasBothPrefs } = ctx;
    const prologueCg = `./assets/game/cg/events/evt_prologue_0${Math.min(5, Math.max(1, prologueStep + 1))}.jpg`;
    actions?.unlockCg?.(prologueCg);
    const stepLabels = ['病床彌留', '鏡中醒來', '重返童年', '今生誓願', '前世殘影'];
    const dotsHtml = stepLabels
      .map(
        (lbl, idx) => `
          <span class="prologue-dot${idx === prologueStep ? ' is-current' : idx < prologueStep ? ' is-done' : ''}">
            <i class="prologue-dot__num">${idx + 1}</i>
            <span class="prologue-dot__lbl">${lbl}</span>
          </span>
        `
      )
      .join('');

    let sceneHtml = '';
    if (prologueStep === 0) {
      sceneHtml = `
        <div class="prologue-scene prologue-scene--bed" data-prologue-step="0">
          <div class="prologue-scene__eyebrow">序章 1/5 · 病床上的最後一頁</div>
          <h3 class="prologue-scene__title">「……如果，能重來一次就好了……」</h3>
          <div class="prologue-room-grid">
            <div class="prologue-room-preview">
              <img src="./assets/game/cg/events/evt_prologue_01.jpg" alt="病床彌留" class="prologue-room-img" />
              <div class="prologue-calendar-tag">🏥 庸碌一生的盡頭</div>
            </div>
            <div class="prologue-story">
              <p>消毒水的氣味在鼻尖漸漸淡去，床畔監護儀的滴答聲越來越遠。</p>
              <p>你閉上眼，回想起這庸碌的一生——為了應付眼前的瑣事日復一日，錯過了真正想鑽研的本事、沒能抓住幾次改寫命運的時代浪潮，連身邊最在乎的人，都來不及好好陪伴。</p>
              <p>太多想做的事還沒有動手，太多遺憾卡在胸口。意識沉入黑暗前的最後一念，只剩下微弱的不甘：</p>
              <blockquote class="prologue-quote">「要是能回到最初……我絕不會再這樣渾渾噩噩過完這輩子。」</blockquote>
            </div>
          </div>
          <div class="prologue-actions">
            <button class="px-btn px-btn--gold" type="button" id="btn-prologue-next">閉上雙眼，沉入黑暗 →</button>
          </div>
        </div>
      `;
    } else if (prologueStep === 1) {
      const childPortrait = resolvePortraitPath(curGender, 'child', 'normal');
      sceneHtml = `
        <div class="prologue-scene prologue-scene--mirror" data-prologue-step="1">
          <div class="prologue-scene__eyebrow">序章 2/5 · 睜開眼，鏡子裡的孩子</div>
          <h3 class="prologue-scene__title">這雙手……怎麼變這麼小？</h3>
          <div class="prologue-banner">
            <img src="./assets/game/cg/events/evt_prologue_02.jpg" alt="重返清晨房間" class="prologue-banner__img" />
          </div>
          <div class="prologue-mirror-grid">
            <div class="prologue-mirror-frame">
              <img src="${esc(childPortrait)}" alt="6 歲鏡中模樣" class="prologue-mirror-img" />
              <span class="prologue-mirror-caption">鏡中的自己（6 歲）</span>
            </div>
            <div class="prologue-mirror-side">
              <div class="prologue-story">
                <p>晨光刺進眼皮，你猛然睜開雙眼。原本佈滿皺紋與針孔的雙手，此刻竟成了一雙小小的孩童手掌。</p>
                <p>你跌跌撞撞爬下床，走到老立鏡前，看著鏡子裡稚氣未脫的臉龐——</p>
              </div>
              <div class="onboard-gender-group">
                <span class="onboard-gender-lbl">鏡子裡的你，是哪一種模樣？</span>
                <div class="onboard-gender-btns">
                  ${[
                    ['male', '👦 小男孩'],
                    ['female', '👧 小女孩'],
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
              <label class="venture-field prologue-name-field">
                <span>這一世的名字</span>
                <input id="input-player-name" type="text" maxlength="16" value="${esc(curName)}" placeholder="請輸入姓名（預設：林晨）" />
              </label>
            </div>
          </div>
          <div class="prologue-actions">
            <button class="px-btn px-btn--small" type="button" id="btn-prologue-prev">← 上一幕</button>
            <button class="px-btn px-btn--gold" type="button" id="btn-prologue-next">轉頭看看這間房間 →</button>
          </div>
        </div>
      `;
    } else if (prologueStep === 2) {
      const roomImg = resolveChildRoomPreview();
      sceneHtml = `
        <div class="prologue-scene prologue-scene--room" data-prologue-step="2">
          <div class="prologue-scene__eyebrow">序章 3/5 · 泛黃日曆與童年房間</div>
          <h3 class="prologue-scene__title">這不是夢——我真的重生回到 6 歲了！</h3>
          <div class="prologue-room-grid">
            <div class="prologue-room-preview">
              <img src="./assets/game/cg/events/evt_prologue_03.jpg" alt="童年房間與日曆" class="prologue-room-img" />
              <div class="prologue-calendar-tag">📅 6 歲 · 春季 · 第 1 回合</div>
            </div>
            <div class="prologue-story">
              <p>你轉身望向書檯上的撕頁日曆、斑駁的木頭書架，還有窗外那片記憶裡早已拆遷的老社區天空。</p>
              <p>牆上的掛曆清清楚楚印著你 <strong>6 歲那年的春天</strong>。熟悉的地板紋路、陽光灑在床單上的溫度，全都真實得讓人發抖。</p>
              <blockquote class="prologue-quote">「老天真的給了我第二次機會……這間房間、這條人生路，我全都回來了！」</blockquote>
            </div>
          </div>
          <div class="prologue-actions">
            <button class="px-btn px-btn--small" type="button" id="btn-prologue-prev">← 上一幕</button>
            <button class="px-btn px-btn--gold" type="button" id="btn-prologue-next">深吸一口氣，下定決心 →</button>
          </div>
        </div>
      `;
    } else if (prologueStep === 3) {
      const prefHintHtml = !hasBothPrefs
        ? `<div class="onboard-pref-warn">⚠️ 請同時選擇 <strong>1 項今生最熱愛</strong> 與 <strong>1 項最抗拒</strong>（不可重複）。</div>`
        : `<div class="onboard-pref-ok">✓ 誓願已定：今生全心投入熱愛，也記住自己最排斥的事。</div>`;
      sceneHtml = `
        <div class="prologue-scene prologue-scene--vow" data-prologue-step="3">
          <div class="prologue-scene__eyebrow">序章 4/5 · 痛定思痛，許下今生誓願</div>
          <h3 class="prologue-scene__title">這一輩子，我一定要彌補所有遺憾！</h3>
          <div class="prologue-banner">
            <img src="./assets/game/cg/events/evt_prologue_04.jpg" alt="立下今生誓願" class="prologue-banner__img" />
          </div>
          <div class="prologue-story">
            <p>你坐在床沿胡思亂想了好一會兒，心跳才漸漸平復。上輩子什麼都想兼顧、最後什麼都沒做成；這一次，你握緊拳頭在心底立下最清晰的誓言——</p>
          </div>
          <div class="onboard-pref-box">
            <div class="onboard-pref-box__head">
              <strong>⚖️ 今生誓願（必選：1 項最熱愛 ＋ 1 項最抗拒）</strong>
              <button class="px-btn px-btn--tiny" type="button" id="btn-onboard-rand-pref">🎲 交給直覺</button>
            </div>
            <div class="onboard-gender-group">
              <span class="onboard-gender-lbl">💛「這一輩子，我下定決心要全力投入……」<small>（放該領域方塊：心態 +2、技能成長 +10%）</small></span>
              <div class="onboard-gender-btns">
                ${PREF_OPTIONS.map(
                  ([k, lbl]) => `
                  <button class="px-btn px-btn--small ${curLove === k ? 'px-btn--gold' : ''}" type="button" data-onboard-love="${k}">
                    ${lbl}
                  </button>`
                ).join('')}
              </div>
              ${(() => {
                const routeHints = {
                  study: '📘 學習線：易結識學霸／醫研圈人物，解鎖高分獎學金與頂尖學術期刊。',
                  work: '💼 工作／投資線：易結識商界與創投圈人物，直通個人創業 IPO 與家族辦公室。',
                  art: '🎨 藝術線：易結識藝文與演藝圈人物，解鎖畫展策展與暢銷作品。',
                  social: '💬 社交線：易拓寬多元生活圈，獲得更多人物引薦減免與摯友連攜。',
                };
                return curLove && routeHints[curLove]
                  ? `<div class="onboard-route-hint">${esc(routeHints[curLove])}</div>`
                  : '';
              })()}
            </div>
            <div class="onboard-gender-group">
              <span class="onboard-gender-lbl">🌧️「這一輩子，我不再沉迷、最抗拒……」<small>（放該領域方塊：心態 -6、正心態回復減半；家人與休養豁免）</small></span>
              <div class="onboard-gender-btns">
                ${PREF_OPTIONS.map(
                  ([k, lbl]) => `
                  <button class="px-btn px-btn--small ${curDislike === k ? 'px-btn--primary' : ''}" type="button" data-onboard-dislike="${k}" ${k === curLove ? 'disabled' : ''}>
                    ${lbl}
                  </button>`
                ).join('')}
              </div>
            </div>
            ${prefHintHtml}
          </div>
          <div class="prologue-actions">
            <button class="px-btn px-btn--small" type="button" id="btn-prologue-prev">← 上一幕</button>
            <button class="px-btn px-btn--gold" type="button" id="btn-prologue-next" ${hasBothPrefs ? '' : 'disabled'}>回想前世殘存的記憶 →</button>
          </div>
        </div>
      `;
    } else {
      sceneHtml = `
        <div class="prologue-scene prologue-scene--memory" data-prologue-step="4">
          <div class="prologue-scene__eyebrow">序章 5/5 · 正在褪色的前世記憶</div>
          <h3 class="prologue-scene__title">父母離婚的那一年……還有能賺大錢的模糊記憶</h3>
          <div class="prologue-banner">
            <img src="./assets/game/cg/events/evt_prologue_05.jpg" alt="正在消散的前世記憶碎片" class="prologue-banner__img" />
          </div>
          <div class="prologue-story">
            <p>你努力想把上輩子所有大事背下來，記憶卻像潮水般飛快褪色，只剩兩段最深的殘影——</p>
            <p>其一，是<strong>上一輩子父母離婚的那個陰雨天</strong>。你隱約記得那個年紀家裡爆發了無法挽回的裂痕……這一世，你想用哪種步調面對命運？</p>
          </div>

          <div class="prologue-mode-grid">
            <button class="prologue-mode-card${!curNarrative ? ' is-selected' : ''}" type="button" data-prologue-mode="standard">
              <div class="prologue-mode-card__head">
                <strong>⚔️ 標準人生模式</strong>
                <span class="px-tag">輪迴點 ×1.0</span>
              </div>
              <p>直面原本的過勞壓力、時代死劫與父母婚姻危機，親手在有限時間裡逆轉命運。</p>
            </button>
            <button class="prologue-mode-card${curNarrative ? ' is-selected' : ''}" type="button" data-prologue-mode="narrative">
              <div class="prologue-mode-card__head">
                <strong>🌿 漫遊敘事模式</strong>
                <span class="px-tag">關閉過勞稅 · 死劫 -3 · 父母修復延至 40 歲</span>
              </div>
              <p>輕鬆體驗劇情、親友羈絆與全部 18 種結局（輪迴記憶點結算為 ×0.5）。</p>
            </button>
          </div>

          <label class="prologue-hidden-chk" aria-hidden="true">
            <input type="checkbox" id="chk-onboard-narrative-mode" ${curNarrative ? 'checked' : ''}>
          </label>

          <div class="prologue-fragments" aria-label="前世致富記憶碎片">
            <div class="prologue-fragments__head">✦ 腦海一閃而過的模糊財富記憶（字句正在消散……）</div>
            <div class="prologue-fragments__chips">
              <span class="prologue-frag-chip">「……好像要買……網█股……？」</span>
              <span class="prologue-frag-chip">「……那串叫比█的……會暴漲……？」</span>
              <span class="prologue-frag-chip">「……2008 大家都拋售時……買進……？」</span>
              <span class="prologue-frag-chip">「……市中心那棟……老地皮……？」</span>
            </div>
            <p class="prologue-fragments__note">細節已經模糊得抓不住了……等時代浪潮真正捲起那天，再靠今生的眼界與直覺去把握吧！</p>
          </div>

          <div class="prologue-actions">
            <button class="px-btn px-btn--small" type="button" id="btn-prologue-prev">← 上一幕</button>
            <button class="px-btn px-btn--gold" type="button" id="btn-onboard-save" ${hasBothPrefs ? '' : 'disabled'}>
              ✨ 睜開雙眼，正式展開 6 歲人生
            </button>
          </div>
        </div>
      `;
    }

    body.innerHTML = `
      <div class="prologue-shell">
        <div class="prologue-topbar">
          <div class="prologue-dots">${dotsHtml}</div>
          <button class="px-btn px-btn--tiny" type="button" id="btn-prologue-skip">⚡ 跳過劇情直接設定</button>
        </div>
        ${sceneHtml}
      </div>
    `;

    body.querySelector('#btn-prologue-skip')?.addEventListener('click', () => {
      prologueSkipped = true;
      const titleEl = document.getElementById('onboarding-title');
      if (titleEl) titleEl.textContent = '✨ 開始新人生 · 開場簡介與主角設定（一頁完成）';
      renderOnboardingModal();
    });
    body.querySelector('#btn-prologue-prev')?.addEventListener('click', () => {
      prologueStep = Math.max(0, prologueStep - 1);
      renderOnboardingModal();
    });
    body.querySelector('#btn-prologue-next')?.addEventListener('click', () => {
      if (prologueStep === 3 && !hasBothPrefs) {
        showToast('請先選擇 1 項最熱愛與 1 項最抗拒！', 'error');
        return;
      }
      prologueStep = Math.min(4, prologueStep + 1);
      renderOnboardingModal();
    });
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
    body.querySelectorAll('[data-prologue-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        draftNarrativeMode = btn.dataset.prologueMode === 'narrative';
        renderOnboardingModal();
      });
    });
    body.querySelector('#chk-onboard-narrative-mode')?.addEventListener('change', (e) => {
      draftNarrativeMode = Boolean(e.target.checked);
      renderOnboardingModal();
    });
    body.querySelector('#btn-onboard-save')?.addEventListener('click', () => {
      commitNewOrUpdatedIdentity({
        curGender,
        curName: draftName !== null ? draftName : curName,
        curNarrative,
        curLove,
        curDislike,
        hasBothPrefs,
        requireBothNow: true,
      });
    });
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

    if (newGameMode && !prologueSkipped) {
      renderRebirthPrologue(body, {
        curGender,
        curName,
        curNarrative,
        curLove,
        curDislike,
        hasBothPrefs,
      });
      return;
    }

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

      <label class="challenge-card narrative-mode-card ${curNarrative ? 'is-selected' : ''}">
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
      commitNewOrUpdatedIdentity({
        curGender,
        curName: draftName !== null ? draftName : curName,
        curNarrative,
        curLove,
        curDislike,
        hasBothPrefs,
        requireBothNow,
      });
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

    const activeTargets = bpOpen && Array.isArray(step.bpTargets)
      ? step.bpTargets
      : Array.isArray(step.targets)
        ? step.targets
        : step.target
          ? [step.target]
          : [];
    spotlightSelectors = activeTargets;
    positionSpotlightMask(activeTargets);
    window.requestAnimationFrame(() => {
      if (spotlightSelectors === activeTargets) positionSpotlightMask(activeTargets);
    });

    const isGated = Boolean(step.requireAction);
    const navBtnsHtml = `
      ${idx > 0 ? '<button class="px-btn px-btn--tiny" type="button" id="btn-tut-prev">上一步</button>' : ''}
      ${
        isGated
          ? `<span class="tut-card__gate-hint">${esc(step.gateHint || '請完成框內操作繼續')}</span>`
          : idx < steps.length - 1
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
        tutorialStepIdx = idxOf('move_mandatory');
        renderTutorialFloat();
      } else if (actionName === 'move_mandatory' && curId === 'move_mandatory') {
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
