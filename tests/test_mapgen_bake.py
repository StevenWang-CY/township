"""The baked pictures are the ones the scene would paint.

``TownMap.paint()`` puts a town together from its tiles; ``mapgen/bake.py``
does the same beforehand. These hold every texel of the shipped files to a
second, slower telling of the same rules, straight from the tilemap.
"""

from __future__ import annotations

import importlib
import json
from pathlib import Path

import pytest
from conftest import REPO_ROOT
from PIL import Image

from scripts.mapgen import moderntiles as M
from scripts.mapgen import render_preview

ROOT = Path(REPO_ROOT)
MAPS = ROOT / "frontend/public/assets/maps"
GAME = ROOT / "frontend/src/game"
TOWNS = sorted((p.parent.name, p.stem) for p in MAPS.rglob("*.tmj"))
T, PAD = 16, 16
K = M.K
bake = importlib.import_module("mapgen.bake")


def _open(scenario: str, town: str, name: str) -> Image.Image:
    return Image.open(MAPS / scenario / f"{town}.{name}.webp")


def _tables() -> dict[str, set[int]]:
    roads = json.loads((GAME / "roadGids.json").read_text())
    return {
        "ground": {g for k in ("sidewalk", "crosswalk", "road", "rough") for g in roads[k]},
        "mounts": set(json.loads((GAME / "windowGids.json").read_text())["wallMounts"]),
        "standing": set(json.loads((GAME / "stampDefs.json").read_text())["standing"]),
    }


@pytest.mark.parametrize(("scenario", "town"), TOWNS)
def test_every_town_ships_its_ground_and_its_roofs(scenario, town):
    with _open(scenario, town, "ground") as im:
        assert im.size == (1200 + 2 * 256, 800 + 2 * 256) and im.format == "WEBP"
    with _open(scenario, town, "roofs") as im:
        assert im.size == (1200, 800) and im.mode == "RGBA"


@pytest.mark.parametrize(("scenario", "town"), TOWNS)
def test_the_files_hold_exactly_what_is_painted(scenario, town):
    """Lossless, and not left behind by a later change to the map."""
    tmj = json.loads((MAPS / scenario / f"{town}.tmj").read_text())
    season = render_preview.scenario_season(scenario)
    with _open(scenario, town, "ground") as im:
        assert im.convert("RGB").tobytes() == bake.ground(tmj, season).tobytes(), "run make maps"
    with _open(scenario, town, "roofs") as im:
        painted = bake.roofs(tmj, season)
        assert im.getchannel("A").tobytes() == painted.getchannel("A").tobytes(), "run make maps"
        clear = Image.new("RGBA", im.size)
        assert (
            Image.alpha_composite(clear, im.convert("RGBA")).tobytes()
            == Image.alpha_composite(clear, painted).tobytes()
        )


def test_inside_the_map_it_is_the_layers_in_their_order():
    """Told again from the picture of each tile: ground, what lies on it, and
    walls, then what hangs on a wall; nothing that stands up by itself, and
    no roof."""
    scenario, town = "nj11-2026", "dover"
    tmj = json.loads((MAPS / scenario / f"{town}.tmj").read_text())
    season, sets = render_preview.scenario_season(scenario), _tables()
    layers = {ly["name"]: ly["data"] for ly in tmj["layers"] if ly.get("data")}
    w = tmj["width"]
    with _open(scenario, town, "ground") as im, _open(scenario, town, "roofs") as top:
        ground, roofs = im.convert("RGB"), top.convert("RGBA")
    for i in range(0, w * tmj["height"], 3):
        x, y = i % w, i // w
        cell = Image.new("RGBA", (T, T))
        above = Image.new("RGBA", (T, T))
        for name in ("ground", "ground-detail", "deco-below", "buildings-base", "buildings-top"):
            raw = layers[name][i]
            bare = raw & 0x1FFFFFFF
            if not bare or bare in sets["standing"]:
                continue
            if name == "buildings-top" and bare not in sets["mounts"]:
                if bare not in (K.cell("signal"), K.cell("signal_green")):
                    above.alpha_composite(render_preview.tile_img(raw, season))
                continue
            cell.alpha_composite(render_preview.tile_img(raw, season))
        shown = ground.crop(((x + PAD) * T, (y + PAD) * T, (x + PAD + 1) * T, (y + PAD + 1) * T))
        # what shows through is rounded as a canvas does it, one level either way
        assert all(
            abs(a - b) <= 1
            for a, b in zip(shown.tobytes(), cell.convert("RGB").tobytes(), strict=True)
        ), (x, y)
        assert (
            roofs.crop((x * T, y * T, x * T + T, y * T + T)).getchannel("A").tobytes()
            == above.getchannel("A").tobytes()
        ), (x, y)


@pytest.mark.parametrize(("scenario", "town"), TOWNS)
def test_the_land_runs_on_past_the_map(scenario, town):
    """Streets, water and pavement leaving the map go on straight; lawns are
    made of lawn from inside the town; nothing stands out there."""
    tmj = json.loads((MAPS / scenario / f"{town}.tmj").read_text())
    season, sets = render_preview.scenario_season(scenario), _tables()
    layers = {ly["name"]: ly["data"] for ly in tmj["layers"] if ly.get("data")}
    w, h = tmj["width"], tmj["height"]
    with _open(scenario, town, "ground") as im:
        ground = im.convert("RGB")
    lawns = {
        render_preview.tile_img(g, season).convert("RGB").tobytes()
        for g in set(layers["ground"])
        if g not in sets["ground"]
    }

    def tile(tx: int, ty: int) -> Image.Image:
        return ground.crop(((tx + PAD) * T, (ty + PAD) * T, (tx + PAD + 1) * T, (ty + PAD + 1) * T))

    for tx, ty in (
        (-PAD, -PAD),
        (w + PAD - 1, -PAD),
        (-PAD, h + PAD - 1),
        (w + PAD - 1, h + PAD - 1),
    ):
        assert tile(tx, ty).tobytes() in lawns, "a corner is open country"
    on = 0
    for ty in range(h):
        for tx, cx in ((-1, 0), (-9, 0), (w, w - 1), (w + 9, w - 1)):
            raw = layers["ground-detail"][ty * w + cx]
            img = render_preview.tile_img(raw, season) if raw else None
            if img and img.getextrema()[3][0] == 255:
                assert tile(tx, ty).tobytes() == img.convert("RGB").tobytes(), (tx, ty)
                on += 1
            elif raw == 0:
                assert tile(tx, ty).tobytes() in lawns, (tx, ty)
    assert on >= 8, "no street goes on"


def test_the_dice_are_the_scene_s():
    """``mulberry32`` of frontend/src/lib/hash.ts, first rolls of its seed."""
    roll = bake.mulberry32(1)
    assert [round(roll(), 6) for _ in range(3)] == [0.627074, 0.002736, 0.527447]
