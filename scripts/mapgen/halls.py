"""Where people gather and where they work: halls, churches, offices, mills,
and the buildings a town is known by. Measured like ``buildings.py``.

    hall(m, 32, 12, 8, 8, "brick", portico=True, landmark="Town Hall")
"""

from __future__ import annotations

from . import kit as K
from .buildings import (
    bays,
    claim,
    cornice,
    flat_roof,
    hang,
    pitched_roof,
    side,
    wall,
    whole,
    window,
)
from .canvas import MapCanvas, T


def hall(
    m: MapCanvas, x: int, y: int, w: int, h: int = 8, walls: str = "brick", roof: str | None = None, top: str = "cream",
    windows: str | None = None, door: str = "oak", portico: bool = False, cupola: bool = False, clock: bool = False,
    canopy: bool = False, banners: str | None = None, landmark: str | None = None,
) -> None:
    """A public building: five rows of wall with tall windows and double
    doors, then a cornice and flat roof, or shingles if ``roof`` names a
    colour. ``w`` 7 or more, ``h`` 6 or more (7 with a pitched roof).

    ``portico`` hangs columns and a pediment on the middle (``w`` 8 or more
    looks right); ``cupola`` stands a lantern on the roof, for town halls
    and schools; ``clock`` and ``canopy`` make it a station; ``banners`` is
    a cloth (``wine``, ``pine``, ``gold``) hung either side of the door."""
    if w < 6 or h < (7 if roof else 6):
        raise ValueError(f"a hall of {w}x{h} is too small")
    windows = windows or ("arch" if "arch" in K.walls.WINDOWED[walls] else "sash")
    claim(m, x, y, w, h)
    wy, foot = y + h - 5, y + h - 2
    if roof:
        pitched_roof(m, roof, x, y, w, wy - y)
    else:
        flat_roof(m, x, y, w, wy - y - 1)
        cornice(m, top, x, wy - 1, w)
    wall(m, walls, x, wy, w, 5)
    dx = x + (w - 2) // 2
    px = dx - 2
    hidden = set(range(px, px + 6) if portico else range(dx, dx + 2))
    hung = {px - 1, px + 6} if portico else {dx - 1, dx + 2}
    hung = {c for c in hung if banners and x < c < x + w - 1}
    wide = 2 if windows == "steel" else 1
    for c in bays(w, wide):
        cells = set(range(x + c, x + c + wide))
        if not cells & (hidden if portico else set()) and not cells & hung:
            window(m, windows, walls, x + c, wy, low=False)
        if not cells & hidden:
            window(m, windows, walls, x + c, foot, low=True)
    m.stamp("buildings-base", K.STAMPS[f"door_double_{door}"], dx, foot)
    if portico:
        hang(m, "portico", px, wy)
    elif canopy:
        for i in range(w):
            m.set("buildings-top", x + i, foot - 1, K.cell("canopy", side(i, w)))
    for bx in sorted(hung):
        hang(m, f"banner_{banners}", bx, wy + (0 if portico else 1))
    if clock:
        m.over("clock_gable", x + (w - 3) // 2, wy - 3)
    if cupola:  # its foot on the ridge, or on the roof behind the cornice
        m.over("cupola", dx, (y if roof else wy - 2) - 3)
    m.front(landmark, x, y, w, h, dx, y + h - 1, wy, hang=(px - 1, px + 6) if portico else None)


def office(m: MapCanvas, x: int, y: int, w: int, h: int = 9, landmark: str | None = None) -> None:
    """Glass storeys, two rows each, over a lobby; one or two rows of roof."""
    if w < 5 or h < 5:
        raise ValueError(f"an office of {w}x{h} is too small")
    claim(m, x, y, w, h)
    storeys = (h - 1) // 2
    wy = y + h - 2 * storeys
    flat_roof(m, x, y, w, wy - y)
    for r in range(2 * storeys):
        for i in range(w):
            m.set("buildings-base", x + i, wy + r, K.cell("office", side(i, w), r % 2))
    dx = x + (w - 3) // 2
    m.stamp("buildings-base", K.STAMPS["office_door"], dx, y + h - 2)
    m.front(landmark, x, y, w, h, dx, y + h - 1, wy, door_w=3)


def works(
    m: MapCanvas, x: int, y: int, w: int, h: int = 8, walls: str = "brick", top: str = "brown", bay: str = "green",
    stack: bool = True, teeth: bool = False, landmark: str | None = None,
) -> None:
    """A mill or a warehouse: steel windows, a loading bay, a smokestack.
    ``teeth`` gives it a weaving shed's roof, glass to the north light; ``w``
    is then a multiple of three."""
    if w < 7 or h < 6 or (teeth and w % 3):
        raise ValueError(f"works of {w}x{h} are too small, or their teeth do not fit")
    claim(m, x, y, w, h)
    wy, foot = y + h - 5, y + h - 2
    if teeth:
        for r in range(wy - y):
            for i in range(w):
                m.set("buildings-top", x + i, y + r, K.cell("sawtooth", i % 3, 0 if r == 0 else 2 if r == wy - y - 1 else 1))
    else:
        flat_roof(m, x, y, w, wy - y - 1)
        cornice(m, top, x, wy - 1, w)
    wall(m, walls, x, wy, w, 5)
    bx = x + w - 4
    for c in bays(w, 2):
        window(m, "steel", walls, x + c, wy, low=False)
    dx = x + (1 if w < 9 else 3)
    for c in bays(w - 4, 2) if w >= 9 else []:
        if x + c + 1 < dx or x + c > dx + 1:
            window(m, "steel", walls, x + c, foot, low=True)
    m.stamp("buildings-base", K.STAMPS["door_double_green"], dx, foot)
    hang(m, f"bay_door_{bay}", bx, foot - 1)
    if stack:
        m.over("smokestack", x + w - 3, wy - 8)
        m.anchor_px("smoke", (x + w - 2) * T, (wy - 8) * T, mode="always")
    m.front(landmark, x, y, w, h, dx, y + h - 1, wy)


def gym(m: MapCanvas, x: int, y: int, w: int = 7, h: int = 10, walls: str = "tan", top: str = "brown", landmark: str | None = None) -> None:
    """The big blank box beside a school: brick to the sky, a strip of high
    windows, two green doors nobody but the band uses."""
    if w < 6 or h < 7:
        raise ValueError(f"a gym of {w}x{h} is too small")
    claim(m, x, y, w, h)
    flat_roof(m, x, y, w, 2)
    cornice(m, top, x, y + 2, w)
    wall(m, walls, x, y + 3, w, h - 3)
    for c in bays(w, 2):
        window(m, "steel", walls, x + c, y + 3, low=False)
    dx = x + (w - 2) // 2
    m.stamp("buildings-base", K.STAMPS["door_double_green"], dx, y + h - 2)
    if landmark:
        m.front(landmark, x, y, w, h, dx, y + h - 1, y + 3)


def firehouse(m: MapCanvas, x: int, y: int, w: int = 8, h: int = 7, landmark: str | None = None) -> None:
    """Two red bays, each its own front, under rooms for the crew."""
    if w != 8 or h < 6:
        raise ValueError("the firehouse is eight tiles wide and at least six deep")
    claim(m, x, y, w, h)
    wy, foot = y + h - 5, y + h - 3
    flat_roof(m, x, y, w, wy - y - 1)
    cornice(m, "cream", x, wy - 1, w)
    wall(m, "brick", x, wy, w, 5)
    for c in bays(w):
        window(m, "arch", "brick", x + c, wy, low=False)
    for bx in (x, x + 5):
        hang(m, "bay_door_red", bx, foot)
        m.front(landmark, x, y, w, h, bx, y + h - 1, wy, door_w=3)
    hang(m, "lantern", x + 3, foot)
    hang(m, "lantern", x + 4, foot)


def church(
    m: MapCanvas, x: int, y: int, w: int = 8, h: int = 7, material: str = "white", roof: str = "slate",
    tower: str = "m", landmark: str | None = None,
) -> None:
    """A nave of stained glass under a deep roof, and a steeple with the
    door in it, eleven tiles tall: it rises ``11 - h`` rows past ``y``.
    ``material`` is ``white`` (clapboard) or ``ashlar``; ``tower`` stands in
    the middle or at the west end (``"l"``)."""
    if w < 6 or h < 6:
        raise ValueError("a church needs w >= 6 and h >= 6")
    claim(m, x, y, w, h)
    wy = y + h - 3
    pitched_roof(m, roof, x, y, w, h - 3)
    wall(m, material, x, wy, w, 3)
    cx = x + ((w - 2) // 2 if tower == "m" else 0)
    for c in bays(w):
        if x + c not in (cx, cx + 1):
            m.stamp("buildings-base", K.STAMPS[f"win_lancet_{material}_lo"], x + c, wy + 1)
    top = y + h - 11
    name = f"steeple_{material}"
    for r, c, g in K.STAMPS[name].cells():
        if r >= 6:
            m.set("buildings-base", cx + c, top + r, g)
            m.set("buildings-top", cx + c, top + r, 0)
    m.over(name, cx, top, range(6))
    m.front(landmark, x, y, w, h, cx, y + h - 1, wy)


def temple(m: MapCanvas, x: int, y: int, landmark: str | None = None) -> None:
    """The mandir, 8x10: three towers over a carved hall. People may walk
    behind the towers; the hall and the ground under them are solid."""
    whole(m, "temple", x, y, roof_rows=5, solid_from=3)
    m.front(landmark, x, y + 3, 8, 7, x + 3, y + 9, y + 5)


def mill_ruin(m: MapCanvas, x: int, y: int, landmark: str | None = None) -> None:
    """The burnt mill's one wall, 10x6. One goes in anywhere; people stop
    before its middle, where the arches are behind them."""
    whole(m, "mill_ruin", x, y, roof_rows=2, solid_from=4)
    m.ruins.add(m.footprints[-1])
    m.front(landmark, x, y, 10, 6, x + 4, y + 5, y + 3)


def station(m: MapCanvas, x: int, y: int, landmark: str | None = None, name: str = "station") -> None:
    """The old station, 10x9: five tall bays under a hipped tile roof, or the
    smaller town's ``depot``, without the clock."""
    whole(m, name, x, y, roof_rows=5, solid_from=2, eaves=5)
    m.front(landmark, x, y, 10, 9, x + 4, y + 8, y + 5)


def la_finca(m: MapCanvas, x: int, y: int, landmark: str | None = None) -> None:
    """La Finca, 9x7, its sign painted on the parapet and two lit windows."""
    whole(m, "la_finca", x, y, roof_rows=1, solid_from=1)
    m.front(landmark, x, y, 9, 7, x + 3, y + 6, y + 3, door_w=3)
