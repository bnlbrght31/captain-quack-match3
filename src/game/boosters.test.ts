import { describe, expect, it } from 'vitest';
import {
  BOOSTER_CAP,
  giveReward,
  levelWinRewards,
  newSupply,
  parseSupply,
  rankReward,
  supplyCounts,
  toolCounts,
  useFromSupply,
  type BoosterSupply,
} from './boosters';
import { addProfile, emptySave, getProfile, grantRewards, parseSave, serializeSave, spendBooster } from './save';

const give = (s: BoosterSupply, id: string, grant: Partial<Record<'pickaxe' | 'rowRocket' | 'anchor' | 'fan', number>>) =>
  giveReward(s, { id, grant })!.supply;

describe('booster supply', () => {
  it('starts every new player with 2 of each', () => {
    expect(supplyCounts(newSupply())).toEqual(toolCounts(2));
  });

  it('gives each reward only once', () => {
    let s = give(newSupply(), 'stars3-level-4', { pickaxe: 1 });
    expect(giveReward(s, { id: 'stars3-level-4', grant: { pickaxe: 1 } })).toBeNull();
    s = give(s, 'stars3-level-5', { pickaxe: 1 });
    expect(supplyCounts(s).pickaxe).toBe(4);
  });

  it('caps each kind at 9, topping up to the cap', () => {
    let s = newSupply();
    for (let i = 0; i < 6; i++) s = give(s, `r${i}`, { fan: 1 });
    expect(supplyCounts(s).fan).toBe(8);
    const r = giveReward(s, { id: 'big', grant: { fan: 3, anchor: 1 } })!;
    expect(r.added.fan).toBe(1);
    expect(r.added.anchor).toBe(1);
    expect(supplyCounts(r.supply).fan).toBe(BOOSTER_CAP);
  });

  it('uses boosters per device and refuses when none are left', () => {
    let s: BoosterSupply | null = newSupply();
    s = useFromSupply(s, 'phone', 'anchor');
    s = useFromSupply(s!, 'tablet', 'anchor');
    expect(supplyCounts(s!).anchor).toBe(0);
    expect(s!.used).toEqual({ phone: { ...toolCounts(), anchor: 1 }, tablet: { ...toolCounts(), anchor: 1 } });
    expect(useFromSupply(s!, 'phone', 'anchor')).toBeNull();
  });

  it('works out level-win rewards', () => {
    const seas = [10, 20, 30];
    expect(levelWinRewards(4, 3, 1, seas).map((r) => r.id)).toEqual(['stars3-level-4']);
    expect(levelWinRewards(4, 3, 3, seas)).toEqual([]);
    expect(levelWinRewards(4, 2, 0, seas)).toEqual([]);
    expect(levelWinRewards(10, 1, 0, seas)).toEqual([{ id: 'sea-1', grant: { rowRocket: 1, anchor: 1 } }]);
    expect(levelWinRewards(20, 3, 0, seas).map((r) => r.id)).toEqual(['stars3-level-20', 'sea-2']);
    expect(levelWinRewards(20, 2, 1, seas)).toEqual([]); // the sea was already finished
    expect(rankReward('cascade', 2)).toEqual({ id: 'rank-cascade-2', grant: { fan: 1 } });
  });

  it('reads saved supplies and drops junk', () => {
    const s = useFromSupply(give(newSupply(), 'x', { fan: 1 }), 'dev', 'fan')!;
    expect(parseSupply(JSON.parse(JSON.stringify(s)))).toEqual(s);
    expect(parseSupply(undefined)).toEqual(newSupply());
    expect(parseSupply({ rewards: { a: { fan: -1 }, b: { pickaxe: 2 } }, used: { d: 'no' } })).toEqual({
      rewards: { b: { ...toolCounts(), pickaxe: 2 } },
      used: {},
    });
  });
});

describe('boosters in the save', () => {
  const NOW = new Date('2026-12-12T12:00:00Z');
  const made = () => {
    const r = addProfile(emptySave(), 'Sam', 'cow', 'sam', NOW);
    if ('error' in r) throw new Error(r.error);
    return r.save;
  };

  it('new players get the welcome boosters, and old saves do too', () => {
    expect(supplyCounts(getProfile(made(), 'sam')!.boosters)).toEqual(toolCounts(2));
    const data = JSON.parse(serializeSave(made()));
    delete data.profiles[0].boosters;
    expect(supplyCounts(parseSave(JSON.stringify(data)).profiles[0].boosters)).toEqual(toolCounts(2));
  });

  it('grants rewards and spends boosters, surviving a save and load', () => {
    let save = made();
    const g = grantRewards(save, 'sam', [
      { id: 'stars3-level-1', grant: { pickaxe: 1 } },
      { id: 'sea-1', grant: { rowRocket: 1, anchor: 1 } },
    ]);
    expect(g.added).toEqual({ pickaxe: 1, rowRocket: 1, anchor: 1, fan: 0 });
    save = g.save;
    expect(grantRewards(save, 'sam', [{ id: 'sea-1', grant: { rowRocket: 1 } }]).added.rowRocket).toBe(0);
    save = spendBooster(save, 'sam', 'dev1', 'fan')!;
    save = spendBooster(save, 'sam', 'dev1', 'fan')!;
    expect(spendBooster(save, 'sam', 'dev1', 'fan')).toBeNull();
    const back = parseSave(serializeSave(save));
    expect(back).toEqual(save);
    expect(supplyCounts(getProfile(back, 'sam')!.boosters)).toEqual({ pickaxe: 3, rowRocket: 3, anchor: 3, fan: 0 });
  });
});
