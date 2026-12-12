// Achievement tiers, all in one place so they're easy to tune after watching the kids play.
// Each list is the Deckhand, Sailor, First Mate, Captain and Admiral thresholds. After Admiral
// the ranks keep going (Admiral II, III, …), each one doubling the one before.
export const RANKS = ['Deckhand', 'Sailor', 'First Mate', 'Captain', 'Admiral'] as const;

export const THRESHOLDS = {
  /** Each piece cleared, all-time (one achievement per piece). */
  pieceCollector: [100, 500, 2_000, 10_000, 50_000],
  /** Levels won (replays count). */
  levelClimber: [5, 10, 25, 50, 100],
  /** Stars earned on every level win (replays count). */
  starCollector: [10, 30, 75, 150, 300],
  /** Level wins with 3 stars (replays count). */
  threeStarSailor: [3, 10, 25, 50, 100],
  /** Each booster made by a match (one achievement per booster). */
  boosterMaker: [10, 50, 200, 1_000, 5_000],
  /** Two boosters swapped together. */
  comboMaster: [5, 25, 100, 500, 2_000],
  /** Longest cascade in one move, best ever. */
  cascadeChamp: [3, 5, 7, 10, 15],
  /** Special items cleared, each kind its own badge (crates broken, bubbles popped, sand washed). */
  itemClearer: [10, 50, 200, 1_000, 5_000],
  /** Squares painted (a paint level paints about 60 at a time, so these run higher). */
  painter: [50, 250, 1_000, 5_000, 25_000],
  /** Weeks the kid's crew steered the Titanic past the iceberg. */
  icebergDodger: [1, 3, 6, 10, 20],
  /** Best free-play score. */
  freePlayHighScore: [5_000, 20_000, 50_000, 100_000, 250_000],
} as const;
