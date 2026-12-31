import { describe, expect, it } from 'vitest';
import { LEVELS } from '../levels';
import { cashEarned, canPlace, cityCash, cityItems, CITY_SIZE, isKindOpen, levelPay, parseCity, REPLAY_PAY, WELCOME_CASH, type City } from './city';
import { CITY_KINDS, cityKind } from './city-catalog';
import { mergeSaves, syncedPart } from './merge';
import {
  addProfile,
  buildCityItem,
  emptySave,
  getProfile,
  moveCityItem,
  parseSave,
  recordLevel,
  recordLevelWinStats,
  removeCityItem,
  serializeSave,
  type SaveData,
} from './save';

const T = (s: number) => new Date(1_800_000_000_000 + s * 1000);
const kind = (id: string) => cityKind(id)!;
const player = (deviceId = 'd1'): SaveData => {
  const r = addProfile({ ...emptySave(), deviceId }, 'Kid', 'captain', 'k', T(0));
  if ('error' in r) throw new Error(r.error);
  return r.save;
};
const kid = (s: SaveData) => getProfile(s, 'k')!;
const win = (s: SaveData, level: number, stars: number) => recordLevelWinStats(recordLevel(s, 'k', level, stars, 1000).save, 'k', stars);
const winTo = (s: SaveData, level: number) => {
  for (let i = 1; i <= level; i++) s = win(s, i, 3);
  return s;
};
const standing = (s: SaveData) => cityItems(kid(s).city).map((i) => `${i.kind.id}@${i.key}`).sort();

describe('city cash', () => {
  it('starts with a gift and pays more for stars and later levels', () => {
    expect(cityCash(kid(player()))).toBe(WELCOME_CASH);
    expect(cityCash(kid(win(player(), 1, 1)))).toBe(WELCOME_CASH + 75);
    expect(levelPay(1, 3)).toBeGreaterThan(levelPay(1, 1));
    expect(levelPay(300, 1)).toBeGreaterThan(levelPay(1, 1));
    expect(levelPay(5, 0)).toBe(0);
  });

  it('pays a little for a replay, and the difference for a new star', () => {
    const once = win(player(), 1, 2);
    expect(cashEarned(kid(win(once, 1, 1))) - cashEarned(kid(once))).toBe(REPLAY_PAY);
    expect(cashEarned(kid(win(once, 1, 3))) - cashEarned(kid(once))).toBe(25 + REPLAY_PAY);
  });

  it('pays for levels won before cities existed', () => {
    const old = JSON.parse(serializeSave(winTo(player(), 3)));
    delete old.profiles[0].city;
    const p = kid(parseSave(JSON.stringify(old)));
    expect(p.city).toEqual({});
    expect(cityCash(p)).toBe(WELCOME_CASH + 3 * levelPay(1, 3));
  });
});

describe('building', () => {
  it('spends cash, and gives it all back when the building is put away', () => {
    let s = buildCityItem(player(), 'k', kind('cottage-red'), 4, 4, T(1));
    expect(cityCash(kid(s))).toBe(WELCOME_CASH - 60);
    s = removeCityItem(s, 'k', '4,4', T(2));
    expect(standing(s)).toEqual([]);
    expect(cityCash(kid(s))).toBe(WELCOME_CASH);
  });

  it('refuses what is locked, too expensive, off the island or in the way', () => {
    const s = player();
    expect(buildCityItem(s, 'k', kind('barn'), 0, 0, T(1))).toBe(s); // locked
    const rich = winTo(player(), 5);
    expect(isKindOpen(kid(rich), kind('barn'))).toBe(true);
    expect(buildCityItem(rich, 'k', kind('barn'), CITY_SIZE - 1, 0, T(1))).toBe(rich);
    const built = buildCityItem(rich, 'k', kind('barn'), 3, 3, T(1));
    expect(buildCityItem(built, 'k', kind('road'), 4, 4, T(2))).toBe(built);
    expect(canPlace(kid(built).city, kind('road'), 5, 4)).toBe(true);
    let poor = player();
    for (let i = 0; i < 4; i++) poor = buildCityItem(poor, 'k', kind('cottage-red'), i, 0, T(i));
    expect(standing(poor)).toHaveLength(3); // 200 buys three at 60
  });

  it('moves a building for free, even onto part of its old spot', () => {
    const s = buildCityItem(winTo(player(), 5), 'k', kind('barn'), 3, 3, T(1));
    const moved = moveCityItem(s, 'k', '3,3', 4, 3, T(2));
    expect(standing(moved)).toEqual(['barn@4,3']);
    expect(cityCash(kid(moved))).toBe(cityCash(kid(s)));
    expect(moveCityItem(s, 'k', '9,9', 1, 1, T(2))).toBe(s);
  });

  it('survives a save and load, and drops junk', () => {
    const s = buildCityItem(player(), 'k', kind('tree'), 2, 2, T(1));
    expect(kid(parseSave(serializeSave(s))).city).toEqual(kid(s).city);
    expect(parseCity({ '1,1': ['tree', 5], '99,1': ['tree', 5], x: ['tree', 5], '2,2': 'tree', '3,3': ['tree', -1], '01,1': ['tree', 5] })).toEqual({ '1,1': ['tree', 5] });
  });
});

describe('syncing cities', () => {
  const both = (a: SaveData, b: SaveData) => {
    const ab = mergeSaves(a, b);
    expect(syncedPart(ab)).toEqual(syncedPart(mergeSaves(b, a)));
    return ab;
  };
  const start = player();
  const other = (s: SaveData): SaveData => ({ ...s, deviceId: 'd2' });

  it('keeps what both devices built', () => {
    const m = both(buildCityItem(start, 'k', kind('tree'), 1, 1, T(1)), buildCityItem(other(start), 'k', kind('road'), 2, 2, T(2)));
    expect(standing(m)).toEqual(['road@2,2', 'tree@1,1']);
  });

  it('does not bring back a building that was put away', () => {
    const built = buildCityItem(start, 'k', kind('tree'), 1, 1, T(5));
    // Even when the other device's clock runs behind.
    expect(standing(both(removeCityItem(built, 'k', '1,1', T(1)), other(built)))).toEqual([]);
  });

  it('keeps the newest of two overlapping buildings and refunds the other', () => {
    const rich = winTo(start, 5);
    const m = both(buildCityItem(rich, 'k', kind('barn'), 3, 3, T(1)), buildCityItem(other(rich), 'k', kind('tree'), 4, 4, T(2)));
    expect(standing(m)).toEqual(['tree@4,4']);
    expect(cityCash(kid(m))).toBe(cashEarned(kid(m)) - 15);
    // Taking the tree away doesn't make the hidden barn pop back.
    expect(standing(removeCityItem(m, 'k', '4,4', T(3)))).toEqual([]);
  });
});

describe('the catalog', () => {
  it('has unique ids and levels that exist', () => {
    expect(new Set(CITY_KINDS.map((c) => c.id)).size).toBe(CITY_KINDS.length);
    for (const c of CITY_KINDS) {
      expect(c.id.length).toBeLessThanOrEqual(24);
      expect(c.level).toBeLessThanOrEqual(LEVELS.length);
    }
  });

  it('lets a kid with one star per level afford each building when it opens', () => {
    let total = WELCOME_CASH;
    const earned = [total];
    for (let l = 1; l <= LEVELS.length; l++) earned.push((total += levelPay(l, 1)));
    for (const c of CITY_KINDS) expect(earned[c.level], c.name).toBeGreaterThanOrEqual(c.cost);
  });

  it('ignores kinds it does not know but keeps them', () => {
    const city: City = parseCity({ '1,1': ['moon-base', 5] });
    expect(cityItems(city)).toEqual([]);
    expect(city['1,1']).toEqual(['moon-base', 5]);
  });
});
