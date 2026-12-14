// What one seat's phone is sent: the room's people, and the game turned so that seat is 0 (you)
// and 2 (your teammate), with nothing it shouldn't see — opponents' cards are blanks (only the
// count shows), the deck is empty, only the top of the pile is sent, and the Draw 4 "had the
// color" answer stays secret until someone challenges.
import type { Card } from './shared/cards';
import { TURN_MS, type GameEvent, type GameState } from './shared/game';
import type { RoomMsg, SeatView } from './shared/room-protocol';
import { NET_MS, showTime, type Room } from './room';

const turn = (seat: number, me: number) => (seat - me + 4) % 4;
const team = (t: number, me: number) => ((t + me) % 2) as 0 | 1;

function blank(n: number, seat: number): Card[] {
  return Array.from({ length: n }, (_, i) => ({ id: -1 - seat * 1000 - i, color: null, kind: 'num' as const, value: 0 }));
}

export function gameFor(g: GameState, me: number): GameState {
  const hands = [0, 1, 2, 3].map((local) => {
    const abs = (local + me) % 4;
    return local % 2 === 0 ? g.hands[abs] : blank(g.hands[abs].length, local);
  });
  const quacked = [0, 1, 2, 3].map((local) => g.quacked[(local + me) % 4]);
  return {
    hands,
    deck: [],
    discard: g.discard.slice(-1),
    color: g.color,
    turn: turn(g.turn, me),
    dir: g.dir,
    pending: g.pending,
    pendingKind: g.pendingKind,
    lastWild4: g.lastWild4 ? { seat: turn(g.lastWild4.seat, me), guilty: false, color: g.lastWild4.color } : null,
    drawn: g.turn === me ? g.drawn : null,
    quacked,
    unquacked: g.unquacked === null ? null : turn(g.unquacked, me),
    winner: g.winner === null ? null : team(g.winner, me),
    rngState: 0,
  };
}

export function eventFor(e: GameEvent, me: number): GameEvent {
  switch (e.type) {
    case 'challenge':
      return { ...e, seat: turn(e.seat, me), target: turn(e.target, me) };
    case 'win':
      return { ...e, team: team(e.team, me), seat: turn(e.seat, me) };
    case 'timeUp': {
      const mine = me % 2;
      return { ...e, team: team(e.team, me), points: [e.points[mine], e.points[1 - mine]] };
    }
    case 'reverse':
    case 'reshuffle':
      return e;
    default:
      return { ...e, seat: turn(e.seat, me) };
  }
}

export function viewFor(room: Room, me: number, events: GameEvent[], now: number): RoomMsg {
  const seats: SeatView[] = room.seats.map((s) => (s ? { name: s.name, avatar: s.avatar, bot: s.bot, connected: s.connected } : null));
  const msg: RoomMsg = {
    t: 'room',
    id: room.id,
    code: room.code,
    you: me,
    token: room.seats[me]?.token ?? '',
    maker: room.maker,
    level: room.level,
    phase: room.phase,
    seats,
    gameNo: room.gameNo,
  };
  const g = room.game;
  if (g && room.phase !== 'lobby') {
    const mine = g.turn === me && room.turnDeadline !== null;
    msg.game = {
      view: gameFor(g, me),
      events: events.map((e) => eventFor(e, me)),
      clockLeft: room.clockEnd === null ? 0 : Math.max(0, room.clockEnd - now),
      turnLeft: mine ? Math.max(0, Math.min(TURN_MS, (room.turnDeadline as number) - now - NET_MS - showTime(events))) : null,
    };
  }
  if (room.result) {
    const mine = me % 2;
    msg.result = { team: team(room.result.team, me), points: [room.result.points[mine], room.result.points[1 - mine]], byClock: room.result.byClock };
  }
  return msg;
}
