/**
 * PageEdge — where the town stops and the paper begins.
 *
 * The land runs on past the map and the page closes over it the way a wash
 * of watercolour gives out: unevenly, with a few wet fingers reaching
 * further than the rest. The same sheet of paper covers the whole picture
 * for a breath when the story cuts to another street.
 */
import Phaser from "phaser";
import { WORLD_H, WORLD_W } from "../NavGrid";
import { mulberry32 } from "../../lib/hash";
import { EDGE } from "./land";
import { canvasTexture } from "../canvasTexture";

const KEY = "page-edge";
const SCALE = 0.25;
/** Over the town, its roofs, its weather and its light. */
const DEPTH = 6100;

function paint(scene: Phaser.Scene): void {
  if (scene.textures.exists(KEY)) return;
  const w = Math.round((WORLD_W + EDGE * 2) * SCALE);
  const h = Math.round((WORLD_H + EDGE * 2) * SCALE);
  const canvas = canvasTexture(scene, KEY, w, h);
  if (!canvas) return;
  const rng = mulberry32(0x9a9e);
  const lattice = (cells: number) => {
    const grid = Float32Array.from({ length: (cells + 2) * (cells + 2) }, () => rng());
    return (u: number, v: number) => {
      const x = u * cells;
      const y = v * cells;
      const i = Math.floor(x);
      const j = Math.floor(y);
      const s = (t: number) => t * t * (3 - 2 * t);
      const fx = s(x - i);
      const fy = s(y - j);
      const at = (a: number, b: number) => grid[b * (cells + 2) + a];
      return (at(i, j) * (1 - fx) + at(i + 1, j) * fx) * (1 - fy) + (at(i, j + 1) * (1 - fx) + at(i + 1, j + 1) * fx) * fy;
    };
  };
  const broad = lattice(9);
  const fine = lattice(30);
  const grain = lattice(110);
  const image = canvas.context.createImageData(w, h);
  for (let y = 0, i = 0; y < h; y++) {
    for (let x = 0; x < w; x++, i += 4) {
      const wx = x / SCALE - EDGE;
      const wy = y / SCALE - EDGE;
      // Distance past the map, rounded at the corners.
      const ox = Math.max(0, -wx, wx - WORLD_W);
      const oy = Math.max(0, -wy, wy - WORLD_H);
      const d = Math.hypot(ox, oy);
      const u = x / w;
      const v = y / h;
      const ragged = d + (broad(u, v) - 0.5) * 150 + (fine(u, v) - 0.5) * 62 + (grain(u, v) - 0.5) * 18;
      const t = Math.max(0, Math.min(1, (ragged - 34) / 132));
      const out = Math.min(1, d / 14);
      image.data[i] = image.data[i + 1] = image.data[i + 2] = 255;
      image.data[i + 3] = Math.round(255 * t * t * (3 - 2 * t) * out);
    }
  }
  canvas.context.putImageData(image, 0, 0);
  canvas.refresh();
  canvas.setFilter(Phaser.Textures.FilterMode.LINEAR);
}

export class PageEdge {
  private readonly wash: Phaser.GameObjects.Image;
  private readonly sheet: Phaser.GameObjects.Rectangle;

  constructor(private readonly scene: Phaser.Scene) {
    paint(scene);
    this.wash = scene.add.image(-EDGE, -EDGE, KEY).setOrigin(0).setScale(1 / SCALE).setDepth(DEPTH);
    this.sheet = scene.add.rectangle(0, 0, 10, 10, 0xffffff).setOrigin(0.5).setDepth(DEPTH + 1).setVisible(false);
  }

  /** The page takes the colour of the hour. */
  setPaper(hex: string): void {
    const color = Phaser.Display.Color.HexStringToColor(hex).color;
    this.wash.setTint(color);
    this.sheet.setFillStyle(color);
    this.scene.cameras.main.setBackgroundColor(color);
  }

  /** Close the whole page over the picture, 0..1. */
  setVeil(alpha: number): void {
    if (alpha <= 0) {
      if (this.sheet.visible) this.sheet.setVisible(false);
      return;
    }
    const view = this.scene.cameras.main.worldView;
    this.sheet.setVisible(true).setAlpha(alpha).setPosition(view.centerX, view.centerY).setSize(view.width + 8, view.height + 8);
  }

  destroy(): void {
    this.wash.destroy();
    this.sheet.destroy();
  }
}
