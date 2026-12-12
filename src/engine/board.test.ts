import { describe, expect, it } from 'vitest';
import {
  boardToString,
  cloneBoard,
  emptyBoard,
  getPiece,
  isFull,
  isPlayable,
  parseBoard,
  playablePositions,
} from './board';
import { PIECE_TYPES } from './types';
import { at, blockedCells } from './test-helpers';

describe('parseBoard / boardToString', () => {
  it('round-trips pieces, blocked cells and empty cells', () => {
    const lines = ['CWMD', 'N#B.', '..CC'];
    expect(boardToString(parseBoard(lines))).toBe(lines.join('\n'));
  });

  it('ignores spaces so test boards can be laid out readably', () => {
    expect(boardToString(parseBoard(['C W M', 'D N B']))).toBe('CWM\nDNB');
  });

  it('reads letters as the right pieces', () => {
    const board = parseBoard(['CWMDNB']);
    expect(board.cells[0].map((p) => p?.type)).toEqual([...PIECE_TYPES]);
  });

  it('assigns unique ids in row-major order', () => {
    const board = parseBoard(['CW', '.M']);
    expect(getPiece(board, at(0, 0))?.id).toBe(1);
    expect(getPiece(board, at(0, 1))?.id).toBe(2);
    expect(getPiece(board, at(1, 1))?.id).toBe(3);
    expect(board.nextId).toBe(4);
  });

  it('marks # cells as not playable and leaves them empty', () => {
    const board = parseBoard(['C#', '#W']);
    expect(blockedCells(board)).toEqual([at(0, 1), at(1, 0)]);
    expect(board.cells[0][1]).toBeNull();
    expect(isPlayable(board, at(0, 1))).toBe(false);
    expect(isPlayable(board, at(0, 0))).toBe(true);
  });

  it('rejects unknown letters and ragged rows', () => {
    expect(() => parseBoard(['CX'])).toThrow(/Unknown piece/);
    expect(() => parseBoard(['CW', 'C'])).toThrow(/expected 2/);
  });
});

describe('board helpers', () => {
  it('cloneBoard makes an independent copy', () => {
    const board = parseBoard(['CW', 'MD']);
    const copy = cloneBoard(board);
    copy.cells[0][0] = null;
    copy.playable[1][1] = false;
    expect(board.cells[0][0]?.type).toBe('captain');
    expect(board.playable[1][1]).toBe(true);
  });

  it('getPiece returns null off the board', () => {
    const board = parseBoard(['C']);
    expect(getPiece(board, at(-1, 0))).toBeNull();
    expect(getPiece(board, at(0, 1))).toBeNull();
  });

  it('playablePositions skips blocked cells, top-left to bottom-right', () => {
    const board = parseBoard(['C#', 'WM']);
    expect(playablePositions(board)).toEqual([at(0, 0), at(1, 0), at(1, 1)]);
  });

  it('isFull ignores blocked cells but notices empty ones', () => {
    expect(isFull(parseBoard(['C#', 'WM']))).toBe(true);
    expect(isFull(parseBoard(['C.', 'WM']))).toBe(false);
  });

  it('emptyBoard rejects blocked cells outside the board', () => {
    expect(() => emptyBoard({ rows: 2, cols: 2, blocked: [at(2, 0)] })).toThrow(/outside/);
  });
});
