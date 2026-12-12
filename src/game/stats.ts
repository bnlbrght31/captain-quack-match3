// Lifetime counters for each kid, kept across every mode. Achievements are worked out from these.
import { BOOSTER_KINDS, PIECE_TYPES, type BoosterKind, type MoveResult, type PieceType } from '../engine';
import { clearedByType } from './level';

export interface Stats {
  cleared: Record<PieceType, number>;
  boostersMade: Record<BoosterKind, number>;
  combos: number;
  /** Most cascade steps in a single move, ever. */
  longestCascade: number;
  levelWins: number;
  starsEarned: number;
  threeStarWins: number;
}

export function emptyStats(): Stats {
  return {
    cleared: Object.fromEntries(PIECE_TYPES.map((t) => [t, 0])) as Record<PieceType, number>,
    boostersMade: Object.fromEntries(BOOSTER_KINDS.map((b) => [b, 0])) as Record<BoosterKind, number>,
    combos: 0,
    longestCascade: 0,
    levelWins: 0,
    starsEarned: 0,
    threeStarWins: 0,
  };
}

/**
 * Count a played move (any mode, the Captain's bonus too): pieces cleared, boosters made,
 * combos, and the longest cascade.
 */
export function addMove(stats: Stats, result: Extract<MoveResult, { accepted: true }>): Stats {
  const cleared = { ...stats.cleared };
  for (const [t, n] of Object.entries(clearedByType(result)) as [PieceType, number][]) cleared[t] += n;
  const boostersMade = { ...stats.boostersMade };
  for (const step of result.steps) for (const made of step.created) boostersMade[made.piece.booster]++;
  return {
    ...stats,
    cleared,
    boostersMade,
    combos: stats.combos + (result.combo ? 1 : 0),
    longestCascade: Math.max(stats.longestCascade, result.steps.length),
  };
}

/** Count a level win and the stars it earned. */
export function addLevelWin(stats: Stats, stars: number): Stats {
  return {
    ...stats,
    levelWins: stats.levelWins + 1,
    starsEarned: stats.starsEarned + stars,
    threeStarWins: stats.threeStarWins + (stars >= 3 ? 1 : 0),
  };
}

const count = (x: unknown) => (Number.isInteger(x) && (x as number) >= 0 ? (x as number) : 0);

/** Read saved stats, keeping only sensible numbers. */
export function parseStats(x: unknown): Stats | null {
  if (typeof x !== 'object' || x === null) return null;
  const s = x as Record<string, unknown>;
  const base = emptyStats();
  const cleared = (s.cleared ?? {}) as Record<string, unknown>;
  const made = (s.boostersMade ?? {}) as Record<string, unknown>;
  for (const t of PIECE_TYPES) base.cleared[t] = count(cleared[t]);
  for (const b of BOOSTER_KINDS) base.boostersMade[b] = count(made[b]);
  base.combos = count(s.combos);
  base.longestCascade = count(s.longestCascade);
  base.levelWins = count(s.levelWins);
  base.starsEarned = count(s.starsEarned);
  base.threeStarWins = count(s.threeStarWins);
  return base;
}
