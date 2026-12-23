"""Montclair, NJ (nj11-2026), 75x50 tiles.

A hill of gardens. The museum has the top of it, the shops and the park the
terrace below, and the avenue bends round its foot; fieldstone walls hold the
ground up and flights of steps join it. The ground is painted whole
(``_ground``), because nothing on a hill is square.

    the top ............. north-west: the Art Museum, cols 4-15, rows 2-9,
                          and its sculpture garden
    the terrace ......... Boutique Row, cols 13-32, rows 13-18: bookshop,
                          cafe, gallery, Saffron & Silk, over a lane with a
                          wall to lean on; Town Hall, cols 34-43; Anderson
                          Park and its bandshell, cols 44-56
    Park Street ......... cols 58-60, from the north exit to the avenue;
                          the Dutch Colonial with the porch is Peggy's
    Bloomfield Avenue ... rows 26-31, falling to the east
    the foot of the hill  St. Paul Baptist, the library and its garden,
                          Watchung Plaza, and the station where the line ends
    Fullerton Avenue .... cols 45-47, from the avenue to the south exit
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
    ("w", 26, "TO VERONA"),
    ("e", 29, "TO BLOOMFIELD"),
    ("n", 58, "TO UPPER MONTCLAIR"),
    ("s", 45, "TO WEST ORANGE"),
]

#: Top-left tile of the 14x9 postcard: the bandshell among its trees.
POSTCARD = (43, 3)

MUSEUM, PARK, PLAZA, HALL = "Art Museum", "Anderson Park", "Watchung Plaza", "Town Hall"
STATION, LIBRARY, BOUTIQUES = "Bay Street Station", "Public Library", "Boutique Row"
CHURCH, AVENUE = "St. Paul Baptist", "Bloomfield Ave"

#: The edges of the two terraces, west to east.
TOP = curve([(-2, 12.6), (5, 12.9), (12, 12.6), (19, 11.4), (26, 8.6), (30, 4.8), (31.6, 1.4), (31.6, -2)])
TERRACE = curve([(-2, 22.4), (8, 22.5), (20, 22.5), (31, 21.9), (39, 20.4), (48, 19.9), (57, 19), (65, 16.4), (70, 14.8), (73.4, 14.4), (77, 14.4)])
#: The middles of the streets, and where they are crossed.
BLOOMFIELD = curve([(-1, 27.5), (8, 27.5), (24, 27.5), (40, 27.9), (54, 28.8), (64, 30), (70, 30.5), (76, 30.5)])
PARK_STREET, FULLERTON = [(59.5, -1), (59.5, 29)], [(46.5, 29), (46.5, 51)]
CROSSINGS = {"bloomfield": (10.4, 22.4, 37.4, 50, 62.6), "park": (24,), "fullerton": (31.6,)}


def _ground() -> Ground:
    g = Ground(0, 0, 75, 50)
    g.terrace(g.area([(-2, -2), *TERRACE, (77, -2)]))
    g.terrace(g.area([(-2, -2), *TOP]))

    avenue, park, fullerton = g.stroke(BLOOMFIELD, 3), g.stroke(PARK_STREET, 3), g.stroke(FULLERTON, 3)
    commuters = g.rect(65, 34, 9, 5, 0.3) | g.rect(67, 31, 2, 4)
    g.pavement(
        g.stroke(BLOOMFIELD, 7) | g.stroke(PARK_STREET, 6) | g.stroke(FULLERTON, 6)
        | g.rect(3, 9.5, 14, 2.6, 0.4) | g.rect(3.2, 14.8, 10, 7.2, 0.8)  # the museum's forecourt, the square below it
        | g.rect(11, 18.8, 24, 3.1, 0.5) | g.rect(33, 16.6, 12, 3.2, 0.5)  # the lane, Town Hall's forecourt
        | g.rect(28, 30.5, 17, 11.4, 0.8)  # Watchung Plaza
        | g.rect(17, 37.5, 12, 2.3, 0.4) | g.rect(15.6, 30, 2.4, 9.8, 0.4)  # round the library
        | g.rect(3, 40.5, 10, 2.9, 0.5) | g.rect(13, 30, 1.8, 13.4, 0.4)  # St. Paul's
        | g.rect(48, 40.5, 27, 3.4) | g.rect(49, 31, 3, 10) | g.rect(64, 32, 10, 8, 0.4)  # the platform, the car park
        | g.rect(62, 9, 9, 2) | g.rect(62, 24, 13, 4),  # the houses' walks
        "blue",
    )
    for x, y, w in ((8.5, 12.0, 4), (9.8, 21.8, 3), (22.0, 21.9, 3), (36.6, 20.1, 3), (49.4, 19.4, 3)):
        g.steps(x, y, w, 8)
    g.asphalt(avenue | park | fullerton | commuters)
    g.dashes(BLOOMFIELD, but=g.rect(44, 20, 5, 20) | g.rect(57, 20, 5, 20))
    g.dashes(PARK_STREET, but=avenue.grown(20))
    g.dashes(FULLERTON, but=avenue.grown(20))
    for at in CROSSINGS["bloomfield"]:
        g.zebra(at, avenue)
    g.zebra(CROSSINGS["park"][0], park, way="v")
    g.zebra(CROSSINGS["fullerton"][0], fullerton, way="v")

    # the same loop round the bandshell for fifty-three years
    loop = curve([(45.6, 13.5), (46.8, 16.4), (51, 17.7), (55, 16.4), (56, 13.4), (54.8, 11.6), (50.5, 12.2), (46.6, 11.6)], closed=True)
    g.path(
        g.stroke(loop, 1.6) | g.stroke(curve([(50.9, 17.4), (50.9, 19.2)]), 1.6)
        | g.stroke([(55.6, 14.4), (57.4, 14.4)], 1.7) | g.stroke([(44, 17.8), (46.4, 16)], 1.5)
    )
    g.path(g.stroke(curve([(16.6, 10.7), (19, 9.6), (22, 7.4), (24.6, 5), (28.6, 3)]), 1.4) | g.oval(21.6, 7.2, 3.6, 2.3))
    # the reading garden: four beds round a stone
    garden = g.rect(17.4, 40.4, 11, 7.6, 1.2)
    for x, y in ((18.8, 41.6), (23.8, 41.6), (18.8, 44.8), (23.8, 44.8)):
        garden = garden - g.rect(x, y, 3.3, 2, 0.3)
    g.path(garden | g.rect(22, 39.6, 1.9, 2))
    return g


PAINTED = {"ground": _ground}


def compose(m: MapCanvas) -> None:
    m.stone = "blue"
    m.reserve(48, 44, 27, 6)
    m.collide(48, 44, 27, 6)
    m.painted("ground")
    streets = (("bloomfield", BLOOMFIELD), ("park", PARK_STREET), ("fullerton", FULLERTON))
    m.curves = [Curve(name, line, crossings=CROSSINGS[name]) for name, line in streets]
    _buildings(m)
    m.paint_roads()
    m.railway(44, 50, 74)

    _the_top(m)
    _the_lane(m)
    _the_park(m)
    _the_avenue(m)
    _the_foot(m)
    _talks(m)
    edge_ring(m, EXITS)
    ground_shade(m)
    ground_wear(m)


def _buildings(m: MapCanvas) -> None:
    H.hall(m, 4, 2, 12, 8, "ashlar", top="copper", portico=True, banners="wine", landmark=MUSEUM)
    B.shop(m, 13, 13, 6, 6, "bookshop", walls="timber", landmark=BOUTIQUES)
    B.shop(m, 19, 13, 4, 6, "cafe", walls="brick", top="copper", landmark=BOUTIQUES)
    B.shop(m, 23, 13, 6, 6, "gallery", walls="plaster", landmark=BOUTIQUES)
    B.shop(m, 29, 13, 4, 6, "boutique", walls="tan", top="brown", landmark=BOUTIQUES)
    H.hall(m, 34, 9, 10, 8, "brick", portico=True, cupola=True, landmark=HALL)
    H.whole(m, "bandshell", 45, 4, roof_rows=3, solid_from=3)
    # Park Street: Peggy's, and two that look over the avenue
    B.house(m, 63, 2, 7, 7, "white", roof="slate", door="green", up="sash", porched=True, stack=None)
    m.over("gambrel_white_slate", 63, 2)
    B.house(m, 62, 17, 6, 7, "timber", roof="slate", door="red", gabled="l")
    B.house(m, 69, 17, 6, 7, "cream", roof="umber", door="blue", gabled="r")
    # the foot of the hill
    H.church(m, 4, 33, 8, 8, "white", roof="slate", landmark=CHURCH)
    H.hall(m, 18, 31, 10, 7, "brick", roof="slate", landmark=LIBRARY)
    B.shop(m, 30, 31, 5, 6, "restaurant", walls="brick", landmark=PLAZA)
    B.shop(m, 35, 31, 5, 6, "bakery", walls="plaster", landmark=PLAZA)
    B.shop(m, 40, 31, 4, 6, "florist", walls="brick", landmark=PLAZA)
    H.station(m, 53, 32, STATION, name="depot")
    B.house(m, 31, 43, 6, 6, "sage", roof="slate", door="oak", home=False)
    B.house(m, 38, 43, 6, 6, "butter", roof="umber", door="green", home=False)


def _the_top(m: MapCanvas) -> None:
    D.place(m, "yew", 7, 10)
    D.scatter(m, [
        ("flowerbed_3", 4, 11), ("sculpture_ring", 21, 5), ("sculpture_stones", 26, 4), ("bench", 19, 9), ("bench", 23, 6), ("urn", 16, 8),
    ], MUSEUM)
    for x, y, tree in ((18, 5, "cherry"), (28.5, 1, "cherry"), (2, 9, "birch")):
        m.tree(x, y, tree)
    D.scatter(m, [("azalea", 1, 11), ("boxwood", 18, 10), ("shrub", 24, 1)])
    # the slope below it: blossom, and a bench that looks down the hill
    for x, y, tree in ((25, 12, "dogwood"), (32, 8, "cherry"), (39, 5, "cherry"), (35, 3, "birch")):
        m.tree(x, y, tree)
    D.scatter(m, [("bench", 28, 9), ("azalea", 27, 11), ("azalea", 36, 6)], MUSEUM)


def _the_lane(m: MapCanvas) -> None:
    D.place(m, "fountain", 4, 16, BOUTIQUES)
    D.scatter(m, [
        ("book_cart", 13, 19), ("chalkboard_cup", 20, 19), ("cafe_table", 21, 20), ("easel", 24, 18), ("bench", 15, 21), ("bench", 29, 21),
        ("trough", 5, 20), ("bin", 13, 21), ("bike_green", 31, 20),
    ], BOUTIQUES)
    for x, y in ((12, 20), (26, 21), (34, 21)):
        m.lamp(x, y)
    m.tree(2, 17, "cherry")
    m.tree(4, 21, "dogwood")
    # Town Hall
    D.scatter(m, [("yew", 42, 17), ("flowerbed_2", 43, 19), ("bench", 40, 19)], HALL)


def _the_park(m: MapCanvas) -> None:
    D.scatter(m, [
        ("flowerbed_3", 49, 14), ("azalea", 48, 15), ("azalea", 52, 15), ("sculpture_stones", 53, 12), ("bench", 47, 14), ("bench", 53, 17),
        ("bench", 47, 18), ("bin", 49, 18),
    ], PARK)
    for x, y, tree in ((56, 10, "elm"), (44, 9, "dogwood"), (55, 23, "cherry"), (44, 23, "dogwood"), (56, 18, "linden")):
        m.tree(x, y, tree)
    D.noticeboard(m, 56, 15, PARK)
    m.lamp(46, 13)
    m.lamp(52, 19)
    m.fire = (52, 13)
    D.scatter(m, [("rocker", 64, 9), ("letterbox", 62, 10), ("boxwood", 70, 9), ("azalea", 66, 11)])
    for x, y, tree in ((73, 9, "oak"), (62, 7, "dogwood"), (71.5, 13, "cherry"), (64, 14, "birch")):
        m.tree(x, y, tree)
    D.scatter(m, [("azalea", 67, 14), ("shrub", 69, 12)])


def _the_avenue(m: MapCanvas) -> None:
    for x, y in ((6, 25), (17, 25), (29, 25), (43, 24), (53, 26), (21, 30), (35, 30), (57, 32), (71, 28)):
        m.lamp(x, y)
    for x, y in ((14, 30), (27, 30), (52, 32), (63, 33)):
        m.tree(x, y, "linden")
    D.scatter(m, [
        ("bench", 14, 25), ("bin", 18, 25), ("newsbox", 20, 25), ("mailbox", 32, 24), ("bench", 30, 25), ("hydrant", 24, 30),
        ("bike_rack", 34, 23),
    ], AVENUE)
    D.bus_stop(m, 55, 26)
    D.stop_sign(m, 57, 25)
    D.stop_sign(m, 49, 33)
    # the bank between the park's wall and the street
    D.scatter(m, [("azalea", 46, 23), ("forsythia", 42, 22), ("flowerbed_3", 47, 22), ("yew", 53, 21), ("boxwood", 56, 22)])
    D.scatter(m, [("boxwood", 68, 23), ("boxwood", 61, 24)])


def _the_foot(m: MapCanvas) -> None:
    # St. Paul's
    D.scatter(m, [
        ("flowerbed_2", 3, 42), ("flowerbed_2", 10, 42), ("bench", 1, 41), ("azalea", 12, 37), ("azalea", 2, 38), ("post_leaf", 11, 43),
    ], CHURCH)
    m.tree(2, 34, "cherry")
    m.lamp(14, 42)
    # the library and its garden
    D.scatter(m, [
        ("post_book", 26, 38), ("bike_rack", 24, 38), ("sculpture_stones", 22, 42), ("bench", 19, 47), ("bench", 25, 47),
    ], LIBRARY)
    for bx, by in ((19, 42), (24, 42), (19, 45), (24, 45)):
        D.place(m, "flowerbed_3", bx, by)
    for x, y, tree in ((16, 45, "cherry"), (29, 45, "dogwood"), (29, 41, "sapling")):
        m.tree(x, y, tree)
    # the plaza
    D.scatter(m, [
        ("street_clock", 28, 36), ("cafe_parasol_red", 30, 39), ("cafe_parasol_gold", 41, 38), ("chalkboard_fork", 34, 37),
        ("chalkboard_loaf", 39, 37),
        ("trough", 34, 41), ("trough", 38, 41), ("newsbox_green", 44, 37),
    ], PLAZA)
    m.tree(39.5, 42, "sapling")
    m.lamp(33, 41)
    m.lamp(41, 41)
    # the end of the line
    m.stamp("deco-below", K.STAMPS["buffer_stop"], 50, 44)
    D.rolling_stock(m, 44, [("coach", 55), ("coach_cab", 65)])
    for x in (53, 64, 73):
        m.lamp(x, 42)
    D.scatter(m, [("bench", 55, 41), ("bench", 66, 41), ("bin", 68, 41), ("trough", 51, 40), ("crates", 69, 41)], STATION)
    # where people wait for it
    for x in (54, 58, 67, 71):
        m.spot("platform", x, 42, "down", STATION, exact=True)
    D.lot(m, 65, 34, 9, 5, full=1)
    D.place(m, "shelter", 48, 36, STATION)
    D.road_sign(m, 49, 42, "TO WEST ORANGE")


def _talks(m: MapCanvas) -> None:
    m.talk(PARK, 50, 12)
    m.talk(PARK, 51, 16)
    m.talk(BOUTIQUES, 18.5, 20)
    m.talk(BOUTIQUES, 28.5, 20)
    m.talk(MUSEUM, 13.5, 11)
    m.talk(HALL, 36, 19)
    m.talk(AVENUE, 11, 25)
    m.talk(CHURCH, 10.5, 41)
    m.talk(LIBRARY, 19, 38)
    m.talk(PLAZA, 35, 38)
    m.talk(STATION, 61, 41)
