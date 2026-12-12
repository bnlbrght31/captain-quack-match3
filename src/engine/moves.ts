import { cloneBoard, getPiece, isBooster, isFixed, playablePositions, samePos } from './board';
import { findMatches } from './match';
import { pick, type Rng } from './rng';
import type { Board, Pos, Swap } from './types';

export function areAdjacent(a: Pos, b: Pos): boolean {
  return Math.abs(a.row - b.row) + Math.abs(a.col - b.col) === 1;
}

/** Swap the pieces in two cells, no questions asked. Returns a new board. */
export function swapPieces(board: Board, a: Pos, b: Pos): Board {
  const next = cloneBoard(board);
  const tmp = next.cells[a.row][a.col];
  next.cells[a.row][a.col] = next.cells[b.row][b.col];
  next.cells[b.row][b.col] = tmp;
  return next;
}

export type SwapRejection = 'not-adjacent' | 'no-piece' | 'no-match' | 'fixed';

/**
 * Why a swap isn't allowed, or null if it is: adjacent, two pieces, and it either makes a
 * match, moves a booster (swapping a booster always fires it) or moves a lost toy.
 */
export function checkSwap(board: Board, a: Pos, b: Pos): SwapRejection | null {
  if (!areAdjacent(a, b)) return 'not-adjacent';
  const pa = getPiece(board, a);
  const pb = getPiece(board, b);
  if (!pa || !pb) return 'no-piece';
  if (isFixed(pa) || isFixed(pb)) return 'fixed';
  if (pa.booster || pb.booster) return null;
  // A lost toy can be steered: it swaps with any neighbor, match or not (it still uses a move).
  if (pa.toy || pb.toy) return null;
  const swapped = swapPieces(board, a, b);
  const makesMatch = findMatches(swapped).some((g) =>
    g.cells.some((p) => samePos(p, a) || samePos(p, b)),
  );
  return makesMatch ? null : 'no-match';
}

export function isValidSwap(board: Board, a: Pos, b: Pos): boolean {
  return checkSwap(board, a, b) === null;
}

/** Each candidate swap once: every cell with its right and down neighbor. */
function* candidateSwaps(board: Board): Generator<Swap> {
  for (let row = 0; row < board.rows; row++) {
    for (let col = 0; col < board.cols; col++) {
      const a = { row, col };
      if (col + 1 < board.cols) yield { a, b: { row, col: col + 1 } };
      if (row + 1 < board.rows) yield { a, b: { row: row + 1, col } };
    }
  }
}

/** Every swap that would make a match. */
export function findValidMoves(board: Board): Swap[] {
  const moves: Swap[] = [];
  for (const s of candidateSwaps(board)) {
    if (isValidSwap(board, s.a, s.b)) moves.push(s);
  }
  return moves;
}

/** True if the player can do anything: a booster can always be tapped, or a swap makes a match. */
export function hasValidMove(board: Board): boolean {
  if (playablePositions(board).some((p) => isBooster(board.cells[p.row][p.col]))) return true;
  for (const s of candidateSwaps(board)) {
    if (isValidSwap(board, s.a, s.b)) return true;
  }
  return false;
}

/** A move to show as a hint (random if an rng is given), or null if there's none. */
export function findHint(board: Board, rng?: Rng): Swap | null {
  const moves = findValidMoves(board);
  if (moves.length === 0) return null;
  return rng ? pick(rng, moves) : moves[0];
}
