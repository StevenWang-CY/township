"""The towns of the District Atlas: each as the two or three buildings you
would know it by, at their real size, behind a stretch of its own street.

``VIGNETTES`` has one for every town that has been drawn; any other gets a hall
and a couple of shops (``plain``). A vignette is given the canvas and the top
left tile of its place, ``PAD_W`` x ``PAD_H`` (``atlas_land.py``). Its people
stand along the street in front of it, so nothing is put in the middle of
that.
"""

from __future__ import annotations

from collections.abc import Callable

from . import buildings as B
from . import dressing as D
from . import halls as H
from . import kit as K
from .canvas import MapCanvas


def _put(m: MapCanvas, *things: tuple[str, float, float]) -> None:
    for name, x, y in things:
        D.place(m, name, x, y, anywhere=K.PIECES[name].kind != "tree")


def dover(m: MapCanvas, x: int, y: int) -> None:
    H.station(m, x, y)
    H.la_finca(m, x + 6, y + 2)
    _put(m, ("urn", x + 5, y + 8), ("newsbox", x + 3, y + 9), ("trough", x, y + 9))


def montclair(m: MapCanvas, x: int, y: int) -> None:
    H.whole(m, "bandshell", x + 5, y + 1, roof_rows=3)
    B.shop(m, x, y + 3, 5, 6, "bookshop", walls="timber")
    _put(m, ("cherry", x + 10, y + 5), ("dogwood", x - 1, y - 0), ("azalea", x + 8, y + 8), ("azalea", x + 6, y + 8), ("book_cart", x + 4, y + 8))


def parsippany(m: MapCanvas, x: int, y: int) -> None:
    H.office(m, x + 8, y, 6, 9)
    H.temple(m, x, y - 1)
    _put(m, ("cypress", x + 8, y + 7), ("goose_a", x + 13, y + 9), ("goose_b", x + 12, y + 9), ("trough", x + 1, y + 9))


def randolph(m: MapCanvas, x: int, y: int) -> None:
    H.whole(m, "silo", x + 5, y - 1, roof_rows=5)
    B.barn(m, x, y + 2)
    B.diner(m, x + 6, y + 3, 8, 6, door_at=3)
    _put(m, ("hay_round", x - 1, y + 7), ("horse_a", x + 9, y), ("maple", x + 12, y - 1))


def millbrook_village(m: MapCanvas, x: int, y: int) -> None:
    H.mill_ruin(m, x + 5, y)
    H.whole(m, "smokestack", x + 13, y - 2, roof_rows=5)
    H.whole(m, "wheelhouse", x, y + 2, roof_rows=2)
    _put(m, ("waterwheel", x + 9, y + 4), ("maple", x + 13, y + 5), ("pumpkins", x + 9, y + 8))


def harlow_crossing(m: MapCanvas, x: int, y: int) -> None:
    H.firehouse(m, x + 6, y + 2, 8, 7)
    H.whole(m, "hose_tower", x + 12, y - 1, roof_rows=6)
    B.shop(m, x, y + 3, 6, 6, "pizza", walls="brick")
    m.over("slice_sign", x + 1, y - 1)
    _put(m, ("engine", x + 8, y + 7))


VIGNETTES: dict[str, Callable[[MapCanvas, int, int], None]] = {
    "dover": dover, "montclair": montclair, "parsippany": parsippany, "randolph": randolph,
    "millbrook-village": millbrook_village, "harlow-crossing": harlow_crossing,
}


def plain(m: MapCanvas, x: int, y: int) -> None:
    """A town nobody has drawn yet."""
    H.hall(m, x + 1, y + 1, 7, 8, "brick", cupola=True)
    B.shop(m, x + 9, y + 3, 5, 6, m.rng.choice(("bakery", "cafe", "grocer")), walls=m.rng.choice(("tan", "plaster")))
    _put(m, ("maple", x + 8, y + 5))
