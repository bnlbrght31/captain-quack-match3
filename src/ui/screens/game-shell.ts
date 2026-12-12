import type { App } from '../../app';
import type { GameState, Rng } from '../../engine';
import { BoardView } from '../board-view';
import { GameController, type ControllerOptions, type Hud } from '../controller';
import { h } from '../dom';
import { ICONS } from '../icons';
import { fitCellSize } from '../layout';
import { MAX_CELL, TIMING } from '../timing';
import { formatScore, iconButton, muteButton } from '../widgets';

/** A small labelled number in the top bar (Best, Time, Moves). */
export interface Pill {
  el: HTMLElement;
  set(text: string): void;
}

export function pill(label: string, extraClass = '', role = 'status'): Pill {
  const value = h('span', { class: 'score-value' });
  const el = h('div', { class: `score side ${extraClass}`, role }, h('span', { class: 'score-label' }, label), value);
  return { el, set: (text) => (value.textContent = text) };
}

export interface ShellOptions {
  app: App;
  state: GameState;
  rng: Rng;
  /** Pills after the score in the top bar. */
  pills: HTMLElement[];
  /** Optional strip under the top bar (the level goal). */
  strip?: HTMLElement;
  /** Optional panel beside the board (below it on a phone held upright): the level's boosters. */
  side?: HTMLElement;
  onHome: () => void;
  /** Called whenever the shown score changes (levels fill their star bar from it). */
  onScore?: (score: number) => void;
  controller?: ControllerOptions;
}

export interface Shell {
  el: HTMLElement;
  view: BoardView;
  controller: GameController;
  hud: Hud;
  destroy(): void;
}

/** What every game screen shares: top bar, board, banner, sizing and the controller. */
export function gameShell(o: ShellOptions): Shell {
  const scoreEl = h('span', { class: 'score-value' }, '0');
  const bannerEl = h('div', { class: 'banner', 'aria-live': 'assertive' });
  const frame = h('div', { class: 'board-frame' });
  const area = h('div', { class: 'board-area' }, frame);
  const stage = h('main', { class: `stage ${o.side ? 'with-side' : ''}` }, area, o.side ?? null, bannerEl);
  const el = h(
    'div',
    { class: 'screen play' },
    h(
      'header',
      { class: 'hud' },
      iconButton(ICONS.home, 'Home', o.onHome),
      h('div', { class: 'score', role: 'status', 'aria-live': 'polite' }, h('span', { class: 'score-label' }, 'Score'), scoreEl),
      ...o.pills,
      muteButton(o.app.sfx),
    ),
    o.strip ?? null,
    stage,
  );

  let lastScore = o.state.score;
  const hud: Hud = {
    setScore(score) {
      scoreEl.textContent = formatScore(score);
      o.onScore?.(score);
      if (score > lastScore) scoreEl.animate([{ transform: 'scale(1.25)' }, { transform: 'scale(1)' }], { duration: 220, easing: 'ease-out' });
      lastScore = score;
    },
    banner(text) {
      bannerEl.textContent = text;
      bannerEl.animate(
        [
          { opacity: 0, transform: 'translate(-50%, -50%) scale(0.5) rotate(-6deg)' },
          { opacity: 1, transform: 'translate(-50%, -50%) scale(1.08) rotate(2deg)', offset: 0.18 },
          { opacity: 1, transform: 'translate(-50%, -50%) scale(1) rotate(0deg)', offset: 0.75 },
          { opacity: 0, transform: 'translate(-50%, -50%) scale(0.9)' },
        ],
        { duration: TIMING.bannerMs, easing: 'ease-out' },
      );
    },
  };

  const view = new BoardView(frame);
  const controller = new GameController(o.state, view, o.app.sfx, hud, o.rng, o.controller);
  controller.start();

  const fit = () => {
    // The frame's padding and border take 20px.
    const width = area.clientWidth - 20;
    const height = area.clientHeight - 20;
    if (width > 0 && height > 0) view.setCellSize(fitCellSize(width, height, o.state.board.rows, o.state.board.cols, MAX_CELL));
  };
  const observer = new ResizeObserver(fit);
  observer.observe(area);

  if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).__cq = { controller, view, app: o.app };

  return {
    el,
    view,
    controller,
    hud,
    destroy() {
      controller.destroy();
      observer.disconnect();
    },
  };
}
