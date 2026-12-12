import { describe, expect, it } from 'vitest';
import { boardToString, parseBoard } from './board';
import { isFairBoard } from './generate';
import { hasValidMove } from './moves';
import { createRng } from './rng';
import { shuffleBoard } from './shuffle';
import { blockedCells, pieceIds } from './test-helpers';

// No move is possible here: every row has one of each piece, and no column has a
// neighbor of its own two colors to swap in. But four of each piece is plenty to
// rearrange into a playable board.
const DEAD_BUT_REARRANGEABLE = ['CWMD', 'MDCW', 'CWMD', 'MDCW'];

// No piece appears 3 times, so no rearrangement can ever make a match.
const DEAD_FOR_GOOD = ['CWM', 'DNB', 'CWM'];

describe('shuffleBoard', () => {
  it('starts from a board with no move (sanity check)', () => {
    expect(hasValidMove(parseBoard(DEAD_BUT_REARRANGEABLE))).toBe(false);
  });

  it('rearranges the same pieces into a fair board', () => {
    const before = parseBoard(DEAD_BUT_REARRANGEABLE);
    const { board, method } = shuffleBoard(before, createRng(1));
    expect(method).toBe('rearranged');
    expect(isFairBoard(board)).toBe(true);
    expect(pieceIds(board).sort((a, b) => a - b)).toEqual(pieceIds(before).sort((a, b) => a - b));
  });

  it('is fair for every seed', () => {
    for (let seed = 1; seed <= 30; seed++) {
      expect(isFairBoard(shuffleBoard(parseBoard(DEAD_BUT_REARRANGEABLE), createRng(seed)).board)).toBe(
        true,
      );
    }
  });

  it('keeps blocked cells where they are', () => {
    const before = parseBoard(DEAD_BUT_REARRANGEABLE.map((row) => `${row}#`));
    const { board } = shuffleBoard(before, createRng(4));
    expect(blockedCells(board)).toEqual(blockedCells(before));
    for (const p of blockedCells(board)) expect(board.cells[p.row][p.col]).toBeNull();
  });

  it('deals fresh pieces when the current ones can never make a fair board', () => {
    const { board, method } = shuffleBoard(parseBoard(DEAD_FOR_GOOD), createRng(2));
    expect(method).toBe('regenerated');
    expect(isFairBoard(board)).toBe(true);
  });

  it('does not change the input board', () => {
    const before = parseBoard(DEAD_BUT_REARRANGEABLE);
    shuffleBoard(before, createRng(1));
    expect(boardToString(before)).toBe(DEAD_BUT_REARRANGEABLE.join('\n'));
  });
});
