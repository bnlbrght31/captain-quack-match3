// Family sync: keeps this device's save merged with the family's copy in the cloud.
//
// The cloud holds one versioned document per family code. A sync downloads it, merges it into
// this device's save (game/merge.ts), and uploads the result if that added anything. If another
// device uploaded in between, the upload is refused with the newer copy and we merge again.
// Offline play is never blocked: a failed sync just tries again later.
import { mergeSaves, syncedPart } from '../game/merge';
import { parseSave, serializeSave, type SaveData } from '../game/save';
import { localKeyValue, type KeyValue, type SaveStore } from '../game/store';
import { makeCode } from './words';

const CODE_KEY = 'cq-family-code';

export type SyncState =
  | { kind: 'off' }
  | { kind: 'syncing' }
  | { kind: 'ok'; at: number }
  | { kind: 'offline'; at: number | null }
  | { kind: 'stopped' }; // another device pressed Stop syncing

/** The server calls, so tests can stand in a fake. */
export interface FamilyApi {
  get(code: string): Promise<{ status: number; version?: number; doc?: unknown }>;
  put(code: string, base: number, doc: unknown): Promise<{ status: number; version?: number; doc?: unknown }>;
  remove(code: string): Promise<{ status: number }>;
}

export function httpApi(baseUrl: string): FamilyApi {
  const url = (code: string) => `${baseUrl.replace(/\/$/, '')}/v1/family/${encodeURIComponent(code)}`;
  const call = async (code: string, init?: RequestInit) => {
    const res = await fetch(url(code), { cache: 'no-store', ...init });
    const text = await res.text();
    let body: Record<string, unknown> = {};
    try {
      body = text ? JSON.parse(text) : {};
    } catch {
      // keep empty
    }
    return { status: res.status, ...body } as { status: number; version?: number; doc?: unknown };
  };
  return {
    get: (code) => call(code),
    put: (code, base, doc) =>
      call(code, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ base, doc }) }),
    remove: (code) => call(code, { method: 'DELETE' }),
  };
}

/** JSON with keys sorted, so two equal saves always compare equal. */
export function stableJson(x: unknown): string {
  return JSON.stringify(x, (_k, v) =>
    v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) : v,
  );
}

/** A downloaded document, checked the same way as a save loaded from the device. */
function readRemote(doc: unknown): SaveData | null {
  if (!doc || typeof doc !== 'object') return null;
  const save = parseSave(JSON.stringify(doc));
  return save;
}

export type JoinResult = 'ok' | 'not-found' | 'stopped' | 'offline';

export class FamilySync {
  state: SyncState;
  private listeners = new Set<(s: SyncState) => void>();
  private running: Promise<void> | null = null;
  private again = false;
  private applying = false;
  private debounce: ReturnType<typeof setTimeout> | undefined;
  private firstPending = 0;

  constructor(
    private store: SaveStore,
    private api: FamilyApi | null,
    private kv: KeyValue = localKeyValue,
    private onMerged: (changed: boolean) => void = () => {},
  ) {
    this.state = this.code ? { kind: 'offline', at: null } : { kind: 'off' };
    store.onChange(() => {
      if (!this.applying) this.schedule();
    });
  }

  /** Whether this build knows where the sync server is. */
  get available(): boolean {
    return this.api !== null;
  }

  get code(): string | null {
    return this.kv.get(CODE_KEY) || null;
  }

  private setCode(code: string | null): void {
    this.kv.set(CODE_KEY, code ?? '');
  }

  subscribe(fn: (s: SyncState) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private set(state: SyncState): void {
    this.state = state;
    for (const fn of this.listeners) fn(state);
  }

  /** Start syncing with a new family code. Returns the code (or null if offline). */
  async start(random: () => number = Math.random): Promise<string | null> {
    if (!this.api) return null;
    for (let attempt = 0; attempt < 3; attempt++) {
      const code = makeCode(random);
      try {
        const r = await this.api.put(code, 0, syncedPart(this.store.data));
        if (r.status === 200) {
          this.setCode(code);
          this.set({ kind: 'ok', at: Date.now() });
          return code;
        }
        if (r.status !== 409 && r.status !== 410) break; // taken: try another code
      } catch {
        break;
      }
    }
    this.set({ kind: 'offline', at: null });
    return null;
  }

  /** Join a family code made on another device, merging this device's players in. */
  async join(code: string): Promise<JoinResult> {
    if (!this.api) return 'offline';
    try {
      const r = await this.api.get(code);
      if (r.status === 404) return 'not-found';
      if (r.status === 410) return 'stopped';
      if (r.status !== 200) return 'offline';
    } catch {
      return 'offline';
    }
    this.setCode(code);
    await this.syncNow();
    return this.state.kind === 'ok' ? 'ok' : 'offline';
  }

  /** Stop syncing on every device: the cloud copy is deleted; this device keeps everything. */
  async stop(): Promise<boolean> {
    const code = this.code;
    if (!code) return true;
    try {
      if (this.api) {
        const r = await this.api.remove(code);
        if (r.status !== 204 && r.status !== 404 && r.status !== 410) return false;
      }
    } catch {
      return false;
    }
    this.setCode(null);
    this.set({ kind: 'off' });
    return true;
  }

  /** Sync soon after a change: 4 s after things go quiet, or at most 30 s after the first change. */
  schedule(): void {
    if (!this.code || !this.api) return;
    const now = Date.now();
    if (!this.firstPending) this.firstPending = now;
    clearTimeout(this.debounce);
    const wait = Math.max(0, Math.min(4000, this.firstPending + 30_000 - now));
    this.debounce = setTimeout(() => void this.syncNow(), wait);
  }

  /** Sync right away (a sync already running finishes first, then one more runs). */
  syncNow(): Promise<void> {
    this.firstPending = 0;
    clearTimeout(this.debounce);
    if (this.running) {
      this.again = true;
      return this.running;
    }
    this.running = (async () => {
      try {
        do {
          this.again = false;
          await this.once();
        } while (this.again && this.code);
      } finally {
        this.running = null;
      }
    })();
    return this.running;
  }

  private async once(): Promise<void> {
    const code = this.code;
    const api = this.api;
    if (!code || !api) return;
    const last = this.state.kind === 'ok' ? this.state.at : this.state.kind === 'offline' ? this.state.at : null;
    this.set({ kind: 'syncing' });
    try {
      let r = await api.get(code);
      for (let attempt = 0; attempt < 5; attempt++) {
        if (r.status === 410) {
          this.setCode(null);
          this.set({ kind: 'stopped' });
          return;
        }
        if (r.status !== 200 && r.status !== 404 && r.status !== 409) throw new Error(`sync ${r.status}`);
        const base = r.status === 404 ? 0 : (r.version ?? 0);
        const remote = r.status === 404 ? null : readRemote(r.doc);
        const before = serializeSave(this.store.data);
        this.applying = true;
        const merged = remote ? this.store.update((cur) => mergeSaves(cur, remote)) : this.store.data;
        this.applying = false;
        this.onMerged(serializeSave(merged) !== before);
        const payload = syncedPart(merged);
        if (remote && stableJson(payload) === stableJson(syncedPart(remote))) break; // nothing new to send
        r = await api.put(code, base, payload);
        if (r.status === 200) break;
        // 409: someone uploaded first; r carries their copy. Merge it and try again.
      }
      this.set({ kind: 'ok', at: Date.now() });
    } catch {
      this.applying = false;
      this.set({ kind: 'offline', at: last });
    }
  }
}
