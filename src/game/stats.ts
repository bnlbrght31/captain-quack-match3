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
  /** Special items cleared: crates broken, bubbles popped, sand washed away, squares painted… */
  items: Record<StatItem, number>;
}

/** The items counted for badges (paint cans aren't: the squares they paint are). */
export const STAT_ITEMS = ['crate', 'bubble', 'sand', 'toy', 'seaweed', 'paint'] as const;
export type StatItem = (typeof STAT_ITEMS)[number];
const isStatItem = (k: string): k is StatItem => (STAT_ITEMS as readonly string[]).includes(k);
const noStatItems = () => Object.fromEntries(STAT_ITEMS.map((k) => [k, 0])) as Record<StatItem, number>;

export function emptyStats(): Stats {
  return {
    cleared: Object.fromEntries(PIECE_TYPES.map((t) => [t, 0])) as Record<PieceType, number>,
    boostersMade: Object.fromEntries(BOOSTER_KINDS.map((b) => [b, 0])) as Record<BoosterKind, number>,
    combos: 0,
    longestCascade: 0,
    levelWins: 0,
    starsEarned: 0,
    threeStarWins: 0,
    items: noStatItems(),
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
  const items = { ...stats.items };
  for (const step of result.steps) for (const hit of step.hits ?? []) if (hit.left === 0 && isStatItem(hit.item)) items[hit.item]++;
  return {
    ...stats,
    items,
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
  const items = (s.items ?? {}) as Record<string, unknown>;
  for (const k of STAT_ITEMS) base.items[k] = count(items[k]);
  return base;
}

/**
 * Combine tallies two ways:
 * - 'sum': different devices' tallies → the kid's total (longest cascade: the best of them)
 * - 'max': two copies of the SAME device's tally → the newer one (a tally only ever grows)
 */
function combine(a: Stats, b: Stats, how: 'sum' | 'max'): Stats {
  const f = how === 'sum' ? (x: number, y: number) => x + y : Math.max;
  const out = emptyStats();
  for (const t of PIECE_TYPES) out.cleared[t] = f(a.cleared[t], b.cleared[t]);
  for (const k of BOOSTER_KINDS) out.boostersMade[k] = f(a.boostersMade[k], b.boostersMade[k]);
  out.combos = f(a.combos, b.combos);
  out.longestCascade = Math.max(a.longestCascade, b.longestCascade);
  out.levelWins = f(a.levelWins, b.levelWins);
  out.starsEarned = f(a.starsEarned, b.starsEarned);
  out.threeStarWins = f(a.threeStarWins, b.threeStarWins);
  for (const k of STAT_ITEMS) out.items[k] = f(a.items[k], b.items[k]);
  return out;
}

/** A kid's lifetime stats: every device's tally added up. */
export function totalStats(tallies: Record<string, Stats>): Stats {
  return Object.values(tallies).reduce((sum, t) => combine(sum, t, 'sum'), emptyStats());
}

/** The newer of two copies of one device's tally. */
export function newerTally(a: Stats, b: Stats): Stats {
  return combine(a, b, 'max');
}
