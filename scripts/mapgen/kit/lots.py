"""What collects round the back and along the edges: skips, pallets, weeds,
a hoop on a pole, lights on a wire."""

from __future__ import annotations

import random

from .brush import INK, Art, hx, mix, polygon, ramp
from .foliage import LEAVES
from .piece import Piece, flat, post, prop
from .plants import STONE, TIMBER
from .street import BRICKRED, CREAM, IRON, MUSTARD, PINE, STEEL

ORANGE = ramp("#9a4f2f", "#c8743f", "#e09a62", "#f2c79a")


def dumpster() -> Art:
    """Green steel, two lids, one of them never shut."""
    a = Art(48, 32)
    r = PINE
    a.where(polygon([(3, 11), (45, 11), (43, 28), (5, 28)]), lambda x, y: r[1] if x < 40 else r[0])
    for x in (9, 18, 27, 36):
        a.col(x, 14, 27, r[0])
        a.col(x + 1, 14, 27, r[2])
    a.row(12, 4, 43, r[3])
    a.row(13, 4, 43, r[0])
    a.box(4, 7, 19, 4, IRON[1])
    a.row(7, 4, 22, IRON[3])
    a.where(polygon([(25, 8), (43, 3), (44, 6), (25, 11)]), lambda x, y: IRON[2] if y < 6 else IRON[1])
    a.box(27, 9, 5, 3, CREAM[2])  # a bag, a box
    a.box(33, 8, 7, 4, TIMBER[2])
    a.box(6, 28, 4, 2, IRON[0])
    a.box(37, 28, 4, 2, IRON[0])
    a.outline()
    a.ground(5, 42, 30)
    return a


def pallets() -> Art:
    a = Art(32, 16)
    for y in (3, 7, 11):
        a.row(y, 3, 28, TIMBER[3])
        a.row(y + 1, 3, 28, TIMBER[2])
        for x in (3, 14, 25):
            a.box(x, y + 2, 4, 2, TIMBER[0])
        for x in (7, 18):
            a.box(x, y + 2, 7, 2, INK)
    a.outline()
    a.ground(4, 28, 15, rows=1)
    return a


def hoop() -> Art:
    """A backboard on a pole, for a driveway or a court."""
    a = Art(32, 64)
    for y in range(18, 60):
        a.box(15, y, 2, 1, STEEL[1])
        a.dot(15, y, STEEL[3])
    a.box(12, 58, 8, 3, IRON[1])
    a.row(58, 12, 19, IRON[3])
    a.box(4, 3, 24, 16, STEEL[2])
    a.box(5, 4, 22, 14, CREAM[3])
    a.row(17, 5, 26, CREAM[1])
    for x0, y0, w, h in ((11, 8, 10, 8),):
        a.row(y0, x0, x0 + w - 1, BRICKRED[1])
        a.row(y0 + h - 1, x0, x0 + w - 1, BRICKRED[1])
        a.col(x0, y0, y0 + h - 1, BRICKRED[1])
        a.col(x0 + w - 1, y0, y0 + h - 1, BRICKRED[1])
    a.outline()
    a.row(19, 10, 21, ORANGE[1])
    a.row(18, 11, 20, ORANGE[2])
    for i in range(7):  # the net
        for x in range(11 + i // 3, 21 - i // 3):
            if (x + i) % 3 == 0 or (x - i) % 3 == 0:
                a.dot(x, 20 + i, (*CREAM[3], 220))
    a.ground(11, 20, 61)
    return a


def weeds(kind: int) -> Art:
    """What comes up where nobody sweeps. 0 and 1 lie in a crack; 2 stands."""
    a = Art(16, 16)
    leaf = LEAVES["birch"]["summer"]
    rng = random.Random(40 + kind)
    n = (4, 5, 9)[kind]
    for i in range(n):
        x0 = rng.randrange(3, 13)
        foot = rng.randrange(8, 15) if kind < 2 else 14
        tall = rng.randrange(2, 5) if kind < 2 else rng.randrange(5, 12)
        lean = rng.choice((-1, 0, 1)) * (1 + tall // 4)
        for k in range(tall):
            a.dot(round(x0 + lean * (k / tall) ** 2), foot - k, leaf[1 if k < tall * 0.35 else 2 if i % 2 else 3])
        if kind == 2 and i % 3 == 0:
            a.dot(x0 + lean, foot - tall, MUSTARD[3])
    if kind == 2:
        a.outline(0.55)
        a.ground(3, 12, 15, rows=1)
    return a


def bulbs() -> Art:
    """Lights on a wire, a tile of them, sagging between posts."""
    a = Art(16, 16)
    for x in range(16):
        y = 5 + round(2.2 * (1 - ((x - 7.5) / 7.5) ** 2))
        a.dot(x, y, IRON[1])
    for x in (1, 5, 9, 13):
        y = 6 + round(2.2 * (1 - ((x + 0.5 - 7.5) / 7.5) ** 2))
        a.dot(x, y, IRON[0])
        a.box(x, y + 1, 2, 2, hx("#f0d9a0"))
        a.dot(x, y + 1, hx("#fbf1cf"))
        a.dot(x, y + 3, mix(hx("#f0d9a0"), INK, 0.35))
    return a


def bulb_post() -> Art:
    a = Art(16, 48)
    a.box(7, 5, 2, 38, TIMBER[1])
    a.col(7, 5, 42, TIMBER[3])
    a.box(6, 4, 4, 2, IRON[1])
    a.box(4, 40, 8, 5, STONE[2])  # its foot in a tub
    a.row(40, 4, 11, STONE[3])
    a.row(44, 4, 11, STONE[0])
    a.outline()
    a.ground(4, 11, 46)
    return a


def cone() -> Art:
    a = Art(16, 16)
    a.where(polygon([(8, 2), (11.5, 13), (4.5, 13)]), lambda x, y: CREAM[3] if y in (6, 7) else ORANGE[2] if x < 8 else ORANGE[1])
    a.box(3, 12, 10, 2, ORANGE[1])
    a.row(13, 3, 12, ORANGE[0])
    a.outline()
    a.ground(4, 12, 15, rows=1)
    return a


def drum() -> Art:
    """An orange barrel: works ahead, some year."""
    a = Art(16, 32)
    for y in range(9, 29):
        band = (y - 9) // 4 % 2
        for x in range(3, 13):
            k = (x - 3) / 9
            c = (CREAM if band else ORANGE)
            a.dot(x, y, c[3] if k < 0.25 else c[2] if k < 0.7 else c[1])
    a.row(9, 4, 11, ORANGE[3])
    a.row(28, 3, 12, ORANGE[0])
    a.box(6, 6, 4, 3, MUSTARD[2])
    a.dot(6, 6, MUSTARD[3])
    a.outline()
    a.ground(3, 13, 30)
    return a


def barrier() -> Art:
    """A length of concrete barrier, two tiles; lay several end to end."""
    a = Art(32, 16)
    for y in range(2, 14):
        deep = 0 if y < 8 else 1
        a.row(y, 0, 31, STONE[3] if y == 2 else STONE[2] if y < 8 else STONE[1])
        if y == 8:
            a.row(y, 0, 31, STONE[3])
        del deep
    a.row(13, 0, 31, STONE[0])
    a.col(0, 2, 13, STONE[0])
    a.col(31, 2, 13, STONE[0])
    for x in (6, 14, 22):  # reflectors
        a.box(x, 5, 3, 2, ORANGE[1])
    a.row(1, 0, 31, INK)
    a.row(14, 0, 31, INK)
    a.row(15, 0, 31, (*hx("#34283a"), 78))
    return a


PIECES: list[Piece] = [
    prop("dumpster", dumpster, "behind shops, never beside a door"),
    prop("pallets", pallets, "in a yard or by a loading bay"),
    post("hoop", hoop, "a basketball hoop, four tiles tall, by a drive or on a court"),
    flat("weeds_a", lambda: weeds(0), "in the cracks of a car park"),
    flat("weeds_b", lambda: weeds(1), "in the cracks of a car park"),
    prop("weeds", lambda: weeds(2), "along a chain-link fence, by the rails"),
    Piece("bulbs", bulbs, "lights on a wire over people's heads, one tile to repeat", "roof"),
    post("bulb_post", bulb_post, "at either end of a string of ``bulbs``"),
    prop("cone", cone, "round a hole in the road"),
    prop("drum", drum, "roadworks that have been there a while"),
    prop("barrier", barrier, "concrete barrier, two tiles, end to end"),
]
