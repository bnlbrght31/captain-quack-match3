// Which object and action a request path names. Kept apart from index.ts so it can be unit-tested.
//
//   /v1/family/:code          Plushie Blast's family save
//   /v1/family/:code/quack    Quack!'s family save (same family object, its own document)
//   /v1/family/:code/rooms    Quack!'s open Play together rooms (list, make)
//   /v1/family/:code/room/:r  one Quack! room (a WebSocket)
//   /v1/group/:code[/action]  a Titanic crew (join | leave | tally | chat | settings)
import { ROOM_CODE_PATTERN } from './quack/shared/room-protocol';

export interface Route {
  kind: 'family' | 'group' | 'room';
  code: string;
  action: string;
  /** The room code, for kind 'room'. */
  room?: string;
}

const FAMILY_ACTIONS = ['', 'quack', 'rooms'];
const GROUP_ACTIONS = ['', 'join', 'leave', 'tally', 'chat', 'settings'];

export function route(pathname: string): Route | null {
  const r = /^\/v1\/family\/([^/]+)\/room\/([^/]+)$/.exec(pathname);
  if (r) {
    const room = decodeURIComponent(r[2]).toLowerCase();
    return ROOM_CODE_PATTERN.test(room) ? { kind: 'room', code: decodeURIComponent(r[1]).toLowerCase(), action: '', room } : null;
  }
  const m = /^\/v1\/(family|group)\/([^/]+)(?:\/([a-z]+))?$/.exec(pathname);
  if (!m) return null;
  const kind = m[1] as Route['kind'];
  const action = m[3] ?? '';
  if (!(kind === 'family' ? FAMILY_ACTIONS : GROUP_ACTIONS).includes(action)) return null;
  return { kind, code: decodeURIComponent(m[2]).toLowerCase(), action };
}
