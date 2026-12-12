import type { PieceType } from '../engine';
import { PIECE_NAME, TILE_TINT, pieceUrl } from './assets';
import type { Sfx } from './audio';
import { h } from './dom';
import { ICONS } from './icons';

/** A kid's avatar: their chosen piece on its tinted tile. */
export function avatar(type: PieceType, size: number, label = true): HTMLElement {
  return h(
    'span',
    { class: 'avatar', style: `width:${size}px;height:${size}px;background:${TILE_TINT[type]}` },
    h('img', { src: pieceUrl(type), alt: label ? PIECE_NAME[type] : '', draggable: 'false' }),
  );
}

/** Round icon button (52px, big enough for small fingers). */
export function iconButton(icon: string, label: string, onClick: () => void, extraClass = ''): HTMLButtonElement {
  return h('button', { class: `icon-button ${extraClass}`, type: 'button', 'aria-label': label, html: icon, onclick: onClick });
}

/** The sound on/off button, kept in sync with the shared Sfx. */
export function muteButton(sfx: Sfx): HTMLButtonElement {
  const btn = h('button', { class: 'icon-button mute', type: 'button' });
  const show = () => {
    btn.innerHTML = sfx.muted ? ICONS.soundOff : ICONS.soundOn;
    btn.setAttribute('aria-label', sfx.muted ? 'Turn sound on' : 'Turn sound off');
  };
  btn.addEventListener('click', () => {
    sfx.unlock();
    sfx.setMuted(!sfx.muted);
    show();
  });
  show();
  return btn;
}

/** A friendly yes/no dialog. Resolves true for yes. */
export function confirmDialog(message: string, yes: string, no: string): Promise<boolean> {
  return new Promise((resolve) => {
    const close = (answer: boolean) => {
      overlay.remove();
      resolve(answer);
    };
    const overlay = h(
      'div',
      { class: 'overlay', role: 'dialog', 'aria-modal': 'true', 'aria-label': message },
      h(
        'div',
        { class: 'dialog' },
        h('p', { class: 'dialog-text' }, message),
        h(
          'div',
          { class: 'dialog-buttons' },
          h('button', { class: 'btn btn-secondary', type: 'button', onclick: () => close(false) }, no),
          h('button', { class: 'btn btn-danger', type: 'button', onclick: () => close(true) }, yes),
        ),
      ),
    );
    document.body.append(overlay);
    overlay.querySelector<HTMLButtonElement>('.btn-secondary')?.focus();
  });
}

export function formatScore(n: number): string {
  return n.toLocaleString();
}

export function formatDate(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}
