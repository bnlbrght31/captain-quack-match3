import type { App } from '../../app';
import { totalRanks } from '../../game/achievements';
import { cityCash } from '../../game/city';
import { getProfile, groupOf, nextLevel, saveFreePlay, totalStars } from '../../game/save';
import { LEVELS } from '../../levels';
import { h, type Screen } from '../dom';
import { ICONS } from '../icons';
import { avatar, confirmDialog, formatScore, muteButton } from '../widgets';

/** A kid's home: pick Free Play, Minute Rush or the Top 10. */
export function homeScreen(app: App, profileId: string): Screen {
  const profile = getProfile(app.store.data, profileId);
  if (!profile) {
    window.setTimeout(() => app.showProfiles());
    return { el: h('div') };
  }

  const newBoard = async () => {
    const yes = await confirmDialog('Start a new board? This game’s score will go away.', 'New board', 'Keep playing');
    if (!yes) return;
    app.store.update((s) => saveFreePlay(s, profileId, null));
    app.showPlay(profileId, 'free');
  };

  const card = (icon: string, title: string, text: string, best: string | null, ...buttons: HTMLElement[]) =>
    h(
      'section',
      { class: 'mode-card' },
      h('span', { class: 'mode-icon', html: icon }),
      h(
        'div',
        { class: 'mode-text' },
        h('h2', {}, title),
        h('p', {}, text),
        best ? h('p', { class: 'mode-best' }, best) : null,
      ),
      h('div', { class: 'mode-buttons' }, ...buttons),
    );

  const play = (label: string, onClick: () => void, primary = true) =>
    h('button', { class: `btn ${primary ? 'btn-primary' : 'btn-secondary'}`, type: 'button', onclick: onClick }, label);

  const levelsText = () => {
    const done = Object.values(profile.levels).filter((l) => l.stars > 0).length;
    if (done >= LEVELS.length) return 'You finished every level! Go back for more stars.';
    return `Up next: level ${nextLevel(profile, LEVELS.length)}`;
  };

  const crewCard = () => {
    const code = groupOf(profile);
    const v = code ? app.groups.view(code) : null;
    const unread = !!code && app.groups.hasUnread(code, profileId);
    const btn = play(code ? 'All aboard!' : 'Find out more', () => app.showCrew(profileId), !!code);
    if (unread) btn.append(h('span', { class: 'unread-dot', 'aria-label': 'new messages' }));
    return card(
      ICONS.ship,
      'Crew',
      code ? `Sail the Titanic with ${v?.name ?? 'your crew'}` : 'Sail the Titanic with your family',
      v ? `${v.thisWeek.total} of ${v.thisWeek.goal} levels this week` : null,
      btn,
    );
  };

  const saved = profile.freePlay;
  const freeButtons = saved
    ? [play(`Keep playing (${formatScore(saved.score)})`, () => app.showPlay(profileId, 'free')), play('New board', newBoard, false)]
    : [play('Play', () => app.showPlay(profileId, 'free'))];

  const el = h(
    'div',
    { class: 'screen' },
    h(
      'header',
      { class: 'topbar' },
      h(
        'button',
        { class: 'player-chip', type: 'button', onclick: () => app.showProfiles(), 'aria-label': 'Switch player' },
        h('span', { class: 'chip-back', html: ICONS.back }),
        avatar(profile.avatar, 40, false),
        h('span', {}, profile.name),
      ),
      muteButton(app.sfx),
    ),
    h(
      'main',
      { class: 'screen-body' },
      h('h1', { class: 'screen-title' }, `Hi, ${profile.name}!`),
      card(
        ICONS.flag,
        'Levels',
        levelsText(),
        `${totalStars(profile)} of ${LEVELS.length * 3} stars`,
        play('Play', () => app.showMap(profileId)),
      ),
      card(
        ICONS.city,
        'My City',
        'Build a city with the cash you win in levels',
        `${formatScore(cityCash(profile))} cash to spend`,
        play('Build', () => app.showCity(profileId)),
      ),
      card(
        ICONS.waves,
        'Free Play',
        'No timer, no losing. Just play!',
        profile.freePlayBest ? `Best: ${formatScore(profile.freePlayBest)}` : null,
        ...freeButtons,
      ),
      card(
        ICONS.clock,
        'Minute Rush',
        'How many points can you get in 1 minute?',
        profile.minuteBest ? `Best: ${formatScore(profile.minuteBest)}` : null,
        play('Play', () => app.showPlay(profileId, 'minute')),
      ),
      crewCard(),
      card(
        ICONS.medal,
        'Badges',
        'Ranks from Deckhand to Admiral',
        `${totalRanks(profile)} ranks so far`,
        play('See my badges', () => app.showBadges(profileId), false),
      ),
      card(
        ICONS.trophy,
        'Leaderboard',
        'Stars and Minute Rush scores',
        null,
        play('See the leaderboard', () => app.showLeaderboard(profileId), false),
      ),
    ),
  );
  return { el };
}
