import type { App } from '../../app';
import { likelySameKids, mergeKids } from '../../game/merge';
import type { Profile } from '../../game/save';
import type { SyncState } from '../../sync/family-sync';
import { parseCode, showCode } from '../../sync/words';
import { h, type Screen } from '../dom';
import { ICONS } from '../icons';
import { avatar, confirmDialog, iconButton } from '../widgets';

const NOT_SAME_KEY = 'cq-not-same-kids';

function readNotSame(): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(NOT_SAME_KEY) ?? '[]') as string[]);
  } catch {
    return new Set();
  }
}

function writeNotSame(pairs: Set<string>): void {
  try {
    localStorage.setItem(NOT_SAME_KEY, JSON.stringify([...pairs]));
  } catch {
    // storage blocked: the question just comes back next time
  }
}

const pairKey = (a: Profile, b: Profile) => [a.id, b.id].sort().join('|');

/**
 * A button that only works when held down for a second, so kids don't wander into the
 * grown-ups screen. A ring fills while it's held.
 */
export function holdButton(label: string, onHeld: () => void, holdMs = 1000): HTMLElement {
  let timer = 0;
  const fill = h('span', { class: 'hold-fill' });
  const btn = h('button', { class: 'hold-btn', type: 'button', 'aria-label': `${label} (press and hold)` }, fill, h('span', {}, label));
  const cancel = () => {
    window.clearTimeout(timer);
    btn.classList.remove('holding');
  };
  btn.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    btn.classList.add('holding');
    fill.style.transitionDuration = `${holdMs}ms`;
    timer = window.setTimeout(() => {
      cancel();
      onHeld();
    }, holdMs);
  });
  btn.addEventListener('pointerup', cancel);
  btn.addEventListener('pointerleave', cancel);
  btn.addEventListener('pointercancel', cancel);
  // Keyboard users (and screen readers) can just press it.
  btn.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') onHeld();
  });
  return btn;
}

function ago(at: number): string {
  const s = Math.round((Date.now() - at) / 1000);
  if (s < 60) return 'just now';
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const hrs = Math.round(m / 60);
  return hrs < 24 ? `${hrs} h ago` : `${Math.round(hrs / 24)} days ago`;
}

function statusText(state: SyncState): string {
  switch (state.kind) {
    case 'syncing':
      return 'Syncing…';
    case 'ok':
      return `Up to date (${ago(state.at)})`;
    case 'offline':
      return state.at ? `Offline. Last synced ${ago(state.at)}; it will try again.` : 'Offline. It will try again.';
    case 'stopped':
      return 'Syncing was stopped on another device. This device kept all its players.';
    case 'off':
      return '';
  }
}

/** Grown-ups: link devices with a family code, and sort out players that are the same kid. */
export function grownupsScreen(app: App): Screen {
  const sync = app.sync;
  const body = h('main', { class: 'screen-body grownups' });
  let joining = false;
  let busy = false;
  let message = '';

  const render = () => {
    const code = sync.code;
    const parts: (HTMLElement | null)[] = [];

    // ---- sync ----
    const card = h('section', { class: 'grown-card' }, h('h2', {}, 'Sync devices'));
    if (!sync.available) {
      card.append(h('p', {}, "Syncing isn't switched on in this version of the game yet."));
    } else if (!code) {
      card.append(h('p', {}, 'Link this iPhone or iPad with another one, so each kid’s players, stars and boosters follow them.'));
      if (sync.state.kind === 'stopped') card.append(h('p', { class: 'grown-note' }, statusText(sync.state)));
      if (!joining) {
        card.append(
          h(
            'div',
            { class: 'grown-buttons' },
            h('button', { class: 'btn btn-primary', type: 'button', disabled: busy, onclick: () => void startSyncing() }, 'Start syncing'),
            h('button', { class: 'btn btn-secondary', type: 'button', disabled: busy, onclick: () => ((joining = true), (message = ''), render()) }, 'Join with a code'),
          ),
        );
      } else {
        const input = h('input', {
          class: 'name-input code-input',
          type: 'text',
          autocomplete: 'off',
          autocapitalize: 'none',
          spellcheck: 'false',
          enterkeyhint: 'go',
          placeholder: 'anchor mango puffin 27',
          'aria-label': 'Family code',
        }) as HTMLInputElement;
        input.addEventListener('keydown', (e) => e.key === 'Enter' && void joinWith(input.value));
        card.append(
          h('p', {}, 'Type the four words shown on the other device.'),
          input,
          h(
            'div',
            { class: 'grown-buttons' },
            h('button', { class: 'btn btn-secondary', type: 'button', onclick: () => ((joining = false), (message = ''), render()) }, 'Cancel'),
            h('button', { class: 'btn btn-primary', type: 'button', disabled: busy, onclick: () => void joinWith(input.value) }, 'Join'),
          ),
        );
        window.setTimeout(() => input.focus());
      }
    } else {
      card.append(
        h('p', {}, 'This device is linked. On another iPhone or iPad, open Grown-ups, tap Join with a code and type:'),
        h('p', { class: 'family-code', 'aria-label': `Family code: ${showCode(code)}` }, ...showCode(code).split(' ').map((w) => h('span', {}, w))),
        h('p', { class: 'grown-note', role: 'status' }, statusText(sync.state)),
        h(
          'div',
          { class: 'grown-buttons' },
          h('button', { class: 'btn btn-secondary', type: 'button', onclick: () => void sync.syncNow() }, 'Sync now'),
          h('button', { class: 'btn btn-danger', type: 'button', onclick: () => void stopSyncing() }, 'Stop syncing'),
        ),
      );
    }
    if (message) card.append(h('p', { class: 'form-error', 'aria-live': 'polite' }, message));
    parts.push(card);

    // ---- the same kid on two devices ----
    const notSame = readNotSame();
    const pairs = likelySameKids(app.store.data).filter(([a, b]) => !notSame.has(pairKey(a, b)));
    for (const [a, b] of pairs) {
      parts.push(
        h(
          'section',
          { class: 'grown-card same-kid' },
          h('h2', {}, `Two players called ${a.name}`),
          h('div', { class: 'same-kid-pair' }, avatar(a.avatar, 64, false), h('span', {}, '+'), avatar(b.avatar, 64, false)),
          h('p', {}, 'Is this the same kid on two devices? Combining keeps every star, badge and booster from both.'),
          h(
            'div',
            { class: 'grown-buttons' },
            h(
              'button',
              {
                class: 'btn btn-secondary',
                type: 'button',
                onclick: () => {
                  notSame.add(pairKey(a, b));
                  writeNotSame(notSame);
                  render();
                },
              },
              'Different kids',
            ),
            h(
              'button',
              {
                class: 'btn btn-primary',
                type: 'button',
                onclick: () => {
                  // Keep the player made first; the other folds into it on every device.
                  const [keep, drop] = a.createdAt <= b.createdAt ? [a, b] : [b, a];
                  app.store.update((s) => mergeKids(s, keep.id, drop.id));
                  void sync.syncNow();
                  render();
                },
              },
              'Same kid: combine',
            ),
          ),
        ),
      );
    }

    body.replaceChildren(...parts.filter((p): p is HTMLElement => p !== null));
  };

  const startSyncing = async () => {
    busy = true;
    render();
    const code = await sync.start();
    busy = false;
    message = code ? '' : "Couldn't reach the sync server. Check the internet and try again.";
    render();
  };

  const joinWith = async (typed: string) => {
    const code = parseCode(typed);
    if (!code) {
      message = 'That should be three words and a number, like: anchor mango puffin 27.';
      render();
      return;
    }
    busy = true;
    render();
    const r = await sync.join(code);
    busy = false;
    message =
      r === 'ok'
        ? ''
        : r === 'not-found'
          ? 'No family has that code. Check the words on the other device.'
          : r === 'stopped'
            ? 'Syncing was stopped for that code. Start syncing again on the other device for a new one.'
            : "Couldn't reach the sync server. Check the internet and try again.";
    if (r === 'ok') joining = false;
    render();
  };

  const stopSyncing = async () => {
    const yes = await confirmDialog('Stop syncing on every device? Each one keeps its players.', 'Stop syncing', 'Keep syncing');
    if (!yes) return;
    const ok = await sync.stop();
    message = ok ? '' : "Couldn't reach the sync server, so syncing is still on. Try again with the internet on.";
    render();
  };

  const unsubscribe = sync.subscribe(() => render());
  render();

  const el = h(
    'div',
    { class: 'screen' },
    h('header', { class: 'topbar' }, iconButton(ICONS.back, 'Back', () => app.showProfiles()), h('h1', { class: 'topbar-title' }, 'Grown-ups')),
    body,
  );
  return { el, destroy: unsubscribe };
}
