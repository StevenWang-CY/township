"""Cars, a van and two buses, at the size people get into them.

``e`` is the side view, facing east (mirror it for west). ``s`` drives toward
us and shows its face; ``n`` drives away and shows its tail. Every car keeps
the same 3x2 (side) or 2x3 (end-on) cell, so any of them parks anywhere.
"""

from __future__ import annotations

from functools import partial

from . import car_ends as ends
from .brush import INK, RGB, Art, ellipse, hx, mix, polygon, ramp
from .piece import Piece, footing

#: Paint, as (shadow, base, light, glint). Dusty on purpose: a car is never
#: the brightest thing on the street, and none of these is a stance colour.
PAINT: dict[str, tuple[RGB, ...]] = {
    "red": ramp("#6f302f", "#9c4b42", "#bd6f5e", "#dda28b"),
    "blue": ramp("#33475a", "#536e84", "#7c98a8", "#b4c8cd"),
    "white": ramp("#a89f8c", "#d9d0bb", "#efe7d4", "#fcf8ec"),
    "silver": ramp("#6c6b73", "#97979a", "#bdbdb8", "#dedcd2"),
    "green": ramp("#435545", "#66795c", "#8ea07b", "#bcc7a2"),
}
GLASS = ramp("#2f4c5b", "#4b7584", "#7ea6ae", "#c5dcd6")
TYRE = ramp("#1f1b26", "#322d39", "#4a4450")
STEEL = ramp("#5f5c64", "#8b8889", "#bab6ae", "#e2ddd0")
#: Lamps by day. ``LIT`` in the kit says what these exact colours become
#: when the street lamps are up.
HEADLAMP = hx("#ece0b9")
TAILLAMP = hx("#93383a")
AMBER = hx("#c98a45")
UNDER = hx("#27212c")


def _wheel(a: Art, cx: float, ground: int, r: float = 4.5, hub: tuple[RGB, ...] = STEEL) -> None:
    cy = ground + 1 - r
    a.disc(cx, cy, r, r, TYRE[1])
    a.where(lambda x, y: ellipse(cx, cy, r, r)(x, y) and (x - cx) * 0.6 + (y - cy) > r * 0.45, lambda x, y: TYRE[0])
    a.disc(cx, cy, r * 0.52, r * 0.52, hub[1])
    a.dot(int(cx) - 1, int(cy) - 1, hub[2])
    a.dot(int(cx), int(cy) - 1, hub[2])
    a.dot(int(cx), int(cy) + 1, hub[0])


def _arch(a: Art, cx: float, ground: int, r: float = 5.6) -> None:
    """The dark mouth a wheel sits in."""
    cy = ground + 1 - 4.5
    a.where(lambda x, y: ellipse(cx, cy, r, r)(x, y) and a.solid(int(x), int(y)), lambda x, y: UNDER)


def _pane(a: Art, pts, glint: int | None = None) -> None:
    """Glass inside a polygon: dark at the sill, one slanted glint."""
    inside = polygon(pts)
    low = max(y for _, y in pts)
    a.where(inside, lambda x, y: GLASS[0] if y + 1 >= low else GLASS[1])
    if glint is not None:
        top = min(y for _, y in pts)
        a.where(inside, lambda x, y: GLASS[2] if 0 <= x + (y - top) - glint < 3 else (GLASS[2] if x + (y - top) - glint == 4 else None))


def _side(paint: tuple[RGB, ...], roof: tuple[int, int], cabin: tuple[int, int], deck: int, hood: int, ends: tuple[int, int], pillars: tuple[int, ...], doors: tuple[int, ...]) -> Art:
    """A saloon-shaped car seen from the kerb. ``roof`` and ``cabin`` are the
    cabin's extent at the roof and at the belt; ``deck`` / ``hood`` the rows
    of the boot lid and the bonnet."""
    s, b, li, hi = paint
    a = Art(48, 32)
    belt = 15
    x0, x1 = ends
    # body, then what the light does to it
    body = polygon([(x0, deck + 1), (x0 + 1.5, deck), (cabin[0], deck), (cabin[0], belt), (cabin[1], belt), (cabin[1], hood), (x1 - 3, hood), (x1, hood + 2.5), (x1, 25), (x0, 25)])
    a.where(body, lambda x, y: b)
    a.where(body, lambda x, y: s if y >= 23 else None)
    for x in range(x0, x1):
        top = next((y for y in range(32) if a.solid(x, y)), None)
        if top is not None and not cabin[0] <= x < cabin[1]:
            for i, c in enumerate((hi if x % 40 > 3 else li, li, li)):
                a.dot(x, top + i, c)
    a.row(belt + 1, cabin[0] - 1, cabin[1], li)
    # cabin
    top = 7
    shell = polygon([(roof[0], top), (roof[1], top), (cabin[1], belt + 1), (cabin[0], belt + 1)])
    a.where(shell, lambda x, y: hi if y == top else li if y <= top + 2 else b)
    slope_l = (roof[0] - cabin[0]) / (belt - top)
    slope_r = (cabin[1] - roof[1]) / (belt - top)
    y0, y1 = top + 4, belt + 1

    def left(y: float) -> float:
        return cabin[0] + slope_l * (belt - y) + 2.4

    def right(y: float) -> float:
        return cabin[1] - slope_r * (belt - y) - 2.4

    edges = [None, *pillars, None]
    for i in range(len(edges) - 1):
        lo, hi_ = edges[i], edges[i + 1]
        pts = [
            (left(y0) if lo is None else lo + 1, y0), (right(y0) if hi_ is None else hi_ - 1, y0),
            (right(y1) if hi_ is None else hi_ - 1, y1), (left(y1) if lo is None else lo + 1, y1),
        ]
        _pane(a, pts, glint=round(pts[0][0]) + 3 if pts[1][0] - pts[0][0] > 6 else None)
    # seams, handles, sill
    for d in doors:
        a.col(d, belt + 2, 22, s)
        a.row(belt + 4, d - 4, d - 3, s)
    a.row(24, x0 + 1, x1 - 2, UNDER)
    return a


def _finish(a: Art, x0: int, x1: int, ground: int = 28) -> Art:
    a.outline()
    a.ground(x0, x1, ground + 1)
    return a


def _lamps(a: Art, tail: tuple[int, int], head: tuple[int, int], bumper: int = 22) -> None:
    a.col(head[0] - 2, head[1], head[1] + 2, STEEL[0])  # a rim, so a lamp shows on cream paint
    a.box(head[0] - 1, head[1], 2, 3, HEADLAMP)
    a.box(tail[0], tail[1], 2, 3, TAILLAMP)
    a.col(tail[0] + 2, tail[1], tail[1] + 2, STEEL[0])
    a.box(head[0] - 2, bumper, 3, 2, STEEL[2])
    a.box(tail[0], bumper, 3, 2, STEEL[1])


def _wheels(a: Art, *centres: float, ground: int = 28) -> None:
    for cx in centres:
        _arch(a, cx, ground)
        _wheel(a, cx, ground)


# -- side views ---------------------------------------------------------------


def sedan_e(paint: tuple[RGB, ...]) -> Art:
    a = _side(paint, (15, 31), (7, 39), 14, 15, (2, 46), (23,), (13, 24, 34))
    _wheels(a, 11.5, 36.5)
    _lamps(a, (2, 16), (45, 17))
    return _finish(a, 3, 44)


def hatch_e(paint: tuple[RGB, ...]) -> Art:
    """Short bonnet, tall glass, a tailgate that drops straight down."""
    a = _side(paint, (9, 27), (5, 36), 14, 15, (4, 43), (21,), (21, 32))
    _wheels(a, 12.5, 34.5)
    _lamps(a, (4, 16), (42, 17))
    return _finish(a, 5, 41)


def pickup_e(paint: tuple[RGB, ...]) -> Art:
    s, b, li, hi = paint
    a = _side(paint, (22, 32), (20, 39), 14, 15, (1, 46), (), (21, 33))
    # the open bed: its far wall, the shade inside, the near rail in the light
    a.box(1, 13, 19, 3, mix(s, INK, 0.45))
    a.row(12, 1, 19, b)
    a.row(16, 1, 20, hi)
    a.row(17, 1, 20, li)
    a.box(1, 18, 19, 5, b)
    a.col(20, 13, 22, s)
    for x in (4, 9, 14):  # planks on their way somewhere
        a.box(x, 11, 5, 2, hx("#b08a5c"))
        a.row(11, x, x + 3, hx("#cfae7d"))
        a.dot(x + 4, 12, hx("#7a5a3e"))
    _wheels(a, 9.5, 37.5)
    _lamps(a, (1, 18), (45, 17))
    return _finish(a, 2, 44)


def van_e(paint: tuple[RGB, ...], trim: tuple[RGB, ...] = PAINT["green"]) -> Art:
    """A delivery van. The roundel on its side is a flower, not a word."""
    s, b, li, hi = paint
    a = Art(48, 32)
    shell = polygon([(2, 2), (34, 2), (41, 11), (45, 13), (46, 16), (46, 25), (1, 25), (1, 3)])
    a.where(shell, lambda x, y: s if y >= 23 else b)
    a.where(shell, lambda x, y: (hi if y == 2 else li) if y <= 4 and x < 36 else None)
    a.where(polygon([(38, 11), (45, 13), (46, 16), (38, 16)]), lambda x, y: li if y < 14 else None)
    # cab glass, then the door it belongs to
    _pane(a, [(29, 7), (34.6, 7), (39.5, 14), (29, 14)], glint=32)
    a.col(28, 6, 22, s)
    a.col(38, 15, 22, s)
    a.row(16, 30, 31, s)
    a.box(1, 17, 45, 6, trim[1])
    a.row(17, 1, 45, trim[2])
    a.row(22, 1, 45, trim[0])
    a.col(28, 17, 22, trim[0])
    a.col(38, 17, 22, trim[0])
    a.disc(14.5, 10.5, 5.5, 5.5, trim[1])
    for x, y in ((13, 7), (13, 12), (11, 9), (16, 9)):
        a.box(x, y, 3 if y != 9 else 2, 2 if y != 9 else 3, hi)
    a.box(13, 9, 3, 3, AMBER)
    a.row(24, 2, 44, UNDER)
    _wheels(a, 10.5, 37.5)
    _lamps(a, (1, 12), (45, 17))
    return _finish(a, 2, 44)


# -- end-on views -------------------------------------------------------------


def _half(rows: list[str], colours: dict[str, RGB], y: int, w: int = 32, h: int = 48) -> Art:
    """A symmetrical drawing typed as its left half, outside edge first."""
    a = Art(w, h)
    for i, line in enumerate(rows):
        n = len(line)
        for k, ch in enumerate(line):
            c = colours.get(ch)
            if c:
                a.dot(w // 2 - n + k, y + i, c)
                a.dot(w // 2 + n - 1 - k, y + i, c)
    return a


def _coat(paint: tuple[RGB, ...]) -> dict[str, RGB]:
    s, b, li, hi = paint
    return {
        "s": s, "b": b, "l": li, "h": hi, "d": GLASS[0], "g": GLASS[1], "G": GLASS[2], "W": GLASS[3],
        "k": UNDER, "t": TYRE[1], "T": TYRE[0], "c": STEEL[1], "C": STEEL[2], "m": STEEL[0],
        "y": HEADLAMP, "r": TAILLAMP, "p": hx("#d8d2bd"), "a": AMBER,
    }


def _end_on(rows: list[str], paint: tuple[RGB, ...], trim: tuple[RGB, ...] = PAINT["green"]) -> Art:
    coat = {**_coat(paint), "q": trim[1], "Q": trim[0], "w": hx("#b08a5c"), "v": hx("#7a5a3e")}
    return _finish(_half(rows, coat, 45 - len(rows)), 3, 27, 44)


def sedan_s(paint: tuple[RGB, ...]) -> Art:
    return _end_on(ends.SEDAN_S, paint)


def sedan_n(paint: tuple[RGB, ...]) -> Art:
    return _end_on(ends.SEDAN_N, paint)


def hatch_s(paint: tuple[RGB, ...]) -> Art:
    return _end_on(ends.HATCH_S, paint)


def hatch_n(paint: tuple[RGB, ...]) -> Art:
    return _end_on(ends.HATCH_N, paint)


def pickup_s(paint: tuple[RGB, ...]) -> Art:
    return _end_on(ends.PICKUP_S, paint)


def pickup_n(paint: tuple[RGB, ...]) -> Art:
    return _end_on(ends.PICKUP_N, paint)


def van_s(paint: tuple[RGB, ...], trim: tuple[RGB, ...] = PAINT["green"]) -> Art:
    return _end_on(ends.VAN_S, paint, trim)


def van_n(paint: tuple[RGB, ...], trim: tuple[RGB, ...] = PAINT["green"]) -> Art:
    return _end_on(ends.VAN_N, paint, trim)


# -- buses --------------------------------------------------------------------

#: The town's own bus: cream over pine, with a mustard pinstripe.
BUS_TOP = ramp("#a89f8c", "#d9d0bb", "#efe7d4", "#fcf8ec")
BUS_LOW = ramp("#2c4a45", "#456b62", "#6b9284", "#9dbbaa")
PIN = hx("#c79a4b")
#: School-bus yellow, a shade off the paper so it does not shout.
SCHOOL = ramp("#96692c", "#cf9a43", "#e7bd6c", "#f6dca0")
#: Glass a lit cabin shows through after dark (see ``LIT`` in the kit).
CABIN = hx("#4d7785")
CABIN_GLINT = hx("#80a9b0")


def _cabin(a: Art, x: int, y: int, w: int, h: int) -> None:
    a.box(x, y, w, h, CABIN)
    a.row(y + h - 1, x, x + w - 1, GLASS[0])
    for i in range(min(h - 2, 5)):
        for k in (0, 1, 3):
            if w > 6 and x + w - 5 - i + k >= x:
                a.dot(x + w - 5 - i + k, y + i, CABIN_GLINT)


def bus_e() -> Art:
    """The town bus from the kerb: two doors, five windows, room for people."""
    a = Art(112, 48)
    ground = 44
    body = polygon([(2, 9), (4, 7), (107, 7), (109, 9), (110, 20), (110, 40), (1, 40), (1, 11)])
    a.where(body, lambda x, y: BUS_TOP[1] if y < 29 else BUS_LOW[1])
    a.where(body, lambda x, y: (BUS_TOP[3] if y == 7 else BUS_TOP[2]) if y < 12 else None)
    a.slab(24, 4, 30, 4, BUS_TOP)  # the air conditioner on the roof
    a.slab(70, 5, 10, 3, BUS_TOP)
    a.row(28, 1, 109, PIN)
    a.row(29, 1, 109, BUS_LOW[2])
    a.where(body, lambda x, y: BUS_LOW[0] if y >= 37 else None)
    # the band of windows, one piece of dark glass with thin posts
    a.box(4, 13, 105, 13, INK)
    for x, w in ((5, 14), (20, 14), (35, 9), (59, 14), (74, 14)):
        _cabin(a, x, 14, w, 11)
    # two doors: folding leaves, glass to the step
    for x, w in ((45, 13), (90, 11)):
        a.box(x, 13, w, 25, INK)
        half = (w - 3) // 2
        for k in range(2):
            lx = x + 1 + k * (half + 1)
            a.box(lx, 14, half, 22, CABIN)
            a.box(lx, 30, half, 6, BUS_LOW[1])
            a.col(lx + half - 1, 15, 20, CABIN_GLINT)
    # the front: windscreen in profile, destination box, lamps
    a.box(102, 13, 8, 14, CABIN)
    a.col(102, 12, 38, INK)
    a.box(104, 14, 2, 6, CABIN_GLINT)
    a.box(84, 9, 17, 3, INK)
    for x in range(86, 100, 3):
        a.row(10, x, x + 1, AMBER)
    a.box(108, 31, 2, 4, HEADLAMP)
    a.box(1, 30, 2, 4, TAILLAMP)
    a.box(107, 37, 3, 2, STEEL[2])
    a.box(1, 37, 3, 2, STEEL[1])
    a.row(39, 2, 108, UNDER)
    for cx in (24.5, 81.5):
        a.where(lambda x, y, c=cx: ellipse(c, 38.5, 7.5, 7.5)(x, y) and a.solid(int(x), int(y)) and y > 31, lambda x, y: UNDER)
        _wheel(a, cx, ground, r=6)
    a.outline()
    a.ground(3, 108, ground + 1)
    return a


def schoolbus_e() -> Art:
    """The school bus: a bonnet, a row of small windows, black rub rails."""
    a = Art(96, 48)
    s, b, li, hi = SCHOOL
    ground = 44
    shell = polygon([(2, 12), (5, 8), (72, 8), (76, 11), (79, 24), (93, 26), (94, 29), (94, 40), (1, 40), (1, 15)])
    a.where(shell, lambda x, y: b)
    a.where(shell, lambda x, y: (hi if y == 8 else li) if y < 13 and x < 74 else (li if 25 < y + 0 < 29 and x >= 79 else None))
    a.where(shell, lambda x, y: s if y >= 37 else None)
    for x in range(6, 60, 9):
        a.box(x - 1, 14, 9, 11, INK)
        _cabin(a, x, 15, 7, 9)
        a.row(19, x, x + 6, INK)
    # driver's glass and the folding door
    a.box(61, 14, 10, 25, INK)
    a.box(62, 15, 3, 21, CABIN)
    a.box(67, 15, 3, 21, CABIN)
    a.col(64, 16, 22, CABIN_GLINT)
    a.col(69, 16, 22, CABIN_GLINT)
    a.where(polygon([(72, 14), (75, 14), (78, 24), (72, 24)]), lambda x, y: CABIN)
    for y in (27, 32):  # rub rails
        a.row(y, 1, 60, INK)
    a.row(33, 72, 93, INK)
    a.row(29, 80, 93, li)
    a.box(92, 30, 2, 3, HEADLAMP)
    a.box(1, 28, 2, 4, TAILLAMP)
    a.box(3, 10, 3, 2, hx("#a8503c"))  # the warning lamps on the roof edge
    a.box(69, 10, 3, 2, hx("#a8503c"))
    a.box(92, 36, 3, 3, INK)
    a.row(39, 2, 92, UNDER)
    # the stop arm, folded flat: a small red octagon with a pale rim
    a.disc(57.5, 29.5, 3, 3, hx("#efe7d4"))
    a.disc(57.5, 29.5, 2, 2, hx("#a8453c"))
    for cx in (20.5, 82.5):
        a.where(lambda x, y, c=cx: ellipse(c, 38.5, 7.5, 7.5)(x, y) and a.solid(int(x), int(y)) and y > 31, lambda x, y: UNDER)
        _wheel(a, cx, ground, r=6)
    a.outline()
    a.ground(3, 93, ground + 1)
    return a


def _bus_end(front: bool, school: bool) -> Art:
    """A bus head-on or from behind, 30 wide: mostly roof, then its face."""
    top = SCHOOL if school else BUS_TOP
    low = SCHOOL if school else BUS_LOW
    a = Art(32, 80)
    y0, face, ground = 4, 46, 76
    a.box(3, y0, 26, face - y0, top[2])
    a.col(2, y0 + 2, 72, top[1])
    a.col(29, y0 + 2, 72, top[0])
    a.col(3, y0 + 1, face - 1, top[1])
    a.col(28, y0 + 1, face - 1, top[1])
    a.row(y0, 5, 26, top[3])
    a.row(face - 1, 3, 28, top[1])
    if school:
        for y in range(y0 + 6, face - 6, 7):  # the ribs of the roof
            a.row(y, 4, 27, top[1])
        a.slab(12, y0 + 11, 8, 6, top)
    else:
        a.slab(8, y0 + (6 if front else 20), 16, 14, top)
        for y in range(y0 + (9 if front else 23), y0 + (18 if front else 32), 2):
            a.row(y, 10, 21, top[1])
        a.slab(11, y0 + (28 if front else 6), 10, 6, top)
    a.box(3, face, 26, 27, low[1] if not school else top[1])
    if front:
        a.box(3, face, 26, 5, INK)
        if not school:
            for x in range(8, 24, 3):
                a.row(face + 2, x, x + 1, AMBER)
        else:
            a.box(3, face, 26, 5, top[1])
            for x in (5, 24):
                a.box(x, face + 1, 3, 2, hx("#a8503c"))
        glass_y = face + 5
        a.box(3, glass_y, 26, 11, INK)
        a.box(4, glass_y + 1, 24, 9, CABIN)
        a.col(15, glass_y + 1, glass_y + 9, INK)
        a.col(16, glass_y + 1, glass_y + 9, INK)
        for i in range(5):
            for x in (10, 11, 13, 22, 23):
                a.dot(x - i, glass_y + 1 + i, CABIN_GLINT)
        yb = glass_y + 11
        a.row(yb, 3, 28, low[2])
        if school:
            a.slab(5, yb, 22, 6, top)  # the bonnet, foreshortened
            a.box(9, yb + 5, 14, 5, INK)
            for y in (yb + 6, yb + 8):
                a.row(y, 10, 21, STEEL[0])
        else:
            a.row(yb + 1, 3, 28, PIN)
            a.box(12, yb + 5, 8, 3, BUS_LOW[0])
        for x in (4, 24):
            a.box(x, yb + 4, 4, 3, HEADLAMP)
            a.row(yb + 7, x, x + 3, STEEL[0])
        # mirrors on their arms
        a.box(1, glass_y + 1, 2, 5, INK)
        a.box(29, glass_y + 1, 2, 5, INK)
    else:
        a.box(5, face + 2, 22, 10, INK)
        a.box(6, face + 3, 20, 8, CABIN)
        for i in range(4):
            a.dot(12 - i, face + 3 + i, CABIN_GLINT)
            a.dot(13 - i, face + 3 + i, CABIN_GLINT)
        if school:
            a.box(11, face + 1, 10, 24, INK)  # the emergency door
            a.box(12, face + 2, 8, 22, top[1])
            a.box(13, face + 3, 6, 8, CABIN)
            for y in (face + 14, face + 19):
                a.row(y, 3, 28, INK)
        else:
            a.row(face + 13, 3, 28, PIN)
            for y in range(face + 16, face + 22, 2):
                a.row(y, 9, 22, BUS_LOW[0])
        for x in (3, 26):
            a.box(x, face + 15, 3, 5, TAILLAMP)
    a.box(3, 71, 26, 2, STEEL[1])
    a.row(71, 3, 28, STEEL[2])
    a.box(12, 70, 8, 3, hx("#d8d2bd"))
    a.row(73, 4, 27, UNDER)
    for x in (3, 24):
        a.box(x, 73, 5, 4, TYRE[1])
        a.row(76, x, x + 4, TYRE[0])
    a.outline()
    a.ground(3, 28, ground + 1)
    return a


def bus_s() -> Art:
    return _bus_end(True, False)


def bus_n() -> Art:
    return _bus_end(False, False)


def schoolbus_s() -> Art:
    return _bus_end(True, True)


def schoolbus_n() -> Art:
    return _bus_end(False, True)


# -- the garage ------------------------------------------------------------------------

_BODIES = (
    ("car", (sedan_e, sedan_s, sedan_n), ("red", "blue", "white", "silver", "green"), "a saloon"),
    ("hatch", (hatch_e, hatch_s, hatch_n), ("red", "blue", "white", "silver", "green"), "a small hatchback"),
    ("pickup", (pickup_e, pickup_s, pickup_n), ("red", "green", "silver"), "a pickup with planks in the bed"),
)
#: Which way a vehicle's drawing points: ``h`` east, ``v`` south, ``n`` north.
WAYS = ("h", "v", "n")


def _parked(name: str, paint, use: str) -> Piece:
    art = paint()
    x, y, w, h = footing(art, 0.8, 0)
    return Piece(name, paint, use, "vehicle", (x, y, w, h))


PIECES: list[Piece] = []
for _body, _views, _colours, _what in _BODIES:
    for _colour in _colours:
        for _way, _view in zip(WAYS, _views, strict=True):
            PIECES.append(_parked(f"{_body}_{_colour}_{_way}", partial(_view, PAINT[_colour]), _what))
for _colour, _coat_, _trim in (("white", PAINT["white"], PAINT["green"]), ("blue", PAINT["blue"], PAINT["white"])):
    for _way, _view in zip(WAYS, (van_e, van_s, van_n), strict=True):
        PIECES.append(_parked(f"van_{_colour}_{_way}", partial(_view, _coat_, _trim), "a florist's van"))
for _name, _views, _what in (("bus", (bus_e, bus_s, bus_n), "the town bus"), ("schoolbus", (schoolbus_e, schoolbus_s, schoolbus_n), "the school bus")):
    for _way, _view in zip(WAYS, _views, strict=True):
        PIECES.append(_parked(f"{_name}_{_way}", _view, _what))
