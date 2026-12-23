"""The kit's hand: ramps, and a small canvas that paints like the residents.

Everything in ``scripts/mapgen/kit`` is drawn in *final* colours, at one
texel to the resident's texel (16 px is a metre). The rules are the ones
``frontend/src/game/people/painter.ts`` keeps for the cast, so a person and
the bench under them look drawn by the same hand:

* three steps to a material: a cool shadow, a base, a warm light;
* light falls from the upper left, so the top and the left edge catch it and
  the bottom and the right edge lose it;
* the silhouette is closed at the end by one texel of ink, tinted by
  whatever it borders;
* nothing is dithered. A contact shadow is one flat translucent step.
"""

from __future__ import annotations

from collections.abc import Callable, Iterable, Sequence

T = 16
RGB = tuple[int, int, int]
RGBA = tuple[int, int, int, int]
#: shadow, base, light
Ramp = tuple[RGB, RGB, RGB]
EMPTY: RGBA = (0, 0, 0, 0)


def hx(value: str) -> RGB:
    return int(value[1:3], 16), int(value[3:5], 16), int(value[5:7], 16)


def ramp(*steps: str) -> tuple[RGB, ...]:
    return tuple(hx(s) for s in steps)


def mix(a: RGB, b: RGB, t: float) -> RGB:
    return tuple(round(x + (y - x) * t) for x, y in zip(a, b, strict=True))  # type: ignore[return-value]


#: The aubergine every outline sinks toward.
INK: RGB = hx("#2b2230")
#: What an object keeps of the light under it.
SHADE: RGBA = (*hx("#34283a"), 78)


def sink(c: RGB, t: float = 0.7) -> RGB:
    """A material's own outline: its colour, sunk into ink."""
    return mix(c, INK, t)


class Art:
    """A picture in progress."""

    def __init__(self, w: int, h: int) -> None:
        self.w, self.h = w, h
        self.px: list[RGBA] = [EMPTY] * (w * h)
        #: Glass that lights up after dark: one entry to a window, each a
        #: list of (x, y, w, h) panes.
        self.panes: list[list[tuple[int, int, int, int]]] = []

    # -- single texels --------------------------------------------------------

    def get(self, x: int, y: int) -> RGBA:
        return self.px[y * self.w + x] if 0 <= x < self.w and 0 <= y < self.h else EMPTY

    def dot(self, x: int, y: int, c: RGB | RGBA | None) -> None:
        if c is None or not (0 <= x < self.w and 0 <= y < self.h):
            return
        self.px[y * self.w + x] = c if len(c) == 4 else (*c, 255)  # type: ignore[assignment]

    def solid(self, x: int, y: int) -> bool:
        return self.get(x, y)[3] == 255

    # -- strokes and shapes -----------------------------------------------------

    def row(self, y: int, x0: int, x1: int, c: RGB | RGBA) -> None:
        for x in range(x0, x1 + 1):
            self.dot(x, y, c)

    def col(self, x: int, y0: int, y1: int, c: RGB | RGBA) -> None:
        for y in range(y0, y1 + 1):
            self.dot(x, y, c)

    def box(self, x: int, y: int, w: int, h: int, c: RGB | RGBA) -> None:
        for yy in range(y, y + h):
            self.row(yy, x, x + w - 1, c)

    def slab(self, x: int, y: int, w: int, h: int, r: Sequence[RGB]) -> None:
        """A lit block: light along the top and left, shadow below and right."""
        self.box(x, y, w, h, r[1])
        self.col(x + w - 1, y, y + h - 1, r[0])
        self.row(y + h - 1, x, x + w - 1, r[0])
        self.row(y, x, x + w - 2, r[2])
        self.col(x, y, y + h - 2, r[2])

    def line(self, x0: int, y0: int, x1: int, y1: int, c: RGB | RGBA) -> None:
        n = max(abs(x1 - x0), abs(y1 - y0), 1)
        for i in range(n + 1):
            self.dot(round(x0 + (x1 - x0) * i / n), round(y0 + (y1 - y0) * i / n), c)

    def where(self, inside: Callable[[float, float], bool], paint: Callable[[int, int], RGB | RGBA | None]) -> None:
        """Paint every texel whose centre is inside a shape."""
        for y in range(self.h):
            for x in range(self.w):
                if inside(x + 0.5, y + 0.5):
                    self.dot(x, y, paint(x, y))

    def disc(self, cx: float, cy: float, rx: float, ry: float, c: RGB | RGBA) -> None:
        self.where(lambda x, y: ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1.0, lambda x, y: c)

    def ball(self, cx: float, cy: float, rx: float, ry: float, r: Sequence[RGB]) -> None:
        """A rounded form in three or more steps, lit from the upper left."""

        def tone(x: int, y: int) -> RGB:
            u, v = (x + 0.5 - cx) / rx, (y + 0.5 - cy) / ry
            lit = (-0.55 * u - 0.75 * v + 1) / 2
            return r[max(0, min(len(r) - 1, int(lit * len(r))))]

        self.where(lambda x, y: ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1.0, tone)

    def letters(self, rows: Sequence[str], colours: dict[str, RGB | RGBA], x: int = 0, y: int = 0) -> None:
        """A drawing typed as text, one character per texel."""
        for dy, line in enumerate(rows):
            for dx, ch in enumerate(line):
                if ch in colours:
                    self.dot(x + dx, y + dy, colours[ch])

    # -- whole-picture passes ---------------------------------------------------

    def outline(self, t: float = 0.7, skip: str = "") -> None:
        """Close the silhouette with one texel of ink, tinted by its border.
        ``skip`` leaves sides open (``"s"``: a wall that meets the ground)."""
        ring: list[tuple[int, int, RGB]] = []
        for y in range(self.h):
            for x in range(self.w):
                if self.solid(x, y):
                    continue
                for dx, dy, side in ((0, 1, "n"), (-1, 0, "e"), (1, 0, "w"), (0, -1, "s")):
                    if side not in skip and self.solid(x + dx, y + dy):
                        ring.append((x, y, sink(self.get(x + dx, y + dy)[:3], t)))
                        break
        for x, y, c in ring:
            self.dot(x, y, c)

    def ground(self, x0: int, x1: int, y: int, rows: int = 2, c: RGBA = SHADE) -> None:
        """The contact shadow under something ``x0..x1`` wide that stands on
        row ``y``: laid only where nothing is painted, narrower below."""
        for i in range(rows):
            for x in range(x0 + i, x1 + 1 - i + (1 if i == 0 else 0)):
                if self.get(x, y + i)[3] == 0:
                    self.dot(x, y + i, c)

    def lay(self, other: Art, x: int, y: int) -> None:
        for yy in range(other.h):
            for xx in range(other.w):
                c = other.get(xx, yy)
                if c[3] == 255 or (c[3] and self.get(x + xx, y + yy)[3] == 0):
                    self.dot(x + xx, y + yy, c)
        self.panes += [[(x + px, y + py, w, h) for px, py, w, h in window] for window in other.panes]

    def mirrored(self) -> Art:
        out = Art(self.w, self.h)
        for y in range(self.h):
            for x in range(self.w):
                out.px[y * self.w + (self.w - 1 - x)] = self.px[y * self.w + x]
        return out

    def recolour(self, table: dict[RGB, RGB]) -> Art:
        out = Art(self.w, self.h)
        out.px = [(*table.get(p[:3], p[:3]), p[3]) if p[3] else p for p in self.px]
        return out

    def image(self):
        from PIL import Image

        img = Image.new("RGBA", (self.w, self.h))
        img.putdata(self.px)
        return img


def lattice(seed: int, cells_x: int, cells_y: int) -> Callable[[float, float], float]:
    """Smooth value noise over the unit square, 0..1, the same everywhere."""
    state = seed & 0x7FFFFFFF or 1
    grid: list[float] = []
    for _ in range((cells_x + 2) * (cells_y + 2)):
        state = (state * 48271) % 2147483647
        grid.append(state / 2147483647)

    def at(u: float, v: float) -> float:
        x, y = max(0.0, u) * cells_x, max(0.0, v) * cells_y
        i, j = min(cells_x, int(x)), min(cells_y, int(y))
        fx, fy = x - i, y - j
        fx, fy = fx * fx * (3 - 2 * fx), fy * fy * (3 - 2 * fy)
        w = cells_x + 2
        a = grid[j * w + i] * (1 - fx) + grid[j * w + i + 1] * fx
        b = grid[(j + 1) * w + i] * (1 - fx) + grid[(j + 1) * w + i + 1] * fx
        return a * (1 - fy) + b * fy

    return at


def ellipse(cx: float, cy: float, rx: float, ry: float) -> Callable[[float, float], bool]:
    return lambda x, y: ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1.0


def arched(cx: float, spring: float, rx: float, ry: float, foot: float) -> Callable[[float, float], bool]:
    """A door or a window with a round head: upright from ``foot`` to where
    the arch springs, then half an ellipse."""
    head = ellipse(cx, spring, rx, ry)
    return lambda x, y: abs(x - cx) <= rx and y <= foot and (y >= spring or head(x, y))


def polygon(points: Iterable[tuple[float, float]]) -> Callable[[float, float], bool]:
    pts = list(points)

    def inside(x: float, y: float) -> bool:
        hit = False
        j = len(pts) - 1
        for i in range(len(pts)):
            (xi, yi), (xj, yj) = pts[i], pts[j]
            if (yi > y) != (yj > y) and x < (xj - xi) * (y - yi) / (yj - yi) + xi:
                hit = not hit
            j = i
        return hit

    return inside
