// A two-player table (Tic-tac-toe, Dots & Boxes): two seats and a list of moves. It never knows what
// a move means. Both phones play the list through the same rules, skipping anything not allowed, so
// they always agree; new games need no change here. Every function returns a new table (or the same
// one when nothing happened).
import { cleanAvatar, cleanName, token } from './room';
import type { FriendId } from './shared/cards';
import type { TableClientMsg, TableMove, TableMsg } from './shared/table-protocol';

interface Seat {
  token: string;
  name: string;
  avatar: FriendId;
  connected: boolean;
  gone: boolean;
}

export interface Table {
  id: string;
  code: string;
  game: string;
  phase: 'lobby' | 'playing';
  seats: [Seat, Seat | null];
  gameNo: number;
  moves: TableMove[];
  ready: [boolean, boolean];
  createdAt: number;
  closeAt: number;
}

/** Nobody has joined yet and the maker's phone is off the table (texting the code, say). */
export const LOBBY_EMPTY_MS = 10 * 60_000;
export const PLAY_EMPTY_MS = 2 * 60_000;
export const TABLE_LIFE_MS = 3 * 60 * 60_000;
/** Far more than any of the games needs. */
const MAX_MOVES = 500;
const MAX_MOVE = 999;
/** Game ids are the app's business; here they only have to look like one. */
export const GAME_PATTERN = /^[a-z0-9-]{2,20}$/;

type Hello = Extract<TableClientMsg, { t: 'hello' }>;
type MoveMsg = Extract<TableClientMsg, { t: 'move' }>;

const seatOf = (t: Table, tok: string | undefined): number => (tok ? t.seats.findIndex((s) => s !== null && !s.gone && s.token === tok) : -1);
export const peopleAt = (t: Table): number => t.seats.filter((s) => s?.connected).length;

function withClose(t: Table, now: number): Table {
  const end = t.createdAt + TABLE_LIFE_MS;
  if (peopleAt(t) > 0) return { ...t, closeAt: end };
  if (t.seats.every((s) => !s || s.gone)) return { ...t, closeAt: now };
  return { ...t, closeAt: Math.min(end, now + (t.phase === 'lobby' ? LOBBY_EMPTY_MS : PLAY_EMPTY_MS)) };
}

const withSeat = (t: Table, i: number, change: Partial<Seat>): Table => ({ ...t, seats: t.seats.map((s, j) => (j === i && s ? { ...s, ...change } : s)) as Table['seats'] });

/** Sit down: make the table, take the second seat (which starts the game), or come back to yours. */
export function hello(t: Table | null, msg: Hello, code: string, now: number): { table: Table; seat: number; token: string } | { gone: 'not-found' | 'started' } {
  const me = { name: cleanName(msg.name), avatar: cleanAvatar(msg.avatar) };
  if (!t) {
    const game = msg.make?.game;
    if (typeof game !== 'string' || !GAME_PATTERN.test(game)) return { gone: 'not-found' };
    const tok = token(Math.random);
    const made: Table = {
      id: token(Math.random).slice(0, 10),
      code,
      game,
      phase: 'lobby',
      seats: [{ token: tok, ...me, connected: true, gone: false }, null],
      gameNo: 0,
      moves: [],
      ready: [false, false],
      createdAt: now,
      closeAt: now + TABLE_LIFE_MS,
    };
    return { table: made, seat: 0, token: tok };
  }
  const back = seatOf(t, msg.token);
  if (back >= 0) return { table: withClose(withSeat(t, back, { ...me, connected: true }), now), seat: back, token: msg.token as string };
  if (t.seats[0].gone && !t.seats[1]) return { gone: 'not-found' };
  if (t.seats[1]) return { gone: 'started' };
  const tok = token(Math.random);
  const seats: Table['seats'] = [t.seats[0], { token: tok, ...me, connected: true, gone: false }];
  return { table: withClose({ ...t, seats, phase: 'playing', gameNo: 1 }, now), seat: 1, token: tok };
}

/** Add the next move, for your own seat or for the other one while they're away. */
export function move(t: Table, tok: string, msg: MoveMsg): Table {
  const me = seatOf(t, tok);
  if (me < 0 || t.phase !== 'playing' || msg.gameNo !== t.gameNo || msg.n !== t.moves.length || t.moves.length >= MAX_MOVES) return t;
  if (msg.seat !== 0 && msg.seat !== 1) return t;
  if (!Number.isInteger(msg.m) || msg.m < 0 || msg.m > MAX_MOVE) return t;
  if (msg.seat !== me && t.seats[msg.seat]?.connected) return t;
  return { ...t, moves: [...t.moves, { seat: msg.seat, m: msg.m }] };
}

/** Tap Play again. The next game starts when both have. */
export function again(t: Table, tok: string, gameNo: number): Table {
  const me = seatOf(t, tok);
  if (me < 0 || t.phase !== 'playing' || gameNo !== t.gameNo || t.ready[me] || t.seats.some((s) => !s || s.gone)) return t;
  const ready: Table['ready'] = me === 0 ? [true, t.ready[1]] : [t.ready[0], true];
  return ready[0] && ready[1] ? { ...t, gameNo: t.gameNo + 1, moves: [], ready: [false, false] } : { ...t, ready };
}

/** The phone went away (locked, lost signal): the seat stays theirs. */
export function disconnect(t: Table, tok: string, now: number): Table {
  const me = seatOf(t, tok);
  return me < 0 || !t.seats[me]?.connected ? t : withClose(withSeat(t, me, { connected: false }), now);
}

/** Left for good. The other phone's bot finishes the game. */
export function leave(t: Table, tok: string, now: number): Table {
  const me = seatOf(t, tok);
  return me < 0 ? t : withClose({ ...withSeat(t, me, { token: '', connected: false, gone: true }), ready: [false, false] }, now);
}

/** The table as one seat is told about it (never the other seat's token). */
export function tableView(t: Table, seat: 0 | 1): TableMsg {
  const show = (s: Seat) => ({ name: s.name, avatar: s.avatar, connected: s.connected, gone: s.gone });
  const [a, b] = t.seats;
  return { t: 'table', id: t.id, code: t.code, you: seat, token: t.seats[seat]?.token ?? '', game: t.game, phase: t.phase, gameNo: t.gameNo, seats: [show(a), b && show(b)], moves: t.moves, ready: t.ready };
}
