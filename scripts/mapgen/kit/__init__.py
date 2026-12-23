"""The art kit: everything in town that is drawn at the residents' scale.

Each module paints a family of pieces and lists them in ``PIECES``. This
package gives every piece a permanent place on the sheet (rows 30 and down)
and hands out tile ids:

    from mapgen import kit as K
    K.STAMPS["bench"]            # a TileStamp, ready for m.stamp(...)
    K.cell("wall_brick", 1, 2)   # one tile of a set: column 1, row 2
    K.PIECES["bench"].solid      # what walkers bump into, in texels

``ids.json`` remembers where each piece lives. It is only ever added to: a
new piece takes the first free space below the old ones, a piece that is
removed from the code keeps its place, and nothing is renumbered, so a map
drawn last year still means what it meant.

The sheet is bound in pages of 256 rows, each a picture of its own, because
that is as tall as an old phone will hold; the numbers run straight on from
one to the next. The last page is not the kit's: it holds the ground painted
for one town (``ground/``), and is packed afresh whenever the maps are made.

Colours are painted as they will be seen. ``seasons.py`` maps every colour
of the kit to itself, except the leaves and petals of ``foliage.py``, which
follow the year.
"""

from __future__ import annotations

import json
import math
from collections import Counter
from functools import cache
from pathlib import Path

from ..grade import rgb_to_lch
from ..tiles import TileStamp
from . import (
    civic,
    dover,
    fences,
    fields,
    foliage,
    ground,
    harlow,
    landmarks,
    lots,
    montclair,
    parsippany,
    plants,
    porches,
    rail,
    randolph,
    roads,
    roofs,
    shops,
    square,
    street,
    trees,
    vehicles,
    village,
    walls,
    whole,
    yard,
)
from .brush import RGB, T, hx
from .piece import Piece

FIRSTGID = 10001
COLUMNS = 10
#: Rows 0-29 are the first township-modern sheet. The kit starts below it.
FIRST_ROW = 30
PAGE_ROWS = 256
#: Every page, by the name of its picture.
PAGES = ("township-modern", "township-places", "township-ground")
#: Where the painted ground starts: the kit never reaches it. Its page is
#: wider, for there is a lot of it and nobody reads it by eye.
GROUND_ROW = 2 * PAGE_ROWS
GROUND_COLUMNS = 64
IDS_PATH = Path(__file__).with_name("ids.json")

#: Every family of pieces, in the order they were given their places.
FAMILIES = {
    "vehicles": vehicles, "trees": trees, "plants": plants, "street": street, "yard": yard, "square": square,
    "fences": fences, "walls": walls, "roofs": roofs, "shops": shops, "ground": ground, "fields": fields, "roads": roads,
    "civic": civic, "landmarks": landmarks, "whole": whole, "rail": rail, "dover": dover, "porches": porches,
    "lots": lots, "montclair": montclair, "parsippany": parsippany, "randolph": randolph, "village": village, "harlow": harlow,
}
PIECES: dict[str, Piece] = {}
for _module in FAMILIES.values():
    for _piece in _module.PIECES:
        if _piece.name in PIECES:
            raise ValueError(f"two pieces called {_piece.name!r}")
        PIECES[_piece.name] = _piece


def allocate(known: dict[str, list[int]]) -> dict[str, list[int]]:
    """``known`` plus a place for every new piece: name -> [first id, w, h].
    A piece is always one rectangle on one page, so the sheet can be read by
    eye."""
    ids = dict(known)
    taken = {
        (first // COLUMNS + j, first % COLUMNS + i)
        for first, w, h in ids.values() for j in range(h) for i in range(w)
    }
    row0 = FIRST_ROW
    for name, piece in sorted(PIECES.items(), key=lambda kv: kv[1].size[::-1], reverse=True):  # tall ones first pack tightest
        w, h = piece.size
        if name in ids:
            if ids[name][1:] != [w, h]:
                raise ValueError(f"{name} changed size to {w}x{h}; give the new drawing a new name")
            continue
        row = row0
        while True:
            col = next(
                (c for c in range(COLUMNS - w + 1) if all((row + j, c + i) not in taken for j in range(h) for i in range(w))), None
            ) if row % PAGE_ROWS + h <= PAGE_ROWS else None
            if col is not None:
                break
            row += 1
        if row + h > GROUND_ROW:
            raise ValueError("the kit has filled its pages: give it another before the ground's")
        ids[name] = [row * COLUMNS + col, w, h]
        taken |= {(row + j, col + i) for j in range(h) for i in range(w)}
        while all((row0, c) in taken for c in range(COLUMNS)):
            row0 += 1
    return ids


IDS: dict[str, list[int]] = allocate(json.loads(IDS_PATH.read_text()) if IDS_PATH.exists() else {})
#: Rows the kit needs.
ROWS = max(first // COLUMNS + h for first, _, h in IDS.values())


def page_at(gid: int) -> tuple[int, int, int]:
    """Which page a gid is on, and its row and column there."""
    at = gid - FIRSTGID
    if at >= GROUND_ROW * COLUMNS:
        return (len(PAGES) - 1, *divmod(at - GROUND_ROW * COLUMNS, GROUND_COLUMNS))
    row, col = divmod(at, COLUMNS)
    return row // PAGE_ROWS, row % PAGE_ROWS, col


def cell(name: str, col: int = 0, row: int = 0) -> int:
    """The gid of one tile of a piece."""
    first, w, h = IDS[name]
    if not (0 <= col < w and 0 <= row < h):
        raise ValueError(f"{name} is {w}x{h}; it has no tile ({col}, {row})")
    return FIRSTGID + first + row * COLUMNS + col


def _empty(piece: Piece, col: int, row: int) -> bool:
    return all(piece.art.get(col * T + x, row * T + y)[3] == 0 for y in range(T) for x in range(T))


def _stamp(piece: Piece) -> TileStamp:
    w, h = piece.size
    return TileStamp(piece.name, tuple(tuple(0 if _empty(piece, c, r) else cell(piece.name, c, r) for c in range(w)) for r in range(h)))


#: Every piece as a stamp of gids; tiles with nothing on them are 0.
STAMPS: dict[str, TileStamp] = {name: _stamp(piece) for name, piece in PIECES.items()}

#: What some colours become after dark, for a lamp that is lit or a room with
#: someone in it: (painted, lit). The runtime repaints with this table.
LIT: tuple[tuple[RGB, RGB], ...] = (
    (vehicles.HEADLAMP, hx("#fff3cd")),
    (vehicles.TAILLAMP, hx("#e2705c")),
    (vehicles.CABIN, hx("#e8b770")),
    (vehicles.CABIN_GLINT, hx("#f8dca0")),
    (street.GLASS[0], hx("#c98c50")),
    (street.GLASS[1], hx("#f0ba6c")),
    (street.GLASS[2], hx("#fbdf9f")),
    (hx("#3c4a55"), hx("#cf9550")),
    (hx("#34404b"), hx("#e3ae63")),
)


def write_ids() -> None:
    rows = ",\n".join(f' "{name}": {json.dumps(place)}' for name, place in IDS.items())
    IDS_PATH.write_text("{\n" + rows + "\n}\n")


def _fixed() -> set[RGB]:
    """Colours something else looks up by value: leaves, lamps, glass."""
    return set(foliage.families("summer")) | {c for pair in LIT for c in pair[:1]}


@cache
def palette(avoid: frozenset[RGB] = frozenset()) -> dict[RGB, RGB]:
    """Painted colour -> the colour that ships.

    Outlines and mixed tones make hundreds of near twins; those too close to
    tell apart become one. ``avoid`` holds the colours of the older art, which
    the grade still has to change: no colour of the kit may be one of them,
    so a clash is moved by a single level of blue."""
    seen: Counter[RGB] = Counter()
    for piece in PIECES.values():
        seen.update(p[:3] for p in piece.art.px if p[3])
    fixed = _fixed()
    clash = fixed & avoid
    if clash:
        raise ValueError(f"leaf or lamp colours already used by the older sheets: {sorted(clash)}")
    kept: list[tuple[RGB, tuple[float, float, float]]] = [(c, _lab(c)) for c in sorted(fixed)]
    out: dict[RGB, RGB] = {c: c for c in fixed}
    for colour, _ in sorted(seen.items(), key=lambda kv: (-kv[1], kv[0])):
        if colour in out:
            continue
        here = _lab(colour)
        twin = min((k for k in kept if k[0] not in fixed), key=lambda k: math.dist(k[1], here), default=None)
        if twin and math.dist(twin[1], here) < TWIN:
            out[colour] = twin[0]
            continue
        ship = colour
        while ship in avoid or ship in fixed:
            ship = (ship[0], ship[1], ship[2] + 1 if ship[2] < 255 else ship[2] - 1)
        out[colour] = ship
        kept.append((ship, here))
    return out


#: Two colours closer than this in OKLab are one colour.
TWIN = 0.02


def _lab(c: RGB) -> tuple[float, float, float]:
    light, chroma, hue = rgb_to_lch(c)
    return light, chroma * math.cos(math.radians(hue)), chroma * math.sin(math.radians(hue))


def shipped(colour: RGB, avoid: frozenset[RGB]) -> RGB:
    """The colour that ships for one mixed outside the kit: a twin the kit
    has already, or itself, kept clear of the older art."""
    table = palette(avoid)
    if colour in table:
        return table[colour]
    here = _lab(colour)
    twin = min(_ships(avoid), key=lambda k: math.dist(k[1], here))
    if math.dist(twin[1], here) < TWIN:
        return twin[0]
    fixed = _fixed()
    while colour in avoid or colour in fixed:
        colour = (colour[0], colour[1], colour[2] + 1 if colour[2] < 255 else colour[2] - 1)
    return colour


@cache
def _ships(avoid: frozenset[RGB]) -> list[tuple[RGB, tuple[float, float, float]]]:
    fixed = _fixed()
    return [(c, _lab(c)) for c in sorted(set(palette(avoid).values()) - fixed)]


def paint(pages, avoid: frozenset[RGB]) -> None:
    """Paint every piece in its place on the kit's pages (PIL pictures)."""
    ship = palette(avoid)
    pixels = [page.load() for page in pages]
    for name, piece in PIECES.items():
        first, _, _ = IDS[name]
        row = first // COLUMNS
        x0, y0 = first % COLUMNS * T, row % PAGE_ROWS * T
        art, on = piece.art, pixels[row // PAGE_ROWS]
        for y in range(art.h):
            for x in range(art.w):
                r, g, b, alpha = art.px[y * art.w + x]
                if alpha:
                    on[x0 + x, y0 + y] = (*ship[r, g, b], alpha)
