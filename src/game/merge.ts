// Combining two devices' saves. Both devices can play offline at the same time, so the merge
// must give the same result in any order, as often as it runs, without losing or doubling
// progress:
//   counters      each device keeps its own tally; the total adds the tallies up
//   bests         the higher value wins (stars, best scores)
//   name + buddy  the newest change wins
//   deleted       remembered, so the other device can't bring a player back
//   boosters      rewards by id (each counted once) + each device's own used tally
//   city          the newest change to each square wins
// What stays on one device: its id and each kid's free-play board.
import type { BoosterSupply, ToolCounts } from './boosters';
import { newerSquare } from './city';
import {
  MAX_SYNCED_PROFILES,
  TOP_SCORES,
  type LevelProgress,
  type MinuteScore,
  type Profile,
  type SaveData,
} from './save';
import { newerTally, totalStats, type Stats } from './stats';

/** Follow merged-player aliases to the id that's kept. */
export function resolveId(aliases: Record<string, string>, id: string): string {
  const seen = new Set<string>();
  let cur = id;
  while (aliases[cur] && !seen.has(cur)) {
    seen.add(cur);
    cur = aliases[cur];
  }
  return cur;
}

function mergeMaps<T>(a: Record<string, T>, b: Record<string, T>, both: (x: T, y: T) => T): Record<string, T> {
  const out: Record<string, T> = { ...a };
  for (const [k, v] of Object.entries(b)) out[k] = k in out ? both(out[k], v) : v;
  // Sorted keys keep the merged data identical whichever way round it was merged.
  return Object.fromEntries(Object.entries(out).sort(([x], [y]) => (x < y ? -1 : x > y ? 1 : 0)));
}

const maxCounts = (a: ToolCounts, b: ToolCounts): ToolCounts => ({
  pickaxe: Math.max(a.pickaxe, b.pickaxe),
  rowRocket: Math.max(a.rowRocket, b.rowRocket),
  anchor: Math.max(a.anchor, b.anchor),
  fan: Math.max(a.fan, b.fan),
});

function mergeSupply(a: BoosterSupply, b: BoosterSupply): BoosterSupply {
  return { rewards: mergeMaps(a.rewards, b.rewards, maxCounts), used: mergeMaps(a.used, b.used, maxCounts) };
}

function mergeLevel(a: LevelProgress, b: LevelProgress): LevelProgress {
  const out: LevelProgress = { stars: Math.max(a.stars, b.stars), best: Math.max(a.best, b.best) };
  const fails = Math.max(a.fails ?? 0, b.fails ?? 0);
  if (fails > 0) out.fails = fails;
  if (a.skipped || b.skipped) out.skipped = true;
  return out;
}

/** The newer crew choice (joining or leaving); ties: a fixed order. */
function newerGroup(a: Profile['group'], b: Profile['group']): Profile['group'] {
  if (!a || !b) return a ?? b;
  if (a.at !== b.at) return a.at > b.at ? a : b;
  return a.code >= b.code ? a : b;
}

/** Which copy's name and buddy to keep: the newer edit (ties: a fixed order, so both devices agree). */
function newerIdentity(a: Profile, b: Profile): Profile {
  if (a.editedAt !== b.editedAt) return a.editedAt > b.editedAt ? a : b;
  return `${a.name}|${a.avatar}` >= `${b.name}|${b.avatar}` ? a : b;
}

/**
 * Two copies of one kid (or two kids being merged into one): everything combined under
 * `id`. `local` decides whose free-play board is kept (boards don't sync).
 */
export function mergeProfile(id: string, a: Profile, b: Profile, local: Profile | null): Profile {
  const who = newerIdentity(a, b);
  const tallies = mergeMaps<Stats>(a.tallies, b.tallies, newerTally);
  const levels: Record<number, LevelProgress> = {};
  for (const [k, v] of Object.entries(mergeMaps(a.levels as Record<string, LevelProgress>, b.levels as Record<string, LevelProgress>, mergeLevel))) {
    levels[Number(k)] = v;
  }
  return {
    id,
    name: who.name,
    avatar: who.avatar,
    editedAt: who.editedAt,
    createdAt: a.createdAt < b.createdAt ? a.createdAt : b.createdAt,
    freePlay: local?.freePlay ?? null,
    freePlayBest: Math.max(a.freePlayBest, b.freePlayBest),
    minuteBest: Math.max(a.minuteBest, b.minuteBest),
    levels,
    tallies,
    stats: totalStats(tallies),
    boosters: mergeSupply(a.boosters, b.boosters),
    group: newerGroup(a.group, b.group),
    city: mergeMaps(a.city, b.city, newerSquare),
  };
}

function mergeTop(scores: MinuteScore[]): MinuteScore[] {
  const seen = new Map<string, MinuteScore>();
  for (const s of scores) {
    const key = `${s.profileId}|${s.score}|${s.date}`;
    const prev = seen.get(key);
    if (!prev || `${s.name}|${s.avatar}` < `${prev.name}|${prev.avatar}`) seen.set(key, s);
  }
  return [...seen.values()]
    .sort((x, y) => y.score - x.score || (x.date < y.date ? -1 : x.date > y.date ? 1 : 0) || (x.profileId < y.profileId ? -1 : 1))
    .slice(0, TOP_SCORES);
}

/** Put a save into its settled form: aliases followed, deleted players gone, duplicates combined. */
function settle(save: SaveData, local: SaveData, profilesIn: Profile[], topIn: MinuteScore[]): SaveData {
  const { aliases, deleted } = save;
  const localById = new Map(local.profiles.map((p) => [resolveId(aliases, p.id), p]));
  const byId = new Map<string, Profile>();
  for (const p of profilesIn) {
    const id = resolveId(aliases, p.id);
    if (deleted[id]) continue;
    const prev = byId.get(id);
    const mine = localById.get(id) ?? null;
    byId.set(id, prev ? mergeProfile(id, prev, p, mine) : mergeProfile(id, p, p, mine));
  }
  const profiles = [...byId.values()]
    .sort((x, y) => (x.createdAt < y.createdAt ? -1 : x.createdAt > y.createdAt ? 1 : x.id < y.id ? -1 : 1))
    .slice(0, MAX_SYNCED_PROFILES);
  const minuteTop = mergeTop(
    topIn.map((s) => ({ ...s, profileId: resolveId(aliases, s.profileId) })).filter((s) => !deleted[s.profileId]),
  );
  return { ...save, profiles, minuteTop };
}

/**
 * Merge another device's save (`remote`) into this one's (`local`). The result keeps this
 * device's id and free-play boards. merge(a, b) and merge(b, a) hold the same synced data.
 */
export function mergeSaves(local: SaveData, remote: SaveData): SaveData {
  const base: SaveData = {
    version: local.version,
    profiles: [],
    minuteTop: [],
    deleted: mergeMaps(local.deleted, remote.deleted, (x, y) => (x < y ? x : y)),
    aliases: mergeMaps(local.aliases, remote.aliases, (x, y) => (x < y ? x : y)),
    deviceId: local.deviceId,
  };
  return settle(base, local, [...local.profiles, ...remote.profiles], [...local.minuteTop, ...remote.minuteTop]);
}

/**
 * The same kid was set up on two devices: fold `dropId` into `keepId` (stars, counters,
 * boosters and scores all combined). Every synced device follows the alias.
 */
export function mergeKids(save: SaveData, keepId: string, dropId: string): SaveData {
  if (keepId === dropId || !save.profiles.some((p) => p.id === keepId) || !save.profiles.some((p) => p.id === dropId)) return save;
  const next: SaveData = { ...save, aliases: { ...save.aliases, [dropId]: keepId } };
  return settle(next, save, save.profiles, save.minuteTop);
}

/** What goes to the cloud: everything except this device's id and the free-play boards. */
export function syncedPart(save: SaveData): SaveData {
  return { ...save, deviceId: '', profiles: save.profiles.map((p) => ({ ...p, freePlay: null })) };
}

/** Players on both sides with the same name but different ids: probably the same kid. */
export function likelySameKids(save: SaveData): [Profile, Profile][] {
  const pairs: [Profile, Profile][] = [];
  const ps = save.profiles;
  for (let i = 0; i < ps.length; i++) {
    for (let j = i + 1; j < ps.length; j++) {
      if (ps[i].name.toLowerCase() === ps[j].name.toLowerCase()) pairs.push([ps[i], ps[j]]);
    }
  }
  return pairs;
}
