import { hitItem, paintSquare, runBlast, touchesPaint, washSand, type Activation, type BlastOptions, type ClearedPiece, type FireEvent, type ItemHit } from './blast';
import { cloneBoard } from './board';
import { boosterCell, boosterForGroup } from './boosters';
import type { Conversion } from './combos';
import { cascadeMultiplier, ENGINE_CONFIG, pointsForClear } from './config';
import { dropAndRefill, type Fall, type Spawn } from './gravity';
import { findMatches, type MatchGroup } from './match';
import type { Rng } from './rng';
import type { Board, BoosterPiece, Pos } from './types';

/** A booster made by a match: the group's pieces gather into `pos` and become `piece`. */
export interface CreatedBooster {
  piece: BoosterPiece;
  pos: Pos;
  from: Pos[];
}

/**
 * One round of clear → fall → refill. A step is either matches clearing (and maybe making
 * boosters) or boosters firing (`fires`, in waves). Step 1 is the player's own move.
 */
export interface CascadeStep {
  step: number;
  multiplier: number;
  matches: MatchGroup[];
  created: CreatedBooster[];
  /** Rainbow combos: pieces turned into boosters before they all fire. */
  conversions: Conversion[];
  fires: FireEvent[][];
  cleared: ClearedPiece[];
  /** Items hit this step: crate layers knocked off, bubbles popped, sand washed away, squares painted. */
  hits: ItemHit[];
  points: number;
  falls: Fall[];
  spawns: Spawn[];
  /** The board after this step's refill. */
  board: Board;
}

export interface CascadeResult {
  board: Board;
  steps: CascadeStep[];
  points: number;
  /** True if the safety limit stopped the cascade before the board settled. */
  hitStepLimit: boolean;
}

export interface CascadeOptions {
  maxSteps?: number;
  /** The cells the player just swapped: a booster made by step 1 goes where the piece landed. */
  swapped?: Pos[];
  /** The number of the first step (2 when a blast already used step 1). */
  startStep?: number;
}

/** Remove the pieces at the given cells. Duplicate or empty cells are ignored. */
export function clearCells(board: Board, cells: Pos[]): { board: Board; cleared: ClearedPiece[] } {
  const next = cloneBoard(board);
  const cleared: ClearedPiece[] = [];
  for (const pos of cells) {
    const piece = next.cells[pos.row][pos.col];
    if (!piece) continue;
    cleared.push({ piece, pos: { ...pos } });
    next.cells[pos.row][pos.col] = null;
  }
  return { board: next, cleared };
}

/**
 * Clear matches, leaving a booster behind for every match bigger than 3. Each match also
 * washes the sand under it, paints all its squares if any of them is painted, and hits every
 * crate, bubble, seaweed or paint can next to it (once per step).
 */
export function clearMatches(
  board: Board,
  matches: MatchGroup[],
  preferred: Pos[] = [],
): { board: Board; cleared: ClearedPiece[]; created: CreatedBooster[]; hits: ItemHit[] } {
  const { board: next, cleared } = clearCells(board, matches.flatMap((m) => m.cells));
  const hits: ItemHit[] = [];
  for (const c of cleared) washSand(next, c.pos, hits);
  if (next.paint) {
    // Paint spreads through a whole match; matches sharing a square pass it along too.
    const painted = new Set<MatchGroup>();
    for (let spread = true; spread; ) {
      spread = false;
      for (const group of matches) {
        if (painted.has(group) || !touchesPaint(next, group.cells)) continue;
        painted.add(group);
        for (const pos of group.cells) paintSquare(next, pos, hits);
        spread = true;
      }
    }
  }
  const hitCells = new Set<number>();
  for (const c of cleared) {
    for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
      const r = c.pos.row + dr;
      const col = c.pos.col + dc;
      if (r < 0 || r >= next.rows || col < 0 || col >= next.cols || hitCells.has(r * next.cols + col)) continue;
      const p = next.cells[r][col];
      if (p && (p.crate !== undefined || p.bubble || p.seaweed || p.paintCan)) {
        hitCells.add(r * next.cols + col);
        hitItem(next, { row: r, col }, hits);
      }
    }
  }
  const created: CreatedBooster[] = [];
  for (const group of matches) {
    const spec = boosterForGroup(group);
    if (!spec) continue;
    const pos = boosterCell(group, preferred);
    const piece: BoosterPiece = { id: next.nextId++, ...spec };
    next.cells[pos.row][pos.col] = piece;
    created.push({ piece, pos: { ...pos }, from: group.cells });
  }
  return { board: next, cleared, created, hits };
}

/**
 * Keep clearing matches, dropping pieces and refilling until the board has no matches.
 * Each step raises the score multiplier.
 */
export function resolveCascades(board: Board, rng: Rng, options: CascadeOptions = {}): CascadeResult {
  const maxSteps = options.maxSteps ?? ENGINE_CONFIG.maxCascadeSteps;
  const startStep = options.startStep ?? 1;
  let current = board;
  const steps: CascadeStep[] = [];
  let points = 0;

  for (let step = startStep; ; step++) {
    // Lost toys that reached the bottom are collected first: their cells refill, then go on.
    const toys = collectToys(current);
    if (toys.hits.length > 0) {
      if (steps.length >= maxSteps) return { board: current, steps, points, hitStepLimit: true };
      const { board: afterRefill, falls, spawns } = dropAndRefill(toys.board, rng);
      const toyPoints = toys.hits.length * ENGINE_CONFIG.pointsPerToy;
      steps.push({ step, multiplier: 1, matches: [], created: [], conversions: [], fires: [], cleared: [], hits: toys.hits, points: toyPoints, falls, spawns, board: afterRefill });
      points += toyPoints;
      current = afterRefill;
      continue;
    }
    const matches = findMatches(current);
    if (matches.length === 0) return { board: current, steps, points, hitStepLimit: false };
    if (steps.length >= maxSteps) return { board: current, steps, points, hitStepLimit: true };

    const preferred = step === startStep ? (options.swapped ?? []) : [];
    const { board: afterClear, cleared, created, hits } = clearMatches(current, matches, preferred);
    const { board: afterRefill, falls, spawns } = dropAndRefill(afterClear, rng);
    const stepPoints = pointsForClear(cleared.length + hits.length, step);

    steps.push({
      step,
      multiplier: cascadeMultiplier(step),
      matches,
      created,
      conversions: [],
      fires: [],
      cleared,
      hits,
      points: stepPoints,
      falls,
      spawns,
      board: afterRefill,
    });
    points += stepPoints;
    current = afterRefill;
  }
}

/** Fire boosters as step 1 of a move: blast, fall, refill. Cascades follow from step 2. */
export function blastStep(
  board: Board,
  activations: Activation[],
  consumed: Pos[],
  rng: Rng,
  options: BlastOptions = {},
  conversions: Conversion[] = [],
): CascadeStep {
  const blast = runBlast(board, activations, consumed, rng, options);
  const { board: afterRefill, falls, spawns } = dropAndRefill(blast.board, rng);
  return {
    step: 1,
    multiplier: cascadeMultiplier(1),
    matches: [],
    created: [],
    conversions,
    fires: blast.waves,
    cleared: blast.cleared,
    hits: blast.hits,
    points: pointsForClear(blast.cleared.length + blast.hits.length, 1),
    falls,
    spawns,
    board: afterRefill,
  };
}

/** Lost toys sitting in the bottom open cell of their column: taken off the board (collected). */
export function collectToys(board: Board): { board: Board; hits: ItemHit[] } {
  let next: Board | null = null;
  const hits: ItemHit[] = [];
  for (let col = 0; col < board.cols; col++) {
    for (let row = board.rows - 1; row >= 0; row--) {
      if (!board.playable[row][col]) continue;
      if (board.cells[row][col]?.toy) {
        next ??= cloneBoard(board);
        next.cells[row][col] = null;
        hits.push({ pos: { row, col }, item: 'toy', left: 0 });
      }
      break; // only the bottom open cell counts
    }
  }
  return { board: next ?? board, hits };
}
