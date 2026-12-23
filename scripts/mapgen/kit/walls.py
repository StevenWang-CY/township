"""Walls, windows and doors, at the height people live behind them.

A storey is 32 texels where people sleep and 48 where they sell things. A
wall is three courses of tile: ``top`` in the shade of the eaves, ``mid``,
and ``base`` with its feet in the ground; ``l m r`` close the corners.
Windows are painted into the wall they belong to, because the town keeps one
tile to a cell and finds the glass to light at night by its tile. Doors,
plaques and lanterns are laid over the wall and may go on any of them.
"""

from __future__ import annotations

import random
from functools import partial

from .brush import INK, RGB, Art, arched, hx, mix, ramp, sink
from .piece import Piece
from .plants import STONE, TIMBER, _greens, vine
from .street import BLUE, BRICKRED, CREAM, GLASS, IRON, PINE, SLATE, STEEL

#: Painted boards, three steps each. Kept pale so faces read against them.
BOARDS: dict[str, tuple[RGB, ...]] = {
    "cream": ramp("#c0ac8e", "#dfcfb2", "#eee1c8", "#f8f0dd"),
    "white": ramp("#b2afa9", "#d8d5cb", "#eae7dc", "#f8f6ec"),
    "sage": ramp("#7d8d74", "#a3b094", "#bcc6aa", "#d6dcc4"),
    "blue": ramp("#71848e", "#96a8ae", "#b2c0c1", "#d0d9d6"),
    "butter": ramp("#b8965b", "#d8bb82", "#e6cf9e", "#f2e2bd"),
    "clay": ramp("#935f4c", "#b8826a", "#cc9d83", "#dfbba1"),
}
BRICK = ramp("#6b3f3a", "#935a4a", "#a96f59", "#c08d72")
TAN = ramp("#8c7055", "#b79a78", "#c6ab88", "#d7c1a0")
MORTAR = {"brick": hx("#814f44"), "tan": hx("#a98d6d")}
PLASTER = ramp("#c4a88c", "#e2cbab", "#efdec4", "#f8eedb")
ASHLAR = ramp("#8f887c", "#b7afa0", "#cbc3b2", "#dfd8c8")
BEAM = ramp("#3f302c", "#5b443b", "#785c4c")

MATERIALS = ("cream", "white", "sage", "blue", "butter", "clay", "brick", "tan", "plaster", "ashlar", "timber")
COURSES = ("top", "mid", "base")


def _face(material: str, x: int, y: int, tall: int = 16) -> RGB:
    """The bare wall at (x, y); it repeats every 16 texels both ways."""
    if material in BOARDS:
        r = BOARDS[material]
        k = y % 4
        joint = (x + (y // 4) * 7) % 32 == 5
        return mix(r[0], r[1], 0.55) if k == 3 else r[1] if joint else mix(r[2], r[3], 0.45) if k == 0 else r[2]
    if material in ("brick", "tan"):
        r = BRICK if material == "brick" else TAN
        course = y // 4
        shift = 4 if course % 2 else 0
        if y % 4 == 3 or (x + shift) % 8 == 7:
            return MORTAR[material]
        pick = random.Random(course % 4 * 31 + ((x + shift) // 8) % 2 * 7 + (0 if material == "brick" else 3)).random()
        tone = mix(r[1], r[2], 0.75) if pick < 0.28 else r[1]
        return mix(tone, r[2], 0.45) if y % 4 == 0 else tone
    if material == "ashlar":
        r = ASHLAR
        course = y // 8
        shift = 8 if course % 2 else 0
        if y % 8 == 7 or (x + shift) % 16 == 15:
            return r[1]
        return r[3] if y % 8 == 0 else r[2]
    r = PLASTER
    n = random.Random((x % 16) * 97 + (y % 16) * 13).random()
    return r[1] if n < 0.05 else r[3] if n > 0.95 else r[2]


def wall(material: str, course: str, side: str) -> Art:
    """One tile of wall."""
    a = Art(16, 16)
    for y in range(16):
        for x in range(16):
            a.dot(x, y, _face(material, x, y))
    trim = BOARDS["white"] if material in BOARDS else ASHLAR if material in ("brick", "tan", "ashlar") else BEAM
    if material == "timber":  # posts and rails on the plaster
        y0 = 0 if course != "mid" else 7
        a.row(y0, 0, 15, BEAM[1])
        a.row(y0 + 1, 0, 15, BEAM[0])
        if side == "m":
            a.col(0, 0, 15, BEAM[1])
            a.col(1, 0, 15, BEAM[2])
    if side in "lr":
        x0 = 0 if side == "l" else 12
        if material in ("brick", "tan"):
            for y in range(16):  # quoins, long and short
                w = 4 if (y // 4) % 2 else 2
                for i in range(w):
                    x = i if side == "l" else 15 - i
                    a.dot(x, y, trim[1] if y % 4 == 3 else trim[2])
        else:
            a.box(x0 + (0 if side == "l" else 1), 0, 3, 16, trim[2] if material != "timber" else BEAM[1])
            a.col(2 if side == "l" else 13, 0, 15, trim[1] if material != "timber" else BEAM[0])
        a.col(0 if side == "l" else 15, 0, 15, INK)
        a.col(1 if side == "l" else 14, 0, 15, trim[3 if side == "l" else 0] if len(trim) > 3 else trim[2 if side == "l" else 0])
    if course == "top":  # the shade of the eaves
        for y, t in ((0, 0.42), (1, 0.34), (2, 0.20)):
            for x in range(16):
                a.dot(x, y, mix(a.get(x, y)[:3], hx("#4a3a4a"), t))
    if course == "base":
        foot = ASHLAR if material not in ("ashlar", "timber") else STONE
        a.row(11, 0, 15, foot[2])
        a.box(0, 12, 16, 3, foot[1])
        for x in range(16):
            if (x + 3) % 8 == 0:
                a.dot(x, 12, foot[0])
                a.dot(x, 13, foot[0])
        a.row(14, 0, 15, foot[0])
        a.row(15, 0, 15, INK)
        if side in "lr":
            a.col(0 if side == "l" else 15, 0, 15, INK)
    return a


def _patch(material: str, courses: tuple[str, ...], w: int) -> Art:
    """A plain piece of wall for a window to be painted into."""
    a = Art(w * 16, len(courses) * 16)
    for j, course in enumerate(courses):
        for i in range(w):
            a.lay(wall(material, course, "m"), i * 16, j * 16)
    return a


# -- windows ------------------------------------------------------------------------------------

def _sash(a: Art, x: int, y: int, h1: int = 7, h2: int = 7, frame=BOARDS["white"]) -> None:
    """A double-hung window: glass 8 wide, 1 of frame, a lintel and a sill."""
    a.box(x - 2, y - 2, 12, h1 + h2 + 5, sink(frame[0], 0.55))
    a.box(x - 1, y - 1, 10, h1 + h2 + 4, frame[3])
    for y0, h in ((y, h1), (y + h1 + 2, h2)):
        a.box(x, y0, 8, h, GLASS[1])
        a.row(y0, x, x + 7, GLASS[0])
        for i in range(4):
            a.dot(x + 5 - i, y0 + 1 + i, GLASS[2])
            a.dot(x + 6 - i, y0 + 1 + i, GLASS[2])
    a.row(y + h1, x, x + 7, frame[3])
    a.row(y + h1 + 1, x, x + 7, frame[1])
    a.box(x - 3, y + h1 + h2 + 3, 14, 2, frame[3])
    a.row(y + h1 + h2 + 4, x - 3, x + 10, frame[1])
    a.row(y + h1 + h2 + 5, x - 3, x + 10, sink(frame[0], 0.35))
    a.panes.append([(x, y, 8, h1), (x, y + h1 + 2, 8, h2)])


def window(kind: str, material: str, low: bool) -> Art:
    """A window in its wall. ``low`` windows stand on the ground floor, so
    the wall under them has its feet in the ground."""
    courses = ("mid", "base") if low else ("top", "mid")
    if kind == "shutter":
        a = _patch(material, courses, 2)
        shade = PINE if material in ("cream", "white", "butter") else BLUE if material in ("sage", "clay") else SLATE
        for x in (4, 22):
            a.box(x - 1, 4, 7, 21, sink(shade[0], 0.5))
            a.box(x, 5, 5, 19, shade[1])
            for y in range(6, 23, 2):
                a.row(y, x + 1, x + 3, shade[2])
            a.row(14, x, x + 4, shade[0])
        _sash(a, 12, 6)
        return a
    if kind == "steel":  # a factory's window: many small panes in a steel grid
        a = _patch(material, courses, 2)
        a.box(1, 3, 30, 24, sink(SLATE[0], 0.4))
        a.box(2, 4, 28, 22, SLATE[1])
        for x0 in (3, 17):
            for j in range(4):
                for i in range(3):
                    a.box(x0 + i * 4, 5 + j * 5, 3, 4, GLASS[1])
                    a.dot(x0 + i * 4, 5 + j * 5, GLASS[2])
                    a.row(8 + j * 5, x0 + i * 4, x0 + i * 4 + 2, GLASS[0])
        a.box(0, 27, 32, 2, ASHLAR[3])
        a.row(29, 0, 31, ASHLAR[0])
        a.panes.append([(3, 5, 11, 18), (17, 5, 11, 18)])
        return a
    a = _patch(material, courses, 1)
    if kind == "arch":
        a.where(arched(8, 9, 6, 6, 28), lambda x, y: sink(ASHLAR[0], 0.45))
        a.where(arched(8, 9, 5, 5, 27), lambda x, y: BOARDS["white"][3])
        a.where(arched(8, 9, 4, 4, 26), lambda x, y: GLASS[0] if y < 7 else GLASS[1])
        for i in range(5):
            for k in (0, 1):
                a.dot(9 - i + k, 8 + i, GLASS[2])
                a.dot(9 - i + k, 18 + i, GLASS[2])
        a.row(14, 4, 11, BOARDS["white"][3])
        a.row(15, 4, 11, BOARDS["white"][1])
        a.box(1, 27, 14, 2, ASHLAR[3])
        a.row(29, 1, 14, ASHLAR[0])
        a.box(7, 1, 2, 3, ASHLAR[3])
        a.panes.append([(4, 6, 8, 8), (4, 16, 8, 10)])
        return a
    if kind == "box":  # a sash with a window box in flower
        _sash(a, 4, 5, 7, 6)
        a.box(1, 23, 14, 4, TIMBER[1])
        a.row(23, 1, 14, TIMBER[3])
        a.row(26, 1, 14, TIMBER[0])
        _greens(a, 1, 14, 19, 23, 6, 4)
        return a
    _sash(a, 4, 6)
    return a


WINDOWS = ("sash", "shutter", "box", "arch", "steel")


# -- doors ---------------------------------------------------------------------------------------

DOORS: dict[str, tuple[RGB, ...]] = {
    "red": BRICKRED, "green": PINE, "blue": BLUE, "black": SLATE,
    "oak": ramp("#5c4030", "#856047", "#a47f60", "#c4a27e"),
}
BRASS = hx("#dcb866")


def door(colour: str) -> Art:
    """A front door, a head taller than anyone, with a light over it."""
    r = DOORS[colour]
    white = BOARDS["white"]
    a = Art(32, 32)
    a.box(5, 0, 22, 31, sink(white[0], 0.55))
    a.box(6, 1, 20, 30, white[2])
    a.col(6, 1, 30, white[3])
    a.col(25, 1, 30, white[1])
    a.box(4, 0, 24, 2, white[3])
    a.row(2, 4, 27, white[0])
    a.box(8, 3, 16, 4, GLASS[1])  # the fanlight
    for x in (11, 15, 16, 20):
        a.col(x, 3, 6, white[2])
    a.row(3, 8, 23, GLASS[0])
    a.box(8, 8, 16, 23, INK)
    a.box(9, 9, 14, 22, r[1])
    a.col(9, 9, 30, r[2])
    a.col(22, 9, 30, r[0])
    for x0, y0, w, h in ((11, 11, 4, 7), (17, 11, 4, 7), (11, 21, 4, 7), (17, 21, 4, 7)):
        a.box(x0, y0, w, h, r[0])
        a.row(y0 + h - 1, x0, x0 + w - 1, r[2])
        a.col(x0 + w - 1, y0, y0 + h - 1, r[2])
    a.dot(20, 19, BRASS)
    a.dot(21, 19, BRASS)
    a.box(5, 30, 22, 2, STONE[3])
    a.row(31, 5, 26, STONE[1])
    return a


def door_double(colour: str = "oak") -> Art:
    """Civic doors: a pair, in a stone surround, wide enough for a coffin,
    a piano or a town meeting."""
    r = DOORS[colour]
    a = Art(32, 32)
    a.box(0, 0, 32, 31, sink(ASHLAR[0], 0.45))
    a.slab(1, 1, 30, 30, ASHLAR)
    a.box(5, 5, 22, 26, INK)
    a.box(6, 6, 20, 4, GLASS[1])
    a.row(6, 6, 25, GLASS[0])
    for x in (12, 19):
        a.col(x, 6, 9, ASHLAR[3])
    for x0 in (6, 17):
        a.box(x0, 11, 9, 20, r[1])
        a.col(x0, 11, 30, r[2])
        a.col(x0 + 8, 11, 30, r[0])
        a.box(x0 + 2, 13, 5, 7, GLASS[1])
        a.dot(x0 + 5, 14, GLASS[2])
        a.dot(x0 + 4, 15, GLASS[2])
        a.box(x0 + 2, 23, 5, 5, r[0])
        a.row(27, x0 + 2, x0 + 6, r[2])
    a.dot(14, 21, BRASS)
    a.dot(14, 22, BRASS)
    a.dot(17, 21, BRASS)
    a.dot(17, 22, BRASS)
    a.box(0, 30, 32, 2, STONE[3])
    a.row(31, 0, 31, STONE[1])
    return a


def garage_door() -> Art:
    """An up-and-over door, one car wide, with a row of small panes. It
    fills the front of its garage from corner to corner."""
    r = BOARDS["white"]
    a = Art(48, 32)
    a.box(0, 0, 48, 32, r[1])
    a.row(0, 0, 47, r[0])
    a.col(0, 0, 31, INK)
    a.col(47, 0, 31, INK)
    a.box(2, 2, 44, 30, sink(r[0], 0.55))
    a.box(3, 3, 42, 28, r[2])
    a.row(3, 3, 44, r[3])
    for i in range(6):
        a.box(6 + i * 6, 6, 5, 4, GLASS[1])
        a.dot(6 + i * 6, 6, GLASS[2])
    for y in (12, 18, 24):
        a.row(y, 4, 43, r[0])
        a.row(y + 1, 4, 43, r[3])
    for x in (13, 24, 35):
        a.col(x, 13, 29, r[1])
    a.box(22, 27, 4, 1, STEEL[0])
    a.row(30, 3, 44, r[0])
    a.row(31, 0, 47, INK)
    return a


def bay_door(colour: str = "red") -> Art:
    """A firehouse bay, tall enough for the engine."""
    r = DOORS[colour]
    a = Art(48, 48)
    a.box(1, 1, 46, 47, sink(ASHLAR[0], 0.45))
    a.box(2, 2, 44, 46, ASHLAR[2])
    a.row(2, 2, 45, ASHLAR[3])
    a.box(5, 5, 38, 43, INK)
    a.box(6, 6, 36, 41, r[1])
    for y in range(6, 47, 8):
        a.row(y, 6, 41, r[2])
        a.row(y + 7, 6, 41, r[0])
    for j in (14, 22):
        for i in range(5):
            a.box(8 + i * 7, j + 1, 5, 5, GLASS[1])
            a.dot(8 + i * 7, j + 1, GLASS[2])
            a.dot(9 + i * 7, j + 1, GLASS[2])
    a.row(47, 1, 46, INK)
    return a


# -- small things on a wall ------------------------------------------------------------------------


def number_plate() -> Art:
    a = Art(16, 16)
    a.slab(5, 7, 7, 5, BLUE)
    a.box(7, 8, 1, 3, CREAM[3])
    a.box(9, 8, 1, 3, CREAM[3])
    a.outline()
    return a


def lantern() -> Art:
    """A porch light on a bracket."""
    a = Art(16, 16)
    a.row(4, 7, 9, IRON[2])
    a.box(6, 5, 4, 1, IRON[1])
    a.box(6, 6, 4, 5, hx("#e6d3a2"))
    a.col(6, 6, 10, hx("#f6ecc9"))
    a.row(11, 6, 9, IRON[1])
    a.dot(8, 12, IRON[1])
    a.outline()
    return a


def ivy(tall: int = 2) -> Art:
    """Climbing from the ground, thinning as it goes up."""
    a = Art(16, tall * 16)
    vine(a, 8, 2, tall * 16 - 1, 8, tall * 5, bare=True)
    return a


def ac_unit() -> Art:
    a = Art(16, 16)
    a.slab(2, 4, 12, 9, STEEL)
    for y in (6, 8, 10):
        a.row(y, 4, 11, STEEL[0])
    a.outline()
    a.ground(3, 13, 14, rows=1)
    return a


def barber_pole() -> Art:
    a = Art(16, 32)
    a.ball(8, 6, 3, 3, CREAM)
    a.slab(6, 9, 4, 14, CREAM)
    for i in range(18):
        for x in range(4):
            y = 9 + i - x
            if 9 <= y <= 22 and i % 6 < 2:
                a.dot(6 + x, y, BRICKRED[1])
            elif 9 <= y <= 22 and i % 6 in (3, 4):
                a.dot(6 + x, y, BLUE[1])
    a.box(5, 23, 6, 2, IRON[1])
    a.box(5, 8, 6, 1, IRON[1])
    a.outline()
    return a


def wall_set(material: str) -> Art:
    """The nine tiles of a wall as one 3x3 block, ready to look at."""
    a = Art(48, 48)
    for j, course in enumerate(COURSES):
        for i, side in enumerate("lmr"):
            a.lay(wall(material, course, side), i * 16, j * 16)
    return a


#: Which windows are painted into which walls.
WINDOWED = {m: ("sash", "shutter", "box") for m in BOARDS} | {
    "brick": ("sash", "box", "arch", "steel"), "tan": ("sash", "box", "arch", "steel"),
    "plaster": ("sash", "shutter", "box", "arch"), "ashlar": ("sash", "arch", "steel"), "timber": ("sash", "box"),
}
_WINDOW_USE = {
    "sash": "sash window", "shutter": "sash with shutters", "box": "sash with a window box",
    "arch": "round-headed window; civic and old commercial fronts", "steel": "factory window",
}


def _face_piece(name: str, paint, use: str) -> Piece:
    return Piece(name, paint, use, "wall")


def _mount(name: str, paint, use: str) -> Piece:
    return Piece(name, paint, use, "mount")


PIECES = [
    *[_face_piece(f"wall_{m}", partial(wall_set, m), "a wall: rows top, mid, base; columns left, middle, right") for m in MATERIALS],
    *[
        _face_piece(f"win_{kind}_{m}_{'lo' if low else 'hi'}", partial(window, kind, m, low), f"{_WINDOW_USE[kind]}; {'on the ground floor' if low else 'upstairs'}")
        for m, kinds in WINDOWED.items() for kind in kinds for low in (False, True)
    ],
    *[_mount(f"door_{c}", partial(door, c), "house door with a fanlight") for c in DOORS],
    *[_face_piece(f"door_double_{c}", partial(door_double, c), "civic double doors in a stone surround; part of the wall, so a portico can hang over them") for c in ("oak", "green", "blue", "black")],
    _face_piece("garage_door", garage_door, "a garage's whole front, one car wide"),
    _mount("bay_door_red", partial(bay_door, "red"), "firehouse bay or loading bay"),
    _mount("bay_door_green", partial(bay_door, "green"), "firehouse bay or loading bay"),
    _mount("number_plate", number_plate, "beside a house door"),
    _mount("lantern", lantern, "beside any door"),
    _mount("ivy", ivy, "old brick, two tiles tall, foot at the ground"),
    _mount("ac_unit", ac_unit, "under an upstairs window"),
    _mount("barber_pole", barber_pole, "beside a barber's door, two tiles tall"),
]
