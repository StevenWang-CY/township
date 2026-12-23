"""What comes whole: a garden shed, a barn, a windpump, and what is left of
the mill."""

from __future__ import annotations

import math
import random
from functools import partial

from .brush import INK, Art, arched, hx, mix, polygon, ramp, sink
from .piece import Piece, flat, prop
from .plants import STONE, vine
from .roofs import SHINGLES, _shingle
from .street import BRICKRED, CREAM, IRON, STEEL
from .walls import ASHLAR, BOARDS, BRICK, DOORS, _face

BOARD = ramp("#6d5647", "#8d725e", "#a68a73", "#bfa48b")


def shed() -> Art:
    """Where the mower lives: boards, a shingled lean-to roof, a crooked door."""
    a = Art(32, 48)
    for x in range(2, 30):  # vertical boards
        k = x % 5
        a.col(x, 20, 45, BOARD[3] if k == 0 else BOARD[1] if k == 4 else BOARD[2])
    a.box(2, 20, 28, 3, mix(BOARD[0], INK, 0.35))
    a.col(28, 23, 45, BOARD[1])
    a.col(29, 23, 45, BOARD[0])
    roof = polygon([(5, 3), (27, 3), (32, 21), (0, 21)])
    a.where(roof, lambda x, y: _shingle(SHINGLES["umber"], x, y))
    a.row(3, 5, 26, SHINGLES["umber"][3])
    a.row(20, 0, 31, SHINGLES["umber"][0])
    r = DOORS["green"]
    a.box(8, 25, 12, 21, sink(BOARD[0], 0.6))
    a.box(9, 26, 10, 20, r[1])
    a.col(9, 26, 45, r[2])
    a.col(14, 26, 45, r[0])
    a.row(30, 9, 18, r[0])
    a.row(41, 9, 18, r[0])
    a.dot(17, 36, hx("#dcb866"))
    a.box(23, 27, 4, 5, sink(BOARD[0], 0.5))
    a.box(24, 28, 2, 3, hx("#5b8f9e"))
    a.row(45, 2, 29, sink(BOARD[0], 0.4))
    a.outline()
    a.ground(2, 30, 46)
    return a


def barn() -> Art:
    """The red barn: a gambrel roof, a hayloft door, crossed white boards."""
    a = Art(96, 96)
    red = ramp("#6d3230", "#93493f", "#a85b4c", "#c17a66")
    white = BOARDS["white"]
    front = polygon([(48, 5), (70, 16), (84, 38), (84, 91), (12, 91), (12, 38), (26, 16)])
    a.where(front, lambda x, y: red[0] if x % 6 == 5 else red[3] if x % 6 == 0 and x < 48 else red[2] if x % 6 < 3 else red[1])
    a.where(lambda x, y: front(x, y) and y > 84, lambda x, y: STONE[1] if (x + (y // 4) * 5) % 12 else STONE[0])
    r = SHINGLES["slate"]
    left = ((48, 1), (22, 14), (6, 40), (11, 43), (26, 19), (48, 8))
    for pts, tones in ((left, (r[3], r[2])), (tuple((96 - x, y) for x, y in left), (r[1], r[0]))):
        a.where(polygon(pts), lambda x, y, t=tones: t[0] if (x + 2 * y) % 7 else t[1])
    a.box(36, 24, 24, 20, white[1])  # the loft
    a.box(38, 26, 20, 16, red[0])
    a.line(38, 26, 57, 41, white[2])
    a.line(57, 26, 38, 41, white[2])
    a.box(47, 18, 2, 5, IRON[1])
    a.box(24, 52, 48, 39, white[1])  # the doors
    a.row(52, 24, 71, white[3])
    for x0 in (26, 49):
        a.box(x0, 54, 21, 37, red[1])
        for i in range(21):
            for k in (0, 1):
                a.dot(x0 + i, 54 + round(i * 17 / 20) + k, white[2])
                a.dot(x0 + 20 - i, 54 + round(i * 17 / 20) + k, white[2])
        a.box(x0, 72, 21, 2, white[2])
        a.row(73, x0, x0 + 20, white[0])
    a.col(47, 53, 90, INK)
    a.col(48, 53, 90, INK)
    a.row(91, 12, 83, INK)
    a.outline()
    a.ground(13, 83, 92, rows=3)
    return a


def _broken_top(rng: random.Random) -> list[int]:
    """The height the fire left the wall at, brick by brick."""
    line = ((0, 6), (26, 2), (42, 12), (56, 10), (70, 30), (90, 26), (104, 46), (124, 42), (140, 62), (160, 80))
    tops: list[int] = []
    for x in range(160):
        k = next(i for i in range(len(line) - 1) if line[i][0] <= x < line[i + 1][0])
        (x0, y0), (x1, y1) = line[k], line[k + 1]
        tops.append(round((y0 + (y1 - y0) * (x - x0) / (x1 - x0)) / 4) * 4)
    for x0 in range(0, 160, 8):  # whole bricks gone, or left standing
        lift = rng.choice((-4, 0, 0, 0, 4, 8))
        for x in range(x0, min(160, x0 + rng.choice((4, 8, 8)))):
            tops[x] = max(2, tops[x] + lift)
    return tops


def mill_ruin() -> Art:
    """What the fire left of the mill: one long wall, high at the west end,
    its windows open to the sky and ivy where the looms were."""
    a = Art(160, 96)
    rng = random.Random(1936)
    tops = _broken_top(rng)
    for x in range(160):
        for y in range(tops[x], 96):
            c = _face("brick", x, y)
            if rng.random() < 0.05:
                c = mix(c, BRICK[0], 0.5)  # soot
            a.dot(x, y, c)
        for d, c in ((0, BRICK[3]), (1, BRICK[2])):
            a.dot(x, tops[x] + d, c)
        if x and tops[x] > tops[x - 1]:  # the end of a broken course, in shade
            for y in range(tops[x - 1], tops[x]):
                a.dot(x - 1, y, BRICK[0])
    for y in range(8, 92):  # stone quoins at the corner that held
        w = 6 if (y // 4) % 2 else 4
        for x in range(w):
            a.dot(x, y, ASHLAR[1] if y % 4 == 3 else ASHLAR[2])
        a.dot(0, y, INK)
    a.box(0, 88, 160, 8, STONE[1])
    a.row(88, 0, 159, STONE[3])
    for x in range(5, 160, 11):
        a.col(x, 89, 94, STONE[0])
    a.row(95, 0, 159, INK)

    def opening(x0: int, y0: int, w: int, h: int, sill: bool = True) -> None:
        cx, r = x0 + w / 2, w / 2
        through = arched(cx, y0 + r, r, r, y0 + h)
        a.where(arched(cx, y0 + r, r + 3, r + 3, y0 + h), lambda x, y: (ASHLAR[2] if (x + y) % 5 else ASHLAR[1]) if a.solid(x, y) else None)
        a.where(through, lambda x, y: BRICK[0] if x < x0 + 3 else (0, 0, 0, 0))
        for y in range(y0, y0 + h + 1):  # the thickness of the wall, catching light
            if through(x0 + 2.5, y + 0.5):
                a.dot(x0 + 2, y, sink(BRICK[0], 0.5))
        if sill:
            a.box(x0 - 3, y0 + h, w + 6, 3, ASHLAR[3])
            a.row(y0 + h + 3, x0 - 3, x0 + w + 2, ASHLAR[0])

    opening(12, 12, 14, 24)
    opening(36, 20, 14, 18)
    opening(42, 52, 14, 26)
    opening(66, 52, 14, 26)
    opening(90, 54, 14, 24)
    opening(114, 58, 14, 20)
    opening(10, 50, 22, 45, sill=False)  # the great door
    a.box(8, 93, 26, 3, STONE[2])
    a.row(95, 8, 33, STONE[0])
    for cx, top, half in ((62, 24, 7), (106, 48, 9), (146, 66, 11), (4, 60, 5)):
        vine(a, cx, top, 94, half, cx)
    a.outline(skip="s")
    return a


#: The windpump's wheel: where its hub is, how far its blades reach.
HUB, REACH = (20, 22), 18.5
BLADES = 12


def wheel(step: int, a: Art | None = None) -> Art:
    """The wheel alone, ``step`` thirds of a blade on: three of them in turn
    are a wheel that spins."""
    a = a or Art(48, 48)
    cx, cy = HUB
    for y in range(48):
        for x in range(48):
            dx, dy = x + 0.5 - cx, y + 0.5 - cy
            r = math.hypot(dx, dy)
            if r > REACH:
                continue
            # each blade is pitched, so its leading edge takes the light
            turn = (math.degrees(math.atan2(dy, dx)) * BLADES / 360 + step / 3) % 1
            lit = 1 if dx + dy * 1.3 < -4 else 0
            if r < 3.2:
                a.dot(x, y, IRON[3] if dx + dy < -1 else IRON[1])
            elif r < 6.5:
                a.dot(x, y, IRON[0])
            elif turn < 0.62:
                a.dot(x, y, STEEL[2 + lit] if turn < 0.3 else STEEL[1 + lit])
            else:
                a.dot(x, y, IRON[1] if r < 13 else STEEL[0])
            if REACH - 1 <= r or 12.4 <= r < 13.2:  # the two hoops
                a.dot(x, y, STEEL[1] if dx + dy > 0 else STEEL[2])
    a.outline()
    return a


def windpump() -> Art:
    """A farm's windpump: a many-bladed wheel and its tail on a tower of
    angle iron, seven metres up to the hub's oil can."""
    a = Art(48, 112)
    cx, cy = HUB
    foot = 107
    lean = [(cx - 3, cx - 13), (cx + 2, cx + 12)]
    for x0, x1 in lean:
        for y in range(cy, foot + 1):
            x = round(x0 + (x1 - x0) * (y - cy) / (foot - cy))
            a.dot(x, y, STEEL[2])
            a.dot(x + 1, y, STEEL[0])
    a.outline(0.8)
    span = lambda y: tuple(round(x0 + (x1 - x0) * (y - cy) / (foot - cy)) for x0, x1 in lean)  # noqa: E731
    girts = (48, 62, 78, 95)
    for y0, y1 in zip(girts, girts[1:], strict=False):
        (l0, r0), (l1, r1) = span(y0), span(y1)
        a.line(l0 + 2, y0, r1 - 1, y1, IRON[1])
        a.line(r0 - 1, y0, l1 + 2, y1, IRON[2])
    for y in girts:
        x0, x1 = span(y)
        a.row(y, x0 + 2, x1 - 1, STEEL[1])
        a.row(y + 1, x0 + 2, x1 - 1, IRON[0])
    for x in span(foot):  # its feet, in concrete
        a.slab(x - 2, foot - 1, 6, 4, STONE)
        a.row(foot + 3, x - 2, x + 3, INK)
    a.col(cx, 64, foot, IRON[1])  # the pump rod
    tail = Art(48, 112)
    tail.row(cy, cx, 36, STEEL[1])
    tail.row(cy + 1, cx, 36, IRON[1])
    vane = polygon([(34, cy - 3), (47, cy - 8), (47, cy + 9), (34, cy + 4)])
    tail.where(vane, lambda x, y: CREAM[2] if abs(y - cy) < 2 else BRICKRED[2] if y < cy else BRICKRED[1])
    tail.outline()
    a.lay(tail, 0, 0)
    a.lay(wheel(0), 0, 0)
    a.ground(cx - 14, cx + 15, foot + 3)
    return a


def rubble() -> Art:
    """Fallen brick, a course or two still mortared together."""
    a = Art(32, 16)
    for x, y, w in ((3, 9, 8), (12, 7, 7), (20, 10, 8), (8, 12, 7), (16, 12, 6), (24, 13, 5)):
        a.box(x, y, w, 4, BRICK[1])
        a.row(y, x, x + w - 1, BRICK[3])
        a.row(y + 3, x, x + w - 1, BRICK[0])
        a.col(x + w - 1, y, y + 3, BRICK[0])
    a.box(13, 9, 3, 1, ASHLAR[2])
    a.outline()
    a.ground(3, 29, 15, rows=1)
    return a


PIECES: list[Piece] = [
    Piece("shed", shed, "garden shed; the top row is roof, the two below are wall", "roof"),
    Piece("barn", barn, "the red barn, six tiles square; its lower four rows are wall", "roof"),
    Piece("mill_ruin", mill_ruin, "the burnt mill's one wall, its door at the west end; the two top rows stand over people behind it", "roof"),
    prop("rubble", rubble, "fallen brick, by the ruin"),
    Piece("windpump", windpump, "a farm's windpump, seven meters tall", "prop", (6, 98, 30, 12)),
    *(flat(f"windpump_wheel_{'abc'[i]}", partial(wheel, i), "the same wheel, a third of a blade on: lay a, b, c over its top three rows in turn") for i in range(3)),
]
