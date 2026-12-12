// The game's levels. Edit tools/levels-design.mjs and run `npm run levels` to change them:
// that plays each level with bots to set move limits and star scores, then rewrites levels.json.
import { parseLevels, type LevelDef } from '../game/level';
import data from './levels.json';

export const LEVELS: LevelDef[] = parseLevels(data);

/** Where the map changes scenery: levels 1–10, 11–20, 21–30, then 15-level seas with special items. */
export const LEVEL_SECTIONS = [
  { from: 1, title: 'Calm Waters' },
  { from: 11, title: 'Open Sea' },
  { from: 21, title: 'Stormy Seas' },
  { from: 31, title: 'Toy Bay' },
  { from: 46, title: 'Kelp Reef' },
  { from: 61, title: 'Paint Bay' },
];

export function getLevel(id: number): LevelDef | undefined {
  return LEVELS[id - 1];
}

/** The last level of each sea (finishing one earns a reward). */
export function seaEnds(): number[] {
  return LEVEL_SECTIONS.map((_, i) => (LEVEL_SECTIONS[i + 1]?.from ?? LEVELS.length + 1) - 1).filter((id) => id <= LEVELS.length);
}
