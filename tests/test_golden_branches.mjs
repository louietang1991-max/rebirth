/**
 * test_golden_branches.mjs — 11 位金色 NPC 連續記憶分支 × 暴富／前世選項 × 命運去向專項測試
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createInitialRun, createDefaultMeta, normalizeRun } from '../js/state.js';
import { getEventEffectiveContext, resolveEventChoice, computeEnding } from '../js/engine.js';

const load = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const gameData = {
  activities: load('./data/activities.json'),
  npcs: load('./data/npcs.json'),
  events: load('./data/events.json'),
  traits: load('./data/traits.json'),
  wealth: load('./data/wealth.json'),
  skillMastery: load('./data/skill_mastery.json'),
  backpackPorts: load('./data/backpack_ports.json'),
  parentsArc: load('./data/parents_arc.json'),
  legacyAndEndings: load('./data/legacy_and_endings.json'),
  livingRoomAndPerks: load('./data/living_room_and_perks.json'),
  vitalsBalance: load('./data/vitals_balance.json'),
  npcInvites: load('./data/npc_invites.json'),
};

const GOLDEN_SLUGS = ['vienna', 'j', 'joyce', 'klay', 'ethan', 'rachel', 'nora', 'dave', 'karen', 'terry', 'linche'];

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log(`  [PASS] ${name}`);
}

function inviteToEvent(inv) {
  return {
    id: `evt_npc_inv_${inv.id}`,
    type: 'npc_invite',
    npcId: inv.npcId,
    title: inv.title,
    desc: inv.story,
    choices: inv.choices.map((ch) => ({
      ...ch,
      requireCheck: Boolean(ch.requireCheck),
      successText: ch.outcome || '',
      successEffects: ch.effects || {},
      failEffects: {},
    })),
  };
}

console.log('=== 11 位金色 NPC 深度多分支與命運去向專項測試 ===');

test('1. 全部 11 位金色 NPC 皆具備前世先知、財力破局、旗標延續與多命運去向資料', () => {
  for (const slug of GOLDEN_SLUGS) {
    const n02 = gameData.npcInvites.find((x) => x.id === `inv_${slug}_n02`);
    const f06 = gameData.npcInvites.find((x) => x.id === `inv_${slug}_f06`);
    const f07 = gameData.npcInvites.find((x) => x.id === `inv_${slug}_f07`);
    const f10 = gameData.npcInvites.find((x) => x.id === `inv_${slug}_f10`);
    const l10 = gameData.npcInvites.find((x) => x.id === `inv_${slug}_l10`);
    assert.ok(n02 && f06 && f07 && f10 && l10, `缺少 ${slug} 關鍵階段邀約`);
    assert.ok(n02.choices.some((c) => Number(c.minRunCount) >= 2 && c.effects?.setFlag), `${slug} n02 需有 2 周目前世選項`);
    assert.ok(f06.choices.some((c) => Number(c.minMoney) >= 5000000), `${slug} f06 需有暴富破局選項`);
    assert.ok(f07.choices.some((c) => Boolean(c.requireFlag)), `${slug} f07 需有承接前段旗標的記憶選項`);
    assert.ok(f10.choices.every((c) => c.effects?.setNpcFate?.title), `${slug} f10 需設定命運去向`);
    assert.ok(l10.choices.every((c) => c.effects?.setNpcFate?.title), `${slug} l10 需設定戀人終章命運去向`);
  }
});

test('2. 1 周目與貧窮狀態隱藏先知及財力選項；2 周目暴富後正確顯現並帶徽章', () => {
  const n02 = inviteToEvent(gameData.npcInvites.find((x) => x.id === 'inv_vienna_n02'));
  const f06 = inviteToEvent(gameData.npcInvites.find((x) => x.id === 'inv_vienna_f06'));

  const m1 = createDefaultMeta();
  m1.runCount = 1;
  const r1 = createInitialRun(m1, gameData);
  r1.money = 5000;
  const ctx1N02 = getEventEffectiveContext(n02, r1, m1, gameData);
  assert.equal(ctx1N02.choices.some((c) => Number(c.minRunCount) >= 2), false, '1 周目不應看到前世先知選項');
  const ctx1F06 = getEventEffectiveContext(f06, r1, m1, gameData);
  assert.equal(ctx1F06.choices.some((c) => Number(c.minMoney) > 0), false, '資產不足不應看到財力破局選項');

  const m2 = createDefaultMeta();
  m2.runCount = 2;
  const r2 = createInitialRun(m2, gameData);
  r2.money = 20000000;
  const ctx2N02 = getEventEffectiveContext(n02, r2, m2, gameData);
  const prophetOpt = ctx2N02.choices.find((c) => c.id === 'vienna_prophet_s2');
  assert.ok(prophetOpt, '2 周目應解鎖前世先知選項');
  assert.equal(prophetOpt._choiceTag, '🔮 前世先知');

  const ctx2F06 = getEventEffectiveContext(f06, r2, m2, gameData);
  const wealthOpt = ctx2F06.choices.find((c) => Number(c.minMoney) > 0);
  assert.ok(wealthOpt, '資金達標應解鎖財力破局選項');
  assert.equal(wealthOpt._choiceTag, '💎 財力破局');
});

test('3. 連續記憶旗標：早期 setFlag 正確解鎖中期 requireFlag 延續選項，終章 setNpcFate 寫入終局傳記', () => {
  const meta = createDefaultMeta();
  meta.runCount = 1;
  const run = createInitialRun(meta, gameData);
  run.age = 55;
  run.alive = true;

  const n02 = inviteToEvent(gameData.npcInvites.find((x) => x.id === 'inv_ethan_n02'));
  const ctx02 = getEventEffectiveContext(n02, run, meta, gameData);
  const firstChoice = ctx02.choices[0];
  resolveEventChoice(run, meta, gameData, n02, firstChoice, null);
  assert.ok((run.npcStoryFlags.golden_npc_ethan || []).includes(firstChoice.effects.setFlag), '應寫入早期記憶旗標');

  const f07 = inviteToEvent(gameData.npcInvites.find((x) => x.id === 'inv_ethan_f07'));
  const ctx07 = getEventEffectiveContext(f07, run, meta, gameData);
  const recallOpt = ctx07.choices.find((c) => c.requireFlag === firstChoice.effects.setFlag);
  assert.ok(recallOpt, '持有對應旗標時應解鎖記憶回響選項');
  assert.equal(recallOpt._choiceTag, '📖 延續選擇');

  const l10 = inviteToEvent(gameData.npcInvites.find((x) => x.id === 'inv_ethan_l10'));
  const ctx10 = getEventEffectiveContext(l10, run, meta, gameData);
  resolveEventChoice(run, meta, gameData, l10, ctx10.choices[0], null);
  assert.equal(run.npcFates.golden_npc_ethan?.title, '填滿留白處的半生伴侶');

  // 檢查舊存檔遷移與終局傳記
  const rawLegacy = JSON.parse(JSON.stringify(run));
  delete rawLegacy.npcStoryFlags;
  delete rawLegacy.npcFates;
  const normed = normalizeRun(rawLegacy);
  assert.deepEqual(normed.npcStoryFlags, {});
  assert.deepEqual(normed.npcFates, {});

  run.age = 80;
  const endRes = computeEnding(run, meta, gameData);
  assert.ok(endRes.endingDesc.includes('同行者命運去向') && endRes.endingDesc.includes('填滿留白處的半生伴侶'), '終局傳記應納入金色 NPC 命運去向');
});

console.log(`=== 11 位金色 NPC 深度分支單元測試全數通過 (${passed}/3) ===`);
