"""What gives a house a face: a gable to the street, a porch to sit on, a
stoop, a tank on the roof.

A gable is laid over a roof with ``MapCanvas.over`` and stands on the wall's
first row. A porch is a set of three columns by three rows (posts and the end
of its roof, one tile to repeat) hung over the ground floor, so the door and
the windows show between its posts.
"""

from __future__ import annotations

from functools import partial

from .brush import INK, Art, hx, mix, polygon, sink
from .piece import Piece, flat
from .plants import STONE, TIMBER
from .roofs import SHINGLES
from .street import CREAM, GLASS, IRON
from .walls import BEAM, BOARDS, _face, door, wall

#: Which walls are gabled under which roofs.
GABLES = (
    ("timber", "slate"), ("timber", "umber"), ("white", "slate"), ("white", "moss"), ("cream", "umber"), ("sage", "slate"),
    ("blue", "slate"), ("butter", "umber"), ("clay", "slate"), ("brick", "slate"), ("tan", "umber"),
)
SHADOW = hx("#4a3a4a")


def gable(material: str, roof: str, w: int = 4) -> Art:
    """A steep front gable, ``w`` tiles wide and three high: the wall runs up
    into it, boards along its edges, an attic window under the point."""
    wide, tall = w * 16, 48
    a = Art(wide, tall)
    r = SHINGLES[roof]
    cx = wide / 2
    lean = (tall - 3) / (cx - 1)
    a.where(polygon([(cx, 0), (wide, tall - 1), (wide, tall), (0, tall), (0, tall - 1)]), lambda x, y: INK)
    a.where(polygon([(cx, 1.6), (wide - 1.4, tall), (1.4, tall)]), lambda x, y: r[3] if x < cx else r[1])
    a.where(polygon([(cx, 6), (wide - 5, tall), (5, tall)]), lambda x, y: CREAM[3] if x < cx else CREAM[1])
    a.where(polygon([(cx, 10), (wide - 8.4, tall), (8.4, tall)]), lambda x, y: SHADOW)
    a.where(polygon([(cx, 13), (wide - 10.6, tall), (10.6, tall)]), lambda x, y: _face(material, x, y))
    if material == "timber":  # posts, a collar beam, two braces
        def beam(x: int, y: int, c) -> None:
            if a.get(x, y)[:3] not in (CREAM[3], CREAM[1], INK, SHADOW, r[3], r[1]) and a.solid(x, y):
                a.dot(x, y, c)
        for y in range(12, tall):
            for x in (round(cx) - 15, round(cx) + 13):
                beam(x, y, BEAM[1])
                beam(x + 1, y, BEAM[0])
        for x in range(wide):
            beam(x, 31, BEAM[1])
            beam(x, 32, BEAM[0])
            beam(x, tall - 2, BEAM[1])
            beam(x, tall - 1, BEAM[0])
        for i in range(14):
            for s in (-1, 1):
                x = round(cx) + s * (7 + i)
                beam(x, 34 + i, BEAM[1])
                beam(x + 1, 34 + i, BEAM[0])
    y0 = 22 if material != "timber" else 19
    x0 = round(cx) - 4
    a.box(x0 - 2, y0 - 2, 12, 13, sink(BOARDS["white"][0], 0.5))
    a.box(x0 - 1, y0 - 1, 10, 11, BOARDS["white"][3])
    a.box(x0, y0, 8, 9, GLASS[1])
    a.row(y0, x0, x0 + 7, GLASS[0])
    a.col(x0 + 3, y0, y0 + 8, BOARDS["white"][3])
    a.col(x0 + 4, y0, y0 + 8, BOARDS["white"][1])
    for i in range(3):
        a.dot(x0 + 2 - i, y0 + 2 + i, GLASS[2])
        a.dot(x0 + 7 - i, y0 + 2 + i, GLASS[2])
    a.box(x0 - 2, y0 + 10, 12, 2, BOARDS["white"][3])
    a.row(y0 + 11, x0 - 2, x0 + 9, BOARDS["white"][0])
    del lean
    return a


def porch(roof: str) -> Art:
    """The front porch: a lean-to roof, turned posts, a rail and a floor of
    boards. Three tiles by three; the middle column repeats, and ``porch_way``
    opens the rail at the door."""
    a = Art(48, 48)
    r = SHINGLES[roof]
    white = BOARDS["white"]
    for y in range(9, 19):  # the lean-to
        inset = max(0, 13 - y) if y < 13 else 0
        for x in range(inset, 48 - inset):
            c = r[2] if (y - 9) % 4 == 0 else r[1] if (x + (y // 4) * 4) % 8 != 7 else mix(r[0], r[1], 0.5)
            a.dot(x, y, r[3] if y == 9 else c)
    a.row(8, 5, 42, INK)
    a.row(19, 0, 47, white[3])
    a.row(20, 0, 47, white[2])
    a.row(21, 0, 47, white[0])
    a.row(22, 0, 47, sink(white[0], 0.6))
    for x in range(48):  # the shade under it, light enough to see the door by
        for y, k in ((23, 96), (24, 78), (25, 60), (26, 44), (27, 30)):
            if a.get(x, y)[3] == 0:
                a.dot(x, y, (*hx("#34283a"), k))
    for x in (1, 44):  # posts
        a.box(x, 22, 3, 24, white[2])
        a.col(x, 22, 45, white[3])
        a.col(x + 2, 22, 45, white[0])
        a.row(23, x - (1 if x > 1 else 0), x + 3, white[3])
    for x in range(4, 44, 3):  # the rail
        a.col(x, 37, 43, white[2])
        a.col(x + 1, 37, 43, white[0])
    a.row(35, 4, 43, white[3])
    a.row(36, 4, 43, white[1])
    a.row(44, 0, 47, TIMBER[3])
    a.row(45, 0, 47, TIMBER[2])
    a.row(46, 0, 47, TIMBER[1])
    a.row(47, 0, 47, INK)
    for y in range(9, 48):
        if a.get(0, y)[3] == 255:
            a.dot(0, y, INK if y < 23 or y > 43 else a.get(0, y))
        if a.get(47, y)[3] == 255:
            a.dot(47, y, INK if y < 23 or y > 43 else a.get(47, y))
    return a


def porch_way(roof: str) -> Art:
    """The same, a tile wide, with no rail: where the steps come up."""
    whole = porch(roof)
    a = Art(16, 48)
    for y in range(48):
        for x in range(16):
            c = whole.get(16 + x, y)
            if 34 <= y <= 43:
                continue
            a.dot(x, y, c if c[3] else None)
    return a


def stoop() -> Art:
    """Brownstone steps with iron rails, up to a walk-up's door: two tiles by
    one, on the pavement."""
    a = Art(32, 16)
    for i, y in enumerate((0, 4, 8)):
        a.box(4 - i, y, 24 + 2 * i, 4, STONE[2])
        a.row(y, 4 - i, 27 + i, STONE[3])
        a.row(y + 3, 4 - i, 27 + i, STONE[0])
    a.row(12, 2, 29, INK)
    a.row(13, 3, 28, (*hx("#34283a"), 78))
    for x in (1, 29):
        a.box(x, 0, 2, 12, IRON[1])
        a.row(0, x, x + 1, IRON[3])
    return a


def water_tank() -> Art:
    """The barrel on every old roof downtown: cedar staves, iron hoops, a
    witch's hat. Three tiles by four, its legs on the roof."""
    a = Art(48, 64)
    for x0, x1 in ((12, 10), (24, 24), (35, 37)):
        a.line(x0, 40, x1, 61, IRON[1])
        a.line(x0 + 1, 40, x1 + 1, 61, IRON[0])
    a.line(12, 58, 36, 44, IRON[2])
    a.line(12, 44, 36, 58, IRON[2])
    a.row(41, 8, 39, IRON[0])
    a.row(40, 8, 39, IRON[2])
    for x in range(9, 39):
        k = (x - 9) / 29
        c = TIMBER[3] if k < 0.18 else TIMBER[2] if k < 0.5 else TIMBER[1] if k < 0.85 else TIMBER[0]
        for y in range(16, 40):
            a.dot(x, y, mix(c, TIMBER[0], 0.35) if (x - 9) % 4 == 3 else c)
    for y in (18, 25, 32, 38):
        a.row(y, 9, 38, IRON[2])
        a.row(y + 1, 9, 38, mix(TIMBER[0], IRON[0], 0.4))
    a.where(polygon([(24, 2), (42, 17), (6, 17)]), lambda x, y: SHINGLES["slate"][2] if x + y * 0.4 < 25 else SHINGLES["slate"][1])
    a.row(16, 6, 41, SHINGLES["slate"][0])
    a.box(23, 0, 2, 3, IRON[1])
    a.outline()
    return a


def entry(colour: str, material: str) -> Art:
    """A front door as part of its wall, so a porch can hang over it."""
    a = Art(32, 32)
    for i in range(2):
        a.lay(wall(material, "mid", "m"), i * 16, 0)
        a.lay(wall(material, "base", "m"), i * 16, 16)
    a.lay(door(colour), 0, 0)
    return a


#: Doors behind porches: colour and wall.
ENTRIES = (
    ("red", "white"), ("green", "white"), ("black", "white"), ("blue", "cream"), ("red", "cream"), ("oak", "sage"), ("red", "sage"),
    ("red", "blue"), ("oak", "blue"), ("green", "butter"), ("blue", "butter"), ("black", "clay"), ("green", "clay"),
)
#: Roof colours a porch comes in.
PORCH_ROOFS = ("slate", "umber", "moss")

PIECES = [
    *[Piece(f"gable_{m}_{r}", partial(gable, m, r), "a front gable: lay it over a roof three rows deep, foot on the wall", "roof") for m, r in GABLES],
    *[Piece(f"porch_{r}", partial(porch, r), "a front porch: left, one tile to repeat, right", "mount") for r in PORCH_ROOFS],
    *[Piece(f"porch_way_{r}", partial(porch_way, r), "the porch where the steps come up", "mount") for r in PORCH_ROOFS],
    *[Piece(f"entry_{c}_{m}", partial(entry, c, m), "a house door in its wall, for behind a porch", "wall") for c, m in ENTRIES],
    flat("stoop", stoop, "steps up to a walk-up; two tiles on the pavement"),
    Piece("water_tank", water_tank, "a cedar tank on a flat roof, three tiles by four", "roof"),
]
