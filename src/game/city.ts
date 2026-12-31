// Each kid's city, and the cash that pays for it.
//
// Nothing here stores an amount of cash. It's always worked out:
//   cash = welcome gift + pay for the best stars on every level + a little for each replay
//          − the price of everything standing in the city
// So levels won before cities existed pay too, syncing can't double it, and putting a building
// away gives all its cash back.
//
// The city is a map from a square ("x,y": the building's back corner) to [what's there, when it
// changed]. An emptied square keeps ['' , when], so another device's older copy can't bring the
// building back. Merging keeps the newest change for each square.
import { cityKind, type CityKind } from './city-catalog';
import type { LevelProgress, Profile } from './save';

/** Squares along each side of the island. */
export const CITY_SIZE = 24;
export const WELCOME_CASH = 200;
export const REPLAY_PAY = 25;

/** Kind id ('' = cleared) and when it changed, in seconds. */
export type CitySquare = [kind: string, at: number];
export type City = Record<string, CitySquare>;

export interface CityItem {
  key: string;
  kind: CityKind;
  x: number;
  y: number;
  at: number;
}

export const squareKey = (x: number, y: number) => `${x},${y}`;

// ---- cash ------------------------------------------------------------------------------------

/** What a level pays for its best stars: later levels pay more, and so does every star. */
export function levelPay(levelId: number, stars: number): number {
  return stars > 0 ? 50 + 10 * Math.floor((levelId - 1) / 10) + 25 * stars : 0;
}

type Earner = Pick<Profile, 'levels' | 'stats'>;

/** All the cash a kid has ever earned. */
export function cashEarned(p: Earner): number {
  const won = Object.entries(p.levels).filter(([, l]: [string, LevelProgress]) => l.stars > 0);
  const replays = Math.max(0, p.stats.levelWins - won.length);
  return WELCOME_CASH + REPLAY_PAY * replays + won.reduce((sum, [id, l]) => sum + levelPay(Number(id), l.stars), 0);
}

/** The cash a kid can spend now. (Two devices spending offline can overshoot: that shows as 0.) */
export function cityCash(p: Earner & Pick<Profile, 'city'>): number {
  return Math.max(0, cashEarned(p) - cityItems(p.city).reduce((sum, i) => sum + i.kind.cost, 0));
}

/** A building opens once its level is won. */
export function isKindOpen(p: Pick<Profile, 'levels'>, kind: CityKind): boolean {
  return kind.level === 0 || (p.levels[kind.level]?.stars ?? 0) > 0;
}

// ---- the map ---------------------------------------------------------------------------------

const overlaps = (ax: number, ay: number, as: number, bx: number, by: number, bs: number) =>
  ax < bx + bs && bx < ax + as && ay < by + bs && by < ay + as;

const inBounds = (x: number, y: number, size: number) =>
  Number.isInteger(x) && Number.isInteger(y) && x >= 0 && y >= 0 && x + size <= CITY_SIZE && y + size <= CITY_SIZE;

const parseKey = (key: string) => key.split(',').map(Number) as [number, number];

/**
 * What's standing in the city. Two devices building offline can end up with buildings on top of
 * each other after a sync: the newest one stands, and the other one's cash comes back.
 */
export function cityItems(city: City): CityItem[] {
  const all: CityItem[] = [];
  for (const [key, [id, at]] of Object.entries(city)) {
    const kind = cityKind(id);
    const [x, y] = parseKey(key);
    if (kind && inBounds(x, y, kind.size)) all.push({ key, kind, x, y, at });
  }
  all.sort((a, c) => c.at - a.at || (a.key < c.key ? -1 : 1));
  const taken = new Set<string>();
  const out: CityItem[] = [];
  for (const item of all) {
    const squares: string[] = [];
    for (let dx = 0; dx < item.kind.size; dx++) for (let dy = 0; dy < item.kind.size; dy++) squares.push(squareKey(item.x + dx, item.y + dy));
    if (squares.some((s) => taken.has(s))) continue;
    for (const s of squares) taken.add(s);
    out.push(item);
  }
  return out;
}

/** Whether a building fits there. `movingKey` is the building being moved (it can overlap itself). */
export function canPlace(city: City, kind: CityKind, x: number, y: number, movingKey?: string): boolean {
  if (!inBounds(x, y, kind.size)) return false;
  return !cityItems(city).some((i) => i.key !== movingKey && overlaps(x, y, kind.size, i.x, i.y, i.kind.size));
}

/** Set squares, always newer than what was there. Also clears buildings hidden under another one. */
function write(city: City, changes: Record<string, string>, now: Date): City {
  const next: City = { ...city };
  const seconds = Math.floor(now.getTime() / 1000);
  const set = (key: string, kind: string) => (next[key] = [kind, Math.max(seconds, (city[key]?.[1] ?? 0) + 1)]);
  const standing = new Set(cityItems(city).map((i) => i.key));
  for (const [key, [id]] of Object.entries(city)) if (cityKind(id) && !standing.has(key)) set(key, '');
  for (const [key, id] of Object.entries(changes)) set(key, id);
  return next;
}

/** Build something. Null if it's locked, too expensive or doesn't fit. */
export function buildInCity(p: Profile, kind: CityKind, x: number, y: number, now: Date): City | null {
  if (!isKindOpen(p, kind) || cityCash(p) < kind.cost || !canPlace(p.city, kind, x, y)) return null;
  return write(p.city, { [squareKey(x, y)]: kind.id }, now);
}

/** Move a building (free). Null if it's gone or doesn't fit. */
export function moveInCity(city: City, key: string, x: number, y: number, now: Date): City | null {
  const item = cityItems(city).find((i) => i.key === key);
  if (!item || !canPlace(city, item.kind, x, y, key)) return null;
  const to = squareKey(x, y);
  return to === key ? city : write(city, { [key]: '', [to]: item.kind.id }, now);
}

/** Take a building down. All its cash comes back. Null if it's gone already. */
export function removeFromCity(city: City, key: string, now: Date): City | null {
  return cityItems(city).some((i) => i.key === key) ? write(city, { [key]: '' }, now) : null;
}

/** The newer change to one square (ties: a fixed order, so both devices agree). */
export function newerSquare(a: CitySquare, c: CitySquare): CitySquare {
  if (a[1] !== c[1]) return a[1] > c[1] ? a : c;
  return a[0] >= c[0] ? a : c;
}

/** Read a saved city. Unknown kinds are kept (a newer version of the game may know them). */
export function parseCity(x: unknown): City {
  const out: City = {};
  if (typeof x !== 'object' || x === null || Array.isArray(x)) return out;
  for (const [key, v] of Object.entries(x)) {
    if (!/^\d{1,2},\d{1,2}$/.test(key) || !Array.isArray(v) || v.length !== 2) continue;
    const [kind, at] = v as unknown[];
    const [cx, cy] = parseKey(key);
    if (key !== squareKey(cx, cy) || !inBounds(cx, cy, 1)) continue;
    if (typeof kind !== 'string' || kind.length > 24 || !Number.isInteger(at) || (at as number) < 0) continue;
    out[key] = [kind, at as number];
  }
  return out;
}
