"""A composed canvas as a Tiled map (``.tmj``)."""

from __future__ import annotations

from . import moderntiles as M
from .canvas import LAYER_NAMES, MapCanvas, T


def _props(values: dict) -> list[dict]:
    return [{"name": k, "type": "string", "value": str(v)} for k, v in values.items()]


def _number(v: float) -> float:
    return round(v, 1)


def to_tmj(m: MapCanvas, season: str) -> dict:
    """``season`` is the one the town's pictures are painted for: in any other,
    the scene paints the ground itself."""
    layers: list[dict] = [
        {
            "id": i, "name": name, "type": "tilelayer", "visible": True, "opacity": 1, "x": 0, "y": 0,
            "width": m.w, "height": m.h, "data": [g for row in m.layers[name] for g in row],
        }
        for i, name in enumerate(LAYER_NAMES, start=1)
    ]
    next_id = 1

    def objects(name: str, items: list[dict], visible: bool = True) -> None:
        nonlocal next_id
        out = []
        for item in items:
            shape = {"name": "", "type": "", "rotation": 0, "visible": True, "width": 0, "height": 0}
            out.append({"id": next_id, **shape, **item})
            next_id += 1
        layers.append({
            "id": len(layers) + 1, "name": name, "type": "objectgroup", "visible": visible, "opacity": 1,
            "x": 0, "y": 0, "draworder": "topdown", "objects": out,
        })

    objects("collision", [{"x": _number(x), "y": _number(y), "width": _number(w), "height": _number(h)} for x, y, w, h in m.collision])
    objects("anchors", [
        {"name": a["name"], "point": True, "x": _number(a["x"]), "y": _number(a["y"]), "properties": _props(dict(sorted(a["props"].items())))}
        for a in m.anchors
    ])
    ways = []
    for t in m.traffic:
        if t["kind"] == "lane":
            (x0, y0), *rest = t["points"]
            ways.append({
                "name": t["road"], "x": _number(x0), "y": _number(y0),
                "polyline": [{"x": 0, "y": 0}] + [{"x": _number(px - x0), "y": _number(py - y0)} for px, py in rest],
                "properties": _props({"kind": "lane", "dir": t["dir"], "road": t["road"], "through": "1" if t["through"] else "0"}),
            })
        else:
            ways.append({
                "point": True, "x": _number(t["x"]), "y": _number(t["y"]),
                "properties": _props({"kind": "stopline", "axis": t["axis"], "dir": t["dir"], "signal": "1" if t["signal"] else "0"}),
            })
    objects("traffic", ways, visible=False)

    return {
        "type": "map", "version": "1.10", "tiledversion": "1.10.2", "orientation": "orthogonal", "renderorder": "right-down",
        "compressionlevel": -1, "infinite": False, "width": m.w, "height": m.h, "tilewidth": T, "tileheight": T,
        "nextlayerid": len(layers) + 1, "nextobjectid": next_id, "properties": _props({"season": season}),
        "tilesets": [
            {
                "firstgid": 1, "name": "rpg-tileset", "image": "../../tilesets/rpg-tileset.png", "imagewidth": 1600, "imageheight": 1600,
                "tilewidth": T, "tileheight": T, "columns": 100, "tilecount": 10000, "margin": 0, "spacing": 0,
            },
            *({**entry, "image": f"../{entry['image']}"} for entry in M.tileset_json_entries()),
        ],
        "layers": layers,
    }
