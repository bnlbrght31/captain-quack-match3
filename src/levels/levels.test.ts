import { describe, expect, it } from 'vitest';
import { createRng, findMatches, hasValidMove, isFull, PIECE_TYPES } from '../engine';
import { levelPieceTypes, startLevel } from '../game/level';
import { getLevel, LEVELS } from './index';

describe('the 30 levels in levels.json', () => {
  it('has 30 levels numbered 1 to 30', () => {
    expect(LEVELS).toHaveLength(30);
    LEVELS.forEach((l, i) => expect(l.id).toBe(i + 1));
    expect(getLevel(30)?.id).toBe(30);
    expect(getLevel(31)).toBeUndefined();
  });

  it('deals a fair board for every level, every time', () => {
    for (const level of LEVELS) {
      for (let seed = 1; seed <= 10; seed++) {
        const run = startLevel(level, createRng(seed * 31 + level.id));
        expect(isFull(run.state.board)).toBe(true);
        expect(findMatches(run.state.board)).toEqual([]);
        expect(hasValidMove(run.state.board)).toBe(true);
      }
    }
  });

  it('keeps levels 1–10 gentle: no more than 5 kinds of piece and plenty of moves', () => {
    for (const level of LEVELS.slice(0, 10)) {
      expect(typeof level.pieces === 'number' ? level.pieces : level.pieces.length).toBeLessThanOrEqual(5);
      expect(level.moves).toBeGreaterThanOrEqual(15);
    }
  });

  it('shows every animal early: each is on at least 6 of levels 1–10 and a goal at least once', () => {
    const early = LEVELS.slice(0, 10);
    for (const animal of PIECE_TYPES) {
      expect(early.filter((l) => levelPieceTypes(l).includes(animal)).length, animal).toBeGreaterThanOrEqual(6);
      expect(
        early.some((l) => l.goal.type === 'collect' && l.goal.targets.some((t) => t.piece === animal)),
        animal,
      ).toBe(true);
    }
  });

  it('has a name for every level', () => {
    for (const level of LEVELS) expect(level.name?.length).toBeGreaterThan(0);
  });
});
