"""The market, the back garden, the porch, and what is pulled up by the water."""

from __future__ import annotations

from functools import partial

from .brush import INK, RGB, Art, hx, polygon, ramp
from .piece import Seat, flat, prop
from .plants import CABBAGE, CARROT, SQUASH, TERRACOTTA, TIMBER
from .street import BLUE, BRICKRED, CREAM, IRON, MUSTARD, PINE, STEEL

STRAW = ramp("#96753d", "#c39d56", "#dfc07f", "#f2dfae")
BRONZE = ramp("#2f4a46", "#4a6d63", "#739483", "#a9bfa4")
WATER = ramp("#3e6474", "#5a8da0", "#8bbac1", "#d2e6df")
SAND = ramp("#b89a6c", "#d2b88b", "#e6d3ac")
APPLE = ramp("#8f3b38", "#b85c4d", "#d98d73")


# -- the market --------------------------------------------------------------------------


def _heap(a: Art, x: int, y: int, w: int, kind: str) -> None:
    """A sloping tray of produce."""
    a.box(x, y, w, 7, TIMBER[0])
    r = {"apples": APPLE, "greens": CABBAGE[1:], "carrots": (CARROT[0], CARROT[1], SQUASH[2]), "bread": (TIMBER[1], TIMBER[2], TIMBER[3]), "squash": SQUASH}[kind]
    for j in range(2):
        for i in range(3):
            px, py = x + 1 + i * 4 - j, y + j * 3
            a.box(px, py, 3, 3, r[1])
            a.box(px, py, 2, 1, r[2])
            a.dot(px + 2, py + 2, r[0])
    a.row(y + 7, x, x + w - 1, TIMBER[3])


def stall(r=BRICKRED, goods: tuple[str, str, str] = ("apples", "greens", "carrots")) -> Art:
    """A market stall: a striped awning on poles over three trays."""
    a = Art(48, 48)
    for x in (4, 42):
        a.col(x, 12, 43, TIMBER[2])
        a.col(x + 1, 12, 43, TIMBER[0])
    a.box(6, 17, 36, 9, hx("#4a3f44"))
    for k, kind in enumerate(goods):
        _heap(a, 6 + k * 12, 25, 12, kind)
    a.slab(5, 33, 38, 9, (TIMBER[0], TIMBER[1], TIMBER[2]))
    for x in (17, 30):
        a.col(x, 34, 40, TIMBER[0])
    cloth = polygon([(6, 3), (42, 3), (46, 14), (2, 14)])

    def stripe(x: int, y: int) -> RGB:
        k = int((24 + (x + 0.5 - 24) * (18 / (18 + (y - 3) * 0.36)) - 6) // 6)
        tone = CREAM if k % 2 else r
        return tone[3] if y == 3 else tone[2] if y < 9 else tone[1]

    a.where(cloth, stripe)
    for x in range(2, 46):
        k = (x - 2) // 5
        tone = CREAM if k % 2 else r
        a.dot(x, 14, tone[1])
        a.dot(x, 15, tone[1])
        if (x - 2) % 5 in (1, 2, 3):
            a.dot(x, 16, tone[0])
    a.outline()
    a.ground(4, 44, 44, rows=2)
    return a


def crate(kind: str = "") -> Art:
    """A slatted box, empty or full. Knee high."""
    a = Art(16, 16)
    a.slab(2, 5, 12, 9, (TIMBER[0], TIMBER[1], TIMBER[2]))
    for y in (8, 11):
        a.row(y, 2, 13, TIMBER[0])
    a.col(4, 5, 13, TIMBER[2])
    a.col(11, 5, 13, TIMBER[0])
    if kind:
        r = {"apples": APPLE, "greens": CABBAGE[1:], "bread": (TIMBER[1], TIMBER[2], TIMBER[3])}[kind]
        for x, y in ((3, 3), (6, 2), (9, 3), (12, 4), (4, 5), (7, 4), (10, 5)):
            a.box(x, y, 2, 2, r[1])
            a.dot(x, y, r[2])
    a.outline()
    a.ground(2, 14, 15, rows=1)
    return a


def crates() -> Art:
    """Three crates, stacked by someone in a hurry."""
    a = Art(32, 32)
    c = crate()
    a.lay(c, 1, 16)
    a.lay(crate("apples"), 15, 16)
    a.lay(c, 7, 7)
    return a


def barrel() -> Art:
    """An oak cask, waist high."""
    a = Art(16, 16)
    for y in range(2, 14):
        bulge = 1 if 4 <= y <= 11 else 0
        x0, x1 = 4 - bulge, 11 + bulge
        for x in range(x0, x1 + 1):
            k = (x - x0) / (x1 - x0)
            a.dot(x, y, TIMBER[2] if k < 0.3 else TIMBER[1] if k < 0.7 else TIMBER[0])
    a.row(1, 5, 10, TIMBER[3])
    a.row(2, 5, 10, TIMBER[0])
    for y in (4, 10):
        a.row(y, 3 if y != 4 else 3, 12, IRON[1])
        a.dot(4, y, IRON[3])
    a.outline()
    a.ground(4, 12, 15, rows=1)
    return a


def sacks() -> Art:
    """Two feed sacks, leaning on each other."""
    a = Art(32, 16)
    for x, y, w in ((4, 4, 11), (15, 5, 12)):
        a.ball(x + w / 2, y + 5.5, w / 2, 5.5, (SAND[0], SAND[1], SAND[1], SAND[2]))
        a.box(x + w // 2 - 2, y - 2, 4, 2, SAND[1])
        a.row(y, x + w // 2 - 2, x + w // 2 + 1, SAND[0])
    a.letters(["g...g", ".g.g.", "..g..", "..g.."], {"g": PINE[1]}, 19, 9)
    a.outline()
    a.ground(4, 27, 15, rows=1)
    return a


def basket() -> Art:
    a = Art(16, 16)
    for y in range(8, 14):
        for x in range(4 - (y < 11), 12 + (y < 11)):
            a.dot(x, y, STRAW[(x + y) % 2 + 1])
    a.row(8, 3, 12, STRAW[3])
    for x, y in ((4, 6), (7, 5), (10, 6)):
        a.box(x, y, 2, 2, APPLE[1])
        a.dot(x, y, APPLE[2])
    for x, y in ((3, 7), (3, 6), (4, 4), (5, 3), (6, 2), (7, 2), (8, 2), (9, 2), (10, 3), (11, 4), (12, 6), (12, 7)):
        a.dot(x, y, STRAW[0])
    a.outline()
    a.ground(4, 12, 15, rows=1)
    return a


def cider_stand() -> Art:
    """A trestle with a keg on it and a row of cups."""
    a = Art(32, 32)
    a.slab(2, 17, 28, 11, (TIMBER[0], TIMBER[1], TIMBER[2]))
    a.row(16, 1, 30, TIMBER[3])
    a.row(17, 1, 30, TIMBER[2])
    a.ball(10, 10, 7.5, 6, (TIMBER[0], TIMBER[1], TIMBER[1], TIMBER[2]))
    for x in (6, 13):
        a.col(x, 5, 15, IRON[1])
    a.box(17, 11, 2, 2, MUSTARD[2])
    for x in (20, 24, 28):
        a.box(x, 13, 2, 3, CREAM[3])
    a.box(8, 20, 8, 5, CREAM[2])  # an apple painted on a card
    a.box(11, 21, 3, 3, APPLE[1])
    a.dot(12, 20, PINE[1])
    a.outline()
    a.ground(2, 30, 29)
    return a


def jam_table() -> Art:
    """A cloth, a pyramid of jars and a tin for the money."""
    a = Art(32, 32)
    a.box(2, 16, 28, 11, CREAM[2])
    for y in range(17, 27):
        for x in range(2, 30):
            if (x // 3 + y // 3) % 2 == 0:
                a.dot(x, y, BRICKRED[3])
    a.row(16, 1, 30, CREAM[3])
    a.row(26, 2, 29, CREAM[0])
    jars = (APPLE, SQUASH, (hx("#5b3350"), hx("#7f4c6c"), hx("#a97894")))
    for n, (x, y) in enumerate(((5, 11), (10, 11), (15, 11), (7, 6), (12, 6), (10, 1))):
        r = jars[n % 3]
        a.box(x, y + 1, 4, 4, r[1])
        a.col(x, y + 1, y + 4, r[2])
        a.row(y, x, x + 3, CREAM[3])
    a.slab(23, 11, 5, 5, STEEL)
    a.outline()
    a.ground(2, 30, 29)
    return a


# -- by the porch ----------------------------------------------------------------------------


def rocker(r=TIMBER) -> Art:
    """A porch rocker, set at an angle to the street."""
    a = Art(16, 32)
    a.box(4, 12, 8, 11, r[1])
    for x in (4, 6, 8, 10):
        a.col(x, 12, 21, r[2])
        a.col(x + 1, 13, 21, INK if x < 10 else r[1])
    a.row(11, 4, 11, r[3])
    a.box(3, 22, 10, 2, r[3])
    a.row(24, 3, 12, r[1])
    a.row(18, 2, 3, r[2])
    a.row(18, 12, 13, r[1])
    a.col(2, 18, 27, r[1])
    a.col(13, 18, 27, r[0])
    a.row(28, 2, 13, r[1])
    a.dot(1, 27, r[2])
    a.dot(14, 27, r[0])
    a.outline()
    a.ground(2, 13, 30)
    return a


def doormat() -> Art:
    a = Art(16, 16)
    a.box(2, 4, 12, 7, STRAW[1])
    a.row(4, 2, 13, STRAW[2])
    a.box(3, 5, 10, 1, TERRACOTTA[1])
    a.box(3, 9, 10, 1, TERRACOTTA[1])
    a.outline(0.5)
    return a


def boots() -> Art:
    """Wellingtons, left where they came off."""
    a = Art(16, 16)
    for x, r in ((4, PINE), (9, PINE)):
        a.box(x, 7, 3, 6, r[1])
        a.col(x, 7, 12, r[2])
        a.box(x, 12, 4, 2, r[1])
        a.row(7, x, x + 2, r[3])
    a.outline()
    a.ground(4, 12, 15, rows=1)
    return a


def firewood() -> Art:
    """Split logs, stacked for the winter."""
    a = Art(32, 16)
    a.box(3, 3, 26, 11, INK)
    for j in range(3):
        for i in range(5):
            cx, cy = 5.5 + i * 5 + (1.5 if j == 1 else 0), 12 - j * 4
            a.disc(cx, cy, 2.2, 2, TIMBER[2])
            a.dot(int(cx) - 1, int(cy) - 1, TIMBER[3])
            a.dot(int(cx), int(cy), TIMBER[1])
    a.outline()
    a.ground(3, 29, 15, rows=1)
    return a


def grill() -> Art:
    a = Art(16, 32)
    a.ball(8, 14, 6, 5, IRON)
    a.row(15, 2, 13, IRON[0])
    a.box(7, 8, 2, 2, TIMBER[2])
    a.line(5, 19, 3, 28, IRON[2])
    a.line(10, 19, 12, 28, IRON[1])
    a.row(24, 5, 10, IRON[2])
    a.outline()
    a.ground(3, 13, 30)
    return a


def pumpkins() -> Art:
    """Three on the step, the smallest one already carved."""
    a = Art(32, 16)
    for cx, cy, rx, ry in ((8, 9, 6, 5), (24, 10, 5, 4), (17, 11, 4, 3.4)):
        a.ball(cx, cy, rx, ry, (SQUASH[0], SQUASH[0], SQUASH[1], SQUASH[2]))
        a.col(int(cx), int(cy - ry) + 1, int(cy + ry) - 2, SQUASH[0])
        a.box(int(cx), int(cy - ry) - 1, 1, 2, PINE[1])
    for x, y in ((16, 10), (19, 10), (16, 12), (17, 12), (18, 12), (19, 12)):
        a.dot(x, y, INK)
    a.outline()
    a.ground(4, 27, 14)
    return a


def laundry() -> Art:
    """A line between two posts: a shirt, a sheet, somebody's socks."""
    a = Art(64, 32)
    for x in (3, 59):
        a.col(x, 4, 28, TIMBER[2])
        a.col(x + 1, 4, 28, TIMBER[0])
        a.row(4, x - 2, x + 3, TIMBER[3])
    for x in range(5, 59):
        a.dot(x, 5 + round(2.6 * (1 - ((x - 32) / 27) ** 2)), CREAM[1])
    a.box(11, 8, 12, 12, BLUE[2])  # a shirt by its hem
    a.box(9, 8, 3, 6, BLUE[2])
    a.box(22, 8, 3, 6, BLUE[2])
    a.col(22, 9, 19, BLUE[1])
    a.row(19, 11, 22, BLUE[1])
    a.box(15, 8, 4, 2, BLUE[3])
    a.box(28, 9, 14, 15, CREAM[3])
    for x in (31, 36, 40):
        a.col(x, 10, 23, CREAM[2])
    a.row(23, 28, 41, CREAM[1])
    for x, r in ((45, BRICKRED), (50, MUSTARD), (54, BRICKRED)):
        a.box(x, 7, 2, 6, r[2])
        a.box(x, 12, 3, 2, r[1])
    for x in (12, 21, 29, 40, 45, 51, 55):
        a.dot(x, 7, TIMBER[3])
    a.outline()
    a.ground(2, 5, 29, rows=1)
    a.ground(58, 61, 29, rows=1)
    return a


def wheelbarrow() -> Art:
    a = Art(32, 16)
    a.where(polygon([(6, 4), (22, 4), (18, 10), (9, 10)]), lambda x, y: PINE[2] if y < 6 else PINE[1])
    a.row(4, 6, 21, PINE[3])
    a.line(18, 8, 28, 5, TIMBER[2])
    a.disc(6.5, 11.5, 2.8, 2.8, IRON[1])
    a.dot(6, 11, STEEL[2])
    a.line(17, 10, 19, 14, IRON[1])
    for x in range(9, 20, 3):
        a.box(x, 2, 2, 2, hx("#6b5143"))
    a.outline()
    a.ground(5, 21, 15, rows=1)
    return a


# -- the water ------------------------------------------------------------------------------


def canoe(r=BRICKRED) -> Art:
    """Pulled up on the grass, paddle across the thwarts."""
    a = Art(48, 16)
    hull = polygon([(1, 5), (6, 8), (42, 8), (47, 5), (43, 12), (37, 14), (11, 14), (5, 12)])
    a.where(hull, lambda x, y: r[2] if y < 9 else r[1] if y < 12 else r[0])
    a.where(polygon([(5, 7), (43, 7), (39, 9.5), (9, 9.5)]), lambda x, y: TIMBER[0])
    a.row(8, 6, 41, TIMBER[2])
    for x in (15, 31):
        a.box(x, 7, 2, 3, TIMBER[3])
    a.line(18, 5, 34, 10, TIMBER[2])
    a.box(33, 9, 4, 2, TIMBER[3])
    a.outline()
    a.ground(9, 39, 15, rows=1)
    return a


def rowboat() -> Art:
    """Moored, riding low, one oar shipped."""
    a = Art(48, 32)
    hull = polygon([(2, 12), (8, 8), (38, 8), (46, 14), (40, 23), (9, 23), (3, 18)])
    a.where(hull, lambda x, y: CREAM[2] if y < 18 else BLUE[1])
    a.where(polygon([(7, 11), (37, 11), (42, 14.5), (37, 18), (8, 18), (6, 15)]), lambda x, y: TIMBER[0] if y < 13 else TIMBER[1])
    for x in (13, 24, 34):
        a.box(x, 10, 4, 8, TIMBER[2])
        a.col(x, 10, 17, TIMBER[3])
    a.line(16, 12, 40, 7, TIMBER[3])
    a.outline()
    for x in range(4, 42, 1):
        if (x // 3) % 3:
            a.dot(x, 25, (*WATER[3], 170))
    return a


_BUYERS = (Seat(14, 52, "up", "stall"), Seat(34, 52, "up", "stall"))

PIECES = [
    *[
        prop(f"stall_{n}", partial(stall, r, g), "market stall; customers stand at the counter", solid=(3, 18, 42, 26), seats=_BUYERS)
        for n, r, g in (
            ("red", BRICKRED, ("apples", "greens", "carrots")),
            ("green", PINE, ("squash", "bread", "greens")),
            ("gold", MUSTARD, ("bread", "apples", "squash")),
        )
    ],
    prop("crate", crate, "empty crate, knee high"),
    prop("crate_apples", partial(crate, "apples"), "a full crate; stalls, shop doors, the orchard"),
    prop("crate_greens", partial(crate, "greens"), "a full crate; stalls, shop doors, the orchard"),
    prop("crate_bread", partial(crate, "bread"), "a full crate; stalls, shop doors, the orchard"),
    prop("crates", crates, "three crates, stacked"),
    prop("barrel", barrel, "oak cask, waist high"),
    prop("sacks", sacks, "two feed sacks"),
    prop("basket", basket, "a basket of apples"),
    prop("cider_stand", cider_stand, "a keg on a trestle", seats=(Seat(16, 36, "up", "stall"),)),
    prop("jam_table", jam_table, "jars on a checked cloth", seats=(Seat(16, 36, "up", "stall"),)),
    prop("rocker", rocker, "porch rocking chair"),
    flat("doormat", doormat, "in front of a house door"),
    prop("boots", boots, "by a back door", solid=None),
    prop("firewood", firewood, "against a house or shed wall"),
    prop("grill", grill, "back gardens, the firehouse"),
    prop("pumpkins", pumpkins, "autumn doorsteps, farm stands"),
    prop("laundry", laundry, "a washing line across a back garden", solid=(2, 22, 60, 7)),
    prop("wheelbarrow", wheelbarrow, "gardens and farms"),
    prop("canoe_red", canoe, "pulled up by the water"),
    prop("canoe_green", partial(canoe, PINE), "pulled up by the water"),
    prop("rowboat", rowboat, "afloat, beside a dock", solid=None),
]
