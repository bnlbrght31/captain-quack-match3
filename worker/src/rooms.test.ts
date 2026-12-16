import { describe, expect, it } from 'vitest';
import type { Storage } from './family';
import { MAX_ROOMS, handleRooms, type RoomEntry } from './rooms';

function memory(): Storage {
  const m = new Map<string, unknown>();
  return {
    get: async <T>(k: string) => m.get(k) as T | undefined,
    put: async <T>(k: string, v: T) => void m.set(k, structuredClone(v)),
  };
}
const T0 = new Date('2026-12-14T12:00:00Z');
const later = (min: number) => new Date(T0.getTime() + min * 60_000);
const list = async (s: Storage, now = T0) => ((await handleRooms(s, 'GET', undefined, now, {})).body as { rooms: RoomEntry[] }).rooms;
const make = async (s: Storage, name = 'Sam', rand = Math.random, now = T0) => handleRooms(s, 'POST', { makerName: name }, now, {}, rand);

describe('room list', () => {
  it('making a room lists it, with a code like duck42', async () => {
    const s = memory();
    const r = await make(s);
    expect(r.status).toBe(200);
    const code = (r.body as { room: string }).room;
    expect(code).toMatch(/^[a-z]{3,6}\d{2}$/);
    expect(await list(s)).toEqual([{ code, makerName: 'Sam', humans: 1, phase: 'lobby', createdAt: T0.toISOString(), updatedAt: T0.toISOString() }]);
  });

  it(`refuses more than ${MAX_ROOMS} open rooms`, async () => {
    const s = memory();
    for (let i = 0; i < MAX_ROOMS; i++) expect((await make(s)).status).toBe(200);
    expect(await make(s)).toEqual({ status: 429, body: { error: 'too-many' } });
  });

  it('never hands out a code that is already open', async () => {
    const s = memory();
    let n = 0;
    // A "random" source that keeps proposing the same code first.
    const sticky = () => [0, 0, 0, 0, 0.5, 0.5][n++ % 6];
    const a = (await make(s, 'A', sticky)).body as { room: string };
    const b = (await make(s, 'B', sticky)).body as { room: string };
    expect(a.room).not.toBe(b.room);
  });

  it('the room reports players and phase, and closing removes it', async () => {
    const s = memory();
    const { room } = (await make(s)).body as { room: string };
    expect((await handleRooms(s, 'PUT', { room, humans: 3, phase: 'playing' }, later(1), {})).status).toBe(204);
    expect(await list(s, later(1))).toMatchObject([{ code: room, humans: 3, phase: 'playing', updatedAt: later(1).toISOString() }]);
    expect((await handleRooms(s, 'DELETE', undefined, later(2), { room })).status).toBe(204);
    expect(await list(s, later(2))).toEqual([]);
  });

  it('a report for a room that is not listed is ignored', async () => {
    const s = memory();
    expect((await handleRooms(s, 'PUT', { room: 'duck42', humans: 2, phase: 'lobby' }, T0, {})).status).toBe(204);
    expect(await list(s)).toEqual([]);
  });

  it('a room not heard from in 3 hours drops off the list', async () => {
    const s = memory();
    await make(s);
    expect(await list(s, later(179))).toHaveLength(1);
    expect(await list(s, later(181))).toEqual([]);
  });

  it('checks what it is sent', async () => {
    const s = memory();
    expect((await handleRooms(s, 'POST', { makerName: '' }, T0, {})).status).toBe(400);
    expect((await handleRooms(s, 'POST', { makerName: 'x'.repeat(40) }, T0, {})).status).toBe(400);
    expect((await handleRooms(s, 'PUT', { room: 'nope', humans: 2, phase: 'lobby' }, T0, {})).status).toBe(400);
    expect((await handleRooms(s, 'PATCH', undefined, T0, {})).status).toBe(405);
  });

  it('two-player tables have their own list, with the game, and never share a code with a room', async () => {
    const s = memory();
    let n = 0;
    const sticky = () => [0, 0, 0, 0, 0.5, 0.5][n++ % 6];
    const { room } = (await make(s, 'A', sticky)).body as { room: string };
    const t = (await handleRooms(s, 'POST', { makerName: 'Sam', game: 'dots5' }, T0, {}, sticky, 'tables')).body as { room: string };
    expect(t.room).not.toBe(room);
    expect(await list(s)).toMatchObject([{ code: room }]);
    expect((await handleRooms(s, 'GET', undefined, T0, {}, sticky, 'tables')).body).toMatchObject({ rooms: [{ code: t.room, game: 'dots5' }] });
    expect((await handleRooms(s, 'POST', { makerName: 'Sam', game: '<b>' }, T0, {}, sticky, 'tables')).status).toBe(400);
    expect((await handleRooms(s, 'POST', { makerName: 'Sam' }, T0, {}, sticky, 'tables')).status).toBe(400);
    const r = (await make(s, 'B', () => [0, 0, 0.5, 0.5, 0.9, 0.9][n++ % 6])).body as { room: string };
    expect([room, t.room]).not.toContain(r.room);
  });
});
