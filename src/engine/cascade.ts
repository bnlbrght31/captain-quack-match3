import { runBlast, type Activation, type BlastOptions, type ClearedPiece, type FireEvent } from './blast';
import { cloneBoard } from './board';
import { boosterCell, boosterForGroup } from './boosters';
import type { Conversion } from './combos';
import { cascadeMultiplier, ENGINE_CONFIG, pointsForClear } from './config';
import { applyGravity, refill, type Fall, type Spawn } from './gravity';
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

/** Clear matches, leaving a booster behind for every match bigger than 3. */
export function clearMatches(
  board: Board,
  matches: MatchGroup[],
  preferred: Pos[] = [],
): { board: Board; cleared: ClearedPiece[]; created: CreatedBooster[] } {
  const { board: next, cleared } = clearCells(board, matches.flatMap((m) => m.cells));
  const created: CreatedBooster[] = [];
  for (const group of matches) {
    const spec = boosterForGroup(group);
    if (!spec) continue;
    const pos = boosterCell(group, preferred);
    const piece: BoosterPiece = { id: next.nextId++, ...spec };
    next.cells[pos.row][pos.col] = piece;
    created.push({ piece, pos: { ...pos }, from: group.cells });
  }
  return { board: next, cleared, created };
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
    const matches = findMatches(current);
    if (matches.length === 0) return { board: current, steps, points, hitStepLimit: false };
    if (steps.length >= maxSteps) return { board: current, steps, points, hitStepLimit: true };

    const preferred = step === startStep ? (options.swapped ?? []) : [];
    const { board: afterClear, cleared, created } = clearMatches(current, matches, preferred);
    const { board: afterFall, falls } = applyGravity(afterClear);
    const { board: afterRefill, spawns } = refill(afterFall, rng);
    const stepPoints = pointsForClear(cleared.length, step);

    steps.push({
      step,
      multiplier: cascadeMultiplier(step),
      matches,
      created,
      conversions: [],
      fires: [],
      cleared,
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
  const { board: afterFall, falls } = applyGravity(blast.board);
  const { board: afterRefill, spawns } = refill(afterFall, rng);
  return {
    step: 1,
    multiplier: cascadeMultiplier(1),
    matches: [],
    created: [],
    conversions,
    fires: blast.waves,
    cleared: blast.cleared,
    points: pointsForClear(blast.cleared.length, 1),
    falls,
    spawns,
    board: afterRefill,
  };
}
