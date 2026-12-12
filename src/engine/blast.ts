import { cloneBoard, isPlayable, playablePositions } from './board';
import { pick, type Rng } from './rng';
import type { Board, BoosterPiece, ItemKind, Orientation, Piece, PieceType, Pos } from './types';

/** What a firing booster (or booster combo) does. */
export type FireKind =
  | 'rocket' // one row or column
  | 'bomb' // 3×3
  | 'bigBomb' // 5×5 (bomb + bomb)
  | 'rainbow' // every piece of one type
  | 'helicopter' // clears the + around it, then flies to one piece (maybe carrying a bomb or rocket)
  | 'cross' // one row and one column (rocket + rocket)
  | 'bigCross' // three rows and three columns (rocket + bomb)
  | 'board' // everything (rainbow + rainbow)
  | 'pickaxe' // one cell (panel booster)
  | 'anchor'; // one column, dropped from the top (panel booster)

/** A booster about to fire. */
export interface Activation {
  kind: FireKind;
  origin: Pos;
  orientation?: Orientation;
  /** Helicopter combos: the booster it carries to its target. */
  carried?: 'bomb' | 'rocket';
  /** Rainbow: the type to clear. Null or missing means the most common type at that moment. */
  colorType?: PieceType | null;
}

export interface ClearedPiece {
  piece: Piece;
  pos: Pos;
}

/** One booster firing, for the renderer: what it covered and what it removed. */
export interface FireEvent {
  kind: FireKind;
  origin: Pos;
  orientation?: Orientation;
  carried?: 'bomb' | 'rocket';
  colorType?: PieceType;
  /** Helicopter: where it flew. Missing if there was nothing left to fly to. */
  target?: Pos;
  /** Helicopter: the + of cells (up, down, left, right) it cleared as it took off. */
  launch?: Pos[];
  /** Every cell the effect covers (blocked cells left out). */
  area: Pos[];
  /** Pieces this event removed, not counting ones an earlier event already got. */
  cleared: ClearedPiece[];
}

export interface BlastOptions {
  /** Piece types the level goal needs. Helicopters fly to these first. */
  goalTypes?: readonly PieceType[];
  /** Items the level goal still needs cleared. Helicopters fly to these first too. */
  goalItems?: readonly ItemKind[];
  /** Seaweed levels: after a move that clears no seaweed, it grows onto a neighbor. */
  seaweedGrows?: boolean;
  /** Seaweed stops growing once this much is on the board. */
  seaweedLimit?: number;
}

/** One hit on an item: a crate loses a layer (`left` = layers left), a bubble pops, sand washes away. */
export interface ItemHit {
  pos: Pos;
  item: ItemKind;
  left: number;
}

/** Wash the sand under a cell (if any), recording the hit. */
export function washSand(board: Board, pos: Pos, hits: ItemHit[]): void {
  if (board.sand?.[pos.row]?.[pos.col]) {
    board.sand[pos.row][pos.col] = false;
    hits.push({ pos: { ...pos }, item: 'sand', left: 0 });
  }
}

/**
 * Paint a square (paint levels only), recording the hit. Squares under crates stay bare: a
 * crate has to be broken first. Already-painted squares are left alone, so each square is
 * counted once.
 */
export function paintSquare(board: Board, pos: Pos, hits: ItemHit[]): void {
  if (!board.paint || !board.playable[pos.row]?.[pos.col] || board.paint[pos.row][pos.col]) return;
  if (board.cells[pos.row][pos.col]?.crate !== undefined) return;
  board.paint[pos.row][pos.col] = true;
  hits.push({ pos: { ...pos }, item: 'paint', left: 0 });
}

/** A paint can bursts: it's gone, and its square, row and column are painted. */
function burstPaintCan(board: Board, pos: Pos, hits: ItemHit[]): void {
  board.cells[pos.row][pos.col] = null;
  hits.push({ pos: { ...pos }, item: 'paintCan', left: 0 });
  paintSquare(board, pos, hits);
  for (let col = 0; col < board.cols; col++) if (col !== pos.col) paintSquare(board, { row: pos.row, col }, hits);
  for (let row = 0; row < board.rows; row++) if (row !== pos.row) paintSquare(board, { row, col: pos.col }, hits);
}

/** Whether any of these squares is painted. */
export function touchesPaint(board: Board, cells: Pos[]): boolean {
  return !!board.paint && cells.some((p) => board.paint![p.row]?.[p.col]);
}

/**
 * Hit whatever item is in a cell. Returns true if the cell held an item (crate or bubble),
 * in which case nothing is cleared there by this hit.
 */
export function hitItem(board: Board, pos: Pos, hits: ItemHit[]): boolean {
  const piece = board.cells[pos.row][pos.col];
  if (!piece) return false;
  if (piece.crate !== undefined) {
    const left = piece.crate - 1;
    board.cells[pos.row][pos.col] = left > 0 ? { ...piece, crate: left } : null;
    hits.push({ pos: { ...pos }, item: 'crate', left });
    return true;
  }
  if (piece.bubble) {
    board.cells[pos.row][pos.col] = { id: piece.id, type: piece.type };
    hits.push({ pos: { ...pos }, item: 'bubble', left: 0 });
    return true;
  }
  if (piece.seaweed) {
    board.cells[pos.row][pos.col] = null;
    hits.push({ pos: { ...pos }, item: 'seaweed', left: 0 });
    return true;
  }
  if (piece.paintCan) {
    burstPaintCan(board, pos, hits);
    return true;
  }
  // Lost toys can't be hit: nothing happens to them (they're collected at the bottom).
  return !!piece.toy;
}

export interface BlastResult {
  /** The board with every cleared cell emptied (gravity hasn't run yet). */
  board: Board;
  /** Items hit (crate layers, bubbles, sand, paint). */
  hits: ItemHit[];
  /** Wave 0 is the initial firing; wave n holds boosters caught by wave n-1. */
  waves: FireEvent[][];
  cleared: ClearedPiece[];
}

/** The activation for a booster piece that fires by itself (tapped, swapped or caught). */
export function activationFor(piece: BoosterPiece, origin: Pos, colorType: PieceType | null = null): Activation {
  switch (piece.booster) {
    case 'rocket':
      return { kind: 'rocket', origin, orientation: piece.orientation ?? 'horizontal' };
    case 'bomb':
      return { kind: 'bomb', origin };
    case 'rainbow':
      return { kind: 'rainbow', origin, colorType };
    case 'helicopter':
      return { kind: 'helicopter', origin };
  }
}

/** The most common color on the board (ties go to the board's piece order). */
export function mostCommonType(board: Board, skip?: (pos: Pos) => boolean): PieceType | null {
  const counts = new Map<PieceType, number>();
  for (const pos of playablePositions(board)) {
    const t = board.cells[pos.row][pos.col]?.type;
    if (t && !skip?.(pos)) counts.set(t, (counts.get(t) ?? 0) + 1);
  }
  let best: PieceType | null = null;
  let bestCount = 0;
  for (const t of board.pieceTypes) {
    const n = counts.get(t) ?? 0;
    if (n > bestCount) {
      best = t;
      bestCount = n;
    }
  }
  return best;
}

const key = (p: Pos, cols: number) => p.row * cols + p.col;

function square(board: Board, center: Pos, radius: number): Pos[] {
  const out: Pos[] = [];
  for (let row = center.row - radius; row <= center.row + radius; row++) {
    for (let col = center.col - radius; col <= center.col + radius; col++) {
      if (isPlayable(board, { row, col })) out.push({ row, col });
    }
  }
  return out;
}

/** The four cells next to a cell (up, down, left, right), where they're on the board. */
function plusAround(board: Board, center: Pos): Pos[] {
  return [
    { row: center.row - 1, col: center.col },
    { row: center.row + 1, col: center.col },
    { row: center.row, col: center.col - 1 },
    { row: center.row, col: center.col + 1 },
  ].filter((p) => isPlayable(board, p));
}

function line(board: Board, through: Pos, orientation: Orientation): Pos[] {
  const out: Pos[] = [];
  if (orientation === 'horizontal') {
    for (let col = 0; col < board.cols; col++) if (board.playable[through.row][col]) out.push({ row: through.row, col });
  } else {
    for (let row = 0; row < board.rows; row++) if (board.playable[row][through.col]) out.push({ row, col: through.col });
  }
  return out;
}

function uniqueCells(cells: Pos[], cols: number): Pos[] {
  const seen = new Set<number>();
  return cells.filter((p) => {
    const k = key(p, cols);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

/**
 * Fire boosters and everything they set off. `consumed` cells hold the boosters that are
 * firing (or being used up by a combo): they're removed up front and never fire again.
 */
export function runBlast(
  board: Board,
  initial: Activation[],
  consumed: Pos[],
  rng: Rng,
  options: BlastOptions = {},
): BlastResult {
  const work = cloneBoard(board);
  const removed = new Set<number>();
  const cleared: ClearedPiece[] = [];
  const hits: ItemHit[] = [];

  // Each cell is hit at most once per blast: a crate loses one layer, a bubble pops.
  const remove = (pos: Pos): ClearedPiece | null => {
    const piece = work.cells[pos.row][pos.col];
    if (!piece || removed.has(key(pos, work.cols))) return null;
    removed.add(key(pos, work.cols));
    if (hitItem(work, pos, hits)) return null;
    work.cells[pos.row][pos.col] = null;
    washSand(work, pos, hits);
    const c = { piece, pos: { ...pos } };
    cleared.push(c);
    return c;
  };

  const consumedCleared = new Map<number, ClearedPiece>();
  for (const pos of consumed) {
    const c = remove(pos);
    if (c) consumedCleared.set(key(pos, work.cols), c);
  }

  // Helicopter targets: color pieces still standing, goal pieces first, never two at once.
  const reserved = new Set<number>();
  const pickTarget = (): Pos | undefined => {
    const standing = playablePositions(work).filter(
      (p) => work.cells[p.row][p.col]?.type && !reserved.has(key(p, work.cols)),
    );
    const goals = options.goalTypes;
    const items = options.goalItems ?? [];
    const itemCells = items.length
      ? playablePositions(work).filter((p) => {
          if (reserved.has(key(p, work.cols))) return false;
          const piece = work.cells[p.row][p.col];
          return (
            (items.includes('crate') && piece?.crate !== undefined) ||
            (items.includes('bubble') && !!piece?.bubble) ||
            (items.includes('seaweed') && !!piece?.seaweed) ||
            (items.includes('sand') && !!work.sand?.[p.row][p.col] && !!piece?.type) ||
            (items.includes('paint') && (!!piece?.paintCan || (!!piece?.type && !!work.paint && !work.paint[p.row][p.col])))
          );
        })
      : [];
    const wanted = itemCells.length ? itemCells : goals ? standing.filter((p) => goals.includes(work.cells[p.row][p.col]!.type!)) : [];
    const pool = wanted.length > 0 ? wanted : standing;
    if (pool.length === 0) return undefined;
    const target = pick(rng, pool);
    reserved.add(key(target, work.cols));
    return target;
  };

  const areaFor = (act: Activation): { area: Pos[]; target?: Pos; colorType?: PieceType; launch?: Pos[] } => {
    switch (act.kind) {
      case 'rocket':
        return { area: line(work, act.origin, act.orientation ?? 'horizontal') };
      case 'bomb':
        return { area: square(work, act.origin, 1) };
      case 'bigBomb':
        return { area: square(work, act.origin, 2) };
      case 'cross':
        return { area: uniqueCells([...line(work, act.origin, 'horizontal'), ...line(work, act.origin, 'vertical')], work.cols) };
      case 'bigCross': {
        const cells: Pos[] = [];
        for (let d = -1; d <= 1; d++) {
          const p = { row: act.origin.row + d, col: act.origin.col + d };
          if (p.row >= 0 && p.row < work.rows) cells.push(...line(work, { row: p.row, col: 0 }, 'horizontal'));
          if (p.col >= 0 && p.col < work.cols) cells.push(...line(work, { row: 0, col: p.col }, 'vertical'));
        }
        return { area: uniqueCells(cells, work.cols) };
      }
      case 'board':
        return { area: playablePositions(work) };
      case 'pickaxe':
        return { area: isPlayable(work, act.origin) ? [act.origin] : [] };
      case 'anchor':
        return { area: line(work, act.origin, 'vertical') };
      case 'rainbow': {
        const colorType = act.colorType ?? mostCommonType(work) ?? undefined;
        const area = colorType
          ? playablePositions(work).filter((p) => work.cells[p.row][p.col]?.type === colorType)
          : [];
        return { area, colorType };
      }
      case 'helicopter': {
        // Takeoff clears the + around it; the target is picked from outside that +.
        const launch = plusAround(work, act.origin);
        for (const p of launch) reserved.add(key(p, work.cols));
        const target = pickTarget();
        let hit: Pos[] = [];
        if (target) {
          if (act.carried === 'bomb') hit = square(work, target, 1);
          else if (act.carried === 'rocket') hit = line(work, target, act.orientation ?? 'horizontal');
          else hit = [target];
        }
        return { area: uniqueCells([...launch, ...hit], work.cols), target, launch };
      }
    }
  };

  const waves: FireEvent[][] = [];
  let queue = initial;
  while (queue.length > 0) {
    const wave: FireEvent[] = [];
    const next: Activation[] = [];
    // Work out every area in this wave before clearing anything, so boosters in the same
    // wave don't steal each other's pieces (helicopters still get different targets).
    const planned = queue.map((act) => ({ act, ...areaFor(act) }));
    for (const { act, area, target, colorType, launch } of planned) {
      const eventCleared: ClearedPiece[] = [];
      const own = consumedCleared.get(key(act.origin, work.cols));
      if (own) {
        eventCleared.push(own); // the booster itself goes with its own blast
        consumedCleared.delete(key(act.origin, work.cols));
      }
      // Paint levels: a blast that covers any painted square (or fires from one) paints all of
      // it, except squares that held a crate (they have to be broken first).
      const spreads = touchesPaint(work, [act.origin, ...area]);
      const crates = spreads ? new Set(area.filter((p) => work.cells[p.row][p.col]?.crate !== undefined).map((p) => key(p, work.cols))) : null;
      for (const pos of area) {
        const c = remove(pos);
        if (!c) continue;
        eventCleared.push(c);
        if (c.piece.booster) next.push(activationFor(c.piece, pos));
      }
      if (crates) for (const pos of [act.origin, ...area]) if (!crates.has(key(pos, work.cols))) paintSquare(work, pos, hits);
      wave.push({
        kind: act.kind,
        origin: act.origin,
        ...(act.orientation && { orientation: act.orientation }),
        ...(act.carried && { carried: act.carried }),
        ...(colorType && { colorType }),
        ...(target && { target }),
        ...(launch && { launch }),
        area,
        cleared: eventCleared,
      });
    }
    waves.push(wave);
    queue = next;
  }

  // Anything consumed but not tied to a firing origin (e.g. the second booster of a combo)
  // still counts as cleared; attach it to the first event so the renderer pops it.
  if (consumedCleared.size > 0 && waves[0]?.[0]) waves[0][0].cleared.push(...consumedCleared.values());

  return { board: work, waves, cleared, hits };
}
