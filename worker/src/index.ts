// Plushie Blast sync server: a Cloudflare Worker with one Durable Object per family code.
//
//   GET    /v1/family/:code   → 200 {version, doc} | 404 | 410 (syncing was stopped)
//   PUT    /v1/family/:code   {base, doc} → 200 {version} | 409 {version, doc} (someone uploaded first)
//   DELETE /v1/family/:code   → 204 (Stop syncing: deletes the data, other devices stop too)
//   GET|PUT|DELETE /v1/family/:code/quack  → the same, for Quack!'s own document in that family
//
//   GET    /v1/group/:code?since=N    → the group: crew, this week's and last week's totals, new chat
//   PUT    /v1/group/:code            → make it {name, timeZone, perMember, ownerToken}
//   DELETE /v1/group/:code            → end it {ownerToken}
//   POST   /v1/group/:code/join | leave | tally | chat | settings   (see group.ts)
//
// Deploy: see worker/README.md.
import { CODE_PATTERN, handleFamily, type Reply, type Storage } from './family';
import { handleGroup } from './group';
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
}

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
    const key = new URL(request.url).pathname.endsWith('/quack') ? 'quack' : 'family';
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
