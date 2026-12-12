import { resolveCascades, type CascadeStep } from './cascade';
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

export function newGame(rng: Rng, options: NewBoardOptions = {}): GameState {
  return { board: createBoard(rng, options), score: 0, movesMade: 0 };
}

export type MoveResult =
  | {
      accepted: false;
      reason: SwapRejection;
      /** Unchanged. A rejected swap snaps back and doesn't use a move. */
      state: GameState;
    }
  | {
      accepted: true;
      state: GameState;
      /** The board right after the swap, before anything clears. */
      swapped: Board;
      steps: CascadeStep[];
      points: number;
      /** Set when the settled board had no valid move and got shuffled. */
      shuffle: ShuffleResult | null;
    };

/**
 * Play one move: swap, resolve every cascade, and shuffle if the player is left with no move.
 * The result carries every intermediate step so the renderer can animate them in order.
 */
export function makeMove(state: GameState, a: Pos, b: Pos, rng: Rng): MoveResult {
  const reason = checkSwap(state.board, a, b);
  if (reason) return { accepted: false, reason, state };

  const swapped = swapPieces(state.board, a, b);
  const cascade = resolveCascades(swapped, rng);
  let board = cascade.board;
  let shuffle: ShuffleResult | null = null;
  if (cascade.hitStepLimit || !hasValidMove(board)) {
    shuffle = shuffleBoard(board, rng);
    board = shuffle.board;
  }

  return {
    accepted: true,
    state: { board, score: state.score + cascade.points, movesMade: state.movesMade + 1 },
    swapped,
    steps: cascade.steps,
    points: cascade.points,
    shuffle,
  };
}
