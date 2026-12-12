// Titanic crews: a group of family players with one shared goal a week (levels won) and a
// sticker chat. The server (worker/src/group.ts) adds up each device's own weekly tally, so
// this device only ever reports the wins played on it.
import { parseChatBody, type ChatBody, type ChatMessage } from '../../worker/src/chat-catalog';
import type { GroupView } from '../../worker/src/group';
import { checkTyped, type TypedProblem } from '../../worker/src/text-filter';
import { previousWeek, weekKey } from '../../worker/src/week';
import { toolCounts } from '../game/boosters';
import { getProfile, grantRewards, groupOf, setGroup, type Profile } from '../game/save';
import { localKeyValue, type KeyValue, type SaveStore } from '../game/store';
import { makeCode } from './words';

export type { GroupView };

type Res = { status: number } & Partial<GroupView> & { error?: string };

export interface GroupApi {
  call(code: string, method: string, action: string, body?: unknown, since?: number): Promise<Res>;
}

export function httpGroupApi(baseUrl: string): GroupApi {
  return {
    async call(code, method, action, body, since) {
      const path = `${baseUrl.replace(/\/$/, '')}/v1/group/${encodeURIComponent(code)}${action ? `/${action}` : ''}${since ? `?since=${since}` : ''}`;
      const res = await fetch(path, {
        method,
        cache: 'no-store',
        ...(body !== undefined && { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
      });
      const text = await res.text();
      let parsed: Record<string, unknown> = {};
      try {
        parsed = text ? JSON.parse(text) : {};
      } catch {
        // keep empty
      }
      return { status: res.status, ...parsed } as Res;
    },
  };
}

/** The weekly crew reward: 1 of each booster for every member, once a week. */
export const groupRewardId = (code: string, week: string) => `group-${code}-${week}`;

const TALLY_KEY = 'cq-group-tally'; // code → week → profile id → wins on this device
const VIEW_KEY = 'cq-group-views'; // code → last view (for showing offline)
const OWNER_KEY = 'cq-group-owner'; // code → owner token (the device that made the group)
const SEEN_KEY = 'cq-group-seen'; // code|week|kid → end-of-voyage screen shown
const READ_KEY = 'cq-group-read'; // code|kid → last chat id seen

export type JoinGroupResult = 'ok' | 'not-found' | 'full' | 'offline';
/** How sending a chat message went: sent, no internet, typing switched off, or stopped by the filter. */
export type SayResult = 'ok' | 'offline' | 'typing-off' | TypedProblem;

function randomToken(): string {
  const bytes = new Uint8Array(18);
  try {
    crypto.getRandomValues(bytes);
  } catch {
    for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export class Groups {
  private views: Record<string, GroupView>;
  private chats: Record<string, ChatMessage[]> = {};
  private listeners = new Set<() => void>();

  constructor(
    private store: SaveStore,
    private api: GroupApi | null,
    private kv: KeyValue = localKeyValue,
    private now: () => Date = () => new Date(),
  ) {
    this.views = this.read(VIEW_KEY, {});
    for (const [code, v] of Object.entries(this.views)) this.chats[code] = v.chat ?? [];
  }

  get available(): boolean {
    return this.api !== null;
  }

  private read<T>(key: string, fallback: T): T {
    try {
      return (JSON.parse(this.kv.get(key) ?? 'null') as T) ?? fallback;
    } catch {
      return fallback;
    }
  }

  private write(key: string, value: unknown): void {
    this.kv.set(key, JSON.stringify(value));
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private changed(): void {
    for (const fn of this.listeners) fn();
  }

  private get device(): string {
    return this.store.data.deviceId || 'local';
  }

  view(code: string): GroupView | null {
    return this.views[code] ?? null;
  }

  chat(code: string): ChatMessage[] {
    return this.chats[code] ?? [];
  }

  isOwner(code: string): boolean {
    return !!this.read<Record<string, string>>(OWNER_KEY, {})[code];
  }

  /** The kids on this device in a crew, by crew code. */
  crews(): Map<string, Profile[]> {
    const out = new Map<string, Profile[]>();
    for (const p of this.store.data.profiles) {
      const code = groupOf(p);
      if (code) out.set(code, [...(out.get(code) ?? []), p]);
    }
    return out;
  }

  private remember(code: string, v: GroupView): void {
    const known = this.chats[code] ?? [];
    const week = v.thisWeek.week;
    const fresh = v.chat.filter((m) => !known.some((k) => k.id === m.id));
    // Messages belong to one voyage: a new week starts a clean chat.
    const keep = known.filter((m) => weekKey(new Date(m.at), v.timeZone) === week);
    this.chats[code] = [...keep, ...fresh].sort((a, b) => a.id - b.id).slice(-300);
    this.views[code] = { ...v, chat: this.chats[code] };
    this.write(VIEW_KEY, this.views);
    this.giveRewards(code, v);
    this.changed();
  }

  /** Make a new crew and put these kids in it. */
  async create(name: string, perMember: number, kids: Profile[]): Promise<string | null> {
    if (!this.api) return null;
    const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
    const ownerToken = randomToken();
    for (let attempt = 0; attempt < 3; attempt++) {
      const code = makeCode(Math.random);
      try {
        const r = await this.api.call(code, 'PUT', '', { name, timeZone, perMember, ownerToken });
        if (r.status === 409) continue;
        if (r.status !== 200) return null;
        this.write(OWNER_KEY, { ...this.read<Record<string, string>>(OWNER_KEY, {}), [code]: ownerToken });
        if (kids.length && (await this.join(code, kids)) !== 'ok') return null;
        return code;
      } catch {
        return null;
      }
    }
    return null;
  }

  /** Put kids from this device in a crew (each leaves any crew they were in). */
  async join(code: string, kids: Profile[]): Promise<JoinGroupResult> {
    if (!this.api) return 'offline';
    try {
      const members = kids.map((k) => ({ id: k.id, name: k.name, avatar: k.avatar }));
      const r = await this.api.call(code, 'POST', 'join', { device: this.device, members });
      if (r.status === 404) return 'not-found';
      if (r.status === 422) return 'full';
      if (r.status !== 200) return 'offline';
      for (const k of kids) {
        const old = getProfile(this.store.data, k.id);
        const oldCode = old && groupOf(old);
        if (oldCode && oldCode !== code) void this.api.call(oldCode, 'POST', 'leave', { device: this.device, id: k.id }).catch(() => undefined);
        this.store.update((s) => setGroup(s, k.id, code, this.now()));
      }
      this.remember(code, r as GroupView);
      return 'ok';
    } catch {
      return 'offline';
    }
  }

  /** Take a kid out of their crew. The crew's maker can also remove kids from other devices. */
  async remove(code: string, memberId: string): Promise<boolean> {
    if (!this.api) return false;
    const ownerToken = this.read<Record<string, string>>(OWNER_KEY, {})[code];
    try {
      const r = await this.api.call(code, 'POST', 'leave', { device: this.device, id: memberId, ...(ownerToken && { ownerToken }) });
      if (r.status !== 200 && r.status !== 404) return false;
      if (getProfile(this.store.data, memberId)) this.store.update((s) => setGroup(s, memberId, '', this.now()));
      if (r.status === 200) this.remember(code, r as GroupView);
      return true;
    } catch {
      return false;
    }
  }

  // ---- the weekly goal -------------------------------------------------------------------------

  private tallies(): Record<string, Record<string, Record<string, number>>> {
    return this.read(TALLY_KEY, {});
  }

  /** A level win: one more for the kid's crew this week (sent now, or later if offline). */
  recordWin(profileId: string): void {
    const p = getProfile(this.store.data, profileId);
    const code = p && groupOf(p);
    if (!code) return;
    const tz = this.views[code]?.timeZone ?? (Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC');
    const week = weekKey(this.now(), tz);
    const all = this.tallies();
    const weeks = all[code] ?? {};
    const counts = { ...(weeks[week] ?? {}) };
    counts[profileId] = (counts[profileId] ?? 0) + 1;
    // Keep only this week and last week.
    const last = previousWeek(week);
    all[code] = Object.fromEntries(Object.entries({ ...weeks, [week]: counts }).filter(([w]) => w === week || w === last));
    this.write(TALLY_KEY, all);
    void this.refresh(code);
  }

  /** Send this device's tallies and fetch the crew's state (and any new chat). */
  async refresh(code: string): Promise<boolean> {
    if (!this.api) return false;
    try {
      const weeks = this.tallies()[code] ?? {};
      let r: Res | null = null;
      for (const [week, counts] of Object.entries(weeks)) {
        r = await this.api.call(code, 'POST', 'tally', { device: this.device, week, counts, since: this.lastChatId(code) });
        if (r.status === 404) break;
      }
      if (!r || r.status !== 200) r = await this.api.call(code, 'GET', '', undefined, this.lastChatId(code));
      if (r.status === 404) {
        // The crew was ended: everyone on this device leaves it.
        for (const p of this.store.data.profiles) if (groupOf(p) === code) this.store.update((s) => setGroup(s, p.id, '', this.now()));
        delete this.views[code];
        this.write(VIEW_KEY, this.views);
        this.changed();
        return false;
      }
      if (r.status !== 200) return false;
      this.remember(code, r as GroupView);
      return true;
    } catch {
      return false;
    }
  }

  /** Refresh every crew a kid on this device is in. */
  async refreshAll(): Promise<void> {
    for (const code of this.crews().keys()) await this.refresh(code);
  }

  /** Last week's goal met: 1 of each booster for every member on this device (once per week). */
  private giveRewards(code: string, v: GroupView): void {
    const last = v.lastWeek;
    if (last.goal <= 0 || last.total < last.goal) return;
    const kids = this.store.data.profiles.filter((p) => groupOf(p) === code && v.members.some((m) => m.id === p.id));
    for (const kid of kids) {
      this.store.update((s) => grantRewards(s, kid.id, [{ id: groupRewardId(code, last.week), grant: toolCounts(1) }]).save);
    }
  }

  /** The end-of-voyage card for a kid, once: last week's result if they haven't seen it. */
  takeVoyageResult(code: string, kidId: string): { met: boolean; total: number; goal: number } | null {
    const v = this.views[code];
    if (!v) return null;
    const last = v.lastWeek;
    const seen = this.read<string[]>(SEEN_KEY, []);
    const key = `${code}|${last.week}|${kidId}`;
    if (seen.includes(key)) return null;
    this.write(SEEN_KEY, [...seen.slice(-100), key]);
    // Nothing happened last week (e.g. the crew is brand new): no card.
    if (last.total === 0) return null;
    return { met: last.total >= last.goal, total: last.total, goal: last.goal };
  }

  // ---- chat ------------------------------------------------------------------------------------

  private lastChatId(code: string): number {
    return this.chats[code]?.at(-1)?.id ?? 0;
  }

  /** Send a sticker, ready-made or typed message (or game news) from a kid to their crew. */
  async say(code: string, fromId: string, body: ChatBody): Promise<SayResult> {
    if (!this.api) return 'offline';
    if (body.kind === 'text') {
      const typed = checkTyped(body.text);
      if (!typed.ok) return typed.problem;
    }
    if (!parseChatBody(body)) return 'offline';
    try {
      const r = await this.api.call(code, 'POST', 'chat', { device: this.device, from: fromId, body, since: this.lastChatId(code) });
      if (r.status === 403 && r.error === 'typing-off') {
        // The crew's maker switched typing off since this device last looked.
        void this.refresh(code);
        return 'typing-off';
      }
      if (r.status === 422 && (r.error === 'contact' || r.error === 'unkind' || r.error === 'long' || r.error === 'empty')) return r.error;
      if (r.status !== 200) return 'offline';
      this.remember(code, r as GroupView);
      return 'ok';
    } catch {
      return 'offline';
    }
  }

  /** The crew's maker allows or stops typed messages in the chat. */
  async setTyping(code: string, typing: boolean): Promise<boolean> {
    const ownerToken = this.read<Record<string, string>>(OWNER_KEY, {})[code];
    if (!this.api || !ownerToken) return false;
    try {
      const r = await this.api.call(code, 'POST', 'settings', { device: this.device, ownerToken, typing, since: this.lastChatId(code) });
      if (r.status !== 200) return false;
      this.remember(code, r as GroupView);
      return true;
    } catch {
      return false;
    }
  }

  /** Game news for a kid's crew ("Sam finished level 14"). Quietly does nothing offline. */
  news(profileId: string, body: ChatBody): void {
    const p = getProfile(this.store.data, profileId);
    const code = p && groupOf(p);
    if (code) void this.say(code, profileId, body);
  }

  /** Whether the kid's crew has chat messages they haven't seen (from someone else). */
  hasUnread(code: string, kidId: string): boolean {
    const read = this.read<Record<string, number>>(READ_KEY, {})[`${code}|${kidId}`] ?? 0;
    return this.chat(code).some((m) => m.id > read && m.from !== kidId);
  }

  markRead(code: string, kidId: string): void {
    const all = this.read<Record<string, number>>(READ_KEY, {});
    all[`${code}|${kidId}`] = this.lastChatId(code);
    this.write(READ_KEY, all);
  }
}
