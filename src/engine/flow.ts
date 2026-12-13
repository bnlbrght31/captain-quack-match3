// Currents: a level can make pieces flow up, left or right instead of down. Gravity only knows
// "down", so the board is turned until the flow points down, settled, and turned back.
import type { Board, Flow, Pos } from './types';

type Turn = Exclude<Flow, 'down'>;

/** Where a square of an R×C board lands once the board is turned so `flow` points down. */
export function toFlowPos(p: Pos, flow: Turn, rows: number, cols: number): Pos {
  if (flow === 'up') return { row: rows - 1 - p.row, col: cols - 1 - p.col };
  if (flow === 'left') return { row: cols - 1 - p.col, col: p.row };
  return { row: p.col, col: rows - 1 - p.row }; // right
}

/** The inverse: a square of the turned board back on the original R×C board. Works off the board too. */
export function fromFlow(p: Pos, flow: Turn, rows: number, cols: number): Pos {
  if (flow === 'up') return { row: rows - 1 - p.row, col: cols - 1 - p.col };
  if (flow === 'left') return { row: p.col, col: cols - 1 - p.row };
  return { row: rows - 1 - p.col, col: p.row }; // right
}

const GRIDS = ['playable', 'cells', 'sand', 'paint', 'suds', 'dock', 'jigsaw'] as const;

/**
 * Turn a board so `flow` points down (or, with `inverse`, turn a turned board back). The turned
 * board has no flow of its own, so gravity treats it as an ordinary board.
 */
export function toFlow(board: Board, flow: Turn, inverse = false): Board {
  const sideways = flow !== 'up';
  const rows = sideways ? board.cols : board.rows;
  const cols = sideways ? board.rows : board.cols;
  // Dimensions of the original (unturned) board, for the position maps.
  const origRows = inverse ? rows : board.rows;
  const origCols = inverse ? cols : board.cols;
  const map = (p: Pos) => (inverse ? fromFlow(p, flow, origRows, origCols) : toFlowPos(p, flow, origRows, origCols));
  const out: Board = { ...board, rows, cols };
  delete out.flow;
  for (const key of GRIDS) {
    const grid = board[key] as unknown[][] | undefined;
    if (!grid) continue;
    const turned: unknown[][] = Array.from({ length: rows }, () => Array(cols).fill(null));
    for (let r = 0; r < board.rows; r++) {
      for (let c = 0; c < board.cols; c++) {
        const to = map({ row: r, col: c });
        turned[to.row][to.col] = grid[r][c];
      }
    }
    (out as unknown as Record<string, unknown>)[key] = turned;
  }
  if (board.portals) out.portals = board.portals.map((p) => ({ from: map(p.from), to: map(p.to) }));
  return out;
}
