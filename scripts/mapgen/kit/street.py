"""Street furniture: what stands on a pavement, and what people sit on.

Seats are 6 texels off the ground, which is where the residents' sitting pose
puts a lap. Posts and lamps are taller than anyone. Everything that carries a
sign carries a picture.
"""

from __future__ import annotations

from functools import partial

from .brush import INK, RGB, Art, hx, polygon, ramp
from .piece import Seat, post, prop
from .plants import STONE, TIMBER

IRON = ramp("#2f2b38", "#474452", "#666373", "#8d8a97")
STEEL = ramp("#6a6870", "#97959a", "#c2bfb9", "#e4e0d6")
BLUE = ramp("#2c4357", "#45637a", "#6b8b9c", "#a3bcc3")
PINE = ramp("#2a463f", "#41645a", "#648a7a", "#95b5a2")
BRICKRED = ramp("#6e322e", "#994c41", "#bd7160", "#dba28d")
MUSTARD = ramp("#8f6a30", "#c29648", "#deb972", "#f1dba6")
CREAM = ramp("#b3a68d", "#dccfb4", "#f0e6d0", "#fbf6e8")
GLASS = ramp("#3b5e6d", "#5f8d9a", "#93bbbd", "#cfe2da")
SLATE = ramp("#3a3841", "#565560", "#787681", "#9d9aa1")


def _post(a: Art, x: int, y0: int, y1: int, r=IRON) -> None:
    """A two-texel post with a small foot."""
    a.col(x, y0, y1, r[2])
    a.col(x + 1, y0, y1, r[0])
    a.box(x - 1, y1 - 1, 4, 2, r[1])


# -- seats ----------------------------------------------------------------------------


def bench() -> Art:
    """Two people wide, facing south: iron ends, three slats and a back."""
    a = Art(32, 16)
    for y, c in ((1, TIMBER[3]), (2, TIMBER[2]), (4, TIMBER[2]), (5, TIMBER[1])):
        a.row(y, 2, 29, c)
    a.box(2, 7, 28, 2, TIMBER[3])
    a.row(8, 2, 29, TIMBER[2])
    a.row(9, 2, 29, TIMBER[1])
    for x in (3, 27):
        a.col(x, 1, 13, IRON[1])
        a.col(x + 1, 3, 13, IRON[0])
        a.row(6, x - 1, x + 2, IRON[2])
    a.row(3, 5, 26, INK)
    a.row(6, 5, 26, INK)
    a.box(5, 10, 22, 1, INK)
    a.outline()
    a.ground(2, 30, 14)
    return a


def bench_back() -> Art:
    """The same bench from behind, for looking over water or tracks."""
    a = Art(32, 16)
    for y, c in ((2, TIMBER[3]), (3, TIMBER[2]), (5, TIMBER[2]), (6, TIMBER[1]), (8, TIMBER[1]), (9, TIMBER[0])):
        a.row(y, 2, 29, c)
    for y in (4, 7):
        a.row(y, 4, 27, INK)
    for x in (3, 15, 27):
        a.col(x, 2, 13, IRON[1])
        a.col(x + 1, 2, 13, IRON[0])
    a.outline()
    a.ground(2, 30, 14)
    return a


def picnic_table() -> Art:
    """A long table with its benches, the near one waiting for someone."""
    a = Art(48, 32)
    a.box(5, 6, 38, 3, TIMBER[2])  # the far bench
    a.row(6, 5, 42, TIMBER[3])
    a.row(8, 5, 42, TIMBER[0])
    a.box(3, 11, 42, 8, TIMBER[2])
    for y in (11, 14, 17):
        a.row(y, 3, 44, TIMBER[3])
        a.row(y + 1, 3, 44, TIMBER[2])
        a.row(y + 2, 3, 44, TIMBER[1])
    a.row(20, 3, 44, TIMBER[0])
    for x0, x1 in ((10, 6), (37, 41)):  # splayed legs
        a.line(x0, 21, x1, 28, TIMBER[1])
        a.line(x0 + 1, 21, x1 + 1, 28, TIMBER[0])
    a.box(4, 23, 40, 3, TIMBER[2])
    a.row(23, 4, 43, TIMBER[3])
    a.row(25, 4, 43, TIMBER[1])
    a.outline()
    a.ground(4, 43, 29)
    return a


def _chair(a: Art, x: int, y: int, east: bool, r=PINE) -> None:
    """A bistro chair in profile; ``y`` is the ground."""
    back = x if east else x + 7
    a.col(back, y - 12, y, r[1])
    a.col(back + (1 if east else -1), y - 12, y - 7, r[2])
    a.row(y - 6, x, x + 7, r[3])
    a.row(y - 5, x, x + 7, r[1])
    a.col(x + (7 if east else 0), y - 4, y, r[0])


def cafe_table() -> Art:
    """A round table for two, chairs drawn up on either side."""
    a = Art(48, 32)
    ground = 27
    _chair(a, 5, ground, True)
    _chair(a, 35, ground, False)
    a.box(23, 18, 2, 9, IRON[1])
    a.row(ground, 20, 27, IRON[0])
    a.disc(24, 15.5, 8.5, 3.6, CREAM[2])
    a.disc(24, 14.8, 8, 2.8, CREAM[3])
    a.row(18, 18, 29, CREAM[0])
    a.box(20, 11, 3, 3, CREAM[3])  # a cup, and flowers in a jar
    a.row(13, 20, 22, CREAM[0])
    a.box(26, 11, 2, 3, GLASS[2])
    a.dot(26, 9, BRICKRED[2])
    a.dot(27, 10, MUSTARD[2])
    a.dot(28, 9, BRICKRED[3])
    a.outline()
    a.ground(5, 42, ground + 1)
    return a


def cafe_parasol(r=BRICKRED) -> Art:
    """The same table under a striped umbrella."""
    a = Art(48, 48)
    a.lay(cafe_table(), 0, 16)
    a.box(23, 14, 2, 15, TIMBER[2])
    a.col(24, 14, 28, TIMBER[0])
    canopy = polygon([(24, 1), (31, 4), (44, 12), (44, 15), (4, 15), (4, 12), (17, 4)])
    gores = (4, 11, 20, 28, 37, 45)

    def cloth(x: int, y: int) -> RGB:
        k = 24 + (x + 0.5 - 24) * (15 / max(3, y + 1.5))
        i = sum(k >= g for g in gores)
        tone = CREAM if i % 2 else r
        return tone[3] if y < 5 and x < 26 else tone[2] if x < 27 else tone[1]

    a.where(canopy, cloth)
    for x in range(4, 44):
        i = sum(x >= g for g in gores)
        if x % 5 != 3:
            a.dot(x, 15, (CREAM if i % 2 else r)[1 if x < 30 else 0])
    a.box(23, 0, 2, 2, TIMBER[2])
    a.outline()
    return a


# -- on the pavement --------------------------------------------------------------------


def mailbox() -> Art:
    """The post office's box: a round-shouldered chest on four feet."""
    a = Art(16, 32)
    a.slab(3, 14, 10, 14, BLUE)
    a.row(12, 5, 10, BLUE[3])
    a.row(13, 4, 11, BLUE[2])
    a.box(4, 15, 8, 2, INK)
    a.row(17, 4, 11, BLUE[3])
    a.box(5, 20, 6, 4, CREAM[2])
    a.line(5, 20, 7, 22, CREAM[0])
    a.line(10, 20, 8, 22, CREAM[0])
    a.box(3, 28, 2, 2, BLUE[0])
    a.box(11, 28, 2, 2, BLUE[0])
    a.outline()
    a.ground(3, 13, 30)
    return a


def mailbox_home() -> Art:
    """A tin letterbox at the end of the drive, flag up."""
    a = Art(16, 32)
    _post(a, 7, 19, 29, (TIMBER[0], TIMBER[1], TIMBER[2]))
    a.slab(3, 13, 10, 6, STEEL)
    a.row(12, 4, 11, STEEL[3])
    a.col(3, 13, 18, STEEL[1])
    a.box(4, 14, 2, 4, STEEL[0])
    a.col(11, 9, 14, BRICKRED[1])
    a.box(12, 9, 2, 2, BRICKRED[2])
    a.outline()
    a.ground(5, 11, 30)
    return a


def hydrant() -> Art:
    a = Art(16, 16)
    a.letters(
        [
            "....ab....",
            "...abbc...",
            "...bbbc...",
            "..abbbbc..",
            "...abbc...",
            ".ab abbc bc".replace(" ", ""),
            ".bcabbcbc.",
            "...abbc...",
            "...abbc...",
            "...abbc...",
            "..abbbbc..",
            "..bbbbbc..",
        ],
        {"a": BRICKRED[3], "b": BRICKRED[1], "c": BRICKRED[0]}, 3, 2,
    )
    a.dot(7, 7, STEEL[2])
    a.outline()
    a.ground(4, 11, 14)
    return a


def bin_() -> Art:
    """A litter bin with a domed lid and a slot."""
    a = Art(16, 16)
    a.row(1, 5, 10, PINE[3])
    a.row(2, 4, 11, PINE[2])
    a.box(4, 3, 8, 2, INK)
    a.slab(3, 5, 10, 9, PINE)
    for x in (5, 8, 11):
        a.col(x, 7, 12, PINE[0])
    a.outline()
    a.ground(3, 13, 15, rows=1)
    return a


def bin_recycle() -> Art:
    a = bin_().recolour(dict(zip(PINE, BLUE, strict=True)))
    a.letters([".cc.", "c..c", "c..c", ".cc."], {"c": CREAM[2]}, 6, 7)
    return a


def newsbox(r=MUSTARD) -> Art:
    """A newspaper box, today's front page behind the glass."""
    a = Art(16, 16)
    a.slab(3, 1, 10, 11, r)
    a.box(4, 3, 8, 6, INK)
    a.box(5, 4, 6, 5, CREAM[2])
    a.row(4, 5, 10, SLATE[1])
    a.row(6, 5, 7, SLATE[2])
    a.row(8, 5, 7, SLATE[2])
    a.box(9, 6, 2, 3, SLATE[2])
    a.box(4, 12, 2, 2, IRON[1])
    a.box(10, 12, 2, 2, IRON[1])
    a.outline()
    a.ground(3, 13, 15, rows=1)
    return a


def bollard() -> Art:
    a = Art(16, 16)
    a.slab(6, 5, 4, 9, IRON)
    a.row(4, 7, 8, IRON[3])
    a.row(7, 6, 9, CREAM[2])
    a.outline()
    a.ground(5, 11, 15, rows=1)
    return a


def bike(r=BRICKRED) -> Art:
    """A bicycle on its stand, somebody's, not locked."""
    a = Art(32, 16)
    for cx in (8, 23):
        for y in range(16):
            for x in range(32):
                d = ((x + 0.5 - cx) ** 2 + (y + 0.5 - 10) ** 2) ** 0.5
                if 3.9 <= d <= 5.0:
                    a.dot(x, y, IRON[0] if x + y > cx + 10 else IRON[1])
        a.dot(cx - 1, 9, STEEL[2])
        a.dot(cx, 10, STEEL[1])
    for x0, y0, x1, y1 in ((8, 10, 12, 4), (12, 4, 20, 4), (12, 4, 15, 10), (15, 10, 20, 4), (8, 10, 15, 10), (20, 4, 23, 10)):
        a.line(x0, y0, x1, y1, r[1])
    a.line(12, 4, 20, 4, r[2])
    a.row(2, 10, 14, INK)
    a.col(12, 2, 4, IRON[1])
    a.line(20, 4, 19, 1, IRON[2])
    a.row(1, 19, 22, INK)
    a.dot(15, 11, STEEL[2])
    a.ground(5, 26, 15, rows=1)
    return a


def bike_rack() -> Art:
    a = Art(32, 16)
    for x in (4, 13, 22):
        a.col(x, 5, 13, STEEL[2])
        a.col(x + 5, 5, 13, STEEL[0])
        a.row(4, x + 1, x + 4, STEEL[3])
    a.outline()
    a.ground(4, 27, 14, rows=1)
    return a


def aboard(picture: Art | None = None) -> Art:
    """A chalkboard on the pavement. ``picture`` is a 7x6 chalk drawing."""
    a = Art(16, 16)
    a.box(3, 1, 10, 12, TIMBER[2])
    a.col(3, 1, 14, TIMBER[3])
    a.col(12, 1, 14, TIMBER[1])
    a.row(1, 3, 12, TIMBER[3])
    a.box(4, 2, 8, 10, SLATE[0])
    a.row(12, 4, 11, TIMBER[1])
    a.box(5, 13, 6, 1, INK)
    if picture:
        a.lay(picture, 4, 3)
    a.row(10, 5, 9, CREAM[1])
    a.outline()
    a.ground(3, 13, 15, rows=1)
    return a


# -- taller than anyone ---------------------------------------------------------------------


def bus_stop() -> Art:
    """A pole, a flag with a bus on it, and the timetable at reading height."""
    a = Art(16, 48)
    _post(a, 7, 4, 45, STEEL)
    a.slab(1, 3, 13, 11, PINE)
    a.box(3, 5, 9, 5, CREAM[2])
    a.row(5, 4, 10, CREAM[3])
    for x in (4, 7, 10):
        a.box(x - (x == 10), 6, 2, 2, PINE[1])
    a.dot(4, 10, INK)
    a.dot(5, 10, INK)
    a.dot(9, 10, INK)
    a.dot(10, 10, INK)
    a.slab(5, 22, 6, 8, CREAM)
    for y in (24, 26, 28):
        a.row(y, 6, 8 + (y == 26), SLATE[2])
    a.outline()
    a.ground(5, 11, 46)
    return a


def shelter() -> Art:
    """The bus shelter: a roof, three panes, a bench and a poster of the lake."""
    a = Art(64, 48)
    a.box(5, 9, 54, 26, GLASS[1])
    for x0 in (5, 23, 41):  # glass, with the street behind it
        a.box(x0 + 1, 10, 16, 22, GLASS[1])
        for i in range(9):
            for k in (0, 1, 4):
                if x0 + 12 - i + k < x0 + 17:
                    a.dot(x0 + 12 - i + k, 11 + i, GLASS[2])
        a.row(32, x0 + 1, x0 + 16, STEEL[0])
    a.slab(44, 12, 11, 15, CREAM)  # the poster
    a.box(45, 13, 9, 6, hx("#a9c2bd"))
    a.box(45, 17, 9, 2, PINE[2])
    a.box(45, 19, 9, 5, GLASS[1])
    a.row(21, 47, 50, GLASS[3])
    a.box(8, 28, 32, 2, TIMBER[3])
    a.row(30, 8, 39, TIMBER[1])
    a.row(31, 8, 39, TIMBER[0])
    for x in (10, 36):
        a.box(x, 32, 2, 10, IRON[1])
    for x in (4, 22, 40, 58):
        a.col(x, 8, 43, STEEL[2])
        a.col(x + 1, 8, 43, STEEL[0])
    a.slab(1, 3, 62, 5, SLATE)
    a.row(3, 2, 61, SLATE[3])
    a.row(8, 3, 60, INK)
    a.outline()
    a.ground(3, 61, 44, rows=2)
    return a


def _sign(face: Art, h: int = 48, post=STEEL) -> Art:
    a = Art(16, h)
    _post(a, 7, face.h - 1, h - 3, post)
    a.lay(face, (16 - face.w) // 2, 1)
    a.outline()
    a.ground(5, 11, h - 2)
    return a


def stop_sign() -> Art:
    """Red, eight-sided, with four strokes where the four letters go."""
    f = Art(14, 13)
    inside = polygon([(4, 0), (10, 0), (13, 3.5), (13, 9), (10, 12), (4, 12), (1, 9), (1, 3.5)])
    inner = polygon([(4.6, 1.4), (9.4, 1.4), (11.6, 4), (11.6, 8.4), (9.4, 10.6), (4.6, 10.6), (2.4, 8.4), (2.4, 4)])
    f.where(inside, lambda x, y: CREAM[3])
    f.where(inner, lambda x, y: BRICKRED[1])
    for x in (4, 6, 8, 10):
        f.col(x - 1, 5, 7, CREAM[3])
    return _sign(f)


def street_blade() -> Art:
    """Two street names on a corner post, crossed."""
    f = Art(16, 12)
    f.slab(1, 1, 14, 4, PINE)
    f.row(2, 3, 11, CREAM[2])
    f.slab(4, 7, 8, 4, PINE)
    f.row(8, 5, 9, CREAM[1])
    return _sign(f)


def signal(go: bool) -> Art:
    """A traffic light on a post. The head keeps to the top tile, because the
    town swaps that tile when the lights change."""
    a = Art(16, 48)
    _post(a, 7, 14, 45, IRON)
    a.slab(4, 1, 8, 14, IRON)
    a.box(5, 2, 6, 12, INK)
    red, amber, green = hx("#e0705a"), hx("#6b5334"), hx("#8fc48b")
    for y, c in ((2, red if not go else hx("#5a3034")), (6, amber), (10, green if go else hx("#33483f"))):
        a.box(6, y, 4, 4, INK)
        a.box(6, y + 1, 4, 2, c)
        a.box(7, y, 2, 4, c)
    a.dot(7, 11 if go else 3, hx("#f6e3c4"))
    a.outline()
    a.ground(5, 11, 46)
    return a


def direction_sign() -> Art:
    """The green board where a road leaves town: a shield and an arrow."""
    a = Art(32, 48)
    for x in (6, 24):
        _post(a, x, 20, 45, STEEL)
    a.slab(1, 4, 30, 17, PINE)
    a.box(2, 5, 28, 15, CREAM[2])
    a.box(3, 6, 26, 13, PINE[1])
    a.letters(["wwwwwww", "wwwwwww", "wwwwwww", ".wwwww.", "..www..", "...w..."], {"w": CREAM[3]}, 5, 9)
    a.letters(["...w...", "...ww..", "wwwwww.", "wwwwwww", "wwwwww.", "...ww..", "...w..."], {"w": CREAM[3]}, 19, 9)
    a.outline()
    a.ground(5, 27, 46)
    return a


def utility_pole() -> Art:
    """Creosote and crossarm, with a transformer humming half way up."""
    a = Art(32, 96)
    a.box(14, 2, 4, 90, TIMBER[1])
    a.col(14, 2, 91, TIMBER[2])
    a.col(17, 2, 91, TIMBER[0])
    a.slab(3, 9, 26, 3, (TIMBER[0], TIMBER[1], TIMBER[2]))
    for x in (4, 10, 21, 27):
        a.box(x - 1, 6, 2, 3, GLASS[2])
        a.dot(x - 1, 6, GLASS[3])
    a.line(8, 12, 14, 18, IRON[1])
    a.line(23, 12, 17, 18, IRON[1])
    a.slab(18, 20, 7, 10, STEEL)
    a.row(19, 19, 23, STEEL[2])
    for y in range(66, 74, 3):
        a.row(y, 14, 17, STEEL[1])
    a.outline()
    a.ground(12, 19, 93)
    return a


def street_clock() -> Art:
    """The town clock, on its own iron column."""
    a = Art(32, 64)
    a.slab(13, 26, 5, 32, PINE)
    a.box(11, 56, 9, 4, PINE[1])
    a.row(56, 11, 19, PINE[3])
    a.box(12, 24, 7, 3, PINE[2])
    a.disc(15.5, 14, 11, 11, PINE[1])
    a.disc(15, 13.5, 10, 10, PINE[2])
    a.disc(15.5, 14, 8.5, 8.5, CREAM[2])
    a.disc(15, 13.5, 7.5, 7.5, CREAM[3])
    for x, y in ((15, 7), (15, 20), (8, 14), (22, 14)):
        a.dot(x, y, INK)
    a.line(15, 14, 15, 9, INK)
    a.line(15, 14, 19, 16, INK)
    a.box(14, 0, 3, 3, PINE[2])
    a.outline()
    a.ground(10, 20, 61)
    return a


def flagpole() -> Art:
    """A tall white pole with the flag out."""
    a = Art(32, 96)
    a.box(6, 4, 2, 86, STEEL[2])
    a.col(7, 4, 89, STEEL[0])
    a.box(5, 2, 4, 3, MUSTARD[2])
    a.slab(3, 88, 8, 4, STONE)
    for i in range(7):
        y = 6 + i * 2
        for x in range(8, 29):
            sag = round(1.4 * ((x - 8) / 21) ** 1.5 * (1 if (x // 6) % 2 else 0.4))
            c = (BRICKRED if i % 2 == 0 else CREAM)[2 if (x // 5) % 2 else 1]
            a.dot(x, y + sag, c)
            a.dot(x, y + 1 + sag, c)
    a.box(8, 6, 9, 7, BLUE[0])
    for x, y in ((9, 7), (12, 7), (15, 7), (10, 9), (13, 9), (9, 11), (12, 11), (15, 11)):
        a.dot(x, y, CREAM[3])
    a.outline()
    a.ground(3, 11, 93)
    return a


_CHAIRS = (Seat(9, 30, "right", "table"), Seat(39, 30, "left", "table"))

PIECES = [
    prop("bench", bench, "seat for two facing the viewer", solid=(2, 5, 28, 8), seats=(Seat(8, 17, "down"), Seat(24, 17, "down"))),
    prop("bench_back", bench_back, "the bench from behind, for looking over water or tracks", solid=(2, 4, 28, 9)),
    prop("picnic_table", picnic_table, "a long table; parks, the clearing", solid=(4, 8, 40, 16), seats=(Seat(16, 30, "up", "table"), Seat(32, 30, "up", "table"))),
    prop("cafe_table", cafe_table, "table for two; people sit either side", solid=(17, 16, 14, 11), seats=_CHAIRS),
    *[
        prop(f"cafe_parasol_{n}", partial(cafe_parasol, r), "the same under an umbrella", solid=(17, 32, 14, 11),
             seats=tuple(Seat(s.x, s.y + 16, s.facing, s.role) for s in _CHAIRS))
        for n, r in (("red", BRICKRED), ("green", PINE), ("gold", MUSTARD))
    ],
    prop("mailbox", mailbox, "the post office's box, on a corner"),
    post("letterbox", mailbox_home, "a house's letterbox, at the end of a walk"),
    prop("hydrant", hydrant, "kerbside"),
    prop("bin", bin_, "litter bin"),
    prop("bin_recycle", bin_recycle, "recycling, beside the litter bin"),
    prop("newsbox", newsbox, "newspaper box; stations, diners, corners"),
    prop("newsbox_green", partial(newsbox, PINE), "newspaper box, the other paper"),
    prop("bollard", bollard, "keeps cars off a pavement; every second tile"),
    prop("bike_red", bike, "parked bicycle"),
    prop("bike_green", partial(bike, PINE), "parked bicycle"),
    prop("bike_rack", bike_rack, "hoops outside a school, a library, a station"),
    post("bus_stop", bus_stop, "pole, flag and timetable; the kerb end of a stop"),
    prop("shelter", shelter, "bus shelter with a bench inside", solid=(3, 27, 58, 16), seats=(Seat(16, 47, "down"), Seat(32, 47, "down"))),
    post("stop_sign", stop_sign, "at a junction without lights"),
    post("street_blade", street_blade, "two street names, crossed; corners"),
    post("signal", partial(signal, False), "traffic light, red; the head is the top tile"),
    post("signal_green", partial(signal, True), "traffic light, green"),
    prop("direction_sign", direction_sign, "where a road leaves town", solid=(5, 40, 22, 5)),
    post("utility_pole", utility_pole, "verges and back lanes, far apart"),
    post("street_clock", street_clock, "the town clock; one to a main street or a station"),
    post("flagpole", flagpole, "town hall, school, station, fire house"),
]
