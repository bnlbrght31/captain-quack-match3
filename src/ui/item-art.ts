// Special item art, drawn as SVG in code (original artwork). 100×100 viewBox.
import type { ItemKind } from '../engine';
import { NEW_ITEM_NAMES, newGoalSvg } from './big-item-art';

/** A toy crate: 1 layer cardboard with tape, 2 wooden planks, 3 wood tied with rope. */
export function crateSvg(layers: number): string {
  const cardboard = layers <= 1;
  const base = cardboard ? '#D9A866' : '#B9824B';
  const dark = cardboard ? '#B7864A' : '#8A5A2E';
  const light = cardboard ? '#EBC48D' : '#D6A56E';
  const planks = cardboard
    ? `<rect x="10" y="44" width="80" height="12" fill="#F3E2B8" opacity="0.9"/><path d="M10 50 h80" stroke="#D8C08E" stroke-width="1.5"/>`
    : `<path d="M10 37 h80 M10 63 h80" stroke="${dark}" stroke-width="3"/>
       <path d="M14 14 L86 86 M86 14 L14 86" stroke="${dark}" stroke-width="7" stroke-linecap="round" opacity="0.85"/>
       <path d="M14 14 L86 86 M86 14 L14 86" stroke="${light}" stroke-width="3" stroke-linecap="round" opacity="0.7"/>`;
  const rope =
    layers >= 3
      ? `<path d="M50 8 V92 M8 50 H92" stroke="#E9D9A6" stroke-width="7"/>
         <path d="M50 8 V92 M8 50 H92" stroke="#C8B077" stroke-width="7" stroke-dasharray="3 4"/>
         <circle cx="50" cy="50" r="9" fill="#E9D9A6" stroke="#C8B077" stroke-width="2"/>`
      : '';
  const nails = cardboard ? '' : [16, 84].flatMap((x) => [16, 84].map((y) => `<circle cx="${x}" cy="${y}" r="2.6" fill="#5B3A1C"/>`)).join('');
  return `<svg viewBox="0 0 100 100" aria-hidden="true">
    <rect x="6" y="6" width="88" height="88" rx="10" fill="${dark}"/>
    <rect x="10" y="10" width="80" height="80" rx="7" fill="${base}"/>
    <rect x="10" y="10" width="80" height="10" rx="5" fill="${light}" opacity="0.7"/>
    ${planks}${nails}${rope}
  </svg>`;
}

/** A shiny soap bubble (drawn over a piece). */
export const BUBBLE_SVG = `<svg viewBox="0 0 100 100" aria-hidden="true">
  <defs>
    <radialGradient id="cq-bub" cx="50%" cy="50%" r="50%">
      <stop offset="0.62" stop-color="#ffffff" stop-opacity="0"/>
      <stop offset="0.9" stop-color="#bfe9ff" stop-opacity="0.55"/>
      <stop offset="1" stop-color="#e7c8ff" stop-opacity="0.85"/>
    </radialGradient>
  </defs>
  <circle cx="50" cy="50" r="46" fill="url(#cq-bub)" stroke="#ffffff" stroke-width="2.5" stroke-opacity="0.9"/>
  <path d="M24 34 A30 30 0 0 1 44 16" stroke="#fff" stroke-width="6" stroke-linecap="round" fill="none" opacity="0.9"/>
  <circle cx="70" cy="74" r="4" fill="#fff" opacity="0.75"/>
</svg>`;

/** A sandy tile (for the goal strip; on the board sand is a cell background). */
const SAND_SVG = `<svg viewBox="0 0 100 100" aria-hidden="true">
  <rect x="6" y="6" width="88" height="88" rx="16" fill="#F2D59A"/>
  <path d="M6 66 q22 -12 44 0 t44 0 V94 H6z" fill="#E6BF73"/>
  ${[[24, 30], [60, 22], [76, 44], [38, 52], [20, 80], [70, 78], [50, 84]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="3" fill="#C99A4A"/>`).join('')}
  <path d="M58 40 l8 -6 l8 6 l-8 6z" fill="#FF9F80"/>
</svg>`;

/** The paint colors: one bold violet, so painted squares stand out from the pastel tiles. */
export const PAINT = { main: '#A35CFF', dark: '#7438DB', light: '#D2B0FF' };

/** A paint can: a silver pail brimming with violet paint, a drip running down its side. */
export const PAINT_CAN_SVG = `<svg viewBox="0 0 100 100" aria-hidden="true">
  <path d="M22 34 Q50 2 78 34" stroke="#8A97A8" stroke-width="5" fill="none" stroke-linecap="round"/>
  <path d="M18 34 H82 L76 88 Q50 96 24 88 Z" fill="#C9D3DE"/>
  <path d="M18 34 H82 L80 50 H20 Z" fill="#E6ECF2"/>
  <path d="M30 50 H72 L69 76 H33 Z" fill="${PAINT.main}"/>
  <path d="M38 58 l6 -4 l6 4 l6 -4 l6 4" stroke="#fff" stroke-width="3" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
  <ellipse cx="50" cy="34" rx="32" ry="9" fill="${PAINT.dark}"/>
  <ellipse cx="50" cy="33" rx="28" ry="6.5" fill="${PAINT.main}"/>
  <ellipse cx="42" cy="31.5" rx="9" ry="2.2" fill="${PAINT.light}" opacity="0.9"/>
  <path d="M74 36 Q77 46 74 54 Q71 58 70 52 Q69 44 66 38 Z" fill="${PAINT.main}"/>
  <path d="M24 88 Q50 96 76 88" stroke="#8A97A8" stroke-width="3" fill="none"/>
</svg>`;

/** A painted square with a fresh drip (for the goal strip and the painting badge). */
const PAINT_SVG = `<svg viewBox="0 0 100 100" aria-hidden="true">
  <rect x="6" y="6" width="88" height="88" rx="16" fill="${PAINT.main}"/>
  <path d="M6 30 Q6 6 30 6 H70 Q94 6 94 30 V40 Q86 46 80 40 Q74 56 66 44 Q58 38 50 46 Q42 60 34 46 Q26 38 18 46 Q10 50 6 42 Z" fill="${PAINT.light}" opacity="0.55"/>
  <path d="M74 52 Q78 70 74 80 Q70 84 69 78 Q68 66 70 54 Z" fill="${PAINT.dark}"/>
  <ellipse cx="32" cy="22" rx="12" ry="4" fill="#fff" opacity="0.6"/>
</svg>`;

/** The item's picture for goals. */
export function itemSvg(kind: ItemKind): string {
  const newer = newGoalSvg(kind);
  if (newer) return newer;
  if (kind === 'paint') return PAINT_SVG;
  if (kind === 'paintCan') return PAINT_CAN_SVG;
  if (kind === 'crate') return crateSvg(2);
  if (kind === 'toy') return TOY_SVG;
  if (kind === 'seaweed') return SEAWEED_SVG;
  if (kind === 'bubble') return `<svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="40" fill="#D8F1FF"/>${BUBBLE_SVG.replace(/^<svg[^>]*>|<\/svg>$/g, '')}</svg>`;
  return SAND_SVG;
}

export const ITEM_NAME: Record<ItemKind, string> = {
  crate: 'toy crates',
  bubble: 'soap bubbles',
  sand: 'sand',
  toy: 'lost toys',
  seaweed: 'seaweed',
  paint: 'squares to paint',
  paintCan: 'paint cans',
  ...(NEW_ITEM_NAMES as Record<Exclude<ItemKind, 'crate' | 'bubble' | 'sand' | 'toy' | 'seaweed' | 'paint' | 'paintCan'>, string>),
};

/** A little toy sailboat: falls like a piece, never matches. */
export const TOY_SVG = `<svg viewBox="0 0 100 100" aria-hidden="true">
  <path d="M50 14 V64" stroke="#8A5A2E" stroke-width="4"/>
  <path d="M52 16 L80 58 H52 Z" fill="#FFFFFF" stroke="#C9D6E3" stroke-width="2"/>
  <path d="M48 24 L26 58 H48 Z" fill="#FF6B6B"/>
  <path d="M16 64 H84 L74 84 H26 Z" fill="#4AA8FF"/>
  <path d="M16 64 H84 L82 68 H18 Z" fill="#FFD21F"/>
  <circle cx="38" cy="74" r="3.5" fill="#fff"/><circle cx="50" cy="74" r="3.5" fill="#fff"/><circle cx="62" cy="74" r="3.5" fill="#fff"/>
</svg>`;

/** Wavy seaweed filling a cell. */
export const SEAWEED_SVG = `<svg viewBox="0 0 100 100" aria-hidden="true">
  <rect x="6" y="6" width="88" height="88" rx="22" fill="#2E8C6A"/>
  <path d="M26 92 C14 70 38 58 24 34 C18 22 28 12 30 10" stroke="#7BD88F" stroke-width="10" fill="none" stroke-linecap="round"/>
  <path d="M52 92 C64 72 40 56 54 32 C60 20 52 12 50 8" stroke="#A3E89A" stroke-width="10" fill="none" stroke-linecap="round"/>
  <path d="M76 92 C66 76 86 62 74 42 C70 34 76 26 80 22" stroke="#7BD88F" stroke-width="9" fill="none" stroke-linecap="round"/>
  <circle cx="64" cy="22" r="4" fill="#D8F1FF" opacity="0.8"/><circle cx="36" cy="52" r="3" fill="#D8F1FF" opacity="0.7"/>
</svg>`;
