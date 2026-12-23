"""Roofs: shingles by colour, flat town roofs behind a cornice, and what
stands on them. A chimney here is a chimney: brick, shouldered, with a pot."""

from __future__ import annotations

import random
from functools import partial

from .brush import INK, RGB, Art, hx, mix, polygon, ramp, sink
from .piece import Piece
from .plants import STONE, TERRACOTTA
from .street import CREAM, GLASS, IRON, SLATE, STEEL
from .walls import BOARDS, BRICK

SHINGLES: dict[str, tuple[RGB, ...]] = {
    "slate": ramp("#4a4753", "#5f5d69", "#726f7a", "#8d8991"),
    "umber": ramp("#4f403c", "#6a554d", "#7f685c", "#9c8371"),
    "rust": ramp("#6a3c37", "#8a5247", "#a06656", "#bd8570"),
    "moss": ramp("#465049", "#5b675b", "#707b6b", "#8e9682"),
}
TAR = ramp("#6b645f", "#857c74", "#968c82", "#aba093")
CORNICES: dict[str, tuple[RGB, ...]] = {
    "cream": CREAM,
    "copper": ramp("#4f756b", "#74998a", "#98b8a4", "#bfd3bd"),
    "brown": ramp("#4b3530", "#6b4d43", "#866558", "#a68472"),
}
SIDES = ("l", "m", "r")


def _shingle(r: tuple[RGB, ...], x: int, y: int) -> RGB:
    """Courses 4 deep, laid half and half, quiet enough to stand behind."""
    course = (y // 4) % 4
    shift = 4 if course % 2 else 0
    k = y % 4
    if k == 3:
        return mix(r[0], r[1], 0.4 if (x + shift) % 8 not in (0, 7) else 0.75)  # corners worn round
    if (x + shift) % 8 == 7 and k:
        return mix(r[0], r[1], 0.6)
    pick = random.Random(course * 13 + ((x + shift) // 8) % 2 * 5 + 1).random()
    tone = mix(r[1], r[2], 0.6 if pick > 0.62 else 0.0)
    return mix(tone, r[2], 0.55) if k == 0 else tone


def _rake(a: Art, side: str, y0: int = 0, y1: int = 15) -> None:
    """The white board that closes a gable end."""
    x = 0 if side == "l" else 15
    d = 1 if side == "l" else -1
    a.col(x, y0, y1, INK)
    a.col(x + d, y0, y1, CREAM[3 if side == "l" else 1])
    a.col(x + 2 * d, y0, y1, CREAM[2 if side == "l" else 0])


def pitched(colour: str, part: str, side: str) -> Art:
    """``ridge`` / ``slope`` / ``eave`` of a shingled roof."""
    r = SHINGLES[colour]
    a = Art(16, 16)
    for y in range(16):
        for x in range(16):
            a.dot(x, y, _shingle(r, x, y))
    if part == "ridge":
        a.row(0, 0, 15, INK)
        a.row(1, 0, 15, r[3])
        a.row(2, 0, 15, r[2])
        a.row(3, 0, 15, r[0])
        for x in (5, 13):
            a.col(x, 1, 2, r[1])
    if part == "eave":
        a.row(9, 0, 15, r[2])
        a.row(10, 0, 15, r[0])
        a.row(11, 0, 15, CREAM[3])
        a.row(12, 0, 15, CREAM[2])
        a.row(13, 0, 15, CREAM[1])
        a.row(14, 0, 15, CREAM[0])
        a.row(15, 0, 15, sink(CREAM[0], 0.75))
    if side in "lr":
        _rake(a, side, 1 if part == "ridge" else 0, 15 if part != "eave" else 14)
        if part == "ridge":
            a.dot(0 if side == "l" else 15, 0, INK)
    return a


def _under(colour: str, parts: tuple[str, ...], w: int) -> Art:
    a = Art(16 * w, 16 * len(parts))
    for j, part in enumerate(parts):
        for i in range(w):
            a.lay(pitched(colour, part, "m"), i * 16, j * 16)
    return a


def chimney(colour: str) -> Art:
    """The stack where it leaves the ridge, one tile above it and one in it."""
    a = Art(16, 32)
    a.lay(pitched(colour, "ridge", "m"), 0, 16)
    r = BRICK
    a.box(3, 6, 10, 20, r[1])
    a.col(3, 6, 25, r[2])
    a.col(4, 6, 25, r[2])
    a.box(11, 6, 2, 20, r[0])
    for y in range(9, 26, 3):
        a.row(y, 3, 12, mix(r[0], r[1], 0.4))
        for x in range(5 + (y % 2) * 2, 12, 4):
            a.col(x, y + 1, y + 2, mix(r[0], r[1], 0.4))
    a.box(2, 4, 12, 3, STONE[2])
    a.row(4, 2, 13, STONE[3])
    a.row(6, 2, 13, STONE[0])
    a.box(6, 0, 4, 4, TERRACOTTA[1])
    a.col(6, 0, 3, TERRACOTTA[2])
    a.row(0, 5, 10, TERRACOTTA[2])
    for y in range(32):  # flashing and outline, over the roof as well
        for x in (2, 13):
            if 7 <= y <= 25:
                a.dot(x, y, INK)
    a.row(26, 2, 13, INK)
    a.row(27, 3, 14, mix(SHINGLES[colour][0], INK, 0.3))
    a.outline()
    return a


def dormer(colour: str, last: str) -> Art:
    """An attic window under its own small gable, set in the slope."""
    a = _under(colour, ("slope", last), 2)
    r = SHINGLES[colour]
    a.where(polygon([(16, 1), (29, 12), (29, 15), (3, 15), (3, 12)]), lambda x, y: INK)
    a.where(polygon([(16, 2.6), (28, 13), (28, 14), (4, 14), (4, 13)]), lambda x, y: r[3] if x < 16 else r[2])
    a.where(polygon([(16, 6), (25, 14), (7, 14)]), lambda x, y: BOARDS["white"][2])
    a.box(7, 14, 18, 10, INK)
    a.box(8, 13, 16, 10, BOARDS["white"][2])
    a.col(8, 13, 22, BOARDS["white"][3])
    a.col(23, 13, 22, BOARDS["white"][0])
    a.box(12, 11, 8, 11, sink(BOARDS["white"][0], 0.5))
    a.box(13, 12, 6, 9, GLASS[1])
    a.row(16, 13, 18, BOARDS["white"][3])
    for i in range(3):
        a.dot(17 - i, 12 + i, GLASS[2])
    a.row(23, 7, 24, BOARDS["white"][0])
    a.row(24, 8, 25, mix(r[0], INK, 0.35))
    return a


def skylight(colour: str) -> Art:
    a = _under(colour, ("slope",), 1)
    a.box(3, 3, 10, 10, INK)
    a.box(4, 4, 8, 8, GLASS[1])
    a.row(4, 4, 11, STEEL[2])
    for i in range(4):
        a.dot(10 - i, 6 + i, GLASS[2])
        a.dot(9 - i, 6 + i, GLASS[2])
    return a


# -- flat roofs -----------------------------------------------------------------------------------


def flat(part: str, side: str) -> Art:
    """``back`` is the far parapet, ``field`` the tar and gravel."""
    a = Art(16, 16)
    for y in range(16):
        for x in range(16):
            n = random.Random((x % 16) * 71 + (y % 16) * 37 + 3).random()
            a.dot(x, y, TAR[1] if n < 0.10 else TAR[3] if n > 0.95 else TAR[2])
    if side == "m":
        a.col(15, 0, 15, TAR[1])
    if part == "back":
        a.row(0, 0, 15, INK)
        a.box(0, 1, 16, 2, STONE[3])
        a.row(3, 0, 15, STONE[1])
        a.row(4, 0, 15, TAR[0])
        a.row(5, 0, 15, TAR[1])
    if side in "lr":
        x, d = (0, 1) if side == "l" else (15, -1)
        y0 = 0 if part == "back" else -1
        a.col(x, y0 + 1, 15, INK)
        a.col(x + d, 1 if part == "back" else 0, 15, STONE[3])
        a.col(x + 2 * d, 1 if part == "back" else 0, 15, STONE[1])
        if side == "l":
            a.col(x + 3, 4 if part == "back" else 0, 15, TAR[0])
    return a


def cornice(style: str, side: str) -> Art:
    """The front of a flat roof: a cap, a row of brackets, a frieze."""
    r = CORNICES[style]
    a = Art(16, 16)
    a.row(0, 0, 15, INK)
    a.row(1, 0, 15, r[3])
    a.box(0, 2, 16, 2, r[2])
    a.row(4, 0, 15, r[0])
    a.box(0, 5, 16, 6, r[1])
    for x in (1, 5, 9, 13):  # brackets
        a.box(x, 5, 2, 5, r[2])
        a.col(x, 5, 9, r[3])
        a.dot(x + 1, 9, r[0])
        a.dot(x, 10, r[2])
    a.row(11, 0, 15, r[3])
    a.row(12, 0, 15, r[2])
    a.row(13, 0, 15, r[0])
    a.row(14, 0, 15, sink(r[0], 0.45))
    a.row(15, 0, 15, sink(r[0], 0.7))
    if side in "lr":
        a.col(0 if side == "l" else 15, 0, 15, INK)
        a.col(1 if side == "l" else 14, 1, 12, r[3 if side == "l" else 0])
    return a


def rooftop(thing: str) -> Art:
    """What a flat roof collects: ``unit``, ``vent``, ``hatch``, ``pots``."""
    a = Art(16, 16)
    a.lay(flat("field", "m"), 0, 0)
    a.col(15, 0, 15, TAR[2])
    if thing == "unit":
        a.box(1, 3, 13, 11, INK)
        a.slab(2, 4, 11, 9, STEEL)
        a.disc(7.5, 8.5, 3.4, 3.4, STEEL[0])
        a.line(5, 6, 9, 10, STEEL[2])
        a.line(9, 6, 5, 10, STEEL[2])
        a.row(14, 2, 14, TAR[0])
    elif thing == "vent":
        for x, y in ((3, 3), (9, 6)):
            a.box(x - 1, y - 1, 6, 8, INK)
            a.slab(x, y, 4, 6, STEEL)
            a.row(y - 1, x - 1, x + 4, INK)
            a.row(y, x - 1, x + 4, STEEL[3])
            a.row(y + 7, x, x + 5, TAR[0])
    elif thing == "hatch":
        a.box(2, 4, 12, 9, INK)
        a.slab(3, 5, 10, 7, SLATE)
        a.box(7, 10, 2, 1, STEEL[3])
        a.row(13, 3, 14, TAR[0])
    else:
        for x, y in ((2, 2), (9, 4), (4, 9)):
            a.box(x, y + 3, 4, 3, TERRACOTTA[1])
            a.row(y + 3, x, x + 3, TERRACOTTA[2])
            a.box(x, y, 4, 3, hx("#6a8f5c"))
            a.dot(x + 1, y, hx("#8fae6c"))
            a.dot(x + 3, y + 1, hx("#c98389"))
    return a


ROOFTOP = ("unit", "vent", "hatch", "pots")


def smokestack() -> Art:
    """A mill chimney, banded, taller than anything else in town."""
    a = Art(32, 112)
    r = BRICK
    for y in range(6, 112):
        half = 8 + 4 * (y / 112)
        x0, x1 = round(16 - half), round(16 + half) - 1
        for x in range(x0, x1 + 1):
            k = (x - x0) / (x1 - x0)
            c = r[2] if k < 0.22 else r[1] if k < 0.7 else r[0]
            if y % 4 == 3 or (x + (4 if (y // 4) % 2 else 0)) % 8 == 7:
                c = mix(c, r[0], 0.4)
            a.dot(x, y, c)
    for y, c in ((5, STONE[3]), (6, STONE[2]), (7, STONE[1]), (18, STONE[2]), (19, STONE[0])):
        a.row(y, 6, 25, c)
    a.box(9, 3, 14, 2, INK)
    for y in range(30, 100, 26):
        a.row(y, 7, 24, IRON[1])
    a.outline(skip="s")
    return a


def _set(rows: list[list[Art]]) -> Art:
    a = Art(16 * len(rows[0]), 16 * len(rows))
    for j, row in enumerate(rows):
        for i, tile in enumerate(row):
            a.lay(tile, i * 16, j * 16)
    return a


def pitched_set(colour: str) -> Art:
    return _set([[pitched(colour, part, side) for side in SIDES] for part in ("ridge", "slope", "eave")])


def flat_set() -> Art:
    return _set([[flat(part, side) for side in SIDES] for part in ("back", "field")])


def cornice_set(style: str) -> Art:
    return _set([[cornice(style, side) for side in SIDES]])


def _roof(name: str, paint, use: str) -> Piece:
    return Piece(name, paint, use, "roof")


PIECES = [
    *[_roof(f"roof_{c}", partial(pitched_set, c), "shingles: rows ridge, slope, eave; columns left, middle, right") for c in SHINGLES],
    *[_roof(f"chimney_{c}", partial(chimney, c), "brick stack; its lower tile replaces a middle ridge tile") for c in SHINGLES],
    *[_roof(f"dormer_{c}_{last}", partial(dormer, c, last), f"attic window, over a slope row and {'another' if last == 'slope' else 'the eave'}") for c in SHINGLES for last in ("slope", "eave")],
    *[_roof(f"skylight_{c}", partial(skylight, c), "a window in a slope") for c in SHINGLES],
    _roof("flat_roof", flat_set, "tar and gravel behind a parapet: rows back, field; columns left, middle, right"),
    *[Piece(f"cornice_{c}", partial(cornice_set, c), "front of a flat roof: left, middle, right", "wall") for c in CORNICES],
    *[_roof(f"rooftop_{t}", partial(rooftop, t), "on a flat roof, in place of a field tile") for t in ROOFTOP],
    Piece("smokestack", smokestack, "mill chimney; its foot sits on a roof or the ground", "roof"),
]
