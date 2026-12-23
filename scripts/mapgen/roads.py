"""Streets, pavements, crossings and rails, as a town's canvas paints them.

``RoadWorks`` is the half of ``MapCanvas`` that keeps the road network: a
layout lists its streets, paves its walks, and ``paint_roads`` pours it all
at once so junctions, lots and forecourts join without a seam.
"""

from __future__ import annotations

import math
from dataclasses import dataclass

from . import kit as K
from . import moderntiles as M
from . import tiles as R
from .painted import beside

T = 16
Cell = tuple[int, int]
Junction = tuple[int, int, int, int]


def to_segment(x: float, y: float, x0: float, y0: float, x1: float, y1: float) -> float:
    """How far a point is from the stretch between two others."""
    d2 = (x1 - x0) ** 2 + (y1 - y0) ** 2
    t = max(0.0, min(1.0, ((x - x0) * (x1 - x0) + (y - y0) * (y1 - y0)) / d2)) if d2 else 0.0
    return math.hypot(x - x0 - (x1 - x0) * t, y - y0 - (y1 - y0) * t)


@dataclass
class RoadSeg:
    orient: str  # "h" | "v"
    a0: int  # x0 (h) / y0 (v), inclusive
    a1: int  # x1 / y1, inclusive
    c: int  # top row (h) / left column (v)
    width: int = 3

    @property
    def lanes(self) -> tuple[float, float]:
        """The middle of each lane, in texels across the street: a quarter
        of the way in from either kerb."""
        inset = self.width * T / 4
        return self.c * T + inset, (self.c + self.width) * T - inset


@dataclass
class Curve:
    """A street that bends, drawn by the layout as painted ground: the line
    its middle follows, in tiles, west to east or north to south."""

    name: str
    line: list[tuple[float, float]]
    width: float = 3
    #: Columns (rows, if it runs north and south) of its painted zebras.
    crossings: tuple[float, ...] = ()
    #: One half of a dual carriageway: the way everybody on it is going.
    oneway: str = ""

    @property
    def orient(self) -> str:
        (x0, y0), (x1, y1) = self.line[0], self.line[-1]
        return "h" if abs(x1 - x0) >= abs(y1 - y0) else "v"

    @property
    def lanes(self) -> tuple[list[tuple[float, float]], list[tuple[float, float]]]:
        """The middle of the near lane and of the far one, in texels, both
        in the order the line runs."""
        return tuple(  # type: ignore[return-value]
            [(x * T, y * T) for x, y in beside(self.line, side * self.width / 4)] for side in (-1, 1)
        )

    def covers(self, x: float, y: float) -> bool:
        """Is this point, in tiles, on its asphalt?"""
        return any(to_segment(x, y, *a, *b) <= self.width / 2 for a, b in zip(self.line, self.line[1:], strict=False))


class RoadWorks:
    """Mixed into ``MapCanvas``; uses its layers, rng and masks."""

    road_segs: list[RoadSeg]
    curves: list[Curve]
    stone: str
    road_mask: set[Cell]
    painted_cells: set[Cell]
    paved: set[Cell]
    reserved: set[Cell]
    footprints: list[tuple[int, int, int, int]]
    #: ``(orient, c, at)``: a zebra across the segment ``(orient, c)`` at
    #: column (h-road) or row (v-road) ``at``.
    mid_crosswalks: list[tuple[str, int, int]]
    #: Ground markings laid before the asphalt was: written once it is.
    markings: list[tuple[int, int, int]]

    def road_h(self, y: int, x0: int, x1: int, width: int = 3) -> None:
        self.road_segs.append(RoadSeg("h", x0, x1, y, width))
        self.road_mask |= {(x, yy) for x in range(x0, x1 + 1) for yy in range(y, y + width) if self.inb(x, yy)}

    def road_v(self, x: int, y0: int, y1: int, width: int = 3) -> None:
        self.road_segs.append(RoadSeg("v", y0, y1, x, width))
        self.road_mask |= {(xx, y) for y in range(y0, y1 + 1) for xx in range(x, x + width) if self.inb(xx, y)}

    def asphalt(self, x: int, y: int, w: int, h: int) -> None:
        """Asphalt that is no street: a car park, a bus bay, a driveway's
        mouth. No traffic runs on it and people walk across it."""
        self.road_mask |= {(xx, yy) for xx in range(x, x + w) for yy in range(y, y + h) if self.inb(xx, yy)}

    def pave(self, x: int, y: int, w: int, h: int) -> None:
        """A walk, a forecourt or a square, poured with the pavements."""
        self.paved |= {(xx, yy) for xx in range(x, x + w) for yy in range(y, y + h) if self.inb(xx, yy)}

    def on_street(self, x: int, y: int) -> bool:
        """Is this cell on a street that traffic uses?"""
        for seg in self.road_segs:
            along, across = (x, y) if seg.orient == "h" else (y, x)
            if seg.a0 <= along <= seg.a1 and seg.c <= across < seg.c + seg.width:
                return True
        return (x, y) in self.road_mask and any(c.covers(x + 0.5, y + 0.5) for c in self.curves)

    def crosswalk(self, orient: str, c: int, at: int) -> None:
        """A zebra in the middle of a block, where a row of shops or a civic
        walk earns one."""
        seg = next((s for s in self.road_segs if s.orient == orient and s.c == c), None)
        if seg is None:
            raise ValueError(f"no {orient}-road at {c} for a crosswalk")
        if not seg.a0 <= at <= seg.a1:
            raise ValueError(f"crosswalk at {at} is off the {orient}-road at {c} ({seg.a0}-{seg.a1})")
        self.mid_crosswalks.append((orient, c, at))

    def mark(self, name: str, x: int, y: int, flip: int = 0) -> None:
        """Paint one tile of road marking (``bay``, ``drain``, ``stall_w`` ...)
        on the asphalt, now or as soon as it is poured."""
        self.markings.append((x, y, K.cell(name) | flip))
        if self.roads_painted:
            self.flush_markings()

    def by_the_kerb(self, name: str, x: int, y: int) -> None:
        """``drain`` or ``bay`` on the road's edge row, turned to its kerb."""
        self.mark(name, x, y, 0 if (x, y + 1) not in self.road_mask else R.FLIP_V)

    def flush_markings(self) -> None:
        for x, y, g in self.markings:
            self.set("ground-detail", x, y, g)
        self.markings = []

    # -- painting ------------------------------------------------------------

    def paint_roads(self, sidewalks: bool = True, dashes: bool = True, crosswalks: bool = True) -> None:
        """Pour the network: a pavement round every street and lot, asphalt,
        centre lines, zebras."""
        road, done = self.road_mask, self.painted_cells
        walk: set[Cell] = set()
        if sidewalks:
            for x, y in road - done:
                walk |= {
                    p for dx in (-1, 0, 1) for dy in (-1, 0, 1)
                    if (p := (x + dx, y + dy)) not in road and p not in self.reserved and self.inb(*p)
                }
            walk |= self.paved - road
            self.blob("ground-detail", walk | self.indoors(), M.PAVEMENTS[self.stone], holes=False, only=walk - done)
        self.blob("ground-detail", road | self.indoors(), M.ASPHALT, holes=False, only=road - done)
        self._back_the_corners(walk)
        if dashes:
            self._centre_lines()
        if crosswalks:
            for _junction, side, band in self.crosswalk_bands():
                g = K.cell("zebra_h" if side in ("w", "e") else "zebra_v")
                for c in band:
                    self.set("ground-detail", *c, g)
        self.roads_painted = True
        self.flush_markings()
        self.lay_paths(self.path_cells)

    def indoors(self) -> set[Cell]:
        """The ground under buildings: a pavement or a path runs right up to
        a wall, without a kerb or a verge between them."""
        return {(xx, yy) for x, y, w, h in self.footprints for xx in range(x, x + w) for yy in range(y, y + h)}

    def _back_the_corners(self, walk: set[Cell]) -> None:
        """A rounded corner leaves a notch. Where it opens on pavement or
        asphalt, not on a lawn, the notch must show that instead of grass."""
        if not walk:
            return
        out = {"nw": (-1, -1), "ne": (1, -1), "sw": (-1, 1), "se": (1, 1)}
        stone = M.PAVEMENTS[self.stone]
        for cells, blob, other, backing in ((self.road_mask, M.ASPHALT, walk, stone), (walk, stone, self.road_mask, M.ASPHALT)):
            corner = {getattr(blob, name): step for name, step in out.items()}
            for x, y in cells:
                step = corner.get(self.get("ground-detail", x, y))
                if step and (x + step[0], y + step[1]) in other:
                    self.set("ground", x, y, self.rng.choice(backing.fill))

    def _centre_lines(self) -> None:
        junctions = self._junctions()
        for seg in self.road_segs:
            if seg.width < 3:
                continue
            even = seg.width % 2 == 0
            mid = seg.c + (seg.width - 1) // 2
            g = K.cell(f"dash_{'edge_' if even else ''}{seg.orient}")
            last = (self.w if seg.orient == "h" else self.h) - 1
            for a in range(seg.a0, seg.a1 + 1):
                if a % 3 != 1 or a in (0, last):  # the land beyond the map repeats the last tile
                    continue
                x, y = (a, mid) if seg.orient == "h" else (mid, a)
                if not any(jx0 - 1 <= x <= jx1 + 1 and jy0 - 1 <= y <= jy1 + 1 for jx0, jy0, jx1, jy1 in junctions):
                    self.set("ground-detail", x, y, g)

    # -- junctions -----------------------------------------------------------

    def _junctions(self) -> list[Junction]:
        """Every place an east-west and a north-south street meet: crossing,
        or one ending flush against the other's side. The rectangle is the
        north-south street's columns by the east-west street's rows. A pair
        that only touches corner to corner counts too, but has two arms and
        so never earns a crossing."""
        return [
            (v.c, h.c, v.c + v.width - 1, h.c + h.width - 1)
            for h in self.road_segs if h.orient == "h"
            for v in self.road_segs if v.orient == "v"
            and h.a0 <= v.c + v.width and v.c - 1 <= h.a1 and v.a0 <= h.c + h.width and h.c - 1 <= v.a1
        ]

    def crosswalk_bands(self) -> list[tuple[Junction, str, list[Cell]]]:
        """Every zebra: ``(junction, side, cells)``. ``side`` is the edge of
        the junction the band sits on (w / e bands cross the east-west
        street). A bend, where only two arms meet, gets none. A mid-block
        zebra is a junction one cell deep, listed for both approaches."""
        road = self.road_mask
        out: list[tuple[Junction, str, list[Cell]]] = []
        for jx0, jy0, jx1, jy1 in self._junctions():
            bands = {
                "w": [(jx0 - 1, y) for y in range(jy0, jy1 + 1)],
                "e": [(jx1 + 1, y) for y in range(jy0, jy1 + 1)],
                "n": [(x, jy0 - 1) for x in range(jx0, jx1 + 1)],
                "s": [(x, jy1 + 1) for x in range(jx0, jx1 + 1)],
            }
            live = {side: band for side, band in bands.items() if all(c in road for c in band)}
            if len(live) >= 3:
                out += [((jx0, jy0, jx1, jy1), side, live[side]) for side in ("w", "e", "n", "s") if side in live]
        for orient, c, at in self.mid_crosswalks:
            seg = next(s for s in self.road_segs if s.orient == orient and s.c == c)
            across = range(seg.c, seg.c + seg.width)
            if orient == "h":
                junction, cells, sides = (at, seg.c, at, seg.c + seg.width - 1), [(at, y) for y in across], ("w", "e")
            else:
                junction, cells, sides = (seg.c, at, seg.c + seg.width - 1, at), [(x, at) for x in across], ("n", "s")
            out += [(junction, side, cells) for side in sides]
        return out

    # -- rails ---------------------------------------------------------------

    def railway(self, y: int, x0: int, x1: int, crossings: set[int] | None = None, tracks: int = 1) -> None:
        """``tracks`` lines of track four rows apart, the first on rows ``y``
        to ``y + 2``, on a bed of ballast a row wider either side; they are let
        into the street at the ``crossings`` columns. Call it after
        ``paint_roads``."""
        last = y + 4 * tracks - 1
        for row in range(y - 1, last + 1, 4):
            for x in range(x0, x1 + 1):
                if (x, row) not in self.road_mask and self.inb(x, row):
                    self.set("ground-detail", x, row, K.cell("ballast", 1, 0 if row < y else 2 if row == last else 1))
        for k in range(tracks):
            for x in range(x0, x1 + 1):
                name = "track_crossing" if crossings and x in crossings else "track"
                for row in range(3):
                    self.set("ground-detail", x, y + 4 * k + row, K.cell(name, 0, row))
