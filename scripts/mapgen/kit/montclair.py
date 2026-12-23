"""Montclair: the bandshell people have walked round for fifty years, a
bookshop's cart, a painter's easel."""

from __future__ import annotations

import math

from .brush import INK, Art, ellipse, hx, mix, polygon, ramp, sink
from .piece import Piece, flat, prop
from .plants import STONE, TIMBER
from .roofs import SHINGLES
from .street import BLUE, BRICKRED, CREAM, IRON, MUSTARD, PINE
from .walls import ASHLAR, BOARDS

BAND = ramp("#a9b5b0", "#cbd3c8", "#e2e6d9", "#f6f5ea")


def bandshell() -> Art:
    """A half dome of ribbed plaster on a stone stage, ten tiles by seven:
    each arch a little smaller than the one in front, so a trumpet carries
    to the elms."""
    a = Art(160, 112)
    cx = 80
    foot = 92
    # the shell from outside: a slate rim, then nested arches going back
    slate = SHINGLES["slate"]
    a.where(
        lambda x, y: y <= foot and ellipse(cx, foot, 73, 86)(x, y),
        lambda x, y: slate[3] if x < cx - 20 else slate[2] if x < cx + 30 else slate[1],
    )
    a.where(lambda x, y: y <= foot and ellipse(cx, foot, 69, 81)(x, y), lambda x, y: CREAM[3] if x < cx else CREAM[1])
    tones = (BAND[3], BAND[2], BAND[1], BAND[2], BAND[1], BAND[0])
    for i in range(6):
        rx, ry = 64 - i * 8, 75 - i * 10
        c = tones[i]
        # inside a dome the west is in shade and the east has the light
        a.where(
            lambda x, y, rx=rx, ry=ry: y <= foot and ellipse(cx, foot, rx, ry)(x, y),
            lambda x, y, c=c, rx=rx, i=i: mix(c, hx("#5d5a72"), 0.05 * i + 0.05 * min(3, max(0, round(1.5 - 2 * (x - cx) / rx)))),
        )
        a.where(  # the edge of each arch
            lambda x, y, rx=rx, ry=ry: y <= foot and ellipse(cx, foot, rx, ry)(x, y) and not ellipse(cx, foot, rx - 1.6, ry - 1.6)(x, y),
            lambda x, y, c=c, rx=rx: mix(c, INK, 0.28) if x < cx - rx * 0.4 else mix(c, INK, 0.14) if x < cx + rx * 0.2 else CREAM[3],
        )
    # the back wall, a door in it, two music stands somebody left
    a.where(lambda x, y: y <= foot and ellipse(cx, foot, 17, 26)(x, y), lambda x, y: hx("#6f7385"))
    a.box(74, 74, 12, 19, TIMBER[0])
    a.box(75, 75, 10, 18, TIMBER[1])
    a.dot(83, 84, MUSTARD[2])
    # the stage and its steps
    a.box(4, foot, 152, 5, TIMBER[2])
    a.row(foot, 4, 155, TIMBER[3])
    for x in range(8, 156, 9):
        a.col(x, foot + 1, foot + 4, TIMBER[1])
    a.box(4, foot + 5, 152, 13, ASHLAR[1])
    for x in range(4, 156):
        for y in range(foot + 5, foot + 18):
            if (y - foot - 5) % 7 == 6 or (x + (4 if (y - foot) // 7 % 2 else 0)) % 14 == 0:
                a.dot(x, y, ASHLAR[0])
            elif (y - foot - 5) % 7 == 0:
                a.dot(x, y, ASHLAR[2])
    for i in range(4):
        a.box(64 - i * 2, foot + 2 + i * 4, 32 + i * 4, 4, STONE[2])
        a.row(foot + 2 + i * 4, 64 - i * 2, 95 + i * 2, STONE[3])
        a.row(foot + 5 + i * 4, 64 - i * 2, 95 + i * 2, STONE[0])
    for x in (54, 104):
        a.col(x, 82, foot, IRON[1])
        a.line(x - 4, 80, x + 4, 78, IRON[2])
        a.line(x - 4, 81, x + 4, 79, CREAM[2])
        a.row(foot, x - 2, x + 2, IRON[1])
    a.outline(skip="s")
    for x in range(4, 156):
        if a.get(x, 110)[3] == 0:
            a.dot(x, 110, INK)
    return a


def gambrel(w: int = 7) -> Art:
    """The broken-backed gable of a Dutch Colonial, seven tiles by three:
    white boards under slate, three small windows and a fan."""
    wide = w * 16
    a = Art(wide, 48)
    r = SHINGLES["slate"]
    cx = wide / 2
    outer = [(cx - 22, 1), (cx + 22, 1), (wide - 11, 18), (wide - 1, 48), (1, 48), (11, 18)]
    a.where(polygon([(cx - 23, 0), (cx + 23, 0), (wide - 10, 17), (wide, 48), (0, 48), (10, 17)]), lambda x, y: INK)
    a.where(polygon(outer), lambda x, y: r[3] if x < cx - 24 else r[1] if x > cx + 24 else r[2])
    a.where(polygon([(cx - 20, 5), (cx + 20, 5), (wide - 15, 20), (wide - 6, 48), (6, 48), (15, 20)]), lambda x, y: CREAM[3] if x < cx else CREAM[1])
    b = BOARDS["white"]
    a.where(
        polygon([(cx - 18, 9), (cx + 18, 9), (wide - 19, 22), (wide - 11, 48), (11, 48), (19, 22)]),
        lambda x, y: b[1] if y % 4 == 3 else b[3] if y % 4 == 0 else b[2],
    )
    a.where(polygon([(cx - 18, 8), (cx + 18, 8), (cx + 20, 11), (cx - 20, 11)]), lambda x, y: hx("#6a5c68"))
    glass = (hx("#3b5e6d"), hx("#5f8d9a"), hx("#93bbbd"))
    a.where(lambda x, y: y < 21 and ellipse(cx, 21, 9, 7)(x, y), lambda x, y: b[3])
    a.where(lambda x, y: y < 20 and ellipse(cx, 20, 7, 5)(x, y), lambda x, y: glass[1] if (x - round(cx)) % 4 else b[2])
    for x0 in (round(cx) - 27, round(cx) - 5, round(cx) + 17):
        a.box(x0 - 2, 25, 14, 18, sink(b[0], 0.5))
        a.box(x0 - 1, 26, 12, 16, b[3])
        a.box(x0, 27, 10, 13, glass[1])
        a.row(27, x0, x0 + 9, glass[0])
        a.row(33, x0, x0 + 9, b[3])
        a.col(x0 + 4, 27, 39, b[3])
        for i in range(3):
            a.dot(x0 + 3 - i, 28 + i, glass[2])
            a.dot(x0 + 8 - i, 28 + i, glass[2])
        a.box(x0 - 2, 42, 14, 2, b[3])
        a.row(43, x0 - 2, x0 + 11, b[0])
    return a


def book_cart() -> Art:
    """A trolley of second-hand books, wheeled out when it is not raining."""
    a = Art(32, 32)
    for y, seed in ((12, 0), (20, 3)):
        a.box(5, y - 5, 22, 6, hx("#4a3a35"))
        tones = (BRICKRED[1], CREAM[1], PINE[2], MUSTARD[1], BLUE[2], BRICKRED[2], CREAM[2], BLUE[1], PINE[1], MUSTARD[2], CREAM[0])
        for i, x in enumerate(range(6, 26, 2)):
            tall = 4 + (i * 7 + seed) % 2
            c = tones[(i * 3 + seed) % len(tones)]
            a.box(x, y + 1 - tall, 2, tall, c)
            a.col(x + 1, y + 1 - tall, y, mix(c, INK, 0.25))
        a.box(4, y + 1, 24, 2, TIMBER[2])
        a.row(y + 1, 4, 27, TIMBER[3])
    for x in (4, 26):
        a.box(x, 5, 2, 21, TIMBER[1])
        a.col(x, 5, 25, TIMBER[3])
    for x in (7, 24):
        a.disc(x, 27, 2.4, 2.4, IRON[1])
        a.dot(x, 27, IRON[3])
    a.box(12, 2, 9, 5, CREAM[3])  # the price
    a.row(4, 14, 18, BRICKRED[1])
    a.outline()
    a.ground(6, 26, 30)
    return a


def easel() -> Art:
    """A canvas still wet: a street of houses, one of them missing."""
    a = Art(16, 32)
    a.line(8, 5, 3, 28, TIMBER[1])
    a.line(8, 5, 13, 28, TIMBER[1])
    a.line(8, 5, 8, 26, TIMBER[0])
    a.box(1, 8, 14, 12, TIMBER[3])
    a.box(2, 9, 12, 10, hx("#cfe0d8"))
    a.box(2, 15, 12, 4, hx("#c9a46c"))
    for x, c in ((2, BRICKRED[1]), (5, MUSTARD[1]), (11, BLUE[1])):
        a.box(x, 12, 3, 5, c)
        a.row(11, x, x + 2, mix(c, INK, 0.4))
    a.box(8, 15, 3, 2, hx("#8c7a66"))
    a.row(20, 1, 14, TIMBER[1])
    a.outline()
    a.ground(4, 12, 29)
    return a


def basin() -> Art:
    """A round pool let into the paving, with a jet: three tiles by two."""
    a = Art(48, 32)
    a.disc(24, 17, 21, 12, STONE[1])
    a.disc(24, 16, 21, 12, STONE[3])
    a.disc(24, 16.5, 18, 9.6, STONE[0])
    a.disc(24, 17, 17, 9, hx("#649ab0"))
    a.disc(22, 18, 12, 5, hx("#7fb1c1"))
    for k in range(5):
        x = 24 + round(9 * math.cos(k * 1.26))
        y = 17 + round(4 * math.sin(k * 1.26))
        a.row(y, x - 2, x + 2, hx("#b9d8da"))
    a.outline()
    return a


PIECES: list[Piece] = [
    Piece("bandshell", bandshell, "a park's bandshell; its three upper rows are roof", "roof"),
    Piece("gambrel_white_slate", gambrel, "a Dutch Colonial's whole gable: over a roof seven tiles wide and three deep", "roof"),
    prop("book_cart", book_cart, "outside a bookshop"),
    prop("easel", easel, "outside a gallery, or where somebody is painting"),
    flat("basin", basin, "a pool in a square, with a ``water-foam`` anchor at its middle"),
]
