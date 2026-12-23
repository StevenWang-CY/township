/**
 * TownMap — the built town: its ground, its walls, its doors and its paths.
 *
 * Reads the generated tilemap (or draws a small town straight from landmark
 * data when a scenario ships none) and answers every spatial question the
 * rest of the scene asks: where is this door, is that point free, how do I
 * walk there, where does the pavement leave town.
 *
 * Depths: ground 0, ground detail 1, low decoration 2, walls 3, fittings on
 * the walls 4, people and props 100 + y, roofs and awnings 5000. The land
 * itself runs on past the map in every direction and dissolves into the page,
 * so the town reads as an illustration rather than a rectangle.
 */
import Phaser from "phaser";
import type { LandmarkData, TownId } from "../../types/messages";
import { mulberry32 } from "../../lib/hash";
import type { MapAnchor } from "../SceneAmbience";
import { NavGrid, WORLD_H, WORLD_MARGIN, WORLD_W, type GroundKind, type Pt, type Rect } from "../NavGrid";
import type { Season } from "../seasonPalette";
import { SpotRegistry, spotsFromAnchors } from "../Spots";
import type { LaneDir, SignalAnchor, StopLine, TrafficLane } from "../TrafficLayer";
import { townMapKey } from "../config";
import roadGids from "../roadGids.json";
import stampDefs from "../stampDefs.json";
import windowGids from "../windowGids.json";
import { Sight } from "./Sight";
import { EDGE } from "./land";
import { drawPlainTown } from "./plainTown";
import { propMask } from "./propArt";
import { TILE, TileArt, bareGid, mirrored } from "./tileArt";

/** Tile layers under everyone's feet, in drawing order. */
const BELOW = ["ground", "ground-detail", "deco-below", "buildings-base"] as const;
const ROOFS = "buildings-top";
const GROUND_KEY = "town-ground";
const ROOF_KEY = "town-roofs";
const WALL_KEY = "town-walls";
const ROOF_DEPTH = 5000;

/** The parts of a Tiled map this reads. */
interface TiledProperty { name: string; value: unknown }
interface TiledObject { name?: string; x?: number; y?: number; width?: number; height?: number; polyline?: Pt[]; properties?: TiledProperty[] }
interface TiledLayer { name: string; type: string; data?: number[]; objects?: TiledObject[] }
export interface TiledMap { width: number; height: number; layers: TiledLayer[]; properties?: TiledObject["properties"] }

const stamps = stampDefs.stamps as Record<string, { gids: number[][] }>;
const SIGNAL_RED = stamps.signal?.gids[0][0] ?? -1;
const SIGNAL_GREEN = stamps.signal_green?.gids[0][0] ?? -1;
const MOUNTS = new Set<number>(windowGids.wallMounts);
/** Things the ambience stands up itself, sorted among the people. */
const STANDING = new Set<number>(stampDefs.standing);

export interface Window extends Rect {
  landmark?: string;
  /** Glass rectangles, relative to the window. */
  panes: Rect[];
  /** The window's own tiles, row by row, and a name for that picture. */
  tiles: number[][];
  art: string;
}

const kindSets: Array<[GroundKind, Set<number>]> = [
  ["sidewalk", new Set<number>(roadGids.sidewalk)],
  ["crosswalk", new Set<number>(roadGids.crosswalk)],
  ["road", new Set<number>(roadGids.road)],
  ["rough", new Set<number>(roadGids.rough)],
];
/** From the pavement below a door to the band above the ground floor, px. */
const SIGN_UP = 52;
/** How far from the middle of a lane somebody stands, off the kerb, px. */
const LANE_CLEAR = 28;

/** Landmarks one is in, not at the door of. */
const OPEN_GROUND = /park|water|green|garden|field|lake|river|plaza|square|commons/i;

const classify = (gid: number): GroundKind | null => kindSets.find(([, set]) => set.has(gid))?.[0] ?? null;

/** The two pictures of a town that come ready painted, by what they show. */
const pictureKey = (kind: "ground" | "roofs", townId: TownId): string => `town-${kind}-${townId}-made`;

/** Where the pictures of a town are, when it was painted for this season: the
 *  map builder leaves them beside the map. */
export function townPictures(map: TiledMap | undefined, townId: TownId, mapPath: string, season: Season): Array<{ key: string; path: string }> {
  if (!map || propsOf(map).season !== season) return [];
  const beside = mapPath.replace(/\.tmj$/, "");
  return (["ground", "roofs"] as const).map((kind) => ({ key: pictureKey(kind, townId), path: `${beside}.${kind}.webp` }));
}

function propsOf(o: Pick<TiledObject, "properties">): Record<string, string> {
  const out: Record<string, string> = {};
  for (const p of o.properties ?? []) out[p.name] = String(p.value);
  return out;
}

export class TownMap {
  /** The generated map, or undefined for a town drawn from its landmarks. */
  tiled?: TiledMap;
  /** The roofs, drawn over people and lit by the sky alone. */
  roofs?: Phaser.GameObjects.Image;
  /** Texture of the walls alone: where no shadow lies on the ground. */
  walls: string | null = null;
  landmarks: LandmarkData[] = [];
  anchors: MapAnchor[] = [];
  /** Where the sign-painter put each landmark's name. */
  readonly labels = new Map<string, Pt>();
  /** Where someone "at" a landmark actually is: its door, or its open ground. */
  readonly doors = new Map<string, Pt>();
  lanes: TrafficLane[] = [];
  stops: StopLine[] = [];
  grid!: NavGrid;
  spots!: SpotRegistry;
  private rects: Rect[] = [];
  private portals: Pt[] = [];
  private plain?: Phaser.GameObjects.Container;
  private ground?: Phaser.GameObjects.Image;
  private readonly tiles = new Map<string, number[]>();
  /** The last routes handed out (tests read their shape). */
  readonly recentPaths: Array<{ from: Pt; path: Pt[] }> = [];

  constructor(private readonly scene: Phaser.Scene, private readonly townId: TownId) {}

  build(landmarks: LandmarkData[], season: Season): void {
    this.landmarks = landmarks.slice();
    if (this.readTiled()) {
      TileArt.of(this.scene).setSeason(season);
      this.paint(season);
    } else this.buildPlain();
    this.survey();
  }

  /** Authoritative landmark data arrived after the town was drawn. */
  setLandmarks(landmarks: LandmarkData[]): void {
    this.landmarks = landmarks.slice();
    if (!this.tiled) this.buildPlain();
    this.survey();
  }

  /* ── Drawing ──────────────────────────────────────────────── */

  private readTiled(): boolean {
    const map = this.scene.cache.json.get(townMapKey(this.townId)) as TiledMap | undefined;
    if (!map?.layers) return false;
    this.tiled = map;
    this.tiles.clear();
    for (const l of map.layers) if (l.data) this.tiles.set(l.name, l.data);
    const objects = (name: string) => map.layers.find((l) => l.name === name)?.objects ?? [];

    this.rects = [];
    for (const o of objects("collision")) this.collide({ x: o.x ?? 0, y: o.y ?? 0, w: o.width ?? 0, h: o.height ?? 0 });

    this.anchors = [];
    this.labels.clear();
    for (const o of objects("anchors")) {
      const props = propsOf(o);
      const at = { x: o.x ?? 0, y: o.y ?? 0 };
      if (!props.kind) continue;
      if (props.kind === "label") {
        const name = o.name || props.text;
        // The painter marks the pavement below the door. A building carries
        // its name where a sign would hang, between its floors.
        const walled = this.rects.some((r) => at.x >= r.x && at.x <= r.x + r.w && at.y - 24 >= r.y && at.y - 24 <= r.y + r.h);
        if (name) this.labels.set(name, walled ? { x: at.x, y: at.y - SIGN_UP } : at);
        continue;
      }
      this.anchors.push({ kind: props.kind, ...at, stamp: props.stamp, name: o.name || undefined, props });
    }

    this.lanes = [];
    this.stops = [];
    for (const o of objects("traffic")) {
      const props = propsOf(o);
      const x = o.x ?? 0;
      const y = o.y ?? 0;
      if (props.kind === "lane" && o.polyline) {
        const points = o.polyline.map((p) => ({ x: x + p.x, y: y + p.y }));
        const dir = (["e", "w", "n", "s"].includes(props.dir) ? props.dir : "e") as LaneDir;
        if (points.length >= 2) this.lanes.push({ dir, road: props.road ?? "", points, through: props.through === "1" });
      } else if (props.kind === "stopline") {
        this.stops.push({ x, y, axis: props.axis === "v" ? "v" : "h", signal: props.signal === "1" || props.signal === "true" });
      }
    }
    return true;
  }

  /** Tile id at a cell, mirror flags included. 0 is empty or off the map. */
  private gid(layer: string, tx: number, ty: number): number {
    const map = this.tiled;
    if (!map || tx < 0 || ty < 0 || tx >= map.width || ty >= map.height) return 0;
    return this.tiles.get(layer)?.[ty * map.width + tx] ?? 0;
  }

  private canvas(key: string, w: number, h: number): Phaser.Textures.CanvasTexture | null {
    if (this.scene.textures.exists(key)) this.scene.textures.remove(key);
    const canvas = this.scene.textures.createCanvas(key, w, h);
    if (canvas) canvas.context.imageSmoothingEnabled = false;
    return canvas;
  }

  /**
   * The whole town as two pictures: everything underfoot, and the roofs. They
   * come ready painted for the season the story is set in; for any other they
   * are put together here, from the same tiles by the same rules
   * (scripts/mapgen/bake.py follows this, texel for texel).
   */
  private paint(season: Season): void {
    const { textures, add } = this.scene;
    const map = this.tiled as TiledMap;
    const [ground, roofs] = (["ground", "roofs"] as const).map((kind) => pictureKey(kind, this.townId));
    const made = propsOf(map).season === season && textures.exists(ground) && textures.exists(roofs);
    const art = TileArt.of(this.scene);
    const used = new Set<number>();
    for (const [layer, data] of this.tiles) if (!made || layer === "buildings-base" || layer === ROOFS) for (const g of data) used.add(g);
    art.prepare(used);

    const under = made ? ground : this.paintGround(map, art);
    if (under) {
      this.ground?.destroy();
      this.ground = add.image(-EDGE, -EDGE, under).setOrigin(0).setDepth(0);
    }
    const wallKey = `${WALL_KEY}-${this.townId}`;
    const standing = this.canvas(wallKey, WORLD_W, WORLD_H);
    if (standing) {
      (this.tiles.get("buildings-base") ?? []).forEach((gid, i) => {
        if (bareGid(gid) > 0) art.blit(standing.context, gid, (i % map.width) * TILE, Math.floor(i / map.width) * TILE);
      });
      standing.refresh();
      this.walls = wallKey;
    }
    const over = made ? roofs : this.paintRoofs(map, art);
    if (over) {
      this.roofs?.destroy();
      this.roofs = add.image(0, 0, over).setOrigin(0).setDepth(ROOF_DEPTH);
    }
  }

  /** Leave nothing of this town on the graphics card for the next one. */
  release(): void {
    const { textures } = this.scene;
    for (const key of [GROUND_KEY, ROOF_KEY, WALL_KEY].map((k) => `${k}-${this.townId}`).concat(pictureKey("ground", this.townId), pictureKey("roofs", this.townId))) {
      if (textures.exists(key)) textures.remove(key);
    }
  }

  /** Every border tile runs on outward past the map, so a street keeps going
   *  and a lawn stays a lawn until the page closes over it. Door lintels,
   *  house numbers and wall signs are stamped on the roof layer only so the
   *  wall shows behind them; they belong on the wall, behind people. */
  private paintGround(map: TiledMap, art: TileArt): string | null {
    const key = `${GROUND_KEY}-${this.townId}`;
    const below = this.canvas(key, WORLD_W + EDGE * 2, WORLD_H + EDGE * 2);
    if (!below) return null;
    const pad = EDGE / TILE;
    const rng = mulberry32(0x0ed6e);
    // Repeating one border tile would show as stripes, so plain ground out
    // there is drawn from a handful of samples from inside the town.
    const lawns = (this.tiles.get("ground") ?? []).filter((g) => bareGid(g) > 0 && classify(bareGid(g)) === null && rng() < 0.03).slice(0, 60);
    for (let ty = -pad; ty < map.height + pad; ty++) {
      for (let tx = -pad; tx < map.width + pad; tx++) {
        const cx = Math.max(0, Math.min(map.width - 1, tx));
        const cy = Math.max(0, Math.min(map.height - 1, ty));
        const outside = cx !== tx || cy !== ty;
        const x = (tx + pad) * TILE;
        const y = (ty + pad) * TILE;
        for (const layer of outside ? BELOW.slice(0, 2) : BELOW) {
          let gid = this.gid(layer, cx, cy);
          if (outside && layer === "ground" && classify(bareGid(gid)) === null && lawns.length > 0) gid = lawns[Math.floor(rng() * lawns.length)];
          if (outside && layer === "ground-detail" && (cx !== tx) && (cy !== ty)) continue;
          if (!STANDING.has(bareGid(gid))) art.blit(below.context, gid, x, y);
        }
        if (outside) continue;
        const over = this.gid(ROOFS, tx, ty);
        if (MOUNTS.has(bareGid(over)) && !STANDING.has(bareGid(over))) art.blit(below.context, over, x, y);
      }
    }
    below.refresh();
    return key;
  }

  private paintRoofs(map: TiledMap, art: TileArt): string | null {
    const key = `${ROOF_KEY}-${this.townId}`;
    const above = this.canvas(key, WORLD_W, WORLD_H);
    if (!above) return null;
    for (let ty = 0; ty < map.height; ty++) {
      for (let tx = 0; tx < map.width; tx++) {
        const gid = this.gid(ROOFS, tx, ty);
        if (this.isOverhead(bareGid(gid))) art.blit(above.context, gid, tx * TILE, ty * TILE);
      }
    }
    above.refresh();
    return key;
  }

  /** The tiles drawn over everybody's heads. */
  private isOverhead(bare: number): boolean {
    return bare > 0 && !MOUNTS.has(bare) && !STANDING.has(bare) && bare !== SIGNAL_RED && bare !== SIGNAL_GREEN;
  }

  /** What stands in front of whom: the roofs and all that is strung between
   *  them, and every tree, lamp and sign, as the scene draws them. */
  sight(): Sight {
    const sight = new Sight();
    const map = this.tiled;
    if (!map) return sight;
    const art = TileArt.of(this.scene);
    (this.tiles.get(ROOFS) ?? []).forEach((gid, i) => {
      if (this.isOverhead(bareGid(gid))) sight.cover(art.solid(gid), TILE, (i % map.width) * TILE, Math.floor(i / map.width) * TILE, ROOF_DEPTH, mirrored(gid));
    });
    const lamp = propMask("lamp");
    for (const a of this.anchors) {
      const depth = 100 + Number(a.props?.foot ?? a.y);
      if (a.kind === "lamp") sight.cover(lamp.rows, lamp.width, a.x - lamp.width / 2, a.y - lamp.rows.length, depth);
      if (a.kind === "yardsign") {
        sight.cover(art.solid(stampDefs.singles.yard_post), TILE, a.x - TILE / 2, a.y - TILE, depth);
        sight.cover(art.solid(stampDefs.singles.yard_board), TILE, a.x - TILE / 2, a.y - TILE * 2, depth);
      }
      if (a.kind !== "tree" && a.kind !== "prop") continue;
      const gids = (stamps[a.stamp ?? ""] ?? (a.kind === "tree" ? stamps.tree_light : undefined))?.gids;
      if (!gids) continue;
      const mirror = a.props?.mirror === "1";
      const cols = gids[0].length;
      gids.forEach((row, r) => row.forEach((gid, c) => {
        if (bareGid(gid) > 0) sight.cover(art.solid(gid), TILE, a.x + ((mirror ? cols - 1 - c : c) - cols / 2) * TILE, a.y + (r - gids.length) * TILE, depth, mirrored(gid) !== mirror);
      }));
    }
    return sight;
  }

  private buildPlain(): void {
    this.plain?.destroy(true);
    this.walls = null;
    this.tiled = undefined;
    this.anchors = [];
    this.labels.clear();
    this.rects = [];
    const made = drawPlainTown(this.scene, this.townId, this.landmarks);
    this.plain = made.container;
    for (const r of made.walls) this.collide(r);
    for (const [name, at] of made.labels) this.labels.set(name, at);
  }

  private collide(r: Rect): void {
    if (r.w > 0 && r.h > 0) this.rects.push(r);
  }

  /** The same town in another season. Returns false when nothing changed. */
  setSeason(season: Season): boolean {
    if (!this.tiled || !TileArt.of(this.scene).setSeason(season)) return false;
    this.paint(season);
    return true;
  }

  /** Every window in town with the exact rectangles of its glass. */
  windows(): Window[] {
    const out: Window[] = [];
    const map = this.tiled;
    if (!map) return out;
    const specs = new Map(windowGids.windows.map((w) => [w.topLeftGid, w]));
    (this.tiles.get("buildings-base") ?? []).forEach((gid, i) => {
      const spec = specs.get(bareGid(gid));
      if (!spec) return;
      const tx = i % map.width;
      const ty = Math.floor(i / map.width);
      const tiles = Array.from({ length: spec.h }, (_, r) => Array.from({ length: spec.w }, (_, c) => this.gid("buildings-base", tx + c, ty + r)));
      out.push({
        x: tx * TILE, y: ty * TILE, w: spec.w * TILE, h: spec.h * TILE,
        landmark: this.landmarkAt(tx * TILE, ty * TILE)?.name,
        panes: spec.panes, tiles, art: `${spec.name}-${tiles.flat().join("-")}`,
      });
    });
    return out;
  }

  /** Traffic lights: the cell each head hangs in, and which way it faces. */
  signals(): SignalAnchor[] {
    const map = this.tiled;
    if (!map) return [];
    const posts = this.anchors.filter((a) => a.kind === "signal");
    const out: SignalAnchor[] = [];
    (this.tiles.get(ROOFS) ?? []).forEach((gid, i) => {
      const bare = bareGid(gid);
      if (bare !== SIGNAL_RED && bare !== SIGNAL_GREEN) return;
      const x = (i % map.width) * TILE;
      const y = Math.floor(i / map.width) * TILE;
      const post = [...posts].sort((a, b) => Math.hypot(a.x - x - 8, a.y - y - 24) - Math.hypot(b.x - x - 8, b.y - y - 24))[0];
      out.push({ x, y, axis: post?.props?.axis === "v" ? "v" : "h" });
    });
    return out;
  }

  /* ── Surveying ────────────────────────────────────────────── */

  /** Walkability, standing spots and doors, from whatever was just built. */
  private survey(): void {
    this.portals = [];
    this.grid = new NavGrid(this.rects, this.groundSampler(), { seal: true });
    this.spots = new SpotRegistry(
      spotsFromAnchors(this.anchors),
      (x, y) =>
        x >= WORLD_MARGIN && x <= WORLD_W - WORLD_MARGIN
        && y >= WORLD_MARGIN && y <= WORLD_H - WORLD_MARGIN
        && !this.isBlocked(x, y, 2) && this.grid.isWalkable(x, y) && !this.grid.isRoad(x, y) && this.grid.kindAt(x, y) !== "rough",
      // An overflow seat must be a short pavement walk from the apron.
      (from, to) => this.strollable(from, to),
    );
    this.doors.clear();
    for (const lm of this.landmarks) this.doors.set(lm.name, this.spots.doorOf(lm.name) ?? this.entranceOf(lm));
  }

  private groundSampler(): (x: number, y: number) => GroundKind {
    if (!this.tiled) {
      // A plain town's road landmarks are its only paving.
      const roads = this.landmarks.filter((l) => l.type === "road");
      return (x, y) => (roads.some((r) => x >= r.x && x <= r.x + r.width && y >= r.y && y <= r.y + r.height) ? "sidewalk" : "grass");
    }
    // Asphalt no traffic lane runs through (a forecourt, a parking lot) is
    // walked across like pavement. A street cell is never more than ~16 px
    // from one of its lane centrelines.
    const REACH = 20;
    const nearLane = (x: number, y: number): boolean => this.lanes.some((lane) => {
      for (let i = 1; i < lane.points.length; i++) {
        const a = lane.points[i - 1];
        const b = lane.points[i];
        const abx = b.x - a.x;
        const aby = b.y - a.y;
        const len2 = abx * abx + aby * aby;
        const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((x - a.x) * abx + (y - a.y) * aby) / len2));
        if (Math.hypot(x - (a.x + abx * t), y - (a.y + aby * t)) <= REACH) return true;
      }
      return false;
    });
    return (x, y) => {
      const tx = Math.floor(x / TILE);
      const ty = Math.floor(y / TILE);
      const over = bareGid(this.gid("ground-detail", tx, ty));
      const under = bareGid(this.gid("ground", tx, ty));
      const kind = classify(over) ?? (over <= 0 ? classify(under) : null) ?? "grass";
      return kind === "road" && this.lanes.length > 0 && !nearLane(x, y) ? "lot" : kind;
    };
  }

  /**
   * Where a resident goes when "at" a landmark without an authored door: the
   * first walkable row below a building's footprint (paved if possible), or
   * the roomiest ground inside an open place.
   */
  private entranceOf(lm: LandmarkData): Pt {
    const cx = lm.x + lm.width / 2;
    const cy = lm.y + lm.height / 2;
    const { grid } = this;
    const type = lm.type.toLowerCase();
    if (/road|street/.test(type)) return grid.nearestWalkable(cx, cy, 96, { avoidRoad: true }) ?? this.freeNear(cx, cy);
    if (OPEN_GROUND.test(type)) {
      return grid.openestNear(cx, cy, Math.min(80, Math.max(lm.width, lm.height) / 2)) ?? this.freeNear(cx, cy);
    }
    // Footprint: collision rectangles that mostly lie inside the landmark, so
    // a lamp post on the apron never drags the door downward.
    let bottom = -Infinity;
    for (const r of this.rects) {
      const ox = Math.max(0, Math.min(r.x + r.w, lm.x + lm.width) - Math.max(r.x, lm.x));
      const oy = Math.max(0, Math.min(r.y + r.h, lm.y + lm.height) - Math.max(r.y, lm.y));
      if (ox * oy >= 0.5 * r.w * r.h) bottom = Math.max(bottom, r.y + r.h);
    }
    if (!Number.isFinite(bottom)) return grid.nearestWalkable(cx, cy, 160) ?? this.freeNear(cx, cy);
    for (let y = bottom + 10; y <= bottom + 58; y += 8) {
      if (!grid.isWalkable(cx, y)) continue;
      const kind = grid.kindAt(cx, y);
      if (kind === "sidewalk") return { x: cx, y };
      let offRoad: Pt | null = kind === "road" ? null : { x: cx, y };
      for (const dx of [8, -8, 16, -16, 24, -24, 32, -32, 40, -40, 48, -48]) {
        if (!grid.isWalkable(cx + dx, y)) continue;
        const k = grid.kindAt(cx + dx, y);
        if (k === "sidewalk") return { x: cx + dx, y };
        if (!offRoad && k !== "road") offRoad = { x: cx + dx, y };
      }
      if (offRoad) return offRoad;
    }
    return grid.nearestWalkable(cx, bottom + 16, 160, { avoidRoad: true }) ?? this.freeNear(cx, cy);
  }

  /* ── Questions about places ───────────────────────────────── */

  /** The landmark's own spelling of a name, or undefined. */
  resolve(name: string): string | undefined {
    if (this.doors.has(name)) return name;
    const needle = name.trim().toLowerCase();
    for (const key of this.doors.keys()) if (key.toLowerCase() === needle) return key;
    return undefined;
  }

  landmark(name: string | undefined): LandmarkData | undefined {
    return name ? this.landmarks.find((l) => l.name === name) : undefined;
  }

  door(name: string): Pt | undefined { return this.doors.get(this.resolve(name) ?? name); }

  /** The door a landmark is known by. A park has none, whoever lives on it. */
  frontDoor(name: string): Pt | undefined {
    const type = this.landmark(name)?.type ?? "";
    return OPEN_GROUND.test(type) || type === "road" ? undefined : this.spots.doorOf(name);
  }

  landmarkAt(x: number, y: number): LandmarkData | undefined {
    return this.landmarks.find((l) => l.type !== "road" && x >= l.x && x < l.x + l.width && y >= l.y && y < l.y + l.height);
  }

  /** The landmark whose door is nearest, optionally within a radius. */
  nearest(at: Pt, within = Infinity): LandmarkData | undefined {
    let best: LandmarkData | undefined;
    let bestD = within;
    for (const lm of this.landmarks) {
      if (lm.type === "road") continue;
      const door = this.doors.get(lm.name);
      const d = door ? Math.hypot(door.x - at.x, door.y - at.y) : Infinity;
      if (d < bestD) { bestD = d; best = lm; }
    }
    return best;
  }

  /* ── Questions about ground ───────────────────────────────── */

  isBlocked(x: number, y: number, pad = 6): boolean {
    for (const r of this.rects) if (x > r.x - pad && x < r.x + r.w + pad && y > r.y - pad && y < r.y + r.h + pad) return true;
    return false;
  }

  isRoad(x: number, y: number): boolean { return this.grid.isRoad(x, y); }

  /** Ground to stand about on: not a crossing, not the railway. */
  isFooting(x: number, y: number): boolean {
    if (this.isBlocked(x, y, 4) || !this.grid.isWalkable(x, y)) return false;
    const kind = this.grid.kindAt(x, y);
    // Nobody stands about in the mouth of a car park.
    return kind !== "road" && kind !== "crosswalk" && kind !== "rough" && !(kind === "lot" && this.nearTraffic(x, y));
  }

  /** The first footing north of a point: the platform behind a train. */
  footingAbove({ x, y }: Pt, reach = 48): Pt | null {
    for (let up = 0; up <= reach; up += 4) if (this.isFooting(x, y - up)) return { x, y: y - up };
    return null;
  }

  private nearTraffic(x: number, y: number): boolean {
    return this.lanes.some(({ points }) => points.some((b, i) => {
      if (i === 0) return false;
      const a = points[i - 1];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1)));
      return Math.hypot(a.x + dx * t - x, a.y + dy * t - y) < LANE_CLEAR;
    }));
  }

  /** A short walk on the pavement: a bounded search that never crosses open
   *  asphalt. */
  strollable(from: Pt, to: Pt): boolean {
    return this.grid.findPath(from, to, { noRoad: true, maxExpansions: 4000 }) !== null;
  }

  /** Route a walk; walled off, go as near as the pavement allows. */
  route(from: Pt, to: Pt, opts?: { avoid?: Array<{ x: number; y: number; r: number }>; noRoad?: boolean }): Pt[] | null {
    const direct = this.grid.findPath(from, to, opts);
    if (direct) return this.record(from, direct);
    const near = this.grid.nearestReachable(from, to);
    if (!near || Math.hypot(near.x - from.x, near.y - from.y) < 6) return null;
    const partial = this.grid.findPath(from, near, opts);
    return partial ? this.record(from, partial) : null;
  }

  private record(from: Pt, path: Pt[]): Pt[] {
    this.recentPaths.push({ from: { ...from }, path: path.map((p) => ({ ...p })) });
    if (this.recentPaths.length > 50) this.recentPaths.shift();
    return path;
  }

  /** Nearest open point, ringing outward; `taken` rules out occupied ground. */
  freeNear(x: number, y: number, taken?: (x: number, y: number) => boolean): Pt {
    const cx = Phaser.Math.Clamp(x, WORLD_MARGIN, WORLD_W - WORLD_MARGIN);
    const cy = Phaser.Math.Clamp(y, WORLD_MARGIN, WORLD_H - WORLD_MARGIN);
    // Nobody idles in the street while there is any other ground, but a seed
    // that is itself on a crossing keeps its neighbourhood.
    for (const allowRoad of this.isRoad(cx, cy) ? [true] : [false, true]) {
      const open = (px: number, py: number) => !this.isBlocked(px, py) && this.grid.isWalkable(px, py) && (allowRoad || !this.isRoad(px, py)) && !taken?.(px, py);
      if (open(cx, cy)) return { x: cx, y: cy };
      for (const radius of [18, 32, 48, 72, 96, 120, 144, 168]) {
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2;
          const px = Phaser.Math.Clamp(cx + Math.cos(a) * radius, WORLD_MARGIN, WORLD_W - WORLD_MARGIN);
          const py = Phaser.Math.Clamp(cy + Math.sin(a) * radius, WORLD_MARGIN, WORLD_H - WORLD_MARGIN);
          if (open(px, py)) return { x: px, y: py };
        }
      }
    }
    return { x: cx, y: cy };
  }

  /** Free ground near a point for somebody already standing close by: a few
   *  steps along the pavement, never over a road. Null when there is none. */
  stepTo(from: Pt, want: Pt, taken: (x: number, y: number) => boolean, reach = 112): Pt | null {
    const found: Pt[] = [];
    for (const radius of [0, 16, 28, 42, 58]) {
      for (let i = 0; i < (radius === 0 ? 1 : 8); i++) {
        const a = (i / 8) * Math.PI * 2;
        const at = { x: Math.round(want.x + Math.cos(a) * radius), y: Math.round(want.y + Math.sin(a) * radius) };
        const far = Math.hypot(at.x - from.x, at.y - from.y);
        if (far < 6 || far > reach || !this.isFooting(at.x, at.y) || taken(at.x, at.y)) continue;
        found.push(at);
      }
    }
    // A handful of tries is plenty: if none of these is a stroll away, there
    // is a hedge or a road in between.
    for (const at of found.slice(0, 6)) {
      const path = this.grid.findPath(from, at, { noRoad: true, maxExpansions: 700 });
      if (!path) continue;
      const length = path.reduce((sum, p, i) => sum + Math.hypot(p.x - (path[i - 1] ?? from).x, p.y - (path[i - 1] ?? from).y), 0);
      if (length <= reach * 1.4) return at;
    }
    return null;
  }

  /** Pavement at the town line that joins the rest without stepping into
   *  traffic: the ways people come and go. */
  ways(): Pt[] {
    if (this.portals.length > 0) return this.portals;
    const { grid } = this;
    const found: Pt[] = [];
    const inset = WORLD_MARGIN + 4;
    const consider = (x: number, y: number, paved: boolean) => {
      if (!grid.isWalkable(x, y)) return;
      const k = grid.kindAt(x, y);
      if (paved ? k !== "sidewalk" : k === "road" || k === "crosswalk") return;
      if (!found.some((p) => Math.hypot(p.x - x, p.y - y) < 24)) found.push({ x, y });
    };
    for (const paved of [true, false]) {
      for (let x = inset; x <= WORLD_W - inset; x += 8) { consider(x, inset, paved); consider(x, WORLD_H - inset, paved); }
      for (let y = inset; y <= WORLD_H - inset; y += 8) { consider(inset, y, paved); consider(WORLD_W - inset, y, paved); }
      if (found.length >= 2) break;
    }
    const ref = this.doors.values().next().value as Pt | undefined;
    if (ref && found.length > 0) {
      const joined = found.filter((p) => grid.findPath(p, ref, { noRoad: true }));
      const reached = joined.length > 0 ? joined : found.filter((p) => grid.findPath(p, ref));
      if (reached.length > 0) found.splice(0, found.length, ...reached);
    }
    this.portals = found;
    return found;
  }

  /** Ways out that a walk from here reaches on the pavement, nearest first. */
  waysFrom(x: number, y: number): Pt[] {
    const sorted = this.ways().map((p) => ({ p, d: Math.hypot(p.x - x, p.y - y) })).sort((a, b) => a.d - b.d).map(({ p }) => p);
    const ok = sorted.slice(0, 6).filter((p) => this.grid.findPath({ x, y }, p, { noRoad: true }));
    return ok.length > 0 ? ok : sorted.slice(0, 1);
  }

  /**
   * Every pair of doors, spots (one per landmark and role) and ways out that
   * cannot be walked without stepping on asphalt outside a crossing. Empty on
   * a well-formed town: the map contract the browser tests assert.
   */
  audit(): { points: number; pairs: number; bad: Array<{ a: string; b: string; why: string }> } {
    const points: Array<Pt & { name: string }> = [];
    for (const [name, p] of this.doors) points.push({ name: `door:${name}`, ...p });
    for (const landmark of this.spots.landmarks()) {
      const seen = new Set<string>();
      for (const s of this.spots.spotsOf(landmark)) {
        if (seen.has(s.role)) continue;
        seen.add(s.role);
        points.push({ name: `spot:${landmark}#${s.role}`, x: s.x, y: s.y });
      }
    }
    for (const p of this.ways()) points.push({ name: `portal:${p.x},${p.y}`, ...p });
    const bad: Array<{ a: string; b: string; why: string }> = [];
    let pairs = 0;
    for (let i = 0; i < points.length; i++) {
      for (let j = i + 1; j < points.length; j++) {
        pairs++;
        const [a, b] = [points[i], points[j]];
        const path = this.grid.findPath({ x: a.x, y: a.y }, { x: b.x, y: b.y });
        if (!path) bad.push({ a: a.name, b: b.name, why: "no path" });
        else if (this.grid.touchesRoad({ x: a.x, y: a.y }, path)) bad.push({ a: a.name, b: b.name, why: "road" });
      }
    }
    return { points: points.length, pairs, bad };
  }
}
