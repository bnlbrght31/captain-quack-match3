import { describe, expect, it } from 'vitest';
import { createRng, makeMove, parseBoard, type MoveResult } from '../engine';
import { THRESHOLDS } from './achievement-config';
import { ACHIEVEMENTS, achievementStates, mergeUnlocks, newUnlocks, rankFor, rankName, thresholdFor, totalRanks } from './achievements';
import { addProfile, emptySave, getProfile, saveFreePlay, type Profile } from './save';
import { addLevelWin, addMove, emptyStats, parseStats } from './stats';

const T = [100, 500, 2_000, 10_000, 50_000];

function profile(): Profile {
  const r = addProfile(emptySave(), 'Sam', 'cow', 'sam', new Date());
  if ('error' in r) throw new Error(r.error);
  return r.profile;
}

function accepted(r: MoveResult) {
  if (!r.accepted) throw new Error(r.reason);
  return r;
}

describe('ranks', () => {
  it('names the ranks, then keeps going past Admiral', () => {
    expect([0, 1, 2, 3, 4, 5, 6, 7, 8].map(rankName)).toEqual([
      'Not yet',
      'Deckhand',
      'Sailor',
      'First Mate',
      'Captain',
      'Admiral',
      'Admiral II',
      'Admiral III',
      'Admiral IV',
    ]);
  });

  it('doubles the threshold for each rank after Admiral', () => {
    expect(thresholdFor(T, 5)).toBe(50_000);
    expect(thresholdFor(T, 6)).toBe(100_000);
    expect(thresholdFor(T, 7)).toBe(200_000);
  });

  it('works out the rank and what the next one needs', () => {
    expect(rankFor(T, 0)).toMatchObject({ tier: 0, name: 'Not yet', next: 100, nextName: 'Deckhand', floor: 0 });
    expect(rankFor(T, 312)).toMatchObject({ tier: 1, name: 'Deckhand', next: 500, nextName: 'Sailor', floor: 100 });
    expect(rankFor(T, 500)).toMatchObject({ tier: 2, name: 'Sailor', next: 2_000 });
    expect(rankFor(T, 120_000)).toMatchObject({ tier: 6, name: 'Admiral II', next: 200_000, nextName: 'Admiral III' });
  });

  it('always has a next rank, so nothing is ever "complete"', () => {
    expect(rankFor(T, 10_000_000).next).toBeGreaterThan(10_000_000);
  });
});

describe('the achievement list', () => {
  it('has every achievement (6 collectors, 4 makers, 4 item badges, 7 others incl. Iceberg Dodger)', () => {
    expect(ACHIEVEMENTS).toHaveLength(21);
    expect(ACHIEVEMENTS.filter((a) => a.id.startsWith('collect-'))).toHaveLength(6);
    expect(ACHIEVEMENTS.filter((a) => a.id.startsWith('make-'))).toHaveLength(4);
    expect(new Set(ACHIEVEMENTS.map((a) => a.id)).size).toBe(21);
    expect(ACHIEVEMENTS.some((a) => a.id === 'iceberg-dodger')).toBe(true);
    expect(ACHIEVEMENTS.some((a) => a.id === 'master-painter')).toBe(true);
  });

  it('reads thresholds from the config', () => {
    expect(ACHIEVEMENTS.find((a) => a.id === 'cascade-champ')?.thresholds).toEqual(THRESHOLDS.cascadeChamp);
  });

  it('shows progress toward the next rank', () => {
    const p = { ...profile(), stats: { ...emptyStats(), cleared: { ...emptyStats().cleared, cow: 300 } } };
    const cow = achievementStates(p).find((s) => s.def.id === 'collect-cow')!;
    expect(cow).toMatchObject({ value: 300, name: 'Deckhand', next: 500 });
    expect(cow.progress).toBeCloseTo(0.5); // 100 → 500, at 300
  });
});

describe('unlocks', () => {
  it('reports each achievement that reached a new rank', () => {
    const before = profile();
    const after = { ...before, stats: { ...before.stats, levelWins: 10, combos: 5 } };
    const unlocks = newUnlocks(before, after);
    expect(unlocks.map((u) => [u.def.id, u.name])).toEqual([
      ['level-climber', 'Sailor'],
      ['combo-master', 'Deckhand'],
    ]);
  });

  it('reports nothing when no rank changed', () => {
    const before = { ...profile(), stats: { ...emptyStats(), levelWins: 6 } };
    expect(newUnlocks(before, { ...before, stats: { ...before.stats, levelWins: 7 } })).toEqual([]);
  });

  it('counts the free-play best toward its achievement', () => {
    const before = profile();
    const save = saveFreePlay({ ...emptySave(), profiles: [before] }, 'sam', {
      board: parseBoard(['CWM', 'DNB', 'CWM']),
      score: 6_000,
      movesMade: 50,
    });
    expect(newUnlocks(before, getProfile(save, 'sam')!).map((u) => u.def.id)).toEqual(['free-play-high-score']);
  });

  it('shows one toast per achievement, at the highest rank reached', () => {
    const climber = ACHIEVEMENTS.find((a) => a.id === 'level-climber')!;
    const combo = ACHIEVEMENTS.find((a) => a.id === 'combo-master')!;
    const merged = mergeUnlocks([
      { def: climber, tier: 1, name: 'Deckhand' },
      { def: combo, tier: 1, name: 'Deckhand' },
      { def: climber, tier: 2, name: 'Sailor' },
    ]);
    expect(merged.map((u) => [u.def.id, u.name])).toEqual([
      ['level-climber', 'Sailor'],
      ['combo-master', 'Deckhand'],
    ]);
  });

  it('adds up ranks for the home screen', () => {
    const p = { ...profile(), stats: { ...emptyStats(), levelWins: 10, combos: 5 } };
    expect(totalRanks(p)).toBe(3); // Sailor (2) + Deckhand (1)
  });
});

describe('stats', () => {
  it('counts pieces cleared by type and the longest cascade', () => {
    // Swapping (1,2)↔(0,2) makes C C C C: a rocket, and four captains cleared.
    const result = accepted(makeMove({ board: parseBoard(['CCWC', 'WMCM']), score: 0, movesMade: 0 }, { row: 1, col: 2 }, { row: 0, col: 2 }, createRng(1)));
    const s = addMove(emptyStats(), result);
    expect(s.cleared.captain).toBeGreaterThanOrEqual(4);
    expect(s.boostersMade.rocket).toBe(1);
    expect(s.longestCascade).toBe(result.steps.length);
    expect(s.combos).toBe(0);
  });

  it('counts booster combos', () => {
    const result = accepted(makeMove({ board: parseBoard(['-@CW', 'CWMD', 'MDCW']), score: 0, movesMade: 0 }, { row: 0, col: 0 }, { row: 0, col: 1 }, createRng(1)));
    expect(addMove(emptyStats(), result).combos).toBe(1);
  });

  it('keeps the longest cascade as a best, not a total', () => {
    const s = { ...emptyStats(), longestCascade: 6 };
    const short = accepted(makeMove({ board: parseBoard(['CCWC', 'WMCM']), score: 0, movesMade: 0 }, { row: 1, col: 2 }, { row: 0, col: 2 }, createRng(1)));
    expect(addMove(s, short).longestCascade).toBe(Math.max(6, short.steps.length));
  });

  it('counts level wins, stars and 3-star wins', () => {
    const s = addLevelWin(addLevelWin(emptyStats(), 3), 2);
    expect(s).toMatchObject({ levelWins: 2, starsEarned: 5, threeStarWins: 1 });
  });

  it('reads saved stats safely', () => {
    expect(parseStats(null)).toBeNull();
    const s = parseStats({ cleared: { cow: 5, mono: -3, dragon: 9 }, combos: 'lots', levelWins: 4 })!;
    expect(s.cleared.cow).toBe(5);
    expect(s.cleared.mono).toBe(0);
    expect(s.combos).toBe(0);
    expect(s.levelWins).toBe(4);
  });
});

describe('item badges', () => {
  it('counts broken crates, popped bubbles and washed sand', async () => {
    const { makeMove, parseBoard, createRng } = await import('../engine');
    const { addMove, emptyStats } = await import('./stats');
    const board = parseBoard(['W1mM', 'CCDW', 'MNCB', 'DBWN'], undefined, ['....', 's...', '....', '....']);
    const r = makeMove({ board, score: 0, movesMade: 0 }, { row: 1, col: 2 }, { row: 2, col: 2 }, createRng(1));
    if (!r.accepted) throw new Error(r.reason);
    const stats = addMove(emptyStats(), r);
    expect(stats.items.crate).toBeGreaterThanOrEqual(1);
    expect(stats.items.bubble).toBeGreaterThanOrEqual(1);
    expect(stats.items.sand).toBeGreaterThanOrEqual(1);
    expect(ACHIEVEMENTS.find((a) => a.id === 'crate-buster')?.thresholds).toEqual(THRESHOLDS.itemClearer);
  });
});
