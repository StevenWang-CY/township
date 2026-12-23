"""The cover, painted: a street at dusk, and two neighbors' houses whose smoke
opens a quotation mark in the sky.

    python scripts/brand/cover.py <folder>

Everything is painted at one texel to a texel of the town, by the town's own
art kit where the kit has it. ``cover.mjs`` puts the residents in the folder
first, and afterwards lays the soft light and the lettering over the picture.
Writes ``texels.png`` and ``light.json`` (where the lights are) there.
"""

from __future__ import annotations

import json
import math
import random
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts"))

from mapgen import buildings as B  # noqa: E402
from mapgen import halls  # noqa: E402
from mapgen import render_preview as town  # noqa: E402
from mapgen.canvas import MapCanvas  # noqa: E402
from mapgen.kit.brush import INK, RGB, Art, hx, mix, ramp  # noqa: E402
from mapgen.kit.walls import BOARDS, _face  # noqa: E402
from mapgen.painted import _fieldstone  # noqa: E402
from mapgen.tmj import to_tmj  # noqa: E402
from PIL import Image, ImageChops, ImageDraw  # noqa: E402

T = 16
W, H = 640, 320
#: Where walls meet the pavement, the pavement the kerb, the kerb the road.
GROUND = 264
KERB, ROAD = GROUND + 29, GROUND + 33

#: The two houses are measured in units of 3.5 texels: 32 wide, 37 to the
#: ridge, a chimney of 40, and smoke to 64.
UNIT = 3.5
WIDE, CHIMNEY = 32, 9
HOUSES = (24, 164)

LAMPS = (290, 470, 628)
STANCE = {"blue": hx("#4a8fc4"), "amber": hx("#c9782c"), "open": hx("#cfc4cc")}


def u(units: float) -> int:
    return round(units * UNIT)


def ramp_at(stops: list[tuple[float, RGB]], t: float) -> RGB:
    for (a, c), (b, d) in zip(stops, stops[1:], strict=False):
        if t <= b:
            return mix(c, d, (t - a) / (b - a))
    return stops[-1][1]


# -- light ---------------------------------------------------------------------

#: From full in the middle to nothing at the rim.
POOL = Image.radial_gradient("L").point(lambda v: round(255 * max(0.0, 1 - v / 181) ** 1.5))
Lamp = tuple[float, float, float, float, RGB]


def light(ambient: RGB, lamps: list[Lamp]) -> Image.Image:
    """What the evening gives everything, and what each lamp adds."""
    out = Image.new("RGB", (W, H), ambient)
    for cx, cy, rx, ry, colour in lamps:
        glow = POOL.resize((round(rx * 2), round(ry * 2)), Image.BILINEAR)
        tint = Image.merge("RGB", [glow.point(lambda v, k=k: round(v * k / 255)) for k in colour])
        pool = Image.new("RGB", (W, H))
        pool.paste(tint, (round(cx - rx), round(cy - ry)))
        out = ImageChops.add(out, pool)
    return out


def in_light(im: Image.Image, lights: Image.Image) -> Image.Image:
    lit = ImageChops.multiply(im.convert("RGB"), lights)
    lit.putalpha(im.getchannel("A"))
    return lit


def layer(im: Image.Image, x: float, y: float) -> Image.Image:
    out = Image.new("RGBA", (W, H))
    out.paste(im, (round(x), round(y)))
    return out


# -- the sky, and what is far away ---------------------------------------------

SKY = [
    (0.0, hx("#231c2f")), (0.30, hx("#382a44")), (0.52, hx("#5f4258")), (0.68, hx("#94606a")),
    (0.80, hx("#cc8a70")), (0.90, hx("#eab27c")), (1.0, hx("#f6d093")),
]


def sky(rng: random.Random) -> Image.Image:
    im = Image.new("RGBA", (W, H))
    d = ImageDraw.Draw(im)
    for y in range(H):
        d.line((0, y, W, y), fill=(*ramp_at(SKY, min(1, y / (GROUND - 22))), 255))
    for _ in range(46):  # the first stars, but none behind the name
        x, y = rng.randrange(W), int(rng.random() ** 1.7 * 118)
        if not (282 < x < 626 and 30 < y < 128):
            im.putpixel((x, y), (*mix(ramp_at(SKY, y / GROUND), hx("#fbf1dc"), 0.25 + 0.5 * rng.random()), 255))
    return im


def ridge(im: Image.Image, base: float, amp: float, colour: RGB, seed: int, trees: float = 0.0) -> None:
    rng = random.Random(seed)
    a, b, c, _ = (rng.random() * math.tau for _ in range(4))
    d = ImageDraw.Draw(im)
    tops = [base - amp * (0.5 + 0.28 * math.sin(x / 97 + a) + 0.16 * math.sin(x / 41 + b) + 0.06 * math.sin(x / 17 + c)) for x in range(W)]
    for x, top in enumerate(tops):
        d.line((x, round(top), x, H), fill=(*colour, 255))
    x = 0
    while trees and x < W:
        x, tall = x + rng.choice((3, 4, 5, 6, 7)), rng.choice((3, 4, 5, 6))
        y = round(tops[min(x, W - 1)])
        if rng.random() < trees:
            d.ellipse((x - 3, y - tall, x + 3, y + 3), fill=(*colour, 255))


def far_town(im: Image.Image) -> None:
    """A water tower between the houses, and a steeple past them."""
    d = ImageDraw.Draw(im)
    dark, edge = (*hx("#664558"), 255), (*hx("#a8706c"), 255)
    x, y = 151, GROUND - 86
    d.polygon([(x - 9, y), (x, y - 8), (x + 9, y)], fill=dark)
    d.rectangle((x - 9, y, x + 9, y + 9), fill=dark)
    d.polygon([(x - 9, y + 9), (x + 9, y + 9), (x + 3, y + 14), (x - 3, y + 14)], fill=dark)
    d.line((x + 9, y, x + 9, y + 8), fill=edge)
    d.line((x, y - 8, x + 9, y), fill=edge)
    for top, foot in ((-8, -10), (8, 10), (0, 0)):
        d.line((x + top, y + 11, x + foot, y + 70), fill=dark)
    d.line((x - 9, y + 30, x + 9, y + 30), fill=dark)
    x, y = 296, GROUND - 104
    d.line((x, y - 7, x, y), fill=dark)
    d.line((x - 2, y - 5, x + 2, y - 5), fill=dark)
    d.polygon([(x - 6, y + 26), (x, y), (x + 6, y + 26)], fill=dark)
    d.rectangle((x - 7, y + 26, x + 7, y + 90), fill=dark)
    d.polygon([(x - 24, y + 62), (x - 7, y + 46), (x - 7, y + 90), (x - 24, y + 90)], fill=dark)
    d.rectangle((x - 2, y + 32, x + 2, y + 38), fill=(*hx("#f7c678"), 255))
    d.line((x + 1, y + 2, x + 6, y + 26), fill=edge)
    d.line((x + 7, y + 26, x + 7, y + 70), fill=edge)


# -- the two houses --------------------------------------------------------------


def house(stones: int, boards: str) -> tuple[Image.Image, tuple[int, int, int, int]]:
    """A clapboard gable with a fieldstone chimney up its left side. Returns
    the picture, four texels wider than the walls each side, and the glass."""
    w, h, ox = u(WIDE), u(40) + 8, 4
    a = Art(w + 8, h)
    ridge_y, eave, mid = h - u(37), h - u(21), ox + u(16)
    white = BOARDS["white"]

    def roof(x: int) -> float:
        return ridge_y + abs(x + 0.5 - mid)

    for y in range(h):
        for x in range(ox, ox + w):
            if y >= roof(x):
                a.dot(x, y, _face(boards, x, y))
    # a line of shingle, the rake boards, and the shade they throw on the wall
    for x in range(ox + u(CHIMNEY), ox + w + 2):
        for i in range(-3, 9):
            y = round(roof(x)) + i
            if not 0 <= y < min(h, eave + 6):
                continue
            if i < 0:
                a.dot(x, y, ramp("#4b4556", "#5d5768", "#726c7c")[i + 3])
            elif i < 5:
                a.dot(x, y, white[3] if i == 0 else white[2] if i < 4 else white[0])
            elif x < ox + w:
                a.dot(x, y, mix(_face(boards, x, y), hx("#8f8698"), 0.55 - (i - 5) * 0.1))
    for y in range(eave + 4, h - 6):  # the corner board
        for i in range(5):
            a.dot(ox + w - 5 + i, y, white[3] if i == 0 else white[2] if i < 4 else white[0])
    for x in range(ox, ox + w):  # its feet in the ground
        for i in range(6):
            joint = i == 5 or (x + (i // 3) * 5) % 11 == 0
            a.dot(x, h - 6 + i, ramp("#8f887c", "#b7afa0", "#cbc3b2")[2 if i == 0 else 0 if joint else 1])
    # the chimney, whitewashed long ago
    stone, top, cw = _fieldstone(), h - u(40), u(CHIMNEY)
    for y in range(top, h):
        for x in range(cw):
            c = mix(stone.getpixel(((x + stones * 13) % 96, (y + stones * 7) % 112))[:3], hx("#f6eee0"), 0.60)
            c = mix(c, hx("#6d6472"), 0.30) if x > cw - 5 else mix(c, hx("#fff6e4"), 0.35) if x == 0 else c
            a.dot(ox + x, y, c)
        for i in range(4):  # and its shadow on the boards
            if a.solid(ox + cw + i, y):
                a.dot(ox + cw + i, y, mix(a.get(ox + cw + i, y)[:3], hx("#7d7488"), 0.42 - i * 0.09))
    a.slab(ox - 2, top - 1, cw + 4, 6, ramp("#a59d90", "#d8d0c0", "#f1e9d9"))
    a.row(top + 5, ox, ox + cw - 1, hx("#8c8478"))
    # the window: a casing, a head and a sill
    x0, y0, ww, wh = ox + u(11.5), h - u(22), u(9), u(10)
    a.box(x0 - 4, y0 - 4, ww + 8, wh + 8, white[2])
    a.box(x0 - 6, y0 - 7, ww + 12, 4, white[3])
    a.row(y0 - 3, x0 - 5, x0 + ww + 4, white[0])
    a.box(x0 - 6, y0 + wh + 2, ww + 12, 3, white[3])
    a.row(y0 + wh + 5, x0 - 5, x0 + ww + 4, white[0])
    a.col(x0 + ww + 3, y0 - 3, y0 + wh + 2, white[1])
    a.outline(0.66, "s")
    return a.image(), (x0, y0, ww, wh)


CAT = (
    "....#..#....", "....####....", "....####....", ".....##.....", "....####....", "...######...",
    "...######...", "..#######...", "..#######..#", "..#######.##", "..#########.",
)


def glass(lit: bool, w: int, h: int) -> Image.Image:
    """Two sashes of six panes, and whoever is behind them."""
    im = Image.new("RGBA", (w, h))
    d = ImageDraw.Draw(im)
    bar = hx("#a4632e") if lit else hx("#8d8296")
    for y in range(h):
        for x in range(w):
            if lit:
                away = min(1, math.hypot((x - w * 0.52) / (w * 0.62), (y - h * 0.34) / (h * 0.80)))
                c = mix(hx("#fff0bf"), hx("#f0a541"), away**1.3)
                if min(x, w - 1 - x) < 4 + (y / h) ** 2 * 3:  # curtains, tied back
                    c = mix(c, hx("#d98432"), 0.55)
            else:
                c = mix(hx("#4a4260"), hx("#33293f"), y / h)
                if 0 <= x + y * 0.8 - 14 < 4 or 0 <= x + y * 0.8 - 21 < 2:
                    c = mix(c, hx("#b98a92"), 0.35)
            im.putpixel((x, y), (*c, 255))
    if lit:
        for j, row in enumerate(CAT):
            for i, ch in enumerate(row):
                if ch == "#":
                    im.putpixel((w - 17 + i, h - len(CAT) + j), (*hx("#6a3b2b"), 255))
    for x in (w // 3, 2 * w // 3):
        d.line((x, 0, x, h), fill=(*bar, 255))
    for y in (h // 4, 3 * h // 4):
        d.line((0, y, w, y), fill=(*bar, 255))
    d.rectangle((0, h // 2 - 1, w, h // 2 + 1), fill=(*bar, 255))
    d.rectangle((0, 0, w - 1, h - 1), outline=(*mix(bar, INK, 0.25), 255))
    return im


# -- the smoke that opens the quotation --------------------------------------------

#: The line it takes from the flue, in units, and how thick it is along it.
PATH = ((4.5, 24.6), (3.6, 13.0), (11.0, 5.4), (32.5, -0.8))
GIRTH = ((0.0, 2.6), (0.10, 3.6), (0.24, 4.6), (0.40, 4.9), (0.56, 4.3), (0.72, 3.1), (0.86, 1.9), (1.0, 0.5))
SMOKE = (hx("#ae90a6"), hx("#d2bac4"), hx("#efdfd3"), hx("#fff6e7"))
#: Its grain: how far off the line, from where to where.
GRAIN = ((-0.42, 0.16, 0.46), (-0.10, 0.26, 0.62), (0.26, 0.20, 0.44), (-0.34, 0.54, 0.80), (0.10, 0.68, 0.88))


def on_path(t: float) -> tuple[float, float]:
    a = 1 - t
    k = (a**3, 3 * a * a * t, 3 * a * t * t, t**3)
    return sum(w * p[0] for w, p in zip(k, PATH, strict=True)), sum(w * p[1] for w, p in zip(k, PATH, strict=True))


def girth(t: float) -> float:
    for (a, x), (b, y) in zip(GIRTH, GIRTH[1:], strict=False):
        if t <= b:
            return x + (y - x) * (t - a) / (b - a)
    return GIRTH[-1][1]


def smoke(at: float, seed: int) -> Image.Image:
    """Clear where it leaves the flue, full on the shoulder, drawn out to
    nothing: a quotation mark. One soft body, lit from the evening on its
    right, with the grain of its drift cut into it as in a wood engraving."""
    top = GROUND - 64 * UNIT
    masses = []
    for k in range(65):
        t = k / 64
        x, y = on_path(t)
        billow = 1 + 0.075 * math.sin(t * 21 + seed) * (1 - t) + 0.045 * math.sin(t * 43 + seed * 2)
        masses.append((at + x * UNIT, top + y * UNIT, max(0.7, girth(t) * UNIT * billow)))

    def inside(x: int, y: int, right: float, down: float, share: float) -> bool:
        return any(
            (x + 0.5 - mx - right * q) ** 2 + (y + 0.5 - my - down * q) ** 2 <= (q * share) ** 2 for mx, my, q in masses if q * share > 0.6
        )

    im = Image.new("RGBA", (W, H))
    px = im.load()
    for y in range(int(top - 2 * UNIT), int(GROUND - 39 * UNIT)):
        for x in range(int(at - 8), int(at + 36 * UNIT)):
            if inside(x, y, 0, 0, 1):
                lit = 3 if inside(x, y, 0.36, 0.20, 0.56) else 2 if inside(x, y, 0.20, 0.09, 0.80) else 1 if inside(x, y, 0.09, 0.03, 0.92) else 0
                up = (GROUND - 40 * UNIT - y) / UNIT  # hot air is clear before it is white
                px[x, y] = (*SMOKE[lit], max(70, min(255, round(70 + 185 * up / 6.5))))
    for lane, start, end in GRAIN:
        cut = []
        for k in range(160):
            t = start + (end - start) * k / 159
            (x, y), (x2, y2) = on_path(t), on_path(min(1, t + 0.01))
            run = math.hypot(x2 - x, y2 - y) or 1
            off = girth(t) * lane + 0.22 * math.sin(t * 17 + lane * 9 + seed)
            at_px = round(at + (x - (y2 - y) / run * off) * UNIT), round(top + (y + (x2 - x) / run * off) * UNIT)
            tone, clear = px[at_px][:3], px[at_px][3]
            if clear == 255 and tone in SMOKE[1:]:
                cut.append((at_px, SMOKE[SMOKE.index(tone) - 1]))
        for at_px, tone in cut:
            px[at_px] = (*tone, 255)
    return im


# -- the rest of the street --------------------------------------------------------


def street() -> tuple[Image.Image, list[tuple[int, int, int, int]]]:
    """A row from Dover, built by the map builder, and every pane in it."""
    m = MapCanvas("cover", {"landmarks": []}, w=24, h=12)
    foot = 11
    B.shop(m, 1, foot - 5, 4, 6, "bakery", walls="plaster", up="shutter")
    halls.la_finca(m, 5, foot - 6)
    B.shop(m, 14, foot - 7, 5, 8, "grocer", walls="tan", top="brown", door_side="l", floors=2)
    B.shop(m, 19, foot - 5, 5, 6, "barber", top="copper", up="arch")
    known = json.loads((ROOT / "frontend/src/game/windowGids.json").read_text())["windows"]
    panes_of = {w["topLeftGid"]: w["panes"] for w in known}
    im, panes = Image.new("RGBA", (m.w * T, m.h * T)), []
    layers = {ly["name"]: ly for ly in to_tmj(m, "spring")["layers"]}
    for name in ("buildings-base", "buildings-top"):
        for i, raw in enumerate(layers[name]["data"]):
            x, y = i % m.w * T, i // m.w * T
            if raw:
                im.alpha_composite(town.tile_img(raw, "spring"), (x, y))
            panes += [(x + p["x"], y + p["y"], p["w"], p["h"]) for p in panes_of.get(raw & 0x1FFFFFFF, ())]
    return im, panes


def pavement(rng: random.Random) -> Image.Image:
    im = Image.new("RGBA", (W, H))
    d = ImageDraw.Draw(im)
    dark, slab, pale = ramp("#a89f97", "#c6bdb2", "#d8d0c4")
    d.rectangle((0, GROUND, W, KERB), fill=(*slab, 255))
    for y in (GROUND + 9, GROUND + 19):
        d.line((0, y, W, y), fill=(*dark, 255))
        d.line((0, y + 1, W, y + 1), fill=(*pale, 255))
    for row in range(3):
        for x in range(-8 + row * 9, W, 27):
            d.line((x, GROUND + row * 10, x, GROUND + row * 10 + 9), fill=(*dark, 255))
    for _ in range(260):
        im.putpixel((rng.randrange(W), rng.randrange(GROUND, KERB)), (*rng.choice((dark, pale)), 255))
    d.rectangle((0, KERB, W, ROAD - 1), fill=(*hx("#ded5c8"), 255))
    d.line((0, KERB, W, KERB), fill=(*hx("#f3ebdd"), 255))
    d.rectangle((0, ROAD - 2, W, ROAD - 1), fill=(*hx("#8b8286"), 255))
    d.rectangle((0, ROAD, W, H), fill=(*hx("#6b6570"), 255))
    for _ in range(500):
        im.putpixel((rng.randrange(W), rng.randrange(ROAD, H)), (*hx(rng.choice(("#625c67", "#76707b"))), 255))
    return im


def wet_road(im: Image.Image) -> None:
    """What the road keeps of each light: broken lines, wider and fainter as
    they come near."""
    rng = random.Random(9)
    lights = [(x, 9, 0.52) for x in LAMPS]
    lights += [(354, 14, 0.24), (404, 18, 0.26), (490, 18, 0.26), (566, 14, 0.24), (600, 12, 0.24), (HOUSES[0] + u(16), 12, 0.22)]
    for x, reach, strong in lights:
        for y in range(ROAD + 1, H):
            near = (y - ROAD) / (H - ROAD)
            half = reach * (0.35 + 0.5 * near) * rng.uniform(0.45, 1.1)
            off = rng.uniform(-1.5, 1.5) * (1 + 2 * near)
            if y % 2 and rng.random() < 0.6:
                continue
            for xx in range(max(0, round(x + off - half)), min(W, round(x + off + half) + 1)):
                im.putpixel((xx, y), (*mix(im.getpixel((xx, y))[:3], hx("#f6b870"), strong * (1 - near * 0.75)), 255))


# -- the picture ---------------------------------------------------------------------


def person(out: Image.Image, folder: Path, name: str, x: int, y: int, stance: str) -> None:
    """A resident, in the ring they stand in. One who has not decided stands
    in a broken one."""
    for k in range(64):
        a = k / 64 * math.tau
        if math.sin(a) < -0.35 or (stance == "open" and k % 8 > 3):
            continue
        at = round(x + math.cos(a) * 12), round(y - 1 + math.sin(a) * 4)
        out.putpixel(at, (*STANCE[stance], 255))
        if math.sin(a) > 0.2:
            out.putpixel((at[0], at[1] + 1), (*mix(STANCE[stance], INK, 0.3), 255))
    im = Image.open(folder / f"{name}.png").convert("RGBA")
    body = layer(im, x - im.width / 2, y - im.getbbox()[3] + 1)
    out.alpha_composite(in_light(body, light((186, 160, 190), [(lx, GROUND, 80, 70, (110, 72, 36)) for lx in LAMPS])))
    # a thin lit edge on the side of the nearest lamp
    solid = body.getchannel("A").point(lambda v: 255 if v > 200 else 0)
    toward = 1 if min(LAMPS, key=lambda lx: abs(lx - x)) > x else -1
    edge = Image.new("RGBA", (W, H), (*hx("#ffbe7d"), 0))
    edge.putalpha(ImageChops.subtract(solid, ImageChops.offset(solid, -toward, 1)).point(lambda v: 84 if v else 0))
    out.alpha_composite(edge)


def paint(folder: Path) -> None:
    rng = random.Random(11)
    out = sky(rng)
    ridge(out, GROUND - 36, 62, hx("#8d5c6b"), 3)
    ridge(out, GROUND - 26, 44, hx("#74506a"), 8, 0.8)
    far_town(out)
    ridge(out, GROUND - 10, 30, hx("#583f59"), 21, 0.95)

    pools: list[Lamp] = [(x, GROUND + 14, 78, 26, (226, 146, 74)) for x in LAMPS]
    pools.append((HOUSES[0] + u(16), GROUND + 10, 50, 16, (200, 132, 66)))
    out.alpha_composite(in_light(pavement(rng), light((104, 86, 118), pools)))
    wet_road(out)

    glows: list[tuple[float, float, float, float]] = []
    row, panes = street()
    rx, ry = 298, GROUND - row.height
    dusk = light((112, 90, 128), [(x, GROUND - 34, 74, 62, (150, 98, 52)) for x in LAMPS])
    out.alpha_composite(in_light(layer(row, rx, ry), dusk))
    for x, y, w, h in panes:
        x, y, shop = x + rx, y + ry, y + ry > GROUND - 46
        if x >= W or (not shop and random.Random(x // 20 * 1000 + y // 20).random() < 0.42):
            continue  # nobody is home, or nobody is upstairs
        for yy in range(h):
            for xx in range(min(w, W - x)):
                at = (x + xx, y + yy)
                shine = mix(hx("#ffe0a0"), hx("#f2a848"), yy / max(1, h))
                out.putpixel(at, (*mix(out.getpixel(at)[:3], shine, 0.80 if shop else 0.88), 255))
        glows.append((x + w / 2, y + h / 2, w, h))

    for i, x in enumerate(HOUSES):
        out.alpha_composite(smoke(x, 5 + 3 * i))
    for i, x in enumerate(HOUSES):
        art, (wx, wy, ww, wh) = house(i, ("white", "cream")[i])
        ox, oy = x - 4, GROUND - art.height
        out.alpha_composite(in_light(layer(art, ox, oy), light((196, 172, 204), [(LAMPS[0], GROUND - 40, 90, 74, (110, 70, 34))])))
        out.alpha_composite(glass(i == 0, ww, wh), (ox + wx, oy + wy))
    glows.append((HOUSES[0] + u(16), GROUND - u(17), u(9) * 1.5, u(10) * 1.5))

    def stand(im: Image.Image, x: float, y: float, ambient: RGB = (128, 104, 138)) -> None:
        lights = light(ambient, [(lx, GROUND - 10, 70, 60, (150, 100, 56)) for lx in LAMPS])
        out.alpha_composite(in_light(layer(im, x - im.width / 2, y - im.height), lights))

    for x, name in ((150, "shrub"), (127, "azalea"), (267, "shrub"), (HOUSES[1] + u(22), "azalea"), (64, "shrub")):
        stand(town.stamp_img(name, "spring"), x, GROUND + 5)
    stand(town.stamp_img("bench", "spring"), 520, GROUND + 14)
    lamp = town.prop_art("lamp")
    for x in LAMPS:
        stand(lamp, x, GROUND + 12, (150, 126, 160))

    person(out, folder, "speaker", 137, GROUND + 19, "blue")
    person(out, folder, "listener", 165, GROUND + 19, "open")
    for k in range(8):  # a point, on its way from one to the other
        t = k / 7
        at = round(144 + t * 9), round(GROUND - 4 - math.sin(0.5 + t * 1.5) * 5)
        out.putpixel(at, (*mix(out.getpixel(at)[:3], hx("#7fc0ee"), 0.10 + 0.55 * t), 255))
    for at, c in (((154, GROUND - 8), "#f2fbff"), ((154, GROUND - 9), "#bfe3fa"), ((155, GROUND - 8), "#bfe3fa")):
        out.putpixel(at, (*hx(c), 255))
    person(out, folder, "three_a", 352, GROUND + 20, "amber")
    person(out, folder, "three_b", 377, GROUND + 17, "blue")
    person(out, folder, "three_c", 402, GROUND + 21, "open")
    person(out, folder, "reader", 520, GROUND + 13, "amber")
    person(out, folder, "friend", 563, GROUND + 19, "blue")
    person(out, folder, "walker", 590, GROUND + 21, "open")

    out.convert("RGB").save(folder / "texels.png")
    lights = {"lamps": [[x, GROUND + 18 - lamp.height] for x in LAMPS], "windows": glows, "point": [154.5, GROUND - 7.5]}
    (folder / "light.json").write_text(json.dumps(lights))


if __name__ == "__main__":
    paint(Path(sys.argv[1]))
