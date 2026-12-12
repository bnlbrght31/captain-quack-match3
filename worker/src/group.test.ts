import { describe, expect, it } from 'vitest';
import type { Storage } from './family';
import { handleGroup, MAX_MEMBERS, type GroupView } from './group';

function memory(): Storage {
  const m = new Map<string, unknown>();
  return { get: async <T>(k: string) => structuredClone(m.get(k)) as T | undefined, put: async <T>(k: string, v: T) => void m.set(k, structuredClone(v)) };
}
const MON = new Date('2026-12-14T15:00:00Z'); // Monday, week 51 (New York)
const TUE = new Date('2026-12-15T15:00:00Z');
const NEXT_MON = new Date('2026-12-21T15:00:00Z'); // week 52
const TOKEN = 'owner-token-0123456789';

async function made() {
  const s = memory();
  const r = await handleGroup(s, 'PUT', '', { name: 'Quack Crew', timeZone: 'America/New_York', perMember: 5, ownerToken: TOKEN }, MON);
  expect(r.status).toBe(200);
  await handleGroup(s, 'POST', 'join', { device: 'phone', members: [{ id: 'sam', name: 'Sam', avatar: 'cow' }, { id: 'ada', name: 'Ada', avatar: 'mono' }] }, MON);
  await handleGroup(s, 'POST', 'join', { device: 'pad', members: [{ id: 'lou', name: 'Lou', avatar: 'bull' }] }, MON);
  return s;
}
const view = (r: { body?: unknown }) => r.body as GroupView;

describe('groups', () => {
  it('makes a group, adds members and sets the goal from the crew size', async () => {
    const s = await made();
    const v = view(await handleGroup(s, 'GET', '', undefined, MON));
    expect(v.members.map((m) => m.name)).toEqual(['Ada', 'Lou', 'Sam']); // same moment: by id
    expect(v.thisWeek).toEqual({ week: '2026-W51', total: 0, goal: 15 });
    expect((await handleGroup(s, 'PUT', '', { name: 'x', timeZone: 'UTC', perMember: 5, ownerToken: TOKEN }, MON)).status).toBe(409);
  });

  it('adds up every device’s latest tally, never counting twice', async () => {
    const s = await made();
    await handleGroup(s, 'POST', 'tally', { device: 'phone', week: '2026-W51', counts: { sam: 2, ada: 1 } }, MON);
    await handleGroup(s, 'POST', 'tally', { device: 'phone', week: '2026-W51', counts: { sam: 3, ada: 1 } }, TUE); // resent, grown
    await handleGroup(s, 'POST', 'tally', { device: 'pad', week: '2026-W51', counts: { lou: 4, sam: 1 } }, TUE); // Sam played on the pad too
    await handleGroup(s, 'POST', 'tally', { device: 'phone', week: '2026-W51', counts: { sam: 1 } }, TUE); // stale: ignored
    const v = view(await handleGroup(s, 'GET', '', undefined, TUE));
    expect(v.thisWeek.total).toBe(3 + 1 + 4 + 1);
  });

  it('keeps last week’s result for the end-of-week screen, and takes late reports', async () => {
    const s = await made();
    await handleGroup(s, 'POST', 'tally', { device: 'phone', week: '2026-W51', counts: { sam: 10 } }, TUE);
    await handleGroup(s, 'POST', 'tally', { device: 'pad', week: '2026-W51', counts: { lou: 5 } }, NEXT_MON); // offline on Sunday
    const v = view(await handleGroup(s, 'GET', '', undefined, NEXT_MON));
    expect(v.lastWeek).toEqual({ week: '2026-W51', total: 15, goal: 15 });
    expect(v.thisWeek).toEqual({ week: '2026-W52', total: 0, goal: 15 });
    expect((await handleGroup(s, 'POST', 'tally', { device: 'pad', week: '2026-W49', counts: { lou: 1 } }, NEXT_MON)).status).toBe(422);
  });

  it('lets a device remove its own kid, and only the owner remove others', async () => {
    const s = await made();
    expect((await handleGroup(s, 'POST', 'leave', { device: 'pad', id: 'sam' }, MON)).status).toBe(403);
    expect((await handleGroup(s, 'POST', 'leave', { device: 'pad', id: 'lou' }, MON)).status).toBe(200);
    expect((await handleGroup(s, 'POST', 'leave', { device: 'pad', id: 'ada', ownerToken: TOKEN }, MON)).status).toBe(200);
    expect(view(await handleGroup(s, 'GET', '', undefined, MON)).members.map((m) => m.id)).toEqual(['sam']);
  });

  it('holds at most 12 members', async () => {
    const s = await made();
    const many = Array.from({ length: MAX_MEMBERS - 2 }, (_, i) => ({ id: `k${i}`, name: `K${i}`, avatar: 'cow' }));
    expect((await handleGroup(s, 'POST', 'join', { device: 'x', members: many }, MON)).status).toBe(422);
    expect((await handleGroup(s, 'POST', 'join', { device: 'x', members: many.slice(1) }, MON)).status).toBe(200);
  });

  it('chat takes stickers, ready-made messages, game news and filtered typing, for one week', async () => {
    const s = await made();
    const send = (body: unknown, from = 'sam', when = MON) => handleGroup(s, 'POST', 'chat', { device: 'phone', from, body }, when);
    expect((await send({ kind: 'sticker', sticker: 'cow-cry' })).status).toBe(200);
    expect((await send({ kind: 'phrase', phrase: 'stuck', n: 14 })).status).toBe(200);
    expect((await send({ kind: 'phrase', phrase: 'anything I like' })).status).toBe(400);
    expect((await send({ kind: 'text', text: ' hello  crew ' })).status).toBe(200);
    expect(await send({ kind: 'text', text: 'my email is a@b.example' })).toMatchObject({ status: 422, body: { error: 'contact' } });
    expect(await send({ kind: 'text', text: '' })).toMatchObject({ status: 422, body: { error: 'empty' } });
    expect((await send({ kind: 'sticker', sticker: 'ship' }, 'stranger')).status).toBe(403);
    const v = view(await handleGroup(s, 'GET', '', undefined, TUE, 1));
    expect(v.chat.map((m) => m.body)).toEqual([
      { kind: 'phrase', phrase: 'stuck', n: 14 },
      { kind: 'text', text: 'hello crew' },
    ]);
    expect(view(await handleGroup(s, 'GET', '', undefined, NEXT_MON)).chat).toEqual([]); // a new voyage, a clean chat
  });

  it('typed messages: on unless the maker made the crew without them; only the maker switches them', async () => {
    const s = await made();
    expect(view(await handleGroup(s, 'GET', '', undefined, MON)).typing).toBe(true);
    const settings = (body: unknown) => handleGroup(s, 'POST', 'settings', { device: 'pad', ...(body as object) }, MON);
    expect((await settings({ ownerToken: 'nope', typing: false })).status).toBe(403);
    expect((await settings({ ownerToken: TOKEN, typing: 'no' })).status).toBe(400);
    const r = await settings({ ownerToken: TOKEN, typing: false });
    expect(view(r).typing).toBe(false);
    const send = (body: unknown) => handleGroup(s, 'POST', 'chat', { device: 'phone', from: 'sam', body }, MON);
    expect(await send({ kind: 'text', text: 'hello' })).toMatchObject({ status: 403, body: { error: 'typing-off' } });
    expect((await send({ kind: 'sticker', sticker: 'heart' })).status).toBe(200);

    const quiet = memory();
    await handleGroup(quiet, 'PUT', '', { name: 'Quiet', timeZone: 'UTC', perMember: 5, ownerToken: TOKEN, typing: false }, MON);
    expect(view(await handleGroup(quiet, 'GET', '', undefined, MON)).typing).toBe(false);
  });

  it('only the owner can end the group', async () => {
    const s = await made();
    expect((await handleGroup(s, 'DELETE', '', { ownerToken: 'nope' }, MON)).status).toBe(403);
    expect((await handleGroup(s, 'DELETE', '', { ownerToken: TOKEN }, MON)).status).toBe(204);
    expect((await handleGroup(s, 'GET', '', undefined, MON)).status).toBe(404);
  });
});
