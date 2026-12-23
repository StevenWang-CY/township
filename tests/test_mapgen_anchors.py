"""Every shipped town map carries the election's furniture and the crowd's
standing spots.

The generator derives civic anchors from scenario data (``role``,
dwellings, parks) instead of hand placement; this guards that each
packaged town still gets a polling place, a notice board, yard signs and
facade banners after a layout edit, that every landmark a persona's
routine visits has ``spot`` anchors to stand on, that seats sit against
their furniture, and that every ``prop`` anchor has its picture on the map.
"""

from __future__ import annotations

import importlib
import json
import math
from collections import Counter, defaultdict
from pathlib import Path

import pytest
from conftest import REPO_ROOT, drawn_towns

from backend.core.scenario import load_scenario
from scripts.mapgen import build_maps
from scripts.mapgen import moderntiles as M

SCENARIOS = Path(REPO_ROOT) / "scenarios"
TOWNS = drawn_towns()
TILE = 16
K = M.K
#: Roles whose place comes with a piece of furniture, exact to the texel.
SEATED = ("bench", "table", "stall")


def _module(name: str):
    """A generator module under the name the generator itself uses, so there
    is one kit in memory and not two."""
    return importlib.import_module(f"mapgen.{name}")


def _anchor_kinds(tmj_path: Path) -> Counter:
    document = json.loads(tmj_path.read_text(encoding="utf-8"))
    anchors = next(layer for layer in document["layers"] if layer["name"] == "anchors")
    kinds: Counter = Counter()
    for obj in anchors["objects"]:
        props = {p["name"]: p["value"] for p in obj.get("properties", [])}
        kinds[props.get("kind")] += 1
    return kinds


def _canvas(scenario: str, town: str):
    """The generator's canvas for a town, every pass included, so tests can
    ask about streets, reserved cells and fronts."""
    town_json = json.loads((SCENARIOS / scenario / "towns" / f"{town}.json").read_text())
    return build_maps.compose_town(scenario, town, town_json)


@pytest.fixture(scope="module")
def built_maps(tmp_path_factory) -> dict[tuple[str, str], dict]:
    """Every shipped town, built once through ``build_town``: the parsed TMJ."""
    out_dir = tmp_path_factory.mktemp("maps")
    built = {}
    for scenario, town in TOWNS:
        path = build_maps.build_town(scenario, town, out_dir)
        built[(scenario, town)] = json.loads(path.read_text(encoding="utf-8"))
    return built


@pytest.fixture(scope="module")
def canvases() -> dict:
    return {(scenario, town): _canvas(scenario, town) for scenario, town in TOWNS}


def _layers(document: dict) -> dict[str, dict]:
    return {layer["name"]: layer for layer in document["layers"]}


def _spots(document: dict) -> list[dict]:
    """Spot anchors as flat dicts: name, x, y (px) plus their properties."""
    out = []
    for obj in _layers(document)["anchors"]["objects"]:
        props = {p["name"]: p["value"] for p in obj.get("properties", [])}
        if props.get("kind") == "spot":
            out.append({"name": obj["name"], "x": obj["x"], "y": obj["y"], **props})
    return out


def _spot_tile(spot: dict) -> tuple[int, int]:
    """The tile a spot's feet are on."""
    return int(spot["x"] // TILE), int(spot["y"] // TILE)


def _landmarks(scenario: str, town: str) -> list[dict]:
    return json.loads((SCENARIOS / scenario / "towns" / f"{town}.json").read_text())["landmarks"]


def _polling_name(landmarks: list[dict]) -> str:
    flagged = [lm for lm in landmarks if str(lm.get("role", "")).lower() == "polling_place"]
    return flagged[0]["name"] if flagged else ""


@pytest.mark.parametrize(("scenario", "town"), TOWNS)
def test_every_shipped_town_gets_civic_anchors(tmp_path, scenario, town):
    output = build_maps.build_town(scenario, town, tmp_path / "maps")
    kinds = _anchor_kinds(output)
    assert kinds["pollplace"] == 1, f"{scenario}/{town}: expected one polling place, got {kinds}"
    assert kinds["banner"] == 2, f"{scenario}/{town}: expected two facade banners"
    assert kinds["bunting"] == 1
    assert kinds["noticeboard"] >= 1, f"{scenario}/{town}: no notice board"
    assert kinds["yardsign"] >= 1, f"{scenario}/{town}: no yard signs"


def test_yard_signs_land_on_grass_with_a_stable_seat(tmp_path):
    output = build_maps.build_town("nj11-2026", "dover", tmp_path / "maps")
    document = json.loads(output.read_text(encoding="utf-8"))
    layers = {layer["name"]: layer for layer in document["layers"]}
    width = document["width"]
    detail = layers["ground-detail"]["data"]
    deco = layers["deco-below"]["data"]
    lawn, underfoot = _module("canvas").LAWN, _module("canvas").UNDERFOOT
    seats = []
    for obj in layers["anchors"]["objects"]:
        props = {p["name"]: p["value"] for p in obj.get("properties", [])}
        if props.get("kind") != "yardsign":
            continue
        seats.append(int(props["seat"]))
        # anchor is the sprite's bottom-centre: the tile it stands on
        tx = int(obj["x"] // 16)
        ty = int(obj["y"] // 16) - 1
        idx = ty * width + tx
        assert deco[idx] == 0 or deco[idx] in underfoot, "yard sign placed over a prop"
        assert detail[idx] == 0 or detail[idx] in lawn, "yard sign not on grass"
    assert seats == sorted(seats) and len(set(seats)) == len(seats)


def test_exported_metadata_points_at_real_tiles():
    game = Path(REPO_ROOT) / "frontend/src/game"
    stamps = json.loads((game / "stampDefs.json").read_text())
    windows = json.loads((game / "windowGids.json").read_text())
    last = K.FIRSTGID + K.ROWS * K.COLUMNS
    for name, stamp in stamps["stamps"].items():
        for row in stamp["gids"]:
            for gid in row:
                assert gid == 0 or 0 < gid < last, f"{name}: gid {gid} out of range"
        assert len(stamp["gids"]) == stamp["h"] and all(len(r) == stamp["w"] for r in stamp["gids"])
    for name, gid in stamps["singles"].items():
        assert M.MODERN_FIRSTGID <= gid < last, f"{name}: {gid}"
    names = {w["name"] for w in windows["windows"]}
    assert {
        "win_shutter_cream_hi",
        "win_sash_brick_lo",
        "win_lancet_white_lo",
        "front_cream_bread",
        "diner-1",
        "office-1",
    } <= names


@pytest.mark.parametrize(("scenario", "town"), TOWNS)
def test_every_home_and_shop_has_a_window_to_light(built_maps, scenario, town):
    """Dusk is the town coming on, window by window: every building front
    has glass the scene can find by its tile."""
    corners = {
        w["topLeftGid"]
        for w in json.loads((Path(REPO_ROOT) / "frontend/src/game/windowGids.json").read_text())[
            "windows"
        ]
    }
    base = _layers(built_maps[(scenario, town)])["buildings-base"]["data"]
    lit = sum(1 for g in base if g in corners)
    assert lit >= 40, f"{scenario}/{town}: only {lit} windows"


# ── things that stand up ──────────────────────────────────────────


@pytest.mark.parametrize(("scenario", "town"), TOWNS)
def test_every_prop_anchor_has_its_picture_on_the_map(built_maps, scenario, town):
    """A scene that draws ``prop`` anchors itself leaves the tiles in
    ``stampDefs.standing`` out of the ground, so the two must match: each
    anchor's tiles are printed where its picture would stand, and every
    printed standing tile belongs to an anchor."""
    document = built_maps[(scenario, town)]
    layers = _layers(document)
    width = document["width"]
    stamps = json.loads((Path(REPO_ROOT) / "frontend/src/game/stampDefs.json").read_text())
    standing = set(stamps["standing"])
    claimed: set[tuple[int, int]] = set()
    things = 0
    for obj in layers["anchors"]["objects"]:
        props = {p["name"]: p["value"] for p in obj["properties"]}
        if props["kind"] != "prop":
            continue
        things += 1
        gids = stamps["stamps"][props["stamp"]]["gids"]
        x0, y0 = obj["x"] / TILE - len(gids[0]) / 2, obj["y"] / TILE - len(gids)
        assert x0 == int(x0) and y0 == int(y0), f"{props['stamp']} stands between tiles"
        assert y0 * TILE < float(props["foot"]) <= obj["y"], props
        for r, row in enumerate(gids):
            for c, gid in enumerate(reversed(row) if props.get("mirror") else row):
                x, y = int(x0) + c, int(y0) + r
                # A train may stand half outside the picture.
                if gid and 0 <= x < width:
                    found = {
                        layers[n]["data"][y * width + x] & 0x0FFFFFFF
                        for n in ("deco-below", "buildings-top")
                    }
                    assert gid in found, f"{props['stamp']} at ({x0}, {y0}) is missing a tile"
                    claimed.add((x, y))
    assert things >= 30, f"{scenario}/{town}: only {things} things on its streets"
    for n in ("deco-below", "buildings-top"):
        for i, gid in enumerate(layers[n]["data"]):
            if (gid & 0x0FFFFFFF) in standing:
                assert (i % width, i // width) in claimed, (
                    f"a stray tile of {n} at ({i % width}, {i // width})"
                )


@pytest.mark.parametrize(("scenario", "town"), TOWNS)
def test_nothing_was_left_out_for_want_of_room(capsys, scenario, town):
    """The generator says so when a layout asks for something that does not
    fit. A shipped town asks for nothing it cannot have."""
    capsys.readouterr()
    _canvas(scenario, town)
    said = [line for line in capsys.readouterr().out.splitlines() if "!" in line]
    assert not said, "\n".join(said)


# ── standing spots ────────────────────────────────────────────────


@pytest.mark.parametrize(("scenario", "town"), TOWNS)
def test_every_routine_destination_has_a_spot(built_maps, scenario, town):
    """Every landmark a resident's routine sends them to must have at least
    one spot to stand on — in their own town, or (millbrook-budget commutes
    across the river) in another town of the same scenario. A stop that is no
    landmark at all is the persona lint's business, which lets a few through."""
    package = load_scenario(SCENARIOS / scenario)
    spots_by_town = {
        t: {s["name"] for s in _spots(built_maps[(scenario, t)])} for t in package.towns
    }
    landmarks = {
        t: {lm["name"] for lm in spec.get("landmarks", [])} for t, spec in package.towns.items()
    }
    misses = []
    for defn in package.agents.get(town, []):
        for entry in defn.routine:
            location = entry.get("location") if isinstance(entry, dict) else None
            if not location:
                continue
            # "<town-id>: <landmark>" is a commute (Community I): the stop lives
            # in the other town's map.
            host, _, landmark = location.partition(": ")
            if not (landmark and host in package.towns):
                landmark = location
                host = next((t for t in (town, *package.towns) if location in landmarks[t]), None)
            if host and landmark in landmarks[host] and landmark not in spots_by_town[host]:
                misses.append(f"{defn.name} @ {location!r}")
    assert not misses, f"{scenario}/{town}: routine destinations without a spot:\n  " + "\n  ".join(
        misses
    )


@pytest.mark.parametrize(("scenario", "town"), TOWNS)
def test_every_landmark_gets_a_chat_pair(built_maps, scenario, town):
    spots = _spots(built_maps[(scenario, town)])
    pairs: dict[str, dict[str, dict]] = defaultdict(dict)
    for s in spots:
        if s["role"] == "chat":
            assert s["side"] in ("a", "b") and s["pair"].startswith(s["name"] + "#")
            pairs[s["pair"]][s["side"]] = s
    for pair_id, sides in pairs.items():
        assert set(sides) == {"a", "b"}, f"{pair_id} is missing a side"
        assert sides["a"]["facing"] == sides["b"]["facing"] == "face"
        dist = math.hypot(sides["a"]["x"] - sides["b"]["x"], sides["a"]["y"] - sides["b"]["y"])
        assert dist == 2 * TILE, f"{pair_id}: pair is {dist}px apart, not {2 * TILE}"
    paired = {sides["a"]["name"] for sides in pairs.values()}
    for lm in _landmarks(scenario, town):
        if lm.get("type") != "road":
            assert lm["name"] in paired, f"{scenario}/{town}: {lm['name']!r} has no chat pair"


@pytest.mark.parametrize(("scenario", "town"), TOWNS)
def test_spots_stand_on_open_ground(built_maps, canvases, scenario, town):
    """No spot on a street, inside anything solid or (furniture's own seats
    aside) on the tiles of a thing: the scene trusts these places. Asphalt
    no traffic uses, a car park an office fronts, is ground like any other."""
    document = built_maps[(scenario, town)]
    canvas = canvases[(scenario, town)]
    layers = _layers(document)
    width = document["width"]
    placer = _module("spots").SpotPlacer(canvas)
    underfoot = _module("canvas").UNDERFOOT
    for spot in _spots(document):
        label = f"{spot['name']} {spot['role']} spot at ({spot['x']}, {spot['y']})"
        assert placer.walkable(spot["x"], spot["y"]), (
            f"{label}: the nav grid would not let anyone stand there"
        )
        tx, ty = _spot_tile(spot)
        for cx, cy in (
            {(tx, ty), (int((spot["x"] - 1) // TILE), ty)} if spot["role"] not in SEATED else ()
        ):
            assert not canvas.on_street(cx, cy), f"{label} is on a street"
            assert (cx, cy) not in canvas.reserved, f"{label} is on a reserved cell"
            idx = cy * width + cx
            deco = layers["deco-below"]["data"][idx]
            assert deco == 0 or deco in underfoot, f"{label} is on a prop"
            assert layers["buildings-base"]["data"][idx] == 0, f"{label} is in a wall"


def test_where_a_train_stops_there_is_somewhere_to_wait_for_it(built_maps):
    """Behind the coaches, where people can be seen, and not under them."""
    stations = 0
    for (scenario, town), document in built_maps.items():
        anchors = _layers(document)["anchors"]["objects"]
        coaches = [
            o
            for o in anchors
            for p in o.get("properties", [])
            if p["name"] == "stamp" and p["value"].startswith("coach")
        ]
        waiting = [s for s in _spots(document) if s["role"] == "platform"]
        if not coaches:
            continue
        stations += 1
        assert len(waiting) >= 2, f"{scenario}/{town}: nobody can wait for the train"
        for spot in waiting:
            for coach in coaches:
                height = M.K.PIECES["coach"].size[1] * TILE
                assert spot["y"] < coach["y"] - height, f"{scenario}/{town}: {spot} is under it"
    assert stations, "no shipped town has a train any more"


@pytest.mark.parametrize(("scenario", "town"), TOWNS)
def test_people_can_sit_down(built_maps, scenario, town):
    """Every town has benches to sit on, two places to a bench, facing the
    way the bench does."""
    spots = _spots(built_maps[(scenario, town)])
    benches = [s for s in spots if s["role"] == "bench"]
    assert len(benches) >= 4, f"{scenario}/{town}: {len(benches)} places to sit"
    tables = [s for s in spots if s["role"] in ("table", "stall")]
    assert tables, f"{scenario}/{town}: nobody can eat or shop outside"
    for s in tables:
        assert s["facing"] in ("up", "left", "right")


@pytest.mark.parametrize(("scenario", "town"), TOWNS)
def test_spot_properties_are_strings_with_unique_order(built_maps, scenario, town):
    spots = _spots(built_maps[(scenario, town)])
    assert spots, f"{scenario}/{town}: no spots at all"
    orders: dict[str, list[int]] = defaultdict(list)
    for s in spots:
        for key in ("kind", "role", "facing", "cap", "order"):
            assert isinstance(s[key], str), f"{key} is not a string on {s}"
        assert s["cap"] == "1"
        assert s["facing"] in ("up", "down", "left", "right", "face")
        orders[s["name"]].append(int(s["order"]))
    for name, seen in orders.items():
        assert len(seen) == len(set(seen)), f"{name}: duplicate spot order"
        assert sorted(seen) == list(range(len(seen))), f"{name}: order is not 0..n-1"


@pytest.mark.parametrize(("scenario", "town"), TOWNS)
def test_polling_place_queue_parks_and_doors(built_maps, canvases, scenario, town):
    document = built_maps[(scenario, town)]
    spots = _spots(document)
    by_role: dict[str, list[dict]] = defaultdict(list)
    for s in spots:
        by_role[s["role"]].append(s)
    landmarks = _landmarks(scenario, town)

    polling = _polling_name(landmarks)
    queue = [s for s in by_role["queue"] if s["name"] == polling]
    assert len(queue) >= 3, f"{scenario}/{town}: {polling!r} has {len(queue)} queue spots"
    assert sorted(int(s["order"]) for s in queue) == list(range(len(queue)))
    assert queue[0]["facing"] == "up" and all(s["facing"] in ("up", "left", "right") for s in queue)

    for lm in landmarks:
        if lm.get("type") == "park":
            lawn = [s for s in by_role["lawn"] if s["name"] == lm["name"]]
            assert len(lawn) >= 4, (
                f"{scenario}/{town}: park {lm['name']!r} has {len(lawn)} lawn spots"
            )
            tiles = [_spot_tile(s) for s in lawn]
            for i, a in enumerate(tiles):
                for b in tiles[i + 1 :]:
                    assert math.dist(a, b) >= 2, f"{lm['name']}: lawn spots {a} and {b} too close"

    # the day's sign, box and rope are in plain view: no crown hangs before
    # the door, and the rope keeps off everything that stands there
    canvas = canvases[(scenario, town)]
    poll = next(a for a in canvas.anchors if a["props"]["kind"] == "pollplace")
    for a in canvas.anchors:
        if a["props"]["kind"] == "tree" and a["y"] > poll["y"]:
            crown = K.PIECES[a["props"]["stamp"]].art
            assert a["y"] - crown.h > poll["y"] + 4 or abs(a["x"] - poll["x"]) > crown.w / 2 + 24, (
                f"a tree hides the polls: {a}"
            )
    for a in canvas.anchors:
        if a["props"]["kind"] == "pollrope":
            cells = [(int(a["x"] // TILE) + dx, int(a["y"] // TILE) - 1) for dx in (-1, 0, 1)]
            assert all(canvas.cell_free(*c) for c in cells) and not set(cells) & {
                _spot_tile(s) for s in spots
            }

    # one door spot per registered building front
    fronts = sum(len(v) for v in canvases[(scenario, town)].fronts.values())
    assert len(by_role["door"]) == fronts, (
        f"{scenario}/{town}: {len(by_role['door'])} door spots for {fronts} registered fronts"
    )
    assert all(s["facing"] == "up" for s in by_role["door"])


@pytest.mark.parametrize(("scenario", "town"), TOWNS)
def test_every_long_street_has_a_painted_crossing(canvases, scenario, town):
    """The nav grid prices asphalt so high that a street without a zebra
    forces a 500 px detour or a jaywalk. Every street a full block or more
    long (16 tiles) carries at least one crossing band."""
    canvas = canvases[(scenario, town)]
    band_cells = {cell for _j, _side, band in canvas.crosswalk_bands() for cell in band}
    for seg in canvas.road_segs:
        if seg.a1 - seg.a0 + 1 < 16:
            continue
        if seg.orient == "h":
            cells = {(a, seg.c + k) for a in range(seg.a0, seg.a1 + 1) for k in range(seg.width)}
        else:
            cells = {(seg.c + k, a) for a in range(seg.a0, seg.a1 + 1) for k in range(seg.width)}
        assert cells & band_cells, f"{town}: no crossing on the {seg.orient}-road at {seg.c}"
    painted = _module("underfoot").CROSSINGS
    for street in canvas.curves:
        (x0, y0), (x1, y1) = street.line[0], street.line[-1]
        if math.dist((x0, y0), (x1, y1)) < 16:
            continue
        assert street.crossings, f"{town}: no crossing on {street.name}"
        for at in street.crossings:  # and the paint is where the stop lines think it is
            x, y = min(
                _fine(street.line),
                key=lambda p: abs(p[0 if street.orient == "h" else 1] - at - 0.8),
            )
            assert canvas.get("ground-detail", int(x), int(y)) in painted, (
                f"{town}: no zebra at {at} on {street.name}"
            )


def _fine(line: list[tuple[float, float]]) -> list[tuple[float, float]]:
    """A line with a point every quarter of a tile."""
    out = []
    for (x0, y0), (x1, y1) in zip(line, line[1:], strict=False):
        n = max(1, round(math.dist((x0, y0), (x1, y1)) * 4))
        out += [(x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n) for i in range(n + 1)]
    return out


@pytest.mark.parametrize(("scenario", "town"), TOWNS)
def test_a_pavement_runs_unbroken_along_every_street(canvases, scenario, town):
    """Every cell beside a street is pavement, another street, or something
    that has every right to be there: water, rails, the green between two
    carriageways. A gap would send walkers over the grass or into the road."""
    canvas = canvases[(scenario, town)]
    paved = _module("terrain").PAVED
    gaps = []
    halves = [[y for _, y in _fine(c.line)] for c in canvas.curves if c.oneway]

    def median(y: int) -> bool:
        return len(halves) == 2 and min(map(min, halves)) < y < max(map(max, halves))

    for x, y in canvas.road_mask:
        if not canvas.on_street(x, y):
            continue
        for c in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
            if (
                canvas.inb(*c)
                and c not in canvas.road_mask
                and c not in canvas.reserved
                and canvas.get("ground-detail", *c) not in paved
                and not median(c[1])
            ):
                gaps.append(c)
    assert not gaps, f"{scenario}/{town}: no pavement at {sorted(set(gaps))[:8]}"


def test_a_side_street_ending_flush_against_a_main_road_is_a_junction():
    """A T where the side street's first row abuts the main road's last row
    (no overlap) still gets its three zebras; a corner-to-corner touch gets
    none; a mid-block zebra lands on the segment and lists both approaches."""
    m = _module("canvas").MapCanvas("t", {"name": "T"}, seed=1, w=40, h=40)
    m.road_h(10, 0, 39, width=3)
    m.road_v(20, 13, 30, width=3)  # abuts the main road from the south
    m.road_v(5, 0, 8, width=2)  # stops one row short: a corner touch only
    assert (20, 10, 22, 12) in m._junctions()
    bands = m.crosswalk_bands()
    sides = {side for j, side, _cells in bands if j == (20, 10, 22, 12)}
    assert sides == {"w", "e", "s"}
    assert not [b for b in bands if b[0][0] == 5]
    m.crosswalk("h", 10, 32)
    mid = [(side, cells) for j, side, cells in m.crosswalk_bands() if j == (32, 10, 32, 12)]
    assert {side for side, _ in mid} == {"w", "e"}
    assert all(cells == [(32, 10), (32, 11), (32, 12)] for _, cells in mid)
    with pytest.raises(ValueError):
        m.crosswalk("h", 10, 45)
