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
    requireAction: 'open_backpack',
    gateHint: '👆 請點擊「書檯」打開時間背包',
    title: '啟程指引：點書檯打開「時間背包」',
    text: '你的人生被濃縮成一張張時間畫布——每一格都是這半年的真實光陰。先點擊房間裡的「書檯」（或下方按鈕），讓我們展開時間背包教學！',
    ctaLabel: '👉 立即打開書檯',
    ctaAction: 'open_backpack',
  },
  {
    id: 'what_is_bp',
    badge: '📖 時間背包指南 · 1/6',
    title: '1. 甚麼是「時間背包」？',
    text: '這張棋盤代表你在這個人生階段能夠自由支配的時間（童年 5×5 → 少年 6×6 → 成年 7×7）。每一格都珍貴有限，填滿就不能再塞——成長、賺錢、休息與陪人，永遠需要取捨。',
    visual: '🧳 格子有限 → 無法全部都要，學會把時間花在最重要的事！',
  },
  {
    id: 'mandatory_blocks',
    badge: '📌 時間背包指南 · 2/6',
    title: '2. 甚麼是「固定責任方塊」？',
    text: '棋盤裡標記鎖頭的方塊，是你在這個年紀無法逃避的人生責任——例如 6 歲必須「上課」與做「家務」。它們不能直接移除，但你可以按住拖移換位置，長大有錢後也可花錢外判！',
    visual: '🔒 固定責任雖不可刪，但能「拖移讓路」或「旋轉調整形狀」。',
  },
  {
    id: 'move_rotate',
    badge: '🔄 時間背包指南 · 3/6',
    title: '3. 如何移動、放入與旋轉方塊？',
    text: '從左欄拖出活動方塊放入空格（手機可直接點選方塊再點空格放入）。想轉方向拼進空位，點卡片右上角「↻」、右鍵點擊方塊或按鍵盤 R 都可以；懶得拼也可以用左下角「✨ 幫我排程」一鍵排好！',
    visual: '🖱️ 拖放 / 點放 · ↻ 或 R 旋轉拼圖 · ✨ 一鍵幫我排程',
  },
  {
    id: 'activity_vitals',
    badge: '📊 時間背包指南 · 4/6',
    title: '4. 選擇活動與上方 4 維即時變化',
    text: '左側「可用方塊」列出本階段能做的事（大塊通常回報更高！）。放入棋盤後，請隨時瞄一眼上方 4 維狀態條（精力、金錢、健康、心態）與預計＋／－淨變化，下方則會統計預期技能與屬性收穫。',
    visual: '⚡ 留意上方「目前 → 預計（±淨值）」避免透支！',
  },
  {
    id: 'low_vitals',
    badge: '⚠️ 時間背包指南 · 5/6',
    title: '5. 精力、心態、健康過低的後果',
    text: '別把角色逼到極限！精力過低會讓技能成長 -30%、檢定變難；心態過低會令親友好感與現金流大打折扣；健康過低不但縮短壽命，跌破警戒更會強制住院並鎖死下回合背包格！',
    visual: '🏥 過勞硬塞 ＝ 下回合鎖格 ＋ 效率暴跌 ＋ 可能強制住院',
  },
  {
    id: 'rest_important',
    badge: '🌿 時間背包指南 · 6/6',
    title: '6. 休息與娛樂活動的重要性',
    text: '每回合至少留空位放入 1 格「休息／咖啡／運動」，既能徹底消除過勞懲罰，又能穩住精力、健康與心態三維。準備好了就按下「✓ 開始排程」，安排你 6 歲的第 1 個半年吧！',
    visual: '☕ 勞逸結合 ＋ 留一點空間 ＝ 走得更遠的關鍵秘訣',
  },
];

const TURN2_COMPANION_STEPS = [
  {
    id: 'open_npc_tab',
    requireAction: 'open_backpack',
    gateHint: '👥 請點擊「書檯」打開時間背包認識親友連攜',
    title: '親友教學：你在小學認識了新同學！',
    text: '獨行快，同行遠。打開時間背包後，右側「👥 親友方塊」已出現剛剛認識的同班同學，點擊打開書檯看看怎麼讓親友一起陪伴成長！',
    ctaLabel: '👥 打開書檯了解親友連攜',
    ctaAction: 'open_backpack_npc',
  },
  {
    id: 'link_ports',
    badge: '🤝 親友連攜指南 · 1/1',
    title: '把親友擺在「喜歡的活動」旁邊即連攜！',
    text: '每個親友方塊都標示了喜歡的色系（例如藍色學工、紫色藝文、黃色社交、綠色投家）。把親友拖到對應顏色活動（或休閒百搭）旁邊相鄰，就會亮起光橋獲得雙倍成長＋培養好感！童年（6–12 歲）不限顏色相鄰即連攜，拿取方塊時棋盤更會亮金框提示！',
    visual: '🌟 貼近喜好色活動相鄰 ＝ 光橋連攜（拿取方塊會亮金框提示對象）',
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
    badge: '🎨 進階機制解鎖',
    title: '13 歲解鎖：親友偏好色系相鄰連攜',
    text: '長大後每個人都有自己的興趣與喜好（🟣藝文／🔵學工／🟡社交／🟢投家／⚪萬用）！現在起只要讓親友方塊與對應喜歡的色系活動相鄰，就會亮起光橋獲得雙倍成長（拿取方塊時棋盤更會亮金框提示！）。',
  },
  scratch_first: {
    badge: '🪙 檢定小教室',
    title: '刮刮卡算牌與止蝕秘訣',
    text: '每張卡 20 格藏著 1–20 各出現一次，按住滑鼠或手指即可真正刮開銀箔！刮走細數會拉高剩餘出大數的機率；若大數已用光，請按「棄卡開新卡」止蝕！總分高於難度 +6 或刮出 20 會觸發✨完美大成功。',
  },
  scratch_memory: {
    badge: '🔮 前世記憶透視',
    title: '前世記憶格已顯現！',
    text: '同編號刮刮卡的 1–20 排列跨周目永遠固定！銀箔上透出淡淡數字的格子，是你上輩子已刮開過的位置——直接刮開高分格，把大數留給關鍵考試或死劫！',
  },
};

export function createOnboardingUI({ getState, gameData, actions, helpers }) {
  const { openModal, closeModal, showToast, renderAll, openOriginBuilder, closeTitleScreen, onNewGameStarted, onTutorialCta } = helpers;

  let draftGender = null;
  let draftName = null;
  let draftNarrativeMode = null;
  let draftLove = null;
  let draftDislike = null;
  let draftScheduleMode = null;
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

  function positionSpotlightMask(_selectors) {
    // 改用中央資訊板教學：一律保持高亮遮罩隱藏，避免不同解析度下對位偏差
    const layer = document.getElementById('tutorial-spotlight-layer');
    if (layer) layer.hidden = true;
  }

  function clearSpotlight() {
    spotlightSelectors = null;
    document.querySelectorAll('.tutorial-spotlight-ring').forEach((el) => {
      el.classList.remove('tutorial-spotlight-ring');
    });
    const layer = document.getElementById('tutorial-spotlight-layer');
    if (layer) layer.hidden = true;
  }

  /** U5：按需一次性語境小貼士（統一以中央資訊板呈現，每種全周目只彈一次） */
  function hideContextTip() {
    const tipEl = document.getElementById('context-tip-float');
    if (tipEl) tipEl.hidden = true;
  }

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
      tipEl.className = 'context-tip-float is-info-board';
      tipEl.setAttribute('aria-live', 'polite');
      document.body.appendChild(tipEl);
    } else {
      tipEl.className = 'context-tip-float is-info-board';
    }
    tipEl.innerHTML = `
      <div class="tut-board__head">
        <strong>${esc(def.badge || '💡 機制說明')}</strong>
        <button class="px-btn px-btn--tiny" type="button" id="btn-context-tip-close">收起</button>
      </div>
      <h3 class="tut-board__title">${esc(def.title)}</h3>
      <p class="tut-card__text">${esc(def.text)}</p>
      <div class="tut-board__foot">
        <span class="tut-board__pager">單頁指南</span>
        <div class="tut-card__nav">
          <button class="px-btn px-btn--small px-btn--gold" type="button" id="btn-context-tip-ok">✓ 我知道了</button>
        </div>
      </div>
    `;
    tipEl.hidden = false;
    tipEl.querySelector('#btn-context-tip-ok')?.addEventListener('click', hideContextTip);
    tipEl.querySelector('#btn-context-tip-close')?.addEventListener('click', hideContextTip);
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
    draftScheduleMode = actions?.getScheduleMode ? actions.getScheduleMode() : 'backpack';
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
      if (typeof actions?.setScheduleMode === 'function' && (draftScheduleMode === 'list' || draftScheduleMode === 'backpack')) {
        actions.setScheduleMode(draftScheduleMode);
      }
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
    if (typeof actions?.setScheduleMode === 'function' && (draftScheduleMode === 'list' || draftScheduleMode === 'backpack')) {
      actions.setScheduleMode(draftScheduleMode);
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

  function renderScheduleModeSelectorHtml(curScheduleMode) {
    return `
      <div class="prologue-schedule-box">
        <div class="prologue-schedule-box__head">🗓️ 排程操作方式（隨時可在背包右上角自由切換）</div>
        <div class="prologue-schedule-grid">
          <button class="prologue-schedule-card${curScheduleMode !== 'list' ? ' is-selected' : ''}" type="button" data-schedule-pref="backpack">
            <strong>🧩 經典時間背包（預設）</strong>
            <span>拖曳與旋轉拼圖塊擺進棋盤，體驗多邊環抱連攜的策略爽感。</span>
          </button>
          <button class="prologue-schedule-card${curScheduleMode === 'list' ? ' is-selected' : ''}" type="button" data-schedule-pref="list">
            <strong>📋 輕鬆行程表（免拼格）</strong>
            <span>免拖放旋轉，點選活動與親友搭檔即可排程（照常計算格數上限）。</span>
          </button>
        </div>
      </div>
    `;
  }

  function renderRebirthPrologue(body, ctx) {
    const { curGender, curName, curNarrative, curLove, curDislike, hasBothPrefs, curScheduleMode } = ctx;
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

          ${renderScheduleModeSelectorHtml(curScheduleMode)}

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
    body.querySelectorAll('[data-schedule-pref]').forEach((btn) => {
      btn.addEventListener('click', () => {
        draftScheduleMode = btn.dataset.schedulePref === 'list' ? 'list' : 'backpack';
        renderOnboardingModal();
      });
    });
    body.querySelector('#chk-onboard-narrative-mode')?.addEventListener('change', (e) => {
      draftNarrativeMode = Boolean(e.target.checked);
      renderOnboardingModal();
    });
    body.querySelectorAll('[data-schedule-pref]').forEach((btn) => {
      btn.addEventListener('click', () => {
        draftScheduleMode = btn.dataset.schedulePref === 'list' ? 'list' : 'backpack';
        renderOnboardingModal();
      });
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
    const curScheduleMode = draftScheduleMode || (actions?.getScheduleMode ? actions.getScheduleMode() : 'backpack');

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
        curScheduleMode,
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

      ${renderScheduleModeSelectorHtml(curScheduleMode)}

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
    body.querySelectorAll('[data-schedule-pref]').forEach((btn) => {
      btn.addEventListener('click', () => {
        draftScheduleMode = btn.dataset.schedulePref === 'list' ? 'list' : 'backpack';
        renderOnboardingModal();
      });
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
        ? '👥 親友連攜小教室'
        : step.badge || `🧭 新手導引（${idx + 1} / ${steps.length}）`;

    el.hidden = false;
    const bpOpen = Boolean(document.getElementById('modal-backpack') && !document.getElementById('modal-backpack').hidden);
    el.classList.toggle('is-backpack-bar', bpOpen);
    el.classList.toggle('is-backpack-board', true);

    clearSpotlight();

    const isGated = Boolean(step.requireAction);
    const prevMinIdx = bpOpen && steps[0]?.id === 'open_desk' ? 1 : 0;
    const pagerText = bpOpen
      ? `第 ${tutorialPhase === 'turn1' ? idx : idx + 1} / ${tutorialPhase === 'turn1' ? steps.length - 1 : steps.length} 頁`
      : '房間指引';
    const navBtnsHtml = `
      ${idx > prevMinIdx ? '<button class="px-btn px-btn--small" type="button" id="btn-tut-prev">← 上一步</button>' : ''}
      ${
        isGated
          ? `<span class="tut-card__gate-hint">${esc(step.gateHint || '請依提示操作繼續')}</span>`
          : idx < steps.length - 1
            ? '<button class="px-btn px-btn--small px-btn--gold" type="button" id="btn-tut-next">下一步 →</button>'
            : `<button class="px-btn px-btn--small px-btn--primary" type="button" id="btn-tut-finish">${bpOpen && tutorialPhase === 'turn1' ? '✓ 開始排程' : '✓ 我懂了'}</button>`
      }
    `;

    el.innerHTML = `
      <div class="tut-board__head">
        <strong>${esc(headTitle)}</strong>
        <button class="px-btn px-btn--tiny" type="button" id="btn-tut-skip">略過教學</button>
      </div>
      <h3 class="tut-board__title">${esc(step.title)}</h3>
      <p class="tut-card__text">${esc(step.text)}</p>
      ${step.visual ? `<div class="tut-board__visual">${esc(step.visual)}</div>` : ''}
      ${
        !bpOpen && step.ctaLabel
          ? `<div class="tut-card__cta-row"><button class="px-btn px-btn--small px-btn--gold" type="button" id="btn-tut-cta">${esc(step.ctaLabel)}</button></div>`
          : ''
      }
      <div class="tut-board__foot">
        ${
          !bpOpen && tutorialPhase === 'turn1'
            ? '<button class="px-btn px-btn--tiny" type="button" id="btn-tut-identity">🎨 主角設定</button>'
            : `<span class="tut-board__pager">${esc(pagerText)}</span>`
        }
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
        tutorialStepIdx = idxOf('what_is_bp');
        renderTutorialFloat();
      } else if (actionName === 'finish_turn') {
        // 第 1 回合結束後先收起，保留未完成狀態等待第 2 回合（6.5 歲）認識同班同學後銜接親友教學
        tutorialActive = false;
        clearSpotlight();
        const el = document.getElementById('tutorial-guide-float');
        if (el) el.hidden = true;
      }
    } else if (tutorialPhase === 'turn2_companion') {
      if ((actionName === 'open_npc_cat' || actionName === 'open_backpack') && tutorialStepIdx === 0) {
        tutorialStepIdx = idxOf('link_ports');
        renderTutorialFloat();
      } else if (actionName === 'finish_turn') {
        tutorialActive = false;
        actions.markTutorialDone(true);
        clearSpotlight();
        const el = document.getElementById('tutorial-guide-float');
        if (el) el.hidden = true;
        showToast('🎉 學會親友喜好色相鄰連攜了！全部新手教學圓滿完成。', 'gold');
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
    hideContextTip,
  };
}
