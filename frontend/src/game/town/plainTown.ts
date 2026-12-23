/**
 * plainTown — a small town drawn straight from landmark rectangles.
 *
 * The first thing the author of a new scenario sees, before any map art
 * exists, so it has to look like a place on day one: lawns with a little
 * texture, paved streets, houses with roofs, doors and windows, trees where
 * there is a park. Drawn at one texel per pixel in the same palette as the
 * authored towns.
 */
import Phaser from "phaser";
import type { LandmarkData, TownId } from "../../types/messages";
import { fnv1a, mulberry32 } from "../../lib/hash";
import { WORLD_H, WORLD_W, type Pt, type Rect } from "../NavGrid";
import { EDGE } from "./land";
import { canvasTexture } from "../canvasTexture";

const LAWN = ["#93a86a", "#9aaf70", "#8b9f64", "#a3b679"];
const PAVING = ["#cdbfa6", "#c4b59b", "#d6cab3"];
const WATER = ["#7fa9b0", "#8db6ba", "#739da6"];
const INK = "#3a2c2a";
/** Wall, shade and roof, chosen by the landmark's own name. */
const HOUSES: ReadonlyArray<readonly [wall: string, shade: string, roof: string, ridge: string]> = [
  ["#e6d6b8", "#cdb994", "#9c5846", "#7e4238"],
  ["#d9c3a4", "#bfa584", "#5f6f72", "#4a585c"],
  ["#c98f72", "#ad7359", "#6a4a40", "#523833"],
  ["#d8d2c2", "#bcb4a1", "#7a6a86", "#5f5169"],
  ["#c8cfb4", "#abb396", "#8a6b45", "#6d5236"],
];

const has = (type: string, ...words: string[]) => words.some((w) => type.includes(w));

export function drawPlainTown(scene: Phaser.Scene, townId: TownId, landmarks: LandmarkData[]): {
  container: Phaser.GameObjects.Container;
  walls: Rect[];
  labels: Map<string, Pt>;
} {
  const key = `plain-town-${townId}`;
  if (scene.textures.exists(key)) scene.textures.remove(key);
  const canvas = canvasTexture(scene, key, WORLD_W + EDGE * 2, WORLD_H + EDGE * 2);
  const container = scene.add.container(0, 0).setDepth(0);
  const walls: Rect[] = [];
  const labels = new Map<string, Pt>();
  if (!canvas) return { container, walls, labels };
  const ctx = canvas.context;
  ctx.translate(EDGE, EDGE);
  const rng = mulberry32(fnv1a(`plain|${townId}`));
  const box = (x: number, y: number, w: number, h: number, color: string) => {
    ctx.fillStyle = color;
    ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
  };
  const speckle = (x: number, y: number, w: number, h: number, colors: string[], every: number) => {
    for (let i = 0; i < (w * h) / every; i++) {
      const s = 1 + Math.floor(rng() * 2);
      box(x + rng() * (w - s), y + rng() * (h - s), s + 1, s, colors[Math.floor(rng() * colors.length)]);
    }
  };
  const tree = (x: number, y: number, r: number) => {
    box(x - r + 1, y + 1, r * 2, 3, "rgba(48, 38, 44, 0.24)");
    box(x - 1, y - 5, 3, 7, "#6b4a3a");
    for (let dy = -r; dy <= r; dy++) {
      const half = Math.round(Math.sqrt(r * r - dy * dy));
      box(x - half, y - r - 4 + dy, half * 2, 1, dy < -r * 0.35 ? "#8fa45e" : dy > r * 0.45 ? "#4f6b46" : "#6c8750");
    }
    speckle(x - r * 0.6, y - r * 1.8 - 2, r * 1.2, r, ["#a4b56d", "#7c9656"], 16);
  };

  box(-EDGE, -EDGE, WORLD_W + EDGE * 2, WORLD_H + EDGE * 2, LAWN[0]);
  speckle(-EDGE, -EDGE, WORLD_W + EDGE * 2, WORLD_H + EDGE * 2, LAWN, 46);

  const rank = (l: LandmarkData) => {
    const t = l.type.toLowerCase();
    return has(t, "road", "street", "path") ? 0 : has(t, "water", "river", "lake") ? 1 : has(t, "park", "green", "garden") ? 2 : 3;
  };
  for (const lm of [...landmarks].sort((a, b) => rank(a) - rank(b) || a.y - b.y)) {
    const x = Phaser.Math.Clamp(Math.round(lm.x), 12, WORLD_W - 12);
    const y = Phaser.Math.Clamp(Math.round(lm.y), 12, WORLD_H - 12);
    const w = Phaser.Math.Clamp(Math.round(lm.width), 18, WORLD_W - x - 8);
    const h = Phaser.Math.Clamp(Math.round(lm.height), 16, WORLD_H - y - 8);
    const kind = rank(lm);
    if (kind === 0) {
      box(x - 1, y - 1, w + 2, h + 2, "#a99a80");
      box(x, y, w, h, PAVING[0]);
      speckle(x, y, w, h, PAVING, 30);
    } else if (kind === 1) {
      box(x - 2, y - 2, w + 4, h + 4, "#b8a988");
      box(x, y, w, h, WATER[0]);
      for (let i = 0; i < (w * h) / 420; i++) box(x + rng() * (w - 12), y + rng() * (h - 1), 5 + rng() * 7, 1, WATER[1 + (i & 1)]);
    } else if (kind === 2) {
      box(x, y, w, h, LAWN[3]);
      speckle(x, y, w, h, [LAWN[1], "#b1c284", "#c8a4a0"], 60);
      const n = Math.max(2, Math.round((w * h) / 5200));
      for (let i = 0; i < n; i++) {
        const edge = rng() < 0.5;
        tree(
          x + (edge ? (rng() < 0.5 ? 12 : w - 12) : 14 + rng() * (w - 28)),
          y + (edge ? 26 + rng() * Math.max(1, h - 32) : rng() < 0.5 ? 26 : h - 4),
          8 + Math.round(rng() * 4),
        );
      }
    } else {
      const [wall, shade, roof, ridge] = HOUSES[fnv1a(`house|${lm.name}`) % HOUSES.length];
      const roofH = Math.min(34, Math.max(14, Math.round(h * 0.38)));
      const top = y + roofH;
      const wallH = h - roofH;
      box(x + 3, y + h, w, 5, "rgba(48, 38, 44, 0.22)");
      box(x, top, w, wallH, INK);
      box(x + 1, top, w - 2, wallH - 1, wall);
      box(x + 1, y + h - 5, w - 2, 4, shade);
      box(x - 3, y, w + 6, roofH + 2, INK);
      box(x - 2, y + 1, w + 4, roofH, roof);
      for (let r = y + 5; r < top; r += 5) box(x - 2, r, w + 4, 1, ridge);
      const door = Math.round(x + w / 2 - 6);
      box(door - 1, y + h - 23, 14, 23, INK);
      box(door, y + h - 22, 12, 22, "#7a4f3c");
      box(door + 8, y + h - 12, 2, 2, "#e6c680");
      for (let wx = x + 9; wx + 13 < x + w - 6; wx += 26) {
        if (wx + 14 > door - 3 && wx < door + 16) continue;
        const wy = top + Math.max(5, Math.round((wallH - 26) / 2));
        box(wx - 1, wy - 1, 15, 14, INK);
        box(wx, wy, 13, 12, "#8fa7ad");
        box(wx + 6, wy, 1, 12, "#e9dfc8");
        box(wx, wy + 5, 13, 1, "#e9dfc8");
      }
      const footing = { x, y: top, w, h: wallH };
      walls.push(footing);
    }
    if (kind !== 0) labels.set(lm.name, { x: x + w / 2, y: y - 8 });
  }
  canvas.refresh();
  container.add(scene.add.image(-EDGE, -EDGE, key).setOrigin(0));
  return { container, walls, labels };
}
