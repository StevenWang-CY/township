"""Shop fronts. Every trade says what it is with a picture.

A front is painted timber, 48 texels high: a band for the sign, then glass
to the knees with the goods behind it and a door beside. ``TRADES`` names
what each shop paints its woodwork, puts in its window and hangs outside.
"""

from __future__ import annotations

from dataclasses import dataclass
from functools import partial

from .brush import INK, RGB, Art, hx, mix, ramp, sink
from .piece import Piece, prop
from .plants import CABBAGE, SQUASH, TERRACOTTA, TIMBER, TOMATO, _greens
from .street import BLUE, BRICKRED, CREAM, GLASS, IRON, MUSTARD, PINE, SLATE, STEEL
from .walls import BRASS
from .yard import APPLE

WINE = ramp("#552c36", "#7a4350", "#9c6470", "#c69aa0")
#: The yellow of saffron and old silk.
SAFFRON = ramp("#96642c", "#c58f43", "#dcb06a", "#f0d6a2")
WOODWORK: dict[str, tuple[RGB, ...]] = {"pine": PINE, "navy": BLUE, "wine": WINE, "cream": CREAM, "coal": SLATE, "saffron": SAFFRON}

#: Nine texels square: enough to know a loaf from a book across the street.
#: ``w c d`` are the light, middle and dark of cream; the rest are named below.
ICONS: dict[str, list[str]] = {
    "cup": ["..w..w...", "...w..w..", "..w..w...", ".........", "wwwwwww..", "wwwwwwwww", "wwwwwww.w", ".wwwwwww.", "ccccccccc"],
    "loaf": [".........", "..bbbbb..", ".bhbhbhb.", "bhbhbhbbb", "bbbbbbbbb", "bbbbbbbbb", "abbbbbbba", ".aaaaaaa.", "........."],
    "book": ["ww.....ww", "wwww.wwww", "wwwwcwwww", "wwwwcwwww", "wwwwcwwww", "wwwwcwwww", "ccwwcwwcc", "..ccrcc..", "....r...."],
    "scissors": ["w.......w", "ww.....ww", ".ww...ww.", "..ww.ww..", "...www...", "...rcr...", ".rrr.rrr.", ".r.r.r.r.", ".rrr.rrr."],
    "mortar": ["......bb.", ".....bb..", "....bb...", "wwwwwwwww", "cwwwwwwwc", ".cwwwwwc.", "..cwwwc..", "...ccc...", "..wwwww.."],
    "wrench": [".ww......", "..ww.....", "w.www....", "wwwww....", ".wwwww...", "...cwww..", "....cwww.", ".....cwww", "......cw."],
    "fork": ["w.w.w..w.", "w.w.w.ww.", "w.w.w.ww.", "wwwww.ww.", "..w...ww.", "..w....w.", "..w....w.", "..w....w.", "..w....w."],
    "basket": ["...bbb...", "..b...b..", ".rrggyyb.", ".rrggyyb.", "bbbbbbbbb", "ahahahaha", ".hahahah.", ".ahahaha.", "..aaaaa.."],
    "hanger": ["....ww...", "....w.w..", "......w..", "....ww...", "...w.w...", ".ww...ww.", "w.......w", "wwwwwwwww", "........."],
    "slice": [".........", "aaaaaaaaa", "hhhhhhhhh", ".yyryyyy.", ".yyyyyry.", "..yryyy..", "..yyyyy..", "...yry...", "....y...."],
    "bank": ["....w....", "..wwwww..", "wwwwwwwww", ".w.w.w.w.", ".w.w.w.w.", ".w.w.w.w.", ".w.w.w.w.", "wwwwwwwww", "ccccccccc"],
    "flower": ["...pp....", ".pp.pp...", ".ppyypp..", "..yyypp..", ".pp.y....", ".ppgpp...", "...g.g...", "...ggg...", "...g....."],
    "train": [".wwwwwww.", "wwwwwwwww", "wddwwwddw", "wddwwwddw", "wwwwwwwww", "wywwwwwyw", "ccccccccc", "..w...w..", ".w.....w."],
    "wheat": ["...y.y...", "..yy.yy..", "...yyy...", "..yy.yy..", "...yyy...", "..yy.yy..", "...yyy...", "....h....", "....h...."],
    "letter": [".........", "wwwwwwwww", "wcwwwwwcw", "wwcwwwcww", "wwwcwcwww", "wwwwcwwww", "wwwwwwwww", "ccccccccc", "........."],
    "key": [".www.....", "wcccw....", "wc.cw....", "wcccwwwww", ".wwwwcccc", ".....w.w.", ".....w.w.", ".........", "........."],
    "apple": ["....g....", "...gg....", ".rrrgrrr.", "rrhrrrrrr", "rhrrrrrrr", "rrrrrrrrr", "rrrrrrrrr", ".rrrrrrr.", "..rr.rr.."],
    "frame": ["bbbbbbbbb", "bhhhhhhhb", "bhwwyywhb", "bhwwyywhb", "bhwgwwwhb", "bhggggghb", "bhggggghb", "bhhhhhhhb", "bbbbbbbbb"],
    "leaf": ["......ggg", "....ggggg", "...ggwggg", "..ggwgggg", ".ggwggggg", ".gwgggggg", ".wggggggg", "w.gggggg.", "w........"],
}
INKS: dict[str, RGB] = {
    "w": CREAM[3], "c": CREAM[1], "d": SLATE[1], "a": hx("#875c3e"), "b": hx("#b98a59"), "h": hx("#dbb581"),
    "r": hx("#bf6654"), "g": hx("#7fa07a"), "y": hx("#dfbe74"), "p": hx("#d99a9c"),
}
#: The board behind each picture.
BOARD: dict[str, tuple[RGB, ...]] = {
    "cup": PINE, "loaf": WINE, "book": BLUE, "scissors": SLATE, "mortar": PINE, "wrench": SLATE, "fork": WINE, "basket": PINE,
    "hanger": BLUE, "slice": SLATE, "bank": SLATE, "flower": BLUE, "train": PINE, "wheat": WINE, "letter": BLUE, "key": WINE,
    "apple": PINE, "leaf": WINE, "frame": SLATE,
}


def picture(name: str) -> Art:
    a = Art(9, 9)
    a.letters(ICONS[name], INKS)
    return a


def hanging_sign(icon: str) -> Art:
    """A painted board on an iron bracket, square to the street."""
    r = BOARD[icon]
    a = Art(16, 16)
    a.row(0, 1, 13, IRON[1])
    a.dot(4, 1, IRON[2])
    a.dot(11, 1, IRON[2])
    a.box(1, 2, 13, 13, MUSTARD[1])
    a.row(2, 1, 13, MUSTARD[2])
    a.col(13, 3, 14, MUSTARD[0])
    a.box(2, 3, 11, 11, r[1])
    a.row(13, 2, 12, r[0])
    a.lay(picture(icon), 3, 4)
    a.outline()
    return a


def fascia_sign(icon: str) -> Art:
    """The long board over a shop: its picture between two painted rules."""
    r = BOARD[icon]
    a = Art(48, 16)
    a.box(2, 2, 44, 12, MUSTARD[1])
    a.row(2, 2, 45, MUSTARD[2])
    a.row(13, 2, 45, MUSTARD[0])
    a.box(3, 3, 42, 10, r[1])
    a.row(12, 3, 44, r[0])
    for x0, x1 in ((6, 15), (32, 41)):
        a.row(6, x0, x1, CREAM[1])
        a.row(9, x0 + 2, x1 - 2, CREAM[0])
        a.dot(x0 - 1 if x0 < 20 else x1 + 1, 6, MUSTARD[2])
    a.box(18, 2, 12, 12, MUSTARD[1])
    a.box(19, 3, 10, 10, r[0])
    a.lay(picture(icon), 19, 3)
    a.outline()
    return a


def post_sign(icon: str) -> Art:
    """The same boards on two legs, for a lawn or a forecourt."""
    r = BOARD[icon]
    a = Art(32, 32)
    for x in (5, 25):
        a.col(x, 4, 29, TIMBER[2])
        a.col(x + 1, 4, 29, TIMBER[0])
    a.slab(2, 6, 28, 15, (MUSTARD[0], MUSTARD[1], MUSTARD[2]))
    a.box(3, 7, 26, 13, r[1])
    a.row(19, 3, 28, r[0])
    a.lay(picture(icon), 5, 9)
    for y, w in ((10, 11), (13, 8), (16, 10)):
        a.row(y, 16, 15 + w, CREAM[1])
    a.outline()
    a.ground(4, 27, 30)
    return a


def chalkboard(icon: str) -> Art:
    from .street import aboard

    chalk = Art(9, 9)
    for y, line in enumerate(ICONS[icon]):
        for x, ch in enumerate(line):
            if ch != ".":
                chalk.dot(x, y, CREAM[3 if ch in "whyp" else 1])
    a = aboard()
    a.box(4, 2, 8, 10, SLATE[0])
    small = Art(8, 9)
    for y in range(9):
        for x in range(8):
            small.dot(x, y, chalk.get(x, y) if chalk.get(x, y)[3] else None)
    a.lay(small, 4, 2)
    return a


# -- awnings ---------------------------------------------------------------------------------------

AWNINGS = ("candy", "club", "plain", "band", "bistro")


def awning(pattern: str, side: str) -> Art:
    """Cloth over a frame, one tile deep, scalloped or straight. Five cuts:
    ``candy`` and ``bistro`` are striped, ``club`` broad, ``plain`` one
    colour with a pale scallop, ``band`` one colour with a stripe across."""
    a = Art(16, 16)
    r = {"candy": BRICKRED, "club": PINE, "plain": MUSTARD, "band": BLUE, "bistro": WINE}[pattern]
    pale = CREAM

    def cloth(x: int, y: int) -> RGB:
        tone = 3 if y < 3 else 2 if y < 8 else 1
        if pattern == "candy":
            return (r if (x // 4) % 2 == 0 else pale)[tone]
        if pattern == "club":
            return (r if x < 8 else pale)[tone]
        if pattern == "bistro":
            return (pale if x % 8 in (2, 5) else r)[tone if x % 8 in (2, 5) else max(1, tone - 1)]
        if pattern == "band":
            return pale[tone] if 8 <= y <= 10 else r[max(1, tone - 1)]
        return r[tone]

    for y in range(1, 12):
        for x in range(16):
            a.dot(x, y, cloth(x, y))
    a.row(0, 0, 15, INK)
    a.row(1, 0, 15, mix(CREAM[3], r[3], 0.5))
    for x in range(16):  # the valance, and the dark under it
        deep = {"candy": 1 if x % 4 in (0, 3) else 2, "plain": 3 if x % 8 in (2, 3, 4, 5) else 1 if x % 8 in (0, 7) else 2}.get(pattern, 2)
        c = pale[1] if pattern == "plain" else cloth(x, 11)
        for y in range(12, 12 + deep):
            a.dot(x, y, mix(c, INK, 0.12) if y == 12 else c)
        a.dot(x, 12 + deep, sink(c, 0.55))
    if side in "lr":
        x, d = (0, 1) if side == "l" else (15, -1)
        a.col(x, 0, 13, INK)
        for y in range(1, 12):
            a.dot(x + d, y, mix(a.get(x + d, y)[:3], CREAM[3] if side == "l" else INK, 0.35))
    return a


# -- the front itself -----------------------------------------------------------------------------------


@dataclass(frozen=True)
class Trade:
    """What a shop looks like from the street."""

    paint: str
    goods: str
    icon: str
    awning: str | None = None


TRADES: dict[str, Trade] = {
    "bakery": Trade("cream", "bread", "loaf", "candy"),
    "cafe": Trade("pine", "cakes", "cup", "club"),
    "bookshop": Trade("navy", "books", "book"),
    "barber": Trade("coal", "chair", "scissors", "bistro"),
    "pharmacy": Trade("pine", "bottles", "mortar"),
    "hardware": Trade("coal", "tools", "wrench"),
    "restaurant": Trade("wine", "curtain", "fork", "bistro"),
    "grocer": Trade("pine", "produce", "basket", "plain"),
    "laundry": Trade("navy", "washers", "hanger"),
    "pizza": Trade("wine", "curtain", "slice", "candy"),
    "bank": Trade("coal", "blinds", "bank"),
    "florist": Trade("cream", "plants", "flower", "band"),
    "tailor": Trade("wine", "dress", "hanger", "plain"),
    "feed": Trade("coal", "sacks", "wheat"),
    "office": Trade("coal", "blinds", "key"),
    "post": Trade("navy", "blinds", "letter"),
    "gallery": Trade("coal", "pictures", "frame"),
    "boutique": Trade("saffron", "silks", "hanger", "band"),
}
GOODS = tuple(sorted({(t.paint, t.goods) for t in TRADES.values()}))


def _goods(a: Art, kind: str) -> None:
    """What is behind the glass, in the shade of the shop."""
    dark = hx("#3c4a55")
    a.box(3, 3, 26, 19, dark)
    a.box(3, 3, 26, 5, hx("#34404b"))
    shelf = mix(TIMBER[1], dark, 0.35)
    if kind == "bread":
        for y in (12, 20):
            a.row(y + 1, 3, 28, shelf)
            for i, x in enumerate(range(4, 27, 6)):
                a.box(x, y - 2, 5, 3, hx("#b98a59"))
                a.row(y - 2, x + 1, x + 3, hx("#dbb581"))
                a.dot(x + 1 + i % 3, y - 1, hx("#875c3e"))
    elif kind == "cakes":
        for x, c in ((5, CREAM), (13, WINE), (21, MUSTARD)):
            a.row(20, x - 1, x + 6, CREAM[1])
            a.box(x + 2, 18, 2, 2, CREAM[1])
            a.box(x, 13, 6, 5, c[1])
            a.row(13, x, x + 5, c[3])
            a.dot(x + 2, 12, hx("#bf6654"))
        a.row(21, 3, 28, shelf)
    elif kind == "books":
        tones = (BRICKRED[1], CREAM[1], PINE[2], MUSTARD[1], BLUE[2], WINE[2], CREAM[2], TIMBER[2])
        for y in (5, 13):
            a.row(y + 7, 3, 28, shelf)
            for i, x in enumerate(range(4, 28, 2)):
                tall = 5 + (i * 5 + y) % 3
                a.box(x, y + 7 - tall, 2, tall, tones[(i * 3 + y) % 8])
                a.col(x + 1, y + 7 - tall, y + 6, mix(tones[(i * 3 + y) % 8], dark, 0.3))
    elif kind == "bottles":
        for y in (5, 13):
            a.row(y + 7, 3, 28, shelf)
            for i, x in enumerate(range(5, 28, 4)):
                c = (PINE, MUSTARD, BLUE, BRICKRED)[(i + y) % 4]
                a.box(x, y + 2, 3, 5, c[2])
                a.col(x, y + 2, y + 6, c[3])
                a.dot(x + 1, y + 1, CREAM[1])
    elif kind == "tools":
        a.row(6, 3, 28, shelf)
        for x in (6, 12, 18, 24):
            a.col(x, 7, 13, TIMBER[2])
            a.box(x - 1, 13, 3, 2, STEEL[1])
        for x, c in ((4, MUSTARD), (11, BRICKRED), (18, PINE), (25, BLUE)):
            a.box(x, 17, 4, 4, c[1])
            a.row(17, x, x + 3, STEEL[3])
        a.row(21, 3, 28, shelf)
    elif kind == "curtain":
        a.box(6, 8, 6, 2, hx("#efd9a4"))
        a.box(20, 8, 6, 2, hx("#efd9a4"))
        a.row(13, 3, 28, BRASS)
        for x in range(3, 29):
            a.col(x, 14, 21, (BRICKRED[3] if (x // 2) % 2 else CREAM[2]) if (x - 3) % 6 < 5 else CREAM[0])
    elif kind == "produce":
        for k, c in enumerate((APPLE, CABBAGE[1:], SQUASH, TOMATO + TOMATO[:1])):
            x = 4 + k * 6
            a.box(x, 14, 5, 2, shelf)
            for i in range(4):
                a.box(x + (i % 2) * 2, 15 + (i // 2) * 2, 2, 2, c[1])
                a.dot(x + (i % 2) * 2, 15 + (i // 2) * 2, c[-1] if len(c) > 2 and c is not TOMATO else c[1])
            a.box(x, 19, 5, 3, TIMBER[1])
        a.row(11, 3, 28, shelf)
        for x in (7, 15, 23):
            a.box(x, 8, 3, 3, SQUASH[1])
    elif kind == "chair":
        a.box(5, 5, 9, 10, hx("#8fb0b5"))
        a.box(18, 5, 9, 10, hx("#8fb0b5"))
        for x in (6, 19):
            a.box(x + 1, 12, 6, 5, WINE[1])
            a.box(x, 16, 8, 2, WINE[2])
            a.box(x + 3, 18, 2, 3, STEEL[2])
    elif kind == "washers":
        for x in (4, 12, 20):
            a.box(x, 10, 7, 11, CREAM[2])
            a.disc(x + 3.5, 15.5, 2.8, 2.8, STEEL[0])
            a.disc(x + 3.5, 15.5, 1.8, 1.8, BLUE[2])
            a.row(11, x + 1, x + 3, BRICKRED[2])
    elif kind == "blinds":
        for y in range(4, 22, 2):
            a.row(y, 3, 28, CREAM[1])
        a.col(9, 3, 21, CREAM[0])
        a.col(22, 3, 21, CREAM[0])
    elif kind == "plants":
        _greens(a, 3, 28, 9, 19, 9, 9)
        for x in (4, 12, 20):
            a.box(x, 18, 6, 4, TERRACOTTA[1])
            a.row(18, x, x + 5, TERRACOTTA[2])
    elif kind == "dress":
        for x, c in ((7, WINE), (15, MUSTARD), (23, BLUE)):
            a.dot(x + 1, 6, TIMBER[2])
            a.box(x, 7, 3, 4, c[2])
            for i in range(6):
                a.row(11 + i, x - 1 - i // 3, x + 3 + i // 3, c[1 if i > 3 else 2])
            a.box(x + 1, 17, 1, 4, TIMBER[1])
    elif kind == "pictures":  # three canvases on a dark wall, a bench to look from
        for x, w, h, c, d in ((5, 7, 9, BLUE[2], MUSTARD[1]), (14, 5, 7, BRICKRED[1], MUSTARD[2]), (21, 6, 8, PINE[2], CREAM[1])):
            a.box(x - 1, 6, w + 1, h + 1, CREAM[2])
            a.box(x, 7, w - 1, h - 1, c)
            a.box(x, 6 + h // 2 + 1, w - 1, h // 2 - 1, d)
        a.box(10, 19, 10, 2, shelf)
    elif kind == "silks":  # bolts and a sari on a stand
        a.row(20, 3, 28, shelf)
        for i, x in enumerate(range(4, 14, 3)):
            c = (WINE[2], BLUE[2], PINE[2], SAFFRON[2])[i % 4]
            a.box(x, 8 + i % 2, 2, 12 - i % 2, c)
            a.col(x, 8 + i % 2, 19, mix(c, CREAM[3], 0.35))
        a.box(19, 6, 3, 3, TIMBER[2])
        for i in range(12):
            w = 2 + i // 3
            a.row(9 + i, 20 - w, 21 + w, WINE[2] if i % 4 else SAFFRON[3])
        a.line(18, 9, 24, 19, SAFFRON[2])
        a.line(19, 9, 25, 19, SAFFRON[3])
    elif kind == "sacks":
        for x, y in ((4, 14), (12, 14), (20, 14), (8, 8), (16, 8)):
            a.box(x, y, 7, 7, TIMBER[2])
            a.row(y, x + 2, x + 4, TIMBER[0])
            a.row(y + 1, x, x + 6, TIMBER[3])
            a.dot(x + 3, y + 4, PINE[1])


def _woodwork(a: Art, r: tuple[RGB, ...], w: int) -> None:
    """The painted frame and the panel below a pane, ``w`` texels wide."""
    a.box(0, 0, w, 32, r[1])
    a.row(0, 0, w - 1, r[3])
    a.row(1, 0, w - 1, r[2])
    a.row(23, 0, w - 1, r[3])
    a.row(24, 0, w - 1, r[0])
    a.box(0, 30, w, 1, r[0])
    a.row(31, 0, w - 1, INK)


def display(paint: str, goods: str) -> Art:
    """A shop window: the goods, a slant of reflected sky, a panel below."""
    r = WOODWORK[paint]
    a = Art(32, 32)
    _woodwork(a, r, 32)
    a.box(2, 2, 28, 21, INK)
    _goods(a, goods)
    for x0 in (11, 26):  # the street, reflected
        for i in range(9):
            for k in (0, 1):
                x, y = x0 - i + k, 4 + i
                if 3 <= x <= 28:
                    a.dot(x, y, mix(a.get(x, y)[:3], GLASS[3], 0.42))
    a.box(0, 2, 2, 28, r[1])
    a.col(0, 2, 29, r[2])
    a.box(30, 2, 2, 28, r[1])
    a.col(31, 2, 29, r[0])
    for x0 in (3, 17):
        a.box(x0, 26, 12, 3, r[0])
        a.row(28, x0, x0 + 11, r[2])
    a.panes.append([(3, 3, 26, 19)])
    return a


def shop_door(paint: str) -> Art:
    """Glazed to the knee, a brass pull, a light either side."""
    r = WOODWORK[paint]
    a = Art(32, 32)
    _woodwork(a, r, 32)
    for x0 in (1, 26):
        a.box(x0, 3, 5, 20, INK)
        a.box(x0 + 1, 4, 3, 18, GLASS[1])
        a.col(x0 + 1, 5, 9, GLASS[2])
    a.box(7, 0, 18, 32, INK)
    a.box(8, 1, 16, 4, GLASS[1])
    a.row(1, 8, 23, GLASS[0])
    a.row(3, 10, 14, GLASS[2])
    a.box(8, 6, 16, 26, r[1])
    a.col(8, 6, 31, r[2])
    a.col(23, 6, 31, r[0])
    a.box(10, 8, 12, 15, INK)
    a.box(11, 9, 10, 13, GLASS[1])
    for i in range(6):
        for k in (0, 1):
            a.dot(18 - i + k, 10 + i, GLASS[2])
    a.box(13, 17, 5, 3, CREAM[3])  # the card that says somebody is in
    a.dot(15, 16, CREAM[1])
    a.box(10, 25, 12, 4, r[0])
    a.row(28, 10, 21, r[2])
    a.col(21, 17, 21, BRASS)
    a.row(31, 7, 24, STEEL[1])
    a.panes.append([(11, 9, 10, 13)])
    return a


def pier(paint: str) -> Art:
    """A pilaster, for the odd tile a window will not fill."""
    r = WOODWORK[paint]
    a = Art(16, 32)
    _woodwork(a, r, 16)
    a.box(3, 3, 10, 19, r[2])
    a.row(3, 3, 12, r[0])
    a.col(3, 3, 21, r[0])
    a.row(21, 4, 12, r[3])
    a.col(12, 4, 21, r[3])
    a.box(3, 26, 10, 3, r[0])
    a.row(28, 3, 12, r[2])
    return a


def fascia(paint: str, side: str) -> Art:
    """The painted band over the glass, where the sign hangs."""
    r = WOODWORK[paint]
    a = Art(16, 16)
    a.box(0, 0, 16, 16, r[1])
    a.row(0, 0, 15, r[0])
    a.row(1, 0, 15, r[3])
    a.row(2, 0, 15, r[2])
    a.row(3, 0, 15, r[0])
    a.row(12, 0, 15, r[2])
    a.row(13, 0, 15, r[3])
    a.row(14, 0, 15, r[1])
    a.row(15, 0, 15, r[0])
    if side in "lr":
        x, d = (0, 1) if side == "l" else (15, -1)
        a.col(x, 0, 15, INK)
        a.box(min(x + d, x + 3 * d), 2, 3, 12, r[2])
        a.col(x + d, 2, 13, r[3 if side == "l" else 0])
    return a


def _row_of(tile, name: str) -> Art:
    a = Art(48, 16)
    for i, side in enumerate("lmr"):
        a.lay(tile(name, side), i * 16, 0)
    return a


PIECES = [
    *[Piece(f"front_{p}_{g}", partial(display, p, g), "shop window, the woodwork and the goods in its name", "wall") for p, g in GOODS],
    *[Piece(f"front_{p}_door", partial(shop_door, p), "shop door", "wall") for p in WOODWORK],
    *[Piece(f"front_{p}_pier", partial(pier, p), "pilaster, for the odd tile of a front", "wall") for p in WOODWORK],
    *[Piece(f"front_{p}_band", partial(_row_of, fascia, p), "the band over a front: left, middle, right", "wall") for p in WOODWORK],
    *[Piece(f"awning_{p}", partial(_row_of, awning, p), "awning over the band: left, middle, right", "mount") for p in AWNINGS],
    *[Piece(f"sign_{i}", partial(hanging_sign, i), "a picture on a hanging board", "mount") for i in ICONS],
    *[Piece(f"board_{i}", partial(fascia_sign, i), "a picture on a long board, over the band", "mount") for i in ICONS],
    *[
        prop(f"post_{i}", partial(post_sign, i), "a picture on a standing board; lawns and forecourts", solid=(4, 24, 24, 5))
        for i in ("book", "train", "apple", "leaf", "letter", "key", "fork", "bank")
    ],
    *[prop(f"chalkboard_{i}", partial(chalkboard, i), "a picture in chalk; outside a shop's door") for i in ("cup", "loaf", "fork", "slice", "basket")],
]
