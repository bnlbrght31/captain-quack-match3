#!/usr/bin/env python3
"""Plushie Blast app icons from the Shorts drawing code: the whole crew floating together in a
calm sea (Home Screen and manifest icons), and Captain Quack alone for the tiny browser-tab icon.

  /opt/homebrew/bin/python3 tools/render_icons.py   -> public/icons/

  apple-touch-icon.png  180  Home Screen icon on iPhone/iPad (iOS rounds the corners itself)
  icon-192.png          192  manifest icon
  icon-512.png          512  manifest icon / splash
  icon-maskable-512.png 512  Android-style maskable icon (crew kept inside the safe zone)
  favicon.png            64  browser tab (just the Captain: six faces would be a blur that small)
"""
import math
import os
import sys

import cairo

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import render_pieces as R  # noqa: E402

OUT = os.path.join(HERE, '..', 'public', 'icons')


def sky(ctx, size):
    grad = cairo.LinearGradient(0, 0, 0, size)
    grad.add_color_stop_rgb(0.0, 0.83, 0.95, 0.99)
    grad.add_color_stop_rgb(0.55, 0.62, 0.86, 0.95)
    grad.add_color_stop_rgb(1.0, 0.45, 0.76, 0.90)
    ctx.set_source(grad)
    ctx.paint()


def wave(ctx, size, base, alpha, phase, color=(0.23, 0.6, 0.77)):
    ctx.new_path()
    ctx.move_to(0, size)
    for i in range(0, 65):
        x = size * i / 64
        y = size * base + size * 0.022 * math.sin(i / 64 * math.pi * 4 + phase)
        ctx.line_to(x, y)
    ctx.line_to(size, size)
    ctx.close_path()
    ctx.set_source_rgba(*color, alpha)
    ctx.fill()


def icon(size, face_scale, water=0.87):
    """The Captain floats in the sea: back wave, his face tile (sitting on the bottom edge so
    the crop never shows), then a front wave over his body. face_scale: share of the icon."""
    surf = cairo.ImageSurface(cairo.FORMAT_ARGB32, size, size)
    ctx = cairo.Context(surf)
    sky(ctx, size)
    wave(ctx, size, water - 0.05, 0.45, 1.3)
    tile = int(size * face_scale)
    face = R.render_tile(R.PIECES['captain'], {}, tile)
    ctx.set_source_surface(face, (size - tile) / 2, size - tile)
    ctx.paint()
    wave(ctx, size, water, 1.0, 0.0)
    return surf


# The crew's back row, left to right: (piece, x center as a share of the icon, mirror?).
# Side-view animals on the right are mirrored so everyone faces the middle.
BACK_ROW = [
    ('mono', 0.50, False),
    ('cow', 0.315, False),
    ('bull', 0.685, True),
    ('bigDino', 0.14, False),
    ('ninaDino', 0.86, True),
]
FAR_WATER = (0.42, 0.74, 0.88)
NEAR_WATER = (0.20, 0.55, 0.74)


def crew_icon(size, zoom=1.0):
    """All six friends floating together: five in a row behind, Captain Quack in front.
    zoom < 1 shrinks the group toward the middle (for maskable icons' safe zone)."""
    surf = cairo.ImageSurface(cairo.FORMAT_ARGB32, size, size)
    ctx = cairo.Context(surf)
    sky(ctx, size)
    # y positions are shares of the icon, measured from the middle so zoom shrinks evenly
    at = lambda share: size / 2 + (share - 0.5) * size * zoom  # noqa: E731

    def place(piece, cx, bottom, tile_share, mirror):
        tile = max(8, int(size * tile_share * zoom))
        face = R.render_tile(R.PIECES[piece], {}, tile)
        x = size / 2 + (cx - 0.5) * size * zoom - tile / 2
        y = at(bottom) - tile
        ctx.save()
        if mirror:
            ctx.translate(x + tile, y)
            ctx.scale(-1, 1)
            ctx.set_source_surface(face, 0, 0)
        else:
            ctx.set_source_surface(face, x, y)
        ctx.paint()
        ctx.restore()

    for piece, cx, mirror in BACK_ROW:
        place(piece, cx, 0.52, 0.34, mirror)
    wave(ctx, size, at(0.48) / size, 1.0, 0.7, FAR_WATER)  # the far water hides their cut-off bodies
    place('captain', 0.5, 0.92, 0.54, False)
    wave(ctx, size, at(0.86) / size, 1.0, 0.0, NEAR_WATER)  # and the near water hides his
    return surf


def main():
    os.makedirs(OUT, exist_ok=True)
    for name, surf in (
        ('apple-touch-icon.png', crew_icon(180)),
        ('icon-192.png', crew_icon(192)),
        ('icon-512.png', crew_icon(512)),
        ('icon-maskable-512.png', crew_icon(512, zoom=0.8)),
        ('favicon.png', icon(64, 1.0)),
    ):
        surf.write_to_png(os.path.join(OUT, name))
        print('wrote', name)


if __name__ == '__main__':
    main()
