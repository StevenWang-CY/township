/**
 * The small moving things: smoke, petals, ripples, leaves, birds, ducks.
 *
 * Drawn in code at the size of the town's own pixels, so they belong to the
 * tiles they pass over.
 */
import type Phaser from "phaser";
import { canvasTexture } from "./canvasTexture";

export { reducedMotion } from "../lib/motion";

function paintRows(scene: Phaser.Scene, key: string, rows: string[], palette: Record<string, string>): string {
  if (scene.textures.exists(key)) return key;
  const w = rows[0].length;
  const h = rows.length;
  const canvas = canvasTexture(scene, key, w, h);
  if (!canvas) return key;
  const ctx = canvas.context;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const c = palette[rows[y][x]];
      if (!c) continue;
      ctx.fillStyle = c;
      ctx.fillRect(x, y, 1, 1);
    }
  }
  canvas.refresh();
  return key;
}

/** Three checker-dithered smoke puffs (6 / 8 / 11 px). */
export function ensureSmokePuffTextures(scene: Phaser.Scene): [string, string, string] {
  const keys: [string, string, string] = ["px-smoke-6", "px-smoke-8", "px-smoke-11"];
  const sizes = [6, 8, 11];
  keys.forEach((key, i) => {
    if (scene.textures.exists(key)) return;
    const S = sizes[i];
    const canvas = canvasTexture(scene, key, S, S);
    if (!canvas) return;
    const ctx = canvas.context;
    const r = S / 2;
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        const d = Math.hypot(x + 0.5 - r, y + 0.5 - r) / r;
        if (d > 1) continue;
        const solid = d < 0.55 || (x + y) % 2 === 0;
        if (!solid) continue;
        ctx.fillStyle = d < 0.55 ? "rgba(246, 243, 236, 1)" : "rgba(226, 222, 212, 0.85)";
        ctx.fillRect(x, y, 1, 1);
      }
    }
    canvas.refresh();
  });
  return keys;
}

/** 2x2 petal / speck, white — tint at use. */
export function ensurePetalTexture(scene: Phaser.Scene): string {
  const key = "px-petal";
  if (scene.textures.exists(key)) return key;
  const canvas = canvasTexture(scene, key, 2, 2);
  if (canvas) {
    canvas.context.fillStyle = "#ffffff";
    canvas.context.fillRect(0, 0, 2, 2);
    canvas.refresh();
  }
  return key;
}

/** Three 1px ripple rings (r = 4, 6, 8) that a ripple cycles through. */
export function ensureRippleTextures(scene: Phaser.Scene): [string, string, string] {
  const keys: [string, string, string] = ["px-ripple-4", "px-ripple-6", "px-ripple-8"];
  [4, 6, 8].forEach((r, i) => {
    const key = keys[i];
    if (scene.textures.exists(key)) return;
    const S = r * 2 + 2;
    const canvas = canvasTexture(scene, key, S, S);
    if (!canvas) return;
    const ctx = canvas.context;
    ctx.fillStyle = "rgba(255, 255, 255, 0.7)";
    // Bresenham-ish ring: every cell whose distance rounds to r.
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        const d = Math.hypot(x + 0.5 - S / 2, (y + 0.5 - S / 2) * 1.6);
        if (Math.abs(d - r) < 0.7) ctx.fillRect(x, y, 1, 1);
      }
    }
    canvas.refresh();
  });
  return keys;
}

/** Two-frame falling leaf (5x3) in a colour — flat and tilted. */
export function ensureLeafTextures(scene: Phaser.Scene, color: number): [string, string] {
  const hex = `#${color.toString(16).padStart(6, "0")}`;
  const dark = `#${Math.max(0, (color >> 16) - 40).toString(16).padStart(2, "0")}${Math.max(0, ((color >> 8) & 255) - 40).toString(16).padStart(2, "0")}${Math.max(0, (color & 255) - 40).toString(16).padStart(2, "0")}`;
  const a = paintRows(scene, `px-leaf-${hex}-a`, [".###.", "##.##", ".###."], { "#": hex, ".": "" });
  const b = paintRows(scene, `px-leaf-${hex}-b`, ["..##.", ".#.#.", "##..."], { "#": dark, ".": "" });
  return [a, b];
}

/** Two-frame bird silhouette (7x5): wings up / wings down. */
export function ensureBirdTextures(scene: Phaser.Scene): [string, string] {
  const ink = "#2b2f3a";
  const up = paintRows(scene, "px-bird-up", ["#.....#", ".#...#.", "..#.#..", "...#...", "......."], { "#": ink });
  const down = paintRows(scene, "px-bird-down", [".......", "...#...", "..###..", ".#...#.", "#.....#"], { "#": ink });
  return [up, down];
}

/** Two-frame mallard (10x7): head up / head dipped. */
export function ensureDuckTextures(scene: Phaser.Scene): [string, string] {
  const pal = { "h": "#2f6b3a", "b": "#7a5a3a", "B": "#9a7a52", "e": "#1c1c1c", "k": "#d9a441", "w": "#f2ecd8" };
  const a = paintRows(scene, "px-duck-a", [
    ".......hh.",
    "......hhhk",
    "......eh..",
    ".wbbbbbh..",
    "wbBBBBbb..",
    ".bbbbbbb..",
    "..bbbbb...",
  ], pal);
  const b = paintRows(scene, "px-duck-b", [
    "..........",
    "..........",
    ".......hh.",
    ".wbbbbhhhk",
    "wbBBBBbeh.",
    ".bbbbbbb..",
    "..bbbbb...",
  ], pal);
  return [a, b];
}
