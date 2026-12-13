import { describe, expect, it } from 'vitest';
import { blastStep, clearMatches, collectToys, resolveCascades } from './cascade';
import { getPiece, isFixed, parseBoard, boardToString } from './board';
import { createItemBoard, isFairBoard } from './generate';
import { slideSoap } from './game';
import { dropAndRefill } from './gravity';
import type { MatchGroup } from './match';
import { checkSwap } from './moves';
import { createRng } from './rng';
import { at } from './test-helpers';
import type { Board, PieceType, Pos } from './types';

const group = (type: PieceType, cells: Pos[]): MatchGroup => ({ type, cells, runs: [], squares: [] });
const rocket = (b: Board, origin: Pos, orientation: 'horizontal' | 'vertical' = 'horizontal') =>
  blastStep(b, [{ kind: 'rocket', origin, orientation }], [origin], createRng(1));
const kinds = (hits: { item: string }[]) => hits.map((h) => h.item);

describe('the newer items', () => {
  it('read and write as letters, and stay put', () => {
    const b = parseBoard(['hkKvu', 'xylor', 'jaqCW']);
    expect(boardToString(b)).toBe('hkKvu\nxylor\njaqCW');
    expect(getPiece(b, at(0, 3))).toMatchObject({ item: 'safe', locked: true, hp: 3 });
    expect(isFixed(getPiece(b, at(0, 0)))).toBe(true);
    expect(checkSwap(b, at(2, 3), at(2, 2))).toBe('fixed');
  });

  it('chest: every hit pops a coin until it is empty', () => {
    let b = parseBoard(['CCCh', 'WMDN']);
    for (const rest of [2, 1, 0]) {
      const r = clearMatches(b, [group('captain', [at(0, 2)])]);
      expect(r.hits).toEqual([{ pos: at(0, 3), item: 'coin', left: 0, rest }]);
      b = r.board;
      b.cells[0][2] = { id: 99 + rest, type: 'captain' };
    }
    expect(getPiece(b, at(0, 3))).toBeNull();
  });

  it('sandcastle: plain matches do nothing; a booster knocks it down', () => {
    const b = parseBoard(['CCCk', 'W-MN']);
    expect(clearMatches(b, [group('captain', [at(0, 2)])]).hits).toEqual([]);
    const step = rocket(parseBoard(['WNMB', 'C-kD']), at(1, 1));
    expect(step.hits).toContainEqual({ pos: at(1, 2), item: 'castle', left: 0, rest: 0 });
  });

  it('safe: a booster opens it, then every hit pops a gold bar', () => {
    const b = parseBoard(['WNMB', 'C-vD']);
    expect(clearMatches(b, [group('captain', [at(1, 0)])]).hits).toEqual([]); // not next to it, and locked anyway
    const opened = rocket(b, at(1, 1));
    expect(opened.hits).toContainEqual({ pos: at(1, 2), item: 'safe', left: 1, rest: 3 });
    const safe = opened.board.cells.flat().find((p) => p?.item === 'safe');
    expect(safe).toMatchObject({ locked: false, hp: 3 });
    const b2 = parseBoard(['CCCv']);
    b2.cells[0][3] = { ...b2.cells[0][3]!, locked: false } as never;
    expect(clearMatches(b2, [group('captain', [at(0, 2)])]).hits).toEqual([{ pos: at(0, 3), item: 'gold', left: 0, rest: 2 }]);
  });

  it('trunk: takes two booster hits', () => {
    let b = parseBoard(['WNMB', 'C-uD']);
    for (const left of [1, 0]) {
      const step = rocket(b, at(1, 1));
      expect(step.hits.find((h) => h.item === 'trunk')).toMatchObject({ left });
      b = step.board;
      if (left > 0) b.cells[1][1] = { id: 500 + left, booster: 'rocket', orientation: 'horizontal' };
    }
  });

  it('gift: one hit opens it into its prize', () => {
    const r = clearMatches(parseBoard(['CCCx']), [group('captain', [at(0, 2)])]);
    expect(r.hits[0]).toMatchObject({ item: 'gift', left: 0, becomes: { booster: 'rocket' } });
    expect(getPiece(r.board, at(0, 3))).toMatchObject({ booster: 'rocket' });
  });

  it('piñata: the third hit bursts it into a booster', () => {
    let b = parseBoard(['CCCy']);
    for (const left of [2, 1, 0]) {
      const r = clearMatches(b, [group('captain', [at(0, 2)])]);
      expect(r.hits[0]).toMatchObject({ item: 'pinata', left });
      b = r.board;
      b.cells[0][2] = { id: 700 + left, type: 'captain' };
    }
    expect(getPiece(b, at(0, 3))).toMatchObject({ booster: 'bomb' });
  });

  it('palm: a hit drops a coconut, which is collected at the bottom', () => {
    const r = clearMatches(parseBoard(['CCl', 'MWD']), [group('captain', [at(0, 1)])]);
    expect(r.hits[0]).toMatchObject({ item: 'leaves', becomes: { toy: true, look: 'coconut' } });
    const b = parseBoard(['CW', 'Mt']);
    b.cells[1][1] = { id: 50, toy: true, look: 'coconut' };
    expect(collectToys(b).hits).toEqual([{ pos: at(1, 1), item: 'coconut', left: 0 }]);
  });

  it('cannon: loads from its character and then fires its row and column', () => {
    // A cannon loaded with captains (needs 3). Clearing C C C loads it; then it fires.
    const b = parseBoard(['WNoMB', 'CCCDN', 'MDWBC', 'NBMWD']);
    const r = resolveCascades(b, createRng(4), {});
    const volley = r.steps.find((s) => s.hits.some((h) => h.item === 'cannon'));
    expect(volley).toBeDefined();
    expect(volley!.fires[0][0]).toMatchObject({ kind: 'cross', origin: at(0, 2) });
    expect(r.board.cells.flat().some((p) => p?.item === 'cannon')).toBe(false);
  });

  it('crab: each hit walks it a square toward the rock pool; home is collected', () => {
    const dock = ['....x'];
    let b = parseBoard(['CrWMN', 'CDBWD'], undefined, undefined, undefined, { dock: ['.....', '....x'] });
    const r = clearMatches(b, [group('captain', [at(0, 0)])]);
    expect(r.hits[0]).toMatchObject({ item: 'crabStep', to: at(1, 1) });
    expect(getPiece(r.board, at(1, 1))).toMatchObject({ item: 'crab' });
    b = parseBoard(['CCCr', 'MWDB'], undefined, undefined, undefined, { dock: ['....', '...x'] });
    const home = clearMatches(b, [group('captain', [at(0, 2)])]);
    expect(home.hits[0]).toMatchObject({ item: 'crab', left: 0, to: at(1, 3) });
    expect(home.board.cells.flat().some((p) => p?.item === 'crab')).toBe(false);
    expect(dock).toHaveLength(1);
  });

  it("crab: stepping into the square where a match's booster appears swaps with the booster (never loses either)", () => {
    // C C C C makes a rocket at (0, 1); the crab below steps up toward the rock pool at (0, 0).
    const b = parseBoard(['CCCCW', '#rDNB', 'DNBWM'], undefined, undefined, undefined, { dock: ['x....', '.....', '.....'] });
    const group: MatchGroup = { type: 'captain', cells: [at(0, 0), at(0, 1), at(0, 2), at(0, 3)], runs: [{ cells: [at(0, 0), at(0, 1), at(0, 2), at(0, 3)], orientation: 'horizontal' }] as never, squares: [] };
    const r = clearMatches(b, [group], [at(0, 1)]);
    expect(r.created).toHaveLength(1);
    expect(getPiece(r.board, at(0, 1))).toMatchObject({ item: 'crab' });
    expect(getPiece(r.board, at(1, 1))).toMatchObject({ booster: r.created[0].piece.booster });
  });

  it('jellyfish: each hit makes it drift away; the third catches it', () => {
    const b = parseBoard(['CCCj', 'MWDB', 'DBNW', 'NWMC']);
    const r = clearMatches(b, [group('captain', [at(0, 2)])], [], createRng(3));
    const hit = r.hits[0];
    expect(hit).toMatchObject({ item: 'jelly', left: 2 });
    expect(hit.to).toBeDefined();
    expect(getPiece(r.board, hit.to!)).toMatchObject({ item: 'jelly', hp: 2 });
    expect(Math.abs(hit.to!.row - 0) + Math.abs(hit.to!.col - 3)).toBeGreaterThan(1);
  });

  it('soap: slides onto a neighbor and leaves suds, which wash off like sand', () => {
    const b = parseBoard(['CWMDN', 'DNaWC', 'MCWBW', 'WBNCM']); // has a move (W down into row 2)
    const s = slideSoap(b, createRng(2));
    expect(s.slid).toHaveLength(1);
    expect(s.sudsAdded).toBe(1);
    expect(s.board.suds?.[1][2]).toBe(true);
    const r = clearMatches(s.board, [group('captain', [at(1, 2)])]);
    expect(kinds(r.hits)).toContain('suds');
  });

  it('clam: feeds the square below it, sometimes with a pearl', () => {
    const b = parseBoard(['q', '.', 'C']);
    b.pearlsToSpawn = 5;
    let pearls = 0;
    for (let seed = 1; seed <= 30; seed++) {
      const { board, spawns } = dropAndRefill(b, createRng(seed));
      expect(spawns[0].from).toEqual(at(0, 0));
      if (board.cells[1][0]?.toy) pearls++;
    }
    expect(pearls).toBeGreaterThan(0);
    const c = parseBoard(['CW', 'Mt']);
    c.cells[1][1] = { id: 60, toy: true, look: 'pearl' };
    expect(collectToys(c).hits[0]).toMatchObject({ item: 'pearl' });
  });

  it('currents: pieces flow toward the current and come in from the far side', () => {
    const b = parseBoard(['.CW', 'M.D']);
    b.flow = 'left';
    const { board, falls, spawns } = dropAndRefill(b, createRng(1));
    expect(board.cells[0][0]?.type).toBe('captain');
    expect(board.cells[0][1]?.type).toBe('cow');
    expect(board.cells[1][1]?.type).toBe('bigDino');
    expect(falls).toContainEqual({ id: 1, from: at(0, 1), to: at(0, 0) });
    expect(spawns.every((s) => s.from.col >= 3)).toBe(true); // from off the right edge
    expect(board.flow).toBe('left');
    const up = parseBoard(['tC', 'WM']);
    up.flow = 'up';
    expect(collectToys(up).hits).toEqual([{ pos: at(0, 0), item: 'toy', left: 0 }]);
  });

  it('whirlpools: a piece at the bottom of one column comes out at the top of another', () => {
    const b = parseBoard(['C.', 'W.', 'MD']);
    b.portals = [{ from: at(2, 0), to: at(0, 1) }];
    b.cells[2][0] = null; // the M left; C and W fall, the bottom one goes through
    const { board, falls } = dropAndRefill(b, createRng(1));
    expect(board.cells.flat().every(Boolean)).toBe(true);
    expect(falls.some((f) => f.via)).toBe(true);
  });

  it('puzzle squares: placed by a match of their character, or by any blast', () => {
    const b = parseBoard(['CCCW', 'MNDB'], undefined, undefined, undefined, { jigsaw: ['CW..', '.N..'] });
    const r = clearMatches(b, [group('captain', [at(0, 0), at(0, 1), at(0, 2)])]);
    expect(r.hits.filter((h) => h.item === 'jigsaw').map((h) => h.pos)).toEqual([at(0, 0)]);
    const blast = rocket(parseBoard(['WNMB', 'C-DN'], undefined, undefined, undefined, { jigsaw: ['....', '..CW'] }), at(1, 1));
    expect(blast.hits.filter((h) => h.item === 'jigsaw')).toHaveLength(2);
  });

  it('makes fair boards with every newer item', () => {
    for (let seed = 1; seed <= 10; seed++) {
      const b = createItemBoard(createRng(seed), { rows: 8, cols: 8 }, {
        big: [
          { pos: at(1, 1), item: 'chest' }, { pos: at(1, 6), item: 'castle' }, { pos: at(3, 3), item: 'gift' },
          { pos: at(5, 2), item: 'cannon' }, { pos: at(6, 5), item: 'crab' }, { pos: at(0, 4), item: 'clam' },
        ],
        dock: [at(7, 7)],
        jigsaw: [{ pos: at(4, 4), type: 'cow' }],
        pearls: 3,
      });
      expect(isFairBoard(b)).toBe(true);
      expect(getPiece(b, at(5, 2))).toMatchObject({ item: 'cannon', need: 12 });
      expect(getPiece(b, at(3, 3))).toHaveProperty('prize');
      expect(b.dock?.[7][7]).toBe(true);
      expect(b.pearlsToSpawn).toBe(3);
    }
  });
});
