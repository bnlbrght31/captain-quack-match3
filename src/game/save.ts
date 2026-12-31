// Everything saved on the device: profiles, each kid's free-play game, and the Minute Rush
// top 10. Pure functions over plain data, so the rules are unit-tested and storage is swappable.
import {
  BOOSTER_KINDS,
  PIECE_TYPES,
  type Board,
  type GameState,
  type MoveResult,
  type Piece,
  type PieceType,
} from '../engine';
import { giveReward, newSupply, parseSupply, toolCounts, useFromSupply, type BoosterSupply, type Reward, type ToolCounts } from './boosters';
import { buildInCity, moveInCity, parseCity, removeFromCity, type City } from './city';
import type { CityKind } from './city-catalog';
import { addLevelWin, addMove, emptyStats, parseStats, totalStats, type Stats } from './stats';

export const SAVE_VERSION = 1;
export const MAX_PROFILES = 5;
/** Players a save can hold once two devices' players are combined by syncing. */
export const MAX_SYNCED_PROFILES = 12;
export const MAX_NAME_LENGTH = 12;
export const TOP_SCORES = 10;

export interface FreePlaySave {
  board: Board;
  score: number;
  movesMade: number;
}

/** One level's best result for a kid. Stars never go down when replaying. */
export interface LevelProgress {
  stars: number;
  best: number;
  /** Times in a row the kid ran out of moves here (a win resets it). */
  fails?: number;
  /** Skipped after SKIP_AFTER_FAILS tries: the next level opens, with no stars or rewards. */
  skipped?: boolean;
}

/** Running out of moves this many times in a row on a level offers a Skip button. */
export const SKIP_AFTER_FAILS = 5;

export interface Profile {
  id: string;
  name: string;
  avatar: PieceType;
  createdAt: string;
  /** The free-play game to pick up again, or null if there isn't one. */
  freePlay: FreePlaySave | null;
  freePlayBest: number;
  minuteBest: number;
  /** Level id → best stars and score. A level is finished once it has a star. */
  levels: Record<number, LevelProgress>;
  /** When the name or buddy last changed (the newest change wins when devices sync). */
  editedAt: string;
  /** Lifetime counters behind the achievements: every device's tally added up (derived from `tallies`). */
  stats: Stats;
  /** Each device's own counters for this kid, by device id. */
  tallies: Record<string, Stats>;
  /** Panel boosters: rewards given and boosters used (see boosters.ts). */
  boosters: BoosterSupply;
  /** The Titanic crew the kid sails with (code '' = left one), and when that last changed. */
  group: GroupMembership | null;
  /** The kid's city (see city.ts; the cash is worked out from the levels, not saved). */
  city: City;
}

export interface GroupMembership {
  code: string;
  at: string;
}

export interface MinuteScore {
  profileId: string;
  /** Name and avatar when the score was set. The board shows the profile's current ones while it exists. */
  name: string;
  avatar: PieceType;
  score: number;
  date: string;
}

export interface SaveData {
  version: typeof SAVE_VERSION;
  profiles: Profile[];
  /** Minute Rush top 10, best first. */
  minuteTop: MinuteScore[];
  /** Deleted players (id → when), so a synced device can't bring them back. */
  deleted: Record<string, string>;
  /** Players merged into another (old id → kept id), when two devices had the same kid. */
  aliases: Record<string, string>;
  /** This device's id. Local only: never synced (see game/store.ts). */
  deviceId: string;
}

export function emptySave(): SaveData {
  return { version: SAVE_VERSION, profiles: [], minuteTop: [], deleted: {}, aliases: {}, deviceId: '' };
}

/** The tally key for this device's counters. */
const deviceKey = (save: SaveData) => save.deviceId || 'local';

// ---- profiles ------------------------------------------------------------------------------

export type ProfileError = 'empty-name' | 'name-taken' | 'too-many' | 'not-found';

export function cleanName(name: string): string {
  return name.replace(/\s+/g, ' ').trim().slice(0, MAX_NAME_LENGTH);
}

export function validateName(save: SaveData, name: string, exceptId?: string): ProfileError | null {
  const clean = cleanName(name);
  if (!clean) return 'empty-name';
  const taken = save.profiles.some((p) => p.id !== exceptId && p.name.toLowerCase() === clean.toLowerCase());
  return taken ? 'name-taken' : null;
}

export function getProfile(save: SaveData, id: string): Profile | undefined {
  return save.profiles.find((p) => p.id === id);
}

export function addProfile(
  save: SaveData,
  name: string,
  avatar: PieceType,
  id: string,
  now: Date,
): { save: SaveData; profile: Profile } | { error: ProfileError } {
  if (save.profiles.length >= MAX_PROFILES) return { error: 'too-many' };
  const error = validateName(save, name);
  if (error) return { error };
  const profile: Profile = {
    id,
    name: cleanName(name),
    avatar,
    createdAt: now.toISOString(),
    editedAt: now.toISOString(),
    freePlay: null,
    freePlayBest: 0,
    minuteBest: 0,
    levels: {},
    stats: emptyStats(),
    tallies: {},
    boosters: newSupply(),
    group: null,
    city: {},
  };
  return { save: { ...save, profiles: [...save.profiles, profile] }, profile };
}

export function updateProfile(
  save: SaveData,
  id: string,
  changes: { name?: string; avatar?: PieceType },
  now: Date = new Date(),
): { save: SaveData } | { error: ProfileError } {
  const profile = getProfile(save, id);
  if (!profile) return { error: 'not-found' };
  if (changes.name !== undefined) {
    const error = validateName(save, changes.name, id);
    if (error) return { error };
  }
  const updated: Profile = {
    ...profile,
    ...(changes.name !== undefined && { name: cleanName(changes.name) }),
    ...(changes.avatar && { avatar: changes.avatar }),
    editedAt: now.toISOString(),
  };
  return { save: { ...save, profiles: save.profiles.map((p) => (p.id === id ? updated : p)) } };
}

/** Remove a profile and its Minute Rush scores (remembered as deleted, for syncing). */
export function deleteProfile(save: SaveData, id: string, now: Date = new Date()): SaveData {
  return {
    ...save,
    profiles: save.profiles.filter((p) => p.id !== id),
    minuteTop: save.minuteTop.filter((s) => s.profileId !== id),
    deleted: { ...save.deleted, [id]: now.toISOString() },
  };
}

function patchProfile(save: SaveData, id: string, patch: (p: Profile) => Profile): SaveData {
  return { ...save, profiles: save.profiles.map((p) => (p.id === id ? patch(p) : p)) };
}

// ---- free play -----------------------------------------------------------------------------

/** Save (or with null, forget) a kid's free-play game. The best score only ever goes up. */
export function saveFreePlay(save: SaveData, id: string, state: GameState | null): SaveData {
  return patchProfile(save, id, (p) => ({
    ...p,
    freePlay: state ? { board: state.board, score: state.score, movesMade: state.movesMade } : null,
    freePlayBest: Math.max(p.freePlayBest, state?.score ?? 0),
  }));
}

// ---- levels --------------------------------------------------------------------------------

/**
 * Record a level result. Stars and best score only ever go up. Returns whether this was the
 * first time the level was finished (which unlocks the next one).
 */
export function recordLevel(
  save: SaveData,
  id: string,
  levelId: number,
  stars: number,
  score: number,
): { save: SaveData; firstClear: boolean; moreStars: boolean } {
  const profile = getProfile(save, id);
  if (!profile) return { save, firstClear: false, moreStars: false };
  const old = profile.levels[levelId] ?? { stars: 0, best: 0 };
  const next: LevelProgress = { stars: Math.max(old.stars, stars), best: Math.max(old.best, stars > 0 ? score : 0) };
  if (old.skipped) next.skipped = true;
  if (stars === 0 && old.fails) next.fails = old.fails; // a win resets the run of failed tries
  return {
    save: patchProfile(save, id, (p) => ({ ...p, levels: { ...p.levels, [levelId]: next } })),
    firstClear: old.stars === 0 && stars > 0,
    moreStars: stars > old.stars,
  };
}

/** Count a try that ran out of moves. Returns the new run of failed tries on that level. */
export function recordLevelFail(save: SaveData, id: string, levelId: number): { save: SaveData; fails: number } {
  const profile = getProfile(save, id);
  if (!profile) return { save, fails: 0 };
  const old = profile.levels[levelId] ?? { stars: 0, best: 0 };
  const fails = (old.fails ?? 0) + 1;
  return { save: patchProfile(save, id, (p) => ({ ...p, levels: { ...p.levels, [levelId]: { ...old, fails } } })), fails };
}

/** Whether the "So close!" card offers Skip: enough failed tries, not won yet, not already skipped. */
export function canSkipLevel(profile: Profile, levelId: number): boolean {
  const l = profile.levels[levelId];
  return !!l && !l.skipped && l.stars === 0 && (l.fails ?? 0) >= SKIP_AFTER_FAILS;
}

/** Skip a level: the next one opens. No stars, no badge progress, no rewards. */
export function skipLevel(save: SaveData, id: string, levelId: number): SaveData {
  const profile = getProfile(save, id);
  if (!profile || !canSkipLevel(profile, levelId)) return save;
  return patchProfile(save, id, (p) => ({ ...p, levels: { ...p.levels, [levelId]: { ...p.levels[levelId], skipped: true } } }));
}

/** Skipped and not won since: the map shows a life ring instead of stars. */
export function isSkipped(profile: Profile, levelId: number): boolean {
  const l = profile.levels[levelId];
  return !!l?.skipped && l.stars === 0;
}

/** Level 1 is always open; every other level opens once the one before it is won or skipped. */
export function isLevelUnlocked(profile: Profile, levelId: number): boolean {
  const prev = profile.levels[levelId - 1];
  return levelId === 1 || (prev?.stars ?? 0) > 0 || !!prev?.skipped;
}

export function totalStars(profile: Profile): number {
  return Object.values(profile.levels).reduce((sum, l) => sum + l.stars, 0);
}

/**
 * The level to play next: the first one neither won nor skipped. If every level is won or
 * skipped, the first skipped one (to go back for stars), else the last level.
 */
export function nextLevel(profile: Profile, levelCount: number): number {
  for (let id = 1; id <= levelCount; id++) if (!(profile.levels[id]?.stars > 0) && !profile.levels[id]?.skipped) return id;
  for (let id = 1; id <= levelCount; id++) if (isSkipped(profile, id)) return id;
  return levelCount;
}

// ---- panel boosters ------------------------------------------------------------------------

/** Give a kid rewards (each id only once). Returns what was actually added, summed. */
export function grantRewards(save: SaveData, id: string, rewards: Reward[]): { save: SaveData; added: ToolCounts } {
  const added = toolCounts();
  const profile = getProfile(save, id);
  if (!profile || rewards.length === 0) return { save, added };
  let supply = profile.boosters;
  for (const reward of rewards) {
    const r = giveReward(supply, reward);
    if (!r) continue;
    supply = r.supply;
    for (const t of Object.keys(added) as (keyof ToolCounts)[]) added[t] += r.added[t];
  }
  return { save: patchProfile(save, id, (p) => ({ ...p, boosters: supply })), added };
}

/** Use one of a kid's panel boosters on this device. Null if they have none left. */
export function spendBooster(save: SaveData, id: string, device: string, tool: keyof ToolCounts): SaveData | null {
  const profile = getProfile(save, id);
  const supply = profile && useFromSupply(profile.boosters, device, tool);
  return supply ? patchProfile(save, id, (p) => ({ ...p, boosters: supply })) : null;
}

// ---- city ------------------------------------------------------------------------------------

/** Change a kid's city. The save comes back untouched if the change isn't allowed. */
function changeCity(save: SaveData, id: string, change: (p: Profile) => City | null): SaveData {
  const profile = getProfile(save, id);
  const city = profile && change(profile);
  return !profile || !city || city === profile.city ? save : patchProfile(save, id, (p) => ({ ...p, city }));
}

export function buildCityItem(save: SaveData, id: string, kind: CityKind, x: number, y: number, now: Date = new Date()): SaveData {
  return changeCity(save, id, (p) => buildInCity(p, kind, x, y, now));
}

export function moveCityItem(save: SaveData, id: string, key: string, x: number, y: number, now: Date = new Date()): SaveData {
  return changeCity(save, id, (p) => moveInCity(p.city, key, x, y, now));
}

export function removeCityItem(save: SaveData, id: string, key: string, now: Date = new Date()): SaveData {
  return changeCity(save, id, (p) => removeFromCity(p.city, key, now));
}

// ---- groups ----------------------------------------------------------------------------------

/** Put a kid in a crew (or with '' take them out). One crew at a time. */
export function setGroup(save: SaveData, id: string, code: string, now: Date = new Date()): SaveData {
  return patchProfile(save, id, (p) => ({ ...p, group: { code, at: now.toISOString() } }));
}

/** The crew code a kid sails with, or null. */
export function groupOf(profile: Profile): string | null {
  return profile.group?.code || null;
}

// ---- lifetime stats (achievements) --------------------------------------------------------

/** Count a played move toward a kid's achievements (any mode). */
export function recordMoveStats(save: SaveData, id: string, result: Extract<MoveResult, { accepted: true }>): SaveData {
  return bumpTally(save, id, (t) => addMove(t, result));
}

/** Count a level win toward a kid's achievements. */
export function recordLevelWinStats(save: SaveData, id: string, stars: number): SaveData {
  return bumpTally(save, id, (t) => addLevelWin(t, stars));
}

/** Change this device's tally for a kid, and the total with it. */
function bumpTally(save: SaveData, id: string, change: (tally: Stats) => Stats): SaveData {
  const key = deviceKey(save);
  return patchProfile(save, id, (p) => {
    const tallies = { ...p.tallies, [key]: change(p.tallies[key] ?? emptyStats()) };
    return { ...p, tallies, stats: totalStats(tallies) };
  });
}

// ---- stars leaderboard --------------------------------------------------------------------

export interface StarsRow {
  profile: Profile;
  rank: number;
  stars: number;
  /** Highest level finished (0 if none yet). */
  highestLevel: number;
}

export function highestLevel(profile: Profile): number {
  return Object.entries(profile.levels).reduce((max, [id, l]) => (l.stars > 0 ? Math.max(max, Number(id)) : max), 0);
}

/** Every kid ranked by total stars, then highest level finished. Kids who tie share a rank. */
export function starsLeaderboard(save: SaveData): StarsRow[] {
  const rows = save.profiles
    .map((profile) => ({ profile, stars: totalStars(profile), highestLevel: highestLevel(profile), rank: 0 }))
    .sort((a, b) => b.stars - a.stars || b.highestLevel - a.highestLevel || a.profile.name.localeCompare(b.profile.name));
  rows.forEach((row, i) => {
    const prev = rows[i - 1];
    row.rank = prev && prev.stars === row.stars && prev.highestLevel === row.highestLevel ? prev.rank : i + 1;
  });
  return rows;
}

// ---- Minute Rush ---------------------------------------------------------------------------

/**
 * Record a Minute Rush score. Returns its place in the top 10 (1 = best), or null if it
 * didn't make it. A tie goes below the score that got there first.
 */
export function recordMinuteScore(
  save: SaveData,
  id: string,
  score: number,
  now: Date,
): { save: SaveData; rank: number | null; isBest: boolean } {
  const profile = getProfile(save, id);
  if (!profile) return { save, rank: null, isBest: false };
  const isBest = score > profile.minuteBest;
  let next = patchProfile(save, id, (p) => ({ ...p, minuteBest: Math.max(p.minuteBest, score) }));
  if (score <= 0) return { save: next, rank: null, isBest: false };

  const entry: MinuteScore = { profileId: id, name: profile.name, avatar: profile.avatar, score, date: now.toISOString() };
  let index = next.minuteTop.findIndex((s) => s.score < score);
  if (index === -1) index = next.minuteTop.length;
  if (index >= TOP_SCORES) return { save: next, rank: null, isBest };
  const minuteTop = [...next.minuteTop.slice(0, index), entry, ...next.minuteTop.slice(index)].slice(0, TOP_SCORES);
  next = { ...next, minuteTop };
  return { save: next, rank: index + 1, isBest };
}

/** The top 10 with each kid's current name and avatar (scores keep their own if the profile is gone). */
export function minuteLeaderboard(save: SaveData): MinuteScore[] {
  return save.minuteTop.map((s) => {
    const p = getProfile(save, s.profileId);
    return p ? { ...s, name: p.name, avatar: p.avatar } : s;
  });
}

// ---- loading -------------------------------------------------------------------------------

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null;
const isInt = (x: unknown): x is number => Number.isInteger(x);
const isPieceType = (x: unknown): x is PieceType => (PIECE_TYPES as readonly unknown[]).includes(x);

function validPiece(x: unknown): x is Piece {
  if (!isObj(x) || !isInt(x.id)) return false;
  if (x.booster === undefined) return isPieceType(x.type);
  if (!(BOOSTER_KINDS as readonly unknown[]).includes(x.booster)) return false;
  return x.orientation === undefined || x.orientation === 'horizontal' || x.orientation === 'vertical';
}

/** A saved board, if it's well-formed (otherwise null, and the kid just gets a new game). */
export function validateBoard(x: unknown): Board | null {
  if (!isObj(x) || !isInt(x.rows) || !isInt(x.cols) || !isInt(x.nextId)) return null;
  const { rows, cols } = x;
  if (rows < 1 || cols < 1 || rows > 20 || cols > 20) return null;
  const grid = (g: unknown, ok: (v: unknown) => boolean) =>
    Array.isArray(g) && g.length === rows && g.every((r) => Array.isArray(r) && r.length === cols && r.every(ok));
  if (!grid(x.playable, (v) => typeof v === 'boolean')) return null;
  if (!grid(x.cells, (v) => v === null || validPiece(v))) return null;
  if (!Array.isArray(x.pieceTypes) || x.pieceTypes.length < 2 || !x.pieceTypes.every(isPieceType)) return null;
  const board = x as unknown as Board;
  const ids = board.cells.flat().filter((p): p is Piece => p !== null).map((p) => p.id);
  if (new Set(ids).size !== ids.length || ids.some((id) => id >= board.nextId)) return null;
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) if (!board.playable[r][c] && board.cells[r][c]) return null;
  return board;
}

function validProfile(x: unknown): Profile | null {
  if (!isObj(x) || typeof x.id !== 'string' || typeof x.name !== 'string' || !isPieceType(x.avatar)) return null;
  let freePlay: FreePlaySave | null = null;
  if (isObj(x.freePlay)) {
    const board = validateBoard(x.freePlay.board);
    if (board && isInt(x.freePlay.score) && isInt(x.freePlay.movesMade)) {
      freePlay = { board, score: x.freePlay.score, movesMade: x.freePlay.movesMade };
    }
  }
  const levels = validLevels(x.levels);
  // Saves from before syncing have one total: it becomes a tally of its own, so nothing is lost.
  const tallies: Record<string, Stats> = {};
  if (isObj(x.tallies)) {
    for (const [key, v] of Object.entries(x.tallies)) {
      const t = parseStats(v);
      if (t) tallies[key] = t;
    }
  } else {
    tallies[`legacy-${x.id}`] = parseStats(x.stats) ?? statsFromLevels(levels);
  }
  return {
    id: x.id,
    name: cleanName(x.name) || 'Player',
    avatar: x.avatar,
    createdAt: typeof x.createdAt === 'string' ? x.createdAt : new Date(0).toISOString(),
    editedAt: typeof x.editedAt === 'string' ? x.editedAt : typeof x.createdAt === 'string' ? x.createdAt : new Date(0).toISOString(),
    freePlay,
    freePlayBest: isInt(x.freePlayBest) ? x.freePlayBest : 0,
    minuteBest: isInt(x.minuteBest) ? x.minuteBest : 0,
    levels,
    stats: totalStats(tallies),
    tallies,
    boosters: parseSupply(x.boosters),
    group:
      isObj(x.group) && typeof x.group.code === 'string' && typeof x.group.at === 'string'
        ? { code: x.group.code, at: x.group.at }
        : null,
    city: parseCity(x.city),
  };
}

/** Players saved before achievements existed start with credit for the levels they'd already won. */
function statsFromLevels(levels: Record<number, LevelProgress>): Stats {
  const won = Object.values(levels).filter((l) => l.stars > 0);
  return {
    ...emptyStats(),
    levelWins: won.length,
    starsEarned: won.reduce((sum, l) => sum + l.stars, 0),
    threeStarWins: won.filter((l) => l.stars >= 3).length,
  };
}

function validLevels(x: unknown): Record<number, LevelProgress> {
  const out: Record<number, LevelProgress> = {};
  if (!isObj(x)) return out;
  for (const [key, v] of Object.entries(x)) {
    const id = Number(key);
    if (!Number.isInteger(id) || id < 1 || !isObj(v) || !isInt(v.stars) || !isInt(v.best)) continue;
    const l: LevelProgress = { stars: Math.min(3, Math.max(0, v.stars)), best: Math.max(0, v.best) };
    if (isInt(v.fails) && v.fails > 0) l.fails = v.fails;
    if (v.skipped === true) l.skipped = true;
    out[id] = l;
  }
  return out;
}

function validScore(x: unknown): MinuteScore | null {
  if (!isObj(x) || typeof x.profileId !== 'string' || typeof x.name !== 'string' || !isPieceType(x.avatar)) return null;
  if (!isInt(x.score) || typeof x.date !== 'string') return null;
  return { profileId: x.profileId, name: x.name, avatar: x.avatar, score: x.score, date: x.date };
}

/** Read saved data. Never throws: anything broken is dropped, and garbage gives an empty save. */
export function parseSave(raw: string | null): SaveData {
  if (!raw) return emptySave();
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return emptySave();
  }
  if (!isObj(data) || data.version !== SAVE_VERSION) return emptySave();
  const profiles = (Array.isArray(data.profiles) ? data.profiles : [])
    .map(validProfile)
    .filter((p): p is Profile => p !== null)
    .slice(0, MAX_SYNCED_PROFILES);
  const minuteTop = (Array.isArray(data.minuteTop) ? data.minuteTop : [])
    .map(validScore)
    .filter((s): s is MinuteScore => s !== null)
    .sort((a, b) => b.score - a.score)
    .slice(0, TOP_SCORES);
  const strings = (x: unknown): Record<string, string> =>
    isObj(x) ? Object.fromEntries(Object.entries(x).filter(([, v]) => typeof v === 'string')) as Record<string, string> : {};
  return {
    version: SAVE_VERSION,
    profiles,
    minuteTop,
    deleted: strings(data.deleted),
    aliases: strings(data.aliases),
    deviceId: typeof data.deviceId === 'string' ? data.deviceId : '',
  };
}

export function serializeSave(save: SaveData): string {
  return JSON.stringify(save);
}
