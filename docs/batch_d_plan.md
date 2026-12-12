# 《人生》Batch D 開發規劃與核心功能模組設計

Batch D 定位為「時代市場、實業創業與跨周目輪迴構築系統」。前四個批次已依序完成存檔架構（Batch 0）、技能宗師與主動技（Batch A）、`7×7` 插頭式時間背包（Batch B），以及婚戀、佔有慾膨脹方塊與子女養成（Batch C）。檢視目前全專案資料與程式碼後，有三個最顯著的體驗缺口待補齊。

第一個缺口在 22 至 45 歲的經濟中段。`data/wealth.json` 目前僅有 3 種靜態職業，`data/activities.json` 的 `finance` 與 `business` 類活動各只有 1 個，財富曲線主要靠歷史事件固定倍數直接跳升至兆元，缺乏可控的投資佈局與創業經營過程。第二個缺口在美術資源利用率。`assets/game/cg/endings/` 已備齊 34 張結局與角色轉折 CG，但 `js/engine.js` 的 `computeEnding` 僅覆蓋約 10 種結局，且遊戲內沒有集中檢視結局收集度與人生歷程的陳列室。第三個缺口在多周目開局差異化。第 2 周目起雖有刮刮卡透視、前世宗師印記與遺物，但出生家境與規則完全固定，缺乏輪迴構築與挑戰模式。

此外，現有 `js/ui_room.js` 已達 261 KB、`js/engine.js` 已達 171 KB。Batch D 將嚴格沿用 Batch C 抽離 `js/family.js` 的模組化紀律，新增獨立的業務與介面模組，避免主檔繼續膨脹。

## 一、核心設計目標與跨批次連動

Batch D 不新增割裂的小遊戲，而是把三大新系統直接扣回既有玩法骨架。

1. 讓「前世記憶先知」轉化為金融操作爽感。玩家在前世經歷過的 20 個歷史浪潮事件，會在市場看板提前 1 至 2 回合發出趨勢訊號，供玩家在 4 條產業賽道中精準抄底、開槓桿或逃頂做空。
2. 讓個人創業與時間背包、配偶、子女形成閉環。創辦企業會產出可調整尺寸的專屬經營方塊，嵌入 `7×7` 背包並以綠／藍插頭與合作夥伴共鳴；配偶的「事業支柱／家族掌櫃」光環、家辦幕僚與 30 歲成材子女皆可介入公司營運與接班。
3. 零新繪圖成本盤活 34 張既有結局 CG。重構終局判定優先級並補齊 18 種主支線結局與 11 位金色 NPC 專屬轉折／結局陳列，搭配人生編年史折線圖與輪迴起點構築，拉長多周目探索壽命。

## 二、架構分層與新增／修改檔案清冊

Batch D 維持純前端 ES6 Modules、零打包器與向下相容既有存檔的原則。新功能一律獨立成對的「邏輯模組 + UI 模組」，只在 `js/engine.js`、`js/main.js` 與 `js/ui_room.js` 保留精簡接線。

| 模組層級 | 檔案路徑 | 異動類型 | 職責摘要 |
| :--- | :--- | :--- | :--- |
| 資料設定 | `data/ventures_and_markets.json` | 新增 | 4 大時代市場指數規則、歷史浪潮行情預警映射、6 大創業賽道、5 階企業成長與 IPO／併購設定、12 則商戰事件模板 |
| 資料設定 | `data/legacy_and_endings.json` | 新增 | 18 種主支線結局與 11 組金色角色 CG 映射、5 種輪迴家境起點、6 種挑戰契約與輪迴點數計價表 |
| 核心邏輯 | `js/venture.js` | 新增 | 市場每回合波動演化、先知訊號計算、買賣做多／做空持倉、個人創業成立、估值計算、融資、IPO 上市、分紅與子女接班邏輯 |
| 核心邏輯 | `js/legacy.js` | 新增 | 多結局優先級判定、34 張 CG 圖鑑索引、人生編年史時間軸取樣、輪迴點數結算、開局家境套用與挑戰契約修正器 |
| 前端介面 | `js/ui_venture.js` | 新增 | 「時代交易所與個人企業」雙分頁彈窗，含純 SVG 市場走勢圖、持倉交易操作、公司成長進度與融資／IPO 面板 |
| 前端介面 | `js/ui_legacy.js` | 新增 | 「輪迴起點構築」開局彈窗、「人生編年史（SVG 資產曲線 + PNG 匯出）」與記憶室「結局圖鑑（34 張 CG 燈箱）」 |
| 存檔狀態 | `js/state.js` | 修改 | 擴充 `run.market`、`run.company`、`run.chronicle`、`run.originConfig` 與 `meta.karmaPoints`、`meta.unlockedOrigins`、`meta.completedChallenges`；補齊舊存檔遷移 |
| 時間背包 | `js/backpack.js` | 修改 | 支援「個人企業經營」動態方塊（種子輪 2×2 → 委任 COO 後 1×2），附帶 `invest_home` 與 `study_work` 雙插頭及挑戰契約格數修正 |
| 遊戲引擎 | `js/engine.js` | 修改 | 掛接每回合市場結算與企業推進、記錄編年史節點、將 `computeEnding` 委託給 `js/legacy.js` 統一判定多結局 |
| 啟動載入 | `js/main.js` | 修改 | 載入兩份新 JSON、註冊 `venture` 與 `legacy` actions、提供開局套用家境與挑戰契約的 `startNextRunWithOrigin` 入口 |
| 介面入口 | `index.html`、`css/style.css`、`js/ui_room.js` | 修改 | 頂欄新增「📈 市場與創業」按鈕、記憶室新增「🎞️ 結局圖鑑」分頁、重開周目導向輪迴構築彈窗 |
| 自動化測試 | `tests/test_batch_d_venture_legacy.mjs`、`tests/stress_batch_d.mjs`、`tests/e2e.mjs` | 新增／修改 | 單元測試（12 組）、長程商戰與多結局壓測（18 局）、Chrome CDP E2E Suite 15 與 3 張實機截圖 |

## 三、核心功能模組詳細設計

### 模組一：時代金融市場與先知預警（`js/venture.js`）

系統建立 4 支對應既有時代軌道的產業指數，讓原本分散的歷史事件產生連續經濟影響。

| 指數 ID | 名稱 | 對應歷史軌道 | 基礎年化波動 | 連動技能與光環 |
| :--- | :--- | :--- | :--- | :--- |
| `mkt_tech` | 算力與科技指數 | `tech` | 高波動（-28% 至 +45%） | `study`、`invest` 宗師質變與 IT 顧問 |
| `mkt_finance` | 金融與資本指數 | `finance` | 中波動（-18% 至 +28%） | 配偶「家族掌櫃」光環與 CIO 合夥席位 |
| `mkt_bio` | 生技與能源指數 | `bio_energy` | 中高波動（-22% 至 +35%） | 私人醫生與健康長壽路線 |
| `mkt_culture` | 人文與星際指數 | `culture_space` | 慢牛穩健（-12% 至 +24%） | `art` 宗師質變、奢侈品收藏與世界專案 |

市場每回合結算依「基礎週期 + 隨機雜訊 + 歷史事件衝擊」推進，並記錄最近 16 回合收盤價供前端繪製 SVG 走勢折線。核心規則包含四點。

1. 先知趨勢訊號：若 `meta.knownHistoryEvents` 包含未來 1 至 2 回合即將觸發的歷史事件，或玩家已裝備對應 `eraRelic`，該產業卡片會亮起「✦ 前世浪潮預警（預計暴漲／崩盤）」，提示玩家提前建倉或反手做空。
2. 多空雙向操作：18 歲起開放現貨買入與賣出；`invest >= 30` 或資產達 `$1,000,000` 解鎖「逃頂做空（限 1 倍無爆倉負債，虧損封頂於保證金）」，避免玩家因負數資產導致狀態 NaN 或死鎖。
3. 交易成本與減免：基礎手續費 1.5%，隨 `invest` 技能六階質變與家族辦公室合夥人席位遞減，最低降至 0.2%。
4. 防通膨保護：單一指數總持倉設合理市值上限，超高資產階段自動遞減超額報酬，確保不會破壞既有 9 階財富階級與 35 歲千億首富節奏。

### 模組二：個人創業公司、時間背包方塊與 IPO 演進（`js/venture.js` + `js/backpack.js`）

玩家年滿 20 歲且現金達 `$200,000`（或持有相關技能 Lv.20）即可創辦個人企業，單局最多經營 1 間旗艦公司，提供 AI 算力實驗室、新消費品牌、量化對沖基金、生技醫療研發、獨立文創工作室、軌道航太承包商 6 條賽道。

| 企業階段 | 階段名稱 | 估值區間 | 時間背包方塊尺寸 | 關鍵里程碑操作 |
| :--- | :--- | :--- | :--- | :--- |
| Stage 1 | 車庫種子輪 | `$50萬 – $500萬` | `2×2`（4 格） | 招募共同創辦人（可指派好感 ≥ 60 的 NPC 掛名加速） |
| Stage 2 | A 輪成長期 | `$500萬 – $5,000萬` | `2×2`（4 格） | 決定稀釋股權融資或自有資金硬扛 |
| Stage 3 | 獨角獸擴張 | `$5,000萬 – $10億` | `1×3`（3 格） | 遇見同業價格戰或監管商戰事件 |
| Stage 4 | 敲鐘 IPO 上市 | `$10億 – $500億` | `1×2`（2 格，委任 CEO） | 公開上市解鎖股權減持套現與高額每回合股息 |
| Stage 5 | 跨國控股帝國 | `$500億+` | `0 格`（完全併入家辦） | 可交由 30 歲成材子女出任聯席董事長，每回合加倍反哺 |

經營方塊預設攜帶 `E: invest_home`（綠）與 `N: study_work`（藍）雙向插頭。玩家將企業方塊放進 `7×7` 時間背包並與共同創辦人或配偶方塊對齊接通時，該回合營收與估值增速額外提升 30%，若與高佔有慾配偶的 `U`/`H` 型凹槽嵌套則疊加環抱連攜倍率。公司若連續 4 回合未投入精力且未委任職業經理人，估值會逐步下滑並可能觸發清算重整，但玩家可隨時選擇出售變現或轉交團隊管理。

### 模組三：全 34 張結局 CG 擴容與人生編年史（`js/legacy.js` + `js/ui_legacy.js`）

系統全面接管並整理 `assets/game/cg/endings/` 的 34 張圖片，分為兩層收錄。

第一層是 18 種主／支線結局，覆蓋目前閒置的 12 張主題結局 CG 與既有結局。結算採明確優先級：零號世界線真結局 → 早逝危機（區分 `cg_end_overwork_hospital.png` 過勞病逝與一般意外） → 方舟領航員真結局 → 五大技能 Lv.100 宗師結局（含 `cg_end_scholar_legacy.png`、`cg_end_world_artist.png`） → 拯救地球世界專案結局（`cg_end_earth_saved.png`） → 企業帝皇與兆元財閥結局（`cg_end_worldly_emperor.png`） → 破產雨夜低谷結局（`cg_end_bankrupt_rain.png`） → 慈善黎明結局（`cg_end_philanthropist_dawn.png`） → 家族三代同堂與萬家燈火結局（`cg_end_family_hearth.png`） → 山林隱士與獨行旅人結局（`cg_end_hermit_mountain.png`、`cg_end_lone_traveler.png`） → 時間循環觀測者結局（`cg_end_time_loop_cards.png`） → 世俗高分陷阱與平淡夕陽長椅結局（`cg_end_quiet_sunset_bench.png`）。

第二層是 11 位金色 NPC 的專屬轉折與終局 CG（共 22 張，如 `cg_vienna_turning.png` 與 `cg_vienna_ending.png`）。每當玩家在任一周目完成該角色的金色心結或與其完婚白首，對應兩張 CG 即永久寫入 `meta.unlockedEndingCgs`，並於觀測者記憶室的「🎞️ 結局圖鑑」分頁亮起，支援點擊全螢幕燈箱重溫與查看達成條件。

人生編年史（`run.chronicle`）則在每回合推進時自動取樣年齡、淨資產、世俗分與關鍵事件標籤（最多保留 80 筆精簡節點，避免存檔膨脹）。終局畫面與記憶室均內建純 SVG 雙軸折線圖（左軸對數資產曲線、右軸年齡里程碑標點），並提供一鍵繪製 Canvas 匯出「人生傳記紀念卡 PNG」。

### 模組四：New Game+ 輪迴構築與挑戰契約（`js/legacy.js` + `js/ui_legacy.js`）

每局結算依「活過年齡 + 解鎖新結局 + 完成金色心結 + 養育神童 + 完成挑戰契約」自動發放跨周目「輪迴記憶點（`meta.karmaPoints`）」，且對舊存檔自動依既有成就與周目數補發溯及點數，老玩家升級後立即可用。

開啟下一周目時，玩家可在「輪迴起點構築」彈窗自由搭配兩組選項，或點擊「直接以經典預設開局」跳過。

| 構築維度 | 選項清單 | 機制差異 |
| :--- | :--- | :--- |
| 出生家境（5 選 1） | 經典普通家庭（免費）、寒門逆襲（0 點，開局意志 +4 但初始金錢減半）、書香世家（150 點，學習速度 +10% 並解鎖家傳藏書）、商賈世家（250 點，開局資本 `$100,000` 並提前開放市場觀察）、星門孤兒（300 點，初始無父母線牽絆但自帶 1 張金箔券與運氣 +5） | 改變前 18 歲資源節奏與開局事件敘事 |
| 挑戰契約（可複選，最多 2 項） | 白手起家（禁用前世遺物與資本紅利，輪迴點 ×1.5）、時間壓縮（成年背包固定減 6 格，技能經驗 ×1.3）、純愛契約（僅限 1 位戀人，好感增速 ×1.4）、鐵人模式（禁止廢棄刮刮卡，大成功機率提示強化）、商海爭霸（25 歲前強制創業，IPO 估值 ×1.35）、極速燃燒（每回合體力消耗 +15%，世俗與財富收益 ×1.25） | 提高多周目策略深度，通關寫入 `meta.completedChallenges` 並發放限定頭銜 |

## 四、狀態結構與舊存檔遷移規範（`js/state.js`）

所有新欄位皆於 `createInitialRun`、`createInitialMeta`、`normalizeRun` 與 `normalizeMeta` 補齊預設值，保證 Batch 0 至 Batch C 的任何本機槽位或 JSON 備份讀入後都能無痛運作。

| 欄位路徑 | 型別 | 預設值與說明 |
| :--- | :--- | :--- |
| `run.market.indices` | `Record<string, object>` | 4 支指數的 `{ price, prevPrice, history: number[], trendBias }` |
| `run.market.positions` | `Record<string, object>` | 各指數現貨與空單部位 `{ longShares, longAvgCost, shortShares, shortAvgPrice, shortMargin }` |
| `run.market.realizedPnl` | `number` | 本局已實現累計投資損益 |
| `run.company` | `object \| null` | 個人企業狀態 `{ id, name, sectorId, stage, valuation, cashFlow, ownershipPct, cofounderNpcId, ceoDelegated, ipoAge, successorChildId, neglectedTurns }` |
| `run.chronicle` | `Array<object>` | 編年史節點 `[{ age, turn, netWorth, worldlyScore, tag, title }]` |
| `run.originConfig` | `object` | 本局開局構築 `{ originId, challengeIds: string[] }` |
| `meta.karmaPoints` | `number` | 跨周目累計輪迴記憶點（舊存檔依既有成就與周目數自動補發） |
| `meta.unlockedOrigins` | `string[]` | 已解鎖的出生家境 ID 清單 |
| `meta.completedChallenges` | `string[]` | 曾通關的挑戰契約 ID 清單 |
| `meta.unlockedEndingCgs` | `string[]` | 已收集的結局與角色轉折 CG 檔名清單（滿額 34 張） |
| `meta.chronicleHall` | `Array<object>` | 最近 10 局歷史人生摘要（供記憶室跨周目對照） |

## 五、分階段實作路線圖

建議比照 Batch C 分為四個清晰階段推進，每階段完成即執行對應檢核再往下走。

1. 階段一（資料表與狀態遷移）：撰寫 `data/ventures_and_markets.json` 與 `data/legacy_and_endings.json`，驗證全部 34 張 `assets/game/cg/endings/*.png` 路徑存在且零拼字錯誤；擴充 `js/state.js` 狀態與舊存檔遷移。
2. 階段二（核心邏輯與引擎串接）：實作 `js/venture.js`、`js/legacy.js`，於 `js/backpack.js` 加入個人企業動態方塊與挑戰契約格數修正，於 `js/engine.js` 與 `js/main.js` 完成極薄接線，並完成 Layer 1–3 自動化驗證。
3. 階段三（獨立 UI 模組與視覺化）：實作 `js/ui_venture.js`（SVG 走勢圖＋交易／創業管理）與 `js/ui_legacy.js`（輪迴起點構築、34 張 CG 結局燈箱、人生編年史 SVG 曲線與 PNG 匯出），在 `index.html`、`css/style.css` 與 `js/ui_room.js` 補上入口按鈕與記憶室分頁。
4. 階段四（全量 E2E 驗收與實機截圖）：擴充 `tests/e2e.mjs` 新增 Suite 15，輸出 3 張實機截圖並以肉眼逐張檢視，最後複跑全部單元測試、壓力測試與 15 個 E2E 套件確認零回歸。

## 六、四層自動化測試驗收清單

| 層級 | 測試腳本 | 驗收項目與通過標準 |
| :--- | :--- | :--- |
| Layer 1 靜態檢核 | `node --check js/*.js` + 資料檢核腳本 | 全部 JS 模組語法零錯誤；`legacy_and_endings.json` 映射的 34 張結局 CG 與實體檔案 100% 一致；4 支市場指數與 `events.json` 歷史事件軌道零漏接 |
| Layer 2 單元測試 | `tests/test_batch_d_venture_legacy.mjs`（新增，12 組斷言） | 涵蓋市場價格演化無 NaN、前世記憶提前預警命中、做多／做空保證金上限不負債、個人企業 5 階升級與 IPO 套現、企業方塊尺寸 `2×2 → 1×2` 與背包插頭共鳴、30 歲子女接班加倍反哺、18 種結局優先級判定、34 張 CG 寫入 `unlockedEndingCgs`、輪迴點數發放與 5 種家境起點差異、6 種挑戰契約生效，以及 Batch 0–C 舊存檔無痛遷移 |
| Layer 3 長程壓測 | `tests/stress_batch_d.mjs`（新增，3 路線 × 6 局 = 18 局）＋既有 3 支壓測零回歸 | 模擬「量化操盤手（靠先知多空套利）」、「獨角獸創業家（車庫到 IPO＋子女接班）」與「極限挑戰契約（白手起家＋時間壓縮）」各 6 局 6→80 歲完整壽命；驗證 0 NaN、0 Infinity、0 負現金死鎖、編年史節點上限受控，且既有 `stress_family_marriage.mjs`、`stress_lifecycle.mjs`、`stress_skill_mastery.mjs` 全數零回歸 |
| Layer 4 Chrome CDP E2E | `tests/e2e.mjs` 新增 **Suite 15** | 驗證全 15/15 套件 100% 通過、0 console error、0 非 200 請求；實測開啟「市場與創業」彈窗（買入指數、顯示前世先知預警、創辦公司並驗證背包出現企業方塊）、進入記憶室「結局圖鑑」開啟 CG 燈箱與 SVG 編年史、觸發下一周目「輪迴起點構築」選擇家境與挑戰契約並確認新局屬性套用；輸出並檢視 `21_batch_d_market_venture.png`、`22_batch_d_ending_gallery.png`、`23_batch_d_ng_plus_origin.png` 3 張實機截圖 |
