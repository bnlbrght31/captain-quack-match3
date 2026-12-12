import type { Goal } from '../src/game/level';
import type { PieceType } from '../src/engine';
export declare const DESIGNS: {
  name: string;
  tier: 'gentle' | 'medium' | 'hard' | 'expert';
  shape: string[] | null;
  pieces: number | PieceType[];
  goal: Goal;
  items?: string[];
  toys?: number;
}[];
