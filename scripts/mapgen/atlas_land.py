"""The country of the District Atlas: where the towns, roads, rails and water
of each scenario lie, and how the land between them is painted.

Everything is in tiles on a sheet of ``OW_W`` x ``OW_H``; fractions welcome.
Roads, rails and rivers are thin lines, as on any map. Each has a name, and
``ROUTES`` strings names together into the way from one town to the next, so
that whoever travels it follows the painted line.
"""

from __future__ import annotations

import math
import random
from dataclasses import dataclass, field

from PIL import Image

from . import atlas_ink as ink
from .canvas import stable_seed
from .kit.brush import INK, RGB, T, hx, mix
from .kit.foliage import MEADOW
from .kit.ground import WATER
from .kit.street import CREAM
from .mask import Mask
from .painted import Ground, Point, beside, curve

OW_W, OW_H = 60, 38
#: A town's place: its buildings, and at the foot of them a street where its
#: people stand. The lettering goes below.
PAD_W, PAD_H = 15, 12
#: The street's middle, down from the top of the pad.
STREET = 11.0


@dataclass
class Country:
    """One scenario's district."""

    pads: dict[str, Point]
    #: name -> the points its line runs through. ``town:`` is that town's
    #: street.
    roads: dict[str, list] = field(default_factory=dict)
    rails: dict[str, list] = field(default_factory=dict)
    rivers: list[tuple[float, list[Point]]] = field(default_factory=list)
    lakes: list[list[Point]] = field(default_factory=list)
    #: (middle, foot, width, height), in tiles, far ones first.
    hills: list[tuple[float, float, float, float]] = field(default_factory=list)
    #: (x, y, w, h, crop, lean)
    fields: list[tuple[float, float, float, float, str, float]] = field(default_factory=list)
    #: (x, y, reach, how many, kinds)
    woods: list[tuple[float, float, float, int, str]] = field(default_factory=list)
    farms: list[Point] = field(default_factory=list)
    chapels: list[Point] = field(default_factory=list)
    boats: list[Point] = field(default_factory=list)
    train: tuple[str, float] | None = None
    #: What each town's street is paved with.
    stone: dict[str, str] = field(default_factory=dict)
    #: (one town, another) -> kind and the lines travelled, ``-`` for backwards.
    routes: dict[tuple[str, str], tuple[str, list[str]]] = field(default_factory=dict)


COUNTRIES: dict[str, Country] = {
    # as the district really lies: Dover and the Highlands in the west,
    # Randolph south of it, Parsippany in the middle, Montclair over the
    # Watchung ridges in the east, and the line to the city through all of it
    "nj11-2026": Country(
        pads={"dover": (3, 3), "parsippany": (28, 3), "randolph": (10, 22), "montclair": (42, 22)},
        roads={
            "46w": [(-2, 16.2), (3, 15.0), "dover:"],
            "46": ["dover:", (18.4, 14.4), (22.4, 13.4), (27, 14.4), "parsippany:"],
            "46e": ["parsippany:", (44, 14.2), (51, 12.4), (57, 12.8), (62, 11.6)],
            "10": ["randolph:", (26.4, 32.8), (31.4, 29.6), (32.4, 24.6), (32.2, 19), (35.5, 14.6), "parsippany:"],
            "grove": ["dover:", (7.6, 17), (5.6, 21.6), (6.0, 27), (9.4, 32.0), "randolph:"],
            "ridge": ["parsippany:", (41.6, 15.4), (44.8, 18.2), (43.2, 21.4), (40.4, 25.4), (40.6, 30.6), (43.4, 33.0), "montclair:"],
            "south": ["montclair:", (56, 33.6), (62, 35.4)],
            "chester": ["randolph:", (14, 34.6), (10, 37), (6, 40)],
        },
        rails={
            "line": ["dover:", (14.4, 16.4), (19, 19.0), (26, 20.4), (34, 20.8), (37.4, 23.6), (38.2, 29), (40.6, 33.2), "montclair:"],
            "west": [(-2, 11.8), (3, 13.0), "dover:"],
            "city": ["montclair:", (55, 32.0), (62, 31.2)],
        },
        rivers=[
            (0.55, [(23.6, -2), (22.2, 3), (24.4, 8), (22.8, 13), (24.4, 18), (23.4, 22.6), (26.8, 26.4), (30, 29.4), (34, 31.6), (35, 36), (34, 41)]),
        ],
        lakes=[
            [(45.2, 4.6), (48.4, 3.2), (52.6, 3.8), (54.8, 6.4), (52.4, 9.2), (48.6, 9.8), (45.6, 8.2)],
            [(1.4, 32.4), (3.6, 31), (6, 32.2), (5.6, 34.4), (3, 35), (1.2, 34.2)],
        ],
        hills=[
            (4, 4.2, 11, 3.6), (13, 3.2, 12, 3.0), (21, 4.0, 10, 3.0), (31, 2.8, 12, 2.6), (41, 3.4, 11, 2.8),
            (57, 9.0, 11, 3.4), (52, 16.0, 10, 3.2), (58, 18.0, 12, 3.8), (50, 20.4, 11, 3.4), (57, 22.4, 11, 3.6),
        ],
        fields=[
            (1.6, 21.6, 3.4, 2.6, "wheat", 0.3), (1.0, 25, 3.8, 2.4, "furrow", -0.2), (26.4, 23, 3.6, 2.4, "wheat", 0.2),
            (27, 34.4, 4.2, 2.2, "furrow", 0.25),
            (12.4, 19, 4, 2.0, "hay", 0.2),
        ],
        woods=[
            (20.4, 7, 2.6, 12, "mixed"), (25.6, 5.6, 2.2, 10, "mixed"), (1.2, 8, 1.6, 7, "fir"), (56.6, 5, 2.4, 9, "fir"),
            (52, 17.6, 4.6, 22, "mixed"), (45.6, 20, 2.4, 9, "fir"),
            (10.4, 20.4, 2.4, 9, "mixed"), (20, 21.6, 2.4, 9, "mixed"), (28.4, 18, 2.2, 8, "round"), (36, 27, 1.8, 8, "mixed"),
            (25.4, 36, 3.2, 10, "mixed"),
            (37.6, 35.6, 2.6, 9, "round"), (3, 18.6, 2, 7, "mixed"), (2.6, 36.6, 2.4, 7, "fir"), (58, 27, 2, 9, "mixed"),
            (57.4, 36.6, 2, 6, "fruit"),
        ],
        farms=[(3.6, 24.6), (28.6, 22.4), (15.6, 18.4), (30.6, 36.2), (49.6, 13.6)],
        chapels=[(26.2, 16.6)],
        boats=[(50.4, 6.2), (47.4, 7.6)],
        train=("line", 0.47),
        stone={"dover": "slab", "parsippany": "slab", "randolph": "slab", "montclair": "blue"},
        routes={
            ("dover", "parsippany"): ("road", ["46"]), ("dover", "randolph"): ("road", ["grove"]),
            ("dover", "montclair"): ("rail", ["line"]),
            ("randolph", "parsippany"): ("road", ["10"]), ("parsippany", "montclair"): ("road", ["ridge"]),
            ("randolph", "montclair"): ("road", ["10", "ridge"]),
        },
    ),
    # the Crossing north of the Stillwater, the Village south of it, one posted
    # bridge between them and the long way round by Route 9
    "millbrook-budget": Country(
        pads={"harlow-crossing": (32, 3), "millbrook-village": (12, 22)},
        roads={
            "9w": [(-2, 13.4), (8, 14.8), (20, 13.8), (28, 14.4), "harlow-crossing:"],
            "9e": ["harlow-crossing:", (50, 13.4), (62, 14.8)],
            "bridge": ["harlow-crossing:", (33.4, 16), (31, 18.8), (31, 24), (31.4, 29.4), (27.6, 32.6), "millbrook-village:"],
            "round": ["millbrook-village:", (12.4, 33.6), (8.2, 30), (7.2, 24), (7.4, 18.4), (9.6, 14.9)],
            "depot": ["millbrook-village:", (25, 35), (33, 34.8), (44, 32.6), (62, 34)],
        },
        rivers=[(1.35, [(62, 15.4), (54, 19.4), (46, 20.8), (38, 20.2), (30, 21.6), (22, 19.6), (13, 20.2), (6, 21.4), (-2, 20)])],
        lakes=[[(44, 20), (47.4, 17.8), (52.4, 17.4), (56, 19), (54.6, 22.2), (49.4, 23.6), (45, 22.4)]],
        hills=[
            (4, 4.4, 13, 3.8), (14, 3.4, 13, 3.2), (24, 4.4, 12, 3.4), (55, 4.6, 13, 3.8), (4, 11.4, 11, 3.0), (51, 29.6, 12, 3.4),
            (57, 31.4, 11, 3.4), (3, 28.8, 9, 2.8),
        ],
        fields=[
            (16.4, 8.8, 4.6, 2.8, "wheat", 0.2), (21.4, 8.2, 3.6, 2.6, "furrow", 0.2), (12.4, 15.8, 4, 2.2, "hay", 0.25),
            (34.6, 24.6, 4.2, 2.6, "wheat", -0.2), (39.4, 25.4, 3.8, 2.6, "furrow", -0.2),
            (36, 29.4, 4.4, 2.2, "hay", 0.2),
        ],
        woods=[
            (6.4, 8, 3.4, 15, "mixed"), (12, 7, 2.4, 10, "fir"), (27.6, 8.6, 2.6, 11, "mixed"), (50.8, 8.4, 2.4, 11, "mixed"),
            (56.4, 9, 2.6, 11, "fir"), (18.6, 17, 2.2, 9, "mixed"), (24.6, 16.8, 2, 7, "round"),
            (2.8, 16.8, 2, 7, "mixed"), (4, 25, 2.4, 9, "mixed"), (57.6, 25, 2.4, 10, "mixed"), (48, 27.4, 2.2, 9, "fir"),
            (38, 36, 3, 9, "mixed"), (52, 36, 3.4, 10, "mixed"), (3.6, 34, 2.6, 9, "mixed"),
            (43.4, 29.6, 1.8, 7, "fruit"), (28.4, 25.6, 1.4, 5, "round"),
        ],
        farms=[(20.4, 7.6), (15.4, 15.2), (38.6, 24.2), (41.6, 31.4), (55, 15)],
        chapels=[(26.8, 13.0)],
        boats=[(50.6, 19.6)],
        stone={"harlow-crossing": "slab", "millbrook-village": "brick"},
        routes={("harlow-crossing", "millbrook-village"): ("road", ["bridge"])},
    ),
}


def generic_country(scenario: str, towns: list[str]) -> Country:
    """A district nobody has drawn: its towns on a gentle ring, a road through
    all of them, a lake, some hills. More than three stand in rows of three,
    there and back again; six have room to themselves."""
    rng = random.Random(stable_seed(f"atlas/{scenario}"))
    ids = sorted(towns)
    pads: dict[str, Point] = {}
    right, foot = OW_W - PAD_W - 2, OW_H - PAD_H - 4
    rows = math.ceil(len(ids) / 3)
    for i, town in enumerate(ids):
        if rows > 1:
            row, along = divmod(i, 3)
            x = 2 + (right - 2) * (2 - along if row % 2 else along) / 2
            y = 2 + (foot - 2) * row / (rows - 1) + (rng.uniform(-1, 1) if rows == 2 else 0)
        else:
            turn = math.tau * i / max(1, len(ids)) + rng.uniform(-0.2, 0.2) + math.pi
            x = OW_W / 2 + math.cos(turn) * OW_W * 0.27 - PAD_W / 2
            y = OW_H / 2 + math.sin(turn) * OW_H * 0.27 - PAD_H / 2 - 1
        pads[town] = (round(min(right, max(2, x))), round(min(foot, max(2, y))))
    roads: dict[str, list] = {}
    routes = {}
    for a, b in zip(ids, ids[1:] + (ids[:1] if len(ids) > 2 else []), strict=False):
        (ax, ay), (bx, by) = street_of(pads[a]), street_of(pads[b])
        bend = ((ax + bx) / 2 + (by - ay) * 0.18, (ay + by) / 2 + 2.4)
        roads[f"{a}/{b}"] = [f"{a}:", bend, f"{b}:"]
        routes[(a, b)] = ("road", [f"{a}/{b}"])
    lake = [(26, 3), (31, 2.4), (34, 4), (32, 6.4), (27, 6.2)]
    hills = [(6 + 11 * k, 3.6 + (k % 2), 12, 3.2) for k in range(6)]
    woods = [(rng.uniform(4, OW_W - 4), rng.uniform(5, OW_H - 4), 2.4, 9, "mixed") for _ in range(12)]
    return Country(pads=pads, roads=roads, lakes=[lake], hills=hills, woods=woods, routes=routes)


def street_of(pad: Point) -> Point:
    """The middle of a town's street."""
    return pad[0] + PAD_W / 2, pad[1] + STREET


def lines(country: Country) -> dict[str, list[Point]]:
    """Every road and rail as a smooth line."""
    out = {}
    for name, points in {**country.roads, **country.rails}.items():
        out[name] = curve([street_of(country.pads[p[:-1]]) if isinstance(p, str) else p for p in points])
    return out


# ---------------------------------------------------------------------------
# painting it
# ---------------------------------------------------------------------------

ROAD, ROAD_EDGE = hx("#efe1c1"), hx("#8d7358")
SLEEPER = hx("#4a3f45")
WOODS = {"mixed": ("round", "round", "tall", "fir"), "round": ("round", "round", "tall"), "fir": ("fir", "fir", "fir", "round"), "fruit": ("fruit",)}


def _crop(g: Ground, x: float, y: float, w: float, h: float, crop: str, lean: float, season: str) -> None:
    """A field: a lopsided oblong with its rows drawn in and a hedge round it."""
    shape = g.area([(x + lean, y), (x + w + lean, y + 0.25), (x + w, y + h), (x, y + h - 0.2)])
    long = MEADOW[season]
    fill, row = {
        "wheat": (hx("#d9c27a") if season != "spring" else hx("#b9c76a"), hx("#b79a50") if season != "spring" else hx("#93aa52")),
        "furrow": (hx("#a88a69"), hx("#86694f")),
        "hay": (long[2], long[0]),
    }[crop]
    g._lay(shape, fill)
    rows = Mask(Image.new("L", g.im.size, 0))
    step = 0.32
    for k in range(int(h / step) + 1):
        yy = y + 0.12 + k * step
        rows = rows | g.stroke([(x - 0.5, yy), (x + w + lean + 0.5, yy + 0.2)], 1 / T)
    g._lay(rows & shape, row)
    g._lay(shape.rings(1)[0], mix(row, INK, 0.35))


def paint_land(country: Country, season: str, lawn: RGB) -> tuple[Image.Image, Mask]:
    """The whole sheet without its towns, and where a tree may not stand."""
    g = Ground(0, 0, OW_W, OW_H, seed=7)
    rng = random.Random(99)
    im = Image.new("RGBA", g.im.size, (*lawn, 255))
    # long grass and shade, in soft shapes no louder than the lawn
    for k in range(34):
        x, y, r = rng.uniform(0, OW_W), rng.uniform(0, OW_H), rng.uniform(1.6, 4.6)
        ring = [
            (x + r * 1.5 * math.cos(t) * rng.uniform(0.75, 1.15), y + r * 0.62 * math.sin(t) * rng.uniform(0.75, 1.15))
            for t in (i * math.tau / 9 for i in range(9))
        ]
        g.tint(g.blob(ring), mix(lawn, CREAM[3], 0.5) if k % 2 else hx("#6f8f58"), 38 if k % 2 else 26)
    for x, y, w, h, crop, lean in country.fields:
        _crop(g, x, y, w, h, crop, lean, season)
    im.alpha_composite(g.im)

    # hills, far ones first
    for k, (mid, foot, w, h) in enumerate(country.hills):
        art = ink.hill(round(w * T), round(h * T), lawn, seed=k + 3).image()
        _onto(im, art, round((mid - w / 2) * T), round(foot * T) - art.height)

    wet = Mask(Image.new("L", g.im.size, 0))
    w = Ground(0, 0, OW_W, OW_H, seed=5)
    for width, line in country.rivers:
        wet = wet | w.stroke(curve(line), width)
    for shore in country.lakes:
        wet = wet | w.blob(shore)
    w._lay(wet, WATER[1])
    rim, second, _ = wet.rings(2)
    w._lay(wet - wet.slid(0, 3), WATER[0])
    w._lay(second, mix(WATER[0], WATER[2], 0.4))
    w._lay(rim, hx("#4f6f78"))
    for _ in range(90):
        x, y, long = rng.randrange(w.W), rng.randrange(w.H), rng.choice((4, 6, 9))
        if all(wet.shrunk(4).im.getpixel((min(w.W - 1, x + i), y)) for i in (0, long)):
            w._lay(w.stroke([(x / T, y / T), ((x + long) / T, y / T)], 1 / T), WATER[3])
    im.alpha_composite(w.im)

    # roads are the colour of paper, with an edge; rails are a pen line, ticked
    r = Ground(0, 0, OW_W, OW_H)
    drawn = lines(country)
    ways = Mask(Image.new("L", g.im.size, 0))
    for name in country.roads:
        ways = ways | r.stroke(drawn[name], 6.4 / T)
    streets = {town: r.rect(x - 0.5, y + 8.7, PAD_W + 1, 3.1, 1.3) for town, (x, y) in country.pads.items()}
    for street in streets.values():
        ways = ways | street
    r._lay(ways, ROAD)
    for town, street in streets.items():  # a town's street is paved, just enough to tell with what
        r._lay(street, r._of(country.stone.get(town, "slab")))
        r.tint(street, ROAD, 150)
    r._lay(ways.rings(1)[0], ROAD_EDGE)
    for street in streets.values():
        r.tint(street.moved(0, 3) - ways, hx("#34283a"), 60)
    over = ways.grown(1) & wet  # where one goes over water it has a parapet
    r._lay(over - ways, hx("#cfc5b0"))
    tracks = Mask(Image.new("L", g.im.size, 0))
    for name in country.rails:
        line = drawn[name]
        tracks = tracks | r.stroke(line, 2 / T)
        run = 0.0
        for a, b in zip(line, line[1:], strict=False):
            run += math.dist(a, b)
            if run > 0.36:
                run = 0.0
                tracks = tracks | r.stroke([beside([a, b], -0.26)[0], beside([a, b], 0.26)[0]], 1.4 / T)
    for street in streets.values():  # it stops where the platform would be
        tracks = tracks - street
    r._lay(tracks, SLEEPER)
    im.alpha_composite(r.im)
    return im, wet | ways.grown(3) | tracks.grown(4)


def _onto(im: Image.Image, art: Image.Image, x: int, y: int) -> None:
    """Paste with the edges of the sheet cropping it."""
    left, top = max(0, -x), max(0, -y)
    if left < art.width and top < art.height and x < im.width and y < im.height:
        im.alpha_composite(art, (max(0, x), max(0, y)), (left, top))


def plant(im: Image.Image, country: Country, season: str, keep: Mask, seed: int) -> None:
    """Woods, farms and whatever else stands in open country, back to front,
    clear of the water, the roads and the towns."""
    rng = random.Random(seed)
    taken = keep.im.copy()
    things: list[tuple[int, int, Image.Image]] = []

    def stand(art: Image.Image, x: int, y: int, room: int = 5) -> bool:
        box = (x - art.width // 2 + 1, y - 7, x + art.width // 2 - 1, y + 1)
        if box[0] < -4 or box[2] > im.width + 4 or y > im.height + 6 or y < 14:
            return False
        if taken.crop(box).getbbox():
            return False
        taken.paste(255, (x - room, y - room + 1, x + room, y + 1))
        things.append((y, x, art))
        return True

    for x, y in country.farms:
        stand(ink.farm(int(x) % 2).image(), round(x * T), round(y * T), room=12)
    for x, y in country.chapels:
        stand(ink.chapel().image(), round(x * T), round(y * T), room=8)
    for x, y, reach, n, kinds in country.woods:
        for _ in range(n * 3):
            if n == 0:
                break
            turn, far = rng.random() * math.tau, math.sqrt(rng.random()) * reach
            art = ink.tree(rng.choice(WOODS[kinds]), season, rng.randrange(6)).image()
            n -= stand(art, round((x + far * 1.35 * math.cos(turn)) * T), round((y + far * 0.75 * math.sin(turn)) * T))
    for mid, foot, w, h in country.hills:  # a line of trees along each hill
        for k in range(int(w * 0.9)):
            u = (k + rng.random()) / (w * 0.9) - 0.5
            y = foot - h * (0.86 - 2.6 * u * u) + rng.uniform(0.2, h * 0.45)
            tree = ink.tree(rng.choice(("fir", "round", "fir")), season, rng.randrange(6))
            stand(tree.image(), round((mid + u * w * 0.8) * T), round(y * T), room=4)
    for _ in range(46):  # and one here and there
        tree = ink.tree(rng.choice(("round", "tall", "round")), season, rng.randrange(6))
        stand(tree.image(), rng.randrange(im.width), rng.randrange(20, im.height), room=22)
    for x, y in country.boats:
        things.append((round(y * T), round(x * T), ink.boat().image()))
    for y, x, art in sorted(things, key=lambda t: t[:2]):
        _onto(im, art, x - art.width // 2, y - art.height)
    if country.train:
        name, along = country.train
        line = lines(country)[name]
        x, y = line[int(along * len(line))]
        art = ink.train().image()
        _onto(im, art, round(x * T) - art.width // 2, round(y * T) - art.height + 2)
