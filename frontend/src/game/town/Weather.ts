/**
 * Weather — what falls on the town, and what passes over it.
 *
 * Everything here is in the world's own pixels, so rain thickens as the
 * camera comes close, like rain does. Rain and snow are two or three
 * scrolling sheets, not hundreds of objects; a few splashes come from a
 * small pool. Even on a clear day the shadows of clouds cross the rooftops,
 * slowly enough that you only notice the light has changed.
 */
import Phaser from "phaser";
import type { WeatherKind } from "../../types/messages";
import { mulberry32 } from "../../lib/hash";
import { WORLD_H, WORLD_W } from "../NavGrid";
import { reducedMotion } from "../../lib/motion";
import { EDGE } from "./land";
import { canvasTexture } from "../canvasTexture";

const SHEET = 128;
const DEPTH = 5700;
const SPLASHES = 26;

interface Fall { sprite: Phaser.GameObjects.TileSprite; vx: number; vy: number; alpha: number; sway: number }
interface Level { clouds: number; fog: number; rain: number; snow: number }

const KINDS: Readonly<Record<WeatherKind, Level>> = {
  clear: { clouds: 0.07, fog: 0, rain: 0, snow: 0 },
  cloudy: { clouds: 0.17, fog: 0, rain: 0, snow: 0 },
  rain: { clouds: 0.1, fog: 0.05, rain: 1, snow: 0 },
  snow: { clouds: 0.05, fog: 0.08, rain: 0, snow: 1 },
  fog: { clouds: 0, fog: 0.5, rain: 0, snow: 0 },
};

type Draw = (ctx: CanvasRenderingContext2D, x: number, y: number) => void;

/** Seamless specks or streaks on a clear sheet. */
function fallSheet(scene: Phaser.Scene, key: string, count: number, seed: number, draw: Draw): string {
  if (scene.textures.exists(key)) return key;
  const canvas = canvasTexture(scene, key, SHEET, SHEET);
  if (!canvas) return "__WHITE";
  const rng = mulberry32(seed);
  for (let i = 0; i < count; i++) {
    const x = Math.floor(rng() * SHEET);
    const y = Math.floor(rng() * SHEET);
    // Drawn again across the seam so nothing is ever cut in half.
    for (const oy of [0, -SHEET]) for (const ox of [0, SHEET]) draw(canvas.context, x + ox, y + oy);
  }
  canvas.refresh();
  return key;
}

/** Soft, tiling cloud: a few octaves of value noise with a floor. */
function cloudTexture(scene: Phaser.Scene): string {
  const key = "cloud-cover";
  if (scene.textures.exists(key)) return key;
  const w = 210;
  const h = 150;
  const canvas = canvasTexture(scene, key, w, h);
  if (!canvas) return "__WHITE";
  const rng = mulberry32(0xc10d);
  const octave = (nx: number, ny: number) => {
    const g = Float32Array.from({ length: nx * ny }, () => rng());
    const s = (t: number) => t * t * (3 - 2 * t);
    const at = (a: number, b: number) => g[(((b % ny) + ny) % ny) * nx + (((a % nx) + nx) % nx)];
    return (u: number, v: number) => {
      const x = u * nx;
      const y = v * ny;
      const i = Math.floor(x);
      const j = Math.floor(y);
      const fx = s(x - i);
      const fy = s(y - j);
      return (at(i, j) * (1 - fx) + at(i + 1, j) * fx) * (1 - fy) + (at(i, j + 1) * (1 - fx) + at(i + 1, j + 1) * fx) * fy;
    };
  };
  const [a, b, c] = [octave(4, 3), octave(9, 7), octave(21, 16)];
  const image = canvas.context.createImageData(w, h);
  for (let y = 0, i = 0; y < h; y++) {
    for (let x = 0; x < w; x++, i += 4) {
      const u = x / w;
      const v = y / h;
      const n = a(u, v) * 0.62 + b(u, v) * 0.28 + c(u, v) * 0.1;
      const t = Math.max(0, Math.min(1, (n - 0.44) / 0.24));
      image.data[i] = image.data[i + 1] = image.data[i + 2] = 255;
      image.data[i + 3] = 255 * t * t * (3 - 2 * t);
    }
  }
  canvas.context.putImageData(image, 0, 0);
  canvas.refresh();
  canvas.setFilter(Phaser.Textures.FilterMode.LINEAR);
  return key;
}

const streak = (len: number, a: number): Draw => (ctx, x, y) => {
  for (let i = 0; i < len; i++) {
    ctx.fillStyle = `rgba(226, 238, 248, ${a * (0.35 + (0.65 * i) / len)})`;
    ctx.fillRect(x - Math.floor(i / 4), y + i, 1, 1);
  }
};
const flake = (size: number, a: number): Draw => (ctx, x, y) => {
  ctx.fillStyle = `rgba(255, 253, 248, ${a})`;
  ctx.fillRect(x, y, size, size);
};

export class Weather {
  kind: WeatherKind = "clear";
  /** Fewer splashes and one sheet instead of two on a struggling device. */
  lean = false;
  private readonly falls: Fall[] = [];
  private readonly drops: Array<{ ring: Phaser.GameObjects.Rectangle; t: number }> = [];
  private readonly covers: Array<{ image: Phaser.GameObjects.Image; fog: boolean; home: number }> = [];
  private readonly level: Level = { ...KINDS.clear };
  private drift = 0;
  private spill = 0;

  constructor(private readonly scene: Phaser.Scene) {
    const w = WORLD_W + EDGE * 2;
    const h = WORLD_H + EDGE * 2;
    const cloud = cloudTexture(scene);
    for (const fog of [false, true]) {
      // Two copies chase each other so the sky never runs out.
      for (const home of [0, 1]) {
        const image = scene.add.image(-EDGE, -EDGE, cloud).setOrigin(0).setDisplaySize(w * 1.25, h)
          .setDepth(fog ? DEPTH - 10 : DEPTH - 20).setTint(fog ? 0xf4efe6 : 0x2b2a48).setAlpha(0);
        this.covers.push({ image, fog, home });
      }
    }
    const fall = (key: string, vx: number, vy: number, alpha: number, sway: number) => {
      const sprite = scene.add.tileSprite(-EDGE, -EDGE, w, h, key).setOrigin(0).setDepth(DEPTH).setVisible(false);
      this.falls.push({ sprite, vx, vy, alpha, sway });
    };
    fall(fallSheet(scene, "rain-far", 26, 11, streak(5, 0.5)), -52, 330, 0.75, 0);
    fall(fallSheet(scene, "rain-near", 13, 12, streak(9, 0.8)), -84, 520, 0.8, 0);
    fall(fallSheet(scene, "snow-far", 34, 21, flake(1, 0.75)), 5, 15, 0.9, 5);
    fall(fallSheet(scene, "snow-near", 13, 22, flake(2, 0.95)), 9, 26, 1, 9);
  }

  set(kind: WeatherKind, now = false): void {
    this.kind = kind;
    if (now || reducedMotion()) Object.assign(this.level, KINDS[kind] ?? KINDS.clear);
  }

  /** How hard it is raining, for the sound of it. */
  get rain(): number { return this.level.rain; }

  /** `night` is how far the lamps have come up; `seen` is what is in view. */
  update(ms: number, now: number, night: number, seen: Phaser.Geom.Rectangle): void {
    const still = reducedMotion();
    const want = KINDS[this.kind] ?? KINDS.clear;
    const k = still ? 1 : 1 - Math.exp(-ms / 900);
    for (const key of ["clouds", "fog", "rain", "snow"] as const) this.level[key] += (want[key] - this.level[key]) * k;
    if (!still) this.drift += ms / 1000;

    for (const c of this.covers) {
      const span = c.image.displayWidth;
      const x = ((this.drift * (c.fog ? 5 : 11) + c.home * span) % (span * 2)) - span - EDGE;
      // Clouds cast nothing after dark.
      const alpha = c.fog ? this.level.fog * (1 - night * 0.45) : this.level.clouds * (1 - night);
      c.image.setVisible(alpha > 0.004).setPosition(x, -EDGE).setAlpha(alpha);
    }

    this.falls.forEach((f, i) => {
      const amount = i < 2 ? this.level.rain : this.level.snow;
      const on = amount > 0.02 && !(this.lean && i % 2 === 0);
      f.sprite.setVisible(on);
      if (!on) return;
      f.sprite.setAlpha(f.alpha * amount * (1 - night * 0.35));
      if (still) return;
      f.sprite.tilePositionX -= (f.vx * ms) / 1000 + (f.sway ? (Math.cos(now / 1400 + i) * f.sway * ms) / 1000 : 0);
      f.sprite.tilePositionY -= (f.vy * ms) / 1000;
    });
    if (!still) this.splash(ms, seen);
  }

  /** Where drops land, only where someone is looking. */
  private splash(ms: number, seen: Phaser.Geom.Rectangle): void {
    for (const d of this.drops) {
      if (!d.ring.visible) continue;
      d.t += ms;
      if (d.t > 240) d.ring.setVisible(false);
      else d.ring.setSize(d.t < 90 ? 1 : d.t < 170 ? 3 : 5, 1).setAlpha(0.55 * (1 - d.t / 260));
    }
    this.spill += (ms / 1000) * 46 * this.level.rain * (this.lean ? 0.4 : 1);
    while (this.spill >= 1) {
      this.spill -= 1;
      let d = this.drops.find((x) => !x.ring.visible);
      if (!d && this.drops.length < SPLASHES) {
        d = { ring: this.scene.add.rectangle(0, 0, 1, 1, 0xdfeaf2).setDepth(97), t: 0 };
        this.drops.push(d);
      }
      if (!d) return;
      d.t = 0;
      d.ring.setVisible(true).setSize(1, 1).setAlpha(0.55)
        .setPosition(Math.round(seen.x + Math.random() * seen.width), Math.round(seen.y + Math.random() * seen.height));
    }
  }

  destroy(): void {
    for (const f of this.falls) f.sprite.destroy();
    for (const c of this.covers) c.image.destroy();
    for (const d of this.drops) d.ring.destroy();
  }
}
