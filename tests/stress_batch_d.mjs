/**
 * tests/stress_batch_d.mjs
 * Batch D 18 局 6 流派無頭端對端模擬壓測
 * 流派：
 *   1. 市場先知空多波段流 (3局)
 *   2. 個人創業 IPO + 子女接班帝皇流 (3局)
 *   3. 商海爭霸挑戰契約 45 歲前 IPO 流 (3局)
 *   4. 時間壓縮 + 純愛一生雙契約流 (3局)
 *   5. 寒門逆襲慈善／隱士流 (3局)
 *   6. 多周目星門孤兒院算牌先知流 (3局)
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { createDefaultMeta, createInitialRun, resetRunForNextLife } from '../js/state.js';
import {
  buyIndex,
  sellIndex,
  openShortPosition,
  closeShortPosition,
  foundCompany,
  getCompanyBackpackBlockDef,
  toggleDelegateCeo,
  triggerCompanyIpo,
  assignCompanySuccessor,
  computeNetWorth,
} from '../js/venture.js';
import { getEndingGallerySummary, buildChronicleSvg } from '../js/legacy.js';
import { advanceToNextTurn, applyTurnPerformanceRoll, computeEnding, planChild } from '../js/engine.js';
import { evaluateBackpack } from '../js/backpack.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const loadJson = (rel) => JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));

const gameData = {
  activities: loadJson('data/activities.json'),
  npcs: loadJson('data/npcs.json'),
  events: loadJson('data/events.json'),
  traits: loadJson('data/traits.json'),
  wealth: loadJson('data/wealth.json'),
  dialogues: loadJson('data/dialogues.json'),
  assetsManifest: loadJson('data/assets_manifest.json'),
  dejavuAndLetters: loadJson('data/dejavu_and_letters.json'),
  arkOsData: loadJson('data/ark_os_true_ending.json'),
  parentsArc: loadJson('data/parents_arc.json'),
  npcSocial: loadJson('data/npc_social.json'),
  pets: loadJson('data/pets.json'),
  skillMastery: loadJson('data/skill_mastery.json'),
  backpackPorts: loadJson('data/backpack_ports.json'),
  familyAndMarriage: loadJson('data/family_and_marriage.json'),
  venturesAndMarkets: loadJson('data/ventures_and_markets.json'),
  legacyAndEndings: loadJson('data/legacy_and_endings.json'),
};

function placeRestAndCompany(run) {
  const bp = run.backpack;
  bp.placedBlocks = bp.placedBlocks.filter((b) => b && b.isMandatory);
  // 放一個 1x1 休息格避免過勞（找空位）
  const used = new Set();
  for (const b of bp.placedBlocks) {
    for (let dr = 0; dr < (b.shape?.length || 0); dr++) {
      for (let dc = 0; dc < (b.shape[dr]?.length || 0); dc++) {
        if (b.shape[dr][dc]) used.add(`${b.r + dr},${b.c + dc}`);
      }
    }
  }
  const restDef = gameData.activities.find((a) => a.id === 'vanilla_act_rest');
  if (restDef) {
    outer: for (let r = 0; r < bp.rows; r++) {
      for (let c = 0; c < bp.cols; c++) {
        if (!used.has(`${r},${c}`)) {
          bp.placedBlocks.push({
            instanceId: `rest_${run.turn}`,
            activityId: restDef.id,
            r,
            c,
            rotation: 0,
            shape: [[1]],
            isMandatory: false,
            isNpcBlock: false,
            placedOrder: 1,
          });
          used.add(`${r},${c}`);
          break outer;
        }
      }
    }
  }
  const compDef = getCompanyBackpackBlockDef(run, gameData);
  if (compDef) {
    // 嘗試放進背包加速成長
    const sh = compDef.shape;
    outer2: for (let r = 0; r <= bp.rows - sh.length; r++) {
      for (let c = 0; c <= bp.cols - sh[0].length; c++) {
        let ok = true;
        for (let dr = 0; dr < sh.length && ok; dr++) {
          for (let dc = 0; dc < sh[dr].length && ok; dc++) {
            if (sh[dr][dc] && used.has(`${r + dr},${c + dc}`)) ok = false;
          }
        }
        if (ok) {
          bp.placedBlocks.push({
            instanceId: `comp_${run.turn}`,
            activityId: 'company_block_hq',
            isCompanyBlock: true,
            isNpcBlock: false,
            isMandatory: false,
            r,
            c,
            rotation: 0,
            shape: sh,
            placedOrder: 2,
          });
          break outer2;
        }
      }
    }
  }
}

const archetypes = [
  { id: 'oracle_trader', label: '市場先知空多波段流', origin: 'origin_merchant', challenges: [] },
  { id: 'founder_emperor', label: '創業IPO＋子女接班帝皇流', origin: 'origin_merchant', challenges: [] },
  { id: 'founder_rush', label: '商海爭霸契約45歲前IPO流', origin: 'origin_merchant', challenges: ['chal_founder_rush'] },
  { id: 'compressed_pure', label: '時間壓縮＋純愛雙契約流', origin: 'origin_scholar', challenges: ['chal_time_compression', 'chal_pure_love'] },
  { id: 'humble_hermit', label: '寒門逆襲慈善／隱士流', origin: 'origin_humble', challenges: ['chal_self_made'] },
  { id: 'stargate_loop', label: '星門孤兒院算牌先知流', origin: 'origin_stargate_orphan', challenges: ['chal_iron_cards', 'chal_fast_burn'] },
];

console.log('=== Batch D 18 局無頭模擬壓測 ===');
let totalRuns = 0;
let ipoAchievedCount = 0;
let totalChallengesCleared = 0;
const endingsSeen = new Set();

const sharedMeta = createDefaultMeta();
sharedMeta.runCount = 3;
sharedMeta.knownHistoryEvents = gameData.events.filter((e) => e.type === 'history').map((e) => e.id);
sharedMeta.unlockedEraRelics = ['relic_01'];
sharedMeta.equippedEraRelics = ['relic_01'];

for (const arch of archetypes) {
  for (let rep = 1; rep <= 3; rep++) {
    totalRuns += 1;
    const { run } = resetRunForNextLife(sharedMeta, gameData, {}, {
      originId: arch.origin,
      challengeIds: arch.challenges,
    });
    if (arch.id === 'stargate_loop') run.worldlineDrift = 35;

    let guard = 0;
    let finalEnding = null;
    while (run.alive && run.age < 80 && guard < 120) {
      guard += 1;
      run.health = Math.max(run.health, 75);
      run.mood = Math.max(run.mood, 78);

      // 依流派執行核心系統互動
      if (arch.id === 'oracle_trader' && run.age >= 18) {
        run.skills.invest = Math.max(run.skills.invest, 40);
        const alerts = run.market.oracleAlerts || [];
        for (const al of alerts) {
          if (al.direction === 'bull' && run.money >= 50000) {
            buyIndex(run, al.indexId, Math.floor(run.money * 0.3), gameData);
          } else if (al.direction === 'bear' && run.money >= 50000 && !run.market.shorts[al.indexId]) {
            openShortPosition(run, al.indexId, Math.floor(run.money * 0.2), gameData);
          }
        }
        // 定期獲利了結
        if (run.turn % 6 === 0) {
          for (const id of Object.keys(run.market.positions)) sellIndex(run, id, 0.5, gameData);
          for (const id of Object.keys(run.market.shorts)) closeShortPosition(run, id, gameData);
        }
      }

      if ((arch.id === 'founder_emperor' || arch.id === 'founder_rush') && run.age >= 20) {
        run.skills.study = Math.max(run.skills.study, 75);
        run.skills.work = Math.max(run.skills.work, 70);
        if (!run.company) {
          run.money = Math.max(run.money, 500000);
          foundCompany(run, sharedMeta, { name: `${arch.id}_${rep}`, sectorId: 'sector_ai_lab' }, gameData);
        } else {
          if (run.company.stage >= 3 && !run.company.delegatedCeo && run.money > 5000000) {
            toggleDelegateCeo(run, gameData);
          }
          if (!run.company.ipoCompleted && run.company.stage >= 3 && run.company.valuation >= 1e9) {
            const ipo = triggerCompanyIpo(run, sharedMeta, gameData);
            if (ipo.ok) ipoAchievedCount += 1;
          }
          if (arch.id === 'founder_emperor' && run.age >= 28 && run.children.length === 0) {
            run.marriage.stage = 'married';
            run.marriage.spouseId = 'golden_npc_vienna';
            run.money = Math.max(run.money, 2000000);
            planChild(run, sharedMeta, { method: 'natural', customName: `傳人${rep}` }, gameData);
          }
          if (run.children.length > 0 && run.children[0].age >= 18 && !run.company.successorChildId) {
            run.children[0].bond = 90;
            assignCompanySuccessor(run, run.children[0].id, gameData);
          }
        }
      }

      if (arch.id === 'humble_hermit' && rep === 1) {
        run.charityCount = 6;
      }

      placeRestAndCompany(run);
      const ev = evaluateBackpack(run, gameData);
      applyTurnPerformanceRoll(run, sharedMeta, gameData, ev, { total: 26 });
      const adv = advanceToNextTurn(run, sharedMeta, gameData);

      // 邊界健壯性檢查：金錢與淨資產絕不能為 NaN / Infinity / 負數
      assert.ok(Number.isFinite(run.money) && run.money >= 0, `異常金錢：${run.money}`);
      const nw = computeNetWorth(run, gameData);
      assert.ok(Number.isFinite(nw) && nw >= 0, `異常淨資產：${nw}`);
      for (const idx of Object.values(run.market.indices)) {
        assert.ok(Number.isFinite(idx.price) && idx.price > 0, `異常指數價格：${idx.price}`);
      }

      if (adv.ended) {
        finalEnding = adv.ending;
        break;
      }
    }

    if (!finalEnding) {
      run.age = 80;
      finalEnding = computeEnding(run, sharedMeta, gameData);
    }
    assert.ok(finalEnding && finalEnding.endingId, '應產出有效結局');
    endingsSeen.add(finalEnding.endingId);
    totalChallengesCleared += (finalEnding.completedChallengesNow || []).length;
    const svg = buildChronicleSvg(run, sharedMeta, gameData, finalEnding);
    assert.ok(svg.includes('<svg') && svg.includes('</svg>'));
    console.log(
      `  [PASS] #${String(totalRuns).padStart(2, '0')} ${arch.label} (rep ${rep}) -> 結局=${finalEnding.endingId} | 淨資產=$${computeNetWorth(run, gameData).toLocaleString()} | 輪迴點+${finalEnding.karmaEarned}`
    );
  }
}

const gallery = getEndingGallerySummary(sharedMeta, gameData);
assert.equal(totalRuns, 18);
assert.ok(ipoAchievedCount >= 3, `創業流派應至少完成 3 次 IPO，實際 ${ipoAchievedCount}`);
assert.ok(sharedMeta.karmaPoints > 500, `累計輪迴點應顯著成長，實際 ${sharedMeta.karmaPoints}`);
assert.ok(gallery.unlockedCgCount >= 3, `18 局壓測應解鎖多種結局 CG，實際 ${gallery.unlockedCgCount}/${gallery.totalCgs}`);

console.log(
  `\nBatch D 18/18 局壓測全部通過！IPO 次數=${ipoAchievedCount}，累計輪迴點=${sharedMeta.karmaPoints}，解鎖 CG=${gallery.unlockedCgCount}/${gallery.totalCgs}，覆蓋結局=${[...endingsSeen].join(', ')}`
);
