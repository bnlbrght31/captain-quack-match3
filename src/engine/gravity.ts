import { cloneBoard } from './board';
import { pick, type Rng } from './rng';
import type { Board, Piece, Pos } from './types';

export interface Fall {
  id: number;
  from: Pos;
  to: Pos;
}

/**
 * Drop pieces down to fill empty cells below them. Each column keeps its order.
 * Blocked cells are holes in the board: pieces fall straight past them.
 */
export function applyGravity(board: Board): { board: Board; falls: Fall[] } {
  const next = cloneBoard(board);
  const falls: Fall[] = [];

  for (let col = 0; col < next.cols; col++) {
    const slots: number[] = []; // playable rows, top to bottom
    for (let row = 0; row < next.rows; row++) if (next.playable[row][col]) slots.push(row);

    const pieces: { piece: Piece; row: number }[] = [];
    for (const row of slots) {
      const piece = next.cells[row][col];
      if (piece) pieces.push({ piece, row });
      next.cells[row][col] = null;
    }

    // Stack the pieces into the bottom-most slots, keeping their order.
    const offset = slots.length - pieces.length;
    pieces.forEach(({ piece, row: fromRow }, i) => {
      const toRow = slots[offset + i];
      next.cells[toRow][col] = piece;
      if (toRow !== fromRow) falls.push({ id: piece.id, from: { row: fromRow, col }, to: { row: toRow, col } });
    });
  }
  return { board: next, falls };
}

export interface Spawn {
  piece: Piece;
  pos: Pos;
  /**
   * The virtual row above the board the piece drops in from (-1 is just above the top),
   * so the renderer can stack new pieces above each column and drop them in together.
   */
  fromRow: number;
}

/** Fill every empty playable cell with a new random piece from the board's piece set. */
export function refill(board: Board, rng: Rng): { board: Board; spawns: Spawn[] } {
  const next = cloneBoard(board);
  const spawns: Spawn[] = [];

  for (let col = 0; col < next.cols; col++) {
    const emptyRows: number[] = [];
    for (let row = 0; row < next.rows; row++) {
      if (next.playable[row][col] && next.cells[row][col] === null) emptyRows.push(row);
    }
    emptyRows.forEach((row, i) => {
      const piece: Piece = { id: next.nextId++, type: pick(rng, next.pieceTypes) };
      next.cells[row][col] = piece;
      spawns.push({ piece, pos: { row, col }, fromRow: i - emptyRows.length });
    });
  }
  return { board: next, spawns };
}
