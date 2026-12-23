"""What is underfoot: planks, platforms, pavers, steps, garden paths, long
grass, and the thin shade a building keeps at its feet. Quiet on purpose;
people stand on all of it.

``path`` and ``meadow`` are autotiles laid out like the ones in ``roads.py``,
but with soft edges: they have no kerb, and grass creeps over them."""

from __future__ import annotations

import random
from functools import partial

from .brush import INK, SHADE, Art, mix, ramp, sink
from .foliage import MEADOW
from .piece import flat
from .plants import STONE
from .street import MUSTARD

DECK = ramp("#7a5f49", "#a18466", "#b79b7b", "#cab293")
CONCRETE = ramp("#9a9284", "#b7ae9d", "#c6beac", "#d8d1c0")
PAVER = ramp("#8f6d5c", "#ad8a75", "#bb9a84", "#cbae98")
EARTH = ramp("#a38c69", "#c3ab84", "#cfb994", "#ddcaa8")
WATER = ramp("#5688a0", "#649ab0", "#7fb1c1", "#b9d8da")
BANK = ramp("#6f6a52", "#7d8f86", "#a59d80", "#c7bd9c")
#: The pieces of an autotile in the order they lie on its sheet, four to a
#: row: fills, corners and edges. ``INNER`` are fills with one corner cut,
#: for the inside of a bend; ``THIN`` is what a strip one tile wide needs
#: besides, both sides open, and its ends.
ORDER = ("0", "1", "2", "3", "nw", "n", "ne", "w", "e", "sw", "s", "se")
INNER = ("in_nw", "in_ne", "in_sw", "in_se")
THIN = ("ns", "we", "nwe", "swe", "nsw", "nse", "nswe")
#: How far grass creeps in from an open side, along sixteen texels.
CREEP = (2, 2, 3, 3, 2, 1, 2, 2, 3, 2, 1, 1, 2, 3, 3, 2)


def deck() -> Art:
    """Boards on joists, as a 3x3 set: rim, field and a face to the south."""
    a = Art(48, 48)
    for y in range(48):
        for x in range(48):
            board = y // 4
            shade = random.Random(board * 7 + 1).random()
            c = mix(DECK[1], DECK[2], 0.35 + 0.65 * shade)
            if y % 4 == 3:
                c = mix(DECK[0], DECK[1], 0.45)
            elif (x + (board % 3) * 11) % 32 == 6:
                c = DECK[1]
            a.dot(x, y, c)
    a.row(0, 0, 47, INK)
    a.row(1, 0, 47, DECK[3])
    a.col(0, 0, 47, INK)
    a.col(1, 1, 43, DECK[3])
    a.col(47, 0, 47, INK)
    a.col(46, 1, 43, DECK[0])
    a.row(42, 1, 46, DECK[3])
    a.box(1, 43, 46, 3, DECK[0])
    for x in range(6, 47, 8):
        a.col(x, 43, 45, sink(DECK[0], 0.5))
    a.row(46, 0, 47, INK)
    a.row(47, 0, 47, SHADE)
    return a


def platform() -> Art:
    """A station platform as a 3x3 set: slabs, a tactile strip, a drop."""
    a = Art(48, 48)
    for y in range(48):
        for x in range(48):
            n = random.Random((x % 16) * 53 + (y % 16) * 29).random()
            c = CONCRETE[1] if n < 0.05 else CONCRETE[3] if n > 0.96 else CONCRETE[2]
            if x % 16 == 15 or y % 16 == 15:
                c = CONCRETE[1]
            a.dot(x, y, c)
    a.row(0, 0, 47, INK)
    a.row(1, 0, 47, CONCRETE[3])
    a.col(0, 0, 47, INK)
    a.col(1, 1, 41, CONCRETE[3])
    a.col(47, 0, 47, INK)
    a.col(46, 1, 41, CONCRETE[0])
    a.box(1, 36, 46, 5, MUSTARD[1])
    a.row(36, 1, 46, MUSTARD[2])
    for x in range(3, 46, 4):  # studs you can feel through a shoe
        a.dot(x, 38, MUSTARD[2])
        a.dot(x, 39, MUSTARD[0])
    a.row(41, 1, 46, CONCRETE[3])
    a.box(1, 42, 46, 4, CONCRETE[0])
    a.row(46, 0, 47, INK)
    a.row(47, 0, 47, SHADE)
    return a


def pavers() -> Art:
    """Clay pavers for a square, as a 3x3 set with a stone border."""
    a = Art(48, 48)
    for y in range(48):
        for x in range(48):
            i, j = x // 4, y // 4
            upright = (i + j) % 4 < 2  # herringbone, two bricks to a turn
            pick = random.Random((i // (1 if upright else 2)) * 17 + (j // (2 if upright else 1)) * 5).random()
            c = mix(PAVER[1], PAVER[2], 0.3 + 0.7 * pick)
            if (upright and x % 4 == 3) or (not upright and y % 4 == 3):
                c = mix(PAVER[0], PAVER[1], 0.82)
            a.dot(x, y, c)
    for k, c in ((0, STONE[0]), (1, STONE[3]), (2, STONE[2]), (3, STONE[1])):
        a.row(k, k, 47 - k, c)
        a.row(47 - k, k, 47 - k, STONE[1] if k == 1 else c)
        a.col(k, k, 47 - k, c)
        a.col(47 - k, k, 47 - k, STONE[1] if k == 1 else c)
    return a


def autotile(draw, order: tuple[str, ...] = ORDER) -> Art:
    """Every piece of an autotile on one sheet, four to a row."""
    a = Art(64, (len(order) + 3) // 4 * 16)
    for i, piece in enumerate(order):
        a.lay(draw(piece), i % 4 * 16, i // 4 * 16)
    return a


def rim(piece: str, x: int, y: int, radius: float) -> float:
    """Texels between (x, y) and the nearest open side of a piece; below
    zero is outside. Outer corners are rounded; an ``in_*`` piece measures
    from the one corner it lacks."""
    cx, cy = x + 0.5, y + 0.5
    if piece.isdigit():
        return 99.0
    if piece.startswith("in_"):
        return max(cx if piece[4] == "w" else 16 - cx, cy if piece[3] == "n" else 16 - cy)
    gaps = {"n": cy, "s": 16 - cy, "w": cx, "e": 16 - cx}
    d = min(gaps[side] for side in piece)
    for dy in (gaps[side] for side in "ns" if side in piece):
        for dx in (gaps[side] for side in "we" if side in piece):
            if dx < radius and dy < radius:
                d = min(d, radius - ((radius - dx) ** 2 + (radius - dy) ** 2) ** 0.5)
    return d


def path(piece: str) -> Art:
    """Trodden earth and fine gravel, the way through a park."""
    a = Art(16, 16)
    rng = random.Random(60 + (*ORDER, *THIN).index(piece))
    for y in range(16):
        for x in range(16):
            d = rim(piece, x, y, 7) - CREEP[(x + y) % 16]
            if d >= 0:
                n = rng.random()
                a.dot(x, y, EARTH[0] if d < 1 else EARTH[1] if d < 2 or n < 0.10 else EARTH[3] if n > 0.93 else EARTH[2])
    for _ in range(3):  # a stone here and there
        x, y = rng.randrange(4, 11), rng.randrange(4, 11)
        if a.solid(x, y) and a.solid(x + 1, y + 1):
            a.dot(x, y, EARTH[3])
            a.dot(x + 1, y, EARTH[1])
            a.dot(x + 1, y + 1, EARTH[0])
    return a


def water(piece: str) -> Art:
    """A slow river: one blue, a few long ripples, and a bank of earth and
    pebbles where it meets the grass. The north bank throws a little shade."""
    a = Art(16, 16)
    rng = random.Random(120 + (*ORDER, *INNER).index(piece))
    for y in range(16):
        for x in range(16):
            d = rim(piece, x, y, 14)
            if d < 0:
                continue
            back = rim(piece, x, y - 4, 14) if "n" in piece.removeprefix("in_") else 9.0
            a.dot(x, y, WATER[0] if back < 2 and d >= 3 else WATER[1])
            if d < 1:
                a.dot(x, y, BANK[0])
            elif d < 2:
                a.dot(x, y, BANK[2] if (x * 5 + y * 3) % 7 else BANK[3])
            elif d < 3:
                a.dot(x, y, BANK[1] if (x + y) % 5 else WATER[0])
    if piece in ("0", "2"):  # half the fills are still
        x, y, w = rng.randrange(1, 6), rng.randrange(4, 12), 8 if piece == "0" else 4
        a.row(y, x, x + w - 1, WATER[2])
        a.row(y + 1, x + 2, x + w, WATER[0])
        a.row(y, x + w // 3, x + w // 3 + w // 4, WATER[3])
    return a


def meadow(piece: str) -> Art:
    """Grass left to grow, a shade lighter than the lawn."""
    a = Art(16, 16)
    rng = random.Random(90 + ORDER.index(piece))
    dark, blade, light = MEADOW["summer"]
    for y in range(16):
        for x in range(16):
            if rim(piece, x, y, 9) - CREEP[(x * 3 + y) % 16] * 1.6 >= 0:
                a.dot(x, y, blade)
    for _ in range(11):  # tufts, each a light tip over a dark root
        x, y = rng.randrange(1, 14), rng.randrange(0, 14)
        if a.solid(x, y + 1):
            a.dot(x, y, light)
            a.dot(x, y + 1, light)
            a.dot(x + 1, y + 1, light)
            a.dot(x + 1, y + 2 if y < 14 else 15, dark)
    return a


def steps() -> Art:
    """Two broad stone steps down from a door."""
    a = Art(32, 16)
    for i, (x, w) in enumerate(((3, 26), (1, 30))):
        y = i * 6
        a.box(x, y, w, 3, STONE[3])
        a.row(y + 2, x, x + w - 1, STONE[2])
        a.box(x, y + 3, w, 3, STONE[1])
        a.row(y + 5, x, x + w - 1, STONE[0])
    a.row(12, 1, 30, INK)
    a.col(0, 6, 12, INK)
    a.col(31, 6, 12, INK)
    a.col(2, 0, 5, INK)
    a.col(29, 0, 5, INK)
    a.row(13, 2, 31, SHADE)
    return a


def shade(part: str) -> Art:
    """The strip of shade at the foot of a wall. The light comes from the
    upper left, so it leans a little to the right."""
    a = Art(16, 16)
    if part == "south":
        a.box(0, 0, 16, 5, SHADE)
    elif part == "south_start":
        for y in range(5):
            a.row(y, y + 1, 15, SHADE)
    elif part == "corner":
        for y in range(5):
            a.row(y, 0, 5 - max(0, y - 3), SHADE)
    elif part == "east":
        a.box(0, 0, 6, 16, SHADE)
    else:  # the top of the east side
        for y in range(16):
            a.row(y, 0, min(5, y - 3), SHADE)
    return a


SHADES = ("south", "south_start", "corner", "east", "east_start")


PIECES = [
    flat("deck", deck, "timber deck: a 3x3 set with a rim and a face to the south; docks, porches, stages"),
    flat("platform", platform, "station platform: a 3x3 set, the tactile strip to the south"),
    flat("pavers", pavers, "clay pavers with a stone border: a 3x3 set; squares and terraces"),
    flat("path", partial(autotile, path), "earth and gravel: a 4x3 autotile sheet with soft edges"),
    flat("path_thin", partial(autotile, path, THIN), "the same where it is one tile wide"),
    flat("meadow", partial(autotile, meadow), "long grass: a 4x3 autotile sheet with soft edges"),
    flat("water", partial(autotile, water, (*ORDER, *INNER)), "river and lake, with its banks: a 4x4 autotile sheet"),
    flat("steps", steps, "two stone steps, below a door"),
    *[flat(f"shade_{p}", partial(shade, p), "shade at the foot of a wall") for p in SHADES],
]
