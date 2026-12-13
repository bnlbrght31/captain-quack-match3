import { describe, expect, it } from 'vitest';
import { createRng, findMatches, hasValidMove, isFull, PIECE_TYPES } from '../engine';
import { levelPieceTypes, startLevel } from '../game/level';
import { getLevel, LEVEL_SECTIONS, LEVELS, seaEnds } from './index';

describe('the levels in levels.json', () => {
  it('has 300 levels numbered 1 to 300, in 21 seas', () => {
    expect(LEVELS).toHaveLength(300);
    LEVELS.forEach((l, i) => expect(l.id).toBe(i + 1));
    expect(getLevel(300)?.id).toBe(300);
    expect(getLevel(301)).toBeUndefined();
    expect(LEVEL_SECTIONS).toHaveLength(21);
    expect(seaEnds().at(-1)).toBe(300);
  });

  it('introduces one new item per sea from 76 on: its first three levels use only that item', () => {
    // The letter (or level field) each sea from 76 brings in.
    const marks: ((l: (typeof LEVELS)[number]) => boolean)[] = [
      'h', 'kK', 'v', 'u', 'x', 'o', 'r', 'j', 'a', 'q',
    ].map((letters) => (l) => !!l.items?.some((r) => [...letters].some((ch) => r.includes(ch))));
    marks.push((l) => !!l.flow, (l) => !!l.portals, (l) => !!l.jigsaw);
    marks.push(...['l', 'y'].map((ch) => (l: (typeof LEVELS)[number]) => !!l.items?.some((r) => r.includes(ch))));
    marks.forEach((has, sea) => {
      const first = 76 + sea * 15;
      for (const l of LEVELS) if (has(l)) expect(l.id, `sea ${sea + 7}`).toBeGreaterThanOrEqual(first);
      for (let i = 0; i < 3; i++) {
        const l = getLevel(first + i)!;
        expect(has(l), `level ${l.id}`).toBe(true);
        const others = marks.filter((m, j) => j !== sea && m(l));
        expect(others, `level ${l.id} mixes in a later item`).toEqual([]);
      }
    });
  });

  it('brings paint in at Paint Bay (61–75): every level there paints, and no paint level has sand', () => {
    for (const level of LEVELS) {
      const paints = level.items?.some((r) => /[pP]/.test(r)) ?? false;
      if (level.id >= 61 && level.id <= 75) expect(paints, `level ${level.id}`).toBe(true);
      if (level.id < 61) expect(paints, `level ${level.id}`).toBe(false);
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

  it('puts items only in the item seas (31 on), each with an items goal it can meet', () => {
    for (const level of LEVELS) {
      if (level.id <= 30) expect(level.items).toBeUndefined();
      else expect(level.goal.type).toBe('items');
    }
  });

  it('deals a fair board for every level, every time', { timeout: 120_000 }, () => {
    for (const level of LEVELS) {
      // Ten deals each for the hand-made levels, three for the generated ones (there are many).
      for (let seed = 1; seed <= (level.id <= 75 ? 10 : 3); seed++) {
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
