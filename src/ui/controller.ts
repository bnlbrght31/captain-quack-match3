import {
  findHint,
  makeMove,
  tapBooster,
  useTool,
  type CascadeStep,
  type FireEvent,
  type GameState,
  type MoveOptions,
  type MoveResult,
  type PanelTool,
  type Pos,
  type Rng,
} from '../engine';
import type { Sfx } from './audio';
import type { BoardView } from './board-view';
import { cellAt, neighbor, swipeDirection, tapCell } from './gesture';
import { BIG_COMBO_STEP, SWIPE_THRESHOLD, TIMING } from './timing';

export interface Hud {
  setScore(score: number): void;
  banner(text: string): void;
}

export type PlayedMove = Extract<MoveResult, { accepted: true }>;

export interface ControllerOptions {
  /** Called after every move once the board has settled (saving free play, level goals). */
  onSettled?: (state: GameState, result: PlayedMove) => void;
  /** Per-move engine settings, e.g. which pieces helicopters should fly to. */
  moveOptions?: () => MoveOptions;
  /**
   * A panel booster is about to go off (the engine accepted it). Return false to stop it
   * (e.g. the kid has none left). Called before anything animates.
   */
  onToolUse?: (tool: PanelTool) => boolean;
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
  private blinkTimer = 0;
  private current: Promise<void> = Promise.resolve();
  /** While locked (countdown, time up, leaving) taps and swipes do nothing. */
  locked = false;
  /** A picked panel booster: the next tap on the board uses it instead of selecting or swapping. */
  private tool: PanelTool | null = null;
  /** Called when tool mode ends (used, or cancelled). */
  onToolEnd: (() => void) | null = null;

  constructor(
    private state: GameState,
    private view: BoardView,
    private sfx: Sfx,
    private hud: Hud,
    private rng: Rng,
    private options: ControllerOptions = {},
  ) {}

  start(): void {
    this.view.render(this.state.board);
    this.hud.setScore(this.state.score);
    const el = this.view.el;
    el.addEventListener('pointerdown', this.onDown);
    el.addEventListener('pointermove', this.onMove);
    el.addEventListener('pointerup', this.onUp);
    el.addEventListener('pointercancel', this.onCancel);
    this.blinkTimer = window.setInterval(() => {
      if (!this.busy && document.visibilityState === 'visible') this.view.blink();
    }, TIMING.blinkEveryMs);
    this.restartHintTimer();
  }

  /** Stop everything (leaving the game screen). */
  destroy(): void {
    this.locked = true;
    window.clearInterval(this.blinkTimer);
    window.clearTimeout(this.hintTimer);
    const el = this.view.el;
    el.removeEventListener('pointerdown', this.onDown);
    el.removeEventListener('pointermove', this.onMove);
    el.removeEventListener('pointerup', this.onUp);
    el.removeEventListener('pointercancel', this.onCancel);
  }

  get score(): number {
    return this.state.score;
  }

  get gameState(): GameState {
    return this.state;
  }

  get isBusy(): boolean {
    return this.busy;
  }

  /** Resolves once the move in progress (if any) has finished animating. */
  whenIdle(): Promise<void> {
    return this.current;
  }

  // ---- input ---------------------------------------------------------------------------

  private onCancel = (): void => {
    this.drag = null;
  };

  private onDown = (e: PointerEvent): void => {
    this.sfx.unlock();
    if (this.locked) return;
    this.restartHintTimer();
    if (this.busy) return;
    const { x, y } = this.view.localPoint(e.clientX, e.clientY);
    const pos = cellAt(x, y, this.view.cell, this.view.rows, this.view.cols);
    if (!pos) return;
    this.drag = { pointerId: e.pointerId, start: pos, x, y, swiped: false };
    this.view.el.setPointerCapture(e.pointerId);
    if (this.tool) this.view.toolPreview(this.tool, pos);
  };

  private onMove = (e: PointerEvent): void => {
    const drag = this.drag;
    if (!drag || drag.swiped || e.pointerId !== drag.pointerId || this.locked) return;
    const { x, y } = this.view.localPoint(e.clientX, e.clientY);
    if (this.tool) {
      // Tool mode: the highlight follows the finger; lifting it uses the booster there.
      const pos = cellAt(x, y, this.view.cell, this.view.rows, this.view.cols);
      if (pos) {
        drag.start = pos;
        this.view.toolPreview(this.tool, pos);
      }
      return;
    }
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
    if (!drag || drag.swiped || e.pointerId !== drag.pointerId || this.busy || this.locked) return;
    const pos = drag.start;
    if (this.tool) {
      this.view.toolPreview(null, null);
      void this.tryTool(this.tool, pos);
      return;
    }
    const result = tapCell(this.selected, pos, this.view.hasPiece(pos), this.view.isBooster(pos));
    this.setSelected(result.selected);
    if (result.swap) void this.trySwap(result.swap.a, result.swap.b);
    else if (result.fire) void this.tryFire(result.fire);
    else if (result.selected) this.sfx.select();
  };

  /** Pick a panel booster that needs a cell (or null to cancel). */
  setTool(tool: PanelTool | null): void {
    const had = this.tool;
    this.tool = tool;
    this.view.toolPreview(null, null);
    if (tool) {
      this.setSelected(null);
      this.view.showHint(null);
    }
    if (had && !tool) this.onToolEnd?.();
  }

  get pickedTool(): PanelTool | null {
    return this.tool;
  }

  private setSelected(pos: Pos | null): void {
    this.selected = pos;
    this.view.select(pos);
  }

  private restartHintTimer(): void {
    window.clearTimeout(this.hintTimer);
    this.view.showHint(null);
    if (this.locked) return;
    this.hintTimer = window.setTimeout(() => {
      if (!this.busy && !this.locked) this.view.showHint(findHint(this.state.board, Math.random));
    }, TIMING.hintDelayMs);
  }

  // ---- playing a move ------------------------------------------------------------------

  /** Run one move from start to finish, with input locked until the board settles. */
  private run(move: () => Promise<void>): Promise<void> {
    if (this.busy || this.locked) return this.current;
    this.busy = true;
    this.view.showHint(null);
    this.current = (async () => {
      try {
        await move();
      } finally {
        this.busy = false;
        this.restartHintTimer();
      }
    })();
    return this.current;
  }

  trySwap(a: Pos, b: Pos): Promise<void> {
    return this.run(async () => {
      const result = makeMove(this.state, a, b, this.rng, this.options.moveOptions?.());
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
      await this.play(result);
    });
  }

  /** Use a panel booster (the fan needs no cell). No move is used. */
  tryTool(tool: PanelTool, pos: Pos | null): Promise<void> {
    return this.run(async () => {
      const result = useTool(this.state, tool, pos, this.rng, this.options.moveOptions?.());
      if (!result.accepted) {
        this.sfx.invalid();
        return;
      }
      if (this.options.onToolUse && !this.options.onToolUse(tool)) return;
      this.setTool(null);
      if (tool === 'pickaxe') this.sfx.pickaxe();
      else if (tool === 'anchor') this.sfx.anchor();
      if (result.fanned) {
        this.sfx.fan();
        await this.view.shuffle({ board: result.fanned, method: 'rearranged' });
      }
      await this.play(result);
    });
  }

  tryFire(pos: Pos): Promise<void> {
    return this.run(async () => {
      const result = tapBooster(this.state, pos, this.rng, this.options.moveOptions?.());
      if (result.accepted) await this.play(result);
    });
  }

  /**
   * Animate a move the screen made itself (the Captain's bonus). Works while input is
   * locked; it doesn't call onSettled.
   */
  playExternal(result: PlayedMove): Promise<void> {
    if (this.busy) return this.current.then(() => this.playExternal(result));
    this.busy = true;
    this.view.showHint(null);
    this.current = (async () => {
      try {
        await this.play(result, false);
      } finally {
        this.busy = false;
      }
    })();
    return this.current;
  }

  private async play(result: PlayedMove, notify = true): Promise<void> {
    let shown = this.state.score;
    let bannerShown = false;
    if (result.combo) {
      bannerShown = true;
      this.hud.banner('Combo!');
      this.sfx.combo();
    }
    for (const step of result.steps) {
      if (!bannerShown && step.step >= BIG_COMBO_STEP) {
        bannerShown = true;
        this.sfx.combo();
        this.hud.banner('Combo!');
      }
      await this.playStep(step);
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

    if (result.grew) {
      this.sfx.grow();
      await this.view.growSeaweed(result.grew.pos, result.grew.piece);
    }

    if (result.slid?.length) {
      this.sfx.bubble();
      await this.view.slideSoap(result.slid);
    }

    this.state = result.state;
    this.view.sync(this.state.board);
    this.hud.setScore(this.state.score);
    if (notify) this.options.onSettled?.(this.state, result);
  }

  private async playStep(step: CascadeStep): Promise<void> {
    const label = step.multiplier > 1 ? `+${step.points} ×${step.multiplier}` : `+${step.points}`;

    if (step.fires.length > 0) {
      if (step.conversions.length > 0) {
        this.sfx.convert();
        await this.view.convert(step.conversions);
      }
      for (const wave of step.fires) {
        this.playFireSounds(wave);
        await this.view.fireWave(wave);
      }
      this.view.floatText(step.cleared.map((c) => c.pos), label);
      await this.playHits(step);
      return;
    }

    // Matches: pieces that make a booster gather into its cell; the rest pop.
    if (step.cleared.length > 0) this.sfx.pop(step.step);
    this.view.floatText(step.cleared.map((c) => c.pos), label);
    const gather = new Map<number, Pos>();
    for (const made of step.created) {
      for (const c of step.cleared) {
        if (made.from.some((f) => f.row === c.pos.row && f.col === c.pos.col)) gather.set(c.piece.id, made.pos);
      }
    }
    await this.view.clear(step.cleared, gather);
    if (step.created.length > 0) {
      this.sfx.boosterMade();
      await this.view.addBoosters(step.created);
    }
    await this.playHits(step);
  }

  /** Crates knocked, bubbles popped, sand washed, paint spread: each with its own sound. */
  private async playHits(step: CascadeStep): Promise<void> {
    const hits = step.hits ?? [];
    if (hits.length === 0) return;
    const any = (...kinds: string[]) => hits.some((h) => kinds.includes(h.item));
    if (any('crate', 'castle', 'trunk', 'safe', 'crabStep')) this.sfx.knock(hits.some((h) => h.left === 0 && ['crate', 'castle', 'trunk'].includes(h.item)));
    if (any('bubble', 'jelly', 'soap', 'suds')) this.sfx.bubble();
    if (any('sand', 'seaweed', 'paint', 'paintCan', 'leaves', 'jigsaw')) this.sfx.splash();
    if (any('toy', 'coconut', 'pearl', 'crab', 'coin', 'gold')) this.sfx.toyHome();
    if (any('gift', 'pinata', 'cannon')) this.sfx.boosterMade();
    await this.view.hitItems(hits);
  }

  private playFireSounds(wave: FireEvent[]): void {
    const kinds = new Set(wave.map((e) => e.kind));
    if (kinds.has('rocket') || kinds.has('cross') || kinds.has('bigCross')) this.sfx.rocket();
    if (kinds.has('bomb') || kinds.has('bigBomb') || kinds.has('board')) {
      this.sfx.bomb(kinds.has('bigBomb') || kinds.has('board'));
      this.view.dinoGrin();
    } else if (wave.some((e) => e.carried === 'bomb')) {
      // A helicopter's bomb goes off when it lands.
      window.setTimeout(() => {
        this.sfx.bomb();
        this.view.dinoGrin();
      }, 480);
    }
    if (kinds.has('rainbow') || kinds.has('board')) this.sfx.rainbow();
    if (kinds.has('helicopter')) this.sfx.helicopter();
  }
}
