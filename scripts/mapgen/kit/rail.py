"""The railway: a station under a wide tile roof, what runs on the line, and
what stands where the street crosses it.

Rolling stock is drawn from the south, standing on the nearer rail of a
``track`` laid three rows deep: put a car's bottom row on the track's last.
"""

from __future__ import annotations

import random
from functools import partial

from .brush import INK, RGB, Art, arched, hx, mix, polygon, ramp, sink
from .piece import Piece, post, prop
from .plants import STONE, TIMBER
from .roofs import SHINGLES
from .street import BLUE, BRICKRED, CREAM, GLASS, IRON, MUSTARD, PINE, STEEL
from .walls import ASHLAR, BOARDS, _face, door_double

#: Clay tile, a shade redder than the pots on the steps.
TILE = ramp("#6e3a33", "#95513f", "#b16a50", "#cd8c6c")


# -- the station --------------------------------------------------------------------------------


def _tiles(x: int, y: int, r=TILE) -> RGB:
    """Clay tiles in rows, running down the slope."""
    k, j = x % 4, y % 6
    c = r[2] if k == 1 else r[1] if k in (0, 2) else r[0]
    return mix(c, r[0], 0.5) if j == 5 else mix(c, r[3], 0.35) if j == 0 and k == 1 else c


def _clock_dormer(a: Art, r) -> None:
    a.where(polygon([(80, 2), (105, 26), (105, 58), (55, 58), (55, 26)]), lambda x, y: sink(r[0], 0.4))
    a.where(polygon([(80, 3.5), (104, 27), (104, 32), (56, 32), (56, 27)]), lambda x, y: r[2] if x < 80 else r[1])
    a.where(polygon([(80, 10), (99, 28.5), (99, 57), (61, 57), (61, 28.5)]), lambda x, y: BOARDS["cream"][2])
    a.where(polygon([(80, 10), (99, 28.5), (96, 28.5), (80, 13), (64, 28.5), (61, 28.5)]), lambda x, y: BOARDS["cream"][3])
    a.disc(80, 36, 13, 13, sink(TIMBER[0], 0.3))
    a.disc(80, 36, 12, 12, MUSTARD[1])
    a.disc(80, 36, 10.5, 10.5, CREAM[3])
    for x, y in ((79, 27), (80, 27), (79, 44), (80, 44), (71, 35), (71, 36), (88, 35), (88, 36)):
        a.dot(x, y, INK)
    a.line(80, 36, 80, 29, INK)
    a.line(79, 36, 79, 29, INK)
    a.line(80, 36, 85, 39, INK)
    a.panes.append([(72, 28, 16, 16)])
    a.box(61, 53, 38, 4, BOARDS["cream"][1])
    a.row(57, 57, 103, mix(r[0], INK, 0.4))


def station(r=TILE, brick: str = "tan", clock: bool = True) -> Art:
    """A country station that grew: buff brick, five tall bays, and a hipped
    roof of clay tile with its eaves held out on brackets over the platform.
    The clock is in a dormer where every train can see it. Ten tiles by nine.
    Without the clock, in stone under slates, it is the end of the line."""
    a = Art(160, 144)
    # the roof
    slope = polygon([(30, 26), (130, 26), (158, 78), (2, 78)])
    a.where(slope, lambda x, y: _tiles(x, y, r))
    for y in range(26, 78):  # the hips catch the light on one side only
        west = round(30 - (y - 26) * 28 / 52)
        east = 159 - west
        for i in range(3):
            a.dot(west + i, y, r[3] if i < 2 else r[2])
            a.dot(east - i, y, r[0])
        for x in range(east - 20 + (y - 26) // 4, east - 2):  # the east hip in shade
            if a.solid(x, y) and x > 130 + (y - 26) * 0.1:
                a.dot(x, y, mix(a.get(x, y)[:3], r[0], 0.55))
    a.row(26, 30, 129, r[3])
    a.row(27, 30, 129, r[2])
    a.row(28, 31, 128, r[0])
    for x in (30, 129):
        a.box(x - 1, 21, 3, 6, r[2])
        a.dot(x, 20, r[3])
    if clock:
        _clock_dormer(a, r)
    # eaves and brackets
    a.box(1, 78, 158, 3, CREAM[2])
    a.row(78, 1, 158, CREAM[3])
    a.row(80, 1, 158, CREAM[0])
    a.row(81, 1, 158, sink(TIMBER[0], 0.5))
    # the wall
    for y in range(82, 144):
        for x in range(8, 152):
            a.dot(x, y, _face(brick, x, y))
    a.box(8, 82, 144, 6, mix(hx("#4a3a4a"), BOARDS["cream"][0], 0.35))
    for x in (8, 38, 62, 95, 119, 148):
        a.box(x, 82, 4, 62, ASHLAR[2])  # stone piers between the bays
        a.col(x, 82, 143, ASHLAR[3])
        a.col(x + 3, 82, 143, ASHLAR[1])
        a.where(polygon([(x - 5, 82), (x + 9, 82), (x + 4, 96), (x, 96)]), lambda i, j: TIMBER[1] if i % 2 else TIMBER[2])
        a.box(x, 96, 4, 2, TIMBER[0])
    a.box(8, 136, 144, 8, ASHLAR[1])
    a.row(136, 8, 151, ASHLAR[3])
    a.row(142, 8, 151, ASHLAR[0])
    for x0 in (17, 43, 103, 128):
        w = 16 if x0 in (17, 128) else 14
        a.where(arched(x0 + w / 2, 102, w / 2 + 2, 6, 131), lambda x, y: ASHLAR[3])
        a.where(arched(x0 + w / 2, 102, w / 2, 5, 130), lambda x, y: GLASS[0] if y < 100 else GLASS[1])
        a.col(x0 + w // 2 - 1, 98, 129, CREAM[3])
        a.col(x0 + w // 2, 98, 129, CREAM[1])
        a.row(112, x0, x0 + w - 1, CREAM[3])
        a.row(113, x0, x0 + w - 1, CREAM[1])
        for i in range(6):
            for dx in (0, w // 2):
                a.dot(x0 + 5 - i + dx, 103 + i, GLASS[2])
                a.dot(x0 + 5 - i + dx, 116 + i, GLASS[2])
        a.box(x0 - 3, 131, w + 6, 3, ASHLAR[3])
        a.row(133, x0 - 3, x0 + w + 2, ASHLAR[0])
        a.panes.append([(x0, 98, w, 14), (x0, 114, w, 16)])
    a.lay(door_double("green"), 64, 112)
    a.box(66, 100, 28, 10, INK)  # over the door, a train
    a.box(67, 101, 26, 8, BLUE[1])
    a.row(101, 67, 92, BLUE[2])
    a.box(75, 103, 10, 4, CREAM[3])
    a.dot(77, 104, BLUE[1])
    a.dot(82, 104, BLUE[1])
    a.row(107, 76, 77, CREAM[3])
    a.row(107, 82, 83, CREAM[3])
    for x in (60, 98):  # lamps either side
        a.row(108, x - 1, x + 1, IRON[1])
        a.box(x - 2, 109, 5, 6, IRON[1])
        a.box(x - 1, 110, 3, 4, hx("#f0d9a0"))
    a.outline(skip="s")
    a.row(143, 8, 151, INK)
    return a


# -- rolling stock ------------------------------------------------------------------------------------

SILVER = ramp("#77767c", "#a3a3a5", "#c4c3c0", "#e3e0d8")
OXIDE = ramp("#4f2f2e", "#72423a", "#8b554a", "#a8705f")
GRAPHITE = ramp("#2c2a33", "#413f49", "#575560", "#777480")
HOPPER = ramp("#6d6a62", "#8f8b80", "#aaa596", "#c6c1b1")


def _bogie(a: Art, x: int, y: int) -> None:
    """Two wheels in a frame, their treads bright on the rail."""
    a.box(x, y, 26, 4, IRON[1])
    a.row(y, x, x + 25, IRON[2])
    a.box(x + 9, y + 1, 8, 4, IRON[0])
    for cx in (x + 5, x + 20):
        a.disc(cx + 0.5, y + 5.5, 4.6, 4.6, INK)
        a.disc(cx + 0.5, y + 5.5, 3.4, 3.4, IRON[1])
        a.disc(cx + 0.5, y + 5.5, 1.4, 1.4, IRON[3])


def _under(a: Art, x0: int, x1: int, y: int) -> None:
    """The dark under a car, down to the rail, and its shade on the bed."""
    a.box(x0, y, x1 - x0 + 1, 4, IRON[0])
    a.row(y, x0, x1, IRON[2])
    for x in range(x0, x1 + 1):
        a.dot(x, y + 10, (*hx("#34283a"), 90))
        a.dot(x, y + 11, (*hx("#34283a"), 60))


def coach(end: str = "") -> Art:
    """A commuter coach in ribbed steel, ten tiles long: a row of windows, a
    door at each third. ``cab`` has a driver's window at its east end."""
    a = Art(160, 64)
    r = SILVER
    _under(a, 4, 155, 47)
    x1 = 156 if end != "cab" else 152
    a.box(3, 14, x1 - 3, 34, r[2])
    a.where(polygon([(3, 14), (8, 9), (x1 - 6, 9), (x1, 14)]), lambda x, y: r[1] if y > 11 else r[2])
    a.row(9, 8, x1 - 7, r[3])
    for y in (16, 18, 41, 43, 45):
        a.row(y, 3, x1 - 1, r[1])
        a.row(y + 1, 3, x1 - 1, r[3])
    a.box(3, 21, x1 - 3, 13, hx("#34404b"))  # the window band
    a.row(20, 3, x1 - 1, r[0])
    a.row(34, 3, x1 - 1, r[0])
    for x in range(8, x1 - 12, 11):
        if any(abs(x + 4 - d) < 9 for d in (48, 112)):
            continue
        a.box(x, 22, 9, 11, GLASS[1])
        a.row(22, x, x + 8, GLASS[0])
        for i in range(4):
            a.dot(x + 6 - i, 24 + i, GLASS[2])
            a.dot(x + 5 - i, 24 + i, GLASS[2])
        a.box(x + 1, 30, 3, 3, BRICKRED[1])  # the back of a seat
        a.box(x + 5, 30, 3, 3, BRICKRED[1])
    a.box(3, 36, x1 - 3, 3, PINE[1])  # the company's stripe
    a.row(39, 3, x1 - 1, MUSTARD[1])
    for x in (42, 106):  # doors
        a.box(x, 17, 13, 31, r[0])
        a.box(x + 1, 18, 11, 29, r[1])
        a.box(x + 2, 21, 4, 11, GLASS[1])
        a.box(x + 7, 21, 4, 11, GLASS[1])
        a.col(x + 6, 18, 46, r[0])
        a.box(x + 1, 36, 11, 3, PINE[1])
    if end == "cab":
        a.where(polygon([(144, 9), (150, 9), (156, 22), (156, 47), (144, 47)]), lambda x, y: r[2] if y % 4 else r[1])
        a.box(146, 17, 8, 10, INK)
        a.box(147, 18, 7, 8, GLASS[1])
        a.dot(151, 19, GLASS[3])
        a.dot(150, 20, GLASS[3])
        a.box(144, 36, 12, 4, MUSTARD[1])
        a.box(153, 41, 3, 3, hx("#f5e3b0"))
        a.box(154, 31, 2, 2, BRICKRED[2])
    a.col(3, 14, 47, r[3])
    for x in (30, 70, 90, 128):  # vents
        a.box(x, 6, 12, 3, r[1])
        a.row(6, x, x + 11, r[3])
    _bogie(a, 12, 49)
    _bogie(a, 120, 49)
    a.outline(skip="s")
    a.panes.append([(8, 22, 34, 11), (63, 22, 42, 11), (118, 22, 25, 11)])
    return a


def boxcar() -> Art:
    """A boxcar that has been everywhere, eight tiles long."""
    a = Art(128, 64)
    rng = random.Random(40)
    r = OXIDE
    _under(a, 3, 124, 47)
    a.box(2, 10, 124, 38, r[1])
    for x in range(2, 126):
        if (x - 2) % 6 == 0:
            a.col(x, 12, 46, r[2])
        if (x - 2) % 6 == 5:
            a.col(x, 12, 46, r[0])
    a.box(2, 8, 124, 3, r[2])
    a.row(8, 2, 125, r[3])
    a.row(11, 2, 125, r[0])
    a.box(48, 12, 32, 35, r[0])  # the door, on its track
    a.box(49, 13, 30, 33, r[2])
    for y in (20, 28, 36):
        a.row(y, 49, 78, r[1])
        a.row(y + 1, 49, 78, r[3])
    a.box(74, 27, 2, 8, IRON[2])
    a.row(12, 40, 86, IRON[2])
    a.box(10, 18, 20, 3, CREAM[1])  # reporting marks, unreadable
    a.box(10, 23, 13, 2, CREAM[0])
    a.box(94, 30, 22, 2, CREAM[0])
    a.box(98, 34, 14, 2, CREAM[0])
    for _ in range(110):  # rust, running down
        x, y = rng.randrange(3, 124), rng.randrange(12, 40)
        for j in range(rng.randrange(2, 6)):
            a.dot(x, y + j, mix(a.get(x, y + j)[:3], r[0], 0.45))
    for y in range(14, 46, 5):  # a ladder at the end
        a.row(y, 118, 123, IRON[2])
    _bogie(a, 8, 49)
    _bogie(a, 93, 49)
    a.outline(skip="s")
    return a


def tank() -> Art:
    """A tank car, seven tiles long."""
    a = Art(112, 64)
    r = GRAPHITE
    _under(a, 3, 108, 47)
    for y in range(14, 46):
        v = (y - 14) / 31
        c = r[3] if 0.10 < v < 0.2 else r[2] if v < 0.42 else r[1] if v < 0.8 else r[0]
        inset = 0 if 0.16 < v < 0.84 else 2
        a.row(y, 4 + inset, 107 - inset, c)
    for x in (24, 56, 88):
        a.col(x, 14, 45, r[0])
        a.col(x + 1, 14, 45, r[2])
    a.box(48, 7, 16, 8, r[1])
    a.row(7, 48, 63, r[3])
    a.box(45, 5, 22, 2, IRON[2])
    for y in range(8, 46, 5):
        a.row(y, 52, 59, IRON[3])
    a.col(52, 6, 46, IRON[2])
    a.col(59, 6, 46, IRON[2])
    a.where(polygon([(80, 24), (86, 30), (80, 36), (74, 30)]), lambda x, y: BRICKRED[2] if x + y < 110 else CREAM[2])
    a.box(12, 26, 10, 3, CREAM[0])
    a.box(4, 45, 104, 3, IRON[1])
    _bogie(a, 6, 49)
    _bogie(a, 80, 49)
    a.outline(skip="s")
    return a


def hopper() -> Art:
    """A covered hopper for sand or grain, seven tiles long."""
    a = Art(112, 64)
    rng = random.Random(7)
    r = HOPPER
    _under(a, 3, 108, 47)
    a.box(3, 10, 106, 28, r[2])
    a.where(polygon([(3, 38), (109, 38), (98, 47), (62, 47), (56, 41), (50, 47), (14, 47)]), lambda x, y: r[1])
    for x in range(3, 109, 9):
        a.box(x, 10, 2, 28, r[3])
        a.col(x + 2, 10, 37, r[0])
    a.box(3, 8, 106, 3, r[1])
    a.row(8, 3, 108, r[3])
    for x in (18, 46, 74):
        a.box(x, 5, 16, 3, r[2])
        a.row(5, x, x + 15, r[3])
    a.box(36, 18, 40, 4, r[0])
    a.box(36, 25, 27, 3, r[0])
    for _ in range(60):
        x, y = rng.randrange(4, 107), rng.randrange(12, 34)
        for j in range(3):
            a.dot(x, y + j, mix(a.get(x, y + j)[:3], hx("#7a5a48"), 0.35))
    _bogie(a, 6, 49)
    _bogie(a, 80, 49)
    a.outline(skip="s")
    return a


# -- where the street crosses -----------------------------------------------------------------------------


def crossbuck() -> Art:
    """The crossed boards, two lamps, and the arm standing up beside them."""
    a = Art(32, 80)
    for x in (8, 9):
        a.col(x, 14, 76, STEEL[2] if x == 8 else STEEL[0])
    a.box(6, 74, 6, 4, STONE[2])
    a.row(74, 6, 11, STONE[3])
    for x0, y0, x1, y1 in ((1, 14, 16, 27), (1, 27, 16, 14)):
        for d in range(4):
            a.line(x0, y0 + d - 1, x1, y1 + d - 1, CREAM[3] if d < 3 else CREAM[1])
    a.box(1, 34, 16, 3, IRON[1])
    for cx in (4, 13):
        a.disc(cx + 0.5, 35.5, 4, 4, INK)
        a.disc(cx + 0.5, 35.5, 2.6, 2.6, hx("#a5483f"))
        a.dot(cx - 1, 34, hx("#dd8a75"))
    a.box(18, 58, 7, 18, STEEL[1])  # the motor and the arm
    a.col(18, 58, 75, STEEL[3])
    a.col(24, 58, 75, STEEL[0])
    for y in range(6, 58):
        c = BRICKRED if (y // 7) % 2 else CREAM
        a.dot(21, y, c[2 if c is BRICKRED else 3])
        a.dot(22, y, c[1])
    a.box(19, 72, 5, 5, IRON[1])
    a.outline()
    a.ground(5, 25, 78)
    return a


PIECES: list[Piece] = [
    Piece("depot", partial(station, SHINGLES["moss"], "ashlar", False), "a smaller town's station: stone, slates, no clock; its five upper rows are roof", "roof"),
    Piece("station", station, "a station whole: five bays under a hipped tile roof; its five upper rows are roof", "roof"),
    prop("coach", coach, "a commuter coach, for a line of them", solid=None),
    prop("coach_cab", partial(coach, "cab"), "the coach at the head of the train, driver's window to the east", solid=None),
    prop("boxcar", boxcar, "a goods van on a siding", solid=None),
    prop("tank_car", tank, "a tank wagon on a siding", solid=None),
    prop("hopper_car", hopper, "a covered hopper on a siding", solid=None),
    post("crossbuck", crossbuck, "where a street crosses the line, on the driver's right"),
]
