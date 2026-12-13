/**
 * test_assets_integrity.mjs — Batch E 資源完整性與 0 孤兒素材守門測試
 * 驗證 assets/game/** 下全部實體素材 100% 存在、0 斷鏈、0 未引用孤兒檔案。
 */

import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';

const ROOT = path.resolve(import.meta.dirname, '..');

function walkFiles(dir) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkFiles(full));
    else out.push(full);
  }
  return out;
}

const jsFiles = walkFiles(path.join(ROOT, 'js')).filter((f) => f.endsWith('.js'));
const dataFiles = walkFiles(path.join(ROOT, 'data')).filter((f) => f.endsWith('.json'));
const runtimeDataFiles = dataFiles.filter((f) => path.basename(f) !== 'assets_manifest.json');

const runtimeCorpus = [
  ...jsFiles,
  ...runtimeDataFiles,
  path.join(ROOT, 'index.html'),
  path.join(ROOT, 'css', 'style.css'),
]
  .filter((f) => fs.existsSync(f))
  .map((f) => fs.readFileSync(f, 'utf8'))
  .join('\n');

const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'assets_manifest.json'), 'utf8'));

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`  [PASS] ${name}`);
}

console.log('\n=== Batch E 資源完整性與 0 孤兒素材守門測試 ===');

test('1. 檢查所有非 manifest JSON 與 JS 中引用的 assets/game/* 路徑均實體存在（0 斷鏈）', () => {
  const re = /assets\/game\/[a-zA-Z0-9_./-]+\.(?:png|jpg|jpeg|webp|mp3|ogg|wav|svg)/g;
  const matches = new Set(runtimeCorpus.match(re) || []);
  const missing = [];
  for (const rel of matches) {
    const abs = path.join(ROOT, rel);
    if (!fs.existsSync(abs)) missing.push(rel);
  }
  assert.deepEqual(missing, [], `發現斷鏈素材路徑：${missing.join(', ')}`);
  assert.ok(matches.size >= 80, `應掃描到至少 80 筆執行期素材路徑，實際 ${matches.size}`);
});

test('2. 檢查 assets/game/traits（40 張）全部在執行期邏輯與資料中引用（0 孤兒）', () => {
  const files = walkFiles(path.join(ROOT, 'assets', 'game', 'traits'));
  const orphans = files.map((f) => path.basename(f)).filter((n) => !runtimeCorpus.includes(n));
  assert.deepEqual(orphans, [], `發現未引用特質圖示：${orphans.join(', ')}`);
});

test('3. 檢查 assets/game/icons（48 張）全部在執行期邏輯與資料中引用（0 孤兒）', () => {
  const files = walkFiles(path.join(ROOT, 'assets', 'game', 'icons'));
  const orphans = files.map((f) => path.basename(f)).filter((n) => !runtimeCorpus.includes(n));
  assert.deepEqual(orphans, [], `發現未引用活動圖示：${orphans.join(', ')}`);
});

test('4. 檢查 assets/game/cg/events（46 張）、endings（34 張）與 Batch G relics（6 張）100% 接線（0 孤兒）', () => {
  const evFiles = walkFiles(path.join(ROOT, 'assets', 'game', 'cg', 'events'));
  const evOrphans = evFiles.map((f) => path.basename(f)).filter((n) => !runtimeCorpus.includes(n));
  assert.deepEqual(evOrphans, [], `發現未引用事件 CG：${evOrphans.join(', ')}`);

  const endFiles = walkFiles(path.join(ROOT, 'assets', 'game', 'cg', 'endings'));
  const endOrphans = endFiles.map((f) => path.basename(f)).filter((n) => !runtimeCorpus.includes(n));
  assert.deepEqual(endOrphans, [], `發現未引用結局 CG：${endOrphans.join(', ')}`);

  const relicFiles = walkFiles(path.join(ROOT, 'assets', 'game', 'relics'));
  assert.equal(relicFiles.length, 6, 'Batch G 傳世遺物圖示應為 6 張');
  const relicOrphans = relicFiles.map((f) => path.basename(f)).filter((n) => !runtimeCorpus.includes(n));
  assert.deepEqual(relicOrphans, [], `發現未引用傳世遺物圖示：${relicOrphans.join(', ')}`);
});

test('5. 檢查音檔、徽章、家具、毛孩、場景背景與動態清單池（房型 4 張 + 主角 30 張）全數有效', () => {
  for (const sub of ['audio', 'badges', 'furniture', 'pets', 'backgrounds/scenes']) {
    const files = walkFiles(path.join(ROOT, 'assets', 'game', sub));
    const orphans = files.map((f) => path.basename(f)).filter((n) => !runtimeCorpus.includes(n));
    assert.deepEqual(orphans, [], `assets/game/${sub} 發現未引用素材：${orphans.join(', ')}`);
  }
  // 房型 4 張、奢華收藏圖庫與主角立繪 30 張透過 assets_manifest 動態載入，驗證 manifest 完整註冊且實體存在
  const roomFiles = walkFiles(path.join(ROOT, 'assets', 'game', 'backgrounds', 'rooms')).map((f) => path.basename(f));
  const manifestStr = JSON.stringify(manifest);
  for (const rf of roomFiles) {
    assert.ok(manifestStr.includes(rf), `房型背景 ${rf} 未於 assets_manifest.json 註冊`);
  }
  const luxFiles = walkFiles(path.join(ROOT, 'assets', 'game', 'luxury')).map((f) => path.basename(f));
  for (const lf of luxFiles) {
    assert.ok(runtimeCorpus.includes(lf) || manifestStr.includes(lf), `奢華素材 ${lf} 未於資料檔或 assets_manifest.json 註冊`);
  }
  const ppFiles = walkFiles(path.join(ROOT, 'assets', 'game', 'player_portraits')).map((f) => path.basename(f));
  assert.equal(ppFiles.length, 30, '主角立繪應為 30 張');
  for (const pf of ppFiles) {
    assert.ok(manifestStr.includes(pf), `主角立繪 ${pf} 未於 assets_manifest.json 註冊`);
  }
  // Batch H＋Phase 1：10 張殿堂名流基礎立繪＋30 張表情差分（happy/sad/serious）100% 註冊於 assets_manifest.json
  const apexPortraits = walkFiles(path.join(ROOT, 'assets', 'game', 'portraits'))
    .map((f) => path.basename(f))
    .filter((n) => n.startsWith('npc_apex_'));
  assert.equal(apexPortraits.length, 40, `殿堂名流立繪含表情差分應為 40 張，實際 ${apexPortraits.length}`);
  const npcs = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'npcs.json'), 'utf8'));
  const apexNpcIds = npcs.filter((n) => n && String(n.id).startsWith('apex_')).map((n) => n.id);
  assert.equal(apexNpcIds.length, 10, 'data/npcs.json 應包含 10 位 apex_* 殿堂名流角色');
  for (const ap of apexPortraits) {
    assert.ok(manifestStr.includes(ap), `Batch H 立繪 ${ap} 未於 assets_manifest.json 註冊`);
  }
  for (const id of apexNpcIds) {
    const list = manifest.portraits?.[id];
    assert.ok(Array.isArray(list) && list.length >= 1, `assets_manifest.json portraits 缺少 ${id}`);
    for (const rel of list) {
      const cleanRel = rel.replace(/^\.\//, '');
      assert.ok(fs.existsSync(path.join(ROOT, cleanRel)), `Batch H 立繪斷鏈：${rel}`);
    }
  }
});

test('6. 檢查所有 data/*.json 皆為合法 JSON 且無重複頂層 ID', () => {
  for (const df of dataFiles) {
    const parsed = JSON.parse(fs.readFileSync(df, 'utf8'));
    assert.ok(parsed !== null && typeof parsed === 'object', `${path.basename(df)} 解析異常`);
  }
  const activities = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'activities.json'), 'utf8'));
  const ids = activities.map((a) => a.id);
  assert.equal(new Set(ids).size, ids.length, 'data/activities.json 不可有重複活動 ID');
});

console.log(`\n=== 資源完整性與 0 孤兒素材守門：${passed}/${passed} 全數通過 ===\n`);
