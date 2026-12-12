import type { App } from '../../app';
import { MAX_PROFILES } from '../../game/save';
import { pieceUrl } from '../assets';
import { h, type Screen } from '../dom';
import { ICONS } from '../icons';
import { avatar, iconButton, muteButton } from '../widgets';
import { holdButton } from './grownups';

/** The start screen: big avatar buttons, one per kid. */
export function profilesScreen(app: App): Screen {
  const { profiles } = app.store.data;

  const cards = profiles.map((p) =>
    h(
      'div',
      { class: 'profile-card' },
      h(
        'button',
        { class: 'profile-pick', type: 'button', onclick: () => app.showHome(p.id), 'aria-label': `Play as ${p.name}` },
        avatar(p.avatar, 104, false),
        h('span', { class: 'profile-name' }, p.name),
      ),
      iconButton(ICONS.pencil, `Change ${p.name}`, () => app.showEditor(p.id), 'profile-edit small'),
    ),
  );

  if (profiles.length < MAX_PROFILES) {
    cards.push(
      h(
        'div',
        { class: 'profile-card' },
        h(
          'button',
          { class: 'profile-pick profile-new', type: 'button', onclick: () => app.showEditor() },
          h('span', { class: 'avatar avatar-new', style: 'width:104px;height:104px', html: ICONS.plus }),
          h('span', { class: 'profile-name' }, 'New player'),
        ),
      ),
    );
  }

  const el = h(
    'div',
    { class: 'screen' },
    h(
      'header',
      { class: 'topbar' },
      h('div', { class: 'logo' }, h('img', { src: pieceUrl('captain'), alt: '' }), h('span', {}, 'Plushie Blast')),
      muteButton(app.sfx),
    ),
    h(
      'main',
      { class: 'screen-body' },
      h('h1', { class: 'screen-title' }, profiles.length ? "Who's playing?" : 'Make a player to start!'),
      h('div', { class: 'profile-grid' }, ...cards),
      profiles.length
        ? h(
            'button',
            { class: 'btn btn-secondary btn-wide', type: 'button', onclick: () => app.showLeaderboard(null) },
            h('span', { class: 'btn-icon', html: ICONS.trophy }),
            'Leaderboard',
          )
        : null,
      h('div', { class: 'grownups-entry' }, holdButton('Grown-ups', () => app.showGrownups())),
    ),
  );
  return { el };
}
