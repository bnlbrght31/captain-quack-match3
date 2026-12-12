import type { Board, PieceType, Pos } from './types';

export type Orientation = 'horizontal' | 'vertical';

/** A straight line of 3+ identical pieces. */
export interface Run {
  type: PieceType;
  orientation: Orientation;
  cells: Pos[];
}

/**
 * A match: one or more runs of the same piece that share cells. A plain line is one run;
 * a T or L shape is a horizontal and a vertical run crossing. Milestone 3 reads the runs
 * to decide which booster a match creates.
 */
export interface MatchGroup {
  type: PieceType;
  cells: Pos[];
  runs: Run[];
}

export const MIN_RUN = 3;

/** Every straight run of 3+ identical pieces. Runs stop at empty or blocked cells. */
export function findRuns(board: Board): Run[] {
  const runs: Run[] = [];

  const scanLine = (cellAt: (i: number) => Pos, length: number, orientation: Orientation) => {
    let start = 0;
    for (let i = 1; i <= length; i++) {
      const prev = cellAt(i - 1);
      const prevPiece = board.cells[prev.row][prev.col];
      let continues = false;
      if (i < length && prevPiece) {
        const cur = cellAt(i);
        const curPiece = board.cells[cur.row][cur.col];
        continues = curPiece !== null && curPiece.type === prevPiece.type;
      }
      if (!continues) {
        if (prevPiece && i - start >= MIN_RUN) {
          const cells: Pos[] = [];
          for (let k = start; k < i; k++) cells.push(cellAt(k));
          runs.push({ type: prevPiece.type, orientation, cells });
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

/** All matches on the board, with crossing runs merged into one group. */
export function findMatches(board: Board): MatchGroup[] {
  const runs = findRuns(board);
  if (runs.length === 0) return [];

  // Union-find over runs: two runs join when they share a cell.
  const parent = runs.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  const ownerOfCell = new Map<number, number>();
  runs.forEach((run, i) => {
    for (const p of run.cells) {
      const key = p.row * board.cols + p.col;
      const owner = ownerOfCell.get(key);
      if (owner === undefined) ownerOfCell.set(key, i);
      else parent[find(i)] = find(owner);
    }
  });

  const groups = new Map<number, MatchGroup>();
  runs.forEach((run, i) => {
    const root = find(i);
    let group = groups.get(root);
    if (!group) {
      group = { type: run.type, cells: [], runs: [] };
      groups.set(root, group);
    }
    group.runs.push(run);
  });

  for (const group of groups.values()) {
    const seen = new Set<number>();
    for (const run of group.runs) {
      for (const p of run.cells) {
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
