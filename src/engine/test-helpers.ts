// Shared helpers for engine unit tests.
import { playablePositions } from './board';
import type { Board, Pos } from './types';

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
