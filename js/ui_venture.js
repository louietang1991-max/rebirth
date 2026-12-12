/**
 * ui_venture.js — Batch D：時代金融市場與個人創業雙分頁彈窗 UI
 *
 * 獨立 ES6 模組，避免膨脹 ui_room.js。
 */

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function fmtMoney(n) {
  const v = Math.round(Number(n) || 0);
  const abs = Math.abs(v);
  const sign = v < 0 ? '-' : '';
  if (abs >= 1e8) return `${sign}$${(abs / 1e8).toFixed(2)}億`;
  if (abs >= 1e4) return `${sign}$${(abs / 1e4).toFixed(1)}萬`;
  return `${sign}$${abs.toLocaleString('en-US')}`;
}

function buildSparklineSvg(history, color) {
  const pts = Array.isArray(history) && history.length >= 2 ? history : [100, 100];
  const min = Math.min(...pts);
  const max = Math.max(...pts);
  const span = Math.max(1, max - min);
  const w = 220;
  const h = 58;
  const pad = 6;
  const coords = pts.map((v, i) => {
    const x = pad + (i / Math.max(1, pts.length - 1)) * (w - pad * 2);
    const y = h - pad - ((v - min) / span) * (h - pad * 2);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  const last = coords[coords.length - 1].split(',');
  return `<svg class="venture-sparkline" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" aria-hidden="true">
    <polyline fill="none" stroke="${esc(color)}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" points="${coords.join(' ')}"/>
    <circle cx="${last[0]}" cy="${last[1]}" r="3.4" fill="${esc(color)}" stroke="#0f172a" stroke-width="1.2"/>
  </svg>`;
}

let pendingSellConfirm = false;
let selectedSectorId = 'sector_ai_lab';
let customCompanyName = '';
let selectedCofounderId = '';

export function renderVentureModal({ actions, state, ui, toast, refreshMainView, closeModal, openModal }) {
  const body = document.getElementById('venture-modal-body');
  if (!body || typeof actions.getMarketAndCompanySummary !== 'function') return;

  const activeTab = ui.ventureTab === 'company' ? 'company' : 'market';
  for (const tb of document.querySelectorAll('[data-venture-tab]')) {
    tb.classList.toggle('is-active', tb.dataset.ventureTab === activeTab);
  }

  const { run } = state();
  const summary = actions.getMarketAndCompanySummary();

  if (activeTab === 'market') {
    const investLv = Number(run?.skills?.invest || 0);
    const invAuraHtml = investLv >= 90
      ? `<div class="gm-aura-banner">📈 ${investLv >= 100 ? '百年複利宗師' : '全球資本神諭'}生效中：市場交易 <strong>0% 免手續費</strong> · 持倉單回暴跌自動避險補回 50%${investLv >= 100 ? ' · 免擺方塊帳面現金每回 +4% 自動複利' : ''}</div>`
      : '';
    const kpiHtml = `
      ${invAuraHtml}
      <div class="venture-kpi-row">
        <div class="venture-kpi"><span class="venture-kpi__lbl">帳戶可用現金</span><strong class="venture-kpi__val">${esc(fmtMoney(run.money))}</strong></div>
        <div class="venture-kpi"><span class="venture-kpi__lbl">證券持倉市值</span><strong class="venture-kpi__val">${esc(fmtMoney(summary.portfolio.totalMarketValue))}</strong></div>
        <div class="venture-kpi"><span class="venture-kpi__lbl">未實現損益</span><strong class="venture-kpi__val ${summary.portfolio.unrealizedPnl >= 0 ? 'is-up' : 'is-down'}">${summary.portfolio.unrealizedPnl >= 0 ? '+' : ''}${esc(fmtMoney(summary.portfolio.unrealizedPnl))}</strong></div>
        <div class="venture-kpi"><span class="venture-kpi__lbl">總淨資產</span><strong class="venture-kpi__val is-gold">${esc(fmtMoney(summary.netWorth))}</strong></div>
        <div class="venture-kpi"><span class="venture-kpi__lbl">手續費率</span><strong class="venture-kpi__val">${esc(summary.feeRateText)}</strong></div>
      </div>
    `;

    const alertsHtml = summary.oracleAlerts.length > 0
      ? `
        <div class="venture-oracle-box">
          <div class="venture-oracle-box__head">✦ 前世先知浪潮預警（依據前世見證之歷史事件）</div>
          <div class="venture-oracle-box__list">
            ${summary.oracleAlerts.map((a) => `
              <div class="venture-oracle-item is-${a.direction}">
                <span class="px-tag ${a.direction === 'bull' ? 'px-tag--gold' : ''}">${a.direction === 'bull' ? '📈 看多浪潮' : '📉 看空風暴'}</span>
                <strong>${esc(a.indexName)}</strong> · ${a.yearsAway === 0 ? '本年觸發' : `${a.yearsAway} 年後（${a.triggerAge} 歲）`}「${esc(a.title)}」— ${esc(a.hint)}
              </div>
            `).join('')}
          </div>
        </div>
      `
      : `
        <div class="venture-oracle-box venture-oracle-box--muted">
          ✦ 前世先知預警：尚未偵測到未來 5 年內已知歷史浪潮（累積更多跨周目歷史事件見證後，將在此提早揭示多空轉折！）。
        </div>
      `;

    const compassHtml = Array.isArray(summary.compassSignals) && summary.compassSignals.length > 0
      ? `
        <div class="venture-oracle-box" style="border-color:#38bdf8;">
          <div class="venture-oracle-box__head">🧭 亞特蘭提斯深海羅盤 · 下回合四大賽道漲跌訊號</div>
          <div class="venture-oracle-box__list">
            ${summary.compassSignals.map((sig) => `
              <div class="venture-oracle-item">
                <strong>${esc(sig.shortName)}</strong>：<span>${esc(sig.signalLabel)}</span> — ${esc(sig.note)}
              </div>
            `).join('')}
          </div>
        </div>
      `
      : '';

    const lockBanner = !summary.unlocked
      ? `<div class="venture-lock-banner">🔒 時代交易所於 <strong>18 歲成年</strong>後開放下單交易（目前 ${run.age} 歲，可先觀摩大盤走勢）。</div>`
      : '';

    const cardsHtml = summary.indices.map((idx) => {
      const up = idx.pctChange >= 0;
      const pos = idx.position;
      const sh = idx.short;
      const alertBadge = idx.alerts.length > 0
        ? `<span class="px-tag ${idx.alerts[0].direction === 'bull' ? 'px-tag--gold' : ''}">${idx.alerts[0].direction === 'bull' ? '✦ 先知看多' : '⚠ 先知看空'}</span>`
        : '';
      const buyAmt25 = Math.max(1000, Math.floor(run.money * 0.25));
      const buyAmt50 = Math.max(1000, Math.floor(run.money * 0.5));
      const shortAmt = Math.max(10000, Math.floor(run.money * 0.2));

      return `
        <article class="venture-index-card" data-index-id="${esc(idx.id)}">
          <header class="venture-index-card__head">
            <div>
              <div class="venture-index-card__title">${idx.icon} ${esc(idx.name)} ${alertBadge}</div>
              <div class="venture-index-card__desc">${esc(idx.desc)}</div>
            </div>
            <div class="venture-index-card__price-box">
              <div class="venture-index-card__price">${idx.price.toFixed(1)}</div>
              <div class="venture-index-card__pct ${up ? 'is-up' : 'is-down'}">${up ? '▲' : '▼'} ${Math.abs(idx.pctChange).toFixed(1)}%</div>
            </div>
          </header>
          <div class="venture-index-card__chart">
            ${buildSparklineSvg(idx.history, idx.color)}
            <div class="venture-index-card__pos">
              ${pos
                ? `<div>多單持倉：<strong>${esc(fmtMoney(pos.marketValue))}</strong>（均價 ${pos.avgCost.toFixed(1)}｜損益 <span class="${pos.pnl >= 0 ? 'is-up' : 'is-down'}">${pos.pnl >= 0 ? '+' : ''}${esc(fmtMoney(pos.pnl))}</span>）</div>`
                : `<div class="muted">目前未持有此指數多單</div>`
              }
              ${sh
                ? `<div>空單權益：<strong>${esc(fmtMoney(sh.equity))}</strong>（開倉 ${sh.entryPrice.toFixed(1)}｜損益 <span class="${sh.pnl >= 0 ? 'is-up' : 'is-down'}">${sh.pnl >= 0 ? '+' : ''}${esc(fmtMoney(sh.pnl))}</span>）</div>`
                : `<div class="muted">${summary.shortUnlocked ? '限額做空已解鎖（不穿倉）' : '投資 Lv.30 或現金百萬解鎖做空'}</div>`
              }
            </div>
          </div>
          <div class="venture-index-card__actions">
            <button class="px-btn px-btn--tiny px-btn--primary" type="button" data-mkt-buy="${esc(idx.id)}" data-amt="10000" ${!summary.unlocked || run.money < 10000 ? 'disabled' : ''}>買 $1萬</button>
            <button class="px-btn px-btn--tiny px-btn--primary" type="button" data-mkt-buy="${esc(idx.id)}" data-amt="${buyAmt25}" ${!summary.unlocked || run.money < 1000 ? 'disabled' : ''}>買 25%</button>
            <button class="px-btn px-btn--tiny px-btn--accent" type="button" data-mkt-buy="${esc(idx.id)}" data-amt="${buyAmt50}" ${!summary.unlocked || run.money < 1000 ? 'disabled' : ''}>買 50%</button>
            ${pos ? `<button class="px-btn px-btn--tiny" type="button" data-mkt-sell="${esc(idx.id)}" data-ratio="0.5">賣一半</button>` : ''}
            ${pos ? `<button class="px-btn px-btn--tiny px-btn--danger" type="button" data-mkt-sell="${esc(idx.id)}" data-ratio="1">全部賣出</button>` : ''}
            ${!sh
              ? `<button class="px-btn px-btn--tiny" type="button" data-mkt-short-open="${esc(idx.id)}" data-amt="${shortAmt}" ${!summary.shortUnlocked || run.money < 10000 ? 'disabled' : ''}>做空 20%</button>`
              : `<button class="px-btn px-btn--tiny px-btn--gold" type="button" data-mkt-short-close="${esc(idx.id)}">平倉空單</button>`
            }
          </div>
        </article>
      `;
    }).join('');

    body.innerHTML = `${kpiHtml}${lockBanner}${compassHtml}${alertsHtml}<div class="venture-index-grid">${cardsHtml}</div>`;

    for (const btn of body.querySelectorAll('[data-mkt-buy]')) {
      btn.addEventListener('click', () => {
        const res = actions.buyIndex(btn.dataset.mktBuy, Number(btn.dataset.amt));
        if (!res.ok) { toast(res.reason, 'error'); return; }
        toast(`已買入指數，花費手續費 ${fmtMoney(res.fee)}`, 'success');
        refreshMainView();
        renderVentureModal({ actions, state, ui, toast, refreshMainView, closeModal, openModal });
      });
    }
    for (const btn of body.querySelectorAll('[data-mkt-sell]')) {
      btn.addEventListener('click', () => {
        const res = actions.sellIndex(btn.dataset.mktSell, Number(btn.dataset.ratio));
        if (!res.ok) { toast(res.reason, 'error'); return; }
        toast(`平倉收回 ${fmtMoney(res.netProceeds)}（損益 ${res.pnl >= 0 ? '+' : ''}${fmtMoney(res.pnl)}）`, res.pnl >= 0 ? 'gold' : 'info');
        refreshMainView();
        renderVentureModal({ actions, state, ui, toast, refreshMainView, closeModal, openModal });
      });
    }
    for (const btn of body.querySelectorAll('[data-mkt-short-open]')) {
      btn.addEventListener('click', () => {
        const res = actions.openShortPosition(btn.dataset.mktShortOpen, Number(btn.dataset.amt));
        if (!res.ok) { toast(res.reason, 'error'); return; }
        toast('已建立限額空單（最大虧損鎖定於保證金內）', 'info');
        refreshMainView();
        renderVentureModal({ actions, state, ui, toast, refreshMainView, closeModal, openModal });
      });
    }
    for (const btn of body.querySelectorAll('[data-mkt-short-close]')) {
      btn.addEventListener('click', () => {
        const res = actions.closeShortPosition(btn.dataset.mktShortClose);
        if (!res.ok) { toast(res.reason, 'error'); return; }
        toast(`空單平倉取回 ${fmtMoney(res.netReturn)}（損益 ${res.netPnl >= 0 ? '+' : ''}${fmtMoney(res.netPnl)}）`, res.netPnl >= 0 ? 'gold' : 'info');
        refreshMainView();
        renderVentureModal({ actions, state, ui, toast, refreshMainView, closeModal, openModal });
      });
    }
    return;
  }

  /* ---------------- 個人創業與上市分頁 ---------------- */
  const comp = summary.company;
  if (!comp) {
    const sectorsHtml = summary.sectors.map((s) => `
      <button type="button" class="venture-sector-card ${selectedSectorId === s.id ? 'is-selected' : ''}" data-pick-sector="${esc(s.id)}">
        <div class="venture-sector-card__head">
          <span class="venture-sector-dot" style="background:${esc(s.color)}"></span>
          <strong>${esc(s.name)}</strong>
        </div>
        <div class="venture-sector-card__desc">${esc(s.desc)}</div>
        <div class="venture-sector-card__meta">年化潛力 +${Math.round(s.baseGrowthRate * 100)}% ｜ 分紅率 ${(s.cashFlowRate * 100).toFixed(1)}%</div>
      </button>
    `).join('');

    const cofounderOptions = summary.eligibleCofounders.map((n) =>
      `<option value="${esc(n.id)}" ${selectedCofounderId === n.id ? 'selected' : ''}>${esc(n.name)}（好感 ${n.affection}% · 成長 +25%）</option>`
    ).join('');

    const gateHint = !summary.canFoundCompany
      ? `<div class="venture-lock-banner">創業門檻：需年滿 <strong>${summary.minFoundAge} 歲</strong> 且持有啟動資金 <strong>${esc(fmtMoney(summary.minFoundMoney))}</strong>（目前 ${run.age} 歲、現金 ${esc(fmtMoney(run.money))}）。</div>`
      : '';

    body.innerHTML = `
      ${gateHint}
      <div class="panel-subtitle">步驟一：選擇你的創業賽道（6 大時代產業）</div>
      <div class="venture-sector-grid">${sectorsHtml}</div>
      <div class="venture-found-form">
        <label class="venture-field">
          <span>企業名稱（留空將使用預設商號）</span>
          <input id="input-company-name" type="text" maxlength="20" placeholder="例如：星辰智算科技" value="${esc(customCompanyName)}">
        </label>
        <label class="venture-field">
          <span>聯合創辦人（選填 · 需好感 ≥ 60%，分享 18% 股權換取成長 +25%）</span>
          <select id="select-company-cofounder">
            <option value="">獨資創立（持股 100%）</option>
            ${cofounderOptions}
          </select>
        </label>
        <button id="btn-found-company" class="px-btn px-btn--primary" type="button" ${summary.canFoundCompany ? '' : 'disabled'}>
          🚀 注資 ${esc(fmtMoney(summary.minFoundMoney))} 正式註冊公司
        </button>
      </div>
    `;

    for (const card of body.querySelectorAll('[data-pick-sector]')) {
      card.addEventListener('click', () => {
        selectedSectorId = card.dataset.pickSector;
        renderVentureModal({ actions, state, ui, toast, refreshMainView, closeModal, openModal });
      });
    }
    const nameInput = document.getElementById('input-company-name');
    nameInput?.addEventListener('input', () => { customCompanyName = nameInput.value; });
    const cofSelect = document.getElementById('select-company-cofounder');
    cofSelect?.addEventListener('change', () => { selectedCofounderId = cofSelect.value; });

    document.getElementById('btn-found-company')?.addEventListener('click', () => {
      const res = actions.foundCompany({
        name: customCompanyName,
        sectorId: selectedSectorId,
        cofounderNpcId: selectedCofounderId || null,
      });
      if (!res.ok) { toast(res.reason, 'error'); return; }
      customCompanyName = '';
      selectedCofounderId = '';
      toast(`恭喜創立「${res.company.name}」！快到時間背包排入企業方塊加速衝刺吧！`, 'gold');
      refreshMainView();
      renderVentureModal({ actions, state, ui, toast, refreshMainView, closeModal, openModal });
    });
    return;
  }

  // 已有個人企業：總部儀表板
  const blockCells = comp.blockDef ? comp.blockDef.shape.flat().filter((v) => v === 1).length : 0;
  const stageSteps = [1, 2, 3, 4, 5].map((s) =>
    `<span class="venture-stage-pill ${comp.stage >= s ? 'is-done' : ''} ${comp.stage === s ? 'is-current' : ''}">S${s}</span>`
  ).join('');

  const successorHtml = comp.successorChildId
    ? `<span class="px-tag px-tag--gold">👑 已指定子女接班（分紅 165%・免荒廢）</span>`
    : comp.eligibleSuccessors.length > 0
      ? comp.eligibleSuccessors.map((c) => `
          <button class="px-btn px-btn--tiny px-btn--gold" type="button" data-comp-successor="${esc(c.id)}">👑 交棒給 ${esc(c.name)}（${c.age}歲）</button>
        `).join(' ')
      : `<span class="muted">成年子女（≥18 歲且親密 ≥70）可接掌家族實業</span>`;

  const workLv = Number(run?.skills?.work || 0);
  const hasAutoManage = workLv >= 90;
  body.innerHTML = `
    <div class="venture-hq-card">
      <header class="venture-hq-card__head">
        <div>
          <div class="venture-hq-card__title">🏢 ${esc(comp.name)} <span class="px-tag px-tag--gold">${esc(comp.stageLabel)}</span> ${comp.ipoCompleted ? '<span class="px-tag">🔔 已上市 IPO</span>' : ''} ${hasAutoManage ? '<span class="gm-aura-badge">👑 教父垂簾運轉中・免擺方塊</span>' : ''}</div>
          <div class="venture-hq-card__sub">${esc(comp.sectorName)} ｜ 創立於 ${comp.foundedAge} 歲 ｜ 背包經營方塊：${blockCells > 0 ? (hasAutoManage ? `${blockCells} 格（已享宗師垂簾自動 75% 成長且免荒廢／免 CEO 年薪；親放仍享滿額 +32% 與 NPC 共鳴）` : `${blockCells} 格（放進背包成長 +32%，接通 NPC 再 +30%）`) : '0 格（跨國控股已全自動化！）'}</div>
        </div>
        <div class="venture-stage-track">${stageSteps}</div>
      </header>

      <div class="venture-kpi-row">
        <div class="venture-kpi"><span class="venture-kpi__lbl">公司總估值</span><strong class="venture-kpi__val is-gold">${esc(fmtMoney(comp.valuation))}</strong></div>
        <div class="venture-kpi"><span class="venture-kpi__lbl">個人持股比例</span><strong class="venture-kpi__val">${comp.ownership}%</strong></div>
        <div class="venture-kpi"><span class="venture-kpi__lbl">持股市值</span><strong class="venture-kpi__val">${esc(fmtMoney(comp.equityValue))}</strong></div>
        <div class="venture-kpi"><span class="venture-kpi__lbl">上回現金分紅</span><strong class="venture-kpi__val is-up">+${esc(fmtMoney(comp.cashFlow))}</strong></div>
        <div class="venture-kpi"><span class="venture-kpi__lbl">累計已領紅利</span><strong class="venture-kpi__val">${esc(fmtMoney(comp.totalDividends))}</strong></div>
      </div>

      <div class="venture-hq-actions">
        ${blockCells > 0 ? `<button id="btn-comp-go-backpack" class="px-btn px-btn--small px-btn--primary" type="button">🎒 前往時間背包排程經營</button>` : ''}
        <button id="btn-comp-ceo" class="px-btn px-btn--small" type="button" ${comp.canDelegate ? '' : 'disabled'}>
          ${comp.delegatedCeo ? '👔 收回親任執行長' : `👔 聘任職業 CEO（${esc(fmtMoney(comp.delegateUpkeep))}/回）`}
        </button>
        <button id="btn-comp-ipo" class="px-btn px-btn--small px-btn--gold" type="button" ${comp.canIpo ? '' : 'disabled'}>
          ${comp.ipoCompleted ? `🔔 已於 ${comp.ipoAge} 歲敲鐘上市` : '🔔 申請主板敲鐘 IPO（需 S3 且估值 ≥ $10億）'}
        </button>
        <button id="btn-comp-sell" class="px-btn px-btn--small px-btn--danger" type="button">
          ${pendingSellConfirm ? `⚠️ 再按一次確認出售（實拿 ${esc(fmtMoney(comp.equityValue * 0.92))}）` : '💼 併購出售套現'}
        </button>
      </div>

      ${
        comp.ipoCompleted
          ? `
        <div class="venture-oracle-box" style="margin:12px 0;border-color:#f59e0b;">
          <div class="venture-oracle-box__head">
            📈 自家上市公司公開市場交易台 · 代碼 <strong>${esc(comp.ipoTicker)}</strong> ｜ 股價 <strong>$${Number(comp.sharePrice || 1).toFixed(2)}</strong>（${comp.lastPriceChangePct >= 0 ? '▲' : '▼'}${Math.abs(Number(comp.lastPriceChangePct || 0)).toFixed(1)}%）
          </div>
          <div class="venture-hq-actions" style="margin-top:8px;">
            <button id="btn-comp-ipo-offer" class="px-btn px-btn--tiny px-btn--primary" type="button" ${comp.canRunIpoOp ? '' : 'disabled'}>
              📈 增資擴張（稀釋8%換現金＋估值+12%）
            </button>
            <button id="btn-comp-ipo-buyback" class="px-btn px-btn--tiny px-btn--gold" type="button" ${comp.canRunIpoOp ? '' : 'disabled'}>
              🛡️ 回購護盤（買回6%推升股價+14%）
            </button>
            <button id="btn-comp-ipo-sellstake" class="px-btn px-btn--tiny px-btn--accent" type="button" ${comp.canRunIpoOp ? '' : 'disabled'}>
              💰 高位減持（賣出10%套現）
            </button>
          </div>
        </div>
      `
          : ''
      }

      <div class="venture-hq-successor">
        <span class="venture-hq-successor__lbl">世代傳承：</span>
        ${successorHtml}
      </div>
    </div>
  `;

  document.getElementById('btn-comp-go-backpack')?.addEventListener('click', () => {
    closeModal('venture');
    openModal('backpack');
  });
  document.getElementById('btn-comp-ceo')?.addEventListener('click', () => {
    const res = actions.toggleDelegateCeo();
    if (!res.ok) { toast(res.reason, 'error'); return; }
    toast(res.delegatedCeo ? '已聘請職業 CEO 分擔經營！' : '已收回執行長經營權。', 'info');
    refreshMainView();
    renderVentureModal({ actions, state, ui, toast, refreshMainView, closeModal, openModal });
  });
  document.getElementById('btn-comp-ipo')?.addEventListener('click', () => {
    const res = actions.triggerCompanyIpo();
    if (!res.ok) { toast(res.reason, 'error'); return; }
    toast(`🔔 敲鐘上市成功！套現入帳 ${fmtMoney(res.ipoCashOut)}！`, 'gold');
    refreshMainView();
    renderVentureModal({ actions, state, ui, toast, refreshMainView, closeModal, openModal });
  });
  document.getElementById('btn-comp-ipo-offer')?.addEventListener('click', () => {
    if (typeof actions.companySecondaryOffering !== 'function') return;
    const res = actions.companySecondaryOffering();
    if (!res.ok) { toast(res.reason, 'error'); return; }
    toast(`📈 定向增資完成！募資 ${fmtMoney(res.raisedCash)}，股價 $${res.sharePrice}`, 'gold');
    refreshMainView();
    renderVentureModal({ actions, state, ui, toast, refreshMainView, closeModal, openModal });
  });
  document.getElementById('btn-comp-ipo-buyback')?.addEventListener('click', () => {
    if (typeof actions.companyShareBuyback !== 'function') return;
    const res = actions.companyShareBuyback();
    if (!res.ok) { toast(res.reason, 'error'); return; }
    toast(`🛡️ 回購護盤成功！股價推升至 $${res.sharePrice}（+14%）`, 'gold');
    refreshMainView();
    renderVentureModal({ actions, state, ui, toast, refreshMainView, closeModal, openModal });
  });
  document.getElementById('btn-comp-ipo-sellstake')?.addEventListener('click', () => {
    if (typeof actions.companySellStake !== 'function') return;
    const res = actions.companySellStake(10);
    if (!res.ok) { toast(res.reason, 'error'); return; }
    toast(`💰 高位減持套現 ${fmtMoney(res.proceeds)}！（剩餘持股 ${res.ownership}%）`, 'gold');
    refreshMainView();
    renderVentureModal({ actions, state, ui, toast, refreshMainView, closeModal, openModal });
  });
  document.getElementById('btn-comp-sell')?.addEventListener('click', () => {
    if (!pendingSellConfirm) {
      pendingSellConfirm = true;
      renderVentureModal({ actions, state, ui, toast, refreshMainView, closeModal, openModal });
      return;
    }
    pendingSellConfirm = false;
    const res = actions.sellCompany();
    if (!res.ok) { toast(res.reason, 'error'); return; }
    toast(`已成功出售「${res.soldName}」，套現 ${fmtMoney(res.buyoutProceeds)}！`, 'gold');
    refreshMainView();
    renderVentureModal({ actions, state, ui, toast, refreshMainView, closeModal, openModal });
  });
  for (const btn of body.querySelectorAll('[data-comp-successor]')) {
    btn.addEventListener('click', () => {
      const res = actions.assignCompanySuccessor(btn.dataset.compSuccessor);
      if (!res.ok) { toast(res.reason, 'error'); return; }
      toast(`${res.childName} 已正式接掌家族企業！`, 'gold');
      refreshMainView();
      renderVentureModal({ actions, state, ui, toast, refreshMainView, closeModal, openModal });
    });
  }
}
