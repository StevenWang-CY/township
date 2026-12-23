"""The election's own furniture, worked out from the scenario.

``emit_civic`` puts up to two yard signs on the front lawn of every dwelling,
finds the polling station and dresses its front, and stands a brazier in the
first park for results night. It runs after the layout, when everything solid
is down, and before ``spots.py`` sends people anywhere.
"""

from __future__ import annotations

import re

from . import kit as K
from .canvas import Cell, Landmark, MapCanvas, T
from .dressing import place

#: Wall tiles with a window in them.
GLAZED = frozenset(g for name, p in K.PIECES.items() if name.startswith(("win_", "front_")) and p.art.panes for _, _, g in K.STAMPS[name].cells())
#: Yard signs keep this far from each other, in tiles: one to a neighbour.
SIGNS_APART = 3


def polling_landmarks(m: MapCanvas) -> list[Landmark]:
    """Landmarks that host the vote: those the town file marks with
    ``"role": "polling_place"``, else ``civic`` ones, else a town hall."""
    lms = list(m.landmarks.values())
    return (
        [lm for lm in lms if str(lm.raw.get("role", "")).lower() == "polling_place"]
        or [lm for lm in lms if lm.type == "civic"]
        or [lm for lm in lms if re.search(r"town hall|municipal", lm.name, re.I)]
    )


def _signs(m: MapCanvas) -> None:
    """``yardsign``: on the grass between a front door and the street, where
    people put them, each with a ``seat`` that survives rebuilds."""
    taken: list[Cell] = []
    keep = m.promised()
    for home in m.homes:
        x, foot, w = home["x"], home["y"] + home["h"], home["w"]
        lawn = [
            (cx, cy) for cy in range(foot - 1, foot + 4) for cx in range(x - 2, x + w + 2)
            if m.is_lawn(cx, cy) and (cx, cy) not in keep and (cx, cy) not in m.reserved and m.bare(cx, cy - 1)
            and not m.collided((cx + 0.5) * T, (cy + 0.5) * T)
        ]

        def liking(c: Cell, door: int = home["door_x"], foot: int = foot) -> tuple:
            kerb = any(c2 in m.paved for c2 in ((c[0], c[1] + 1), (c[0], c[1] + 2)))
            return not kerb, abs(abs(c[0] - door - 0.5) - 3), abs(c[1] - foot - 1), c

        up = 0
        for c in sorted(lawn, key=liking):
            if up < (2 if w >= 6 else 1) and all(abs(c[0] - o[0]) + abs(c[1] - o[1]) >= SIGNS_APART + (abs(c[1] - o[1]) < 2) for o in taken):
                m.anchor("yardsign", *c, seat=str(len(taken)), home=home["landmark"])
                m.collide(c[0] + 0.25, c[1] + 0.65, 0.5, 0.3)
                taken.append(c)
                up += 1


def _polls(m: MapCanvas) -> None:
    """``pollplace``, two ``banner`` and a ``bunting`` span on the front."""
    for lm in polling_landmarks(m)[:1]:
        fronts = m.fronts.get(lm.name)
        if not fronts:
            print(f"  ! polling place {lm.name!r} has no building front; skipped")
            continue
        front = fronts[0]
        dx, wall = front["door_x"], front["wall_row"]
        m.anchor("pollplace", dx + front["door_w"] / 2 - 0.5, front["door_y"] + 1, name=lm.name)
        left, right = front["hang"] or (dx - 1, dx + front["door_w"])
        for step, bx in ((-1, left), (1, right)):  # beside the door, but not over a window
            while front["x"] < bx + step < front["x"] + front["w"] - 1 and m.get("buildings-base", bx, wall) in GLAZED:
                bx += step
            m.anchor("banner", bx, wall + 1, name=lm.name, mount="facade")
        m.anchor("bunting", front["x"] + front["w"] / 2 - 0.5, wall, name=lm.name, span=str(front["w"]))


def _fire(m: MapCanvas) -> None:
    """``brazier``: where the layout says (``m.fire``), else near the middle
    of the first park."""
    for lm in [lm for lm in m.landmarks.values() if lm.type == "park"][:1]:
        cx, cy = lm.x + lm.w // 2, lm.y + lm.h // 2
        tries = [m.fire] if m.fire else [(cx + ox, cy + oy) for ox, oy in ((0, 2), (2, 2), (-2, 2), (0, -2), (3, 0), (-3, 0), (0, 3), (4, 2), (-4, 2))]
        for c in tries:
            if m.placeable(*c, m.promised()):
                place(m, "brazier", *c, lm.name)
                m.anchor("brazier", *c, name=lm.name)
                return
        print(f"  ! {m.town_id}: no room for the brazier in {lm.name}")


def emit_civic(m: MapCanvas) -> None:
    _signs(m)
    _polls(m)
    _fire(m)
