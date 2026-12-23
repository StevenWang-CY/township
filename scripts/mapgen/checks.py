"""What a finished town must not have in it.

Each of these was on screen once. ``inspect(m)`` returns a line for every
fault, the build prints them, and ``tests/test_mapgen_checks.py`` allows a
shipped town none:

* a hole in a wall with the lawn showing through it;
* a plant growing out of a wall;
* a lamp, a tree or a bin with its foot in the road;
* a person standing where a lamp, a sign, a leaf or a roof hides their face;
* a person standing in the only way past;
* two yard signs on one lawn's corner;
* the end of something on the outermost tiles, which the scene lays over and
  over to carry the land on past the map;
* a door, a spot or a way out that the pavement does not reach.
"""

from __future__ import annotations

import math

from . import kit as K
from .canvas import MapCanvas, T
from .civics import SIGNS_APART
from .cover import Cover, tile_rows
from .dressing import STANDING
from .ground_page import kind_of
from .nav import Nav, ways_out
from .tiles import GID_MASK

PLANTS = {p.name for p in K.FAMILIES["plants"].PIECES if p.kind == "prop"} | {p.name for p in K.FAMILIES["trees"].PIECES}
#: How much of a wall tile may be empty: its bevelled corners.
SLIVER = 40
#: Texels of sixteen that may step where a tile meets itself.
RAGGED = 3


def _texels(m: MapCanvas, x: int, y: int, w: int, h: int) -> list[int]:
    """A building as rows of bits, walls and roof together."""
    out = [0] * (h * T)
    for cy in range(h):
        for cx in range(w):
            for layer in ("buildings-base", "buildings-top"):
                g = m.get(layer, x + cx, y + cy)
                if g > 0 and g & GID_MASK not in STANDING:
                    for i, bits in enumerate(tile_rows(g)):
                        out[cy * T + i] |= bits << cx * T
    return out


def _enclosed(rows: list[int], w: int) -> int:
    """Empty texels the open air does not reach from the top or the sides."""
    full = (1 << w) - 1
    air = [0] * len(rows)
    changed = True
    while changed:
        changed = False
        for order in (range(len(rows)), range(len(rows) - 1, -1, -1)):
            for i in order:
                gaps = ~rows[i] & full
                start = air[i] | (1 | 1 << (w - 1)) & gaps | (gaps if i == 0 else air[i - 1] & gaps) | (air[i + 1] & gaps if i + 1 < len(rows) else 0)
                spread = start
                while True:
                    wider = (spread | spread << 1 | spread >> 1) & gaps
                    if wider == spread:
                        break
                    spread = wider
                if spread != air[i]:
                    air[i] = spread
                    changed = True
    return sum((~r & full & ~a).bit_count() for r, a in zip(rows, air, strict=True))


def _walls(m: MapCanvas) -> list[str]:
    """Every tile of a building is wall, roof, or both, all the way across.
    One that comes in a single piece has an outline of its own, and must only
    have no hole inside it. Ruins (``m.ruins``) may."""
    out = []
    for box in m.footprints:
        x, y, w, h = box
        if box in m.ruins:
            continue
        rows = _texels(m, *box)
        if box in m.shaped:
            gap = _enclosed(rows, w * T)
            if gap:
                out.append(f"a hole of {gap} texels in the building at ({x}, {y})")
            continue
        for cy in range(h):
            for cx in range(w):
                if not m.inb(x + cx, y + cy):
                    continue
                gap = T * T - sum((r >> cx * T & 0xFFFF).bit_count() for r in rows[cy * T:cy * T + T])
                if gap > SLIVER:
                    out.append(f"a hole in the wall at ({x + cx}, {y + cy}), {gap} texels wide")
    return out


def _plants(m: MapCanvas) -> list[str]:
    out = []
    for a in m.anchors:
        name = a["props"].get("stamp", "")
        if name in PLANTS:
            foot = float(a["props"].get("foot", a["y"])) - 2
            if any(x * T <= a["x"] < (x + w) * T and y * T <= foot < (y + h) * T for x, y, w, h in m.footprints):
                out.append(f"{name} grows out of a wall at ({a['x']:.0f}, {a['y']:.0f})")
    return out


def _in_the_road(m: MapCanvas) -> list[str]:
    """Whatever a driver would hit. A cell that is mostly pavement may have
    the edge of a bending street in its corner, so this goes by the texel."""
    out = []
    for a in m.anchors:
        kind, name = a["props"]["kind"], a["props"].get("stamp", "")
        if kind not in ("lamp", "tree", "prop") or (kind == "prop" and K.PIECES[name].kind == "vehicle"):
            continue
        x, y = a["x"] / T, (float(a["props"].get("foot", a["y"])) - 2) / T
        straight = any(
            seg.a0 <= along < seg.a1 + 1 and seg.c <= across < seg.c + seg.width
            for seg in m.road_segs for along, across in (((x, y) if seg.orient == "h" else (y, x)),)
        )
        if straight or any(street.covers(x, y) for street in m.curves):
            out.append(f"{name or kind} stands in the road at ({x:.1f}, {y:.1f})")
    return out


def _people(m: MapCanvas, nav: Nav, cover: Cover) -> list[str]:
    out = []
    for a in m.anchors:
        if a["props"]["kind"] != "spot":
            continue
        where = f"{a['name']} {a['props']['role']} spot at ({a['x']:.0f}, {a['y']:.0f})"
        hidden = cover.hidden(a["x"], a["y"])
        if hidden:
            out.append(f"{hidden} hides whoever is at the {where}")
        if a["props"]["role"] not in ("bench", "table", "stall") and nav.in_the_way(a["x"], a["y"]):
            out.append(f"nobody gets past the {where}")
    return out


def _signs(m: MapCanvas) -> list[str]:
    at = [(a["x"] / T, a["y"] / T) for a in m.anchors if a["props"]["kind"] == "yardsign"]
    return [
        f"yard signs on top of each other at ({ax:.0f}, {ay:.0f}) and ({bx:.0f}, {by:.0f})"
        for i, (ax, ay) in enumerate(at) for bx, by in at[i + 1:] if math.dist((ax, ay), (bx, by)) < SIGNS_APART - 1
    ]


def _stuff(c: tuple[int, ...], wall: bool) -> str:
    """What a texel of ground is, near enough to tell one from the next. In a
    ``wall`` the stones and the joints are all one."""
    r, g, b, a = c
    if a < 128 or g - max(r, b) > 8:
        return "lawn"
    if b - r > 20:
        return "water"
    if wall:
        return "a wall"
    bright = (3 * r + 6 * g + b) / 10
    return "a line" if bright < 80 else "asphalt" if bright < 138 else "paving"


def _rim(m: MapCanvas) -> list[str]:
    """A road or a shore runs off the map at a right angle and unbroken. Its
    last tile meets itself out there, so its two ends have to match. Beyond a
    corner there is nothing but lawn."""
    from .render_preview import tile_img  # it imports the build, which imports this

    out = []
    rails = {g for name in ("track", "ballast") for _, _, g in K.STAMPS[name].cells()}
    for x in range(m.w):
        for y in range(m.h):
            sideways, upright = x in (0, m.w - 1), y in (0, m.h - 1)
            gid = m.get("ground-detail", x, y)
            if not (sideways or upright) or gid <= 0 or gid & GID_MASK in rails:
                continue
            if sideways and upright:
                out.append(f"the corner of the map at ({x}, {y}) is not lawn")
                continue
            tile, wall = tile_img(gid, "summer").load(), kind_of(gid & GID_MASK) == "f"
            ends = [(tile[0, i], tile[T - 1, i]) if sideways else (tile[i, 0], tile[i, T - 1]) for i in range(T)]
            steps = [(p, q) for a, b in ends if (p := _stuff(a, wall)) != (q := _stuff(b, wall))]
            if len(steps) > RAGGED:
                out.append(f"the ground at ({x}, {y}) breaks where it runs on past the map: {steps[len(steps) // 2][0]} meets {steps[len(steps) // 2][1]}")
    return out


def _joined(m: MapCanvas, nav: Nav) -> list[str]:
    points = {(a["x"], a["y"]): f"{a['name']} {a['props']['role']}" for a in m.anchors if a["props"]["kind"] == "spot"}
    points |= {p: "a way out" for p in ways_out(nav)}
    return [f"no pavement reaches {points[p]} at ({p[0]:.0f}, {p[1]:.0f})" for p in nav.joined(points)]


def inspect(m: MapCanvas) -> list[str]:
    nav, cover = getattr(m, "nav", None) or Nav(m), Cover(m)
    return [*_walls(m), *_plants(m), *_in_the_road(m), *_people(m, nav, cover), *_signs(m), *_rim(m), *_joined(m, nav)]
