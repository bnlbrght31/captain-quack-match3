import { describe, expect, it } from 'vitest';
import { CITY_SIZE, cityItems, type City } from '../game/city';
import { CITY_KINDS } from '../game/city-catalog';
import { hasArt } from './city-art';
import { cornerFor, depth, itemAt, nearestFree, toGround, toMap } from './city-geometry';

describe('city map geometry', () => {
  it('goes from squares to pixels and back', () => {
    const { mx, my } = toMap(7.5, 3.25);
    expect(toGround(mx, my)).toEqual({ x: 7.5, y: 3.25 });
  });

  it('keeps a building on the island', () => {
    expect(cornerFor(-5, 100, 2)).toEqual({ x: 0, y: CITY_SIZE - 2 });
    expect(cornerFor(5, 5, 2)).toEqual({ x: 4, y: 4 });
  });

  it('draws a building in front of everything behind it, whatever the sizes', () => {
    for (const a of [1, 2, 3]) {
      for (const b of [1, 2, 3]) {
        // b touches a's right or left front wall anywhere along it.
        for (let k = 1 - b; k < a; k++) {
          expect(depth(a, k, b)).toBeGreaterThan(depth(0, 0, a));
          expect(depth(k, a, b)).toBeGreaterThan(depth(0, 0, a));
        }
      }
    }
  });

  it('picks the tall building when its roof is tapped, not the square behind', () => {
    const city: City = { '5,5': ['lighthouse', 1], '4,4': ['road', 1] };
    const items = cityItems(city);
    const roof = toMap(4.5, 4.5);
    expect(itemAt(items, roof.mx, roof.my, (i) => (i.kind.id === 'lighthouse' ? 130 : 0))?.kind.id).toBe('lighthouse');
    const side = toMap(10.5, 10.5);
    expect(itemAt(items, side.mx, side.my, () => 0)).toBeNull();
  });

  it('finds the closest free spot, or none', () => {
    expect(nearestFree(5, 5, (x, y) => x === 7 && y === 4)).toEqual({ x: 7, y: 4 });
    expect(nearestFree(5, 5, () => false)).toBeNull();
  });

  it('has a drawing for everything in the catalog', () => {
    for (const c of CITY_KINDS) expect(hasArt(c.id), c.id).toBe(true);
  });
});
