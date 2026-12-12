/**
 * ui_expedition.js — Batch G 高風險長週期「探險與考古」路線與 6 大傳世遺物彈窗介面
 */

const esc = (s) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const num = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

export function createExpeditionUi({ actions, toast, playSfx, refreshMainView, formatMoneyShort }) {
  const uiState = {
    tab: 'routes',
    selectedTier: 'standard',
  };

  function openExpeditionModal(defaultTab = null) {
    const modal = document.getElementById('modal-expedition');
    if (!modal) return;
    if (defaultTab) uiState.tab = defaultTab;
    const sum = actions.getExpeditionSummary();
    if (sum?.state?.pendingDiscovery || sum?.state?.pendingPeril) {
      uiState.tab = 'routes';
    }
    modal.hidden = false;
    renderExpeditionModal();
  }

  function renderExpeditionModal() {
    const body = document.getElementById('expedition-modal-body');
    if (!body || typeof actions.getExpeditionSummary !== 'function') return;

    const sum = actions.getExpeditionSummary();
    const st = sum.state;
    const fx = sum.effects;
    const fmt = typeof formatMoneyShort === 'function' ? formatMoneyShort : (v) => `$${num(v).toLocaleString('en-US')}`;

    const tabBtns = [
      { id: 'routes', label: `🗺️ 秘境遠征 (${st.completedRoutes.length}/${sum.routes.length})` },
      { id: 'relics', label: `🏺 傳世遺物 (${st.equippedRelics.length}/3 裝備 · ${st.ownedRelics.length} 持有)` },
      { id: 'journal', label: '📜 探險戰績與日誌' },
    ]
      .map(
        (t) =>
          `<button type="button" class="px-btn px-btn--small${uiState.tab === t.id ? ' px-btn--gold' : ''}" data-exp-tab="${t.id}">${esc(t.label)}</button>`
      )
      .join('');

    let mainHtml = '';
    const studyRiskPts = num(sum.studyRiskReduction);
    const artAuctionMult = 1 + Math.max(0, num(sum.artAuctionBonus));
    const artAuctionPct = Math.round(Math.max(0, num(sum.artAuctionBonus)) * 100);
    if (studyRiskPts > 0 || artAuctionPct > 0) {
      const auraParts = [];
      if (studyRiskPts > 0) auraParts.push(`📚 諾獎級前沿洞察：全秘境遠征風險自然降低 ${studyRiskPts}%`);
      if (artAuctionPct > 0) auraParts.push(`🎨 傳世藝聖權威背書：遺物國際拍賣溢價 +${artAuctionPct}%`);
      mainHtml += `<div class="gm-aura-banner">${auraParts.join(' ｜ ')}</div>`;
    }

    if (uiState.tab === 'routes') {
      // 1. 優先顯示「傳世遺物剛出土」拍賣 vs. 留用大抉擇卡片
      if (st.pendingDiscovery) {
        const relic = sum.relics.find((r) => r.id === st.pendingDiscovery.relicId);
        if (relic) {
          const estAuction = Math.round(num(relic.auctionPrice) * artAuctionMult);
          mainHtml += `
            <div class="exp-hero-card exp-hero-card--discovery">
              <div class="exp-cg-wrap">
                <img class="exp-cg-img" src="./${esc(st.pendingDiscovery.cg || sum.config.discoveryCg)}" alt="傳世遺物出土 CG" loading="lazy" decoding="async">
                <span class="exp-cg-badge exp-cg-badge--gold">✨ 傳世遺物出土 · ${esc(st.pendingDiscovery.routeName)}</span>
              </div>
              <div class="exp-discovery-body">
                <img class="exp-relic-icon exp-relic-icon--lg" src="./${esc(relic.icon)}" alt="${esc(relic.name)}" loading="lazy" decoding="async">
                <div class="exp-discovery-info">
                  <h3>【${esc(relic.abilityName)}】${esc(relic.name)}</h3>
                  <p>${esc(relic.desc)}</p>
                  <div class="exp-rule-pill">⚡ 規則改寫被動：${esc(relic.shortRule)}</div>
                  ${relic.crossSystemDesc ? `<div class="exp-rule-pill" style="margin-top:4px;opacity:0.92;">🔗 ${esc(relic.crossSystemDesc)}</div>` : ''}
                  <div class="exp-decision-bar">
                    <button type="button" class="px-btn px-btn--gold" data-decide-relic="${esc(relic.id)}" data-decision="keep">
                      ✨ 留作私人秘藏並裝備異能
                    </button>
                    <button type="button" class="px-btn px-btn--accent" data-decide-relic="${esc(relic.id)}" data-decision="auction">
                      💰 送上國際拍賣會（立即入帳 ${fmt(estAuction)}${artAuctionPct > 0 ? ` · 含藝聖+${artAuctionPct}%` : ''} ＋ 世俗分 +${num(relic.worldlyScore).toLocaleString('en-US')}）
                    </button>
                    ${
                      relic.giftNpcId
                        ? `<button type="button" class="px-btn px-btn--primary" data-decide-relic="${esc(relic.id)}" data-decision="gift_npc">
                            🎁 贈予「${esc(relic.giftNpcName || '傳奇名流')}」（直通殿堂圈・好感 +45・推進心結）
                          </button>`
                        : ''
                    }
                  </div>
                </div>
              </div>
            </div>
          `;
        }
      }

      // 2. 若遠征進行中，顯示遠征進度與本回合高風險險情抉擇
      if (st.active) {
        const act = st.active;
        const pct = Math.min(100, Math.round((num(act.progress) / Math.max(1, num(act.totalTurns))) * 100));
        const peril = st.pendingPeril;
        mainHtml += `
          <div class="exp-active-banner">
            <div class="exp-active-banner__head">
              <strong>🧭 進行中遠征：${esc(act.routeName)}</strong>
              <span>進度 ${act.progress} / ${act.totalTurns} 回合 · 有效風險 ${act.riskScore}% · 背包鎖定 ${act.lockCells} 格</span>
            </div>
            <div class="exp-progress-bar"><div class="exp-progress-bar__fill" style="width:${pct}%"></div></div>
            ${
              peril
                ? `
              <div class="exp-hero-card exp-hero-card--peril">
                <div class="exp-cg-wrap">
                  <img class="exp-cg-img" src="./${esc(peril.cg || sum.config.perilCg)}" alt="遠征險情 CG" loading="lazy" decoding="async">
                  <span class="exp-cg-badge exp-cg-badge--danger">⚠️ 第 ${peril.stage}/${peril.totalTurns} 階段險情 · 檢定難度 ${peril.difficulty}</span>
                </div>
                <div class="exp-peril-body">
                  <h4>${esc(peril.title)}</h4>
                  <p>${esc(peril.desc)}</p>
                  <div class="exp-peril-actions">
                    <button type="button" class="px-btn px-btn--primary" data-exp-peril="push">
                      ⚔️ 強行突破（檢定 ${peril.difficulty}：成功推進＋發掘古董｜失敗健康 -${num(peril.pushFailDamage?.health)}）
                    </button>
                    <button type="button" class="px-btn px-btn--accent" data-exp-peril="cautious">
                      🛡️ 穩健繞行（花費 ${fmt(peril.cautiousCost?.money)}・精力 -${num(peril.cautiousCost?.energy)}，安全推進）
                    </button>
                    <button type="button" class="px-btn px-btn--danger" data-exp-peril="retreat">
                      🚁 緊急撤退（止損保命・保留沿途古董）
                    </button>
                  </div>
                </div>
              </div>
            `
                : `
              <div class="exp-waiting-note">
                本回合遠征險情已處理完畢，請推進至下一回合繼續深入秘境；或可隨時
                <button type="button" class="px-btn px-btn--tiny px-btn--danger" data-exp-peril="retreat">🚁 緊急撤退保命</button>
              </div>
            `
            }
          </div>
        `;
      }

      // 3. 探險隊伍等級選擇器＋6 大遠征路線卡片
      const tierSelector = sum.teamTiers
        .map(
          (tier) => `
          <button type="button" class="exp-tier-btn${uiState.selectedTier === tier.id ? ' is-active' : ''}" data-exp-tier="${esc(tier.id)}">
            <strong>${esc(tier.name)}</strong>
            <span>費用 ×${tier.costMult} · 風險 -${tier.riskReduction}%</span>
          </button>
        `
        )
        .join('');

      const routeCards = sum.routes
        .map((rt) => {
          const prof = rt.profiles[uiState.selectedTier] || rt.profiles.standard;
          const effTurns = num(rt.effectiveTurns) || num(rt.totalTurns);
          const effLocks = num(rt.effectiveLockCells) || num(rt.lockCells);
          const scaledNote = effTurns !== num(rt.totalTurns) ? '（中晚年縮放）' : '';
          const isUnlocked = Boolean(sum.unlockStatus?.unlocked);
          const canLaunch = isUnlocked && !st.active && !st.pendingDiscovery && !rt.completed;
          const mitHtml = prof.activeMitigations.length
            ? `<div class="exp-mit-tags">${prof.activeMitigations.map((m) => `<span class="exp-mit-pill">🛡️ ${esc(m)}</span>`).join('')}</div>`
            : '';
          return `
            <div class="exp-route-card${rt.completed ? ' is-done' : ''}${rt.isActive ? ' is-active' : ''}">
              <div class="exp-route-card__head">
                <div>
                  <div class="exp-route-card__title">${esc(rt.name)} <span class="exp-risk-badge">${esc(rt.riskLabel)} ${prof.effectiveRisk}%</span></div>
                  <div class="exp-route-card__meta">${esc(rt.region)} · ${effTurns} 回合${scaledNote} · 鎖定 ${effLocks} 格 · 門檻 ${Math.max(num(sum.unlockStatus?.minAge) || 30, num(rt.minAge))}歲（或身家$500萬） / 健康${rt.minHealth} / 精力${rt.minEnergy}</div>
                </div>
                ${rt.relic ? `<img class="exp-relic-icon exp-relic-icon--sm" src="./${esc(rt.relic.icon)}" alt="${esc(rt.relic.name)}" loading="lazy">` : ''}
              </div>
              <p class="exp-route-card__desc">${esc(rt.desc)}</p>
              ${mitHtml}
              ${
                rt.relic
                  ? `<div class="exp-route-relic-hint">🏺 傳世遺物：<strong>${esc(rt.relic.name)}</strong>（【${esc(rt.relic.abilityName)}】｜拍賣估值 ${fmt(rt.relic.auctionPrice)}）</div>`
                  : ''
              }
              <div class="exp-route-card__foot">
                ${
                  rt.completed
                    ? '<span class="exp-done-tag">✓ 本局已出土完畢</span>'
                    : rt.isActive
                      ? '<span class="exp-active-tag">🧭 遠征探索進行中…</span>'
                      : `<button type="button" class="px-btn px-btn--small px-btn--gold" data-start-exp="${esc(rt.id)}" ${canLaunch ? '' : 'disabled'}>啟程遠征（${fmt(prof.totalCost)}）</button>`
                }
              </div>
            </div>
          `;
        })
        .join('');

      mainHtml += `
        ${
          !sum.unlockStatus?.unlocked
            ? `<div class="exp-waiting-note" style="margin-bottom:10px;">🔒 <strong>秘境遠征解鎖門檻</strong>：年滿 ${num(sum.unlockStatus?.minAge) || 30} 歲，或現金身家突破 ${fmt(sum.unlockStatus?.earlyUnlockMoney || 5000000)} 即可提前組隊啟程（減輕 18–25 歲介面負擔）。</div>`
            : ''
        }
        <div class="exp-tier-bar">
          <span class="exp-tier-bar__label">探險隊規格：</span>
          ${tierSelector}
        </div>
        <div class="exp-route-grid">${routeCards}</div>
      `;
    } else if (uiState.tab === 'relics') {
      const rewindBar = sum.canRewind
        ? `
          <div class="exp-rewind-banner">
            <div>
              <strong>⏳ 瑪雅星曆黑曜石碑 ·【逆時回響】已充能（剩餘 ${st.timeRewindLeft} 次）</strong>
              <div style="font-size:12px;">可立即將整條世界線逆轉回上一回合狀態，逆轉死劫或金融崩盤！</div>
            </div>
            <button type="button" class="px-btn px-btn--small px-btn--foil" id="btn-exp-time-rewind">⏳ 立即發動時光回溯</button>
          </div>
        `
        : '';

      const relicCards = sum.relics
        .map((rl) => {
          const statusLabel = rl.equipped
            ? '<span class="exp-relic-badge exp-relic-badge--eq">⚡ 已裝備生效</span>'
            : rl.owned
              ? '<span class="exp-relic-badge exp-relic-badge--own">🏺 私人秘藏中</span>'
              : rl.sold
                ? '<span class="exp-relic-badge exp-relic-badge--sold">💰 本局已拍賣變現</span>'
                : rl.discoveredInMeta
                  ? '<span class="exp-relic-badge exp-relic-badge--meta">🌌 跨周目已收錄圖鑑</span>'
                  : '<span class="exp-relic-badge exp-relic-badge--lock">🔒 尚未出土</span>';
          return `
            <div class="exp-relic-card${rl.equipped ? ' is-equipped' : ''}${rl.owned ? ' is-owned' : ''}">
              <div class="exp-relic-card__top">
                <img class="exp-relic-icon" src="./${esc(rl.icon)}" alt="${esc(rl.name)}" loading="lazy">
                <div>
                  <div class="exp-relic-card__title">${esc(rl.name)}</div>
                  <div class="exp-relic-card__ability">【${esc(rl.abilityName)}】</div>
                  ${statusLabel}
                </div>
              </div>
              <p class="exp-relic-card__desc">${esc(rl.desc)}</p>
              <div class="exp-rule-pill">${esc(rl.shortRule)}</div>
              <div class="exp-relic-card__meta">國際拍賣估值：${fmt(Math.round(num(rl.auctionPrice) * artAuctionMult))}${artAuctionPct > 0 ? ` <span class="gm-aura-badge">🎨 藝聖+${artAuctionPct}%</span>` : ''} · 世俗分 +${num(rl.worldlyScore).toLocaleString('en-US')}</div>
              <div class="exp-relic-card__actions">
                ${
                  rl.owned
                    ? `
                      <button type="button" class="px-btn px-btn--small ${rl.equipped ? 'px-btn--accent' : 'px-btn--gold'}" data-toggle-relic="${esc(rl.id)}">
                        ${rl.equipped ? '卸下異能' : '裝備異能'}
                      </button>
                      <button type="button" class="px-btn px-btn--small" data-auction-relic="${esc(rl.id)}">
                        💰 緊急拍賣 (${fmt(Math.round(num(rl.auctionPrice) * artAuctionMult))})
                      </button>
                    `
                    : ''
                }
              </div>
            </div>
          `;
        })
        .join('');

      mainHtml = `
        <div class="summary-strip" style="margin-bottom:10px;">
          <div class="summary-tile"><span class="summary-tile__label">當前裝備槽位</span><span class="summary-tile__value">${st.equippedRelics.length} / 3</span></div>
          <div class="summary-tile"><span class="summary-tile__label">跨周目圖鑑收錄</span><span class="summary-tile__value">${sum.relics.filter((r) => r.discoveredInMeta).length} / 6</span></div>
          <div class="summary-tile"><span class="summary-tile__label">有效自然壽命上限</span><span class="summary-tile__value">${fx.maxLifespanAge} 歲</span></div>
          <div class="summary-tile"><span class="summary-tile__label">逆時回響剩餘</span><span class="summary-tile__value">${st.timeRewindLeft} 次</span></div>
        </div>
        ${rewindBar}
        <div class="exp-relic-grid">${relicCards}</div>
      `;
    } else {
      const logs = (st.active?.log || []).slice().reverse();
      mainHtml = `
        <div class="summary-strip" style="margin-bottom:12px;">
          <div class="summary-tile"><span class="summary-tile__label">累計啟程次數</span><span class="summary-tile__value">${st.totalExpeditionsStarted}</span></div>
          <div class="summary-tile"><span class="summary-tile__label">已破秘境數</span><span class="summary-tile__value">${st.completedRoutes.length} / 6</span></div>
          <div class="summary-tile"><span class="summary-tile__label">沿途古董變現</span><span class="summary-tile__value">${fmt(st.antiquesTotalEarned)}</span></div>
          <div class="summary-tile"><span class="summary-tile__label">緊急撤退次數</span><span class="summary-tile__value">${st.totalRetreats}</span></div>
        </div>
        <div class="exp-log-box">
          <h4>近期遠征紀錄</h4>
          ${logs.length ? logs.map((l) => `<div class="exp-log-row">${esc(l)}</div>`).join('') : '<p style="opacity:0.7;">尚未有進行中遠征的田野日誌。</p>'}
        </div>
      `;
    }

    body.innerHTML = `
      <div class="exp-tabs-bar">${tabBtns}</div>
      ${mainHtml}
    `;

    // 綁定分頁與操作事件
    for (const tb of body.querySelectorAll('[data-exp-tab]')) {
      tb.addEventListener('click', () => {
        uiState.tab = tb.dataset.expTab;
        renderExpeditionModal();
        body.scrollTop = 0;
      });
    }
    for (const tierBtn of body.querySelectorAll('[data-exp-tier]')) {
      tierBtn.addEventListener('click', () => {
        uiState.selectedTier = tierBtn.dataset.expTier;
        renderExpeditionModal();
      });
    }
    for (const startBtn of body.querySelectorAll('[data-start-exp]')) {
      startBtn.addEventListener('click', () => {
        const res = actions.startExpedition(startBtn.dataset.startExp, uiState.selectedTier);
        if (!res.ok) toast(res.reason || '無法啟程遠征', 'error');
        else {
          playSfx('achievement');
          toast(`🧭 已啟程前往「${res.route.name}」！時間背包將投入 ${res.route.lockCells} 格遠征鎖定格。`, 'gold');
        }
        refreshMainView();
        renderExpeditionModal();
        body.scrollTop = 0;
      });
    }
    for (const perilBtn of body.querySelectorAll('[data-exp-peril]')) {
      perilBtn.addEventListener('click', () => {
        const res = actions.resolveExpeditionPeril(perilBtn.dataset.expPeril);
        if (!res.ok) toast(res.reason || '結算失敗', 'error');
        else {
          playSfx(res.outcome === 'fail' ? 'crisis' : 'achievement');
          toast(res.summaryText, res.outcome === 'fail' ? 'error' : 'gold');
        }
        refreshMainView();
        renderExpeditionModal();
      });
    }
    for (const decBtn of body.querySelectorAll('[data-decide-relic]')) {
      decBtn.addEventListener('click', () => {
        const res = actions.decideDiscoveredRelic(decBtn.dataset.decideRelic, decBtn.dataset.decision);
        if (!res.ok) toast(res.reason || '決定失敗', 'error');
        else if (res.decision === 'auction') {
          playSfx('achievement');
          toast(`💰 已將「${res.relic.name}」送上國際拍賣會，入帳 ${fmt(res.cashEarned)}！`, 'gold');
        } else if (res.decision === 'gift_npc') {
          playSfx('achievement');
          toast(`🎁 已將「${res.relic.name}」親贈 ${res.npcName}（好感 +${res.affectionGain}・心結大幅推進）！`, 'gold');
        } else {
          playSfx('achievement');
          toast(`✨ 已收錄「${res.relic.name}」並解鎖【${res.relic.abilityName}】！`, 'gold');
          uiState.tab = 'relics';
        }
        refreshMainView();
        renderExpeditionModal();
        body.scrollTop = 0;
      });
    }
    for (const eqBtn of body.querySelectorAll('[data-toggle-relic]')) {
      eqBtn.addEventListener('click', () => {
        const res = actions.toggleEquipRelic(eqBtn.dataset.toggleRelic);
        if (!res.ok) toast(res.reason || '操作失敗', 'error');
        else {
          playSfx('affection_up');
          toast(res.equipped ? '⚡ 已裝備傳世遺物，規則改寫效果即時生效！' : '已卸下該傳世遺物。', 'success');
        }
        refreshMainView();
        renderExpeditionModal();
      });
    }
    for (const aucBtn of body.querySelectorAll('[data-auction-relic]')) {
      aucBtn.addEventListener('click', () => {
        const res = actions.auctionOwnedRelic(aucBtn.dataset.auctionRelic);
        if (!res.ok) toast(res.reason || '拍賣失敗', 'error');
        else {
          playSfx('achievement');
          toast(`💰 已緊急拍賣「${res.relic.name}」入帳 ${fmt(res.cashEarned)}！`, 'gold');
        }
        refreshMainView();
        renderExpeditionModal();
      });
    }
    body.querySelector('#btn-exp-time-rewind')?.addEventListener('click', () => {
      const res = actions.triggerTimeRewind();
      if (!res.ok) toast(res.reason || '回溯失敗', 'error');
      else {
        playSfx('ark_glitch');
        toast(`⏳【逆時回響】發動成功！世界線已回溯至第 ${res.restoredTurn} 回合（${res.restoredAge} 歲），剩餘 ${res.timeRewindLeft} 次。`, 'gold');
      }
      refreshMainView();
      renderExpeditionModal();
    });
  }

  return {
    openExpeditionModal,
    renderExpeditionModal,
  };
}
