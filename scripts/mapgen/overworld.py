#!/usr/bin/env python3
"""The District Atlas: a scenario's towns and the country between them, as an
illustrated map.

Hills and woods are drawn small, roads and rails as thin lines, and each town
as the few buildings anybody would know it by, standing at their real size
behind their own street. ``atlas_land.py`` says where everything is and paints
the country, ``atlas_ink.py`` has its small drawings, ``atlas_towns.py`` builds
the towns. In the season of the scenario's decision day, written to
``frontend/public/assets/maps/<scenario>/``:

- ``overworld.png``          960x608, and ``@2x`` with each texel doubled
- ``overworld-clouds.png``   cloud shadows, and ``@2x``; they tile both ways,
                             so the page can drift them
- ``overworld-sites.json``   each town's place, its middle and a walk along
                             its street, and ``routes``: the painted way from
                             each town to the others

Run:
    python3 -m scripts.mapgen.overworld --scenario nj11-2026
    python3 -m scripts.mapgen.overworld --all
"""

from __future__ import annotations

import argparse
import json
import random
import sys
from collections import Counter
from pathlib import Path

from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from mapgen.atlas_land import (  # noqa: E402
    COUNTRIES,
    OW_H,
    OW_W,
    PAD_H,
    PAD_W,
    STREET,
    Country,
    generic_country,
    lines,
    paint_land,
    plant,
    street_of,
)
from mapgen.atlas_towns import VIGNETTES, plain  # noqa: E402
from mapgen.build_maps import PACKAGE_ID_RE, REPO_ROOT, validated_id  # noqa: E402
from mapgen.canvas import MapCanvas, T, stable_seed  # noqa: E402
from mapgen.painted import Ground  # noqa: E402
from mapgen.render_preview import asset_path, picture, scenario_season, tile_img  # noqa: E402
from mapgen.terrain import wall_shade  # noqa: E402
from mapgen.tiles import GRASS  # noqa: E402
from mapgen.tmj import to_tmj  # noqa: E402
from mapgen.traffic import thinned  # noqa: E402

OUT_W, OUT_H = OW_W * T, OW_H * T
SITES_VERSION = 2


def _town_files(scenario: str) -> list[Path]:
    scenarios_root = (REPO_ROOT / "scenarios").resolve()
    towns_dir = scenarios_root / validated_id(scenario, label="scenario id") / "towns"
    if towns_dir.is_symlink() or not towns_dir.resolve().is_relative_to(scenarios_root):
        raise ValueError("scenario towns directory is missing or unsafe")
    return sorted(p for p in towns_dir.glob("*.json") if not p.is_symlink())


def lawn_of(season: str) -> tuple[int, int, int]:
    """The commonest green of the towns' own grass."""
    seen: Counter = Counter()
    for g in GRASS.fill:
        for n, px in tile_img(g, season).getcolors(T * T):
            seen[px[:3]] += n
    return seen.most_common(1)[0][0]


class Overworld:
    """One scenario's map: where things are, and the towns on a canvas."""

    def __init__(self, scenario: str, towns: dict[str, str]) -> None:
        self.scenario, self.towns = scenario, towns
        drawn = COUNTRIES.get(scenario)
        self.country: Country = drawn if drawn and set(drawn.pads) >= set(towns) else generic_country(scenario, list(towns))
        self.pads = {town: tuple(map(round, self.country.pads[town])) for town in towns}
        self.m = MapCanvas("overworld", {"landmarks": []}, seed=stable_seed(scenario), w=OW_W, h=OW_H)
        for town, (x, y) in sorted(self.pads.items()):
            VIGNETTES.get(town, plain)(self.m, x, y)
        wall_shade(self.m)

    # -- the document --------------------------------------------------------

    def sites(self) -> list[dict]:
        out = []
        for town, (x, y) in sorted(self.pads.items()):
            west, east = (x + 1) * T, (x + PAD_W - 1) * T
            back, front = round((y + STREET - 0.9) * T), round((y + STREET + 0.4) * T)
            out.append({
                "id": town, "town_id": town, "name": self.towns[town], "x": x * T + PAD_W * T // 2, "y": (y + PAD_H // 2) * T,
                "pad": {"x": x, "y": y, "w": PAD_W, "h": PAD_H},
                "walk": [[west, back], [east, back], [east, front], [west, front], [west, back]],
                "connector": "e" if x + PAD_W / 2 < OW_W / 2 else "w",
            })
        return out

    def routes(self) -> list[dict]:
        """The painted line from one town's street to another's, in texels."""
        drawn = lines(self.country)
        out = []
        for (a, b), (kind, names) in self.country.routes.items():
            if a not in self.pads or b not in self.pads:
                continue
            at = street_of(self.country.pads[a])
            way: list = [at]
            for name in names:
                line = drawn[name]
                if _far(line[0], at) > _far(line[-1], at):
                    line = line[::-1]
                way += line[1:]
                at = line[-1]
            out.append({"between": [a, b], "kind": kind, "line": [[round(x, 1), round(y, 1)] for x, y in thinned([(x * T, y * T) for x, y in way], 1.2)]})
        return out

    # -- the picture ---------------------------------------------------------

    def paint(self) -> Image.Image:
        season = scenario_season(self.scenario)
        im, keep = paint_land(self.country, season, lawn_of(season))
        shapes = Ground(0, 0, OW_W, OW_H)
        for x, y in self.pads.values():  # the town, and its name below it
            keep = keep | shapes.rect(x - 1.2, y - 1, PAD_W + 2.4, PAD_H + 1.4, 1) | shapes.rect(x + 1, y + PAD_H, PAD_W - 2, 3.6, 0.6)
        plant(im, self.country, season, keep, stable_seed(f"atlas/{self.scenario}"))
        im.alpha_composite(picture(to_tmj(self.m, season), season, paper=(0, 0, 0, 0)))
        return im.convert("RGB")


def _far(a, b) -> float:
    return (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2


CLOUD = (30, 34, 58)
CLOUD_ALPHAS = (15, 30, 45)  # three quantised steps, no alpha noise


def _cloud_layer(scenario: str) -> Image.Image:
    """Soft cloud shadows at one texel, wrapping both ways so the page can
    drift the layer with a repeating background."""
    rng = random.Random(stable_seed(f"overworld-clouds/{scenario}"))
    alpha = [0] * (OUT_W * OUT_H)
    for _ in range(4):
        cx, cy = rng.uniform(0, OUT_W), rng.uniform(0, OUT_H)
        for _ in range(rng.randrange(3, 6)):
            px, py = cx + rng.uniform(-46, 46), cy + rng.uniform(-14, 14)
            rx, ry = rng.uniform(26, 54), rng.uniform(12, 22)
            for dy in range(-int(ry), int(ry) + 1):
                for dx in range(-int(rx), int(rx) + 1):
                    d = (dx / rx) ** 2 + (dy / ry) ** 2
                    if d <= 1:
                        i = int(py + dy) % OUT_H * OUT_W + int(px + dx) % OUT_W
                        alpha[i] = max(alpha[i], CLOUD_ALPHAS[2 if d < 0.45 else 1 if d < 0.75 else 0])
    im = Image.new("RGBA", (OUT_W, OUT_H))
    im.putdata([(*CLOUD, a) if a else (0, 0, 0, 0) for a in alpha])
    return im


def compose_overworld(scenario: str) -> Overworld:
    """Build (but do not write) a scenario's overworld: also the test seam."""
    scenario = validated_id(scenario, label="scenario id")
    files = _town_files(scenario)
    if not files:
        raise ValueError(f"scenario {scenario!r} has no towns")
    return Overworld(scenario, {p.stem: json.loads(p.read_text()).get("name", p.stem) for p in files})


def render(scenario: str) -> Path:
    o = compose_overworld(scenario)
    out = asset_path(o.scenario, "overworld.png")
    out.parent.mkdir(parents=True, exist_ok=True)
    for name, im in (("overworld", o.paint()), ("overworld-clouds", _cloud_layer(o.scenario))):
        im.save(asset_path(o.scenario, f"{name}.png"))
        im.resize((OUT_W * 2, OUT_H * 2), Image.NEAREST).save(asset_path(o.scenario, f"{name}@2x.png"))
    document = {
        "version": SITES_VERSION,
        "scenario": o.scenario,
        "image": {"path": "overworld.png", "path2x": "overworld@2x.png", "width": OUT_W, "height": OUT_H, "tile": T},
        "clouds": {"path": "overworld-clouds.png", "path2x": "overworld-clouds@2x.png", "tileable": True},
        "sites": o.sites(),
        "routes": o.routes(),
    }
    sites = asset_path(o.scenario, "overworld-sites.json")
    sites.write_text(json.dumps(document, indent=2) + "\n")
    print(f"wrote {out}\nwrote {sites}")
    return out


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--scenario", default="nj11-2026")
    ap.add_argument("--all", action="store_true", help="render every scenario package")
    args = ap.parse_args()
    if args.all:
        for pkg in sorted((REPO_ROOT / "scenarios").iterdir()):
            if pkg.is_dir() and PACKAGE_ID_RE.fullmatch(pkg.name) and (pkg / "towns").is_dir():
                render(pkg.name)
        return
    try:
        render(args.scenario)
    except ValueError as exc:
        ap.error(str(exc))


if __name__ == "__main__":
    main()
