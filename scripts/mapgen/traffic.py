"""Lanes and stop lines, worked out from the streets a layout lists.

Traffic keeps right: every street has a lane each way, a quarter of its width
in from either kerb (``RoadSeg.lanes``, ``Curve.lanes``). A lane is a line
from one end of the street to the other in driving order, straight or bent;
``through`` marks those that enter and leave the map. A stop line lies two
texels before every zebra a lane crosses, and is ``signal`` when a traffic
light stands at that junction. Everything is in texels.
"""

from __future__ import annotations

import math

from .canvas import MapCanvas, T


def emit_traffic(m: MapCanvas) -> None:
    m.traffic = []
    lights = [(a["x"] / T, a["y"] / T) for a in m.anchors if a["props"].get("kind") == "signal"]

    def lit(junction: tuple[int, int, int, int]) -> bool:
        x0, y0, x1, y1 = junction
        return any(x0 - 2 <= x <= x1 + 3 and y0 - 4 <= y <= y1 + 3 for x, y in lights)

    bands = m.crosswalk_bands()
    for seg in m.road_segs:
        first, last = seg.lanes
        across = seg.orient == "h"
        lo, hi = seg.a0 * T, (seg.a1 + 1) * T
        # an east-west street runs west on its north side; a north-south one
        # runs south on its west side
        for heading, at in (("e", last), ("w", first)) if across else (("s", first), ("n", last)):
            ends = [(lo, at), (hi, at)] if across else [(at, lo), (at, hi)]
            back = heading in "wn"
            m.traffic.append({
                "kind": "lane", "dir": heading, "road": f"{seg.orient}{seg.c}",
                "through": lo <= T and hi >= (m.w if across else m.h) * T - T,
                "points": ends[::-1] if back else ends,
            })
            # stop before the near edge of the band: its west side going east
            before = {"e": "w", "w": "e", "s": "n", "n": "s"}[heading]
            for junction, side, band in bands:
                if side != before:
                    continue
                along = band[0][0] if across else band[0][1]
                span = (junction[1], junction[3]) if across else (junction[0], junction[2])
                if not (seg.a0 <= along <= seg.a1 and span[0] <= seg.c and seg.c + seg.width - 1 <= span[1]):
                    continue
                stop = (along + 1) * T + 2 if back else along * T - 2
                m.traffic.append({
                    "kind": "stopline", "axis": seg.orient, "dir": heading, "signal": lit(junction),
                    "x": stop if across else at, "y": at if across else stop,
                })

    for street in m.curves:
        across = street.orient == "h"
        far, near = street.lanes  # to the left and to the right of the line
        along, back = ("e", "w") if across else ("s", "n")
        if street.oneway:
            lanes = [(street.oneway, lane if street.oneway == along else lane[::-1]) for lane in (near, far)]
        else:
            lanes = [(along, near), (back, far[::-1])]
        for heading, points in lanes:
            axis = 0 if across else 1
            ends = sorted((points[0][axis], points[-1][axis]))
            m.traffic.append({
                "kind": "lane", "dir": heading, "road": street.name,
                "through": ends[0] <= T and ends[1] >= (m.w if across else m.h) * T - T, "points": thinned(points),
            })
            for at in street.crossings:
                x, y = _where(points, axis, (at + 1.6) * T + 2 if heading in "wn" else at * T - 2)
                signal = any(abs(lx - x / T) < 5 and abs(ly - y / T) < 6 for lx, ly in lights)
                m.traffic.append({"kind": "stopline", "axis": street.orient, "dir": heading, "signal": signal, "x": x, "y": y})


def _where(points: list[tuple[float, float]], axis: int, at: float) -> tuple[float, float]:
    """The point of a lane whose x (``axis`` 0) or y (1) is ``at``."""
    for a, b in zip(points, points[1:], strict=False):
        lo, hi = sorted((a[axis], b[axis]))
        if lo <= at <= hi and hi > lo:
            t = (at - a[axis]) / (b[axis] - a[axis])
            return a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t
    return min(points, key=lambda p: abs(p[axis] - at))


def thinned(points: list[tuple[float, float]], slack: float = 0.4) -> list[tuple[float, float]]:
    """The same line with fewer points, never more than ``slack`` texels off."""
    if len(points) < 3:
        return list(points)
    (ax, ay), (bx, by) = points[0], points[-1]
    d = math.hypot(bx - ax, by - ay) or 1
    off = [abs((x - ax) * (by - ay) - (y - ay) * (bx - ax)) / d for x, y in points]
    k = max(range(len(points)), key=off.__getitem__)
    if off[k] <= slack:
        return [points[0], points[-1]]
    return [*thinned(points[:k + 1], slack)[:-1], *thinned(points[k:], slack)]
