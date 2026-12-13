// Levels: a goal, a move limit and star targets, read from levels.json. Pure functions over
// plain data, so every rule here is unit-tested.
import {
  ALL_ITEM_KINDS,
  PIECE_LETTERS,
  createBoard,
  createItemBoard,
  PIECE_TYPES,
  type BigItem,
  type Board,
  type BoardItems,
  type Flow,
  type GameState,
  type ItemKind,
  type MoveOptions,
  type MoveResult,
  type PieceType,
  type Pos,
  type Rng,
} from '../engine';

/** Items a level's goal can ask for (`paint`: paint every square that can hold a piece). */
export const ITEM_KINDS: readonly ItemKind[] = [
  'crate', 'bubble', 'sand', 'toy', 'seaweed', 'paint',
  'coin', 'castle', 'gold', 'trunk', 'gift', 'pinata', 'coconut', 'cannon', 'crab', 'jelly', 'soap', 'suds', 'pearl', 'jigsaw',
];

/** Items-grid letters for the newer items (see docs/plans/2026-12-12-seas-76-300.md). */
export const BIG_LETTERS: Record<string, { item: BigItem; hp?: number }> = {
  h: { item: 'chest' },
  k: { item: 'castle' },
  K: { item: 'castle', hp: 2 },
  v: { item: 'safe' },
  u: { item: 'trunk' },
  x: { item: 'gift' },
  y: { item: 'pinata' },
  l: { item: 'palm' },
  o: { item: 'cannon' },
  r: { item: 'crab' },
  j: { item: 'jelly' },
  a: { item: 'soap' },
  q: { item: 'clam' },
};
const ITEM_LETTERS = '.123bsBtgpP' + Object.keys(BIG_LETTERS).join('') + 'R';

/** Which newer item each goal counts. */
const GOAL_PIECE: Partial<Record<ItemKind, BigItem>> = {
  castle: 'castle', trunk: 'trunk', gift: 'gift', pinata: 'pinata', coconut: 'palm', cannon: 'cannon', crab: 'crab', jelly: 'jelly', soap: 'soap',
};

export type Goal =
  | { type: 'collect'; targets: { piece: PieceType; count: number }[] }
  | { type: 'score'; score: number }
  /** Clear every one of these items on the board (break all the crates, pop all the bubbles…). */
  | { type: 'items'; items: ItemKind[] };

/**
 * One level as written in levels.json.
 * - `shape`: rows of `.` (playable) and `#` (blocked). Missing = a full 8×8 board.
 * - `pieces`: how many kinds of piece (fewer is easier), or exactly which ones.
 * - `stars`: the scores for the 2nd and 3rd star. Finishing the goal earns the 1st.
 * - `items` (item levels): rows the same size as the shape, one letter per cell:
 *   `.` none, `1`–`3` a crate with that many layers, `b` a bubble, `s` sand, `B` a bubble on sand,
 *   `t` a lost toy, `g` seaweed, `p` a paint can, `P` a square painted from the start.
 *   A paint can or painted square makes it a paint level: the paint goal counts every playable square.
 *   Newer items (seas 7+): `h` chest, `k`/`K` sandcastle, `v` safe, `u` trunk, `x` gift, `y` piñata,
 *   `l` palm, `o` cannon, `r` crab, `R` rock pool (floor), `j` jellyfish, `a` soap, `q` clam.
 * - `jigsaw` (puzzle levels): rows of piece letters (C W M D N B) or `.`: the puzzle squares.
 * - `flow` (current levels): `up`, `left` or `right`. `portals`: [[row, col] in, [row, col] out] pairs.
 * - `pearls` (clam levels): how many pearls the clams drop in all.
 * - `toys` (lost-toy levels): how many toys to bring home in all (more drop in from the top).
 */
export interface LevelDef {
  id: number;
  name?: string;
  moves: number;
  shape?: string[];
  pieces: number | PieceType[];
  goal: Goal;
  stars: [number, number];
  items?: string[];
  toys?: number;
  jigsaw?: string[];
  flow?: Exclude<Flow, 'down'>;
  portals?: [[number, number], [number, number]][];
  pearls?: number;
}

/** A level being played. */
export interface LevelRun {
  level: LevelDef;
  state: GameState;
  movesLeft: number;
  collected: Partial<Record<PieceType, number>>;
  /** Item levels: how many of each item the board started with, and how many are cleared. */
  itemsTotal: Record<ItemKind, number>;
  itemsCleared: Record<ItemKind, number>;
}

export interface GoalItem {
  piece?: PieceType;
  item?: ItemKind;
  have: number;
  need: number;
}

/** A zero count for every item kind. */
export const noItems = (): Record<ItemKind, number> => Object.fromEntries(ALL_ITEM_KINDS.map((k) => [k, 0])) as Record<ItemKind, number>;

/** The items a level's grid places. */
export function levelItems(level: LevelDef): BoardItems | null {
  if (!level.items) return null;
  const items: Required<BoardItems> = {
    crates: [], bubbles: [], sand: [], toys: [], seaweed: [], paintCans: [], painted: [], toysToSpawn: 0,
    big: [], dock: [], jigsaw: [], flow: 'down', portals: [], pearls: 0,
  };
  level.items.forEach((line, row) =>
    [...line].forEach((ch, col) => {
      const pos = { row, col };
      if (ch >= '1' && ch <= '3') items.crates.push({ pos, layers: Number(ch) });
      if (ch === 'b' || ch === 'B') items.bubbles.push(pos);
      if (ch === 's' || ch === 'B') items.sand.push(pos);
      if (ch === 't') items.toys.push(pos);
      if (ch === 'g') items.seaweed.push(pos);
      if (ch === 'p') items.paintCans.push(pos);
      if (ch === 'P') items.painted.push(pos);
      if (ch === 'R') items.dock.push(pos);
      const big = BIG_LETTERS[ch];
      if (big) items.big.push({ pos, item: big.item, ...(big.hp && { hp: big.hp }) });
    }),
  );
  const letterToPiece = Object.fromEntries(Object.entries(PIECE_LETTERS).map(([t, l]) => [l, t as PieceType]));
  level.jigsaw?.forEach((line, row) =>
    [...line].forEach((ch, col) => {
      if (letterToPiece[ch]) items.jigsaw.push({ pos: { row, col }, type: letterToPiece[ch] });
    }),
  );
  if (level.flow) items.flow = level.flow;
  if (level.portals) items.portals = level.portals.map(([[r1, c1], [r2, c2]]) => ({ from: { row: r1, col: c1 }, to: { row: r2, col: c2 } }));
  if (level.pearls) items.pearls = level.pearls;
  items.toysToSpawn = Math.max(0, (level.toys ?? 0) - items.toys.length);
  return items;
}

export function levelPieceTypes(level: LevelDef): PieceType[] {
  return typeof level.pieces === 'number' ? PIECE_TYPES.slice(0, level.pieces) : [...level.pieces];
}

export function levelShape(level: LevelDef): { rows: number; cols: number; blocked: Pos[] } {
  const shape = level.shape ?? Array.from({ length: 8 }, () => '........');
  const blocked: Pos[] = [];
  shape.forEach((line, row) => [...line].forEach((ch, col) => ch === '#' && blocked.push({ row, col })));
  return { rows: shape.length, cols: shape[0].length, blocked };
}

export function startLevel(level: LevelDef, rng: Rng): LevelRun {
  const { rows, cols, blocked } = levelShape(level);
  const items = levelItems(level);
  const options = { rows, cols, blocked, pieceTypes: levelPieceTypes(level) };
  const board = items ? createItemBoard(rng, options, items) : createBoard(rng, options);
  const itemsTotal = noItems();
  if (items) {
    itemsTotal.crate = items.crates?.length ?? 0;
    itemsTotal.bubble = items.bubbles?.length ?? 0;
    itemsTotal.sand = items.sand?.length ?? 0;
    itemsTotal.toy = level.toys ?? 0;
    itemsTotal.seaweed = items.seaweed?.length ?? 0;
    itemsTotal.paintCan = items.paintCans?.length ?? 0;
  }
  const itemsCleared = noItems();
  countBigItems(board, itemsTotal);
  itemsTotal.pearl = level.pearls ?? 0;
  if (board.paint) {
    // Every square that can hold a piece needs paint; some may start painted.
    itemsTotal.paint = board.playable.flat().filter(Boolean).length;
    itemsCleared.paint = board.paint.flat().filter(Boolean).length;
  }
  return { level, state: { board, score: 0, movesMade: 0 }, movesLeft: level.moves, collected: {}, itemsTotal, itemsCleared };
}

/** Goal totals for the newer items on a fresh board. */
function countBigItems(board: Board, totals: Record<ItemKind, number>): void {
  for (const row of board.cells) {
    for (const p of row) {
      if (p?.item === undefined) continue;
      if (p.item === 'chest') totals.coin += p.hp;
      else if (p.item === 'safe') totals.gold += p.hp;
      for (const [kind, item] of Object.entries(GOAL_PIECE) as [ItemKind, BigItem][]) if (item === p.item) totals[kind] += 1;
    }
  }
  totals.jigsaw = board.jigsaw?.flat().filter(Boolean).length ?? 0;
}

/** Every character piece a move removed, by type (rainbow-converted pieces count as theirs). */
export function clearedByType(result: Extract<MoveResult, { accepted: true }>): Partial<Record<PieceType, number>> {
  const counts: Partial<Record<PieceType, number>> = {};
  const add = (t: PieceType | undefined) => {
    if (t) counts[t] = (counts[t] ?? 0) + 1;
  };
  for (const step of result.steps) {
    for (const c of step.cleared) add(c.piece.type);
    for (const conv of step.conversions) add(conv.from.type);
  }
  return counts;
}

/**
 * Apply a played move: pieces count toward the goal, and one fewer move is left (unless it
 * didn't count as a move, like a panel booster).
 */
export function applyLevelMove(run: LevelRun, result: Extract<MoveResult, { accepted: true }>): LevelRun {
  const collected = { ...run.collected };
  for (const [t, n] of Object.entries(clearedByType(result)) as [PieceType, number][]) {
    collected[t] = (collected[t] ?? 0) + n;
  }
  const itemsCleared = { ...run.itemsCleared };
  for (const step of result.steps) {
    for (const hit of step.hits ?? []) if (hit.left === 0) itemsCleared[hit.item] += 1; // a crate counts once it breaks
  }
  // Seaweed that grew is more seaweed to clear; so are new suds left by sliding soap.
  let itemsTotal = result.grew ? { ...run.itemsTotal, seaweed: run.itemsTotal.seaweed + 1 } : run.itemsTotal;
  if (result.sudsAdded) itemsTotal = { ...itemsTotal, suds: itemsTotal.suds + result.sudsAdded };
  const usedMove = result.state.movesMade > run.state.movesMade;
  return { ...run, state: result.state, movesLeft: Math.max(0, run.movesLeft - (usedMove ? 1 : 0)), collected, itemsCleared, itemsTotal };
}

export function goalItems(run: LevelRun): GoalItem[] {
  const goal = run.level.goal;
  if (goal.type === 'score') return [{ have: Math.min(run.state.score, goal.score), need: goal.score }];
  if (goal.type === 'items') {
    return goal.items.map((item) => ({ item, have: Math.min(run.itemsCleared[item], run.itemsTotal[item]), need: run.itemsTotal[item] }));
  }
  return goal.targets.map((t) => ({ piece: t.piece, have: Math.min(run.collected[t.piece] ?? 0, t.count), need: t.count }));
}

export function goalMet(run: LevelRun): boolean {
  return goalItems(run).every((g) => g.have >= g.need);
}

/** Out of moves with the goal not done: the "So close!" screen. */
export function outOfMoves(run: LevelRun): boolean {
  return run.movesLeft <= 0 && !goalMet(run);
}

/** Piece types the goal still needs (helicopters fly to these first). */
export function goalTypesLeft(run: LevelRun): PieceType[] {
  if (run.level.goal.type !== 'collect') return [];
  return run.level.goal.targets.filter((t) => (run.collected[t.piece] ?? 0) < t.count).map((t) => t.piece);
}

/** Items the goal still needs cleared (helicopters fly to these first). */
export function goalItemsLeft(run: LevelRun): ItemKind[] {
  if (run.level.goal.type !== 'items') return [];
  return run.level.goal.items.filter((i) => run.itemsCleared[i] < run.itemsTotal[i]);
}

/** The per-move engine settings for a level run: helicopter targets, and whether seaweed grows. */
export function levelMoveOptions(run: LevelRun): MoveOptions {
  const seaweed = (run.level.items ?? []).reduce((n, r) => n + [...r].filter((ch) => ch === 'g').length, 0);
  // Seaweed grows after every miss, but never past three times what the level started with.
  const soap = (run.level.items ?? []).some((r) => r.includes('a'));
  return { goalTypes: goalTypesLeft(run), goalItems: goalItemsLeft(run), seaweedGrows: seaweed > 0, seaweedLimit: seaweed * 3, soapSlides: soap };
}

/** 0 stars without the goal; 1 for the goal, plus one for each star score reached. */
export function starsFor(level: LevelDef, score: number, met: boolean): number {
  if (!met) return 0;
  return 1 + (score >= level.stars[0] ? 1 : 0) + (score >= level.stars[1] ? 1 : 0);
}

// ---- loading levels.json --------------------------------------------------------------------

const isPieceType = (x: unknown): x is PieceType => (PIECE_TYPES as readonly unknown[]).includes(x);

/** Check levels.json and return the levels, or throw saying exactly what's wrong. */
export function parseLevels(data: unknown): LevelDef[] {
  if (!Array.isArray(data)) throw new Error('levels.json must be a list of levels');
  return data.map((raw, i) => {
    const where = `level #${i + 1}`;
    const fail = (msg: string): never => {
      throw new Error(`${where}: ${msg}`);
    };
    if (typeof raw !== 'object' || raw === null) fail('not an object');
    const l = raw as Record<string, unknown>;
    if (l.id !== i + 1) fail(`id should be ${i + 1}`);
    if (!Number.isInteger(l.moves) || (l.moves as number) < 1) fail('moves must be a positive whole number');
    if (l.shape !== undefined) {
      const shape = l.shape;
      if (!Array.isArray(shape) || shape.length < 3 || shape.length > 10) fail('shape must have 3–10 rows');
      const rows = shape as unknown[];
      const width = typeof rows[0] === 'string' ? rows[0].length : 0;
      if (width < 3 || width > 10) fail('shape rows must be 3–10 wide');
      if (!rows.every((r) => typeof r === 'string' && r.length === width && /^[.#]+$/.test(r))) {
        fail('shape rows must all be the same width, using only . and #');
      }
    }
    const pieces = l.pieces;
    if (typeof pieces === 'number') {
      if (!Number.isInteger(pieces) || pieces < 3 || pieces > PIECE_TYPES.length) fail('pieces must be 3–6');
    } else if (!Array.isArray(pieces) || pieces.length < 3 || !pieces.every(isPieceType)) {
      fail('pieces must be a number or a list of at least 3 piece names');
    }
    const goal = l.goal as Record<string, unknown> | undefined;
    if (!goal || (goal.type !== 'collect' && goal.type !== 'score' && goal.type !== 'items')) fail('goal.type must be "collect", "score" or "items"');
    const level = l as unknown as LevelDef;
    if (l.items !== undefined) {
      const { rows, cols } = levelShape(level);
      const grid = l.items;
      if (!Array.isArray(grid) || grid.length !== rows || !grid.every((r) => typeof r === 'string' && r.length === cols && [...r].every((ch) => ITEM_LETTERS.includes(ch)))) {
        fail(`items must be rows the size of the shape, using ${[...ITEM_LETTERS].join(' ')}`);
      }
      (grid as string[]).forEach((r, row) =>
        [...r].forEach((ch, col) => {
          if (ch !== '.' && level.shape && level.shape[row][col] === '#') fail(`items: (${row}, ${col}) is a blocked cell`);
        }),
      );
    }
    {
      const { rows, cols } = levelShape(level);
      const open = (r: number, c: number) => r >= 0 && r < rows && c >= 0 && c < cols && (!level.shape || level.shape[r][c] !== '#');
      if (l.jigsaw !== undefined) {
        const g = l.jigsaw;
        if (!Array.isArray(g) || g.length !== rows || !g.every((r) => typeof r === 'string' && r.length === cols && /^[.CWMDNB]+$/.test(r))) {
          fail('jigsaw must be rows the size of the shape, using . and piece letters C W M D N B');
        }
      }
      if (l.flow !== undefined && !['up', 'left', 'right'].includes(l.flow as string)) fail('flow must be "up", "left" or "right"');
      if (l.portals !== undefined) {
        const ps = l.portals as unknown;
        const okPair = (x: unknown) => Array.isArray(x) && x.length === 2 && x.every((v) => Number.isInteger(v));
        if (!Array.isArray(ps) || !ps.every((p) => Array.isArray(p) && p.length === 2 && p.every(okPair))) fail('portals must be [[row, col], [row, col]] pairs');
        for (const [[r1, c1], [r2, c2]] of ps as [[number, number], [number, number]][]) if (!open(r1, c1) || !open(r2, c2)) fail('portals must be on playable squares');
      }
      const grid = (l.items as string[] | undefined) ?? [];
      if (grid.some((r) => r.includes('r')) && !grid.some((r) => r.includes('R'))) fail('crabs need a rock pool (R)');
      if (grid.some((r) => r.includes('q')) !== !!l.pearls) fail('clams and pearls go together');
    }
    if (goal!.type === 'items') {
      const kinds = goal!.items;
      if (!Array.isArray(kinds) || kinds.length === 0 || !kinds.every((k) => (ITEM_KINDS as readonly unknown[]).includes(k))) {
        fail(`an items goal needs a list of ${ITEM_KINDS.join(', ')}`);
      }
      const placed = levelItems(level);
      for (const k of kinds as ItemKind[]) {
        const n =
          k === 'crate' ? placed?.crates?.length
          : k === 'bubble' ? placed?.bubbles?.length
          : k === 'sand' ? placed?.sand?.length
          : k === 'seaweed' ? placed?.seaweed?.length
          : k === 'paint' ? (placed?.paintCans?.length ?? 0) + (placed?.painted?.length ?? 0)
          : k === 'coin' ? placed?.big?.filter((b) => b.item === 'chest').length
          : k === 'gold' ? placed?.big?.filter((b) => b.item === 'safe').length
          : k === 'suds' ? placed?.big?.filter((b) => b.item === 'soap').length
          : k === 'pearl' ? (level.pearls && placed?.big?.some((b) => b.item === 'clam') ? level.pearls : 0)
          : k === 'jigsaw' ? placed?.jigsaw?.length
          : GOAL_PIECE[k] ? placed?.big?.filter((b) => b.item === GOAL_PIECE[k]).length
          : level.toys;
        if (!n) fail(`the goal needs ${k} but the level has none`);
      }
    }
    if (goal!.type === 'collect') {
      const targets = goal!.targets;
      if (!Array.isArray(targets) || targets.length === 0) fail('a collect goal needs targets');
      for (const t of targets as Record<string, unknown>[]) {
        if (!isPieceType(t.piece)) fail(`unknown piece "${String(t.piece)}"`);
        if (!levelPieceTypes(level).includes(t.piece as PieceType)) fail(`goal piece "${String(t.piece)}" isn't on this board`);
        if (!Number.isInteger(t.count) || (t.count as number) < 1) fail('target counts must be positive whole numbers');
      }
    } else if (goal!.type === 'score' && (!Number.isInteger(goal!.score) || (goal!.score as number) < 1)) {
      fail('a score goal needs a positive score');
    }
    const stars = l.stars;
    if (!Array.isArray(stars) || stars.length !== 2 || !stars.every((s) => Number.isInteger(s))) {
      fail('stars must be [2nd-star score, 3rd-star score]');
    }
    const [s2, s3] = stars as number[];
    if (!(s2 < s3)) fail('the 3rd-star score must be higher than the 2nd');
    if (goal!.type === 'score' && !((goal!.score as number) < s2)) fail('star scores must be above the goal score');
    return level;
  });
}
