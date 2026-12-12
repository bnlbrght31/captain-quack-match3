import { describe, expect, it } from 'vitest';
import { boardToString, isFull, parseBoard, samePos } from './board';
import { clearCells, resolveCascades } from './cascade';
import { ENGINE_CONFIG } from './config';
import { findMatches } from './match';
import { createRng } from './rng';
import { at } from './test-helpers';

const PTS = ENGINE_CONFIG.pointsPerPiece;

// Clearing the bulls on row 1 drops the top row down by one, which lines up
// three captains in column 0: a guaranteed second cascade step.
const CASCADE = ['CWN', 'BBB', 'CNW', 'CWN'];

describe('clearCells', () => {
  it('removes the pieces and reports what was cleared', () => {
    const before = parseBoard(['CW', 'MD']);
    const { board, cleared } = clearCells(before, [at(0, 0), at(1, 1)]);
    expect(boardToString(board)).toBe('.W\nM.');
    expect(cleared.map((c) => c.piece.type)).toEqual(['captain', 'bigDino']);
    expect(boardToString(before)).toBe('CW\nMD');
  });

  it('ignores duplicate and already-empty cells', () => {
    const { cleared } = clearCells(parseBoard(['C.']), [at(0, 0), at(0, 0), at(0, 1)]);
    expect(cleared).toHaveLength(1);
  });
});

describe('resolveCascades', () => {
  it('does nothing when there is no match', () => {
    const board = parseBoard(['CWM', 'WMC', 'MCW']);
    const result = resolveCascades(board, createRng(1));
    expect(result.steps).toEqual([]);
    expect(result.points).toBe(0);
    expect(result.board).toBe(board);
  });

  it('clears a match, drops pieces and refills (step 1)', () => {
    const result = resolveCascades(parseBoard(CASCADE), createRng(1));
    const first = result.steps[0];
    expect(first.step).toBe(1);
    expect(first.multiplier).toBe(1);
    expect(first.cleared.map((c) => c.piece.type)).toEqual(['bull', 'bull', 'bull']);
    expect(first.points).toBe(3 * PTS);
    expect(first.falls).toHaveLength(3); // the top row drops one cell
    expect(first.spawns).toHaveLength(3); // and three new pieces come in on top
    expect(isFull(first.board)).toBe(true);
  });

  it('chains falling matches into a cascade with a higher multiplier', () => {
    const result = resolveCascades(parseBoard(CASCADE), createRng(1));
    expect(result.steps.length).toBeGreaterThanOrEqual(2);
    const second = result.steps[1];
    expect(second.step).toBe(2);
    expect(second.multiplier).toBe(2);
    const captains = second.matches.find((m) => m.type === 'captain')!;
    for (const p of [at(1, 0), at(2, 0), at(3, 0)]) {
      expect(captains.cells.some((c) => samePos(c, p))).toBe(true);
    }
    expect(second.points).toBe(second.cleared.length * PTS * 2);
  });

  it('adds up every step into the total', () => {
    const result = resolveCascades(parseBoard(CASCADE), createRng(1));
    expect(result.points).toBe(result.steps.reduce((sum, s) => sum + s.points, 0));
  });

  it('ends on a full board with no matches', () => {
    for (let seed = 1; seed <= 25; seed++) {
      const result = resolveCascades(parseBoard(CASCADE), createRng(seed));
      expect(result.hitStepLimit).toBe(false);
      expect(isFull(result.board)).toBe(true);
      expect(findMatches(result.board)).toEqual([]);
    }
  });

  it('raises the multiplier every step, and stops at the safety limit', () => {
    // With a single piece type every refill matches again, so this would never settle.
    const board = parseBoard(['CCC', 'CCC', 'CCC'], ['captain']);
    const result = resolveCascades(board, createRng(1), { maxSteps: 5 });
    expect(result.hitStepLimit).toBe(true);
    expect(result.steps.map((s) => s.multiplier)).toEqual([1, 2, 3, 4, 5]);
    for (const s of result.steps) expect(s.points).toBe(s.cleared.length * PTS * s.multiplier);
  });

  it('can start counting from a later step (after a booster blast used step 1)', () => {
    const result = resolveCascades(parseBoard(CASCADE), createRng(1), { startStep: 2 });
    expect(result.steps[0].step).toBe(2);
    expect(result.steps[0].multiplier).toBe(2);
    expect(result.steps[0].points).toBe(3 * PTS * 2);
  });

  it('does not change the input board', () => {
    const board = parseBoard(CASCADE);
    resolveCascades(board, createRng(1));
    expect(boardToString(board)).toBe(CASCADE.join('\n'));
  });
});
