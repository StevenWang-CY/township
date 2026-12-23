#!/usr/bin/env python3
"""Township's own tile sheet: which tile is what, and how it is made.

The sheet is ten tiles wide and only ever grows downward, because a map
stores a tile by its number (``gid`` = 10001 + position). It is bound in
pages of 256 rows (``kit.PAGES``), each a picture and a Tiled tileset:

* ``township-modern``: rows 0-29 are the first kit, drawn at half the
  residents' scale. They are frozen: the numbers must keep meaning what they
  meant, so the generator copies those pixels from the picture on disk,
  checks them against ``FROZEN_SHA256`` and never repaints them. Three are
  still in daily use: the darker lawn, clover, fallen leaves. From row 30 on
  is the art kit in ``kit/``, at the residents' own scale;
* ``township-places``: the kit goes on: the pieces that make one town that
  town;
* ``township-ground``: ground painted for one place (``painted.py``). Its
  numbers belong to the maps they were made with.

Lawns come from the vendored ``rpg-tileset`` through ``tiles.py``.

Run:
    python3 -m scripts.mapgen.moderntiles      # the sheet, its catalogue
"""

from __future__ import annotations

import hashlib
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from mapgen import ground_page  # noqa: E402
from mapgen import kit as K  # noqa: E402
from mapgen.tiles import Blob  # noqa: E402

REPO_ROOT = Path(__file__).resolve().parents[2]
TILESETS = "frontend/public/assets/tilesets"
RPG_TILESET = REPO_ROOT / TILESETS / "rpg-tileset.png"

T = 16
MODERN_FIRSTGID = K.FIRSTGID
MODERN_COLUMNS = K.COLUMNS


def page_image(page: int = 0) -> Path:
    """The picture of one page."""
    return REPO_ROOT / TILESETS / f"{K.PAGES[page]}.png"


#: Rows of the first kit, and the digest of their RGBA bytes.
FROZEN_ROWS = K.FIRST_ROW
FROZEN_SHA256 = "f3c17531c432c65cae94c63fe6f29103409c9e5988e73ef7fc9bf8eb78866d56"

#: The first kit by name, laid out as on the sheet; ``-`` was never used.
_FIRST_KIT = """
asphalt_0 asphalt_1 asphalt_2 asphalt_3 asp_nw asp_n asp_ne asp_w asp_e asp_sw
asp_s asp_se asp_hole_nw asp_hole_ne asp_hole_sw asp_hole_se swk_0 swk_1 swk_2 swk_3
swk_nw swk_n swk_ne swk_w swk_e swk_sw swk_s swk_se swk_hole_nw swk_hole_ne
swk_hole_sw swk_hole_se crosswalk_h crosswalk_v dash_h dash_v curb_nw curb_ne curb_sw curb_se
parking_stall storm_drain hydrant mailbox bus_sign_top trash_bin planter_box newsbox bench_h bollard
win_tl win_tr win_bl win_br bus_sign_bot rail_h rail_x - - -
shg_terracotta_ridge_l shg_terracotta_ridge_m shg_terracotta_ridge_r shg_terracotta_slope_l shg_terracotta_slope_m shg_terracotta_slope_r shg_terracotta_eave_l shg_terracotta_eave_m shg_terracotta_eave_r -
shg_slate_ridge_l shg_slate_ridge_m shg_slate_ridge_r shg_slate_slope_l shg_slate_slope_m shg_slate_slope_r shg_slate_eave_l shg_slate_eave_m shg_slate_eave_r -
shg_cedar_ridge_l shg_cedar_ridge_m shg_cedar_ridge_r shg_cedar_slope_l shg_cedar_slope_m shg_cedar_slope_r shg_cedar_eave_l shg_cedar_eave_m shg_cedar_eave_r -
diner_roof_l diner_roof_m diner_roof_r diner_sign_a diner_sign_b diner_trim diner_win_l diner_win_m diner_win_r diner_wall
diner_door_t diner_door_b swin_tl swin_tr swin_bl swin_br - - - -
ch_spire_l ch_spire_r ch_cw_tower_l ch_cw_tower_r ch_cw_belfry_l ch_cw_belfry_r ch_cw_wall_l ch_cw_wall_m ch_cw_wall_r ch_cw_wallb_l
ch_cw_wallb_m ch_cw_wallb_r ch_cw_lan_t ch_cw_lan_b ch_cw_door_tl ch_cw_door_tr ch_cw_door_bl ch_cw_door_br ch_st_tower_l ch_st_tower_r
ch_st_belfry_l ch_st_belfry_r ch_st_wall_l ch_st_wall_m ch_st_wall_r ch_st_wallb_l ch_st_wallb_m ch_st_wallb_r ch_st_lan_t ch_st_lan_b
ch_st_door_tl ch_st_door_tr ch_st_door_bl ch_st_door_br - - - - - -
yard_post yard_board notice_tl notice_tr notice_bl notice_br vote_board ballot_box stanchion rope_h
banner_plain_t banner_plain_b bunting_h win_small chimney brazier - - - -
sh_full sh_fade_n sh_fade_w sh_corner clover_a clover_b litter_a litter_b mulch_a mulch_b
gd_0 gd_1 gd_2 gd_3 gd_nw gd_n gd_ne gd_w gd_e gd_sw
gd_s gd_se gd_hole_nw gd_hole_ne gd_hole_sw gd_hole_se worn_0 worn_1 worn_2 worn_3
worn_nw worn_n worn_ne worn_w worn_e worn_sw worn_s worn_se - -
car_red_h_a car_red_h_b car_red_v_a car_red_v_b car_blue_h_a car_blue_h_b car_blue_v_a car_blue_v_b car_white_h_a car_white_h_b
car_white_v_a car_white_v_b car_silver_h_a car_silver_h_b car_silver_v_a car_silver_v_b car_green_h_a car_green_h_b car_green_v_a car_green_v_b
pickup_h_a pickup_h_b pickup_v_a pickup_v_b bus_h_a bus_h_b bus_h_c bus_v_a bus_v_b bus_v_c
schoolbus_h_a schoolbus_h_b schoolbus_h_c hedge_h hedge_v hedge_end_w hedge_end_e hedge_end_n hedge_end_s hedge_nw
hedge_ne hedge_sw hedge_se pole_top pole_base wire_h wire_v signal_red signal_green signal_pole
stop_top sign_post blade_top steps house_num ac_window garage_door_tl garage_door_tr garage_door_bl garage_door_br
shed_tl shed_tr shed_bl shed_br shelter_00 shelter_01 shelter_02 shelter_10 shelter_11 shelter_12
backstop_00 backstop_01 backstop_02 backstop_10 backstop_11 backstop_12 fountain_tl fountain_tr fountain_bl fountain_br
exit_sign_t exit_sign_b bike_a bike_b bike_rack - - - - -
"""

#: name -> position on the sheet, for the first kit only (``kit.IDS`` has
#: the rest). A name says what the tile *was*; most are out of use.
IDS: dict[str, int] = {name: i for i, name in enumerate(_FIRST_KIT.split()) if name != "-"}
assert len(_FIRST_KIT.split()) == FROZEN_ROWS * MODERN_COLUMNS


def mg(name: str) -> int:
    """The gid of a tile of the first kit."""
    return MODERN_FIRSTGID + IDS[name]


# ---------------------------------------------------------------------------
# autotiles
# ---------------------------------------------------------------------------


def _first_blob(prefix: str, name: str) -> Blob:
    sides = {side: (mg(f"{prefix}_{side}"),) for side in ("n", "s", "w", "e")}
    corners = ("nw", "ne", "sw", "se")
    rest = {piece: mg(f"{prefix}_{piece}") for piece in (*corners, *(f"hole_{c}" for c in corners))}
    return Blob(name=name, fill=tuple(mg(f"{prefix}_{i}") for i in range(4)), **sides, **rest)


def _kit_blob(name: str) -> Blob:
    """An autotile of the kit, laid out in the order ``kit/ground.py`` gives,
    and a second sheet if it has pieces for a strip one tile wide."""
    pieces = (*K.ground.ORDER, *K.ground.INNER)[: 4 * K.IDS[name][2]]
    at = {piece: K.cell(name, i % 4, i // 4) for i, piece in enumerate(pieces)}
    sides = {side: (at[side],) for side in ("n", "s", "w", "e")}
    rest = {piece: at[piece] for piece in ("nw", "ne", "sw", "se")}
    inner = {piece[3:]: at[piece] for piece in pieces[12:]}
    thin = {piece: K.cell(f"{name}_thin", i % 4, i // 4) for i, piece in enumerate(K.ground.THIN)} if f"{name}_thin" in K.IDS else {}
    return Blob(name=name, fill=tuple(at[str(i)] for i in range(4)), thin=thin, inner=inner, **sides, **rest)


ASPHALT = _kit_blob("asphalt")
#: What a town paves with: concrete, brick or bluestone (``MapCanvas.stone``).
PAVEMENTS = {"slab": _kit_blob("pavement"), "brick": _kit_blob("pavement_brick"), "blue": _kit_blob("pavement_blue")}
PAVEMENT = PAVEMENTS["slab"]
#: Earth and gravel, for parks and lanes.
PATH = _kit_blob("path")
#: Long grass.
MEADOW = _kit_blob("meadow")
#: River and lake.
WATER = _kit_blob("water")
#: A cooler lawn: shade under trees, the woods at the edge of the map.
GRASS_DARK = _first_blob("gd", "grass_dark")

CLOVER = (mg("clover_a"), mg("clover_b"))
LITTER = (mg("litter_a"), mg("litter_b"))


def page_rows(page: int) -> int:
    """How many rows of a page are in use."""
    if page == len(K.PAGES) - 1:
        return ground_page.INDEX["rows"]
    return max(1, min(K.PAGE_ROWS, K.ROWS - page * K.PAGE_ROWS))


def page_columns(page: int) -> int:
    return K.GROUND_COLUMNS if page == len(K.PAGES) - 1 else MODERN_COLUMNS


def tileset_json_entries() -> list[dict]:
    """The Tiled ``tilesets[]`` entry of every page."""
    return [
        {
            "firstgid": MODERN_FIRSTGID + page * K.PAGE_ROWS * MODERN_COLUMNS,
            "name": name,
            "image": f"../tilesets/{name}.png",
            "imagewidth": page_columns(page) * T,
            "imageheight": page_rows(page) * T,
            "tilewidth": T,
            "tileheight": T,
            "columns": page_columns(page),
            "tilecount": page_rows(page) * page_columns(page),
            "margin": 0,
            "spacing": 0,
        }
        for page, name in enumerate(K.PAGES)
    ]


# ---------------------------------------------------------------------------
# generation
# ---------------------------------------------------------------------------


def frozen_rows(path: Path | None = None):
    """The first kit's pixels, as they have always been."""
    from PIL import Image

    path = path or page_image()
    rows = Image.open(path).convert("RGBA").crop((0, 0, MODERN_COLUMNS * T, FROZEN_ROWS * T))
    if hashlib.sha256(rows.tobytes()).hexdigest() != FROZEN_SHA256:
        raise ValueError(f"rows 0-{FROZEN_ROWS - 1} of {path.name} were changed; restore them from git")
    return rows


def visible_colours(image) -> set[tuple[int, int, int]]:
    """Every colour of a picture that can be seen at all."""
    counts = image.getcolors(image.width * image.height)
    return {(r, g, b) for _, (r, g, b, a) in counts if a}


def first_colours() -> frozenset[tuple[int, int, int]]:
    """The colours of the older art, which ``grade.py`` repaints."""
    from PIL import Image

    return frozenset(visible_colours(Image.open(RPG_TILESET).convert("RGBA")) | visible_colours(frozen_rows()))


def paint_pages() -> tuple[list, dict]:
    """Every page, in memory, and the index of the painted ground."""
    from PIL import Image

    avoid = first_colours()
    pages = [Image.new("RGBA", (MODERN_COLUMNS * T, page_rows(page) * T), (0, 0, 0, 0)) for page in range(len(K.PAGES) - 1)]
    pages[0].paste(frozen_rows(), (0, 0))
    K.paint(pages, avoid)
    ground, index = ground_page.pack(pages, lambda c: K.shipped(c, avoid))
    ground_page.use(index)
    return [*pages, ground], index


def read_pages() -> list:
    """Every page as it is on disk."""
    from PIL import Image

    return [Image.open(page_image(page)).convert("RGBA") for page in range(len(K.PAGES))]


def generate() -> None:
    pages, index = paint_pages()
    for page, sheet in enumerate(pages):
        sheet.save(page_image(page), optimize=True)
        print(f"wrote {page_image(page)} ({sheet.width}x{sheet.height})")
    K.write_ids()
    ground_page.write_index(index)
    print(f"{len(K.PIECES)} pieces, {len(index['ground'])} painted grounds")
    from mapgen import contact

    contact.render(pages)
    contact.write_tables()


if __name__ == "__main__":
    generate()
