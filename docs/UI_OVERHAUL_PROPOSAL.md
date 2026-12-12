# 《人生》UI 視覺質素升級 Proposal 與任務拆解（Fast AI / Main AI 協作版）

> **目的**：消除「AI 後台味 / 畫風打架 / 資訊過載」，在不破壞既有 **24 套 E2E 測試** 與 **21 份邏輯測試** 的前提下，以「視覺憲法 + 覆蓋層樣式 + 逐頁截圖捉蟲迴圈」完成全站 UI 質感升級。  
> **分工原則**：將機械性、邊界清晰、低跨檔耦合的任務拆給 **Fast / 平價 AI（Track F）** 快速完成；涉及跨 JS/CSS 狀態、Pointer DnD、RWD 契約與多輪截圖視覺捉蟲的任務交由 **Main / 主力 AI（Track C）** 審查與操刀。

---

## 1. Phase 0 已拍板設計基準（Design Freeze）

1. **表裏雙層統一美學**
   - **表層主場（日常人生）**：**A1 暖羊皮手帳風**（適用於首頁、房間、時間背包、創角、日常事件、親友與家庭、市場創業等日常彈窗）。
   - **裏層介面（元敘事）**：**深色星圖終端風（ARK-OS）**（僅適用於 `#modal-observer` 觀測者記憶室、`#modal-ark-glitch` 系統異常、`#modal-zero-worldline` 零號世界線）。
2. **視覺基準圖（Visual Anchor）**
   - 日常都會線基準：`assets/game/portraits/karen_young_adult_happy.png`（象牙米白、暖深褐 `1.5px` 幼線稿、柔和日系電影光影）
   - 高光名流線基準：`assets/game/portraits/npc_apex_su_yingxue.png`（象牙禮服、香檳金與酒紅點綴）
   - 核准視覺預覽檔：`ui_theme_preview.html` / `ui_theme_preview.png`（以 **A1 暖羊皮手帳** 為定案色溫）
3. **視覺憲法（硬性紅線，所有 AI 必須嚴守）**
   - **色板鎖死**：1 主底色、1 卡片色（加 1 淺次級底）、1 強調色（琥珀金）、2 文字色（深褐主文／柔褐次文）、2 狀態色（正向綠／警示紅）；**嚴禁在一般 UI 按鈕／卡片寫死任何 hex 或彩虹色**。
   - **玩法語意色獨立豁免**：時間背包 5 隻插頭色（學工藍、藝術紫、社交金、投家綠、萬用灰）只准用於插頭、方塊分類色標與親友插頭標籤。
   - **字體與字級鎖死**：移除全站 `Press Start 2P` 像素等寬字體與 `font-smooth: never` 鋸齒設定，改用清晰繁中無襯線＋標題明體；正文嚴格鎖死 **3 個字級**（`18px` 標題、`14px` 內文、`12px` 註腳；僅首頁主標允許 `28px–32px`）。
   - **框線與陰影鎖死**：淘汰 `3px–4px` 厚黑像素雙框與硬位移黑陰影，統一 `1.5px solid var(--border-line)`（強調按鈕 `var(--border-strong)`）、`border-radius: 8px`（小元件 `5px`）、單一柔和紙層投影；**嚴禁霓虹發光陰影**。

### A1 暖羊皮手帳鎖定 Token 表（直接作為 `css/tokens.css` 內容基準）

```css
:root {
  /* 表層主場：A1 暖羊皮手帳 */
  --bg-canvas: #f2eadc;
  --bg-surface: #fdf9f1;
  --bg-surface-muted: #f6efe2;
  --accent: #b87e28;
  --accent-strong: #8f5f1a;
  --accent-soft: #f5e6c8;
  --ink-primary: #2b2119;
  --ink-secondary: #6e5d4f;
  --border-line: #cbbba4;
  --border-strong: #6d5540;
  --state-good: #3c7a57;
  --state-bad: #b4433b;

  /* 時間背包插頭語意色（獨立於 UI 裝飾） */
  --port-study: #3b6fb6;
  --port-art: #8b5ea8;
  --port-social: #c28e2c;
  --port-invest: #3d825f;
  --port-omni: #8c8276;

  /* 裏層：ARK-OS 觀測者星圖終端 */
  --obs-bg: #111622;
  --obs-surface: #182032;
  --obs-border: rgba(212, 175, 106, 0.42);
  --obs-gold: #d8b26a;
  --obs-cyan: #7ec4cf;
  --obs-ink: #ebe6da;
  --obs-ink-muted: #98a3b8;

  /* 字體與字級憲法 */
  --font-sans: "PingFang TC", "Microsoft JhengHei", "Noto Sans TC", "Heiti TC", sans-serif;
  --font-serif: "Noto Serif TC", "PMingLiU", "Songti TC", Georgia, serif;
  --fs-display: 30px;
  --fs-title: 18px;
  --fs-body: 14px;
  --fs-caption: 12px;

  /* 圓角與陰影憲法 */
  --radius-md: 8px;
  --radius-sm: 5px;
  --shadow-card: 0 4px 16px rgba(43, 33, 25, 0.08);
  --shadow-subtle: 0 2px 6px rgba(43, 33, 25, 0.06);
  --shadow-modal: 0 12px 36px rgba(43, 33, 25, 0.22);
}
```

---

## 2. 關鍵架構策略：點解要拆新檔案而非直接狂改 8,499 行 `style.css`？

- 既有 `css/style.css` 有 **8,499 行**，入面藏住房間傢俬熱區百分比（行 `7743–7748`）、四季動畫、DnD 鬼影定位與 24 套 E2E 依賴嘅狀態類名。
- 如果叫平價 AI 直接改 `style.css`，極容易誤刪舊規則或引入衝突。
- **正確引入順序（喺 `index.html` `<head>`）**：
  1. `css/tokens.css`（全部設計變數，零選擇器）
  2. `css/style.css`（保留既有結構與動畫，盡量少動）
  3. `css/theme_journal.css`（所有新版 A1 手帳風 + 裏層星圖終端覆蓋樣式集中寫喺呢度，100% 受 `tests/check_ui_tokens.mjs` 自動檢查！）

---

## 3. 不可破壞契約（E2E 紅線清單）

任何 AI 修改檔案時，以下項目**絕對不可刪除或改名**：
- `#title-screen` 及 5 粒首頁鈕：`#btn-title-continue`、`#btn-title-new`、`#btn-title-load`、`#btn-title-gallery`、`#btn-title-observer`。
- `#top-bar` 入面全部 20 個既有按鈕 `id`（`#btn-open-wealth`、`#btn-open-observer`、`#btn-open-parents`、`#btn-open-pets`、`#btn-open-family`、`#btn-open-venture`、`#btn-open-expedition`、`#btn-open-saveload`、`#btn-open-mods`、`#btn-topbar-more` 等）。註：`tests/e2e.mjs` 的 `cdp.click()` 使用 `el.click()`，只要元素保留在 DOM 內且未 disabled，視覺上收入抽屜仍然 100% 通過 E2E。
- 全部 32 個靜態彈窗 `id`（`#modal-backpack`、`#modal-onboarding`、`#modal-event`、`#modal-turn-settle`、`#modal-observer` 等）。
- 房間 6 個傢俬熱區百分比定位（`css/style.css` 行 `7743–7748`）及 `scene.dataset.hasBg="true"` 行為。
- 每次完成任務必跑驗收指令：
  ```powershell
  node tests/check_ui_tokens.mjs
  node tests/e2e.mjs
  ```

---

## 4. 任務拆解總表（Wave 1 → Review Gate → Wave 2 → Final QA）

| Task | 負責 AI | 階段 | 任務內容 | 修改檔案 | 風險 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **T1** | 🟢 Fast / 平AI | Wave 1 | 建立 `UI_STYLE_GUIDE.md` 與 `css/tokens.css`，並喺 `index.html` 引入 `tokens.css` 與空殼 `theme_journal.css` | `UI_STYLE_GUIDE.md`、`css/tokens.css`、`css/theme_journal.css`、`index.html` | 極低 |
| **T2** | 🟢 Fast / 平AI | Wave 1 | 撰寫自動檢查腳本 `tests/check_ui_tokens.mjs`（禁寫死 hex / 非法 `font-size` / 霓虹陰影） | `tests/check_ui_tokens.mjs` | 極低 |
| **T3** | 🟢 Fast / 平AI | Wave 1 | 修復 2 個實機截圖捉出嘅小 Bug：(a) 關背包時收起 `#palette-hover-card`；(b) 限制 Toast 同屏最多 1 條且移位避開右下角按鈕 | `js/ui_room.js`、`css/theme_journal.css` | 低 |
| **T4a** | 🟢 Fast / 平AI | Wave 1 | 基底換膚：喺 `css/theme_journal.css` 統一全站字體（去鋸齒）、`.pixel-frame`、`.px-btn`、`.modal__dialog`、`.modal__header`、`.modal__body` 為 A1 手帳風 | `css/theme_journal.css` | 低 |
| **T4b** | 🟢 Fast / 平AI | Wave 1 | 首頁換膚：`#title-screen` 去掉厚黑像素白框，改半透明暖羊皮磨砂扉頁＋幼金邊，突出主 CTA | `css/theme_journal.css` | 低 |
| **T4c** | 🟢 Fast / 平AI | Wave 1 | 裏層換膚：`#modal-observer`、`#modal-ark-glitch`、`#modal-zero-worldline` 套用 `--obs-*` 深色星圖終端變數 | `css/theme_journal.css` | 低 |
| **G1** | 🔵 Main / 主力AI | **Review Gate 1** | **審查 T1–T4**：檢查有冇違規色碼／爆版 → 跑 `check_ui_tokens` + `e2e.mjs --screenshots` → 肉眼核對首頁、記憶室與基礎彈窗截圖並修正細節 | 全域檢查 + 微調 | 中 |
| **T5** | 🔵 Main / 主力AI | Wave 2 | **主房間減法重構**：頂欄桌面版預設折疊 `.topbar-secondary` 入浮動抽屜（保留 `#btn-topbar-more` 與全部 DOM ID）、右側生活日誌改可收合、傢俬名牌輕量化為書籤、教學浮卡避開主動技按鈕 | `index.html`、`js/ui_room.js`、`js/ui_onboarding.js`、`css/theme_journal.css` | 高 |
| **T6** | 🔵 Main / 主力AI | Wave 2 | **時間背包三欄重構**：左欄擴至 `288px` 與精簡頂部切換、底部 6 粒按鈕主次分層（淨突顯 1 粒「確認排程」）、右欄聚焦親友表＋4 個關鍵數字（過勞／元敘事收入摺疊）；保住 Pointer DnD 與分類 Spotlight 導覽 | `index.html`、`js/ui_room.js`、`css/theme_journal.css` | 高 |
| **T7** | 🟢 Fast → 🔵 Main | Wave 2 | 創角（`#modal-onboarding`）、事件卡（`#modal-event` / `#modal-classmate-intro`）與逐塊結算彈窗（`#modal-turn-settle`）手帳規格化（平 AI 先起 CSS，主力 AI 跑截圖捉蟲 2 輪） | `css/theme_journal.css` | 中 |
| **T8** | 🔵 Main / 主力AI | Final QA | **次級 20 彈窗抽查 + 平板 RWD 覆檢 + 全量驗收**：跑全部 21 份 `.mjs` 單元/壓測 + 24 套 E2E + `check_ui_tokens`，清理臨時預覽檔 | 視截圖微調 | 中 |

> **建議順序**：你先交 **T1 → T2 → T3 → T4a → T4b → T4c** 畀平價 AI 一次過做完（全屬 Wave 1，互不打架），然後叫我做 **G1 Review** 並直接接手 **T5（主房間減法）** 同 **T6（時間背包重構）**，最後再把 **T7** 交平 AI 打底、我收官 **T8**。

---

## 5. 可直接 Copy-Paste 畀平價 AI 嘅任務指令（Wave 1 + T7）

> 每次開新對話畀平價 AI 時，先貼「**共用前置規則**」，再貼對應 Task 內容即可。

### 共用前置規則（每次必貼）
```text
專案路徑：c:\Users\louie\OneDrive\Desktop\DSH\人生
這是純 Vanilla HTML/CSS/ES6 遊戲，無打包器。
嚴格紅線：
1. 只能修改我指定的檔案，禁止大改 css/style.css 或刪除任何既有 DOM id。
2. 所有新寫的 CSS（除 css/tokens.css 定義變數本身外）嚴禁寫死 hex / rgb 色碼、嚴禁使用 tokens.css 以外的 font-size、嚴禁霓虹發光陰影、嚴禁新增 inline style。
3. 必須閱讀 docs/UI_OVERHAUL_PROPOSAL.md 第 1–3 節對齊 A1 暖羊皮手帳規格。
4. 完成後必須執行指定測試指令並回報結果。
```

### Task T1：建立視覺憲法與 Token 檔
```text
請完成 docs/UI_OVERHAUL_PROPOSAL.md 的 Task T1：
1. 在專案根目錄建立 UI_STYLE_GUIDE.md，簡明列出 A1 暖羊皮手帳（表層）與 ARK-OS 深色終端（裏層）的色板、3 字級、圓角陰影、禁止事項與 2 張基準立繪路徑。
2. 建立 css/tokens.css，完整寫入 proposal 第 1 節的 :root 變數（不可有其他選擇器）。
3. 建立空的 css/theme_journal.css（先放檔案頭註解即可）。
4. 修改 index.html <head>，令樣式引入順序為：
   <link rel="stylesheet" href="./css/tokens.css">
   <link rel="stylesheet" href="./css/style.css">
   <link rel="stylesheet" href="./css/theme_journal.css">
驗收：執行 node tests/e2e.mjs 確認 24/24 PASS。
```

### Task T2：建立視覺憲法自動檢查腳本
```text
請完成 docs/UI_OVERHAUL_PROPOSAL.md 的 Task T2：
在 tests/check_ui_tokens.mjs 寫一個零外部依賴的 Node ES Module 檢查腳本：
1. 檢查 css/tokens.css 必須存在且定義所有必要 --bg-canvas / --bg-surface / --accent / --ink-primary / --fs-title / --fs-body / --fs-caption / --obs-bg 等變數。
2. 掃描 css/theme_journal.css（忽略註解）：
   - 禁止出現任何寫死的十六進制色碼（#[0-9a-fA-F]{3,8}），顏色必須用 var(--...)。
   - 禁止出現寫死的 font-size 像素值（如 font-size: 13px），必須用 var(--fs-...)。
   - 禁止出現 font-smooth: never 或 Press Start 2P。
   - 禁止出現 > 24px 模糊半徑的發光 box-shadow（除非使用 var(--shadow-...)）。
3. 違規時列印檔名、行號與違規內容並以 exit code 1 結束；全部合規列印 PASS 並 exit 0。
驗收：執行 node tests/check_ui_tokens.mjs 必須輸出 PASS。
```

### Task T3：修復 2 個獨立視覺小 Bug
```text
請完成 docs/UI_OVERHAUL_PROPOSAL.md 的 Task T3：
1. 檢查 js/ui_room.js 的 closeModal(name)（約行 766 附近）與所有關閉 modal-backpack 的路徑：關閉時間背包時，強制將 #palette-hover-card 設為 hidden = true（若元素存在），避免離開背包後懸浮屬性卡殘留於畫面左下角。
2. 檢查 js/ui_room.js 中 showToast（或 toast 容器渲染邏輯）與 css/theme_journal.css：確保同畫面最多顯示 1 條最新 toast（新 toast 取代舊 toast 避免右下角疊兩張），且定位改為頂部置中偏下或左下安全位，不遮住右下角主確認按鈕。
驗收：執行 node tests/check_ui_tokens.mjs 與 node tests/e2e.mjs 確認全部 PASS。
```

### Task T4a：全站基底元件換膚（A1 暖羊皮手帳）
```text
請完成 docs/UI_OVERHAUL_PROPOSAL.md 的 Task T4a：
只編輯 css/theme_journal.css，完全使用 css/tokens.css 變數覆蓋以下全站基底元件，實現 A1 暖羊皮手帳質感（參考 ui_theme_preview.html）：
1. body：背景改為純淨 var(--bg-canvas)（去掉深紫格紋底），字體改為 var(--font-sans)、字級 var(--fs-body)、主文字色 var(--ink-primary)，開啟 -webkit-font-smoothing: antialiased（移除鋸齒像素感）；但保留 svg / 房間像素素材需要時的自然顯示，不要影響立繪 PNG 清晰度。
2. .pixel-frame 與 .modal__dialog：卡片背景 var(--bg-surface)、框線 1.5px solid var(--border-line)、圓角 var(--radius-md)、投影 var(--shadow-modal)（移除厚黑雙層 4px 邊框與硬位移陰影）。
3. .modal__header：標題使用 var(--font-serif) 與 var(--fs-title)、底線 1px solid var(--border-line)、背景 var(--bg-surface-muted)。
4. .px-btn 系列：統一改為溫潤手帳按鈕（1.5px solid var(--border-line)、var(--radius-sm)、var(--fs-body)、移除像素階梯 active 位移與五顏六色雜色背景）；僅保留語意變體：
   - .px-btn--primary / .px-btn--gold：背景 var(--accent)、邊框 var(--accent-strong)、白字（可在 tokens.css 補 --ink-inverse: #fffdf9）。
   - .px-btn--danger：文字/邊框 var(--state-bad)。
   - .px-btn--small / .px-btn--tiny：字級 var(--fs-caption)。
驗收：執行 node tests/check_ui_tokens.mjs 與 node tests/e2e.mjs 全部 PASS。
```

### Task T4b：首頁 Title Screen 換膚
```text
請完成 docs/UI_OVERHAUL_PROPOSAL.md 的 Task T4b：
先閱讀 css/style.css 行 7234 起的 #title-screen 樣式，然後只在 css/theme_journal.css 覆蓋：
1. #title-screen .title-screen__card：去掉厚黑像素白盒，改用帶輕微通透感的暖羊皮卡片（可在 tokens.css 補 --bg-surface-glass: rgba(253, 249, 241, 0.92)）、1.5px solid var(--border-line)、var(--radius-md)、var(--shadow-modal)，可加輕量 backdrop-filter: blur(8px) 讓星空背景透出層次。
2. .title-screen__logo：使用 var(--font-serif)、字級 var(--fs-display)、主文字色 var(--ink-primary)，移除硬黑文字描邊。
3. .title-screen__eyebrow 使用 var(--accent) 與 var(--fs-caption)；次要三粒小按鈕（存檔中心／圖鑑／星圖）弱化為靜謐次要樣式，讓「繼續人生／開始新人生」成為唯一第一眼焦點。
驗收：執行 node tests/check_ui_tokens.mjs 與 node tests/e2e.mjs --screenshots，確認 34_batch_i_title_screen.png 無破圖且 24/24 PASS。
```

### Task T4c：裏層觀測者 3 個彈窗深色星圖換膚
```text
請完成 docs/UI_OVERHAUL_PROPOSAL.md 的 Task T4c：
只編輯 css/theme_journal.css，將以下 3 個裏層元敘事彈窗統一為 ARK-OS 深色星圖終端風格（嚴格使用 var(--obs-*) 變數，對齊 ui_theme_preview.html 第 4 區右側卡片）：
- #modal-observer .modal__dialog
- #modal-ark-glitch .modal__dialog
- #modal-zero-worldline .modal__dialog
規則：
1. 背景 var(--obs-bg)、次級卡片 var(--obs-surface)、邊框 1.5px solid var(--obs-border)、主文字 var(--obs-ink)、次文字 var(--obs-ink-muted)、強調標籤 var(--obs-gold) 與 var(--obs-cyan)。
2. 彈窗內按鈕同步調整為深色終端可讀對比，確保關閉鈕與分頁按鈕清晰易點。
驗收：執行 node tests/check_ui_tokens.mjs 與 node tests/e2e.mjs（特別確認 Suite 4、5、22 全綠）。
```

### Task T7（留待 G1 審查後再做）：創角／事件／結算彈窗手帳化
```text
請完成 docs/UI_OVERHAUL_PROPOSAL.md 的 Task T7：
只編輯 css/theme_journal.css，對齊 ui_theme_preview.html 第 3 區，統一以下 4 個核心劇情彈窗的版面節奏：
- #modal-onboarding（一頁創角）
- #modal-event（隨機與主線事件）
- #modal-classmate-intro（6.5 歲同班同學登場）
- #modal-turn-settle（逐個方塊結算）
規則：立繪與事件插圖改用 var(--bg-surface-muted) 紙質襯底＋1px solid var(--border-line) 細框；事件選項按鈕改為左文右數值變化清晰對齊（正向 var(--state-good)、負向 var(--state-bad)）；全部嚴格使用 tokens.css 變數。
驗收：執行 node tests/check_ui_tokens.mjs 與 node tests/e2e.mjs --screenshots（確認 35 / 37 / 38 截圖無遮擋）。
```

---

## 6. 交回主力 AI 審查與接手時的清單（G1 → Wave 2）

平價 AI 做完 **T1–T4c** 後，你只要同主力 AI 講一句：「平 AI 做完 Wave 1 了，幫我做 G1 Review 並開 T5 / T6」，主力 AI 會按以下步驟接力：
1. 跑 `node tests/check_ui_tokens.mjs` + `node tests/e2e.mjs --screenshots` 驗證零違規、零回歸。
2. 逐張檢視最新截圖（`34` 首頁、`35` 創角、`36` 時間背包、`38` 同學初遇、`39` 主房間、`03` 記憶室），直接修平 AI 漏網嘅對比度／間距細節。
3. 接手高複雜度任務 **T5（主房間 20 鈕頂欄減法＋可收合日誌＋書籤名牌＋教學卡避讓）** 與 **T6（時間背包三欄重構＋DnD 零回歸）**，每頁做完即刻貼圖畀你紅筆捉蟲。
