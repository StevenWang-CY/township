"""Where people stand.

``emit_spots`` gives every landmark places to be (the talks the layout has
set, doorsteps, benches, tables, counters, a stretch of lawn, a queue) so the
scene never piles a crowd on one door. It runs last, when everything solid is
down, and holds each place to the same three rules: a walker can get there
(``nav.py``), nothing is drawn over their face (``cover.py``), and whoever is
passing can still get by.
"""

from __future__ import annotations

import math
import random

from .canvas import Cell, Landmark, MapCanvas, T, stable_seed
from .civics import GLAZED, polling_landmarks
from .cover import Cover
from .nav import Nav

#: Tried when a spot's cell is taken: the cell, then one or two along.
SHIFTS = (0, 1, -1, 2, -2)
#: Anchors that put something on their cell, solid or not.
OCCUPIED = {"tree", "lamp", "flower", "noticeboard", "brazier", "yardsign"}
LAWN_TYPES = ("park", "plaza", "green")
LAWN_APART, LAWN_MAX, LAWN_MIN = 2.6, 8, 4
QUEUE = 5
#: A street this long gets a place to chat in every quarter.
LONG_STREET = 30
#: The ground a staged talk uses either side of its middle, in texels: two
#: people at arm's length and a neighbour at either elbow.
STAGE = 50
#: How near a talker may be to a door's or anybody else's place.
ELBOW = 23


def _cells(x: float, y: float) -> list[Cell]:
    """Tiles under someone at (x, y); a half-tile x straddles two."""
    return sorted({(math.floor(x), math.floor(y)), (math.floor(x + 0.5), math.floor(y))})


def nearest_landmark(m: MapCanvas, cx: int, cy: int) -> str:
    """The landmark, streets aside, whose rectangle is closest to a tile."""
    def away(lm: Landmark) -> int:
        return max(0, lm.x - cx, cx - (lm.x + lm.w - 1)) + max(0, lm.y - cy, cy - (lm.y + lm.h - 1))

    lms = [lm for lm in m.landmarks.values() if lm.type != "road"]
    return min(lms, key=away).name if lms else ""


def window_columns(m: MapCanvas, front: dict) -> list[int]:
    """Columns under a front's ground-floor windows, read off the wall."""
    door = range(front["door_x"], front["door_x"] + front["door_w"])
    lit = [c for c in range(front["x"], front["x"] + front["w"]) if c not in door and m.get("buildings-base", c, front["door_y"]) in GLAZED]
    return [c for c in lit if c - 1 not in lit]


class SpotPlacer:
    """Checks candidates against the finished canvas and keeps those that
    fit, in order, so a landmark's numbering is stable. A queue's cells are
    ``shared``: it only forms on the day."""

    def __init__(self, m: MapCanvas) -> None:
        self.m = m
        self.nav, self.cover = Nav(m), Cover(m)
        self.taken: set[Cell] = set()
        self.props = {
            (int(a["x"] // T), int(round(a["y"] / T)) - 1) for a in m.anchors if a["props"].get("kind") in OCCUPIED
        }
        self.placed: list[dict] = []

    # -- the rules ---------------------------------------------------------

    def walkable(self, px: float, py: float) -> bool:
        return self.nav.standable(px, py)

    def suits(self, px: float, py: float) -> bool:
        """In plain view, and nobody's only way past."""
        return not self.cover.hidden(px, py) and not self.nav.in_the_way(px, py)

    def free(self, x: float, y: float, shared: bool = False) -> bool:
        return all(
            self.m.cell_free(*c) and c not in self.props and (shared or c not in self.taken)
            and self.walkable((c[0] + 0.5) * T, (c[1] + 0.85) * T)
            for c in _cells(x, y)
        ) and self.suits((x + 0.5) * T, (y + 0.85) * T)

    # -- placing -----------------------------------------------------------

    def emit(self, landmark: str, role: str, x: float, y: float, facing: str, **props) -> None:
        self.taken.update(_cells(x, y))
        # Feet a little inside the cell: on its edge they would read the
        # ground of the next row, which may be a street.
        self.placed.append({"landmark": landmark, "role": role, "px": (x + 0.5) * T, "py": (y + 0.85) * T, "facing": facing, **props})

    def put(self, landmark: str, role: str, x: float, y: float, facing: str, shifts: tuple[int, ...] = SHIFTS, **props) -> bool:
        for dx in shifts:
            if self.free(x + dx, y):
                self.emit(landmark, role, x + dx, y, facing, **props)
                return True
        return False

    def put_seat(self, req: dict, landmark: str) -> bool:
        """An exact place, right against its furniture."""
        px, py = req["px"], req["py"]
        cell = (int(px // T), int(py // T))
        if cell in self.props or not self.walkable(px, py) or self.m.on_street(*cell) or self.cover.hidden(px, py):
            return False
        if any(math.hypot(px - s["px"], py - s["py"]) < 12 for s in self.placed):
            return False
        self.taken.add(cell)
        self.placed.append({"landmark": landmark, "role": req["role"], "px": px, "py": py, "facing": req["facing"]})
        return True

    def pair(self, landmark: str, pair_id: str, x: int, y: int, shifts: tuple[int, ...] = SHIFTS) -> bool:
        """Two people two tiles apart, turned to each other."""
        for dx in shifts:
            cx = x + dx
            if self.free(cx - 1, y) and self.free(cx + 1, y) and self.free(cx, y):
                self.emit(landmark, "chat", cx - 1, y, "face", pair=pair_id, side="a")
                self.emit(landmark, "chat", cx + 1, y, "face", pair=pair_id, side="b")
                self.taken.add((cx, y))
                return True
        return False

    def pair_near(self, landmark: str, pair_id: str, x: int, y: int, radius: int = 6) -> bool:
        ring = sorted(
            ((ox, oy) for oy in range(-radius, radius + 1) for ox in range(-radius, radius + 1)), key=lambda o: (max(abs(o[0]), abs(o[1])), o[1], o[0])
        )
        return any(self.pair(landmark, pair_id, x + ox, y + oy, shifts=(0,)) for ox, oy in ring)

    def stage(self, landmark: str, pair_id: str, x: float, y: int) -> str:
        """A talk the layout has set: two people exactly here, with room for a
        neighbour to stop at either side. Says what is wrong, or nothing."""
        px, py = (x + 0.5) * T, (y + 0.85) * T
        for dx, dy in ((0, 0), (-T, 0), (T, 0), (-STAGE, -10), (STAGE, -10), (-2 * T, 0), (2 * T, 0)):
            if not self.walkable(px + dx, py + dy):
                return f"nobody can stand {dx:+.0f}, {dy:+.0f} of it: {self.nav.why(px + dx, py + dy)}"
        for dx in (-T, 0, T):
            hidden = self.cover.hidden(px + dx, py)
            if hidden:
                return f"{hidden} would hide them"
            if self.nav.in_the_way(px + dx, py):
                return "it is the only way past"
        for s in self.placed:
            if any(math.hypot(px + dx - s["px"], py - s["py"]) < ELBOW for dx in (-T, T)):
                return f"the {s['role']} spot of {s['landmark']} is there"
        self.emit(landmark, "chat", x - 1, y, "face", pair=pair_id, side="a")
        self.emit(landmark, "chat", x + 1, y, "face", pair=pair_id, side="b")
        self.taken.update(_cells(x, y))
        return ""

    def queue(self, start: Cell, *legs: Cell) -> list[Cell]:
        """Up to ``QUEUE`` cells, two tiles apart: from ``start`` along the
        first leg until a street stops it, then round the corner along the
        next. A taken cell slides along."""
        cells: list[Cell] = []
        for step in legs:
            x, y = (cells[-1][0] + step[0], cells[-1][1] + step[1]) if cells else start
            for _ in range(QUEUE - len(cells)):
                if not self.m.inb(x, y) or self.m.on_street(x, y) or (x, y) in self.m.reserved:
                    break
                for dx in SHIFTS:
                    c = (x + dx, y)
                    near = cells and abs(c[0] - cells[-1][0]) + abs(c[1] - cells[-1][1]) < 2
                    if c not in cells and not near and self.free(*c, shared=True):
                        cells.append(c)
                        break
                x, y = x + step[0], y + step[1]
        return cells


def _lawn(m: MapCanvas, placer: SpotPlacer, lm: Landmark) -> None:
    """Scatter people over a park, never closer than ``LAWN_APART``. If the
    park is mostly water the search widens onto its shore."""
    rng = random.Random(stable_seed(lm.name))
    kept: list[Cell] = []
    x0, y0, x1, y1 = lm.x, lm.y, lm.x + lm.w - 1, lm.y + lm.h - 1
    for margin in range(4):
        ring = [
            (x, y)
            for y in range(y0 - margin, y1 + margin + 1) for x in range(x0 - margin, x1 + margin + 1)
            if (margin == 0 or not (x0 - margin < x < x1 + margin and y0 - margin < y < y1 + margin)) and m.is_lawn(x, y)
        ]
        rng.shuffle(ring)
        for cell in ring:
            if len(kept) < LAWN_MAX and all(math.dist(cell, k) >= LAWN_APART for k in kept) and placer.free(*cell):
                kept.append(cell)
                placer.emit(lm.name, "lawn", *cell, "down")
        if len(kept) >= LAWN_MIN:
            return


def _rope(m: MapCanvas, placer: SpotPlacer, front: dict) -> None:
    """``pollrope``: the middle of three clear cells by the polling station's
    door, where the scene may stand a post, a rope and a post on the day. The
    cells either side of the door are for the VOTE sign and the ballot box."""
    left, right = front["door_x"] - 3, front["door_x"] + front["door_w"]
    for row, columns in ((2, (left - 1, right + 1, left, right)), (3, (left, right)), (1, (left - 1, right + 1))):
        for x in columns:
            y = front["door_y"] + row
            if all(placer.free(x + i, y) for i in range(3)):
                m.anchor("pollrope", x + 1, y)
                return


def emit_spots(m: MapCanvas) -> None:
    """``spot`` anchors, all properties strings: ``role``, ``facing`` (up /
    down / left / right, or ``face`` for a pair), ``cap``, ``order`` (unique
    to the landmark; in a queue, the place in line), ``pair`` and ``side``.

    * ``door``: below every front, before anything else;
    * ``chat``: the talks the layout has set (``m.talk``), exactly there. A
      landmark without any gets a pair two rows out from each door, or near
      its middle if it has no front;
    * ``bench`` / ``table`` / ``stall`` / ``platform``: asked for by the
      furniture, exact;
    * ``porch`` either side of a door, ``window`` under each ground-floor
      window: every front;
    * ``lawn``: scattered over parks;
    * ``queue``: the polling place's line on the day, down the walk and
      round the corner or along the front, whichever holds the most people.

    A taken cell slides up to two along, then the spot is dropped."""
    placer = SpotPlacer(m)
    m.nav = placer.nav
    fronts = [(name, i, front) for name, all_ in m.fronts.items() for i, front in enumerate(all_)]
    for name, _, f in fronts:
        if not placer.put(name, "door", f["door_x"] + f["door_w"] / 2 - 0.5, f["door_y"] + 1, "up"):
            print(f"  ! {m.town_id}: nobody can get to the door of {name} at ({f['door_x']}, {f['door_y']})")
    set_: dict[str, int] = {}
    for landmark, x, y in m.talks:
        n = set_[landmark] = set_.get(landmark, -1) + 1
        wrong = placer.stage(landmark, f"{landmark}#{n}", x, y)
        if wrong:
            print(f"  ! {m.town_id}: no talk for {landmark} at ({x}, {y}): {wrong}")

    for req in m.spot_requests:
        exact = "px" in req
        at = (int(req["px"] // T), int(req["py"] // T)) if exact else (math.floor(req["x"]), math.floor(req["y"]))
        landmark = req["landmark"] or nearest_landmark(m, *at)
        if exact:
            placer.put_seat(req, landmark)
        else:
            placer.put(landmark, req["role"], req["x"], req["y"], req["facing"], shifts=(0,) if req.get("exact") else SHIFTS)

    # One role at a time over every front: in a row of narrow shops a porch
    # that slid sideways would take the next shop's window.
    for name, _, f in fronts:
        placer.put(name, "porch", f["door_x"] - 1.5, f["door_y"] + 1, "down")
        placer.put(name, "porch", f["door_x"] + f["door_w"] + 0.5, f["door_y"] + 1, "down")
    for name, _, f in fronts:
        for wx in window_columns(m, f):
            placer.put(name, "window", wx, f["door_y"] + 1, "up", shifts=(0,))
    for name, i, f in fronts:
        if name in set_:
            continue
        at = (f["door_x"], f["door_y"] + 2)
        if not placer.pair(name, f"{name}#{i}", *at):
            placer.pair_near(name, f"{name}#{i}", *at)

    for lm in m.landmarks.values():
        if lm.name in m.fronts or lm.name in set_:
            continue
        cx, cy = lm.x + lm.w // 2, lm.y + lm.h // 2 + 1
        centres = [(cx, cy)]
        if lm.type == "road" and max(lm.w, lm.h) >= LONG_STREET:
            centres = [(lm.x + lm.w * k // 4, cy) if lm.w >= lm.h else (cx, lm.y + lm.h * k // 4 + 1) for k in (1, 2, 3)]
        for i, at in enumerate(centres):
            placer.pair_near(lm.name, f"{lm.name}#{i}", *at)

    for lm in m.landmarks.values():
        if lm.type in LAWN_TYPES:
            _lawn(m, placer, lm)

    for lm in polling_landmarks(m)[:1]:
        for f in m.fronts.get(lm.name, [])[:1]:
            dx, dy, dw = f["door_x"], f["door_y"], f["door_w"]
            lines = (
                placer.queue((dx, dy + 2), (0, 2), (-2, 0)), placer.queue((dx, dy + 2), (0, 2), (2, 0)),
                placer.queue((dx - 1, dy + 1), (-2, 0)), placer.queue((dx + dw, dy + 1), (2, 0)),
            )
            line = max(lines, key=len)
            for c, ahead in zip(line, [(dx, dy), *line], strict=False):  # each faces whoever is next in line
                placer.emit(lm.name, "queue", *c, "up" if ahead[1] < c[1] else "right" if ahead[0] > c[0] else "left")
            _rope(m, placer, f)

    # The queue is numbered first, so its order reads 0.. from the door.
    counts: dict[str, int] = {}
    for s in sorted(placer.placed, key=lambda s: s["role"] != "queue"):
        s["order"] = counts.get(s["landmark"], 0)
        counts[s["landmark"]] = s["order"] + 1
    for s in placer.placed:
        extra = {k: s[k] for k in ("pair", "side") if k in s}
        m.anchor_px("spot", s["px"], s["py"], name=s["landmark"], role=s["role"], facing=s["facing"], cap="1", order=str(s["order"]), **extra)
    m.spot_cells = set(placer.taken)
