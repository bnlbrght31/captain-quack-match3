import { describe, expect, it } from 'vitest';
import { mostCommonType } from './blast';
import { playablePositions } from './board';
import { comboKind } from './combos';
import { makeMove, type GameState, type MoveResult } from './game';
import { createRng } from './rng';
import { at, patternBoard, sorted } from './test-helpers';
import type { Board, Pos } from './types';

// Every combo: two boosters side by side at (3,3) and (3,4) on a 7×7 board, and the
// player drags the one at (3,3) onto (3,4). The combo is centered where it lands, (3,4).
const A = at(3, 3);
const B = at(3, 4);

const stateOf = (board: Board): GameState => ({ board, score: 0, movesMade: 0 });

function play(first: string, second: string, seed = 1, goalTypes?: ('bull' | 'cow')[]) {
  const board = patternBoard(7, 7, { '3,3': first, '3,4': second });
  const result: MoveResult = makeMove(stateOf(board), A, B, createRng(seed), goalTypes ? { goalTypes } : {});
  if (!result.accepted) throw new Error(`rejected: ${result.reason}`);
  return { board, result, step: result.steps[0] };
}

const cells = (positions: Pos[]) => sorted(positions);
const rect = (r0: number, r1: number, c0: number, c1: number): Pos[] => {
  const out: Pos[] = [];
  for (let r = Math.max(r0, 0); r <= Math.min(r1, 6); r++)
    for (let c = Math.max(c0, 0); c <= Math.min(c1, 6); c++) out.push(at(r, c));
  return out;
};
const dedupe = (positions: Pos[]) =>
  sorted(positions).filter((p, i, arr) => i === 0 || p.row !== arr[i - 1].row || p.col !== arr[i - 1].col);
const clearedOf = (step: { cleared: { pos: Pos }[] }) => cells(step.cleared.map((c) => c.pos));
/** The + a helicopter clears as it takes off from B (A is the other booster, already used up). */
const PLUS_B = [at(2, 4), at(3, 3), at(3, 5), at(4, 4)];

describe('comboKind', () => {
  it('names a pair the same whichever booster moved', () => {
    expect(comboKind('bomb', 'rainbow')).toBe('rainbow+bomb');
    expect(comboKind('rainbow', 'bomb')).toBe('rainbow+bomb');
    expect(comboKind('bomb', 'rocket')).toBe('rocket+bomb');
    expect(comboKind('bomb', 'helicopter')).toBe('helicopter+bomb');
    expect(comboKind('rocket', 'helicopter')).toBe('helicopter+rocket');
  });
});

describe('booster combos (the spec table)', () => {
  it('Rainbow + Rainbow clears the whole board', () => {
    const { result, step } = play('*', '*');
    expect(result.combo).toBe('rainbow+rainbow');
    expect(step.fires[0][0].kind).toBe('board');
    expect(clearedOf(step)).toEqual(rect(0, 6, 0, 6));
  });

  for (const [symbol, kind] of [
    ['@', 'bomb'],
    ['-', 'rocket'],
    ['^', 'helicopter'],
  ] as const) {
    it(`Rainbow + ${kind}: every piece of the most common type turns into a ${kind}, then they all fire`, () => {
      const { result, step } = play('*', symbol);
      expect(result.combo).toBe(`rainbow+${kind}`);
      const type = mostCommonType(result.swapped)!;
      const ofType = playablePositions(result.swapped).filter((p) => result.swapped.cells[p.row][p.col]?.type === type);
      expect(step.conversions.map((c) => c.pos)).toEqual(ofType);
      expect(step.conversions.every((c) => c.from.type === type && c.to.booster === kind)).toBe(true);
      // Every converted booster fires in the first wave.
      expect(cells(step.fires[0].map((f) => f.origin))).toEqual(cells(ofType));
      expect(step.fires[0].every((f) => f.kind === kind)).toBe(true);
    });
  }

  it('Rainbow + Bomb: the converted bombs each clear their 3×3', () => {
    const { step } = play('*', '@');
    const expected = dedupe([A, B, ...step.conversions.flatMap((c) => rect(c.pos.row - 1, c.pos.row + 1, c.pos.col - 1, c.pos.col + 1))]);
    // Bombs can also catch other boosters, but this board has none, so it's exactly these.
    expect(clearedOf(step)).toEqual(expected);
  });

  it('Rainbow + Helicopter: each converted helicopter flies to a different piece', () => {
    const { step } = play('*', '^');
    const targets = step.fires[0].map((f) => f.target!);
    expect(targets.every(Boolean)).toBe(true);
    expect(new Set(targets.map((t) => `${t.row},${t.col}`)).size).toBe(targets.length);
  });

  it('Bomb + Bomb is a 5×5 blast', () => {
    const { result, step } = play('@', '@');
    expect(result.combo).toBe('bomb+bomb');
    expect(step.fires[0][0]).toMatchObject({ kind: 'bigBomb', origin: B });
    expect(clearedOf(step)).toEqual(rect(1, 5, 2, 6));
  });

  it('Rocket + Bomb clears 3 rows and 3 columns centered on the swap', () => {
    const { result, step } = play('-', '@');
    expect(result.combo).toBe('rocket+bomb');
    expect(step.fires[0][0]).toMatchObject({ kind: 'bigCross', origin: B });
    expect(clearedOf(step)).toEqual(dedupe([...rect(2, 4, 0, 6), ...rect(0, 6, 3, 5)]));
  });

  it('Rocket + Rocket clears one full row and one full column (a cross)', () => {
    const { result, step } = play('-', '|');
    expect(result.combo).toBe('rocket+rocket');
    expect(step.fires[0][0]).toMatchObject({ kind: 'cross', origin: B });
    expect(clearedOf(step)).toEqual(dedupe([...rect(3, 3, 0, 6), ...rect(0, 6, 4, 4)]));
  });

  it('Helicopter + Bomb: the helicopter carries the bomb to a goal piece and fires it there', () => {
    for (let seed = 1; seed <= 10; seed++) {
      const { board, result, step } = play('^', '@', seed, ['bull']);
      expect(result.combo).toBe('helicopter+bomb');
      const fire = step.fires[0][0];
      expect(fire).toMatchObject({ kind: 'helicopter', carried: 'bomb' });
      const t = fire.target!;
      expect(result.swapped.cells[t.row][t.col]?.type ?? board.cells[t.row][t.col]?.type).toBe('bull');
      expect(sorted(fire.launch!)).toEqual(PLUS_B);
      expect(cells(fire.area)).toEqual(dedupe([...PLUS_B, ...rect(t.row - 1, t.row + 1, t.col - 1, t.col + 1)]));
      expect(clearedOf(step)).toEqual(dedupe([A, B, ...fire.area]));
    }
  });

  it('Helicopter + Rocket: the helicopter carries the rocket to a goal piece and fires it there', () => {
    const { result, step } = play('^', '|', 3, ['cow']);
    expect(result.combo).toBe('helicopter+rocket');
    const fire = step.fires[0][0];
    expect(fire).toMatchObject({ kind: 'helicopter', carried: 'rocket', orientation: 'vertical' });
    const t = fire.target!;
    expect(result.swapped.cells[t.row][t.col]?.type).toBe('cow');
    expect(cells(fire.area)).toEqual(dedupe([...PLUS_B, ...rect(0, 6, t.col, t.col)]));
  });

  it('Helicopter + Helicopter launches three helicopters at different goal pieces', () => {
    const { result, step } = play('^', '^', 1, ['bull']);
    expect(result.combo).toBe('helicopter+helicopter');
    expect(step.fires[0]).toHaveLength(3);
    const targets = step.fires[0].map((f) => f.target!);
    expect(new Set(targets.map((t) => `${t.row},${t.col}`)).size).toBe(3);
    for (const t of targets) {
      expect(result.swapped.cells[t.row][t.col]?.type).toBe('bull');
      expect(PLUS_B).not.toContainEqual(t);
    }
    // Two helicopters, the 3 new cells of the takeoff + (A was a helicopter), and 3 targets.
    expect(step.cleared).toHaveLength(8);
  });

  it('works whichever booster is dragged onto the other', () => {
    const board = patternBoard(7, 7, { '3,3': '@', '3,4': '*' });
    const result = makeMove(stateOf(board), A, B, createRng(1));
    expect(result.accepted && result.combo).toBe('rainbow+bomb');
  });

  it('uses up both swapped boosters and counts as one move', () => {
    const { board, result, step } = play('-', '@');
    const ids = [board.cells[3][3]!.id, board.cells[3][4]!.id];
    for (const id of ids) expect(step.cleared.some((c) => c.piece.id === id)).toBe(true);
    expect(result.state.movesMade).toBe(1);
  });
});
