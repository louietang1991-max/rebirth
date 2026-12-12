/**
 * tests/test_mods_system.mjs
 * 驗收《人生》純前端資料驅動 Mod 系統：
 * 1. 安全媒體過濾與欄位驗證器（封鎖 javascript:/html 協定與非法路徑）
 * 2. 官方示範 Mod（霓虹茶室物語）4 大類熱套用與自動命名空間隔離
 * 3. Mod 角色／詞條／事件／奢侈品與核心引擎（三維上限、購買、背包插頭、聯絡簿圈層）實戰聯動
 * 4. JSON 匯出與重新匯入 Roundtrip 無損驗證
 * 5. 停用／刪除 Mod 後舊存檔優雅降級（零崩潰、原廠資料 100% 還原）
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

if (typeof globalThis.localStorage === 'undefined') {
  const _mem = new Map();
  globalThis.localStorage = {
    getItem: (k) => (_mem.has(k) ? _mem.get(k) : null),
    setItem: (k, v) => _mem.set(String(k), String(v)),
    removeItem: (k) => _mem.delete(String(k)),
    clear: () => _mem.clear(),
  };
}

import {
  __resetModMemStoreForTest,
  sanitizeMediaRef,
  validateModPackage,
  parseAndValidateModJson,
  exportModToJsonString,
  createOfficialDemoMod,
  listInstalledMods,
  saveModPackage,
  setModEnabled,
  reorderInstalledMod,
  deleteModPackage,
  snapshotBaseGameData,
  applyActiveModsToGameData,
  sanitizeRunAgainstActiveGameData,
  makeNamespacedId,
} from '../js/mods.js';
import { createDefaultMeta, createInitialRun } from '../js/state.js';
import { getStatCaps } from '../js/vitals.js';
import { buyLuxury } from '../js/wealth.js';

function loadJson(rel) {
  return JSON.parse(fs.readFileSync(path.join(ROOT, 'data', rel), 'utf8'));
}

const gameData = {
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

const baseSnapshot = snapshotBaseGameData(gameData);
const origNpcCount = gameData.npcs.length;
const origTraitCount = gameData.traits.length;
const origEventCount = gameData.events.length;
const origLuxCount = gameData.wealth.luxuries.length;
const origCohortCount = gameData.npcSocial.cohorts.length;

console.log('=== 1. 驗證媒體安全過濾與欄位驗證器 ===');
assert.equal(sanitizeMediaRef('javascript:alert(1)'), '', '必須封鎖 javascript: 協定');
assert.equal(sanitizeMediaRef('data:text/html;base64,PHNjcmlwdD4='), '', '必須封鎖 HTML DataURL');
assert.equal(sanitizeMediaRef('../../etc/passwd.png'), '', '必須封鎖路徑穿越');
assert.equal(
  sanitizeMediaRef('data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=').startsWith('data:image/png;base64,'),
  true,
  '合法 PNG DataURL 應通過'
);
assert.equal(sanitizeMediaRef('evt_life_cafe_encounter.png'), 'evt_life_cafe_encounter.png', '合法內建檔名應通過');

const badRes = validateModPackage({ name: '', content: { events: [{ title: '缺描述' }] } });
assert.equal(badRes.ok, false, '缺少名稱或事件描述應被驗證器擋下');
assert.ok(badRes.errors.length >= 2, '應回報詳細中文錯誤陣列');
console.log('PASS: 安全性過濾與驗證器通過');

console.log('=== 2. 驗證官方示範 Mod 安裝、4 大類熱套用與核心引擎實戰聯動 ===');
__resetModMemStoreForTest();
const demo = createOfficialDemoMod();
const saveRes = await saveModPackage(demo);
assert.equal(saveRes.ok, true, '儲存官方示範 Mod 應成功');
const installed = await listInstalledMods();
assert.equal(installed.length, 1, '已安裝 Mod 應有 1 個');

const applyRes = applyActiveModsToGameData(gameData, baseSnapshot, installed);
assert.deepEqual(applyRes.counts, { npcs: 1, traits: 1, events: 1, luxuries: 1 }, '4 大類應各成功載入 1 項');
assert.equal(gameData.npcs.length, origNpcCount + 1);
assert.equal(gameData.traits.length, origTraitCount + 1);
assert.equal(gameData.events.length, origEventCount + 1);
assert.equal(gameData.wealth.luxuries.length, origLuxCount + 1);
assert.equal(gameData.npcSocial.cohorts.length, origCohortCount + 1, '有 Mod 角色時應自動注入社群 Mod 角色圈');

const modNpcId = makeNamespacedId(demo.id, 'npc', 'shen_zhiwei');
const modTraitId = makeNamespacedId(demo.id, 'trait', 'neon_tea_zen');
const modLuxId = makeNamespacedId(demo.id, 'lux', 'kyoto_tea_estate');
const modEvtId = makeNamespacedId(demo.id, 'evt', 'cyber_tea_chess');

assert.ok(gameData.npcs.some((n) => n.id === modNpcId && n.name === '沈知微'), '沈知微應帶命名空間加入 npcs');
assert.ok(gameData.backpackPorts.npcPorts[modNpcId]?.top === 'pink', '沈知微四邊插頭應寫入 backpackPorts');
assert.equal(gameData.familyAndMarriage.npcAttachmentOverrides[modNpcId], 'affectionate', '沈知微依戀類型應寫入 familyAndMarriage');
assert.ok(gameData.dialogues.filter((d) => d.npcId === modNpcId).length === 2, '沈知微雙段對話應注入 dialogues');
assert.ok(gameData.events.some((e) => e.id === modEvtId), '自訂事件應注入 events');

// 實測與核心引擎聯動：詞條＋購買自訂奢侈品拉升破百上限
const meta = createDefaultMeta();
const run = createInitialRun(meta, gameData);
const capsBase = getStatCaps(run, gameData);
run.traits.push(modTraitId);
run.equippedTraitIds = [modTraitId];
run.money = 500000000;
const buyRes = buyLuxury(run, modLuxId, gameData);
assert.equal(buyRes.ok, true, `購買自訂奢侈品應成功：${JSON.stringify(buyRes)}`);
const capsBoosted = getStatCaps(run, gameData);
assert.ok(capsBoosted.mood >= capsBase.mood + 18, `自訂奢侈品應實質拉升心態上限（${capsBase.mood} → ${capsBoosted.mood}）`);
assert.ok(capsBoosted.health >= capsBase.health + 12, `自訂奢侈品應實質拉升健康上限（${capsBase.health} → ${capsBoosted.health}）`);
console.log('PASS: 官方示範 Mod 四大類載入與實戰聯動全部通過');

console.log('=== 3. 驗證 JSON 匯出／匯入 Roundtrip 與多 Mod 排序 ===');
const exported = exportModToJsonString(saveRes.pkg);
const reParsed = parseAndValidateModJson(exported);
assert.equal(reParsed.ok, true, '匯出後的 JSON 應可無損重新解析驗證');
assert.equal(reParsed.pkg.content.npcs[0].name, '沈知微');

// 新增第 2 個自創 Mod 並驗證排序
const custom2 = await saveModPackage({
  id: 'second_pack',
  name: '第二擴充包',
  author: '測試玩家',
  content: {
    traits: [{ id: 'focus_aura', name: '心流光環', desc: '專注學習', isStarter: true, effects: { studyExpMultiplier: 1.2 } }],
  },
});
assert.equal(custom2.ok, true);
await reorderInstalledMod('second_pack', -1);
const afterReorder = await listInstalledMods();
assert.equal(afterReorder[0].id, 'second_pack', '上移後第二擴充包應排第一位');
console.log('PASS: JSON 匯出匯入與排序通過');

console.log('=== 4. 驗證停用／刪除 Mod 後存檔優雅降級與原廠還原 ===');
run.backpack.placedBlocks.push({ uid: 'mod_npc_test', isNpcBlock: true, npcId: modNpcId, x: 0, y: 0, rotation: 0 });
run.borrowedNpcIds.push(modNpcId);
run.wealth.partnerSeats = { ceo: modNpcId, cio: null, cmo: null };
run.roomVisitors = [{ id: modNpcId, name: '沈知微' }];

await setModEnabled(demo.id, false);
await deleteModPackage('second_pack');
const modsAfterDisable = await listInstalledMods();
applyActiveModsToGameData(gameData, baseSnapshot, modsAfterDisable);

assert.equal(gameData.npcs.length, origNpcCount, '停用後原廠角色數應 100% 還原');
assert.equal(gameData.traits.length, origTraitCount, '停用後原廠詞條數應 100% 還原');
assert.equal(gameData.events.length, origEventCount, '停用後原廠事件數應 100% 還原');
assert.equal(gameData.wealth.luxuries.length, origLuxCount, '停用後原廠奢侈品數應 100% 還原');
assert.equal(gameData.npcSocial.cohorts.length, origCohortCount, '無 Mod 角色時應自動隱藏社群 Mod 角色圈');

const cleanup = sanitizeRunAgainstActiveGameData(run, gameData);
assert.ok(cleanup.removedCount >= 4, `應安全清理所有失效 Mod 引用（實際清理 ${cleanup.removedCount} 項）`);
assert.equal(run.backpack.placedBlocks.some((b) => b.npcId === modNpcId), false, '背包失效 Mod 角色應安全移除');
assert.equal(run.borrowedNpcIds.includes(modNpcId), false, '借用詞條失效 Mod 角色應安全移除');
assert.equal(run.equippedTraitIds.includes(modTraitId), false, '主動詞條槽失效 Mod 詞條應安全移除');
assert.equal(run.wealth.partnerSeats.ceo, null, '家辦失效 Mod 合夥人應安全清空');
assert.equal(run.roomVisitors.length, 0, '房間失效 Mod 訪客應安全移除');

console.log('PASS: 社群 Mod 系統全部專項測試 100% 通過！');
