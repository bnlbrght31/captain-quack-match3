import { activationFor, type Activation, type BlastOptions } from './blast';
import { canMatch, cloneBoard, getPiece, isBooster, isPlayable, playablePositions } from './board';
import { blastStep, resolveCascades, type CascadeStep } from './cascade';
import { planCombo, type ComboKind, type Conversion } from './combos';
import { ENGINE_CONFIG } from './config';
import { createBoard, type NewBoardOptions } from './generate';
import { checkSwap, hasValidMove, swapPieces, type SwapRejection } from './moves';
import { shuffleInPlace, type Rng } from './rng';
import { shuffleBoard, type ShuffleResult } from './shuffle';
import type { Board, BoosterPiece, Pos } from './types';

export interface GameState {
  board: Board;
  score: number;
  movesMade: number;
}

/** Per-move settings from the level (helicopters fly to goal pieces first). */
export type MoveOptions = BlastOptions;

export function newGame(rng: Rng, options: NewBoardOptions = {}): GameState {
  return { board: createBoard(rng, options), score: 0, movesMade: 0 };
}

export type MoveResult =
  | {
      accepted: false;
      reason: SwapRejection | 'not-booster' | 'no-cell';
      /** Unchanged. A rejected move snaps back and doesn't use a move. */
      state: GameState;
    }
  | {
      accepted: true;
      state: GameState;
      /** The board right after the swap, before anything clears (unchanged for a tap). */
      swapped: Board;
      /** Set when two boosters were swapped together. */
      combo: ComboKind | null;
      steps: CascadeStep[];
      points: number;
      /** Set when the settled board had no valid move and got shuffled. */
      shuffle: ShuffleResult | null;
      /** The fan: the board right after every free piece was rearranged, before matches clear. */
      fanned?: Board;
    };

/** Settle the board after step 1, shuffle if stuck, and build the result. */
function finish(
  state: GameState,
  swapped: Board,
  combo: ComboKind | null,
  first: CascadeStep | null,
  afterFirst: Board,
  rng: Rng,
  swappedCells: Pos[],
  countsAsMove = true,
): Extract<MoveResult, { accepted: true }> {
  const cascade = resolveCascades(afterFirst, rng, first ? { startStep: 2 } : { swapped: swappedCells });
  const steps = first ? [first, ...cascade.steps] : cascade.steps;
  const points = steps.reduce((sum, s) => sum + s.points, 0);
  let board = cascade.board;
  let shuffle: ShuffleResult | null = null;
  if (cascade.hitStepLimit || !hasValidMove(board)) {
    shuffle = shuffleBoard(board, rng);
    board = shuffle.board;
  }
  return {
    accepted: true,
    state: { board, score: state.score + points, movesMade: state.movesMade + (countsAsMove ? 1 : 0) },
    swapped,
    combo,
    steps,
    points,
    shuffle,
  };
}

/**
 * Play one swap: plain swaps resolve matches; a booster swapped with a piece fires where it
 * lands (a rainbow clears every piece of that type); two boosters fire a combo. Every
 * cascade is resolved, and the board shuffles if the player is left with no move.
 */
export function makeMove(state: GameState, a: Pos, b: Pos, rng: Rng, options: MoveOptions = {}): MoveResult {
  const reason = checkSwap(state.board, a, b);
  if (reason) return { accepted: false, reason, state };

  const pa = getPiece(state.board, a)!;
  const pb = getPiece(state.board, b)!;
  const swapped = swapPieces(state.board, a, b);

  if (pa.booster && pb.booster) {
    // The moving booster (from a) lands on b: the combo is centered there.
    const plan = planCombo(swapped, b, a, pa, pb, rng);
    const first = blastStep(plan.board, plan.activations, plan.consumed, rng, options, plan.conversions);
    return finish(state, swapped, plan.combo, first, first.board, rng, []);
  }

  const booster = isBooster(pa) ? pa : isBooster(pb) ? pb : null;
  if (booster) {
    // The booster fires where it landed; a rainbow clears the type it was swapped with.
    const landed = booster === pa ? b : a;
    const other = booster === pa ? pb : pa;
    const act = activationFor(booster, landed, other.type ?? null);
    const first = blastStep(swapped, [act], [landed], rng, options);
    return finish(state, swapped, null, first, first.board, rng, []);
  }

  return finish(state, swapped, null, null, swapped, rng, [a, b]);
}

/** Tap a booster to fire it where it stands. Uses a move. */
export function tapBooster(state: GameState, pos: Pos, rng: Rng, options: MoveOptions = {}): MoveResult {
  const piece = getPiece(state.board, pos);
  if (!piece) return { accepted: false, reason: 'no-piece', state };
  if (!piece.booster) return { accepted: false, reason: 'not-booster', state };
  const first = blastStep(state.board, [activationFor(piece, pos)], [pos], rng, options);
  return finish(state, state.board, null, first, first.board, rng, []);
}

/**
 * Captain's bonus (levels): when the goal is done, each move left turns a random piece into
 * a rocket and they all fire for extra points, plus a fixed ENGINE_CONFIG.pointsPerMoveLeft
 * per rocket (added to the first step). Doesn't count as a move. Null if no moves left.
 */
export function captainsBonus(
  state: GameState,
  rockets: number,
  rng: Rng,
): Extract<MoveResult, { accepted: true }> | null {
  const spots = shuffleInPlace(
    rng,
    playablePositions(state.board).filter((p) => canMatch(state.board.cells[p.row][p.col])),
  ).slice(0, Math.max(0, rockets));
  if (spots.length === 0) return null;

  const board = cloneBoard(state.board);
  const conversions: Conversion[] = [];
  const activations: Activation[] = [];
  for (const pos of spots) {
    const from = board.cells[pos.row][pos.col];
    if (!from?.type) continue;
    const to: BoosterPiece = {
      id: board.nextId++,
      booster: 'rocket',
      orientation: rng() < 0.5 ? 'horizontal' : 'vertical',
    };
    board.cells[pos.row][pos.col] = to;
    conversions.push({ pos, from, to });
    activations.push({ kind: 'rocket', origin: pos, orientation: to.orientation });
  }
  const blast = blastStep(board, activations, spots, rng, {}, conversions);
  const first = { ...blast, points: blast.points + conversions.length * ENGINE_CONFIG.pointsPerMoveLeft };
  return finish(state, state.board, null, first, first.board, rng, [], false);
}

/**
 * The full Captain's bonus as a series of rounds: up to `perRound` rockets fire together,
 * the board refills, then the next round. Rounds keep every leftover move worth about the
 * same (one big volley would mostly hit the same rows twice).
 */
export function captainsBonusRounds(
  state: GameState,
  movesLeft: number,
  rng: Rng,
  perRound = 3,
): Extract<MoveResult, { accepted: true }>[] {
  const rounds: Extract<MoveResult, { accepted: true }>[] = [];
  let current = state;
  for (let left = movesLeft; left > 0; left -= perRound) {
    const round = captainsBonus(current, Math.min(perRound, left), rng);
    if (!round) break;
    rounds.push(round);
    current = round.state;
  }
  return rounds;
}

// ---- panel boosters ---------------------------------------------------------------------------

/**
 * The four boosters in the level's side panel. Code names: the plain name "rocket" is already
 * the board booster, so the panel's row rocket is `rowRocket`.
 */
export const PANEL_TOOLS = ['pickaxe', 'rowRocket', 'anchor', 'fan'] as const;
export type PanelTool = (typeof PANEL_TOOLS)[number];

/** Whether a panel booster needs the player to pick a cell (the fan works straight away). */
export function toolNeedsCell(tool: PanelTool): boolean {
  return tool !== 'fan';
}

/**
 * Rearrange every character piece on the board at random. Boosters stay where they are.
 * Unlike the shuffle, matches are allowed: they clear like a cascade afterwards.
 */
export function fanBoard(board: Board, rng: Rng): Board {
  const spots = playablePositions(board).filter((p) => canMatch(board.cells[p.row][p.col]));
  const pieces = spots.map((p) => board.cells[p.row][p.col]!);
  const kinds = new Set(pieces.map((p) => p.type));
  const next = cloneBoard(board);
  // Try for an arrangement that actually looks different (any shuffle of one kind can't).
  for (let attempt = 0; attempt < 10; attempt++) {
    shuffleInPlace(rng, pieces);
    if (kinds.size < 2 || pieces.some((p, i) => p.type !== board.cells[spots[i].row][spots[i].col]!.type)) break;
  }
  spots.forEach((p, i) => (next.cells[p.row][p.col] = { ...pieces[i] }));
  return next;
}

/**
 * Use a panel booster. Costs no move. Whatever it clears scores and counts toward the goal,
 * then the board falls and cascades as usual.
 * - pickaxe: clears one cell (sets off a board booster it hits)
 * - rowRocket: clears the row through `cell`
 * - anchor: clears the column through `cell`
 * - fan: rearranges every free piece (no cell needed); any matches it makes clear
 */
export function useTool(
  state: GameState,
  tool: PanelTool,
  cell: Pos | null,
  rng: Rng,
  options: MoveOptions = {},
): MoveResult {
  if (tool === 'fan') {
    const fanned = fanBoard(state.board, rng);
    return { ...finish(state, fanned, null, null, fanned, rng, [], false), fanned };
  }
  if (!cell || !isPlayable(state.board, cell)) return { accepted: false, reason: 'no-cell', state };
  if (tool === 'pickaxe' && !getPiece(state.board, cell)) return { accepted: false, reason: 'no-piece', state };
  const act: Activation =
    tool === 'pickaxe'
      ? { kind: 'pickaxe', origin: cell }
      : tool === 'anchor'
        ? { kind: 'anchor', origin: cell, orientation: 'vertical' }
        : { kind: 'rocket', origin: cell, orientation: 'horizontal' };
  const first = blastStep(state.board, [act], [], rng, options);
  return finish(state, state.board, null, first, first.board, rng, [], false);
}
