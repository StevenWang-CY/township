#!/usr/bin/env python3
"""Draw a town's map as the game shows it at noon, without the people.

``picture`` follows the scene's order (``TownMap.ts``, ``SceneAmbience.ts``):
ground, props and walls; what hangs on the walls; everything that stands up,
sorted by where its foot is; roofs over all of it. Tiles go through the same
seasonal colour table, and the street lamp is drawn from the same letters
(``frontend/src/game/town/propArt.json``).

Writes ``<town>-preview.png`` (1200x800) and ``<town>-preview@2x.png`` next to
the map.

Run:
    python3 -m scripts.mapgen.render_preview dover [--labels]
"""

from __future__ import annotations

import argparse
import datetime
import json
import sys
from functools import cache
from pathlib import Path

from PIL import Image, ImageDraw

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from mapgen import kit as K  # noqa: E402
from mapgen import moderntiles as M  # noqa: E402
from mapgen import seasons  # noqa: E402
from mapgen import tiles as R  # noqa: E402
from mapgen.build_maps import MAPS_DIR, REPO_ROOT, validated_id  # noqa: E402
from mapgen.dressing import MOUNTS  # noqa: E402

PROP_ART = REPO_ROOT / "frontend/src/game/town/propArt.json"
T = 16


# ---------------------------------------------------------------------------
# tiles and drawings
# ---------------------------------------------------------------------------


@cache
def _sheets(season: str) -> tuple[Image.Image, ...]:
    """The older sheet and every page of ours, in a season's colours."""
    return tuple(seasons.apply_lut(sheet, season).copy() for sheet in (Image.open(M.RPG_TILESET).convert("RGBA"), *M.read_pages()))


@cache
def tile_img(raw: int, season: str) -> Image.Image | None:
    """One tile, mirror flags honoured; None for an empty cell."""
    base = raw & R.GID_MASK
    if base == 0:
        return None
    rpg, *pages = _sheets(season)
    if base >= M.MODERN_FIRSTGID:
        page, row, col = K.page_at(base)
        sheet = pages[page]
    else:
        sheet, (row, col) = rpg, R.rc(base)
    img = sheet.crop((col * T, row * T, (col + 1) * T, (row + 1) * T))
    if raw & R.FLIP_H:
        img = img.transpose(Image.FLIP_LEFT_RIGHT)
    if raw & R.FLIP_V:
        img = img.transpose(Image.FLIP_TOP_BOTTOM)
    return img


@cache
def stamp_img(name: str, season: str, mirror: bool = False) -> Image.Image:
    """A whole piece of the kit."""
    stamp = K.STAMPS[name]
    img = Image.new("RGBA", (stamp.w * T, stamp.h * T))
    for r, c, g in stamp.cells():
        img.alpha_composite(tile_img(g, season), (c * T, r * T))
    return img.transpose(Image.FLIP_LEFT_RIGHT) if mirror else img


@cache
def prop_art(name: str) -> Image.Image:
    """A drawing the scene keeps as letters."""
    art = json.loads(PROP_ART.read_text())[name]
    img = Image.new("RGBA", (len(art["rows"][0]), len(art["rows"])))
    for y, row in enumerate(art["rows"]):
        for x, ch in enumerate(row):
            if ch in art["palette"]:
                c = art["palette"][ch]
                img.putpixel((x, y), (int(c[1:3], 16), int(c[3:5], 16), int(c[5:7], 16), 255))
    return img


@cache
def _flowers(season: str) -> Image.Image:
    img = Image.new("RGBA", (2 * T, T))
    for i, name in enumerate(("flowers_a", "flowers_b")):
        img.alpha_composite(stamp_img(name, season), (i * T, 0))
    return img


@cache
def _yard_sign(season: str) -> Image.Image:
    img = Image.new("RGBA", (T, 2 * T))
    img.alpha_composite(stamp_img("yard_post", season), (0, T))
    img.alpha_composite(stamp_img("yard_board", season), (0, 0))
    return img


# ---------------------------------------------------------------------------
# the picture
# ---------------------------------------------------------------------------


def _stand(canvas: Image.Image, img: Image.Image, px: float, py: float) -> None:
    """Draw with its bottom centre at a point; the map's edge crops it."""
    x, y = int(px - img.width / 2), int(py - img.height)
    left, top = max(0, -x), max(0, -y)
    if x + img.width > 0 and y + img.height > 0 and x < canvas.width and y < canvas.height:
        canvas.alpha_composite(img, (max(0, x), max(0, y)), (left, top))


def _smoke(canvas: Image.Image, px: float, py: float) -> None:
    for i, size in enumerate((4, 5, 6)):
        puff = Image.new("RGBA", (size, size), (230, 227, 218, 150 - i * 35))
        _stand(canvas, puff, px + i * 2, py - 6 - i * 8)


def _foam(canvas: Image.Image, px: float, py: float) -> None:
    for dx, dy in ((-10, -2), (0, 3), (9, -4)):
        canvas.alpha_composite(Image.new("RGBA", (2, 2), (255, 255, 255, 150)), (int(px + dx), int(py + dy)))


def props_of(obj: dict) -> dict[str, str]:
    return {p["name"]: str(p["value"]) for p in obj.get("properties", [])}


def picture(tmj: dict, season: str, paper: tuple[int, int, int, int] = (40, 44, 40, 255)) -> Image.Image:
    """The whole map, 16 texels to a tile, on ``paper``."""
    w, h = tmj["width"], tmj["height"]
    canvas = Image.new("RGBA", (w * T, h * T), paper)
    layers = {ly["name"]: ly for ly in tmj["layers"]}

    def draw(name: str, only=None) -> None:
        for i, raw in enumerate(layers[name]["data"] if name in layers else ()):
            if raw and (only is None or only(raw & R.GID_MASK)):
                canvas.alpha_composite(tile_img(raw, season), ((i % w) * T, (i // w) * T))

    for name in ("ground", "ground-detail", "deco-below", "buildings-base"):
        draw(name)
    draw("buildings-top", lambda g: g in MOUNTS)

    anchors = [(props_of(o), o) for o in layers.get("anchors", {}).get("objects", [])]
    for props, o in sorted(anchors, key=lambda a: float(a[0].get("foot", a[1]["y"]))):
        kind, x, y = props.get("kind"), o["x"], o["y"]
        if kind in ("tree", "prop"):
            _stand(canvas, stamp_img(props["stamp"], season, "mirror" in props), x, y)
        elif kind == "lamp":
            _stand(canvas, prop_art("lamp"), x, y)
        elif kind == "flower":
            _stand(canvas, _flowers(season), x, y)
        elif kind == "yardsign":
            _stand(canvas, _yard_sign(season), x, y)
        elif kind == "banner":
            _stand(canvas, stamp_img("banner_plain", season), x, y)
        elif kind == "water-foam":
            _foam(canvas, x, y)

    draw("buildings-top", lambda g: g not in MOUNTS)
    for props, o in anchors:  # hearths are cold at noon
        if props.get("kind") == "smoke" and props.get("mode") != "hearth":
            _smoke(canvas, o["x"], o["y"])
    return canvas


# ---------------------------------------------------------------------------
# files
# ---------------------------------------------------------------------------


def asset_path(scenario: str, filename: str) -> Path:
    """A file in a scenario's map folder, and nowhere else."""
    root = MAPS_DIR.resolve()
    scenario_dir = root / validated_id(scenario, label="scenario id")
    if scenario_dir.is_symlink() or not scenario_dir.resolve().is_relative_to(root):
        raise ValueError("map pictures must stay inside the map directory")
    path = scenario_dir / filename
    if path.resolve().parent != scenario_dir.resolve():
        raise ValueError("map pictures must stay inside their scenario namespace")
    return path


def read_map(scenario: str, town_id: str) -> dict:
    path = asset_path(scenario, f"{validated_id(town_id, label='town id')}.tmj")
    if path.is_symlink() or not path.is_file():
        raise ValueError("generated town map is missing or unsafe")
    return json.loads(path.read_text())


def scenario_season(scenario: str) -> str:
    """The season of a scenario's decision day (``dates.decision_day``), as
    the running game picks it; summer if the package does not say."""
    scenarios_root = (REPO_ROOT / "scenarios").resolve()
    path = scenarios_root / validated_id(scenario, label="scenario id") / "scenario.json"
    if path.is_symlink() or not path.resolve().is_relative_to(scenarios_root) or not path.is_file():
        return "summer"
    day = (json.loads(path.read_text()).get("dates") or {}).get("decision_day")
    try:
        return seasons.season_for(datetime.date.fromisoformat(str(day)))
    except (TypeError, ValueError):
        return "summer"


def _letter(canvas: Image.Image, tmj: dict) -> None:
    """Landmark names, where the scene hangs them."""
    draw = ImageDraw.Draw(canvas)
    anchors = next((ly["objects"] for ly in tmj["layers"] if ly["name"] == "anchors"), [])
    for o in anchors:
        props = props_of(o)
        if props.get("kind") != "label":
            continue
        text = props.get("text") or o["name"]
        x, y = o["x"] - draw.textlength(text) / 2, o["y"]
        for dx, dy in ((1, 1), (-1, 1), (1, -1), (-1, -1)):
            draw.text((x + dx, y + dy), text, fill=(20, 20, 20, 160))
        draw.text((x, y), text, fill=(255, 250, 235, 210))


def render(town_id: str, scenario: str = "nj11-2026", labels: bool = False, season: str | None = None) -> Path:
    """Write a town's preview, at one and two times its size."""
    tmj = read_map(scenario, town_id)
    season = season or scenario_season(scenario)
    if season not in seasons.SEASONS:
        raise ValueError(f"unknown season {season!r}")
    canvas = picture(tmj, season)
    if labels:
        _letter(canvas, tmj)
    out = asset_path(scenario, f"{town_id}-preview.png")
    canvas.save(out)
    canvas.resize((canvas.width * 2, canvas.height * 2), Image.NEAREST).save(asset_path(scenario, f"{town_id}-preview@2x.png"))
    print(f"wrote {out}")
    return out


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("town")
    ap.add_argument("--scenario", default="nj11-2026")
    ap.add_argument("--labels", action="store_true")
    ap.add_argument("--season", choices=seasons.SEASONS, help="default: the season of the scenario's decision day")
    args = ap.parse_args()
    render(args.town, scenario=args.scenario, labels=args.labels, season=args.season)


if __name__ == "__main__":
    main()
