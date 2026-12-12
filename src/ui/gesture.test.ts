import { describe, expect, it } from 'vitest';
import { cellAt, neighbor, swipeDirection, tapCell } from './gesture';

const at = (row: number, col: number) => ({ row, col });

describe('swipeDirection', () => {
  it('ignores small drags', () => {
    expect(swipeDirection(5, -4, 12)).toBeNull();
  });

  it('picks the dominant axis', () => {
    expect(swipeDirection(20, 5, 12)).toBe('right');
    expect(swipeDirection(-20, 5, 12)).toBe('left');
    expect(swipeDirection(3, 20, 12)).toBe('down');
    expect(swipeDirection(3, -20, 12)).toBe('up');
  });

  it('counts a drag exactly at the threshold, and breaks a diagonal tie horizontally', () => {
    expect(swipeDirection(12, 0, 12)).toBe('right');
    expect(swipeDirection(15, 15, 12)).toBe('right');
  });
});

describe('neighbor', () => {
  it('steps one cell in each direction', () => {
    expect(neighbor(at(3, 3), 'up')).toEqual(at(2, 3));
    expect(neighbor(at(3, 3), 'down')).toEqual(at(4, 3));
    expect(neighbor(at(3, 3), 'left')).toEqual(at(3, 2));
    expect(neighbor(at(3, 3), 'right')).toEqual(at(3, 4));
  });
});

describe('cellAt', () => {
  it('maps a point to its cell', () => {
    expect(cellAt(0, 0, 50, 8, 8)).toEqual(at(0, 0));
    expect(cellAt(49.9, 99.9, 50, 8, 8)).toEqual(at(1, 0));
    expect(cellAt(399, 399, 50, 8, 8)).toEqual(at(7, 7));
  });

  it('returns null off the board', () => {
    expect(cellAt(-1, 10, 50, 8, 8)).toBeNull();
    expect(cellAt(400, 10, 50, 8, 8)).toBeNull();
    expect(cellAt(10, 400, 50, 8, 8)).toBeNull();
  });
});

describe('tapCell (tap one piece, then a neighbor)', () => {
  it('picks up the first piece tapped', () => {
    expect(tapCell(null, at(2, 2), true)).toEqual({ selected: at(2, 2), swap: null });
  });

  it('swaps with a neighbor on the second tap', () => {
    expect(tapCell(at(2, 2), at(2, 3), true)).toEqual({ selected: null, swap: { a: at(2, 2), b: at(2, 3) } });
  });

  it('puts the piece down when tapped again', () => {
    expect(tapCell(at(2, 2), at(2, 2), true)).toEqual({ selected: null, swap: null });
  });

  it('switches to a piece that is not a neighbor', () => {
    expect(tapCell(at(2, 2), at(5, 5), true)).toEqual({ selected: at(5, 5), swap: null });
    expect(tapCell(at(2, 2), at(3, 3), true)).toEqual({ selected: at(3, 3), swap: null }); // diagonal
  });

  it('drops the selection when an empty or blocked cell is tapped', () => {
    expect(tapCell(at(2, 2), at(2, 3), false)).toEqual({ selected: null, swap: null });
  });
});
