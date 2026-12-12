import { describe, expect, it } from 'vitest';
import { checkTyped, MAX_TYPED, rot13 } from './text-filter';

const ok = (t: string) => checkTyped(t).ok;
const problem = (t: string) => {
  const r = checkTyped(t);
  return r.ok ? null : r.problem;
};
// Rude test words are written in ROT13 here too.
const rude = (w: string) => rot13(w);

describe('typed chat filter', () => {
  it('lets everyday kid messages through, tidied', () => {
    expect(checkTyped('  Hi   crew!! ')).toEqual({ ok: true, text: 'Hi crew!!' });
    for (const t of [
      'I beat level 12!',
      'hello hello',
      'this class is fun',
      'the shell on the beach',
      'scrap metal',
      'assist me pls',
      'see you at 5',
      'I got 1000 points',
      'we need 3 more levels',
      'night night',
      'popcorn party',
      'I hate this level',
      'poop',
    ]) {
      expect(ok(t), t).toBe(true);
    }
  });

  it('stops empty and too-long messages', () => {
    expect(problem('   ')).toBe('empty');
    expect(problem(undefined as never)).toBe('empty');
    expect(problem('a'.repeat(MAX_TYPED))).toBe(null);
    expect(problem('a'.repeat(MAX_TYPED + 1))).toBe('long');
  });

  it('stops links, emails and phone numbers', () => {
    for (const t of ['go to www.games.example', 'https://x.example', 'cool.com', 'mail me at kid@example.com', '@someone', 'call 5551234', '555 123 4567', 'my house is 12345 elm']) {
      expect(problem(t), t).toBe('contact');
    }
  });

  it('stops rude and unkind words, including stretched and disguised ones', () => {
    for (const t of [
      `you ${rude('fghcvq')}`,
      `${rude('fuhg')} up`,
      `what the ${rude('shpx')}`,
      `${rude('shhhhhpx')}`,
      `${rude('shpxvat')} level`,
      `${rude('fuvg')}!`,
      `f.${rude('h')}.${rude('p')}.${rude('x')}`,
      `${rude('5uvg')}`.replace('5', '5'),
      `${rude('nff')}`,
      `${rude('n$$')}`,
      `${rude('qhzo')} game`,
    ]) {
      expect(problem(t), rot13(t)).toBe('unkind');
    }
  });
});
