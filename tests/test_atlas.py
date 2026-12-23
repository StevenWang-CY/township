"""The District Atlas assets keep their contract for every shipped scenario.

``overworld-sites.json`` is v2 with a pad rect and a walk loop per town and a
painted way between every two, the overworld PNGs are the panel's native size,
every pad holds real buildings and an empty street, and every town has a crisp,
non-blank postcard whose ``POSTCARD`` crop lies inside its map.
"""

from __future__ import annotations

import importlib
import itertools
import json
import math
from pathlib import Path

import pytest
from conftest import REPO_ROOT
from PIL import Image

from scripts.mapgen import atlas_land, overworld, render_postcards, render_preview

SCENARIOS = Path(REPO_ROOT) / "scenarios"
MAPS = Path(REPO_ROOT) / "frontend/public/assets/maps"
SHIPPED = sorted(
    scenario.name
    for scenario in SCENARIOS.iterdir()
    if (scenario / "towns").is_dir() and (MAPS / scenario.name / "overworld-sites.json").is_file()
)
TOWNS = sorted(
    (scenario, town.stem)
    for scenario in SHIPPED
    for town in (SCENARIOS / scenario / "towns").glob("*.json")
)
T = overworld.T


def _sites(scenario: str) -> dict:
    return json.loads((MAPS / scenario / "overworld-sites.json").read_text(encoding="utf-8"))


def _town_ids(scenario: str) -> set[str]:
    return {p.stem for p in (SCENARIOS / scenario / "towns").glob("*.json")}


@pytest.fixture(scope="module")
def composed() -> dict[str, overworld.Overworld]:
    """The composed maps (no files written), one per shipped scenario."""
    return {scenario: overworld.compose_overworld(scenario) for scenario in SHIPPED}


@pytest.mark.parametrize("scenario", SHIPPED)
def test_sites_document_is_v2_with_a_pad_and_walk_per_town(scenario, composed):
    doc = _sites(scenario)
    assert doc["version"] == 2
    assert doc["image"]["width"] == overworld.OUT_W == 960
    assert doc["image"]["height"] == overworld.OUT_H == 608
    assert doc["sites"] == composed[scenario].sites(), "run make maps"
    by_id = {site["id"]: site for site in doc["sites"]}
    assert set(by_id) == _town_ids(scenario)
    for site in doc["sites"]:
        assert site["town_id"] == site["id"]  # the field the frontend read before v2
        assert isinstance(site["name"], str) and site["name"]
        pad = site["pad"]
        assert set(pad) == {"x", "y", "w", "h"}
        assert pad["w"] > 0 and pad["h"] > 0
        assert 0 <= pad["x"] and pad["x"] + pad["w"] <= overworld.OW_W
        assert 0 <= pad["y"] and pad["y"] + pad["h"] <= overworld.OW_H
        # the centre point the hover card anchors on lies inside the pad
        assert pad["x"] * T <= site["x"] <= (pad["x"] + pad["w"]) * T
        assert pad["y"] * T <= site["y"] <= (pad["y"] + pad["h"]) * T
        walk = site["walk"]
        assert len(walk) >= 4 and walk[0] == walk[-1], "walk is a closed loop"
        x0, y0 = (pad["x"] - 1) * T, (pad["y"] - 1) * T
        x1, y1 = (pad["x"] + pad["w"] + 1) * T, (pad["y"] + pad["h"] + 1) * T
        for px, py in walk:
            assert x0 <= px <= x1 and y0 <= py <= y1, f"{site['id']} walk point {px, py} off pad"


@pytest.mark.parametrize("scenario", SHIPPED)
def test_a_painted_way_joins_every_two_towns(scenario, composed):
    """From the middle of one street to the middle of the other, in the order
    the towns are named, and never off the picture."""
    doc = _sites(scenario)
    assert doc["routes"] == composed[scenario].routes(), "run make maps"
    streets = {
        site["id"]: (site["x"], site["pad"]["y"] * T + atlas_land.STREET * T)
        for site in doc["sites"]
    }
    joined = {frozenset(route["between"]) for route in doc["routes"]}
    assert joined == {frozenset(pair) for pair in itertools.combinations(streets, 2)}
    for route in doc["routes"]:
        assert route["kind"] in ("road", "rail") and len(route["line"]) >= 2
        for town, end in zip(route["between"], (route["line"][0], route["line"][-1]), strict=True):
            assert math.dist(streets[town], end) <= T, f"{route['between']} does not reach {town}"
        for x, y in route["line"]:
            assert 0 <= x <= overworld.OUT_W and 0 <= y <= overworld.OUT_H


@pytest.mark.parametrize("scenario", SHIPPED)
def test_pads_do_not_overlap_and_hold_buildings(scenario, composed):
    o = composed[scenario]
    rects = {site["id"]: site["pad"] for site in _sites(scenario)["sites"]}
    for a, b in itertools.combinations(rects.values(), 2):
        apart = (
            a["x"] + a["w"] <= b["x"]
            or b["x"] + b["w"] <= a["x"]
            or a["y"] + a["h"] <= b["y"]
            or b["y"] + b["h"] <= a["y"]
        )
        assert apart, f"pads {a} and {b} overlap"
    base = o.m.layers["buildings-base"]
    for town, pad in rects.items():
        rows = range(pad["y"], pad["y"] + pad["h"])
        cells = [base[y][x] for y in rows for x in range(pad["x"], pad["x"] + pad["w"])]
        assert sum(1 for g in cells if g) >= 24, f"{town} has nothing to know it by"
        # its people stand in the street, in front of everything
        street = range(pad["y"] + pad["h"] - 2, pad["y"] + pad["h"])
        assert not any(base[y][x] for y in street for x in range(pad["x"], pad["x"] + pad["w"])), (
            f"{town} has a building in its street"
        )


@pytest.mark.parametrize("scenario", SHIPPED)
def test_overworld_pngs_are_native_panel_size(scenario):
    with Image.open(MAPS / scenario / "overworld.png") as im:
        assert im.size == (960, 608)
    with Image.open(MAPS / scenario / "overworld@2x.png") as im:
        assert im.size == (1920, 1216)
    with Image.open(MAPS / scenario / "overworld-clouds.png") as im:
        assert im.size == (960, 608)


@pytest.mark.parametrize("scenario", SHIPPED)
def test_open_country_is_the_largest_thing_on_the_map(scenario):
    """Lawn along the border, so that the page can carry it on, and no road
    or water taking the picture over."""
    with Image.open(MAPS / scenario / "overworld.png") as im:
        rgb = im.convert("RGB")
        lawn = overworld.lawn_of(render_preview.scenario_season(scenario))
        near = sum(
            n
            for n, c in rgb.getcolors(1 << 20)
            if max(abs(a - b) for a, b in zip(c, lawn, strict=True)) <= 14
        )
        assert near / (im.width * im.height) > 0.4


def test_the_shipped_picture_is_the_painted_one(composed):
    with Image.open(MAPS / "millbrook-budget" / "overworld.png") as im:
        assert im.convert("RGB").tobytes() == composed["millbrook-budget"].paint().tobytes(), (
            "run make maps"
        )


def _quadrant_colours(im: Image.Image) -> list[int]:
    w, h = im.size
    counts = []
    for box in (
        (0, 0, w // 2, h // 2),
        (w // 2, 0, w, h // 2),
        (0, h // 2, w // 2, h),
        (w // 2, h // 2, w, h),
    ):
        colours = im.crop(box).getcolors(maxcolors=1 << 16)
        counts.append(len(colours or []))
    return counts


@pytest.mark.parametrize(("scenario", "town"), TOWNS)
def test_every_town_has_a_crisp_postcard(scenario, town):
    card = MAPS / scenario / f"{town}-postcard.png"
    card2x = MAPS / scenario / f"{town}-postcard@2x.png"
    assert card.is_file() and card2x.is_file()
    with Image.open(card) as im:
        assert im.size == (224, 144)
        quadrants = _quadrant_colours(im.convert("RGB"))
    assert all(n >= 3 for n in quadrants), f"{town} postcard has a blank quadrant: {quadrants}"
    with Image.open(card2x) as im:
        assert im.size == (448, 288)


@pytest.mark.parametrize(("scenario", "town"), TOWNS)
def test_postcard_crop_lies_inside_the_map(scenario, town):
    module_name = f"scripts.mapgen.layouts.{scenario.replace('-', '_')}.{town.replace('-', '_')}"
    layout = importlib.import_module(module_name)
    tx, ty = layout.POSTCARD
    tmj = json.loads((MAPS / scenario / f"{town}.tmj").read_text(encoding="utf-8"))
    assert 0 <= tx and tx + render_postcards.CARD_W <= tmj["width"]
    assert 0 <= ty and ty + render_postcards.CARD_H <= tmj["height"]
    assert render_postcards.crop_origin(scenario, town, tmj["width"], tmj["height"]) == (tx, ty)


def test_a_district_nobody_has_drawn_still_gets_a_map():
    towns = {"north-quay": "North Quay", "south-quay": "South Quay", "mill-end": "Mill End"}
    o = overworld.Overworld("harbor-bridge", towns)
    assert set(o.pads) == set(towns)
    for x, y in o.pads.values():
        assert 0 <= x and x + overworld.PAD_W <= overworld.OW_W
        assert 0 <= y and y + overworld.PAD_H <= overworld.OW_H
    assert {frozenset(r["between"]) for r in o.routes()} == {
        frozenset(p) for p in itertools.combinations(towns, 2)
    }
    # a package whose drawn map lacks one of its towns is drawn plain as well
    assert set(
        overworld.Overworld(
            "nj11-2026", {**dict.fromkeys(("dover", "montclair"), ""), "wharton": "Wharton"}
        ).pads
    ) == {"dover", "montclair", "wharton"}


@pytest.mark.parametrize("towns", range(1, 7))
def test_up_to_six_undrawn_towns_have_room_to_themselves(towns):
    names = [f"town-{i}" for i in range(towns)]
    for seed in range(40):
        pads = atlas_land.generic_country(f"nowhere-{seed}", names).pads
        assert set(pads) == set(names)
        for (ax, ay), (bx, by) in itertools.combinations(pads.values(), 2):
            apart = abs(ax - bx) >= atlas_land.PAD_W or abs(ay - by) >= atlas_land.PAD_H
            assert apart, f"{towns} towns, seed {seed}: {pads}"
