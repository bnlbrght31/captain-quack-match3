import { activationFor, type BlastOptions } from './blast';
import { getPiece, isBooster } from './board';
import { blastStep, resolveCascades, type CascadeStep } from './cascade';
import { planCombo, type ComboKind } from './combos';
import { createBoard, type NewBoardOptions } from './generate';
import { checkSwap, hasValidMove, swapPieces, type SwapRejection } from './moves';
import type { Rng } from './rng';
import { shuffleBoard, type ShuffleResult } from './shuffle';
import type { Board, Pos } from './types';

export interface GameState {
  board: Board;
  score: number;
  movesMade: number;
}

/** Per-move settings from the level (helicopters fly to goal pieces first). */
export type MoveOptions = BlastOptions;

export function newGame(rng: Rng, options: NewBoardOptions = {}): GameState {
  return { board: createBoard(rng, options), score: 0, movesMade: 0 };
}

export type MoveResult =
  | {
      accepted: false;
      reason: SwapRejection | 'not-booster';
      /** Unchanged. A rejected move snaps back and doesn't use a move. */
      state: GameState;
    }
  | {
      accepted: true;
      state: GameState;
      /** The board right after the swap, before anything clears (unchanged for a tap). */
      swapped: Board;
      /** Set when two boosters were swapped together. */
      combo: ComboKind | null;
      steps: CascadeStep[];
      points: number;
      /** Set when the settled board had no valid move and got shuffled. */
      shuffle: ShuffleResult | null;
    };

/** Settle the board after step 1, shuffle if stuck, and build the result. */
function finish(
  state: GameState,
  swapped: Board,
  combo: ComboKind | null,
  first: CascadeStep | null,
  afterFirst: Board,
  rng: Rng,
  swappedCells: Pos[],
): MoveResult {
  const cascade = resolveCascades(afterFirst, rng, first ? { startStep: 2 } : { swapped: swappedCells });
  const steps = first ? [first, ...cascade.steps] : cascade.steps;
  const points = steps.reduce((sum, s) => sum + s.points, 0);
  let board = cascade.board;
  let shuffle: ShuffleResult | null = null;
  if (cascade.hitStepLimit || !hasValidMove(board)) {
    shuffle = shuffleBoard(board, rng);
    board = shuffle.board;
  }
  return {
    accepted: true,
    state: { board, score: state.score + points, movesMade: state.movesMade + 1 },
    swapped,
    combo,
    steps,
    points,
    shuffle,
  };
}

/**
 * Play one swap: plain swaps resolve matches; a booster swapped with a piece fires where it
 * lands (a rainbow clears every piece of that type); two boosters fire a combo. Every
 * cascade is resolved, and the board shuffles if the player is left with no move.
 */
export function makeMove(state: GameState, a: Pos, b: Pos, rng: Rng, options: MoveOptions = {}): MoveResult {
  const reason = checkSwap(state.board, a, b);
  if (reason) return { accepted: false, reason, state };

  const pa = getPiece(state.board, a)!;
  const pb = getPiece(state.board, b)!;
  const swapped = swapPieces(state.board, a, b);

  if (pa.booster && pb.booster) {
    // The moving booster (from a) lands on b: the combo is centered there.
    const plan = planCombo(swapped, b, a, pa, pb, rng);
    const first = blastStep(plan.board, plan.activations, plan.consumed, rng, options, plan.conversions);
    return finish(state, swapped, plan.combo, first, first.board, rng, []);
  }

  const booster = isBooster(pa) ? pa : isBooster(pb) ? pb : null;
  if (booster) {
    // The booster fires where it landed; a rainbow clears the type it was swapped with.
    const landed = booster === pa ? b : a;
    const other = booster === pa ? pb : pa;
    const act = activationFor(booster, landed, other.type ?? null);
    const first = blastStep(swapped, [act], [landed], rng, options);
    return finish(state, swapped, null, first, first.board, rng, []);
  }

  return finish(state, swapped, null, null, swapped, rng, [a, b]);
}

/** Tap a booster to fire it where it stands. Uses a move. */
export function tapBooster(state: GameState, pos: Pos, rng: Rng, options: MoveOptions = {}): MoveResult {
  const piece = getPiece(state.board, pos);
  if (!piece) return { accepted: false, reason: 'no-piece', state };
  if (!piece.booster) return { accepted: false, reason: 'not-booster', state };
  const first = blastStep(state.board, [activationFor(piece, pos)], [pos], rng, options);
  return finish(state, state.board, null, first, first.board, rng, []);
}
