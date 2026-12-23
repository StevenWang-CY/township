"""Millbrook Village: the Wheelhouse, a shed full of kayaks, the sign on the
bridge, and what the river has left on its banks."""

from __future__ import annotations

import math

from .brush import INK, Art, ellipse, hx, mix, polygon, ramp
from .piece import Piece, post, prop
from .plants import STONE, TIMBER
from .roofs import SHINGLES, _shingle
from .street import BLUE, BRICKRED, CREAM, GLASS, IRON, MUSTARD, PINE, STEEL
from .trees import Puff, _planted, _tree

BARN = ramp("#6b3a34", "#8d4f43", "#a86756", "#c48872")
ROOM, DEEP = hx("#3c4a55"), hx("#34404b")
#: Sycamore: bark that comes away in plates.
PLATE = ramp("#7d6f62", "#b6a68f", "#d8cbb2", "#efe6d2")


def _booth(a: Art, x: int, y: int, w: int, h: int) -> None:
    """A window seat for four, a lamp over the table, a slice of pie."""
    a.box(x, y, w, h, ROOM)
    a.box(x, y, w, h // 3, DEEP)
    cx = x + w // 2
    a.col(cx, y, y + 4, IRON[2])
    a.box(cx - 3, y + 5, 7, 3, BRICKRED[1])
    a.row(y + 8, cx - 2, cx + 2, hx("#efd9a4"))
    for x0, x1 in ((x + 1, x + 7), (x + w - 8, x + w - 2)):
        a.box(x0, y + h - 13, x1 - x0 + 1, 13, BRICKRED[1])
        a.row(y + h - 13, x0, x1, BRICKRED[2])
        a.col(x1 if x0 == x + 1 else x0, y + h - 12, y + h - 1, BRICKRED[0])
    a.box(cx - 7, y + h - 8, 15, 2, CREAM[3])
    a.box(cx - 1, y + h - 6, 3, 6, STEEL[1])
    a.box(cx - 4, y + h - 10, 3, 2, MUSTARD[2])
    a.box(cx + 3, y + h - 10, 2, 2, CREAM[2])
    for x0 in (x + w // 3 + 3, x + w - 5):
        for i in range(min(9, h - 4)):
            for k in (0, 1):
                a.dot(x0 - i + k, y + 1 + i, mix(a.get(x0 - i + k, y + 1 + i)[:3], GLASS[3], 0.28))


def wheelhouse() -> Art:
    """The Wheelhouse, nine tiles by seven: a low red boarded house that was
    the mill's counting room, a waterwheel on its end wall, booths behind
    both wide windows and a cup over the door."""
    a = Art(144, 112)
    r = SHINGLES["umber"]
    a.where(polygon([(12, 14), (136, 14), (143, 44), (1, 44)]), lambda x, y: r[3] if y < 16 else _shingle(r, x, y))
    a.box(100, 3, 11, 14, BARN[1])  # the kitchen's chimney
    a.col(100, 3, 16, BARN[3])
    a.box(98, 1, 15, 3, STONE[2])
    a.row(1, 98, 112, STONE[3])
    a.row(44, 1, 142, CREAM[3])
    a.row(45, 1, 142, CREAM[1])
    a.row(46, 2, 141, hx("#4a3a4a"))
    # a wall dormer over the door, with the sign in it
    a.where(polygon([(72, 8), (100, 34), (100, 38), (44, 38), (44, 34)]), lambda x, y: r[3] if x < 72 else r[1])
    a.where(polygon([(72, 13), (95, 35), (95, 48), (49, 48), (49, 35)]), lambda x, y: BARN[0] if y % 4 == 3 else BARN[2] if x < 72 else BARN[1])
    a.where(ellipse(72, 34, 13, 11), lambda x, y: MUSTARD[1])
    a.where(ellipse(72, 34, 11.6, 9.6), lambda x, y: PINE[0])
    for dx, dy, line in ((-5, -1, "wwwwwwww"), (-5, 0, "wwwwwwwwww"), (-5, 1, "wwwwwwww.w"), (-5, 2, "wwwwwwwwww"), (-4, 3, "wwwwww"), (-6, 5, "cccccccccccc")):
        for i, ch in enumerate(line):
            if ch != ".":
                a.dot(72 + dx + i, 35 + dy, CREAM[3] if ch == "w" else CREAM[1])
    for dx, dy in ((-3, -4), (-2, -5), (-3, -6), (1, -4), (2, -5), (1, -6)):
        a.dot(72 + dx, 35 + dy, CREAM[2])
    for y in range(47, 111):  # boards
        for x in range(6, 138):
            a.dot(x, y, BARN[0] if y % 4 == 3 else BARN[2] if y % 4 == 0 else BARN[1])
    a.box(6, 47, 132, 3, mix(BARN[0], INK, 0.3))
    for x0, w in ((6, 3), (135, 3)):
        a.box(x0, 47, w, 64, CREAM[1])
        a.col(x0, 47, 110, CREAM[3])
    a.box(6, 102, 132, 9, STONE[1])
    for x in range(8, 137):
        if (x + (5 if x % 3 else 0)) % 11 == 0:
            a.col(x, 103, 109, STONE[0])
    a.row(102, 6, 137, STONE[3])
    for x0 in (20, 91):  # the windows
        a.box(x0 - 3, 60, 40, 32, mix(BARN[0], INK, 0.5))
        a.box(x0 - 2, 61, 38, 30, CREAM[3])
        _booth(a, x0, 63, 34, 25)
        a.col(x0 + 16, 63, 87, CREAM[3])
        a.col(x0 + 17, 63, 87, CREAM[1])
        a.box(x0 - 4, 91, 42, 3, STONE[3])
        a.row(93, x0 - 4, x0 + 37, STONE[0])
        a.box(x0 - 3, 56, 40, 4, PINE[1])  # a short awning
        for x in range(x0 - 3, x0 + 37):
            a.dot(x, 60, PINE[2] if (x - x0) % 6 < 3 else CREAM[2])
        a.panes.append([(x0, 63, 16, 25), (x0 + 18, 63, 16, 25)])
    a.box(62, 60, 21, 51, mix(BARN[0], INK, 0.5))  # the door
    a.box(63, 61, 19, 50, CREAM[2])
    a.box(66, 64, 13, 47, PINE[1])
    a.box(68, 67, 9, 18, GLASS[1])
    for i in range(6):
        a.dot(75 - i, 68 + i, GLASS[2])
        a.dot(74 - i, 68 + i, GLASS[2])
    a.box(68, 90, 9, 15, PINE[0])
    a.dot(77, 88, MUSTARD[2])
    a.box(70, 77, 5, 4, CREAM[3])
    a.panes.append([(68, 67, 9, 18)])
    a.box(60, 107, 25, 4, STONE[2])
    a.row(107, 60, 84, STONE[3])
    for x in (58, 86):
        a.box(x - 1, 70, 4, 6, IRON[1])
        a.box(x, 71, 2, 4, hx("#f0d9a0"))
    a.outline(skip="s")
    a.row(111, 5, 138, INK)
    return a


def waterwheel() -> Art:
    """The mill's old wheel, propped where people can see it: five tiles by
    five, its lowest buckets in a stone trough."""
    a = Art(80, 80)
    cx, cy = 40, 38
    for k in range(8):
        t = k * math.pi / 4 + 0.2
        for w in (-1, 0, 1):
            dx, dy = w * math.sin(t), -w * math.cos(t)
            a.line(
                round(cx + dx), round(cy + dy), round(cx + 31 * math.cos(t) + dx), round(cy + 31 * math.sin(t) + dy),
                TIMBER[2] if w < 1 else TIMBER[0],
            )
    for rr, c in ((34, TIMBER[1]), (33, TIMBER[2]), (32, TIMBER[2]), (31, TIMBER[0]), (25, TIMBER[1]), (24, TIMBER[2]), (23, TIMBER[0])):
        for k in range(720):
            t = k * math.pi / 360
            a.dot(round(cx + rr * math.cos(t)), round(cy + rr * math.sin(t)), c)
    for k in range(20):  # buckets between the rims
        t = k * math.pi / 10
        a.line(round(cx + 25 * math.cos(t)), round(cy + 25 * math.sin(t)), round(cx + 33 * math.cos(t + 0.1)), round(cy + 33 * math.sin(t + 0.1)), TIMBER[0])
    a.disc(cx, cy, 5, 5, IRON[1])
    a.disc(cx - 0.5, cy - 0.5, 3, 3, IRON[2])
    a.box(12, 68, 56, 9, STONE[1])
    a.row(68, 12, 67, STONE[3])
    a.row(69, 12, 67, STONE[2])
    for x in range(16, 68, 9):
        a.col(x, 70, 76, STONE[0])
    a.outline()
    a.ground(13, 67, 78)
    return a


def paddle_shed() -> Art:
    """Nell's shed on the green: rebuilt out of the old one, open in front,
    boats in racks. Seven tiles by five."""
    a = Art(112, 80)
    a.where(polygon([(4, 6), (104, 2), (111, 22), (1, 22)]), lambda x, y: STEEL[2] if (x % 7) < 3 else STEEL[1] if (x % 7) < 6 else STEEL[0])
    a.row(22, 1, 110, STEEL[3])
    a.row(23, 1, 110, INK)
    for y in range(24, 78):
        for x in range(5, 107):
            a.dot(x, y, TIMBER[0] if x % 8 == 7 else TIMBER[2] if x % 8 == 0 else TIMBER[1])
    a.box(12, 27, 64, 49, hx("#3a3436"))
    for k, (c, y) in enumerate(((BLUE, 32), (MUSTARD, 42), (BRICKRED, 52), (PINE, 62))):  # kayaks, end to end on pegs
        x0 = 16 + (k % 2) * 3
        a.where(
            polygon([(x0, y + 3), (x0 + 9, y), (x0 + 45, y), (x0 + 55, y + 3), (x0 + 45, y + 6), (x0 + 9, y + 6)]),
            lambda i, j, c=c, y=y: c[3] if j < y + 1 else c[2] if j < y + 4 else c[1],
        )
        a.box(x0 + 23, y + 1, 8, 2, INK)
        for x in (24, 62):
            a.col(x, y + 6, y + 8, TIMBER[2])
    for i, x in enumerate((82, 86, 90)):  # paddles against the wall
        a.col(x, 34, 70, TIMBER[3])
        a.box(x - 1, 30, 3, 7, (BRICKRED, BLUE, MUSTARD)[i][2])
        a.box(x - 1, 68, 3, 6, (BRICKRED, BLUE, MUSTARD)[i][1])
    a.box(96, 34, 9, 12, CREAM[2])  # the price of an hour
    for y in (37, 40, 43):
        a.row(y, 98, 102, BLUE[1])
    for x in (5, 76, 104):
        a.box(x, 24, 3, 54, TIMBER[2])
        a.col(x, 24, 77, TIMBER[3])
    a.outline(skip="s")
    a.row(78, 5, 106, INK)
    a.row(79, 6, 106, (*hx("#34283a"), 78))
    return a


def limit_sign() -> Art:
    """EIGHT TONS, as a picture: a lorry on a sagging line, and the figure."""
    a = Art(16, 48)
    a.box(7, 20, 2, 25, STEEL[1])
    a.col(7, 20, 44, STEEL[3])
    a.box(1, 2, 14, 21, INK)
    a.box(2, 3, 12, 19, CREAM[3])
    a.box(3, 6, 6, 4, INK)
    a.box(9, 7, 3, 3, INK)
    a.dot(4, 10, INK)
    a.dot(5, 10, INK)
    a.dot(10, 10, INK)
    for x in range(3, 13):
        a.dot(x, 12 + (1 if 5 < x < 10 else 0), BRICKRED[1])
    for y, row in enumerate((".www.", "w...w", ".www.", "w...w", ".www.")):
        for x, ch in enumerate(row):
            if ch == "w":
                a.dot(5 + x, 15 + y, INK)
    a.outline()
    a.ground(5, 11, 46, rows=1)
    return a


def gauge() -> Art:
    """The board that says how high the river is: white, marked in feet, a
    bolt at the flood of 1955."""
    a = Art(16, 48)
    a.box(5, 3, 6, 42, CREAM[3])
    a.col(10, 3, 44, CREAM[1])
    for i, y in enumerate(range(5, 44, 4)):
        a.row(y, 5, 8 if i % 2 else 7, INK)
    a.box(4, 12, 8, 2, BRICKRED[1])
    a.box(5, 37, 6, 8, (*hx("#6f8d8f"), 255))
    a.outline()
    return a


def flat_rock() -> Art:
    """The rock everybody sits on: four tiles by two, level as a table."""
    a = Art(64, 32)
    g = ramp("#6a6464", "#8f8882", "#b3aba0", "#d2cabc")
    a.where(polygon([(4, 14), (13, 7), (35, 4), (55, 8), (61, 15), (55, 20), (30, 22), (9, 20)]), lambda x, y: g[3] if y < 9 and x < 40 else g[2])
    a.where(polygon([(3, 15), (9, 19), (30, 21), (55, 19), (61, 15), (59, 24), (48, 28), (16, 28), (5, 24)]), lambda x, y: g[1] if y < 25 else g[0])
    for x0, y0, x1, y1 in ((20, 21, 23, 28), (43, 20, 40, 28), (30, 8, 44, 10), (14, 12, 22, 13)):
        a.line(x0, y0, x1, y1, g[0] if y1 > 20 else g[1])
    for x, y in ((12, 15), (13, 15), (48, 12), (49, 13), (27, 16)):
        a.dot(x, y, hx("#a3a878"))
    a.outline()
    a.ground(6, 57, 29)
    return a


def sycamore() -> Art:
    """The big one by the dam, its bark in patches like a map."""
    a = _tree(
        96, 112, "maple", 71,
        [
            Puff(48, 15, 17, 11), Puff(28, 23, 15, 11), Puff(68, 23, 15, 11), Puff(48, 31, 19, 12), Puff(14, 36, 11, 10), Puff(82, 36, 11, 10),
            Puff(30, 43, 14, 10), Puff(66, 43, 14, 10), Puff(18, 53, 10, 7), Puff(79, 53, 10, 7), Puff(48, 47, 12, 8),
        ],
        trunk=11, top=50, bark=PLATE, limbs=[(45, 82, 26, 50, 6, 4), (52, 82, 70, 50, 6, 4), (48, 78, 48, 48, 6, 4)],
        boughs=[(48, 56, 47, 14), (38, 54, 26, 28), (58, 54, 70, 28), (32, 54, 14, 40), (64, 54, 82, 40)], shade=28, rough=0.17, ragged=0.2,
    )
    for x, y, w, h in ((44, 66, 3, 6), (49, 74, 4, 5), (43, 84, 3, 6), (48, 92, 5, 4), (44, 98, 3, 4), (34, 62, 3, 4), (62, 60, 3, 4)):
        for j in range(h):
            for i in range(w):
                if a.get(x + i, y + j)[:3] in PLATE:
                    a.dot(x + i, y + j, PLATE[0] if (i + j) % 3 else PLATE[1])
    return a


PIECES: list[Piece] = [
    Piece("wheelhouse", wheelhouse, "the Wheelhouse Diner, whole; its two upper rows are roof", "roof"),
    prop("waterwheel", waterwheel, "the old mill's wheel, on its own trough"),
    Piece("paddle_shed", paddle_shed, "a boat shed open to the front, whole; its upper row is roof", "roof"),
    post("limit_sign", limit_sign, "before a bridge that will not take a lorry"),
    prop("gauge", gauge, "bolted to a bridge's downstream rail", solid=None),
    prop("flat_rock", flat_rock, "at the edge of a river"),
    _planted("sycamore", sycamore, "a great riverbank tree in patched bark"),
]
