/** The six Captain Quack characters that make up the board. */
export const PIECE_TYPES = ['captain', 'cow', 'mono', 'bigDino', 'ninaDino', 'bull'] as const;
export type PieceType = (typeof PIECE_TYPES)[number];

/** A piece on the board. `id` is stable for the piece's lifetime so the renderer can animate it. */
export interface Piece {
  id: number;
  type: PieceType;
}

/** A board coordinate. Row 0 is the top row; col 0 is the left column. */
export interface Pos {
  row: number;
  col: number;
}

/**
 * The board. Engine functions never mutate a Board they're given; they return a new one.
 *
 * - `playable[r][c]` is false for blocked cells (holes in a shaped board). Blocked cells
 *   never hold a piece, and pieces fall straight past them.
 * - `cells[r][c]` is the piece in that cell, or null if it's empty (or blocked).
 * - `pieceTypes` is the set of pieces this board refills with. Easier levels can use fewer.
 * - `nextId` is the id the next new piece will get.
 */
export interface Board {
  rows: number;
  cols: number;
  playable: boolean[][];
  cells: (Piece | null)[][];
  pieceTypes: PieceType[];
  nextId: number;
}

/** Two cells the player is trying to swap. */
export interface Swap {
  a: Pos;
  b: Pos;
}
