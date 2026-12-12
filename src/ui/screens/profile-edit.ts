import { newId, type App } from '../../app';
import { PIECE_TYPES, type PieceType } from '../../engine';
import {
  addProfile,
  deleteProfile,
  getProfile,
  MAX_NAME_LENGTH,
  updateProfile,
  type ProfileError,
} from '../../game/save';
import { PIECE_NAME } from '../assets';
import { h, type Screen } from '../dom';
import { ICONS } from '../icons';
import { avatar, confirmDialog, iconButton, muteButton } from '../widgets';

const ERRORS: Record<ProfileError, string> = {
  'empty-name': 'Type a name first.',
  'name-taken': 'Someone already has that name.',
  'too-many': 'There can only be 5 players.',
  'not-found': "That player isn't here any more.",
};

/** Make a new player, or change one: a name and a piece to be your avatar. */
export function profileEditScreen(app: App, profileId?: string): Screen {
  const existing = profileId ? getProfile(app.store.data, profileId) : undefined;
  const taken = new Set(app.store.data.profiles.filter((p) => p.id !== profileId).map((p) => p.avatar));
  let chosen: PieceType = existing?.avatar ?? PIECE_TYPES.find((t) => !taken.has(t)) ?? 'captain';

  const input = h('input', {
    class: 'name-input',
    type: 'text',
    maxlength: String(MAX_NAME_LENGTH),
    autocomplete: 'off',
    autocapitalize: 'words',
    spellcheck: 'false',
    enterkeyhint: 'done',
    placeholder: 'Your name',
    'aria-label': 'Name',
    id: 'name',
  });
  input.value = existing?.name ?? '';
  const error = h('p', { class: 'form-error', 'aria-live': 'polite' });

  const choices = PIECE_TYPES.map((type) => {
    const btn = h(
      'button',
      { class: 'avatar-choice', type: 'button', role: 'radio', 'aria-label': PIECE_NAME[type] },
      avatar(type, 76, false),
    );
    btn.addEventListener('click', () => {
      chosen = type;
      app.sfx.unlock();
      app.sfx.select();
      refresh();
    });
    return { type, btn };
  });
  const refresh = () => {
    for (const { type, btn } of choices) {
      btn.setAttribute('aria-checked', String(type === chosen));
      btn.classList.toggle('chosen', type === chosen);
    }
  };
  refresh();

  const save = () => {
    const name = input.value;
    if (existing) {
      const r = updateProfile(app.store.data, existing.id, { name, avatar: chosen });
      if ('error' in r) return void (error.textContent = ERRORS[r.error]);
      app.store.update(() => r.save);
      app.showProfiles();
    } else {
      const r = addProfile(app.store.data, name, chosen, newId(), new Date());
      if ('error' in r) return void (error.textContent = ERRORS[r.error]);
      app.store.update(() => r.save);
      app.showHome(r.profile.id);
    }
  };

  const remove = async () => {
    if (!existing) return;
    const yes = await confirmDialog(
      `Delete ${existing.name}? Their saved game and scores go too.`,
      'Delete',
      'Keep',
    );
    if (!yes) return;
    app.store.update((s) => deleteProfile(s, existing.id));
    app.showProfiles();
  };

  const form = h(
    'form',
    { class: 'editor', novalidate: true },
    h('label', { class: 'field-label', for: 'name' }, 'Name'),
    input,
    error,
    h('p', { class: 'field-label', id: 'pick-label' }, 'Pick your buddy'),
    h('div', { class: 'avatar-grid', role: 'radiogroup', 'aria-labelledby': 'pick-label' }, ...choices.map((c) => c.btn)),
    h(
      'div',
      { class: 'form-buttons' },
      h('button', { class: 'btn btn-secondary', type: 'button', onclick: () => app.showProfiles() }, 'Cancel'),
      h('button', { class: 'btn btn-primary', type: 'submit' }, existing ? 'Save' : "Let's go!"),
    ),
    existing ? h('button', { class: 'btn btn-text-danger', type: 'button', onclick: remove }, `Delete ${existing.name}`) : null,
  );
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    save();
  });
  input.addEventListener('input', () => (error.textContent = ''));

  const el = h(
    'div',
    { class: 'screen' },
    h(
      'header',
      { class: 'topbar' },
      iconButton(ICONS.back, 'Back', () => app.showProfiles()),
      h('h1', { class: 'topbar-title' }, existing ? 'Change player' : 'New player'),
      muteButton(app.sfx),
    ),
    h('main', { class: 'screen-body' }, form),
  );
  if (!existing) window.setTimeout(() => input.focus(), 50);
  return { el };
}
