import { describe, expect, it } from 'vitest';
import { handleFamily, type Storage } from '../../worker/src/family';
import { createRng } from '../engine';
import { addProfile, emptySave, getProfile, recordLevel, recordLevelWinStats, serializeSave, type SaveData } from '../game/save';
import { SaveStore, type KeyValue } from '../game/store';
import { FamilySync, stableJson, type FamilyApi } from './family-sync';
import { parseCode, showCode } from './words';

/** The real server logic, in memory, with a switch to go "offline". */
function fakeServer() {
  const rooms = new Map<string, Map<string, unknown>>();
  const storage = (code: string): Storage => {
    if (!rooms.has(code)) rooms.set(code, new Map());
    const m = rooms.get(code)!;
    return { get: async <T>(k: string) => structuredClone(m.get(k)) as T | undefined, put: async <T>(k: string, v: T) => void m.set(k, structuredClone(v)) };
  };
  let online = true;
  let puts = 0;
  const call = async (code: string, method: string, body?: unknown) => {
    if (!online) throw new Error('offline');
    if (method === 'PUT') puts++;
    const r = await handleFamily(storage(code), method, body === undefined ? undefined : JSON.parse(JSON.stringify(body)), new Date());
    return { status: r.status, ...(r.body as object) };
  };
  const api: FamilyApi = {
    get: (code) => call(code, 'GET'),
    put: (code, base, doc) => call(code, 'PUT', { base, doc }),
    remove: (code) => call(code, 'DELETE'),
  };
  return { api, setOnline: (v: boolean) => (online = v), puts: () => puts };
}

function memoryKv(): KeyValue {
  const m = new Map<string, string>();
  return { get: (k) => m.get(k) ?? null, set: (k, v) => void m.set(k, v) };
}

function deviceWith(names: string[], prefix: string): { store: SaveStore; kv: KeyValue } {
  const kv = memoryKv();
  let save: SaveData = emptySave();
  names.forEach((n, i) => {
    const r = addProfile(save, n, 'cow', `${prefix}-${i}`, new Date(2026, 11, 1, 10, i));
    if ('error' in r) throw new Error(r.error);
    save = r.save;
  });
  kv.set('cq-save-v1', serializeSave(save));
  return { store: new SaveStore(kv), kv };
}

describe('family sync', () => {
  it('reads codes however they are typed', () => {
    expect(parseCode('Anchor, mango  puffin 7')).toBe('anchor-mango-puffin-07');
    expect(parseCode('anchor mango 27')).toBeNull();
    expect(showCode('anchor-mango-puffin-27')).toBe('anchor mango puffin 27');
  });

  it('links two devices so both see every player and all progress', async () => {
    const server = fakeServer();
    const phone = deviceWith(['Sam', 'Ada'], 'phone');
    const pad = deviceWith(['Lou'], 'pad');
    const a = new FamilySync(phone.store, server.api, phone.kv);
    const b = new FamilySync(pad.store, server.api, pad.kv);

    const rng = createRng(1);
    const code = await a.start(rng);
    expect(code).toMatch(/^[a-z]+-[a-z]+-[a-z]+-\d\d$/);
    expect(await b.join(code!)).toBe('ok');
    await a.syncNow();
    expect(phone.store.data.profiles.map((p) => p.name).sort()).toEqual(['Ada', 'Lou', 'Sam']);
    expect(pad.store.data.profiles.map((p) => p.name).sort()).toEqual(['Ada', 'Lou', 'Sam']);

    // Both play offline, then sync in either order.
    server.setOnline(false);
    phone.store.update((s) => recordLevelWinStats(recordLevel(s, 'pad-0', 1, 3, 900).save, 'pad-0', 3));
    pad.store.update((s) => recordLevelWinStats(recordLevel(s, 'pad-0', 2, 2, 500).save, 'pad-0', 2));
    await a.syncNow();
    expect(a.state.kind).toBe('offline');
    server.setOnline(true);
    await b.syncNow();
    await a.syncNow();
    await b.syncNow();
    const lou = (st: SaveStore) => getProfile(st.data, 'pad-0')!;
    expect(lou(phone.store).levels).toEqual({ 1: { stars: 3, best: 900 }, 2: { stars: 2, best: 500 } });
    expect(lou(pad.store).stats.levelWins).toBe(2);
    expect(stableJson(lou(phone.store))).toBe(stableJson(lou(pad.store)));
  });

  it('settles: once in step, syncing again uploads nothing', async () => {
    const server = fakeServer();
    const phone = deviceWith(['Sam'], 'phone');
    const pad = deviceWith(['Ada'], 'pad');
    const a = new FamilySync(phone.store, server.api, phone.kv);
    const b = new FamilySync(pad.store, server.api, pad.kv);
    await b.join((await a.start(createRng(2)))!);
    await a.syncNow();
    const before = server.puts();
    await a.syncNow();
    await b.syncNow();
    await a.syncNow();
    expect(server.puts()).toBe(before);
  });

  it('a join with a wrong code changes nothing', async () => {
    const server = fakeServer();
    const pad = deviceWith(['Ada'], 'pad');
    const b = new FamilySync(pad.store, server.api, pad.kv);
    expect(await b.join('no-such-code-11')).toBe('not-found');
    expect(b.code).toBeNull();
  });

  it('Stop syncing on one device stops the others, and they keep their players', async () => {
    const server = fakeServer();
    const phone = deviceWith(['Sam'], 'phone');
    const pad = deviceWith(['Ada'], 'pad');
    const a = new FamilySync(phone.store, server.api, phone.kv);
    const b = new FamilySync(pad.store, server.api, pad.kv);
    await b.join((await a.start(createRng(3)))!);
    expect(await a.stop()).toBe(true);
    expect(a.code).toBeNull();
    await b.syncNow();
    expect(b.state.kind).toBe('stopped');
    expect(b.code).toBeNull();
    expect(pad.store.data.profiles.map((p) => p.name).sort()).toEqual(['Ada', 'Sam']);
  });
});
