"""Painted ground: the curves a grid of square tiles cannot draw.

A lake, a winding road, a terrace on a hillside, the dirt of an infield. A
layout lists them in ``PAINTED``, each a function that returns a ``Ground``:

    LAKE = [(4, 3), (14, 1), (22, 6), (18, 15), (7, 14)]

    def _lake() -> Ground:
        g = Ground(2, 0, 24, 18)          # x, y, w, h: tiles of the map
        g.water(g.blob(LAKE))
        return g

    PAINTED = {"lake": _lake}

and puts them down with ``m.painted("lake")``. Every coordinate is a tile of
the map, fractions welcome, so the same numbers serve the picture, the people
who walk round it and the cars that follow it. ``ground_page.py`` cuts the
pictures into tiles.

Materials are textures that repeat every few tiles, laid through masks, so a
wide road costs no more tiles than its two edges.
"""

from __future__ import annotations

import math
import random
from collections.abc import Callable, Sequence
from functools import cache

from PIL import Image, ImageDraw

from .kit.brush import INK, RGB, RGBA, SHADE, T, mix
from .kit.ground import BANK, CREEP, EARTH, WATER
from .kit.plants import STONE
from .kit.roads import CLAY, KERB, LINE, ROAD, SLABS, asphalt_texel, slab_texel
from .kit.street import MUSTARD
from .mask import Mask

Point = tuple[float, float]
#: Chlorine: shade, itself.
POOL = ((94, 160, 178), (134, 194, 202))
#: Drawn this many times too large and brought down, so curves step evenly.
FINE = 4
#: What a texel is to a walker, in the order that wins a tile when tied:
#: nothing painted, pavement, street, crossing, water, the face of a wall,
#: rough ground.
KINDS = ".srxwfb"
NONE, WALK, STREET, CROSSING, WET, FACE, ROUGH = range(7)


# ---------------------------------------------------------------------------
# lines
# ---------------------------------------------------------------------------


def curve(points: Sequence[Point], closed: bool = False, step: float = 0.25) -> list[Point]:
    """A smooth line through ``points`` (Catmull-Rom), a point every ``step``
    tiles or so."""
    n = len(points)
    if n < 3:
        return list(points)
    at = (lambda i: points[i % n]) if closed else (lambda i: points[max(0, min(n - 1, i))])
    out: list[Point] = []
    for i in range(n if closed else n - 1):
        p0, p1, p2, p3 = at(i - 1), at(i), at(i + 1), at(i + 2)
        k = max(2, round(math.dist(p1, p2) / step))
        for j in range(k):
            t = j / k
            out.append(tuple(  # type: ignore[arg-type]
                0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t**3)
                for a, b, c, d in zip(p0, p1, p2, p3, strict=True)
            ))
    return out if closed else [*out, points[-1]]


def beside(line: Sequence[Point], offset: float) -> list[Point]:
    """The line ``offset`` tiles to the right of one that is walked along."""
    out = []
    for i, (x, y) in enumerate(line):
        ax, ay = line[max(0, i - 1)]
        bx, by = line[min(len(line) - 1, i + 1)]
        d = math.hypot(bx - ax, by - ay) or 1
        out.append((x - (by - ay) / d * offset, y + (bx - ax) / d * offset))
    return out


# ---------------------------------------------------------------------------
# textures
# ---------------------------------------------------------------------------


def _patch(w: int, h: int, tone: Callable[[int, int], RGB | RGBA]) -> Image.Image:
    im = Image.new("RGBA", (w, h))
    im.putdata([(*c, 255) if len(c) == 3 else c for y in range(h) for x in range(w) for c in (tone(x, y),)])
    return im


def _speckled(seed: int, r: Sequence[RGB], low: float, high: float, size: int = 64) -> Image.Image:
    """One colour with a few darker and a few lighter grains in it."""
    rng = random.Random(seed)
    return _patch(size, size, lambda x, y: r[0] if (n := rng.random()) < low else r[2] if n > high else r[1])


@cache
def _fieldstone(moss: float = 0.10) -> Image.Image:
    """Rough courses of stone, no two alike, a little moss in the joints."""
    w, h = 96, 112
    out = Image.new("RGBA", (w, h))
    for course in range(h // 7):
        rng = random.Random(course * 131 + 17)
        widths: list[int] = []
        while sum(widths) < w:
            widths.append(rng.choice((8, 9, 11, 13)))
        if sum(widths) - w > 4 and len(widths) > 1:
            widths.pop()
        x = rng.randrange(12)
        for k, wide in enumerate(widths):
            wide = wide if k < len(widths) - 1 else w - sum(widths[:-1])
            base = mix(STONE[1], STONE[2], 0.15 + 0.75 * rng.random())
            for i in range(wide):
                for up in range(7):
                    joint = i == wide - 1 or up == 6
                    c = (
                        (mix(STONE[0], INK, 0.28) if rng.random() > moss * 2 else (104, 116, 82)) if joint
                        else mix(base, STONE[3], 0.55) if up == 0 or i == 0
                        else mix(base, STONE[0], 0.45) if up == 5 or i == wide - 2 else base
                    )
                    out.putpixel(((x + i) % w, course * 7 + up), (*c, 255))
            x += wide
    return out


@cache
def _texture(name: str) -> Image.Image:
    """The patterns that repeat, each a whole number of tiles."""
    if name == "asphalt" or name in SLABS:  # the kit's own four tiles
        texel = asphalt_texel if name == "asphalt" else lambda x, y: slab_texel(name, x, y)
        return _patch(20 * T, 20 * T, texel)
    if name == "earth":
        return _speckled(61, (EARTH[1], EARTH[2], EARTH[3]), 0.10, 0.93)
    if name == "clay":
        rng = random.Random(62)
        return _patch(96, 96, lambda x, y: CLAY[1] if (n := rng.random()) < 0.08 or (y % 6 == 0 and n < 0.5) else CLAY[3] if n > 0.94 else CLAY[2])
    if name == "clay_rim":
        return _speckled(63, (CLAY[0], CLAY[1], CLAY[1]), 0.5, 1)
    if name == "line":
        rng = random.Random(64)
        return _patch(32, 32, lambda x, y: LINE[0 if (n := rng.random()) < 0.10 else 1 if n < 0.55 else 2])
    if name == "chalk":
        rng = random.Random(65)
        return _patch(32, 32, lambda x, y: (*LINE[2], 235) if rng.random() > 0.12 else (*LINE[1], 170))
    if name == "mustard":
        return _speckled(66, (MUSTARD[1], MUSTARD[2], MUSTARD[2]), 0.15, 1, 32)
    if name == "bank":
        return _patch(112, 112, lambda x, y: BANK[2] if (x * 5 + y * 3) % 7 else BANK[3])
    if name == "shallows":
        return _patch(80, 80, lambda x, y: BANK[1] if (x + y) % 5 else WATER[0])
    if name in ("bars_h", "bars_v"):  # a zebra's paint, clear between
        line = _texture("line")
        return _patch(64, 64, lambda x, y: line.getpixel((x % 32, y % 32)) if (y if name == "bars_h" else x) % 8 in range(1, 6) else (0, 0, 0, 0))
    if name == "coping":
        return _patch(304, 304, lambda x, y: STONE[2] if (x + y * 3) % 19 else STONE[1])
    raise KeyError(name)


# ---------------------------------------------------------------------------
# the ground
# ---------------------------------------------------------------------------


class Ground:
    """A stretch of ground in progress: ``w`` x ``h`` tiles, its corner on
    tile (x, y) of the map. Later paint lies over earlier paint."""

    def __init__(self, x: int, y: int, w: int, h: int, seed: int = 1) -> None:
        self.x, self.y, self.w, self.h = x, y, w, h
        self.W, self.H = w * T, h * T
        self.im = Image.new("RGBA", (self.W, self.H))
        self.kind = Image.new("L", (self.W, self.H))
        self.rng = random.Random(seed)
        self._wide: dict[str, Image.Image] = {}

    # -- shapes ----------------------------------------------------------------

    def _draw(self, points: Sequence[Point], reach: float, paint: Callable[[ImageDraw.ImageDraw, Callable[[Point], Point]], None]) -> Mask:
        """A shape, drawn large where its ``points`` are (and ``reach`` tiles
        round them) and brought down."""
        out = Image.new("L", (self.W, self.H), 0)
        xs, ys = [p[0] for p in points], [p[1] for p in points]
        x0 = max(0, math.floor((min(xs) - reach - self.x) * T) - 1)
        y0 = max(0, math.floor((min(ys) - reach - self.y) * T) - 1)
        x1 = min(self.W, math.ceil((max(xs) + reach - self.x) * T) + 1)
        y1 = min(self.H, math.ceil((max(ys) + reach - self.y) * T) + 1)
        if x0 < x1 and y0 < y1:
            big = Image.new("L", ((x1 - x0) * FINE, (y1 - y0) * FINE), 0)
            k = T * FINE
            paint(ImageDraw.Draw(big), lambda p: ((p[0] - self.x) * k - x0 * FINE, (p[1] - self.y) * k - y0 * FINE))
            out.paste(big.resize((x1 - x0, y1 - y0), Image.BOX).point(lambda v: 255 if v >= 128 else 0), (x0, y0))
        return Mask(out)

    def stroke(self, line: Sequence[Point], width: float) -> Mask:
        """A band ``width`` tiles across along a line, its ends round."""
        def paint(d, at):
            pts = [at(p) for p in line]
            wide = width * T * FINE
            d.line(pts, fill=255, width=round(wide), joint="curve")
            for x, y in pts:
                d.ellipse((x - wide / 2, y - wide / 2, x + wide / 2, y + wide / 2), fill=255)
        return self._draw(line, width / 2, paint)

    def oval(self, cx: float, cy: float, rx: float, ry: float | None = None) -> Mask:
        ry = rx if ry is None else ry
        corners = [(cx - rx, cy - ry), (cx + rx, cy + ry)]
        return self._draw(corners, 0, lambda d, at: d.ellipse((*at(corners[0]), *at(corners[1])), fill=255))

    def rect(self, x: float, y: float, w: float, h: float, r: float = 0) -> Mask:
        def paint(d, at):
            (x0, y0), (x1, y1) = at((x, y)), at((x + w, y + h))
            d.rounded_rectangle((x0, y0, x1 - 1, y1 - 1), r * T * FINE, fill=255)
        return self._draw([(x, y), (x + w, y + h)], 0, paint)

    def area(self, points: Sequence[Point]) -> Mask:
        """Straight-sided, through the points in turn."""
        return self._draw(points, 0, lambda d, at: d.polygon([at(p) for p in points], fill=255))

    def blob(self, points: Sequence[Point]) -> Mask:
        """The same with a smooth outline."""
        return self.area(curve(points, closed=True))

    # -- laying ------------------------------------------------------------------

    def _spread(self, patch: Image.Image) -> Image.Image:
        """A small pattern repeated over the whole ground, in step with the
        map."""
        w, h = patch.size
        out = Image.new(patch.mode, (self.W, self.H))
        for y in range(-(self.y * T % h), self.H, h):
            for x in range(-(self.x * T % w), self.W, w):
                out.paste(patch, (x, y))
        return out

    def _of(self, name: str) -> Image.Image:
        if name not in self._wide:
            self._wide[name] = self._spread(_texture(name))
        return self._wide[name]

    def _lay(self, mask: Mask, paint: RGB | Image.Image, kind: int | None = None) -> None:
        self.im.paste((*paint, 255) if isinstance(paint, tuple) else paint, (0, 0), mask.im)
        if kind is not None:
            self.kind.paste(kind, (0, 0), mask.im)

    def _wash(self, mask: Mask, paint: RGBA | Image.Image) -> None:
        """Something to be seen through: over paint it mixes, over the lawn it
        stays as thin as it is."""
        if isinstance(paint, tuple):
            paint = Image.new("RGBA", self.im.size, paint)
        self.im.paste(Image.alpha_composite(self.im, paint), (0, 0), mask.im)

    def tint(self, mask: Mask, colour: RGB, alpha: int) -> None:
        """A flat wash, over paint or over the lawn: mown stripes, a stain."""
        self._wash(mask, (*colour, alpha))

    def mown(self, mask: Mask, wide: float = 1.3, lean: float = 0.7) -> None:
        """A lawn cut in stripes, up one and down the next."""
        reach = self.h * abs(lean)
        bands = Mask(Image.new("L", self.im.size, 0))
        x = self.x - reach
        while x < self.x + self.w + reach:
            bands = bands | self.area([(x, self.y), (x + wide, self.y), (x + wide + self.h * lean, self.y + self.h), (x + self.h * lean, self.y + self.h)])
            x += 2 * wide
        self.tint(mask & bands, (222, 226, 150), 66)
        self.tint(mask - bands, (112, 146, 84), 34)

    def _creeping(self, mask: Mask, rings: int, threshold: Callable[[int, int], int]) -> list[Mask]:
        """``mask`` with an edge that wanders: at each texel ``threshold``
        more of its rim is lost. The first ``rings`` texels and the rest."""
        size = 16
        need = [[threshold(x, y) for x in range(size)] for y in range(size)]
        steps = sorted({n for row in need for n in row})
        where = {}
        for n in steps:
            im = Image.new("L", (size, size))
            im.putdata([255 if v == n else 0 for row in need for v in row])
            where[n] = Mask(self._spread(im))
        shrunk = {0: mask}
        for k in range(1, max(steps) + rings + 1):
            shrunk[k] = shrunk[k - 1]._step(False, (k - 1) % 2 == 1)
        depth = []
        for k in range(rings + 1):
            parts = [shrunk[n + k] & where[n] for n in steps]
            whole = parts[0]
            for part in parts[1:]:
                whole = whole | part
            depth.append(whole)
        return [*(a - b for a, b in zip(depth, depth[1:], strict=False)), depth[-1]]

    # -- materials ----------------------------------------------------------------

    def asphalt(self, mask: Mask, kind: int = STREET) -> None:
        """A road, with its dark edge. ``WALK`` for one nobody drives on."""
        kerb, dark, _ = mask.rings(2)
        self._lay(mask, self._of("asphalt"), kind)
        self._lay(dark, ROAD[0])
        self._lay(kerb, KERB)

    def pavement(self, mask: Mask, stone: str = "slab", kind: int = WALK) -> None:
        """A walk a hand's breadth above the road: light along its lip, a face
        where it drops to the south. ``ROUGH`` for a patio that is nobody's
        way anywhere."""
        r = SLABS[stone]
        kerb, lip, inner = mask.rings(2)
        one = inner | lip
        self._lay(mask, self._of(stone), kind)
        self._lay(lip | (inner - inner.slid(0, -3)), r[3])
        self._lay(one - one.slid(0, -3), r[0])
        self._lay(kerb, KERB)

    def path(self, mask: Mask) -> None:
        """Trodden earth: grass creeps over its edge."""
        rim, next_, rest = self._creeping(mask, 2, lambda x, y: CREEP[(x + y) % 16])
        self._lay(rest, self._of("earth"), WALK)
        self._lay(next_, EARTH[1], WALK)
        self._lay(rim, EARTH[0], WALK)

    def clay(self, mask: Mask, kind: int = WALK) -> None:
        """An infield, raked."""
        a, b, rest = self._creeping(mask, 2, lambda x, y: CREEP[(x * 3 + y) % 16] // 2)
        self._lay(rest, self._of("clay"), kind)
        self._lay(a | b, self._of("clay_rim"), kind)

    def surface(self, mask: Mask, r: Sequence[RGB], kind: int = WALK) -> None:
        """A plain floor in one paint, a little worn: a court, a deck. ``r``
        is its shade, itself and its light."""
        self._lay(mask, self._spread(_speckled(67, r, 0.05, 0.95)), kind)
        self._lay(mask.rings(1)[0], r[0])

    def water(self, mask: Mask, ripples: int = 60, deep: float = 2.4) -> None:
        """Still water: a bank of earth and pebbles, shade under the north
        shore, and a darker middle where it is deep. ``ripples`` is how many
        tiles go to each."""
        first, second, third, _ = mask.rings(3)
        self._lay(mask, WATER[1], WET)
        self._lay(mask.shrunk(round(deep * T)), mix(WATER[0], WATER[1], 0.55))
        self._lay(mask - (mask - first).slid(0, 4), WATER[0])
        self._lay(third, self._of("shallows"))
        self._lay(second, self._of("bank"))
        self._lay(first, BANK[0])
        wet = mask.shrunk(10).im
        room = wet.histogram()[255] // (T * T)
        for _ in range(room * 4 // ripples):
            self._ripple(wet, self.rng.randrange(self.W - 14), self.rng.randrange(1, self.H - 2), self.rng.choice((5, 8, 11)))

    def pool(self, mask: Mask) -> None:
        """A swimming pool: a pale rim, tiles under blue."""
        a, b, c, rest = mask.rings(3)
        self._lay(rest, POOL[1], WET)
        self._lay(rest - rest.slid(0, 3), POOL[0])
        self._lay(c, POOL[0], WET)
        self._lay(a | b, STONE[3], WET)
        for _ in range(max(2, rest.im.histogram()[255] // 220)):
            self._ripple(rest.shrunk(3).im, self.rng.randrange(self.W - 14), self.rng.randrange(1, self.H - 2), 5)

    def _ripple(self, wet: Image.Image, x: int, y: int, w: int) -> None:
        if x + w + 2 >= self.W or any(not wet.getpixel(p) for p in ((x, y), (x + w, y), (x + w + 1, y + 1))):
            return
        d = ImageDraw.Draw(self.im)
        d.line((x, y, x + w - 1, y), fill=WATER[2])
        d.line((x + 2, y + 1, x + 1 + w, y + 1), fill=WATER[0])
        d.line((x + w // 3, y, x + w // 3 + w // 4, y), fill=WATER[3])

    def foam(self, mask: Mask, share: float = 0.5, seed: int = 5) -> None:
        """Water that has just come over something, in streaks the way it
        runs. ``share`` is how much of it is white."""
        rng = random.Random(seed)
        patch = Image.new("RGBA", (96, 64))
        d = ImageDraw.Draw(patch)
        for y in range(0, 64, 2):
            x = rng.randrange(-10, 6)
            while x < 96:
                run = rng.randrange(4, 15)
                if rng.random() < share:
                    d.line((x, y, x + run, y), fill=(247, 250, 243))
                    d.line((x + 2, y + 1, x + 2 + run * 2 // 3, y + 1), fill=WATER[3] if rng.random() < 0.6 else WATER[2])
                x += run + rng.randrange(2, 7)
        self._wash(mask, self._spread(patch))

    def terrace(self, upper: Mask, tall: int = 26) -> None:
        """The edge of higher ground: a coping along it and, wherever it drops
        to the south, a fieldstone face ``tall`` texels high. ``upper`` is the
        ground above; it stays lawn."""
        reach = upper
        for k in range(1, tall + 1):
            reach = reach | upper.moved(0, k)
        drop = reach - upper
        self._lay(drop, self._spread(_fieldstone()), FACE)
        for k, c in ((2, STONE[0]), (1, mix(STONE[0], INK, 0.55))):  # under the coping
            self._lay((upper.moved(0, k) - upper) & drop, c)
        a, b, c, d, e, _ = upper.rings(5)
        self._lay(d | e, self._of("coping"), FACE)
        self._lay(b | c, STONE[3], FACE)
        self._lay(a, INK, FACE)
        self._lay(drop - drop.slid(0, -1), INK, FACE)
        self._wash(drop.moved(0, 3) - drop - upper, SHADE)

    def steps(self, x: float, y: float, w: float, n: int, rise: int = 5, cheeks: bool = True) -> None:
        """A flight of ``n`` stone steps coming down to the south, between
        two low walls if it has ``cheeks``."""
        tone = [STONE[3], *[STONE[2]] * (rise - 3), STONE[1], mix(STONE[0], INK, 0.3)]
        for i in range(n * rise):
            self._lay(self.rect(x, y + i / T, w, 1 / T), tone[i % rise], WALK)
        if cheeks:
            for x0 in (x - 6 / T, x + w):
                side = self.rect(x0, y - 3 / T, 6 / T, (n * rise + 5) / T)
                a, b, _ = side.rings(2)
                self._lay(side, STONE[2], FACE)
                self._lay(b, STONE[3])
                self._lay(a, INK)

    # -- lines ----------------------------------------------------------------------

    def dashes(self, line: Sequence[Point], but: Mask | None = None, every: float = 3, length: float = 0.62) -> None:
        """A road's centre line, left out ``but`` where streets meet, and on
        the outermost tiles, which the land beyond the map repeats."""
        inside = self.rect(self.x + 1, self.y + 1, self.w - 2, self.h - 2)
        run = 0.0
        bits: list[list[Point]] = []
        fine = [line[0]]
        for a, b in zip(line, line[1:], strict=False):  # a point every quarter tile, straight or not
            n = max(1, round(math.dist(a, b) * 4))
            fine += [(a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n) for i in range(1, n + 1)]
        for a, b in zip(fine, fine[1:], strict=False):
            if run % every < length:
                if not bits or bits[-1][-1] != a:
                    bits.append([a])
                bits[-1].append(b)
            run += math.dist(a, b)
        for bit in bits:
            dash = self.stroke(bit, 2 / T) & inside
            self._lay(dash - but if but else dash, self._of("mustard"))

    def zebra(self, at: float, over: Mask, wide: float = 1.6, way: str = "h") -> None:
        """Bars over a street: at column ``at`` of one that runs east and
        west, at row ``at`` of one (``way`` "v") that runs north and south."""
        band = over.shrunk(2) & (self.rect(at, self.y, wide, self.h) if way == "h" else self.rect(self.x, at, self.w, wide))
        self._lay(band, self._of("asphalt"), CROSSING)
        self._wash(band, self._of(f"bars_{way}"))

    def edge_lines(self, line: Sequence[Point], width: float, but: Mask | None = None) -> None:
        """The white lines down either side of a highway ``width`` across."""
        for side in (-1, 1):
            edge = self.stroke(beside(line, side * (width / 2 - 0.35)), 1.4 / T)
            self._lay(edge - but if but else edge, self._of("line"))

    def patched(self, mask: Mask) -> None:
        """Newer asphalt let into old, sealed round its edge."""
        rim, rest = mask.rings(1)
        self.tint(rest, (52, 47, 50), 58)
        self.tint(rim, (43, 34, 48), 120)

    def cracks(self, line: Sequence[Point]) -> None:
        """Tar run along a crack."""
        self.tint(self.stroke(line, 1.6 / T), (43, 34, 48), 105)

    def pothole(self, x: float, y: float, r: float = 0.5, wet: bool = False) -> None:
        """A bad one: broken at the lip, and in spring a mirror."""
        a, b, rest = self.oval(x, y, r, r * 0.62).rings(2)
        self._lay(rest, WATER[1] if wet else (70, 62, 60))
        self._lay(b, (58, 50, 52))
        self._lay(a, (143, 134, 122))

    def chalk(self, line: Sequence[Point], width: int = 2) -> None:
        self._wash(self.stroke(line, width / T), self._of("chalk"))

    # -- done -------------------------------------------------------------------------

    def kinds(self) -> str:
        """One letter to a tile: what most of it is, if anything is."""
        out = []
        for ty in range(self.h):
            for tx in range(self.w):
                seen = self.kind.crop((tx * T, ty * T, tx * T + T, ty * T + T)).histogram()[: len(KINDS)]
                seen[NONE] = min(seen[NONE], T * T * 6 // 10)
                out.append(KINDS[max(range(len(KINDS)), key=lambda k: seen[k])])
        return "".join(out)

    def solid(self) -> list[list[int]]:
        """Where nobody can go, as rectangles in texels of the map: water and
        the faces of walls, to the nearest four texels."""
        s = 4
        cols, rows = self.W // s, self.H // s
        shut = bytearray(
            self.kind.point(lambda v: 255 if v in (WET, FACE) else 0).resize((cols, rows), Image.BOX).point(lambda v: 1 if v >= 127 else 0).tobytes()
        )
        out: list[list[int]] = []
        for r in range(rows):
            for c in range(cols):
                if not shut[r * cols + c]:
                    continue
                w = 1
                while c + w < cols and shut[r * cols + c + w]:
                    w += 1
                h = 1
                while r + h < rows and all(shut[(r + h) * cols + c:(r + h) * cols + c + w]):
                    h += 1
                for j in range(r, r + h):
                    shut[j * cols + c:j * cols + c + w] = bytes(w)
                out.append([self.x * T + c * s, self.y * T + r * s, w * s, h * s])
        return out
