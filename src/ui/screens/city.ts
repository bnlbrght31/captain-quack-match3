import type { App } from '../../app';
import { canPlace, CITY_SIZE, cityCash, cityItems, isKindOpen, squareKey, type CityItem } from '../../game/city';
import { CITY_GROUPS, CITY_KINDS, type CityGroup, type CityKind } from '../../game/city-catalog';
import { buildCityItem, getProfile, moveCityItem, removeCityItem, type Profile } from '../../game/save';
import { cityPicture, islandSvg, JOINS, SQ_H } from '../city-art';
import { cornerFor, depth, itemAt, nearestFree, toGround, toMap } from '../city-geometry';
import { h, type Screen } from '../dom';
import { ICONS } from '../icons';
import { formatScore, iconButton, muteButton } from '../widgets';

const MIN_ZOOM = 0.3;
const MAX_ZOOM = 1.8;
/** How far a finger can wander (px) and still count as a tap. */
const TAP_SLOP = 9;

type Mode =
  | { kind: 'look' }
  | { kind: 'picked'; key: string }
  | { kind: 'place'; what: CityKind; x: number; y: number; moving: string | null }
  | { kind: 'brush'; what: CityKind }
  | { kind: 'dig' };

/** A kid's city: an island to fill with buildings bought with cash from levels. */
export function cityScreen(app: App, profileId: string): Screen {
  if (!getProfile(app.store.data, profileId)) {
    window.setTimeout(() => app.showProfiles());
    return { el: h('div') };
  }
  const me = (): Profile | undefined => getProfile(app.store.data, profileId);

  let mode: Mode = { kind: 'look' };
  let group: CityGroup = 'homes';
  const cam = { x: 0, y: 0, z: 0.7 };

  // ---- the page ----
  const cashText = h('span');
  const cashChip = h('span', { class: 'star-chip cash-chip' }, h('span', { class: 'star-chip-icon', html: ICONS.cash }), cashText);
  const itemsEl = h('div');
  const ghost = h('div', { class: 'city-ghost' });
  const world = h('div', { class: 'city-world' }, h('div', { html: islandSvg(CITY_SIZE) }), itemsEl, ghost);
  const note = h('p', { class: 'city-note', role: 'status' });
  const view = h(
    'div',
    { class: 'city-view' },
    world,
    note,
    h(
      'div',
      { class: 'city-zoom' },
      iconButton(ICONS.plus, 'Zoom in', () => zoomBy(1.3), 'small'),
      iconButton(ICONS.minus, 'Zoom out', () => zoomBy(1 / 1.3), 'small'),
    ),
  );
  const panel = h('div', { class: 'city-panel' });
  const el = h(
    'div',
    { class: 'screen city' },
    h(
      'header',
      { class: 'topbar' },
      iconButton(ICONS.back, 'Back', () => app.showHome(profileId)),
      h('h1', { class: 'topbar-title' }, 'My City'),
      cashChip,
      muteButton(app.sfx),
    ),
    view,
    panel,
  );

  // ---- camera ----
  const middleOfView = () => ({ px: view.clientWidth / 2, py: view.clientHeight / 2 });
  const applyCamera = () => {
    // Keep the middle of the screen over the island, so it can't get lost.
    const { px, py } = middleOfView();
    const g = toGround((px - cam.x) / cam.z, (py - cam.y) / cam.z);
    const clamp = (v: number) => Math.min(CITY_SIZE, Math.max(0, v));
    const to = toMap(clamp(g.x), clamp(g.y));
    cam.x = px - to.mx * cam.z;
    cam.y = py - to.my * cam.z;
    world.style.transform = `translate(${cam.x}px, ${cam.y}px) scale(${cam.z})`;
  };
  const zoomAt = (z: number, px: number, py: number) => {
    const next = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z));
    cam.x = px - ((px - cam.x) / cam.z) * next;
    cam.y = py - ((py - cam.y) / cam.z) * next;
    cam.z = next;
    applyCamera();
  };
  const zoomBy = (f: number) => {
    const { px, py } = middleOfView();
    zoomAt(cam.z * f, px, py);
  };
  const lookAt = (gx: number, gy: number) => {
    const { px, py } = middleOfView();
    const m = toMap(gx, gy);
    cam.x = px - m.mx * cam.z;
    cam.y = py - m.my * cam.z;
    applyCamera();
  };
  /** The ground point under a spot on the screen. */
  const groundAt = (clientX: number, clientY: number) => {
    const r = view.getBoundingClientRect();
    return toGround((clientX - r.left - cam.x) / cam.z, (clientY - r.top - cam.y) / cam.z);
  };

  // ---- drawing the city ----
  const shown = new Map<string, HTMLImageElement>();
  const picture = (kind: CityKind, x: number, y: number, mask = 0) => {
    const pic = cityPicture(kind, mask);
    const m = toMap(x, y);
    const img = h('img', { src: pic.url, alt: '', draggable: 'false', width: pic.width, height: pic.height });
    img.style.left = `${m.mx - pic.width / 2}px`;
    img.style.top = `${m.my - pic.above}px`;
    return img;
  };

  const drawItems = () => {
    const items = cityItems(me()?.city ?? {});
    const kindAt = new Map(items.map((i) => [i.key, i.kind.id]));
    const seen = new Set<string>();
    for (const i of items) {
      let mask = 0;
      if (JOINS.has(i.kind.id)) {
        const same = (x: number, y: number) => kindAt.get(squareKey(x, y)) === i.kind.id;
        mask = (same(i.x, i.y - 1) ? 1 : 0) | (same(i.x + 1, i.y) ? 2 : 0) | (same(i.x, i.y + 1) ? 4 : 0) | (same(i.x - 1, i.y) ? 8 : 0);
      }
      seen.add(i.key);
      const look = `${i.kind.id}/${mask}`;
      let img = shown.get(i.key);
      if (img?.dataset.look !== look) {
        img?.remove();
        img = picture(i.kind, i.x, i.y, mask);
        img.dataset.look = look;
        // Flat squares go under everything, so they never cover a neighbor's edge.
        img.style.zIndex = JOINS.has(i.kind.id) ? '0' : String(depth(i.x, i.y, i.kind.size));
        itemsEl.append(img);
        shown.set(i.key, img);
      }
      img.classList.toggle('picked', mode.kind === 'picked' && mode.key === i.key);
      img.classList.toggle('lifted', mode.kind === 'place' && mode.moving === i.key);
    }
    for (const [key, img] of shown) {
      if (seen.has(key)) continue;
      img.remove();
      shown.delete(key);
    }
  };

  const drawGhost = () => {
    ghost.replaceChildren();
    if (mode.kind !== 'place') return;
    const { what, x, y, moving } = mode;
    const ok = canPlace(me()?.city ?? {}, what, x, y, moving ?? undefined);
    const m = toMap(x, y);
    const [w, t] = [what.size * SQ_H, what.size * (SQ_H / 2)];
    const mat = h('div', {
      html: `<svg class="city-mat" style="left:${m.mx - w}px;top:${m.my}px" width="${w * 2}" height="${t * 2}" aria-hidden="true"><path d="M${w} 2L${w * 2 - 4} ${t}L${w} ${t * 2 - 2}L4 ${t}z" fill="${ok ? '#fff' : '#f0574a'}" stroke="${ok ? '#ffd21f' : '#e0352b'}" stroke-width="12" stroke-linejoin="round"/></svg>`,
    });
    const img = picture(what, x, y);
    img.classList.toggle('blocked', !ok);
    ghost.append(mat, img);
    const go = panel.querySelector<HTMLButtonElement>('.city-go');
    if (go) go.disabled = !ok;
  };

  let noteTimer = 0;
  const say = (text: string) => {
    note.textContent = text;
    note.classList.add('on');
    window.clearTimeout(noteTimer);
    noteTimer = window.setTimeout(() => note.classList.remove('on'), 2800);
  };

  // ---- the panel at the bottom ----
  const button = (label: string, cls: string, onClick: () => void, icon = '') =>
    h('button', { class: `btn ${cls}`, type: 'button', onclick: onClick }, icon ? h('span', { class: 'btn-icon', html: icon }) : null, label);

  const shopCard = (kind: CityKind, p: Profile, cash: number) => {
    const open = isKindOpen(p, kind);
    const enough = cash >= kind.cost;
    const label = open ? `${kind.name}, ${kind.cost} cash${enough ? '' : ', not enough cash yet'}` : `${kind.name}, opens when you win level ${kind.level}`;
    return h(
      'button',
      {
        class: `city-card ${open ? '' : 'locked'} ${open && !enough ? 'poor' : ''}`,
        type: 'button',
        'aria-label': label,
        onclick: () => choose(kind),
      },
      h('img', { src: cityPicture(kind).url, alt: '', draggable: 'false' }),
      h('span', { class: 'city-card-name' }, kind.name),
      open
        ? h('span', { class: 'city-price' }, h('span', { class: 'city-price-icon', html: ICONS.cash }), formatScore(kind.cost))
        : h('span', { class: 'city-price' }, h('span', { class: 'city-price-icon', html: ICONS.lock }), `Level ${kind.level}`),
    );
  };

  const drawPanel = () => {
    const p = me();
    if (!p) return;
    const cash = cityCash(p);
    cashText.textContent = formatScore(cash);
    cashChip.setAttribute('aria-label', `${cash} cash`);

    if (mode.kind === 'place') {
      const { what, moving } = mode;
      panel.replaceChildren(
        h('p', { class: 'city-hint' }, `Drag the ${what.name} into place`),
        h(
          'div',
          { class: 'city-actions' },
          button('Cancel', 'btn-secondary', () => setMode({ kind: 'look' })),
          button(moving ? 'Put it here' : 'Build!', 'btn-primary city-go', finishPlacing),
        ),
      );
      return;
    }
    if (mode.kind === 'picked') {
      const { key } = mode;
      const item = cityItems(p.city).find((i) => i.key === key);
      if (!item) return;
      panel.replaceChildren(
        h('p', { class: 'city-hint' }, item.kind.name),
        h(
          'div',
          { class: 'city-actions' },
          button('Move', 'btn-primary', () => setMode({ kind: 'place', what: item.kind, x: item.x, y: item.y, moving: key })),
          button(`Sell for ${formatScore(item.kind.cost)}`, 'btn-secondary', () => {
            mode = { kind: 'look' };
            app.store.update((s) => removeCityItem(s, profileId, key));
            app.sfx.splash();
          }),
          button('Done', 'btn-secondary', () => setMode({ kind: 'look' })),
        ),
      );
      return;
    }
    if (mode.kind === 'brush' || mode.kind === 'dig') {
      const what = mode.kind === 'brush' ? mode.what : null;
      panel.replaceChildren(
        h('p', { class: 'city-hint' }, what ? `Tap or drag to add ${what.name} (${what.cost} each)` : 'Tap or drag over roads and plants to dig them up'),
        h('div', { class: 'city-actions' }, button('Done', 'btn-primary', () => setMode({ kind: 'look' }))),
      );
      return;
    }
    const oldRow = panel.querySelector<HTMLElement>('.city-cards');
    const keep = oldRow?.dataset.group === group ? oldRow.scrollLeft : 0;
    const kinds = CITY_KINDS.filter((c) => c.group === group).sort((a, b) => a.level - b.level || a.cost - b.cost);
    const row = h(
      'div',
      { class: 'city-cards', 'data-group': group },
      group === 'nature'
        ? h(
            'button',
            { class: 'city-card', type: 'button', onclick: () => setMode({ kind: 'dig' }) },
            h('span', { class: 'city-shovel', html: ICONS.shovel }),
            h('span', { class: 'city-card-name' }, 'Dig up'),
            h('span', { class: 'city-price' }, 'Cash back'),
          )
        : null,
      ...kinds.map((c) => shopCard(c, p, cash)),
    );
    panel.replaceChildren(
      h(
        'div',
        { class: 'city-tabs' },
        ...CITY_GROUPS.map((g) =>
          h(
            'button',
            {
              class: `city-tab ${g.id === group ? 'on' : ''}`,
              type: 'button',
              'aria-pressed': g.id === group ? 'true' : 'false',
              onclick: () => {
                group = g.id;
                drawPanel();
              },
            },
            g.title,
          ),
        ),
      ),
      row,
    );
    row.scrollLeft = keep;
  };

  const redraw = () => {
    drawItems();
    drawPanel();
    drawGhost();
  };
  const setMode = (m: Mode) => {
    mode = m;
    note.classList.remove('on');
    redraw();
  };

  // ---- building ----
  const choose = (kind: CityKind) => {
    app.sfx.unlock();
    const p = me();
    if (!p) return;
    if (!isKindOpen(p, kind)) return say(`Win level ${kind.level} to open the ${kind.name}!`);
    const short = kind.cost - cityCash(p);
    if (short > 0) return say(`Win levels to earn ${formatScore(short)} more cash!`);
    app.sfx.select();
    if (kind.brush) return setMode({ kind: 'brush', what: kind });
    const r = view.getBoundingClientRect();
    const g = groundAt(r.left + r.width / 2, r.top + r.height / 2);
    const want = cornerFor(g.x, g.y, kind.size);
    const spot = nearestFree(want.x, want.y, (x, y) => canPlace(p.city, kind, x, y));
    if (!spot) return say('No room left! Move or sell something first.');
    setMode({ kind: 'place', what: kind, ...spot, moving: null });
  };

  /** A new building drops in with a bounce. */
  const bounce = (key: string) =>
    shown.get(key)?.animate(
      [
        { transform: 'translateY(-46px) scale(1, 1.08)', opacity: 0.4 },
        { transform: 'translateY(0) scale(1.1, 0.86)', opacity: 1, offset: 0.55 },
        { transform: 'translateY(-6px) scale(0.97, 1.05)', offset: 0.78 },
        { transform: 'none' },
      ],
      { duration: 480, easing: 'ease-out' },
    );

  const finishPlacing = () => {
    if (mode.kind !== 'place') return;
    const { what, x, y, moving } = mode;
    const before = app.store.data;
    // Leave placing first: the save's change listener redraws the screen.
    const was = mode;
    mode = { kind: 'look' };
    app.store.update((s) => (moving ? moveCityItem(s, profileId, moving, x, y) : buildCityItem(s, profileId, what, x, y)));
    if (app.store.data === before && !(moving && moving === squareKey(x, y))) {
      setMode(was);
      return say('It doesn’t fit there.');
    }
    redraw();
    bounce(squareKey(x, y));
    if (moving) app.sfx.land();
    else if (what.cost >= 400) app.sfx.fanfare();
    else app.sfx.toyHome();
  };

  /** Paint (or dig up) the square under the finger. */
  const paintAt = (clientX: number, clientY: number) => {
    const g = groundAt(clientX, clientY);
    const [x, y] = [Math.floor(g.x), Math.floor(g.y)];
    const p = me();
    if (!p || x < 0 || y < 0 || x >= CITY_SIZE || y >= CITY_SIZE) return;
    if (mode.kind === 'dig') {
      const item = cityItems(p.city).find((i) => i.kind.brush && i.x === x && i.y === y);
      if (!item) return;
      app.store.update((s) => removeCityItem(s, profileId, item.key));
      app.sfx.land();
    } else if (mode.kind === 'brush') {
      const { what } = mode;
      if (!canPlace(p.city, what, x, y)) return;
      if (cityCash(p) < what.cost) return say('Out of cash! Win levels to earn more.');
      app.store.update((s) => buildCityItem(s, profileId, what, x, y));
      bounce(squareKey(x, y));
      app.sfx.land();
    }
  };

  // ---- fingers ----
  const fingers = new Map<number, { x: number; y: number }>();
  let start = { x: 0, y: 0 };
  let last = { x: 0, y: 0 };
  let doing: 'maybe-tap' | 'pan' | 'paint' | 'ghost' | 'pinch' | null = null;
  let grab = { x: 0, y: 0 };

  const onGhost = (clientX: number, clientY: number) => {
    if (mode.kind !== 'place') return false;
    const { what, x, y } = mode;
    const g = groundAt(clientX, clientY);
    const m = toMap(g.x, g.y);
    const pretend: CityItem = { key: '', kind: what, x, y, at: 0 };
    return itemAt([pretend], m.mx, m.my, () => cityPicture(what).above) !== null;
  };
  const moveGhost = (gx: number, gy: number) => {
    if (mode.kind !== 'place') return;
    const to = cornerFor(gx, gy, mode.what.size);
    if (to.x === mode.x && to.y === mode.y) return;
    mode = { ...mode, ...to };
    drawGhost();
  };

  const down = (e: PointerEvent) => {
    if ((e.target as Element).closest('.city-zoom')) return;
    app.sfx.unlock();
    try {
      view.setPointerCapture(e.pointerId);
    } catch {
      // The finger already lifted.
    }
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (fingers.size === 2) {
      doing = 'pinch';
      return;
    }
    if (fingers.size > 2) return;
    start = last = { x: e.clientX, y: e.clientY };
    if (mode.kind === 'place' && onGhost(e.clientX, e.clientY)) {
      doing = 'ghost';
      const g = groundAt(e.clientX, e.clientY);
      grab = { x: mode.x + mode.what.size / 2 - g.x, y: mode.y + mode.what.size / 2 - g.y };
    } else doing = 'maybe-tap';
  };

  const move = (e: PointerEvent) => {
    const f = fingers.get(e.pointerId);
    if (!f) return;
    if (doing === 'pinch' && fingers.size === 2) {
      const other = [...fingers.entries()].find(([id]) => id !== e.pointerId)![1];
      const r = view.getBoundingClientRect();
      const was = Math.hypot(f.x - other.x, f.y - other.y);
      const now = Math.hypot(e.clientX - other.x, e.clientY - other.y);
      cam.x += (e.clientX - f.x) / 2;
      cam.y += (e.clientY - f.y) / 2;
      fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      zoomAt(cam.z * (was > 0 ? now / was : 1), (e.clientX + other.x) / 2 - r.left, (e.clientY + other.y) / 2 - r.top);
      return;
    }
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (doing === 'maybe-tap' && Math.hypot(e.clientX - start.x, e.clientY - start.y) > TAP_SLOP) {
      doing = mode.kind === 'brush' || mode.kind === 'dig' ? 'paint' : 'pan';
      if (doing === 'paint') paintAt(start.x, start.y);
    }
    if (doing === 'pan') {
      cam.x += e.clientX - last.x;
      cam.y += e.clientY - last.y;
      applyCamera();
    } else if (doing === 'paint') {
      // Fill in the squares between two events, so a fast finger leaves no gaps.
      const steps = Math.max(1, Math.ceil(Math.hypot(e.clientX - last.x, e.clientY - last.y) / (10 * cam.z)));
      for (let i = 1; i <= steps; i++) paintAt(last.x + ((e.clientX - last.x) * i) / steps, last.y + ((e.clientY - last.y) * i) / steps);
    } else if (doing === 'ghost') {
      const g = groundAt(e.clientX, e.clientY);
      moveGhost(g.x + grab.x, g.y + grab.y);
    }
    last = { x: e.clientX, y: e.clientY };
  };

  const up = (e: PointerEvent) => {
    if (!fingers.delete(e.pointerId)) return;
    if (doing === 'maybe-tap' && e.type === 'pointerup') tap(e.clientX, e.clientY);
    // After a pinch, wait for every finger to lift before doing anything else.
    if (fingers.size === 0) doing = null;
  };

  const tap = (clientX: number, clientY: number) => {
    if (mode.kind === 'brush' || mode.kind === 'dig') return paintAt(clientX, clientY);
    const g = groundAt(clientX, clientY);
    if (mode.kind === 'place') return moveGhost(g.x, g.y);
    const m = toMap(g.x, g.y);
    const item = itemAt(cityItems(me()?.city ?? {}), m.mx, m.my, (i) => cityPicture(i.kind).above);
    if (item) {
      app.sfx.select();
      setMode({ kind: 'picked', key: item.key });
    } else if (mode.kind === 'picked') setMode({ kind: 'look' });
  };

  view.addEventListener('pointerdown', down);
  view.addEventListener('pointermove', move);
  view.addEventListener('pointerup', up);
  view.addEventListener('pointercancel', up);
  view.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      const r = view.getBoundingClientRect();
      zoomAt(cam.z * Math.exp(-e.deltaY * 0.002), e.clientX - r.left, e.clientY - r.top);
    },
    { passive: false },
  );

  // ---- start, and keep up with changes from another device ----
  const stopListening = app.store.onChange(() => {
    const p = me();
    if (!p) return;
    const key = mode.kind === 'picked' ? mode.key : mode.kind === 'place' ? mode.moving : null;
    if (key && !cityItems(p.city).some((i) => i.key === key)) mode = { kind: 'look' };
    redraw();
  });
  redraw();

  let placed = false;
  let seenSize = { w: 0, h: 0 };
  const resize = new ResizeObserver(() => {
    if (!view.clientWidth) return;
    // Turning the device (or the panel changing) keeps the same spot in the middle.
    cam.x += (view.clientWidth - seenSize.w) / 2;
    cam.y += (view.clientHeight - seenSize.h) / 2;
    seenSize = { w: view.clientWidth, h: view.clientHeight };
    if (placed) return applyCamera();
    placed = true;
    // Start over the middle of what's built (or of the island).
    const items = cityItems(me()?.city ?? {});
    const mean = (f: (i: CityItem) => number) => (items.length ? items.reduce((s, i) => s + f(i) + i.kind.size / 2, 0) / items.length : CITY_SIZE / 2);
    lookAt(mean((i) => i.x), mean((i) => i.y));
  });
  resize.observe(view);
  if (cityItems(me()?.city ?? {}).length === 0) say('Welcome to your island! Pick something to build.');

  return {
    el,
    destroy() {
      stopListening();
      resize.disconnect();
      window.clearTimeout(noteTimer);
    },
  };
}
