// The game's levels. Edit tools/levels-design.mjs and run `npm run levels` to change them:
// that plays each level with bots to set move limits and star scores, then rewrites levels.json.
import { parseLevels, type LevelDef } from '../game/level';
import data from './levels.json';

export const LEVELS: LevelDef[] = parseLevels(data);

/** Where the map changes scenery: levels 1–10, 11–20, 21–30. */
export const LEVEL_SECTIONS = [
  { from: 1, title: 'Calm Waters' },
  { from: 11, title: 'Open Sea' },
  { from: 21, title: 'Stormy Seas' },
];

export function getLevel(id: number): LevelDef | undefined {
  return LEVELS[id - 1];
}
