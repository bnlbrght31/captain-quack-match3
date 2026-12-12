#!/usr/bin/env python3
"""Render the six board pieces from the Captain Quack Shorts character code.

The drawings come straight from ~/Desktop/claude/youtube_shorts (pycairo), so the pieces
match the videos exactly. That folder is only read, never written to.

Each character is drawn into a square transparent tile, framed on its head. Frames:
  <piece>.png        idle
  <piece>_happy.png  happy (shown when the piece is part of a match)
  <piece>_blink.png  eyes shut (idle blinks)
  bigDino_grin.png   Big Dino's big grin, for bombs (milestone 3)

Needs Homebrew's Python with pycairo:
  /opt/homebrew/bin/python3 tools/render_pieces.py            # -> public/pieces/
  /opt/homebrew/bin/python3 tools/render_pieces.py --sheet    # also writes a contact sheet to check by eye
"""
import argparse
import os
import sys

import cairo

SHORTS = os.path.expanduser('~/Desktop/claude/youtube_shorts')
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'public', 'pieces')
TILE = 256  # px; about 2x the largest tile on an iPad board

sys.path.insert(0, SHORTS)
import captain  # noqa: E402
import cow as cow_mod  # noqa: E402
import friends  # noqa: E402
import friends2  # noqa: E402
import friends3  # noqa: E402

friends.SHADOW[0] = 0  # no ground shadows on a tile


# Each piece: how to draw it at anchor (0, 0) with scale 1, and the head's framing box in those
# units: (center x, center y, half size). Picked by eye from a gridded debug render.
PIECES = {
    'captain': dict(
        draw=lambda ctx, **kw: captain.duckling(ctx, 0, 0, 1, **kw),
        box=(0.14, -1.10, 0.92),
        frames=dict(idle={}, happy=dict(happy=1.0), blink=dict(lids=1.0)),
    ),
    'cow': dict(
        draw=lambda ctx, **kw: cow_mod.cow(ctx, 0, 0, 1, **kw),
        box=(0.0, -2.74, 1.34),
        frames=dict(
            idle={},
            happy=dict(eyes='happy', smile=1.0, ears=1.0),
            blink={},  # the cow's stitched eyes are always shut
        ),
    ),
    'mono': dict(
        draw=lambda ctx, **kw: friends.mono(ctx, 0, 0, 1, **kw),
        box=(0.0, -1.33, 0.86),
        frames=dict(idle={}, happy=dict(happy=1.0), blink=dict(blink=1.0)),
    ),
    'bigDino': dict(
        draw=lambda ctx, **kw: friends.dino(ctx, 0, 0, 1, **kw),
        box=(0.47, -2.20, 1.04),
        frames=dict(idle={}, happy=dict(happy=1.0), blink=dict(blink=1.0), grin=dict(happy=1.0, talk=1.0)),
    ),
    'ninaDino': dict(
        draw=lambda ctx, **kw: friends3.nina(ctx, 0, 0, 1, **kw),
        box=(0.36, -1.47, 0.72),
        frames=dict(idle={}, happy=dict(happy=1.0), blink=dict(blink=1.0)),
    ),
    'bull': dict(
        draw=lambda ctx, **kw: friends2.bull(ctx, 0, 0, 1, **kw),
        box=(0.32, -1.62, 1.02),
        frames=dict(idle={}, happy=dict(happy=1.0), blink=dict(blink=1.0)),
    ),
}


def render_tile(piece, frame_kw, size=TILE):
    cx, cy, half = piece['box']
    surf = cairo.ImageSurface(cairo.FORMAT_ARGB32, size, size)
    ctx = cairo.Context(surf)
    scale = (size / 2) / half
    ctx.translate(size / 2, size / 2)
    ctx.scale(scale, scale)
    ctx.translate(-cx, -cy)
    piece['draw'](ctx, **frame_kw)
    return surf


def write_sheet(paths, out_path, size=TILE):
    names = list(paths)
    cols = max(len(v) for v in paths.values())
    pad = 12
    sheet = cairo.ImageSurface(cairo.FORMAT_ARGB32, cols * (size + pad) + pad, len(names) * (size + pad) + pad)
    ctx = cairo.Context(sheet)
    ctx.set_source_rgb(0.80, 0.90, 0.95)
    ctx.paint()
    for r, name in enumerate(names):
        for c, path in enumerate(paths[name]):
            x, y = pad + c * (size + pad), pad + r * (size + pad)
            ctx.rectangle(x, y, size, size)
            ctx.set_source_rgb(0.93, 0.97, 1.0)
            ctx.fill()
            ctx.set_source_surface(cairo.ImageSurface.create_from_png(path), x, y)
            ctx.paint()
    sheet.write_to_png(out_path)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--sheet', help='also write a contact sheet PNG to this path')
    parser.add_argument('--out', default=OUT)
    args = parser.parse_args()

    os.makedirs(args.out, exist_ok=True)
    written = {}
    for name, piece in PIECES.items():
        for frame, kw in piece['frames'].items():
            surf = render_tile(piece, kw)
            path = os.path.join(args.out, f'{name}.png' if frame == 'idle' else f'{name}_{frame}.png')
            surf.write_to_png(path)
            written.setdefault(name, []).append(path)
    total = sum(os.path.getsize(p) for ps in written.values() for p in ps)
    print(f'wrote {sum(map(len, written.values()))} tiles to {os.path.normpath(args.out)} ({total / 1024:.0f} KB)')
    if args.sheet:
        write_sheet(written, args.sheet)
        print(f'sheet: {args.sheet}')


if __name__ == '__main__':
    main()
