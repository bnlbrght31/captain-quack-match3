// Shared helpers for engine unit tests.
import { parseBoard, playablePositions } from './board';
import { findMatches } from './match';
import type { Board, Pos } from './types';

/**
 * A rows×cols board with no matches (letter = (col + 2·row) mod 6), with some cells
 * overridden, e.g. `{ '3,3': '-', '3,4': '@' }`. Throws if an override makes a match.
 */
export function patternBoard(rows: number, cols: number, overrides: Record<string, string> = {}): Board {
  const letters = 'CWMDNB';
  const lines = Array.from({ length: rows }, (_, r) =>
    Array.from({ length: cols }, (_, c) => overrides[`${r},${c}`] ?? letters[(c + 2 * r) % 6]).join(''),
  );
  const board = parseBoard(lines);
  if (findMatches(board).length > 0) throw new Error(`patternBoard has a match:\n${lines.join('\n')}`);
  return board;
}

/** Sort cells top-left to bottom-right, for order-free comparisons. */
export function sorted(cells: Pos[]): Pos[] {
  return [...cells].sort((a, b) => a.row - b.row || a.col - b.col);
}

export const at = (row: number, col: number): Pos => ({ row, col });

/** Ids of every piece on the board, in row-major order. */
export function pieceIds(board: Board): number[] {
  return playablePositions(board)
    .map((p) => board.cells[p.row][p.col]?.id)
    .filter((id): id is number => id !== undefined);
}

export function hasUniqueIds(board: Board): boolean {
  const ids = pieceIds(board);
  return new Set(ids).size === ids.length;
}

/** Every blocked position on the board. */
export function blockedCells(board: Board): Pos[] {
  const out: Pos[] = [];
  board.playable.forEach((row, r) => row.forEach((ok, c) => !ok && out.push({ row: r, col: c })));
  return out;
}
