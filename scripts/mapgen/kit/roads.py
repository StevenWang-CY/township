"""The street itself: asphalt, pavement, paint and rails.

Asphalt and pavement are autotiles, laid out as ``ground.ORDER`` says. A
pavement stands a hand's breadth above the road, so its south side shows a
face and its north side only an edge. It comes in three stones, so that a
visitor knows by the ground which town this is: concrete slabs, brick, and
bluestone.
"""

from __future__ import annotations

import random
from functools import partial

from .brush import INK, RGB, Art, hx, mix, ramp
from .ground import CONCRETE, ORDER, THIN, autotile, rim
from .piece import Piece, flat
from .plants import STONE
from .street import CREAM, IRON, MUSTARD, STEEL

ROAD = ramp("#625b53", "#6f685e", "#746d63", "#7b746a")
LINE = ramp("#b9a98a", "#d9ccaf", "#e9dfc6")
BALLAST = ramp("#6f6a67", "#87817a", "#9b948a", "#b3aca0")
SLEEPER = ramp("#4a3b36", "#5f4c44", "#735e53")
#: Where the kerb meets the road, and where a lawn meets the pavement.
KERB = hx("#544c49")
RADIUS = 5
#: What a town paves with, each a face, a joint, the stone and its light.
SLABS: dict[str, tuple[RGB, ...]] = {
    "slab": CONCRETE,
    "brick": ramp("#87695c", "#a98a78", "#b9998a", "#cdb3a2"),
    "blue": ramp("#7d828a", "#9ba0a3", "#aeb2b1", "#c6c9c4"),
}
#: The clay of an infield.
CLAY = ramp("#9a6f52", "#b48864", "#c39a75", "#d3b08c")


def _asphalt(a: Art, seed: int) -> None:
    rng = random.Random(seed)
    for y in range(16):
        for x in range(16):
            n = rng.random()
            a.dot(x, y, ROAD[1] if n < 0.13 else ROAD[3] if n > 0.90 else ROAD[2])


def _slab(a: Art, seed: int, stone: str = "slab") -> None:
    """One tile of a pavement: a square of concrete, four courses of brick,
    or two bluestones, one of them turned."""
    rng = random.Random(seed)
    r = SLABS[stone]
    joint = mix(r[1], r[0], 0.35)
    for y in range(16):
        for x in range(16):
            n = rng.random()
            a.dot(x, y, r[1] if n < 0.05 else r[3] if n > 0.94 else r[2])
    if stone == "brick":
        for y in range(16):
            course = y // 4
            for x in range(16):
                shift = 4 if course % 2 else 0
                pick = random.Random(seed * 97 + course * 13 + ((x + shift) % 16) // 8).random()
                if y % 4 == 3 or (x + shift) % 8 == 7:
                    a.dot(x, y, mix(r[1], r[2], 0.35))
                else:
                    a.dot(x, y, mix(r[1], r[2], 0.55) if pick < 0.3 else mix(r[2], r[3], 0.3) if pick > 0.75 else r[2])
        return
    if stone == "blue":
        cut = 7 if seed % 2 else 10
        for y in range(16):
            for x in range(16):
                warm = mix(r[1], r[2], 0.62) if (x < cut) == (seed % 4 < 2) else mix(r[2], r[3], 0.22)
                if rng.random() < 0.9:
                    a.dot(x, y, warm)
        a.col(cut, 0, 15, joint)
    a.row(15, 0, 15, joint)
    a.col(15, 0, 15, joint)


def asphalt(piece: str) -> Art:
    a = Art(16, 16)
    _asphalt(a, 40 + ORDER.index(piece))
    if piece.isdigit():
        return a
    for y in range(16):
        for x in range(16):
            d = rim(piece, x, y, RADIUS)
            a.dot(x, y, (0, 0, 0, 0) if d < 0 else KERB if d < 1 else ROAD[0] if d < 2 else a.get(x, y))
    return a


def pavement(piece: str, stone: str = "slab") -> Art:
    a = Art(16, 16)
    r = SLABS[stone]
    _slab(a, 80 + (*ORDER, *THIN).index(piece), stone)
    if piece.isdigit():
        return a
    south = "s" in piece.removeprefix("in_")
    for y in range(16):
        for x in range(16):
            d = rim(piece, x, y, RADIUS)
            low = rim(piece, x, y + 3, RADIUS) if south else 9.0
            c: RGB | tuple = a.get(x, y)
            if d < 0:
                c = (0, 0, 0, 0)
            elif d < 1:
                c = KERB
            elif south and low < 1:  # the kerb's face
                c = r[0]
            elif d < 2 or (south and low < 2):
                c = r[3]
            a.dot(x, y, c)
    return a


#: The four plain tiles of each stone and of asphalt, for ``painted.py``:
#: a curve painted with them meets the squares without a seam.
_FILLS: dict[str, list[Art]] = {}


def _fill(stone: str, x: int, y: int) -> RGB:
    if stone not in _FILLS:
        _FILLS[stone] = [asphalt(str(i)) if stone == "asphalt" else pavement(str(i), stone) for i in range(4)]
    tx, ty = x // 16, y // 16
    return _FILLS[stone][(tx * 7 + ty * 13 + (tx * ty) % 5) % 4].get(x % 16, y % 16)[:3]


def asphalt_texel(x: int, y: int) -> RGB:
    """Plain road at texel (x, y) of the map."""
    return _fill("asphalt", x, y)


def slab_texel(stone: str, x: int, y: int) -> RGB:
    return _fill(stone, x, y)


def clay_texel(x: int, y: int, d: int) -> RGB:
    """Raked infield clay, ``d`` texels in from the grass."""
    n = random.Random(x * 8191 + y * 131).random()
    if d <= 2:
        return CLAY[0] if n < 0.5 else CLAY[1]
    return CLAY[1] if n < 0.08 or (y % 6 == 0 and n < 0.5) else CLAY[3] if n > 0.94 else CLAY[2]


def _worn(a: Art, x: int, y: int, rng: random.Random, c=LINE) -> None:
    """Road paint, rubbed thin in places."""
    n = rng.random()
    a.dot(x, y, c[0] if n < 0.10 else c[1] if n < 0.55 else c[2])


def zebra(across: str) -> Art:
    """Bars across a street that runs ``h`` (east-west) or ``v``."""
    a = Art(16, 16)
    _asphalt(a, 21)
    rng = random.Random(7)
    for k in (1, 9):
        for i in range(k, k + 5):
            for j in range(16):
                _worn(a, j if across == "h" else i, i if across == "h" else j, rng)
    return a


def dash(way: str, edge: bool = False) -> Art:
    """A length of centre line. A road an odd number of tiles wide has its
    middle inside a tile; an even one has it on the ``edge`` between two."""
    a = Art(16, 16)
    _asphalt(a, 22)
    rng = random.Random(9)
    for i in range(3, 13):
        for j in (14, 15) if edge else (7, 8):
            _worn(a, i if way == "h" else j, j if way == "h" else i, rng, (MUSTARD[1], MUSTARD[2], MUSTARD[2]))
    return a


def stall(sides: str) -> Art:
    """A parking space's lines: ``w`` down its west side, ``n`` along its
    north side, ``nw`` both."""
    a = Art(16, 16)
    _asphalt(a, 23)
    rng = random.Random(4)
    for i in range(16):
        if "w" in sides:
            _worn(a, 0, i, rng)
        if "n" in sides:
            _worn(a, i, 0, rng)
    return a


def _by_the_kerb(seed: int) -> Art:
    """The road's last tile before a kerb on its south side. Mirror it
    top to bottom for the north side."""
    a = Art(16, 16)
    _asphalt(a, seed)
    a.row(14, 0, 15, ROAD[0])
    a.row(15, 0, 15, KERB)
    return a


def drain() -> Art:
    a = _by_the_kerb(24)
    a.box(2, 7, 12, 7, INK)
    for x in range(3, 13, 2):
        a.col(x, 8, 12, IRON[2])
    a.row(6, 2, 13, ROAD[3])
    return a


def bay() -> Art:
    """One end of a parking space along the street."""
    a = _by_the_kerb(27)
    rng = random.Random(6)
    for y in range(2, 14):
        _worn(a, 7, y, rng)
        _worn(a, 8, y, rng)
    for x in range(3, 13):
        _worn(a, x, 2, rng)
        _worn(a, x, 3, rng)
    return a


def manhole() -> Art:
    a = Art(16, 16)
    _asphalt(a, 25)
    a.disc(8, 8, 5, 4.5, IRON[1])
    a.disc(8, 8, 4, 3.5, IRON[2])
    for x, y in ((6, 6), (9, 6), (7, 8), (10, 8), (6, 10), (9, 10)):
        a.dot(x, y, IRON[1])
    return a


# -- rails ---------------------------------------------------------------------------------


def _ballast(a: Art, seed: int) -> None:
    rng = random.Random(seed)
    for y in range(a.h):
        for x in range(a.w):
            a.dot(x, y, BALLAST[rng.choice((1, 1, 2, 2, 2, 3))])
    for _ in range(a.w * a.h // 18):  # stones, not noise
        x, y = rng.randrange(a.w), rng.randrange(a.h)
        a.dot(x, y, BALLAST[3])
        if x + 1 < a.w and y + 1 < a.h:
            a.dot(x + 1, y + 1, BALLAST[0])


def _rails(a: Art) -> None:
    for y in (11, 35):
        a.row(y - 1, 0, a.w - 1, STEEL[3])
        a.row(y, 0, a.w - 1, STEEL[1])
        a.row(y + 1, 0, a.w - 1, INK)


def ballast() -> Art:
    """The bed beside the track as a 3x3 set, spilling a little at the rim."""
    a = Art(48, 48)
    _ballast(a, 3)
    rng = random.Random(8)
    for side in range(4):
        depth = 3
        for i in range(48):
            if i % 3 == 0:
                depth = max(1, min(5, depth + rng.choice((-1, 0, 1))))
            deep = depth if 3 < i % 16 < 13 else 3  # every tile meets the next at the same depth
            for d in range(deep + 1):
                x, y = ((i, d), (i, 47 - d), (d, i), (47 - d, i))[side]
                a.dot(x, y, BALLAST[0] if d == deep else (0, 0, 0, 0))
        for _ in range(9):  # strays
            i, d = rng.randrange(2, 45), rng.randrange(0, 2)
            x, y = ((i, d), (i, 46 - d), (d, i), (46 - d, i))[side]
            a.box(x, y, 2, 1, BALLAST[3])
            a.box(x, y + 1, 2, 1, BALLAST[0])
    return a


def track() -> Art:
    """A stretch of railway at its real gauge: one tile long, three across."""
    a = Art(16, 48)
    _ballast(a, 5)
    for x0 in (2, 10):
        a.box(x0, 3, 4, 41, SLEEPER[1])
        a.col(x0, 3, 43, SLEEPER[2])
        a.col(x0 + 3, 3, 43, SLEEPER[0])
        a.row(44, x0, x0 + 3, BALLAST[0])
    _rails(a)
    return a


def crossing() -> Art:
    """The same rails let into a street."""
    a = Art(16, 48)
    for j in range(3):
        t = Art(16, 16)
        _asphalt(t, 26 + j)
        a.lay(t, 0, j * 16)
    for y in (6, 19, 27, 40):
        a.row(y, 0, 15, ROAD[0])
    _rails(a)
    return a


def buffer_stop() -> Art:
    """Where the line ends."""
    a = Art(16, 48)
    for y in (9, 33):
        a.box(4, y, 9, 4, hx("#994c41"))
        a.row(y, 4, 12, hx("#bd7160"))
        a.row(y + 3, 4, 12, hx("#6e322e"))
    a.box(3, 6, 5, 34, hx("#994c41"))
    a.col(3, 6, 39, hx("#bd7160"))
    a.col(7, 6, 39, hx("#6e322e"))
    for y in range(8, 38, 8):
        a.box(3, y, 5, 4, CREAM[2])
        a.col(7, y, y + 3, CREAM[0])
    a.outline()
    return a


# -- over water ---------------------------------------------------------------------------


def bridge() -> Art:
    """A stone bridge that carries a path east and west: a 3x4 set, ends and
    a middle to repeat. Rows: far parapet, two of roadway, near parapet over
    the arch."""
    a = Art(48, 64)
    rng = random.Random(77)
    for y in range(12, 50):  # setts
        for x in range(48):
            course = (y - 12) // 6
            joint = (y - 12) % 6 == 5 or (x + (4 if course % 2 else 0)) % 8 == 7
            a.dot(x, y, CONCRETE[1] if joint else CONCRETE[3] if rng.random() < 0.10 else CONCRETE[2])
    for y0, tall in ((2, 12), (46, 12)):  # parapets: a coping and a face
        a.box(0, y0, 48, 4, STONE[3])
        a.row(y0 + 3, 0, 47, STONE[2])
        for y in range(y0 + 4, y0 + tall):
            for x in range(48):
                shift = 6 if ((y - y0) // 4) % 2 else 0
                a.dot(x, y, STONE[0] if (y - y0) % 4 == 3 or (x + shift) % 12 == 11 else STONE[1])
        a.row(y0 - 1, 0, 47, INK)
        for x in range(11, 48, 16):
            a.col(x, y0, y0 + 3, STONE[1])
    a.row(14, 0, 47, mix(CONCRETE[1], INK, 0.35))
    a.row(15, 0, 47, mix(CONCRETE[2], INK, 0.18))
    for x in range(48):  # the near side: arches over the water, one to a tile
        k = abs((x % 16) + 0.5 - 8)
        for y in range(58, 64):
            a.dot(x, y, STONE[1] if y - 58 < 2 + max(0.0, k - 4) * 1.6 else hx("#34424d"))
    for x, d in ((0, 1), (47, -1)):  # piers at either end
        a.box(min(x, x + 7 * d), 1, 8, 13, STONE[2])
        a.box(min(x, x + 7 * d), 45, 8, 19, STONE[2])
        for y0, y1 in ((1, 13), (45, 63)):
            a.row(y0, min(x, x + 7 * d), max(x, x + 7 * d), STONE[3])
            a.col(x, y0, y1, INK)
            a.col(x + 7 * d, y0, y1, INK)
            a.row(y0 - 1, min(x, x + 7 * d), max(x, x + 7 * d), INK)
    return a


def parapet() -> Art:
    """The side wall of a bridge that runs north and south, seen along its
    top: an end, a middle to repeat, an end."""
    a = Art(16, 48)
    for y in range(2, 46):
        for x in range(3, 13):
            a.dot(x, y, STONE[1] if y % 12 == 11 else STONE[3] if x < 6 else STONE[2])
        a.dot(12, y, STONE[0])
    for y0 in (2, 38):
        a.box(2, y0, 12, 9, STONE[2])
        a.row(y0, 2, 13, STONE[3])
        a.col(2, y0, y0 + 8, STONE[3])
        a.col(13, y0, y0 + 8, STONE[0])
        a.row(y0 + 8, 2, 13, STONE[0])
    a.outline()
    return a


PIECES: list[Piece] = [
    flat("asphalt", partial(autotile, asphalt), "the road: a 4x3 autotile sheet"),
    flat("pavement", partial(autotile, pavement), "the pavement: a 4x3 autotile sheet"),
    flat("pavement_thin", partial(autotile, pavement, THIN), "the same where a walk is one tile wide: both kerbs, and its ends"),
    *[
        flat(f"pavement_{stone}{thin}", partial(autotile, partial(pavement, stone=stone), order), f"the same in {what}: set ``m.stone``")
        for stone, what in (("brick", "brick"), ("blue", "bluestone")) for thin, order in (("", ORDER), ("_thin", THIN))
    ],
    flat("zebra_h", partial(zebra, "h"), "crossing over an east-west street"),
    flat("zebra_v", partial(zebra, "v"), "crossing over a north-south street"),
    flat("dash_h", partial(dash, "h"), "center line, east-west"),
    flat("dash_v", partial(dash, "v"), "center line, north-south"),
    flat("dash_edge_h", partial(dash, "h", True), "center line on the tile's south edge, for an even road, east-west"),
    flat("dash_edge_v", partial(dash, "v", True), "center line on the tile's east edge, for an even road, north-south"),
    flat("stall_w", partial(stall, "w"), "parking space: a line down its west side"),
    flat("stall_n", partial(stall, "n"), "parking space: a line along its north side"),
    flat("stall_nw", partial(stall, "nw"), "parking space: both lines"),
    flat("bay", bay, "kerbside parking mark, kerb to the south; mirror it for the north side"),
    flat("drain", drain, "storm drain, kerb to the south; mirror it for the north side"),
    flat("manhole", manhole, "in a road, rarely"),
    flat("ballast", ballast, "the bed beside a track: a 3x3 set with a ragged rim"),
    flat("track", track, "railway: one tile long, three across"),
    flat("track_crossing", crossing, "the same rails let into a street"),
    flat("bridge", bridge, "stone bridge, east and west: a 3x4 set; walk on its two middle rows"),
    flat("parapet", parapet, "side wall of a bridge running north and south: end, middle, end"),
    flat("buffer_stop", buffer_stop, "the end of a line, across its three rows; the rails keep people off it"),
]
