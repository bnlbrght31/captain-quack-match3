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
  jigsaw?: string[];
  flow?: 'up' | 'left' | 'right';
  portals?: [[number, number], [number, number]][];
  pearls?: number;
}[];
