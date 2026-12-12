# 《人生》(Rebirth Life) — AI 協作與視覺憲法總則

任何 AI（IDE Agent、CLI Agent、外包／平價模型）改動本專案前，必須先遵守本檔規則。

## 1. 視覺憲法（UI 改動必讀）
1. 改動任何 UI / 樣式前，必須先完整閱讀 `UI_STYLE_GUIDE.md` 與 `css/tokens.css`。
2. **所有新 CSS 一律寫在 `css/theme_journal.css`**；除專門結構需求外，不得直接改寫 `css/style.css` 的既有樣式或房間六大傢俬熱區百分比（行 7743–7748）。
3. **嚴禁**在 `css/theme_journal.css` 寫死 `#hex`、`rgb()`、`rgba()`、`hsl()` 色碼、寫死 `font-size` px 值、引入像素字族（`Press Start 2P` / `DotGothic16`）或 >24px 霓虹發光陰影；所有色彩、字級、圓角、陰影必須使用 `css/tokens.css` 變數。
4. **表裏雙層分界**：
   - 表層（日常人生／首頁／房間／背包／一般彈窗）一律用 A1 暖羊皮手帳 Token（`--bg-*`、`--accent*`、`--ink-*`、`--border-*`、`--state-*`）。
   - 裏層（ARK-OS 深色星圖終端 `--obs-*`）**只准**用於 `#modal-observer`、`#modal-ark-glitch`、`#modal-zero-worldline`。
5. 禁止在 HTML 新增 `inline style`，禁止刪改任何既有按鈕或彈窗的 DOM `id`。

## 2. 專案架構與紅線
- 純前端 Vanilla HTML5 / CSS3 / ES6 Modules，零外部依賴、無打包器；CSS 引入順序固定為 `tokens.css → style.css → theme_journal.css`。
- 所有文案、介面與註解維持**繁體中文**。
- 時間背包 7×7 棋盤依賴 Pointer DnD 座標對齊，調整樣式時不得任意改動格線幾何與插頭語意色（`--port-*`）。

## 3. 交付前必跑驗證（全部 PASS 才可回報完成）
```bash
node tests/check_ui_tokens.mjs
node tests/e2e.mjs
```
若改動核心玩法／數值邏輯，另需跑對應的 `tests/test_*.mjs` 單元測試。
