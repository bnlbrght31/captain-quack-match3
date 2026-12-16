// The family's open Quack! rooms (Play together), kept by the family object: making a room picks a
// free code, the room reports who's in it, and the Join screen lists them. The game itself runs in
// the room's own object (quack/room-object.ts); this list is just the lobby board.
import type { Reply, Storage } from './family';
import { ROOM_CODE_PATTERN, ROOM_WORDS } from './quack/shared/room-protocol';
import { GAME_PATTERN } from './quack/table';

export interface RoomEntry {
  code: string;
  makerName: string;
  humans: number;
  phase: 'lobby' | 'playing' | 'done';
  createdAt: string;
  updatedAt: string;
  /** Which game a two-player table is for. */
  game?: string;
}

export const MAX_ROOMS = 4;
/** A room that hasn't reported in this long is gone (rooms close themselves after 3 hours anyway). */
export const STALE_MS = 3 * 60 * 60_000;
/**
 * Card game rooms and two-player tables are listed apart, so phones with an older version of the app
 * never see a table they couldn't play at.
 */
export type ListName = 'rooms' | 'tables';
const KEY: Record<ListName, string> = { rooms: 'quack-rooms', tables: 'quack-tables' };
const PHASES = ['lobby', 'playing', 'done'];

const json = (status: number, body?: unknown): Reply => ({ status, body });

async function load(storage: Storage, now: Date, which: ListName): Promise<RoomEntry[]> {
  const all = (await storage.get<RoomEntry[]>(KEY[which])) ?? [];
  return all.filter((r) => now.getTime() - Date.parse(r.updatedAt) <= STALE_MS);
}

function pickCode(open: RoomEntry[], rand: () => number): string {
  const taken = new Set(open.map((r) => r.code));
  for (;;) {
    const word = ROOM_WORDS[Math.floor(rand() * ROOM_WORDS.length)];
    const code = `${word}${10 + Math.floor(rand() * 90)}`;
    if (!taken.has(code)) return code;
  }
}

/**
 * GET → {rooms}. POST {makerName} (tables also {game}) → {room} (429 past MAX_ROOMS). PUT {room, humans, phase} → 204
 * (the room reporting in). DELETE ?room= → 204 (the room closed).
 */
export async function handleRooms(
  storage: Storage,
  method: string,
  body: unknown,
  now: Date,
  query: { room?: string },
  rand: () => number = Math.random,
  which: ListName = 'rooms',
): Promise<Reply> {
  const rooms = await load(storage, now, which);
  const stamp = now.toISOString();
  if (method === 'GET') return json(200, { rooms });
  if (method === 'POST') {
    const name = typeof (body as { makerName?: unknown })?.makerName === 'string' ? ((body as { makerName: string }).makerName).trim() : '';
    if (!name || name.length > 24) return json(400, { error: 'bad-name' });
    const game = (body as { game?: unknown }).game;
    if (which === 'tables' && (typeof game !== 'string' || !GAME_PATTERN.test(game))) return json(400, { error: 'bad-game' });
    if (rooms.length >= MAX_ROOMS) return json(429, { error: 'too-many' });
    // Across both lists, so a code typed in always means one thing.
    const others = await load(storage, now, which === 'rooms' ? 'tables' : 'rooms');
    const code = pickCode([...rooms, ...others], rand);
    rooms.push({ code, makerName: name, humans: 1, phase: 'lobby', createdAt: stamp, updatedAt: stamp, ...(which === 'tables' ? { game: game as string } : {}) });
    await storage.put(KEY[which], rooms);
    return json(200, { room: code });
  }
  if (method === 'PUT') {
    const b = (body ?? {}) as { room?: unknown; humans?: unknown; phase?: unknown };
    if (typeof b.room !== 'string' || !ROOM_CODE_PATTERN.test(b.room)) return json(400, { error: 'bad-room' });
    if (!Number.isInteger(b.humans) || (b.humans as number) < 0 || (b.humans as number) > 4) return json(400, { error: 'bad-humans' });
    if (!PHASES.includes(b.phase as string)) return json(400, { error: 'bad-phase' });
    const r = rooms.find((x) => x.code === b.room);
    if (r) {
      r.humans = b.humans as number;
      r.phase = b.phase as RoomEntry['phase'];
      r.updatedAt = stamp;
    }
    await storage.put(KEY[which], rooms);
    return json(204);
  }
  if (method === 'DELETE') {
    await storage.put(KEY[which], rooms.filter((r) => r.code !== query.room));
    return json(204);
  }
  return json(405, { error: 'method' });
}
