import { cloneBoard, isFixed } from './board';
import { ENGINE_CONFIG } from './config';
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
      const piece = newRefillPiece(next, rng);
      next.cells[row][col] = piece;
      spawns.push({ piece, pos: { row, col }, fromRow: i - emptyRows.length });
    });
  }
  return { board: next, spawns };
}

/**
 * Drop and refill in one go. Boards without crates or bubbles use the classic column drop.
 * With them, crates and bubbled pieces are solid: pieces land on top, and the cells beneath
 * fill by pieces sliding in diagonally from the next column (see settleWithItems).
 */
export function dropAndRefill(board: Board, rng: Rng): { board: Board; falls: Fall[]; spawns: Spawn[] } {
  if (!board.cells.some((row) => row.some((p) => isFixed(p)))) {
    const dropped = applyGravity(board);
    const refilled = refill(dropped.board, rng);
    return { board: refilled.board, falls: dropped.falls, spawns: refilled.spawns };
  }
  return settleWithItems(board, rng);
}

/** True if the open cell can still be reached from the top of its column (no solid item above). */
function hasSky(board: Board, row: number, col: number): boolean {
  for (let r = row - 1; r >= 0; r--) {
    if (!board.playable[r][col]) continue; // holes: pieces fall straight past
    if (isFixed(board.cells[r][col])) return false;
  }
  return true;
}

/**
 * Settle a board with solid items, one step at a time until nothing moves:
 *  1. every movable piece falls straight down as far as it can (past holes, onto items);
 *  2. columns with open sky above get new pieces;
 *  3. an empty cell with no sky takes a piece sliding diagonally down from either side.
 * Each piece reports one Fall from where it started to where it ended up.
 */
export function settleWithItems(board: Board, rng: Rng): { board: Board; falls: Fall[]; spawns: Spawn[] } {
  const next = cloneBoard(board);
  const start = new Map<number, Pos>(); // piece id → where it was before this settle
  const spawned = new Map<number, { piece: Piece; col: number; order: number }>();
  const open = (r: number, c: number) => r >= 0 && r < next.rows && c >= 0 && c < next.cols && next.playable[r][c];
  const movable = (p: Piece | null) => !!p && !isFixed(p);

  for (let row = 0; row < next.rows; row++) {
    for (let col = 0; col < next.cols; col++) {
      const p = next.cells[row][col];
      if (p) start.set(p.id, { row, col });
    }
  }

  const fallStraight = (): boolean => {
    let moved = false;
    for (let col = 0; col < next.cols; col++) {
      for (let row = next.rows - 1; row >= 0; row--) {
        if (!open(row, col) || next.cells[row][col]) continue;
        // Find the nearest piece above, skipping holes, stopping at a solid item.
        for (let r = row - 1; r >= 0; r--) {
          if (!next.playable[r][col]) continue;
          const p = next.cells[r][col];
          if (!p) continue;
          if (!movable(p)) break;
          next.cells[row][col] = p;
          next.cells[r][col] = null;
          moved = true;
          break;
        }
      }
    }
    return moved;
  };

  const spawnInSky = (): boolean => {
    let made = false;
    for (let col = 0; col < next.cols; col++) {
      // The top-most open cell in the column, if it's empty and nothing solid sits above it.
      let top = -1;
      for (let r = 0; r < next.rows; r++) {
        if (next.playable[r][col]) {
          top = r;
          break;
        }
      }
      if (top < 0 || next.cells[top][col]) continue;
      const piece = newRefillPiece(next, rng);
      next.cells[top][col] = piece;
      spawned.set(piece.id, { piece, col, order: spawned.size });
      made = true;
    }
    return made;
  };

  const slideDiagonal = (): boolean => {
    for (let row = next.rows - 1; row >= 0; row--) {
      for (let col = 0; col < next.cols; col++) {
        if (!open(row, col) || next.cells[row][col] || hasSky(next, row, col)) continue;
        // Can anything still come straight down? Only if a movable piece sits above before a solid item.
        for (const dc of [-1, 1]) {
          const r = row - 1;
          const c = col + dc;
          if (!open(r, c)) continue;
          const p = next.cells[r][c];
          if (!movable(p)) continue;
          // Only a piece that is resting (can't fall straight itself) slides sideways.
          if (open(r + 1, c) && !next.cells[r + 1][c]) continue;
          next.cells[row][col] = p;
          next.cells[r][c] = null;
          return true;
        }
      }
    }
    return false;
  };

  for (let guard = 0; guard < 2000; guard++) {
    if (fallStraight()) continue;
    if (spawnInSky()) continue;
    if (slideDiagonal()) continue;
    break;
  }

  // Report where every piece ended up.
  const falls: Fall[] = [];
  const spawns: Spawn[] = [];
  const perCol = new Map<number, number>();
  for (let row = 0; row < next.rows; row++) {
    for (let col = 0; col < next.cols; col++) {
      const p = next.cells[row][col];
      if (!p) continue;
      const was = start.get(p.id);
      if (was && (was.row !== row || was.col !== col)) falls.push({ id: p.id, from: was, to: { row, col } });
      if (spawned.has(p.id)) perCol.set(col, (perCol.get(col) ?? 0) + 1);
    }
  }
  // New pieces drop in from above their final column, stacked in the order they ended up.
  const seen = new Map<number, number>();
  for (let row = 0; row < next.rows; row++) {
    for (let col = 0; col < next.cols; col++) {
      const p = next.cells[row][col];
      if (!p || !spawned.has(p.id)) continue;
      const i = seen.get(col) ?? 0;
      seen.set(col, i + 1);
      spawns.push({ piece: p, pos: { row, col }, fromRow: i - (perCol.get(col) ?? 0) });
    }
  }
  return { board: next, falls, spawns };
}

/**
 * A new piece for a refill slot: usually a random character; on lost-toy levels, now and
 * then a toy (at most two on the board at once, and only while the level has toys to send).
 */
export function newRefillPiece(board: Board, rng: Rng): Piece {
  if (board.toysToSpawn && board.toysToSpawn > 0 && rng() < ENGINE_CONFIG.toyChance) {
    const onBoard = board.cells.reduce((n, row) => n + row.filter((p) => p?.toy).length, 0);
    if (onBoard < 2) {
      board.toysToSpawn -= 1;
      return { id: board.nextId++, toy: true };
    }
  }
  return { id: board.nextId++, type: pick(rng, board.pieceTypes) };
}
