import { cloneBoard } from './board';
import { cascadeMultiplier, ENGINE_CONFIG, pointsForClear } from './config';
import { applyGravity, refill, type Fall, type Spawn } from './gravity';
import { findMatches, type MatchGroup } from './match';
import type { Rng } from './rng';
import type { Board, Piece, Pos } from './types';

export interface ClearedPiece {
  piece: Piece;
  pos: Pos;
}

/** One round of clear → fall → refill. Step 1 is the player's own match; later steps are cascades. */
export interface CascadeStep {
  step: number;
  multiplier: number;
  matches: MatchGroup[];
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
 * Keep clearing matches, dropping pieces and refilling until the board has no matches.
 * Each step raises the score multiplier.
 */
export function resolveCascades(
  board: Board,
  rng: Rng,
  maxSteps: number = ENGINE_CONFIG.maxCascadeSteps,
): CascadeResult {
  let current = board;
  const steps: CascadeStep[] = [];
  let points = 0;

  for (let step = 1; ; step++) {
    const matches = findMatches(current);
    if (matches.length === 0) return { board: current, steps, points, hitStepLimit: false };
    if (step > maxSteps) return { board: current, steps, points, hitStepLimit: true };

    const { board: afterClear, cleared } = clearCells(current, matches.flatMap((m) => m.cells));
    const { board: afterFall, falls } = applyGravity(afterClear);
    const { board: afterRefill, spawns } = refill(afterFall, rng);
    const stepPoints = pointsForClear(cleared.length, step);

    steps.push({
      step,
      multiplier: cascadeMultiplier(step),
      matches,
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
