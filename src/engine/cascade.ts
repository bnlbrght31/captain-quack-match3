import { chargeCannons, hitItem, paintSquare, placeJigsaw, runBlast, touchesPaint, washSand, type Activation, type BlastOptions, type ClearedPiece, type FireEvent, type ItemHit } from './blast';
import { cloneBoard, isHittable } from './board';
import { fromFlow, toFlow } from './flow';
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
  rng?: Rng,
): { board: Board; cleared: ClearedPiece[]; created: CreatedBooster[]; hits: ItemHit[] } {
  const { board: next, cleared } = clearCells(board, matches.flatMap((m) => m.cells));
  const hits: ItemHit[] = [];
  for (const c of cleared) washSand(next, c.pos, hits);
  // Puzzle squares take only their own character's match.
  if (next.jigsaw) for (const group of matches) for (const pos of group.cells) placeJigsaw(next, pos, hits, group.type);
  chargeCannons(next, cleared);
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
  // Boosters go in first, so a crab or jellyfish moving into a cleared square can't be overwritten.
  const created: CreatedBooster[] = [];
  for (const group of matches) {
    const spec = boosterForGroup(group);
    if (!spec) continue;
    const pos = boosterCell(group, preferred);
    const piece: BoosterPiece = { id: next.nextId++, ...spec };
    next.cells[pos.row][pos.col] = piece;
    created.push({ piece, pos: { ...pos }, from: group.cells });
  }
  const hitCells = new Set<number>();
  for (const c of cleared) {
    for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
      const r = c.pos.row + dr;
      const col = c.pos.col + dc;
      if (r < 0 || r >= next.rows || col < 0 || col >= next.cols || hitCells.has(r * next.cols + col)) continue;
      if (isHittable(next.cells[r][col])) {
        hitCells.add(r * next.cols + col);
        const before = hits.length;
        hitItem(next, { row: r, col }, hits, 'match', rng);
        // A crab or jellyfish that moved isn't hit again this step.
        for (const h of hits.slice(before)) if (h.to) hitCells.add(h.to.row * next.cols + h.to.col);
      }
    }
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
    // Loaded cannons fire first, as their own step.
    const volley = fireCannons(current, rng, step);
    if (volley) {
      if (steps.length >= maxSteps) return { board: current, steps, points, hitStepLimit: true };
      steps.push(volley);
      points += volley.points;
      current = volley.board;
      continue;
    }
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
    const { board: afterClear, cleared, created, hits } = clearMatches(current, matches, preferred, rng);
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

/**
 * Cannons with nothing left to load fire their whole row and column (a cross), then they're gone.
 * Null when no cannon is ready.
 */
export function fireCannons(board: Board, rng: Rng, step: number, options: BlastOptions = {}): CascadeStep | null {
  const ready: Pos[] = [];
  for (let row = 0; row < board.rows; row++) {
    for (let col = 0; col < board.cols; col++) {
      const p = board.cells[row][col];
      if (p?.item === 'cannon' && (p.need ?? 0) <= 0) ready.push({ row, col });
    }
  }
  if (ready.length === 0) return null;
  const loaded = cloneBoard(board);
  const fired: ItemHit[] = ready.map((pos) => ({ pos, item: 'cannon', left: 0 }));
  for (const pos of ready) loaded.cells[pos.row][pos.col] = null;
  const blast = runBlast(loaded, ready.map((origin) => ({ kind: 'cross', origin })), [], rng, options);
  const { board: afterRefill, falls, spawns } = dropAndRefill(blast.board, rng);
  const hits = [...fired, ...blast.hits];
  return {
    step,
    multiplier: cascadeMultiplier(step),
    matches: [],
    created: [],
    conversions: [],
    fires: blast.waves,
    cleared: blast.cleared,
    hits,
    points: pointsForClear(blast.cleared.length + blast.hits.length, step),
    falls,
    spawns,
    board: afterRefill,
  };
}

/**
 * Lost toys (and coconuts and pearls) sitting in the bottom open cell of their column, the edge
 * the current flows to, are taken off the board (collected). A whirlpool there pulls them on instead.
 */
export function collectToys(board: Board): { board: Board; hits: ItemHit[] } {
  if (board.flow && board.flow !== 'down') {
    const flow = board.flow;
    const turned = collectToys(toFlow(board, flow));
    if (turned.hits.length === 0) return { board, hits: [] };
    const back = (p: Pos) => fromFlow(p, flow, board.rows, board.cols);
    return { board: { ...toFlow(turned.board, flow, true), flow }, hits: turned.hits.map((h) => ({ ...h, pos: back(h.pos) })) };
  }
  let next: Board | null = null;
  const hits: ItemHit[] = [];
  for (let col = 0; col < board.cols; col++) {
    for (let row = board.rows - 1; row >= 0; row--) {
      if (!board.playable[row][col]) continue;
      const p = board.cells[row][col];
      const whirlpool = board.portals?.some((w) => w.from.row === row && w.from.col === col);
      if (p?.toy && !whirlpool) {
        next ??= cloneBoard(board);
        next.cells[row][col] = null;
        hits.push({ pos: { row, col }, item: p.look ?? 'toy', left: 0 });
      }
      break; // only the bottom open cell counts
    }
  }
  return { board: next ?? board, hits };
}
