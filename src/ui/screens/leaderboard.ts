import type { App } from '../../app';
import { minuteLeaderboard, type SaveData } from '../../game/save';
import { h, type Screen } from '../dom';
import { ICONS } from '../icons';
import { avatar, formatDate, formatScore, iconButton, muteButton } from '../widgets';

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

export function leaderboardScreen(app: App, profileId: string | null): Screen {
  const back = () => (profileId ? app.showHome(profileId) : app.showProfiles());
  const empty = app.store.data.minuteTop.length === 0;
  const el = h(
    'div',
    { class: 'screen' },
    h(
      'header',
      { class: 'topbar' },
      iconButton(ICONS.back, 'Back', back),
      h('h1', { class: 'topbar-title' }, 'Top 10'),
      muteButton(app.sfx),
    ),
    h(
      'main',
      { class: 'screen-body' },
      h('p', { class: 'screen-subtitle' }, h('span', { class: 'inline-icon', html: ICONS.clock }), 'Minute Rush'),
      empty
        ? h(
            'div',
            { class: 'empty' },
            h('p', {}, 'No scores yet. Play Minute Rush to get on the board!'),
            profileId
              ? h('button', { class: 'btn btn-primary', type: 'button', onclick: () => app.showPlay(profileId, 'minute') }, 'Play Minute Rush')
              : null,
          )
        : leaderboardList(app.store.data, null, profileId),
    ),
  );
  return { el };
}
