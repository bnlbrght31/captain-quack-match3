import { cloneBoard, emptyBoard, playablePositions, type BoardShape } from './board';
import { ENGINE_CONFIG } from './config';
import { findMatches } from './match';
import { hasValidMove } from './moves';
import { pick, type Rng } from './rng';
import type { Board, PieceType, Pos } from './types';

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
  /** Lost toys still to drop in from the top during the level. */
  toysToSpawn?: number;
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
