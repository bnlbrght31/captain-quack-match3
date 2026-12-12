/** The six Captain Quack characters that make up the board. */
export const PIECE_TYPES = ['captain', 'cow', 'mono', 'bigDino', 'ninaDino', 'bull'] as const;
export type PieceType = (typeof PIECE_TYPES)[number];

/** Boosters, strongest first (the order decides which one a match makes). */
export const BOOSTER_KINDS = ['rainbow', 'bomb', 'rocket', 'helicopter'] as const;
export type BoosterKind = (typeof BOOSTER_KINDS)[number];

export type Orientation = 'horizontal' | 'vertical';

/**
 * A piece on the board: one of the six characters, or a booster. `id` is stable for the
 * piece's lifetime so the renderer can animate it.
 */
export interface ColorPiece {
  id: number;
  type: PieceType;
  booster?: undefined;
}

/** Boosters have no color (Township-style): they never match, they fire. */
export interface BoosterPiece {
  id: number;
  type?: undefined;
  booster: BoosterKind;
  /** Rockets only: which way they fly. */
  orientation?: Orientation;
}

export type Piece = ColorPiece | BoosterPiece;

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
