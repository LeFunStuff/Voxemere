#!/usr/bin/env python3
"""
Voxemere texture atlas generator (original, procedural art).

Produces, next to this script:
  atlas.png          256x320, 4x5 grid of 64x64 tiles
  atlas-preview.png  atlas upscaled 3x with nearest-neighbour

Tile layout (row-major, index = row*4 + col, row 0 at the TOP):
   0 grass_top    1 grass_side   2 dirt         3 stone
   4 log_side     5 log_top      6 planks       7 leaves
   8 sand         9 glass       10 brick       11 cobblestone
  12 bedrock     13 glow        14 snow        15 gravel

Style: clean, cartoony, saturated, bold colours with soft gradients,
rounded shapes and defined edges. Every tile is drawn from scratch with
PIL shapes at 4x supersampling, then downscaled to 64x64. No external
texture files or pixels are used.

Requires: Pillow (tested with 10.2).
Run:  python3 make_atlas.py
"""

import math
import os
import random

from PIL import Image, ImageDraw, ImageEnhance

TILE = 64          # final tile size in px
SS = 4             # supersampling factor while drawing
S = TILE * SS      # drawing canvas size per tile


# ---------------------------------------------------------------- helpers

def C(hexstr, a=255):
    """'#rrggbb' -> RGBA tuple."""
    h = hexstr.lstrip("#")
    return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16), a)


def mix(c1, c2, t):
    return tuple(int(c1[i] + (c2[i] - c1[i]) * t) for i in range(4))


class BlendDraw:
    """Draw shapes with true alpha compositing.

    ImageDraw.Draw(img, "RGBA") replaces the alpha channel instead of
    blending in Pillow 10.2, so translucent highlights would punch
    semi-transparent holes in opaque tiles. This wrapper renders each
    shape onto a transparent overlay and alpha-composites it instead.
    """

    def __init__(self, img):
        self._img = img

    def _draw(self, method, args, kwargs):
        overlay = Image.new("RGBA", self._img.size, (0, 0, 0, 0))
        getattr(ImageDraw.Draw(overlay), method)(*args, **kwargs)
        self._img.alpha_composite(overlay)

    def __getattr__(self, name):
        if name.startswith("_"):
            raise AttributeError(name)
        return lambda *a, **k: self._draw(name, a, k)


def canvas(base):
    img = Image.new("RGBA", (S, S), base)
    return img, BlendDraw(img)


def vgrad(img, top, bottom):
    """Vertical gradient fill."""
    d = BlendDraw(img)
    for y in range(S):
        d.line([(0, y), (S, y)], fill=mix(top, bottom, y / (S - 1)))


def rgrad(img, centre, edge, cx=0.5, cy=0.5):
    """Radial gradient fill (drawn as concentric ellipses, centre last)."""
    d = BlendDraw(img)
    d.rectangle([0, 0, S, S], fill=edge)
    maxr = S * 0.75
    steps = 48
    for i in range(steps, -1, -1):
        r = maxr * i / steps
        col = mix(centre, edge, i / steps)
        d.ellipse([cx * S - r, cy * S - r, cx * S + r, cy * S + r], fill=col)


def blob(d, cx, cy, rx, ry, fill, rng, wobble=0.22, points=14, outline=None, width=1):
    """A soft organic blob (jittered ellipse polygon), coords in tile space."""
    pts = []
    phase = rng.uniform(0, math.tau)
    for i in range(points):
        ang = math.tau * i / points
        w = 1.0 + wobble * math.sin(ang * 3 + phase) * rng.uniform(0.4, 1.0)
        pts.append(((cx + rx * w * math.cos(ang)) * SS,
                    (cy + ry * w * math.sin(ang)) * SS))
    d.polygon(pts, fill=fill, outline=outline, width=int(width * SS))


def ell(d, cx, cy, rx, ry, fill, outline=None, width=1):
    d.ellipse([(cx - rx) * SS, (cy - ry) * SS, (cx + rx) * SS, (cy + ry) * SS],
              fill=fill, outline=outline, width=int(width * SS))


def rrect(d, x0, y0, x1, y1, r, fill, outline=None, width=1):
    d.rounded_rectangle([x0 * SS, y0 * SS, x1 * SS, y1 * SS], radius=r * SS,
                        fill=fill, outline=outline, width=int(width * SS))


def line(d, pts, fill, width=1):
    d.line([(x * SS, y * SS) for x, y in pts], fill=fill,
           width=max(1, int(width * SS)), joint="curve")


def arc(d, cx, cy, rx, ry, start, end, fill, width=1):
    d.arc([(cx - rx) * SS, (cy - ry) * SS, (cx + rx) * SS, (cy + ry) * SS],
          start=start, end=end, fill=fill, width=max(1, int(width * SS)))


def speckles(d, rng, n, colours, rmin=0.5, rmax=1.4, alpha=None, wrap=True):
    """Small dots; wrap copies keep the tile seamless at the edges."""
    for _ in range(n):
        x, y = rng.uniform(0, TILE), rng.uniform(0, TILE)
        r = rng.uniform(rmin, rmax)
        col = rng.choice(colours)
        if alpha is not None and len(col) == 4:
            col = col[:3] + (alpha,)
        offsets = [(0, 0)]
        if wrap:
            if x < 4: offsets.append((TILE, 0))
            if x > TILE - 4: offsets.append((-TILE, 0))
            if y < 4: offsets.append((0, TILE))
            if y > TILE - 4: offsets.append((0, -TILE))
        for ox, oy in offsets:
            ell(d, x + ox, y + oy, r, r * rng.uniform(0.7, 1.0), col)


def bevel(img, light_a=70, dark_a=80):
    """Subtle defined edge: light top/left, shade bottom/right (tile space)."""
    d = BlendDraw(img)
    w = SS  # 1 final px
    d.rectangle([0, 0, S - 1, w - 1], fill=(255, 255, 255, light_a))
    d.rectangle([0, 0, w - 1, S - 1], fill=(255, 255, 255, light_a // 2))
    d.rectangle([0, S - w, S - 1, S - 1], fill=(0, 0, 0, dark_a))
    d.rectangle([S - w, 0, S - 1, S - 1], fill=(0, 0, 0, dark_a // 2))



def finish(img, do_bevel=True):
    if do_bevel:
        bevel(img, light_a=95, dark_a=105)
    out = img.resize((TILE, TILE), Image.LANCZOS)
    # Education/Dragon Dance direction: brighter, cleaner, punchier colour
    # with defined edges (original art; style reference only).
    out = ImageEnhance.Color(out).enhance(0.88)  # 0.0.0.18 de-neon grade
    out = ImageEnhance.Contrast(out).enhance(1.07)
    out = ImageEnhance.Brightness(out).enhance(0.99)
    out = ImageEnhance.Sharpness(out).enhance(1.35)
    return out


# ------------------------------------------------------------------- tiles

def grass_top():
    rng = random.Random(101)
    img, d = canvas(C("#58b53a"))
    vgrad(img, C("#6cc84a"), C("#46a52f"))
    d = BlendDraw(img)
    for _ in range(16):  # soft lighter / darker meadow patches
        blob(d, rng.uniform(0, 64), rng.uniform(0, 64),
             rng.uniform(6, 13), rng.uniform(4, 9),
             rng.choice([C("#79d657", 90), C("#3f9c2b", 80), C("#8fe06a", 60)]), rng)
    for _ in range(90):  # little grass blades
        x, y = rng.uniform(1, 63), rng.uniform(3, 63)
        lean = rng.uniform(-1.6, 1.6)
        line(d, [(x, y), (x + lean * 0.4, y - 2.2), (x + lean, y - rng.uniform(3, 4.6))],
             rng.choice([C("#2f8a20"), C("#7ed957"), C("#a4ec7d")]), width=0.8)
    speckles(d, rng, 60, [C("#8fe06a"), C("#358f24")], 0.4, 0.9)
    return finish(img)


def dirt_base(d, rng, top="#b06a38", bottom="#8a4f26"):
    # caller fills gradient; this adds clods / pebbles / crumbs
    for _ in range(20):
        x, y = rng.uniform(0, 64), rng.uniform(0, 64)
        rx, ry = rng.uniform(2.6, 5.6), rng.uniform(1.8, 3.6)
        blob(d, x, y + 0.7, rx, ry, C("#6e3c1a", 110), rng)          # shadow
        blob(d, x, y, rx, ry, rng.choice(
            [C("#c07a42"), C("#a55f30"), C("#bd7440")]), rng)        # clod
        ell(d, x - rx * 0.3, y - ry * 0.35, rx * 0.4, ry * 0.35,
            C("#d99a5f", 90))                                       # highlight
    speckles(d, rng, 90, [C("#7c4520"), C("#d99a5f"), C("#5f3416")], 0.4, 1.0)
    for _ in range(7):  # tiny pale stones
        x, y = rng.uniform(2, 62), rng.uniform(2, 62)
        ell(d, x, y, rng.uniform(0.9, 1.6), rng.uniform(0.7, 1.2), C("#cbb59b"))
        ell(d, x - 0.4, y - 0.4, 0.5, 0.35, C("#e0c8a2"))


def dirt():
    rng = random.Random(102)
    img, d = canvas(C("#9c5a2e"))
    vgrad(img, C("#b26c39"), C("#8a4f26"))
    d = BlendDraw(img)
    dirt_base(d, rng)
    return finish(img)


def grass_side():
    rng = random.Random(103)
    img, d = canvas(C("#9c5a2e"))
    vgrad(img, C("#b26c39"), C("#8a4f26"))
    d = BlendDraw(img)
    dirt_base(d, rng)
    # grass cap with scalloped, dripping lower edge
    cap = [(0, 0), (64, 0)]
    x = 64
    drips = []
    while x > 0:
        w = rng.uniform(7, 12)
        depth = rng.uniform(13, 21)
        drips.append((x - w / 2, depth, w / 2))
        x -= w
    pts = [(0, 0), (64, 0), (64, 12)]
    for cx, depth, half in drips:
        pts += [(cx + half * 0.55, depth - 2.5), (cx, depth), (cx - half * 0.55, depth - 2.5)]
    pts.append((0, 12))
    d.polygon([(px * SS, py * SS) for px, py in pts], fill=C("#4cab33"))
    # darker rim under the cap, then bright top band
    line(d, [(px, py + 0.8) for px, py in pts[2:-1]], C("#2f7d1e"), width=1.6)
    d.rectangle([0, 0, S, 9 * SS], fill=C("#63c544"))
    for cx, depth, half in drips:  # rounded drip tips, highlighted
        ell(d, cx, depth - 2.2, half * 0.62, 3.4, C("#57ba3b"))
        ell(d, cx - half * 0.22, depth - 3.6, half * 0.3, 1.8, C("#86dd63", 200))
    for _ in range(46):  # blades along the top
        bx, by = rng.uniform(1, 63), rng.uniform(2, 11)
        line(d, [(bx, by + 2.4), (bx + rng.uniform(-1, 1), by - rng.uniform(1, 2.6))],
             rng.choice([C("#8fe06a"), C("#3f9c2b")]), width=0.8)
    for _ in range(26):
        ell(d, rng.uniform(1, 63), rng.uniform(1, 10), rng.uniform(0.4, 0.9),
            rng.uniform(0.35, 0.7), rng.choice([C("#79d657"), C("#358f24")]))
    return finish(img)


def stone():
    rng = random.Random(104)
    img, d = canvas(C("#8d939c"))
    vgrad(img, C("#9aa1ab"), C("#7c838d"))
    d = BlendDraw(img)
    # large rounded rock plates separated by soft dark seams
    plates = [(14, 13, 17, 13), (44, 10, 19, 12), (30, 30, 20, 15),
              (8, 42, 15, 14), (52, 40, 17, 15), (26, 56, 20, 12), (56, 60, 14, 10)]
    for cx, cy, rx, ry in plates:
        blob(d, cx, cy + 1.2, rx, ry, C("#5f666f"), rng, wobble=0.16)
        blob(d, cx, cy, rx, ry,
             rng.choice([C("#99a0a9"), C("#a4abb4"), C("#8f96a0")]), rng, wobble=0.16)
        arc(d, cx, cy - 1, rx * 0.78, ry * 0.72, 180, 330, C("#c3c9d1", 110), width=1.2)
    for _ in range(4):  # short cracks so the plates read as rock
        x, y = rng.uniform(8, 52), rng.uniform(8, 52)
        pts = [(x, y)]
        for _ in range(3):
            x += rng.uniform(2, 6); y += rng.uniform(-2.5, 3.5)
            pts.append((x, y))
        line(d, pts, C("#646b74", 200), width=0.9)
    speckles(d, rng, 70, [C("#767e88"), C("#b4bbc4")], 0.4, 1.0)
    return finish(img)


def log_side():
    rng = random.Random(105)
    img, d = canvas(C("#7a4a22"))
    vgrad(img, C("#8a5527"), C("#6b3f1c"))
    d = BlendDraw(img)
    # wavy vertical bark ridges: dark groove + lit ridge beside it
    x = -2
    while x < 66:
        w = rng.uniform(6, 10)
        sway = rng.uniform(-2.2, 2.2)
        groove = [(x + sway * math.sin(y / 64 * math.tau * rng.uniform(0.7, 1.3)), y)
                  for y in range(-2, 67, 6)]
        ridge = [(gx + w * 0.45, gy) for gx, gy in groove]
        line(d, groove, C("#4e2c11"), width=2.2)
        line(d, ridge, rng.choice([C("#a06a34"), C("#96602c")]), width=w * 0.5)
        line(d, [(gx + w * 0.28, gy) for gx, gy in groove], C("#c08a4c", 170), width=1.3)
        x += w
    # a knot
    kx, ky = 45, 38
    for r, col in [(5.2, "#4e2c11"), (4.0, "#7a4a22"), (2.7, "#96602c"), (1.4, "#4e2c11")]:
        ell(d, kx, ky, r, r * 1.25, C(col))
    speckles(d, rng, 40, [C("#5f3817"), C("#b57e42")], 0.4, 0.9)
    return finish(img)


def log_top():
    rng = random.Random(106)
    img, d = canvas(C("#5f3817"))
    # bark rim
    rrect(d, 0, 0, 64, 64, 7, C("#6b3f1c"))
    for _ in range(46):
        a = rng.uniform(0, math.tau)
        r = rng.uniform(27.5, 31)
        ell(d, 32 + r * math.cos(a), 32 + r * math.sin(a),
            rng.uniform(1.6, 3), rng.uniform(1.2, 2.2),
            rng.choice([C("#4e2c11"), C("#8a5527"), C("#96602c")]))
    # growth rings
    rings = [(27, "#dcb47e"), (23.5, "#c99e5f"), (20, "#e5c48d"), (16.5, "#c99e5f"),
             (13, "#dcb47e"), (9.5, "#bd9255"), (6, "#e5c48d"), (2.8, "#a97c42")]
    for r, col in rings:
        blob(d, 32, 32, r, r, C(col), rng, wobble=0.045, points=28)
    for r, _ in rings[:-1]:  # ring seams
        arc(d, 32, 32, r, r, 0, 360, C("#a97c42", 160), width=0.9)
    speckles(d, rng, 36, [C("#c99e5f"), C("#f0d5a2")], 0.4, 0.8)
    return finish(img)


def planks():
    rng = random.Random(107)
    img, d = canvas(C("#b57e42"))
    vgrad(img, C("#c08a4c"), C("#a56f36"))
    d = BlendDraw(img)
    rows = [(0, 16, 40), (16, 32, 18), (32, 48, 46), (48, 64, 26)]  # y0,y1,joint x
    for i, (y0, y1, jx) in enumerate(rows):
        base = ["#c58e4f", "#bb8346", "#c99657", "#b57e42"][i]
        d.rectangle([0, y0 * SS, S, y1 * SS], fill=C(base))
        d.rectangle([0, y0 * SS, S, (y0 + 2.2) * SS], fill=C("#e0aa68", 200))  # lit top
        d.rectangle([0, (y1 - 2.4) * SS, S, y1 * SS], fill=C("#8a5a28", 220))  # shade
        for _ in range(5):  # wavy grain
            gy = rng.uniform(y0 + 3.5, y1 - 3.5)
            pts = [(x, gy + 1.1 * math.sin(x / 64 * math.tau * rng.uniform(1, 2)
                                            + rng.uniform(0, 6))) for x in range(-2, 67, 6)]
            line(d, pts, rng.choice([C("#9c6a33", 190), C("#dda763", 160)]), width=0.9)
        line(d, [(jx, y0), (jx, y1)], C("#7c4f20"), width=1.8)                  # joint
        line(d, [(0, y1), (64, y1)], C("#6e451b"), width=2.0)                   # seam
        for nx in (jx - 4, jx + 4):  # nails by the joint
            ell(d, nx, (y0 + y1) / 2, 1.1, 1.1, C("#6e625a"))
            ell(d, nx - 0.35, (y0 + y1) / 2 - 0.35, 0.45, 0.45, C("#cfc6bb"))
    return finish(img)


def leaves():
    rng = random.Random(108)
    img, d = canvas(C("#1e5c26"))
    vgrad(img, C("#276e30"), C("#174d20"))
    d = BlendDraw(img)
    greens = ["#2f8a3a", "#3da34a", "#57ba52", "#1f6e2c", "#79d657", "#2b7d34"]
    for _ in range(150):  # overlapping rotated leaf shapes
        cx, cy = rng.uniform(-2, 66), rng.uniform(-2, 66)
        ang = rng.uniform(0, math.tau)
        ln, wd = rng.uniform(4.5, 8), rng.uniform(1.8, 3)
        tip = (cx + ln * math.cos(ang), cy + ln * math.sin(ang))
        px, py = -math.sin(ang) * wd, math.cos(ang) * wd
        col = C(rng.choice(greens))
        d.polygon([((cx + px) * SS, (cy + py) * SS), (tip[0] * SS, tip[1] * SS),
                   ((cx - px) * SS, (cy - py) * SS),
                   ((cx - ln * 0.35 * math.cos(ang)) * SS,
                    (cy - ln * 0.35 * math.sin(ang)) * SS)], fill=col)
        line(d, [(cx, cy), tip], mix(col, C("#d8ffb0"), 0.35), width=0.6)
    speckles(d, rng, 40, [C("#6fce57"), C("#123f18")], 0.4, 0.9)
    img = finish(img, do_bevel=False)
    # punch a few alpha holes through the finished tile (direct draw:
    # alpha-replacing is exactly what we want here)
    d = ImageDraw.Draw(img)
    for _ in range(38):  # built-in leaf cutout (0.0.0.11)
        x, y = rng.uniform(2, 62), rng.uniform(2, 62)
        r = rng.uniform(1.4, 2.8)
        d.ellipse([x - r, y - r * 0.8, x + r, y + r * 0.8], fill=(18, 61, 24, 0))
    bevel(img, light_a=36, dark_a=44)
    return img


def sand():
    rng = random.Random(109)
    img, d = canvas(C("#ecd9a0"))
    vgrad(img, C("#f4e3ae"), C("#e2c98c"))
    d = BlendDraw(img)
    for i in range(5):  # soft dune bands
        y0 = 6 + i * 13 + rng.uniform(-2, 2)
        pts = [(x, y0 + 2.6 * math.sin(x / 64 * math.tau + i * 1.7)) for x in range(-2, 67, 4)]
        line(d, pts, C("#dcc084", 170), width=3.2)
        line(d, [(x, y - 2.6) for x, y in pts], C("#fdf3c8", 190), width=1.6)
    speckles(d, rng, 150, [C("#d9bd7d"), C("#fff6d8"), C("#c8a862")], 0.35, 0.85)
    for _ in range(7):  # tiny pebbles / shell flecks
        x, y = rng.uniform(3, 61), rng.uniform(3, 61)
        ell(d, x, y, rng.uniform(1, 1.8), rng.uniform(0.7, 1.1),
            rng.choice([C("#e8cfa0"), C("#f6e7c4"), C("#d9b48a")]))
    return finish(img)


def glass():
    rng = random.Random(110)
    # transparent centre; RGB kept pale so downscaling bleeds light, not black
    img, d = canvas((196, 238, 250, 0))
    rrect(d, 3, 3, 61, 61, 2.5, (170, 225, 248, 30))  # faint pane tint
    frame = C("#dff6fd")
    edge = C("#8fd4e8")
    rrect(d, 0.6, 0.6, 63.4, 63.4, 3, (0, 0, 0, 0), outline=edge, width=3.4)
    rrect(d, 1.8, 1.8, 62.2, 62.2, 2.4, (0, 0, 0, 0), outline=frame, width=1.8)
    # corner bolts
    for cx, cy in [(4.6, 4.6), (59.4, 4.6), (4.6, 59.4), (59.4, 59.4)]:
        ell(d, cx, cy, 1.7, 1.7, C("#bfeaf7"))
        ell(d, cx - 0.5, cy - 0.5, 0.7, 0.7, C("#ffffff"))
    # diagonal shine bands (translucent)
    shine = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    sd = BlendDraw(shine)
    sd.polygon([(14 * SS, 60 * SS), (38 * SS, 4 * SS), (47 * SS, 4 * SS), (23 * SS, 60 * SS)],
               fill=(255, 255, 255, 150))
    sd.polygon([(27 * SS, 60 * SS), (51 * SS, 4 * SS), (55 * SS, 4 * SS), (31 * SS, 60 * SS)],
               fill=(255, 255, 255, 105))
    # keep shine inside the frame
    mask = Image.new("L", (S, S), 0)
    ImageDraw.Draw(mask).rounded_rectangle(
        [4 * SS, 4 * SS, 60 * SS, 60 * SS], radius=2 * SS, fill=255)
    img.paste(Image.composite(shine, Image.new("RGBA", (S, S), (0, 0, 0, 0)), mask),
              (0, 0), Image.composite(shine, Image.new("RGBA", (S, S), (0, 0, 0, 0)), mask))
    return img.resize((TILE, TILE), Image.LANCZOS)


def brick():
    rng = random.Random(111)
    img, d = canvas(C("#d8c9b8"))  # mortar
    vgrad(img, C("#e2d5c4"), C("#c9b8a2"))
    d = BlendDraw(img)
    reds = ["#c24a32", "#b23f2a", "#cd5638", "#a83a26", "#c9502f"]
    row_h, brick_w, gap = 12.8, 21.33, 2.6
    for row in range(5):
        y0 = row * row_h
        offset = -brick_w / 2 if row % 2 else 0
        for col in range(-1, 4):
            x0 = offset + col * brick_w
            bx0, by0 = x0 + gap / 2, y0 + gap / 2
            bx1, by1 = x0 + brick_w - gap / 2, y0 + row_h - gap / 2
            rrect(d, bx0, by0 + 0.9, bx1, by1 + 0.9, 2.2, C("#7e2a1a"))       # shadow
            rrect(d, bx0, by0, bx1, by1, 2.2, C(rng.choice(reds)))
            rrect(d, bx0 + 1, by0 + 0.8, bx1 - 1, by0 + 3.4, 1.6, C("#e87a52", 190))
            rrect(d, bx0 + 1, by1 - 2.6, bx1 - 1, by1 - 0.6, 1.2, C("#8f3220", 170))
    speckles(d, rng, 90, [C("#8f3220", 160), C("#e87a52", 150)], 0.35, 0.8)
    return finish(img)


def cobblestone():
    rng = random.Random(112)
    img, d = canvas(C("#565d66"))  # dark mortar
    vgrad(img, C("#60676f"), C("#4c525a"))
    d = BlendDraw(img)
    greys = ["#9aa1ab", "#828a94", "#a8aeb8", "#8d949e", "#a2a9a4", "#7c848e"]
    rows = [(11, [(-2, 15), (16, 17), (35, 15), (52, 16)]),
            (27, [(6, 17), (25, 15), (42, 18), (60, 13)]),
            (43, [(-3, 16), (15, 18), (35, 16), (53, 15)]),
            (59, [(7, 16), (26, 17), (45, 15), (61, 12)])]
    for cy, stones in rows:
        for cx, w in stones:
            cx, cy = cx + rng.uniform(-1.6, 1.6), cy + rng.uniform(-1.4, 1.4)
            rx, ry = w / 2 * rng.uniform(0.86, 1.1), rng.uniform(5.6, 8.0)
            blob(d, cx, cy + 1.4, rx, ry, C("#3d434b"), rng, wobble=0.13)
            blob(d, cx, cy, rx, ry, C(rng.choice(greys)), rng, wobble=0.13)
            arc(d, cx, cy - 0.8, rx * 0.72, ry * 0.66, 185, 335,
                C("#ccd2da", 120), width=1.3)
            arc(d, cx, cy + 0.8, rx * 0.7, ry * 0.64, 25, 155, C("#565d66", 150), width=1.4)
            ell(d, cx - rx * 0.3, cy - ry * 0.35, rx * 0.26, ry * 0.2, C("#ffffff", 38))
    speckles(d, rng, 50, [C("#767e88"), C("#b4bbc4")], 0.35, 0.85)
    return finish(img)


def bedrock():
    rng = random.Random(113)
    img, d = canvas(C("#26262b"))
    vgrad(img, C("#2e2e34"), C("#1c1c20"))
    d = BlendDraw(img)
    rocks = [(15, 14, 17, 13), (46, 11, 18, 12), (31, 31, 20, 15),
             (9, 44, 15, 14), (53, 42, 17, 15), (27, 58, 20, 12), (57, 61, 13, 10)]
    for cx, cy, rx, ry in rocks:
        blob(d, cx, cy + 1.6, rx, ry, C("#0e0e11"), rng, wobble=0.2)
        blob(d, cx, cy, rx, ry,
             rng.choice([C("#3a3a42"), C("#43434d"), C("#33333b")]), rng, wobble=0.2)
        arc(d, cx, cy - 1, rx * 0.74, ry * 0.68, 185, 330, C("#6a6a78", 130), width=1.3)
    speckles(d, rng, 46, [C("#17171b"), C("#55555f")], 0.4, 1.0)
    return finish(img)


def glow():
    rng = random.Random(114)
    img, d = canvas(C("#5a3a1a"))
    # bronze lantern frame
    vgrad(img, C("#7a4f22"), C("#54340f"))
    d = BlendDraw(img)
    rrect(d, 1.5, 1.5, 62.5, 62.5, 4, (0, 0, 0, 0), outline=C("#3d2708"), width=3)
    rrect(d, 3.4, 3.4, 60.6, 60.6, 3, (0, 0, 0, 0), outline=C("#c99657"), width=1.6)
    # radiant pane
    pane = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    rgrad(pane, C("#fff3b0"), C("#e8890c"))
    pd = BlendDraw(pane)
    for _ in range(26):  # glowing crystal flecks
        x, y = rng.uniform(9, 55), rng.uniform(9, 55)
        r = rng.uniform(1.6, 3.6)
        pd.polygon([((x) * SS, (y - r) * SS), ((x + r * 0.7) * SS, y * SS),
                    (x * SS, (y + r) * SS), ((x - r * 0.7) * SS, y * SS)],
                   fill=rng.choice([C("#ffd94d", 220), C("#fff8d0", 230), C("#f5a623", 200)]))
    mask = Image.new("L", (S, S), 0)
    ImageDraw.Draw(mask).rounded_rectangle(
        [7 * SS, 7 * SS, 57 * SS, 57 * SS], radius=3 * SS, fill=255)
    img.paste(pane, (0, 0), mask)
    d = BlendDraw(img)
    rrect(d, 7, 7, 57, 57, 3, (0, 0, 0, 0), outline=C("#8a5a1e"), width=2)
    # cross mullions + centre hub
    line(d, [(32, 7), (32, 57)], C("#6b4214"), width=2.6)
    line(d, [(7, 32), (57, 32)], C("#6b4214"), width=2.6)
    line(d, [(31.2, 7), (31.2, 57)], C("#c99657", 200), width=0.9)
    line(d, [(7, 31.2), (57, 31.2)], C("#c99657", 200), width=0.9)
    ell(d, 32, 32, 4.6, 4.6, C("#54340f"))
    ell(d, 32, 32, 3.4, 3.4, C("#a8763a"))
    ell(d, 30.9, 30.9, 1.2, 1.2, C("#ffe9a8"))
    for cx, cy in [(5, 5), (59, 5), (5, 59), (59, 59)]:  # frame rivets
        ell(d, cx, cy, 1.6, 1.6, C("#3d2708"))
        ell(d, cx - 0.45, cy - 0.45, 0.65, 0.65, C("#e8c07a"))
    return finish(img)


def snow():
    rng = random.Random(115)
    img, d = canvas(C("#f4f9ff"))
    vgrad(img, C("#ffffff"), C("#dcecfb"))
    d = BlendDraw(img)
    for i in range(4):  # soft drift shadows + lit crests
        y0 = 12 + i * 15 + rng.uniform(-2, 2)
        pts = [(x, y0 + 3 * math.sin(x / 64 * math.tau + i * 2.1)) for x in range(-2, 67, 4)]
        line(d, pts, C("#bfd9f2", 190), width=3.6)
        line(d, [(x, y - 3) for x, y in pts], C("#ffffff"), width=1.8)
    for _ in range(22):  # sparkle crosses
        x, y = rng.uniform(3, 61), rng.uniform(3, 61)
        r = rng.uniform(1.2, 2.2)
        col = rng.choice([C("#a8cdf0"), C("#c4e2fa"), C("#ffffff")])
        line(d, [(x - r, y), (x + r, y)], col, width=0.8)
        line(d, [(x, y - r), (x, y + r)], col, width=0.8)
        ell(d, x, y, 0.55, 0.55, C("#ffffff"))
    speckles(d, rng, 60, [C("#c4e2fa"), C("#eaf5ff")], 0.35, 0.8)
    bevel(img, light_a=0, dark_a=36)  # snow is already bright; shade only
    return img.resize((TILE, TILE), Image.LANCZOS)


def gravel():
    rng = random.Random(116)
    img, d = canvas(C("#7a6a5c"))
    vgrad(img, C("#87766a"), C("#6b5c4e"))
    d = BlendDraw(img)
    pebble_cols = ["#9a9186", "#8d8578", "#b0a294", "#7d7468", "#a89a8c",
                   "#96826e", "#b5a58e", "#8a7a72"]
    for _ in range(95):  # packed pebbles, shadow then body then highlight
        x, y = rng.uniform(-2, 66), rng.uniform(-2, 66)
        rx, ry = rng.uniform(2.4, 5.2), rng.uniform(1.9, 4)
        blob(d, x, y + 1.1, rx, ry, C("#4e4238", 200), rng, wobble=0.16)
        blob(d, x, y, rx, ry, C(rng.choice(pebble_cols)), rng, wobble=0.16)
        ell(d, x - rx * 0.32, y - ry * 0.38, rx * 0.28, ry * 0.22, C("#ffffff", 48))
    speckles(d, rng, 110, [C("#5c4f42"), C("#c4b49c")], 0.35, 0.85)
    return finish(img)



def crafting_top():
    rng = random.Random(117)
    img, d = canvas(C("#b57e42"))
    vgrad(img, C("#c99657"), C("#a56f36"))
    d = BlendDraw(img)
    # 3x3 crafting grid with dark grooves + lit cells
    for i in range(4):
        p = 8 + i * 16
        line(d, [(p, 8), (p, 56)], C("#6e451b"), width=2.2)
        line(d, [(8, p), (56, p)], C("#6e451b"), width=2.2)
        line(d, [(p + 1.4, 8), (p + 1.4, 56)], C("#e0aa68", 180), width=0.9)
    for gx in range(3):
        for gy in range(3):
            rrect(d, 11 + gx * 16, 11 + gy * 16, 21 + gx * 16, 21 + gy * 16, 2,
                  C("#d9a55e", 150))
    rrect(d, 2, 2, 62, 62, 3, (0, 0, 0, 0), outline=C("#7c4f20"), width=3)
    speckles(d, rng, 30, [C("#9c6a33"), C("#dda763")], 0.35, 0.8)
    return finish(img)


def crafting_side():
    rng = random.Random(118)
    img, d = canvas(C("#a56f36"))
    vgrad(img, C("#bb8346"), C("#8a5a28"))
    d = BlendDraw(img)
    rrect(d, 3, 6, 61, 58, 3, C("#c08a4c"), outline=C("#6e451b"), width=2.4)
    # tool silhouettes: saw + hammer shapes, chunky and readable
    d.polygon([(x * SS, y * SS) for x, y in
               [(12, 22), (34, 16), (38, 22), (30, 26), (32, 30), (24, 27), (22, 31), (14, 28)]],
              fill=C("#c9d2da"), outline=C("#5f666f"), width=int(1.2 * SS))
    rrect(d, 40, 14, 54, 22, 2, C("#8d939c"), outline=C("#565d66"), width=1.4)
    line(d, [(47, 22), (43, 44)], C("#7a4a22"), width=4)
    line(d, [(47, 22), (43, 44)], C("#a06a34"), width=1.6)
    rrect(d, 10, 42, 34, 52, 2, C("#8a5a28"), outline=C("#5f3817"), width=1.6)
    ell(d, 22, 47, 2.2, 2.2, C("#e8c07a"))
    speckles(d, rng, 34, [C("#9c6a33"), C("#dda763")], 0.35, 0.8)
    return finish(img)


def snow_side():
    rng = random.Random(119)
    img, d = canvas(C("#9c5a2e"))
    vgrad(img, C("#b26c39"), C("#8a4f26"))
    d = BlendDraw(img)
    dirt_base(d, rng)
    pts = [(0, 0), (64, 0), (64, 15)]
    x = 64
    while x > 0:
        w = rng.uniform(8, 13); depth = rng.uniform(16, 24)
        pts += [(x - w * 0.25, depth), (x - w * 0.75, depth - 3)]
        x -= w
    pts.append((0, 15))
    d.polygon([(px * SS, py * SS) for px, py in pts], fill=C("#eef7ff"))
    d.rectangle([0, 0, S, 10 * SS], fill=C("#ffffff"))
    line(d, [(px, py + 0.8) for px, py in pts[2:-1]], C("#b9d6f2"), width=1.8)
    speckles(d, rng, 40, [C("#c4e2fa"), C("#ffffff")], 0.4, 0.9)
    return finish(img)


def stone_bricks():
    rng = random.Random(120)
    img, d = canvas(C("#6b7280"))
    vgrad(img, C("#7c838d"), C("#5f666f"))
    d = BlendDraw(img)
    for row in range(4):
        y0 = row * 16; offset = -16 if row % 2 else 0
        for col in range(-1, 4):
            x0 = offset + col * 32
            rrect(d, x0 + 1.5, y0 + 2.5, x0 + 30.5, y0 + 15.5, 2, C("#4c525a"))
            rrect(d, x0 + 1.5, y0 + 1.5, x0 + 30.5, y0 + 14.5, 2,
                  C(rng.choice(["#99a0a9", "#a4abb4", "#8f96a0"])))
            rrect(d, x0 + 3, y0 + 2.5, x0 + 29, y0 + 5, 1.5, C("#c3c9d1", 170))
    speckles(d, rng, 60, [C("#767e88"), C("#b4bbc4")], 0.35, 0.85)
    return finish(img)

TILES = [
    ("grass_top", grass_top), ("grass_side", grass_side),
    ("dirt", dirt), ("stone", stone),
    ("log_side", log_side), ("log_top", log_top),
    ("planks", planks), ("leaves", leaves),
    ("sand", sand), ("glass", glass),
    ("brick", brick), ("cobblestone", cobblestone),
    ("bedrock", bedrock), ("glow", glow),
    ("snow", snow), ("gravel", gravel),
    ("crafting_top", crafting_top), ("crafting_side", crafting_side),
    ("snow_side", snow_side), ("stone_bricks", stone_bricks),
]


def main():
    here = os.path.dirname(os.path.abspath(__file__))
    atlas = Image.new("RGBA", (TILE * 4, TILE * 5), (0, 0, 0, 0))
    for index, (name, fn) in enumerate(TILES):
        tile = fn()
        assert tile.size == (TILE, TILE), (name, tile.size)
        atlas.paste(tile, ((index % 4) * TILE, (index // 4) * TILE))
        print(f"{index:2d} {name}")
    atlas_path = os.path.join(here, "atlas.png")
    atlas.save(atlas_path)
    preview = atlas.resize((TILE * 4 * 3, TILE * 5 * 3), Image.NEAREST)
    preview_path = os.path.join(here, "atlas-preview.png")
    preview.save(preview_path)
    print("wrote", atlas_path, atlas.size)
    print("wrote", preview_path, preview.size)


if __name__ == "__main__":
    main()


# ------------------------------------------------------- Education-style pack
# Second built-in pack: closer to vanilla/Education look — 16x16 pixel
# tiles, flat colours, per-pixel noise, hard edges, muted palette.
# Original procedural art (style reference only, no copied pixels).

def _px_tile(rng, palette, weights=None):
    img = Image.new("RGBA", (16, 16))
    px = img.load()
    for y in range(16):
        for x in range(16):
            px[x, y] = C(rng.choices(palette, weights)[0]) if weights else C(rng.choice(palette))
    return img


def _px_rect(img, x0, y0, x1, y1, col):
    d = ImageDraw.Draw(img)
    d.rectangle([x0, y0, x1, y1], fill=C(col))
    return img


def education_tiles():
    tiles = []
    # 0 grass top
    rng = random.Random(201)
    tiles.append(_px_tile(rng, ["#6aa84f", "#5d9c46", "#74b557", "#548c3e", "#7fbf63"],
                          [5, 3, 2, 1, 1]))
    # 1 grass side: dirt + grass strip with jagged edge
    rng = random.Random(202)
    img = _px_tile(rng, ["#8a5f3c", "#7d5535", "#96683f", "#6e4a2c"], [5, 3, 2, 1])
    px = img.load()
    for x in range(16):
        depth = 3 + (1 if (x * 7) % 5 < 2 else 0) + (1 if (x * 3) % 7 == 0 else 0)
        for y in range(depth):
            px[x, y] = C(rng.choice(["#6aa84f", "#5d9c46", "#74b557"]))
    tiles.append(img)
    # 2 dirt
    tiles.append(_px_tile(random.Random(203),
                          ["#8a5f3c", "#7d5535", "#96683f", "#6e4a2c", "#a4744a"], [5, 3, 2, 1, 1]))
    # 3 stone
    tiles.append(_px_tile(random.Random(204),
                          ["#7d7d7d", "#757575", "#858585", "#6e6e6e"], [5, 3, 2, 1]))
    # 4 log side: vertical bark stripes
    rng = random.Random(205)
    img = Image.new("RGBA", (16, 16)); px = img.load()
    for x in range(16):
        base = ["#6b5436", "#5d4830", "#77603c", "#52402a"][x % 4]
        for y in range(16):
            px[x, y] = C(base if rng.random() > 0.18 else rng.choice(["#4e3b26", "#82704a"]))
    tiles.append(img)
    # 5 log top: rings
    rng = random.Random(206)
    img = Image.new("RGBA", (16, 16)); px = img.load()
    for y in range(16):
        for x in range(16):
            d = max(abs(x - 7.5), abs(y - 7.5))
            if d > 6.5:
                px[x, y] = C(rng.choice(["#6b5436", "#5d4830"]))
            else:
                px[x, y] = C("#b89a5e" if int(d) % 2 == 0 else "#a0844e")
    tiles.append(img)
    # 6 planks: 4 boards
    rng = random.Random(207)
    img = _px_tile(rng, ["#a98a56", "#9c7f4f", "#b59461"], [5, 3, 2])
    px = img.load()
    for y in (3, 7, 11, 15):
        for x in range(16):
            px[x, y] = C("#7a6238")
    for (jx, jy) in [(5, 0), (11, 4), (3, 8), (13, 12)]:
        for y in range(jy, jy + 4):
            px[jx, y] = C("#7a6238")
    tiles.append(img)
    # 7 leaves: dark green noise + holes
    rng = random.Random(208)
    img = _px_tile(rng, ["#3a6b2a", "#2f5c22", "#477d33", "#264d1c"], [4, 3, 2, 2])
    px = img.load()
    for _ in range(38):  # built-in leaf cutout (0.0.0.11)
        px[rng.randrange(16), rng.randrange(16)] = (24, 48, 18, 0)
    tiles.append(img)
    # 8 sand
    tiles.append(_px_tile(random.Random(209),
                          ["#dcd29e", "#d4c892", "#e6dcb0", "#cbbd84"], [5, 3, 2, 1]))
    # 9 glass: frame + streak
    img = Image.new("RGBA", (16, 16), (210, 240, 248, 0)); px = img.load()
    for i in range(16):
        px[i, 0] = px[i, 15] = px[0, i] = px[15, i] = C("#dff4fa")
    for (x, y) in [(3, 11), (4, 10), (5, 9), (6, 8), (10, 5), (11, 4)]:
        px[x, y] = (255, 255, 255, 190)
    tiles.append(img)
    # 10 brick
    rng = random.Random(210)
    img = _px_tile(rng, ["#b8a89c", "#ac9c90"], [3, 1]); px = img.load()
    for row in range(4):
        y0 = row * 4; off = -4 if row % 2 else 0
        for col in range(-1, 3):
            x0 = off + col * 8
            for y in range(y0, y0 + 3):
                for x in range(max(0, x0), min(16, x0 + 7)):
                    px[x, y] = C(rng.choice(["#96604e", "#8a5644", "#a26a54"]))
    tiles.append(img)
    # 11 cobblestone: cells
    rng = random.Random(211)
    img = _px_tile(rng, ["#5c5c5c", "#545454"], [3, 1]); px = img.load()
    cells = [(0, 0, 7, 5), (8, 0, 15, 4), (0, 6, 5, 11), (6, 5, 11, 10),
             (12, 5, 15, 11), (0, 12, 8, 15), (9, 11, 15, 15)]
    for (x0, y0, x1, y1) in cells:
        base = rng.choice(["#7d7d7d", "#858585", "#757575", "#8a8a84"])
        for y in range(y0 + 1, y1):
            for x in range(x0 + 1, x1):
                px[x, y] = C(base if rng.random() > 0.2 else "#6e6e6e")
        for x in range(x0 + 1, x1):
            px[x, y0 + 1] = C("#9a9a9a")
    tiles.append(img)
    # 12 bedrock
    rng = random.Random(212)
    img = _px_tile(rng, ["#3a3a3a", "#2e2e2e", "#484848", "#222222"], [3, 3, 2, 2])
    px = img.load()
    for _ in range(10):
        x, y = rng.randrange(13), rng.randrange(13)
        for dy in range(3):
            for dx in range(3):
                px[x + dx, y + dy] = C(rng.choice(["#555555", "#1c1c1c"]))
    tiles.append(img)
    # 13 glowstone
    rng = random.Random(213)
    img = _px_tile(rng, ["#c9963c", "#b9862f", "#dda94e", "#8a5f1e"], [4, 3, 2, 1])
    px = img.load()
    for _ in range(18):
        px[rng.randrange(16), rng.randrange(16)] = C("#ffe9a8")
    tiles.append(img)
    # 14 snow
    tiles.append(_px_tile(random.Random(214),
                          ["#f2fbfb", "#e8f4f4", "#ffffff"], [5, 3, 1]))
    # 15 gravel
    tiles.append(_px_tile(random.Random(215),
                          ["#8a7f7a", "#7a6f6a", "#998c84", "#6b5f58", "#a89a8c"],
                          [4, 3, 2, 1, 1]))
    # 16 crafting top: planks + grid
    img = tiles[6].copy(); px = img.load()
    for i in (2, 6, 10, 14):
        for j in range(2, 15):
            px[i, j] = C("#5d4830"); px[j, i] = C("#5d4830")
    tiles.append(img)
    # 17 crafting side: planks + dark band + tools hint
    img = tiles[6].copy(); px = img.load()
    for y in range(2, 6):
        for x in range(2, 14):
            px[x, y] = C("#6b5436" if y in (2, 5) else "#8a7a5a")
    for (x, y) in [(4, 10), (5, 11), (6, 12), (11, 10), (10, 11), (9, 12)]:
        px[x, y] = C("#4e3b26")
    tiles.append(img)
    # 18 snow side
    rng = random.Random(216)
    img = tiles[2].copy(); px = img.load()
    for x in range(16):
        depth = 4 + (1 if (x * 5) % 6 < 2 else 0)
        for y in range(depth):
            px[x, y] = C(rng.choice(["#f2fbfb", "#e8f4f4", "#ffffff"]))
    tiles.append(img)
    # 19 stone bricks
    rng = random.Random(217)
    img = _px_tile(rng, ["#6e6e6e", "#666666"], [3, 1]); px = img.load()
    for row in range(4):
        y0 = row * 4; off = -4 if row % 2 else 0
        for col in range(-1, 3):
            x0 = off + col * 8
            for y in range(y0, y0 + 3):
                for x in range(max(0, x0), min(16, x0 + 7)):
                    px[x, y] = C(rng.choice(["#7d7d7d", "#858585", "#757575"]))
    tiles.append(img)
    # 0.0.0.18 detail pass (education pack)
    rng = random.Random(301); px = tiles[0].load()
    for _ in range(46): px[rng.randrange(16), rng.randrange(16)] = C(rng.choice(["#4a7d38", "#86c96a"]))
    rng = random.Random(302); px = tiles[3].load()
    for _ in range(7):
        x, y = rng.randrange(12), rng.randrange(16)
        for i in range(4): px[min(15, x + i), y] = C("#5f5f5f")
    rng = random.Random(303); px = tiles[6].load()
    for _ in range(26):
        x, y = rng.randrange(13), rng.randrange(16)
        if y % 4 != 3: px[x, y] = C("#8a6f42"); px[x + 1, y] = C("#8a6f42")
    rng = random.Random(304); px = tiles[2].load()
    for _ in range(14): px[rng.randrange(16), rng.randrange(16)] = C("#b8a58c")
    rng = random.Random(305); px = tiles[7].load()
    for _ in range(24):
        x, y = rng.randrange(16), rng.randrange(16)
        if px[x, y][3]: px[x, y] = C("#5da244")
    return [t.resize((TILE, TILE), Image.NEAREST) for t in tiles]


def main_education():
    here = os.path.dirname(os.path.abspath(__file__))
    atlas = Image.new("RGBA", (TILE * 4, TILE * 5), (0, 0, 0, 0))
    for index, tile in enumerate(education_tiles()):
        atlas.paste(tile, ((index % 4) * TILE, (index // 4) * TILE))
    path = os.path.join(here, "atlas-education.png")
    atlas.save(path)
    print("wrote", path, atlas.size)


if __name__ == "__main__":
    main()
    main_education()
