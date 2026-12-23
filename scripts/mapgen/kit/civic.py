"""The election's furniture. The runtime tints the pale parts of the yard
sign, the banner and the bunting with a colour from the scenario, so those
are painted almost white and never carry a colour of their own."""

from __future__ import annotations

from functools import partial

from .brush import INK, Art, ramp
from .piece import Piece, post, prop
from .plants import TIMBER
from .street import BLUE, BRICKRED, CREAM, IRON, MUSTARD, PINE, SLATE, STEEL

CLOTH = ramp("#c9c4b8", "#eae6da", "#f7f4ea", "#fffdf6")


def yard_board() -> Art:
    """The board of a lawn sign. It hangs in the tile above its stake."""
    a = Art(16, 16)
    a.box(2, 6, 12, 9, CLOTH[2])
    a.row(6, 2, 13, CLOTH[3])
    a.row(14, 2, 13, CLOTH[1])
    a.row(9, 4, 11, CLOTH[0])
    a.row(11, 5, 10, CLOTH[0])
    a.outline()
    return a


def yard_post() -> Art:
    a = Art(16, 16)
    for x in (4, 10):
        a.col(x, 0, 8, STEEL[2])
        a.col(x + 1, 0, 8, STEEL[0])
    a.ground(3, 12, 9)
    return a


def vote_sign() -> Art:
    """The board outside a polling place: a ballot going into its box."""
    a = Art(16, 32)
    a.col(3, 10, 28, TIMBER[2])
    a.col(4, 10, 28, TIMBER[0])
    a.col(11, 10, 28, TIMBER[2])
    a.col(12, 10, 28, TIMBER[0])
    a.slab(1, 5, 14, 17, CREAM)
    a.box(4, 13, 8, 6, BLUE[1])
    a.row(13, 4, 11, BLUE[2])
    a.row(13, 6, 9, INK)
    a.box(6, 7, 4, 6, CREAM[3])
    a.col(5, 7, 12, SLATE[3])
    a.col(10, 7, 12, SLATE[3])
    a.row(6, 5, 10, SLATE[3])
    for x, y in ((7, 9), (8, 10), (9, 8)):
        a.dot(x, y, BRICKRED[1])
    a.outline()
    a.ground(2, 13, 30)
    return a


def ballot_box() -> Art:
    """A steel box on a stand, a slot in the lid, a seal on the side."""
    a = Art(16, 16)
    a.slab(3, 2, 10, 8, BLUE)
    a.row(1, 3, 12, BLUE[3])
    a.row(2, 3, 12, BLUE[2])
    a.row(1, 6, 9, INK)
    a.box(6, 5, 4, 3, CREAM[2])
    a.dot(7, 6, BRICKRED[1])
    a.dot(8, 6, BRICKRED[1])
    a.box(4, 10, 2, 4, IRON[1])
    a.box(10, 10, 2, 4, IRON[1])
    a.outline()
    a.ground(3, 13, 15, rows=1)
    return a


def stanchion() -> Art:
    a = Art(16, 16)
    a.box(7, 3, 2, 10, MUSTARD[1])
    a.col(7, 3, 12, MUSTARD[2])
    a.box(6, 2, 4, 2, MUSTARD[2])
    a.box(5, 13, 6, 1, MUSTARD[1])
    a.outline()
    a.ground(5, 11, 15, rows=1)
    return a


def rope() -> Art:
    a = Art(16, 16)
    for x in range(16):
        y = 5 + round(3.4 * (1 - ((x - 7.5) / 8) ** 2))
        a.dot(x, y - 1, BRICKRED[2])
        a.dot(x, y, BRICKRED[1])
        a.dot(x, y + 1, BRICKRED[0])
    return a


def banner(cloth=CLOTH) -> Art:
    """A hanging banner on a rod."""
    a = Art(16, 32)
    a.row(1, 2, 13, MUSTARD[2])
    a.row(2, 2, 13, MUSTARD[0])
    a.box(4, 3, 8, 24, cloth[2])
    a.col(4, 3, 26, cloth[3])
    a.col(7, 4, 26, cloth[1])
    a.col(11, 3, 26, cloth[0])
    for i in range(4):  # a swallow tail
        a.dot(7 - i // 2, 26 - i, None)
    for y, x0, x1 in ((27, 4, 6), (27, 9, 11), (28, 4, 5), (28, 10, 11)):
        a.row(y, x0, x1, cloth[1])
    a.outline()
    return a


def bunting() -> Art:
    """One tile of flags on a string; repeat it along a wall."""
    a = Art(16, 16)
    for x in range(16):
        a.dot(x, 1 if x % 8 in (0, 7) else 2, INK)
    for x0 in (1, 9):
        for i in range(5):
            a.row(3 + i, x0 + (i + 1) // 2, x0 + 5 - (i + 1) // 2, CLOTH[2] if i else CLOTH[3])
        a.dot(x0 + 4, 4, CLOTH[1])
        a.dot(x0 + 4, 5, CLOTH[1])
    a.outline()
    return a


def festoon() -> Art:
    """One tile of a string of paper flags across a square."""
    a = Art(16, 16)
    for x in range(16):
        a.dot(x, 1 if x in (0, 15) else 2 if x in (1, 2, 13, 14) else 3, INK)
    for x0, y0, r in ((1, 3, BRICKRED), (6, 4, MUSTARD), (11, 3, PINE)):
        a.box(x0, y0, 4, 6, r[2])
        a.col(x0 + 3, y0, y0 + 5, r[1])
        a.dot(x0 + 1, y0 + 2, CREAM[2])
        a.dot(x0 + 2, y0 + 3, CREAM[2])
        a.dot(x0, y0 + 6, r[1])
        a.dot(x0 + 2, y0 + 6, r[1])
    return a


def festoon_post() -> Art:
    a = Art(16, 48)
    a.box(7, 3, 2, 42, TIMBER[1])
    a.col(7, 3, 44, TIMBER[3])
    a.disc(8, 2.5, 2, 2, MUSTARD[2])
    a.outline()
    a.ground(5, 11, 46)
    return a


def brazier() -> Art:
    """An iron basket on three legs, lit on results night."""
    a = Art(16, 16)
    a.row(5, 3, 12, IRON[3])
    for i in range(4):
        a.row(6 + i, 3 + i // 2, 12 - i // 2, IRON[1])
    for x in (5, 8, 10):
        a.col(x, 6, 9, IRON[0])
    a.line(5, 10, 3, 14, IRON[2])
    a.line(10, 10, 12, 14, IRON[1])
    a.box(5, 4, 6, 1, TIMBER[0])
    a.outline()
    a.ground(3, 13, 15, rows=1)
    return a


PIECES: list[Piece] = [
    Piece("yard_board", yard_board, "the lawn sign's board, tinted at runtime", "mount"),
    Piece("yard_post", yard_post, "the lawn sign's stakes", "flat"),
    post("vote_sign", vote_sign, "outside the polling place"),
    prop("ballot_box", ballot_box, "beside the polling place door"),
    prop("stanchion", stanchion, "one end of the queue's rope"),
    Piece("rope_h", rope, "the rope between two stanchions", "flat"),
    Piece("banner_plain", banner, "hangs on a civic front, tinted at runtime", "mount"),
    Piece("bunting_h", bunting, "one tile of flags, tinted at runtime", "mount"),
    *[Piece(f"banner_{name}", partial(banner, cloth), "hung on a wall all year; museums, halls", "mount") for name, cloth in (("wine", BRICKRED), ("pine", PINE), ("gold", MUSTARD))],
    Piece("festoon", festoon, "one tile of paper flags on a string; hang it over a square", "roof"),
    post("festoon_post", festoon_post, "holds one end of the string of flags"),
    prop("brazier", brazier, "a fire on the green, lit on results night"),
]
