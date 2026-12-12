# 《人生》Batch C 開發規劃與自動化測試驗收清單

Batch C 聚焦「戀愛深化、結婚與子女養成系統」，直接銜接 Batch B 的 `7×7 = 49` 格時間背包、四色可旋轉插頭與既有的豪宅資產、父母線、修羅場架構。所有新增劇本、婚禮檔次、依戀方塊形狀與子女性格均採資料驅動，統一收口於新增的 `data/family_and_marriage.json`，維持零框架、零打包器與舊存檔向下相容。

## 一、架構與變更檔案清單

Batch C 橫跨資料設定、美術資產、核心狀態、時間背包、遊戲引擎、前端介面與測試腳本七個層面。新增與異動檔案如下表所列。

| 模組層級 | 檔案路徑 | 異動類型 | 職責摘要 |
| :--- | :--- | :--- | :--- |
| 資料設定 | `data/family_and_marriage.json` | 新增 | 戀愛四階段、54 位 NPC 依戀類型與膨脹矩陣、4 檔婚禮、5 套枕邊人光環、首富紅顏規則、子女里程碑與 18–20 則動態事件模板 |
| 資料設定 | `data/assets_manifest.json` | 修改 | 註冊 8 張新增事件 CG 資源路徑與元資料 |
| 美術資產 | `assets/game/cg/events/cg_*.png` | 新增（8 張） | 求婚 2 張、婚禮 2 張、子女與三代同堂 4 張；事件演出時動態疊加既有 54 位 NPC 立繪 |
| 存檔狀態 | `js/state.js` | 修改 | 擴充 `run.marriage`、`run.children` 與 `meta.familyArchive`；於 `normalizeRun`、`normalizeMeta` 補齊舊存檔遷移與槽位摘要顯示 |
| 時間背包 | `js/backpack.js` | 修改 | 實作 NPC 依戀膨脹動態方塊（含 `U`/`H` 型）、紅顏分配私邸減格、配偶 `omni` 插頭升級、凹槽多邊連攜倍率與 0–12 歲親子方塊（含保姆縮格） |
| 遊戲引擎 | `js/engine.js` | 修改 | 實作告白、訂婚、攤牌、婚禮、離婚再婚、紅顏私邸配置與曝光修羅場、子女誕生與成長結算、父母線雙重祝福及終局傳記擴充 |
| 財富系統 | `js/wealth.js` | 修改 | 提供豪宅與海島婚禮折扣資格判定、可分配私邸資產清冊查詢、私邸佔用狀態與每回合保姆／供養費結算接點 |
| 啟動載入 | `js/main.js` | 修改 | 於 `DATA_URLS` 註冊 `familyAndMarriage: './data/family_and_marriage.json'`，串接婚育面板操作回呼與事件立繪疊加參數 |
| 介面樣式 | `index.html`、`js/ui_room.js`、`css/style.css` | 修改 | 升級聯絡簿戀愛操作、新增婚禮籌辦彈窗與家庭子女面板、升級時間背包 `U`/`H` 方塊與凹槽高亮、擴充觀測者記憶室家族圖鑑 |
| 自動化測試 | `tests/test_batch_c_family.mjs`、`tests/stress_family_marriage.mjs`、`tests/e2e.mjs` | 新增／修改 | 新增 Batch C 專項單元測試、6→80 歲家族長週期壓測，以及 Chrome CDP E2E Suite 14 與 3 張實機驗收截圖 |

## 二、資料結構與 8 張新 CG 規格

### 單局與跨周目狀態結構（`js/state.js`）

單局狀態 `run` 新增 `marriage` 與 `children` 兩個頂層欄位。讀取 Batch 0 至 Batch B 舊存檔或匯入舊版 JSON 備份時，`normalizeRun` 須自動補齊預設值，且不改動既有的 `run.npcs[id].relationship` 數值。

| 欄位路徑 | 型別 | 預設值與說明 |
| :--- | :--- | :--- |
| `run.marriage.stage` | `string` | `'single'`、`'dating'`、`'engaged'`、`'married'`、`'divorced'`、`'widowed'` |
| `run.marriage.spouseId` | `string \| null` | 正式配偶 NPC ID；法定婚姻同時僅限 1 位 |
| `run.marriage.engagedAge` | `number \| null` | 訂婚時玩家年齡 |
| `run.marriage.marriedAge` | `number \| null` | 完婚時玩家年齡 |
| `run.marriage.weddingTier` | `string \| null` | `'registry'`、`'hotel'`、`'luxury_estate'`、`'private_island'` |
| `run.marriage.anniversaryCount` | `number` | 已度過 5 年紀念日次數 |
| `run.marriage.jealousyResolved` | `boolean` | 求婚前多線戀人攤牌是否已處理 |
| `run.marriage.divorceCount` | `number` | 離婚次數，供再婚台詞與成就判定 |
| `run.marriage.secretPartners` | `Array<object>` | 首富紅顏清單，每項含 `{ npcId, assignedEstateId, loyalty, addedAge, exposureStrikes }` |
| `run.children` | `Array<object>` | 最多 2 名子女，每項含 `{ id, name, gender, bornAge, age, isAdopted, talentSkill, talentScore, bond, nannyOutsourced, milestonesDone, careerTitle, familyOfficeSeat }` |
| `meta.familyArchive` | `object` | 跨周目永久統計：`{ marriedNpcIds, childrenRaisedCount, prodigyChildrenCount, highestWeddingTier }` |

### 8 張新 CG 資產清冊

所有新 CG 均放置於 `assets/game/cg/events/` 並採統一視覺風格。事件彈窗透過現有立繪圖層將 `spouseId` 或 `partnerId` 對應的 `assets/game/portraits/*.png` 疊加顯示，避免為 54 位角色逐一重繪。

| 檔名 | 用途與觸發時機 | 畫面構圖重點 |
| :--- | :--- | :--- |
| `cg_proposal_night.png` | 城市夜景／高樓露台求婚事件 | 暖金燈火與高空露台夜景，保留左右兩側立繪疊加空間 |
| `cg_proposal_sunset.png` | 海濱／公園日落求婚事件 | 夕陽海面與微風長椅，溫暖柔和色調 |
| `cg_wedding_warm.png` | 溫馨登記家宴與五星酒店婚宴 | 鮮花拱門、長桌燭光與親友賓客席 |
| `cg_wedding_grand.png` | 古堡莊園與私人海島世紀婚禮 | 碧海白沙或歐洲古堡草坪、私人包機／煙火排場 |
| `cg_child_birth.png` | 子女誕生或正式領養回家（0 歲） | 晨光嬰兒搖籃與溫馨居家臥室 |
| `cg_child_daily.png` | 抓周啟蒙（4 歲）與青春期抉擇（14 歲） | 溫馨書房客廳、積木畫具與課本擺設 |
| `cg_child_graduate.png` | 成年畢業與立業定職（22 歲） | 大學禮堂外林蔭道、畢業花束與晴空 |
| `cg_family_generations.png` | 三代同堂與晚年反哺（30 歲） | 節慶長桌團圓宴，老中青三代同框剪影與暖燈 |

## 三、五大功能開發項目拆解

### 1. 戀愛深化、多線攤牌與離婚再婚

現有 `js/engine.js` 僅支援單層 `relationship === 'lover'` 判定。Batch C 將戀愛拆分為四個明確階段，並接通既有的好感系統與 NPC 聯絡簿。

1. 階段躍遷規則：好感達 60 進入「曖昧心動」（`ambiguous`）；達 70 且在聯絡簿發起告白進入「熱戀交往」（`dating`，同步寫入 `relationship = 'lover'` 保持既有相容）；達 85 且玩家滿 22 歲可發起「訂婚同居」（`engaged`）；達 90 且滿 22 歲可籌辦婚禮成為「合法伴侶」（`married`）。
2. 多戀人《攤牌之夜》：發起求婚時，若存在 2 位以上 `relationship === 'lover'` 的角色，系統先強制觸發《攤牌之夜》事件。玩家可選「真誠告別」（其餘戀人平和轉為摯友、保留高好感且無懲罰）或「強行隱瞞」（進行 `social` 檢定，失敗則全體戀人好感重挫並計入 `shurabaTotal`）。
3. 婚後維持與枕邊人光環：完婚後配偶好感鎖定不再因未放入背包而自然衰減。依配偶在 `data/skill_mastery.json` 對應的主專長，每回合自動啟用五選一長期光環（`study` 知性同行、`work` 事業支柱、`invest` 家族掌櫃、`social` 社交賢內助、`art` 靈魂繆斯），並提供對應子女天賦成長加值。
4. 離婚與再婚分支：已婚玩家可於家庭面板主動提出協議離婚。離婚將依當時淨資產比例結算贍養費（高佔有慾配偶比例更高），解除配偶光環與膨脹方塊並將 `marriage.stage` 轉為 `'divorced'`，玩家後續仍可重新戀愛與再婚，既有子女關係不受切斷。

### 2. 結婚系統與豪宅、海島、父母線聯動

婚禮檔次直接串接 `data/wealth.json` 現有的豪宅莊園古堡與私人島嶼資產 ID，讓高階財富消費轉化為實際劇情排場與人脈收益。

| 婚禮檔次 ID | 名稱 | 基礎費用 | 資產聯動折扣條件（對應 `data/wealth.json`） | 即時收益 |
| :--- | :--- | :--- | :--- | :--- |
| `registry` | 溫馨登記與家宴 | `$50,000` | 無門檻 | 心態 +25、世俗分 +800、已識 NPC 好感 +3 |
| `hotel` | 五星級酒店盛大婚宴 | `$1,200,000` | 無門檻 | 心態 +35、世俗分 +3,500、已識 NPC 好感 +6 |
| `luxury_estate` | 私人古堡莊園世紀婚禮 | `$30,000,000` | 持有 `lux_villa`、`lux_ski_chalet`、`lux_chateau`、`lux_royal_castle`、`lux_grand_estate` 任一享 5 折 | 心態 +50、世俗分 +18,000、已識 NPC 好感 +12 |
| `private_island` | 私人海島包機夢幻婚禮 | `$150,000,000` | 持有 `lux_private_island`、`lux_archipelago_kingdom`、`lux_superyacht` 任一享 4 折 | 心態 +60、世俗分 +45,000、已識 NPC 好感 +18 |

婚禮與誕子時同步檢查 `run.parents` 狀態。若父母任一方健在且已達成家庭和諧或關係修復（`reconciled === true`），會額外演出雙親含淚祝福段落，發放家族傳家紅包，並為新婚心態與子女初始親密度追加紅利。每滿 5 年婚齡自動排入一次結婚紀念日溫馨事件。

### 3. 依戀佔有慾方塊膨脹（`U`/`H` 型）與首富多紅顏私邸減格

將角色情感特質直接轉化為 `7×7 = 49` 格時間背包的空間策略，讓選擇伴侶與配置豪宅成為具體的排盤取捨。

| 角色關係與依戀類型 | 49 格下尺寸 | 形狀矩陣範例 | 接口與機制補償 | 對多伴侶容忍度 |
| :--- | :--- | :--- | :--- | :--- |
| 普通好友 NPC | 3–4 格 | 既有形狀不變 | 維持 Batch B 的 1–2 色插頭 | 無影響 |
| 獨立通達型（`independent`） | 4–5 格（約 8%–10%） | `2×2` 或 5 格 `L` | 省格好排、婚後追加 1 條 `omni` 邊 | 高（曝光檢定難度較低） |
| 甜蜜黏人型（`affectionate`） | 8–9 格（約 16%–18%） | `2×4` 或 9 格大 `L` | 額外附帶 `omni` 萬用邊、共鳴加成高一檔 | 中（需高社交或贈禮安撫） |
| 高佔有慾型（`possessive`） | 11–12 格（約 22%–25%） | 11 格巨型 `U` 型或 12 格 `H` 型 | 凹槽可嵌 1–2 個活動；貼合 2 邊額外 +15%、貼合 3 邊以上額外 +30%；最強枕邊人光環 | 極低（曝光必觸發重度《豪門修羅場》） |
| 首富紅顏知己（未分私邸） | 6 格（約 12%） | `2×3` | 需高額每回合供養費，未放背包會掉忠誠度 | — |
| 首富紅顏知己（已分私邸） | 3–4 格（約 6%–8%） | 還原為原 NPC 基礎尺寸 | 供養費降至 35%、忠誠度每回合正成長 | — |

技術邊界與規則細節如下：

1. 54 位 NPC 依人設於 `data/family_and_marriage.json` 全數分配 `attachmentStyle`，比例大致控制在獨立型約 40%、黏人型約 40%、高佔有慾型約 20%，確保玩家在不同圈層皆有多元選擇。
2. 巨型 `U` 型（寬 5 高 3、中間挖空 `3×2`）與 `H` 型（寬 5 高 3、上下各挖空 `1×3`）均支援 Batch B 既有的 `rotateShape` 四方向旋轉與邊緣插頭同步旋轉。`findPortConnection` 須改為統計雙方全部相鄰插頭邊數 `sharedEdgeCount`，不再於找到首條邊後提前返回，藉此精準觸發 2 邊與 3 邊凹槽環抱倍率。
3. 首富多紅顏解鎖門檻為「已婚或戀愛中，且總資產達 `$10 億` 或已開啟家族辦公室」，上限 3 位。可分配私邸資產對應 `data/wealth.json` 中的豪宅與島嶼遊艇（`lux_villa`、`lux_sky_penthouse`、`lux_ski_chalet`、`lux_chateau`、`lux_royal_castle`、`lux_grand_estate`、`lux_private_island`、`lux_archipelago_kingdom`、`lux_superyacht`），每棟資產同一時間僅可分配給 1 位紅顏。
4. 每回合結算依「紅顏數量 × 基礎權重 × 正宮依戀係數 − 社交等級減免」計算曝光機率。若玩家已聘請 `staff_pr`（公關與律政團隊），曝光風險再降 35%，且爆發《豪門修羅場：贍養費與輿論風暴》時好感與世俗分懲罰減半。
5. 上回合套用安全保護：當 NPC 因剛升級戀愛或結婚導致方塊變大，`applyLastTurnLayout` 若發現原座標越界或與強制事項碰撞，須安全跳過該方塊並保留於待放列，不得重疊放置或拋出例外。

### 4. 子女養成、保姆縮格與三代同堂反哺

子女系統著重「帶娃期佔格取捨」與「晚年成長回報」的長週期反差，不增加繁瑣微操。

1. 生育與領養條件：玩家年齡介於 23 至 55 歲且已婚（或單身滿 30 歲且資產達 `$500 萬` 選擇正式領養），最多育有 2 名子女。孩子誕生時可自訂姓名或隨機產生，自動繼承「玩家或配偶當下最高技能」作為 `talentSkill`。
2. 親子陪伴方塊與保姆縮格：子女 0 至 12 歲期間，時間背包生成 1 枚專屬「親子陪伴」方塊，預設 4 格（`2×2`）、四邊皆為 `omni` 萬用接口，可直接貼合玩家任意活動並提供額外互動增益。每名子女可獨立開啟頂級保姆外判（每回合扣款 `$80,000`），開啟後該方塊縮小為 2 格（`1×2`），大幅釋放成年期拼盤空間；若該回合有放入完整 4 格親自陪伴，`talentScore` 與 `bond` 成長為全額，保姆縮格狀態則為 65% 成長，未放入則親密度緩降。
3. 五大成長里程碑：
   - 0 歲 `birth`（新生命降臨）：慶祝誕生，若父母健在觸發長輩見孫祝福與紅包。
   - 4 歲 `enlightenment`（抓周與天賦啟蒙）：選擇啟蒙方向，可微調或強化 `talentSkill`。
   - 14 歲 `teen`（青春期岔路抉擇）：子女步入少年期，親子方塊自 13 歲起退場（0 格），事件抉擇影響心態與天賦衝刺。
   - 22 歲 `career`（成年畢業與立業）：依 `talentSkill` 與最終 `talentScore` 動態評定職業頭銜；若 `talentScore ≥ 85` 獲封「世代神童」並寫入 `meta.familyArchive.prodigyChildrenCount`。
   - 30 歲 `legacy`（三代同堂與反哺）：若 `bond ≥ 80`，子女每回合開始反哺現金與世俗分、協助減緩晚年壓力；若玩家已成立家族辦公室，成材子女可直接兼任「家族傳承席位」，額外強化被動收益並寫入終局傳記。

### 5. UI 互動、事件立繪疊加與終局整合

1. 聯絡簿與人物詳情卡：新增依戀類型徽章（獨立／黏人／高佔有慾）與預估膨脹格數標示；依階段動態切換「告白」「訂婚」「籌辦婚禮」「安排私邸」「協議離婚」行動按鈕，未達門檻時清楚顯示缺少條件（好感、年齡或資產）。
2. 婚禮籌辦彈窗：以 4 張卡片呈現各檔婚禮，已持有對應豪宅或海島時高亮顯示折後價與專屬場地名稱，點擊確認即刻扣款並切入婚禮 CG 事件演出。
3. 家庭與子女管理面板：於房間主介面頂欄新增「家庭」入口（已婚、有紅顏或有子女後高亮）。內部採雙分頁：首頁顯示正宮光環、結婚週年、離婚入口、紅顏私邸分配下拉選單與曝光風險儀表；次頁顯示子女卡、天賦與親密度進度條、保姆開關與已達成里程碑。
4. 事件彈窗立繪合成：針對 `data/family_and_marriage.json` 事件，支援讀取 `overlayNpcRole`（`spouse`、`partner`、`parents`），自動把對應角色的既有立繪疊合於新 CG 之上，並將文案中的 `{{spouseName}}`、`{{childName}}`、`{{venueName}}`、`{{partnerName}}` 替換為即時數值。
5. 時間背包視覺升級：支援 `U`/`H` 型非實心矩形方塊的正確格線繪製與旋轉預覽；當活動嵌入凹槽達成 2 邊或 3 邊相鄰時，光橋顯示金色強化光暈與「環抱連攜 +15% / +30%」提示；親子方塊於右上角標示孩子姓名與「保姆縮格」徽章。
6. 存檔卡片與觀測者記憶室：Save / Load 槽位卡片同步補齊配偶姓名與子女數量；觀測者記憶室新增「家族傳承」區塊，呈現跨周目已婚伴侶圖鑑與成材子女累積紀錄；終局結算頁追加家族與子孫傳記段落。

## 四、分階段施工順序

開發作業分為四個序列階段，每階段完成後立即執行對應層級驗證，避免後期集中排錯。

1. 階段一（資料與素材建置）：撰寫 `data/family_and_marriage.json`、生成並壓縮檢驗 8 張新 CG、更新 `data/assets_manifest.json` 與 `js/main.js` 載入表，執行 JSON 結構與圖檔存在性檢核。
2. 階段二（狀態、背包與引擎實作）：依序更新 `js/state.js`、`js/wealth.js`、`js/backpack.js` 與 `js/engine.js`，完成後撰寫並跑通 `tests/test_batch_c_family.mjs` 專項單元測試與既有 `tests/test_batch_b_backpack.mjs` 回歸測試。
3. 階段三（前端 UI 與視覺整合）：更新 `index.html`、`css/style.css`、`js/ui_room.js` 與 `js/main.js`，接通聯絡簿婚戀按鈕、婚禮彈窗、家庭面板、事件立繪疊加與背包 `U`/`H` 型凹槽高亮。
4. 階段四（全量壓測與實機 E2E 驗收）：新增 `tests/stress_family_marriage.mjs` 與 `tests/e2e.mjs` Suite 14，連跑既有壓測與全部 14 套 CDP E2E，檢視實機截圖確認排版零跑版與零 Console 錯誤。

## 五、自動化測試驗收清單

驗收採四層防線，所有指令均於專案根目錄 `C:\Users\louie\OneDrive\Desktop\DSH\人生` 執行，全數綠燈方視為 Batch C 交付完成。

### 層級 1：靜態語法、資料完整性與資源檢核

| 編號 | 檢查項目 | 執行方式 | 通過標準 |
| :--- | :--- | :--- | :--- |
| T1-1 | 全部 JS 模組語法檢查 | `node --check js/*.js` | 全部 8 支核心 JS 檔 0 語法錯誤 |
| T1-2 | 全部 JSON 資料解析與 Schema 檢查 | Node 驗證腳本掃描 `data/*.json` | 全部 15 支 JSON 合法解析；`family_and_marriage.json` 包含 4 檔婚禮、5 套配偶光環、5 個子女里程碑與 18 則以上事件 |
| T1-3 | 54 位 NPC 依戀類型覆蓋率 | 交叉比對 `data/npcs.json` 與 `family_and_marriage.json` | 54/54 位 NPC 皆有合法 `attachmentStyle` 且每種膨脹形狀座標非空、無重複格 |
| T1-4 | 8 張新 CG 資產與清單對齊 | 檔案存在性與非空位元組檢查 | 8 張 `assets/game/cg/events/cg_*.png` 全數存在、解析度與長寬比正確，且全部註冊於 `data/assets_manifest.json` |
| T1-5 | 豪宅與私邸 ID 參照一致性 | 交叉比對 `family_and_marriage.json` 與 `data/wealth.json` | 婚禮折扣清單與私邸白名單內所有 `lux_*` ID 100% 存在於 `wealth.json` |

### 層級 2：Batch C 專項單元測試（`tests/test_batch_c_family.mjs`）

比照 `tests/test_batch_b_backpack.mjs` 結構建立純 Node ES Module 單元測試，至少涵蓋以下 10 組斷言案例：

| 案例編號 | 測試主題 | 核心驗證斷言 |
| :--- | :--- | :--- |
| U-01 | 戀愛四階段與門檻鎖定 | 好感 59 不可曖昧、60 曖昧、70 告白轉 `dating` 且同步 `relationship='lover'`、未滿 22 歲不可訂婚／求婚、滿 22 歲且好感 85／90 正常解鎖 |
| U-02 | 多戀人《攤牌之夜》 | 同時有 2 位以上戀人求婚必先觸發攤牌；選「真誠告別」平和轉摯友且 `jealousyResolved=true`；選「強行隱瞞」低社交必罰好感並累加 `shurabaTotal` |
| U-03 | 4 檔婚禮折扣與父母祝福 | 持有 `lux_chateau` 時 `luxury_estate` 實付 5 折；持有 `lux_private_island` 時 `private_island` 實付 4 折；父母已修復且健在時觸發額外紅包與祝福標記 |
| U-04 | 依戀膨脹與 `U`/`H` 旋轉碰撞 | `independent` 4–5 格、`affectionate` 8–9 格、`possessive` 11–12 格；`U` 與 `H` 型旋轉 0/90/180/270 度格數不變、邊界碰撞判定精準、配偶自動取得 `omni` 邊 |
| U-05 | 凹槽環抱多邊連攜倍率 | 活動嵌入 `possessive` 凹槽貼合 1 邊為基準、貼合 2 邊觸發 +15%、貼合 3 邊以上觸發 +30%；`applyLastTurnLayout` 遇方塊膨脹越界時安全退回不拋錯 |
| U-06 | 首富紅顏門檻與私邸減格 | 資產低於 10 億且無家族辦公室時鎖定；達標後可納最多 3 位紅顏；未分私邸為 6 格、分配 `lux_villa` 後縮至 3–4 格且供養費降至 35%，同一私邸不可重複分配 |
| U-07 | 曝光風險與 `staff_pr` 減傷 | 正宮為 `possessive` 時曝光率高於 `independent`；聘請 `staff_pr` 後曝光風險下降 35% 且修羅場好感與世俗分扣減減半 |
| U-08 | 子女養成與保姆縮格 | 0–12 歲生成 4 格 `omni` 親子方塊；開保姆每回合扣 `$80,000` 並縮至 2 格；13 歲自動退場為 0 格；依序觸發 0/4/14/22/30 歲 5 里程碑且 `talentScore≥85` 記為神童、30 歲高親密度觸發反哺 |
| U-09 | 離婚與再婚流程 | 離婚正確結算贍養費、還原前配偶方塊尺寸、解除光環且保留既有子女；之後可對新對象告白、訂婚並二次完婚 |
| U-10 | 舊存檔遷移與 Meta 分離 | 載入缺少 `marriage`/`children`/`familyArchive` 的舊存檔物件時 `normalizeRun`/`normalizeMeta` 無痛補齊；讀檔回溯單局不洗掉 `meta.familyArchive` 已解鎖配偶圖鑑 |

### 層級 3：零回歸與長週期壓測

| 編號 | 測試腳本 | 執行目標 | 通過標準 |
| :--- | :--- | :--- | :--- |
| S-01 | `node tests/test_batch_b_backpack.mjs` | 驗證 Batch B 四色插頭、先放先得與 49 格演算法零破壞 | 8/8 全數通過 |
| S-02 | `node tests/stress_lifecycle.mjs` | 21 局 6→50 歲全生命週期動態壓測 | 21/21 局完成，0 未預期例外、0 NaN、0 卡死 |
| S-03 | `node tests/stress_skill_mastery.mjs` | 11 流派 6→80 歲連跑 3 輪宗師平衡壓測 | 連跑 3 輪 11/11 全數通過，宗師達標率與數值零退化 |
| S-04 | `node tests/stress_family_marriage.mjs`（新增） | 專項 6→80 歲三種典型家族場景（平民高佔有慾配偶、首富一正宮二紅顏二子女、離婚再婚與三代同堂）各跑 5 輪共 15 局 | 15/15 局順利抵達終局；背包方塊無重疊越界、子女 5 里程碑與終局傳記正常產出、財務無 NaN 或溢位 |

### 層級 4：Chrome CDP 實機 E2E（`tests/e2e.mjs --screenshots`）

保留既有 Suite 1 至 Suite 13 全數通過（0 console error、0 pageerror、0 failed request），並新增 **Suite 14：Batch C 戀愛深化、婚禮、佔有慾膨脹方塊與子女養成全流程**，驗證下列實機互動與截圖：

1. 開啟聯絡簿完成告白與訂婚狀態更新，確認依戀類型標籤與格數預覽正確顯示。
2. 開啟婚禮籌辦彈窗，驗證持有私人海島或古堡莊園時顯示折後價格，完成婚禮並確認 CG 與配偶立繪疊加正常載入（HTTP 200，無破圖），輸出截圖 `tests/screenshots/18_batch_c_wedding_modal.png`。
3. 進入時間背包頁，拖放高佔有慾配偶 `U`/`H` 型方塊並將活動嵌入凹槽，驗證金色環抱連攜高亮與右側結算明細生效；同步驗證 0–12 歲親子方塊顯示與切換保姆縮格（4 格變 2 格），輸出截圖 `tests/screenshots/19_batch_c_possessive_backpack.png`。
4. 開啟家庭與子女管理面板，完成首富紅顏私邸分配（確認方塊減格與風險值更新）、檢視子女成長里程碑與保姆開關，並檢查觀測者記憶室 `familyArchive` 與手動存檔槽摘要更新，輸出截圖 `tests/screenshots/20_batch_c_family_children.png`。
5. 人工檢視全部 3 張新增截圖，確認文字不重疊、按鈕不超出視窗、插頭與光橋對齊格線，且所有 14 套 E2E 零錯誤收尾。
