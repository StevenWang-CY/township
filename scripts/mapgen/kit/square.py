"""What a town puts in the middle: water, a statue, news on a board."""

from __future__ import annotations

import math
import random
from functools import partial

from .brush import INK, Art, ellipse, hx, lattice, polygon, ramp
from .piece import Seat, prop
from .plants import STONE, TIMBER
from .street import BRICKRED, CREAM, MUSTARD, SLATE
from .yard import BRONZE, WATER

GRANITE = ramp("#5e5a63", "#85818a", "#aba7a9", "#cfcac5")
LICHEN = hx("#a3a878")


def fountain() -> Art:
    """Two tiers in a round basin. People can sit on the rim."""
    a = Art(64, 48)
    cx, cy = 32, 32
    a.disc(cx, cy + 4, 29, 11, STONE[0])
    a.disc(cx, cy + 2, 29, 11, STONE[1])
    a.disc(cx, cy, 29, 11, STONE[2])
    a.where(lambda x, y: ellipse(cx, cy, 29, 11)(x, y) and x + y * 1.6 < cx + cy * 1.6 - 14, lambda x, y: STONE[3])
    a.disc(cx, cy, 25.5, 8.6, STONE[0])
    a.disc(cx, cy + 0.8, 25, 8, WATER[1])
    a.where(lambda x, y: ellipse(cx, cy + 0.8, 25, 8)(x, y) and y < cy - 4, lambda x, y: WATER[0])
    for x0, x1, y in ((12, 18, 33), (46, 53, 31), (38, 44, 37), (19, 25, 37), (27, 36, 39)):
        a.row(y, x0, x1, WATER[2])
    a.slab(28, 19, 8, 14, STONE)
    a.disc(cx, 20, 13, 4.2, STONE[0])
    a.disc(cx, 18.6, 13, 4, STONE[2])
    a.disc(cx, 18.2, 11, 2.8, WATER[1])
    a.row(17, 25, 31, WATER[2])
    a.slab(30, 8, 4, 10, STONE)
    a.ball(cx, 7, 3, 3, STONE)
    for dx, y0, y1 in ((-11, 21, 31), (-6, 22, 34), (6, 22, 34), (11, 21, 31)):  # falling water
        a.col(cx + dx, y0, y1, WATER[3])
        a.col(cx + dx + (1 if dx < 0 else -1), y0 + 1, y1 - 1, WATER[2])
        a.row(y1 + 1, cx + dx - 2, cx + dx + 2, WATER[3])
    for dx, y in ((-4, 9), (-6, 12), (-7, 15), (4, 9), (6, 12), (7, 15)):
        a.dot(cx + dx, y, WATER[3])
        a.dot(cx + dx, y + 1, WATER[2])
    a.outline()
    a.ground(5, 58, 46, rows=2)
    return a


def statue() -> Art:
    """Somebody the town is proud of, in green bronze, hat in hand."""
    a = Art(32, 48)
    a.slab(7, 32, 18, 11, GRANITE)
    a.box(5, 42, 22, 3, GRANITE[1])
    a.row(42, 5, 26, GRANITE[3])
    a.box(6, 30, 20, 2, GRANITE[2])
    a.row(30, 6, 25, GRANITE[3])
    a.slab(12, 35, 8, 5, MUSTARD)
    a.box(12, 21, 3, 9, BRONZE[1])
    a.box(16, 21, 4, 9, BRONZE[0])
    a.col(12, 21, 29, BRONZE[2])
    a.where(polygon([(11, 11), (20, 11), (21.5, 24), (10, 24)]), lambda x, y: BRONZE[2] if x < 13 else BRONZE[1] if x < 18 else BRONZE[0])
    a.box(8, 12, 3, 9, BRONZE[2])
    a.box(20, 12, 3, 8, BRONZE[0])
    a.box(20, 19, 5, 3, BRONZE[1])
    a.ball(16, 6.5, 4, 4.5, BRONZE)
    a.col(15, 12, 22, BRONZE[3])
    a.outline()
    a.ground(5, 27, 46)
    return a


def notice_board() -> Art:
    """A corkboard under a little roof. The cork is left bare: the town pins
    its headlines there."""
    a = Art(32, 32)
    for x in (4, 26):
        a.box(x, 5, 2, 25, TIMBER[1])
        a.col(x, 5, 29, TIMBER[2])
    a.slab(2, 4, 28, 16, (TIMBER[0], TIMBER[1], TIMBER[2]))
    a.box(4, 5, 24, 13, hx("#b89a72"))
    a.row(5, 4, 27, hx("#97795a"))
    for x, y in ((7, 9), (13, 15), (19, 8), (24, 13), (10, 12), (21, 16)):
        a.dot(x, y, hx("#a5865f"))
    roof = polygon([(4, 1), (28, 1), (31, 5), (1, 5)])
    a.where(roof, lambda x, y: SLATE[3] if y == 1 else SLATE[2] if y < 3 else SLATE[1])
    a.outline()
    a.ground(3, 28, 30)
    return a


def well() -> Art:
    """Older than the park. The bucket still goes down."""
    a = Art(32, 48)
    for x in (5, 25):
        a.box(x, 13, 2, 20, TIMBER[1])
        a.col(x, 13, 32, TIMBER[2])
    a.row(20, 7, 24, TIMBER[2])
    a.row(21, 7, 24, TIMBER[0])
    a.col(16, 21, 28, CREAM[1])
    a.box(14, 27, 5, 5, TIMBER[1])
    a.row(27, 14, 18, TIMBER[3])
    a.disc(16, 33, 12, 4, STONE[2])
    a.disc(16, 33, 9.5, 2.6, INK)
    for y in range(34, 45):
        for x in range(32):
            if abs(x + 0.5 - 16) <= 12 - max(0, y - 42) and (y > 36 or not ellipse(16, 33, 12, 4)(x + 0.5, y + 0.5)):
                joint = (y - 34) % 4 == 3 or (x + (3 if ((y - 34) // 4) % 2 else 0)) % 7 == 0
                a.dot(x, y, STONE[0] if joint else STONE[1] if x > 18 else STONE[2])
    roof = polygon([(16, 1), (31, 12), (31, 14), (1, 14), (1, 12)])
    a.where(roof, lambda x, y: BRICKRED[3] if x + y < 16 else BRICKRED[2] if (y % 4) and x < 17 else BRICKRED[1] if y % 4 else BRICKRED[0])
    a.outline()
    a.ground(5, 27, 46)
    return a


def headstone(kind: int) -> Art:
    """Three shapes of old stone, each a little out of true."""
    a = Art(16, 16)
    if kind == 0:
        a.where(lambda x, y: 4 <= x <= 12 and (y >= 7 or ellipse(8, 7, 4, 4.5)(x, y)) and y <= 14, lambda x, y: GRANITE[2] if x < 7 else GRANITE[1])
    elif kind == 1:
        a.slab(4, 5, 8, 9, GRANITE)
        a.box(3, 3, 10, 2, GRANITE[2])
        a.row(3, 3, 11, GRANITE[3])
    else:
        a.box(6, 2, 4, 12, GRANITE[1])
        a.box(3, 5, 10, 3, GRANITE[1])
        a.col(6, 2, 13, GRANITE[2])
        a.row(5, 3, 11, GRANITE[2])
    if kind < 2:
        a.row(8, 6, 9, GRANITE[0])
        a.row(10, 6, 9 - kind, GRANITE[0])
    a.dot(5 + kind, 12, LICHEN)
    a.dot(6 + kind, 13, LICHEN)
    a.outline()
    a.ground(4, 12, 15, rows=1)
    return a


def sculpture(kind: int) -> Art:
    """What the museum bought, and what the council thinks it means."""
    a = Art(32, 48)
    a.slab(6, 40, 20, 5, GRANITE)
    if kind == 0:  # a ring of painted steel
        for y in range(48):
            for x in range(32):
                d = math.hypot((x + 0.5 - 16) / 11, (y + 0.5 - 25) / 15)
                if 0.66 <= d <= 1.0 and not (x > 17 and 16 < y < 24):
                    a.dot(x, y, BRICKRED[2] if x + y < 38 else BRICKRED[1] if x + y < 50 else BRICKRED[0])
    else:  # three boulders that ought to fall
        a.ball(16, 34, 9, 6.5, GRANITE)
        a.ball(14, 23, 7, 5.5, STONE)
        a.ball(17, 13.5, 5, 4.8, GRANITE)
        a.ball(16, 6.5, 2.6, 2.6, STONE)
    a.outline()
    a.ground(6, 26, 46)
    return a


# -- stones, stumps ---------------------------------------------------------------------------


def _boulder(w: int, h: int, seed: int, lumps: list[tuple[float, float, float, float]]) -> Art:
    a = Art(w, h)
    grain = lattice(seed, w // 3, h // 3)
    for cx, cy, rx, ry in lumps:
        def tone(x: int, y: int, c=(cx, cy, rx, ry)):
            u, v = (x + 0.5 - c[0]) / c[2], (y + 0.5 - c[1]) / c[3]
            lit = 0.5 - 0.3 * u - 0.42 * v + 0.28 * (grain(x / w, y / h) - 0.5)
            return STONE[max(0, min(3, int(lit * 4)))]

        a.where(ellipse(cx, cy, rx, ry), tone)
    rng = random.Random(seed)
    for _ in range(w // 4):
        x, y = rng.randrange(w), rng.randrange(h)
        if a.solid(x, y):
            a.dot(x, y, LICHEN)
    a.outline()
    xs = [x for x in range(w) if any(a.solid(x, y) for y in range(h))]
    a.ground(xs[0] + 1, xs[-1], h - 1, rows=1)
    return a


def rock_small() -> Art:
    return _boulder(16, 16, 5, [(6, 11, 4, 3.4), (11, 12, 3.4, 2.4)])


def rock() -> Art:
    return _boulder(32, 16, 9, [(11, 9, 8, 5.6), (21, 11, 7, 3.8)])


def boulder() -> Art:
    return _boulder(32, 32, 13, [(14, 17, 11, 12), (23, 23, 6.5, 6.6)])


def stump() -> Art:
    a = Art(16, 16)
    a.box(3, 6, 10, 7, TIMBER[1])
    a.col(3, 6, 12, TIMBER[2])
    a.col(12, 6, 12, TIMBER[0])
    for x in (6, 9):
        a.col(x, 8, 12, TIMBER[0])
    a.disc(8, 5.5, 5, 2.8, TIMBER[3])
    a.disc(8, 5.5, 3, 1.5, TIMBER[2])
    a.dot(8, 5, TIMBER[1])
    a.outline()
    a.ground(3, 13, 14)
    return a


def log() -> Art:
    """A fallen trunk, long enough for three children."""
    a = Art(48, 16)
    a.box(6, 4, 37, 9, TIMBER[1])
    a.row(4, 6, 42, TIMBER[3])
    a.row(5, 6, 42, TIMBER[2])
    a.row(12, 6, 42, TIMBER[0])
    for x0, x1, y in ((12, 20, 8), (25, 36, 7), (18, 28, 10), (34, 40, 10)):
        a.row(y, x0, x1, TIMBER[0])
    a.disc(6, 8.5, 3.2, 4.6, TIMBER[3])
    a.disc(6, 8.5, 1.8, 2.8, TIMBER[2])
    a.dot(6, 8, TIMBER[0])
    a.box(28, 1, 3, 3, TIMBER[1])
    for x in (15, 16, 22, 33, 34):
        a.dot(x, 4, LICHEN)
    a.outline()
    a.ground(5, 43, 14)
    return a


PIECES = [
    prop("fountain", fountain, "middle of a square or a museum forecourt", solid=(3, 24, 58, 21), seats=(Seat(20, 49, "down"), Seat(44, 49, "down"))),
    prop("statue", statue, "bronze on a plinth; greens and forecourts", depth=0.35),
    prop("notice_board", notice_board, "the town's news; headlines are pinned at runtime", solid=(2, 16, 28, 13)),
    prop("well", well, "old greens", depth=0.32),
    *[prop(f"headstone_{n}", partial(headstone, i), "churchyards; rows of mixed shapes") for i, n in enumerate("abc")],
    prop("sculpture_ring", partial(sculpture, 0), "painted steel; museum lawns", depth=0.25),
    prop("sculpture_stones", partial(sculpture, 1), "balanced boulders; museum lawns", depth=0.25),
    prop("rock_small", rock_small, "scatter at the edge of grass and water"),
    prop("rock", rock, "scatter at the edge of grass and water"),
    prop("boulder", boulder, "one on its own"),
    prop("stump", stump, "woods, clearings"),
    prop("log", log, "woods, clearings; a seat for three children"),
]
