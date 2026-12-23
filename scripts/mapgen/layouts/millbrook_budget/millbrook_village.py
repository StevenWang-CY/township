"""Millbrook Village (millbrook-budget), 75x50 tiles.

The old side of the river, in the first week of November. The Stillwater
comes over the mill dam in the east, goes white for a stretch, and slides
under the posted bridge; the town keeps its back to it. Brick sidewalks, earth
lanes, field walls, maples.

    Stillwater River .... rows 3-9 right across, a millpond above the dam at
                          col 51
    the bridge .......... cols 33-38, eight tons and no more
    the mill green ...... cols 3-21, rows 10-15: Nell's shed, the market
    Main Street ......... rows 25-28; on its north side the Wheelhouse, cols
                          6-14, Corbin's, cols 16-21, Town Hall and its lawn,
                          cols 23-31, the library, cols 40-48
    the ruins ........... cols 50-59, rows 12-17, with the smokestack
    Chestnut Row ........ cols 2-21, rows 30-36, on an earth lane; Adele's is
                          the one with the mailbox
    the orchard ......... south-east, down to the end of the map
"""

from __future__ import annotations

from mapgen import buildings as B
from mapgen import dressing as D
from mapgen import halls as H
from mapgen import kit as K
from mapgen.canvas import MapCanvas
from mapgen.kit.ground import CONCRETE
from mapgen.painted import FACE, Ground, curve
from mapgen.roads import Curve
from mapgen.terrain import edge_ring, ground_shade, ground_wear

#: Roads leaving the map: (side, the road's first row or column, sign).
EXITS = [
    ("w", 25, "TO COUNTY RD 7"),
    ("e", 26, "TO DEPOT RD"),
    ("n", 34, "TO HARLOW"),
]

#: Top-left tile of the 14x9 postcard: what the fire left of the mill.
POSTCARD = (49, 9)

RIVER, BRIDGE, MARKET, RUINS = "Stillwater River", "Main Street Bridge", "Millbrook Farmers Market", "Harrow Mill Ruins"
DINER, HALL, MAIN, LIBRARY = "The Wheelhouse Diner", "Millbrook Town Hall", "Main Street", "Millbrook Free Library"
CORBINS, CHESTNUT = "Corbin's Hardware", "Chestnut Row"

BELOW_THE_DAM = curve([(-3, 6.3), (2, 6.3), (8, 6.6), (18, 6), (28, 6.2), (38, 5.7), (46, 6), (52, 5.6)])
MILLPOND = [(51, 1.7), (57, 1.9), (64, 2.1), (71, 1.8), (75, 1.8), (79, 1.8), (79, 9.8), (72, 9.8), (64, 9.6), (57, 9.4), (51, 9.8)]
MAIN_STREET = curve([(-1, 26.5), (12, 26.4), (26, 26.2), (40, 26.8), (56, 27.4), (76, 27.5)])
BRIDGE_STREET = [(35.5, -1), (35.5, 26.5)]
CROSSINGS = {"main": (18, 31.4, 39.4, 61), "bridge": (21.6,)}


def _ground() -> Ground:
    g = Ground(0, 0, 75, 50)
    river = g.stroke(BELOW_THE_DAM, 6.2)
    g.water(river | g.blob(MILLPOND))
    # the dam, and what comes over it
    lip = g.rect(50.6, 1.2, 1, 8.8)
    for reach, share in ((40, 0.12), (43.6, 0.28), (46.4, 0.5), (48.6, 0.9)):  # whiter the nearer it is
        g.foam(g.blob([(reach + 1.4, 3.6), (50.8, 2.4), (50.8, 9.4), (reach + 2, 8.6), (reach, 6.2)]) & river.shrunk(5), share, seed=round(reach))
    g.surface(lip, CONCRETE[:3], FACE)

    street, bridge = g.stroke(MAIN_STREET, 3), g.stroke(BRIDGE_STREET, 3)
    g.pavement(
        g.stroke(MAIN_STREET, 6.8) | g.stroke([(35.5, -1), (35.5, 25)], 6)
        | g.rect(25.6, 19.4, 4, 4.4) | g.rect(23.4, 19.4, 8.4, 1.8, 0.4)  # Town Hall's path
        | g.rect(5, 22, 18, 2) | g.rect(40, 22, 9, 2),
        "brick",
    )
    for x in (32.1, 38.5):  # parapets, over the water and a little beyond
        g.surface(g.rect(x, 1.4, 0.45, 9), CONCRETE[1:], FACE)
    g.asphalt(street | bridge)
    g.dashes(MAIN_STREET, but=g.rect(32, 24, 7, 6))
    g.dashes(BRIDGE_STREET, but=street.grown(20))
    for at in CROSSINGS["main"]:
        g.zebra(at, street)
    g.zebra(CROSSINGS["bridge"][0], bridge, way="v")

    g.path(
        g.stroke(curve([(-1, 11.2), (6, 10.9), (14, 10.4), (24, 10.6), (33, 10.8)]), 1.5)  # along the bank
        | g.stroke(curve([(38, 11), (43, 12), (47, 11.4), (54, 10.9), (62, 11.2), (68, 13.4), (70, 18), (69.6, 24)]), 1.5)  # the fence line
        | g.stroke(curve([(22, 10.8), (22.2, 16), (22.4, 23)]), 1.3)
        | g.stroke([(48.8, 18.5), (61, 18.5)], 1.5) | g.stroke([(49.4, 18), (49.4, 24)], 1.4)
        | g.oval(13.4, 13.9, 6.6, 1.5)  # the market's ground, trodden bare
        | g.rect(51.4, 21.4, 10.2, 2.8, 0.8)  # gravel, for whoever drove
    )
    # Chestnut Lane, and the track into the orchard
    g.path(
        g.stroke(curve([(-1, 39), (10, 38.6), (22, 39), (34, 38.4), (42, 39.6), (50, 40), (62, 39.4), (70, 40)]), 2.4)
        | g.stroke(curve([(40.6, 29.5), (40.2, 34), (40.6, 39.2)]), 2) | g.stroke([(22.9, 29), (22.9, 39)], 1.6)
        | g.rect(1.6, 36.9, 21, 1.6, 0.3)
    )
    return g


PAINTED = {"ground": _ground}


def compose(m: MapCanvas) -> None:
    m.stone = "brick"
    m.painted("ground")
    m.curves = [Curve("main", MAIN_STREET, crossings=CROSSINGS["main"]), Curve("bridge", BRIDGE_STREET, crossings=CROSSINGS["bridge"])]
    _buildings(m)
    m.paint_roads()
    _river(m)
    _green(m)
    _main_street(m)
    _ruins(m)
    _chestnut(m)
    _orchard(m)
    _talks(m)
    edge_ring(m, EXITS)
    ground_shade(m)
    ground_wear(m)


def _buildings(m: MapCanvas) -> None:
    H.whole(m, "paddle_shed", 10, 9, roof_rows=1, solid_from=1)
    H.whole(m, "wheelhouse", 6, 16, roof_rows=2, solid_from=2)
    m.front(DINER, 6, 16, 9, 7, 10, 22, 19, door_w=1)
    B.shop(m, 16, 14, 6, 9, "hardware", floors=2, top="brown", landmark=CORBINS)
    H.hall(m, 23, 12, 9, 8, "white", roof="slate", door="green", cupola=True, landmark=HALL)
    H.hall(m, 40, 15, 9, 8, "brick", top="cream", portico=True, landmark=LIBRARY)
    H.mill_ruin(m, 50, 12, RUINS)
    H.whole(m, "smokestack", 61, 10, roof_rows=5, solid_from=5, eaves=5)
    row = (("white", "slate", "red"), ("sage", "umber", "oak"), ("cream", "slate", "blue"), ("blue", "umber", "red"))
    for i, (walls, roof, door) in enumerate(row):
        B.house(m, 2 + i * 5, 30, 5, 7, walls, roof=roof, door=door, porched=True, stack="e" if i % 2 else "w", landmark=CHESTNUT)
    B.house(m, 24, 31, 7, 7, "white", roof="slate", door="black", attic=2)
    B.house(m, 32, 31, 6, 7, "butter", roof="umber", door="green", gabled="l")
    B.barn(m, 63, 32)
    B.house(m, 63, 16, 6, 7, "white", roof="moss", door="green", gabled="m", porched=True)


def _river(m: MapCanvas) -> None:
    D.place(m, "gauge", 31, 4, anywhere=True)
    for x, y in ((47, 5), (42, 7), (20, 5), (8, 7)):
        m.anchor("water-foam", x, y)
    for name, x, y in (
        ("rock", 44, 4), ("rock_small", 46, 7), ("rock_small", 42, 5), ("boulder", 47, 3), ("canoe_red", 10, 7), ("canoe_green", 60, 5),
    ):
        D.place(m, name, x, y, anywhere=True)
    D.scatter(m, [
        ("limit_sign", 32, 12), ("drum", 32, 15), ("drum", 38, 12), ("barrier", 37, 14), ("bench", 24, 9), ("flat_rock", 43, 10),
    ], BRIDGE)
    m.tree(46, 14, "sycamore")
    for x, y in ((2, 8), (18, 7), (30, 8), (39, 8)):
        D.place(m, "reeds", x, y, anywhere=True)
    m.tree(2, 14, "willow")
    for x, y, tree in ((40, 13, "birch"), (28, 1, "spruce")):
        m.tree(x, y, tree)


def _green(m: MapCanvas) -> None:
    """Saturday: cider, jam, and the whole town's opinions."""
    D.scatter(m, [
        ("cider_stand", 17, 12), ("jam_table", 20, 12), ("stall_gold", 19, 8), ("pumpkins", 6, 13), ("hay_bales", 7, 9),
        ("crate_apples", 18, 10), ("barrel", 18, 11),
    ], MARKET)
    D.noticeboard(m, 4, 13, MARKET)
    m.lamp(9, 14)
    m.fire = (6, 15)


def _main_street(m: MapCanvas) -> None:
    D.scatter(m, [("waterwheel", 1, 18), ("rocker", 6, 22), ("chalkboard_cup", 8, 23)], DINER)
    D.scatter(m, [("flagpole", 23, 17), ("flowerbed_2", 30, 20)], HALL)
    D.scatter(m, [("post_book", 38, 23), ("bench", 53, 24)], LIBRARY)
    D.scatter(m, [
        ("bench", 6, 29), ("mailbox", 15, 28), ("hydrant", 24, 29), ("bench", 28, 29), ("newsbox", 25, 23), ("bench", 51, 24),
    ], MAIN)
    for x, y in ((5, 24), (22, 29), (24, 23), (50, 24), (12, 29), (45, 30), (66, 30)):
        m.lamp(x, y)
    for x, y, tree in ((31, 24, "maple"), (55, 24, "maple"), (52, 31, "oak"), (33, 30, "maple"), (60, 31, "maple")):
        m.tree(x, y, tree)
    D.vehicle(m, "pickup", 58, 21, "e", "red")
    D.vehicle(m, "car", 52, 21, "w", "green")
    D.vehicle(m, "hatch", 42, 30, "s", "blue")
    D.vehicle(m, "pickup", 58, 37, "w", "green")
    D.stop_sign(m, 33, 24)


def _ruins(m: MapCanvas) -> None:
    D.fence(m, "link", 48, 10, 60, 10)
    D.fence(m, "link", 63, 10, 70, 10)
    D.scatter(m, [("rubble", 60, 17), ("weeds", 51, 18), ("fern", 60, 13), ("log", 64, 13), ("bench", 56, 19)], RUINS)
    m.tree(48, 14, "birch")
    m.tree(72, 13, "oak")


def _chestnut(m: MapCanvas) -> None:
    D.scatter(m, [("letterbox", 4, 37), ("pumpkins", 15, 37), ("bike_green", 21, 38), ("canoe_green", 11, 41)], CHESTNUT)
    D.garden(m, 2, 43, 8, 4, ("squash", "lettuce", "corn"))
    D.fence(m, "stone", 0, 41, 9, 41)
    D.fence(m, "stone", 24, 41, 38, 41)
    D.fence(m, "picket", 23, 36, 23, 38)
    D.place(m, "laundry", 14, 44)
    for x, y, tree in ((13, 47, "maple"), (20, 46, "oak"), (30, 45, "elm"), (39, 46, "birch"), (22, 36, "dogwood")):
        m.tree(x, y, tree)


def _orchard(m: MapCanvas) -> None:
    for j, y in enumerate((36, 43, 47)):
        for x in range(44 + (j % 2) * 2, 61, 4):
            m.tree(x, y, "apple_a" if (x + y) % 3 else "apple_b")
    D.scatter(m, [
        ("basket", 46, 37), ("crate_apples", 50, 38), ("basket", 57, 44), ("hay_round", 70, 36), ("hay_round", 71, 33),
        ("wheelbarrow", 61, 38), ("crates", 69, 38),
    ])
    m.panel("ground-detail", "soil", 63, 42, 10, 5)
    for y in range(43, 46):
        for x in range(64, 72):
            m.set("deco-below", x, y, K.cell("crop_squash"))
    D.fence(m, "stone", 43, 33, 58, 33)


def _talks(m: MapCanvas) -> None:
    m.talk(BRIDGE, 29, 10)
    m.talk(MARKET, 12, 14)
    m.talk(DINER, 13, 23)
    m.talk(CORBINS, 21.5, 23)
    m.talk(HALL, 27.5, 22)
    m.talk(LIBRARY, 46.5, 23)
    m.talk(RUINS, 57.5, 18)
    m.talk(CHESTNUT, 11, 37)
    m.talk(MAIN, 9, 28)
    m.talk(RIVER, 6, 11)
