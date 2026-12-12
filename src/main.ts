import './style.css';
import { createRng, newGame, PIECE_TYPES } from './engine';
import { preloadPieces } from './ui/assets';
import { Sfx } from './ui/audio';
import { BoardView } from './ui/board-view';
import { GameController, type Hud } from './ui/controller';
import { fitCellSize } from './ui/layout';
import { MAX_CELL, TIMING } from './ui/timing';

const SOUND_ON = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="currentColor"/><path d="M15.5 9a4 4 0 0 1 0 6"/><path d="M18.3 6.3a8 8 0 0 1 0 11.4"/></svg>`;
const SOUND_OFF = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="currentColor"/><path d="M16 9.5l5 5M21 9.5l-5 5"/></svg>`;
const WAVE = `<svg viewBox="0 0 1200 100" preserveAspectRatio="none" aria-hidden="true"><path fill="#3b98c4" d="M0 40 Q75 20 150 40 T300 40 T450 40 T600 40 T750 40 T900 40 T1050 40 T1200 40 V100 H0z"/></svg>`;

const app = document.querySelector<HTMLDivElement>('#app')!;
app.innerHTML = `
  <div class="sea">${WAVE.replace('<svg', '<svg class="back"')}${WAVE}</div>
  <header class="hud">
    <div class="score" role="status" aria-live="polite">
      <span class="score-label">Score</span><span class="score-value">0</span>
    </div>
    <button class="icon-button mute" type="button"></button>
  </header>
  <main class="stage">
    <div class="board-frame"><p class="loading">Loading…</p></div>
    <div class="banner" aria-live="assertive"></div>
  </main>
`;

// Stop iOS pinch-zoom and double-tap zoom from fighting the board.
document.addEventListener('gesturestart', (e) => e.preventDefault());

const stage = app.querySelector<HTMLElement>('.stage')!;
const frame = app.querySelector<HTMLElement>('.board-frame')!;
const scoreEl = app.querySelector<HTMLElement>('.score-value')!;
const bannerEl = app.querySelector<HTMLElement>('.banner')!;
const muteBtn = app.querySelector<HTMLButtonElement>('.mute')!;

const sfx = new Sfx();
const showMute = () => {
  muteBtn.innerHTML = sfx.muted ? SOUND_OFF : SOUND_ON;
  muteBtn.setAttribute('aria-label', sfx.muted ? 'Turn sound on' : 'Turn sound off');
};
showMute();
muteBtn.addEventListener('click', () => {
  sfx.unlock();
  sfx.setMuted(!sfx.muted);
  showMute();
});

let lastScore = 0;
const hud: Hud = {
  setScore(score) {
    scoreEl.textContent = score.toLocaleString();
    if (score > lastScore) {
      scoreEl.animate([{ transform: 'scale(1.25)' }, { transform: 'scale(1)' }], { duration: 220, easing: 'ease-out' });
    }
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

async function boot() {
  const rng = createRng(Date.now() >>> 0);
  const state = newGame(rng);
  await preloadPieces(PIECE_TYPES);
  frame.replaceChildren();

  const view = new BoardView(frame);
  const controller = new GameController(state, view, sfx, hud, rng);
  controller.start();

  const FRAME_PAD = 20; // board-frame padding + border on each side
  const fit = () => {
    const width = stage.clientWidth - 32 - FRAME_PAD;
    const height = stage.clientHeight - 24 - FRAME_PAD;
    view.setCellSize(fitCellSize(width, height, state.board.rows, state.board.cols, MAX_CELL));
  };
  new ResizeObserver(fit).observe(stage);
  fit();

  if (import.meta.env.DEV) {
    (window as unknown as Record<string, unknown>).__cq = { controller, view };
  }
}

void boot();
