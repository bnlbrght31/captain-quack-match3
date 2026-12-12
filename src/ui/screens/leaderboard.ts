import type { App } from '../../app';
import { minuteLeaderboard, starsLeaderboard, type SaveData } from '../../game/save';
import { LEVELS } from '../../levels';
import { h, type Screen } from '../dom';
import { ICONS } from '../icons';
import { avatar, formatDate, formatScore, iconButton, muteButton } from '../widgets';

export type LeaderboardTab = 'stars' | 'minute';

/**
 * The Minute Rush top 10 as a list. `highlight` (1-based) marks a score just set;
 * `mine` picks out the current kid's rows.
 */
export function leaderboardList(save: SaveData, highlight: number | null = null, mine: string | null = null): HTMLElement {
  const entries = minuteLeaderboard(save);
  return h(
    'ol',
    { class: 'leaderboard', 'aria-label': 'Minute Rush top 10' },
    ...entries.map((s, i) =>
      h(
        'li',
        {
          class: ['lb-row', i + 1 === highlight && 'lb-new', s.profileId === mine && 'lb-mine'].filter(Boolean).join(' '),
        },
        h('span', { class: `lb-rank lb-rank-${i + 1}` }, String(i + 1)),
        avatar(s.avatar, 40, false),
        h('span', { class: 'lb-name' }, s.name),
        h('span', { class: 'lb-date' }, formatDate(s.date)),
        h('span', { class: 'lb-score' }, formatScore(s.score)),
      ),
    ),
  );
}

/** Every kid ranked by total stars, then highest level finished. */
function starsList(save: SaveData, mine: string | null): HTMLElement {
  return h(
    'ol',
    { class: 'leaderboard', 'aria-label': 'Stars leaderboard' },
    ...starsLeaderboard(save).map((row) =>
      h(
        'li',
        {
          class: `lb-row lb-stars-row ${row.profile.id === mine ? 'lb-mine' : ''}`,
          'aria-label': `${row.rank}. ${row.profile.name}: ${row.stars} stars, ${row.highestLevel ? `up to level ${row.highestLevel}` : 'no levels yet'}`,
        },
        h('span', { class: `lb-rank lb-rank-${row.rank}` }, String(row.rank)),
        avatar(row.profile.avatar, 40, false),
        h('span', { class: 'lb-name' }, row.profile.name),
        h('span', { class: 'lb-level' }, row.highestLevel ? `Level ${row.highestLevel}` : '—'),
        h('span', { class: 'lb-score lb-stars' }, h('span', { class: 'lb-star', html: ICONS.star }), String(row.stars)),
      ),
    ),
  );
}

/** Leaderboard with two tabs: stars from the levels, and the Minute Rush top 10. */
export function leaderboardScreen(app: App, profileId: string | null, tab: LeaderboardTab): Screen {
  const back = () => (profileId ? app.showHome(profileId) : app.showProfiles());
  const save = app.store.data;

  const tabButton = (id: LeaderboardTab, label: string, icon: string) =>
    h(
      'button',
      {
        class: `tab ${tab === id ? 'active' : ''}`,
        type: 'button',
        role: 'tab',
        'aria-selected': String(tab === id),
        onclick: () => app.showLeaderboard(profileId, id),
      },
      h('span', { class: 'btn-icon', html: icon }),
      label,
    );

  let content: HTMLElement;
  if (tab === 'stars') {
    content = save.profiles.length
      ? h('div', {}, h('p', { class: 'screen-subtitle' }, `Stars from the ${LEVELS.length} levels`), starsList(save, profileId))
      : h('div', { class: 'empty' }, h('p', {}, 'No players yet.'));
  } else {
    content =
      save.minuteTop.length === 0
        ? h(
            'div',
            { class: 'empty' },
            h('p', {}, 'No scores yet. Play Minute Rush to get on the board!'),
            profileId
              ? h('button', { class: 'btn btn-primary', type: 'button', onclick: () => app.showPlay(profileId, 'minute') }, 'Play Minute Rush')
              : null,
          )
        : h('div', {}, h('p', { class: 'screen-subtitle' }, 'Best scores in 1 minute'), leaderboardList(save, null, profileId));
  }

  const el = h(
    'div',
    { class: 'screen' },
    h(
      'header',
      { class: 'topbar' },
      iconButton(ICONS.back, 'Back', back),
      h('h1', { class: 'topbar-title' }, 'Leaderboard'),
      muteButton(app.sfx),
    ),
    h(
      'main',
      { class: 'screen-body' },
      h('div', { class: 'tabs', role: 'tablist' }, tabButton('stars', 'Stars', ICONS.star), tabButton('minute', 'Minute Rush', ICONS.clock)),
      content,
    ),
  );
  return { el };
}
