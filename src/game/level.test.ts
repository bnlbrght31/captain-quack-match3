import { describe, expect, it } from 'vitest';
import { captainsBonus, captainsBonusRounds, createRng, ENGINE_CONFIG, findMatches, isFairBoard, isFull, makeMove, parseBoard, tapBooster, useTool, type MoveResult } from '../engine';
import {
  applyLevelMove,
  clearedByType,
  goalItems,
  goalMet,
  goalTypesLeft,
  levelPieceTypes,
  levelMoveOptions,
  levelShape,
  noItems,
  outOfMoves,
  parseLevels,
  startLevel,
  starsFor,
  type LevelDef,
  type LevelRun,
} from './level';

const collect: LevelDef = {
  id: 1,
  moves: 10,
  pieces: 4,
  goal: { type: 'collect', targets: [{ piece: 'captain', count: 6 }] },
  stars: [500, 900],
};

function accepted(r: MoveResult) {
  if (!r.accepted) throw new Error(r.reason);
  return r;
}

describe('starting a level', () => {
  it('builds the board from the shape, with the level’s pieces', () => {
    const level: LevelDef = { ...collect, shape: ['#.....#', '.......', '.......', '.......', '.......', '#.....#'] };
    const run = startLevel(level, createRng(1));
    expect(run.state.board.rows).toBe(6);
    expect(run.state.board.cols).toBe(7);
    expect(run.state.board.playable[0][0]).toBe(false);
    expect(run.state.board.pieceTypes).toEqual(['captain', 'cow', 'mono', 'bigDino']);
    expect(isFairBoard(run.state.board)).toBe(true);
    expect(run.movesLeft).toBe(10);
  });

  it('defaults to a full 8×8 board', () => {
    expect(levelShape(collect)).toEqual({ rows: 8, cols: 8, blocked: [] });
  });

  it('can name exactly which pieces are on the board', () => {
    expect(levelPieceTypes({ ...collect, pieces: ['bull', 'cow', 'mono'] })).toEqual(['bull', 'cow', 'mono']);
  });
});

describe('playing a level', () => {
  // Swapping (0,2)↔(1,2) clears three captains.
  const run = (): LevelRun => ({
    level: collect,
    state: { board: parseBoard(['CCWD', 'WMCM', 'MDWC', 'DWMD']), score: 0, movesMade: 0 },
    movesLeft: 10,
    collected: {},
    itemsTotal: noItems(),
    itemsCleared: noItems(),
  });

  it('counts cleared pieces toward the goal and uses a move', () => {
    const result = accepted(makeMove(run().state, { row: 1, col: 2 }, { row: 0, col: 2 }, createRng(1)));
    const next = applyLevelMove(run(), result);
    expect(next.movesLeft).toBe(9);
    expect(next.collected.captain).toBeGreaterThanOrEqual(3);
    expect(goalItems(next)[0].have).toBe(Math.min(next.collected.captain!, 6));
  });

  it('counts what a panel booster clears without using a move', () => {
    const run = startLevel(collect, createRng(3));
    const r = useTool(run.state, 'rowRocket', { row: 2, col: 0 }, createRng(4));
    if (!r.accepted) throw new Error('rejected');
    const after = applyLevelMove(run, r);
    expect(after.movesLeft).toBe(run.movesLeft);
    const cleared = Object.values(after.collected).reduce((a, b) => a + (b ?? 0), 0);
    expect(cleared).toBeGreaterThanOrEqual(6);
  });

  it('counts pieces a rainbow combo turned into boosters', () => {
    const board = parseBoard(['*@CW', 'CWMD', 'MDCW', 'DCWM']);
    const result = accepted(makeMove({ board, score: 0, movesMade: 0 }, { row: 0, col: 0 }, { row: 0, col: 1 }, createRng(2)));
    const counts = clearedByType(result);
    const converted = result.steps[0].conversions.length;
    expect(converted).toBeGreaterThan(0);
    const type = result.steps[0].conversions[0].from.type!;
    expect(counts[type]).toBeGreaterThanOrEqual(converted);
  });

  it('caps goal progress at the target', () => {
    const r = { ...run(), collected: { captain: 99 } };
    expect(goalItems(r)).toEqual([{ piece: 'captain', have: 6, need: 6 }]);
    expect(goalMet(r)).toBe(true);
  });

  it('is "so close" only when out of moves without the goal', () => {
    expect(outOfMoves({ ...run(), movesLeft: 0, collected: { captain: 5 } })).toBe(true);
    expect(outOfMoves({ ...run(), movesLeft: 0, collected: { captain: 6 } })).toBe(false);
    expect(outOfMoves({ ...run(), movesLeft: 1, collected: {} })).toBe(false);
  });

  it('tracks score goals', () => {
    const level: LevelDef = { ...collect, goal: { type: 'score', score: 300 }, stars: [600, 900] };
    const r: LevelRun = { ...run(), level, state: { ...run().state, score: 450 } };
    expect(goalItems(r)).toEqual([{ have: 300, need: 300 }]);
    expect(goalMet(r)).toBe(true);
    expect(goalTypesLeft(r)).toEqual([]);
  });

  it('sends helicopters after the pieces the goal still needs', () => {
    const level: LevelDef = {
      ...collect,
      goal: { type: 'collect', targets: [{ piece: 'captain', count: 5 }, { piece: 'cow', count: 5 }] },
    };
    expect(goalTypesLeft({ ...run(), level, collected: { captain: 5, cow: 2 } })).toEqual(['cow']);
  });
});

describe('stars', () => {
  it('gives no stars without the goal, then one more per star score', () => {
    expect(starsFor(collect, 5000, false)).toBe(0);
    expect(starsFor(collect, 100, true)).toBe(1);
    expect(starsFor(collect, 500, true)).toBe(2);
    expect(starsFor(collect, 900, true)).toBe(3);
  });
});

describe("Captain's bonus", () => {
  const state = () => startLevel(collect, createRng(4)).state;

  it('turns each move left into a rocket, fires them all, and scores', () => {
    const s = state();
    const bonus = captainsBonus(s, 5, createRng(9))!;
    const first = bonus.steps[0];
    expect(first.conversions).toHaveLength(5);
    expect(first.conversions.every((c) => c.to.booster === 'rocket')).toBe(true);
    expect(first.fires[0]).toHaveLength(5);
    expect(bonus.points).toBeGreaterThan(0);
    expect(bonus.state.score).toBe(s.score + bonus.points);
  });

  it('adds a fixed bonus for every move left, on top of what the rockets clear', () => {
    const s = state();
    const bonus = captainsBonus(s, 4, createRng(9))!;
    const cleared = bonus.steps.reduce((sum, st) => sum + st.cleared.length, 0);
    expect(bonus.steps[0].points).toBeGreaterThanOrEqual(4 * ENGINE_CONFIG.pointsPerMoveLeft);
    expect(bonus.points).toBeGreaterThanOrEqual(4 * ENGINE_CONFIG.pointsPerMoveLeft + cleared * ENGINE_CONFIG.pointsPerPiece);
  });

  it("doesn't count as a move", () => {
    const s = state();
    expect(captainsBonus(s, 3, createRng(1))!.state.movesMade).toBe(s.movesMade);
  });

  it('does nothing with no moves left', () => {
    expect(captainsBonus(state(), 0, createRng(1))).toBeNull();
  });

  it('never makes more rockets than there are pieces', () => {
    const tiny = { board: parseBoard(['CWM', 'DNB', 'CWM']), score: 0, movesMade: 0 };
    expect(captainsBonus(tiny, 50, createRng(1))!.steps[0].conversions).toHaveLength(9);
  });

  it('leaves a full, settled board', () => {
    const bonus = captainsBonus(state(), 12, createRng(3))!;
    expect(isFull(bonus.state.board)).toBe(true);
    expect(findMatches(bonus.state.board)).toEqual([]);
  });

  it('fires in rounds of up to 3 rockets, one rocket per move left', () => {
    const rounds = captainsBonusRounds(state(), 8, createRng(5));
    expect(rounds.map((r) => r.steps[0].conversions.length)).toEqual([3, 3, 2]);
    for (let i = 1; i < rounds.length; i++) expect(rounds[i].state.score).toBeGreaterThan(rounds[i - 1].state.score);
  });

  it('rewards finishing early: more moves left means a bigger bonus', () => {
    let few = 0;
    let many = 0;
    for (let seed = 1; seed <= 6; seed++) {
      const s = state();
      few += captainsBonusRounds(s, 3, createRng(seed)).at(-1)!.state.score - s.score;
      many += captainsBonusRounds(s, 12, createRng(seed)).at(-1)!.state.score - s.score;
    }
    expect(many).toBeGreaterThan(few * 2.5);
  });

  it('works alongside normal booster taps', () => {
    const s = { board: parseBoard(['C@WM', 'WMDC', 'MDCW', 'DCWM']), score: 0, movesMade: 0 };
    expect(tapBooster(s, { row: 0, col: 1 }, createRng(1)).accepted).toBe(true);
  });
});

describe('parseLevels', () => {
  const ok = (over: Partial<LevelDef> = {}) => ({ ...collect, ...over });

  it('accepts a good level', () => {
    expect(parseLevels([ok()])).toHaveLength(1);
  });

  it('says what is wrong with a bad one', () => {
    expect(() => parseLevels({})).toThrow(/list/);
    expect(() => parseLevels([ok({ id: 2 })])).toThrow(/level #1: id should be 1/);
    expect(() => parseLevels([ok({ moves: 0 })])).toThrow(/moves/);
    expect(() => parseLevels([ok({ shape: ['...', '..', '...'] })])).toThrow(/same width/);
    expect(() => parseLevels([ok({ shape: ['..x', '...', '...'] })])).toThrow(/same width/);
    expect(() => parseLevels([ok({ pieces: 2 })])).toThrow(/pieces/);
    expect(() =>
      parseLevels([ok({ goal: { type: 'collect', targets: [{ piece: 'bull', count: 5 }] } })]),
    ).toThrow(/isn't on this board/);
    expect(() => parseLevels([ok({ stars: [900, 500] })])).toThrow(/3rd-star/);
    expect(() => parseLevels([ok({ goal: { type: 'score', score: 600 }, stars: [500, 900] })])).toThrow(/above the goal/);
  });
});

describe('paint levels', () => {
  const paint: LevelDef = {
    id: 1,
    moves: 20,
    shape: ['#.....', '......', '......', '......', '......', '.....#'],
    pieces: 5,
    goal: { type: 'items', items: ['paint'] },
    stars: [500, 900],
    items: ['......', '..p...', '......', '...1..', '......', 'P.....'],
  };

  it('needs every square that can hold a piece painted (holes left out), counting squares painted from the start', () => {
    const run = startLevel(paint, createRng(5));
    expect(run.state.board.paint).toBeDefined();
    expect(run.itemsTotal.paint).toBe(34); // 36 squares, 2 holes
    expect(run.itemsCleared.paint).toBe(1);
    expect(goalItems(run)).toEqual([{ item: 'paint', have: 1, need: 34 }]);
  });

  it('counts each square once as it gets painted', () => {
    // A hand-made board: (1, 0) is painted; swapping (1, 2)↔(2, 2) makes C C C on row 1.
    const run: LevelRun = {
      ...startLevel(paint, createRng(5)),
      state: { board: parseBoard(['WNMB', 'CCDW', 'MNCB', 'DBWN'], undefined, undefined, ['....', 'p...', '....', '....']), score: 0, movesMade: 0 },
      itemsTotal: { ...noItems(), paint: 16 },
      itemsCleared: { ...noItems(), paint: 1 },
    };
    const next = applyLevelMove(run, accepted(makeMove(run.state, { row: 1, col: 2 }, { row: 2, col: 2 }, createRng(1))));
    expect(next.itemsCleared.paint).toBe(next.state.board.paint!.flat().filter(Boolean).length);
    expect(next.itemsCleared.paint).toBeGreaterThanOrEqual(3);
  });

  it('a paint goal needs a paint can or a painted square', () => {
    expect(parseLevels([paint])).toHaveLength(1);
    expect(() => parseLevels([{ ...paint, items: ['......', '......', '......', '...1..', '......', '......'] }])).toThrow(/needs paint/);
  });
});

describe('newer item levels', () => {
  const lvl: LevelDef = {
    id: 1,
    moves: 20,
    pieces: 5,
    goal: { type: 'items', items: ['coin', 'castle', 'crab', 'pearl', 'jigsaw'] },
    stars: [500, 900],
    items: ['..h.....', '......K.', '........', '..r.....', '........', '....q...', '........', '.......R'],
    jigsaw: ['........', '........', '........', '........', 'CW......', '........', '........', '........'],
    pearls: 4,
  };

  it('counts coins, castles, crabs, pearls and puzzle squares for the goal', () => {
    const run = startLevel(lvl, createRng(2));
    expect(goalItems(run)).toEqual([
      { item: 'coin', have: 0, need: 3 },
      { item: 'castle', have: 0, need: 1 },
      { item: 'crab', have: 0, need: 1 },
      { item: 'pearl', have: 0, need: 4 },
      { item: 'jigsaw', have: 0, need: 2 },
    ]);
    expect(run.state.board.pearlsToSpawn).toBe(4);
    expect(run.state.board.dock?.[7][7]).toBe(true);
  });

  it('checks the newer fields', () => {
    expect(parseLevels([lvl])).toHaveLength(1);
    expect(() => parseLevels([{ ...lvl, items: lvl.items!.map((r) => r.replace('R', '.')) }])).toThrow(/rock pool/);
    expect(() => parseLevels([{ ...lvl, pearls: undefined }])).toThrow(/clams and pearls/);
    expect(() => parseLevels([{ ...lvl, flow: 'sideways' as never }])).toThrow(/flow/);
    expect(() => parseLevels([{ ...lvl, portals: [[[0, 0], [9, 9]]] }])).toThrow(/portals/);
  });

  it('turns soap sliding on for soap levels', () => {
    const soap: LevelDef = { ...lvl, goal: { type: 'items', items: ['soap'] }, items: ['........', '...a....', '........', '........', '........', '........', '........', '........'], jigsaw: undefined, pearls: undefined };
    expect(levelMoveOptions(startLevel(soap, createRng(1))).soapSlides).toBe(true);
  });
});
