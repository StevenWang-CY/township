"""Everything green that is shorter than a person: shrubs, hedges, bedding,
kitchen gardens. A carrot here is the size of a carrot."""

from __future__ import annotations

import math
import random
from functools import partial

from .brush import RGB, SHADE, Art, hx, lattice, ramp
from .foliage import LEAVES, PETALS
from .piece import flat, prop
from .trees import Puff, _crown

SOIL = ramp("#4d3a33", "#6b5143", "#86684f")
TIMBER = ramp("#6b4d38", "#947050", "#b8946b", "#d3b58c")
TERRACOTTA = ramp("#7d4836", "#a9674a", "#c98d68", "#e0b18b")
STONE = ramp("#77716b", "#9f988c", "#c3bbab", "#e0d9c8")
#: Produce. Kept to small dabs, so it may be a little brighter than the town.
CARROT = ramp("#b0663c", "#d28d53")
TOMATO = ramp("#97403a", "#c26a52")
SQUASH = ramp("#a9652f", "#d19446", "#ebbf74")
CORN = ramp("#c69a48", "#ecd083")
CABBAGE = ramp("#55765c", "#7f9f78", "#abc09a", "#d3dcbb")


def _mound(w: int, h: int, family: str, seed: int, puffs: list[Puff], **crown) -> Art:
    """A shrub: a crown that sits on the ground."""
    a = Art(w, h)
    _crown(a, puffs, family, seed, **crown)
    a.outline()
    x0 = min(x for x in range(w) if any(a.solid(x, y) for y in range(h)))
    x1 = max(x for x in range(w) if any(a.solid(x, y) for y in range(h)))
    a.ground(x0 + 1, x1, h - 2, rows=2)
    return a


def shrub() -> Art:
    return _mound(32, 16, "hedge", 3, [Puff(9, 9.5, 6.5, 5), Puff(22.5, 9.5, 7, 5), Puff(15.5, 7.5, 8, 6), Puff(15.5, 11, 11, 3.6)], ragged=0.42, rough=0.24, flecks=0.2)


def shrub_small() -> Art:
    return _mound(16, 16, "hedge", 8, [Puff(8, 8.5, 5.8, 5.6), Puff(8, 11, 6.2, 3)], ragged=0.4, rough=0.24, flecks=0.2)


def boxwood() -> Art:
    """Clipped to a ball."""
    return _mound(16, 16, "hedge", 21, [Puff(8, 8, 6, 6)], ragged=0.05, rough=0.12, flecks=0.16)


def azalea() -> Art:
    """Colour at knee height, whatever the month."""
    a = _mound(32, 16, "azalea", 14, [Puff(9, 9.5, 6.5, 4.8), Puff(22.5, 9.5, 7, 4.8), Puff(15.5, 8, 8.5, 5.6)], ragged=0.28, flecks=0.14)
    leaf = LEAVES["hedge"]["summer"]
    for x, y in ((6, 12), (7, 13), (12, 13), (13, 12), (19, 13), (20, 13), (25, 12), (15, 9), (9, 8), (23, 8)):
        if a.solid(x, y):
            a.dot(x, y, leaf[1])
    return a


def forsythia() -> Art:
    """A fountain of thin arching stems, yellow before anything else is."""
    return _mound(32, 32, "forsythia", 27, [Puff(16, 15, 10, 9), Puff(8.5, 20, 6.5, 6.5), Puff(23.5, 20, 6.5, 6.5), Puff(16, 23, 10, 6)], ragged=0.46, flecks=0.16, airy=0.2)


def yew() -> Art:
    """A clipped cone, a little taller than a child."""
    a = Art(16, 32)
    leaf = LEAVES["fir"]["summer"]
    grain = lattice(12, 7, 14)
    for y in range(4, 29):
        half = 0.9 + 5.4 * ((y - 4) / 24) ** 0.85
        for x in range(16):
            u = (x + 0.5 - 8) / half
            n = grain(x / 16, y / 32) - 0.5
            if abs(u) <= 1 + 0.12 * n:
                a.dot(x, y, leaf[max(0, min(4, int((0.62 - 0.4 * u - 0.1 * (y / 28) + 0.4 * n) * 5)))])
    a.outline()
    a.ground(3, 13, 30, rows=2)
    return a


def grasses() -> Art:
    """A tuft of tall ornamental grass, blown a little to the east."""
    a = Art(16, 16)
    leaf = LEAVES["birch"]["summer"]
    for i, (reach, top) in enumerate(((-6, 9), (6, 8), (-5, 6), (6, 5), (-3, 4), (4, 3), (-1, 3), (2, 2), (-4, 8), (4, 8), (0, 5))):
        for y in range(top, 14):
            t = (14 - y) / (14 - top)
            x = 7.5 + reach * t * t
            a.dot(round(x), y, leaf[1 if t < 0.3 else 2 + (i % 2) + (1 if t > 0.75 and i > 3 else 0)])
            if t < 0.6:
                a.dot(round(x) + 1, y, leaf[1])
    a.outline(0.6)
    a.ground(4, 12, 14)
    return a


def fern() -> Art:
    a = Art(16, 16)
    leaf = LEAVES["hedge"]["summer"]
    for k, (dx, dy) in enumerate(((-6, -4), (-4, -7), (0, -9), (4, -7), (6, -4), (-6, -1), (6, -1))):
        for i in range(11):
            t = i / 10
            x, y = 7.5 + dx * t, 13 + dy * math.sin(t * 2.1) / math.sin(2.1)
            c = leaf[3 if t > 0.55 else 2] if k % 2 else leaf[2 if t > 0.4 else 1]
            a.dot(round(x), round(y), c)
            if i % 2:
                a.dot(round(x), round(y) + 1, leaf[1])
    a.outline(0.5)
    a.ground(4, 11, 14)
    return a


def reeds() -> Art:
    """Cattails for the water's edge."""
    a = Art(16, 32)
    leaf = LEAVES["birch"]["summer"]
    for x0, top, dx in ((4, 10, -2), (6, 6, -1), (8, 9, 0), (10, 5, 1), (12, 11, 2), (7, 14, -3), (9, 13, 3)):
        for y in range(top, 30):
            t = (30 - y) / (30 - top)
            a.dot(round(x0 + dx * t * t), y, leaf[1 if t < 0.3 else 2 if t < 0.75 else 3])
    for x, y in ((5, 5), (11, 4), (8, 8)):
        a.box(x, y, 2, 5, hx("#6d4a3a"))
        a.col(x, y, y + 4, hx("#8b6249"))
        a.dot(x, y - 1, leaf[4])
    a.outline(0.6)
    return a


# -- hedges ---------------------------------------------------------------------------

#: The clipped hedge, one tile to a piece. ``w e n s`` name the sides a piece
#: is open to, so a run is ``e``, ``we``..., ``w``.
HEDGE_PIECES = {
    "h": "we", "v": "ns", "end_w": "e", "end_e": "w", "end_n": "s", "end_s": "n",
    "corner_nw": "es", "corner_ne": "ws", "corner_sw": "en", "corner_se": "wn",
}


def hedge(piece: str) -> Art:
    """A box hedge at waist height: a sunlit top 6 deep, a shaded face 7 high."""
    open_to = HEDGE_PIECES[piece]
    leaf = LEAVES["hedge"]["summer"]
    a = Art(48, 48)  # the piece with its neighbours, cropped at the end
    ox, oy = 16, 16
    x0 = 0 if "w" in open_to else ox + 2
    x1 = 47 if "e" in open_to else ox + 13
    top0, top1, face1 = oy + 2, oy + 7, oy + 13

    # The speckle repeats with the tile, so a run never shows a seam.
    def leafy(x: int, y: int, base: float) -> RGB:
        n = random.Random((x % 16) * 131 + (y % 16) * 17 + 5).random()
        return leaf[max(0, min(4, round(base + (n - 0.5) * 1.5)))]

    lane0, lane1 = ox + 2, ox + 13
    if "n" in open_to or "s" in open_to:
        y0 = 0 if "n" in open_to else top0
        y1 = 47 if "s" in open_to else face1
        for y in range(y0, y1 + 1):
            for x in range(lane0, lane1 + 1):
                faces = "s" not in open_to and y > top1
                a.dot(x, y, leafy(x, y, 1.0 if faces else 2.9 if x < lane1 - 2 else 2.0))
    if "w" in open_to or "e" in open_to:
        lo = x0 if "w" in open_to else lane0
        hi = x1 if "e" in open_to else lane1
        for y in range(top0, face1 + 1):
            for x in range(lo, hi + 1):
                if "s" in open_to and lane0 <= x <= lane1 and y > top1:
                    continue
                a.dot(x, y, leafy(x, y, 2.9 if y <= top1 - 1 else 2.2 if y == top1 else 1.2 if y < face1 - 1 else 0.6))
    a.outline(0.7)
    for y in range(48):
        for x in range(48):
            if a.get(x, y)[3] == 0 and (a.solid(x, y - 1) or a.solid(x - 1, y)):
                a.dot(x, y, SHADE)
    out = Art(16, 16)
    for y in range(16):
        for x in range(16):
            out.px[y * 16 + x] = a.get(ox + x, oy + y)
    return out


# -- bedding ----------------------------------------------------------------------------


def _bloom(a: Art, x: int, y: int, kind: int) -> None:
    """One flower on a stem: a cup, a daisy or a spray."""
    leaf = LEAVES["hedge"]["summer"]
    p = PETALS["summer"]
    shade, light = (p[0], p[1]) if kind % 2 == 0 else (p[2], p[3])
    a.col(x, y + 1, y + 3, leaf[2])
    a.dot(x + 1, y + 2, leaf[3])
    a.dot(x, y, shade)
    a.dot(x - 1, y - 1, light)
    a.dot(x + 1, y - 1, light)
    a.dot(x, y - 1, light if kind < 2 else shade)


def flowers(kind: int) -> Art:
    """A handful of flowers in the grass, never more than ankle high."""
    a = Art(16, 16)
    spots = [((4, 5), (10, 3), (7, 10), (12, 11)), ((3, 9), (8, 5), (12, 8)), ((5, 4), (11, 6), (4, 11), (9, 12))][kind % 3]
    for i, (x, y) in enumerate(spots):
        _bloom(a, x, y, i + kind)
    return a


def flowerbed(w: int) -> Art:
    """A bed of mixed bedding with a stone lip, ``w`` tiles long."""
    a = Art(w * 16, 16)
    rng = random.Random(w * 7 + 1)
    a.box(1, 5, w * 16 - 2, 8, SOIL[1])
    a.row(5, 1, w * 16 - 2, SOIL[0])
    leaf = LEAVES["hedge"]["summer"]
    p = PETALS["summer"]
    for x in range(2, w * 16 - 2):
        for y in range(3, 11):
            if rng.random() < 0.6:
                a.dot(x, y, leaf[rng.choice((1, 2, 2, 3))])
    for k in range(w * 6):
        x, y = 3 + (k * 16 * w - 8) // (w * 6) + rng.randrange(2), 2 + (k % 3) * 3
        shade, light = (p[0], p[1]) if (k // 2) % 2 else (p[2], p[3])
        a.box(x, y, 2, 2, light)
        a.dot(x + 1, y + 1, shade)
    for x in range(1, w * 16 - 1):  # the lip, in uneven stones
        a.dot(x, 11, STONE[3 if x % 5 else 1])
        a.dot(x, 12, STONE[2 if x % 5 else 1])
        a.dot(x, 13, STONE[1 if x % 5 else 0])
    a.outline()
    a.ground(1, w * 16 - 1, 15, rows=1)
    return a


# -- the kitchen garden --------------------------------------------------------------------


def _lettuce(a: Art, x: int, y: int) -> None:
    a.letters([".aba.", "abcba", "bcdcb", ".bcb."], dict(zip("abcd", CABBAGE, strict=True)), x, y)


def _carrots(a: Art, x: int, y: int) -> None:
    leaf = LEAVES["hedge"]["summer"]
    a.letters(["b.a.b", ".bab.", "..c..", "..C.."], {"a": leaf[3], "b": leaf[2], "c": CARROT[1], "C": CARROT[0]}, x, y)


def _tomato(a: Art, x: int, y: int) -> None:
    leaf = LEAVES["hedge"]["summer"]
    a.col(x + 2, y - 4, y + 5, TIMBER[2])
    a.letters([".bb..", "bacb.", "abbab", "cbabb", ".bab."], {"a": leaf[3], "b": leaf[2], "c": TOMATO[1]}, x, y - 2)
    a.dot(x + 3, y + 1, TOMATO[1])
    a.dot(x + 1, y + 2, TOMATO[0])


def _squash(a: Art, x: int, y: int) -> None:
    leaf = LEAVES["hedge"]["summer"]
    a.letters(["bb.a...", "abbccd.", ".bcddde", "..cdde."], {"a": leaf[3], "b": leaf[2], "c": SQUASH[0], "d": SQUASH[1], "e": SQUASH[2]}, x, y)


def _corn(a: Art, x: int, y: int) -> None:
    leaf = LEAVES["hedge"]["summer"]
    a.col(x + 2, y - 9, y + 4, leaf[2])
    for dy, dx in ((-7, -1), (-6, -2), (-4, 1), (-3, 2), (-1, -1), (0, -2), (1, 1), (2, 2)):
        a.dot(x + 2 + dx, y + dy, leaf[3 if dx < 0 else 1])
    a.box(x + 3, y - 3, 1, 3, CORN[0])
    a.dot(x + 3, y - 3, CORN[1])
    a.dot(x + 2, y - 10, CORN[1])


CROPS = {"lettuce": (_lettuce, 6), "carrots": (_carrots, 5), "tomatoes": (_tomato, 6), "squash": (_squash, 8), "corn": (_corn, 5)}


def bed(crop: str) -> Art:
    """A raised timber bed, two paces long, with one kind of crop in it."""
    draw, pitch = CROPS[crop]
    tall = crop in ("corn", "tomatoes")
    h = 32 if tall else 16
    a = Art(32, h)
    y = h - 13
    a.box(1, y, 30, 7, SOIL[1])
    a.row(y, 1, 30, SOIL[0])
    for x in range(3, 29, 5):
        a.dot(x, y + 3, SOIL[2])
    a.row(y - 1, 1, 30, TIMBER[2])
    a.col(1, y - 1, y + 9, TIMBER[2])
    a.col(30, y - 1, y + 9, TIMBER[0])
    a.box(1, y + 7, 30, 1, TIMBER[3])
    a.box(1, y + 8, 30, 2, TIMBER[1])
    a.row(y + 10, 1, 30, TIMBER[0])
    n = 27 // pitch
    x0 = (32 - n * pitch) // 2
    for i in range(n):
        if crop == "carrots" or crop == "lettuce":  # low crops go in two rows
            draw(a, x0 + i * pitch - 1, y - 1)
        draw(a, x0 + i * pitch + (1 if not tall else 0), y + 2)
    a.outline()
    a.ground(1, 31, h - 1, rows=1)
    return a


def crop(name: str) -> Art:
    """The same plants with no bed, four to a tile, for a dug field."""
    a = Art(16, 16)
    draw, _ = CROPS[name]
    for x, y in ((2, 2), (9, 2), (2, 9), (9, 9)) if name != "corn" else ((1, 10), (6, 10), (11, 10)):
        draw(a, x, y)
    return a


def beanpoles() -> Art:
    """Two frames of canes with beans half way up."""
    a = Art(32, 32)
    leaf = LEAVES["hedge"]["summer"]
    for x in (5, 13, 21):
        a.line(x, 29, x + 4, 5, TIMBER[2])
        a.line(x + 8, 29, x + 4, 5, TIMBER[1])
    a.row(6, 8, 26, TIMBER[2])
    rng = random.Random(5)
    for _ in range(70):
        x, y = rng.randrange(6, 28), rng.randrange(10, 28)
        a.dot(x, y, leaf[rng.choice((1, 2, 2, 3))])
        a.dot(x + 1, y, leaf[rng.choice((1, 2, 3))])
    for x, y in ((10, 15), (18, 19), (23, 14), (14, 23)):
        a.col(x, y, y + 2, leaf[4])
    a.outline(0.55)
    a.ground(4, 29, 30, rows=2)
    return a


# -- in pots -----------------------------------------------------------------------------------


def vine(a: Art, cx: float, top: int, foot: int, half: float, seed: int, bare: bool = False) -> None:
    """Ivy: leaves in handfuls, thicker toward the ground. On a wall it only
    grows where there is wall; ``bare`` lets it make its own shape."""
    rng = random.Random(seed)
    leaf = LEAVES["hedge"]["summer"]
    for y in range(top, foot, 2):
        reach = half * (0.30 + 0.70 * (y - top) / max(1, foot - top))
        x = cx - reach + rng.random() * 2
        while x < cx + reach - 1:
            if rng.random() < 0.80 - 0.35 * abs(x - cx) / (reach + 1):
                k = rng.choice((1, 2, 2))
                for dx, dy, t in ((0, 0, k + 1), (1, 0, k), (0, 1, k), (1, 1, k - 1)):
                    if bare or a.solid(int(x) + dx, y + dy):
                        a.dot(int(x) + dx, y + dy, leaf[t])
            x += 2.5


def _greens(a: Art, x0: int, x1: int, y0: int, y1: int, seed: int, dots: int) -> None:
    """A tumble of leaves with flowers in it."""
    leaf = LEAVES["hedge"]["summer"]
    p = PETALS["summer"]
    rng = random.Random(seed)
    for y in range(y0, y1 + 1):
        pull = 0 if y > y0 + 1 else 1 if y == y0 + 1 else 2
        for x in range(x0 + pull, x1 + 1 - pull):
            a.dot(x, y, leaf[rng.choice((1, 2, 2, 3) if y > (y0 + y1) / 2 else (2, 3, 3, 4))])
    for i in range(dots):
        x = x0 + 1 + (i * (x1 - x0 - 1)) // max(1, dots - 1) - rng.randrange(2)
        y = y0 + rng.randrange(max(1, y1 - y0 - 1))
        shade, light = (p[2], p[3]) if (seed + i) % 2 else (p[0], p[1])
        a.box(x, y, 2, 2, light)
        a.dot(x + 1, y + 1, shade)


def pot(seed: int = 1) -> Art:
    """A clay pot of geraniums."""
    a = Art(16, 16)
    a.slab(3, 8, 10, 2, (TERRACOTTA[0], TERRACOTTA[2], TERRACOTTA[3]))
    a.letters([".sbbbbls.", ".sbbbbls.", "..sbbls..", "..sbbls.."], {}, 0, 0)
    for i in range(5):
        x0, x1 = 4 + (i > 2), 11 - (i > 2)
        a.row(10 + i, x0, x1, TERRACOTTA[1])
        a.dot(x0, 10 + i, TERRACOTTA[2])
        a.dot(x1, 10 + i, TERRACOTTA[0])
    _greens(a, 2, 13, 2, 7, seed, 4)
    a.outline()
    a.ground(4, 12, 15, rows=1)
    return a


def trough() -> Art:
    """The council's planter: a long timber box, clipped green and flowers."""
    a = Art(32, 16)
    a.slab(2, 8, 28, 6, (TIMBER[0], TIMBER[1], TIMBER[2]))
    for x in (9, 16, 23):
        a.col(x, 9, 12, TIMBER[0])
    a.row(8, 2, 29, TIMBER[3])
    _greens(a, 2, 29, 2, 7, 3, 7)
    a.outline()
    a.ground(2, 30, 15, rows=1)
    return a


def urn() -> Art:
    """A stone urn on a foot, for steps and gateposts."""
    a = Art(16, 32)
    a.slab(4, 26, 8, 3, STONE)
    a.box(6, 23, 4, 3, STONE[1])
    a.col(9, 23, 25, STONE[0])
    for i, (x0, x1) in enumerate(((3, 12), (3, 12), (4, 11), (5, 10))):
        a.row(19 + i, x0, x1, STONE[1 if i else 3])
        a.dot(x0, 19 + i, STONE[2])
        a.dot(x1, 19 + i, STONE[0])
    _greens(a, 2, 13, 12, 18, 4, 4)
    a.outline()
    a.ground(4, 12, 30)
    return a


PIECES = [
    prop("shrub", shrub, "low mound; against walls, corners of a lawn"),
    prop("shrub_small", shrub_small, "the same, one tile"),
    prop("boxwood", boxwood, "clipped ball; pairs, formal gardens"),
    prop("azalea", azalea, "flowering shrub, pink in spring, blue in summer"),
    prop("forsythia", forsythia, "yellow fountain in spring; one to a garden"),
    prop("yew", yew, "clipped cone, shoulder high"),
    prop("grasses", grasses, "tuft of tall grass; verges, water"),
    prop("fern", fern, "shade under trees", solid=None),
    prop("reeds", reeds, "cattails at the water's edge", solid=None),
    flat("flowers_a", partial(flowers, 0), "a handful of flowers in the grass"),
    flat("flowers_b", partial(flowers, 1), "a handful of flowers in the grass"),
    flat("flowers_c", partial(flowers, 2), "a handful of flowers in the grass"),
    prop("flowerbed_2", partial(flowerbed, 2), "bedding with a stone lip"),
    prop("flowerbed_3", partial(flowerbed, 3), "bedding with a stone lip, longer"),
    prop("pot_a", partial(pot, 1), "geraniums; steps, shop doors"),
    prop("pot_b", partial(pot, 2), "geraniums, another plant"),
    prop("trough", trough, "timber planter on a pavement"),
    prop("urn", urn, "stone urn in flower; civic steps, gateposts"),
    *[prop(f"bed_{c}", partial(bed, c), "raised bed; kitchen gardens") for c in CROPS],
    *[flat(f"crop_{c}", partial(crop, c), "a row in open ground; tile it over ``soil``") for c in CROPS],
    prop("beanpoles", beanpoles, "canes and beans; kitchen gardens"),
    *[prop(f"hedge_{p}", partial(hedge, p), "clipped hedge, waist high", solid=(0, 0, 16, 16)) for p in HEDGE_PIECES],
]
