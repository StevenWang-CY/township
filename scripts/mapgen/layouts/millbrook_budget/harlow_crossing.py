"""Harlow Crossing (millbrook-budget), 75x50 tiles.

The side of the river that grew up along a road. Route 9 is five lanes wide
of patches, tar and potholes, with a heave past the plaza that has been there
since '96, and the town's only traffic lights are where Depot Road crosses it.

    Route 9 ............. rows 22-26, exits west and east; Culvert 9 takes
                          the creek under it at col 30
    Depot Road .......... cols 50-52, exits north and south
    Harlow Plaza ........ one roof over four shops, cols 2-18, behind its car
                          park; the board by the road
    Rocco's ............. cols 22-28, under the slice
    the school .......... the gym, cols 32-38, and the 1968 wing, cols 39-47;
                          Bus 7 waiting
    the church .......... cols 56-63, older than all of it
    the firehouse ....... cols 34-41, its tower, Engine 2 on the apron
    Fairview ............ ranches on a drive that floods at the far end
    Community Fields .... a pitch in the river's bend, south-east
"""

from __future__ import annotations

import math

from mapgen import buildings as B
from mapgen import dressing as D
from mapgen import halls as H
from mapgen.canvas import MapCanvas
from mapgen.kit.brush import hx
from mapgen.painted import Ground, curve
from mapgen.roads import Curve
from mapgen.terrain import edge_ring, ground_shade, ground_wear

#: Roads leaving the map: (side, the road's first row or column, sign).
EXITS = [
    ("w", 22, "TO COUNTY RD 7"),
    ("e", 22, "TO MILLBROOK"),
    ("n", 50, "TO RIDGE RD"),
    ("s", 50, "TO THE QUARRY"),
    ("w", 41, "TO FAIRVIEW HILL"),
]

#: Top-left tile of the 14x9 postcard: Rocco's under its slice, the creek, the willow.
POSTCARD = (19, 10)

PLAZA, ROCCOS, SCHOOL, ROUTE = "Harlow Plaza", "Rocco's Slice House", "Harlow Elementary School", "Route 9"
FIREHOUSE, FAIRVIEW, FIELDS, CHURCH = "Harlow Firehouse", "Fairview Subdivision", "Community Fields", "Harlow Congregational Church"

NINE = [(-1, 24.5), (76, 24.5)]
DEPOT = [(51.5, -1), (51.5, 51)]
FAIRVIEW_DRIVE = curve([(-1, 42.5), (4, 42.5), (12, 42.6), (20, 42), (24, 38.4), (24.5, 33), (24.5, 27)])
CROSSINGS = {"nine": (18.4, 48, 53.4), "depot": (19.8, 27.6), "drive": (16,)}


def _ground() -> Ground:
    g = Ground(0, 0, 75, 50)
    g.water(
        g.stroke(curve([(30.7, -3), (30.7, 1), (30.7, 2.2), (30.2, 5), (31, 12), (30.4, 21)]), 1.7)
        | g.stroke(curve([(30.6, 27), (29.4, 33), (30.8, 40), (28.8, 45), (29, 48.6), (29, 52)]), 1.7),
        ripples=14,
    )
    bend = curve([
        (79, 46), (75.4, 46), (73.6, 46), (72.6, 46), (67, 46), (63.4, 46.4), (61.7, 47.3), (61.4, 48.2), (61.4, 49), (61.4, 50.4), (61.4, 54),
    ])
    g.water(g.stroke(bend, 4), ripples=30)

    nine, depot, drive = g.stroke(NINE, 5), g.stroke(DEPOT, 3), g.stroke(FAIRVIEW_DRIVE, 3)
    lots = (
        g.rect(1.6, 16, 18.6, 3.8, 0.3) | g.rect(9, 19, 2.4, 4)  # the plaza's
        | g.rect(40, 15.4, 8, 3.2, 0.6) | g.rect(47, 15.4, 4, 2.4)  # the buses'
        | g.rect(64.4, 16, 9.2, 5, 0.3) | g.rect(66, 20, 2.6, 3) | g.rect(71, 20, 2.6, 3)  # the pumps'
        | g.rect(33, 37, 16, 3.8, 0.4) | g.rect(47, 38, 4, 2.6)  # the apron
        | g.rect(11.4, 38, 2.2, 4)  # a drive
    )
    g.pavement(
        g.rect(-1, 20.4, 78, 1.8) | g.rect(-1, 26.8, 78, 1.8) | g.stroke(DEPOT, 6) | g.stroke(FAIRVIEW_DRIVE, 6)
        | g.rect(1.6, 14, 19, 2.2) | g.rect(1, 14, 20.6, 7)  # before the plaza
        | g.rect(21, 19.8, 11.6, 1.4) | g.rect(32.6, 13, 16, 2.6) | g.rect(39, 13, 9.6, 7) | g.rect(57.8, 20, 4.4, 1.2)
        | g.rect(63.6, 15.4, 10.4, 6) | g.rect(32.4, 36.6, 17, 4.8, 0.4),
    )
    g.asphalt(nine | depot | drive | lots)
    cross = g.rect(48, 20, 7, 9)
    g.edge_lines(NINE, 5, but=cross)
    g.dashes(NINE, but=g.rect(46, 20, 11, 9))
    g.dashes(DEPOT, but=g.rect(46, 18, 11, 13))
    g.dashes(FAIRVIEW_DRIVE, but=nine.grown(24))
    # what fourteen thousand cars a day do
    for x, y, w, h in (
        (3, 22.6, 5, 1.6), (26, 24.8, 6.4, 1.7), (36, 22.5, 3, 1.5), (58, 25, 7, 1.6), (13, 25, 2.4, 1.4), (69, 22.7, 3.4, 1.5),
    ):
        g.patched(g.rect(x, y, w, h, 0.1) & nine)
    for line in (
        [(8, 22.3), (9, 23.4), (8.6, 24.6), (9.6, 26.7)], [(15, 22.2), (15.6, 23.6), (17, 24.2)],
        [(33, 26.8), (33.8, 25), (35, 24.6), (35.4, 23.2)], [(40, 24), (42, 24.3), (44, 23.6)],
        [(60, 22.3), (60.6, 23.8), (62, 24.4)], [(64, 23.4), (66, 23.9)], [(1, 25.6), (3, 25.2), (4.4, 26)],
    ):
        g.cracks(curve(line))
    for x, y, r in ((12, 23.5, 0.55), (34.2, 23.8, 0.6), (38.4, 25.6, 0.45), (57, 23.6, 0.5), (6, 25.2, 0.4)):
        g.pothole(x, y, r, wet=r > 0.5)
    heave = g.stroke(curve([(22.4, 21.9), (22.8, 23.5), (22.3, 25), (22.7, 27.1)]), 0.9) & nine
    g.tint(heave, (240, 232, 210), 40)
    g.tint(heave - heave.moved(-5, 0), (43, 34, 48), 70)
    for at in CROSSINGS["nine"]:
        g.zebra(at, nine)
    for at in CROSSINGS["depot"]:
        g.zebra(at, depot, way="v")
    g.zebra(CROSSINGS["drive"][0], drive)
    g.zebra(30, g.stroke([(24.5, 28), (24.5, 34)], 3), way="v")
    # the far end of the drive, most Aprils and some Novembers
    g.tint(g.blob([(1.6, 42), (4.8, 41.4), (8, 42.2), (7.4, 43.6), (4, 44), (1.3, 43.2)]), hx("#6fa0b4"), 150)
    # hopscotch, from the school's door to the gym's
    for dx, dy in ((0, 0), (0.8, 0), (1.6, -0.38), (1.6, 0.38), (2.4, 0), (3.2, -0.38), (3.2, 0.38)):
        x, y = 34 + dx, 14.4 + dy
        g.chalk([(x, y), (x + 0.75, y), (x + 0.75, y - 0.7), (x, y - 0.7), (x, y)], 1)
    # the pitch
    field = g.rect(56.4, 30.4, 14.2, 13)
    g.mown(field, lean=0)
    for line in (
        [(57, 31), (70, 31)], [(70, 31), (70, 42.8)], [(70, 42.8), (57, 42.8)], [(57, 42.8), (57, 31)], [(57, 37), (70, 37)],
        [(60.6, 31), (60.6, 33.2)], [(60.6, 33.2), (66.4, 33.2)], [(66.4, 33.2), (66.4, 31)],
        [(63.5 + 1.7 * math.cos(k * math.pi / 16), 37 + 1.6 * math.sin(k * math.pi / 16)) for k in range(33)],
    ):
        g.chalk(line, 1)
    g.path(g.stroke(curve([(54, 30), (55.4, 36), (56, 43), (54.6, 47)]), 1.5))
    return g


PAINTED = {"ground": _ground}


def compose(m: MapCanvas) -> None:
    m.painted("ground")
    m.curves = [
        Curve("nine", NINE, width=5, crossings=CROSSINGS["nine"]),
        Curve("depot", DEPOT, crossings=CROSSINGS["depot"]),
        Curve("drive", FAIRVIEW_DRIVE, crossings=CROSSINGS["drive"]),
    ]
    _buildings(m)
    m.paint_roads()
    _plaza(m)
    _school(m)
    _firehouse(m)
    _church_and_pumps(m)
    _fairview(m)
    _fields(m)
    _roadside(m)
    _talks(m)
    edge_ring(m, EXITS)
    ground_shade(m)
    ground_wear(m)


def _buildings(m: MapCanvas) -> None:
    B.strip_mall(m, 2, 9, (("pharmacy", 5), ("bank", 4), ("barber", 4), ("laundry", 4)), landmark=PLAZA)
    B.shop(m, 22, 14, 7, 6, "pizza", walls="brick", landmark=ROCCOS)
    m.over("slice_sign", 23, 10)
    H.gym(m, 32, 3, 7, 10, landmark=None)
    H.hall(m, 39, 7, 9, 6, "tan", windows="steel", door="blue", top="brown", landmark=SCHOOL)
    H.church(m, 56, 12, 8, 8, "white", landmark=CHURCH)
    B.shop(m, 70, 10, 4, 5, "grocer", roof="rust")
    H.firehouse(m, 34, 30, 8, 7, landmark=FIREHOUSE)
    H.whole(m, "hose_tower", 42, 27, roof_rows=6, solid_from=6, eaves=6)
    B.house(m, 2, 33, 8, 5, "clay", roof="umber", door="green", low="shutter", landmark=FAIRVIEW)
    B.garage(m, 11, 34, h=4, roof="umber")
    B.house(m, 15, 31, 6, 7, "sage", roof="slate", door="red", gabled="l", landmark=FAIRVIEW)


def _plaza(m: MapCanvas) -> None:
    D.lot(m, 2, 16, 18, 3, full=0.75)
    D.scatter(m, [
        ("bench", 10, 15), ("bin", 15, 15), ("trough", 5, 15), ("newsbox", 17, 15), ("dumpster", 19, 12), ("pylon", 0, 14),
        ("bike_rack", 3, 15),
    ], PLAZA)
    m.lamp(12, 20)
    # Rocco's
    D.scatter(m, [("bin_recycle", 21, 19)], ROCCOS)
    # what was here before the plaza
    B.house(m, 20, 1, 7, 7, "white", roof="moss", door="green", porched=True, stack="w")
    m.panel("deco-below", "wheat", 3, 2, 11, 5)
    m.collide(3, 2, 11, 5)
    D.fence(m, "rail", 2, 7, 15, 7)
    D.scatter(m, [("hay_round", 15, 4), ("scarecrow", 15, 1), ("letterbox", 27, 8), ("pumpkins", 25, 8)])
    for x, y, tree in ((28, 8, "maple"), (18, 8, "birch"), (29, 13, "willow")):
        m.tree(x, y, tree)


def _school(m: MapCanvas) -> None:
    D.vehicle(m, "schoolbus", 41, 15, "e")
    D.scatter(m, [
        ("swings", 33, 16), ("slide", 36, 16), ("flagpole", 48, 8), ("trough", 39, 13), ("bench", 36, 20), ("post_apple", 45, 19),
        ("bike_rack", 47, 14),
    ], SCHOOL)
    for x, y, tree in ((33, 2, "maple"), (43, 5, "oak"), (48, 4, "maple"), (32, 19, "sapling"), (38, 21, "sapling")):
        m.tree(x, y, tree)
    m.lamp(48, 20)


def _firehouse(m: MapCanvas) -> None:
    D.place(m, "engine", 42, 37)
    D.scatter(m, [
        ("hydrant", 33, 36), ("bench", 31, 36), ("pancake_table", 33, 42), ("pancake_table", 38, 42), ("picnic_table", 43, 42),
        ("barrel", 45, 35), ("flagpole", 32, 30), ("grill", 37, 41),
    ], FIREHOUSE)
    for x, y, tree in ((47, 34, "maple"), (46, 45, "sapling"), (33, 47, "maple")):
        m.tree(x, y, tree)
    m.lamp(49, 36)


def _church_and_pumps(m: MapCanvas) -> None:
    D.place(m, "pumps", 65, 15)
    D.place(m, "water_tower", 64, 0)
    D.scatter(m, [("urn", 57, 19), ("bench", 55, 20), ("post_leaf", 54, 16)], CHURCH)
    for i, (x, y) in enumerate(((57, 4), (59, 4), (61, 4), (58, 6), (60, 6), (62, 6), (57, 8), (62, 8))):
        D.place(m, f"headstone_{'abc'[i % 3]}", x, y)
    D.fence(m, "stone", 55, 2, 64, 2)
    D.fence(m, "stone", 63, 3, 63, 9)
    for x, y, tree in ((55, 11, "maple"), (73, 9, "birch")):
        m.tree(x, y, tree)


def _fairview(m: MapCanvas) -> None:
    D.scatter(m, [
        ("hoop", 21, 32), ("letterbox", 1, 38), ("letterbox", 17, 38), ("pumpkins", 18, 39), ("boxwood", 14, 37), ("grill", 13, 32),
        ("bin", 14, 39), ("cone", 9, 40),
    ], FAIRVIEW)
    D.fence(m, "picket", 1, 31, 13, 31)
    for x, y, tree in ((11, 32, "maple"), (22, 31, "dogwood"), (2, 47, "spruce"), (10, 47, "maple"), (19, 48, "maple")):
        m.tree(x, y, tree)
    m.lamp(13, 40)
    m.lamp(27, 34)


def _fields(m: MapCanvas) -> None:
    D.place(m, "goal", 62, 29)
    D.noticeboard(m, 55, 40, FIELDS)
    D.scatter(m, [
        ("bleachers", 71, 32), ("bleachers", 71, 36), ("bench", 54, 32), ("cone", 62, 35), ("cone", 64, 34), ("cone", 66, 35),
        ("post_leaf", 55, 29),
    ], FIELDS)
    for name, x, y in (("reeds", 60, 44), ("reeds", 72, 42), ("canoe_red", 67, 45)):
        D.place(m, name, x, y, anywhere=True)
    for x, y, tree in ((57, 46, "willow"), (73, 30, "maple")):
        m.tree(x, y, tree)
    m.fire = (55, 44)


def _roadside(m: MapCanvas) -> None:
    D.signals(m, 50, 22, 52, 26)
    D.place(m, "culvert", 29, 28, anywhere=True)
    D.scatter(m, [
        ("drum", 33, 20), ("drum", 27, 27), ("barrier", 31, 20), ("bench", 11, 28), ("mailbox", 10, 28), ("newsbox_green", 42, 21),
    ], ROUTE)
    D.bus_stop(m, 41, 28)
    for x in (14, 35, 58):
        m.lamp(x, 28)
    for x in (30, 69):
        m.lamp(x, 21)
    D.poles(m, [(x, 28) for x in range(1, 74)], pitch=12)


def _talks(m: MapCanvas) -> None:
    m.talk(PLAZA, 7, 14)
    m.talk(ROCCOS, 27, 20)
    m.talk(ROUTE, 7, 28)
    m.talk(SCHOOL, 45, 13)
    m.talk(CHURCH, 62.5, 20)
    m.talk(FIREHOUSE, 37.5, 37)
    m.talk(FAIRVIEW, 8.5, 39)
    m.talk(FIELDS, 58.5, 34)
