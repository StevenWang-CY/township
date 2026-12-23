"""Where something is, as a picture in black and white.

``Ground`` lays its materials through these: a street is a mask, its kerb the
rim of that mask, its gutter the texel inside the rim.
"""

from __future__ import annotations

from PIL import Image, ImageChops


class Mask:
    """Where something is. ``|`` joins, ``-`` cuts away, ``&`` keeps both."""

    __slots__ = ("im",)

    def __init__(self, im: Image.Image) -> None:
        self.im = im

    def __or__(self, other: Mask) -> Mask:
        return Mask(ImageChops.lighter(self.im, other.im))

    def __and__(self, other: Mask) -> Mask:
        return Mask(ImageChops.darker(self.im, other.im))

    def __sub__(self, other: Mask) -> Mask:
        return Mask(ImageChops.darker(self.im, ImageChops.invert(other.im)))

    def moved(self, dx: int, dy: int) -> Mask:
        """Shifted by texels; what comes in is empty."""
        out = Image.new("L", self.im.size, 0)
        out.paste(self.im, (dx, dy))
        return Mask(out)

    def slid(self, dx: int, dy: int) -> Mask:
        """The same, but whatever is cut by the edge of the picture runs on
        past it."""
        out = self.im.copy()
        w, h = self.im.size
        out.paste(self.im, (dx, dy))
        if dy > 0:
            out.paste(self.im.crop((0, 0, w, 1)).resize((w, dy)), (dx, 0))
        elif dy < 0:
            out.paste(self.im.crop((0, h - 1, w, h)).resize((w, -dy)), (dx, h + dy))
        return Mask(out)

    def _step(self, grow: bool, square: bool) -> Mask:
        pick = ImageChops.lighter if grow else ImageChops.darker
        out = self.im
        ways = ((1, 0), (-1, 0), (0, 1), (0, -1)) + (((1, 1), (-1, 1), (1, -1), (-1, -1)) if square else ())
        for dx, dy in ways:
            near = self.im.copy()  # the edge of the picture is not an edge
            near.paste(self.im, (dx, dy))
            out = pick(out, near)
        return Mask(out)

    def grown(self, texels: int) -> Mask:
        out = self
        for i in range(texels):
            out = out._step(True, i % 2 == 1)
        return out

    def shrunk(self, texels: int) -> Mask:
        out = self
        for i in range(texels):
            out = out._step(False, i % 2 == 1)
        return out

    def rings(self, n: int) -> list[Mask]:
        """Its rim, a texel at a time from the outside in, and the rest."""
        out, now = [], self
        for i in range(n):
            inner = now._step(False, i % 2 == 1)
            out.append(now - inner)
            now = inner
        return [*out, now]
