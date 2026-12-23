"""Everything a town owns that is not a building.

``place`` puts any piece of the kit on the map with its top-left tile on
(x, y): its tiles, what walkers bump into, its seats, and a ``prop`` anchor
so the scene can stand it up among the people instead of printing it on the
ground. The helpers after it know how a thing is used: a lot full of cars, a
fence round a paddock, a signal at each corner.

Nothing here overwrites: where a thing does not fit it is left out, and the
build prints why.
"""

from __future__ import annotations

from collections.abc import Iterable

from . import kit as K
from . import tiles as R
from .canvas import Cell, MapCanvas, T
from .kit.piece import Piece
from .kit.plants import HEDGE_PIECES

#: A row of tiles this far above a thing's foot is over everyone's head and
#: goes on the layer drawn above people.
HEAD_ROOM = 26
SHOP_TABLES = ("cafe_parasol_red", "cafe_parasol_green", "cafe_parasol_gold")


def foot_of(piece: Piece) -> int:
    """The texel row a piece stands on."""
    if piece.solid:
        return piece.solid[1] + piece.solid[3]
    return max(y for y in range(piece.art.h) if any(piece.art.solid(x, y) for x in range(piece.art.w))) + 1


def _overhead(piece: Piece, row: int) -> bool:
    return foot_of(piece) - (row + 1) * T >= HEAD_ROOM


def _gids(pieces: Iterable[Piece], overhead: bool | None = None) -> frozenset[int]:
    return frozenset(
        g for p in pieces for r, _, g in K.STAMPS[p.name].cells() if overhead is None or _overhead(p, r) is overhead
    )


_THINGS = [p for p in K.PIECES.values() if p.kind in ("prop", "vehicle") and not p.name.startswith(("fence_", "hedge_"))]
#: Tiles of everything ``place`` stands up. The scene may draw these from
#: the ``prop`` anchors, sorted among the people, and leave the tiles out.
STANDING = _gids(_THINGS)
#: Tiles on the roof layer that belong on a wall, behind people: doors,
#: signs, awnings, and whatever stands with its back to a wall.
MOUNTS = _gids(p for p in K.PIECES.values() if p.kind == "mount") | _gids(_THINGS, overhead=False)


def _why_not(m: MapCanvas, name: str, x: int, y: int) -> str:
    """What keeps a piece from standing here, or nothing. The rows its
    footing is in need open ground. Those above only need air: they may
    lean over a wall, a street or a roof's edge, not over another head."""
    piece = K.PIECES[name]
    stands_from = piece.solid[1] // T if piece.solid else 0
    keep = m.doorsteps()
    for r, c, _ in K.STAMPS[name].cells():
        cx, cy = x + c, y + r
        if not m.inb(cx, cy):
            return "it runs off the map"
        if r >= stands_from:
            if (cx, cy) in keep:
                return f"({cx}, {cy}) is a doorstep or a seat"
            if m.on_street(cx, cy):
                return f"({cx}, {cy}) is on a street"
            if not m.placeable(cx, cy):
                return f"({cx}, {cy}) is taken"
        elif m.get("buildings-top", cx, cy) or (m.get("buildings-base", cx, cy) == 0 and not m.bare(cx, cy)):
            return f"something is already drawn at ({cx}, {cy})"
    return ""


def place(
    m: MapCanvas, name: str, x: int, y: int, landmark: str = "", mirror: bool = False, seats: bool = True, quiet: bool = False, anywhere: bool = False,
) -> bool:
    """Put a piece down with its top-left tile on (x, y). If it does not fit
    nothing is drawn, the build says why (unless ``quiet``), and the answer
    is False.

    ``landmark`` names who its seats belong to, the nearest one if empty;
    ``mirror`` turns it to face the other way; ``anywhere`` is for what stands
    where nobody walks, a car on its rails or a rock in a river."""
    piece = K.PIECES[name]
    if piece.kind == "tree":
        m.tree(x + piece.size[0] / 2 - 0.5, y + piece.size[1] - 1, stamp=name)
        return True
    why_not = "" if anywhere else _why_not(m, name, x, y)
    if why_not:
        if not quiet:
            print(f"  ! {m.town_id}: no room for {name} at ({x}, {y}): {why_not}")
        return False
    wide = piece.art.w
    for r, row in enumerate(K.STAMPS[name].gids):
        for c, g in enumerate(reversed(row) if mirror else row):
            if g:
                # Over a wall it hangs like a sign: the wall shows behind it.
                above = _overhead(piece, r) or m.get("buildings-base", x + c, y + r)
                m.set("buildings-top" if above else "deco-below", x + c, y + r, g | (R.FLIP_H if mirror else 0))
    if piece.solid:
        sx, sy, sw, sh = piece.solid
        m.collide_px(x * T + (wide - sx - sw if mirror else sx), y * T + sy, sw, sh)
    if piece.kind in ("prop", "vehicle"):
        m.anchor_px(
            "prop", x * T + wide / 2, (y + piece.size[1]) * T, name=landmark, stamp=name, foot=y * T + foot_of(piece),
            **({"mirror": "1"} if mirror else {}),
        )
    for seat in piece.seats if seats else ():
        px = wide - seat.x if mirror else seat.x
        facing = {"left": "right", "right": "left"}.get(seat.facing, seat.facing) if mirror else seat.facing
        m.seat(seat.role, x * T + px, y * T + seat.y, facing, landmark)
    return True


def rolling_stock(m: MapCanvas, y: int, cars: Iterable[tuple[str, int]]) -> None:
    """Cars standing on the track whose first row is ``y``: ``(name, x)``."""
    for name, x in cars:
        place(m, name, x, y + 3 - K.PIECES[name].size[1], anywhere=True)


def scatter(m: MapCanvas, items: Iterable[tuple[str, int, int]], landmark: str = "") -> None:
    """Several pieces at once: ``(name, x, y)``."""
    for name, x, y in items:
        place(m, name, x, y, landmark)


# -- sitting and gathering ---------------------------------------------------------------


def noticeboard(m: MapCanvas, x: int, y: int, landmark: str = "") -> None:
    """The board the runtime pins each headline to; top-left on (x, y)."""
    place(m, "notice_board", x, y, landmark)
    m.anchor("noticeboard", x + 0.5, y + 1, name=landmark)


def terrace(
    m: MapCanvas, x: int, y: int, w: int, h: int, tables: Iterable[Cell], landmark: str = "", floor: str | None = "pavers", parasol: bool = True,
) -> None:
    """Tables outside: a floor ``w`` x ``h`` (``pavers``, ``deck`` or None)
    and a café table with its two chairs at each offset from (x, y)."""
    if floor:
        m.panel("ground-detail", floor, x, y, w, h)
    for i, (tx, ty) in enumerate(tables):
        place(m, SHOP_TABLES[i % len(SHOP_TABLES)] if parasol else "cafe_table", x + tx, y + ty, landmark)


def platform(m: MapCanvas, x: int, y: int, w: int, h: int, landmark: str = "", edge: str = "s", floor: str = "platform") -> None:
    """A station platform or a dock (``floor`` ``deck``), with places to
    wait along the side that meets the rails or the water, one step back
    from it: a train that is in stands in front of the last row."""
    m.panel("ground-detail", floor, x, y, w, h)
    along, start = (w, x) if edge in "ns" else (h, y)
    stops = range(start + 1, start + along - 1, 2) if along > 3 else [start]
    back = 1 if (h if edge in "ns" else w) > 1 else 0
    if edge in "ns":
        cells = [(cx, y + back if edge == "n" else y + h - 1 - back) for cx in stops]
    else:
        cells = [(x + back if edge == "w" else x + w - 1 - back, cy) for cy in stops]
    facing = {"n": "up", "s": "down", "w": "left", "e": "right"}[edge]
    for cx, cy in cells:
        m.spot("platform", cx, cy, facing, landmark, exact=True)


def windpump(m: MapCanvas, x: int, y: int) -> None:
    """A farm's windpump, seven tiles tall. The ``windpump`` anchor is the
    foot of its wheel's own three tiles by three, for a scene that turns it."""
    if place(m, "windpump", x, y):
        m.anchor_px("windpump", (x + 1.5) * T, (y + 3) * T, foot=y * T + foot_of(K.PIECES["windpump"]))


def festoon(m: MapCanvas, x: int, y: int, w: int) -> None:
    """Paper flags strung ``w`` tiles across a square, a post at each end;
    the posts stand on row ``y`` and the flags hang over people's heads."""
    for px in (x, x + w - 1):
        place(m, "festoon_post", px, y - 2)
    for cx in range(x + 1, x + w - 1):
        if m.get("buildings-top", cx, y - 2) == 0 and not m.on_street(cx, y - 2):
            m.set("buildings-top", cx, y - 2, K.cell("festoon"))


def string_lights(m: MapCanvas, x: int, y: int, w: int, posts: bool = False) -> None:
    """Lights on a wire over row ``y``, ``w`` tiles of it, from wall to wall
    or between two ``posts`` that stand on the row two below. Each ``glow``
    anchor is a patch of light for the evening."""
    for px in (x, x + w - 1) if posts else ():
        place(m, "bulb_post", px, y)
    for cx in range(x + posts, x + w - posts):
        if m.get("buildings-top", cx, y) == 0:
            m.set("buildings-top", cx, y, K.cell("bulbs"))
    for cx in range(x + 1, x + w, 3):
        m.anchor("glow", cx, y + 2)


# -- cars -----------------------------------------------------------------------------------

COLOURS = {
    "car": ("red", "blue", "white", "silver", "green"), "hatch": ("red", "blue", "white", "silver", "green"),
    "pickup": ("red", "green", "silver"), "van": ("white", "blue"),
}


def vehicle(m: MapCanvas, kind: str, x: int, y: int, facing: str = "e", colour: str | None = None, quiet: bool = False) -> bool:
    """Park one vehicle, its top-left tile on (x, y). ``kind`` is ``car``,
    ``hatch``, ``pickup``, ``van``, ``bus`` or ``schoolbus``; seen from the
    side it takes 3x2 tiles, end on 2x3 (buses 7x3 or 6x3, and 2x5).
    ``facing`` is e, w, s (its front) or n (its back)."""
    way = {"e": "h", "w": "h", "s": "v", "n": "n"}[facing]
    paint = f"_{colour or m.rng.choice(COLOURS[kind])}" if kind in COLOURS else ""
    return place(m, f"{kind}{paint}_{way}", x, y, mirror=facing == "w", quiet=quiet)


def lot(m: MapCanvas, x: int, y: int, w: int, h: int, way: str = "ns", full: float = 0.7) -> int:
    """An asphalt car park with marked spaces. ``way`` is how the cars
    stand: ``"ns"`` end on, spaces two tiles by three in rows with a two-tile
    aisle; ``"ew"`` side on, three by two, in columns likewise. Give it a
    way out (``m.asphalt``). Returns how many cars came."""
    if way not in ("ns", "ew"):
        raise ValueError("a lot's cars stand 'ns' or 'ew'")
    m.asphalt(x, y, w, h)
    deep, pitch = 3, 2
    along, across = (w, h) if way == "ns" else (h, w)
    parked = 0
    for band in range(0, across - deep + 1, deep + 2):
        for k in range(0, along - pitch + 1, pitch):
            sx, sy = (x + k, y + band) if way == "ns" else (x + band, y + k)
            for i in range(deep):
                m.mark("stall_w" if way == "ns" else "stall_n", *((sx, sy + i) if way == "ns" else (sx + i, sy)))
            if m.rng.random() >= full:
                continue
            kind = m.rng.choices(("car", "hatch", "pickup", "van"), (5, 4, 2, 1))[0]
            parked += vehicle(m, kind, sx, sy, m.rng.choice("sn" if way == "ns" else "ew"), quiet=True)
        edge = along // pitch * pitch
        if edge < along:  # the far side of the last space
            for i in range(deep):
                m.mark("stall_w" if way == "ns" else "stall_n", *((x + edge, y + band + i) if way == "ns" else (x + band + i, y + edge)))
    return parked


def driveway(m: MapCanvas, x: int, y: int, w: int, h: int, car: str | None = "car", facing: str = "s") -> bool:
    """A paved drive, with a car at its top end unless ``car`` is None. A
    drive needs to be two tiles wide to hold one end on, three side on."""
    m.pave(x, y, w, h)
    return vehicle(m, car, x, y, facing) if car else False


# -- edges -----------------------------------------------------------------------------------


def _line(m: MapCanvas, prefix: str, cells: Iterable[Cell]) -> None:
    """Lay a hedge or a fence on ``cells``, choosing each piece by which
    neighbours it joins. Cells that are taken leave a gap."""
    keep = m.promised()
    run = {c for c in cells if m.placeable(*c, keep)}
    shapes = {frozenset(sides): piece for piece, sides in HEDGE_PIECES.items()}
    for x, y in sorted(run):
        joins = {s for s, c in (("n", (x, y - 1)), ("s", (x, y + 1)), ("w", (x - 1, y)), ("e", (x + 1, y))) if c in run}
        if len(joins) > 2:  # no piece joins three ways: run straight on
            joins = {"w", "e"} if {"w", "e"} <= joins else {"n", "s"}
        name = f"{prefix}_{shapes.get(frozenset(joins), 'h')}"
        m.set("deco-below", x, y, K.cell(name))
        sx, sy, sw, sh = K.PIECES[name].solid
        m.collide_px(x * T + sx, y * T + sy, sw, sh)


def _straight(x0: int, y0: int, x1: int, y1: int) -> list[Cell]:
    if x0 != x1 and y0 != y1:
        raise ValueError("a hedge or a fence runs straight")
    return [(x, y) for x in range(min(x0, x1), max(x0, x1) + 1) for y in range(min(y0, y1), max(y0, y1) + 1)]


def hedge(m: MapCanvas, x0: int, y0: int, x1: int, y1: int) -> None:
    """A clipped hedge between two tiles, both included."""
    _line(m, "hedge", _straight(x0, y0, x1, y1))


def fence(m: MapCanvas, kind: str, x0: int, y0: int, x1: int, y1: int) -> None:
    """A run of fence: ``picket``, ``rail`` or ``iron``."""
    _line(m, f"fence_{kind}", _straight(x0, y0, x1, y1))


def pen(m: MapCanvas, kind: str, x: int, y: int, w: int, h: int, gates: Iterable[Cell] = ()) -> None:
    """A fence all the way round ``w`` x ``h`` tiles, open at ``gates``."""
    ring = {(xx, yy) for xx in range(x, x + w) for yy in range(y, y + h) if xx in (x, x + w - 1) or yy in (y, y + h - 1)}
    _line(m, f"fence_{kind}", ring - set(gates))


def garden(m: MapCanvas, x: int, y: int, w: int, h: int, beds: Iterable[str] = ("lettuce", "carrots", "tomatoes")) -> None:
    """Raised beds in rows, a step between them; each bed is two tiles."""
    kinds = list(beds)
    n = 0
    for by in range(y, y + h, 2):
        for bx in range(x, x + w - 1, 3):
            name = f"bed_{kinds[n % len(kinds)]}"
            tall = K.PIECES[name].size[1]
            place(m, name, bx, by - tall + 1)
            n += 1


# -- the street -------------------------------------------------------------------------------


def _post(m: MapCanvas, name: str, x: int, y: int) -> bool:
    """Stand a three-tile post with its foot on (x, y)."""
    return place(m, name, x, y - 2)


def stop_sign(m: MapCanvas, x: int, y: int) -> bool:
    """On the approaching driver's right, at the crook of a junction."""
    return _post(m, "stop_sign", x, y)


def street_blade(m: MapCanvas, x: int, y: int) -> bool:
    return _post(m, "street_blade", x, y)


def bus_stop(m: MapCanvas, x: int, y: int) -> bool:
    return _post(m, "bus_stop", x, y)


def signals(m: MapCanvas, jx0: int, jy0: int, jx1: int, jy1: int) -> int:
    """Traffic lights on the four corners of the junction whose asphalt is
    (jx0, jy0)-(jx1, jy1). The scene swaps each lamp between ``signal`` and
    ``signal_green``; the ``signal`` anchor at the lamp's centre says which
    way the traffic it governs runs. Returns how many stand."""
    corners = ((jx0 - 1, jy0 - 1, "v"), (jx1 + 1, jy0 - 1, "h"), (jx0 - 1, jy1 + 1, "h"), (jx1 + 1, jy1 + 1, "v"))
    n = 0
    for x, y, axis in corners:
        if _post(m, "signal", x, y):
            m.anchor_px("signal", (x + 0.5) * T, (y - 1.5) * T, axis=axis)
            n += 1
    return n


def road_sign(m: MapCanvas, x: int, y: int, text: str) -> bool:
    """A green sign where a road leaves town, its feet on (x, y)-(x+1, y).
    ``text`` is where it points; the picture alone is drawn."""
    if any(m.get("buildings-base", xx, yy) for xx in (x, x + 1) for yy in range(y - 2, y + 1)):
        return False  # not across somebody's shop window
    if (x, y) in m.road_mask or (x + 1, y) in m.road_mask:
        return False
    if not place(m, "direction_sign", x, y - 2, quiet=True):
        return False
    m.anchor("roadsign", x + 0.5, y, name=text, text=text)
    return True


def poles(m: MapCanvas, cells: Iterable[Cell], pitch: int = 12) -> int:
    """Utility poles every ``pitch`` cells along a verge; each stands at the
    right of its cell. Returns how many."""
    return sum(place(m, "utility_pole", x, y - 5, quiet=True) for x, y in list(cells)[::pitch])
