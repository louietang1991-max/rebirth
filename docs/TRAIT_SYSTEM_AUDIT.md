# 《人生》詞條系統深度檢視與改進建議

詞條對遊戲確實有實質幫助，但在中後期呈現兩極化問題：已接線的倍率與回血回精詞條因為無上限疊加而過度膨脹，同時仍有 7 項詞條效果只寫在資料檔裡、引擎從未讀取，另外還有 4 個健康上限詞條在 HUD 與多數結算中漏算。

## 三套詞條系統並存的現況

目前遊戲同時運作三套詞條機制，彼此的取得方式、上限與命名並不一致。

1. 通用與先後天詞條（`data/traits.json`，共 40 個，存於 `run.traits`）：開局與遊戲內達成條件自動解鎖，沒有裝備數量上限，全部永久疊加。
2. NPC 借用詞條（`data/npcs.json`，共 64 位角色，存於 `run.borrowedNpcIds`）：好感達標後挑選裝備，受限於借用槽位上限，是三套之中最有流派構築感的一套。
3. 動態覺醒特質（`data/living_room_and_perks.json`，共 9 個，存於 `run.awakenedTraits`）：Batch E 新增，依單局行為里程碑觸發，同樣無槽位限制。

## 詞條對遊戲的實質幫助有多大

已接線的詞條對單局數值影響非常大，甚至會改寫三維壓力與經濟節奏。

在通用詞條方面，5 項技能經驗倍率、工作收入倍率、世俗分倍率、刮刮卡加分、以及每回合健康／精力／心態回復均已在 `js/engine.js` 實際運作。由於這 40 個詞條採連乘疊加且沒有裝備上限，若玩家在二、三周目累計拿到多數詞條，理論極值會膨脹到工作收入 6.05 倍、世俗分 6.58 倍、學習經驗 5.28 倍、刮刮卡 +47 分，且每回合免費回復心態 +36、精力 +27、健康 +22。這會直接稀釋 Batch F 建立的三維管理與過勞抉擇。

在 NPC 借用詞條方面，絕大多數已由 `js/vitals.js` 的 `getActiveBorrowedTraitEffects` 統一接線。特別是 Batch H 新增的 10 位殿堂名流詞條，涵蓋三維破百上限、低谷免懲罰護盾、死劫減難、奢華品 88 折、投資獲利 +20%、地緣危機減半傷、世界專案加速與 74 歲 ARK-OS 真相捷徑，對高階局數有明顯的策略差異。

## 檢視出的 4 類實作缺口

1. 7 個資料已定義但引擎未接線的空頭效果
   通用詞條中有 4 個欄位在 `js/` 內完全沒有被讀取：`oracleHistory`（預言之心）、`randomEventInsight`（留白觀察者）、`artMoodMultiplier`（藝術家靈魂）與 `viennaAffectionCap`（畫框束縛）。動態覺醒特質中有 3 個欄位雖在 `js/perks_and_crisis.js` 彙總，但沒有任何下游模組呼叫：`healthDecayReduction`（鋼鐵之軀覺醒）、`artOutputBonus`（殿堂美學魂）與 `workIncomeBonus`（實業鐵人王）。

2. 4 個健康上限詞條在 HUD 與多數情境失效
   `js/vitals.js` 的 `getStatCaps(run, gameData, traitEffects)` 在 `js/main.js`、`js/ui_room.js`、`js/wealth.js` 等多處呼叫時未傳入 `traitEffects`。函式內部的保底邏輯只檢查了 `trait_iron_body`（+15），漏掉 `trait_marathon_runner`（+20）、`trait_crisis_survivor`（+22）、`trait_longevity_secret`（+30）與 `trait_ark_witness`（+35）。玩家拿到長壽養生術等詞條後，HUD 健康上限不會同步上升。

3. 通用詞條與動態覺醒特質 ID 完全撞名
   Batch E 的 9 個覺醒特質沿用了 `data/traits.json` 前 9 個基礎詞條的相同 ID（如 `trait_iron_body`、`trait_frame_bound`），但名稱與數值卻完全不同。例如 `trait_frame_bound` 在通用詞條是「畫框束縛」，在覺醒特質則是正向的「破框行者」，不僅容易誤讀，也讓跨模組查詢變得脆弱。

4. 少數 NPC 借用詞條採硬編碼或漏接
   蘇晴的 `energyCostMult` 與陳秘書的 `cioBonusMult` 分別寫死在 `js/backpack.js` 與 `js/wealth.js` 檢查角色 ID，並未走共用的借用詞條彙總表；而 `materialShift` 欄位則完全沒有對應邏輯。

## 體驗面痛點與具體改進建議

玩家在遊玩過程中之所以常感覺「詞條好像沒什麼感」，主要不是沒有加成，而是沒有取捨決策，也看不到即時回饋。建議按以下優先順序整理：

1. 修補既有接線缺口與 `getStatCaps` 漏算（低風險、立即見效）
   讓 `getStatCaps` 直接讀取 `gameData.traits` 彙總所有 `maxHealth` 詞條；把上述 7 個未接線效果全部接入對應系統（`healthDecayReduction` 接入中晚年健康衰減、`artOutputBonus` 與 `artMoodMultiplier` 接入藝術活動結算、`workIncomeBonus` 接入工作收入、`oracleHistory` 接入市場與歷史預警、`randomEventInsight` 於事件卡顯示選項檢定提示），並將蘇晴與陳秘書改由共用借用詞條表驅動。

2. 解除兩套詞條 ID 撞名並整理層級定位
   將 9 個動態覺醒特質改用 `awaken_*` 獨立 ID（並於 `normalizeRun` 保留舊存檔遷移），讓三套系統的職責切乾淨：先後天詞條負責「主角流派構築」、覺醒特質負責「單局里程碑稱號」、NPC 借用詞條負責「人脈協同外掛」。

3. 為通用詞條導入「裝備槽位 + 倍率軟上限」
   與其讓 40 個詞條無限疊乘把後期數值撐爆，建議將開局／劇情詞條保留為常駐天賦，其餘成長解鎖詞條改為「最多同時啟用 6 個核心詞條（可隨時於書架替換，或隨周目解鎖第 7–8 格）」，並把單項經驗與收入倍率設為軟上限（例如 2.2 倍以上採折減）。如此能讓玩家真正思考本局要配「學霸衝宗師」、「首富複利流」還是「高齡養生流」，也不會毀掉 Batch F 的三維策略壓力。

4. 補齊可感知的數值回饋介面
   在書架詞條頁頂部新增「當前詞條總加成面板」，一次列出目前生效的經驗倍率、收入倍率、每回合三維回復與刮刮卡加值；同時在刮刮卡公式列與回合結算摘要中，標註來自詞條與 NPC 借用的具體貢獻，讓玩家每次配裝都能立刻看見差異。
