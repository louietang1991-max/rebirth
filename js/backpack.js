/**
 * backpack.js — 時間背包拼圖邏輯（Batch B：7×7=49 格 + 解法 A 四色可旋轉插頭 + 休閒萬用接口 + 先放先得同行上限）
 *
 * Pure ES6+ module. Zero external dependencies. No DOM access.
 * All player-facing strings use Traditional Chinese.
 *
 * Backpack shape (expected on `run.backpack`):
 *   {
 *     rows: 7, cols: 7,
 *     gridSize: '7x7',                 // optional, kept in sync as "rowsxcols"
 *     placedBlocks: [ { instanceId, activityId, npcId?, r, c, rotation, shape?, isMandatory, isNpcBlock, placedOrder? } ],
 *     lockedCells: [ "r,c", ... ],     // grey (age-locked) cells; overlapping them is an overdraft
 *     outsourcedMandatoryIds: [ "act_id", ... ],
 *     pendingPenaltyLocks: 0,          // locks to carry into next turn
 *     nextPlacedOrder: 1,              // monotonic counter for first-placed-first-served priority
 *     lastTurnLayout: [ { activityId, npcId?, r, c, rotation, isNpcBlock, placedOrder? } ],
 *     lesionCells: [ "r,c", ... ],     // 需求五：60 歲後中央病變灰格（會擴散，可治療）
 *     lesionCoexistCells: [ "r,c" ],   // 需求五：帶病共存永久灰格（不擴散、不可再治療）
 *     lesionStats: { spawned, cured, spread, coexist, hospitalizations },
 *     lesionLastTreatTurn: 0,          // 每回合限一次治療介入
 *     lesionSpawnTurn: 0               // 最近一次生成病變的回合
 *   }
 */

import { getCompanyBackpackBlockDef } from './venture.js';
import { getWealthGovernanceBlockDef } from './wealth.js';
import { getLegacyBlueprintBlockDefs } from './legacy.js';
import { getActiveBorrowedTraitEffects, getLesionRiskMultiplier, getLuxuryVitalsBonuses, getVitalsConfig } from './vitals.js';

export const DIRS = ['N', 'E', 'S', 'W'];
export const OPPOSITE = { N: 'S', E: 'W', S: 'N', W: 'E' };
export const DIR_DELTA = {
  N: [-1, 0],
  E: [0, 1],
  S: [1, 0],
  W: [0, -1],
};

export const DEFAULT_PORT_TYPES = {
  art: {
    id: 'art',
    label: '藝術創作',
    shortLabel: '藝',
    icon: '🟣',
    color: '#a855f7',
    borderColor: '#581c87',
    glow: 'rgba(168, 85, 247, 0.85)',
    defaultActivitySide: 'W',
    defaultNpcSide: 'E',
  },
  study_work: {
    id: 'study_work',
    label: '學習職場',
    shortLabel: '學/工',
    icon: '🔵',
    color: '#3b82f6',
    borderColor: '#1e3a8a',
    glow: 'rgba(59, 130, 246, 0.85)',
    defaultActivitySide: 'N',
    defaultNpcSide: 'S',
  },
  social: {
    id: 'social',
    label: '社交人脈',
    shortLabel: '社',
    icon: '🟡',
    color: '#eab308',
    borderColor: '#713f12',
    glow: 'rgba(234, 179, 8, 0.88)',
    defaultActivitySide: 'S',
    defaultNpcSide: 'N',
  },
  invest_home: {
    id: 'invest_home',
    label: '投資家務',
    shortLabel: '投/家',
    icon: '🟢',
    color: '#22c55e',
    borderColor: '#14532d',
    glow: 'rgba(34, 197, 94, 0.85)',
    defaultActivitySide: 'E',
    defaultNpcSide: 'W',
  },
  omni: {
    id: 'omni',
    label: '休閒萬用',
    shortLabel: '萬用',
    icon: '⚪',
    color: '#f8fafc',
    borderColor: '#94a3b8',
    glow: 'rgba(255, 250, 220, 0.95)',
    defaultActivitySide: 'ALL',
    defaultNpcSide: 'ALL',
  },
};

const OMNI_PORTS = { N: 'omni', E: 'omni', S: 'omni', W: 'omni' };

const cellKey = (r, c) => `${r},${c}`;
const toSet = (values) => new Set(Array.isArray(values) ? values : []);

/** Normalise a shape argument into a rectangular copy of 0/1 values. */
function cloneShape(shape) {
  if (!Array.isArray(shape)) return [];
  return shape.map((row) => (Array.isArray(row) ? row.map((v) => (v ? 1 : 0)) : []));
}

/** Rotate a 2D shape clockwise 90° exactly once. Returns a new array. */
function rotateOnce(shape) {
  const src = cloneShape(shape);
  const height = src.length;
  const width = height ? Math.max(0, ...src.map((row) => row.length)) : 0;
  const out = [];
  for (let c = 0; c < width; c++) {
    const row = [];
    for (let r = height - 1; r >= 0; r--) row.push(src[r][c] || 0);
    out.push(row);
  }
  return out;
}

/**
 * Rotate `shape` clockwise 90° `times` times ((times % 4 + 4) % 4).
 * Never mutates the input; always returns a new 2D array.
 */
export function rotateShape(shape, times = 1) {
  const n = ((Math.trunc(Number(times)) || 0) % 4 + 4) % 4;
  let result = cloneShape(shape);
  for (let i = 0; i < n; i++) result = rotateOnce(result);
  return result;
}

/**
 * Cells occupied by `shape` when its top-left corner sits at (r, c).
 * @returns {{ r: number, c: number, key: string }[]}
 */
export function getOccupiedCells(shape, r, c) {
  const cells = [];
  if (!Array.isArray(shape)) return cells;
  for (let dr = 0; dr < shape.length; dr++) {
    const row = shape[dr];
    if (!Array.isArray(row)) continue;
    for (let dc = 0; dc < row.length; dc++) {
      if (row[dc] === 1) {
        cells.push({ r: r + dr, c: c + dc, key: cellKey(r + dr, c + dc) });
      }
    }
  }
  return cells;
}

/** Keys covered by a placed block, preferring its stored `shape` when present. */
function blockCellKeys(block) {
  if (!block || !Array.isArray(block.shape)) return [];
  return getOccupiedCells(block.shape, block.r, block.c).map((cell) => cell.key);
}

/** Coordinates [r, c] covered by a placed block. */
function blockCellCoords(block) {
  if (!block || !Array.isArray(block.shape)) return [];
  return getOccupiedCells(block.shape, block.r, block.c).map((cell) => [cell.r, cell.c]);
}

/** The 4-directional neighbours of a cell. */
function neighbourCoords(r, c) {
  return [
    [r - 1, c],
    [r + 1, c],
    [r, c - 1],
    [r, c + 1],
  ];
}

/* ------------------------------------------------------------------ */
/* Batch B：解法 A 四色可旋轉插頭 ＋ 休閒萬用接口 ＋ 先放先得人數上限      */
/* ------------------------------------------------------------------ */

export function getPortTypesCatalog(gameData = null) {
  const fromData = gameData && gameData.backpackPorts && gameData.backpackPorts.portTypes;
  if (fromData && typeof fromData === 'object') {
    return { ...DEFAULT_PORT_TYPES, ...fromData };
  }
  return { ...DEFAULT_PORT_TYPES };
}

export function getPortTypeMeta(portType, gameData = null) {
  if (!portType) return null;
  const catalog = getPortTypesCatalog(gameData);
  return catalog[portType] || DEFAULT_PORT_TYPES[portType] || null;
}

function normalizePortsObject(raw) {
  const out = { N: null, E: null, S: null, W: null };
  if (!raw || typeof raw !== 'object') return out;
  for (const dir of DIRS) {
    const val = raw[dir];
    if (typeof val === 'string' && val.length > 0) {
      out[dir] = val;
    }
  }
  return out;
}

/**
 * Resolve base (rotation=0) ports for an activity or NPC definition/id.
 */
export function getBasePorts(defOrBlock, gameData = null, isNpcHint = null) {
  if (!defOrBlock) return { N: null, E: null, S: null, W: null };
  if (defOrBlock.isChildBlock === true) {
    return normalizePortsObject(OMNI_PORTS);
  }
  if (defOrBlock._dynamicPorts && typeof defOrBlock._dynamicPorts === 'object') {
    return normalizePortsObject(defOrBlock._dynamicPorts);
  }
  const isNpc = isNpcHint !== null ? Boolean(isNpcHint) : Boolean(defOrBlock.isNpcBlock);
  const portCfg = gameData && gameData.backpackPorts && typeof gameData.backpackPorts === 'object'
    ? gameData.backpackPorts
    : null;

  const id = isNpc ? (defOrBlock.npcId || defOrBlock.id) : (defOrBlock.activityId || defOrBlock.id);

  // 1. 優先讀取 data/backpack_ports.json 對應條目
  if (portCfg && id) {
    const bucket = isNpc ? portCfg.npcs : portCfg.activities;
    if (bucket && bucket[id] && bucket[id].ports && typeof bucket[id].ports === 'object') {
      return normalizePortsObject(bucket[id].ports);
    }
  }

  // 2. 其次讀取定義本身內嵌的 ports 欄位
  if (defOrBlock.ports && typeof defOrBlock.ports === 'object') {
    return normalizePortsObject(defOrBlock.ports);
  }

  // 3. 自動推導備援（確保未來新增活動或自訂 Mod 不必手動配置也能正常運作）
  if (isNpc) {
    const mentor = gameData && gameData.skillMastery && gameData.skillMastery.npcSkillMentors
      ? gameData.skillMastery.npcSkillMentors[id]
      : null;
    const sk = mentor && mentor.skill ? mentor.skill : 'social';
    if (sk === 'art') return normalizePortsObject({ E: 'art' });
    if (sk === 'study' || sk === 'work') return normalizePortsObject({ S: 'study_work' });
    if (sk === 'invest') return normalizePortsObject({ W: 'invest_home' });
    return normalizePortsObject({ N: 'social' });
  }

  if (id === 'vanilla_act_rest' || id === 'mandatory_health_care') {
    return normalizePortsObject({});
  }
  if (defOrBlock.isRestOrLeisure === true || defOrBlock.category === 'leisure' || defOrBlock.category === 'health') {
    return normalizePortsObject(OMNI_PORTS);
  }
  if (defOrBlock.category === 'art') return normalizePortsObject({ W: 'art' });
  if (defOrBlock.category === 'academic' || defOrBlock.category === 'work') {
    return normalizePortsObject({ N: 'study_work' });
  }
  if (defOrBlock.category === 'social') return normalizePortsObject({ S: 'social' });
  if (defOrBlock.category === 'finance' || defOrBlock.category === 'business' || defOrBlock.category === 'mandatory') {
    return normalizePortsObject({ E: 'invest_home' });
  }
  return normalizePortsObject({ N: 'study_work' });
}

/**
 * 1. 計算方塊經 rotation (0~3，順時針 90°) 旋轉後的各邊插頭
 */
export function getRotatedPorts(basePorts = {}, rotation = 0) {
  const rot = ((Math.trunc(Number(rotation)) || 0) % 4 + 4) % 4;
  const out = { N: null, E: null, S: null, W: null };
  if (!basePorts || typeof basePorts !== 'object') return out;
  for (let i = 0; i < 4; i++) {
    const srcDir = DIRS[i];
    const portType = basePorts[srcDir] || null;
    if (!portType) continue;
    const dstDir = DIRS[(i + rot) % 4];
    out[dstDir] = portType;
  }
  return out;
}

/**
 * 2. 判定兩個插頭是否能接通（同色，或任一方為 omni 萬用）
 */
export function isPortCompatible(portA, portB) {
  if (!portA || !portB) return false;
  return portA === portB || portA === 'omni' || portB === 'omni';
}

/** 童年期（6–12 歲）簡化為相鄰即連攜；未傳 run.age 時維持嚴格四色插頭規則。 */
export function isChildhoodSimplePorts(run) {
  if (!run || run.age === undefined || run.age === null) return false;
  const age = Number(run.age);
  return Number.isFinite(age) && age < 13;
}

/**
 * 取得活動的同行人數上限（maxCompanions：0=獨處、1=雙人先放先得、2~3=多人活動）
 */
export function getActivityMaxCompanions(actOrDef, gameData = null) {
  if (!actOrDef) return 0;
  const id = actOrDef.activityId || actOrDef.id;
  const portCfg = gameData && gameData.backpackPorts && gameData.backpackPorts.activities;
  if (portCfg && id && portCfg[id] && Number.isFinite(Number(portCfg[id].maxCompanions))) {
    return Math.max(0, Math.trunc(Number(portCfg[id].maxCompanions)));
  }
  if (Number.isFinite(Number(actOrDef.maxCompanions))) {
    return Math.max(0, Math.trunc(Number(actOrDef.maxCompanions)));
  }
  if (id === 'vanilla_act_rest' || id === 'mandatory_health_care') return 0;
  return 1;
}

/** 計算兩個插頭表是否有色系接通（童年 simpleAdjacency=true 時不限色直接連攜） */
export function matchPortTypes(actPorts, npcPorts, simpleAdjacency = false) {
  if (simpleAdjacency) return 'omni';
  const actTypes = [...new Set(DIRS.map((d) => actPorts && actPorts[d]).filter(Boolean))];
  const npcTypes = [...new Set(DIRS.map((d) => npcPorts && npcPorts[d]).filter(Boolean))];
  for (const a of actTypes) {
    for (const b of npcTypes) {
      if (isPortCompatible(a, b)) {
        return a === 'omni' ? b : a;
      }
    }
  }
  return null;
}

/**
 * 3. 檢查活動方塊 A 與 NPC 方塊 B 的貼合邊是否成功對接
 *    支援傳入 { cells: [[r,c], ...] } 或標準 placedBlock ({ shape, r, c })。
 */
export function findPortConnection(actBlock, npcBlock, actPorts, npcPorts, opts = {}) {
  const actCoords = Array.isArray(actBlock && actBlock.cells) ? actBlock.cells : blockCellCoords(actBlock);
  const npcCoords = Array.isArray(npcBlock && npcBlock.cells) ? npcBlock.cells : blockCellCoords(npcBlock);
  const npcCellSet = new Set(npcCoords.map(([r, c]) => cellKey(r, c)));
  const simpleAdjacency = Boolean(opts && opts.simpleAdjacency);
  const physicalEdges = [];
  const physicalSides = new Set();

  for (const [r, c] of actCoords) {
    for (const dir of DIRS) {
      const [dr, dc] = DIR_DELTA[dir];
      const nr = r + dr;
      const nc = c + dc;
      if (!npcCellSet.has(cellKey(nr, nc))) continue;
      physicalSides.add(dir);
      physicalEdges.push({ r, c, dir, nr, nc });
    }
  }

  if (physicalEdges.length === 0) {
    return { connected: false, edge: null, edges: [], sharedEdgeCount: 0, distinctSidesCount: 0, matchedPort: null };
  }

  const matchedPort = matchPortTypes(actPorts, npcPorts, simpleAdjacency);

  if (!matchedPort) {
    return { connected: false, edge: null, edges: [], sharedEdgeCount: 0, distinctSidesCount: 0, matchedPort: null };
  }

  const edges = physicalEdges.map((e) => ({ ...e, matchedPort }));
  return {
    connected: true,
    edge: edges[0],
    edges,
    sharedEdgeCount: physicalEdges.length,
    distinctSidesCount: physicalSides.size,
    matchedPort,
  };
}

/**
 * 4. 依「先放先得（placedOrder 升冪）」與活動人數上限（maxCompanions）計算所有有效配對
 */
export function resolveCompanionLinks(placedBlocks, gameData = null, run = null) {
  const list = Array.isArray(placedBlocks) ? placedBlocks.filter(Boolean) : [];
  const activeLinks = [];
  const overflowLinks = [];
  const blockPorts = {};

  const decorated = list.map((block, idx) => {
    const { def, kind } = resolveBlockDef(block, gameData, run);
    const placedOrder = Number.isFinite(Number(block.placedOrder))
      ? Number(block.placedOrder)
      : idx + 1;
    const basePorts = getBasePorts(def || block, gameData, block.isNpcBlock === true);
    const rotatedPorts = getRotatedPorts(basePorts, block.rotation || 0);
    const rawMaxCompanions = block.isNpcBlock ? 0 : getActivityMaxCompanions(def || block, gameData);
    const hasPersianScepter = Array.isArray(run?.expedition?.equippedRelics) &&
      run.expedition.equippedRelics.includes('relic_persian_scepter');
    const maxCompanions = rawMaxCompanions > 0 && hasPersianScepter ? rawMaxCompanions + 1 : rawMaxCompanions;
    const coords = blockCellCoords(block);
    const name = (def && def.name) || (block.isNpcBlock ? block.npcId : block.activityId) || '';

    blockPorts[block.instanceId] = {
      instanceId: block.instanceId,
      isNpcBlock: block.isNpcBlock === true,
      basePorts,
      rotatedPorts,
      maxCompanions,
      activeCompanionCount: 0,
      overflowCompanionCount: 0,
      placedOrder,
    };

    return {
      block,
      def,
      kind,
      name,
      coords,
      placedOrder,
      idx,
      basePorts,
      rotatedPorts,
      maxCompanions,
    };
  });

  const activities = decorated.filter((item) => !item.block.isNpcBlock);
  const npcs = decorated.filter((item) => item.block.isNpcBlock);

  for (const act of activities) {
    if (act.maxCompanions <= 0) continue;
    const candidates = [];

    for (const npc of npcs) {
      const explicitPairId = npc.block.pairedActivityInstanceId || null;
      let res;
      let embraceBonusPct = 0;
      let isListPair = false;

      if (explicitPairId) {
        if (explicitPairId !== act.block.instanceId) continue;
        const matchedPort = matchPortTypes(act.rotatedPorts, npc.rotatedPorts, isChildhoodSimplePorts(run));
        if (!matchedPort) continue;
        isListPair = true;
        res = { connected: true, edge: null, edges: [], sharedEdgeCount: 0, distinctSidesCount: 1, matchedPort };
      } else {
        if (act.block.isListModeBlock || npc.block.isListModeBlock) continue;
        res = findPortConnection(
          { cells: act.coords },
          { cells: npc.coords },
          act.rotatedPorts,
          npc.rotatedPorts,
          { simpleAdjacency: isChildhoodSimplePorts(run) }
        );
        if (res.connected) {
          const embraceMap = (npc.def && npc.def.embraceEdgeBonuses) || {};
          if (res.distinctSidesCount >= 3 && Number(embraceMap['3']) > 0) {
            embraceBonusPct = Number(embraceMap['3']);
          } else if (res.distinctSidesCount >= 2 && Number(embraceMap['2']) > 0) {
            embraceBonusPct = Number(embraceMap['2']);
          }
        }
      }

      if (res.connected) {
        candidates.push({
          actInstanceId: act.block.instanceId,
          activityId: act.block.activityId,
          actName: act.name,
          npcInstanceId: npc.block.instanceId,
          npcId: npc.block.npcId,
          childId: npc.block.childId || (npc.def && npc.def.childId) || null,
          isChildBlock: Boolean(npc.block.isChildBlock || (npc.def && npc.def.isChildBlock)),
          npcName: npc.name,
          placedOrder: npc.placedOrder,
          npcArrayIdx: npc.idx,
          edge: res.edge,
          edges: res.edges,
          sharedEdgeCount: res.sharedEdgeCount,
          distinctSidesCount: res.distinctSidesCount,
          embraceBonusPct,
          isListPair,
          synergyBonusMult: Number(npc.def && npc.def.synergyBonusMult) || 1,
          attachmentStyle: (npc.def && npc.def.attachmentStyle) || null,
          relationTag: (npc.def && npc.def.relationTag) || 'friend',
          matchedPort: res.matchedPort,
          portMeta: getPortTypeMeta(res.matchedPort, gameData),
          maxSlots: act.maxCompanions,
        });
      }
    }

    // 關鍵規則：先放到背包的人物優先獲得配對名額（placedOrder 升冪，同序再依陣列順位）
    candidates.sort((a, b) => (a.placedOrder - b.placedOrder) || (a.npcArrayIdx - b.npcArrayIdx));

    candidates.forEach((item, rank) => {
      const link = {
        ...item,
        slotIndex: rank + 1,
        overflow: rank >= act.maxCompanions,
      };
      if (rank < act.maxCompanions) {
        activeLinks.push(link);
        blockPorts[act.block.instanceId].activeCompanionCount += 1;
        blockPorts[item.npcInstanceId].activeCompanionCount += 1;
      } else {
        overflowLinks.push(link);
        blockPorts[act.block.instanceId].overflowCompanionCount += 1;
        blockPorts[item.npcInstanceId].overflowCompanionCount += 1;
      }
    });
  }

  return { activeLinks, overflowLinks, blockPorts };
}

/**
 * 預覽把 candidateBlock 放到 (r, c) 時會形成的接通與滿員連線（供滑鼠懸停即時預覽）
 */
export function previewBlockConnections(backpack, candidateBlock, gameData = null, run = null) {
  if (!backpack || !candidateBlock) return { activeLinks: [], overflowLinks: [] };
  const placed = Array.isArray(backpack.placedBlocks) ? backpack.placedBlocks.filter(Boolean) : [];
  const tempId = candidateBlock.instanceId || '__hover_preview__';
  const maxOrder = placed.reduce(
    (m, b, idx) => Math.max(m, Number.isFinite(Number(b.placedOrder)) ? Number(b.placedOrder) : idx + 1),
    Number(backpack.nextPlacedOrder) || 0
  );
  const simulated = placed
    .filter((b) => b.instanceId !== tempId)
    .concat([
      {
        ...candidateBlock,
        instanceId: tempId,
        placedOrder: Number.isFinite(Number(candidateBlock.placedOrder))
          ? Number(candidateBlock.placedOrder)
          : maxOrder + 1,
      },
    ]);
  const res = resolveCompanionLinks(simulated, gameData, run);
  return {
    activeLinks: res.activeLinks.filter(
      (l) => l.actInstanceId === tempId || l.npcInstanceId === tempId
    ),
    overflowLinks: res.overflowLinks.filter(
      (l) => l.actInstanceId === tempId || l.npcInstanceId === tempId
    ),
  };
}

/**
 * Check whether `shape` can be placed at (r, c).
 * Overlapping grey `backpack.lockedCells` IS allowed and reported as overdraft.
 *
 * @returns {{ valid: boolean, reason: string|null, overdraftCells: string[] }}
 */
export function canPlaceBlock(backpack, shape, r, c, ignoreInstanceId = null) {
  if (!backpack || typeof backpack !== 'object') {
    return { valid: false, reason: '背包資料無效', overdraftCells: [] };
  }
  const rows = backpack.rows;
  const cols = backpack.cols;
  const cells = getOccupiedCells(shape, r, c);

  for (const cell of cells) {
    if (!(cell.r >= 0 && cell.r < rows && cell.c >= 0 && cell.c < cols)) {
      return { valid: false, reason: '超出背包邊界', overdraftCells: [] };
    }
  }

  const occupied = new Set();
  const placed = Array.isArray(backpack.placedBlocks) ? backpack.placedBlocks : [];
  for (const block of placed) {
    if (!block || (ignoreInstanceId !== null && block.instanceId === ignoreInstanceId)) continue;
    for (const key of blockCellKeys(block)) occupied.add(key);
  }
  for (const cell of cells) {
    if (occupied.has(cell.key)) {
      return { valid: false, reason: '與其他方塊重疊', overdraftCells: [] };
    }
  }

  // 需求五：病變灰格（活性與帶病共存）與老化鎖格同屬「可重疊但透支」格
  const locked = new Set([
    ...toSet(backpack.lockedCells),
    ...normalizeLesionKeys(backpack.lesionCells),
    ...normalizeLesionKeys(backpack.lesionCoexistCells),
  ]);
  const overdraftCells = cells.filter((cell) => locked.has(cell.key)).map((cell) => cell.key);
  return { valid: true, reason: null, overdraftCells };
}

/**
 * First non-overlapping position for `shape`, preferring layouts without overdraft.
 * Returns { r, c, overdraftCells } or null when nothing fits at all.
 */
function findPlacement(backpack, shape) {
  const rows = backpack.rows || 0;
  const cols = backpack.cols || 0;
  let fallback = null;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const check = canPlaceBlock(backpack, shape, r, c);
      if (!check.valid) continue;
      if (check.overdraftCells.length === 0) return { r, c, overdraftCells: [] };
      if (!fallback) fallback = { r, c, overdraftCells: check.overdraftCells };
    }
  }
  return fallback;
}

/**
 * Age-based grey-cell count for Batch B (7×7 = 49 grid):
 *   - 6–39 歲：0 格（童年 5×5 → 少年 6×6 → 成年 7×7 完整空間）
 *   - 40–59 歲：1–5 格輕度老化
 *   - 60–80 歲：6–12 格邊緣老化鎖死（剩餘 37–43 格可用）
 */
function baseAgeLocks(age = 0) {
  const a = Number(age);
  if (!Number.isFinite(a) || a < 40) return 0;
  if (a < 60) return Math.min(5, Math.max(1, Math.floor((a - 36) / 4)));
  return Math.min(12, 6 + Math.floor((a - 60) / 3));
}

function shuffleInPlace(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/**
 * Pick this turn's grey (locked) cells from age + carried penalties.
 * Prefers outer edge cells first so ageing visibly shrinks the board perimeter.
 * Always leaves at least 4 cells free. Updates run.backpack.lockedCells and
 * resets run.backpack.pendingPenaltyLocks.
 */
export function generateTurnLockedCells(run) {
  if (!run || typeof run !== 'object' || !run.backpack || typeof run.backpack !== 'object') {
    return [];
  }
  const bp = run.backpack;
  const rows = Math.max(0, Math.trunc(Number(bp.rows)) || 0);
  const cols = Math.max(0, Math.trunc(Number(bp.cols)) || 0);
  const totalCells = rows * cols;
  const age = run.age !== undefined && run.age !== null ? run.age : 0;

  const penalty = Math.max(0, Math.trunc(Number(bp.pendingPenaltyLocks)) || 0);
  const cap = Math.max(0, totalCells - 4);
  let ageLocks = baseAgeLocks(age);
  const hasDoctor = !!(run.wealth && Array.isArray(run.wealth.staffIds) && run.wealth.staffIds.includes('staff_doctor'));
  if ((run.attributes && Number(run.attributes.body) >= 20) || hasDoctor) {
    ageLocks = Math.floor(ageLocks / 2);
  }
  // Batch F：全球長壽科學研究院延長晚年黃金狀態（高齡鎖格再減半）
  const luxIds = run.wealth && Array.isArray(run.wealth.luxuryIds) ? run.wealth.luxuryIds : [];
  if (luxIds.includes('lux_wellness_longevity_inst')) {
    ageLocks = Math.floor(ageLocks / 2);
  }
  // Batch G：崑崙長生玉髓（55 歲後老化鎖格再減半）
  const eqRelics = run.expedition && Array.isArray(run.expedition.equippedRelics) ? run.expedition.equippedRelics : [];
  if (eqRelics.includes('relic_kunlun_jade')) {
    ageLocks = Math.floor(ageLocks / 2);
  }
  // Batch G：遠征進行期間自動鎖定遠征投入格（6–10 格不可移除）
  const activeExpeditionLocks =
    run.expedition && run.expedition.active && Number(run.expedition.active.lockCells) > 0
      ? Math.max(0, Math.trunc(Number(run.expedition.active.lockCells)))
      : 0;
  // 風口資本籌備期間自動鎖定籌備投入格（例如 6–8 格，持續 2 回合）
  const activeWindfallPrepLocks =
    run.windfallTrack &&
    run.windfallTrack.prep &&
    Number(run.windfallTrack.prep.turnsRemaining) > 0 &&
    Number(run.windfallTrack.prep.lockCells) > 0
      ? Math.max(0, Math.trunc(Number(run.windfallTrack.prep.lockCells)))
      : 0;
  // Batch F：亞健康紅燈（health < 35）提前觸發額外 3 格身體鎖死
  const earlyHealthLocks = Number.isFinite(Number(run.health)) && Number(run.health) < 35 ? 3 : 0;
  const activeChallenges = Array.isArray(run.originConfig && run.originConfig.challengeIds)
    ? run.originConfig.challengeIds
    : [];
  const challengeExtraLocks = activeChallenges.includes('chal_time_compression') ? 6 : 0;
  const lockCount = Math.min(
    ageLocks + earlyHealthLocks + penalty + challengeExtraLocks + activeExpeditionLocks + activeWindfallPrepLocks,
    cap
  );

  const borderPool = [];
  const innerPool = [];
  // 需求五：病變灰格佔用的座標不再重複作為老化鎖格，維持兩種灰格語意分離
  const lesionBlocked = new Set([
    ...normalizeLesionKeys(bp.lockedCells),
    ...normalizeLesionKeys(bp.lesionCells),
    ...normalizeLesionKeys(bp.lesionCoexistCells),
  ]);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const key = cellKey(r, c);
      if (lesionBlocked.has(key)) continue;
      if (r === 0 || r === rows - 1 || c === 0 || c === cols - 1) {
        borderPool.push(key);
      } else {
        innerPool.push(key);
      }
    }
  }
  shuffleInPlace(borderPool);
  shuffleInPlace(innerPool);
  const orderedPool = borderPool.concat(innerPool);
  const selectedCells = orderedPool.slice(0, lockCount);

  bp.lockedCells = selectedCells;
  bp.pendingPenaltyLocks = 0;
  return selectedCells;
}

/* ------------------------------------------------------------------ */
/* 需求五：60 歲後中央「病變灰格」與醫療／護理／擴散系統                  */
/* ------------------------------------------------------------------ */

const numOr = (v, fallback = 0) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
};
const clampNum = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

const ETHAN_NPC_ID = 'golden_npc_ethan';
const LESION_TREATMENT_ORDER = ['public', 'private', 'care'];

export const LESION_CONFIG = {
  minAge: 60,
  centerSize: 3,
  maxActiveCells: 6,
  spawn: {
    baseChance: 0.1,
    chancePerYear: 0.012,
    maxChance: 0.45,
    healthRef: 60,
    healthSpan: 40,
    maxHealthFactor: 2,
  },
  spread: { healthPenalty: 5, moodPenalty: 3 },
  hospitalization: { clearCount: 2, stabilizeHealthTo: 38 },
  treatments: {
    public: {
      id: 'public',
      label: '基礎公營醫療',
      desc: '低費用但療程保守：檢定難度高，且當回合需額外鎖定 2 格休養空間。',
      money: 20000,
      difficulty: 13,
      restLocks: 2,
    },
    private: {
      id: 'private',
      label: '頂級私家／標靶治療',
      desc: '固定底價 $30 萬 + 總資產 0.4%（上限 $20 億），療程最有效；聘有私人御醫或擁有生命科學設施可半價並提供檢定 +3。',
      money: 0,
      baseCost: 300000,
      assetRatio: 0.004,
      maxCost: 2000000000,
      difficulty: 9,
      facilityDiscount: 0.5,
      facilityBonus: 3,
    },
    care: {
      id: 'care',
      label: '親友貼身護理',
      desc: '免高額金錢，但需將配偶、子女或已救下的陳醫生方塊擺在病變灰格的正交相鄰處。',
      money: 0,
      difficulty: 11,
      companionBonus: { spouse: 4, child: 3, ethan: 6 },
    },
  },
};

/** 只保留合法 "r,c" 字串並去重。 */
function normalizeLesionKeys(values) {
  const out = [];
  const seen = new Set();
  for (const v of Array.isArray(values) ? values : []) {
    if (typeof v !== 'string') continue;
    const m = /^(\d+),(\d+)$/.exec(v.trim());
    if (!m) continue;
    const key = `${Number(m[1])},${Number(m[2])}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(key);
  }
  return out;
}

/** 確保 `run.backpack` 上的病變欄位齊備（舊存檔相容）。 */
export function ensureLesionState(run) {
  if (!run || typeof run !== 'object') return null;
  const bp = run.backpack;
  if (!bp || typeof bp !== 'object') return null;
  bp.lesionCells = normalizeLesionKeys(bp.lesionCells);
  bp.lesionCoexistCells = normalizeLesionKeys(bp.lesionCoexistCells);
  const st = bp.lesionStats && typeof bp.lesionStats === 'object' ? bp.lesionStats : {};
  bp.lesionStats = {
    spawned: Math.max(0, Math.trunc(numOr(st.spawned))),
    cured: Math.max(0, Math.trunc(numOr(st.cured))),
    spread: Math.max(0, Math.trunc(numOr(st.spread))),
    coexist: Math.max(0, Math.trunc(numOr(st.coexist))),
    hospitalizations: Math.max(0, Math.trunc(numOr(st.hospitalizations))),
  };
  bp.lesionLastTreatTurn = Math.max(0, Math.trunc(numOr(bp.lesionLastTreatTurn)));
  bp.lesionSpawnTurn = Math.max(0, Math.trunc(numOr(bp.lesionSpawnTurn)));
  return bp;
}

/** 病變灰格座標集合（活性 / 帶病共存 / 全部）。 */
export function getLesionCellKeys(run) {
  const bp = ensureLesionState(run);
  if (!bp) return { active: [], coexist: [], all: [] };
  const active = [...bp.lesionCells];
  const coexist = [...bp.lesionCoexistCells];
  return { active, coexist, all: [...active, ...coexist] };
}

/** 60 歲後每回合突發疾病的機率（0–1）。 */
export function getLesionSpawnChance(run, gameData = null) {
  const cfg = LESION_CONFIG.spawn;
  const age = numOr(run && run.age);
  if (age < LESION_CONFIG.minAge) return 0;
  const ageChance = cfg.baseChance + Math.max(0, age - LESION_CONFIG.minAge) * cfg.chancePerYear;
  const health = numOr(run && run.health, 100);
  const healthFactor = clampNum(1 + Math.max(0, cfg.healthRef - health) / cfg.healthSpan, 1, cfg.maxHealthFactor);
  const risk = getLesionRiskMultiplier(run, gameData);
  return clampNum(ageChance * healthFactor * risk.multiplier, 0, cfg.maxChance);
}

/** 中央 3×3 內可生成病變的空格（避開既有灰格、病變格與已佔用方塊格）。 */
function getCentralFreeCells(bp) {
  const rows = Math.max(0, Math.trunc(numOr(bp.rows)));
  const cols = Math.max(0, Math.trunc(numOr(bp.cols)));
  const size = LESION_CONFIG.centerSize;
  const half = Math.floor(size / 2);
  const centerR = Math.floor(rows / 2);
  const centerC = Math.floor(cols / 2);
  const r0 = clampNum(centerR - half, 0, Math.max(0, rows - size));
  const c0 = clampNum(centerC - half, 0, Math.max(0, cols - size));

  const blocked = new Set([
    ...normalizeLesionKeys(bp.lockedCells),
    ...bp.lesionCells,
    ...bp.lesionCoexistCells,
  ]);
  for (const block of Array.isArray(bp.placedBlocks) ? bp.placedBlocks : []) {
    for (const key of blockCellKeys(block)) blocked.add(key);
  }

  const pool = [];
  for (let r = r0; r < Math.min(rows, r0 + size); r++) {
    for (let c = c0; c < Math.min(cols, c0 + size); c++) {
      const key = cellKey(r, c);
      if (!blocked.has(key)) pool.push(key);
    }
  }
  // 中央 3×3 全滿時退回全盤空格，確保病程仍能推進（不會因擠滿而永久停擺）
  if (pool.length === 0) {
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const key = cellKey(r, c);
        if (!blocked.has(key)) pool.push(key);
      }
    }
  }
  return pool;
}

/**
 * 回合伊始的病變生成：60 歲起依機率於中央 3×3 鎖死 1 格病變灰格。
 * @returns {{ spawned: boolean, cellKey?: string, chance: number, reason: string|null }}
 */
export function generateTurnLesions(run, gameData = null) {
  const bp = ensureLesionState(run);
  if (!bp) return { spawned: false, chance: 0, reason: '背包資料無效' };
  const chance = getLesionSpawnChance(run, gameData);
  if (chance <= 0) return { spawned: false, chance, reason: '尚未達 60 歲' };
  if (bp.lesionCells.length >= LESION_CONFIG.maxActiveCells) {
    return { spawned: false, chance, reason: '已達病變格上限' };
  }
  const pool = getCentralFreeCells(bp);
  if (pool.length === 0) return { spawned: false, chance, reason: '棋盤已無可鎖死空間' };
  if (Math.random() >= chance) return { spawned: false, chance, reason: null };

  const key = pool[Math.floor(Math.random() * pool.length)];
  bp.lesionCells.push(key);
  bp.lesionStats.spawned += 1;
  bp.lesionSpawnTurn = Math.max(0, Math.trunc(numOr(run.turn)));
  return { spawned: true, cellKey: key, chance, reason: null };
}

/** 與 `key` 正交相連的病變格群（含自身）。 */
function getLesionCluster(bp, key) {
  const set = new Set(bp.lesionCells);
  if (!set.has(key)) return [];
  const cluster = [];
  const queue = [key];
  const seen = new Set([key]);
  while (queue.length > 0) {
    const cur = queue.shift();
    cluster.push(cur);
    const [r, c] = cur.split(',').map(Number);
    for (const [nr, nc] of neighbourCoords(r, c)) {
      const nk = cellKey(nr, nc);
      if (!set.has(nk) || seen.has(nk)) continue;
      seen.add(nk);
      queue.push(nk);
    }
  }
  return cluster;
}

function shiftRunStat(run, statKey, delta) {
  const cur = numOr(run[statKey]);
  run[statKey] = Math.max(0, cur + delta);
}

/** 私營治療是否享有私人御醫／生命科學設施優惠。 */
function hasPrivateCareFacility(run, gameData = null) {
  const staffIds = Array.isArray(run?.wealth?.staffIds) ? run.wealth.staffIds : [];
  if (staffIds.includes('staff_doctor')) return true;
  return getLuxuryVitalsBonuses(run, gameData).wellnessOwnedCount > 0;
}

/** 計算頂級私家／標靶治療的實際費用。 */
export function computePrivateLesionCost(run, gameData = null) {
  const cfg = LESION_CONFIG.treatments.private;
  const money = Math.max(0, numOr(run?.money));
  let cost = cfg.baseCost + money * cfg.assetRatio;
  cost = Math.min(cost, cfg.maxCost);
  if (hasPrivateCareFacility(run, gameData)) cost *= cfg.facilityDiscount;
  return Math.max(0, Math.round(cost));
}

/** 灰格相鄰的貼身護理人選與加值。 */
export function getLesionCareCompanions(run, targetKey) {
  const bp = ensureLesionState(run);
  const out = { spouse: false, child: false, ethan: false, bonus: 0, labels: [] };
  if (!bp) return out;
  const [r, c] = String(targetKey).split(',').map(Number);
  const neighbourKeys = new Set(neighbourCoords(r, c).map(([nr, nc]) => cellKey(nr, nc)));
  const spouseId = run.marriage && typeof run.marriage.spouseId === 'string' ? run.marriage.spouseId : null;
  const ethanRescued = Array.isArray(run.npcCrises?.rescuedIds) && run.npcCrises.rescuedIds.includes(ETHAN_NPC_ID);
  const cfg = LESION_CONFIG.treatments.care.companionBonus;

  for (const block of Array.isArray(bp.placedBlocks) ? bp.placedBlocks : []) {
    if (!block) continue;
    const touches = blockCellKeys(block).some((k) => neighbourKeys.has(k));
    if (!touches) continue;
    if (block.isChildBlock) {
      out.child = true;
    } else if (block.isNpcBlock && spouseId && block.npcId === spouseId) {
      out.spouse = true;
    } else if (block.isNpcBlock && ethanRescued && block.npcId === ETHAN_NPC_ID) {
      out.ethan = true;
    }
  }
  if (out.spouse) out.labels.push(`配偶 +${cfg.spouse}`);
  if (out.child) out.labels.push(`子女 +${cfg.child}`);
  if (out.ethan) out.labels.push(`陳醫生 +${cfg.ethan}`);
  out.bonus = (out.spouse ? cfg.spouse : 0) + (out.child ? cfg.child : 0) + (out.ethan ? cfg.ethan : 0);
  return out;
}

/**
 * 準備一次治療介入：回傳刮刮卡檢定設定與費用。
 * 每回合限一次（`bp.lesionLastTreatTurn`），且需為活性病變格。
 */
export function prepareLesionTreatment(run, cellKey, treatmentId, gameData = null) {
  const bp = ensureLesionState(run);
  if (!bp) return { ok: false, reason: '背包資料無效' };
  const key = normalizeLesionKeys([String(cellKey)])[0];
  if (!key || !bp.lesionCells.includes(key)) {
    return { ok: false, reason: '此格並非活性病變灰格。' };
  }
  if (!LESION_TREATMENT_ORDER.includes(treatmentId)) {
    return { ok: false, reason: '未知的治療方案。' };
  }
  if (Math.trunc(numOr(bp.lesionLastTreatTurn)) === Math.trunc(numOr(run.turn))) {
    return { ok: false, reason: '本回合已完成一次治療介入，請下回合再嘗試。' };
  }

  const t = LESION_CONFIG.treatments[treatmentId];
  const attrs = run.attributes && typeof run.attributes === 'object' ? run.attributes : {};
  const attrValue = numOr(attrs.body, 10);
  const luckValue = numOr(attrs.luck, 10);
  let cost = 0;
  let bonusFlat = 0;
  let extraRestLocks = 0;
  const notes = [];

  if (treatmentId === 'public') {
    cost = t.money;
    extraRestLocks = t.restLocks;
    notes.push(`當回合額外鎖定 ${t.restLocks} 格休養`);
  } else if (treatmentId === 'private') {
    cost = computePrivateLesionCost(run, gameData);
    if (hasPrivateCareFacility(run, gameData)) {
      bonusFlat += t.facilityBonus;
      notes.push(`私人御醫／生命科學設施：半價並檢定 +${t.facilityBonus}`);
    }
  } else {
    const care = getLesionCareCompanions(run, key);
    if (care.bonus <= 0) {
      return {
        ok: false,
        reason: '需先將配偶、子女或已救下的陳醫生方塊擺到該病變灰格的正交相鄰處。',
      };
    }
    bonusFlat += care.bonus;
    notes.push(`貼身護理加值：${care.labels.join('、')}`);
  }

  const money = Math.max(0, numOr(run.money));
  if (cost > money) {
    return { ok: false, reason: `資金不足（需 $${cost.toLocaleString('en-US')}，現有 $${Math.round(money).toLocaleString('en-US')}）。` };
  }

  return {
    ok: true,
    cellKey: key,
    treatmentId,
    cost,
    extraRestLocks,
    check: {
      title: `${t.label}｜${key}`,
      desc: `治療加值＝刮出點數 + 體魄/2 + 運氣/5${bonusFlat ? ` + 護理與設施 +${bonusFlat}` : ''}；達 ${t.difficulty} 即清除病變。${notes.join('；')}`,
      skillKey: null,
      skillValue: 0,
      attrKey: 'body',
      attrValue,
      luckValue,
      bonusFlat,
      difficulty: t.difficulty,
    },
  };
}

/** 病變擴散：從原灰格上下左右隨機新增 1 格。 */
function spreadLesion(run, bp, key) {
  const rows = Math.max(0, Math.trunc(numOr(bp.rows)));
  const cols = Math.max(0, Math.trunc(numOr(bp.cols)));
  const blocked = new Set([...bp.lesionCells, ...bp.lesionCoexistCells]);
  const [r, c] = key.split(',').map(Number);
  const candidates = [];
  for (const [nr, nc] of neighbourCoords(r, c)) {
    if (nr < 0 || nr >= rows || nc < 0 || nc >= cols) continue;
    const nk = cellKey(nr, nc);
    if (blocked.has(nk)) continue;
    candidates.push(nk);
  }
  if (candidates.length === 0) return null;
  const newKey = candidates[Math.floor(Math.random() * candidates.length)];
  bp.lesionCells.push(newKey);
  return newKey;
}

/**
 * 安全閥 2：活性病變達 6 格上限時強制住院，清除 2 格並穩住病情。
 * 扣款沿用 vitals 既有住院參數（6% 資金、下限 $3,000、上限 $50 萬）。
 */
export function checkLesionHospitalization(run, gameData = null) {
  const bp = ensureLesionState(run);
  if (!bp) return { triggered: false };
  if (bp.lesionCells.length < LESION_CONFIG.maxActiveCells) return { triggered: false };

  const cfg = getVitalsConfig(gameData);
  const hos = cfg.hospitalization || {};
  const money = Math.max(0, numOr(run.money));
  const rawFee = money * numOr(hos.moneyRatio, 0.06);
  const fee = Math.round(clampNum(rawFee, numOr(hos.minFee, 3000), numOr(hos.maxFee, 500000)));
  run.money = Math.max(0, money - fee);

  const cleared = [];
  const shuffled = shuffleInPlace([...bp.lesionCells]);
  for (const key of shuffled) {
    if (cleared.length >= LESION_CONFIG.hospitalization.clearCount) break;
    cleared.push(key);
  }
  bp.lesionCells = bp.lesionCells.filter((k) => !cleared.includes(k));
  bp.lesionStats.hospitalizations += 1;
  bp.lesionStats.cured += cleared.length;
  run.health = Math.max(numOr(run.health), LESION_CONFIG.hospitalization.stabilizeHealthTo);
  return { triggered: true, cleared, fee };
}

/**
 * 套用治療結果。
 * 成功：清除該格；若所屬病變群 ≥ 2 格，單次成功清除 1–2 格。
 * 失敗：從原灰格上下左右隨機擴散 1 格，並額外扣健康與心態。
 */
export function resolveLesionTreatment(run, cellKey, treatmentId, success, gameData = null) {
  const bp = ensureLesionState(run);
  if (!bp) return { ok: false, reason: '背包資料無效' };
  const key = normalizeLesionKeys([String(cellKey)])[0];
  if (!key || !bp.lesionCells.includes(key)) {
    return { ok: false, reason: '此格並非活性病變灰格。' };
  }
  const t = LESION_CONFIG.treatments[treatmentId];
  if (!t) return { ok: false, reason: '未知的治療方案。' };

  const money = Math.max(0, numOr(run.money));
  const cost = treatmentId === 'private' ? computePrivateLesionCost(run, gameData) : t.money;
  if (cost > 0) run.money = Math.max(0, money - cost);
  if (treatmentId === 'public' && t.restLocks > 0) {
    bp.pendingPenaltyLocks = Math.max(0, Math.trunc(numOr(bp.pendingPenaltyLocks))) + t.restLocks;
  }
  bp.lesionLastTreatTurn = Math.max(0, Math.trunc(numOr(run.turn)));

  if (success) {
    const cluster = getLesionCluster(bp, key);
    const clearCount = cluster.length >= 2 && Math.random() < 0.5 ? 2 : 1;
    const others = shuffleInPlace(cluster.filter((k) => k !== key));
    const cleared = [key, ...others].slice(0, clearCount);
    bp.lesionCells = bp.lesionCells.filter((k) => !cleared.includes(k));
    bp.lesionStats.cured += cleared.length;
    return {
      ok: true,
      success: true,
      cost,
      cleared,
      spreadTo: null,
      hospitalized: false,
      message: `治療成功，清除 ${cleared.length} 格病變灰格（${cleared.join('、')}）。`,
    };
  }

  shiftRunStat(run, 'health', -LESION_CONFIG.spread.healthPenalty);
  shiftRunStat(run, 'mood', -LESION_CONFIG.spread.moodPenalty);
  const spreadTo = spreadLesion(run, bp, key);
  if (spreadTo) bp.lesionStats.spread += 1;
  const hos = checkLesionHospitalization(run, gameData);

  return {
    ok: true,
    success: false,
    cost,
    cleared: [],
    spreadTo,
    hospitalized: hos.triggered,
    hospitalization: hos.triggered ? hos : null,
    message: spreadTo
      ? `治療失敗，病情惡化：病變擴散至 ${spreadTo}，健康 -${LESION_CONFIG.spread.healthPenalty}、心態 -${LESION_CONFIG.spread.moodPenalty}。`
      : `治療失敗，健康 -${LESION_CONFIG.spread.healthPenalty}、心態 -${LESION_CONFIG.spread.moodPenalty}（周邊已無空間可擴散）。`,
  };
}

/** 安全閥 1：帶病共存（該格永久變灰、不花錢、不再擴散）。 */
export function setLesionCoexist(run, cellKey, gameData = null) {
  const bp = ensureLesionState(run);
  if (!bp) return { ok: false, reason: '背包資料無效' };
  const key = normalizeLesionKeys([String(cellKey)])[0];
  if (!key || !bp.lesionCells.includes(key)) {
    return { ok: false, reason: '此格並非活性病變灰格。' };
  }
  bp.lesionCells = bp.lesionCells.filter((k) => k !== key);
  bp.lesionCoexistCells.push(key);
  bp.lesionStats.coexist += 1;
  bp.lesionLastTreatTurn = Math.max(0, Math.trunc(numOr(run.turn)));
  return { ok: true, cellKey: key };
}

/** UI / 測試用的病變摘要。 */
export function getLesionSummary(run, gameData = null) {
  const bp = ensureLesionState(run);
  if (!bp) {
    return { active: 0, coexist: 0, chance: 0, maxCells: LESION_CONFIG.maxActiveCells, cells: [], coexistCells: [] };
  }
  return {
    active: bp.lesionCells.length,
    coexist: bp.lesionCoexistCells.length,
    chance: getLesionSpawnChance(run, gameData),
    maxCells: LESION_CONFIG.maxActiveCells,
    cells: [...bp.lesionCells],
    coexistCells: [...bp.lesionCoexistCells],
    stats: { ...bp.lesionStats },
    treatedThisTurn: Math.trunc(numOr(bp.lesionLastTreatTurn)) === Math.trunc(numOr(run.turn)),
  };
}

export function isActivityAvailableForRun(act, run) {
  if (!act || !run) return false;
  const age = Number(run.age) || 0;
  if (act.minAge !== undefined && act.minAge !== null && age < Number(act.minAge)) return false;
  if (act.maxAge !== undefined && act.maxAge !== null && age > Number(act.maxAge)) return false;
  const stageMatched =
    !Array.isArray(act.stages) ||
    act.stages.length === 0 ||
    !run.stage ||
    act.stages.includes(run.stage) ||
    (run.stage === 'midlife' && act.stages.includes('late'));
  if (!stageMatched) {
    return false;
  }
  if (act.effects && Number(act.effects.parentsAccompany) > 0 && run.parents) {
    if (!run.parents.fatherAlive && !run.parents.motherAlive) return false;
  }
  if (act.requireLivingPet) {
    const living = run.pets && Array.isArray(run.pets.owned)
      ? run.pets.owned.filter((p) => p && p.alive)
      : [];
    if (living.length === 0) return false;
  }
  return true;
}

/**
 * Apply skill milestones & career selection to mandatory activity definitions.
 */
export function getEffectiveMandatoryDef(act, run, gameData = null) {
  const def = cloneDef(act);
  if (!def || !run) return def;
  const study = Number(run.skills && run.skills.study) || 0;
  const work = Number(run.skills && run.skills.work) || 0;

  if (def.id === 'mandatory_homework' && study >= 10) {
    def.shape = [[1, 1]];
  } else if (def.id === 'mandatory_school_class' && study >= 15) {
    def.shape = [[1, 1, 1]];
  } else if (def.id === 'mandatory_work_shift') {
    const careers = gameData && gameData.wealth && Array.isArray(gameData.wealth.careers)
      ? gameData.wealth.careers
      : [];
    const career = run.careerId ? careers.find((c) => c && c.id === run.careerId) : null;
    if (career) {
      def.shape = cloneShape(career.shape);
      def.cost = normaliseCost(career.cost);
      def.effects = career.effects ? JSON.parse(JSON.stringify(career.effects)) : {};
      def.name = `上班（${career.name}）`;
    } else {
      def.effects = def.effects ? JSON.parse(JSON.stringify(def.effects)) : {};
    }
    if (work >= 10 && Number(def.effects.money) > 0) {
      def.effects.money = Math.round(Number(def.effects.money) * 1.5);
    }
    if (work >= 18 && Array.isArray(def.shape) && def.shape[0] && def.shape[0].length > 2) {
      def.shape = def.shape.map((row) => row.slice(0, -1));
    }
  }
  return def;
}

/**
 * Find an initial placement + rotation for a mandatory block so its ports face
 * usable interior cells (not pressed against the outer wall of the backpack).
 */
function findMandatoryPlacement(bp, effDef, gameData = null) {
  const basePorts = getBasePorts(effDef, gameData, false);
  const portDirs = Object.keys(basePorts);
  const rows = Number(bp && bp.rows) || 5;
  const cols = Number(bp && bp.cols) || 5;
  const rotOrder = portDirs.length > 0 ? [2, 1, 3, 0] : [0];
  let best = null;

  for (const rot of rotOrder) {
    const shape = rotateShape(effDef.shape, rot);
    const placement = findPlacement(bp, shape);
    if (!placement) continue;

    let openPortCount = 0;
    const rotPorts = getRotatedPorts(basePorts, rot);
    const h = shape.length;
    const w = (shape[0] && shape[0].length) || 0;
    for (const dir of Object.keys(rotPorts)) {
      let hasOpenEdge = false;
      for (let rr = 0; rr < h; rr += 1) {
        for (let cc = 0; cc < w; cc += 1) {
          if (!shape[rr] || !shape[rr][cc]) continue;
          const gr = placement.r + rr;
          const gc = placement.c + cc;
          if (dir === 'N' && gr > 0 && !(rr > 0 && shape[rr - 1][cc])) hasOpenEdge = true;
          if (dir === 'S' && gr < rows - 1 && !(rr < h - 1 && shape[rr + 1][cc])) hasOpenEdge = true;
          if (dir === 'W' && gc > 0 && !(cc > 0 && shape[rr][cc - 1])) hasOpenEdge = true;
          if (dir === 'E' && gc < cols - 1 && !(cc < w - 1 && shape[rr][cc + 1])) hasOpenEdge = true;
        }
      }
      if (hasOpenEdge) openPortCount += 1;
    }

    const cand = { r: placement.r, c: placement.c, rotation: rot, shape, score: openPortCount };
    if (!best || cand.score > best.score) best = cand;
    if (portDirs.length === 0 || openPortCount >= portDirs.length) return cand;
  }
  return best;
}

/**
 * Place every mandatory activity for the current age/stage that was not outsourced.
 * Returns the mandatory blocks currently in the backpack.
 */
export function populateMandatoryBlocks(run, activities, gameData = null) {
  if (!run || !run.backpack) return [];
  const bp = run.backpack;
  const list = Array.isArray(activities) ? activities : [];
  const outsourced = toSet(bp.outsourcedMandatoryIds);
  if (!Array.isArray(bp.placedBlocks)) bp.placedBlocks = [];

  const required = list.filter(
    (act) =>
      act &&
      act.isMandatory === true &&
      isActivityAvailableForRun(act, run) &&
      !outsourced.has(act.id)
  );
  const requiredIds = new Set(required.map((act) => act.id));

  // Drop mandatory blocks that no longer belong to this stage or were outsourced.
  bp.placedBlocks = bp.placedBlocks.filter(
    (block) => !block || !block.isMandatory || requiredIds.has(block.activityId)
  );

  for (const act of required) {
    const effDef = getEffectiveMandatoryDef(act, run, gameData);
    const existing = bp.placedBlocks.find(
      (block) => block && block.isMandatory && block.activityId === act.id && blockCellKeys(block).length > 0
    );
    if (existing) {
      const keepRot = Number.isFinite(Number(existing.rotation)) ? ((Math.trunc(Number(existing.rotation)) % 4) + 4) % 4 : 0;
      const targetShape = rotateShape(effDef.shape, keepRot);
      if (JSON.stringify(existing.shape) !== JSON.stringify(targetShape)) {
        if (canPlaceBlock(bp, targetShape, existing.r, existing.c, existing.instanceId).valid) {
          existing.shape = targetShape;
          existing.rotation = keepRot;
        } else {
          bp.placedBlocks = bp.placedBlocks.filter((b) => b !== existing);
          const repl = findMandatoryPlacement(bp, effDef, gameData);
          if (repl) {
            bp.placedBlocks.push({
              instanceId: `mand_${act.id}_${run.turn}`,
              activityId: act.id,
              r: repl.r,
              c: repl.c,
              rotation: repl.rotation,
              shape: repl.shape,
              isMandatory: true,
              isNpcBlock: false,
              placedOrder: 0,
            });
          }
        }
      }
      continue;
    }

    const placement = findMandatoryPlacement(bp, effDef, gameData);
    if (!placement) continue;

    bp.placedBlocks.push({
      instanceId: `mand_${act.id}_${run.turn}`,
      activityId: act.id,
      r: placement.r,
      c: placement.c,
      rotation: placement.rotation,
      shape: placement.shape,
      isMandatory: true,
      isNpcBlock: false,
      placedOrder: 0,
    });
  }

  return bp.placedBlocks.filter((block) => block && block.isMandatory);
}

/**
 * Pay to outsource a mandatory activity. Removes matching mandatory blocks.
 * @returns {{ ok: boolean, reason?: string, cost?: number, freeByWorkPerk?: boolean }}
 */
export function outsourceMandatoryBlock(run, activity) {
  if (!activity || !activity.isMandatory) return { ok: false, reason: '非強制方塊' };
  if (activity.canOutsource === false) return { ok: false, reason: '此必做事項無法花錢外判' };
  if (!run || !run.backpack) return { ok: false, reason: '背包資料無效' };
  const bp = run.backpack;

  const workLv = Number(run.skills?.work) || 0;
  const freeByWorkPerk = workLv >= 60;
  const cost = freeByWorkPerk ? 0 : (activity.outsourceCost || 0);
  const money = Number(run.money) || 0;
  if (money < cost) return { ok: false, reason: `金錢不足（需要 $${cost}）` };

  run.money = money - cost;
  if (!Array.isArray(bp.outsourcedMandatoryIds)) bp.outsourcedMandatoryIds = [];
  if (!bp.outsourcedMandatoryIds.includes(activity.id)) bp.outsourcedMandatoryIds.push(activity.id);
  if (Array.isArray(bp.placedBlocks)) {
    const removedIds = new Set(
      bp.placedBlocks
        .filter((block) => block && block.isMandatory && block.activityId === activity.id)
        .map((block) => block.instanceId)
    );
    bp.placedBlocks = bp.placedBlocks.filter(
      (block) => !(block && block.isMandatory && block.activityId === activity.id)
    );
    if (removedIds.size > 0) {
      for (const b of bp.placedBlocks) {
        if (b && b.pairedActivityInstanceId && removedIds.has(b.pairedActivityInstanceId)) {
          b.pairedActivityInstanceId = null;
        }
      }
    }
  }
  return { ok: true, cost, freeByWorkPerk };
}

const isLeisure = (def) =>
  !!def && (def.isRestOrLeisure === true || def.category === 'leisure');

const COST_KEYS = ['energy', 'health', 'money', 'mood'];

/** Normalise `def.cost` into { energy, health, money, mood } numbers. */
function normaliseCost(cost) {
  const total = { energy: 0, health: 0, money: 0, mood: 0 };
  if (!cost || typeof cost !== 'object') return total;
  for (let i = 0; i < COST_KEYS.length; i++) {
    const value = Number(cost[COST_KEYS[i]]);
    total[COST_KEYS[i]] = Number.isFinite(value) ? value : 0;
  }
  return total;
}

/** Copy a raw JSON definition so evaluation never mutates game data. */
function cloneDef(def) {
  const copy = Object.assign({}, def);
  copy.cost = normaliseCost(def.cost);
  copy.effects = def.effects && typeof def.effects === 'object' ? Object.assign({}, def.effects) : {};
  return copy;
}

/** Wrap an NPC record as a block definition using its quest_block object or quest_block_shape. */
function npcToDef(npc) {
  if (!npc) return null;
  const qb = npc.quest_block && !Array.isArray(npc.quest_block) && typeof npc.quest_block === 'object'
    ? npc.quest_block
    : null;
  const def = cloneDef(qb || npc);
  def.id = npc.id;
  def.name = qb && qb.name ? qb.name : `陪伴 ${npc.name || npc.id}`;
  def.shape = qb && Array.isArray(qb.shape)
    ? qb.shape
    : Array.isArray(npc.quest_block)
      ? npc.quest_block
      : Array.isArray(npc.quest_block_shape)
        ? npc.quest_block_shape
        : npc.shape;
  def.rotatable = qb && qb.rotatable !== undefined ? qb.rotatable : npc.rotatable !== false;
  def.color = (qb && qb.color) || npc.color || '#F5A623';
  def.ports = (qb && qb.ports) || npc.ports || null;
  def.isNpcBlock = true;
  def.is_romanceable = npc.is_romanceable === true || (qb && qb.is_romanceable === true);
  return def;
}

/* ------------------------------------------------------------------ */
/* Batch C：依戀佔有慾膨脹（U/H 型）、首富紅顏私邸減格與親子陪伴方塊      */
/* ------------------------------------------------------------------ */

/**
 * 查詢指定 NPC 的依戀類型設定（independent / affectionate / possessive）。
 */
export function getNpcAttachmentInfo(npcId, gameData = null) {
  const fm = gameData && gameData.familyAndMarriage;
  const styles = fm && fm.attachmentStyles && typeof fm.attachmentStyles === 'object' ? fm.attachmentStyles : null;
  const map = fm && fm.npcAttachmentMap && typeof fm.npcAttachmentMap === 'object' ? fm.npcAttachmentMap : null;
  const styleId = (map && npcId && map[npcId]) || 'independent';
  const style = (styles && (styles[styleId] || styles.independent)) || {
    id: styleId,
    label: '獨立通達型',
    shortLabel: '獨立',
    badgeColor: '#38bdf8',
    datingShape: [[1, 1], [1, 1]],
    marriedShape: [[1, 1], [1, 1], [1, 0]],
    extraOmniSides: ['S'],
    synergyBonusMult: 1.0,
    spouseBuffMult: 1.0,
    exposureSensitivity: 0.7,
    divorceAlimonyRate: 0.15,
    embraceEdgeBonuses: {},
    desc: '',
  };
  return {
    styleId: style.id || styleId,
    style,
    label: style.label || '獨立通達型',
    shortLabel: style.shortLabel || style.label || '獨立',
    badgeColor: style.badgeColor || '#38bdf8',
    desc: style.desc || '',
  };
}

/**
 * 取得 NPC 當下有效的時間背包方塊定義（依戀愛／結婚／紅顏私邸狀態動態膨脹或縮格）。
 */
export function getDynamicNpcBlockDef(npc, run = null, gameData = null) {
  const def = npcToDef(npc);
  if (!def) return null;
  const fm = gameData && gameData.familyAndMarriage;
  const { styleId, style } = getNpcAttachmentInfo(npc.id, gameData);
  def.attachmentStyle = styleId;
  def.attachmentMeta = style;
  def.relationTag = 'friend';
  def.embraceEdgeBonuses = {};
  def.synergyBonusMult = 1;
  def.assignedEstateId = null;
  if (!run || !fm) return def;

  const marriage = run.marriage && typeof run.marriage === 'object' ? run.marriage : {};
  const npcSt = run.npcState && run.npcState[npc.id] ? run.npcState[npc.id] : null;
  const isSpouse = marriage.stage === 'married' && marriage.spouseId === npc.id;
  const isEngaged = marriage.stage === 'engaged' && marriage.spouseId === npc.id;
  const secretEntry = Array.isArray(marriage.secretPartners)
    ? marriage.secretPartners.find((p) => p && p.npcId === npc.id) || null
    : null;
  const isLover = !isSpouse && !secretEntry && (isEngaged || (npcSt && npcSt.relationship === 'lover'));

  const basePorts = getBasePorts(def, gameData, true);

  if (isSpouse) {
    def.relationTag = 'spouse';
    def.name = `枕邊人 · ${npc.name || npc.id}`;
    if (Array.isArray(style.marriedShape) && style.marriedShape.length > 0) {
      def.shape = cloneShape(style.marriedShape);
    }
    const mergedPorts = { ...basePorts };
    for (const side of Array.isArray(style.extraOmniSides) ? style.extraOmniSides : []) {
      if (DIRS.includes(side)) mergedPorts[side] = 'omni';
    }
    def._dynamicPorts = mergedPorts;
    def.ports = mergedPorts;
    def.embraceEdgeBonuses = style.embraceEdgeBonuses || {};
    def.synergyBonusMult = Number(style.synergyBonusMult) || 1;
    def.color = style.badgeColor || '#ec4899';
  } else if (isLover) {
    def.relationTag = isEngaged ? 'engaged' : 'lover';
    if (Array.isArray(style.datingShape) && style.datingShape.length > 0) {
      def.shape = cloneShape(style.datingShape);
    }
    const mergedPorts = { ...basePorts };
    if (styleId === 'possessive') {
      for (const side of DIRS) mergedPorts[side] = 'omni';
    } else if (styleId === 'affectionate') {
      const firstSide = Array.isArray(style.extraOmniSides) && style.extraOmniSides[0];
      if (firstSide && DIRS.includes(firstSide)) mergedPorts[firstSide] = 'omni';
    }
    def._dynamicPorts = mergedPorts;
    def.ports = mergedPorts;
    def.embraceEdgeBonuses = style.embraceEdgeBonuses || {};
    def.synergyBonusMult = Number(style.synergyBonusMult) || 1;
  } else if (secretEntry) {
    def.relationTag = 'secret_partner';
    def.assignedEstateId = secretEntry.assignedEstateId || null;
    if (!secretEntry.assignedEstateId) {
      const unShape = fm.secretPartnerConfig && Array.isArray(fm.secretPartnerConfig.unassignedShape)
        ? fm.secretPartnerConfig.unassignedShape
        : [[1, 1, 1], [1, 1, 1]];
      def.shape = cloneShape(unShape);
      def.name = `紅顏 · ${npc.name || npc.id}（待分私邸）`;
    } else {
      def.name = `紅顏 · ${npc.name || npc.id}（私邸）`;
    }
  }
  return def;
}

/**
 * 取得本回合所有 0–12 歲子女的「親子陪伴」時間背包方塊定義（保姆外判縮為 2 格）。
 */
export function getChildCompanionBlockDefs(run = null, gameData = null) {
  if (!run || !Array.isArray(run.children) || run.children.length === 0) return [];
  const cfg = (gameData && gameData.familyAndMarriage && gameData.familyAndMarriage.childConfig) || {};
  const range = Array.isArray(cfg.companionAgeRange) && cfg.companionAgeRange.length === 2
    ? cfg.companionAgeRange
    : [0, 12];
  const bpCfg = cfg.backpackBlock || {};
  const normalShape = Array.isArray(bpCfg.normalShape) ? bpCfg.normalShape : [[1, 1], [1, 1]];
  const withNannyShape = Array.isArray(bpCfg.withNannyShape) ? bpCfg.withNannyShape : [[1, 1]];

  const out = [];
  for (const child of run.children) {
    if (!child || !child.id) continue;
    const age = Number(child.age) || 0;
    if (age < Number(range[0]) || age > Number(range[1])) continue;
    const nanny = Boolean(child.nannyOutsourced);
    out.push({
      id: `child_block_${child.id}`,
      childId: child.id,
      name: nanny ? `親子 · ${child.name}（保姆）` : `陪伴 ${child.name}`,
      childName: child.name,
      childAge: age,
      shape: cloneShape(nanny ? withNannyShape : normalShape),
      rotatable: true,
      color: '#34d399',
      ports: { ...OMNI_PORTS },
      _dynamicPorts: { ...OMNI_PORTS },
      isNpcBlock: true,
      isChildBlock: true,
      is_romanceable: false,
      nannyOutsourced: nanny,
      relationTag: 'child',
      cost: { energy: nanny ? 4 : 10, health: 0, money: 0, mood: 0 },
      effects: { mood: 6, childCompanionId: child.id },
      desc: nanny
        ? `頂級保姆已分擔日常接送（縮至 2 格），四邊萬用接口可與你的活動一同共鳴。`
        : `親自陪伴 ${child.name}（${age} 歲）共度童年（4 格全額天賦與親密度成長），四邊萬用接口百搭活動。`,
    });
  }
  return out;
}

function findById(list, id) {
  if (!Array.isArray(list)) return null;
  for (let i = 0; i < list.length; i++) {
    if (list[i] && list[i].id === id) return list[i];
  }
  return null;
}

/** Resolve a placed block to { def, kind } where kind is 'activity' | 'npc' | null. */
function resolveBlockDef(block, gameData, run = null) {
  const data = gameData && typeof gameData === 'object' ? gameData : {};
  if (block && block.isChildBlock) {
    const cDefs = getChildCompanionBlockDefs(run, data);
    const hit = cDefs.find((d) => d.childId === block.childId || d.id === block.activityId || d.id === block.npcId) || null;
    return { def: hit, kind: hit ? 'child' : null };
  }
  if (block && (block.isCompanyBlock || block.activityId === 'company_block_hq')) {
    const compDef = getCompanyBackpackBlockDef(run, data);
    return { def: compDef, kind: compDef ? 'company' : null };
  }
  if (block && (block.isWealthGovBlock || block.activityId === 'wealth_gov_block')) {
    const govDef = getWealthGovernanceBlockDef(run, data);
    return { def: govDef, kind: govDef ? 'activity' : null };
  }
  if (block && (block.isNpcInviteBlock || String(block.activityId || '').startsWith('npc_inv_'))) {
    const invId = block.inviteId || String(block.activityId || '').replace(/^npc_inv_/, '');
    const inv = Array.isArray(gameData?.npcInvites) ? gameData.npcInvites.find((x) => x && x.id === invId) : null;
    if (inv) {
      return {
        def: {
          id: `npc_inv_${inv.id}`,
          name: inv.blockName || inv.title || '限時邀約',
          shape: Array.isArray(inv.shape) ? inv.shape : [[1, 1]],
          rotatable: true,
          color: '#b87e28',
          cost: inv.cost || { energy: 6 },
          effects: {},
          ports: {},
        },
        kind: 'activity',
      };
    }
    return { def: null, kind: null };
  }
  if (block && (block.isLegacyBlueprintBlock || String(block.activityId || '').startsWith('legacy_bp_'))) {
    const bpDefs = getLegacyBlueprintBlockDefs(run);
    const hit = bpDefs.find((d) => d.id === block.activityId) || null;
    return { def: hit, kind: hit ? 'activity' : null };
  }
  if (block.isNpcBlock) {
    const npc = findById(data.npcs, block.npcId);
    return { def: getDynamicNpcBlockDef(npc, run, data), kind: npc ? 'npc' : null };
  }
  const activity = findById(data.activities, block.activityId);
  if (!activity) return { def: null, kind: null };
  const def = activity.isMandatory && run ? getEffectiveMandatoryDef(activity, run, gameData) : cloneDef(activity);
  return { def, kind: 'activity' };
}

/** True when any cell of two blocks is 4-directionally adjacent. */
function areAdjacent(keysA, keysB) {
  const setB = new Set(keysB);
  for (const key of keysA) {
    const [r, c] = key.split(',').map(Number);
    for (const [nr, nc] of neighbourCoords(r, c)) {
      if (setB.has(cellKey(nr, nc))) return true;
    }
  }
  return false;
}

/**
 * Evaluate the current backpack layout: costs, overdraft, rest/debuff,
 * Batch B four-color rotatable port links, first-placed-first-served companion caps,
 * and adjacency bonuses.
 */
export function evaluateBackpack(run, gameData) {
  const bp = run && typeof run.backpack === 'object' && run.backpack ? run.backpack : {};
  const placed = Array.isArray(bp.placedBlocks) ? bp.placedBlocks.filter(Boolean) : [];
  const locked = toSet(bp.lockedCells);
  const totalCosts = { energy: 0, health: 0, money: 0, mood: 0 };

  const borrowedFx = getActiveBorrowedTraitEffects(run, gameData);
  const energyCostMult = Number.isFinite(borrowedFx.energyCostMult) && borrowedFx.energyCostMult > 0
    ? borrowedFx.energyCostMult
    : (Array.isArray(run && run.borrowedNpcIds) && run.borrowedNpcIds.includes('npc_suqing') ? 0.85 : 1);

  const entries = placed.map((block) => {
    const { def, kind } = resolveBlockDef(block, gameData, run);
    const cells = blockCellKeys(block);
    const cost = normaliseCost(def && def.cost);
    if (cost.energy > 0 && energyCostMult !== 1) {
      cost.energy = Math.max(1, Math.round(cost.energy * energyCostMult));
    }
    totalCosts.energy += cost.energy;
    totalCosts.health += cost.health;
    totalCosts.money += cost.money;
    totalCosts.mood += cost.mood;
    const lockedCount = block.isListModeBlock
      ? 0
      : cells.reduce((sum, key) => sum + (locked.has(key) ? 1 : 0), 0);
    return {
      block,
      def,
      kind,
      cells,
      lockedCount,
      cost,
      expMult: 1,
      affectionMult: 1,
    };
  });

  const entryByInstanceId = new Map(entries.map((e) => [e.block.instanceId, e]));

  const overdraftCount = entries.reduce((sum, entry) => sum + entry.lockedCount, 0);
  const hasRestOrEntertainment = entries.some((entry) => isLeisure(entry.def));
  const overworkDebuff = !hasRestOrEntertainment;
  const adjacencyBonuses = [];

  const classTargets = entries.filter(
    (e) =>
      e.kind === 'activity' &&
      (e.def.id === 'mandatory_school_class' || e.def.id === 'mandatory_homework' || e.def.id === 'vanilla_act_study_class')
  );
  const academicExtras = entries.filter(
    (e) =>
      e.kind === 'activity' &&
      e.def.category === 'academic' &&
      !e.block.isMandatory
  );

  // 1. Academic study/tutoring adjacent to 上課 / 寫功課 → 1.2x exp.
  for (const extra of academicExtras) {
    const target = classTargets.find(
      (e) => e !== extra && !extra.block.isListModeBlock && !e.block.isListModeBlock && areAdjacent(extra.cells, e.cells)
    );
    if (!target) continue;
    extra.expMult = Math.max(extra.expMult, 1.2);
    target.expMult = Math.max(target.expMult, 1.2);
    adjacencyBonuses.push({
      type: 'study_pair',
      blockIds: [extra.block.instanceId, target.block.instanceId],
      desc: `${extra.def.name}鄰近「${target.def.name}」：學習經驗 +20%`,
      multiplier: 1.2,
    });
  }

  // 2. Batch B：解法 A 四色可旋轉插頭 ＋ 休閒四邊萬用接口 ＋ 先放先得人數上限
  const bonusCfg = (gameData && gameData.backpackPorts && gameData.backpackPorts.bonuses) || {};
  const actExpMult = Number(bonusCfg.activityExpMult) || 1.2;
  const npcSingleMult = Number(bonusCfg.npcAffectionMultSingle) || 1.3;
  const npcMultiMult = Number(bonusCfg.npcAffectionMultMulti) || 1.45;

  const { activeLinks, overflowLinks, blockPorts } = resolveCompanionLinks(placed, gameData, run);
  const npcActiveCounts = new Map();

  for (const link of activeLinks) {
    const actEntry = entryByInstanceId.get(link.actInstanceId);
    const npcEntry = entryByInstanceId.get(link.npcInstanceId);
    const embraceBonus = Number(link.embraceBonusPct) || 0;
    const synMult = Number(link.synergyBonusMult) || 1;
    const effActMult = Number((actExpMult * (1 + embraceBonus)).toFixed(4));
    if (actEntry) {
      actEntry.expMult = Math.max(actEntry.expMult, effActMult);
    }
    if (npcEntry) {
      const nextCount = (npcActiveCounts.get(link.npcInstanceId) || 0) + 1;
      npcActiveCounts.set(link.npcInstanceId, nextCount);
      const baseAff = nextCount >= 2 ? npcMultiMult : npcSingleMult;
      const effAffMult = Number((baseAff * Math.max(1, synMult) * (1 + embraceBonus * 0.5)).toFixed(4));
      npcEntry.affectionMult = Math.max(
        npcEntry.affectionMult,
        effAffMult
      );
    }
    const portIcon = link.portMeta ? link.portMeta.icon : '🔌';
    const portLbl = link.portMeta ? link.portMeta.label : link.matchedPort;
    adjacencyBonuses.push({
      type: 'npc_coop',
      matchedPort: link.matchedPort,
      slotIndex: link.slotIndex,
      maxSlots: link.maxSlots,
      blockIds: [link.npcInstanceId, link.actInstanceId],
      desc: `${portIcon} ${portLbl}接通：「${link.actName}」× ${link.npcName}（席位 ${link.slotIndex}/${link.maxSlots}）→ 好感 +30%、成效 +20%`,
      multiplier: npcSingleMult,
    });
    if (embraceBonus > 0) {
      const pct = Math.round(embraceBonus * 100);
      adjacencyBonuses.push({
        type: 'embrace_synergy',
        matchedPort: link.matchedPort,
        distinctSidesCount: link.distinctSidesCount,
        embraceBonusPct: embraceBonus,
        blockIds: [link.npcInstanceId, link.actInstanceId],
        desc: `💖 凹槽環抱連攜（貼合 ${link.distinctSidesCount} 邊）：${link.npcName} 緊抱「${link.actName}」→ 活動成效額外 +${pct}%！`,
        multiplier: effActMult,
      });
    }
  }

  // 單一 NPC 同回合雙重以上接通（神級多邊共鳴）
  for (const [npcInstId, count] of npcActiveCounts.entries()) {
    if (count < 2) continue;
    const npcEntry = entryByInstanceId.get(npcInstId);
    const npcName = (npcEntry && npcEntry.def && npcEntry.def.name) || npcInstId;
    adjacencyBonuses.push({
      type: 'multi_port_synergy',
      blockIds: [npcInstId],
      desc: `✨ 多邊神級共鳴：${npcName} 同時接通 ${count} 項活動，好感加成躍升至 +${Math.round((npcMultiMult - 1) * 100)}%！`,
      multiplier: npcMultiMult,
    });
  }

  // 滿員未生效提示（先放先得被擠掉）
  for (const ov of overflowLinks) {
    const portIcon = ov.portMeta ? ov.portMeta.icon : '🔒';
    adjacencyBonuses.push({
      type: 'npc_overflow',
      matchedPort: ov.matchedPort,
      slotIndex: ov.slotIndex,
      maxSlots: ov.maxSlots,
      blockIds: [ov.npcInstanceId, ov.actInstanceId],
      desc: `🔒 滿員未生效：「${ov.actName}」上限 ${ov.maxSlots} 人已由先放角色佔滿，${ov.npcName}（${portIcon}）未觸發加成`,
      multiplier: 1,
    });
  }

  // 3. Shuraba: 必須兩位皆為戀人／配偶／紅顏關係，且至少其中一方為「高佔有慾」性格，相鄰才會觸發修羅場。
  const isActivePartnerNpc = (npcId) => {
    if (!npcId) return false;
    const st = run && run.npcState && run.npcState[npcId];
    const isLover = Boolean(st && st.relationship === 'lover');
    const isSpouse = Boolean(run && run.marriage && run.marriage.stage === 'married' && run.marriage.spouseId === npcId);
    const isSecret = Boolean(run && run.marriage && Array.isArray(run.marriage.secretPartners) && run.marriage.secretPartners.some((p) => p && p.npcId === npcId));
    return isLover || isSpouse || isSecret;
  };
  const romanceEntries = entries.filter(function (e) {
    return (
      e.block.isNpcBlock &&
      !e.block.isChildBlock &&
      e.def &&
      e.def.is_romanceable === true &&
      isActivePartnerNpc(e.def.id)
    );
  });
  for (let i = 0; i < romanceEntries.length; i++) {
    for (let j = i + 1; j < romanceEntries.length; j++) {
      const a = romanceEntries[i];
      const b = romanceEntries[j];
      if (a.def.id === b.def.id) continue;
      const isSpatialAdj = !a.block.isListModeBlock && !b.block.isListModeBlock && areAdjacent(a.cells, b.cells);
      const isListSameAct =
        (a.block.isListModeBlock || b.block.isListModeBlock) &&
        Boolean(a.block.pairedActivityInstanceId) &&
        a.block.pairedActivityInstanceId === b.block.pairedActivityInstanceId;
      if (!isSpatialAdj && !isListSameAct) continue;
      const attA = getNpcAttachmentInfo(a.def.id, gameData)?.styleId;
      const attB = getNpcAttachmentInfo(b.def.id, gameData)?.styleId;
      if (attA !== 'possessive' && attB !== 'possessive') continue;
      adjacencyBonuses.push({
        type: 'shuraba',
        blockIds: [a.block.instanceId, b.block.instanceId],
        npcIds: [a.def.id, b.def.id],
        penaltyAffection: -25,
        desc: '修羅場衝突！高佔有慾戀人與另一位戀愛對象相鄰，醋意爆發好感度暴跌！',
      });
    }
  }

  const perBlockSummary = entries.map((entry) => {
    const isNpcBlock = !!entry.block.isNpcBlock;
    const isChildBlock = !!entry.block.isChildBlock;
    const portInfo = blockPorts[entry.block.instanceId] || null;
    return {
      instanceId: entry.block.instanceId,
      activityId: isNpcBlock ? null : (entry.block.activityId || null),
      npcId: isNpcBlock && !isChildBlock ? (entry.block.npcId || null) : null,
      childId: isChildBlock ? (entry.block.childId || (entry.def && entry.def.childId) || null) : null,
      nannyOutsourced: isChildBlock ? Boolean(entry.def && entry.def.nannyOutsourced) : false,
      name: entry.def && entry.def.name ? entry.def.name : isNpcBlock ? entry.block.npcId : entry.block.activityId,
      isMandatory: !!entry.block.isMandatory,
      isNpcBlock,
      isChildBlock,
      expMult: entry.expMult,
      affectionMult: entry.affectionMult,
      placedOrder: portInfo ? portInfo.placedOrder : 0,
      rotatedPorts: portInfo ? portInfo.rotatedPorts : { N: null, E: null, S: null, W: null },
      maxCompanions: portInfo ? portInfo.maxCompanions : 0,
      cost: { ...entry.cost },
      effects: entry.def && entry.def.effects ? { ...entry.def.effects } : {},
    };
  });

  const accompaniedChildren = entries
    .filter((e) => e.block.isChildBlock && (e.block.childId || (e.def && e.def.childId)))
    .map((e) => ({
      childId: e.block.childId || e.def.childId,
      nannyOutsourced: Boolean(e.def && e.def.nannyOutsourced),
      instanceId: e.block.instanceId,
    }));
  const accompaniedChildIds = accompaniedChildren.map((c) => c.childId);

  return {
    totalCosts,
    overdraftCount,
    nextTurnOverdraftPenalty: overdraftCount * 3,
    hasRestOrEntertainment,
    overworkDebuff,
    overworkPenaltyLocks: overworkDebuff ? 4 : 0,
    adjacencyBonuses,
    activeLinks,
    overflowLinks,
    blockPorts,
    perBlockSummary,
    accompaniedChildren,
    accompaniedChildIds,
  };
}

/**
 * Re-apply last turn's non-mandatory layout. Mandatory blocks are kept untouched.
 * Preserves `placedOrder` so first-placed-first-served companion priorities remain identical.
 * @returns {{ appliedCount: number, skippedCount: number }}
 */
export function applyLastTurnLayout(run, gameData) {
  if (!run || typeof run !== 'object' || !run.backpack || typeof run.backpack !== 'object') {
    return { appliedCount: 0, skippedCount: 0 };
  }
  const bp = run.backpack;
  const data = gameData && typeof gameData === 'object' ? gameData : {};
  const layout = Array.isArray(bp.lastTurnLayout)
    ? bp.lastTurnLayout.slice().sort((a, b) => (Number(a?.placedOrder) || 0) - (Number(b?.placedOrder) || 0))
    : [];
  if (!Array.isArray(bp.placedBlocks)) bp.placedBlocks = [];
  bp.placedBlocks = bp.placedBlocks.filter((block) => block && block.isMandatory);

  const outsourced = toSet(bp.outsourcedMandatoryIds);
  let appliedCount = 0;
  let skippedCount = 0;
  let nextOrder = Math.max(1, Number(bp.nextPlacedOrder) || 1);
  const restoredByOldId = new Map();
  const restoredByActId = new Map();

  for (let i = 0; i < layout.length; i++) {
    const item = layout[i];
    let def = null;
    if (item && typeof item === 'object' && item.isChildBlock) {
      const cDefs = getChildCompanionBlockDefs(run, data);
      def = cDefs.find((d) => d.childId === item.childId) || null;
    } else if (item && typeof item === 'object' && (item.isCompanyBlock || item.activityId === 'company_block_hq')) {
      def = getCompanyBackpackBlockDef(run, data);
    } else if (item && typeof item === 'object' && (item.isWealthGovBlock || item.activityId === 'wealth_gov_block')) {
      def = getWealthGovernanceBlockDef(run, data);
    } else if (item && typeof item === 'object' && (item.isLegacyBlueprintBlock || String(item.activityId || '').startsWith('legacy_bp_'))) {
      def = getLegacyBlueprintBlockDefs(run).find((d) => d.id === item.activityId) || null;
    } else if (item && typeof item === 'object' && item.isNpcBlock) {
      const npc = findById(data.npcs, item.npcId);
      const npcSt = run.npcState && run.npcState[item.npcId];
      const isMet = npcSt ? npcSt.met === true : (npc && npc.met !== false);
      if (npc && isMet && !isNpcDeceased(run, npc.id)) {
        const deadlineAge = Number(npc.deadlineAge);
        const isSpouse = run.marriage && run.marriage.stage === 'married' && run.marriage.spouseId === npc.id;
        if (isSpouse || !Number.isFinite(deadlineAge) || !(Number(run.age) > deadlineAge)) {
          def = getDynamicNpcBlockDef(npc, run, data);
        }
      }
    } else if (item && typeof item === 'object') {
      const activity = findById(data.activities, item.activityId);
      if (activity && !outsourced.has(activity.id) && isActivityAvailableForRun(activity, run)) {
        def = cloneDef(activity);
      }
    }
    if (!def) {
      skippedCount++;
      continue;
    }

    const isListItem = item.isListModeBlock === true;
    const rotation = isListItem || def.rotatable === false ? 0 : ((Math.trunc(Number(item.rotation)) || 0) % 4 + 4) % 4;
    const shape = rotateShape(def.shape, rotation);
    if (isListItem) {
      const cap = getListModeCapacity(run, data);
      if (getBlockCellCount({ shape }) > cap.remainingCells) {
        skippedCount++;
        continue;
      }
    } else if (!canPlaceBlock(bp, shape, item.r, item.c).valid) {
      skippedCount++;
      continue;
    }

    const isNpcBlock = !!item.isNpcBlock;
    const isChildBlock = !!item.isChildBlock;
    const isCompanyBlock = !!(item.isCompanyBlock || item.activityId === 'company_block_hq');
    const isWealthGovBlock = !!(item.isWealthGovBlock || item.activityId === 'wealth_gov_block');
    const isLegacyBlueprintBlock = !!(item.isLegacyBlueprintBlock || String(item.activityId || '').startsWith('legacy_bp_'));
    const assignedOrder = Number.isFinite(Number(item.placedOrder)) && Number(item.placedOrder) > 0
      ? Number(item.placedOrder)
      : nextOrder;
    nextOrder = Math.max(nextOrder, assignedOrder) + 1;
    const newInstId = `restore_${def.id}_${run.turn}_${i}`;

    let resolvedPairId = null;
    if (isListItem && isNpcBlock) {
      if (item.pairedOldInstanceId && restoredByOldId.has(item.pairedOldInstanceId)) {
        resolvedPairId = restoredByOldId.get(item.pairedOldInstanceId);
      } else if (item.pairedActivityId) {
        if (item.pairedIsMandatory) {
          const mandMatch = bp.placedBlocks.find((b) => b && b.isMandatory && b.activityId === item.pairedActivityId);
          if (mandMatch) resolvedPairId = mandMatch.instanceId;
        } else if (restoredByActId.has(item.pairedActivityId)) {
          resolvedPairId = restoredByActId.get(item.pairedActivityId);
        }
      }
    }

    bp.placedBlocks.push({
      instanceId: newInstId,
      activityId: isNpcBlock ? null : def.id,
      npcId: isNpcBlock && !isChildBlock ? def.id : undefined,
      childId: isChildBlock ? def.childId : undefined,
      r: isListItem ? 0 : item.r,
      c: isListItem ? 0 : item.c,
      rotation,
      shape,
      isMandatory: false,
      isListModeBlock: isListItem || undefined,
      pairedActivityInstanceId: isListItem && isNpcBlock ? resolvedPairId : undefined,
      isNpcBlock,
      isChildBlock,
      isCompanyBlock,
      isWealthGovBlock,
      isLegacyBlueprintBlock,
      placedOrder: assignedOrder,
    });
    if (item.instanceId) restoredByOldId.set(item.instanceId, newInstId);
    if (!isNpcBlock && def.id && !restoredByActId.has(def.id)) restoredByActId.set(def.id, newInstId);
    appliedCount++;
  }

  bp.nextPlacedOrder = nextOrder;
  return { appliedCount, skippedCount };
}

/* ------------------------------------------------------------------ */
/* Batch E：時間背包 3 組自訂陣型記憶槽（安全跳過衝突／鎖格／無效塊）       */
/* ------------------------------------------------------------------ */

export function saveBackpackPreset(run, slotIndex, presetName = null, meta = null) {
  const idx = Math.floor(Number(slotIndex));
  if (!run || typeof run !== 'object' || idx < 0 || idx > 2) {
    return { ok: false, reason: '無效的陣型槽位（僅支援 0–2）' };
  }
  if (!Array.isArray(run.backpackPresets) || run.backpackPresets.length < 3) {
    run.backpackPresets = [null, null, null];
  }
  const placed = Array.isArray(run.backpack?.placedBlocks) ? run.backpack.placedBlocks : [];
  const nonMandatory = placed
    .filter((b) => b && !b.isMandatory)
    .sort((a, b) => (Number(a.placedOrder) || 0) - (Number(b.placedOrder) || 0))
    .map((b) => ({
      activityId: b.activityId || null,
      npcId: b.npcId || null,
      childId: b.childId || null,
      r: b.r,
      c: b.c,
      rotation: b.rotation || 0,
      isNpcBlock: !!b.isNpcBlock,
      isChildBlock: !!b.isChildBlock,
      isCompanyBlock: !!(b.isCompanyBlock || b.activityId === 'company_block_hq'),
      isWealthGovBlock: !!(b.isWealthGovBlock || b.activityId === 'wealth_gov_block'),
      isLegacyBlueprintBlock: !!(b.isLegacyBlueprintBlock || String(b.activityId || '').startsWith('legacy_bp_')),
      placedOrder: Number(b.placedOrder) || 1,
    }));
  if (nonMandatory.length === 0) {
    return { ok: false, reason: '目前背包沒有可儲存的活動或角色方塊' };
  }
  const cleanName = typeof presetName === 'string' && presetName.trim()
    ? presetName.trim().slice(0, 16)
    : (run.backpackPresets[idx]?.name || `陣型 ${idx + 1}`);
  run.backpackPresets[idx] = {
    name: cleanName,
    savedAtAge: Math.round(Number(run.age) || 6),
    blocks: nonMandatory,
  };
  if (meta && typeof meta === 'object') {
    if (!Array.isArray(meta.savedBackpackPresets) || meta.savedBackpackPresets.length < 3) {
      meta.savedBackpackPresets = [null, null, null];
    }
    meta.savedBackpackPresets[idx] = JSON.parse(JSON.stringify(run.backpackPresets[idx]));
  }
  return { ok: true, slotIndex: idx, preset: run.backpackPresets[idx] };
}

export function applyBackpackPreset(run, slotIndex, gameData) {
  const idx = Math.floor(Number(slotIndex));
  if (!run || typeof run !== 'object' || idx < 0 || idx > 2) {
    return { ok: false, reason: '無效的陣型槽位' };
  }
  const preset = Array.isArray(run.backpackPresets) ? run.backpackPresets[idx] : null;
  if (!preset || !Array.isArray(preset.blocks) || preset.blocks.length === 0) {
    return { ok: false, reason: `陣型槽 ${idx + 1} 尚未儲存任何排法` };
  }
  if (!run.backpack || typeof run.backpack !== 'object') {
    return { ok: false, reason: '背包尚未初始化' };
  }
  const prevLayout = run.backpack.lastTurnLayout;
  run.backpack.lastTurnLayout = preset.blocks;
  const res = applyLastTurnLayout(run, gameData);
  run.backpack.lastTurnLayout = prevLayout;
  return {
    ok: true,
    slotIndex: idx,
    presetName: preset.name,
    appliedCount: res.appliedCount,
    skippedCount: res.skippedCount,
  };
}

export function clearBackpackPreset(run, slotIndex, meta = null) {
  const idx = Math.floor(Number(slotIndex));
  if (!run || typeof run !== 'object' || idx < 0 || idx > 2) {
    return { ok: false, reason: '無效的陣型槽位' };
  }
  if (!Array.isArray(run.backpackPresets) || run.backpackPresets.length < 3) {
    run.backpackPresets = [null, null, null];
  }
  run.backpackPresets[idx] = null;
  if (meta && typeof meta === 'object' && Array.isArray(meta.savedBackpackPresets) && meta.savedBackpackPresets.length >= 3) {
    meta.savedBackpackPresets[idx] = null;
  }
  return { ok: true, slotIndex: idx };
}

/* ------------------------------------------------------------------ */
/* 2B：三組智能推薦陣型範本（主修衝刺／養生回血／社交約會）                 */
/* ------------------------------------------------------------------ */

export function applyRecommendedPresetTemplate(run, templateId, gameData) {
  if (!run || !run.backpack || !gameData) {
    return { ok: false, reason: '背包或遊戲資料未就緒' };
  }
  const bp = run.backpack;
  // 清空現有非強制方塊，保留必修課與強制格
  bp.placedBlocks = (Array.isArray(bp.placedBlocks) ? bp.placedBlocks : []).filter((b) => b && b.isMandatory);

  const allActs = Array.isArray(gameData.activities) ? gameData.activities : [];
  const unlockedSet = new Set(Array.isArray(run.unlockedActivities) ? run.unlockedActivities : []);
  const isUsable = (act) => {
    if (!act || act.isMandatory) return false;
    if (!isActivityAvailableForRun(run, act, gameData)) return false;
    if (act.unlockReq && !unlockedSet.has(act.id)) return false;
    return true;
  };
  const tryPlaceAct = (act, tag) => {
    if (!act || !isUsable(act)) return false;
    const rots = act.rotatable === false ? [0] : [0, 1, 2, 3];
    for (const rot of rots) {
      const shape = rotateShape(act.shape || [[1]], rot);
      for (let r = 0; r < bp.rows; r++) {
        for (let c = 0; c < bp.cols; c++) {
          const chk = canPlaceBlock(bp, shape, r, c);
          if (chk.valid && (chk.overdraftCells?.length || 0) === 0) {
            bp.placedBlocks.push({
              instanceId: `tpl_${templateId}_${act.id}_${tag}_${r}_${c}`,
              activityId: act.id,
              r,
              c,
              rotation: rot,
              shape,
              isMandatory: false,
              isNpcBlock: false,
              placedOrder: bp.placedBlocks.length + 1,
            });
            return true;
          }
        }
      }
    }
    return false;
  };

  let appliedCount = 0;
  let templateName = '推薦陣型';
  const findById = (id) => allActs.find((a) => a && a.id === id);

  if (templateId === 'wellness_recovery') {
    templateName = '養生回血範本';
    const priorityIds = ['vanilla_act_rest', 'act_sport_gym', 'act_sport_swim', 'act_sport_jog', 'vanilla_act_cafe', 'act_read_poetry'];
    for (let i = 0; i < priorityIds.length && appliedCount < 6; i++) {
      if (tryPlaceAct(findById(priorityIds[i]), `w${i}`)) appliedCount++;
    }
  } else if (templateId === 'social_romance') {
    templateName = '社交約會範本';
    // 優先放 1-2 位高好感配偶／戀人／熟人 NPC 方塊
    const metNpcs = (Array.isArray(gameData.npcs) ? gameData.npcs : [])
      .filter((n) => n && n.quest_block && run.npcState?.[n.id]?.met && !isNpcDeceased(run, n.id))
      .sort((a, b) => {
        const sa = run.npcState[a.id] || {};
        const sb = run.npcState[b.id] || {};
        const boostA = (run.marriage?.spouseId === a.id ? 200 : sa.relationship === 'lover' ? 100 : 0) + (Number(sa.affection) || 0);
        const boostB = (run.marriage?.spouseId === b.id ? 200 : sb.relationship === 'lover' ? 100 : 0) + (Number(sb.affection) || 0);
        return boostB - boostA;
      });
    let npcPlaced = 0;
    for (const npc of metNpcs) {
      if (npcPlaced >= 2) break;
      const shape = npc.quest_block.shape || [[1, 1]];
      let ok = false;
      for (let r = 0; r < bp.rows && !ok; r++) {
        for (let c = 0; c < bp.cols && !ok; c++) {
          const chk = canPlaceBlock(bp, shape, r, c);
          if (chk.valid && (chk.overdraftCells?.length || 0) === 0) {
            bp.placedBlocks.push({
              instanceId: `tpl_npc_${npc.id}_${Date.now()}_${npcPlaced}`,
              isNpcBlock: true,
              npcId: npc.id,
              name: npc.name,
              shape,
              r,
              c,
              rotation: 0,
              isMandatory: false,
              placedOrder: bp.placedBlocks.length + 1,
            });
            ok = true;
            npcPlaced++;
            appliedCount++;
          }
        }
      }
    }
    const socialActs = allActs
      .filter((a) => isUsable(a) && (Number(a.effects?.skills?.social || 0) > 0 || a.id === 'vanilla_act_cafe'))
      .sort((a, b) => Number(b.effects?.skills?.social || 0) - Number(a.effects?.skills?.social || 0));
    for (let i = 0; i < socialActs.length && appliedCount < 6; i++) {
      if (tryPlaceAct(socialActs[i], `s${i}`)) appliedCount++;
    }
  } else {
    // focus_growth：依當前最高主修技能自動配置（先放 1 格休息控過勞，其餘衝主修）
    templateName = '主修衝刺範本';
    const skills = run.skills || {};
    const mainSkill = ['study', 'work', 'invest', 'social', 'art']
      .map((k) => ({ k, v: Number(skills[k]) || 0 }))
      .sort((a, b) => b.v - a.v)[0]?.k || 'study';
    if (Number(run.energy) < 75 || Number(run.health) < 75) {
      if (tryPlaceAct(findById('vanilla_act_rest'), 'rest')) appliedCount++;
    }
    const ranked = allActs
      .filter((a) => isUsable(a) && Number(a.effects?.skills?.[mainSkill] || 0) > 0)
      .sort((a, b) => Number(b.effects?.skills?.[mainSkill] || 0) - Number(a.effects?.skills?.[mainSkill] || 0));
    for (let pass = 0; pass < 2 && appliedCount < 6; pass++) {
      for (const act of ranked) {
        if (appliedCount >= 6) break;
        if (tryPlaceAct(act, `f${pass}_${appliedCount}`)) appliedCount++;
      }
    }
    if (appliedCount < 2 && tryPlaceAct(findById('vanilla_act_rest'), 'fallback')) appliedCount++;
  }

  return { ok: true, templateId, templateName, appliedCount };
}

/* ------------------------------------------------------------------ */
/* 方案 A：4 大優先目標一鍵智能自動排程（自動尋找最多插頭連攜與方向）       */
/* ------------------------------------------------------------------ */

export function autoArrangeBackpack(run, meta, gameData, mode = 'social', helpers = {}) {
  if (!run || !run.backpack || !gameData) {
    return { ok: false, reason: '背包或遊戲資料未就緒', placedCount: 0, linkCount: 0 };
  }
  const bp = run.backpack;
  bp.placedBlocks = (Array.isArray(bp.placedBlocks) ? bp.placedBlocks : []).filter((b) => b && b.isMandatory);

  const allActs = Array.isArray(gameData.activities) ? gameData.activities : [];
  const unlockedSet = new Set(Array.isArray(run.unlockedActivities) ? run.unlockedActivities : []);
  const canUseAct = (act) => {
    if (!act || act.isMandatory) return false;
    if (!isActivityAvailableForRun(act, run)) return false;
    if (typeof helpers.getActivityUnlockStatus === 'function') {
      return Boolean(helpers.getActivityUnlockStatus(run, act, gameData, meta)?.unlocked);
    }
    if (act.unlockReq && !unlockedSet.has(act.id)) return false;
    return true;
  };

  let estMoney = Number(run.money) || 0;
  let estEnergy = Number(run.energy) || 0;
  let nextOrder = Math.max(1, Number(bp.nextPlacedOrder) || bp.placedBlocks.length + 1);
  let placedCount = 0;

  const placeBestSpot = (candBase, { rotatable = true, costMoney = 0, netEnergy = 0, ignoreEnergyGuard = false } = {}) => {
    if (costMoney > estMoney) return false;
    if (!ignoreEnergyGuard && netEnergy < 0 && estEnergy + netEnergy < 12) return false;
    const rots = rotatable === false ? [0] : [0, 1, 2, 3];
    const baseShape = candBase.shape || [[1]];
    let best = null;
    for (const rot of rots) {
      const shape = rotateShape(baseShape, rot);
      for (let r = 0; r < bp.rows; r++) {
        for (let c = 0; c < bp.cols; c++) {
          const chk = canPlaceBlock(bp, shape, r, c);
          if (!chk.valid || (chk.overdraftCells?.length || 0) > 0) continue;
          const prev = previewBlockConnections(
            bp,
            { ...candBase, r, c, rotation: rot, shape, placedOrder: nextOrder },
            gameData,
            run
          );
          const links = (prev.activeLinks || []).length;
          if (!best || links > best.links) {
            best = { r, c, rot, shape, links };
            if (links >= 2 && candBase.isNpcBlock) break;
          }
        }
      }
    }
    if (!best) return false;
    bp.placedBlocks.push({
      ...candBase,
      instanceId: `auto_${mode}_${candBase.activityId || candBase.npcId}_${nextOrder}`,
      r: best.r,
      c: best.c,
      rotation: best.rot,
      shape: best.shape,
      isMandatory: false,
      placedOrder: nextOrder,
    });
    nextOrder += 1;
    bp.nextPlacedOrder = nextOrder;
    estMoney -= costMoney;
    estEnergy += netEnergy;
    placedCount += 1;
    return true;
  };

  const findAct = (id) => allActs.find((a) => a && a.id === id) || null;
  const tryPlaceAct = (act, opts = {}) => {
    if (!act || !canUseAct(act)) return false;
    const cm = Number(act.cost?.money) || 0;
    const ne = (Number(act.effects?.energy) || 0) - (Number(act.cost?.energy) || 0);
    return placeBestSpot(
      {
        activityId: act.id,
        isNpcBlock: false,
        shape: act.shape || [[1]],
        rotatable: act.rotatable !== false,
      },
      { rotatable: act.rotatable !== false, costMoney: cm, netEnergy: ne, ...opts }
    );
  };

  const activeInvDefs = typeof helpers.getNpcInviteBlockDefs === 'function' ? helpers.getNpcInviteBlockDefs(run, gameData) : [];
  const activeInvNpcIds = new Set(activeInvDefs.map((d) => d.npcId));
  const curAge = Number(run.age) || 6;
  const metNpcs = (Array.isArray(gameData.npcs) ? gameData.npcs : [])
    .filter((n) => {
      const st = run.npcState?.[n.id];
      if (!st || !st.met || isNpcDeceased(run, n.id)) return false;
      if (n.deadlineAge !== undefined && curAge > Number(n.deadlineAge)) return false;
      return true;
    })
    .map((n) => ({ npc: n, def: getDynamicNpcBlockDef(n, run, gameData) }))
    .filter((x) => x.def);

  const tryPlaceNpc = (entry) => {
    const cm = Number(entry.def.cost?.money) || 0;
    const ne = (Number(entry.def.effects?.energy) || 0) - (Number(entry.def.cost?.energy) || 0);
    const ok = placeBestSpot(
      {
        activityId: null,
        npcId: entry.npc.id,
        isNpcBlock: true,
        shape: entry.def.shape || [[1, 1]],
        rotatable: entry.def.rotatable !== false,
      },
      { rotatable: entry.def.rotatable !== false, costMoney: cm, netEnergy: ne }
    );
    if (ok) {
      const invForNpc = activeInvDefs.find((d) => d.npcId === entry.npc.id);
      if (invForNpc) {
        placeBestSpot(
          {
            activityId: invForNpc.id,
            isNpcBlock: false,
            isNpcInviteBlock: true,
            inviteId: invForNpc.inviteId,
            inviteNpcId: invForNpc.npcId,
            shape: invForNpc.shape || [[1]],
            rotatable: invForNpc.rotatable !== false,
          },
          { rotatable: invForNpc.rotatable !== false, costMoney: Number(invForNpc.cost?.money) || 0, netEnergy: -(Number(invForNpc.cost?.energy) || 6) }
        );
      }
    }
    return ok;
  };

  // 若精力／健康偏低或休養模式，先放 1 個休息塊穩住三維
  if (mode === 'recovery' || Number(run.energy) < 45 || Number(run.health) < 55 || Number(run.mood) < 45) {
    tryPlaceAct(findAct('vanilla_act_rest'), { ignoreEnergyGuard: true });
  }

  if (mode === 'recovery') {
    for (const id of ['act_accompany_parents', 'act_family_reunion_trip', 'act_sport_gym', 'act_sport_swim', 'vanilla_act_cafe', 'act_travel_hike', 'vanilla_act_rest']) {
      tryPlaceAct(findAct(id), { ignoreEnergyGuard: true });
    }
    metNpcs
      .sort((a, b) => (Number(run.npcState[b.npc.id]?.affection) || 0) - (Number(run.npcState[a.npc.id]?.affection) || 0))
      .slice(0, 2)
      .forEach(tryPlaceNpc);
  } else if (mode === 'wealth') {
    const compDef = typeof helpers.getCompanyBackpackBlockDef === 'function' ? helpers.getCompanyBackpackBlockDef(run, gameData) : null;
    if (compDef) {
      placeBestSpot(
        { activityId: 'company_block_hq', isNpcBlock: false, isCompanyBlock: true, shape: compDef.shape || [[1, 1]], rotatable: compDef.rotatable !== false },
        { rotatable: compDef.rotatable !== false, costMoney: Number(compDef.cost?.money) || 0, netEnergy: -(Number(compDef.cost?.energy) || 8) }
      );
    }
    const govDef = typeof helpers.getWealthGovernanceBlockDef === 'function' ? helpers.getWealthGovernanceBlockDef(run, gameData) : null;
    if (govDef) {
      placeBestSpot(
        { activityId: 'wealth_gov_block', isNpcBlock: false, isWealthGovBlock: true, shape: govDef.shape || [[1, 1]], rotatable: govDef.rotatable !== false },
        { rotatable: govDef.rotatable !== false, costMoney: Number(govDef.cost?.money) || 0, netEnergy: -(Number(govDef.cost?.energy) || 6) }
      );
    }
    const wealthActs = allActs
      .filter((a) => canUseAct(a) && ((Number(a.effects?.money) || 0) > 0 || (Number(a.effects?.skills?.invest) || 0) > 0 || (Number(a.effects?.skills?.work) || 0) > 0))
      .sort((a, b) => (Number(b.effects?.money) || 0) - (Number(a.effects?.money) || 0));
    for (const act of wealthActs.slice(0, 5)) tryPlaceAct(act);
    metNpcs
      .sort((a, b) => {
        const fa = (a.npc.category === 'business' || a.npc.category === 'tycoon' || a.npc.category === 'apex') ? 100 : 0;
        const fb = (b.npc.category === 'business' || b.npc.category === 'tycoon' || b.npc.category === 'apex') ? 100 : 0;
        return (fb + (Number(run.npcState[b.npc.id]?.affection) || 0)) - (fa + (Number(run.npcState[a.npc.id]?.affection) || 0));
      })
      .slice(0, 2)
      .forEach(tryPlaceNpc);
  } else if (mode === 'growth') {
    const loveAxis = run.preferences?.love || null;
    const growthActs = allActs
      .filter((a) => canUseAct(a) && a.effects?.skills && Object.keys(a.effects.skills).length > 0)
      .sort((a, b) => {
        const sumA = Object.values(a.effects.skills).reduce((s, v) => s + (Number(v) || 0), 0) + (loveAxis && a.category === loveAxis ? 10 : 0);
        const sumB = Object.values(b.effects.skills).reduce((s, v) => s + (Number(v) || 0), 0) + (loveAxis && b.category === loveAxis ? 10 : 0);
        return sumB - sumA;
      });
    for (const act of growthActs.slice(0, 4)) tryPlaceAct(act);
    metNpcs
      .sort((a, b) => (Number(run.npcState[b.npc.id]?.affection) || 0) - (Number(run.npcState[a.npc.id]?.affection) || 0))
      .slice(0, 2)
      .forEach(tryPlaceNpc);
    tryPlaceAct(findAct('vanilla_act_rest'), { ignoreEnergyGuard: true });
  } else {
    // social：限時邀約親友 ＋ 高好感／戀人優先，再搭配社交與日常活動亮起最大光橋
    const rankedNpcs = metNpcs.slice().sort((a, b) => {
      const sa = run.npcState[a.npc.id] || {};
      const sb = run.npcState[b.npc.id] || {};
      const ia = activeInvNpcIds.has(a.npc.id) ? 300 : 0;
      const ib = activeInvNpcIds.has(b.npc.id) ? 300 : 0;
      const la = sa.relationship === 'lover' ? 120 : 0;
      const lb = sb.relationship === 'lover' ? 120 : 0;
      return (ib + lb + (Number(sb.affection) || 0)) - (ia + la + (Number(sa.affection) || 0));
    });
    const socialActs = allActs
      .filter((a) => canUseAct(a) && ((Number(a.effects?.skills?.social) || 0) > 0 || a.id === 'vanilla_act_cafe' || a.id === 'act_soc_dinner' || a.id === 'act_travel_hike'))
      .sort((a, b) => (Number(b.effects?.skills?.social) || 0) - (Number(a.effects?.skills?.social) || 0));
    for (const act of socialActs.slice(0, 2)) tryPlaceAct(act);
    for (const entry of rankedNpcs.slice(0, 3)) tryPlaceNpc(entry);
    for (const act of allActs.filter((a) => canUseAct(a) && a.id !== 'vanilla_act_rest').slice(0, 3)) tryPlaceAct(act);
  }

  const evalRes = evaluateBackpack(run, gameData);
  return {
    ok: true,
    mode,
    placedCount,
    linkCount: (evalRes.activeLinks || []).length,
  };
}

/* ------------------------------------------------------------------ */
/* 輕鬆行程表模式（免拼格・只計格數上限與親友搭檔配對）                   */
/* ------------------------------------------------------------------ */

export function getBlockCellCount(blockOrDef) {
  const shape = blockOrDef && Array.isArray(blockOrDef.shape) ? blockOrDef.shape : null;
  if (!shape || shape.length === 0) return 1;
  let count = 0;
  for (const row of shape) {
    if (!Array.isArray(row)) continue;
    for (const v of row) {
      if (v) count += 1;
    }
  }
  return Math.max(1, count);
}

export function getListModeCapacity(run, _gameData = null) {
  const bp = run && typeof run.backpack === 'object' && run.backpack ? run.backpack : {};
  const rows = Math.max(1, Math.trunc(Number(bp.rows)) || 7);
  const cols = Math.max(1, Math.trunc(Number(bp.cols)) || 7);
  const gridSize = `${rows}x${cols}`;
  const totalCells = rows * cols;
  const lockedSet = new Set([
    ...toSet(bp.lockedCells),
    ...normalizeLesionKeys(bp.lesionCells),
    ...normalizeLesionKeys(bp.lesionCoexistCells),
  ]);
  const lockedCount = lockedSet.size;
  const availableCells = Math.max(0, totalCells - lockedCount);
  const placed = Array.isArray(bp.placedBlocks) ? bp.placedBlocks.filter(Boolean) : [];
  const usedCells = placed.reduce((sum, b) => sum + getBlockCellCount(b), 0);
  const remainingCells = Math.max(0, availableCells - usedCells);
  return { gridSize, rows, cols, totalCells, lockedCount, availableCells, usedCells, remainingCells };
}

function getEffectiveMaxCompanionsForAct(actBlock, gameData, run) {
  const { def } = resolveBlockDef(actBlock, gameData, run);
  const rawMax = getActivityMaxCompanions(def || actBlock, gameData);
  const hasPersianScepter = Array.isArray(run?.expedition?.equippedRelics) &&
    run.expedition.equippedRelics.includes('relic_persian_scepter');
  return rawMax > 0 && hasPersianScepter ? rawMax + 1 : rawMax;
}

function checkListModePairing(run, bp, actBlock, npcBlock, gameData) {
  if (!actBlock || actBlock.isNpcBlock) {
    return { ok: false, reason: '只能將親友搭檔到活動方塊。' };
  }
  const maxCompanions = getEffectiveMaxCompanionsForAct(actBlock, gameData, run);
  if (maxCompanions <= 0) {
    return { ok: false, reason: '此活動為獨處類型，無法邀請親友同行。' };
  }
  const currentCount = (Array.isArray(bp.placedBlocks) ? bp.placedBlocks : []).filter(
    (b) => b && b.isNpcBlock && b.instanceId !== npcBlock.instanceId && b.pairedActivityInstanceId === actBlock.instanceId
  ).length;
  if (currentCount >= maxCompanions) {
    return { ok: false, reason: `此活動搭檔人數已達上限（${maxCompanions} 人）。` };
  }
  const { def: actDef } = resolveBlockDef(actBlock, gameData, run);
  const { def: npcDef } = resolveBlockDef(npcBlock, gameData, run);
  const actPorts = getRotatedPorts(getBasePorts(actDef || actBlock, gameData, false), actBlock.rotation || 0);
  const npcPorts = getRotatedPorts(getBasePorts(npcDef || npcBlock, gameData, true), npcBlock.rotation || 0);
  const matchedPort = matchPortTypes(actPorts, npcPorts, isChildhoodSimplePorts(run));
  if (!matchedPort) {
    return { ok: false, reason: '色系興趣不符合，13 歲後僅能與喜好同色（或休閒百搭）活動連攜。' };
  }
  return { ok: true, matchedPort };
}

export function setNpcPairedActivity(run, npcInstanceId, actInstanceId, gameData = null) {
  if (!run || !run.backpack || !Array.isArray(run.backpack.placedBlocks)) {
    return { ok: false, reason: '背包尚未初始化。' };
  }
  const bp = run.backpack;
  const npcBlock = bp.placedBlocks.find((b) => b && b.instanceId === npcInstanceId);
  if (!npcBlock || !npcBlock.isNpcBlock) {
    return { ok: false, reason: '找不到該親友陪伴方塊。' };
  }
  if (!actInstanceId) {
    npcBlock.pairedActivityInstanceId = null;
    return { ok: true, pairedActivityInstanceId: null };
  }
  const actBlock = bp.placedBlocks.find((b) => b && b.instanceId === actInstanceId);
  if (!actBlock || actBlock.isNpcBlock) {
    return { ok: false, reason: '找不到目標活動方塊。' };
  }
  const chk = checkListModePairing(run, bp, actBlock, npcBlock, gameData);
  if (!chk.ok) return chk;
  npcBlock.pairedActivityInstanceId = actBlock.instanceId;
  return { ok: true, pairedActivityInstanceId: actBlock.instanceId, matchedPort: chk.matchedPort };
}

export function addBlockListMode(run, spec = {}, gameData = null, helpers = {}) {
  if (!run || !run.backpack) return { ok: false, reason: '背包尚未初始化。' };
  if (run.alive === false) return { ok: false, reason: '本局人生已結束。' };
  const bp = run.backpack;
  if (!Array.isArray(bp.placedBlocks)) bp.placedBlocks = [];
  const data = gameData && typeof gameData === 'object' ? gameData : {};

  const { activityId, npcId, childId, isNpcBlock, isChildBlock, pairedActivityInstanceId } = spec || {};
  const childMode = isChildBlock === true || (!activityId && !!childId);
  const npcMode = childMode || isNpcBlock === true || (!activityId && !!npcId);
  const companyMode = activityId === 'company_block_hq';
  const wealthGovMode = activityId === 'wealth_gov_block';
  const legacyBpMode = typeof activityId === 'string' && activityId.startsWith('legacy_bp_');
  const inviteMode = typeof activityId === 'string' && activityId.startsWith('npc_inv_');

  let def = null;
  if (childMode) {
    const childDefs = getChildCompanionBlockDefs(run, data);
    def = childDefs.find((d) => d.childId === childId || d.id === npcId) || null;
    if (!def) return { ok: false, reason: '此子女目前不在 0–12 歲親子陪伴期，無法加入行程。' };
    if (bp.placedBlocks.some((b) => b && (b.childId === def.childId || b.npcId === def.id))) {
      return { ok: false, reason: '此子女本回合已安排於行程中。' };
    }
  } else if (inviteMode) {
    const invDefs = typeof helpers.getNpcInviteBlockDefs === 'function'
      ? helpers.getNpcInviteBlockDefs(run, data)
      : [];
    def = invDefs.find((d) => d.id === activityId) || null;
    if (!def) return { ok: false, reason: '此限時邀約已過期或已完成。' };
    if (!def.companionPlaced) {
      return { ok: false, reason: `請先將「${def.npcName}」加入行程，才會解鎖此限時事件！` };
    }
    if (bp.placedBlocks.some((b) => b && b.isNpcInviteBlock && b.inviteId === def.inviteId)) {
      return { ok: false, reason: '本回合已排入此限時事件，結算時將自動觸發。' };
    }
  } else if (companyMode) {
    def = getCompanyBackpackBlockDef(run, data);
    if (!def) return { ok: false, reason: '目前沒有需要排入的個人企業項目。' };
    if (bp.placedBlocks.some((b) => b && (b.isCompanyBlock || b.activityId === 'company_block_hq'))) {
      return { ok: false, reason: '本回合已安排「經營企業」，無需重複加入。' };
    }
  } else if (wealthGovMode) {
    def = getWealthGovernanceBlockDef(run, data);
    if (!def) return { ok: false, reason: '資產達 $1 億以上才會解鎖「財富治理」。' };
    if (bp.placedBlocks.some((b) => b && (b.isWealthGovBlock || b.activityId === 'wealth_gov_block'))) {
      return { ok: false, reason: '本回合已安排「財富治理」，無需重複加入。' };
    }
  } else if (legacyBpMode) {
    const bpDefs = getLegacyBlueprintBlockDefs(run);
    def = bpDefs.find((d) => d.id === activityId) || null;
    if (!def) return { ok: false, reason: '此傳世藍圖尚未立項或已完工。' };
    if (bp.placedBlocks.some((b) => b && b.activityId === activityId)) {
      return { ok: false, reason: '本回合已排入此傳世藍圖工程，無需重複加入。' };
    }
  } else if (npcMode) {
    const npc = findById(data.npcs, npcId);
    if (!npc) return { ok: false, reason: '找不到該人物資料。' };
    if (isNpcDeceased(run, npcId)) return { ok: false, reason: `${npc.name} 已離世，無法邀請同行。` };
    const st = run.npcState && run.npcState[npcId];
    if (!st || !st.met) return { ok: false, reason: '尚未認識這位人物。' };
    if (npc.deadlineAge !== undefined && Number(run.age) > Number(npc.deadlineAge)) {
      return { ok: false, reason: `已錯過與 ${npc.name} 的緣分期限。` };
    }
    if (bp.placedBlocks.some((b) => b && b.isNpcBlock && !b.isChildBlock && b.npcId === npcId)) {
      return { ok: false, reason: `${npc.name} 本回合已在行程中，請改為切換他的搭檔活動。` };
    }
    def = getDynamicNpcBlockDef(npc, run, data);
  } else {
    def = findById(data.activities, activityId);
    if (!def) return { ok: false, reason: '找不到該活動資料。' };
    if (!isActivityAvailableForRun(def, run)) {
      return { ok: false, reason: '此活動不符合目前年齡或人生階段。' };
    }
    if (typeof helpers.getActivityUnlockStatus === 'function') {
      const unlockStatus = helpers.getActivityUnlockStatus(run, def, data, helpers.meta);
      if (unlockStatus && !unlockStatus.unlocked) {
        return { ok: false, reason: `尚未解鎖「${def.name}」：${(unlockStatus.unmetReasons || []).join('、')}` };
      }
    }
    if (toSet(bp.outsourcedMandatoryIds).has(activityId)) {
      return { ok: false, reason: '此強制活動已外判，不需再排入。' };
    }
  }

  const shape = cloneShape(def.shape || [[1]]);
  const neededCells = getBlockCellCount({ shape });
  const cap = getListModeCapacity(run, data);
  if (neededCells > cap.remainingCells) {
    return {
      ok: false,
      reason: `剩餘時間格數不足（需要 ${neededCells} 格，僅剩 ${cap.remainingCells} 格）。`,
    };
  }

  const nextOrder = Math.max(1, Number(bp.nextPlacedOrder) || bp.placedBlocks.length + 1);
  bp.nextPlacedOrder = nextOrder + 1;
  const prefix = childMode ? 'child' : npcMode ? 'npc' : 'act';
  const instanceId = `list_${prefix}_${run.turn || 1}_${nextOrder}`;
  const block = {
    instanceId,
    activityId: npcMode ? null : activityId,
    npcId: childMode ? def.id : npcMode ? npcId : undefined,
    childId: childMode ? def.childId : undefined,
    r: 0,
    c: 0,
    rotation: 0,
    shape,
    isMandatory: false,
    isListModeBlock: true,
    isNpcBlock: npcMode,
    isChildBlock: childMode,
    isCompanyBlock: companyMode,
    isWealthGovBlock: wealthGovMode,
    isLegacyBlueprintBlock: legacyBpMode,
    isNpcInviteBlock: inviteMode,
    inviteId: inviteMode ? def.inviteId : undefined,
    inviteNpcId: inviteMode ? def.npcId : undefined,
    placedOrder: nextOrder,
    pairedActivityInstanceId: null,
  };

  bp.placedBlocks.push(block);
  if (npcMode && pairedActivityInstanceId) {
    const pairRes = setNpcPairedActivity(run, instanceId, pairedActivityInstanceId, data);
    if (!pairRes.ok) {
      block.pairedActivityInstanceId = null;
    }
  }
  return { ok: true, block, pairedActivityInstanceId: block.pairedActivityInstanceId || null };
}

export function convertScheduleMode(run, targetMode, gameData = null) {
  if (!run || !run.backpack) {
    return { ok: false, reason: '背包尚未初始化', droppedCount: 0, droppedNames: [] };
  }
  const bp = run.backpack;
  if (!Array.isArray(bp.placedBlocks)) bp.placedBlocks = [];
  const data = gameData && typeof gameData === 'object' ? gameData : {};

  if (targetMode === 'list') {
    const evalBefore = evaluateBackpack(run, data);
    const linkByNpc = new Map();
    for (const lk of evalBefore.activeLinks || []) {
      if (lk && lk.npcInstanceId && lk.actInstanceId && !linkByNpc.has(lk.npcInstanceId)) {
        linkByNpc.set(lk.npcInstanceId, lk.actInstanceId);
      }
    }
    for (const block of bp.placedBlocks) {
      if (!block || block.isMandatory) continue;
      const { def } = resolveBlockDef(block, data, run);
      block.isListModeBlock = true;
      block.r = 0;
      block.c = 0;
      block.rotation = 0;
      if (def && Array.isArray(def.shape)) {
        block.shape = cloneShape(def.shape);
      }
      if (block.isNpcBlock && !block.pairedActivityInstanceId) {
        block.pairedActivityInstanceId = linkByNpc.get(block.instanceId) || null;
      }
    }
    return { ok: true, mode: 'list', droppedCount: 0, droppedNames: [] };
  }

  // targetMode === 'backpack'：保留固定方塊，其餘依活動→親友順序重新空間塞入棋盤
  const mandatory = bp.placedBlocks.filter((b) => b && b.isMandatory);
  const nonMandatory = bp.placedBlocks
    .filter((b) => b && !b.isMandatory)
    .sort((a, b) => {
      const npcDiff = (a.isNpcBlock ? 1 : 0) - (b.isNpcBlock ? 1 : 0);
      if (npcDiff !== 0) return npcDiff;
      return (Number(a.placedOrder) || 0) - (Number(b.placedOrder) || 0);
    });

  bp.placedBlocks = mandatory.slice();
  const droppedNames = [];

  for (const block of nonMandatory) {
    const { def } = resolveBlockDef(block, data, run);
    const targetPairId = block.isNpcBlock ? (block.pairedActivityInstanceId || null) : null;
    const baseShape = (def && Array.isArray(def.shape) ? def.shape : block.shape) || [[1]];
    const canRot = !def || def.rotatable !== false;
    const rots = canRot ? [0, 1, 2, 3] : [0];

    let best = null;
    for (const rot of rots) {
      const shape = rotateShape(baseShape, rot);
      for (let r = 0; r < (bp.rows || 7); r++) {
        for (let c = 0; c < (bp.cols || 7); c++) {
          const chk = canPlaceBlock(bp, shape, r, c);
          if (!chk.valid || (chk.overdraftCells && chk.overdraftCells.length > 0)) continue;
          let score = 0;
          if (block.isNpcBlock) {
            const prev = previewBlockConnections(
              bp,
              { ...block, r, c, rotation: rot, shape },
              data,
              run
            );
            const links = prev.activeLinks || [];
            score = links.length;
            if (targetPairId && links.some((l) => l.actInstanceId === targetPairId)) {
              score += 100;
            }
          }
          if (!best || score > best.score) {
            best = { r, c, rot, shape, score };
            if (!block.isNpcBlock || score >= 101) break;
          }
        }
        if (best && (!block.isNpcBlock || best.score >= 101)) break;
      }
      if (best && (!block.isNpcBlock || best.score >= 101)) break;
    }

    if (!best) {
      const label = (def && def.name) || block.npcId || block.activityId || '未命名方塊';
      droppedNames.push(label);
      continue;
    }

    bp.placedBlocks.push({
      ...block,
      r: best.r,
      c: best.c,
      rotation: best.rot,
      shape: best.shape,
      isListModeBlock: false,
      pairedActivityInstanceId: null,
    });
  }

  return {
    ok: true,
    mode: 'backpack',
    droppedCount: droppedNames.length,
    droppedNames,
  };
}
import { isNpcDeceased } from './npc_crises.js';
