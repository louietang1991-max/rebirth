/**
 * test_batch_b_backpack.mjs — Batch B 時間背包重做專項單元測試
 * 驗證：
 *  1. 5×5 → 6×6 → 7×7=49 格階段演進（含大管家 8×7）
 *  2. 晚年 60–80 歲邊緣優先老化鎖死 6–12 格（私醫／體魄減半）
 *  3. 解法 A 四色可旋轉插頭（90° 順時針旋轉同步、異色拒接、旋轉後接通）
 *  4. 休閒約會四邊萬用接口（omni 與任意插頭接通）
 *  5. 單一 NPC 多邊雙重共鳴（如 Vienna 同時接藝術 + 學習 → 好感 ×1.45）
 *  6. 同行人數上限 maxCompanions 與先放先得 placedOrder（含滿員溢出與遞補）
 *  7. 舊存檔 normalizeRun 與 applyLastTurnLayout 向下相容性
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  rotateShape,
  getRotatedPorts,
  isPortCompatible,
  getBasePorts,
  getActivityMaxCompanions,
  resolveCompanionLinks,
  evaluateBackpack,
  generateTurnLockedCells,
  applyLastTurnLayout,
  previewBlockConnections,
} from '../js/backpack.js';
import { getBackpackDimsForAge } from '../js/engine.js';
import { normalizeRun, createInitialRun, createDefaultMeta } from '../js/state.js';

const loadJson = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const gameData = {
  activities: loadJson('./data/activities.json'),
  npcs: loadJson('./data/npcs.json'),
  wealth: loadJson('./data/wealth.json'),
  skillMastery: loadJson('./data/skill_mastery.json'),
  backpackPorts: loadJson('./data/backpack_ports.json'),
};

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log(`  [PASS] ${name}`);
}

console.log('=== Batch B 時間背包專項單元測試 ===');

test('1. 棋盤階段演進：童年 5×5(25) → 少年 6×6(36) → 成年 7×7(49)，大管家 +1 欄', () => {
  assert.deepEqual(getBackpackDimsForAge(6, 10, false), { cols: 5, rows: 5 });
  assert.deepEqual(getBackpackDimsForAge(11.5, 10, false), { cols: 5, rows: 5 });
  assert.deepEqual(getBackpackDimsForAge(12, 10, false), { cols: 6, rows: 6 });
  assert.deepEqual(getBackpackDimsForAge(17.5, 10, false), { cols: 6, rows: 6 });
  assert.deepEqual(getBackpackDimsForAge(18, 10, false), { cols: 7, rows: 7 });
  assert.deepEqual(getBackpackDimsForAge(35, 25, false), { cols: 7, rows: 7 });
  assert.deepEqual(getBackpackDimsForAge(75, 10, false), { cols: 7, rows: 7 });
  assert.deepEqual(getBackpackDimsForAge(28, 10, true), { cols: 8, rows: 7 });
});

test('2. 晚年 60–80 歲邊緣優先老化鎖死 6–12 格（體魄≥20 或私醫減半）', () => {
  const mkRun = (age, body = 10, hasDoc = false) => ({
    age,
    attributes: { body },
    wealth: { staffIds: hasDoc ? ['staff_doctor'] : [] },
    backpack: { rows: 7, cols: 7, lockedCells: [], pendingPenaltyLocks: 0 },
  });
  const r25 = mkRun(25);
  assert.equal(generateTurnLockedCells(r25).length, 0);

  const r60 = mkRun(60);
  const locks60 = generateTurnLockedCells(r60);
  assert.equal(locks60.length, 6);
  // 全部 6 格皆應落於外圈邊緣（7×7 外圈共 24 格）
  for (const key of locks60) {
    const [r, c] = key.split(',').map(Number);
    assert.ok(r === 0 || r === 6 || c === 0 || c === 6, `60 歲鎖格 (${r},${c}) 應位於邊緣`);
  }

  const r78 = mkRun(78);
  const locks78 = generateTurnLockedCells(r78);
  assert.equal(locks78.length, 12);

  const r78Doc = mkRun(78, 10, true);
  assert.equal(generateTurnLockedCells(r78Doc).length, 6);
});

test('3. getRotatedPorts 順時針 90° 旋轉與 isPortCompatible 規則', () => {
  const viennaBase = getBasePorts({ id: 'golden_npc_vienna', isNpcBlock: true }, gameData, true);
  assert.deepEqual(viennaBase, { N: null, E: 'art', S: 'study_work', W: null });
  assert.deepEqual(getRotatedPorts(viennaBase, 0), { N: null, E: 'art', S: 'study_work', W: null });
  assert.deepEqual(getRotatedPorts(viennaBase, 1), { N: null, E: null, S: 'art', W: 'study_work' });
  assert.deepEqual(getRotatedPorts(viennaBase, 2), { N: 'study_work', E: null, S: null, W: 'art' });
  assert.deepEqual(getRotatedPorts(viennaBase, 3), { N: 'art', E: 'study_work', S: null, W: null });

  assert.equal(isPortCompatible('art', 'art'), true);
  assert.equal(isPortCompatible('art', 'social'), false);
  assert.equal(isPortCompatible('omni', 'art'), true);
  assert.equal(isPortCompatible('invest_home', 'omni'), true);
  assert.equal(isPortCompatible(null, 'omni'), false);
});

test('4. 人物喜好色相鄰即連攜：不限方向接通喜好色，色系不合則不觸發連攜', () => {
  const pianoAct = gameData.activities.find((a) => a.id === 'act_music_piano'); // art
  const klayDef = gameData.npcs.find((n) => n.id === 'golden_npc_klay');       // social / study_work
  const viennaDef = gameData.npcs.find((n) => n.id === 'golden_npc_vienna');   // art / study_work
  assert.equal(viennaDef.rotatable, true, '金色 NPC 應可旋轉調整形狀');

  // 情境 A：鋼琴 (art) 放右側 (0,2)，Vienna (喜好 art) 放左側 (0,0) → 立即相鄰連攜！
  const runMatch = {
    age: 24,
    backpack: {
      rows: 7,
      cols: 7,
      lockedCells: [],
      placedBlocks: [
        { instanceId: 'a1', activityId: pianoAct.id, r: 0, c: 2, rotation: 0, shape: [[1, 1], [1, 1]], isNpcBlock: false, placedOrder: 1 },
        { instanceId: 'n1', npcId: viennaDef.id, r: 0, c: 0, rotation: 0, shape: [[1, 1], [1, 1]], isNpcBlock: true, placedOrder: 2 },
      ],
    },
  };
  const evMatch = evaluateBackpack(runMatch, gameData);
  assert.equal(evMatch.activeLinks.length, 1);
  assert.equal(evMatch.activeLinks[0].matchedPort, 'art');
  assert.equal(evMatch.perBlockSummary.find((b) => b.instanceId === 'n1').affectionMult, 1.3);

  // 情境 B：鋼琴放左側 (0,0)，Vienna 放右側 (0,2) → 無論擺哪一邊，只要喜好色相符就立即接通！
  const runAnySide = {
    age: 24,
    backpack: {
      rows: 7,
      cols: 7,
      lockedCells: [],
      placedBlocks: [
        { instanceId: 'a1', activityId: pianoAct.id, r: 0, c: 0, rotation: 0, shape: [[1, 1], [1, 1]], isNpcBlock: false, placedOrder: 1 },
        { instanceId: 'n1', npcId: viennaDef.id, r: 0, c: 2, rotation: 0, shape: [[1, 1], [1, 1]], isNpcBlock: true, placedOrder: 2 },
      ],
    },
  };
  assert.equal(evaluateBackpack(runAnySide, gameData).activeLinks.length, 1);

  // 情境 C：喜好色不合（Klay 喜歡 social，鄰近 art 鋼琴）→ 不會觸發連攜！
  const runMismatch = {
    age: 24,
    backpack: {
      rows: 7,
      cols: 7,
      lockedCells: [],
      placedBlocks: [
        { instanceId: 'a1', activityId: pianoAct.id, r: 0, c: 0, rotation: 0, shape: [[1, 1], [1, 1]], isNpcBlock: false, placedOrder: 1 },
        { instanceId: 'n1', npcId: klayDef.id, r: 0, c: 2, rotation: 0, shape: [[1, 1], [1, 1]], isNpcBlock: true, placedOrder: 2 },
      ],
    },
  };
  assert.equal(evaluateBackpack(runMismatch, gameData).activeLinks.length, 0);
});

test('5. 單一 NPC 雙插頭同時接通兩項活動 → 多邊神級共鳴（好感 ×1.45）', () => {
  // Vienna (rot=0): E='art', S='study_work'
  // 鋼琴 (rot=0): W='art' 放於 Vienna 東側；挑燈自習 (rot=0): N='study_work' 放於 Vienna 南側
  const run = {
    age: 24,
    backpack: {
      rows: 7,
      cols: 7,
      lockedCells: [],
      placedBlocks: [
        { instanceId: 'n_vienna', npcId: 'golden_npc_vienna', r: 1, c: 1, rotation: 0, shape: [[1, 1], [1, 1]], isNpcBlock: true, placedOrder: 1 },
        { instanceId: 'a_art', activityId: 'act_music_piano', r: 1, c: 3, rotation: 0, shape: [[1, 1], [1, 1]], isNpcBlock: false, placedOrder: 2 },
        { instanceId: 'a_study', activityId: 'vanilla_act_self_study', r: 3, c: 1, rotation: 0, shape: [[1, 0], [1, 1]], isNpcBlock: false, placedOrder: 3 },
      ],
    },
  };
  const ev = evaluateBackpack(run, gameData);
  assert.equal(ev.activeLinks.length, 2);
  assert.equal(ev.overflowLinks.length, 0);
  const viennaSummary = ev.perBlockSummary.find((b) => b.instanceId === 'n_vienna');
  assert.equal(viennaSummary.affectionMult, 1.45);
  assert.ok(ev.adjacencyBonuses.some((b) => b.type === 'multi_port_synergy'));
});

test('6. 休閒萬用四邊接口 + 同行人數先放先得（下棋限1人、桌遊限3人、睡眠獨處0人）', () => {
  assert.equal(getActivityMaxCompanions({ id: 'act_ent_chess' }, gameData), 1);
  assert.equal(getActivityMaxCompanions({ id: 'act_ent_boardgame' }, gameData), 3);
  assert.equal(getActivityMaxCompanions({ id: 'vanilla_act_rest' }, gameData), 0);

  // 下棋 (1×3, 四邊 omni, maxCompanions=1) 放 (2, 2..4)
  // 先放 Vienna (placedOrder=10, 轉讓她某邊對準下棋: rot=0 S='study_work' 放北側 (0..1, 2))
  // 後放 Klay (placedOrder=20, base N='social' 放南側 (3..4, 2))
  const run = {
    age: 26,
    backpack: {
      rows: 7,
      cols: 7,
      lockedCells: [],
      placedBlocks: [
        { instanceId: 'a_chess', activityId: 'act_ent_chess', r: 2, c: 2, rotation: 0, shape: [[1, 1, 1]], isNpcBlock: false, placedOrder: 5 },
        // 故意把後放的 Klay 擺在陣列前面，驗證是依 placedOrder 而非陣列順序決定！
        { instanceId: 'n_klay', npcId: 'golden_npc_klay', r: 3, c: 2, rotation: 0, shape: [[1, 1], [1, 1]], isNpcBlock: true, placedOrder: 20 },
        { instanceId: 'n_vienna', npcId: 'golden_npc_vienna', r: 0, c: 2, rotation: 0, shape: [[1, 1], [1, 1]], isNpcBlock: true, placedOrder: 10 },
      ],
    },
  };
  const ev = evaluateBackpack(run, gameData);
  assert.equal(ev.activeLinks.length, 1);
  assert.equal(ev.overflowLinks.length, 1);
  assert.equal(ev.activeLinks[0].npcId, 'golden_npc_vienna', 'placedOrder 較小的 Vienna 應先得席位');
  assert.equal(ev.overflowLinks[0].npcId, 'golden_npc_klay', '後放的 Klay 應標記為滿員溢出');
  assert.equal(ev.perBlockSummary.find((b) => b.instanceId === 'n_vienna').affectionMult, 1.3);
  assert.equal(ev.perBlockSummary.find((b) => b.instanceId === 'n_klay').affectionMult, 1);

  // 移除 Vienna 後，Klay 立即遞補成為有效連線！
  run.backpack.placedBlocks = run.backpack.placedBlocks.filter((b) => b.instanceId !== 'n_vienna');
  const evAfter = evaluateBackpack(run, gameData);
  assert.equal(evAfter.activeLinks.length, 1);
  assert.equal(evAfter.overflowLinks.length, 0);
  assert.equal(evAfter.activeLinks[0].npcId, 'golden_npc_klay');

  // 懸停預覽測試：若此時把 Vienna 放回 (0,2)，因她的假想 placedOrder > Klay(20)，預覽應提示滿員！
  const prev = previewBlockConnections(
    run.backpack,
    { npcId: 'golden_npc_vienna', isNpcBlock: true, r: 0, c: 2, rotation: 0, shape: [[1, 1], [1, 1]] },
    gameData,
    run
  );
  assert.equal(prev.activeLinks.length, 0);
  assert.equal(prev.overflowLinks.length, 1);

  // 獨處活動（深度睡眠 maxCompanions=0）即使相鄰 NPC 也不接通
  const runSolo = {
    age: 26,
    backpack: {
      rows: 7,
      cols: 7,
      lockedCells: [],
      placedBlocks: [
        { instanceId: 'a_rest', activityId: 'vanilla_act_rest', r: 2, c: 2, rotation: 0, shape: [[1, 1, 1]], isNpcBlock: false, placedOrder: 1 },
        { instanceId: 'n_klay', npcId: 'golden_npc_klay', r: 3, c: 2, rotation: 0, shape: [[1, 1], [1, 1]], isNpcBlock: true, placedOrder: 2 },
      ],
    },
  };
  assert.equal(evaluateBackpack(runSolo, gameData).activeLinks.length, 0);
});

test('7. 多人活動桌遊（maxCompanions=3）：前 3 人全部接通、第 4 人滿員溢出', () => {
  // 桌遊 (2×2 omni) 放中央 (2..3, 2..3)
  // 北(0..1,2)、東(2,4..5)、南(4..5,2)、西(2,0..1) 各貼 1 位 NPC（都用 1×1 簡化格測配對排序）
  const run = {
    age: 26,
    backpack: {
      rows: 7,
      cols: 7,
      lockedCells: [],
      placedBlocks: [
        { instanceId: 'a_bg', activityId: 'act_ent_boardgame', r: 2, c: 2, rotation: 0, shape: [[1, 1], [1, 1]], isNpcBlock: false, placedOrder: 1 },
        { instanceId: 'n1', npcId: 'golden_npc_vienna', r: 1, c: 2, rotation: 0, shape: [[1]], isNpcBlock: true, placedOrder: 11 }, // S: study_work
        { instanceId: 'n2', npcId: 'golden_npc_klay', r: 4, c: 2, rotation: 0, shape: [[1]], isNpcBlock: true, placedOrder: 12 },   // N: social
        { instanceId: 'n3', npcId: 'golden_npc_joyce', r: 2, c: 1, rotation: 0, shape: [[1]], isNpcBlock: true, placedOrder: 13 },  // E: art
        { instanceId: 'n4', npcId: 'golden_npc_j', r: 2, c: 4, rotation: 0, shape: [[1]], isNpcBlock: true, placedOrder: 14 },      // W: invest_home
      ],
    },
  };
  const ev = evaluateBackpack(run, gameData);
  assert.equal(ev.activeLinks.length, 3);
  assert.equal(ev.overflowLinks.length, 1);
  assert.equal(ev.overflowLinks[0].npcId, 'golden_npc_j');
});

test('8. 舊存檔 normalizeRun 補齊 placedOrder 與 applyLastTurnLayout 還原先放順序', () => {
  const meta = createDefaultMeta();
  const run = createInitialRun(meta, gameData);
  assert.equal(run.backpack.cols, 5);
  assert.equal(run.backpack.rows, 5);

  // 模擬舊存檔（缺少 placedOrder 與 nextPlacedOrder）
  const legacy = JSON.parse(JSON.stringify(run));
  delete legacy.backpack.nextPlacedOrder;
  legacy.backpack.placedBlocks = [
    { instanceId: 'old_1', activityId: 'act_ent_chess', r: 0, c: 0, rotation: 0, shape: [[1, 1, 1]], isNpcBlock: false },
    { instanceId: 'old_2', npcId: 'golden_npc_klay', r: 1, c: 0, rotation: 0, shape: [[1, 1], [1, 1]], isNpcBlock: true },
  ];
  const normed = normalizeRun(legacy);
  assert.equal(normed.backpack.placedBlocks[0].placedOrder, 1);
  assert.equal(normed.backpack.placedBlocks[1].placedOrder, 2);
  assert.ok(normed.backpack.nextPlacedOrder >= 3);

  // applyLastTurnLayout 保留 placedOrder 順序
  normed.age = 24;
  normed.stage = 'prime';
  normed.backpack.cols = 7;
  normed.backpack.rows = 7;
  normed.npcState.golden_npc_vienna = { met: true, affection: 20 };
  normed.npcState.golden_npc_klay = { met: true, affection: 20 };
  normed.backpack.lastTurnLayout = [
    { activityId: 'act_ent_chess', r: 3, c: 2, rotation: 0, isNpcBlock: false, placedOrder: 3 },
    { npcId: 'golden_npc_klay', r: 4, c: 2, rotation: 0, isNpcBlock: true, placedOrder: 20 },
    { npcId: 'golden_npc_vienna', r: 0, c: 2, rotation: 0, isNpcBlock: true, placedOrder: 10 },
  ];
  const res = applyLastTurnLayout(normed, gameData);
  assert.equal(res.appliedCount, 3);
  const ev = evaluateBackpack(normed, gameData);
  assert.equal(ev.activeLinks.length, 1);
  assert.equal(ev.activeLinks[0].npcId, 'golden_npc_vienna');
  assert.equal(ev.overflowLinks.length, 1);
  assert.equal(ev.overflowLinks[0].npcId, 'golden_npc_klay');
});

test('9. 技能樹分組可見性、backpack_ports.json 全量同步與高低階活動效率防倒掛', () => {
  const uiRoomSrc = fs.readFileSync('./js/ui_room.js', 'utf8');
  const m = uiRoomSrc.match(/const TREE_GROUP_LABELS = \{([\s\S]*?)\};/);
  assert.ok(m, 'ui_room.js 應定義 TREE_GROUP_LABELS');
  const uiGroups = new Set([...m[1].matchAll(/^\s*([a-z_]+)\s*:/gm)].map((x) => x[1]));

  const bpActs = gameData.backpackPorts.activities || {};
  const byId = new Map();
  for (const act of gameData.activities) {
    byId.set(act.id, act);
    if (!act.isMandatory) {
      const grp = act.treeGroup || 'career';
      assert.ok(uiGroups.has(grp), `活動 ${act.id} 的 treeGroup="${grp}" 未在 ui_room.js TREE_GROUP_LABELS 註冊，將在介面隱形`);
    }
    const bpEntry = bpActs[act.id];
    assert.ok(bpEntry, `backpack_ports.json 缺少活動 ${act.id}`);
    assert.deepEqual(bpEntry.ports, act.ports || {}, `${act.id} 的 ports 與 backpack_ports.json 不同步`);
    assert.equal(bpEntry.maxCompanions, Number(act.maxCompanions || 0), `${act.id} 的 maxCompanions 與 backpack_ports.json 不同步`);
  }

  const cellsOf = (a) => (a.shape || [[1]]).flat().filter(Boolean).length || 1;
  const skSum = (a) => Object.values(a.effects?.skills || {}).reduce((s, v) => s + Number(v || 0), 0);
  const skPerCell = (id) => skSum(byId.get(id)) / cellsOf(byId.get(id));
  const skPerEn = (id) => skSum(byId.get(id)) / Number(byId.get(id).cost?.energy || 1);

  // 學習線 Tier 4 存在且高於 Tier 3 格均效率
  const studyT4 = byId.get('act_study_research');
  assert.equal(studyT4?.tier, 4);
  assert.equal(studyT4?.parentId, 'act_tutor_elite');
  assert.ok(studyT4?.icon && fs.existsSync(`./${studyT4.icon}`), '缺少 act_study_research 圖示');
  assert.ok(skPerCell('act_study_research') > skPerCell('act_tutor_elite'));

  // 繪畫線 T1 < T2 < T3 < T4 格均效率單調遞增
  assert.ok(skPerCell('act_art_watercolor') < skPerCell('act_art_sketch'));
  assert.ok(skPerCell('act_art_sketch') < skPerCell('act_art_oil'));
  assert.ok(skPerCell('act_art_oil') < skPerCell('act_art_exhibition'));

  // 寫作線：高階出版不再被 T1 讀詩倒掛
  assert.ok(skPerCell('act_create_bestseller') > skPerCell('act_read_poetry'));
  assert.ok(skPerEn('act_create_bestseller') > skPerEn('act_read_poetry'));
  assert.ok(skPerCell('act_write_indie') > skPerCell('act_write_diary'));

  // 社交線：T2 約吃飯格均與精力效率均超越 T1 傳訊息
  assert.ok(skPerCell('act_soc_dinner') > skPerCell('act_soc_msg'));
  assert.ok(skPerEn('act_soc_dinner') > skPerEn('act_soc_msg'));

  // 器樂線：T2 小提琴超越 T1 鋼琴
  assert.ok(skPerCell('act_music_violin') > skPerCell('act_music_piano'));
  assert.ok(skPerEn('act_music_violin') > skPerEn('act_music_piano'));

  // 運動線：T3 健身房格均回血超越 T2 游泳
  const hpPerCell = (id) => Number(byId.get(id).effects?.health || 0) / cellsOf(byId.get(id));
  assert.ok(hpPerCell('act_sport_gym') > hpPerCell('act_sport_swim'));
});

console.log(`\n🎉 Batch B 專項單元測試全部通過：${passed} / ${passed}`);
