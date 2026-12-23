"""The faults ``mapgen/checks.py`` looks for, made on purpose.

A shipped town must build without a word from it
(``test_nothing_was_left_out_for_want_of_room``). These make sure that the
silence means something.
"""

from __future__ import annotations

import importlib

import pytest

from scripts.mapgen import moderntiles as M

K = M.K
T = 16


def _module(name: str):
    return importlib.import_module(f"mapgen.{name}")


@pytest.fixture
def m():
    """A lawn with a street across it and a shop on the street."""
    m = _module("canvas").MapCanvas(
        "t",
        {"landmarks": [{"name": "Shop", "x": 320, "y": 160, "width": 96, "height": 96}]},
        seed=3,
    )
    m.base_grass()
    m.road_h(20, 0, 74)
    m.crosswalk("h", 20, 12)
    m.pave(0, 18, 75, 2)
    _module("buildings").shop(m, 20, 12, 6, 6, "bakery", landmark="Shop")
    m.paint_roads()
    return m


def _faults(m) -> str:
    if hasattr(m, "nav"):
        del m.nav
    return "\n".join(_module("checks").inspect(m))


def test_a_sound_town_has_none(m):
    _module("spots").emit_spots(m)
    assert not _faults(m)


def test_a_hole_in_a_wall(m):
    m.set("buildings-base", 21, 14, 0)
    m.set("buildings-top", 21, 14, 0)
    assert "a hole in the wall at (21, 14)" in _faults(m)


def test_a_hole_in_a_building_that_comes_whole(m):
    _module("halls").station(m, 40, 5)
    assert not _faults(m)
    m.set("buildings-base", 44, 11, 0)
    assert "in the building at (40, 10)" in _faults(m)


def test_a_plant_in_a_wall(m):
    m.anchor("prop", 22, 16, stamp="shrub_small", foot=17 * T)
    assert "shrub_small grows out of a wall" in _faults(m)


def test_a_lamp_in_the_road(m):
    """A straight street, and one that bends: there the kerb runs through the
    middle of a tile, and its foot is what counts."""
    roads = _module("roads")
    m.curves = [roads.Curve("bend", [(30, 30), (40, 31), (50, 34)])]
    m.anchor_px("lamp", 160, 21 * T)
    assert "lamp stands in the road at (10.0, 20.9)" in _faults(m)
    m.anchors.pop()
    m.anchor_px("lamp", 40 * T, 29.4 * T)
    assert "in the road" not in _faults(m)
    m.anchor_px("lamp", 40 * T, 29.9 * T)
    assert "lamp stands in the road at (40.0, 29.8)" in _faults(m)
    m.anchor("prop", 40, 30, stamp="car_red_h", foot=32 * T)
    assert "car_red_h" not in _faults(m), "that is what a road is for"


@pytest.mark.parametrize("what", ["lamp", "tree"])
def test_a_face_behind_something(m, what):
    m.anchor_px("spot", 400, 18.85 * T, name="Shop", role="lawn", facing="down")
    assert not _faults(m)
    if what == "lamp":
        m.anchor_px("lamp", 402, 19.6 * T)
    else:
        m.anchor_px("tree", 400, 21 * T, stamp="maple")
    assert (
        f"{'lamp' if what == 'lamp' else 'maple'} hides whoever is at the Shop lawn spot"
        in _faults(m)
    )


def test_somebody_in_the_only_way_past(m):
    dressing = _module("dressing")
    for y in range(3, 17):
        if y != 10:
            dressing.fence(m, "rail", 30, y, 30, y)
    m.collide(30, 0, 1, 10)
    m.collide(30, 11, 1, 9)
    m.anchor_px("spot", 30.5 * T, 10.5 * T, name="Shop", role="lawn", facing="down")
    assert "nobody gets past the Shop lawn spot" in _faults(m)


def test_an_end_on_the_outermost_tiles(m):
    """The land beyond the map is the last tile over and over: a pavement
    that stops there would stop sixteen times, and a corner is lawn."""
    m.pave(0, 30, 75, 2)
    m.paint_roads()
    assert "past the map" not in _faults(m), "it runs straight off either side"
    m.pave(0, 40, 1, 2)
    m.pave(0, 49, 2, 1)
    m.paint_roads()
    assert "the ground at (0, 40) breaks where it runs on past the map" in _faults(m)
    assert "the corner of the map at (0, 49) is not lawn" in _faults(m)


def test_two_signs_on_one_spot(m):
    m.anchor("yardsign", 40, 15)
    m.anchor("yardsign", 41, 15)
    assert "yard signs on top of each other" in _faults(m)


def test_a_place_no_pavement_reaches(m):
    m.anchor_px("spot", 40.5 * T, 10.85 * T, name="Shop", role="lawn", facing="down")
    assert not _faults(m)
    for x, y, w, h in ((38, 8, 6, 0.5), (38, 12.5, 6, 0.5), (38, 8, 0.5, 5), (43.5, 8, 0.5, 5)):
        m.collide(x, y, w, h)
    assert "no pavement reaches Shop lawn" in _faults(m)


def test_a_talk_says_what_is_wrong_with_it(m, capsys):
    m.talk("Shop", 28.5, 19)
    m.talk("Shop", 40, 21)
    m.talk("Shop", 1, 18)
    _module("spots").emit_spots(m)
    said = capsys.readouterr().out
    assert "at (40, 21): nobody can stand" in said and "it is a street" in said
    assert "at (1, 18)" in said and "too near the edge of the map" in said
    assert "(28.5, 19)" not in said
    pair = [a for a in m.anchors if a["props"].get("role") == "chat"]
    assert [a["x"] for a in pair] == [28 * T, 30 * T] and {a["y"] for a in pair} == {19.85 * T}
