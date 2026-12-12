import type { App } from '../../app';
import { captainsBonusRounds, createRng } from '../../engine';
import {
  applyLevelMove,
  goalItems,
  goalMet,
  goalTypesLeft,
  outOfMoves,
  startLevel,
  starsFor,
  type LevelDef,
  type LevelRun,
} from '../../game/level';
import type { Unlock } from '../../game/achievements';
import {
  canSkipLevel,
  getProfile,
  recordLevel,
  recordLevelFail,
  recordLevelWinStats,
  recordMoveStats,
  skipLevel,
} from '../../game/save';
import { getLevel, LEVELS } from '../../levels';
import { PIECE_NAME, pieceUrl } from '../assets';
import { h, type Screen } from '../dom';
import { ICONS } from '../icons';
import { avatar, confirmDialog, formatScore } from '../widgets';
import { gameShell, pill } from './game-shell';

const wait = (ms: number) => new Promise<void>((r) => window.setTimeout(r, ms));

/** Three stars, `filled` of them gold. */
export function starRow(filled: number, size: number, extraClass = ''): HTMLElement {
  return h(
    'span',
    { class: `stars ${extraClass}`, role: 'img', 'aria-label': `${filled} of 3 stars` },
    ...[1, 2, 3].map((n) =>
      h('span', { class: `star ${n <= filled ? 'on' : ''}`, style: `width:${size}px;height:${size}px`, html: ICONS.star }),
    ),
  );
}

/** The cow, crying, with tears dripping (the kids asked for this on the "So close!" card). */
function cryingCow(): HTMLElement {
  return h(
    'div',
    { class: 'crying-cow' },
    h('img', { src: pieceUrl('cow', 'cry'), alt: 'The cow is crying', draggable: 'false' }),
    h('span', { class: 'tear-drop left' }),
    h('span', { class: 'tear-drop right' }),
    h('span', { class: 'tear-drop left late' }),
    h('span', { class: 'tear-drop right late' }),
  );
}

/** The goal in words and pictures, for the intro and "So close!" cards. */
function goalPicture(level: LevelDef, run: LevelRun | null): HTMLElement {
  const goal = level.goal;
  if (goal.type === 'score') {
    const have = run ? Math.min(run.state.score, goal.score) : null;
    return h(
      'div',
      { class: 'goal-picture' },
      h('span', { class: 'goal-big-icon', html: ICONS.target }),
      h('span', { class: 'goal-big-text' }, have === null ? `Score ${formatScore(goal.score)} points` : `${formatScore(have)} of ${formatScore(goal.score)} points`),
    );
  }
  const items = run ? goalItems(run) : goal.targets.map((t) => ({ piece: t.piece, have: 0, need: t.count }));
  return h(
    'div',
    { class: 'goal-picture' },
    ...items.map((g) =>
      h(
        'span',
        { class: 'goal-big-item', 'aria-label': `${run ? `${g.have} of ` : ''}${g.need} ${PIECE_NAME[g.piece!]}` },
        avatar(g.piece!, 56, false),
        h('span', { class: 'goal-big-count' }, run ? `${g.have}/${g.need}` : `×${g.need}`),
      ),
    ),
  );
}

/** Play one level: intro card, the board with its goal strip, then stars or "So close!". */
export function levelScreen(app: App, profileId: string, levelId: number): Screen {
  const profile = getProfile(app.store.data, profileId);
  const level = getLevel(levelId);
  if (!profile || !level) {
    window.setTimeout(() => (profile ? app.showMap(profileId) : app.showProfiles()));
    return { el: h('div') };
  }

  const rng = createRng(Date.now() >>> 0);
  let run = startLevel(level, rng);
  // New achievement ranks wait until the level is over (never pop up mid-move).
  const pendingUnlocks: Unlock[] = [];
  let over = false;
  let destroyed = false;

  // ---- goal strip: what's left to collect, and a star bar for the score ----
  const goalEls = new Map<string, HTMLElement>();
  const goalRow = h(
    'div',
    { class: 'goal-items' },
    h('span', { class: 'goal-label' }, 'Goal'),
    ...goalItems(run).map((g, i) => {
      const count = h('span', { class: 'goal-count' });
      goalEls.set(String(i), count);
      return h(
        'span',
        { class: 'goal-item' },
        g.piece ? avatar(g.piece, 30, false) : h('span', { class: 'goal-icon', html: ICONS.target }),
        count,
      );
    }),
  );
  const fill = h('span', { class: 'starbar-fill' });
  const markers = [level.stars[0], level.stars[1]].map((s) =>
    h('span', { class: 'starbar-mark', style: `left:${Math.min(100, (s / level.stars[1]) * 100)}%`, html: ICONS.star }),
  );
  const firstStar = h('span', { class: 'starbar-first', html: ICONS.star });
  const strip = h(
    'div',
    { class: 'goal-strip' },
    goalRow,
    h('div', { class: 'starbar', 'aria-hidden': 'true' }, firstStar, h('span', { class: 'starbar-track' }, fill, ...markers)),
  );

  const movesPill = pill('Moves');
  const showGoal = () => {
    goalItems(run).forEach((g, i) => {
      const el = goalEls.get(String(i))!;
      const left = g.need - g.have;
      if (level.goal.type === 'score') el.textContent = `${formatScore(g.have)} / ${formatScore(g.need)}`;
      else el.textContent = left > 0 ? String(left) : '✓';
      el.classList.toggle('done', left <= 0);
    });
    firstStar.classList.toggle('on', goalMet(run));
    movesPill.set(String(run.movesLeft));
    movesPill.el.classList.toggle('hurry', run.movesLeft <= 3 && !goalMet(run));
  };
  const showScore = (score: number) => {
    fill.style.width = `${Math.min(100, (score / level.stars[1]) * 100)}%`;
    markers.forEach((m, i) => m.classList.toggle('on', score >= level.stars[i]));
  };

  const shell = gameShell({
    app,
    state: run.state,
    rng,
    pills: [movesPill.el],
    strip,
    onHome: () => void leave(),
    onScore: showScore,
    controller: {
      moveOptions: () => ({ goalTypes: goalTypesLeft(run) }),
      onSettled: (_state, result) => {
        pendingUnlocks.push(...app.track(profileId, (save) => recordMoveStats(save, profileId, result)));
        run = applyLevelMove(run, result);
        showGoal();
        if (goalMet(run) || outOfMoves(run)) {
          over = true;
          shell.controller.locked = true; // no more moves while we wrap up
          void shell.controller.whenIdle().then(() => (goalMet(run) ? win() : lose()));
        }
      },
    },
  });
  const { controller, hud, el } = shell;
  showGoal();
  showScore(0);

  // ---- intro card ----
  const best = profile.levels[levelId]?.stars ?? 0;
  const intro = h(
    'div',
    { class: 'overlay', role: 'dialog', 'aria-modal': 'true', 'aria-label': `Level ${levelId}` },
    h(
      'div',
      { class: 'dialog level-card' },
      h('p', { class: 'level-number' }, `Level ${levelId}`),
      h('h2', { class: 'level-name' }, level.name ?? ''),
      starRow(best, 34),
      h('p', { class: 'level-goal-title' }, level.goal.type === 'collect' ? 'Collect' : 'Goal'),
      goalPicture(level, null),
      h('p', { class: 'level-moves' }, `in ${level.moves} moves`),
      h(
        'div',
        { class: 'dialog-buttons' },
        h('button', { class: 'btn btn-secondary', type: 'button', onclick: () => app.showMap(profileId) }, 'Map'),
        h(
          'button',
          {
            class: 'btn btn-primary',
            type: 'button',
            onclick: () => {
              app.sfx.unlock();
              intro.remove();
              controller.locked = false;
            },
          },
          'Play!',
        ),
      ),
    ),
  );
  controller.locked = true;
  el.append(intro);

  // ---- endings ----
  const win = async () => {
    hud.banner('Goal!');
    app.sfx.combo();
    await wait(1100);
    if (destroyed) return;
    if (run.movesLeft > 0) {
      hud.banner("Captain's bonus!");
      app.sfx.quack();
      await wait(800);
      // Each round turns up to 3 moves into rockets; the Moves pill counts down as they go.
      let left = run.movesLeft;
      for (const round of captainsBonusRounds(run.state, run.movesLeft, rng)) {
        if (destroyed) return;
        left = Math.max(0, left - round.steps[0].conversions.length);
        movesPill.set(String(left));
        await controller.playExternal(round);
        pendingUnlocks.push(...app.track(profileId, (save) => recordMoveStats(save, profileId, round)));
        run = { ...run, state: round.state };
      }
      run = { ...run, movesLeft: 0 };
    }
    if (destroyed) return;
    await wait(400);
    const score = run.state.score;
    const stars = starsFor(level, score, true);
    const oldBest = getProfile(app.store.data, profileId)?.levels[levelId]?.best ?? 0;
    const rec = recordLevel(app.store.data, profileId, levelId, stars, score);
    app.store.update(() => rec.save);
    pendingUnlocks.push(...app.track(profileId, (save) => recordLevelWinStats(save, profileId, stars)));
    showWinCard(stars, score, score > oldBest && oldBest > 0, rec.firstClear);
  };

  const showWinCard = (stars: number, score: number, newBest: boolean, firstClear: boolean) => {
    const next = levelId < LEVELS.length ? levelId + 1 : null;
    const row = starRow(0, 64, 'big');
    const card = h(
      'div',
      { class: 'overlay results', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Level complete' },
      h(
        'div',
        { class: 'dialog results-card' },
        h('h2', { class: 'results-title' }, next ? 'Level complete!' : firstClear ? 'You did every level!' : 'Level complete!'),
        row,
        h('p', { class: 'results-score' }, formatScore(score)),
        newBest ? h('p', { class: 'results-badge' }, 'New best!') : null,
        h(
          'div',
          { class: 'dialog-buttons' },
          h('button', { class: 'btn btn-secondary', type: 'button', onclick: () => app.showMap(profileId) }, 'Map'),
          h('button', { class: 'btn btn-secondary', type: 'button', onclick: () => app.showLevel(profileId, levelId) }, 'Replay'),
          next
            ? h('button', { class: 'btn btn-primary', type: 'button', onclick: () => app.showLevel(profileId, next) }, 'Next level')
            : null,
        ),
      ),
    );
    el.append(card);
    // Stars pop in one at a time.
    const starEls = [...row.querySelectorAll<HTMLElement>('.star')];
    starEls.forEach((s, i) => {
      if (i >= stars) return;
      window.setTimeout(() => {
        if (destroyed) return;
        s.classList.add('on');
        s.animate([{ transform: 'scale(0.3) rotate(-30deg)' }, { transform: 'scale(1.35) rotate(8deg)', offset: 0.6 }, { transform: 'scale(1)' }], {
          duration: 420,
          easing: 'ease-out',
        });
        app.sfx.star(i + 1);
      }, 350 + i * 450);
    });
    if (stars === 3) window.setTimeout(() => !destroyed && app.sfx.fanfare(), 350 + 3 * 450);
    window.setTimeout(() => !destroyed && app.toaster.show(pendingUnlocks), 350 + 3 * 450 + 900);
    card.querySelector<HTMLButtonElement>('.btn-primary, .btn-secondary:last-of-type')?.focus();
  };

  const lose = async () => {
    await wait(400);
    if (destroyed) return;
    app.store.update((save) => recordLevelFail(save, profileId, levelId).save);
    const next = levelId < LEVELS.length ? levelId + 1 : null;
    const p = getProfile(app.store.data, profileId);
    const offerSkip = next !== null && !!p && canSkipLevel(p, levelId);
    app.sfx.aww();
    const card = h(
      'div',
      { class: 'overlay results', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'So close' },
      h(
        'div',
        { class: 'dialog results-card' },
        cryingCow(),
        h('h2', { class: 'results-title' }, 'So close!'),
        h('p', { class: 'results-message' }, 'Out of moves. You got:'),
        goalPicture(level, run),
        h(
          'div',
          { class: 'dialog-buttons' },
          h('button', { class: 'btn btn-secondary', type: 'button', onclick: () => app.showMap(profileId) }, 'Map'),
          offerSkip
            ? h(
                'button',
                {
                  class: 'btn btn-secondary btn-skip',
                  type: 'button',
                  onclick: () => {
                    app.store.update((save) => skipLevel(save, profileId, levelId));
                    app.showLevel(profileId, next!);
                  },
                },
                'Skip this level',
              )
            : null,
          h('button', { class: 'btn btn-primary', type: 'button', onclick: () => app.showLevel(profileId, levelId) }, 'Try again'),
        ),
        offerSkip ? h('p', { class: 'results-hint' }, 'You can come back for stars any time.') : null,
      ),
    );
    el.append(card);
    card.querySelector<HTMLButtonElement>('.btn-primary')?.focus();
    window.setTimeout(() => !destroyed && app.toaster.show(pendingUnlocks), 1200);
  };

  const leave = async () => {
    if (!over && run.state.movesMade > 0) {
      const yes = await confirmDialog('Leave this level?', 'Leave', 'Keep playing');
      if (!yes) return;
    }
    app.showMap(profileId);
  };

  return {
    el,
    destroy() {
      destroyed = true;
      shell.destroy();
    },
  };
}
