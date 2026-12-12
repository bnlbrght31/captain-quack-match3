import { describe, expect, it } from 'vitest';
import { boardToString, parseBoard } from './board';
import {
  areAdjacent,
  checkSwap,
  findHint,
  findValidMoves,
  hasValidMove,
  isValidSwap,
  swapPieces,
} from './moves';
import { createRng } from './rng';
import { at } from './test-helpers';

// One valid move: swapping (0,1) with (1,1) makes C C C on the top row.
const ONE_MOVE = ['CWCM', 'MCWN'];
// Every piece type appears at most twice, so no move can ever make 3.
const DEAD = ['CWM', 'DNB', 'CWM'];

describe('areAdjacent', () => {
  it('accepts horizontal and vertical neighbors', () => {
    expect(areAdjacent(at(2, 2), at(2, 3))).toBe(true);
    expect(areAdjacent(at(2, 2), at(1, 2))).toBe(true);
  });

  it('rejects diagonals, distant cells and the same cell', () => {
    expect(areAdjacent(at(2, 2), at(3, 3))).toBe(false);
    expect(areAdjacent(at(2, 2), at(2, 4))).toBe(false);
    expect(areAdjacent(at(2, 2), at(2, 2))).toBe(false);
  });
});

describe('swapPieces', () => {
  it('swaps two cells without changing the original board', () => {
    const board = parseBoard(['CW']);
    const swapped = swapPieces(board, at(0, 0), at(0, 1));
    expect(boardToString(swapped)).toBe('WC');
    expect(boardToString(board)).toBe('CW');
    expect(swapped.cells[0][1]?.id).toBe(board.cells[0][0]?.id);
  });
});

describe('checkSwap / isValidSwap', () => {
  const board = parseBoard(ONE_MOVE);

  it('allows a swap that makes a match', () => {
    expect(checkSwap(board, at(0, 1), at(1, 1))).toBeNull();
    expect(isValidSwap(board, at(1, 1), at(0, 1))).toBe(true); // order doesn't matter
  });

  it('rejects a swap that makes no match', () => {
    expect(checkSwap(board, at(0, 3), at(1, 3))).toBe('no-match');
  });

  it('rejects cells that are not neighbors', () => {
    expect(checkSwap(board, at(0, 0), at(1, 1))).toBe('not-adjacent');
  });

  it('rejects swaps with empty or blocked cells', () => {
    const holes = parseBoard(['C.C', 'WCW', 'C#C']);
    expect(checkSwap(holes, at(0, 1), at(1, 1))).toBe('no-piece');
    expect(checkSwap(holes, at(2, 1), at(1, 1))).toBe('no-piece');
  });
});

describe('findValidMoves / hasValidMove', () => {
  it('lists exactly the swaps that make a match', () => {
    expect(findValidMoves(parseBoard(ONE_MOVE))).toEqual([{ a: at(0, 1), b: at(1, 1) }]);
  });

  it('finds vertical-line moves too', () => {
    // Swapping (2,0) with (2,1) puts a third C in column 0.
    const board = parseBoard(['CW', 'CM', 'WC']);
    expect(findValidMoves(board)).toContainEqual({ a: at(2, 0), b: at(2, 1) });
  });

  it('reports a dead board', () => {
    const board = parseBoard(DEAD);
    expect(findValidMoves(board)).toEqual([]);
    expect(hasValidMove(board)).toBe(false);
  });

  it('reports a live board', () => {
    expect(hasValidMove(parseBoard(ONE_MOVE))).toBe(true);
  });
});

describe('findHint', () => {
  it('returns a valid move', () => {
    const board = parseBoard(ONE_MOVE);
    expect(findHint(board)).toEqual({ a: at(0, 1), b: at(1, 1) });
  });

  it('picks one of the valid moves when given an rng', () => {
    const board = parseBoard(['CWCMM', 'MCWNM', 'DNBMB']);
    const moves = findValidMoves(board);
    expect(moves.length).toBeGreaterThan(1);
    expect(moves).toContainEqual(findHint(board, createRng(5)));
  });

  it('returns null when there is no move', () => {
    expect(findHint(parseBoard(DEAD))).toBeNull();
  });
});
