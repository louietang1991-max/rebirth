#!/usr/bin/env node
/**
 * 《人生》(Rebirth Life) 視覺憲法自動檢查腳本（零外部依賴）
 *
 * 用途：確保 css/theme_journal.css 不會偷偷寫死色碼、字級、字族或霓虹發光陰影，
 *       並確保 css/tokens.css 只定義 :root 變數且包含全部必要 Token。
 *
 * 用法：
 *   node tests/check_ui_tokens.mjs
 *
 * 全數合規 → 印出 PASS 並以 exit code 0 結束；有違規 → 逐條列出檔名／行號／內容並 exit 1。
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');

const TOKENS_FILE = path.join(ROOT_DIR, 'css', 'tokens.css');
const THEME_FILE = path.join(ROOT_DIR, 'css', 'theme_journal.css');

/** tokens.css 必須定義的核心變數（缺一即視為未完成視覺憲法） */
const REQUIRED_TOKENS = [
  '--bg-canvas',
  '--bg-surface',
  '--bg-surface-muted',
  '--accent',
  '--accent-strong',
  '--ink-primary',
  '--ink-secondary',
  '--border-line',
  '--border-strong',
  '--state-good',
  '--state-bad',
  '--port-study',
  '--port-art',
  '--port-social',
  '--port-invest',
  '--port-omni',
  '--obs-bg',
  '--obs-surface',
  '--obs-border',
  '--obs-gold',
  '--obs-cyan',
  '--obs-ink',
  '--font-sans',
  '--font-serif',
  '--fs-display',
  '--fs-title',
  '--fs-body',
  '--fs-caption',
  '--radius-md',
  '--radius-sm',
  '--shadow-card',
  '--shadow-subtle',
  '--shadow-modal',
];

/** 被禁用於 theme_journal.css 的像素風字族與鋸齒設定 */
const BANNED_PATTERNS = [
  { re: /font-smooth\s*:\s*never/, msg: '禁止使用 font-smooth: never（鋸齒像素設定）' },
  { re: /-webkit-font-smoothing\s*:\s*none/, msg: '禁止使用 -webkit-font-smoothing: none（鋸齒像素設定）' },
  { re: /Press\s+Start\s+2P|DotGothic16/i, msg: '禁止使用像素字族 Press Start 2P / DotGothic16' },
];

const violations = [];

/** 保留換行地移除 CSS 註解，確保行號與原檔一致 */
function stripComments(text) {
  return text.replace(/\/\*[\s\S]*?\*\//g, (block) => block.replace(/[^\n]/g, ' '));
}

function rel(file) {
  return path.relative(ROOT_DIR, file).replace(/\\/g, '/');
}

function addViolation(file, line, message, snippet) {
  violations.push({ file: rel(file), line, message, snippet: String(snippet).trim() });
}

function lineOf(text, index) {
  return text.slice(0, index).split('\n').length;
}

function readCss(file) {
  if (!fs.existsSync(file)) {
    addViolation(file, 0, '檔案不存在', file);
    return null;
  }
  return stripComments(fs.readFileSync(file, 'utf8'));
}

/** 逐條取出「屬性: 值」宣告，並回傳其行號 */
function* declarations(text) {
  const re = /(?:^|[;{}\s])((?:-[a-z]+-)?[a-z-]+)\s*:\s*([^;{}]*)/gi;
  let m;
  while ((m = re.exec(text)) !== null) {
    yield { prop: m[1].toLowerCase(), value: m[2].trim(), index: m.index + m[0].indexOf(m[1]) };
  }
}

/* ------------------------------------------------------------------ */
/* 1. css/tokens.css：只准 :root 變數，且必要 Token 齊全                */
/* ------------------------------------------------------------------ */
function checkTokensFile() {
  const text = readCss(TOKENS_FILE);
  if (text === null) return;

  const selectorRe = /(^|[}])\s*([^{}@]+?)\s*\{/g;
  let m;
  while ((m = selectorRe.exec(text)) !== null) {
    const selector = m[2].trim();
    if (!selector) continue;
    if (selector !== ':root') {
      addViolation(TOKENS_FILE, lineOf(text, m.index), `tokens.css 只准定義 :root 變數，出現非法選擇器「${selector}」`, selector);
    }
  }

  for (const token of REQUIRED_TOKENS) {
    if (!new RegExp(`${token}\\s*:`).test(text)) {
      addViolation(TOKENS_FILE, 0, `缺少必要 Token「${token}」`, token);
    }
  }
}

/* ------------------------------------------------------------------ */
/* 2. css/theme_journal.css：禁止寫死色碼／字級／字族／霓虹陰影          */
/* ------------------------------------------------------------------ */
function checkThemeFile() {
  const text = readCss(THEME_FILE);
  if (text === null) return;

  let declCount = 0;
  for (const { prop, value, index } of declarations(text)) {
    declCount += 1;
    const line = lineOf(text, index);
    const snippet = `${prop}: ${value}`;

    if (/#[0-9a-fA-F]{3,8}\b/.test(value)) {
      addViolation(THEME_FILE, line, '禁止寫死十六進制色碼，顏色必須使用 var(--...)', snippet);
    }
    if (/\b(?:rgba?|hsla?)\s*\(/.test(value)) {
      addViolation(THEME_FILE, line, '禁止寫死 rgb()/hsl() 色值，色彩與遮罩必須使用 Token 變數', snippet);
    }

    if (prop === 'font-size' && !value.includes('var(--fs-')) {
      addViolation(THEME_FILE, line, 'font-size 必須使用 var(--fs-display|title|body|caption)', snippet);
    }

    if (prop === 'font-family' && !value.includes('var(--font-')) {
      addViolation(THEME_FILE, line, 'font-family 必須使用 var(--font-sans|serif|mono)', snippet);
    }

    if (prop === 'box-shadow' && !value.includes('var(--shadow-') && value !== 'none') {
      // 逐層取出 x / y / blur：先移除函式（如 rgba(...)）再抓數值，避免色值污染
      let maxBlur = 0;
      for (const layer of value.split(',')) {
        const nums = layer
          .replace(/[a-z-]+\([^()]*\)/gi, ' ')
          .trim()
          .split(/\s+/)
          .map((t) => Number(t.replace(/px$/, '')))
          .filter((n) => Number.isFinite(n));
        if (nums.length >= 3) maxBlur = Math.max(maxBlur, Math.abs(nums[2]));
      }
      if (maxBlur > 24) {
        addViolation(THEME_FILE, line, `禁止霓虹發光陰影（模糊半徑 ${maxBlur}px > 24px），請改用 var(--shadow-...)`, snippet);
      }
    }

    if (prop === 'filter' && /blur\(\s*(?:[3-9]\d|\d{3,})px/.test(value)) {
      addViolation(THEME_FILE, line, '禁止重度模糊濾鏡（> 24px），請改用 var(--shadow-...) 或 backdrop-filter', snippet);
    }
  }

  for (const { re, msg } of BANNED_PATTERNS) {
    const hit = re.exec(text);
    if (hit) {
      addViolation(THEME_FILE, lineOf(text, hit.index), msg, hit[0]);
    }
  }

  return declCount;
}

/* ------------------------------------------------------------------ */
/* 執行                                                                */
/* ------------------------------------------------------------------ */
checkTokensFile();
const declCount = checkThemeFile();

if (violations.length > 0) {
  console.error(`\n❌ 視覺憲法檢查未通過，共 ${violations.length} 項違規：\n`);
  for (const v of violations) {
    const at = v.line > 0 ? `${v.file}:${v.line}` : v.file;
    console.error(`  • ${at}  ${v.message}`);
    if (v.snippet) console.error(`      內容：${v.snippet}`);
  }
  console.error('\n請對齊 css/tokens.css 與 UI_STYLE_GUIDE.md 修正後重跑。\n');
  process.exit(1);
}

console.log('✅ PASS — 視覺憲法檢查通過（css/tokens.css 變數齊全、css/theme_journal.css 零寫死色碼／字級／霓虹陰影）');
console.log(`   檢查宣告數：${declCount ?? 0} 條；必要 Token：${REQUIRED_TOKENS.length} 個。`);
process.exit(0);
