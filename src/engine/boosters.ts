import { samePos } from './board';
import type { MatchGroup } from './match';
import type { BoosterKind, Orientation, Pos } from './types';

export interface BoosterSpec {
  booster: BoosterKind;
  orientation?: Orientation;
}

/**
 * Which booster a match makes, if any. When a match fits more than one shape the
 * stronger booster wins: 5 in a line (rainbow) > T or L (bomb) > 4 in a line (rocket)
 * > 2×2 square (helicopter). A plain line of 3 makes nothing.
 */
export function boosterForGroup(group: MatchGroup): BoosterSpec | null {
  if (group.runs.some((r) => r.cells.length >= 5)) return { booster: 'rainbow' };
  const hasH = group.runs.some((r) => r.orientation === 'horizontal');
  const hasV = group.runs.some((r) => r.orientation === 'vertical');
  if (hasH && hasV) return { booster: 'bomb' };
  const four = group.runs.find((r) => r.cells.length === 4);
  // The rocket flies along the line of the match that made it.
  if (four) return { booster: 'rocket', orientation: four.orientation };
  if (group.squares.length > 0) return { booster: 'helicopter' };
  return null;
}

/**
 * Where the new booster goes: on the cell the player's swapped piece landed in, if it's
 * part of this match. Otherwise (cascades): where the T or L crosses, the middle of the
 * longest line, or the bottom-left of the square.
 */
export function boosterCell(group: MatchGroup, preferred: Pos[] = []): Pos {
  for (const p of preferred) if (group.cells.some((c) => samePos(c, p))) return p;

  const horizontal = group.runs.filter((r) => r.orientation === 'horizontal');
  const vertical = group.runs.filter((r) => r.orientation === 'vertical');
  for (const h of horizontal) {
    for (const v of vertical) {
      const cross = h.cells.find((c) => v.cells.some((d) => samePos(c, d)));
      if (cross) return cross;
    }
  }
  if (group.runs.length > 0) {
    const longest = group.runs.reduce((a, b) => (b.cells.length > a.cells.length ? b : a));
    return longest.cells[Math.floor((longest.cells.length - 1) / 2)];
  }
  return group.squares[0].cells[2];
}
