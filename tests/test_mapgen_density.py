"""Every shipped town reads as a finished place.

Walls and roofs cover at least 14% of the map, cars are parked, every road that
leaves has a sign and a clear gap through the woods, no side is left open,
nothing is parked or planted on a street, traffic-light anchors sit on
lamps the scene can switch, rebuilds are byte-identical to the shipped maps,
and the previews are current in size and season.
"""

from __future__ import annotations

import importlib
import json
import math
from pathlib import Path

import pytest
from conftest import REPO_ROOT, drawn_towns
from PIL import Image

from scripts.mapgen import build_maps, render_preview
from scripts.mapgen import moderntiles as M
from scripts.mapgen import tiles as R
from scripts.mapgen.underfoot import LAWN

ROOT = Path(REPO_ROOT)
MAPS = ROOT / "frontend/public/assets/maps"
SCENARIOS = ROOT / "scenarios"
TOWNS = drawn_towns()
T = 16
K = M.K
MIN_BUILDING_COVERAGE = 0.14
#: What buildings are made of. Pitched roofs are drawn above people, on the
#: layer treetops and lamps are on too.
BUILT = {
    g
    for name, p in K.PIECES.items()
    if p.kind in ("wall", "roof", "mount")
    for _, _, g in K.STAMPS[name].cells()
}
MIN_VEHICLES = 4


def _tmj(scenario: str, town: str) -> dict:
    return json.loads((MAPS / scenario / f"{town}.tmj").read_text(encoding="utf-8"))


def _layers(doc: dict) -> dict[str, dict]:
    return {layer["name"]: layer for layer in doc["layers"]}


def _props(obj: dict) -> dict[str, str]:
    return {p["name"]: str(p["value"]) for p in obj.get("properties", [])}


def _anchors(doc: dict, kind: str) -> list[dict]:
    return [
        {"name": o["name"], "x": o["x"], "y": o["y"], **_props(o)}
        for o in _layers(doc)["anchors"]["objects"]
        if _props(o).get("kind") == kind
    ]


def _gid(doc: dict, layer: str, x: int, y: int) -> int:
    return _layers(doc)[layer]["data"][y * doc["width"] + x] & R.GID_MASK


def _terrain():
    return importlib.import_module("mapgen.terrain")


def _canvas(scenario: str, town: str):
    town_json = json.loads((SCENARIOS / scenario / "towns" / f"{town}.json").read_text())
    return build_maps.compose_town(scenario, town, town_json)


@pytest.fixture(scope="module")
def docs() -> dict[tuple[str, str], dict]:
    return {(scenario, town): _tmj(scenario, town) for scenario, town in TOWNS}


@pytest.fixture(scope="module")
def canvases() -> dict:
    return {(scenario, town): _canvas(scenario, town) for scenario, town in TOWNS}


@pytest.mark.parametrize(("scenario", "town"), TOWNS)
def test_buildings_cover_at_least_14_percent(docs, scenario, town):
    doc = docs[(scenario, town)]
    base, top = (_layers(doc)[name]["data"] for name in ("buildings-base", "buildings-top"))
    built = sum(
        1 for wall, over in zip(base, top, strict=True) if wall or over & R.GID_MASK in BUILT
    )
    coverage = built / (doc["width"] * doc["height"])
    assert coverage >= MIN_BUILDING_COVERAGE, (
        f"{scenario}/{town}: buildings cover {coverage:.1%} of the map"
    )


@pytest.mark.parametrize(("scenario", "town"), TOWNS)
def test_at_least_four_parked_vehicles(docs, scenario, town):
    parked = [
        a["stamp"]
        for a in _anchors(docs[(scenario, town)], "prop")
        if K.PIECES[a["stamp"]].kind == "vehicle"
    ]
    assert len(parked) >= MIN_VEHICLES, f"{scenario}/{town}: only {parked} parked"


@pytest.mark.parametrize(("scenario", "town"), TOWNS)
def test_every_exit_is_declared_signed_and_clear(docs, canvases, scenario, town):
    """Every road leaving the map is in the layout's ``EXITS``, carries a
    ``roadsign`` anchor with its text near the edge (unless it only brings
    people in), and its gap through the ring holds no ring tree."""
    doc = docs[(scenario, town)]
    canvas = canvases[(scenario, town)]
    module = build_maps.layout_module(scenario, town)
    exits = list(module.EXITS)
    declared = {(side, c) for side, c, _text in exits}
    for side in ("n", "s", "e", "w"):
        for start, _width in _terrain().edge_road_runs(canvas, side):
            assert (side, start) in declared, f"{scenario}/{town}: undeclared exit {side}:{start}"
    signs = _anchors(doc, "roadsign")
    boards = {(a["x"], a["y"]) for a in _anchors(doc, "prop") if a["stamp"] == "direction_sign"}
    trees = {(int(a["x"] // T), int(a["y"] // T) - 1) for a in _anchors(doc, "tree")}
    for side, c, text in exits:
        _width, gap = _terrain().exit_gap(canvas, side, c)
        assert gap <= canvas.exit_gaps
        assert not (gap & trees), f"{scenario}/{town}: ring trees inside the {side}:{c} gap"
        if not text:
            continue
        gx = sum(x for x, _ in gap) / len(gap)
        gy = sum(y for _, y in gap) / len(gap)
        near = [
            s
            for s in signs
            if s.get("text") == text and math.dist((s["x"] / T, s["y"] / T), (gx, gy)) <= 22
        ]
        assert near, f"{scenario}/{town}: no {text!r} sign at the {side}:{c} exit"
        for s in near:
            assert (s["x"], s["y"]) in boards, "a destination without a sign"


@pytest.mark.parametrize(("scenario", "town"), TOWNS)
def test_the_town_is_closed_on_every_side(docs, canvases, scenario, town):
    """Lawn runs on past the map, so the edge must not look like one: within
    five cells of it there is always a tree, a wall, water, a street or a
    path, with no more than three cells of open grass in a row."""
    canvas = canvases[(scenario, town)]
    grown = set()
    for a in _anchors(docs[(scenario, town)], "tree") + _anchors(docs[(scenario, town)], "prop"):
        art, foot = K.PIECES[a["stamp"]].art, float(a.get("foot", a["y"]))
        left = a["x"] - art.w / 2
        grown |= {
            (x, y)
            for x in range(int(left // T), int((left + art.w - 1) // T) + 1)
            for y in range(int((foot - art.h) // T), int((foot - 1) // T) + 1)
        }

    def shut(x: int, y: int) -> bool:
        ground = canvas.get("ground-detail", x, y)
        return (
            (x, y) in grown
            or (x, y) in canvas.exit_gaps
            or (x, y) in canvas.road_mask
            or (x, y) in canvas.reserved
            or canvas.get("buildings-base", x, y) > 0
            or (ground > 0 and ground not in LAWN)
        )

    w, h = canvas.w, canvas.h
    for side, long in (("n", w), ("s", w), ("w", h), ("e", h)):
        run = 0
        for a in range(long):
            inward = [
                {"n": (a, b), "s": (a, h - 1 - b), "w": (b, a), "e": (w - 1 - b, a)}[side]
                for b in range(5)
            ]
            run = 0 if any(shut(*c) for c in inward) else run + 1
            assert run <= 3, f"{scenario}/{town}: open grass out of the {side} side at {a}"


@pytest.mark.parametrize(("scenario", "town"), TOWNS)
def test_streets_carry_only_road_tiles(docs, canvases, scenario, town):
    """A street cell holds asphalt, a marking or a crossing, or the setts of
    a bridge, and nothing stands on it. What rises from the near side may
    still reach up in front of it: a lamp post, a steeple, a chimney. The
    piece's own footing is never on the street."""
    doc = docs[(scenario, town)]
    canvas = canvases[(scenario, town)]
    layers = _layers(doc)
    game = ROOT / "frontend/src/game"
    road_gids = json.loads((game / "roadGids.json").read_text())
    reaches = set(json.loads((game / "stampDefs.json").read_text())["standing"])
    reaches |= {
        g
        for name, s in K.STAMPS.items()
        if name.startswith(("cupola", "steeple", "chimney"))
        for _, _, g in s.cells()
    }
    underfoot = importlib.import_module("mapgen.canvas").UNDERFOOT
    allowed = set(road_gids["road"]) | set(road_gids["crosswalk"])
    w = doc["width"]
    for y in range(doc["height"]):
        for x in range(w):
            if not canvas.on_street(x, y):
                continue
            idx = y * w + x
            g = layers["ground-detail"]["data"][idx] & R.GID_MASK
            assert g in allowed, f"{scenario}/{town}: non-road tile {g} on the street at {(x, y)}"
            for layer in ("deco-below", "buildings-base", "buildings-top"):
                over = layers[layer]["data"][idx] & R.GID_MASK
                assert over == 0 or over in reaches | underfoot, (
                    f"{scenario}/{town}: {layer} tile on the street at {(x, y)}"
                )
    for a in _anchors(doc, "prop"):
        solid = K.PIECES[a["stamp"]].solid
        if solid:
            x, y = int(a["x"] // T), int((float(a["foot"]) - 1) // T)
            assert not canvas.on_street(x, y), f"{a['stamp']} stands on the street at {(x, y)}"


@pytest.mark.parametrize(("scenario", "town"), TOWNS)
def test_signal_anchors_sit_on_signal_heads(docs, scenario, town):
    """A ``signal`` anchor marks the centre of a head tile the runtime
    toggles between red and green; its ``axis`` names the traffic it
    governs, and the junction's stop lines are signal-controlled."""
    doc = docs[(scenario, town)]
    heads = {K.cell("signal"), K.cell("signal_green")}
    signals = _anchors(doc, "signal")
    for s in signals:
        assert s["axis"] in ("h", "v")
        tx, ty = int(s["x"] // T), int(s["y"] // T)
        assert _gid(doc, "buildings-top", tx, ty) in heads, (
            f"{scenario}/{town}: signal anchor at {(tx, ty)} has no lamp"
        )
    stops = [
        _props(o) for o in _layers(doc)["traffic"]["objects"] if _props(o).get("kind") == "stopline"
    ]
    if signals:
        assert any(p["signal"] == "1" for p in stops), (
            "signals placed but no stop line is signalled"
        )
    else:
        assert all(p["signal"] == "0" for p in stops), "signalled stop line without a signal"


def test_rebuild_is_deterministic_and_matches_the_shipped_maps(tmp_path):
    for scenario, town in TOWNS:
        first = build_maps.build_town(scenario, town, tmp_path / "a").read_bytes()
        second = build_maps.build_town(scenario, town, tmp_path / "b").read_bytes()
        assert first == second, f"{scenario}/{town}: two builds differ"
        shipped = (MAPS / scenario / f"{town}.tmj").read_bytes()
        assert first == shipped, f"{scenario}/{town}: shipped map is stale — run make maps"


@pytest.mark.parametrize(("scenario", "town"), TOWNS)
def test_previews_exist_at_full_size(scenario, town):
    with Image.open(MAPS / scenario / f"{town}-preview.png") as im:
        assert im.size == (1200, 800)
    with Image.open(MAPS / scenario / f"{town}-preview@2x.png") as im:
        assert im.size == (2400, 1600)


def test_preview_season_follows_the_decision_day():
    assert render_preview.scenario_season("nj11-2026") == "spring"
    assert render_preview.scenario_season("millbrook-budget") == "autumn"


def test_the_shipped_preview_is_the_shipped_map():
    """One town, drawn again: ``make maps`` was run after the last change to
    a layout, a painter or the palette."""
    scenario, town = "nj11-2026", "dover"
    drawn = render_preview.picture(
        _tmj(scenario, town), render_preview.scenario_season(scenario)
    ).convert("RGB")
    with Image.open(MAPS / scenario / f"{town}-postcard.png") as card:
        tx, ty = build_maps.layout_module(scenario, town).POSTCARD
        box = (tx * T, ty * T, tx * T + card.width, ty * T + card.height)
        assert drawn.crop(box).tobytes() == card.convert("RGB").tobytes()
