import type { App } from '../../app';
import { achievementStates, totalRanks } from '../../game/achievements';
import { getProfile } from '../../game/save';
import { badge, tierClass } from '../badges';
import { h, type Screen } from '../dom';
import { ICONS } from '../icons';
import { avatar, formatScore, iconButton, muteButton } from '../widgets';

/** A kid's badges: every achievement with its rank and a bar to the next one. */
export function badgesScreen(app: App, profileId: string): Screen {
  const profile = getProfile(app.store.data, profileId);
  if (!profile) {
    window.setTimeout(() => app.showProfiles());
    return { el: h('div') };
  }

  const cards = achievementStates(profile).map((s) => {
    const label = `${s.def.name}: ${s.name}. ${formatScore(s.value)} of ${formatScore(s.next)} ${s.def.counts} to ${s.nextName}.`;
    return h(
      'li',
      { class: `badge-card ${s.tier === 0 ? 'not-yet' : ''}`, 'aria-label': label },
      badge(s.def.icon, s.tier, 64),
      h(
        'div',
        { class: 'badge-text' },
        h('span', { class: 'badge-name' }, s.def.name),
        h('span', { class: `badge-rank ${tierClass(s.tier)}` }, s.name),
        h('span', { class: 'badge-bar' }, h('span', { class: 'badge-bar-fill', style: `width:${Math.round(s.progress * 100)}%` })),
        h('span', { class: 'badge-progress' }, `${formatScore(s.value)} / ${formatScore(s.next)} to ${s.nextName}`),
      ),
    );
  });

  const el = h(
    'div',
    { class: 'screen' },
    h(
      'header',
      { class: 'topbar' },
      iconButton(ICONS.back, 'Back', () => app.showHome(profileId)),
      h('h1', { class: 'topbar-title' }, 'Badges'),
      muteButton(app.sfx),
    ),
    h(
      'main',
      { class: 'screen-body' },
      h(
        'p',
        { class: 'badges-summary' },
        avatar(profile.avatar, 44, false),
        h('span', {}, `${profile.name} has `, h('strong', {}, String(totalRanks(profile))), ' ranks'),
      ),
      h('ul', { class: 'badge-grid' }, ...cards),
    ),
  );
  return { el };
}
