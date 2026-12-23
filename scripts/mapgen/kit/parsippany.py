"""Parsippany: the boathouse, the geese, the temple's gate, a cricket ground."""

from __future__ import annotations

import math

from .brush import INK, RGB, Art, ellipse, hx, mix, polygon, ramp
from .piece import Piece, prop
from .plants import TIMBER
from .roofs import SHINGLES
from .street import BLUE, BRICKRED, CREAM, GLASS, IRON, MUSTARD, PINE, STEEL
from .walls import BOARDS

FEATHER = ramp("#5c5049", "#83746a", "#ab9c8d", "#d3c8b8")
SANDSTONE = ramp("#a07a5a", "#c9a27c", "#dfbf99", "#f1dcbb")
MARIGOLD = ramp("#b9672b", "#dd9440", "#f0bd66")


def boathouse() -> Art:
    """Green shingles over white boards: canoes behind the wide door on the
    left, coffee from the hatch on the right. Nine tiles by six."""
    a = Art(144, 96)
    r, b = SHINGLES["moss"], BOARDS["white"]

    def shingle(x: int, y: int) -> RGB:
        if y < 8:
            return r[3]
        if y % 4 == 3 or (x + (y // 4 % 2) * 4) % 8 == 7:
            return mix(r[0], r[1], 0.5)
        return r[2] if (x // 8 + y // 4 * 3) % 5 == 0 else r[1]

    a.where(polygon([(16, 6), (128, 6), (143, 38), (1, 38)]), shingle)
    a.row(38, 1, 142, CREAM[3])
    a.row(39, 1, 142, CREAM[1])
    a.row(40, 1, 142, hx("#4a3a4a"))
    a.where(polygon([(40, 0), (62, 22), (62, 36), (18, 36), (18, 22)]), lambda x, y: r[3] if x < 40 else r[1])  # the boat door's gable
    a.where(polygon([(40, 4), (59, 23), (59, 38), (21, 38), (21, 23)]), lambda x, y: b[1] if y % 4 == 3 else b[2])
    a.where(ellipse(40, 21, 6, 6), lambda x, y: BLUE[0])
    a.where(ellipse(40, 21, 4.6, 4.6), lambda x, y: GLASS[1] if x + y < 60 else GLASS[2])
    for y in range(41, 95):
        for x in range(6, 138):
            a.dot(x, y, mix(b[0], b[1], 0.55) if y % 4 == 3 else b[3] if y % 4 == 0 else b[2])
    a.box(6, 41, 132, 3, mix(b[1], hx("#4a3a4a"), 0.3))
    for x in (6, 136):
        a.col(x, 41, 94, b[3] if x == 6 else b[0])
    a.box(20, 46, 41, 49, PINE[0])  # the wide door, folded back on canoes
    a.box(23, 49, 35, 46, hx("#34404b"))
    for k, y in enumerate((56, 67, 78)):
        c = (BRICKRED, PINE, MUSTARD)[k]
        a.where(polygon([(24, y), (28, y + 5), (53, y + 5), (57, y)]), lambda i, j, c=c, y=y: c[2] if j < y + 2 else c[1])
        a.row(y + 6, 23, 57, TIMBER[1])
    a.box(23, 88, 35, 7, hx("#4c4a4c"))
    for x in (12, 63):
        a.box(x, 50, 6, 43, PINE[1])
        for y in range(54, 92, 9):
            a.row(y, x, x + 5, PINE[0])
        a.col(x, 50, 92, PINE[2])
    a.box(78, 54, 34, 20, PINE[0])  # the hatch
    a.box(80, 56, 30, 16, hx("#3c4a55"))
    a.box(80, 56, 30, 5, hx("#34404b"))
    for x in (85, 95, 105):
        a.box(x - 1, 61, 3, 2, hx("#efd9a4"))
        a.col(x, 56, 60, IRON[2])
    a.box(83, 65, 8, 7, STEEL[1])  # an urn, cups
    a.row(65, 83, 90, STEEL[3])
    for x in (95, 99, 103):
        a.box(x, 69, 3, 3, CREAM[3])
    a.panes.append([(80, 56, 30, 16)])
    a.box(75, 74, 40, 4, TIMBER[2])
    a.row(74, 75, 114, TIMBER[3])
    a.row(77, 75, 114, TIMBER[0])
    for x in range(76, 114):  # its awning
        for y in range(46, 54):
            a.dot(x, y, (CREAM[3] if (x - 76) // 5 % 2 else PINE[2]) if y < 52 else (CREAM[1] if (x - 76) // 5 % 2 else PINE[1]))
    a.row(45, 76, 113, INK)
    a.box(119, 57, 13, 38, PINE[0])  # a door
    a.box(120, 58, 11, 37, PINE[1])
    a.box(122, 61, 7, 11, GLASS[1])
    a.dot(127, 62, GLASS[2])
    a.dot(126, 63, GLASS[2])
    a.dot(129, 77, MUSTARD[2])
    a.panes.append([(122, 61, 7, 11)])
    a.row(94, 6, 137, INK)
    a.outline(skip="s")
    a.row(95, 5, 138, INK)
    return a


def goose(kind: int) -> Art:
    """A Canada goose: ``0`` head up and looking at you, ``1`` at the grass."""
    a = Art(16, 16)
    r = FEATHER
    a.ball(8.5, 9, 4.6, 3.2, (r[0], r[1], r[2]))
    a.where(polygon([(12, 7), (15, 7), (12.5, 10)]), lambda x, y: r[0])
    a.row(11, 6, 11, CREAM[2])
    if kind == 0:
        a.box(4, 3, 2, 6, INK)
        a.box(3, 2, 3, 2, INK)
        a.dot(2, 3, INK)
        a.dot(4, 3, CREAM[3])
        a.dot(4, 4, CREAM[3])
    else:
        a.line(5, 8, 2, 12, INK)
        a.line(4, 8, 1, 12, INK)
        a.box(1, 12, 2, 2, INK)
        a.dot(2, 12, CREAM[3])
    a.dot(7, 13, IRON[0])
    a.dot(10, 13, IRON[0])
    a.dot(7, 12, IRON[0])
    a.dot(10, 12, IRON[0])
    a.outline(0.75)
    a.ground(5, 12, 14, rows=1)
    return a


def swan_boat() -> Art:
    """A pedal boat somebody ordered from a catalogue in 1987."""
    a = Art(48, 32)
    w = (hx("#b9bdc0"), hx("#dcdcd6"), hx("#f0ede4"), hx("#fdfaf2"))
    a.where(ellipse(26, 21, 19, 8), lambda x, y: w[3] if y < 17 else w[2] if y < 22 else w[1] if y < 26 else w[0])
    a.box(17, 12, 18, 8, BLUE[1])
    a.row(12, 17, 34, BLUE[2])
    a.box(19, 13, 6, 6, BRICKRED[1])
    a.box(27, 13, 6, 6, BRICKRED[1])
    a.where(polygon([(38, 14), (47, 8), (44, 22), (36, 22)]), lambda x, y: w[2] if y < 15 else w[1])
    for i in range(12):  # the neck
        x = 9 - round(3 * math.sin(i / 11 * 3.1))
        a.box(x, 5 + i, 4, 1, w[3] if i % 3 else w[2])
    a.box(6, 3, 7, 5, w[3])
    a.box(3, 5, 4, 2, MARIGOLD[1])
    a.dot(8, 5, INK)
    a.dot(6, 4, INK)
    a.outline()
    for x in range(8, 46):
        if a.get(x, 30)[3] == 0 and 10 < x < 43:
            a.dot(x, 30, (*hx("#3e6474"), 120))
    return a


def torana() -> Art:
    """The gate to the temple's garden: two carved posts and a curved lintel
    hung with marigolds. Six tiles by five; people walk through."""
    a = Art(96, 80)
    r = SANDSTONE
    for x0 in (6, 78):
        a.box(x0, 22, 12, 52, r[2])
        a.box(x0, 22, 3, 52, r[3])
        a.box(x0 + 9, 22, 3, 52, r[1])
        for y in range(26, 72, 8):
            a.row(y, x0, x0 + 11, r[0])
            a.row(y + 1, x0, x0 + 11, r[3])
            a.disc(x0 + 6, y + 5, 2, 2, r[1])
        a.box(x0 - 2, 72, 16, 6, r[1])
        a.row(72, x0 - 2, x0 + 13, r[3])
        a.row(77, x0 - 2, x0 + 13, r[0])
        a.box(x0 - 1, 18, 14, 4, r[3])
        a.row(21, x0 - 1, x0 + 12, r[0])
    for y0, x0, x1, bow in ((12, 0, 95, 5), (2, 14, 81, 4)):  # two lintels, bowed
        for x in range(x0, x1 + 1):
            u = (x - (x0 + x1) / 2) / ((x1 - x0) / 2)
            y = y0 + round(bow * u * u)
            for k in range(6):
                a.dot(x, y + k, r[3] if k == 0 else r[2] if k < 4 else r[1] if k == 4 else r[0])
            if x % 6 == 3:
                a.dot(x, y + 2, r[0])
                a.dot(x + 1, y + 2, r[0])
    a.where(polygon([(48, -5), (55, 3), (41, 3)]), lambda x, y: MUSTARD[2])
    for x0, x1 in ((18, 48), (48, 78)):  # garlands
        for x in range(x0, x1 + 1):
            u = (x - x0) / (x1 - x0)
            y = 19 + round(9 * math.sin(math.pi * u))
            c = MARIGOLD[2] if x % 3 == 0 else MARIGOLD[1] if x % 3 == 1 else MARIGOLD[0]
            a.dot(x, y, c)
            a.dot(x, y + 1, mix(c, MARIGOLD[0], 0.4))
    for x in (20, 48, 76):
        for y in range(20, 29):
            a.dot(x, y, MARIGOLD[1] if y % 2 else MARIGOLD[2])
            a.dot(x - 1, y, MARIGOLD[0] if y % 2 else MARIGOLD[1])
    a.outline()
    a.ground(6, 18, 78)
    a.ground(78, 90, 78)
    return a


def garland() -> Art:
    """One tile of marigolds on a string, for over a shop door."""
    a = Art(16, 16)
    for x in range(16):
        y = 1 + round(4 * math.sin(math.pi * (x + 0.5) / 16))
        c = MARIGOLD[(x * 5) % 3]
        a.dot(x, y, c)
        a.dot(x, y + 1, mix(c, MARIGOLD[0], 0.4))
    for x in (0, 15):
        for y in range(2, 8):
            a.dot(x, y, MARIGOLD[1] if y % 2 else MARIGOLD[2])
        a.dot(x, 8, PINE[2])
    return a


def wicket() -> Art:
    a = Art(16, 16)
    for x in (5, 8, 11):
        a.col(x, 4, 13, TIMBER[3])
        a.col(x + 1, 4, 13, TIMBER[1])
    a.row(3, 5, 11, TIMBER[2])
    a.outline()
    a.ground(4, 12, 15, rows=1)
    return a


def scoreboard() -> Art:
    """The cricket score, in tin numbers on hooks: three tiles by three."""
    a = Art(48, 48)
    for x in (8, 38):
        a.box(x, 26, 3, 18, TIMBER[1])
        a.col(x, 26, 43, TIMBER[2])
    a.box(2, 4, 44, 25, PINE[0])
    a.box(3, 5, 42, 23, PINE[1])
    a.row(5, 3, 44, PINE[2])
    a.where(polygon([(0, 7), (24, 3), (48, 7), (48, 4), (24, 0), (0, 4)]), lambda x, y: SHINGLES["slate"][1])
    digits = {
        "1": ["01", "11", "01", "01", "01"], "7": ["11", "01", "01", "01", "01"],
        "4": ["101", "101", "111", "001", "001"], "6": ["111", "100", "111", "101", "111"],
    }
    for text, x, y in (("146", 7, 8), ("7", 34, 8), ("41", 18, 19)):
        for ch in text:
            a.box(x - 1, y - 1, 6, 8, SHINGLES["slate"][0])
            for j, line in enumerate(digits[ch]):
                for i, on in enumerate(line):
                    if on == "1":
                        a.dot(x + i, y + j, CREAM[3])
            x += 7
    a.outline()
    a.ground(8, 40, 45)
    return a


def lily_pads() -> Art:
    a = Art(32, 16)
    for x, y, r in ((6, 6, 4), (15, 10, 5), (24, 5, 4), (28, 12, 3)):
        a.disc(x, y, r, r * 0.6, hx("#4f7d57"))
        a.disc(x - 0.5, y - 0.4, r - 1, r * 0.6 - 0.7, hx("#6f9c68"))
        a.line(x, y, x + r, y - 1, hx("#3f6b4d"))
    for x, y in ((15, 9), (24, 4)):
        a.disc(x, y, 1.6, 1.4, hx("#f3dfe0"))
        a.dot(x, y, MUSTARD[2])
    return a


PIECES: list[Piece] = [
    Piece("boathouse", boathouse, "canoes and coffee, whole; its two upper rows are roof", "roof"),
    prop("goose_a", lambda: goose(0), "by any water in the suburbs"),
    prop("goose_b", lambda: goose(1), "by any water in the suburbs"),
    prop("swan_boat", swan_boat, "at a dock, afloat", solid=None),
    prop("torana", torana, "a temple garden's gate, over its path; only its posts are solid", solid=None),
    Piece("garland", garland, "marigolds over a shop front, one tile to repeat", "mount"),
    prop("wicket", wicket, "either end of a cricket pitch"),
    prop("scoreboard", scoreboard, "beside a cricket ground"),
    Piece("lily_pads", lily_pads, "afloat on still water", "flat"),
]
