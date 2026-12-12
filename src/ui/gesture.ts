import { areAdjacent, type Pos, type Swap } from '../engine';

export type Direction = 'up' | 'down' | 'left' | 'right';

/** Which way a drag went, or null if it hasn't gone far enough yet. Ties go horizontal. */
export function swipeDirection(dx: number, dy: number, threshold: number): Direction | null {
  if (Math.max(Math.abs(dx), Math.abs(dy)) < threshold) return null;
  if (Math.abs(dx) >= Math.abs(dy)) return dx > 0 ? 'right' : 'left';
  return dy > 0 ? 'down' : 'up';
}

export function neighbor(pos: Pos, dir: Direction): Pos {
  switch (dir) {
    case 'up':
      return { row: pos.row - 1, col: pos.col };
    case 'down':
      return { row: pos.row + 1, col: pos.col };
    case 'left':
      return { row: pos.row, col: pos.col - 1 };
    case 'right':
      return { row: pos.row, col: pos.col + 1 };
  }
}

/** The cell under a point in board-local CSS px, or null if it's off the board. */
export function cellAt(x: number, y: number, cell: number, rows: number, cols: number): Pos | null {
  const col = Math.floor(x / cell);
  const row = Math.floor(y / cell);
  if (row < 0 || row >= rows || col < 0 || col >= cols) return null;
  return { row, col };
}

export interface TapResult {
  selected: Pos | null;
  swap: Swap | null;
  /** A booster to fire where it stands. */
  fire: Pos | null;
}

/**
 * Tap-tap swapping: tap a piece to pick it up, then tap a neighbor to swap.
 * Tapping it again puts it down; tapping a piece further away picks that one up instead.
 * Tapping a booster fires it, unless it's the neighbor of the piece you picked up (then they swap).
 */
export function tapCell(selected: Pos | null, tapped: Pos, hasPiece: boolean, isBooster = false): TapResult {
  const none = { selected: null, swap: null, fire: null };
  if (!hasPiece) return none;
  if (selected && selected.row === tapped.row && selected.col === tapped.col) return none;
  if (selected && areAdjacent(selected, tapped)) return { ...none, swap: { a: selected, b: tapped } };
  if (isBooster) return { ...none, fire: tapped };
  return { ...none, selected: tapped };
}
