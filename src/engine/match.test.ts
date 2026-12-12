import { describe, expect, it } from 'vitest';
import { parseBoard } from './board';
import { findMatches, findRuns } from './match';
import { at } from './test-helpers';

describe('findMatches', () => {
  it('finds nothing on a board with no lines of 3', () => {
    expect(findMatches(parseBoard(['CWM', 'WMC', 'MCW']))).toEqual([]);
  });

  it('finds a horizontal line of 3', () => {
    const groups = findMatches(parseBoard(['CCCW', 'WMDN']));
    expect(groups).toHaveLength(1);
    expect(groups[0].type).toBe('captain');
    expect(groups[0].cells).toEqual([at(0, 0), at(0, 1), at(0, 2)]);
    expect(groups[0].runs).toHaveLength(1);
    expect(groups[0].runs[0].orientation).toBe('horizontal');
  });

  it('finds a vertical line of 4', () => {
    const groups = findMatches(parseBoard(['CW', 'CM', 'CD', 'CN', 'WB']));
    expect(groups).toHaveLength(1);
    expect(groups[0].cells).toEqual([at(0, 0), at(1, 0), at(2, 0), at(3, 0)]);
    expect(groups[0].runs[0].orientation).toBe('vertical');
  });

  it('finds a straight line of 5 as one run', () => {
    const groups = findMatches(parseBoard(['DDDDD', 'CWMNB']));
    expect(groups).toHaveLength(1);
    expect(groups[0].type).toBe('bigDino');
    expect(groups[0].cells).toHaveLength(5);
    expect(groups[0].runs).toHaveLength(1);
  });

  it('merges a T shape into one group of 5 cells with 2 runs', () => {
    const groups = findMatches(parseBoard(['CCC', 'WCM', 'NCB']));
    expect(groups).toHaveLength(1);
    expect(groups[0].cells).toEqual([at(0, 0), at(0, 1), at(0, 2), at(1, 1), at(2, 1)]);
    expect(groups[0].runs.map((r) => r.orientation).sort()).toEqual(['horizontal', 'vertical']);
  });

  it('merges an L shape into one group of 5 cells', () => {
    const groups = findMatches(parseBoard(['CWM', 'CMN', 'CCC']));
    expect(groups).toHaveLength(1);
    expect(groups[0].cells).toEqual([at(0, 0), at(1, 0), at(2, 0), at(2, 1), at(2, 2)]);
    expect(groups[0].runs).toHaveLength(2);
  });

  it('merges a + shape, counting the shared center once', () => {
    const groups = findMatches(parseBoard(['WCM', 'CCC', 'NCB']));
    expect(groups).toHaveLength(1);
    expect(groups[0].cells).toHaveLength(5);
  });

  it('keeps separate matches as separate groups', () => {
    const groups = findMatches(parseBoard(['CCCW', 'MNBW', 'DNBW']));
    expect(groups.map((g) => g.type).sort()).toEqual(['captain', 'cow']);
  });

  it('does not match across a blocked cell', () => {
    expect(findMatches(parseBoard(['CC#C']))).toEqual([]);
    expect(findMatches(parseBoard(['C', 'C', '#', 'C']))).toEqual([]);
  });

  it('does not match across an empty cell', () => {
    expect(findMatches(parseBoard(['CC.C']))).toEqual([]);
  });

  it('does not match different pieces', () => {
    expect(findMatches(parseBoard(['CCWCC']))).toEqual([]);
  });

  it('counts a 2×2 square as a match (it makes a helicopter)', () => {
    const groups = findMatches(parseBoard(['CCW', 'CCM']));
    expect(groups).toHaveLength(1);
    expect(groups[0].cells).toEqual([at(0, 0), at(0, 1), at(1, 0), at(1, 1)]);
    expect(groups[0].runs).toEqual([]);
    expect(groups[0].squares).toHaveLength(1);
  });

  it('merges a square with a line it touches', () => {
    // C C . / C C C : the square and the bottom row share two cells.
    const groups = findMatches(parseBoard(['CCW', 'CCC']));
    expect(groups).toHaveLength(1);
    expect(groups[0].cells).toHaveLength(5);
    expect(groups[0].runs).toHaveLength(1);
    expect(groups[0].squares).toHaveLength(1);
  });

  it('merges overlapping squares (a 2×3 block) into one group', () => {
    const groups = findMatches(parseBoard(['CCC', 'CCC']));
    expect(groups).toHaveLength(1);
    expect(groups[0].cells).toHaveLength(6);
    expect(groups[0].squares).toHaveLength(2);
  });

  it('never matches boosters, even three in a row', () => {
    expect(findMatches(parseBoard(['@@@', 'CWM']))).toEqual([]);
    expect(findMatches(parseBoard(['C@CC']))).toEqual([]);
  });

  it('finds a run that ends at the board edge', () => {
    const runs = findRuns(parseBoard(['WCCC']));
    expect(runs).toHaveLength(1);
    expect(runs[0].cells).toEqual([at(0, 1), at(0, 2), at(0, 3)]);
  });
});
