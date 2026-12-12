#!/usr/bin/env python3
"""App icons: Captain Quack's face on a calm sky-and-sea background, from the Shorts drawing code.

  /opt/homebrew/bin/python3 tools/render_icons.py   -> public/icons/

  apple-touch-icon.png  180  Home Screen icon on iPhone/iPad (iOS rounds the corners itself)
  icon-192.png          192  manifest icon
  icon-512.png          512  manifest icon / splash
  icon-maskable-512.png 512  Android-style maskable icon (face kept inside the safe zone)
  favicon.png            64  browser tab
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


def wave(ctx, size, base, alpha, phase):
    ctx.new_path()
    ctx.move_to(0, size)
    for i in range(0, 65):
        x = size * i / 64
        y = size * base + size * 0.022 * math.sin(i / 64 * math.pi * 4 + phase)
        ctx.line_to(x, y)
    ctx.line_to(size, size)
    ctx.close_path()
    ctx.set_source_rgba(0.23, 0.6, 0.77, alpha)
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


def main():
    os.makedirs(OUT, exist_ok=True)
    for name, size, scale in (
        ('apple-touch-icon.png', 180, 0.9),
        ('icon-192.png', 192, 0.9),
        ('icon-512.png', 512, 0.9),
        ('icon-maskable-512.png', 512, 0.74),
        ('favicon.png', 64, 1.0),
    ):
        icon(size, scale).write_to_png(os.path.join(OUT, name))
        print('wrote', name)


if __name__ == '__main__':
    main()
