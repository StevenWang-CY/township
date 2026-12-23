"""Harlow Crossing: what stands along Route 9. A slice you can see from the
lights, Engine 2, the pumps, the pipe the creek goes through."""

from __future__ import annotations

from .brush import INK, Art, arched, ellipse, hx, mix, polygon, ramp, sink
from .piece import Piece, prop
from .plants import STONE, TIMBER
from .roofs import SHINGLES
from .shops import BOARD, picture
from .street import BLUE, BRICKRED, CREAM, GLASS, IRON, MUSTARD, PINE, STEEL
from .walls import ASHLAR, _face

CHEESE = ramp("#c98f3e", "#e2b458", "#f0cf7e", "#f9e5ad")
ENGINE = ramp("#7c2f2c", "#a84339", "#c4604f", "#dd8a75")


def slice_sign() -> Art:
    """A slice of plain, three metres tall, on two pipes over the roof: four
    tiles by five."""
    a = Art(64, 80)
    for x in (20, 42):
        a.box(x, 52, 3, 26, IRON[1])
        a.col(x, 52, 77, IRON[3])
    a.line(22, 74, 42, 58, IRON[2])
    a.where(polygon([(3, 12), (61, 12), (32, 70)]), lambda x, y: CHEESE[2] if x < 40 else CHEESE[1])
    a.where(polygon([(3, 12), (9, 12), (33, 60), (32, 70)]), lambda x, y: CHEESE[3])
    a.where(polygon([(1, 5), (63, 5), (62, 15), (2, 15)]), lambda x, y: hx("#b98148") if y < 9 else hx("#96623a"))
    a.row(5, 2, 61, hx("#dbb077"))
    for x in range(4, 62, 9):
        a.ball(x + 1, 8, 5, 4, (hx("#96623a"), hx("#b98148"), hx("#d7a767")))
    for x, y, r in ((18, 24, 5), (42, 25, 5), (30, 38, 5), (33, 53, 3.4)):
        a.disc(x, y, r, r * 0.9, BRICKRED[0])
        a.disc(x - 0.4, y - 0.5, r - 1, r * 0.9 - 1, BRICKRED[1])
        a.dot(round(x) - 2, round(y) - 2, BRICKRED[3])
    for x, y in ((28, 22), (36, 31), (24, 34), (39, 40), (30, 47)):
        a.box(x, y, 3, 1, PINE[2])
        a.dot(x + 1, y + 1, PINE[1])
    for x, y, tall in ((14, 34, 5), (47, 38, 6), (26, 58, 5), (37, 60, 7)):  # where it drips
        a.box(x, y, 2, tall, CHEESE[1])
        a.dot(x, y + tall, CHEESE[3])
    a.outline()
    return a


def pylon() -> Art:
    """The plaza's board by the road: a picture for each shop, one space to
    let. Three tiles by seven."""
    a = Art(48, 112)
    for x in (8, 37):
        a.box(x, 60, 4, 49, STEEL[1])
        a.col(x, 60, 108, STEEL[3])
        a.col(x + 3, 60, 108, STEEL[0])
    a.box(3, 106, 42, 4, STONE[1])
    a.row(106, 3, 44, STONE[3])
    a.box(2, 2, 44, 62, INK)
    a.box(3, 3, 42, 60, CREAM[1])
    a.where(polygon([(3, 14), (24, 4), (45, 14), (45, 3), (3, 3)]), lambda x, y: BRICKRED[1])
    for k, icon in enumerate(("mortar", "bank", "scissors", "hanger")):
        y = 15 + k * 12
        a.box(5, y, 38, 11, BOARD[icon][1])
        a.row(y, 5, 42, BOARD[icon][2])
        a.lay(picture(icon), 8, y + 1)
        a.box(21, y + 3, 18 - k * 2, 2, CREAM[2])
        a.box(21, y + 7, 11 + k, 1, CREAM[1])
    a.outline()
    a.ground(4, 44, 110)
    return a


def engine(num: str = "2") -> Art:
    """Engine 2, washed on Sundays: seven tiles by three, facing east."""
    a = Art(112, 48)
    r = ENGINE
    a.box(5, 12, 68, 26, r[1])
    a.row(12, 5, 72, r[3])
    a.box(5, 32, 104, 6, r[0])
    a.box(72, 7, 36, 31, r[1])  # the cab
    a.row(7, 73, 105, r[3])
    a.row(8, 72, 107, r[2])
    a.where(polygon([(94, 11), (105, 11), (108, 22), (94, 22)]), lambda x, y: GLASS[1])
    a.box(76, 11, 15, 11, GLASS[1])
    for x0 in (88, 103):
        for i in range(6):
            a.dot(x0 - i, 13 + i, GLASS[2])
            a.dot(x0 - 1 - i, 13 + i, GLASS[2])
    a.col(92, 8, 36, r[0])
    a.col(74, 8, 36, r[0])
    a.box(88, 25, 3, 1, STEEL[3])
    a.box(5, 23, 104, 3, CREAM[3])  # the white line
    a.row(26, 5, 108, MUSTARD[2])
    for x in range(9, 70, 13):  # lockers
        a.box(x, 14, 11, 8, r[0])
        a.box(x + 1, 15, 9, 6, STEEL[2])
        a.row(15, x + 1, x + 9, STEEL[3])
        for y in (17, 19):
            a.row(y, x + 1, x + 9, STEEL[1])
    a.box(37, 27, 20, 9, STEEL[1])  # the pump panel
    for x, y in ((41, 30), (47, 30), (53, 30), (44, 34), (50, 34)):
        a.disc(x, y, 1.8, 1.8, CREAM[3])
        a.dot(x, y, INK)
    a.box(8, 6, 62, 2, STEEL[3])  # the ladder
    a.box(8, 10, 62, 2, STEEL[2])
    for x in range(10, 70, 5):
        a.col(x, 6, 11, STEEL[1])
    a.box(80, 3, 14, 4, BRICKRED[2])
    a.box(83, 3, 4, 4, hx("#f2b8a2"))
    a.box(90, 3, 4, 4, BLUE[2])
    a.box(107, 28, 3, 4, hx("#f5e3b0"))
    a.box(106, 34, 5, 4, STEEL[2])
    a.disc(83, 30, 5, 5, MUSTARD[1])
    a.disc(83, 30, 4, 4, CREAM[3])
    for y, row in enumerate(("ww.", "..w", ".w.", "w..", "www")):
        for x, ch in enumerate(row):
            if ch == "w" and num == "2":
                a.dot(82 + x, 28 + y, BRICKRED[0])
    for cx in (22, 34, 95):
        a.disc(cx, 39, 6.6, 6.6, INK)
        a.disc(cx, 39, 5.4, 5.4, IRON[0])
        a.disc(cx, 39, 3, 3, STEEL[2])
        a.dot(cx, 39, IRON[1])
    a.outline()
    a.ground(8, 108, 45)
    return a


def hose_tower() -> Art:
    """Where the hoses dry, and the siren sits: brick, louvred at the top.
    Three tiles by ten."""
    a = Art(48, 160)
    for y in range(26, 159):
        for x in range(4, 44):
            c = _face("brick", x, y)
            a.dot(x, y, mix(c, INK, 0.18) if x > 36 else c)
    r = SHINGLES["slate"]
    a.where(polygon([(24, 4), (47, 26), (1, 26)]), lambda x, y: r[3] if x < 24 else r[1])
    a.row(26, 1, 46, CREAM[3])
    a.row(27, 1, 46, CREAM[1])
    a.row(28, 4, 43, mix(INK, _face("brick", 8, 8), 0.4))
    a.box(22, 0, 5, 5, BRICKRED[1])
    a.row(0, 22, 26, BRICKRED[3])
    a.box(11, 34, 26, 26, sink(ASHLAR[0], 0.4))
    a.box(12, 35, 24, 24, hx("#4a3a4a"))
    for y in range(36, 59, 4):
        a.row(y, 12, 35, CREAM[2])
        a.row(y + 1, 12, 35, CREAM[0])
    a.box(10, 60, 28, 3, ASHLAR[3])
    a.row(62, 10, 37, ASHLAR[0])
    for y0 in (78, 112):
        a.where(arched(24, y0 + 6, 6, 5, y0 + 20), lambda x, y: ASHLAR[3])
        a.where(arched(24, y0 + 6, 4.4, 4, y0 + 19), lambda x, y: GLASS[1])
        a.row(y0 + 11, 20, 27, ASHLAR[3])
        a.box(17, y0 + 20, 14, 2, ASHLAR[3])
        a.panes.append([(20, y0 + 3, 8, 8), (20, y0 + 12, 8, 7)])
    for x0 in (4, 40):  # quoins
        for y in range(29, 158):
            w = 4 if (y // 4) % 2 else 2
            for i in range(w):
                x = x0 + i if x0 == 4 else x0 + 3 - i
                a.dot(x, y, ASHLAR[1] if y % 4 == 3 else ASHLAR[2])
    a.box(4, 152, 40, 6, ASHLAR[1])
    a.row(152, 4, 43, ASHLAR[3])
    a.outline(skip="s")
    a.row(158, 4, 43, INK)
    a.row(159, 5, 43, (*hx("#34283a"), 78))
    return a


def pumps() -> Art:
    """Two pumps under a flat canopy on two posts: eight tiles by six. People
    and cars go under it."""
    a = Art(128, 96)
    for x in (26, 98):
        a.box(x, 28, 5, 62, STEEL[1])
        a.col(x, 28, 89, STEEL[3])
        a.col(x + 4, 28, 89, STEEL[0])
    a.box(3, 6, 122, 15, STEEL[2])  # the canopy's top, then its lit edge
    a.row(6, 3, 124, STEEL[3])
    for x in range(12, 124, 14):
        a.col(x, 7, 20, STEEL[1])
    a.box(1, 21, 126, 9, CREAM[3])
    a.box(1, 24, 126, 3, BRICKRED[1])
    a.row(27, 1, 126, MUSTARD[2])
    a.row(29, 1, 126, CREAM[0])
    a.box(4, 30, 120, 2, (*INK, 110))
    for x in (40, 74):
        a.box(x, 58, 14, 30, BRICKRED[1])
        a.col(x, 58, 87, BRICKRED[2])
        a.col(x + 13, 58, 87, BRICKRED[0])
        a.box(x + 2, 61, 10, 8, hx("#dfe6d6"))
        a.row(63, x + 3, x + 9, INK)
        a.row(66, x + 3, x + 7, INK)
        a.box(x + 3, 72, 8, 6, CREAM[2])
        a.line(x + 14, 64, x + 18, 72, INK)
        a.line(x + 18, 72, x + 15, 82, INK)
        a.box(x + 14, 62, 2, 5, IRON[1])
    a.box(34, 88, 62, 4, STONE[2])
    a.row(88, 34, 95, STONE[3])
    a.row(91, 34, 95, STONE[0])
    a.outline()
    a.ground(35, 96, 92)
    return a


def culvert() -> Art:
    """Culvert 9's mouth: a concrete headwall, a pipe too small for April,
    and what it has caught. Four tiles by two."""
    a = Art(64, 32)
    a.box(4, 6, 56, 22, STONE[1])
    a.row(6, 4, 59, STONE[3])
    a.row(7, 4, 59, STONE[2])
    for x in (18, 46):
        a.col(x, 8, 27, STONE[0])
    a.where(ellipse(32, 20, 12, 11), lambda x, y: STONE[3])
    a.where(ellipse(32, 20.5, 10, 9), lambda x, y: hx("#2d2f3a") if y < 21 else hx("#4b7386"))
    a.row(22, 24, 40, hx("#8bbac1"))
    a.line(22, 26, 38, 17, TIMBER[1])
    a.line(23, 27, 39, 18, TIMBER[0])
    for x, y in ((8, 12), (10, 13), (52, 11), (14, 24)):
        a.dot(x, y, hx("#7f9a5a"))
        a.dot(x + 1, y, hx("#7f9a5a"))
    a.outline(skip="s")
    return a


def pancake_table() -> Art:
    """The breakfast that buys the hoses: a griddle, a stack, a jug."""
    a = Art(64, 32)
    a.where(polygon([(3, 10), (61, 10), (63, 22), (1, 22)]), lambda x, y: (BRICKRED[1] if (x // 4 + y // 4) % 2 else CREAM[3]))
    a.box(1, 22, 62, 4, CREAM[1])
    a.row(25, 1, 62, CREAM[0])
    for x in (5, 57):
        a.box(x, 26, 2, 4, IRON[1])
    a.box(8, 7, 18, 8, IRON[1])
    a.row(7, 8, 25, IRON[3])
    for x in (10, 16, 21):
        a.box(x, 9, 4, 3, MUSTARD[1])
        a.row(9, x, x + 3, MUSTARD[2])
    for i in range(4):
        a.box(33, 14 - i * 2, 9, 2, MUSTARD[2 if i % 2 else 1])
    a.box(36, 6, 3, 2, CREAM[3])
    a.box(48, 5, 5, 9, hx("#8a4f2c"))
    a.row(5, 48, 52, CREAM[3])
    a.box(53, 7, 2, 4, hx("#8a4f2c"))
    a.outline()
    a.ground(4, 60, 30)
    return a


def water_tower() -> Art:
    """The tank over the pines, repainted the year the plaza opened: six
    tiles by eleven, its feet on the ground."""
    a = Art(96, 176)
    pale = ramp("#8fa3a8", "#b7c6c5", "#d3dcd6", "#eef1e8")
    for x0, x1 in ((24, 12), (71, 83), (40, 36), (55, 59)):  # legs, the back pair thinner
        back = x0 in (40, 55)
        for d in range(2 if back else 3):
            a.line(x0 + d, 66, x1 + d, 170, STEEL[0] if back or d == 2 else STEEL[1])
    for y0 in (88, 118, 146):
        k = (y0 - 66) / 104
        lx, rx = round(24 - 12 * k), round(72 + 12 * k)
        a.row(y0, lx, rx, STEEL[1])
        a.row(y0 + 1, lx, rx, STEEL[0])
        if y0 < 146:
            k2 = (y0 + 29 - 66) / 104
            a.line(lx, y0, round(72 + 12 * k2), y0 + 29, STEEL[1])
            a.line(rx, y0, round(24 - 12 * k2), y0 + 29, STEEL[1])
    a.box(46, 62, 4, 108, STEEL[2])  # the riser
    a.col(49, 62, 169, STEEL[0])
    def tone(x: int, y: int):
        u = (x - 48) / 34
        return pale[3] if u < -0.55 else pale[2] if u < 0.25 else pale[1] if u < 0.72 else pale[0]
    a.where(polygon([(48, 3), (82, 22), (14, 22)]), lambda x, y: STEEL[3] if x < 40 else STEEL[2] if x < 62 else STEEL[1])
    a.where(lambda x, y: 22 <= y <= 50 and abs(x - 48) <= 34, tone)
    a.where(lambda x, y: y > 50 and ellipse(48, 50, 34, 17)(x, y), tone)
    a.row(22, 13, 82, STEEL[0])
    for y, c in ((32, BLUE[1]), (33, BLUE[1]), (34, BLUE[2])):
        a.row(y, 14, 81, c)
    a.row(48, 10, 85, IRON[2])  # the catwalk
    a.row(52, 10, 85, IRON[1])
    for x in range(11, 86, 4):
        a.col(x, 48, 52, IRON[2])
    a.box(46, 0, 4, 4, BRICKRED[1])
    for x in (10, 82, 34, 58):
        a.box(x, 169, 6, 4, STONE[1])
        a.row(169, x, x + 5, STONE[3])
    a.outline()
    a.ground(10, 87, 173)
    return a


PIECES: list[Piece] = [
    prop("water_tower", water_tower, "a town's water tank, over the trees", solid=(12, 162, 72, 11)),
    Piece("slice_sign", slice_sign, "Rocco's sign, on a flat roof: four tiles by five", "roof"),
    prop("pylon", pylon, "a strip plaza's board, by the road"),
    prop("engine", engine, "the fire engine, on its apron"),
    Piece("hose_tower", hose_tower, "a firehouse's tower, whole; its six upper rows are roof", "roof"),
    prop("pumps", pumps, "a filling station; only its island and posts are solid", solid=(34, 80, 62, 12)),
    prop("culvert", culvert, "where a creek goes under a road", solid=None),
    prop("pancake_table", pancake_table, "outside a firehouse on a Sunday"),
]
