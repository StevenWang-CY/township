"""What each tile of ground is to someone walking on it.

One list for everybody who asks: the layout's helpers, the walkability grid
(``nav.py``), and the table the game reads (``export_road_gids.py``). Painted
ground says the same of itself, tile by tile, and is counted in.
"""

from __future__ import annotations

from . import kit as K
from . import moderntiles as M
from . import tiles as R
from .ground_page import Tiles
from .tiles import Blob


def blob_gids(blob: Blob) -> set[int]:
    """Every gid an autotile can paint inside its patch (fringes lie on the
    neighbouring ground, so they are left out)."""
    out: set[int] = set(blob.fill)
    for value in blob.edge_tiles().values():
        out |= {value} if isinstance(value, int) else set(value)
    return (out | set(blob.thin.values()) | set(blob.inner.values())) - {0}


def pieces(*names: str) -> set[int]:
    return {g for name in names for _, _, g in K.STAMPS[name].cells()}


_STONE = {g for b in M.PAVEMENTS.values() for g in blob_gids(b)}
GRASS = frozenset(blob_gids(M.MEADOW))
DARK_GRASS = frozenset(blob_gids(M.GRASS_DARK))
PATH = frozenset(blob_gids(M.PATH))
#: Ground a lawn may be seen through: nothing, or one of the grasses.
LAWN = GRASS | DARK_GRASS
#: Hard ground a path runs into without an edge between them.
HARD = Tiles(_STONE | pieces("deck", "platform", "pavers", "bridge"), "s")
#: Everything walked on as pavement.
PAVED = Tiles(_STONE | PATH | blob_gids(R.COBBLE_PAD) | {*R.COBBLE_FILL, *R.PLAZA_COBBLE_FILL} | pieces("deck", "platform", "pavers"), "s")
#: Where a street may be crossed.
CROSSINGS = Tiles(pieces("zebra_h", "zebra_v", "track_crossing"), "x")
ASPHALT = Tiles(
    blob_gids(M.ASPHALT) | {K.cell(n) for n in ("dash_h", "dash_v", "dash_edge_h", "dash_edge_v", "bay", "drain", "manhole", "stall_w", "stall_n", "stall_nw")},
    "r",
)
WATER = Tiles(blob_gids(M.WATER), "w")
ROUGH = Tiles(pieces("ballast", "track"), "b")
#: What lies so flat on ``deco-below`` that people stand on it.
FLAT = frozenset(
    pieces("steps", "stoop", "doormat", "crack", "weeds_a", "weeds_b", "chalk", "chalk_half", "base", *(f"shade_{part}" for part in K.ground.SHADES))
    | {K.cell(name) for name in ("flowers_a", "flowers_b", "flowers_c")} | {*M.CLOVER, *M.LITTER}
    | {K.cell("bridge", col, row) for col in range(3) for row in (1, 2)}
)
