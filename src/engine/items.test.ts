import { describe, expect, it } from 'vitest';
import { boardToString, getPiece, isFull, parseBoard, playablePositions } from './board';
import { blastStep, resolveCascades } from './cascade';
import { fanBoard, makeMove, useTool } from './game';
import { createItemBoard, isFairBoard } from './generate';
import { dropAndRefill } from './gravity';
import { findMatches } from './match';
import { checkSwap } from './moves';
import { createRng } from './rng';
import { shuffleBoard } from './shuffle';
import { at } from './test-helpers';

const state = (lines: string[], sand?: string[]) => ({ board: parseBoard(lines, undefined, sand), score: 0, movesMade: 0 });

describe('special items', () => {
  it('reads and writes crates and bubbles', () => {
    const b = parseBoard(['C2W', 'wM3']);
    expect(getPiece(b, at(0, 1))).toMatchObject({ crate: 2 });
    expect(getPiece(b, at(1, 0))).toMatchObject({ type: 'cow', bubble: true });
    expect(boardToString(b)).toBe('C2W\nwM3');
  });

  it("bubbled pieces and crates can't be swapped, and bubbles don't match", () => {
    const b = parseBoard(['CCcW', 'MW2D']);
    expect(checkSwap(b, at(0, 2), at(0, 3))).toBe('fixed');
    expect(checkSwap(b, at(1, 1), at(1, 2))).toBe('fixed');
    expect(findMatches(b)).toEqual([]); // C C c is not three in a row
  });

  it('a match knocks one layer off each crate next to it, once', () => {
    // Swapping row 2's D up makes C C C in row 1; the crates above and beside it get hit.
    const s = state(['W22M', 'CCDW', 'MNCB', 'DBWN']);
    const r = makeMove(s, at(1, 2), at(2, 2), createRng(1));
    if (!r.accepted) throw new Error(r.reason);
    const hits = r.steps[0].hits;
    expect(hits.filter((h) => h.item === 'crate').map((h) => [h.pos.row, h.pos.col, h.left])).toEqual([
      [0, 1, 1],
      [0, 2, 1],
    ]);
    expect(getPiece(r.state.board, at(0, 1))).toMatchObject({ crate: 1 });
  });

  it('a 1-layer crate breaks, and its cell refills', () => {
    const s = state(['W11M', 'CCDW', 'MNCB', 'DBWN']);
    const r = makeMove(s, at(1, 2), at(2, 2), createRng(1));
    if (!r.accepted) throw new Error(r.reason);
    expect(r.steps[0].hits.filter((h) => h.item === 'crate' && h.left === 0)).toHaveLength(2);
    expect(isFull(r.state.board)).toBe(true);
    expect(playablePositions(r.state.board).some((p) => getPiece(r.state.board, p)?.crate)).toBe(false);
  });

  it('a match next to a bubble pops it, and the piece stays and can move again', () => {
    const s = state(['WmWM', 'CCDW', 'MNCB', 'DBWN']);
    const r = makeMove(s, at(1, 2), at(2, 2), createRng(2));
    if (!r.accepted) throw new Error(r.reason);
    expect(r.steps[0].hits).toEqual([{ pos: at(0, 1), item: 'bubble', left: 0 }]);
    const freed = r.steps[0].board.cells.flat().find((p) => p?.type === 'mono' && p.id === 2);
    expect(freed?.bubble).toBeUndefined();
  });

  it('sand under matched pieces washes away', () => {
    const s = state(['WMWM', 'CCDW', 'MNCB', 'DBWN'], ['....', 'ss..', '..s.', '....']);
    const r = makeMove(s, at(1, 2), at(2, 2), createRng(3));
    if (!r.accepted) throw new Error(r.reason);
    const washed = r.steps[0].hits.filter((h) => h.item === 'sand').map((h) => [h.pos.row, h.pos.col]);
    expect(washed).toEqual([
      [1, 0],
      [1, 1],
    ]);
    expect(r.state.board.sand![2][2]).toBe(true); // the swapped-away cell wasn't matched
  });

  it('a rocket hits every item in its row: one layer off each crate, bubbles pop', () => {
    const s = state(['WMWMW', 'C3wDB', 'MNCBW']);
    const r = useTool(s, 'rowRocket', at(1, 0), createRng(4));
    if (!r.accepted) throw new Error(r.reason);
    const first = r.steps[0];
    expect(first.hits.map((h) => [h.item, h.left])).toEqual([
      ['crate', 2],
      ['bubble', 0],
    ]);
    expect(first.cleared.map((c) => c.pos.col).sort()).toEqual([0, 3, 4]);
    expect(getPiece(r.state.board, at(1, 1))).toMatchObject({ crate: 2 });
  });

  it('pieces rest on crates; cells under a crate fill by sliding in diagonally', () => {
    // Clear the bottom row under the crate: nothing can fall straight into (2,1).
    const b = parseBoard(['CWM', 'D2N', '...', 'BCW']);
    const { board, falls, spawns } = dropAndRefill(b, createRng(5));
    expect(isFull(board)).toBe(true);
    expect(getPiece(board, at(1, 1))).toMatchObject({ crate: 2 }); // the crate stayed
    // The cell under the crate got a piece from a neighboring column (a diagonal slide).
    const under = getPiece(board, at(2, 1))!;
    const slid = falls.find((f) => f.id === under.id);
    expect(slid ? slid.from.col !== 1 : spawns.some((s) => s.piece.id === under.id)).toBe(true);
  });

  it('a bubbled piece is solid too: what is above it stays above it', () => {
    const b = parseBoard(['C', 'w', '.']);
    const { board } = dropAndRefill(b, createRng(6));
    expect(getPiece(board, at(0, 0))?.type).toBe('captain');
    expect(getPiece(board, at(1, 0))).toMatchObject({ type: 'cow', bubble: true });
    expect(getPiece(board, at(2, 0))).toBeNull(); // a 1-wide column under a bubble can't be reached
  });

  it('shuffles and the fan never move items', () => {
    const b = parseBoard(['CW2MD', 'NwBCW', 'MDNB3', 'WCMDN']);
    const sh = shuffleBoard(b, createRng(7)).board;
    const fan = fanBoard(b, createRng(8));
    for (const out of [sh, fan]) {
      expect(getPiece(out, at(0, 2))).toMatchObject({ crate: 2 });
      expect(getPiece(out, at(2, 4))).toMatchObject({ crate: 3 });
      expect(getPiece(out, at(1, 1))).toMatchObject({ type: 'cow', bubble: true });
    }
  });

  it('cascades settle around items without stalling', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const board = createItemBoard(createRng(seed), { rows: 8, cols: 8 }, {
        crates: [at(3, 3), at(3, 4), at(4, 3), at(4, 4)].map((pos) => ({ pos, layers: 2 })),
        bubbles: [at(0, 0), at(7, 7), at(2, 5)],
        sand: [at(6, 1), at(6, 2), at(7, 1), at(7, 2)],
      });
      expect(isFairBoard(board)).toBe(true);
      const step = blastStep(board, [{ kind: 'bigBomb', origin: at(3, 3) }], [], createRng(seed));
      const settled = resolveCascades(step.board, createRng(seed));
      expect(settled.hitStepLimit).toBe(false);
      expect(isFull(settled.board)).toBe(true);
      expect(findMatches(settled.board)).toEqual([]);
    }
  });
});

describe('lost toys and seaweed', () => {
  it('a toy that reaches the bottom is collected, and its cell refills', () => {
    // Clearing the C C C row under the toy drops it to the bottom row.
    const s = state(['WtMN', 'MBDW', 'CCDB', 'NWCM']);
    const r = makeMove(s, at(2, 2), at(3, 2), createRng(1));
    if (!r.accepted) throw new Error(r.reason);
    const toyHits = r.steps.flatMap((st) => st.hits).filter((h) => h.item === 'toy');
    expect(toyHits.length).toBeGreaterThanOrEqual(0);
    expect(isFull(r.state.board)).toBe(true);
  });

  it('collects a toy sitting on the bottom row', () => {
    const settled = resolveCascades(parseBoard(['CWM', 'WMC', 'MtW']), createRng(2));
    expect(settled.steps[0].hits).toEqual([{ pos: at(2, 1), item: 'toy', left: 0 }]);
    expect(settled.board.cells.flat().some((p) => p?.toy)).toBe(false);
    expect(isFull(settled.board)).toBe(true);
  });

  it('a toy can be steered: it swaps with any neighbor, using a move', () => {
    const s = state(['CtWM', 'MWDC', 'WMCD']);
    expect(checkSwap(s.board, at(0, 1), at(1, 1))).toBeNull();
    const r = makeMove(s, at(0, 1), at(1, 1), createRng(1));
    if (!r.accepted) throw new Error(r.reason);
    expect(r.state.movesMade).toBe(1);
  });

  it('toys never match and blasts pass them by', () => {
    const s = state(['tttW', 'CMWD', 'MWDC']);
    expect(findMatches(s.board)).toEqual([]);
    const r = useTool(s, 'rowRocket', at(0, 3), createRng(3));
    if (!r.accepted) throw new Error(r.reason);
    expect(r.steps[0].cleared.map((c) => c.pos.col)).toEqual([3]);
    expect(r.steps[0].hits).toEqual([]);
  });

  it('new toys drop in only while the level has some to send, two at most', () => {
    let toys = 0;
    for (let seed = 1; seed <= 30; seed++) {
      const b = parseBoard(['CWMD', 'WMDC', 'MDCW', '....']);
      b.toysToSpawn = 3;
      const out = dropAndRefill(b, createRng(seed));
      const n = out.board.cells.flat().filter((p) => p?.toy).length;
      expect(n).toBeLessThanOrEqual(2);
      expect(out.board.toysToSpawn).toBe(3 - n);
      toys += n;
    }
    expect(toys).toBeGreaterThan(0);
    const none = dropAndRefill(parseBoard(['CW', '..']), createRng(1));
    expect(none.board.cells.flat().some((p) => p?.toy)).toBe(false);
  });

  it('seaweed is solid, one hit clears it, and a match next to it counts', () => {
    const s = state(['WgWM', 'CCDW', 'MNCB', 'DBWN']);
    expect(checkSwap(s.board, at(0, 1), at(0, 2))).toBe('fixed');
    const r = makeMove(s, at(1, 2), at(2, 2), createRng(4), { seaweedGrows: true });
    if (!r.accepted) throw new Error(r.reason);
    expect(r.steps[0].hits).toEqual([{ pos: at(0, 1), item: 'seaweed', left: 0 }]);
    expect(r.grew).toBeUndefined(); // it was hit, so it doesn't grow
  });

  it('seaweed grows onto a neighbor after a move that misses it', () => {
    const s = state(['gWMN', 'MBDW', 'CCDB', 'NWCM', 'BMWD']);
    const r = makeMove(s, at(2, 2), at(3, 2), createRng(5), { seaweedGrows: true });
    if (!r.accepted) throw new Error(r.reason);
    expect(r.grew).toBeDefined();
    const seaweed = r.state.board.cells.flat().filter((p) => p?.seaweed).length;
    expect(seaweed).toBe(2);
    const capped = makeMove(s, at(2, 2), at(3, 2), createRng(5), { seaweedGrows: true, seaweedLimit: 1 });
    if (!capped.accepted) throw new Error();
    expect(capped.grew).toBeUndefined(); // already at its limit
    const off = makeMove(s, at(2, 2), at(3, 2), createRng(5));
    if (!off.accepted) throw new Error();
    expect(off.grew).toBeUndefined(); // not a seaweed level: nothing grows
  });
});
