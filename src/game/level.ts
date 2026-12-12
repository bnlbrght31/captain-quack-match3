// Levels: a goal, a move limit and star targets, read from levels.json. Pure functions over
// plain data, so every rule here is unit-tested.
import {
  createBoard,
  createItemBoard,
  PIECE_TYPES,
  type BoardItems,
  type GameState,
  type ItemKind,
  type MoveOptions,
  type MoveResult,
  type PieceType,
  type Pos,
  type Rng,
} from '../engine';

/** Items a level's goal can ask for (`paint`: paint every square that can hold a piece). */
export const ITEM_KINDS: readonly ItemKind[] = ['crate', 'bubble', 'sand', 'toy', 'seaweed', 'paint'];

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

const noItems = (): Record<ItemKind, number> => ({ crate: 0, bubble: 0, sand: 0, toy: 0, seaweed: 0, paint: 0, paintCan: 0 });

/** The items a level's grid places. */
export function levelItems(level: LevelDef): BoardItems | null {
  if (!level.items) return null;
  const items: Required<BoardItems> = { crates: [], bubbles: [], sand: [], toys: [], seaweed: [], paintCans: [], painted: [], toysToSpawn: 0 };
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
    }),
  );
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
  if (board.paint) {
    // Every square that can hold a piece needs paint; some may start painted.
    itemsTotal.paint = board.playable.flat().filter(Boolean).length;
    itemsCleared.paint = board.paint.flat().filter(Boolean).length;
  }
  return { level, state: { board, score: 0, movesMade: 0 }, movesLeft: level.moves, collected: {}, itemsTotal, itemsCleared };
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
  // Seaweed that grew is more seaweed to clear.
  const itemsTotal = result.grew ? { ...run.itemsTotal, seaweed: run.itemsTotal.seaweed + 1 } : run.itemsTotal;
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
  return { goalTypes: goalTypesLeft(run), goalItems: goalItemsLeft(run), seaweedGrows: seaweed > 0, seaweedLimit: seaweed * 3 };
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
      if (!Array.isArray(grid) || grid.length !== rows || !grid.every((r) => typeof r === 'string' && r.length === cols && /^[.123bsBtgpP]+$/.test(r))) {
        fail('items must be rows the size of the shape, using . 1 2 3 b s B t g p P');
      }
      (grid as string[]).forEach((r, row) =>
        [...r].forEach((ch, col) => {
          if (ch !== '.' && level.shape && level.shape[row][col] === '#') fail(`items: (${row}, ${col}) is a blocked cell`);
        }),
      );
    }
    if (goal!.type === 'items') {
      const kinds = goal!.items;
      if (!Array.isArray(kinds) || kinds.length === 0 || !kinds.every((k) => (ITEM_KINDS as readonly unknown[]).includes(k))) {
        fail('an items goal needs a list of crate, bubble, sand, toy, seaweed or paint');
      }
      const placed = levelItems(level);
      for (const k of kinds as ItemKind[]) {
        const n =
          k === 'crate' ? placed?.crates?.length
          : k === 'bubble' ? placed?.bubbles?.length
          : k === 'sand' ? placed?.sand?.length
          : k === 'seaweed' ? placed?.seaweed?.length
          : k === 'paint' ? (placed?.paintCans?.length ?? 0) + (placed?.painted?.length ?? 0)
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
