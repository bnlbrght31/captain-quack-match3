import { describe, expect, it } from 'vitest';
import { CODE_PATTERN, handleFamily, MAX_DOC, type Storage } from './family';

function memory(): Storage {
  const m = new Map<string, unknown>();
  return {
    get: async <T>(k: string) => m.get(k) as T | undefined,
    put: async <T>(k: string, v: T) => void m.set(k, structuredClone(v)),
  };
}
const NOW = new Date('2026-12-12T12:00:00Z');

describe('family store', () => {
  it('creates, reads and updates with a version check', async () => {
    const s = memory();
    expect((await handleFamily(s, 'GET', undefined, NOW)).status).toBe(404);
    expect(await handleFamily(s, 'PUT', { base: 0, doc: { a: 1 } }, NOW)).toEqual({ status: 200, body: { version: 1 } });
    expect(await handleFamily(s, 'GET', undefined, NOW)).toEqual({ status: 200, body: { version: 1, doc: { a: 1 } } });
    expect(await handleFamily(s, 'PUT', { base: 1, doc: { a: 2 } }, NOW)).toEqual({ status: 200, body: { version: 2 } });
  });

  it('refuses an upload based on an old version, returning the newer copy', async () => {
    const s = memory();
    await handleFamily(s, 'PUT', { base: 0, doc: { from: 'phone' } }, NOW);
    expect(await handleFamily(s, 'PUT', { base: 0, doc: { from: 'pad' } }, NOW)).toEqual({
      status: 409,
      body: { version: 1, doc: { from: 'phone' } },
    });
  });

  it('stops for every device once syncing is stopped', async () => {
    const s = memory();
    await handleFamily(s, 'PUT', { base: 0, doc: { secret: 'names' } }, NOW);
    expect((await handleFamily(s, 'DELETE', undefined, NOW)).status).toBe(204);
    expect((await handleFamily(s, 'GET', undefined, NOW)).status).toBe(410);
    expect((await handleFamily(s, 'PUT', { base: 2, doc: {} }, NOW)).status).toBe(410);
    expect(JSON.stringify(await s.get('family'))).not.toContain('names');
  });

  it('rejects bad uploads', async () => {
    const s = memory();
    expect((await handleFamily(s, 'PUT', null, NOW)).status).toBe(400);
    expect((await handleFamily(s, 'PUT', { base: -1, doc: {} }, NOW)).status).toBe(400);
    expect((await handleFamily(s, 'PUT', { base: 0, doc: 'x' }, NOW)).status).toBe(400);
    expect((await handleFamily(s, 'PUT', { base: 0, doc: { big: 'x'.repeat(MAX_DOC) } }, NOW)).status).toBe(413);
    expect((await handleFamily(s, 'POST', {}, NOW)).status).toBe(405);
  });

  it('accepts only well-formed codes', () => {
    expect(CODE_PATTERN.test('anchor-mango-puffin-27')).toBe(true);
    expect(CODE_PATTERN.test('anchor-mango-27')).toBe(false);
    expect(CODE_PATTERN.test('../etc-passwd-x-11')).toBe(false);
  });
});

describe('Quack! document', () => {
  it('quack doc is separate from family doc', async () => {
    const s = memory();
    await handleFamily(s, 'PUT', { base: 0, doc: { game: 'plushie' } }, NOW);
    expect((await handleFamily(s, 'GET', undefined, NOW, 'quack')).status).toBe(404);
    expect(await handleFamily(s, 'PUT', { base: 0, doc: { game: 'quack' } }, NOW, 'quack')).toEqual({ status: 200, body: { version: 1 } });
    expect(await handleFamily(s, 'GET', undefined, NOW)).toEqual({ status: 200, body: { version: 1, doc: { game: 'plushie' } } });
    expect(await handleFamily(s, 'GET', undefined, NOW, 'quack')).toEqual({ status: 200, body: { version: 1, doc: { game: 'quack' } } });
  });

  it('deleting quack doc leaves family doc', async () => {
    const s = memory();
    await handleFamily(s, 'PUT', { base: 0, doc: { game: 'plushie' } }, NOW);
    await handleFamily(s, 'PUT', { base: 0, doc: { game: 'quack' } }, NOW, 'quack');
    expect((await handleFamily(s, 'DELETE', undefined, NOW, 'quack')).status).toBe(204);
    expect((await handleFamily(s, 'GET', undefined, NOW, 'quack')).status).toBe(410);
    expect((await handleFamily(s, 'GET', undefined, NOW)).status).toBe(200);
  });
});
