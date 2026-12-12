import { describe, expect, it } from 'vitest';
import type { Storage } from '../../worker/src/family';
import { handleGroup } from '../../worker/src/group';
import { supplyCounts } from '../game/boosters';
import { addProfile, emptySave, getProfile, serializeSave, type SaveData } from '../game/save';
import { SaveStore, type KeyValue } from '../game/store';
import { groupRewardId, Groups, type GroupApi } from './groups';

function server(clock: () => Date) {
  const rooms = new Map<string, Map<string, unknown>>();
  const api: GroupApi = {
    async call(code, method, action, body, since) {
      if (!rooms.has(code)) rooms.set(code, new Map());
      const m = rooms.get(code)!;
      const storage: Storage = { get: async <T>(k: string) => structuredClone(m.get(k)) as T | undefined, put: async <T>(k: string, v: T) => void m.set(k, structuredClone(v)) };
      const r = await handleGroup(storage, method, action, body === undefined ? undefined : JSON.parse(JSON.stringify(body)), clock(), since ?? 0);
      return { status: r.status, ...(r.body as object) };
    },
  };
  return api;
}

function kv(): KeyValue {
  const m = new Map<string, string>();
  return { get: (k) => m.get(k) ?? null, set: (k, v) => void m.set(k, v) };
}

function device(names: string[], prefix: string, deviceId: string) {
  const store = kv();
  let save: SaveData = emptySave();
  names.forEach((n, i) => {
    const r = addProfile(save, n, 'cow', `${prefix}${i}`, new Date(2026, 11, 1));
    if ('error' in r) throw new Error();
    save = r.save;
  });
  store.set('cq-save-v1', serializeSave(save));
  store.set('cq-device-id', deviceId);
  return { store: new SaveStore(store), kv: store };
}

describe('Titanic crews', () => {
  it('two devices sail together: wins add up, the goal is met, everyone gets the reward', async () => {
    let now = new Date('2026-12-14T15:00:00Z'); // Monday
    const clock = () => now;
    const api = server(clock);
    const phone = device(['Sam', 'Ada'], 'p', 'phone');
    const pad = device(['Lou'], 'q', 'pad');
    const g1 = new Groups(phone.store, api, phone.kv, clock);
    const g2 = new Groups(pad.store, api, pad.kv, clock);

    const code = await g1.create('Quack Crew', 5, phone.store.data.profiles);
    expect(code).not.toBeNull();
    expect(g1.isOwner(code!)).toBe(true);
    expect(await g2.join(code!, pad.store.data.profiles)).toBe('ok');
    expect(getProfile(pad.store.data, 'q0')!.group?.code).toBe(code);

    for (let i = 0; i < 9; i++) g1.recordWin('p0');
    for (let i = 0; i < 6; i++) g2.recordWin('q0');
    await g1.refresh(code!);
    await g2.refresh(code!);
    expect(g2.view(code!)!.thisWeek).toMatchObject({ total: 15, goal: 15 });

    // Next Monday: the reward lands for every member, once, and the card shows once.
    now = new Date('2026-12-21T15:00:00Z');
    await g1.refresh(code!);
    await g1.refresh(code!);
    const reward = groupRewardId(code!, '2026-W51');
    expect(getProfile(phone.store.data, 'p1')!.boosters.rewards[reward]).toBeDefined();
    expect(supplyCounts(getProfile(phone.store.data, 'p0')!.boosters)).toEqual({ pickaxe: 3, rowRocket: 3, anchor: 3, fan: 3 });
    expect(g1.takeVoyageResult(code!, 'p0')).toEqual({ met: true, total: 15, goal: 15 });
    expect(g1.takeVoyageResult(code!, 'p0')).toBeNull();
    expect(g1.view(code!)!.thisWeek.total).toBe(0);
  });

  it('chat: stickers, ready-made and typed messages, with unread dots', async () => {
    const now = new Date('2026-12-14T15:00:00Z');
    const api = server(() => now);
    const phone = device(['Sam'], 'p', 'phone');
    const pad = device(['Lou'], 'q', 'pad');
    const g1 = new Groups(phone.store, api, phone.kv, () => now);
    const g2 = new Groups(pad.store, api, pad.kv, () => now);
    const code = (await g1.create('Crew', 10, phone.store.data.profiles))!;
    await g2.join(code, pad.store.data.profiles);
    expect(await g1.say(code, 'p0', { kind: 'sticker', sticker: 'cow-happy' })).toBe('ok');
    expect(await g1.say(code, 'p0', { kind: 'text', text: '  see you   at dinner ' })).toBe('ok');
    expect(await g1.say(code, 'p0', { kind: 'text', text: 'call 555 123 4567' })).toBe('contact');
    expect(await g1.say(code, 'p0', { kind: 'sticker', sticker: 'nope' } as never)).toBe('offline');
    await g2.refresh(code);
    expect(g2.chat(code).map((m) => m.body)).toEqual([
      { kind: 'sticker', sticker: 'cow-happy' },
      { kind: 'text', text: 'see you at dinner' },
    ]);
    expect(g2.hasUnread(code, 'q0')).toBe(true);
    g2.markRead(code, 'q0');
    expect(g2.hasUnread(code, 'q0')).toBe(false);
  });

  it('the crew’s maker switches typed messages; other devices can’t', async () => {
    const now = new Date('2026-12-14T15:00:00Z');
    const api = server(() => now);
    const phone = device(['Sam'], 'p', 'phone');
    const pad = device(['Lou'], 'q', 'pad');
    const g1 = new Groups(phone.store, api, phone.kv, () => now);
    const g2 = new Groups(pad.store, api, pad.kv, () => now);
    const code = (await g1.create('Crew', 10, phone.store.data.profiles))!;
    await g2.join(code, pad.store.data.profiles);
    expect(g2.view(code)?.typing).toBe(true);
    expect(await g2.setTyping(code, false)).toBe(false); // not the maker
    expect(await g1.setTyping(code, false)).toBe(true);
    expect(g1.view(code)?.typing).toBe(false);
    expect(await g2.say(code, 'q0', { kind: 'text', text: 'hello' })).toBe('typing-off');
    expect(await g2.say(code, 'q0', { kind: 'sticker', sticker: 'heart' })).toBe('ok');
    expect(g2.view(code)?.typing).toBe(false);
    expect(await g1.setTyping(code, true)).toBe(true);
    expect(await g2.say(code, 'q0', { kind: 'text', text: 'hello' })).toBe('ok');
  });

  it('a player made later on the same device joins the crew that device is already in', async () => {
    const now = new Date('2026-12-14T15:00:00Z');
    const api = server(() => now);
    const phone = device(['Sam'], 'p', 'phone');
    const g = new Groups(phone.store, api, phone.kv, () => now);
    const code = (await g.create('Crew', 10, phone.store.data.profiles))!;
    phone.store.update((s) => {
      const r = addProfile(s, 'Newbie', 'mono', 'p9', now);
      if ('error' in r) throw new Error();
      return r.save;
    });
    const newbie = getProfile(phone.store.data, 'p9')!;
    expect(await g.join(code, [newbie])).toBe('ok');
    expect(g.view(code)?.members.map((m) => m.name)).toEqual(['Sam', 'Newbie']);
    expect(g.view(code)?.thisWeek.goal).toBe(20);
    expect(g.crews().get(code)?.map((p) => p.name)).toEqual(['Sam', 'Newbie']);
  });

  it('a kid can leave; a crew that was ended lets everyone go', async () => {
    const now = new Date('2026-12-14T15:00:00Z');
    const api = server(() => now);
    const phone = device(['Sam', 'Ada'], 'p', 'phone');
    const g = new Groups(phone.store, api, phone.kv, () => now);
    const code = (await g.create('Crew', 5, phone.store.data.profiles))!;
    expect(await g.remove(code, 'p1')).toBe(true);
    expect(getProfile(phone.store.data, 'p1')!.group?.code).toBe('');
    expect(g.view(code)!.members.map((m) => m.id)).toEqual(['p0']);
  });
});
