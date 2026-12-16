// Copies Quack!'s rules engine and room protocol into src/quack/shared, so the room runs the very
// same game the app does. Run after any change to quack_cards/src/engine: `npm run copy-quack`.
// (src/quack/shared.test.ts fails while the copies are out of date.)
import { readFileSync, writeFileSync } from 'node:fs';

export const FILES = ['cards.ts', 'game.ts', 'ai.ts', 'rng.ts', 'room-protocol.ts', 'table-protocol.ts'];
const from = new URL('../../../quack_cards/src/engine/', import.meta.url);
const to = new URL('../src/quack/shared/', import.meta.url);

for (const f of FILES) {
  const src = readFileSync(new URL(f, from), 'utf8');
  writeFileSync(new URL(f, to), `// GENERATED from quack_cards/src/engine/${f} by \`npm run copy-quack\`. Edit it there.\n${src}`);
  console.log('copied', f);
}
