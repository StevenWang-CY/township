"""The small things on the District Atlas: a wood drawn as a dozen trees, a
hill as one brushstroke, a farm the size of a thumbnail. Same hand as the
kit, a quarter of the size, so that a town's real buildings stand tall on the
country round it.
"""

from __future__ import annotations

import math
import random
from functools import cache

from .kit.brush import INK, RGB, Art, ellipse, hx, mix, polygon
from .kit.foliage import LEAVES
from .kit.plants import TIMBER
from .kit.roofs import SHINGLES
from .kit.street import BRICKRED, CREAM, STEEL


@cache
def tree(kind: str, season: str, seed: int = 0) -> Art:
    """``round``, ``tall``, ``fir`` or ``fruit``, twelve to twenty texels high."""
    rng = random.Random(seed * 31 + len(kind))
    if kind == "fir":
        leaf = LEAVES["fir"][season]
        a = Art(13, 20)
        a.box(6, 15, 2, 4, TIMBER[0])
        for tier, (top, wide) in enumerate(((1, 3), (5, 4.4), (10, 5.6))):
            a.where(polygon([(6.8, top), (6.8 + wide, top + 7), (6.8 - wide, top + 7)]), lambda x, y, t=tier: leaf[1 if x > 8 else 2 if x > 5 or (x + y) % 3 else 3])
        a.outline(0.75)
        a.ground(3, 10, 19, rows=1)
        return a
    family = {"round": ("maple", "oak")[seed % 2], "tall": "birch", "fruit": "cherry"}[kind]
    leaf = LEAVES[family][season]
    w, h = {"round": (16, 18), "tall": (11, 19), "fruit": (12, 13)}[kind]
    a = Art(w, h)
    cx = w / 2
    a.box(int(cx) - 1, h - 6, 2, 5, TIMBER[0] if kind != "tall" else hx("#c4beb3"))
    rx, ry = w / 2 - 1.2, (h - 5) / 2 - 0.6
    for dx, dy, k in ((0, 0, 1.0), (-rx * 0.36, ry * 0.32, 0.66), (rx * 0.36, ry * 0.34, 0.66)):
        a.where(
            ellipse(cx + dx, ry + 1 + dy, rx * k, ry * k),
            lambda x, y: leaf[max(0, min(4, int(4.3 - 2.0 * (x / w) - 2.4 * (y / h) + rng.random() * 1.1)))],
        )
    a.outline(0.72)
    a.ground(int(cx) - 4, int(cx) + 4, h - 1, rows=1)
    return a


def hill(w: int, h: int, lawn: RGB, seed: int = 0) -> Art:
    """One old round hill, lit from the left, its foot lost in the grass."""
    rng = random.Random(seed)
    a = Art(w, h)
    lean = 0.44 + rng.random() * 0.12
    peak = w * lean
    light, base, shade, deep = mix(lawn, CREAM[3], 0.22), mix(lawn, hx("#7f9a62"), 0.30), mix(lawn, hx("#4d6b52"), 0.44), mix(lawn, hx("#3f5a4c"), 0.62)

    def top(x: float) -> float:
        u = (x - peak) / (peak if x < peak else w - peak)
        bump = 0.05 * math.sin(x * 0.12 + seed) + 0.02 * math.sin(x * 0.37 + seed * 2)
        return 1.5 + (h - 3) * (abs(u) ** 2.3 + bump * (1 - abs(u)))

    for x in range(w):
        y0 = top(x + 0.5)
        for y in range(max(0, round(y0)), h):
            u, v = (x - peak) / w, (y - y0) / h
            lit = 0.5 - 1.5 * u - 0.55 * v + 0.05 * math.sin(x * 0.6 + y * 0.35)
            c = light if lit > 0.72 else base if lit > 0.40 else shade if lit > 0.12 else deep
            thin = 1 - max(0.0, (y - h * 0.62) / (h * 0.38))  # it sinks into the lawn
            a.dot(x, y, (*c, 255) if thin >= 1 else (*c, max(0, round(255 * thin))))
        a.dot(x, round(y0) - 1, mix(deep, INK, 0.35) if abs(x - peak) < w * 0.43 else None)
    for _ in range(w // 9):  # strokes down the shaded side
        x = round(peak + rng.random() * (w - peak) * 0.75)
        y = round(top(x) + 3 + rng.random() * h * 0.3)
        for k in range(rng.randrange(3, 7)):
            if a.get(x + k // 2, y + k)[3] == 255:
                a.dot(x + k // 2, y + k, deep)
    return a


@cache
def farm(kind: int = 0) -> Art:
    """A house and its barn from three fields off."""
    a = Art(26, 16)
    for x0, w, h, wall, roof in ((2, 9, 6, CREAM, SHINGLES["slate"]), (13, 10, 7, BRICKRED, SHINGLES["umber"]))[:: 1 if kind % 2 == 0 else -1]:
        a.box(x0, 14 - h + 3, w, h - 3, wall[2] if wall is CREAM else wall[1])
        a.where(polygon([(x0 + w / 2, 14 - h - 3), (x0 + w + 0.8, 14 - h + 3), (x0 - 0.8, 14 - h + 3)]), lambda i, j, r=roof, x0=x0, w=w: r[3] if i < x0 + w / 2 else r[1])
        a.box(x0 + w // 2 - 1, 11, 2, 3, hx("#5b443b"))
    a.outline(0.72)
    a.ground(2, 23, 15, rows=1)
    return a


@cache
def chapel() -> Art:
    a = Art(14, 22)
    a.box(3, 13, 8, 7, CREAM[2])
    a.where(polygon([(7, 8), (12, 14), (2, 14)]), lambda x, y: SHINGLES["slate"][3] if x < 7 else SHINGLES["slate"][1])
    a.box(5, 7, 4, 6, CREAM[3])
    a.where(polygon([(7, 0), (9.6, 8), (4.4, 8)]), lambda x, y: SHINGLES["slate"][2])
    a.box(6, 16, 2, 4, BRICKRED[1])
    a.outline(0.72)
    a.ground(3, 11, 21, rows=1)
    return a


@cache
def train() -> Art:
    """Three coaches going home."""
    a = Art(46, 9)
    for i in range(3):
        x = 1 + i * 15
        a.box(x, 2, 13, 4, STEEL[2])
        a.row(2, x, x + 12, STEEL[3])
        a.row(4, x + 1, x + 11, hx("#34404b"))
        a.row(6, x, x + 12, hx("#41645a"))
        a.dot(x + 2, 7, INK)
        a.dot(x + 10, 7, INK)
    a.outline(0.7)
    return a


@cache
def boat() -> Art:
    a = Art(12, 13)
    a.where(polygon([(6, 1), (6, 8), (10.4, 8)]), lambda x, y: CREAM[3])
    a.where(polygon([(5, 2.4), (5, 8), (1.6, 8)]), lambda x, y: CREAM[1])
    a.where(polygon([(1, 9), (11, 9), (9, 12), (3, 12)]), lambda x, y: BRICKRED[1])
    a.outline(0.7)
    return a
