"""Trees and shrubs, each species with its own outline.

A crown is a heap of puffs. Each puff is lit on its own from the upper left
and the whole heap a second time, the steps between tones wander with a
little noise so they read as leaves, and stray texels are swept up so nothing
glitters when the camera moves.
"""

from __future__ import annotations

import math
import random
from dataclasses import dataclass
from functools import partial

from .brush import RGB, SHADE, Art, hx, lattice, ramp
from .foliage import BOUGH, FRUIT, LEAVES
from .piece import Piece

BARK = ramp("#4a3532", "#6d5145", "#91705a", "#b3937a")
PALE_BARK = ramp("#8f8a88", "#c4beb3", "#e6e0d2", "#f7f3e8")


@dataclass(frozen=True)
class Puff:
    x: float
    y: float
    rx: float
    ry: float


def _crown(a: Art, puffs: list[Puff], family: str, seed: int, *, rough: float = 0.15, ragged: float = 0.2, flecks: float = 0.05, airy: float = 0.0, squash: float = 0.0) -> None:
    """Paint a heap of leaves. Puffs later in the list lie in front.

    ``ragged`` frays the outline, ``flecks`` scatters single leaves that
    caught or lost the light, ``airy`` opens holes toward the rim."""
    leaf = LEAVES[family]["summer"]
    x0, x1 = min(p.x - p.rx for p in puffs), max(p.x + p.rx for p in puffs)
    y0, y1 = min(p.y - p.ry for p in puffs), max(p.y + p.ry for p in puffs)
    fine = lattice(seed, max(2, round(a.w / 2.2)), max(2, round(a.h / 2.2)))
    clump = lattice(seed + 11, max(2, a.w // 5), max(2, a.h // 5))
    rng = random.Random(seed)
    tone: dict[tuple[int, int], int] = {}
    for p in puffs:
        for y in range(a.h):
            for x in range(a.w):
                u, v = (x + 0.5 - p.x) / p.rx, (y + 0.5 - p.y) / p.ry
                d = math.hypot(u, v)
                if d > 1.3:
                    continue
                f, c = fine(x / a.w, y / a.h) - 0.5, clump(x / a.w, y / a.h) - 0.5
                edge = 1 + ragged * f + ragged * 0.5 * c
                if d > edge or (airy and d > 0.4 and f + 0.5 > 1 - airy * (d - 0.15)):
                    continue
                near = 0.5 - 0.31 * u - 0.39 * v
                gu = (2 * x + 1 - x0 - x1) / (x1 - x0)
                gv = (2 * y + 1 - y0 - y1) / (y1 - y0)
                far = 0.5 - 0.24 * gu - 0.43 * gv
                light = 0.55 * near + 0.45 * far + rough * (2 * c + 0.9 * f)
                if d > edge - 0.17 and 0.6 * u + 0.8 * v > 0.3:
                    light -= 0.17  # the lower lip of a puff shades the next
                tone[x, y] = sum(light >= t for t in (0.25, 0.41, 0.60, 0.78))
    _sweep(tone)
    for (x, y), t in sorted(tone.items()):
        if rng.random() < flecks and 0 < x < a.w - 1:
            step = 1 if rng.random() < 0.6 else -1
            shape = rng.choice((((0, 0), (1, 0)), ((0, 0), (1, 0), (0, 1)), ((0, 0), (1, 1)), ((0, 0), (0, 1), (-1, 1))))
            for dx, dy in shape:
                if tone.get((x + dx, y + dy)) == t:
                    tone[x + dx, y + dy] = max(0, min(4, t + step))
    for (x, y), t in tone.items():
        a.dot(x, y, leaf[t])


def _sweep(tone: dict[tuple[int, int], int]) -> None:
    """Give every stray texel its neighbours' tone."""
    for _ in range(2):
        change = {}
        for (x, y), t in tone.items():
            near = [tone[c] for c in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)) if c in tone]
            if len(near) >= 3 and near.count(t) == 0:
                change[x, y] = max(set(near), key=near.count)
        tone.update(change)


def _boughs(a: Art, strokes: list[tuple[float, float, float, float]], family: str) -> None:
    """Branches laid into a painted crown: hidden by leaves until winter."""
    for x0, y0, x1, y1 in strokes:
        n = int(max(abs(x1 - x0), abs(y1 - y0), 1))
        for i in range(n + 1):
            x, y = round(x0 + (x1 - x0) * i / n), round(y0 + (y1 - y0) * i / n)
            hidden = BOUGH[family].get(a.get(x, y)[:3])
            if hidden:
                a.dot(x, y, hidden)


def _trunk(a: Art, cx: float, top: float, foot: int, w: float, bark: tuple[RGB, ...] = BARK, lean: float = 0.0) -> None:
    """A stem from the crown to the ground, spreading into its roots."""
    for y in range(int(top), foot + 1):
        t = (y - top) / max(1, foot - top)
        half = w / 2 + max(0.0, (t - 0.62) / 0.38) ** 2 * (0.8 + w * 0.22)
        mid = cx + lean * (1 - t)
        x0, x1 = round(mid - half), round(mid + half) - 1
        for x in range(x0, x1 + 1):
            k = (x - x0 + 0.5) / max(1, x1 - x0 + 1)
            a.dot(x, y, bark[2] if k < 0.28 else bark[1] if k < 0.68 else bark[0])
        if t < 0.3:  # the crown's shade falls on the top of the trunk
            a.row(y, x0, x1, bark[0])


def _limb(a: Art, x0: float, y0: float, x1: float, y1: float, w0: float, w1: float, bark: tuple[RGB, ...] = BARK) -> None:
    n = int(max(abs(x1 - x0), abs(y1 - y0), 1) * 2)
    for i in range(n + 1):
        t = i / n
        x, y, w = x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, w0 + (w1 - w0) * t
        lo, hi = round(x - w / 2), max(round(x - w / 2), round(x + w / 2) - 1)
        for k in range(lo, hi + 1):
            a.dot(k, round(y), bark[1] if k == lo else bark[0])


def _foot(a: Art, cx: float, foot: int, half: float) -> None:
    """The patch of shade a tree stands in."""
    for y in range(foot - 2, a.h):
        for x in range(a.w):
            if ((x + 0.5 - cx) / half) ** 2 + ((y + 0.5 - foot) / 3.2) ** 2 <= 1 and a.get(x, y)[3] == 0:
                a.dot(x, y, SHADE)


def _tree(w: int, h: int, family: str, seed: int, puffs: list[Puff], *, trunk: float, top: float, bark=BARK, cx: float | None = None, limbs=(), boughs=(), shade: float | None = None, **crown) -> Art:
    a = Art(w, h)
    mid = w / 2 if cx is None else cx
    foot = h - 4
    _trunk(a, mid, top, foot, trunk, bark)
    for limb in limbs:
        _limb(a, *limb, bark)
    _crown(a, puffs, family, seed, **crown)
    _boughs(a, list(boughs), family)
    a.outline()
    _foot(a, mid, foot, shade or trunk * 2 + 4)
    return a


# -- along the street -----------------------------------------------------------


def maple() -> Art:
    """The everyday street tree: an egg on a clean stem."""
    return _tree(
        48, 64, "maple", 5,
        [Puff(24, 15, 10, 9), Puff(15, 24, 9.5, 9), Puff(33, 24, 9.5, 9), Puff(24, 27, 11, 9.5), Puff(17, 34, 8.5, 7), Puff(31, 35, 8.5, 6.5)],
        trunk=4, top=34, boughs=[(24, 42, 24, 16), (24, 34, 13, 22), (24, 30, 35, 20), (24, 38, 16, 34), (24, 37, 33, 34)],
    )


def linden() -> Art:
    """Taller and tidier: a row of these makes an avenue."""
    return _tree(
        32, 64, "maple", 23,
        [Puff(16, 13, 7.5, 9), Puff(11.5, 23, 8, 9), Puff(20.5, 23, 8, 9), Puff(16, 32, 11, 9), Puff(12, 37, 7, 6), Puff(21, 38, 7, 5.5)],
        trunk=4, top=40, boughs=[(16, 46, 16, 12), (16, 34, 9, 22), (16, 32, 23, 20)],
    )


def birch() -> Art:
    """Two pale stems and a crown you can see through."""
    a = Art(48, 64)
    foot = 60
    for x0, top, lean, w in ((19, 14, 3, 3.2), (27, 18, 5, 3.0)):
        _trunk(a, x0, top, foot, w, PALE_BARK, lean=lean)
        for y in range(top + 6, foot - 2, 5):  # the dark lenticels
            x = round(x0 + lean * (1 - (y - top) / (foot - top)))
            a.row(y, x - 1, x, hx("#5c5359"))
            a.dot(x + 1, y + 2, hx("#8d8685"))
    _crown(
        a, [Puff(24, 12, 9, 8), Puff(14, 21, 9, 7.5), Puff(33, 22, 9.5, 8), Puff(23, 27, 9, 6.5), Puff(12, 33, 7, 5), Puff(35, 34, 7, 5)],
        "birch", 31, airy=0.42, ragged=0.34, flecks=0.08,
    )
    _boughs(a, [(22, 40, 24, 10), (22, 30, 13, 20), (28, 32, 35, 22)], "birch")
    a.outline()
    _foot(a, 23, foot, 13)
    return a


def cherry() -> Art:
    """Low and wide, forked at shoulder height. The April tree."""
    return _tree(
        64, 64, "cherry", 9,
        [Puff(31, 21, 13, 9), Puff(17, 28, 12, 8.5), Puff(46, 28, 12, 8.5), Puff(31, 32, 13, 8), Puff(12, 36, 8.5, 6), Puff(52, 36, 8.5, 6), Puff(24, 39, 9, 5), Puff(41, 39, 9, 5)],
        trunk=5, top=46, limbs=[(31, 52, 19, 36, 4, 3), (33, 52, 45, 36, 4, 3), (32, 50, 32, 36, 3, 2)],
        boughs=[(32, 42, 32, 20), (26, 42, 14, 28), (38, 42, 50, 28)], ragged=0.26, flecks=0.075,
    )


def dogwood() -> Art:
    """A small ornamental in flat layers, no taller than a doorway."""
    return _tree(
        48, 48, "dogwood", 41,
        [Puff(24, 9, 9, 5.5), Puff(15, 17, 9.5, 5), Puff(33, 17, 9.5, 5), Puff(24, 22, 10, 5), Puff(11, 26, 7, 3.8), Puff(37, 26, 7, 3.8)],
        trunk=3, top=26, limbs=[(24, 36, 14, 25, 2, 2), (24, 36, 35, 25, 2, 2)], boughs=[(24, 26, 24, 8), (22, 26, 13, 17), (26, 26, 35, 17)],
        ragged=0.3, flecks=0.09,
    )


def sapling() -> Art:
    """Planted this year, still tied to its stake."""
    a = Art(32, 48)
    foot = 44
    a.col(20, 24, foot, hx("#b08a5c"))
    a.col(21, 24, foot, hx("#7a5a3e"))
    _trunk(a, 16, 22, foot, 2)
    a.row(30, 16, 20, hx("#d8d2bd"))
    _crown(a, [Puff(16, 11, 6, 6), Puff(12, 17, 5.5, 5.5), Puff(20, 18, 5.5, 5.5), Puff(16, 22, 6, 4.5)], "maple", 77, ragged=0.3, flecks=0.08)
    a.outline()
    _foot(a, 17, foot, 8)
    return a


# -- the grand old ones -----------------------------------------------------------


def oak() -> Art:
    """Older than the town: broad as a house, with its arms showing."""
    return _tree(
        96, 96, "oak", 15,
        [
            Puff(47, 15, 18, 12), Puff(27, 24, 16, 12), Puff(68, 24, 16, 12), Puff(47, 31, 19, 13),
            Puff(15, 39, 12.5, 10), Puff(80, 39, 12.5, 10), Puff(31, 44, 15, 10.5), Puff(63, 45, 15, 10.5),
            Puff(20, 53, 11, 7.5), Puff(75, 54, 11, 7), Puff(47, 52, 13, 7),
        ],
        trunk=12, top=54, limbs=[(45, 76, 24, 54, 7, 5), (51, 76, 72, 54, 7, 5), (48, 72, 48, 52, 7, 5)],
        boughs=[(48, 58, 47, 14), (40, 58, 24, 26), (56, 58, 71, 26), (34, 58, 14, 40), (62, 58, 82, 40), (47, 40, 34, 22), (48, 38, 60, 22)],
        shade=30, rough=0.17, ragged=0.16, flecks=0.045,
    )


def elm() -> Art:
    """The other old one: a fountain on three arching limbs."""
    return _tree(
        96, 96, "maple", 61,
        [
            Puff(47, 13, 17, 10), Puff(26, 18, 14, 9.5), Puff(69, 18, 14, 9.5), Puff(47, 24, 19, 10),
            Puff(13, 28, 10, 9), Puff(83, 28, 10, 9), Puff(29, 32, 14, 8.5), Puff(66, 32, 14, 8.5),
            Puff(11, 39, 7.5, 8), Puff(85, 39, 7.5, 8), Puff(47, 36, 11, 6),
        ],
        trunk=9, top=52, limbs=[(46, 70, 24, 36, 6, 4), (50, 70, 72, 36, 6, 4), (48, 66, 48, 36, 6, 4), (30, 46, 16, 36, 3, 2), (66, 46, 80, 36, 3, 2)],
        boughs=[(48, 40, 47, 10), (30, 40, 22, 18), (66, 40, 74, 18), (24, 38, 12, 28), (72, 38, 84, 28)],
        shade=24, rough=0.16, ragged=0.2,
    )


def willow() -> Art:
    """For a riverbank: curtains almost to the water."""
    a = Art(80, 80)
    foot = 76
    _trunk(a, 40, 40, foot, 8)
    leaf = LEAVES["birch"]["summer"]
    _crown(a, [Puff(40, 17, 19, 12), Puff(23, 25, 15, 11), Puff(57, 25, 15, 11), Puff(40, 30, 19, 10)], "birch", 88, ragged=0.16)
    grain = lattice(303, 26, 4)
    for x in range(6, 75):
        u = abs(x + 0.5 - 40) / 35
        start = round(20 + 16 * u * u)
        stop = round(66 - 9 * grain(x / 80, 0.4) * 2 - (0 if u > 0.32 else (0.32 - u) * 70) - (6 if x % 5 == 0 else 0))
        band = math.sin(x * 0.9) + math.sin(x * 0.37 + 1)
        for y in range(start, stop):
            t = (y - start) / max(1, stop - start)
            k = 0.86 - 0.5 * t - 0.16 * (x / 80) + 0.13 * band
            a.dot(x, y, leaf[max(0, min(4, int(k * 5)))])
    a.outline()
    _foot(a, 40, foot, 22)
    return a


# -- conifers -----------------------------------------------------------------------


def _spruce(w: int, h: int, tiers: int, half: float, seed: int, tip: int = 3, skirt: int = 9) -> Art:
    """Tier on tier of drooping boughs, each shading the one below."""
    a = Art(w, h)
    leaf = LEAVES["fir"]["summer"]
    mid, foot = w / 2, h - 4
    _trunk(a, mid, foot - skirt - 2, foot, max(3, w / 14))
    grain = lattice(seed, w // 2, h // 2)
    low = foot - skirt + 3
    for k in reversed(range(tiers)):
        y0 = tip + (low - tip) * max(0.0, (k - 0.55) / tiers)
        y1 = tip + (low - tip) * (k + 1) / tiers
        reach = half * (0.24 + 0.76 * (k + 1) / tiers)
        for y in range(int(y0), int(y1) + 4):
            t = max(0.0, (y - y0) / (y1 - y0))
            wide = reach * min(1.0, 0.10 + 0.9 * t ** 0.92)
            for x in range(w):
                u = (x + 0.5 - mid) / max(0.6, wide)
                n = grain(x / w, y / h)
                fringe = y1 + 2.4 * math.sin(x * 1.15 + k * 2.1) * 0.5 + 3 * (n - 0.5) - 2.2 * u * u + 1
                if abs(u) > 1 + 0.25 * (n - 0.5) or y > fringe:
                    continue
                light = 0.80 - 0.36 * (u * 0.5 + 0.5) - 0.32 * t + 0.34 * (n - 0.5) + (0.10 if t < 0.35 else 0)
                a.dot(x, y, leaf[max(0, min(4, int(light * 5.4)))])
    a.outline()
    _foot(a, mid, foot, half * 0.62)
    return a


def spruce() -> Art:
    return _spruce(48, 80, 6, 20, 7)


def spruce_small() -> Art:
    return _spruce(32, 48, 4, 13, 19, skirt=7)


def cypress() -> Art:
    """A clipped green flame, for either side of a door."""
    a = Art(16, 48)
    leaf = LEAVES["fir"]["summer"]
    grain = lattice(4, 6, 20)
    foot = 44
    a.box(7, foot - 3, 2, 4, BARK[0])
    for y in range(9, foot - 1):
        t = (y - 9) / (foot - 10)
        wide = 5.6 * math.sin(math.pi * min(1.0, 0.08 + t * 0.78)) ** 0.7
        for x in range(16):
            u = (x + 0.5 - 8) / max(0.5, wide)
            n = grain(x / 16, y / 48)
            if abs(u) <= 1 + 0.2 * (n - 0.5):
                light = 0.62 - 0.36 * u - 0.12 * t + 0.4 * (n - 0.5)
                a.dot(x, y, leaf[max(0, min(4, int(light * 5)))])
    a.outline()
    _foot(a, 8, foot, 6)
    return a


# -- orchard -------------------------------------------------------------------------


def apple(seed: int = 52) -> Art:
    """An orchard tree, pruned low enough to pick from the grass."""
    a = _tree(
        48, 48, "maple", seed,
        [Puff(24, 11, 11, 7.5), Puff(13, 18, 9, 7), Puff(35, 18, 9, 7), Puff(24, 23, 12, 6.5)],
        trunk=4, top=26, limbs=[(24, 36, 15, 25, 3, 2), (24, 36, 33, 25, 3, 2)], boughs=[(24, 27, 24, 10), (21, 27, 12, 17), (27, 27, 36, 17)],
    )
    shade, light = FRUIT["summer"]
    for x, y in ((14, 14), (21, 8), (29, 11), (36, 16), (18, 20), (27, 19), (32, 23), (10, 20), (23, 26), (39, 21)):
        a.box(x, y, 2, 2, shade)
        a.dot(x, y, light)
    return a


def _planted(name: str, paint, use: str) -> Piece:
    """A tree is planted by the middle of its foot; only the trunk is solid."""
    art = paint()
    foot = art.h - 4
    trunk = [x for x in range(art.w) if art.solid(x, foot)]
    return Piece(name, paint, use, "tree", (trunk[0], foot - 5, trunk[-1] - trunk[0] + 1, 7))


PIECES = [
    _planted("maple", maple, "street tree, amber in autumn"),
    _planted("linden", linden, "narrow street tree for a tight pavement or an avenue"),
    _planted("birch", birch, "two pale stems, gold in autumn; water's edge, parks"),
    _planted("cherry", cherry, "wide and low, pink in spring; one or two in a view"),
    _planted("dogwood", dogwood, "small ornamental in layers, white in spring; front gardens"),
    _planted("sapling", sapling, "staked young tree for new streets"),
    _planted("oak", oak, "a grand old tree; one to a park or green"),
    _planted("elm", elm, "a grand old tree with arching limbs; one to a park or green"),
    _planted("willow", willow, "beside water"),
    _planted("spruce", spruce, "tall conifer; woods, behind houses"),
    _planted("spruce_small", spruce_small, "young conifer; woods, garden corners"),
    _planted("cypress", cypress, "clipped column, either side of a door"),
    _planted("apple_a", partial(apple, 52), "orchard tree"),
    _planted("apple_b", partial(apple, 67), "orchard tree, another shape"),
]
