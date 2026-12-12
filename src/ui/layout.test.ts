import { describe, expect, it } from 'vitest';
import { fitCellSize } from './layout';

describe('fitCellSize', () => {
  it('fits the narrow side on a portrait phone', () => {
    // iPhone-ish: 390 wide minus gutters; plenty of height.
    expect(fitCellSize(338, 600, 8, 8, 96)).toBe(42);
  });

  it('fits the short side in landscape', () => {
    expect(fitCellSize(1000, 600, 8, 8, 96)).toBe(75);
  });

  it('never exceeds the maximum cell size', () => {
    expect(fitCellSize(3000, 3000, 8, 8, 96)).toBe(96);
  });

  it('handles non-square boards', () => {
    expect(fitCellSize(300, 600, 9, 6, 96)).toBe(50);
  });

  it('always returns at least 1px', () => {
    expect(fitCellSize(0, 0, 8, 8, 96)).toBe(1);
  });
});
