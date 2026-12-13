// Art for the newer items (seas 7 and up), drawn as SVG in code (original artwork). 100×100 viewBox.
import type { ItemKind, ItemPiece, Piece } from '../engine';

const svg = (body: string) => `<svg viewBox="0 0 100 100" aria-hidden="true">${body}</svg>`;

/** A small round counter in the corner (coins left, layers left…). */
const badge = (n: number, fill = '#12355B') =>
  `<circle cx="80" cy="20" r="15" fill="${fill}" stroke="#fff" stroke-width="3"/><text x="80" y="26.5" text-anchor="middle" font-family="system-ui, sans-serif" font-weight="800" font-size="19" fill="#fff">${n}</text>`;

const COIN = (x: number, y: number, r = 9) =>
  `<circle cx="${x}" cy="${y}" r="${r}" fill="#FFC928" stroke="#D99A0B" stroke-width="2.5"/><path d="M${x - r * 0.35} ${y - r * 0.4} q${r * 0.35} -${r * 0.3} ${r * 0.7} 0" stroke="#FFF2B0" stroke-width="2" fill="none" stroke-linecap="round"/>`;

function chest(hp: number): string {
  return svg(`
    <rect x="12" y="44" width="76" height="44" rx="7" fill="#A8672F"/>
    <rect x="12" y="44" width="76" height="9" fill="#8A5224"/>
    ${COIN(36, 40)}${COIN(52, 36)}${COIN(66, 41)}
    <path d="M10 46 Q50 14 90 46 Z" fill="#C27C3A" opacity="0.0"/>
    <path d="M14 44 Q50 24 86 44" stroke="#8A5224" stroke-width="7" fill="none" stroke-linecap="round"/>
    <rect x="18" y="44" width="6" height="44" fill="#F2C14E"/><rect x="76" y="44" width="6" height="44" fill="#F2C14E"/>
    <rect x="43" y="56" width="14" height="16" rx="3" fill="#F2C14E" stroke="#B9862A" stroke-width="2"/>
    <circle cx="50" cy="63" r="2.6" fill="#5B3A1C"/>
    ${badge(hp, '#D99A0B')}`);
}

function castle(hp: number): string {
  const tall = hp >= 2;
  return svg(`
    <path d="M10 88 H90 V60 H10 Z" fill="#EFCB82"/>
    <rect x="18" y="${tall ? 30 : 42}" width="18" height="${tall ? 58 : 46}" fill="#F2D59A"/>
    <rect x="64" y="${tall ? 30 : 42}" width="18" height="${tall ? 58 : 46}" fill="#F2D59A"/>
    <rect x="38" y="${tall ? 20 : 36}" width="24" height="${tall ? 68 : 52}" fill="#F6DEA8"/>
    ${[18, 64].map((x) => `<path d="M${x} ${tall ? 30 : 42} v-6 h6 v6 h6 v-6 h6 v6" fill="#F2D59A"/>`).join('')}
    <path d="M38 ${tall ? 20 : 36} v-6 h8 v6 h8 v-6 h8 v6" fill="#F6DEA8"/>
    <path d="M44 88 v-14 a6 6 0 0 1 12 0 v14z" fill="#C99A4A"/>
    ${tall ? '<path d="M50 14 V2 M50 2 l12 5 l-12 5" stroke="#8A5A2E" stroke-width="2" fill="#FF6B6B"/>' : ''}
    ${[[24, 70], [70, 74], [46, 50], [30, 56]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="2" fill="#C99A4A"/>`).join('')}
    ${tall ? badge(2, '#C99A4A') : ''}`);
}

function safe(p: ItemPiece): string {
  const body = `<rect x="12" y="14" width="76" height="74" rx="9" fill="#7E8C9C"/><rect x="18" y="20" width="64" height="62" rx="6" fill="#9AA8B8"/>`;
  if (p.locked) {
    return svg(`${body}
      <circle cx="50" cy="51" r="17" fill="#C9D3DE" stroke="#5C6B7A" stroke-width="3"/>
      ${[0, 60, 120, 180, 240, 300].map((a) => `<rect x="48.5" y="35" width="3" height="6" fill="#5C6B7A" transform="rotate(${a} 50 51)"/>`).join('')}
      <rect x="47" y="40" width="6" height="12" rx="2" fill="#5C6B7A"/>
      <rect x="22" y="86" width="12" height="6" fill="#5C6B7A"/><rect x="66" y="86" width="12" height="6" fill="#5C6B7A"/>`);
  }
  const bar = (x: number, y: number) => `<path d="M${x} ${y} h22 l-4 -9 h-14 z" fill="#FFC928" stroke="#D99A0B" stroke-width="2"/>`;
  return svg(`${body}
    <rect x="18" y="20" width="64" height="62" rx="6" fill="#4A5868"/>
    ${p.hp >= 3 ? bar(26, 74) : ''}${p.hp >= 2 ? bar(52, 74) : ''}${p.hp >= 1 ? bar(39, 63) : ''}
    <path d="M82 20 L96 26 V86 L82 82 Z" fill="#B8C4D0"/>
    ${badge(p.hp, '#D99A0B')}`);
}

function trunk(hp: number): string {
  const straps = [30, 50, 70].slice(0, hp);
  return svg(`
    <rect x="34" y="14" width="32" height="12" rx="5" fill="none" stroke="#6B3E1F" stroke-width="6"/>
    <rect x="10" y="26" width="80" height="60" rx="9" fill="#3D8CC4"/>
    <rect x="10" y="26" width="80" height="12" rx="6" fill="#62A9DB"/>
    ${straps.map((x) => `<rect x="${x - 4}" y="26" width="8" height="60" fill="#8A5A2E"/><rect x="${x - 5}" y="52" width="10" height="9" rx="2" fill="#F2C14E"/>`).join('')}
    ${[18, 82].map((x) => `<circle cx="${x}" cy="80" r="3" fill="#F2C14E"/>`).join('')}
    ${badge(hp, '#8A5A2E')}`);
}

function gift(): string {
  return svg(`
    <rect x="14" y="38" width="72" height="50" rx="6" fill="#FF6B9A"/>
    <rect x="10" y="30" width="80" height="16" rx="5" fill="#FF8DB3"/>
    <rect x="44" y="30" width="12" height="58" fill="#FFD21F"/>
    <path d="M50 30 C34 12 20 22 30 30 Z M50 30 C66 12 80 22 70 30 Z" fill="#FFD21F" stroke="#E8B800" stroke-width="2"/>
    <circle cx="50" cy="30" r="5" fill="#E8B800"/>
    <text x="50" y="74" text-anchor="middle" font-family="system-ui, sans-serif" font-weight="900" font-size="22" fill="#fff" opacity="0.9">?</text>`);
}

function pinata(hp: number): string {
  const cracks = 3 - hp;
  const colors = ['#FF6B6B', '#FFD21F', '#4AD08A', '#4AA8FF', '#B07BFF'];
  const rays = Array.from({ length: 5 }, (_, i) => {
    const a = (i * 72 - 90) * (Math.PI / 180);
    const b = a + (36 * Math.PI) / 180;
    const p = (r: number, t: number) => `${50 + r * Math.cos(t)} ${52 + r * Math.sin(t)}`;
    return `<path d="M50 52 L${p(40, a)} L${p(18, b)} Z" fill="${colors[i]}"/><path d="M50 52 L${p(18, b)} L${p(40, b + (36 * Math.PI) / 180)} Z" fill="${colors[(i + 2) % 5]}"/>`;
  }).join('');
  return svg(`
    ${rays}
    <circle cx="50" cy="52" r="13" fill="#FFF3D1"/>
    <circle cx="45" cy="50" r="2.2" fill="#12355B"/><circle cx="55" cy="50" r="2.2" fill="#12355B"/>
    <path d="M45 56 q5 4 10 0" stroke="#12355B" stroke-width="2" fill="none" stroke-linecap="round"/>
    ${cracks >= 1 ? '<path d="M22 30 l8 6 l-4 5 l9 6" stroke="#5B3A1C" stroke-width="2.5" fill="none"/>' : ''}
    ${cracks >= 2 ? '<path d="M78 68 l-8 -3 l3 -6 l-9 -4" stroke="#5B3A1C" stroke-width="2.5" fill="none"/>' : ''}
    ${badge(hp, '#B07BFF')}`);
}

function palm(): string {
  const leaf = (rot: number) =>
    `<path d="M50 50 Q66 30 92 36 Q70 40 50 54 Z" fill="#3FAE5A" transform="rotate(${rot} 50 50)"/><path d="M50 50 Q66 34 88 37" stroke="#2C8A45" stroke-width="2" fill="none" transform="rotate(${rot} 50 50)"/>`;
  return svg(`
    ${[0, 72, 144, 216, 288].map(leaf).join('')}
    <circle cx="44" cy="56" r="9" fill="#8A5A2E"/><circle cx="57" cy="58" r="9" fill="#7A4C24"/><circle cx="50" cy="47" r="9" fill="#96653A"/>
    <circle cx="47" cy="44" r="2" fill="#C9A27A"/>`);
}

/** A cannon: the character it's loaded with sits on the barrel, with how many more it needs. */
function cannon(): string {
  return svg(`
    <ellipse cx="50" cy="86" rx="36" ry="7" fill="#12355B" opacity="0.18"/>
    <circle cx="30" cy="74" r="13" fill="#6B3E1F"/><circle cx="30" cy="74" r="5" fill="#C9A27A"/>
    <circle cx="70" cy="74" r="13" fill="#6B3E1F"/><circle cx="70" cy="74" r="5" fill="#C9A27A"/>
    <path d="M14 60 L72 30 L82 46 L24 76 Z" fill="#46525F"/>
    <ellipse cx="77" cy="38" rx="8" ry="10" transform="rotate(-27 77 38)" fill="#2B333C"/>
    <path d="M18 62 L70 35" stroke="#7E8C9C" stroke-width="3" stroke-linecap="round"/>`);
}

function crab(): string {
  return svg(`
    <path d="M18 62 l-10 8 M20 70 l-8 12 M82 62 l10 8 M80 70 l8 12" stroke="#D6452F" stroke-width="5" stroke-linecap="round"/>
    <ellipse cx="50" cy="62" rx="30" ry="20" fill="#F05A40"/>
    <ellipse cx="50" cy="58" rx="22" ry="11" fill="#FF7A5C"/>
    <path d="M24 46 q-16 -10 -8 -24 q8 6 14 4 q-2 10 4 16 z" fill="#F05A40"/>
    <path d="M76 46 q16 -10 8 -24 q-8 6 -14 4 q2 10 -4 16 z" fill="#F05A40"/>
    <path d="M42 46 v-12 M58 46 v-12" stroke="#D6452F" stroke-width="3"/>
    <circle cx="42" cy="32" r="6" fill="#fff"/><circle cx="58" cy="32" r="6" fill="#fff"/>
    <circle cx="43" cy="33" r="3" fill="#12355B"/><circle cx="59" cy="33" r="3" fill="#12355B"/>
    <path d="M42 66 q8 6 16 0" stroke="#A82C1C" stroke-width="2.5" fill="none" stroke-linecap="round"/>`);
}

function jelly(hp: number): string {
  return svg(`
    ${[30, 42, 54, 66].map((x, i) => `<path d="M${x} 54 q${i % 2 ? 6 : -6} 14 0 26 q${i % 2 ? -6 : 6} 8 0 14" stroke="#E58AC8" stroke-width="4" fill="none" stroke-linecap="round"/>`).join('')}
    <path d="M18 56 Q18 18 50 18 Q82 18 82 56 Q74 62 66 56 Q58 62 50 56 Q42 62 34 56 Q26 62 18 56 Z" fill="#FF9FD6"/>
    <path d="M28 40 Q32 26 46 24" stroke="#fff" stroke-width="4" fill="none" stroke-linecap="round" opacity="0.7"/>
    <circle cx="42" cy="42" r="3.5" fill="#12355B"/><circle cx="58" cy="42" r="3.5" fill="#12355B"/>
    <path d="M45 49 q5 4 10 0" stroke="#12355B" stroke-width="2.2" fill="none" stroke-linecap="round"/>
    ${badge(hp, '#D9529E')}`);
}

function soap(hp: number): string {
  const s = hp >= 2 ? 1 : 0.8;
  return svg(`
    <g transform="translate(50 56) scale(${s}) translate(-50 -56)">
      <rect x="16" y="38" width="68" height="38" rx="14" fill="#9EE6D8"/>
      <rect x="16" y="38" width="68" height="14" rx="10" fill="#C6F4EB"/>
      <text x="50" y="66" text-anchor="middle" font-family="system-ui, sans-serif" font-weight="800" font-size="14" fill="#4FB7A3">SOAP</text>
    </g>
    <circle cx="26" cy="28" r="7" fill="#fff" opacity="0.85" stroke="#BFE9FF" stroke-width="2"/>
    <circle cx="40" cy="20" r="4.5" fill="#fff" opacity="0.85" stroke="#BFE9FF" stroke-width="2"/>
    ${badge(hp, '#4FB7A3')}`);
}

function clam(): string {
  return svg(`
    <path d="M10 58 Q50 98 90 58 Z" fill="#E8B8D8"/>
    <path d="M10 58 Q50 4 90 58 Z" fill="#F6D2E8"/>
    ${[22, 36, 50, 64, 78].map((x) => `<path d="M50 58 L${x} ${x === 50 ? 16 : x < 50 ? 26 + (50 - x) / 3 : 26 + (x - 50) / 3}" stroke="#D99CC4" stroke-width="2.5"/>`).join('')}
    <circle cx="50" cy="64" r="9" fill="#FFFFFF" stroke="#E2E8F2" stroke-width="2"/>
    <circle cx="47" cy="61" r="3" fill="#fff"/>`);
}

/** A coconut and a pearl: they fall like lost toys. */
export const COCONUT_SVG = svg(`
  <circle cx="50" cy="54" r="32" fill="#7A4C24"/><circle cx="50" cy="54" r="32" fill="url(#none)"/>
  <path d="M26 40 Q50 18 74 40" stroke="#96653A" stroke-width="6" fill="none" stroke-linecap="round"/>
  <circle cx="42" cy="46" r="4" fill="#4A2C12"/><circle cx="58" cy="46" r="4" fill="#4A2C12"/><circle cx="50" cy="58" r="4" fill="#4A2C12"/>`);
export const PEARL_SVG = svg(`
  <circle cx="50" cy="52" r="30" fill="#FDFBFF" stroke="#D8DEEA" stroke-width="3"/>
  <circle cx="50" cy="52" r="30" fill="#F1E6FF" opacity="0.4"/>
  <ellipse cx="40" cy="40" rx="10" ry="7" fill="#fff"/>`);

export function bigItemSvg(p: ItemPiece): string {
  switch (p.item) {
    case 'chest': return chest(p.hp);
    case 'castle': return castle(p.hp);
    case 'safe': return safe(p);
    case 'trunk': return trunk(p.hp);
    case 'gift': return gift();
    case 'pinata': return pinata(p.hp);
    case 'palm': return palm();
    case 'cannon': return cannon();
    case 'crab': return crab();
    case 'jelly': return jelly(p.hp);
    case 'soap': return soap(p.hp);
    case 'clam': return clam();
  }
}

export function bigItemName(p: ItemPiece): string {
  switch (p.item) {
    case 'chest': return `Treasure chest, ${p.hp} ${p.hp === 1 ? 'coin' : 'coins'} left`;
    case 'castle': return p.hp > 1 ? 'Big sandcastle (boosters only)' : 'Sandcastle (boosters only)';
    case 'safe': return p.locked ? 'Locked safe (a booster opens it)' : `Open safe, ${p.hp} gold ${p.hp === 1 ? 'bar' : 'bars'} left`;
    case 'trunk': return `Trunk, ${p.hp} booster ${p.hp === 1 ? 'hit' : 'hits'} left`;
    case 'gift': return 'Gift box';
    case 'pinata': return `Piñata, ${p.hp} ${p.hp === 1 ? 'hit' : 'hits'} left`;
    case 'palm': return 'Palm leaves hiding a coconut';
    case 'cannon': return `Cannon, needs ${p.need ?? 0} more`;
    case 'crab': return 'Crab walking home';
    case 'jelly': return `Jellyfish, ${p.hp} ${p.hp === 1 ? 'hit' : 'hits'} left`;
    case 'soap': return `Soap bar, ${p.hp} ${p.hp === 1 ? 'hit' : 'hits'} left`;
    case 'clam': return 'Clam';
  }
}

/** What a toy-like piece looks like and is called. */
export function toyLook(p: Piece): { svg: string; name: string } | null {
  if (!p.toy || !p.look) return null;
  return p.look === 'coconut' ? { svg: COCONUT_SVG, name: 'Coconut' } : { svg: PEARL_SVG, name: 'Pearl' };
}

/** Goal-strip pictures for the newer goals. */
export function newGoalSvg(kind: ItemKind): string | null {
  switch (kind) {
    case 'coin': return svg(`${COIN(50, 50, 34)}<text x="50" y="62" text-anchor="middle" font-family="system-ui, sans-serif" font-weight="900" font-size="34" fill="#D99A0B">$</text>`);
    case 'gold': return svg('<path d="M14 72 h72 l-12 -30 h-48 z" fill="#FFC928" stroke="#D99A0B" stroke-width="4"/><path d="M30 48 h30" stroke="#FFF2B0" stroke-width="5" stroke-linecap="round"/>');
    case 'castle': return castle(1);
    case 'trunk': return trunk(3).replace(/<circle cx="80"[\s\S]*<\/text>/, '');
    case 'gift': return gift();
    case 'pinata': return pinata(3).replace(/<circle cx="80"[\s\S]*<\/text>/, '');
    case 'coconut': return COCONUT_SVG;
    case 'cannon': return cannon();
    case 'crab': return crab();
    case 'jelly': return jelly(3).replace(/<circle cx="80"[\s\S]*<\/text>/, '');
    case 'soap': return soap(2).replace(/<circle cx="80"[\s\S]*<\/text>/, '');
    case 'suds': return svg('<rect x="8" y="8" width="84" height="84" rx="16" fill="#E8FBFF"/>' + [[30, 36, 14], [60, 30, 11], [44, 62, 16], [72, 64, 10]].map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#fff" stroke="#BFE9FF" stroke-width="3"/>`).join(''));
    case 'pearl': return PEARL_SVG;
    case 'jigsaw': return svg('<path d="M14 14 H40 a10 10 0 1 1 20 0 H86 V40 a10 10 0 1 0 0 20 V86 H60 a10 10 0 1 0 -20 0 H14 Z" fill="#FFD21F" stroke="#E0A800" stroke-width="3"/>');
    default: return null;
  }
}

export const NEW_ITEM_NAMES: Partial<Record<ItemKind, string>> = {
  coin: 'coins', castle: 'sandcastles', gold: 'gold bars', trunk: 'trunks', gift: 'gift boxes', pinata: 'piñatas',
  coconut: 'coconuts', cannon: 'cannons to fire', crab: 'crabs to bring home', jelly: 'jellyfish', soap: 'soap bars',
  suds: 'suds', pearl: 'pearls', jigsaw: 'puzzle pieces', safe: 'safes', leaves: 'palm leaves', crabStep: 'crab steps',
};
