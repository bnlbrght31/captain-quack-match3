/** Engine tuning knobs, kept in one place so they're easy to adjust after playtesting. */
export const ENGINE_CONFIG = {
  defaultRows: 8,
  defaultCols: 8,
  /** Points per cleared piece, before the cascade multiplier. */
  pointsPerPiece: 10,
  /** Safety stop for cascades; real boards settle in a handful of steps. */
  maxCascadeSteps: 50,
  /** Attempts at generating a fair board before giving up. */
  maxGenerateAttempts: 1000,
  /** Attempts at rearranging the existing pieces before generating fresh ones. */
  maxShuffleAttempts: 200,
} as const;

/** Cascade step 1 scores ×1, step 2 scores ×2, and so on. */
export function cascadeMultiplier(step: number): number {
  return step;
}

export function pointsForClear(piecesCleared: number, step: number): number {
  return piecesCleared * ENGINE_CONFIG.pointsPerPiece * cascadeMultiplier(step);
}
