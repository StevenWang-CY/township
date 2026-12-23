"""Parsippany-Troy Hills, NJ (nj11-2026), 75x50 tiles.

A lake, a temple and a wide road. Route 46 is two carriageways with trees
down the middle, and everything that is not a house looks at it; the lake has
the whole of the north-west and goes on past the edge of the map.

    Lake Parsippany ..... from the north-west corner to the boathouse
    Route 46 ............ westbound rows 20-24, eastbound rows 25-29; crossed
                          at three places, with an island in the middle
    the strip ........... Tandoori Palace, cols 4-11; the Indian grocery and
                          its neighbours, cols 22-33
    Hindu temple ........ cols 35-42, rows 5-14, its gate and garden below
    corporate park ...... cols 49-73, two glass blocks, a pond and its geese
    transit stop ........ cols 36-47: shelters on the highway, a car park
    community center .... cols 50-60; tennis courts, and the cricket ground
    houses .............. split-levels on a crescent, rows 31-46
"""

from __future__ import annotations

from mapgen import buildings as B
from mapgen import dressing as D
from mapgen import halls as H
from mapgen import kit as K
from mapgen.canvas import MapCanvas, T
from mapgen.kit.brush import hx, ramp
from mapgen.painted import ROUGH, Ground, beside, curve
from mapgen.roads import Curve
from mapgen.terrain import edge_ring, ground_shade, ground_wear

#: Roads leaving the map: (side, the road's first row or column, sign). A
#: carriageway that only brings people in has nothing to point at.
EXITS = [
    ("w", 22, "TO DENVILLE"),
    ("w", 27, ""),
    ("e", 20, ""),
    ("e", 25, "TO I-287"),
    ("n", 44, "TO BOONTON"),
    ("s", 31, "TO MORRIS PLAINS"),
    ("w", 41, "TO LAKE HIAWATHA"),
]

#: Top-left tile of the 14x9 postcard: the dock, a canoe, the boathouse.
POSTCARD = (9, 5)

LAKE, GROCERY, TEMPLE, ROUTE = "Lake Parsippany", "Indian Grocery", "Hindu Temple", "Route 46"
HOMES, LIBRARY, OFFICES = "Residential Area", "Public Library", "Corporate Park"
TRANSIT, COMMUNITY = "NJ Transit Stop", "Community Center"

#: The lake goes on north of the map, and its shores with it.
SHORE = [
    (1.5, -6), (31.2, -6), (31.2, -2), (31.2, 1), (31.2, 2.2), (28.8, 5), (24.4, 7.4), (18, 9.2), (12, 10.4), (6, 10.5), (2.7, 8.8), (1.3, 5.4),
    (1.5, 1.2), (1.5, -2),
]
WESTBOUND = curve([(-1, 23.5), (12, 23.5), (30, 23.2), (44, 22.2), (58, 21.5), (76, 21.5)])
EASTBOUND = curve([(-1, 28.5), (12, 28.5), (30, 28.2), (44, 27.2), (58, 26.5), (76, 26.5)])
NORTH_ROAD, SOUTH_ROAD = [(45.5, -1), (45.5, 22)], [(32.5, 28), (32.5, 51)]
CRESCENT = curve([(32.5, 41.5), (24, 41.2), (14, 42.3), (6, 42.5), (-1, 42.5)])[::-1]
#: Where Route 46 can be crossed on foot.
OVER = (13.2, 28.6, 48.4)

BLUE_COURT, GREEN_COURT = ramp("#4c6f88", "#5c839c", "#7096ab"), ramp("#567a63", "#698d73", "#7d9f84")


def _ground() -> Ground:
    g = Ground(0, 0, 75, 50)
    g.water(g.blob(SHORE) - g.oval(8.5, 7, 2.6, 1.4))
    g.water(g.blob([(50, 14.2), (53, 13.2), (57, 13.6), (58.4, 15), (56, 16.2), (52, 16.4)]), deep=9)

    west, east = g.stroke(WESTBOUND, 3), g.stroke(EASTBOUND, 3)
    north, south, crescent = g.stroke(NORTH_ROAD, 3), g.stroke(SOUTH_ROAD, 3), g.stroke(CRESCENT, 3)
    lots = (
        g.rect(12.4, 15.6, 9, 5, 0.3) | g.rect(16, 19, 2, 4)  # the strip's
        | g.rect(60, 12, 14, 5, 0.3) | g.rect(65, 16, 2, 5)  # the offices'
        | g.rect(36, 33, 11.4, 2.7, 0.3) | g.rect(36, 37, 11, 8, 0.3) | g.rect(33, 40, 4, 2) | g.rect(33, 33.3, 4, 2)  # buses, commuters
    )
    g.pavement(
        g.stroke(beside(WESTBOUND, -2.5), 2.2) | g.stroke(beside(EASTBOUND, 2.5), 2.2)
        | g.stroke([(45.5, -1), (45.5, 18)], 6) | g.stroke([(32.5, 32), (32.5, 51)], 6) | g.stroke(CRESCENT, 6.4)
        | g.rect(3, 19.6, 31, 2) | g.rect(12, 15, 10, 6)  # before the strip, round its car park
        | g.rect(37.4, 14.6, 3.2, 5.6) | g.rect(34, 14.6, 10, 1.7, 0.4)  # the temple's axis
        | g.rect(48, 10.6, 25, 1.8, 0.4) | g.rect(48.4, 10.6, 1.8, 8) | g.rect(59.4, 11, 14.6, 7, 0.4)
        | g.rect(35, 29, 13, 16.6, 0.4) | g.rect(48, 34.6, 14, 3, 0.4) | g.rect(47, 27, 2.6, 11)
        | g.rect(18, 37.6, 12, 2.6) | g.rect(1, 38, 18, 2)
    )
    g.asphalt(west | east | north | south | crescent | lots)
    for at in OVER:  # an island halfway
        g.pavement(g.rect(at - 0.7, 23, 3, 6) - west - east)
        g.zebra(at, west)
        g.zebra(at, east)
    g.dashes(NORTH_ROAD, but=west.grown(20))
    g.dashes(SOUTH_ROAD, but=east.grown(20) | g.stroke(CRESCENT[-12:], 5))
    g.dashes(CRESCENT, but=south.grown(6))
    for lane in (WESTBOUND, EASTBOUND):
        g.dashes(lane, but=g.rect(43, 18, 9, 12) | g.rect(27, 18, 9, 14) | g.rect(12, 18, 5, 14), every=2.2, length=0.8)
    g.zebra(18.4, north, way="v")
    g.zebra(31.6, south, way="v")
    g.zebra(28.4, crescent)

    # twice round the lake: the ducks know him
    shore = curve([(-1, 12.9), (6, 13), (12, 12.6), (18, 12.6), (25, 10.8), (30, 7), (33, 2.8), (33.6, 0.8), (33.6, -2)])
    g.path(g.stroke(shore, 1.7) | g.stroke([(12.9, 13), (12.9, 14.4)], 1.4))
    # two tennis courts
    g.surface(g.rect(62.6, 30.4, 11.4, 7), GREEN_COURT)
    for x in (63.4, 69):
        g.surface(g.rect(x, 31, 4.6, 5.8), BLUE_COURT)
        x0, x1, mid = x + 0.4, x + 4.2, x + 2.3
        for line in (
            [(x0, 31.3), (x1, 31.3)], [(x0, 36.5), (x1, 36.5)], [(x0, 31.3), (x0, 36.5)], [(x1, 31.3), (x1, 36.5)],
            [(x0, 32.6), (x1, 32.6)], [(x0, 35.2), (x1, 35.2)], [(mid, 32.6), (mid, 35.2)],
        ):
            g.chalk(line, 1)
    # the cricket ground, mown in rings, its strip rolled
    field = g.oval(61.5, 43.4, 12, 5.1)
    g.tint(field, hx("#d7dd8c"), 70)
    g.tint(g.oval(61.5, 43.4, 8.4, 3.5), hx("#7da05c"), 60)
    g.tint(g.oval(61.5, 43.4, 5, 2.1), hx("#e0e29a"), 70)
    g.chalk([(61.5 + 11.7 * c, 43.4 + 4.8 * s) for c, s in _round()], 1)
    g.clay(g.rect(58.4, 42.7, 6.2, 1.4))
    for x in (59.2, 63.8):
        g.chalk([(x, 42.7), (x, 44.1)], 1)
    # pools behind the crescent
    for x, y in ((5, 46.2), (15, 46.4), (25, 46)):
        g.pavement(g.rect(x - 0.6, y - 0.6, 5.2, 3.2, 0.5), kind=ROUGH)
        g.pool(g.rect(x, y, 4, 2, 0.6))
    return g


def _round() -> list[tuple[float, float]]:
    from math import cos, pi, sin

    return [(cos(k * pi / 40), sin(k * pi / 40)) for k in range(81)]


PAINTED = {"ground": _ground}


def compose(m: MapCanvas) -> None:
    m.painted("ground")
    m.curves = [
        Curve("46w", WESTBOUND, crossings=OVER, oneway="w"), Curve("46e", EASTBOUND, crossings=OVER, oneway="e"),
        Curve("north", NORTH_ROAD, crossings=(18.4,)), Curve("south", SOUTH_ROAD, crossings=(31.6,)), Curve("crescent", CRESCENT, crossings=(28.4,)),
    ]
    _buildings(m)
    m.paint_roads()
    _lake(m)
    _strip(m)
    _temple(m)
    _offices(m)
    _south(m)
    _homes(m)
    _talks(m)
    edge_ring(m, EXITS)
    ground_shade(m)
    ground_wear(m)


def _buildings(m: MapCanvas) -> None:
    H.whole(m, "boathouse", 14, 6, roof_rows=2, solid_from=2)
    m.front(LAKE, 14, 6, 9, 6, 21, 11, 8, door_w=1)
    B.shop(m, 4, 14, 8, 6, "restaurant", walls="plaster", top="brown", up="arch", landmark=ROUTE)
    B.shop(m, 22, 14, 6, 6, "grocer", walls="tan", top="brown", landmark=GROCERY)
    B.shop(m, 28, 14, 4, 6, "boutique", walls="plaster", landmark=GROCERY)
    H.temple(m, 35, 5, TEMPLE)
    H.office(m, 49, 2, 10, 9, landmark=OFFICES)
    H.office(m, 62, 0, 10, 11)
    H.hall(m, 19, 32, 10, 6, "tan", top="copper", windows="steel", door="blue", landmark=LIBRARY)
    H.hall(m, 50, 29, 11, 6, "brick", windows="steel", door="green", landmark=COMMUNITY)
    B.split_level(m, 1, 32, "white", "brick", door="red", landmark=HOMES)
    B.house(m, 12, 31, 6, 7, "blue", roof="slate", door="red", gabled="r", landmark=HOMES)


def _lake(m: MapCanvas) -> None:
    m.panel("ground-detail", "deck", 11, 12, 12, 2)
    m.panel("ground-detail", "deck", 11, 6, 2, 7)
    m.collision = [box for box in m.collision if not _on(box, 11 * T, 6 * T, 2 * T, 7 * T)]
    m.reserved -= {(x, y) for x in (11, 12) for y in range(6, 13)}
    m.tree(8, 7, "willow")
    D.place(m, "swan_boat", 3, 5, anywhere=True)
    D.place(m, "canoe_red", 13, 6, anywhere=True)
    D.place(m, "rowboat", 18, 3, anywhere=True)
    for x, y in ((2, 8), (24, 5), (14, 3)):
        m.stamp("deco-below", K.STAMPS["lily_pads"], x, y)
    for x, y in ((6, 3), (20, 6), (2, 3), (26, 2)):
        m.anchor("water-foam", x, y)
    D.scatter(m, [
        ("cafe_table", 23, 11), ("canoe_green", 24, 9), ("bench", 2, 13), ("bench", 10, 13), ("goose_a", 9, 12), ("goose_b", 1, 12),
        ("goose_b", 27, 10), ("goose_a", 28, 11), ("reeds", 1, 10), ("reeds", 24, 7), ("bin", 13, 14), ("bench", 28, 9),
    ], LAKE)
    m.lamp(1, 14)
    m.lamp(12, 14)
    m.lamp(26, 12)
    for x, y, tree in ((30, 11, "willow"), (2, 17, "birch"), (32, 5, "maple"), (32.5, 9, "birch")):
        m.tree(x, y, tree)
    m.fire = (26, 10)


def _on(box: tuple[float, float, float, float], x: float, y: float, w: float, h: float) -> bool:
    bx, by, bw, bh = box
    return bx < x + w and x < bx + bw and by < y + h and y < by + bh


def _strip(m: MapCanvas) -> None:
    D.lot(m, 13, 16, 8, 3, full=1)
    D.scatter(m, [
        ("crate_greens", 21, 20), ("crate_apples", 22, 20), ("sacks", 32, 20), ("chalkboard_fork", 7, 20), ("trough", 4, 20),
        ("post_fork", 2, 18),
    ], GROCERY)
    for x in range(22, 32):
        if m.get("buildings-base", x, 16) and x not in (25, 26):
            m.set("buildings-top", x, 15, K.cell("garland"))
    m.lamp(3, 21)
    m.lamp(33, 20)
    D.bus_stop(m, 20, 21)


def _temple(m: MapCanvas) -> None:
    """The path to the door runs under the gate, between two small lawns."""
    D.place(m, "torana", 36, 16, TEMPLE)
    m.collide(36.4, 20.4, 0.8, 0.5)
    m.collide(40.9, 20.4, 0.8, 0.5)
    D.scatter(m, [
        ("flowerbed_3", 33, 17), ("flowerbed_2", 42, 17), ("bench", 34, 18), ("bench", 42, 18), ("urn", 42, 14), ("cypress", 33, 13),
        ("cypress", 43, 13),
    ], TEMPLE)
    m.tree(43, 9, "cherry")
    m.tree(33.5, 3, "elm")


def _offices(m: MapCanvas) -> None:
    D.lot(m, 60, 12, 14, 5, full=0.9)
    D.scatter(m, [
        ("goose_a", 57, 16), ("goose_b", 55, 17), ("goose_a", 49, 15), ("bench", 54, 12), ("bench", 57, 12), ("sculpture_ring", 59, 8),
        ("trough", 63, 11), ("trough", 70, 11), ("post_key", 48, 17), ("reeds", 58, 14),
    ], OFFICES)
    for x, y, tree in ((60, 5, "linden"), (48, 5, "sapling"), (73, 6, "spruce"), (50, 17.5, "dogwood")):
        m.tree(x, y, tree)
    m.lamp(48, 13)
    m.lamp(59, 13)


def _south(m: MapCanvas) -> None:
    # the park-and-ride
    D.lot(m, 36, 37, 11, 8, full=0.85)
    D.vehicle(m, "bus", 38, 33, "e")
    D.place(m, "shelter", 36, 30, TRANSIT)
    D.place(m, "shelter", 45, 30, TRANSIT)
    D.bus_stop(m, 40, 32)
    D.scatter(m, [("newsbox", 44, 32)], TRANSIT)
    m.lamp(35, 36)
    m.lamp(47, 36)
    # the community center, the courts, the cricket
    D.noticeboard(m, 47, 38, COMMUNITY)
    D.scatter(m, [
        ("bike_rack", 58, 35), ("flowerbed_3", 50, 37), ("flowerbed_3", 57, 37), ("bench", 60, 36), ("scoreboard", 50, 38),
        ("wicket", 58, 43), ("wicket", 64, 43),
        ("bench", 54, 38), ("bench", 66, 38), ("bench", 69, 38),
    ], COMMUNITY)
    D.fence(m, "link", 62, 30, 73, 30)
    D.fence(m, "link", 62, 31, 62, 37)
    m.lamp(49, 35)
    m.lamp(61, 35)
    for x, y, tree in ((74, 39, "oak"), (49, 47, "elm"), (49, 33, "sapling")):
        m.tree(x, y, tree)


def _homes(m: MapCanvas) -> None:
    D.scatter(m, [
        ("bike_rack", 28, 38), ("letterbox", 3, 39), ("hoop", 1, 35), ("azalea", 5, 38), ("mailbox", 30, 38),
    ])
    for x, y, tree in ((10, 31, "linden"), (30, 34, "maple"), (10, 47, "maple"), (21, 47, "oak"), (2, 47, "spruce")):
        m.tree(x, y, tree)
    for x, y in ((5, 40), (17, 39), (13, 45), (30, 44)):
        m.lamp(x, y)
    # down the middle of the highway
    for x, tree in (
        (3, "sapling"), (7, "dogwood"), (10, "sapling"), (18, "cherry"), (23, "sapling"), (26, "dogwood"), (37, "dogwood"), (41, "sapling"),
        (53, "dogwood"), (57, "sapling"), (61, "cherry"), (66, "sapling"), (70, "dogwood"),
    ):
        m.tree(x, 26 if x < 20 else 25 if x < 36 else 24, tree)
    m.flowers(20, 25, n=6, spread=2)
    m.flowers(64, 24, n=6, spread=2)


def _talks(m: MapCanvas) -> None:
    m.talk(LAKE, 6, 12)
    m.talk(LAKE, 18, 13)
    m.talk(TEMPLE, 35.5, 15)
    m.talk(GROCERY, 27.5, 20)
    m.talk(ROUTE, 11.5, 20)
    m.talk(OFFICES, 50.5, 12)
    m.talk(LIBRARY, 21, 38)
    m.talk(HOMES, 12, 38)
    m.talk(TRANSIT, 42, 31)
    m.talk(COMMUNITY, 51, 36)
