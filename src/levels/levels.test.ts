import { describe, expect, it } from 'vitest';
import { createRng, findMatches, hasValidMove, isFull, PIECE_TYPES } from '../engine';
import { levelPieceTypes, startLevel } from '../game/level';
import { getLevel, LEVELS } from './index';

describe('the levels in levels.json', () => {
  it('has 75 levels numbered 1 to 75', () => {
    expect(LEVELS).toHaveLength(75);
    LEVELS.forEach((l, i) => expect(l.id).toBe(i + 1));
    expect(getLevel(75)?.id).toBe(75);
    expect(getLevel(76)).toBeUndefined();
  });

  it('keeps paint for Paint Bay (61–75): every level there paints, and none has sand', () => {
    for (const level of LEVELS) {
      const paints = level.items?.some((r) => /[pP]/.test(r)) ?? false;
      expect(paints, `level ${level.id}`).toBe(level.id >= 61);
      if (paints) {
        expect(level.goal.type === 'items' && level.goal.items.includes('paint')).toBe(true);
        expect(level.items!.some((r) => /[sB]/.test(r))).toBe(false);
      }
    }
  });

  it('keeps lost toys and seaweed for the fifth sea (46–60)', () => {
    for (const level of LEVELS) {
      const late = level.items?.some((r) => /[tg]/.test(r)) || (level.toys ?? 0) > 0;
      if (late) expect(level.id).toBeGreaterThanOrEqual(46);
    }
  });

  it('puts items only in the new seas (31–75), each with an items goal it can meet', () => {
    for (const level of LEVELS) {
      if (level.id <= 30) expect(level.items).toBeUndefined();
      else expect(level.goal.type).toBe('items');
    }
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
