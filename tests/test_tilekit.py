"""The art kit, the pages it is painted on, and the palette everything is
seen through.

What these guard: a tile's number never changes its meaning; the pages on
disk are the ones the code paints; everything is drawn at the residents' scale;
the kit is shown in the colours it was painted in, and its leaves follow the
year; and what the game is told about tiles matches the tiles.
"""

from __future__ import annotations

import datetime
import hashlib
import importlib
import io
import json
import math
import re
import subprocess
from pathlib import Path

import pytest
from conftest import REPO_ROOT
from PIL import Image

from scripts.mapgen import export_road_gids, export_window_gids
from scripts.mapgen import moderntiles as M
from scripts.mapgen import seasons as S
from scripts.mapgen import tiles as R
from scripts.mapgen.grade import rgb_to_lch

# The generator imports itself as ``mapgen``: take the kit from there, so that
# there is one in memory and not two.
K = M.K
MOUNTS, STANDING = export_window_gids.MOUNTS, export_window_gids.STANDING
foot_of = importlib.import_module("mapgen.dressing").foot_of

ROOT = Path(REPO_ROOT)
SHEET = M.page_image()
GAME = ROOT / "frontend/src/game"
README = ROOT / "scripts/mapgen/README.md"
T = R.TILE_SIZE
#: A resident, in texels.
PERSON = 28


@pytest.fixture(scope="module")
def sheet() -> Image.Image:
    return Image.open(SHEET).convert("RGBA")


@pytest.fixture(scope="module")
def kit_art() -> list[Image.Image]:
    """The kit alone: its pages, without the frozen rows of the first."""
    first, *rest = M.read_pages()[:-1]
    return [first.crop((0, M.FROZEN_ROWS * T, first.width, first.height)), *rest]


@pytest.fixture(scope="module")
def painted() -> tuple[list[Image.Image], dict]:
    return M.paint_pages()


def _json(name: str) -> dict:
    return json.loads((GAME / name).read_text())


def _committed(path: str) -> bytes | None:
    """A file as it is at HEAD, or None if it is not there."""
    try:
        shown = subprocess.run(
            ["git", "show", f"HEAD:{path}"], cwd=ROOT, capture_output=True, check=True
        )
    except (OSError, subprocess.CalledProcessError):
        return None
    return shown.stdout


def _drawn(name: str) -> tuple[int, int]:
    """Width and height of what is painted, contact shadow aside."""
    art = K.PIECES[name].art
    xs = [x for x in range(art.w) if any(art.solid(x, y) for y in range(art.h))]
    ys = [y for y in range(art.h) if any(art.solid(x, y) for x in range(art.w))]
    return xs[-1] - xs[0] + 1, ys[-1] - ys[0] + 1


# ── numbers keep their meaning ──────────────────────────────────────


def test_the_first_thirty_rows_are_frozen(sheet):
    rows = sheet.crop((0, 0, M.MODERN_COLUMNS * T, M.FROZEN_ROWS * T))
    assert hashlib.sha256(rows.tobytes()).hexdigest() == M.FROZEN_SHA256
    blob = _committed(str(SHEET.relative_to(ROOT)))
    if blob is not None:
        before = Image.open(io.BytesIO(blob)).convert("RGBA").crop((0, 0, *rows.size))
        assert before.tobytes() == rows.tobytes()
    assert M.IDS["asphalt_0"] == 0 and M.IDS["car_red_h_a"] == 210 and M.IDS["bike_rack"] == 294
    assert len(set(M.IDS.values())) == len(M.IDS)


def test_places_on_the_sheet_are_only_ever_added():
    written = json.loads(K.IDS_PATH.read_text())
    assert {name: list(place) for name, place in K.IDS.items()} == written, "run make maps"
    blob = _committed("scripts/mapgen/kit/ids.json")
    if blob is not None:
        for name, place in json.loads(blob).items():
            assert written.get(name) == place, f"{name} moved: a map drawn with it would change"
    taken: set[int] = set()
    for name, (first, w, h) in written.items():
        assert first >= M.FROZEN_ROWS * K.COLUMNS and first % K.COLUMNS + w <= K.COLUMNS, name
        cells = {first + r * K.COLUMNS + c for r in range(h) for c in range(w)}
        assert not cells & taken, f"{name} lies on another piece"
        taken |= cells
    assert set(K.PIECES) <= set(written)


def test_the_pages_on_disk_are_the_ones_the_code_paints(painted):
    pages, index = painted
    on_disk, entries = M.read_pages(), M.tileset_json_entries()
    assert len(pages) == len(on_disk) == len(entries) == len(K.PAGES)
    for name, page, shipped, entry in zip(K.PAGES, pages, on_disk, entries, strict=True):
        assert shipped.size == page.size == (entry["imagewidth"], entry["imageheight"]), name
        assert entry["tilecount"] == entry["columns"] * shipped.height // T
        assert shipped.tobytes() == page.tobytes(), f"{name}.png is stale: run make maps"
        assert shipped.height <= 4096, "older phones cannot hold a taller picture"
    assert importlib.import_module("mapgen.ground_page").read_index() == index, (
        "kit/ground.json is stale: run make maps"
    )


def test_numbers_run_on_from_page_to_page():
    entries = M.tileset_json_entries()
    for entry, after in zip(entries, entries[1:], strict=False):
        assert entry["firstgid"] + entry["tilecount"] <= after["firstgid"]
    for name in ("bench", max(K.IDS, key=lambda n: K.IDS[n][0])):
        page, row, col = K.page_at(K.cell(name))
        assert K.cell(name) == entries[page]["firstgid"] + row * entries[page]["columns"] + col
    assert K.page_at(entries[-1]["firstgid"] + K.GROUND_COLUMNS + 3) == (len(entries) - 1, 1, 3)


def test_a_piece_keeps_its_size():
    with pytest.raises(ValueError, match="changed size"):
        K.allocate({"bench": [300, 3, 1]})


# ── drawn at the residents' scale ───────────────────────────────────


@pytest.mark.parametrize(
    ("names", "wide", "tall"),
    [
        (("car_red_h", "hatch_blue_h", "pickup_green_h"), (40, 48), (22, 28)),
        (("car_red_v", "car_red_n", "van_white_v"), (28, 32), (30, 40)),
        (("bus_h",), (104, 112), (36, 46)),
        (("schoolbus_h",), (88, 96), (34, 44)),
        (("maple", "linden", "birch", "cherry"), (24, 62), (44, 64)),
        (("oak", "elm"), (80, 96), (80, 96)),
        (("bench", "bench_back"), (26, 32), (12, 16)),
        (("hydrant", "bin", "newsbox", "crate_apples", "pot_a"), (8, 15), (10, 16)),
        (("mailbox",), (9, 14), (18, 24)),
        (("bed_carrots", "bed_lettuce"), (28, 32), (8, 16)),
        (("barrel",), (8, 13), (12, 16)),
        (("chimney_slate",), (14, 16), (28, 32)),
    ],
)
def test_things_are_the_size_they_are_beside_a_person(names, wide, tall):
    for name in names:
        w, h = _drawn(name)
        assert wide[0] <= w <= wide[1], f"{name} is {w} texels wide"
        assert tall[0] <= h <= tall[1], f"{name} is {h} texels tall"


def test_a_door_is_taller_than_whoever_opens_it():
    for name in ("door_red", "door_double_oak", "front_pine_door"):
        assert _drawn(name)[1] > PERSON, name


@pytest.mark.parametrize("name", list(K.PIECES))
def test_every_piece_is_whole_and_stands_on_its_own_ground(name):
    piece = K.PIECES[name]
    art = piece.art
    assert art.w % T == 0 and art.h % T == 0 and any(p[3] for p in art.px)
    assert piece.use and piece.kind in ("prop", "tree", "vehicle", "flat", "wall", "mount", "roof")
    if piece.solid:
        x, y, w, h = piece.solid
        assert 0 <= x and 0 <= y and w > 0 and h > 0 and x + w <= art.w and y + h <= art.h
    for seat in piece.seats:
        # in reach of the thing, in front of it or beside it, never inside
        assert -2 <= seat.x <= art.w + 2 and 0 <= seat.y <= art.h + 6
        x, y, w, h = piece.solid
        assert not (x < seat.x < x + w and y < seat.y < y + h), (
            f"{name}: a seat inside the furniture"
        )
        assert seat.role in ("bench", "table", "stall") and seat.facing in (
            "up",
            "down",
            "left",
            "right",
        )
    for window in art.panes:
        assert all(0 <= x and 0 <= y and x + w <= art.w and y + h <= art.h for x, y, w, h in window)


# ── the palette ─────────────────────────────────────────────────────


def test_season_for_calendar():
    for month, name in enumerate(S.BY_MONTH, start=1):
        assert S.season_for(datetime.date(2026, month, 15)) == name
    assert S.season_for(datetime.date(2026, 3, 1)) == "spring"
    assert S.season_for(datetime.date(2026, 11, 30)) == "autumn"
    assert S.season_for(datetime.date(2026, 12, 1)) == "winter"


def _rgb(value: str) -> tuple[int, int, int]:
    assert re.fullmatch(r"#[0-9a-f]{6}", value)
    return tuple(int(value[i : i + 2], 16) for i in (1, 3, 5))


def test_seasons_json_is_one_complete_exact_table(kit_art):
    """Every colour of the older art is mapped exactly once per season. The
    kit's are not mapped at all, because they are already final, except its
    leaves and petals."""
    payload = _json("seasons.json")
    assert payload == S.payload()
    old = M.first_colours()
    kit = set().union(*map(M.visible_colours, kit_art))
    ground = M.visible_colours(M.read_pages()[-1])
    leaves = set(K.foliage.families("summer"))
    assert not ground & (old | leaves), "painted ground would change with the season"
    assert not kit & old, "a colour in both sheets would be graded in both"
    assert leaves <= kit, f"leaf colours nobody painted: {sorted(leaves - kit)}"
    grade = [(_rgb(a), _rgb(b)) for a, b in payload["grade"]]
    for name, pairs in payload["seasons"].items():
        froms = [a for a, _ in grade] + [_rgb(a) for a, _ in pairs]
        assert len(set(froms)) == len(froms), f"{name}: a colour is mapped twice"
        assert set(froms) == old | leaves, name
    assert set(payload["seasons"]) == set(S.SEASONS) and len(payload["byMonth"]) == 12


def test_the_grade_quiets_the_older_art_without_flattening_it():
    leaves = set(K.foliage.families("summer"))
    loudest = max(rgb_to_lch(src)[1] for src, _ in S.LUTS["spring"])
    assert loudest > 0.19, "the source art is saturated"
    for season in S.SEASONS:
        for src, dst in S.LUTS[season]:
            light, chroma, _ = rgb_to_lch(dst)
            assert chroma <= 0.15, f"{season}: {src} -> {dst} is still neon"
            if src not in S.SOURCES["fruit"] and src not in leaves:  # blossom lightens, leaves fall
                assert abs(light - rgb_to_lch(src)[0]) < 0.13, f"{season}: {src} -> {dst}"
    lawn = [rgb_to_lch(dict(S.LUTS["spring"])[c])[0] for c in S.SOURCES["grass"]]
    source = [rgb_to_lch(c)[0] for c in S.SOURCES["grass"]]
    assert sorted(range(4), key=lawn.__getitem__) == sorted(range(4), key=source.__getitem__)
    assert max(lawn) - min(lawn) < max(source) - min(source), "lawns are calmer than the source"


def test_the_kit_is_as_quiet_as_the_grade(kit_art):
    kit = set().union(*map(M.visible_colours, kit_art))
    loud = [c for c in kit if rgb_to_lch(c)[1] > 0.15]
    assert not loud, f"these shout: {loud}"
    assert len(kit) < 560, "hundreds of near twins: raise kit.TWIN or reuse a ramp"


def test_a_crown_runs_from_shade_to_light_in_every_season():
    """Leaves keep their modelling all year: each ramp climbs, by steps the
    eye can see, or a tree would turn to a flat cut-out in one season."""
    for name, rows in K.foliage.LEAVES.items():
        for season, tones in rows.items():
            light = [rgb_to_lch(c)[0] for c in tones]
            assert light == sorted(light), f"{name} in {season}"
            assert all(b - a > 0.035 for a, b in zip(light, light[1:], strict=False)), (
                f"{name} in {season}: {light}"
            )


def test_paint_never_wears_a_candidate_s_colour():
    """Stance colours belong to residents and their signs. Nothing painted
    may be close enough to one to look like a side taken."""

    def lab(c):
        light, chroma, hue = rgb_to_lch(c)
        return light, chroma * math.cos(math.radians(hue)), chroma * math.sin(math.radians(hue))

    taken = []
    for package in (ROOT / "scenarios").glob("*/scenario.json"):
        for option in json.loads(package.read_text())["options"]:
            taken.append((option["id"], lab(_rgb(option["color"].lower()))))
    assert taken, "no option declares a colour"
    signs = {
        c
        for name in ("yard_board", "banner_plain", "bunting_h")
        for c in {p[:3] for p in K.PIECES[name].art.px if p[3] == 255}
    }
    for c in signs:
        for name, stance in taken:
            assert math.dist(lab(c), stance) > 0.05, (
                f"a blank sign is painted almost {name}'s colour"
            )


def test_apply_lut_remaps_exactly_and_caches():
    small = Image.new("RGBA", (4, 1))
    leaf, brick, lawn = (
        K.foliage.LEAVES["maple"]["summer"][2],
        K.street.BRICKRED[1],
        S.SOURCES["grass"][0],
    )
    small.putdata([(*leaf, 255), (*brick, 255), (*lawn, 96), (0, 0, 0, 0)])
    autumn = S.apply_lut(small, "autumn")
    assert autumn is S.apply_lut(small, "autumn")
    assert autumn.getpixel((0, 0)) == (*K.foliage.LEAVES["maple"]["autumn"][2], 255)
    assert autumn.getpixel((1, 0)) == (*brick, 255), "the kit's paint is final"
    assert autumn.getpixel((2, 0)) == (*dict(S.LUTS["autumn"])[lawn], 96)
    assert autumn.getpixel((3, 0))[3] == 0
    with pytest.raises(ValueError):
        S.apply_lut(small, "monsoon")


# ── what the game is told ───────────────────────────────────────────


def test_exports_are_current():
    assert _json("windowGids.json")["windows"] == export_window_gids.windows(), "run make maps"
    assert _json("windowGids.json")["wallMounts"] == sorted(MOUNTS)
    assert _json("stampDefs.json")["stamps"] == export_window_gids.stamps()
    assert _json("stampDefs.json")["standing"] == sorted(STANDING)
    roads = _json("roadGids.json")
    assert {k: roads[k] for k in export_road_gids.classes()} == export_road_gids.classes()


def test_every_name_the_scene_uses_is_exported():
    """The scene asks for pieces by name; a missing one is simply not drawn,
    and nobody notices until a town looks bare."""
    defs = _json("stampDefs.json")
    source = "\n".join(
        p.read_text()
        for p in (GAME / n for n in ("CivicLayer.ts", "SceneAmbience.ts", "TrafficLayer.ts"))
    )
    asked = set(re.findall(r'ensureStampTexture\((?:this\.)?scene, "([a-z_]+)"\)', source))
    assert {"vote_sign", "banner_plain", "flower_patch"} <= asked, (
        "the scene's calls changed shape: update this test"
    )
    assert asked | {"tree_light", "signal", "signal_green"} <= set(defs["stamps"])
    singles = set(re.findall(r'ensureSingleTexture\((?:this\.)?scene, "([a-z_]+)"\)', source))
    assert singles and singles <= set(defs["singles"])
    for colour in ("red", "blue", "white", "silver", "green"):
        for way in "hvn":
            assert f"car_{colour}_{way}" in defs["stamps"]


def test_windows_light_up_behind_their_own_glass():
    pages = M.read_pages()
    windows = _json("windowGids.json")["windows"]
    corners = [w["topLeftGid"] for w in windows]
    assert len(set(corners)) == len(corners), "two windows share a corner tile"
    shop = next(w for w in windows if w["name"] == "front_navy_books")
    assert shop["panes"] == [{"x": 3, "y": 3, "w": 26, "h": 19}]
    for w in windows:
        page, row, col = K.page_at(w["topLeftGid"])
        x0, y0 = col * T, row * T
        cool = total = 0
        for pane in w["panes"]:
            assert (
                pane["x"] >= 0
                and pane["x"] + pane["w"] <= w["w"] * T
                and pane["y"] + pane["h"] <= w["h"] * T
            )
            for y in range(pane["h"]):
                for x in range(pane["w"]):
                    r, _g, b, a = pages[page].getpixel((x0 + pane["x"] + x, y0 + pane["y"] + y))
                    assert a == 255, f"{w['name']}: a hole in the glass"
                    total += 1
                    cool += b >= r - 2
        # a doorway, stained glass, three clocks
        if not w["name"].startswith(
            ("temple-2", "win_lancet", "steeple", "clock_gable", "station-0")
        ):
            assert cool > total * 0.3, f"{w['name']}: the lamp would light a wall"


def test_ground_classes_do_not_overlap():
    roads = _json("roadGids.json")
    kinds = {k: set(roads[k]) for k in ("sidewalk", "crosswalk", "road", "rough", "grass")}
    names = list(kinds)
    for i, a in enumerate(names):
        assert kinds[a], f"no {a}"
        for b in names[i + 1 :]:
            assert not kinds[a] & kinds[b], f"{a} and {b} share tiles"
    assert {
        K.cell("zebra_h"),
        K.cell("zebra_v"),
        K.cell("track_crossing", 0, 1),
        M.mg("crosswalk_h"),
    } <= kinds["crosswalk"]
    assert {*M.PAVEMENT.fill, *M.PATH.fill, K.cell("platform", 1, 1), M.mg("swk_0")} <= kinds[
        "sidewalk"
    ]
    assert {*M.ASPHALT.fill, K.cell("dash_edge_h"), M.mg("asphalt_0")} <= kinds["road"]


def test_standing_things_have_a_foot_and_a_picture():
    stamps = _json("stampDefs.json")["stamps"]
    for name, piece in K.PIECES.items():
        if piece.kind in ("prop", "vehicle") and not name.startswith(("fence_", "hedge_")):
            assert name in stamps and 0 < foot_of(piece) <= piece.art.h, name


# ── the document ────────────────────────────────────────────────────


def test_the_readme_lists_every_piece():
    contact = importlib.import_module("mapgen.contact")
    text = README.read_text()
    assert contact.with_tables(text) == text, "the kit's tables are stale: run make maps"
    for family in K.FAMILIES:
        assert f"<!-- kit:{family} -->" in text, f"the README has no table for {family}"


def test_names_fold_and_unfold():
    fold = importlib.import_module("mapgen.contact").fold
    assert fold(["bench"]) == ["bench"]
    assert fold(["car_red_h", "car_red_n", "car_blue_h", "car_blue_n"]) == ["car_{red,blue}_{h,n}"]
    assert fold(["front_coal_chair", "front_pine_cakes"]) == [
        "front_coal_chair",
        "front_pine_cakes",
    ]
