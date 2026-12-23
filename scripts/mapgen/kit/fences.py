"""Fences, drawn from both sides of the corner.

One tile to a piece, keyed like the hedge: ``h`` and ``v`` run on, ``end_*``
close a run, ``corner_*`` turn it. Every fence here comes to a person's waist
or chest, so nobody is hidden by one.
"""

from __future__ import annotations

from functools import partial

from .brush import SHADE, Art
from .piece import prop
from .plants import HEDGE_PIECES, STONE, TIMBER
from .street import CREAM, IRON, STEEL

#: piece -> the sides it is open to, the same shapes as the hedge.
PIECES_OPEN = HEDGE_PIECES


def _open(piece: str) -> str:
    return PIECES_OPEN[piece]


def _done(a: Art) -> Art:
    """Outline, a thread of shade at the foot, and trim to the tile."""
    a.outline()
    out = Art(16, 16)
    for y in range(16):
        for x in range(16):
            out.px[y * 16 + x] = a.get(x + 16, y + 16)
    for x in range(16):
        if out.get(x, 14)[3] == 255 and out.get(x, 15)[3] == 0:
            out.dot(x, 15, SHADE)
    return out


def picket(piece: str) -> Art:
    """White pickets, chest high. The pointed tops are the whole point."""
    a = Art(48, 48)
    o = _open(piece)
    if "w" in o or "e" in o:
        x0 = 16 if "w" in o else 23
        x1 = 31 if "e" in o else 24
        lo, hi = (0 if "w" in o else x0), (47 if "e" in o else x1)
        for y, c in ((21, CREAM[1]), (22, CREAM[0]), (26, CREAM[1]), (27, CREAM[0])):
            a.row(y, lo, hi, c)
        for x in range(17 - 16, 48, 4):
            if lo <= x <= hi - 1:
                a.box(x, 18, 2, 12, CREAM[2])
                a.col(x + 1, 19, 29, CREAM[1])
                a.dot(x, 17, CREAM[3])
    if "n" in o or "s" in o:
        lo, hi = (0 if "n" in o else 17), (47 if "s" in o else 29)
        for y in range(lo, hi + 1):  # end-on: a thin line of caps going away
            a.dot(23, y, CREAM[2] if y % 4 < 2 else CREAM[1])
            a.dot(24, y, CREAM[1] if y % 4 < 2 else CREAM[0])
    if len(set(o) & set("ns")) + len(set(o) & set("we")) < 2 or ("n" in o) != ("s" in o) and ("w" in o) != ("e" in o):
        a.box(22, 16, 4, 14, CREAM[2])  # a post where a run stops or turns
        a.col(25, 17, 29, CREAM[0])
        a.col(22, 17, 29, CREAM[3])
        a.row(16, 22, 25, CREAM[3])
    return _done(a)


def rail(piece: str) -> Art:
    """Split rails on rough posts: a paddock, a yard, the edge of a field."""
    a = Art(48, 48)
    o = _open(piece)
    if "w" in o or "e" in o:
        lo, hi = (0 if "w" in o else 23), (47 if "e" in o else 24)
        for y in (19, 24):
            a.row(y, lo, hi, TIMBER[3])
            a.row(y + 1, lo, hi, TIMBER[2])
            a.row(y + 2, lo, hi, TIMBER[1])
    if "n" in o or "s" in o:
        lo, hi = (0 if "n" in o else 18), (47 if "s" in o else 28)
        a.col(23, lo, hi, TIMBER[2])
        a.col(24, lo, hi, TIMBER[1])
    a.box(22, 16, 4, 14, TIMBER[1])
    a.col(22, 16, 29, TIMBER[2])
    a.col(25, 17, 29, TIMBER[0])
    a.row(16, 22, 25, TIMBER[3])
    return _done(a)


def iron(piece: str) -> Art:
    """Black iron railings with a finial on every other bar."""
    a = Art(48, 48)
    o = _open(piece)
    if "w" in o or "e" in o:
        lo, hi = (0 if "w" in o else 23), (47 if "e" in o else 24)
        for x in range(1, 48, 4):
            if lo <= x <= hi:
                a.col(x, 18, 29, IRON[1])
                a.dot(x, 17, IRON[3])
                a.col(x + 2, 20, 26, IRON[2])
        a.row(19, lo, hi, IRON[2])
        a.row(27, lo, hi, IRON[1])
    if "n" in o or "s" in o:
        lo, hi = (0 if "n" in o else 18), (47 if "s" in o else 28)
        a.col(23, lo, hi, IRON[2])
        a.col(24, lo, hi, IRON[0])
    if o not in ("we", "ns"):
        a.box(22, 16, 3, 14, IRON[1])
        a.col(22, 16, 29, IRON[2])
        a.box(22, 15, 3, 2, IRON[3])
    out = Art(16, 16)
    for y in range(16):
        for x in range(16):
            out.px[y * 16 + x] = a.get(x + 16, y + 16)
    out.ground(0 if "w" in o else 7, 15 if "e" in o else 8, 14, rows=1)
    return out


def link(piece: str) -> Art:
    """Chain link on steel posts, thin enough to see a train through."""
    a = Art(48, 48)
    o = _open(piece)
    wire = (*STEEL[1], 150)
    if "w" in o or "e" in o:
        lo, hi = (0 if "w" in o else 23), (47 if "e" in o else 24)
        for y in range(15, 30):
            for x in range(lo, hi + 1):
                if (x + y) % 4 == 0 or (x - y) % 4 == 0:
                    a.dot(x, y, wire)
        a.row(14, lo, hi, STEEL[2])
        a.row(29, lo, hi, STEEL[0])
        for x in (0, 16, 32):  # a post on the seam of every tile
            if lo <= x <= hi:
                a.col(x, 13, 30, STEEL[1])
    if "n" in o or "s" in o:
        lo, hi = (0 if "n" in o else 14), (47 if "s" in o else 30)
        a.col(23, lo, hi, STEEL[2])
        a.col(24, lo, hi, STEEL[0])
    if o not in ("we", "ns"):
        a.box(22, 12, 3, 19, STEEL[1])
        a.col(22, 12, 30, STEEL[3])
        a.col(24, 13, 30, STEEL[0])
    out = Art(16, 16)
    for y in range(16):
        for x in range(16):
            out.px[y * 16 + x] = a.get(x + 16, y + 15)
    out.ground(0 if "w" in o else 7, 15 if "e" in o else 8, 15, rows=1)
    return out


def stone(piece: str) -> Art:
    """A field wall: stones out of the plough, laid dry, knee to waist."""
    a = Art(48, 48)
    o = _open(piece)
    inside = set()
    if "w" in o or "e" in o:
        inside |= {(x, y) for x in range(0 if "w" in o else 18, 48 if "e" in o else 30) for y in range(20, 30)}
    if "n" in o or "s" in o:
        inside |= {(x, y) for x in range(19, 29) for y in range(0 if "n" in o else 20, 48 if "s" in o else 30)}
    if len(o) == 1:
        inside |= {(x, y) for x in range(18, 30) for y in range(20, 30)}
    for x, y in inside:
        course = y // 5
        shift = (course * 5) % 16
        k = (x + shift) % 16
        cut = 0 if k < 6 else 6 if k < 11 else 11
        edge = k == cut or y % 5 == 4
        tone = STONE[2] if (course + cut) % 3 else STONE[1]
        top = (x, y - 1) not in inside
        a.dot(x, y, STONE[3] if top or (x, y - 2) not in inside else STONE[0] if edge else tone)
    return _done(a)


FENCES = {"picket": picket, "rail": rail, "iron": iron, "link": link, "stone": stone}


_WHAT = {
    "picket": "white pickets, chest high; front gardens",
    "rail": "split rails; paddocks, fields, yards",
    "iron": "iron railings; churchyards, museums, embankments",
    "link": "chain link on steel posts; a plant, a court, the railway's edge",
    "stone": "a dry field wall, knee to waist; lanes and orchards",
}


def _solid(piece: str) -> tuple[int, int, int, int]:
    o = PIECES_OPEN[piece]
    x0, x1 = (0 if "w" in o else 6), (16 if "e" in o else 10)
    y0, y1 = (0 if "n" in o else 7), (16 if "s" in o else 14)
    return x0, y0, x1 - x0, y1 - y0


PIECES = [
    prop(f"fence_{kind}_{piece}", partial(draw, piece), _WHAT[kind], solid=_solid(piece))
    for kind, draw in FENCES.items()
    for piece in PIECES_OPEN
]
