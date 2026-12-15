#!/usr/bin/env node
/**
 * 《人生》(Rebirth Life) 端對端（E2E）自動化測試腳本
 *
 * 特色：
 * - 零外部依賴（純 Node.js >= 22 內建 http / fetch / WebSocket + 本機 Chrome 或 Edge CDP）
 * - 自動啟動臨時靜態伺服器與無頭瀏覽器，結束後自動清理暫存設定檔
 * - 完整驗證：
 *   1. 頁面啟動、HUD 狀態與 13 個音檔／12 枚徽章 HTTP 200
 *   2. 音訊系統（靜音切換、音量滑桿、localStorage 持久化、多情境 BGM 切換無錯誤）
 *   3. 家族辦公室（40 歲前合夥席位鎖定、40 歲滿編三席任命／卸任、推動世界專案解鎖第 6 段 ARK 日誌）
 *   4. 觀測者記憶室（四分頁切換、12 枚 512×512 透明徽章載入、6 段 ARK 日誌、Canvas PNG 分享圖卡匯出）
 *   5. 《星光之外：零號世界線》真結局鎖定防呆與雙分支（平凡與共／文明建築師）完整觸發流程
 * - 全程監控 console.error、未捕捉異常與非預期 404/500 請求
 *
 * 用法：
 *   node tests/e2e.mjs
 *   node tests/e2e.mjs --headed              # 開啟可視瀏覽器視窗觀察執行過程
 *   E2E_BROWSER="C:\Path\to\msedge.exe" node tests/e2e.mjs
 */

import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

const HEADED = process.argv.includes('--headed');
const SAVE_SCREENSHOTS = HEADED || process.argv.includes('--screenshots');
const SCREENSHOT_DIR = path.join(__dirname, 'screenshots');
const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
};

const IGNORED_OPTIONAL_404 = new Set(['/favicon.ico', '/mods/override.json']);

/* ------------------------------------------------------------------ */
/* 工具：靜態伺服器、瀏覽器探索與輕量 CDP 用戶端                        */
/* ------------------------------------------------------------------ */

function findBrowserExecutable() {
  if (process.env.E2E_BROWSER && fs.existsSync(process.env.E2E_BROWSER)) {
    return process.env.E2E_BROWSER;
  }
  const candidates =
    process.platform === 'win32'
      ? [
          'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
          'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
          'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
          'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
        ]
      : process.platform === 'darwin'
        ? [
            '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
            '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
            '/Applications/Chromium.app/Contents/MacOS/Chromium',
          ]
        : [
            '/usr/bin/google-chrome',
            '/usr/bin/chromium',
            '/usr/bin/chromium-browser',
            '/usr/bin/microsoft-edge',
          ];

  const found = candidates.find((p) => fs.existsSync(p));
  if (!found) {
    throw new Error('找不到 Chrome / Edge 執行檔，請設定環境變數 E2E_BROWSER 指定路徑。');
  }
  return found;
}

function startStaticServer() {
  const requests = [];
  const server = http.createServer((req, res) => {
    const cleanUrl = decodeURIComponent((req.url || '/').split('?')[0]);
    const rel = cleanUrl === '/' ? 'index.html' : cleanUrl.replace(/^\/+/, '');
    const full = path.resolve(ROOT_DIR, rel);
    if (!full.startsWith(ROOT_DIR) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) {
      requests.push({ url: cleanUrl, status: 404 });
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found');
      return;
    }
    const ext = path.extname(full).toLowerCase();
    requests.push({ url: cleanUrl, status: 200 });
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
      'Cache-Control': 'no-store',
    });
    fs.createReadStream(full).pipe(res);
  });

  return new Promise((resolve, reject) => {
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({
        server,
        baseUrl: `http://127.0.0.1:${port}`,
        requests,
        close: () => new Promise((done) => server.close(() => done())),
      });
    });
  });
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

class CdpSession {
  constructor(ws) {
    this.ws = ws;
    this.nextId = 1;
    this.pending = new Map();
    this.consoleErrors = [];
    this.pageExceptions = [];

    ws.onmessage = (ev) => {
      const msg = JSON.parse(String(ev.data));
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(`CDP ${msg.error.message}`));
        else resolve(msg.result);
      } else if (msg.method === 'Runtime.exceptionThrown') {
        const d = msg.params.exceptionDetails || {};
        this.pageExceptions.push(d.exception?.description || d.text || JSON.stringify(d));
      } else if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
        const text = (msg.params.args || []).map((a) => a.value ?? a.description ?? '').join(' ');
        this.consoleErrors.push(text);
      } else if (msg.method === 'Log.entryAdded' && msg.params.entry?.level === 'error') {
        const entry = msg.params.entry;
        const urlPath = (() => {
          try {
            return new URL(entry.url || '').pathname;
          } catch {
            return '';
          }
        })();
        if (!IGNORED_OPTIONAL_404.has(urlPath)) {
          this.consoleErrors.push(`${entry.text} (${entry.url || ''})`);
        }
      }
    };
  }

  send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = this.nextId++;
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async eval(expression) {
    const res = await this.send('Runtime.evaluate', {
      expression: `(async () => { ${expression} })()`,
      awaitPromise: true,
      returnByValue: true,
    });
    if (res.exceptionDetails) {
      const detail = res.exceptionDetails.exception?.description || res.exceptionDetails.text;
      throw new Error(`頁面腳本執行錯誤：${detail}`);
    }
    return res.result?.value;
  }

  async navigate(url) {
    await this.send('Page.navigate', { url });
    await this.waitFor(`Boolean(document.getElementById('tb-age') && document.querySelectorAll('#log-feed li').length > 0)`, 8000);
  }

  async waitFor(conditionExpr, timeoutMs = 5000) {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      const ok = await this.eval(`return Boolean(${conditionExpr});`);
      if (ok) return true;
      await sleep(80);
    }
    throw new Error(`等待條件逾時 (${timeoutMs}ms)：${conditionExpr}`);
  }

  async click(selector) {
    const ok = await this.eval(`
      const el = document.querySelector(${JSON.stringify(selector)});
      if (!el) throw new Error('找不到元素：' + ${JSON.stringify(selector)});
      if (el.disabled) throw new Error('元素目前為 disabled：' + ${JSON.stringify(selector)});
      el.scrollIntoView({ block: 'center' });
      el.click();
      return true;
    `);
    await sleep(120);
    return ok;
  }

  async screenshot(filename) {
    if (!SAVE_SCREENSHOTS) return null;
    fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
    await sleep(220);
    const { data } = await this.send('Page.captureScreenshot', { format: 'png' });
    const outPath = path.join(SCREENSHOT_DIR, filename);
    fs.writeFileSync(outPath, Buffer.from(data, 'base64'));
    return outPath;
  }

  assertZeroErrors(label) {
    assert.deepEqual(
      this.pageExceptions,
      [],
      `[${label}] 偵測到未捕捉頁面異常：\n${this.pageExceptions.join('\n')}`
    );
    assert.deepEqual(
      this.consoleErrors,
      [],
      `[${label}] 偵測到 console.error：\n${this.consoleErrors.join('\n')}`
    );
  }

  close() {
    try {
      this.ws.close();
    } catch {
      // ignore
    }
  }
}

async function launchBrowser() {
  const browserBin = findBrowserExecutable();
  const cdpPort = 9400 + Math.floor(Math.random() * 400);
  const profileDir = path.join(__dirname, `.e2e_profile_${Date.now()}`);
  fs.mkdirSync(profileDir, { recursive: true });

  const args = [
    ...(HEADED ? [] : ['--headless=new']),
    '--no-sandbox',
    '--disable-dev-shm-usage',
    '--disable-gpu',
    '--disable-crash-reporter',
    '--disable-breakpad',
    '--no-first-run',
    '--no-default-browser-check',
    // 讓 navigator.webdriver === true，使遊戲自動略過全螢幕首頁，測試才能操作與截到真實畫面
    '--enable-automation',
    '--autoplay-policy=no-user-gesture-required',
    '--window-size=1366,900',
    '--remote-allow-origins=*',
    `--remote-debugging-port=${cdpPort}`,
    `--user-data-dir=${profileDir}`,
    'about:blank',
  ];

  const proc = spawn(browserBin, args, { stdio: ['ignore', 'pipe', 'pipe'] });
  let stderrBuf = '';
  proc.stderr.on('data', (d) => {
    stderrBuf += d.toString();
  });

  let wsUrl = null;
  for (let i = 0; i < 40; i++) {
    await sleep(150);
    try {
      const list = await (await fetch(`http://127.0.0.1:${cdpPort}/json/list`)).json();
      const target = list.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
      if (target) {
        wsUrl = target.webSocketDebuggerUrl;
        break;
      }
    } catch {
      // keep polling until CDP opens
    }
  }

  if (!wsUrl) {
    proc.kill();
    try { fs.rmSync(profileDir, { recursive: true, force: true }); } catch {}
    throw new Error(`無法連接瀏覽器 CDP (${browserBin})：\n${stderrBuf.slice(0, 600)}`);
  }

  const ws = new WebSocket(wsUrl);
  await new Promise((resolve, reject) => {
    ws.onopen = resolve;
    ws.onerror = reject;
  });

  const cdp = new CdpSession(ws);
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  await cdp.send('Log.enable');

  const cleanup = async () => {
    cdp.close();
    try {
      proc.kill();
    } catch {
      // ignore
    }
    await sleep(300);
    try {
      fs.rmSync(profileDir, { recursive: true, force: true });
    } catch {
      // ignore locked temp file on Windows
    }
  };

  return { cdp, browserBin, cleanup };
}

/* ------------------------------------------------------------------ */
/* 測試案例主體                                                        */
/* ------------------------------------------------------------------ */

async function runTests() {
  const results = [];
  const runStep = async (name, fn) => {
    const t0 = Date.now();
    try {
      await fn();
      const ms = Date.now() - t0;
      results.push({ name, ok: true, ms });
      console.log(`  [PASS] ${name} (${ms}ms)`);
    } catch (err) {
      const ms = Date.now() - t0;
      results.push({ name, ok: false, ms, error: err });
      console.error(`  [FAIL] ${name} (${ms}ms)\n         ${err.message}`);
      throw err;
    }
  };

  const srv = await startStaticServer();
  const { cdp, browserBin, cleanup } = await launchBrowser();

  console.log(`\n=== 《人生》端對端（E2E）自動化測試開始 ===`);
  console.log(`伺服器：${srv.baseUrl}`);
  console.log(`瀏覽器：${browserBin} (${HEADED ? '可視模式' : '無頭模式'})\n`);

  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'data', 'assets_manifest.json'), 'utf8'));
  const npcs = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'data', 'npcs.json'), 'utf8'));
  const arkData = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'data', 'ark_os_true_ending.json'), 'utf8'));

  try {
    /* -------------------------------------------------------------- */
    /* Suite 1：初始啟動、HUD 顯示與音畫資源 HTTP 200 檢核              */
    /* -------------------------------------------------------------- */
    await runStep('1. 首頁載入、基礎 HUD 與新音檔／徽章資源 HTTP 200 驗證', async () => {
      await cdp.navigate(`${srv.baseUrl}/index.html`);
      const hud = await cdp.eval(`
        return {
          title: document.title,
          age: document.getElementById('tb-age')?.textContent?.trim(),
          runCount: document.getElementById('tb-runcount')?.textContent?.trim(),
          logCount: document.querySelectorAll('#log-feed li').length,
          hasAudioBar: Boolean(document.getElementById('btn-audio-mute') && document.getElementById('audio-volume')),
          hasWealthBtn: Boolean(document.getElementById('btn-open-wealth')),
          hasObserverBtn: Boolean(document.getElementById('btn-open-observer')),
        };
      `);
      assert.equal(hud.age, '年齡 6', '初始年齡應為 6 歲');
      assert.equal(hud.runCount, '第 1 周目', '初始應為第 1 周目');
      assert.ok(hud.logCount >= 1, '生活日誌應至少有一筆開局紀錄');
      assert.equal(hud.hasAudioBar, true, '頂欄應包含音訊控制列');
      assert.equal(hud.hasWealthBtn, true, '頂欄應包含家族辦公室按鈕');
      assert.equal(hud.hasObserverBtn, true, '頂欄應包含觀測者記憶室按鈕');

      const assetUrls = [
        ...(manifest.audio?.bgm || []),
        ...(manifest.audio?.sfx || []),
        ...(manifest.badges || []),
      ].map((p) => p.replace(/^\./, ''));
      assert.equal(manifest.audio.bgm.length, 4, '應有 4 首 BGM');
      assert.equal(manifest.audio.sfx.length, 9, '應有 9 個 SFX');
      assert.equal(manifest.badges.length, 12, '應有 12 枚成就徽章');

      for (const u of assetUrls) {
        const resp = await fetch(`${srv.baseUrl}${u}`);
        assert.equal(resp.status, 200, `資源應回傳 HTTP 200：${u}`);
      }
      cdp.assertZeroErrors('Suite 1');
    });

    /* -------------------------------------------------------------- */
    /* Suite 2：音訊系統 E2E（靜音、音量、持久化、多情境切換）           */
    /* -------------------------------------------------------------- */
    await runStep('2. 音訊系統：音量調整、靜音持久化與多情境 BGM 切換', async () => {
      // 調整音量滑桿到 80%
      const afterVol = await cdp.eval(`
        const slider = document.getElementById('audio-volume');
        slider.value = '80';
        slider.dispatchEvent(new Event('input', { bubbles: true }));
        return {
          btnText: document.getElementById('btn-audio-mute').textContent.trim(),
          prefs: JSON.parse(localStorage.getItem('rebirth_audio_prefs_v1') || '{}'),
        };
      `);
      assert.equal(afterVol.btnText, '🔊', '音量 80% 時圖示應為 🔊');
      assert.equal(afterVol.prefs.muted, false, '調整音量後 muted 應為 false');
      assert.ok(Math.abs(afterVol.prefs.volume - 0.8) < 0.001, 'localStorage 應保存 volume=0.8');

      // 點擊靜音按鈕並確認持久化
      await cdp.click('#btn-audio-mute');
      const mutedState = await cdp.eval(`
        return {
          btnText: document.getElementById('btn-audio-mute').textContent.trim(),
          prefs: JSON.parse(localStorage.getItem('rebirth_audio_prefs_v1') || '{}'),
        };
      `);
      assert.equal(mutedState.btnText, '🔇', '靜音後圖示應變為 🔇');
      assert.equal(mutedState.prefs.muted, true, 'localStorage 應保存 muted=true');

      // 重整頁面驗證靜音與音量偏好保留
      await cdp.navigate(`${srv.baseUrl}/index.html`);
      const persisted = await cdp.eval(`
        return {
          btnText: document.getElementById('btn-audio-mute').textContent.trim(),
          sliderVal: document.getElementById('audio-volume').value,
        };
      `);
      assert.equal(persisted.btnText, '🔇', '重整後應保留靜音狀態');
      assert.equal(persisted.sliderVal, '80', '重整後應保留音量滑桿 80%');

      // 取消靜音並切換不同介面觸發 romance / era_wave / crisis_ark / daily 情境切換
      await cdp.click('#btn-audio-mute');
      const unmutedBtn = await cdp.eval(`return document.getElementById('btn-audio-mute').textContent.trim();`);
      assert.equal(unmutedBtn, '🔊', '取消靜音後圖示應恢復 🔊');
      await cdp.screenshot('01_home_audio.png');

      await cdp.click('.room-object[data-object="phone"]');
      await cdp.click('[data-close="phone"]');
      await cdp.click('#btn-open-wealth');
      await cdp.click('[data-close="wealth"]');
      await cdp.click('#btn-open-observer');
      await cdp.click('[data-close="observer"]');

      cdp.assertZeroErrors('Suite 2');
    });

    /* -------------------------------------------------------------- */
    /* Suite 3：家族辦公室（未滿 40 歲鎖定 → 42 歲合夥滿編與世界專案）  */
    /* -------------------------------------------------------------- */
    await runStep('3. 家族辦公室：40 歲前鎖定防呆、滿編 3 席合夥人與世界專案推進', async () => {
      // 3a. 確認 6 歲未滿 40 歲時，合夥席位呈現鎖定提示
      await cdp.click('#btn-open-wealth');
      await cdp.click('[data-wealth-tab="partners"]');
      const lockedPartners = await cdp.eval(`
        const body = document.getElementById('wealth-content').textContent;
        const selects = document.querySelectorAll('#wealth-content [data-partner-seat]').length;
        return { body, selects };
      `);
      assert.equal(lockedPartners.selects, 0, '未滿 40 歲不可出現合夥人任命下拉選單');
      assert.ok(lockedPartners.body.includes('40 歲'), '應顯示 40 歲解鎖說明');
      await cdp.click('[data-close="wealth"]');

      // 3b. 準備 42 歲家族辦公室階段的真實 Run / Meta 存檔（3 位高好感夥伴、充裕資金、4 次死劫生還、5 段 ARK 日誌）
      const topThreeNpcs = npcs.slice(0, 3).map((n) => n.id);
      const fiveArkLogs = arkData.anomalyLogs.slice(0, 5).map((l) => l.id);

      await cdp.eval(`
        const run = JSON.parse(localStorage.getItem('rebirth_run_v1'));
        const meta = JSON.parse(localStorage.getItem('rebirth_meta_v1'));
        run.age = 42;
        run.turn = 45;
        run.money = 800000000;
        run.npcState = run.npcState || {};
        const npcIds = ${JSON.stringify(topThreeNpcs)};
        for (const id of npcIds) {
          run.npcState[id] = {
            met: true,
            affection: 85,
            companionCount: 6,
            relationship: id === npcIds[0] ? 'lover' : 'friend',
            unlockedStages: ['meet', 'close'],
          };
        }
        meta.runCount = 2;
        meta.survivedCrises = [
          'death_high_altitude_accident',
          'death_heart',
          'death_overwork_collapse',
          'death_traffic_accident',
        ];
        meta.arkAnomalyLogs = ${JSON.stringify(fiveArkLogs)};
        meta.rewrittenWorldProjects = [];
        meta.unsentLetters = [
          {
            id: 'letter_e2e_1',
            npcId: npcIds[0],
            npcName: ${JSON.stringify(npcs[0].name)},
            deathAge: 38,
            crisisTitle: '深夜職場過勞心源性昏迷',
            letterText: '測試用跨周目遺信：若你在下一個清晨活過 38 歲，請記得喝一杯溫熱的手沖咖啡。',
            createdAtRun: 1,
            fulfilled: true,
            fulfilledAtRun: 2,
          },
        ];
        localStorage.setItem('rebirth_run_v1', JSON.stringify(run));
        localStorage.setItem('rebirth_meta_v1', JSON.stringify(meta));
      `);

      await cdp.navigate(`${srv.baseUrl}/index.html`);
      const ageLabel = await cdp.eval(`return document.getElementById('tb-age').textContent.trim();`);
      assert.equal(ageLabel, '年齡 42', '載入 42 歲存檔後頂欄應顯示年齡 42');

      // 開啟家族辦公室 → 伴侶合夥席位，依序任命 CIO / CHO / CCO 三席
      await cdp.click('#btn-open-wealth');
      await cdp.click('[data-wealth-tab="partners"]');

      const seatAssignments = [
        ['cio', topThreeNpcs[0]],
        ['cho', topThreeNpcs[1]],
        ['cco', topThreeNpcs[2]],
      ];
      for (const [seat, npcId] of seatAssignments) {
        await cdp.eval(`
          const sel = document.querySelector('#wealth-content select[data-partner-seat="${seat}"]');
          if (!sel) throw new Error('找不到合夥席位選單：${seat}');
          sel.value = ${JSON.stringify(npcId)};
          sel.dispatchEvent(new Event('change', { bubbles: true }));
        `);
        await sleep(120);
      }

      // 驗證 3 席滿編寫入 Run 存檔並解鎖 ach_office_partners 成就
      const afterPartners = await cdp.eval(`
        const run = JSON.parse(localStorage.getItem('rebirth_run_v1'));
        const meta = JSON.parse(localStorage.getItem('rebirth_meta_v1'));
        return {
          seats: run.wealth?.partnerSeats,
          achievements: meta.achievements || [],
        };
      `);
      assert.equal(afterPartners.seats.cio, topThreeNpcs[0], 'CIO 席位應正確任命');
      assert.equal(afterPartners.seats.cho, topThreeNpcs[1], 'CHO 席位應正確任命');
      assert.equal(afterPartners.seats.cco, topThreeNpcs[2], 'CCO 席位應正確任命');
      assert.ok(
        afterPartners.achievements.includes('ach_office_partners'),
        '三席滿編應自動解鎖 ach_office_partners（雙人改寫世界）成就'
      );

      // 驗證卸任再重派
      await cdp.eval(`
        const sel = document.querySelector('#wealth-content select[data-partner-seat="cio"]');
        sel.value = '';
        sel.dispatchEvent(new Event('change', { bubbles: true }));
      `);
      await sleep(100);
      const vacated = await cdp.eval(`return JSON.parse(localStorage.getItem('rebirth_run_v1')).wealth.partnerSeats.cio;`);
      assert.equal(vacated, null, '卸任 CIO 後席位應為 null');

      await cdp.eval(`
        const sel = document.querySelector('#wealth-content select[data-partner-seat="cio"]');
        sel.value = ${JSON.stringify(topThreeNpcs[0])};
        sel.dispatchEvent(new Event('change', { bubbles: true }));
      `);
      await sleep(100);
      await cdp.screenshot('02_family_office_partners.png');

      // 3c. 切換「世界線大事」投入資金推動專案 → 應記錄 rewrittenWorldProjects 並補完第 6 段 ARK 日誌！
      await cdp.click('[data-wealth-tab="world"]');
      const beforeMoney = await cdp.eval(`return JSON.parse(localStorage.getItem('rebirth_run_v1')).money;`);
      await cdp.click('#wealth-content [data-fund-world]');
      await sleep(150);

      const afterWorld = await cdp.eval(`
        const run = JSON.parse(localStorage.getItem('rebirth_run_v1'));
        const meta = JSON.parse(localStorage.getItem('rebirth_meta_v1'));
        return {
          money: run.money,
          doneCount: (run.wealth?.worldProjectIds || []).length,
          rewrittenCount: (meta.rewrittenWorldProjects || []).length,
          arkLogs: meta.arkAnomalyLogs || [],
          achievements: meta.achievements || [],
          hasDoneLabel: document.getElementById('wealth-content').textContent.includes('已改寫世界線'),
        };
      `);
      assert.ok(afterWorld.money < beforeMoney, '推動世界專案後應正確扣除資金');
      assert.ok(afterWorld.doneCount >= 1, 'Run 存檔應記錄已完成世界專案');
      assert.ok(afterWorld.rewrittenCount >= 1, 'Meta 存檔應記錄已改寫世界線專案');
      assert.equal(afterWorld.hasDoneLabel, true, '介面應顯示「已改寫世界線」狀態');
      assert.ok(afterWorld.arkLogs.includes('ark_log_06'), '已有 5 段日誌時推動世界專案應自動補完第 6 段 ARK 日誌');
      assert.ok(afterWorld.achievements.includes('ach_ark_decoder'), '集滿 6 段日誌應解鎖 ach_ark_decoder 成就');

      await cdp.click('[data-close="wealth"]');
      cdp.assertZeroErrors('Suite 3');
    });

    /* -------------------------------------------------------------- */
    /* Suite 4：觀測者記憶室四分頁、12 徽章圖片與 Canvas PNG 分享卡     */
    /* -------------------------------------------------------------- */
    await runStep('4. 觀測者記憶室：星圖、12 枚 512px 徽章、遺信、ARK 日誌與 PNG 圖卡匯出', async () => {
      await cdp.click('#btn-open-observer');

      // 4a. 檢查周目星圖與零號世界線入口按鈕已解鎖可見
      const starState = await cdp.eval(`
        const obs = document.getElementById('observer-content').textContent;
        const zeroBtn = document.getElementById('btn-enter-zero-worldline');
        return {
          text: obs,
          zeroVisible: Boolean(zeroBtn && !zeroBtn.hidden),
        };
      `);
      assert.ok(starState.text.includes('3 / 9'), '星圖應顯示九大死劫生還 3 / 9');
      assert.ok(starState.text.includes('6 / 6'), '星圖應顯示 ARK-OS 異常日誌 6 / 6');
      assert.equal(starState.zeroVisible, true, '達標後「進入零號世界線」按鈕必須顯示');

      // 4b. 12 枚成就徽章分頁：全部 12 張 512×512 PNG 實圖載入確認
      await cdp.click('[data-obs-tab="badges"]');
      await sleep(300);
      const badgeCheck = await cdp.eval(`
        const imgs = Array.from(document.querySelectorAll('#observer-content .badge-card__img'));
        await Promise.all(imgs.map((img) => {
          img.loading = 'eager';
          if (img.complete) return Promise.resolve();
          return new Promise((res) => { img.onload = res; img.onerror = res; });
        }));
        const unlockedCount = document.querySelectorAll('#observer-content .badge-card:not(.is-locked)').length;
        return {
          count: imgs.length,
          all512: imgs.every((i) => i.complete && i.naturalWidth === 512 && i.naturalHeight === 512),
          broken: imgs.filter((i) => !i.complete || i.naturalWidth === 0).map((i) => i.src),
          unlockedCount,
        };
      `);
      assert.equal(badgeCheck.count, 12, '應渲染全部 12 枚成就徽章');
      assert.deepEqual(badgeCheck.broken, [], '不應有任何破圖徽章');
      assert.equal(badgeCheck.all512, true, '全部 12 枚徽章皆應為 512×512 有效 PNG');
      assert.ok(badgeCheck.unlockedCount >= 2, '應至少顯示 2 枚已解鎖成就徽章');
      await cdp.screenshot('03_observer_badges.png');

      // 4c. 未竟之約遺信分頁
      await cdp.click('[data-obs-tab="letters"]');
      const letterText = await cdp.eval(`return document.getElementById('observer-content').textContent;`);
      assert.ok(letterText.includes('已於第 2 周目命運補完'), '未竟之約分頁應顯示已補完遺信');

      // 4d. ARK-OS 日誌分頁：確認 6 段全解鎖且縮圖皆有效載入
      await cdp.click('[data-obs-tab="ark"]');
      await sleep(250);
      const arkCheck = await cdp.eval(`
        const cards = Array.from(document.querySelectorAll('#observer-content .ark-log-card'));
        const unlocked = cards.filter((c) => !c.classList.contains('is-locked')).length;
        const imgs = Array.from(document.querySelectorAll('#observer-content .ark-log-card__cg'));
        await Promise.all(imgs.map((img) => {
          img.loading = 'eager';
          if (img.complete) return Promise.resolve();
          return new Promise((res) => { img.onload = res; img.onerror = res; });
        }));
        return {
          total: cards.length,
          unlocked,
          imgCount: imgs.length,
          brokenImgs: imgs.filter((i) => !i.complete || i.naturalWidth === 0).map((i) => i.src),
        };
      `);
      assert.equal(arkCheck.total, 6, 'ARK-OS 分頁應呈現 6 段異常日誌');
      assert.equal(arkCheck.unlocked, 6, '6 段異常日誌應全數處於解鎖狀態');
      assert.equal(arkCheck.imgCount, 6, '每段日誌皆應呈現對應元敘事 CG 縮圖');
      assert.deepEqual(arkCheck.brokenImgs, [], '不應有任何 ARK 日誌 CG 破圖');

      // 4e. Canvas PNG 分享圖卡一鍵匯出驗證
      const pngExport = await cdp.eval(`
        let captured = null;
        const origClick = HTMLAnchorElement.prototype.click;
        HTMLAnchorElement.prototype.click = function () {
          captured = { download: this.download, href: this.href };
        };
        try {
          document.getElementById('btn-export-sharecard').click();
        } finally {
          HTMLAnchorElement.prototype.click = origClick;
        }
        return captured;
      `);
      assert.ok(pngExport, '應觸發分享圖卡下載動作');
      assert.match(pngExport.download, /^rebirth_observer_run\d+\.png$/, '匯出檔名應符合 rebirth_observer_runN.png');
      assert.ok(pngExport.href.startsWith('data:image/png;base64,'), '匯出內容應為有效 PNG DataURL');
      assert.ok(pngExport.href.length > 5000, '產出的 Canvas PNG 內容不應為空白');

      cdp.assertZeroErrors('Suite 4');
    });

    /* -------------------------------------------------------------- */
    /* Suite 5：《星光之外：零號世界線》終極真結局雙分支全流程 E2E       */
    /* -------------------------------------------------------------- */
    await runStep('5. 終極真結局：《星光之外：零號世界線》雙分支觸發與結局結算驗證', async () => {
      // 5a. 從觀測者記憶室點擊「進入《星光之外：零號世界線》」
      await cdp.click('#btn-enter-zero-worldline');
      const zeroModal = await cdp.eval(`
        const m = document.getElementById('modal-zero-worldline');
        const img = document.querySelector('#zero-visual img');
        if (img && !img.complete) {
          await new Promise((res) => { img.onload = res; img.onerror = res; });
        }
        const branches = Array.from(document.querySelectorAll('[data-zero-branch]')).map((b) => b.dataset.zeroBranch);
        return {
          open: Boolean(m && !m.hidden),
          imgOk: Boolean(img && img.complete && img.naturalWidth > 0),
          branches,
        };
      `);
      assert.equal(zeroModal.open, true, '應開啟零號世界線分支選擇彈窗');
      assert.equal(zeroModal.imgOk, true, '零號世界線星光 CG 應完整載入');
      assert.deepEqual(
        zeroModal.branches,
        ['zero_branch_beloved', 'zero_branch_architect'],
        '應呈現完整兩條終局分支'
      );
      await cdp.screenshot('04_zero_worldline_branches.png');

      // 5b. 觸發分支一：zero_branch_beloved（平凡與共）
      await cdp.click('[data-zero-branch="zero_branch_beloved"]');
      await sleep(200);
      const endingBeloved = await cdp.eval(`
        const mEnd = document.getElementById('modal-ending');
        const mZero = document.getElementById('modal-zero-worldline');
        const mObs = document.getElementById('modal-observer');
        const img = document.querySelector('#ending-visual img');
        if (img && !img.complete) {
          img.loading = 'eager';
          await new Promise((res) => { img.onload = res; img.onerror = res; });
        }
        const meta = JSON.parse(localStorage.getItem('rebirth_meta_v1'));
        return {
          endingOpen: Boolean(mEnd && !mEnd.hidden),
          zeroClosed: Boolean(mZero && mZero.hidden),
          obsClosed: Boolean(mObs && mObs.hidden),
          title: document.getElementById('ending-title')?.textContent?.trim(),
          desc: document.getElementById('ending-desc')?.textContent?.trim(),
          imgOk: Boolean(img && img.complete && img.naturalWidth > 0),
          achievements: meta.achievements || [],
          achievedEndings: meta.achievedEndings || [],
        };
      `);
      assert.equal(endingBeloved.endingOpen, true, '選擇分支一後應開啟結局彈窗');
      assert.equal(endingBeloved.zeroClosed, true, '分支選擇彈窗應已關閉');
      assert.equal(endingBeloved.obsClosed, true, '觀測者記憶室應已關閉');
      assert.ok(endingBeloved.title.includes('平凡與共'), `結局標題應為《平凡與共》，實際：${endingBeloved.title}`);
      assert.ok(endingBeloved.desc.length > 40, '應顯示完整終極真結局劇情文字');
      assert.equal(endingBeloved.imgOk, true, '結局星光 CG 應載入完成');
      assert.ok(endingBeloved.achievements.includes('ach_zero_worldline'), '應解鎖 ach_zero_worldline 終極成就');
      assert.ok(
        endingBeloved.achievedEndings.includes('ending_zero_worldline_beloved'),
        'Meta 存檔應寫入 ending_zero_worldline_beloved 結局紀錄'
      );
      await cdp.screenshot('05_true_ending_beloved.png');

      // 5c. 從結局彈窗開啟觀測者記憶室再測試第二條分支：zero_branch_architect（文明建築師）
      await cdp.click('#btn-ending-observer');
      await cdp.click('#btn-enter-zero-worldline');
      await cdp.click('[data-zero-branch="zero_branch_architect"]');
      await sleep(200);
      const endingArchitect = await cdp.eval(`
        const meta = JSON.parse(localStorage.getItem('rebirth_meta_v1'));
        return {
          title: document.getElementById('ending-title')?.textContent?.trim(),
          achievedEndings: meta.achievedEndings || [],
        };
      `);
      assert.ok(
        endingArchitect.title.includes('文明建築師'),
        `分支二結局標題應為《文明建築師》，實際：${endingArchitect.title}`
      );
      assert.ok(
        endingArchitect.achievedEndings.includes('ending_zero_worldline_architect'),
        'Meta 存檔應寫入 ending_zero_worldline_architect 結局紀錄'
      );

      // 5d. 防呆反向驗證：清空存檔回到全新第 1 周目時，零號世界線入口必須保持鎖定隱藏
      await cdp.eval(`
        localStorage.removeItem('rebirth_meta_v1');
        localStorage.removeItem('rebirth_run_v1');
      `);
      await cdp.navigate(`${srv.baseUrl}/index.html`);
      await cdp.click('#btn-open-observer');
      const lockedZero = await cdp.eval(`return Boolean(document.getElementById('btn-enter-zero-worldline')?.hidden);`);
      assert.equal(lockedZero, true, '未達條件的新周目不可顯示進入零號世界線按鈕');

      cdp.assertZeroErrors('Suite 5');
    });

    /* -------------------------------------------------------------- */
    /* Suite 6：千億首富財富階級、38 件頂級奢華品圖資與包場掃貨驗證      */
    /* -------------------------------------------------------------- */
    await runStep('6. 財富階級與奢華藏館：35 歲前千億首富、7 大分類、44 件藏品與一鍵包場掃貨', async () => {
      // 6a. 注入 33 歲重生二周目千億首富狀態（$3,200 億）並重新載入頁面
      await cdp.eval(`
        const run = JSON.parse(localStorage.getItem('rebirth_run_v1'));
        const meta = JSON.parse(localStorage.getItem('rebirth_meta_v1'));
        meta.runCount = 2;
        run.age = 33;
        run.turn = 42;
        run.stage = 'prime';
        run.money = 320000000000;
        run.wealth = run.wealth || { staffIds: [], luxuryIds: [], worldProjectIds: [], celebrityCooldowns: {}, partnerSeats: { cio: null, cho: null, cco: null } };
        run.wealth.staffIds = ['staff_cio', 'staff_quant_lab', 'staff_ma_bankers', 'staff_sovereign_fund'];
        run.wealth.luxuryIds = [];
        localStorage.setItem('rebirth_run_v1', JSON.stringify(run));
        localStorage.setItem('rebirth_meta_v1', JSON.stringify(meta));
      `);
      await cdp.navigate(`${srv.baseUrl}/index.html`);

      // 6b. 驗證頂部 HUD 顯示千億全球首富階級與中文金額單位
      const hudWealth = await cdp.eval(`
        return {
          age: document.getElementById('tb-age')?.textContent?.trim(),
          money: document.getElementById('tb-money')?.textContent?.trim(),
        };
      `);
      assert.equal(hudWealth.age, '年齡 33', '應顯示 33 歲（35 歲前達標千億首富）');
      assert.ok(hudWealth.money.includes('3,200億') && hudWealth.money.includes('千億全球首富'), `HUD 應顯示千億全球首富，實際：${hudWealth.money}`);

      // 6c. 開啟家族辦公室 → 切到奢華收藏，驗證財富階級橫幅、6 大分類與全部 30 件 PNG 圖資皆完整載入
      await cdp.click('#btn-open-wealth');
      await cdp.click('[data-wealth-tab="luxury"]');
      await sleep(300);

      const luxCatalog = await cdp.eval(`
        const banner = document.querySelector('#wealth-content .wealth-tier-banner')?.textContent || '';
        const catBtns = Array.from(document.querySelectorAll('#wealth-content [data-lux-cat]')).map((b) => b.dataset.luxCat);
        const cards = document.querySelectorAll('#wealth-content .wealth-card');
        const imgs = Array.from(document.querySelectorAll('#wealth-content .wealth-card__sprite'));
        await Promise.all(imgs.map((img) => {
          img.loading = 'eager';
          if (img.complete) return Promise.resolve();
          return new Promise((res) => { img.onload = res; img.onerror = res; });
        }));
        return {
          banner,
          catBtns,
          cardCount: cards.length,
          imgCount: imgs.length,
          brokenImgs: imgs.filter((i) => !i.complete || i.naturalWidth === 0).map((i) => i.src),
        };
      `);
      assert.ok(luxCatalog.banner.includes('T8 · 千億全球首富'), '家族辦公室應顯示 T8 千億全球首富橫幅');
      assert.equal(luxCatalog.catBtns.length, 8, '應呈現「全部」＋ 7 大頂級消費分類按鈕（含養生與生命科學）');
      assert.equal(luxCatalog.cardCount, 44, '奢華藏館應呈現全部 44 件可購買頂級藏品（含 6 件千億奇觀）');
      assert.equal(luxCatalog.imgCount, 44, '全部 44 件藏品皆應配置專屬 PNG 插圖');
      assert.deepEqual(luxCatalog.brokenImgs, [], '不應有任何奢華藏品破圖');
      await cdp.screenshot('06_wealth_tier_luxuries.png');

      // 6d. 分類篩選並實際點擊購買：私人飛機、私人島嶼、城堡、莊園
      await cdp.click('#wealth-content [data-lux-cat="飛機與遊艇"]');
      await cdp.click('#wealth-content [data-buy-luxury="lux_jet"]');
      await cdp.click('#wealth-content [data-lux-cat="私人島嶼與地標"]');
      await cdp.click('#wealth-content [data-buy-luxury="lux_private_island"]');
      await cdp.click('#wealth-content [data-lux-cat="豪宅莊園古堡"]');
      await cdp.click('#wealth-content [data-buy-luxury="lux_royal_castle"]');
      await cdp.click('#wealth-content [data-buy-luxury="lux_grand_estate"]');

      const afterFour = await cdp.eval(`
        const run = JSON.parse(localStorage.getItem('rebirth_run_v1'));
        return { owned: run.wealth?.luxuryIds || [], money: run.money };
      `);
      for (const reqId of ['lux_jet', 'lux_private_island', 'lux_royal_castle', 'lux_grand_estate']) {
        assert.ok(afterFour.owned.includes(reqId), `應成功購入頂級藏品：${reqId}`);
      }

      // 6e. 切回「全部」點擊「首富一鍵包場掃貨」，買光全部 30/30 件！
      await cdp.eval(`
        const st = window.RebirthLife.getState();
        st.run.money = 2200000000000; // 模擬兆級資本包場掃光 44 件含 6 件千億奇觀
      `);
      await cdp.click('#wealth-content [data-lux-cat="全部"]');
      await cdp.click('#btn-buy-all-lux');
      await sleep(250);

      const afterSweep = await cdp.eval(`
        const run = JSON.parse(localStorage.getItem('rebirth_run_v1'));
        const summaryText = document.getElementById('wealth-content')?.textContent || '';
        const sweepDisabled = Boolean(document.getElementById('btn-buy-all-lux')?.disabled);
        return {
          ownedCount: (run.wealth?.luxuryIds || []).length,
          remainingMoney: run.money,
          has44of44: summaryText.includes('44 / 44'),
          sweepDisabled,
        };
      `);
      assert.equal(afterSweep.ownedCount, 44, '一鍵包場掃貨後應擁有全部 44 件頂級藏品');
      assert.equal(afterSweep.has44of44, true, '介面應顯示奢華收藏 44 / 44');
      assert.equal(afterSweep.sweepDisabled, true, '全圖鑑收齊後掃貨按鈕應轉為停用');
      assert.ok(afterSweep.remainingMoney > 1e11, '買光全地球 44 件頂級藏品後仍保有千億以上現金');
      await cdp.screenshot('07_luxury_sweep_30of30.png');

      await cdp.click('[data-close="wealth"]');
      cdp.assertZeroErrors('Suite 6');
    });

    /* -------------------------------------------------------------- */
    /* Suite 7：父母線（雙親羈絆、家庭和諧 Buff、疏離警訊與時間背包入口）   */
    /* -------------------------------------------------------------- */
    await runStep('7. 父母線：雙親羈絆介面、歲月靜好 Buff、持續陪伴警示與時間背包連動', async () => {
      // 7a. 注入已修復婚姻且維持陪伴的 35 歲存檔 → 驗證頂欄 Buff 膠囊與雙親羈絆視窗
      await cdp.eval(`
        const run = JSON.parse(localStorage.getItem('rebirth_run_v1'));
        run.age = 35;
        run.turn = 60;
        run.stage = 'prime';
        run.parents = {
          harmony: 100,
          omenSeen: 3,
          accompanyTurns: 48,
          accompanyAfterReconcile: 12,
          lastAccompanyTurn: 59,
          neglectTurns: 0,
          neglectWarned: false,
          rootCauseFound: true,
          repairStage: 3,
          reconciled: true,
          divorced: false,
          fatherAlive: true,
          motherAlive: true,
          fatherDeathAge: null,
          motherDeathAge: null,
          diedByNeglect: false,
          peacefulDad: false,
          peacefulMom: false,
          harmonyLegacy: false,
        };
        localStorage.setItem('rebirth_run_v1', JSON.stringify(run));
      `);
      await cdp.navigate(`${srv.baseUrl}/index.html`);

      const harmonyBtn = await cdp.eval(`
        const btn = document.getElementById('btn-open-parents');
        return {
          text: btn?.textContent?.trim(),
          hasHarmonyClass: Boolean(btn?.classList.contains('is-harmony')),
        };
      `);
      assert.ok(harmonyBtn.text.includes('家庭和諧 Buff'), `頂欄應顯示家庭和諧 Buff，實際：${harmonyBtn.text}`);
      assert.equal(harmonyBtn.hasHarmonyClass, true, '頂欄雙親按鈕應套用 is-harmony 金色樣式');

      await cdp.click('#btn-open-parents');
      await sleep(180);
      const harmonyModal = await cdp.eval(`
        const modal = document.getElementById('modal-parents');
        const txt = document.getElementById('parents-modal-body')?.textContent || '';
        const buffActive = Boolean(document.querySelector('#parents-modal-body .parents-buff-card.is-active'));
        const doneStages = document.querySelectorAll('#parents-modal-body .parents-stage-item.is-done').length;
        return {
          open: Boolean(modal && !modal.hidden),
          txt,
          buffActive,
          doneStages,
        };
      `);
      assert.equal(harmonyModal.open, true, '應成功開啟雙親羈絆視窗');
      assert.equal(harmonyModal.buffActive, true, '歲月靜好 Buff 卡片應顯示生效中樣式');
      assert.equal(harmonyModal.doneStages, 4, '應顯示全部 4 個修復階段皆已完成');
      assert.ok(harmonyModal.txt.includes('持續陪伴維繫'), '應顯示修復後的持續陪伴提醒區塊');
      await cdp.screenshot('08_parents_harmony_modal.png');

      // 7b. 點擊「前往時間背包安排陪伴」應切換到時間背包且看得到兩種陪伴父母活動
      await cdp.click('#btn-parents-go-backpack');
      await sleep(180);
      const bpCheck = await cdp.eval(`
        const parentsClosed = Boolean(document.getElementById('modal-parents')?.hidden);
        const bpOpen = Boolean(document.getElementById('modal-backpack') && !document.getElementById('modal-backpack').hidden);
        const palText = document.getElementById('block-palette')?.textContent || '';
        return { parentsClosed, bpOpen, hasAccompany: palText.includes('陪伴父母 · 家常晚飯') };
      `);
      assert.equal(bpCheck.parentsClosed, true, '切換後雙親羈絆視窗應關閉');
      assert.equal(bpCheck.bpOpen, true, '應開啟時間背包視窗');
      assert.equal(bpCheck.hasAccompany, true, '時間背包可用方塊中應提供「陪伴父母 · 家常晚飯」');
      await cdp.click('[data-bp-tab="tree"]');
      await sleep(150);
      const hasTripTree = await cdp.eval(`return (document.getElementById('block-palette')?.textContent || '').includes('陪父母慢活出遊與體檢');`);
      assert.equal(hasTripTree, true, '18 歲以上技能樹中應提供「陪父母慢活出遊與體檢」進階陪伴方塊');
      await cdp.click('[data-close="backpack"]');

      // 7c. 模擬修復後連續 6 回合未陪伴 → 頂欄應轉為紅色警訊脈衝
      await cdp.eval(`
        const run = JSON.parse(localStorage.getItem('rebirth_run_v1'));
        run.parents.neglectTurns = 6;
        localStorage.setItem('rebirth_run_v1', JSON.stringify(run));
      `);
      await cdp.navigate(`${srv.baseUrl}/index.html`);
      const warnBtn = await cdp.eval(`
        const btn = document.getElementById('btn-open-parents');
        return {
          text: btn?.textContent?.trim(),
          hasWarnClass: Boolean(btn?.classList.contains('is-warn')),
        };
      `);
      assert.ok(warnBtn.text.includes('雙親渴望陪伴'), `連續疏離時頂欄應顯示渴望陪伴警示，實際：${warnBtn.text}`);
      assert.equal(warnBtn.hasWarnClass, true, '連續疏離時頂欄按鈕應套用 is-warn 警示樣式');

      // 7d. 模擬未修復線 38 歲雙親相繼驟逝 → 應顯示 34/37 歲紀錄且隱藏前往背包陪伴按鈕
      await cdp.eval(`
        const run = JSON.parse(localStorage.getItem('rebirth_run_v1'));
        run.age = 38;
        run.parents.reconciled = false;
        run.parents.divorced = true;
        run.parents.fatherAlive = false;
        run.parents.motherAlive = false;
        run.parents.fatherDeathAge = 34;
        run.parents.motherDeathAge = 37;
        run.parents.harmony = 0;
        localStorage.setItem('rebirth_run_v1', JSON.stringify(run));
      `);
      await cdp.navigate(`${srv.baseUrl}/index.html`);
      await cdp.click('#btn-open-parents');
      await sleep(150);
      const goneCheck = await cdp.eval(`
        const txt = document.getElementById('parents-modal-body')?.textContent || '';
        const goBpHidden = Boolean(document.getElementById('btn-parents-go-backpack')?.hidden);
        return {
          hasDad34: txt.includes('34 歲時心梗驟逝'),
          hasMom37: txt.includes('37 歲時積鬱病逝'),
          goBpHidden,
        };
      `);
      assert.equal(goneCheck.hasDad34, true, '未修復線應顯示父親 34 歲心梗驟逝紀錄');
      assert.equal(goneCheck.hasMom37, true, '未修復線應顯示母親 37 歲積鬱病逝紀錄');
      assert.equal(goneCheck.goBpHidden, true, '雙親皆離世後應隱藏前往時間背包陪伴按鈕');

      await cdp.click('[data-close="parents"]');
      cdp.assertZeroErrors('Suite 7');
    });

    /* -------------------------------------------------------------- */
    /* Suite 8：角色生活圈群組、特殊奇遇解鎖、人際關係網與群體劇情聯絡簿   */
    /* -------------------------------------------------------------- */
    await runStep('8. 角色生活圈與人際關係網：10 大分組、特殊圈解鎖、彼此關係標籤與群體劇情進度', async () => {
      // 8a. 注入 30 歲存檔：已修復父母、已投入慈善、已成立家族辦公室，並已體驗老街家宴群體劇情
      await cdp.eval(`
        const run = JSON.parse(localStorage.getItem('rebirth_run_v1'));
        run.age = 30;
        run.turn = 48;
        run.stage = 'prime';
        run.careerChosen = true;
        run.money = 25000000;
        run.charityCount = 1;
        run.wealth = run.wealth || { staffIds: [], luxuryIds: [], worldProjectIds: [], celebrityCooldowns: {}, partnerSeats: { cio: null, cho: null, cco: null } };
        run.wealth.staffIds = ['staff_cio'];
        run.parents = run.parents || {};
        run.parents.reconciled = true;
        run.parents.fatherAlive = true;
        run.parents.motherAlive = true;
        run.parents.diedByNeglect = false;
        run.parents.harmony = 100;
        run.triggeredEvents = Array.from(new Set([...(run.triggeredEvents || []), 'grp_parents_reconciled_feast', 'grp_trajectories_court_sunset']));
        run.npcState = run.npcState || {};
        const ensureMet = (ids, aff = 45) => {
          for (const id of ids) {
            run.npcState[id] = {
              ...(run.npcState[id] || {}),
              met: true,
              affection: aff,
              companionCount: 2,
              relationship: 'friend',
              unlockedStages: [],
            };
          }
        };
        ensureMet(['orig_tang_zihao', 'orig_lin_yuchen', 'orig_zhou_bocheng', 'orig_xu_nianqi'], 50);
        ensureMet(['golden_npc_vienna', 'golden_npc_j', 'golden_npc_joyce', 'golden_npc_klay'], 65);
        ensureMet(['orig_yan_wuyan', 'orig_guan_shugen', 'orig_ma_meifeng'], 55);
        ensureMet(['npc_suqing', 'orig_han_jinyan', 'orig_song_jiahao', 'orig_jiang_jingtong'], 40);
        ensureMet(['orig_cheng_haoxuan', 'orig_bai_yunshu', 'orig_huo_junting', 'orig_fu_peishan', 'orig_wen_zhaoming'], 45);
        localStorage.setItem('rebirth_run_v1', JSON.stringify(run));
      `);
      await cdp.navigate(`${srv.baseUrl}/index.html`);

      // 8b. 開啟電話簿／人脈聯絡簿，驗證 11 個分頁鈕（已相識 + 全角色 + 9 大生活圈）
      await cdp.click('[data-object="phone"]');
      await sleep(220);
      const phoneTabs = await cdp.eval(`
        const tabs = Array.from(document.querySelectorAll('#phone-content [data-phone-cohort]')).map((b) => ({
          id: b.dataset.phoneCohort,
          text: b.textContent.trim(),
          locked: b.classList.contains('is-locked'),
        }));
        const relChipsCount = document.querySelectorAll('#phone-content .npc-rel-chip').length;
        return { tabs, relChipsCount };
      `);
      assert.equal(phoneTabs.tabs.length, 12, `應顯示 12 個生活圈分頁（已相識 + 全角色 + 10 圈），實際 ${phoneTabs.tabs.length}`);
      assert.ok(phoneTabs.relChipsCount > 10, `NPC 卡片上應呈現角色彼此的人際關係標籤，實際 ${phoneTabs.relChipsCount}`);

      // 8c. 切換至特殊奇遇圈「老街親鄰圈（修復父母關係後）」驗證橫幅、關係圖譜與已體驗群體劇情
      await cdp.click('#phone-content [data-phone-cohort="cohort_parents_reconciled"]');
      await sleep(200);
      const parCohort = await cdp.eval(`
        const banner = document.querySelector('#phone-content .cohort-banner')?.textContent || '';
        const relRows = document.querySelectorAll('#phone-content .cohort-rel-row').length;
        const doneGrp = document.querySelectorAll('#phone-content .cohort-grp-item.is-done').length;
        const cards = document.querySelectorAll('#phone-content .npc-card').length;
        return { banner, relRows, doneGrp, cards };
      `);
      assert.ok(parCohort.banner.includes('萬家燈火 · 老街親鄰圈') && parCohort.banner.includes('生活圈已解鎖'), '應顯示已解鎖的老街親鄰圈橫幅');
      assert.equal(parCohort.cards, 3, '老街親鄰圈應列出 3 位老街坊人物');
      assert.ok(parCohort.relRows >= 3, '老街親鄰圈應顯示彼此間的 3 條人際關係');
      assert.equal(parCohort.doneGrp, 1, '老街親鄰圈應顯示已體驗 1 場群體劇情');
      await cdp.screenshot('09_npc_cohorts_social_web.png');

      // 8d. 驗證未解鎖的「歲月知己圈（44 歲解鎖）」正確顯示鎖定條件提示
      await cdp.click('#phone-content [data-phone-cohort="cohort_late_mentors"]');
      await sleep(150);
      const lockedLate = await cdp.eval(`
        const txt = document.querySelector('#phone-content .cohort-banner')?.textContent || '';
        return { hasLocked: txt.includes('尚未解鎖'), hasHint: txt.includes('44 歲') };
      `);
      assert.equal(lockedLate.hasLocked, true, '30 歲時 44 歲雅集圈應顯示尚未解鎖');
      assert.equal(lockedLate.hasHint, true, '尚未解鎖的生活圈應明確提示解鎖條件');

      await cdp.click('[data-close="phone"]');
      cdp.assertZeroErrors('Suite 8');
    });

    /* -------------------------------------------------------------- */
    /* Suite 9：毛孩寵物系統（18歲解鎖、多隻貓狗領養、房間走動與點擊互動）*/
    /* -------------------------------------------------------------- */
    await runStep('9. 毛孩寵物系統：18 歲領養多隻貓狗、陪伴需求疊加、房間散步與點擊互動', async () => {
      await cdp.eval(`
        const run = JSON.parse(localStorage.getItem('rebirth_run_v1'));
        run.age = 16;
        run.stage = 'student';
        run.money = 100000;
        run.pets = { owned: [], nextSeq: 1, totalAdopted: 0, totalNaturalPassed: 0, totalNeglectDeaths: 0 };
        localStorage.setItem('rebirth_run_v1', JSON.stringify(run));
      `);
      await cdp.navigate(`${srv.baseUrl}/index.html`);
      await cdp.click('#btn-open-pets');
      await sleep(160);
      const lockedPet = await cdp.eval(`
        const hero = document.querySelector('#pets-modal-body .pets-hero')?.textContent || '';
        const disabledAdopt = document.querySelectorAll('#pets-modal-body [data-adopt-breed]:disabled').length;
        return { hero, disabledAdopt };
      `);
      assert.ok(lockedPet.hero.includes('18 歲'), '18 歲前應提示需滿 18 歲解鎖');
      assert.equal(lockedPet.disabledAdopt, 8, '18 歲前 8 種貓狗領養按鈕應全數鎖定');
      await cdp.click('[data-close="pets"]');

      await cdp.eval(`
        const run = JSON.parse(localStorage.getItem('rebirth_run_v1'));
        run.age = 20;
        run.stage = 'student';
        run.money = 200000;
        run.mood = 75;
        localStorage.setItem('rebirth_run_v1', JSON.stringify(run));
      `);
      await cdp.navigate(`${srv.baseUrl}/index.html`);
      await cdp.click('#btn-open-pets');
      await sleep(180);
      await cdp.click('[data-adopt-breed="cat_orange"]');
      await sleep(140);
      await cdp.click('[data-adopt-breed="dog_shiba"]');
      await sleep(140);
      await cdp.click('[data-adopt-breed="dog_corgi"]');
      await sleep(220);

      const petModalState = await cdp.eval(`
        const ownedCards = document.querySelectorAll('#pets-modal-body .pet-owned-card').length;
        const careText = document.querySelector('#pets-modal-body .pets-care-badge')?.textContent || '';
        return { ownedCards, careText };
      `);
      assert.equal(petModalState.ownedCards, 3, '應成功領養 3 隻毛孩');
      assert.ok(petModalState.careText.includes('0 / 5'), `1 貓(1點) + 2 狗(各2點) 應合計 5 點陪伴需求，實際：${petModalState.careText}`);
      await cdp.screenshot('10_pets_home_modal.png');

      await cdp.click('[data-close="pets"]');
      await sleep(500);
      const posBefore = await cdp.eval(`
        const nodes = Array.from(document.querySelectorAll('#room-pet-layer .room-pet'));
        return nodes.map((n) => ({
          uid: n.dataset.petUid,
          left: n.style.left,
          imgComplete: Boolean(n.querySelector('img')?.complete && n.querySelector('img')?.naturalWidth > 0),
        }));
      `);
      assert.equal(posBefore.length, 3, '房間地板應出現 3 隻走動中的毛孩精靈');
      assert.ok(posBefore.every((p) => p.imgComplete), '所有房間貓狗精靈 PNG 必須完全載入');
      await sleep(750);
      const posAfter = await cdp.eval(`
        return Array.from(document.querySelectorAll('#room-pet-layer .room-pet')).map((n) => n.style.left);
      `);
      const movedAny = posAfter.some((val, i) => val !== posBefore[i].left);
      assert.equal(movedAny, true, '毛孩精靈應會在房間地板自主走動');

      await cdp.click('#room-pet-layer .room-pet');
      await sleep(260);
      const interactRes = await cdp.eval(`
        const bubble = document.querySelector('#room-pet-layer .room-pet__bubble.is-visible')?.textContent || '';
        return { bubble };
      `);
      assert.ok(interactRes.bubble.length > 2, '點擊房間內的毛孩應顯示可愛互動氣泡');
      await cdp.screenshot('11_room_roaming_pets.png');
      cdp.assertZeroErrors('Suite 9');
    });

    /* -------------------------------------------------------------- */
    /* Suite 10：選項 A（移除性格光譜）+ 技能宗師 0-100 與專家私教／NPC 師承 */
    /* -------------------------------------------------------------- */
    await runStep('10. 選項 A 與技能宗師：鏡子移除性格光譜、0-100 進度、聘請專家私教與 NPC 師承面板', async () => {
      await cdp.eval(`
        const run = JSON.parse(localStorage.getItem('rebirth_run_v1'));
        run.age = 30;
        run.stage = 'prime';
        run.money = 120000000;
        run.skills = { study: 62, work: 35, invest: 28, social: 42, art: 18 };
        run.skillProgress = { study: 0.45, work: 0.2, invest: 0.1, social: 0.5, art: 0.0 };
        run.skillTutors = {};
        run.personality = { caution: 80, selfish: 20, introvert: 60, material: 90 }; // 測試舊存檔相容遷移
        if (!run.npcState) run.npcState = {};
        run.npcState.golden_npc_ethan = { ...(run.npcState.golden_npc_ethan || {}), met: true, affection: 78, companionCount: 4 };
        run.npcState.orig_lin_yuchen = { ...(run.npcState.orig_lin_yuchen || {}), met: true, affection: 62, companionCount: 3 };
        localStorage.setItem('rebirth_run_v1', JSON.stringify(run));
      `);
      await cdp.navigate(`${srv.baseUrl}/index.html`);

      // 10a. 驗證舊存檔載入後已清除廢棄 personality，且鏡子不再有性格光譜
      await cdp.click('[data-object="mirror"]');
      await sleep(180);
      const mirrorCheck = await cdp.eval(`
        const run = JSON.parse(localStorage.getItem('rebirth_run_v1'));
        const title = document.getElementById('modal-mirror-title')?.textContent || '';
        const bodyText = document.getElementById('mirror-content')?.textContent || '';
        const spectrumRows = document.querySelectorAll('#mirror-content .spectrum-row').length;
        const hasJumpBtn = Boolean(document.getElementById('btn-mirror-open-mastery'));
        return {
          hasPersonalityKey: 'personality' in run,
          title,
          hasOldSpectrumWord: bodyText.includes('性格光譜'),
          hasSkillMasteryHeading: bodyText.includes('五大技能宗師'),
          spectrumRows,
          hasJumpBtn,
        };
      `);
      assert.equal(mirrorCheck.hasPersonalityKey, false, '舊存檔載入後不應保留廢棄的 personality 屬性');
      assert.equal(mirrorCheck.spectrumRows, 0, '鏡子介面不得再出現性格光譜條');
      assert.equal(mirrorCheck.hasOldSpectrumWord, false, '鏡子介面不得再出現「性格光譜」文字');
      assert.equal(mirrorCheck.hasSkillMasteryHeading, true, '鏡子介面應顯示「五大技能宗師（0–100）」區塊');
      assert.equal(mirrorCheck.hasJumpBtn, true, '鏡子介面應提供前往私教與師承的快捷按鈕');
      await cdp.screenshot('12_mirror_skill_mastery.png');

      // 10b. 點擊快捷按鈕直達書架「🎓 私教與師承」分頁，驗證曲線、NPC 師承與聘請專家私教
      await cdp.click('#btn-mirror-open-mastery');
      await sleep(220);
      const beforeHire = await cdp.eval(`
        const modalOpen = Boolean(document.getElementById('modal-bookshelf') && !document.getElementById('modal-bookshelf').hidden);
        const txt = document.getElementById('bookshelf-content')?.textContent || '';
        const cards = document.querySelectorAll('#bookshelf-content .mastery-card').length;
        const mentorChips = document.querySelectorAll('#bookshelf-content .mastery-mentor-chip').length;
        const moneyBefore = JSON.parse(localStorage.getItem('rebirth_run_v1')).money;
        return { modalOpen, txt, cards, mentorChips, moneyBefore };
      `);
      assert.equal(beforeHire.modalOpen, true, '點擊鏡子按鈕應開啟書架彈窗');
      assert.equal(beforeHire.cards, 5, '私教與師承分頁應完整渲染 5 大技能宗師卡片');
      assert.ok(beforeHire.mentorChips >= 2, `應列出已結識的領域 NPC 師承（實際 ${beforeHire.mentorChips} 位）`);
      assert.ok(beforeHire.txt.includes('分段邊際遞減曲線'), '應顯示分段邊際遞減曲線說明');

      // 聘請 Tier 3 諾貝爾級私人智庫首席（$8,500萬，+105%）
      await cdp.click('[data-hire-tutor="exp_study_3"]');
      await sleep(220);
      const afterHire = await cdp.eval(`
        const run = JSON.parse(localStorage.getItem('rebirth_run_v1'));
        const hiredRows = document.querySelectorAll('#bookshelf-content .mastery-expert-row.is-hired').length;
        const hasDismiss = Boolean(document.querySelector('#bookshelf-content [data-dismiss-tutor="study"]'));
        return {
          tutorId: run.skillTutors?.study,
          moneyAfter: run.money,
          hiredRows,
          hasDismiss,
        };
      `);
      assert.equal(afterHire.tutorId, 'exp_study_3', '聘請後應於 run.skillTutors 寫入 exp_study_3');
      // invest=28 (-5%) + social=42 (-8%) = 13% 議價折扣 => $85,000,000 * 0.87 = $73,950,000
      assert.equal(afterHire.moneyAfter, beforeHire.moneyBefore - Math.round(85000000 * 0.87), '聘請 Tier 3 專家應準確套用 13% 議價折扣扣除 $73,950,000 聘金');
      assert.equal(afterHire.hiredRows, 1, '聘請後該專家列應標記為指導中（is-hired）');
      assert.equal(afterHire.hasDismiss, true, '聘請後應提供解約按鈕');
      await cdp.screenshot('13_bookshelf_skill_mastery_tutors.png');

      await cdp.click('[data-close="bookshelf"]');
      cdp.assertZeroErrors('Suite 10');
    });

    /* -------------------------------------------------------------- */
    /* Suite 11：Batch 0 多槽位 Save / Load ＋ Meta 分離 ＋ JSON 備份   */
    /* -------------------------------------------------------------- */
    await runStep('11. Batch 0 Save / Load 系統：多槽位存讀檔、改備註、Meta 分離與 JSON 匯出匯入', async () => {
      await cdp.eval(`
        localStorage.removeItem('rebirth_slots_v1');
        const run = JSON.parse(localStorage.getItem('rebirth_run_v1'));
        run.age = 28;
        run.turn = 45;
        run.stage = 'prime';
        run.money = 18500000;
        run.skills = { study: 66, work: 32, invest: 24, social: 40, art: 15 };
        localStorage.setItem('rebirth_run_v1', JSON.stringify(run));
      `);
      await cdp.navigate(`${srv.baseUrl}/index.html`);

      // 11a. 開啟頂欄「💾 存／讀檔」彈窗並填入備註儲存至槽位 #1
      await cdp.click('#btn-open-saveload');
      await sleep(180);
      await cdp.eval(`
        const inp = document.querySelector('[data-slot-note-input="1"]');
        if (inp) inp.value = '28歲衝刺前備份';
      `);
      await cdp.click('[data-slot-action="save"][data-slot-id="1"]');
      await sleep(180);

      // 11b. 驗證槽位 #1 已保存且顯示摘要與備註，再存槽位 #2 後截圖檢視
      const slot1Saved = await cdp.eval(`
        const card = document.querySelector('[data-slot-card="1"]');
        const txt = card?.textContent || '';
        return {
          hasNote: txt.includes('28歲衝刺前備份'),
          hasAge: txt.includes('28 歲'),
          hasLoadBtn: Boolean(card?.querySelector('[data-slot-action="load"]')),
        };
      `);
      assert.equal(slot1Saved.hasNote, true, '槽位 #1 應顯示自訂備註「28歲衝刺前備份」');
      assert.equal(slot1Saved.hasAge, true, '槽位 #1 應顯示 28 歲摘要');
      assert.equal(slot1Saved.hasLoadBtn, true, '槽位 #1 應顯示讀取按鈕');
      await cdp.screenshot('14_saveload_center.png');

      // 11c. 變更單局進度至 45 歲、同時解鎖一項跨周目 Meta 成就，再透過 UI 兩段式確認讀回槽位 #1
      await cdp.eval(`
        const run = JSON.parse(localStorage.getItem('rebirth_run_v1'));
        run.age = 45;
        run.money = 999000000;
        localStorage.setItem('rebirth_run_v1', JSON.stringify(run));
        const meta = JSON.parse(localStorage.getItem('rebirth_meta_v1') || '{}');
        meta.achievements = Array.from(new Set([...(meta.achievements || []), 'ach_saveload_meta_guard']));
        localStorage.setItem('rebirth_meta_v1', JSON.stringify(meta));
      `);
      await cdp.navigate(`${srv.baseUrl}/index.html`);
      await cdp.click('#btn-open-saveload');
      await sleep(160);

      // 第一次點擊讀取 → 進入二次確認狀態
      await cdp.click('[data-slot-action="load"][data-slot-id="1"]');
      await sleep(120);
      const confirmText = await cdp.eval(`
        return document.querySelector('[data-slot-action="load"][data-slot-id="1"]')?.textContent?.trim() || '';
      `);
      assert.ok(confirmText.includes('確認讀取'), `首次點擊讀取應顯示二次確認文字，實際：${confirmText}`);

      // 第二次點擊讀取 → 真正還原單局進度，同時保留跨周目 Meta
      await cdp.click('[data-slot-action="load"][data-slot-id="1"]');
      await sleep(200);
      const afterLoad = await cdp.eval(`
        const run = JSON.parse(localStorage.getItem('rebirth_run_v1'));
        const meta = JSON.parse(localStorage.getItem('rebirth_meta_v1'));
        const modalHidden = Boolean(document.getElementById('modal-saveload')?.hidden);
        const topAge = document.getElementById('tb-age')?.textContent?.trim() || '';
        return {
          age: run.age,
          money: run.money,
          metaPreserved: Array.isArray(meta.achievements) && meta.achievements.includes('ach_saveload_meta_guard'),
          modalHidden,
          topAge,
        };
      `);
      assert.equal(afterLoad.age, 28, '讀檔後單局年齡應還原為 28 歲');
      assert.equal(afterLoad.money, 18500000, '讀檔後單局資產應還原為 $18,500,000');
      assert.equal(afterLoad.metaPreserved, true, '讀檔絕不可洗掉跨周目 Meta 成就');
      assert.equal(afterLoad.modalHidden, true, '讀檔完成後應自動關閉存讀檔彈窗');
      assert.ok(afterLoad.topAge.includes('28'), `頂欄年齡應同步刷新為 28 歲，實際：${afterLoad.topAge}`);

      // 11d. 測試整機 JSON 匯出 → 清空槽位 → 匯入還原
      const roundTrip = await cdp.eval(`
        const exp = window.RebirthLife?.actions?.exportBackupJson?.();
        if (!exp || !exp.ok) return { ok: false, step: 'export' };
        localStorage.removeItem('rebirth_slots_v1');
        const imp = window.RebirthLife?.actions?.importBackupJson?.(exp.jsonText);
        const ov = window.RebirthLife?.actions?.getSaveSlotsOverview?.();
        return {
          ok: Boolean(imp?.ok),
          importedSlotsCount: imp?.importedSlotsCount,
          restoredNote: ov?.slots?.[0]?.note || '',
        };
      `);
      assert.equal(roundTrip.ok, true, 'JSON 整機備份匯出與匯入應成功');
      assert.equal(roundTrip.importedSlotsCount, 1, '應還原 1 個手動存檔槽');
      assert.equal(roundTrip.restoredNote, '28歲衝刺前備份', '匯入後應完整還原槽位 #1 備註');
      cdp.assertZeroErrors('Suite 11');
    });

    /* -------------------------------------------------------------- */
    /* Suite 12：Batch A（五大技能 6 階質變、房間發光主動技與宗師印記）   */
    /* -------------------------------------------------------------- */
    await runStep('12. Batch A：房間發光主動技快捷鈕、快速施放、六階質變階梯與前世宗師印記', async () => {
      // 12a. 注入高階技能存檔（art=90, study=60, work=60, invest=75, social=75），重載房間檢查發光快捷鈕
      await cdp.eval(`
        const run = JSON.parse(localStorage.getItem('rebirth_run_v1'));
        const meta = JSON.parse(localStorage.getItem('rebirth_meta_v1'));
        run.age = 42;
        run.turn = 70;
        run.stage = 'prime';
        run.energy = 100;
        run.mood = 65;
        run.money = 50000000;
        run.skills = { study: 60, work: 60, invest: 75, social: 75, art: 90 };
        run.skillMasteryRuntime = {
          cooldowns: {},
          activeBuffs: {
            studyInsightTurns: 0,
            investShieldTurns: 0,
            socialPatronTurns: 0,
            socialShieldCharges: 0,
            artInspirationCharges: 0,
          },
          patents: 0,
          acquisitions: 0,
          macroStrikes: 0,
          summitsHosted: 0,
          masterpieces: 0,
          patentPassiveTotal: 0,
          workPassiveTotal: 0,
          artPassiveTotal: 0,
        };
        meta.grandmasterSeals = ['study'];
        localStorage.setItem('rebirth_run_v1', JSON.stringify(run));
        localStorage.setItem('rebirth_meta_v1', JSON.stringify(meta));
      `);
      await cdp.navigate(`${srv.baseUrl}/index.html`);
      await sleep(250);

      const roomShortcut = await cdp.eval(`
        const btn = document.getElementById('btn-room-activeskill');
        return {
          exists: Boolean(btn),
          text: btn?.textContent?.trim() || '',
          isReady: Boolean(btn?.classList.contains('is-ready')),
        };
      `);
      assert.equal(roomShortcut.exists, true, '房間主畫面應存在主動技快捷鈕 #btn-room-activeskill');
      assert.equal(roomShortcut.isReady, true, '有就緒主動技時快捷鈕應亮起金色脈動樣式 .is-ready');
      assert.ok(roomShortcut.text.includes('5 招就緒'), `快捷鈕應顯示 5 招就緒，實際：${roomShortcut.text}`);
      await cdp.screenshot('15a_room_activeskill_glow.png');

      // 12b. 點擊房間快捷鈕開啟主動技中心 → 施放藝術 Lv.90 主動技「傳世傑作 · 國際拍賣」
      await cdp.click('#btn-room-activeskill');
      await sleep(220);
      await cdp.click('[data-cast-ultimate="art"]');
      await sleep(220);
      await cdp.eval(`const b = document.getElementById('activeskills-modal-body'); if (b) b.scrollTop = 0;`);
      await sleep(100);
      await cdp.screenshot('15_batch_a_active_skills.png');

      const afterArtCast = await cdp.eval(`
        const run = JSON.parse(localStorage.getItem('rebirth_run_v1'));
        const modalText = document.getElementById('activeskills-modal-body')?.textContent || '';
        const artBtnDisabled = Boolean(document.querySelector('[data-cast-ultimate="art"]')?.disabled);
        return {
          money: run.money,
          mood: run.mood,
          masterpieces: run.skillMasteryRuntime?.masterpieces || 0,
          artInsp: run.skillMasteryRuntime?.activeBuffs?.artInspirationCharges || 0,
          artBtnDisabled,
          hasBuffPill: modalText.includes('靈感直覺'),
        };
      `);
      assert.ok(afterArtCast.money > 2e9, `藝術 Lv.90 夜拍應入帳 22 億以上，實際：${afterArtCast.money}`);
      assert.ok(afterArtCast.mood >= 100, `藝術主動技應令心態瞬間回滿至動態上限 (>=100)，實際：${afterArtCast.mood}`);
      assert.equal(afterArtCast.masterpieces, 1, '館藏代表作計數應為 1');
      assert.equal(afterArtCast.artInsp, 1, 'Lv.90 藝術主動技應賦予 1 次靈感直覺');
      assert.equal(afterArtCast.artBtnDisabled, true, '施放後應進入 4 回合冷卻並停用按鈕');
      assert.equal(afterArtCast.hasBuffPill, true, '彈窗應顯示「靈感直覺」生效狀態條');

      // 12c. 透過彈窗底欄按鈕跳轉書架「六階質變與私教」分頁並檢核 30 項質變與前世宗師印記橫幅
      await cdp.click('#btn-activeskills-open-mastery');
      await sleep(250);
      await cdp.screenshot('16_batch_a_mastery_perks.png');

      const masteryUi = await cdp.eval(`
        const body = document.getElementById('bookshelf-content');
        const txt = body?.textContent || '';
        return {
          perkItems: body?.querySelectorAll('.mastery-perk-item').length || 0,
          unlockedPerks: body?.querySelectorAll('.mastery-perk-item.is-unlocked').length || 0,
          hasSealBanner: Boolean(body?.querySelector('.mastery-seal-banner.has-seals')),
          hasStudySeal: txt.includes('學習研究宗師'),
        };
      `);
      assert.equal(masteryUi.perkItems, 30, '書架應完整渲染五大技能 × 六階共 30 項質變');
      assert.ok(masteryUi.unlockedPerks >= 18, `目前技能等級應已解鎖至少 18 項質變，實際：${masteryUi.unlockedPerks}`);
      assert.equal(masteryUi.hasSealBanner, true, '應顯示已銘刻的前世宗師印記橫幅');
      assert.equal(masteryUi.hasStudySeal, true, '橫幅應列出已銘刻的「學習研究宗師」印記');
      await cdp.click('[data-close="bookshelf"]');

      // 12d. 驗證 Lv.100 藝術宗師結局優先觸發與下周目「前世宗師印記」Lv.5 傳承
      const gmFlow = await cdp.eval(`
        const st = window.RebirthLife.getState();
        st.run.age = 79.5;
        st.run.stage = 'late';
        st.run.alive = true;
        st.run.skills.art = 100;
        st.run.worldlyScore = 60000;
        const fin = window.RebirthLife.actions.finishTurn();
        const metaAfter = window.RebirthLife.getState().meta;
        const nextSt = window.RebirthLife.actions.startNextRun(fin?.ending);
        return {
          ended: Boolean(fin?.ended),
          endingId: fin?.ending?.endingId || '',
          cgFile: fin?.ending?.cgFile || '',
          hasArtSeal: Array.isArray(metaAfter?.grandmasterSeals) && metaAfter.grandmasterSeals.includes('art'),
          nextArtLv: nextSt?.run?.skills?.art || 0,
        };
      `);
      assert.equal(gmFlow.ended, true, '80 歲應正常結算結局');
      assert.equal(gmFlow.endingId, 'ending_gm_art', `Lv.100 藝術應優先觸發 ending_gm_art，實際：${gmFlow.endingId}`);
      assert.equal(gmFlow.cgFile, 'cg_end_world_artist.png', '宗師結局應配置專屬宗師 CG');
      assert.equal(gmFlow.hasArtSeal, true, '結算後 Meta 應永久銘刻 art 前世宗師印記');
      assert.equal(gmFlow.nextArtLv, 5, '下周目開局藝術技能應自帶 Lv.5');
      cdp.assertZeroErrors('Suite 12');
    });

    /* -------------------------------------------------------------- */
    /* Suite 13：Batch B（7×7=49 格 + 解法 A 四色可旋轉插頭 + 光橋滿員）*/
    /* -------------------------------------------------------------- */
    await runStep('13. Batch B 時間背包重做：7×7=49 格、旋轉插頭同步、多邊共鳴光橋與先放先得滿員灰鎖', async () => {
      await cdp.eval(`
        const run = JSON.parse(localStorage.getItem('rebirth_run_v1'));
        run.age = 26;
        run.stage = 'prime';
        run.turn = 30;
        run.alive = true;
        run.money = 500000;
        run.energy = 100;
        run.mood = 85;
        run.wealth = { ...(run.wealth || {}), staffIds: [] };
        run.backpack = {
          cols: 7,
          rows: 7,
          gridSize: '7x7',
          lockedCells: [],
          pendingPenaltyLocks: 0,
          outsourcedMandatoryIds: ['mandatory_work_shift', 'mandatory_chores', 'mandatory_health_care'],
          placedBlocks: [],
          nextPlacedOrder: 1,
          lastTurnLayout: [],
        };
        run.unlockedActivities = Array.from(new Set([
          ...(run.unlockedActivities || []),
          'act_music_piano',
          'vanilla_act_self_study',
          'act_ent_chess',
          'act_ent_boardgame',
          'vanilla_act_cafe',
        ]));
        if (!run.npcState) run.npcState = {};
        for (const id of ['golden_npc_vienna', 'golden_npc_klay', 'golden_npc_joyce']) {
          run.npcState[id] = { ...(run.npcState[id] || {}), met: true, affection: 55 };
        }
        localStorage.setItem('rebirth_run_v1', JSON.stringify(run));
      `);
      await cdp.navigate(`${srv.baseUrl}/index.html`);
      await sleep(220);

      // 13a. 開啟時間背包，驗證 7×7 = 49 格與插頭圖例
      await cdp.click('[data-object="desk"]');
      await sleep(220);
      const gridInfo = await cdp.eval(`
        const cells = document.querySelectorAll('#backpack-grid .backpack-cell').length;
        const headMeta = document.getElementById('backpack-head-meta')?.textContent || '';
        const legendCount = document.querySelectorAll('#port-legend-bar .port-legend-item').length;
        return { cells, headMeta, legendCount };
      `);
      assert.equal(gridInfo.cells, 49, `成年時間背包應為 7×7 = 49 格，實際 ${gridInfo.cells}`);
      assert.ok(gridInfo.headMeta.includes('7 × 7 = 49 格'), `頂部標記應顯示 7 × 7 = 49 格，實際：${gridInfo.headMeta}`);
      assert.equal(gridInfo.legendCount, 5, '插頭圖例列應呈現 5 種插頭說明（四色 + 休閒萬用）');

      // 13b. 點選金色 NPC Vienna 並點擊旋轉鈕，驗證金色 NPC 可旋轉且顯示無方向性偏好色系標籤
      await cdp.click('#backpack-npc-list .palette-item[data-kind="npc"][data-id="golden_npc_vienna"]');
      await sleep(140);
      const brushRot0 = await cdp.eval(`
        const txt = document.getElementById('brush-info')?.textContent || '';
        const rotDisabled = Boolean(document.getElementById('btn-rotate')?.disabled);
        return { txt, rotDisabled };
      `);
      assert.equal(brushRot0.rotDisabled, false, '解法 A 下金色 NPC 應可自由旋轉');
      assert.ok(brushRot0.txt.includes('喜歡🟣藝') && brushRot0.txt.includes('喜歡🔵學/工'), `Vienna 應顯示偏好藝與學/工標籤，實際：${brushRot0.txt}`);

      await cdp.click('#btn-rotate');
      await sleep(120);
      const brushRot1 = await cdp.eval(`
        return {
          txt: document.getElementById('brush-info')?.textContent || '',
          rotDisabled: Boolean(document.getElementById('btn-rotate')?.disabled),
        };
      `);
      assert.equal(brushRot1.rotDisabled, false, '旋轉後應仍保持可旋轉');
      assert.ok(brushRot1.txt.includes('喜歡🟣藝') && brushRot1.txt.includes('喜歡🔵學/工'), `旋轉 90° 後應保留偏好色系標籤，實際：${brushRot1.txt}`);

      // 13c. 在 7×7 棋盤上擺出：
      //   (1) Vienna (E:art, S:study_work) 同時對接 鋼琴(W:art) + 挑燈自習(N:study_work) → 多邊雙重共鳴
      //   (2) 下棋(四邊 omni, maxCompanions=1) 同時相鄰先放的 Joyce(#2) 與後放的 Klay(#3) → 1 條發光光橋 + 1 個 🔒滿員 灰鎖
      const layoutRes = await cdp.eval(`
        const act = window.RebirthLife.actions;
        act.clearNonMandatory();
        // 動態查詢真實形狀避免越界重疊
        const r1 = act.placeBlock({ npcId: 'golden_npc_vienna', isNpcBlock: true, r: 0, c: 0, rotation: 0 });
        const r2 = act.placeBlock({ activityId: 'act_music_piano', isNpcBlock: false, r: 0, c: 2, rotation: 0 });
        const r3 = act.placeBlock({ activityId: 'vanilla_act_self_study', isNpcBlock: false, r: 3, c: 1, rotation: 0 });
        // 下棋放於 (3, 4..6)：先放 Joyce 於 (0, 5, rotation: 0)（僅相鄰下棋、不貼鋼琴），再放 Klay 於 (4, 4)（與下棋相鄰 → 滿員灰鎖）
        const r4 = act.placeBlock({ activityId: 'act_ent_chess', isNpcBlock: false, r: 3, c: 4, rotation: 0 });
        const r5 = act.placeBlock({ npcId: 'golden_npc_joyce', isNpcBlock: true, r: 0, c: 5, rotation: 0 });
        const r6 = act.placeBlock({ npcId: 'golden_npc_klay', isNpcBlock: true, r: 4, c: 4, rotation: 0 });
        return { r1, r2, r3, r4, r5, r6 };
      `);
      // 重新開啟背包彈窗觸發完整 UI 重繪
      await cdp.click('[data-close="backpack"]');
      await sleep(120);
      await cdp.click('[data-object="desk"]');
      await sleep(260);

      const visualCheck = await cdp.eval(`
        const ev = window.RebirthLife.actions.evaluateBackpack();
        const activeBridges = document.querySelectorAll('#link-layer .port-bridge.is-active').length;
        const overflowBridges = document.querySelectorAll('#link-layer .port-bridge.is-overflow').length;
        const summaryText = document.getElementById('backpack-summary')?.textContent || '';
        return {
          placedCount: window.RebirthLife.getState().run.backpack.placedBlocks.length,
          activeLinks: ev.activeLinks.length,
          overflowLinks: ev.overflowLinks.length,
          activeBridges,
          overflowBridges,
          hasMultiPortSynergy: summaryText.includes('多邊神級共鳴'),
          hasOverflowText: summaryText.includes('滿員未生效'),
        };
      `);
      assert.ok(layoutRes.r1.ok && layoutRes.r2.ok && layoutRes.r3.ok && layoutRes.r4.ok && layoutRes.r5.ok && layoutRes.r6.ok,
        `6 個示範方塊應全部合法放置：${JSON.stringify(layoutRes)}`);
      assert.equal(visualCheck.activeLinks, 3, `應形成 3 條有效接通（Vienna×鋼琴、Vienna×自習、Joyce×下棋），實際 ${visualCheck.activeLinks}`);
      assert.equal(visualCheck.overflowLinks, 1, `下棋限 1 人，後放的 Klay 應為 1 條滿員溢出，實際 ${visualCheck.overflowLinks}`);
      assert.equal(visualCheck.activeBridges, 3, '棋盤光橋層應繪製 3 條發光光橋');
      assert.equal(visualCheck.overflowBridges, 1, '棋盤光橋層應繪製 1 個 🔒滿員 灰鎖');
      assert.equal(visualCheck.hasMultiPortSynergy, true, '右側結算應顯示多邊神級共鳴（Vienna 雙接通）');
      assert.equal(visualCheck.hasOverflowText, true, '右側結算應顯示滿員未生效提示');

      await cdp.screenshot('17_batch_b_backpack_ports.png');
      await cdp.click('[data-close="backpack"]');
      cdp.assertZeroErrors('Suite 13');
    });

    /* -------------------------------------------------------------- */
    /* Suite 14：Batch C（戀愛婚禮四檔折扣、攤牌之夜、H型凹槽與子女養成）*/
    /* -------------------------------------------------------------- */
    await runStep('14. Batch C 戀愛深化、結婚與子女養成：四檔婚禮折扣、攤牌之夜、高佔有慾 H 型凹槽連攜、紅顏私邸與親子保姆縮格', async () => {
      await cdp.eval(`
        const run = JSON.parse(localStorage.getItem('rebirth_run_v1'));
        run.age = 28;
        run.stage = 'prime';
        run.turn = 34;
        run.alive = true;
        run.money = 1500000000;
        run.energy = 100;
        run.mood = 85;
        run.skills = { ...(run.skills || {}), art: 72, social: 60 };
        run.wealth = {
          ...(run.wealth || {}),
          staffIds: ['staff_pr'],
          luxuryIds: ['lux_chateau', 'lux_private_island'],
        };
        run.parents = {
          ...(run.parents || {}),
          reconciled: true,
          fatherAlive: true,
          motherAlive: true,
          harmony: 100,
        };
        run.marriage = {
          stage: 'dating',
          spouseId: null,
          weddingTier: null,
          marriedAtAge: null,
          anniversaryYears: 0,
          divorceCount: 0,
          parentsBlessed: false,
          jealousyResolved: false,
          secretPartners: [],
        };
        run.children = [];
        run.backpack = {
          cols: 7,
          rows: 7,
          gridSize: '7x7',
          lockedCells: [],
          pendingPenaltyLocks: 0,
          outsourcedMandatoryIds: ['mandatory_work_shift', 'mandatory_chores', 'mandatory_health_care'],
          placedBlocks: [],
          nextPlacedOrder: 1,
          lastTurnLayout: [],
        };
        run.unlockedActivities = Array.from(new Set([...(run.unlockedActivities || []), 'act_music_piano', 'vanilla_act_cafe']));
        run.npcState = run.npcState || {};
        run.npcState['golden_npc_vienna'] = { ...(run.npcState['golden_npc_vienna'] || {}), met: true, affection: 95, relationship: 'lover' };
        run.npcState['golden_npc_joyce'] = { ...(run.npcState['golden_npc_joyce'] || {}), met: true, affection: 85, relationship: 'lover' };
        run.npcState['golden_npc_karen'] = { ...(run.npcState['golden_npc_karen'] || {}), met: true, affection: 86, relationship: 'friend' };
        localStorage.setItem('rebirth_run_v1', JSON.stringify(run));
      `);
      await cdp.navigate(`${srv.baseUrl}/index.html`);
      await sleep(240);

      // 14a. 開啟電話簿驗證依戀標籤與籌辦婚禮按鈕
      await cdp.click('[data-object="phone"]');
      await sleep(220);
      const phoneInfo = await cdp.eval(`
        const txt = document.getElementById('phone-content')?.textContent || '';
        const hasAtt = document.querySelectorAll('#phone-content .attachment-badge').length > 0;
        const hasWedBtn = Boolean(document.querySelector('[data-wedding-npc="golden_npc_vienna"]'));
        return { hasAtt, hasWedBtn, hasPossessive: txt.includes('高佔有慾') };
      `);
      assert.equal(phoneInfo.hasAtt, true, '聯絡簿應渲染角色依戀類型標籤');
      assert.equal(phoneInfo.hasPossessive, true, 'Vienna 應標示為高佔有慾依戀');
      assert.equal(phoneInfo.hasWedBtn, true, '年滿 22 歲且好感 ≥ 90% 的戀人應顯示「籌辦婚禮」鈕');

      // 14b. 開啟四檔婚禮彈窗：驗證《攤牌之夜》、豪宅 5 折／海島 4 折、雙親主婚祝福並截圖
      await cdp.click('[data-wedding-npc="golden_npc_vienna"]');
      await sleep(220);
      const wedModal = await cdp.eval(`
        const txt = document.getElementById('wedding-modal-body')?.textContent || '';
        const tiers = document.querySelectorAll('#wedding-modal-body .wedding-tier-card').length;
        const hasShowdown = Boolean(document.querySelector('#wedding-modal-body .showdown-banner'));
        return { txt, tiers, hasShowdown };
      `);
      assert.equal(wedModal.tiers, 4, '婚禮彈窗應呈現 4 檔婚禮卡片');
      assert.equal(wedModal.hasShowdown, true, '多戀人狀態下應先呈現《攤牌之夜》抉擇橫幅');
      assert.ok(wedModal.txt.includes('豪宅 5 折') && wedModal.txt.includes('私人海島 4 折'), '持有豪宅與海島時應顯示 5 折與 4 折折扣標籤');
      assert.ok(wedModal.txt.includes('父母將親臨主婚'), '已修復父母線應顯示雙親主婚紅包祝福');
      await cdp.screenshot('18_batch_c_wedding_modal.png');

      // 14c. 選擇真誠告別 → 舉辦私人海島世紀婚禮 → 驗證婚禮 CG 事件卡載入
      await cdp.click('[data-showdown-choice="honest"]');
      await sleep(180);
      await cdp.click('[data-confirm-wedding="private_island"]');
      await sleep(320);
      const wedEventCheck = await cdp.eval(`
        const modalOpen = Boolean(document.getElementById('modal-event') && !document.getElementById('modal-event').hidden);
        const img = document.querySelector('#event-visual .event-visual__cg');
        const imgOk = Boolean(img && img.complete && img.naturalWidth > 0);
        const title = document.getElementById('event-title')?.textContent || '';
        return { modalOpen, imgOk, src: img?.getAttribute('src') || '', title };
      `);
      assert.equal(wedEventCheck.modalOpen, true, '完婚後應彈出婚禮慶祝事件卡');
      assert.equal(wedEventCheck.imgOk, true, `婚禮 CG 圖片應完整載入（src=${wedEventCheck.src}）`);
      await cdp.eval(`document.querySelector('#event-choices [data-fam-choice="0"]')?.click();`);
      await sleep(140);
      await cdp.click('#btn-event-continue');
      await sleep(180);

      // 14d. 開啟家庭與子女中心：分配首富紅顏私邸減格、生育子女林星澄、驗證誕生 CG 與截圖
      await cdp.eval(`
        window.RebirthLife.actions.assignSecretPartner('golden_npc_karen');
        window.RebirthLife.actions.allocateEstateToPartner('golden_npc_karen', 'lux_chateau');
      `);
      await cdp.click('#btn-open-family');
      await sleep(220);
      const famMarriageCheck = await cdp.eval(`
        const txt = document.getElementById('family-modal-body')?.textContent || '';
        return {
          hasSpouse: txt.includes('Vienna'),
          hasBuff: txt.includes('枕邊人光環'),
          hasSecret: txt.includes('Karen') && txt.includes('私邸減格'),
          hasPr: txt.includes('危機公關團隊運作中'),
        };
      `);
      assert.equal(famMarriageCheck.hasSpouse && famMarriageCheck.hasBuff, true, '家庭中心應顯示現任配偶與枕邊人光環');
      assert.equal(famMarriageCheck.hasSecret && famMarriageCheck.hasPr, true, '首富紅顏區塊應顯示 Karen 私邸減格與危機公關狀態');

      // 切換子女分頁並迎接新生兒
      await cdp.click('[data-family-tab="children"]');
      await sleep(180);
      await cdp.eval(`
        const inp = document.getElementById('input-child-name');
        if (inp) inp.value = '林星澄';
      `);
      await cdp.click('#btn-plan-child');
      await sleep(320);
      const birthEv = await cdp.eval(`
        const img = document.querySelector('#event-visual .event-visual__cg');
        return {
          open: Boolean(document.getElementById('modal-event') && !document.getElementById('modal-event').hidden),
          imgOk: Boolean(img && img.complete && img.naturalWidth > 0),
        };
      `);
      assert.equal(birthEv.open && birthEv.imgOk, true, '新生兒誕生應彈出並載入誕生 CG 事件卡');
      await cdp.eval(`document.querySelector('#event-choices [data-fam-choice="0"]')?.click();`);
      await sleep(140);
      await cdp.click('#btn-event-continue');
      await sleep(180);
      await cdp.screenshot('20_batch_c_family_children.png');

      // 14e. 進入時間背包：擺放婚後高佔有慾 12 格 H 型配偶 + 嵌在凹槽中的活動 + 4 格親子方塊 → 驗證金色凹槽連攜與截圖
      await cdp.click('#btn-family-go-backpack');
      await sleep(220);
      const bpBatchC = await cdp.eval(`
        const act = window.RebirthLife.actions;
        act.clearNonMandatory();
        const childId = window.RebirthLife.getState().run.children[0].id;
        const pSpouse = act.placeBlock({ npcId: 'golden_npc_vienna', isNpcBlock: true, r: 0, c: 0, rotation: 0 });
        const pAct = act.placeBlock({ activityId: 'act_music_piano', isNpcBlock: false, r: 0, c: 1, rotation: 0 });
        const pChild = act.placeBlock({ childId, isChildBlock: true, isNpcBlock: true, r: 5, c: 0, rotation: 0 });
        const pCafe = act.placeBlock({ activityId: 'vanilla_act_cafe', isNpcBlock: false, r: 5, c: 2, rotation: 0 });
        return { pSpouse, pAct, pChild, pCafe };
      `);
      await cdp.click('[data-close="backpack"]');
      await sleep(100);
      await cdp.click('[data-object="desk"]');
      await sleep(260);

      const bpVisual = await cdp.eval(`
        const ev = window.RebirthLife.actions.evaluateBackpack();
        const embraceBridges = document.querySelectorAll('#link-layer .port-bridge.is-embrace').length;
        const childPalette = document.querySelectorAll('#backpack-npc-list .palette-item[data-kind="child"]').length;
        const summaryText = document.getElementById('backpack-summary')?.textContent || '';
        return {
          embraceBridges,
          childPalette,
          accompaniedChildren: (ev.accompaniedChildren || []).length,
          hasEmbraceText: summaryText.includes('凹槽環抱'),
        };
      `);
      assert.ok(bpBatchC.pSpouse.ok && bpBatchC.pAct.ok && bpBatchC.pChild.ok, `H 型配偶與親子方塊應全數合法擺放：${JSON.stringify(bpBatchC)}`);
      assert.equal(bpVisual.childPalette, 1, '背包調色盤應顯示 1 個 0–12 歲親子陪伴方塊');
      assert.ok(bpVisual.embraceBridges >= 1 && bpVisual.hasEmbraceText, 'H 型凹槽嵌套活動應亮起金色凹槽環抱連攜');
      assert.equal(bpVisual.accompaniedChildren, 1, '親子方塊應計入本回合陪伴子女名單');
      await cdp.screenshot('19_batch_c_possessive_backpack.png');
      await cdp.click('[data-close="backpack"]');

      // 14f. 驗證保姆縮格 4→2 與觀測者記憶室「家族圖鑑」分頁
      const nannyCheck = await cdp.eval(`
        const act = window.RebirthLife.actions;
        const cid = window.RebirthLife.getState().run.children[0].id;
        act.toggleChildNanny(cid);
        const defs = act.getChildCompanionBlockDefs();
        return defs[0].shape.flat().filter((v) => v === 1).length;
      `);
      assert.equal(nannyCheck, 2, '切換保姆外包後親子方塊應由 4 格縮至 2 格');

      await cdp.click('#btn-open-observer');
      await sleep(180);
      await cdp.click('[data-obs-tab="family"]');
      await sleep(180);
      const obsFam = await cdp.eval(`
        const txt = document.getElementById('observer-content')?.textContent || '';
        return { hasVienna: txt.includes('Vienna'), hasIsland: txt.includes('私人海島世紀婚禮') };
      `);
      assert.equal(obsFam.hasVienna && obsFam.hasIsland, true, '觀測者記憶室家族圖鑑應保存跨周目配偶與最高婚禮紀錄');
      await cdp.click('[data-close="observer"]');
      cdp.assertZeroErrors('Suite 14');
    });

    /* -------------------------------------------------------------- */
    /* Suite 15：Batch D — 時代金融市場、個人創業 IPO、34 張 CG 圖鑑與 NG+ */
    /* -------------------------------------------------------------- */
    await runStep('15. Batch D：時代市場交易、個人創業與背包方塊、34 張 CG 圖鑑燈箱與 NG+ 輪迴構築', async () => {
      await cdp.eval(`
        const meta = JSON.parse(localStorage.getItem('rebirth_meta_v1') || '{}');
        meta.runCount = Math.max(3, Number(meta.runCount) || 3);
        meta.karmaPoints = 650;
        meta.knownHistoryEvents = Array.from(new Set([...(meta.knownHistoryEvents || []), 'history_subprime', 'history_digital_art_renaissance']));
        meta.achievedEndings = Array.from(new Set([...(meta.achievedEndings || []), 'ending_worldly_emperor', 'ending_family_harmony', 'ending_true_ark_navigator']));
        meta.unlockedEndingCgs = Array.from(new Set([
          ...(meta.unlockedEndingCgs || []),
          'cg_end_worldly_emperor.png',
          'cg_end_family_hearth.png',
          'cg_end_true_ark_navigator.png',
          'cg_vienna_turning.png',
          'cg_vienna_ending.png',
          'cg_j_turning.png',
        ]));
        localStorage.setItem('rebirth_meta_v1', JSON.stringify(meta));

        const run = JSON.parse(localStorage.getItem('rebirth_run_v1') || '{}');
        run.age = 27;
        run.stage = 'prime';
        run.alive = true;
        run.money = 5000000;
        run.health = 95;
        run.energy = 95;
        run.mood = 88;
        run.skills = { ...(run.skills || {}), study: 50, work: 45, invest: 45, social: 40, art: 30 };
        run.company = null;
        run.npcState = run.npcState || {};
        run.npcState['golden_npc_klay'] = { ...(run.npcState['golden_npc_klay'] || {}), met: true, affection: 78 };
        run.backpack = {
          cols: 7,
          rows: 7,
          gridSize: '7x7',
          lockedCells: [],
          pendingPenaltyLocks: 0,
          outsourcedMandatoryIds: ['mandatory_work_shift', 'mandatory_chores', 'mandatory_health_care'],
          placedBlocks: [],
          nextPlacedOrder: 1,
          lastTurnLayout: [],
        };
        localStorage.setItem('rebirth_run_v1', JSON.stringify(run));
      `);
      await cdp.navigate(`${srv.baseUrl}/index.html`);
      await sleep(240);

      // 15a. 開啟市場與創業彈窗 → 驗證 4 檔指數 SVG 走勢圖、先知預警、買多與限額做空
      await cdp.click('#btn-open-venture');
      await sleep(240);
      const mktCheck = await cdp.eval(`
        const cards = document.querySelectorAll('#venture-modal-body .venture-index-card').length;
        const sparks = document.querySelectorAll('#venture-modal-body .venture-sparkline').length;
        const txt = document.getElementById('venture-modal-body')?.textContent || '';
        return { cards, sparks, hasOracle: txt.includes('前世先知浪潮預警') };
      `);
      assert.equal(mktCheck.cards, 4, '時代交易所應顯示 4 檔核心指數卡片');
      assert.equal(mktCheck.sparks, 4, '每檔指數卡片應繪製 SVG 走勢圖');
      assert.equal(mktCheck.hasOracle, true, '已知歷史浪潮臨近時應顯示前世先知預警');

      await cdp.click('[data-mkt-buy="mkt_compute"][data-amt="10000"]');
      await sleep(160);
      await cdp.click('[data-mkt-short-open="mkt_finance"]');
      await sleep(180);
      const tradePos = await cdp.eval(`
        const s = window.RebirthLife.actions.getMarketAndCompanySummary();
        return {
          hasLong: Boolean(s.indices.find((i) => i.id === 'mkt_compute')?.position),
          hasShort: Boolean(s.indices.find((i) => i.id === 'mkt_finance')?.short),
        };
      `);
      assert.equal(tradePos.hasLong && tradePos.hasShort, true, '買入多單與建立限額空單應正確更新持倉');

      // 15b. 切換「個人創業與上市」分頁 → 創立公司 → 驗證總部儀表板與截圖
      await cdp.click('[data-venture-tab="company"]');
      await sleep(180);
      await cdp.eval(`
        const inp = document.getElementById('input-company-name');
        if (inp) {
          inp.value = '星辰智算科技';
          inp.dispatchEvent(new Event('input', { bubbles: true }));
        }
      `);
      await cdp.click('#btn-found-company');
      await sleep(240);
      const hqCheck = await cdp.eval(`
        const txt = document.getElementById('venture-modal-body')?.textContent || '';
        return { hasName: txt.includes('星辰智算科技'), hasStage: txt.includes('車庫種子輪') };
      `);
      assert.equal(hqCheck.hasName && hqCheck.hasStage, true, '創立公司後應切換至企業總部儀表板');
      await cdp.screenshot('21_batch_d_market_venture.png');

      // 15c. 驗證個人企業動態方塊可於時間背包中顯示與擺放
      await cdp.click('#btn-comp-go-backpack');
      await sleep(220);
      const compBpCheck = await cdp.eval(`
        const hasPalette = Boolean(document.querySelector('#block-palette .palette-item[data-id="company_block_hq"]'));
        const res = window.RebirthLife.actions.placeBlock({ activityId: 'company_block_hq', isNpcBlock: false, r: 0, c: 0, rotation: 0 });
        return { hasPalette, placedOk: res.ok };
      `);
      assert.equal(compBpCheck.hasPalette && compBpCheck.placedOk, true, '企業經營方塊應出現在背包調色盤並可合法放置');
      await cdp.click('[data-close="backpack"]');
      await sleep(140);

      // 15d. 開啟觀測者記憶室「結局與 CG 圖鑑」分頁 → 驗證 34 張 CG 註冊、圖片正常載入與截圖
      await cdp.click('#btn-open-observer');
      await sleep(180);
      await cdp.click('[data-obs-tab="endings"]');
      await sleep(340);
      const galleryCheck = await cdp.eval(`
        const cards = document.querySelectorAll('#observer-content .cg-card').length;
        const imgs = Array.from(document.querySelectorAll('#observer-content .cg-card.is-unlocked img'));
        const loadedCount = imgs.filter((im) => im.complete && im.naturalWidth > 0).length;
        const summary = window.RebirthLife.actions.getEndingGallerySummary();
        return { cards, imgTotal: imgs.length, loadedCount, totalCgs: summary.totalCgs, unlockedCgCount: summary.unlockedCgCount };
      `);
      assert.equal(galleryCheck.totalCgs, 34, '結局圖鑑應完整註冊 34 張實體 CG');
      assert.equal(galleryCheck.cards, 34, '圖鑑畫面應渲染全部 34 張 CG 卡片');
      assert.ok(galleryCheck.imgTotal >= 6 && galleryCheck.loadedCount === galleryCheck.imgTotal, `已解鎖結局 CG 圖片應全部完整載入 (${galleryCheck.loadedCount}/${galleryCheck.imgTotal})`);
      await cdp.screenshot('22_batch_d_ending_gallery.png');

      // 15e. 開啟 NG+ 輪迴起點與挑戰契約彈窗 → 用輪迴點解鎖商賈之家 → 勾選契約 → 截圖並開啟新周目
      await cdp.click('#btn-gal-open-origin');
      await sleep(220);
      await cdp.click('[data-unlock-origin="origin_merchant"]');
      await sleep(160);
      await cdp.click('[data-toggle-challenge="chal_time_compression"]');
      await sleep(120);
      await cdp.click('[data-toggle-challenge="chal_founder_rush"]');
      await sleep(180);
      await cdp.screenshot('23_batch_d_ng_plus_origin.png');

      await cdp.click('#btn-launch-ng-run');
      await sleep(280);
      const ngCheck = await cdp.eval(`
        const st = window.RebirthLife.getState();
        return {
          age: st.run.age,
          money: st.run.money,
          originId: st.run.originConfig?.originId,
          challenges: st.run.originConfig?.challengeIds || [],
          lockedCount: (st.run.backpack?.lockedCells || []).length,
        };
      `);
      assert.equal(ngCheck.age, 6, 'NG+ 新周目應從 6 歲啟程');
      assert.ok(ngCheck.money >= 100500, `商賈之家開局應帶 $100,500，實際 ${ngCheck.money}`);
      assert.equal(ngCheck.originId, 'origin_merchant');
      assert.ok(ngCheck.challenges.includes('chal_time_compression') && ngCheck.challenges.includes('chal_founder_rush'));
      assert.equal(ngCheck.lockedCount, 6, '時間壓縮契約應於開局即鎖死 6 格時間背包');

      cdp.assertZeroErrors('Suite 15');
    });

    /* -------------------------------------------------------------- */
    /* Suite 16：Batch E — 主角五階段立繪、5步導覽、活著的房間、地緣危機與 RWD */
    /* -------------------------------------------------------------- */
    await runStep('16. Batch E：主角創建與導覽、四季訪客與陳列架、9 項覺醒特質、地緣危機 CG、背包 3 陣型與平板 RWD', async () => {
      // 16a. 開啟主角設定與五階段立繪預覽 → 切換性別並驗證 5 張立繪載入 → 截圖 24
      await cdp.click('#btn-open-onboarding');
      await sleep(280);
      await cdp.click('[data-onboard-gender="female"]');
      await sleep(280);
      await cdp.eval(`
        const inp = document.getElementById('input-player-name');
        if (inp) {
          inp.value = '林星羽';
          inp.dispatchEvent(new Event('input', { bubbles: true }));
        }
      `);
      const onboardCheck = await cdp.eval(`
        const imgs = Array.from(document.querySelectorAll('#onboarding-modal-body .onboard-portrait-card img'));
        const loaded = imgs.filter((im) => im.complete && im.naturalWidth > 0).length;
        return { count: imgs.length, loaded };
      `);
      assert.equal(onboardCheck.count, 5, '主角設定應顯示 5 個人生階段立繪預覽');
      assert.equal(onboardCheck.loaded, 5, `5 張主角階段立繪應全部載入（實際 ${onboardCheck.loaded}/5）`);
      await cdp.screenshot('24_batch_e_onboarding.png');
      await cdp.click('#btn-onboard-save');
      await sleep(180);
      const nameCheck = await cdp.eval(`return window.RebirthLife.getState().run.playerName;`);
      assert.equal(nameCheck, '林星羽', '儲存後應更新主角姓名');

      // 16b. 佈置豐富中段存檔：已婚 Vienna、子女林星澄、陳列架解鎖、覺醒特質 → 測試訪客互動與房間佈置並截圖 25
      await cdp.eval(`
        const meta = JSON.parse(localStorage.getItem('rebirth_meta_v1') || '{}');
        meta.tutorialDone = true;
        meta.grandmasterSeals = ['study'];
        meta.arkAnomalyLogs = ['ark_log_01', 'ark_log_02', 'ark_log_03'];
        meta.unlockedEndingCgs = ['cg_end_worldly_emperor.png', 'cg_end_family_hearth.png', 'cg_end_true_ark_navigator.png'];
        localStorage.setItem('rebirth_meta_v1', JSON.stringify(meta));

        const run = JSON.parse(localStorage.getItem('rebirth_run_v1') || '{}');
        run.age = 46;
        run.turn = 42;
        run.stage = 'prime';
        run.money = 180000000;
        run.skills = { study: 65, work: 55, invest: 45, social: 40, art: 52 };
        run.attributes = { body: 15, intelligence: 20, willpower: 15, charisma: 18, luck: 28 };
        run.wealth = { ...(run.wealth || {}), luxuryIds: ['lux_watch', 'lux_car'], worldProjectIds: ['proj_peace'] };
        run.marriage = { ...(run.marriage || {}), stage: 'married', spouseId: 'golden_npc_vienna' };
        run.npcState = run.npcState || {};
        run.npcState['golden_npc_vienna'] = { ...(run.npcState['golden_npc_vienna'] || {}), met: true, affection: 92, questCompleted: true };
        run.children = [{ id: 'ch_e2e_1', name: '林星澄', gender: 'F', age: 6, bond: 80, talentSkill: 'study', talentScore: 55 }];
        run.roomVisitors = [];
        run.unlockedActivities = Array.from(new Set([...(run.unlockedActivities || []), 'act_read_poetry']));
        run.backpack = {
          cols: 7,
          rows: 7,
          gridSize: '7x7',
          lockedCells: [],
          pendingPenaltyLocks: 0,
          outsourcedMandatoryIds: ['mandatory_work_shift', 'mandatory_chores', 'mandatory_health_care'],
          placedBlocks: [],
          nextPlacedOrder: 1,
          lastTurnLayout: [],
        };
        localStorage.setItem('rebirth_run_v1', JSON.stringify(run));
      `);
      await cdp.navigate(`${srv.baseUrl}/index.html`);
      await sleep(280);

      // 驗證訪客氣泡點擊互動與季節／成就陳列架牆面
      const visitorBefore = await cdp.eval(`
        const btns = document.querySelectorAll('#room-visitors-layer [data-visitor-id]');
        const chips = document.querySelectorAll('#room-decor-wall .room-decor-chip').length;
        const season = document.getElementById('hud-season-badge')?.textContent || '';
        return { visitorCount: btns.length, chips, season };
      `);
      assert.ok(visitorBefore.visitorCount >= 2, `房間應出現配偶與子女訪客，實際 ${visitorBefore.visitorCount}`);
      assert.ok(visitorBefore.chips >= 1, '已解鎖成就陳列品應展示於房間牆面');
      await cdp.click('#room-visitors-layer [data-visitor-id]');
      await sleep(220);
      const bubbleShown = await cdp.eval(`return Boolean(document.querySelector('#room-visitors-layer .room-visitor__bubble'));`);
      assert.equal(bubbleShown, true, '點擊房內訪客後應顯示情境對話氣泡');
      await cdp.screenshot('25_batch_e_living_room.png');

      // 16c. 檢驗鏡子內 9 項覺醒特質圖示載入、地緣衝突危機 CG 載入與背包 3 組陣型記憶槽
      await cdp.click('[data-object="mirror"]');
      await sleep(260);
      const traitCheck = await cdp.eval(`
        const imgs = Array.from(document.querySelectorAll('#mirror-content .awakened-trait-card__icon'));
        const loaded = imgs.filter((im) => im.complete && im.naturalWidth > 0).length;
        return { total: imgs.length, loaded };
      `);
      assert.equal(traitCheck.total, 9, '鏡子內應渲染全部 9 項動態覺醒特質');
      assert.equal(traitCheck.loaded, 9, `9 張覺醒特質圖示應全數載入（實際 ${traitCheck.loaded}/9）`);
      await cdp.click('[data-close="mirror"]');
      await sleep(140);

      // 觸發地緣衝突危機並驗證 evt_world_war_outbreak.png 完整載入與結算
      await cdp.eval(`window.RebirthLife.actions.triggerGeopoliticalCrisisNow();`);
      await cdp.navigate(`${srv.baseUrl}/index.html`);
      await sleep(280);
      const geoCheck = await cdp.eval(`
        const modal = document.getElementById('modal-geo-crisis');
        const img = document.querySelector('#geo-crisis-modal-body .geo-crisis-cg');
        return {
          open: Boolean(modal && !modal.hidden),
          imgOk: Boolean(img && img.complete && img.naturalWidth > 0),
        };
      `);
      assert.equal(geoCheck.open && geoCheck.imgOk, true, '地緣衝突世界線危機彈窗與 evt_world_war_outbreak.png 應完整顯示');
      await cdp.click('[data-geo-choice="peace_intervention"]');
      await sleep(200);

      // 背包 3 組陣型記憶槽儲存與一鍵套用
      await cdp.click('#btn-open-backpack');
      await sleep(220);
      await cdp.eval(`window.RebirthLife.actions.placeBlock({ activityId: 'act_read_poetry', isNpcBlock: false, r: 0, c: 0, rotation: 0 });`);
      await cdp.click('[data-preset-save="0"]');
      await sleep(160);
      await cdp.click('#btn-clear-non-mandatory');
      await sleep(140);
      await cdp.click('[data-preset-apply="0"]');
      await sleep(180);
      const presetRestored = await cdp.eval(`
        return window.RebirthLife.getState().run.backpack.placedBlocks.some((b) => b.activityId === 'act_read_poetry');
      `);
      assert.equal(presetRestored, true, '套用背包陣型記憶槽 1 後應還原已儲存活動方塊');
      await cdp.click('[data-close="backpack"]');
      await sleep(140);

      // 快捷鍵說明彈窗驗證
      await cdp.click('#btn-open-shortcuts');
      await sleep(180);
      const scOpen = await cdp.eval(`return document.querySelectorAll('#shortcuts-modal-body .shortcut-row').length;`);
      assert.ok(scOpen >= 10, '快捷鍵說明視窗應列出全部主要快捷鍵');
      await cdp.click('[data-close="shortcuts"]');
      await sleep(140);

      // 16d. 768×1024 平板窄螢幕響應式抽屜檢核與截圖 26
      await cdp.send('Emulation.setDeviceMetricsOverride', {
        width: 768,
        height: 1024,
        deviceScaleFactor: 1,
        mobile: false,
      });
      await sleep(220);
      const moreBtnVisible = await cdp.eval(`
        const b = document.getElementById('btn-topbar-more');
        return Boolean(b && getComputedStyle(b).display !== 'none');
      `);
      assert.equal(moreBtnVisible, true, '768px 窄螢幕下應顯示「☰ 更多功能」收合抽屜按鈕');
      await cdp.click('#btn-topbar-more');
      await sleep(220);
      await cdp.screenshot('26_batch_e_responsive_tablet.png');
      await cdp.send('Emulation.clearDeviceMetricsOverride');
      await sleep(150);

      cdp.assertZeroErrors('Suite 16');
    });

    /* -------------------------------------------------------------- */
    /* Suite 17：Batch F 三維重平衡、破百金光上限、低值紅閃與養生生命科學 */
    /* -------------------------------------------------------------- */
    await runStep('17. Batch F：HUD 動態破百金光段、低值紅閃懲罰提示與養生生命科學 8 件新品', async () => {
      // 17a. 注入成年 38 歲存檔：健康破百（165/185）、精力低於警戒（18/130）、心態低於警戒（16/120）
      await cdp.eval(`
        const run = JSON.parse(localStorage.getItem('rebirth_run_v1'));
        run.age = 38;
        run.stage = 'prime';
        run.turn = 48;
        run.money = 85000000000;
        run.health = 165;
        run.energy = 18;
        run.mood = 16;
        run.wealth = run.wealth || { staffIds: [], luxuryIds: [], worldProjectIds: [], celebrityCooldowns: {}, partnerSeats: { cio: null, cho: null, cco: null } };
        run.wealth.staffIds = ['staff_doctor'];
        run.wealth.luxuryIds = ['lux_wellness_chef', 'lux_wellness_sleep_pod', 'lux_wellness_swiss_clinic', 'lux_wellness_iceland_spa'];
        localStorage.setItem('rebirth_run_v1', JSON.stringify(run));
      `);
      await cdp.navigate(`${srv.baseUrl}/index.html`);
      await sleep(300);

      const hudVitals = await cdp.eval(`
        const h = document.getElementById('bar-health');
        const e = document.getElementById('bar-energy');
        const m = document.getElementById('bar-mood');
        return {
          hVal: h?.querySelector('.stat-bar__value')?.textContent?.trim(),
          hOvercap: h?.classList.contains('is-overcap'),
          hHasGold: Boolean(h?.querySelector('.stat-bar__overcap') && !h.querySelector('.stat-bar__overcap').hidden),
          eVal: e?.querySelector('.stat-bar__value')?.textContent?.trim(),
          eLow: e?.classList.contains('is-low'),
          eTip: e?.title || '',
          mVal: m?.querySelector('.stat-bar__value')?.textContent?.trim(),
          mLow: m?.classList.contains('is-low'),
          mTip: m?.title || '',
        };
      `);
      assert.ok(hudVitals.hVal && hudVitals.hVal.includes('/'), `健康條應顯示 數值/上限，實際 ${hudVitals.hVal}`);
      assert.equal(hudVitals.hOvercap, true, '健康超過 100 應啟用破百金光樣式 (.is-overcap)');
      assert.equal(hudVitals.hHasGold, true, '健康條應顯示金光溢出段 (.stat-bar__overcap)');
      assert.equal(hudVitals.eLow, true, '精力 18 (<25) 應觸發低值紅閃警戒 (.is-low)');
      assert.ok(hudVitals.eTip.includes('精力 < 25'), `精力 tooltip 應說明透支懲罰，實際：${hudVitals.eTip}`);
      assert.equal(hudVitals.mLow, true, '心態 16 (<25) 應觸發低值紅閃警戒 (.is-low)');
      assert.ok(hudVitals.mTip.includes('心態 < 25'), `心態 tooltip 應說明低谷懲罰，實際：${hudVitals.mTip}`);
      await cdp.screenshot('27_batch_f_vitals_hud.png');

      // 17b. 開啟奢華藏館並切到「養生與生命科學」頁籤，驗證 8 件新品、上限/回復標籤與動態上限狀態列
      await cdp.click('#btn-open-wealth');
      await cdp.click('[data-wealth-tab="luxury"]');
      await sleep(220);
      await cdp.click('#wealth-content [data-lux-cat="養生與生命科學"]');
      await sleep(250);

      const wellnessShop = await cdp.eval(`
        const cards = document.querySelectorAll('#wealth-content .wealth-card');
        const capPills = document.querySelectorAll('#wealth-content .lux-vital-pill--cap').length;
        const regenPills = document.querySelectorAll('#wealth-content .lux-vital-pill--regen').length;
        const perkPills = document.querySelectorAll('#wealth-content .lux-vital-pill--perk').length;
        const stripText = document.querySelector('#wealth-content .lux-cap-status-strip')?.textContent || '';
        return { cardCount: cards.length, capPills, regenPills, perkPills, stripText };
      `);
      assert.equal(wellnessShop.cardCount, 9, '養生與生命科學頁籤應完整顯示 9 件頂級養生與奇觀藏品');
      assert.ok(wellnessShop.capPills >= 8, '養生商品卡應顯示動態上限加成標籤');
      assert.ok(wellnessShop.regenPills >= 6, '養生商品卡應顯示每回合被動回復標籤');
      assert.ok(wellnessShop.perkPills >= 4, '頂級養生品應顯示專屬特效標籤');
      assert.ok(wellnessShop.stripText.includes('當前動態上限'), '奢華藏館工具列應顯示當前三維動態上限狀態條');
      await cdp.screenshot('28_batch_f_wellness_shop.png');

      // 17c. 即時購買「全球長壽科學研究院 ($450億)」驗證三維上限即時再跳升！
      await cdp.click('#wealth-content [data-buy-luxury="lux_wellness_longevity_inst"]');
      await sleep(240);
      const afterBuyInst = await cdp.eval(`
        return {
          hMax: Number(document.getElementById('bar-health')?.getAttribute('aria-valuemax') || 0),
          eMax: Number(document.getElementById('bar-energy')?.getAttribute('aria-valuemax') || 0),
          mMax: Number(document.getElementById('bar-mood')?.getAttribute('aria-valuemax') || 0),
        };
      `);
      assert.ok(afterBuyInst.hMax >= 200, `購入全球長壽研究院後健康上限應突破 200，實際 ${afterBuyInst.hMax}`);
      assert.ok(afterBuyInst.eMax >= 145, `購入全球長壽研究院後精力上限應達 145+，實際 ${afterBuyInst.eMax}`);
      assert.ok(afterBuyInst.mMax >= 150, `購入全球長壽研究院後心態上限應達 150+，實際 ${afterBuyInst.mMax}`);

      await cdp.click('[data-close="wealth"]');
      cdp.assertZeroErrors('Suite 17');
    });

    /* -------------------------------------------------------------- */
    /* Suite 18：Batch G — 高風險長週期探險與考古路線＋6 大傳世遺物    */
    /* -------------------------------------------------------------- */
    await runStep('18. Batch G：秘境遠征啟程、險情 CG、出土拍賣 vs. 留用裝備、6 遺物 PNG 0 破圖與逆時回響', async () => {
      // 18a. 準備高資產健康成年存檔並重新載入
      await cdp.eval(`
        const run = JSON.parse(localStorage.getItem('rebirth_run_v1'));
        run.age = 36;
        run.stage = 'prime';
        run.turn = 42;
        run.alive = true;
        run.money = 95000000000;
        run.health = 120;
        run.energy = 110;
        run.mood = 100;
        run.expedition = null;
        localStorage.setItem('rebirth_run_v1', JSON.stringify(run));
      `);
      await cdp.navigate(`${srv.baseUrl}/index.html`);
      await sleep(280);

      // 18b. 開啟探險與遺物彈窗 → 驗證 6 條路線與 3 檔隊伍 → 選擇頂級團啟程「絲路樓蘭古道」→ 驗證險情 CG 並截圖 29
      await cdp.click('#btn-open-expedition');
      await sleep(240);
      const routeCardsCheck = await cdp.eval(`
        return {
          routes: document.querySelectorAll('#expedition-modal-body .exp-route-card').length,
          tiers: document.querySelectorAll('#expedition-modal-body .exp-tier-btn').length,
        };
      `);
      assert.equal(routeCardsCheck.routes, 6, '探險彈窗應顯示全部 6 條遠征路線');
      assert.equal(routeCardsCheck.tiers, 3, '應顯示 3 檔探險隊伍規格選擇器');

      await cdp.click('#expedition-modal-body [data-exp-tier="elite"]');
      await sleep(120);
      await cdp.click('#expedition-modal-body [data-start-exp="exp_loulan"]');
      await sleep(360);

      const perilCheck = await cdp.eval(`
        const cg = document.querySelector('#expedition-modal-body .exp-hero-card--peril .exp-cg-img');
        const st = window.RebirthLife.getState();
        return {
          hasPerilCg: Boolean(cg && cg.complete && cg.naturalWidth > 0),
          cgSrc: cg?.getAttribute('src') || '',
          lockedCells: (st.run.backpack?.lockedCells || []).length,
          activeRoute: st.run.expedition?.active?.routeId || null,
        };
      `);
      assert.equal(perilCheck.hasPerilCg, true, `遠征險情 CG 應完整載入（${perilCheck.cgSrc}）`);
      assert.equal(perilCheck.activeRoute, 'exp_loulan', '應成功啟動絲路樓蘭古道遠征');
      assert.ok(perilCheck.lockedCells >= 6, `啟程遠征後背包應立即鎖定至少 6 格（實際 ${perilCheck.lockedCells}）`);
      await cdp.screenshot('29_batch_g_expedition.png');

      // 18c. 選擇穩健繞行推進 1 階段 → 佈置 3 件已裝備遺物與待出土狀態驗證出土 CG＋全 6 枚遺物 PNG 0 破圖＋逆時回響
      await cdp.click('#expedition-modal-body [data-exp-peril="cautious"]');
      await sleep(220);
      const afterCautious = await cdp.eval(`
        return window.RebirthLife.getState().run.expedition?.active?.progress || 0;
      `);
      assert.equal(afterCautious, 1, '選擇穩健繞行後遠征進度應推進至 1');

      // 注入遺物剛出土＋已收錄瑪雅石碑與單回合快照，驗證出土 CG 與 6 枚遺物圖示完整顯示
      await cdp.eval(`
        const st = window.RebirthLife.getState();
        const snap = JSON.parse(JSON.stringify(st.run));
        snap.turn = 41;
        snap.money = 123456789;
        snap.expedition = {
          ...(snap.expedition || {}),
          ownedRelics: ['relic_kunlun_jade', 'relic_maya_obsidian_stele'],
          equippedRelics: ['relic_kunlun_jade', 'relic_maya_obsidian_stele'],
          lastTurnSnapshot: null,
        };
        st.run.expedition.active = null;
        st.run.expedition.pendingPeril = null;
        st.run.expedition.completedRoutes = ['exp_loulan', 'exp_kunlun', 'exp_amazon'];
        st.run.expedition.ownedRelics = ['relic_kunlun_jade', 'relic_maya_obsidian_stele'];
        st.run.expedition.equippedRelics = ['relic_kunlun_jade', 'relic_maya_obsidian_stele'];
        st.run.expedition.timeRewindLeft = 2;
        st.run.expedition.lastTurnSnapshot = snap;
        st.run.expedition.pendingDiscovery = {
          relicId: 'relic_loulan_astrolabe',
          routeId: 'exp_loulan',
          routeName: '絲路樓蘭古道',
          cg: 'assets/game/cg/events/evt_expedition_discovery.png',
        };
        st.meta.discoveredRelics = ['relic_loulan_astrolabe', 'relic_kunlun_jade', 'relic_maya_obsidian_stele'];
        localStorage.setItem('rebirth_run_v1', JSON.stringify(st.run));
        localStorage.setItem('rebirth_meta_v1', JSON.stringify(st.meta));
      `);
      await cdp.navigate(`${srv.baseUrl}/index.html`);
      await sleep(280);
      await cdp.click('#btn-open-expedition');
      await sleep(340);

      const discCheck = await cdp.eval(`
        const cg = document.querySelector('#expedition-modal-body .exp-hero-card--discovery .exp-cg-img');
        return { hasDiscCg: Boolean(cg && cg.complete && cg.naturalWidth > 0) };
      `);
      assert.equal(discCheck.hasDiscCg, true, '傳世遺物出土 CG 應完整載入');

      // 選擇留作秘藏並裝備異能（自動切到傳世遺物秘藏分頁）
      await cdp.click('#expedition-modal-body [data-decide-relic="relic_loulan_astrolabe"][data-decision="keep"]');
      await sleep(340);
      const relicsTabCheck = await cdp.eval(`
        const imgs = Array.from(document.querySelectorAll('#expedition-modal-body .exp-relic-card .exp-relic-icon'));
        const loaded = imgs.filter((im) => im.complete && im.naturalWidth > 0).length;
        const eqCount = document.querySelectorAll('#expedition-modal-body .exp-relic-card.is-equipped').length;
        const hasRewindBtn = Boolean(document.getElementById('btn-exp-time-rewind'));
        return { totalIcons: imgs.length, loadedIcons: loaded, eqCount, hasRewindBtn };
      `);
      assert.equal(relicsTabCheck.totalIcons, 6, '傳世遺物分頁應顯示全部 6 件傳世遺物');
      assert.equal(relicsTabCheck.loadedIcons, 6, `全部 6 枚傳世遺物 PNG 應 0 破圖載入（實際 ${relicsTabCheck.loadedIcons}/6）`);
      assert.equal(relicsTabCheck.eqCount, 3, '留用第 3 件傳世遺物後應同時裝備滿 3 件');
      assert.equal(relicsTabCheck.hasRewindBtn, true, '裝備瑪雅星曆黑曜石碑且有快照時應顯示【逆時回響】按鈕');
      await cdp.screenshot('30_batch_g_relics.png');

      // 驗證關閉後房間陳列架顯示裝備中傳世遺物圖示＋點擊【逆時回響】成功還原上一回合
      await cdp.click('#btn-exp-time-rewind');
      await sleep(240);
      const afterRewind = await cdp.eval(`
        const st = window.RebirthLife.getState();
        return { turn: st.run.turn, money: st.run.money, left: st.run.expedition?.timeRewindLeft };
      `);
      assert.equal(afterRewind.turn, 41, '發動【逆時回響】後應精準回溯至第 41 回合');
      assert.equal(afterRewind.money, 123456789, '發動【逆時回響】後應精準還原資產');
      assert.equal(afterRewind.left, 1, '回溯後剩餘充能應減為 1 次');

      await cdp.click('[data-close="expedition"]');
      await sleep(180);
      const roomShelfRelics = await cdp.eval(`
        return document.querySelectorAll('#room-decor-wall .room-relic-chip img').length;
      `);
      assert.ok(roomShelfRelics >= 1, '房間牆面陳列架應同步呈現已裝備的傳世遺物圖示');

      cdp.assertZeroErrors('Suite 18');
    });

    /* -------------------------------------------------------------- */
    /* Suite 19：Batch H — Cohort 10 頂流名流與殿堂權貴圈（10位新立繪）  */
    /* -------------------------------------------------------------- */
    await runStep('19. Batch H 殿堂名流與權貴圈：64位NPC、階梯門檻、波斯權杖折扣、10張新立繪0破圖與婚戀實機驗收', async () => {
      // 19a. 注入低資產存檔（$500萬）：驗證殿堂名流圈鎖定且呈現個人階梯門檻提示
      await cdp.eval(`
        const st = window.RebirthLife.getState();
        st.run.age = 30;
        st.run.turn = 45;
        st.run.stage = 'prime';
        st.run.money = 5000000;
        st.run.worldlyScore = 1500;
        st.run.wealth = { staffIds: [], luxuryIds: [], worldProjectIds: [], celebrityCooldowns: {}, partnerSeats: { cio: null, cho: null, cco: null } };
        st.run.market = { indices: {}, positions: {}, shortPositions: {}, realizedPnl: 0 };
        st.run.enterprise = null;
        st.run.skills = { coding: 12, music: 8, art: 8, invest: 10, sports: 10, social: 10 };
        st.run.expedition = { active: null, completedIds: [], ownedRelics: [], equippedRelics: [], stats: {} };
        for (const id of ['apex_su_yingxue','apex_lin_xingyao','apex_lu_zhenxiao','apex_gu_tingchuan','apex_isabella_vale','apex_chen_mohan','apex_victoria_roth','apex_princess_astrid','apex_pres_alexander','apex_elena_von']) {
          if (st.run.npcState && st.run.npcState[id]) st.run.npcState[id].met = false;
        }
        localStorage.setItem('rebirth_run_v1', JSON.stringify(st.run));
      `);
      await cdp.navigate(`${srv.baseUrl}/index.html`);
      await sleep(240);
      await cdp.click('[data-object="phone"]');
      await sleep(220);
      await cdp.click('#phone-content [data-phone-cohort="cohort_apex_celebrities"]');
      await sleep(260);
      const lockedApex = await cdp.eval(`
        const banner = document.querySelector('#phone-content .cohort-banner')?.textContent || '';
        const cards = document.querySelectorAll('#phone-content .npc-card');
        const unmetCards = document.querySelectorAll('#phone-content .npc-card[data-unmet="true"]').length;
        const hasHint = Array.from(cards).some((c) => (c.textContent || '').includes('個人門檻'));
        return { banner, totalCards: cards.length, unmetCards, hasHint };
      `);
      assert.equal(lockedApex.totalCards, 10, `殿堂名流圈應顯示全部 10 位角色，實際 ${lockedApex.totalCards}`);
      assert.equal(lockedApex.unmetCards, 10, '低資產時 10 位殿堂名流均應呈現未相遇鎖定態');
      assert.ok(lockedApex.banner.includes('尚未解鎖'), '低資產時殿堂名流圈應顯示尚未解鎖');
      assert.equal(lockedApex.hasHint, true, '未相遇的殿堂名流卡片應顯示個人階梯門檻提示');

      // 19b. 注入千億首富＋家辦＋古堡＋波斯萬國黃金權杖存檔：10 位殿堂名流全面解鎖並驗證 10 張新立繪 0 破圖
      await cdp.eval(`
        const st = window.RebirthLife.getState();
        st.run.age = 36;
        st.run.turn = 58;
        st.run.money = 60000000000;
        st.run.health = 95;
        st.run.energy = 95;
        st.run.mood = 95;
        st.run.worldlyScore = 75000;
        st.run.wealth = st.run.wealth || { staffIds: [], luxuryIds: [], worldProjectIds: [], celebrityCooldowns: {}, partnerSeats: { cio: null, cho: null, cco: null } };
        st.run.wealth.staffIds = Array.from(new Set([...(st.run.wealth.staffIds || []), 'staff_butler', 'staff_doctor']));
        st.run.wealth.luxuryIds = Array.from(new Set([...(st.run.wealth.luxuryIds || []), 'lux_watch_tourbillon', 'lux_supercar', 'lux_villa', 'lux_royal_castle', 'lux_chateau', 'lux_grand_estate']));
        st.run.expedition = { active: null, completedIds: ['exp_persia'], ownedRelics: ['relic_persian_scepter'], equippedRelics: ['relic_persian_scepter'], stats: {} };
        st.run.npcState = st.run.npcState || {};
        const apexIds = ['apex_su_yingxue','apex_lin_xingyao','apex_lu_zhenxiao','apex_gu_tingchuan','apex_isabella_vale','apex_chen_mohan','apex_victoria_roth','apex_princess_astrid','apex_pres_alexander','apex_elena_von'];
        for (const id of apexIds) {
          st.run.npcState[id] = {
            ...(st.run.npcState[id] || {}),
            met: true,
            affection: id === 'apex_victoria_roth' || id === 'apex_isabella_vale' ? 92 : 76,
            companionCount: 5,
            relationship: id === 'apex_victoria_roth' ? 'lover' : 'friend',
            unlockedStages: [0, 1],
          };
        }
        st.run.borrowedNpcIds = ['apex_lin_xingyao', 'apex_lu_zhenxiao'];
        localStorage.setItem('rebirth_run_v1', JSON.stringify(st.run));
      `);
      await cdp.navigate(`${srv.baseUrl}/index.html`);
      await sleep(280);
      await cdp.click('[data-object="phone"]');
      await sleep(240);
      await cdp.click('#phone-content [data-phone-cohort="cohort_apex_celebrities"]');
      await sleep(420);

      const unlockedApex = await cdp.eval(`
        const banner = document.querySelector('#phone-content .cohort-banner')?.textContent || '';
        const imgs = Array.from(document.querySelectorAll('#phone-content .npc-card .npc-card__portrait'));
        // 觸發所有 lazy-loaded 卡片立繪載入並等待 decode 完成
        await Promise.all(imgs.map((im) => new Promise((resolve) => {
          im.loading = 'eager';
          if (im.complete && im.naturalWidth > 0) return resolve();
          const done = () => resolve();
          im.addEventListener('load', done, { once: true });
          im.addEventListener('error', done, { once: true });
          const src = im.getAttribute('src');
          if (src) im.src = src;
          setTimeout(done, 2500);
        })));
        const modalBody = document.querySelector('#phone-modal .modal__body') || document.getElementById('phone-content');
        if (modalBody) modalBody.scrollTop = 0;
        const loaded = imgs.filter((im) => im.complete && im.naturalWidth > 0).length;
        const metCards = document.querySelectorAll('#phone-content .npc-card[data-unmet="false"]').length;
        const grpCount = document.querySelectorAll('#phone-content .cohort-grp-item').length;
        const relCount = document.querySelectorAll('#phone-content .cohort-rel-row').length;
        return { banner, totalImgs: imgs.length, loadedImgs: loaded, metCards, grpCount, relCount };
      `);
      assert.ok(unlockedApex.banner.includes('生活圈已解鎖'), '千億條件應解鎖殿堂名流圈');
      assert.ok(unlockedApex.banner.includes('-25%'), '裝備波斯萬國黃金權杖時應顯示 -25% 門檻減免提示');
      assert.equal(unlockedApex.metCards, 10, '10 位殿堂名流均應呈現已相識卡片');
      assert.equal(unlockedApex.totalImgs, 10, '10 位殿堂名流均應渲染立繪');
      assert.equal(unlockedApex.loadedImgs, 10, `全部 10 張殿堂名流立繪應 0 破圖載入（實際 ${unlockedApex.loadedImgs}/10）`);
      assert.equal(unlockedApex.grpCount, 3, '殿堂名流圈應顯示 3 場專屬群體劇情');
      assert.ok(unlockedApex.relCount >= 10, `殿堂名流圈應顯示至少 10 條人際關係網（實際 ${unlockedApex.relCount}）`);
      await cdp.screenshot('31_batch_h_celebrities.png');

      // 19c. 捲動至殿堂名流卡片網格截圖確認新立繪實機排版，並開啟維多利亞・羅斯柴爾德專屬對話劇場
      await cdp.eval(`
        const firstCard = document.querySelector('#phone-content .npc-card');
        if (firstCard) firstCard.scrollIntoView({ block: 'start' });
      `);
      await sleep(220);
      await cdp.screenshot('31b_batch_h_portraits.png');

      await cdp.eval(`
        const btn = document.querySelector('#phone-content [data-open-dlg^="dlg_apex_victoria_"]');
        if (btn) btn.scrollIntoView({ block: 'center' });
      `);
      await sleep(180);
      await cdp.click('#phone-content [data-open-dlg^="dlg_apex_victoria_"]');
      await sleep(340);
      const dlgVis = await cdp.eval(`
        const modal = document.getElementById('modal-dialogue');
        const sprite = document.getElementById('dialogue-sprite');
        const speaker = document.getElementById('dialogue-speaker')?.textContent || '';
        const text = modal?.textContent || '';
        return {
          open: Boolean(modal && !modal.hidden),
          hasPortrait: Boolean(sprite && !sprite.hidden && sprite.complete && sprite.naturalWidth > 0),
          hasName: speaker.includes('維多利亞') || text.includes('維多利亞'),
        };
      `);
      assert.equal(dlgVis.open, true, '應成功開啟維多利亞・羅斯柴爾德專屬對話視窗');
      assert.equal(dlgVis.hasPortrait, true, '對話視窗應 0 破圖顯示維多利亞全新立繪');
      assert.equal(dlgVis.hasName, true, '對話視窗應顯示維多利亞角色名稱');
      await cdp.screenshot('32_batch_h_apex_romance.png');

      // 關閉對話框與手機視窗，並確認 HUD 三維上限因借用林星瑤＋陸震霄詞條破百
      await cdp.click('[data-close="dialogue"]');
      await sleep(140);
      await cdp.click('[data-close="phone"]');
      await sleep(160);
      const hudCaps = await cdp.eval(`
        return {
          h: document.querySelector('#bar-health .stat-bar__value')?.textContent || '',
          e: document.querySelector('#bar-energy .stat-bar__value')?.textContent || '',
          m: document.querySelector('#bar-mood .stat-bar__value')?.textContent || '',
        };
      `);
      assert.ok(hudCaps.h.includes('/1') || hudCaps.h.includes('/2'), `HUD 健康上限應突破 100（實際 ${hudCaps.h}）`);
      assert.ok(hudCaps.e.includes('/1') || hudCaps.e.includes('/2'), `HUD 精力上限應突破 100（實際 ${hudCaps.e}）`);
      assert.ok(hudCaps.m.includes('/1') || hudCaps.m.includes('/2'), `HUD 心態上限應突破 100（實際 ${hudCaps.m}）`);

      cdp.assertZeroErrors('Suite 19');
    });

    /* -------------------------------------------------------------- */
    /* Suite 20：詞條系統全面重構、核心槽位切換與四大新系統總加成面板      */
    /* -------------------------------------------------------------- */
    await runStep('20. 詞條系統重構：書架總加成面板、核心成長槽卸下／裝備切換與四大新系統詞條實機驗收', async () => {
      await cdp.eval(`
        const rawRun = JSON.parse(localStorage.getItem('rebirth_run_v1') || '{}');
        rawRun.traits = [
          'trait_rich_kid',
          'trait_blank_observer',
          'trait_pet_whisperer',
          'trait_soulmate_vow',
          'trait_relic_hunter',
          'trait_venture_mogul',
          'trait_marathon_runner',
          'trait_longevity_secret',
          'trait_crisis_survivor'
        ];
        rawRun.equippedTraitIds = [
          'trait_pet_whisperer',
          'trait_soulmate_vow',
          'trait_relic_hunter',
          'trait_venture_mogul',
          'trait_marathon_runner',
          'trait_longevity_secret'
        ];
        rawRun.borrowedNpcIds = ['golden_npc_joyce', 'orig_wen_zhaoming'];
        rawRun.npcState = rawRun.npcState || {};
        rawRun.npcState.golden_npc_joyce = { ...(rawRun.npcState.golden_npc_joyce || {}), met: true, affection: 95 };
        rawRun.npcState.orig_wen_zhaoming = { ...(rawRun.npcState.orig_wen_zhaoming || {}), met: true, affection: 95 };
        localStorage.setItem('rebirth_run_v1', JSON.stringify(rawRun));
      `);
      await cdp.navigate(`${srv.baseUrl}/index.html`);
      await sleep(240);
      await cdp.click('[data-object="bookshelf"]');
      await sleep(320);

      const before = await cdp.eval(`
        const panel = document.getElementById('trait-summary-panel');
        const slotsText = panel?.querySelector('.trait-summary-panel__slots')?.textContent || '';
        const chips = Array.from(panel?.querySelectorAll('.trait-bonus-chip') || []).map((el) => el.textContent.trim());
        return { hasPanel: Boolean(panel), slotsText, chips };
      `);
      assert.equal(before.hasPanel, true, '書架詞條頁應顯示「當前詞條總加成面板」');
      assert.ok(before.slotsText.includes('核心成長槽：6 /'), `核心槽位應顯示 6 格已滿（實際 ${before.slotsText}）`);
      assert.ok(before.chips.some((c) => c.includes('🐾 寵物')), '總加成面板應顯示寵物系統詞條徽章');
      assert.ok(before.chips.some((c) => c.includes('💍 戀家')), '總加成面板應顯示戀愛家庭詞條徽章');
      assert.ok(before.chips.some((c) => c.includes('🧭 探險')), '總加成面板應顯示探險遺物詞條徽章');
      assert.ok(before.chips.some((c) => c.includes('🏦 金融創業')), '總加成面板應顯示金融創業詞條徽章');

      assert.ok(before.chips.some((c) => c.includes('🔮 隨機事件洞察 +2')), '常駐金色詞條「留白觀察者」應不佔槽且自動生效');

      // 實機卸下 1 張成長詞條再裝備「大難不死」驗證核心槽位與健康上限加成即時更新
      await cdp.click('[data-toggle-trait="trait_marathon_runner"]');
      await sleep(220);
      const midSlots = await cdp.eval(`return document.querySelector('.trait-summary-panel__slots')?.textContent || '';`);
      assert.ok(midSlots.includes('核心成長槽：5 /'), `卸下後核心槽位應變為 5 格（實際 ${midSlots}）`);

      await cdp.click('[data-toggle-trait="trait_crisis_survivor"]');
      await sleep(220);
      const after = await cdp.eval(`
        const panel = document.getElementById('trait-summary-panel');
        if (panel) panel.scrollIntoView({ block: 'start' });
        const slotsText = panel?.querySelector('.trait-summary-panel__slots')?.textContent || '';
        const chips = Array.from(panel?.querySelectorAll('.trait-bonus-chip') || []).map((el) => el.textContent.trim());
        return { slotsText, chips };
      `);
      assert.ok(after.slotsText.includes('核心成長槽：6 /'), `裝備大難不死後核心槽位應回到 6 格（實際 ${after.slotsText}）`);
      assert.ok(after.chips.some((c) => c.includes('❤️ 健康上限 +52')), `裝備大難不死(+22)+長壽養生術(+30)後健康上限徽章應為 +52（實際 ${after.chips.join(' | ')}）`);
      await sleep(160);
      await cdp.screenshot('33_trait_overhaul_bookshelf.png');

      await cdp.click('[data-close="bookshelf"]');
      await sleep(140);
      cdp.assertZeroErrors('Suite 20');
    });

    /* -------------------------------------------------------------- */
    /* Suite 21：進階玩法升級（2B 推薦範本與極速快進 ＋ 4B 跨系統 ＋ 方案 3 破億治理） */
    /* -------------------------------------------------------------- */
    await runStep('21. 進階升級實機驗收：2B 推薦範本與極速快進、4B IPO 公開市場與遺物贈禮、方案 3 破億治理儀表板與方塊', async () => {
      await cdp.eval(`
        const meta = JSON.parse(localStorage.getItem('rebirth_meta_v1') || '{}');
        meta.runCount = Math.max(2, Number(meta.runCount) || 2);
        meta.uiPrefs = { ...(meta.uiPrefs || {}), quickResolve: false };
        localStorage.setItem('rebirth_meta_v1', JSON.stringify(meta));

        const run = JSON.parse(localStorage.getItem('rebirth_run_v1') || '{}');
        run.age = 42;
        run.turn = 52;
        run.stage = 'prime';
        run.alive = true;
        run.money = 25000000000; // $250 億，進入 T3 破億治理階級
        run.health = 100;
        run.energy = 100;
        run.mood = 95;
        run.skills = { study: 55, work: 58, invest: 62, social: 50, art: 40 };
        run.wealth = {
          ...(run.wealth || {}),
          staffIds: ['staff_cio', 'staff_quant_lab'],
          luxuryIds: run.wealth?.luxuryIds || [],
          worldProjectIds: run.wealth?.worldProjectIds || [],
          partnerSeats: { cio: null, cho: null, cco: null },
        };
        run.expedition = {
          ...(run.expedition || {}),
          active: null,
          pendingPeril: null,
          ownedRelics: ['relic_atlantis_compass'],
          equippedRelics: ['relic_atlantis_compass'],
          pendingDiscovery: {
            relicId: 'relic_loulan_astrolabe',
            routeId: 'exp_loulan',
            routeName: '絲路樓蘭古道',
            cg: 'assets/game/cg/events/evt_expedition_discovery.png',
          },
        };
        run.company = {
          id: 'comp_e2e_21',
          name: '天樞算力集團',
          sectorId: 'sec_ai_chip',
          foundedAtAge: 28,
          stage: 4,
          stageIndex: 4,
          valuation: 8000000000,
          ownership: 60,
          revenuePerTurn: 450000000,
          cashReserve: 600000000,
          moat: 85,
          hype: 78,
          delegatedCeo: false,
          ipoCompleted: true,
          ipoAge: 36,
          ipoListed: true,
          ipoTicker: 'TSAI',
          sharePrice: 120,
          lastPriceChangePct: 6.5,
          ipoOpsTurn: -1,
          sold: false,
          soldAtAge: null,
        };
        run.backpack = {
          cols: 7,
          rows: 7,
          gridSize: '7x7',
          lockedCells: [],
          pendingPenaltyLocks: 0,
          outsourcedMandatoryIds: ['mandatory_work_shift', 'mandatory_chores', 'mandatory_health_care'],
          placedBlocks: [],
          nextPlacedOrder: 1,
          lastTurnLayout: [],
        };
        localStorage.setItem('rebirth_run_v1', JSON.stringify(run));
      `);
      await cdp.navigate(`${srv.baseUrl}/index.html`);
      await sleep(260);

      // 21a. 開啟時間背包：驗證 2B 推薦範本按鈕、極速結算切換、快進按鈕，以及方案 3 破億財富治理方塊（零破圖）
      await cdp.click('[data-object="desk"]');
      await sleep(240);
      const bp2b3 = await cdp.eval(`
        const tplBtns = document.querySelectorAll('[data-preset-tpl]').length;
        const quickBtn = document.getElementById('btn-toggle-quick-resolve');
        const fastBtn = document.getElementById('btn-fast-forward');
        const govItem = document.querySelector('#block-palette .palette-item[data-id="wealth_gov_block"]');
        const hasGovShape = Boolean(govItem?.querySelector('.palette-item__shape'));
        const placeGov = window.RebirthLife.actions.placeBlock({ activityId: 'wealth_gov_block', isNpcBlock: false, r: 0, c: 0, rotation: 0 });
        return {
          tplBtns,
          quickVisible: Boolean(quickBtn && !quickBtn.hidden),
          fastVisible: Boolean(fastBtn && !fastBtn.hidden),
          hasGovBlock: Boolean(govItem),
          hasGovShape,
          placeGovOk: Boolean(placeGov?.ok),
          govText: govItem?.textContent || '',
        };
      `);
      assert.equal(bp2b3.tplBtns, 3, '時間背包應提供 3 組智能推薦範本按鈕');
      assert.equal(bp2b3.quickVisible && bp2b3.fastVisible, true, '第 2 周目起應解鎖極速結算與快進至事件按鈕');
      assert.equal(bp2b3.hasGovBlock && bp2b3.hasGovShape, true, '破億資產應在背包調色盤出現財富治理方塊與形狀預覽');
      assert.equal(bp2b3.placeGovOk, true, '財富治理方塊應可合法放置進 7×7 時間背包');
      assert.ok(bp2b3.govText.includes('幕僚分潤'), `財富治理方塊應顯示幕僚利潤分成標籤，實際：${bp2b3.govText}`);

      // 點擊「衝刺成長」推薦範本與極速結算開關
      await cdp.click('[data-preset-tpl="focus_growth"]');
      await sleep(200);
      await cdp.click('#btn-toggle-quick-resolve');
      await sleep(160);
      const afterTpl = await cdp.eval(`
        const st = window.RebirthLife.getState();
        return {
          placed: (st.run.backpack?.placedBlocks || []).length,
          quickResolve: Boolean(st.meta.uiPrefs?.quickResolve),
        };
      `);
      assert.ok(afterTpl.placed >= 1, '點擊智能推薦範本應自動排入至少 1 個活動方塊');
      assert.equal(afterTpl.quickResolve, true, '點擊極速結算應切換為啟用狀態');
      await cdp.click('[data-close="backpack"]');
      await sleep(150);

      // 21b. 開啟家族辦公室幕僚頁：驗證方案 3「破億高資產治理儀表板」與幕僚 Carry 分成資訊
      await cdp.click('#btn-open-wealth');
      await sleep(240);
      const govDash = await cdp.eval(`
        const txt = document.getElementById('wealth-content')?.textContent || '';
        return {
          hasTitle: txt.includes('破億高資產治理儀表板'),
          hasCarry: txt.includes('幕僚利潤分成（Carry）'),
        };
      `);
      assert.equal(govDash.hasTitle && govDash.hasCarry, true, '家族辦公室幕僚分頁應顯示破億高資產治理儀表板與 Carry 分成比例');
      await cdp.click('[data-close="wealth"]');
      await sleep(150);

      // 21c. 開啟時代交易所與創業視窗：驗證 4B 深海羅盤四大賽道訊號與上市公司公開市場交易台（增資／回購／減持）
      await cdp.click('#btn-open-venture');
      await sleep(220);
      const compassSignal = await cdp.eval(`
        return (document.getElementById('venture-modal-body')?.textContent || '').includes('亞特蘭提斯深海羅盤');
      `);
      assert.equal(compassSignal, true, '裝備深海羅盤時交易所應顯示下回合四大賽道漲跌訊號');

      await cdp.click('[data-venture-tab="company"]');
      await sleep(200);
      const ipoDeskBefore = await cdp.eval(`
        return {
          hasOffer: Boolean(document.getElementById('btn-comp-ipo-offer')),
          hasBuyback: Boolean(document.getElementById('btn-comp-ipo-buyback')),
          hasSellStake: Boolean(document.getElementById('btn-comp-ipo-sellstake')),
          equityBefore: window.RebirthLife.getState().run.company?.ownership,
        };
      `);
      assert.equal(ipoDeskBefore.hasOffer && ipoDeskBefore.hasBuyback && ipoDeskBefore.hasSellStake, true, 'IPO 上市企業應呈現增資／回購／減持交易台三鈕');
      await cdp.click('#btn-comp-ipo-sellstake');
      await sleep(200);
      const equityAfter = await cdp.eval(`return window.RebirthLife.getState().run.company?.ownership;`);
      assert.ok(equityAfter < ipoDeskBefore.equityBefore, `點擊高位減持後持股比例應下降（${ipoDeskBefore.equityBefore}% → ${equityAfter}%）`);
      await cdp.click('[data-close="venture"]');
      await sleep(150);

      // 21d. 開啟探險彈窗：驗證 4B 遺物出土「贈予對應傳奇 NPC（艾琳娜・馮）」按鈕並點擊完成結識與好感 +45
      await cdp.click('#btn-open-expedition');
      await sleep(260);
      const hasGiftBtn = await cdp.eval(`
        return Boolean(document.querySelector('#expedition-modal-body [data-decide-relic="relic_loulan_astrolabe"][data-decision="gift_npc"]'));
      `);
      assert.equal(hasGiftBtn, true, '遺物出土視窗應顯示贈予對應傳奇 NPC 按鈕');
      await cdp.click('#expedition-modal-body [data-decide-relic="relic_loulan_astrolabe"][data-decision="gift_npc"]');
      await sleep(220);
      const elenaAfter = await cdp.eval(`
        const ns = window.RebirthLife.getState().run.npcState?.apex_elena_von;
        return { met: Boolean(ns?.met), aff: Number(ns?.affection) || 0 };
      `);
      assert.equal(elenaAfter.met, true, '贈予樓蘭星盤後應直接結識艾琳娜・馮');
      assert.ok(elenaAfter.aff >= 45, `贈予樓蘭星盤後艾琳娜・馮好感應至少達 45（實際 ${elenaAfter.aff}）`);
      await cdp.click('[data-close="expedition"]');
      await sleep(140);

      // 21e. 50+ 歲傳世藍圖終極代表作立項／背包渲染與智慧巡航「小事件自動選安全項」實機驗證
      await cdp.eval(`
        const st = window.RebirthLife.getState();
        st.run.age = 52;
        st.run.skills.study = 72;
        st.run.money = Math.max(st.run.money, 50000000);
        st.run.health = 90;
        st.run.energy = 90;
        st.run.mood = 85;
        localStorage.setItem('rebirth_run_v1', JSON.stringify(st.run));
      `);
      await cdp.click('[data-object="desk"]');
      await sleep(240);
      const bpLegacyReady = await cdp.eval(`
        const btnStart = document.querySelector('[data-start-legacy-bp="legacy_bp_academy"]');
        const chkSafe = document.getElementById('chk-auto-safe-minor');
        return {
          hasStartBtn: Boolean(btnStart && !btnStart.disabled),
          hasChkSafe: Boolean(chkSafe && !chkSafe.disabled),
        };
      `);
      assert.equal(bpLegacyReady.hasStartBtn, true, '滿 50 歲後時間背包應呈現傳世藍圖立項按鈕');
      assert.equal(bpLegacyReady.hasChkSafe, true, '智慧巡航應提供已解鎖的小事件自動選安全項勾選框');

      await cdp.click('[data-start-legacy-bp="legacy_bp_academy"]');
      await sleep(220);
      await cdp.click('#chk-auto-safe-minor');
      await sleep(150);
      const afterLegacyAndCruise = await cdp.eval(`
        const st = window.RebirthLife.getState();
        const paletteBp = document.querySelector('#block-palette .palette-item[data-id="legacy_bp_academy"]');
        window.RebirthLife.actions.clearNonMandatory();
        const placedBp = window.RebirthLife.actions.placeBlock({ activityId: 'legacy_bp_academy', isNpcBlock: false, r: 0, c: 0, rotation: 0 });
        const cruiseRes = window.RebirthLife.actions.fastForwardTurns(2);
        return {
          hasPaletteBp: Boolean(paletteBp),
          placedBpOk: Boolean(placedBp?.ok),
          autoSafeEnabled: Boolean(st.meta.uiPrefs?.autoSafeMinorEvents),
          cruiseOk: Boolean(cruiseRes?.ok),
          turnsAdvanced: Number(cruiseRes?.turnsAdvanced) || 0,
        };
      `);
      assert.equal(afterLegacyAndCruise.hasPaletteBp, true, '傳世藍圖立項後應立即出現在可用方塊列');
      assert.equal(afterLegacyAndCruise.placedBpOk, true, '傳世藍圖異形方塊應可順利排入時間背包');
      assert.equal(afterLegacyAndCruise.autoSafeEnabled, true, '勾選小事件自動選安全項應同步寫入 uiPrefs');
      assert.equal(afterLegacyAndCruise.cruiseOk && afterLegacyAndCruise.turnsAdvanced >= 1, true, '智慧巡航應能正常推進回合');
      await cdp.click('[data-close="backpack"]');
      await sleep(140);

      cdp.assertZeroErrors('Suite 21');
    });

    /* -------------------------------------------------------------- */
    /* Suite 22：4 位核心 NPC 命運死劫救援線實機驗證（已故灰階／預警／星圖） */
    /* -------------------------------------------------------------- */
    await runStep('22. 核心 NPC 命運死劫救援線：已故灰階悼念卡、二周目預警橫幅、逆命羈絆、背包封鎖與觀測者救援星圖', async () => {
      await cdp.eval(`
        const run = JSON.parse(localStorage.getItem('rebirth_run_v1') || '{}');
        const meta = JSON.parse(localStorage.getItem('rebirth_meta_v1') || '{}');
        run.age = 30;
        run.stage = 'adult';
        run.npcState = run.npcState || {};
        run.npcCrises = {
          triggeredIds: ['npc_crisis_linche_26', 'npc_crisis_su_yingxue_38'],
          warnedIds: [],
          rescuedIds: ['npc_crisis_su_yingxue_38'],
          deceasedIds: ['golden_npc_linche'],
        };
        run.npcState.golden_npc_linche = {
          ...(run.npcState.golden_npc_linche || {}),
          met: true,
          affection: 82,
          deceased: true,
          deceasedAge: 26,
          deceasedReason: '26 歲深秋暴雨夜於老城失聯離世，成為這輩子再也填不上的留白',
          relationship: 'deceased',
        };
        run.npcState.golden_npc_rachel = {
          ...(run.npcState.golden_npc_rachel || {}),
          met: true,
          affection: 55,
          deceased: false,
          relationship: 'friend',
        };
        run.npcState.apex_su_yingxue = {
          ...(run.npcState.apex_su_yingxue || {}),
          met: true,
          affection: 88,
          deceased: false,
          rescuedFromCrisis: true,
          relationship: 'friend',
        };
        meta.runCount = Math.max(2, Number(meta.runCount) || 2);
        meta.knownNpcCrises = Array.from(new Set([...(meta.knownNpcCrises || []), 'npc_crisis_linche_26', 'npc_crisis_rachel_32', 'npc_crisis_su_yingxue_38']));
        meta.rescuedNpcCrises = Array.from(new Set([...(meta.rescuedNpcCrises || []), 'npc_crisis_su_yingxue_38']));
        localStorage.setItem('rebirth_run_v1', JSON.stringify(run));
        localStorage.setItem('rebirth_meta_v1', JSON.stringify(meta));
      `);
      await cdp.navigate(`${srv.baseUrl}/index.html`);
      await sleep(260);

      // 22a. 聯絡簿驗證：林澈已故灰階悼念卡（0 互動鈕）、黃詠詩 32 歲死劫預警橫幅、蘇映雪逆命羈絆徽章
      await cdp.click('[data-object="phone"]');
      await sleep(240);
      const phoneCrisisCheck = await cdp.eval(`
        const cards = Array.from(document.querySelectorAll('#phone-content .npc-card'));
        const findCard = (nameSub) => cards.find((c) => (c.querySelector('.npc-card__name')?.textContent || '').includes(nameSub)) || null;
        const linche = findCard('林澈');
        const rachel = findCard('黃詠詩');
        const su = findCard('蘇映雪');
        return {
          lincheDeceased: linche?.getAttribute('data-deceased') === 'true',
          lincheHasMemorial: Boolean(linche?.querySelector('.npc-deceased-memorial')),
          lincheActionBtns: linche ? linche.querySelectorAll('button').length : -1,
          rachelHasWarnBadge: Boolean(rachel?.querySelector('.crisis-warn-badge')),
          rachelHasWarnBanner: Boolean(rachel?.querySelector('.npc-crisis-banner')),
          suHasRescuedBadge: Boolean(su?.querySelector('.rescued-badge')),
        };
      `);
      assert.equal(phoneCrisisCheck.lincheDeceased && phoneCrisisCheck.lincheHasMemorial, true, `林澈聯絡簿應顯示已故灰階與悼念區塊：${JSON.stringify(phoneCrisisCheck)}`);
      assert.equal(phoneCrisisCheck.lincheActionBtns, 0, '已故 NPC 聯絡簿卡片不可殘留任何互動或借詞條按鈕');
      assert.equal(phoneCrisisCheck.rachelHasWarnBadge && phoneCrisisCheck.rachelHasWarnBanner, true, '30 歲二周目應在黃詠詩卡片顯示 32 歲死劫預警徽章與橫幅');
      assert.equal(phoneCrisisCheck.suHasRescuedBadge, true, '已救回的蘇映雪應顯示逆命羈絆金色徽章');
      await cdp.click('[data-close="phone"]');
      await sleep(140);

      // 22b. 時間背包驗證：已故的林澈不可出現在 NPC 陪伴調色盤，且呼叫 placeBlock 應被引擎拒絕
      await cdp.click('[data-object="desk"]');
      await sleep(220);
      const bpDeceasedCheck = await cdp.eval(`
        const lincheInPalette = Boolean(document.querySelector('#backpack-npc-list .palette-item[data-kind="npc"][data-id="golden_npc_linche"]'));
        const rachelInPalette = Boolean(document.querySelector('#backpack-npc-list .palette-item[data-kind="npc"][data-id="golden_npc_rachel"]'));
        const tryPlace = window.RebirthLife.actions.placeBlock({ npcId: 'golden_npc_linche', isNpcBlock: true, r: 0, c: 0, rotation: 0 });
        return { lincheInPalette, rachelInPalette, tryPlaceOk: Boolean(tryPlace?.ok) };
      `);
      assert.equal(bpDeceasedCheck.lincheInPalette, false, '已故 NPC 林澈不可出現在時間背包調色盤');
      assert.equal(bpDeceasedCheck.rachelInPalette, true, '存活且已結識的黃詠詩應正常出現在調色盤');
      assert.equal(bpDeceasedCheck.tryPlaceOk, false, '直接呼叫 placeBlock 擺放已故 NPC 必須被封鎖');
      await cdp.click('[data-close="backpack"]');
      await sleep(140);

      // 22c. 觀測者記憶室驗證：星圖應呈現「核心 NPC 命運死劫救援錄」4 位角色節點
      await cdp.click('#btn-open-observer');
      await sleep(220);
      const obsCheck = await cdp.eval(`
        const txt = document.getElementById('observer-content')?.textContent || '';
        return {
          hasSection: txt.includes('核心 NPC 命運死劫救援錄'),
          hasAllFour: txt.includes('林澈') && txt.includes('黃詠詩') && txt.includes('蘇映雪') && txt.includes('陳醫生'),
        };
      `);
      assert.equal(obsCheck.hasSection && obsCheck.hasAllFour, true, `觀測者記憶室應顯示 4 位核心 NPC 死劫救援錄：${JSON.stringify(obsCheck)}`);
      await cdp.click('[data-close="observer"]');
      await sleep(140);

      cdp.assertZeroErrors('Suite 22');
    });

    /* -------------------------------------------------------------- */
    /* Suite 23：社群 Mod 管理、官方示範 Mod 與視覺化創作工坊實機驗收    */
    /* -------------------------------------------------------------- */
    await runStep('23. 社群 Mod 系統：官方示範 Mod 一鍵熱載入、視覺化表單創作新角色／奢侈品、聯絡簿與奢華館生效及停用安全降級', async () => {
      // 23a. 點擊頂部「🧩 Mod」開啟工坊並一鍵載入官方示範 Mod
      await cdp.click('#btn-open-mods');
      await sleep(220);
      await cdp.click('#btn-mod-install-demo');
      await sleep(320);
      const afterDemo = await cdp.eval(`
        const badgeTxt = document.getElementById('btn-open-mods')?.textContent || '';
        const summary = window.RebirthLife.actions.getModSummary();
        return { badgeTxt, activeCount: summary.activeCount, counts: summary.counts };
      `);
      assert.equal(afterDemo.activeCount, 1, '載入官方示範 Mod 後應啟用 1 個 Mod');
      assert.ok(afterDemo.badgeTxt.includes('(1)'), `頂部 Mod 按鈕應顯示 (1) 徽章（實際：${afterDemo.badgeTxt}）`);
      assert.deepEqual(afterDemo.counts, { npcs: 1, traits: 1, events: 1, luxuries: 1 }, '官方示範 Mod 應注入 4 大類各 1 項');

      // 23b. 切換到「🎨 視覺化創作工坊」，透過表單新建 1 個自創 Mod（含 1 位角色與 1 件奢侈品）並儲存套用
      await cdp.click('#btn-mod-create-new');
      await sleep(180);
      await cdp.eval(`
        document.getElementById('mod-meta-id').value = 'e2e_creator_pack';
        document.getElementById('mod-meta-name').value = 'E2E 玩家自創包';
        document.getElementById('f-npc-name').value = '林青禾';
        document.getElementById('f-npc-work').value = '獨立遊戲製作人';
        document.getElementById('f-npc-age').value = '18';
        document.getElementById('f-npc-desc').value = '透過視覺化表單新建的測試角色';
      `);
      await cdp.click('#btn-mod-commit-npc');
      await sleep(160);
      await cdp.click('[data-ed-sub="luxuries"]');
      await sleep(160);
      await cdp.eval(`
        document.getElementById('f-lux-name').value = '星港私人天文台';
        document.getElementById('f-lux-cost').value = '60000000';
        document.getElementById('f-lux-desc').value = '架設於海崖之巔的私人星象觀測圓頂。';
      `);
      await cdp.click('#btn-mod-commit-lux');
      await sleep(160);
      await cdp.click('#btn-mod-save-apply');
      await sleep(320);

      const afterCustom = await cdp.eval(`
        const summary = window.RebirthLife.actions.getModSummary();
        return { activeCount: summary.activeCount, npcs: summary.counts.npcs, luxuries: summary.counts.luxuries };
      `);
      assert.equal(afterCustom.activeCount, 2, '儲存自創 Mod 後應同時啟用 2 個 Mod');
      assert.equal(afterCustom.npcs, 2, '自創角色「林青禾」與官方示範「沈知微」應共 2 位');
      assert.equal(afterCustom.luxuries, 2, '應共注入 2 件 Mod 奢侈品');
      await cdp.click('[data-close="mods"]');
      await sleep(160);

      // 23c. 開啟聯絡簿驗證「🧩 Mod 圈」分頁出現「沈知微」與「林青禾」，且立繪 0 破圖
      await cdp.click('[data-object="phone"]');
      await sleep(240);
      const phoneModCheck = await cdp.eval(`
        const tab = document.querySelector('[data-phone-cohort="cohort_community_mods"]');
        if (tab) tab.click();
        return Boolean(tab);
      `);
      assert.equal(phoneModCheck, true, '聯絡簿應動態出現「🧩 Mod 圈」生活圈分頁');
      await sleep(200);
      const phoneModCards = await cdp.eval(`
        const txt = document.getElementById('phone-content')?.textContent || '';
        const imgs = Array.from(document.querySelectorAll('#phone-content .npc-card__portrait'));
        const broken = imgs.filter((i) => !i.complete || i.naturalWidth === 0).length;
        return { hasShen: txt.includes('沈知微'), hasLin: txt.includes('林青禾'), imgCount: imgs.length, broken };
      `);
      assert.equal(phoneModCards.hasShen && phoneModCards.hasLin, true, `聯絡簿 Mod 圈應呈現沈知微與林青禾：${JSON.stringify(phoneModCards)}`);
      assert.equal(phoneModCards.broken, 0, 'Mod 角色立繪不可出現任何破圖');
      await cdp.click('[data-close="phone"]');
      await sleep(140);

      // 23d. 開啟奢華館驗證「京都百年古茶園私邸」與「星港私人天文台」皆已上架
      await cdp.click('#btn-open-wealth');
      await sleep(220);
      await cdp.click('[data-wealth-tab="luxury"]');
      await sleep(220);
      const luxModCheck = await cdp.eval(`
        const txt = document.getElementById('wealth-content')?.textContent || '';
        return { hasKyoto: txt.includes('京都百年古茶園私邸'), hasObs: txt.includes('星港私人天文台') };
      `);
      assert.equal(luxModCheck.hasKyoto && luxModCheck.hasObs, true, `奢華館應上架 2 件 Mod 奢侈品：${JSON.stringify(luxModCheck)}`);
      await cdp.click('[data-close="wealth"]');
      await sleep(140);

      // 23e. 刪除兩個測試 Mod，確認即時安全降級回無印 0 Mod 狀態且零報錯
      await cdp.eval(`
        await window.RebirthLife.actions.deleteMod('demo_cyber_tea_house');
        await window.RebirthLife.actions.deleteMod('e2e_creator_pack');
      `);
      await sleep(220);
      const afterClean = await cdp.eval(`
        const summary = window.RebirthLife.actions.getModSummary();
        return { activeCount: summary.activeCount, installedLen: summary.installed.length };
      `);
      assert.equal(afterClean.activeCount === 0 && afterClean.installedLen === 0, true, '刪除測試 Mod 後應乾淨還原為 0 Mod 狀態');

      cdp.assertZeroErrors('Suite 23');
    });

    /* -------------------------------------------------------------- */
    /* Suite 24：全面體驗升級實機驗收（首頁／創角必填／真房間漫步／DnD）   */
    /* -------------------------------------------------------------- */
    await runStep('24. 體驗全面升級：Title 首頁、強制熱愛／排斥創角、真房間熱區與主角漫步、分類背包＋Pointer DnD、手把手教學與 NPC 登場卡', async () => {
      // 24a. 開啟首頁 Title Screen
      await cdp.click('#btn-open-title');
      await sleep(220);
      const titleCheck = await cdp.eval(`
        const scr = document.getElementById('title-screen');
        return {
          visible: Boolean(scr && !scr.hidden),
          hasNew: Boolean(document.getElementById('btn-title-new')),
          hasLoad: Boolean(document.getElementById('btn-title-load')),
          hasGallery: Boolean(document.getElementById('btn-title-gallery')),
        };
      `);
      assert.equal(titleCheck.visible && titleCheck.hasNew && titleCheck.hasLoad && titleCheck.hasGallery, true, '點擊首頁鈕應開啟全螢幕 Title Screen 與主選單按鈕');
      await cdp.screenshot('34_batch_i_title_screen.png');

      // 24b. 點「開始新人生」→ 驗證世界觀簡介、性別切換、以及「不可只選喜愛不選抗拒」
      await cdp.click('#btn-title-new');
      await sleep(240);
      // 五幕重生開場序章：Scene 1 病床彌留
      const scene1 = await cdp.eval(`
        const body = document.getElementById('onboarding-modal-body');
        return {
          title: document.getElementById('onboarding-title')?.textContent || '',
          step0: Boolean(body.querySelector('[data-prologue-step="0"]')),
          hasSkip: Boolean(body.querySelector('#btn-prologue-skip')),
          text: body.textContent || '',
        };
      `);
      assert.equal(scene1.step0 && scene1.hasSkip, true, '新遊戲應先呈現第 1 幕「病床彌留」重生序章並附跳過鈕');
      assert.ok(scene1.text.includes('遺憾') && scene1.text.includes('重來'), '第 1 幕應交代庸碌一生病床彌留與遺憾');
      await cdp.screenshot('35_batch_i_new_game_intro.png');

      // Scene 2 睜眼照鏡子選性別與名字
      await cdp.click('#btn-prologue-next');
      await sleep(160);
      const scene2 = await cdp.eval(`
        const body = document.getElementById('onboarding-modal-body');
        return {
          step1: Boolean(body.querySelector('[data-prologue-step="1"]')),
          hasMirrorImg: Boolean(body.querySelector('.prologue-mirror-img')),
          hasGenderBtns: body.querySelectorAll('[data-onboard-gender]').length === 3,
          hasNameInput: Boolean(body.querySelector('#input-player-name')),
        };
      `);
      assert.equal(scene2.step1 && scene2.hasMirrorImg && scene2.hasGenderBtns && scene2.hasNameInput, true, '第 2 幕應在鏡子前選擇性別與名字');
      await cdp.click('[data-onboard-gender="female"]');
      await sleep(120);

      // Scene 3 看日曆與童年房間確認重生
      await cdp.click('#btn-prologue-next');
      await sleep(160);
      const scene3 = await cdp.eval(`
        const body = document.getElementById('onboarding-modal-body');
        return {
          step2: Boolean(body.querySelector('[data-prologue-step="2"]')),
          hasRoomImg: Boolean(body.querySelector('.prologue-room-img')),
          mentionsRebirth: (body.textContent || '').includes('重生'),
        };
      `);
      assert.equal(scene3.step2 && scene3.hasRoomImg && scene3.mentionsRebirth, true, '第 3 幕應透過舊日曆與童年房間確認自己重生');

      // Scene 4 痛定思痛選最熱愛與最抗拒（未選滿前禁下一步）
      await cdp.click('#btn-prologue-next');
      await sleep(160);
      const scene4Init = await cdp.eval(`
        const body = document.getElementById('onboarding-modal-body');
        return {
          step3: Boolean(body.querySelector('[data-prologue-step="3"]')),
          nextDisabled: Boolean(document.getElementById('btn-prologue-next')?.disabled),
        };
      `);
      assert.equal(scene4Init.step3 && scene4Init.nextDisabled, true, '第 4 幕未選滿熱愛與抗拒前不可前往下一幕');
      await cdp.click('[data-onboard-love="study"]');
      await sleep(120);
      const onlyLoveState = await cdp.eval(`
        return {
          disabled: Boolean(document.getElementById('btn-prologue-next')?.disabled),
          hasWarn: Boolean(document.querySelector('#onboarding-modal-body .onboard-pref-warn')),
        };
      `);
      assert.equal(onlyLoveState.disabled && onlyLoveState.hasWarn, true, '只選喜愛未選抗拒時必須禁止前進並顯示警示');
      await cdp.click('[data-onboard-dislike="work"]');
      await sleep(120);
      const bothReady = await cdp.eval(`return !document.getElementById('btn-prologue-next')?.disabled;`);
      assert.equal(bothReady, true, '同時選好熱愛與排斥後應解鎖下一步');

      // Scene 5 父母離婚記憶選模式 + 模糊致富記憶碎片 → 踏入 6 歲新人生
      await cdp.click('#btn-prologue-next');
      await sleep(160);
      const scene5 = await cdp.eval(`
        const body = document.getElementById('onboarding-modal-body');
        return {
          step4: Boolean(body.querySelector('[data-prologue-step="4"]')),
          modeCards: body.querySelectorAll('[data-prologue-mode]').length,
          frags: body.querySelectorAll('.prologue-frag-chip').length,
          saveEnabled: !document.getElementById('btn-onboard-save')?.disabled,
        };
      `);
      assert.equal(scene5.step4 && scene5.modeCards === 2 && scene5.frags >= 3 && scene5.saveEnabled, true, '第 5 幕應呈現父母離婚模式選擇與模糊致富碎片字');

      await cdp.click('#btn-onboard-save');
      await sleep(280);
      const afterNewGame = await cdp.eval(`
        const st = window.RebirthLife.getState();
        const playerLayer = document.getElementById('room-player-layer');
        const goalNote = document.getElementById('room-goal-note');
        const tut = document.getElementById('tutorial-guide-float');
        const titleScr = document.getElementById('title-screen');
        const metCount = Object.values(st.run.npcState || {}).filter((n) => n && n.met).length;
        return {
          titleHidden: Boolean(titleScr && titleScr.hidden),
          age: st.run.age,
          love: st.run.preferences?.love,
          dislike: st.run.preferences?.dislike,
          metCount,
          hasPlayerLayer: Boolean(playerLayer) && !playerLayer.querySelector('.room-player-actor'),
          hasGoalNote: Boolean(goalNote && !goalNote.hidden),
          hasTut: Boolean(tut && !tut.hidden && tut.classList.contains('is-backpack-board')),
        };
      `);
      assert.equal(afterNewGame.titleHidden, true, '踏入新人生後應關閉首頁');
      assert.equal(afterNewGame.age, 6, '新人生應從 6 歲開始');
      assert.equal(afterNewGame.metCount, 0, '第 1 回合（6 歲）應專注活動方塊，尚未認識親友');
      assert.equal(afterNewGame.love === 'study' && afterNewGame.dislike === 'work', true, '新人生應正確保存熱愛與排斥');
      assert.equal(afterNewGame.hasPlayerLayer, true, '房間主角漫步已停用：應保留 #room-player-layer 容器但不渲染走動小人');
      assert.equal(afterNewGame.hasGoalNote, true, '房間內應顯示當前階段小目標便條');
      assert.equal(afterNewGame.hasTut, true, '新人生應自動展開第 1 回合手把手動作教學');
      await cdp.screenshot('39_batch_i_real_room_hotspots.png');

      // 24c. 透過手把手教學按鈕打開書檯 → 驗證教學浮卡持續可見（頂部精簡條）、2 欄卡片＋↻ 原地旋轉、右欄即時結算與真實 Pointer Drag & Drop
      await cdp.click('#btn-tut-cta');
      await sleep(240);
      await cdp.screenshot('36_batch_i_backpack_categories.png');
      const bpUpgradeCheck = await cdp.eval(`
        const floatEl = document.getElementById('tutorial-guide-float');
        const panelCount = document.querySelectorAll('#block-palette .palette-cat-panel').length;
        const grid2Count = document.querySelectorAll('#block-palette .palette-grid-2col').length;
        const rotBtnCount = document.querySelectorAll('#block-palette .palette-item [data-rot-btn]').length;
        const chipBg =
          document.querySelector('#block-palette [data-cat-panel="study_work"] .palette-cat-panel__chip')?.style.background || '';
        const npcPanel = document.getElementById('backpack-npc-panel');
        const deltaCount = document.querySelectorAll('#backpack-vitals-bar .bp-delta').length;
        const hintCount = document.querySelectorAll('#backpack-vitals-bar .resource-row__hint').length;
        const gainPillCount = document.querySelectorAll('#backpack-summary .bp-gain-pill').length;
        const catBtns = document.querySelectorAll('#palette-cat-tabs [data-bp-cat]').length;
        const effectsCount = document.querySelectorAll('#block-palette .palette-item__effect').length;
        const colorTagsCount = document.querySelectorAll('#modal-backpack .port-tag--art, #modal-backpack .port-tag--study_work, #modal-backpack .port-tag--social, #modal-backpack .port-tag--invest_home, #modal-backpack .port-tag--omni').length;
        return {
          floatVisible: Boolean(floatEl && !floatEl.hidden),
          isBackpackBoard: Boolean(floatEl?.classList.contains('is-backpack-board')),
          floatText: floatEl?.textContent || '',
          panelCount,
          grid2Count,
          rotBtnCount,
          hasChipShort: Boolean(document.querySelector('#block-palette .palette-cat-panel__short')),
          chipBg,
          hasNpcPanel: Boolean(npcPanel),
          deltaCount,
          hintCount,
          gainPillCount,
          catBtns,
          effectsCount,
          colorTagsCount,
        };
      `);
      assert.equal(bpUpgradeCheck.colorTagsCount, 0, `6 歲（未滿 13 歲）不應顯示偏好色系標籤（實際 ${bpUpgradeCheck.colorTagsCount}）`);
      assert.equal(
        bpUpgradeCheck.floatVisible && bpUpgradeCheck.isBackpackBoard && bpUpgradeCheck.floatText.includes('1. 甚麼是「時間背包」？'),
        true,
        `打開書檯後應彈出置中 6 頁時間背包教學資訊板（第 1 頁，實際：${bpUpgradeCheck.floatText}）`
      );
      const spotlightCheck = await cdp.eval(`
        const layer = document.getElementById('tutorial-spotlight-layer');
        return { hidden: !layer || Boolean(layer.hidden) };
      `);
      assert.equal(spotlightCheck.hidden, true, '置中資訊板教學模式應維持對位遮罩隱藏');
      // 逐頁點擊「下一步 →」驗證第 2～6 頁教學文案，最後點「✓ 開始排程」收起資訊板
      const expectedBoardTitles = [
        '2. 甚麼是「固定責任方塊」？',
        '3. 如何移動、放入與旋轉方塊？',
        '4. 選擇活動與上方 4 維即時變化',
        '5. 精力、心態、健康過低的後果',
        '6. 休息與娛樂活動的重要性',
      ];
      for (const expectedTitle of expectedBoardTitles) {
        await cdp.click('#btn-tut-next');
        await sleep(90);
        const pageTxt = await cdp.eval(`return document.getElementById('tutorial-guide-float')?.textContent || '';`);
        assert.ok(pageTxt.includes(expectedTitle), `教學資訊板應切換至「${expectedTitle}」，實際：${pageTxt}`);
      }
      await cdp.click('#btn-tut-finish');
      await sleep(120);
      const tutBoardClosed = await cdp.eval(`return Boolean(document.getElementById('tutorial-guide-float')?.hidden);`);
      assert.equal(tutBoardClosed, true, '點擊「✓ 開始排程」後應收起中央教學資訊板');
      assert.ok(bpUpgradeCheck.panelCount >= 3, `左側應以緊湊分類面板列出已解鎖活動方塊（實際 ${bpUpgradeCheck.panelCount}）`);
      assert.ok(bpUpgradeCheck.grid2Count >= 3, `左側方塊應以緊湊 2 欄格排列（實際 ${bpUpgradeCheck.grid2Count}）`);
      assert.ok(bpUpgradeCheck.rotBtnCount >= 3, `可旋轉方塊卡片應內建 ↻ 原地旋轉按鈕（實際 ${bpUpgradeCheck.rotBtnCount}）`);
      assert.equal(bpUpgradeCheck.hasChipShort, true, '每個分類標題列應內嵌精簡用途短標');
      assert.equal(
        /rgb\(59,\s*130,\s*246\)/.test(bpUpgradeCheck.chipBg),
        true,
        `同分類方塊應與插頭同色（學習職場＝藍色插頭，實際色塊 ${bpUpgradeCheck.chipBg}）`
      );
      assert.equal(bpUpgradeCheck.hasNpcPanel, true, '右側應為獨立的親友方塊與詞條專區');
      assert.equal(bpUpgradeCheck.deltaCount, 4, `中欄上方狀態列應顯示 4 維淨變化標籤（實際 ${bpUpgradeCheck.deltaCount}）`);
      assert.equal(bpUpgradeCheck.hintCount, 4, `中欄上方 4 個數值應各附極短白話副標（實際 ${bpUpgradeCheck.hintCount}）`);
      assert.ok(bpUpgradeCheck.gainPillCount >= 1, `中欄下方應顯示本回預期收穫膠囊（實際 ${bpUpgradeCheck.gainPillCount}）`);
      assert.equal(bpUpgradeCheck.catBtns, 5, '左側活動調盤應提供 5 個分類膠囊（親友已獨立至右欄）');
      assert.ok(bpUpgradeCheck.effectsCount >= 3, '方塊卡片應顯示白話收益標籤');

      // Mouse over 方塊即顯示屬性卡（名稱／分類／佔格／花費／效果／插頭）
      const hoverCard = await cdp.eval(`
        const item = document.querySelector('#block-palette .palette-item[data-hover-name]');
        if (!item) return { ok: false };
        const rect = item.getBoundingClientRect();
        item.dispatchEvent(new PointerEvent('pointerenter', { bubbles: false, clientX: rect.left + 8, clientY: rect.top + 8 }));
        const card = document.getElementById('palette-hover-card');
        return {
          ok: Boolean(card && !card.hidden),
          text: card?.textContent || '',
          expected: item.dataset.hoverName || '',
        };
      `);
      assert.equal(hoverCard.ok, true, '滑鼠移到方塊上應顯示該方塊的屬性浮卡');
      assert.ok(hoverCard.text.includes(hoverCard.expected), `屬性浮卡應顯示方塊名稱（預期含「${hoverCard.expected}」）`);

      // 右鍵旋轉強制方塊應可自由調整角度
      const mandTutUnlock = await cdp.eval(`
        const st = window.RebirthLife.getState();
        const school = (st.run.backpack?.placedBlocks || []).find((b) => b && b.isMandatory && b.activityId === 'mandatory_school_class');
        const initRot = school ? Number(school.rotation || 0) : -1;
        const inner = document.querySelector('#block-layer .block-piece__inner[data-mandatory="true"]');
        if (!school || !inner) return { ok: false, initRot };
        inner.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
        const afterRot = Number(school.rotation || 0);
        return {
          ok: afterRot !== initRot,
          initRot,
          afterRot,
        };
      `);
      assert.notEqual(mandTutUnlock.initRot, 0, `上課強制方塊預設不應以 rotation=0 讓上插頭頂牆（實際 rotation=${mandTutUnlock.initRot}）`);
      assert.equal(mandTutUnlock.ok, true, `右鍵旋轉強制方塊應成功轉動（實際：${JSON.stringify(mandTutUnlock)}）`);

      // 切換到「⭐ 推薦」分類：先點卡片右上角 ↻ 原地旋轉 90°，再以 Pointer Events Drag & Drop 拖入空格並驗證旋轉朝向保留
      await cdp.click('#palette-cat-tabs [data-bp-cat="recommended"]');
      await sleep(180);
      const dndRes = await cdp.eval(`
        const stBefore = window.RebirthLife.getState();
        const beforeCount = (stBefore.run.backpack?.placedBlocks || []).length;
        const item = document.querySelector('#block-palette .palette-item[data-kind="activity"]');
        const rotBtn = item?.querySelector('[data-rot-btn]');
        const grid = document.getElementById('backpack-grid');
        if (!item || !rotBtn || !grid) return { ok: false, reason: 'missing dom' };
        rotBtn.click();
        const rotAfterClick = Number(item.dataset.rot || 0);
        const iRect = item.getBoundingClientRect();
        const gRect = grid.getBoundingClientRect();
        const targetX = gRect.left + gRect.width * 0.85;
        const targetY = gRect.top + gRect.height * 0.85;
        item.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: iRect.left + 10, clientY: iRect.top + 10 }));
        window.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: targetX, clientY: targetY }));
        window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientX: targetX, clientY: targetY }));
        const placedNow = window.RebirthLife.getState().run.backpack?.placedBlocks || [];
        const afterCount = placedNow.length;
        const lastPlaced = placedNow[placedNow.length - 1];
        return {
          ok: afterCount > beforeCount,
          rotAfterClick,
          placedRot: lastPlaced ? Number(lastPlaced.rotation || 0) : -1,
          beforeCount,
          afterCount,
        };
      `);
      assert.equal(dndRes.rotAfterClick, 1, `點擊卡片內 ↻ 後卡片角度應變為 1（90°），實際 ${dndRes.rotAfterClick}`);
      assert.equal(dndRes.ok, true, `Pointer Events Drag & Drop 應成功將方塊拖入背包：${JSON.stringify(dndRes)}`);
      assert.equal(dndRes.placedRot, 1, `卡片內 ↻ 旋轉後直接拖入棋盤應保留旋轉朝向（預期 1，實際 ${dndRes.placedRot}）`);

      // 強制方塊拖離網格放手仍不可被移除（僅能花錢外判免除）
      const mandatoryCheck = await cdp.eval(`
        const inner = document.querySelector('#block-layer .block-piece__inner[data-mandatory="true"]');
        if (!inner) return { found: false };
        const grid = document.getElementById('backpack-grid');
        const before = (window.RebirthLife.getState().run.backpack?.placedBlocks || []).length;
        const r = inner.getBoundingClientRect();
        const gRect = grid.getBoundingClientRect();
        inner.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: r.left + 4, clientY: r.top + 4 }));
        window.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: gRect.right + 260, clientY: gRect.bottom + 260 }));
        window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientX: gRect.right + 260, clientY: gRect.bottom + 260 }));
        const after = (window.RebirthLife.getState().run.backpack?.placedBlocks || []).length;
        return { found: true, before, after };
      `);
      assert.equal(
        mandatoryCheck.found && mandatoryCheck.after === mandatoryCheck.before,
        true,
        `強制方塊拖離網格放手不可被移除（實際 ${mandatoryCheck.before} → ${mandatoryCheck.after}）`
      );

      // 24d. 關閉極速結算並執行第 1 回合 → 刮卡 → 驗證「逐個方塊結算動畫」彈出、可跳過並繼續
      await cdp.eval(`
        const st = window.RebirthLife.getState();
        if (st.meta?.uiPrefs) st.meta.uiPrefs.quickResolve = false;
      `);
      await cdp.click('#btn-confirm-backpack');
      await sleep(260);
      // 刮開第一張刮刮卡（驗證銀箔塗層渲染、手指/滑鼠來回刮開特效與單格鎖定防連點）
      const scratched = await cdp.eval(`
        const tipEl = document.getElementById('context-tip-float');
        const hasInfoTip = Boolean(tipEl && !tipEl.hidden && tipEl.classList.contains('is-info-board'));
        const foils = document.querySelectorAll('#scratch-grid .scratch-cell__foil').length;
        const cell = document.querySelector('#scratch-grid .scratch-cell:not([disabled])');
        if (cell && foils > 0) {
          const r = cell.getBoundingClientRect();
          cell.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: r.left + 8, clientY: r.top + 8 }));
          const lockedAfterDown = document.querySelectorAll('#scratch-grid .scratch-cell.is-locked:disabled').length;
          for (let y = 0.2; y <= 0.85; y += 0.2) {
            window.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: r.left + r.width * 0.2, clientY: r.top + r.height * y }));
            window.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: r.left + r.width * 0.85, clientY: r.top + r.height * y }));
          }
          window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientX: r.left + r.width * 0.85, clientY: r.top + r.height * 0.85 }));
          return { mode: 'foil', foils, lockedAfterDown, hasInfoTip };
        }
        const autoBtn = document.getElementById('btn-auto-scratch');
        if (autoBtn && !autoBtn.disabled) { autoBtn.click(); return { mode: 'auto', foils, lockedAfterDown: 0, hasInfoTip }; }
        return { mode: 'none', foils: 0, lockedAfterDown: 0, hasInfoTip: false };
      `);
      assert.equal(scratched.mode, 'foil', `刮刮卡應渲染銀箔塗層並支援拖曳刮開，實際：${JSON.stringify(scratched)}`);
      assert.ok(scratched.foils >= 18, `未使用格位應渲染塗層 Canvas（實際 ${scratched.foils}）`);
      assert.equal(scratched.lockedAfterDown, 19, `開刮首格後其餘 19 格應立即鎖定防多點（實際 ${scratched.lockedAfterDown}）`);
      assert.equal(scratched.hasInfoTip, true, '刮刮卡首次教學亦應以中央資訊板呈現');
      // 等待刮卡結算自動進入「逐個方塊結算動畫」彈窗（最多等 2.5s）
      let settleVisible = false;
      for (let i = 0; i < 20; i++) {
        await sleep(140);
        settleVisible = await cdp.eval(`return Boolean(document.getElementById('modal-turn-settle') && !document.getElementById('modal-turn-settle').hidden);`);
        if (settleVisible) break;
        // 若刮卡需按確認繼續鈕，順手點擊
        await cdp.eval(`
          const okBtn = document.querySelector('#scratch-result button');
          if (okBtn && !okBtn.disabled) okBtn.click();
        `);
      }
      assert.equal(settleVisible, true, '刮卡完成後應彈出「逐個方塊結算動畫」視窗');

      const settleCards = await cdp.eval(`
        return {
          cards: document.querySelectorAll('#turn-settle-list .settle-card').length,
          hasSkip: Boolean(document.getElementById('btn-settle-skip')),
          hasTutBanner: Boolean(document.querySelector('#turn-settle-list .settle-tut-banner')),
        };
      `);
      assert.ok(settleCards.cards >= 2, `逐格結算應列出所有方塊卡片（實際 ${settleCards.cards}）`);
      assert.equal(settleCards.hasSkip, true, '逐格結算應提供可跳過動畫按鈕');
      assert.equal(settleCards.hasTutBanner, true, '第 1 回合逐格結算應內嵌一句話新手引導（熱愛／排斥說明）');
      await cdp.screenshot('37_batch_i_turn_settle.png');

      await cdp.click('#btn-settle-skip');
      await sleep(120);
      await cdp.click('#btn-settle-continue');
      await sleep(260);

      // 若第 1 回合觸發了隨機事件，快速處理掉以推進至 6.5 歲第 2 回合
      for (let guard = 0; guard < 12; guard++) {
        const curAge = await cdp.eval(`return window.RebirthLife.getState().run.age;`);
        if (curAge >= 6.5) break;
        await cdp.eval(`
          const scratchOpen = document.getElementById('modal-scratchcard') && !document.getElementById('modal-scratchcard').hidden;
          if (scratchOpen) {
            const okBtn = document.querySelector('#scratch-result button');
            if (okBtn && !okBtn.disabled) { okBtn.click(); return; }
            const autoBtn = document.getElementById('btn-auto-scratch');
            if (autoBtn && !autoBtn.disabled) { autoBtn.click(); return; }
          }
          const contBtn = document.getElementById('btn-event-continue');
          if (contBtn && !contBtn.hidden && !contBtn.disabled) { contBtn.click(); return; }
          const safeChoice = Array.from(document.querySelectorAll('#event-choices button')).find((b) => !b.disabled && !b.textContent.includes('檢定'))
            || document.querySelector('#event-choices button:not(:disabled)');
          if (safeChoice) safeChoice.click();
        `);
        await sleep(220);
      }

      // 24e. 6.5 歲第 2 回合開始：驗證「🏫 小學同班同學初遇」事件卡彈出，並銜接親友方塊與插頭教學！
      const classmateCheck = await cdp.eval(`
        const st = window.RebirthLife.getState();
        const m = document.getElementById('modal-classmate-intro');
        const txt = document.getElementById('classmate-intro-body')?.textContent || '';
        return {
          age: st.run.age,
          visible: Boolean(m && !m.hidden),
          hasTang: txt.includes('唐子豪'),
          hasLin: txt.includes('林語晨'),
          mentionsPhone: txt.includes('電話簿'),
        };
      `);
      assert.equal(classmateCheck.age, 6.5, `第 2 回合應推進至 6.5 歲（實際 ${classmateCheck.age}）`);
      assert.equal(classmateCheck.visible && classmateCheck.hasTang && classmateCheck.hasLin && classmateCheck.mentionsPhone, true, `6.5 歲應彈出小學同班同學初遇事件並說明可於電話簿聯絡：${JSON.stringify(classmateCheck)}`);
      await cdp.screenshot('38_batch_i_classmate_intro.png');

      await cdp.click('#btn-classmate-intro-ok');
      await sleep(220);
      const tut2Check = await cdp.eval(`
        const tut = document.getElementById('tutorial-guide-float');
        const txt = tut?.textContent || '';
        return { visible: Boolean(tut && !tut.hidden && tut.classList.contains('is-backpack-board')), isCompanion: txt.includes('親友教學') };
      `);
      assert.equal(tut2Check.visible && tut2Check.isCompanion, true, '確認同班同學初遇後應以中央資訊板啟動第 2 回合親友連攜教學');

      await cdp.click('#btn-tut-cta');
      await sleep(240);
      const npcTabCheck = await cdp.eval(`
        const floatEl = document.getElementById('tutorial-guide-float');
        const txt = floatEl?.textContent || '';
        const cards = Array.from(document.querySelectorAll('#backpack-npc-list .bp-npc-card[data-kind="npc"]'));
        const affs = cards.map((c) => Number((c.querySelector('.bp-npc-card__aff-num')?.textContent || '').replace(/[^0-9]/g, ' ').trim().split(/\s+/)[0]) || 0);
        return {
          isBoard: Boolean(floatEl && !floatEl.hidden && floatEl.classList.contains('is-backpack-board')),
          step2Prefs: txt.includes('喜歡的活動') && txt.includes('光橋'),
          npcBtns: cards.length,
          hasAvatar: cards.some((c) => Boolean(c.querySelector('.bp-npc-card__avatar'))),
          hasShape: cards.some((c) => Boolean(c.querySelector('.palette-item__shape'))),
          hasTraitRow: cards.some((c) => Boolean(c.querySelector('.bp-npc-trait'))),
          sortedDesc: affs.every((v, i) => i === 0 || affs[i - 1] >= v),
        };
      `);
      assert.equal(npcTabCheck.isBoard && npcTabCheck.step2Prefs, true, '點擊親友教學按鈕應打開背包並於中央資訊板說明喜好色系相鄰連攜');
      await cdp.click('#btn-tut-finish');
      await sleep(100);
      assert.ok(npcTabCheck.npcBtns >= 2, `右側親友專區應顯示 2 位剛認識的同班同學方塊（實際 ${npcTabCheck.npcBtns}）`);
      assert.equal(
        npcTabCheck.hasAvatar && npcTabCheck.hasShape && npcTabCheck.hasTraitRow && npcTabCheck.sortedDesc,
        true,
        '右側親友卡應有頭像、陪伴方塊縮圖、詞條資訊且依好感由高至低排序'
      );

      // 24g. 輕鬆行程表模式切換、點擊加入活動與親友搭檔、切回經典背包
      await cdp.click('#palette-cat-tabs [data-bp-cat="all"]');
      await sleep(120);
      await cdp.click('#bp-mode-toggle [data-schedule-mode="list"]');
      await sleep(180);
      const listSwitchCheck = await cdp.eval(`
        const modal = document.getElementById('modal-backpack');
        const listView = document.getElementById('backpack-list-view');
        const gridWrap = modal?.querySelector('.grid-wrap');
        return {
          hasClass: Boolean(modal?.classList.contains('is-list-mode')),
          listVisible: Boolean(listView && !listView.hidden),
          gridHidden: Boolean(gridWrap && gridWrap.hidden),
          cardsCount: listView?.querySelectorAll('.bp-list-card').length || 0,
        };
      `);
      assert.equal(listSwitchCheck.hasClass && listSwitchCheck.listVisible && listSwitchCheck.gridHidden, true, `應切換至輕鬆行程表模式並隱藏網格：${JSON.stringify(listSwitchCheck)}`);

      const targetActSel = await cdp.eval(`
        const preferred = document.querySelector('#block-palette .palette-item[data-kind="activity"][data-id="vanilla_act_cafe"]')
          || document.querySelector('#block-palette .palette-item[data-kind="activity"][data-id="vanilla_act_self_study"]')
          || document.querySelector('#block-palette .palette-item[data-kind="activity"]');
        return preferred ? preferred.dataset.id : null;
      `);
      assert.ok(targetActSel, '左欄應有可用活動方塊供輕鬆行程表點擊加入');
      await cdp.click(`#block-palette .palette-item[data-kind="activity"][data-id="${targetActSel}"]`);
      await sleep(180);
      await cdp.click('#backpack-npc-list .bp-npc-card[data-kind="npc"]');
      await sleep(180);

      const listScheduleCheck = await cdp.eval(`
        const ev = window.RebirthLife.actions.evaluateBackpack();
        const cap = window.RebirthLife.actions.getListModeCapacity();
        const chips = document.querySelectorAll('#backpack-list-view .bp-list-comp-chip').length;
        const capTxt = document.querySelector('#backpack-list-view .bp-list-cap__nums')?.textContent || '';
        return { activeLinks: (ev.activeLinks || []).length, usedCells: cap.usedCells, chips, capTxt };
      `);
      assert.ok(listScheduleCheck.usedCells > 0 && listScheduleCheck.activeLinks >= 1 && listScheduleCheck.chips >= 1, `輕鬆行程表點擊活動與親友應正確計格並搭檔連攜：${JSON.stringify(listScheduleCheck)}`);

      await cdp.click('#bp-mode-toggle [data-schedule-mode="backpack"]');
      await sleep(180);
      const backToGridCheck = await cdp.eval(`
        const modal = document.getElementById('modal-backpack');
        const listView = document.getElementById('backpack-list-view');
        const gridWrap = modal?.querySelector('.grid-wrap');
        return {
          hasClass: Boolean(modal?.classList.contains('is-list-mode')),
          listHidden: Boolean(listView && listView.hidden),
          gridVisible: Boolean(gridWrap && !gridWrap.hidden),
        };
      `);
      assert.equal(!backToGridCheck.hasClass && backToGridCheck.listHidden && backToGridCheck.gridVisible, true, `應可切回經典時間背包模式：${JSON.stringify(backToGridCheck)}`);

      await cdp.click('[data-close="backpack"]');
      await sleep(160);

      // 24f. 開啟聯絡簿驗證「🗓️ 即將邂逅生活圈預告」
      await cdp.click('[data-object="phone"]');
      await sleep(220);
      const upcomingCount = await cdp.eval(`return document.querySelectorAll('#phone-content .npc-upcoming-chip').length;`);
      assert.ok(upcomingCount >= 3, `6.5 歲聯絡簿應顯示至少 3 個即將邂逅生活圈預告（實際 ${upcomingCount}）`);
      await cdp.click('[data-close="phone"]');
      await sleep(120);

      cdp.assertZeroErrors('Suite 24');
    });

    /* -------------------------------------------------------------- */
    /* 最終網路狀態總檢（不允許任何非預期 404 / 500）                   */
    /* -------------------------------------------------------------- */
    const unexpectedErrors = srv.requests.filter(
      (r) => r.status !== 200 && !IGNORED_OPTIONAL_404.has(r.url)
    );
    assert.deepEqual(
      unexpectedErrors,
      [],
      `偵測到非預期 HTTP 錯誤請求：${JSON.stringify(unexpectedErrors)}`
    );

    console.log(`\n=== 全部 ${results.length} 項 E2E 測試套件 100% 通過（總請求 ${srv.requests.length} 筆，0 console error，0 異常請求） ===\n`);
    if (SAVE_SCREENSHOTS) {
      console.log(`已儲存執行過程截圖至：${SCREENSHOT_DIR}\n`);
    }
  } finally {
    await cleanup();
    await srv.close();
  }
}

runTests().catch((err) => {
  console.error('\nE2E 測試失敗：', err);
  process.exit(1);
});
