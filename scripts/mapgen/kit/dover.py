"""Dover: the restaurant everyone meets at, the old plant, iron stairs down
the backs of the brick."""

from __future__ import annotations

import math
import random

from .brush import INK, RGB, Art, arched, hx, mix, polygon, ramp, sink
from .foliage import LEAVES
from .piece import Piece, flat
from .plants import STONE, TERRACOTTA, TIMBER, vine
from .roofs import SHINGLES, TAR
from .street import BRICKRED, CREAM, GLASS, IRON, MUSTARD, PINE, SLATE
from .walls import ASHLAR, BRASS, BRICK, MORTAR, _face

#: La Finca's own paint: a yellow the sun has had for fourteen years, a teal
#: door, and a red clay foot.
OCHRE = ramp("#a87c44", "#cda05c", "#dfb975", "#eed197")
TEAL = ramp("#27474c", "#3d696b", "#5f8d8a", "#8fb5ab")
ROOM, DEEP = hx("#3c4a55"), hx("#34404b")


def _tile_roof(a: Art, x0: int, x1: int, y: int, deep: int = 11) -> None:
    """A strip of clay pantiles over a front: barrels of light and shade."""
    r = TERRACOTTA
    for x in range(x0, x1 + 1):
        k = (x - x0) % 6
        for j in range(deep):
            c = r[2] if k in (1, 2) else r[1] if k in (0, 3) else r[0]
            if j % 5 == 4:
                c = mix(c, r[0], 0.5)
            a.dot(x, y + j, c)
        a.dot(x, y + deep, sink(r[0], 0.6) if k < 4 else INK)
    a.row(y, x0, x1, mix(r[2], CREAM[3], 0.35))
    a.row(y - 1, x0, x1, INK)


def _hills(a: Art, x: int, y: int, w: int, h: int) -> None:
    """The painted sign: a white farmhouse under green mountains at sun-up."""
    a.box(x - 3, y - 3, w + 6, h + 6, TEAL[0])
    a.box(x - 2, y - 2, w + 4, h + 4, MUSTARD[1])
    a.row(y - 2, x - 2, x + w + 1, MUSTARD[3])
    a.row(y + h + 1, x - 2, x + w + 1, MUSTARD[0])
    sky = (hx("#a9c8c4"), hx("#c5d6c2"), hx("#e8d9b0"))
    for j in range(h):
        a.row(y + j, x, x + w - 1, sky[min(2, j * 3 // max(1, h - 5))])
    sun = (x + w * 0.72, y + h * 0.42)
    a.where(lambda px, py: math.dist((px, py), sun) < 4.6 and x <= px < x + w, lambda i, j: MUSTARD[3])
    far, near = (hx("#7f9f90"), hx("#5f8573")), (hx("#6f9560"), hx("#557d52"))
    for i in range(w):  # two ranges of mountains
        u = i / w
        top = h * (0.46 - 0.24 * math.sin(u * 5.1 + 0.7) - 0.08 * math.sin(u * 13))
        low = h * (0.80 - 0.13 * math.sin(u * 4.3 + 2.6))
        for j in range(h):
            if j >= low:
                a.dot(x + i, y + j, near[0] if j < low + 2 else near[1] if (i + j) % 5 else near[0])
            elif j >= top:
                a.dot(x + i, y + j, far[0] if j < top + 2 else far[1])
    hx0, hy = x + round(w * 0.30), y + h - 9  # the house
    a.box(hx0, hy + 4, 13, 5, CREAM[3])
    a.box(hx0 - 1, hy + 1, 15, 3, TERRACOTTA[1])
    a.row(hy, hx0 + 1, hx0 + 11, TERRACOTTA[2])
    a.box(hx0 + 5, hy + 5, 3, 4, TEAL[1])
    a.dot(hx0 + 2, hy + 6, TEAL[1])
    a.dot(hx0 + 10, hy + 6, TEAL[1])
    for px, tall in ((x + round(w * 0.55), 12), (x + round(w * 0.90), 9)):  # wax palms
        a.col(px, y + h - tall, y + h - 1, hx("#d9cdb0"))
        for dx, dy in ((-3, 1), (-2, 0), (-1, -1), (0, -1), (1, -1), (2, 0), (3, 1), (-2, 1), (2, 1)):
            if x <= px + dx < x + w:
                a.dot(px + dx, y + h - tall + dy, hx("#3f6b4d"))


def _dining_room(a: Art, x: int, y: int, w: int, h: int, kind: str) -> None:
    """Behind the glass: lamps low over laid tables, or the counter with its
    pots. It is the warm half of the picture after dark."""
    a.box(x, y, w, h, ROOM)
    a.box(x, y, w, h // 3, DEEP)
    if kind == "tables":
        for cx in (x + 8, x + w - 9):
            a.col(cx, y, y + 5, IRON[2])
            a.box(cx - 2, y + 6, 5, 2, MUSTARD[2])
            a.row(y + 8, cx - 1, cx + 1, CREAM[3])
            a.box(cx - 6, y + h - 9, 13, 2, CREAM[3])
            a.box(cx - 6, y + h - 7, 13, 4, BRICKRED[1])
            a.col(cx, y + h - 3, y + h - 1, TIMBER[0])
            a.box(cx - 1, y + h - 12, 2, 3, PINE[3])
            for bx in (cx - 9, cx + 8):
                if x <= bx < x + w:
                    a.box(bx, y + h - 12, 2, 12, TIMBER[1])
        a.box(x + w // 2 - 4, y + 5, 9, 7, TIMBER[2])  # a picture of home
        a.box(x + w // 2 - 3, y + 6, 7, 5, hx("#7d9a86"))
        a.row(y + 10, x + w // 2 - 3, x + w // 2 + 3, hx("#5b7d62"))
    else:
        a.row(y + 5, x + 2, x + w - 3, TIMBER[2])
        for i, px in enumerate(range(x + 4, x + w - 4, 6)):  # copper pots
            a.col(px, y + 6, y + 7, IRON[2])
            a.box(px - 2, y + 8, 5, 3, (TERRACOTTA[1], MUSTARD[1], TERRACOTTA[2])[i % 3])
            a.row(y + 8, px - 2, px + 2, (TERRACOTTA[2], MUSTARD[2], CREAM[1])[i % 3])
        a.box(x + 2, y + h - 10, w - 4, 2, CREAM[2])
        a.box(x + 2, y + h - 8, w - 4, 8, TIMBER[1])
        for px in range(x + 5, x + w - 6, 7):  # arepas under glass
            a.box(px, y + h - 12, 5, 2, MUSTARD[3])
            a.row(y + h - 11, px, px + 4, MUSTARD[1])
    for x0 in (x + 10, x + w - 6):
        for i in range(min(9, h - 3)):
            for k in (0, 1):
                px, py = x0 - i + k, y + 1 + i
                if x <= px < x + w:
                    a.dot(px, py, mix(a.get(px, py)[:3], GLASS[3], 0.30))


def _finca_window(a: Art, x: int, y: int, w: int, h: int, kind: str) -> None:
    """A wide window with a low arch, green shutters folded back, a sill."""
    cx = x + w / 2
    a.where(arched(cx, y + 5, w / 2 + 3, 8, y + h + 2), lambda i, j: sink(TEAL[0], 0.45))
    a.where(arched(cx, y + 5, w / 2 + 2, 7, y + h + 1), lambda i, j: TEAL[2] if i < cx else TEAL[1])
    hole = arched(cx, y + 5, w / 2, 5, y + h)
    keep = Art(a.w, a.h)
    _dining_room(keep, x, y, w, h, kind)
    a.where(hole, lambda i, j: keep.get(i, j) if keep.get(i, j)[3] else DEEP)
    for mx in (x + w // 3, x + 2 * w // 3):
        a.col(mx, y + 1, y + h - 1, TEAL[1])
        a.col(mx + 1, y + 1, y + h - 1, TEAL[0])
    a.row(y + 7, x, x + w - 1, TEAL[1])
    a.box(x - 5, y + h + 1, w + 10, 3, STONE[3])
    a.row(y + h + 3, x - 5, x + w + 4, STONE[0])
    a.panes.append([(x, y + 1, w, h - 1)])


def la_finca() -> Art:
    """La Finca, nine tiles wide and seven high: a yellow front with its sign
    painted on the parapet, pantiles over two lit windows, a teal door, and
    bougainvillea that has got as far as the roof."""
    a = Art(144, 112)
    rng = random.Random(2012)
    shape = [
        (2, 111), (2, 23), (12, 23), (12, 17), (24, 17), (33, 10), (44, 6), (58, 3), (72, 2),
        (86, 3), (100, 6), (111, 10), (120, 17), (132, 17), (132, 23), (142, 23), (142, 111),
    ]
    a.where(polygon(shape), lambda x, y: OCHRE[2] if rng.random() > 0.06 else OCHRE[3] if rng.random() < 0.5 else mix(OCHRE[1], OCHRE[2], 0.5))
    for y in range(2, 50):  # a coping that follows the curve
        for x in range(2, 142):
            if a.solid(x, y):
                up = next((k for k in range(1, 5) if not a.solid(x, y - k)), 0)
                if up:
                    a.dot(x, y, CREAM[3] if up <= 2 else CREAM[1] if up == 3 else OCHRE[0])
    _hills(a, 43, 14, 58, 24)
    for x in (22, 122):  # rosettes either side of the sign
        a.disc(x, 33, 6, 6, OCHRE[0])
        a.disc(x, 33, 5, 5, TEAL[1])
        a.disc(x, 33, 3, 3, MUSTARD[2])
        a.disc(x, 33, 1.2, 1.2, BRICKRED[1])
    _tile_roof(a, 0, 143, 48, 10)
    a.box(3, 59, 138, 3, OCHRE[1])  # its shade on the wall
    _finca_window(a, 13, 68, 35, 25, "tables")
    _finca_window(a, 96, 68, 35, 25, "counter")
    cx = 72  # the door, two leaves with glass to the waist
    a.where(arched(cx, 77, 16, 11, 110), lambda x, y: sink(TEAL[0], 0.5))
    a.where(arched(cx, 77, 15, 10, 110), lambda x, y: CREAM[2] if x < cx else CREAM[1])
    a.where(arched(cx, 77, 12, 8, 110), lambda x, y: TEAL[1])
    a.where(arched(cx, 77, 10, 6, 78), lambda x, y: GLASS[1] if (x - cx) % 6 else TEAL[2])
    a.row(79, 61, 82, TEAL[3])
    for x0 in (62, 73):
        a.box(x0, 81, 9, 15, TEAL[0])
        a.box(x0 + 1, 82, 7, 13, GLASS[1])
        for i in range(5):
            a.dot(x0 + 6 - i, 83 + i, GLASS[2])
            a.dot(x0 + 5 - i, 83 + i, GLASS[2])
        a.box(x0 + 1, 98, 7, 8, TEAL[0])
        a.row(105, x0 + 1, x0 + 7, TEAL[2])
    a.col(71, 80, 109, INK)
    a.col(72, 80, 109, TEAL[2])
    a.box(69, 94, 1, 4, BRASS)
    a.box(74, 94, 1, 4, BRASS)
    a.panes.append([(63, 82, 7, 13), (74, 82, 7, 13)])
    foot = BRICKRED
    for x0, x1 in ((3, 56), (88, 140)):  # the painted foot, panel by panel
        a.box(x0, 98, x1 - x0 + 1, 13, foot[1])
        a.row(98, x0, x1, CREAM[2])
        a.row(99, x0, x1, foot[2])
        a.row(110, x0, x1, foot[0])
        for k, px in enumerate(range(x0 + 7, x1 - 4, 12)):
            tone = (MUSTARD[2], TEAL[3], CREAM[3])[k % 3]
            a.disc(px, 105, 2.8, 2.8, tone)
            a.dot(px, 105, foot[0])
            a.dot(px - 1, 105, foot[0])
    a.box(55, 107, 34, 4, STONE[2])
    a.row(107, 55, 88, STONE[3])
    a.row(110, 55, 88, STONE[0])
    for x in (53, 90):  # lanterns
        a.row(74, x - 1, x + 1, IRON[1])
        a.box(x - 2, 75, 5, 7, IRON[1])
        a.box(x - 1, 76, 3, 5, hx("#f0d9a0"))
    a.outline(skip="s")
    a.row(111, 2, 141, INK)
    petals = LEAVES["azalea"]["summer"]
    vine(a, 136, 12, 110, 8, 44)
    for _ in range(140):  # and its flowers, thickest at the top
        y = int(9 + 84 * rng.random() ** 1.5)
        x = round(136 + rng.gauss(0, 5) - (52 - y) * 0.10)
        if 0 <= x < 143 and a.get(x, y)[3]:
            a.dot(x, y, petals[2 + rng.randrange(3)])
            a.dot(x + 1, y, petals[1 + rng.randrange(3)])
            a.dot(x, y + 1, petals[rng.randrange(1, 3)])
    return a


# -- the old plant -----------------------------------------------------------------------------------


def sawtooth() -> Art:
    """A weaving-shed roof as a 3x3 set: glass faces to the north light, one
    to a bay. Rows: the far edge, a stretch to repeat, and the brick teeth
    of the front wall."""
    a = Art(48, 48)
    iron, glass = SHINGLES["slate"], GLASS
    for y in range(48):
        for x in range(48):
            if x < 12:  # the glazed face, leaning away from us
                bar = x in (0, 11) or y % 8 == 0
                a.dot(x, y, SLATE[1] if bar else glass[2] if (x + y) % 11 in (0, 1) else glass[1])
            else:
                k = (x - 12) / 36
                c = mix(iron[3], iron[1], min(1, k * 1.2))
                if (x - 12) % 9 == 8:
                    c = mix(c, iron[0], 0.45)  # standing seams
                a.dot(x, y, c)
    a.row(0, 0, 47, INK)
    a.row(1, 0, 47, TAR[3])
    a.row(2, 0, 47, TAR[0])
    a.panes += [[(1, 3, 10, 13)], [(1, 17, 10, 15)]]
    for x in range(48):  # the teeth: high at the west, down to nothing
        top = 33 + (max(0, x - 4) * 11) // 44
        for y in range(top, 48):
            a.dot(x, y, _face("brick", x, y))
        for k, c in enumerate((INK, ASHLAR[3], ASHLAR[2], ASHLAR[0])):
            a.dot(x, top - 1 + k, c)
    a.col(0, 32, 47, INK)
    a.col(47, 42, 47, MORTAR["brick"])
    return a


def ghost_sign() -> Art:
    """Paint left on brick when a firm has gone: a gear and a lathe's arrow,
    six tiles by two."""
    a = Art(96, 32)
    pale = mix(BRICK[2], CREAM[1], 0.52)
    faint = mix(BRICK[1], CREAM[1], 0.20)
    for y in range(32):
        for x in range(96):
            a.dot(x, y, _face("brick", x, y))
    rng = random.Random(1919)

    def rub(x: int, y: int, c: RGB) -> None:
        if a.solid(x, y) and y % 4 != 3 and rng.random() > 0.24:
            a.dot(x, y, c)

    for y in range(2, 30):
        for x in range(2, 94):
            if x in (2, 3, 92, 93) or y in (2, 3, 28, 29):
                rub(x, y, pale)
            elif rng.random() < 0.55:
                rub(x, y, faint)
    for y in range(32):
        for x in range(96):
            d = math.dist((x + 0.5, y + 0.5), (22, 16))
            tooth = (math.degrees(math.atan2(y + 0.5 - 16, x + 0.5 - 22)) % 45) < 24
            if 4 < d < 8.6 or (8.6 <= d < 11.4 and tooth):
                rub(x, y, pale)
    for x0, x1, y, t in ((42, 88, 8, 3), (42, 78, 15, 2), (42, 84, 21, 2)):  # lines of lettering, past reading
        x = x0
        while x < x1:
            w = rng.choice((3, 4, 4, 5))
            for j in range(t):
                for i in range(w):
                    rub(x + i, y + j, pale)
            x += w + 2
    return a


def fire_escape() -> Art:
    """Iron landings under two floors of windows and the stairs between them;
    two tiles wide, five high, hung on a brick wall."""
    a = Art(32, 80)
    r = IRON
    for y in (26, 58):  # landings
        a.row(y, 1, 30, r[1])
        a.row(y + 1, 1, 30, r[0])
        for x in range(2, 30, 3):
            a.dot(x, y + 2, r[0])
        a.row(y - 9, 1, 30, r[2])
        for x in range(1, 32, 3):
            a.col(x, y - 9, y - 1, r[2] if x % 2 else r[1])
    for x0, y0, x1, y1 in ((6, 28, 24, 56), (24, 60, 24, 76)):
        for d in (0, 5):
            a.line(x0 + d if x0 != x1 else x0 + d // 2, y0, x1 + d if x0 != x1 else x1 + d // 2, y1, r[1])
        for k in range(1, 9):
            t = k / 9
            x, y = round(x0 + (x1 - x0) * t), round(y0 + (y1 - y0) * t)
            a.row(y, x, x + (5 if x0 != x1 else 2), r[2])
    a.row(9, 4, 27, r[1])
    a.col(4, 9, 25, r[1])
    a.col(27, 9, 25, r[1])
    return a


def crack() -> Art:
    """The slab outside La Finca that nobody has come to mend: a break right
    across it, a corner sunk, a weed in the gap."""
    a = Art(16, 16)
    dark, lip = hx("#756c61"), hx("#e3ddce")
    run = [
        (1, 0), (2, 1), (2, 2), (3, 3), (4, 3), (5, 4), (5, 5), (6, 6), (7, 6), (8, 7),
        (9, 7), (9, 8), (10, 9), (11, 9), (12, 10), (12, 11), (13, 12), (14, 13), (15, 13),
    ]
    for x, y in run:
        a.dot(x + 1, y, lip)
    for y in range(8, 14):  # the sunk corner
        for x in range(2, 9):
            if x + y > 12 and x - y < -2 and (x, y) not in run:
                a.dot(x, y, (*dark, 60))
    for x, y in [*run, (8, 8), (7, 9), (7, 10), (6, 11), (5, 12), (4, 13)]:
        a.dot(x, y, dark)
    for x, y in ((6, 9), (5, 8), (6, 8), (8, 10), (9, 9)):
        a.dot(x, y, hx("#7f9a5a"))
    return a


PIECES: list[Piece] = [
    Piece("la_finca", la_finca, "La Finca, whole; its two top rows are parapet", "roof"),
    Piece("sawtooth", sawtooth, "a north-light roof: a 3x3 set, far edge, a row to repeat, the brick teeth of the front", "roof"),
    Piece("ghost_sign", ghost_sign, "a firm's name fading off a brick wall; lay it on ``wall_brick``", "wall"),
    Piece("fire_escape", fire_escape, "iron stairs down two floors of a brick front", "mount"),
    flat("crack", crack, "a broken paving slab"),
]
