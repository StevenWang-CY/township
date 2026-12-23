#!/usr/bin/env python3
"""The two pictures the scene would otherwise paint for itself: everything
underfoot, with the land that runs on past the map, and the roofs.

``TownMap.paint()`` (frontend/src/game/town/TownMap.ts) puts a town together
from its tiles each time somebody walks into it. This does the same, texel for
texel, once, for the season of the scenario's decision day:

- ``<town>.ground.webp``  1712x1312: ground, paths, what lies flat, walls and
                          what hangs on them; 256 texels of country all round
- ``<town>.roofs.webp``   1200x800: what is drawn over people

Lossless, beside the map. ``tests/test_mapgen_bake.py`` holds them to the rules
of ``paint()``; if one of those changes, change it here.

Run:
    python3 -m scripts.mapgen.bake --all
"""

from __future__ import annotations

import argparse
import json
import math
import sys
from collections.abc import Callable
from functools import cache
from pathlib import Path

from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from mapgen import kit as K  # noqa: E402
from mapgen.build_maps import PACKAGE_ID_RE, REPO_ROOT, T, validated_id  # noqa: E402
from mapgen.render_preview import asset_path, read_map, scenario_season, tile_img  # noqa: E402

GAME = REPO_ROOT / "frontend/src/game"
#: How far the land runs on, in tiles (``EDGE`` in town/land.ts).
PAD = 16
#: Tiled's mirror flags are the top three bits.
BARE = 0x1FFFFFFF
BELOW = ("ground", "ground-detail", "deco-below", "buildings-base")
ROOFS = "buildings-top"


def mulberry32(seed: int) -> Callable[[], float]:
    """The scene's own dice (frontend/src/lib/hash.ts)."""
    state = seed & 0xFFFFFFFF

    def imul(a: int, b: int) -> int:
        return (a * b) & 0xFFFFFFFF

    def roll() -> float:
        nonlocal state
        state = (state + 0x6D2B79F5) & 0xFFFFFFFF
        t = imul(state ^ state >> 15, state | 1)
        t = (t ^ (t + imul(t ^ t >> 7, t | 61))) & 0xFFFFFFFF
        return ((t ^ t >> 14) & 0xFFFFFFFF) / 4294967296

    return roll


@cache
def _tables() -> tuple[frozenset[int], frozenset[int], frozenset[int], frozenset[int]]:
    """Tiles that are ground of a kind, those on a wall, those that stand up
    by themselves, and the heads of traffic lights."""
    roads = json.loads((GAME / "roadGids.json").read_text())
    kinds = frozenset(g for kind in ("sidewalk", "crosswalk", "road", "rough") for g in roads[kind])
    mounts = frozenset(json.loads((GAME / "windowGids.json").read_text())["wallMounts"])
    standing = frozenset(json.loads((GAME / "stampDefs.json").read_text())["standing"])
    return kinds, mounts, standing, frozenset((K.cell("signal"), K.cell("signal_green")))


@cache
def _see_through(raw: int, season: str) -> tuple[tuple[int, int, tuple[int, int, int], int], ...]:
    """The texels of a tile that show what is under them, premultiplied as a
    browser's canvas keeps them."""
    px = tile_img(raw, season).load()
    return tuple(
        (x, y, tuple(math.floor(c * a / 255 + 0.5) for c in rgb), a)  # type: ignore[misc]
        for y in range(T) for x in range(T) for *rgb, a in (px[x, y],) if 0 < a < 255
    )


@cache
def _solid(raw: int, season: str) -> tuple[Image.Image, Image.Image]:
    """The tile and a mask of what is opaque in it."""
    img = tile_img(raw, season)
    return img, img.getchannel("A").point(lambda a: 255 if a == 255 else 0)


def _blit(canvas: Image.Image, raw: int, x: int, y: int, season: str) -> None:
    img, solid = _solid(raw, season)
    canvas.paste(img, (x, y), solid)
    for i, j, rgb, a in _see_through(raw, season):
        under = canvas.getpixel((x + i, y + j))
        canvas.putpixel((x + i, y + j), tuple(math.floor(s + u * (255 - a) / 255 + 0.5) for s, u in zip(rgb, under, strict=True)))


def ground(tmj: dict, season: str) -> Image.Image:
    kinds, mounts, standing, _ = _tables()
    w, h = tmj["width"], tmj["height"]
    layers = {ly["name"]: ly["data"] for ly in tmj["layers"] if ly.get("data")}
    canvas = Image.new("RGB", ((w + 2 * PAD) * T, (h + 2 * PAD) * T))
    roll = mulberry32(0x0ED6E)
    lawns = [g for g in layers["ground"] if g & BARE and g & BARE not in kinds and roll() < 0.03][:60]
    for ty in range(-PAD, h + PAD):
        for tx in range(-PAD, w + PAD):
            cx, cy = max(0, min(w - 1, tx)), max(0, min(h - 1, ty))
            outside = (cx, cy) != (tx, ty)
            at = ((tx + PAD) * T, (ty + PAD) * T)
            for layer in BELOW[:2] if outside else BELOW:
                raw = layers.get(layer, {})[cy * w + cx] if layer in layers else 0
                if outside and layer == "ground" and raw & BARE not in kinds and lawns:
                    raw = lawns[int(roll() * len(lawns))]
                if outside and layer == "ground-detail" and cx != tx and cy != ty:
                    continue
                if raw & BARE and raw & BARE not in standing:
                    _blit(canvas, raw, *at, season)
            if not outside:
                over = layers[ROOFS][ty * w + tx]
                if over & BARE in mounts and over & BARE not in standing:
                    _blit(canvas, over, *at, season)
    return canvas


def roofs(tmj: dict, season: str) -> Image.Image:
    _, mounts, standing, lights = _tables()
    w, h = tmj["width"], tmj["height"]
    data = next(ly["data"] for ly in tmj["layers"] if ly["name"] == ROOFS)
    canvas = Image.new("RGBA", (w * T, h * T))
    for i, raw in enumerate(data):
        bare = raw & BARE
        if bare and bare not in mounts and bare not in standing and bare not in lights:
            canvas.paste(tile_img(raw, season), (i % w * T, i // w * T))
    return canvas


def render(town_id: str, scenario: str) -> None:
    tmj, season = read_map(scenario, town_id), scenario_season(scenario)
    for name, im in (("ground", ground(tmj, season)), ("roofs", roofs(tmj, season))):
        out = asset_path(scenario, f"{town_id}.{name}.webp")
        im.save(out, "WEBP", lossless=True, quality=100, method=6, exact=True)
        print(f"wrote {out} ({im.width}x{im.height}, {out.stat().st_size // 1024} KB)")


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--scenario", default="nj11-2026")
    ap.add_argument("--all", action="store_true", help="every town of every scenario package")
    args = ap.parse_args()
    packages = [args.scenario]
    if args.all:
        packages = [p.name for p in sorted((REPO_ROOT / "scenarios").iterdir()) if PACKAGE_ID_RE.fullmatch(p.name) and (p / "towns").is_dir()]
    for scenario in packages:
        for path in sorted((REPO_ROOT / "scenarios" / validated_id(scenario, label="scenario id") / "towns").glob("*.json")):
            render(path.stem, scenario)


if __name__ == "__main__":
    main()
