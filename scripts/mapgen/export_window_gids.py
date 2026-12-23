#!/usr/bin/env python3
"""Write what the game needs to know about tiles, so that nothing there ever
names a tile by number.

* ``frontend/src/game/windowGids.json``: every window that can light up, by
  the gid of its top-left tile, with the rectangles of its glass. The panes
  are recorded by the painter of each piece (``Art.panes``), so the lamps are
  always behind the glass. ``wallMounts`` lists the tiles of the roof layer
  that hang on a wall and are drawn behind people.
* ``frontend/src/game/stampDefs.json``: pieces the scene draws itself, as
  grids of gids: trees, vehicles, everything a ``prop`` anchor stands up,
  the traffic lights, the election's things, the windpump's wheel. ``singles`` are one-tile
  pieces, ``standing`` the tiles that ``prop`` anchors duplicate, and
  ``lit`` the colours that change when a lamp is on (headlamps, a bus's
  windows), as ``[from, to]`` pairs.
* ``frontend/src/game/seasons.json``: the palette (``seasons.py``).

Run:  python3 scripts/mapgen/export_window_gids.py
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from mapgen import kit as K  # noqa: E402
from mapgen import moderntiles as M  # noqa: E402
from mapgen import seasons  # noqa: E402
from mapgen import tiles as R  # noqa: E402
from mapgen.dressing import MOUNTS, STANDING  # noqa: E402

REPO_ROOT = Path(__file__).resolve().parents[2]
GAME = REPO_ROOT / "frontend/src/game"
T = R.TILE_SIZE

#: One-tile pieces the scene asks for by name.
SINGLES = ("yard_post", "yard_board", "ballot_box", "stanchion", "rope_h", "bunting_h", "brazier")


def windows() -> list[dict]:
    """Each window as the smallest block of tiles that holds its glass."""
    out = []
    for name, piece in K.PIECES.items():
        if piece.kind not in ("wall", "roof"):
            continue
        for i, panes in enumerate(piece.art.panes):
            c0, r0 = min(x for x, _, _, _ in panes) // T, min(y for _, y, _, _ in panes) // T
            c1, r1 = max(x + w - 1 for x, _, w, _ in panes) // T, max(y + h - 1 for _, y, _, h in panes) // T
            out.append({
                "name": name if len(piece.art.panes) == 1 else f"{name}-{i}",
                "topLeftGid": K.cell(name, c0, r0),
                "w": c1 - c0 + 1,
                "h": r1 - r0 + 1,
                "panes": [{"x": x - c0 * T, "y": y - r0 * T, "w": w, "h": h} for x, y, w, h in panes],
            })
    return out


def _entry(gids) -> dict:
    return {"w": len(gids[0]), "h": len(gids), "gids": [list(row) for row in gids]}


def stamps() -> dict[str, dict]:
    """Every piece the scene may draw as a picture of its own."""
    alone = [n for n, p in K.PIECES.items() if p.kind in ("tree", "prop", "vehicle") and not n.startswith(("fence_", "hedge_"))]
    parts = ("banner_plain", "windpump_wheel_a", "windpump_wheel_b", "windpump_wheel_c")
    out = {name: _entry(K.STAMPS[name].gids) for name in (*alone, *parts)}
    out["yard_sign"] = _entry([[K.cell("yard_board")], [K.cell("yard_post")]])
    out["flower_patch"] = _entry([[K.cell("flowers_a"), K.cell("flowers_b")]])
    out["tree_light"] = out["maple"]
    return out


def _write(path: Path, payload: dict, note: str) -> None:
    payload = {"_generated": "scripts/mapgen/export_window_gids.py — do not edit", **payload}
    path.write_text(json.dumps(payload, separators=(",", ":"), ensure_ascii=False) + "\n")
    print(f"wrote {path.relative_to(REPO_ROOT)}: {note}")


def main() -> None:
    glass = windows()
    _write(GAME / "windowGids.json", {"tileSize": T, "windows": glass, "wallMounts": sorted(MOUNTS)}, f"{len(glass)} windows, {len(MOUNTS)} wall mounts")
    drawn = stamps()
    lit = [[seasons.hex_of(a), seasons.hex_of(b)] for a, b in K.LIT]
    sheets = {"rpg-tileset": {"firstgid": R.FIRST_GID, "columns": R.COLS}}
    sheets |= {e["name"]: {"firstgid": e["firstgid"], "columns": e["columns"]} for e in M.tileset_json_entries()}
    _write(
        GAME / "stampDefs.json",
        {"tileSize": T, "sheets": sheets, "stamps": drawn, "singles": {n: K.cell(n) for n in SINGLES}, "standing": sorted(STANDING), "lit": lit},
        f"{len(drawn)} stamps",
    )
    seasons.write_json(GAME / "seasons.json")
    print("wrote frontend/src/game/seasons.json: " + ", ".join(f"{name} x{len(lut)}" for name, lut in seasons.LUTS.items()))


if __name__ == "__main__":
    main()
