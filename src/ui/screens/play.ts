import type { App } from '../../app';
import { createRng, newGame, type GameState } from '../../engine';
import {
  formatClock,
  isTimeUp,
  newClock,
  pauseClock,
  secondsShown,
  startClock,
  type Clock,
} from '../../game/clock';
import { getProfile, recordMinuteScore, saveFreePlay } from '../../game/save';
import { BoardView } from '../board-view';
import { GameController, type Hud } from '../controller';
import { h, type Screen } from '../dom';
import { ICONS } from '../icons';
import { fitCellSize } from '../layout';
import { MAX_CELL, TIMING } from '../timing';
import { confirmDialog, formatScore, iconButton, muteButton } from '../widgets';
import { leaderboardList } from './leaderboard';

export type PlayMode = 'free' | 'minute';

export const MINUTE_MS = 60_000;
const wait = (ms: number) => new Promise<void>((r) => window.setTimeout(r, ms));

/**
 * The game screen. Free play picks up the kid's saved board and saves after every move;
 * Minute Rush counts down from 60 seconds and ends on the results card.
 */
export function playScreen(app: App, profileId: string, mode: PlayMode): Screen {
  const profile = getProfile(app.store.data, profileId);
  if (!profile) {
    window.setTimeout(() => app.showProfiles());
    return { el: h('div') };
  }

  const rng = createRng(Date.now() >>> 0);
  const saved = mode === 'free' ? profile.freePlay : null;
  const state: GameState = saved ? { board: saved.board, score: saved.score, movesMade: saved.movesMade } : newGame(rng);

  // ---- layout ----
  const scoreEl = h('span', { class: 'score-value' }, '0');
  const sideValue = h('span', { class: 'score-value' });
  const side = h(
    'div',
    { class: `score side ${mode === 'minute' ? 'timer' : ''}`, role: mode === 'minute' ? 'timer' : 'status' },
    h('span', { class: 'score-label' }, mode === 'minute' ? 'Time' : 'Best'),
    sideValue,
  );
  const bannerEl = h('div', { class: 'banner', 'aria-live': 'assertive' });
  const frame = h('div', { class: 'board-frame' });
  const stage = h('main', { class: 'stage' }, frame, bannerEl);
  const el = h(
    'div',
    { class: 'screen play' },
    h(
      'header',
      { class: 'hud' },
      iconButton(ICONS.home, 'Home', () => void leave()),
      h(
        'div',
        { class: 'score', role: 'status', 'aria-live': 'polite' },
        h('span', { class: 'score-label' }, 'Score'),
        scoreEl,
      ),
      side,
      muteButton(app.sfx),
    ),
    stage,
  );

  let lastScore = state.score;
  const hud: Hud = {
    setScore(score) {
      scoreEl.textContent = formatScore(score);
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

  // ---- free play: save after every move, cheer a new best ----
  const startBest = profile.freePlayBest;
  let cheered = false;
  const showBest = (best: number) => (sideValue.textContent = formatScore(best));
  const onSettled = (s: GameState) => {
    if (mode !== 'free') return;
    app.store.update((save) => saveFreePlay(save, profileId, s));
    showBest(Math.max(startBest, s.score));
    if (!cheered && startBest > 0 && s.score > startBest) {
      cheered = true;
      hud.banner('New best!');
      app.sfx.fanfare();
    }
  };

  const view = new BoardView(frame);
  const controller = new GameController(state, view, app.sfx, hud, rng, { onSettled });
  controller.start();

  const fit = () => {
    const width = stage.clientWidth - 32 - 20;
    const height = stage.clientHeight - 24 - 20;
    if (width > 0 && height > 0) view.setCellSize(fitCellSize(width, height, state.board.rows, state.board.cols, MAX_CELL));
  };
  const observer = new ResizeObserver(fit);
  observer.observe(stage);

  // ---- Minute Rush ----
  let clock: Clock = newClock(MINUTE_MS);
  let timer = 0;
  let phase: 'countdown' | 'running' | 'paused' | 'over' = mode === 'minute' ? 'countdown' : 'running';
  let lastShown = 60;
  let destroyed = false;

  const showTime = () => {
    const s = secondsShown(clock, performance.now());
    sideValue.textContent = formatClock(s);
    side.classList.toggle('hurry', s <= 10 && phase === 'running');
    if (s !== lastShown && s <= 5 && s > 0 && phase === 'running') app.sfx.tick();
    lastShown = s;
  };

  const countdown = async () => {
    controller.locked = true;
    showTime();
    await wait(400);
    for (const n of ['3', '2', '1']) {
      if (destroyed) return;
      hud.banner(n);
      app.sfx.beep();
      await wait(800);
    }
    if (destroyed) return;
    hud.banner('Go!');
    app.sfx.beep(true);
    clock = startClock(clock, performance.now());
    phase = 'running';
    controller.locked = false;
    timer = window.setInterval(tickClock, 100);
  };

  const tickClock = () => {
    showTime();
    if (phase === 'running' && isTimeUp(clock, performance.now())) void finish();
  };

  const finish = async () => {
    phase = 'over';
    window.clearInterval(timer);
    showTime();
    controller.locked = true;
    // A move already under way finishes and its points count.
    await controller.whenIdle();
    if (destroyed) return;
    hud.banner("Time's up!");
    app.sfx.horn();
    const score = controller.score;
    const result = recordMinuteScore(app.store.data, profileId, score, new Date());
    app.store.update(() => result.save);
    await wait(1400);
    if (destroyed) return;
    showResults(score, result.rank, result.isBest);
  };

  const showResults = (score: number, rank: number | null, isBest: boolean) => {
    if (rank === 1 || isBest) app.sfx.fanfare();
    const message =
      rank === 1
        ? 'Number 1 on the Top 10!'
        : rank
          ? `You're number ${rank} on the Top 10!`
          : score > 0
            ? 'Keep going to get on the Top 10!'
            : 'Make a match to score points!';
    const card = h(
      'div',
      { class: 'overlay results', role: 'dialog', 'aria-modal': 'true', 'aria-label': "Time's up" },
      h(
        'div',
        { class: 'dialog results-card' },
        h('h2', { class: 'results-title' }, "Time's up!"),
        h('p', { class: 'results-score' }, formatScore(score)),
        isBest ? h('p', { class: 'results-badge' }, 'New best!') : null,
        h('p', { class: 'results-message' }, message),
        app.store.data.minuteTop.length ? leaderboardList(app.store.data, rank, profileId) : null,
        h(
          'div',
          { class: 'dialog-buttons' },
          h('button', { class: 'btn btn-secondary', type: 'button', onclick: () => app.showHome(profileId) }, 'Home'),
          h('button', { class: 'btn btn-primary', type: 'button', onclick: () => app.showPlay(profileId, 'minute') }, 'Play again'),
        ),
      ),
    );
    el.append(card);
    card.querySelector<HTMLButtonElement>('.btn-primary')?.focus();
  };

  // Pause the clock while the app is in the background (or a dialog is open).
  const pause = () => {
    if (phase !== 'running') return false;
    clock = pauseClock(clock, performance.now());
    phase = 'paused';
    return true;
  };
  const resume = () => {
    if (phase !== 'paused') return;
    clock = startClock(clock, performance.now());
    phase = 'running';
  };
  const onVisibility = () => (document.visibilityState === 'hidden' ? pause() : resume());
  if (mode === 'minute') document.addEventListener('visibilitychange', onVisibility);

  const leave = async () => {
    if (mode === 'minute' && (phase === 'running' || phase === 'countdown')) {
      const wasRunning = pause();
      const yes = await confirmDialog("Stop this round? The score won't count.", 'Stop', 'Keep playing');
      if (!yes) {
        if (wasRunning) resume();
        return;
      }
    }
    app.showHome(profileId);
  };

  if (mode === 'minute') void countdown();
  else showBest(startBest);

  if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).__cq = { controller, view, app };

  return {
    el,
    destroy() {
      destroyed = true;
      window.clearInterval(timer);
      controller.destroy();
      observer.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
    },
  };
}
