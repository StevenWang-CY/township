"""The canvas a town is composed on.

Five tile layers, what a walker bumps into, and the points the scene brings
to life. Coordinates are tiles unless a name ends in ``_px``:

    ground          grass
    ground-detail   paths, pavement, asphalt, water, floors
    deco-below      what stands on the ground, drawn under people
    buildings-base  walls, doors, shop windows, drawn under people
    buildings-top   roofs, and the heads of tall things, drawn over people

``kit`` pieces are placed with ``dressing.place`` and the recipes in
``buildings``; this module only knows tiles.
"""

from __future__ import annotations

import hashlib
import random
from dataclasses import dataclass, field

from . import ground_page
from . import kit as K
from . import moderntiles as M
from . import tiles as R
from .roads import Curve, RoadSeg, RoadWorks
from .tiles import Blob, TileStamp
from .underfoot import FLAT as UNDERFOOT
from .underfoot import HARD, LAWN, PATH

T = 16
MAP_W, MAP_H = 75, 50
LAYER_NAMES = ("ground", "ground-detail", "deco-below", "buildings-base", "buildings-top")
Cell = tuple[int, int]


def stable_seed(label: str) -> int:
    """The same seed on every machine, whatever PYTHONHASHSEED says."""
    return int.from_bytes(hashlib.sha256(label.encode("utf-8")).digest()[:8], "big")


def broad(cells: set[Cell]) -> set[Cell]:
    """A mask without whatever is one cell wide: no shore fits round that."""
    blocks = [{(x + dx, y + dy) for dx in (0, 1) for dy in (0, 1)} for x, y in cells]
    return set().union(*(b for b in blocks if b <= cells))


@dataclass
class Landmark:
    name: str
    type: str
    x: int
    y: int
    w: int
    h: int
    raw: dict = field(default_factory=dict)


class MapCanvas(RoadWorks):
    """A town in progress: 75x50 tiles unless told otherwise (the overworld
    uses a canvas of its own size)."""

    def __init__(self, town_id: str, town: dict, seed: int = 7, w: int = MAP_W, h: int = MAP_H) -> None:
        self.town_id = town_id
        self.town = town
        self.w, self.h = w, h
        self.layers: dict[str, list[list[int]]] = {n: [[0] * w for _ in range(h)] for n in LAYER_NAMES}
        self.rng = random.Random(seed)
        #: Rectangles nobody can enter, in texels.
        self.collision: list[tuple[float, float, float, float]] = []
        self.anchors: list[dict] = []
        #: Which package the town belongs to, for its painted ground.
        self.scenario = ""
        #: What it paves with: ``slab``, ``brick`` or ``blue``.
        self.stone = "slab"
        self.road_segs: list[RoadSeg] = []
        #: Streets that bend, painted by the layout.
        self.curves: list[Curve] = []
        self.road_mask: set[Cell] = set()
        #: Cells of painted ground, which nothing repaints.
        self.painted_cells: set[Cell] = set()
        self.mid_crosswalks: list[tuple[str, int, int]] = []
        self.markings: list[tuple[int, int, int]] = []
        self.roads_painted = False
        self.paved: set[Cell] = set()
        #: Cells spoken for by a building, rails or water: no pavement, no props.
        self.reserved: set[Cell] = set()
        #: Dwellings, whose lawns carry the yard signs.
        self.homes: list[dict] = []
        #: Landmark name -> its building fronts (door and wall), in order.
        self.fronts: dict[str, list[dict]] = {}
        #: Places to stand that the layout asked for; ``spots.py`` checks
        #: them once everything is down.
        self.spot_requests: list[dict] = []
        #: Lanes and stop lines, filled by ``traffic.py``.
        self.traffic: list[dict] = []
        #: Footprints of buildings, for the shade at their feet.
        self.footprints: list[tuple[int, int, int, int]] = []
        #: Those that are one drawing with an outline of its own, and those
        #: whose windows are open to the sky.
        self.shaped: set[tuple[int, int, int, int]] = set()
        self.ruins: set[tuple[int, int, int, int]] = set()
        #: Every cell of path so far; they are drawn as one, so that they join.
        self.path_cells: set[Cell] = set()
        #: Where two people talk: (landmark, middle column, row).
        self.talks: list[tuple[str, float, int]] = []
        #: Where the fire is lit on results night, if the layout cares.
        self.fire: Cell | None = None
        #: Where a landmark's name hangs, in tiles, if not over its door.
        self.names: dict[str, tuple[float, float]] = {}
        #: Filled by the passes in ``spots.py`` and ``terrain.py``.
        self.spot_cells: set[Cell] = set()
        self.exit_gaps: set[Cell] = set()
        self.landmarks: dict[str, Landmark] = {
            lm["name"]: Landmark(
                lm["name"], lm.get("type", "building"), round(lm["x"] / T), round(lm["y"] / T),
                max(1, round(lm["width"] / T)), max(1, round(lm["height"] / T)), lm,
            )
            for lm in town.get("landmarks", [])
        }

    # -- tiles ---------------------------------------------------------------

    def inb(self, x: int, y: int) -> bool:
        return 0 <= x < self.w and 0 <= y < self.h

    def set(self, layer: str, x: int, y: int, g: int) -> None:
        if self.inb(x, y):
            self.layers[layer][y][x] = g

    def get(self, layer: str, x: int, y: int) -> int:
        return self.layers[layer][y][x] if self.inb(x, y) else -1

    def fill(self, layer: str, x: int, y: int, w: int, h: int, choices) -> None:
        choices = list(choices)
        for yy in range(y, y + h):
            for xx in range(x, x + w):
                self.set(layer, xx, yy, self.rng.choice(choices))

    def stamp(self, layer: str, s: TileStamp, x: int, y: int) -> None:
        for r, c, g in s.cells():
            self.set(layer, x + c, y + r, g)

    def over(self, name: str, x: int, y: int, rows: range | None = None) -> None:
        """Lay a piece on the roof layer. A cell holds one tile, so whatever
        roof was there moves down a layer and shows through its gaps."""
        for r, c, g in K.STAMPS[name].cells():
            if rows is not None and r not in rows:
                continue
            under = self.get("buildings-top", x + c, y + r)
            if under > 0 and self.get("buildings-base", x + c, y + r) == 0:
                self.set("buildings-base", x + c, y + r, under)
            self.set("buildings-top", x + c, y + r, g)

    def panel(self, layer: str, name: str, x: int, y: int, w: int, h: int) -> None:
        """Stretch a set (``deck``, ``platform``, ``pavers``, ``soil``,
        ``wheat``, ``chalk``, ``bridge``) to size: its rims stay, its middle
        repeats."""
        gids = K.STAMPS[name].gids
        for r in range(h):
            for c in range(w):
                col = 0 if c == 0 else len(gids[0]) - 1 if c == w - 1 else 1
                # a set of four rows (the bridge) repeats its second only
                row = 0 if r == 0 else max(1, len(gids) - (h - r))
                if gids[row][col]:
                    self.set(layer, x + c, y + r, gids[row][col])

    def painted(self, name: str, layer: str = "ground-detail") -> None:
        """Lay one of the town's painted grounds (``painted.py``) where it
        was painted. Its asphalt is street, its stone is pavement, and nobody
        enters its water or its walls."""
        ground = ground_page.INDEX["ground"][f"{self.scenario.replace('-', '_')}/{self.town_id.replace('-', '_')}/{name}"]
        x0, y0, w, _ = ground["at"]
        for i, g in enumerate(ground["gids"]):
            c, kind = (x0 + i % w, y0 + i // w), ground["kinds"][i]
            if not g or not self.inb(*c):
                continue
            self.set(layer, *c, g)
            self.painted_cells.add(c)
            if kind in "rx":
                self.road_mask.add(c)
                self.paved.discard(c)
            elif kind == "s":
                self.paved.add(c)
            elif kind in "wf":
                self.reserved.add(c)
        for x, y, ww, hh in ground["solid"]:
            self.collide_px(x, y, ww, hh)

    # -- autotiling ----------------------------------------------------------

    def blob(
        self, layer: str, cells: set[Cell], b: Blob, holes: bool = True, fringe: bool = False, only: set[Cell] | None = None,
    ) -> None:
        """Paint an organic patch: fill, edges and rounded corners inside
        the mask, fillets just outside its bends (``holes``), and with
        ``fringe`` a feathering one cell beyond each edge. ``only`` paints
        some of the mask and lets the rest shape its edges. A patch that
        reaches the edge of the map runs on past it."""
        rng = self.rng

        def ends(x: int, y: int) -> bool:
            return (x, y) not in cells and self.inb(x, y)

        for x, y in sorted(cells if only is None else only):
            n, s, w, e = ends(x, y - 1), ends(x, y + 1), ends(x - 1, y), ends(x + 1, y)
            if b.thin and ((n and s) or (w and e)):
                self.set(layer, x, y, b.thin["n" * n + "s" * s + "w" * w + "e" * e])
                continue
            corner = (n and w and b.nw) or (n and e and b.ne) or (s and w and b.sw) or (s and e and b.se)
            edge = (n and b.n) or (s and b.s) or (w and b.w) or (e and b.e)
            bend = [] if edge else [g for c, g in b.inner.items() if ends(x + (1 if "e" in c else -1), y + (1 if "s" in c else -1))]
            self.set(layer, x, y, corner or rng.choice(edge or bend or b.fill))
        if holes and b.hole_nw:
            self._fillets(layer, cells, b)
        if fringe:
            for x, y in cells:
                for dx, dy, opts in ((0, -1, b.fringe_n), (0, 1, b.fringe_s), (-1, 0, b.fringe_w), (1, 0, b.fringe_e)):
                    p = (x + dx, y + dy)
                    if opts and p not in cells and p not in self.reserved and self.get(layer, *p) == 0:
                        self.set(layer, *p, rng.choice(opts))

    def _fillets(self, layer: str, cells: set[Cell], b: Blob) -> None:
        around = {(x + dx, y + dy) for x, y in cells for dx in (-1, 0, 1) for dy in (-1, 0, 1)}
        for x, y in sorted(around - cells):
            options = [
                hole
                for hole, dx, dy in ((b.hole_nw, -1, -1), (b.hole_ne, 1, -1), (b.hole_sw, -1, 1), (b.hole_se, 1, 1))
                if (x, y + dy) in cells and (x + dx, y) in cells and (x + dx, y + dy) in cells
            ]
            if len(options) == 1 and self.get(layer, x, y) == 0:
                self.set(layer, x, y, options[0])

    def blob_rect(self, layer: str, x: int, y: int, w: int, h: int, b: Blob, holes: bool = True, fringe: bool = False) -> None:
        self.blob(layer, {(xx, yy) for xx in range(x, x + w) for yy in range(y, y + h) if self.inb(xx, yy)}, b, holes, fringe)

    # -- ground --------------------------------------------------------------

    def base_grass(self) -> None:
        self.fill("ground", 0, 0, self.w, self.h, R.GRASS.fill)

    def meadow(self, x: int, y: int, w: int, h: int) -> None:
        """A patch of longer, lighter grass with a ragged edge."""
        cells = {
            (xx, yy) for yy in range(y, y + h) for xx in range(x, x + w)
            if min(xx - x, x + w - 1 - xx, yy - y, y + h - 1 - yy) >= 1 or self.rng.random() < 0.55
        }
        self.blob("ground-detail", cells, M.MEADOW, holes=False)

    def path(self, cells: set[Cell]) -> None:
        """A path of earth and gravel. All the paths of a town are one: they
        join each other, and run flush into any pavement or wall they meet.
        Laid before the streets are, it waits for them."""
        self.path_cells |= cells
        if self.roads_painted:
            self.lay_paths(cells)

    def lay_paths(self, fresh: set[Cell]) -> None:
        near = {(x + dx, y + dy) for x, y in self.path_cells for dx in (-1, 0, 1) for dy in (-1, 0, 1)}
        solid = {c for c in near if self.get("ground-detail", *c) in HARD} | (near & self.indoors())
        self.path_cells -= self.road_mask
        laid = {c for c in self.path_cells if self.inb(*c) and (c in fresh or self.get("ground-detail", *c) in PATH)}
        self.blob("ground-detail", self.path_cells | solid, M.PATH, holes=False, only=laid - solid)

    def path_rect(self, x: int, y: int, w: int, h: int) -> None:
        self.path({(xx, yy) for xx in range(x, x + w) for yy in range(y, y + h)})

    def water(self, cells: set[Cell], swim: set[Cell] = frozenset()) -> None:  # type: ignore[assignment]
        """Flood ``cells``: nobody walks there, except on ``swim`` (a dock, a
        bridge's roadway)."""
        cells = broad(cells) or cells
        self.blob("ground-detail", cells, M.WATER)
        self.reserved |= cells - swim
        for y in {y for _, y in cells}:
            start = None
            for x in range(min(x for x, yy in cells if yy == y), max(x for x, yy in cells if yy == y) + 2):
                wet = (x, y) in cells and (x, y) not in swim
                if wet and start is None:
                    start = x
                elif not wet and start is not None:
                    self.collide(start, y, x - start, 1)
                    start = None

    def pond(self, x: int, y: int, w: int, h: int) -> None:
        """A round pond, with a duck's worth of shimmer."""
        def inside(xx: int, yy: int) -> bool:  # a small one is round enough at its corners
            return min(w, h) < 6 or ((xx + 0.5 - x - w / 2) / (w / 2)) ** 2 + ((yy + 0.5 - y - h / 2) / (h / 2)) ** 2 <= 1.05

        cells = {(xx, yy) for xx in range(x, x + w) for yy in range(y, y + h) if inside(xx, yy)}
        self.water(cells)
        self.anchor("water-foam", x + w / 2 - 0.5, y + h / 2 - 0.5)

    def flowers(self, x: int, y: int, n: int = 5, spread: int = 3) -> None:
        """A drift of wild flowers on open grass."""
        for _ in range(n):
            fx, fy = x + self.rng.randint(-spread, spread), y + self.rng.randint(-spread, spread)
            if (
                self.get("deco-below", fx, fy) == 0 and self.get("ground-detail", fx, fy) == 0
                and (fx, fy) not in self.reserved and (fx, fy) not in self.paved and (fx, fy) not in self.road_mask
            ):
                self.set("deco-below", fx, fy, K.cell(self.rng.choice(("flowers_a", "flowers_b", "flowers_c"))))

    def reserve(self, x: int, y: int, w: int, h: int) -> None:
        self.reserved |= {(xx, yy) for yy in range(y, y + h) for xx in range(x, x + w)}

    # -- what blocks, and what comes alive -----------------------------------

    def collide(self, x: float, y: float, w: float, h: float) -> None:
        """A rectangle nobody can enter, in tiles."""
        self.collision.append((x * T, y * T, w * T, h * T))

    def collide_px(self, x: float, y: float, w: float, h: float) -> None:
        self.collision.append((x, y, w, h))

    def collided(self, px: float, py: float) -> bool:
        return any(rx <= px < rx + rw and ry <= py < ry + rh for rx, ry, rw, rh in self.collision)

    def anchor_px(self, kind: str, px: float, py: float, name: str = "", **props) -> None:
        """A point for the scene: the foot of whatever stands there."""
        self.anchors.append({"name": name, "x": px, "y": py, "props": {"kind": kind, **props}})

    def anchor(self, kind: str, x: float, y: float, name: str = "", **props) -> None:
        """The same, at the bottom centre of tile (x, y)."""
        self.anchor_px(kind, (x + 0.5) * T, (y + 1.0) * T, name, **props)

    def tree(self, x: float, y: float, stamp: str = "maple") -> None:
        """A tree with its foot at the bottom centre of tile (x, y), unless
        something is already growing, parked or driving there."""
        if not self.placeable(int(x), int(y), off_asphalt=True):
            print(f"  ! {self.town_id}: no room for {stamp} at ({x}, {y})")
            return
        piece = K.PIECES[stamp]
        self.anchor("tree", x, y, stamp=stamp)
        sx, sy, sw, sh = piece.solid
        self.collide_px((x + 0.5) * T - piece.art.w / 2 + sx, (y + 1) * T - piece.art.h + sy, sw, sh)

    def lamp(self, x: int, y: int) -> None:
        self.anchor("lamp", x, y)
        self.collide(x + 0.3, y + 0.5, 0.4, 0.5)

    def spot(self, role: str, x: float, y: float, facing: str, landmark: str = "", **props) -> None:
        """Ask for a place to stand on tile (x, y). An empty landmark means
        the nearest one. ``spots.py`` has the last word."""
        self.spot_requests.append({"role": role, "x": x, "y": y, "facing": facing, "landmark": landmark, **props})

    def talk(self, landmark: str, x: float, y: int) -> None:
        """A good place for a conversation: two people either side of tile
        (x, y), chosen for what is behind them. The camera comes close here,
        so look at it at four times its size. ``x`` may be a half."""
        self.talks.append((landmark, x, y))

    def seat(self, role: str, px: float, py: float, facing: str, landmark: str = "") -> None:
        """Ask for an exact place, in texels: a seat, a side of a counter."""
        self.spot_requests.append({"role": role, "px": px, "py": py, "facing": facing, "landmark": landmark})

    def front(
        self, landmark: str | None, x: int, y: int, w: int, h: int, door_x: int, door_y: int, wall_row: int, door_w: int = 2, hang: Cell | None = None,
    ) -> None:
        """Remember where a building faces the street: its door's left
        column and bottom row, and the first row of its wall. Banners, the
        polling station and the doorstep crowd are placed from this;
        ``hang`` names the two columns for banners if not beside the door."""
        if landmark:
            self.fronts.setdefault(landmark, []).append(
                {"x": x, "y": y, "w": w, "h": h, "door_x": door_x, "door_y": door_y, "door_w": door_w, "wall_row": wall_row, "hang": hang}
            )

    # -- who may stand or be put where ---------------------------------------

    def bare(self, x: int, y: int) -> bool:
        """Nothing stands on this cell, though something flat may lie there."""
        deco = self.get("deco-below", x, y)
        return (deco == 0 or deco in UNDERFOOT) and self.get("buildings-base", x, y) == 0 and self.get("buildings-top", x, y) == 0

    def cell_free(self, x: int, y: int) -> bool:
        """Can someone stand here? Any ground will do but a street."""
        return (
            self.inb(x, y) and (x, y) not in self.reserved and not self.on_street(x, y)
            and not self.collided((x + 0.5) * T, (y + 0.5) * T) and self.bare(x, y)
        )

    def is_lawn(self, x: int, y: int) -> bool:
        """Open grass with nothing on it."""
        return (
            self.inb(x, y) and (x, y) not in self.road_mask and (x, y) not in self.paved and self.bare(x, y)
            and (self.get("ground-detail", x, y) == 0 or self.get("ground-detail", x, y) in LAWN)
        )

    def apron_cells(self) -> set[Cell]:
        """The cells under every door, where people come and go."""
        return {
            (dx, f["door_y"] + 1)
            for fronts in self.fronts.values() for f in fronts for dx in range(f["door_x"] - 2, f["door_x"] + f["door_w"] + 2)
        }

    def doorsteps(self) -> set[Cell]:
        """The cells nothing may block: right under a door, and every place
        the layout has asked for."""
        cells = {(dx, f["door_y"] + 1) for fronts in self.fronts.values() for f in fronts for dx in range(f["door_x"], f["door_x"] + f["door_w"])}
        cells |= {(h["door_x"] + i, h["y"] + h["h"]) for h in self.homes for i in (0, 1)}
        for req in self.spot_requests:
            px, py = (req["px"], req["py"]) if "px" in req else (req["x"] * T, req["y"] * T)
            cells.add((int(px // T), int(py // T)))
        return cells

    def promised(self) -> set[Cell]:
        """The same with the pavement either side of each door. Whatever is
        strewn about at random keeps off all of it."""
        return self.apron_cells() | self.doorsteps()

    def placeable(self, x: int, y: int, keep: set[Cell] | None = None, off_asphalt: bool = False) -> bool:
        """May a new prop stand on this cell? ``keep`` lists cells to leave
        alone; ``off_asphalt`` keeps it out of car parks too."""
        return self.cell_free(x, y) and not (keep and (x, y) in keep) and not (off_asphalt and (x, y) in self.road_mask)
