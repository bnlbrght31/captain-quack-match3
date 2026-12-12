// Achievements: lifetime counters with ship-rank tiers that never run out.
import { BOOSTER_KINDS, PIECE_TYPES, type BoosterKind, type PieceType } from '../engine';
import { RANKS, THRESHOLDS } from './achievement-config';
import type { Profile } from './save';

export type BadgeIcon =
  | { piece: PieceType }
  | { booster: BoosterKind }
  | { glyph: 'flag' | 'star' | 'stars3' | 'combo' | 'cascade' | 'waves' | 'iceberg' }
  | { item: 'crate' | 'bubble' | 'sand' | 'paint' };

export interface AchievementDef {
  id: string;
  name: string;
  /** What it counts, for the badge screen. */
  counts: string;
  icon: BadgeIcon;
  thresholds: readonly number[];
  value(p: Profile): number;
}

const PIECE_LABEL: Record<PieceType, string> = {
  captain: 'Captain Quack',
  cow: 'Cow',
  mono: 'Mono',
  bigDino: 'Big Dino',
  ninaDino: 'Niña Dino',
  bull: 'Bull',
};

const BOOSTER_LABEL: Record<BoosterKind, string> = {
  rainbow: 'Rainbow',
  bomb: 'Bomb',
  rocket: 'Rocket',
  helicopter: 'Helicopter',
};

export const ACHIEVEMENTS: AchievementDef[] = [
  ...PIECE_TYPES.map(
    (t): AchievementDef => ({
      id: `collect-${t}`,
      name: `${PIECE_LABEL[t]} Collector`,
      counts: `${PIECE_LABEL[t]} pieces cleared`,
      icon: { piece: t },
      thresholds: THRESHOLDS.pieceCollector,
      value: (p) => p.stats.cleared[t],
    }),
  ),
  {
    id: 'level-climber',
    name: 'Level Climber',
    counts: 'levels won',
    icon: { glyph: 'flag' },
    thresholds: THRESHOLDS.levelClimber,
    value: (p) => p.stats.levelWins,
  },
  {
    id: 'star-collector',
    name: 'Star Collector',
    counts: 'stars earned',
    icon: { glyph: 'star' },
    thresholds: THRESHOLDS.starCollector,
    value: (p) => p.stats.starsEarned,
  },
  {
    id: 'three-star-sailor',
    name: 'Three-Star Sailor',
    counts: 'levels won with 3 stars',
    icon: { glyph: 'stars3' },
    thresholds: THRESHOLDS.threeStarSailor,
    value: (p) => p.stats.threeStarWins,
  },
  ...BOOSTER_KINDS.map(
    (b): AchievementDef => ({
      id: `make-${b}`,
      name: `${BOOSTER_LABEL[b]} Maker`,
      counts: `${BOOSTER_LABEL[b].toLowerCase()}s made`,
      icon: { booster: b },
      thresholds: THRESHOLDS.boosterMaker,
      value: (p) => p.stats.boostersMade[b],
    }),
  ),
  {
    id: 'combo-master',
    name: 'Combo Master',
    counts: 'booster combos',
    icon: { glyph: 'combo' },
    thresholds: THRESHOLDS.comboMaster,
    value: (p) => p.stats.combos,
  },
  {
    id: 'cascade-champ',
    name: 'Cascade Champ',
    counts: 'longest cascade',
    icon: { glyph: 'cascade' },
    thresholds: THRESHOLDS.cascadeChamp,
    value: (p) => p.stats.longestCascade,
  },
  {
    id: 'free-play-high-score',
    name: 'Free Play High Score',
    counts: 'best free-play score',
    icon: { glyph: 'waves' },
    thresholds: THRESHOLDS.freePlayHighScore,
    value: (p) => p.freePlayBest,
  },
  {
    id: 'crate-buster',
    name: 'Crate Buster',
    counts: 'toy crates broken',
    icon: { item: 'crate' },
    thresholds: THRESHOLDS.itemClearer,
    value: (p) => p.stats.items.crate,
  },
  {
    id: 'bubble-popper',
    name: 'Bubble Popper',
    counts: 'soap bubbles popped',
    icon: { item: 'bubble' },
    thresholds: THRESHOLDS.itemClearer,
    value: (p) => p.stats.items.bubble,
  },
  {
    id: 'beach-cleaner',
    name: 'Beach Cleaner',
    counts: 'sandy spots washed',
    icon: { item: 'sand' },
    thresholds: THRESHOLDS.itemClearer,
    value: (p) => p.stats.items.sand,
  },
  {
    id: 'master-painter',
    name: 'Master Painter',
    counts: 'squares painted',
    icon: { item: 'paint' },
    thresholds: THRESHOLDS.painter,
    value: (p) => p.stats.items.paint,
  },
  {
    id: 'iceberg-dodger',
    name: 'Iceberg Dodger',
    counts: 'weeks the crew dodged the iceberg',
    icon: { glyph: 'iceberg' },
    thresholds: THRESHOLDS.icebergDodger,
    // Counted from the weekly crew rewards, which sync without ever counting a week twice.
    value: (p) => Object.keys(p.boosters.rewards).filter((id) => id.startsWith('group-')).length,
  },
];

const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];

/** Rank names: 1 = Deckhand … 5 = Admiral, 6 = Admiral II, 7 = Admiral III, … (0 = none yet). */
export function rankName(tier: number): string {
  if (tier <= 0) return 'Not yet';
  if (tier <= RANKS.length) return RANKS[tier - 1];
  const n = tier - RANKS.length + 1;
  return `Admiral ${ROMAN[n] ?? n}`;
}

/** The threshold to reach `tier` (1-based). Past Admiral, each rank doubles the one before. */
export function thresholdFor(thresholds: readonly number[], tier: number): number {
  if (tier <= thresholds.length) return thresholds[tier - 1];
  return thresholds[thresholds.length - 1] * 2 ** (tier - thresholds.length);
}

export interface RankInfo {
  tier: number;
  name: string;
  /** Value needed for the next rank. There's always a next rank. */
  next: number;
  nextName: string;
  /** Value where the current rank started (0 before the first). */
  floor: number;
}

export function rankFor(thresholds: readonly number[], value: number): RankInfo {
  let tier = 0;
  while (value >= thresholdFor(thresholds, tier + 1)) tier++;
  return {
    tier,
    name: rankName(tier),
    next: thresholdFor(thresholds, tier + 1),
    nextName: rankName(tier + 1),
    floor: tier === 0 ? 0 : thresholdFor(thresholds, tier),
  };
}

export interface AchievementState extends RankInfo {
  def: AchievementDef;
  value: number;
  /** 0–1 progress from this rank to the next. */
  progress: number;
}

export function achievementStates(profile: Profile): AchievementState[] {
  return ACHIEVEMENTS.map((def) => {
    const value = def.value(profile);
    const r = rankFor(def.thresholds, value);
    return { def, value, ...r, progress: Math.min(1, (value - r.floor) / (r.next - r.floor)) };
  });
}

export interface Unlock {
  def: AchievementDef;
  tier: number;
  name: string;
  /** Fans the rank earned for the booster panel (set by the app when it gives them). */
  fans?: number;
}

/** Ranks reached between two versions of a profile (one entry per achievement, the highest new rank). */
export function newUnlocks(before: Profile, after: Profile): Unlock[] {
  const old = new Map(achievementStates(before).map((s) => [s.def.id, s.tier]));
  return achievementStates(after)
    .filter((s) => s.tier > (old.get(s.def.id) ?? 0))
    .map((s) => ({ def: s.def, tier: s.tier, name: s.name }));
}

/** How many ranks a kid holds across every achievement (for the home screen). */
export function totalRanks(profile: Profile): number {
  return achievementStates(profile).reduce((sum, s) => sum + s.tier, 0);
}

/** One entry per achievement, keeping the highest rank (first-seen order). */
export function mergeUnlocks(unlocks: Unlock[]): Unlock[] {
  const best = new Map<string, Unlock>();
  for (const u of unlocks) {
    const seen = best.get(u.def.id);
    const keep = !seen || u.tier > seen.tier ? u : seen;
    const fans = (seen?.fans ?? 0) + (u.fans ?? 0);
    best.set(u.def.id, fans > 0 ? { ...keep, fans } : keep);
  }
  return [...best.values()];
}
