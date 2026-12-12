import type { App } from '../../app';
import { likelySameKids, mergeKids } from '../../game/merge';
import { groupOf, type Profile } from '../../game/save';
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
  // Crews
  let crewMode: 'none' | 'new' | 'join' = 'none';
  let crewKids = new Set<string>();
  let crewSize = 10;
  let crewName = '';
  let crewCode = '';
  let crewMessage = '';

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

    parts.push(crewsCard());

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

  // ---- crews: groups with a weekly Titanic goal ----
  const groups = app.groups;
  const kidPicker = () =>
    h(
      'div',
      { class: 'kid-picker', role: 'group', 'aria-label': 'Which kids?' },
      ...app.store.data.profiles.map((p) => {
        const on = crewKids.has(p.id);
        return h(
          'button',
          {
            class: `kid-pick ${on ? 'on' : ''}`,
            type: 'button',
            'aria-pressed': String(on),
            onclick: () => {
              if (on) crewKids.delete(p.id);
              else crewKids.add(p.id);
              render();
            },
          },
          avatar(p.avatar, 48, false),
          h('span', {}, p.name),
        );
      }),
    );

  /** Typed messages in the crew chat: the crew's maker switches them; everyone else sees which. */
  const typingRow = (code: string, on: boolean, owner: boolean): HTMLElement =>
    h(
      'div',
      { class: 'typing-row' },
      h(
        'div',
        { class: 'typing-text' },
        h('p', { class: 'typing-label' }, `Typed messages: ${on ? 'on' : 'off'}`),
        h(
          'p',
          { class: 'grown-note' },
          owner
            ? `${on ? 'Kids can type' : 'Turn on to let kids type'} in the crew chat as well as send stickers. Links, emails, phone numbers and rude words are blocked.`
            : 'The device that made this crew can change this.',
        ),
      ),
      owner
        ? h(
            'button',
            {
              class: `btn btn-small ${on ? 'btn-secondary' : 'btn-primary'}`,
              type: 'button',
              role: 'switch',
              'aria-checked': String(on),
              'aria-label': 'Typed messages',
              onclick: async () => {
                const ok = await groups.setTyping(code, !on);
                crewMessage = ok ? '' : "Couldn't reach the server. Try again with the internet on.";
                render();
              },
            },
            on ? 'Turn off' : 'Turn on',
          )
        : null,
    );

  /** Players on this device who aren't in a crew yet: one tap puts them in this one. */
  const addToCrew = (code: string): HTMLElement | null => {
    const free = app.store.data.profiles.filter((p) => !groupOf(p));
    if (!free.length) return null;
    return h(
      'div',
      { class: 'crew-add' },
      h('p', { class: 'field-label' }, 'Add from this device:'),
      h(
        'div',
        { class: 'crew-add-list' },
        ...free.map((p) =>
          h(
            'button',
            {
              class: 'btn btn-secondary btn-small crew-add-btn',
              type: 'button',
              disabled: busy,
              onclick: async () => {
                busy = true;
                render();
                const r = await groups.join(code, [p]);
                busy = false;
                crewMessage =
                  r === 'ok' ? '' : r === 'full' ? 'That crew is full (12 players).' : r === 'not-found' ? 'That crew has ended.' : "Couldn't reach the server. Try again with the internet on.";
                render();
              },
            },
            avatar(p.avatar, 28, false),
            h('span', {}, `Add ${p.name}`),
          ),
        ),
      ),
    );
  };

  const crewsCard = (): HTMLElement => {
    const card = h('section', { class: 'grown-card' }, h('h2', {}, 'Crews'));
    if (!groups.available) {
      card.append(h('p', {}, 'Crews need the sync server, which this version of the game doesn’t have yet.'));
      return card;
    }
    card.append(h('p', {}, 'A crew sails the Titanic together: win enough levels as a family each week to steer past the iceberg. Up to 12 players.'));
    for (const [code, kids] of groups.crews()) {
      const v = groups.view(code);
      const owner = groups.isOwner(code);
      const here = new Set(kids.map((k) => k.id));
      const members = v?.members ?? kids.map((k) => ({ id: k.id, name: k.name, avatar: k.avatar }));
      card.append(
        h(
          'div',
          { class: 'crew-row' },
          h('h3', {}, v?.name ?? 'Your crew'),
          h('p', {}, 'Crew code for other devices:'),
          h('p', { class: 'family-code small' }, ...showCode(code).split(' ').map((w) => h('span', {}, w))),
          v ? h('p', { class: 'grown-note' }, `This week: ${v.thisWeek.total} of ${v.thisWeek.goal} levels (${v.perMember} per player)`) : null,
          v ? typingRow(code, v.typing, owner) : null,
          h(
            'ul',
            { class: 'crew-members' },
            ...members.map((m) =>
              h(
                'li',
                {},
                avatar(m.avatar as never, 32, false),
                h('span', {}, m.name),
                here.has(m.id) || owner
                  ? h(
                      'button',
                      {
                        class: 'btn btn-secondary btn-small',
                        type: 'button',
                        onclick: async () => {
                          const ok = await groups.remove(code, m.id);
                          crewMessage = ok ? '' : "Couldn't reach the server. Try again with the internet on.";
                          render();
                        },
                      },
                      here.has(m.id) ? 'Leave' : 'Remove',
                    )
                  : null,
              ),
            ),
          ),
          addToCrew(code),
        ),
      );
    }
    if (crewMode === 'none') {
      card.append(
        h(
          'div',
          { class: 'grown-buttons' },
          h('button', { class: 'btn btn-primary', type: 'button', onclick: () => ((crewMode = 'new'), (crewKids = new Set()), (crewMessage = ''), render()) }, 'New crew'),
          h('button', { class: 'btn btn-secondary', type: 'button', onclick: () => ((crewMode = 'join'), (crewKids = new Set()), (crewMessage = ''), render()) }, 'Join a crew'),
        ),
      );
    } else if (crewMode === 'new') {
      const name = h('input', { class: 'name-input', type: 'text', maxlength: '24', placeholder: 'Crew name', 'aria-label': 'Crew name' }) as HTMLInputElement;
      name.value = crewName;
      name.addEventListener('input', () => (crewName = name.value));
      card.append(
        h('p', { class: 'field-label' }, 'Name'),
        name,
        h('p', { class: 'field-label' }, 'Weekly goal'),
        h(
          'div',
          { class: 'size-picker', role: 'radiogroup' },
          ...([
            [5, 'Easy'],
            [10, 'Normal'],
            [15, 'Big'],
          ] as const).map(([n, label]) =>
            h(
              'button',
              { class: `kid-pick ${crewSize === n ? 'on' : ''}`, type: 'button', role: 'radio', 'aria-checked': String(crewSize === n), onclick: () => ((crewSize = n), render()) },
              h('strong', {}, label),
              h('span', {}, `${n} levels each`),
            ),
          ),
        ),
        h('p', { class: 'field-label' }, 'Who’s sailing from this device?'),
        kidPicker(),
        h(
          'div',
          { class: 'grown-buttons' },
          h('button', { class: 'btn btn-secondary', type: 'button', onclick: () => ((crewMode = 'none'), render()) }, 'Cancel'),
          h(
            'button',
            {
              class: 'btn btn-primary',
              type: 'button',
              disabled: busy,
              onclick: async () => {
                const kids = app.store.data.profiles.filter((p) => crewKids.has(p.id));
                if (!crewName.trim()) return ((crewMessage = 'Give the crew a name first.'), render());
                if (!kids.length) return ((crewMessage = 'Pick at least one kid.'), render());
                busy = true;
                render();
                const code = await groups.create(crewName.trim(), crewSize, kids);
                busy = false;
                crewMessage = code ? '' : "Couldn't reach the server. Try again with the internet on.";
                if (code) crewMode = 'none';
                render();
              },
            },
            'Make the crew',
          ),
        ),
      );
    } else {
      const input = h('input', { class: 'name-input code-input', type: 'text', autocomplete: 'off', autocapitalize: 'none', spellcheck: 'false', placeholder: 'anchor mango puffin 27', 'aria-label': 'Crew code' }) as HTMLInputElement;
      input.value = crewCode;
      input.addEventListener('input', () => (crewCode = input.value));
      card.append(
        h('p', {}, 'Type the crew code shown on the device that made the crew.'),
        input,
        h('p', { class: 'field-label' }, 'Who’s joining from this device?'),
        kidPicker(),
        h(
          'div',
          { class: 'grown-buttons' },
          h('button', { class: 'btn btn-secondary', type: 'button', onclick: () => ((crewMode = 'none'), render()) }, 'Cancel'),
          h(
            'button',
            {
              class: 'btn btn-primary',
              type: 'button',
              disabled: busy,
              onclick: async () => {
                const code = parseCode(crewCode);
                const kids = app.store.data.profiles.filter((p) => crewKids.has(p.id));
                if (!code) return ((crewMessage = 'That should be three words and a number.'), render());
                if (!kids.length) return ((crewMessage = 'Pick at least one kid.'), render());
                busy = true;
                render();
                const r = await groups.join(code, kids);
                busy = false;
                crewMessage =
                  r === 'ok' ? '' : r === 'not-found' ? 'No crew has that code.' : r === 'full' ? 'That crew is full (12 players).' : "Couldn't reach the server. Try again with the internet on.";
                if (r === 'ok') crewMode = 'none';
                render();
              },
            },
            'Join',
          ),
        ),
      );
    }
    if (crewMessage) card.append(h('p', { class: 'form-error', 'aria-live': 'polite' }, crewMessage));
    return card;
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

  // Background updates re-draw the screen, but never while someone is typing in it.
  const typing = () => document.activeElement instanceof HTMLInputElement && body.contains(document.activeElement);
  const unsubscribe = sync.subscribe(() => !typing() && render());
  const unsubscribeGroups = groups.subscribe(() => !typing() && render());
  render();

  const el = h(
    'div',
    { class: 'screen' },
    h('header', { class: 'topbar' }, iconButton(ICONS.back, 'Back', () => app.showProfiles()), h('h1', { class: 'topbar-title' }, 'Grown-ups')),
    body,
  );
  return {
    el,
    destroy() {
      unsubscribe();
      unsubscribeGroups();
    },
  };
}
