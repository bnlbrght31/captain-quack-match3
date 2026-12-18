import { describe, expect, it } from 'vitest';
import { LOBBY_EMPTY_MS, PLAY_EMPTY_MS, TABLE_LIFE_MS, again, disconnect, hello, leave, move, peopleAt, start, tableView, type Table } from './table';

const T0 = 1_000_000;
const who = (name: string) => ({ t: 'hello' as const, name, avatar: 'cow' as const, playerId: `p-${name}` });
const join = (t: Table | null, msg: Parameters<typeof hello>[1], now = T0) => {
  const r = hello(t, msg, 'duck42', now);
  if ('gone' in r) throw new Error(r.gone);
  return r;
};
function two() {
  const a = join(null, { ...who('Sam'), make: { game: 'ttt' } });
  const b = join(a.table, who('Grandma'));
  return { lobby: a.table, table: b.table, sam: a.token, gma: b.token };
}

describe('sitting down', () => {
  it('the first person waits, and the second one starts the game', () => {
    const { lobby, table, sam } = two();
    expect(lobby).toMatchObject({ phase: 'lobby', gameNo: 0, game: 'ttt' });
    expect(table).toMatchObject({ phase: 'playing', gameNo: 1, moves: [] });
    expect(table.seats.map((s) => s?.name)).toEqual(['Sam', 'Grandma']);
    expect(peopleAt(table)).toBe(2);
    expect(tableView(table, 0)).toMatchObject({ t: 'table', you: 0, token: sam, game: 'ttt', ready: [false, false] });
    expect(JSON.stringify(tableView(table, 0).seats)).not.toContain('token');
  });

  it('turns away a third person, an unknown table and a nonsense game', () => {
    const { table } = two();
    expect(hello(table, who('Late'), 'duck42', T0)).toEqual({ gone: 'started' });
    expect(hello(null, who('Late'), 'duck42', T0)).toEqual({ gone: 'not-found' });
    expect(hello(null, { ...who('Sam'), make: { game: '<b>' } }, 'duck42', T0)).toEqual({ gone: 'not-found' });
  });

  it('a token gets you your own seat back', () => {
    const { table, gma } = two();
    const away = disconnect(table, gma, T0);
    expect(tableView(away, 0).seats[1]?.connected).toBe(false);
    const back = join(away, { ...who('Grandma'), token: gma });
    expect(back).toMatchObject({ seat: 1, token: gma });
    expect(back.table.seats[1]?.connected).toBe(true);
  });
});

describe('moves', () => {
  const at = (gameNo: number, n: number, seat: 0 | 1, m = 4) => ({ t: 'move' as const, gameNo, n, seat, m });

  it('are kept in order, and only the next one counts', () => {
    const { table, sam, gma } = two();
    const one = move(table, sam, at(1, 0, 0));
    expect(one.moves).toEqual([{ seat: 0, m: 4 }]);
    expect(move(one, sam, at(1, 0, 0, 5))).toBe(one); // sent twice, or beaten to it
    expect(move(one, gma, at(1, 2, 1))).toBe(one);
    expect(move(one, gma, at(2, 1, 1))).toBe(one); // another game
    expect(move(one, gma, at(1, 1, 1, 0)).moves).toHaveLength(2);
  });

  it('nonsense is ignored', () => {
    const { table, sam } = two();
    for (const m of [-1, 1.5, 1000, NaN, '4' as unknown as number]) expect(move(table, sam, at(1, 0, 0, m))).toBe(table);
    expect(move(table, sam, at(1, 0, 2 as 0))).toBe(table);
    expect(move(table, 'nobody', at(1, 0, 0))).toBe(table);
  });

  it('you can move for the other seat only while they are away or gone', () => {
    const { table, sam, gma } = two();
    expect(move(table, sam, at(1, 0, 1))).toBe(table);
    expect(move(disconnect(table, gma, T0), sam, at(1, 0, 1)).moves).toHaveLength(1);
    expect(move(leave(table, gma, T0), sam, at(1, 0, 1)).moves).toHaveLength(1);
  });

  it('a game can only get so long', () => {
    const { table, sam } = two();
    const long = { ...table, moves: Array(500).fill({ seat: 0, m: 1 }) };
    expect(move(long, sam, at(1, 500, 0))).toBe(long);
  });
});

describe('play again', () => {
  it('starts when both have tapped it', () => {
    const { table, sam, gma } = two();
    const played = move(table, sam, { t: 'move', gameNo: 1, n: 0, seat: 0, m: 4 });
    const one = again(played, sam, 1);
    expect(one).toMatchObject({ gameNo: 1, ready: [true, false] });
    expect(again(one, gma, 1)).toMatchObject({ gameNo: 2, ready: [false, false], moves: [] });
    expect(again(one, gma, 7)).toBe(one);
  });

  it('is off once someone has left', () => {
    const { table, sam, gma } = two();
    const left = leave(table, gma, T0);
    expect(again(left, sam, 1)).toBe(left);
  });
});

describe('closing', () => {
  it('a waiting table stays 10 minutes, a game 2, and none past 3 hours', () => {
    const { lobby, table, sam, gma } = two();
    expect(lobby.closeAt).toBe(T0 + TABLE_LIFE_MS);
    expect(disconnect(lobby, sam, T0).closeAt).toBe(T0 + LOBBY_EMPTY_MS);
    expect(disconnect(table, gma, T0).closeAt).toBe(T0 + TABLE_LIFE_MS);
    const empty = disconnect(disconnect(table, gma, T0), sam, T0 + 5);
    expect(empty.closeAt).toBe(T0 + 5 + PLAY_EMPTY_MS);
    expect(join(empty, { ...who('Sam'), token: sam }, T0 + 9).table.closeAt).toBe(T0 + TABLE_LIFE_MS);
    expect([LOBBY_EMPTY_MS, PLAY_EMPTY_MS, TABLE_LIFE_MS]).toEqual([600_000, 120_000, 10_800_000]);
  });

  it('closes at once when everyone has left for good', () => {
    const { lobby, table, sam, gma } = two();
    expect(leave(lobby, sam, T0 + 3).closeAt).toBe(T0 + 3);
    expect(leave(leave(table, gma, T0), sam, T0 + 3).closeAt).toBe(T0 + 3);
  });

  it('a seat someone left cannot be taken back', () => {
    const { table, gma } = two();
    expect(hello(leave(table, gma, T0), { ...who('Grandma'), token: gma }, 'duck42', T0)).toEqual({ gone: 'started' });
  });
});

describe('tables with more seats (QUACK Bingo)', () => {
  const bingo = (seats: unknown) => join(null, { ...who('Sam'), make: { game: 'bingo-easy', seats: seats as number } });
  function three() {
    const a = bingo(4);
    const b = join(a.table, who('Grandma'));
    const c = join(b.table, who('Ava'));
    return { table: c.table, sam: a.token, gma: b.token, ava: c.token };
  }

  it('waits in the lobby until the maker starts it, with empty seats left', () => {
    const { table, sam, gma } = three();
    expect(table).toMatchObject({ phase: 'lobby', gameNo: 0 });
    expect(table.seats.map((s) => s?.name ?? null)).toEqual(['Sam', 'Grandma', 'Ava', null]);
    expect(table.ready).toEqual([false, false, false, false]);
    expect(tableView(table, 2)).toMatchObject({ you: 2, seats: [{ name: 'Sam' }, { name: 'Grandma' }, { name: 'Ava' }, null] });
    expect(start(table, gma)).toBe(table); // only the maker
    expect(start(table, sam)).toMatchObject({ phase: 'playing', gameNo: 1, moves: [] });
  });

  it('cannot start with only the maker, and a playing table cannot be started again', () => {
    const one = bingo(4);
    expect(start(one.table, one.token)).toBe(one.table);
    const { table, sam } = three();
    const going = start(table, sam);
    expect(start(going, sam)).toBe(going);
  });

  it('starts by itself when the last seat fills, then turns people away', () => {
    const { table, sam } = three();
    const full = join(table, who('Leo'));
    expect(full).toMatchObject({ seat: 3 });
    expect(full.table).toMatchObject({ phase: 'playing', gameNo: 1 });
    expect(hello(full.table, who('Late'), 'duck42', T0)).toEqual({ gone: 'started' });
    expect(hello(start(table, sam), who('Late'), 'duck42', T0)).toEqual({ gone: 'started' });
  });

  it('a seat count outside 2–4 means 2', () => {
    for (const n of [1, 5, 2.5, '4', undefined]) expect(bingo(n).table.seats).toHaveLength(2);
    expect(bingo(3).table.seats).toHaveLength(3);
  });

  it('in the lobby, leaving frees the seat, and the maker leaving closes the room', () => {
    const { table, sam, gma } = three();
    const freed = leave(table, gma, T0);
    expect(freed.seats.map((s) => s?.name ?? null)).toEqual(['Sam', null, 'Ava', null]);
    expect(join(freed, who('Leo'))).toMatchObject({ seat: 1 });
    expect(leave(table, sam, T0 + 7).closeAt).toBe(T0 + 7);
    expect(hello(leave(table, sam, T0), who('Late'), 'duck42', T0)).toEqual({ gone: 'not-found' });
  });

  it('moves can be for an empty seat, or one whose phone is away, but not past the last seat', () => {
    const { table, sam, gma } = three();
    const going = start(table, sam);
    const at = (n: number, seat: number) => ({ t: 'move' as const, gameNo: 1, n, seat, m: 900 });
    expect(move(going, sam, at(0, 3)).moves).toEqual([{ seat: 3, m: 900 }]);
    expect(move(going, sam, at(0, 4))).toBe(going);
    expect(move(going, sam, at(0, 1))).toBe(going);
    expect(move(disconnect(going, gma, T0), sam, at(0, 1)).moves).toHaveLength(1);
  });

  it('play again waits for everyone still there, and needs 2 of them', () => {
    const { table, sam, gma, ava } = three();
    const going = start(table, sam);
    const two = again(again(going, sam, 1), gma, 1);
    expect(two).toMatchObject({ gameNo: 1, ready: [true, true, false, false] });
    expect(again(two, ava, 1)).toMatchObject({ gameNo: 2, ready: [false, false, false, false] });
    const avaLeft = leave(two, ava, T0);
    expect(avaLeft.ready).toEqual([false, false, false, false]);
    const next = again(again(avaLeft, sam, 1), gma, 1);
    expect(next.gameNo).toBe(2);
    const alone = leave(leave(going, gma, T0), ava, T0);
    expect(again(alone, sam, 1)).toBe(alone);
  });
});
