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
  crate?: undefined;
  toy?: undefined;
  seaweed?: undefined;
  paintCan?: undefined;
  /** Inside a soap bubble: can't be swapped, matched or moved until a hit pops the bubble. */
  bubble?: boolean;
}

/** Boosters have no color (Township-style): they never match, they fire. */
export interface BoosterPiece {
  id: number;
  type?: undefined;
  crate?: undefined;
  bubble?: undefined;
  toy?: undefined;
  seaweed?: undefined;
  paintCan?: undefined;
  booster: BoosterKind;
  /** Rockets only: which way they fly. */
  orientation?: Orientation;
}

/** A toy crate filling a cell: never matches, never moves; each hit knocks off one layer. */
export interface CratePiece {
  id: number;
  type?: undefined;
  booster?: undefined;
  bubble?: undefined;
  toy?: undefined;
  seaweed?: undefined;
  paintCan?: undefined;
  /** Layers left (1 cardboard, 2 wood, 3 wood with rope). */
  crate: number;
}

/** A lost toy boat: falls and swaps like a piece but never matches. Collected at the bottom. */
export interface ToyPiece {
  id: number;
  type?: undefined;
  booster?: undefined;
  bubble?: undefined;
  crate?: undefined;
  seaweed?: undefined;
  paintCan?: undefined;
  toy: true;
}

/** Seaweed: solid like a crate (one hit clears it), and it grows after a move that misses it. */
export interface SeaweedPiece {
  id: number;
  type?: undefined;
  booster?: undefined;
  bubble?: undefined;
  crate?: undefined;
  toy?: undefined;
  seaweed: true;
  paintCan?: undefined;
}

/** A paint can: solid like a crate; one hit bursts it and paints its whole row and column. */
export interface PaintCanPiece {
  id: number;
  type?: undefined;
  booster?: undefined;
  bubble?: undefined;
  crate?: undefined;
  toy?: undefined;
  seaweed?: undefined;
  paintCan: true;
}

export type Piece = ColorPiece | BoosterPiece | CratePiece | ToyPiece | SeaweedPiece | PaintCanPiece;

/**
 * Items on the board (special-item levels): what a hit can knock, pop or wash. `paint` is a
 * square getting painted; `paintCan` is a paint can bursting.
 */
export type ItemKind = 'crate' | 'bubble' | 'sand' | 'toy' | 'seaweed' | 'paint' | 'paintCan';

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
  /** Sand under some cells (item levels only): washed away by a match or blast on top. */
  sand?: boolean[][];
  /**
   * Paint levels: which squares are painted. Paint stays on its square (pieces fall over it)
   * and spreads to every square of a match or blast that touches it. Missing = no paint level.
   */
  paint?: boolean[][];
  /** Lost-toy levels: how many more toys may still drop in from the top. */
  toysToSpawn?: number;
}

/** Two cells the player is trying to swap. */
export interface Swap {
  a: Pos;
  b: Pos;
}
