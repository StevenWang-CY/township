"""Randolph: what is left of the farm, and what people mow."""

from __future__ import annotations

import random

from .brush import INK, Art, ellipse, hx, mix, polygon, ramp
from .piece import Piece, post, prop
from .plants import TIMBER
from .street import BRICKRED, CREAM, IRON, MUSTARD, PINE, STEEL

CHESTNUT = ramp("#5d3a2c", "#84543c", "#a4704f", "#c4946d")
CONCRETE = ramp("#8d877f", "#aba498", "#c4bdae", "#dcd5c5")


def horse(grazing: bool = True) -> Art:
    """A chestnut mare with a white blaze, head in the grass or over the
    rail. Three tiles by three."""
    a = Art(48, 48)
    r = CHESTNUT
    a.ball(26, 24, 13, 7.5, r)
    a.where(ellipse(15.5, 23.5, 6, 6.5), lambda x, y: r[2] if y < 23 else r[1])
    for x, lean in ((13, 0), (18, 1), (32, 0), (36, 1)):  # legs, the far pair darker
        c = r[1] if lean == 0 else r[0]
        a.box(x, 28, 3, 13, c)
        a.box(x, 40, 3, 3, INK)
        if lean == 0:
            a.col(x, 28, 39, r[2])
            a.box(x, 37, 3, 2, CREAM[2])
    a.where(polygon([(37, 18), (43, 22), (42, 33), (39, 34), (39, 24)]), lambda x, y: r[0] if x < 41 else INK)  # tail
    if grazing:
        a.where(polygon([(11, 18), (17, 18), (12, 32), (5, 34)]), lambda x, y: r[2] if x < 11 else r[1])
        a.where(polygon([(4, 30), (11, 31), (8, 40), (3, 40)]), lambda x, y: r[2] if x < 6 else r[1])
        a.line(6, 32, 5, 38, CREAM[3])
        a.box(3, 39, 4, 2, r[0])
        a.line(14, 17, 9, 30, r[0])
        a.line(15, 17, 10, 30, INK)
        a.box(9, 28, 2, 3, r[1])
    else:
        a.where(polygon([(12, 22), (20, 20), (14, 6), (7, 8)]), lambda x, y: r[2] if x < 13 else r[1])
        a.where(polygon([(12, 5), (13, 11), (3, 17), (1, 13)]), lambda x, y: r[2] if y < 11 else r[1])
        a.line(9, 8, 3, 14, CREAM[3])
        a.line(13, 5, 19, 19, r[0])
        a.line(14, 5, 20, 19, INK)
        a.box(11, 2, 2, 4, r[1])
        a.dot(8, 9, INK)
        a.dot(2, 15, INK)
    a.outline()
    a.ground(12, 40, 43)
    return a


def silo() -> Art:
    """Concrete staves in iron hoops under a tin dome; three tiles by eight."""
    a = Art(48, 128)
    r = CONCRETE
    for y in range(22, 126):
        for x in range(5, 43):
            k = (x - 5) / 37
            c = r[3] if k < 0.14 else r[2] if k < 0.52 else r[1] if k < 0.86 else r[0]
            if (y - 22) % 9 == 8:
                c = mix(c, IRON[1], 0.55)
            elif (x + (y // 9) * 5) % 10 == 0:
                c = mix(c, r[0], 0.3)
            a.dot(x, y, c)
    a.where(lambda x, y: y <= 23 and ellipse(24, 23, 20, 20)(x, y), lambda x, y: STEEL[3] if x + y * 0.6 < 22 else STEEL[2] if x < 28 else STEEL[1] if x < 37 else STEEL[0])
    for x in (14, 24, 34):
        a.line(24, 4, x, 22, STEEL[1])
    a.row(23, 4, 43, IRON[1])
    a.row(24, 4, 43, r[0])
    a.box(21, 2, 6, 3, STEEL[1])
    a.box(34, 26, 6, 98, IRON[1])  # the chute
    a.box(35, 26, 4, 98, IRON[2])
    for y in range(28, 122, 4):
        a.row(y, 35, 38, IRON[0])
    a.outline(skip="s")
    a.row(126, 5, 42, INK)
    a.row(127, 6, 42, (*hx("#34283a"), 78))
    return a


def mower() -> Art:
    """A ride-on, green once, left where the stripe ended."""
    a = Art(32, 32)
    r = PINE
    a.box(3, 20, 24, 5, IRON[1])
    a.row(20, 3, 26, IRON[2])
    a.where(polygon([(3, 14), (13, 13), (14, 21), (3, 21)]), lambda x, y: r[2] if y < 16 else r[1])
    a.box(4, 16, 3, 3, hx("#f5e3b0"))
    a.box(17, 11, 8, 3, MUSTARD[1])
    a.box(23, 5, 3, 9, MUSTARD[1])
    a.col(23, 5, 13, MUSTARD[2])
    a.box(16, 14, 11, 6, r[1])
    a.row(14, 16, 26, r[3])
    a.line(14, 13, 12, 8, IRON[1])
    a.row(8, 10, 14, IRON[0])
    for cx, cy, w in ((8, 25, 3.2), (22, 24, 4.6)):
        a.disc(cx, cy, w, w, INK)
        a.disc(cx, cy, w - 1.6, w - 1.6, MUSTARD[2])
        a.dot(int(cx), int(cy), INK)
    a.outline()
    a.ground(5, 27, 29)
    return a


def dugout() -> Art:
    """A tin roof over a bench, with the bats in the rack. Five by three."""
    a = Art(80, 48)
    a.box(4, 16, 72, 26, hx("#5b554f"))
    for y in range(18, 42, 5):
        a.row(y, 4, 75, hx("#4c4742"))
    a.box(7, 32, 60, 3, TIMBER[2])
    a.row(32, 7, 66, TIMBER[3])
    for x in range(10, 66, 12):
        a.box(x, 35, 2, 6, TIMBER[0])
    for i, x in enumerate((69, 71, 73)):
        a.col(x, 22, 36, TIMBER[3 if i % 2 else 2])
    for x in (14, 30, 52):  # caps and gloves left behind
        a.box(x, 29, 5, 3, (BRICKRED, PINE, MUSTARD)[x % 3][1])
    a.where(polygon([(4, 4), (76, 4), (79, 15), (1, 15)]), lambda x, y: PINE[2] if x % 6 < 2 else PINE[1])
    a.row(4, 4, 75, PINE[3])
    a.row(15, 1, 78, CREAM[1])
    a.row(16, 1, 78, INK)
    for x in (4, 38, 74):
        a.box(x, 16, 2, 27, STEEL[1])
    a.row(43, 4, 75, INK)
    a.outline(skip="s")
    a.ground(4, 76, 44)
    return a


def footbridge() -> Art:
    """Planks over a creek, with a handrail either side: five tiles by
    three. People cross on its middle row."""
    a = Art(80, 48)
    rng = random.Random(3)
    for x in range(0, 80):
        dip = round(2.4 * (1 - ((x - 39.5) / 40) ** 2))
        c = TIMBER[2] if (x // 5) % 3 else mix(TIMBER[2], TIMBER[1], 0.45)
        for y in range(16 - dip, 37 - dip):
            a.dot(x, y, TIMBER[0] if x % 5 == 4 else TIMBER[3] if y == 16 - dip else c if rng.random() > 0.05 else TIMBER[1])
        for y in range(37 - dip, 40 - dip):
            a.dot(x, y, TIMBER[0])
        a.dot(x, 40 - dip, INK)
        a.dot(x, 15 - dip, INK)
        for y0 in (5, 28):  # the rails, far and near
            a.dot(x, y0 - dip, TIMBER[3])
            a.dot(x, y0 + 1 - dip, TIMBER[1])
            a.dot(x, y0 + 5 - dip, TIMBER[2])
            a.dot(x, y0 - 1 - dip, INK)
    for x in (1, 20, 39, 58, 76):
        dip = round(2.4 * (1 - ((x - 39.5) / 40) ** 2))
        for y0 in (3, 26):
            a.box(x, y0 - dip, 3, 13, TIMBER[1])
            a.col(x, y0 - dip, y0 + 12 - dip, TIMBER[3])
            a.row(y0 - 1 - dip, x, x + 2, INK)
    return a


def trail_sign() -> Art:
    a = Art(16, 32)
    a.box(7, 6, 3, 23, TIMBER[1])
    a.col(7, 6, 28, TIMBER[3])
    a.where(polygon([(1, 8), (12, 8), (15, 11), (12, 14), (1, 14)]), lambda x, y: TIMBER[2])
    a.row(8, 1, 12, TIMBER[3])
    for x, y in ((4, 11), (6, 10), (6, 12), (8, 11)):  # a leaf, or a paw
        a.dot(x, y, CREAM[3])
    a.outline()
    a.ground(5, 11, 30, rows=1)
    return a


PIECES: list[Piece] = [
    prop("horse_a", lambda: horse(True), "in a paddock, grazing"),
    prop("horse_b", lambda: horse(False), "in a paddock, at the rail"),
    Piece("silo", silo, "beside a barn, whole; its five upper rows are roof", "roof"),
    prop("mower", mower, "on a lawn half done"),
    prop("dugout", dugout, "along the baseline"),
    Piece("footbridge", footbridge, "a creek crossing; walk over its middle", "flat"),
    post("trail_sign", trail_sign, "where a path goes into the woods"),
]
