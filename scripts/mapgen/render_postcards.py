#!/usr/bin/env python3
"""Postcards: a 14x9-tile crop of every town's set-piece.

Each layout module exports ``POSTCARD = (tx, ty)``, the top-left tile of the
corner people remember the town by. The card is cut from the same picture as
the preview (``render_preview.picture``), so it has the same season, the same
lamps and the same people-free noon. Next to the previews it writes:

- ``<town>-postcard.png``      224x144
- ``<town>-postcard@2x.png``   448x288, each texel doubled

A town without a layout module gets a crop of its middle.

Run:
    python3 scripts/mapgen/render_postcards.py --scenario nj11-2026 --town dover
    python3 scripts/mapgen/render_postcards.py --all
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from mapgen.build_maps import (  # noqa: E402
    PACKAGE_ID_RE,
    REPO_ROOT,
    layout_module,
    validated_id,
)
from mapgen.render_preview import (  # noqa: E402
    T,
    asset_path,
    picture,
    read_map,
    scenario_season,
)

#: The card in tiles.
CARD_W, CARD_H = 14, 9


def crop_origin(scenario: str, town_id: str, map_w: int, map_h: int) -> tuple[int, int]:
    """The card's top-left tile, kept on the map."""
    layout = layout_module(validated_id(scenario, label="scenario id"), validated_id(town_id, label="town id"))
    tx, ty = getattr(layout, "POSTCARD", ((map_w - CARD_W) // 2, (map_h - CARD_H) // 2))
    return max(0, min(map_w - CARD_W, tx)), max(0, min(map_h - CARD_H, ty))


def render(town_id: str, scenario: str = "nj11-2026") -> Path:
    tmj = read_map(scenario, town_id)
    tx, ty = crop_origin(scenario, town_id, tmj["width"], tmj["height"])
    box = (tx * T, ty * T, (tx + CARD_W) * T, (ty + CARD_H) * T)
    card = picture(tmj, scenario_season(scenario)).crop(box).convert("RGB")
    out = asset_path(scenario, f"{town_id}-postcard.png")
    card.save(out)
    card.resize((card.width * 2, card.height * 2), Image.NEAREST).save(asset_path(scenario, f"{town_id}-postcard@2x.png"))
    print(f"wrote {out} (tiles {tx},{ty})")
    return out


def _towns(scenario: str) -> list[str]:
    towns_dir = REPO_ROOT / "scenarios" / validated_id(scenario, label="scenario id") / "towns"
    return [p.stem for p in sorted(towns_dir.glob("*.json")) if not p.is_symlink()]


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--scenario", default="nj11-2026")
    ap.add_argument("--town")
    ap.add_argument("--all", action="store_true", help="every town of every scenario package")
    args = ap.parse_args()
    packages = [args.scenario]
    if args.all:
        packages = [p.name for p in sorted((REPO_ROOT / "scenarios").iterdir()) if PACKAGE_ID_RE.fullmatch(p.name) and (p / "towns").is_dir()]
    try:
        for scenario in packages:
            for town in [args.town] if args.town and not args.all else _towns(scenario):
                render(town, scenario=scenario)
    except ValueError as exc:
        ap.error(str(exc))


if __name__ == "__main__":
    main()
