import { mostCommonType, type Activation } from './blast';
import { cloneBoard, playablePositions } from './board';
import type { Rng } from './rng';
import type { Board, BoosterKind, BoosterPiece, ColorPiece, Pos } from './types';

/** Two boosters swapped together. Names list the stronger booster first. */
export type ComboKind =
  | 'rainbow+rainbow'
  | 'rainbow+bomb'
  | 'rainbow+rocket'
  | 'rainbow+helicopter'
  | 'bomb+bomb'
  | 'rocket+bomb'
  | 'rocket+rocket'
  | 'helicopter+bomb'
  | 'helicopter+rocket'
  | 'helicopter+helicopter';

const RANK: Record<BoosterKind, number> = { rainbow: 0, helicopter: 1, rocket: 2, bomb: 3 };

export function comboKind(a: BoosterKind, b: BoosterKind): ComboKind {
  const [first, second] = RANK[a] <= RANK[b] ? [a, b] : [b, a];
  return `${first}+${second}` as ComboKind;
}

/** A piece the rainbow turned into a booster (rainbow + bomb/rocket/helicopter). */
export interface Conversion {
  pos: Pos;
  from: ColorPiece;
  to: BoosterPiece;
}

export interface ComboPlan {
  combo: ComboKind;
  /** The board after any conversions. */
  board: Board;
  conversions: Conversion[];
  activations: Activation[];
  /** Cells whose boosters get used up (the two swapped ones, plus converted pieces). */
  consumed: Pos[];
}

/**
 * Plan what two swapped boosters do together. `center` is where the moving booster landed;
 * `other` is the cell the second booster now sits in.
 */
export function planCombo(
  board: Board,
  center: Pos,
  other: Pos,
  moving: BoosterPiece,
  still: BoosterPiece,
  rng: Rng,
): ComboPlan {
  const combo = comboKind(moving.booster, still.booster);
  const consumed = [center, other];
  const base = { combo, board, conversions: [] as Conversion[], consumed };
  const rocket = [moving, still].find((p) => p.booster === 'rocket');

  switch (combo) {
    case 'rainbow+rainbow':
      return { ...base, activations: [{ kind: 'board', origin: center }] };

    case 'rainbow+bomb':
    case 'rainbow+rocket':
    case 'rainbow+helicopter': {
      // Every piece of the most common type turns into the other booster, then they all fire.
      const kind = combo.split('+')[1] as BoosterKind;
      const next = cloneBoard(board);
      const target = mostCommonType(next);
      const conversions: Conversion[] = [];
      if (target) {
        for (const pos of playablePositions(next)) {
          const piece = next.cells[pos.row][pos.col];
          if (piece?.type !== target) continue;
          const to: BoosterPiece = { id: next.nextId++, booster: kind };
          if (kind === 'rocket') to.orientation = rng() < 0.5 ? 'horizontal' : 'vertical';
          next.cells[pos.row][pos.col] = to;
          conversions.push({ pos, from: piece, to });
        }
      }
      const activations: Activation[] = conversions.map(({ pos, to }) => ({
        kind: kind === 'bomb' ? 'bomb' : kind === 'rocket' ? 'rocket' : 'helicopter',
        origin: pos,
        ...(to.orientation && { orientation: to.orientation }),
      }));
      return {
        ...base,
        board: next,
        conversions,
        activations,
        consumed: [...consumed, ...conversions.map((c) => c.pos)],
      };
    }

    case 'bomb+bomb':
      return { ...base, activations: [{ kind: 'bigBomb', origin: center }] };

    case 'rocket+bomb':
      return { ...base, activations: [{ kind: 'bigCross', origin: center }] };

    case 'rocket+rocket':
      return { ...base, activations: [{ kind: 'cross', origin: center }] };

    case 'helicopter+bomb':
      return { ...base, activations: [{ kind: 'helicopter', origin: center, carried: 'bomb' }] };

    case 'helicopter+rocket':
      return {
        ...base,
        activations: [
          { kind: 'helicopter', origin: center, carried: 'rocket', orientation: rocket?.orientation ?? 'horizontal' },
        ],
      };

    case 'helicopter+helicopter':
      return {
        ...base,
        activations: [0, 1, 2].map(() => ({ kind: 'helicopter' as const, origin: center })),
      };
  }
}
