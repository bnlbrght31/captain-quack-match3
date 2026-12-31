// The city's buildings, drawn in code as angled ("isometric") SVG. Original art, themed on
// Captain Quack's seas.
//
// Ground squares are SQ_W × SQ_H diamonds. Inside a drawing, x runs down-right, y runs
// down-left (both in squares, from the building's back corner) and z goes up in pixels. We see
// two walls: the left one (at the largest y) and the right one (at the largest x).
import type { CityKind } from '../game/city-catalog';

export const SQ_W = 96;
export const SQ_H = 48;

type Pt = [number, number];
const px = (x: number, y: number, z = 0): Pt => [(x - y) * (SQ_W / 2), (x + y) * (SQ_H / 2) - z];
const n = (v: number) => Math.round(v * 10) / 10;

/** Mix a #rrggbb color toward white (amt > 0) or navy (amt < 0). */
function shade(hex: string, amt: number): string {
  const to = amt > 0 ? [255, 255, 255] : [18, 40, 80];
  const a = Math.abs(amt);
  const v = [1, 3, 5].map((i, k) => Math.round(parseInt(hex.slice(i, i + 2), 16) * (1 - a) + to[k] * a));
  return `#${v.map((c) => c.toString(16).padStart(2, '0')).join('')}`;
}

const WOOD = '#b57a45';
const GLASS = '#a9e4ff';
const GOLD = '#ffc928';
const STONE = '#cfd8e0';
const LEAF = '#5cbf52';
const WHITE = '#fffaf0';

/** Collects shapes, back to front. */
class Draw {
  out = '';

  raw(s: string): this {
    this.out += s;
    return this;
  }

  poly(pts: Pt[], fill: string, extra = ''): this {
    const edge = shade(fill, -0.28);
    return this.raw(`<path d="M${pts.map(([a, b]) => `${n(a)} ${n(b)}`).join('L')}z" fill="${fill}" stroke="${edge}" stroke-width="1.2" stroke-linejoin="round" ${extra}/>`);
  }

  /** A flat patch on the ground (or at height z). */
  slab(x0: number, y0: number, x1: number, y1: number, z: number, fill: string): this {
    return this.poly([px(x0, y0, z), px(x1, y0, z), px(x1, y1, z), px(x0, y1, z)], fill);
  }

  box(x0: number, y0: number, x1: number, y1: number, z0: number, z1: number, color: string, top = shade(color, 0.3)): this {
    this.poly([px(x0, y1, z0), px(x1, y1, z0), px(x1, y1, z1), px(x0, y1, z1)], color);
    this.poly([px(x1, y1, z0), px(x1, y0, z0), px(x1, y0, z1), px(x1, y1, z1)], shade(color, -0.16));
    return this.slab(x0, y0, x1, y1, z1, top);
  }

  /** A pointed roof whose ridge runs along x, with an overhang. */
  gable(x0: number, y0: number, x1: number, y1: number, z: number, h: number, roof: string, wall: string, o = 0.07): this {
    const ym = (y0 + y1) / 2;
    const drop = (o / ((y1 - y0) / 2)) * h;
    this.poly([px(x0 - o, y0 - o, z - drop), px(x1 + o, y0 - o, z - drop), px(x1 + o, ym, z + h), px(x0 - o, ym, z + h)], shade(roof, -0.12));
    this.poly([px(x1, y1, z), px(x1, y0, z), px(x1, ym, z + h)], shade(wall, -0.16));
    return this.poly([px(x0 - o, y1 + o, z - drop), px(x1 + o, y1 + o, z - drop), px(x1 + o, ym, z + h), px(x0 - o, ym, z + h)], roof);
  }

  /** A four-sided pointed roof. */
  pyramid(x0: number, y0: number, x1: number, y1: number, z: number, h: number, color: string, o = 0.07): this {
    const top = px((x0 + x1) / 2, (y0 + y1) / 2, z + h);
    const [a, b, c, d] = [px(x0 - o, y0 - o, z), px(x1 + o, y0 - o, z), px(x1 + o, y1 + o, z), px(x0 - o, y1 + o, z)];
    this.poly([a, b, top], shade(color, 0.1)).poly([a, d, top], shade(color, 0.2));
    return this.poly([d, c, top], color).poly([c, b, top], shade(color, -0.18));
  }

  /** Something on the left wall (the wall at y): from x0 to x1, z0 to z1. */
  left(y: number, x0: number, x1: number, z0: number, z1: number, fill: string): this {
    return this.poly([px(x0, y, z0), px(x1, y, z0), px(x1, y, z1), px(x0, y, z1)], fill);
  }

  /** Something on the right wall (the wall at x): from y0 to y1, z0 to z1. */
  right(x: number, y0: number, y1: number, z0: number, z1: number, fill: string): this {
    return this.poly([px(x, y0, z0), px(x, y1, z0), px(x, y1, z1), px(x, y0, z1)], fill);
  }

  /** A striped shop awning over the left wall. */
  awning(y: number, x0: number, x1: number, z: number, color: string, stripes = 5): this {
    const w = (x1 - x0) / stripes;
    for (let i = 0; i < stripes; i++) {
      const a = x0 + i * w;
      this.poly([px(a, y, z), px(a + w, y, z), px(a + w, y + 0.16, z - 9), px(a, y + 0.16, z - 9)], i % 2 ? WHITE : color);
    }
    return this;
  }

  /** An upright cylinder; `r` in squares. `r1` tapers the top. */
  cyl(x: number, y: number, r: number, z0: number, z1: number, color: string, r1 = r, top = shade(color, 0.3)): this {
    const [cx, by] = px(x, y, z0);
    const ty = px(x, y, z1)[1];
    const [a, b] = [r * SQ_W * 0.7, r1 * SQ_W * 0.7];
    const edge = shade(color, -0.28);
    this.raw(
      `<path d="M${n(cx - a)} ${n(by)}A${n(a)} ${n(a / 2)} 0 0 0 ${n(cx + a)} ${n(by)}L${n(cx + b)} ${n(ty)}A${n(b)} ${n(b / 2)} 0 0 1 ${n(cx - b)} ${n(ty)}z" fill="${color}" stroke="${edge}" stroke-width="1.2"/>` +
        `<path d="M${n(cx + a * 0.25)} ${n(by + a * 0.48)}A${n(a)} ${n(a / 2)} 0 0 0 ${n(cx + a)} ${n(by)}L${n(cx + b)} ${n(ty)}A${n(b)} ${n(b / 2)} 0 0 1 ${n(cx + b * 0.25)} ${n(ty + b * 0.48)}z" fill="${shade(color, -0.16)}"/>`,
    );
    return this.oval(x, y, z1, r1, top);
  }

  oval(x: number, y: number, z: number, r: number, fill: string): this {
    const [cx, cy] = px(x, y, z);
    return this.raw(`<ellipse cx="${n(cx)}" cy="${n(cy)}" rx="${n(r * SQ_W * 0.7)}" ry="${n(r * SQ_W * 0.35)}" fill="${fill}" stroke="${shade(fill, -0.28)}" stroke-width="1.2"/>`);
  }

  cone(x: number, y: number, r: number, z: number, h: number, color: string): this {
    const [cx, cy] = px(x, y, z);
    const a = r * SQ_W * 0.7;
    return this.raw(
      `<path d="M${n(cx - a)} ${n(cy)}A${n(a)} ${n(a / 2)} 0 0 0 ${n(cx + a)} ${n(cy)}L${n(cx)} ${n(cy - h)}z" fill="${color}" stroke="${shade(color, -0.28)}" stroke-width="1.2" stroke-linejoin="round"/>` +
        `<path d="M${n(cx + a * 0.25)} ${n(cy + a * 0.48)}A${n(a)} ${n(a / 2)} 0 0 0 ${n(cx + a)} ${n(cy)}L${n(cx)} ${n(cy - h)}z" fill="${shade(color, -0.16)}"/>`,
    );
  }

  /** Half a ball sitting on something. */
  dome(x: number, y: number, r: number, z: number, h: number, color: string, opacity = 1): this {
    const [cx, cy] = px(x, y, z);
    const a = r * SQ_W * 0.7;
    return this.raw(
      `<path d="M${n(cx - a)} ${n(cy)}A${n(a)} ${n(a / 2)} 0 0 0 ${n(cx + a)} ${n(cy)}A${n(a)} ${n(h)} 0 0 0 ${n(cx - a)} ${n(cy)}z" fill="${color}" fill-opacity="${opacity}" stroke="${shade(color, -0.28)}" stroke-width="1.2"/>` +
        `<ellipse cx="${n(cx - a * 0.4)}" cy="${n(cy - h * 0.58)}" rx="${n(a * 0.16)}" ry="${n(h * 0.13)}" fill="#fff" opacity=".6"/>`,
    );
  }

  /** A ball, by its middle. */
  ball(x: number, y: number, z: number, r: number, color: string, opacity = 1): this {
    const [cx, cy] = px(x, y, z);
    return this.raw(
      `<circle cx="${n(cx)}" cy="${n(cy)}" r="${r}" fill="${color}" fill-opacity="${opacity}" stroke="${shade(color, -0.28)}" stroke-width="1.2"/>` +
        `<circle cx="${n(cx - r * 0.35)}" cy="${n(cy - r * 0.35)}" r="${n(r * 0.25)}" fill="#fff" opacity=".55"/>`,
    );
  }

  /** Flat art facing us, centered on a point. */
  at(x: number, y: number, z: number, body: string, scale = 1): this {
    const [cx, cy] = px(x, y, z);
    return this.raw(`<g transform="translate(${n(cx)} ${n(cy)}) scale(${scale})" stroke-linecap="round" stroke-linejoin="round">${body}</g>`);
  }

  flag(x: number, y: number, z: number, h: number, color: string): this {
    return this.at(x, y, z, `<path d="M0 0V${-h}" stroke="#6b4a2b" stroke-width="2.4"/><path d="M1 ${-h}q7 -4 13 0t9 0v11q-5 3 -10 0t-12 0z" fill="${color}" stroke="${shade(color, -0.28)}"/>`);
  }

  /** A soft shadow and a lawn under a building. */
  lot(size: number, fill = '#8fd673'): this {
    return this.slab(0.03, 0.03, size - 0.03, size - 0.03, 0, fill);
  }

  /** Rows of windows on both walls of a box. */
  windows(x1: number, y1: number, x0: number, y0: number, z0: number, floors: number, floorH: number, perWall: number, fill = GLASS): this {
    for (let f = 0; f < floors; f++) {
      const z = z0 + f * floorH;
      for (let i = 0; i < perWall; i++) {
        const span = (a: number, b: number): Pt => {
          const w = (b - a) / perWall;
          return [a + w * (i + 0.24), a + w * (i + 0.76)];
        };
        this.left(y1, ...span(x0, x1), z, z + floorH * 0.55, fill);
        this.right(x1, ...span(y0, y1), z, z + floorH * 0.55, shade(fill, -0.1));
      }
    }
    return this;
  }

  tree(x: number, y: number, s = 1, color = LEAF): this {
    this.cyl(x, y, 0.05 * s, 0, 16 * s, WOOD);
    return this.ball(x, y, 24 * s, 15 * s, shade(color, -0.12)).ball(x, y, 36 * s, 12 * s, color);
  }
}

const DUCK =
  '<ellipse cx="0" cy="-20" rx="26" ry="20" fill="#C1"/><path d="M-22 -26q-12 -4 -14 -14q12 0 20 6z" fill="#C1"/><circle cx="12" cy="-48" r="17" fill="#C1"/>' +
  '<path d="M26 -50q14 0 15 6q-7 6 -16 3z" fill="#C2"/><circle cx="18" cy="-52" r="3" fill="#12355b"/><path d="M-8 -24q10 12 20 0" fill="none" stroke="#C3" stroke-width="3"/>' +
  '<path d="M-5 -60q2 -16 18 -16t17 13z" fill="#C4"/><path d="M-6 -60q18 -9 38 -2" stroke="#12355b" stroke-width="4" fill="none"/>';
const duck = (body: string, beak: string, line: string, hat: string) =>
  DUCK.replaceAll('#C1', body).replaceAll('#C2', beak).replaceAll('#C3', line).replaceAll('#C4', hat);

const cottage = (wall: string, roof: string) => (d: Draw) =>
  d
    .lot(1)
    .box(0.18, 0.2, 0.82, 0.8, 0, 26, wall)
    .box(0.28, 0.24, 0.4, 0.36, 30, 58, '#c96f57')
    .gable(0.18, 0.2, 0.82, 0.8, 26, 24, roof, wall)
    .left(0.8, 0.26, 0.44, 0, 17, WOOD)
    .left(0.8, 0.54, 0.72, 9, 19, GLASS)
    .right(0.82, 0.38, 0.62, 9, 20, GLASS)
    .ball(0.92, 0.9, 5, 5, LEAF);

/** Kind id → how far (px) the drawing reaches above its back corner, and how to draw it. */
const ART: Record<string, [height: number, draw: (d: Draw) => void]> = {
  'cottage-red': [51, cottage('#fff0d6', '#e8564a')],
  'cottage-blue': [51, cottage('#fdf6e8', '#4a8fe0')],
  'cottage-yellow': [51, cottage('#ffe9a8', '#e79a2f')],
  barn: [
    87,
    (d) =>
      d
        .lot(2)
        .cyl(0.42, 0.42, 0.24, 0, 82, STONE)
        .dome(0.42, 0.42, 0.24, 82, 20, '#e8564a')
        .box(0.7, 0.45, 1.75, 1.55, 0, 42, '#d9483b')
        .gable(0.7, 0.45, 1.75, 1.55, 42, 34, '#8a5a3c', '#d9483b')
        .right(1.75, 0.72, 1.28, 0, 30, WHITE)
        .right(1.75, 0.77, 1.23, 0, 26, '#a8352b')
        .right(1.75, 0.88, 1.12, 48, 62, WHITE)
        .left(1.55, 0.95, 1.2, 14, 28, WHITE)
        .left(1.55, 1.35, 1.6, 14, 28, WHITE)
        .box(0.2, 1.4, 0.55, 1.75, 0, 14, '#f2c84b'),
  ],
  'captain-house': [
    90,
    (d) =>
      d
        .lot(2)
        .box(0.35, 0.35, 1.65, 1.55, 0, 44, '#fdf6e8')
        .gable(0.35, 0.35, 1.65, 1.55, 44, 30, '#2f6fb5', '#fdf6e8')
        .cyl(0.62, 1.42, 0.24, 0, 78, '#ffe08a')
        .cone(0.62, 1.42, 0.3, 78, 32, '#2f6fb5')
        .flag(0.62, 1.42, 106, 26, '#e8564a')
        .left(1.55, 1.05, 1.32, 0, 27, WOOD)
        .left(1.55, 1.42, 1.58, 14, 28, GLASS)
        .right(1.65, 0.55, 0.85, 14, 30, GLASS)
        .right(1.65, 1.05, 1.35, 14, 30, GLASS)
        .at(0.62, 1.42, 40, `<circle cy="6" r="8" fill="${GLASS}" stroke="#2f6fb5" stroke-width="3"/>`)
        .tree(1.8, 0.2, 0.7)
        .ball(1.8, 1.75, 6, 6, '#f58fb4'),
  ],
  townhouse: [
    74,
    (d) =>
      d
        .lot(1, '#d9dfe5')
        .box(0.14, 0.14, 0.86, 0.86, 0, 66, '#f29a76')
        .windows(0.86, 0.86, 0.14, 0.14, 24, 2, 21, 2)
        .left(0.86, 0.36, 0.64, 0, 19, '#2f7f86')
        .box(0.1, 0.1, 0.9, 0.9, 66, 71, WHITE)
        .pyramid(0.16, 0.16, 0.84, 0.84, 71, 22, '#6b7fa3', 0),
  ],
  apartments: [
    136,
    (d) =>
      d
        .lot(1, '#d9dfe5')
        .box(0.12, 0.12, 0.88, 0.88, 0, 122, '#7cc6c0')
        .windows(0.88, 0.88, 0.12, 0.12, 24, 5, 19, 3, '#fff3b8')
        .left(0.88, 0.36, 0.64, 0, 18, '#2f6fb5')
        .box(0.08, 0.08, 0.92, 0.92, 122, 127, WHITE)
        .cyl(0.4, 0.4, 0.14, 127, 142, WOOD)
        .cone(0.4, 0.4, 0.17, 142, 8, '#e8564a'),
  ],
  farmhouse: [
    53,
    (d) =>
      d
        .lot(2)
        .tree(0.3, 0.3, 1)
        .box(0.6, 0.35, 1.7, 1.3, 0, 46, '#cfe8f7')
        .gable(0.6, 0.35, 1.7, 1.3, 46, 34, '#5d6fa8', '#cfe8f7')
        .right(1.7, 0.55, 0.78, 16, 34, WHITE)
        .right(1.7, 0.9, 1.13, 16, 34, WHITE)
        .right(1.7, 0.72, 0.94, 50, 64, '#fff3b8')
        .box(0.6, 1.3, 1.7, 1.58, 0, 6, WOOD)
        .left(1.3, 1.0, 1.25, 6, 32, '#e8564a')
        .left(1.3, 0.7, 0.9, 14, 30, GLASS)
        .left(1.3, 1.38, 1.6, 14, 30, GLASS)
        .cyl(0.64, 1.55, 0.03, 6, 36, WHITE)
        .cyl(1.66, 1.55, 0.03, 6, 36, WHITE)
        .poly([px(0.55, 1.3, 44), px(1.75, 1.3, 44), px(1.75, 1.64, 36), px(0.55, 1.64, 36)], '#5d6fa8')
        .ball(0.4, 1.75, 6, 7, '#ff9a3d')
        .ball(0.2, 1.6, 6, 7, '#ff9a3d'),
  ],
  tower: [
    219,
    (d) =>
      d
        .lot(2, '#d9dfe5')
        .box(0.3, 0.3, 1.7, 1.7, 0, 34, '#e8eef5')
        .windows(1.7, 1.7, 0.3, 0.3, 8, 1, 34, 4)
        .box(0.48, 0.48, 1.52, 1.52, 34, 178, '#5aa9e6')
        .windows(1.52, 1.52, 0.48, 0.48, 42, 8, 17, 4, '#d8f3ff')
        .box(0.66, 0.66, 1.34, 1.34, 178, 214, '#3f8fd1')
        .windows(1.34, 1.34, 0.66, 0.66, 184, 2, 15, 3, '#fff3b8')
        .pyramid(0.66, 0.66, 1.34, 1.34, 214, 24, GOLD)
        .flag(1, 1, 236, 24, '#e8564a')
        .tree(1.84, 1.84, 0.5)
        .tree(0.16, 1.84, 0.5),
  ],
  treehouse: [
    113,
    (d) =>
      d
        .lot(1)
        .cyl(0.5, 0.5, 0.13, 0, 56, '#a06a3a', 0.1)
        .at(0.5, 0.5, 0, '<path d="M-20 8V-52M-12 10V-52M-20 -4h8M-20 -16h8M-20 -28h8M-20 -40h8" stroke="#6b4a2b" stroke-width="2.6" fill="none"/>')
        .box(0.08, 0.08, 0.92, 0.92, 52, 58, WOOD)
        .box(0.22, 0.22, 0.78, 0.78, 58, 82, '#e0b06e')
        .left(0.78, 0.3, 0.46, 58, 75, '#7a4a24')
        .left(0.78, 0.55, 0.7, 65, 76, GLASS)
        .right(0.78, 0.38, 0.62, 65, 76, GLASS)
        .pyramid(0.16, 0.16, 0.84, 0.84, 82, 30, '#62b84c')
        .ball(0.86, 0.3, 80, 6, '#8a5a3c')
        .ball(0.3, 0.9, 80, 6, '#8a5a3c')
        .flag(0.5, 0.5, 110, 20, '#ff7fb0'),
  ],
  palace: [
    152,
    (d) => {
      const spire = (x: number, y: number, h: number, c: string) =>
        d.cyl(x, y, 0.26, 0, h, '#fdeaf4').cone(x, y, 0.33, h, 44, c).ball(x, y, h + 46, 5, '#fff');
      d.lot(3, '#bfeae0');
      spire(0.5, 0.5, 120, '#c98be0');
      d.box(0.55, 0.55, 2.45, 2.45, 0, 58, '#ffe3f0');
      d.windows(2.45, 2.45, 0.55, 0.55, 24, 1, 40, 5, '#c7a6f2');
      d.box(1, 1, 2, 2, 58, 104, '#fff1f8').windows(2, 2, 1, 1, 68, 1, 40, 3, '#c7a6f2');
      d.dome(1.5, 1.5, 0.5, 104, 48, '#f7c9e6').ball(1.5, 1.5, 158, 9, '#ffffff').flag(1.5, 1.5, 166, 28, '#c98be0');
      spire(2.5, 0.5, 92, '#7fc8e8');
      spire(0.5, 2.5, 92, '#7fc8e8');
      spire(2.5, 2.5, 78, '#c98be0');
      d.left(2.45, 1.25, 1.75, 0, 40, '#8a5fc0');
      d.at(1.5, 2.86, 6, '<path d="M-24 0q2 -22 24 -24q22 2 24 24z" fill="#ffd3e6" stroke="#c77a9e" stroke-width="2"/><path d="M0 -22V0M-12 -19L-7 0M12 -19L7 0" stroke="#c77a9e" stroke-width="1.6"/><circle cy="-3" r="7" fill="#fff" stroke="#b9b2d8" stroke-width="1.4"/>');
    },
  ],
  'ice-cream': [
    72,
    (d) =>
      d
        .lot(1, '#ffe6ef')
        .box(0.2, 0.22, 0.8, 0.78, 0, 40, '#ffb3cf')
        .left(0.78, 0.28, 0.72, 16, 32, '#fff')
        .right(0.8, 0.34, 0.66, 14, 30, GLASS)
        .awning(0.78, 0.18, 0.82, 40, '#ff7fb0')
        .at(0.5, 0.5, 46, '<path d="M-11 -14L0 10L11 -14z" fill="#e0a45a" stroke="#a86f2e" stroke-width="1.6"/><circle cx="-6" cy="-20" r="9" fill="#ff9ec4"/><circle cx="7" cy="-20" r="9" fill="#a8e6cf"/><circle cy="-31" r="9" fill="#fff3d0"/><circle cy="-41" r="3.4" fill="#e8483f"/>'),
  ],
  bakery: [
    58,
    (d) =>
      d
        .lot(1, '#e8dccb')
        .box(0.12, 0.16, 0.88, 0.84, 0, 48, '#f4cf95')
        .left(0.84, 0.2, 0.52, 8, 28, GLASS)
        .left(0.84, 0.6, 0.8, 0, 28, '#8a5a3c')
        .right(0.88, 0.3, 0.7, 12, 30, GLASS)
        .awning(0.84, 0.12, 0.88, 38, '#c0693a', 6)
        .box(0.08, 0.12, 0.92, 0.88, 48, 53, WHITE)
        .at(0.5, 0.5, 58, '<path d="M-24 4q-2 -22 24 -23q26 1 24 23q-7 5 -11 -3q-13 -7 -26 0q-4 8 -11 3z" fill="#e59a3e" stroke="#9c5a1c" stroke-width="2"/><path d="M-13 -12l5 9M0 -17V-6M13 -12l-5 9" stroke="#9c5a1c" stroke-width="2.4"/>'),
  ],
  'fish-market': [
    50,
    (d) =>
      d
        .lot(1, '#cdeaf4')
        .box(0.12, 0.16, 0.88, 0.8, 0, 44, '#58b5cf')
        .left(0.8, 0.2, 0.8, 14, 30, '#e8fbff')
        .box(0.18, 0.8, 0.82, 0.94, 0, 12, WOOD, '#e8fbff')
        .awning(0.8, 0.12, 0.88, 46, '#2f7fb5', 6)
        .right(0.88, 0.34, 0.64, 0, 28, '#2f6fb5')
        .at(0.5, 0.45, 58, '<path d="M-22 0q12 -15 32 0l12 -9v18l-12 -9q-20 15 -32 0z" fill="#ff9a3d" stroke="#b85f12" stroke-width="2"/><circle cx="-12" cy="-2" r="2.4" fill="#12355b"/>'),
  ],
  'toy-shop': [
    80,
    (d) =>
      d
        .lot(2, '#d9ccf2')
        .box(0.3, 0.3, 1.7, 1.6, 0, 58, '#9a7be0')
        .left(1.6, 0.42, 0.88, 8, 34, GLASS)
        .left(1.6, 1.16, 1.6, 8, 34, GLASS)
        .left(1.6, 0.92, 1.12, 0, 32, '#ffd21f')
        .right(1.7, 0.45, 0.85, 14, 36, GLASS)
        .right(1.7, 1.05, 1.45, 14, 36, GLASS)
        .awning(1.6, 0.3, 1.7, 48, '#ff7fb0', 8)
        .box(0.24, 0.24, 1.76, 1.66, 58, 64, '#ffd21f')
        .box(0.5, 0.75, 0.85, 1.1, 64, 88, '#e8564a')
        .box(1.15, 0.75, 1.5, 1.1, 64, 88, '#4aa8ff')
        .box(0.82, 0.76, 1.18, 1.12, 88, 112, '#5cbf52')
        .ball(1.45, 1.4, 74, 10, '#ffd21f'),
  ],
  'paint-studio': [
    68,
    (d) =>
      d
        .lot(1, '#e6dcf8')
        .box(0.14, 0.14, 0.86, 0.86, 0, 52, WHITE)
        .left(0.86, 0.2, 0.44, 0, 30, '#a35cff')
        .left(0.86, 0.52, 0.78, 14, 34, GLASS)
        .right(0.86, 0.24, 0.76, 14, 38, GLASS)
        .raw(`<path d="M-34 ${n(36 - 62)}q6 22 12 8t10 12q5 -10 10 -4v-16z" fill="#ff7fb0"/>`)
        .box(0.1, 0.1, 0.9, 0.9, 52, 57, '#a35cff')
        .at(0.5, 0.5, 60, '<ellipse cy="-10" rx="25" ry="17" fill="#e8bd83" stroke="#a5763b" stroke-width="2"/><circle cx="-13" cy="-13" r="4.4" fill="#e8483f"/><circle cx="-3" cy="-19" r="4.4" fill="#ffd21f"/><circle cx="9" cy="-18" r="4.4" fill="#5cbf52"/><circle cx="16" cy="-9" r="4.4" fill="#4aa8ff"/><circle cx="-6" cy="-3" r="4.6" fill="#fffaf0"/>'),
  ],
  bank: [
    77,
    (d) => {
      d.lot(2, '#d9dfe5').box(0.2, 0.2, 1.8, 1.8, 0, 8, STONE).box(0.4, 0.4, 1.6, 1.5, 8, 60, '#f1ead8');
      d.right(1.6, 0.6, 0.85, 20, 44, GLASS).right(1.6, 1.05, 1.3, 20, 44, GLASS).left(1.5, 0.85, 1.15, 8, 42, '#8a6a2f');
      for (const x of [0.45, 0.72, 1.28, 1.55]) d.cyl(x, 1.66, 0.06, 8, 60, WHITE);
      d.box(0.32, 0.32, 1.7, 1.78, 60, 68, STONE).gable(0.36, 0.36, 1.66, 1.74, 68, 30, '#4f9a6b', '#f1ead8', 0.04);
      d.at(1, 1.05, 108, `<circle cy="2" r="15" fill="${GOLD}" stroke="#b9820a" stroke-width="3"/><path d="M4 -4q-9 -4 -9 1t9 5t-9 5M0 -8V12" stroke="#8f6206" stroke-width="2.6" fill="none"/>`);
    },
  ],
  station: [
    79,
    (d) =>
      d
        .lot(2, '#d8d3cb')
        .box(0.25, 0.25, 1.75, 1.05, 0, 44, '#d98a5b')
        .gable(0.25, 0.25, 1.75, 1.05, 44, 22, '#3c7a6e', '#d98a5b')
        .box(0.8, 0.45, 1.2, 0.95, 44, 88, '#f3dcb8')
        .pyramid(0.8, 0.45, 1.2, 0.95, 88, 26, '#3c7a6e')
        .left(1.05, 0.4, 0.68, 0, 28, '#6b4a2b')
        .left(1.05, 0.88, 1.12, 10, 28, GLASS)
        .left(1.05, 1.32, 1.6, 10, 28, GLASS)
        .at(1, 0.95, 72, '<circle r="9" fill="#fff" stroke="#6b4a2b" stroke-width="2.4"/><path d="M0 -5V0L4 2" stroke="#12355b" stroke-width="2" fill="none"/>')
        .slab(0.05, 1.3, 1.95, 1.8, 0, '#9d948a')
        .box(0.95, 1.38, 1.8, 1.74, 6, 26, '#e8483f')
        .cyl(1.6, 1.56, 0.07, 26, 42, '#444f5e')
        .box(0.2, 1.38, 0.85, 1.74, 6, 34, '#2f6fb5')
        .left(1.74, 0.3, 0.75, 16, 28, '#fff3b8')
        .at(0.4, 1.78, 5, '<circle r="6" fill="#444f5e"/>')
        .at(0.75, 1.78, 5, '<circle r="6" fill="#444f5e"/>')
        .at(1.15, 1.78, 5, '<circle r="6" fill="#444f5e"/>')
        .at(1.6, 1.78, 5, '<circle r="6" fill="#444f5e"/>'),
  ],
  'gift-shop': [
    71,
    (d) =>
      d
        .lot(1, '#ffe6ef')
        .box(0.14, 0.14, 0.86, 0.86, 0, 56, '#36b7a6')
        .left(0.86, 0.43, 0.57, 0, 56, '#ff6b8a')
        .right(0.86, 0.43, 0.57, 0, 56, '#e2557a')
        .left(0.86, 0.36, 0.64, 0, 24, WHITE)
        .left(0.86, 0.4, 0.6, 0, 21, '#8a5a3c')
        .right(0.86, 0.2, 0.36, 18, 34, GLASS)
        .right(0.86, 0.64, 0.8, 18, 34, GLASS)
        .box(0.09, 0.09, 0.91, 0.91, 56, 68, '#2fa191')
        .slab(0.43, 0.09, 0.57, 0.91, 68, '#ff6b8a')
        .slab(0.09, 0.43, 0.91, 0.57, 68, '#ff6b8a')
        .at(0.5, 0.5, 70, '<path d="M0 0q-26 -2 -24 -17q12 -10 24 17q12 -27 24 -17q2 15 -24 17z" fill="#ff6b8a" stroke="#b83a5c" stroke-width="2"/>'),
  ],
  'crab-shack': [
    66,
    (d) =>
      d
        .lot(1, '#f0d596')
        .box(0.14, 0.18, 0.86, 0.82, 0, 34, '#d9a066')
        .left(0.82, 0.2, 0.56, 12, 26, '#fff3b8')
        .left(0.82, 0.62, 0.8, 0, 26, '#7a4a24')
        .right(0.86, 0.34, 0.66, 12, 26, GLASS)
        .pyramid(0.14, 0.18, 0.86, 0.82, 34, 30, '#e3c06a')
        .at(0.5, 0.5, 64, '<path d="M-14 -4l-10 -8M14 -4l10 -8M-13 2l-9 4M13 2l9 4" stroke="#c23a2b" stroke-width="3.4"/><circle cx="-26" cy="-15" r="6" fill="#f0573f"/><circle cx="26" cy="-15" r="6" fill="#f0573f"/><ellipse rx="17" ry="11" fill="#f0573f" stroke="#a8301f" stroke-width="2"/><path d="M-6 -9v-6M6 -9v-6" stroke="#a8301f" stroke-width="2"/><circle cx="-6" cy="-17" r="4" fill="#fff"/><circle cx="6" cy="-17" r="4" fill="#fff"/><circle cx="-6" cy="-17" r="2" fill="#12355b"/><circle cx="6" cy="-17" r="2" fill="#12355b"/><path d="M-6 2q6 5 12 0" stroke="#7a1f12" stroke-width="2" fill="none"/>'),
  ],
  'car-wash': [
    61,
    (d) =>
      d
        .lot(2, '#c9d3dc')
        .box(0.35, 0.3, 1.65, 1.5, 0, 52, '#5cc8e8')
        .left(1.5, 0.6, 1.4, 0, 38, '#2b5f7d')
        .left(1.5, 0.66, 0.8, 4, 38, '#ff7fb0')
        .left(1.5, 1.2, 1.34, 4, 38, '#ff7fb0')
        .right(1.65, 0.5, 1.3, 14, 38, GLASS)
        .box(0.28, 0.23, 1.72, 1.57, 52, 62, '#ff7fb0')
        .box(0.78, 1.55, 1.2, 1.92, 5, 16, '#ffd21f')
        .box(0.84, 1.6, 1.14, 1.82, 16, 26, '#ffd21f')
        .left(1.82, 0.88, 1.1, 17, 24, GLASS)
        .at(0.88, 1.92, 5, '<circle r="5" fill="#444f5e"/>')
        .at(1.12, 1.92, 5, '<circle r="5" fill="#444f5e"/>')
        .ball(0.7, 0.8, 74, 13, '#d8f6ff', 0.85)
        .ball(1.1, 0.7, 82, 17, '#d8f6ff', 0.85)
        .ball(1.4, 1.1, 72, 10, '#d8f6ff', 0.85)
        .ball(0.55, 1.6, 26, 7, '#d8f6ff', 0.85)
        .ball(1.55, 1.75, 34, 6, '#d8f6ff', 0.85),
  ],
  fountain: [
    31,
    (d) =>
      d
        .lot(1, '#d9dfe5')
        .cyl(0.5, 0.5, 0.42, 0, 12, STONE, 0.42, '#5cc8f2')
        .cyl(0.5, 0.5, 0.06, 10, 32, STONE)
        .cyl(0.5, 0.5, 0.1, 28, 34, STONE, 0.2, '#8fdcff')
        .at(0.5, 0.5, 34, '<path d="M0 0V-14M0 -14q-12 -8 -16 16M0 -14q12 -8 16 16M0 -14q-22 -10 -28 32M0 -14q22 -10 28 32" stroke="#8fdcff" stroke-width="3" fill="none"/>'),
  ],
  playground: [
    36,
    (d) =>
      d
        .lot(2, '#f0d596')
        .at(0.55, 0.75, 0, '<path d="M-26 4L-18 -52M-10 10L-18 -52M34 -10L26 -62M46 -6L26 -62M-18 -52L26 -62" stroke="#e8483f" stroke-width="4" fill="none"/><path d="M-6 -55V-14M6 -57V-16" stroke="#444f5e" stroke-width="1.8"/><path d="M-9 -13L9 -17" stroke="#2f6fb5" stroke-width="5"/>')
        .cyl(1.2, 1.2, 0.04, 0, 44, WOOD)
        .cyl(1.5, 0.95, 0.04, 0, 44, WOOD)
        .box(1.1, 0.85, 1.55, 1.3, 40, 45, '#ffd21f')
        .pyramid(1.12, 0.87, 1.53, 1.28, 64, 18, '#4aa8ff', 0.04)
        .cyl(1.53, 1.28, 0.03, 0, 64, WOOD)
        .poly([px(1.1, 1.3, 44), px(1.38, 1.3, 44), px(1.38, 1.9, 4), px(1.1, 1.9, 4)], '#ff7fb0')
        .slab(0.2, 1.4, 0.8, 1.85, 2, '#fbe7b2')
        .ball(0.45, 1.6, 8, 6, '#e8483f'),
  ],
  lighthouse: [
    137,
    (d) => {
      d.lot(1, '#f0d596').cyl(0.5, 0.5, 0.36, 0, 8, STONE);
      const r = (z: number) => 0.27 - (z / 108) * 0.1;
      for (let i = 0; i < 5; i++) d.cyl(0.5, 0.5, r(i * 20), 8 + i * 20, 28 + i * 20, i % 2 ? WHITE : '#e8483f', r(i * 20 + 20));
      d.cyl(0.5, 0.5, 0.23, 108, 113, STONE).cyl(0.5, 0.5, 0.13, 113, 130, '#fff3a0').cone(0.5, 0.5, 0.18, 130, 20, '#e8483f').ball(0.5, 0.5, 152, 3.5, GOLD);
      d.at(0.5, 0.5, 0, '<path d="M-7 8v-13a7 7 0 0 1 14 0v13z" fill="#6b4a2b"/>');
    },
  ],
  'pirate-ship': [
    98,
    (d) =>
      d
        .slab(0.03, 0.03, 1.97, 1.97, 0, '#4fb6e0')
        .at(1, 1, 0, `<path d="M-62 -26L-50 14Q0 38 50 14L70 -34Q40 -12 0 -10T-62 -26z" fill="${WOOD}" stroke="#6b4a2b" stroke-width="2.4"/><path d="M-56 -8Q0 20 60 -14M-52 4Q0 30 54 2" stroke="#8a5a30" stroke-width="2.4" fill="none"/><circle cx="-22" cy="4" r="5" fill="#444f5e"/><circle cx="2" cy="7" r="5" fill="#444f5e"/><circle cx="26" cy="4" r="5" fill="#444f5e"/><path d="M0 -10V-138M-34 -16V-92" stroke="#6b4a2b" stroke-width="5"/><path d="M-26 -112Q4 -104 34 -114Q46 -84 36 -54Q4 -44 -26 -52Q-14 -82 -26 -112z" fill="#fffaf0" stroke="#b9a98a" stroke-width="2"/><path d="M-52 -84Q-36 -78 -20 -85Q-14 -64 -20 -44Q-36 -38 -52 -43Q-44 -64 -52 -84z" fill="#ffe08a" stroke="#c7a04a" stroke-width="2"/><path d="M1 -138q8 -5 15 0t11 0v14q-6 4 -12 0t-14 0z" fill="#12355b"/>`)
        .at(1.1, 1, 72, `<g transform="scale(.42)">${duck('#ffd21f', '#ff9a3d', '#e0a800', '#2f6fb5')}</g>`)
        .at(1.75, 1.75, 0, '<path d="M-22 -2q6 -6 11 0t11 0t11 0" stroke="#fff" stroke-width="3" fill="none"/>'),
  ],
  aquarium: [
    72,
    (d) =>
      d
        .lot(2, '#cdeaf4')
        .box(0.25, 0.25, 1.75, 1.75, 0, 14, '#2f7fb5')
        .box(0.35, 0.35, 1.65, 1.65, 14, 72, '#6fd0f0')
        .at(1, 1, 0, '<path d="M-34 -28q10 -10 22 0l8 -6v14l-8 -6q-12 9 -22 -2z" fill="#ff9a3d"/><path d="M46 -34q-9 -9 -20 0l-7 -6v13l7 -6q11 8 20 -1z" fill="#ffd21f"/><path d="M-50 6q-6 -10 0 -18t0 -18" stroke="#3a9a5b" stroke-width="4" fill="none"/><path d="M22 22q6 -10 0 -18t0 -14" stroke="#3a9a5b" stroke-width="4" fill="none"/><circle cx="-16" cy="-6" r="3" fill="#fff" opacity=".8"/><circle cx="-12" cy="2" r="2" fill="#fff" opacity=".8"/><circle cx="40" cy="-12" r="3" fill="#fff" opacity=".8"/>')
        .box(0.28, 0.28, 1.72, 1.72, 72, 80, '#2f7fb5')
        .at(1, 1, 84, '<path d="M-30 6Q-26 -20 4 -18Q26 -16 32 -2q8 -2 10 -10q-12 0 -14 6" fill="#4a7fd0" stroke="#2a4f8a" stroke-width="2"/><path d="M-30 6Q0 16 32 -2z" fill="#e6f1ff"/><circle cx="-16" cy="-4" r="2.6" fill="#12355b"/><path d="M-6 -20q-8 -8 -12 0M-6 -20q8 -8 12 0" stroke="#8fdcff" stroke-width="3" fill="none"/>'),
  ],
  treasure: [
    38,
    (d) =>
      d
        .lot(1, '#f0d596')
        .dome(0.5, 0.42, 0.42, 0, 30, GOLD)
        .ball(0.24, 0.62, 8, 7, GOLD)
        .ball(0.86, 0.3, 8, 7, GOLD)
        .box(0.3, 0.42, 0.8, 0.8, 4, 24, '#a5622c')
        .left(0.8, 0.5, 0.6, 10, 22, GOLD)
        .poly([px(0.3, 0.42, 24), px(0.8, 0.42, 24), px(0.8, 0.28, 46), px(0.3, 0.28, 46)], '#c27a3a')
        .slab(0.34, 0.46, 0.76, 0.76, 26, '#ffe27a')
        .ball(0.45, 0.6, 30, 5, '#e8483f')
        .ball(0.62, 0.62, 30, 5, '#5cbf52')
        .ball(0.55, 0.5, 32, 5, '#4aa8ff'),
  ],
  sandcastle: [
    77,
    (d) => {
      const S = '#edc271';
      const tower = (x: number, y: number, h: number) => {
        d.cyl(x, y, 0.24, 0, h, S, 0.2);
        d.cone(x, y, 0.24, h, 26, '#e0ac52');
      };
      d.lot(2, '#f7e0a6');
      tower(0.4, 0.4, 62);
      d.box(0.4, 0.4, 1.6, 1.6, 0, 40, S);
      d.box(0.72, 0.72, 1.28, 1.28, 40, 68, S).pyramid(0.72, 0.72, 1.28, 1.28, 68, 26, '#e0ac52').flag(1, 1, 92, 26, '#e8483f');
      tower(1.6, 0.4, 54);
      tower(0.4, 1.6, 54);
      tower(1.6, 1.6, 46);
      d.left(1.6, 0.85, 1.15, 0, 26, '#a87432');
      d.at(1.2, 1.85, 4, '<path d="M0 -8l3 6l6 0l-5 5l2 6l-6 -4l-6 4l2 -6l-5 -5l6 0z" fill="#ff8a5c"/>');
    },
  ],
  fort: [
    79,
    (d) => {
      const merlons = (x0: number, y0: number, x1: number, y1: number, z: number, c: string) => {
        for (let i = 0; i < 4; i++) d.box(x0 + ((x1 - x0) / 4) * (i + 0.2), y1 - 0.1, x0 + ((x1 - x0) / 4) * (i + 0.8), y1, z, z + 9, c);
        for (let i = 3; i >= 0; i--) d.box(x1 - 0.1, y0 + ((y1 - y0) / 4) * (i + 0.2), x1, y0 + ((y1 - y0) / 4) * (i + 0.8), z, z + 9, c);
      };
      d.lot(2).box(0.25, 0.25, 1.75, 1.75, 0, 44, '#aab6c2');
      d.box(0.45, 0.45, 1.05, 1.05, 44, 78, '#bcc7d1').flag(0.75, 0.75, 78, 30, '#e8483f');
      merlons(0.45, 0.45, 1.05, 1.05, 78, '#bcc7d1');
      d.at(1.35, 1.25, 50, '<path d="M-14 -10L22 -2L20 10L-18 4z" fill="#444f5e" stroke="#222b36" stroke-width="2"/><circle cx="-8" cy="6" r="8" fill="#8a5a3c" stroke="#5a3820" stroke-width="2"/>');
      merlons(0.25, 0.25, 1.75, 1.75, 44, '#aab6c2');
      d.left(1.75, 0.8, 1.2, 0, 30, '#6b4a2b').right(1.75, 0.55, 0.75, 16, 30, '#444f5e').right(1.75, 1.2, 1.4, 16, 30, '#444f5e');
    },
  ],
  'jelly-dome': [
    61,
    (d) =>
      d
        .lot(2, '#e4d4f7')
        .cyl(1, 1, 0.72, 0, 20, '#8a6fd0')
        .oval(1, 1, 20, 0.66, '#5a3fa8')
        .at(1, 1, 52, '<path d="M-26 0q0 -26 26 -26t26 26q-6 6 -13 0q-6 6 -13 0q-6 6 -13 0q-7 6 -13 0z" fill="#ff9ed2" stroke="#c75a96" stroke-width="2"/><path d="M-16 4q-5 10 0 18M-5 4q5 10 0 20M6 4q-5 10 0 20M17 4q5 10 0 18" stroke="#ff9ed2" stroke-width="3.4" fill="none"/><circle cx="-8" cy="-9" r="2.8" fill="#12355b"/><circle cx="8" cy="-9" r="2.8" fill="#12355b"/><path d="M-4 -4q4 4 8 0" stroke="#12355b" stroke-width="2" fill="none"/>')
        .dome(1, 1, 0.66, 20, 84, '#bfe6ff', 0.4),
  ],
  pool: [
    70,
    (d) =>
      d
        .lot(2, '#f3e3c0')
        .cyl(1.05, 1.1, 0.66, 0, 8, WHITE, 0.66, '#3fb4e8')
        .at(1.05, 1.1, 8, '<g fill="none" stroke="#d6f6ff" stroke-width="3"><ellipse rx="32" ry="15"/><path d="M-20 0a20 9 0 1 1 20 9M-9 0a9 4 0 1 1 9 4"/></g>')
        .cyl(0.3, 0.45, 0.05, 0, 70, STONE)
        .cyl(0.55, 0.2, 0.05, 0, 70, STONE)
        .box(0.15, 0.12, 0.62, 0.55, 66, 71, '#ff9a3d')
        .at(0.62, 0.5, 66, '<path d="M4 0q40 10 24 26t-14 34" stroke="#b83a78" stroke-width="17" fill="none"/><path d="M4 0q40 10 24 26t-14 34" stroke="#ff7fb0" stroke-width="13" fill="none"/><path d="M4 0q40 10 24 26t-14 34" stroke="#bfefff" stroke-width="5" fill="none"/>')
        .at(1.4, 1.25, 10, '<ellipse rx="11" ry="6" fill="none" stroke="#e8483f" stroke-width="5"/><ellipse rx="11" ry="6" fill="none" stroke="#fff" stroke-width="5" stroke-dasharray="7 7"/>'),
  ],
  museum: [
    88,
    (d) => {
      const colors = ['#e8564a', '#ffd21f', '#4aa8ff', '#5cbf52'];
      d.lot(3, '#d9dfe5').box(0.3, 0.3, 2.7, 2.7, 0, 10, STONE).box(0.55, 0.55, 2.45, 2.3, 10, 78, '#fdf6e8');
      for (let i = 0; i < 4; i++) d.right(2.45, 0.7 + i * 0.4, 0.95 + i * 0.4, 28, 56, colors[i]);
      d.left(2.3, 1.25, 1.75, 10, 52, '#6b4a9a');
      for (const x of [0.65, 1.0, 2.0, 2.35]) d.cyl(x, 2.5, 0.07, 10, 78, WHITE);
      d.box(0.45, 0.45, 2.55, 2.62, 78, 90, '#9a7be0');
      d.at(1.5, 1.5, 92, '<g transform="scale(1.35)" stroke="#12355b" stroke-width="2"><path d="M-28 -2h20a6 6 0 1 0 8 0v-22a6 6 0 1 1 0 -8v-14h-28z" fill="#4aa8ff"/><path d="M0 -2h28v-18a6 6 0 1 1 0 -8v-18h-28v14a6 6 0 1 0 0 8z" fill="#ffd21f"/></g>');
    },
  ],
  'ferris-wheel': [
    152,
    (d) => {
      const cars = ['#e8564a', '#ffd21f', '#4aa8ff', '#5cbf52', '#ff7fb0', '#9a7be0', '#ff9a3d', '#36b7a6'];
      const at = (i: number, r: number) => [Math.cos((i * Math.PI) / 4) * r, Math.sin((i * Math.PI) / 4) * r - 104];
      let g = '<path d="M-34 6L0 -104L34 6" fill="none" stroke="#6b7fa3" stroke-width="7"/>';
      g += '<circle cy="-104" r="72" fill="none" stroke="#fff" stroke-width="7"/><circle cy="-104" r="72" fill="none" stroke="#e8564a" stroke-width="3"/><circle cy="-104" r="50" fill="none" stroke="#fff" stroke-width="3"/>';
      for (let i = 0; i < 8; i++) g += `<path d="M0 -104L${at(i, 72).map(n).join(' ')}" stroke="#fff" stroke-width="3"/>`;
      cars.forEach((c, i) => {
        const [x, y] = at(i, 72);
        g += `<path d="M${n(x - 11)} ${n(y)}h22v6a11 9 0 0 1 -22 0z" fill="${c}" stroke="${shade(c, -0.3)}" stroke-width="1.6"/><path d="M${n(x - 12)} ${n(y - 7)}q12 -8 24 0z" fill="${c}"/>`;
      });
      g += `<circle cy="-104" r="11" fill="${GOLD}" stroke="#b9820a" stroke-width="2.4"/>`;
      d.lot(2, '#ffe6ef').cyl(1, 1, 0.6, 0, 8, '#9a7be0').at(1, 1, 8, g).box(1.45, 1.45, 1.8, 1.8, 0, 24, '#ffd21f').pyramid(1.45, 1.45, 1.8, 1.8, 24, 14, '#e8564a');
    },
  ],
  'golden-duck': [
    153,
    (d) =>
      d
        .lot(3, '#bfeae0')
        .cyl(1.5, 1.5, 1.15, 0, 10, STONE, 1.15, '#5cc8f2')
        .cyl(1.5, 1.5, 0.8, 6, 26, WHITE)
        .cyl(1.5, 1.5, 0.6, 26, 54, '#f1ead8')
        .at(1.5, 1.5, 32, `<path d="M0 -4l7 14l15 2l-11 10l3 15l-14 -7l-14 7l3 -15l-11 -10l15 -2z" transform="translate(0 4) scale(.8)" fill="${GOLD}" stroke="#b9820a" stroke-width="2"/>`)
        .at(1.5, 1.5, 52, `<g transform="scale(2.2)" stroke="#a87408" stroke-width="1.2">${duck('#ffcf3a', '#f0a81a', '#c98d0a', '#e8b01c')}</g><path d="M66 -150l4 -12l4 12l12 4l-12 4l-4 12l-4 -12l-12 -4zM-62 -96l3 -9l3 9l9 3l-9 3l-3 9l-3 -9l-9 -3z" fill="#fff"/>`),
  ],
  flowers: [
    11,
    (d) => {
      const c = ['#ff7fb0', '#ffd21f', '#e8564a', '#ffffff', '#9a7be0', '#ff9a3d'];
      const spots: Pt[] = [[0.3, 0.25], [0.7, 0.3], [0.5, 0.5], [0.25, 0.7], [0.75, 0.72], [0.5, 0.88]];
      spots.forEach(([x, y], i) =>
        d.at(x, y, 0, `<path d="M0 2V-9M0 -2q-6 0 -7 -5M0 -2q6 0 7 -5" stroke="#3a9a4b" stroke-width="2" fill="none"/><g fill="${c[i]}"><circle cx="-4" cy="-11" r="3.6"/><circle cx="4" cy="-11" r="3.6"/><circle cy="-15" r="3.6"/><circle cy="-8" r="3.6"/></g><circle cy="-11.5" r="2.4" fill="${i === 1 ? '#e8892f' : '#ffe27a'}"/>`),
      );
    },
  ],
  bush: [7, (d) => d.ball(0.36, 0.5, 10, 12, shade(LEAF, -0.12)).ball(0.62, 0.42, 11, 13, LEAF).ball(0.56, 0.66, 9, 12, shade(LEAF, 0.1))],
  tree: [42, (d) => d.oval(0.5, 0.5, 0, 0.26, '#6fbf58').cyl(0.5, 0.5, 0.07, 0, 22, WOOD).ball(0.36, 0.56, 30, 15, shade(LEAF, -0.14)).ball(0.64, 0.44, 32, 15, shade(LEAF, -0.06)).ball(0.5, 0.5, 44, 17, LEAF)],
  palm: [
    55,
    (d) =>
      d.oval(0.5, 0.5, 0, 0.26, '#f0d596').at(
        0.5,
        0.5,
        0,
        '<path d="M-3 0Q-6 -28 6 -50" stroke="#a5763b" stroke-width="7" fill="none"/><g fill="#3fae5a" stroke="#2a7a3e" stroke-width="1.2"><path d="M6 -50Q-14 -72 -32 -46Q-14 -56 6 -50z"/><path d="M6 -50Q26 -74 40 -46Q24 -56 6 -50z"/><path d="M6 -50Q-14 -50 -20 -26Q-6 -42 6 -50z"/><path d="M6 -50Q26 -48 30 -26Q18 -42 6 -50z"/><path d="M6 -50Q0 -72 14 -74Q16 -62 6 -50z"/></g><circle cx="2" cy="-46" r="4" fill="#7a4a24"/><circle cx="10" cy="-45" r="4" fill="#8a5a3c"/>',
      ),
  ],
  pine: [53, (d) => d.oval(0.5, 0.5, 0, 0.24, '#6fbf58').cyl(0.5, 0.5, 0.06, 0, 14, WOOD).cone(0.5, 0.5, 0.3, 14, 34, '#2f8a57').cone(0.5, 0.5, 0.24, 30, 30, '#3a9a63').cone(0.5, 0.5, 0.17, 46, 26, '#46aa70')],
  bench: [20, (d) => d.box(0.2, 0.34, 0.26, 0.6, 0, 9, '#444f5e').box(0.74, 0.34, 0.8, 0.6, 0, 9, '#444f5e').box(0.14, 0.3, 0.86, 0.36, 10, 25, WOOD).box(0.14, 0.34, 0.86, 0.64, 9, 13, WOOD)],
  lamp: [52, (d) => d.cyl(0.5, 0.5, 0.09, 0, 5, '#3d4a5e').cyl(0.5, 0.5, 0.03, 5, 46, '#3d4a5e').raw('<circle cx="0" cy="-30" r="17" fill="#fff3a0" opacity=".45"/>').ball(0.5, 0.5, 54, 9, '#fff3a0').cone(0.5, 0.5, 0.12, 60, 8, '#3d4a5e')],
  flag: [55, (d) => d.cyl(0.5, 0.5, 0.12, 0, 6, STONE).flag(0.5, 0.5, 6, 66, '#ffd21f').raw('<circle cx="10" cy="-41" r="2.6" fill="#12355b"/>')],
};

/** Kinds that join up with their neighbors. */
export const JOINS = new Set(['road', 'path', 'water']);

/**
 * Roads, paths and water: one flat square. `mask` says which neighbors match (1 = the square at
 * y−1, 2 = x+1, 4 = y+1, 8 = x−1), so edges only show where the road ends.
 */
function flatSquare(id: string, mask: number): string {
  const d = new Draw();
  const look = { road: ['#7f8b99', '#e6ebf0'], path: ['#f2d797', '#d3aa57'], water: ['#4fb6e0', '#f2dfa8'] }[id] ?? ['#ccc', '#999'];
  const c = [px(0, 0), px(1, 0), px(1, 1), px(0, 1)];
  const pt = (p: Pt) => `${n(p[0])} ${n(p[1])}`;
  d.raw(`<path d="M${c.map(pt).join('L')}z" fill="${look[0]}" stroke="${look[0]}" stroke-width="1"/>`);
  const mid = px(0.5, 0.5);
  const ends = [px(0.5, 0), px(1, 0.5), px(0.5, 1), px(0, 0.5)];
  if (id === 'road') {
    for (let i = 0; i < 4; i++) if (mask & (1 << i)) d.raw(`<path d="M${pt(mid)}L${pt(ends[i])}" stroke="#fff3b8" stroke-width="3" stroke-dasharray="7 6"/>`);
  } else if (id === 'path') {
    d.raw('<g fill="#dcb768"><circle cx="-14" cy="22" r="2"/><circle cx="8" cy="12" r="2"/><circle cx="16" cy="28" r="2"/><circle cx="-4" cy="36" r="2"/></g>');
  } else {
    d.raw('<path d="M-20 20q5 -4 10 0t10 0M2 32q5 -4 10 0t10 0" stroke="#d6f6ff" stroke-width="2.6" fill="none" stroke-linecap="round"/>');
  }
  // Curbs and banks, drawn just inside the square.
  const inset: [Pt, Pt][] = [
    [px(0, 0.05), px(1, 0.05)],
    [px(0.95, 0), px(0.95, 1)],
    [px(0, 0.95), px(1, 0.95)],
    [px(0.05, 0), px(0.05, 1)],
  ];
  for (let i = 0; i < 4; i++) if (!(mask & (1 << i))) d.raw(`<path d="M${pt(inset[i][0])}L${pt(inset[i][1])}" stroke="${look[1]}" stroke-width="4" stroke-linecap="round"/>`);
  return d.out;
}

export interface CityPicture {
  url: string;
  width: number;
  /** Total height: the part above the ground's back corner, plus the ground diamond. */
  height: number;
  above: number;
}

const cache = new Map<string, CityPicture>();

/** A building's picture (made once, then reused). */
export function cityPicture(kind: CityKind, mask = 0): CityPicture {
  const key = `${kind.id}/${JOINS.has(kind.id) ? mask : 0}`;
  const have = cache.get(key);
  if (have) return have;
  const s = kind.size;
  const art = ART[kind.id];
  let above = 2;
  let body: string;
  if (art) {
    const d = new Draw();
    art[1](d);
    above = art[0];
    body = d.out;
  } else body = flatSquare(kind.id, mask);
  const width = s * SQ_W + 4;
  const height = above + s * SQ_H + 4;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="${-width / 2} ${-above} ${width} ${height}">${body}</svg>`;
  const pic = { url: `data:image/svg+xml,${encodeURIComponent(svg)}`, width, height, above };
  cache.set(key, pic);
  return pic;
}

/** Kinds with their own drawing (the test checks every building has one). */
export const hasArt = (id: string) => id in ART || JOINS.has(id);

/** The island everything stands on: a lawn with faint squares, a beach and a bit of cliff. */
export function islandSvg(size: number): string {
  const W = size * SQ_W;
  const H = size * SQ_H;
  const m = 130;
  const corner = (o: number, z = 0) => [px(-o, -o, z), px(size + o, -o, z), px(size + o, size + o, z), px(-o, size + o, z)].map((p) => p.map(n).join(' ')).join('L');
  let grid = '';
  for (let i = 1; i < size; i++) grid += `M${px(i, 0).join(' ')}L${px(i, size).join(' ')}M${px(0, i).join(' ')}L${px(size, i).join(' ')}`;
  return (
    `<svg class="city-island" style="left:${-W / 2 - m}px;top:${-m}px;width:${W + m * 2}px;height:${H + m * 2}px" viewBox="${-W / 2 - m} ${-m} ${W + m * 2} ${H + m * 2}" aria-hidden="true">` +
    `<path d="M${corner(0.7)}z" fill="#bfeaf5" stroke="#bfeaf5" stroke-width="60" stroke-linejoin="round" opacity=".6"/>` +
    `<path d="M${corner(0.45, -12)}z" fill="#cf9f4f" stroke="#cf9f4f" stroke-width="50" stroke-linejoin="round"/>` +
    `<path d="M${corner(0.45)}z" fill="#f5dc9c" stroke="#f5dc9c" stroke-width="50" stroke-linejoin="round"/>` +
    `<path d="M${corner(0)}z" fill="#93d977" stroke="#7cc763" stroke-width="6" stroke-linejoin="round"/>` +
    `<path d="${grid}" stroke="#7cc763" stroke-width="1.4" opacity=".55"/></svg>`
  );
}
