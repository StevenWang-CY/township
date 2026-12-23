"""What hides people.

Everything that stands is drawn in order of its foot, so whatever has its foot
further south is drawn over whoever stands behind it, and roofs are drawn over
everybody. ``Cover`` knows every picture on the map texel by texel and says
how much of someone standing at a point could not be seen. Faces are what the
town is about: no lamp, leaf, sign or awning may be in front of one.
"""

from __future__ import annotations

import json
from collections.abc import Callable
from functools import cache
from pathlib import Path

from . import kit as K
from .canvas import MapCanvas, T
from .dressing import MOUNTS, STANDING
from .kit.piece import Piece
from .tiles import FLIP_H, GID_MASK

PROP_ART = Path(__file__).resolve().parents[2] / "frontend/src/game/town/propArt.json"
#: Half a resident's width, how tall they are, how much of that is face.
HALF, TALL, FACE = 7, 29, 14
#: The share of a face, and of a whole figure, that may be behind something.
FACE_HIDDEN, BODY_HIDDEN = 0.08, 0.42

Rows = tuple[int, ...]


def _rows(w: int, h: int, solid: Callable[[int, int], bool]) -> Rows:
    """A picture as one number to a row, a bit to a texel."""
    return tuple(sum(1 << x for x in range(w) if solid(x, y)) for y in range(h))


@cache
def _piece(name: str, mirror: bool = False) -> Rows:
    art = K.PIECES[name].art
    return _rows(art.w, art.h, lambda x, y: art.solid(art.w - 1 - x if mirror else x, y))


@cache
def _lamp() -> tuple[int, Rows]:
    drawn = json.loads(PROP_ART.read_text())["lamp"]["rows"]
    return len(drawn[0]), _rows(len(drawn[0]), len(drawn), lambda x, y: drawn[y][x] != ".")


@cache
def _homes() -> dict[int, tuple[Piece, int, int]]:
    """Which piece each of the kit's tiles is cut from."""
    out = {}
    for name, (first, w, h) in K.IDS.items():
        if name in K.PIECES:
            for r in range(h):
                for c in range(w):
                    out[K.FIRSTGID + first + r * K.COLUMNS + c] = (K.PIECES[name], c, r)
    return out


@cache
def tile_rows(gid: int) -> Rows:
    """The solid texels of one tile. A tile from the older sheets counts as
    solid all over."""
    home = _homes().get(gid & GID_MASK)
    if home is None:
        return ((1 << T) - 1,) * T
    piece, c, r = home
    flip = bool(gid & FLIP_H)
    return _rows(T, T, lambda x, y: piece.art.solid(c * T + (T - 1 - x if flip else x), r * T + y))


class Cover:
    """The pictures standing on a finished map."""

    def __init__(self, m: MapCanvas) -> None:
        self.m = m
        #: (left, top, foot, width, rows, name)
        self.things: list[tuple[int, int, float, int, Rows, str]] = []
        for a in m.anchors:
            props, x, y = a["props"], a["x"], a["y"]
            kind = props["kind"]
            if kind in ("tree", "prop"):
                name, mirror = props["stamp"], "mirror" in props
                art = K.PIECES[name].art
                self._add(x, y, float(props.get("foot", y)), art.w, _piece(name, mirror), name)
            elif kind == "lamp":
                w, rows = _lamp()
                self._add(x, y, y, w, rows, "lamp")
            elif kind == "yardsign":
                self._add(x, y - T, y, T, _piece("yard_board"), "yard sign")

    def _add(self, x: float, y: float, foot: float, w: int, rows: Rows, name: str) -> None:
        self.things.append((int(x - w / 2), int(y - len(rows)), foot, w, rows, name))

    def over(self, px: float, py: float, tall: int = TALL, half: int = HALF, but: str = "") -> tuple[float, float, str]:
        """How much of a face and of a figure at (px, py) is out of sight,
        and behind what. ``but`` names a thing that does not count."""
        x0, y0 = round(px) - half, round(py) - tall
        rows = [0] * tall
        who = ""
        most = 0
        window = (1 << 2 * half) - 1
        for left, top, foot, w, bits, name in self.things:
            if foot <= py or name == but or left >= x0 + 2 * half or left + w <= x0 or top >= y0 + tall or top + len(bits) <= y0:
                continue
            seen = 0
            for r in range(max(0, top - y0), min(tall, top + len(bits) - y0)):
                line = bits[y0 + r - top]
                cut = (line >> (x0 - left) if x0 >= left else line << (left - x0)) & window
                rows[r] |= cut
                seen += cut.bit_count()
            if seen > most:
                most, who = seen, name
        for r in range(tall):
            y = y0 + r
            for tx in range(x0 // T, (x0 + 2 * half - 1) // T + 1):
                g = self.m.get("buildings-top", tx, y // T)
                if g <= 0 or g & GID_MASK in MOUNTS or g & GID_MASK in STANDING:
                    continue
                line, left = tile_rows(g)[y % T], tx * T
                cut = (line >> (x0 - left) if x0 >= left else line << (left - x0)) & window
                if cut & ~rows[r]:
                    who = who or "a roof"
                rows[r] |= cut
        face = sum(v.bit_count() for v in rows[:FACE]) / (FACE * 2 * half)
        return face, sum(v.bit_count() for v in rows) / (tall * 2 * half), who

    def hidden(self, px: float, py: float) -> str:
        """What keeps someone at (px, py) from being seen, or nothing."""
        face, body, who = self.over(px, py)
        return who if face > FACE_HIDDEN or body > BODY_HIDDEN else ""
