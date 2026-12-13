import type {
  Board,
  ClearedPiece,
  Conversion,
  CreatedBooster,
  Fall,
  FireEvent,
  ItemHit,
  Orientation,
  PanelTool,
  Piece,
  Pos,
  ShuffleResult,
  Spawn,
  Swap,
} from '../engine';
import { PIECE_NAME, POP_COLOR, TILE_TINT, pieceUrl, type Frame } from './assets';
import { BOOSTER_NAME, boosterSvg } from './booster-art';
import { Particles } from './particles';
import { toolSvg } from './tool-art';
import { BUBBLE_SVG, crateSvg, PAINT, PAINT_CAN_SVG, SEAWEED_SVG, TOY_SVG } from './item-art';
import { TIMING } from './timing';
import { bigItemName, bigItemSvg, toyLook } from './big-item-art';

/** What a piece looks like right now (redraw the tile when it changes). */
const look = (p: Piece) =>
  p.item !== undefined ? `${p.item}:${p.hp}:${p.locked ? 1 : 0}:${p.need ?? ''}` : `${p.crate ?? ''}:${p.bubble ? 1 : 0}`;

interface PieceEl {
  piece: Piece;
  pos: Pos;
  el: HTMLDivElement; // positioned with translate (moves)
  tile: HTMLDivElement; // the rounded tile inside (pops, wiggles, selection)
  img: HTMLImageElement | null; // character art (boosters are inline SVG instead)
}

const wait = (ms: number) => new Promise<void>((r) => window.setTimeout(r, ms));
const done = (a: Animation) => a.finished.then(() => undefined, () => undefined);
const BOOSTER_POP = '#FFE27A';
/** Particle colors for the newer items. */
const BIG_POP: Record<string, string> = {
  chest: '#FFC928', castle: '#F2D59A', safe: '#FFC928', trunk: '#3D8CC4', gift: '#FF6B9A', pinata: '#B07BFF', palm: '#3FAE5A',
  cannon: '#9AA8B8', crab: '#F05A40', jelly: '#FF9FD6', soap: '#C6F4EB', clam: '#F6D2E8',
};

/**
 * Draws the board as DOM tiles moved with CSS transforms. It only animates what the
 * engine already decided; it never changes game state itself.
 */
export class BoardView {
  readonly el: HTMLDivElement;
  private cellsLayer: HTMLDivElement;
  private layer: HTMLDivElement;
  private fxLayer: HTMLDivElement;
  private previewEl: HTMLDivElement | null = null;
  private particles: Particles;
  private pieces = new Map<number, PieceEl>();
  private cellEls = new Map<number, HTMLDivElement>();
  private board: Board | null = null;
  private selected: Pos | null = null;
  private hint: Swap | null = null;
  cell = 48;
  /** How many tiles sync() had to correct. Stays 0 when the animations are right (checked in dev). */
  syncFixes = 0;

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

  private center(pos: { row: number; col: number }) {
    return { x: (pos.col + 0.5) * this.cell, y: (pos.row + 0.5) * this.cell };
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
    // The squares (and their sand) move with the pieces, or they drift apart when the board resizes.
    for (const [k, c] of this.cellEls) c.style.transform = this.transform({ row: Math.floor(k / this.cols), col: k % this.cols });
  }

  /** Draw a board from scratch, no animation. */
  render(board: Board): void {
    this.board = board;
    this.layer.replaceChildren();
    this.pieces.clear();
    this.cellsLayer.replaceChildren();
    this.cellEls.clear();
    for (let row = 0; row < board.rows; row++) {
      for (let col = 0; col < board.cols; col++) {
        if (!board.playable[row][col]) continue;
        const c = document.createElement('div');
        c.className = (row + col) % 2 === 0 ? 'cell' : 'cell cell-alt';
        c.style.transform = this.transform({ row, col });
        if (board.dock?.[row][col]) c.classList.add('dock');
        const whirl = board.portals?.find((w) => (w.from.row === row && w.from.col === col) || (w.to.row === row && w.to.col === col));
        if (whirl) c.classList.add(whirl.from.row === row && whirl.from.col === col ? 'whirl-in' : 'whirl-out');
        this.cellsLayer.append(c);
        this.cellEls.set(row * board.cols + col, c);
      }
    }
    this.el.querySelector('.board-flow')?.remove();
    if (board.flow && board.flow !== 'down') {
      const flow = document.createElement('div');
      flow.className = `board-flow flow-${board.flow}`;
      flow.setAttribute('aria-hidden', 'true');
      this.el.append(flow);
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
        if (look(p.piece) !== look(piece)) this.dressItem(p, piece);
      }
    }
    // Sand lives on the cells, under the pieces (which sit a little smaller so it shows).
    for (const [k, c] of this.cellEls) {
      const sandy = !!board.sand?.[Math.floor(k / board.cols)]?.[k % board.cols];
      c.classList.toggle('sand', sandy);
      c.classList.toggle('painted', !!board.paint?.[Math.floor(k / board.cols)]?.[k % board.cols]);
      c.classList.toggle('suds', !!board.suds?.[Math.floor(k / board.cols)]?.[k % board.cols]);
      this.setJigsaw(c, board.jigsaw?.[Math.floor(k / board.cols)]?.[k % board.cols] ?? null);
    }
    for (const p of this.pieces.values()) p.el.classList.toggle('on-sand', !!board.sand?.[p.pos.row]?.[p.pos.col]);
    for (const [id, p] of this.pieces) {
      if (!seen.has(id)) {
        p.el.remove();
        this.pieces.delete(id);
        if (countFixes) this.syncFixes++;
      }
    }
    this.applySelection();
  }

  /** A puzzle square shows the character whose match places it. */
  private setJigsaw(c: HTMLDivElement, type: Piece['type'] | null): void {
    const want = type ?? '';
    if ((c.dataset.jigsaw ?? '') === want) return;
    c.dataset.jigsaw = want;
    c.classList.toggle('jigsaw', !!type);
    c.querySelector('.jigsaw-ghost')?.remove();
    if (!type) {
      c.style.removeProperty('--jig');
      return;
    }
    c.style.setProperty('--jig', TILE_TINT[type]);
    const ghost = document.createElement('img');
    ghost.className = 'jigsaw-ghost';
    ghost.alt = '';
    ghost.src = pieceUrl(type);
    c.append(ghost);
  }

  private createPiece(piece: Piece, pos: Pos): PieceEl {
    const el = document.createElement('div');
    el.className = 'piece';
    el.style.transform = this.transform(pos);
    const tile = document.createElement('div');
    let img: HTMLImageElement | null = null;
    const toyish = toyLook(piece);
    if (piece.item !== undefined) {
      tile.className = `tile item-tile big big-${piece.item}`;
      tile.innerHTML = bigItemSvg(piece);
      tile.setAttribute('role', 'img');
      tile.setAttribute('aria-label', bigItemName(piece));
      if (piece.item === 'cannon') this.dressCannon(tile, piece);
    } else if (toyish) {
      tile.className = `tile item-tile toy ${piece.toy ? (piece.look ?? '') : ''}`;
      tile.innerHTML = toyish.svg;
      tile.setAttribute('role', 'img');
      tile.setAttribute('aria-label', toyish.name);
    } else if (piece.toy || piece.seaweed) {
      tile.className = `tile item-tile ${piece.toy ? 'toy' : 'seaweed'}`;
      tile.innerHTML = piece.toy ? TOY_SVG : SEAWEED_SVG;
      tile.setAttribute('role', 'img');
      tile.setAttribute('aria-label', piece.toy ? 'Lost toy boat' : 'Seaweed');
    } else if (piece.paintCan) {
      tile.className = 'tile item-tile paint-can';
      tile.innerHTML = PAINT_CAN_SVG;
      tile.setAttribute('role', 'img');
      tile.setAttribute('aria-label', 'Paint can');
    } else if (piece.crate !== undefined) {
      tile.className = 'tile crate';
      tile.innerHTML = crateSvg(piece.crate);
      tile.setAttribute('role', 'img');
      tile.setAttribute('aria-label', `Toy crate, ${piece.crate} ${piece.crate === 1 ? 'layer' : 'layers'}`);
    } else if (piece.booster) {
      tile.className = `tile booster booster-${piece.booster}`;
      tile.innerHTML = boosterSvg(piece.booster, piece.orientation);
      tile.setAttribute('role', 'img');
      tile.setAttribute('aria-label', BOOSTER_NAME[piece.booster]);
    } else if (piece.type) {
      tile.className = 'tile';
      tile.style.background = TILE_TINT[piece.type];
      img = document.createElement('img');
      img.alt = PIECE_NAME[piece.type];
      img.draggable = false;
      img.src = pieceUrl(piece.type);
      tile.append(img);
    }
    el.append(tile);
    this.layer.append(el);
    const p: PieceEl = { piece, pos, el, tile, img };
    if (piece.bubble) this.dressItem(p, piece);
    this.pieces.set(piece.id, p);
    return p;
  }

  /** Seaweed creeps onto a piece: the piece is swapped for a seaweed tile that grows in. */
  async growSeaweed(pos: Pos, piece: Piece): Promise<void> {
    const old = this.at(pos);
    if (old) {
      old.el.remove();
      this.pieces.delete(old.piece.id);
    }
    const p = this.createPiece(piece, pos);
    await done(p.tile.animate([{ transform: 'scale(0.2) rotate(-30deg)' }, { transform: 'scale(1.15) rotate(6deg)', offset: 0.7 }, { transform: 'scale(1)' }], { duration: 380, easing: 'ease-out' }));
  }

  /** A cannon's load: the character it wants and how many more. */
  private dressCannon(tile: HTMLDivElement, piece: Piece): void {
    if (piece.item !== 'cannon' || !piece.ammo) return;
    const tag = document.createElement('div');
    tag.className = 'cannon-load';
    const img = document.createElement('img');
    img.src = pieceUrl(piece.ammo);
    img.alt = '';
    const n = document.createElement('span');
    n.textContent = String(piece.need ?? 0);
    tag.append(img, n);
    tile.append(tag);
  }

  /** Show a crate's current layers, or add/remove a piece's bubble. */
  private dressItem(p: PieceEl, piece: Piece): void {
    p.piece = piece;
    if (piece.item !== undefined) {
      p.tile.innerHTML = bigItemSvg(piece);
      p.tile.setAttribute('aria-label', bigItemName(piece));
      if (piece.item === 'cannon') this.dressCannon(p.tile, piece);
      return;
    }
    if (piece.crate !== undefined) {
      p.tile.innerHTML = crateSvg(piece.crate);
      p.tile.setAttribute('aria-label', `Toy crate, ${piece.crate} ${piece.crate === 1 ? 'layer' : 'layers'}`);
      return;
    }
    const cover = p.el.querySelector('.bubble-cover');
    if (piece.bubble && !cover) {
      const b = document.createElement('div');
      b.className = 'bubble-cover';
      b.innerHTML = BUBBLE_SVG;
      p.el.append(b);
    } else if (!piece.bubble && cover) {
      cover.remove();
    }
  }

  /**
   * Item hits: crates shake and lose a layer (or burst into planks), bubbles pop, sand washes
   * away. Runs after a step's pieces have cleared, before anything falls.
   */
  async hitItems(hits: ItemHit[]): Promise<void> {
    if (hits.length === 0) return;
    // Paint from a bursting can runs out along its row and column, nearest squares first.
    const cans = hits.filter((h) => h.item === 'paintCan').map((h) => h.pos);
    const paintDelay = (pos: Pos) => {
      const d = cans.map((c) => (c.row === pos.row || c.col === pos.col ? Math.abs(c.row - pos.row) + Math.abs(c.col - pos.col) : Infinity));
      const near = Math.min(...d);
      return Number.isFinite(near) ? 120 + near * 45 : 0;
    };
    await Promise.all(
      hits.map(async (hit) => {
        const { x, y } = this.center(hit.pos);
        if (hit.item === 'suds' || hit.item === 'jigsaw') {
          const c = this.cellEls.get(hit.pos.row * this.cols + hit.pos.col);
          if (hit.item === 'suds') c?.classList.remove('suds');
          else if (c) this.setJigsaw(c, null);
          this.particles.burst(x, y, hit.item === 'suds' ? '#E8FBFF' : '#FFD21F', this.cell, 10);
          return;
        }
        if (hit.item === 'paint') {
          await wait(paintDelay(hit.pos));
          const c = this.cellEls.get(hit.pos.row * this.cols + hit.pos.col);
          c?.classList.add('painted');
          if (c) await done(c.animate([{ filter: 'brightness(1.6)' }, { filter: 'brightness(1)' }], { duration: 260, easing: 'ease-out' }));
          return;
        }
        if (hit.item === 'sand') {
          const c = this.cellEls.get(hit.pos.row * this.cols + hit.pos.col);
          c?.classList.remove('sand');
          this.at(hit.pos)?.el.classList.remove('on-sand');
          this.particles.burst(x, y, '#9FD8FF', this.cell, 10);
          return;
        }
        const p = this.at(hit.pos);
        if (!p) return;
        if (hit.item === 'toy' || hit.item === 'coconut' || hit.item === 'pearl') {
          // Home! The boat (coconut, pearl) leaves the board over the edge the pieces flow to.
          const flow = this.board?.flow ?? 'down';
          const off = { down: [1.2, 0], up: [-1.2, 0], left: [0, -1.2], right: [0, 1.2] }[flow];
          await done(p.el.animate([{ transform: this.transform(hit.pos), opacity: 1 }, { transform: `${this.transform({ row: hit.pos.row + off[0], col: hit.pos.col + off[1] })} rotate(12deg)`, opacity: 0 }], { duration: 420, easing: 'ease-in' }));
          this.particles.burst(x, y, '#FFD21F', this.cell, 14);
          p.el.remove();
          this.pieces.delete(p.piece.id);
          return;
        }
        if (hit.to && (hit.item === 'crabStep' || hit.item === 'crab' || hit.item === 'jelly')) {
          await this.walk(p, hit.pos, hit.to, hit.item === 'jelly');
          if (hit.item === 'crab') {
            this.particles.burst(this.center(hit.to).x, this.center(hit.to).y, '#9FD8FF', this.cell, 16);
            await done(p.tile.animate([{ transform: 'scale(1)', opacity: 1 }, { transform: 'scale(0.3) translateY(30%)', opacity: 0 }], { duration: 260, easing: 'ease-in' }));
            p.el.remove();
            this.pieces.delete(p.piece.id);
          } else if (hit.rest !== undefined && p.piece.item !== undefined) {
            this.dressItem(p, { ...p.piece, hp: hit.rest });
          }
          return;
        }
        if (hit.becomes) {
          // Gifts and piñatas burst into their prize; palm leaves fall away from a coconut.
          this.particles.burst(x, y, p.piece.item ? BIG_POP[p.piece.item] : BOOSTER_POP, this.cell, 18);
          await done(p.tile.animate([{ transform: 'scale(1)', opacity: 1 }, { transform: 'scale(1.3) rotate(10deg)', opacity: 0 }], { duration: 220, easing: 'ease-in' }));
          p.el.remove();
          this.pieces.delete(p.piece.id);
          const n = this.createPiece(hit.becomes, hit.pos);
          await done(n.tile.animate([{ transform: 'scale(0.2)' }, { transform: 'scale(1.25)', offset: 0.6 }, { transform: 'scale(1)' }], { duration: 300, easing: 'ease-out' }));
          return;
        }
        if (p.piece.item !== undefined) {
          const color = hit.item === 'coin' || hit.item === 'gold' ? '#FFC928' : BIG_POP[p.piece.item];
          const gone = hit.rest === 0 || (hit.rest === undefined && hit.left === 0);
          this.particles.burst(x, y, color, this.cell, gone ? 16 : 9);
          if (gone) {
            await done(p.tile.animate([{ transform: 'scale(1)', opacity: 1 }, { transform: 'scale(1.25) rotate(-8deg)', opacity: 0 }], { duration: 260, easing: 'ease-in' }));
            p.el.remove();
            this.pieces.delete(p.piece.id);
            return;
          }
          await done(p.tile.animate([{ transform: 'rotate(0)' }, { transform: 'rotate(-8deg) scale(0.92)' }, { transform: 'rotate(6deg)' }, { transform: 'rotate(0)' }], { duration: 260 }));
          if (hit.item === 'safe') this.dressItem(p, { ...p.piece, locked: false });
          else if (hit.rest !== undefined) this.dressItem(p, { ...p.piece, hp: hit.rest });
          return;
        }
        if (hit.item === 'paintCan') {
          this.particles.burst(x, y, PAINT.main, this.cell, 22);
          await done(p.tile.animate([{ transform: 'scale(1) rotate(0)', opacity: 1 }, { transform: 'scale(1.3) rotate(-12deg)', opacity: 1, offset: 0.5 }, { transform: 'scale(0.2) rotate(20deg)', opacity: 0 }], { duration: 300, easing: 'ease-in' }));
          p.el.remove();
          this.pieces.delete(p.piece.id);
          return;
        }
        if (hit.item === 'seaweed') {
          this.particles.burst(x, y, '#7BD88F', this.cell, 12);
          await done(p.tile.animate([{ transform: 'scale(1)', opacity: 1 }, { transform: 'scale(0.4) rotate(-20deg)', opacity: 0 }], { duration: 240, easing: 'ease-in' }));
          p.el.remove();
          this.pieces.delete(p.piece.id);
          return;
        }
        if (hit.item === 'bubble') {
          const cover = p.el.querySelector<HTMLElement>('.bubble-cover');
          this.particles.burst(x, y, '#D8F1FF', this.cell, 12);
          if (cover) await done(cover.animate([{ transform: 'scale(1)', opacity: 1 }, { transform: 'scale(1.35)', opacity: 0 }], { duration: 220, easing: 'ease-out' }));
          p.piece = { id: p.piece.id, type: p.piece.type! };
          cover?.remove();
          return;
        }
        // a crate
        this.particles.burst(x, y, '#C8904F', this.cell, hit.left === 0 ? 16 : 7);
        if (hit.left > 0) {
          await done(p.tile.animate([{ transform: 'rotate(0)' }, { transform: 'rotate(-8deg) scale(0.92)' }, { transform: 'rotate(6deg)' }, { transform: 'rotate(0)' }], { duration: 260 }));
          this.dressItem(p, { id: p.piece.id, crate: hit.left });
        } else {
          await done(p.tile.animate([{ transform: 'scale(1)', opacity: 1 }, { transform: 'scale(1.25) rotate(10deg)', opacity: 0 }], { duration: 240, easing: 'ease-in' }));
          p.el.remove();
          this.pieces.delete(p.piece.id);
        }
      }),
    );
  }

  /**
   * A crab scuttles (or a jellyfish drifts) from one square to another; the piece that was there
   * takes its old square.
   */
  private async walk(p: PieceEl, from: Pos, to: Pos, drift: boolean): Promise<void> {
    const other = this.at(to);
    if (drift) {
      const fade = p.tile.animate([{ opacity: 1, transform: 'scale(1)' }, { opacity: 0, transform: 'scale(0.6) translateY(-20%)' }], { duration: 180, fill: 'forwards' });
      await done(fade);
      fade.cancel(); // (a held end state would keep the tile invisible)
      p.pos = to;
      p.el.style.transform = this.transform(to);
      if (other && other !== p) {
        other.pos = from;
        other.el.style.transform = this.transform(from);
      }
      await done(p.tile.animate([{ opacity: 0, transform: 'scale(0.6) translateY(20%)' }, { opacity: 1, transform: 'scale(1)' }], { duration: 220, easing: 'ease-out' }));
      return;
    }
    const opts = { duration: 240, easing: 'cubic-bezier(.4, 0, .2, 1)' };
    await Promise.all([this.move(p, from, to, null, opts), other && other !== p ? this.move(other, to, from, null, opts) : Promise.resolve()]);
  }

  /** Soap bars slide onto a neighbor (who takes the soap's square), leaving suds behind. */
  async slideSoap(slid: { id: number; from: Pos; to: Pos }[]): Promise<void> {
    await Promise.all(
      slid.map(async (s) => {
        const p = this.pieces.get(s.id);
        if (!p) return;
        await this.walk(p, s.from, s.to, false);
        this.cellEls.get(s.from.row * this.cols + s.from.col)?.classList.add('suds');
      }),
    );
  }

  private at(pos: Pos): PieceEl | undefined {
    for (const p of this.pieces.values()) if (p.pos.row === pos.row && p.pos.col === pos.col) return p;
    return undefined;
  }

  hasPiece(pos: Pos): boolean {
    return this.at(pos) !== undefined;
  }

  isBooster(pos: Pos): boolean {
    return !!this.at(pos)?.piece.booster;
  }

  private setFrame(p: PieceEl, frame: Frame): void {
    if (!p.img || !p.piece.type) return;
    if (frame === 'grin' && p.piece.type !== 'bigDino') return;
    p.img.src = pieceUrl(p.piece.type, frame);
  }

  /** Slide an element between cells. The final transform is set first so nothing snaps back. */
  private move(p: PieceEl, from: { row: number; col: number }, to: Pos, keyframes: Keyframe[] | null, options: KeyframeAnimationOptions): Promise<void> {
    p.pos = to;
    p.el.style.transform = this.transform(to);
    const frames = keyframes ?? [{ transform: this.transform(from) }, { transform: this.transform(to) }];
    return done(p.el.animate(frames, options));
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

  /** A random character blinks. Purely cosmetic. */
  blink(): void {
    const all = [...this.pieces.values()].filter((p) => p.img);
    if (all.length === 0) return;
    const p = all[Math.floor(Math.random() * all.length)];
    this.setFrame(p, 'blink');
    window.setTimeout(() => {
      if (this.pieces.get(p.piece.id) === p && !p.tile.classList.contains('popping')) this.setFrame(p, 'idle');
    }, TIMING.blinkMs);
  }

  /** Big Dino grins while a bomb goes off. */
  dinoGrin(ms = 900): void {
    const dinos = [...this.pieces.values()].filter((p) => p.piece.type === 'bigDino');
    for (const p of dinos) this.setFrame(p, 'grin');
    window.setTimeout(() => {
      for (const p of dinos) if (this.pieces.get(p.piece.id) === p && !p.tile.classList.contains('popping')) this.setFrame(p, 'idle');
    }, ms);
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

  /** Pop one tile into particles and remove it. */
  private popOne(p: PieceEl): Promise<void> {
    p.tile.classList.add('popping');
    const { x, y } = this.center(p.pos);
    this.particles.burst(x, y, p.piece.type ? POP_COLOR[p.piece.type] : BOOSTER_POP, this.cell);
    return done(
      p.tile.animate(
        [
          { transform: 'scale(1)', opacity: 1 },
          { transform: 'scale(1.18)', opacity: 1, offset: 0.35 },
          { transform: 'scale(0.2)', opacity: 0 },
        ],
        { duration: TIMING.popMs, easing: 'ease-in', fill: 'forwards' },
      ),
    ).then(() => {
      p.el.remove();
      this.pieces.delete(p.piece.id);
    });
  }

  /** Pop cleared pieces, rippling out from `origin` (all at once without one). */
  private popCleared(cleared: ClearedPiece[], origin: Pos | null, msPerCell = 30): Promise<void> {
    return Promise.all(
      cleared.map(async (c) => {
        const p = this.pieces.get(c.piece.id);
        if (!p) return;
        if (origin) await wait(Math.hypot(c.pos.row - origin.row, c.pos.col - origin.col) * msPerCell);
        await this.popOne(p);
      }),
    ).then(() => undefined);
  }

  /**
   * Matched pieces smile, then pop. Pieces that make a booster (`gather`: piece id → the
   * booster's cell) slide together into that cell instead.
   */
  async clear(cleared: ClearedPiece[], gather: Map<number, Pos> = new Map()): Promise<void> {
    const targets = cleared.map((c) => this.pieces.get(c.piece.id)).filter((p): p is PieceEl => !!p);
    for (const p of targets) {
      this.setFrame(p, 'happy');
      p.tile.classList.add('popping');
    }
    await wait(TIMING.happyMs);
    await Promise.all(
      targets.map(async (p) => {
        const into = gather.get(p.piece.id);
        if (!into) return this.popOne(p);
        await this.move(p, p.pos, into, null, { duration: 150, easing: 'ease-in' });
        await done(p.tile.animate([{ transform: 'scale(1)' }, { transform: 'scale(0.4)', opacity: 0 }], { duration: 80, fill: 'forwards' }));
        p.el.remove();
        this.pieces.delete(p.piece.id);
      }),
    );
  }

  /** New boosters pop into place where a big match gathered. */
  async addBoosters(created: CreatedBooster[]): Promise<void> {
    await Promise.all(
      created.map((c) => {
        const p = this.createPiece(c.piece, c.pos);
        const { x, y } = this.center(c.pos);
        this.particles.burst(x, y, BOOSTER_POP, this.cell, 14);
        return done(
          p.tile.animate(
            [{ transform: 'scale(0.2)' }, { transform: 'scale(1.3)', offset: 0.6 }, { transform: 'scale(1)' }],
            { duration: 320, easing: 'ease-out' },
          ),
        );
      }),
    );
  }

  /** Rainbow combos: pieces of one type turn into boosters, one after another. */
  async convert(conversions: Conversion[]): Promise<void> {
    await Promise.all(
      conversions.map(async (c, i) => {
        await wait(i * 45);
        const old = this.pieces.get(c.from.id);
        old?.el.remove();
        this.pieces.delete(c.from.id);
        const p = this.createPiece(c.to, c.pos);
        await done(
          p.tile.animate(
            [{ transform: 'scale(0.4) rotate(-20deg)' }, { transform: 'scale(1.25) rotate(8deg)', offset: 0.6 }, { transform: 'scale(1) rotate(0)' }],
            { duration: 300, easing: 'ease-out' },
          ),
        );
      }),
    );
    await wait(150);
  }

  // ---- booster effects -----------------------------------------------------------------

  /** Fire every booster in one wave together. */
  async fireWave(wave: FireEvent[]): Promise<void> {
    await Promise.all(wave.map((e) => this.fire(e)));
  }

  private async fire(e: FireEvent): Promise<void> {
    switch (e.kind) {
      case 'rocket':
        this.streak(e.origin, e.orientation ?? 'horizontal');
        await this.popCleared(e.cleared, e.origin, 32);
        return;
      case 'cross':
        this.streak(e.origin, 'horizontal');
        this.streak(e.origin, 'vertical');
        await this.popCleared(e.cleared, e.origin, 32);
        return;
      case 'bigCross':
        for (const d of [-1, 0, 1]) {
          this.streak({ row: e.origin.row + d, col: e.origin.col }, 'horizontal');
          this.streak({ row: e.origin.row, col: e.origin.col + d }, 'vertical');
        }
        await this.popCleared(e.cleared, e.origin, 32);
        return;
      case 'bomb':
      case 'bigBomb':
        this.ring(e.origin, e.kind === 'bomb' ? 1.6 : 2.7);
        this.shake(e.kind === 'bomb' ? 4 : 8);
        await this.popCleared(e.cleared, e.origin, 45);
        return;
      case 'rainbow':
        await this.beams(e.origin, e.area);
        await this.popCleared(e.cleared, e.origin, 15);
        return;
      case 'board':
        this.flash();
        this.ring(e.origin, Math.max(this.rows, this.cols));
        this.shake(10);
        await this.popCleared(e.cleared, e.origin, 28);
        return;
      case 'pickaxe':
        await this.swingPickaxe(e.origin);
        this.ring(e.origin, 0.9);
        await this.popCleared(e.cleared, e.origin, 30);
        return;
      case 'anchor':
        await this.dropAnchor(e.origin);
        this.shake(4);
        await this.popCleared(e.cleared, { row: this.rows - 1, col: e.origin.col }, 30);
        return;
      case 'helicopter': {
        // Takeoff: the helicopter and the + of cells around it pop together, then it flies.
        const at = (p: Pos) => (c: ClearedPiece) => c.pos.row === p.row && c.pos.col === p.col;
        const takeoffCells = [e.origin, ...(e.launch ?? [])];
        const takeoff = e.cleared.filter((c) => takeoffCells.some((p) => at(p)(c)));
        const rest = e.cleared.filter((c) => !takeoff.includes(c));
        this.ring(e.origin, 1.3);
        await this.popCleared(takeoff, e.origin, 40);
        if (!e.target) return;
        await this.flyHelicopter(e.origin, e.target);
        if (e.carried === 'bomb') {
          this.ring(e.target, 1.6);
          this.shake(4);
        } else if (e.carried === 'rocket') {
          this.streak(e.target, e.orientation ?? 'horizontal');
        }
        await this.popCleared(rest, e.target, 35);
        return;
      }
    }
  }

  private fx(className: string, styles: Partial<CSSStyleDeclaration>): HTMLDivElement {
    const el = document.createElement('div');
    el.className = className;
    Object.assign(el.style, styles);
    this.fxLayer.append(el);
    return el;
  }

  /** A rocket trail shooting both ways along a row or column. */
  private streak(through: Pos, orientation: Orientation): void {
    if (through.row < 0 || through.row >= this.rows || through.col < 0 || through.col >= this.cols) return;
    const { x, y } = this.center(through);
    const horizontal = orientation === 'horizontal';
    const thick = this.cell * 0.42;
    const el = this.fx('fx-streak', horizontal
      ? { left: '0px', top: `${y - thick / 2}px`, width: `${this.cols * this.cell}px`, height: `${thick}px`, transformOrigin: `${x}px 50%` }
      : { top: '0px', left: `${x - thick / 2}px`, height: `${this.rows * this.cell}px`, width: `${thick}px`, transformOrigin: `50% ${y}px` });
    const axis = horizontal ? 'scaleX' : 'scaleY';
    el.animate(
      [
        { transform: `${axis}(0)`, opacity: 1 },
        { transform: `${axis}(1)`, opacity: 1, offset: 0.55 },
        { transform: `${axis}(1)`, opacity: 0 },
      ],
      { duration: 420, easing: 'ease-out' },
    ).finished.finally(() => el.remove());
    // Two little rockets fly off to the edges.
    for (const dir of [-1, 1]) {
      const size = this.cell * 0.8;
      const sprite = this.fx('fx-sprite', { width: `${size}px`, height: `${size}px`, left: `${x - size / 2}px`, top: `${y - size / 2}px` });
      sprite.innerHTML = boosterSvg('rocket', orientation);
      const dist = (horizontal ? this.cols : this.rows) * this.cell;
      const flip = horizontal ? (dir < 0 ? 'scaleX(-1)' : '') : dir > 0 ? 'scaleY(-1)' : '';
      const to = horizontal ? `translateX(${dir * dist}px)` : `translateY(${dir * dist}px)`;
      sprite
        .animate([{ transform: `translate(0, 0) ${flip}` }, { transform: `${to} ${flip}` }], { duration: 380, easing: 'ease-in' })
        .finished.finally(() => sprite.remove());
    }
  }

  /** The panel pick axe swings down onto a cell. */
  private async swingPickaxe(at: Pos): Promise<void> {
    const { x, y } = this.center(at);
    const size = this.cell * 1.3;
    const sprite = this.fx('fx-sprite fx-tool', { width: `${size}px`, height: `${size}px`, left: `${x - size * 0.2}px`, top: `${y - size * 0.95}px` });
    sprite.innerHTML = toolSvg('pickaxe');
    sprite.style.transformOrigin = '75% 85%';
    await done(
      sprite.animate(
        [
          { transform: 'rotate(50deg)', opacity: 0 },
          { transform: 'rotate(60deg)', opacity: 1, offset: 0.3 },
          { transform: 'rotate(-25deg)', opacity: 1, offset: 0.85 },
          { transform: 'rotate(-20deg)', opacity: 1 },
        ],
        { duration: 340, easing: 'ease-in' },
      ),
    );
    sprite.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 200 }).finished.finally(() => sprite.remove());
  }

  /** The panel anchor drops down a column, leaving a trail of bubbles. */
  private async dropAnchor(through: Pos): Promise<void> {
    const { x } = this.center(through);
    const size = this.cell * 1.1;
    const height = this.rows * this.cell;
    const thick = this.cell * 0.5;
    const trail = this.fx('fx-anchor-trail', { left: `${x - thick / 2}px`, top: '0px', width: `${thick}px`, height: `${height}px`, transformOrigin: '50% 0' });
    trail
      .animate([{ transform: 'scaleY(0)', opacity: 1 }, { transform: 'scaleY(1)', opacity: 1, offset: 0.6 }, { transform: 'scaleY(1)', opacity: 0 }], { duration: 520, easing: 'ease-in' })
      .finished.finally(() => trail.remove());
    const sprite = this.fx('fx-sprite fx-tool', { width: `${size}px`, height: `${size}px`, left: `${x - size / 2}px`, top: `${-size}px` });
    sprite.innerHTML = toolSvg('anchor');
    await done(sprite.animate([{ transform: 'translateY(0)' }, { transform: `translateY(${height + size * 0.2}px)` }], { duration: 360, easing: 'ease-in' }));
    sprite.remove();
  }

  /**
   * While a panel booster is picked: light up what it would hit under the finger (one cell,
   * a row or a column). Null clears it.
   */
  toolPreview(tool: PanelTool | null, at: Pos | null): void {
    this.previewEl?.remove();
    this.previewEl = null;
    if (!tool || !at || tool === 'fan') return;
    const c = this.cell;
    const box =
      tool === 'rowRocket'
        ? { left: 0, top: at.row * c, width: this.cols * c, height: c }
        : tool === 'anchor'
          ? { left: at.col * c, top: 0, width: c, height: this.rows * c }
          : { left: at.col * c, top: at.row * c, width: c, height: c };
    this.previewEl = this.fx('fx-tool-preview', {
      left: `${box.left}px`,
      top: `${box.top}px`,
      width: `${box.width}px`,
      height: `${box.height}px`,
    });
  }

  /** An expanding shockwave ring. `radius` is in cells. */
  private ring(at: Pos, radius: number): void {
    const { x, y } = this.center(at);
    const d = radius * 2 * this.cell;
    const el = this.fx('fx-ring', { width: `${d}px`, height: `${d}px`, left: `${x - d / 2}px`, top: `${y - d / 2}px` });
    el.animate(
      [
        { transform: 'scale(0.15)', opacity: 1 },
        { transform: 'scale(1)', opacity: 0 },
      ],
      { duration: 420, easing: 'ease-out' },
    ).finished.finally(() => el.remove());
  }

  private shake(px: number): void {
    const f = (dx: number, dy: number) => ({ transform: `translate(${dx}px, ${dy}px)` });
    this.el.animate([f(0, 0), f(-px, px / 2), f(px, -px / 2), f(-px / 2, -px / 2), f(px / 2, px / 2), f(0, 0)], {
      duration: 300,
      easing: 'ease-out',
    });
  }

  private flash(): void {
    const el = this.fx('fx-flash', {});
    el.animate([{ opacity: 0 }, { opacity: 0.85, offset: 0.2 }, { opacity: 0 }], { duration: 600 }).finished.finally(() => el.remove());
  }

  /** Rainbow beams from the rainbow ball to every piece it clears. */
  private async beams(from: Pos, targets: Pos[]): Promise<void> {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('class', 'fx-beams');
    svg.setAttribute('width', String(this.cols * this.cell));
    svg.setAttribute('height', String(this.rows * this.cell));
    const o = this.center(from);
    const colors = ['#FF5A5A', '#FFA53A', '#FFD93A', '#6CD45A', '#4AA8FF', '#A46CFF'];
    targets.forEach((t, i) => {
      const c = this.center(t);
      const line = document.createElementNS(ns, 'line');
      line.setAttribute('x1', String(o.x));
      line.setAttribute('y1', String(o.y));
      line.setAttribute('x2', String(c.x));
      line.setAttribute('y2', String(c.y));
      line.setAttribute('stroke', colors[i % colors.length]);
      line.setAttribute('stroke-width', String(Math.max(3, this.cell * 0.09)));
      line.setAttribute('stroke-linecap', 'round');
      const len = Math.hypot(c.x - o.x, c.y - o.y);
      line.style.strokeDasharray = `${len}`;
      line.style.strokeDashoffset = `${len}`;
      svg.append(line);
      line.animate([{ strokeDashoffset: len }, { strokeDashoffset: 0 }], { duration: 260, delay: i * 18, fill: 'forwards', easing: 'ease-out' });
    });
    this.fxLayer.append(svg);
    await wait(260 + targets.length * 18);
    svg.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 300 }).finished.finally(() => svg.remove());
  }

  /** A helicopter flies over in an arc from one cell to another. */
  private async flyHelicopter(from: Pos, to: Pos): Promise<void> {
    const size = this.cell * 1.05;
    const a = this.center(from);
    const b = this.center(to);
    const sprite = this.fx('fx-sprite fx-heli', { width: `${size}px`, height: `${size}px`, left: `${a.x - size / 2}px`, top: `${a.y - size / 2}px` });
    sprite.innerHTML = boosterSvg('helicopter');
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const lift = -this.cell * 1.2;
    const tilt = dx >= 0 ? 12 : -12;
    await done(
      sprite.animate(
        [
          { transform: 'translate(0, 0) scale(1)' },
          { transform: `translate(${dx * 0.5}px, ${dy * 0.5 + lift}px) scale(1.25) rotate(${tilt}deg)`, offset: 0.5 },
          { transform: `translate(${dx}px, ${dy}px) scale(0.9)` },
        ],
        { duration: 480, easing: 'ease-in-out' },
      ),
    );
    sprite.remove();
  }

  // ---- falls, shuffle, text --------------------------------------------------------------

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

    const cells = (a: Pos, b: Pos) => Math.abs(b.row - a.row) + Math.abs(b.col - a.col);
    const moves: Promise<void>[] = [];
    for (const f of falls) {
      const p = this.pieces.get(f.id);
      if (!p) continue;
      if (f.via) {
        // Into the whirlpool, out of the other one, then on down.
        const [into, out] = f.via;
        moves.push(
          (async () => {
            await this.move(p, f.from, into, null, { duration: duration(cells(f.from, into)), easing: 'ease-in' });
            const sink = p.tile.animate([{ transform: 'scale(1) rotate(0)', opacity: 1 }, { transform: 'scale(0.2) rotate(360deg)', opacity: 0 }], { duration: 200, fill: 'forwards' });
            await done(sink);
            p.pos = out;
            p.el.style.transform = this.transform(out);
            sink.cancel(); // (a held end state would keep the tile invisible)
            await done(p.tile.animate([{ transform: 'scale(0.2) rotate(-360deg)', opacity: 0 }, { transform: 'scale(1) rotate(0)', opacity: 1 }], { duration: 200 }));
            if (cells(out, f.to) > 0) await this.move(p, out, f.to, bounce(out, f.to), { duration: duration(cells(out, f.to)) });
          })(),
        );
        continue;
      }
      moves.push(this.move(p, f.from, f.to, bounce(f.from, f.to), { duration: duration(cells(f.from, f.to)) }));
    }
    for (const s of spawns) {
      const p = this.createPiece(s.piece, s.pos);
      const from = s.from ?? { row: s.fromRow, col: s.pos.col };
      moves.push(this.move(p, from, s.pos, bounce(from, s.pos), { duration: duration(cells(from, s.pos)) }));
    }
    await Promise.all(moves);
  }

  /** Mix the tiles up into their new places (or swap in a fresh set if the pieces changed). */
  async shuffle(result: ShuffleResult): Promise<void> {
    const board = result.board;
    if (result.method === 'regenerated') {
      await Promise.all(
        [...this.pieces.values()].map((p) =>
          done(p.tile.animate([{ transform: 'scale(1)' }, { transform: 'scale(0)' }], { duration: 200, fill: 'forwards' })),
        ),
      );
      this.render(board);
      await Promise.all(
        [...this.pieces.values()].map((p) =>
          done(p.tile.animate([{ transform: 'scale(0)' }, { transform: 'scale(1)' }], { duration: 240, easing: 'ease-out' })),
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
    const { x, y } = this.center({ row, col });
    label.style.left = `${x}px`;
    label.style.top = `${y}px`;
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
