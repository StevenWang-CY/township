#!/usr/bin/env python3
"""Turn the film's frames into the README's moving picture.

Animated WebP: full colour, and about a sixth of what the same film takes as a
GIF. Quality steps down until it fits the README's budget.
"""

from __future__ import annotations

import sys
from pathlib import Path

from PIL import Image

MAX_BYTES = 6 * 1024 * 1024


def main() -> int:
    if len(sys.argv) != 4:
        print("usage: make_film.py <frames-dir> <output.webp> <fps>", file=sys.stderr)
        return 2
    paths = sorted(Path(sys.argv[1]).glob("*.png"))
    output = Path(sys.argv[2])
    if not paths:
        print(f"make_film: no frames in {sys.argv[1]}", file=sys.stderr)
        return 1
    frames = [Image.open(p).convert("RGB") for p in paths]
    for quality in (74, 62, 50, 40):
        frames[0].save(
            output,
            save_all=True,
            append_images=frames[1:],
            duration=round(1000 / float(sys.argv[3])),
            loop=0,
            quality=quality,
            method=4,
            kmin=9,
            kmax=60,
        )
        size = output.stat().st_size
        print(f"make_film: {len(frames)} frames, quality {quality}, {size / 1024 / 1024:.2f} MiB")
        if size <= MAX_BYTES:
            return 0
    print("make_film: still over the 6 MiB README budget", file=sys.stderr)
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
