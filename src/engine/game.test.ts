import { describe, expect, it } from 'vitest';
import { boardToString, isFull, parseBoard } from './board';
import { makeMove, newGame, type GameState } from './game';
import { isFairBoard } from './generate';
import { findMatches } from './match';
import { findHint } from './moves';
import { createRng } from './rng';
import { at, hasUniqueIds } from './test-helpers';

// Swapping (0,1) with (1,1) makes C C C on the top row.
const START = ['CWCMD', 'MCWNB', 'DNBWM'];
const stateFrom = (lines: string[]): GameState => ({ board: parseBoard(lines), score: 0, movesMade: 0 });

describe('newGame', () => {
  it('starts at zero on a fair board', () => {
    const state = newGame(createRng(1));
    expect(state.score).toBe(0);
    expect(state.movesMade).toBe(0);
    expect(isFairBoard(state.board)).toBe(true);
  });
});

describe('makeMove', () => {
  it('snaps back a swap that makes no match, without using a move', () => {
    const state = stateFrom(START);
    const result = makeMove(state, at(0, 3), at(0, 4), createRng(1));
    expect(result.accepted).toBe(false);
    if (!result.accepted) expect(result.reason).toBe('no-match');
    expect(result.state).toBe(state);
  });

  it('rejects cells that are not neighbors', () => {
    const result = makeMove(stateFrom(START), at(0, 0), at(2, 2), createRng(1));
    expect(result.accepted).toBe(false);
    if (!result.accepted) expect(result.reason).toBe('not-adjacent');
  });

  it('plays a valid swap: clears, scores, counts the move and settles', () => {
    const result = makeMove(stateFrom(START), at(0, 1), at(1, 1), createRng(1));
    expect(result.accepted).toBe(true);
    if (!result.accepted) return;
    expect(boardToString(result.swapped).split('\n')[0]).toBe('CCCMD');
    expect(result.steps[0].cleared.map((c) => c.piece.type)).toEqual(['captain', 'captain', 'captain']);
    expect(result.points).toBeGreaterThanOrEqual(30);
    expect(result.state.score).toBe(result.points);
    expect(result.state.movesMade).toBe(1);
    expect(isFairBoard(result.state.board)).toBe(true);
  });

  it('does not change the state it was given', () => {
    const state = stateFrom(START);
    const snapshot = JSON.stringify(state);
    makeMove(state, at(0, 1), at(1, 1), createRng(1));
    expect(JSON.stringify(state)).toBe(snapshot);
  });

  it('keeps the board fair through long games, shuffling when stuck', () => {
    // Small boards with all six pieces run out of moves often, so this exercises the shuffle.
    let shuffles = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const rng = createRng(seed);
      let state = newGame(rng, { rows: 5, cols: 5 });
      for (let move = 0; move < 40; move++) {
        const hint = findHint(state.board, rng);
        expect(hint).not.toBeNull();
        const result = makeMove(state, hint!.a, hint!.b, rng);
        expect(result.accepted).toBe(true);
        if (!result.accepted) break;

        expect(result.points).toBeGreaterThan(0);
        expect(result.state.score).toBe(state.score + result.points);
        expect(result.state.movesMade).toBe(state.movesMade + 1);
        expect(isFull(result.state.board)).toBe(true);
        expect(findMatches(result.state.board)).toEqual([]);
        expect(isFairBoard(result.state.board)).toBe(true);
        expect(hasUniqueIds(result.state.board)).toBe(true);
        if (result.shuffle) shuffles++;
        state = result.state;
      }
    }
    expect(shuffles).toBeGreaterThan(0);
  });
});
