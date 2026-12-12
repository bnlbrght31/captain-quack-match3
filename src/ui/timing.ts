/** Feel targets from the spec, in one place for tuning after playtests. */
export const TIMING = {
  swapMs: 150,
  /** Matched pieces flash their happy face before they pop. */
  happyMs: 120,
  popMs: 220,
  fallBaseMs: 170,
  fallPerCellMs: 45,
  fallMaxMs: 560,
  shuffleMs: 420,
  hintDelayMs: 5000,
  /** How often some piece on the board blinks. */
  blinkEveryMs: 1300,
  blinkMs: 160,
  bannerMs: 1100,
} as const;

/** A move whose cascade reaches this step is a "big combo": quack + "Combo!" banner. */
export const BIG_COMBO_STEP = 3;

/** A swipe has to travel this fraction of a cell before it counts. */
export const SWIPE_THRESHOLD = 0.3;

/** Biggest cell size in CSS px, so the board doesn't get silly on a desktop monitor. */
export const MAX_CELL = 96;
