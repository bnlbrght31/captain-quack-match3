// Plushie Blast sync server: a Cloudflare Worker with one Durable Object per family code.
//
//   GET    /v1/family/:code   → 200 {version, doc} | 404 | 410 (syncing was stopped)
//   PUT    /v1/family/:code   {base, doc} → 200 {version} | 409 {version, doc} (someone uploaded first)
//   DELETE /v1/family/:code   → 204 (Stop syncing: deletes the data, other devices stop too)
//
// Deploy: see worker/README.md.
import { CODE_PATTERN, handleFamily, type Reply, type Storage } from './family';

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
}

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, PUT, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Max-Age': '86400',
};

function respond(reply: Reply): Response {
  const headers = { ...CORS, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };
  return new Response(reply.body === undefined ? null : JSON.stringify(reply.body), { status: reply.status, headers });
}

async function readBody(request: Request): Promise<unknown> {
  if (request.method !== 'PUT') return undefined;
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
    const m = /^\/v1\/family\/([^/]+)$/.exec(url.pathname);
    if (!m) return respond({ status: 404, body: { error: 'no-route' } });
    const code = decodeURIComponent(m[1]).toLowerCase();
    if (!CODE_PATTERN.test(code)) return respond({ status: 400, body: { error: 'bad-code' } });
    // The object's reply already carries the CORS headers (adding them again would send two).
    return env.FAMILY.get(env.FAMILY.idFromName(code)).fetch(request);
  },
};

/** One family's document. Durable Objects handle one request at a time, so the version check is safe. */
export class FamilyObject {
  constructor(private state: DurableObjectState) {}

  async fetch(request: Request): Promise<Response> {
    const body = await readBody(request);
    return respond(await handleFamily(this.state.storage, request.method, body, new Date()));
  }
}
