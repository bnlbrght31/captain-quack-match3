import { describe, expect, it } from 'vitest';
import { parseBoard } from './board';
import { boosterCell, boosterForGroup } from './boosters';
import { makeMove } from './game';
import { findMatches } from './match';
import { createRng } from './rng';
import { at } from './test-helpers';

const groupOf = (lines: string[]) => {
  const groups = findMatches(parseBoard(lines));
  expect(groups).toHaveLength(1);
  return groups[0];
};

describe('boosterForGroup (which booster a match makes)', () => {
  it('makes nothing for a plain line of 3', () => {
    expect(boosterForGroup(groupOf(['CCCW']))).toBeNull();
  });

  it('makes a rocket from 4 in a line, flying along the line', () => {
    expect(boosterForGroup(groupOf(['CCCCW']))).toEqual({ booster: 'rocket', orientation: 'horizontal' });
    expect(boosterForGroup(groupOf(['C', 'C', 'C', 'C']))).toEqual({ booster: 'rocket', orientation: 'vertical' });
  });

  it('makes a rainbow from 5 in a straight line', () => {
    expect(boosterForGroup(groupOf(['CCCCC']))).toEqual({ booster: 'rainbow' });
  });

  it('makes a bomb from a T or an L', () => {
    expect(boosterForGroup(groupOf(['CCC', 'WCM', 'NCB']))).toEqual({ booster: 'bomb' });
    expect(boosterForGroup(groupOf(['CWM', 'CMN', 'CCC']))).toEqual({ booster: 'bomb' });
  });

  it('makes a helicopter from a 2×2 square', () => {
    expect(boosterForGroup(groupOf(['CCW', 'CCM']))).toEqual({ booster: 'helicopter' });
    expect(boosterForGroup(groupOf(['CCW', 'CCC']))).toEqual({ booster: 'helicopter' }); // square + line of 3
  });

  describe('the stronger booster wins when a match fits more than one shape', () => {
    it('rainbow beats bomb (5 in a line with a stem)', () => {
      expect(boosterForGroup(groupOf(['CCCCC', 'WMCDN', 'NBCWM']))).toEqual({ booster: 'rainbow' });
    });

    it('bomb beats rocket (an L with a 4-long arm)', () => {
      expect(boosterForGroup(groupOf(['CWMD', 'CMNB', 'CCCC']))).toEqual({ booster: 'bomb' });
    });

    it('rocket beats helicopter (4 in a line on top of a square)', () => {
      expect(boosterForGroup(groupOf(['CCCC', 'CCWM']))).toEqual({ booster: 'rocket', orientation: 'horizontal' });
    });
  });
});

describe('boosterCell (where the booster appears)', () => {
  it('goes where the swapped piece landed', () => {
    expect(boosterCell(groupOf(['CCCCW']), [at(0, 3)])).toEqual(at(0, 3));
  });

  it('ignores swapped cells outside the match', () => {
    expect(boosterCell(groupOf(['CCCCW']), [at(0, 4)])).toEqual(at(0, 1));
  });

  it('in a cascade, sits where a T or L crosses', () => {
    expect(boosterCell(groupOf(['CCC', 'WCM', 'NCB']))).toEqual(at(0, 1));
    expect(boosterCell(groupOf(['CWM', 'CMN', 'CCC']))).toEqual(at(2, 0));
  });

  it("in a cascade, sits in the middle of a line or a square's bottom-left", () => {
    expect(boosterCell(groupOf(['CCCCC']))).toEqual(at(0, 2));
    expect(boosterCell(groupOf(['CCW', 'CCM']))).toEqual(at(1, 0));
  });
});

describe('making boosters in a real move', () => {
  it('leaves a rocket where the swapped piece landed and clears the rest', () => {
    // Swapping (0,2) and (1,2) makes C C C C on the top row.
    const state = { board: parseBoard(['CCWC', 'WMCM']), score: 0, movesMade: 0 };
    const result = makeMove(state, at(1, 2), at(0, 2), createRng(1));
    expect(result.accepted).toBe(true);
    if (!result.accepted) return;
    const first = result.steps[0];
    expect(first.created).toHaveLength(1);
    expect(first.created[0].pos).toEqual(at(0, 2));
    expect(first.created[0].piece).toMatchObject({ booster: 'rocket', orientation: 'horizontal' });
    expect(first.created[0].from).toHaveLength(4);
    expect(first.cleared.map((c) => c.piece.type)).toEqual(['captain', 'captain', 'captain', 'captain']);
    expect(first.board.cells[0][2]).toMatchObject({ booster: 'rocket' });
  });

  it('leaves a helicopter from a square made by a swap', () => {
    // Swapping (1,2) and (1,1) completes the 2×2 of C in the top-left corner.
    const state = { board: parseBoard(['CCW', 'CWC', 'MNB']), score: 0, movesMade: 0 };
    const result = makeMove(state, at(1, 2), at(1, 1), createRng(1));
    expect(result.accepted).toBe(true);
    if (!result.accepted) return;
    expect(result.steps[0].created.map((c) => [c.piece.booster, c.pos])).toEqual([['helicopter', at(1, 1)]]);
  });
});
