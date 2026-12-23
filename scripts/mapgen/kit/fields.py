"""Fields: turned earth and wheat, a pitch and its lines, a playground, and
what stands about in them.

``soil``, ``wheat`` and ``chalk`` are 3x3 sets to stretch with
``MapCanvas.panel``. Wheat is sown in the autumn, so it is a green lawn in
April, gold in July and stubble after.
"""

from __future__ import annotations

import random

from .brush import INK, SHADE, Art, hx, polygon, ramp
from .foliage import LEAVES
from .ground import CREEP
from .piece import Piece, Seat, flat, post, prop
from .plants import TERRACOTTA, TIMBER
from .street import BLUE, BRICKRED, CREAM, IRON, MUSTARD, PINE, STEEL
from .yard import SAND, STRAW

SOIL = ramp("#5b4639", "#77604c", "#8b725b", "#a1886d")
CHALK = hx("#eee9da")


def soil() -> Art:
    """Ploughed ground: a ridge and a furrow every eight texels."""
    a = Art(48, 48)
    rng = random.Random(12)
    for y in range(48):
        for x in range(48):
            edge = min(x, 47 - x, y, 47 - y) - CREEP[(x + y) % 16]
            if edge < 0:
                continue
            k = y % 8
            c = SOIL[0] if k in (6, 7) else SOIL[3] if k == 1 else SOIL[1] if k == 5 or rng.random() < 0.14 else SOIL[2]
            a.dot(x, y, SOIL[0] if edge < 1 else c)
    return a


def wheat() -> Art:
    """Standing wheat, knee high, with its cut face to the south."""
    a = Art(48, 48)
    ear = LEAVES["wheat"]["summer"]
    rng = random.Random(31)
    for y in range(3, 47):
        for x in range(2, 46):
            a.dot(x, y, ear[2])
    for y in range(4, 38, 4):  # ears in rows, leaning with the wind
        for x in range(2, 46, 3):
            dx = (y // 4) % 2 + rng.randrange(2)
            for dy, c in ((0, ear[4]), (1, ear[3]), (2, ear[3]), (3, ear[1])):
                if 2 <= x + dx < 46:
                    a.dot(x + dx, y + dy, c)
    for x in range(2, 46):  # the stalks
        for y in range(38, 47):
            a.dot(x, y, ear[1] if x % 3 == 0 else ear[2] if x % 3 == 1 else ear[0])
        a.dot(x, 38, ear[3])
    for x in range(2, 46):  # an uneven top
        if x % 3 != 1:
            a.dot(x, 3, (0, 0, 0, 0))
    a.outline()
    a.ground(2, 46, 47, rows=1)
    return a


def chalk() -> Art:
    """The touchlines of a pitch: a white line just inside the rim."""
    a = Art(48, 48)
    for i in range(3, 45):
        for x, y in ((i, 3), (i, 44), (3, i), (44, i)):
            a.dot(x, y, (*CHALK, 215 if (i * 7) % 11 else 120))
    return a


def halfway() -> Art:
    """One tile of a chalk line across a pitch."""
    a = Art(16, 16)
    for x in range(16):
        a.dot(x, 8, (*CHALK, 215 if (x * 7) % 11 else 120))
    return a


def base() -> Art:
    """A base, or home plate from far enough off."""
    a = Art(16, 16)
    a.box(5, 5, 6, 5, CHALK)
    a.row(9, 5, 10, hx("#c9c2b0"))
    a.row(10, 5, 11, SHADE)
    return a


# -- pitches and playgrounds ---------------------------------------------------------------


def swings() -> Art:
    """Two swings under an A-frame, one still moving."""
    a = Art(48, 48)
    for x0, x1 in ((9, 4), (9, 12), (38, 35), (38, 43)):
        a.line(x0, 5, x1, 43, BRICKRED[1])
        a.line(x0 + 1, 5, x1 + 1, 43, BRICKRED[0])
    a.box(8, 4, 32, 2, BRICKRED[2])
    a.row(6, 8, 39, BRICKRED[0])
    for x, dx in ((17, 0), (28, 2)):
        a.box(x + dx - 1, 32, 8, 2, MUSTARD[1])
        a.row(32, x + dx - 1, x + dx + 6, MUSTARD[2])
    a.outline()
    for x, dx in ((17, 0), (28, 2)):  # chains are too thin to outline
        a.line(x, 8, x + dx, 30, IRON[1])
        a.line(x + 5, 8, x + 5 + dx, 30, IRON[1])
    a.ground(4, 44, 44, rows=2)
    return a


def slide() -> Art:
    a = Art(48, 48)
    a.box(6, 10, 2, 33, BLUE[1])
    a.box(14, 10, 2, 33, BLUE[0])
    for y in range(16, 42, 5):
        a.row(y, 8, 13, BLUE[2])
    a.row(9, 5, 17, BLUE[3])
    a.box(5, 17, 13, 2, BLUE[2])
    a.where(polygon([(17, 16), (22, 16), (40, 40), (45, 40), (45, 43), (36, 43), (17, 21)]), lambda x, y: MUSTARD[2] if (x - 17) * 1.32 - (y - 16) > 2 else MUSTARD[1])
    a.line(17, 14, 38, 40, MUSTARD[3])
    a.box(30, 33, 2, 10, BLUE[0])
    a.outline()
    a.ground(5, 44, 44, rows=2)
    return a


def goal() -> Art:
    """A small-sided football goal, net and all."""
    a = Art(48, 32)
    for y in range(6, 28):
        for x in range(4, 44):
            if (x + y) % 5 == 0 or (x - y) % 5 == 0:
                a.dot(x, y, (*CREAM[2], 150))
    a.box(3, 4, 42, 2, CREAM[3])
    a.box(3, 4, 2, 25, CREAM[3])
    a.box(43, 4, 2, 25, CREAM[1])
    a.row(5, 5, 42, CREAM[1])
    a.outline()
    a.ground(3, 45, 30, rows=1)
    return a


def backstop() -> Art:
    """Chain link behind home plate, taller than the batter."""
    a = Art(64, 48)
    for y in range(4, 42):
        for x in range(4, 60):
            if (x + y) % 4 == 0 or (x - y) % 4 == 0:
                a.dot(x, y, (*STEEL[2], 165))
    for x in (2, 20, 42, 60):
        a.col(x, 3, 43, STEEL[2])
        a.col(x + 1, 3, 43, STEEL[0])
    a.row(3, 2, 61, STEEL[3])
    a.row(4, 2, 61, STEEL[0])
    a.slab(3, 36, 58, 6, PINE)
    a.outline()
    a.ground(2, 61, 45, rows=1)
    return a


def bleachers() -> Art:
    """Three rows of planks for the parents."""
    a = Art(64, 32)
    for i, y in enumerate((5, 12, 19)):
        a.box(3, y, 58, 3, TIMBER[2])
        a.row(y, 3, 60, TIMBER[3])
        a.row(y + 2, 3, 60, TIMBER[1])
        a.box(3, y + 3, 58, 3, INK if i < 2 else TIMBER[0])
    for x in (6, 24, 42, 57):
        a.line(x, 6, x, 28, STEEL[1])
        a.col(x + 1, 6, 28, STEEL[0])
    a.outline()
    a.ground(4, 60, 29)
    return a


# -- the farm ------------------------------------------------------------------------------


def hay_round() -> Art:
    """A round bale on its side."""
    a = Art(32, 32)
    a.box(9, 7, 17, 21, STRAW[1])
    for y in range(7, 28, 2):
        a.row(y, 9, 25, STRAW[2 if y < 16 else 1])
        a.row(y + 1, 9, 25, STRAW[1 if y < 20 else 0])
    a.disc(9.5, 17.5, 6.5, 10.5, STRAW[2])
    for r, c in ((5, STRAW[1]), (3.6, STRAW[3]), (2.2, STRAW[1])):
        a.disc(9.5, 17.5, r * 0.95, r * 1.6, c)
    a.disc(9.5, 17.5, 1, 1.5, STRAW[0])
    a.where(lambda x, y: ((x - 25.5) / 2.6) ** 2 + ((y - 17.5) / 10.5) ** 2 <= 1 and x > 25, lambda x, y: STRAW[1] if y < 16 else STRAW[0])
    a.outline()
    a.ground(6, 27, 29)
    return a


def hay_bales() -> Art:
    """Square bales, two and one."""
    a = Art(32, 32)
    for x, y in ((2, 18), (16, 18), (9, 8)):
        a.slab(x, y, 14, 10, STRAW)
        a.col(x + 4, y, y + 9, STRAW[0])
        a.col(x + 9, y, y + 9, STRAW[0])
        for i in range(5):
            a.dot(x + 2 + i * 2, y + 3 + (i % 3) * 2, STRAW[3])
    a.outline()
    a.ground(2, 30, 29)
    return a


def scarecrow() -> Art:
    a = Art(32, 48)
    a.box(15, 12, 2, 32, TIMBER[1])
    a.box(5, 18, 22, 2, TIMBER[2])
    a.box(10, 17, 12, 13, BRICKRED[1])
    a.box(5, 17, 6, 5, BRICKRED[1])
    a.box(21, 17, 6, 5, BRICKRED[0])
    for x in range(10, 22, 3):
        a.col(x, 17, 29, BRICKRED[2])
    a.row(22, 10, 21, BRICKRED[2])
    a.row(26, 10, 21, BRICKRED[2])
    a.row(30, 11, 20, STRAW[2])
    a.row(31, 12, 19, STRAW[1])
    a.box(3, 18, 2, 3, STRAW[2])
    a.box(27, 18, 2, 3, STRAW[2])
    a.ball(16, 12, 4.5, 4.5, (SAND[0], SAND[1], SAND[2]))
    a.dot(14, 12, INK)
    a.dot(17, 12, INK)
    a.row(8, 8, 23, STRAW[1])
    a.box(12, 4, 8, 4, STRAW[2])
    a.row(7, 12, 19, TERRACOTTA[1])
    a.outline()
    a.ground(12, 19, 45)
    return a


PIECES: list[Piece] = [
    flat("soil", soil, "ploughed ground: a 3x3 set"),
    Piece("wheat", wheat, "a field of wheat, knee high: a 3x3 set; green in spring, gold in summer", "flat"),
    flat("chalk", chalk, "a pitch's touchlines: a 3x3 set, open inside"),
    flat("chalk_half", halfway, "the halfway line, one tile"),
    flat("base", base, "a base on a diamond"),
    prop("swings", swings, "playground", solid=(4, 26, 40, 17)),
    prop("slide", slide, "playground", solid=(4, 26, 41, 17)),
    prop("goal", goal, "small-sided football goal", solid=(3, 18, 42, 11)),
    prop("backstop", backstop, "chain link behind home plate", solid=(2, 32, 60, 12)),
    prop("bleachers", bleachers, "beside a pitch", solid=(3, 6, 58, 23), seats=(Seat(16, 32, "down"), Seat(33, 32, "down"), Seat(50, 32, "down"))),
    prop("hay_round", hay_round, "round bale; fields"),
    prop("hay_bales", hay_bales, "square bales; barns, the fair"),
    post("scarecrow", scarecrow, "middle of a crop"),
]
