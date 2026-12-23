#!/usr/bin/env python3
"""The Township grade: one designed palette for both tile sheets.

The vendored tileset is drawn in saturated game greens, a periwinkle blue and
violet outlines. Beside warm paper that reads as neon. This module maps every
colour the two sheets contain onto one harmonised palette, exactly (a finite
colour-to-colour table, never a filter over the picture), so the runtime and
every baked preview agree to the texel.

The palette is shaped in OKLCH, where equal steps look equal, by material:

* greens (hedges, crops, ivy) lose about half their chroma, and their ramp is
  hue-shifted: lights lean toward new leaves, shades toward bottle green;
* the periwinkle water and glass turn to a quiet river blue;
* violet outlines and shadows sink into warm ink with a little plum left;
* brick, roofs and cloth settle into terracotta; plaster and wood into cream
  and oak, one step lighter so figures read against them;
* neutral greys warm toward the paper, and asphalt opens up from near-black
  so the people crossing it stay the darkest thing on the street.

Lawns and canopies are not graded here: ``seasons.py`` paints those per season
from explicit ramps, in the same space.

Run directly to print the table:
    python3 -m scripts.mapgen.grade
"""

from __future__ import annotations

import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

RGB = tuple[int, int, int]
LCH = tuple[float, float, float]


# ---------------------------------------------------------------------------
# OKLCH (Björn Ottosson's OKLab in polar form; hue in degrees)
# ---------------------------------------------------------------------------


def _to_linear(v: int) -> float:
    c = v / 255
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def _from_linear(v: float) -> int:
    c = max(0.0, min(1.0, v))
    c = 12.92 * c if c <= 0.0031308 else 1.055 * c ** (1 / 2.4) - 0.055
    return max(0, min(255, round(c * 255)))


def rgb_to_lch(rgb: RGB) -> LCH:
    r, g, b = (_to_linear(v) for v in rgb)
    l_ = (0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b) ** (1 / 3)
    m_ = (0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b) ** (1 / 3)
    s_ = (0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b) ** (1 / 3)
    lightness = 0.2104542553 * l_ + 0.7936177850 * m_ - 0.0040720468 * s_
    a = 1.9779984951 * l_ - 2.4285922050 * m_ + 0.4505937099 * s_
    bb = 0.0259040371 * l_ + 0.7827717662 * m_ - 0.8086757660 * s_
    return lightness, math.hypot(a, bb), math.degrees(math.atan2(bb, a)) % 360


def _lch_to_linear(lch: LCH) -> tuple[float, float, float]:
    lightness, chroma, hue = lch
    a = chroma * math.cos(math.radians(hue))
    b = chroma * math.sin(math.radians(hue))
    l_ = (lightness + 0.3963377774 * a + 0.2158037573 * b) ** 3
    m_ = (lightness - 0.1055613458 * a - 0.0638541728 * b) ** 3
    s_ = (lightness - 0.0894841775 * a - 1.2914855480 * b) ** 3
    return (
        4.0767416621 * l_ - 3.3077115913 * m_ + 0.2309699292 * s_,
        -1.2684380046 * l_ + 2.6097574011 * m_ - 0.3413193965 * s_,
        -0.0041960863 * l_ - 0.7034186147 * m_ + 1.7076147010 * s_,
    )


def lch_to_rgb(lch: LCH) -> RGB:
    """Nearest sRGB colour: chroma is pulled in until the colour fits."""
    lightness, chroma, hue = max(0.0, min(1.0, lch[0])), max(0.0, lch[1]), lch[2] % 360
    linear = _lch_to_linear((lightness, chroma, hue))
    for _ in range(32):
        if all(-0.001 <= v <= 1.001 for v in linear):
            break
        chroma *= 0.94
        linear = _lch_to_linear((lightness, chroma, hue))
    r, g, b = (_from_linear(v) for v in linear)
    return r, g, b


# ---------------------------------------------------------------------------
# the grade
# ---------------------------------------------------------------------------


#: Chroma is untouched below the knee and can never exceed knee + headroom.
KNEE = 0.10
HEADROOM = 0.045


def _smooth(lo: float, hi: float, x: float) -> float:
    t = max(0.0, min(1.0, (x - lo) / (hi - lo)))
    return t * t * (3 - 2 * t)


def _near_hue(hue: float, centre: float, half: float, soft: float) -> float:
    """1 inside ``half`` degrees of ``centre``, easing to 0 over ``soft``."""
    d = abs((hue - centre + 180) % 360 - 180)
    return 1.0 - _smooth(half, half + soft, d)


def _turn(hue: float, target: float, weight: float) -> float:
    return (hue + ((target - hue + 180) % 360 - 180) * weight) % 360


def grade(rgb: RGB) -> RGB:
    """The graded colour of one sheet colour."""
    light, chroma, hue = rgb_to_lch(rgb)
    coloured = _smooth(0.035, 0.07, chroma)
    green = _near_hue(hue, 132, 26, 14) * coloured
    river = _near_hue(hue, 268, 22, 14) * _smooth(0.09, 0.12, chroma)
    glass = _near_hue(hue, 188, 16, 14) * _smooth(0.05, 0.08, chroma)
    brick = _near_hue(hue, 28, 24, 14) * coloured
    oak = _near_hue(hue, 68, 22, 12) * coloured
    plum = _near_hue(hue, 310, 45, 20) * (1 - _smooth(0.55, 0.7, light)) * (1 - river)
    neutral = (1 - coloured) * (1 - plum)

    out_l, out_c, out_h = light, chroma, hue
    if green:
        out_l += (0.055 + light * 0.885 - light) * green
        tamed = 0.108 * math.tanh(chroma / 0.108 * 0.86) * (0.80 + 0.28 * _smooth(0.35, 0.75, light))
        out_c += (tamed - chroma) * green
        out_h = _turn(out_h, 116 + 32 * (1 - _smooth(0.42, 0.86, light)), green)
    if river:
        out_l += (light * 0.95 + 0.012 - light) * river
        out_c += (0.066 - chroma) * river
        out_h = _turn(out_h, 226, river)
    if glass:
        out_l += (light * 0.97 - light) * glass
        out_c += (chroma * 0.62 - chroma) * glass
        out_h = _turn(out_h, 207, 0.6 * glass)
    if brick:
        out_l += 0.018 * brick
        out_c += (chroma * 0.84 - chroma) * brick
        out_h = _turn(out_h, 38, 0.6 * brick)
        # Mortar glints were bubble-gum pink: let the brightest go to clay.
        glint = _smooth(0.70, 0.78, light) * brick
        out_c += (0.055 - out_c) * glint
        out_h = _turn(out_h, 58, glint)
    if oak:
        out_l += 0.016 * oak
        out_c += (chroma * 0.76 - chroma) * oak
        out_h = _turn(out_h, 74, 0.35 * oak)
    if plum:
        out_l += 0.012 * plum
        out_c += (min(chroma, 0.030) - chroma) * plum
        out_h = _turn(out_h, 350, 0.6 * plum)
    if neutral:
        out_c += (min(0.028, chroma * 0.7 + 0.010) - chroma) * 0.8 * neutral
        out_h = _turn(out_h, 78, 0.6 * neutral)
        # Asphalt sits in a narrow band of lightness: lift that band only.
        asphalt = 1.0 - _smooth(0.022, 0.052, abs(light - 0.436))
        out_l += (0.105 * asphalt + 0.012 * _smooth(0.68, 0.8, light)) * neutral
    # Nothing in town shouts: a soft knee bends every hot accent back.
    if out_c > KNEE:
        out_c = KNEE + HEADROOM * math.tanh((out_c - KNEE) / HEADROOM)
    return lch_to_rgb((out_l, out_c, out_h))


if __name__ == "__main__":
    from mapgen import seasons

    for src, dst in seasons.GRADE:
        print(f"{seasons.hex_of(src)} -> {seasons.hex_of(dst)}")
