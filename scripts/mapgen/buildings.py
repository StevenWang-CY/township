"""Houses and shops, assembled from the kit at the residents' scale.

Every recipe takes a footprint in tiles, ``x, y`` its top-left corner and
``w, h`` its size, roof and all; the door is on the south side and the row
below it is the doorstep. A storey is two tiles where people sleep and three
where they sell things, so heights are not elastic: each recipe says how it
divides ``h``. Chimneys, steeples and cupolas rise past ``y``.

    house(m, 8, 6, 6, 7, "cream", roof="umber", door="red", landmark="Elm Street")
    shop(m, 14, 16, 6, 6, "bakery", walls="brick", landmark="Main Street")

Halls, churches, mills and the buildings that come whole are in ``halls.py``.
``landmark`` ties a front to the scenario's landmark of that name: residents
are sent to its door. Leave it out for a neighbour's house.
"""

from __future__ import annotations

from . import kit as K
from .canvas import MapCanvas, T

#: Materials that come with shutters; elsewhere a plain sash stands in.
SHUTTERED = {m for m, kinds in K.walls.WINDOWED.items() if "shutter" in kinds}


def side(i: int, w: int) -> int:
    """Column of a left / middle / right set for tile ``i`` of ``w``."""
    return 0 if i == 0 else 2 if i == w - 1 else 1


def bays(w: int, wide: int = 1) -> list[int]:
    """Columns for windows across a wall ``w`` tiles wide: never on a corner,
    one wall tile between them, the same read from either end."""
    if wide == 1:
        left = list(range(1, (w + 1) // 2, 2))
        return sorted({*left, *(w - 1 - c for c in left)})
    n = max(1, (w - 1) // 3) if w != 6 else 2
    return [1 + round(i * (w - 2 - wide) / max(1, n - 1)) for i in range(n)]


# -- parts ----------------------------------------------------------------------------


def wall(m: MapCanvas, material: str, x: int, y: int, w: int, rows: int) -> None:
    """Bare wall: eaves' shade on top, its feet in the ground."""
    for r in range(rows):
        course = 0 if r == 0 else 2 if r == rows - 1 else 1
        for i in range(w):
            m.set("buildings-base", x + i, y + r, K.cell(f"wall_{material}", side(i, w), course))


def pitched_roof(m: MapCanvas, colour: str, x: int, y: int, w: int, rows: int) -> None:
    """Shingles: a ridge, slopes, an eave (the eave alone if one row deep)."""
    for r in range(rows):
        part = 2 if r == rows - 1 else 0 if r == 0 else 1
        for i in range(w):
            m.set("buildings-top", x + i, y + r, K.cell(f"roof_{colour}", side(i, w), part))


def flat_roof(m: MapCanvas, x: int, y: int, w: int, rows: int, clutter: bool = True) -> None:
    """Tar and gravel behind a parapet, with what collects up there."""
    for r in range(rows):
        for i in range(w):
            m.set("buildings-top", x + i, y + r, K.cell("flat_roof", side(i, w), 0 if r == 0 else 1))
    if clutter and rows > 1:
        for c in range(2, w - 1, 3):
            thing = m.rng.choice(("unit", "vent", "hatch", "pots", None))
            if thing:
                m.set("buildings-top", x + c, y + 1 + m.rng.randrange(rows - 1), K.cell(f"rooftop_{thing}"))


def cornice(m: MapCanvas, style: str, x: int, y: int, w: int) -> None:
    for i in range(w):
        m.set("buildings-base", x + i, y, K.cell(f"cornice_{style}", side(i, w)))


def window(m: MapCanvas, kind: str, material: str, x: int, y: int, low: bool) -> None:
    """A window two tiles tall. ``low`` ones stand on the ground."""
    m.stamp("buildings-base", K.STAMPS[f"win_{kind}_{material}_{'lo' if low else 'hi'}"], x, y)


def hang(m: MapCanvas, name: str, x: int, y: int) -> None:
    """Hang something on a wall; the wall shows behind it."""
    m.stamp("buildings-top", K.STAMPS[name], x, y)


def chimney(m: MapCanvas, x: int, y: int, roof: str, hearth: bool = True) -> None:
    """A stack through the ridge at row ``y``. Hearths smoke at dawn and
    dusk; others all day."""
    m.stamp("buildings-top", K.STAMPS[f"chimney_{roof}"], x, y - 1)
    m.anchor_px("smoke", (x + 0.5) * T, (y - 1) * T, mode="hearth" if hearth else "always")


def dormers(m: MapCanvas, roof: str, x: int, y: int, w: int, rows: int, n: int) -> None:
    """Attic windows in a roof at least three rows deep."""
    if rows < 3 or n < 1:
        return
    last = "eave" if rows == 3 else "slope"
    for c in [(w - 2) // 2] if n == 1 else [1, w - 3]:
        m.stamp("buildings-top", K.STAMPS[f"dormer_{roof}_{last}"], x + c, y + 1)


def gable(m: MapCanvas, walls: str, roof: str, x: int, y: int, w: int, rows: int, at: str = "m") -> None:
    """A front gable four tiles wide over a roof at least three rows deep, its
    foot on the first row of the wall, whose shade it takes away."""
    if rows < 3 or w < 4:
        raise ValueError("a gable needs a roof four tiles wide and three rows deep")
    gx = x + {"l": 0, "m": (w - 4) // 2, "r": w - 4}[at]
    m.over(f"gable_{walls}_{roof}", gx, y + rows - 3)
    for i in range(4):
        c = (gx + i, y + rows)
        if m.get("buildings-base", *c) in {K.cell(f"wall_{walls}", col, 0) for col in range(3)}:
            m.set("buildings-base", *c, K.cell(f"wall_{walls}", side(gx + i - x, w), 1))


def porch(m: MapCanvas, roof: str, x: int, y: int, w: int, way: int) -> None:
    """A porch ``w`` tiles wide over a ground floor whose first row is ``y``;
    its rail opens at columns ``way`` and ``way + 1``."""
    for i in range(w):
        for r in range(3):
            opening = x + i in (way, way + 1)
            g = K.cell(f"porch_way_{roof}", 0, r) if opening else K.cell(f"porch_{roof}", side(i, w), r)
            m.set("buildings-top", x + i, y - 1 + r, g)


def claim(m: MapCanvas, x: int, y: int, w: int, h: int) -> None:
    """The ground under a building is spoken for."""
    m.reserve(x, y, w, h)
    m.collide(x, y, w, h)
    m.footprints.append((x, y, w, h))


# -- where people live ----------------------------------------------------------------------


def house(
    m: MapCanvas, x: int, y: int, w: int = 6, h: int = 7, walls: str = "cream", roof: str = "umber", door: str = "red",
    up: str | None = None, low: str = "sash", attic: int = 0, stack: str | None = "e", door_side: str = "m",
    gabled: str = "", porched: bool = False, landmark: str | None = None, home: bool = True,
) -> None:
    """A house, or one of a row. Two storeys (four rows of wall) from
    ``h`` 6 up, one below that; the rest is roof.

    ``w`` 6-8 is a house, 3-5 one of a terrace (put the door at an end with
    ``door_side`` "l" / "r"). ``up`` and ``low`` are window kinds from
    ``kit.walls.WINDOWED``; ``attic`` counts dormers; ``stack`` puts the
    chimney at the east or west end, or None. ``gabled`` turns a gable to the
    street over the left, the middle or the right (``"l" "m" "r"``; ``h`` 7 or
    more), and ``porched`` gives it a front porch."""
    storey = 4 if h >= 6 else 3
    deep = h - storey
    if w < 3 or deep < 1:
        raise ValueError(f"a house needs w >= 3 and h >= 4, not {w}x{h}")
    wy, foot = y + deep, y + h - 2
    claim(m, x, y, w, h)
    pitched_roof(m, roof, x, y, w, deep)
    wall(m, walls, x, wy, w, storey)
    dx = x + {"l": 0, "m": (w - 2) // 2, "r": w - 2}[door_side]
    if storey == 4:
        kind = up or ("shutter" if walls in SHUTTERED and w in (6, 7) else "sash")
        for c in bays(w, 2 if kind in ("shutter", "steel") else 1):
            window(m, kind, walls, x + c, wy, low=False)
    glazed = [x + c for c in bays(w) if x + c not in (dx, dx + 1)]
    for c in glazed:
        window(m, low, walls, c, foot, low=True)
    if porched:  # the door is cut into the wall, so the porch can hang over it
        m.stamp("buildings-base", K.STAMPS[f"entry_{door}_{walls}"], dx, foot)
        porch(m, roof if roof in K.porches.PORCH_ROOFS else "umber", x, foot, w, dx)
    else:
        hang(m, f"door_{door}", dx, foot)
        free = [c for c in (dx + 2, dx - 1) if x < c < x + w - 1 and c not in glazed]
        if free:
            hang(m, "lantern", free[0], foot)
    m.stamp("deco-below", K.STAMPS["steps"], dx, y + h)
    if gabled:
        gable(m, walls, roof, x, y, w, deep, gabled)
    else:
        dormers(m, roof, x, y, w, deep, attic)
    if stack and deep >= 2:
        chimney(m, x + (w - 2 if stack == "e" else 1), y, roof)
    m.front(landmark, x, y, w, h, dx, y + h - 1, wy)
    if home:
        m.homes.append({"x": x, "y": y, "w": w, "h": h, "landmark": landmark or "", "door_x": dx})


def split_level(
    m: MapCanvas, x: int, y: int, walls: str = "white", low: str = "brick", roof: str = "slate", door: str = "red",
    mirror: bool = False, landmark: str | None = None,
) -> None:
    """The house a subdivision is made of, 11x6: bedrooms over a garage at
    one end, a half-storey step, and the front room with its wide window at
    the other. ``low`` is what its foot is faced with."""
    tall, wide = (x + 6, x) if mirror else (x, x + 5)
    claim(m, x, y + 1, 11, 5)
    m.reserve(tall, y, 5, 1)
    m.footprints[-1] = (tall, y, 5, 6)
    m.footprints.append((wide, y + 1, 6, 5))
    pitched_roof(m, roof, wide, y + 1, 6, 2)
    pitched_roof(m, roof, tall, y, 5, 2)
    wall(m, walls, tall, y + 2, 5, 2)
    for r in range(2):
        for i in range(5):
            m.set("buildings-base", tall + i, y + 4 + r, K.cell(f"wall_{low}", side(i, 5), 1 + r))
    window(m, "shutter" if walls in SHUTTERED else "sash", walls, tall + 1, y + 2, low=False)
    window(m, "sash", walls, tall + 3, y + 2, low=False)
    m.stamp("buildings-base", K.STAMPS["garage_door"], tall + 1, y + 4)
    wall(m, walls, wide, y + 3, 6, 3)
    dx = wide + (0 if mirror else 4) + (1 if mirror else -1)
    glass = wide + (3 if mirror else 1)
    window(m, "shutter" if walls in SHUTTERED else "sash", walls, glass, y + 4, low=True)
    hang(m, f"door_{door}", dx, y + 4)
    m.stamp("deco-below", K.STAMPS["steps"], dx, y + 6)
    chimney(m, wide + (1 if not mirror else 4), y + 1, roof)
    m.front(landmark, wide, y + 1, 6, 5, dx, y + 5, y + 3)
    m.homes.append({"x": x, "y": y, "w": 11, "h": 6, "landmark": landmark or "", "door_x": dx})


def flats(
    m: MapCanvas, x: int, y: int, w: int, floors: int = 3, walls: str = "brick", top: str = "brown", door: str = "green", roof_rows: int = 1,
    windows: str = "sash", escape: int | None = None, tank: int | None = None, landmark: str | None = None, home: bool = True,
) -> int:
    """A walk-up: ``floors`` storeys of two rows, a cornice and ``roof_rows``
    of flat roof, a stoop. ``escape`` hangs iron stairs with their left
    column there, ``tank`` stands a water tank on the roof. Returns how many
    rows deep it is."""
    if w < 5 or floors < 2:
        raise ValueError("flats are at least five tiles wide and two floors high")
    h = 2 * floors + 1 + roof_rows
    claim(m, x, y, w, h)
    flat_roof(m, x, y, w, roof_rows)
    cornice(m, top, x, y + roof_rows, w)
    wy, foot = y + roof_rows + 1, y + h - 2
    wall(m, walls, x, wy, w, 2 * floors)
    dx = x + (w - 2) // 2
    for f in range(floors):
        for c in bays(w):
            if f < floors - 1 or x + c not in (dx, dx + 1):
                window(m, windows, walls, x + c, wy + 2 * f, low=f == floors - 1)
    m.stamp("buildings-base", K.STAMPS[f"door_double_{door}"], dx, foot)
    m.stamp("deco-below", K.STAMPS["stoop"], dx, y + h)
    if escape is not None:
        hang(m, "fire_escape", escape, y + h - 6)
    if tank is not None:
        m.over("water_tank", tank, y + roof_rows - 3)
    m.front(landmark, x, y, w, h, dx, y + h - 1, wy)
    if home:
        m.homes.append({"x": x, "y": y, "w": w, "h": h, "landmark": landmark or "", "door_x": dx})
    return h


def garage(m: MapCanvas, x: int, y: int, h: int = 3, roof: str = "umber") -> None:
    """One car wide: three tiles, ``h`` 3 or 4. Nobody loiters here."""
    if h not in (3, 4):
        raise ValueError("a garage is three or four rows deep")
    claim(m, x, y, 3, h)
    pitched_roof(m, roof, x, y, 3, h - 2)
    m.stamp("buildings-base", K.STAMPS["garage_door"], x, y + h - 2)


def whole(m: MapCanvas, name: str, x: int, y: int, roof_rows: int, solid_from: int = 0, eaves: int | None = None) -> None:
    """A building that comes in one piece, its top-left tile on (x, y): the
    first ``roof_rows`` are drawn over people, the rest is wall. It is at
    its full width from row ``eaves`` down."""
    w, h = K.PIECES[name].size
    m.reserve(x, y + solid_from, w, h - solid_from)
    m.over(name, x, y, range(roof_rows))
    for r, c, g in K.STAMPS[name].cells():
        if r >= roof_rows:
            m.set("buildings-base", x + c, y + r, g)
            m.set("buildings-top", x + c, y + r, 0)
    m.collide(x, y + solid_from, w, h - solid_from)
    eaves = max(solid_from, roof_rows) if eaves is None else eaves
    m.footprints.append((x, y + eaves, w, h - eaves))
    m.shaped.add(m.footprints[-1])


def shed(m: MapCanvas, x: int, y: int) -> None:
    """The garden shed, 2x3; its roof leans over the row behind it."""
    whole(m, "shed", x, y, roof_rows=1, solid_from=1)


def barn(m: MapCanvas, x: int, y: int, landmark: str | None = None) -> None:
    """The red barn, 6x6. Its front is one sheet of boards up to the ridge,
    so it is all wall, and nobody walks behind the gable."""
    whole(m, "barn", x, y, roof_rows=0, eaves=2)
    m.front(landmark, x, y, 6, 6, x + 2, y + 5, y + 2)


# -- where people trade ------------------------------------------------------------------------


def shop(
    m: MapCanvas, x: int, y: int, w: int, h: int = 6, trade: str = "grocer", walls: str = "brick", top: str = "cream",
    up: str | None = None, sign: str | None = None, roof: str | None = None, door_side: str = "r", floors: int = 1,
    landmark: str | None = None, home: bool = False,
) -> None:
    """A shop, named by its trade (``kit.shops.TRADES``): the woodwork, the
    goods in the window and the picture outside follow from it.

    From the ground up: two rows of front, a band, two rows of rooms above,
    then a cornice (``top``) with flat roof behind it, or shingles if
    ``roof`` names a colour. So ``h`` is 6 (a cornice and no more), 7 or
    more; ``h`` 5 is a single storey under two rows of shingle. ``floors``
    counts the storeys of rooms above, each two rows more. ``sign`` is
    ``"board"``, ``"awning"`` or None for whichever suits the trade."""
    if w < 3 or h < 5 or (floors > 1 and h < 4 + 2 * floors):
        raise ValueError(f"a shop of {floors} floors needs w >= 3 and h >= {4 + 2 * floors}, not {w}x{h}")
    kind = K.shops.TRADES[trade]
    claim(m, x, y, w, h)
    foot, band = y + h - 2, y + h - 3
    if h == 5:
        wy = band
        pitched_roof(m, roof or "slate", x, y, w, 2)
    else:
        wy = band - 2 * floors
        if roof:
            if wy - y < 2:
                raise ValueError("a shop with rooms above and a pitched roof needs h >= 7")
            pitched_roof(m, roof, x, y, w, wy - y)
        else:
            flat_roof(m, x, y, w, wy - y - 1)
            cornice(m, top, x, wy - 1, w)
        for r in range(2 * floors):
            for i in range(w):
                m.set("buildings-base", x + i, wy + r, K.cell(f"wall_{walls}", side(i, w), min(r, 1)))
        style = up or ("arch" if "arch" in K.walls.WINDOWED[walls] and w >= 6 else "sash")
        for f in range(floors):
            for c in bays(w, 2 if style in ("shutter", "steel") else 1):
                window(m, style, walls, x + c, wy + 2 * f, low=False)
    for i in range(w):
        m.set("buildings-base", x + i, band, K.cell(f"front_{kind.paint}_band", side(i, w)))
    dx = _shopfront(m, x, foot, w, kind.paint, kind.goods, door_side)
    sign = sign or ("awning" if kind.awning else "board")
    if sign == "awning":
        for i in range(w):
            m.set("buildings-top", x + i, band, K.cell(f"awning_{kind.awning or 'club'}", side(i, w)))
        if h > 5:
            hang(m, f"sign_{kind.icon}", x + (w - 1 if door_side == "r" else 0), band - 1)
    elif w >= 3:
        hang(m, f"board_{kind.icon}", x + (w - 3) // 2, band)
    if trade == "barber" and w % 2:
        hang(m, "barber_pole", x + (w - 1 if door_side == "r" else 0), foot)
    m.front(landmark, x, y, w, h, dx, y + h - 1, wy)
    if home:
        m.homes.append({"x": x, "y": y, "w": w, "h": h, "landmark": landmark or "", "door_x": dx})


def strip_mall(m: MapCanvas, x: int, y: int, trades: tuple[tuple[str, int], ...], top: str = "cream", landmark: str | None = None) -> int:
    """One long low roof over a row of units, five rows deep: tar, a parapet,
    each shop's own band and board, glass. ``trades`` pairs a trade with its
    width. Returns how wide it is."""
    w = sum(wide for _, wide in trades)
    claim(m, x, y, w, 5)
    flat_roof(m, x, y, w, 1, clutter=False)
    cornice(m, top, x, y + 1, w)
    at = x
    for trade, wide in trades:
        kind = K.shops.TRADES[trade]
        for i in range(wide):
            m.set("buildings-base", at + i, y + 2, K.cell(f"front_{kind.paint}_band", side(i, wide)))
        dx = _shopfront(m, at, y + 3, wide, kind.paint, kind.goods, "r")
        hang(m, f"board_{kind.icon}", at + (wide - 3) // 2, y + 2)
        m.front(landmark, at, y, wide, 5, dx, y + 4, y + 1)
        at += wide
    return w


def _shopfront(m: MapCanvas, x: int, y: int, w: int, paint: str, goods: str, door_side: str) -> int:
    """Windows, one door and, on an odd width, a pilaster at the end.
    Returns the door's left column."""
    units = ["glass"] * (w // 2)
    units[-2 if len(units) > 2 else -1] = "door"
    row = [*units, *(["pier"] if w % 2 else [])]
    if door_side == "l":
        row.reverse()
    door, at = x, x
    for unit in row:
        name = {"glass": f"front_{paint}_{goods}", "door": f"front_{paint}_door", "pier": f"front_{paint}_pier"}[unit]
        m.stamp("buildings-base", K.STAMPS[name], at, y)
        if unit == "door":
            door = at
        at += 1 if unit == "pier" else 2
    return door


def diner(m: MapCanvas, x: int, y: int, w: int = 7, h: int = 6, door_at: int = 2, landmark: str | None = None) -> None:
    """The dining car: four rows of chrome, every window a booth, and its
    neon on the roof. ``w`` 5 or more; ``h`` 6."""
    if w < 5 or h != 6:
        raise ValueError("the diner is at least five tiles wide and six deep")
    car = y + 2
    claim(m, x, car, w, 4)
    for r in range(4):
        for i in range(w):
            col, name = (i - door_at, "diner_door") if 0 <= i - door_at < 2 else (side(i, w), "diner")
            m.set("buildings-top" if r == 0 else "buildings-base", x + i, car + r, K.cell(name, col, r))
    m.over("diner_sign", x + (w - 5) // 2, y)
    m.front(landmark, x, y, w, h, x + door_at, y + h - 1, car + 1)
