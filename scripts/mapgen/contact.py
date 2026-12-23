#!/usr/bin/env python3
"""The art kit's catalogue: a picture and a table for every family.

``_inspect/kit-<family>.png`` shows every piece as it ships, with its name and
size in tiles, on a plain lawn, and a grey figure the height of a resident at
the start of each row; trees in all four seasons. The tables in README.md,
between ``<!-- kit:<family> -->`` and ``<!-- /kit -->``, are written from the
registry, so they cannot fall behind it. ``moderntiles.py`` does both every
time it paints the sheet.

Run:
    python3 -m scripts.mapgen.contact
"""

from __future__ import annotations

import math
import re
import sys
from itertools import groupby
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from mapgen import kit as K  # noqa: E402
from mapgen import moderntiles as M  # noqa: E402

OUT_DIR = Path(__file__).resolve().parent / "_inspect"
README = Path(__file__).resolve().parent / "README.md"
T = K.brush.T
LAWN = (163, 183, 104, 255)
INK = (43, 34, 48, 255)
FIGURE = (43, 34, 48, 70)
WIDTH = 640
ZOOM = 2


def _picture(pages, name: str):
    first, w, h = K.IDS[name]
    page, row = divmod(first // K.COLUMNS, K.PAGE_ROWS)
    x, y = first % K.COLUMNS * T, row * T
    return pages[page].crop((x, y, x + w * T, y + h * T))


def _seasonal(image, season: str):
    table = dict(K.foliage.table(season))
    out = image.copy()
    px = out.load()
    for y in range(out.height):
        for x in range(out.width):
            r, g, b, a = px[x, y]
            if a:
                px[x, y] = (*table.get((r, g, b), (r, g, b)), a)
    return out


def _sheet(items: list[tuple[str, object]]):
    """Lay labelled pictures in rows, feet on one line."""
    from PIL import Image, ImageDraw, ImageFont

    font = ImageFont.load_default()
    probe = ImageDraw.Draw(Image.new("RGBA", (1, 1)))
    rows: list[list[tuple[int, str, object]]] = [[]]
    x = 26
    for label, image in items:
        wide = max(image.width, round(probe.textlength(label, font=font) / ZOOM)) + 6
        if x + wide > WIDTH and rows[-1]:
            rows.append([])
            x = 26
        rows[-1].append((x, label, image))
        x += wide
    heights = [max(28, *(im.height for _, _, im in row)) + 14 for row in rows]
    page = Image.new("RGBA", (WIDTH, sum(heights) + 6), LAWN)
    y = 4
    for row, tall in zip(rows, heights, strict=True):
        foot = y + tall - 12
        page.alpha_composite(Image.new("RGBA", (14, 28), FIGURE), (6, foot - 28))
        for x, _, image in row:
            page.alpha_composite(image, (x, foot - image.height))
        y += tall
    page = page.resize((page.width * ZOOM, page.height * ZOOM), Image.NEAREST)
    draw = ImageDraw.Draw(page)
    y = 4
    for row, tall in zip(rows, heights, strict=True):
        for x, label, _ in row:
            draw.text((x * ZOOM, (y + tall - 11) * ZOOM), label, fill=INK, font=font)
        y += tall
    return page.convert("RGB")


def render(pages) -> list[Path]:
    """Draw every family from the painted pages."""
    out = []
    for family, module in K.FAMILIES.items():
        items = []
        for piece in module.PIECES:
            w, h = piece.size
            image = _picture(pages, piece.name)
            if family == "trees":
                items += [(f"{piece.name} {season}" if i else f"{piece.name} {w}x{h}", _seasonal(image, season)) for i, season in enumerate(("summer", "autumn", "winter", "spring"))]
            else:
                items.append((f"{piece.name} {w}x{h}", image))
        path = OUT_DIR / f"kit-{family}.png"
        _sheet(items).save(path, optimize=True)
        out.append(path)
    return out


# ---------------------------------------------------------------------------
# tables
# ---------------------------------------------------------------------------

KINDS = {"prop": "stands", "flat": "lies flat", "wall": "wall", "mount": "hangs on a wall", "roof": "roof", "tree": "tree", "vehicle": "stands"}


def fold(names: list[str]) -> list[str]:
    """Names that differ in one word at a time, written once:
    ``car_{red,blue}_{v,n}``."""
    if len(names) == 1:
        return names
    words = [n.split("_") for n in names]
    if len({len(w) for w in words}) == 1:
        columns = [list(dict.fromkeys(col)) for col in zip(*words, strict=True)]
        if math.prod(len(c) for c in columns) == len(names):
            return ["_".join(c[0] if len(c) == 1 else "{" + ",".join(c) + "}" for c in columns)]
        varying = next(i for i, c in enumerate(columns) if len(c) > 1)
        return [out for _, part in groupby(names, key=lambda n: n.split("_")[varying]) for out in fold(list(part))]
    return [out for _, part in groupby(names, key=lambda n: n.count("_")) for out in fold(list(part))]


def _row(names: list[str]) -> str:
    piece = K.PIECES[names[0]]
    w, h = piece.size
    blocks = "" if piece.solid is None else "{2}x{3} at {0}, {1}".format(*piece.solid)
    seats = ", ".join(f"{s.role} {s.x}, {s.y} {s.facing}" for s in piece.seats)
    named = ", ".join(f"`{n}`" for n in fold(names))
    return f"| {named} | {w}x{h} | {KINDS[piece.kind]} | {blocks} | {seats} | {piece.use} |"


def table(family: str) -> str:
    """One family as a Markdown table; pieces alike in all but their name
    share a row."""
    alike: dict[tuple, list[str]] = {}
    for p in K.FAMILIES[family].PIECES:
        alike.setdefault((p.size, p.kind, p.solid, p.seats, p.use), []).append(p.name)
    head = "| Piece | Tiles | It | Blocks | Seats | Use |\n|---|---|---|---|---|---|\n"
    return head + "\n".join(_row(names) for names in alike.values()) + "\n"


def with_tables(text: str) -> str:
    """The README with every table as the registry has it now."""
    def fill(m: re.Match) -> str:
        return f"<!-- kit:{m[1]} -->\n{table(m[1])}<!-- /kit -->"

    return re.sub(r"<!-- kit:(\w+) -->\n.*?<!-- /kit -->", fill, text, flags=re.S)


def write_tables() -> None:
    README.write_text(with_tables(README.read_text()))


if __name__ == "__main__":
    for path in render(M.read_pages()):
        print(f"wrote {path}")
    write_tables()
