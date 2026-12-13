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
  item?: undefined;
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
  item?: undefined;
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
  item?: undefined;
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
  item?: undefined;
  toy: true;
  /** What it looks like (and which goal it counts for): a toy boat unless set. */
  look?: 'coconut' | 'pearl';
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
  item?: undefined;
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
  item?: undefined;
}

/** The newer solid items (seas 7 and up). See docs/plans/2026-12-12-seas-76-300.md. */
export const BIG_ITEMS = ['chest', 'castle', 'safe', 'trunk', 'gift', 'pinata', 'palm', 'cannon', 'crab', 'jelly', 'soap', 'clam'] as const;
export type BigItem = (typeof BIG_ITEMS)[number];

/** What's inside a gift box or a piñata. */
export type Prize = { booster: BoosterKind; orientation?: Orientation } | { crate: number };

/**
 * A solid item (never falls, swaps or shuffles):
 * - chest: every hit pops a coin (`hp` coins left)
 * - castle, trunk: only booster blasts hurt it (`hp` layers)
 * - safe: `locked` until a blast opens it, then every hit pops a gold bar (`hp` left)
 * - gift: one hit opens it into its `prize`; pinata: `hp` hits, the last leaves its `prize`
 * - palm: one hit drops its coconut (a falling piece, collected at the bottom)
 * - cannon: can't be hurt; fires once `need` more `ammo` pieces have been cleared
 * - crab: each hit walks it one square toward the nearest rock pool (`dock`); home = collected
 * - jelly: `hp` hits; each one makes it drift to a random spot
 * - soap: `hp` hits; slides (leaving suds) after a move that misses it
 * - clam: can't be hurt; feeds the square below it, now and then with a pearl
 */
export interface ItemPiece {
  id: number;
  type?: undefined;
  booster?: undefined;
  bubble?: undefined;
  crate?: undefined;
  toy?: undefined;
  seaweed?: undefined;
  paintCan?: undefined;
  item: BigItem;
  hp: number;
  locked?: boolean;
  prize?: Prize;
  ammo?: PieceType;
  need?: number;
}

export type Piece = ColorPiece | BoosterPiece | CratePiece | ToyPiece | SeaweedPiece | PaintCanPiece | ItemPiece;

/**
 * Items on the board (special-item levels): what a hit can knock, pop or wash. `paint` is a
 * square getting painted; `paintCan` is a paint can bursting.
 */
export type ItemKind =
  | 'crate' | 'bubble' | 'sand' | 'toy' | 'seaweed' | 'paint' | 'paintCan'
  // seas 7 and up (goals)
  | 'coin' | 'castle' | 'gold' | 'trunk' | 'gift' | 'pinata' | 'coconut' | 'cannon' | 'crab' | 'jelly' | 'soap' | 'suds' | 'pearl' | 'jigsaw'
  // seas 7 and up (steps along the way, never goals)
  | 'safe' | 'leaves' | 'crabStep';

/** Every item kind, for counting. */
export const ALL_ITEM_KINDS: readonly ItemKind[] = [
  'crate', 'bubble', 'sand', 'toy', 'seaweed', 'paint', 'paintCan',
  'coin', 'castle', 'gold', 'trunk', 'gift', 'pinata', 'coconut', 'cannon', 'crab', 'jelly', 'soap', 'suds', 'pearl', 'jigsaw',
  'safe', 'leaves', 'crabStep',
];

/** Which way pieces fall (`down` unless a level's current says otherwise). */
export type Flow = 'down' | 'up' | 'left' | 'right';

/** A linked whirlpool: a piece resting in `from` is pulled through and comes out at `to`. */
export interface Portal {
  from: Pos;
  to: Pos;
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
  /** Sand under some cells (item levels only): washed away by a match or blast on top. */
  sand?: boolean[][];
  /**
   * Paint levels: which squares are painted. Paint stays on its square (pieces fall over it)
   * and spreads to every square of a match or blast that touches it. Missing = no paint level.
   */
  paint?: boolean[][];
  /** Lost-toy levels: how many more toys may still drop in from the top. */
  toysToSpawn?: number;
  /** Soap levels: suds left behind by sliding soap (washed away like sand). */
  suds?: boolean[][];
  /** Crab levels: the rock pools crabs walk home to. */
  dock?: boolean[][];
  /** Puzzle levels: the character whose match places the puzzle piece on each square. */
  jigsaw?: (PieceType | null)[][];
  /** Current levels: which way pieces fall. Missing = down. */
  flow?: Flow;
  /** Whirlpool levels. */
  portals?: Portal[];
  /** Clam levels: how many more pearls the clams may still drop. */
  pearlsToSpawn?: number;
}

/** Two cells the player is trying to swap. */
export interface Swap {
  a: Pos;
  b: Pos;
}
