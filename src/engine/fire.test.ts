import { describe, expect, it } from 'vitest';
import { mostCommonType } from './blast';
import { isFull, parseBoard, playablePositions } from './board';
import { makeMove, tapBooster, type GameState, type MoveResult } from './game';
import { findMatches } from './match';
import { checkSwap, hasValidMove } from './moves';
import { createRng } from './rng';
import { at, patternBoard, sorted } from './test-helpers';
import type { Board, Pos } from './types';

const stateOf = (board: Board): GameState => ({ board, score: 0, movesMade: 0 });

function accepted(result: MoveResult) {
  if (!result.accepted) throw new Error(`move rejected: ${result.reason}`);
  return result;
}

const row = (r: number, cols = 7): Pos[] => Array.from({ length: cols }, (_, c) => at(r, c));
const col = (c: number, rows = 7): Pos[] => Array.from({ length: rows }, (_, r) => at(r, c));
const block = (center: Pos, radius: number, size = 7): Pos[] => {
  const out: Pos[] = [];
  for (let r = center.row - radius; r <= center.row + radius; r++)
    for (let c = center.col - radius; c <= center.col + radius; c++)
      if (r >= 0 && c >= 0 && r < size && c < size) out.push(at(r, c));
  return out;
};
const clearedCells = (result: ReturnType<typeof accepted>) => sorted(result.steps[0].cleared.map((c) => c.pos));

describe('tapping a booster', () => {
  it('a horizontal rocket clears its whole row', () => {
    const result = accepted(tapBooster(stateOf(patternBoard(7, 7, { '3,3': '-' })), at(3, 3), createRng(1)));
    const fire = result.steps[0].fires[0][0];
    expect(fire.kind).toBe('rocket');
    expect(fire.orientation).toBe('horizontal');
    expect(clearedCells(result)).toEqual(row(3));
  });

  it('a vertical rocket clears its whole column', () => {
    const result = accepted(tapBooster(stateOf(patternBoard(7, 7, { '3,3': '|' })), at(3, 3), createRng(1)));
    expect(clearedCells(result)).toEqual(col(3));
  });

  it('a rocket flies past blocked cells', () => {
    const result = accepted(tapBooster(stateOf(patternBoard(7, 7, { '3,3': '-', '3,0': '#' })), at(3, 3), createRng(1)));
    expect(clearedCells(result)).toEqual(row(3).slice(1));
  });

  it('a bomb clears the 3×3 around it, clipped at the edge', () => {
    const middle = accepted(tapBooster(stateOf(patternBoard(7, 7, { '3,3': '@' })), at(3, 3), createRng(1)));
    expect(clearedCells(middle)).toEqual(block(at(3, 3), 1));
    const corner = accepted(tapBooster(stateOf(patternBoard(7, 7, { '0,0': '@' })), at(0, 0), createRng(1)));
    expect(clearedCells(corner)).toEqual([at(0, 0), at(0, 1), at(1, 0), at(1, 1)]);
  });

  it('a rainbow clears every piece of the most common type', () => {
    const board = patternBoard(7, 7, { '3,3': '*' });
    const type = mostCommonType(board)!;
    const result = accepted(tapBooster(stateOf(board), at(3, 3), createRng(1)));
    const fire = result.steps[0].fires[0][0];
    expect(fire.colorType).toBe(type);
    const expected = playablePositions(board).filter((p) => board.cells[p.row][p.col]?.type === type);
    expect(clearedCells(result)).toEqual(sorted([at(3, 3), ...expected]));
  });

  it('a helicopter clears the + around it, then flies to one more piece', () => {
    const result = accepted(tapBooster(stateOf(patternBoard(7, 7, { '3,3': '^' })), at(3, 3), createRng(1)));
    const fire = result.steps[0].fires[0][0];
    expect(fire.kind).toBe('helicopter');
    const plus = [at(2, 3), at(3, 2), at(3, 4), at(4, 3)];
    expect(sorted(fire.launch!)).toEqual(plus);
    expect(fire.target).toBeDefined();
    expect(plus).not.toContainEqual(fire.target); // never wasted on a cell the takeoff cleared
    expect(clearedCells(result)).toEqual(sorted([at(3, 3), ...plus, fire.target!]));
  });

  it("a helicopter in a corner clears what's left of its +", () => {
    const result = accepted(tapBooster(stateOf(patternBoard(7, 7, { '0,0': '^' })), at(0, 0), createRng(1)));
    expect(sorted(result.steps[0].fires[0][0].launch!)).toEqual([at(0, 1), at(1, 0)]);
    expect(result.steps[0].cleared).toHaveLength(4); // itself + 2 neighbors + target
  });

  it('a helicopter goes for a piece the level goal needs', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const board = patternBoard(7, 7, { '3,3': '^' });
      const result = accepted(tapBooster(stateOf(board), at(3, 3), createRng(seed), { goalTypes: ['bull'] }));
      const target = result.steps[0].fires[0][0].target!;
      expect(board.cells[target.row][target.col]?.type).toBe('bull');
    }
  });

  it('uses a move, scores, and settles the board', () => {
    const result = accepted(tapBooster(stateOf(patternBoard(7, 7, { '3,3': '-' })), at(3, 3), createRng(1)));
    expect(result.state.movesMade).toBe(1);
    expect(result.steps[0].points).toBe(70);
    expect(result.state.score).toBe(result.points);
    expect(isFull(result.state.board)).toBe(true);
    expect(findMatches(result.state.board)).toEqual([]);
  });

  it('refuses a tap on a plain piece, without using a move', () => {
    const state = stateOf(patternBoard(7, 7));
    const result = tapBooster(state, at(3, 3), createRng(1));
    expect(result.accepted).toBe(false);
    if (!result.accepted) expect(result.reason).toBe('not-booster');
    expect(result.state).toBe(state);
  });
});

describe('swapping a booster with a piece', () => {
  it('fires the booster where it lands', () => {
    // The vertical rocket moves from column 3 to column 4, so column 4 clears.
    const board = patternBoard(7, 7, { '3,3': '|' });
    const result = accepted(makeMove(stateOf(board), at(3, 3), at(3, 4), createRng(1)));
    expect(result.steps[0].fires[0][0].origin).toEqual(at(3, 4));
    expect(clearedCells(result)).toEqual(col(4));
  });

  it('a rainbow clears every piece of the type it was swapped with', () => {
    const board = patternBoard(7, 7, { '3,3': '*' });
    const type = board.cells[3][4]!.type!;
    const result = accepted(makeMove(stateOf(board), at(3, 4), at(3, 3), createRng(1)));
    expect(result.steps[0].fires[0][0].colorType).toBe(type);
    const sameType = result.steps[0].cleared.filter((c) => c.piece.type === type);
    const onBoard = playablePositions(board).filter((p) => board.cells[p.row][p.col]?.type === type);
    expect(sameType).toHaveLength(onBoard.length);
    expect(result.steps[0].cleared).toHaveLength(onBoard.length + 1); // + the rainbow
  });

  it('is always allowed, even when it makes no match', () => {
    const board = patternBoard(7, 7, { '3,3': '@' });
    expect(checkSwap(board, at(3, 3), at(3, 4))).toBeNull();
    expect(checkSwap(board, at(2, 3), at(3, 3))).toBeNull();
  });
});

describe('chain reactions', () => {
  it('a booster caught in a blast fires in the next wave', () => {
    const board = patternBoard(7, 7, { '3,0': '-', '3,5': '@' });
    const result = accepted(tapBooster(stateOf(board), at(3, 0), createRng(1)));
    const waves = result.steps[0].fires;
    expect(waves).toHaveLength(2);
    expect(waves[1][0]).toMatchObject({ kind: 'bomb', origin: at(3, 5) });
    const all = sorted([...row(3), ...block(at(3, 5), 1)]).filter(
      (p, i, arr) => i === 0 || p.row !== arr[i - 1].row || p.col !== arr[i - 1].col,
    );
    expect(clearedCells(result)).toEqual(all);
  });

  it('never fires the same booster twice', () => {
    // Two rockets on the same row catch each other; each fires once.
    const board = patternBoard(7, 7, { '3,0': '-', '3,6': '|' });
    const result = accepted(tapBooster(stateOf(board), at(3, 0), createRng(1)));
    const fires = result.steps[0].fires.flat();
    expect(fires.map((f) => f.origin)).toEqual([at(3, 0), at(3, 6)]);
    const ids = result.steps[0].cleared.map((c) => c.piece.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('a caught rainbow clears the most common type left', () => {
    const board = patternBoard(7, 7, { '3,0': '-', '3,6': '*' });
    const result = accepted(tapBooster(stateOf(board), at(3, 0), createRng(1)));
    const rainbow = result.steps[0].fires[1][0];
    expect(rainbow.kind).toBe('rainbow');
    // Most common among the pieces the rocket left standing.
    expect(rainbow.colorType).toBe(mostCommonType(board, (p) => p.row === 3));
  });
});

describe('boosters and the no-move shuffle', () => {
  it('a board with a booster always has a move', () => {
    // No piece appears 3 times, so no swap can match, but the booster can be tapped.
    expect(hasValidMove(parseBoard(['CWM', 'DNB', 'CWM']))).toBe(false);
    expect(hasValidMove(parseBoard(['CWM', 'D@B', 'CWM']))).toBe(true);
  });
});
