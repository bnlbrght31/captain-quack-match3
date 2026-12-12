// Booster art, drawn as SVG in code (original artwork, no assets). Each returns markup for a
// 100×100 viewBox. Small idle animations live in style.css (.bst-*).
import type { BoosterKind, Orientation } from '../engine';

const RAINBOW = ['#FF5A5A', '#FFA53A', '#FFD93A', '#6CD45A', '#4AA8FF', '#A46CFF'];

function wedge(i: number, n: number, r: number): string {
  const a0 = (i / n) * Math.PI * 2 - Math.PI / 2;
  const a1 = ((i + 1) / n) * Math.PI * 2 - Math.PI / 2;
  const p = (a: number) => `${(r * Math.cos(a)).toFixed(2)} ${(r * Math.sin(a)).toFixed(2)}`;
  return `<path d="M0 0 L${p(a0)} A${r} ${r} 0 0 1 ${p(a1)} Z" fill="${RAINBOW[i]}"/>`;
}

const rainbow = () => `
  <defs>
    <radialGradient id="cq-gloss" cx="35%" cy="28%" r="70%">
      <stop offset="0" stop-color="#fff" stop-opacity="0.95"/>
      <stop offset="0.4" stop-color="#fff" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <g transform="translate(50 52)">
    <g class="bst-spin">${RAINBOW.map((_, i) => wedge(i, RAINBOW.length, 33)).join('')}</g>
    <circle r="33" fill="url(#cq-gloss)"/>
    <circle r="33" fill="none" stroke="rgba(18,53,91,0.18)" stroke-width="2.5"/>
    <path d="M0 -11 L3 -3 L11 0 L3 3 L0 11 L-3 3 L-11 0 L-3 -3Z" fill="#fff"/>
  </g>`;

const bomb = () => `
  <defs>
    <radialGradient id="cq-ball" cx="38%" cy="34%" r="70%">
      <stop offset="0" stop-color="#7584AE"/>
      <stop offset="0.5" stop-color="#2F3B5E"/>
      <stop offset="1" stop-color="#141A2E"/>
    </radialGradient>
  </defs>
  <path d="M64 30 Q72 16 82 17" stroke="#9A7646" stroke-width="4.5" fill="none" stroke-linecap="round"/>
  <rect x="55" y="24" width="15" height="12" rx="3" fill="#56627E" transform="rotate(38 62 30)"/>
  <circle cx="47" cy="57" r="30" fill="url(#cq-ball)"/>
  <ellipse cx="37" cy="45" rx="9" ry="6" fill="#fff" opacity="0.35" transform="rotate(-25 37 45)"/>
  <g class="bst-spark" transform="translate(84 16)">
    <path d="M0 -10 L2.5 -2.5 L10 0 L2.5 2.5 L0 10 L-2.5 2.5 L-10 0 L-2.5 -2.5Z" fill="#FFD21F"/>
    <circle r="3.5" fill="#FF8A1F"/>
  </g>`;

/** A firework rocket pointing right; vertical rockets are the same art turned upright. */
const rocket = (orientation: Orientation = 'horizontal') => `
  <g transform="${orientation === 'vertical' ? 'rotate(-90 50 50)' : ''}">
    <g class="bst-flame">
      <path d="M25 43 Q8 50 25 57 Q17 50 25 43Z" fill="#FFB020"/>
      <path d="M25 46 Q15 50 25 54 Q21 50 25 46Z" fill="#FFE27A"/>
    </g>
    <path d="M30 40 L19 29 L40 40Z" fill="#E84A3F"/>
    <path d="M30 60 L19 71 L40 60Z" fill="#E84A3F"/>
    <path d="M26 40 H69 L87 50 L69 60 H26 Q21 50 26 40Z" fill="#FFFFFF" stroke="rgba(18,53,91,0.25)" stroke-width="2"/>
    <path d="M69 40 L87 50 L69 60Z" fill="#FF5A4E"/>
    <rect x="34" y="40" width="6" height="20" fill="#FF5A4E"/>
    <circle cx="56" cy="50" r="6" fill="#4AA8FF" stroke="#fff" stroke-width="2.5"/>
    <path d="M8 50 h6 M86 50 h6" stroke="rgba(18,53,91,0.35)" stroke-width="3" stroke-linecap="round"/>
  </g>`;

const helicopter = () => `
  <path d="M64 55 H86" stroke="#1F9E92" stroke-width="7" stroke-linecap="round"/>
  <g class="bst-tail" transform="translate(87 55)"><ellipse rx="3" ry="9" fill="#2E3A5C" opacity="0.7"/></g>
  <path d="M32 82 H66 M40 72 V82 M58 72 V82" stroke="#2E3A5C" stroke-width="3.5" stroke-linecap="round"/>
  <ellipse cx="48" cy="57" rx="24" ry="17" fill="#26B8A9"/>
  <path d="M50 42 A17 15 0 0 1 70 56 H50Z" fill="#D2F4FF" stroke="#fff" stroke-width="2"/>
  <ellipse cx="38" cy="50" rx="7" ry="4" fill="#fff" opacity="0.35"/>
  <rect x="45" y="33" width="6" height="8" rx="2" fill="#2E3A5C"/>
  <g class="bst-rotor" transform="translate(48 33)">
    <ellipse rx="36" ry="4.5" fill="#2E3A5C" opacity="0.85"/>
  </g>`;

export function boosterSvg(kind: BoosterKind, orientation?: Orientation): string {
  const body =
    kind === 'rainbow' ? rainbow() : kind === 'bomb' ? bomb() : kind === 'rocket' ? rocket(orientation) : helicopter();
  return `<svg viewBox="0 0 100 100" aria-hidden="true">${body}</svg>`;
}

export const BOOSTER_NAME: Record<BoosterKind, string> = {
  rainbow: 'Rainbow ball',
  bomb: 'Cannonball bomb',
  rocket: 'Rocket',
  helicopter: 'Helicopter',
};
