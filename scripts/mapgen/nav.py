"""Where a walker can go, worked out exactly as the scene does it.

``Nav`` is the walkability grid of ``NavGrid.ts`` and the ground sampler of
``TownMap.ts``: four texels to a cell, clearance round walls but not on
pavement, asphalt that no lane runs through walked on like any other ground,
and pockets nobody can reach filled in. The builder asks it where people may
stand, and whether everybody can still get past.
"""

from __future__ import annotations

import math
from collections.abc import Iterable

from .canvas import MapCanvas, T
from .underfoot import ASPHALT, CROSSINGS, PAVED

#: The scene's own numbers: the world's margin, the grid's cell, the room it
#: keeps from walls, how far from a lane asphalt is still a street, and how
#: small a pocket is (NavGrid.ts, TownMap.ts).
MARGIN, CELL, PAD, LANE_REACH, POCKET = 48, 4, 5, 20, 0.04
GRASS, WALK, STREET, CROSSING, LOT = range(5)


class Nav:
    def __init__(self, m: MapCanvas) -> None:
        self.m = m
        self.cols, self.rows = m.w * T // CELL, m.h * T // CELL
        self.shut = bytearray(self.cols * self.rows)
        self.kind = bytearray(self.cols * self.rows)
        self._sample()
        self._block()
        self._seal()

    # -- building ------------------------------------------------------------

    def _lanes(self) -> list[tuple[float, float, float, float]]:
        """Every stretch of lane, end to end."""
        out = []
        for seg in self.m.road_segs:
            lo, hi = seg.a0 * T, (seg.a1 + 1) * T
            out += [(lo, at, hi, at) if seg.orient == "h" else (at, lo, at, hi) for at in seg.lanes]
        for c in self.m.curves:
            for lane in c.lanes:
                out += [(*a, *b) for a, b in zip(lane, lane[1:], strict=False)]
        return out

    def _sample(self) -> None:
        near = bytearray(self.cols * self.rows)
        for x0, y0, x1, y1 in self._lanes():
            d2 = (x1 - x0) ** 2 + (y1 - y0) ** 2
            for r in range(max(0, int((min(y0, y1) - LANE_REACH) // CELL)), min(self.rows, int((max(y0, y1) + LANE_REACH) // CELL) + 1)):
                for c in range(max(0, int((min(x0, x1) - LANE_REACH) // CELL)), min(self.cols, int((max(x0, x1) + LANE_REACH) // CELL) + 1)):
                    x, y = (c + 0.5) * CELL, (r + 0.5) * CELL
                    t = max(0.0, min(1.0, ((x - x0) * (x1 - x0) + (y - y0) * (y1 - y0)) / d2)) if d2 else 0.0
                    if (x - x0 - (x1 - x0) * t) ** 2 + (y - y0 - (y1 - y0) * t) ** 2 <= LANE_REACH**2:
                        near[r * self.cols + c] = 1
        step = T // CELL
        for ty in range(self.m.h):
            for tx in range(self.m.w):
                g = self.m.layers["ground-detail"][ty][tx] & 0x0FFFFFFF
                k = WALK if g in PAVED else CROSSING if g in CROSSINGS else STREET if g in ASPHALT else GRASS
                if k == GRASS:
                    continue
                for r in range(ty * step, ty * step + step):
                    for c in range(tx * step, tx * step + step):
                        i = r * self.cols + c
                        self.kind[i] = LOT if k == STREET and not near[i] else k

    def _block(self) -> None:
        w, h = self.cols * CELL, self.rows * CELL
        for r in range(self.rows):
            for c in range(self.cols):
                x, y = (c + 0.5) * CELL, (r + 0.5) * CELL
                if x < MARGIN or x > w - MARGIN or y < MARGIN or y > h - MARGIN:
                    self.shut[r * self.cols + c] = 1
        for rx, ry, rw, rh in self.m.collision:
            pad = min(PAD, int(min(rw, rh) // 4))
            for r in range(max(0, int((ry - pad) // CELL)), min(self.rows - 1, int((ry + rh + pad) // CELL)) + 1):
                for c in range(max(0, int((rx - pad) // CELL)), min(self.cols - 1, int((rx + rw + pad) // CELL)) + 1):
                    i = r * self.cols + c
                    x, y = (c + 0.5) * CELL, (r + 0.5) * CELL
                    if rx < x < rx + rw and ry < y < ry + rh:
                        self.shut[i] = 1
                    elif self.kind[i] in (GRASS, STREET) and rx - pad < x < rx + rw + pad and ry - pad < y < ry + rh + pad:
                        self.shut[i] = 1

    def _seal(self) -> None:
        areas = self.areas(lambda i: not self.shut[i])
        least = POCKET * sum(len(a) for a in areas)
        for area in areas:
            if len(area) < least:
                for i in area:
                    self.shut[i] = 1

    def areas(self, open_) -> list[list[int]]:
        """The ground split into what can be walked between."""
        seen = bytearray(self.cols * self.rows)
        out = []
        for start in range(len(seen)):
            if seen[start] or not open_(start):
                continue
            seen[start] = 1
            area, k = [start], 0
            while k < len(area):
                i = area[k]
                k += 1
                c = i % self.cols
                for j, ok in ((i + 1, c + 1 < self.cols), (i - 1, c > 0), (i + self.cols, i + self.cols < len(seen)), (i - self.cols, i >= self.cols)):
                    if ok and not seen[j] and open_(j):
                        seen[j] = 1
                        area.append(j)
            out.append(area)
        return out

    # -- asking --------------------------------------------------------------

    def at(self, px: float, py: float) -> int:
        c, r = int(px // CELL), int(py // CELL)
        return r * self.cols + c if 0 <= c < self.cols and 0 <= r < self.rows else -1

    def open(self, px: float, py: float) -> bool:
        i = self.at(px, py)
        return i >= 0 and not self.shut[i]

    def standable(self, px: float, py: float) -> bool:
        """May someone be put here? Open ground, and no street."""
        i = self.at(px, py)
        return i >= 0 and not self.shut[i] and self.kind[i] not in (STREET, CROSSING)

    def why(self, px: float, py: float) -> str:
        """What keeps someone from standing here, for whoever has to move it."""
        i = self.at(px, py)
        if i < 0 or min(px, py, self.m.w * T - px, self.m.h * T - py) < MARGIN:
            return "it is too near the edge of the map"
        if not self.shut[i]:
            return "it is a street"
        near = [f"({x / T:.0f}, {y / T:.0f})" for x, y, w, h in self.m.collision if x - PAD <= px <= x + w + PAD and y - PAD <= py <= y + h + PAD]
        return f"what is at {near[0]} is in the way" if near else "it is shut in"

    def joined(self, points: Iterable[tuple[float, float]]) -> list[tuple[float, float]]:
        """Those of ``points`` that the biggest stretch of pavement, lawn and
        crossings does not reach without stepping into traffic."""
        areas = self.areas(lambda i: not self.shut[i] and self.kind[i] != STREET)
        main = set(max(areas, key=len)) if areas else set()
        return [p for p in points if self.at(*p) not in main]

    def in_the_way(self, px: float, py: float, reach: float = 11, window: int = 34) -> bool:
        """Would someone standing here shut the only way past? The ground
        round them is looked at with them on it."""
        c0, r0 = int(px // CELL), int(py // CELL)
        lo_c, hi_c = max(0, c0 - window), min(self.cols - 1, c0 + window)
        lo_r, hi_r = max(0, r0 - window), min(self.rows - 1, r0 + window)

        def open_(i: int) -> bool:
            return not self.shut[i] and self.kind[i] != STREET

        def stands_on(i: int) -> bool:
            return math.hypot((i % self.cols + 0.5) * CELL - px, (i // self.cols + 0.5) * CELL - py) <= reach

        ring = {
            r * self.cols + c for r in range(max(lo_r, r0 - 4), min(hi_r, r0 + 4) + 1) for c in range(max(lo_c, c0 - 4), min(hi_c, c0 + 4) + 1)
            if open_(r * self.cols + c) and not stands_on(r * self.cols + c)
        }
        if not ring:
            return False
        first = next(iter(ring))
        seen, queue = {first}, [first]
        for i in queue:
            c, r = i % self.cols, i // self.cols
            for cc, rr in ((c + 1, r), (c - 1, r), (c, r + 1), (c, r - 1)):
                j = rr * self.cols + cc
                if lo_c <= cc <= hi_c and lo_r <= rr <= hi_r and j not in seen and open_(j) and not stands_on(j):
                    seen.add(j)
                    queue.append(j)
        cut = ring - seen
        # a corner behind them that leads nowhere is nobody's way
        return len(cut) > 10


def ways_out(nav: Nav) -> list[tuple[float, float]]:
    """Pavement at the town line, where people come and go (``TownMap.ways``)."""
    out: list[tuple[float, float]] = []
    w, h, inset = nav.m.w * T, nav.m.h * T, MARGIN + 4

    def consider(x: float, y: float) -> None:
        i = nav.at(x, y)
        if not nav.shut[i] and nav.kind[i] == WALK and not any(math.hypot(x - px, y - py) < 24 for px, py in out):
            out.append((x, y))

    for x in range(inset, w - inset + 1, 8):
        consider(x, inset)
        consider(x, h - inset)
    for y in range(inset, h - inset + 1, 8):
        consider(inset, y)
        consider(w - inset, y)
    return out
