import type { Board, ClearedPiece, Fall, Piece, Pos, ShuffleResult, Spawn, Swap } from '../engine';
import { PIECE_NAME, POP_COLOR, TILE_TINT, pieceUrl, type Frame } from './assets';
import { Particles } from './particles';
import { TIMING } from './timing';

interface PieceEl {
  piece: Piece;
  pos: Pos;
  el: HTMLDivElement; // positioned with translate (moves)
  tile: HTMLDivElement; // the rounded tile inside (pops, wiggles, selection)
  img: HTMLImageElement;
}

const wait = (ms: number) => new Promise<void>((r) => window.setTimeout(r, ms));

/**
 * Draws the board as DOM tiles moved with CSS transforms. It only animates what the
 * engine already decided; it never changes game state itself.
 */
export class BoardView {
  readonly el: HTMLDivElement;
  private cellsLayer: HTMLDivElement;
  private layer: HTMLDivElement;
  private fxLayer: HTMLDivElement;
  private particles: Particles;
  private pieces = new Map<number, PieceEl>();
  private board: Board | null = null;
  private selected: Pos | null = null;
  private hint: Swap | null = null;
  cell = 48;

  constructor(host: HTMLElement) {
    this.el = document.createElement('div');
    this.el.className = 'board';
    this.cellsLayer = document.createElement('div');
    this.cellsLayer.className = 'board-cells';
    this.layer = document.createElement('div');
    this.layer.className = 'board-pieces';
    const canvas = document.createElement('canvas');
    canvas.className = 'board-particles';
    this.fxLayer = document.createElement('div');
    this.fxLayer.className = 'board-fx';
    this.el.append(this.cellsLayer, this.layer, canvas, this.fxLayer);
    host.append(this.el);
    this.particles = new Particles(canvas);
  }

  get rows(): number {
    return this.board?.rows ?? 0;
  }

  get cols(): number {
    return this.board?.cols ?? 0;
  }

  private xy(pos: { row: number; col: number }) {
    return { x: pos.col * this.cell, y: pos.row * this.cell };
  }

  private transform(pos: { row: number; col: number }): string {
    const { x, y } = this.xy(pos);
    return `translate3d(${x}px, ${y}px, 0)`;
  }

  setCellSize(cell: number): void {
    this.cell = cell;
    this.el.style.setProperty('--cell', `${cell}px`);
    this.el.style.width = `${cell * this.cols}px`;
    this.el.style.height = `${cell * this.rows}px`;
    this.particles.resize(cell * this.cols, cell * this.rows);
    for (const p of this.pieces.values()) p.el.style.transform = this.transform(p.pos);
  }

  /** Draw a board from scratch, no animation. */
  render(board: Board): void {
    this.board = board;
    this.layer.replaceChildren();
    this.pieces.clear();
    this.cellsLayer.replaceChildren();
    for (let row = 0; row < board.rows; row++) {
      for (let col = 0; col < board.cols; col++) {
        if (!board.playable[row][col]) continue;
        const c = document.createElement('div');
        c.className = (row + col) % 2 === 0 ? 'cell' : 'cell cell-alt';
        c.style.transform = this.transform({ row, col });
        this.cellsLayer.append(c);
      }
    }
    this.setCellSize(this.cell);
    this.sync(board, false);
  }

  /** Make the tiles match the board exactly (a no-op when the animations already got it right). */
  sync(board: Board, countFixes = true): void {
    this.board = board;
    const seen = new Set<number>();
    for (let row = 0; row < board.rows; row++) {
      for (let col = 0; col < board.cols; col++) {
        const piece = board.cells[row][col];
        if (!piece) continue;
        seen.add(piece.id);
        let p = this.pieces.get(piece.id);
        if (!p) {
          p = this.createPiece(piece, { row, col });
          if (countFixes) this.syncFixes++;
        } else if (p.pos.row !== row || p.pos.col !== col) {
          if (countFixes) this.syncFixes++;
        }
        p.pos = { row, col };
        p.el.style.transform = this.transform(p.pos);
      }
    }
    for (const [id, p] of this.pieces) {
      if (!seen.has(id)) {
        p.el.remove();
        this.pieces.delete(id);
        if (countFixes) this.syncFixes++;
      }
    }
    this.applySelection();
  }

  /** How many tiles sync() had to correct. Stays 0 when the animations are right (checked in dev). */
  syncFixes = 0;

  private createPiece(piece: Piece, pos: Pos): PieceEl {
    const el = document.createElement('div');
    el.className = 'piece';
    el.style.transform = this.transform(pos);
    const tile = document.createElement('div');
    tile.className = 'tile';
    tile.style.background = TILE_TINT[piece.type];
    const img = document.createElement('img');
    img.alt = PIECE_NAME[piece.type];
    img.draggable = false;
    img.src = pieceUrl(piece.type);
    tile.append(img);
    el.append(tile);
    this.layer.append(el);
    const p: PieceEl = { piece, pos, el, tile, img };
    this.pieces.set(piece.id, p);
    return p;
  }

  private at(pos: Pos): PieceEl | undefined {
    for (const p of this.pieces.values()) if (p.pos.row === pos.row && p.pos.col === pos.col) return p;
    return undefined;
  }

  hasPiece(pos: Pos): boolean {
    return this.at(pos) !== undefined;
  }

  private setFrame(p: PieceEl, frame: Frame): void {
    p.img.src = pieceUrl(p.piece.type, frame);
  }

  /** Slide an element between cells. The final transform is set first so nothing snaps back. */
  private move(p: PieceEl, from: { row: number; col: number }, to: Pos, keyframes: Keyframe[] | null, options: KeyframeAnimationOptions): Promise<void> {
    p.pos = to;
    p.el.style.transform = this.transform(to);
    const frames = keyframes ?? [{ transform: this.transform(from) }, { transform: this.transform(to) }];
    return p.el.animate(frames, options).finished.then(() => undefined, () => undefined);
  }

  // ---- input feedback ------------------------------------------------------------------

  /** Convert a pointer position to board-local CSS px. */
  localPoint(clientX: number, clientY: number): { x: number; y: number } {
    const r = this.el.getBoundingClientRect();
    return { x: clientX - r.left, y: clientY - r.top };
  }

  select(pos: Pos | null): void {
    this.selected = pos;
    this.applySelection();
  }

  showHint(hint: Swap | null): void {
    this.hint = hint;
    this.applySelection();
  }

  private applySelection(): void {
    const sel = this.selected ? this.at(this.selected) : undefined;
    const hintEls = this.hint ? [this.at(this.hint.a), this.at(this.hint.b)] : [];
    for (const p of this.pieces.values()) {
      p.tile.classList.toggle('selected', p === sel);
      p.tile.classList.toggle('hint', hintEls.includes(p));
    }
  }

  /** A random piece blinks. Purely cosmetic. */
  blink(): void {
    const all = [...this.pieces.values()];
    if (all.length === 0) return;
    const p = all[Math.floor(Math.random() * all.length)];
    this.setFrame(p, 'blink');
    window.setTimeout(() => {
      if (this.pieces.get(p.piece.id) === p && !p.tile.classList.contains('popping')) this.setFrame(p, 'idle');
    }, TIMING.blinkMs);
  }

  // ---- move animations -----------------------------------------------------------------

  /** Swap the tiles in two cells (also used, a second time, to snap a bad swap back). */
  async swap(a: Pos, b: Pos): Promise<void> {
    const pa = this.at(a);
    const pb = this.at(b);
    if (!pa || !pb) return;
    const opts = { duration: TIMING.swapMs, easing: 'cubic-bezier(.4, 0, .2, 1)' };
    pa.el.style.zIndex = '2';
    await Promise.all([this.move(pa, a, b, null, opts), this.move(pb, b, a, null, opts)]);
    pa.el.style.zIndex = '';
  }

  /** Matched pieces smile, then pop into particles. */
  async clear(cleared: ClearedPiece[]): Promise<void> {
    const targets = cleared.map((c) => this.pieces.get(c.piece.id)).filter((p): p is PieceEl => !!p);
    for (const p of targets) {
      this.setFrame(p, 'happy');
      p.tile.classList.add('popping');
    }
    await wait(TIMING.happyMs);
    const pops = targets.map((p) => {
      const { x, y } = this.xy(p.pos);
      this.particles.burst(x + this.cell / 2, y + this.cell / 2, POP_COLOR[p.piece.type], this.cell);
      return p.tile
        .animate(
          [
            { transform: 'scale(1)', opacity: 1 },
            { transform: 'scale(1.18)', opacity: 1, offset: 0.35 },
            { transform: 'scale(0.2)', opacity: 0 },
          ],
          { duration: TIMING.popMs, easing: 'ease-in', fill: 'forwards' },
        )
        .finished.catch(() => undefined);
    });
    await Promise.all(pops);
    for (const p of targets) {
      p.el.remove();
      this.pieces.delete(p.piece.id);
    }
  }

  /** Pieces fall into the gaps and new ones drop in from above, landing with a small bounce. */
  async drop(falls: Fall[], spawns: Spawn[]): Promise<void> {
    const bounce = (from: { row: number; col: number }, to: Pos): Keyframe[] => {
      const lift = { row: to.row - 0.1, col: to.col };
      return [
        { transform: this.transform(from), offset: 0, easing: 'cubic-bezier(.5, 0, 1, 1)' },
        { transform: this.transform(to), offset: 0.74, easing: 'ease-out' },
        { transform: this.transform(lift), offset: 0.87, easing: 'ease-in' },
        { transform: this.transform(to), offset: 1 },
      ];
    };
    const duration = (cells: number) =>
      Math.min(TIMING.fallBaseMs + TIMING.fallPerCellMs * cells, TIMING.fallMaxMs);

    const moves: Promise<void>[] = [];
    for (const f of falls) {
      const p = this.pieces.get(f.id);
      if (!p) continue;
      moves.push(this.move(p, f.from, f.to, bounce(f.from, f.to), { duration: duration(f.to.row - f.from.row) }));
    }
    for (const s of spawns) {
      const p = this.createPiece(s.piece, s.pos);
      const from = { row: s.fromRow, col: s.pos.col };
      moves.push(this.move(p, from, s.pos, bounce(from, s.pos), { duration: duration(s.pos.row - s.fromRow) }));
    }
    await Promise.all(moves);
  }

  /** Mix the tiles up into their new places (or swap in a fresh set if the pieces changed). */
  async shuffle(result: ShuffleResult): Promise<void> {
    const board = result.board;
    if (result.method === 'regenerated') {
      await Promise.all(
        [...this.pieces.values()].map((p) =>
          p.tile.animate([{ transform: 'scale(1)' }, { transform: 'scale(0)' }], { duration: 200, fill: 'forwards' }).finished,
        ),
      );
      this.render(board);
      await Promise.all(
        [...this.pieces.values()].map((p) =>
          p.tile.animate([{ transform: 'scale(0)' }, { transform: 'scale(1)' }], { duration: 240, easing: 'ease-out' }).finished,
        ),
      );
      return;
    }
    const moves: Promise<void>[] = [];
    for (let row = 0; row < board.rows; row++) {
      for (let col = 0; col < board.cols; col++) {
        const piece = board.cells[row][col];
        const p = piece && this.pieces.get(piece.id);
        if (!p) continue;
        const from = p.pos;
        const to = { row, col };
        const mid = { row: (from.row + to.row) / 2, col: (from.col + to.col) / 2 };
        moves.push(
          this.move(
            p,
            from,
            to,
            [
              { transform: `${this.transform(from)} scale(1)` },
              { transform: `${this.transform(mid)} scale(0.6)` },
              { transform: `${this.transform(to)} scale(1)` },
            ],
            { duration: TIMING.shuffleMs, easing: 'ease-in-out' },
          ),
        );
      }
    }
    await Promise.all(moves);
    this.sync(board);
  }

  /** A "+30" that floats up from the middle of the cleared pieces. */
  floatText(cells: Pos[], text: string): void {
    if (cells.length === 0) return;
    const row = cells.reduce((s, c) => s + c.row, 0) / cells.length;
    const col = cells.reduce((s, c) => s + c.col, 0) / cells.length;
    const label = document.createElement('div');
    label.className = 'float-text';
    label.textContent = text;
    const { x, y } = this.xy({ row, col });
    label.style.left = `${x + this.cell / 2}px`;
    label.style.top = `${y + this.cell / 2}px`;
    this.fxLayer.append(label);
    label
      .animate(
        [
          { transform: 'translate(-50%, -50%) scale(0.6)', opacity: 0 },
          { transform: 'translate(-50%, -90%) scale(1.1)', opacity: 1, offset: 0.25 },
          { transform: 'translate(-50%, -180%) scale(1)', opacity: 0 },
        ],
        { duration: 900, easing: 'ease-out' },
      )
      .finished.finally(() => label.remove());
  }
}
