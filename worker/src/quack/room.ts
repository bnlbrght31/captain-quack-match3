// One Quack! Play together room, as plain data and pure functions (the Durable Object in
// room-object.ts stores it, feeds it messages and alarms, and sends out views).
//
// The game itself is Quack!'s own engine (shared/, copied from the app). The room adds the people:
// seats, the maker, bots for empty or abandoned seats, the 10-second turn, the 3:00 clock, the
// Quack! window, and when to close. Every function returns a new room; nothing is changed in place.
import { chooseAction, willQuack, type Brain } from './shared/ai';
import { COLORS, FRIEND_NAMES, FRIENDS, type FriendId } from './shared/cards';
import {
  DEAL_MS,
  GAME_CLOCK_MS,
  IllegalAction,
  QUACK_GRACE_MS,
  TURN_MS,
  apply,
  newGame,
  partnerOf,
  teamPoints,
  type Action,
  type Difficulty,
  type GameEvent,
  type GameState,
} from './shared/game';
import { SEATLESS_TYPES, withSeat, type ClientMsg, type Phase, type SeatlessAction } from './shared/room-protocol';

export interface Seat {
  /** Secret that proves a phone owns this seat ('' for bots). */
  token: string;
  name: string;
  avatar: FriendId;
  playerId: string;
  bot: boolean;
  connected: boolean;
}

export interface Room {
  id: string;
  code: string;
  level: Difficulty;
  /** Seat of the person who can start the game. */
  maker: number;
  phase: Phase;
  seats: (Seat | null)[];
  gameNo: number;
  game: GameState | null;
  /** Absolute times (ms). */
  createdAt: number;
  clockEnd: number | null;
  turnDeadline: number | null;
  botAt: number | null;
  quackAt: number | null;
  closeAt: number | null;
  /** team = the winning team (seat % 2); points = [team 0, team 1]. */
  result: { team: 0 | 1; points: [number, number]; byClock: boolean } | null;
}

type Rand = () => number;
type Hello = Extract<ClientMsg, { t: 'hello' }>;
export type Step = { room: Room; events: GameEvent[] };

export const CLOSE_EMPTY_MS = 2 * 60_000;
export const CLOSE_DONE_MS = 10 * 60_000;
export const MAX_LIFE_MS = 3 * 60 * 60_000;
/** Extra time for a phone's message to arrive. */
export const NET_MS = 500;
/** How long a bot "thinks" after the animations. */
const BOT_MS = 800;
/** A seat nobody is holding (away or left) moves this soon. */
const AWAY_MS = 1000;

const MAX_NAME = 24;

/** Roughly how long phones spend animating these events, so timers start after the show. */
export function showTime(events: GameEvent[]): number {
  let ms = 0;
  for (const e of events) {
    if (e.type === 'play') ms += e.card.color === null ? 1000 : 300;
    else if (e.type === 'draw') ms += e.count > 0 ? 400 : 0;
    else if (e.type === 'skip') ms += 800;
    else if (e.type === 'reverse') ms += 700;
    else if (e.type === 'challenge') ms += 2000;
    else if (e.type === 'caught') ms += 1300;
    else if (e.type === 'reshuffle') ms += 600;
    else if (e.type === 'timeUp') ms += 2400;
  }
  return ms;
}

/** A seat token: unguessable where the runtime has crypto (Workers do), else from `rand` (tests). */
export function token(rand: Rand): string {
  const c = (globalThis as { crypto?: { getRandomValues?(a: Uint8Array): Uint8Array } }).crypto;
  if (c?.getRandomValues) return Array.from(c.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
  return Array.from({ length: 24 }, () => Math.floor(rand() * 36).toString(36)).join('');
}
const seatOf = (room: Room, tok: string | undefined) => (tok ? room.seats.findIndex((s) => s !== null && s.token === tok) : -1);
const humans = (room: Room) => room.seats.filter((s): s is Seat => s !== null && !s.bot);
const isHeld = (s: Seat | null) => s !== null && !s.bot && s.connected;
export const cleanName = (n: unknown) => (typeof n === 'string' ? n.trim().slice(0, MAX_NAME) : '') || 'Player';
export const cleanAvatar = (a: unknown): FriendId => (FRIENDS.includes(a as FriendId) ? (a as FriendId) : 'captain');

/** When the room should close: soon after the last person goes, and never past its lifetime. */
function withClose(room: Room, now: number): Room {
  let closeAt = room.closeAt;
  if (room.seats.some(isHeld)) closeAt = null;
  else if (closeAt === null) closeAt = now + (room.phase === 'done' ? CLOSE_DONE_MS : CLOSE_EMPTY_MS);
  return { ...room, closeAt };
}

/** A person joining (or making the room, or coming back with their token). */
export function hello(room: Room | null, msg: Hello, code: string, now: number, rand: Rand): { room: Room; seat: number; token: string } | { gone: 'not-found' | 'full' | 'started' } {
  const me = { name: cleanName(msg.name), avatar: cleanAvatar(msg.avatar), playerId: String(msg.playerId ?? '').slice(0, 80) };
  if (!room) {
    if (!msg.make) return { gone: 'not-found' };
    const level: Difficulty = ['easy', 'medium', 'hard'].includes(msg.make.level) ? msg.make.level : 'easy';
    const tok = token(rand);
    const made: Room = {
      id: token(rand).slice(0, 10),
      code,
      level,
      maker: 0,
      phase: 'lobby',
      seats: [{ token: tok, ...me, bot: false, connected: true }, null, null, null],
      gameNo: 0,
      game: null,
      createdAt: now,
      clockEnd: null,
      turnDeadline: null,
      botAt: null,
      quackAt: null,
      closeAt: null,
      result: null,
    };
    return { room: made, seat: 0, token: tok };
  }
  const back = seatOf(room, msg.token);
  if (back >= 0) {
    const seats = room.seats.map((s, i) => (i === back && s ? { ...s, ...me, connected: true } : s));
    let next: Room = { ...room, seats };
    // Back on your own turn: the bot stands down and you get your 10 seconds.
    if (room.phase === 'playing' && room.game?.turn === back && room.game.unquacked === null && room.botAt !== null) {
      next = { ...next, botAt: null, turnDeadline: now + TURN_MS + NET_MS };
    }
    return { room: withClose(next, now), seat: back, token: msg.token as string };
  }
  if (room.phase !== 'lobby') return { gone: 'started' };
  const open = room.seats.findIndex((s) => s === null);
  if (open < 0) return { gone: 'full' };
  const tok = token(rand);
  const seats = room.seats.map((s, i) => (i === open ? { token: tok, ...me, bot: false, connected: true } : s));
  return { room: withClose({ ...room, seats }, now), seat: open, token: tok };
}

/** Move to an open seat (lobby only). Teams are by seat: across from each other. */
export function sit(room: Room, tok: string, seat: number): Room {
  const from = seatOf(room, tok);
  if (room.phase !== 'lobby' || from < 0 || !Number.isInteger(seat) || seat < 0 || seat > 3 || room.seats[seat] !== null) return room;
  const seats = [...room.seats];
  seats[seat] = seats[from];
  seats[from] = null;
  return { ...room, seats, maker: room.maker === from ? seat : room.maker };
}

/** A new game for the seats as they are (empty seats get bots). */
function deal(room: Room, now: number, rand: Rand): Step {
  const used = new Set(humans(room).map((s) => s.avatar));
  const free = FRIENDS.filter((f) => !used.has(f)).sort(() => rand() - 0.5);
  const seats = room.seats.map((s) => {
    if (s) return s;
    const avatar = free.shift() ?? 'captain';
    return { token: '', name: FRIEND_NAMES[avatar], avatar, playerId: '', bot: true, connected: false };
  });
  const game = newGame(Math.floor(rand() * 2 ** 31));
  const next: Room = { ...room, seats, game, phase: 'playing', gameNo: room.gameNo + 1, result: null, clockEnd: now + DEAL_MS + GAME_CLOCK_MS, closeAt: null };
  // Every phone shows the shuffle and deal first; the clocks start when it's done.
  return { room: withClose(schedule(next, now + DEAL_MS, [], rand), now), events: [] };
}

export function start(room: Room, tok: string, now: number, rand: Rand): Step {
  if (room.phase !== 'lobby' || seatOf(room, tok) !== room.maker || humans(room).length < 2) return { room, events: [] };
  return deal(room, now, rand);
}

export function again(room: Room, tok: string, now: number, rand: Rand): Step {
  if (room.phase !== 'done' || seatOf(room, tok) !== room.maker) return { room, events: [] };
  return deal(room, now, rand);
}

/** Set the next timer: the Quack! window, a person's 10 seconds, or a bot's move. */
function schedule(room: Room, now: number, events: GameEvent[], rand: Rand): Room {
  const g = room.game as GameState;
  const lag = showTime(events);
  const next: Room = { ...room, turnDeadline: null, botAt: null, quackAt: null };
  if (g.unquacked !== null) {
    const held = isHeld(room.seats[g.unquacked]);
    next.quackAt = now + lag + (held ? QUACK_GRACE_MS[room.level] + NET_MS : 700);
  } else if (isHeld(room.seats[g.turn])) {
    next.turnDeadline = now + lag + TURN_MS + NET_MS;
  } else {
    next.botAt = now + lag + (room.seats[g.turn]?.bot ? BOT_MS + Math.floor(rand() * 400) : AWAY_MS);
  }
  return next;
}

function finish(room: Room, byClock: boolean, now: number): Room {
  const g = room.game as GameState;
  const done: Room = {
    ...room,
    phase: 'done',
    result: { team: (g.winner ?? 0) as 0 | 1, points: teamPoints(g), byClock },
    clockEnd: null,
    turnDeadline: null,
    botAt: null,
    quackAt: null,
    closeAt: null,
  };
  return withClose(done, now);
}

/** Apply an engine action and move the room on. Illegal actions change nothing. */
function play(room: Room, actions: Action[], now: number, rand: Rand): Step {
  let g = room.game as GameState;
  const events: GameEvent[] = [];
  try {
    for (const a of actions) {
      const r = apply(g, a);
      g = r.state;
      events.push(...r.events);
    }
  } catch (e) {
    if (e instanceof IllegalAction) return { room, events: [] };
    throw e;
  }
  const next = { ...room, game: g };
  if (g.winner !== null) return { room: finish(next, events.some((e) => e.type === 'timeUp'), now), events };
  return { room: schedule(next, now, events, rand), events };
}

/** A tap from a phone. Only Quack! may come out of turn (the engine checks the rest). */
export function act(room: Room, tok: string, a: SeatlessAction, now: number, rand: Rand = Math.random): Step {
  const seat = seatOf(room, tok);
  const g = room.game;
  if (room.phase !== 'playing' || !g || seat < 0 || !a || !SEATLESS_TYPES.includes(a.type)) return { room, events: [] };
  if (a.type !== 'quack' && (g.unquacked !== null || g.turn !== seat)) return { room, events: [] };
  if (a.type === 'play' && a.color !== undefined && !COLORS.includes(a.color)) return { room, events: [] };
  const step = play(room, [withSeat(a, seat)], now, rand);
  // Calling Quack! early doesn't restart anyone's timer (answering a missed one does move things on).
  if (a.type === 'quack' && step.room !== room && g.unquacked !== seat) {
    return { room: { ...step.room, turnDeadline: room.turnDeadline, botAt: room.botAt, quackAt: room.quackAt }, events: step.events };
  }
  return step;
}

function brainForSeat(room: Room, seat: number): Brain {
  // A bot partnering a person plays the kind teammate; otherwise it plays at the room's level.
  const partner = room.seats[partnerOf(seat)];
  return partner && !partner.bot ? 'partner' : room.level;
}

/** Whatever is due by `now`, one thing at a time (the caller sets the next alarm). */
export function due(room: Room, now: number, rand: Rand): Step | { closed: true } {
  if ((room.closeAt !== null && now >= room.closeAt) || now >= room.createdAt + MAX_LIFE_MS) return { closed: true };
  const g = room.game;
  if (room.phase !== 'playing' || !g) return { room, events: [] };
  if (room.clockEnd !== null && now >= room.clockEnd) return play(room, [{ type: 'timeUp' }], now, rand);
  if (room.quackAt !== null && now >= room.quackAt) return play(room, [{ type: 'catch' }], now, rand);
  if (room.turnDeadline !== null && now >= room.turnDeadline) return play(room, [{ type: 'timeout', seat: g.turn }], now, rand);
  if (room.botAt !== null && now >= room.botAt) {
    const seat = g.turn;
    const brain = brainForSeat(room, seat);
    const action = chooseAction(g, seat, brain, rand);
    const quack = action.type === 'play' && g.hands[seat].length === 2 && willQuack(brain, rand);
    return play(room, quack ? [{ type: 'quack', seat }, action] : [action], now, rand);
  }
  return { room, events: [] };
}

export function disconnect(room: Room, tok: string, now: number): Room {
  const seat = seatOf(room, tok);
  if (seat < 0) return room;
  const seats = room.seats.map((s, i) => (i === seat && s ? { ...s, connected: false } : s));
  let next: Room = { ...room, seats };
  const g = room.game;
  if (room.phase === 'playing' && g) {
    if (g.unquacked === seat && room.quackAt !== null) next.quackAt = Math.min(room.quackAt, now + 700);
    else if (g.turn === seat && room.turnDeadline !== null) next = { ...next, turnDeadline: null, botAt: now + AWAY_MS };
  }
  return withClose(next, now);
}

/** Leaving for good: in the lobby the seat empties; in a game a bot takes it over. */
export function leave(room: Room, tok: string, now: number): Room {
  const seat = seatOf(room, tok);
  if (seat < 0) return room;
  let next: Room;
  if (room.phase === 'lobby') {
    const seats = room.seats.map((s, i) => (i === seat ? null : s));
    next = { ...room, seats };
  } else {
    const seats = room.seats.map((s, i) => (i === seat && s ? { ...s, token: '', bot: true, connected: false } : s));
    next = disconnect({ ...room, seats: room.seats }, tok, now);
    next = { ...next, seats };
  }
  if (next.maker === seat) {
    const heir = next.seats.findIndex((s) => s !== null && !s.bot);
    next.maker = heir >= 0 ? heir : seat;
    if (heir < 0) next.closeAt = now;
  }
  return withClose(next, now);
}

/** When the room next needs waking, or null if never. */
export function nextAlarm(room: Room): number | null {
  const times = [room.closeAt, room.createdAt + MAX_LIFE_MS];
  if (room.phase === 'playing') times.push(room.clockEnd, room.turnDeadline, room.botAt, room.quackAt);
  const real = times.filter((t): t is number => t !== null);
  return real.length ? Math.min(...real) : null;
}

/** People in the room right now, for the family's room list. */
export const peopleIn = (room: Room) => humans(room).filter((s) => s.connected).length;
