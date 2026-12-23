"""The pieces that make one building the one people give directions by."""

from __future__ import annotations

import math
from collections.abc import Callable
from functools import partial

from .brush import INK, Art, arched, ellipse, hx, mix, polygon, ramp, sink
from .piece import Piece
from .plants import STONE
from .roofs import CORNICES, SHINGLES, _shingle
from .street import BLUE, BRICKRED, CREAM, GLASS, IRON, MUSTARD, PINE, SLATE, STEEL
from .walls import ASHLAR, BOARDS, BRASS, DOORS, _face

COPPER = CORNICES["copper"]
GOLD = ramp("#94702f", "#c9a04c", "#e4c57c", "#f6e7b4")
MARBLE = ramp("#b5aca0", "#d8d0c2", "#ebe4d7", "#faf6ec")


# -- church ----------------------------------------------------------------------------------


def _lancet_glass(a: Art, x: int, y: int, w: int, h: int) -> None:
    """Stained glass in a pointed frame."""
    cx = x + w / 2
    tones = (BLUE[2], MUSTARD[1], BRICKRED[1], PINE[2], GLASS[1])

    def inside(px: float, py: float) -> bool:
        reach = w / 2 if py > y + w * 0.8 else w / 2 * math.sqrt(max(0.0, (py - y) / (w * 0.8)))
        return abs(px - cx) <= reach and y <= py <= y + h

    a.where(lambda px, py: inside(px, py), lambda i, j: tones[((i - x) // 2 + (j - y) // 3 * 2) % 5])
    for j in range(y, y + h, 3):
        for i in range(x, x + w):
            if inside(i + 0.5, j + 0.5):
                a.dot(i, j, mix(INK, GLASS[0], 0.35))


def lancet(material: str, low: bool) -> Art:
    from .walls import _patch

    a = _patch(material, ("mid", "base") if low else ("top", "mid"), 1)
    frame = polygon([(8, 0), (13.4, 7), (13.4, 27), (2.6, 27), (2.6, 7)])
    a.where(frame, lambda x, y: sink(ASHLAR[0], 0.35))
    a.where(polygon([(8, 1.6), (12.4, 7.4), (12.4, 26), (3.6, 26), (3.6, 7.4)]), lambda x, y: BOARDS["white"][2])
    _lancet_glass(a, 5, 4, 6, 21)
    a.box(2, 26, 12, 2, ASHLAR[3])
    a.row(28, 2, 13, ASHLAR[0])
    a.panes.append([(5, 6, 6, 19)])
    return a


def steeple(material: str) -> Art:
    """A church's tower from its door to its cross, 11 tiles tall. The five
    lowest rows are solid wall; the spire above them stands against the sky."""
    a = Art(32, 176)
    r = BOARDS["white"] if material == "white" else ASHLAR
    cap = SHINGLES["slate"]
    for y in range(96, 176):  # the shaft
        for x in range(32):
            a.dot(x, y, _face(material, x, y))
    a.box(0, 170, 32, 5, STONE[1])
    a.row(170, 0, 31, STONE[3])
    a.row(175, 0, 31, INK)
    for x, c in ((0, INK), (1, r[3]), (2, r[2]), (29, r[1]), (30, r[0]), (31, INK)):
        a.col(x, 96, 174, c)
    a.box(0, 92, 32, 5, r[2])  # a moulding, then the belfry
    a.row(92, 0, 31, r[3])
    a.row(96, 0, 31, r[0])
    for y in range(64, 92):
        for x in range(2, 30):
            a.dot(x, y, _face(material, x, y))
    a.col(2, 64, 91, r[3])
    a.col(29, 64, 91, r[0])
    for x0 in (5, 18):  # louvres
        a.where(arched(x0 + 4.5, 73, 4.5, 4.5, 88), lambda x, y: SLATE[2] if y % 3 == 0 else SLATE[0])
    a.box(0, 60, 32, 4, r[2])
    a.row(60, 0, 31, r[3])
    a.row(63, 0, 31, r[0])
    spire = polygon([(16, 13), (30, 60), (2, 60)])
    a.where(spire, lambda x, y: mix(_shingle(cap, x, y), cap[3], 0.35) if x < 16 else _shingle(cap, x, y))
    for y in range(16, 60):
        a.dot(16, y, mix(cap[0], cap[1], 0.4))
    a.box(15, 1, 2, 13, GOLD[1])  # the cross
    a.col(15, 1, 13, GOLD[2])
    a.box(12, 4, 8, 2, GOLD[1])
    a.row(4, 12, 19, GOLD[2])
    a.disc(16, 109, 6.5, 6.5, sink(r[0], 0.4))  # a rose window over the door
    a.disc(16, 109, 5.5, 5.5, r[3])
    for k, c in enumerate((BLUE[2], BRICKRED[1], MUSTARD[1], PINE[2], BLUE[2], BRICKRED[1], MUSTARD[1], PINE[2])):
        x, y = 16 + math.cos(k * math.pi / 4) * 3, 109 + math.sin(k * math.pi / 4) * 3
        a.box(int(x), int(y), 2, 2, c)
    a.box(15, 108, 2, 2, GOLD[2])
    a.panes.append([(12, 105, 8, 8)])
    a.where(arched(16, 150, 10, 13, 175), lambda x, y: sink(r[0], 0.4))
    a.where(arched(16, 150, 9, 12, 175), lambda x, y: r[3] if x < 16 else r[1])
    wood = DOORS["red"] if material == "white" else DOORS["oak"]
    a.where(arched(16, 150, 7, 10, 175), lambda x, y: wood[1] if x % 4 else wood[0])
    a.col(15, 141, 174, INK)
    a.col(16, 141, 174, wood[2])
    a.row(152, 9, 22, wood[0])
    a.row(166, 9, 22, wood[0])
    for x in (13, 18):
        a.box(x, 158, 1, 3, BRASS)
    a.box(4, 174, 24, 2, STONE[3])
    a.outline(skip="s")
    return a


# -- town hall, library, museum ---------------------------------------------------------------------


def portico() -> Art:
    """Four columns and a pediment, six tiles wide, five high. It hangs on
    the middle of a stone or brick wall with the door inside it."""
    a = Art(96, 80)
    m = MARBLE
    a.where(polygon([(48, 0), (95, 21), (95, 24), (1, 24), (1, 21)]), lambda x, y: sink(m[0], 0.5))
    a.where(polygon([(48, 1.5), (92, 21), (92, 23), (4, 23), (4, 21)]), lambda x, y: m[3] if x < 48 else m[2])
    a.where(polygon([(48, 6), (82, 21), (14, 21)]), lambda x, y: m[1])
    a.disc(48, 15.5, 5, 4.5, m[0])
    a.disc(48, 15, 4, 3.6, GOLD[1])
    a.dot(47, 14, GOLD[3])
    a.box(2, 23, 92, 9, m[2])
    a.row(23, 2, 93, m[3])
    a.row(27, 2, 93, m[1])
    a.row(31, 2, 93, m[0])
    a.row(32, 3, 92, INK)
    for x in range(8, 92, 6):  # dentils
        a.box(x, 28, 3, 2, m[3])
    for x in (4, 24, 63, 83):
        a.box(x, 33, 9, 3, m[3])
        a.row(35, x, x + 8, m[0])
        a.box(x + 1, 36, 7, 34, m[2])
        a.col(x + 1, 36, 69, m[3])
        a.col(x + 2, 36, 69, m[3])
        a.col(x + 4, 37, 69, m[1])
        a.col(x + 6, 36, 69, m[1])
        a.col(x + 7, 36, 69, m[0])
        a.box(x, 69, 9, 3, m[3])
        a.row(71, x, x + 8, m[0])
        a.col(x + 9, 33, 71, (*hx("#34283a"), 90))
    for i, (x, y) in enumerate(((2, 72), (0, 76))):
        a.box(x, y, 96 - 2 * x, 3, m[3 if i == 0 else 2])
        a.row(y + 3, x, 95 - x, m[0])
    return a


def cupola() -> Art:
    """A white lantern with a copper dome and a weathervane. Its foot sits
    on a ridge, two tiles wide, four high."""
    a = Art(32, 64)
    w = BOARDS["white"]
    a.box(4, 52, 24, 12, w[2])
    a.row(52, 4, 27, w[3])
    a.row(63, 4, 27, w[0])
    a.col(27, 52, 63, w[0])
    a.box(6, 36, 20, 16, w[2])
    a.col(6, 36, 51, w[3])
    a.col(25, 36, 51, w[0])
    for x0 in (8, 17):
        a.where(arched(x0 + 3.5, 41, 3.5, 3.5, 50), lambda x, y: SLATE[0] if y % 3 else SLATE[2])
    a.box(4, 33, 24, 3, w[3])
    a.row(35, 4, 27, w[0])
    a.where(lambda x, y: ellipse(16, 33, 11, 14)(x, y) and y < 33, lambda x, y: COPPER[3] if x + y * 0.4 < 21 else COPPER[2] if x < 19 else COPPER[1])
    a.box(15, 13, 2, 7, GOLD[1])
    a.box(14, 16, 4, 2, GOLD[2])
    vane = (  # an arrow with a barbed tail, so nobody takes it for a cross
        "x..x.........",
        "xx..x....xx..",
        ".xxxxxxxxxxx.",
        "xx..x....xx..",
        "x..x.........",
    )
    a.letters(vane, {"x": GOLD[1]}, 9, 9)
    a.row(11, 12, 20, GOLD[2])
    a.outline(skip="s")
    return a


def clock_gable() -> Art:
    """A shaped parapet with the station clock, to stand on a cornice."""
    a = Art(48, 32)
    m = ASHLAR

    def shape(g: float) -> Callable[[float, float], bool]:
        """A round head between two steps, ``g`` texels in from its edge."""
        head = arched(24, 17, 13 - g, 15 - g, 32)
        return lambda x, y: head(x, y) or (abs(x - 24) <= 22 - g and y >= 20 + g) or (abs(x - 24) <= 18 - g and y >= 16 + g)

    a.where(shape(0), lambda x, y: m[3])
    a.where(shape(2), lambda x, y: BRICKRED[1] if (y % 4 != 3 and (x + (4 if (y // 4) % 2 else 0)) % 8 != 7) else BRICKRED[0])
    a.disc(24, 16, 9.5, 9.5, m[1])
    a.disc(24, 16, 8, 8, CREAM[3])
    for x, y in ((24, 9), (24, 22), (17, 16), (30, 16)):
        a.dot(x, y, INK)
    a.line(24, 16, 24, 11, INK)
    a.line(24, 16, 28, 18, INK)
    a.box(23, 0, 2, 3, m[3])
    a.outline(skip="s")
    a.panes.append([(17, 10, 14, 12)])
    return a


def canopy() -> Art:
    """An iron and glass canopy along a platform wall: left, middle, right."""
    a = Art(48, 16)
    for x in range(48):
        for y in range(2, 9):
            pane = x % 8 != 7
            a.dot(x, y, (GLASS[3] if y < 4 else GLASS[2]) if pane else PINE[1])
    a.row(1, 0, 47, PINE[2])
    a.row(9, 0, 47, PINE[2])
    a.row(10, 0, 47, PINE[1])
    for x in range(48):  # a pierced valance
        a.dot(x, 11, PINE[1])
        if x % 4 != 1:
            a.dot(x, 12, PINE[1])
        if x % 4 == 3:
            a.dot(x, 13, PINE[0])
    a.row(0, 0, 47, INK)
    a.col(0, 0, 12, INK)
    a.col(47, 0, 12, INK)
    return a


# -- the temple -----------------------------------------------------------------------------------------


def _shikhara(a: Art, cx: float, top: int, foot: int, half: float) -> None:
    """A curving tower in stepped courses under a ribbed stone and a gold pot."""
    m = MARBLE
    for y in range(top + 10, foot + 1):
        t = (y - top - 10) / (foot - top - 10)
        wide = half * (0.34 + 0.66 * t ** 0.62)
        course = (y - top) % 6
        for x in range(a.w):
            u = (x + 0.5 - cx) / wide
            if abs(u) > 1:
                continue
            rib = abs((u * 3.5) % 1 - 0.5) < 0.14
            c = m[0] if course == 5 else m[1] if rib or u > 0.55 else m[3] if u < -0.35 or course == 0 else m[2]
            a.dot(x, y, c)
    a.disc(cx, top + 8, half * 0.42, 3, m[2])
    a.row(top + 8, round(cx - half * 0.42), round(cx + half * 0.42) - 1, m[0])
    a.disc(cx, top + 4.5, 2.4, 2.4, GOLD[2])
    a.box(round(cx) - 1, top, 2, 3, GOLD[1])


def temple() -> Art:
    """The mandir: three towers over a carved hall, steps to an open arch.
    Eight tiles wide, ten high; the lower five rows are wall."""
    a = Art(128, 160)
    m = MARBLE
    _shikhara(a, 27, 46, 98, 17)
    _shikhara(a, 101, 46, 98, 17)
    _shikhara(a, 64, 4, 98, 27)
    a.box(2, 88, 124, 5, m[3])
    a.row(92, 2, 125, m[0])
    a.box(5, 93, 118, 60, m[2])
    for y in range(93, 153):
        if y % 12 in (10, 11):
            a.row(y, 5, 122, m[1] if y % 12 == 10 else m[3])
    for x in range(8, 122, 6):  # a frieze of little arches
        a.box(x, 96, 4, 5, m[1])
        a.dot(x, 96, m[2])
        a.dot(x + 3, 96, m[2])
    for x in (6, 26, 38, 84, 96, 116):  # carved piers
        a.box(x, 104, 6, 49, m[3])
        a.col(x + 5, 104, 152, m[0])
        for y in range(108, 150, 8):
            a.row(y, x + 1, x + 4, m[1])
            a.dot(x + 2, y + 2, m[0])
        a.box(x - 1, 102, 8, 3, m[3])
        a.row(104, x - 1, x + 6, m[0])
    for x0 in (14, 104):  # two pierced windows
        a.where(arched(x0 + 5, 120, 5, 7, 142), lambda x, y: sink(m[0], 0.4))
        a.where(arched(x0 + 5, 120, 4, 6, 142), lambda x, y: GLASS[1] if (x + y) % 3 else m[2])
        a.panes.append([(x0 + 1, 116, 8, 25)])
    a.where(arched(64, 124, 18, 18, 154), lambda x, y: sink(m[0], 0.3))
    a.where(arched(64, 124, 17, 17, 154), lambda x, y: m[3])
    doorway = arched(64, 124, 13, 13, 154)
    a.where(doorway, lambda x, y: hx("#6d4634") if y < 130 else hx("#8a5a3f"))
    a.where(lambda x, y: doorway(x, y) and abs(x - 64) < 9 and y > 122, lambda x, y: hx("#c58a4d"))
    a.panes.append([(55, 122, 18, 31)])
    for i in range(9):  # marigolds over the arch
        t = math.pi * (0.12 + 0.76 * i / 8)
        x, y = 64 - math.cos(t) * 14.5, 126 - math.sin(t) * 14.5
        a.box(int(x), int(y), 2, 2, MUSTARD[2] if i % 2 else hx("#d28d53"))
    for i, (x, y) in enumerate(((36, 150), (32, 154))):
        a.box(x, y, 128 - 2 * x, 4, m[3 if i == 0 else 2])
        a.row(y + 3, x, 127 - x, m[0])
    a.box(5, 153, 27, 5, STONE[1])
    a.box(96, 153, 27, 5, STONE[1])
    a.row(153, 5, 31, STONE[3])
    a.row(153, 96, 122, STONE[3])
    a.row(158, 5, 122, INK)
    a.col(5, 93, 157, INK)
    a.col(122, 93, 157, INK)
    a.outline(skip="s")
    return a


# -- the diner --------------------------------------------------------------------------------------------

CHROME = ramp("#7f7d83", "#aaa8a9", "#cfccc7", "#f0ede4")
NEON = ramp("#8e3a3a", "#b9564c", "#dc8a74", "#f6cdb4")


def _diner_column(a: Art, x0: int, w: int) -> None:
    """Four rows of a dining car: rounded roof, glass, a red stripe, ribs."""
    for y in range(64):
        c = (
            CHROME[3] if y in (3, 4) else CHROME[2] if y < 10 else CHROME[1] if y < 13 else CHROME[0] if y < 15
            else NEON[1] if y < 18 else NEON[0] if y < 19 else CHROME[2]
        )
        if y >= 46:
            c = NEON[1] if 48 <= y <= 51 else NEON[0] if y == 52 else CHROME[3 if y % 4 == 0 else 2 if y % 4 < 3 else 1]
        if y >= 61:
            c = INK if y == 63 else CHROME[0]
        if y >= 1:
            a.row(y, x0, x0 + w - 1, c)
    a.row(0, x0, x0 + w - 1, INK)


def _booth(a: Art, x: int, y: int) -> None:
    """Behind the glass: a red banquette, a table, a lamp over it."""
    a.box(x, y, 14, 22, hx("#3c4a55"))
    a.box(x, y, 14, 6, hx("#34404b"))
    a.box(x + 6, y, 2, 4, NEON[2])
    a.box(x + 5, y + 4, 4, 2, hx("#efd9a4"))
    a.box(x, y + 11, 3, 11, NEON[1])
    a.box(x + 11, y + 11, 3, 11, NEON[1])
    a.col(x, y + 11, y + 21, NEON[2])
    a.col(x + 11, y + 11, y + 21, NEON[2])
    a.box(x + 3, y + 15, 8, 2, CHROME[3])
    a.box(x + 6, y + 17, 2, 5, CHROME[1])
    a.box(x + 5, y + 13, 2, 2, CREAM[3])


def diner() -> Art:
    """The dining car as a 3x4 set: ends that curve, a middle that repeats.
    Every middle tile is a booth window, so the whole car lights up."""
    a = Art(48, 64)
    _diner_column(a, 0, 48)
    for x in (0, 16, 32):
        a.box(x, 20, 16, 26, CHROME[1])
        a.col(x, 20, 45, CHROME[3])
        _booth(a, x + 1, 22)
        for i in range(8):
            for k in (0, 1):
                px, py = x + 11 - i + k, 23 + i
                a.dot(px, py, mix(a.get(px, py)[:3], GLASS[3], 0.4))
        a.panes.append([(x + 1, 22, 14, 22)])
    for x, d in ((0, 1), (47, -1)):
        for y in range(6):  # the roof turns over at the ends
            for i in range(round(6 - math.sqrt(max(0, 36 - (6 - y) ** 2)))):
                a.dot(x + d * i, y, (0, 0, 0, 0))
        a.col(x, 6, 62, INK)
        a.col(x + d, 6, 60, CHROME[3 if d > 0 else 0])
    a.outline(skip="s")
    return a


def diner_door() -> Art:
    """Two tiles of the same car with the door in it, four rows high."""
    a = Art(32, 64)
    _diner_column(a, 0, 32)
    a.box(5, 20, 22, 43, INK)
    a.box(6, 21, 20, 42, CHROME[2])
    a.col(6, 21, 62, CHROME[3])
    a.col(25, 21, 62, CHROME[0])
    a.box(9, 24, 14, 24, INK)
    a.box(10, 25, 12, 22, GLASS[1])
    for i in range(9):
        for k in (0, 1, 3):
            if 10 <= 19 - i + k <= 21:
                a.dot(19 - i + k, 26 + i, GLASS[2])
    a.box(12, 36, 6, 4, CREAM[3])
    a.box(9, 52, 14, 7, CHROME[1])
    a.row(58, 9, 22, CHROME[3])
    a.box(22, 40, 2, 8, NEON[1])
    for x in (1, 28):
        a.box(x, 23, 3, 16, NEON[1])
        a.col(x, 23, 38, NEON[2])
    a.row(63, 0, 31, INK)
    a.box(4, 61, 24, 2, STONE[3])
    return a


def diner_sign() -> Art:
    """On the roof: a cup in neon and an arrow that swoops to the door."""
    a = Art(80, 32)
    for x in (12, 66):
        a.col(x, 18, 31, IRON[1])
        a.col(x + 1, 18, 31, IRON[2])
    a.slab(4, 5, 60, 17, (NEON[0], NEON[1], NEON[2]))
    a.box(6, 7, 56, 13, NEON[0])
    glyph = {
        "D": ("xxx.", "x..x", "x..x", "x..x", "x..x", "x..x", "xxx."),
        "I": ("xxx", ".x.", ".x.", ".x.", ".x.", ".x.", "xxx"),
        "N": ("x...x", "xx..x", "xx..x", "x.x.x", "x..xx", "x..xx", "x...x"),
        "E": ("xxxx", "x...", "x...", "xxx.", "x...", "x...", "xxxx"),
        "R": ("xxx.", "x..x", "x..x", "xxx.", "x.x.", "x..x", "x..x"),
    }
    x = 25
    for ch in "DINER":
        a.letters(glyph[ch], {"x": CREAM[3]}, x, 10)
        x += len(glyph[ch][0]) + 2
    a.box(9, 12, 9, 5, CREAM[3])
    a.row(17, 10, 16, CREAM[3])
    a.box(18, 13, 2, 3, CREAM[3])
    a.row(9, 11, 11, CREAM[1])
    a.row(9, 15, 15, CREAM[1])
    a.where(polygon([(62, 8), (72, 8), (72, 3), (79, 13), (72, 23), (72, 18), (62, 18)]), lambda i, j: MUSTARD[2] if j < 13 else MUSTARD[1])
    for i in range(5, 63, 4):
        a.dot(i, 6, CREAM[3])
        a.dot(i, 20, CREAM[3])
    a.outline(skip="s")
    return a


# -- offices -------------------------------------------------------------------------------------------------


def office() -> Art:
    """A glass office wall as a 3x2 set, one storey: a stone band, then
    ribbon glass. Stack it as high as you like."""
    a = Art(48, 32)
    for x in range(48):
        for y in range(32):
            if y < 10:
                a.dot(x, y, ASHLAR[3] if y == 0 else ASHLAR[1] if y == 9 or (x % 16 == 15 and y > 1) else ASHLAR[2])
            else:
                k = x % 16
                sky = (x + (31 - y)) % 48
                c = GLASS[2] if sky in (12, 13, 14, 17) else GLASS[1]
                a.dot(x, y, SLATE[0] if k in (0, 15) or y in (10, 31) else SLATE[2] if k == 1 else c)
    a.row(24, 0, 47, SLATE[1])
    for x in (0, 16, 32):
        a.panes.append([(x + 2, 11, 13, 13), (x + 2, 25, 13, 6)])
    a.col(0, 0, 31, INK)
    a.col(47, 0, 31, INK)
    a.col(1, 0, 9, ASHLAR[3])
    a.col(46, 0, 9, ASHLAR[0])
    return a


def office_door() -> Art:
    """The lobby: two glass doors under a flat stone hood."""
    a = Art(48, 32)
    storey = office()
    for x in range(48):  # the wall it is set in
        for y in range(32):
            a.dot(x, y, storey.get(16 + x % 16, y))
    a.slab(0, 1, 48, 6, ASHLAR)
    a.row(0, 0, 47, INK)
    a.row(7, 0, 47, INK)
    a.box(3, 8, 42, 24, SLATE[0])
    for x0, w in ((4, 9), (14, 9), (25, 9), (35, 9)):
        a.box(x0, 9, w, 22, GLASS[1])
        for i in range(7):
            a.dot(x0 + 7 - i, 10 + i, GLASS[2])
            if i < 6:
                a.dot(x0 + 6 - i, 10 + i, GLASS[3])
    a.col(22, 17, 23, STEEL[3])
    a.col(25, 17, 23, STEEL[3])
    a.row(31, 3, 44, STONE[3])
    return a


PIECES: list[Piece] = [
    *[Piece(f"win_lancet_{m}_{'lo' if low else 'hi'}", partial(lancet, m, low), f"stained glass; {'on the ground floor' if low else 'under the eaves'}", "wall") for m in ("white", "ashlar") for low in (False, True)],
    Piece("steeple_white", partial(steeple, "white"), "church tower with its door, clapboard; the five lower rows are wall", "roof"),
    Piece("steeple_ashlar", partial(steeple, "ashlar"), "church tower with its door, stone; the five lower rows are wall", "roof"),
    Piece("portico", portico, "four columns and a pediment; hang it on the middle of a civic front", "mount"),
    Piece("cupola", cupola, "white lantern for a ridge; town halls, schools", "roof"),
    Piece("clock_gable", clock_gable, "the station clock; stands on a cornice", "roof"),
    Piece("canopy", canopy, "iron and glass along a wall: left, middle, right", "mount"),
    Piece("temple", temple, "the mandir, whole; the five lower rows are wall", "roof"),
    Piece("diner", diner, "dining car: a 3x4 set, left, middle, right", "wall"),
    Piece("diner_door", diner_door, "the dining car's door, two tiles of the same wall", "wall"),
    Piece("diner_sign", diner_sign, "neon on the diner's roof", "roof"),
    Piece("office", office, "glass office storey: a 3x2 set", "wall"),
    Piece("office_door", office_door, "office lobby, three tiles", "wall"),
]
