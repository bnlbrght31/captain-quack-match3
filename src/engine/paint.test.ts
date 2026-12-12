import { describe, expect, it } from 'vitest';
import { boardToString, getPiece, isFixed, parseBoard } from './board';
import { blastStep, clearMatches } from './cascade';
import { makeMove } from './game';
import { createItemBoard, isFairBoard } from './generate';
import { dropAndRefill } from './gravity';
import { findMatches } from './match';
import { checkSwap } from './moves';
import { createRng } from './rng';
import { shuffleBoard } from './shuffle';
import { at } from './test-helpers';
import type { Board } from './types';

const painted = (b: Board) => b.paint!.map((row) => row.map((p) => (p ? 'p' : '.')).join(''));
const state = (lines: string[], paint: string[]) => ({ board: parseBoard(lines, undefined, undefined, paint), score: 0, movesMade: 0 });
const paintHits = (hits: { item: string; pos: { row: number; col: number } }[]) =>
  hits.filter((h) => h.item === 'paint').map((h) => [h.pos.row, h.pos.col]);

describe('paint', () => {
  it('reads and writes paint cans and the paint layer', () => {
    const b = parseBoard(['CpW', 'MWD'], undefined, undefined, ['p..', '..p']);
    expect(getPiece(b, at(0, 1))).toMatchObject({ paintCan: true });
    expect(isFixed(getPiece(b, at(0, 1)))).toBe(true);
    expect(boardToString(b)).toBe('CpW\nMWD');
    expect(painted(b)).toEqual(['p..', '..p']);
  });

  it("paint cans can't be swapped or matched", () => {
    const b = parseBoard(['CCpW', 'MWDN'], undefined, undefined, ['....', '....']);
    expect(checkSwap(b, at(0, 2), at(0, 3))).toBe('fixed');
    expect(findMatches(b)).toEqual([]);
  });

  it('a match that touches a painted square paints every square in the match', () => {
    // Swapping row 2's D up makes C C C in row 1; (1, 0) is already painted.
    const s = state(['WNMB', 'CCDW', 'MNCB', 'DBWN'], ['....', 'p...', '....', '....']);
    const r = makeMove(s, at(1, 2), at(2, 2), createRng(1));
    if (!r.accepted) throw new Error(r.reason);
    expect(paintHits(r.steps[0].hits)).toEqual([[1, 1], [1, 2]]); // (1, 0) was painted already
    expect(painted(r.steps[0].board).slice(0, 2)).toEqual(['....', 'ppp.']);
  });

  it('a match with no painted square paints nothing', () => {
    const s = state(['WNMB', 'CCDW', 'MNCB', 'DBWN'], ['p...', '....', '....', '...p']);
    const r = makeMove(s, at(1, 2), at(2, 2), createRng(1));
    if (!r.accepted) throw new Error(r.reason);
    expect(paintHits(r.steps[0].hits)).toEqual([]);
  });

  it('only the match that touches paint gets painted', () => {
    const b = parseBoard(['CCCW', 'MNDW', 'DBNW'], undefined, undefined, ['p...', '....', '....']);
    const matches = findMatches(b);
    expect(matches).toHaveLength(2);
    const r = clearMatches(b, matches);
    expect(painted(r.board)).toEqual(['ppp.', '....', '....']); // the W column didn't touch paint
  });

  it('a match next to a paint can bursts it: its row and column are painted, crates left out', () => {
    // C C C in row 1 hits the can at (0, 1): row 0 and column 1 get painted, but not the crate at (0, 3).
    const s = state(['WpN1', 'CCDW', 'MNCB', 'DWWN'], ['....', '....', '....', '....']);
    const r = makeMove(s, at(1, 2), at(2, 2), createRng(1));
    if (!r.accepted) throw new Error(r.reason);
    const hits = r.steps[0].hits;
    expect(hits.filter((h) => h.item === 'paintCan')).toEqual([{ pos: at(0, 1), item: 'paintCan', left: 0 }]);
    expect(painted(r.steps[0].board)).toEqual(['ppp.', '.p..', '.p..', '.p..']);
    expect(r.state.board.cells.flat().some((p) => p?.paintCan)).toBe(false);
  });

  it('a paint can line paints the squares under seaweed and bubbles', () => {
    const b = parseBoard(['Wpgc', 'CCDW', 'MNCB'], undefined, undefined, ['....', '....', '....']);
    const r = clearMatches(b, [{ type: 'captain', cells: [at(1, 0), at(1, 1)], runs: [], squares: [] }]);
    expect(painted(r.board)).toEqual(['pppp', '.p..', '.p..']);
    expect(getPiece(r.board, at(0, 2))).toMatchObject({ seaweed: true });
  });

  it('a booster blast that covers a painted square paints its whole area, but not crate squares', () => {
    // A horizontal rocket on row 1; (1, 3) is painted, so the row is painted except the crate.
    const b = parseBoard(['WNMB', 'C-2D', 'MNCB'], undefined, undefined, ['....', '...p', '....']);
    const step = blastStep(b, [{ kind: 'rocket', origin: at(1, 1), orientation: 'horizontal' }], [at(1, 1)], createRng(1));
    expect(painted(step.board)).toEqual(['....', 'pp.p', '....']);
  });

  it('a blast on unpainted squares paints nothing', () => {
    const b = parseBoard(['WNMB', 'C-WD', 'MNCB'], undefined, undefined, ['p...', '....', '....']);
    const step = blastStep(b, [{ kind: 'rocket', origin: at(1, 1), orientation: 'horizontal' }], [at(1, 1)], createRng(1));
    expect(paintHits(step.hits)).toEqual([]);
  });

  it('a blast that hits a paint can bursts it', () => {
    const b = parseBoard(['WNMB', 'C-Wp', 'MNCB'], undefined, undefined, ['....', '....', '....']);
    const step = blastStep(b, [{ kind: 'rocket', origin: at(1, 1), orientation: 'horizontal' }], [at(1, 1)], createRng(1));
    expect(step.hits.some((h) => h.item === 'paintCan')).toBe(true);
    expect(painted(step.board)).toEqual(['...p', 'pppp', '...p']);
  });

  it('paint stays on its square while pieces fall, refill and shuffle', () => {
    const b = parseBoard(['CWM', '...', 'DNB'], undefined, undefined, ['p..', '.p.', '..p']);
    const { board } = dropAndRefill(b, createRng(3));
    expect(painted(board)).toEqual(['p..', '.p.', '..p']);
    const shuffled = shuffleBoard(board, createRng(4)).board;
    expect(painted(shuffled)).toEqual(['p..', '.p.', '..p']);
  });

  it('boards without paint never paint', () => {
    const s = { board: parseBoard(['WNMB', 'CCDW', 'MNCB', 'DBWN']), score: 0, movesMade: 0 };
    const r = makeMove(s, at(1, 2), at(2, 2), createRng(1));
    if (!r.accepted) throw new Error(r.reason);
    expect(r.state.board.paint).toBeUndefined();
    expect(r.steps.flatMap((st) => st.hits)).toEqual([]);
  });

  it('makes fair boards with paint cans and painted squares', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const b = createItemBoard(createRng(seed), { rows: 8, cols: 8 }, { paintCans: [at(3, 3), at(4, 4)], painted: [at(0, 0)] });
      expect(isFairBoard(b)).toBe(true);
      expect(getPiece(b, at(3, 3))).toMatchObject({ paintCan: true });
      expect(b.paint?.[0][0]).toBe(true);
      expect(b.paint?.flat().filter(Boolean)).toHaveLength(1);
    }
  });
});
