// Everything a kid can put in their city: what it costs, how big it is, and which level opens it.
// Buildings are only for looks. Ids are saved, so never rename or reuse one.

export type CityGroup = 'homes' | 'shops' | 'fun' | 'nature';

export interface CityKind {
  id: string;
  name: string;
  cost: number;
  /** Squares along each side (every building is square, which keeps the drawing order simple). */
  size: 1 | 2 | 3;
  group: CityGroup;
  /** The level to win before it can be built (0 = from the start). */
  level: number;
  /** Small things that are painted on by tapping or dragging: roads, water, plants. */
  brush?: true;
}

export const CITY_GROUPS: { id: CityGroup; title: string }[] = [
  { id: 'homes', title: 'Homes' },
  { id: 'shops', title: 'Shops' },
  { id: 'fun', title: 'Fun' },
  { id: 'nature', title: 'Roads & plants' },
];

const k = (group: CityGroup, id: string, name: string, cost: number, size: 1 | 2 | 3, level: number): CityKind => ({ id, name, cost, size, group, level });
const b = (id: string, name: string, cost: number, level = 0): CityKind => ({ id, name, cost, size: 1, group: 'nature', level, brush: true });

export const CITY_KINDS: CityKind[] = [
  k('homes', 'cottage-red', 'Red Cottage', 60, 1, 0),
  k('homes', 'cottage-blue', 'Blue Cottage', 60, 1, 0),
  k('homes', 'cottage-yellow', 'Yellow Cottage', 60, 1, 0),
  k('homes', 'barn', 'Cow Barn', 250, 2, 5),
  k('homes', 'captain-house', 'Captain’s House', 400, 2, 10),
  k('homes', 'townhouse', 'Town House', 150, 1, 14),
  k('homes', 'apartments', 'Apartments', 350, 1, 25),
  k('homes', 'farmhouse', 'Big Farmhouse', 600, 2, 40),
  k('homes', 'tower', 'Sky Tower', 1200, 2, 100),
  k('homes', 'treehouse', 'Coconut Treehouse', 1500, 1, 285),
  k('homes', 'palace', 'Pearl Palace', 3000, 3, 225),

  k('shops', 'ice-cream', 'Ice Cream Stand', 100, 1, 2),
  k('shops', 'bakery', 'Bakery', 160, 1, 7),
  k('shops', 'fish-market', 'Fish Market', 200, 1, 18),
  k('shops', 'toy-shop', 'Toy Shop', 600, 2, 45),
  k('shops', 'paint-studio', 'Paint Studio', 700, 1, 75),
  k('shops', 'bank', 'Captain’s Bank', 1200, 2, 120),
  k('shops', 'station', 'Train Station', 1400, 2, 135),
  k('shops', 'gift-shop', 'Gift Shop', 1200, 1, 150),
  k('shops', 'crab-shack', 'Crab Shack', 1300, 1, 180),
  k('shops', 'car-wash', 'Bubbly Car Wash', 1700, 2, 210),

  k('fun', 'fountain', 'Fountain', 150, 1, 8),
  k('fun', 'playground', 'Playground', 300, 2, 12),
  k('fun', 'lighthouse', 'Lighthouse', 500, 1, 20),
  k('fun', 'pirate-ship', 'Pirate Ship', 700, 2, 30),
  k('fun', 'aquarium', 'Aquarium', 900, 2, 60),
  k('fun', 'treasure', 'Treasure Pile', 800, 1, 90),
  k('fun', 'sandcastle', 'Giant Sandcastle', 1100, 2, 105),
  k('fun', 'fort', 'Cannon Fort', 1600, 2, 165),
  k('fun', 'jelly-dome', 'Jellyfish Dome', 1800, 2, 195),
  k('fun', 'pool', 'Whirlpool Pool', 2000, 2, 255),
  k('fun', 'museum', 'Puzzle Museum', 2400, 3, 270),
  k('fun', 'ferris-wheel', 'Ferris Wheel', 2200, 2, 240),
  k('fun', 'golden-duck', 'Golden Captain Quack', 5000, 3, 300),

  b('road', 'Road', 5),
  b('path', 'Sandy Path', 5),
  b('water', 'Water', 10),
  b('flowers', 'Flowers', 10),
  b('bush', 'Bush', 10),
  b('tree', 'Tree', 15),
  b('palm', 'Palm Tree', 15),
  b('pine', 'Pine Tree', 15, 6),
  b('bench', 'Bench', 20, 4),
  b('lamp', 'Lamp', 20, 9),
  b('flag', 'Flag', 25, 16),
];

const BY_ID = new Map(CITY_KINDS.map((c) => [c.id, c]));

export function cityKind(id: string): CityKind | undefined {
  return BY_ID.get(id);
}

/** What winning this level opens in the city shop. */
export function kindsOpenedBy(level: number): CityKind[] {
  return CITY_KINDS.filter((c) => c.level === level);
}
