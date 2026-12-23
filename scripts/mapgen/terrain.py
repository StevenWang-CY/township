"""Passes over a finished layout: the shade at the foot of its walls, the
darker lawn under its trees, the short cuts people have worn, and the woods
that close the map.

A layout calls ``edge_ring``, ``ground_shade`` and ``ground_wear`` last, in
that order. ``wall_shade`` runs by itself once the places to stand are known.
"""

from __future__ import annotations

from . import kit as K
from . import moderntiles as M
from .canvas import Cell, MapCanvas, T
from .dressing import place, road_sign
from .underfoot import DARK_GRASS, LAWN, PAVED, WATER

# -- shade ----------------------------------------------------------------------------


def wall_shade(m: MapCanvas) -> None:
    """The strip of shade a building keeps along its south wall and down its
    east side. It is light enough to stand in, so it runs unbroken past
    doors and doorsteps; it only makes way for things already there."""

    def open_ground(c: Cell) -> bool:
        return (
            m.inb(*c) and not m.on_street(*c) and m.get("deco-below", *c) == 0 and m.get("buildings-base", *c) == 0
            and m.get("ground-detail", *c) not in WATER
        )

    south = {(xx, y + h) for x, y, w, h in m.footprints for xx in range(x, x + w)}
    east = {(x + w, yy): yy == y for x, y, w, h in m.footprints for yy in range(y, y + h)}
    corner = {(x + w, y + h) for x, y, w, h in m.footprints} - south
    for c in sorted(south):
        if open_ground(c):
            starts = (c[0] - 1, c[1]) not in south
            m.set("deco-below", *c, K.cell("shade_south_start" if starts else "shade_south"))
    for c in sorted(corner):
        if open_ground(c):
            m.set("deco-below", *c, K.cell("shade_corner"))
    for c, top in sorted(east.items()):
        if c not in south and c not in corner and open_ground(c):
            m.set("deco-below", *c, K.cell("shade_east_start" if top else "shade_east"))


def shade_lawn(m: MapCanvas, cells: set[Cell]) -> None:
    """Paint the darker lawn over the open grass among ``cells``. Patches
    already there join in, so shade pools instead of overlapping. None falls
    on the outermost tiles: those are the land beyond the map as well."""
    keep = {
        (x, y) for x, y in cells
        if 0 < x < m.w - 1 and 0 < y < m.h - 1 and (x, y) not in m.road_mask and (x, y) not in m.paved
        and (m.get("ground-detail", x, y) == 0 or m.get("ground-detail", x, y) in LAWN)
    }
    if not keep:
        return
    dark = {(x, y) for y in range(m.h) for x in range(m.w) if m.layers["ground-detail"][y][x] in DARK_GRASS}
    m.blob("ground-detail", keep | dark, M.GRASS_DARK)


def tree_cells(m: MapCanvas) -> list[Cell]:
    """The cell each trunk stands in."""
    return [(int(a["x"] // T), int(a["y"] // T) - 1) for a in m.anchors if a["props"].get("kind") == "tree"]


def ground_shade(m: MapCanvas) -> None:
    """Shade under every clump of three trees, clover in the parks, a few
    fallen leaves in the shade."""
    m.flush_markings()
    trees = tree_cells(m)
    shade: set[Cell] = set()
    for i, (tx, ty) in enumerate(trees):
        if sum(1 for j, (ox, oy) in enumerate(trees) if j != i and abs(ox - tx) <= 3 and abs(oy - ty) <= 3) >= 2:
            shade |= {(tx + dx, ty + dy) for dx in (-1, 0, 1) for dy in (-1, 0, 1)}
    shade_lawn(m, shade)

    keep = m.promised()
    for lm in m.landmarks.values():
        if lm.type == "park":
            for y in range(lm.y, lm.y + lm.h):
                for x in range(lm.x, lm.x + lm.w):
                    if m.rng.random() < 0.06 and m.is_lawn(x, y) and m.placeable(x, y, keep) and m.get("deco-below", x, y) == 0:
                        m.set("deco-below", x, y, m.rng.choice(M.CLOVER))
    for y in range(m.h):
        for x in range(m.w):
            if m.get("ground-detail", x, y) in DARK_GRASS and m.rng.random() < 0.04:
                if m.placeable(x, y, keep) and m.get("deco-below", x, y) == 0:
                    m.set("deco-below", x, y, m.rng.choice(M.LITTER))


# -- wear -----------------------------------------------------------------------------


def _walk(a: Cell, b: Cell) -> list[Cell]:
    """Cells from ``a`` to ``b`` in single steps, keeping to the straight
    line between them, so each touches the next by an edge."""
    (x0, y0), (x1, y1) = a, b
    dx, dy = abs(x1 - x0), abs(y1 - y0)
    sx, sy = (1 if x1 >= x0 else -1), (1 if y1 >= y0 else -1)
    x, y = x0, y0
    cells = [(x, y)]
    for i in range(dx + dy):
        t = (i + 1) / (dx + dy)
        ix, iy = x0 + sx * dx * t, y0 + sy * dy * t
        step_x = abs(x + sx - ix) + abs(y - iy) <= abs(x - ix) + abs(y + sy - iy)
        if (step_x and x != x1) or y == y1:
            x += sx
        else:
            y += sy
        cells.append((x, y))
    return cells


def _grassy(m: MapCanvas, c: Cell) -> bool:
    return m.is_lawn(*c) and c not in m.reserved


def desire_path(m: MapCanvas, a: Cell, b: Cell) -> bool:
    """A line trodden into the grass from ``a`` to ``b``. If anything stands
    in the way nobody has walked there, and nothing is drawn."""
    walk = _walk(a, b)
    worn = {c for c in walk if _grassy(m, c) and m.get("deco-below", *c) == 0}
    if any(c not in worn and m.get("ground-detail", *c) not in PAVED for c in walk):
        return False
    if worn:
        m.path(worn)
    return bool(worn)


def _nearest_pavement(m: MapCanvas, start: Cell, limit: int) -> tuple[Cell, int] | None:
    seen, frontier = {start}, [start]
    for d in range(1, limit + 1):
        nxt: list[Cell] = []
        for x, y in frontier:
            for c in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
                if c in seen or not m.inb(*c):
                    continue
                seen.add(c)
                if m.get("ground-detail", *c) in PAVED and c not in m.road_mask:
                    return c, d
                if _grassy(m, c) and not m.collided((c[0] + 0.5) * T, (c[1] + 0.5) * T):
                    nxt.append(c)
        frontier = nxt
    return None


def ground_wear(m: MapCanvas) -> None:
    """Short cuts: from a house's step to the nearest pavement if a few
    cells of grass lie between, and corner to corner across each park."""
    m.flush_markings()
    for home in m.homes:
        start = (home["door_x"], home["y"] + home["h"])
        if _grassy(m, start) and not m.on_street(*start):
            hit = _nearest_pavement(m, start, 6)
            if hit and hit[1] >= 2:
                desire_path(m, start, hit[0])
    for lm in m.landmarks.values():
        if lm.type != "park":
            continue
        rim = [
            (x, y)
            for y in range(lm.y - 1, lm.y + lm.h + 1) for x in range(lm.x - 1, lm.x + lm.w + 1)
            if (x in (lm.x - 1, lm.x + lm.w) or y in (lm.y - 1, lm.y + lm.h))
            and m.get("ground-detail", x, y) in PAVED and (x, y) not in m.road_mask
        ]
        if len(rim) >= 2:
            pairs = ((p, q) for i, p in enumerate(rim) for q in rim[i + 1 :])
            desire_path(m, *max(pairs, key=lambda pq: (pq[0][0] - pq[1][0]) ** 2 + (pq[0][1] - pq[1][1]) ** 2))


# -- the woods round the map ----------------------------------------------------------

RING = 2
#: What grows at the edge of a town in the country; a tall tree is only
#: planted where its crown hides nothing.
TALL = ("oak", "elm", "spruce", "maple", "birch", "spruce")
LOW = ("spruce_small", "spruce_small", "shrub", "shrub", "sapling", "dogwood")


def edge_road_runs(m: MapCanvas, side: str) -> list[tuple[int, int]]:
    """Runs ``(start, width)`` of asphalt that reach a map edge."""
    if side in ("w", "e"):
        line = [(0 if side == "w" else m.w - 1, a) for a in range(m.h)]
    else:
        line = [(a, 0 if side == "n" else m.h - 1) for a in range(m.w)]
    runs: list[tuple[int, int]] = []
    for i, c in enumerate(line):
        if c in m.road_mask:
            if runs and sum(runs[-1]) == i:
                runs[-1] = (runs[-1][0], runs[-1][1] + 1)
            else:
                runs.append((i, 1))
    return runs


def exit_gap(m: MapCanvas, side: str, c: int) -> tuple[int, set[Cell]]:
    """A declared exit's road width, and the cells the woods leave open for
    it: the road and one cell of pavement either side."""
    width = dict(edge_road_runs(m, side)).get(c)
    if width is None:
        raise ValueError(f"declared exit {side}:{c} has no road leaving the map there")
    along = range(c - 1, c + width + 1)
    gap = {
        "w": {(b, a) for b in range(RING) for a in along}, "e": {(m.w - 1 - b, a) for b in range(RING) for a in along},
        "n": {(a, b) for b in range(RING) for a in along}, "s": {(a, m.h - 1 - b) for b in range(RING) for a in along},
    }[side]
    return width, {g for g in gap if m.inb(*g)}


def _sign_spots(m: MapCanvas, side: str, c: int, width: int) -> list[Cell]:
    """Where an exit's sign may stand, best first: just inside the woods on
    the outbound driver's right, then the other side, then further in."""
    out: list[Cell] = []
    for beyond in (1, 0, 2, -1):  # clear of the pavement, on it, well back, over it
        for depth in (*range(RING, RING + 4), 1, 0):
            right, left = c + width + beyond, c - 1 - beyond
            if side in ("w", "e"):
                x = depth if side == "w" else m.w - 2 - depth
                out += [(x, left), (x, right + 2)] if side == "w" else [(x, right + 2), (x, left)]
            else:
                y = depth + 2 if side == "n" else m.h - 1 - depth
                out += [(right, y), (left - 1, y)] if side == "n" else [(left - 1, y), (right, y)]
    return out


def _behind_a_tree(m: MapCanvas, c: Cell) -> bool:
    """Would a crown in front hide the board of a sign with its feet on ``c``?"""
    x0, y1 = c[0] * T, (c[1] + 1) * T
    for a in m.anchors:
        if a["props"].get("kind") == "tree" and a["y"] > y1:
            art = K.PIECES[a["props"]["stamp"]].art
            if abs(a["x"] - (x0 + T)) < art.w / 2 + T and a["y"] - art.h < y1 - T:
                return True
    return False


def edge_ring(m: MapCanvas, exits: list[tuple[str, int, str]], tall: tuple[str, ...] = TALL, low: tuple[str, ...] = LOW, every: int = 3) -> None:
    """Close the map with woods, two cells deep, open where roads leave.
    ``tall`` and ``low`` are what grows there and ``every`` how many cells go
    to each: a thick wood round a village, a few street trees round a city.

    ``exits`` names every road that does: ``(side, c, text)`` with ``side``
    n / s / e / w, ``c`` the road's first row or column, and where it goes.
    Each gets a sign. An exit without a road, or a road without an exit, is
    an error."""
    keep = m.promised()
    declared: dict[str, set[int]] = {side: set() for side in "nsew"}
    signs = []
    for side, c, text in exits:
        width, gap = exit_gap(m, side, c)
        m.exit_gaps |= gap
        declared[side].add(c)
        signs.append((side, c, width, text))
    for side in declared:
        for start, _ in edge_road_runs(m, side):
            if start not in declared[side]:
                raise ValueError(f"road leaves the map at {side}:{start} but no EXITS entry names it")
    up = {a["props"]["text"] for a in m.anchors if a["props"]["kind"] == "roadsign"}
    for side, c, width, text in signs:
        if text in up:  # the layout has found it a better place
            continue
        spots = sorted(_sign_spots(m, side, c, width), key=lambda s: _behind_a_tree(m, s))
        if not any(road_sign(m, x, y, text) for x, y in spots):
            print(f"  ! no room for the {side}:{c} exit sign ({text!r})")

    def crown_ok(x: int, y: int, name: str) -> bool:
        """Planted here, does its crown leave everything in view?"""
        w, h = K.PIECES[name].size
        x0 = x - w // 2
        for yy in range(max(0, y - h + 1), min(m.h, y + 1)):
            for xx in range(max(0, x0), min(m.w, x0 + w)):
                c = (xx, yy)
                if c in m.exit_gaps or c in m.road_mask or c in m.reserved or c in keep or not m.bare(xx, yy):
                    return False
        return True

    trunks = tree_cells(m)

    def plant(x: int, y: int) -> None:
        if not (m.inb(x, y) and (x, y) not in m.exit_gaps and m.placeable(x, y, keep, off_asphalt=True) and _grassy(m, (x, y))):
            return
        if any(abs(tx - x) <= 1 and abs(ty - y) <= 1 for tx, ty in trunks):
            return
        big = m.rng.choice(tall)
        roomy = not any(abs(tx - x) <= 2 and abs(ty - y) <= 1 for tx, ty in trunks)
        if roomy and crown_ok(x, y, big):
            m.tree(x, y, big)
        else:
            small = m.rng.choice(low)
            if K.PIECES[small].kind != "tree":
                place(m, small, x, y, quiet=True)
                return
            m.tree(x, y, small)
        trunks.append((x, y))

    # two staggered lines, so the edge is a wood and not a hedge
    for x in range(0, m.w, every):
        plant(x + m.rng.randrange(2), 1)
        plant(x + 1 + m.rng.randrange(2), m.h - 1)
    for y in range(3, m.h - 2, every - 1):
        plant(m.rng.randrange(2), y)
        plant(m.w - 1 - m.rng.randrange(2), y)
