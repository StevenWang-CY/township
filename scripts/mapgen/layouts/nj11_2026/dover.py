"""Dover, NJ (nj11-2026), 75x50 tiles.

A working town of brick, concrete and rails, seven in ten of it Hispanic.
Nothing here meets in a crossroads: Bergen Street comes down from the north
and stops at Blackwell, Warren Street leaves it further west and goes out
over the tracks.

    the line ............ rows 40-48 right across the south: a track for the
                          commuter train, a siding of freight cars, a chain
                          fence
    station ............. cols 4-13, rows 28-36; platform rows 37-40
    Blackwell Street .... rows 23-25, exits west and east; two tiles of
                          pavement either side
    the brick row ....... rows 12-20, two storeys and three, cols 1-42
    La Finca ............ cols 18-26, set back behind its terrace
    public housing ...... two walk-ups and their court, cols 3-20, rows 1-10
    Tom's house ......... cols 25-30, the only picket fence for a mile
    St. Mary's .......... cols 50-57, a railed yard on Blackwell
    factory ............. cols 59-70 behind chain link, half its bays dark
    park and library .... cols 24-45 between Blackwell and the line
    the court ........... cols 48-57; Dover Mills, flats now, cols 60-70
"""

from __future__ import annotations

from mapgen import buildings as B
from mapgen import dressing as D
from mapgen import halls as H
from mapgen import kit as K
from mapgen.canvas import MapCanvas
from mapgen.kit.brush import ramp
from mapgen.painted import Ground, curve
from mapgen.terrain import edge_ring, ground_shade, ground_wear

#: Roads leaving the map: (side, the road's first row or column, sign).
EXITS = [
    ("w", 23, "TO WHARTON"),
    ("e", 23, "TO ROCKAWAY"),
    ("n", 44, "TO RT 46"),
    ("s", 20, "TO RT 10"),
]

#: Top-left tile of the 14x9 postcard: La Finca and its terrace.
POSTCARD = (15, 13)

HOUSING, FINCA, BODEGA = "Public Housing", "La Finca Restaurant", "Bodega Row"
STATION, PARK, LIBRARY = "Dover Station", "Town Park", "Public Library"
CHURCH, FACTORY, STREET = "St. Mary's Church", "Factory", "Blackwell Street"


def _court() -> Ground:
    """The futsal court by the flats: worn green paint, a red run-off."""
    g = Ground(48, 29, 10, 9)
    g.surface(g.rect(48, 29, 10, 9), ramp("#8d5b4d", "#a86f5c", "#bb8370"))
    g.surface(g.rect(49, 29.6, 8, 7.8), ramp("#4d7468", "#5f8a7b", "#74a08e"))
    for line in (
        [(49.2, 29.8), (56.8, 29.8)], [(56.8, 29.8), (56.8, 37.2)], [(56.8, 37.2), (49.2, 37.2)], [(49.2, 37.2), (49.2, 29.8)],
        curve([(51, 29.8), (51.2, 31.4), (53, 32.3), (54.8, 31.4), (55, 29.8)]),
        curve([(51, 37.2), (51.4, 35.8), (53, 35.2), (54.6, 35.8), (55, 37.2)]),
    ):
        g.chalk(line, 2)
    return g


def _park() -> Ground:
    """Two paths trodden from corner to corner, meeting at the statue."""
    g = Ground(24, 28, 11, 12)
    g.path(
        g.stroke(curve([(23, 29.5), (26, 31.5), (29, 34.6), (32, 36.6), (36, 37.6)]), 1.7)
        | g.stroke(curve([(23, 38), (26, 37.2), (29, 34.8), (31.4, 32), (32.4, 27)]), 1.5)
        | g.oval(29, 34.9, 3.0, 1.7)
    )
    return g


PAINTED = {"court": _court, "park": _park}


def compose(m: MapCanvas) -> None:
    # nobody is on the line but at the crossing
    m.reserve(0, 40, 75, 9)
    for x in (19, 23):  # no pavement beyond it, nor behind the factory's yard
        m.reserve(x, 49, 1, 1)
    m.reserve(74, 17, 1, 4)
    for x, w in ((0, 20), (23, 52)):
        m.collide(x, 41, w, 9)

    m.road_h(23, 0, 74)
    m.road_v(20, 26, 49)
    m.road_v(44, 0, 22)
    for walk in (
        (0, 21, 75, 2), (0, 26, 75, 2),  # Blackwell, both sides
        (3, 9, 41, 2), (12, 11, 2, 10),  # the walk-ups' court, its lane to Bergen, the alley
        (18, 18, 9, 3),  # La Finca's terrace
        (14, 28, 6, 9), (23, 28, 1, 12),  # the station's forecourt, Warren Street's far side
        (35, 28, 1, 12), (36, 36, 12, 4), (46, 28, 2, 8),  # round the library
        (48, 17, 11, 4), (58, 28, 2, 12), (60, 37, 13, 2),  # St. Mary's yard, Dover Mills
    ):
        m.pave(*walk)
    m.asphalt(18, 30, 2, 6)  # the bus
    m.asphalt(59, 18, 15, 3)  # the factory's yard
    m.asphalt(66, 21, 4, 2)

    _brick_row(m)
    _behind(m)
    _north_east(m)
    H.station(m, 4, 28, STATION)
    H.hall(m, 36, 28, 10, 8, "ashlar", top="copper", landmark=LIBRARY)
    B.flats(m, 60, 28, 11, windows="arch", top="cream", roof_rows=2, tank=67, door="oak")

    m.paint_roads()
    m.painted("court")
    m.painted("park")
    m.railway(41, 0, 74, crossings={20, 21, 22}, tracks=2)

    _station(m)
    _park_and_library(m)
    _east(m)
    _pavements(m)
    _talks(m)

    edge_ring(m, EXITS, tall=("linden", "birch", "sapling"), low=("sapling", "shrub", "weeds"), every=4)
    ground_shade(m)
    ground_wear(m)


def _brick_row(m: MapCanvas) -> None:
    B.shop(m, 1, 14, 5, 7, "laundry", walls="tan", top="brown", door_side="l")
    B.shop(m, 6, 12, 6, 9, "pharmacy", top="copper", floors=2)
    B.shop(m, 14, 13, 4, 8, "bakery", walls="plaster", floors=2, up="shutter")
    H.la_finca(m, 18, 11, FINCA)
    B.shop(m, 27, 12, 6, 9, "grocer", floors=2, landmark=BODEGA)
    m.over("water_tank", 3, 11)
    B.shop(m, 33, 14, 5, 7, "pizza", walls="tan", top="brown", sign="board", landmark=BODEGA)
    B.shop(m, 38, 12, 5, 9, "barber", top="copper", floors=2, up="arch", landmark=BODEGA)


def _behind(m: MapCanvas) -> None:
    B.flats(m, 3, 1, 7, escape=7, landmark=HOUSING)
    B.flats(m, 14, 1, 7, walls="tan", door="blue", escape=18, landmark=HOUSING)
    B.house(m, 25, 1, 6, 6, "white", roof="slate", door="black", stack="e")
    B.house(m, 34, 1, 6, 6, "clay", roof="slate", door="green", stack="w")
    B.garage(m, 40, 4, roof="slate")


def _north_east(m: MapCanvas) -> None:
    H.church(m, 50, 9, 8, 8, "ashlar", landmark=CHURCH)
    H.works(m, 59, 9, 12, 9, teeth=True, landmark=FACTORY)
    m.stamp("buildings-base", K.STAMPS["ghost_sign"], 62, 13)
    H.works(m, 62, 0, 11, 7, walls="tan", stack=False)
    m.asphalt(47, 5, 3, 2)
    D.lot(m, 50, 2, 10, 5)


def _station(m: MapCanvas) -> None:
    D.platform(m, 2, 37, 16, 4, STATION)
    # The commuter train, its last coach still outside the picture: it stops
    # short of the crossing and goes back the way it came.
    D.rolling_stock(m, 41, [("coach", -2), ("coach_cab", 8)])
    D.rolling_stock(m, 45, [("boxcar", 25), ("hopper_car", 34), ("tank_car", 42), ("boxcar", 50), ("hopper_car", 59), ("boxcar", 67)])
    D.vehicle(m, "bus", 18, 30, "n")
    D.place(m, "shelter", 14, 32, STATION)
    D.bus_stop(m, 17, 29)
    D.place(m, "crossbuck", 18, 35)
    D.scatter(m, [
        ("bench", 3, 38), ("bench", 6, 38), ("bench", 16, 38), ("bin", 2, 37), ("newsbox", 15, 31), ("bike_rack", 15, 36),
    ], STATION)
    for x in (2, 9, 15):
        m.lamp(x, 39)
    D.place(m, "stall_gold", 14, 28, STATION)
    m.tree(2, 34, "maple")
    D.road_sign(m, 24, 29, "TO RT 10")


def _park_and_library(m: MapCanvas) -> None:
    """Shade, a statue nobody reads, and benches turned to the trains."""
    D.place(m, "statue", 28, 31)
    D.noticeboard(m, 33, 32, PARK)
    m.tree(26, 34, "elm")
    m.tree(32.5, 31, "oak")
    m.tree(33, 39, "cherry")
    for x in (27, 30):
        D.place(m, "bench", x, 38, PARK)
    D.scatter(m, [("boxwood", 25, 39), ("azalea", 23, 38)])
    m.lamp(25, 30)
    m.lamp(34, 35)
    m.flowers(26, 36, n=5, spread=2)
    m.fire = (31, 36)
    # the library's forecourt
    D.scatter(m, [
        ("post_book", 37, 37), ("bike_rack", 44, 37), ("flowerbed_2", 44, 38), ("bench", 43, 39), ("bin_recycle", 46, 37),
    ], LIBRARY)
    m.lamp(36, 39)
    m.tree(46, 34, "linden")
    m.tree(46, 30, "linden")


def _east(m: MapCanvas) -> None:
    # St. Mary's yard, open to the street
    D.fence(m, "iron", 48, 20, 51, 20)
    D.scatter(m, [("urn", 55, 16), ("cypress", 48, 14), ("cypress", 58, 14)])
    m.tree(57.5, 20, "cherry")
    D.scatter(m, [("headstone_a", 47, 9), ("headstone_b", 48, 10)])
    # the factory's, shut to it
    D.fence(m, "link", 59, 20, 65, 20)
    D.fence(m, "link", 70, 20, 74, 20)
    D.scatter(m, [
        ("pallets", 60, 19), ("weeds", 59, 19), ("weeds", 64, 19), ("dumpster", 71, 17), ("crates", 72, 9),
        ("weeds", 71, 13),
    ])
    for x, y, name in ((61, 18, "weeds_a"), (66, 19, "weeds_b"), (70, 19, "weeds_a"), (63, 19, "crack"), (68, 21, "crack")):
        m.set("deco-below", x, y, K.cell(name))
    # the court and the flats behind it
    D.place(m, "hoop", 52, 26)
    D.fence(m, "link", 48, 28, 57, 28)
    D.place(m, "bench", 50, 38)
    D.fence(m, "link", 37, 39, 74, 39)
    m.tree(72, 33, "linden")
    m.tree(58, 33, "linden")
    D.scatter(m, [("bike_red", 61, 38), ("trough", 62, 37), ("trough", 67, 37), ("grill", 71, 36), ("bin_recycle", 73, 36)])


def _pavements(m: MapCanvas) -> None:
    D.signals(m, 44, 23, 46, 25)
    D.stop_sign(m, 19, 27)
    for x in (7, 28, 41, 58):
        m.lamp(x, 22)
    for x in (12, 31, 50, 66):
        m.lamp(x, 27)
    # La Finca's terrace, between its taller neighbours
    D.place(m, "cafe_table", 18, 18, FINCA)
    D.place(m, "cafe_table", 24, 18, FINCA)
    D.string_lights(m, 18, 14, 9)
    m.set("deco-below", 20, 20, K.cell("crack"))
    D.scatter(m, [
        ("hydrant", 11, 22), ("mailbox", 5, 21), ("chalkboard_loaf", 14, 21), ("crate_apples", 27, 21), ("crate_greens", 28, 21),
        ("bike_red", 38, 22),
        ("bench", 4, 27), ("bin", 6, 27), ("bench", 37, 27), ("newsbox_green", 30, 27), ("bench", 62, 27), ("bin", 13, 20),
    ])
    D.bus_stop(m, 56, 27)
    for x in (33, 58, 70):
        m.tree(x, 27, "linden")
    # behind the shops
    D.scatter(m, [
        ("laundry", 10, 6), ("bed_tomatoes", 10, 2), ("bed_lettuce", 10, 4), ("bed_carrots", 12, 3), ("dumpster", 35, 10), ("bin", 21, 9),
        ("rocker", 24, 6),
    ])
    for run in ((23, 7, 23, 8), (23, 8, 26, 8), (29, 8, 32, 8), (32, 7, 32, 8)):
        D.fence(m, "picket", *run)
    D.driveway(m, 40, 7, 3, 2, "pickup", "w")
    m.tree(23, 4, "dogwood")
    m.tree(32, 5, "birch")


def _talks(m: MapCanvas) -> None:
    m.talk(FINCA, 22, 20)
    m.talk(STATION, 12, 38)
    m.talk(PARK, 28.5, 35)
    m.talk(LIBRARY, 40.5, 38)
    m.talk(FACTORY, 62, 21)
    m.talk(BODEGA, 32.5, 21)
    m.talk(STREET, 9, 21)
    m.talk(CHURCH, 50.5, 18)
    m.talk(HOUSING, 11.5, 10)
