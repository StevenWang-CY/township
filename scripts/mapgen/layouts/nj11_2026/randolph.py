"""Randolph, NJ (nj11-2026), 75x50 tiles.

Lawns. One Main Road winds through under its utility poles, and everything
stands back from it: a chrome diner, a brick Town Hall behind its flag, a
white steeple, what is left of a farm. South of the road two streets end in
circles and the ball field has the corner.

    Main Road ........... winds from rows 24-26 in the west to 26-28 in the
                          east
    Center Grove Road ... cols 40-42, down from the north exit
    farm ................ the barn, its silo and a paddock, north-west
    Randolph Diner ...... cols 4-11, rows 15-20, right on the road
    shops ............... cols 15-26, rows 10-15, behind their car park
    Town Hall ........... cols 29-38, rows 7-14
    High School ......... cols 45-58, rows 4-11, buses waiting; its pitch
    church .............. cols 63-70, rows 13-20
    Sports Fields ....... the diamond, home plate at (10, 32)
    cul-de-sacs ......... circles at (34, 37) and (68, 41); the house with
                          the flag is Frank's
    Hedden Park ......... a creek, a plank bridge, oaks
"""

from __future__ import annotations

from mapgen import buildings as B
from mapgen import dressing as D
from mapgen import halls as H
from mapgen import kit as K
from mapgen.canvas import MapCanvas
from mapgen.painted import Ground, curve
from mapgen.roads import Curve
from mapgen.terrain import edge_ring, ground_shade, ground_wear

#: Roads leaving the map: (side, the road's first row or column, sign).
EXITS = [
    ("w", 24, "TO CHESTER"),
    ("e", 26, "TO DOVER"),
    ("n", 40, "TO RT 10"),
]

#: Top-left tile of the 14x9 postcard: the diamond from behind first base.
POSTCARD = (3, 29)

HOMES, DINER, SHOPS, ROAD = "Residential Cul-de-sacs", "Randolph Diner", "Commercial Strip", "Main Road"
FIELDS, PARK, SCHOOL, HALL, CHURCH = "Sports Fields", "Hedden Park", "High School", "Town Hall", "Church"

MAIN = curve([(-1, 25.5), (8, 25.4), (18, 24.2), (28, 22.8), (38, 23), (48, 25), (58, 27.2), (67, 27.6), (76, 27.5)])
GROVE = [(41.5, -1), (41.5, 23)]
FIRST, SECOND = [(34.5, 23), (34.5, 35.4)], [(69, 28), (69, 39)]
CROSSINGS = {"main": (12.4, 30.4, 44.2, 64), "grove": (17.4,), "first": (27.4,), "second": (32,)}
CREEK = curve([(57.5, 31), (56.4, 33.6), (55.6, 36.4), (57.6, 40), (56.4, 44), (57.6, 48), (57.6, 52)])


def _ground() -> Ground:
    g = Ground(0, 0, 75, 50)
    main, grove, first, second = (g.stroke(line, 3) for line in (MAIN, GROVE, FIRST, SECOND))
    rounds = g.oval(34.5, 37.6, 3.5, 3.1) | g.oval(69, 41.2, 3.5, 3.1)
    kerbs = g.oval(34.5, 37.6, 4.9, 4.4) | g.oval(69, 41.2, 4.9, 4.4)
    drives = (
        g.rect(20.3, 34, 2.4, 3.4) | g.stroke([(21.5, 36.6), (31.5, 36.9)], 1.8)  # Frank's
        | g.rect(46.3, 34, 2.4, 3.4) | g.stroke([(47.5, 36.6), (37.5, 36.9)], 1.8)
    )
    lots = (
        g.rect(14, 17, 14, 3.6) | g.rect(20, 19.6, 2, 4)  # the shops'
        | g.rect(43, 13.6, 17, 3.2, 1.2) | g.rect(41, 13.6, 4, 2.2) | g.rect(56.4, 15, 2.2, 12)  # the school buses' loop
    )
    # lawns first, so that everything lies on them
    g.mown(
        g.rect(28, 15, 11.4, 5) | g.rect(19, 27.6, 11.8, 14.4, 1) | g.rect(38.4, 27.6, 10.6, 14.4, 1)
        | g.rect(60, 21, 13, 3.4) | g.rect(58.4, 30, 9, 9, 1)
    )
    out = g.area([(10.8, 30.6), (22.5, 41), (20, 46), (11, 48.4), (3.4, 45.6), (1.4, 41)]) | g.oval(11.8, 40.8, 10.4, 7.4)
    g.mown(out, lean=0)
    g.water(g.stroke(CREEK, 1.9), ripples=16)

    g.pavement(
        g.stroke(MAIN, 6.6) | g.stroke([(41.5, -1), (41.5, 20)], 6)
        | g.stroke([(34.5, 26), (34.5, 37)], 5.6) | g.stroke([(69, 31), (69, 41)], 5.6) | kerbs
        | g.rect(3, 20.6, 11, 3) | g.rect(13, 15.8, 16, 2) | g.rect(27.4, 15.8, 1.8, 6)  # the diner's front, the shops'
        | g.rect(32, 14.6, 4, 6) | g.rect(29.6, 14.6, 8.8, 1.8, 0.4)  # Town Hall's walk
        | g.rect(45, 11.6, 14, 2.4) | g.rect(43, 11.6, 3, 10) | g.rect(58.2, 11.6, 2, 13)  # the school's
        | g.rect(65.6, 20.6, 2.8, 5) | g.rect(63, 20.6, 8, 1.7, 0.4)  # the church path
    )
    g.asphalt(main | grove | first | second | rounds | drives | lots)
    mouths = main.grown(20)
    g.dashes(MAIN, but=g.rect(39, 18, 5, 9) | g.rect(32, 18, 5, 9) | g.rect(67, 24, 5, 8))
    g.dashes(GROVE, but=mouths)
    for line in (FIRST, SECOND):
        g.dashes(line, but=mouths | rounds)
    for at in CROSSINGS["main"]:
        g.zebra(at, main)
    for name, road in (("grove", grove), ("first", first), ("second", second)):
        g.zebra(CROSSINGS[name][0], road, way="v")
    # an island in each circle, for somebody's daffodils
    for cx, cy in ((34.5, 37.6), (69, 41.2)):
        g.pavement(g.oval(cx, cy, 1.25, 1.05))

    # the diamond
    inner = g.area([(10.8, 33.6), (14.2, 37), (10.8, 40.4), (7.4, 37)])
    skin = g.area([(10.8, 31.4), (17.4, 37.4), (15.6, 41.6), (10.8, 43.2), (6, 41.6), (4.2, 37.4)]) | g.oval(10.8, 32.4, 1.7, 1.5)
    g.clay(skin - inner | g.oval(10.8, 37, 0.9, 0.75))
    for line in ([(10.8, 32.6), (2.4, 41.2)], [(10.8, 32.6), (19.2, 41.2)]):
        g.chalk(line, 1)
    for x, y in ((10.8, 32.4), (14.7, 37), (10.8, 41), (6.9, 37)):
        g.chalk([(x - 0.12, y), (x + 0.12, y)], 5)
    # the school's pitch
    g.mown(g.rect(62, 1.4, 12, 8.6), lean=0)
    for line in (
        [(62.4, 1.8), (73.6, 1.8)], [(73.6, 1.8), (73.6, 9.6)], [(73.6, 9.6), (62.4, 9.6)], [(62.4, 9.6), (62.4, 1.8)],
        [(68, 1.8), (68, 9.6)],
    ):
        g.chalk(line, 1)
    # the way through the woods
    g.path(g.stroke(curve([(50.4, 30.6), (50.6, 34), (52.6, 36.4), (58.2, 36.6), (60, 40), (61.6, 44.6), (56, 47.4), (50.6, 44), (50.8, 38)]), 1.5))
    return g


PAINTED = {"ground": _ground}


def compose(m: MapCanvas) -> None:
    m.painted("ground")
    streets = (("main", MAIN), ("grove", GROVE), ("first", FIRST), ("second", SECOND))
    m.curves = [Curve(name, line, crossings=CROSSINGS[name]) for name, line in streets]
    _buildings(m)
    m.paint_roads()
    _farm(m)
    _main_road(m)
    _school_and_church(m)
    _fields(m)
    _homes(m)
    _woods(m)
    _talks(m)
    D.poles(m, [(x, _verge(x)) for x in range(3, 74)], pitch=11)
    edge_ring(m, EXITS)
    ground_shade(m)
    ground_wear(m)


def _verge(x: int) -> int:
    """The row just behind Main Road's south pavement at a column."""
    return int(min(MAIN, key=lambda p: abs(p[0] - x))[1] + 3.6)


def _buildings(m: MapCanvas) -> None:
    B.barn(m, 3, 2)
    H.whole(m, "silo", 9, 0, roof_rows=5, solid_from=5, eaves=5)
    B.diner(m, 4, 15, 8, 6, door_at=3, landmark=DINER)
    B.shop(m, 15, 10, 6, 6, "bakery", walls="tan", top="brown", landmark=SHOPS)
    B.shop(m, 21, 10, 6, 6, "hardware", walls="brick", landmark=SHOPS)
    H.hall(m, 29, 7, 10, 8, "brick", cupola=True, portico=True, landmark=HALL)
    H.hall(m, 45, 4, 14, 8, "brick", windows="steel", door="green", top="brown", landmark=SCHOOL)
    H.church(m, 63, 13, 8, 8, "white", landmark=CHURCH)
    # Frank's, and across the circle from him
    B.house(m, 23, 28, 7, 7, "white", roof="slate", door="red", gabled="m", landmark=HOMES)
    B.garage(m, 20, 31, roof="slate")
    B.house(m, 39, 28, 7, 7, "blue", roof="slate", door="oak", attic=2, landmark=HOMES)
    B.garage(m, 46, 31, roof="slate")
    B.house(m, 59, 31, 7, 7, "butter", roof="umber", door="green", gabled="r")


def _farm(m: MapCanvas) -> None:
    D.pen(m, "rail", 13, 2, 13, 7, gates=[(18, 8), (19, 8)])
    D.scatter(m, [
        ("horse_a", 15, 4), ("horse_b", 21, 3), ("hay_round", 1, 9), ("hay_bales", 9, 9), ("wheelbarrow", 5, 9), ("firewood", 7, 9),
    ])
    m.meadow(12, 1, 15, 8)
    for x, y, tree in ((28, 5, "oak"), (13, 13, "maple"), (2, 13, "maple")):
        m.tree(x, y, tree)


def _main_road(m: MapCanvas) -> None:
    D.lot(m, 14, 17, 14, 3)
    D.scatter(m, [("newsbox", 13, 20), ("post_fork", 1, 20)], DINER)
    D.vehicle(m, "pickup", 1, 17, "e", "red")
    D.scatter(m, [("chalkboard_loaf", 15, 16), ("barrel", 27, 16), ("mailbox", 28, 16)], SHOPS)
    D.scatter(m, [("flagpole", 38, 11), ("flowerbed_2", 29, 15), ("flowerbed_2", 36, 15), ("bench", 30, 18), ("bench", 36, 18)], HALL)
    m.tree(29, 20, "sapling")
    m.tree(38, 20, "sapling")
    for x, y in ((13, 22), (27, 20), (49, 22), (10, 27), (24, 26), (50, 28), (63, 24)):
        m.lamp(x, y)
    D.scatter(m, [("bench", 2, 27), ("letterbox", 31, 26), ("letterbox", 38, 26)], ROAD)
    D.stop_sign(m, 39, 20)
    D.stop_sign(m, 37, 27)
    D.stop_sign(m, 72, 31)


def _school_and_church(m: MapCanvas) -> None:
    D.vehicle(m, "schoolbus", 45, 14, "w")
    D.vehicle(m, "schoolbus", 51, 14, "w")
    D.scatter(m, [
        ("flagpole", 59, 7), ("flowerbed_3", 46, 12), ("bike_rack", 57, 12), ("bleachers", 61, 10), ("goal", 66, 0), ("post_book", 43, 18),
        ("bench", 47, 18),
    ], SCHOOL)
    for x, y, tree in ((47, 21, "maple"), (52, 20, "oak"), (60, 14, "linden"), (72, 18, "maple"), (62, 20, "cherry"), (73, 24, "maple")):
        m.tree(x, y, tree)
    D.scatter(m, [
        ("headstone_a", 71, 22), ("headstone_b", 73, 21), ("headstone_c", 72, 24), ("azalea", 64, 22), ("azalea", 69, 22),
        ("bench", 62, 22), ("post_leaf", 60, 22),
    ], CHURCH)


def _fields(m: MapCanvas) -> None:
    D.place(m, "backstop", 9, 29)
    D.noticeboard(m, 19, 29, FIELDS)
    D.scatter(m, [
        ("bleachers", 14, 30), ("bleachers", 4, 30), ("dugout", 15, 33), ("scoreboard", 1, 36), ("bin", 13, 30), ("bin", 8, 30),
    ], FIELDS)
    m.fire = (13, 46)


def _homes(m: MapCanvas) -> None:
    D.scatter(m, [
        ("flagpole", 30, 30), ("mower", 26, 39), ("azalea", 22, 27), ("azalea", 29, 27), ("hoop", 49, 33),
        ("grill", 50, 40), ("bike_red", 46, 35), ("letterbox", 30, 38), ("azalea", 60, 39),
    ], HOMES)
    D.vehicle(m, "pickup", 20, 34, "s", "green")
    for x, y, tree in (
        (20, 40, "maple"), (28, 43, "oak"), (42, 43, "elm"), (47, 42, "cherry"), (31, 46, "dogwood"), (37, 45, "birch"), (65, 47, "maple"),
        (59, 47, "spruce"),
    ):
        m.tree(x, y, tree)
    D.garden(m, 22, 45, 6, 3)


def _woods(m: MapCanvas) -> None:
    m.stamp("deco-below", K.STAMPS["footbridge"], 53, 35)
    m.panel("ground-detail", "deck", 56, 46, 4, 2)  # and planks for the way back
    m.anchor("water-foam", 56, 39)
    D.scatter(m, [
        ("trail_sign", 49, 31), ("log", 50, 46), ("boulder", 53, 40), ("rock", 54, 38), ("fern", 52, 33), ("fern", 55, 41),
        ("picnic_table", 52, 42), ("stump", 60, 42),
    ], PARK)
    for x, y, tree in ((52, 32, "oak"), (48, 41, "maple"), (64, 47, "oak"), (54, 49, "spruce"), (48, 47, "spruce")):
        m.tree(x, y, tree)


def _talks(m: MapCanvas) -> None:
    m.talk(DINER, 10.5, 21)
    m.talk(DINER, 8, 23)
    m.talk(SHOPS, 20.5, 16)
    m.talk(HALL, 33.5, 17)
    m.talk(SCHOOL, 54.5, 12)
    m.talk(CHURCH, 63.5, 21)
    m.talk(HOMES, 28, 36)
    m.talk(HOMES, 44.5, 36)
    m.talk(FIELDS, 10.5, 35)
    m.talk(PARK, 51.5, 39)
    m.talk(ROAD, 7, 28)
