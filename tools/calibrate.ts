// Level calibration: plays every level design with two bots and sets each level's move
// limit and star scores, then writes src/levels/levels.json and a report.
//
//   npm run levels            (about a minute or two)
//
// Bots:
//   kid  – plays any match it sees (or taps a booster now and then). Stands in for the 5-year-old.
//   smart – tries every move and picks the one that helps the goal most. Stands in for the 9-year-old.
// Tiers (see levels-design.mjs) decide how hard calibration makes each level.
import { writeFileSync } from 'node:fs';
import { test } from 'vitest';
import {
  captainsBonusRounds,
  createRng,
  findValidMoves,
  makeMove,
  playablePositions,
  tapBooster,
  type MoveResult,
  type Pos,
  type Rng,
} from '../src/engine';
import {
  applyLevelMove,
  goalItems,
  goalMet,
  levelMoveOptions,
  parseLevels,
  startLevel,
  type LevelDef,
  type LevelRun,
} from '../src/game/level';
import { DESIGNS } from './levels-design.mjs';

type Tier = 'gentle' | 'medium' | 'hard' | 'expert';
type Bot = 'kid' | 'smart';
type Played = Extract<MoveResult, { accepted: true }>;

const RUNS: Record<Bot, number> = { kid: 60, smart: 24 };
const CAP = 70; // moves allowed while measuring how many a goal takes

/** Share of kid-bot games the move limit should be enough for, by tier. */
const KID_WIN: Record<Tier, number> = { gentle: 0.98, medium: 0.85, hard: 0.6, expert: 0 };
/** Extra moves on top, so the gentle ones never feel tight. */
const SPARE: Record<Tier, number> = { gentle: 3, medium: 1, hard: 0, expert: 2 };
/** The big-kid bot must win at least this often. */
const SMART_WIN = 0.95;
/** Share of smart-bot wins that must reach the 3rd star, by tier. */
const SMART_3STAR: Record<Tier, number> = { gentle: 0.9, medium: 0.75, hard: 0.6, expert: 0.6 };
/** On gentle levels, about this share of kid-bot wins should reach the 3rd star. */
const KID_3STAR_GENTLE = 0.5;
/** Every level gets at least this many moves, so there's time to play and a Captain's bonus. */
const MIN_MOVES = 15;

type Option = { kind: 'swap'; a: Pos; b: Pos } | { kind: 'tap'; at: Pos };

function options(run: LevelRun): Option[] {
  const board = run.state.board;
  const taps: Option[] = playablePositions(board)
    .filter((p) => board.cells[p.row][p.col]?.booster)
    .map((at) => ({ kind: 'tap', at }));
  const swaps: Option[] = findValidMoves(board).map((m) => ({ kind: 'swap', ...m }));
  return [...swaps, ...taps];
}

function play(run: LevelRun, o: Option, rng: Rng): Played | null {
  const opts = levelMoveOptions(run);
  const r = o.kind === 'swap' ? makeMove(run.state, o.a, o.b, rng, opts) : tapBooster(run.state, o.at, rng, opts);
  return r.accepted ? r : null;
}

/** How much a played move moved the goal along (score goals: points). */
function progress(before: LevelRun, after: LevelRun): number {
  const have = (r: LevelRun) => goalItems(r).reduce((s, g) => s + g.have, 0);
  // Lost toys: a player who knows the goal clears under them, so getting them lower counts too.
  const toyDepth = (r: LevelRun) => r.state.board.cells.reduce((sum, row, i) => sum + row.filter((p) => p?.toy).length * (i + 1), 0);
  // One row lower is worth a third of a goal item (a toy that reaches home counts as one).
  return have(after) - have(before) + Math.max(0, toyDepth(after) - toyDepth(before)) * 0.34;
}

function chooseMove(bot: Bot, run: LevelRun, rng: Rng): Option | null {
  const all = options(run);
  if (all.length === 0) return null;
  if (bot === 'kid') {
    const taps = all.filter((o) => o.kind === 'tap');
    if (taps.length && rng() < 0.35) return taps[Math.floor(rng() * taps.length)];
    return all[Math.floor(rng() * all.length)];
  }
  let best: Option | null = null;
  let bestValue = -Infinity;
  for (const o of all) {
    const r = play(run, o, createRng(Math.floor(rng() * 1e9)));
    if (!r) continue;
    const after = applyLevelMove(run, r);
    const value = progress(run, after) * 1000 + r.points + (goalMet(after) ? 1e6 : 0);
    if (value > bestValue) {
      bestValue = value;
      best = o;
    }
  }
  return best;
}

interface Outcome {
  won: boolean;
  movesUsed: number;
  score: number;
}

function playLevel(level: LevelDef, bot: Bot, seed: number): Outcome {
  const rng = createRng(seed);
  let run = startLevel(level, rng);
  while (run.movesLeft > 0 && !goalMet(run)) {
    const o = chooseMove(bot, run, rng);
    if (!o) break;
    const r = play(run, o, rng);
    if (!r) break;
    run = applyLevelMove(run, r);
  }
  const won = goalMet(run);
  const movesUsed = level.moves - run.movesLeft;
  let score = run.state.score;
  if (won && run.movesLeft > 0) score = captainsBonusRounds(run.state, run.movesLeft, rng).at(-1)?.state.score ?? score;
  return { won, movesUsed, score };
}

const quantile = (xs: number[], q: number) => {
  if (xs.length === 0) return NaN;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.max(0, Math.ceil(q * s.length) - 1))];
};
/** The value with at most a q share of `xs` strictly below it. */
const lowQuantile = (xs: number[], q: number) => {
  if (xs.length === 0) return NaN;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(q * s.length))];
};
const roundDown = (n: number) => (n < 1000 ? Math.floor(n / 50) * 50 : Math.floor(n / 100) * 100);
const roundTo = (n: number) => (n < 1000 ? Math.round(n / 50) * 50 : Math.round(n / 100) * 100);
const pct = (n: number) => `${Math.round(n * 100)}%`;

test('calibrate levels', { timeout: 30 * 60_000 }, () => {
  const report: string[] = [
    '# Level calibration report',
    '',
    'Generated by `npm run levels`. Kid bot = random matches; smart bot = best move each turn.',
    '',
    '★★★ columns are the share of *wins* that reach the 3rd star. Targets for the smart bot: gentle 90%, medium 75%, hard 60%; kid bot about 50% on gentle.',
    '',
    '| # | Name | Tier | Moves | Kid usually needs | Kid wins | Smart wins | Kid ★★★ | Smart ★★★ | ★★ score | ★★★ score |',
    '|---|---|---|---|---|---|---|---|---|---|---|',
  ];
  const levels: LevelDef[] = [];
  const misses: string[] = [];

  DESIGNS.forEach((d, i) => {
    const id = i + 1;
    const tier = d.tier as Tier;
    const base: LevelDef = {
      id,
      name: d.name,
      moves: CAP,
      ...(d.shape && { shape: d.shape }),
      pieces: d.pieces,
      goal: d.goal,
      stars: [1e9, 2e9],
      ...(d.items && { items: d.items }),
      ...(d.toys && { toys: d.toys }),
    };

    // Pass 1: how many moves does the goal take?
    const needed = (bot: Bot) =>
      Array.from({ length: RUNS[bot] }, (_, k) => {
        const o = playLevel(base, bot, id * 10_007 + k * 131 + (bot === 'smart' ? 7 : 0));
        return o.won ? o.movesUsed : Infinity;
      });
    const kidNeeds = needed('kid');
    const smartNeeds = needed('smart');
    // Expert levels (lost toys, seaweed: ages 7+) are sized for a player who plays to the goal.
    // The smart bot plays close to perfectly, so real players get 30% more moves than it needs.
    let moves =
      tier === 'expert'
        ? Math.ceil(quantile(smartNeeds, 0.9) * 1.3) + SPARE[tier]
        : Math.ceil(quantile(kidNeeds, KID_WIN[tier])) + SPARE[tier];
    moves = Math.max(moves, Math.ceil(quantile(smartNeeds, SMART_WIN)), MIN_MOVES);
    if (!Number.isFinite(moves)) moves = CAP;

    // Pass 2: with that move limit, what do scores look like (Captain's bonus included)?
    const withMoves: LevelDef = { ...base, moves };
    const outcomes = (bot: Bot) =>
      Array.from({ length: RUNS[bot] }, (_, k) => playLevel(withMoves, bot, id * 7919 + k * 97 + (bot === 'smart' ? 3 : 0)));
    const kid = outcomes('kid');
    const smart = outcomes('smart');
    const kidScores = kid.filter((o) => o.won).map((o) => o.score);
    const smartScores = smart.filter((o) => o.won).map((o) => o.score);

    // 3rd star: set from targets. A strong player (the smart bot) must reach it in at least
    // SMART_3STAR of their wins; on gentle levels a random player should get it about half the time.
    let s3 = lowQuantile(smartScores, 1 - SMART_3STAR[tier]);
    if (tier === 'gentle') s3 = Math.min(s3, lowQuantile(kidScores, 1 - KID_3STAR_GENTLE));
    let s2 = tier === 'expert' ? quantile(smartScores, 0.25) : quantile(kidScores, tier === 'gentle' ? 0.4 : 0.5);
    const floor = d.goal.type === 'score' ? d.goal.score * 1.1 : 0;
    s2 = Math.max(s2, floor);
    // Keep the 3rd star clearly above the 2nd, lowering the 2nd if needed.
    if (s2 > s3 / 1.15) s2 = Math.max(floor, s3 / 1.15);
    s2 = roundDown(s2);
    s3 = roundDown(Math.max(s3, s2 * 1.15));
    if (s3 <= s2) s3 = s2 + 50;
    const level: LevelDef = { ...withMoves, stars: [s2, s3] };
    levels.push(level);

    const winRate = (os: Outcome[]) => os.filter((o) => o.won).length / os.length;
    // 3-star rate among wins (a lost game earns no stars at all).
    const three = (os: Outcome[]) => {
      const wins = os.filter((o) => o.won);
      return wins.length ? wins.filter((o) => o.score >= s3).length / wins.length : 0;
    };
    if (three(smart) < SMART_3STAR[tier]) {
      misses.push(`level ${id}: smart bot gets 3 stars in ${pct(three(smart))} of wins (target ${pct(SMART_3STAR[tier])})`);
    }
    report.push(
      `| ${id} | ${d.name} | ${tier} | ${moves} | ${quantile(kidNeeds, 0.5)} | ${pct(winRate(kid))} | ${pct(winRate(smart))} | ${pct(three(kid))} | ${pct(three(smart))} | ${s2} | ${s3} |`,
    );
    console.log(report.at(-1));
  });

  parseLevels(levels); // same checks the game runs
  const json = levels.map(({ id, name, moves, shape, pieces, goal, stars, items, toys }) => ({
    id,
    name,
    moves,
    ...(shape && { shape }),
    pieces,
    goal,
    stars,
    ...(items && { items }),
    ...(toys && { toys }),
  }));
  writeFileSync('src/levels/levels.json', JSON.stringify(json, null, 2) + '\n');
  writeFileSync('tools/calibration-report.md', report.join('\n') + '\n');
  // Fail loudly so a later level change can't quietly make 3 stars out of reach again.
  if (misses.length) throw new Error(`3-star targets missed:\n${misses.join('\n')}`);
});
