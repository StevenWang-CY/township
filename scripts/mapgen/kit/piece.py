"""What the registry knows about a piece of the kit."""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass, field
from functools import cached_property

from .brush import Art, T

#: x, y, w, h in texels from the piece's top-left corner.
Box = tuple[int, int, int, int]


@dataclass(frozen=True)
class Seat:
    """Where someone's feet go to use a piece. The town lifts a sitter's body
    a few texels, so a seat is on the ground just in front of the furniture."""

    x: int
    y: int
    facing: str
    role: str = "bench"


@dataclass(frozen=True)
class Piece:
    """One drawing and how it behaves on a map.

    ``kind`` is ``prop`` (stands on the ground, people pass in front and
    behind), ``tree`` (planted by its foot, moved by the wind), ``vehicle``,
    ``flat`` (lies on the ground), ``wall`` (part of a building's face),
    ``mount`` (hung on a wall, which still shows behind it) or ``roof``.
    ``solid`` is what a walker cannot enter; None means walk straight over.
    """

    name: str
    paint: Callable[[], Art]
    use: str
    kind: str = "prop"
    solid: Box | None = None
    seats: tuple[Seat, ...] = field(default=())

    @cached_property
    def art(self) -> Art:
        art = self.paint()
        if art.w % T or art.h % T:
            raise ValueError(f"{self.name} is {art.w}x{art.h}, not a whole number of tiles")
        return art

    @property
    def size(self) -> tuple[int, int]:
        """Width and height in tiles."""
        return self.art.w // T, self.art.h // T


def footing(art: Art, depth: float = 0.55, inset: int = 1) -> Box:
    """The ground a standing thing takes up: its full width, and the lower
    part of its height (all of anything ankle high)."""
    cols = [x for x in range(art.w) if any(art.solid(x, y) for y in range(art.h))]
    rows = [y for y in range(art.h) if any(art.solid(x, y) for x in range(art.w))]
    x0, x1, y0, y1 = cols[0], cols[-1], rows[0], rows[-1]
    tall = y1 - y0 + 1
    deep = min(tall, max(8, round(tall * depth)))
    return x0 + inset, y1 - deep + 1, x1 - x0 + 1 - 2 * inset, deep


def prop(name: str, paint: Callable[[], Art], use: str, *, solid: Box | None | str = "auto", seats: tuple[Seat, ...] = (), depth: float = 0.55) -> Piece:
    """A piece that stands on the ground, with a footing worked out for it."""
    box = footing(paint(), depth) if solid == "auto" else solid
    return Piece(name, paint, use, "prop", box, seats)  # type: ignore[arg-type]


def post(name: str, paint: Callable[[], Art], use: str) -> Piece:
    """Something tall on a thin leg: only the leg is in anyone's way."""
    art = paint()
    foot = max(y for y in range(art.h) if any(art.solid(x, y) for x in range(art.w)))
    cols = [x for x in range(art.w) if art.solid(x, foot)]
    return Piece(name, paint, use, "prop", (cols[0], foot - 5, cols[-1] - cols[0] + 1, 6))


def flat(name: str, paint: Callable[[], Art], use: str) -> Piece:
    return Piece(name, paint, use, "flat")
