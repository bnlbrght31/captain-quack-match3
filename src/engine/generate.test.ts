import { describe, expect, it } from 'vitest';
import { boardToString, isFull } from './board';
import { createBoard, isFairBoard } from './generate';
import { findMatches } from './match';
import { hasValidMove } from './moves';
import { createRng } from './rng';
import { at, blockedCells, hasUniqueIds } from './test-helpers';

describe('createBoard', () => {
  it('makes an 8×8 board by default', () => {
    const board = createBoard(createRng(1));
    expect(board.rows).toBe(8);
    expect(board.cols).toBe(8);
    expect(isFull(board)).toBe(true);
  });

  it('never starts with a match and always has a move (100 seeds)', () => {
    for (let seed = 1; seed <= 100; seed++) {
      const board = createBoard(createRng(seed));
      expect(findMatches(board)).toEqual([]);
      expect(hasValidMove(board)).toBe(true);
      expect(hasUniqueIds(board)).toBe(true);
    }
  });

  it('is deterministic for a given seed', () => {
    expect(boardToString(createBoard(createRng(77)))).toBe(boardToString(createBoard(createRng(77))));
  });

  it('can use fewer piece types for easier levels', () => {
    const board = createBoard(createRng(3), { pieceTypes: ['captain', 'cow', 'mono', 'bull'] });
    const types = new Set(board.cells.flat().map((p) => p!.type));
    expect([...types].sort()).toEqual(['bull', 'captain', 'cow', 'mono']);
    expect(isFairBoard(board)).toBe(true);
  });

  it('supports smaller and shaped boards with blocked cells', () => {
    const blocked = [at(0, 0), at(0, 5), at(5, 0), at(5, 5), at(2, 2)];
    for (let seed = 1; seed <= 20; seed++) {
      const board = createBoard(createRng(seed), { rows: 6, cols: 6, blocked });
      expect(blockedCells(board)).toEqual(
        [...blocked].sort((a, b) => a.row - b.row || a.col - b.col),
      );
      for (const p of blocked) expect(board.cells[p.row][p.col]).toBeNull();
      expect(isFull(board)).toBe(true);
      expect(isFairBoard(board)).toBe(true);
    }
  });

  it('throws when the shape can never be fair', () => {
    // A 2×2 board can never hold a line of 3, so there's no possible move.
    expect(() => createBoard(createRng(1), { rows: 2, cols: 2 })).toThrow(/fair/);
  });

  it('needs at least two piece types', () => {
    expect(() => createBoard(createRng(1), { pieceTypes: ['captain'] })).toThrow(/2 piece types/);
  });
});
