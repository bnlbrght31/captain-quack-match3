import type { Board, Orientation, PieceType, Pos } from './types';

/** A straight line of 3+ identical pieces. */
export interface Run {
  type: PieceType;
  orientation: Orientation;
  cells: Pos[];
}

/** A 2×2 block of identical pieces: top-left, top-right, bottom-left, bottom-right. */
export interface Square {
  type: PieceType;
  cells: Pos[];
}

/**
 * A match: runs and squares of the same piece that share cells. A plain line is one run;
 * a T or L shape is a horizontal and a vertical run crossing. The shapes decide which
 * booster the match makes (see boosters.ts).
 */
export interface MatchGroup {
  type: PieceType;
  cells: Pos[];
  runs: Run[];
  squares: Square[];
}

export const MIN_RUN = 3;

/** The color of the piece at (row, col), or undefined for empty, blocked and booster cells. */
function colorAt(board: Board, row: number, col: number): PieceType | undefined {
  const p = board.cells[row][col];
  return p && !p.bubble ? p.type : undefined; // bubbled pieces don't match
}

/** Every straight run of 3+ identical pieces. Runs stop at empty, blocked and booster cells. */
export function findRuns(board: Board): Run[] {
  const runs: Run[] = [];

  const scanLine = (cellAt: (i: number) => Pos, length: number, orientation: Orientation) => {
    let start = 0;
    for (let i = 1; i <= length; i++) {
      const prev = cellAt(i - 1);
      const prevType = colorAt(board, prev.row, prev.col);
      let continues = false;
      if (i < length && prevType) {
        const cur = cellAt(i);
        continues = colorAt(board, cur.row, cur.col) === prevType;
      }
      if (!continues) {
        if (prevType && i - start >= MIN_RUN) {
          const cells: Pos[] = [];
          for (let k = start; k < i; k++) cells.push(cellAt(k));
          runs.push({ type: prevType, orientation, cells });
        }
        start = i;
      }
    }
  };

  for (let row = 0; row < board.rows; row++) {
    scanLine((col) => ({ row, col }), board.cols, 'horizontal');
  }
  for (let col = 0; col < board.cols; col++) {
    scanLine((row) => ({ row, col }), board.rows, 'vertical');
  }
  return runs;
}

/** Every 2×2 block of identical pieces (overlapping blocks are all listed). */
export function findSquares(board: Board): Square[] {
  const squares: Square[] = [];
  for (let row = 0; row + 1 < board.rows; row++) {
    for (let col = 0; col + 1 < board.cols; col++) {
      const type = colorAt(board, row, col);
      if (
        type &&
        colorAt(board, row, col + 1) === type &&
        colorAt(board, row + 1, col) === type &&
        colorAt(board, row + 1, col + 1) === type
      ) {
        squares.push({
          type,
          cells: [
            { row, col },
            { row, col: col + 1 },
            { row: row + 1, col },
            { row: row + 1, col: col + 1 },
          ],
        });
      }
    }
  }
  return squares;
}

/** All matches on the board, with runs and squares that share cells merged into one group. */
export function findMatches(board: Board): MatchGroup[] {
  const runs = findRuns(board);
  const squares = findSquares(board);
  const shapes: { type: PieceType; cells: Pos[]; run?: Run; square?: Square }[] = [
    ...runs.map((run) => ({ type: run.type, cells: run.cells, run })),
    ...squares.map((square) => ({ type: square.type, cells: square.cells, square })),
  ];
  if (shapes.length === 0) return [];

  // Union-find over shapes: two shapes join when they share a cell.
  const parent = shapes.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  const ownerOfCell = new Map<number, number>();
  shapes.forEach((shape, i) => {
    for (const p of shape.cells) {
      const key = p.row * board.cols + p.col;
      const owner = ownerOfCell.get(key);
      if (owner === undefined) ownerOfCell.set(key, i);
      else parent[find(i)] = find(owner);
    }
  });

  const groups = new Map<number, MatchGroup>();
  shapes.forEach((shape, i) => {
    const root = find(i);
    let group = groups.get(root);
    if (!group) {
      group = { type: shape.type, cells: [], runs: [], squares: [] };
      groups.set(root, group);
    }
    if (shape.run) group.runs.push(shape.run);
    if (shape.square) group.squares.push(shape.square);
  });

  for (const group of groups.values()) {
    const seen = new Set<number>();
    for (const shape of [...group.runs, ...group.squares]) {
      for (const p of shape.cells) {
        const key = p.row * board.cols + p.col;
        if (!seen.has(key)) {
          seen.add(key);
          group.cells.push(p);
        }
      }
    }
    group.cells.sort((a, b) => a.row - b.row || a.col - b.col);
  }
  return [...groups.values()];
}

/** Every distinct cell that's part of some match. */
export function matchedCells(groups: MatchGroup[]): Pos[] {
  return groups.flatMap((g) => g.cells);
}
