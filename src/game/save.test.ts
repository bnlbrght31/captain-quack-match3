import { describe, expect, it } from 'vitest';
import { createBoard, createRng, newGame, parseBoard } from '../engine';
import {
  addProfile,
  deleteProfile,
  emptySave,
  getProfile,
  canSkipLevel,
  isLevelUnlocked,
  isSkipped,
  MAX_PROFILES,
  minuteLeaderboard,
  nextLevel,
  parseSave,
  recordLevel,
  recordLevelFail,
  recordLevelWinStats,
  recordMinuteScore,
  saveFreePlay,
  serializeSave,
  SKIP_AFTER_FAILS,
  skipLevel,
  starsLeaderboard,
  TOP_SCORES,
  totalStars,
  updateProfile,
  validateBoard,
  validateName,
  type SaveData,
} from './save';
import { emptyStats } from './stats';

const NOW = new Date('2026-12-11T20:00:00Z');

function withProfiles(...names: string[]): SaveData {
  let save = emptySave();
  names.forEach((name, i) => {
    const r = addProfile(save, name, 'captain', `id-${i}`, NOW);
    if ('error' in r) throw new Error(r.error);
    save = r.save;
  });
  return save;
}

describe('profiles', () => {
  it('adds a profile with a tidied name and empty progress', () => {
    const r = addProfile(emptySave(), '  Lucy   May ', 'cow', 'a', NOW);
    if ('error' in r) throw new Error(r.error);
    expect(r.profile).toMatchObject({ id: 'a', name: 'Lucy May', avatar: 'cow', freePlay: null, freePlayBest: 0, minuteBest: 0 });
    expect(r.save.profiles).toHaveLength(1);
  });

  it('allows up to 5 profiles', () => {
    const save = withProfiles('A', 'B', 'C', 'D', 'E');
    expect(save.profiles).toHaveLength(MAX_PROFILES);
    expect(addProfile(save, 'F', 'bull', 'f', NOW)).toEqual({ error: 'too-many' });
  });

  it('needs a name, and no two kids can share one', () => {
    const save = withProfiles('Sam');
    expect(validateName(save, '   ')).toBe('empty-name');
    expect(validateName(save, 'sam')).toBe('name-taken');
    expect(validateName(save, 'Sam', 'id-0')).toBeNull(); // keeping your own name is fine
    expect(validateName(save, 'Sammy')).toBeNull();
  });

  it('cuts long names to 12 characters', () => {
    const r = addProfile(emptySave(), 'Bartholomew-the-Great', 'mono', 'x', NOW);
    expect('profile' in r && r.profile.name).toBe('Bartholomew-');
  });

  it('renames a profile and changes its avatar', () => {
    const r = updateProfile(withProfiles('Sam'), 'id-0', { name: 'Samuel', avatar: 'bigDino' });
    if ('error' in r) throw new Error(r.error);
    expect(getProfile(r.save, 'id-0')).toMatchObject({ name: 'Samuel', avatar: 'bigDino' });
  });

  it('refuses a rename to a name that is taken', () => {
    expect(updateProfile(withProfiles('Sam', 'Ada'), 'id-0', { name: 'ADA' })).toEqual({ error: 'name-taken' });
  });

  it('deletes a profile along with its Minute Rush scores', () => {
    let save = withProfiles('Sam', 'Ada');
    save = recordMinuteScore(save, 'id-0', 500, NOW).save;
    save = recordMinuteScore(save, 'id-1', 400, NOW).save;
    save = deleteProfile(save, 'id-0');
    expect(save.profiles.map((p) => p.name)).toEqual(['Ada']);
    expect(save.minuteTop.map((s) => s.profileId)).toEqual(['id-1']);
  });
});

describe('free play saving', () => {
  it('keeps the board and score, and the best only goes up', () => {
    const state = newGame(createRng(1));
    let save = saveFreePlay(withProfiles('Sam'), 'id-0', { ...state, score: 900, movesMade: 12 });
    expect(getProfile(save, 'id-0')).toMatchObject({ freePlay: { score: 900, movesMade: 12 }, freePlayBest: 900 });
    save = saveFreePlay(save, 'id-0', { ...state, score: 100, movesMade: 2 });
    expect(getProfile(save, 'id-0')?.freePlayBest).toBe(900);
  });

  it('forgets the game when starting over, keeping the best', () => {
    let save = saveFreePlay(withProfiles('Sam'), 'id-0', { ...newGame(createRng(1)), score: 300 });
    save = saveFreePlay(save, 'id-0', null);
    expect(getProfile(save, 'id-0')).toMatchObject({ freePlay: null, freePlayBest: 300 });
  });

  it("doesn't touch other kids' saves", () => {
    const save = saveFreePlay(withProfiles('Sam', 'Ada'), 'id-0', { ...newGame(createRng(1)), score: 300 });
    expect(getProfile(save, 'id-1')?.freePlay).toBeNull();
  });
});

describe('Minute Rush top 10', () => {
  it('ranks scores best first', () => {
    let save = withProfiles('Sam', 'Ada');
    save = recordMinuteScore(save, 'id-0', 300, NOW).save;
    const r = recordMinuteScore(save, 'id-1', 500, NOW);
    expect(r.rank).toBe(1);
    expect(r.save.minuteTop.map((s) => s.score)).toEqual([500, 300]);
  });

  it('lets one kid hold several places', () => {
    let save = withProfiles('Sam');
    for (const s of [100, 200, 300]) save = recordMinuteScore(save, 'id-0', s, NOW).save;
    expect(save.minuteTop.map((s) => s.score)).toEqual([300, 200, 100]);
  });

  it('keeps only the top 10, and says when a score missed out', () => {
    let save = withProfiles('Sam');
    for (let i = 1; i <= 12; i++) save = recordMinuteScore(save, 'id-0', i * 100, NOW).save;
    expect(save.minuteTop).toHaveLength(TOP_SCORES);
    expect(save.minuteTop.at(-1)?.score).toBe(300);
    expect(recordMinuteScore(save, 'id-0', 250, NOW).rank).toBeNull();
    expect(recordMinuteScore(save, 'id-0', 350, NOW).rank).toBe(10);
  });

  it('puts a tie below the score that got there first', () => {
    let save = withProfiles('Sam', 'Ada');
    save = recordMinuteScore(save, 'id-0', 400, NOW).save;
    const r = recordMinuteScore(save, 'id-1', 400, NOW);
    expect(r.rank).toBe(2);
    expect(r.save.minuteTop.map((s) => s.profileId)).toEqual(['id-0', 'id-1']);
  });

  it("tracks each kid's personal best", () => {
    let save = withProfiles('Sam');
    const first = recordMinuteScore(save, 'id-0', 400, NOW);
    expect(first.isBest).toBe(true);
    save = first.save;
    expect(recordMinuteScore(save, 'id-0', 300, NOW).isBest).toBe(false);
    expect(getProfile(save, 'id-0')?.minuteBest).toBe(400);
  });

  it('leaves a zero score off the board', () => {
    expect(recordMinuteScore(withProfiles('Sam'), 'id-0', 0, NOW).rank).toBeNull();
  });

  it('shows current names after a rename', () => {
    let save = recordMinuteScore(withProfiles('Sam'), 'id-0', 400, NOW).save;
    const r = updateProfile(save, 'id-0', { name: 'Samuel' });
    if ('error' in r) throw new Error(r.error);
    save = r.save;
    expect(minuteLeaderboard(save)[0].name).toBe('Samuel');
  });
});

describe('level progress', () => {
  it('only opens a level once the one before it is finished', () => {
    let save = withProfiles('Sam');
    const p = () => getProfile(save, 'id-0')!;
    expect(isLevelUnlocked(p(), 1)).toBe(true);
    expect(isLevelUnlocked(p(), 2)).toBe(false);
    save = recordLevel(save, 'id-0', 1, 0, 300).save; // failed attempt
    expect(isLevelUnlocked(p(), 2)).toBe(false);
    const r = recordLevel(save, 'id-0', 1, 1, 400);
    expect(r.firstClear).toBe(true);
    save = r.save;
    expect(isLevelUnlocked(p(), 2)).toBe(true);
    expect(isLevelUnlocked(p(), 3)).toBe(false);
  });

  it('can raise stars on a replay but never lower them', () => {
    let save = recordLevel(withProfiles('Sam'), 'id-0', 1, 2, 800).save;
    const worse = recordLevel(save, 'id-0', 1, 1, 300);
    expect(worse.moreStars).toBe(false);
    expect(getProfile(worse.save, 'id-0')!.levels[1]).toEqual({ stars: 2, best: 800 });
    const better = recordLevel(worse.save, 'id-0', 1, 3, 1200);
    expect(better.moreStars).toBe(true);
    save = better.save;
    expect(getProfile(save, 'id-0')!.levels[1]).toEqual({ stars: 3, best: 1200 });
  });

  it('adds up stars and finds the next level to play', () => {
    let save = withProfiles('Sam');
    save = recordLevel(save, 'id-0', 1, 3, 900).save;
    save = recordLevel(save, 'id-0', 2, 1, 200).save;
    const p = getProfile(save, 'id-0')!;
    expect(totalStars(p)).toBe(4);
    expect(nextLevel(p, 30)).toBe(3);
    expect(nextLevel(getProfile(withProfiles('Ada'), 'id-0')!, 30)).toBe(1);
  });

  it('keeps level progress through a save and load, dropping junk', () => {
    const save = recordLevel(withProfiles('Sam'), 'id-0', 1, 3, 900).save;
    expect(parseSave(serializeSave(save))).toEqual(save);
    const data = JSON.parse(serializeSave(save));
    data.profiles[0].levels = { 1: { stars: 9, best: 50 }, x: { stars: 1, best: 1 }, 2: 'no' };
    expect(parseSave(JSON.stringify(data)).profiles[0].levels).toEqual({ 1: { stars: 3, best: 50 } });
  });

  it('offers a skip only after five failed tries in a row', () => {
    let save = withProfiles('Sam');
    const p = () => getProfile(save, 'id-0')!;
    for (let i = 1; i < SKIP_AFTER_FAILS; i++) save = recordLevelFail(save, 'id-0', 1).save;
    expect(canSkipLevel(p(), 1)).toBe(false);
    expect(skipLevel(save, 'id-0', 1)).toBe(save); // not allowed yet
    const r = recordLevelFail(save, 'id-0', 1);
    expect(r.fails).toBe(SKIP_AFTER_FAILS);
    save = r.save;
    expect(canSkipLevel(p(), 1)).toBe(true);
  });

  it('a win resets the failed tries', () => {
    let save = withProfiles('Sam');
    for (let i = 0; i < 4; i++) save = recordLevelFail(save, 'id-0', 2).save;
    save = recordLevel(save, 'id-0', 2, 1, 500).save;
    expect(getProfile(save, 'id-0')!.levels[2]).toEqual({ stars: 1, best: 500 });
    save = recordLevelFail(save, 'id-0', 2).save;
    expect(getProfile(save, 'id-0')!.levels[2].fails).toBe(1);
    expect(canSkipLevel(getProfile(save, 'id-0')!, 2)).toBe(false); // already won: no skip
  });

  it('skipping opens the next level with no stars, and Play skips past it', () => {
    let save = withProfiles('Sam');
    save = recordLevel(save, 'id-0', 1, 2, 500).save;
    for (let i = 0; i < SKIP_AFTER_FAILS; i++) save = recordLevelFail(save, 'id-0', 2).save;
    save = skipLevel(save, 'id-0', 2);
    const p = getProfile(save, 'id-0')!;
    expect(isSkipped(p, 2)).toBe(true);
    expect(isLevelUnlocked(p, 3)).toBe(true);
    expect(isLevelUnlocked(p, 4)).toBe(false);
    expect(totalStars(p)).toBe(2);
    expect(nextLevel(p, 30)).toBe(3);
    expect(canSkipLevel(p, 2)).toBe(false); // already skipped
  });

  it('a skipped level won later earns its stars and loses the life ring', () => {
    let save = withProfiles('Sam');
    for (let i = 0; i < SKIP_AFTER_FAILS; i++) save = recordLevelFail(save, 'id-0', 1).save;
    save = skipLevel(save, 'id-0', 1);
    save = recordLevel(save, 'id-0', 1, 3, 900).save;
    const p = getProfile(save, 'id-0')!;
    expect(isSkipped(p, 1)).toBe(false);
    expect(p.levels[1].stars).toBe(3);
    expect(isLevelUnlocked(p, 2)).toBe(true);
  });

  it('sends Play back to a skipped level only once everything else is done', () => {
    let save = withProfiles('Sam');
    for (let i = 0; i < SKIP_AFTER_FAILS; i++) save = recordLevelFail(save, 'id-0', 2).save;
    save = recordLevel(save, 'id-0', 1, 1, 100).save;
    save = skipLevel(save, 'id-0', 2);
    save = recordLevel(save, 'id-0', 3, 1, 100).save;
    expect(nextLevel(getProfile(save, 'id-0')!, 3)).toBe(2);
  });

  it('keeps fails and skips through a save and load', () => {
    let save = withProfiles('Sam');
    for (let i = 0; i < SKIP_AFTER_FAILS; i++) save = recordLevelFail(save, 'id-0', 1).save;
    save = skipLevel(save, 'id-0', 1);
    save = recordLevelFail(save, 'id-0', 2).save;
    expect(parseSave(serializeSave(save))).toEqual(save);
    expect(getProfile(parseSave(serializeSave(save)), 'id-0')!.levels).toEqual({
      1: { stars: 0, best: 0, fails: SKIP_AFTER_FAILS, skipped: true },
      2: { stars: 0, best: 0, fails: 1 },
    });
  });

  it('loads a save from before levels existed', () => {
    const data = JSON.parse(serializeSave(withProfiles('Sam')));
    delete data.profiles[0].levels;
    expect(parseSave(JSON.stringify(data)).profiles[0].levels).toEqual({});
  });
});

describe('stars leaderboard', () => {
  it('ranks kids by total stars, then highest level finished', () => {
    let save = withProfiles('Sam', 'Ada', 'Bo');
    save = recordLevel(save, 'id-0', 1, 3, 900).save; // Sam: 3 stars, level 1
    save = recordLevel(save, 'id-1', 1, 1, 300).save; // Ada: 3 stars, up to level 3
    save = recordLevel(save, 'id-1', 2, 1, 300).save;
    save = recordLevel(save, 'id-1', 3, 1, 300).save;
    const rows = starsLeaderboard(save);
    expect(rows.map((r) => [r.profile.name, r.rank, r.stars, r.highestLevel])).toEqual([
      ['Ada', 1, 3, 3],
      ['Sam', 2, 3, 1],
      ['Bo', 3, 0, 0],
    ]);
  });

  it('gives kids who tie the same rank', () => {
    let save = withProfiles('Sam', 'Ada');
    save = recordLevel(save, 'id-0', 1, 2, 900).save;
    save = recordLevel(save, 'id-1', 1, 2, 500).save;
    expect(starsLeaderboard(save).map((r) => r.rank)).toEqual([1, 1]);
  });
});

describe('achievement stats in the save', () => {
  it('starts new players at zero', () => {
    expect(getProfile(withProfiles('Sam'), 'id-0')!.stats).toEqual(emptyStats());
  });

  it('counts level wins', () => {
    const save = recordLevelWinStats(withProfiles('Sam'), 'id-0', 3);
    expect(getProfile(save, 'id-0')!.stats).toMatchObject({ levelWins: 1, starsEarned: 3, threeStarWins: 1 });
  });

  it('gives players saved before achievements credit for the levels they had won', () => {
    let save = recordLevel(withProfiles('Sam'), 'id-0', 1, 3, 900).save;
    save = recordLevel(save, 'id-0', 2, 2, 700).save;
    const data = JSON.parse(serializeSave(save));
    delete data.profiles[0].stats;
    delete data.profiles[0].tallies;
    expect(parseSave(JSON.stringify(data)).profiles[0].stats).toMatchObject({ levelWins: 2, starsEarned: 5, threeStarWins: 1 });
  });

  it('turns a pre-sync total into a tally of its own, losing nothing', () => {
    let save = withProfiles('Sam');
    save = recordLevelWinStats(save, 'id-0', 3);
    const data = JSON.parse(serializeSave(save));
    data.profiles[0].stats = data.profiles[0].tallies.local;
    delete data.profiles[0].tallies;
    const p = parseSave(JSON.stringify(data)).profiles[0];
    expect(Object.keys(p.tallies)).toEqual(['legacy-id-0']);
    expect(p.stats.levelWins).toBe(1);
  });

  it('keeps a separate tally per device, adding them up', () => {
    let save = { ...withProfiles('Sam'), deviceId: 'phone' };
    save = recordLevelWinStats(save, 'id-0', 3);
    save = recordLevelWinStats({ ...save, deviceId: 'pad' }, 'id-0', 2);
    const p = getProfile(save, 'id-0')!;
    expect(p.tallies.phone.levelWins).toBe(1);
    expect(p.tallies.pad.starsEarned).toBe(2);
    expect(p.stats).toMatchObject({ levelWins: 2, starsEarned: 5, threeStarWins: 1 });
  });

  it('remembers deleted players and when a name changed', () => {
    let save = withProfiles('Sam', 'Ada');
    save = deleteProfile(save, 'id-1', NOW);
    expect(save.deleted).toEqual({ 'id-1': NOW.toISOString() });
    const later = new Date('2026-12-12T09:00:00Z');
    const r = updateProfile(save, 'id-0', { name: 'Sammy' }, later);
    if ('error' in r) throw new Error(r.error);
    expect(getProfile(r.save, 'id-0')!.editedAt).toBe(later.toISOString());
    expect(parseSave(serializeSave(r.save))).toEqual(r.save);
  });
});

describe('loading saved data', () => {
  it('round-trips through JSON', () => {
    let save = withProfiles('Sam', 'Ada');
    save = saveFreePlay(save, 'id-0', { ...newGame(createRng(3)), score: 120, movesMade: 4 });
    save = recordMinuteScore(save, 'id-1', 700, NOW).save;
    expect(parseSave(serializeSave(save))).toEqual(save);
  });

  it('gives an empty save for nothing, garbage or an unknown version', () => {
    expect(parseSave(null)).toEqual(emptySave());
    expect(parseSave('not json {')).toEqual(emptySave());
    expect(parseSave('[1,2,3]')).toEqual(emptySave());
    expect(parseSave(JSON.stringify({ version: 99, profiles: [] }))).toEqual(emptySave());
  });

  it('drops broken profiles and scores but keeps the good ones', () => {
    const good = withProfiles('Sam');
    const raw = JSON.stringify({
      ...good,
      profiles: [...good.profiles, { id: 7, name: 'Bad' }, { id: 'z', name: 'NoAvatar' }],
      minuteTop: [{ profileId: 'id-0', name: 'Sam', avatar: 'captain', score: 'lots', date: 'x' }],
    });
    const save = parseSave(raw);
    expect(save.profiles.map((p) => p.name)).toEqual(['Sam']);
    expect(save.minuteTop).toEqual([]);
  });

  it('drops a corrupted free-play board but keeps the profile', () => {
    const save = saveFreePlay(withProfiles('Sam'), 'id-0', { ...newGame(createRng(1)), score: 50 });
    const data = JSON.parse(serializeSave(save));
    data.profiles[0].freePlay.board.cells[0].pop(); // a short row
    const loaded = parseSave(JSON.stringify(data));
    expect(loaded.profiles[0]).toMatchObject({ name: 'Sam', freePlay: null, freePlayBest: 50 });
  });
});

describe('validateBoard', () => {
  it('accepts real boards, including boosters and blocked cells', () => {
    expect(validateBoard(createBoard(createRng(2)))).not.toBeNull();
    expect(validateBoard(JSON.parse(JSON.stringify(parseBoard(['C@W', '#|M', '^*B']))))).not.toBeNull();
  });

  it('rejects broken boards', () => {
    const board = () => JSON.parse(JSON.stringify(parseBoard(['CWM', 'DNB'])));
    const unknownPiece = board();
    unknownPiece.cells[0][0].type = 'dragon';
    const dupId = board();
    dupId.cells[0][1].id = dupId.cells[0][0].id;
    const staleNextId = board();
    staleNextId.nextId = 1;
    const pieceInHole = board();
    pieceInHole.playable[0][0] = false;
    for (const b of [unknownPiece, dupId, staleNextId, pieceInHole, null, {}, { rows: 2 }]) {
      expect(validateBoard(b)).toBeNull();
    }
  });
});
