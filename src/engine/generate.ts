import { cloneBoard, emptyBoard, playablePositions, type BoardShape } from './board';
import { ENGINE_CONFIG } from './config';
import { findMatches } from './match';
import { hasValidMove } from './moves';
import { pick, type Rng } from './rng';
import type { BigItem, Board, Flow, ItemPiece, Piece, PieceType, Portal, Pos } from './types';

/** A fair board has no match sitting on it and at least one move the player can make. */
export function isFairBoard(board: Board): boolean {
  return findMatches(board).length === 0 && hasValidMove(board);
}

/** The type of the piece at pos, if pos is on the board and holds one. */
function typeAt(board: Board, row: number, col: number): PieceType | undefined {
  if (row < 0 || col < 0) return undefined;
  return board.cells[row][col]?.type;
}

/**
 * Fill every empty cell, top-left to bottom-right, avoiding any type that would complete
 * three in a row (with the two cells to its left or above it) or a 2×2 square.
 */
function fillAvoidingMatches(board: Board, rng: Rng): Board {
  const next = cloneBoard(board);
  for (const { row, col } of playablePositions(next)) {
    if (next.cells[row][col]) continue;
    const left = typeAt(next, row, col - 1);
    const above = typeAt(next, row - 1, col);
    const banned = new Set<PieceType>();
    if (left && left === typeAt(next, row, col - 2)) banned.add(left);
    if (above && above === typeAt(next, row - 2, col)) banned.add(above);
    if (left && left === above && left === typeAt(next, row - 1, col - 1)) banned.add(left); // 2×2
    const allowed = next.pieceTypes.filter((t) => !banned.has(t));
    const type = pick(rng, allowed.length > 0 ? allowed : next.pieceTypes);
    next.cells[row][col] = { id: next.nextId++, type };
  }
  return next;
}

/** Fill a board's empty cells until the result is fair. Throws if the shape can't be made fair. */
export function fillFairBoard(
  template: Board,
  rng: Rng,
  maxAttempts: number = ENGINE_CONFIG.maxGenerateAttempts,
): Board {
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const candidate = fillAvoidingMatches(template, rng);
    if (isFairBoard(candidate)) return candidate;
  }
  throw new Error(
    `Couldn't make a fair ${template.rows}×${template.cols} board in ${maxAttempts} attempts`,
  );
}

export interface NewBoardOptions {
  rows?: number;
  cols?: number;
  blocked?: Pos[];
  pieceTypes?: readonly PieceType[];
}

/** A new, full board with no matches and at least one valid move. */
export function createBoard(rng: Rng, options: NewBoardOptions = {}): Board {
  const shape: BoardShape = {
    rows: options.rows ?? ENGINE_CONFIG.defaultRows,
    cols: options.cols ?? ENGINE_CONFIG.defaultCols,
    blocked: options.blocked,
    pieceTypes: options.pieceTypes,
  };
  if (shape.pieceTypes && shape.pieceTypes.length < 2) {
    throw new Error('A board needs at least 2 piece types');
  }
  return fillFairBoard(emptyBoard(shape), rng);
}

/** Items to place on a new board (special-item levels). */
export interface BoardItems {
  crates?: { pos: Pos; layers: number }[];
  bubbles?: Pos[];
  sand?: Pos[];
  toys?: Pos[];
  seaweed?: Pos[];
  /** Paint levels: the paint cans, and squares painted from the start. Either makes it a paint board. */
  paintCans?: Pos[];
  painted?: Pos[];
  /** The newer solid items. Gifts, piñatas and cannons get their prize or ammo at random. */
  big?: { pos: Pos; item: BigItem; hp?: number }[];
  /** Crab levels: rock pools. Puzzle levels: the character each puzzle square needs. */
  dock?: Pos[];
  jigsaw?: { pos: Pos; type: PieceType }[];
  /** Current levels: which way pieces fall. Whirlpool levels: the linked whirlpools. */
  flow?: Flow;
  portals?: Portal[];
  /** Clam levels: pearls the clams will drop in all. */
  pearls?: number;
  /** Lost toys still to drop in from the top during the level. */
  toysToSpawn?: number;
}

/** Layers each newer item starts with. */
export const BIG_ITEM_HP: Record<BigItem, number> = {
  chest: 3, castle: 1, safe: 3, trunk: 2, gift: 1, pinata: 3, palm: 1, cannon: 1, crab: 1, jelly: 3, soap: 2, clam: 1,
};

/** How many pieces a cannon needs before it fires. */
export const CANNON_LOAD = 12;

/** A newer item, with its prize (gifts, piñatas) or ammo (cannons) picked at random. */
export function newBigItem(board: Board, item: BigItem, rng: Rng, hp = BIG_ITEM_HP[item]): Piece {
  const piece: ItemPiece = { id: board.nextId++, item, hp, ...(item === 'safe' && { locked: true }) };
  if (item === 'gift') {
    const roll = rng();
    piece.prize =
      roll < 0.15 ? { crate: 1 }
      : roll < 0.5 ? { booster: 'rocket', orientation: rng() < 0.5 ? 'horizontal' : 'vertical' }
      : roll < 0.8 ? { booster: 'helicopter' }
      : { booster: 'bomb' };
  }
  if (item === 'pinata') {
    const roll = rng();
    piece.prize = roll < 0.15 ? { booster: 'rainbow' } : roll < 0.55 ? { booster: 'bomb' } : { booster: 'rocket', orientation: rng() < 0.5 ? 'horizontal' : 'vertical' };
  }
  if (item === 'cannon') {
    piece.ammo = pick(rng, board.pieceTypes);
    piece.need = CANNON_LOAD;
  }
  return piece;
}

/**
 * A new board with items: crates placed first, the rest filled fairly, then the chosen
 * pieces wrapped in bubbles. Tries again until the board still has a move.
 */
export function createItemBoard(rng: Rng, options: NewBoardOptions, items: BoardItems): Board {
  for (let attempt = 0; attempt < ENGINE_CONFIG.maxGenerateAttempts; attempt++) {
    const template = emptyBoard({
      rows: options.rows ?? ENGINE_CONFIG.defaultRows,
      cols: options.cols ?? ENGINE_CONFIG.defaultCols,
      blocked: options.blocked,
      pieceTypes: options.pieceTypes,
    });
    for (const { pos, layers } of items.crates ?? []) template.cells[pos.row][pos.col] = { id: template.nextId++, crate: layers };
    for (const pos of items.toys ?? []) template.cells[pos.row][pos.col] = { id: template.nextId++, toy: true };
    for (const pos of items.seaweed ?? []) template.cells[pos.row][pos.col] = { id: template.nextId++, seaweed: true };
    for (const pos of items.paintCans ?? []) template.cells[pos.row][pos.col] = { id: template.nextId++, paintCan: true };
    for (const { pos, item, hp } of items.big ?? []) template.cells[pos.row][pos.col] = newBigItem(template, item, rng, hp);
    if (items.dock?.length) {
      template.dock = template.cells.map((row) => row.map(() => false));
      for (const p of items.dock) template.dock[p.row][p.col] = true;
    }
    if (items.jigsaw?.length) {
      template.jigsaw = template.cells.map((row) => row.map((): PieceType | null => null));
      for (const { pos, type } of items.jigsaw) template.jigsaw[pos.row][pos.col] = type;
    }
    if (items.big?.some((b) => b.item === 'soap')) template.suds = template.cells.map((row) => row.map(() => false));
    if (items.flow && items.flow !== 'down') template.flow = items.flow;
    if (items.portals?.length) template.portals = items.portals.map((p) => ({ from: { ...p.from }, to: { ...p.to } }));
    if (items.pearls) template.pearlsToSpawn = items.pearls;
    if (items.paintCans?.length || items.painted?.length) {
      template.paint = template.cells.map((row) => row.map(() => false));
      for (const p of items.painted ?? []) template.paint[p.row][p.col] = true;
    }
    if (items.toysToSpawn) template.toysToSpawn = items.toysToSpawn;
    if (items.sand?.length) {
      template.sand = template.cells.map((row) => row.map(() => false));
      for (const p of items.sand) template.sand[p.row][p.col] = true;
    }
    let board: Board;
    try {
      board = fillFairBoard(template, rng, 50);
    } catch {
      continue;
    }
    for (const p of items.bubbles ?? []) {
      const piece = board.cells[p.row][p.col];
      if (piece?.type) board.cells[p.row][p.col] = { ...piece, bubble: true };
    }
    if (isFairBoard(board)) return board;
  }
  throw new Error("Couldn't make a fair board with these items");
}
