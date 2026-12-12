// Each kid's panel boosters (pick axe, rocket, anchor, fan).
//
// The supply is built so two devices' copies can be merged later without losing or doubling
// anything:
//   - `rewards`: every reward given, keyed by a unique id (e.g. "stars3-level-12"), with the
//     boosters it actually added. A reward id is only ever given once.
//   - `used`: boosters used, a separate tally per device.
// A kid's supply = everything rewarded − everything used, capped at BOOSTER_CAP.
import { PANEL_TOOLS, type PanelTool } from '../engine';

export const BOOSTER_CAP = 9;

export type ToolCounts = Record<PanelTool, number>;

export interface BoosterSupply {
  /** Reward id → the boosters it added (after the cap). */
  rewards: Record<string, ToolCounts>;
  /** Device id → boosters used on that device. */
  used: Record<string, ToolCounts>;
}

export interface Reward {
  id: string;
  grant: Partial<ToolCounts>;
}

export const toolCounts = (n = 0): ToolCounts => Object.fromEntries(PANEL_TOOLS.map((t) => [t, n])) as ToolCounts;

/** Every new player starts with 2 of each. */
export const WELCOME_REWARD: Reward = { id: 'welcome', grant: toolCounts(2) };

export function newSupply(): BoosterSupply {
  return { rewards: { [WELCOME_REWARD.id]: { ...toolCounts(), ...WELCOME_REWARD.grant } }, used: {} };
}

/** How many of each booster the kid has now. */
export function supplyCounts(supply: BoosterSupply): ToolCounts {
  const out = toolCounts();
  for (const r of Object.values(supply.rewards)) for (const t of PANEL_TOOLS) out[t] += r[t] ?? 0;
  for (const u of Object.values(supply.used)) for (const t of PANEL_TOOLS) out[t] -= u[t] ?? 0;
  for (const t of PANEL_TOOLS) out[t] = Math.max(0, Math.min(BOOSTER_CAP, out[t]));
  return out;
}

/**
 * Give a reward. Does nothing (returns null) if that reward id was already given. A reward
 * that would go over the cap tops the supply up to BOOSTER_CAP.
 */
export function giveReward(supply: BoosterSupply, reward: Reward): { supply: BoosterSupply; added: ToolCounts } | null {
  if (supply.rewards[reward.id]) return null;
  const have = supplyCounts(supply);
  const added = toolCounts();
  for (const t of PANEL_TOOLS) added[t] = Math.max(0, Math.min(reward.grant[t] ?? 0, BOOSTER_CAP - have[t]));
  return { supply: { ...supply, rewards: { ...supply.rewards, [reward.id]: added } }, added };
}

/** Use one booster on this device. Null if the kid has none of that kind. */
export function useFromSupply(supply: BoosterSupply, device: string, tool: PanelTool): BoosterSupply | null {
  if (supplyCounts(supply)[tool] <= 0) return null;
  const mine = { ...toolCounts(), ...supply.used[device] };
  mine[tool] += 1;
  return { ...supply, used: { ...supply.used, [device]: mine } };
}

// ---- which rewards a moment earns ------------------------------------------------------------

/**
 * Rewards for winning a level.
 * - three stars on a level for the first time: 1 pick axe
 * - finishing a sea (its last level, first win): 1 rocket + 1 anchor
 */
export function levelWinRewards(levelId: number, stars: number, oldStars: number, seaEnds: number[]): Reward[] {
  const out: Reward[] = [];
  if (stars >= 3 && oldStars < 3) out.push({ id: `stars3-level-${levelId}`, grant: { pickaxe: 1 } });
  const sea = seaEnds.indexOf(levelId);
  if (sea >= 0 && stars > 0 && oldStars === 0) out.push({ id: `sea-${sea + 1}`, grant: { rowRocket: 1, anchor: 1 } });
  return out;
}

/** A badge reaching a new rank: 1 fan. */
export function rankReward(achievementId: string, tier: number): Reward {
  return { id: `rank-${achievementId}-${tier}`, grant: { fan: 1 } };
}

// ---- loading ---------------------------------------------------------------------------------

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);

function parseCounts(x: unknown): ToolCounts | null {
  if (!isObj(x)) return null;
  const out = toolCounts();
  for (const t of PANEL_TOOLS) {
    const v = x[t];
    if (v !== undefined && (!Number.isInteger(v) || (v as number) < 0)) return null;
    out[t] = (v as number | undefined) ?? 0;
  }
  return out;
}

/** Read a saved supply. Players saved before boosters existed get the welcome reward. */
export function parseSupply(x: unknown): BoosterSupply {
  if (!isObj(x) || !isObj(x.rewards) || !isObj(x.used)) return newSupply();
  const rewards: Record<string, ToolCounts> = {};
  for (const [id, v] of Object.entries(x.rewards)) {
    const c = parseCounts(v);
    if (c) rewards[id] = c;
  }
  const used: Record<string, ToolCounts> = {};
  for (const [id, v] of Object.entries(x.used)) {
    const c = parseCounts(v);
    if (c) used[id] = c;
  }
  return { rewards, used };
}
