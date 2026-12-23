#!/usr/bin/env python3
"""Build a town's map: ``scenarios/<id>/towns/<town>.json`` in, a Tiled map
at ``frontend/public/assets/maps/<scenario>/<town>.tmj`` out.

A town with a layout module, ``layouts/<scenario>/<town>.py`` (hyphens
become underscores), is composed by its ``compose(m)``; any other is laid
out from its landmarks by ``interpret_landmarks``. What follows is the same
for both: civic furniture, places to stand, shade, traffic.

The map holds the five tile layers of ``canvas.py`` and three object layers:

* ``collision``: rectangles nobody can enter;
* ``anchors``: points with string properties. ``kind`` is one of ``tree``
  ``lamp`` ``flower`` ``smoke`` ``water-foam`` ``windpump`` ``prop``
  ``signal`` ``roadsign`` ``label``, the civic ``yardsign`` ``noticeboard``
  ``pollplace`` ``pollrope`` ``banner`` ``bunting`` ``brazier``, or
  ``spot``;
* ``traffic``: lanes and stop lines (``traffic.py``).

Run:
    python3 -m scripts.mapgen.build_maps --scenario nj11-2026 --town dover
    python3 -m scripts.mapgen.build_maps --scenario nj11-2026 --all
"""

from __future__ import annotations

import argparse
import importlib
import json
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from mapgen import buildings as B  # noqa: E402
from mapgen import dressing as D  # noqa: E402
from mapgen import halls as H  # noqa: E402
from mapgen.canvas import MapCanvas, T, stable_seed  # noqa: E402
from mapgen.checks import inspect  # noqa: E402
from mapgen.civics import emit_civic  # noqa: E402
from mapgen.spots import emit_spots  # noqa: E402
from mapgen.terrain import wall_shade  # noqa: E402
from mapgen.tmj import to_tmj  # noqa: E402
from mapgen.traffic import emit_traffic  # noqa: E402

REPO_ROOT = Path(__file__).resolve().parents[2]
MAPS_DIR = REPO_ROOT / "frontend/public/assets/maps"
PACKAGE_ID_RE = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")


# ---------------------------------------------------------------------------
# files
# ---------------------------------------------------------------------------


def validated_id(value: str, *, label: str) -> str:
    if not isinstance(value, str) or PACKAGE_ID_RE.fullmatch(value) is None:
        raise ValueError(f"{label} must use lowercase letters, numbers, and single hyphens")
    return value


def _scenario_town_file(scenario: str, town_id: str) -> Path:
    scenario = validated_id(scenario, label="scenario id")
    town_id = validated_id(town_id, label="town id")
    scenarios_root = (REPO_ROOT / "scenarios").resolve()
    package = scenarios_root / scenario
    town_path = package / "towns" / f"{town_id}.json"
    if package.is_symlink() or town_path.is_symlink():
        raise ValueError("map inputs must not be symbolic links")
    resolved = town_path.resolve()
    if not resolved.is_relative_to(scenarios_root) or not resolved.is_file():
        raise ValueError("town map input is missing or outside the scenarios directory")
    return resolved


def _map_output_path(out_dir: Path, scenario: str, town_id: str) -> Path:
    root = Path(out_dir).resolve()
    scenario_dir = root / validated_id(scenario, label="scenario id")
    if scenario_dir.is_symlink() or not scenario_dir.resolve().is_relative_to(root):
        raise ValueError("map output must stay inside the map directory")
    output = scenario_dir / f"{validated_id(town_id, label='town id')}.tmj"
    if output.resolve().parent != scenario_dir.resolve():
        raise ValueError("map output must remain in its scenario namespace")
    return output


def layout_module(scenario: str, town_id: str):
    """The town's hand-made layout, or None. It is looked up by scenario and
    town together, so another package may reuse a town's id."""
    scenario_module, town_module = scenario.replace("-", "_"), town_id.replace("-", "_")
    if not (Path(__file__).parent / "layouts" / scenario_module / f"{town_module}.py").is_file():
        return None
    return importlib.import_module(f"mapgen.layouts.{scenario_module}.{town_module}")


# ---------------------------------------------------------------------------
# a town nobody has laid out
# ---------------------------------------------------------------------------

TRADES = ("grocer", "cafe", "hardware", "bakery", "bookshop", "pharmacy", "barber", "laundry")
HOUSES = (("cream", "umber", "red"), ("sage", "slate", "oak"), ("white", "slate", "blue"), ("butter", "rust", "green"), ("brick", "slate", "black"))


def interpret_landmarks(m: MapCanvas) -> None:
    """A plain town straight from its landmarks, one recipe to a type."""
    lms = list(m.landmarks.values())
    for lm in lms:
        if lm.type == "road":
            if lm.w >= lm.h:
                m.road_h(lm.y, lm.x, lm.x + lm.w - 1, width=min(4, max(2, lm.h)))
            else:
                m.road_v(lm.x, lm.y, lm.y + lm.h - 1, width=min(4, max(2, lm.w)))
    for n, lm in enumerate(lms):
        x, y, w, h = lm.x, lm.y, min(lm.w, 10), min(lm.h, 9)
        if lm.type == "water":
            m.water({(xx, yy) for xx in range(x, x + lm.w) for yy in range(y, y + lm.h)})
        elif lm.type == "park":
            m.meadow(x, y, lm.w, lm.h)
            D.place(m, "well", x + w // 2 - 1, y + h // 2 - 1, lm.name)
            D.noticeboard(m, x + 1, y + h - 3, lm.name)
            D.place(m, "bench", x + w // 2 + 2, y + h // 2 + 1, lm.name)
            for _ in range(3):
                m.tree(x + 1 + m.rng.randrange(max(1, lm.w - 4)), y + 1 + m.rng.randrange(max(1, lm.h - 3)), m.rng.choice(("maple", "oak", "cherry")))
            m.flowers(x + w // 2, y + h - 2, n=6)
        elif lm.type == "church":
            H.church(m, x, y + max(0, h - 8), max(6, min(w, 8)), max(7, min(h, 8)), landmark=lm.name)
        elif lm.type in ("civic", "transport"):
            H.hall(
                m, x, y, max(6, min(w, 10)), max(6, min(h, 8)), walls="ashlar" if lm.type == "civic" else "brick",
                portico=lm.type == "civic" and w >= 8, canopy=lm.type == "transport", clock=lm.type == "transport", landmark=lm.name,
            )
        elif lm.type == "housing":
            for i in range(max(1, lm.w // 7)):
                walls, roof, door = HOUSES[(n + i) % len(HOUSES)]
                B.house(m, x + i * 7, y, 6, max(6, min(8, h)), walls, roof=roof, door=door, landmark=lm.name)
        elif lm.type in ("building", "commercial"):
            B.shop(m, x, y, max(4, min(w, 9)), max(6, min(h, 7)), TRADES[n % len(TRADES)], walls=m.rng.choice(("brick", "tan", "plaster")), landmark=lm.name)
    m.paint_roads()


# ---------------------------------------------------------------------------
# building
# ---------------------------------------------------------------------------


def emit_labels(m: MapCanvas) -> None:
    """``label``: a landmark's name. A building's is marked on the pavement
    below its door, and the scene hangs it between the floors; an open
    place's is near the top of it."""
    for lm in m.landmarks.values():
        front = m.fronts.get(lm.name, [None])[0]
        if lm.name in m.names:
            x, y = m.names[lm.name]
        elif front:
            x, y = front["door_x"] + front["door_w"] / 2, front["door_y"] + 1.9
        else:
            x, y = lm.x + lm.w / 2, lm.y + (lm.h / 2 if lm.type == "road" else 2)
        m.anchor_px("label", x * T, y * T, name=lm.name, text=lm.name)


def compose_town(scenario: str, town_id: str, town: dict) -> MapCanvas:
    """The whole town in memory, every pass included."""
    m = MapCanvas(town_id, town, seed=stable_seed(f"{scenario}/{town_id}"))
    m.scenario = scenario
    m.base_grass()
    layout = layout_module(scenario, town_id)
    (layout.compose if layout else interpret_landmarks)(m)
    m.flush_markings()
    emit_civic(m)
    emit_spots(m)
    wall_shade(m)
    emit_traffic(m)
    emit_labels(m)
    for fault in inspect(m):
        print(f"  ! {town_id}: {fault}")
    return m


def build_town(scenario: str, town_id: str, out_dir: Path = MAPS_DIR) -> Path:
    from mapgen.render_preview import scenario_season  # it reads what this writes

    town = json.loads(_scenario_town_file(scenario, town_id).read_text())
    m = compose_town(scenario, town_id, town)
    out = _map_output_path(out_dir, scenario, town_id)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(to_tmj(m, season=scenario_season(scenario)), separators=(",", ":")))
    print(f"wrote {out}")
    return out


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--scenario", default="nj11-2026")
    ap.add_argument("--town")
    ap.add_argument("--all", action="store_true")
    ap.add_argument("--preview", action="store_true", help="also render the preview pictures")
    args = ap.parse_args()
    try:
        scenario = validated_id(args.scenario, label="scenario id")
        town = validated_id(args.town, label="town id") if args.town else None
    except ValueError as exc:
        ap.error(str(exc))
    towns = [p.stem for p in sorted((REPO_ROOT / "scenarios" / scenario / "towns").glob("*.json"))] if args.all else [town]
    if not towns or towns == [None]:
        ap.error("pass --town <id> or --all")
    for t in towns:
        build_town(scenario, t)
        if args.preview:
            from mapgen import render_preview

            render_preview.render(t, scenario=scenario, labels=True)


if __name__ == "__main__":
    main()
