import { describe, expect, it } from 'vitest';
import {
  CLOSE_DONE_MS,
  CLOSE_EMPTY_MS,
  MAX_LIFE_MS,
  act,
  again,
  disconnect,
  due,
  hello,
  leave,
  nextAlarm,
  sit,
  start,
  type Room,
} from './room';
import { createRng } from './shared/rng';
import { DEAL_MS, GAME_CLOCK_MS, TURN_MS, type GameState } from './shared/game';
import type { Card } from './shared/cards';
import { viewFor } from './view';

const T0 = 1_000_000;
const rand = createRng(7);
const who = (name: string, avatar: 'cow' | 'bull' | 'mono' | 'captain' = 'cow') => ({ t: 'hello' as const, name, avatar, playerId: `p-${name}` });

/** A room made by Sam, joined by Grandma: seats 0 and 1. */
function twoPeople() {
  const a = hello(null, { ...who('Sam'), make: { level: 'easy' } }, 'duck42', T0, rand);
  if (!('room' in a)) throw new Error('make failed');
  const b = hello(a.room, who('Grandma', 'bull'), 'duck42', T0, rand);
  if (!('room' in b)) throw new Error('join failed');
  return { room: b.room, sam: a.token, gma: b.token };
}

function started() {
  const { room, sam, gma } = twoPeople();
  const r = start(room, sam, T0, rand);
  return { room: r.room, sam, gma };
}

/** Run `due` at time t until nothing more is due then. */
function runUntil(room: Room, t: number): Room {
  let r = room;
  for (let i = 0; i < 500; i++) {
    const at = nextAlarm(r);
    if (at === null || at > t) return r;
    const step = due(r, Math.max(at, T0), rand);
    if ('closed' in step) return r;
    r = step.room;
    if (r.phase !== 'playing') return r;
  }
  return r;
}

describe('joining', () => {
  it('the maker sits at seat 0, the next person at the next open seat', () => {
    const { room } = twoPeople();
    expect(room.maker).toBe(0);
    expect(room.seats.map((s) => s?.name ?? null)).toEqual(['Sam', 'Grandma', null, null]);
    expect(room.phase).toBe('lobby');
  });

  it('a room nobody made is not found; a fifth person is told it is full', () => {
    expect(hello(null, who('X'), 'duck42', T0, rand)).toEqual({ gone: 'not-found' });
    let { room } = twoPeople();
    for (const n of ['C', 'D']) {
      const r = hello(room, who(n), 'duck42', T0, rand);
      if (!('room' in r)) throw new Error('join failed');
      room = r.room;
    }
    expect(hello(room, who('E'), 'duck42', T0, rand)).toEqual({ gone: 'full' });
  });

  it('coming back with your token gets your own seat back', () => {
    const { room, gma } = twoPeople();
    const off = disconnect(room, gma, T0 + 10);
    expect(off.seats[1]?.connected).toBe(false);
    const back = hello(off, { ...who('Grandma', 'bull'), token: gma }, 'duck42', T0 + 20, rand);
    if (!('room' in back)) throw new Error('rejoin failed');
    expect(back.seat).toBe(1);
    expect(back.room.seats[1]?.connected).toBe(true);
  });

  it('people can move to an open seat in the lobby', () => {
    const { room, gma } = twoPeople();
    const moved = sit(room, gma, 2);
    expect(moved.seats.map((s) => s?.name ?? null)).toEqual(['Sam', null, 'Grandma', null]);
    expect(sit(moved, gma, 0)).toBe(moved); // taken
  });

  it('someone new can not join a game already being played', () => {
    const { room } = started();
    expect(hello(room, who('Late'), 'duck42', T0, rand)).toEqual({ gone: 'started' });
  });
});

describe('starting', () => {
  it('only the maker can start, and only with two people', () => {
    const a = hello(null, { ...who('Sam'), make: { level: 'easy' } }, 'duck42', T0, rand);
    if (!('room' in a)) throw new Error();
    expect(start(a.room, a.token, T0, rand).room.phase).toBe('lobby');
    const { room, gma } = twoPeople();
    expect(start(room, gma, T0, rand).room.phase).toBe('lobby');
  });

  it('bots fill the empty seats with friends nobody is using', () => {
    const { room } = started();
    expect(room.phase).toBe('playing');
    expect(room.gameNo).toBe(1);
    const bots = room.seats.filter((s) => s?.bot);
    expect(bots).toHaveLength(2);
    const avatars = room.seats.map((s) => s!.avatar);
    expect(new Set(avatars).size).toBe(4);
    expect(room.game!.hands.map((h) => h.length)).toEqual([7, 7, 7, 7]);
  });
});

describe('playing', () => {
  it('ignores a move from someone whose turn it is not', () => {
    const { room, gma } = started();
    expect(room.game!.turn).toBe(0);
    const r = act(room, gma, { type: 'draw' }, T0 + 5);
    expect(r.room).toBe(room);
    expect(r.events).toEqual([]);
  });

  it('a move from the right person is played', () => {
    const { room, sam } = started();
    const r = act(room, sam, { type: 'draw' }, T0 + 5);
    expect(r.events.some((e) => e.type === 'draw' && e.seat === 0)).toBe(true);
  });

  it('a wild played with a color that does not exist is ignored', () => {
    const { room, sam } = started();
    const g = structuredClone(room.game!);
    g.hands[0].push({ id: 999, color: null, kind: 'wild' });
    const withWild = { ...room, game: g };
    const r = act(withWild, sam, { type: 'play', cardId: 999, color: 'purple' as never }, T0 + 5);
    expect(r.room).toBe(withWild);
    expect(act(withWild, sam, { type: 'play', cardId: 999, color: 'blue' }, T0 + 5).room.game!.color).toBe('blue');
  });

  it('seat tokens are long and never repeat', () => {
    const { room } = twoPeople();
    const [a, b] = [room.seats[0]!.token, room.seats[1]!.token];
    expect(a.length).toBeGreaterThanOrEqual(20);
    expect(a).not.toBe(b);
  });

  it('waits for the deal: the game clock and the first turn start after it', () => {
    const { room } = started();
    expect(room.clockEnd).toBe(T0 + DEAL_MS + GAME_CLOCK_MS);
    expect(room.turnDeadline).toBeGreaterThanOrEqual(T0 + DEAL_MS + TURN_MS);
    const msg = viewFor(room, 0, [], T0);
    expect(msg.game).toMatchObject({ clockLeft: GAME_CLOCK_MS + DEAL_MS, turnLeft: TURN_MS });
  });

  it('a person who does nothing for 10 seconds draws and passes', () => {
    const { room } = started();
    const deadline = room.turnDeadline!;
    expect(deadline).toBeGreaterThanOrEqual(T0 + TURN_MS);
    expect(due(room, deadline - 1, rand)).toMatchObject({ room, events: [] });
    const r = due(room, deadline, rand);
    if ('closed' in r) throw new Error();
    expect(r.room.game!.hands[0].length).toBe(8);
    expect(r.room.game!.turn).toBe(1);
  });

  it('bots move on their own; a person who left the table is played by a bot', () => {
    let { room, sam, gma } = started();
    room = act(room, sam, { type: 'draw' }, T0 + 5).room;
    if (room.game!.turn === 0) room = act(room, sam, { type: 'keep' }, T0 + 6).room;
    // Grandma (seat 1) is up; her phone locks.
    expect(room.game!.turn).toBe(1);
    room = disconnect(room, gma, T0 + 7);
    expect(room.turnDeadline).toBeNull();
    expect(room.botAt).not.toBeNull();
    // A bot that draws a card it can play keeps the turn for one more step (play it or keep it).
    let steps = 0;
    while (room.game!.turn === 1 && steps < 3) {
      expect(room.botAt).not.toBeNull();
      const r = due(room, room.botAt!, rand);
      if ('closed' in r) throw new Error();
      room = r.room;
      steps++;
    }
    expect(room.game!.turn).not.toBe(1);
  });

  it('someone who forgets to call Quack! is caught', () => {
    const { room } = started();
    const g: GameState = structuredClone(room.game!);
    g.unquacked = 3;
    const r = due({ ...room, game: g, quackAt: T0 + 100, turnDeadline: null, botAt: null }, T0 + 100, rand);
    if ('closed' in r) throw new Error();
    expect(r.events[0]).toEqual({ type: 'caught', seat: 3 });
  });

  it('the clock ends the game on points', () => {
    const { room } = started();
    const r = due(room, T0 + GAME_CLOCK_MS + 5_000, rand);
    if ('closed' in r) throw new Error();
    expect(r.room.phase).toBe('done');
    expect(r.room.result?.byClock).toBe(true);
    expect(r.events[0].type).toBe('timeUp');
  });

  it('a whole game plays out (Grandma away, Sam idle), and then can be played again', () => {
    let { room, sam, gma } = started();
    room = disconnect(room, gma, T0);
    room = runUntil(room, T0 + GAME_CLOCK_MS + 60_000);
    expect(room.phase).toBe('done');
    const back = hello(room, { ...who('Sam'), token: sam }, 'duck42', T0 + GAME_CLOCK_MS + 61_000, rand);
    if (!('room' in back)) throw new Error();
    const next = again(back.room, sam, T0 + GAME_CLOCK_MS + 62_000, rand);
    expect(next.room.phase).toBe('playing');
    expect(next.room.gameNo).toBe(2);
    expect(next.room.result).toBeNull();
  });
});

describe('leaving and closing', () => {
  it('leaving the lobby frees the seat and passes the maker on', () => {
    const { room, sam } = twoPeople();
    const r = leave(room, sam, T0);
    expect(r.seats[0]).toBeNull();
    expect(r.maker).toBe(1);
  });

  it('leaving mid-game turns the seat into a bot', () => {
    const { room, gma } = started();
    const r = leave(room, gma, T0 + 1);
    expect(r.seats[1]).toMatchObject({ bot: true, name: 'Grandma' });
    expect(r.seats[1]?.token).toBe('');
  });

  it('an empty room closes after 2 minutes, a finished one after 10, any room after 3 hours', () => {
    let { room, sam, gma } = twoPeople();
    room = disconnect(disconnect(room, sam, T0), gma, T0);
    expect(room.closeAt).toBe(T0 + CLOSE_EMPTY_MS);
    expect(due(room, T0 + CLOSE_EMPTY_MS, rand)).toEqual({ closed: true });

    const s = started();
    const d = due(s.room, T0 + GAME_CLOCK_MS + 5_000, rand);
    if ('closed' in d) throw new Error();
    const done = disconnect(disconnect(d.room, s.sam, T0 + GAME_CLOCK_MS + 6_000), s.gma, T0 + GAME_CLOCK_MS + 6_000);
    expect(done.closeAt).toBe(T0 + GAME_CLOCK_MS + 6_000 + CLOSE_DONE_MS);

    expect(nextAlarm({ ...s.room, phase: 'lobby' })).toBe(T0 + MAX_LIFE_MS);
  });
});

describe('what each phone is sent', () => {
  const hidden = (c: Card) => c.id < 0;

  it('your hand and your teammate’s, never the opponents’ or the deck', () => {
    const { room } = started();
    for (let seat = 0; seat < 4; seat++) {
      const msg = viewFor(room, seat, [], T0);
      const v = msg.game!.view;
      expect(v.deck).toEqual([]);
      expect(v.discard).toHaveLength(1);
      expect(v.hands[0]).toEqual(room.game!.hands[seat]);
      expect(v.hands[2]).toEqual(room.game!.hands[(seat + 2) % 4]);
      expect(v.hands[1].every(hidden) && v.hands[3].every(hidden)).toBe(true);
      expect(v.hands[1]).toHaveLength(7);
      expect(v.rngState).toBe(0);
      expect(JSON.stringify(msg)).not.toContain('"token":"' + (room.seats[(seat + 1) % 4]?.token || 'x'));
    }
  });

  it('turns the table so you are seat 0, and your team is team 0', () => {
    const { room } = started();
    const v = viewFor(room, 1, [{ type: 'turn', seat: 0 }], T0);
    expect(v.you).toBe(1);
    expect(v.game!.view.turn).toBe(3);
    expect(v.game!.events).toEqual([{ type: 'turn', seat: 3 }]);
    const done = due(room, T0 + GAME_CLOCK_MS + 5_000, rand);
    if ('closed' in done) throw new Error();
    const forGma = viewFor(done.room, 1, done.events, T0 + GAME_CLOCK_MS + 5_000);
    const [team0, team1] = done.room.result!.points;
    expect(forGma.result!.points).toEqual([team1, team0]);
    expect(forGma.result!.team).toBe(done.room.result!.team === 1 ? 0 : 1);
  });

  it('a Draw 4 challenge hint never says whether the player had the color', () => {
    const { room } = started();
    const g = structuredClone(room.game!);
    g.lastWild4 = { seat: 3, guilty: true, color: 'red' };
    const v = viewFor({ ...room, game: g }, 0, [], T0);
    expect(v.game!.view.lastWild4).toEqual({ seat: 3, guilty: false, color: 'red' });
  });

  it('a card someone else drew stays private to them', () => {
    const { room } = started();
    const g = structuredClone(room.game!);
    g.turn = 1;
    g.drawn = g.hands[1][0].id;
    expect(viewFor({ ...room, game: g }, 0, [], T0).game!.view.drawn).toBeNull();
    expect(viewFor({ ...room, game: g }, 1, [], T0).game!.view.drawn).toBe(g.drawn);
  });

  it('your own time to move counts down', () => {
    const { room } = started();
    expect(viewFor(room, 0, [], T0).game!.turnLeft).toBe(TURN_MS);
    expect(viewFor(room, 1, [], T0).game!.turnLeft).toBeNull();
    expect(viewFor(room, 0, [], T0 + DEAL_MS + 4_000).game!.turnLeft).toBe(TURN_MS - 4_000);
  });
});
