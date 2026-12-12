import { findHint, makeMove, type GameState, type Pos, type Rng } from '../engine';
import type { Sfx } from './audio';
import type { BoardView } from './board-view';
import { cellAt, neighbor, swipeDirection, tapCell } from './gesture';
import { BIG_COMBO_STEP, SWIPE_THRESHOLD, TIMING } from './timing';

export interface Hud {
  setScore(score: number): void;
  banner(text: string): void;
}

interface Drag {
  pointerId: number;
  start: Pos;
  x: number;
  y: number;
  swiped: boolean;
}

/** Turns taps and swipes into engine moves, then plays each move's steps back as animation. */
export class GameController {
  private busy = false;
  private selected: Pos | null = null;
  private drag: Drag | null = null;
  private hintTimer = 0;

  constructor(
    private state: GameState,
    private view: BoardView,
    private sfx: Sfx,
    private hud: Hud,
    private rng: Rng,
  ) {}

  start(): void {
    this.view.render(this.state.board);
    this.hud.setScore(this.state.score);
    const el = this.view.el;
    el.addEventListener('pointerdown', this.onDown);
    el.addEventListener('pointermove', this.onMove);
    el.addEventListener('pointerup', this.onUp);
    el.addEventListener('pointercancel', () => (this.drag = null));
    window.setInterval(() => {
      if (!this.busy && document.visibilityState === 'visible') this.view.blink();
    }, TIMING.blinkEveryMs);
    this.restartHintTimer();
  }

  get score(): number {
    return this.state.score;
  }

  // ---- input ---------------------------------------------------------------------------

  private onDown = (e: PointerEvent): void => {
    this.sfx.unlock();
    this.restartHintTimer();
    if (this.busy) return;
    const { x, y } = this.view.localPoint(e.clientX, e.clientY);
    const pos = cellAt(x, y, this.view.cell, this.view.rows, this.view.cols);
    if (!pos) return;
    this.drag = { pointerId: e.pointerId, start: pos, x, y, swiped: false };
    this.view.el.setPointerCapture(e.pointerId);
  };

  private onMove = (e: PointerEvent): void => {
    const drag = this.drag;
    if (!drag || drag.swiped || e.pointerId !== drag.pointerId) return;
    const { x, y } = this.view.localPoint(e.clientX, e.clientY);
    const dir = swipeDirection(x - drag.x, y - drag.y, this.view.cell * SWIPE_THRESHOLD);
    if (!dir) return;
    drag.swiped = true;
    if (!this.view.hasPiece(drag.start)) return;
    this.setSelected(null);
    void this.trySwap(drag.start, neighbor(drag.start, dir));
  };

  private onUp = (e: PointerEvent): void => {
    const drag = this.drag;
    this.drag = null;
    if (!drag || drag.swiped || e.pointerId !== drag.pointerId || this.busy) return;
    const result = tapCell(this.selected, drag.start, this.view.hasPiece(drag.start));
    this.setSelected(result.selected);
    if (result.swap) void this.trySwap(result.swap.a, result.swap.b);
    else if (result.selected) this.sfx.select();
  };

  private setSelected(pos: Pos | null): void {
    this.selected = pos;
    this.view.select(pos);
  }

  private restartHintTimer(): void {
    window.clearTimeout(this.hintTimer);
    this.view.showHint(null);
    this.hintTimer = window.setTimeout(() => {
      if (!this.busy) this.view.showHint(findHint(this.state.board, Math.random));
    }, TIMING.hintDelayMs);
  }

  // ---- playing a move ------------------------------------------------------------------

  async trySwap(a: Pos, b: Pos): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    this.view.showHint(null);
    try {
      const result = makeMove(this.state, a, b, this.rng);
      if (!result.accepted) {
        if (result.reason === 'no-match') {
          // Swap, shake its head, snap back. No move used.
          this.sfx.swap();
          await this.view.swap(a, b);
          this.sfx.invalid();
          await this.view.swap(b, a);
        }
        return;
      }

      this.sfx.swap();
      await this.view.swap(a, b);
      this.view.sync(result.swapped);

      let shown = this.state.score;
      let comboShown = false;
      for (const step of result.steps) {
        this.sfx.pop(step.step);
        this.view.floatText(
          step.cleared.map((c) => c.pos),
          step.multiplier > 1 ? `+${step.points} ×${step.multiplier}` : `+${step.points}`,
        );
        if (step.step >= BIG_COMBO_STEP && !comboShown) {
          comboShown = true;
          this.sfx.combo();
          this.hud.banner('Combo!');
        }
        await this.view.clear(step.cleared);
        shown += step.points;
        this.hud.setScore(shown);
        await this.view.drop(step.falls, step.spawns);
        this.sfx.land();
        this.view.sync(step.board);
      }

      if (result.shuffle) {
        this.hud.banner('Shuffling!');
        this.sfx.shuffle();
        await new Promise((r) => window.setTimeout(r, 450));
        await this.view.shuffle(result.shuffle);
      }

      this.state = result.state;
      this.view.sync(this.state.board);
      this.hud.setScore(this.state.score);
    } finally {
      this.busy = false;
      this.restartHintTimer();
    }
  }
}
