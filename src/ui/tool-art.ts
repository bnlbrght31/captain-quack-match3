// Panel booster art, drawn as SVG in code (original artwork). Each returns markup for a
// 100×100 viewBox, like booster-art.ts.
import type { PanelTool } from '../engine';
import { boosterSvg } from './booster-art';

const pickaxe = () => `
  <g transform="rotate(-38 50 50)">
    <rect x="45" y="22" width="10" height="68" rx="5" fill="#B9844E"/>
    <rect x="45" y="22" width="4" height="68" rx="2" fill="#D9A56C"/>
    <rect x="44" y="70" width="12" height="7" rx="2" fill="#8A5A2E"/>
    <path d="M14 30 Q50 6 86 30 L80 36 Q50 20 20 36 Z" fill="#8E9BB3"/>
    <path d="M14 30 Q50 6 86 30 L84 32 Q50 12 16 32 Z" fill="#C8D2E4"/>
    <rect x="42" y="16" width="16" height="16" rx="4" fill="#5E6B85"/>
  </g>`;

const anchor = () => `
  <circle cx="50" cy="17" r="9" fill="none" stroke="#12355B" stroke-width="7"/>
  <rect x="45.5" y="24" width="9" height="62" rx="4" fill="#12355B"/>
  <rect x="28" y="33" width="44" height="9" rx="4.5" fill="#12355B"/>
  <path d="M14 58 Q18 88 50 90 Q82 88 86 58" fill="none" stroke="#12355B" stroke-width="8" stroke-linecap="round"/>
  <path d="M6 62 L14 50 L22 62 Z M78 62 L86 50 L94 62 Z" fill="#12355B"/>
  <rect x="48" y="26" width="3" height="56" rx="1.5" fill="#4A6E96"/>`;

const blade = (deg: number, color: string) =>
  `<path d="M0 -4 C10 -30 30 -30 28 -10 C26 0 10 2 0 4 Z" fill="${color}" transform="rotate(${deg})"/>`;

const fan = () => `
  <rect x="44" y="70" width="12" height="16" rx="3" fill="#7FB0D8"/>
  <ellipse cx="50" cy="88" rx="24" ry="6" fill="#4A8BC2"/>
  <circle cx="50" cy="42" r="34" fill="#E9F6FF" stroke="#4A8BC2" stroke-width="5"/>
  <g transform="translate(50 42)">
    <g class="bst-spin">${blade(0, '#FF8FA3')}${blade(120, '#FFD166')}${blade(240, '#7BDFF2')}</g>
    <circle r="6" fill="#4A8BC2"/>
  </g>
  <path d="M22 26 A34 34 0 0 1 50 8 M78 26 A34 34 0 0 0 50 8" fill="none" stroke="#fff" stroke-width="3" opacity="0.7"/>`;

const ART: Record<PanelTool, () => string> = {
  pickaxe,
  rowRocket: () => '',
  anchor,
  fan,
};

/** The panel booster's picture as a full <svg>. The row rocket is the board's rocket, flying sideways. */
export function toolSvg(tool: PanelTool): string {
  if (tool === 'rowRocket') return boosterSvg('rocket', 'horizontal');
  return `<svg viewBox="0 0 100 100" aria-hidden="true">${ART[tool]()}</svg>`;
}

export const TOOL_NAME: Record<PanelTool, string> = {
  pickaxe: 'Pick axe',
  rowRocket: 'Rocket',
  anchor: 'Anchor',
  fan: 'Fan',
};

/** What to tap once the booster is picked. */
export const TOOL_HINT: Record<PanelTool, string> = {
  pickaxe: 'Tap a piece',
  rowRocket: 'Tap a row',
  anchor: 'Tap a column',
  fan: '',
};
