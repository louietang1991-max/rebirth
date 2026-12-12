/**
 * tests/test_npc_crises.mjs
 * 驗收 4 位核心 NPC 命運死劫救援線（林澈 26 歲、黃詠詩 32 歲、蘇映雪 38 歲、陳醫生 47 歲）：
 * 1. 定義完整性與 CG 檔案零斷鏈
 * 2. 對應年齡準時觸發且不重複觸發
 * 3. 救援失敗／旁觀嚴格永久退場（清理背包／詞條／合夥／配偶／紅顏／訪客，並全面封鎖再互動）
 * 4. 寫入未竟之約遺信與跨周目宿命記憶，二周目提前 2 年啟動預警（一周目不劇透）
 * 5. 救援成功（高門檻／刮刮卡／波斯權杖免檢定斡旋）直接結識、好感達標、補完前世遺信、免門檻借詞條
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

function assert(cond, msg) {
  if (!cond) {
    console.error('FAIL:', msg);
    process.exit(1);
  }
}

const storage = new Map();
globalThis.localStorage = {
  getItem: (k) => (storage.has(k) ? storage.get(k) : null),
  setItem: (k, v) => storage.set(k, String(v)),
  removeItem: (k) => storage.delete(k),
  clear: () => storage.clear(),
};

const { createDefaultMeta, createInitialRun } = await import('../js/state.js');
const {
  NPC_CRISIS_DEFS,
  isNpcDeceased,
  isNpcRescued,
  getNpcCrisisStatusForUi,
} = await import('../js/npc_crises.js');
const {
  pickPendingEvents,
  augmentCrisisEventChoices,
  resolveEventChoice,
  getOracleHints,
  getObserverMemorySummary,
  updateNpcMeetings,
} = await import('../js/engine.js');
const {
  confessToNpc,
  proposeEngagement,
  holdWedding,
  assignSecretPartner,
} = await import('../js/family.js');
const {
  toggleBorrowNpcTrait,
  assignPartnerSeat,
} = await import('../js/wealth.js');
const { generateTurnVisitors } = await import('../js/room_life.js');
const { applyLastTurnLayout } = await import('../js/backpack.js');

function loadJson(rel) {
  return JSON.parse(fs.readFileSync(path.join(ROOT, 'data', rel), 'utf8'));
}
const data = {
  activities: loadJson('activities.json'),
  npcs: loadJson('npcs.json'),
  events: loadJson('events.json'),
  traits: loadJson('traits.json'),
  wealth: loadJson('wealth.json'),
  dialogues: loadJson('dialogues.json'),
  parentsArc: loadJson('parents_arc.json'),
  skillMastery: loadJson('skill_mastery.json'),
  backpackPorts: loadJson('backpack_ports.json'),
  npcSocial: loadJson('npc_social.json'),
  familyAndMarriage: loadJson('family_and_marriage.json'),
  venturesAndMarkets: loadJson('ventures_and_markets.json'),
  legacyAndEndings: loadJson('legacy_and_endings.json'),
  livingRoomAndPerks: loadJson('living_room_and_perks.json'),
  pets: loadJson('pets.json'),
  vitalsBalance: loadJson('vitals_balance.json'),
  expeditions: loadJson('expeditions.json'),
};

console.log('=== 1. 驗證 4 位核心 NPC 死劫定義與素材完整性 ===');
assert(NPC_CRISIS_DEFS.length === 4, `預期 4 位死劫角色，實際 ${NPC_CRISIS_DEFS.length}`);
const expectedPairs = [
  ['golden_npc_linche', 26],
  ['golden_npc_rachel', 32],
  ['apex_su_yingxue', 38],
  ['golden_npc_ethan', 47],
];
for (const [npcId, age] of expectedPairs) {
  const def = NPC_CRISIS_DEFS.find((d) => d.npcId === npcId);
  assert(def && def.triggerAge === age, `缺少或年齡錯誤：${npcId} @ ${age}`);
  const npcObj = (data.npcs || []).find((n) => n.id === npcId);
  assert(npcObj, `npcs.json 找不到 ${npcId}`);
  const cgFull = path.join(ROOT, def.cg);
  assert(fs.existsSync(cgFull), `死劫 CG 檔案不存在：${cgFull}`);
}
console.log('PASS: 4 位核心 NPC 死劫（林澈26/黃詠詩32/蘇映雪38/陳醫生47）與 CG 全部就緒');

console.log('=== 2. 驗證一周目無提前劇透、觸發死劫與救援失敗永久退場 ===');
const meta = createDefaultMeta();
const run1 = createInitialRun(meta, data);

// 24 歲一周目不應看到林澈預警
run1.age = 24;
const stBefore = getNpcCrisisStatusForUi(run1, meta, 'golden_npc_linche');
assert(stBefore && stBefore.status !== 'warning', '一周目未見證過死劫不應提前預警');
const oracleRun1 = getOracleHints(run1, meta, data);
assert(!oracleRun1.some((h) => typeof h === 'string' && h.includes('林澈')), '一周目未見證過不應出現 NPC 死劫預警');

// 先讓玩家與林澈成為戀人＋配偶＋放入背包＋借用詞條＋擔任合夥席位，測試離世時全數安全清理
run1.age = 26;
run1.npcState.golden_npc_linche = {
  met: true,
  affection: 95,
  companionCount: 6,
  unlockedStages: [1, 2, 3],
  relationship: 'lover',
  questCompleted: false,
  moneyTrapped: false,
};
run1.marriage = {
  stage: 'married',
  spouseId: 'golden_npc_linche',
  weddingTier: 'luxury_mansion',
  marriedAtAge: 24,
  anniversaryCount: 2,
};
run1.borrowedNpcIds = ['golden_npc_linche'];
run1.wealth.partnerSeats = { ceo: 'golden_npc_linche', cio: null, cmo: null };
run1.backpack.placedBlocks.push({
  uid: 'test_linche_uid',
  isNpcBlock: true,
  npcId: 'golden_npc_linche',
  x: 0,
  y: 0,
  rotation: 0,
});
run1.backpack.lastTurnLayout = [{ isNpcBlock: true, npcId: 'golden_npc_linche', x: 0, y: 0, rotation: 0 }];

const pending26 = pickPendingEvents(run1, meta, data, {});
const lincheEv = pending26.find((e) => e.id === 'npc_crisis_linche_26');
assert(lincheEv, '26 歲應準時觸發林澈死劫事件');

// 選最後一項「旁觀退縮」→ 永久退場
const abandonChoice = lincheEv.choices.find((c) => c.npcCrisisAction?.onPass === 'deceased');
assert(abandonChoice, '死劫事件應具備旁觀選項');
const abandonRes = resolveEventChoice(run1, meta, data, lincheEv, abandonChoice, null);
assert(abandonRes.npcCrisisOutcome?.outcome === 'deceased', '選旁觀應判定為 deceased');
assert(isNpcDeceased(run1, 'golden_npc_linche'), '林澈應標記為永久離世');
assert(!run1.backpack.placedBlocks.some((it) => it.isNpcBlock && it.npcId === 'golden_npc_linche'), '離世 NPC 必須自動移出背包');
assert(!run1.borrowedNpcIds.includes('golden_npc_linche'), '離世 NPC 必須自動卸除借用詞條');
assert(run1.wealth.partnerSeats.ceo === null, '離世 NPC 必須自動移出家族合夥席位');
assert(run1.marriage.stage === 'widowed' && run1.marriage.spouseId === null, '已婚配偶離世應安全轉為喪偶狀態');
assert(meta.knownNpcCrises.includes('npc_crisis_linche_26'), '死劫應刻入跨周目記憶');
assert((meta.unsentLetters || []).some((l) => l.npcId === 'golden_npc_linche' && !l.fulfilled), '離世應留下未竟之約遺信');

// 驗證本局所有互動路徑全面封鎖
assert(!confessToNpc(run1, meta, 'golden_npc_linche', data).ok, '已故 NPC 不可告白');
assert(!proposeEngagement(run1, meta, 'golden_npc_linche', data).ok, '已故 NPC 不可求婚');
assert(!holdWedding(run1, meta, 'golden_npc_linche', 'mansion', data).ok, '已故 NPC 不可辦婚禮');
assert(!assignSecretPartner(run1, meta, 'golden_npc_linche', data).ok, '已故 NPC 不可設為紅顏');
assert(!toggleBorrowNpcTrait(run1, 'golden_npc_linche', data).ok, '已故 NPC 不可借詞條');
run1.wealth.tier = 'billionaire';
assert(!assignPartnerSeat(run1, 'ceo', 'golden_npc_linche', data).ok, '已故 NPC 不可擔任合夥人');
const visitors = generateTurnVisitors(run1, data);
assert(!visitors.some((v) => v.id === 'golden_npc_linche'), '已故 NPC 不可作為房間訪客出現');
const restoreRes = applyLastTurnLayout(run1, data);
assert(!run1.backpack.placedBlocks.some((it) => it.isNpcBlock && it.npcId === 'golden_npc_linche'), `還原上回合陣型不可把已故 NPC 放回背包（placed=${restoreRes.placed}）`);

// 同局不可重複觸發林澈死劫
const pending26Again = pickPendingEvents(run1, meta, data, {});
assert(!pending26Again.some((e) => e.id === 'npc_crisis_linche_26'), '同局不可重複觸發同一死劫');
console.log('PASS: 救援失敗永久退場＋全管道封鎖＋遺信與宿命刻錄驗證通過');

console.log('=== 3. 驗證二周目提前 2 年宿命預警＋高門檻無傷救援＋補完遺信＋免門檻借詞條 ===');
meta.runCount = 2;
const run2 = createInitialRun(meta, data);
run2.age = 24;
const stRun2Warn = getNpcCrisisStatusForUi(run2, meta, 'golden_npc_linche');
assert(stRun2Warn && stRun2Warn.status === 'warning', '二周目 24 歲應啟動林澈 26 歲死劫預警');
const oracleRun2 = getOracleHints(run2, meta, data);
assert(oracleRun2.some((h) => typeof h === 'string' && h.includes('宿命死劫預警') && h.includes('林澈')), '二周目預警列表應包含林澈死劫');

// 26 歲：即使本局未結識林澈，高門檻無傷救下後直接結識＋高好感＋補完遺信＋免門檻借詞條
// 26 歲：驗證「林澈必須本局已結識才觸發死劫」
run2.age = 26;
run2.npcState.golden_npc_linche = { met: false, affection: 0, companionCount: 0, relationship: 'friend', unlockedStages: [] };
assert(
  !pickPendingEvents(run2, meta, data).some((e) => e.id === 'npc_crisis_linche_26'),
  '本局未結識林澈時，26 歲不應觸發林澈死劫或使其退場'
);
assert(!isNpcDeceased(run2, 'golden_npc_linche'), '未結識林澈不可無故標記離世');

// 結識林澈後，26 歲才準時觸發死劫並透過高門檻無傷救下＋補完遺信＋免門檻借詞條
run2.npcState.golden_npc_linche.met = true;
run2.skills.invest = 75;
run2.money = 1200000;
const ev2 = pickPendingEvents(run2, meta, data).find((e) => e.id === 'npc_crisis_linche_26');
assert(ev2 && ev2.knownFromPrev, '二周目應標記 knownFromPrev');
const highRescue = ev2.choices.find((c) => !c.requireCheck && c.npcCrisisAction?.onPass === 'rescue');
assert(highRescue && !highRescue.disabled, '達標後高門檻無傷救援應解鎖');
const rescueRes = resolveEventChoice(run2, meta, data, ev2, highRescue, null);
assert(rescueRes.npcCrisisOutcome?.outcome === 'rescued', '高門檻救援應成功');
assert(isNpcRescued(run2, 'golden_npc_linche'), '林澈應標記為本局救回');
assert(run2.npcState.golden_npc_linche?.met === true, '救下未結識角色應直接結識');
assert(run2.npcState.golden_npc_linche.affection >= 78, '救下角色好感應 >= 78');
assert(meta.rescuedNpcCrises.includes('npc_crisis_linche_26'), '跨周目應記錄已救回林澈');
assert((meta.unsentLetters || []).some((l) => l.npcId === 'golden_npc_linche' && l.fulfilled), '救下角色應自動補完前世遺信');

// 把好感手動調低至 40，驗證逆命羈絆仍可免好感門檻借詞條
run2.npcState.golden_npc_linche.affection = 40;
const borrowRes = toggleBorrowNpcTrait(run2, 'golden_npc_linche', data);
assert(borrowRes.ok && borrowRes.equipped, '逆命救回之角色應免除好感門檻即可借用詞條');
console.log('PASS: 二周目預警＋無傷救援＋直接結識＋補完遺信＋免門檻借詞條驗證通過');

console.log('=== 4. 驗證黃詠詩(32)、蘇映雪(38)、陳醫生(47) 與波斯權杖免檢定斡旋 ===');
// 黃詠詩 32 歲（未結識 → 突發新聞模式）：僅限跨界資本匿名支援或隔屏哀悼，不可出現親赴碼頭熟人選項
run2.age = 32;
run2.npcState.golden_npc_rachel = { met: false, affection: 0, companionCount: 0, relationship: 'friend', unlockedStages: [] };
const rachelNewsEv = pickPendingEvents(run2, meta, data).find((e) => e.id === 'npc_crisis_rachel_32');
assert(rachelNewsEv && rachelNewsEv.isNewsMode === true, '未結識黃詠詩時，32 歲應以突發新聞模式觸發');
assert(rachelNewsEv.title.includes('突發新聞'), '未結識黃詠詩新聞事件標題應標示突發新聞');
assert(!rachelNewsEv.choices.some((c) => c.id === 'rachel_dock_cover'), '未結識黃詠詩新聞模式不應出現親赴碼頭接應的熟人選項');

// 結識黃詠詩後，才解鎖完整現場救援線；刮刮卡檢定失敗 → 永久退場
run2.npcState.golden_npc_rachel.met = true;
const rachelEv = pickPendingEvents(run2, meta, data).find((e) => e.id === 'npc_crisis_rachel_32');
assert(rachelEv && !rachelEv.isNewsMode, '已結識黃詠詩時應觸發親身救援模式');
const riskChoice = rachelEv.choices.find((c) => c.requireCheck && c.npcCrisisAction?.onPass === 'rescue');
assert(riskChoice && riskChoice.requireCheck, '拼死一搏選項應需要刮刮卡檢定');
const rachelFail = resolveEventChoice(run2, meta, data, rachelEv, riskChoice, { passed: false, total: 5 });
assert(rachelFail.npcCrisisOutcome?.outcome === 'deceased', '刮刮卡檢定失敗應導致黃詠詩永久退場');
assert(isNpcDeceased(run2, 'golden_npc_rachel'), '黃詠詩應標記離世');

// 蘇映雪 38 歲（未結識 → 娛樂頭條新聞模式）：裝備波斯權杖或白衣騎士資本跨界救人＋直接結識影后
run2.age = 38;
run2.expedition = run2.expedition || {};
run2.expedition.ownedRelics = ['relic_persian_scepter'];
run2.expedition.equippedRelics = ['relic_persian_scepter'];
run2.expedition.scepterMediationUsed = false;
const suEv = pickPendingEvents(run2, meta, data).find((e) => e.id === 'npc_crisis_su_yingxue_38');
assert(suEv && suEv.isNewsMode === true && suEv.title.includes('娛樂頭條'), '未結識蘇映雪時，38 歲應以娛樂頭條新聞模式觸發');
assert(!suEv.choices.some((c) => c.id === 'su_yingxue_expose_and_save'), '未結識蘇映雪新聞模式不應出現直衝片場熟人選項');
const aug = augmentCrisisEventChoices(run2, [suEv], data)[0];
const scepterChoice = aug.choices.find((c) => c.isScepterMediation);
assert(scepterChoice && !scepterChoice.requireCheck, '裝備波斯權杖應自動注入免檢定斡旋救人選項');
const suRes = resolveEventChoice(run2, meta, data, suEv, scepterChoice, null);
assert(suRes.npcCrisisOutcome?.outcome === 'rescued', '波斯權杖斡旋應免檢定救下蘇映雪');
assert(run2.npcState.apex_su_yingxue?.met === true && !isNpcDeceased(run2, 'apex_su_yingxue'), '蘇映雪應直接結識並存活');
assert(run2.expedition.scepterMediationUsed === true, '波斯權杖免檢定次數應標記已消耗');

// 陳醫生 47 歲：未結識時嚴格不觸發；結識後觸發且刮刮卡檢定成功 → 救回
run2.age = 47;
run2.npcState.golden_npc_ethan = { met: false, affection: 0, companionCount: 0, relationship: 'friend', unlockedStages: [] };
assert(
  !pickPendingEvents(run2, meta, data).some((e) => e.id === 'npc_crisis_ethan_47'),
  '本局未結識陳醫生時，47 歲不應觸發陳醫生死劫或使其退場'
);
run2.npcState.golden_npc_ethan.met = true;
const ethanEv = pickPendingEvents(run2, meta, data).find((e) => e.id === 'npc_crisis_ethan_47');
assert(ethanEv && !ethanEv.isNewsMode, '已結識陳醫生時 47 歲應觸發陳醫生死劫');
const ethanRisk = ethanEv.choices.find((c) => c.requireCheck && c.npcCrisisAction?.onPass === 'rescue');
const ethanPass = resolveEventChoice(run2, meta, data, ethanEv, ethanRisk, { passed: true, total: 28 });
assert(ethanPass.npcCrisisOutcome?.outcome === 'rescued', '陳醫生刮刮卡檢定成功應救回');
assert(isNpcRescued(run2, 'golden_npc_ethan'), '陳醫生應標記已救回');

// 觀測者星圖彙整驗證
const obs = getObserverMemorySummary(run2, meta, data);
assert(obs.npcCrises && obs.npcCrises.total === 4, '觀測者星圖應包含 4 位核心 NPC 死劫統計');
assert(obs.npcCrises.rescuedCount === 3, `應已救回 3 位（林澈/蘇映雪/陳醫生），實際 ${obs.npcCrises.rescuedCount}`);
assert(obs.npcCrises.knownCount === 4, `應已見證全部 4 場死劫，實際 ${obs.npcCrises.knownCount}`);

// 驗證 updateNpcMeetings 不會把已故的黃詠詩復活
updateNpcMeetings(run2, data, meta);
assert(isNpcDeceased(run2, 'golden_npc_rachel'), 'updateNpcMeetings 不可覆蓋或復活已故 NPC');

console.log('PASS: 4 位核心 NPC 死劫救援線全流程測試 100% 通過！');
