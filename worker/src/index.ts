// Plushie Blast sync server: a Cloudflare Worker with one Durable Object per family code.
//
//   GET    /v1/family/:code   → 200 {version, doc} | 404 | 410 (syncing was stopped)
//   PUT    /v1/family/:code   {base, doc} → 200 {version} | 409 {version, doc} (someone uploaded first)
//   DELETE /v1/family/:code   → 204 (Stop syncing: deletes the data, other devices stop too)
//   GET|PUT|DELETE /v1/family/:code/quack  → the same, for Quack!'s own document in that family
//   GET|POST|PUT|DELETE /v1/family/:code/rooms  → the family's open Quack! rooms (see rooms.ts)
//   GET  /v1/family/:code/room/:room (WebSocket) → one Quack! Play together room (quack/room.ts)
//   GET|POST|PUT|DELETE /v1/family/:code/tables → its open board-game tables (the same list, rooms.ts)
//   GET  /v1/family/:code/table/:room (WebSocket) → one board-game table, 2–4 seats (quack/table.ts)
//
//   GET    /v1/group/:code?since=N    → the group: crew, this week's and last week's totals, new chat
//   PUT    /v1/group/:code            → make it {name, timeZone, perMember, ownerToken}
//   DELETE /v1/group/:code            → end it {ownerToken}
//   POST   /v1/group/:code/join | leave | tally | chat | settings   (see group.ts)
//
// Deploy: see worker/README.md.
import { CODE_PATTERN, handleFamily, type Reply, type Storage } from './family';
import { handleGroup } from './group';
import { act, again, disconnect, due, hello, leave, nextAlarm, peopleIn, sit, start, type Room } from './quack/room';
import type { ClientMsg, ServerMsg } from './quack/shared/room-protocol';
import * as tables from './quack/table';
import type { TableClientMsg, TableServerMsg } from './quack/shared/table-protocol';
import { viewFor } from './quack/view';
import { handleRooms, type ListName } from './rooms';
import { route } from './route';

// Just the parts of the Workers runtime used here (no extra type package needed).
interface DurableObjectState {
  storage: Storage;
}
interface DurableObjectStub {
  fetch(request: Request): Promise<Response>;
}
interface DurableObjectNamespace {
  idFromName(name: string): unknown;
  get(id: unknown): DurableObjectStub;
}
interface Env {
  FAMILY: DurableObjectNamespace;
  GROUP: DurableObjectNamespace;
  ROOM: DurableObjectNamespace;
  TABLE: DurableObjectNamespace;
}

// The WebSocket parts of the runtime used by the room (hibernatable sockets + alarms).
interface Socket {
  send(message: string): void;
  close(code?: number, reason?: string): void;
  serializeAttachment(value: unknown): void;
  deserializeAttachment(): unknown;
}
interface RoomState {
  storage: Storage & {
    setAlarm(at: number): Promise<void>;
    deleteAlarm(): Promise<void>;
    deleteAll(): Promise<void>;
  };
  acceptWebSocket(ws: Socket): void;
  getWebSockets(): Socket[];
}
declare const WebSocketPair: { new (): { 0: Socket; 1: Socket } };

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, PUT, POST, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Max-Age': '86400',
};

function respond(reply: Reply): Response {
  const headers = { ...CORS, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };
  return new Response(reply.body === undefined ? null : JSON.stringify(reply.body), { status: reply.status, headers });
}

async function readBody(request: Request): Promise<unknown> {
  if (request.method === 'GET') return undefined;
  const text = await request.text();
  if (text.length > 300 * 1024) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
    const url = new URL(request.url);
    const r = route(url.pathname);
    if (!r) return respond({ status: 404, body: { error: 'no-route' } });
    const code = r.code;
    if (!CODE_PATTERN.test(code)) return respond({ status: 400, body: { error: 'bad-code' } });
    if (r.kind === 'room' || r.kind === 'table') {
      if (request.headers.get('Upgrade') !== 'websocket') return respond({ status: 426, body: { error: 'websocket-only' } });
      const ns = r.kind === 'room' ? env.ROOM : env.TABLE;
      return ns.get(ns.idFromName(`${code}:${r.room}`)).fetch(request);
    }
    const ns = r.kind === 'family' ? env.FAMILY : env.GROUP;
    // The object's reply already carries the CORS headers (adding them again would send two).
    return ns.get(ns.idFromName(code)).fetch(request);
  },
};

/** One family's document. Durable Objects handle one request at a time, so the version check is safe. */
export class FamilyObject {
  constructor(private state: DurableObjectState) {}

  async fetch(request: Request): Promise<Response> {
    const body = await readBody(request);
    const url = new URL(request.url);
    const list = /\/(rooms|tables)$/.exec(url.pathname)?.[1] as ListName | undefined;
    if (list) {
      return respond(await handleRooms(this.state.storage, request.method, body, new Date(), { room: url.searchParams.get('room') ?? undefined }, Math.random, list));
    }
    const key = url.pathname.endsWith('/quack') ? 'quack' : 'family';
    return respond(await handleFamily(this.state.storage, request.method, body, new Date(), key));
  }
}

/** One group's crew, weekly tallies and chat. */
export class GroupObject {
  constructor(private state: DurableObjectState) {}

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const action = /\/(join|leave|tally|chat|settings)$/.exec(url.pathname)?.[1] ?? '';
    const since = Number(url.searchParams.get('since') ?? 0) || 0;
    const body = await readBody(request);
    return respond(await handleGroup(this.state.storage, request.method, action, body, new Date(), since));
  }
}

/** What a room's socket remembers across hibernation. */
interface Attachment {
  family: string;
  code: string;
  token: string | null;
}

/** Accept a phone's WebSocket; it says hello next. */
function openSocket(state: RoomState, request: Request): Response {
  const m = /^\/v1\/family\/([^/]+)\/(?:room|table)\/([^/]+)$/.exec(new URL(request.url).pathname);
  if (!m || request.headers.get('Upgrade') !== 'websocket') return respond({ status: 426, body: { error: 'websocket-only' } });
  const pair = new WebSocketPair();
  const att: Attachment = { family: decodeURIComponent(m[1]).toLowerCase(), code: decodeURIComponent(m[2]).toLowerCase(), token: null };
  state.acceptWebSocket(pair[1]);
  pair[1].serializeAttachment(att);
  return new Response(null, { status: 101, webSocket: pair[0] } as ResponseInit);
}

function sendTo(ws: Socket, msg: unknown): void {
  try {
    ws.send(JSON.stringify(msg));
  } catch {
    // the socket is already gone
  }
}

/** Tell the family's list who is in a room, or that it closed. */
async function reportTo(env: Env, list: ListName, family: string, method: 'PUT' | 'DELETE', body: unknown, code?: string): Promise<void> {
  try {
    const stub = env.FAMILY.get(env.FAMILY.idFromName(family));
    const q = code ? `?room=${encodeURIComponent(code)}` : '';
    await stub.fetch(
      new Request(`https://family/v1/family/${encodeURIComponent(family)}/${list}${q}`, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
      }),
    );
  } catch {
    // The list is only a convenience; a missed report ages out after 3 hours.
  }
}

/**
 * One Quack! Play together room: the game runs here (quack/room.ts); phones hold WebSockets.
 * Sockets hibernate between messages, so the room is stored after every change, and timers
 * (bots, the 10-second turn, the clock, closing) are alarms.
 */
export class RoomObject {
  constructor(
    private state: RoomState,
    private env: Env,
  ) {}

  async fetch(request: Request): Promise<Response> {
    return openSocket(this.state, request);
  }

  async webSocketMessage(ws: Socket, data: string | ArrayBuffer): Promise<void> {
    if (typeof data !== 'string' || data.length > 4096) return;
    let msg: ClientMsg;
    try {
      msg = JSON.parse(data);
    } catch {
      return;
    }
    if (!msg || typeof msg !== 'object') return;
    const att = ws.deserializeAttachment() as Attachment;
    const before = await this.load();
    const now = Date.now();
    if (msg.t === 'hello') {
      const r = hello(before, msg, att.code, now, Math.random);
      if ('gone' in r) {
        this.send(ws, { t: 'gone', why: r.gone });
        ws.close(1000, r.gone);
        return;
      }
      // An older socket for the same seat (a phone that reconnected) is closed quietly.
      for (const other of this.state.getWebSockets()) {
        if (other !== ws && (other.deserializeAttachment() as Attachment).token === r.token) {
          other.serializeAttachment({ ...att, token: null });
          other.close(1000, 'replaced');
        }
      }
      ws.serializeAttachment({ ...att, token: r.token });
      await this.commit(before, r.room, [], att.family);
      return;
    }
    if (!before || !att.token) return;
    const tok = att.token;
    let room: Room = before;
    let events: Parameters<typeof viewFor>[2] = [];
    if (msg.t === 'sit') room = sit(before, tok, Number(msg.seat));
    else if (msg.t === 'start') ({ room, events } = start(before, tok, now, Math.random));
    else if (msg.t === 'again') ({ room, events } = again(before, tok, now, Math.random));
    else if (msg.t === 'act') ({ room, events } = act(before, tok, msg.action, now, Math.random));
    else if (msg.t === 'leave') {
      room = leave(before, tok, now);
      ws.serializeAttachment({ ...att, token: null });
      ws.close(1000, 'left');
    }
    if (room !== before) await this.commit(before, room, events, att.family);
  }

  async webSocketClose(ws: Socket): Promise<void> {
    await this.dropped(ws);
  }

  async webSocketError(ws: Socket): Promise<void> {
    await this.dropped(ws);
  }

  async alarm(): Promise<void> {
    const room = await this.load();
    if (!room) return;
    const family = (await this.state.storage.get<string>('family')) ?? '';
    const step = due(room, Date.now(), Math.random);
    if ('closed' in step) return this.closeRoom(room, family);
    await this.commit(room, step.room, step.events, family);
  }

  private async dropped(ws: Socket): Promise<void> {
    const att = ws.deserializeAttachment() as Attachment | null;
    if (!att?.token) return;
    const stillHere = this.state.getWebSockets().some((o) => o !== ws && (o.deserializeAttachment() as Attachment).token === att.token);
    if (stillHere) return;
    const room = await this.load();
    if (!room) return;
    const next = disconnect(room, att.token, Date.now());
    if (next !== room) await this.commit(room, next, [], att.family);
  }

  private async load(): Promise<Room | null> {
    return (await this.state.storage.get<Room>('room')) ?? null;
  }

  private send(ws: Socket, msg: ServerMsg): void {
    sendTo(ws, msg);
  }

  /** Store the room, send everyone their view, set the next alarm, and update the family's list. */
  private async commit(before: Room | null, room: Room, events: Parameters<typeof viewFor>[2], family: string): Promise<void> {
    const now = Date.now();
    await this.state.storage.put('room', room);
    if (!before && family) await this.state.storage.put('family', family);
    for (const ws of this.state.getWebSockets()) {
      const tok = (ws.deserializeAttachment() as Attachment).token;
      const seat = tok ? room.seats.findIndex((s) => s !== null && s.token === tok) : -1;
      if (seat >= 0) this.send(ws, viewFor(room, seat, events, now));
    }
    const at = nextAlarm(room);
    if (at === null) await this.state.storage.deleteAlarm();
    else await this.state.storage.setAlarm(Math.max(at, now + 50));
    if (family && (!before || peopleIn(before) !== peopleIn(room) || before.phase !== room.phase)) {
      await this.report(family, 'PUT', { room: room.code, humans: peopleIn(room), phase: room.phase });
    }
  }

  private async closeRoom(room: Room, family: string): Promise<void> {
    for (const ws of this.state.getWebSockets()) {
      this.send(ws, { t: 'gone', why: 'closed' });
      ws.serializeAttachment({ ...(ws.deserializeAttachment() as Attachment), token: null });
      ws.close(1000, 'closed');
    }
    await this.state.storage.deleteAlarm();
    await this.state.storage.deleteAll();
    if (family) await this.report(family, 'DELETE', undefined, room.code);
  }

  private report(family: string, method: 'PUT' | 'DELETE', body: unknown, code?: string): Promise<void> {
    return reportTo(this.env, 'rooms', family, method, body, code);
  }
}

/**
 * One board-game table, 2–4 seats (quack/table.ts). It only keeps seats and moves and passes them on; the only
 * alarm is the one that closes it.
 */
export class TableObject {
  constructor(
    private state: RoomState,
    private env: Env,
  ) {}

  async fetch(request: Request): Promise<Response> {
    return openSocket(this.state, request);
  }

  async webSocketMessage(ws: Socket, data: string | ArrayBuffer): Promise<void> {
    if (typeof data !== 'string' || data.length > 1024) return;
    let msg: TableClientMsg;
    try {
      msg = JSON.parse(data);
    } catch {
      return;
    }
    if (!msg || typeof msg !== 'object') return;
    const att = ws.deserializeAttachment() as Attachment;
    const before = await this.load();
    const now = Date.now();
    if (msg.t === 'hello') {
      const r = tables.hello(before, msg, att.code, now);
      if ('gone' in r) {
        this.send(ws, { t: 'gone', why: r.gone });
        ws.close(1000, r.gone);
        return;
      }
      for (const other of this.state.getWebSockets()) {
        if (other !== ws && (other.deserializeAttachment() as Attachment).token === r.token) {
          other.serializeAttachment({ ...att, token: null });
          other.close(1000, 'replaced');
        }
      }
      ws.serializeAttachment({ ...att, token: r.token });
      await this.commit(before, r.table, att.family);
      return;
    }
    if (!before || !att.token) return;
    let table = before;
    if (msg.t === 'move') table = tables.move(before, att.token, msg);
    else if (msg.t === 'again') table = tables.again(before, att.token, msg.gameNo);
    else if (msg.t === 'start') table = tables.start(before, att.token);
    else if (msg.t === 'leave') {
      table = tables.leave(before, att.token, now);
      ws.serializeAttachment({ ...att, token: null });
      ws.close(1000, 'left');
    }
    if (table !== before) await this.commit(before, table, att.family);
  }

  async webSocketClose(ws: Socket): Promise<void> {
    await this.dropped(ws);
  }

  async webSocketError(ws: Socket): Promise<void> {
    await this.dropped(ws);
  }

  async alarm(): Promise<void> {
    const table = await this.load();
    if (!table) return;
    if (Date.now() < table.closeAt) return this.state.storage.setAlarm(table.closeAt);
    for (const ws of this.state.getWebSockets()) {
      this.send(ws, { t: 'gone', why: 'closed' });
      ws.serializeAttachment({ ...(ws.deserializeAttachment() as Attachment), token: null });
      ws.close(1000, 'closed');
    }
    const family = await this.state.storage.get<string>('family');
    await this.state.storage.deleteAlarm();
    await this.state.storage.deleteAll();
    if (family) await reportTo(this.env, 'tables', family, 'DELETE', undefined, table.code);
  }

  private async dropped(ws: Socket): Promise<void> {
    const att = ws.deserializeAttachment() as Attachment | null;
    if (!att?.token) return;
    if (this.state.getWebSockets().some((o) => o !== ws && (o.deserializeAttachment() as Attachment).token === att.token)) return;
    const table = await this.load();
    if (!table) return;
    const next = tables.disconnect(table, att.token, Date.now());
    if (next !== table) await this.commit(table, next, att.family);
  }

  private async load(): Promise<tables.Table | null> {
    return (await this.state.storage.get<tables.Table>('table')) ?? null;
  }

  private send(ws: Socket, msg: TableServerMsg): void {
    sendTo(ws, msg);
  }

  /** Store the table, send it to every phone at it, and keep the closing alarm and the family's list right. */
  private async commit(before: tables.Table | null, table: tables.Table, family: string): Promise<void> {
    await this.state.storage.put('table', table);
    if (!before) await this.state.storage.put('family', family);
    for (const ws of this.state.getWebSockets()) {
      const tok = (ws.deserializeAttachment() as Attachment).token;
      const seat = tok ? table.seats.findIndex((s) => s?.token === tok) : -1;
      if (seat >= 0) this.send(ws, tables.tableView(table, seat));
    }
    if (before?.closeAt !== table.closeAt) await this.state.storage.setAlarm(Math.max(table.closeAt, Date.now() + 50));
    if (!before || tables.peopleAt(before) !== tables.peopleAt(table) || before.phase !== table.phase) {
      await reportTo(this.env, 'tables', family, 'PUT', { room: table.code, humans: tables.peopleAt(table), phase: table.phase });
    }
  }
}
