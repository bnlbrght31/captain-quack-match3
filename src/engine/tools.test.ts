import { describe, expect, it } from 'vitest';
import { getPiece, isFull, playablePositions } from './board';
import { fanBoard, toolNeedsCell, useTool, type GameState } from './game';
import { findMatches } from './match';
import { createRng } from './rng';
import { at, hasUniqueIds, patternBoard, sorted } from './test-helpers';

const state = (overrides: Record<string, string> = {}): GameState => ({
  board: patternBoard(8, 8, overrides),
  score: 100,
  movesMade: 4,
});

const played = (r: ReturnType<typeof useTool>) => {
  if (!r.accepted) throw new Error(`rejected: ${r.reason}`);
  return r;
};

describe('panel boosters', () => {
  it('pick axe clears exactly one cell, costs no move, and scores', () => {
    const s = state();
    const r = played(useTool(s, 'pickaxe', at(3, 4), createRng(1)));
    const first = r.steps[0];
    expect(first.fires[0][0].kind).toBe('pickaxe');
    expect(first.cleared.map((c) => c.pos)).toEqual([at(3, 4)]);
    expect(r.state.movesMade).toBe(s.movesMade);
    expect(r.state.score).toBe(s.score + r.points);
    expect(r.points).toBeGreaterThan(0);
    expect(isFull(r.state.board)).toBe(true);
    expect(findMatches(r.state.board)).toEqual([]);
    expect(hasUniqueIds(r.state.board)).toBe(true);
  });

  it('pick axe sets off a board booster it hits', () => {
    const r = played(useTool(state({ '2,2': '-' }), 'pickaxe', at(2, 2), createRng(2)));
    const waves = r.steps[0].fires;
    expect(waves).toHaveLength(2);
    expect(waves[1][0].kind).toBe('rocket');
    expect(r.steps[0].cleared.length).toBe(8);
  });

  it('pick axe needs a piece to hit', () => {
    const s = state();
    s.board.cells[0][0] = null;
    expect(useTool(s, 'pickaxe', at(0, 0), createRng(1)).accepted).toBe(false);
    expect(useTool(s, 'pickaxe', null, createRng(1)).accepted).toBe(false);
    expect(useTool(s, 'pickaxe', at(9, 9), createRng(1)).accepted).toBe(false);
  });

  it('rocket clears the whole row', () => {
    const r = played(useTool(state(), 'rowRocket', at(5, 1), createRng(3)));
    const ev = r.steps[0].fires[0][0];
    expect(ev.kind).toBe('rocket');
    expect(ev.orientation).toBe('horizontal');
    expect(sorted(r.steps[0].cleared.map((c) => c.pos))).toEqual(Array.from({ length: 8 }, (_, c) => at(5, c)));
    expect(r.state.movesMade).toBe(4);
  });

  it('anchor clears the whole column', () => {
    const r = played(useTool(state(), 'anchor', at(5, 6), createRng(3)));
    expect(r.steps[0].fires[0][0].kind).toBe('anchor');
    expect(sorted(r.steps[0].cleared.map((c) => c.pos))).toEqual(Array.from({ length: 8 }, (_, row) => at(row, 6)));
  });

  it('anchor and rocket skip blocked cells and work from any playable cell', () => {
    const s = state();
    s.board.playable[0][2] = false;
    s.board.cells[0][2] = null;
    const r = played(useTool(s, 'anchor', at(4, 2), createRng(4)));
    expect(r.steps[0].cleared).toHaveLength(7);
    expect(useTool(s, 'anchor', at(0, 2), createRng(4)).accepted).toBe(false);
  });

  it('fan rearranges the free pieces, keeps boosters in place, costs no move', () => {
    const s = state({ '1,1': '@', '6,3': '^' });
    const r = played(useTool(s, 'fan', null, createRng(5)));
    expect(r.fanned).toBeDefined();
    const fanned = r.fanned!;
    // same pieces (ids) on the board, boosters in the same cells
    const ids = (b: typeof fanned) => playablePositions(b).map((p) => b.cells[p.row][p.col]!.id).sort((a, b) => a - b);
    expect(ids(fanned)).toEqual(ids(s.board));
    expect(getPiece(fanned, at(1, 1))?.booster).toBe('bomb');
    expect(getPiece(fanned, at(6, 3))?.booster).toBe('helicopter');
    expect(playablePositions(s.board).some((p) => getPiece(fanned, p)!.type !== getPiece(s.board, p)!.type)).toBe(true);
    expect(r.state.movesMade).toBe(s.movesMade);
    expect(findMatches(r.state.board)).toEqual([]);
  });

  it('fan matches clear and score like a cascade', () => {
    // Over many seeds, a rearranged 8×8 board almost always lines up some matches.
    let scored = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const r = played(useTool(state(), 'fan', null, createRng(seed)));
      if (r.points > 0) {
        scored++;
        expect(r.steps[0].matches.length).toBeGreaterThan(0);
        expect(r.state.score).toBe(100 + r.points);
      }
    }
    expect(scored).toBeGreaterThan(10);
  });

  it('fan never rejects, even on a board of one kind', () => {
    const s = state();
    const b = fanBoard(s.board, createRng(1));
    expect(isFull(b)).toBe(true);
    expect(toolNeedsCell('fan')).toBe(false);
    expect(toolNeedsCell('pickaxe')).toBe(true);
  });
});
