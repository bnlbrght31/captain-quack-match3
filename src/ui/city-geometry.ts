// Where things are on the city map: ground squares ↔ map pixels, and what a tap landed on.
// No DOM, so it's unit-tested.
import { CITY_SIZE, type CityItem } from '../game/city';
import { SQ_H, SQ_W } from './city-art';

/** The map pixel of a ground point (whole numbers are the back corners of squares). */
export function toMap(x: number, y: number): { mx: number; my: number } {
  return { mx: (x - y) * (SQ_W / 2), my: (x + y) * (SQ_H / 2) };
}

/** The ground point under a map pixel. */
export function toGround(mx: number, my: number): { x: number; y: number } {
  const a = mx / (SQ_W / 2);
  const b = my / (SQ_H / 2);
  return { x: (a + b) / 2, y: (b - a) / 2 };
}

/** Drawing order: every building is square, so its middle's depth is enough. */
export const depth = (x: number, y: number, size: number) => x + y + size;

/** The back corner that centers a building on a ground point, kept on the island. */
export function cornerFor(gx: number, gy: number, size: number): { x: number; y: number } {
  const fit = (v: number) => Math.min(CITY_SIZE - size, Math.max(0, Math.round(v - size / 2)));
  return { x: fit(gx), y: fit(gy) };
}

/**
 * The building at a map pixel: front ones first, counting the part that stands up above its
 * ground (so tapping a tall roof picks that building, not the square behind it).
 */
export function itemAt(items: CityItem[], mx: number, my: number, above: (i: CityItem) => number): CityItem | null {
  const front = [...items].sort((a, b) => depth(b.x, b.y, b.kind.size) - depth(a.x, a.y, a.kind.size));
  const { x, y } = toGround(mx, my);
  for (const i of front) {
    const s = i.kind.size;
    if (x >= i.x && x < i.x + s && y >= i.y && y < i.y + s) return i;
    const c = toMap(i.x, i.y);
    const middle = c.my + (s * SQ_H) / 2;
    if (Math.abs(mx - c.mx) <= s * SQ_W * 0.3 && my <= middle && my >= c.my - above(i)) return i;
  }
  return null;
}

/** The free spot closest to a corner, looking outward in rings. Null if the island is full. */
export function nearestFree(x: number, y: number, fits: (x: number, y: number) => boolean): { x: number; y: number } | null {
  for (let r = 0; r <= CITY_SIZE; r++) {
    for (let dx = -r; dx <= r; dx++) {
      for (let dy = -r; dy <= r; dy++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) === r && fits(x + dx, y + dy)) return { x: x + dx, y: y + dy };
      }
    }
  }
  return null;
}
