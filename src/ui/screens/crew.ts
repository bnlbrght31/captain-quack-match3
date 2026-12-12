import type { App } from '../../app';
import { chatText, PHRASES, STICKERS, type ChatBody, type ChatMessage, type PhraseId } from '../../../worker/src/chat-catalog';
import { checkTyped, MAX_TYPED, TYPED_HINT } from '../../../worker/src/text-filter';
import { weekProgress } from '../../../worker/src/week';
import type { PieceType } from '../../engine';
import { getProfile, groupOf, nextLevel } from '../../game/save';
import { LEVELS } from '../../levels';
import { pieceUrl } from '../assets';
import { h, type Screen } from '../dom';
import { ICONS } from '../icons';
import { avatar, iconButton, muteButton } from '../widgets';

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

/** The ship's wheel (turns as the crew steers away from the iceberg). */
const WHEEL = `<svg viewBox="-50 -50 100 100" aria-hidden="true">
  ${Array.from({ length: 8 }, (_, i) => `<g transform="rotate(${i * 45})"><rect x="-3.5" y="-47" width="7" height="22" rx="3" fill="#8A5A2E"/><circle cy="-46" r="5" fill="#B9844E"/></g>`).join('')}
  <circle r="30" fill="none" stroke="#8A5A2E" stroke-width="8"/>
  <circle r="30" fill="none" stroke="#C99560" stroke-width="3"/>
  ${Array.from({ length: 8 }, (_, i) => `<rect x="-2" y="-30" width="4" height="30" fill="#A87442" transform="rotate(${i * 45})"/>`).join('')}
  <circle r="9" fill="#C99560" stroke="#8A5A2E" stroke-width="3"/>
</svg>`;

/**
 * The voyage: the ship sails left to right as the week goes by, the iceberg waits near
 * Sunday, and the dotted course bends safely past it as the crew gets closer to the goal.
 */
function scene(share: number, progress: number): string {
  const W = 400;
  const shipX = 18 + share * 236; // bow position
  const ice = { x: 344, y: 150 };
  // Course: straight at the iceberg at 0%, bending well below it at 100%.
  const bend = progress * 70;
  const bowX = shipX + 92;
  const course = `M${bowX} 150 Q${(bowX + ice.x) / 2} ${150 + bend * 0.9} ${ice.x + 30} ${150 + bend}`;
  const funnels = [0, 1, 2, 3]
    .map((i) => `<g transform="translate(${shipX + 22 + i * 15} 98)"><rect x="0" y="0" width="10" height="24" rx="1.5" fill="#F2B544"/><rect x="0" y="0" width="10" height="6" fill="#1D2433"/></g>`)
    .join('');
  return `<svg class="voyage" viewBox="0 0 ${W} 230" preserveAspectRatio="xMidYMid meet" role="img" aria-label="The ship ${Math.round(progress * 100)}% of the way past the iceberg">
    <defs>
      <linearGradient id="vsky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#BFE8FB"/><stop offset="1" stop-color="#E9F8FF"/></linearGradient>
      <linearGradient id="vsea" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4AA7CF"/><stop offset="1" stop-color="#2F86B3"/></linearGradient>
      <linearGradient id="vice" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FFFFFF"/><stop offset="1" stop-color="#BFE3F5"/></linearGradient>
    </defs>
    <rect width="${W}" height="230" fill="url(#vsky)"/>
    <circle cx="60" cy="38" r="18" fill="#FFE07A"/>
    <path d="M300 40 q12 -14 26 0 q14 -6 18 8 h-48z M140 28 q10 -10 20 0 q10 -4 14 6 h-36z" fill="#fff" opacity="0.9"/>
    <rect y="150" width="${W}" height="80" fill="url(#vsea)"/>
    <path d="${course}" fill="none" stroke="#fff" stroke-width="3" stroke-dasharray="2 7" stroke-linecap="round" opacity="0.9"/>
    <g class="voyage-ice">
      <path d="M${ice.x - 30} 152 L${ice.x - 14} 112 L${ice.x - 2} 124 L${ice.x + 10} 92 L${ice.x + 26} 120 L${ice.x + 36} 152 Z" fill="url(#vice)" stroke="#8CC8E6" stroke-width="2"/>
      <path d="M${ice.x - 36} 152 L${ice.x + 44} 152 L${ice.x + 30} 182 L${ice.x - 24} 186 Z" fill="#9FD5EE" opacity="0.6"/>
    </g>
    <g class="voyage-ship">
      ${funnels}
      <rect x="${shipX + 12}" y="118" width="74" height="16" rx="2" fill="#FFFFFF" stroke="#C9D6E3"/>
      ${Array.from({ length: 9 }, (_, i) => `<circle cx="${shipX + 18 + i * 8}" cy="126" r="1.8" fill="#4A6E96"/>`).join('')}
      <path d="M${shipX} 134 L${shipX + 100} 134 L${shipX + 92} 156 L${shipX + 8} 156 Z" fill="#1D2433"/>
      <path d="M${shipX + 6} 150 L${shipX + 94} 150 L${shipX + 92} 156 L${shipX + 8} 156 Z" fill="#C2272D"/>
      <path d="M${shipX + 2} 134 h96" stroke="#F2B544" stroke-width="2"/>
    </g>
    <path d="M0 162 q20 -6 40 0 t40 0 t40 0 t40 0 t40 0 t40 0 t40 0 t40 0 t40 0 t40 0" fill="none" stroke="#fff" stroke-width="2" opacity="0.5"/>
    ${DAYS.map((d, i) => `<text x="${18 + (i / 6) * 330}" y="222" font-size="11" font-weight="800" fill="#fff" opacity="${i === Math.round(share * 6) ? 1 : 0.6}">${d.slice(0, 3)}</text>`).join('')}
  </svg>`;
}

function stickerEl(sticker: string, size: number): HTMLElement {
  const [piece, mood] = sticker.split('-');
  if (mood === 'happy' || mood === 'cry') {
    const crying = mood === 'cry';
    const src = crying ? (piece === 'cow' ? pieceUrl('cow', 'cry') : pieceUrl(piece as PieceType, 'blink')) : pieceUrl(piece as PieceType, 'happy');
    return h(
      'span',
      { class: `sticker ${crying ? 'sticker-cry' : ''}`, style: `width:${size}px;height:${size}px` },
      h('img', { src, alt: '', draggable: 'false' }),
      crying ? h('span', { class: 'tear-drop left' }) : null,
      crying ? h('span', { class: 'tear-drop right late' }) : null,
    );
  }
  const glyph: Record<string, string> = { ship: ICONS.ship, iceberg: ICONS.iceberg, fireworks: ICONS.stars3, heart: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-8-5.2-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 10c0 5.8-8 11-8 11z" fill="#FF5A7A"/></svg>' };
  return h('span', { class: `sticker sticker-glyph sticker-${sticker}`, style: `width:${size}px;height:${size}px`, html: glyph[sticker] ?? '' });
}

function speak(text: string): void {
  try {
    if (!text || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.rate = 0.95;
    u.pitch = 1.15;
    window.speechSynthesis.speak(u);
  } catch {
    // no voice: fine
  }
}

/** The Titanic: the crew's weekly goal, the voyage picture and the crew chat. */
export function crewScreen(app: App, profileId: string): Screen {
  const profile = getProfile(app.store.data, profileId);
  if (!profile) {
    window.setTimeout(() => app.showProfiles());
    return { el: h('div') };
  }
  const code = groupOf(profile);
  const groups = app.groups;
  const body = h('main', { class: 'screen-body crew' });
  let tray: 'none' | 'stickers' | 'phrases' = 'none';
  let timer = 0;
  let destroyed = false;

  const header = h(
    'header',
    { class: 'topbar' },
    iconButton(ICONS.back, 'Back', () => app.showHome(profileId)),
    h('h1', { class: 'topbar-title' }, 'Crew'),
    muteButton(app.sfx),
  );

  if (!code) {
    body.append(
      h(
        'section',
        { class: 'grown-card crew-empty' },
        h('span', { class: 'crew-empty-icon', html: ICONS.ship }),
        h('h2', {}, 'Join a crew!'),
        h('p', {}, 'Sail the Titanic with your family. Win levels together every week to steer past the iceberg.'),
        h('p', { class: 'grown-note' }, 'Ask a grown-up to set it up: Grown-ups on the start screen, then Crews.'),
      ),
    );
    return { el: h('div', { class: 'screen' }, header, body) };
  }

  const send = async (msg: ChatBody, words: string) => {
    speak(words);
    app.sfx.select();
    tray = 'none';
    render();
    await groups.say(code, profileId, msg);
  };

  // The chat section is built once and only its insides are redrawn, so the keyboard stays up
  // while a kid types (redrawing would move the text box and close it every 15 seconds).
  const top = h('div', { class: 'crew-top' });
  const listHost = h('div', { class: 'chat-list-host' });
  const trayHost = h('div');
  const buttonsHost = h('div');
  const hintEl = h('p', { class: 'chat-hint', 'aria-live': 'polite' });
  const input = h('input', {
    class: 'chat-input',
    type: 'text',
    maxlength: String(MAX_TYPED),
    placeholder: 'Type a message',
    'aria-label': 'Type a message',
    enterkeyhint: 'send',
    autocomplete: 'off',
    autocapitalize: 'sentences',
  }) as HTMLInputElement;
  const showHint = (text: string) => (hintEl.textContent = text);
  input.addEventListener('input', () => showHint(''));
  const sendTyped = async () => {
    const typed = checkTyped(input.value);
    if (!typed.ok) {
      showHint(TYPED_HINT[typed.problem]);
      return;
    }
    input.value = '';
    showHint('');
    speak(typed.text);
    app.sfx.select();
    const r = await groups.say(code, profileId, { kind: 'text', text: typed.text });
    if (r === 'ok') return;
    if (!input.value) input.value = typed.text; // give the words back to try again
    showHint(r === 'offline' ? "Couldn't send it. Is the internet on?" : r === 'typing-off' ? 'Typing is switched off for this crew.' : TYPED_HINT[r]);
  };
  const compose = h(
    'form',
    {
      class: 'chat-compose',
      onsubmit: (e: Event) => {
        e.preventDefault();
        void sendTyped();
      },
    },
    input,
    h('button', { class: 'btn btn-primary chat-send', type: 'submit' }, 'Send'),
  );
  const chatSection = h('section', { class: 'chat' }, h('h2', {}, 'Crew chat'), listHost, trayHost, compose, hintEl, buttonsHost);
  body.append(top, chatSection);

  const render = () => {
    const v = groups.view(code);
    if (!v) {
      top.replaceChildren(h('p', { class: 'crew-loading' }, groups.available ? 'Finding your crew…' : 'Crews need the internet, and this version of the game has no server yet.'));
      chatSection.hidden = true;
      return;
    }
    chatSection.hidden = false;
    compose.hidden = !v.typing;
    if (!v.typing) showHint('');
    const now = new Date();
    const { weekday, share } = weekProgress(now, v.timeZone);
    const { total, goal } = v.thisWeek;
    const progress = goal > 0 ? Math.min(1, total / goal) : 0;
    const daysLeft = 6 - weekday;
    const names = new Map(v.members.map((m) => [m.id, m]));

    const deck = h(
      'div',
      { class: 'crew-deck', 'aria-label': 'On deck' },
      ...v.members.map((m) => h('span', { class: 'crew-member' }, avatar(m.avatar as PieceType, 40, false), h('span', { class: 'crew-name' }, m.name))),
    );

    const wheel = h('span', { class: 'crew-wheel', html: WHEEL, style: `transform: rotate(${Math.round(progress * 270)}deg)` });
    const meter = h(
      'section',
      { class: 'crew-meter' },
      wheel,
      h(
        'div',
        { class: 'crew-meter-text' },
        h('p', { class: 'crew-count' }, `${total} of ${goal} levels`),
        h('div', { class: 'crew-bar', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': String(goal), 'aria-valuenow': String(total) }, h('span', { style: `width:${progress * 100}%` })),
        h(
          'p',
          { class: 'crew-days' },
          progress >= 1 ? 'Past the iceberg! Keep sailing!' : daysLeft === 0 ? 'Last day! Steer hard!' : `${daysLeft} ${daysLeft === 1 ? 'day' : 'days'} left to steer past the iceberg`,
        ),
      ),
    );

    const messages = groups.chat(code);
    const list = h(
      'div',
      { class: 'chat-list', 'aria-live': 'polite' },
      ...(messages.length
        ? messages.map((m: ChatMessage) => {
            const who = names.get(m.from);
            const words = chatText(m.body, who?.name ?? 'Someone');
            const mine = m.from === profileId;
            return h(
              'button',
              { class: `chat-msg ${mine ? 'mine' : ''} ${m.body.kind === 'news' ? 'news' : ''}`, type: 'button', onclick: () => speak(words || `${who?.name ?? ''} sent a sticker`) },
              m.body.kind === 'news' ? h('span', { class: 'chat-news-icon', html: ICONS.flag }) : who ? avatar(who.avatar as PieceType, 32, false) : null,
              m.body.kind === 'sticker' ? stickerEl(m.body.sticker, 56) : h('span', { class: 'chat-text' }, words),
            );
          })
        : [h('p', { class: 'chat-empty' }, v.typing ? 'No messages yet this week. Say hi!' : 'No messages yet this week. Send a sticker!')]),
    );

    const trayEl =
      tray === 'stickers'
        ? h(
            'div',
            { class: 'chat-tray stickers' },
            ...STICKERS.map((s) => h('button', { class: 'tray-btn', type: 'button', 'aria-label': s.replace('-', ' '), onclick: () => void send({ kind: 'sticker', sticker: s }, '') }, stickerEl(s, 48))),
          )
        : tray === 'phrases'
          ? h(
              'div',
              { class: 'chat-tray phrases' },
              ...(Object.keys(PHRASES) as PhraseId[]).map((id) => {
                const n = id === 'stuck' ? nextLevel(getProfile(app.store.data, profileId) ?? profile, LEVELS.length) : undefined;
                const msg: ChatBody = { kind: 'phrase', phrase: id, ...(n !== undefined && { n }) };
                const words = chatText(msg, '');
                return h('button', { class: 'tray-phrase', type: 'button', onclick: () => void send(msg, words) }, words);
              }),
            )
          : null;

    top.replaceChildren(h('h2', { class: 'crew-title' }, v.name), h('div', { class: 'voyage-wrap', html: scene(share, progress) }), deck, meter);
    listHost.replaceChildren(list);
    trayHost.replaceChildren(...(trayEl ? [trayEl] : []));
    buttonsHost.replaceChildren(
      h(
        'div',
        { class: 'chat-buttons' },
        h('button', { class: `btn ${tray === 'stickers' ? 'btn-primary' : 'btn-secondary'}`, type: 'button', onclick: () => ((tray = tray === 'stickers' ? 'none' : 'stickers'), render()) }, 'Stickers'),
        h('button', { class: `btn ${tray === 'phrases' ? 'btn-primary' : 'btn-secondary'}`, type: 'button', onclick: () => ((tray = tray === 'phrases' ? 'none' : 'phrases'), render()) }, 'Messages'),
      ),
    );
    list.scrollTop = list.scrollHeight;
    groups.markRead(code, profileId);
    maybeShowVoyage();
  };

  // ---- the end of last week's voyage, once per kid ----
  let voyageShown = false;
  const maybeShowVoyage = () => {
    if (voyageShown) return;
    const result = groups.takeVoyageResult(code, profileId);
    if (!result) return;
    voyageShown = true;
    const card = h(
      'div',
      { class: 'overlay results', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Last week’s voyage' },
      h(
        'div',
        { class: `dialog results-card voyage-end ${result.met ? 'met' : 'missed'}` },
        result.met
          ? h('div', { class: 'voyage-fireworks', 'aria-hidden': 'true' }, ...Array.from({ length: 10 }, (_, i) => h('span', { style: `--i:${i}` })))
          : h('div', { class: 'voyage-splash', 'aria-hidden': 'true' }, ...Array.from({ length: 8 }, (_, i) => h('span', { style: `--i:${i}` }))),
        h('h2', { class: 'results-title' }, result.met ? 'You dodged the iceberg!' : 'Bump! Splash!'),
        h('p', { class: 'results-message' }, `Last week the crew won ${result.total} of ${result.goal} levels.`),
        result.met
          ? h('p', { class: 'results-message' }, 'Everyone gets a pick axe, a rocket, an anchor and a fan!')
          : h('p', { class: 'results-message' }, "Let's steer harder next week!"),
        h('div', { class: 'dialog-buttons' }, h('button', { class: 'btn btn-primary', type: 'button', onclick: () => card.remove() }, 'Ahoy!')),
      ),
    );
    el.append(card);
    if (result.met) app.sfx.fanfare();
    else app.sfx.aww();
  };

  const el = h('div', { class: 'screen' }, header, body);
  const unsubscribe = groups.subscribe(() => !destroyed && render());
  render();
  void groups.refresh(code);
  // While the screen is open: new chat every 15 seconds (it carries the crew total too).
  timer = window.setInterval(() => {
    if (document.visibilityState === 'visible') void groups.refresh(code);
  }, 15_000);
  return {
    el,
    destroy() {
      destroyed = true;
      window.clearInterval(timer);
      unsubscribe();
    },
  };
}
