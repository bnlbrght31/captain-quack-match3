import { cloneBoard, isFixed, playablePositions } from './board';
import { ENGINE_CONFIG } from './config';
import { fillFairBoard, isFairBoard } from './generate';
import { shuffleInPlace, type Rng } from './rng';
import type { Board, Piece } from './types';

export interface ShuffleResult {
  board: Board;
  /**
   * 'rearranged': the same pieces (same ids) moved to new cells.
   * 'regenerated': no fair arrangement of those pieces was found, so the board got new pieces.
   */
  method: 'rearranged' | 'regenerated';
}

/**
 * Mix up the board until it has no matches and at least one valid move.
 * Used when the player has no move left (the "Shuffling!" banner).
 */
export function shuffleBoard(
  board: Board,
  rng: Rng,
  maxAttempts: number = ENGINE_CONFIG.maxShuffleAttempts,
): ShuffleResult {
  // Crates and bubbled pieces never move.
  const positions = playablePositions(board).filter((p) => board.cells[p.row][p.col] !== null && !isFixed(board.cells[p.row][p.col]));
  const pieces: Piece[] = positions.map((p) => board.cells[p.row][p.col]!);

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    shuffleInPlace(rng, pieces);
    const candidate = cloneBoard(board);
    positions.forEach((p, i) => {
      candidate.cells[p.row][p.col] = { ...pieces[i] };
    });
    if (isFairBoard(candidate)) return { board: candidate, method: 'rearranged' };
  }

  // These pieces can't make a fair board (e.g. too few of any one kind): deal a fresh one.
  const emptied = cloneBoard(board);
  for (const p of positions) emptied.cells[p.row][p.col] = null;
  return { board: fillFairBoard(emptied, rng), method: 'regenerated' };
}
