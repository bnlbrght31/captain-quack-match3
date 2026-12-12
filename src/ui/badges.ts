import { mergeUnlocks, type BadgeIcon, type Unlock } from '../game/achievements';
import { toolSvg } from './tool-art';
import { itemSvg } from './item-art';
import { pieceUrl, TILE_TINT } from './assets';
import type { Sfx } from './audio';
import { boosterSvg } from './booster-art';
import { h } from './dom';
import { ICONS } from './icons';

/** The ring color for each rank: none, bronze, silver, gold, blue, purple, then rainbow. */
export function tierClass(tier: number): string {
  return `tier-${Math.min(tier, 6)}`;
}

/** A round badge: the achievement's picture inside a ring colored by rank. */
export function badge(icon: BadgeIcon, tier: number, size: number): HTMLElement {
  let inner: HTMLElement;
  if ('piece' in icon) {
    inner = h('img', { src: pieceUrl(icon.piece), alt: '', draggable: 'false', style: `background:${TILE_TINT[icon.piece]}` });
  } else if ('item' in icon) {
    inner = h('span', { class: 'badge-svg', html: itemSvg(icon.item) });
  } else if ('booster' in icon) {
    inner = h('span', { class: 'badge-svg', html: boosterSvg(icon.booster, 'horizontal') });
  } else {
    const glyph = {
      flag: ICONS.flag,
      star: ICONS.star,
      stars3: ICONS.stars3,
      combo: ICONS.bolt,
      cascade: ICONS.cascade,
      waves: ICONS.waves,
      iceberg: ICONS.iceberg,
    }[icon.glyph];
    inner = h('span', { class: `badge-glyph glyph-${icon.glyph}`, html: glyph });
  }
  return h('span', { class: `badge ${tierClass(tier)}`, style: `width:${size}px;height:${size}px` }, h('span', { class: 'badge-inner' }, inner));
}

/**
 * Unlock toasts: "New rank!" cards that slide down one at a time with a quack. Screens call
 * show() only at calm moments (between moves, or once a level or round is over).
 */
export class Toaster {
  private queue: Unlock[] = [];
  private showing = false;
  private host: HTMLElement;

  constructor(private sfx: Sfx) {
    this.host = h('div', { class: 'toasts', 'aria-live': 'polite' });
    document.body.append(this.host);
  }

  show(unlocks: Unlock[]): void {
    this.queue = mergeUnlocks([...this.queue, ...unlocks]);
    if (!this.showing) void this.next();
  }

  private async next(): Promise<void> {
    const u = this.queue.shift();
    if (!u) {
      this.showing = false;
      return;
    }
    this.showing = true;
    this.sfx.quack(640, 540, 0.22);
    let dismiss = () => {};
    const closed = new Promise<void>((resolve) => (dismiss = resolve));
    const toast = h(
      'button',
      { class: 'toast', type: 'button', 'aria-label': `New rank: ${u.def.name}, ${u.name}`, onclick: () => dismiss() },
      badge(u.def.icon, u.tier, 52),
      h(
        'span',
        { class: 'toast-text' },
        h('span', { class: 'toast-title' }, 'New rank!'),
        h('span', { class: 'toast-name' }, u.def.name),
        h('span', { class: `toast-rank ${tierClass(u.tier)}` }, u.name),
      ),
      u.fans ? h('span', { class: 'toast-reward', 'aria-label': `plus ${u.fans} fan` }, h('span', { class: 'toast-reward-icon', html: toolSvg('fan') }), `+${u.fans}`) : null,
    );
    this.host.append(toast);
    toast.animate(
      [
        { transform: 'translateY(-140%) scale(0.9)', opacity: 0 },
        { transform: 'translateY(8%) scale(1.03)', opacity: 1, offset: 0.7 },
        { transform: 'translateY(0) scale(1)', opacity: 1 },
      ],
      { duration: 380, easing: 'ease-out' },
    );
    const timer = window.setTimeout(() => dismiss(), 2800);
    await closed;
    window.clearTimeout(timer);
    await toast
      .animate([{ transform: 'translateY(0)', opacity: 1 }, { transform: 'translateY(-140%)', opacity: 0 }], { duration: 250, easing: 'ease-in' })
      .finished.catch(() => undefined);
    toast.remove();
    void this.next();
  }
}
