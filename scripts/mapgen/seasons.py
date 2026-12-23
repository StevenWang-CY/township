#!/usr/bin/env python3
"""The palette the towns are drawn in, by season.

Both tile sheets are repainted through an exact colour table before anything
is drawn with them. The table has three parts:

* the older art (all of ``rpg-tileset`` and rows 0-29 of ``township-modern``)
  goes through the grade of ``grade.py``, once, the same all year;
* its lawns, canopies and fruit go to a set of explicit ramps per season:
  the ``R.GRASS`` and ``R.GRASS_LIGHT`` fills, the modern sheet's
  ``GRASS_DARK``, and the rpg tree stamps. Those source colours are read out
  of the actual PNGs, never typed in;
* the art kit (``kit/``, rows 30 and down) is painted in the colours it is
  seen in, so it is *not* in the table and passes through untouched, except
  for its leaves and petals, which ``kit/foliage.py`` lists per season. The
  two sheets share no colour (``kit.palette`` sees to it), so neither half of
  the table can reach the other's art.

Through the year:

* spring: tender yellow-greens, fruit reds go to blossom;
* summer: deeper leaves, fruit on the bough;
* autumn: canopies go amber and rust, lawns to straw and olive;
* winter: canopies drain, lawns lie pale.

``season_for(date)`` maps a calendar date to a season (Mar-May spring,
Jun-Aug summer, Sep-Nov autumn, Dec-Feb winter); ``apply_lut(image,
season)`` remaps a PIL image (cached per image); ``payload()`` is what
``export_window_gids.py`` writes to ``frontend/src/game/seasons.json``.

Run directly to print the table sizes:
    python3 -m scripts.mapgen.seasons
"""

from __future__ import annotations

import datetime
import hashlib
import json
import sys
from array import array
from collections import Counter
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from mapgen import kit as K  # noqa: E402
from mapgen import moderntiles as M  # noqa: E402
from mapgen import tiles as R  # noqa: E402
from mapgen.grade import LCH, RGB, grade, lch_to_rgb, rgb_to_lch  # noqa: E402

REPO_ROOT = Path(__file__).resolve().parents[2]
OUT_JSON = REPO_ROOT / "frontend/src/game/seasons.json"

SEASONS = ("spring", "summer", "autumn", "winter")
#: Season per calendar month (index 0 = January).
BY_MONTH: tuple[str, ...] = (
    "winter",
    "winter",
    "spring",
    "spring",
    "spring",
    "summer",
    "summer",
    "summer",
    "autumn",
    "autumn",
    "autumn",
    "winter",
)

#: Canopy greens are read from these stamps; fruit colours only from the
#: fruit trees (and never from a colour the plain trees also use, so a
#: trunk highlight is not mistaken for fruit).
_TREE_STAMPS = (R.TREE_LIGHT, R.TREE_DARK, R.TREE_SMALL, R.TREE_ROUND_SMALL)
_FRUIT_STAMPS = (R.TREE_FRUIT_A, R.TREE_FRUIT_B, R.TREE_FRUIT_C)


# ---------------------------------------------------------------------------
# sampling
# ---------------------------------------------------------------------------


def _sheet(path: Path):
    from PIL import Image

    return Image.open(path).convert("RGBA")


def _tile_colours(sheet, gids, columns: int, firstgid: int) -> Counter:
    """Opaque colour counts over the given tiles of a sheet."""
    counts: Counter = Counter()
    t = R.TILE_SIZE
    for g in gids:
        row, col = divmod(g - firstgid, columns)
        tile = sheet.crop((col * t, row * t, (col + 1) * t, (row + 1) * t))
        px = tile.load()
        for y in range(t):
            for x in range(t):
                r, gg, b, a = px[x, y]
                if a == 255:
                    counts[(r, gg, b)] += 1
    return counts


def _is_green(c: RGB) -> bool:
    r, g, b = c
    return g >= r + 10 and g >= b - 4


def _is_red(c: RGB) -> bool:
    r, g, b = c
    return r >= g + 40 and r >= b + 40


def sample_sources() -> dict[str, list[RGB]]:
    """The colour families the LUTs are built from, read from the PNGs:
    ``canopy``, ``fruit``, ``grass``, ``grass_light`` and ``grass_dark``
    (each sorted by frequency, most common first)."""
    rpg = _sheet(REPO_ROOT / R.TILESET_IMAGE)
    modern = _sheet(M.page_image())

    def rpg_colours(stamps) -> Counter:
        counts: Counter = Counter()
        for s in stamps:
            counts += _tile_colours(rpg, [g for _, _, g in s.cells()], R.COLS, R.FIRST_GID)
        return counts

    trees = rpg_colours(_TREE_STAMPS)
    fruit_trees = rpg_colours(_FRUIT_STAMPS)
    canopy = trees + fruit_trees
    fruit = Counter({c: n for c, n in fruit_trees.items() if _is_red(c) and c not in trees})
    grass = _tile_colours(rpg, R.GRASS.fill, R.COLS, R.FIRST_GID)
    grass_light = _tile_colours(rpg, R.GRASS_LIGHT.fill, R.COLS, R.FIRST_GID)
    grass_dark = _tile_colours(modern, M.GRASS_DARK.fill, M.MODERN_COLUMNS, M.MODERN_FIRSTGID)

    def ordered(counts: Counter, keep) -> list[RGB]:
        return [c for c, _ in counts.most_common() if keep(c)]

    return {
        "canopy": ordered(canopy, _is_green),
        "fruit": ordered(fruit, lambda c: True),
        "grass": ordered(grass, _is_green),
        "grass_light": ordered(grass_light, _is_green),
        "grass_dark": ordered(grass_dark, _is_green),
    }


# ---------------------------------------------------------------------------
# foliage ramps
# ---------------------------------------------------------------------------

#: ``(lightness, chroma, hue)`` at the darkest and lightest tone of a family.
Ramp = tuple[LCH, LCH]

#: Lawns and canopies, painted per season. Every family keeps its own light
#: order, but the spread inside a lawn is narrower than the source art's: a
#: calm ground is what lets people and doors read first.
FOLIAGE: dict[str, dict[str, Ramp]] = {
    "spring": {
        "canopy": ((0.350, 0.034, 186), (0.760, 0.118, 114)),
        "grass": ((0.716, 0.098, 127), (0.784, 0.108, 116)),
        "grass_light": ((0.752, 0.105, 115), (0.830, 0.104, 104)),
        "grass_dark": ((0.640, 0.088, 136), (0.710, 0.096, 128)),
    },
    "summer": {
        "canopy": ((0.330, 0.036, 180), (0.715, 0.112, 122)),
        "grass": ((0.686, 0.100, 131), (0.755, 0.108, 121)),
        "grass_light": ((0.725, 0.102, 118), (0.800, 0.102, 108)),
        "grass_dark": ((0.610, 0.090, 139), (0.680, 0.098, 132)),
    },
    "autumn": {
        "canopy": ((0.320, 0.040, 40), (0.745, 0.122, 74)),
        "grass": ((0.672, 0.078, 112), (0.742, 0.086, 101)),
        "grass_light": ((0.710, 0.084, 99), (0.785, 0.086, 91)),
        "grass_dark": ((0.600, 0.070, 118), (0.668, 0.078, 108)),
    },
    "winter": {
        "canopy": ((0.350, 0.022, 190), (0.700, 0.040, 118)),
        "grass": ((0.728, 0.040, 104), (0.800, 0.045, 96)),
        "grass_light": ((0.765, 0.045, 96), (0.845, 0.045, 90)),
        "grass_dark": ((0.655, 0.036, 110), (0.725, 0.040, 102)),
    },
}

#: Fruit trees: blossom in spring, fruit through summer and autumn, bare
#: berries in winter. ``(shade, light)``.
FRUIT: dict[str, tuple[LCH, LCH]] = {
    "spring": ((0.755, 0.075, 8), (0.900, 0.034, 20)),
    "summer": ((0.560, 0.110, 36), (0.700, 0.100, 60)),
    "autumn": ((0.500, 0.120, 32), (0.650, 0.120, 52)),
    "winter": ((0.480, 0.040, 40), (0.620, 0.045, 62)),
}


def _along(lo: LCH, hi: LCH, t: float) -> LCH:
    """Ease along a ramp; the hue takes the short way round."""
    turn = (hi[2] - lo[2] + 180) % 360 - 180
    return lo[0] + (hi[0] - lo[0]) * t, lo[1] + (hi[1] - lo[1]) * t, lo[2] + turn * t


def _paint(family: list[RGB], ramp: Ramp) -> list[tuple[RGB, RGB]]:
    """Place each colour of a family on ``ramp`` by its own lightness."""
    tones = {c: rgb_to_lch(c)[0] for c in family}
    lo, hi = min(tones.values()), max(tones.values())
    span = (hi - lo) or 1.0
    return [(c, lch_to_rgb(_along(*ramp, (tone - lo) / span))) for c, tone in tones.items()]


def _build_luts(sources: dict[str, list[RGB]]) -> dict[str, list[tuple[RGB, RGB]]]:
    """Per season, every foliage colour and where it goes. The older lawns
    and trees come first, then the kit's leaves, petals and fruit."""
    out: dict[str, list[tuple[RGB, RGB]]] = {}
    for season in SEASONS:
        pairs: dict[RGB, RGB] = {}
        for family, ramp in FOLIAGE[season].items():
            for src, dst in _paint(sources[family], ramp):
                pairs.setdefault(src, dst)
        for src, dst in _paint(sources["fruit"], FRUIT[season]):
            pairs.setdefault(src, dst)
        for src, dst in K.foliage.table(season):
            if src in pairs:
                raise ValueError(f"{src} is a leaf in the kit and in the older sheets")
            pairs[src] = dst
        out[season] = list(pairs.items())
    return out


SOURCES: dict[str, list[RGB]] = sample_sources()
#: season -> [(from_rgb, to_rgb), ...] for lawns, canopies and fruit.
FOLIAGE_LUTS: dict[str, list[tuple[RGB, RGB]]] = _build_luts(SOURCES)
_FOLIAGE_KEYS = {src for src, _ in FOLIAGE_LUTS["summer"]}
#: The grade of the older art, the same all year (``grade.py``).
GRADE: list[tuple[RGB, RGB]] = [
    (c, grade(c)) for c in sorted(M.first_colours()) if c not in _FOLIAGE_KEYS
]
#: season -> the complete table. A colour that is not in it is a colour of
#: the kit, already final.
LUTS: dict[str, list[tuple[RGB, RGB]]] = {s: GRADE + FOLIAGE_LUTS[s] for s in SEASONS}


# ---------------------------------------------------------------------------
# api
# ---------------------------------------------------------------------------


def season_for(date: datetime.date) -> str:
    """``spring`` (Mar-May), ``summer`` (Jun-Aug), ``autumn`` (Sep-Nov) or
    ``winter`` (Dec-Feb)."""
    return BY_MONTH[date.month - 1]


_REMAP_CACHE: dict[tuple, object] = {}


def apply_lut(image, season: str):
    """Exact-colour remap of a PIL image for ``season``. Results are cached
    on the image's pixels, so repeated calls for the same sheet are free;
    the cached image is returned as-is (copy it before mutating)."""
    from PIL import Image

    if season not in LUTS:
        raise ValueError(f"unknown season {season!r}; expected one of {SEASONS}")
    raw = (image if image.mode == "RGBA" else image.convert("RGBA")).tobytes()
    key = (season, image.size, hashlib.sha1(raw).hexdigest())
    if key not in _REMAP_CACHE:
        # A sheet has millions of pixels and a few hundred colours: work out
        # each colour once, then swap whole pixels.
        table = dict(LUTS[season])
        pixels = array("I", raw)
        swap: dict[int, int] = {}
        for word in set(pixels):
            r, g, b, a = word.to_bytes(4, sys.byteorder)
            dst = table.get((r, g, b)) if a else None
            swap[word] = int.from_bytes(bytes((*dst, a)), sys.byteorder) if dst else word
        shown = array("I", map(swap.__getitem__, pixels))
        _REMAP_CACHE[key] = Image.frombytes("RGBA", image.size, shown.tobytes())
    return _REMAP_CACHE[key]


def hex_of(c: RGB) -> str:
    return f"#{c[0]:02x}{c[1]:02x}{c[2]:02x}"


def payload() -> dict:
    """The ``seasons.json`` document: the year-round ``grade`` and, per
    season, the foliage pairs, all as ``["#from", "#to"]``, plus the
    month -> season table."""

    def pairs(table: list[tuple[RGB, RGB]]) -> list[list[str]]:
        return [[hex_of(src), hex_of(dst)] for src, dst in table]

    return {
        "_generated": "scripts/mapgen/export_window_gids.py — do not edit",
        "grade": pairs(GRADE),
        "seasons": {name: pairs(FOLIAGE_LUTS[name]) for name in SEASONS},
        "byMonth": list(BY_MONTH),
    }


def write_json(path: Path = OUT_JSON) -> Path:
    path.write_text(json.dumps(payload(), separators=(",", ":"), ensure_ascii=False) + "\n")
    return path


if __name__ == "__main__":
    for name in SEASONS:
        print(f"{name}: {len(LUTS[name])} entries ({len(FOLIAGE_LUTS[name])} foliage)")
    for fam, cols in SOURCES.items():
        print(f"  {fam}: {cols}")
