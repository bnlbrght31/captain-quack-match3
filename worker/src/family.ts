// The family store: one small versioned document per family code. No game logic: devices
// download it, merge their own progress in, and upload the result. An upload names the version
// it was based on; if another device uploaded first, it's refused with the newer copy, and the
// device merges again and retries.
//
// Kept free of Cloudflare types so it can be unit-tested with a plain in-memory storage.

/** The few storage calls the store needs (a Durable Object's storage has exactly these). */
export interface Storage {
  get<T>(key: string): Promise<T | undefined>;
  put<T>(key: string, value: T): Promise<void>;
}

export interface Stored {
  version: number;
  doc: unknown;
  /** Set by "Stop syncing": every device that checks in learns to stop. */
  stopped?: boolean;
  updatedAt: string;
}

/** Largest document accepted, in characters of JSON. A family's save is a few KB. */
export const MAX_DOC = 256 * 1024;

/** A family or group code: three words and a two-digit number, e.g. anchor-mango-puffin-27. */
export const CODE_PATTERN = /^[a-z]{2,10}-[a-z]{2,10}-[a-z]{2,10}-\d{2}$/;

export type Reply = { status: number; body?: unknown };

const json = (status: number, body?: unknown): Reply => ({ status, body });

/** Storage keys a family object holds: Plushie Blast's save, and Quack!'s (a separate game). */
export type FamilyKey = 'family' | 'quack';

/**
 * Handle one family request. `method` is GET, PUT or DELETE; `body` is the parsed JSON (PUT).
 * `key` picks the document: each one has its own version and its own Stop syncing.
 */
export async function handleFamily(storage: Storage, method: string, body: unknown, now: Date, key: FamilyKey = 'family'): Promise<Reply> {
  const cur = await storage.get<Stored>(key);
  if (method === 'GET') {
    if (!cur) return json(404, { error: 'not-found' });
    if (cur.stopped) return json(410, { error: 'stopped' });
    return json(200, { version: cur.version, doc: cur.doc });
  }
  if (method === 'PUT') {
    if (typeof body !== 'object' || body === null) return json(400, { error: 'bad-body' });
    const { base, doc } = body as { base?: unknown; doc?: unknown };
    if (!Number.isInteger(base) || (base as number) < 0) return json(400, { error: 'bad-base' });
    if (typeof doc !== 'object' || doc === null) return json(400, { error: 'bad-doc' });
    if (JSON.stringify(doc).length > MAX_DOC) return json(413, { error: 'too-big' });
    if (cur?.stopped) return json(410, { error: 'stopped' });
    const version = cur?.version ?? 0;
    if (base !== version) return json(409, { version, doc: cur?.doc ?? null });
    const next: Stored = { version: version + 1, doc, updatedAt: now.toISOString() };
    await storage.put(key, next);
    return json(200, { version: next.version });
  }
  if (method === 'DELETE') {
    // Keep a marker (not the data), so other devices stop instead of re-uploading.
    await storage.put<Stored>(key, { version: (cur?.version ?? 0) + 1, doc: null, stopped: true, updatedAt: now.toISOString() });
    return json(204);
  }
  return json(405, { error: 'method' });
}
