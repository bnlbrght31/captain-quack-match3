// A table for the board games: 2 seats (Tic-tac-toe, Dots & Boxes, Battleships) or up to 4 (QUACK
// Bingo), and a list of moves. It never knows what a move means. Both phones play the list through the same rules, skipping anything not allowed, so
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
  /** Seat 0 is the maker's; null is empty. As many as `make.seats` asked for. */
  seats: (Seat | null)[];
  gameNo: number;
  moves: TableMove[];
  ready: boolean[];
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
const MIN_SEATS = 2;
const MAX_SEATS = 4;
/** Game ids are the app's business; here they only have to look like one. */
export const GAME_PATTERN = /^[a-z0-9-]{2,20}$/;

type Hello = Extract<TableClientMsg, { t: 'hello' }>;
type MoveMsg = Extract<TableClientMsg, { t: 'move' }>;

const seatCount = (n: unknown): number => (Number.isInteger(n) && (n as number) >= MIN_SEATS && (n as number) <= MAX_SEATS ? (n as number) : MIN_SEATS);
const unready = (t: Table): boolean[] => t.seats.map(() => false);
const play = (t: Table): Table => ({ ...t, phase: 'playing', gameNo: 1, ready: unready(t) });

const seatOf = (t: Table, tok: string | undefined): number => (tok ? t.seats.findIndex((s) => s !== null && !s.gone && s.token === tok) : -1);
export const peopleAt = (t: Table): number => t.seats.filter((s) => s?.connected).length;

function withClose(t: Table, now: number): Table {
  const end = t.createdAt + TABLE_LIFE_MS;
  if (peopleAt(t) > 0) return { ...t, closeAt: end };
  if (t.seats.every((s) => !s || s.gone)) return { ...t, closeAt: now };
  return { ...t, closeAt: Math.min(end, now + (t.phase === 'lobby' ? LOBBY_EMPTY_MS : PLAY_EMPTY_MS)) };
}

const withSeat = (t: Table, i: number, change: Partial<Seat>): Table => ({ ...t, seats: t.seats.map((s, j) => (j === i && s ? { ...s, ...change } : s)) as Table['seats'] });

/** Sit down: make the table, take an empty seat (the last one starts the game), or come back to yours. */
export function hello(t: Table | null, msg: Hello, code: string, now: number): { table: Table; seat: number; token: string } | { gone: 'not-found' | 'started' } {
  const me = { name: cleanName(msg.name), avatar: cleanAvatar(msg.avatar) };
  if (!t) {
    const game = msg.make?.game;
    if (typeof game !== 'string' || !GAME_PATTERN.test(game)) return { gone: 'not-found' };
    const tok = token(Math.random);
    const n = seatCount(msg.make?.seats);
    const made: Table = {
      id: token(Math.random).slice(0, 10),
      code,
      game,
      phase: 'lobby',
      seats: [{ token: tok, ...me, connected: true, gone: false }, ...Array<null>(n - 1).fill(null)],
      gameNo: 0,
      moves: [],
      ready: Array<boolean>(n).fill(false),
      createdAt: now,
      closeAt: now + TABLE_LIFE_MS,
    };
    return { table: made, seat: 0, token: tok };
  }
  const back = seatOf(t, msg.token);
  if (back >= 0) return { table: withClose(withSeat(t, back, { ...me, connected: true }), now), seat: back, token: msg.token as string };
  if (t.phase === 'lobby' && t.seats[0]?.gone) return { gone: 'not-found' };
  const free = t.seats.indexOf(null);
  if (t.phase !== 'lobby' || free < 0) return { gone: 'started' };
  const tok = token(Math.random);
  const seats = t.seats.map((s, i) => (i === free ? { token: tok, ...me, connected: true, gone: false } : s));
  const sat = { ...t, seats };
  return { table: withClose(seats.includes(null) ? sat : play(sat), now), seat: free, token: tok };
}

/** The maker starts a table that isn't full yet, once someone else has sat down. */
export function start(t: Table, tok: string): Table {
  if (seatOf(t, tok) !== 0 || t.phase !== 'lobby' || t.seats.filter((s) => s && !s.gone).length < 2) return t;
  return play(t);
}

/** Add the next move, for your own seat or for one with no phone in it (empty, away or gone). */
export function move(t: Table, tok: string, msg: MoveMsg): Table {
  const me = seatOf(t, tok);
  if (me < 0 || t.phase !== 'playing' || msg.gameNo !== t.gameNo || msg.n !== t.moves.length || t.moves.length >= MAX_MOVES) return t;
  if (!Number.isInteger(msg.seat) || msg.seat < 0 || msg.seat >= t.seats.length) return t;
  if (!Number.isInteger(msg.m) || msg.m < 0 || msg.m > MAX_MOVE) return t;
  if (msg.seat !== me && t.seats[msg.seat]?.connected) return t;
  return { ...t, moves: [...t.moves, { seat: msg.seat, m: msg.m }] };
}

/** Tap Play again. The next game starts when everyone still at the table has (at least 2 of them). */
export function again(t: Table, tok: string, gameNo: number): Table {
  const me = seatOf(t, tok);
  const here = t.seats.flatMap((s, i) => (s && !s.gone ? [i] : []));
  if (me < 0 || t.phase !== 'playing' || gameNo !== t.gameNo || t.ready[me] || here.length < 2) return t;
  const ready = t.ready.map((r, i) => r || i === me);
  return here.every((i) => ready[i]) ? { ...t, gameNo: t.gameNo + 1, moves: [], ready: unready(t) } : { ...t, ready };
}

/** The phone went away (locked, lost signal): the seat stays theirs. */
export function disconnect(t: Table, tok: string, now: number): Table {
  const me = seatOf(t, tok);
  return me < 0 || !t.seats[me]?.connected ? t : withClose(withSeat(t, me, { connected: false }), now);
}

/**
 * Left for good. In a game the seat stays (a bot finishes for them); in the lobby it's freed, unless
 * it's the maker's, which closes the room.
 */
export function leave(t: Table, tok: string, now: number): Table {
  const me = seatOf(t, tok);
  if (me < 0) return t;
  if (t.phase === 'lobby' && me > 0) return withClose({ ...t, seats: t.seats.map((s, i) => (i === me ? null : s)) }, now);
  const left = { ...withSeat(t, me, { token: '', connected: false, gone: true }), ready: unready(t) };
  return t.phase === 'lobby' ? { ...left, closeAt: now } : withClose(left, now);
}

/** The table as one seat is told about it (never another seat's token). */
export function tableView(t: Table, seat: number): TableMsg {
  const show = (s: Seat | null) => s && { name: s.name, avatar: s.avatar, connected: s.connected, gone: s.gone };
  return { t: 'table', id: t.id, code: t.code, you: seat, token: t.seats[seat]?.token ?? '', game: t.game, phase: t.phase, gameNo: t.gameNo, seats: t.seats.map(show), moves: t.moves, ready: t.ready };
}
