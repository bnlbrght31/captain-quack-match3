// A group: a crew of up to 12 family players sailing the Titanic together, with one shared
// goal a week (levels won by the whole crew) and a chat (stickers, ready-made messages and,
// when the crew's maker allows it, typed messages).
//
// Each device reports its own weekly tally of level wins for each of its kids; the crew total
// is the sum of every device's latest tally, so offline play still counts once it reconnects
// and nothing is counted twice. Kept free of Cloudflare types so it can be unit-tested.
import { parseChatBody, type ChatMessage } from './chat-catalog';
import type { Reply, Storage } from './family';
import { checkTyped } from './text-filter';
import { previousWeek, weekKey } from './week';

export const MAX_MEMBERS = 12;
export const GOAL_SIZES = [5, 10, 15] as const; // levels per member: Easy, Normal, Big
const MAX_CHAT = 300; // per week
const NAME = /^.{1,24}$/u;
const MEMBER_ID = /^[A-Za-z0-9_-]{1,64}$/;
const AVATAR = /^[A-Za-z]{1,16}$/;

export interface Member {
  id: string;
  name: string;
  avatar: string;
  joinedAt: string;
  /** The device that added this member (it may also remove them). */
  device: string;
}

export interface GroupState {
  name: string;
  timeZone: string;
  perMember: number;
  createdAt: string;
  /** Proves a request comes from the device that made the group (for removing members). */
  ownerToken: string;
  members: Record<string, Member>;
  /** week → device → member → level wins that week. Only the last few weeks are kept. */
  tallies: Record<string, Record<string, Record<string, number>>>;
  /** week → the goal it had (fixed once the week is over). */
  goals: Record<string, number>;
  chat: ChatMessage[];
  nextChatId: number;
  /** Typed messages allowed in the chat (the crew's maker switches this). Missing = on. */
  typing?: boolean;
}

export interface WeekResult {
  week: string;
  total: number;
  goal: number;
}

export interface GroupView {
  name: string;
  timeZone: string;
  perMember: number;
  /** Typed messages are allowed. */
  typing: boolean;
  members: { id: string; name: string; avatar: string }[];
  thisWeek: WeekResult;
  lastWeek: WeekResult;
  /** This week's messages after the `since` id the device already has. */
  chat: ChatMessage[];
}

const json = (status: number, body?: unknown): Reply => ({ status, body });
const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);

function weekTotal(state: GroupState, week: string): number {
  let total = 0;
  for (const counts of Object.values(state.tallies[week] ?? {})) for (const n of Object.values(counts)) total += n;
  return total;
}

const currentGoal = (state: GroupState) => state.perMember * Math.max(1, Object.keys(state.members).length);

/** Keep this week's goal in step with the crew size; drop data older than two weeks. */
function tidy(state: GroupState, now: Date): void {
  const week = weekKey(now, state.timeZone);
  const last = previousWeek(week);
  state.goals[week] = currentGoal(state);
  for (const w of Object.keys(state.tallies)) if (w !== week && w !== last) delete state.tallies[w];
  for (const w of Object.keys(state.goals)) if (w !== week && w !== last) delete state.goals[w];
  const firstThisWeek = state.chat.findIndex((m) => weekKey(new Date(m.at), state.timeZone) === week);
  state.chat = firstThisWeek === -1 ? [] : state.chat.slice(firstThisWeek);
}

export function groupView(state: GroupState, now: Date, since: number): GroupView {
  const week = weekKey(now, state.timeZone);
  const last = previousWeek(week);
  return {
    name: state.name,
    timeZone: state.timeZone,
    perMember: state.perMember,
    typing: state.typing !== false,
    members: Object.values(state.members)
      .sort((a, b) => (a.joinedAt < b.joinedAt ? -1 : a.joinedAt > b.joinedAt ? 1 : a.id < b.id ? -1 : 1))
      .map(({ id, name, avatar }) => ({ id, name, avatar })),
    thisWeek: { week, total: weekTotal(state, week), goal: currentGoal(state) },
    lastWeek: { week: last, total: weekTotal(state, last), goal: state.goals[last] ?? currentGoal(state) },
    chat: state.chat.filter((m) => m.id > since && weekKey(new Date(m.at), state.timeZone) === week),
  };
}

function validTimeZone(tz: unknown): tz is string {
  if (typeof tz !== 'string' || tz.length > 64) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/**
 * Handle one group request.
 *   action ''      GET: the view (`since` = last chat id held) · PUT: create · DELETE: end the group (owner)
 *   action 'join'  POST {device, members: [{id, name, avatar}]}
 *   action 'leave' POST {device, id, ownerToken?}: a device removes its own kid; the owner removes anyone
 *   action 'tally' POST {device, week, counts: {memberId: wins}}
 *   action 'chat'  POST {from, body}
 *   action 'settings' POST {device, ownerToken, typing}: the crew's maker switches typed messages
 */
export async function handleGroup(
  storage: Storage,
  method: string,
  action: string,
  body: unknown,
  now: Date,
  since = 0,
): Promise<Reply> {
  const state = await storage.get<GroupState>('group');

  if (action === '' && method === 'PUT') {
    if (state) return json(409, { error: 'exists' });
    if (!isObj(body)) return json(400, { error: 'bad-body' });
    const { name, timeZone, perMember, ownerToken, typing } = body;
    if (typeof name !== 'string' || !NAME.test(name.trim())) return json(400, { error: 'bad-name' });
    if (!validTimeZone(timeZone)) return json(400, { error: 'bad-time-zone' });
    if (!(GOAL_SIZES as readonly unknown[]).includes(perMember)) return json(400, { error: 'bad-goal' });
    if (typeof ownerToken !== 'string' || ownerToken.length < 16 || ownerToken.length > 128) return json(400, { error: 'bad-token' });
    const created: GroupState = {
      name: name.trim(),
      timeZone,
      perMember: perMember as number,
      createdAt: now.toISOString(),
      ownerToken,
      members: {},
      tallies: {},
      goals: {},
      chat: [],
      nextChatId: 1,
      typing: typing !== false,
    };
    tidy(created, now);
    await storage.put('group', created);
    return json(200, groupView(created, now, 0));
  }

  if (!state) return json(404, { error: 'not-found' });

  if (action === '' && method === 'GET') return json(200, groupView(state, now, since));

  if (action === '' && method === 'DELETE') {
    if (!isObj(body) || body.ownerToken !== state.ownerToken) return json(403, { error: 'not-owner' });
    await storage.put('group', null);
    return json(204);
  }

  if (method !== 'POST' || !isObj(body)) return json(400, { error: 'bad-request' });
  const device = body.device;
  if (typeof device !== 'string' || !MEMBER_ID.test(device)) return json(400, { error: 'bad-device' });
  tidy(state, now);

  if (action === 'join') {
    const list = body.members;
    if (!Array.isArray(list) || list.length === 0) return json(400, { error: 'bad-members' });
    for (const m of list) {
      if (!isObj(m) || typeof m.id !== 'string' || !MEMBER_ID.test(m.id)) return json(400, { error: 'bad-member' });
      if (typeof m.name !== 'string' || !NAME.test(m.name) || typeof m.avatar !== 'string' || !AVATAR.test(m.avatar)) {
        return json(400, { error: 'bad-member' });
      }
    }
    const adding = (list as Record<string, string>[]).filter((m) => !state.members[m.id]);
    if (Object.keys(state.members).length + adding.length > MAX_MEMBERS) return json(422, { error: 'full' });
    for (const m of list as Record<string, string>[]) {
      const had = state.members[m.id];
      state.members[m.id] = { id: m.id, name: m.name, avatar: m.avatar, joinedAt: had?.joinedAt ?? now.toISOString(), device: had?.device ?? device };
    }
  } else if (action === 'leave') {
    const id = body.id;
    const member = typeof id === 'string' ? state.members[id] : undefined;
    if (!member) return json(404, { error: 'no-member' });
    if (member.device !== device && body.ownerToken !== state.ownerToken) return json(403, { error: 'not-allowed' });
    delete state.members[member.id];
  } else if (action === 'tally') {
    const { week, counts } = body;
    const thisWeek = weekKey(now, state.timeZone);
    // Late reports for last week still count (a device that was offline on Sunday night).
    if (week !== thisWeek && week !== previousWeek(thisWeek)) return json(422, { error: 'old-week' });
    if (!isObj(counts)) return json(400, { error: 'bad-counts' });
    const mine = { ...(state.tallies[week as string]?.[device] ?? {}) };
    for (const [id, n] of Object.entries(counts)) {
      if (!state.members[id] || !Number.isInteger(n) || (n as number) < 0 || (n as number) > 10_000) continue;
      mine[id] = Math.max(mine[id] ?? 0, n as number); // a device's tally only grows
    }
    state.tallies[week as string] = { ...(state.tallies[week as string] ?? {}), [device]: mine };
  } else if (action === 'chat') {
    const from = body.from;
    const raw = body.body;
    if (typeof from !== 'string' || !state.members[from]) return json(403, { error: 'not-a-member' });
    if (isObj(raw) && raw.kind === 'text') {
      if (state.typing === false) return json(403, { error: 'typing-off' });
      const typed = checkTyped(raw.text);
      if (!typed.ok) return json(422, { error: typed.problem });
    }
    const msg = parseChatBody(raw);
    if (!msg) return json(400, { error: 'bad-message' });
    if (state.chat.length >= MAX_CHAT) return json(429, { error: 'chat-full' });
    state.chat.push({ id: state.nextChatId++, at: now.toISOString(), from, body: msg });
  } else if (action === 'settings') {
    if (body.ownerToken !== state.ownerToken) return json(403, { error: 'not-owner' });
    if (typeof body.typing !== 'boolean') return json(400, { error: 'bad-settings' });
    state.typing = body.typing;
  } else {
    return json(404, { error: 'no-action' });
  }

  tidy(state, now);
  await storage.put('group', state);
  return json(200, groupView(state, now, typeof body.since === 'number' ? body.since : since));
}
