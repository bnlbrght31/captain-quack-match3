import { describe, expect, it } from 'vitest';
import { boardToString, parseBoard } from './board';
import { applyGravity, refill } from './gravity';
import { createRng } from './rng';
import { at, hasUniqueIds } from './test-helpers';

describe('applyGravity', () => {
  it('drops pieces into the empty cells below them', () => {
    const { board } = applyGravity(parseBoard(['CW', '.M', 'D.']));
    expect(boardToString(board)).toBe('..\nCW\nDM');
  });

  it('keeps each column in its original order', () => {
    const { board } = applyGravity(parseBoard(['C', 'W', '.', 'M', '.']));
    expect(boardToString(board)).toBe('.\n.\nC\nW\nM');
  });

  it('reports every piece that fell, with where it came from and landed', () => {
    const before = parseBoard(['CW', '.M', 'D.']);
    const { falls } = applyGravity(before);
    const id = (r: number, c: number) => before.cells[r][c]!.id;
    expect(falls).toEqual(
      expect.arrayContaining([
        { id: id(0, 0), from: at(0, 0), to: at(1, 0) },
        { id: id(0, 1), from: at(0, 1), to: at(1, 1) },
        { id: id(1, 1), from: at(1, 1), to: at(2, 1) },
      ]),
    );
    expect(falls).toHaveLength(3); // D was already resting on the bottom
  });

  it('lets pieces fall straight past blocked cells', () => {
    expect(boardToString(applyGravity(parseBoard(['C', '#', '.'])).board)).toBe('.\n#\nC');
    expect(boardToString(applyGravity(parseBoard(['C', '.', '#', '.'])).board)).toBe('.\n.\n#\nC');
  });

  it('never moves a piece into a blocked cell', () => {
    const { board } = applyGravity(parseBoard(['CW', '#.', '..']));
    expect(boardToString(board)).toBe('..\n#.\nCW');
  });

  it('does nothing to a full board', () => {
    const before = parseBoard(['CW', 'MD']);
    const { board, falls } = applyGravity(before);
    expect(falls).toEqual([]);
    expect(board).toEqual(before);
  });

  it('keeps piece ids and does not change the input board', () => {
    const before = parseBoard(['C', '.']);
    const id = before.cells[0][0]!.id;
    const { board } = applyGravity(before);
    expect(board.cells[1][0]!.id).toBe(id);
    expect(boardToString(before)).toBe('C\n.');
  });
});

describe('refill', () => {
  it('fills every empty playable cell and leaves blocked and existing cells alone', () => {
    const before = parseBoard(['C.', '..', '#W']);
    const { board, spawns } = refill(before, createRng(1));
    expect(spawns).toHaveLength(3);
    expect(board.cells[0][0]).toEqual(before.cells[0][0]);
    expect(board.cells[2][1]).toEqual(before.cells[2][1]);
    expect(board.cells[2][0]).toBeNull();
    expect(boardToString(board)).not.toContain('.');
  });

  it('gives new pieces fresh, unique ids', () => {
    const before = parseBoard(['C.', '..', '#W']);
    const { board, spawns } = refill(before, createRng(1));
    expect(spawns.map((s) => s.piece.id).sort()).toEqual([3, 4, 5]);
    expect(board.nextId).toBe(6);
    expect(hasUniqueIds(board)).toBe(true);
  });

  it("only uses the board's piece types", () => {
    const before = parseBoard(['....', '....', '....'], ['captain', 'cow']);
    const { board } = refill(before, createRng(2));
    const types = new Set(board.cells.flat().map((p) => p!.type));
    expect([...types].sort()).toEqual(['captain', 'cow']);
  });

  it('stacks new pieces above each column so they drop in together', () => {
    const { spawns } = refill(parseBoard(['C.', '..', '#W']), createRng(1));
    const fromRowAt = (r: number, c: number) =>
      spawns.find((s) => s.pos.row === r && s.pos.col === c)!.fromRow;
    expect(fromRowAt(1, 0)).toBe(-1);
    expect(fromRowAt(0, 1)).toBe(-2);
    expect(fromRowAt(1, 1)).toBe(-1);
  });

  it('is deterministic for a given seed', () => {
    const board = parseBoard(['...', '...']);
    expect(boardToString(refill(board, createRng(9)).board)).toBe(
      boardToString(refill(board, createRng(9)).board),
    );
  });
});
