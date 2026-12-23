# scripts/mapgen: how the towns are drawn

Builds the Tiled maps of every scenario's towns, their previews and postcards,
the District Atlas, and the tables the game needs to read them. A town is
75x50 tiles of 16 texels, 1200x800, the same space as the landmarks in
`scenarios/<id>/towns/<town>.json`.

Everything in town is drawn at the residents' scale: **16 texels are a meter**,
a person is 28 tall and 14 wide, a door 32, a car 46 long. The art is painted
in Python (`kit/`), in the same hand as the residents
(`frontend/src/game/people/painter.ts`).

## Running it

```
make maps                                          # all of the below, every scenario
python3 -m scripts.mapgen.moderntiles              # the tile sheets, their catalogue, this file's tables
python3 -m scripts.mapgen.build_maps --scenario nj11-2026 --town dover --preview
python3 -m scripts.mapgen.render_preview --scenario nj11-2026 dover --labels --season autumn
python3 scripts/mapgen/render_postcards.py --all
python3 -m scripts.mapgen.overworld --all
python3 scripts/mapgen/export_window_gids.py       # windowGids, stampDefs, seasons .json
python3 scripts/mapgen/export_road_gids.py         # roadGids.json
python3 -m scripts.mapgen.bake --all               # the ground and the roofs of each town as one picture each
python3 scripts/mapgen/validate_registry.py
```

A build prints a line starting with `!` for everything that did not fit where
the layout asked for it, and for every fault `checks.py` finds in the finished
town, and why. The shipped layouts build without one.

## What is where

| File | What it does |
|------|--------------|
| `kit/` | The art. One module to a family (`vehicles`, `trees`, `street` ...), each a list of `Piece`s; `brush.py` is the canvas they paint on. `ids.json` is where each piece lives on the sheet, for good. |
| `moderntiles.py` | The sheets, bound in pages of 256 rows. `township-modern`: rows 0-29 are the first kit, frozen; the kit is painted from row 30 down and runs on into `township-places`. `township-ground` is the painted ground. Autotiles `ASPHALT` `PAVEMENTS` `PATH` `MEADOW` `WATER` `GRASS_DARK`. |
| `painted.py`, `mask.py`, `ground_page.py` | Ground with curves in it: lakes, winding roads, terraces, a diamond. The first paints it through the masks of the second, the third cuts it into tiles. |
| `contact.py` | The catalogue: a picture of each family in `_inspect/kit-*.png`, and the tables below. |
| `tiles.py` | Names for the tiles of the vendored `rpg-tileset`. Only its lawns are still in use. |
| `grade.py`, `seasons.py` | The palette. |
| `canvas.py`, `roads.py` | `MapCanvas`: tiles, autotiles, streets straight and bent, water, collision, anchors, talks. |
| `buildings.py` | Homes and shops: `house` `split_level` `flats` `garage` `shed` `barn` `shop` `strip_mall` `diner`, and `whole` for anything that comes in one piece. |
| `halls.py` | Where people gather and work: `hall` `office` `works` `gym` `firehouse` `church` `temple` `station` `la_finca` `mill_ruin`. |
| `dressing.py` | `place`, and how things are used: `terrace` `platform` `rolling_stock` `lot` `vehicle` `hedge` `fence` `pen` `garden` `signals` `road_sign` `string_lights` `festoon` `poles` ... |
| `terrain.py` | Last passes over a layout: shade, short cuts, the woods round the map. |
| `underfoot.py` | What each tile of ground is to walk on. One list for everybody who asks. |
| `nav.py`, `cover.py` | Where a walker can go, and what would hide somebody's face, worked out as the scene does it. |
| `civics.py`, `spots.py` | The election's furniture; where people stand. |
| `checks.py` | What a finished town must not have in it. |
| `traffic.py`, `tmj.py` | Lanes and stop lines; writing the map. |
| `build_maps.py` | The command, and a plain town for one nobody has laid out. |
| `layouts/<scenario>/<town>.py` | A town's composition. Hyphens become underscores. |
| `render_preview.py`, `render_postcards.py`, `bake.py` | Pictures of the maps. |
| `atlas_land.py`, `atlas_ink.py`, `atlas_towns.py`, `overworld.py` | The District Atlas: its country, its small drawings, its towns, the picture. |
| `export_window_gids.py`, `export_road_gids.py` | What the game is told about tiles. |
| `inspect_tiles.py`, `validate_registry.py` | Looking into the vendored sheet. |

## Composing a town

A stranger should know the town with its name covered: by its plan, its
ground, its silhouette and one building. Dover is brick and rails, Montclair a
hill of terraces, Parsippany a lake and a wide road, Randolph lawns and circles,
Millbrook Village a river with a mill on it, Harlow Crossing a highway. Decide
those four things first; everything after is furniture.

A layout exports `compose(m)`, `EXITS`, `POSTCARD` and, if it paints its ground,
`PAINTED`. The order matters:

1. `m.stone` (`slab`, `brick`, `blue`), `m.reserve` for rails, `m.painted(...)`
   and `m.curves`;
2. streets and walks laid in squares: `m.road_h`, `m.road_v`, `m.asphalt`, `m.pave`;
3. buildings and car parks (`B.`, `H.`, `D.lot`), so pavements stop at their walls;
4. `m.paint_roads()`, then rails and markings (`m.railway`, `m.by_the_kerb`);
5. dressing, lamps, trees, and the talks;
6. `edge_ring(m, EXITS)`, `ground_shade(m)`, `ground_wear(m)`.

`EXITS` names every road that leaves the map, `(side, first row or column,
sign)`, with an empty sign for a carriageway that only brings people in; the
build stops if one is missing. `POSTCARD` is the top-left tile of the 14x9
corner people remember the town by. `m.names["Town Hall"] = (x, y)` moves a
landmark's name if it should not hang over its door, `m.fire` the brazier.

### Talks

`m.talk(landmark, x, y)` says where two people stand to talk: either side of
tile (x, y), 32 texels apart. The story brings its camera to four times life
size there, so this is a film set. The view is some fifteen tiles by ten with
their feet six or seven rows from the top: what matters is the five rows above
their heads. Stand them in front of a lit window, a shop, a tree, a boat; look
at each one close (`docs/design-language.md`), by day and after dark.

The build holds every talk to its place: room for a neighbor at either elbow,
nobody's face behind a lamp, a leaf or an awning, clear of every door, and not
in the only way past. If something is wrong it says what is in the way and
leaves the talk out. Every landmark needs one or two; a landmark without any
gets a pair two rows out from its door, which is a place but not a picture.

The scene looks for places of its own as well (`frontend/src/game/town/scout.ts`):
along the front either side of a door, and near the middle of the landmark's
rectangle where there is none. So a street's rectangle in the town's JSON is the
stretch of its pavement where people stop, not the asphalt.

### Painted ground

Squares cannot draw a lake. A layout can paint any stretch of its ground, or
all of it, with a `Ground` (`painted.py`):

```python
SHORE = [(-4, -4), (30, -4), (24, 7), (12, 10), (0, 10)]
ROUTE = curve([(-1, 23.5), (30, 23), (58, 21.5), (76, 21.5)])

def _ground() -> Ground:
    g = Ground(0, 0, 75, 50)                       # tiles of the map
    g.water(g.blob(SHORE) - g.oval(8, 7, 2.6, 1.4))
    road = g.stroke(ROUTE, 3)
    g.pavement(g.stroke(ROUTE, 7), "slab")
    g.asphalt(road)
    g.dashes(ROUTE)
    g.zebra(28, road)
    return g

PAINTED = {"ground": _ground}
```

Shapes (`stroke` `oval` `rect` `area` `blob`) join, cut and overlap with `|`
`-` `&`. Materials: `asphalt` `pavement` `path` `clay` `water` `pool` `surface`
`terrace` (a fieldstone wall below higher ground) `steps` `foam`. Lines:
`dashes` `zebra` `chalk` `edge_lines` `patched` `cracks` `pothole`. Lawns:
`mown` `tint`. Coordinates are tiles of the map, so the same `ROUTE` paints the
road and carries the cars: list it in `m.curves` as `Curve("route", ROUTE,
crossings=(28,))`, with `oneway="w"` for half of a dual carriageway.

Materials repeat every few tiles and meet the laid ones without a seam, so a
wide road costs no more tiles than its edges, and `m.pave` or `m.path` may run
into painted ground. `m.painted("ground")` puts it down: its asphalt is street
where a lane runs and car park elsewhere, its stone is pavement, and nobody
enters its water or its walls. Streets reach the edge of the map on whole tiles.

The scene lays the outermost tiles over and over to carry the land on past the
map. So whatever leaves the map leaves it at a right angle, straight for a tile
or two (three points of a `curve` in line), and the four corners are lawn. The
build says where that is not so.

### Buildings

In `buildings.py` (`B.`) and `halls.py` (`H.`). `x, y` is the top-left tile,
`w, h` the footprint with its roof; the door faces south and the row below it is the doorstep. `landmark=` ties a front to
the scenario's landmark, so residents come to its door; leave it out for a
neighbor's house. Chimneys, cupolas and steeples rise past `y`.

| Recipe | Footprint | Worth knowing |
|--------|-----------|---------------|
| `house(m, x, y, w, h, walls, roof=, door=, up=, low=, attic=, stack=, door_side=, gabled=, porched=)` | 6-8 by 6-8; 3-5 wide in a terrace; `h` 5 for one storey | four rows of wall, the rest is roof. `up` and `low` are window kinds, `attic` counts dormers and `gabled` turns a gable to the street (both need `h` 7), `stack` is the chimney's end, `door_side` `l` `m` `r` |
| `split_level(m, x, y, walls, low, roof=, door=, mirror=)` | 11x6 | bedrooms over a garage, the front room beside them |
| `flats(m, x, y, w, floors, walls, escape=, tank=)` | 5 or more by `2 * floors + 2` | a walk-up with a stoop, iron stairs, a water tank |
| `shop(m, x, y, w, h, trade, walls=, top=, sign=, roof=, door_side=)` | 3 or more by 6; 5 for a single storey under shingles; 7 or more shows its roof; `floors=2` two rows more | the trade decides the woodwork, the goods, the picture and the awning: `bakery` `cafe` `bookshop` `barber` `pharmacy` `hardware` `restaurant` `grocer` `laundry` `pizza` `bank` `florist` `tailor` `feed` `office` `post` `gallery` `boutique` |
| `strip_mall(m, x, y, ((trade, width), ...))` | as wide as its shops by 5 | one flat roof, a board to each shop |
| `hall(m, x, y, w, h, walls, roof=, windows=, door=, portico=, cupola=, clock=, canopy=, banners=)` | 6 or more by 6 or more | town halls, schools, libraries, museums, stations, flats. A `portico` wants `w` 8 |
| `office(m, x, y, w, h)` | 5 or more by 5 or more | glass storeys of two rows |
| `works(m, x, y, w, h, stack=, bay=, teeth=)` | 7 or more by 6 or more | steel windows, a loading bay, a smokestack; `teeth` for a north-light roof |
| `gym(m, x, y, w, h)` | 6 or more by 7 or more | the blank box beside a school |
| `firehouse(m, x, y)` | 8x7 | two bays, each its own front |
| `church(m, x, y, w, h, material, tower=)` | 6 or more by 6 or more | its steeple is 11 rows tall and rises past `y`; keep streets out from under it |
| `temple(m, x, y)` / `station(m, x, y, name=)` / `la_finca(m, x, y)` | 8x10 / 10x9 / 9x7 | whole drawings. `name="depot"` is the smaller town's station |
| `whole(m, name, x, y, roof_rows=, solid_from=)` | the piece's own | any building drawn in one piece: `bandshell` `boathouse` `wheelhouse` `silo` `hose_tower` ... Call `m.front` if a landmark has its door there |
| `diner(m, x, y, w, 6, door_at=)` | 5 or more by 6 | |
| `garage(m, x, y, h)` / `shed(m, x, y)` / `barn(m, x, y)` / `mill_ruin(m, x, y)` | 3x3 / 2x3 / 6x6 / 10x6 | a car end on fits a garage's drive with its roof against the door |

Wall materials: `cream` `white` `sage` `blue` `butter` `clay` (boards), `brick`
`tan` `ashlar` `plaster` `timber`. Roofs: `slate` `umber` `rust` `moss`.
Cornices (`top=`): `cream` `copper` `brown`. House doors: `red` `green` `blue`
`black` `oak`. Windows: `sash` `box`, `shutter` on boards and plaster, `arch`
and `steel` on masonry.

### Things

`place(m, name, x, y, landmark="")` puts any piece of the kit with its
**top-left tile** on (x, y): the drawing, what walkers bump into, its seats
(people sent to `landmark` will use them) and an anchor for the scene. If it
does not fit, nothing is drawn and the build says why. The rows a piece's
footing is in need open ground; the rows above may lean over a wall or a
street. Trees go down with `m.tree(x, y, kind)`, where (x, y) is the tile the
trunk stands in, and lamps with `m.lamp(x, y)`.

Seats are exact. `bench` faces the viewer, so put it on the north side of
whatever people should look at, or use `bench_back` for the south side. Leave
the row in front of a bench or a stall free: that is where the feet go.

`terrace(m, x, y, w, h, [(0, 0), ...], landmark)` lays a floor and a café table
(3x3 with its umbrella) at each offset. `lot(m, x, y, w, h, way)` marks out a
car park: `"ns"` spaces are 2x3 with a two-tile aisle between rows, `"ew"` ones
3x2. `pen(m, kind, x, y, w, h, gates=[...])` fences a rectangle and leaves the
gate cells open. `m.panel(layer, name, x, y, w, h)` stretches a 3x3 set
(`deck` `platform` `pavers` `soil` `ballast` on `ground-detail`; `wheat`
`chalk` `bridge` on `deco-below`). `rolling_stock(m, y, [(name, x), ...])` stands
cars on the track whose first row is `y`. A `coach` is part of a train: the
game runs it out over the nearer edge of the map and back
(`frontend/src/game/town/Railroad.ts`), so stand it at a platform and leave the
way out clear. `place(..., anywhere=True)` is for what stands where nobody
walks: a boat, a rock in a river.

## The kit

Pictures of all of it are in `_inspect/kit-*.png`, with a gray figure the size
of a resident beside each row. In the tables, *Blocks* is what a walker cannot
enter, width x height at its offset from the top-left corner, in texels; an
empty cell means people walk straight over or past it. *Seats* are where feet
go, with the role and the way they face.

### Vehicles

`vehicle(m, kind, x, y, facing, colour)`, or `lot`. `_h` is seen from its right
side, heading east (mirror it for west); `_v` faces the viewer, `_n` drives
away. Headlamps, tail lamps and cabin windows are colors of their own, listed
in `stampDefs.lit` with what they become after dark.

<!-- kit:vehicles -->
| Piece | Tiles | It | Blocks | Seats | Use |
|---|---|---|---|---|---|
| `car_{red,blue,white,silver,green}_h` | 3x2 | stands | 46x19 at 1, 11 |  | a saloon |
| `car_{red,blue,white,silver,green}_{v,n}` | 2x3 | stands | 28x26 at 2, 20 |  | a saloon |
| `hatch_{red,blue,white,silver,green}_h` | 3x2 | stands | 41x19 at 3, 11 |  | a small hatchback |
| `hatch_{red,blue,white,silver,green}_v` | 2x3 | stands | 28x25 at 2, 21 |  | a small hatchback |
| `hatch_{red,blue,white,silver,green}_n` | 2x3 | stands | 28x26 at 2, 20 |  | a small hatchback |
| `pickup_{red,green,silver}_h` | 3x2 | stands | 47x19 at 0, 11 |  | a pickup with planks in the bed |
| `pickup_{red,green,silver}_{v,n}` | 2x3 | stands | 28x28 at 2, 18 |  | a pickup with planks in the bed |
| `van_{white,blue}_h` | 3x2 | stands | 47x23 at 0, 7 |  | a florist's van |
| `van_{white,blue}_v` | 2x3 | stands | 28x29 at 2, 17 |  | a florist's van |
| `van_{white,blue}_n` | 2x3 | stands | 28x28 at 2, 18 |  | a florist's van |
| `bus_h` | 7x3 | stands | 111x34 at 0, 12 |  | the town bus |
| `bus_v` | 2x5 | stands | 32x60 at 0, 18 |  | the town bus |
| `bus_n` | 2x5 | stands | 30x60 at 1, 18 |  | the town bus |
| `schoolbus_h` | 6x3 | stands | 96x31 at 0, 15 |  | the school bus |
| `schoolbus_v` | 2x5 | stands | 32x60 at 0, 18 |  | the school bus |
| `schoolbus_n` | 2x5 | stands | 30x60 at 1, 18 |  | the school bus |
<!-- /kit -->

### Trees

Planted by the foot: `m.tree(x, y, kind)`. The scene sways them. One or two
grand old ones to a town, `cherry` one or two to a view, `linden` in a row on a
pavement.

<!-- kit:trees -->
| Piece | Tiles | It | Blocks | Seats | Use |
|---|---|---|---|---|---|
| `maple` | 3x4 | tree | 10x7 at 19, 55 |  | street tree, amber in autumn |
| `linden` | 2x4 | tree | 10x7 at 11, 55 |  | narrow street tree for a tight pavement or an avenue |
| `birch` | 3x4 | tree | 16x7 at 15, 55 |  | two pale stems, gold in autumn; water's edge, parks |
| `cherry` | 4x4 | tree | 10x7 at 27, 55 |  | wide and low, pink in spring; one or two in a view |
| `dogwood` | 3x3 | tree | 8x7 at 20, 39 |  | small ornamental in layers, white in spring; front gardens |
| `sapling` | 2x3 | tree | 10x7 at 13, 39 |  | staked young tree for new streets |
| `oak` | 6x6 | tree | 20x7 at 38, 87 |  | a grand old tree; one to a park or green |
| `elm` | 6x6 | tree | 16x7 at 40, 87 |  | a grand old tree with arching limbs; one to a park or green |
| `willow` | 5x5 | tree | 16x7 at 32, 71 |  | beside water |
| `spruce` | 3x5 | tree | 8x7 at 20, 71 |  | tall conifer; woods, behind houses |
| `spruce_small` | 2x3 | tree | 8x7 at 12, 39 |  | young conifer; woods, garden corners |
| `cypress` | 1x3 | tree | 4x7 at 6, 39 |  | clipped column, either side of a door |
| `apple_a` | 3x3 | tree | 10x7 at 19, 39 |  | orchard tree |
| `apple_b` | 3x3 | tree | 10x7 at 19, 39 |  | orchard tree, another shape |
<!-- /kit -->

### Plants

Hedges and fences are laid by `hedge` and `fence`, which choose the pieces.

<!-- kit:plants -->
| Piece | Tiles | It | Blocks | Seats | Use |
|---|---|---|---|---|---|
| `shrub` | 2x1 | stands | 28x9 at 2, 7 |  | low mound; against walls, corners of a lawn |
| `shrub_small` | 1x1 | stands | 12x8 at 2, 7 |  | the same, one tile |
| `boxwood` | 1x1 | stands | 12x8 at 2, 7 |  | clipped ball; pairs, formal gardens |
| `azalea` | 2x1 | stands | 28x8 at 2, 8 |  | flowering shrub, pink in spring, blue in summer |
| `forsythia` | 2x2 | stands | 30x14 at 1, 16 |  | yellow fountain in spring; one to a garden |
| `yew` | 1x2 | stands | 12x15 at 2, 15 |  | clipped cone, shoulder high |
| `grasses` | 1x1 | stands | 13x8 at 2, 7 |  | tuft of tall grass; verges, water |
| `fern` | 1x1 | stands |  |  | shade under trees |
| `reeds` | 1x2 | stands |  |  | cattails at the water's edge |
| `flowers_{a,b,c}` | 1x1 | lies flat |  |  | a handful of flowers in the grass |
| `flowerbed_2` | 2x1 | stands | 30x8 at 1, 7 |  | bedding with a stone lip |
| `flowerbed_3` | 3x1 | stands | 46x8 at 1, 7 |  | bedding with a stone lip, longer |
| `pot_a` | 1x1 | stands | 13x8 at 2, 8 |  | geraniums; steps, shop doors |
| `pot_b` | 1x1 | stands | 13x8 at 2, 8 |  | geraniums, another plant |
| `trough` | 2x1 | stands | 28x8 at 2, 7 |  | timber planter on a pavement |
| `urn` | 1x2 | stands | 12x10 at 2, 20 |  | stone urn in flower; civic steps, gateposts |
| `bed_{lettuce,carrots,squash}` | 2x1 | stands | 30x8 at 1, 7 |  | raised bed; kitchen gardens |
| `bed_tomatoes` | 2x2 | stands | 30x8 at 1, 23 |  | raised bed; kitchen gardens |
| `bed_corn` | 2x2 | stands | 30x12 at 1, 19 |  | raised bed; kitchen gardens |
| `crop_{lettuce,carrots,tomatoes,squash,corn}` | 1x1 | lies flat |  |  | a row in open ground; tile it over ``soil`` |
| `beanpoles` | 2x2 | stands | 25x15 at 5, 16 |  | canes and beans; kitchen gardens |
| `hedge_{h,v}`, `hedge_end_{w,e,n,s}`, `hedge_corner_{nw,ne,sw,se}` | 1x1 | stands | 16x16 at 0, 0 |  | clipped hedge, waist high |
<!-- /kit -->

### Street furniture

`signal` and `signal_green` carry the lamps in their top tile; the scene swaps
that tile. Use `signals(m, x0, y0, x1, y1)` with the junction's asphalt.

<!-- kit:street -->
| Piece | Tiles | It | Blocks | Seats | Use |
|---|---|---|---|---|---|
| `bench` | 2x1 | stands | 28x8 at 2, 5 | bench 8, 17 down, bench 24, 17 down | seat for two facing the viewer |
| `bench_back` | 2x1 | stands | 28x9 at 2, 4 |  | the bench from behind, for looking over water or tracks |
| `picnic_table` | 3x2 | stands | 40x16 at 4, 8 | table 16, 30 up, table 32, 30 up | a long table; parks, the clearing |
| `cafe_table` | 3x2 | stands | 14x11 at 17, 16 | table 9, 30 right, table 39, 30 left | table for two; people sit either side |
| `cafe_parasol_{red,green,gold}` | 3x3 | stands | 14x11 at 17, 32 | table 9, 46 right, table 39, 46 left | the same under an umbrella |
| `mailbox` | 1x2 | stands | 10x11 at 3, 20 |  | the post office's box, on a corner |
| `letterbox` | 1x2 | stands | 4x6 at 6, 25 |  | a house's letterbox, at the end of a walk |
| `hydrant` | 1x1 | stands | 8x8 at 4, 7 |  | kerbside |
| `bin` | 1x1 | stands | 10x8 at 3, 7 |  | litter bin |
| `bin_recycle` | 1x1 | stands | 10x8 at 3, 7 |  | recycling, beside the litter bin |
| `newsbox` | 1x1 | stands | 10x8 at 3, 7 |  | newspaper box; stations, diners, corners |
| `newsbox_green` | 1x1 | stands | 10x8 at 3, 7 |  | newspaper box, the other paper |
| `bollard` | 1x1 | stands | 4x8 at 6, 7 |  | keeps cars off a pavement; every second tile |
| `bike_{red,green}` | 2x1 | stands | 23x8 at 4, 7 |  | parked bicycle |
| `bike_rack` | 2x1 | stands | 24x8 at 4, 7 |  | hoops outside a school, a library, a station |
| `bus_stop` | 1x3 | stands | 4x6 at 6, 41 |  | pole, flag and timetable; the kerb end of a stop |
| `shelter` | 4x3 | stands | 58x16 at 3, 27 | bench 16, 47 down, bench 32, 47 down | bus shelter with a bench inside |
| `stop_sign` | 1x3 | stands | 4x6 at 6, 41 |  | at a junction without lights |
| `street_blade` | 1x3 | stands | 4x6 at 6, 41 |  | two street names, crossed; corners |
| `signal` | 1x3 | stands | 4x6 at 6, 41 |  | traffic light, red; the head is the top tile |
| `signal_green` | 1x3 | stands | 4x6 at 6, 41 |  | traffic light, green |
| `direction_sign` | 2x3 | stands | 22x5 at 5, 40 |  | where a road leaves town |
| `utility_pole` | 2x6 | stands | 4x6 at 14, 87 |  | verges and back lanes, far apart |
| `street_clock` | 2x4 | stands | 9x6 at 11, 55 |  | the town clock; one to a main street or a station |
| `flagpole` | 2x6 | stands | 8x6 at 3, 87 |  | town hall, school, station, fire house |
<!-- /kit -->

### Markets, porches, gardens

<!-- kit:yard -->
| Piece | Tiles | It | Blocks | Seats | Use |
|---|---|---|---|---|---|
| `stall_{red,green,gold}` | 3x3 | stands | 42x26 at 3, 18 | stall 14, 52 up, stall 34, 52 up | market stall; customers stand at the counter |
| `crate` | 1x1 | stands | 12x8 at 2, 7 |  | empty crate, knee high |
| `crate_{apples,greens,bread}` | 1x1 | stands | 12x8 at 2, 7 |  | a full crate; stalls, shop doors, the orchard |
| `crates` | 2x2 | stands | 26x11 at 3, 20 |  | three crates, stacked |
| `barrel` | 1x1 | stands | 10x8 at 3, 7 |  | oak cask, waist high |
| `sacks` | 2x1 | stands | 23x8 at 4, 8 |  | two feed sacks |
| `basket` | 1x1 | stands | 10x8 at 3, 7 |  | a basket of apples |
| `cider_stand` | 2x2 | stands | 30x14 at 1, 15 | stall 16, 36 up | a keg on a trestle |
| `jam_table` | 2x2 | stands | 30x15 at 1, 13 | stall 16, 36 up | jars on a checked cloth |
| `rocker` | 1x2 | stands | 14x11 at 1, 19 |  | porch rocking chair |
| `doormat` | 1x1 | lies flat |  |  | in front of a house door |
| `boots` | 1x1 | stands |  |  | by a back door |
| `firewood` | 2x1 | stands | 26x8 at 3, 7 |  | against a house or shed wall |
| `grill` | 1x2 | stands | 12x13 at 2, 17 |  | back gardens, the firehouse |
| `pumpkins` | 2x1 | stands | 27x8 at 2, 7 |  | autumn doorsteps, farm stands |
| `laundry` | 4x2 | stands | 60x7 at 2, 22 |  | a washing line across a back garden |
| `wheelbarrow` | 2x1 | stands | 25x8 at 4, 8 |  | gardens and farms |
| `canoe_{red,green}` | 3x1 | stands | 46x8 at 1, 7 |  | pulled up by the water |
| `rowboat` | 3x2 | stands |  |  | afloat, beside a dock |
<!-- /kit -->

### Squares, churchyards, rocks

The runtime pins headlines on the cork of `notice_board`; place it with
`noticeboard(m, x, y, landmark)`.

<!-- kit:square -->
| Piece | Tiles | It | Blocks | Seats | Use |
|---|---|---|---|---|---|
| `fountain` | 4x3 | stands | 58x21 at 3, 24 | bench 20, 49 down, bench 44, 49 down | middle of a square or a museum forecourt |
| `statue` | 2x3 | stands | 22x16 at 5, 30 |  | bronze on a plinth; greens and forecourts |
| `notice_board` | 2x2 | stands | 28x13 at 2, 16 |  | the town's news; headlines are pinned at runtime |
| `well` | 2x3 | stands | 30x15 at 1, 31 |  | old greens |
| `headstone_a` | 1x1 | stands | 8x8 at 4, 7 |  | churchyards; rows of mixed shapes |
| `headstone_{b,c}` | 1x1 | stands | 10x8 at 3, 7 |  | churchyards; rows of mixed shapes |
| `sculpture_ring` | 2x3 | stands | 22x9 at 5, 37 |  | painted steel; museum lawns |
| `sculpture_stones` | 2x3 | stands | 20x11 at 6, 35 |  | balanced boulders; museum lawns |
| `rock_small` | 1x1 | stands | 12x8 at 2, 7 |  | scatter at the edge of grass and water |
| `rock` | 2x1 | stands | 25x8 at 3, 8 |  | scatter at the edge of grass and water |
| `boulder` | 2x2 | stands | 26x15 at 3, 16 |  | one on its own |
| `stump` | 1x1 | stands | 10x8 at 3, 6 |  | woods, clearings |
| `log` | 3x1 | stands | 40x8 at 3, 6 |  | woods, clearings; a seat for three children |
<!-- /kit -->

### Fences

<!-- kit:fences -->
| Piece | Tiles | It | Blocks | Seats | Use |
|---|---|---|---|---|---|
| `fence_picket_h` | 1x1 | stands | 16x7 at 0, 7 |  | white pickets, chest high; front gardens |
| `fence_picket_v` | 1x1 | stands | 4x16 at 6, 0 |  | white pickets, chest high; front gardens |
| `fence_picket_end_w` | 1x1 | stands | 10x7 at 6, 7 |  | white pickets, chest high; front gardens |
| `fence_picket_end_e` | 1x1 | stands | 10x7 at 0, 7 |  | white pickets, chest high; front gardens |
| `fence_picket_end_n` | 1x1 | stands | 4x9 at 6, 7 |  | white pickets, chest high; front gardens |
| `fence_picket_end_s` | 1x1 | stands | 4x14 at 6, 0 |  | white pickets, chest high; front gardens |
| `fence_picket_corner_nw` | 1x1 | stands | 10x9 at 6, 7 |  | white pickets, chest high; front gardens |
| `fence_picket_corner_ne` | 1x1 | stands | 10x9 at 0, 7 |  | white pickets, chest high; front gardens |
| `fence_picket_corner_sw` | 1x1 | stands | 10x14 at 6, 0 |  | white pickets, chest high; front gardens |
| `fence_picket_corner_se` | 1x1 | stands | 10x14 at 0, 0 |  | white pickets, chest high; front gardens |
| `fence_rail_h` | 1x1 | stands | 16x7 at 0, 7 |  | split rails; paddocks, fields, yards |
| `fence_rail_v` | 1x1 | stands | 4x16 at 6, 0 |  | split rails; paddocks, fields, yards |
| `fence_rail_end_w` | 1x1 | stands | 10x7 at 6, 7 |  | split rails; paddocks, fields, yards |
| `fence_rail_end_e` | 1x1 | stands | 10x7 at 0, 7 |  | split rails; paddocks, fields, yards |
| `fence_rail_end_n` | 1x1 | stands | 4x9 at 6, 7 |  | split rails; paddocks, fields, yards |
| `fence_rail_end_s` | 1x1 | stands | 4x14 at 6, 0 |  | split rails; paddocks, fields, yards |
| `fence_rail_corner_nw` | 1x1 | stands | 10x9 at 6, 7 |  | split rails; paddocks, fields, yards |
| `fence_rail_corner_ne` | 1x1 | stands | 10x9 at 0, 7 |  | split rails; paddocks, fields, yards |
| `fence_rail_corner_sw` | 1x1 | stands | 10x14 at 6, 0 |  | split rails; paddocks, fields, yards |
| `fence_rail_corner_se` | 1x1 | stands | 10x14 at 0, 0 |  | split rails; paddocks, fields, yards |
| `fence_iron_h` | 1x1 | stands | 16x7 at 0, 7 |  | iron railings; churchyards, museums, embankments |
| `fence_iron_v` | 1x1 | stands | 4x16 at 6, 0 |  | iron railings; churchyards, museums, embankments |
| `fence_iron_end_w` | 1x1 | stands | 10x7 at 6, 7 |  | iron railings; churchyards, museums, embankments |
| `fence_iron_end_e` | 1x1 | stands | 10x7 at 0, 7 |  | iron railings; churchyards, museums, embankments |
| `fence_iron_end_n` | 1x1 | stands | 4x9 at 6, 7 |  | iron railings; churchyards, museums, embankments |
| `fence_iron_end_s` | 1x1 | stands | 4x14 at 6, 0 |  | iron railings; churchyards, museums, embankments |
| `fence_iron_corner_nw` | 1x1 | stands | 10x9 at 6, 7 |  | iron railings; churchyards, museums, embankments |
| `fence_iron_corner_ne` | 1x1 | stands | 10x9 at 0, 7 |  | iron railings; churchyards, museums, embankments |
| `fence_iron_corner_sw` | 1x1 | stands | 10x14 at 6, 0 |  | iron railings; churchyards, museums, embankments |
| `fence_iron_corner_se` | 1x1 | stands | 10x14 at 0, 0 |  | iron railings; churchyards, museums, embankments |
| `fence_link_h` | 1x1 | stands | 16x7 at 0, 7 |  | chain link on steel posts; a plant, a court, the railway's edge |
| `fence_link_v` | 1x1 | stands | 4x16 at 6, 0 |  | chain link on steel posts; a plant, a court, the railway's edge |
| `fence_link_end_w` | 1x1 | stands | 10x7 at 6, 7 |  | chain link on steel posts; a plant, a court, the railway's edge |
| `fence_link_end_e` | 1x1 | stands | 10x7 at 0, 7 |  | chain link on steel posts; a plant, a court, the railway's edge |
| `fence_link_end_n` | 1x1 | stands | 4x9 at 6, 7 |  | chain link on steel posts; a plant, a court, the railway's edge |
| `fence_link_end_s` | 1x1 | stands | 4x14 at 6, 0 |  | chain link on steel posts; a plant, a court, the railway's edge |
| `fence_link_corner_nw` | 1x1 | stands | 10x9 at 6, 7 |  | chain link on steel posts; a plant, a court, the railway's edge |
| `fence_link_corner_ne` | 1x1 | stands | 10x9 at 0, 7 |  | chain link on steel posts; a plant, a court, the railway's edge |
| `fence_link_corner_sw` | 1x1 | stands | 10x14 at 6, 0 |  | chain link on steel posts; a plant, a court, the railway's edge |
| `fence_link_corner_se` | 1x1 | stands | 10x14 at 0, 0 |  | chain link on steel posts; a plant, a court, the railway's edge |
| `fence_stone_h` | 1x1 | stands | 16x7 at 0, 7 |  | a dry field wall, knee to waist; lanes and orchards |
| `fence_stone_v` | 1x1 | stands | 4x16 at 6, 0 |  | a dry field wall, knee to waist; lanes and orchards |
| `fence_stone_end_w` | 1x1 | stands | 10x7 at 6, 7 |  | a dry field wall, knee to waist; lanes and orchards |
| `fence_stone_end_e` | 1x1 | stands | 10x7 at 0, 7 |  | a dry field wall, knee to waist; lanes and orchards |
| `fence_stone_end_n` | 1x1 | stands | 4x9 at 6, 7 |  | a dry field wall, knee to waist; lanes and orchards |
| `fence_stone_end_s` | 1x1 | stands | 4x14 at 6, 0 |  | a dry field wall, knee to waist; lanes and orchards |
| `fence_stone_corner_nw` | 1x1 | stands | 10x9 at 6, 7 |  | a dry field wall, knee to waist; lanes and orchards |
| `fence_stone_corner_ne` | 1x1 | stands | 10x9 at 0, 7 |  | a dry field wall, knee to waist; lanes and orchards |
| `fence_stone_corner_sw` | 1x1 | stands | 10x14 at 6, 0 |  | a dry field wall, knee to waist; lanes and orchards |
| `fence_stone_corner_se` | 1x1 | stands | 10x14 at 0, 0 |  | a dry field wall, knee to waist; lanes and orchards |
<!-- /kit -->

### Walls, windows, doors

`wall_*` are 3x3 sets. A window is painted into its wall: `hi` for the two rows
under the eaves, `lo` for the two that stand on the ground. House doors hang on
any wall.

<!-- kit:walls -->
| Piece | Tiles | It | Blocks | Seats | Use |
|---|---|---|---|---|---|
| `wall_{cream,white,sage,blue,butter,clay,brick,tan,plaster,ashlar,timber}` | 3x3 | wall |  |  | a wall: rows top, mid, base; columns left, middle, right |
| `win_sash_{cream,white,sage,blue,butter,clay,brick,tan,plaster,ashlar,timber}_hi` | 1x2 | wall |  |  | sash window; upstairs |
| `win_sash_{cream,white,sage,blue,butter,clay,brick,tan,plaster,ashlar,timber}_lo` | 1x2 | wall |  |  | sash window; on the ground floor |
| `win_shutter_{cream,white,sage,blue,butter,clay,plaster}_hi` | 2x2 | wall |  |  | sash with shutters; upstairs |
| `win_shutter_{cream,white,sage,blue,butter,clay,plaster}_lo` | 2x2 | wall |  |  | sash with shutters; on the ground floor |
| `win_box_{cream,white,sage,blue,butter,clay,brick,tan,plaster,timber}_hi` | 1x2 | wall |  |  | sash with a window box; upstairs |
| `win_box_{cream,white,sage,blue,butter,clay,brick,tan,plaster,timber}_lo` | 1x2 | wall |  |  | sash with a window box; on the ground floor |
| `win_arch_{brick,tan,plaster,ashlar}_hi` | 1x2 | wall |  |  | round-headed window; civic and old commercial fronts; upstairs |
| `win_arch_{brick,tan,plaster,ashlar}_lo` | 1x2 | wall |  |  | round-headed window; civic and old commercial fronts; on the ground floor |
| `win_steel_{brick,tan,ashlar}_hi` | 2x2 | wall |  |  | factory window; upstairs |
| `win_steel_{brick,tan,ashlar}_lo` | 2x2 | wall |  |  | factory window; on the ground floor |
| `door_{red,green,blue,black,oak}` | 2x2 | hangs on a wall |  |  | house door with a fanlight |
| `door_double_{oak,green,blue,black}` | 2x2 | wall |  |  | civic double doors in a stone surround; part of the wall, so a portico can hang over them |
| `garage_door` | 3x2 | wall |  |  | a garage's whole front, one car wide |
| `bay_door_{red,green}` | 3x3 | hangs on a wall |  |  | firehouse bay or loading bay |
| `number_plate` | 1x1 | hangs on a wall |  |  | beside a house door |
| `lantern` | 1x1 | hangs on a wall |  |  | beside any door |
| `ivy` | 1x2 | hangs on a wall |  |  | old brick, two tiles tall, foot at the ground |
| `ac_unit` | 1x1 | hangs on a wall |  |  | under an upstairs window |
| `barber_pole` | 1x2 | hangs on a wall |  |  | beside a barber's door, two tiles tall |
<!-- /kit -->

### Roofs

<!-- kit:roofs -->
| Piece | Tiles | It | Blocks | Seats | Use |
|---|---|---|---|---|---|
| `roof_{slate,umber,rust,moss}` | 3x3 | roof |  |  | shingles: rows ridge, slope, eave; columns left, middle, right |
| `chimney_{slate,umber,rust,moss}` | 1x2 | roof |  |  | brick stack; its lower tile replaces a middle ridge tile |
| `dormer_{slate,umber,rust,moss}_slope` | 2x2 | roof |  |  | attic window, over a slope row and another |
| `dormer_{slate,umber,rust,moss}_eave` | 2x2 | roof |  |  | attic window, over a slope row and the eave |
| `skylight_{slate,umber,rust,moss}` | 1x1 | roof |  |  | a window in a slope |
| `flat_roof` | 3x2 | roof |  |  | tar and gravel behind a parapet: rows back, field; columns left, middle, right |
| `cornice_{cream,copper,brown}` | 3x1 | wall |  |  | front of a flat roof: left, middle, right |
| `rooftop_{unit,vent,hatch,pots}` | 1x1 | roof |  |  | on a flat roof, in place of a field tile |
| `smokestack` | 2x7 | roof |  |  | mill chimney; its foot sits on a roof or the ground |
<!-- /kit -->

### Shop fronts

Every trade is a picture, never a word.

<!-- kit:shops -->
| Piece | Tiles | It | Blocks | Seats | Use |
|---|---|---|---|---|---|
| `front_coal_{blinds,chair,pictures,sacks,tools}`, `front_cream_{bread,plants}`, `front_navy_{blinds,books,washers}`, `front_pine_{bottles,cakes,produce}`, `front_saffron_silks`, `front_wine_{curtain,dress}` | 2x2 | wall |  |  | shop window, the woodwork and the goods in its name |
| `front_{pine,navy,wine,cream,coal,saffron}_door` | 2x2 | wall |  |  | shop door |
| `front_{pine,navy,wine,cream,coal,saffron}_pier` | 1x2 | wall |  |  | pilaster, for the odd tile of a front |
| `front_{pine,navy,wine,cream,coal,saffron}_band` | 3x1 | wall |  |  | the band over a front: left, middle, right |
| `awning_{candy,club,plain,band,bistro}` | 3x1 | hangs on a wall |  |  | awning over the band: left, middle, right |
| `sign_{cup,loaf,book,scissors,mortar,wrench,fork,basket,hanger,slice,bank,flower,train,wheat,letter,key,apple,frame,leaf}` | 1x1 | hangs on a wall |  |  | a picture on a hanging board |
| `board_{cup,loaf,book,scissors,mortar,wrench,fork,basket,hanger,slice,bank,flower,train,wheat,letter,key,apple,frame,leaf}` | 3x1 | hangs on a wall |  |  | a picture on a long board, over the band |
| `post_{book,train,apple,leaf,letter,key,fork,bank}` | 2x2 | stands | 24x5 at 4, 24 |  | a picture on a standing board; lawns and forecourts |
| `chalkboard_{cup,loaf,fork,slice,basket}` | 1x1 | stands | 10x9 at 3, 7 |  | a picture in chalk; outside a shop's door |
<!-- /kit -->

### Ground

`path`, `meadow` and `water` are autotiles (`m.path`, `m.meadow`, `m.water`);
the `shade_*` strips are laid by `terrain.wall_shade`.

<!-- kit:ground -->
| Piece | Tiles | It | Blocks | Seats | Use |
|---|---|---|---|---|---|
| `deck` | 3x3 | lies flat |  |  | timber deck: a 3x3 set with a rim and a face to the south; docks, porches, stages |
| `platform` | 3x3 | lies flat |  |  | station platform: a 3x3 set, the tactile strip to the south |
| `pavers` | 3x3 | lies flat |  |  | clay pavers with a stone border: a 3x3 set; squares and terraces |
| `path` | 4x3 | lies flat |  |  | earth and gravel: a 4x3 autotile sheet with soft edges |
| `path_thin` | 4x2 | lies flat |  |  | the same where it is one tile wide |
| `meadow` | 4x3 | lies flat |  |  | long grass: a 4x3 autotile sheet with soft edges |
| `water` | 4x4 | lies flat |  |  | river and lake, with its banks: a 4x4 autotile sheet |
| `steps` | 2x1 | lies flat |  |  | two stone steps, below a door |
| `shade_south`, `shade_south_start`, `shade_{corner,east}`, `shade_east_start` | 1x1 | lies flat |  |  | shade at the foot of a wall |
<!-- /kit -->

### Fields, pitches, playgrounds

<!-- kit:fields -->
| Piece | Tiles | It | Blocks | Seats | Use |
|---|---|---|---|---|---|
| `soil` | 3x3 | lies flat |  |  | ploughed ground: a 3x3 set |
| `wheat` | 3x3 | lies flat |  |  | a field of wheat, knee high: a 3x3 set; green in spring, gold in summer |
| `chalk` | 3x3 | lies flat |  |  | a pitch's touchlines: a 3x3 set, open inside |
| `chalk_half` | 1x1 | lies flat |  |  | the halfway line, one tile |
| `base` | 1x1 | lies flat |  |  | a base on a diamond |
| `swings` | 3x3 | stands | 40x17 at 4, 26 |  | playground |
| `slide` | 3x3 | stands | 41x17 at 4, 26 |  | playground |
| `goal` | 3x2 | stands | 42x11 at 3, 18 |  | small-sided football goal |
| `backstop` | 4x3 | stands | 60x12 at 2, 32 |  | chain link behind home plate |
| `bleachers` | 4x2 | stands | 58x23 at 3, 6 | bench 16, 32 down, bench 33, 32 down, bench 50, 32 down | beside a pitch |
| `hay_round` | 2x2 | stands | 25x13 at 3, 17 |  | round bale; fields |
| `hay_bales` | 2x2 | stands | 28x12 at 2, 17 |  | square bales; barns, the fair |
| `scarecrow` | 2x3 | stands | 2x6 at 15, 39 |  | middle of a crop |
<!-- /kit -->

### Roads, rails, bridges

<!-- kit:roads -->
| Piece | Tiles | It | Blocks | Seats | Use |
|---|---|---|---|---|---|
| `asphalt` | 4x3 | lies flat |  |  | the road: a 4x3 autotile sheet |
| `pavement` | 4x3 | lies flat |  |  | the pavement: a 4x3 autotile sheet |
| `pavement_thin` | 4x2 | lies flat |  |  | the same where a walk is one tile wide: both kerbs, and its ends |
| `pavement_brick` | 4x3 | lies flat |  |  | the same in brick: set ``m.stone`` |
| `pavement_brick_thin` | 4x2 | lies flat |  |  | the same in brick: set ``m.stone`` |
| `pavement_blue` | 4x3 | lies flat |  |  | the same in bluestone: set ``m.stone`` |
| `pavement_blue_thin` | 4x2 | lies flat |  |  | the same in bluestone: set ``m.stone`` |
| `zebra_h` | 1x1 | lies flat |  |  | crossing over an east-west street |
| `zebra_v` | 1x1 | lies flat |  |  | crossing over a north-south street |
| `dash_h` | 1x1 | lies flat |  |  | center line, east-west |
| `dash_v` | 1x1 | lies flat |  |  | center line, north-south |
| `dash_edge_h` | 1x1 | lies flat |  |  | center line on the tile's south edge, for an even road, east-west |
| `dash_edge_v` | 1x1 | lies flat |  |  | center line on the tile's east edge, for an even road, north-south |
| `stall_w` | 1x1 | lies flat |  |  | parking space: a line down its west side |
| `stall_n` | 1x1 | lies flat |  |  | parking space: a line along its north side |
| `stall_nw` | 1x1 | lies flat |  |  | parking space: both lines |
| `bay` | 1x1 | lies flat |  |  | kerbside parking mark, kerb to the south; mirror it for the north side |
| `drain` | 1x1 | lies flat |  |  | storm drain, kerb to the south; mirror it for the north side |
| `manhole` | 1x1 | lies flat |  |  | in a road, rarely |
| `ballast` | 3x3 | lies flat |  |  | the bed beside a track: a 3x3 set with a ragged rim |
| `track` | 1x3 | lies flat |  |  | railway: one tile long, three across |
| `track_crossing` | 1x3 | lies flat |  |  | the same rails let into a street |
| `bridge` | 3x4 | lies flat |  |  | stone bridge, east and west: a 3x4 set; walk on its two middle rows |
| `parapet` | 1x3 | lies flat |  |  | side wall of a bridge running north and south: end, middle, end |
| `buffer_stop` | 1x3 | lies flat |  |  | the end of a line, across its three rows; the rails keep people off it |
<!-- /kit -->

### The election

The runtime tints the near-white parts of `yard_board`, `banner_plain` and
`bunting_h` with a color from the scenario. Nothing else in town may look like
a stance color; a test checks.

<!-- kit:civic -->
| Piece | Tiles | It | Blocks | Seats | Use |
|---|---|---|---|---|---|
| `yard_board` | 1x1 | hangs on a wall |  |  | the lawn sign's board, tinted at runtime |
| `yard_post` | 1x1 | lies flat |  |  | the lawn sign's stakes |
| `vote_sign` | 1x2 | stands | 10x6 at 3, 24 |  | outside the polling place |
| `ballot_box` | 1x1 | stands | 10x8 at 3, 7 |  | beside the polling place door |
| `stanchion` | 1x1 | stands | 6x8 at 5, 7 |  | one end of the queue's rope |
| `rope_h` | 1x1 | lies flat |  |  | the rope between two stanchions |
| `banner_plain` | 1x2 | hangs on a wall |  |  | hangs on a civic front, tinted at runtime |
| `bunting_h` | 1x1 | hangs on a wall |  |  | one tile of flags, tinted at runtime |
| `banner_{wine,pine,gold}` | 1x2 | hangs on a wall |  |  | hung on a wall all year; museums, halls |
| `festoon` | 1x1 | roof |  |  | one tile of paper flags on a string; hang it over a square |
| `festoon_post` | 1x3 | stands | 2x6 at 7, 40 |  | holds one end of the string of flags |
| `brazier` | 1x1 | stands | 10x8 at 3, 8 |  | a fire on the green, lit on results night |
<!-- /kit -->

### Landmarks

<!-- kit:landmarks -->
| Piece | Tiles | It | Blocks | Seats | Use |
|---|---|---|---|---|---|
| `win_lancet_{white,ashlar}_hi` | 1x2 | wall |  |  | stained glass; under the eaves |
| `win_lancet_{white,ashlar}_lo` | 1x2 | wall |  |  | stained glass; on the ground floor |
| `steeple_white` | 2x11 | roof |  |  | church tower with its door, clapboard; the five lower rows are wall |
| `steeple_ashlar` | 2x11 | roof |  |  | church tower with its door, stone; the five lower rows are wall |
| `portico` | 6x5 | hangs on a wall |  |  | four columns and a pediment; hang it on the middle of a civic front |
| `cupola` | 2x4 | roof |  |  | white lantern for a ridge; town halls, schools |
| `clock_gable` | 3x2 | roof |  |  | the station clock; stands on a cornice |
| `canopy` | 3x1 | hangs on a wall |  |  | iron and glass along a wall: left, middle, right |
| `temple` | 8x10 | roof |  |  | the mandir, whole; the five lower rows are wall |
| `diner` | 3x4 | wall |  |  | dining car: a 3x4 set, left, middle, right |
| `diner_door` | 2x4 | wall |  |  | the dining car's door, two tiles of the same wall |
| `diner_sign` | 5x2 | roof |  |  | neon on the diner's roof |
| `office` | 3x2 | wall |  |  | glass office storey: a 3x2 set |
| `office_door` | 3x2 | wall |  |  | office lobby, three tiles |
<!-- /kit -->

### Whole things

<!-- kit:whole -->
| Piece | Tiles | It | Blocks | Seats | Use |
|---|---|---|---|---|---|
| `shed` | 2x3 | roof |  |  | garden shed; the top row is roof, the two below are wall |
| `barn` | 6x6 | roof |  |  | the red barn, six tiles square; its lower four rows are wall |
| `mill_ruin` | 10x6 | roof |  |  | the burnt mill's one wall, its door at the west end; the two top rows stand over people behind it |
| `rubble` | 2x1 | stands | 26x8 at 3, 8 |  | fallen brick, by the ruin |
| `windpump` | 3x7 | stands | 30x12 at 6, 98 |  | a farm's windpump, seven meters tall |
| `windpump_wheel_{a,b,c}` | 3x3 | lies flat |  |  | the same wheel, a third of a blade on: lay a, b, c over its top three rows in turn |
<!-- /kit -->

### Rails

`station` and `depot` are whole buildings; the cars are drawn from the south and
stand with their lowest row on the last row of a track.

<!-- kit:rail -->
| Piece | Tiles | It | Blocks | Seats | Use |
|---|---|---|---|---|---|
| `depot` | 10x9 | roof |  |  | a smaller town's station: stone, slates, no clock; its five upper rows are roof |
| `station` | 10x9 | roof |  |  | a station whole: five bays under a hipped tile roof; its five upper rows are roof |
| `coach` | 10x4 | stands |  |  | a commuter coach, for a line of them |
| `coach_cab` | 10x4 | stands |  |  | the coach at the head of the train, driver's window to the east |
| `boxcar` | 8x4 | stands |  |  | a goods van on a siding |
| `tank_car` | 7x4 | stands |  |  | a tank wagon on a siding |
| `hopper_car` | 7x4 | stands |  |  | a covered hopper on a siding |
| `crossbuck` | 2x5 | stands | 6x6 at 6, 73 |  | where a street crosses the line, on the driver's right |
<!-- /kit -->

### Fronts, porches, stoops

`gabled=` and `porched=` of `house` use these, `escape=` and `tank=` of `flats`.

<!-- kit:porches -->
| Piece | Tiles | It | Blocks | Seats | Use |
|---|---|---|---|---|---|
| `gable_timber_{slate,umber}`, `gable_white_{slate,moss}`, `gable_cream_umber`, `gable_sage_slate`, `gable_blue_slate`, `gable_butter_umber`, `gable_clay_slate`, `gable_brick_slate`, `gable_tan_umber` | 4x3 | roof |  |  | a front gable: lay it over a roof three rows deep, foot on the wall |
| `porch_{slate,umber,moss}` | 3x3 | hangs on a wall |  |  | a front porch: left, one tile to repeat, right |
| `porch_way_{slate,umber,moss}` | 1x3 | hangs on a wall |  |  | the porch where the steps come up |
| `entry_red_white`, `entry_green_white`, `entry_black_white`, `entry_blue_cream`, `entry_red_cream`, `entry_oak_sage`, `entry_red_{sage,blue}`, `entry_oak_blue`, `entry_green_butter`, `entry_blue_butter`, `entry_black_clay`, `entry_green_clay` | 2x2 | wall |  |  | a house door in its wall, for behind a porch |
| `stoop` | 2x1 | lies flat |  |  | steps up to a walk-up; two tiles on the pavement |
| `water_tank` | 3x4 | roof |  |  | a cedar tank on a flat roof, three tiles by four |
<!-- /kit -->

### Round the back

<!-- kit:lots -->
| Piece | Tiles | It | Blocks | Seats | Use |
|---|---|---|---|---|---|
| `dumpster` | 3x2 | stands | 42x16 at 3, 15 |  | behind shops, never beside a door |
| `pallets` | 2x1 | stands | 26x8 at 3, 8 |  | in a yard or by a loading bay |
| `hoop` | 2x4 | stands | 8x6 at 12, 56 |  | a basketball hoop, four tiles tall, by a drive or on a court |
| `weeds_{a,b}` | 1x1 | lies flat |  |  | in the cracks of a car park |
| `weeds` | 1x1 | stands | 11x8 at 3, 8 |  | along a chain-link fence, by the rails |
| `bulbs` | 1x1 | roof |  |  | lights on a wire over people's heads, one tile to repeat |
| `bulb_post` | 1x3 | stands | 8x6 at 4, 40 |  | at either end of a string of ``bulbs`` |
| `cone` | 1x1 | stands | 10x8 at 3, 7 |  | round a hole in the road |
| `drum` | 1x2 | stands | 10x14 at 3, 16 |  | roadworks that have been there a while |
| `barrier` | 2x1 | stands | 30x8 at 1, 7 |  | concrete barrier, two tiles, end to end |
<!-- /kit -->

### Dover

<!-- kit:dover -->
| Piece | Tiles | It | Blocks | Seats | Use |
|---|---|---|---|---|---|
| `la_finca` | 9x7 | roof |  |  | La Finca, whole; its two top rows are parapet |
| `sawtooth` | 3x3 | roof |  |  | a north-light roof: a 3x3 set, far edge, a row to repeat, the brick teeth of the front |
| `ghost_sign` | 6x2 | wall |  |  | a firm's name fading off a brick wall; lay it on ``wall_brick`` |
| `fire_escape` | 2x5 | hangs on a wall |  |  | iron stairs down two floors of a brick front |
| `crack` | 1x1 | lies flat |  |  | a broken paving slab |
<!-- /kit -->

### Montclair

<!-- kit:montclair -->
| Piece | Tiles | It | Blocks | Seats | Use |
|---|---|---|---|---|---|
| `bandshell` | 10x7 | roof |  |  | a park's bandshell; its three upper rows are roof |
| `gambrel_white_slate` | 7x3 | roof |  |  | a Dutch Colonial's whole gable: over a roof seven tiles wide and three deep |
| `book_cart` | 2x2 | stands | 24x16 at 4, 14 |  | outside a bookshop |
| `easel` | 1x2 | stands | 14x14 at 1, 16 |  | outside a gallery, or where somebody is painting |
| `basin` | 3x2 | lies flat |  |  | a pool in a square, with a ``water-foam`` anchor at its middle |
<!-- /kit -->

### Parsippany

<!-- kit:parsippany -->
| Piece | Tiles | It | Blocks | Seats | Use |
|---|---|---|---|---|---|
| `boathouse` | 9x6 | roof |  |  | canoes and coffee, whole; its two upper rows are roof |
| `goose_a` | 1x1 | stands | 13x8 at 2, 7 |  | by any water in the suburbs |
| `goose_b` | 1x1 | stands | 14x8 at 1, 7 |  | by any water in the suburbs |
| `swan_boat` | 3x2 | stands |  |  | at a dock, afloat |
| `torana` | 6x5 | stands |  |  | a temple garden's gate, over its path; only its posts are solid |
| `garland` | 1x1 | hangs on a wall |  |  | marigolds over a shop front, one tile to repeat |
| `wicket` | 1x1 | stands | 8x8 at 5, 7 |  | either end of a cricket pitch |
| `scoreboard` | 3x3 | stands | 46x25 at 1, 20 |  | beside a cricket ground |
| `lily_pads` | 2x1 | lies flat |  |  | afloat on still water |
<!-- /kit -->

### Randolph

<!-- kit:randolph -->
| Piece | Tiles | It | Blocks | Seats | Use |
|---|---|---|---|---|---|
| `horse_a` | 3x3 | stands | 40x15 at 3, 29 |  | in a paddock, grazing |
| `horse_b` | 3x3 | stands | 42x24 at 1, 20 |  | in a paddock, at the rail |
| `silo` | 3x8 | roof |  |  | beside a barn, whole; its five upper rows are roof |
| `mower` | 2x2 | stands | 24x14 at 3, 16 |  | on a lawn half done |
| `dugout` | 5x3 | stands | 78x23 at 1, 21 |  | along the baseline |
| `footbridge` | 5x3 | lies flat |  |  | a creek crossing; walk over its middle |
| `trail_sign` | 1x2 | stands | 3x6 at 7, 24 |  | where a path goes into the woods |
<!-- /kit -->

### Millbrook Village

<!-- kit:village -->
| Piece | Tiles | It | Blocks | Seats | Use |
|---|---|---|---|---|---|
| `wheelhouse` | 9x7 | roof |  |  | the Wheelhouse Diner, whole; its two upper rows are roof |
| `waterwheel` | 5x5 | stands | 69x41 at 6, 37 |  | the old mill's wheel, on its own trough |
| `paddle_shed` | 7x5 | roof |  |  | a boat shed open to the front, whole; its upper row is roof |
| `limit_sign` | 1x3 | stands | 2x6 at 7, 40 |  | before a bridge that will not take a lorry |
| `gauge` | 1x3 | stands |  |  | bolted to a bridge's downstream rail |
| `flat_rock` | 4x2 | stands | 58x15 at 3, 15 |  | at the edge of a river |
| `sycamore` | 6x7 | tree | 20x7 at 38, 103 |  | a great riverbank tree in patched bark |
<!-- /kit -->

### Harlow Crossing

<!-- kit:harlow -->
| Piece | Tiles | It | Blocks | Seats | Use |
|---|---|---|---|---|---|
| `water_tower` | 6x11 | stands | 72x11 at 12, 162 |  | a town's water tank, over the trees |
| `slice_sign` | 4x5 | roof |  |  | Rocco's sign, on a flat roof: four tiles by five |
| `pylon` | 3x7 | stands | 44x61 at 2, 50 |  | a strip plaza's board, by the road |
| `engine` | 7x3 | stands | 106x25 at 5, 22 |  | the fire engine, on its apron |
| `hose_tower` | 3x10 | roof |  |  | a firehouse's tower, whole; its six upper rows are roof |
| `pumps` | 8x6 | stands | 62x12 at 34, 80 |  | a filling station; only its island and posts are solid |
| `culvert` | 4x2 | stands |  |  | where a creek goes under a road |
| `pancake_table` | 4x2 | stands | 62x15 at 1, 16 |  | outside a firehouse on a Sunday |
<!-- /kit -->

### Adding a piece

Write a painter that returns an `Art` whose sides are whole tiles and list it in
its module's `PIECES` with a line on its use. Paint in the colors it will be
seen in, three steps to a material, light from the upper left, `outline()` last.
Reuse the ramps in `street.py`, `plants.py` and `walls.py`: colors too close to
tell apart are merged. If glass should light up at night, add its rectangles to
`a.panes`. Then `make maps`. The piece takes the first free space on the sheet
and keeps it: a drawing that changes size needs a new name.

Pages are 256 rows, 4096 texels: the tallest picture an old phone will hold.
Numbers run straight on from one page to the next (`K.page_at`), and the kit has
a page and a half still empty. `township-ground` comes after them, 64 tiles wide,
and is packed afresh with every `make maps`: its numbers mean nothing outside the
maps they were made with, so maps and sheets are committed together.

## The map

Tile layers, in the order they are drawn:

1. `ground`: grass. Never empty.
2. `ground-detail`: pavement, paths, asphalt, water, floors, rails.
3. `deco-below`: what stands on the ground, under people.
4. `buildings-base`: walls, doors, shop windows, under people.
5. `buildings-top`: roofs, and whatever is over people's heads. Tiles listed in
   `windowGids.wallMounts` hang on a wall instead (doors, signs, awnings, the
   top of a mailbox against a shop) and are drawn behind people.

Object layers: `collision`, rectangles nobody can enter; `traffic`, lanes and
stop lines (`traffic.py`); and `anchors`, points with string properties. An
anchor's x, y is the foot of whatever stands there.

| `kind` | Properties | What the scene does |
|--------|------------|---------------------|
| `tree` | `stamp` | stands it up, sorted among the people, and sways it |
| `prop` | `stamp`, `foot`, `mirror` | the same thing is already printed on `deco-below`. A scene that stands props up itself draws `stamp` with its bottom center here, sorts it by `foot`, and leaves the tiles in `stampDefs.standing` out of the ground |
| `lamp` | | a street lamp, from `propArt.json`; lit at dusk |
| `glow` | | a patch of warm light on the ground after dusk, under a string of `bulbs` |
| `flower` | | a patch that sheds petals |
| `smoke` | `mode` | `hearth` smokes at dawn and dusk, anything else all day |
| `water-foam` | | shimmer, ripples, the duck |
| `windpump` | `foot` | the foot of a windpump's wheel. The tower is a `prop`; a scene may turn the wheel by laying `windpump_wheel_a`, `_b`, `_c` over it in turn |
| `signal` | `axis` | at the center of a lamp's tile; whose traffic it governs, `h` or `v` |
| `roadsign` | `text` | where the road goes |
| `label` | `text` | a landmark's name |
| `yardsign` | `seat`, `home` | takes the color of a resident's stance |
| `noticeboard` | | headlines are pinned to it |
| `pollplace`, `banner`, `bunting` | `span` | the polling place, dressed for the day |
| `pollrope` | | the middle of three clear cells by its door, for `stanchion`, `rope_h`, `stanchion` ten texels apart; missing where there is no room |
| `brazier` | | lit on results night |
| `spot` | `role`, `facing`, `cap`, `order`, `pair`, `side` | a place to stand; `name` is the landmark |

Spots come from four places. Every front gets a `door`, before anything else.
The layout sets the `chat` pairs (see Talks). Furniture asks for its own seats, to
the texel (`bench`, `table`, `stall`); a platform for places to wait. The rest is
worked out: a `porch` either side of each door, a `window` under each ground-floor
window, a scatter of `lawn` spots over a park, a `queue` for the polling place.
`spots.py` tries each against the nav grid's own rules (`nav.py`) and against
everything drawn in front of it (`cover.py`), so nobody is sent where they cannot
stand or cannot be seen.

The civic furniture is worked out from the scenario, not placed by hand: yard
signs on the lawns of `house`s, the polling station at the landmark whose town
file says `"role": "polling_place"` (else a `civic` landmark, else a town hall).
A layout must give that landmark a building, and leave the ground before its
door open: the VOTE sign stands to the left of the door on the day, the ballot
box to the right, and the queue runs down the walk and round the corner.

## The palette

Both sheets are shown through one exact color table, the same in the game and
in every picture made here.

- The older art (all of `rpg-tileset`, rows 0-29 of `township-modern`) goes
  through `grade.py` once, and its lawns through ramps for the season.
- The kit is painted in the colors it is seen in, so it is not in the table.
  Only its leaves, petals and wheat are (`kit/foliage.py`), one row of five
  tones a family for each season. A branch that runs through a crown is painted
  a hair's breadth off its leaf's color, and in winter turns to bark.
- No color is in both sheets; `kit.palette` moves any that would be.

`season_for(date)`: March to May spring, June to August summer, September to
November autumn, December to February winter. Previews use the scenario's
decision day.

## The District Atlas

`overworld.py` writes a scenario's illustrated map: `overworld.png` (960x608, one
image pixel to a CSS pixel) and `@2x`, `overworld-clouds.png` and `@2x` (cloud
shadows, tileable both ways), and `overworld-sites.json`. The country is a
`Country` in `atlas_land.py`, in tiles of 16 texels on a sheet of 60x38: where the
towns are, what the roads, rails and rivers run through, hills, woods, fields.
Trees and hills are drawn small (`atlas_ink.py`); each town is two or three of its
real buildings at their real size (`atlas_towns.py`), because its residents stand
in front of them. A scenario or a town with no entry gets a plain one.

`overworld-sites.json` (pixel values are in the 960x608 @1x space, `pad` is in
tiles; multiply pixels by 2 for the @2x assets):

```json
{
  "version": 2,
  "scenario": "nj11-2026",
  "image":  { "path": "overworld.png", "path2x": "overworld@2x.png",
              "width": 960, "height": 608, "tile": 16 },
  "clouds": { "path": "overworld-clouds.png",
              "path2x": "overworld-clouds@2x.png", "tileable": true },
  "sites": [
    {
      "id": "dover", "town_id": "dover",     // matches scenarios/<id>/towns/<town>.json
      "name": "Dover",                       // display name from the town payload
      "x": 168, "y": 144,                    // middle of the pad (px)
      "pad": { "x": 3, "y": 3, "w": 15, "h": 12 },   // tile rect of the town
      "walk": [[64, 210], [272, 210], [272, 230], [64, 230], [64, 210]],
      "connector": "e"                       // the side nearer the middle of the map
    }
  ],
  "routes": [                                // the painted way between two towns
    { "between": ["dover", "montclair"], "kind": "rail", "line": [[168, 224], ...] }
  ]
}
```

`sites` is sorted by `id` and has one entry per town. The foot of a `pad` is the
town's street: its people stand there, its name goes below, and nothing is planted
in either. `walk` is a closed line along that street. A `line` in `routes` starts
and ends in the middle of a street and follows the painted road or rail. Names,
frames and cards belong to the page, never to these pictures.

## Postcards and baked ground

`render_postcards.py` cuts `<town>-postcard.png` (224x144) and `@2x` out of the
same picture as the preview, at the layout's `POSTCARD`. The atlas shows them
on its cards.

`bake.py` writes what `TownMap.paint()` would paint, so that a visitor's phone
need not: `<town>.ground.webp` (1712x1312: everything underfoot and the walls,
with 256 texels of country all round) and `<town>.roofs.webp` (1200x800), lossless,
in the season of the decision day. If the rules of `paint()` change, change
`bake.py` with them; `tests/test_mapgen_bake.py` tells them a second time.

## Adding a town

1. `scenarios/<id>/towns/<town>.json` must exist, with its landmarks in texels. A
   rectangle covers the lower part of its building, at most 112 high, or the open
   ground of a park: people are sent to its door only from less than 136 below its
   top left corner. Names never change.
2. `python3 -m scripts.mapgen.build_maps --scenario <id> --town <town> --preview`.
   Without a layout, `interpret_landmarks` lays out a plain town, one recipe to
   a landmark type.
3. Point the town at its map. The loader rejects any other path:

   ```json
   "map": {
     "kind": "tiled",
     "path": "assets/maps/<id>/<town>.tmj",
     "preview_path": "assets/maps/<id>/<town>-preview.png"
   }
   ```

   A town without `map` is drawn from its landmarks by the scene itself.
4. For a town worth remembering, write `layouts/<id>/<town>.py`. Start from
   `layouts/nj11_2026/dover.py` for a town of squares, `montclair.py` for one that
   paints its ground. Make roads reach every landmark and leave the map; put doors
   on a pavement or a path; keep things in clusters and leave some ground empty.
   `tests/test_mapgen_density.py` and `tests/test_mapgen_anchors.py` hold every town
   to the basics.
5. Look at it, at its own size and at four times, by day and by night, and at every
   talk.

Nothing is registered anywhere: `--all` walks `scenarios/<id>/towns/`, and
writes only inside that scenario's folder.
