import { describe, expect, it } from 'vitest';
import { createRng, type Rng } from '../engine';
import { supplyCounts } from './boosters';
import { likelySameKids, mergeKids, mergeSaves, resolveId, syncedPart } from './merge';
import {
  addProfile,
  deleteProfile,
  emptySave,
  getProfile,
  grantRewards,
  parseSave,
  recordLevel,
  recordLevelFail,
  recordLevelWinStats,
  recordMinuteScore,
  serializeSave,
  spendBooster,
  updateProfile,
  type SaveData,
} from './save';

const T0 = new Date('2026-12-12T10:00:00Z');
const at = (min: number) => new Date(T0.getTime() + min * 60_000);

function base(): SaveData {
  let save = emptySave();
  for (const [i, name] of ['Sam', 'Ada', 'Lou'].entries()) {
    const r = addProfile(save, name, 'cow', `kid-${i}`, at(i));
    if ('error' in r) throw new Error(r.error);
    save = r.save;
  }
  return save;
}

const device = (save: SaveData, id: string): SaveData => ({ ...save, deviceId: id });
const same = (a: SaveData, b: SaveData) => expect(syncedPart(a)).toEqual(syncedPart(b));
/** A save that went through JSON, as it would to and from the cloud. */
const wire = (s: SaveData) => parseSave(serializeSave(syncedPart(s)));

/** One device playing offline: random level wins, fails, badges, boosters, scores, renames. */
function play(save: SaveData, rng: Rng, steps: number, clock: number): { save: SaveData; wins: number } {
  let wins = 0;
  for (let i = 0; i < steps; i++) {
    const kids = save.profiles;
    if (kids.length === 0) break;
    const kid = kids[Math.floor(rng() * kids.length)].id;
    const level = 1 + Math.floor(rng() * 12);
    const roll = rng();
    if (roll < 0.35) {
      const stars = 1 + Math.floor(rng() * 3);
      save = recordLevel(save, kid, level, stars, Math.floor(rng() * 5000)).save;
      save = recordLevelWinStats(save, kid, stars);
      wins++;
    } else if (roll < 0.5) {
      save = recordLevelFail(save, kid, level).save;
    } else if (roll < 0.62) {
      save = grantRewards(save, kid, [{ id: `stars3-level-${level}`, grant: { pickaxe: 1 } }]).save;
    } else if (roll < 0.74) {
      save = spendBooster(save, kid, save.deviceId, 'pickaxe') ?? save;
    } else if (roll < 0.86) {
      save = recordMinuteScore(save, kid, Math.floor(rng() * 3000), at(clock + i)).save;
    } else if (roll < 0.95) {
      const r = updateProfile(save, kid, { avatar: rng() < 0.5 ? 'bull' : 'mono' }, at(clock + i));
      if (!('error' in r)) save = r.save;
    } else {
      const r = updateProfile(save, kid, { name: `${getProfile(save, kid)!.name.slice(0, 3)}${Math.floor(rng() * 9)}` }, at(clock + i));
      if (!('error' in r)) save = r.save;
    }
  }
  return { save, wins };
}

describe('merging two devices', () => {
  it('gives the same result in any order, and merging again changes nothing', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const rng = createRng(seed);
      const start = base();
      const a = play(device(start, 'phone'), rng, 40, 100);
      const b = play(device(start, 'pad'), rng, 40, 200);
      const c = play(device(start, 'pod'), rng, 25, 300);
      const ab = mergeSaves(a.save, wire(b.save));
      const ba = mergeSaves(b.save, wire(a.save));
      same(ab, ba);
      same(mergeSaves(ab, wire(ab)), ab);
      same(mergeSaves(ab, wire(b.save)), ab);
      // three devices, grouped either way
      same(mergeSaves(ab, wire(c.save)), mergeSaves(a.save, wire(mergeSaves(b.save, wire(c.save)))));
      // no level win counted twice or lost
      const total = ab.profiles.reduce((n, p) => n + p.stats.levelWins, 0);
      expect(total).toBe(a.wins + b.wins);
    }
  });

  it('keeps the best stars and scores and combines boosters', () => {
    let a = device(base(), 'phone');
    let b = device(base(), 'pad');
    a = recordLevel(a, 'kid-0', 3, 3, 900).save;
    b = recordLevel(b, 'kid-0', 3, 1, 1200).save;
    a = grantRewards(a, 'kid-0', [{ id: 'sea-1', grant: { rowRocket: 1, anchor: 1 } }]).save;
    b = grantRewards(b, 'kid-0', [{ id: 'sea-1', grant: { rowRocket: 1, anchor: 1 } }]).save; // the same reward on both
    a = spendBooster(a, 'kid-0', 'phone', 'fan')!;
    b = spendBooster(b, 'kid-0', 'pad', 'fan')!;
    const m = mergeSaves(a, wire(b));
    const kid = getProfile(m, 'kid-0')!;
    expect(kid.levels[3]).toEqual({ stars: 3, best: 1200 });
    expect(supplyCounts(kid.boosters)).toEqual({ pickaxe: 2, rowRocket: 3, anchor: 3, fan: 0 });
  });

  it('keeps the newest name and buddy', () => {
    let a = device(base(), 'phone');
    let b = device(base(), 'pad');
    const r1 = updateProfile(a, 'kid-1', { name: 'Addie' }, at(50));
    const r2 = updateProfile(b, 'kid-1', { name: 'Ada B', avatar: 'bull' }, at(60));
    if ('error' in r1 || 'error' in r2) throw new Error();
    a = r1.save;
    b = r2.save;
    for (const m of [mergeSaves(a, wire(b)), mergeSaves(b, wire(a))]) {
      expect(getProfile(m, 'kid-1')).toMatchObject({ name: 'Ada B', avatar: 'bull' });
    }
  });

  it("never brings back a deleted player, or their scores", () => {
    let a = device(base(), 'phone');
    let b = device(base(), 'pad');
    a = deleteProfile(a, 'kid-2', at(30));
    b = recordLevel(b, 'kid-2', 1, 3, 500).save;
    b = recordMinuteScore(b, 'kid-2', 999, at(31)).save;
    for (const m of [mergeSaves(a, wire(b)), mergeSaves(b, wire(a))]) {
      expect(getProfile(m, 'kid-2')).toBeUndefined();
      expect(m.minuteTop.some((s) => s.profileId === 'kid-2')).toBe(false);
    }
  });

  it('keeps this device’s free-play boards and id, and never uploads them', () => {
    const a = device(base(), 'phone');
    const withBoard = { ...a, profiles: a.profiles.map((p) => ({ ...p, freePlay: { board: {} as never, score: 5, movesMade: 1 } })) };
    expect(syncedPart(withBoard).profiles.every((p) => p.freePlay === null)).toBe(true);
    expect(syncedPart(withBoard).deviceId).toBe('');
    const m = mergeSaves(withBoard, wire(device(base(), 'pad')));
    expect(m.deviceId).toBe('phone');
    expect(m.profiles.every((p) => p.freePlay?.score === 5)).toBe(true);
  });

  it('combines the Minute Rush top 10 from both devices', () => {
    let a = device(base(), 'phone');
    let b = device(base(), 'pad');
    for (let i = 0; i < 8; i++) a = recordMinuteScore(a, 'kid-0', 100 + i, at(i)).save;
    for (let i = 0; i < 8; i++) b = recordMinuteScore(b, 'kid-1', 200 + i, at(i)).save;
    const m = mergeSaves(a, wire(b));
    expect(m.minuteTop).toHaveLength(10);
    expect(m.minuteTop[0].score).toBe(207);
    expect(m.minuteTop.at(-1)!.score).toBe(106);
  });
});

describe('the same kid on two devices', () => {
  it('spots players with the same name', () => {
    let a = device(base(), 'phone');
    const r = addProfile(emptySave(), 'sam', 'bull', 'pad-sam', at(5));
    if ('error' in r) throw new Error();
    a = mergeSaves(a, wire(r.save));
    expect(likelySameKids(a).map(([x, y]) => [x.id, y.id])).toEqual([['kid-0', 'pad-sam']]);
  });

  it('folds one into the other, and every device follows', () => {
    let phone = device(base(), 'phone');
    const r = addProfile(device(emptySave(), 'pad'), 'Sam', 'bull', 'pad-sam', at(5));
    if ('error' in r) throw new Error();
    let pad = recordLevel(r.save, 'pad-sam', 2, 3, 700).save;
    pad = recordLevelWinStats(pad, 'pad-sam', 3);
    pad = recordMinuteScore(pad, 'pad-sam', 1500, at(6)).save;
    phone = recordLevel(phone, 'kid-0', 1, 2, 300).save;
    phone = recordLevelWinStats(phone, 'kid-0', 2);

    phone = mergeKids(mergeSaves(phone, wire(pad)), 'kid-0', 'pad-sam');
    const sam = getProfile(phone, 'kid-0')!;
    expect(getProfile(phone, 'pad-sam')).toBeUndefined();
    expect(sam.levels).toEqual({ 1: { stars: 2, best: 300 }, 2: { stars: 3, best: 700 } });
    expect(sam.stats.levelWins).toBe(2);
    expect(phone.minuteTop[0]).toMatchObject({ profileId: 'kid-0', score: 1500 });

    // The pad keeps playing as its old Sam until it syncs, then follows the alias.
    pad = recordLevel(pad, 'pad-sam', 3, 1, 100).save;
    const padAfter = mergeSaves(pad, wire(phone));
    expect(getProfile(padAfter, 'pad-sam')).toBeUndefined();
    expect(getProfile(padAfter, 'kid-0')!.levels[3]).toEqual({ stars: 1, best: 100 });
    same(mergeSaves(phone, wire(padAfter)), padAfter);
    expect(resolveId(padAfter.aliases, 'pad-sam')).toBe('kid-0');
  });
});
