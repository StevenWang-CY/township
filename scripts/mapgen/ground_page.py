"""The last page of the sheet: every painted ground, cut into tiles.

``pack`` paints each layout's ``PAINTED`` (``painted.py``), keeps every tile
once and lays them out on ``township-ground.png``. The page is packed afresh
whenever the maps are made, so its numbers mean nothing outside the maps built
with it. ``kit/ground.json`` remembers which tile lies where, what it is to
walk on and where nobody can.
"""

from __future__ import annotations

import importlib
import json
import math
from collections.abc import Callable, Iterable, Sequence
from pathlib import Path

from PIL import Image

from . import kit as K
from .kit.brush import RGB, T
from .painted import KINDS, Ground

GROUND_JSON = Path(__file__).with_name("kit") / "ground.json"


def sources() -> dict[str, Callable[[], Ground]]:
    """Every painted ground there is: ``scenario/town/name`` -> its painter."""
    out: dict[str, Callable[[], Ground]] = {}
    root = Path(__file__).parent / "layouts"
    for path in sorted(root.glob("*/*.py")):
        if path.stem == "__init__":
            continue
        module = importlib.import_module(f"mapgen.layouts.{path.parent.name}.{path.stem}")
        for name, paint in getattr(module, "PAINTED", {}).items():
            out[f"{path.parent.name}/{path.stem}/{name}"] = paint
    return out


def _known(pages: Sequence[Image.Image]) -> dict[bytes, int]:
    """The kit's own plain ground, so a stretch of road is not kept twice."""
    out: dict[bytes, int] = {}
    for name in ("asphalt", "pavement", "pavement_brick", "pavement_blue", "pavers"):
        for row in K.STAMPS[name].gids:
            for g in row:
                page, r, c = K.page_at(g)
                out.setdefault(pages[page].crop((c * T, r * T, c * T + T, r * T + T)).tobytes(), g)
    return out


def _shipped(cut: bytes, ship: Callable[[RGB], RGB], table: dict[bytes, bytes]) -> bytes:
    """One tile in the colours that ship."""
    out = bytearray()
    for i in range(0, len(cut), 4):
        px = cut[i:i + 4]
        if px not in table:
            table[px] = bytes((*ship((px[0], px[1], px[2])), px[3])) if px[3] else bytes(4)
        out += table[px]
    return bytes(out)


def pack(pages: Sequence[Image.Image], ship: Callable[[RGB], RGB]) -> tuple[Image.Image, dict]:
    """Paint every ground and cut it up. Returns the last page and what
    ``ground.json`` says about it."""
    known = _known(pages)
    first = K.FIRSTGID + K.GROUND_ROW * K.COLUMNS
    tiles: dict[tuple[bytes, str], int] = {}
    colours: dict[bytes, bytes] = {}
    graded: dict[bytes, bytes] = {}
    kept: list[bytes] = []
    walk: dict[str, list[int]] = {k: [] for k in KINDS[1:]}
    index = {}
    for name, paint in sources().items():
        g = paint()
        kinds = g.kinds()
        gids = []
        for i in range(g.w * g.h):
            ty, tx = divmod(i, g.w)
            raw = g.im.crop((tx * T, ty * T, tx * T + T, ty * T + T)).tobytes()
            if not any(raw[3::4]):
                gids.append(0)
                continue
            if raw not in graded:
                graded[raw] = _shipped(raw, ship, colours)
            cut = graded[raw]
            if cut in known:
                gids.append(known[cut])
                continue
            key = (cut, kinds[i])
            if key not in tiles:
                tiles[key] = first + len(kept)
                kept.append(cut)
                if kinds[i] != ".":
                    walk[kinds[i]].append(tiles[key])
            gids.append(tiles[key])
        index[name] = {"at": [g.x, g.y, g.w, g.h], "kinds": kinds, "solid": g.solid(), "gids": gids}
    rows = max(1, math.ceil(len(kept) / K.GROUND_COLUMNS))
    if rows > K.PAGE_ROWS:
        raise ValueError(f"{len(kept)} tiles of painted ground: more than a page holds")
    page = Image.new("RGBA", (K.GROUND_COLUMNS * T, rows * T))
    for i, cut in enumerate(kept):
        page.paste(Image.frombytes("RGBA", (T, T), cut), (i % K.GROUND_COLUMNS * T, i // K.GROUND_COLUMNS * T))
    return page, {"rows": rows, "walk": {k: v for k, v in walk.items() if v}, "ground": index}


def write_index(index: dict) -> None:
    body = ",\n".join(f"  {json.dumps(name)}: {json.dumps(entry, separators=(',', ':'))}" for name, entry in index["ground"].items())
    head = f' "rows": {index["rows"]},\n "walk": {json.dumps(index["walk"], separators=(",", ":"))},\n "ground": {{\n'
    GROUND_JSON.write_text("{\n" + head + body + "\n }\n}\n")


def read_index() -> dict:
    return json.loads(GROUND_JSON.read_text()) if GROUND_JSON.exists() else {"rows": 1, "walk": {}, "ground": {}}


#: What the page holds, and what each of its tiles is to walk on.
INDEX: dict = {}
_KIND: dict[int, str] = {}


def use(index: dict) -> None:
    """Work with this index from now on (``moderntiles`` has just made it)."""
    INDEX.clear()
    INDEX.update(index)
    _KIND.clear()
    _KIND.update((g, kind) for kind, gids in index["walk"].items() for g in gids)


def kind_of(gid: int) -> str:
    """What a painted tile is to walk on, a letter of ``painted.KINDS``;
    nothing for a tile of the kit's."""
    return _KIND.get(gid, "")


class Tiles:
    """A set of tiles by number: some of the kit's, and every painted one of
    the same ``kinds``. It is looked up afresh each time, because the page is
    packed again whenever the maps are made."""

    def __init__(self, gids: Iterable[int], kinds: str = "") -> None:
        self.gids, self.kinds = frozenset(gids), kinds

    def __contains__(self, g: object) -> bool:
        return g in self.gids or (bool(self.kinds) and _KIND.get(g) in tuple(self.kinds))  # type: ignore[arg-type]

    def __iter__(self):
        yield from self.gids
        yield from (g for g, kind in _KIND.items() if kind in self.kinds)

    def __or__(self, other: Iterable[int]) -> Tiles:
        return Tiles(self.gids | getattr(other, "gids", frozenset(other)), "".join(sorted({*self.kinds, *getattr(other, "kinds", "")})))


use(read_index())
