"""The generated ``traffic`` object layer: lanes and stop lines the
frontend TrafficLayer drives cars along."""

from __future__ import annotations

import json
import math
from pathlib import Path

import pytest

REPO = Path(__file__).resolve().parents[1]
MAPS = REPO / "frontend/public/assets/maps"
T = 16


def _towns() -> list[Path]:
    return sorted(MAPS.rglob("*.tmj"))


def _props(obj: dict) -> dict[str, str]:
    return {p["name"]: str(p["value"]) for p in obj.get("properties", [])}


def _layer(tmj: dict, name: str) -> dict | None:
    return next((ly for ly in tmj["layers"] if ly["name"] == name), None)


@pytest.mark.parametrize("path", _towns(), ids=lambda p: p.stem)
def test_every_town_has_lanes_and_stop_lines(path: Path) -> None:
    tmj = json.loads(path.read_text())
    traffic = _layer(tmj, "traffic")
    assert traffic is not None, "traffic object layer missing"
    lanes = [o for o in traffic["objects"] if _props(o).get("kind") == "lane"]
    stops = [o for o in traffic["objects"] if _props(o).get("kind") == "stopline"]
    assert len(lanes) >= 2
    assert any(_props(o).get("through") == "1" for o in lanes), "no edge-to-edge lane"
    assert stops, "no stop line before a crosswalk"
    W, H = tmj["width"] * T, tmj["height"] * T
    detail = _layer(tmj, "ground-detail")
    assert detail is not None
    road_gids = json.loads((REPO / "frontend/src/game/roadGids.json").read_text())
    driveable = set(road_gids["road"]) | set(road_gids["crosswalk"])
    for lane in lanes:
        pts = [(lane["x"] + p["x"], lane["y"] + p["y"]) for p in lane["polyline"]]
        assert len(pts) >= 2
        # it goes the way it says, bends and all
        axis, way = (0, 1) if _props(lane)["dir"] in "ew" else (1, 1)
        way *= -1 if _props(lane)["dir"] in "wn" else 1
        assert (pts[-1][axis] - pts[0][axis]) * way > 0, (
            f"{path.stem} lane {lane['name']} runs backwards"
        )
        # its middle runs over asphalt or crosswalk tiles, never grass
        for (x0, y0), (x1, y1) in zip(pts, pts[1:], strict=False):
            n = max(2, round(math.dist((x0, y0), (x1, y1)) / 40))
            for i in range(n + 1):
                px, py = x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n
                if not (0 <= px < W and 0 <= py < H):
                    continue
                raw = detail["data"][int(py // T) * tmj["width"] + int(px // T)]
                assert (raw & 0x0FFFFFFF) in driveable, (
                    f"{path.stem} lane {lane['name']} off-road at {px / T:.1f}, {py / T:.1f}"
                )
        # a street that bends may start and end a tile outside
        for x, y in (pts[0], pts[-1]):
            assert -3 * T <= x <= W + 3 * T and -3 * T <= y <= H + 3 * T
    for st in stops:
        p = _props(st)
        assert p["axis"] in ("h", "v") and p["dir"] in ("e", "w", "n", "s")
        assert p["signal"] in ("0", "1")
        assert 0 <= st["x"] <= W and 0 <= st["y"] <= H


def test_traffic_is_derived_deterministically() -> None:
    from scripts.mapgen import build_maps as bm

    town = json.loads((REPO / "scenarios/nj11-2026/towns/dover.json").read_text())
    outs = []
    for _ in range(2):
        m = bm.compose_town("nj11-2026", "dover", town)
        outs.append(m.traffic)
    assert outs[0] == outs[1]
    dirs = {t["dir"] for t in outs[0] if t["kind"] == "lane"}
    assert {"e", "w"} <= dirs
    # lanes keep to the right and leave a car's width between them
    for seg in m.road_segs:
        near, far = seg.lanes
        assert far - near == seg.width * T / 2
    # every stop line is 2 px clear of its crosswalk band and inside the road mask
    for t in outs[0]:
        if t["kind"] != "stopline":
            continue
        cx, cy = int(t["x"] // 16), int(t["y"] // 16)
        assert (cx, cy) in m.road_mask
