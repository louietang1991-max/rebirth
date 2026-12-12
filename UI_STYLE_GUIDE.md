# 《人生》UI 視覺憲法（UI Style Guide）

> 本檔為全站視覺硬性規範。任何 AI 或人手改動畫面時，必須先讀本檔，並嚴守 `css/tokens.css` 變數。
> 任務拆解與分工見 `docs/UI_OVERHAUL_PROPOSAL.md`。

---

## 1. 表裏雙層美學

| 層級 | 風格 | 適用範圍 |
| :--- | :--- | :--- |
| 表層（日常人生） | **A1 暖羊皮手帳** | 首頁、主房間、時間背包、創角、事件、親友／家庭、市場創業等日常彈窗 |
| 裏層（元敘事） | **ARK-OS 深色星圖終端** | 只有 `#modal-observer`、`#modal-ark-glitch`、`#modal-zero-worldline` |

### 視覺基準圖（Visual Anchor）
- 日常都會線：`assets/game/portraits/karen_young_adult_happy.png`
- 高光名流線：`assets/game/portraits/npc_apex_su_yingxue.png`
- 核准預覽：`ui_theme_preview.html` / `ui_theme_preview.png`

---

## 2. 色板（只准用變數）

### 表層
| 用途 | Token | 值 |
| :--- | :--- | :--- |
| 頁面底色 | `--bg-canvas` | `#f2eadc` |
| 卡片底 | `--bg-surface` | `#fdf9f1` |
| 次級底 | `--bg-surface-muted` | `#f6efe2` |
| 強調色 | `--accent` / `--accent-strong` | `#b87e28` / `#8f5f1a` |
| 強調色淡底 | `--accent-soft` | `#f5e6c8` |
| 主文字 | `--ink-primary` | `#2b2119` |
| 次文字 | `--ink-secondary` | `#6e5d4f` |
| 深底反白字 | `--ink-inverse` | `#fffdf9` |
| 框線（一般／強調） | `--border-line` / `--border-strong` | `#cbbba4` / `#6d5540` |
| 正向／警示 | `--state-good` / `--state-bad` | `#3c7a57` / `#b4433b` |

### 裏層（ARK-OS）
`--obs-bg`、`--obs-surface`、`--obs-border`、`--obs-gold`、`--obs-cyan`、`--obs-ink`、`--obs-ink-muted`、`--obs-scrim`。

### 玩法語意色豁免
時間背包 5 隻插頭色 `--port-study` / `--port-art` / `--port-social` / `--port-invest` / `--port-omni`
**只准**用於插頭、方塊分類色標與親友插頭標籤，不得當作一般 UI 裝飾色。

---

## 3. 字體與字級（只准 3 個字級）

- 內文 `--fs-body`（14px）、標題 `--fs-title`（18px）、註腳 `--fs-caption`（12px）。
- 首頁主標唯一例外：`--fs-display`（30px）。
- 字族：正文 `--font-sans`、標題 `--font-serif`、終端機 `--font-mono`。
- **禁止** `Press Start 2P`、`DotGothic16` 像素字、`font-smooth: never`、`-webkit-font-smoothing: none` 等鋸齒設定。

---

## 4. 框線、圓角與陰影

- 一律 `1px`／`1.5px solid var(--border-line)`；強調元素用 `var(--border-strong)`。
- 圓角 `var(--radius-md)`（8px）、小元件 `var(--radius-sm)`（5px）。
- 陰影只准 `var(--shadow-card)` / `var(--shadow-subtle)` / `var(--shadow-modal)`。
- **禁止**：`3px–4px` 厚黑像素雙框、硬位移黑陰影、霓虹發光陰影、>`24px` 模糊半徑光暈。

---

## 5. 硬性紅線（違反即退回）

1. 新樣式一律寫在 `css/theme_journal.css`，**不得**直接改 `css/style.css` 的行為與既有選擇器。
2. 不得寫死 hex／`rgb()`／`hsl()` 色碼、不得寫死 `font-size` px、不得新增 inline style。
3. 不得刪除或改名任何既有 DOM `id`（首頁 5 鈕、頂欄 20 鈕、32 個彈窗）。
4. 不得改動房間 6 個傢俬熱區百分比（`css/style.css` 行 7743–7748）與 `data-has-bg="true"` 行為。
5. 違規由 `node tests/check_ui_tokens.mjs` 自動攔截；每次改動後必跑
   `node tests/check_ui_tokens.mjs` 與 `node tests/e2e.mjs`。
