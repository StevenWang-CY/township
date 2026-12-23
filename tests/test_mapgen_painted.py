"""Painted ground: shapes with curves, cut into tiles nobody can tell from
the squares they lie next to."""

from __future__ import annotations

import importlib
import math

from scripts.mapgen import moderntiles as M

K = M.K
T = 16


def _module(name: str):
    return importlib.import_module(f"mapgen.{name}")


P = _module("painted")


def test_a_curve_goes_through_its_points_and_a_lane_keeps_beside_it():
    points = [(0, 0), (4, 3), (9, 2), (14, 6)]
    line = P.curve(points)
    for p in points:
        assert min(math.dist(p, q) for q in line) < 1e-6
    assert all(math.dist(a, b) < 0.5 for a, b in zip(line, line[1:], strict=False))
    lane = P.beside(line, 1.25)
    for q in lane:
        assert abs(min(math.dist(q, p) for p in line) - 1.25) < 0.05
    closed = P.curve(points, closed=True)
    assert math.dist(closed[0], closed[-1]) < 0.5


def test_masks_join_cut_and_shrink():
    g = P.Ground(0, 0, 4, 4)
    a, b = g.rect(0, 1, 3, 2), g.rect(1, 1, 3, 2)
    size = lambda m: m.im.histogram()[255]  # noqa: E731
    assert size(a) == size(b) == 3 * 2 * T * T
    assert (
        size(a | b) == 4 * 2 * T * T and size(a & b) == 2 * 2 * T * T and size(a - b) == 2 * T * T
    )
    # the edge of the picture is no edge: what runs off it is not rounded off
    assert size(a.shrunk(1)) == (3 * T - 1) * (2 * T - 2)
    assert sum(size(r) for r in a.rings(3)) == size(a)


def test_plain_ground_costs_no_tiles():
    """The middle of a painted street is the kit's own asphalt, so a town that
    paints its streets shares every plain tile with one that lays them."""
    g = P.Ground(10, 10, 12, 6)
    g.asphalt(g.rect(8, 8, 16, 10))
    pages = M.read_pages()
    known = _module("ground_page")._known(pages)
    ship = _module("ground_page")._shipped
    table: dict = {}
    avoid = M.first_colours()
    for x in range(12):
        cut = g.im.crop((x * T, 2 * T, x * T + T, 3 * T)).tobytes()
        assert ship(cut, lambda c: K.shipped(c, avoid), table) in known
    assert set(g.kinds()) == {"r"}


def test_a_ground_says_what_it_is_to_walk_on():
    g = P.Ground(0, 0, 10, 10)
    g.terrace(g.rect(-1, -1, 12, 4))
    g.steps(4, 2.7, 2, 8)
    g.water(g.rect(0, 7, 10, 4))
    rows = [g.kinds()[y * 10 : y * 10 + 10] for y in range(10)]
    assert rows[1] == "." * 10, "the ground above a terrace is still lawn"
    assert rows[3][:3] == "fff" and rows[3][4:6] == "ss" and rows[3][7:] == "fff", (
        "a flight of steps goes through the wall"
    )
    assert rows[8] == "w" * 10
    shut = lambda px, py: any(x <= px < x + w and y <= py < y + h for x, y, w, h in g.solid())  # noqa: E731
    assert (
        shut(1 * T, 3.5 * T)
        and shut(5 * T, 9 * T)
        and not shut(5 * T, 3.5 * T)
        and not shut(5 * T, 1 * T)
    )


def test_a_curve_carries_a_lane_each_way_and_a_carriageway_only_one():
    roads, traffic = _module("roads"), _module("traffic")
    m = _module("canvas").MapCanvas("t", {"landmarks": []})
    line = P.curve([(-1, 20), (30, 22), (76, 18)])
    m.curves = [
        roads.Curve("both", line, crossings=(30,)),
        roads.Curve("half", P.beside(line, 8), oneway="w"),
    ]
    traffic.emit_traffic(m)
    lanes = [t for t in m.traffic if t["kind"] == "lane"]
    assert [(t["road"], t["dir"]) for t in lanes] == [
        ("both", "e"),
        ("both", "w"),
        ("half", "w"),
        ("half", "w"),
    ]
    for t in lanes:
        run = [p[0] for p in t["points"]]
        assert run == sorted(run, reverse=t["dir"] == "w") and t["through"]
    east, west = lanes[0]["points"], lanes[1]["points"]
    assert sum(y for _, y in east) / len(east) > sum(y for _, y in west) / len(west), (
        "traffic keeps right"
    )
    stops = [t for t in m.traffic if t["kind"] == "stopline"]
    assert len(stops) == 2 and stops[0]["x"] < 30 * T < stops[1]["x"]
    assert m.curves[0].covers(30, 22) and not m.curves[0].covers(30, 24)
