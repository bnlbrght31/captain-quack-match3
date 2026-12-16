// The room must run exactly Quack!'s rules: the copies in shared/ have to match the app's engine.
// (Skipped where the quack_cards folder isn't next to this repo, e.g. on a fresh clone.)
import { describe, expect, it } from 'vitest';

const FILES = ['cards.ts', 'game.ts', 'ai.ts', 'rng.ts', 'room-protocol.ts', 'table-protocol.ts'];
const source = new URL('../../../../quack_cards/src/engine/', import.meta.url);
const copies = new URL('./shared/', import.meta.url);

describe('shared Quack! engine', async () => {
  const fs = (await import(/* @vite-ignore */ 'node:fs' as string)) as {
    existsSync(p: URL): boolean;
    readFileSync(p: URL, enc: 'utf8'): string;
  };
  const here = fs.existsSync(source);
  it.skipIf(!here).each(FILES)('%s matches quack_cards (run npm run copy-quack)', (f) => {
    const copy = fs.readFileSync(new URL(f, copies), 'utf8');
    const original = fs.readFileSync(new URL(f, source), 'utf8');
    expect(copy.slice(copy.indexOf('\n') + 1)).toBe(original);
  });
});
