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
  { from: 76, title: 'Treasure Cove' },
  { from: 91, title: 'Sandcastle Shore' },
  { from: 106, title: 'Captain’s Vault' },
  { from: 121, title: 'Lost Luggage' },
  { from: 136, title: 'Gift Harbor' },
  { from: 151, title: 'Cannon Point' },
  { from: 166, title: 'Crab Walk' },
  { from: 181, title: 'Jelly Bay' },
  { from: 196, title: 'Soapy Sea' },
  { from: 211, title: 'Pearl Springs' },
  { from: 226, title: 'Current Channel' },
  { from: 241, title: 'Whirlpool Reef' },
  { from: 256, title: 'Puzzle Lagoon' },
  { from: 271, title: 'Coconut Grove' },
  { from: 286, title: 'Piñata Party' },
];

export function getLevel(id: number): LevelDef | undefined {
  return LEVELS[id - 1];
}

/** The last level of each sea (finishing one earns a reward). */
export function seaEnds(): number[] {
  return LEVEL_SECTIONS.map((_, i) => (LEVEL_SECTIONS[i + 1]?.from ?? LEVELS.length + 1) - 1).filter((id) => id <= LEVELS.length);
}
