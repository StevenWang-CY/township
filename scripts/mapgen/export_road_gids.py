#!/usr/bin/env python3
"""Write which ground is what for the walkers: ``frontend/src/game/roadGids.json``.

The nav grid (``NavGrid.ts``) prices the ground by its tile. Pavement,
paths, decks and platforms are cheap; a zebra or a level crossing nearly as
cheap; asphalt so dear that people cross where the paint is; ballast dearest
of what can be walked. ``grass`` lists the darker lawn, priced like any
grass; whatever is in no list is grass too. The tiles of the first kit stay
classed, so a map drawn with them still works.

Run:  python3 scripts/mapgen/export_road_gids.py
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from mapgen import moderntiles as M  # noqa: E402
from mapgen import tiles as R  # noqa: E402
from mapgen.underfoot import ASPHALT, CROSSINGS, DARK_GRASS, PAVED, ROUGH, blob_gids  # noqa: E402

REPO_ROOT = Path(__file__).resolve().parents[2]
OUT = REPO_ROOT / "frontend/src/game/roadGids.json"


def _first_kit(*prefixes: str) -> set[int]:
    return {M.mg(name) for name in M.IDS if name.startswith(prefixes)}


def classes() -> dict[str, list[int]]:
    crosswalk = set(CROSSINGS) | _first_kit("crosswalk_", "rail_x")
    sidewalk = set(PAVED) | blob_gids(R.PATH_TAN) | _first_kit("swk_", "worn_")
    road = set(ASPHALT) | _first_kit("asphalt_", "asp_", "dash_", "parking_stall", "storm_drain")
    rough = set(ROUGH) | blob_gids(R.GRAVEL) | _first_kit("rail_h")
    out: dict[str, list[int]] = {}
    taken: set[int] = set()
    for name, gids in (("crosswalk", crosswalk), ("sidewalk", sidewalk), ("road", road), ("rough", rough), ("grass", set(DARK_GRASS))):
        out[name] = sorted(gids - taken)
        taken |= gids
    return out


def main() -> None:
    kinds = classes()
    payload = {"_generated": "scripts/mapgen/export_road_gids.py — do not edit", "tileSize": R.TILE_SIZE, **kinds}
    OUT.write_text(json.dumps(payload, separators=(",", ":"), ensure_ascii=False) + "\n")
    print(f"wrote {OUT.relative_to(REPO_ROOT)}: " + ", ".join(f"{len(gids)} {name}" for name, gids in kinds.items()))


if __name__ == "__main__":
    main()
