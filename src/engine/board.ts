import {
  PIECE_TYPES,
  type BigItem,
  type Board,
  type BoosterKind,
  type BoosterPiece,
  type Orientation,
  type Piece,
  type PieceType,
  type Pos,
} from './types';

/** One letter per piece, used by parseBoard/boardToString for tests and debugging. */
export const PIECE_LETTERS: Record<PieceType, string> = {
  captain: 'C',
  cow: 'W', // white
  mono: 'M',
  bigDino: 'D',
  ninaDino: 'N',
  bull: 'B',
};

const LETTER_TO_PIECE: Record<string, PieceType> = Object.fromEntries(
  Object.entries(PIECE_LETTERS).map(([type, letter]) => [letter, type as PieceType]),
);

/** Booster symbols for parseBoard/boardToString. */
const BOOSTER_CHARS: Record<string, { booster: BoosterKind; orientation?: Orientation }> = {
  '*': { booster: 'rainbow' },
  '@': { booster: 'bomb' },
  '-': { booster: 'rocket', orientation: 'horizontal' },
  '|': { booster: 'rocket', orientation: 'vertical' },
  '^': { booster: 'helicopter' },
};

function boosterChar(p: BoosterPiece): string {
  if (p.booster === 'rocket') return p.orientation === 'vertical' ? '|' : '-';
  return { rainbow: '*', bomb: '@', helicopter: '^' }[p.booster];
}

export function isBooster(p: Piece | null | undefined): p is BoosterPiece {
  return !!p && p.booster !== undefined;
}

/** Crates, bubbled pieces, seaweed, paint cans and the newer items stay put: they never fall, swap or get shuffled. */
export function isFixed(p: Piece | null | undefined): boolean {
  return !!p && (p.crate !== undefined || p.bubble === true || p.seaweed === true || p.paintCan === true || p.item !== undefined);
}

/** Things a match next to them can hit (crates, bubbles, seaweed, paint cans, the newer items). */
export function isHittable(p: Piece | null | undefined): boolean {
  return !!p && (p.crate !== undefined || !!p.bubble || !!p.seaweed || !!p.paintCan || p.item !== undefined);
}

/** A piece that can match: a character not inside a bubble. */
export function canMatch(p: Piece | null | undefined): boolean {
  return !!p && p.type !== undefined && !p.bubble;
}

/** Whether a board has any items (crates, bubbles, sand). Boards without them keep the classic rules. */
export function hasItems(board: Board): boolean {
  if (board.sand?.some((row) => row.some(Boolean))) return true;
  if (board.paint || board.suds || board.dock || board.jigsaw || board.flow || board.portals) return true;
  return board.cells.some((row) => row.some((p) => isFixed(p)));
}

/** parseBoard letters for the newer items, with test-friendly defaults. */
const BIG_CHARS: Record<string, Omit<Extract<Piece, { item: BigItem }>, 'id'>> = {
  h: { item: 'chest', hp: 3 },
  k: { item: 'castle', hp: 1 },
  K: { item: 'castle', hp: 2 },
  v: { item: 'safe', hp: 3, locked: true },
  u: { item: 'trunk', hp: 2 },
  x: { item: 'gift', hp: 1, prize: { booster: 'rocket', orientation: 'horizontal' } },
  y: { item: 'pinata', hp: 3, prize: { booster: 'bomb' } },
  l: { item: 'palm', hp: 1 },
  o: { item: 'cannon', hp: 1, ammo: 'captain', need: 3 },
  r: { item: 'crab', hp: 1 },
  j: { item: 'jelly', hp: 3 },
  a: { item: 'soap', hp: 2 },
  q: { item: 'clam', hp: 1 },
};
const ITEM_CHAR = Object.fromEntries(
  Object.entries(BIG_CHARS).filter(([ch]) => ch !== 'K').map(([ch, v]) => [v.item, ch]),
) as Record<BigItem, string>;

const BLOCKED_CHAR = '#';
const EMPTY_CHAR = '.';

export function cloneBoard(board: Board): Board {
  return {
    rows: board.rows,
    cols: board.cols,
    playable: board.playable.map((row) => [...row]),
    cells: board.cells.map((row) => row.map((p): Piece | null => (p ? { ...p } : null))),
    pieceTypes: [...board.pieceTypes],
    nextId: board.nextId,
    ...(board.sand && { sand: board.sand.map((row) => [...row]) }),
    ...(board.paint && { paint: board.paint.map((row) => [...row]) }),
    ...(board.toysToSpawn !== undefined && { toysToSpawn: board.toysToSpawn }),
    ...(board.suds && { suds: board.suds.map((row) => [...row]) }),
    ...(board.dock && { dock: board.dock.map((row) => [...row]) }),
    ...(board.jigsaw && { jigsaw: board.jigsaw.map((row) => [...row]) }),
    ...(board.flow && { flow: board.flow }),
    ...(board.portals && { portals: board.portals.map((p) => ({ from: { ...p.from }, to: { ...p.to } })) }),
    ...(board.pearlsToSpawn !== undefined && { pearlsToSpawn: board.pearlsToSpawn }),
  };
}

export function inBounds(board: Board, pos: Pos): boolean {
  return pos.row >= 0 && pos.row < board.rows && pos.col >= 0 && pos.col < board.cols;
}

export function isPlayable(board: Board, pos: Pos): boolean {
  return inBounds(board, pos) && board.playable[pos.row][pos.col];
}

export function getPiece(board: Board, pos: Pos): Piece | null {
  return inBounds(board, pos) ? board.cells[pos.row][pos.col] : null;
}

export function samePos(a: Pos, b: Pos): boolean {
  return a.row === b.row && a.col === b.col;
}

/** All playable positions, in row-major order (top-left to bottom-right). */
export function playablePositions(board: Board): Pos[] {
  const out: Pos[] = [];
  for (let row = 0; row < board.rows; row++) {
    for (let col = 0; col < board.cols; col++) {
      if (board.playable[row][col]) out.push({ row, col });
    }
  }
  return out;
}

/** True when every playable cell holds a piece. */
export function isFull(board: Board): boolean {
  return playablePositions(board).every((p) => board.cells[p.row][p.col] !== null);
}

export interface BoardShape {
  rows: number;
  cols: number;
  blocked?: Pos[];
  pieceTypes?: readonly PieceType[];
}

/** A board of the given shape with every playable cell empty. */
export function emptyBoard(shape: BoardShape): Board {
  const { rows, cols } = shape;
  if (rows < 1 || cols < 1) throw new Error(`Board must be at least 1×1 (got ${rows}×${cols})`);
  const playable = Array.from({ length: rows }, () => Array<boolean>(cols).fill(true));
  for (const p of shape.blocked ?? []) {
    if (p.row < 0 || p.row >= rows || p.col < 0 || p.col >= cols) {
      throw new Error(`Blocked cell (${p.row}, ${p.col}) is outside the ${rows}×${cols} board`);
    }
    playable[p.row][p.col] = false;
  }
  return {
    rows,
    cols,
    playable,
    cells: Array.from({ length: rows }, () => Array<Piece | null>(cols).fill(null)),
    pieceTypes: [...(shape.pieceTypes ?? PIECE_TYPES)],
    nextId: 1,
  };
}

/**
 * Build a board from rows of letters, e.g. `['CWM', 'D#N', 'B.C']`.
 * Letters are pieces (see PIECE_LETTERS), `#` is blocked, `.` is empty. Spaces are ignored.
 * Boosters: `*` rainbow, `@` bomb, `-` horizontal rocket, `|` vertical rocket, `^` helicopter.
 * Items: `1`–`3` a crate with that many layers; a lowercase piece letter is that piece in a bubble;
 * `t` a lost toy; `g` seaweed; `p` a paint can.
 * `sand` (optional): rows of `s` (sand) and `.` (none), same size.
 * `paint` (optional, makes it a paint board): rows of `p` (painted) and `.` (not yet), same size.
 * Newer items: `h` chest (3 coins), `k`/`K` sandcastle (1/2 layers), `v` safe (locked, 3 gold),
 * `u` trunk (2), `x` gift (a horizontal rocket inside), `y` piñata (3 hits, a bomb inside),
 * `l` palm, `o` cannon (loaded with captains, needs 3), `r` crab, `j` jellyfish (3), `a` soap (2),
 * `q` clam. `layers` (optional): `suds` and `dock` rows of `x`/`.`, `jigsaw` rows of piece letters.
 * Piece ids are assigned 1, 2, 3… in row-major order.
 */
export function parseBoard(
  lines: string[],
  pieceTypes: readonly PieceType[] = PIECE_TYPES,
  sand?: string[],
  paint?: string[],
  layers: { suds?: string[]; dock?: string[]; jigsaw?: string[] } = {},
): Board {
  const grid = lines.map((line) => line.replace(/\s+/g, ''));
  if (grid.length === 0) throw new Error('parseBoard needs at least one row');
  const cols = grid[0].length;
  grid.forEach((row, i) => {
    if (row.length !== cols) throw new Error(`Row ${i} has ${row.length} cells, expected ${cols}`);
  });

  const blocked: Pos[] = [];
  grid.forEach((row, r) =>
    [...row].forEach((ch, c) => {
      if (ch === BLOCKED_CHAR) blocked.push({ row: r, col: c });
    }),
  );
  const board = emptyBoard({ rows: grid.length, cols, blocked, pieceTypes });

  grid.forEach((row, r) =>
    [...row].forEach((ch, c) => {
      if (ch === BLOCKED_CHAR || ch === EMPTY_CHAR) return;
      const booster = BOOSTER_CHARS[ch];
      if (booster) {
        board.cells[r][c] = { id: board.nextId++, ...booster };
        return;
      }
      if (ch >= '1' && ch <= '3') {
        board.cells[r][c] = { id: board.nextId++, crate: Number(ch) };
        return;
      }
      if (ch === 't') {
        board.cells[r][c] = { id: board.nextId++, toy: true };
        return;
      }
      if (ch === 'g') {
        board.cells[r][c] = { id: board.nextId++, seaweed: true };
        return;
      }
      if (ch === 'p') {
        board.cells[r][c] = { id: board.nextId++, paintCan: true };
        return;
      }
      const big = BIG_CHARS[ch];
      if (big) {
        board.cells[r][c] = { id: board.nextId++, ...big };
        return;
      }
      const bubbled = LETTER_TO_PIECE[ch.toUpperCase()] && ch !== ch.toUpperCase();
      const type = LETTER_TO_PIECE[ch.toUpperCase()];
      if (!type) throw new Error(`Unknown piece letter '${ch}' at (${r}, ${c})`);
      board.cells[r][c] = bubbled ? { id: board.nextId++, type, bubble: true } : { id: board.nextId++, type };
    }),
  );
  if (sand) board.sand = sand.map((row) => [...row.replace(/\s+/g, '')].map((ch) => ch === 's'));
  if (paint) board.paint = paint.map((row) => [...row.replace(/\s+/g, '')].map((ch) => ch === 'p'));
  const marks = (rows: string[]) => rows.map((row) => [...row.replace(/\s+/g, '')].map((ch) => ch === 'x'));
  if (layers.suds) board.suds = marks(layers.suds);
  if (layers.dock) board.dock = marks(layers.dock);
  if (layers.jigsaw) board.jigsaw = layers.jigsaw.map((row) => [...row.replace(/\s+/g, '')].map((ch) => LETTER_TO_PIECE[ch] ?? null));
  return board;
}

/** The inverse of parseBoard: one line per row. */
export function boardToString(board: Board): string {
  return board.cells
    .map((row, r) =>
      row
        .map((piece, c) => {
          if (!board.playable[r][c]) return BLOCKED_CHAR;
          if (!piece) return EMPTY_CHAR;
          if (piece.crate !== undefined) return String(piece.crate);
          if (piece.toy) return 't';
          if (piece.seaweed) return 'g';
          if (piece.paintCan) return 'p';
          if (piece.item) return piece.item === 'castle' && piece.hp >= 2 ? 'K' : ITEM_CHAR[piece.item];
          if (piece.booster) return boosterChar(piece);
          return piece.bubble ? PIECE_LETTERS[piece.type].toLowerCase() : PIECE_LETTERS[piece.type];
        })
        .join(''),
    )
    .join('\n');
}
