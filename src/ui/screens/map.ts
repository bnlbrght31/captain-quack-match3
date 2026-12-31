import type { App } from '../../app';
import { getProfile, isLevelUnlocked, isSkipped, nextLevel, totalStars } from '../../game/save';
import { LEVEL_SECTIONS, LEVELS } from '../../levels';
import { h, type Screen } from '../dom';
import { ICONS } from '../icons';
import { avatar, iconButton, muteButton } from '../widgets';
import { starRow } from './level';

const ROW = 104; // px between stops
const TOP = 56; // room for the section title

/** How far left/right (in % of the width) the path swings at stop i. */
const swing = (i: number) => 50 + 26 * Math.sin(i * 0.95);

/** The level map: a winding path of numbered stops, one section per sea. */
export function mapScreen(app: App, profileId: string): Screen {
  const profile = getProfile(app.store.data, profileId);
  if (!profile) {
    window.setTimeout(() => app.showProfiles());
    return { el: h('div') };
  }
  const current = nextLevel(profile, LEVELS.length);
  let currentEl: HTMLElement | null = null;

  const sections = LEVEL_SECTIONS.map((sec, si) => {
    const to = (LEVEL_SECTIONS[si + 1]?.from ?? LEVELS.length + 1) - 1;
    const ids = Array.from({ length: to - sec.from + 1 }, (_, k) => sec.from + k);
    const height = TOP + ids.length * ROW;

    // The path: a smooth curve through every stop. x is in % (stretched), y in px.
    const pts = ids.map((_, k) => [swing(k + si * 3), TOP + k * ROW + ROW / 2]);
    const d = pts
      .map(([x, y], k) => {
        if (k === 0) return `M${x} ${y}`;
        const [px, py] = pts[k - 1];
        return `C${px} ${py + ROW / 2} ${x} ${y - ROW / 2} ${x} ${y}`;
      })
      .join(' ');
    const path = `<svg class="map-path" viewBox="0 0 100 ${height}" preserveAspectRatio="none" aria-hidden="true"><path d="${d}" vector-effect="non-scaling-stroke"/></svg>`;

    const stops = ids.map((id, k) => {
      const unlocked = isLevelUnlocked(profile, id);
      const stars = profile.levels[id]?.stars ?? 0;
      const skipped = isSkipped(profile, id);
      const isCurrent = id === current && unlocked;
      const label = unlocked ? `Level ${id}${stars ? `, ${stars} of 3 stars` : skipped ? ', skipped' : ''}` : `Level ${id}, locked`;
      const stop = h(
        'div',
        { class: 'map-stop', style: `left:${pts[k][0]}%;top:${pts[k][1]}px` },
        h(
          'button',
          {
            class: `map-node ${unlocked ? '' : 'locked'} ${isCurrent ? 'current' : ''} ${stars ? 'done' : ''} ${skipped ? 'skipped' : ''}`,
            type: 'button',
            disabled: !unlocked,
            'aria-label': label,
            onclick: () => app.showLevel(profileId, id),
          },
          unlocked ? h('span', { class: 'map-num' }, String(id)) : h('span', { class: 'map-lock', html: ICONS.lock }),
        ),
        skipped
          ? h('span', { class: 'map-ring', html: ICONS.lifeRing })
          : unlocked
            ? starRow(stars, 18, 'map-stars')
            : null,
        isCurrent ? h('span', { class: 'map-me' }, avatar(profile.avatar, 44, false)) : null,
      );
      if (isCurrent) currentEl = stop;
      return stop;
    });

    return h(
      'section',
      { class: `map-section map-section-${si + 1}`, style: `height:${height}px` },
      h('h2', { class: 'map-title' }, sec.title),
      h('div', { class: 'map-path-wrap', html: path }),
      ...stops,
    );
  });

  const body = h('main', { class: 'map-body' }, ...sections);
  const el = h(
    'div',
    { class: 'screen map' },
    h(
      'header',
      { class: 'topbar' },
      iconButton(ICONS.back, 'Back', () => app.showHome(profileId)),
      h('h1', { class: 'topbar-title' }, 'Levels'),
      h(
        'span',
        { class: 'star-chip', 'aria-label': `${totalStars(profile)} of ${LEVELS.length * 3} stars` },
        h('span', { class: 'star-chip-icon', html: ICONS.star }),
        String(totalStars(profile)),
      ),
      iconButton(ICONS.city, 'My City', () => app.showCity(profileId)),
      muteButton(app.sfx),
    ),
    body,
  );

  // Start with the next level to play in view.
  window.requestAnimationFrame(() => (currentEl as HTMLElement | null)?.scrollIntoView({ block: 'center' }));
  return { el };
}
